"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ItemRecipeGateway = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
let ItemRecipeGateway = class ItemRecipeGateway {
    async recipeRows(client, itemIds) {
        const ids = unique(itemIds);
        if (!ids.length)
            return [];
        return client.$queryRaw `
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
    async items(client, itemIds) {
        const ids = unique(itemIds);
        if (!ids.length)
            return new Map();
        const rows = await client.$queryRaw `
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
    async baseLineCosts(client, scope, itemIds) {
        const ids = unique(itemIds);
        if (!ids.length)
            return new Map();
        const rows = await client.$queryRaw `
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
    async saleableStock(client, scope, itemIds) {
        const ids = unique(itemIds);
        const rows = ids.length
            ? await client.$queryRaw `
          SELECT b.sbl_item_id AS "itemId", b.sbl_godown_id AS "godownId", SUM(b.sbl_on_hand_qty) AS "qty"
            FROM stock.stock_balance b
           WHERE b.sbl_company_id = ${scope.companyId}::uuid
             AND b.sbl_branch_id  = ${scope.branchId}::uuid
             AND b.sbl_item_id = ANY(${ids}::uuid[])
             AND b.sbl_is_deleted = false
             AND b.sbl_bucket = 'SALEABLE'
           GROUP BY b.sbl_item_id, b.sbl_godown_id`
            : [];
        const byPair = new Map();
        const byItem = new Map();
        for (const row of rows) {
            const qty = new client_1.Prisma.Decimal(row.qty ?? 0);
            byPair.set(`${row.itemId}|${row.godownId}`, qty);
            byItem.set(row.itemId, (byItem.get(row.itemId) ?? new client_1.Prisma.Decimal(0)).plus(qty));
        }
        const zero = new client_1.Prisma.Decimal(0);
        return {
            at: (itemId, godownId) => (godownId ? (byPair.get(`${itemId}|${godownId}`) ?? zero) : zero),
            total: (itemId) => byItem.get(itemId) ?? zero,
        };
    }
    async stockAnywhere(client, itemId) {
        const [row] = await client.$queryRaw `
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
    async usersOf(client, inputIds) {
        const ids = unique(inputIds);
        if (!ids.length)
            return [];
        return client.$queryRaw `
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
    async bulkGodowns(client, itemIds, branchId = null) {
        const ids = unique(itemIds);
        if (!ids.length)
            return [];
        return client.$queryRaw `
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
    async godowns(client, godownIds) {
        const ids = unique(godownIds);
        if (!ids.length)
            return new Map();
        const rows = await client.$queryRaw `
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
    async branches(client, branchIds) {
        const ids = unique(branchIds);
        if (!ids.length)
            return new Map();
        const rows = await client.$queryRaw `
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
    async userBranchId(client, userId) {
        const [row] = await client.$queryRaw `
      SELECT usr_branch_id::text AS "branchId" FROM public.user_master WHERE usr_id = ${userId}::uuid`;
        return typeof row?.branchId === 'string' ? row.branchId : null;
    }
    async companyBranches(client, companyId) {
        return client.$queryRaw `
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
    async shelfLevels(client, scope, itemIds) {
        const ids = unique(itemIds);
        if (!ids.length)
            return new Map();
        const rows = await client.$queryRaw `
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
        return new Map(rows.map((row) => [row.itemId, { minLevel: row.minLevel, maxLevel: row.maxLevel }]));
    }
    async priceLinesOfItem(client, itemId) {
        return client.$queryRaw `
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
};
exports.ItemRecipeGateway = ItemRecipeGateway;
exports.ItemRecipeGateway = ItemRecipeGateway = __decorate([
    (0, common_1.Injectable)()
], ItemRecipeGateway);
function unique(ids) {
    return [...new Set(ids.filter((id) => !!id))];
}
//# sourceMappingURL=item-recipe.gateway.js.map