import { Prisma } from '@prisma/client';
import { accYearsBetween } from '../../sales/coupon/coupon-use.reader';
import {
  push,
  type CalcSource,
  type EmployeeSource,
  type EmpResult,
  type ItemSource,
  type KeptItem,
  type KeptRow,
  type PaidRate,
  type ReturnedBill,
  type RuleResult,
  type SchemeSource,
  type SourceDoc,
  type SourceLine,
} from './salesman-commission.engine';
import type {
  CommType,
  DocKind,
  DocType,
  RuleKind,
  TargetType,
} from './types/salesman-commission.types';

export type Db = Prisma.TransactionClient;
export type Reader = Pick<Prisma.TransactionClient, '$queryRaw'>;
type Dec = Prisma.Decimal;

/** bpchar[], not text[]: with text the partitions are not pruned. */
export const yearsOf = (years: readonly string[]): Prisma.Sql =>
  Prisma.sql`ANY(${[...years]}::bpchar[])`;
const between = (from: string, to: string): Prisma.Sql => yearsOf(accYearsBetween(from, to));
export const idsOf = (ids: Iterable<string>): Prisma.Sql =>
  Prisma.sql`ANY(${[...new Set(ids)]}::uuid[])`;

// ─── months ───────────────────────────────────────────────────────────────────

export interface ApprovalRow {
  monthId: string;
  /** The branch that approved it. */
  branchId: string;
  accYear: string;
  /** YYYY-MM-01 */
  month: string;
  status: string;
  approvedOn: Date;
  approvedBy: string;
  leftOut: unknown;
}

/** Every approval of the company, the first one of a month first. */
export function approvals(db: Reader, companyId: string): Promise<ApprovalRow[]> {
  return db.$queryRaw<ApprovalRow[]>`
    SELECT m.ccm_id AS "monthId", m.ccm_branch_id AS "branchId", m.ccm_acc_year AS "accYear", m.ccm_month::text AS month, m.ccm_status AS status,
           m.ccm_approved_on AS "approvedOn", m.ccm_left_out AS "leftOut",
           COALESCE((SELECT COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name)
                       FROM public.user_master u WHERE u.usr_id::text = m.ccm_approved_by), m.ccm_approved_by) AS "approvedBy"
      FROM sales.salesman_comm_month m
     WHERE m.ccm_company_id = ${companyId}::uuid AND NOT m.ccm_is_deleted
     ORDER BY m.ccm_month, m.ccm_approved_on, m.ccm_id`;
}

/** The day of a posted paper from the month on: of that month if it has one, else the first after it. */
export async function firstPaper(
  db: Reader,
  companyId: string,
  month: { from: string; to: string },
  today: string,
): Promise<string | null> {
  const papers = (to: string): Prisma.Sql => Prisma.sql`
    SELECT b.sb_bill_date AS day FROM sales.sale_bill b
     WHERE b.sb_company_id = ${companyId}::uuid AND b.sb_acc_year = ${between(month.from, to)}
       AND b.sb_bill_date BETWEEN ${month.from}::date AND ${to}::date AND b.sb_status = 'POSTED' AND NOT b.sb_is_deleted
    UNION ALL
    SELECT r.sr_return_date FROM sales.sale_return r
     WHERE r.sr_company_id = ${companyId}::uuid AND r.sr_acc_year = ${between(month.from, to)}
       AND r.sr_return_date BETWEEN ${month.from}::date AND ${to}::date AND r.sr_status = 'POSTED' AND NOT r.sr_is_deleted`;
  const [row] = await db.$queryRaw<{ day: string | null }[]>`
    SELECT COALESCE((SELECT day FROM (${papers(month.to)}) p LIMIT 1),
                    (SELECT min(day) FROM (${papers(today)}) p))::text AS day`;
  return row.day;
}

// ─── documents ────────────────────────────────────────────────────────────────

interface DocHead {
  id: string;
  yr: string;
  refno: string | null;
  date: string;
  branchId: string;
  revision: number;
  live: boolean;
  salesmen: string[] | null;
  billId: string | null;
  billYear: string | null;
  isBillGone: boolean;
  ruleDate: string | null;
  /** Kept at an earlier approval. */
  isKept: boolean;
}

const BILL_COLS = Prisma.sql`
  b.sb_id AS id, b.sb_acc_year AS yr, b.sb_bill_refno AS refno, b.sb_bill_date::text AS date, b.sb_branch_id AS "branchId",
  b.sb_revision_no AS revision, (b.sb_status = 'POSTED' AND NOT b.sb_is_deleted) AS live, b.sb_salesman_id AS salesmen,
  NULL::uuid AS "billId", NULL::text AS "billYear", false AS "isBillGone", b.sb_bill_date::text AS "ruleDate"`;
const BILL_FROM = Prisma.sql`sales.sale_bill b`;
const RETURN_COLS = Prisma.sql`
  r.sr_id AS id, r.sr_acc_year AS yr, r.sr_return_refno AS refno, r.sr_return_date::text AS date, r.sr_branch_id AS "branchId",
  r.sr_revision_no AS revision, (r.sr_status = 'POSTED' AND NOT r.sr_is_deleted) AS live,
  CASE WHEN r.sr_bill_id IS NULL THEN r.sr_salesman_id ELSE o.sb_salesman_id END AS salesmen,
  r.sr_bill_id AS "billId", r.sr_bill_acc_year AS "billYear",
  COALESCE(o.sb_status <> 'POSTED' OR o.sb_is_deleted, false) AS "isBillGone", COALESCE(o.sb_bill_date, r.sr_return_date)::text AS "ruleDate"`;
/** LEFT JOIN: a return need not name a bill. */
const RETURN_FROM = Prisma.sql`sales.sale_return r
  LEFT JOIN sales.sale_bill o ON o.sb_id = r.sr_bill_id AND o.sb_acc_year = r.sr_bill_acc_year`;

const DOCS = {
  BILL: {
    cols: BILL_COLS,
    from: BILL_FROM,
    company: Prisma.sql`b.sb_company_id`,
    year: Prisma.sql`b.sb_acc_year`,
    date: Prisma.sql`b.sb_bill_date`,
    id: Prisma.sql`b.sb_id`,
  },
  RETURN: {
    cols: RETURN_COLS,
    from: RETURN_FROM,
    company: Prisma.sql`r.sr_company_id`,
    year: Prisma.sql`r.sr_acc_year`,
    date: Prisma.sql`r.sr_return_date`,
    id: Prisma.sql`r.sr_id`,
  },
} as const;

