import { Prisma } from '@prisma/client';
import { accYearsBetween } from '../coupon/coupon-use.reader';
import { COUPON_USE } from '../coupon/coupon-use.rule';
import { addDays } from '../posting/sales-doc.utils';
import type { Occasion } from './occasion-coupon.types';

export type OccasionClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** No second coupon for the same occasion within so many days, whatever happens to the customer's date (plan F17). */
const NOT_AGAIN_DAYS = 300;

/** The days around today in which a birthday or wedding day counts. */
export interface DayWindow {
  occasion: Occasion;
  /** Days ahead, and days gone by. */
  before: number;
  after: number;
}

/**
 * A customer whose day falls in the window. One no longer active comes too when he has a coupon: the same person may be
 * on the list under another record. A deleted one only when he used it: he can no longer use an open one.
 */
export interface DueCustomer {
  custId: string;
  name: string;
  mobile: string | null;
  agreed: boolean;
  /** Null when he has none, or one of another company. */
  branchId: string | null;
  occasion: Occasion;
  occasionOn: string;
  /** The full birth or marriage date. */
  firstDay: string;
  createdOn: Date;
  isActive: boolean;
  /** Belongs on the list of the branch asked for. */
  atBranch: boolean;
  /** The day of the coupon that stands in the way of a new one. */
  hadOn: string | null;
}

/** A coupon made for a day in the window, or one that can still be used. */
export interface DueCoupon {
  couponId: string;
  custId: string;
  name: string;
  mobile: string | null;
  agreed: boolean;
  occasion: Occasion;
  occasionOn: string;
  code: string;
  validUpto: string;
  /** lcp_status */
  state: string;
  usedOn: string | null;
  billNo: string | null;
}

export interface MonthCounts {
  sent: number;
  used: number;
  noDate: number;
}

const CUSTOMER = Prisma.sql`
  c.cus_id AS "custId", COALESCE(c.cus_name, '') AS name,
  COALESCE(NULLIF(btrim(c.cus_whatsapp_no), ''), NULLIF(btrim(c.cus_phone1), ''),
           NULLIF(btrim(c.cus_phone2), '')) AS mobile,
  c.cus_wa_offers AS agreed`;

const ACTIVE = Prisma.sql`(c.cus_is_active AND NOT c.cus_is_deleted)`;

/** The company's customers and the shared ones; the walk-in customer could never use a coupon. */
const customersOf = (companyId: string, walkIns: string[]): Prisma.Sql => Prisma.sql`
  (c.cus_company_id = ${companyId}::uuid OR c.cus_company_id IS NULL)
  AND c.cus_id <> ALL (${walkIns}::uuid[])`;

/**
 * The customers of one branch, and those of no branch. A shared customer may have a branch of another company: here that
 * is no branch, as in `branchId` of a customer. Null = all.
 */
const atBranch = (companyId: string, branchId: string | null): Prisma.Sql =>
  branchId
    ? Prisma.sql`(c.cus_branch_id = ANY (ARRAY(
          SELECT o.br_id FROM public.branch_master o
           WHERE o.br_comp_id = ${companyId}::uuid AND NOT o.br_is_deleted
             AND o.br_id <> ${branchId}::uuid))) IS NOT TRUE`
    : Prisma.sql`true`;

const windowRows = (windows: DayWindow[]): Prisma.Sql =>
  Prisma.join(
    windows.map((w) => Prisma.sql`(${w.occasion}::text, ${w.before}::int, ${w.after}::int)`),
  );

/**
 * Who has his day in the window, at every branch. The day is worked out for last year, this year and next year, so
 * 31 December needs no case of its own; adding whole years to 29 February gives 28 February in a normal year. The day of
 * birth is no birthday; the wedding day itself counts.
 */
