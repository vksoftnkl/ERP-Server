import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { effectivePolicyLateral } from '../stock-voucher/stock-voucher-posting.helper';
import { SHOP_OUTWARD_LINE } from './stock-conversion.constants';
import { D, type Dec } from './stock-conversion.rules';

/**
 * Kit phase 1 B1 — every statement Stock Conversion reads, in one class (as ItemRecipeGateway holds
 * the Made from tab's). Read-only; each takes the caller's client so a post reads inside its own
 * transaction what it is about to judge. Quantities are base units, costs WITHOUT GST.
 */
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;

const unique = (ids: readonly (string | null | undefined)[]): string[] => [
  ...new Set(ids.filter((id): id is string => !!id)),
];

/** The Make h is a Shop outward: birds back from the cutting item to the store item. */
export const IS_OUTWARD = Prisma.sql`EXISTS (
                       SELECT 1 FROM stock.stock_conversion_use w
                        WHERE w.scvu_conversion_id = h.scv_id AND w.scvu_acc_year = h.scv_acc_year AND w.scvu_recipe_line_no = ${SHOP_OUTWARD_LINE}::int
                          AND NOT w.scvu_is_deleted)`;

/**
 * Every posted receipt of these live birds at the branch up to the day: item_id, kg, birds (both of the ones that arrived ALIVE),
 * refno, doc_date, at. The last of them gives "kg a bird" (lastArrivals; the Meat Day Report reads them all at once).
 *
 * `inwards` (meat shop step 8b) = which of them are MADE from another live bird, as a condition on "i.scvi_item_id": their posted
 * Shop inwards bring them in as well, with the kg of the scale. Only the made side: the bird it came from arrived by its own
 * receipt. A test average's inward is left out (three picked birds do not say what the others weigh), and so is a Shop outward
 * (birds that were here already). `before` = the time of the entry that asks: an inward made later is not its birds.
 */
export function birdArrivalsSql(
  s: { companyId: string; branchId: string; onDate: string },
  list: readonly string[],
  years: readonly string[],
  inwards: { made: Prisma.Sql; before?: Date } | null = null,
): Prisma.Sql {
  const shopInwards = inwards
    ? Prisma.sql`
              UNION ALL
              SELECT i.scvi_item_id, i.scvi_qty, x.scvn_count, h.scv_refno, h.scv_doc_date, h.scv_doc_datetime
                FROM stock.stock_conversion h
                JOIN stock.stock_conversion_item i ON i.scvi_conversion_id = h.scv_id AND i.scvi_acc_year = h.scv_acc_year AND NOT i.scvi_is_deleted
                JOIN stock.stock_conversion_input x ON x.scvn_conversion_id = h.scv_id AND x.scvn_acc_year = h.scv_acc_year
                 AND x.scvn_count > 0 AND NOT x.scvn_is_deleted
               WHERE i.scvi_item_id = ANY(${[...list]}::uuid[]) AND ${inwards.made} AND h.scv_acc_year = ANY(${[...years]}::bpchar[])
                 AND h.scv_company_id = ${s.companyId}::uuid AND h.scv_branch_id = ${s.branchId}::uuid
                 AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted AND NOT h.scv_is_test AND h.scv_doc_date <= ${s.onDate}::date
                 AND NOT ${IS_OUTWARD}
                 ${inwards.before ? Prisma.sql`AND h.scv_doc_datetime <= ${inwards.before}::timestamptz` : Prisma.empty}`
    : Prisma.empty;
  return Prisma.sql`SELECT l.gri_item_id AS item_id, l.gri_received_qty * l.gri_to_base_factor AS kg, l.gri_received_count AS birds,
                     h.grn_refno AS refno, h.grn_doc_date AS doc_date, h.grn_doc_datetime AS at
                FROM purchase.pur_grn_item l
                JOIN purchase.pur_grn h ON h.grn_id = l.gri_grn_id AND h.grn_acc_year = l.gri_acc_year
               WHERE l.gri_item_id = ANY(${[...list]}::uuid[]) AND l.gri_acc_year = ANY(${[...years]}::bpchar[])
                 AND l.gri_received_count > 0 AND NOT l.gri_is_deleted
                 AND h.grn_company_id = ${s.companyId}::uuid AND h.grn_branch_id = ${s.branchId}::uuid
                 AND h.grn_status = 'POSTED' AND NOT h.grn_is_deleted AND h.grn_doc_date <= ${s.onDate}::date
              UNION ALL
              SELECT l.pii_item_id, l.pii_received_qty * l.pii_to_base_factor, l.pii_received_count,
                     h.pi_refno, h.pi_doc_date, h.pi_doc_datetime
                FROM purchase.pur_invoice_item l
                JOIN purchase.pur_invoice h ON h.pi_id = l.pii_pi_id AND h.pi_acc_year = l.pii_acc_year
               WHERE l.pii_item_id = ANY(${[...list]}::uuid[]) AND l.pii_acc_year = ANY(${[...years]}::bpchar[])
                 AND l.pii_received_count > 0 AND NOT l.pii_is_deleted
                 AND h.pi_company_id = ${s.companyId}::uuid AND h.pi_branch_id = ${s.branchId}::uuid
                 AND h.pi_status = 'POSTED' AND NOT h.pi_is_deleted AND h.pi_doc_date <= ${s.onDate}::date${shopInwards}`;
}