/** Rows of approvals that do not count: cancelled, or the second one of a month. */
const notIgnored = (ignored: readonly string[]): Prisma.Sql =>
  ignored.length === 0
    ? Prisma.empty
    : Prisma.sql`AND NOT EXISTS (
        SELECT 1 FROM sales.salesman_comm_month_rule xr
          JOIN sales.salesman_comm_month_emp xe ON xe.cme_id = xr.cmr_month_emp_id AND xe.cme_acc_year = xr.cmr_acc_year
         WHERE xr.cmr_id = d.cmd_month_rule_id AND xr.cmr_acc_year = d.cmd_acc_year AND xe.cme_month_id = ${idsOf(ignored)})`;

export interface Period {
  companyId: string;
  /** First and last day of the month. */
  from: string;
  to: string;
  /** The first approved month, when this is the month to approve next: older papers are looked at from there. */
  since: string | null;
  ignored: string[];
  /** An approval keeps what each paper was made of. */
  forApproval?: boolean;
}

/**
 * The bills or returns this month has to look at, those without a salesman included only for the month itself. With `since`
 * all papers from there are held against what was kept, in one pass: not kept, another revision, or not posted any more.
 */
async function heads(db: Reader, type: DocType, p: Period): Promise<DocHead[]> {
  const t = DOCS[type];
  if (!p.since) {
    return db.$queryRaw<DocHead[]>`
      SELECT ${t.cols}, false AS "isKept" FROM ${t.from}
       WHERE ${t.company} = ${p.companyId}::uuid AND ${t.year} = ${between(p.from, p.to)}
         AND ${t.date} BETWEEN ${p.from}::date AND ${p.to}::date
         AND ${type === 'BILL' ? Prisma.sql`b.sb_status = 'POSTED' AND NOT b.sb_is_deleted` : Prisma.sql`r.sr_status = 'POSTED' AND NOT r.sr_is_deleted`}`;
  }
  const found = await db.$queryRaw<
    (Omit<DocHead, 'id'> & { id: string | null; keptId: string | null })[]
  >`
    WITH kept AS MATERIALIZED (
      SELECT d.cmd_doc_id AS id, max(d.cmd_revision) AS rev, bool_or(d.cmd_kind = 'CANCEL') AS gone
        FROM sales.salesman_comm_month_doc d
       WHERE d.cmd_company_id = ${p.companyId}::uuid AND d.cmd_acc_year = ${between(p.since, p.to)}
         AND d.cmd_doc_type = ${type}::text AND NOT d.cmd_is_deleted ${notIgnored(p.ignored)}
       GROUP BY 1)
    SELECT x.*, k.id AS "keptId", (k.id IS NOT NULL) AS "isKept"
      FROM (SELECT ${t.cols} FROM ${t.from}
             WHERE ${t.company} = ${p.companyId}::uuid AND ${t.year} = ${between(p.since, p.to)}
               AND ${t.date} BETWEEN ${p.since}::date AND ${p.to}::date) x
      FULL JOIN kept k ON k.id = x.id
     WHERE (k.id IS NULL AND x.live AND (x.date >= ${p.from} OR COALESCE(cardinality(x.salesmen), 0) > 0))
        OR (k.id IS NOT NULL AND (x.id IS NULL OR (x.live AND x.revision <> k.rev) OR (NOT x.live AND NOT k.gone)))`;
  const inRange = found.filter((h): h is DocHead & { keptId: string | null } => h.id !== null);
  // Kept, and not dated in the period any more: its date was changed. Rare.
  const moved = found.flatMap((h) => (h.id === null && h.keptId ? [h.keptId] : []));
  if (moved.length === 0) return inRange;
  const rows = await db.$queryRaw<DocHead[]>`
    SELECT x.*, true AS "isKept"
      FROM (SELECT ${t.cols} FROM ${t.from} WHERE ${t.company} = ${p.companyId}::uuid AND ${t.id} = ${idsOf(moved)}) x
     WHERE (x.live AND x.date < ${p.since} AND x.revision <> (
              SELECT max(d.cmd_revision) FROM sales.salesman_comm_month_doc d WHERE d.cmd_doc_id = x.id AND NOT d.cmd_is_deleted ${notIgnored(p.ignored)}))
        OR (NOT x.live AND NOT EXISTS (
              SELECT 1 FROM sales.salesman_comm_month_doc d WHERE d.cmd_doc_id = x.id AND d.cmd_kind = 'CANCEL' AND NOT d.cmd_is_deleted ${notIgnored(p.ignored)}))`;
  return [...inRange, ...rows];
}

/** Kept returns of bills that changed: the salesmen and the rule of a return are those of its bill. */
function keptReturnsOf(db: Reader, p: Period, billIds: string[]): Promise<DocHead[]> {
  return db.$queryRaw<DocHead[]>`
    SELECT ${RETURN_COLS}, true AS "isKept" FROM ${RETURN_FROM}
     WHERE r.sr_company_id = ${p.companyId}::uuid AND r.sr_bill_id = ${idsOf(billIds)}
       AND r.sr_status = 'POSTED' AND NOT r.sr_is_deleted
       AND EXISTS (SELECT 1 FROM sales.salesman_comm_month_doc d
                    WHERE d.cmd_doc_id = r.sr_id AND NOT d.cmd_is_deleted ${notIgnored(p.ignored)})`;
}

const uniqueSalesmen = (ids: string[] | null): string[] => [
  ...new Set((ids ?? []).filter((id) => Boolean(id))),
];

function docOf(type: DocType, h: DocHead, from: string): SourceDoc {
  const kind: DocKind = h.isKept
    ? h.live
      ? 'CHANGE'
      : 'CANCEL'
    : h.date < from
      ? 'LATE'
      : type === 'BILL'
        ? 'SALE'
        : 'RETURN';
  return {
    docType: type,
    docId: h.id,
    accYear: h.yr,
    refno: h.refno,
    date: h.date,
    branchId: h.branchId,
    revision: h.revision,
    kind,
    live: h.live,
    salesmen: uniqueSalesmen(h.salesmen),
    ruleDate: h.ruleDate ?? h.date,
    billId: h.billId,
    isBillGone: h.isBillGone,
    lines: [],
  };
}

type LineRow = SourceLine & { docId: string };

const BILL_LINE_COLS = Prisma.sql`
  l.sbi_bill_id AS "docId", l.sbi_id AS "lineId", l.sbi_item_id AS "itemId", l.sbi_item_unit_id AS "unitId",
  COALESCE(NULLIF(l.sbi_to_base_factor, 0), NULLIF(u.iuc_to_base_factor, 0)) AS factor, l.sbi_bill_qty AS qty,
  l.sbi_taxable_amt - COALESCE(l.sbi_chrg_before_tax, 0) AS amount, l.sbi_cogs_amt AS cost, l.sbi_is_free AS "isFree",
  l.sbi_is_service AS "isService"`;

