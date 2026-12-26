import { Prisma } from '@prisma/client';
import { SALES_SETTING_KEYS } from '../../sales/posting/sales.settings';
import { accYearsBetween } from '../../sales/coupon/coupon-use.reader';
import type {
  BillFigures,
  BranchName,
  CouponName,
  ExtraCost,
  NumberCount,
  UseGroup,
} from './types/coupon-report.types';

export type ReportClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

export type CompanyBranch = BranchName & { live: boolean };

export interface ReportFilter {
  companyId: string;
  /** YYYY-MM-DD, both included. */
  from: string;
  to: string;
  season: string | null;
  /** One row of the report; null = all. */
  rowKey: string | null;
}

/** Meta gives up on a message after 30 days, so one delivered in the period was written at most that long before. */
const MESSAGE_LIFE_DAYS = 31;

/** Quick, birthday and wedding coupons sit in many hidden batches; each kind is one row. */
const ROW_KEY = Prisma.sql`
  CASE WHEN b.lcb_give_by IN ('QUICK', 'BIRTHDAY', 'WEDDING') THEN b.lcb_give_by ELSE b.lcb_id::text END`;

/** The coupons asked for. A gift voucher (value type AMOUNT / PERCENT) is not a coupon. */
function couponsWhere(f: ReportFilter): Prisma.Sql {
  const season = f.season ? Prisma.sql`AND b.lcb_season = ${f.season}` : Prisma.empty;
  const row = f.rowKey ? Prisma.sql`AND ${ROW_KEY} = ${f.rowKey}` : Prisma.empty;
  return Prisma.sql`b.lcb_comp_id = ${f.companyId}::uuid AND b.lcb_value_type = 'SCHEME'
    AND NOT b.lcb_is_deleted ${season} ${row}`;
}

/** An instant inside the period, on the Indian calendar. */
function inPeriod(column: Prisma.Sql, f: ReportFilter): Prisma.Sql {
  return Prisma.sql`(${column} >= (${f.from}::date)::timestamp AT TIME ZONE 'Asia/Kolkata'
    AND ${column} < (${f.to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`;
}

/** bpchar[], not text[]: with text the partitions are not pruned. */
function years(from: string, to: string): Prisma.Sql {
  return Prisma.sql`ANY(${accYearsBetween(from, to)}::bpchar[])`;
}

/** Row `t` still counts: no other row takes it back. A bill may be cancelled in a later accounting year. */
const STANDING = Prisma.sql`
  t.lct_txn_type = 'DISCOUNT' AND t.lct_amount > 0 AND NOT t.lct_is_deleted
  AND NOT EXISTS (
    SELECT 1 FROM sales.loyalty_coupon_txn r
     WHERE r.lct_reversal_of_id = t.lct_id AND r.lct_reversal_of_acc_year = t.lct_acc_year
       AND r.lct_acc_year >= t.lct_acc_year AND NOT r.lct_is_deleted)`;

/**
 * What a bill line cost when it was sold without stock (sbi_cogs_amt 0: sold before any purchase, so the stock had no
 * cost): the cost price without GST that the bill line itself keeps, times the quantity. A service has no cost.
 */
const NO_STOCK_COST = Prisma.sql`(i.sbi_cogs_amt = 0 AND NOT i.sbi_is_service)`;
const costPrice = (line: string): Prisma.Sql => {
  const l = Prisma.raw(line);
  return Prisma.sql`COALESCE(NULLIF(${l}.sbi_cost_pre_tax, 0), ${l}.sbi_cost_price / (1 + COALESCE(${l}.sbi_tax_perc, 0) / 100), 0)`;
};

/**
 * CTE `shares`: one row per use, with its part of the bill it was used on.
 *
 * A bill with two coupons is divided by the amount of each (lct_amount; for a free item its selling value). A part is
 * the difference of two running totals, so the parts add up to the bill to the paisa. For that, `bill_uses` holds every
 * coupon of the bill; `asked` marks those of the filter.
 *
 * Posted returns are taken off the bill whatever their own date, so their years are open upwards. The bill and its
 * lines are read one bill at a time (LATERAL, LIMIT 1): only that bill's accounting year is opened, never the others.
 */
