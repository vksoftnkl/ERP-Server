import { HttpException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { MenuRights } from '../../../common/posting/rights';
import { VoucherPostingService } from '../../../common/posting/voucher-posting.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import {
  appendTxnStatusLog,
  TxnStatusDocType,
  TxnStatusEvent,
  TxnStatusSrcModule,
} from '../../../common/txn-status-log/txn-status-log.helper';
import {
  DEFAULT_AUDIT_ACTOR,
  throwSalesBadRequest,
  throwSalesConflict,
  throwSalesForbidden,
  throwUnprocessable,
} from '../../../common/utils/module-service.utils';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { resolveRoleLedgers } from '../../accountsModule/ledgerRole/ledger-map.helper';
import { assertVoucherPartitionExists } from '../../accountsModule/receipt/receipt.guards';
import { raiseBill } from '../../accountsModule/vouchers/voucher-billwise.helper';
import { assertVoucherBooksReconcile } from '../../accountsModule/vouchers/voucher-books.helper';
import { type LedgerFacts, loadLedgerFacts } from '../../accountsModule/vouchers/voucher-facts';
import { unknownSupplierLedgers } from '../../purchase/common/purchase-unknown-supplier';
import { accYearOf } from '../../sales/posting/sales-doc.utils';
import { ddmmyyyy, istIso } from '../../txn-date/business-day';
import { TxnDateService } from '../../txn-date/txn-date.service';
import type { TxnDateRefusal } from '../../txn-date/txn-date.types';
import type {
  CancelSalesmanCommissionDto,
  PostSalesmanCommissionDto,
  SalesmanCommissionAccountsDto,
  SalesmanCommissionMonthDto,
} from './dto/salesman-commission.dto';
import {
  accountsTotals,
  allProblems,
  billRefnos,
  booksDiffer,
  type Candidate,
  type ExpenseLedger,
  otherApproval,
  type Problem,
  problemDetail,
  problemRow,
  problemsOf,
  tdsReasonOf,
} from './salesman-commission.accounts';
import {
  branchesWithOwnMapping,
  carriedInto,
  closeBill,
  COMMISSION_SRC,
  commissionVoucherType,
  creditLegId,
  entryYears,
  groupKinds,
  lockBill,
  markCancelledBy,
  type MonthEntry,
  monthEntries,
  openBillYears,
  settlements,
  yearsBetween,
} from './salesman-commission.accounts.sql';
import { approvedMonths, lastDayOf } from './salesman-commission.months';
import { money, monthLabel } from './salesman-commission.present';
import { type Scope, SalesmanCommissionService } from './salesman-commission.service';
import { approvals, type Db } from './salesman-commission.sql';
import {
  type AccountsPayload,
  type AccountsRow,
  type Allowed,
  CommissionLedgerRole as Role,
  type SalesmanCommissionErrorDetail,
  SalesmanCommissionErrorCode as Code,
} from './types/salesman-commission.types';

/** Longer than the write of a month with many salesmen takes. */
const TX = { maxWait: 15_000, timeout: 120_000 } as const;

/** Ledgers under these are not a salesman we owe. Any other liability group works in Payment, vouchers and the books check. */
const NO_PARTY_PROFILES = new Set(['Tax', 'Bank', 'Cash', 'SalesPurchase']);
/** Reserved groups, the same ids on every database (prisma/seed/Account_Groups.sql). */
const NO_PARTY_GROUPS: ReadonlySet<string> = new Set([
  '019eee86-f34b-7adf-8432-7f089663ac61', // Capital Account
  '019eee86-f34b-7d12-8a08-d26d00327afe', // Loans (Liability)
]);

interface Refusal {
  code: string;
  reason: string;
  params?: Record<string, string>;
  screen?: 'ACCOUNTS';
}