/** Year by year, so only that partition is opened. */
async function perYear(
  docs: readonly { docId: string; accYear: string }[],
  read: (ids: Prisma.Sql, year: string) => Promise<LineRow[]>,
): Promise<LineRow[]> {
  const out: LineRow[] = [];
  for (const year of new Set(docs.map((d) => d.accYear))) {
    const ids = docs.filter((d) => d.accYear === year).map((d) => d.docId);
    for (const row of await read(Prisma.sql`${ids}::uuid[]`, year)) out.push(row);
  }
  return out;
}

const billLines = (db: Reader, docs: readonly { docId: string; accYear: string }[]) =>
  perYear(
    docs,
    (ids, year) => db.$queryRaw<LineRow[]>`
    SELECT ${BILL_LINE_COLS}
      FROM unnest(${ids}) q(id)
      JOIN sales.sale_bill_item l ON l.sbi_bill_id = q.id AND l.sbi_acc_year = ${year}::bpchar AND NOT l.sbi_is_deleted
      JOIN inventory.item_unit_conversion u ON u.iuc_id = l.sbi_item_unit_id`,
  );

/** What the schemes name one by one: their items, brands, sections and groups. */
type Targets = Record<'ITEM' | 'BRAND' | 'SECTION' | 'GROUP', string[]>;
function targetsOf(list: readonly SchemeSource[]): Targets {
  const of = (basedOn: SchemeSource['basedOn']): string[] => [
    ...new Set(
      list.flatMap((s) => (s.basedOn === basedOn ? s.rows.flatMap((r) => r.targetId ?? []) : [])),
    ),
  ];
  return { ITEM: of('ITEM'), BRAND: of('BRAND'), SECTION: of('SECTION'), GROUP: of('GROUP') };
}

/** SoldGoods */
const GOODS = Prisma.sql`,
           json_agg(json_build_array(item, unit, COALESCE(factor, 0)::text, qty::text, amount::text, cost::text)) AS goods`;

/**
 * The lines of many bills, those of a bill that every scheme treats alike added up to one (in base units, under one of their
 * items): a month has hundreds of thousands of lines, but most fall to All Items or to the card. A line without cost stays
 * alone: it is counted as a line when left out, and the cost of another line may not hide it. So does a line without a unit
 * size. Items a scheme names are added up by item.
 */
const mergedBillLines = (
  db: Reader,
  docs: readonly { docId: string; accYear: string }[],
  t: Targets,
  withGoods: boolean,
) =>
  perYear(
    docs,
    (ids, year) =>
      db.$queryRaw<LineRow[]>`
    WITH l AS MATERIALIZED (
      SELECT l.sbi_bill_id AS doc, l.sbi_id AS line, l.sbi_item_id AS item, l.sbi_item_unit_id AS unit, l.sbi_bill_qty AS qty, l.sbi_cogs_amt AS cost,
             l.sbi_is_free AS free, l.sbi_is_service AS service, l.sbi_taxable_amt - COALESCE(l.sbi_chrg_before_tax, 0) AS amount,
             COALESCE(NULLIF(l.sbi_to_base_factor, 0), NULLIF(u.iuc_to_base_factor, 0)) AS factor,
             i.item_brand_id AS brand, i.item_section_id AS section, i.item_group_id AS grp,
             l.sbi_item_id = ANY(${t.ITEM}::uuid[]) AS named
        FROM unnest(${ids}) q(id)
        JOIN sales.sale_bill_item l ON l.sbi_bill_id = q.id AND l.sbi_acc_year = ${year}::bpchar AND NOT l.sbi_is_deleted
        JOIN inventory.item_unit_conversion u ON u.iuc_id = l.sbi_item_unit_id
        JOIN inventory.item_master i ON i.item_id = l.sbi_item_id)
    SELECT doc AS "docId", '' AS "lineId", (array_agg(item))[1] AS "itemId", CASE WHEN named THEN unit END AS "unitId",
           CASE WHEN named THEN factor WHEN factor IS NOT NULL THEN 1 END AS factor,
           sum(CASE WHEN named OR factor IS NULL THEN qty ELSE qty * factor END) AS qty,
           sum(amount) AS amount, sum(cost) AS cost, free AS "isFree", service AS "isService"${withGoods ? GOODS : Prisma.empty}
      FROM l
     GROUP BY doc, named, free, service, CASE WHEN named THEN unit END, CASE WHEN named THEN factor WHEN factor IS NOT NULL THEN 1 END,
              CASE WHEN named THEN item END, CASE WHEN factor IS NULL OR (cost = 0 AND amount <> 0 AND NOT service) THEN line END,
              CASE WHEN brand = ANY(${t.BRAND}::uuid[]) THEN brand END, CASE WHEN section = ANY(${t.SECTION}::uuid[]) THEN section END,
              CASE WHEN grp = ANY(${t.GROUP}::uuid[]) THEN grp END`,
  );

/** LEFT JOIN: a return line need not name its bill line. */
const returnLines = (db: Reader, docs: readonly { docId: string; accYear: string }[]) =>
  perYear(
    docs,
    (ids, year) => db.$queryRaw<LineRow[]>`
    SELECT l.sri_return_id AS "docId", l.sri_id AS "lineId", l.sri_item_id AS "itemId", l.sri_item_unit_id AS "unitId",
           COALESCE(NULLIF(l.sri_to_base_factor, 0), NULLIF(u.iuc_to_base_factor, 0)) AS factor, l.sri_return_qty AS qty,
           l.sri_taxable_amt - COALESCE(l.sri_chrg_before_tax, 0) AS amount, l.sri_cogs_amt AS cost,
           l.sri_is_free AS "isFree", l.sri_is_service AS "isService", COALESCE(s.sbi_cogs_amt <> 0, false) AS "soldWithCost"
      FROM unnest(${ids}) q(id)
      JOIN sales.sale_return_item l ON l.sri_return_id = q.id AND l.sri_acc_year = ${year}::bpchar AND NOT l.sri_is_deleted
      JOIN inventory.item_unit_conversion u ON u.iuc_id = l.sri_item_unit_id
      LEFT JOIN sales.sale_bill_item s ON s.sbi_id = l.sri_bill_item_id AND s.sbi_acc_year = l.sri_bill_acc_year`,
  );