function sharesCte(f: ReportFilter): Prisma.Sql {
  const inDates = Prisma.sql`t.lct_txn_date BETWEEN ${f.from}::date AND ${f.to}::date`;
  return Prisma.sql`
  uses AS MATERIALIZED (
    SELECT DISTINCT t.lct_src_doc_id AS bill_id, t.lct_src_acc_year AS yr
      FROM sales.loyalty_coupon_txn t
      JOIN sales.loyalty_coupon_batch b ON b.lcb_id = t.lct_lcb_id
     WHERE t.lct_comp_id = ${f.companyId}::uuid
       AND t.lct_acc_year = ${years(f.from, f.to)}
       AND ${inDates}
       AND t.lct_src_doc_type = 'SALE_BILL'
       AND ${STANDING}
       AND ${couponsWhere(f)}
  ),
  bill_uses AS MATERIALIZED (
    SELECT x.*, t.lct_id, t.lct_lcp_id, ${ROW_KEY} AS row_key, p.prm_id AS scheme_id, t.lct_amount AS amt,
           CASE WHEN p.prm_benefit = 'FREE_ITEM' THEN 0 ELSE t.lct_amount END AS discount,
           (${inDates} AND ${couponsWhere(f)}) AS asked,
           array_agg(p.prm_id) OVER bill AS bill_schemes,
           sum(t.lct_amount) OVER bill AS tot,
           sum(t.lct_amount) OVER (bill ORDER BY t.lct_id) AS cum,
           sum(t.lct_amount) OVER coupon AS own_tot,
           sum(t.lct_amount) OVER (coupon ORDER BY t.lct_id) AS own_cum
      FROM uses u
     CROSS JOIN LATERAL (
            SELECT sb.sb_id AS bill_id, sb.sb_acc_year AS yr, sb.sb_branch_id AS branch_id, sb.sb_bill_date AS bill_date,
                   sb.sb_bill_datetime AS bill_time, sb.sb_bill_refno AS bill_no, sb.sb_cust_id AS cust_id,
                   sb.sb_cust_name AS cust_name
              FROM sales.sale_bill sb
             WHERE sb.sb_id = u.bill_id AND sb.sb_acc_year = u.yr AND sb.sb_company_id = ${f.companyId}::uuid
               AND sb.sb_status = 'POSTED' AND NOT sb.sb_is_deleted
             LIMIT 1) x
      JOIN sales.loyalty_coupon_txn t
        ON t.lct_src_doc_id = x.bill_id AND t.lct_src_acc_year = x.yr AND t.lct_acc_year >= x.yr
       AND t.lct_src_doc_type = 'SALE_BILL' AND ${STANDING}
      JOIN sales.loyalty_coupon_batch b ON b.lcb_id = t.lct_lcb_id
      JOIN sales.promotion_scheme p ON p.prm_coupon_batch_id = t.lct_lcb_id AND NOT p.prm_is_deleted
    WINDOW bill AS (PARTITION BY x.bill_id), coupon AS (PARTITION BY x.bill_id, t.lct_lcb_id)
  ),
  shares AS (
    SELECT a.*,
           round(m.sales * a.cum / a.tot, 2) - round(m.sales * (a.cum - a.amt) / a.tot, 2) AS sales,
           round(m.cost * a.cum / a.tot, 2) - round(m.cost * (a.cum - a.amt) / a.tot, 2) AS cost,
           round(m.gifts * a.own_cum / a.own_tot, 2)
             - round(m.gifts * (a.own_cum - a.amt) / a.own_tot, 2) AS gifts,
           m.price_cost, m.no_cost
      FROM bill_uses a
     CROSS JOIN LATERAL (
            SELECT COALESCE(sum(l.sales), 0) AS sales,
                   -- a free line of another offer is no gift of a coupon: it stays in the cost of goods
                   COALESCE(sum(l.cost) FILTER (WHERE l.gift_of IS NULL OR l.gift_of <> ALL (a.bill_schemes)), 0) AS cost,
                   COALESCE(sum(l.cost) FILTER (WHERE l.gift_of = a.scheme_id), 0) AS gifts,
                   bool_or(l.price_cost) AS price_cost, bool_or(l.no_cost) AS no_cost
              FROM (SELECT i.sbi_taxable_amt AS sales,
                           CASE WHEN ${NO_STOCK_COST} THEN round(i.sbi_net_qty * ${costPrice('i')}, 2) ELSE i.sbi_cogs_amt END AS cost,
                           CASE WHEN i.sbi_is_free THEN i.sbi_scheme_id END AS gift_of,
                           ${NO_STOCK_COST} AND ${costPrice('i')} > 0 AS price_cost,
                           ${NO_STOCK_COST} AND ${costPrice('i')} = 0 AS no_cost
                      FROM sales.sale_bill_item i
                     WHERE i.sbi_bill_id = a.bill_id AND i.sbi_acc_year = a.yr AND NOT i.sbi_is_deleted
                    UNION ALL
                    -- a return of such a line gives back the same cost price
                    SELECT -i.sri_taxable_amt,
                           -CASE WHEN i.sri_cogs_amt = 0 AND s.sbi_cogs_amt = 0 AND NOT s.sbi_is_service
                                 THEN round(i.sri_return_qty * ${costPrice('s')}, 2) ELSE i.sri_cogs_amt END,
                           CASE WHEN i.sri_is_free THEN i.sri_scheme_id END, false, false
                      FROM sales.sale_return r
                      JOIN sales.sale_return_item i
                        ON i.sri_return_id = r.sr_id AND i.sri_acc_year = r.sr_acc_year AND NOT i.sri_is_deleted
                      -- LEFT: a return line need not name its bill line
                      LEFT JOIN sales.sale_bill_item s ON s.sbi_id = i.sri_bill_item_id AND s.sbi_acc_year = a.yr
                     WHERE r.sr_bill_id = a.bill_id AND r.sr_bill_acc_year = a.yr AND r.sr_acc_year >= a.yr
                       AND r.sr_status = 'POSTED' AND r.sr_is_against_bill AND NOT r.sr_is_deleted) l) m
     WHERE a.asked
  )`;
}