/** A recipe row taken out since counts too: the inwards made with it are still there. */
const MADE_FROM_LIVE = Prisma.sql`i.scvi_item_id IN (
                       SELECT r.iri_item_id FROM inventory.item_recipe_input r
                         JOIN inventory.item_master f ON f.item_id = r.iri_input_item_id AND f.item_count_with_weight)`;

/** What the entry needs of an item (made, input, scrap or broken). */
export interface ScvItemFact {
  itemId: string;
  itemName: string;
  itemCode: string | null;
  companyId: string | null;
  isService: boolean;
  isActive: boolean;
  isDeleted: boolean;
  stockPolicy: string;
  isPackOfInput: boolean;
  packingCharge: Dec;
  isScrap: boolean;
  scrapRate: Dec | null;
  scrapOfItemId: string | null;
  expiryDays: number | null;
  sticker: boolean;
  /** inventory.item_unit_conversion of the base unit (the lines' uom). */
  baseUomId: string | null;
  baseUnitName: string | null;
  /** The Big unit's factor to the base (N4), null when the item has none. */
  bigFactor: Dec | null;
  recipeRowCount: number;
  /** item_count_with_weight (live birds): the entry asks how many went in. */
  countWithWeight: boolean;
  /** The item's kg-per-count limits, null = none. */
  countMinKg: Dec | null;
  countMaxKg: Dec | null;
}

/** The last posted receipt of an item counted with weight: what one of them weighed on arrival. */
export interface ScvArrival {
  perCount: Dec;
  refno: string;
  docDate: string;
}

/** The effective stock track policy of an item at a branch on a day. */
export interface ScvPolicy {
  issueStrategy: string;
  valuation: string;
  allowNegative: string;
  tracksAny: boolean;
}

/** One SALEABLE holding an input may be picked from, in strategy order. */
export interface ScvHolding {
  lotId: string;
  batchNo: string | null;
  expiryDate: string | null;
  available: Dec;
  onHand: Dec;
  lotRateWot: Dec | null;
  avgRateWot: Dec | null;
}

export interface ScvLotFact {
  lotId: string;
  itemId: string;
  batchNo: string | null;
  expiryDate: string | null;
  mfgDate: string | null;
  mrp: Dec | null;
  salePrice: Dec | null;
  serialNo: string | null;
  supplierId: string | null;
}

/** The base-unit price line in force today at the branch (branch line before the chain one). */
export interface ScvPriceLine {
  itemId: string;
  ipmId: string;
  uomId: string;
  branchId: string | null;
  mrp: Dec | null;
  bucketMrp: Dec | null;
  maxPrice: Dec | null;
  prices: [Dec, Dec, Dec, Dec];
  pricesWot: [Dec, Dec, Dec, Dec];
  markups: [Dec, Dec, Dec, Dec];
  cost: Dec;
  costWot: Dec;
  minPrice: Dec | null;
  roundOff: Dec | null;
  profitType: string | null;
}

/** One ledger row of a shadow voucher, forward and live. */
export interface ScvLedgerSplit {
  lineNo: number;
  splitNo: number;
  lotId: string | null;
  batchNo: string | null;
  expiryDate: string | null;
  qty: Dec;
  rateWot: Dec;
  valueWot: Dec;
}

/** A posted Make of the branch that made a lot (a Break's source). */
export interface ScvSourceMake {
  scvId: string;
  accYear: string;
  refno: string;
  docDate: string;
  outSvhId: string | null;
  lineId: string;
  lineNo: number;
  qty: Dec;
  costRate: Dec;
}

export interface ScvSourceUse {
  inputItemId: string;
  per1: Dec;
  outLineNo: number | null;
  recipeLineNo: number;
}