function addLines(docs: Iterable<{ docId: string; lines: SourceLine[] }>, rows: LineRow[]): void {
  const byId = new Map([...docs].map((d) => [d.docId, d]));
  for (const row of rows) byId.get(row.docId)?.lines.push(row);
}

// ─── what was kept ────────────────────────────────────────────────────────────

type KeptAt = KeptRow & { revision: number };
/** A manual group below its target keeps its amount as the rate, but nothing was paid. */
const RATE_PAID = Prisma.sql`
  CASE WHEN r.cmr_rule_kind = 'MANUAL' AND r.cmr_commission = 0 AND NOT r.cmr_is_correction THEN 0 ELSE r.cmr_rate END AS rate`;
const keptRows = (db: Reader, docIds: string[], ignored: string[]): Promise<KeptAt[]> =>
  docIds.length === 0
    ? Promise.resolve([])
    : db.$queryRaw<KeptAt[]>`
    SELECT d.cmd_doc_id AS "docId", d.cmd_doc_refno AS refno, d.cmd_doc_branch_id AS "branchId", d.cmd_kind AS kind, d.cmd_emp_id AS "empId", r.cmr_scheme_id AS "schemeId", r.cmr_scheme_name AS "schemeName",
           r.cmr_rule_kind AS "ruleKind", r.cmr_target_id AS "targetId", r.cmr_target_name AS "targetName",
           r.cmr_target_type AS "targetType", r.cmr_unit_name AS "unitName", r.cmr_comm_type AS "commType", ${RATE_PAID},
           d.cmd_salesmen_count AS "salesmenCount", d.cmd_value AS value, d.cmd_qty AS qty, d.cmd_amount AS amount,
           d.cmd_profit AS profit, d.cmd_no_cost AS "noCost", d.cmd_commission AS commission, d.cmd_revision AS revision,
           d.cmd_items AS items, m.ccm_id AS "monthId", to_char(m.ccm_approved_on AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "paidOn"
      FROM sales.salesman_comm_month_doc d
      JOIN sales.salesman_comm_month_rule r ON r.cmr_id = d.cmd_month_rule_id AND r.cmr_acc_year = d.cmd_acc_year
      JOIN sales.salesman_comm_month_emp e ON e.cme_id = r.cmr_month_emp_id AND e.cme_acc_year = r.cmr_acc_year
      JOIN sales.salesman_comm_month m ON m.ccm_id = e.cme_month_id AND m.ccm_acc_year = e.cme_acc_year
     WHERE d.cmd_doc_id = ${idsOf(docIds)} AND NOT d.cmd_is_deleted ${notIgnored(ignored)}
     ORDER BY m.ccm_approved_on, d.cmd_id`;

/** What every salesman was paid for every rule in these months; the corrections in them are at rates of older months. */
const paidRates = (db: Reader, monthIds: string[]): Promise<PaidRate[]> =>
  monthIds.length === 0
    ? Promise.resolve([])
    : db.$queryRaw<PaidRate[]>`
    SELECT e.cme_month_id AS "monthId", e.cme_emp_id AS "empId", r.cmr_scheme_id AS "schemeId", r.cmr_scheme_name AS "schemeName",
           r.cmr_rule_kind AS "ruleKind", r.cmr_target_id AS "targetId", r.cmr_target_name AS "targetName",
           r.cmr_target_type AS "targetType", r.cmr_unit_name AS "unitName", r.cmr_comm_type AS "commType", ${RATE_PAID}
      FROM sales.salesman_comm_month_emp e
      JOIN sales.salesman_comm_month_rule r ON r.cmr_month_emp_id = e.cme_id AND r.cmr_acc_year = e.cme_acc_year
     WHERE e.cme_month_id = ${idsOf(monthIds)} AND NOT r.cmr_is_deleted AND NOT r.cmr_is_correction`;

/** What is held against a kept revision: the columns of a line, and where its audit row and its lines are. */
const LINES_OF = {
  BILL: {
    table: 'sale_bill',
    revision: 'sbRevisionNo',
    statusType: 'SALE_BILL',
    now: Prisma.sql`
      SELECT concat_ws('|', l.sbi_item_id, l.sbi_item_unit_id, trim_scale(l.sbi_bill_qty),
                       trim_scale(l.sbi_taxable_amt - COALESCE(l.sbi_chrg_before_tax, 0)), l.sbi_is_free) AS line
        FROM sales.sale_bill_item l WHERE l.sbi_bill_id = q.id AND l.sbi_acc_year = q.yr::bpchar AND NOT l.sbi_is_deleted`,
    then: Prisma.sql`concat_ws('|', i->>'sbiItemId', i->>'sbiItemUnitId', trim_scale((i->>'sbiBillQty')::numeric),
      trim_scale((i->>'sbiTaxableAmt')::numeric - COALESCE((i->>'sbiChrgBeforeTax')::numeric, 0)), (i->>'sbiIsFree')::boolean)`,
  },
  RETURN: {
    table: 'sale_return',
    revision: 'srRevisionNo',
    statusType: 'SALE_RETURN',
    now: Prisma.sql`
      SELECT concat_ws('|', l.sri_item_id, l.sri_item_unit_id, trim_scale(l.sri_return_qty),
                       trim_scale(l.sri_taxable_amt - COALESCE(l.sri_chrg_before_tax, 0)), l.sri_is_free, l.sri_bill_item_id) AS line
        FROM sales.sale_return_item l WHERE l.sri_return_id = q.id AND l.sri_acc_year = q.yr::bpchar AND NOT l.sri_is_deleted`,
    then: Prisma.sql`concat_ws('|', i->>'sriItemId', i->>'sriItemUnitId', trim_scale((i->>'sriReturnQty')::numeric),
      trim_scale((i->>'sriTaxableAmt')::numeric - COALESCE((i->>'sriChrgBeforeTax')::numeric, 0)), (i->>'sriIsFree')::boolean, i->>'sriBillItemId')`,
  },
} as const;

/**
 * Has a kept paper today the lines of the revision that was kept? An amend writes over the old lines, but its audit row holds
 * the whole paper as it was before; the status log says when that was. Without that row the paper counts as changed. Both are
 * read paper by paper (LATERAL with OFFSET 0), ten minutes of the audit log each: it is never read as a whole.
 */