export function useGroupsSql(f: ReportFilter): Prisma.Sql {
  return Prisma.sql`
    WITH ${sharesCte(f)}
    SELECT row_key AS "rowKey", branch_id AS "branchId", count(*)::int AS used,
           sum(sales) AS sales, sum(discount) AS discount, sum(cost) AS cost, sum(gifts) AS gifts
      FROM shares
     GROUP BY row_key, branch_id`;
}

/** The uses of each coupon at each branch, every branch: a branch's part of the printing cost needs them all. */
export function useGroups(db: ReportClient, f: ReportFilter): Promise<UseGroup[]> {
  return db.$queryRaw<UseGroup[]>(useGroupsSql(f));
}

export function billsSql(f: ReportFilter, walkIns: string[]): Prisma.Sql {
  return Prisma.sql`
    WITH ${sharesCte(f)}
    SELECT q.bill_id AS "billId", q.yr AS "accYear", to_char(q.bill_date, 'YYYY-MM-DD') AS date, q.bill_no AS "billNo",
           q.branch_id AS "branchId", q.cust_name AS customer, q.codes AS "couponNo", q.used,
           q.sales, q.discount, q.cost, q.gifts,
           CASE WHEN q.no_cost THEN 'NONE' WHEN q.price_cost THEN 'PRICE' END AS "costFrom",
           CASE WHEN q.cust_id IS NULL OR q.cust_id = ANY(${walkIns}::uuid[]) THEN 'NO_NAME'
                -- Every accounting year on purpose: a customer of last year is not new.
                WHEN EXISTS (
                  SELECT 1 FROM sales.sale_bill e
                   WHERE e.sb_cust_id = q.cust_id AND e.sb_company_id = ${f.companyId}::uuid
                     AND e.sb_status = 'POSTED' AND NOT e.sb_is_deleted AND e.sb_bill_date <= q.bill_date
                     AND (e.sb_bill_date, e.sb_bill_datetime, e.sb_id) < (q.bill_date, q.bill_time, q.bill_id))
                THEN 'BEFORE' ELSE 'FIRST' END AS "customerKind"
      FROM (
        SELECT s.bill_id, s.yr, s.bill_date, s.bill_time, s.bill_no, s.branch_id, s.cust_id, s.cust_name,
               string_agg(n.lcp_code, ', ' ORDER BY n.lcp_code) AS codes, count(*)::int AS used,
               sum(s.sales) AS sales, sum(s.discount) AS discount, sum(s.cost) AS cost, sum(s.gifts) AS gifts,
               bool_or(s.price_cost) AS price_cost, bool_or(s.no_cost) AS no_cost
          FROM shares s
          JOIN sales.loyalty_coupon n ON n.lcp_id = s.lct_lcp_id
         GROUP BY s.bill_id, s.yr, s.bill_date, s.bill_time, s.bill_no, s.branch_id, s.cust_id, s.cust_name
      ) q
     ORDER BY q.bill_date DESC, q.bill_time DESC, q.bill_id DESC`;
}

