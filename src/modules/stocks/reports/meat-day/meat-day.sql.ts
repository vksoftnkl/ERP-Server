import { Prisma } from '@prisma/client';
import { accYearOf } from '../../../till/till-dates';
import { testDaysSql } from '../../stock-conversion/stock-cleaning.service';
import { birdArrivalsSql, IS_OUTWARD } from '../../stock-conversion/stock-conversion.gateway';
import { replacedVersionSql } from '../../stock-voucher/count-at-time';

/**
 * The Meat Day Report's SQL. Read-only. A fixed number of statements, whatever the period: nothing here runs per line, per day
 * or per item. Times cross as whole microseconds since 1970 (`...Us`): a JS Date would cut a movement's time to milliseconds,
 * and one saved in the same millisecond as its count would change sides.
 */
const US = (t: Prisma.Sql): Prisma.Sql => Prisma.sql`(EXTRACT(EPOCH FROM ${t}) * 1000000)::bigint`;
/** One bigint list per holding, each as its own text: a parameter list of lists. */
const lists = (all: readonly (readonly number[])[]): Prisma.Sql => Prisma.sql`${all.map((one) => `{${one.join(',')}}`)}::text[]`;

/** One live bird, or the bird with the ones made from it (meat shop step 8b). */
type Birds = string | readonly string[];
const idsOf = (b: Birds): string[] => (typeof b === 'string' ? [b] : [...b]);

export interface MeatDayScope {
  companyId: string;
  branchId: string;
}