async function markSameLines(
  db: Reader,
  docs: readonly SourceDoc[],
  kept: readonly KeptAt[],
): Promise<void> {
  const revisionOf = new Map<string, number>();
  for (const k of kept) {
    revisionOf.set(k.docId, Math.max(k.revision, revisionOf.get(k.docId) ?? 0));
  }
  for (const type of ['BILL', 'RETURN'] as const) {
    const asked = docs.filter((d) => d.docType === type && revisionOf.has(d.docId));
    // A return that comes along with its bill was not saved again itself.
    const amended = asked.filter((d) => revisionOf.get(d.docId) !== d.revision);
    for (const d of asked) d.sameLines = !amended.includes(d);
    if (amended.length === 0) continue;
    const t = LINES_OF[type];
    const same = await db.$queryRaw<{ id: string }[]>`
      SELECT DISTINCT q.id
        FROM unnest(${amended.map((d) => d.docId)}::uuid[], ${amended.map((d) => d.accYear)}::text[],
                    ${amended.map((d) => revisionOf.get(d.docId))}::int[]) q(id, yr, rev)
       CROSS JOIN LATERAL (
              SELECT s.tsl_changed_on AS at FROM public.txn_status_log s
               WHERE s.tsl_src_doc_type = ${t.statusType} AND s.tsl_src_doc_id = q.id AND s.tsl_event = 'AMENDED' OFFSET 0) s
       CROSS JOIN LATERAL (
              SELECT a.log_original_record AS was FROM audit.audit_log a
               WHERE a.log_table_name = ${t.table} AND a.log_pk = q.id::text
                 AND a.log_date BETWEEN s.at - interval '10 minutes' AND s.at + interval '10 minutes' OFFSET 0) a
       WHERE (a.was->>${t.revision})::int = q.rev AND jsonb_typeof(a.was->'items') = 'array'
         AND (SELECT array_agg(n.line ORDER BY n.line) FROM (${t.now}) n)
           = (SELECT array_agg(${t.then} ORDER BY ${t.then}) FROM jsonb_array_elements(a.was->'items') i)`;
    const ids = new Set(same.map((r) => r.id));
    for (const d of amended) d.sameLines = ids.has(d.docId);
  }
}

/** The minus each salesman carried out of an approved month. */
export async function carried(db: Reader, a: ApprovalRow): Promise<Map<string, Dec>> {
  const rows = await db.$queryRaw<{ empId: string; carry: Dec }[]>`
    SELECT cme_emp_id AS "empId", cme_carry AS carry FROM sales.salesman_comm_month_emp
     WHERE cme_month_id = ${a.monthId}::uuid AND cme_acc_year = ${a.accYear}::bpchar AND cme_carry <> 0 AND NOT cme_is_deleted`;
  return new Map(rows.map((r) => [r.empId, r.carry]));
}

/** For each bill something came back from: its lines, and all that came back up to the end of the month. */
async function returnedBills(
  db: Reader,
  p: Period,
  returns: readonly DocHead[],
): Promise<Map<string, ReturnedBill>> {
  const bills = new Map<string, ReturnedBill & { docId: string; accYear: string }>();
  for (const h of returns) {
    if (!h.billId || !h.billYear) continue;
    bills.set(h.billId, {
      billId: h.billId,
      docId: h.billId,
      accYear: h.billYear,
      salesmen: uniqueSalesmen(h.salesmen),
      date: h.ruleDate ?? h.date,
      lines: [],
      returned: new Map(),
      taken: [],
      keptCardQty: new Map(),
    });
  }
  if (bills.size === 0) return bills;
  addLines(bills.values(), await billLines(db, [...bills.values()]));
  const ids = idsOf(bills.keys());
  type Back = { billId: string; lineId: string; unitId: string; qty: Dec; base: Dec };
  const back = await db.$queryRaw<Back[]>`
    SELECT r.sr_bill_id AS "billId", l.sri_bill_item_id AS "lineId", l.sri_item_unit_id AS "unitId", sum(l.sri_return_qty) AS qty,
           sum(l.sri_return_qty * COALESCE(NULLIF(l.sri_to_base_factor, 0), NULLIF(u.iuc_to_base_factor, 0), 1)) AS base
      FROM sales.sale_return r
      JOIN sales.sale_return_item l ON l.sri_return_id = r.sr_id AND l.sri_acc_year = r.sr_acc_year AND NOT l.sri_is_deleted
      JOIN inventory.item_unit_conversion u ON u.iuc_id = l.sri_item_unit_id
     WHERE r.sr_company_id = ${p.companyId}::uuid AND r.sr_bill_id = ${ids} AND r.sr_status = 'POSTED' AND NOT r.sr_is_deleted
       AND r.sr_return_date <= ${p.to}::date AND l.sri_bill_item_id IS NOT NULL
     GROUP BY 1, 2, 3`;
  for (const b of back) {
    const bill = bills.get(b.billId);
    const isOwn = bill?.lines.some((l) => l.lineId === b.lineId && l.unitId === b.unitId);
    const sum = bill?.returned.get(b.lineId) ?? {
      own: new Prisma.Decimal(0),
      other: new Prisma.Decimal(0),
    };
    if (isOwn) sum.own = sum.own.plus(b.qty);
    else sum.other = sum.other.plus(b.base);
    bill?.returned.set(b.lineId, sum);
  }
  if (p.since) {
    const kept = await db.$queryRaw<{ billId: string; empId: string; qty: Dec }[]>`
      SELECT s.sr_bill_id AS "billId", d.cmd_emp_id AS "empId", sum(d.cmd_qty) AS qty
        FROM sales.sale_return s
        JOIN sales.salesman_comm_month_doc d ON d.cmd_doc_id = s.sr_id AND d.cmd_doc_type = 'RETURN' AND NOT d.cmd_is_deleted
        JOIN sales.salesman_comm_month_rule r ON r.cmr_id = d.cmd_month_rule_id AND r.cmr_acc_year = d.cmd_acc_year
       WHERE s.sr_company_id = ${p.companyId}::uuid AND s.sr_bill_id = ${ids} AND r.cmr_rule_kind = 'CARD' ${notIgnored(p.ignored)}
       GROUP BY 1, 2`;
    for (const k of kept) bills.get(k.billId)?.keptCardQty.set(k.empId, k.qty);
    // A return that was approved again after an amend: the last row of each salesman and rule, so an item taken off it is gone.
    // Also of a cancelled one: this month gives its goods back, or an earlier one did and its last rows are empty.
    type Taken = { billId: string; docId: string; items: KeptItem[]; at: Date };
    const taken = await db.$queryRaw<Taken[]>`
      SELECT DISTINCT ON (s.sr_id, d.cmd_emp_id, r.cmr_scheme_id, r.cmr_rule_kind, r.cmr_target_id, r.cmr_target_name, r.cmr_unit_name)
             s.sr_bill_id AS "billId", s.sr_id AS "docId", d.cmd_items AS items, m.ccm_approved_on AS at
        FROM sales.sale_return s
        JOIN sales.salesman_comm_month_doc d ON d.cmd_doc_id = s.sr_id AND d.cmd_doc_type = 'RETURN' AND NOT d.cmd_is_deleted
        JOIN sales.salesman_comm_month_rule r ON r.cmr_id = d.cmd_month_rule_id AND r.cmr_acc_year = d.cmd_acc_year
        JOIN sales.salesman_comm_month_emp e ON e.cme_id = r.cmr_month_emp_id AND e.cme_acc_year = r.cmr_acc_year
        JOIN sales.salesman_comm_month m ON m.ccm_id = e.cme_month_id AND m.ccm_acc_year = e.cme_acc_year
       WHERE s.sr_company_id = ${p.companyId}::uuid AND s.sr_bill_id = ${ids}
         ${notIgnored(p.ignored)}
       ORDER BY s.sr_id, d.cmd_emp_id, r.cmr_scheme_id, r.cmr_rule_kind, r.cmr_target_id, r.cmr_target_name, r.cmr_unit_name,
                m.ccm_approved_on DESC, d.cmd_id DESC`;
    taken.sort((a, b) => a.at.getTime() - b.at.getTime());
    for (const { billId, docId, items } of taken) bills.get(billId)?.taken.push({ docId, items });
  }
  return bills;
}