@Injectable()
export class StockConversionGateway {
  async items(client: Client, ids: readonly string[]): Promise<Map<string, ScvItemFact>> {
    const list = unique(ids);
    if (!list.length) return new Map();
    const rows = await client.$queryRaw<
      Array<Omit<ScvItemFact, 'packingCharge' | 'scrapRate' | 'bigFactor' | 'countMinKg' | 'countMaxKg'> & {
        countMinKg: Prisma.Decimal | null;
        countMaxKg: Prisma.Decimal | null;
        packingCharge: Prisma.Decimal;
        scrapRate: Prisma.Decimal | null;
        bigFactor: Prisma.Decimal | null;
      }>
    >`
      SELECT i.item_id                 AS "itemId",
             i.item_name_en            AS "itemName",
             i.item_code               AS "itemCode",
             i.item_company_id         AS "companyId",
             i.item_is_service         AS "isService",
             i.item_is_active          AS "isActive",
             i.item_is_deleted         AS "isDeleted",
             i.item_stock_policy       AS "stockPolicy",
             i.item_is_pack_of_input   AS "isPackOfInput",
             i.item_packing_charge     AS "packingCharge",
             i.item_is_scrap           AS "isScrap",
             i.item_scrap_rate         AS "scrapRate",
             i.item_scrap_of_item_id   AS "scrapOfItemId",
             NULLIF(i.item_expiry_days, 0)::int AS "expiryDays",
             COALESCE(i.item_barcode_sticker, false) AS "sticker",
             base.iuc_id               AS "baseUomId",
             u.unit_name               AS "baseUnitName",
             big.iuc_to_base_factor    AS "bigFactor",
             COALESCE(r.n, 0)::int     AS "recipeRowCount",
             i.item_count_with_weight  AS "countWithWeight",
             i.item_count_min_kg       AS "countMinKg",
             i.item_count_max_kg       AS "countMaxKg"
        FROM inventory.item_master i
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
        LEFT JOIN LATERAL (SELECT c.iuc_id FROM inventory.item_unit_conversion c
                            WHERE c.iuc_item_id = i.item_id AND c.iuc_is_base_unit AND NOT c.iuc_is_deleted
                            ORDER BY c.iuc_unit_slno NULLS LAST, c.iuc_id LIMIT 1) base ON true
        LEFT JOIN LATERAL (SELECT c.iuc_to_base_factor FROM inventory.item_unit_conversion c
                            WHERE c.iuc_item_id = i.item_id AND c.iuc_is_big_unit AND NOT c.iuc_is_deleted
                              AND c.iuc_is_active AND c.iuc_to_base_factor > 1
                            ORDER BY c.iuc_to_base_factor DESC LIMIT 1) big ON true
        LEFT JOIN LATERAL (SELECT count(*) AS n FROM inventory.item_recipe_input x
                            WHERE x.iri_item_id = i.item_id AND NOT x.iri_is_deleted AND x.iri_is_active) r ON true
       WHERE i.item_id = ANY(${list}::uuid[])`;
    return new Map(
      rows.map((r) => [
        r.itemId,
        {
          ...r,
          packingCharge: D(r.packingCharge),
          scrapRate: r.scrapRate === null ? null : D(r.scrapRate),
          bigFactor: r.bigFactor === null ? null : D(r.bigFactor),
          countMinKg: r.countMinKg === null ? null : D(r.countMinKg),
          countMaxKg: r.countMaxKg === null ? null : D(r.countMaxKg),
        },
      ]),
    );
  }

  /**
   * Meat shop step 4: per item, the kg a bird of its last POSTED receipt at this branch up to the day (a GRN or a
   * purchase bill keyed with birds; the kg and birds that arrived alive). This accounting year and the one before, so
   * the first cleaning of April still finds March's load. A bird made from another live bird (the cutting item): its last
   * Shop inward up to `before`, or now.
   */
  async lastArrivals(
    client: Client,
    s: { companyId: string; branchId: string; accYear: string; onDate: string; before?: Date },
    ids: readonly string[],
  ): Promise<Map<string, ScvArrival>> {
    const list = unique(ids);
    if (!list.length) return new Map();
    const from = Number(s.accYear.slice(0, 4));
    const years = [`${from - 1}-${from}`, s.accYear.trim()];
    const rows = await client.$queryRaw<Array<{ itemId: string; perCount: Prisma.Decimal; refno: string; docDate: string }>>`
      SELECT DISTINCT ON (a.item_id) a.item_id AS "itemId", a.kg / a.birds AS "perCount", a.refno, a.doc_date::text AS "docDate"
        FROM (${birdArrivalsSql(s, list, years, { made: MADE_FROM_LIVE, before: s.before })}) a
       WHERE a.kg > 0
       ORDER BY a.item_id, a.doc_date DESC, a.at DESC`;
    return new Map(rows.map((r) => [r.itemId, { perCount: D(r.perCount).toDecimalPlaces(6), refno: r.refno, docDate: r.docDate }]));
  }

