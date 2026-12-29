import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { looseSearchSql } from '../../../common/search/loose-search';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { loadRights } from '../../../common/posting/rights';
import { isStopped } from '../../whatsapp/wa-consent';
import { normalisedOrNull } from '../../whatsapp/wa-phone';
import {
  countedLegsSql,
  createdByJoinSql,
  isoDate,
  money,
  openingSetSql,
  sided,
} from '../common/voucher-books.sql';
// Party Outstanding's own SQL and ageing rules, imported read-only (plan
// 2026-12-15 decision 5): the PENDING BILLS tile is its figure, never a copy.
import { istToday, parseBuckets } from '../party-outstanding/party-outstanding.ageing';
import { billsWith, type SqlScope } from '../party-outstanding/party-outstanding.sql';
import {
  throwAccountsBadRequest,
  throwAccountsForbidden,
  throwAccountsNotFound,
  throwUnprocessable,
} from 'src/common/utils/module-service.utils';
import type {
  LedgerStatementExportDto,
  LedgerStatementLedgersDto,
  LedgerStatementMonthlyDto,
  LedgerStatementRangeDto,
  LedgerStatementScopeDto,
  LedgerStatementVoucherLegsDto,
  LedgerStatementVouchersDto,
} from './dto/ledger-statement-query.dto';
import {
  billSettledBySql,
  itemLinesSql,
  PURCHASE_ENTRY_MENU_ID,
  PURCHASE_SIDE_DOC_TYPES,
  raisedBillsSql,
  voucherSettlesSql,
  type ItemLineRow,
  type RaisedBillRow,
  type SettledByRow,
  type SettlesRow,
} from './ledger-statement.items.sql';
import {
  LEDGER_STATEMENT_ERROR,
  type DailyPayload,
  type ExportPayload,
  type LedgerFacts,
  type LedgerHeaderPayload,
  type LedgerPickPayload,
  type MonthlyPayload,
  type OpenTarget,
  type OutstandingSideName,
  type PendingBillsTile,
  type PeriodSummary,
  type RaisedBill,
  type RatesHiddenReason,
  type RowKind,
  type ShownTotals,
  type SidedAmount,
  type TypeInPeriod,
  type VoucherHead,
  type VoucherLeg,
  type VoucherLegsPayload,
  type VoucherRow,
  type VouchersPayload,
} from './types/ledger-statement.types';

/**
 * Ledger Statement — a read-only report over the `acc_vouchers` legs of ONE
 * ledger for ONE period (plan 2026-09-25). It writes nothing.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 *  THE ONE DEFINITION OF A BALANCE (§4) — `legsSql` and `openingSql`
 * ═══════════════════════════════════════════════════════════════════════════
 *
 *   balance(asOf) = opening set (acc_opening_balance, this year, 'D' +, 'C' −)
 *                 + Σ av_signed_amount of live legs, date ≤ asOf, whose header
 *                   is POSTED **or CANCELLED**
 *
 * CANCELLED counts because a cancel keeps the original's legs and posts a
 * POSTED mirror with the opposite ones: the pair nets to zero. DRAFT and
 * APPROVED never count. Company-scoped always (`av_company_id`,
 * `op_company_id`) — a shared ledger (`led_company_id IS NULL`) shows only this
 * company's movement. Branch: one branch = its opening set and its legs; All =
 * every opening set (company-level + every branch's) and every leg (§4.2, L2).
 *
 * Deliberately NOT `accounts.fn_ledger_book_balance` (§2 / §13): the SQL lives
 * in ../common/voucher-books.sql.ts, which the Account Day Summary reads too.
 */

const STATEMENT_MENU_ID = 258; // "Ledger Statement" under 137 (§10)
const MONTHLY_MENU_ID = 144; // "Ledger Monthly Summary" opens the same screen (L1)
const EXPORT_ROW_CAP = 20_000;
const DEFAULT_PAGE_SIZE = 200;
const DEFAULT_PICK_LIMIT = 30;
const ZERO = new Prisma.Decimal(0);
/** int4's top: a larger voucherTypeIds id cannot exist (and would not bind as ::int). */
const INT4_MAX = 2_147_483_647;
/** 2026-12-16 — /voucher-legs ratesHiddenReason: no View on 24 for a purchase-side document. */
const RATES_HIDDEN_NO_PURCHASE_VIEW: RatesHiddenReason = 'NO_PURCHASE_VIEW';
const VOUCHER_TYPE_UNKNOWN_MESSAGE =
  'One of the voucher types picked is not known. Open More filters (F8) and pick the types again.';

interface Scope {
  companyId: string;
  accYear: string;
  branchId: string | null;
  ledgerId: string;
  /** fy_begin_date, or fy_books_begin_date when that is later. */
  yearBegin: string;
  fyBegin: string;
  fyEnd: string;
}

interface CoreRow {
  vid: string;
  vyr: string;
  vdate: Date;
  dr: Prisma.Decimal;
  cr: Prisma.Decimal;
  net: Prisma.Decimal;
  status: string;
  kind: RowKind;
  pair_inside: boolean;
  running: Prisma.Decimal;
  total_rows: bigint;
  branch_id: string | null;
  branch_name: string | null;
  vtype_id: number;
  vtype_name: string | null;
  vtype_short: string | null;
  refno: string | null;
  remarks: string | null;
  usr_refno: string | null;
  created_by: string | null;
  created_by_name: string | null;
  src_module: string | null;
  src_doc_type: string | null;
  src_doc_id: string | null;
  /** 2026-12-15 — rows before the type filter (w0) and the shown rows' gross sums (w). */
  all_rows: bigint;
  shown_dr: Prisma.Decimal;
  shown_cr: Prisma.Decimal;
  /** 2026-12-15 — for a REVERSAL row, the voucher it reverses (what Enter opens). */
  orig_id: string | null;
  orig_yr: string | null;
  orig_branch_id: string | null;
  orig_vtype_id: number | null;
  orig_src_module: string | null;
  orig_src_doc_type: string | null;
  orig_src_doc_id: string | null;
  /** 2026-12-16 SF-1 — the type the filter files this row under (kind CTEs' ftype_id). */
  ftype_id: number | null;
}

/** Filtered count / unfiltered count / shown sums — for a page with no row. */
interface RowCounts {
  shown: number;
  all: number;
  dr: Prisma.Decimal;
  cr: Prisma.Decimal;
}

/** One voucher type's root in the vchr_parent_id chain. */
interface TypeRoot {
  code: string | null;
  menuId: number | null;
  inRegister: boolean;
}

interface LegRow {
  vid: string;
  vyr: string;
  row_no: number;
  dr_cr: string;
  ledger_id: string;
  ledger_name: string | null;
  amount: Prisma.Decimal;
  role: string | null;
  remarks: string | null;
  opp_ledger_id: string | null;
  opp_ledger_name: string | null;
}