// ─── masters ──────────────────────────────────────────────────────────────────

export async function employees(
  db: Reader,
  ids: Iterable<string>,
): Promise<Map<string, EmployeeSource>> {
  const rows = await db.$queryRaw<(Omit<EmployeeSource, 'commType'> & { type: string | null })[]>`
    SELECT emp_id AS "empId", emp_name AS name, emp_branch_id AS "branchId", emp_has_commission AS "hasCommission",
           upper(btrim(emp_commission_type)) AS type, emp_commission_value AS "commValue"
      FROM public.employee_master WHERE emp_id = ${idsOf(ids)}`;
  return new Map(
    rows.map(({ type, ...e }) => [
      e.empId,
      { ...e, commType: type === 'PERCENT' || type === 'AMOUNT' ? (type as CommType) : null },
    ]),
  );
}

async function items(db: Reader, ids: Iterable<string>): Promise<Map<string, ItemSource>> {
  const rows = await db.$queryRaw<(ItemSource & { itemId: string })[]>`
    SELECT item_id AS "itemId", item_name_en AS name, item_brand_id AS "brandId", item_section_id AS "sectionId",
           item_group_id AS "groupId"
      FROM inventory.item_master WHERE item_id = ${idsOf(ids)}`;
  return new Map(rows.map((r) => [r.itemId, r]));
}

/** The active schemes, and those a corrected paper was kept under, stopped or not. */
async function schemes(
  db: Db,
  companyId: string,
  kept: readonly KeptRow[],
): Promise<SchemeSource[]> {
  const keptIds = [...new Set(kept.flatMap((k) => k.schemeId ?? []))];
  const rows = await db.salesmanCommScheme.findMany({
    where: {
      cscCompanyId: companyId,
      OR: [{ cscIsDeleted: false, cscIsActive: true }, { cscId: { in: keptIds } }],
    },
    include: {
      salesmen: {
        where: { OR: [{ cseIsDeleted: false }, { scheme: { cscIsDeleted: true } }] },
      },
      groups: {
        where: { OR: [{ csgIsDeleted: false }, { scheme: { cscIsDeleted: true } }] },
        orderBy: { csgSlno: 'asc' },
      },
      items: {
        where: { OR: [{ csiIsDeleted: false }, { scheme: { cscIsDeleted: true } }] },
        orderBy: { csiSlno: 'asc' },
        include: {
          item: { select: { itemNameEn: true } },
          itemBrand: { select: { brand_name: true } },
          itemSection: { select: { secName: true } },
          itemGroup: { select: { itgName: true } },
          unit: { select: { iucToBaseFactor: true, unit: { select: { unit_name: true } } } },
        },
      },
    },
  });
  const day = (d: Date): string => d.toISOString().slice(0, 10);
  /** The rows of a deleted scheme were deleted with it, at the same time; older ones are of an earlier save. */
  const isOf = (s: { cscModifiedOn: Date | null }, isDeleted: boolean, on: Date | null): boolean =>
    !isDeleted || on?.getTime() === s.cscModifiedOn?.getTime();
  return rows.map((s) => ({
    schemeId: s.cscId,
    name: s.cscName,
    isActive: s.cscIsActive && !s.cscIsDeleted,
    from: day(s.cscFrom),
    to: day(s.cscTo),
    createdOn: s.cscCreatedOn.toISOString(),
    basedOn: s.cscBasedOn as SchemeSource['basedOn'],
    empIds: s.salesmen
      .filter((e) => isOf(s, e.cseIsDeleted, e.cseModifiedOn))
      .map((e) => e.cseEmpId),
    groups: s.groups
      .filter((g) => isOf(s, g.csgIsDeleted, g.csgModifiedOn))
      .map((g) => ({
        groupId: g.csgId,
        name: g.csgName,
        targetQty: g.csgTargetQty,
        commission: g.csgCommission,
      })),
    rows: s.items
      .filter((r) => isOf(s, r.csiIsDeleted, r.csiModifiedOn))
      .map((r) => ({
        groupId: r.csiGroupId,
        targetId: r.csiItemId ?? r.csiBrandId ?? r.csiSectionId ?? r.csiItemGroupId,
        targetName:
          r.item?.itemNameEn ??
          r.itemBrand?.brand_name ??
          r.itemSection?.secName ??
          r.itemGroup?.itgName ??
          null,
        unitId: r.csiItemUnitId,
        unitName: r.unit?.unit.unit_name ?? null,
        unitFactor: r.unit?.iucToBaseFactor ?? null,
        from: r.csiFrom,
        to: r.csiTo,
        targetType: r.csiTargetType as TargetType | null,
        commType: r.csiCommType as CommType | null,
        commission: r.csiCommission,
      })),
  }));
}

/** A paper of the month that names no salesman; its value is all its goods. */
export type NoSalesmanDoc = Pick<
  SourceDoc,
  'docType' | 'docId' | 'accYear' | 'date' | 'refno' | 'branchId'
> & { value: Dec };