  /** The effective policy of each item at the branch on the day (one resolver: effectivePolicyLateral). */
  async policies(
    client: Client,
    scope: { companyId: string; branchId: string; onDate: string },
    ids: readonly string[],
  ): Promise<Map<string, ScvPolicy>> {
    const list = unique(ids);
    if (!list.length) return new Map();
    const rows = await client.$queryRaw<
      Array<{ itemId: string; issueStrategy: string; valuation: string; allowNegative: string; tracksAny: boolean }>
    >`
      SELECT itm.item_id AS "itemId",
             upper(COALESCE(stp.stp_issue_strategy, 'FEFO')) AS "issueStrategy",
             COALESCE(stp.stp_valuation_method, 'WAVG') AS "valuation",
             COALESCE(stp.stp_allow_negative, 'ALLOW') AS "allowNegative",
             (COALESCE(stp.stp_track_batch, false) OR COALESCE(stp.stp_track_mrp, false)
              OR COALESCE(stp.stp_track_sale_price, false) OR COALESCE(stp.stp_track_expiry, false)
              OR COALESCE(stp.stp_track_serial, false) OR COALESCE(stp.stp_track_supplier, false)) AS "tracksAny"
        FROM inventory.item_master itm
        ${effectivePolicyLateral({
          companyId: Prisma.sql`${scope.companyId}::uuid`,
          branchId: Prisma.sql`${scope.branchId}::uuid`,
          itemId: Prisma.raw('itm.item_id'),
          itemGroupId: Prisma.raw('itm.item_group_id'),
          onDate: Prisma.sql`${scope.onDate}::date`,
        })}
       WHERE itm.item_id = ANY(${list}::uuid[])`;
    return new Map(rows.map((r) => [r.itemId, r]));
  }

  /**
   * The SALEABLE holdings of an item in a godown with stock to give, in the order the stock
   * engine's pick takes them (pickIssueLots: FEFO expiry then first-in, FIFO, LIFO), each with the
   * cost it would be relieved at: its lot's own rate at the branch, and the branch average.
   */
  async holdings(
    client: Client,
    scope: { companyId: string; branchId: string; godownId: string; itemId: string; strategy: string },
  ): Promise<ScvHolding[]> {
    const order =
      scope.strategy === 'LIFO'
        ? Prisma.sql`b.sbl_first_in_date DESC NULLS LAST, slt.slt_created_on DESC`
        : scope.strategy === 'FIFO'
          ? Prisma.sql`b.sbl_first_in_date ASC NULLS LAST, slt.slt_created_on ASC`
          : Prisma.sql`slt.slt_expiry_date ASC NULLS LAST, b.sbl_first_in_date ASC NULLS LAST, slt.slt_created_on ASC`;
    const rows = await client.$queryRaw<
      Array<{
        lotId: string;
        batchNo: string | null;
        expiryDate: string | null;
        available: Prisma.Decimal;
        onHand: Prisma.Decimal;
        lotRateWot: Prisma.Decimal | null;
        avgRateWot: Prisma.Decimal | null;
      }>
    >`
      SELECT b.sbl_lot_id              AS "lotId",
             slt.slt_batch_no          AS "batchNo",
             slt.slt_expiry_date::text AS "expiryDate",
             b.sbl_available_qty       AS "available",
             b.sbl_on_hand_qty         AS "onHand",
             lc.rate_wot               AS "lotRateWot",
             CASE WHEN NULLIF(sic.sic_avg_cost_rate, 0) IS NOT NULL
                  THEN NULLIF(GREATEST(sic.sic_avg_cost_rate_wot, 0), 0) END AS "avgRateWot"
        FROM stock.stock_balance b
        JOIN stock.stock_lot slt ON slt.slt_id = b.sbl_lot_id AND slt.slt_is_deleted = false
        LEFT JOIN stock.stock_item_cost sic
               ON sic.sic_company_id = b.sbl_company_id AND sic.sic_branch_id = b.sbl_branch_id
              AND sic.sic_item_id = b.sbl_item_id AND sic.sic_is_deleted = false
        LEFT JOIN LATERAL (
              SELECT CASE WHEN NULLIF(MAX(x.sbl_avg_cost_rate), 0) IS NOT NULL
                          THEN NULLIF(GREATEST(MAX(x.sbl_avg_cost_rate_wot), 0), 0) END AS rate_wot
                FROM stock.stock_balance x
               WHERE x.sbl_company_id = b.sbl_company_id AND x.sbl_branch_id = b.sbl_branch_id
                 AND x.sbl_item_id = b.sbl_item_id AND x.sbl_lot_id = b.sbl_lot_id
                 AND x.sbl_is_deleted = false) lc ON true
       WHERE b.sbl_company_id = ${scope.companyId}::uuid
         AND b.sbl_branch_id  = ${scope.branchId}::uuid
         AND b.sbl_godown_id  = ${scope.godownId}::uuid
         AND b.sbl_item_id    = ${scope.itemId}::uuid
         AND b.sbl_bucket     = 'SALEABLE'
         AND b.sbl_is_deleted = false
         AND b.sbl_available_qty > 0
         AND slt.slt_status IN ('ACTIVE', 'CLOSED')
       ORDER BY ${order}`;
    return rows.map((r) => ({
      ...r,
      available: D(r.available),
      onHand: D(r.onHand),
      lotRateWot: r.lotRateWot === null ? null : D(r.lotRateWot),
      avgRateWot: r.avgRateWot === null ? null : D(r.avgRateWot),
    }));
  }