/** The bills of one coupon, newest first, every branch. */
export function billFigures(
  db: ReportClient,
  f: ReportFilter,
  walkIns: string[],
): Promise<BillFigures[]> {
  return db.$queryRaw<BillFigures[]>(billsSql(f, walkIns));
}

export function numberCountsSql(f: ReportFilter, branchIds: string[] | null): Prisma.Sql {
  const made = inPeriod(Prisma.sql`n.lcp_created_on`, f);
  const given = Prisma.sql`(n.lcp_given_on BETWEEN ${f.from}::date AND ${f.to}::date)`;
  const branch = branchIds
    ? Prisma.sql`AND n.lcp_branch_id = ANY(${branchIds}::uuid[])`
    : Prisma.empty;
  return Prisma.sql`
    SELECT ${ROW_KEY} AS "rowKey", (count(*) FILTER (WHERE ${made}))::int AS made,
           (count(*) FILTER (WHERE ${given}))::int AS given
      FROM sales.loyalty_coupon_batch b
      JOIN sales.loyalty_coupon n ON n.lcp_lcb_id = b.lcb_id AND NOT n.lcp_is_deleted
     WHERE ${couponsWhere(f)} AND (${made} OR ${given}) ${branch}
     GROUP BY 1`;
}

/** Numbers made and given in the period, a blocked one too. `branchIds` null = all, those of no branch as well. */
export function numberCounts(
  db: ReportClient,
  f: ReportFilter,
  branchIds: string[] | null,
): Promise<NumberCount[]> {
  return db.$queryRaw<NumberCount[]>(numberCountsSql(f, branchIds));
}

export function extraCostsSql(f: ReportFilter): Prisma.Sql {
  const charged = Prisma.sql`COALESCE(w.wml_delivered_on, w.wml_read_on, w.wml_sent_on, w.wml_created_on)`;
  return Prisma.sql`
    WITH printing AS (
      SELECT ${ROW_KEY} AS row_key, sum(b.lcb_printing_cost) AS amount
        FROM sales.loyalty_coupon_batch b
        JOIN (SELECT lcp_lcb_id, min(lcp_created_on) AS first_made
                FROM sales.loyalty_coupon
               WHERE lcp_comp_id = ${f.companyId}::uuid AND NOT lcp_is_deleted
               GROUP BY lcp_lcb_id) n ON n.lcp_lcb_id = b.lcb_id
       WHERE ${couponsWhere(f)} AND b.lcb_printing_cost > 0 AND ${inPeriod(Prisma.sql`n.first_made`, f)}
       GROUP BY 1
    ), messages AS (
      SELECT ${ROW_KEY} AS row_key,
             round(sum(COALESCE(w.wml_cost_rate, 0) * (1 + COALESCE(w.wml_cost_gst_pct, 0) / 100)), 2) AS amount
        FROM public.wa_message_log w
        JOIN sales.loyalty_coupon n ON n.lcp_id = w.wml_src_doc_id
        JOIN sales.loyalty_coupon_batch b ON b.lcb_id = n.lcp_lcb_id
       WHERE w.wml_company_id = ${f.companyId}::uuid
         AND w.wml_acc_year = ANY(${messageYears(f)}::bpchar[])
         AND w.wml_created_on >= (${f.from}::date - ${MESSAGE_LIFE_DAYS}::int)::timestamp AT TIME ZONE 'Asia/Kolkata'
         AND w.wml_created_on < (${f.to}::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
         AND w.wml_src_doc_type = 'COUPON' AND w.wml_status IN ('DELIVERED', 'READ') AND NOT w.wml_is_deleted
         AND ${inPeriod(charged, f)}
         AND ${couponsWhere(f)}
       GROUP BY 1
    )
    SELECT row_key AS "rowKey", sum(amount) AS amount
      FROM (SELECT * FROM printing UNION ALL SELECT * FROM messages) c
     GROUP BY 1`;
}