/** Everything the sum of one month needs. */
export async function readMonth(
  db: Db,
  p: Period,
  broughtFwd: Map<string, Dec>,
): Promise<CalcSource & { noSalesman: NoSalesmanDoc[] }> {
  const bills = await heads(db, 'BILL', p);
  const returns = await heads(db, 'RETURN', p);
  const changedBills = bills.filter((h) => h.isKept).map((h) => h.id);
  if (changedBills.length > 0) {
    const have = new Set(returns.map((h) => h.id));
    returns.push(...(await keptReturnsOf(db, p, changedBills)).filter((h) => !have.has(h.id)));
  }
  const all = [
    ...bills.map((h) => docOf('BILL', h, p.from)),
    ...returns.map((h) => docOf('RETURN', h, p.from)),
  ];
  const live = all.filter((d) => d.live);
  const isDiff = (d: SourceDoc): boolean => d.kind === 'CHANGE' || d.kind === 'CANCEL';
  const kept = await keptRows(
    db,
    all.flatMap((d) => [...(isDiff(d) ? [d.docId] : []), ...(d.billId ? [d.billId] : [])]),
    p.ignored,
  );
  const schemeList = await schemes(db, p.companyId, kept);
  // The papers are known now: their lines by index, not by reading the lines of the whole year.
  await db.$executeRaw`SET LOCAL random_page_cost = 1.1`;
  const liveBills = live.filter((d) => d.docType === 'BILL');
  addLines(
    all,
    await mergedBillLines(
      db,
      liveBills.filter((d) => !isDiff(d)),
      targetsOf(schemeList),
      Boolean(p.forApproval),
    ),
  );
  // Line by line: items that are alike today can have been paid under different rules.
  addLines(all, await billLines(db, liveBills.filter(isDiff)));
  addLines(
    all,
    await returnLines(
      db,
      live.filter((d) => d.docType === 'RETURN'),
    ),
  );

  await markSameLines(
    db,
    live.filter((d) => d.kind === 'CHANGE'),
    kept,
  );

  const docs = all.filter((d) => d.salesmen.length > 0 || isDiff(d));
  const noSalesman = all
    .filter((d) => d.salesmen.length === 0 && d.live && d.date >= p.from)
    .map(({ docType, docId, accYear, date, refno, branchId, lines }) => ({
      docType,
      docId,
      accYear,
      date,
      refno,
      branchId, // no salesman
      value: lines
        .reduce((sum, l) => sum.plus(l.amount), new Prisma.Decimal(0))
        .times(docType === 'RETURN' ? -1 : 1),
    }));

  const back = await returnedBills(db, p, returns);
  const empIds = [
    ...docs.flatMap((d) => d.salesmen),
    ...kept.map((k) => k.empId),
    ...[...back.values()].flatMap((b) => [...b.keptCardQty.keys()]),
    ...broughtFwd.keys(),
  ];
  const itemIds = [...docs, ...back.values()].flatMap((d) => d.lines.map((l) => l.itemId));
  return {
    docs,
    kept,
    paidRates: await paidRates(db, [...new Set(kept.map((k) => k.monthId))]),
    noSalesman,
    returnedBills: back,
    broughtFwd,
    schemes: schemeList,
    employees: await employees(db, empIds),
    items: await items(db, itemIds),
  };
}

// ─── an approved month ────────────────────────────────────────────────────────

type KeptEmp = Omit<EmpResult, 'rules'> & { id: string };
type KeptRule = Omit<RuleResult, 'docs'> & { id: string; monthEmpId: string };
type KeptDoc = RuleResult['docs'][number] & { ruleId: string };

/** The kept figures in the shape of a fresh sum. `bills`: also the bills, of one salesman or of all. */
export async function readApproved(
  db: Reader,
  a: ApprovalRow,
  bills: { empId: string | null } | null,
): Promise<EmpResult[]> {
  const year = Prisma.sql`${a.accYear}::bpchar`;
  const emps = await db.$queryRaw<KeptEmp[]>`
    SELECT cme_id AS id, cme_emp_id AS "empId", cme_emp_name AS name, cme_emp_branch_id AS "branchId",
           cme_bill_count AS "billCount", cme_sales AS sales, cme_returns AS returns, cme_earlier AS earlier,
           cme_commission AS commission, cme_brought_fwd AS "broughtFwd", cme_payable AS payable, cme_carry AS carry
      FROM sales.salesman_comm_month_emp
     WHERE cme_month_id = ${a.monthId}::uuid AND cme_acc_year = ${year} AND NOT cme_is_deleted
     ORDER BY cme_emp_name, cme_emp_id`;
  const rules = await db.$queryRaw<KeptRule[]>`
    SELECT r.cmr_id AS id, r.cmr_month_emp_id AS "monthEmpId", e.cme_emp_id AS "empId", r.cmr_scheme_id AS "schemeId",
           r.cmr_scheme_name AS "schemeName", r.cmr_rule_kind AS "ruleKind", r.cmr_target_id AS "targetId",
           r.cmr_target_name AS "targetName", r.cmr_target_type AS "targetType", r.cmr_unit_name AS "unitName",
           r.cmr_qty AS qty, r.cmr_amount AS amount, r.cmr_profit AS profit, n.no_cost AS "noCost", r.cmr_slab_from AS "slabFrom",
           r.cmr_slab_to AS "slabTo", r.cmr_comm_type AS "commType", r.cmr_rate AS rate,
           r.cmr_is_correction AS "isCorrection", r.cmr_commission AS commission
      FROM sales.salesman_comm_month_emp e
      JOIN sales.salesman_comm_month_rule r ON r.cmr_month_emp_id = e.cme_id AND r.cmr_acc_year = e.cme_acc_year AND NOT r.cmr_is_deleted
     CROSS JOIN LATERAL (SELECT COALESCE(sum(d.cmd_no_cost), 0) AS no_cost FROM sales.salesman_comm_month_doc d
                          WHERE d.cmd_month_rule_id = r.cmr_id AND d.cmd_acc_year = r.cmr_acc_year AND NOT d.cmd_is_deleted) n
     WHERE e.cme_month_id = ${a.monthId}::uuid AND e.cme_acc_year = ${year} AND NOT e.cme_is_deleted
     ORDER BY r.cmr_id`;
  const ruleIds = rules.filter((r) => !bills?.empId || r.empId === bills.empId).map((r) => r.id);
  const docs = !bills
    ? []
    : await db.$queryRaw<KeptDoc[]>`
    SELECT d.cmd_month_rule_id AS "ruleId", d.cmd_doc_type AS "docType", d.cmd_doc_id AS "docId", d.cmd_doc_acc_year AS "accYear",
           d.cmd_doc_refno AS refno, d.cmd_doc_date::text AS date, d.cmd_doc_branch_id AS "branchId", d.cmd_revision AS revision,
           d.cmd_kind AS kind, d.cmd_salesmen_count AS "salesmenCount", d.cmd_value AS value, d.cmd_qty AS qty,
           d.cmd_amount AS amount, d.cmd_profit AS profit, d.cmd_no_cost AS "noCost", d.cmd_commission AS commission
      FROM sales.salesman_comm_month_doc d
     WHERE d.cmd_month_rule_id = ${idsOf(ruleIds)} AND d.cmd_acc_year = ${year} AND NOT d.cmd_is_deleted
     ORDER BY d.cmd_doc_date, d.cmd_doc_refno, d.cmd_doc_id`;
  const docsOf = new Map<string, KeptDoc[]>();
  for (const d of docs) push(docsOf, d.ruleId, d);
  const rulesOf = new Map<string, KeptRule[]>();
  for (const r of rules) push(rulesOf, r.monthEmpId, r);
  return emps.map((e) => ({
    ...e,
    rules: (rulesOf.get(e.id) ?? []).map((r) => ({
      ...r,
      ruleKind: r.ruleKind as RuleKind,
      docs: docsOf.get(r.id) ?? [],
    })),
  }));
}