export async function dueCustomers(
  db: OccasionClient,
  q: {
    companyId: string;
    today: string;
    windows: DayWindow[];
    walkIns: string[];
    branchId: string | null;
  },
): Promise<DueCustomer[]> {
  if (q.windows.length === 0) return [];
  return db.$queryRaw<DueCustomer[]>`
    SELECT ${CUSTOMER}, br.br_id AS "branchId", w.occasion,
           to_char(f.first_day, 'YYYY-MM-DD') AS "firstDay", c.cus_created_on AS "createdOn",
           ${ACTIVE} AS "isActive", ${atBranch(q.companyId, q.branchId)} AS "atBranch",
           to_char(d.day, 'YYYY-MM-DD') AS "occasionOn", to_char(had.on_day, 'YYYY-MM-DD') AS "hadOn"
      FROM sales.customers c
     CROSS JOIN (VALUES ${windowRows(q.windows)}) w(occasion, before, after)
     CROSS JOIN LATERAL (
            SELECT CASE w.occasion WHEN 'BIRTHDAY' THEN c.cus_birth_date ELSE c.cus_marriage_date END AS first_day) f
     CROSS JOIN LATERAL (
            SELECT (f.first_day + make_interval(years => y - extract(year FROM f.first_day)::int))::date AS day
              FROM generate_series(extract(year FROM ${q.today}::date)::int - 1,
                                   extract(year FROM ${q.today}::date)::int + 1) y) d
      -- LEFT: a customer may have no branch
      LEFT JOIN public.branch_master br
        ON br.br_id = c.cus_branch_id AND br.br_comp_id = ${q.companyId}::uuid AND NOT br.br_is_deleted
      -- LEFT: most have no such coupon yet
      LEFT JOIN LATERAL (
            SELECT n.lcp_occasion_on AS on_day
              FROM sales.loyalty_coupon n
             WHERE n.lcp_comp_id = ${q.companyId}::uuid AND n.lcp_cust_id = c.cus_id
               AND n.lcp_occasion = w.occasion AND NOT n.lcp_is_deleted
               AND (NOT c.cus_is_deleted OR n.lcp_status = 'REDEEMED')
               AND (n.lcp_occasion_year = extract(year FROM d.day)
                    OR abs(n.lcp_occasion_on - d.day) < ${NOT_AGAIN_DAYS}::int)
             ORDER BY n.lcp_occasion_on DESC
             LIMIT 1) had ON true
     WHERE ${customersOf(q.companyId, q.walkIns)}
       AND f.first_day IS NOT NULL
       AND (d.day > f.first_day OR (d.day = f.first_day AND w.occasion = 'WEDDING'))
       AND d.day BETWEEN ${q.today}::date - w.after AND ${q.today}::date + w.before
       AND (${ACTIVE} OR had.on_day IS NOT NULL)
     ORDER BY d.day, name, c.cus_id`;
}

/** The last posted bill of each customer in this company; one without a bill is left out. */
export async function lastBills(
  db: OccasionClient,
  companyId: string,
  custIds: string[],
): Promise<Map<string, string>> {
  if (custIds.length === 0) return new Map();
  const rows = await db.$queryRaw<{ custId: string; day: string }[]>`
    SELECT sb_cust_id AS "custId", to_char(max(sb_bill_date), 'YYYY-MM-DD') AS day
      FROM sales.sale_bill
     WHERE sb_cust_id = ANY(${custIds}::uuid[]) AND sb_company_id = ${companyId}::uuid
       AND sb_status = 'POSTED' AND sb_is_deleted = false
     GROUP BY sb_cust_id`;
  return new Map(rows.map((r) => [r.custId, r.day]));
}

/**
 * The coupons made for a day in the window, with the bill a used one was used on; and every coupon still open, also when
 * its day lies outside since "days before" or "days after" was lowered.
 */
export function dueCoupons(
  db: OccasionClient,
  q: { companyId: string; today: string; windows: DayWindow[]; branchId: string | null },
): Promise<DueCoupon[]> {
  return db.$queryRaw<DueCoupon[]>`
    SELECT n.lcp_id AS "couponId", ${CUSTOMER}, n.lcp_occasion AS occasion,
           to_char(n.lcp_occasion_on, 'YYYY-MM-DD') AS "occasionOn", n.lcp_code AS code,
           to_char(n.lcp_valid_upto, 'YYYY-MM-DD') AS "validUpto", n.lcp_status AS state,
           to_char(n.lcp_last_used_on, 'YYYY-MM-DD') AS "usedOn", bill.no AS "billNo"
      FROM sales.loyalty_coupon n
      JOIN (VALUES ${windowRows(q.windows)}) w(occasion, before, after) ON w.occasion = n.lcp_occasion
      JOIN sales.customers c ON c.cus_id = n.lcp_cust_id AND NOT c.cus_is_deleted
      -- LEFT: not used yet. The last use of a used coupon is the one that stands.
      LEFT JOIN LATERAL (
            SELECT t.lct_src_doc_refno AS no
              FROM sales.loyalty_coupon_txn t
             WHERE t.lct_lcp_id = n.lcp_id AND t.lct_acc_year = ${yearsUpTo(q.today)}
               AND t.lct_txn_type = ${COUPON_USE} AND t.lct_amount > 0 AND NOT t.lct_is_deleted
             ORDER BY t.lct_txn_date DESC, t.lct_created_on DESC
             LIMIT 1) bill ON n.lcp_status = 'REDEEMED'
     WHERE n.lcp_comp_id = ${q.companyId}::uuid AND NOT n.lcp_is_deleted
       AND (n.lcp_occasion_on BETWEEN ${q.today}::date - w.after AND ${q.today}::date + w.before
            OR (n.lcp_status = 'ISSUED' AND n.lcp_valid_upto >= ${q.today}::date))
       AND ${atBranch(q.companyId, q.branchId)}`;
}