/**
 * Printing cost, once: in the period in which the coupon's first number was made. Messages: those delivered or read,
 * in the period in which they were delivered.
 */
export function extraCosts(db: ReportClient, f: ReportFilter): Promise<ExtraCost[]> {
  return db.$queryRaw<ExtraCost[]>(extraCostsSql(f));
}

function messageYears(f: ReportFilter): string[] {
  const first = new Date(`${f.from}T00:00:00Z`);
  first.setUTCDate(first.getUTCDate() - MESSAGE_LIFE_DAYS);
  return accYearsBetween(first.toISOString().slice(0, 10), f.to);
}

/** Name and season of coupons by id; the hidden ones have fixed names. */
export function couponNames(
  db: ReportClient,
  companyId: string,
  lcbIds: string[],
): Promise<CouponName[]> {
  return db.$queryRaw<CouponName[]>`
    SELECT b.lcb_id::text AS "rowKey", b.lcb_name AS name, b.lcb_season AS season
      FROM sales.loyalty_coupon_batch b
     WHERE b.lcb_comp_id = ${companyId}::uuid AND b.lcb_id = ANY(${lcbIds}::uuid[])
       AND b.lcb_value_type = 'SCHEME' AND b.lcb_give_by NOT IN ('QUICK', 'BIRTHDAY', 'WEDDING')
       AND NOT b.lcb_is_deleted`;
}

/** The newest season first, as GET /coupons/seasons. */
export async function seasonNames(db: ReportClient, companyId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ season: string }[]>`
    SELECT lcb_season AS season
      FROM sales.loyalty_coupon_batch
     WHERE lcb_comp_id = ${companyId}::uuid AND lcb_season IS NOT NULL AND lcb_value_type = 'SCHEME'
       AND NOT lcb_is_deleted
     GROUP BY lcb_season
     ORDER BY max(lcb_created_on) DESC
     LIMIT 50`;
  return rows.map((r) => r.season);
}

/** Deleted ones too (`live` false): their old bills still count and need a name. */
export function companyBranches(db: ReportClient, companyId: string): Promise<CompanyBranch[]> {
  return db.$queryRaw<CompanyBranch[]>`
    SELECT br_id AS "branchId", btrim(br_name) AS name, NOT br_is_deleted AS live
      FROM public.branch_master
     WHERE br_comp_id = ${companyId}::uuid
     ORDER BY btrim(br_name), br_id`;
}

export async function userBranch(db: ReportClient, userId: string): Promise<string | null> {
  const [row] = await db.$queryRaw<{ id: string | null }[]>`
    SELECT usr_branch_id AS id FROM public.user_master WHERE usr_id = ${userId}::uuid`;
  return row?.id ?? null;
}

/** The walk-in customers of the company: the setting can differ per branch and counter. */
export async function walkInCustomers(db: ReportClient, companyId: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT asd_default_value AS id FROM public.app_setting_def
     WHERE asd_key = ${SALES_SETTING_KEYS.DEFAULT_CUSTOMER_ID} AND NOT asd_is_deleted
    UNION
    SELECT v.asv_value
      FROM public.app_setting_value v
     WHERE v.asv_setting_key = ${SALES_SETTING_KEYS.DEFAULT_CUSTOMER_ID} AND NOT v.asv_is_deleted
       AND (v.asv_scope = 'GLOBAL'
            OR v.asv_company_id = ${companyId}::uuid
            OR v.asv_branch_id IN (SELECT br_id FROM public.branch_master WHERE br_comp_id = ${companyId}::uuid)
            OR v.asv_device_id IN (SELECT dev_id FROM fixed.device_master WHERE dev_company_id = ${companyId}::uuid))`;
  return rows.map((r) => (r.id ?? '').trim()).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
}