// ─── names ────────────────────────────────────────────────────────────────────

export interface PaperNames {
  customer: string | null;
  /** The bill a return is of. */
  ofBill: string | null;
  salesmen: string[];
}

/** Customer, bill number of a return, and today's salesmen of the papers on a list. */
export async function paperNames(
  db: Reader,
  docs: readonly { docType: DocType; docId: string; accYear: string }[],
): Promise<Map<string, PaperNames>> {
  const idOf = (type: DocType) => docs.filter((d) => d.docType === type);
  const years = (list: readonly { accYear: string }[]) =>
    yearsOf([...new Set(list.map((d) => d.accYear))]);
  const [bills, returns] = [idOf('BILL'), idOf('RETURN')];
  type Row = PaperNames & { id: string };
  const rows: Row[] = [];
  if (bills.length > 0) {
    rows.push(
      ...(await db.$queryRaw<Row[]>`
        SELECT sb_id AS id, sb_cust_name AS customer, NULL::text AS "ofBill", COALESCE(sb_salesman_id, '{}') AS salesmen
          FROM sales.sale_bill WHERE sb_id = ${idsOf(bills.map((d) => d.docId))} AND sb_acc_year = ${years(bills)}`),
    );
  }
  if (returns.length > 0) {
    // LEFT JOIN: a return need not name a bill.
    rows.push(
      ...(await db.$queryRaw<Row[]>`
        SELECT r.sr_id AS id, r.sr_cust_name AS customer,
               CASE WHEN r.sr_bill_id IS NOT NULL THEN COALESCE(r.sr_bill_refno, b.sb_bill_refno) END AS "ofBill",
               COALESCE(CASE WHEN r.sr_bill_id IS NULL THEN r.sr_salesman_id ELSE b.sb_salesman_id END, '{}') AS salesmen
          FROM sales.sale_return r
          LEFT JOIN sales.sale_bill b ON b.sb_id = r.sr_bill_id AND b.sb_acc_year = r.sr_bill_acc_year
         WHERE r.sr_id = ${idsOf(returns.map((d) => d.docId))} AND r.sr_acc_year = ${years(returns)}`),
    );
  }
  return new Map(rows.map((r) => [r.id, r]));
}

export interface EmployeeName {
  empId: string;
  name: string;
  code: string | null;
  branchId: string | null;
  branchName: string | null;
}

/** LEFT JOIN: an employee need not have a branch. */
export function companyEmployees(
  db: Reader,
  companyId: string,
  branchId: string | null,
): Promise<EmployeeName[]> {
  return db.$queryRaw<EmployeeName[]>`
    SELECT emp_id AS "empId", emp_name AS name, emp_code AS code, emp_branch_id AS "branchId", btrim(br_name) AS "branchName"
      FROM public.employee_master
      LEFT JOIN public.branch_master ON br_id = emp_branch_id
     WHERE emp_company_id = ${companyId}::uuid AND NOT emp_is_deleted
       ${branchId ? Prisma.sql`AND emp_branch_id = ${branchId}::uuid` : Prisma.empty}
     ORDER BY emp_name, emp_id`;
}

export interface CompanyFacts {
  name: string;
  /** The first day of the accounting year before `day`'s, or of the company's first year when that is later. */
  firstDay: string | null;
}

export async function companyFacts(
  db: Reader,
  companyId: string,
  day: string,
): Promise<CompanyFacts> {
  const [row] = await db.$queryRaw<CompanyFacts[]>`
    SELECT c.comp_name AS name,
           (SELECT min(f.fy_begin_date)::text FROM public.fiscal_years f
             WHERE f.comp_id = c.comp_id AND NOT f.is_deleted
               AND f.fy_end_date >= ${day}::date - interval '1 year') AS "firstDay"
      FROM public.companys c WHERE c.comp_id = ${companyId}::uuid`;
  return row ?? { name: '', firstDay: null };
}

export interface ShopState {
  branchId: string;
  name: string;
  lastBillDate: string | null;
  lastReceived: Date | null;
  billCount: number;
}

/**
 * Posted bills by shop: the last one up to the end of the month, and how many the month has. LEFT JOIN: a shop without a bill
 * is the very one to ask. A closed branch is listed only when it billed in the month.
 */
export function shopStates(
  db: Reader,
  companyId: string,
  from: string,
  to: string,
): Promise<ShopState[]> {
  const back = `${Number(from.slice(0, 4)) - 1}${from.slice(4)}`;
  return db.$queryRaw<ShopState[]>`
    WITH b AS (
      SELECT sb_branch_id AS id, max(sb_bill_date) AS last,
             max(sb_sync_date) FILTER (WHERE sb_bill_date >= ${from}::date) AS received,
             count(*) FILTER (WHERE sb_bill_date >= ${from}::date) AS n
        FROM sales.sale_bill
       WHERE sb_company_id = ${companyId}::uuid AND sb_acc_year = ${between(back, to)}
         AND sb_bill_date BETWEEN ${back}::date AND ${to}::date AND sb_status = 'POSTED' AND NOT sb_is_deleted
       GROUP BY 1)
    SELECT m.br_id AS "branchId", btrim(m.br_name) AS name, b.last::text AS "lastBillDate", b.received AS "lastReceived",
           COALESCE(b.n, 0)::int AS "billCount"
      FROM public.branch_master m
      LEFT JOIN b ON b.id = m.br_id
     WHERE m.br_comp_id = ${companyId}::uuid AND ((m.br_is_active AND NOT m.br_is_deleted) OR b.n > 0)
     ORDER BY btrim(m.br_name), m.br_id`;
}
