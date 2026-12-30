import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { isOfflineSite } from 'src/config/offline-site';
import {
  assertMenuRight,
  loadRights,
  type MenuRight,
  type MenuRights,
  NO_RIGHTS,
  RIGHT_COLUMN,
} from '../../../common/posting/rights';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import {
  DEFAULT_AUDIT_ACTOR,
  throwSalesBadRequest,
  throwSalesConflict,
  throwSalesForbidden,
} from '../../../common/utils/module-service.utils';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuthErrorCode } from '../../auth/types/auth-error-codes';
import { accYearOf } from '../../sales/posting/sales-doc.utils';
import { isHqUserType } from '../../stocks/selling-price-bulk/types/selling-price-bulk.types';
import { businessTodayFor, istIso } from '../../txn-date/business-day';
import { companyBranches, userBranch } from '../coupon-report/coupon-report.sql';
import type {
  ApproveSalesmanCommissionDto,
  SalesmanCommissionDetailDto,
  SalesmanCommissionFilterDto,
  SalesmanCommissionLeftOutDto,
  SalesmanCommissionMonthDto,
  SalesmanCommissionSummaryDto,
} from './dto/salesman-commission.dto';
import {
  byDoc,
  calculate,
  type DocResult,
  type EmpResult,
  type LeftOut,
  type WithoutItems,
} from './salesman-commission.engine';
import { type Approved, approvedMonths, lastDayOf, nextMonth } from './salesman-commission.months';
import {
  billRow,
  costOf,
  figuresKey,
  isQuiet,
  isQuietRule,
  LEFT_OUT_REASON,
  type LeftOutSum,
  leftOutTotals,
  monthLabel,
  ruleRow,
  salesmanRow,
  type Seen,
  seesLeftOut,
  sumLeftOut,
  totalsOf,
  withoutItemsNote,
  money,
} from './salesman-commission.present';
import {
  type ApprovalRow,
  approvals,
  carried,
  companyEmployees,
  companyFacts,
  type Db,
  employees,
  firstPaper,
  paperNames,
  readApproved,
  readMonth,
  shopStates,
} from './salesman-commission.sql';
import { entryYears, type MonthEntry, monthEntries } from './salesman-commission.accounts.sql';
import { entryColumns, entryTotals, otherEntryNote } from './salesman-commission.accounts';
import { insertApproval } from './salesman-commission.write';
import {
  type ApprovePayload,
  type BillRow,
  CARD_SCHEME,
  type DetailPayload,
  type ExportPayload,
  type FilterPayload,
  type LeftOutPayload,
  type LeftOutRow,
  type MonthStatus,
  SALESMAN_COMMISSION_MENU_ID,
  type SalesmanCommissionErrorDetail,
  SalesmanCommissionErrorCode as Code,
  type ShopRow,
  type ShopsPayload,
  type StatementNote,
  type SummaryPayload,
} from './types/salesman-commission.types';

const TX = {
  isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
  maxWait: 10_000,
  timeout: 120_000,
} as const;
/** Rows of the left out list on the screen; Excel has them all. */
const LEFT_OUT_ON_SCREEN = 500;
const DAY_MS = 86_400_000;

export interface Refusal {
  code: Code | 'SMC_RIGHT_POST';
  reason: string;
  params?: { month: string };
}

/** One month of the whole company. */
interface Statement {
  month: string;
  status: MonthStatus;
  approval: ApprovalRow | null;
  salesmen: EmpResult[];
  leftOut: LeftOutSum[];
  /** Only of a month worked out now. */
  leftOutList: LeftOut[];
  withoutItems: WithoutItems[];
  notes: StatementNote[];
  /** What is in accounts, by salesman; null for a month that is not approved. */
  accounts: Map<string, MonthEntry> | null;
  /** Entries of an approval of this month that does not count: their money is in no column. */
  otherEntries: MonthEntry[];
  /** The month to approve next: months without a paper are passed over. Null before the first approval. */
  next: string | null;
}

/**
 * Salesman Commission (menu 333): the monthly statement, and its approval by head office. An open month is worked out from
 * the posted bills and returns at every call; an approved one is read as it was kept. The figures are always those of the
 * whole company, since a part would pick a wrong slab; branch and salesman only choose what is shown.
 */