@Injectable()
export class LedgerStatementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  // ═════════════════════════════════════════════════════════════════════════
  //  §5.1 — the picker
  // ═════════════════════════════════════════════════════════════════════════

  async ledgers(q: LedgerStatementLedgersDto): Promise<LedgerPickPayload> {
    await this.assertMenuRight();
    if (q.around) return { items: [], neighbours: await this.neighboursOf(q) };
    // 2026-12-15 LS-02: balances need the year — checked before any ledger is read.
    let balanceYear: { accYear: string; upTo: string } | null = null;
    if (q.withBalance === true) {
      if (!q.accYear) {
        refuse(
          LEDGER_STATEMENT_ERROR.YEAR_UNKNOWN,
          'accYear',
          'Balances need the year: send accYear with withBalance=true.',
        );
      }
      const fy = await this.fiscalYear(q.companyId, q.accYear);
      const fyEnd = isoDate(fy.fy_end_date);
      const today = istToday();
      balanceYear = { accYear: q.accYear, upTo: today < fyEnd ? today : fyEnd };
    }
    const rows = await this.prisma.$queryRaw<
      {
        led_id: string;
        led_name: string;
        led_group_id: string | null;
        acc_group_name: string | null;
        led_is_bill_by_bill: boolean | null;
        led_company_id: string | null;
        led_is_deleted: boolean;
        cus_code: string | null;
        arm_name: string | null;
        led_phone1: string | null;
        led_whatsapp_no: string | null;
      }[]
    >`
      SELECT l.led_id, l.led_name, l.led_group_id, g.acc_group_name, l.led_is_bill_by_bill,
             l.led_company_id, l.led_is_deleted, c.cus_code, am.arm_name,
             l.led_phone1, l.led_whatsapp_no
        FROM accounts.acc_ledger_master l
        LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
        LEFT JOIN sales.customers c ON c.cus_id = l.led_id
        LEFT JOIN sales.area_master am ON am.arm_id = c.cus_area_id
       WHERE (l.led_is_deleted = false OR ${q.includeDeleted === true})
         AND (l.led_company_id IS NULL OR l.led_company_id = ${q.companyId}::uuid)
         AND (${q.groupId ?? null}::uuid IS NULL OR l.led_group_id = ${q.groupId ?? null}::uuid)
         AND ${looseSearchSql(
           ['l.led_name', 'l.led_alias', 'l.led_short', 'l.led_gstin_no', 'l.led_phone1', 'c.cus_code'],
           q.search,
         )}
       ORDER BY l.led_name, l.led_id
       LIMIT ${q.limit ?? DEFAULT_PICK_LIMIT}`;
    const balances =
      balanceYear && rows.length > 0
        ? await this.balancesOf(
            q.companyId,
            balanceYear,
            rows.map((r) => r.led_id),
          )
        : null;
    return {
      items: rows.map((r) => ({
        ledgerId: r.led_id,
        name: r.led_name,
        groupId: r.led_group_id,
        groupName: r.acc_group_name,
        isBillByBill: r.led_is_bill_by_bill === true,
        isShared: r.led_company_id === null,
        isDeleted: r.led_is_deleted === true,
        code: trimmed(r.cus_code),
        area: trimmed(r.arm_name),
        mobile: trimmed(r.led_phone1) ?? trimmed(r.led_whatsapp_no),
        ...(balances ? { balance: sided(balances.get(r.led_id) ?? ZERO) } : {}),
      })),
    };
  }

  /**
   * 2026-12-15 (walk) — the ledger before and after `around` in the picker order
   * (name, id), inside the group (given, else the anchor's own). Keyset, so the
   * walk never meets the 100-row cap.
   */
  private async neighboursOf(
    q: LedgerStatementLedgersDto,
  ): Promise<NonNullable<LedgerPickPayload['neighbours']>> {
    const include = q.includeDeleted === true;
    const anchor = await this.prisma.$queryRaw<
      { led_name: string; led_group_id: string | null }[]
    >`
      SELECT l.led_name, l.led_group_id FROM accounts.acc_ledger_master l
       WHERE l.led_id = ${q.around}::uuid
         AND (l.led_is_deleted = false OR ${include})
         AND (l.led_company_id IS NULL OR l.led_company_id = ${q.companyId}::uuid)`;
    if (anchor.length === 0) return { prev: null, next: null };
    const groupId = q.groupId ?? anchor[0].led_group_id;
    type Row = { led_id: string; led_name: string };
    const [prev, next] = await Promise.all([
      this.prisma.$queryRaw<Row[]>`
        SELECT l.led_id, l.led_name FROM accounts.acc_ledger_master l
         WHERE (l.led_is_deleted = false OR ${include})
           AND (l.led_company_id IS NULL OR l.led_company_id = ${q.companyId}::uuid)
           AND l.led_group_id IS NOT DISTINCT FROM ${groupId}::uuid
           AND (l.led_name, l.led_id) < (${anchor[0].led_name}, ${q.around}::uuid)
         ORDER BY l.led_name DESC, l.led_id DESC LIMIT 1`,
      this.prisma.$queryRaw<Row[]>`
        SELECT l.led_id, l.led_name FROM accounts.acc_ledger_master l
         WHERE (l.led_is_deleted = false OR ${include})
           AND (l.led_company_id IS NULL OR l.led_company_id = ${q.companyId}::uuid)
           AND l.led_group_id IS NOT DISTINCT FROM ${groupId}::uuid
           AND (l.led_name, l.led_id) > (${anchor[0].led_name}, ${q.around}::uuid)
         ORDER BY l.led_name, l.led_id LIMIT 1`,
    ]);
    const one = (r: Row[]) => (r[0] ? { ledgerId: r[0].led_id, name: r[0].led_name } : null);
    return { prev: one(prev), next: one(next) };
  }

  /**
   * LS-02 — the picker's balances in ONE statement: the year's opening set of
   * every branch plus the counted legs dated ≤ upTo (voucher-books fragments,
   * All branches), per ledger.
   */
  private async balancesOf(
    companyId: string,
    year: { accYear: string; upTo: string },
    ledgerIds: string[],
  ): Promise<Map<string, Prisma.Decimal>> {
    const books = { companyId, accYear: year.accYear, branchId: null };
    const ledgers = { ledgerIds };
    const rows = await this.prisma.$queryRaw<{ ledger_id: string; bal: Prisma.Decimal }[]>`
      WITH op AS (${openingSetSql(books, ledgers)}),
      lg AS (SELECT x.av_ledger_id AS ledger_id, SUM(x.av_signed_amount) AS amt
               FROM (${countedLegsSql(books, { upTo: year.upTo, ledgers })}) x
              GROUP BY x.av_ledger_id)
      SELECT ids.id AS ledger_id, COALESCE(op.amt, 0) + COALESCE(lg.amt, 0) AS bal
        FROM unnest(${ledgerIds}::uuid[]) AS ids(id)
        LEFT JOIN op ON op.ledger_id = ids.id
        LEFT JOIN lg ON lg.ledger_id = ids.id`;
    return new Map(rows.map((r) => [r.ledger_id, new Prisma.Decimal(r.bal)]));
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §5.2 — the three top panels
  // ═════════════════════════════════════════════════════════════════════════

  async header(q: LedgerStatementRangeDto): Promise<LedgerHeaderPayload> {
    await this.assertMenuRight();
    const scope = await this.resolveScope(q);
    this.assertRange(scope, q.fromDate, q.toDate);
    const [card, stats] = await Promise.all([
      this.ledgerCard(scope),
      this.periodStats(scope, q.fromDate, q.toDate),
    ]);
    const { facts } = card;
    const closing = stats.closing;
    const bills = facts.isBillByBill
      ? await this.pendingBills(scope, q.toDate, this.billsSide(card, closing), closing)
      : null;
    return {
      ledger: facts,
      period: stats.summary,
      closingPctOfLimit: pctOfLimit(closing, facts.creditLimit),
      bills,
      typesInPeriod: stats.types,
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §5.3 — the grid
  // ═════════════════════════════════════════════════════════════════════════

  async vouchers(q: LedgerStatementVouchersDto): Promise<VouchersPayload> {
    await this.assertMenuRight();
    const scope = await this.resolveScope(q);
    this.assertRange(scope, q.fromDate, q.toDate);
    const typeIds = await this.voucherTypeFilter(q.voucherTypeIds);
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? DEFAULT_PAGE_SIZE;
    const includeCancelled = q.includeCancelled ?? true;
    const [totals, core] = await Promise.all([
      this.totals(scope, q.fromDate, q.toDate),
      this.coreRows(scope, q.fromDate, q.toDate, includeCancelled, typeIds, {
        limit: pageSize,
        offset: (page - 1) * pageSize,
      }),
    ]);
    const rows = await this.decorate(scope, core, {
      withBillRefs: q.withBillRefs ?? true,
      withLegs: q.withLegs ?? false,
    });
    const counts =
      core.length > 0
        ? countsOf(core[0])
        : await this.countRows(scope, q.fromDate, q.toDate, includeCancelled, typeIds);
    const { broughtForward, carriedForward } = this.forwards(core, totals, page > 1);
    return {
      broughtForward,
      rows,
      carriedForward,
      page: { page, pageSize, totalRows: counts.shown },
      hiddenRows: counts.all - counts.shown,
      shownTotals: shownTotalsOf(counts),
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §5.4 — every leg of one voucher
  // ═════════════════════════════════════════════════════════════════════════

  async voucherLegs(q: LedgerStatementVoucherLegsDto): Promise<VoucherLegsPayload> {
    await this.assertMenuRight();
    const [header] = await this.prisma.$queryRaw<
      {
        refno: string | null;
        vdate: Date;
        status: string;
        type_name: string | null;
        type_short: string | null;
        branch_name: string | null;
        created_by: string | null;
        created_by_name: string | null;
        created_at: string | null;
        remarks: string | null;
        usr_refno: string | null;
        src_doc_type: string | null;
        src_doc_id: string | null;
      }[]
    >`
      SELECT avh_voucher_refno AS refno, avh_voucher_date AS vdate, avh_voucher_status AS status,
             t.vchr_type_name AS type_name, t.vchr_type_short AS type_short, b.br_name AS branch_name,
             avh_created_by AS created_by, u.usr_login_name AS created_by_name,
             to_char(avh_created_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS created_at,
             avh_remarks AS remarks, avh_usr_refno AS usr_refno,
             avh_src_doc_type AS src_doc_type, avh_src_doc_id AS src_doc_id
        FROM accounts.acc_voucher_header
        LEFT JOIN accounts.acc_voucher_types t ON t.vchr_type_id = avh_voucher_type_id
        LEFT JOIN public.branch_master b ON b.br_id = avh_branch_id
        ${createdByJoinSql('avh_created_by', 'u')}
       WHERE avh_voucher_id = ${q.voucherId}::uuid AND avh_acc_year = ${q.accYear}::char(9)
         AND avh_company_id = ${q.companyId}::uuid AND avh_is_deleted = false`;
    if (!header) {
      throwAccountsNotFound(
        'Voucher not found',
        'voucherId',
        `No voucher ${q.voucherId} in ${q.accYear} for this company`,
        LEDGER_STATEMENT_ERROR.VOUCHER_NOT_FOUND,
      );
    }
    const itemsSql = itemLinesSql(header.src_doc_type ?? null, header.src_doc_id ?? null, q.accYear);
    // 2026-12-16 (owner): a purchase-side document's item rates need View on 24.
    const purchaseSide = !!header.src_doc_type && PURCHASE_SIDE_DOC_TYPES.has(header.src_doc_type);
    const [legs, items, raised, settles, ratesVisible] = await Promise.all([
      this.legsOf([{ vid: q.voucherId, vyr: q.accYear }]),
      itemsSql ? this.prisma.$queryRaw<ItemLineRow[]>(itemsSql) : Promise.resolve([]),
      this.prisma.$queryRaw<RaisedBillRow[]>(raisedBillsSql(q.voucherId, q.accYear, q.ledgerId)),
      this.prisma.$queryRaw<SettlesRow[]>(voucherSettlesSql(q.voucherId, q.accYear, q.ledgerId)),
      purchaseSide ? this.canViewPurchaseEntry() : Promise.resolve(true),
    ]);
    const ratesHidden = !ratesVisible;
    // 2026-12-15 review NIT 10: only a voucher that touches the statement's ledger.
    if (!legs.some((leg) => leg.ledger_id === q.ledgerId)) {
      throwAccountsNotFound(
        'Voucher not found',
        'voucherId',
        `Voucher ${q.voucherId} has no leg on ledger ${q.ledgerId}`,
        LEDGER_STATEMENT_ERROR.VOUCHER_NOT_FOUND,
      );
    }
    const mine = raised.find((r) => r.is_this_ledger === true) ?? null;
    const settledBy = mine
      ? await this.prisma.$queryRaw<SettledByRow[]>(billSettledBySql(mine.abl_id, mine.abl_acc_year))
      : [];
    const head: VoucherHead = {
      typeName: header.type_name ?? null,
      typeShort: header.type_short ?? null,
      status: header.status,
      branchName: header.branch_name ?? null,
      createdBy: header.created_by_name ?? header.created_by ?? null,
      createdAt: header.created_at ?? null,
      narration: trimmed(header.remarks) ?? trimmed(header.usr_refno),
      dueDate: raised[0]?.due_date ? isoDate(raised[0].due_date) : null,
    };
    return {
      voucherId: q.voucherId,
      accYear: q.accYear,
      voucherNo: header.refno,
      date: isoDate(header.vdate),
      status: header.status,
      legs: legs.map((leg) => toLeg(leg, q.ledgerId)),
      head,
      items: items.map((line) => ({
        lineNo: line.line_no,
        itemName: line.item_name,
        qty: new Prisma.Decimal(line.qty ?? 0).toFixed(3),
        unit: line.unit,
        rate: ratesHidden ? null : money(line.rate),
        amount: ratesHidden ? null : money(line.amount),
      })),
      ratesHidden,
      ratesHiddenReason: ratesHidden ? RATES_HIDDEN_NO_PURCHASE_VIEW : null,
      bill: mine ? raisedBill(mine, settledBy) : null,
      settles: settles.map((r) => ({
        billNo: r.bill_no,
        billDate: r.bill_date ? isoDate(r.bill_date) : null,
        amount: money(r.amt),
      })),
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §5.5 — one row per day with movement
  // ═════════════════════════════════════════════════════════════════════════

  async daily(q: LedgerStatementRangeDto): Promise<DailyPayload> {
    await this.assertMenuRight();
    const scope = await this.resolveScope(q);
    this.assertRange(scope, q.fromDate, q.toDate);
    const [totals, days] = await Promise.all([
      this.totals(scope, q.fromDate, q.toDate),
      this.prisma.$queryRaw<
        {
          d: Date;
          dr: Prisma.Decimal;
          cr: Prisma.Decimal;
          n: bigint;
          closing: Prisma.Decimal;
        }[]
      >`
        WITH legs AS (${this.legsSql(scope, q.toDate)}),
        op AS (${this.openingSql(scope)}),
        before AS (SELECT COALESCE(SUM(av_signed_amount), 0) AS amt
                     FROM legs WHERE av_voucher_date < ${q.fromDate}::date),
        d AS (SELECT av_voucher_date AS d,
                     COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'DR'), 0) AS dr,
                     COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'CR'), 0) AS cr,
                     SUM(av_signed_amount) AS net,
                     COUNT(DISTINCT (av_voucher_id, av_acc_year)) AS n
                FROM legs WHERE av_voucher_date >= ${q.fromDate}::date
               GROUP BY av_voucher_date)
        SELECT d.d, d.dr, d.cr, d.n,
               (SELECT amt FROM op) + (SELECT amt FROM before)
               + SUM(d.net) OVER (ORDER BY d.d ROWS UNBOUNDED PRECEDING) AS closing
          FROM d ORDER BY d.d`,
    ]);
    return {
      opening: sided(totals.openingAtFrom),
      days: days.map((day) => ({
        date: isoDate(day.d),
        debit: money(day.dr),
        credit: money(day.cr),
        vouchers: Number(day.n),
        closing: sided(day.closing),
      })),
      closing: sided(totals.closing),
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §5.6 — the twelve months of the year
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * Without fromDate / toDate / voucherTypeIds: the whole year, exactly as
   * before. LS-10 (2026-12-15): with a range, only the months touching it;
   * debit / credit count only dates inside it (and the types picked);
   * `opening` is the true balance on fromDate − 1, each `closing` the true
   * balance at the month end (at toDate for the last month).
   * 2026-12-16 SF-1: the type filter files a REVERSAL under its original's
   * type (kind CTEs' ftype_id), as /vouchers does.
   */
  async monthly(q: LedgerStatementMonthlyDto): Promise<MonthlyPayload> {
    await this.assertMenuRight();
    const scope = await this.resolveScope(q);
    const range =
      q.fromDate !== undefined && q.toDate !== undefined ? { from: q.fromDate, to: q.toDate } : null;
    if (range) {
      this.assertRange(scope, range.from, range.to);
    }
    const typeIds = await this.voucherTypeFilter(q.voucherTypeIds);
    const ranged = range !== null;
    const from = range?.from ?? scope.fyBegin;
    const to = range?.to ?? scope.fyEnd;
    const includeCancelled = q.includeCancelled ?? true;
    const [opening, months] = await Promise.all([
      this.openingOf(scope),
      ranged
        ? this.prisma.$queryRaw<
            { mon: string; dr: Prisma.Decimal; cr: Prisma.Decimal; net: Prisma.Decimal }[]
          >`
            WITH legs AS (${this.legsSql(scope, to)})
            SELECT CASE WHEN av_voucher_date < ${from}::date THEN 'before'
                        ELSE to_char(av_voucher_date, 'YYYY-MM') END AS mon,
                   COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'DR'), 0) AS dr,
                   COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'CR'), 0) AS cr,
                   COALESCE(SUM(av_signed_amount), 0) AS net
              FROM legs GROUP BY 1`
        : this.prisma.$queryRaw<
            { mon: string; dr: Prisma.Decimal; cr: Prisma.Decimal; net: Prisma.Decimal }[]
          >`
            WITH legs AS (${this.legsSql(scope, scope.fyEnd)})
            SELECT to_char(av_voucher_date, 'YYYY-MM') AS mon,
                   COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'DR'), 0) AS dr,
                   COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'CR'), 0) AS cr,
                   COALESCE(SUM(av_signed_amount), 0) AS net
              FROM legs GROUP BY 1`,
    ]);
    // A month's debit / credit with a type filter (2026-12-16 SF-1) or the Cancelled tick off
    // (2026-12-15 SF-2) = the /vouchers rows that would show: the same kind CTEs and row filter,
    // a REVERSAL under the type of the voucher it reverses, so a cancelled pair stays together.
    // The net (and so every closing) is the legs' above and never moves.
    const shown =
      typeIds !== null || !includeCancelled
        ? await this.prisma.$queryRaw<{ mon: string; dr: Prisma.Decimal; cr: Prisma.Decimal }[]>`
            WITH ${this.kindCtes(scope, from, to)}
            SELECT to_char(k.vdate, 'YYYY-MM') AS mon, COALESCE(SUM(k.dr), 0) AS dr,
                   COALESCE(SUM(k.cr), 0) AS cr
              FROM k
             WHERE ${typeMatch('k.ftype_id', typeIds)}
               AND (${includeCancelled}::boolean OR NOT (k.kind <> 'NORMAL' AND k.pair_inside))
             GROUP BY 1`
        : null;
    const shownBy = shown ? new Map(shown.map((s) => [s.mon, s])) : null;
    const byMonth = new Map(months.map((m) => [m.mon, m] as const));
    const thisMonth = istToday().slice(0, 7);
    let running = opening.amount.plus(byMonth.get('before')?.net ?? ZERO);
    const openingAtFrom = running;
    const rows = monthsBetween(from, to).map((mon) => {
      const m = byMonth.get(mon);
      const figures = shownBy ? shownBy.get(mon) : m;
      running = running.plus(m?.net ?? ZERO);
      return {
        month: mon,
        debit: money(figures?.dr ?? ZERO),
        credit: money(figures?.cr ?? ZERO),
        closing: sided(running),
        isFuture: mon > thisMonth,
      };
    });
    return { opening: sided(openingAtFrom), months: rows, closing: sided(running) };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §5.7 — everything, for the client to print / file
  // ═════════════════════════════════════════════════════════════════════════

  async export(q: LedgerStatementExportDto): Promise<ExportPayload> {
    await this.assertMenuRight();
    const scope = await this.resolveScope(q);
    this.assertRange(scope, q.fromDate, q.toDate);
    const typeIds = await this.voucherTypeFilter(q.voucherTypeIds);
    const includeCancelled = q.includeCancelled ?? true;
    const core = await this.coreRows(scope, q.fromDate, q.toDate, includeCancelled, typeIds, {
      limit: EXPORT_ROW_CAP + 1,
      offset: 0,
    });
    if (core.length > EXPORT_ROW_CAP) {
      const count = Number(core[0].total_rows);
      throwUnprocessable('Range too large', [
        {
          field: 'fromDate',
          code: LEDGER_STATEMENT_ERROR.RANGE_TOO_LARGE,
          count,
          message: `${count} vouchers in this range — the export stops at ${EXPORT_ROW_CAP}. Narrow the dates.`,
        } as { field: string; message: string; code: string; count: number },
      ]);
    }
    const [card, stats, totals, rows, counts] = await Promise.all([
      this.ledgerCard(scope),
      this.periodStats(scope, q.fromDate, q.toDate),
      this.totals(scope, q.fromDate, q.toDate),
      this.decorate(scope, core, {
        withBillRefs: q.withBillRefs ?? true,
        withLegs: q.withLegs ?? false,
      }),
      core.length > 0
        ? Promise.resolve(countsOf(core[0]))
        : this.countRows(scope, q.fromDate, q.toDate, includeCancelled, typeIds),
    ]);
    return {
      ledger: card.facts,
      period: stats.summary,
      // NIT 8: with a type filter these are the TRUE balances around the shown rows, as /vouchers.
      ...this.forwards(core, totals, false),
      rows,
      totalRows: core.length,
      hiddenRows: counts.all - counts.shown,
      shownTotals: shownTotalsOf(counts),
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  The guards — §9 and the menu right
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * 403 unless the caller may view 258 "Ledger Statement" — or 144 "Ledger
   * Monthly Summary", which opens the same screen (L1). On every route, the
   * picker included: it lists every ledger's name.
   */
  private async assertMenuRight(): Promise<void> {
    const userId = this.requestContext.getUserId();
    const rows = isUuid(userId)
      ? await this.prisma.$queryRaw<{ ok: boolean }[]>`
          SELECT true AS ok FROM public.user_menus
           WHERE um_user_id = ${userId}::uuid
             AND um_menu_id IN (${STATEMENT_MENU_ID}::int, ${MONTHLY_MENU_ID}::int)
             AND um_can_view = true AND um_is_deleted = false
           LIMIT 1`
      : [];
    if (rows.length === 0) {
      throwAccountsForbidden('No access to the Ledger Statement', [
        {
          field: 'menu',
          code: LEDGER_STATEMENT_ERROR.NO_MENU_RIGHT,
          message: `This user may not view menu ${STATEMENT_MENU_ID} (Ledger Statement) or ${MONTHLY_MENU_ID} (Ledger Monthly Summary).`,
        } as { field: string; message: string; code: string },
      ]);
    }
  }

  /**
   * 2026-12-16 (owner) — may this user see a purchase document's item rates?
   * View on menu 24 (Purchase Entry), read through the house loadRights: no
   * row, no right; SUPER ADMIN / ADMIN hold it only through their own row, as
   * on every other screen. No refusal: the rates are left out instead.
   */
  private async canViewPurchaseEntry(): Promise<boolean> {
    const userId = this.requestContext.getUserId();
    if (!isUuid(userId)) {
      return false;
    }
    const rights = await loadRights(this.prisma, userId, PURCHASE_ENTRY_MENU_ID);
    return rights.view;
  }

  /** The company's fiscal year by name — 400 YEAR_UNKNOWN when it has none. */
  private async fiscalYear(
    companyId: string,
    accYear: string,
  ): Promise<{ fy_begin_date: Date; fy_end_date: Date; fy_books_begin_date: Date | null }> {
    const [fy] = await this.prisma.$queryRaw<
      { fy_begin_date: Date; fy_end_date: Date; fy_books_begin_date: Date | null }[]
    >`
      SELECT fy_begin_date, fy_end_date, fy_books_begin_date
        FROM public.fiscal_years
       WHERE comp_id = ${companyId}::uuid AND fy_year_name = ${accYear}::char(9)
         AND is_deleted = false
       LIMIT 1`;
    if (!fy) {
      refuse(
        LEDGER_STATEMENT_ERROR.YEAR_UNKNOWN,
        'accYear',
        `No fiscal year ${accYear} for this company.`,
      );
    }
    return fy;
  }

  /** YEAR_UNKNOWN / LEDGER_* / BRANCH_NOT_IN_COMPANY, in that order. */
  private async resolveScope(q: LedgerStatementScopeDto): Promise<Scope> {
    const fy = await this.fiscalYear(q.companyId, q.accYear);
    // Party rules D1-7: a deleted ledger still has its history; the report is read-only, so
    // every statement route opens it (the picker lists it only with includeDeleted).
    const [led] = await this.prisma.$queryRaw<{ led_company_id: string | null }[]>`
      SELECT led_company_id FROM accounts.acc_ledger_master
       WHERE led_id = ${q.ledgerId}::uuid`;
    if (!led) {
      throwAccountsNotFound(
        'Ledger not found',
        'ledgerId',
        `No live ledger ${q.ledgerId}`,
        LEDGER_STATEMENT_ERROR.LEDGER_NOT_FOUND,
      );
    }
    if (led.led_company_id !== null && led.led_company_id !== q.companyId) {
      refuse(
        LEDGER_STATEMENT_ERROR.LEDGER_NOT_IN_COMPANY,
        'ledgerId',
        'This ledger belongs to another company.',
      );
    }
    if (q.branchId) {
      const [br] = await this.prisma.$queryRaw<{ br_comp_id: string | null }[]>`
        SELECT br_comp_id FROM public.branch_master WHERE br_id = ${q.branchId}::uuid`;
      if (!br || br.br_comp_id !== q.companyId) {
        refuse(
          LEDGER_STATEMENT_ERROR.BRANCH_NOT_IN_COMPANY,
          'branchId',
          'This branch does not belong to the company.',
        );
      }
    }
    const fyBegin = isoDate(fy.fy_begin_date);
    const books = fy.fy_books_begin_date ? isoDate(fy.fy_books_begin_date) : fyBegin;
    return {
      companyId: q.companyId,
      accYear: q.accYear,
      branchId: q.branchId ?? null,
      ledgerId: q.ledgerId,
      yearBegin: books > fyBegin ? books : fyBegin,
      fyBegin,
      fyEnd: isoDate(fy.fy_end_date),
    };
  }

  /**
   * 2026-12-15 §5.2 — `"3,12,24"` → [3, 12, 24]; absent → null (every type).
   * 422 VOUCHER_TYPE_UNKNOWN when an id is not in accounts.acc_voucher_types.
   * The DTO already holds the text to digits and commas.
   */
  private async voucherTypeFilter(raw: string | undefined): Promise<number[] | null> {
    if (raw === undefined || raw === null || raw.trim() === '') {
      return null;
    }
    const ids = [...new Set(raw.split(',').map((part) => Number(part)))];
    const bindable = ids.every((id) => Number.isSafeInteger(id) && id >= 0 && id <= INT4_MAX);
    const known = bindable
      ? await this.prisma.$queryRaw<{ id: number }[]>`
          SELECT vchr_type_id AS id FROM accounts.acc_voucher_types
           WHERE vchr_type_id = ANY(${ids}::int[])`
      : [];
    if (!bindable || known.length !== ids.length) {
      throwUnprocessable('Voucher type not known', [
        {
          field: 'voucherTypeIds',
          code: LEDGER_STATEMENT_ERROR.VOUCHER_TYPE_UNKNOWN,
          message: VOUCHER_TYPE_UNKNOWN_MESSAGE,
        } as { field: string; message: string; code: string },
      ]);
    }
    return ids;
  }

  /** RANGE_REVERSED, RANGE_OUTSIDE_YEAR (L5: a range never stitches two years). */
  private assertRange(scope: Scope, from: string, to: string): void {
    if (from > to) {
      refuse(LEDGER_STATEMENT_ERROR.RANGE_REVERSED, 'fromDate', `${from} is after ${to}.`);
    }
    if (from < scope.fyBegin || to > scope.fyEnd) {
      refuse(
        LEDGER_STATEMENT_ERROR.RANGE_OUTSIDE_YEAR,
        from < scope.fyBegin ? 'fromDate' : 'toDate',
        `${scope.accYear} runs ${scope.fyBegin} to ${scope.fyEnd}; ${from} – ${to} is outside it.`,
      );
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §4 — the balance, as SQL fragments
  // ═════════════════════════════════════════════════════════════════════════

  /** This ledger's counted legs, up to `upTo`. Drives from ix_av_ledger. */
  private legsSql(scope: Scope, upTo: string): Prisma.Sql {
    return countedLegsSql(scope, { upTo, ledgers: { ledgerId: scope.ledgerId } });
  }

  /** The opening set as one signed figure (`amt`). 'D' +, 'C' −. */
  private openingSql(scope: Scope): Prisma.Sql {
    return Prisma.sql`
      SELECT COALESCE(SUM(x.amt), 0) AS amt
        FROM (${openingSetSql(scope, { ledgerId: scope.ledgerId })}) x`;
  }

  /** The opening, plus §4.2's note for a branch view of a company-level-only opening. */
  private async openingOf(scope: Scope): Promise<{ amount: Prisma.Decimal; note: string | null }> {
    const [row] = await this.prisma.$queryRaw<
      { amt: Prisma.Decimal; branch_rows: bigint; company_rows: bigint }[]
    >`
      SELECT COALESCE(SUM(CASE o.op_dr_cr WHEN 'D' THEN o.op_amount ELSE -o.op_amount END)
                        FILTER (WHERE ${scope.branchId}::uuid IS NULL
                                   OR o.op_branch_id = ${scope.branchId}::uuid), 0) AS amt,
             COUNT(*) FILTER (WHERE o.op_branch_id = ${scope.branchId}::uuid) AS branch_rows,
             COUNT(*) FILTER (WHERE o.op_branch_id IS NULL AND o.op_amount <> 0) AS company_rows
        FROM accounts.acc_opening_balance o
       WHERE o.op_company_id = ${scope.companyId}::uuid
         AND o.op_ledger_id  = ${scope.ledgerId}::uuid
         AND o.op_acc_year   = ${scope.accYear}::char(9)
         AND o.op_is_deleted = false`;
    const note =
      scope.branchId && Number(row.branch_rows) === 0 && Number(row.company_rows) > 0
        ? 'COMPANY_LEVEL_ONLY'
        : null;
    return { amount: new Prisma.Decimal(row.amt), note };
  }

  /** Opening at From and closing at To — independent of includeCancelled (a pair nets to zero). */
  private async totals(
    scope: Scope,
    from: string,
    to: string,
  ): Promise<{
    openingAtFrom: Prisma.Decimal;
    closing: Prisma.Decimal;
    dr: Prisma.Decimal;
    cr: Prisma.Decimal;
    drVouchers: number;
    crVouchers: number;
  }> {
    const [row] = await this.prisma.$queryRaw<
      {
        op: Prisma.Decimal;
        before: Prisma.Decimal;
        dr: Prisma.Decimal;
        cr: Prisma.Decimal;
        dr_n: bigint;
        cr_n: bigint;
      }[]
    >`
      WITH legs AS (${this.legsSql(scope, to)}),
      op AS (${this.openingSql(scope)})
      SELECT (SELECT amt FROM op) AS op,
             COALESCE(SUM(av_signed_amount) FILTER (WHERE av_voucher_date < ${from}::date), 0) AS before,
             COALESCE(SUM(av_amount) FILTER (WHERE av_voucher_date >= ${from}::date AND av_dr_cr = 'DR'), 0) AS dr,
             COALESCE(SUM(av_amount) FILTER (WHERE av_voucher_date >= ${from}::date AND av_dr_cr = 'CR'), 0) AS cr,
             COUNT(DISTINCT (av_voucher_id, av_acc_year))
               FILTER (WHERE av_voucher_date >= ${from}::date AND av_dr_cr = 'DR') AS dr_n,
             COUNT(DISTINCT (av_voucher_id, av_acc_year))
               FILTER (WHERE av_voucher_date >= ${from}::date AND av_dr_cr = 'CR') AS cr_n
        FROM legs`;
    const openingAtFrom = new Prisma.Decimal(row.op).plus(row.before);
    const dr = new Prisma.Decimal(row.dr);
    const cr = new Prisma.Decimal(row.cr);
    return {
      openingAtFrom,
      closing: openingAtFrom.plus(dr).minus(cr),
      dr,
      cr,
      drVouchers: Number(row.dr_n),
      crVouchers: Number(row.cr_n),
    };
  }

  /**
   * The PERIOD SUMMARY, its closing as a Decimal, and (2026-12-15 LS-05) the
   * voucher types with a row in the period. The cancelled pairs and the types
   * come from ONE pass over the kind CTEs.
   */
  private async periodStats(
    scope: Scope,
    from: string,
    to: string,
  ): Promise<{ summary: PeriodSummary; closing: Prisma.Decimal; types: TypeInPeriod[] }> {
    const [totals, opening, byType] = await Promise.all([
      this.totals(scope, from, to),
      this.openingOf(scope),
      this.prisma.$queryRaw<
        { vtype_id: number; name: string | null; short: string | null; n: bigint; pairs: bigint }[]
      >`
        WITH ${this.kindCtes(scope, from, to)}
        SELECT k.ftype_id AS vtype_id, t.vchr_type_name AS name, t.vchr_type_short AS short, COUNT(*) AS n,
               COUNT(*) FILTER (WHERE k.kind = 'CANCELLED' AND k.pair_inside) AS pairs
          FROM k LEFT JOIN accounts.acc_voucher_types t ON t.vchr_type_id = k.ftype_id
         GROUP BY k.ftype_id, t.vchr_type_name, t.vchr_type_short
         ORDER BY COUNT(*) DESC, t.vchr_type_name, k.ftype_id`,
    ]);
    const pairs = byType.reduce((sum, row) => sum + Number(row.pairs ?? 0), 0);
    return {
      summary: {
        fromDate: from,
        toDate: to,
        opening: sided(totals.openingAtFrom),
        debit: { amount: money(totals.dr), vouchers: totals.drVouchers },
        credit: { amount: money(totals.cr), vouchers: totals.crVouchers },
        closing: sided(totals.closing),
        cancelledPairs: pairs,
        openingNote: opening.note,
      },
      closing: totals.closing,
      types: byType.map((row) => ({
        voucherTypeId: Number(row.vtype_id),
        name: row.name,
        short: row.short,
        count: Number(row.n),
      })),
    };
  }

  /**
   * `legs`, `pv` (one row per voucher in the period) and `k` (each voucher's
   * row kind, and whether the OTHER half of its cancel pair is also in the
   * period). §7: CANCELLED = the header is; REVERSAL = a POSTED header that some
   * other header names in avh_reversal_voucher_id (ix_avh_reversal).
   *
   * 2026-12-16 SF-1: `ftype_id` = the type a row is filtered, counted and
   * grouped under — the reversed voucher's type for a REVERSAL row, else its
   * own. Every voucherTypeIds filter and typesInPeriod reads it, never vtype_id.
   */
  private kindCtes(scope: Scope, from: string, to: string): Prisma.Sql {
    return Prisma.sql`
      legs AS (${this.legsSql(scope, to)}),
      pv AS (
        SELECT av_voucher_id AS vid, av_acc_year AS vyr, MIN(av_voucher_date) AS vdate,
               COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'DR'), 0) AS dr,
               COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'CR'), 0) AS cr,
               SUM(av_signed_amount) AS net
          FROM legs WHERE av_voucher_date >= ${from}::date
         GROUP BY av_voucher_id, av_acc_year),
      hk AS MATERIALIZED (
        SELECT pv.*, h.avh_voucher_slno AS slno, h.avh_voucher_status AS status,
               h.avh_voucher_type_id AS vtype_id,
               o.avh_voucher_id AS orig_id, o.avh_acc_year AS orig_yr,
               o.avh_voucher_type_id AS orig_type_id,
               h.avh_reversal_voucher_id AS mirror_id, h.avh_reversal_acc_year AS mirror_yr
          FROM pv
          JOIN accounts.acc_voucher_header h
            ON h.avh_voucher_id = pv.vid AND h.avh_acc_year = pv.vyr
          LEFT JOIN LATERAL (
            SELECT o.avh_voucher_id, o.avh_acc_year, o.avh_voucher_type_id
              FROM accounts.acc_voucher_header o
             WHERE o.avh_reversal_voucher_id = pv.vid AND o.avh_reversal_acc_year = pv.vyr
               AND o.avh_is_deleted = false
             LIMIT 1) o ON true),
      k AS (
        SELECT hk.*,
               CASE WHEN hk.status = 'CANCELLED' THEN 'CANCELLED'
                    WHEN hk.orig_id IS NOT NULL THEN 'REVERSAL'
                    ELSE 'NORMAL' END AS kind,
               CASE WHEN hk.status = 'CANCELLED' THEN pm.vid IS NOT NULL
                    WHEN hk.orig_id IS NOT NULL THEN po.vid IS NOT NULL
                    ELSE false END AS pair_inside,
               -- 2026-12-16 SF-1 (owner, option a): the type the F8 filter, the counts and
               -- typesInPeriod file a row under. A REVERSAL row files under the type of the
               -- voucher it reverses, so a cancelled pair shows or hides together.
               CASE WHEN hk.status <> 'CANCELLED' AND hk.orig_id IS NOT NULL
                    THEN COALESCE(hk.orig_type_id, hk.vtype_id)
                    ELSE hk.vtype_id END AS ftype_id
          FROM hk
          -- pv holds one row per voucher, so these joins never multiply a row.
          -- (2026-12-15: they replace two correlated EXISTS whose per-row cost
          -- estimate pushed the plan over jit_optimize_above_cost — 2 s of JIT.
          -- hk is MATERIALIZED so its LATERAL stays out of these joins: inlined,
          -- the planner rescanned pv once per row — 1 694² rows, 200 ms.)
          LEFT JOIN pv pm ON pm.vid = hk.mirror_id AND pm.vyr = hk.mirror_yr
          LEFT JOIN pv po ON po.vid = hk.orig_id AND po.vyr = hk.orig_yr)`;
  }

  /**
   * §6 — the voucher rows with their running balance. The window runs over the
   * WHOLE filtered range before LIMIT, so `running` is exact on any page; a
   * hidden pair (includeCancelled=false, both halves inside) is out of the
   * window's inputs too.
   *
   * 2026-12-15 LS-06 / decision 7: `w0` takes the running balance over every
   * row; only then does `w` drop the types not picked, so a shown row keeps
   * the ledger's TRUE balance. `all_rows` (before the type filter),
   * `total_rows` and the shown sums ride on every row.
   */
  private async coreRows(
    scope: Scope,
    from: string,
    to: string,
    includeCancelled: boolean,
    typeIds: number[] | null,
    paging: { limit: number; offset: number },
  ): Promise<CoreRow[]> {
    return this.prisma.$queryRaw<CoreRow[]>`
      WITH ${this.kindCtes(scope, from, to)},
      op AS (${this.openingSql(scope)}),
      before AS (SELECT COALESCE(SUM(av_signed_amount), 0) AS amt
                   FROM legs WHERE av_voucher_date < ${from}::date),
      f AS (SELECT * FROM k WHERE ${includeCancelled}::boolean OR NOT (k.kind <> 'NORMAL' AND k.pair_inside)),
      w0 AS (
        SELECT f.*,
               (SELECT amt FROM op) + (SELECT amt FROM before)
               + SUM(f.net) OVER (ORDER BY f.vdate, f.slno NULLS LAST, f.vid
                                  ROWS UNBOUNDED PRECEDING) AS running,
               COUNT(*) OVER () AS all_rows
          FROM f),
      w AS (
        SELECT w0.*,
               COUNT(*) OVER () AS total_rows,
               SUM(w0.dr) OVER () AS shown_dr,
               SUM(w0.cr) OVER () AS shown_cr
          FROM w0
         WHERE ${typeMatch('w0.ftype_id', typeIds)}
         ORDER BY w0.vdate, w0.slno NULLS LAST, w0.vid
         LIMIT ${paging.limit} OFFSET ${paging.offset})
      SELECT w.vid, w.vyr, w.vdate, w.dr, w.cr, w.net, w.status, w.kind, w.pair_inside,
             w.running, w.total_rows, w.all_rows, w.shown_dr, w.shown_cr, w.ftype_id,
             w.orig_id, w.orig_yr, oh.avh_branch_id AS orig_branch_id,
             oh.avh_voucher_type_id AS orig_vtype_id, oh.avh_src_module AS orig_src_module,
             oh.avh_src_doc_type AS orig_src_doc_type, oh.avh_src_doc_id AS orig_src_doc_id,
             h.avh_branch_id AS branch_id, b.br_name AS branch_name,
             h.avh_voucher_type_id AS vtype_id, t.vchr_type_name AS vtype_name,
             t.vchr_type_short AS vtype_short, h.avh_voucher_refno AS refno,
             h.avh_remarks AS remarks, h.avh_usr_refno AS usr_refno,
             h.avh_created_by AS created_by, u.usr_login_name AS created_by_name,
             h.avh_src_module AS src_module, h.avh_src_doc_type AS src_doc_type,
             h.avh_src_doc_id AS src_doc_id
        FROM w
        JOIN accounts.acc_voucher_header h
          ON h.avh_voucher_id = w.vid AND h.avh_acc_year = w.vyr
        LEFT JOIN accounts.acc_voucher_types t ON t.vchr_type_id = h.avh_voucher_type_id
        LEFT JOIN public.branch_master b ON b.br_id = h.avh_branch_id
        ${createdByJoinSql('h.avh_created_by', 'u')}
        LEFT JOIN accounts.acc_voucher_header oh
          ON w.kind = 'REVERSAL' AND oh.avh_voucher_id = w.orig_id AND oh.avh_acc_year = w.orig_yr
       ORDER BY w.vdate, w.slno NULLS LAST, w.vid`;
  }

  /**
   * The counts and shown sums for a page with no row (past the end, an empty
   * range, or every row of other types): the window values come back on rows.
   */
  private async countRows(
    scope: Scope,
    from: string,
    to: string,
    includeCancelled: boolean,
    typeIds: number[] | null,
  ): Promise<RowCounts> {
    const [row] = await this.prisma.$queryRaw<
      { n: bigint; all_rows: bigint; dr: Prisma.Decimal; cr: Prisma.Decimal }[]
    >`
      WITH ${this.kindCtes(scope, from, to)}
      SELECT COUNT(*) FILTER (WHERE ${typeMatch('k.ftype_id', typeIds)}) AS n,
             COUNT(*) AS all_rows,
             COALESCE(SUM(k.dr) FILTER (WHERE ${typeMatch('k.ftype_id', typeIds)}), 0) AS dr,
             COALESCE(SUM(k.cr) FILTER (WHERE ${typeMatch('k.ftype_id', typeIds)}), 0) AS cr
        FROM k
       WHERE ${includeCancelled}::boolean OR NOT (k.kind <> 'NORMAL' AND k.pair_inside)`;
    return {
      shown: Number(row?.n ?? 0),
      all: Number(row?.all_rows ?? 0),
      dr: new Prisma.Decimal(row?.dr ?? 0),
      cr: new Prisma.Decimal(row?.cr ?? 0),
    };
  }

  private forwards(
    core: CoreRow[],
    totals: { openingAtFrom: Prisma.Decimal; closing: Prisma.Decimal },
    pastFirstPage: boolean,
  ): { broughtForward: SidedAmount; carriedForward: SidedAmount } {
    if (core.length === 0) {
      // Past the last page everything is behind; on page 1 of an empty range
      // nothing moved.
      const at = pastFirstPage ? totals.closing : totals.openingAtFrom;
      return { broughtForward: sided(at), carriedForward: sided(at) };
    }
    const first = core[0];
    return {
      broughtForward: sided(new Prisma.Decimal(first.running).minus(first.net)),
      carriedForward: sided(core[core.length - 1].running),
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  §8 — particulars, bill refs, the legs
  // ═════════════════════════════════════════════════════════════════════════

  private async decorate(
    scope: Scope,
    core: CoreRow[],
    opts: { withBillRefs: boolean; withLegs: boolean },
  ): Promise<VoucherRow[]> {
    if (core.length === 0) {
      return [];
    }
    const keys = core.map((r) => ({ vid: r.vid, vyr: r.vyr }));
    const [legs, refs, roots] = await Promise.all([
      this.legsOf(keys),
      opts.withBillRefs
        ? this.billRefsOf(scope, keys)
        : Promise.resolve(new Map<string, string[]>()),
      this.typeRoots(core.map((r) => openTypeOf(r))),
    ]);
    const legsByVoucher = new Map<string, LegRow[]>();
    for (const leg of legs) {
      const k = key(leg.vid, leg.vyr);
      legsByVoucher.set(k, [...(legsByVoucher.get(k) ?? []), leg]);
    }
    return core.map((r) => {
      const vLegs = legsByVoucher.get(key(r.vid, r.vyr)) ?? [];
      const particulars = particularsOf(vLegs, scope.ledgerId);
      return {
        voucherId: r.vid,
        accYear: r.vyr,
        branchId: r.branch_id,
        branchName: r.branch_name,
        date: isoDate(r.vdate),
        voucherTypeId: r.vtype_id,
        voucherTypeName: r.vtype_name,
        voucherTypeShort: r.vtype_short,
        voucherNo: r.refno,
        status: r.status,
        rowKind: r.kind,
        pairOutsideRange: r.kind !== 'NORMAL' && !r.pair_inside,
        particulars,
        asPerDetails: particulars === null,
        legCount: vLegs.length,
        narration: r.remarks?.trim() || r.usr_refno?.trim() || null,
        billRefs: refs.get(key(r.vid, r.vyr)) ?? [],
        debit: money(r.dr),
        credit: money(r.cr),
        balance: sided(r.running),
        createdBy: r.created_by_name ?? r.created_by,
        src: { module: r.src_module, docType: r.src_doc_type, docId: r.src_doc_id },
        ...(opts.withLegs ? { legs: vLegs.map((leg) => toLeg(leg, scope.ledgerId)) } : {}),
        ...mainLedgerOf(vLegs, scope.ledgerId),
        open: openTargetOf(r, roots),
        filterTypeId:
          r.ftype_id === null || r.ftype_id === undefined ? Number(r.vtype_id) : Number(r.ftype_id),
      };
    });
  }

  /**
   * LS-08 — each type's root in the vchr_parent_id chain (a child type such as
   * ZT-Retail → Bil), with the root's menu and register flag. One statement for
   * the page; the chain walk stops at 10 levels (a cycle cannot loop).
   */
  private async typeRoots(typeIds: number[]): Promise<Map<number, TypeRoot>> {
    const ids = [...new Set(typeIds.filter((id) => Number.isInteger(id)))];
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<
      { id: number; code: string | null; menu_id: number | null; in_register: boolean | null }[]
    >`
      WITH RECURSIVE chain AS (
        SELECT t.vchr_type_id AS id, t.vchr_type_id AS cur, t.vchr_parent_id AS parent, 0 AS depth
          FROM accounts.acc_voucher_types t
         WHERE t.vchr_type_id = ANY(${ids}::int[])
        UNION ALL
        SELECT c.id, p.vchr_type_id, p.vchr_parent_id, c.depth + 1
          FROM chain c JOIN accounts.acc_voucher_types p ON p.vchr_type_id = c.parent
         WHERE c.depth < 10)
      SELECT DISTINCT ON (c.id) c.id, t.vchr_type_code AS code, t.vchr_menu_id AS menu_id,
             t.vchr_in_register AS in_register
        FROM chain c JOIN accounts.acc_voucher_types t ON t.vchr_type_id = c.cur
       ORDER BY c.id, c.depth DESC`;
    return new Map(
      rows.map((r) => [
        Number(r.id),
        { code: r.code, menuId: r.menu_id ?? null, inRegister: r.in_register === true },
      ]),
    );
  }

  /** Every live leg of the given vouchers, in av_row_no order, with ledger names. */
  private async legsOf(keys: readonly { vid: string; vyr: string }[]): Promise<LegRow[]> {
    if (keys.length === 0) {
      return [];
    }
    return this.prisma.$queryRaw<LegRow[]>`
      SELECT v.av_voucher_id AS vid, v.av_acc_year AS vyr, v.av_row_no AS row_no,
             v.av_dr_cr AS dr_cr, v.av_ledger_id AS ledger_id, l.led_name AS ledger_name,
             v.av_amount AS amount, v.av_role AS role, v.av_remarks AS remarks,
             v.av_opp_ledger_id AS opp_ledger_id, ol.led_name AS opp_ledger_name
        FROM accounts.acc_vouchers v
        LEFT JOIN accounts.acc_ledger_master l ON l.led_id = v.av_ledger_id
        LEFT JOIN accounts.acc_ledger_master ol ON ol.led_id = v.av_opp_ledger_id
       WHERE (v.av_voucher_id, v.av_acc_year) IN (${Prisma.join(
         keys.map((k) => Prisma.sql`(${k.vid}::uuid, ${k.vyr}::char(9))`),
       )})
         AND v.av_is_deleted = false
       ORDER BY v.av_voucher_id, v.av_row_no`;
  }

  /**
   * §8 — the bills each voucher SETTLES for this party (its adjustment rows, a
   * retracted allocation netting out) and the bill it RAISES (with its due
   * date). Keyed by voucher.
   */
  private async billRefsOf(
    scope: Scope,
    keys: readonly { vid: string; vyr: string }[],
  ): Promise<Map<string, string[]>> {
    const inList = Prisma.join(keys.map((k) => Prisma.sql`(${k.vid}::uuid, ${k.vyr}::char(9))`));
    const rows = await this.prisma.$queryRaw<
      { vid: string; vyr: string; ref: string | null; due: Date | null; raised: boolean }[]
    >`
      SELECT a.abj_voucher_id AS vid, a.abj_voucher_acc_year AS vyr,
             COALESCE(b.abl_voucher_refno, b.abl_doc_refno) AS ref, NULL::date AS due,
             false AS raised
        FROM accounts.acc_bill_adjustment a
        JOIN accounts.acc_bill_balance b
          ON b.abl_id = a.abj_bill_id AND b.abl_acc_year = a.abj_bill_acc_year
       WHERE (a.abj_voucher_id, a.abj_voucher_acc_year) IN (${inList})
         AND a.abj_party_id = ${scope.ledgerId}::uuid
         AND a.abj_is_deleted = false
       GROUP BY a.abj_voucher_id, a.abj_voucher_acc_year, a.abj_bill_id, a.abj_bill_acc_year,
                b.abl_voucher_refno, b.abl_doc_refno
      HAVING SUM(a.abj_amount) <> 0
      UNION ALL
      SELECT b.abl_voucher_id, b.abl_acc_year, COALESCE(b.abl_voucher_refno, b.abl_doc_refno),
             b.abl_due_date, true
        FROM accounts.acc_bill_balance b
       WHERE (b.abl_voucher_id, b.abl_acc_year) IN (${inList})
         AND b.abl_party_id = ${scope.ledgerId}::uuid
         AND b.abl_is_deleted = false`;
    const out = new Map<string, string[]>();
    for (const r of rows) {
      if (!r.ref) {
        continue;
      }
      const text = r.raised && r.due ? `${r.ref} due ${ddmm(r.due)}` : r.ref;
      const k = key(r.vid, r.vyr);
      const list = out.get(k) ?? [];
      if (!list.includes(text)) {
        list.push(text);
      }
      out.set(k, list);
    }
    return out;
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  The LEDGER DETAIL panel
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * The LEDGER DETAIL facts, plus the customer / supplier roles the PENDING
   * BILLS side is decided by. 2026-12-15 LS-03: code, area, group parent and
   * the WhatsApp facts; the language falls back to the company's
   * whatsapp.default_language (Price List's rule, decision 12).
   */
  private async ledgerCard(
    scope: Scope,
  ): Promise<{ facts: LedgerFacts; isCustomer: boolean; isSupplier: boolean }> {
    const [r] = await this.prisma.$queryRaw<
      {
        led_id: string;
        led_name: string;
        acc_group_name: string | null;
        acc_group_nature: string | null;
        led_is_bill_by_bill: boolean | null;
        led_gstin_no: string | null;
        led_phone1: string | null;
        led_whatsapp_no: string | null;
        led_is_deleted: boolean;
        cus_credit_days: number | null;
        cus_credit_amt_limit: Prisma.Decimal | null;
        sup_credit_days: number | null;
        is_customer?: boolean | null;
        is_supplier?: boolean | null;
        cus_code?: string | null;
        arm_name?: string | null;
        parent_name?: string | null;
        led_wa_lang?: string | null;
        wa_off?: boolean | null;
        default_lang?: string | null;
      }[]
    >`
      SELECT l.led_id, l.led_name, g.acc_group_name, g.acc_group_nature, l.led_is_bill_by_bill,
             l.led_gstin_no, l.led_phone1, l.led_whatsapp_no, l.led_is_deleted,
             c.cus_credit_days, c.cus_credit_amt_limit, s.sup_credit_days,
             (c.cus_id IS NOT NULL) AS is_customer, (s.sup_id IS NOT NULL) AS is_supplier,
             c.cus_code, am.arm_name, pg.acc_group_name AS parent_name,
             NULLIF(btrim(l.led_wa_lang), '') AS led_wa_lang,
             (l.led_wa_all_off_on IS NOT NULL) AS wa_off,
             (SELECT NULLIF(btrim(e.out_effective_value), '')
                FROM public.fn_app_settings_effective(${scope.companyId}::uuid, NULL::uuid, NULL::uuid, NULL::uuid) e
               WHERE e.out_asd_key = 'whatsapp.default_language') AS default_lang
        FROM accounts.acc_ledger_master l
        LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
        LEFT JOIN accounts.acc_group_master pg ON pg.acc_group_id = g.acc_group_parent_id
        LEFT JOIN sales.customers c ON c.cus_id = l.led_id
        LEFT JOIN sales.area_master am ON am.arm_id = c.cus_area_id
        LEFT JOIN purchase.suppliers s ON s.sup_id = l.led_id
       WHERE l.led_id = ${scope.ledgerId}::uuid`;
    const isCustomer =
      r.is_customer === true || r.cus_credit_days !== null || r.cus_credit_amt_limit !== null;
    const whatsappNo = trimmed(r.led_whatsapp_no) ?? trimmed(r.led_phone1);
    const lang = (r.led_wa_lang ?? r.default_lang ?? 'en').trim().toLowerCase();
    return {
      isCustomer,
      isSupplier: r.is_supplier === true || r.sup_credit_days !== null,
      facts: {
        ledgerId: r.led_id,
        name: r.led_name,
        isDeleted: r.led_is_deleted === true,
        groupName: r.acc_group_name,
        nature: r.acc_group_nature,
        isBillByBill: r.led_is_bill_by_bill === true,
        gstin: r.led_gstin_no?.trim() || null,
        mobile: r.led_phone1?.trim() || r.led_whatsapp_no?.trim() || null,
        creditDays: r.cus_credit_days ?? r.sup_credit_days ?? null,
        // L6 — the plan found no credit-limit column; sales.customers has
        // cus_credit_amt_limit, so a customer ledger shows it. Anything else: null.
        creditLimit:
          isCustomer && r.cus_credit_amt_limit !== null ? money(r.cus_credit_amt_limit) : null,
        code: trimmed(r.cus_code),
        area: trimmed(r.arm_name),
        groupParentName: trimmed(r.parent_name),
        whatsappNo,
        waLang: lang === 'ta' ? 'ta' : 'en',
        waOff:
          r.wa_off === true ||
          (await isStopped(this.prisma, scope.companyId, normalisedOrNull(whatsappNo), null)),
      },
    };
  }

  /**
   * LS-04 — RECEIVABLE for a customer, PAYABLE for a supplier; a party that is
   * both takes the closing's side. Neither: the group's nature (Assets /
   * Expenses are debit-natured → RECEIVABLE), else the closing's side.
   */
  private billsSide(
    card: { facts: LedgerFacts; isCustomer: boolean; isSupplier: boolean },
    closing: Prisma.Decimal,
  ): OutstandingSideName {
    const byClosing: OutstandingSideName = closing.isNegative() ? 'PAYABLE' : 'RECEIVABLE';
    if (card.isCustomer && !card.isSupplier) {
      return 'RECEIVABLE';
    }
    if (card.isSupplier && !card.isCustomer) {
      return 'PAYABLE';
    }
    if (card.isCustomer && card.isSupplier) {
      return byClosing;
    }
    const nature = (card.facts.nature ?? '').trim().toLowerCase();
    if (nature === 'assets' || nature === 'expenses') {
      return 'RECEIVABLE';
    }
    if (nature === 'liabilities' || nature === 'income') {
      return 'PAYABLE';
    }
    return byClosing;
  }

  /**
   * LS-04 — the PENDING BILLS tile as on the To date: Party Outstanding's
   * billsWith (the same CTEs its /parties and /bills read), one party, no
   * group, on-account bills in, PDC not deducted, aged by due date with its
   * default edges, the statement's branch scope.
   */
  private async pendingBills(
    scope: Scope,
    asOn: string,
    side: OutstandingSideName,
    closing: Prisma.Decimal,
  ): Promise<PendingBillsTile> {
    const receivable = side === 'RECEIVABLE';
    const owedSide = receivable ? 'DR' : 'CR';
    const s: SqlScope = {
      companyId: scope.companyId,
      asOn,
      today: istToday(),
      fyName: scope.accYear,
      branchId: scope.branchId,
      side,
      owedSide,
      traType: receivable ? 'R' : 'P',
      group: null,
      areaId: null,
      salesmanId: null,
      collectionDay: null,
      partyId: scope.ledgerId,
      ageBy: 'DUE_DATE',
      edges: parseBuckets(undefined) ?? [],
      includeOnAccount: true,
      onlyOverdue: false,
      minDueDays: null,
      maxDueDays: null,
      deductPdc: false,
      hideZero: false,
    };
    const [row] = await this.prisma.$queryRaw<
      {
        n: bigint;
        amt: Prisma.Decimal;
        od_n: bigint;
        od_amt: Prisma.Decimal;
        oldest: number | null;
      }[]
    >`
      ${billsWith(s, true)}
      SELECT COUNT(*) FILTER (WHERE o.is_owed) AS n,
             COALESCE(SUM(o.pending) FILTER (WHERE o.is_owed), 0) AS amt,
             COUNT(*) FILTER (WHERE o.is_owed AND o.overdue_days > 0) AS od_n,
             COALESCE(SUM(o.pending) FILTER (WHERE o.is_owed AND o.overdue_days > 0), 0) AS od_amt,
             MAX(o.overdue_days) FILTER (WHERE o.is_owed) AS oldest
        FROM o`;
    const pending = new Prisma.Decimal(row?.amt ?? 0);
    const oldest = row?.oldest === null || row?.oldest === undefined ? 0 : Number(row.oldest);
    const owedClosing = receivable ? closing : closing.negated();
    return {
      asOn,
      side,
      pendingCount: Number(row?.n ?? 0),
      pendingAmount: money(pending),
      overdueCount: Number(row?.od_n ?? 0),
      overdueAmount: money(row?.od_amt ?? 0),
      oldestOverdueDays: oldest > 0 ? oldest : null,
      differenceFromClosing: money(owedClosing.minus(pending)),
    };
  }
}

// ── helpers ────────────────────────────────────────────────────────────────

/** A trimmed text, or null when absent / blank. */
function trimmed(value: string | null | undefined): string | null {
  const t = value?.trim();
  return t ? t : null;
}

/** `true`, or `<column> = ANY(ids)` — no array is bound when every type counts. */
function typeMatch(column: string, typeIds: number[] | null): Prisma.Sql {
  return typeIds === null
    ? Prisma.sql`true`
    : Prisma.sql`${Prisma.raw(column)} = ANY(${typeIds}::int[])`;
}

function countsOf(row: CoreRow): RowCounts {
  return {
    shown: Number(row.total_rows),
    all: Number(row.all_rows ?? row.total_rows),
    dr: new Prisma.Decimal(row.shown_dr ?? 0),
    cr: new Prisma.Decimal(row.shown_cr ?? 0),
  };
}

function shownTotalsOf(counts: RowCounts): ShownTotals {
  return { debit: money(counts.dr), credit: money(counts.cr) };
}

/**
 * closing ÷ creditLimit × 100, half up, no decimals. Null unless the limit is
 * above 0 and the closing is not a credit (a customer owes on the debit side).
 */
function pctOfLimit(closing: Prisma.Decimal, creditLimit: string | null): string | null {
  if (creditLimit === null) {
    return null;
  }
  const limit = new Prisma.Decimal(creditLimit);
  if (!limit.greaterThan(0) || closing.isNegative()) {
    return null;
  }
  return closing
    .times(100)
    .dividedBy(limit)
    .toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP)
    .toFixed(0);
}

/** The voucher type Enter opens: the reversed voucher's for a REVERSAL row. */
function openTypeOf(r: CoreRow): number {
  return r.kind === 'REVERSAL' && r.orig_id && r.orig_vtype_id !== null && r.orig_vtype_id !== undefined
    ? Number(r.orig_vtype_id)
    : Number(r.vtype_id);
}

/** LS-08 — the row's own voucher, or for a REVERSAL row the voucher it reverses. */
function openTargetOf(r: CoreRow, roots: Map<number, TypeRoot>): OpenTarget {
  const reversed = r.kind === 'REVERSAL' && !!r.orig_id && !!r.orig_yr;
  const root = roots.get(openTypeOf(r));
  return {
    voucherId: reversed ? r.orig_id! : r.vid,
    accYear: reversed ? r.orig_yr! : r.vyr,
    branchId: reversed ? (r.orig_branch_id ?? null) : r.branch_id,
    baseTypeCode: root?.code ?? null,
    baseMenuId: root?.menuId ?? null,
    baseInRegister: root?.inRegister ?? false,
    src: reversed
      ? {
          module: r.orig_src_module ?? null,
          docType: r.orig_src_doc_type ?? null,
          docId: r.orig_src_doc_id ?? null,
        }
      : { module: r.src_module, docType: r.src_doc_type, docId: r.src_doc_id },
  };
}

/**
 * LS-07 — "Sales Account +2": the other ledger with the largest total on the
 * side opposite this ledger's net in the voucher (ties: the lowest
 * av_row_no). A net of zero looks at both sides. moreLedgers = the other
 * ledgers − 1, never below 0.
 */
function mainLedgerOf(
  legs: LegRow[],
  ledgerId: string,
): { mainLedger: { ledgerId: string; name: string | null } | null; moreLedgers: number } {
  let net = ZERO;
  for (const leg of legs) {
    if (leg.ledger_id === ledgerId) {
      net = leg.dr_cr.trim() === 'CR' ? net.minus(leg.amount) : net.plus(leg.amount);
    }
  }
  const opposite = net.isZero() ? null : net.isNegative() ? 'DR' : 'CR';
  const others = new Map<
    string,
    { name: string | null; total: Prisma.Decimal; firstRow: number; onOpposite: boolean }
  >();
  for (const leg of legs) {
    if (leg.ledger_id === ledgerId) {
      continue;
    }
    const side = leg.dr_cr.trim() === 'CR' ? 'CR' : 'DR';
    const on = opposite === null || side === opposite;
    const seen = others.get(leg.ledger_id) ?? {
      name: leg.ledger_name,
      total: ZERO,
      firstRow: leg.row_no,
      onOpposite: false,
    };
    others.set(leg.ledger_id, {
      name: seen.name,
      total: on ? seen.total.plus(leg.amount) : seen.total,
      firstRow: Math.min(seen.firstRow, leg.row_no),
      onOpposite: seen.onOpposite || on,
    });
  }
  if (others.size === 0) {
    return { mainLedger: null, moreLedgers: 0 };
  }
  const pool = [...others.entries()].filter(([, o]) => o.onOpposite);
  const candidates = pool.length > 0 ? pool : [...others.entries()];
  candidates.sort(([, a], [, b]) => {
    const byTotal = b.total.comparedTo(a.total);
    return byTotal !== 0 ? byTotal : a.firstRow - b.firstRow;
  });
  const [id, main] = candidates[0];
  return { mainLedger: { ledgerId: id, name: main.name }, moreLedgers: Math.max(others.size - 1, 0) };
}

/** LS-09 — the bill a voucher raises for this ledger, with what settled it. */
function raisedBill(row: RaisedBillRow, settledBy: SettledByRow[]): RaisedBill {
  const pending = new Prisma.Decimal(row.pending ?? 0);
  const entries = settledBy.map((s) => ({
    date: isoDate(s.adj_date),
    voucherNo: s.voucher_no,
    typeShort: s.type_short,
    amount: money(s.amt),
  }));
  const lastDate = entries.reduce<string | null>(
    (last, e) => (last === null || e.date > last ? e.date : last),
    null,
  );
  return {
    billNo: row.bill_no,
    billAmount: money(row.bill_amount),
    pending: money(pending),
    dueDate: row.due_date ? isoDate(row.due_date) : null,
    settledOn: pending.isZero()
      ? (lastDate ?? (row.settled_on ? isoDate(row.settled_on) : null))
      : null,
    settledBy: entries,
  };
}

function refuse(code: string, field: string, message: string): never {
  throwAccountsBadRequest('Ledger statement request refused', [
    { field, message, code } as { field: string; message: string; code: string },
  ]);
}

function ddmm(value: Date): string {
  const iso = isoDate(value);
  return `${iso.slice(8, 10)}-${iso.slice(5, 7)}`;
}

function key(vid: string, vyr: string): string {
  return `${vid}|${vyr.trim()}`;
}

/** 'YYYY-MM' for every month from the one containing `from` to the one containing `to`. */
function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const endY = Number(to.slice(0, 4));
  const endM = Number(to.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

/**
 * §8 — the other side of this ledger in the voucher:
 *   1. this ledger's legs all name the same av_opp_ledger_id → that ledger
 *   2. else exactly one distinct ledger on the OPPOSITE side → that ledger
 *   3. else null — "(as per details)"
 */
function particularsOf(legs: LegRow[], ledgerId: string): string | null {
  const mine = legs.filter((leg) => leg.ledger_id === ledgerId);
  const opp = new Set(mine.map((leg) => leg.opp_ledger_id));
  if (mine.length > 0 && opp.size === 1 && !opp.has(null)) {
    return mine[0].opp_ledger_name;
  }
  const sides = new Set(mine.map((leg) => leg.dr_cr.trim()));
  if (sides.size !== 1) {
    return null;
  }
  const mySide = [...sides][0];
  const others = new Map(
    legs
      .filter((leg) => leg.ledger_id !== ledgerId && leg.dr_cr.trim() !== mySide)
      .map((leg) => [leg.ledger_id, leg.ledger_name]),
  );
  return others.size === 1 ? ([...others.values()][0] ?? null) : null;
}

function toLeg(leg: LegRow, ledgerId: string): VoucherLeg {
  return {
    rowNo: leg.row_no,
    side: leg.dr_cr.trim() === 'CR' ? 'CR' : 'DR',
    ledgerId: leg.ledger_id,
    ledgerName: leg.ledger_name,
    amount: money(leg.amount),
    role: leg.role,
    isThisLedger: leg.ledger_id === ledgerId,
    remarks: leg.remarks,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(v: string | null | undefined): v is string {
  return !!v && UUID.test(v);
}
