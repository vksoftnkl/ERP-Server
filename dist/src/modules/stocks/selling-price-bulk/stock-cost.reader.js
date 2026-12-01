"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockCostReader = void 0;
exports.stockCostWithGst = stockCostWithGst;
exports.stockFirstCostRate = stockFirstCostRate;
exports.mrpLotCostLateral = mrpLotCostLateral;
exports.stockCostColumns = stockCostColumns;
const client_1 = require("@prisma/client");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
function stockCostWithGst(stockCostWot, taxPerc) {
    if (stockCostWot === null || stockCostWot === undefined) {
        return null;
    }
    const wot = new client_1.Prisma.Decimal(stockCostWot);
    if (!wot.greaterThan(0)) {
        return null;
    }
    return wot
        .plus(wot.times(taxPerc).dividedBy(100))
        .toDecimalPlaces(6, client_1.Prisma.Decimal.ROUND_HALF_UP)
        .toNumber();
}
function stockFirstCostRate(cost, taxPerc) {
    return cost.costBasis === 'MRP' || cost.costBasis === 'ITEM'
        ? (stockCostWithGst(cost.costWot, taxPerc) ?? 0)
        : cost.costRate;
}
function mrpLotCostLateral(a) {
    return client_1.Prisma.sql `(
          WITH lots AS (
            SELECT b.sbl_lot_id                                   AS lot_id,
                   GREATEST(SUM(b.sbl_on_hand_qty), 0)            AS qty,
                   SUM(b.sbl_stock_value)                         AS value,
                   SUM(b.sbl_stock_value_wot)                     AS value_wot,
                   MAX(b.sbl_avg_cost_rate)                       AS rate,
                   MAX(b.sbl_avg_cost_rate_wot)                   AS rate_wot
              FROM stock.stock_balance b
              JOIN stock.stock_lot slt ON slt.slt_id = b.sbl_lot_id
             WHERE b.sbl_company_id = ${a.companyId}
               AND b.sbl_branch_id  = ${a.branchId}
               AND b.sbl_item_id    = ${a.itemId}
               AND slt.slt_key_mrp  = ${a.mrp}
               AND b.sbl_is_deleted = false
             GROUP BY b.sbl_lot_id
          )
          SELECT CASE WHEN SUM(l.qty) > 0
                      THEN SUM(l.value) FILTER (WHERE l.qty > 0) / SUM(l.qty)
                      ELSE AVG(l.rate) FILTER (WHERE l.rate <> 0) END         AS cost_rate,
                 CASE WHEN SUM(l.qty) > 0
                      THEN SUM(l.value_wot) FILTER (WHERE l.qty > 0) / SUM(l.qty)
                      ELSE AVG(l.rate_wot) FILTER (WHERE l.rate_wot <> 0) END AS cost_rate_wot
            FROM lots l
          HAVING count(*) > 0
        )`;
}
function stockCostColumns(a) {
    const mrpWot = `NULLIF(${a.mc}.cost_rate_wot, 0)`;
    const itemWot = `NULLIF(${a.sic}.sic_avg_cost_rate_wot, 0)`;
    const onMrp = `COALESCE((${a.mrpKey}), false)`;
    const none = a.none ? `WHEN COALESCE((${a.none}), false) THEN NULL ` : '';
    return {
        wot: client_1.Prisma.raw(`CASE ${none}WHEN ${onMrp} THEN ${mrpWot} * ${a.factor} ELSE ${itemWot} * ${a.factor} END`),
        basis: client_1.Prisma.raw(`CASE ${none}WHEN ${onMrp} THEN CASE WHEN ${mrpWot} IS NOT NULL THEN 'MRP' END` +
            ` WHEN ${itemWot} IS NOT NULL THEN 'ITEM' END`),
    };
}
exports.StockCostReader = {
    async otherBranches(client, args) {
        if (!args.probes.length) {
            return [];
        }
        const day = args.onDate ? client_1.Prisma.sql `${args.onDate}::date` : client_1.Prisma.raw('CURRENT_DATE');
        const cost = stockCostColumns({ mc: 'mc', sic: 'sic', factor: 'p.factor', mrpKey: 'p.mrp IS NOT NULL' });
        const rows = await client.$queryRaw `
      WITH q AS (
        SELECT q.item_id::uuid AS item_id, q.uom_id::uuid AS uom_id,
               NULLIF(q.mrp, '')::numeric AS mrp, NULLIF(q.sp, '')::numeric AS sp, q.ord
          FROM unnest(${args.probes.map((p) => p.itemId)}::text[],
                      ${args.probes.map((p) => p.uomId)}::text[],
                      ${args.probes.map((p) => (p.mrp === null ? '' : String(p.mrp)))}::text[],
                      ${args.probes.map((p) => (p.salePrice === null ? '' : String(p.salePrice)))}::text[])
               WITH ORDINALITY AS q(item_id, uom_id, mrp, sp, ord)
      ),
      br AS (
        SELECT b.br_id, COALESCE(NULLIF(btrim(b.br_short), ''), b.br_name) AS br_label
          FROM public.branch_master b
         WHERE b.br_comp_id    = ${args.companyId}::uuid
           AND b.br_is_deleted = false
           AND b.br_is_active  = true
           AND b.br_id        <> ${args.excludeBranchId}::uuid
      ),
      p AS (
        SELECT q.*, br.br_id, br.br_label, iuc.iuc_to_base_factor AS factor
          FROM q
          CROSS JOIN br
          JOIN inventory.item_unit_conversion iuc
            ON iuc.iuc_id = q.uom_id AND iuc.iuc_item_id = q.item_id AND iuc.iuc_is_deleted = false
      )
      SELECT p.ord,
             p.br_id    AS "branchId",
             p.br_label AS "branchName",
             st.qty / NULLIF(p.factor, 0) AS "stockQty",
             ${cost.wot}   AS "stockCostWot",
             ${cost.basis} AS "basis"
        FROM p
        CROSS JOIN LATERAL (
          SELECT SUM(b.sbl_on_hand_qty) AS qty
            FROM stock.stock_balance b
           WHERE b.sbl_company_id = ${args.companyId}::uuid
             AND b.sbl_branch_id  = p.br_id
             AND b.sbl_item_id    = p.item_id
             AND b.sbl_bucket     = 'SALEABLE'
             AND b.sbl_is_deleted = false
             AND (p.mrp IS NULL OR b.sbl_mrp = p.mrp)
             AND (p.sp  IS NULL OR b.sbl_sale_price = p.sp)
        ) st
        LEFT JOIN LATERAL ${mrpLotCostLateral({
            companyId: client_1.Prisma.sql `${args.companyId}::uuid`,
            branchId: client_1.Prisma.raw('p.br_id'),
            itemId: client_1.Prisma.raw('p.item_id'),
            mrp: client_1.Prisma.raw('p.mrp'),
        })} mc ON p.mrp IS NOT NULL
        LEFT JOIN stock.stock_item_cost sic
               ON sic.sic_company_id = ${args.companyId}::uuid
              AND sic.sic_branch_id  = p.br_id
              AND sic.sic_item_id    = p.item_id
              AND sic.sic_is_deleted = false
       WHERE st.qty > 0
         AND NOT EXISTS (
               SELECT 1
                 FROM inventory.item_price_master o
                WHERE o.ipm_item_id    = p.item_id
                  AND o.ipm_uc_unit_id = p.uom_id
                  AND o.ipm_branch_id  = p.br_id
                  AND (o.ipm_company_id IS NULL OR o.ipm_company_id = ${args.companyId}::uuid)
                  AND o.ipm_key_mrp    = COALESCE(p.mrp, -1)
                  AND o.ipm_key_sp     = COALESCE(p.sp, -1)
                  AND o.ipm_is_deleted = false
                  AND ${day} BETWEEN o.ipm_effective_from AND o.ipm_effective_to)
       ORDER BY p.ord, p.br_label
    `;
        const out = args.probes.map(() => []);
        for (const row of rows) {
            const probe = args.probes[Number(row.ord) - 1];
            const stockCost = probe ? stockCostWithGst(row.stockCostWot, probe.taxPerc) : null;
            if (stockCost === null || row.basis === null) {
                continue;
            }
            out[Number(row.ord) - 1]?.push({
                branchId: row.branchId,
                branchName: row.branchName,
                stockQty: row.stockQty === null ? 0 : (0, module_service_utils_1.toNumber)(row.stockQty),
                stockCost,
                stockCostWot: row.stockCostWot === null ? 0 : (0, module_service_utils_1.toNumber)(row.stockCostWot),
                basis: row.basis,
            });
        }
        return out;
    },
};
//# sourceMappingURL=stock-cost.reader.js.map