  /** The branch's average cost w/o GST of each item (stock_item_cost), null when none. */
  async avgRates(client: Client, scope: { companyId: string; branchId: string }, ids: readonly string[]): Promise<Map<string, Dec>> {
    const list = unique(ids);
    if (!list.length) return new Map();
    const rows = await client.$queryRaw<Array<{ itemId: string; rate: Prisma.Decimal | null }>>`
      SELECT sic.sic_item_id AS "itemId",
             CASE WHEN NULLIF(sic.sic_avg_cost_rate, 0) IS NOT NULL
                  THEN NULLIF(GREATEST(sic.sic_avg_cost_rate_wot, 0), 0) END AS "rate"
        FROM stock.stock_item_cost sic
       WHERE sic.sic_company_id = ${scope.companyId}::uuid AND sic.sic_branch_id = ${scope.branchId}::uuid
         AND sic.sic_item_id = ANY(${list}::uuid[]) AND sic.sic_is_deleted = false`;
    return new Map(rows.filter((r) => r.rate !== null).map((r) => [r.itemId, D(r.rate)]));
  }

  /** A lot's own cost w/o GST at the branch (LOT_ACTUAL), null when none. */
  async lotRate(client: Client, scope: { companyId: string; branchId: string; itemId: string; lotId: string }): Promise<Dec | null> {
    const [row] = await client.$queryRaw<Array<{ rate: Prisma.Decimal | null }>>`
      SELECT CASE WHEN NULLIF(MAX(x.sbl_avg_cost_rate), 0) IS NOT NULL
                  THEN NULLIF(GREATEST(MAX(x.sbl_avg_cost_rate_wot), 0), 0) END AS "rate"
        FROM stock.stock_balance x
       WHERE x.sbl_company_id = ${scope.companyId}::uuid AND x.sbl_branch_id = ${scope.branchId}::uuid
         AND x.sbl_item_id = ${scope.itemId}::uuid AND x.sbl_lot_id = ${scope.lotId}::uuid
         AND x.sbl_is_deleted = false`;
    return row?.rate === null || row?.rate === undefined ? null : D(row.rate);
  }

  /**
   * SALEABLE on hand per (item, godown) at the branch, base unit. With `usableOn` (a Make's inputs,
   * fix batch U1) the lots that expired before that day are left out: what a Make may take.
   */
  async onHand(
    client: Client,
    scope: { companyId: string; branchId: string; usableOn?: string },
    itemIds: readonly string[],
  ): Promise<(itemId: string, godownId: string | null) => Dec> {
    const list = unique(itemIds);
    const usable = scope.usableOn
      ? Prisma.sql`AND NOT EXISTS (SELECT 1 FROM stock.stock_lot slt
                                    WHERE slt.slt_id = b.sbl_lot_id AND slt.slt_expiry_date < ${scope.usableOn}::date)`
      : Prisma.empty;
    const rows = list.length
      ? await client.$queryRaw<Array<{ itemId: string; godownId: string; qty: Prisma.Decimal }>>`
          SELECT b.sbl_item_id AS "itemId", b.sbl_godown_id AS "godownId", SUM(b.sbl_on_hand_qty) AS "qty"
            FROM stock.stock_balance b
           WHERE b.sbl_company_id = ${scope.companyId}::uuid
             AND b.sbl_branch_id  = ${scope.branchId}::uuid
             AND b.sbl_item_id = ANY(${list}::uuid[])
             AND b.sbl_is_deleted = false
             AND b.sbl_bucket = 'SALEABLE'
             ${usable}
           GROUP BY b.sbl_item_id, b.sbl_godown_id`
      : [];
    const by = new Map(rows.map((r) => [`${r.itemId}|${r.godownId}`, D(r.qty)]));
    return (itemId, godownId) => (godownId ? (by.get(`${itemId}|${godownId}`) ?? D(0)) : D(0));
  }

  /** On hand of one lot of an item in a godown and bucket. */
  async lotOnHand(
    client: Client,
    scope: { companyId: string; branchId: string; godownId: string; itemId: string; lotId: string; bucket: string },
  ): Promise<Dec> {
    const [row] = await client.$queryRaw<Array<{ qty: Prisma.Decimal | null }>>`
      SELECT SUM(b.sbl_on_hand_qty) AS "qty"
        FROM stock.stock_balance b
       WHERE b.sbl_company_id = ${scope.companyId}::uuid AND b.sbl_branch_id = ${scope.branchId}::uuid
         AND b.sbl_godown_id = ${scope.godownId}::uuid AND b.sbl_item_id = ${scope.itemId}::uuid
         AND b.sbl_lot_id = ${scope.lotId}::uuid AND b.sbl_bucket = ${scope.bucket}
         AND b.sbl_is_deleted = false`;
    return D(row?.qty);
  }