@Injectable()
export class SalesmanCommissionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContextService,
    private readonly config: ConfigService,
  ) {}

  /** What the filter row offers this user. */
  async filters(q: SalesmanCommissionFilterDto): Promise<FilterPayload> {
    const rights = await this.assertRight('view');
    const companyId = this.companyId(q);
    const own = await this.ownBranch();
    return this.read(async (db) => {
      const today = await businessTodayFor(db, { companyId });
      const thisMonth = `${today.slice(0, 8)}01`;
      const approved = approvedMonths(await approvals(db, companyId));
      const { firstDay } = await companyFacts(db, companyId, today);
      const firstMonth = [firstDay ?? thisMonth, ...approved.byMonth.keys()].sort()[0];
      const months: FilterPayload['months'] = [];
      for (let m = thisMonth; m >= `${firstMonth.slice(0, 8)}01`; m = nextMonth(m, -1)) {
        months.push({ month: m, label: monthLabel(m), status: statusOf(m, approved, today) });
      }
      const lastOver = nextMonth(thisMonth, -1);
      const next = await this.monthToApprove(db, companyId, approved, today);
      const branches = await companyBranches(db, companyId);
      return {
        months,
        defaultMonth: next && next <= thisMonth ? next : lastOver,
        branches: branches
          .filter((b) => b.live && (!own || b.branchId === own))
          .map(({ branchId, name }) => ({ branchId, name })),
        salesmen: await companyEmployees(db, companyId, own),
        canApprove: rights.post && (await this.approverRefusal(companyId)) === null,
        canSeeCost: rights.override,
        canPrint: rights.print,
        canExport: rights.export,
      };
    });
  }

  async summary(q: SalesmanCommissionSummaryDto): Promise<SummaryPayload> {
    const rights = await this.assertRight('view');
    const scope = await this.scope(q);
    return this.read(async (db) => {
      const s = await this.statement(db, scope.companyId, q.month, false);
      return this.summaryOf(s, scope, q.empId ?? null, rights);
    });
  }

  /** The bills behind one salesman's figure. */
  async detail(q: SalesmanCommissionDetailDto): Promise<DetailPayload> {
    const rights = await this.assertRight('view');
    const scope = await this.scope(q);
    const empId = q.empId.toLowerCase();
    return this.read(async (db) => {
      const s = await this.statement(db, scope.companyId, q.month, { empId });
      const e = this.visible(s.salesmen, scope, empId).at(0);
      const names = new Map(
        (e?.rules ?? []).map((r) => [r.schemeId ?? CARD_SCHEME, r.schemeName] as const),
      );
      const asked = q.schemeId ? q.schemeId.toLowerCase() : null;
      const shown = e
        ? { ...e, rules: e.rules.filter((r) => !asked || (r.schemeId ?? 'card') === asked) }
        : null;
      const docs = (shown?.rules ?? []).flatMap((r) => r.docs);
      const rows = shown ? await this.billRows(db, [shown], scope.branchNames, rights) : [];
      return {
        month: q.month,
        label: monthLabel(q.month),
        status: s.status,
        salesman: e
          ? { empId, name: e.name, branchName: scope.branchNames.get(e.branchId ?? '') ?? null }
          : null,
        schemes: [...names].map(([schemeId, name]) => ({ schemeId, name })),
        rows,
        totals: {
          rows: rows.length,
          share: money(sumOf(docs, 'amount')),
          commission: money(sumOf(docs, 'commission')),
          ...(rights.override ? costTotals(docs) : {}),
        },
      };
    });
  }

  async leftOut(q: SalesmanCommissionLeftOutDto): Promise<LeftOutPayload> {
    await this.assertRight('view');
    const scope = await this.scope(q);
    return this.read(async (db) => {
      const { rows, totals, note } = await this.leftOutRows(db, q, scope);
      const own = q.kind ? rows.filter((r) => r.kind === q.kind) : rows;
      return {
        month: q.month,
        label: monthLabel(q.month),
        rows: own.slice(0, LEFT_OUT_ON_SCREEN),
        totals: q.kind ? totals.filter((t) => t.kind === q.kind) : totals,
        rowCount: own.length,
        truncated: own.length > LEFT_OUT_ON_SCREEN,
        note,
      };
    });
  }

  /** The list of the approve window: what head office can know about each shop. */
  async shops(q: SalesmanCommissionMonthDto): Promise<ShopsPayload> {
    await this.assertRight('view');
    await this.assertRight('post');
    const companyId = this.companyId(q);
    await this.assertApprover(companyId);
    const shops = await this.read((db) => this.shopRows(db, companyId, q.month));
    return { month: q.month, label: monthLabel(q.month), shops };
  }

  /**
   * Freezes a month. The lock comes before anything is read, so the second of two people waits, then sees the first one's
   * approval: LOCK TABLE takes no snapshot, an advisory lock (a SELECT) would, and would then not see it.
   */
  async approve(q: ApproveSalesmanCommissionDto): Promise<ApprovePayload> {
    await this.assertRight('view');
    await this.assertRight('post');
    const companyId = this.companyId(q);
    await this.assertApprover(companyId);
    return this.read(async (db) => {
      const s = await this.statement(db, companyId, q.month, false, true);
      const refusal = orderRefusal(s);
      if (refusal) this.refuse(refusal, 'month');
      if (!q.shopsChecked) {
        const reason = 'shopsChecked must be ticked';
        this.refuse({ code: Code.SHOPS_UNCHECKED, reason }, 'shopsChecked');
      }
      if (figuresKey(q.month, s.salesmen, s.leftOut) !== q.figuresKey) {
        const reason = 'the figures are not those of the last summary';
        this.refuse({ code: Code.FIGURES_CHANGED, reason }, 'figuresKey');
      }
      const totals = totalsOf(s.salesmen);
      const { monthId, approvedOn } = await insertApproval(db, {
        companyId,
        branchId: await this.approvingBranch(db, companyId),
        accYear: accYearOf(q.month),
        month: q.month,
        actor: this.ctx.getUserId() ?? DEFAULT_AUDIT_ACTOR,
        shopsChecked: q.shopsChecked,
        shops: await this.shopRows(db, companyId, q.month),
        leftOut: s.leftOut,
        totals,
        salesmen: s.salesmen,
      });
      return { monthId, approvedOn: istIso(approvedOn), totals };
    }, true);
  }

  /** Everything the screen can show, for Excel. */
  async export(q: SalesmanCommissionSummaryDto): Promise<ExportPayload> {
    return this.whole(q, 'export');
  }

  /** The same for the paper, under the Print right. */
  async printData(q: SalesmanCommissionSummaryDto): Promise<ExportPayload> {
    return this.whole(q, 'print');
  }

  private async whole(
    q: SalesmanCommissionSummaryDto,
    right: 'export' | 'print',
  ): Promise<ExportPayload> {
    await this.assertRight('view');
    const rights = await this.assertRight(right);
    const scope = await this.scope(q);
    return this.read(async (db) => {
      const s = await this.statement(db, scope.companyId, q.month, { empId: q.empId ?? null });
      const summary = this.summaryOf(s, scope, q.empId ?? null, rights);
      const shown = this.visible(s.salesmen, scope, q.empId ?? null);
      const bills = await this.billRows(db, shown, scope.branchNames, rights);
      const nameOf = new Map(shown.map((e) => [e.empId, e.name]));
      const { rows, note } = await this.leftOutRows(db, q, scope, s);
      const { name } = await companyFacts(db, scope.companyId, q.month);
      return {
        ...summary,
        companyName: name,
        branchName: scope.branchId ? (scope.branchNames.get(scope.branchId) ?? null) : null,
        ...(rights.override
          ? { billTotals: costTotals(shown.flatMap((e) => e.rules.flatMap((r) => r.docs))) }
          : {}),
        bills: bills.map((b) => ({ ...b, salesman: nameOf.get(b.empId) ?? '' })),
        leftOutRows: rows,
        leftOutNote: note,
      };
    });
  }

  // ─── the figures ────────────────────────────────────────────────────────────

  /**
   * One snapshot for all tables of an answer. A plan for any dates is far slower than one for these, compiling it (jit) takes
   * longer than running it, and the search for late bills needs the memory.
   */
  read<T>(work: (db: Db) => Promise<T>, lock = false): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL jit = off`;
      await tx.$executeRaw`SET LOCAL plan_cache_mode = force_custom_plan`;
      await tx.$executeRaw`SET LOCAL work_mem = '64MB'`;
      if (lock) {
        await tx.$executeRaw`LOCK TABLE sales.salesman_comm_month IN SHARE ROW EXCLUSIVE MODE`;
      }
      return work(tx);
    }, TX);
  }

  /** `bills`: also the bills of an approved month (an open month has them anyway). */
  private async statement(
    db: Db,
    companyId: string,
    month: string,
    bills: false | { empId: string | null },
    forApproval = false,
  ): Promise<Statement> {
    const all = await approvals(db, companyId);
    const approved = approvedMonths(all);
    const today = await businessTodayFor(db, { companyId });
    const status = statusOf(month, approved, today);
    const notes: StatementNote[] = approved.twice.map((m) => ({
      code: 'APPROVED_TWICE',
      text: `${monthLabel(m)} was approved on two servers. The first approval is used.`,
    }));
    const approval = approved.byMonth.get(month) ?? null;
    if (approval) {
      const wanted = bills || null;
      const inAccounts = await this.inAccounts(
        db,
        companyId,
        all.filter((a) => a.month === month),
        today,
      );
      return {
        month,
        status,
        approval,
        next: approved.next,
        accounts: new Map(
          inAccounts.filter((e) => e.monthId === approval.monthId).map((e) => [e.empId, e]),
        ),
        otherEntries: inAccounts.filter((e) => e.monthId !== approval.monthId && e.voucherId),
        salesmen: await readApproved(db, approval, wanted),
        leftOut: Array.isArray(approval.leftOut) ? (approval.leftOut as LeftOutSum[]) : [],
        leftOutList: [],
        withoutItems: [],
        notes,
      };
    }
    const toApprove = await this.monthToApprove(db, companyId, approved, today);
    const isNext = toApprove === month;
    if (toApprove && month > toApprove) {
      const next = monthLabel(toApprove);
      notes.push({
        code: 'EARLIER_MONTH_OPEN',
        text: `${next} is not approved yet. Its late bills and what it carries on are not in these figures.`,
      });
    }
    const { result, leftOut } = await this.workOut(
      db,
      companyId,
      month,
      {
        since: isNext ? approved.first : null,
        ignored: approved.ignored,
        broughtFwd: isNext ? await this.carriedOn(db, approved) : new Map(),
      },
      forApproval,
    );
    for (const clash of result.clashes) {
      notes.push({
        code: 'SCHEMES_CLASH',
        text: `The schemes ${clash} cover the same goods, salesman and day. The later one is used.`,
      });
    }
    return {
      month,
      status,
      approval: null,
      accounts: null,
      otherEntries: [],
      next: toApprove,
      salesmen: result.salesmen,
      leftOut: sumLeftOut(leftOut),
      leftOutList: leftOut,
      withoutItems: result.withoutItems,
      notes,
    };
  }

  private async inAccounts(
    db: Db,
    companyId: string,
    ofMonth: readonly ApprovalRow[],
    today: string,
  ): Promise<MonthEntry[]> {
    const years = await entryYears(db, companyId, ofMonth[0].month);
    return monthEntries(db, companyId, ofMonth, years, today);
  }

  /** What the last approved month left as a minus. */
  private carriedOn(db: Db, approved: Approved): Promise<Map<string, Prisma.Decimal>> {
    const last = approved.next ? approved.byMonth.get(nextMonth(approved.next, -1)) : undefined;
    return last ? carried(db, last) : Promise.resolve(new Map<string, Prisma.Decimal>());
  }

  /**
   * A month that is over, has no paper, and gets nothing from the months before it cannot be approved, so it must not stop
   * the ones after it: it is passed over. A bill that comes for it later is a late bill of the next month.
   */
  private async monthToApprove(
    db: Db,
    companyId: string,
    approved: Approved,
    today: string,
  ): Promise<string | null> {
    const { next, first, ignored } = approved;
    if (!next || lastDayOf(next) >= today) return next;
    const day = await firstPaper(db, companyId, { from: next, to: lastDayOf(next) }, today);
    const month = `${(day ?? today).slice(0, 8)}01`;
    if (month === next || (await this.carriedOn(db, approved)).size > 0) return next;
    const from = { since: first, ignored, broughtFwd: new Map<string, Prisma.Decimal>() };
    const { result, leftOut } = await this.workOut(db, companyId, next, from);
    return result.salesmen.length > 0 || leftOut.length > 0 ? next : month;
  }

  private async workOut(
    db: Db,
    companyId: string,
    month: string,
    from: { since: string | null; ignored: string[]; broughtFwd: Map<string, Prisma.Decimal> },
    forApproval = false,
  ) {
    const period = {
      companyId,
      from: month,
      to: lastDayOf(month),
      since: from.since,
      ignored: from.ignored,
      forApproval,
    };
    const source = await readMonth(db, period, from.broughtFwd);
    const result = calculate(source);
    const none = source.noSalesman.map(
      (d): LeftOut => ({ ...d, kind: 'NO_SALESMAN', item: null, empIds: [] }),
    );
    return { result, leftOut: [...none, ...result.leftOut].sort(byDoc) };
  }

  private summaryOf(
    s: Statement,
    scope: Scope,
    empId: string | null,
    rights: MenuRights,
  ): SummaryPayload {
    const shown = this.visible(s.salesmen, scope, empId);
    const seen = this.seen(s.salesmen, scope, empId);
    const entries = s.accounts && shown.flatMap((e) => s.accounts?.get(e.empId) ?? []);
    const refusal = rights.post
      ? (scope.approverRefusal ?? orderRefusal(s))
      : { code: 'SMC_RIGHT_POST' as const, reason: 'You have no right to approve.' };
    return {
      companyId: scope.companyId,
      month: s.month,
      label: monthLabel(s.month),
      status: s.status,
      approvedOn: s.approval ? istIso(s.approval.approvedOn) : null,
      approvedBy: s.approval?.approvedBy ?? null,
      figuresKey: s.approval ? null : figuresKey(s.month, s.salesmen, s.leftOut),
      approve: { allowed: !refusal, code: refusal?.code ?? null, reason: refusal?.reason ?? null },
      canSeeCost: rights.override,
      totals: { ...totalsOf(shown), ...(entries ? entryTotals(entries) : {}) },
      salesmen: shown.map((e) => ({
        ...salesmanRow(e, scope.branchNames),
        ...(s.accounts ? entryColumns(s.accounts.get(e.empId)) : {}),
      })),
      rules: shown.flatMap((e) =>
        e.rules.filter((r) => !isQuietRule(r)).map((r) => ruleRow(r, rights.override)),
      ),
      leftOut: leftOutTotals(s.leftOut, seen),
      warnings: [
        ...s.notes,
        ...s.otherEntries
          .filter(
            (e) =>
              (!scope.branchId || e.branchId === scope.branchId) &&
              (!empId || e.empId === empId.toLowerCase()),
          )
          .map(otherEntryNote),
        ...withoutItemsNote(s.withoutItems, seen, scope.branchNames),
      ],
    };
  }

  private visible(all: readonly EmpResult[], scope: Scope, empId: string | null): EmpResult[] {
    return all.filter(
      (e) =>
        (!scope.branchId || e.branchId === scope.branchId) &&
        (!empId || e.empId === empId.toLowerCase()),
    );
  }

  private seen(all: readonly EmpResult[], scope: Scope, empId: string | null): Seen {
    const ids = new Set(this.visible(all, scope, empId).map((e) => e.empId));
    return { branchId: scope.branchId, isSeen: (id) => ids.has(id) };
  }

  private async billRows(
    db: Db,
    shown: readonly EmpResult[],
    branches: ReadonlyMap<string, string>,
    rights: MenuRights,
  ): Promise<BillRow[]> {
    const all = shown.map((e) => ({
      e,
      rows: e.rules
        .flatMap((r) => r.docs.filter((d) => !isQuiet(d)).map((d) => ({ r, d })))
        .sort((a, b) => byDoc(a.d, b.d)),
    }));
    const papers = await paperNames(
      db,
      all.flatMap(({ rows }) => rows.map(({ d }) => d)),
    );
    const ids = [...papers.values()].flatMap((p) => p.salesmen);
    const names = { papers, branches, employees: await employees(db, ids) };
    return all.flatMap(({ rows }) => rows.map(({ r, d }) => billRow(r, d, names, rights.override)));
  }

  /** An approved month keeps only counts and amounts; its list is made from the papers of today. */
  private async leftOutRows(
    db: Db,
    q: SalesmanCommissionSummaryDto,
    scope: Scope,
    known?: Statement,
  ): Promise<{ rows: LeftOutRow[]; totals: LeftOutPayload['totals']; note: string | null }> {
    const s = known ?? (await this.statement(db, scope.companyId, q.month, false));
    let list = s.leftOutList;
    let salesmen = s.salesmen;
    let note: string | null = null;
    if (s.approval) {
      const now = await this.workOut(db, scope.companyId, q.month, {
        since: null,
        ignored: [],
        broughtFwd: new Map(),
      });
      list = now.leftOut;
      salesmen = now.result.salesmen;
      note = `${monthLabel(q.month)} is approved. This list is made from the bills of today and can differ from the day of approval.`;
    }
    const seen = this.seen(salesmen, scope, q.empId ?? null);
    const own = list.filter((l) => seesLeftOut(l, seen));
    const papers = await paperNames(db, own);
    const names = new Map(salesmen.map((e) => [e.empId, e.name]));
    return {
      rows: own.map((l) => ({
        kind: l.kind,
        reason: LEFT_OUT_REASON[l.kind],
        docType: l.docType,
        docId: l.docId,
        accYear: l.accYear,
        date: l.date,
        refno: l.refno,
        branchName: scope.branchNames.get(l.branchId) ?? null,
        customer: papers.get(l.docId)?.customer ?? null,
        item: l.item,
        salesman: l.empIds.map((id) => names.get(id) ?? '').join(', ') || null,
        value: money(l.value),
      })),
      totals: leftOutTotals(sumLeftOut(own), seen),
      note,
    };
  }

  private async shopRows(db: Db, companyId: string, month: string): Promise<ShopRow[]> {
    const to = lastDayOf(month);
    const rows = await shopStates(db, companyId, month, to);
    return rows.map((r) => ({
      ...r,
      lastReceived: r.lastReceived ? istIso(r.lastReceived) : null,
      quietDays: r.lastBillDate
        ? (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${r.lastBillDate}T00:00:00Z`)) / DAY_MS
        : null,
    }));
  }

  // ─── may it be approved ─────────────────────────────────────────────────────

  /** Head office, on the main server. A company with one active branch may have its own server (plan 5.3). */
  async approverRefusal(companyId: string): Promise<Refusal | null> {
    if (isOfflineSite(this.config)) {
      const branches = await this.prisma.branchMaster.count({
        where: { brCompId: companyId, brIsActive: true, brIsDeleted: false },
      });
      if (branches > 1) {
        return { code: Code.OFFLINE, reason: 'This is done on the main server only.' };
      }
    }
    return isHqUserType(this.ctx.getUserType())
      ? null
      : { code: Code.HEAD_OFFICE_ONLY, reason: 'Only head office can approve commission.' };
  }

  private async assertApprover(companyId: string): Promise<void> {
    const refusal = await this.approverRefusal(companyId);
    if (refusal) this.refuse(refusal, 'request');
  }

  async approvingBranch(db: Db, companyId: string): Promise<string> {
    const userId = this.ctx.getUserId();
    const own = this.ctx.getBranchId() ?? (userId ? await userBranch(db, userId) : null);
    const branches = await db.branchMaster.findMany({
      where: { brCompId: companyId, brIsDeleted: false },
      orderBy: [{ brIsDefault: 'desc' }, { brName: 'asc' }],
      select: { brId: true },
    });
    return branches.find((b) => b.brId === own)?.brId ?? branches[0].brId;
  }

  // ─── who may see what ───────────────────────────────────────────────────────

  async assertRight(right: MenuRight): Promise<MenuRights> {
    const userId = this.ctx.getUserId();
    if (right !== 'view') {
      return assertMenuRight(this.prisma, {
        userId,
        menuId: SALESMAN_COMMISSION_MENU_ID,
        right,
        codePrefix: 'SMC',
        action: `${right === 'post' ? 'approve' : right} salesman commission`,
      });
    }
    const rights = userId
      ? await loadRights(this.prisma, userId, SALESMAN_COMMISSION_MENU_ID)
      : { ...NO_RIGHTS };
    if (!rights.view) {
      // The scheme screen has the same code; `screen` picks the words of this one.
      const message = `This user may not open Salesman Commission (menu ${SALESMAN_COMMISSION_MENU_ID}: ${RIGHT_COLUMN.view} is not granted)`;
      throwSalesForbidden<SalesmanCommissionErrorDetail>(message, [
        { field: 'userId', message, code: 'SMC_RIGHT_VIEW', screen: 'STATEMENT' },
      ]);
    }
    return rights;
  }

  companyId(q: SalesmanCommissionFilterDto): string {
    const own = this.ctx.getCompanyId();
    if (!own || q.companyId?.toLowerCase() !== own.toLowerCase()) {
      const message = "companyId must be the login's company";
      throwSalesBadRequest<SalesmanCommissionErrorDetail>(message, [
        { field: 'companyId', message, code: Code.COMPANY_REQUIRED, screen: 'STATEMENT' },
      ]);
    }
    return own;
  }

  /** As the Coupon Report: head office sees all, anyone else the branch of the counter or of the user. */
  private async ownBranch(): Promise<string | null> {
    if (isHqUserType(this.ctx.getUserType())) return null;
    const userId = this.ctx.getUserId();
    return this.ctx.getBranchId() ?? (userId ? await userBranch(this.prisma, userId) : null);
  }

  async scope(q: SalesmanCommissionFilterDto & { branchId?: string | null }): Promise<Scope> {
    const companyId = this.companyId(q);
    const own = await this.ownBranch();
    const branches = await companyBranches(this.prisma, companyId);
    const asked = q.branchId ?? null;
    if (asked && ((own && asked !== own) || !branches.some((b) => b.branchId === asked))) {
      const message = `Branch ${asked} is not one this user may see`;
      throwSalesForbidden<SalesmanCommissionErrorDetail>('Branch not allowed', [
        { field: 'branchId', message, code: AuthErrorCode.BRANCH_NOT_ALLOWED },
      ]);
    }
    return {
      companyId,
      branchId: asked ?? own,
      branchNames: new Map(branches.map((b) => [b.branchId, b.name])),
      approverRefusal: await this.approverRefusal(companyId),
    };
  }

  private refuse(r: Refusal, field: string): never {
    const errors: SalesmanCommissionErrorDetail[] = [
      { field, message: r.reason, code: r.code, ...(r.params ? { params: r.params } : {}) },
    ];
    if (r.code === Code.OFFLINE || r.code === Code.HEAD_OFFICE_ONLY) {
      throwSalesForbidden<SalesmanCommissionErrorDetail>(r.reason, errors);
    }
    if (r.code === Code.SHOPS_UNCHECKED) {
      throwSalesBadRequest<SalesmanCommissionErrorDetail>(r.reason, errors);
    }
    throwSalesConflict<SalesmanCommissionErrorDetail>(r.reason, errors);
  }
}

