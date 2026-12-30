import { Injectable } from '@nestjs/common';
import { AccLedgerBankAccount, Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { SaveAccountLedgerMasterDto } from './dto/save-account-ledger-master.dto';
import { LedgerBankAccountItemDto } from './dto/ledger-bank-account-item.dto';
import {
  AccountLedgerMasterErrorDetail,
  AccountLedgerMasterPayload,
  LedgerBankAccountPayload,
  LedGstPartyRegType,
  LedItcEligibility,
  LedObType,
} from './types/account-ledger-master-api.types';
import type { LedgerOwner } from './types/account-ledger-master-api.types';
import {
  AccountLedgerErrorCode,
  LEDGER_RIGHT_PREFIX,
} from './types/account-ledger-master-error-codes';
import {
  DEFAULT_ACTOR,
  hasOwnProperty,
  isPresentField,
  normalizeRequiredText,
  throwAccountsBadRequest,
  throwAccountsConflict,
  throwAccountsForbidden,
  throwAccountsNotFound,
  throwOnUniqueConstraintError,
  toNullableNumber,
  toNumber,
} from 'src/common/utils/module-service.utils';
import { throwUnprocessable } from 'src/common/utils/module-shared.utils';
import { assertMenuRight, type MenuRight } from 'src/common/posting/rights';
import { partyUses } from 'src/common/party/party-usage';
import { inUseRefusal } from 'src/common/party/party-balance.service';
import { assertGstinFree, gstinCheckNeeded } from 'src/common/party/party-gstin-duplicate';
import type { AccountsWriteClient } from 'src/common/utils/module-service.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { assertTaxRateRefs } from '../../Inventory/tax-rate-master/utils/tax-rate-reference.helper';
import { AccLedgerProfile } from '../accGroupMaster/types/acc-group-master-enum';
const ACCOUNT_LEDGER_MASTER_TABLE_NAME = 'acc_ledger_master';
const ACCOUNT_LEDGER_MASTER_AUDIT_SCREEN_NAME = 'Account Ledger Master';
const LEDGER_BANK_ACCOUNT_TABLE_NAME = 'acc_ledger_bank_accounts';
const LEDGER_BANK_ACCOUNT_AUDIT_SCREEN_NAME = 'Ledger Bank Account';
// fixed.menu_master 53 = Ledgers. Masters batch 12-01 (user decision 4): the ledger route's
// create / update need its `create` / `edit` right. The masters that own a ledger write it
// through createLedgerWithinTx / updateLedgerWithinTx under their own menus' rights.
const LEDGER_MENU_ID = 53;
/** "customer "A"", "customer "A" and employee "B"". */
const joinWords = (parts: string[]): string =>
  parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
// Default-first, then oldest-first, so the response order is stable.
const LEDGER_BANK_ACCOUNT_ORDER_BY: Prisma.AccLedgerBankAccountOrderByWithRelationInput[] = [
  { lbaIsDefault: 'desc' },
  { lbaCreatedOn: 'asc' },
];
// Related master names + nested bank accounts resolved alongside the ledger payload.
const ACCOUNT_LEDGER_MASTER_RELATIONS = {
  company: { select: { compName: true } },
  branches: { select: { brName: true } },
  accGroupMaster: { select: { accGroupName: true, accLedgerProfile: true } },
  taxRate: { select: { taxName: true, taxRatePerc: true, taxTaxability: true } },
  bankAccounts: {
    where: { lbaIsDeleted: false },
    orderBy: LEDGER_BANK_ACCOUNT_ORDER_BY,
  },
} satisfies Prisma.AccLedgerMasterInclude;
type AccLedgerMasterWithRelations = Prisma.AccLedgerMasterGetPayload<{
  include: typeof ACCOUNT_LEDGER_MASTER_RELATIONS;
}>;
type AccountLedgerWriteClient = AccountsWriteClient;
@Injectable()
export class AccountLedgerMastersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly requestContextService: RequestContextService,
  ) {}
  // The ledger route (POST /account-ledger-masters/create). Only the route comes through
  // save / saveMany: the owning masters call the *WithinTx methods directly.
  async save(
    saveAccountLedgerMasterDto: SaveAccountLedgerMasterDto,
  ): Promise<AccountLedgerMasterPayload> {
    await this.assertRight(saveAccountLedgerMasterDto.ledId ? 'edit' : 'create');
    if (saveAccountLedgerMasterDto.ledId) {
      return this.updateLedger(saveAccountLedgerMasterDto);
    }
    return this.createLedger(saveAccountLedgerMasterDto);
  }
  // Bulk upsert: every item creates (no ledId) or updates (has ledId) inside a
  // single transaction, so the whole batch is all-or-nothing.
  async saveMany(
    saveAccountLedgerMasterDtos: SaveAccountLedgerMasterDto[],
  ): Promise<AccountLedgerMasterPayload[]> {
    if (saveAccountLedgerMasterDtos.some((dto) => !dto.ledId)) {
      await this.assertRight('create');
    }
    if (saveAccountLedgerMasterDtos.some((dto) => dto.ledId)) {
      await this.assertRight('edit');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const results: AccountLedgerMasterPayload[] = [];
        for (const dto of saveAccountLedgerMasterDtos) {
          await this.routeSaveGuards(tx, dto);
          const payload = dto.ledId
            ? await this.updateLedgerWithinTx(dto, tx)
            : await this.createLedgerWithinTx(dto, tx);
          results.push(payload);
        }
        return results;
      });
    } catch (error: unknown) {
      throwOnUniqueConstraintError<AccountLedgerMasterErrorDetail>(
        error,
        'Account ledger already exists',
        [
          {
            field: 'ledName',
            message: 'Duplicate ledName is not allowed',
            code: AccountLedgerErrorCode.NAME_TAKEN,
          },
        ],
      );
      throw error;
    }
  }
  // Fetch a single ledger by id
  async get(params: { ledId: string }): Promise<AccountLedgerMasterPayload>;
  // Fetch the full list
  async get(): Promise<{ data: AccountLedgerMasterPayload[]; total: number }>;
  // Implementation
  async get(
    params: { ledId?: string } = {},
  ): Promise<AccountLedgerMasterPayload | { data: AccountLedgerMasterPayload[]; total: number }> {
    const { ledId } = params;
    // --- getById branch ---
    if (ledId) {
      const record = await this.prisma.accLedgerMaster.findFirst({
        where: { ledId, ledIsDeleted: false },
        include: ACCOUNT_LEDGER_MASTER_RELATIONS,
      });
      if (!record) {
        throwAccountsNotFound<AccountLedgerMasterErrorDetail>(
          'Account ledger not found',
          'ledId',
          `No active account ledger found with id ${ledId}`,
          AccountLedgerErrorCode.NOT_FOUND,
        );
      }
      // Masters batch 12-01: who owns it, so the card opens read-only for any owner.
      const owners = await this.findMastersOf(this.prisma, ledId, record.ledName);
      return { ...this.toPayload(record), ledOwners: owners };
    }
    // --- list branch ---
    const where: Prisma.AccLedgerMasterWhereInput = { ledIsDeleted: false };
    const [records, total] = await Promise.all([
      this.prisma.accLedgerMaster.findMany({
        where,
        orderBy: { ledName: 'asc' },
        include: ACCOUNT_LEDGER_MASTER_RELATIONS,
      }),
      this.prisma.accLedgerMaster.count({ where }),
    ]);
    return { data: records.map((r) => this.toPayload(r)), total };
  }
  async softDelete(ledId: string): Promise<{ ledId: string; deleted: true }> {
    // User 12-01 (masters batch point 4): the ledger delete needs the Ledgers (menu 53)
    // delete right, as the supplier and customer deletes need theirs (403 LEDGER_RIGHT_DELETE).
    await this.assertRight('delete');
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.accLedgerMaster.findFirst({
        where: {
          ledId,
          ledIsDeleted: false,
        },
        include: ACCOUNT_LEDGER_MASTER_RELATIONS,
      });
      if (!existing) {
        throwAccountsNotFound<AccountLedgerMasterErrorDetail>(
          'Account ledger not found',
          'ledId',
          `No active account ledger found with id ${ledId}`,
          AccountLedgerErrorCode.NOT_FOUND,
        );
      }
      await this.ensureLedgerHasNoOwner(tx, ledId, existing.ledName);
      // Masters batch 12-01 (user decision 1, LED-I08 / I09): a used ledger is not deleted —
      // vouchers, documents, opening balances, the posting map, masters that point at it.
      // The row is locked first, so nothing posts to it between the count and the delete.
      await tx.$queryRaw`SELECT led_id FROM accounts.acc_ledger_master WHERE led_id = ${ledId}::uuid FOR UPDATE`;
      const uses = await partyUses(tx, ledId, 'LEDGER');
      if (uses.length > 0) {
        throwAccountsConflict<AccountLedgerMasterErrorDetail>('Cannot delete a ledger that is in use', [
          inUseRefusal('ledId', AccountLedgerErrorCode.IN_USE, 'ledger', uses),
        ]);
      }
      const modifiedOn = new Date();
      const result = await tx.accLedgerMaster.updateMany({
        where: {
          ledId,
          ledIsDeleted: false,
        },
        data: {
          ledIsDeleted: true,
          ledIsActive: false,
          ledModifiedOn: modifiedOn,
          ledModifiedBy: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
        },
      });
      if (result.count === 0) {
        throwAccountsNotFound<AccountLedgerMasterErrorDetail>(
          'Account ledger not found',
          'ledId',
          `No active account ledger found with id ${ledId}`,
          AccountLedgerErrorCode.NOT_FOUND,
        );
      }
      const originalRecord = this.toPayload(existing);
      const modifiedRecord = this.toPayload({
        ...existing,
        ledIsDeleted: true,
        ledIsActive: false,
        ledModifiedOn: modifiedOn,
        ledModifiedBy: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
      });
      await this.auditLogService.logEntityChange(
        {
          action: 'cancel',
          tableName: ACCOUNT_LEDGER_MASTER_TABLE_NAME,
          screenName: ACCOUNT_LEDGER_MASTER_AUDIT_SCREEN_NAME,
          screenType: 'master',
          pk: ledId,
          displayName: existing.ledName,
          originalRecord,
          modifiedRecord,
          userId: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
          notes: 'Account ledger soft deleted',
        },
        tx,
      );
      return {
        ledId,
        deleted: true,
      };
    });
  }
  // Notes 82 — a customer, supplier or sale agent IS its ledger (cus_id / sup_id / sa_id =
  // led_id), and its own delete drops the ledger along with its last role (notes 81). Deleting
  // the ledger from here instead would leave that master live on a deleted ledger: still
  // pickable on a bill, with nothing to post to and no statement or outstanding. So the ledger
  // goes only through its master, the way a group with ledgers is refused in the group delete.
  // Notes 95 adds the employee, whose staff advance ledger is named by emp_loan_ledger_id.
  private async ensureLedgerHasNoOwner(
    tx: AccountLedgerWriteClient,
    ledId: string,
    ledName: string,
  ): Promise<void> {
    const owners = await this.findLedgerOwners(tx, ledId, ledName);
    if (owners.length === 0) {
      return;
    }
    const salesmen = owners.filter((owner) => owner.use === 'COMMISSION');
    if (salesmen.length === owners.length) {
      const names = joinWords(salesmen.map((owner) => owner.name));
      throwAccountsBadRequest<AccountLedgerMasterErrorDetail>(
        'Cannot delete a ledger that is on an employee card',
        [
          {
            field: 'ledId',
            message: `This is the commission ledger of ${names}. Choose another one on the employee card first.`,
            code: AccountLedgerErrorCode.OWNED_BY_MASTER,
            use: 'COMMISSION',
            params: { name: names },
          } as AccountLedgerMasterErrorDetail,
        ],
      );
    }
    const roles = joinWords(owners.map((owner) => `${owner.role} "${owner.name}"`));
    const masters = joinWords(owners.map((owner) => owner.master));
    throwAccountsBadRequest<AccountLedgerMasterErrorDetail>(
      'Cannot delete a ledger that belongs to a master',
      [
        {
          field: 'ledId',
          message: `This ledger belongs to ${roles}. Delete it from the ${masters} ${
            owners.length === 1 ? 'master' : 'masters'
          }.`,
          code: AccountLedgerErrorCode.OWNED_BY_MASTER,
        },
      ],
    );
  }
  // The live masters that own a ledger. Public so a master retiring its ledger (the employee
  // delete, notes 95) can tell whether anything else still stands on it. Masters batch 12-01
  // (LED-I07) adds the purchase agent (pag_id = led_id) and the transporter (trn_ledger_id).
  async findLedgerOwners(
    tx: AccountLedgerWriteClient,
    ledId: string,
    ledName: string,
  ): Promise<LedgerOwner[]> {
    const masters = await this.findMastersOf(tx, ledId, ledName);
    // Salesman Commission step 4: `emp_commission_ledger_id` only points at a ledger of the chart. It must not be deleted
    // under the card, but it is still changed on the ledger screen, so it is not one of `findMastersOf`.
    const salesmen = await tx.employeeMaster.findMany({
      where: { empCommissionLedgerId: ledId, empIsDeleted: false },
      select: { empName: true },
      orderBy: { empName: 'asc' },
      take: 5,
    });
    return [
      ...masters,
      ...salesmen.map((e): LedgerOwner => ({
        role: 'employee',
        name: e.empName,
        master: 'Employee',
        use: 'COMMISSION',
      })),
    ];
  }
  /** The masters this ledger IS: it is changed and deleted only through them. */
  private async findMastersOf(
    tx: AccountLedgerWriteClient,
    ledId: string,
    ledName: string,
  ): Promise<LedgerOwner[]> {
    const [customer, supplier, saleAgent, employee, purchaseAgent, transporter] = await Promise.all([
      tx.customer.findFirst({
        where: { cusId: ledId, cusIsDeleted: false },
        select: { cusName: true },
      }),
      tx.supplier.findFirst({
        where: { supId: ledId, supIsDeleted: false },
        select: { supName: true },
      }),
      tx.saleAgent.findFirst({
        where: { saId: ledId, saIsDeleted: false },
        select: { saName: true },
      }),
      tx.employeeMaster.findFirst({
        where: { empLoanLedgerId: ledId, empIsDeleted: false },
        select: { empName: true },
      }),
      tx.purAgent.findFirst({
        where: { pagId: ledId, pagIsDeleted: false },
        select: { pagName: true },
      }),
      tx.transporterMaster.findFirst({
        where: { trnLedgerId: ledId, trnIsDeleted: false },
        select: { trnName: true },
      }),
    ]);
    const owners: LedgerOwner[] = [];
    if (customer) {
      owners.push({ role: 'customer', name: customer.cusName || ledName, master: 'Customer' });
    }
    if (supplier) {
      owners.push({ role: 'supplier', name: supplier.supName, master: 'Supplier' });
    }
    if (saleAgent) {
      owners.push({ role: 'sale agent', name: saleAgent.saName, master: 'Sale Agent' });
    }
    if (employee) {
      owners.push({ role: 'employee', name: employee.empName, master: 'Employee' });
    }
    if (purchaseAgent) {
      owners.push({ role: 'purchase agent', name: purchaseAgent.pagName, master: 'Purchase Agent' });
    }
    if (transporter) {
      owners.push({ role: 'transporter', name: transporter.trnName, master: 'Transporter' });
    }
    return owners;
  }
  // Masters batch 12-01 (user decision 4): the ledger route's create / edit / delete right.
  private assertRight(right: MenuRight): Promise<unknown> {
    return assertMenuRight(this.prisma, {
      userId: this.requestContextService.getUserId() ?? null,
      menuId: LEDGER_MENU_ID,
      right,
      codePrefix: LEDGER_RIGHT_PREFIX,
      action: right === 'create' ? 'add ledgers' : right === 'delete' ? 'delete ledgers' : 'change ledgers',
    });
  }
  /**
   * The ledger route's own refusals before a save (masters batch 12-01):
   * - decision 2 (SUP-I03, LED-I06): a ledger a master owns is changed only from that master
   *   — 403 LEDGER_OWNED_BY_MASTER (the masters write through updateLedgerWithinTx, not here);
   * - decision 3 (LED-E05): a GSTIN another supplier / customer / ledger of the company holds
   *   warns once — 409 PARTY_GSTIN_IN_USE, confirmable with ledGstinConfirmed. Asked on a
   *   create, or when the GSTIN or the company changes.
   * A missing ledger is left to updateLedgerWithinTx's 404.
   */
  private async routeSaveGuards(
    tx: AccountLedgerWriteClient,
    dto: SaveAccountLedgerMasterDto,
  ): Promise<void> {
    if (!dto.ledId) {
      await assertGstinFree(tx, {
        gstin: dto.ledGstinNo,
        companyId: dto.ledCompanyId ?? null,
        field: 'ledGstinNo',
        confirmed: dto.ledGstinConfirmed,
      });
      return;
    }
    const existing = await tx.accLedgerMaster.findFirst({
      where: { ledId: dto.ledId, ledIsDeleted: false },
      select: { ledName: true, ledGstinNo: true, ledCompanyId: true },
    });
    if (!existing) {
      return;
    }
    const owners = await this.findMastersOf(tx, dto.ledId, existing.ledName);
    if (owners.length > 0) {
      const roles = joinWords(owners.map((owner) => `${owner.role} "${owner.name}"`));
      const masters = joinWords(owners.map((owner) => owner.master));
      throwAccountsForbidden<AccountLedgerMasterErrorDetail>(
        'A ledger that belongs to a master is changed in that master',
        [
          {
            field: 'ledId',
            message: `This ledger belongs to ${roles}. Change it in the ${masters} ${
              owners.length === 1 ? 'master' : 'masters'
            }.`,
            code: AccountLedgerErrorCode.OWNED_BY_MASTER,
            owners,
          } as AccountLedgerMasterErrorDetail,
        ],
      );
    }
    const nextCompanyId = isPresentField(dto, 'ledCompanyId')
      ? (dto.ledCompanyId ?? null)
      : existing.ledCompanyId;
    const nextGstin = isPresentField(dto, 'ledGstinNo') ? dto.ledGstinNo : existing.ledGstinNo;
    if (
      gstinCheckNeeded(
        false,
        { gstin: nextGstin, companyId: nextCompanyId },
        { gstin: existing.ledGstinNo, companyId: existing.ledCompanyId },
      )
    ) {
      await assertGstinFree(tx, {
        gstin: nextGstin,
        companyId: nextCompanyId,
        excludeId: dto.ledId,
        field: 'ledGstinNo',
        confirmed: dto.ledGstinConfirmed,
      });
    }
  }
  /**
   * LED-E07 (masters batch 12-01): Is SEZ only on a REGULAR party with a GSTIN — the rule of
   * chk_led_sez_consistency, said first as a 422 instead of the DB's 500. Checked on the
   * values the row will hold (a left-out field keeps the stored one).
   */
  private assertSezConsistent(
    isSez: boolean | null | undefined,
    regType: string | null | undefined,
    gstin: string | null | undefined,
  ): void {
    if (isSez !== true) {
      return;
    }
    if (regType === 'REGULAR' && (gstin ?? '').trim() !== '') {
      return;
    }
    const message =
      regType === 'REGULAR'
        ? 'Is SEZ needs a GSTIN; type the GSTIN or untick Is SEZ'
        : `Is SEZ needs Registration Type REGULAR (not ${regType ?? 'blank'}) and a GSTIN; untick Is SEZ or make it Regular`;
    throwUnprocessable<AccountLedgerMasterErrorDetail>('Is SEZ needs a Regular registration', [
      { field: 'ledIsSez', message, code: AccountLedgerErrorCode.SEZ_NEEDS_REGULAR },
    ]);
  }
  private async createLedger(
    saveAccountLedgerMasterDto: SaveAccountLedgerMasterDto,
  ): Promise<AccountLedgerMasterPayload> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.routeSaveGuards(tx, saveAccountLedgerMasterDto);
        return this.createLedgerWithinTx(saveAccountLedgerMasterDto, tx);
      });
    } catch (error: unknown) {
      throwOnUniqueConstraintError<AccountLedgerMasterErrorDetail>(
        error,
        'Account ledger already exists',
        [
          {
            field: 'ledName',
            message: 'Duplicate ledName is not allowed',
            code: AccountLedgerErrorCode.NAME_TAKEN,
          },
        ],
      );
      throw error;
    }
  }
  // Create a ledger inside an existing transaction. Exposed (not private) so other
  // modules — e.g. supplier creation, which provisions a linked ledger first — can
  // compose ledger creation into their own transaction and reuse the returned ledId.
  async createLedgerWithinTx(
    saveAccountLedgerMasterDto: SaveAccountLedgerMasterDto,
    tx: AccountLedgerWriteClient,
  ): Promise<AccountLedgerMasterPayload> {
    const normalizedName = normalizeRequiredText<AccountLedgerMasterErrorDetail>(
      saveAccountLedgerMasterDto.ledName,
      'ledName',
    );
    await this.ensureGroupExists(saveAccountLedgerMasterDto.ledGroupId, tx);
    await this.ensureTaxRateExists(tx, saveAccountLedgerMasterDto.ledTaxId);
    const companyId = saveAccountLedgerMasterDto.ledCompanyId ?? null;
    const branchId = saveAccountLedgerMasterDto.ledBranchId ?? null;
    const groupId = saveAccountLedgerMasterDto.ledGroupId;
    await this.ensureNameIsUnique(tx, normalizedName, companyId);
    this.assertSezConsistent(
      saveAccountLedgerMasterDto.ledIsSez,
      saveAccountLedgerMasterDto.ledGstPartyRegType,
      saveAccountLedgerMasterDto.ledGstinNo,
    );
    const now = new Date();
    const createdBy = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
    const data: Prisma.AccLedgerMasterUncheckedCreateInput = {
      ledCompanyId: companyId,
      ledBranchId: branchId,
      ledGroupId: groupId,
      ledName: normalizedName,
      // Must match the chk_led_ledger_type DB constraint, which only permits the
      // uppercase domain values ('PARTY','BANK','CASH',...). 'Party' violates it and
      // surfaces as a raw Postgres 23514 -> 500 on every ledger provision.
      ledLedgerType: 'PARTY',
      ledCreatedOn: now,
      ledCreatedBy: createdBy,
    };
    this.applyOptionalFields(data, saveAccountLedgerMasterDto);
    const created = await tx.accLedgerMaster.create({
      data,
      include: ACCOUNT_LEDGER_MASTER_RELATIONS,
    });
    await this.syncBankAccounts(
      tx,
      created.ledId,
      created.ledCompanyId,
      saveAccountLedgerMasterDto.ledgerBankAccount,
    );
    const bankAccounts = await this.loadBankAccounts(tx, created.ledId);
    const payload = this.toPayload({ ...created, bankAccounts });
    await this.auditLogService.logEntityChange(
      {
        action: 'New',
        tableName: ACCOUNT_LEDGER_MASTER_TABLE_NAME,
        screenName: ACCOUNT_LEDGER_MASTER_AUDIT_SCREEN_NAME,
        screenType: 'master',
        pk: payload.ledId,
        displayName: payload.ledName,
        originalRecord: null,
        modifiedRecord: payload,
        userId: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
        notes: 'Account ledger created',
      },
      tx,
    );
    return payload;
  }
  private async updateLedger(
    saveAccountLedgerMasterDto: SaveAccountLedgerMasterDto,
  ): Promise<AccountLedgerMasterPayload> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.routeSaveGuards(tx, saveAccountLedgerMasterDto);
        return this.updateLedgerWithinTx(saveAccountLedgerMasterDto, tx);
      });
    } catch (error: unknown) {
      throwOnUniqueConstraintError<AccountLedgerMasterErrorDetail>(
        error,
        'Account ledger already exists',
        [
          {
            field: 'ledName',
            message: 'Duplicate ledName is not allowed',
            code: AccountLedgerErrorCode.NAME_TAKEN,
          },
        ],
      );
      throw error;
    }
  }
  // Update a ledger inside an existing transaction. Exposed (not private) so linked masters —
  // e.g. customer/supplier edits, which share their PK with a ledger — can keep that ledger in
  // sync within their own transaction, mirroring how creation provisions it via createLedgerWithinTx.
  async updateLedgerWithinTx(
    saveAccountLedgerMasterDto: SaveAccountLedgerMasterDto,
    tx: AccountLedgerWriteClient,
  ): Promise<AccountLedgerMasterPayload> {
    const ledId = saveAccountLedgerMasterDto.ledId!;
    const existing = await tx.accLedgerMaster.findFirst({
      where: {
        ledId,
        ledIsDeleted: false,
      },
      include: ACCOUNT_LEDGER_MASTER_RELATIONS,
    });
    if (!existing) {
      throwAccountsNotFound<AccountLedgerMasterErrorDetail>(
        'Account ledger not found',
        'ledId',
        `No active account ledger found with id ${ledId}`,
        AccountLedgerErrorCode.NOT_FOUND,
      );
    }
    const normalizedName = normalizeRequiredText<AccountLedgerMasterErrorDetail>(
      saveAccountLedgerMasterDto.ledName,
      'ledName',
    );
    const nextGroupId = saveAccountLedgerMasterDto.ledGroupId;
    await this.ensureGroupExists(nextGroupId, tx);
    await this.ensureTaxRateExists(tx, saveAccountLedgerMasterDto.ledTaxId);
    // Left out (an own undefined after the ValidationPipe) keeps the stored company;
    // null moves the ledger to shared.
    const nextCompanyId = isPresentField(saveAccountLedgerMasterDto, 'ledCompanyId')
      ? (saveAccountLedgerMasterDto.ledCompanyId ?? null)
      : existing.ledCompanyId;
    await this.ensureNameIsUnique(tx, normalizedName, nextCompanyId, ledId, {
      ledName: existing.ledName,
      ledCompanyId: existing.ledCompanyId,
    });
    this.assertSezConsistent(
      isPresentField(saveAccountLedgerMasterDto, 'ledIsSez')
        ? saveAccountLedgerMasterDto.ledIsSez
        : existing.ledIsSez,
      isPresentField(saveAccountLedgerMasterDto, 'ledGstPartyRegType')
        ? saveAccountLedgerMasterDto.ledGstPartyRegType
        : existing.ledGstPartyRegType,
      isPresentField(saveAccountLedgerMasterDto, 'ledGstinNo')
        ? saveAccountLedgerMasterDto.ledGstinNo
        : existing.ledGstinNo,
    );
    const data: Prisma.AccLedgerMasterUncheckedUpdateInput = {
      ledBranchId: saveAccountLedgerMasterDto.ledBranchId,
      ledGroupId: nextGroupId,
      ledName: normalizedName,
      ledModifiedOn: new Date(),
      ledModifiedBy: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
    };
    this.applyOptionalFields(data, saveAccountLedgerMasterDto);
    const updated = await tx.accLedgerMaster.update({
      where: {
        ledId,
      },
      data,
      include: ACCOUNT_LEDGER_MASTER_RELATIONS,
    });
    await this.syncBankAccounts(
      tx,
      ledId,
      updated.ledCompanyId,
      saveAccountLedgerMasterDto.ledgerBankAccount,
    );
    const bankAccounts = await this.loadBankAccounts(tx, ledId);
    const payload = this.toPayload({ ...updated, bankAccounts });
    await this.auditLogService.logEntityChange(
      {
        action: 'update',
        tableName: ACCOUNT_LEDGER_MASTER_TABLE_NAME,
        screenName: ACCOUNT_LEDGER_MASTER_AUDIT_SCREEN_NAME,
        screenType: 'master',
        pk: ledId,
        displayName: payload.ledName,
        originalRecord: this.toPayload(existing),
        modifiedRecord: payload,
        userId: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
        notes: 'Account ledger updated',
      },
      tx,
    );
    return payload;
  }
  private async ensureGroupExists(groupId: string, tx: AccountLedgerWriteClient): Promise<void> {
    const group = await tx.accGroupMaster.findFirst({
      where: {
        accGroupId: groupId,
        accGroupIsDeleted: false,
      },
      select: {
        accGroupId: true,
      },
    });
    if (!group) {
      throwAccountsBadRequest<AccountLedgerMasterErrorDetail>('Account group does not exist', [
        {
          field: 'ledGroupId',
          message: `No active account group found with id ${groupId}`,
          code: AccountLedgerErrorCode.GROUP_NOT_FOUND,
        },
      ]);
    }
  }
  // fk_led_tax proves the rate EXISTS and nothing more: a soft-deleted rate
  // still satisfies it, and so does one withdrawn from new documents. Check
  // both here so a bad reference is a 400 naming ledTaxId rather than a P2003
  // surfacing as a 500.
  private async ensureTaxRateExists(
    tx: AccountLedgerWriteClient,
    taxId: string | null | undefined,
  ): Promise<void> {
    if (typeof taxId !== 'string' || taxId.length === 0) {
      return;
    }
    await assertTaxRateRefs(tx, [{ taxId, field: 'ledTaxId' }], 'Invalid ledger tax rate');
  }

  // "Unique within what ONE COMPANY CAN SEE" — three rules, not one:
  //   1 · no two SHARED ledgers (led_company_id NULL) share a name;
  //   2 · no two ledgers in the SAME company share a name;
  //   3 · a company-scoped ledger must not collide with a SHARED one.
  //
  // The old check was rule 2 only, and scoped at that, so it passed the whole of
  // rule 3 — which is how 'VAPI BATTERY & AUTO ELECTRICALS' came to exist twice,
  // once shared and once under Acme Foods, for a trade partner that is both a
  // customer and a supplier. Working in Acme you see both, and a Tally export
  // merges two <LEDGER> entries with the same NAME into one and combines their
  // balances, silently.
  //
  // Both scopes collapse into one filter: a SHARED write must clash with nothing at
  // all (rules 1 + 3 together), and a SCOPED write must clash with neither its own
  // company nor the shared pool (rules 2 + 3). Matching is case-insensitive because
  // Tally matches master names case-insensitively.
  //
  // `previous` grandfathers rows that ALREADY violate rule 3: if neither the name
  // nor the scope is changing, this write introduces no collision that was not
  // there before, and refusing it would lock the legacy pair out of every unrelated
  // edit — an address change, a phone number. The DB trigger tr_led_name_scope
  // makes exactly the same allowance, so the two cannot disagree.
  private async ensureNameIsUnique(
    tx: AccountLedgerWriteClient,
    ledgerName: string,
    companyId: string | null,
    excludeId?: string,
    previous?: { ledName: string; ledCompanyId: string | null },
  ): Promise<void> {
    if (
      previous &&
      previous.ledName.trim().toLowerCase() === ledgerName.trim().toLowerCase() &&
      previous.ledCompanyId === companyId
    ) {
      return;
    }
    const existing = await tx.accLedgerMaster.findFirst({
      where: {
        ledIsDeleted: false,
        ...(companyId === null
          ? {}
          : { OR: [{ ledCompanyId: companyId }, { ledCompanyId: null }] }),
        ledName: {
          equals: ledgerName,
          mode: 'insensitive',
        },
        ...(excludeId
          ? {
              ledId: {
                not: excludeId,
              },
            }
          : {}),
      },
      select: {
        ledId: true,
        ledCompanyId: true,
      },
    });
    if (existing) {
      const clashCompanyId = existing.ledCompanyId ?? null;
      let message: string;
      if (clashCompanyId === companyId) {
        message =
          companyId === null
            ? `Ledger "${ledgerName}" already exists as a shared ledger`
            : 'Duplicate ledName is not allowed for this company';
      } else if (companyId === null) {
        message = `Ledger "${ledgerName}" already exists in one company, and a shared ledger is visible from every company`;
      } else {
        message = `Ledger "${ledgerName}" already exists as a shared ledger, which this company also sees`;
      }
      throwAccountsConflict<AccountLedgerMasterErrorDetail>('Account ledger name already exists', [
        { field: 'ledName', message, code: AccountLedgerErrorCode.NAME_TAKEN },
      ]);
    }
  }
  private applyOptionalFields(
    data: Prisma.AccLedgerMasterUncheckedCreateInput | Prisma.AccLedgerMasterUncheckedUpdateInput,
    saveAccountLedgerMasterDto: SaveAccountLedgerMasterDto,
  ): void {
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledCompanyId')) {
      data.ledCompanyId = saveAccountLedgerMasterDto.ledCompanyId;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledBranchId')) {
      data.ledBranchId = saveAccountLedgerMasterDto.ledBranchId;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledAlias')) {
      data.ledAlias = saveAccountLedgerMasterDto.ledAlias;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledShort')) {
      data.ledShort = saveAccountLedgerMasterDto.ledShort;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledTallyName')) {
      data.ledTallyName = saveAccountLedgerMasterDto.ledTallyName;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledTallyGroupName')) {
      data.ledTallyGroupName = saveAccountLedgerMasterDto.ledTallyGroupName;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledTallyGuid')) {
      data.ledTallyGuid = saveAccountLedgerMasterDto.ledTallyGuid;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledCategory')) {
      data.ledCategory = saveAccountLedgerMasterDto.ledCategory;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledLedgerType')) {
      data.ledLedgerType = saveAccountLedgerMasterDto.ledLedgerType;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledMailingName')) {
      data.ledMailingName = saveAccountLedgerMasterDto.ledMailingName;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledIsBillByBill')) {
      data.ledIsBillByBill = saveAccountLedgerMasterDto.ledIsBillByBill;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledIsCostCenterReq')) {
      data.ledIsCostCenterReq = saveAccountLedgerMasterDto.ledIsCostCenterReq;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledIsInterestApplicable')) {
      data.ledIsInterestApplicable = saveAccountLedgerMasterDto.ledIsInterestApplicable;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledInterestRate')) {
      data.ledInterestRate = saveAccountLedgerMasterDto.ledInterestRate;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledContactPerson')) {
      data.ledContactPerson = saveAccountLedgerMasterDto.ledContactPerson;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledEmail')) {
      data.ledEmail = saveAccountLedgerMasterDto.ledEmail;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledTel')) {
      data.ledTel = saveAccountLedgerMasterDto.ledTel;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledPhone1')) {
      data.ledPhone1 = saveAccountLedgerMasterDto.ledPhone1;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledPhone2')) {
      data.ledPhone2 = saveAccountLedgerMasterDto.ledPhone2;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledWhatsappNo')) {
      data.ledWhatsappNo = saveAccountLedgerMasterDto.ledWhatsappNo;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledAddr1')) {
      data.ledAddr1 = saveAccountLedgerMasterDto.ledAddr1;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledAddr2')) {
      data.ledAddr2 = saveAccountLedgerMasterDto.ledAddr2;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledAddr3')) {
      data.ledAddr3 = saveAccountLedgerMasterDto.ledAddr3;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledCity')) {
      data.ledCity = saveAccountLedgerMasterDto.ledCity;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledDistrict')) {
      data.ledDistrict = saveAccountLedgerMasterDto.ledDistrict;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledStateName')) {
      data.ledStateName = saveAccountLedgerMasterDto.ledStateName;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledStateCode')) {
      data.ledStateCode = saveAccountLedgerMasterDto.ledStateCode;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledPin')) {
      data.ledPin = saveAccountLedgerMasterDto.ledPin;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledCountry')) {
      data.ledCountry = saveAccountLedgerMasterDto.ledCountry;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRegionName')) {
      data.ledRegionName = saveAccountLedgerMasterDto.ledRegionName;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRegionAddr1')) {
      data.ledRegionAddr1 = saveAccountLedgerMasterDto.ledRegionAddr1;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRegionAddr2')) {
      data.ledRegionAddr2 = saveAccountLedgerMasterDto.ledRegionAddr2;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRegionAddr3')) {
      data.ledRegionAddr3 = saveAccountLedgerMasterDto.ledRegionAddr3;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRegionCity')) {
      data.ledRegionCity = saveAccountLedgerMasterDto.ledRegionCity;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRegionDistrict')) {
      data.ledRegionDistrict = saveAccountLedgerMasterDto.ledRegionDistrict;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRegionStateName')) {
      data.ledRegionStateName = saveAccountLedgerMasterDto.ledRegionStateName;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRegionCountry')) {
      data.ledRegionCountry = saveAccountLedgerMasterDto.ledRegionCountry;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledGstPartyRegType')) {
      data.ledGstPartyRegType = saveAccountLedgerMasterDto.ledGstPartyRegType;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledGstinNo')) {
      data.ledGstinNo = saveAccountLedgerMasterDto.ledGstinNo;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledPanNo')) {
      data.ledPanNo = saveAccountLedgerMasterDto.ledPanNo;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledAadharNo')) {
      data.ledAadharNo = saveAccountLedgerMasterDto.ledAadharNo;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledEcommerceGstin')) {
      data.ledEcommerceGstin = saveAccountLedgerMasterDto.ledEcommerceGstin;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledIsSez')) {
      data.ledIsSez = saveAccountLedgerMasterDto.ledIsSez;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledTypeOfSupply')) {
      data.ledTypeOfSupply = saveAccountLedgerMasterDto.ledTypeOfSupply;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledHsnSac')) {
      data.ledHsnSac = saveAccountLedgerMasterDto.ledHsnSac;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledTaxId')) {
      data.ledTaxId = saveAccountLedgerMasterDto.ledTaxId;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledGstPartyType')) {
      data.ledGstPartyType = saveAccountLedgerMasterDto.ledGstPartyType;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledTanNo')) {
      data.ledTanNo = saveAccountLedgerMasterDto.ledTanNo;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledCin')) {
      data.ledCin = saveAccountLedgerMasterDto.ledCin;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledUdyamNo')) {
      data.ledUdyamNo = saveAccountLedgerMasterDto.ledUdyamNo;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledMsmeType')) {
      data.ledMsmeType = saveAccountLedgerMasterDto.ledMsmeType;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledGstDutyHead')) {
      data.ledGstDutyHead = saveAccountLedgerMasterDto.ledGstDutyHead;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRoundingMethod')) {
      data.ledRoundingMethod = saveAccountLedgerMasterDto.ledRoundingMethod;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRoundingLimit')) {
      data.ledRoundingLimit = saveAccountLedgerMasterDto.ledRoundingLimit;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledIsTdsApplicable')) {
      data.ledIsTdsApplicable = saveAccountLedgerMasterDto.ledIsTdsApplicable;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledTdsDeducteeType')) {
      data.ledTdsDeducteeType = saveAccountLedgerMasterDto.ledTdsDeducteeType;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledTdsNatureOfPayment')) {
      data.ledTdsNatureOfPayment = saveAccountLedgerMasterDto.ledTdsNatureOfPayment;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledIsTcsApplicable')) {
      data.ledIsTcsApplicable = saveAccountLedgerMasterDto.ledIsTcsApplicable;
    }
    // §2.1 / §2.2 — GST input tax credit and reverse charge.
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledItcEligibility')) {
      data.ledItcEligibility = saveAccountLedgerMasterDto.ledItcEligibility;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledIsReverseCharge')) {
      data.ledIsReverseCharge = saveAccountLedgerMasterDto.ledIsReverseCharge;
    }
    // ledObAmount / ledObType / ledObAsOn / ledTotalDr / ledTotalCr /
    // ledTotalBalance are intentionally absent (§3.1). A shared ledger spans every
    // company, so one balance on its row cannot be right; accounts.acc_opening_balance
    // keys on company + branch + accounting year and is the only place that can hold
    // one. They stay readable in toPayload, and unwritable here.
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledSortOrder')) {
      data.ledSortOrder = saveAccountLedgerMasterDto.ledSortOrder;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledIsActive')) {
      data.ledIsActive = saveAccountLedgerMasterDto.ledIsActive;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledAllowEdit')) {
      data.ledAllowEdit = saveAccountLedgerMasterDto.ledAllowEdit;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledIsEntry')) {
      data.ledIsEntry = saveAccountLedgerMasterDto.ledIsEntry;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledAllowSms')) {
      data.ledAllowSms = saveAccountLedgerMasterDto.ledAllowSms;
    }
    if (hasOwnProperty(saveAccountLedgerMasterDto, 'ledRemarks')) {
      data.ledRemarks = saveAccountLedgerMasterDto.ledRemarks;
    }
  }
  private toPayload(record: AccLedgerMasterWithRelations): AccountLedgerMasterPayload {
    return {
      ledId: record.ledId,
      ledCompanyId: record.ledCompanyId,
      ledCompanyName: record.company?.compName ?? null,
      ledBranchId: record.ledBranchId,
      ledBranchName: record.branches?.brName ?? null,
      ledGroupId: record.ledGroupId,
      ledGroupName: record.accGroupMaster?.accGroupName ?? null,
      ledGroupLedgerProfile:
        (record.accGroupMaster?.accLedgerProfile as AccLedgerProfile | null) ?? null,
      ledName: record.ledName,
      ledAlias: record.ledAlias,
      ledShort: record.ledShort,
      ledTallyName: record.ledTallyName,
      ledTallyGroupName: record.ledTallyGroupName,
      ledTallyGuid: record.ledTallyGuid,
      ledTallyMasterId: record.ledTallyMasterId?.toString() ?? null,
      ledTallyAlterId: record.ledTallyAlterId?.toString() ?? null,
      ledCategory: record.ledCategory,
      ledLedgerType: record.ledLedgerType,
      ledMailingName: record.ledMailingName,
      ledIsBillByBill: record.ledIsBillByBill,
      ledIsCostCenterReq: record.ledIsCostCenterReq,
      ledIsInterestApplicable: record.ledIsInterestApplicable,
      ledInterestRate: toNullableNumber(record.ledInterestRate),
      ledContactPerson: record.ledContactPerson,
      ledEmail: record.ledEmail,
      ledTel: record.ledTel,
      ledPhone1: record.ledPhone1,
      ledPhone2: record.ledPhone2,
      ledWhatsappNo: record.ledWhatsappNo,
      ledAddr1: record.ledAddr1,
      ledAddr2: record.ledAddr2,
      ledAddr3: record.ledAddr3,
      ledCity: record.ledCity,
      ledDistrict: record.ledDistrict,
      ledStateName: record.ledStateName,
      ledStateCode: record.ledStateCode,
      ledPin: record.ledPin,
      ledCountry: record.ledCountry,
      ledRegionName: record.ledRegionName,
      ledRegionAddr1: record.ledRegionAddr1,
      ledRegionAddr2: record.ledRegionAddr2,
      ledRegionAddr3: record.ledRegionAddr3,
      ledRegionCity: record.ledRegionCity,
      ledRegionDistrict: record.ledRegionDistrict,
      ledRegionStateName: record.ledRegionStateName,
      ledRegionCountry: record.ledRegionCountry,
      ledGstPartyRegType: record.ledGstPartyRegType as LedGstPartyRegType | null,
      ledGstinNo: record.ledGstinNo,
      ledPanNo: record.ledPanNo,
      ledAadharNo: record.ledAadharNo,
      ledEcommerceGstin: record.ledEcommerceGstin,
      ledIsSez: record.ledIsSez,
      ledTypeOfSupply: record.ledTypeOfSupply,
      ledHsnSac: record.ledHsnSac,
      ledTaxId: record.ledTaxId,
      ledTaxName: record.taxRate?.taxName ?? null,
      ledTaxRatePerc: record.taxRate ? toNullableNumber(record.taxRate.taxRatePerc) : null,
      ledTaxTaxability: record.taxRate?.taxTaxability ?? null,
      ledGstPartyType: record.ledGstPartyType,
      ledTanNo: record.ledTanNo,
      ledCin: record.ledCin,
      ledUdyamNo: record.ledUdyamNo,
      ledMsmeType: record.ledMsmeType,
      ledGstDutyHead: record.ledGstDutyHead,
      ledRoundingMethod: record.ledRoundingMethod,
      ledRoundingLimit: toNullableNumber(record.ledRoundingLimit),
      ledIsTdsApplicable: record.ledIsTdsApplicable,
      ledTdsDeducteeType: record.ledTdsDeducteeType,
      ledTdsNatureOfPayment: record.ledTdsNatureOfPayment,
      ledIsTcsApplicable: record.ledIsTcsApplicable,
      ledItcEligibility: record.ledItcEligibility as LedItcEligibility | null,
      ledIsReverseCharge: record.ledIsReverseCharge,
      ledObAmount: toNumber(record.ledObAmount),
      ledObType: record.ledObType as LedObType,
      ledObAsOn: record.ledObAsOn ? record.ledObAsOn.toISOString() : null,
      ledTotalDr: toNumber(record.ledTotalDr),
      ledTotalCr: toNumber(record.ledTotalCr),
      ledTotalBalance: toNumber(record.ledTotalBalance),
      ledSortOrder: record.ledSortOrder,
      ledIsActive: record.ledIsActive,
      ledIsDeleted: record.ledIsDeleted,
      ledAllowEdit: record.ledAllowEdit,
      ledIsEntry: record.ledIsEntry,
      ledAllowSms: record.ledAllowSms,
      ledRemarks: record.ledRemarks,
      ledSyncDate: record.ledSyncDate ? record.ledSyncDate.toISOString() : null,
      ledCreatedOn: record.ledCreatedOn.toISOString(),
      ledCreatedBy: record.ledCreatedBy,
      ledModifiedOn: record.ledModifiedOn.toISOString(),
      ledModifiedBy: record.ledModifiedBy,
      ledgerBankAccount: record.bankAccounts.map((account) => this.toBankAccountPayload(account)),
    };
  }
  // ----- Nested ledger bank accounts -----
  // Fetch a single bank account by its own id (lba_id)
  async getBankAccounts(params: { lbaId: string }): Promise<LedgerBankAccountPayload>;
  // Fetch all active bank accounts for a ledger (led_id)
  async getBankAccounts(params: {
    ledId: string;
  }): Promise<{ data: LedgerBankAccountPayload[]; total: number }>;
  // Either/neither identifier (controller convenience — throws when neither is supplied)
  async getBankAccounts(params: {
    lbaId?: string;
    ledId?: string;
  }): Promise<LedgerBankAccountPayload | { data: LedgerBankAccountPayload[]; total: number }>;
  // Implementation
  async getBankAccounts(params: {
    lbaId?: string;
    ledId?: string;
  }): Promise<LedgerBankAccountPayload | { data: LedgerBankAccountPayload[]; total: number }> {
    const { lbaId, ledId } = params;
    // --- single bank account by id ---
    if (lbaId) {
      const record = await this.prisma.accLedgerBankAccount.findFirst({
        where: { lbaId, lbaIsDeleted: false },
      });
      if (!record) {
        throwAccountsNotFound<AccountLedgerMasterErrorDetail>(
          'Ledger bank account not found',
          'lbaId',
          `No active ledger bank account found with id ${lbaId}`,
          AccountLedgerErrorCode.BANK_ACCOUNT_NOT_FOUND,
        );
      }
      return this.toBankAccountPayload(record);
    }
    // --- list bank accounts for a ledger ---
    if (ledId) {
      const ledger = await this.prisma.accLedgerMaster.findFirst({
        where: { ledId, ledIsDeleted: false },
        select: { ledId: true },
      });
      if (!ledger) {
        throwAccountsNotFound<AccountLedgerMasterErrorDetail>(
          'Account ledger not found',
          'ledId',
          `No active account ledger found with id ${ledId}`,
          AccountLedgerErrorCode.NOT_FOUND,
        );
      }
      const where: Prisma.AccLedgerBankAccountWhereInput = {
        lbaLedgerId: ledId,
        lbaIsDeleted: false,
      };
      const [records, total] = await Promise.all([
        this.prisma.accLedgerBankAccount.findMany({
          where,
          orderBy: LEDGER_BANK_ACCOUNT_ORDER_BY,
        }),
        this.prisma.accLedgerBankAccount.count({ where }),
      ]);
      return { data: records.map((r) => this.toBankAccountPayload(r)), total };
    }
    // Neither identifier supplied.
    throwAccountsBadRequest<AccountLedgerMasterErrorDetail>('Validation failed', [
      {
        field: 'ledId',
        message: 'Provide either lbaId or ledId',
        code: AccountLedgerErrorCode.ID_REQUIRED,
      },
    ]);
  }
  // Soft delete a single bank account by its own id (lba_id). GST/audit retention means
  // we never hard delete: the row is flagged deleted/inactive and cleared as default so
  // the partial unique index stays clean for any future default.
  async deleteBankAccountById(lbaId: string): Promise<{ lbaId: string; deleted: true }> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.accLedgerBankAccount.findFirst({
        where: { lbaId, lbaIsDeleted: false },
      });
      if (!existing) {
        throwAccountsNotFound<AccountLedgerMasterErrorDetail>(
          'Ledger bank account not found',
          'lbaId',
          `No active ledger bank account found with id ${lbaId}`,
          AccountLedgerErrorCode.BANK_ACCOUNT_NOT_FOUND,
        );
      }
      const modifiedOn = new Date();
      const actor = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
      const result = await tx.accLedgerBankAccount.updateMany({
        where: { lbaId, lbaIsDeleted: false },
        data: {
          lbaIsDeleted: true,
          lbaIsActive: false,
          lbaModifiedOn: modifiedOn,
          lbaModifiedBy: actor,
        },
      });
      if (result.count === 0) {
        throwAccountsNotFound<AccountLedgerMasterErrorDetail>(
          'Ledger bank account not found',
          'lbaId',
          `No active ledger bank account found with id ${lbaId}`,
          AccountLedgerErrorCode.BANK_ACCOUNT_NOT_FOUND,
        );
      }
      await this.auditLogService.logEntityChange(
        {
          action: 'cancel',
          tableName: LEDGER_BANK_ACCOUNT_TABLE_NAME,
          screenName: LEDGER_BANK_ACCOUNT_AUDIT_SCREEN_NAME,
          screenType: 'master',
          pk: lbaId,
          displayName: existing.lbaAccountHolder,
          originalRecord: this.toBankAccountPayload(existing),
          modifiedRecord: this.toBankAccountPayload({
            ...existing,
            lbaIsDeleted: true,
            lbaIsActive: false,
            lbaIsDefault: false,
            lbaModifiedOn: modifiedOn,
            lbaModifiedBy: actor,
          }),
          userId: actor,
          notes: 'Ledger bank account soft deleted',
        },
        tx,
      );
      return { lbaId, deleted: true };
    });
  }
  // Persist the nested bank accounts of a ledger inside the ledger's transaction.
  // An undefined or empty array leaves existing rows untouched (non-destructive) —
  // deletions go through deleteBankAccountById. Each item with an lbaId updates
  // that row (scoped to this ledger); items without an lbaId are inserted.
  private async syncBankAccounts(
    tx: AccountLedgerWriteClient,
    ledId: string,
    ledCompanyId: string | null,
    items: LedgerBankAccountItemDto[] | undefined,
  ): Promise<void> {
    if (!items || items.length === 0) {
      return;
    }
    this.assertSingleDefault(items);
    const now = new Date();
    const actor = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
    // When the payload marks a (single) account default, clear the ledger's current
    // default flag first so the partial unique index (one active default per ledger)
    // never trips while we set the new default below.
    if (items.some((item) => item.lbaIsDefault === true)) {
      await this.clearDefaultBankAccounts(tx, ledId);
    }
    for (const item of items) {
      const accountHolder = normalizeRequiredText<AccountLedgerMasterErrorDetail>(
        item.lbaAccountHolder,
        'lbaAccountHolder',
      );
      const bankName = normalizeRequiredText<AccountLedgerMasterErrorDetail>(
        item.lbaBankName,
        'lbaBankName',
      );
      const accountNo = normalizeRequiredText<AccountLedgerMasterErrorDetail>(
        item.lbaAccountNo,
        'lbaAccountNo',
      );
      if (item.lbaId) {
        const existing = await tx.accLedgerBankAccount.findFirst({
          where: { lbaId: item.lbaId, lbaLedgerId: ledId, lbaIsDeleted: false },
          select: { lbaId: true },
        });
        if (!existing) {
          throwAccountsBadRequest<AccountLedgerMasterErrorDetail>(
            'Ledger bank account does not exist',
            [
              {
                field: 'lbaId',
                message: `No active bank account ${item.lbaId} found for this ledger`,
                code: AccountLedgerErrorCode.BANK_ACCOUNT_NOT_FOUND,
              },
            ],
          );
        }
        await this.ensureBankAccountNumberIsUnique(tx, ledId, accountNo, item.lbaId);
        const data: Prisma.AccLedgerBankAccountUncheckedUpdateInput = {
          lbaCompanyId: ledCompanyId,
          lbaLedgerId: ledId,
          lbaAccountHolder: accountHolder,
          lbaBankName: bankName,
          lbaAccountNo: accountNo,
          lbaModifiedOn: now,
          lbaModifiedBy: actor,
        };
        this.applyBankAccountOptionalFields(data, item);
        await tx.accLedgerBankAccount.update({ where: { lbaId: item.lbaId }, data });
      } else {
        await this.ensureBankAccountNumberIsUnique(tx, ledId, accountNo);
        const data: Prisma.AccLedgerBankAccountUncheckedCreateInput = {
          lbaCompanyId: ledCompanyId,
          lbaLedgerId: ledId,
          lbaAccountHolder: accountHolder,
          lbaBankName: bankName,
          lbaAccountNo: accountNo,
          lbaCreatedOn: now,
          lbaCreatedBy: actor,
        };
        this.applyBankAccountOptionalFields(data, item);
        await tx.accLedgerBankAccount.create({ data });
      }
    }
  }
  private assertSingleDefault(items: LedgerBankAccountItemDto[]): void {
    const defaults = items.filter((item) => item.lbaIsDefault === true);
    if (defaults.length > 1) {
      throwAccountsBadRequest<AccountLedgerMasterErrorDetail>('Validation failed', [
        {
          field: 'lbaIsDefault',
          message: 'Only one bank account can be marked as default per ledger',
          code: AccountLedgerErrorCode.BANK_ACCOUNT_DEFAULTS,
        },
      ]);
    }
  }
  // Clear the ledger's current default by flipping the flag off (NOT deleting the
  // rows) so a newly marked default satisfies the partial unique index.
  private async clearDefaultBankAccounts(
    tx: AccountLedgerWriteClient,
    ledId: string,
  ): Promise<void> {
    await tx.accLedgerBankAccount.updateMany({
      where: { lbaLedgerId: ledId, lbaIsDeleted: false, lbaIsDefault: true },
      data: {
        lbaIsDefault: false,
        lbaModifiedOn: new Date(),
        lbaModifiedBy: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
      },
    });
  }
  private async ensureBankAccountNumberIsUnique(
    tx: AccountLedgerWriteClient,
    ledId: string,
    accountNo: string,
    excludeLbaId?: string,
  ): Promise<void> {
    const existing = await tx.accLedgerBankAccount.findFirst({
      where: {
        lbaIsDeleted: false,
        lbaLedgerId: ledId,
        lbaAccountNo: { equals: accountNo, mode: 'insensitive' },
        ...(excludeLbaId ? { lbaId: { not: excludeLbaId } } : {}),
      },
      select: { lbaId: true },
    });
    if (existing) {
      throwAccountsConflict<AccountLedgerMasterErrorDetail>(
        'Ledger bank account already exists for this ledger',
        [
          {
            field: 'lbaAccountNo',
            message: 'Duplicate lbaAccountNo is not allowed for this ledger',
            code: AccountLedgerErrorCode.BANK_ACCOUNT_DUPLICATE,
          },
        ],
      );
    }
  }
  private applyBankAccountOptionalFields(
    data:
      | Prisma.AccLedgerBankAccountUncheckedCreateInput
      | Prisma.AccLedgerBankAccountUncheckedUpdateInput,
    item: LedgerBankAccountItemDto,
  ): void {
    if (hasOwnProperty(item, 'lbaBranchName')) {
      data.lbaBranchName = item.lbaBranchName;
    }
    if (hasOwnProperty(item, 'lbaIfscCode')) {
      data.lbaIfscCode = item.lbaIfscCode;
    }
    if (hasOwnProperty(item, 'lbaMicrCode')) {
      data.lbaMicrCode = item.lbaMicrCode;
    }
    if (hasOwnProperty(item, 'lbaAccountType')) {
      data.lbaAccountType = item.lbaAccountType;
    }
    if (hasOwnProperty(item, 'lbaUpiId')) {
      data.lbaUpiId = item.lbaUpiId;
    }
    if (hasOwnProperty(item, 'lbaChequeName')) {
      data.lbaChequeName = item.lbaChequeName;
    }
    if (hasOwnProperty(item, 'lbaIsDefault')) {
      data.lbaIsDefault = item.lbaIsDefault;
    }
    if (hasOwnProperty(item, 'lbaIsActive')) {
      data.lbaIsActive = item.lbaIsActive;
    }
    if (hasOwnProperty(item, 'lbaRemarks')) {
      data.lbaRemarks = item.lbaRemarks;
    }
  }
  private loadBankAccounts(
    tx: AccountLedgerWriteClient,
    ledId: string,
  ): Promise<AccLedgerBankAccount[]> {
    return tx.accLedgerBankAccount.findMany({
      where: { lbaLedgerId: ledId, lbaIsDeleted: false },
      orderBy: LEDGER_BANK_ACCOUNT_ORDER_BY,
    });
  }
  // Load a ledger's active bank-account payloads (default-first, then oldest-first), returning
  // an empty array when there are none. Exposed so linked masters that share their PK with a
  // ledger — e.g. supplier get/create/update — can embed the bank accounts in their own
  // response without re-implementing the payload mapping. Never throws on a missing ledger.
  async listBankAccountPayloads(
    ledId: string,
    client: AccountLedgerWriteClient = this.prisma,
  ): Promise<LedgerBankAccountPayload[]> {
    const records = await this.loadBankAccounts(client, ledId);
    return records.map((record) => this.toBankAccountPayload(record));
  }
  private toBankAccountPayload(record: AccLedgerBankAccount): LedgerBankAccountPayload {
    return {
      lbaId: record.lbaId,
      lbaCompanyId: record.lbaCompanyId,
      lbaLedgerId: record.lbaLedgerId,
      lbaAccountHolder: record.lbaAccountHolder,
      lbaBankName: record.lbaBankName,
      lbaBranchName: record.lbaBranchName,
      lbaAccountNo: record.lbaAccountNo,
      lbaIfscCode: record.lbaIfscCode,
      lbaMicrCode: record.lbaMicrCode,
      lbaAccountType: record.lbaAccountType,
      lbaUpiId: record.lbaUpiId,
      lbaChequeName: record.lbaChequeName,
      lbaIsDefault: record.lbaIsDefault,
      lbaIsActive: record.lbaIsActive,
      lbaIsDeleted: record.lbaIsDeleted,
      lbaSyncDate: record.lbaSyncDate ? record.lbaSyncDate.toISOString() : null,
      lbaCreatedOn: record.lbaCreatedOn.toISOString(),
      lbaCreatedBy: record.lbaCreatedBy,
      lbaModifiedOn: record.lbaModifiedOn.toISOString(),
      lbaModifiedBy: record.lbaModifiedBy,
      lbaRemarks: record.lbaRemarks,
    };
  }
}