  async lots(client: Client, ids: readonly string[]): Promise<Map<string, ScvLotFact>> {
    const list = unique(ids);
    if (!list.length) return new Map();
    const rows = await client.$queryRaw<
      Array<Omit<ScvLotFact, 'mrp' | 'salePrice'> & { mrp: Prisma.Decimal | null; salePrice: Prisma.Decimal | null }>
    >`
      SELECT slt_id AS "lotId", slt_item_id AS "itemId", slt_batch_no AS "batchNo",
             slt_expiry_date::text AS "expiryDate", slt_mfg_date::text AS "mfgDate",
             slt_mrp AS "mrp", slt_sale_price AS "salePrice", slt_serial_no AS "serialNo",
             slt_supplier_id AS "supplierId"
        FROM stock.stock_lot WHERE slt_id = ANY(${list}::uuid[])`;
    return new Map(
      rows.map((r) => [r.lotId, { ...r, mrp: r.mrp === null ? null : D(r.mrp), salePrice: r.salePrice === null ? null : D(r.salePrice) }]),
    );
  }

  /**
   * Each item's base-unit price line in force today at the branch: an MRP item's newest MRP line,
   * the headline before a "sold at" line, the branch's own before the All branches one, the
   * company's before a shared one (ItemRecipeGateway.baseLineCosts's order), with every figure a
   * Q4 write copies.
   */
  async priceLines(
    client: Client,
    scope: { companyId: string; branchId: string },
    ids: readonly string[],
  ): Promise<Map<string, ScvPriceLine>> {
    const list = unique(ids);
    if (!list.length) return new Map();
    const rows = await client.$queryRaw<Array<Record<string, unknown>>>`
      WITH base AS (
        SELECT DISTINCT ON (c.iuc_item_id) c.iuc_item_id AS item_id, c.iuc_id
          FROM inventory.item_unit_conversion c
         WHERE c.iuc_item_id = ANY(${list}::uuid[]) AND c.iuc_is_base_unit = true AND c.iuc_is_deleted = false
         ORDER BY c.iuc_item_id, c.iuc_unit_slno NULLS LAST, c.iuc_id
      ), lines AS (
        SELECT b.item_id, b.iuc_id, p.*
          FROM base b
          JOIN inventory.item_price_master p ON p.ipm_item_id = b.item_id AND p.ipm_uc_unit_id = b.iuc_id
         WHERE p.ipm_is_deleted = false
           AND CURRENT_DATE BETWEEN p.ipm_effective_from AND p.ipm_effective_to
           AND (p.ipm_company_id IS NULL OR p.ipm_company_id = ${scope.companyId}::uuid)
           AND (p.ipm_branch_id  IS NULL OR p.ipm_branch_id  = ${scope.branchId}::uuid)
      ), newest AS (
        SELECT DISTINCT ON (item_id) item_id, ipm_bucket_mrp AS mrp
          FROM lines WHERE ipm_bucket_mrp IS NOT NULL
         ORDER BY item_id, ipm_effective_from DESC, ipm_created_on DESC
      )
      SELECT DISTINCT ON (l.item_id)
             l.item_id AS "itemId", l.ipm_id AS "ipmId", l.iuc_id AS "uomId", l.ipm_branch_id AS "branchId",
             COALESCE(l.ipm_bucket_mrp, NULLIF(l.ipm_max_price, 0)) AS "mrp", l.ipm_bucket_mrp AS "bucketMrp",
             l.ipm_max_price AS "maxPrice",
             l.ipm_sales_price_a AS "pa", l.ipm_sales_price_b AS "pb", l.ipm_sales_price_c AS "pc", l.ipm_sales_price_d AS "pd",
             l.ipm_price_a_wot AS "wa", l.ipm_price_b_wot AS "wb", l.ipm_price_c_wot AS "wc", l.ipm_price_d_wot AS "wd",
             l.ipm_price_a_markup_perc AS "ma", l.ipm_price_b_markup_perc AS "mb",
             l.ipm_price_c_markup_perc AS "mc", l.ipm_price_d_markup_perc AS "md",
             l.ipm_cost_price AS "cost", l.ipm_cost_wot AS "costWot", l.ipm_min_price AS "minPrice",
             l.ipm_round_off AS "roundOff", l.ipm_profit_type AS "profitType"
        FROM lines l
        LEFT JOIN newest n ON n.item_id = l.item_id
       ORDER BY l.item_id,
                (l.ipm_bucket_mrp IS NOT DISTINCT FROM n.mrp) DESC,
                (l.ipm_bucket_sp IS NULL) DESC,
                (l.ipm_branch_id IS NULL),
                (l.ipm_company_id IS NULL),
                l.ipm_effective_from DESC,
                l.ipm_created_on DESC`;
    const dn = (v: unknown) => (v === null || v === undefined ? null : D(v as Prisma.Decimal.Value));
    const d0 = (v: unknown) => D((v ?? 0) as Prisma.Decimal.Value);
    return new Map(
      rows.map((r) => [
        r.itemId as string,
        {
          itemId: r.itemId as string,
          ipmId: r.ipmId as string,
          uomId: r.uomId as string,
          branchId: (r.branchId as string | null) ?? null,
          mrp: dn(r.mrp),
          bucketMrp: dn(r.bucketMrp),
          maxPrice: dn(r.maxPrice),
          prices: [d0(r.pa), d0(r.pb), d0(r.pc), d0(r.pd)],
          pricesWot: [d0(r.wa), d0(r.wb), d0(r.wc), d0(r.wd)],
          markups: [d0(r.ma), d0(r.mb), d0(r.mc), d0(r.md)],
          cost: d0(r.cost),
          costWot: d0(r.costWot),
          minPrice: dn(r.minPrice),
          roundOff: dn(r.roundOff),
          profitType: (r.profitType as string | null) ?? null,
        },
      ]),
    );
  }

