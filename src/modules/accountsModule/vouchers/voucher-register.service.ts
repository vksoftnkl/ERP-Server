import { Injectable } from '@nestjs/common';
import { TillSessionService } from '../../till/services/till-session.service';
import { CASH_TENDER_TYPE_ID, TillEventCode } from '../../till/types/till-enum';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { DocRegisterService } from '../../../common/posting/doc-register.service';
import { VoucherPostingService } from '../../../common/posting/voucher-posting.service';
import type { RegisterDetailLine, RegisterDoc } from '../../../common/posting/doc-register.types';
import type { VoucherLeg } from '../../../common/posting/voucher-leg.types';
import {
  appendTxnStatusLog,
  TxnStatusDocType,
  TxnStatusEvent,
  TxnStatusSrcModule,
} from '../../../common/txn-status-log/txn-status-log.helper';
import { DEFAULT_ACTOR } from 'src/common/utils/module-service.utils';
import { loadChequeBooks, takeNextLeaf, type TakenLeaf } from './cheque-book.helper';
import { assertVoucherPartitionExists } from '../receipt/receipt.guards';
import { businessTodayFor, readBooksLockDate } from '../../txn-date/business-day';
import { receiptChequeFilter, receiptPdcVoucherWhere } from '../receipt/receipt-cheque-links';
import { BillBalanceRecomputeService } from '../billBalance/bill-balance-recompute.service';
import { TenderDetailService } from '../tenderDetail/tender-detail.service';
import { checkCashPaymentLimit } from '../payment/cash-payment-limit';
import type { SaveTenderDetailDto } from '../tenderDetail/dto/save-tender-detail.dto';
import {
  TenderDrCr,
  TenderSrcDocType,
  TenderSrcModule,
  type TenderDocumentScope,
} from '../tenderDetail/types/tender-detail-api.types';
import { assertVoucherBooksReconcile } from './voucher-books.helper';
import type { BillKey } from '../billBalance/bill-balance-recompute.service';
import type {
  DeletePayload,
  DraftSavedPayload,
  DrCr,
  ValidatePayload,
  VoucherAllocationPayload,
  VoucherBillPayload,
  VoucherGstDocPayload,
  VoucherHeaderPayload,
  VoucherInstrumentPayload,
  VoucherLegPayload,
  VoucherPayload,
  VoucherPdcVoucherPayload,
  VoucherRights,
  VoucherStatus,
  VoucherTdsPayload,
  VoucherTypeRules,
} from './types/vouchers-api.types';
import type {
  PostVoucherDto,
  ValidateVoucherDto,
  VoucherKeysDto,
  VoucherPayloadDto,
} from './dto/voucher-payload.dto';
import {
  accYearOfDate,
  derive,
  registerDeductee,
  roleKey,
  toWire,
  type AllocationInput,
  type DeriveInput,
  type DerivedInternal,
  type InternalLeg,
  type TypedLineInput,
} from './voucher-derive';
import {
  GENERATED_ROLES,
  loadBills,
  loadCompanyFacts,
  loadGeneratedRoleLedgers,
  loadInstrumentLedgers,
  loadLedgerFacts,
  loadPartyCreditDays,
  loadTaxRates,
  loadTdsAnnualBase,
  loadTdsRate,
  loadTenderFacts,
  resolveRoleLedgerMap,
  type CompanyFacts,
  type LedgerFacts,
  type RoleLedgerAsk,
} from './voucher-facts';
import {
  raiseBill,
  writeAllocations,
  otherVoucherOnRaisedBills,
  type InstrumentRefs,
  type RaisedBill,
} from './voucher-billwise.helper';
import { VoucherTypesService } from './voucher-types.service';
import { assertNotUnknownSupplier, unknownSupplierLedgers } from 'src/modules/purchase/common/purchase-unknown-supplier';
import { coverPostedVoucher } from '../../../common/posting/money-lines';
import {
  newGuardContext,
  refuse,
  throwInvalid,
  throwMissing,
  throwRefusals,
  throwRight,
  throwState,
  VCH,
  type VoucherGuardContext,
} from './vouchers.errors';

const TX = { maxWait: 15_000, timeout: 120_000 };
const BACKDATE_SETTING = 'accounts.backdate_mode';
/** notes (57): false = a Receipt / Payment party leg must be allocated to the rupee. */
const ALLOW_ADVANCE_SETTING = 'accounts.voucher_allow_advance';
const GENERATED = new Set<string>(GENERATED_ROLES);

/** The header as every route reads it. */
export interface StoredVoucher {
  avh_voucher_id: string;
  avh_company_id: string;
  avh_branch_id: string;
  avh_tenant_id: string | null;
  avh_acc_year: string;
  avh_voucher_type_id: number;
  avh_voucher_no: bigint | null;
  avh_voucher_slno: bigint | null;
  avh_voucher_refno: string | null;
  avh_voucher_date: Date;
  avh_party_id: string | null;
  avh_doc_refno: string | null;
  avh_doc_date: Date | null;
  avh_usr_refno: string | null;
  avh_remarks: string | null;
  avh_doc_amount: Prisma.Decimal;
  avh_total_debit: Prisma.Decimal;
  avh_total_credit: Prisma.Decimal;
  avh_voucher_status: string;
  avh_status_on: Date | null;
  avh_posted_on: Date | null;
  avh_cancel_reason: string | null;
  avh_reversal_voucher_id: string | null;
  avh_reversal_acc_year: string | null;
  avh_against_voucher_id: string | null;
  avh_against_acc_year: string | null;
  avh_user_id: string;
  avh_session_id: string | null;
  avh_device_type: string | null;
  avh_device_id: string | null;
  avh_draft_lines: unknown;
  avh_is_deleted: boolean;
  avh_created_by: string | null;
  avh_created_on: Date;
  avh_modified_by: string | null;
  avh_modified_on: Date | null;
  party_name: string | null;
  reversal_refno: string | null;
  against_refno: string | null;
}

interface Prepared {
  type: VoucherTypeRules;
  rights: VoucherRights;
  company: CompanyFacts;
  party: LedgerFacts | null;
  ledgers: Map<string, LedgerFacts>;
  derived: DerivedInternal;
  ctx: VoucherGuardContext;
  header: {
    date: string;
    docRefno: string | null;
    docDate: string | null;
    usrRefno: string | null;
    remarks: string | null;
    posStcd: string | null;
    reverseCharge: boolean;
  };
}

/**
 * The register's five verbs (voucher_register.md §6.7 – §6.12) over the ONE
 * posting routine (§7): `/validate` and `/post` both run `derive()` on the
 * same facts; `/post` then writes — legs through the shared
 * `VoucherPostingService`, bills and allocations through the bill-wise
 * helper, the GST view through `DocRegisterService`, the TDS register row —
 * in one transaction, and finishes with the trial-mode books check.
 */