/** The approved month as accounts sees it. */
interface Month {
  companyId: string;
  month: string;
  /** The accounting years an entry can be in. */
  years: string[];
  isApproved: boolean;
  /** Salesmen of the approval that counts. */
  entries: MonthEntry[];
  /** Entries of the other approval, when the month was approved on two servers. */
  others: MonthEntry[];
  candidates: Candidate[];
  /** What stops the post. */
  problems: Problem[];
  /** Salesmen who are left out of the post, because the other approval has their entry; the rest go on. */
  held: Problem[];
  expenseLedger: { ledgerId: string; name: string } | null;
  /** The branch that approved the month: it bears the expense of a salesman whose shop was not kept (P8). */
  defaultBranchId: string;
}

/**
 * Step 4 of Salesman Commission: an approved month goes to accounts, one voucher (type SCom) and one open bill for each
 * salesman who has something to get. It is paid with the payment screens; what is paid is read back from the bill.
 * A month brought forward as a minus never comes here: `cme_payable` is 0 for it.
 */
@Injectable()
export class SalesmanCommissionAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContextService,
    private readonly statement: SalesmanCommissionService,
    private readonly posting: VoucherPostingService,
    private readonly dates: TxnDateService,
  ) {}

  /** The Accounts window. */
  async view(q: SalesmanCommissionAccountsDto): Promise<AccountsPayload> {
    const rights = await this.statement.assertRight('view');
    const scope = await this.statement.scope(q);
    return this.statement.read(async (db) => {
      const m = await this.load(db, scope.companyId, q.month);
      return this.payload(db, m, scope, rights, q.entryDate || null);
    });
  }

  /** Every salesman with something to pay and no entry, under either approval: all of them or none. */
  async post(q: PostSalesmanCommissionDto): Promise<AccountsPayload> {
    const { rights, scope } = await this.mayWrite(q, 'create');
    return this.write(async (db) => {
      const m = await this.load(db, scope.companyId, q.month);
      const refusal = this.monthRefusal(m);
      if (refusal) this.refuse(refusal, 'month');
      const accYear = await this.assertDate(db, m, q.entryDate);
      const problems = [
        ...m.problems,
        ...(await this.booksProblems(db, m.companyId, accYear, m.candidates)),
      ];
      if (problems.length > 0) {
        throwUnprocessable<SalesmanCommissionErrorDetail>(
          problems[0].message,
          problems.map(problemDetail),
        );
      }
      await this.postAll(db, m, q.entryDate, accYear);
      const after = await this.load(db, scope.companyId, q.month);
      return this.payload(db, after, scope, rights, q.entryDate);
    });
  }

  /** Takes one salesman's entry back. The month stays approved and can be posted again. */
  async cancel(q: CancelSalesmanCommissionDto): Promise<AccountsPayload> {
    const { rights, scope } = await this.mayWrite(q, 'cancel');
    const reason = q.reason?.trim();
    if (!reason) {
      const message = 'Type why the entry is cancelled.';
      throwSalesBadRequest<SalesmanCommissionErrorDetail>(message, [
        { field: 'reason', message, code: Code.REASON_REQUIRED },
      ]);
    }
    return this.write(async (db) => {
      const m = await this.load(db, scope.companyId, q.month);
      const id = q.cmeId.toLowerCase();
      const entry = [...m.entries, ...m.others].find((e) => e.cmeId === id);
      if (!entry?.voucherId || !entry.accYear) {
        const params = { name: entry?.name ?? 'This salesman', month: monthLabel(q.month) };
        const text = `${params.name} has no entry in accounts for ${params.month}.`;
        this.refuse({ code: Code.NOT_POSTED, reason: text, params }, 'cmeId');
      }
      await this.cancelOne(db, m, entry, reason);
      const after = await this.load(db, scope.companyId, q.month);
      return this.payload(db, after, scope, rights, null);
    });
  }

  // ─── the month ──────────────────────────────────────────────────────────────

  private async load(db: Db, companyId: string, month: string): Promise<Month> {
    const all = await approvals(db, companyId);
    const approval = approvedMonths(all).byMonth.get(month) ?? null;
    const ofMonth = all.filter((a) => a.month === month);
    const years = await entryYears(db, companyId, month);
    const today = await this.dates.businessToday(db, { companyId });
    const rows = await monthEntries(db, companyId, ofMonth, years, today);
    const entries = approval ? rows.filter((r) => r.monthId === approval.monthId) : [];
    const others = rows.filter((r) => r.monthId !== approval?.monthId && r.voucherId);
    const held = entries.flatMap((e) => {
      const other = others.find((o) => o.empId === e.empId);
      return other && !e.voucherId && e.payable.gt(0) ? [otherApproval(month, other)] : [];
    });
    const isHeld = new Set(held.map((p) => p.empId));
    const defaultBranchId =
      approval?.branchId ?? (await this.statement.approvingBranch(db, companyId));
    const { candidates, expenseLedger } = await this.candidates(
      db,
      companyId,
      entries.filter((e) => !isHeld.has(e.empId)),
      defaultBranchId,
    );
    return {
      companyId,
      month,
      years,
      isApproved: approval !== null,
      entries,
      others,
      candidates,
      problems: allProblems(candidates),
      held,
      expenseLedger,
      defaultBranchId,
    };
  }

  /** The ledgers of everyone who can be posted: his card's, else the common one of Ledger Mapping. */
  private async candidates(
    db: Db,
    companyId: string,
    entries: readonly MonthEntry[],
    defaultBranchId: string,
  ): Promise<Pick<Month, 'candidates' | 'expenseLedger'>> {
    const open = entries.filter((e) => !e.voucherId && e.payable.gt(0));
    const branchOf = (e: MonthEntry) => e.branchId ?? defaultBranchId;
    const mapped = await this.mappedLedgers(db, companyId, open.map(branchOf));
    const cardIds = open.flatMap((e) => (e.cardLedgerId ? [e.cardLedgerId] : []));
    const ledgers = await this.ledgers(db, companyId, [...mapped.ids, ...cardIds]);
    const expense = (branchId: string | null): ExpenseLedger | null => {
      const ledger = ledgers.get(mapped.of(Role.EXPENSE, branchId) ?? '');
      return ledger && !ledger.isDeleted
        ? { ledgerId: ledger.ledgerId, name: ledger.name, fault: ledger.expenseFault }
        : null;
    };
    const payable = (e: MonthEntry) => {
      const id = e.cardLedgerId ?? mapped.of(Role.PAYABLE, branchOf(e));
      if (!id) return null;
      // A ledger of another company is not among `ledgers`.
      return (
        ledgers.get(id) ?? {
          ledgerId: id,
          name: e.cardLedgerName ?? '',
          isFit: false,
          isBillByBill: false,
        }
      );
    };
    const shown = [null, ...open.map(branchOf)].map(expense).find((l) => l && !l.fault);
    return {
      candidates: open.map((entry) => ({
        entry,
        ledger: payable(entry),
        expense: expense(branchOf(entry)),
      })),
      expenseLedger: shown ? { ledgerId: shown.ledgerId, name: shown.name } : null,
    };
  }

  /** Both roles for the company (null) and for the shops that have a mapping of their own. */
  private async mappedLedgers(db: Db, companyId: string, branchIds: readonly string[]) {
    const roles = [Role.EXPENSE, Role.PAYABLE];
    const own = await branchesWithOwnMapping(db, roles);
    const scopes = [null, ...[...new Set(branchIds)].filter((b) => own.has(b))];
    const found = new Map<string, string>();
    for (const branchId of scopes) {
      const options = { companyId, branchId, where: 'Salesman Commission' };
      const byRole = await resolveRoleLedgers(
        db,
        roles.map((role) => ({ role })),
        options,
      );
      for (const ledger of byRole.values()) {
        if (ledger) found.set(`${ledger.role}|${branchId}`, ledger.ledgerId);
      }
    }
    return {
      ids: [...found.values()],
      of: (role: Role, branchId: string | null) =>
        found.get(`${role}|${branchId && own.has(branchId) ? branchId : null}`) ?? null,
    };
  }

  private async ledgers(db: Db, companyId: string, ids: readonly string[]) {
    const facts = await loadLedgerFacts(db, companyId, ids);
    const kinds = await groupKinds(
      db,
      [...facts.values()].flatMap((f) => f.groupPath),
    );
    const placeholders = await unknownSupplierLedgers(db, ids);
    const out = new Map<
      string,
      NonNullable<Candidate['ledger']> & {
        isDeleted: boolean;
        expenseFault: ExpenseLedger['fault'];
      }
    >();
    for (const f of facts.values()) {
      const path = f.groupPath.flatMap((g) => kinds.get(g) ?? []);
      const nature = path.find((g) => g.nature)?.nature;
      const isLive = f.isActive && !f.isDeleted;
      out.set(f.ledId, {
        ledgerId: f.ledId,
        name: f.name,
        isBillByBill: f.isBillByBill,
        isFit:
          isLive &&
          nature === 'Liabilities' &&
          !path.some((g) => NO_PARTY_PROFILES.has(g.profile)) &&
          !f.groupPath.some((g) => NO_PARTY_GROUPS.has(g)) &&
          !placeholders.has(f.ledId),
        isDeleted: f.isDeleted,
        expenseFault: !f.isActive ? 'INACTIVE' : nature === 'Expenses' ? null : 'NOT_EXPENSE',
      });
    }
    return out;
  }

  /**
   * Every voucher is refused while the ledger's balance of its year differs from its open bills (ACC_PARTY_OUT_OF_BALANCE),
   * and an entry moves both by the same amount. So the same check now tells what it will say after the post.
   */
  private async booksProblems(
    db: Db,
    companyId: string,
    accYear: string,
    candidates: readonly Candidate[],
  ): Promise<Problem[]> {
    const ledgerIds = [
      ...new Set(
        candidates.flatMap((c) =>
          c.ledger?.isFit && c.ledger.isBillByBill ? [c.ledger.ledgerId] : [],
        ),
      ),
    ];
    if (ledgerIds.length === 0) return [];
    const found = await assertVoucherBooksReconcile(db, { companyId, accYear, ledgerIds }).then(
      () => [],
      (e: unknown) => {
        if (!(e instanceof HttpException)) throw e;
        return (e.getResponse() as { errors: { partyId: string; ledger: number; bills: number }[] })
          .errors;
      },
    );
    if (found.length === 0) return [];
    const years = await openBillYears(db, companyId, ledgerIds);
    return candidates.flatMap(({ entry, ledger }) => {
      const d = found.find((f) => f.partyId === ledger?.ledgerId);
      if (!d || !ledger) return [];
      const { first, last } = years.get(ledger.ledgerId) ?? { first: accYear, last: accYear };
      const [balance, bills] = [new Prisma.Decimal(d.ledger), new Prisma.Decimal(d.bills)];
      const difference = { balance, bills, first, last };
      return [{ empId: entry.empId, ...booksDiffer(entry.name, ledger.name, accYear, difference) }];
    });
  }

  // ─── may it be posted ───────────────────────────────────────────────────────

  private async mayWrite(
    q: SalesmanCommissionMonthDto,
    right: 'create' | 'cancel',
  ): Promise<{ rights: MenuRights; scope: Scope }> {
    const rights = await this.statement.assertRight('view');
    if (right === 'create' && !rights.create) {
      const { reason, ...rest } = NO_CREATE;
      throwSalesForbidden<SalesmanCommissionErrorDetail>(reason, [
        { field: 'userId', message: reason, ...rest },
      ]);
    }
    if (right === 'cancel') await this.statement.assertRight('cancel');
    const scope = await this.statement.scope({ companyId: q.companyId });
    const refusal = officeRefusal(scope);
    if (refusal) {
      const { reason, ...rest } = refusal;
      throwSalesForbidden<SalesmanCommissionErrorDetail>(reason, [
        { field: 'request', message: reason, ...rest },
      ]);
    }
    return { rights, scope };
  }

  /** Not approved, nothing to pay, all of it is there, or what is left is in accounts under the other approval. */
  private monthRefusal(m: Month): Refusal | null {
    const month = monthLabel(m.month);
    const params = { month };
    if (!m.isApproved) {
      return { code: Code.NOT_APPROVED, reason: `${month} is not approved yet.`, params };
    }
    if (!m.entries.some((e) => e.payable.gt(0))) {
      const reason = `${month} has nothing to pay, so there is nothing to post.`;
      return { code: Code.NOTHING_TO_PAY, reason, params };
    }
    if (m.candidates.length > 0) return null;
    const [held] = m.held;
    return held
      ? { code: held.code, reason: held.message, params: held.params }
      : { code: Code.ALREADY_POSTED, reason: `${month} is already in accounts.`, params };
  }

  /** The year of the entry is the year of its date (P7). */
  private async checkDate(
    db: Db,
    m: Month,
    entryDate: string,
  ): Promise<{ accYear: string; refusals: TxnDateRefusal[] }> {
    const accYear =
      (await this.dates.yearHolding(db, m.companyId, entryDate)) ?? accYearOf(entryDate);
    const refusals = await this.dates.checkDocDate(db, {
      companyId: m.companyId,
      branchId: m.defaultBranchId,
      accYear,
      docDate: entryDate,
      field: 'entryDate',
      userId: this.userId(),
      kind: 'OTHER',
      mode: 'NEW',
    });
    return { accYear, refusals: refusals.filter((r) => !r.warning) };
  }

  private async assertDate(db: Db, m: Month, entryDate: string): Promise<string> {
    const early = beforeMonthEnd(m.month, entryDate);
    if (early) {
      const { reason, ...rest } = early;
      throwUnprocessable<SalesmanCommissionErrorDetail>(reason, [
        { field: 'entryDate', message: reason, ...rest },
      ]);
    }
    const { accYear, refusals } = await this.checkDate(db, m, entryDate);
    if (refusals.length > 0) {
      throwUnprocessable<SalesmanCommissionErrorDetail>(refusals[0].message, refusals);
    }
    await assertVoucherPartitionExists(db, accYear, 'entryDate');
    return accYear;
  }

  /** The first and the last day this user may take, over all years since the end of the month. */
  private async openDates(db: Db, m: Month) {
    const end = lastDayOf(m.month);
    const scope = { companyId: m.companyId, branchId: m.defaultBranchId };
    const today = await this.dates.businessToday(db, scope);
    let [min, max]: (string | null)[] = [null, null];
    for (const accYear of await yearsBetween(db, m.companyId, end, today)) {
      const w = await this.dates.window(db, { ...scope, accYear, userId: this.ctx.getUserId() });
      if (!w.minDate || !w.maxDate || w.maxDate < end) continue;
      min ??= w.minDate > end ? w.minDate : end;
      max = w.maxDate;
    }
    return { min, max };
  }

  // ─── writing ────────────────────────────────────────────────────────────────

  /**
   * The lock of the approval comes first, so the second of two people sees the first one's entries, whatever year they are in
   * (`ux_avh_src` holds the year and would let a second one through). Not one snapshot, as the statement has: the voucher
   * numbers are drawn from the highest one there is now.
   */
  private write<T>(work: (db: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`LOCK TABLE sales.salesman_comm_month IN SHARE ROW EXCLUSIVE MODE`;
      return work(tx);
    }, TX);
  }

  private async postAll(db: Db, m: Month, entryDate: string, accYear: string): Promise<void> {
    const voucherTypeId = await commissionVoucherType(db);
    const label = monthLabel(m.month);
    const userId = this.userId();
    const toPost = m.candidates.map(({ entry, ledger, expense }) => ({
      ...entry,
      // `problems` was empty, so both are there.
      ledgerId: (ledger as NonNullable<typeof ledger>).ledgerId,
      expenseLedgerId: (expense as NonNullable<typeof expense>).ledgerId,
    }));
    const onLedger = [
      ...toPost.map((e) => e.ledgerId),
      ...m.entries.flatMap((e) => (e.partyLedgerId ? [e.partyLedgerId] : [])),
    ];
    const isShared = (id: string) => onLedger.filter((l) => l === id).length > 1;
    const taken = m.entries.map((e) => ({ ledgerId: e.partyLedgerId, refno: e.billRefno }));
    const refnos = billRefnos(m.month, toPost, isShared, taken);
    for (const e of toPost) {
      const branchId = e.branchId ?? m.defaultBranchId;
      const amount = e.payable.toNumber();
      const { voucherId, voucherRefno, voucherLastNo } = await this.posting.postLegs(db, {
        header: {
          companyId: m.companyId,
          branchId,
          accYear,
          voucherTypeId,
          voucherDate: entryDate,
          srcModule: COMMISSION_SRC.module,
          srcDocType: COMMISSION_SRC.docType,
          srcDocId: e.cmeId,
          docAmount: amount,
          partyId: e.ledgerId,
          userId,
          deviceId: this.ctx.getDeviceId(),
          remarks: `Salesman commission of ${e.name}, ${label}`,
          createdBy: userId,
        },
        legs: [
          {
            ledgerId: e.expenseLedgerId,
            roleTag: Role.EXPENSE,
            drCr: 'DR',
            amount,
            oppLedgerId: e.ledgerId,
          },
          {
            ledgerId: e.ledgerId,
            roleTag: Role.PAYABLE,
            drCr: 'CR',
            amount,
            oppLedgerId: e.expenseLedgerId,
          },
        ],
      });
      const now = new Date();
      await raiseBill(
        db,
        {
          companyId: m.companyId,
          branchId,
          tenantId: null,
          accYear,
          voucherId,
          voucherTypeId,
          voucherNo: voucherLastNo,
          voucherDate: entryDate,
          voucherRefno: voucherRefno ?? '',
          docDate: null,
          userId,
          sessionId: null,
          actor: userId,
          now,
        },
        {
          lineRowNo: 2,
          legRowNo: 2,
          // raiseBill reads the id only.
          party: { ledId: e.ledgerId } as LedgerFacts,
          billType: 'JOURNAL',
          side: 'CR',
          amount: e.payable,
          docRefno: refnos.get(e.cmeId) ?? null,
          dueDays: 0,
          dueDate: entryDate,
          isAdvance: false,
        },
        await creditLegId(db, m.companyId, voucherId, accYear),
      );
      await this.log(db, m, { voucherId, accYear, branchId, voucherNo: voucherRefno }, {
        event: TxnStatusEvent.POSTED,
        fromStatus: null,
        toStatus: 'POSTED',
        remarks: `Salesman commission of ${e.name}, ${label}`,
      }); // prettier-ignore
    }
    const ledgerIds = toPost.flatMap((e) => [e.ledgerId, e.expenseLedgerId]);
    await assertVoucherBooksReconcile(db, { companyId: m.companyId, accYear, ledgerIds });
  }

  private async cancelOne(db: Db, m: Month, entry: MonthEntry, reason: string): Promise<void> {
    const voucherId = entry.voucherId as string;
    const accYear = (entry.accYear as string).trim();
    const bill = entry.billId ? { billId: entry.billId, accYear } : null;
    if (bill) await lockBill(db, m.companyId, bill);
    // First, since a payment taken back would not help.
    const year = bill && (await carriedInto(db, m.companyId, bill, m.years));
    if (year) {
      const text = `${entry.name}: this is carried forward to ${year} as an opening balance.`;
      const params = { name: entry.name, year };
      this.refuse({ code: Code.CARRIED_FORWARD, reason: text, params }, 'cmeId');
    }
    const settled = bill ? await settlements(db, m.companyId, bill, m.years) : [];
    if (settled.length > 0) {
      const amount = money(Prisma.Decimal.sum(...settled.map((s) => s.amount)));
      const voucher = settled.map((s) => s.voucherNo ?? '?').join(', ');
      const text = `${entry.name}: ${voucher} has paid ${amount} of this.`;
      const params = { name: entry.name, voucher, amount };
      this.refuse({ code: Code.PAID_ALREADY, reason: text, params }, 'cmeId');
    }
    const branchId = entry.voucherBranchId as string;
    await this.dates.assertDocDate(db, {
      companyId: m.companyId,
      branchId,
      accYear,
      docDate: entry.voucherDate as string,
      storedDate: entry.voucherDate,
      field: 'cmeId',
      userId: this.userId(),
      kind: 'OTHER',
      mode: 'CANCEL',
    });
    const actor = this.userId();
    const mirror = await this.posting.reverseLegs(db, voucherId, accYear, reason, actor);
    if (!mirror) throw new Error(`voucher ${voucherId} was live a moment ago and is not now`);
    await markCancelledBy(db, m.companyId, { voucherId, accYear }, actor);
    if (bill) await closeBill(db, m.companyId, bill, actor);
    await this.log(db, m, { voucherId, accYear, branchId, voucherNo: entry.voucherNo }, {
      event: TxnStatusEvent.CANCELLED,
      fromStatus: 'POSTED',
      toStatus: 'CANCELLED',
      remarks: reason,
    }); // prettier-ignore
    await assertVoucherBooksReconcile(db, {
      companyId: m.companyId,
      accYear,
      ledgerIds: [entry.partyLedgerId],
    });
  }

  private async log(
    db: Db,
    m: Month,
    v: { voucherId: string; accYear: string; branchId: string; voucherNo: string | null },
    step: { event: TxnStatusEvent; fromStatus: string | null; toStatus: string; remarks: string },
  ): Promise<void> {
    await appendTxnStatusLog(db, {
      companyId: m.companyId,
      branchId: v.branchId,
      accYear: v.accYear,
      srcModule: TxnStatusSrcModule.ACCOUNTS,
      srcDocType: TxnStatusDocType.JOURNAL,
      srcDocId: v.voucherId,
      srcDocRefno: v.voucherNo,
      changedBy: this.userId(),
      deviceId: this.ctx.getDeviceId(),
      ...step,
    });
  }

  // ─── the answer ─────────────────────────────────────────────────────────────

  private async payload(
    db: Db,
    m: Month,
    scope: Scope,
    rights: MenuRights,
    asked: string | null,
  ): Promise<AccountsPayload> {
    const { min, max } = await this.openDates(db, m);
    const entryDate = asked ?? min ?? lastDayOf(m.month);
    const accYear =
      (await this.dates.yearHolding(db, m.companyId, entryDate)) ?? accYearOf(entryDate);
    const isSeen = (e: MonthEntry) => !scope.branchId || e.branchId === scope.branchId;
    const own = m.candidates.filter((c) => isSeen(c.entry));
    const candidateOf = new Map(own.map((c) => [c.entry.cmeId, c]));
    const books = await this.booksProblems(db, m.companyId, accYear, own);
    const stopped = new Set([...m.held, ...books].map((p) => p.empId));
    const rows = [...m.entries, ...m.others]
      .filter(isSeen)
      .map((e) => this.row(e, candidateOf.get(e.cmeId), scope, m.defaultBranchId, stopped));
    const seen = new Set(rows.map((r) => r.empId));
    const held = m.held.filter((p) => p.empId && seen.has(p.empId));
    const problems = [...allProblems(own), ...books];
    const office = officeRefusal(scope);
    const refusal =
      (rights.create ? office : NO_CREATE) ??
      this.monthRefusal(m) ??
      problems.map((p) => ({ code: p.code, reason: p.message })).at(0) ??
      (await this.dateRefusal(db, m, entryDate));
    const isPosted = rows.some((r) => r.voucherId);
    const month = monthLabel(m.month);
    const noEntry = { code: Code.NOT_POSTED, reason: `${month} has no entry in accounts.` };
    return {
      month: m.month,
      entryDate,
      minDate: min,
      maxDate: max,
      expenseLedger: m.expenseLedger,
      post: allowedOr(refusal),
      cancel: allowedOr((rights.cancel ? office : NO_CANCEL) ?? (isPosted ? null : noEntry)),
      problems: [...held, ...problems].map(problemRow),
      rows,
      totals: accountsTotals(rows, new Set(m.others.map((e) => e.cmeId))),
    };
  }

  private row(
    e: MonthEntry,
    c: Candidate | undefined,
    scope: Scope,
    defaultBranchId: string,
    stopped: ReadonlySet<string | null>,
  ): AccountsRow {
    const isStopped = !e.voucherId && e.payable.gt(0) && stopped.has(e.empId);
    const isNothing = !e.voucherId && !c && !isStopped;
    const owed = e.owed ?? e.payable;
    const branchId = e.voucherBranchId ?? e.branchId ?? (isNothing ? null : defaultBranchId);
    return {
      cmeId: e.cmeId,
      empId: e.empId,
      name: e.name,
      branchName: scope.branchNames.get(branchId ?? '') ?? null,
      toPay: money(e.payable),
      tds: money(e.payable.minus(owed)),
      tdsReason: isNothing ? null : e.voucherId ? tdsReasonOf('NONE') : tdsReasonOf(e.tdsChoice),
      owed: money(owed),
      ledgerId: e.partyLedgerId ?? c?.ledger?.ledgerId ?? null,
      ledgerName: e.partyLedgerName ?? c?.ledger?.name ?? null,
      state: e.voucherId
        ? 'POSTED'
        : isNothing
          ? 'NOTHING'
          : !c || isStopped || problemsOf(c).length > 0
            ? 'MISSING'
            : 'READY',
      voucherId: e.voucherId,
      accYear: e.accYear?.trim() ?? null,
      voucherNo: e.voucherNo,
      voucherDate: e.voucherDate,
      paid: e.paid ? money(e.paid) : null,
      balance: e.balance ? money(e.balance) : null,
      postedOn: e.postedOn ? istIso(e.postedOn) : null,
      postedBy: e.postedBy,
    };
  }

  private async dateRefusal(db: Db, m: Month, entryDate: string): Promise<Refusal | null> {
    const early = beforeMonthEnd(m.month, entryDate);
    if (early) return early;
    const [first] = (await this.checkDate(db, m, entryDate)).refusals;
    return first ? { code: first.code, reason: first.message } : null;
  }

  private refuse(r: Refusal, field: string): never {
    const { reason, ...rest } = r;
    throwSalesConflict<SalesmanCommissionErrorDetail>(reason, [
      { field, message: reason, ...rest },
    ]);
  }

  private userId(): string {
    return this.ctx.getUserId() ?? DEFAULT_AUDIT_ACTOR;
  }
}

const NO_CREATE: Refusal = {
  code: 'SMC_RIGHT_CREATE',
  reason: 'You have no right to post commission in accounts.',
  screen: 'ACCOUNTS',
};
const NO_CANCEL: Refusal = {
  code: 'SMC_RIGHT_CANCEL',
  reason: 'You have no right to cancel commission in accounts.',
};

/** As for the approval, in the words of this window. */
function officeRefusal(scope: Scope): Refusal | null {
  const r = scope.approverRefusal;
  if (r?.code !== Code.HEAD_OFFICE_ONLY) return r;
  const reason = 'Only head office can post commission to accounts.';
  return { code: r.code, reason, screen: 'ACCOUNTS' };
}

function beforeMonthEnd(month: string, entryDate: string): Refusal | null {
  const end = lastDayOf(month);
  if (entryDate >= end) return null;
  const date = ddmmyyyy(end);
  const reason = `The entry date cannot be before ${date}, the last day of the month.`;
  return { code: Code.DATE_BEFORE_MONTH_END, reason, params: { date } };
}

const allowedOr = (r: { code: string; reason: string } | null): Allowed =>
  r
    ? { allowed: false, code: r.code, reason: r.reason }
    : { allowed: true, code: null, reason: null };