  /** The live, forward ledger rows of a shadow voucher, per line and split (the lots it moved). */
  async ledgerSplits(client: Client, svhId: string, accYear: string): Promise<ScvLedgerSplit[]> {
    const rows = await client.$queryRaw<
      Array<{
        lineNo: number;
        splitNo: number;
        lotId: string | null;
        batchNo: string | null;
        expiryDate: string | null;
        qty: Prisma.Decimal;
        rateWot: Prisma.Decimal;
        valueWot: Prisma.Decimal;
      }>
    >`
      SELECT sml.sml_line_no AS "lineNo", sml.sml_split_no AS "splitNo", sml.sml_lot_id AS "lotId",
             slt.slt_batch_no AS "batchNo", slt.slt_expiry_date::text AS "expiryDate",
             (sml.sml_base_qty + sml.sml_free_base_qty) AS "qty",
             sml.sml_cost_rate_wot AS "rateWot", sml.sml_cost_value_wot AS "valueWot"
        FROM stock.stock_ledger sml
        LEFT JOIN stock.stock_lot slt ON slt.slt_id = sml.sml_lot_id
       WHERE sml.sml_src_doc_id = ${svhId}::uuid AND sml.sml_acc_year = ${accYear}::bpchar
         AND sml.sml_is_deleted = false AND sml.sml_is_reversal = false
       ORDER BY sml.sml_line_no, sml.sml_split_no`;
    return rows.map((r) => ({ ...r, lineNo: Number(r.lineNo), splitNo: Number(r.splitNo), qty: D(r.qty), rateWot: D(r.rateWot), valueWot: D(r.valueWot) }));
  }

  /** A shadow voucher's lines: the lot each landed in (svi_lot_id), by line. */
  async voucherLineLots(client: Client, svhId: string, accYear: string): Promise<Map<number, string | null>> {
    const rows = await client.$queryRaw<Array<{ lineNo: number; lotId: string | null }>>`
      SELECT svi_line_no AS "lineNo", MIN(svi_lot_id::text)::uuid AS "lotId"
        FROM stock.stock_voucher_item
       WHERE svi_voucher_id = ${svhId}::uuid AND svi_acc_year = ${accYear}::bpchar AND svi_is_deleted = false
       GROUP BY svi_line_no`;
    return new Map(rows.map((r) => [Number(r.lineNo), r.lotId]));
  }

  /** Plan §11.3 item 1: the latest POSTED Make of THIS branch whose line made the lot. */
  async sourceMake(
    client: Client,
    scope: { companyId: string; branchId: string; itemId: string; lotId: string },
  ): Promise<ScvSourceMake | null> {
    const [row] = await client.$queryRaw<
      Array<Omit<ScvSourceMake, 'qty' | 'costRate'> & { qty: Prisma.Decimal; costRate: Prisma.Decimal }>
    >`
      SELECT h.scv_id AS "scvId", btrim(h.scv_acc_year) AS "accYear", h.scv_refno AS "refno",
             h.scv_doc_date::text AS "docDate", h.scv_out_svh_id AS "outSvhId",
             x.scvi_id AS "lineId", x.scvi_line_no AS "lineNo", x.scvi_qty AS "qty", x.scvi_cost_rate AS "costRate"
        FROM stock.stock_conversion_item x
        JOIN stock.stock_conversion h ON h.scv_id = x.scvi_conversion_id AND h.scv_acc_year = x.scvi_acc_year
       WHERE x.scvi_lot_id = ${scope.lotId}::uuid
         AND x.scvi_item_id = ${scope.itemId}::uuid
         AND x.scvi_is_deleted = false
         AND h.scv_mode = 'MAKE'
         AND h.scv_status = 'POSTED'
         AND h.scv_is_deleted = false
         AND h.scv_company_id = ${scope.companyId}::uuid
         AND h.scv_branch_id = ${scope.branchId}::uuid
       ORDER BY h.scv_doc_date DESC, h.scv_doc_datetime DESC, h.scv_id DESC
       LIMIT 1`;
    return row ? { ...row, lineNo: Number(row.lineNo), qty: D(row.qty), costRate: D(row.costRate) } : null;
  }