@Injectable()
export class VoucherRegisterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly types: VoucherTypesService,
    private readonly posting: VoucherPostingService,
    private readonly docRegister: DocRegisterService,
    private readonly recompute: BillBalanceRecomputeService,
    private readonly tenderDetail: TenderDetailService,
    private readonly till: TillSessionService,
  ) {}

  private caller(): { userId: string | null; actor: string } {
    const userId = this.requestContext.getUserId();
    return { userId, actor: userId ?? DEFAULT_ACTOR };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §6.7  /create — a DRAFT: the header and the payload, nothing else
  // ═════════════════════════════════════════════════════════════════════════

  async create(dto: VoucherPayloadDto, raw?: Record<string, unknown>): Promise<DraftSavedPayload> {
    const { userId, actor } = this.caller();
    return this.prisma.$transaction(async (tx) => {
      const type = await this.loadRegisterType(tx, dto.header.typeCode);
      const rights = await this.types.rightsFor(tx, userId, type);
      this.assertDateInYear(dto.header.date, dto.header.accYear);
      if (type.partyMode === 'ONE' && !dto.header.partyId) {
        throwInvalid(`A ${type.typeName} needs one party`, VCH.PARTY_MODE, 'header.partyId');
      }
      if (type.partyMode !== 'ONE' && dto.header.partyId) {
        throwInvalid(
          `A ${type.typeName} carries no party on the header`,
          VCH.PARTY_MODE,
          'header.partyId',
        );
      }
      // Pending GRNs S-F (N4): the placeholder supplier (SUPPLIER NOT KNOWN) is no voucher's party or leg — a draft neither
      await assertNotUnknownSupplier(tx, [
        { id: dto.header.partyId, field: 'header.partyId' },
        ...dto.lines.map((l, i) => ({ id: l.ledgerId, field: `lines.${i}.ledgerId` })),
      ]);

      const existing = dto.header.voucherId
        ? await this.lockHeader(tx, dto.header.voucherId, dto.header.accYear)
        : null;
      if (dto.header.voucherId && !existing) {
        throwMissing(
          `No voucher ${dto.header.voucherId} in ${dto.header.accYear}`,
          VCH.NOT_FOUND,
          'header.voucherId',
        );
      }
      if (existing) {
        this.assertScope(existing, dto.header);
        if (existing.avh_voucher_status !== 'DRAFT') {
          throwState(
            `${existing.avh_voucher_refno ?? existing.avh_voucher_id} is ${existing.avh_voucher_status} — a posted voucher is corrected by cancel and re-enter`,
            existing.avh_voucher_status === 'POSTED' ? VCH.POSTED : VCH.NOT_DRAFT,
            'header.voucherId',
          );
        }
        if (existing.avh_voucher_type_id !== type.typeId) {
          throwState(
            'A draft keeps its type — start a new voucher to change it',
            VCH.NOT_DRAFT,
            'header.typeCode',
          );
        }
        if (!rights.edit) {
          throwRight('This user may not edit on this voucher type’s menu', VCH.RIGHT_EDIT);
        }
      } else if (!rights.create) {
        throwRight('This user may not create on this voucher type’s menu', VCH.RIGHT_CREATE);
      }

      // The payload as SENT (overrides stripped: they belong to a post, not a draft).
      const sent: Record<string, unknown> = { ...((raw ?? dto) as Record<string, unknown>) };
      delete sent.overrides;
      const draft = JSON.parse(JSON.stringify(sent)) as Prisma.InputJsonValue;
      const docAmount = dto.lines
        .filter((l) => l.drCr === 'DR')
        .reduce((s, l) => s.plus(new Prisma.Decimal(l.amount)), new Prisma.Decimal(0))
        .toDecimalPlaces(2);
      const now = new Date();
      const partyId = type.partyMode === 'ONE' ? (dto.header.partyId ?? null) : null;

      let voucherId: string;
      if (existing) {
        voucherId = existing.avh_voucher_id;
        await tx.$executeRaw`
          UPDATE accounts.acc_voucher_header
             SET avh_voucher_date = ${dto.header.date}::date,
                 avh_party_id     = ${partyId}::uuid,
                 avh_employee_id  = ${dto.header.employeeIds ?? []}::uuid[],
                 avh_doc_refno    = ${dto.header.docRefno ?? null},
                 avh_doc_date     = ${dto.header.docDate ?? null}::date,
                 avh_usr_refno    = ${dto.header.usrRefno ?? null},
                 avh_remarks      = ${dto.header.remarks ?? null},
                 avh_doc_amount   = ${docAmount.toFixed(2)}::numeric,
                 avh_draft_lines  = ${JSON.stringify(draft)}::jsonb,
                 avh_modified_on  = ${now},
                 avh_modified_by  = ${actor}
           WHERE avh_voucher_id = ${voucherId}::uuid AND avh_acc_year = ${dto.header.accYear}::char(9)`;
      } else {
        const [row] = await tx.$queryRaw<{ avh_voucher_id: string }[]>`
          INSERT INTO accounts.acc_voucher_header (
            avh_company_id, avh_branch_id, avh_acc_year, avh_voucher_type_id,
            avh_voucher_date, avh_party_id, avh_employee_id, avh_doc_refno, avh_doc_date, avh_usr_refno,
            avh_remarks, avh_doc_amount, avh_voucher_status, avh_user_id, avh_draft_lines,
            avh_created_by
          ) VALUES (
            ${dto.header.companyId}::uuid, ${dto.header.branchId}::uuid, ${dto.header.accYear}::char(9),
            ${type.typeId}::int,
            ${dto.header.date}::date, ${partyId}::uuid, ${dto.header.employeeIds ?? []}::uuid[],
            ${dto.header.docRefno ?? null},
            ${dto.header.docDate ?? null}::date, ${dto.header.usrRefno ?? null},
            ${dto.header.remarks ?? null}, ${docAmount.toFixed(2)}::numeric, 'DRAFT',
            ${actor}::uuid, ${JSON.stringify(draft)}::jsonb, ${actor}
          )
          RETURNING avh_voucher_id`;
        voucherId = row.avh_voucher_id;
        await appendTxnStatusLog(tx, {
          companyId: dto.header.companyId,
          branchId: dto.header.branchId,
          tenantId: null,
          accYear: dto.header.accYear,
          srcModule: TxnStatusSrcModule.ACCOUNTS,
          srcDocType: statusDocType(type),
          srcDocId: voucherId,
          event: TxnStatusEvent.CREATED,
          toStatus: 'DRAFT',
          changedBy: actor,
          deviceId: this.requestContext.getDeviceId(),
          changedOn: now,
        });
      }
      return {
        voucherId,
        companyId: dto.header.companyId,
        branchId: dto.header.branchId,
        accYear: dto.header.accYear,
        typeCode: type.typeCode,
        status: 'DRAFT',
        created: !existing,
      };
    }, TX);
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §6.8  /validate — the same code, dry
  // ═════════════════════════════════════════════════════════════════════════

  async validate(dto: ValidateVoucherDto): Promise<ValidatePayload> {
    const { userId } = this.caller();
    const tx = this.prisma as unknown as Prisma.TransactionClient;
    const type = await this.loadRegisterType(tx, dto.header.typeCode);
    const rights = await this.types.rightsFor(tx, userId, type);
    if (!rights.view) {
      throwRight('This user may not view on this voucher type’s menu', VCH.RIGHT_VIEW);
    }
    const p = await this.prepare(tx, type, rights, dto, { dryRun: true, lock: false });
    return {
      ok: p.ctx.refusals.length === 0,
      derived: toWire(type.typeCode, dto.header.date, p.derived),
      refusals: p.ctx.refusals,
      warnings: p.ctx.warnings,
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §6.9  /post — the routine, in ONE transaction
  // ═════════════════════════════════════════════════════════════════════════

  async post(dto: PostVoucherDto): Promise<VoucherPayload> {
    return this.prisma.$transaction((tx) => this.postWithin(tx, dto), TX);
  }

  /**
   * The whole of /post inside the CALLER's transaction. notes (55): an issued
   * cheque's replacement is a new Payment Voucher raised in the same
   * transaction that marks the old cheque REPLACED.
   */
  async postWithin(tx: Prisma.TransactionClient, dto: PostVoucherDto): Promise<VoucherPayload> {
    const { userId, actor } = this.caller();
    {
      // 1 · the type, and the rights on ITS menu
      const type = await this.loadRegisterType(tx, dto.header.typeCode);
      const rights = await this.types.rightsFor(tx, userId, type);
      if (!rights.post) {
        throwRight('This user may not post on this voucher type’s menu', VCH.RIGHT_POST);
      }
      let existing: StoredVoucher | null = null;
      if (dto.header.voucherId) {
        existing = await this.lockHeader(tx, dto.header.voucherId, dto.header.accYear);
        if (!existing) {
          throwMissing(
            `No voucher ${dto.header.voucherId} in ${dto.header.accYear}`,
            VCH.NOT_FOUND,
            'header.voucherId',
          );
        }
        this.assertScope(existing, dto.header);
        if (existing.avh_voucher_status !== 'DRAFT') {
          throwState(
            `${existing.avh_voucher_refno ?? existing.avh_voucher_id} is already ${existing.avh_voucher_status}`,
            existing.avh_voucher_status === 'POSTED' ? VCH.POSTED : VCH.CANCELLED,
            'header.voucherId',
          );
        }
        if (existing.avh_voucher_type_id !== type.typeId) {
          throwState(
            'A draft keeps its type — start a new voucher to change it',
            VCH.NOT_DRAFT,
            'header.typeCode',
          );
        }
      } else if (!rights.create) {
        throwRight('This user may not create on this voucher type’s menu', VCH.RIGHT_CREATE);
      }

      // 2 · calendar (the partition, loudly; the lock and the year through the guard list)
      await assertVoucherPartitionExists(tx, dto.header.accYear, 'header.accYear');

      // 3 – 7, 10 – 12 · derive, with every bill named held FOR UPDATE
      const p = await this.prepare(tx, type, rights, dto, { dryRun: false, lock: true });
      if (p.ctx.refusals.length > 0) {
        throwRefusals(`${type.typeName} cannot be posted`, p.ctx.refusals);
      }
      const d = p.derived;
      const now = new Date();

      // 7b · the till (plan-till-receipt-payment-expense §2.2 / §3). A journal
      // or contra never touches the till cash ledger from a device in a
      // session; a receipt / payment voucher's instruments move money where
      // routeMoneyDoc says — the session's drawer, the back office's safe, or
      // as before where no till runs.
      if (type.typeCode === 'Jrl' || type.typeCode === 'Con') {
        await this.till.assertNoTillCashLeg(tx, {
          companyId: dto.header.companyId,
          branchId: dto.header.branchId,
          ledgerIds: d.legs.map((l) => l.ledger.ledId),
          field: 'lines',
        });
      }
      const moneyDocType = tenderDocTypeOf(type);
      const cashLineRows = new Set(
        d.legs
          .filter(
            (l) =>
              l.instrument &&
              l.lineRowNo !== null &&
              l.instrument.tender.typeId === CASH_TENDER_TYPE_ID,
          )
          .map((l) => l.lineRowNo!),
      );
      const till =
        moneyDocType === TenderSrcDocType.OTHER || !d.legs.some((l) => l.instrument)
          ? { ref: null, cashLedgerId: null, safeName: null }
          : await this.till.routeMoneyDoc(tx, {
              companyId: dto.header.companyId,
              branchId: dto.header.branchId,
              sessionId: existing?.avh_session_id ?? null,
              field: 'header.sessionId',
              hasCash: cashLineRows.size > 0,
              cashIn: moneyDocType === TenderSrcDocType.RECEIPT,
              // Notes 122 §5: what the CASH instruments pay out of the drawer.
              cashOut: d.legs
                .filter(
                  (l) => l.drCr === 'CR' && l.instrument?.tender.typeId === CASH_TENDER_TYPE_ID,
                )
                .reduce((sum, l) => sum.plus(l.amount), new Prisma.Decimal(0)),
            });
      const sessionId = till.ref?.tssId ?? existing?.avh_session_id ?? null;
      /** A CASH instrument's money leg, when the back office's cash comes from the safe. */
      const toSafe = (l: InternalLeg): boolean =>
        !!till.cashLedgerId && l.source === 'INSTRUMENT' && cashLineRows.has(l.fromRows[0]);

      // 8 – 9 · number and write the header and the legs — TODAY's. A
      // post-dated cheque's pair (notes 54) goes into a voucher of its own,
      // dated the cheque, below.
      const partyIds = new Set<string>();
      if (d.party) partyIds.add(d.party.ledger.ledId);
      for (const b of d.bills) partyIds.add(b.party.ledId);
      for (const a of d.allocations) partyIds.add(a.party.ledId);
      for (const pd of d.postDated) partyIds.add(pd.party.ledId);
      for (const l of d.legs) if (l.instrument) partyIds.add(l.ledger.ledId);
      const employeeIds = dto.header.employeeIds ?? [];

      const todayLegs = d.legs.filter((l) => !l.postDated);
      const toVoucherLeg = (l: InternalLeg): VoucherLeg => ({
        ledgerId: toSafe(l) ? till.cashLedgerId! : l.ledger.ledId,
        drCr: l.drCr,
        amount: Number(l.amount.toFixed(2)),
        remarks: l.remarks,
        roleTag: l.role,
        oppLedgerId: l.oppLedgerId,
        field: l.lineRowNo === null ? l.source : `lines.${l.lineRowNo}`,
      });
      const docAmount = d.party ? d.party.amount : d.totals.debit;
      const voucher = await this.posting.postLegs(tx, {
        header: {
          companyId: dto.header.companyId,
          branchId: dto.header.branchId,
          tenantId: existing?.avh_tenant_id ?? null,
          accYear: dto.header.accYear,
          voucherTypeId: type.typeId,
          voucherDate: dto.header.date,
          docLabel: type.typeName,
          docRefno: p.header.docRefno,
          docDate: p.header.docDate ?? dto.header.date,
          usrRefno: p.header.usrRefno,
          docAmount: Number(docAmount.toFixed(2)),
          roundOff: 0,
          partyId: d.party?.ledger.ledId ?? null,
          userId: actor,
          sessionId,
          deviceType: existing?.avh_device_type ?? null,
          deviceId: existing?.avh_device_id ?? null,
          remarks: p.header.remarks,
          deviceCode: null,
          createdBy: actor,
          draftVoucherId: existing?.avh_voucher_id ?? null,
        },
        legs: todayLegs.map(toVoucherLeg),
        // Notes 126: the instruments' tender rows are written below (9c).
        money: { deferred: true },
      });
      const voucherId = voucher.voucherId;
      const refno = voucher.voucherRefno ?? voucherId;
      await tx.$executeRaw`
        UPDATE accounts.acc_voucher_header
           SET avh_draft_lines = NULL, avh_employee_id = ${employeeIds}::uuid[]
         WHERE avh_voucher_id = ${voucherId}::uuid AND avh_acc_year = ${dto.header.accYear}::char(9)`;
      // av_row_no is sequential per voucher; the derivation's row numbers run
      // over every leg, so each voucher maps its legs back through position.
      const legAvIdByDeriveRow = await this.legIdsByDeriveRow(
        tx,
        voucherId,
        dto.header.accYear,
        todayLegs,
      );

      // 9b · notes (54): one voucher per post-dated cheque, dated the cheque,
      //      answering today's through avh_against_voucher_id (the Receipt's
      //      way). Its two legs balance by construction.
      const pdcVouchers = new Map<
        number,
        {
          voucherId: string;
          accYear: string;
          refno: string;
          lastNo: bigint;
          legIds: Map<number, string>;
        }
      >();
      for (const pd of d.postDated) {
        await assertVoucherPartitionExists(
          tx,
          pd.accYear,
          `lines.${pd.lineRowNo}.instrument.instrumentDate`,
        );
        const pair = d.legs.filter(
          (l) =>
            l.rowNo === pd.instrumentLegRowNo ||
            l.rowNo === pd.partyLegRowNo ||
            pd.extraLegRowNos.includes(l.rowNo),
        );
        const pdc = await this.posting.postLegs(tx, {
          header: {
            companyId: dto.header.companyId,
            branchId: dto.header.branchId,
            tenantId: existing?.avh_tenant_id ?? null,
            accYear: pd.accYear,
            voucherTypeId: type.typeId,
            voucherDate: pd.postsOn,
            docLabel: type.typeName,
            docRefno: null,
            docDate: pd.postsOn,
            usrRefno: p.header.usrRefno,
            docAmount: Number(pd.amount.toFixed(2)),
            roundOff: 0,
            partyId: pd.party.ledId,
            userId: actor,
            sessionId,
            deviceType: existing?.avh_device_type ?? null,
            deviceId: existing?.avh_device_id ?? null,
            remarks:
              `Post-dated ${pd.instrument.tender.name} ${pd.instrument.refNo ?? ''} on ${refno}`.trim(),
            deviceCode: null,
            createdBy: actor,
          },
          legs: pair.map(toVoucherLeg),
          money: { deferred: true },
        });
        await tx.$executeRaw`
          UPDATE accounts.acc_voucher_header
             SET avh_against_voucher_id = ${voucherId}::uuid,
                 avh_against_acc_year   = ${dto.header.accYear}::char(9),
                 avh_employee_id        = ${employeeIds}::uuid[]
           WHERE avh_voucher_id = ${pdc.voucherId}::uuid AND avh_acc_year = ${pd.accYear}::char(9)`;
        pdcVouchers.set(pd.lineRowNo, {
          voucherId: pdc.voucherId,
          accYear: pd.accYear,
          refno: pdc.voucherRefno ?? pdc.voucherId,
          lastNo: pdc.voucherLastNo,
          legIds: await this.legIdsByDeriveRow(tx, pdc.voucherId, pd.accYear, pair),
        });
      }

      // 9c · notes (54): a tender row per instrument (the Receipt's writer),
      //      and a HELD register row per cheque (menu 51), each naming the
      //      voucher that carries its legs.
      const instrumentRefs = new Map<number, InstrumentRefs>();
      const instrumentLegs = d.legs.filter((l) => l.instrument && l.lineRowNo !== null);
      if (instrumentLegs.length > 0) {
        const scope: TenderDocumentScope = {
          tdSrcModule: TenderSrcModule.ACCOUNTS,
          tdSrcDocType: tenderDocTypeOf(type),
          tdSrcDocId: voucherId,
          tdCompanyId: dto.header.companyId,
          tdBranchId: dto.header.branchId,
          tdTenantId: existing?.avh_tenant_id ?? null,
          tdAccYear: dto.header.accYear,
          tdDocDate: new Date(`${dto.header.date}T00:00:00Z`),
          tdPartyLedgerId: null,
          tdUserId: actor,
          tdSessionId: sessionId,
          tdDeviceId: existing?.avh_device_id ?? null,
          tdDrCr: type.partySide === 'DR' ? TenderDrCr.CR : TenderDrCr.DR,
        };
        // notes (55) §5.2 step 6: a payment's cheque takes its book's next
        // leaf HERE, under the book's row lock, in line order — /validate's
        // leaf was only shown. The leaf is the cheque's number from now on.
        const leaves = new Map<number, TakenLeaf>();
        for (const l of instrumentLegs) {
          const ins = l.instrument!;
          if (!ins.issued || !ins.isCheque || !ins.chequeBook) continue;
          const taken = await takeNextLeaf(tx, ins.chequeBook.chequeBookId, actor);
          if (!taken) {
            throwState(
              `Row ${l.lineRowNo}: book ${ins.chequeBook.bookNo} has no leaf left — start a new book`,
              VCH.BOOK_FINISHED,
              `lines.${l.lineRowNo}.instrument.chequeBookId`,
            );
          }
          leaves.set(l.lineRowNo!, taken);
          ins.refNo = taken.leaf;
          ins.nextLeaf = taken.leaf;
        }
        // What the instrument moved: its own money leg. On a payment with TDS
        // the party line is grossed up; the cheque is for the net.
        const paidBy = (l: (typeof instrumentLegs)[number]) =>
          d.legs.find((x) => x.source === 'INSTRUMENT' && x.fromRows[0] === l.lineRowNo)?.amount ??
          l.amount;
        const rows = instrumentLegs.map((l): SaveTenderDetailDto => {
          const ins = l.instrument!;
          const carrier = pdcVouchers.get(l.lineRowNo!);
          return {
            tdRowNo: l.lineRowNo!,
            tdPartyLedgerId: l.ledger.ledId,
            tdTenderId: ins.tender.tndId,
            tdTenderTypeId: ins.tender.typeId,
            // an issued instrument's money left OUR bank, whatever the tender's own ledger;
            // back-office cash in a till branch is the safe's (48 §2.3)
            tdTenderLedgerId:
              till.cashLedgerId && cashLineRows.has(l.lineRowNo!)
                ? till.cashLedgerId
                : ins.issued
                  ? ins.ledgerId
                  : ins.tender.ledgerId,
            tdSettleLedgerId:
              ins.issued || (till.cashLedgerId && cashLineRows.has(l.lineRowNo!))
                ? null
                : ins.tender.settlementLedgerId,
            tdAmount: paidBy(l).toFixed(2),
            tdRefNo: ins.refNo,
            tdBankName: ins.bankName,
            tdInstrumentDate: ins.instrumentDate,
            tdIsPdc: ins.isPostDated,
            tdVoucherId: carrier?.voucherId ?? voucherId,
            cheque: ins.cheque
              ? {
                  drawerName: ins.cheque.drawerName,
                  bankBranch: ins.cheque.bankBranch,
                  ifsc: ins.cheque.ifsc,
                  micr: ins.cheque.micr,
                }
              : null,
          };
        });
        const written = await this.tenderDetail.syncDocumentTenders(tx, scope, rows, actor, {
          tableName: 'voucher register tender',
          screenName: 'Voucher Register',
          entityName: 'Voucher tender',
        });
        const tdByRow = new Map(written.map((t) => [t.tdRowNo, t]));
        // notes (55): who a payment is made out to
        for (const l of instrumentLegs) {
          const ins = l.instrument!;
          const td = tdByRow.get(l.lineRowNo!);
          if (!ins.issued || !td) continue;
          await tx.$executeRaw`
            UPDATE accounts.acc_tender_detail
               SET td_beneficiary_name = ${ins.favouring?.slice(0, 150) ?? null}
             WHERE td_id = ${td.tdId}::uuid AND td_acc_year = ${dto.header.accYear}::char(9)`;
        }
        for (const l of instrumentLegs) {
          const ins = l.instrument!;
          const td = tdByRow.get(l.lineRowNo!);
          if (!td) {
            throw new Error(`voucher ${refno}: tender row for line ${l.lineRowNo} was not written`);
          }
          let cheque: { apdId: string; apdAccYear: string } | null = null;
          if (ins.isCheque) {
            const carrier = pdcVouchers.get(l.lineRowNo!);
            cheque = await tx.accPdcRegister.create({
              data: {
                apdCompanyId: dto.header.companyId,
                apdBranchId: dto.header.branchId,
                apdTenantId: existing?.avh_tenant_id ?? null,
                // The register row lives in the year of the voucher carrying it.
                apdAccYear: carrier?.accYear ?? dto.header.accYear,
                apdTraType: type.partySide === 'DR' ? 'P' : 'R',
                apdPartyId: l.ledger.ledId,
                apdSalesmanId: employeeIds[0] ?? null,
                apdInstrumentType: 'CHEQUE',
                apdInstrumentNo: ins.refNo!,
                apdInstrumentDate: new Date(`${ins.instrumentDate!}T00:00:00Z`),
                apdAmount: paidBy(l),
                apdBankName: ins.bankName,
                apdBankBranch: ins.cheque?.bankBranch ?? null,
                apdIfsc: ins.cheque?.ifsc ?? null,
                apdMicr: ins.cheque?.micr ?? null,
                apdDrawerName: ins.cheque?.drawerName ?? null,
                // received on (R) / issued on (P)
                apdReceivedOn: new Date(`${dto.header.date}T00:00:00Z`),
                // P: the account it is drawn on; R: set when it is deposited
                apdBankLedgerId: ins.issued ? ins.bankLedgerId : null,
                apdChequeBookId: ins.issued
                  ? (leaves.get(l.lineRowNo!)?.chequeBookId ?? null)
                  : null,
                apdFavouring: ins.issued ? ins.favouring : null,
                apdAcPayee: ins.issued ? ins.acPayee : true,
                apdPostingMode: 'ON_RECEIPT',
                apdVoucherId: carrier?.voucherId ?? voucherId,
                apdVoucherAccYear: carrier?.accYear ?? dto.header.accYear,
                apdTenderId: td.tdId,
                apdStatus: 'HELD',
                apdStatusOn: now,
                apdStatusBy: actor,
                apdCreatedBy: actor,
              },
              select: { apdId: true, apdAccYear: true },
            });
          }
          instrumentRefs.set(l.lineRowNo!, {
            tenderId: td.tdId,
            tenderAccYear: dto.header.accYear,
            chequeId: cheque?.apdId ?? null,
            chequeAccYear: cheque?.apdAccYear.trim() ?? null,
          });
        }
      }

      // 9d · notes 126 §1: every cash / bank line now carries its instrument's
      //      tender row — today's voucher and each post-dated one. A typed money
      //      line was refused by the derive (§6); this is the safety net.
      await coverPostedVoucher(
        tx,
        { voucherId, accYear: dto.header.accYear },
        {
          createdBy: actor,
          // a Contra line names its own tender (§6): the from / to sides
          tenders: dto.lines
            .filter((l) => l.tenderId)
            .map((l) => ({ ledgerId: l.ledgerId, drCr: l.drCr, tenderId: l.tenderId! })),
        },
      );
      for (const pdc of pdcVouchers.values()) {
        await coverPostedVoucher(tx, pdc, { createdBy: actor });
      }

      // 10 · bills and allocations — today's on today's voucher, a post-dated
      //      line's on its own (they count from the cheque's date)
      const billCtx = {
        companyId: dto.header.companyId,
        branchId: dto.header.branchId,
        tenantId: existing?.avh_tenant_id ?? null,
        accYear: dto.header.accYear,
        voucherId,
        voucherTypeId: type.typeId,
        voucherNo: voucher.voucherLastNo,
        voucherDate: dto.header.date,
        voucherRefno: refno,
        docDate: p.header.docDate,
        userId: actor,
        sessionId: existing?.avh_session_id ?? null,
        actor,
        now,
      };
      const raisedByLine = new Map<number, RaisedBill>();
      const touched: BillKey[] = [];
      const advancesOf = new Map<string, number>();
      for (const b of d.bills) {
        // notes (57): an advance left on a post-dated cheque line is held from
        // the day the cheque clears, on that cheque's own voucher (the
        // Receipt's rule); today's remainder on today's voucher.
        const carrier = b.isAdvance ? pdcVouchers.get(b.lineRowNo) : undefined;
        const ctxFor = carrier
          ? {
              ...billCtx,
              accYear: carrier.accYear,
              voucherId: carrier.voucherId,
              voucherNo: carrier.lastNo,
              voucherDate: d.postDated.find((x) => x.lineRowNo === b.lineRowNo)!.postsOn,
              voucherRefno: carrier.refno,
            }
          : billCtx;
        const legIds = carrier ? carrier.legIds : legAvIdByDeriveRow;
        let suffix: string | null = null;
        if (b.isAdvance) {
          const seen = (advancesOf.get(`${ctxFor.voucherId}|${b.party.ledId}`) ?? 0) + 1;
          advancesOf.set(`${ctxFor.voucherId}|${b.party.ledId}`, seen);
          suffix = seen > 1 ? String(b.lineRowNo) : null;
        }
        const raised = await raiseBill(tx, ctxFor, b, legIds.get(b.legRowNo) ?? null, suffix);
        raisedByLine.set(b.lineRowNo, raised);
        touched.push(raised);
      }
      touched.push(
        ...(await writeAllocations(
          tx,
          billCtx,
          d.allocations.filter((a) => !a.postDated),
          raisedByLine,
          legAvIdByDeriveRow,
          instrumentRefs,
        )),
      );
      for (const [lineRowNo, carrier] of pdcVouchers) {
        touched.push(
          ...(await writeAllocations(
            tx,
            {
              ...billCtx,
              accYear: carrier.accYear,
              voucherId: carrier.voucherId,
              voucherNo: carrier.lastNo,
              voucherDate: d.postDated.find((x) => x.lineRowNo === lineRowNo)!.postsOn,
              voucherRefno: carrier.refno,
            },
            d.allocations.filter((a) => a.postDated && a.instrumentLineRowNo === lineRowNo),
            raisedByLine,
            carrier.legIds,
            instrumentRefs,
          )),
        );
      }
      if (touched.length > 0) {
        await this.recompute.recomputeBills(tx, touched, now);
      }

      // 11 · the GST view
      if (d.gst) {
        await this.docRegister.write(
          tx,
          this.registerDoc(p, d, voucherId, voucher.voucherLastNo, refno, dto, actor),
          {
            companyEinvoiceFlag:
              d.gst.docFlow === 'OUTWARD' && !!p.party?.gstin
                ? p.company.einvoiceApplicable
                : false,
            interState: d.gst.supplyNature === 'INTER',
          },
        );
      }

      // 12 · the TDS register (a below-threshold row too: it is what the annual
      // threshold counts). One row per deductee — notes (53): a multi-party
      // Payment writes one per party line's party, since 26Q is per deductee.
      for (const t of d.tdsLines) {
        const raised = raisedByLine.get(t.lineRowNo ?? 0) ?? null;
        await tx.$executeRaw`
          INSERT INTO accounts.acc_tds_register (
            atd_company_id, atd_branch_id, atd_tenant_id, atd_acc_year, atd_quarter, atd_direction,
            atd_party_id, atd_pan, atd_party_name, atd_deductee_type, atd_section, atd_rate,
            atd_rate_source, atd_base_amount, atd_tax_amount, atd_voucher_id, atd_voucher_acc_year,
            atd_doc_refno, atd_doc_date, atd_bill_id, atd_bill_acc_year, atd_remarks, atd_created_by
          ) VALUES (
            ${dto.header.companyId}::uuid, ${dto.header.branchId}::uuid, ${existing?.avh_tenant_id ?? null}::uuid,
            ${dto.header.accYear}::char(9), ${quarterOf(dto.header.date)}::bpchar, 'DEDUCTED',
            ${t.party.ledId}::uuid, ${t.party.pan}, ${t.party.name.slice(0, 150)},
            ${t.registerDeductee}, ${t.section}, ${t.rate.toFixed(3)}::numeric,
            ${t.rateSource}, ${t.base.toFixed(2)}::numeric, ${t.tax.toFixed(2)}::numeric,
            ${voucherId}::uuid, ${dto.header.accYear}::char(9),
            ${refno.slice(0, 50)}, ${dto.header.date}::date,
            ${raised?.billId ?? null}::uuid, ${raised?.accYear ?? null}::char(9),
            ${t.reason?.slice(0, 250) ?? null}, ${actor}
          )`;
      }

      // 13 · the trail, then the trial-mode books check
      await appendTxnStatusLog(tx, {
        companyId: dto.header.companyId,
        branchId: dto.header.branchId,
        tenantId: existing?.avh_tenant_id ?? null,
        accYear: dto.header.accYear,
        srcModule: TxnStatusSrcModule.ACCOUNTS,
        srcDocType: statusDocType(type),
        srcDocId: voucherId,
        srcDocRefno: refno,
        event: TxnStatusEvent.POSTED,
        fromStatus: existing ? 'DRAFT' : null,
        toStatus: 'POSTED',
        changedBy: actor,
        changedOn: now,
        deviceId: this.requestContext.getDeviceId() ?? existing?.avh_device_id ?? null,
        sessionId,
      });
      if (till.ref) {
        await this.till.logMoneyDoc(tx, {
          sessionId: till.ref.tssId,
          code:
            moneyDocType === TenderSrcDocType.RECEIPT
              ? TillEventCode.RECEIPT_POSTED
              : TillEventCode.PAYMENT_POSTED,
          srcDocType: moneyDocType === TenderSrcDocType.RECEIPT ? 'RECEIPT' : 'PAYMENT',
          srcDocId: voucherId,
          srcRefno: refno,
          amount: Number(docAmount.toFixed(2)),
          payload: { typeCode: type.typeCode },
        });
      }
      // The parties, and every ledger the instruments posted to (Cheques In
      // Hand among them). A post-dated cheque's party is allowed its
      // un-matured difference — see voucher-books.helper.
      await assertVoucherBooksReconcile(tx, {
        companyId: dto.header.companyId,
        accYear: dto.header.accYear,
        ledgerIds: [
          ...partyIds,
          ...d.legs
            .filter((l) => l.source === 'INSTRUMENT')
            .map((l) => (toSafe(l) ? till.cashLedgerId! : l.ledger.ledId)),
        ],
      });

      const stored = await this.loadHeader(tx, voucherId, dto.header.accYear);
      return this.assemble(tx, stored!, type, rights);
    }
  }

  /**
   * av_row_no runs 1..n per voucher in the order the legs were handed to
   * `postLegs`; the derivation numbers its legs across today's voucher and
   * every post-dated one. This maps a derivation row → the av_id it became.
   */
  private async legIdsByDeriveRow(
    tx: Prisma.TransactionClient,
    voucherId: string,
    accYear: string,
    legs: readonly InternalLeg[],
  ): Promise<Map<number, string>> {
    const rows = await tx.$queryRaw<{ av_id: string; av_row_no: number }[]>`
      SELECT av_id, av_row_no FROM accounts.acc_vouchers
       WHERE av_voucher_id = ${voucherId}::uuid AND av_acc_year = ${accYear}::char(9)
         AND av_is_deleted = false`;
    const byPosition = new Map(rows.map((r) => [r.av_row_no, r.av_id]));
    const out = new Map<number, string>();
    legs.forEach((l, i) => {
      const id = byPosition.get(i + 1);
      if (id) out.set(l.rowNo, id);
    });
    return out;
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §6.11  /delete — a DRAFT only
  // ═════════════════════════════════════════════════════════════════════════

  async deleteDraft(keys: VoucherKeysDto): Promise<DeletePayload> {
    const { userId, actor } = this.caller();
    return this.prisma.$transaction(async (tx) => {
      const stored = await this.lockHeader(tx, keys.voucherId, keys.accYear);
      if (!stored) {
        throwMissing(`No voucher ${keys.voucherId} in ${keys.accYear}`, VCH.NOT_FOUND);
      }
      this.assertScope(stored, keys);
      const type = await this.types.loadTypeById(tx, stored.avh_voucher_type_id);
      const rights = type ? await this.types.rightsFor(tx, userId, type) : null;
      if (!rights?.delete) {
        throwRight('This user may not delete on this voucher type’s menu', VCH.RIGHT_DELETE);
      }
      if (stored.avh_voucher_status !== 'DRAFT') {
        throwState(
          `${stored.avh_voucher_refno ?? keys.voucherId} is ${stored.avh_voucher_status} — a posted voucher is cancelled, never deleted`,
          stored.avh_voucher_status === 'POSTED' ? VCH.POSTED : VCH.CANCELLED,
        );
      }
      const now = new Date();
      await tx.$executeRaw`
        UPDATE accounts.acc_voucher_header
           SET avh_is_deleted = true, avh_is_active = false,
               avh_modified_on = ${now}, avh_modified_by = ${actor}
         WHERE avh_voucher_id = ${keys.voucherId}::uuid AND avh_acc_year = ${keys.accYear}::char(9)`;
      await appendTxnStatusLog(tx, {
        companyId: stored.avh_company_id,
        branchId: stored.avh_branch_id,
        tenantId: stored.avh_tenant_id,
        accYear: stored.avh_acc_year,
        srcModule: TxnStatusSrcModule.ACCOUNTS,
        srcDocType: statusDocType(type!),
        srcDocId: keys.voucherId,
        event: TxnStatusEvent.DELETED,
        fromStatus: 'DRAFT',
        toStatus: 'DRAFT',
        changedBy: actor,
        deviceId: this.requestContext.getDeviceId(),
        changedOn: now,
      });
      return { voucherId: keys.voucherId, accYear: keys.accYear, deleted: true };
    }, TX);
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §6.12  /get
  // ═════════════════════════════════════════════════════════════════════════

  async get(keys: VoucherKeysDto): Promise<VoucherPayload> {
    const { userId } = this.caller();
    const tx = this.prisma as unknown as Prisma.TransactionClient;
    const stored = await this.loadHeader(tx, keys.voucherId, keys.accYear);
    if (!stored) {
      throwMissing(`No voucher ${keys.voucherId} in ${keys.accYear}`, VCH.NOT_FOUND);
    }
    this.assertScope(stored, keys);
    const type = await this.types.loadTypeById(tx, stored.avh_voucher_type_id);
    if (!type) {
      throwMissing('The voucher’s type no longer exists', VCH.NOT_FOUND, 'typeCode');
    }
    // A reversal (`Rev`) is read on the ORIGINAL type's menu.
    const rightsType =
      type.menuId === null && stored.avh_against_voucher_id && stored.avh_against_acc_year
        ? await this.typeOfVoucher(tx, stored.avh_against_voucher_id, stored.avh_against_acc_year)
        : type;
    const rights = await this.types.rightsFor(tx, userId, rightsType ?? type);
    if (!rights.view) {
      throwRight('This user may not view on this voucher type’s menu', VCH.RIGHT_VIEW);
    }
    return this.assemble(tx, stored, type, rights);
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  shared
  // ═════════════════════════════════════════════════════════════════════════

  async loadRegisterType(
    tx: Prisma.TransactionClient,
    typeCode: string,
  ): Promise<VoucherTypeRules> {
    const type = await this.types.loadTypeByCode(tx, typeCode);
    if (!type) {
      throwMissing(
        `No active voucher type '${typeCode}'`,
        VCH.TYPE_NOT_REGISTER,
        'header.typeCode',
      );
    }
    if (!type.inRegister) {
      throwState(
        `${type.typeName} is not a Voucher Register type`,
        VCH.TYPE_NOT_REGISTER,
        'header.typeCode',
      );
    }
    if (type.affectsInventory) {
      throwState(
        `${type.typeName} moves stock — the register never does`,
        VCH.TYPE_INVENTORY,
        'header.typeCode',
      );
    }
    return type;
  }

  async typeOfVoucher(
    tx: Prisma.TransactionClient,
    voucherId: string,
    accYear: string,
  ): Promise<VoucherTypeRules | null> {
    const rows = await tx.$queryRaw<{ avh_voucher_type_id: number }[]>`
      SELECT avh_voucher_type_id FROM accounts.acc_voucher_header
       WHERE avh_voucher_id = ${voucherId}::uuid AND avh_acc_year = ${accYear}::char(9)`;
    return rows[0] ? this.types.loadTypeById(tx, rows[0].avh_voucher_type_id) : null;
  }

  async loadHeader(
    tx: Prisma.TransactionClient,
    voucherId: string,
    accYear: string,
    lock = false,
  ): Promise<StoredVoucher | null> {
    const rows = await tx.$queryRaw<StoredVoucher[]>`
      SELECT h.*, p.led_name AS party_name,
             rv.avh_voucher_refno AS reversal_refno, ag.avh_voucher_refno AS against_refno
        FROM accounts.acc_voucher_header h
        LEFT JOIN accounts.acc_ledger_master p ON p.led_id = h.avh_party_id
        LEFT JOIN accounts.acc_voucher_header rv
               ON rv.avh_voucher_id = h.avh_reversal_voucher_id AND rv.avh_acc_year = h.avh_reversal_acc_year
        LEFT JOIN accounts.acc_voucher_header ag
               ON ag.avh_voucher_id = h.avh_against_voucher_id AND ag.avh_acc_year = h.avh_against_acc_year
       WHERE h.avh_voucher_id = ${voucherId}::uuid AND h.avh_acc_year = ${accYear}::char(9)
         AND h.avh_is_deleted = false
       ${lock ? Prisma.sql`FOR UPDATE OF h` : Prisma.empty}`;
    const r = rows[0];
    if (!r) {
      return null;
    }
    return {
      ...r,
      avh_acc_year: r.avh_acc_year.trim(),
      avh_voucher_status: r.avh_voucher_status.trim(),
    };
  }

  lockHeader(
    tx: Prisma.TransactionClient,
    voucherId: string,
    accYear: string,
  ): Promise<StoredVoucher | null> {
    return this.loadHeader(tx, voucherId, accYear, true);
  }

  /** The four keys: a voucher at another company / branch / year is a 404, never a 403. */
  assertScope(
    stored: StoredVoucher,
    keys: { companyId: string; branchId: string; accYear: string },
  ): void {
    if (
      stored.avh_company_id !== keys.companyId ||
      stored.avh_branch_id !== keys.branchId ||
      stored.avh_acc_year !== keys.accYear
    ) {
      throwMissing('No such voucher at this company / branch / year', VCH.NOT_FOUND);
    }
  }

  private assertDateInYear(date: string, accYear: string): void {
    if (accYearOf(date) !== accYear) {
      throwInvalid(
        `${date} falls in ${accYearOf(date)}, not ${accYear}`,
        VCH.DATE_OUTSIDE_YEAR,
        'header.date',
      );
    }
  }

  /**
   * 40A(3) (plan-till-receipt-payment-expense §3.4): a payment's CASH
   * instruments, per payee, summed with that payee's other cash payments and
   * expenses of the day. WARN as shipped — shown, and on its own never a
   * refusal at /post; a company REFUSE row refuses.
   */
  private async checkCashPaymentLimit(
    tx: Prisma.TransactionClient,
    h: ValidateVoucherDto['header'],
    d: DerivedInternal,
    ctx: VoucherGuardContext,
  ): Promise<void> {
    const cashByPayee = new Map<string, Prisma.Decimal>();
    for (const l of d.legs) {
      const ins = l.instrument;
      if (
        !ins ||
        l.lineRowNo === null ||
        l.postDated ||
        ins.tender.typeId !== CASH_TENDER_TYPE_ID
      ) {
        continue;
      }
      // what the instrument moved: its own money leg (a TDS payment's party line is grossed up)
      const paid =
        d.legs.find((x) => x.source === 'INSTRUMENT' && x.fromRows[0] === l.lineRowNo)?.amount ??
        l.amount;
      cashByPayee.set(
        l.ledger.ledId,
        (cashByPayee.get(l.ledger.ledId) ?? new Prisma.Decimal(0)).plus(paid),
      );
    }
    for (const [payee, cash] of cashByPayee) {
      const hit = await checkCashPaymentLimit(tx, {
        companyId: h.companyId,
        accYear: h.accYear,
        onDate: h.date,
        payeeLedgerId: payee,
        cash,
        excludeDocId: h.voucherId ?? null,
        field: 'lines',
      });
      if (hit?.enforce === 'REFUSE') {
        refuse(ctx, hit.code, hit.message, { field: hit.field });
      } else if (hit) {
        ctx.warnings.push({
          code: hit.code,
          level: hit.enforce === 'INFO' ? 'INFO' : 'WARN',
          message: hit.message,
          field: hit.field,
          overridable: false,
        });
      }
    }
  }

  /** Everything the derivation needs, read once, then `derive()`. */
  private async prepare(
    tx: Prisma.TransactionClient,
    type: VoucherTypeRules,
    rights: VoucherRights,
    dto: ValidateVoucherDto,
    opts: { dryRun: boolean; lock: boolean },
  ): Promise<Prepared> {
    const h = dto.header;
    const ctx = newGuardContext({
      dryRun: opts.dryRun,
      overrides: dto.overrides,
      canOverride: rights.override,
    });
    const company = await loadCompanyFacts(tx, h.companyId);
    if (!company) {
      throwMissing('No such company', VCH.NOT_FOUND, 'header.companyId');
    }

    // the calendar (§7.3 step 2): the year the date falls in, its status, the lock
    // (txn date rule P0: the company's books lock date, not the year's fy_lock_date)
    if (accYearOf(h.date) !== h.accYear) {
      refuse(
        ctx,
        VCH.DATE_OUTSIDE_YEAR,
        `${h.date} falls in ${accYearOf(h.date)}, not ${h.accYear}`,
        { field: 'header.date' },
      );
    }
    const fy = await tx.$queryRaw<{ fy_status: string }[]>`
      SELECT fy_status FROM public.fiscal_years
       WHERE comp_id = ${h.companyId}::uuid AND fy_year_name = ${h.accYear}::char(9) AND is_deleted = false
       LIMIT 1`;
    if (fy[0] && fy[0].fy_status.trim().toUpperCase() !== 'OPEN') {
      refuse(ctx, VCH.YEAR_CLOSED, `Accounting year ${h.accYear} is ${fy[0].fy_status.trim()}`, {
        field: 'header.accYear',
      });
    }
    const booksLock = await readBooksLockDate(tx, h.companyId);
    if (booksLock && h.date <= booksLock) {
      refuse(
        ctx,
        VCH.PERIOD_LOCKED,
        `The books are locked up to ${booksLock}; ${h.date} cannot be posted into`,
        { field: 'header.date' },
      );
    }

    const lines: TypedLineInput[] = dto.lines.map((l) => ({
      rowNo: l.rowNo,
      drCr: l.drCr,
      ledgerId: l.ledgerId,
      amount: new Prisma.Decimal(l.amount),
      remarks: l.remarks?.trim() || null,
      gst: l.gst
        ? {
            taxId: l.gst.taxId,
            hsn: l.gst.hsn ?? null,
            itcEligibility: l.gst.itcEligibility ?? null,
          }
        : null,
      tdsBase: l.tdsBase ?? null,
      tenderId: l.tenderId ?? null,
      instrument: l.instrument
        ? {
            tenderId: l.instrument.tenderId,
            refNo: l.instrument.refNo ?? null,
            instrumentDate: l.instrument.instrumentDate ?? null,
            bankName: l.instrument.bankName ?? null,
            bankLedgerId: l.instrument.bankLedgerId ?? null,
            chequeBookId: l.instrument.chequeBookId ?? null,
            favouring: l.instrument.favouring ?? null,
            acPayee: l.instrument.acPayee ?? null,
            cheque: l.instrument.cheque
              ? {
                  drawerName: l.instrument.cheque.drawerName ?? null,
                  bankBranch: l.instrument.cheque.bankBranch ?? null,
                  ifsc: l.instrument.cheque.ifsc ?? null,
                  micr: l.instrument.cheque.micr ?? null,
                }
              : null,
          }
        : null,
    }));
    const allocations: AllocationInput[] = (dto.allocations ?? []).map((a, index) => ({
      index,
      lineRowNo: a.lineRowNo,
      billId: a.billId,
      billAccYear: a.billAccYear,
      amount: new Prisma.Decimal(a.amount),
    }));

    const ledgerIds = lines.map((l) => l.ledgerId);
    if (h.partyId) ledgerIds.push(h.partyId);
    // notes (55): a payment's instruments name the bank account they leave
    for (const l of lines) {
      if (l.instrument?.bankLedgerId) ledgerIds.push(l.instrument.bankLedgerId);
    }
    const [ledgers, instrumentLedgers, generatedRoleLedgers, taxRates] = await Promise.all([
      loadLedgerFacts(tx, h.companyId, ledgerIds),
      loadInstrumentLedgers(tx, h.companyId),
      loadGeneratedRoleLedgers(tx, h.companyId, h.branchId),
      loadTaxRates(
        tx,
        lines.filter((l) => l.gst).map((l) => l.gst!.taxId),
      ),
    ]);
    const party = h.partyId ? (ledgers.get(h.partyId) ?? null) : null;
    // Pending GRNs S-F (N4): the placeholder supplier (SUPPLIER NOT KNOWN) on the header or any line — /validate lists it, /post refuses it
    const placeholders = await unknownSupplierLedgers(tx, ledgerIds);
    if (placeholders.size) {
      const isPh = (id: string | null | undefined) => !!id && placeholders.has(id.toLowerCase());
      if (isPh(h.partyId)) refuse(ctx, 'PUR_UNKNOWN_SUPPLIER_NOT_HERE', 'SUPPLIER NOT KNOWN is only for goods received on a GRN — pick the real supplier.', { field: 'header.partyId' });
      lines.forEach((l, i) => {
        if (isPh(l.ledgerId)) refuse(ctx, 'PUR_UNKNOWN_SUPPLIER_NOT_HERE', 'SUPPLIER NOT KNOWN is only for goods received on a GRN — pick the real supplier.', { field: `lines.${i}.ledgerId`, line: l.rowNo });
      });
    }

    // every (role, rate, nature) the band could ask for — one round trip
    const asks: RoleLedgerAsk[] = [];
    if (type.gstRegister && type.gstSide) {
      const prefix = type.gstSide === 'INPUT' ? 'INPUT_' : 'OUTPUT_';
      const taxIds = [...new Set(lines.filter((l) => l.gst).map((l) => l.gst!.taxId))];
      for (const taxId of taxIds) {
        for (const nature of ['INTRA', 'INTER'] as const) {
          for (const c of ['CGST', 'SGST', 'IGST', 'CESS']) {
            asks.push({ role: `${prefix}${c}`, taxId, supplyNature: nature });
          }
          if (h.reverseCharge && type.gstSide === 'INPUT') {
            for (const c of ['CGST', 'SGST', 'IGST']) {
              asks.push({ role: `RCM_${c}_PAYABLE`, taxId, supplyNature: nature });
            }
          }
        }
      }
    }
    if (type.tdsMode === 'DEDUCT') {
      asks.push({ role: 'TDS_PAYABLE', taxId: null, supplyNature: null });
    }
    const roleLedgers = await resolveRoleLedgerMap(tx, h.companyId, h.branchId, asks);

    const creditDaysByLedger = new Map<string, number>();
    const partyLedgers = new Set<string>();
    if (party) partyLedgers.add(party.ledId);
    for (const l of lines) {
      const f = ledgers.get(l.ledgerId);
      if (f && (f.isParty || f.isBillByBill)) partyLedgers.add(f.ledId);
    }
    for (const id of partyLedgers) {
      creditDaysByLedger.set(id, await loadPartyCreditDays(tx, id));
    }

    let tds: DeriveInput['tds'] = null;
    if (type.tdsMode === 'DEDUCT' && party?.isTdsApplicable && party.tdsSection) {
      const [rate, annualBaseSoFar] = await Promise.all([
        loadTdsRate(tx, h.companyId, party.tdsSection, party.tdsDeducteeType, h.date),
        loadTdsAnnualBase(tx, h.companyId, party.ledId, h.accYear, party.tdsSection),
      ]);
      tds = { rate, annualBaseSoFar };
    }
    // notes (53): a multi-party type deducts per party line, so the same two
    // facts are loaded for every TDS-applicable party ledger on the lines.
    const tdsByParty = new Map<string, NonNullable<DeriveInput['tds']>>();
    if (type.tdsMode === 'DEDUCT' && type.partyMode === 'MANY') {
      for (const l of lines) {
        const f = ledgers.get(l.ledgerId);
        if (!f || tdsByParty.has(f.ledId)) continue;
        if (!(f.isParty || f.isBillByBill) || !f.isTdsApplicable || !f.tdsSection) continue;
        const [rate, annualBaseSoFar] = await Promise.all([
          loadTdsRate(tx, h.companyId, f.tdsSection, f.tdsDeducteeType, h.date),
          loadTdsAnnualBase(tx, h.companyId, f.ledId, h.accYear, f.tdsSection),
        ]);
        tdsByParty.set(f.ledId, { rate, annualBaseSoFar });
      }
    }

    const bills = await loadBills(tx, allocations, opts.lock);

    // notes (54): the tenders the instrument lines name; the cheque numbers
    // already registered for a party in the year the cheque posts
    // (ux_apd_instrument); the years a post-dated cheque would post into that
    // are not OPEN or are locked as at its date.
    const tenders = await loadTenderFacts(tx, [
      ...lines.filter((l) => l.instrument).map((l) => l.instrument!.tenderId),
      // notes 126 §6: a Contra line's own tender
      ...lines.filter((l) => l.tenderId).map((l) => l.tenderId!),
    ]);
    const registeredCheques = new Set<string>();
    const closedYears = new Map<string, string>();
    // notes (55): an ISSUED cheque (a payment's) sends no number — the book
    // hands out the leaf — so only a RECEIVED cheque is looked up by number;
    // every cheque's posting year is checked.
    const chequeLines = lines.filter(
      (l) => l.instrument && (tenders.get(l.instrument.tenderId)?.typeId ?? 0) === 5,
    );
    const receivedCheques =
      type.partySide === 'DR' ? [] : chequeLines.filter((l) => l.instrument!.refNo);
    if (chequeLines.length > 0) {
      const years = [...new Set(chequeLines.map((l) => accYearOfDate(chequeDay(l, h.date))))];
      const rows =
        receivedCheques.length === 0
          ? []
          : await tx.$queryRaw<{ key: string }[]>`
        SELECT r.apd_party_id || '|' || r.apd_instrument_no || '|' || r.apd_acc_year AS key
          FROM accounts.acc_pdc_register r
         WHERE r.apd_company_id = ${h.companyId}::uuid
           AND r.apd_instrument_type = 'CHEQUE'
           AND r.apd_tra_type = 'R'
           AND r.apd_acc_year = ANY(${years}::bpchar[])
           AND r.apd_is_deleted = false AND r.apd_status <> 'CANCELLED'
           AND (r.apd_party_id, r.apd_instrument_no) IN (${Prisma.join(
             receivedCheques.map((l) => Prisma.sql`(${l.ledgerId}::uuid, ${l.instrument!.refNo!})`),
           )})`;
      rows.forEach((r) => registeredCheques.add(r.key.replace(/\s+\|/g, '|').trim()));
      const fys = await tx.$queryRaw<{ fy_year_name: string; fy_status: string }[]>`
        SELECT fy_year_name, fy_status FROM public.fiscal_years
         WHERE comp_id = ${h.companyId}::uuid AND fy_year_name = ANY(${years}::bpchar[])
           AND is_deleted = false`;
      // Txn date rule P0: the company's books lock date (one for every year), not fy_lock_date.
      const lock = await readBooksLockDate(tx, h.companyId);
      for (const y of fys) {
        const name = y.fy_year_name.trim();
        if (y.fy_status.trim().toUpperCase() !== 'OPEN') {
          closedYears.set(name, y.fy_status.trim());
          continue;
        }
        const latest = chequeLines
          .map((l) => chequeDay(l, h.date))
          .filter((d) => accYearOfDate(d) === name)
          .sort()
          .pop();
        if (lock && latest && latest <= lock) {
          closedYears.set(name, `locked up to ${lock}`);
        }
      }
    }

    // the party's document number, seen before? (ux_avh_doc_refno / ux_abl_doc_refno, then softer)
    let docRefnoClash: DeriveInput['docRefnoClash'] = null;
    const docRefno = h.docRefno?.trim() || null;
    if (docRefno && party) {
      const [hit] = await tx.$queryRaw<{ exact: bigint; other: bigint; bill: bigint }[]>`
        SELECT
          (SELECT count(*) FROM accounts.acc_voucher_header x
            WHERE x.avh_company_id = ${h.companyId}::uuid AND x.avh_party_id = ${party.ledId}::uuid
              AND x.avh_voucher_type_id = ${type.typeId}::int AND x.avh_acc_year = ${h.accYear}::char(9)
              AND x.avh_doc_refno = ${docRefno} AND x.avh_is_deleted = false
              AND x.avh_voucher_status <> 'CANCELLED'
              AND (${h.voucherId ?? null}::uuid IS NULL OR x.avh_voucher_id <> ${h.voucherId ?? null}::uuid)) AS exact,
          (SELECT count(*) FROM accounts.acc_voucher_header x
            WHERE x.avh_company_id = ${h.companyId}::uuid AND x.avh_party_id = ${party.ledId}::uuid
              AND x.avh_doc_refno = ${docRefno} AND x.avh_is_deleted = false
              AND x.avh_voucher_status <> 'CANCELLED'
              AND (${h.voucherId ?? null}::uuid IS NULL OR x.avh_voucher_id <> ${h.voucherId ?? null}::uuid)) AS other,
          (SELECT count(*) FROM accounts.acc_bill_balance b
            WHERE b.abl_company_id = ${h.companyId}::uuid AND b.abl_party_id = ${party.ledId}::uuid
              AND b.abl_bill_type = ${type.raiseBillType ?? ''} AND b.abl_acc_year = ${h.accYear}::char(9)
              AND b.abl_doc_refno = ${docRefno} AND b.abl_is_deleted = false) AS bill`;
      if (Number(hit.exact) > 0 || (type.billwiseMode === 'RAISE' && Number(hit.bill) > 0)) {
        docRefnoClash = 'INDEX';
      } else if (Number(hit.other) > 0) {
        docRefnoClash = 'OTHER';
      }
    }

    // notes (55): the books a payment's cheques take their leaves from
    const chequeBooks = await loadChequeBooks(
      tx,
      lines.map((l) => l.instrument?.chequeBookId ?? '').filter(Boolean),
    );

    const backdateMode = await this.backdateMode(tx, h.companyId);
    const allowAdvance = await this.allowAdvance(tx, h.companyId);
    const input: DeriveInput = {
      type,
      header: {
        date: h.date,
        partyId: h.partyId ?? null,
        posStcd: h.posStcd?.trim() || null,
        reverseCharge: h.reverseCharge ?? false,
        docRefno,
      },
      lines,
      allocations,
      newBill: dto.newBill ? { dueDays: dto.newBill.dueDays ?? null } : null,
      company,
      ledgers,
      instrumentLedgers,
      generatedRoleLedgers,
      taxRates,
      roleLedgers,
      party,
      creditDaysByLedger,
      tds,
      tdsByParty,
      bills,
      docRefnoClash,
      backdateMode,
      allowAdvance,
      // Txn date rule P0 §4.4 (J): the shop's business day, not the UTC calendar day.
      today: await businessTodayFor(tx, { companyId: h.companyId, branchId: h.branchId }),
      ctx,
      tenders,
      registeredCheques,
      closedYears,
      chequeBooks,
    };
    const derived = derive(input);
    if (type.nature === 'PAYMENT') {
      await this.checkCashPaymentLimit(tx, h, derived, ctx);
    }
    return {
      type,
      rights,
      company,
      party,
      ledgers,
      derived,
      ctx,
      header: {
        date: h.date,
        docRefno,
        docDate: h.docDate ?? null,
        usrRefno: h.usrRefno?.trim() || null,
        remarks: h.remarks?.trim() || null,
        posStcd: h.posStcd?.trim() || null,
        reverseCharge: h.reverseCharge ?? false,
      },
    };
  }

  /** notes (57): `accounts.voucher_allow_advance` through the settings resolver; absent = true. */
  private async allowAdvance(tx: Prisma.TransactionClient, companyId: string): Promise<boolean> {
    const [row] = await tx.$queryRaw<{ value: string | null }[]>`
      SELECT out_effective_value AS value
        FROM public.fn_app_settings_effective(${companyId}::uuid, NULL::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = ${ALLOW_ADVANCE_SETTING}`;
    const token = row?.value?.trim().toLowerCase();
    return !(token === 'false' || token === '0' || token === 'no' || token === 'off');
  }

  /** `accounts.backdate_mode` (OFF | WARN | REFUSE) through the settings resolver; absent = OFF. */
  private async backdateMode(
    tx: Prisma.TransactionClient,
    companyId: string,
  ): Promise<'OFF' | 'WARN' | 'REFUSE'> {
    const [row] = await tx.$queryRaw<{ value: string | null }[]>`
      SELECT out_effective_value AS value
        FROM public.fn_app_settings_effective(${companyId}::uuid, NULL::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = ${BACKDATE_SETTING}`;
    const token = row?.value?.trim().toUpperCase();
    return token === 'WARN' || token === 'REFUSE' ? token : 'OFF';
  }

  /** §7.3 step 11 — the GST document, a snapshot of the party as it is today. */
  private registerDoc(
    p: Prepared,
    d: DerivedInternal,
    voucherId: string,
    voucherNo: bigint,
    refno: string,
    dto: PostVoucherDto,
    actor: string,
  ): RegisterDoc {
    const g = d.gst!;
    const party = p.party!;
    const supplyNature = g.supplyNature === 'INTER' ? 'INTER_STATE' : 'INTRA_STATE';
    const tax = g.cgst.plus(g.sgst).plus(g.igst).plus(g.cess);
    const billValue = g.reverseCharge ? g.taxable : g.taxable.plus(tax);
    const n = (v: Prisma.Decimal): number => Number(v.toFixed(2));
    const services = g.lines.filter((l) => l.isService).length;
    const lines: RegisterDetailLine[] = g.lines.map((l) => {
      const ledger = p.ledgers.get(l.taxableLedgerId);
      const lineTax = l.cgst.plus(l.sgst).plus(l.igst).plus(l.cess);
      return {
        rowNo: l.rowNo,
        description: ledger?.name ?? null,
        hsnCode: l.hsn,
        qty: 1,
        rate: n(l.taxable),
        discount: 0,
        isService: l.isService,
        taxableValue: n(l.taxable),
        taxId: l.rate.taxId,
        totalTaxRate: Number(l.rate.ratePerc.toString()),
        cgstRate: Number(l.rate.cgstPerc.toString()),
        sgstRate: Number(l.rate.sgstPerc.toString()),
        igstRate: Number(l.rate.igstPerc.toString()),
        cessRate: Number(l.rate.cessPerc.toString()),
        cgstAmount: n(l.cgst),
        sgstAmount: n(l.sgst),
        igstAmount: n(l.igst),
        cessAmount: n(l.cess),
        otherAmount: 0,
        totalValue: n(l.taxable.plus(lineTax)),
        billValue: n(g.reverseCharge ? l.taxable : l.taxable.plus(lineTax)),
        taxability: detailTaxability(l.rate.taxability),
        supplyNature,
        taxableLedgerId: l.taxableLedgerId,
        cgstLedgerId: l.cgstLedgerId,
        sgstLedgerId: l.sgstLedgerId,
        igstLedgerId: l.igstLedgerId,
        cessLedgerId: l.cessLedgerId,
        itcEligibility: l.itcEligibility as RegisterDetailLine['itcEligibility'],
      };
    });
    return {
      companyId: dto.header.companyId,
      branchId: dto.header.branchId,
      accYear: dto.header.accYear,
      voucherId,
      voucherTypeId: p.type.typeId,
      voucherNo,
      voucherDate: dto.header.date,
      voucherRefno: refno,
      sourceModule: 'ACCOUNTS',
      sourceDocId: voucherId,
      docType: g.docType,
      tranNature: g.tranNature,
      docFlow: g.docFlow,
      docSign: g.docSign,
      docNo: refno,
      docDate: dto.header.date,
      docRefNo: p.header.docRefno,
      taxability: lines.every((l) => l.taxability === lines[0].taxability)
        ? lines[0].taxability
        : 'MIXED',
      supplyClass: services === 0 ? 'GOODS' : services === lines.length ? 'SERVICES' : 'MIXED',
      supplyNature,
      placeOfSupplyCode: g.posStcd,
      placeOfSupplyName: null,
      isReverseCharge: g.reverseCharge,
      igstOnIntra: false,
      partyType: g.docFlow === 'INWARD' ? 'VENDOR' : 'CUSTOMER',
      partyId: party.ledId,
      partyName: party.name,
      partyAddr1: party.addr1,
      partyAddr2: party.addr2,
      partyAddr3: party.addr3,
      partyLocation: party.city,
      partyPin: party.pin,
      partyStateCode: party.stateCode,
      partyStateName: party.stateName,
      partyGstType: party.gstType,
      partyGstin: party.gstin,
      grossValue: n(g.taxable),
      discountValue: 0,
      taxableValue: n(g.taxable),
      cgstValue: n(g.cgst),
      sgstValue: n(g.sgst),
      igstValue: n(g.igst),
      cessValue: n(g.cess),
      stateCessValue: 0,
      tcsValue: 0,
      otherCharge: 0,
      roundOff: 0,
      billValue: n(billValue),
      remarks: p.header.remarks,
      createdBy: actor,
      lines,
    };
  }

  /** notes (54): the tender rows this voucher took, each with its cheque register row. */
  private async loadInstruments(
    tx: Prisma.TransactionClient,
    s: StoredVoucher,
  ): Promise<VoucherInstrumentPayload[]> {
    const rows = await tx.$queryRaw<
      {
        td_id: string;
        td_acc_year: string;
        td_row_no: number;
        td_party_ledger_id: string;
        party_name: string | null;
        td_tender_id: string;
        tnd_name: string | null;
        td_tender_type_id: number;
        ttm_type_name: string | null;
        td_tender_ledger_id: string;
        td_settle_ledger_id: string | null;
        td_amount: Prisma.Decimal;
        td_ref_no: string | null;
        td_instrument_date: Date | null;
        td_bank_name: string | null;
        td_is_pdc: boolean;
        td_voucher_id: string | null;
        cv_refno: string | null;
        cv_date: Date | null;
        apd_id: string | null;
        apd_acc_year: string | null;
        apd_status: string | null;
        apd_bank_ledger_id: string | null;
        apd_drawer_name: string | null;
        apd_bank_branch: string | null;
        apd_ifsc: string | null;
        apd_micr: string | null;
        td_dr_cr: string;
        td_beneficiary_name: string | null;
        apd_cheque_book_id: string | null;
        acb_book_no: string | null;
        apd_favouring: string | null;
        apd_ac_payee: boolean | null;
        apd_tra_type: string | null;
      }[]
    >`
      SELECT t.td_dr_cr, t.td_beneficiary_name,
             r.apd_cheque_book_id, r.acb_book_no, r.apd_favouring, r.apd_ac_payee, r.apd_tra_type,
             t.td_id, t.td_acc_year, t.td_row_no, t.td_party_ledger_id, p.led_name AS party_name,
             t.td_tender_id, m.tnd_name, t.td_tender_type_id, y.ttm_type_name,
             t.td_tender_ledger_id, t.td_settle_ledger_id, t.td_amount, t.td_ref_no,
             t.td_instrument_date, t.td_bank_name, t.td_is_pdc, t.td_voucher_id,
             cv.avh_voucher_refno AS cv_refno, cv.avh_voucher_date AS cv_date,
             r.apd_id, r.apd_acc_year, r.apd_status, r.apd_bank_ledger_id,
             r.apd_drawer_name, r.apd_bank_branch, r.apd_ifsc, r.apd_micr
        FROM accounts.acc_tender_detail t
        LEFT JOIN accounts.acc_ledger_master p ON p.led_id = t.td_party_ledger_id
        LEFT JOIN accounts.acc_tender_master m ON m.tnd_id = t.td_tender_id
        LEFT JOIN accounts.acc_tender_types  y ON y.ttm_type_id = t.td_tender_type_id
        LEFT JOIN accounts.acc_voucher_header cv ON cv.avh_voucher_id = t.td_voucher_id
        LEFT JOIN LATERAL (
          SELECT x.apd_id, x.apd_acc_year, x.apd_status, x.apd_bank_ledger_id,
                 x.apd_drawer_name, x.apd_bank_branch, x.apd_ifsc, x.apd_micr,
                 x.apd_cheque_book_id, b.acb_book_no, x.apd_favouring, x.apd_ac_payee, x.apd_tra_type
            FROM accounts.acc_pdc_register x
            LEFT JOIN accounts.acc_cheque_book b ON b.acb_id = x.apd_cheque_book_id
           WHERE x.apd_tender_id = t.td_id AND x.apd_is_deleted = false
           ORDER BY x.apd_created_on DESC LIMIT 1) r ON true
       WHERE t.td_src_doc_id = ${s.avh_voucher_id}::uuid
         AND t.td_is_deleted = false AND t.td_is_voided = false
         -- notes 128 §3: the voucher's instruments, not the server's label rows
         -- (a Contra line's tender, a line coverPostedVoucher labelled)
         AND t.td_src_doc_type <> 'VOUCHER'
       ORDER BY t.td_row_no`;
    const iso = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 10) : null);
    return rows.map((r) => ({
      tdId: r.td_id,
      tdAccYear: r.td_acc_year.trim(),
      lineRowNo: r.td_row_no,
      partyId: r.td_party_ledger_id,
      partyName: r.party_name,
      tenderId: r.td_tender_id,
      tenderName: r.tnd_name,
      tenderTypeId: r.td_tender_type_id,
      tenderTypeName: r.ttm_type_name,
      ledgerId: r.td_settle_ledger_id ?? r.td_tender_ledger_id,
      amount: Number(new Prisma.Decimal(r.td_amount).toFixed(2)),
      refNo: r.td_ref_no,
      instrumentDate: iso(r.td_instrument_date),
      bankName: r.td_bank_name,
      isCheque: r.td_tender_type_id === 5,
      isPostDated: r.td_is_pdc,
      voucherId: r.td_voucher_id,
      voucherRefno: r.cv_refno,
      voucherDate: iso(r.cv_date),
      cheque:
        r.td_tender_type_id === 5
          ? {
              drawerName: r.apd_drawer_name,
              bankBranch: r.apd_bank_branch,
              ifsc: r.apd_ifsc,
              micr: r.apd_micr,
            }
          : null,
      pdcId: r.apd_id,
      pdcAccYear: r.apd_acc_year?.trim() ?? null,
      pdcStatus: r.apd_status,
      pdcBankLedgerId: r.apd_bank_ledger_id,
      // a paid tender goes out CR (the party DR); a received one comes in DR
      issued: r.td_dr_cr.trim() === 'CR',
      // a paid tender's row names the bank it left (cash: the cash ledger, no bank)
      bankLedgerId:
        r.apd_bank_ledger_id ??
        (r.td_dr_cr.trim() === 'CR' && r.td_tender_type_id !== 1 ? r.td_tender_ledger_id : null),
      leaf: r.apd_tra_type === 'P' ? r.td_ref_no : null,
      chequeBookId: r.apd_cheque_book_id,
      bookNo: r.acb_book_no,
      favouring: r.apd_favouring ?? r.td_beneficiary_name,
      acPayee: r.apd_tra_type === 'P' ? r.apd_ac_payee : null,
    }));
  }

  /** The allocation rows a voucher wrote, with the counter-rows a cancel filed against them. */
  private async allocationRows(
    tx: Prisma.TransactionClient,
    voucherId: string,
    accYear: string,
  ): Promise<VoucherAllocationPayload[]> {
    const n = (v: Prisma.Decimal): number => Number(new Prisma.Decimal(v).toFixed(2));
    const adjRows = await tx.$queryRaw<
      {
        abj_id: string;
        abj_row_no: number;
        abj_bill_id: string;
        abj_bill_acc_year: string;
        abl_doc_refno: string | null;
        abl_bill_type: string | null;
        abj_against_bill_id: string | null;
        abj_against_bill_acc_year: string | null;
        abj_adj_type: string;
        abj_dr_cr: string;
        abj_amount: Prisma.Decimal;
        abj_adj_date: Date;
        abj_reversal_of_id: string | null;
      }[]
    >`
      SELECT j.abj_id, j.abj_row_no, j.abj_bill_id, j.abj_bill_acc_year, b.abl_doc_refno, b.abl_bill_type,
             j.abj_against_bill_id, j.abj_against_bill_acc_year, j.abj_adj_type, j.abj_dr_cr,
             j.abj_amount, j.abj_adj_date, j.abj_reversal_of_id
        FROM accounts.acc_bill_adjustment j
        LEFT JOIN accounts.acc_bill_balance b ON b.abl_id = j.abj_bill_id AND b.abl_acc_year = j.abj_bill_acc_year
       WHERE j.abj_is_deleted = false
         AND ((j.abj_voucher_id = ${voucherId}::uuid AND j.abj_voucher_acc_year = ${accYear}::char(9))
           -- the counter-rows a cancel filed against the REVERSAL voucher, shown with what they undo
           OR j.abj_reversal_of_id IN (SELECT o.abj_id FROM accounts.acc_bill_adjustment o
                                        WHERE o.abj_voucher_id = ${voucherId}::uuid
                                          AND o.abj_voucher_acc_year = ${accYear}::char(9)))
       ORDER BY (j.abj_reversal_of_id IS NOT NULL), j.abj_row_no`;
    return adjRows.map((r) => ({
      abjId: r.abj_id,
      rowNo: r.abj_row_no,
      billId: r.abj_bill_id,
      billAccYear: r.abj_bill_acc_year.trim(),
      billRefno: r.abl_doc_refno,
      billType: r.abl_bill_type,
      againstBillId: r.abj_against_bill_id,
      againstBillAccYear: r.abj_against_bill_acc_year?.trim() ?? null,
      adjType: r.abj_adj_type,
      drCr: r.abj_dr_cr.trim() as DrCr,
      amount: n(r.abj_amount),
      adjDate: r.abj_adj_date.toISOString().slice(0, 10),
      isReversal: r.abj_reversal_of_id !== null,
      reversalOfId: r.abj_reversal_of_id,
    }));
  }

  /** §6.12 — header + legs + allocations + bills + GST doc + TDS + rights + locks. */
  async assemble(
    tx: Prisma.TransactionClient,
    s: StoredVoucher,
    type: VoucherTypeRules,
    rights: VoucherRights,
  ): Promise<VoucherPayload> {
    const n = (v: Prisma.Decimal | number | string | null | undefined): number =>
      Number(new Prisma.Decimal(v ?? 0).toFixed(2));
    const iso = (d: Date | null | undefined): string | null =>
      d ? d.toISOString().slice(0, 10) : null;
    const ts = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);
    const status = s.avh_voucher_status as VoucherStatus;

    const legRows = await tx.$queryRaw<
      {
        av_id: string;
        av_row_no: number;
        av_dr_cr: string;
        av_ledger_id: string;
        led_name: string;
        acc_group_name: string | null;
        av_amount: Prisma.Decimal;
        av_role: string | null;
        av_remarks: string | null;
        av_opp_ledger_id: string | null;
      }[]
    >`
      SELECT v.av_id, v.av_row_no, v.av_dr_cr, v.av_ledger_id, l.led_name, g.acc_group_name,
             v.av_amount, v.av_role, v.av_remarks, v.av_opp_ledger_id
        FROM accounts.acc_vouchers v
        JOIN accounts.acc_ledger_master l ON l.led_id = v.av_ledger_id
        LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
       WHERE v.av_voucher_id = ${s.avh_voucher_id}::uuid AND v.av_acc_year = ${s.avh_acc_year}::char(9)
         AND v.av_is_deleted = false
       ORDER BY v.av_row_no`;
    // The generated party leg is the LAST leg on the party's ledger on the party side.
    // Keyed on the STORED header party, not the type's mode today: a voucher
    // posted while its type was ONE keeps its party after the type turned MANY
    // (notes 53, RcpV / PmtV), and a MANY voucher never stores one.
    let partyLegRow = -1;
    if (s.avh_party_id) {
      for (const r of legRows) {
        if (r.av_ledger_id === s.avh_party_id && r.av_dr_cr.trim() === type.partySide)
          partyLegRow = r.av_row_no;
      }
    }
    // notes (54): the instruments this voucher took, with their cheque state,
    // and the post-dated cheques' own vouchers.
    const instruments = await this.loadInstruments(tx, s);
    const pdcHeaders = await tx.accVoucherHeader.findMany({
      where: receiptPdcVoucherWhere({
        avhVoucherId: s.avh_voucher_id,
        avhVoucherTypeId: s.avh_voucher_type_id,
      }),
      select: {
        avhVoucherId: true,
        avhAccYear: true,
        avhVoucherRefno: true,
        avhVoucherDate: true,
        avhVoucherStatus: true,
        avhPartyId: true,
        party: { select: { ledName: true } },
        reversalVoucher: { select: { avhVoucherRefno: true } },
      },
      orderBy: [{ avhVoucherDate: 'asc' }, { avhVoucherNo: 'asc' }],
    });
    const legs: VoucherLegPayload[] = attachInstruments(
      legRows.map((r) => ({
        avId: r.av_id,
        rowNo: r.av_row_no,
        drCr: r.av_dr_cr.trim() as DrCr,
        ledgerId: r.av_ledger_id,
        ledgerName: r.led_name,
        groupName: r.acc_group_name,
        amount: n(r.av_amount),
        role: r.av_role,
        generated: (r.av_role !== null && GENERATED.has(r.av_role)) || r.av_row_no === partyLegRow,
        remarks: r.av_remarks,
        oppLedgerId: r.av_opp_ledger_id,
        instrument: null,
      })),
      instruments.filter((i) => i.voucherId === s.avh_voucher_id),
      type,
    );
    const pdcVouchers: VoucherPdcVoucherPayload[] = [];
    for (const h of pdcHeaders) {
      const pdcLegs = await tx.$queryRaw<
        {
          av_id: string;
          av_row_no: number;
          av_dr_cr: string;
          av_ledger_id: string;
          led_name: string;
          acc_group_name: string | null;
          av_amount: Prisma.Decimal;
          av_role: string | null;
          av_remarks: string | null;
          av_opp_ledger_id: string | null;
        }[]
      >`
        SELECT v.av_id, v.av_row_no, v.av_dr_cr, v.av_ledger_id, l.led_name, g.acc_group_name,
               v.av_amount, v.av_role, v.av_remarks, v.av_opp_ledger_id
          FROM accounts.acc_vouchers v
          JOIN accounts.acc_ledger_master l ON l.led_id = v.av_ledger_id
          LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
         WHERE v.av_voucher_id = ${h.avhVoucherId}::uuid AND v.av_acc_year = ${h.avhAccYear}::char(9)
           AND v.av_is_deleted = false
         ORDER BY v.av_row_no`;
      const pdcAdj = await this.allocationRows(tx, h.avhVoucherId, h.avhAccYear.trim());
      pdcVouchers.push({
        voucherId: h.avhVoucherId,
        accYear: h.avhAccYear.trim(),
        voucherRefno: h.avhVoucherRefno,
        date: iso(h.avhVoucherDate)!,
        status: h.avhVoucherStatus.trim() as VoucherStatus,
        partyId: h.avhPartyId,
        partyName: h.party?.ledName ?? null,
        reversalRefno: h.reversalVoucher?.avhVoucherRefno ?? null,
        legs: attachInstruments(
          pdcLegs.map((r) => ({
            avId: r.av_id,
            rowNo: r.av_row_no,
            drCr: r.av_dr_cr.trim() as DrCr,
            ledgerId: r.av_ledger_id,
            ledgerName: r.led_name,
            groupName: r.acc_group_name,
            amount: n(r.av_amount),
            role: r.av_role,
            generated: r.av_role !== null && GENERATED.has(r.av_role),
            remarks: r.av_remarks,
            oppLedgerId: r.av_opp_ledger_id,
            instrument: null,
          })),
          instruments.filter((i) => i.voucherId === h.avhVoucherId),
          type,
        ),
        allocations: pdcAdj,
      });
    }
    const chequeMoved =
      status === 'POSTED' &&
      (await tx.accPdcRegister.count({
        where: {
          ...(await receiptChequeFilter(tx, {
            receiptVoucherId: s.avh_voucher_id,
            voucherIds: [s.avh_voucher_id, ...pdcHeaders.map((h) => h.avhVoucherId)],
          })),
          apdIsDeleted: false,
          apdStatus: { not: 'HELD' },
        },
      })) > 0;

    const allocations = await this.allocationRows(tx, s.avh_voucher_id, s.avh_acc_year);

    const billRows = await tx.$queryRaw<
      {
        abl_id: string;
        abl_acc_year: string;
        abl_bill_type: string;
        abl_doc_refno: string;
        abl_doc_date: Date;
        abl_due_date: Date | null;
        abl_dr_cr: string;
        abl_bill_amount: Prisma.Decimal;
        abl_alloc_amount: Prisma.Decimal;
        abl_pending_amount: Prisma.Decimal | null;
        abl_status: string | null;
        abl_is_deleted: boolean;
      }[]
    >`
      SELECT abl_id, abl_acc_year, abl_bill_type, abl_doc_refno, abl_doc_date, abl_due_date, abl_dr_cr,
             abl_bill_amount, abl_alloc_amount, abl_pending_amount, abl_status, abl_is_deleted
        FROM accounts.acc_bill_balance
       WHERE abl_voucher_id = ${s.avh_voucher_id}::uuid AND abl_acc_year = ${s.avh_acc_year}::char(9)
       ORDER BY abl_created_on`;
    const bills: VoucherBillPayload[] = billRows.map((r) => ({
      ablId: r.abl_id,
      ablAccYear: r.abl_acc_year.trim(),
      billType: r.abl_bill_type,
      docRefno: r.abl_doc_refno,
      docDate: iso(r.abl_doc_date)!,
      dueDate: iso(r.abl_due_date),
      side: r.abl_dr_cr.trim() as DrCr,
      billAmount: n(r.abl_bill_amount),
      allocAmount: n(r.abl_alloc_amount),
      pendingAmount: n(r.abl_pending_amount),
      status: r.abl_status,
      isDeleted: r.abl_is_deleted,
    }));

    const gdrRows = await tx.$queryRaw<
      {
        gdr_id: string;
        gdr_doc_type: string;
        gdr_doc_status: string;
        gdr_doc_no: string;
        gdr_doc_date: Date;
        gdr_supply_nature: string | null;
        gdr_place_of_supply_code: string | null;
        gdr_is_reverse_charge: boolean;
        gdr_is_einvoice_applicable: boolean;
        gdr_taxable_value: Prisma.Decimal;
        gdr_cgst_value: Prisma.Decimal;
        gdr_sgst_value: Prisma.Decimal;
        gdr_igst_value: Prisma.Decimal;
        gdr_cess_value: Prisma.Decimal;
        gdr_bill_value: Prisma.Decimal;
      }[]
    >`
      SELECT gdr_id, gdr_doc_type::text AS gdr_doc_type, gdr_doc_status::text AS gdr_doc_status, gdr_doc_no,
             gdr_doc_date, gdr_supply_nature::text AS gdr_supply_nature, gdr_place_of_supply_code,
             gdr_is_reverse_charge, gdr_is_einvoice_applicable, gdr_taxable_value, gdr_cgst_value,
             gdr_sgst_value, gdr_igst_value, gdr_cess_value, gdr_bill_value
        FROM accounts.acc_voucher_doc_register
       WHERE gdr_voucher_id = ${s.avh_voucher_id}::uuid AND gdr_acc_year = ${s.avh_acc_year}::char(9)
         AND gdr_is_deleted = false
       ORDER BY gdr_created_on DESC LIMIT 1`;
    let gstDoc: VoucherGstDocPayload | null = null;
    if (gdrRows[0]) {
      const g = gdrRows[0];
      const vtx = await tx.$queryRaw<
        {
          vtx_row_no: number;
          vtx_tax_id: string | null;
          vtx_hsn_code: string | null;
          vtx_is_service: boolean;
          vtx_taxable_value: Prisma.Decimal;
          vtx_total_tax_rate: Prisma.Decimal;
          vtx_cgst_amount: Prisma.Decimal;
          vtx_sgst_amount: Prisma.Decimal;
          vtx_igst_amount: Prisma.Decimal;
          vtx_cess_amount: Prisma.Decimal;
          vtx_itc_eligibility: string | null;
        }[]
      >`
        SELECT vtx_row_no, vtx_tax_id, vtx_hsn_code, vtx_is_service, vtx_taxable_value, vtx_total_tax_rate,
               vtx_cgst_amount, vtx_sgst_amount, vtx_igst_amount, vtx_cess_amount, vtx_itc_eligibility
          FROM accounts.acc_voucher_doc_detail
         WHERE vtx_gdr_id = ${g.gdr_id}::uuid AND vtx_acc_year = ${s.avh_acc_year}::char(9)
           AND vtx_is_deleted = false
         ORDER BY vtx_row_no`;
      gstDoc = {
        gdrId: g.gdr_id,
        docType: g.gdr_doc_type,
        docStatus: g.gdr_doc_status,
        docNo: g.gdr_doc_no,
        docDate: iso(g.gdr_doc_date)!,
        supplyNature: g.gdr_supply_nature,
        placeOfSupply: g.gdr_place_of_supply_code?.trim() ?? null,
        isReverseCharge: g.gdr_is_reverse_charge,
        isEinvoiceApplicable: g.gdr_is_einvoice_applicable,
        taxable: n(g.gdr_taxable_value),
        cgst: n(g.gdr_cgst_value),
        sgst: n(g.gdr_sgst_value),
        igst: n(g.gdr_igst_value),
        cess: n(g.gdr_cess_value),
        billValue: n(g.gdr_bill_value),
        lines: vtx.map((l) => ({
          rowNo: l.vtx_row_no,
          taxId: l.vtx_tax_id,
          hsn: l.vtx_hsn_code,
          isService: l.vtx_is_service,
          taxable: n(l.vtx_taxable_value),
          ratePerc: Number(l.vtx_total_tax_rate.toString()),
          cgst: n(l.vtx_cgst_amount),
          sgst: n(l.vtx_sgst_amount),
          igst: n(l.vtx_igst_amount),
          cess: n(l.vtx_cess_amount),
          itcEligibility: l.vtx_itc_eligibility,
        })),
      };
    }

    const tdsRows = await tx.$queryRaw<
      {
        atd_id: string;
        atd_section: string;
        atd_deductee_type: string | null;
        atd_rate: Prisma.Decimal;
        atd_rate_source: string;
        atd_base_amount: Prisma.Decimal;
        atd_tax_amount: Prisma.Decimal;
        atd_challan_no: string | null;
        atd_reversal_of_id: string | null;
      }[]
    >`
      SELECT atd_id, atd_section, atd_deductee_type, atd_rate, atd_rate_source, atd_base_amount,
             atd_tax_amount, atd_challan_no, atd_reversal_of_id
        FROM accounts.acc_tds_register
       WHERE atd_is_deleted = false
         AND ((atd_voucher_id = ${s.avh_voucher_id}::uuid AND atd_voucher_acc_year = ${s.avh_acc_year}::char(9))
           OR atd_reversal_of_id IN (SELECT o.atd_id FROM accounts.acc_tds_register o
                                      WHERE o.atd_voucher_id = ${s.avh_voucher_id}::uuid
                                        AND o.atd_voucher_acc_year = ${s.avh_acc_year}::char(9)))
       ORDER BY (atd_reversal_of_id IS NOT NULL), atd_created_on`;
    const tds: VoucherTdsPayload[] = tdsRows.map((r) => ({
      atdId: r.atd_id,
      section: r.atd_section,
      deducteeType: r.atd_deductee_type,
      rate: Number(r.atd_rate.toString()),
      rateSource: r.atd_rate_source,
      base: n(r.atd_base_amount),
      tax: n(r.atd_tax_amount),
      challanNo: r.atd_challan_no,
      isReversal: r.atd_reversal_of_id !== null,
    }));

    // Txn date rule P0: the company's books lock date, not the year's fy_lock_date.
    const lock = await readBooksLockDate(tx, s.avh_company_id);
    const elsewhere =
      status === 'POSTED'
        ? await otherVoucherOnRaisedBills(tx, s.avh_voucher_id, s.avh_acc_year)
        : [];

    const header: VoucherHeaderPayload = {
      voucherId: s.avh_voucher_id,
      companyId: s.avh_company_id,
      branchId: s.avh_branch_id,
      accYear: s.avh_acc_year,
      typeId: type.typeId,
      typeCode: type.typeCode,
      typeName: type.typeName,
      voucherNo: s.avh_voucher_no === null ? null : Number(s.avh_voucher_no),
      voucherRefno: s.avh_voucher_refno,
      date: iso(s.avh_voucher_date)!,
      partyId: s.avh_party_id,
      partyName: s.party_name,
      docRefno: s.avh_doc_refno,
      docDate: iso(s.avh_doc_date),
      usrRefno: s.avh_usr_refno,
      remarks: s.avh_remarks,
      docAmount: n(s.avh_doc_amount),
      totalDebit: n(s.avh_total_debit),
      totalCredit: n(s.avh_total_credit),
      status,
      statusOn: ts(s.avh_status_on),
      postedOn: ts(s.avh_posted_on),
      cancelReason: s.avh_cancel_reason,
      reversalVoucherId: s.avh_reversal_voucher_id,
      reversalAccYear: s.avh_reversal_acc_year?.trim() ?? null,
      reversalRefno: s.reversal_refno,
      againstVoucherId: s.avh_against_voucher_id,
      againstAccYear: s.avh_against_acc_year?.trim() ?? null,
      againstRefno: s.against_refno,
      createdBy: s.avh_created_by,
      createdOn: ts(s.avh_created_on),
      modifiedBy: s.avh_modified_by,
      modifiedOn: ts(s.avh_modified_on),
    };
    return {
      header,
      rules: type,
      rights,
      locks: {
        editable: status === 'DRAFT' && rights.edit,
        dayClosed: false,
        periodLocked: lock !== null && header.date <= lock,
        allocatedElsewhere: elsewhere.length > 0,
        chequeMoved,
      },
      legs,
      allocations,
      bills,
      gstDoc,
      tds,
      instruments,
      pdcVouchers,
      draft:
        status === 'DRAFT' && s.avh_draft_lines && typeof s.avh_draft_lines === 'object'
          ? (s.avh_draft_lines as Record<string, unknown>)
          : null,
    };
  }
}

// ─── helpers ─────────────────────────────────────────────────────────────────

/** notes (54): `td_src_doc_type` of the tender rows a register type writes. */
function tenderDocTypeOf(type: VoucherTypeRules): TenderSrcDocType {
  switch (type.nature) {
    case 'RECEIPT':
      return TenderSrcDocType.RECEIPT;
    case 'PAYMENT':
      return TenderSrcDocType.PAYMENT;
    default:
      return TenderSrcDocType.OTHER;
  }
}

/** The day a cheque line's legs post: its instrument date when later than the voucher's. */
function chequeDay(l: TypedLineInput, voucherDate: string): string {
  const d = l.instrument?.instrumentDate?.trim() || null;
  return d && d > voucherDate ? d : voucherDate;
}

/**
 * notes (54): pins each stored instrument onto the legs of the voucher that
 * carries it — the typed party line (the tender row's party, in td_row_no
 * order against the typed party legs in av_row_no order) and the Dr leg
 * generated from it (the one on the tender's posting ledger with the same
 * amount, marked generated).
 */
function attachInstruments(
  legs: VoucherLegPayload[],
  instruments: readonly VoucherInstrumentPayload[],
  type: VoucherTypeRules,
): VoucherLegPayload[] {
  if (instruments.length === 0 || !type.instruments) {
    return legs;
  }
  const side = type.partySide === 'DR' || type.partySide === 'CR' ? type.partySide : 'CR';
  const partyLegs = legs.filter((l) => l.drCr === side && !l.generated);
  const sorted = [...instruments].sort((a, b) => a.lineRowNo - b.lineRowNo);
  const taken = new Set<string>();
  sorted.forEach((ins, i) => {
    const partyLeg = partyLegs[i];
    if (partyLeg && partyLeg.ledgerId === ins.partyId) {
      partyLeg.instrument = ins;
    }
    const drLeg = legs.find(
      (l) =>
        !taken.has(l.avId) &&
        l.drCr !== side &&
        l.ledgerId === ins.ledgerId &&
        l.amount === ins.amount &&
        l.instrument === null,
    );
    if (drLeg) {
      taken.add(drLeg.avId);
      drLeg.instrument = ins;
      drLeg.generated = true;
    }
  });
  return legs;
}

/** The Indian April–March year an ISO date falls in. */
export function accYearOf(iso: string): string {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const start = m >= 4 ? y : y - 1;
  return `${start}-${start + 1}`;
}

export function quarterOf(iso: string): string {
  const m = Number(iso.slice(5, 7));
  if (m >= 4 && m <= 6) return 'Q1';
  if (m >= 7 && m <= 9) return 'Q2';
  if (m >= 10) return 'Q3';
  return 'Q4';
}

export function statusDocType(type: VoucherTypeRules): TxnStatusDocType {
  switch (type.nature) {
    case 'RECEIPT':
      return TxnStatusDocType.RECEIPT;
    case 'PAYMENT':
      return TxnStatusDocType.PAYMENT;
    default:
      return TxnStatusDocType.JOURNAL;
  }
}

function detailTaxability(rate: string): RegisterDetailLine['taxability'] {
  switch (rate.toUpperCase()) {
    case 'EXEMPT':
      return 'EXEMPT';
    case 'NIL_RATED':
      return 'NIL_RATED';
    case 'NON_GST':
      return 'NON_GST';
    default:
      return 'TAXABLE';
  }
}

export { registerDeductee, roleKey };
