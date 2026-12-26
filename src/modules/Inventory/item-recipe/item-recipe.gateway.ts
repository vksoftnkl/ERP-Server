import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Kit phase 1 A — every statement the Made from tab reads, in one class (as PriceBucketGateway
 * holds menu 30's). Read-only: the writes are ItemRecipeService's (Prisma, in the card save's
 * transaction). Every reader takes the caller's client, so the card save reads inside its own
 * transaction what it is about to judge.
 *
 * Quantities are the stock ledger's base unit; costs are WITHOUT GST (the footing, plan §4.1):
 * `ipm_cost_wot` only. No stock cost is read here — that is stock-cost.reader.ts's, and the kit's
 * recipe cost is built from LINE costs (RP3).
 */
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** One live recipe row of a made item, with its input's name and base unit. */
export interface RecipeRowRecord {
  iriId: string;
  /** The made item. */
  itemId: string;
  lineNo: number;
  choiceNo: number;
  inputItemId: string;
  qty: Prisma.Decimal;
  lossPct: Prisma.Decimal;
  inputName: string;
  inputBaseUnitId: string | null;
  inputBaseUnitName: string | null;
  inputBaseUnitUqc: string | null;
}

/** What the tab needs of an item (a made item or an input). */
export interface RecipeItemRecord {
  itemId: string;
  itemName: string;
  itemCompanyId: string | null;
  isService: boolean;
  isActive: boolean;
  isDeleted: boolean;
  stockPolicy: string;
  isPackOfInput: boolean;
  packingCharge: Prisma.Decimal;
  baseUnitId: string | null;
  baseUnitName: string | null;
  baseUnitUqc: string | null;
  /** Distinct live recipe lines (0 = no recipe). */
  recipeLineCount: number;
  /** Live recipe rows, "or" rows included. */
  recipeRowCount: number;
}

/** The base-unit price line that gives an item its line cost at a scope. */
export interface BaseLineCostRecord {
  itemId: string;
  ipmId: string;
  /** ipm_cost_wot above 0, else null ("no line cost"). */
  costWot: Prisma.Decimal | null;
  mrp: Prisma.Decimal | null;
  branchId: string | null;
}

/** A made item whose live recipe names an input ("Used in"). */
export interface RecipeUserRecord {
  inputItemId: string;
  itemId: string;
  itemName: string;
  lineNo: number;
  choiceNo: number;
  /** The row is the first choice (lowest choice number) of its line. */
  isFirstChoice: boolean;
  qtyPer1: Prisma.Decimal;
  isPackOfInput: boolean;
  stockPolicy: string;
  isActive: boolean;
  baseUnitId: string | null;
  baseUnitName: string | null;
}

export interface BulkGodownRecord {
  ibgId: string;
  itemId: string;
  branchId: string;
  branchName: string | null;
  godownId: string;
  godownName: string | null;
  /** The godown is live, active and of the row's branch. */
  godownOk: boolean;
}

export interface GodownRecord {
  godownId: string;
  godownName: string;
  branchId: string;
  branchName: string | null;
  /** Not deleted and active. */
  isLive: boolean;
}

export interface BranchRecord {
  branchId: string;
  branchName: string;
  companyId: string | null;
  defaultGodownId: string | null;
  defaultGodownName: string | null;
}

@Injectable()
export class ItemRecipeGateway {
  /** The live recipe rows of these made items, in line / choice order. */
  async recipeRows(client: Client, itemIds: readonly string[]): Promise<RecipeRowRecord[]> {
    const ids = unique(itemIds);
    if (!ids.length) return [];
    return client.$queryRaw<RecipeRowRecord[]>`
      SELECT r.iri_id                AS "iriId",
             r.iri_item_id           AS "itemId",
             r.iri_line_no           AS "lineNo",
             r.iri_choice_no::int    AS "choiceNo",
             r.iri_input_item_id     AS "inputItemId",
             r.iri_qty               AS "qty",
             r.iri_loss_pct          AS "lossPct",
             i.item_name_en          AS "inputName",
             i.item_base_unit_id     AS "inputBaseUnitId",
             u.unit_name             AS "inputBaseUnitName",
             u.unit_uqc              AS "inputBaseUnitUqc"
        FROM inventory.item_recipe_input r
        JOIN inventory.item_master i ON i.item_id = r.iri_input_item_id
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
       WHERE r.iri_item_id = ANY(${ids}::uuid[])
         AND r.iri_is_deleted = false
         AND r.iri_is_active = true
       ORDER BY r.iri_item_id, r.iri_line_no, r.iri_choice_no, r.iri_created_on, r.iri_id`;
  }

  /** The tab's facts of these items, whether live or not (the caller judges). */
  async items(client: Client, itemIds: readonly string[]): Promise<Map<string, RecipeItemRecord>> {
    const ids = unique(itemIds);
    if (!ids.length) return new Map();
    const rows = await client.$queryRaw<RecipeItemRecord[]>`
      SELECT i.item_id                       AS "itemId",
             i.item_name_en                  AS "itemName",
             i.item_company_id               AS "itemCompanyId",
             i.item_is_service               AS "isService",
             i.item_is_active                AS "isActive",
             i.item_is_deleted               AS "isDeleted",
             i.item_stock_policy             AS "stockPolicy",
             i.item_is_pack_of_input         AS "isPackOfInput",
             i.item_packing_charge           AS "packingCharge",
             i.item_base_unit_id             AS "baseUnitId",
             u.unit_name                     AS "baseUnitName",
             u.unit_uqc                      AS "baseUnitUqc",
             COALESCE(r.lines, 0)::int       AS "recipeLineCount",
             COALESCE(r.rows_n, 0)::int      AS "recipeRowCount"
        FROM inventory.item_master i
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
        LEFT JOIN LATERAL (
              SELECT count(DISTINCT x.iri_line_no) AS lines, count(*) AS rows_n
                FROM inventory.item_recipe_input x
               WHERE x.iri_item_id = i.item_id
                 AND x.iri_is_deleted = false
                 AND x.iri_is_active = true) r ON true
       WHERE i.item_id = ANY(${ids}::uuid[])`;
    return new Map(rows.map((row) => [row.itemId, row]));
  }

  /**
   * What each item's stock costs at a branch today, w/o GST per its base unit (the average the
   * stock engine keeps). An item never costed there is absent.
   */
  async stockCosts(
    client: Client,
    scope: { companyId: string; branchId: string },
    itemIds: readonly string[],
  ): Promise<Map<string, Prisma.Decimal>> {
    const ids = unique(itemIds);
    if (!ids.length) return new Map();
    const rows = await client.$queryRaw<{ itemId: string; costWot: Prisma.Decimal }[]>`
      SELECT sic_item_id AS "itemId", sic_avg_cost_rate_wot AS "costWot"
        FROM stock.stock_item_cost
       WHERE sic_company_id = ${scope.companyId}::uuid
         AND sic_branch_id = ${scope.branchId}::uuid
         AND sic_item_id = ANY(${ids}::uuid[])
         AND sic_is_deleted = false AND sic_avg_cost_rate_wot > 0`;
    return new Map(rows.map((r) => [r.itemId, r.costWot]));
  }

  /**
   * Each item's LINE cost w/o GST per its base unit at a scope (plan §4.2): its base-unit price
   * line in force today (CURRENT_DATE, the database's day), of the caller's company or shared,
   * of the caller's branch or All branches. Which line, in order:
   *   1. an MRP item: the line of its NEWEST MRP (RP9) — the MRP of the latest line (effective
   *      from, then created);
   *   2. else the headline (no MRP / sale-price bucket), before a "sold at" line;
   *   3. the branch's own line before the All branches one, the company's before a shared one;
   *   4. the latest.
   * A branchId (companyId) of null reads All branches (shared) lines only: the recipe cost of an
   * All branches line is worked from its inputs' All branches lines. `ipm_cost_wot` of 0 or
   * below is "no line cost" (null), as the stock engine reads a 0 cost as not stated.
   */
  async baseLineCosts(
    client: Client,
    scope: { companyId: string | null; branchId: string | null },
    itemIds: readonly string[],
  ): Promise<Map<string, BaseLineCostRecord>> {
    const ids = unique(itemIds);
    if (!ids.length) return new Map();
    const rows = await client.$queryRaw<BaseLineCostRecord[]>`
      WITH base AS (
        SELECT DISTINCT ON (c.iuc_item_id) c.iuc_item_id AS item_id, c.iuc_id
          FROM inventory.item_unit_conversion c
         WHERE c.iuc_item_id = ANY(${ids}::uuid[])
           AND c.iuc_is_base_unit = true
           AND c.iuc_is_deleted = false
         ORDER BY c.iuc_item_id, c.iuc_unit_slno NULLS LAST, c.iuc_id
      ), lines AS (
        SELECT b.item_id, p.ipm_id, p.ipm_cost_wot, p.ipm_bucket_mrp, p.ipm_bucket_sp,
               p.ipm_branch_id, p.ipm_company_id, p.ipm_effective_from, p.ipm_created_on
          FROM base b
          JOIN inventory.item_price_master p
            ON p.ipm_item_id = b.item_id AND p.ipm_uc_unit_id = b.iuc_id
         WHERE p.ipm_is_deleted = false
           AND CURRENT_DATE BETWEEN p.ipm_effective_from AND p.ipm_effective_to
           AND (p.ipm_company_id IS NULL OR p.ipm_company_id = ${scope.companyId}::uuid)
           AND (p.ipm_branch_id  IS NULL OR p.ipm_branch_id  = ${scope.branchId}::uuid)
      ), newest AS (
        SELECT DISTINCT ON (item_id) item_id, ipm_bucket_mrp AS mrp
          FROM lines
         WHERE ipm_bucket_mrp IS NOT NULL
         ORDER BY item_id, ipm_effective_from DESC, ipm_created_on DESC
      )
      SELECT DISTINCT ON (l.item_id)
             l.item_id                                            AS "itemId",
             l.ipm_id                                             AS "ipmId",
             CASE WHEN l.ipm_cost_wot > 0 THEN l.ipm_cost_wot END AS "costWot",
             l.ipm_bucket_mrp                                     AS "mrp",
             l.ipm_branch_id                                      AS "branchId"
        FROM lines l
        LEFT JOIN newest n ON n.item_id = l.item_id
       ORDER BY l.item_id,
                (l.ipm_bucket_mrp IS NOT DISTINCT FROM n.mrp) DESC,
                (l.ipm_bucket_sp IS NULL) DESC,
                (l.ipm_branch_id IS NULL),
                (l.ipm_company_id IS NULL),
                l.ipm_effective_from DESC,
                l.ipm_created_on DESC`;
    return new Map(rows.map((row) => [row.itemId, row]));
  }

  /**
   * SALEABLE stock on hand at a branch, base unit: per item and godown (the "Stock there" of a
   * Taken from godown) and per item over every godown (the family's loose qty, "On shelf").
   */
  async saleableStock(
    client: Client,
    scope: { companyId: string; branchId: string },
    itemIds: readonly string[],
  ): Promise<{
    at(itemId: string, godownId: string | null): Prisma.Decimal;
    total(itemId: string): Prisma.Decimal;
  }> {
    const ids = unique(itemIds);
    const rows = ids.length
      ? await client.$queryRaw<Array<{ itemId: string; godownId: string; qty: Prisma.Decimal }>>`
          SELECT b.sbl_item_id AS "itemId", b.sbl_godown_id AS "godownId", SUM(b.sbl_on_hand_qty) AS "qty"
            FROM stock.stock_balance b
           WHERE b.sbl_company_id = ${scope.companyId}::uuid
             AND b.sbl_branch_id  = ${scope.branchId}::uuid
             AND b.sbl_item_id = ANY(${ids}::uuid[])
             AND b.sbl_is_deleted = false
             AND b.sbl_bucket = 'SALEABLE'
           GROUP BY b.sbl_item_id, b.sbl_godown_id`
      : [];
    const byPair = new Map<string, Prisma.Decimal>();
    const byItem = new Map<string, Prisma.Decimal>();
    for (const row of rows) {
      const qty = new Prisma.Decimal(row.qty ?? 0);
      byPair.set(`${row.itemId}|${row.godownId}`, qty);
      byItem.set(row.itemId, (byItem.get(row.itemId) ?? new Prisma.Decimal(0)).plus(qty));
    }
    const zero = new Prisma.Decimal(0);
    return {
      at: (itemId, godownId) => (godownId ? (byPair.get(`${itemId}|${godownId}`) ?? zero) : zero),
      total: (itemId) => byItem.get(itemId) ?? zero,
    };
  }

  /** The first branch (by name) where the item has stock on hand, any bucket; null when none. */
  async stockAnywhere(
    client: Client,
    itemId: string,
  ): Promise<{ branchId: string; branchName: string; qty: Prisma.Decimal } | null> {
    const [row] = await client.$queryRaw<
      Array<{ branchId: string; branchName: string; qty: Prisma.Decimal }>
    >`
      SELECT b.sbl_branch_id AS "branchId", br.br_name AS "branchName", SUM(b.sbl_on_hand_qty) AS "qty"
        FROM stock.stock_balance b
        JOIN public.branch_master br ON br.br_id = b.sbl_branch_id
       WHERE b.sbl_item_id = ${itemId}::uuid
         AND b.sbl_is_deleted = false
       GROUP BY b.sbl_branch_id, br.br_name
      HAVING SUM(b.sbl_on_hand_qty) <> 0
       ORDER BY br.br_name
       LIMIT 1`;
    return row ?? null;
  }

  /**
   * The live made items whose live recipe names these inputs (any line, any choice): "Used in",
   * the bulk test (a pack uses it), the family and the one-level checks.
   */
  async usersOf(client: Client, inputIds: readonly string[]): Promise<RecipeUserRecord[]> {
    const ids = unique(inputIds);
    if (!ids.length) return [];
    return client.$queryRaw<RecipeUserRecord[]>`
      SELECT r.iri_input_item_id          AS "inputItemId",
             r.iri_item_id                AS "itemId",
             m.item_name_en               AS "itemName",
             r.iri_line_no                AS "lineNo",
             r.iri_choice_no::int         AS "choiceNo",
             r.iri_choice_no = (SELECT min(x.iri_choice_no)
                                  FROM inventory.item_recipe_input x
                                 WHERE x.iri_item_id = r.iri_item_id
                                   AND x.iri_line_no = r.iri_line_no
                                   AND x.iri_is_deleted = false
                                   AND x.iri_is_active = true) AS "isFirstChoice",
             r.iri_qty                    AS "qtyPer1",
             m.item_is_pack_of_input      AS "isPackOfInput",
             m.item_stock_policy          AS "stockPolicy",
             m.item_is_active             AS "isActive",
             m.item_base_unit_id          AS "baseUnitId",
             u.unit_name                  AS "baseUnitName"
        FROM inventory.item_recipe_input r
        JOIN inventory.item_master m ON m.item_id = r.iri_item_id AND m.item_is_deleted = false
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = m.item_base_unit_id
       WHERE r.iri_input_item_id = ANY(${ids}::uuid[])
         AND r.iri_is_deleted = false
         AND r.iri_is_active = true
       ORDER BY m.item_name_en, r.iri_item_id, r.iri_line_no, r.iri_choice_no`;
  }

  /** The live bulk godown rows of these items; one branch only when branchId is given. */
  async bulkGodowns(
    client: Client,
    itemIds: readonly string[],
    branchId: string | null = null,
  ): Promise<BulkGodownRecord[]> {
    const ids = unique(itemIds);
    if (!ids.length) return [];
    return client.$queryRaw<BulkGodownRecord[]>`
      SELECT g.ibg_id          AS "ibgId",
             g.ibg_item_id     AS "itemId",
             g.ibg_branch_id   AS "branchId",
             br.br_name        AS "branchName",
             g.ibg_godown_id   AS "godownId",
             gd.gdl_name       AS "godownName",
             (gd.gdl_branch_id = g.ibg_branch_id
              AND gd.gdl_is_deleted = false
              AND gd.gdl_is_active = true) AS "godownOk"
        FROM inventory.item_bulk_godown g
        LEFT JOIN public.branch_master br ON br.br_id = g.ibg_branch_id
        LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = g.ibg_godown_id
       WHERE g.ibg_item_id = ANY(${ids}::uuid[])
         AND g.ibg_is_deleted = false
         AND (${branchId}::uuid IS NULL OR g.ibg_branch_id = ${branchId}::uuid)
       ORDER BY br.br_name, g.ibg_branch_id`;
  }

  /** Godowns by id, live or not, with their branch. */
  async godowns(client: Client, godownIds: readonly string[]): Promise<Map<string, GodownRecord>> {
    const ids = unique(godownIds);
    if (!ids.length) return new Map();
    const rows = await client.$queryRaw<GodownRecord[]>`
      SELECT g.gdl_id        AS "godownId",
             g.gdl_name      AS "godownName",
             g.gdl_branch_id AS "branchId",
             br.br_name      AS "branchName",
             (g.gdl_is_deleted = false AND g.gdl_is_active = true) AS "isLive"
        FROM inventory.godown_locations g
        LEFT JOIN public.branch_master br ON br.br_id = g.gdl_branch_id
       WHERE g.gdl_id = ANY(${ids}::uuid[])`;
    return new Map(rows.map((row) => [row.godownId, row]));
  }

  /** Branches by id (any state), with their default godown ("the shop"). */
  async branches(client: Client, branchIds: readonly string[]): Promise<Map<string, BranchRecord>> {
    const ids = unique(branchIds);
    if (!ids.length) return new Map();
    const rows = await client.$queryRaw<BranchRecord[]>`
      SELECT br.br_id                AS "branchId",
             br.br_name              AS "branchName",
             br.br_comp_id           AS "companyId",
             br.br_default_godown_id AS "defaultGodownId",
             g.gdl_name              AS "defaultGodownName"
        FROM public.branch_master br
        LEFT JOIN inventory.godown_locations g ON g.gdl_id = br.br_default_godown_id
       WHERE br.br_id = ANY(${ids}::uuid[])`;
    return new Map(rows.map((row) => [row.branchId, row]));
  }

  /**
   * NIT 8 — the user's own branch (user_master.usr_branch_id), for a login with no device
   * branch: menu 30's rule (PriceBucketGateway.userBranchId).
   */
  async userBranchId(client: Client, userId: string): Promise<string | null> {
    const [row] = await client.$queryRaw<Array<{ branchId: string | null }>>`
      SELECT usr_branch_id::text AS "branchId" FROM public.user_master WHERE usr_id = ${userId}::uuid`;
    return typeof row?.branchId === 'string' ? row.branchId : null;
  }

  /** The company's live, active branches, by name. */
  async companyBranches(client: Client, companyId: string): Promise<BranchRecord[]> {
    return client.$queryRaw<BranchRecord[]>`
      SELECT br.br_id                AS "branchId",
             br.br_name              AS "branchName",
             br.br_comp_id           AS "companyId",
             br.br_default_godown_id AS "defaultGodownId",
             g.gdl_name              AS "defaultGodownName"
        FROM public.branch_master br
        LEFT JOIN inventory.godown_locations g ON g.gdl_id = br.br_default_godown_id
       WHERE br.br_comp_id = ${companyId}::uuid
         AND br.br_is_deleted = false
         AND br.br_is_active = true
       ORDER BY br.br_name`;
  }

  /**
   * "Shelf minimum / Fill up to" of these items at a branch (plan §6.2): their item_reorders
   * row of the BASE unit at the branch's default godown, else the base unit's row with no
   * godown. Min / max level.
   */
  async shelfLevels(
    client: Client,
    scope: { branchId: string; godownId: string | null },
    itemIds: readonly string[],
  ): Promise<Map<string, { minLevel: Prisma.Decimal | null; maxLevel: Prisma.Decimal | null }>> {
    const ids = unique(itemIds);
    if (!ids.length) return new Map();
    const rows = await client.$queryRaw<
      Array<{ itemId: string; minLevel: Prisma.Decimal | null; maxLevel: Prisma.Decimal | null }>
    >`
      SELECT DISTINCT ON (ir.ir_item_id)
             ir.ir_item_id   AS "itemId",
             ir.ir_min_level AS "minLevel",
             ir.ir_max_level AS "maxLevel"
        FROM inventory.item_reorders ir
        JOIN inventory.item_unit_conversion c
          ON c.iuc_id = ir.ir_uc_unit_id AND c.iuc_is_base_unit = true AND c.iuc_is_deleted = false
       WHERE ir.ir_item_id = ANY(${ids}::uuid[])
         AND ir.ir_is_deleted = false
         AND ir.ir_branch_id = ${scope.branchId}::uuid
         AND (ir.ir_godown_id IS NULL OR ir.ir_godown_id = ${scope.godownId}::uuid)
       ORDER BY ir.ir_item_id, (ir.ir_godown_id IS NULL), ir.ir_modified_on DESC`;
    return new Map(
      rows.map((row) => [row.itemId, { minLevel: row.minLevel, maxLevel: row.maxLevel }]),
    );
  }

  /** The item's price lines in force today, with their unit's factor to the base unit (RP7). */
  async priceLinesOfItem(
    client: Client,
    itemId: string,
  ): Promise<
    Array<{
      ipmId: string;
      companyId: string | null;
      branchId: string | null;
      costWot: Prisma.Decimal | null;
      unitFactor: Prisma.Decimal | null;
    }>
  > {
    return client.$queryRaw`
      SELECT p.ipm_id               AS "ipmId",
             p.ipm_company_id       AS "companyId",
             p.ipm_branch_id        AS "branchId",
             p.ipm_cost_wot         AS "costWot",
             c.iuc_to_base_factor   AS "unitFactor"
        FROM inventory.item_price_master p
        LEFT JOIN inventory.item_unit_conversion c ON c.iuc_id = p.ipm_uc_unit_id
       WHERE p.ipm_item_id = ${itemId}::uuid
         AND p.ipm_is_deleted = false
         AND CURRENT_DATE BETWEEN p.ipm_effective_from AND p.ipm_effective_to
       ORDER BY p.ipm_sl_no NULLS LAST, p.ipm_id`;
  }
}

function unique(ids: readonly (string | null | undefined)[]): string[] {
  return [...new Set(ids.filter((id): id is string => !!id))];
}