  async sourceUses(client: Client, scvId: string, accYear: string, itemLineNo: number): Promise<ScvSourceUse[]> {
    const rows = await client.$queryRaw<
      Array<{ inputItemId: string; per1: Prisma.Decimal; outLineNo: number | null; recipeLineNo: number }>
    >`
      SELECT scvu_input_item_id AS "inputItemId", scvu_qty_per_1 AS "per1", scvu_out_line_no AS "outLineNo",
             scvu_recipe_line_no AS "recipeLineNo"
        FROM stock.stock_conversion_use
       WHERE scvu_conversion_id = ${scvId}::uuid AND scvu_acc_year = ${accYear}::bpchar
         AND scvu_item_line_no = ${itemLineNo} AND scvu_is_deleted = false
       ORDER BY scvu_recipe_line_no, scvu_out_line_no`;
    return rows.map((r) => ({ ...r, per1: D(r.per1), outLineNo: r.outLineNo === null ? null : Number(r.outLineNo), recipeLineNo: Number(r.recipeLineNo) }));
  }

  /** Names for the answer: godowns, employees, devices, users. */
  async names(
    client: Client,
    ids: { godowns?: readonly string[]; employees?: readonly string[]; devices?: readonly string[] },
  ): Promise<{ godown: Map<string, { name: string; branchId: string; live: boolean }>; employee: Map<string, string>; device: Map<string, string> }> {
    const g = unique(ids.godowns ?? []);
    const e = unique(ids.employees ?? []);
    const d = unique(ids.devices ?? []);
    const [gr, er, dr] = await Promise.all([
      g.length
        ? client.$queryRaw<Array<{ id: string; name: string; branchId: string; live: boolean }>>`
            SELECT gdl_id AS "id", gdl_name AS "name", gdl_branch_id AS "branchId",
                   (gdl_is_deleted = false AND gdl_is_active) AS "live"
              FROM inventory.godown_locations WHERE gdl_id = ANY(${g}::uuid[])`
        : Promise.resolve([]),
      e.length
        ? client.$queryRaw<Array<{ id: string; name: string }>>`
            SELECT emp_id AS "id", emp_name AS "name" FROM public.employee_master WHERE emp_id = ANY(${e}::uuid[])`
        : Promise.resolve([]),
      d.length
        ? client.$queryRaw<Array<{ id: string; name: string }>>`
            SELECT dev_id AS "id", COALESCE(dev_code, '') AS "name" FROM fixed.device_master WHERE dev_id = ANY(${d}::uuid[])`
        : Promise.resolve([]),
    ]);
    return {
      godown: new Map(gr.map((r) => [r.id, { name: r.name, branchId: r.branchId, live: r.live }])),
      employee: new Map(er.map((r) => [r.id, r.name])),
      device: new Map(dr.map((r) => [r.id, r.name])),
    };
  }

  /** An employee's name and company (review N5: the packer must be of the entry's company); null when none. */
  async employee(client: Client, empId: string): Promise<{ name: string; companyId: string | null } | null> {
    const [row] = await client.$queryRaw<Array<{ name: string; companyId: string | null }>>`
      SELECT emp_name AS "name", emp_company_id AS "companyId" FROM public.employee_master WHERE emp_id = ${empId}::uuid`;
    return row ?? null;
  }

  /** accounts.acc_voucher_types id by code (a sequence value; never hard-coded). */
  async voucherTypeId(client: Client, code: string): Promise<number | null> {
    const [row] = await client.$queryRaw<Array<{ id: number }>>`
      SELECT vchr_type_id AS "id" FROM accounts.acc_voucher_types
       WHERE vchr_type_code = ${code} AND vchr_is_active LIMIT 1`;
    return row ? Number(row.id) : null;
  }

  /** Branch of a company? (body company + branch must agree). */
  async branchOfCompany(client: Client, companyId: string, branchId: string): Promise<boolean> {
    const [row] = await client.$queryRaw<Array<{ ok: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM public.branch_master WHERE br_id = ${branchId}::uuid AND br_comp_id = ${companyId}::uuid) AS "ok"`;
    return row?.ok === true;
  }
}