/** The live birds of the company, by name (as MeatSheetService.items picks them), with the kg limits of the item card. */
export function birdsSql(companyId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT l.item_id AS "itemId", l.item_name_en AS "name", l.item_count_min_kg AS "minKg", l.item_count_max_kg AS "maxKg"
      FROM inventory.item_master l
     WHERE l.item_count_with_weight AND l.item_is_active AND NOT l.item_is_deleted AND l.item_stock_policy <> 'NO_STOCK'
       AND (l.item_company_id IS NULL OR l.item_company_id = ${companyId}::uuid)
     ORDER BY l.item_name_en, l.item_id`;
}

/**
 * The stocked items made from the bird: the count's own rule (MeatSheetService.items) and, whatever the recipe or the item card
 * says today, every item the branch has made from this bird: a recipe changed since must not take a meat out of old lines.
 * The same for an item of the recipe that is switched off since. Both only with a stock row at the branch.
 */
export function meatsSql(s: MeatDayScope, birdItemId: Birds): Prisma.Sql {
  return Prisma.sql`
    WITH recipe AS (
      SELECT DISTINCT r.iri_item_id AS id
        FROM inventory.item_recipe_input r
       WHERE r.iri_input_item_id = ANY(${idsOf(birdItemId)}::uuid[]) AND r.iri_is_active AND NOT r.iri_is_deleted),
    made AS MATERIALIZED (
      SELECT DISTINCT i.scvi_item_id AS id
        FROM stock.stock_conversion_input x
        JOIN stock.stock_conversion h ON h.scv_id = x.scvn_conversion_id AND h.scv_acc_year = x.scvn_acc_year
        JOIN stock.stock_conversion_item i ON i.scvi_conversion_id = h.scv_id AND i.scvi_acc_year = h.scv_acc_year AND NOT i.scvi_is_deleted
       WHERE x.scvn_input_item_id = ANY(${idsOf(birdItemId)}::uuid[]) AND x.scvn_company_id = ${s.companyId}::uuid AND x.scvn_branch_id = ${s.branchId}::uuid
         AND NOT x.scvn_is_deleted
         AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted)
    SELECT m.item_id AS "itemId", m.item_name_en AS "name"
      FROM inventory.item_master m
     WHERE m.item_id IN (SELECT id FROM recipe UNION SELECT id FROM made) AND NOT m.item_count_with_weight
       AND ((m.item_id IN (SELECT id FROM recipe) AND m.item_is_active AND NOT m.item_is_deleted AND m.item_stock_policy <> 'NO_STOCK'
             AND (m.item_company_id IS NULL OR m.item_company_id = ${s.companyId}::uuid))
            OR EXISTS (
              SELECT 1 FROM stock.stock_balance b
               WHERE b.sbl_company_id = ${s.companyId}::uuid AND b.sbl_branch_id = ${s.branchId}::uuid
                 AND b.sbl_item_id = m.item_id AND NOT b.sbl_is_deleted))
     ORDER BY m.item_name_en, m.item_id`;
}

export interface HoldingRow {
  itemId: string;
  godownId: string;
  godown: string;
  lotId: string;
}

/** Every saleable holding of the items, all godowns. DAMAGED stays out: a receipt's dead birds pass through it and leave. */
export function holdingsSql(s: MeatDayScope, itemIds: readonly string[]): Prisma.Sql {
  return Prisma.sql`
    SELECT b.sbl_item_id AS "itemId", b.sbl_godown_id AS "godownId", g.gdl_name AS "godown", b.sbl_lot_id AS "lotId"
      FROM stock.stock_balance b
      JOIN inventory.godown_locations g ON g.gdl_id = b.sbl_godown_id
     WHERE b.sbl_company_id = ${s.companyId}::uuid AND b.sbl_branch_id = ${s.branchId}::uuid
       AND b.sbl_item_id = ANY(${[...itemIds]}::uuid[]) AND b.sbl_bucket = 'SALEABLE' AND NOT b.sbl_is_deleted
     ORDER BY b.sbl_item_id, g.gdl_name, b.sbl_godown_id, b.sbl_lot_id`;
}

export interface CountRow {
  itemId: string;
  godownId: string;
  lotId: string;
  refno: string;
  docDate: string;
  /** null = a sheet saved without one. */
  shift: number | null;
  atUs: bigint;
  /** When the count was posted: a paper saved after it was not in its book. */
  savedUs: bigint;
  by: string | null;
  /** In the books: the shelf less customers' goods billed but not yet given. */
  kg: Prisma.Decimal;
  shelfKg: Prisma.Decimal;
  undeliveredKg: Prisma.Decimal;
  birds: number | null;
  rate: Prisma.Decimal;
}

/** What the counts are asked for: the time the shifts cover, and the same as business days. */
export interface CountsPeriod {
  startUs: number;
  endUs: number;
  from: string;
  to: string;
}

/**
 * The posted counts TAKEN in the period, the last one before it of each holding, and those only dated in it (to name them).
 * By time and not by the sheet's date: the two can be days apart.
 */
export function countsSql(s: MeatDayScope, itemIds: readonly string[], p: CountsPeriod): Prisma.Sql {
  const start = Prisma.sql`('epoch'::timestamptz + ${p.startUs}::bigint * interval '1 microsecond')`;
  const end = Prisma.sql`('epoch'::timestamptz + ${p.endUs}::bigint * interval '1 microsecond')`;
  return Prisma.sql`
    WITH c AS (
      SELECT i.svi_item_id, i.svi_godown_id, i.svi_lot_id, h.svh_id, h.svh_refno, h.svh_doc_date, h.svh_count_shift,
             h.svh_doc_datetime, h.svh_modified_on, h.svh_created_on, h.svh_created_by,
             SUM(i.svi_counted_qty) AS kg, SUM(COALESCE(i.svi_shelf_qty, i.svi_counted_qty)) AS shelf,
             SUM(CASE WHEN i.svi_shelf_qty IS NULL THEN 0 ELSE i.svi_undelivered_qty END) AS undelivered,
             SUM(i.svi_count)::int AS birds, MAX(i.svi_cost_rate_wot) AS rate
        FROM stock.stock_voucher_item i
        JOIN stock.stock_voucher h ON h.svh_id = i.svi_voucher_id AND h.svh_acc_year = i.svi_acc_year
       WHERE i.svi_company_id = ${s.companyId}::uuid AND i.svi_branch_id = ${s.branchId}::uuid
         AND i.svi_item_id = ANY(${[...itemIds]}::uuid[]) AND i.svi_bucket = 'SALEABLE' AND NOT i.svi_is_deleted
         AND i.svi_counted_qty IS NOT NULL
         AND h.svh_voucher_type = 'PHYSICAL' AND h.svh_status = 'POSTED' AND NOT h.svh_is_deleted
         AND (h.svh_doc_datetime < ${end} OR h.svh_doc_date BETWEEN ${p.from}::date AND ${p.to}::date)
       GROUP BY 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11),
    ranked AS (
      SELECT c.*, row_number() OVER (PARTITION BY svi_item_id, svi_godown_id, svi_lot_id, svh_doc_datetime < ${start}
                                         ORDER BY svh_doc_datetime DESC, svh_id DESC) AS rn
        FROM c)
    SELECT r.svi_item_id AS "itemId", r.svi_godown_id AS "godownId", r.svi_lot_id AS "lotId", r.svh_refno AS "refno",
           r.svh_doc_date::text AS "docDate", r.svh_count_shift::int AS "shift", ${US(Prisma.raw('r.svh_doc_datetime'))} AS "atUs",
           ${US(Prisma.raw('COALESCE(r.svh_modified_on, r.svh_created_on)'))} AS "savedUs",
           COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name) AS "by",
           r.kg AS "kg", r.shelf AS "shelfKg", r.undelivered AS "undeliveredKg", r.birds AS "birds", r.rate AS "rate"
      FROM ranked r
      /* LEFT: svh_created_by is free text, it may name no user */
      LEFT JOIN public.user_master u ON u.usr_id::text = r.svh_created_by
     WHERE r.svh_doc_datetime >= ${start} OR r.rn = 1 OR r.svh_doc_date BETWEEN ${p.from}::date AND ${p.to}::date
     ORDER BY r.svh_doc_datetime, r.svh_id`;
}

export interface MovementRow {
  /** Place in the holdings list, from 1. */
  h: number;
  /** Which shift, from 1: the movement lies after its cuts[n] and up to cuts[n + 1]. */
  n: number;
  txn: string;
  /** Between two godowns of this branch. */
  internal: boolean;
  /** REPACK: the conversion used the picked bird. */
  fromBird: boolean;
  /** Birds, and every item of the shift asked for in detail. null = many papers added up. */
  doc: string | null;
  kg: Prisma.Decimal;
  /** The time the paper counts from (its first version). */
  atUs: bigint;
  refno: string | null;
  partyId: string | null;
  postedUs: bigint;
  /** The papers saved after the count that changed the shift. */
  late: string[] | null;
}

export interface MovementInput {
  birdItemId: Birds;
  holdings: readonly HoldingRow[];
  /** One list per holding, all of one length, never falling: where the first shift starts, then where each one ends. */
  cuts: readonly (readonly number[])[];
  /** One list per holding, one entry per shift: when its count was saved; a time far ahead when there is none. */
  savedUs: readonly (readonly number[])[];
  /** The shift to give paper by paper, from 1; 0 = none. */
  detail: number;
}

/** The columns the look-ups below hand on. */
const LEDGER = Prisma.raw(
  ['txn_type', 'signed_base_qty', 'doc_datetime', 'posted_on', 'src_refno', 'party_id', 'src_doc_id', 'src_acc_year', 'company_id', 'branch_id', 'item_id', 'godown_id', 'lot_id', 'bucket', 'is_deleted']
    .map((c) => `d.sml_${c}`)
    .join(', '),
);
const VOUCHER = Prisma.raw(
  ['id', 'acc_year', 'voucher_type', 'status', 'branch_id', 'to_branch_id', 'link_src_doc_id', 'link_src_doc_type'].map((c) => `o.svh_${c}`).join(', '),
);

/**
 * What moved, per holding, shift and kind. A paper counts from the time of its FIRST version on that holding: the
 * same view of time as the count's own book (count-at-time.ts, earlierVersionSql), so report and count cannot disagree and an
 * amended bill stays in its shift. What a count posts itself is left out: that is the Short.
 *
 * Read by the paper's TIME, which no index leads with, and its date is no safe bound: a back-dated paper has a date far before its
 * time. So `days` lists every date the lot has papers of and `inside` looks into each one (ix_sml_lot: lot, date, time): exact
 * for any date, and only the period's own rows are read. A paper amended after the period is found through its replaced version,
 * which lies in it.
 *
 * OFFSET 0 keeps a look-up a look-up (one index probe a row). The planner guesses one row for most steps here, and joined
 * freely it read whole tables again for each row. For the same reason `timed` takes the first version as a window, not a join.
 */
export function movementsSql(s: MeatDayScope, m: MovementInput): Prisma.Sql {
  const shifts = m.savedUs[0].length;
  const row = Prisma.sql`p.h, l.sml_txn_type AS txn, l.sml_signed_base_qty AS kg, l.sml_doc_datetime AS at, ${US(Prisma.raw('l.sml_posted_on'))} AS posted_us,
             l.sml_src_refno AS refno, l.sml_party_id AS party,
             CASE WHEN v.svh_link_src_doc_type <> 'STOCK_VOUCHER' THEN COALESCE(v.svh_link_src_doc_id, l.sml_src_doc_id) ELSE l.sml_src_doc_id END AS doc,
             l.sml_txn_type IN ('TRANSFER_OUT', 'TRANSFER_IN') AND v.svh_voucher_type = 'TRANSFER_OUT'
               AND COALESCE(v.svh_to_branch_id, v.svh_branch_id) = v.svh_branch_id AS internal`;
  const moved = Prisma.sql`l.sml_company_id = ${s.companyId}::uuid AND l.sml_branch_id = ${s.branchId}::uuid
         AND l.sml_item_id = p.item AND l.sml_godown_id = p.godown AND l.sml_bucket = 'SALEABLE' AND NOT l.sml_is_deleted
         AND l.sml_txn_type NOT IN ('PHYSICAL_MINUS', 'PHYSICAL_PLUS')`;
  return Prisma.sql`
    WITH k AS MATERIALIZED (
      SELECT t.h::int AS h, t.item, t.godown, t.lot, t.cuts::bigint[] AS cuts, t.saved::bigint[] AS saved
        FROM unnest(${m.holdings.map((h) => h.itemId)}::uuid[], ${m.holdings.map((h) => h.godownId)}::uuid[], ${m.holdings.map((h) => h.lotId)}::uuid[],
                    ${lists(m.cuts)}, ${lists(m.savedUs)}) WITH ORDINALITY AS t(item, godown, lot, cuts, saved, h)),
    span AS MATERIALIZED (
      SELECT k.h, k.item, k.godown, k.lot, 'epoch'::timestamptz + k.cuts[1] * interval '1 microsecond' AS lo,
             'epoch'::timestamptz + k.cuts[${shifts + 1}::int] * interval '1 microsecond' AS hi
        FROM k),
    days AS MATERIALIZED (
      SELECT p.*, e.first_day + n.n AS day
        FROM span p
       CROSS JOIN LATERAL (SELECT MIN(l.sml_doc_date) AS first_day, MAX(l.sml_doc_date) AS last_day
                             FROM stock.stock_ledger l WHERE l.sml_lot_id = p.lot AND NOT l.sml_is_deleted) e
       CROSS JOIN LATERAL generate_series(0, e.last_day - e.first_day) AS n(n)),
    inside AS MATERIALIZED (
      SELECT ${row}, ${replacedVersionSql('v')} AS replaced
        FROM days p
       CROSS JOIN LATERAL (
             SELECT ${LEDGER}
               FROM stock.stock_ledger d
              WHERE d.sml_lot_id = p.lot AND d.sml_doc_date = p.day AND d.sml_doc_datetime > p.lo AND d.sml_doc_datetime <= p.hi
                AND NOT d.sml_is_deleted
             OFFSET 0) l
        /* LEFT: the source paper has no foreign key; a movement without one must still count */
        LEFT JOIN LATERAL (
             SELECT ${VOUCHER} FROM stock.stock_voucher o WHERE o.svh_id = l.sml_src_doc_id AND o.svh_acc_year = l.sml_src_acc_year OFFSET 0) v ON true
       WHERE ${moved}),
    amended_after AS MATERIALIZED (
      SELECT ${row}
        FROM (SELECT DISTINCT i.doc FROM inside i WHERE i.replaced) a
       CROSS JOIN LATERAL (
             SELECT ${VOUCHER} FROM stock.stock_voucher o WHERE o.svh_link_src_doc_id = a.doc AND NOT o.svh_is_deleted OFFSET 0) v
       CROSS JOIN LATERAL (
             SELECT ${LEDGER} FROM stock.stock_ledger d
              WHERE d.sml_src_doc_id = v.svh_id AND d.sml_src_acc_year = v.svh_acc_year AND NOT d.sml_is_deleted OFFSET 0) l
        JOIN span p ON p.lot = l.sml_lot_id AND l.sml_doc_datetime > p.hi
       WHERE ${moved}),
    r AS MATERIALIZED (
      SELECT i.h, i.txn, i.kg, i.at, i.posted_us, i.refno, i.party, i.doc, i.internal FROM inside i
      UNION ALL
      SELECT * FROM amended_after),
    versions AS MATERIALIZED (
      SELECT v.svh_id, v.svh_acc_year, d.doc
        FROM (SELECT DISTINCT r.doc FROM r) d
       CROSS JOIN LATERAL (
             SELECT o.svh_id, o.svh_acc_year FROM stock.stock_voucher o
              WHERE o.svh_link_src_doc_id = d.doc AND NOT o.svh_is_deleted AND ${replacedVersionSql('o')} OFFSET 0) v),
    first AS MATERIALIZED (
      SELECT p.h, o.doc, MIN(was.sml_doc_datetime) AS at
        FROM versions o
       CROSS JOIN LATERAL (
             SELECT ${LEDGER} FROM stock.stock_ledger d
              WHERE d.sml_src_doc_id = o.svh_id AND d.sml_src_acc_year = o.svh_acc_year AND NOT d.sml_is_deleted OFFSET 0) was
        JOIN span p ON p.item = was.sml_item_id AND p.godown = was.sml_godown_id AND p.lot = was.sml_lot_id
       WHERE was.sml_company_id = ${s.companyId}::uuid AND was.sml_branch_id = ${s.branchId}::uuid
         AND was.sml_bucket = 'SALEABLE' AND NOT was.sml_is_deleted
       GROUP BY 1, 2),
    timed AS (
      SELECT u.*, MIN(u.at) FILTER (WHERE u.is_first) OVER (PARTITION BY u.h, u.doc) AS first_at
        FROM (SELECT r.h, r.txn, r.kg, r.at, r.posted_us, r.refno, r.party, r.doc, r.internal, false AS is_first FROM r
              UNION ALL
              SELECT f.h, NULL, 0, f.at, 0, NULL, NULL, f.doc, NULL, true FROM first f) u),
    placed AS (
      SELECT t.*, ${US(Prisma.raw('LEAST(t.at, t.first_at)'))} AS eff_us FROM timed t WHERE NOT t.is_first),
    slotted AS MATERIALIZED (
      SELECT p.h, c.n, p.txn, p.internal, p.doc, p.kg, p.eff_us, p.refno, p.party, p.posted_us, c.is_late, c.by_paper
        FROM placed p
       /* OFFSET 0: the long lists are read in place and not carried along with every movement */
       CROSS JOIN LATERAL (
             SELECT x.n, p.posted_us > x.saved[x.n] AS is_late, x.item = ANY(${idsOf(m.birdItemId)}::uuid[]) OR x.n = ${m.detail}::int AS by_paper
               FROM (SELECT k.item, k.saved, width_bucket(p.eff_us - 1, k.cuts) AS n FROM k WHERE k.h = p.h OFFSET 0) x
             OFFSET 0) c
       WHERE c.n BETWEEN 1 AND ${shifts}::int),
    cleaned AS MATERIALIZED (
      SELECT DISTINCT x.scvn_conversion_id AS doc
        FROM stock.stock_conversion_input x
       WHERE x.scvn_input_item_id = ANY(${idsOf(m.birdItemId)}::uuid[]) AND x.scvn_company_id = ${s.companyId}::uuid AND x.scvn_branch_id = ${s.branchId}::uuid
         AND NOT x.scvn_is_deleted),
    /* paper by paper only where a paper is asked for: birds, the shift in detail, papers saved after the count */
    papers AS (
      SELECT h, n, txn, COALESCE(internal, false) AS internal, by_paper, txn IN ('REPACK_IN', 'REPACK_OUT') AND doc IN (SELECT c.doc FROM cleaned c) AS from_bird,
             CASE WHEN by_paper OR is_late THEN doc END AS doc, SUM(kg) AS kg, MIN(eff_us) AS at_us, MAX(refno) AS refno,
             MAX(party::text) AS party, MAX(posted_us) AS posted_us, COALESCE(SUM(kg) FILTER (WHERE is_late), 0) AS late_kg
        FROM slotted
       GROUP BY 1, 2, 3, 4, 5, 6, 7)
    SELECT p.h, p.n, p.txn AS "txn", p.internal AS "internal", p.from_bird AS "fromBird", CASE WHEN p.by_paper THEN p.doc END AS "doc",
           SUM(p.kg) AS "kg", MIN(p.at_us) AS "atUs", MAX(p.refno) AS "refno", MAX(p.party) AS "partyId", MAX(p.posted_us) AS "postedUs",
           array_agg(DISTINCT p.doc) FILTER (WHERE p.late_kg <> 0) AS "late"
      FROM papers p
     WHERE p.kg <> 0 OR p.late_kg <> 0
     GROUP BY 1, 2, 3, 4, 5, 6
     ORDER BY 1, 2, 3, 6`;
}

export interface BirdCountRow {
  doc: string;
  /** Absent = the one bird asked for. */
  itemId?: string;
  birds: number;
  /** The kg those birds came with; null = the whole paper. */
  kg: Prisma.Decimal | null;
  /** The paper is a Shop inward: one bird into another. */
  inward?: boolean;
  /** Of those, birds brought back: the cutting item into its store bird. */
  outward?: boolean;
  /** Inward: its birds x the kg a bird of the item they came from, at the time; null = no receipt yet. */
  averageKg?: Prisma.Decimal | null;
}

/**
 * The number of birds the papers themselves carry: arrived alive, cleaned, moved to the cutting item, dead. Papers without one
 * are absent. A receipt's received count and kg are its LIVE birds; the dead ones stand beside them (damaged) and are not taken
 * off again. A Shop inward or outward stands under BOTH its items with the same birds and kg, and only there.
 */
export function birdCountsSql(birdItemId: Birds, docs: readonly string[]): Prisma.Sql {
  const ids = Prisma.sql`ANY(${[...docs]}::uuid[])`;
  const birds = Prisma.sql`ANY(${idsOf(birdItemId)}::uuid[])`;
  const inward = Prisma.sql`
      FROM stock.stock_conversion_item i
      JOIN inventory.item_master m ON m.item_id = i.scvi_item_id AND m.item_count_with_weight
     WHERE i.scvi_conversion_id = x.scvn_conversion_id AND i.scvi_acc_year = x.scvn_acc_year AND NOT i.scvi_is_deleted`;
  return Prisma.sql`
    SELECT l.gri_grn_id AS "doc", l.gri_item_id AS "itemId", SUM(l.gri_received_count)::int AS "birds",
           SUM(l.gri_received_qty * l.gri_to_base_factor) AS "kg",
           false AS "inward", NULL::numeric AS "averageKg", false AS "outward"
      FROM purchase.pur_grn_item l
     WHERE l.gri_grn_id = ${ids} AND l.gri_item_id = ${birds} AND l.gri_received_count IS NOT NULL AND NOT l.gri_is_deleted
     GROUP BY 1, 2
    UNION ALL
    SELECT l.pii_pi_id, l.pii_item_id, SUM(l.pii_received_count)::int,
           SUM(l.pii_received_qty * l.pii_to_base_factor),
           false, NULL::numeric, false
      FROM purchase.pur_invoice_item l
     WHERE l.pii_pi_id = ${ids} AND l.pii_item_id = ${birds} AND l.pii_received_count IS NOT NULL AND NOT l.pii_is_deleted
     GROUP BY 1, 2
    UNION ALL
    SELECT x.scvn_conversion_id, x.scvn_input_item_id, SUM(x.scvn_count)::int, NULL::numeric, false, NULL::numeric, false
      FROM stock.stock_conversion_input x
     WHERE x.scvn_conversion_id = ${ids} AND x.scvn_input_item_id = ${birds} AND x.scvn_count IS NOT NULL AND NOT x.scvn_is_deleted
       AND NOT EXISTS (SELECT 1 ${inward})
     GROUP BY 1, 2
    UNION ALL
    SELECT x.scvn_conversion_id, side.item, x.scvn_count, made.kg, true, ROUND(x.scvn_count * x.scvn_qty_per_count, 3), ${IS_OUTWARD}
      FROM stock.stock_conversion_input x
      JOIN stock.stock_conversion h ON h.scv_id = x.scvn_conversion_id AND h.scv_acc_year = x.scvn_acc_year
     CROSS JOIN LATERAL (SELECT i.scvi_item_id AS item, i.scvi_qty AS kg ${inward}) made
     CROSS JOIN LATERAL (VALUES (x.scvn_input_item_id), (made.item)) AS side(item)
     WHERE x.scvn_conversion_id = ${ids} AND side.item = ${birds} AND x.scvn_count IS NOT NULL AND NOT x.scvn_is_deleted
    UNION ALL
    SELECT i.svi_voucher_id, i.svi_item_id, SUM(i.svi_count)::int, NULL::numeric, false, NULL::numeric, false
      FROM stock.stock_voucher_item i
     WHERE i.svi_voucher_id = ${ids} AND i.svi_item_id = ${birds} AND i.svi_count IS NOT NULL AND i.svi_bucket = 'SALEABLE'
       AND NOT i.svi_is_deleted
     GROUP BY 1, 2`;
}

export interface ArrivalRow {
  /** Absent = the bird of the report. */
  itemId?: string;
  docDate: string;
  perCount: Prisma.Decimal;
}

/**
 * Kg a bird of every receipt of the last two years up to the day, oldest first. `cutting` = the birds made from another one:
 * their Shop inwards are what brings them in.
 */
export function arrivalsSql(s: MeatDayScope, birdItemId: string, onDate: string, years: readonly string[], cutting: readonly string[] = []): Prisma.Sql {
  const inwards = cutting.length ? { made: Prisma.sql`i.scvi_item_id = ANY(${[...cutting]}::uuid[])` } : null;
  return Prisma.sql`
    SELECT a.item_id AS "itemId", a.doc_date::text AS "docDate", a.kg / a.birds AS "perCount"
      FROM (${birdArrivalsSql({ ...s, onDate }, [birdItemId, ...cutting], years, inwards)}) a
     WHERE a.kg > 0
     ORDER BY a.doc_date, a.at`;
}

export interface BirdPair {
  fromItemId: string;
  toItemId: string;
}

/**
 * Which live bird is made from which other live bird (meat shop step 8b): the recipe of today, and what this branch has moved
 * with a Shop inward, so that a recipe changed since does not take the cutting area out of old lines.
 */
export function birdPairsSql(s: MeatDayScope): Prisma.Sql {
  return Prisma.sql`
    WITH live AS MATERIALIZED (SELECT m.item_id AS id FROM inventory.item_master m WHERE m.item_count_with_weight)
    SELECT r.iri_input_item_id AS "fromItemId", r.iri_item_id AS "toItemId"
      FROM inventory.item_recipe_input r
      JOIN live f ON f.id = r.iri_input_item_id
      JOIN live t ON t.id = r.iri_item_id
     WHERE r.iri_is_active AND NOT r.iri_is_deleted
    UNION
    SELECT x.scvn_input_item_id, i.scvi_item_id
      FROM stock.stock_conversion h
      JOIN stock.stock_conversion_item i ON i.scvi_conversion_id = h.scv_id AND i.scvi_acc_year = h.scv_acc_year AND NOT i.scvi_is_deleted
      JOIN live t ON t.id = i.scvi_item_id
      JOIN stock.stock_conversion_input x ON x.scvn_conversion_id = h.scv_id AND x.scvn_acc_year = h.scv_acc_year AND NOT x.scvn_is_deleted
      JOIN live f ON f.id = x.scvn_input_item_id
     WHERE h.scv_company_id = ${s.companyId}::uuid AND h.scv_branch_id = ${s.branchId}::uuid
       AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted AND NOT ${IS_OUTWARD}
     ORDER BY 1, 2`;
}

/** Which cleanings the test figures are made of: the birds' of the business days from..to, without the Shop inwards. */
export function testDaysOf(s: MeatDayScope, birds: readonly string[], from: string, to: string): { scope: MeatDayScope & { years: string[] }; on: Prisma.Sql; cleaning: Prisma.Sql } {
  const ids = Prisma.sql`ANY(${[...birds]}::uuid[])`;
  return {
    scope: { ...s, years: [...new Set([accYearOf(from), accYearOf(to)])] },
    on: Prisma.sql`h.scv_doc_date BETWEEN ${from}::date AND ${to}::date`,
    cleaning: Prisma.sql`n.scvn_input_item_id = ${ids} AND NOT EXISTS (
               SELECT 1 FROM stock.stock_conversion_item b
                WHERE b.scvi_conversion_id = h.scv_id AND b.scvi_acc_year = h.scv_acc_year AND b.scvi_item_id = ${ids} AND NOT b.scvi_is_deleted)`,
  };
}

/** The test averages of the business days from..to, and the other cleanings of those days, per day and bird. */
export function testsSql(s: MeatDayScope, birds: readonly string[], from: string, to: string): Prisma.Sql {
  const { scope, on, cleaning } = testDaysOf(s, birds, from, to);
  return testDaysSql(scope, on, cleaning);
}

export function partiesSql(ids: readonly string[]): Prisma.Sql {
  return Prisma.sql`SELECT p.led_id AS "id", p.led_name AS "name" FROM accounts.acc_ledger_master p WHERE p.led_id = ANY(${[...ids]}::uuid[])`;
}