/** Messages sent and coupons used from the first of the month to today, and the customers with neither date. */
export async function monthCounts(
  db: OccasionClient,
  q: { companyId: string; today: string; walkIns: string[]; branchId: string | null },
): Promise<MonthCounts> {
  const first = `${q.today.slice(0, 7)}-01`;
  const [row] = await db.$queryRaw<MonthCounts[]>`
    SELECT (SELECT count(DISTINCT n.lcp_id)::int
              FROM public.wa_message_log m
              JOIN sales.loyalty_coupon n ON n.lcp_id = m.wml_src_doc_id AND n.lcp_occasion IS NOT NULL
              JOIN sales.customers c ON c.cus_id = n.lcp_cust_id
             WHERE m.wml_company_id = ${q.companyId}::uuid AND m.wml_acc_year = ${yearsUpTo(q.today)}
               AND m.wml_src_doc_type = 'COUPON' AND NOT m.wml_is_deleted
               AND m.wml_status IN ('SENT', 'DELIVERED', 'READ')
               AND COALESCE(m.wml_sent_on, m.wml_delivered_on, m.wml_read_on) >= (${first}::date)::timestamp AT TIME ZONE 'Asia/Kolkata'
               AND ${atBranch(q.companyId, q.branchId)}) AS sent,
           (SELECT count(*)::int
              FROM sales.loyalty_coupon n
              JOIN sales.customers c ON c.cus_id = n.lcp_cust_id
             WHERE n.lcp_comp_id = ${q.companyId}::uuid AND n.lcp_occasion IS NOT NULL AND NOT n.lcp_is_deleted
               AND n.lcp_status = 'REDEEMED'
               AND n.lcp_last_used_on BETWEEN ${first}::date AND ${q.today}::date
               AND ${atBranch(q.companyId, q.branchId)}) AS used,
           (SELECT count(*)::int
              FROM sales.customers c
             WHERE ${ACTIVE} AND ${customersOf(q.companyId, q.walkIns)}
               AND c.cus_birth_date IS NULL AND c.cus_marriage_date IS NULL
               AND ${atBranch(q.companyId, q.branchId)}) AS "noDate"`;
  return row;
}

/** The accounting years a coupon on the list can have been used or sent in. bpchar[]: with text[] nothing is pruned. */
function yearsUpTo(today: string): Prisma.Sql {
  return Prisma.sql`ANY(${accYearsBetween(addDays(today, -365), today)}::bpchar[])`;
}

export async function isBranchOf(
  db: OccasionClient,
  companyId: string,
  branchId: string,
): Promise<boolean> {
  const rows = await db.$queryRaw<unknown[]>`
    SELECT 1 FROM public.branch_master
     WHERE br_id = ${branchId}::uuid AND br_comp_id = ${companyId}::uuid AND NOT br_is_deleted`;
  return rows.length > 0;
}

/** Which of these are birthday or wedding coupons of this company, and which of the two. */
export async function occasionsOf(
  db: OccasionClient,
  companyId: string,
  couponIds: string[],
): Promise<Map<string, Occasion>> {
  const rows = await db.$queryRaw<{ id: string; occasion: Occasion }[]>`
    SELECT lcp_id AS id, lcp_occasion AS occasion
      FROM sales.loyalty_coupon
     WHERE lcp_id = ANY(${couponIds}::uuid[]) AND lcp_comp_id = ${companyId}::uuid
       AND lcp_occasion IS NOT NULL AND NOT lcp_is_deleted`;
  return new Map(rows.map((r) => [r.id, r.occasion]));
}