export interface Scope {
  companyId: string;
  /** The branch of the salesmen shown; null = all. */
  branchId: string | null;
  branchNames: Map<string, string>;
  approverRefusal: Refusal | null;
}

function statusOf(month: string, approved: Approved, today: string): MonthStatus {
  if (approved.byMonth.has(month)) return 'APPROVED';
  return lastDayOf(month) < today ? 'OPEN' : 'RUNNING';
}

const sumOf = (docs: readonly DocResult[], key: 'amount' | 'profit' | 'noCost' | 'commission') =>
  docs.reduce((total, d) => total.plus(d[key]), new Prisma.Decimal(0));
/** Of the exact figures, not of the rounded rows. */
const costTotals = (docs: readonly DocResult[]) =>
  costOf({
    amount: sumOf(docs, 'amount'),
    profit: sumOf(docs, 'profit'),
    noCost: sumOf(docs, 'noCost'),
  });

/** Approved already, not over yet, not its turn, or nothing in it. */
function orderRefusal(s: Statement): Refusal | null {
  const label = monthLabel(s.month);
  const params = { month: label };
  if (s.status === 'APPROVED') {
    return { code: Code.ALREADY_APPROVED, reason: `${label} is already approved.`, params };
  }
  if (s.status === 'RUNNING') {
    return { code: Code.MONTH_OPEN, reason: `${label} has not ended yet.`, params };
  }
  const { next } = s;
  const isEmpty = s.salesmen.length === 0 && s.leftOut.length === 0;
  if (isEmpty && !(next && s.month > next)) {
    const reason = `${label} has no bills, so there is nothing to approve.`;
    return { code: Code.NO_BILLS, reason, params };
  }
  if (next && next !== s.month) {
    const first = monthLabel(next);
    return { code: Code.MONTH_ORDER, reason: `Approve ${first} first.`, params: { month: first } };
  }
  return null;
}
