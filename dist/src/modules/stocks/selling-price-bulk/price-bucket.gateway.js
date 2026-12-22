"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PriceBucketGateway = void 0;
exports.priceKeyLockId = priceKeyLockId;
exports.daySql = daySql;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const loose_search_1 = require("../../../common/search/loose-search");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const stock_voucher_posting_helper_1 = require("../stock-voucher/stock-voucher-posting.helper");
const item_tax_rate_helper_1 = require("../../Inventory/utils/item-tax-rate.helper");
const stock_cost_reader_1 = require("./stock-cost.reader");
const stock_error_codes_1 = require("../types/stock-error-codes");
function priceKeyLockId(probe) {
    const key = (value) => (value === null ? '-1' : new client_1.Prisma.Decimal(value).toFixed(6));
    return [
        probe.companyId.toLowerCase(),
        (probe.branchId ?? '').toLowerCase(),
        probe.itemId.toLowerCase(),
        probe.uomId.toLowerCase(),
        key(probe.mrp),
        key(probe.salePrice),
    ].join('|');
}
const PRICE_VERDICT_CODE = {
    ABOVE_MRP: stock_error_codes_1.StockErrorCode.PRICE_ABOVE_MRP,
    BELOW_MIN: stock_error_codes_1.StockErrorCode.PRICE_BELOW_MIN,
    BELOW_COST: stock_error_codes_1.StockErrorCode.PRICE_BELOW_COST,
};
function money(value) {
    return round2(value).toFixed(2);
}
function round2(value) {
    return Math.round(value * 100) / 100;
}
function levelLabel(level, names) {
    return names?.get(level) ?? `Price ${'ABCD'[level - 1] ?? level}`;
}
function paramsOf(candidate, level, price, names, extra) {
    return {
        level: levelLabel(level, names),
        price: money(price),
        ...extra,
        ...(candidate.unitName ? { unit: candidate.unitName } : {}),
        ...(candidate.mrp !== null ? { mrp: money(candidate.mrp) } : {}),
        ...(candidate.itemName ? { item: candidate.itemName } : {}),
        n: candidate.lineNo,
    };
}
function ownCostOf(candidate) {
    const own = candidate.ownCost !== undefined ? candidate.ownCost : candidate.costRate;
    return own !== null && own > 0 ? own : null;
}
function belowCostOf(candidate, level, price, names) {
    const judgeCost = candidate.judgeCost ?? candidate.costRate;
    const lineCost = ownCostOf(candidate);
    const stockCost = candidate.stockCost !== undefined && candidate.stockCost !== null && candidate.stockCost > 0
        ? candidate.stockCost
        : null;
    const rule = lineCost !== null && stockCost !== null
        ? round2(lineCost) >= round2(stockCost)
            ? 'LINE_COST'
            : 'STOCK_COST'
        : undefined;
    const text = rule === 'LINE_COST'
        ? `${price} is below the last purchase cost ${money(lineCost)} (stock cost ${money(stockCost)}).`
        : rule === 'STOCK_COST'
            ? `${price} is below the stock cost ${money(stockCost)} (last purchase cost ${money(lineCost)}).`
            : `${price} is below the cost ${judgeCost}.`;
    return {
        text,
        fields: {
            ...(rule ? { rule } : {}),
            cost: round2(judgeCost),
            lineCost: lineCost === null ? null : round2(lineCost),
            stockCost: stockCost === null ? null : round2(stockCost),
            params: paramsOf(candidate, level, price, names, {
                cost: money(judgeCost),
                ...(lineCost !== null ? { lineCost: money(lineCost) } : {}),
                ...(stockCost !== null ? { stockCost: money(stockCost) } : {}),
            }),
        },
    };
}
function effectivePriceLateral(args) {
    return client_1.Prisma.sql `
    LEFT JOIN LATERAL (
      SELECT ipm.*,
             (ipm.ipm_key_mrp <> -1 OR ipm.ipm_key_sp <> -1) AS p_is_bucket
        FROM inventory.item_price_master ipm
       WHERE ipm.ipm_item_id    = ${args.itemId}
         AND ipm.ipm_uc_unit_id = ${args.uomId}
         AND ipm.ipm_is_deleted = false
         AND ${args.onDate} BETWEEN ipm.ipm_effective_from AND ipm.ipm_effective_to
         AND (ipm.ipm_company_id IS NULL OR ipm.ipm_company_id = ${args.companyId}::uuid)
         AND (ipm.ipm_branch_id  IS NULL OR ipm.ipm_branch_id  = ${args.branchId}::uuid)
         AND (   (ipm.ipm_key_mrp = COALESCE(${args.mrp}, -1) AND ipm.ipm_key_sp = COALESCE(${args.salePrice}, -1))
              OR (ipm.ipm_key_mrp = -1 AND ipm.ipm_key_sp = -1))
       ORDER BY (ipm.ipm_key_mrp = COALESCE(${args.mrp}, -1)
                 AND ipm.ipm_key_sp = COALESCE(${args.salePrice}, -1)) DESC,
                (ipm.ipm_branch_id IS NULL),
                (ipm.ipm_company_id IS NULL),
                ipm.ipm_id
       LIMIT 1
    ) p ON true
  `;
}
function mrpCostCte(args) {
    return client_1.Prisma.sql `
    mrp_cost AS (
      SELECT k.item_id, k.mrp, mc.cost_rate_wot
        FROM (${args.pairs}) k
        LEFT JOIN LATERAL ${(0, stock_cost_reader_1.mrpLotCostLateral)({
        companyId: client_1.Prisma.sql `${args.companyId}::uuid`,
        branchId: client_1.Prisma.sql `${args.branchId}::uuid`,
        itemId: client_1.Prisma.raw('k.item_id'),
        mrp: client_1.Prisma.raw('k.mrp'),
    })} mc ON true
    )
  `;
}
function costColumns(a) {
    const onMrp = `${a.mc}.cost_rate_wot > 0`;
    const onItem = `${a.sic}.sic_avg_cost_rate_wot > 0`;
    return {
        rate: client_1.Prisma.raw(`CASE WHEN ${onMrp} OR ${onItem} THEN NULL ELSE COALESCE(${a.p}.ipm_cost_price, 0) END`),
        wot: client_1.Prisma.raw(`CASE WHEN ${onMrp} THEN ${a.mc}.cost_rate_wot * ${a.factor}` +
            ` WHEN ${onItem} THEN ${a.sic}.sic_avg_cost_rate_wot * ${a.factor}` +
            ` ELSE COALESCE(${a.p}.ipm_cost_wot, 0) END`),
        basis: client_1.Prisma.raw(`CASE WHEN ${onMrp} THEN 'MRP'` +
            ` WHEN ${onItem} THEN 'ITEM'` +
            ` WHEN ${a.p}.ipm_cost_price IS NOT NULL THEN 'PRICE_ROW' END`),
    };
}
function daySql(day) {
    return day ? client_1.Prisma.sql `${day}::date` : client_1.Prisma.raw('CURRENT_DATE');
}
let PriceBucketGateway = class PriceBucketGateway {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async findOpeningSeedBucket(args) {
        const [row] = await this.prisma.$queryRaw `
      SELECT p.ipm_bucket_mrp AS "bucketMrp",
             p.ipm_bucket_sp  AS "bucketSp",
             p.ipm_max_price  AS "maxPrice"
        FROM inventory.item_price_master p
       WHERE p.ipm_item_id    = ${args.itemId}::uuid
         AND p.ipm_uc_unit_id = ${args.uomId}::uuid
         AND (${args.companyId}::uuid IS NULL OR p.ipm_company_id IS NULL
              OR p.ipm_company_id = ${args.companyId}::uuid)
         AND (${args.branchId}::uuid IS NULL OR p.ipm_branch_id IS NULL
              OR p.ipm_branch_id = ${args.branchId}::uuid)
         AND ${args.onDate}::date BETWEEN p.ipm_effective_from AND p.ipm_effective_to
         AND p.ipm_is_deleted = false
       ORDER BY (p.ipm_key_mrp = -1 AND p.ipm_key_sp = -1),
                (p.ipm_branch_id  IS NULL),
                (p.ipm_company_id IS NULL),
                p.ipm_bucket_mrp DESC NULLS LAST,
                p.ipm_bucket_sp  DESC NULLS LAST,
                p.ipm_id
       LIMIT 1
    `;
        if (!row) {
            return null;
        }
        return {
            mrp: (0, module_service_utils_1.toNumber)(row.bucketMrp ?? row.maxPrice),
            salePrice: row.bucketSp === null ? 0 : (0, module_service_utils_1.toNumber)(row.bucketSp),
        };
    }
    async listPrices(args) {
        const rows = await this.prisma.$queryRaw `
      ${this.gridStatement({
            companyId: args.companyId,
            branchId: args.branchId,
            itemFilter: client_1.Prisma.sql `
          AND (${args.itemGroupId ?? null}::uuid IS NULL OR i.item_group_id = ${args.itemGroupId ?? null}::uuid)
          AND (${args.itemBrandId ?? null}::uuid IS NULL OR i.item_brand_id = ${args.itemBrandId ?? null}::uuid)
          AND (${args.itemSectionId ?? null}::uuid IS NULL OR i.item_section_id = ${args.itemSectionId ?? null}::uuid)
          AND (${args.supplierId ?? null}::uuid IS NULL OR i.item_supplier_id = ${args.supplierId ?? null}::uuid)
          AND (${args.itemId ?? null}::uuid IS NULL OR i.item_id = ${args.itemId ?? null}::uuid)
          ${this.popupFilter(args)}`,
        })}
      LIMIT ${args.limit} OFFSET ${args.offset}
    `;
        const items = rows.map((row) => this.toGridRecord(row));
        return { items, meta: { limit: args.limit, offset: args.offset, count: items.length } };
    }
    popupFilter(args) {
        return client_1.Prisma.sql `
          AND ${(0, loose_search_1.looseSearchSql)(['i.item_code', 'i.item_name_en', 'i.item_alias', 'i.item_default_barcode'], args.search)}
          AND (${args.itemCategoryId ?? null}::uuid IS NULL OR i.item_category_id = ${args.itemCategoryId ?? null}::uuid)
          AND (${args.trackPresetId ?? null}::uuid IS NULL
               OR COALESCE(i.item_track_preset_id,
                           (SELECT g.itg_track_preset_id FROM inventory.item_group_master g
                             WHERE g.itg_id = i.item_group_id)) = ${args.trackPresetId ?? null}::uuid)
          AND (${args.taxId ?? null}::uuid IS NULL OR i.item_default_tax_id = ${args.taxId ?? null}::uuid)
          AND (${args.madeFromItemId ?? null}::uuid IS NULL
               OR EXISTS (SELECT 1 FROM inventory.item_recipe_input r
                           WHERE r.iri_item_id = i.item_id
                             AND r.iri_input_item_id = ${args.madeFromItemId ?? null}::uuid
                             AND r.iri_is_deleted = false
                             AND r.iri_is_active = true))
          AND (${args.activeOnly} = false OR i.item_is_active = true)`;
    }
    async listBuckets(itemId, companyId, branchId) {
        const key = (0, stock_voucher_posting_helper_1.bucketKeySql)({
            trackMrp: client_1.Prisma.raw('pol.track_mrp'),
            trackSalePrice: client_1.Prisma.raw('pol.track_sp'),
            mrp: client_1.Prisma.raw('b.sbl_mrp'),
            salePrice: client_1.Prisma.raw('b.sbl_sale_price'),
        });
        const cost = costColumns({ mc: 'mc', sic: 'sic', p: 'p', factor: 'iuc.iuc_to_base_factor' });
        const rows = await this.prisma.$queryRaw `
      WITH pol AS (
        SELECT i.item_id, i.item_code, i.item_name_en, i.item_default_barcode,
               COALESCE(stp.stp_track_mrp, false)        AS track_mrp,
               COALESCE(stp.stp_track_sale_price, false) AS track_sp
          FROM inventory.item_master i
          ${(0, stock_voucher_posting_helper_1.effectivePolicyLateral)({
            companyId: client_1.Prisma.sql `${companyId}::uuid`,
            branchId: client_1.Prisma.sql `${branchId}::uuid`,
            itemId: client_1.Prisma.raw('i.item_id'),
            itemGroupId: client_1.Prisma.raw('i.item_group_id'),
            onDate: client_1.Prisma.raw('CURRENT_DATE'),
        })}
         WHERE i.item_id = ${itemId}::uuid
      ),
      stock AS (
        SELECT COALESCE(${key.mrp}, -1)       AS key_mrp,
               COALESCE(${key.salePrice}, -1) AS key_sp,
               ${key.mrp}                     AS mrp,
               ${key.salePrice}               AS sp,
               SUM(b.sbl_on_hand_qty)         AS qty
          FROM stock.stock_balance b
          JOIN pol ON pol.item_id = b.sbl_item_id
         WHERE b.sbl_company_id = ${companyId}::uuid
           AND b.sbl_branch_id  = ${branchId}::uuid
           AND b.sbl_bucket     = 'SALEABLE'
           AND b.sbl_is_deleted = false
         GROUP BY 1, 2, 3, 4
      ),
      -- Notes 75: the MRPs this list can show for an MRP-tracked item — its
      -- stock buckets' and its price rows'.
      ${mrpCostCte({
            companyId,
            branchId,
            pairs: client_1.Prisma.sql `
          SELECT pol.item_id, m.mrp
            FROM pol
            CROSS JOIN LATERAL (
              SELECT st.mrp FROM stock st WHERE st.mrp IS NOT NULL
              UNION
              SELECT p.ipm_bucket_mrp
                FROM inventory.item_price_master p
               WHERE p.ipm_item_id = pol.item_id
                 AND p.ipm_bucket_mrp IS NOT NULL
                 AND p.ipm_is_deleted = false) m
           WHERE pol.track_mrp`,
        })},
      listed AS (
        -- The price rows this branch can see.
        SELECT iuc.iuc_id         AS uom_id,
               iuc.iuc_unit_slno  AS unit_slno,
               u.unit_name,
               COALESCE(st.qty, 0) / NULLIF(iuc.iuc_to_base_factor, 0) AS stock_qty,
               p.ipm_bucket_mrp   AS mrp,
               p.ipm_bucket_sp    AS sp,
               p.ipm_key_mrp      AS key_mrp,
               p.ipm_key_sp       AS key_sp,
               (p.ipm_key_mrp <> -1 OR p.ipm_key_sp <> -1) AS price_is_bucket,
               p.ipm_branch_id, p.ipm_company_id, p.ipm_id, p.ipm_max_price,
               ${cost.rate} AS cost_rate,
               ${cost.wot} AS cost_wot,
               ${cost.basis} AS cost_basis,
               p.ipm_min_price, p.ipm_round_off,
               p.ipm_sales_price_a, p.ipm_sales_price_b, p.ipm_sales_price_c, p.ipm_sales_price_d
          FROM pol
          JOIN inventory.item_price_master p
            ON p.ipm_item_id = pol.item_id
           AND p.ipm_is_deleted = false
           AND CURRENT_DATE BETWEEN p.ipm_effective_from AND p.ipm_effective_to
           AND (p.ipm_company_id IS NULL OR p.ipm_company_id = ${companyId}::uuid)
           AND (p.ipm_branch_id  IS NULL OR p.ipm_branch_id  = ${branchId}::uuid)
          JOIN inventory.item_unit_conversion iuc
            ON iuc.iuc_id = p.ipm_uc_unit_id AND iuc.iuc_is_deleted = false
          LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
          LEFT JOIN stock st ON st.key_mrp = p.ipm_key_mrp AND st.key_sp = p.ipm_key_sp
          LEFT JOIN mrp_cost mc
                 ON pol.track_mrp AND mc.item_id = pol.item_id AND mc.mrp = p.ipm_bucket_mrp
          LEFT JOIN stock.stock_item_cost sic
                 ON sic.sic_company_id = ${companyId}::uuid
                AND sic.sic_branch_id  = ${branchId}::uuid
                AND sic.sic_item_id    = pol.item_id
                AND sic.sic_is_deleted = false
        UNION ALL
        -- The stock buckets with no row of their own, per live unit, priced by
        -- the resolver. The resolver answers the exact bucket row first, so
        -- "no row of its own" is: it answered nothing, or only the headline
        -- for a bucket that is not the headline's own.
        SELECT iuc.iuc_id, iuc.iuc_unit_slno, u.unit_name,
               st.qty / NULLIF(iuc.iuc_to_base_factor, 0),
               st.mrp, st.sp, st.key_mrp, st.key_sp,
               p.p_is_bucket,
               p.ipm_branch_id, p.ipm_company_id, p.ipm_id, p.ipm_max_price,
               ${cost.rate},
               ${cost.wot},
               ${cost.basis},
               p.ipm_min_price, p.ipm_round_off,
               p.ipm_sales_price_a, p.ipm_sales_price_b, p.ipm_sales_price_c, p.ipm_sales_price_d
          FROM pol
          JOIN stock st ON st.qty <> 0
          JOIN inventory.item_unit_conversion iuc
            ON iuc.iuc_item_id = pol.item_id AND iuc.iuc_is_deleted = false
          LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
          LEFT JOIN mrp_cost mc ON mc.item_id = pol.item_id AND mc.mrp = st.mrp
          LEFT JOIN stock.stock_item_cost sic
                 ON sic.sic_company_id = ${companyId}::uuid
                AND sic.sic_branch_id  = ${branchId}::uuid
                AND sic.sic_item_id    = pol.item_id
                AND sic.sic_is_deleted = false
          ${effectivePriceLateral({
            itemId: client_1.Prisma.raw('pol.item_id'),
            uomId: client_1.Prisma.raw('iuc.iuc_id'),
            mrp: client_1.Prisma.raw('st.mrp'),
            salePrice: client_1.Prisma.raw('st.sp'),
            companyId,
            branchId,
            onDate: client_1.Prisma.raw('CURRENT_DATE'),
        })}
         WHERE p.ipm_id IS NULL
            OR (p.p_is_bucket = false AND (st.key_mrp <> -1 OR st.key_sp <> -1))
      )
      SELECT pol.item_id          AS "itemId",
             pol.item_code        AS "itemCode",
             pol.item_default_barcode AS "barcode",
             pol.item_name_en     AS "itemName",
             l.uom_id             AS "uomId",
             l.unit_name          AS "unitName",
             l.stock_qty          AS "stockQty",
             l.mrp                AS "mrp",
             l.sp                 AS "salePrice",
             l.price_is_bucket    AS "priceIsBucket",
             l.ipm_branch_id      AS "priceBranchId",
             l.ipm_id             AS "bucketId",
             l.ipm_max_price      AS "maxPrice",
             l.cost_rate          AS "costRate",
             l.cost_wot           AS "costWot",
             l.cost_basis         AS "costBasis",
             l.ipm_min_price      AS "minPrice",
             l.ipm_round_off      AS "roundOff",
             l.ipm_sales_price_a  AS "priceA",
             l.ipm_sales_price_b  AS "priceB",
             l.ipm_sales_price_c  AS "priceC",
             l.ipm_sales_price_d  AS "priceD"
        FROM listed l
        CROSS JOIN pol
       ORDER BY l.unit_slno, l.uom_id,
                (l.key_mrp <> -1 OR l.key_sp <> -1),
                l.key_mrp, l.key_sp,
                (l.ipm_branch_id IS NOT NULL), (l.ipm_company_id IS NOT NULL), l.ipm_id
    `;
        return rows.map((row) => this.toGridRecord(row));
    }
    async loadRowCosts(tx, rows, companyId, branchId, onDate, taxRates) {
        if (!rows.length) {
            return [];
        }
        const saveCost = costColumns({ mc: 'mc', sic: 'sic', p: 'p', factor: 'k.iuc_to_base_factor' });
        const stock = (0, stock_cost_reader_1.stockCostColumns)({
            mc: 'mc',
            sic: 'sic',
            factor: 'k.iuc_to_base_factor',
            mrpKey: 'k.track_mrp AND k.mrp > 0',
            none: 'k.track_mrp AND NOT COALESCE(k.mrp > 0, false)',
        });
        const keyMrp = client_1.Prisma.raw('CASE WHEN k.track_mrp AND k.mrp > 0 THEN k.mrp END');
        const keySp = client_1.Prisma.raw('CASE WHEN k.track_sp AND k.sp > 0 THEN k.sp END');
        const exact = client_1.Prisma.sql `(p.ipm_id IS NOT NULL AND p.ipm_key_mrp = COALESCE(${keyMrp}, -1) AND p.ipm_key_sp = COALESCE(${keySp}, -1))`;
        const found = await tx.$queryRaw `
      WITH q AS (
        SELECT q.item_id::uuid AS item_id, q.uom_id::uuid AS uom_id,
               NULLIF(q.mrp, '')::numeric AS mrp, NULLIF(q.sp, '')::numeric AS sp, q.ord
          FROM unnest(${rows.map((r) => r.itemId)}::text[],
                      ${rows.map((r) => r.uomId)}::text[],
                      ${rows.map((r) => (r.mrp === null ? '' : String(r.mrp)))}::text[],
                      ${rows.map((r) => (r.salePrice === null ? '' : String(r.salePrice)))}::text[])
               WITH ORDINALITY AS q(item_id, uom_id, mrp, sp, ord)
      ),
      keyed AS (
        SELECT q.*, i.item_code, i.item_name_en, iuc.iuc_id IS NOT NULL AS uom_belongs,
               iuc.iuc_to_base_factor, iuc.iuc_unit_id,
               COALESCE(stp.stp_track_mrp, false)        AS track_mrp,
               COALESCE(stp.stp_track_sale_price, false) AS track_sp
          FROM q
          LEFT JOIN inventory.item_master i ON i.item_id = q.item_id
          LEFT JOIN inventory.item_unit_conversion iuc
                 ON iuc.iuc_id = q.uom_id AND iuc.iuc_item_id = q.item_id AND iuc.iuc_is_deleted = false
          ${(0, stock_voucher_posting_helper_1.effectivePolicyLateral)({
            companyId: client_1.Prisma.sql `${companyId}::uuid`,
            branchId: client_1.Prisma.sql `${branchId}::uuid`,
            itemId: client_1.Prisma.raw('q.item_id'),
            itemGroupId: client_1.Prisma.raw('i.item_group_id'),
            onDate: daySql(onDate),
        })}
      ),
      ${mrpCostCte({
            companyId,
            branchId,
            pairs: client_1.Prisma.sql `
          SELECT DISTINCT keyed.item_id, keyed.mrp FROM keyed
           WHERE keyed.track_mrp AND keyed.mrp > 0`,
        })}
      SELECT k.ord,
             k.item_code    AS "itemCode",
             k.item_name_en AS "itemName",
             k.uom_belongs  AS "uomBelongs",
             k.track_mrp    AS "trackMrp",
             k.track_sp     AS "trackSalePrice",
             ${saveCost.rate} AS "costRate",
             ${saveCost.wot}  AS "costWot",
             ${saveCost.basis} AS "costBasis",
             COALESCE(p.ipm_min_price, 0) AS "minPrice",
             p.ipm_id IS NOT NULL AS "hasPrice",
             p.ipm_sales_price_a AS "priceA", p.ipm_sales_price_b AS "priceB",
             p.ipm_sales_price_c AS "priceC", p.ipm_sales_price_d AS "priceD",
             u.unit_name          AS "unitName",
             k.iuc_to_base_factor AS "unitFactor",
             CASE WHEN ${exact} THEN p.ipm_cost_price END AS "lineCost",
             CASE WHEN ${exact} THEN p.ipm_cost_wot   END AS "lineCostWot",
             CASE WHEN ${exact} THEN p.ipm_round_off  END AS "lineRoundOff",
             ${stock.wot}   AS "stockCostWot",
             ${stock.basis} AS "stockCostBasis",
             p.ipm_max_price AS "maxPrice",
             ${exact} AS "exactLine",
             -- CSP review R5 (2026-12-03): the unit's headline MRP at the branch, the resolver's
             -- order (branch before chain, company before shared) — a "sold at" line with no MRP
             -- of its own is judged against it, as the screen does.
             (SELECT h.ipm_max_price
                FROM inventory.item_price_master h
               WHERE h.ipm_item_id    = k.item_id
                 AND h.ipm_uc_unit_id = k.uom_id
                 AND h.ipm_is_deleted = false
                 AND ${daySql(onDate)} BETWEEN h.ipm_effective_from AND h.ipm_effective_to
                 AND (h.ipm_company_id IS NULL OR h.ipm_company_id = ${companyId}::uuid)
                 AND (h.ipm_branch_id  IS NULL OR h.ipm_branch_id  = ${branchId}::uuid)
                 AND h.ipm_key_mrp = -1 AND h.ipm_key_sp = -1
               ORDER BY (h.ipm_branch_id IS NULL), (h.ipm_company_id IS NULL), h.ipm_id
               LIMIT 1) AS "headlineMaxPrice"
        FROM keyed k
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = k.iuc_unit_id
        -- Notes 75: an MRP bucket is costed by its own MRP's stock, as the grid
        -- showed it — the below-cost check and ipm_cost_price use that figure.
        LEFT JOIN mrp_cost mc
               ON k.track_mrp AND k.mrp > 0 AND mc.item_id = k.item_id AND mc.mrp = k.mrp
        LEFT JOIN stock.stock_item_cost sic
               ON sic.sic_company_id = ${companyId}::uuid
              AND sic.sic_branch_id  = ${branchId}::uuid
              AND sic.sic_item_id    = k.item_id
              AND sic.sic_is_deleted = false
        ${effectivePriceLateral({
            itemId: client_1.Prisma.raw('k.item_id'),
            uomId: client_1.Prisma.raw('k.uom_id'),
            mrp: keyMrp,
            salePrice: keySp,
            companyId,
            branchId,
            onDate: daySql(onDate),
        })}
       ORDER BY k.ord
    `;
        const byOrd = new Map(found.map((row) => [Number(row.ord), row]));
        const orNull = (value) => value === null || value === undefined ? null : (0, module_service_utils_1.toNumber)(value);
        const taxes = taxRates ??
            (await (0, item_tax_rate_helper_1.resolveItemTaxRates)(tx, rows.map((row) => row.itemId), onDate ? new Date(`${onDate}T00:00:00.000Z`) : undefined));
        const taxPercOf = new Map([...taxes].map(([itemId, tax]) => [itemId.toLowerCase(), tax.taxPerc]));
        return rows.map((source, index) => {
            const row = byOrd.get(index + 1);
            const costWot = row?.costWot ? (0, module_service_utils_1.toNumber)(row.costWot) : 0;
            const costBasis = row?.costBasis ?? null;
            const costRate = (0, stock_cost_reader_1.stockFirstCostRate)({ costRate: row?.costRate ? (0, module_service_utils_1.toNumber)(row.costRate) : 0, costWot, costBasis }, taxPercOf.get(source.itemId.toLowerCase()) ?? 0);
            return {
                unitName: row?.unitName ?? null,
                unitFactor: orNull(row?.unitFactor) ?? 1,
                lineCost: orNull(row?.lineCost),
                lineCostWot: orNull(row?.lineCostWot),
                lineRoundOff: orNull(row?.lineRoundOff),
                stockCostWot: orNull(row?.stockCostWot),
                stockCostBasis: row?.stockCostBasis ?? null,
                storedMaxPrice: orNull(row?.maxPrice),
                exactLine: row?.exactLine === true,
                headlineMaxPrice: orNull(row?.headlineMaxPrice),
                itemCode: row?.itemCode ?? null,
                itemName: row?.itemName ?? '',
                uomBelongs: row?.uomBelongs ?? false,
                trackMrp: row?.trackMrp ?? false,
                trackSalePrice: row?.trackSalePrice ?? false,
                costRate,
                costWot,
                costBasis,
                minPrice: row?.minPrice ? (0, module_service_utils_1.toNumber)(row.minPrice) : 0,
                ...(row?.hasPrice
                    ? { prices: [row.priceA, row.priceB, row.priceC, row.priceD].map((v) => (v ? (0, module_service_utils_1.toNumber)(v) : 0)) }
                    : {}),
            };
        });
    }
    validateRows(candidates, storedMinPrices, opts = {}) {
        const problems = [];
        const judged = opts.activeLevels ? new Set(opts.activeLevels) : null;
        candidates.forEach((candidate, index) => {
            const minPrice = candidate.minPrice ?? storedMinPrices[index] ?? 0;
            const judgeCost = candidate.judgeCost ?? candidate.costRate;
            for (const level of candidate.levels) {
                if (judged && (!judged.has(level.level) || !(level.price > 0))) {
                    continue;
                }
                const below = judgeCost > 0 && level.price < judgeCost
                    ? belowCostOf(candidate, level.level, level.price, opts.levelNames)
                    : null;
                const verdict = candidate.mrp !== null && level.price > candidate.mrp
                    ? {
                        verdict: 'ABOVE_MRP',
                        text: `${level.price} is above the MRP ${candidate.mrp}.`,
                    }
                    : minPrice > 0 && level.price < minPrice
                        ? {
                            verdict: 'BELOW_MIN',
                            text: `${level.price} is below the minimum price ${minPrice}.`,
                        }
                        : below
                            ? { verdict: 'BELOW_COST', text: below.text }
                            : null;
                if (verdict) {
                    problems.push({
                        lineNo: candidate.lineNo,
                        itemId: candidate.itemId,
                        itemCode: candidate.itemCode,
                        itemName: candidate.itemName,
                        uomId: candidate.uomId,
                        bucketId: candidate.bucketId,
                        level: level.level,
                        verdict: verdict.verdict,
                        message: candidate.itemName ? `${candidate.itemName}: ${verdict.text}` : verdict.text,
                        code: PRICE_VERDICT_CODE[verdict.verdict],
                        ...(verdict.verdict === 'BELOW_COST' && below ? below.fields : {}),
                    });
                }
            }
        });
        return problems;
    }
    branchProblems(candidates, branches, opts = {}) {
        const problems = [];
        const judged = opts.activeLevels ? new Set(opts.activeLevels) : null;
        candidates.forEach((candidate, index) => {
            const own = ownCostOf(candidate);
            for (const branch of branches[index] ?? []) {
                if (!(branch.stockCost > (own ?? 0))) {
                    continue;
                }
                for (const level of candidate.levels) {
                    if (!(level.price > 0) || (judged && !judged.has(level.level))) {
                        continue;
                    }
                    if (!(level.price < branch.stockCost)) {
                        continue;
                    }
                    const name = levelLabel(level.level, opts.levelNames);
                    const text = `${name} ${money(level.price)} is below the stock cost at ${branch.branchName} (${money(branch.stockCost)}).`;
                    problems.push({
                        lineNo: candidate.lineNo,
                        itemId: candidate.itemId,
                        itemCode: candidate.itemCode,
                        itemName: candidate.itemName,
                        uomId: candidate.uomId,
                        bucketId: candidate.bucketId,
                        level: level.level,
                        verdict: 'BELOW_COST',
                        message: candidate.itemName ? `${candidate.itemName}: ${text}` : text,
                        code: PRICE_VERDICT_CODE.BELOW_COST,
                        rule: 'BRANCHES',
                        cost: round2(branch.stockCost),
                        lineCost: own !== null ? round2(own) : null,
                        stockCost: round2(branch.stockCost),
                        branchId: branch.branchId,
                        branchName: branch.branchName,
                        params: paramsOf(candidate, level.level, level.price, opts.levelNames, {
                            cost: money(branch.stockCost),
                            stockCost: money(branch.stockCost),
                            ...(own !== null ? { lineCost: money(own) } : {}),
                            branch: branch.branchName,
                        }),
                    });
                }
            }
        });
        return problems;
    }
    otherBranchStockCosts(client, args) {
        return stock_cost_reader_1.StockCostReader.otherBranches(client, args);
    }
    async priceLevels(client) {
        const rows = await client.$queryRaw `
      SELECT price_lvl_id::int AS id, price_lvl_name AS name, price_lvl_short AS short,
             (price_lvl_is_active IS TRUE AND "price_lvl_isDeleted" IS NOT TRUE) AS active
        FROM fixed.price_levels
       WHERE price_lvl_id BETWEEN 1 AND 4`;
        const byId = new Map(rows.map((row) => [Number(row.id), row]));
        return [1, 2, 3, 4].map((level) => {
            const row = byId.get(level);
            return {
                level,
                name: row?.short?.trim() || row?.name?.trim() || `Price ${'ABCD'[level - 1]}`,
                active: row?.active === true,
            };
        });
    }
    async branchLabels(client, ids) {
        if (!ids.length) {
            return new Map();
        }
        const rows = await client.$queryRaw `
      SELECT br_id::text AS id, COALESCE(NULLIF(btrim(br_short), ''), br_name) AS label
        FROM public.branch_master
       WHERE br_id = ANY(${[...ids]}::uuid[])`;
        return new Map(rows.map((row) => [row.id.toLowerCase(), row.label]));
    }
    async branchOfCompany(client, companyId, branchId) {
        const [row] = await client.$queryRaw `
      SELECT EXISTS (
               SELECT 1
                 FROM public.branch_master
                WHERE br_id = ${branchId}::uuid
                  AND br_comp_id = ${companyId}::uuid
             ) AS "ok"`;
        return row?.ok === true;
    }
    async taxNames(client, ids) {
        if (!ids.length) {
            return new Map();
        }
        const rows = await client.$queryRaw `
      SELECT tax_id::text AS id, tax_name AS name
        FROM inventory.tax_rate_master
       WHERE tax_id = ANY(${[...ids]}::uuid[])`;
        return new Map(rows.map((row) => [row.id.toLowerCase(), row.name]));
    }
    async userBranchId(client, userId) {
        const [row] = await client.$queryRaw `
      SELECT usr_branch_id::text AS "branchId" FROM public.user_master WHERE usr_id = ${userId}::uuid`;
        return typeof row?.branchId === 'string' ? row.branchId : null;
    }
    async findBucketRowForUpdate(tx, candidate, scope, onDate) {
        const [row] = await tx.$queryRaw `
      SELECT ipm_id                   AS "ipmId",
             ipm_effective_from::text AS "effectiveFrom",
             ipm_effective_to::text   AS "effectiveTo"
        FROM inventory.item_price_master p
       WHERE (ipm_company_id IS NOT DISTINCT FROM ${candidate.companyId}::uuid
              OR (ipm_company_id IS NULL
                  AND EXISTS (SELECT 1 FROM inventory.item_master im
                               WHERE im.item_id = p.ipm_item_id AND im.item_company_id = ${candidate.companyId}::uuid)))
         AND ipm_branch_id  IS NOT DISTINCT FROM ${scope.targetBranchId}::uuid
         AND ipm_item_id    = ${candidate.itemId}::uuid
         AND ipm_uc_unit_id = ${candidate.uomId}::uuid
         AND ipm_key_mrp    = COALESCE(${candidate.mrp}::numeric, -1)
         AND ipm_key_sp     = COALESCE(${candidate.salePrice}::numeric, -1)
         AND ${daySql(onDate)} BETWEEN ipm_effective_from AND ipm_effective_to
         AND ipm_is_deleted = false
       ORDER BY (ipm_company_id IS NULL)
       LIMIT 1
       FOR UPDATE OF p
    `;
        return row ?? null;
    }
    async findPriceRows(client, probes, onDate, opts = {}) {
        const inForce = opts.inForce !== false;
        const future = opts.future === true;
        if (!probes.length || (!inForce && !future)) {
            return [];
        }
        const text = (value) => (value === null ? '' : String(value));
        const rows = await client.$queryRaw `
      WITH q AS (
        SELECT (q.ord - 1)::int AS idx, q.company_id::uuid AS company_id, NULLIF(q.branch_id, '')::uuid AS branch_id,
               q.item_id::uuid AS item_id, q.uom_id::uuid AS uom_id,
               COALESCE(NULLIF(q.mrp, '')::numeric, -1) AS key_mrp, COALESCE(NULLIF(q.sp, '')::numeric, -1) AS key_sp
          FROM unnest(${probes.map((p) => p.companyId)}::text[],
                      ${probes.map((p) => text(p.branchId))}::text[],
                      ${probes.map((p) => p.itemId)}::text[],
                      ${probes.map((p) => p.uomId)}::text[],
                      ${probes.map((p) => text(p.mrp))}::text[],
                      ${probes.map((p) => text(p.salePrice))}::text[])
               WITH ORDINALITY AS q(company_id, branch_id, item_id, uom_id, mrp, sp, ord)
      ),
      keyed AS (
        SELECT q.idx, p.ipm_id, p.ipm_effective_from, p.ipm_effective_to, p.ipm_company_id
          FROM q
          JOIN inventory.item_price_master p
            ON p.ipm_item_id = q.item_id
           AND p.ipm_uc_unit_id = q.uom_id
           AND p.ipm_key_mrp = q.key_mrp
           AND p.ipm_key_sp = q.key_sp
           AND p.ipm_branch_id IS NOT DISTINCT FROM q.branch_id
           AND p.ipm_is_deleted = false
           AND (p.ipm_company_id = q.company_id
                OR (p.ipm_company_id IS NULL
                    AND EXISTS (SELECT 1 FROM inventory.item_master im
                                 WHERE im.item_id = p.ipm_item_id AND im.item_company_id = q.company_id)))
      )
      (SELECT DISTINCT ON (k.idx) k.idx AS "index", k.ipm_id::text AS "ipmId",
              k.ipm_effective_from::text AS "effectiveFrom", false AS "future"
         FROM keyed k
        WHERE ${inForce}::boolean
          AND ${daySql(onDate)} BETWEEN k.ipm_effective_from AND k.ipm_effective_to
        ORDER BY k.idx, (k.ipm_company_id IS NULL))
      UNION ALL
      (SELECT k.idx, k.ipm_id::text, k.ipm_effective_from::text, true
         FROM keyed k
        WHERE ${future}::boolean
          AND k.ipm_effective_from > ${daySql(onDate)})
    `;
        return rows
            .map((row) => ({ index: Number(row.index), ipmId: row.ipmId, effectiveFrom: row.effectiveFrom, future: row.future === true }))
            .sort((a, b) => a.index - b.index || a.effectiveFrom.localeCompare(b.effectiveFrom));
    }
    async lockPriceRows(client, ipmIds) {
        const ids = [...new Set(ipmIds.map((id) => id.toLowerCase()))].sort();
        if (!ids.length) {
            return;
        }
        await client.$queryRaw `
      SELECT p.ipm_id
        FROM inventory.item_price_master p
       WHERE p.ipm_id = ANY(${ids}::uuid[])
       ORDER BY p.ipm_id
       FOR UPDATE OF p`;
    }
    async lockPriceKeys(client, keys) {
        for (const key of [...new Set(keys)].sort()) {
            await client.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext('inventory.item_price_master.key'), hashtext(${key})))::int AS locked`;
        }
    }
    async calendar(client) {
        const [row] = await client.$queryRaw `
      SELECT CURRENT_DATE::text AS today,
             (CURRENT_DATE + interval '1 year')::date::text AS latest
    `;
        return row;
    }
    async scheduledRowOwner(client, ipmId) {
        const [row] = await client.$queryRaw `
      SELECT ipm_company_id AS "companyId",
             ipm_branch_id  AS "branchId",
             ipm_is_deleted AS "isDeleted"
        FROM inventory.item_price_master
       WHERE ipm_id = ${ipmId}::uuid
    `;
        return row ?? null;
    }
    async lockScheduledRow(tx, ipmId) {
        const [row] = await tx.$queryRaw `
      SELECT ipm_id                            AS "ipmId",
             ipm_company_id                    AS "companyId",
             ipm_branch_id                     AS "branchId",
             ipm_is_deleted                    AS "isDeleted",
             ipm_effective_from <= CURRENT_DATE AS "started",
             ipm_effective_from::text          AS "effectiveFrom",
             ipm_effective_to::text            AS "effectiveTo"
        FROM inventory.item_price_master
       WHERE ipm_id = ${ipmId}::uuid
       FOR UPDATE
    `;
        return row ?? null;
    }
    async findRowBeforeForUpdate(tx, ipmId) {
        const [row] = await tx.$queryRaw `
      SELECT b.ipm_id AS "ipmId"
        FROM inventory.item_price_master c
        JOIN inventory.item_price_master b
          ON b.ipm_company_id IS NOT DISTINCT FROM c.ipm_company_id
         AND b.ipm_branch_id  IS NOT DISTINCT FROM c.ipm_branch_id
         AND b.ipm_item_id    = c.ipm_item_id
         AND b.ipm_uc_unit_id = c.ipm_uc_unit_id
         AND b.ipm_key_mrp    = c.ipm_key_mrp
         AND b.ipm_key_sp     = c.ipm_key_sp
         AND b.ipm_effective_to = c.ipm_effective_from - 1
         AND b.ipm_is_deleted = false
         AND b.ipm_id <> c.ipm_id
       WHERE c.ipm_id = ${ipmId}::uuid
       FOR UPDATE OF b
    `;
        return row ?? null;
    }
    async listScheduled(companyId, branchId, itemId) {
        const key = (0, stock_voucher_posting_helper_1.bucketKeySql)({
            trackMrp: client_1.Prisma.raw('pol.track_mrp'),
            trackSalePrice: client_1.Prisma.raw('pol.track_sp'),
            mrp: client_1.Prisma.raw('b.sbl_mrp'),
            salePrice: client_1.Prisma.raw('b.sbl_sale_price'),
        });
        const cost = costColumns({ mc: 'mc', sic: 'sic', p: 'f', factor: 'iuc.iuc_to_base_factor' });
        const rows = await this.prisma.$queryRaw `
      WITH f AS (
        SELECT p.*, i.item_code, i.item_name_en, i.item_default_barcode
          FROM inventory.item_price_master p
          JOIN inventory.item_master i ON i.item_id = p.ipm_item_id AND i.item_is_deleted = false
         WHERE p.ipm_is_deleted = false
           AND p.ipm_effective_from > CURRENT_DATE
           AND (p.ipm_company_id IS NULL OR p.ipm_company_id = ${companyId}::uuid)
           AND (p.ipm_branch_id  IS NULL OR p.ipm_branch_id  = ${branchId}::uuid)
           ${itemId ? client_1.Prisma.sql `AND p.ipm_item_id = ${itemId}::uuid` : client_1.Prisma.empty}
      ),
      pol AS (
        SELECT i.item_id,
               COALESCE(stp.stp_track_mrp, false)        AS track_mrp,
               COALESCE(stp.stp_track_sale_price, false) AS track_sp
          FROM inventory.item_master i
          ${(0, stock_voucher_posting_helper_1.effectivePolicyLateral)({
            companyId: client_1.Prisma.sql `${companyId}::uuid`,
            branchId: client_1.Prisma.sql `${branchId}::uuid`,
            itemId: client_1.Prisma.raw('i.item_id'),
            itemGroupId: client_1.Prisma.raw('i.item_group_id'),
            onDate: client_1.Prisma.raw('CURRENT_DATE'),
        })}
         WHERE i.item_id IN (SELECT ipm_item_id FROM f)
      ),
      stock AS (
        SELECT b.sbl_item_id                  AS item_id,
               COALESCE(${key.mrp}, -1)       AS key_mrp,
               COALESCE(${key.salePrice}, -1) AS key_sp,
               SUM(b.sbl_on_hand_qty)         AS qty
          FROM stock.stock_balance b
          JOIN pol ON pol.item_id = b.sbl_item_id
         WHERE b.sbl_company_id = ${companyId}::uuid
           AND b.sbl_branch_id  = ${branchId}::uuid
           AND b.sbl_bucket     = 'SALEABLE'
           AND b.sbl_is_deleted = false
         GROUP BY 1, 2, 3
      ),
      ${mrpCostCte({
            companyId,
            branchId,
            pairs: client_1.Prisma.sql `
          SELECT DISTINCT f.ipm_item_id AS item_id, f.ipm_bucket_mrp AS mrp
            FROM f JOIN pol ON pol.item_id = f.ipm_item_id
           WHERE pol.track_mrp AND f.ipm_bucket_mrp IS NOT NULL`,
        })}
      SELECT f.ipm_item_id          AS "itemId",
             f.item_code            AS "itemCode",
             f.item_default_barcode AS "barcode",
             f.item_name_en         AS "itemName",
             f.ipm_uc_unit_id       AS "uomId",
             u.unit_name            AS "unitName",
             COALESCE(st.qty, 0) / NULLIF(iuc.iuc_to_base_factor, 0) AS "stockQty",
             f.ipm_bucket_mrp       AS "mrp",
             f.ipm_bucket_sp        AS "salePrice",
             (f.ipm_key_mrp <> -1 OR f.ipm_key_sp <> -1) AS "priceIsBucket",
             f.ipm_branch_id        AS "priceBranchId",
             f.ipm_id               AS "bucketId",
             f.ipm_max_price        AS "maxPrice",
             ${cost.rate}           AS "costRate",
             ${cost.wot}            AS "costWot",
             ${cost.basis}          AS "costBasis",
             f.ipm_min_price        AS "minPrice",
             f.ipm_round_off        AS "roundOff",
             f.ipm_sales_price_a    AS "priceA",
             f.ipm_sales_price_b    AS "priceB",
             f.ipm_sales_price_c    AS "priceC",
             f.ipm_sales_price_d    AS "priceD",
             f.ipm_effective_from::text AS "effectiveFrom",
             f.ipm_effective_to::text   AS "effectiveTo",
             COALESCE(pk.ipm_id, p.ipm_id) AS "previousId",
             CASE WHEN pk.ipm_id IS NOT NULL THEN pk.ipm_branch_id ELSE p.ipm_branch_id END
                                    AS "previousBranchId",
             CASE WHEN pk.ipm_id IS NOT NULL THEN pk.ipm_sales_price_a ELSE p.ipm_sales_price_a END
                                    AS "previousA",
             CASE WHEN pk.ipm_id IS NOT NULL THEN pk.ipm_sales_price_b ELSE p.ipm_sales_price_b END
                                    AS "previousB",
             CASE WHEN pk.ipm_id IS NOT NULL THEN pk.ipm_sales_price_c ELSE p.ipm_sales_price_c END
                                    AS "previousC",
             CASE WHEN pk.ipm_id IS NOT NULL THEN pk.ipm_sales_price_d ELSE p.ipm_sales_price_d END
                                    AS "previousD"
        FROM f
        JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = f.ipm_uc_unit_id
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
        LEFT JOIN pol ON pol.item_id = f.ipm_item_id
        LEFT JOIN stock st
               ON st.item_id = f.ipm_item_id AND st.key_mrp = f.ipm_key_mrp AND st.key_sp = f.ipm_key_sp
        LEFT JOIN mrp_cost mc
               ON pol.track_mrp AND mc.item_id = f.ipm_item_id AND mc.mrp = f.ipm_bucket_mrp
        LEFT JOIN stock.stock_item_cost sic
               ON sic.sic_company_id = ${companyId}::uuid
              AND sic.sic_branch_id  = ${branchId}::uuid
              AND sic.sic_item_id    = f.ipm_item_id
              AND sic.sic_is_deleted = false
        LEFT JOIN LATERAL (
          SELECT k.*
            FROM inventory.item_price_master k
           WHERE k.ipm_is_deleted = false
             AND k.ipm_company_id IS NOT DISTINCT FROM f.ipm_company_id
             AND k.ipm_branch_id  IS NOT DISTINCT FROM f.ipm_branch_id
             AND k.ipm_item_id    = f.ipm_item_id
             AND k.ipm_uc_unit_id = f.ipm_uc_unit_id
             AND k.ipm_key_mrp    = f.ipm_key_mrp
             AND k.ipm_key_sp     = f.ipm_key_sp
             AND k.ipm_effective_to = f.ipm_effective_from - 1
           LIMIT 1
        ) pk ON true
        ${effectivePriceLateral({
            itemId: client_1.Prisma.raw('f.ipm_item_id'),
            uomId: client_1.Prisma.raw('f.ipm_uc_unit_id'),
            mrp: client_1.Prisma.raw('f.ipm_bucket_mrp'),
            salePrice: client_1.Prisma.raw('f.ipm_bucket_sp'),
            companyId,
            branchId,
            onDate: client_1.Prisma.raw('(f.ipm_effective_from - 1)'),
        })}
       ORDER BY f.item_name_en, f.ipm_item_id, iuc.iuc_unit_slno, f.ipm_uc_unit_id,
                f.ipm_effective_from, f.ipm_key_mrp, f.ipm_key_sp,
                (f.ipm_branch_id IS NOT NULL), f.ipm_id
    `;
        const amount = (value) => (value === null ? 0 : (0, module_service_utils_1.toNumber)(value));
        return rows.map((row) => ({
            ...this.toGridRecord(row),
            effectiveFrom: row.effectiveFrom,
            effectiveTo: row.effectiveTo,
            previous: row.previousId === null
                ? null
                : {
                    bucketId: row.previousId,
                    priceScope: row.previousBranchId === null ? 'CHAIN' : 'BRANCH',
                    prices: [
                        amount(row.previousA),
                        amount(row.previousB),
                        amount(row.previousC),
                        amount(row.previousD),
                    ],
                },
        }));
    }
    async snapshotRows(tx, ipmIds) {
        if (!ipmIds.length) {
            return new Map();
        }
        const rows = await tx.$queryRaw `
      SELECT p.ipm_id::text AS id, to_jsonb(p) AS row
        FROM inventory.item_price_master p
       WHERE p.ipm_id = ANY(${[...ipmIds]}::uuid[])
    `;
        return new Map(rows.map((r) => [r.id, r.row]));
    }
    async listNoStock(tx, ipmIds, companyId, branchId) {
        if (!ipmIds.length) {
            return [];
        }
        const key = (0, stock_voucher_posting_helper_1.bucketKeySql)({
            trackMrp: client_1.Prisma.raw('COALESCE(stp.stp_track_mrp, false)'),
            trackSalePrice: client_1.Prisma.raw('COALESCE(stp.stp_track_sale_price, false)'),
            mrp: client_1.Prisma.raw('b.sbl_mrp'),
            salePrice: client_1.Prisma.raw('b.sbl_sale_price'),
        });
        const rows = await tx.$queryRaw `
      SELECT pr.ipm_id         AS "bucketId",
             pr.ipm_item_id    AS "itemId",
             i.item_code      AS "itemCode",
             i.item_name_en   AS "itemName",
             pr.ipm_uc_unit_id AS "uomId",
             u.unit_name      AS "unitName",
             pr.ipm_bucket_mrp AS "mrp",
             pr.ipm_bucket_sp  AS "salePrice"
        FROM inventory.item_price_master pr
        JOIN inventory.item_master i ON i.item_id = pr.ipm_item_id
        LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = pr.ipm_uc_unit_id
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
        ${(0, stock_voucher_posting_helper_1.effectivePolicyLateral)({
            companyId: client_1.Prisma.sql `${companyId}::uuid`,
            branchId: client_1.Prisma.sql `${branchId}::uuid`,
            itemId: client_1.Prisma.raw('pr.ipm_item_id'),
            itemGroupId: client_1.Prisma.raw('i.item_group_id'),
            onDate: client_1.Prisma.raw('CURRENT_DATE'),
        })}
       WHERE pr.ipm_id = ANY(${[...ipmIds]}::uuid[])
         AND COALESCE((
               SELECT SUM(b.sbl_on_hand_qty)
                 FROM stock.stock_balance b
                WHERE b.sbl_item_id    = pr.ipm_item_id
                  AND b.sbl_company_id = ${companyId}::uuid
                  AND b.sbl_branch_id  = ${branchId}::uuid
                  AND b.sbl_bucket     = 'SALEABLE'
                  AND b.sbl_is_deleted = false
                  AND COALESCE(${key.mrp}, -1)       = pr.ipm_key_mrp
                  AND COALESCE(${key.salePrice}, -1) = pr.ipm_key_sp
             ), 0) <= 0
       ORDER BY i.item_name_en, pr.ipm_id
    `;
        return rows.map((row) => ({
            ...row,
            mrp: row.mrp === null ? null : (0, module_service_utils_1.toNumber)(row.mrp),
            salePrice: row.salePrice === null ? null : (0, module_service_utils_1.toNumber)(row.salePrice),
        }));
    }
    async listPriceLines(args, client = this.prisma) {
        const key = (0, stock_voucher_posting_helper_1.bucketKeySql)({
            trackMrp: client_1.Prisma.raw('pol.track_mrp'),
            trackSalePrice: client_1.Prisma.raw('pol.track_sp'),
            mrp: client_1.Prisma.raw('b.sbl_mrp'),
            salePrice: client_1.Prisma.raw('b.sbl_sale_price'),
        });
        const gridCost = costColumns({ mc: 'mc', sic: 'sic', p: 'p', factor: 'un.factor' });
        const stock = (0, stock_cost_reader_1.stockCostColumns)({
            mc: 'mc',
            sic: 'sic',
            factor: 'un.factor',
            mrpKey: 'k.key_mrp <> -1',
            none: 'pol.track_mrp AND k.key_mrp = -1',
        });
        const co = args.companyId;
        const br = args.branchId;
        const exact = client_1.Prisma.raw('(p.ipm_id IS NOT NULL AND p.ipm_key_mrp = k.key_mrp AND p.ipm_key_sp = k.key_sp)');
        const itemIds = args.itemIds?.length ? [...args.itemIds] : null;
        const rows = await client.$queryRaw `
      WITH items AS (
        SELECT i.item_id, i.item_code, i.item_name_en, i.item_group_id, i.item_default_barcode,
               i.item_company_id, i.item_track_preset_id
          FROM inventory.item_master i
         WHERE i.item_is_deleted = false
           AND (i.item_company_id IS NULL OR i.item_company_id = ${co}::uuid)
           AND (i.item_branch_id  IS NULL OR i.item_branch_id  = ${br}::uuid)
           AND (${args.itemGroupId ?? null}::uuid IS NULL OR i.item_group_id = ${args.itemGroupId ?? null}::uuid)
           AND (${args.itemBrandId ?? null}::uuid IS NULL OR i.item_brand_id = ${args.itemBrandId ?? null}::uuid)
           AND (${args.itemSectionId ?? null}::uuid IS NULL OR i.item_section_id = ${args.itemSectionId ?? null}::uuid)
           AND (${args.supplierId ?? null}::uuid IS NULL OR i.item_supplier_id = ${args.supplierId ?? null}::uuid)
           AND (${args.itemId ?? null}::uuid IS NULL OR i.item_id = ${args.itemId ?? null}::uuid)
           AND (${itemIds}::uuid[] IS NULL OR i.item_id = ANY(${itemIds}::uuid[]))
           ${this.popupFilter(args)}
      ),
      pol AS (
        SELECT items.item_id,
               COALESCE(stp.stp_track_mrp, false)        AS track_mrp,
               COALESCE(stp.stp_track_sale_price, false) AS track_sp
          FROM items
          ${(0, stock_voucher_posting_helper_1.effectivePolicyLateral)({
            companyId: client_1.Prisma.sql `${co}::uuid`,
            branchId: client_1.Prisma.sql `${br}::uuid`,
            itemId: client_1.Prisma.raw('items.item_id'),
            itemGroupId: client_1.Prisma.raw('items.item_group_id'),
            onDate: client_1.Prisma.raw('CURRENT_DATE'),
        })}
      ),
      stock AS (
        SELECT b.sbl_item_id AS item_id,
               ${key.mrp}       AS mrp,
               ${key.salePrice} AS sp,
               SUM(b.sbl_on_hand_qty) AS qty
          FROM stock.stock_balance b
          JOIN pol ON pol.item_id = b.sbl_item_id
         WHERE b.sbl_company_id = ${co}::uuid
           AND b.sbl_branch_id  = ${br}::uuid
           AND b.sbl_bucket     = 'SALEABLE'
           AND b.sbl_is_deleted = false
         GROUP BY 1, 2, 3
        HAVING SUM(b.sbl_on_hand_qty) <> 0
      ),
      page AS (
        SELECT items.item_id
          FROM items
         WHERE ${args.unpricedOnly === true} = false
            OR EXISTS (
                 SELECT 1
                   FROM stock st
                   JOIN inventory.item_unit_conversion iuc
                     ON iuc.iuc_item_id = st.item_id AND iuc.iuc_is_deleted = false
                    AND iuc.iuc_is_active = true
                  WHERE st.item_id = items.item_id
                    AND NOT EXISTS (
                          SELECT 1
                            FROM inventory.item_price_master p
                           WHERE p.ipm_item_id    = st.item_id
                             AND p.ipm_uc_unit_id = iuc.iuc_id
                             AND p.ipm_is_deleted = false
                             AND CURRENT_DATE BETWEEN p.ipm_effective_from AND p.ipm_effective_to
                             AND (p.ipm_company_id IS NULL OR p.ipm_company_id = ${co}::uuid)
                             AND (p.ipm_branch_id  IS NULL OR p.ipm_branch_id  = ${br}::uuid)
                             AND p.ipm_key_mrp = COALESCE(st.mrp, -1)
                             AND p.ipm_key_sp  = COALESCE(st.sp, -1)))
         ORDER BY items.item_name_en, items.item_id
         LIMIT ${args.limit} OFFSET ${args.offset}
      ),
      units AS (
        SELECT iuc.iuc_id, iuc.iuc_item_id AS item_id, iuc.iuc_unit_slno,
               iuc.iuc_to_base_factor AS factor, iuc.iuc_is_default_unit, u.unit_name
          FROM page
          JOIN inventory.item_unit_conversion iuc
            ON iuc.iuc_item_id = page.item_id AND iuc.iuc_is_deleted = false
           AND iuc.iuc_is_active = true   -- review NIT 3: an inactive unit is not listed (as menu 244)
          LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
      ),
      keys AS (
        SELECT un.iuc_id, un.item_id, (-1)::numeric AS key_mrp, (-1)::numeric AS key_sp
          FROM units un
        UNION
        SELECT un.iuc_id, un.item_id, p.ipm_key_mrp, p.ipm_key_sp
          FROM units un
          JOIN pol ON pol.item_id = un.item_id
          JOIN inventory.item_price_master p
            ON p.ipm_item_id    = un.item_id
           AND p.ipm_uc_unit_id = un.iuc_id
           AND p.ipm_is_deleted = false
           AND CURRENT_DATE BETWEEN p.ipm_effective_from AND p.ipm_effective_to
           AND (p.ipm_company_id IS NULL OR p.ipm_company_id = ${co}::uuid)
           AND (p.ipm_branch_id  IS NULL OR p.ipm_branch_id  = ${br}::uuid)
         WHERE (p.ipm_key_mrp <> -1 OR p.ipm_key_sp <> -1)
           AND (p.ipm_key_mrp = -1 OR pol.track_mrp)
           AND (p.ipm_key_sp  = -1 OR pol.track_sp)
        UNION
        SELECT un.iuc_id, un.item_id, COALESCE(st.mrp, -1), COALESCE(st.sp, -1)
          FROM units un
          JOIN stock st ON st.item_id = un.item_id
      ),
      ${mrpCostCte({
            companyId: co,
            branchId: br,
            pairs: client_1.Prisma.sql `SELECT DISTINCT item_id, key_mrp AS mrp FROM keys WHERE key_mrp <> -1`,
        })},
      item_stock AS (
        SELECT st.item_id, SUM(st.qty) AS qty FROM stock st GROUP BY st.item_id
      ),
      shown_unit AS (
        SELECT DISTINCT ON (un.item_id) un.item_id, un.unit_name, un.factor
          FROM units un
         ORDER BY un.item_id, un.iuc_is_default_unit DESC NULLS LAST, (un.factor = 1) DESC, un.iuc_unit_slno
      )
      SELECT (SELECT count(*) FROM page)  AS "pageItems",
             items.item_id                AS "itemId",
             items.item_code              AS "itemCode",
             items.item_default_barcode   AS "barcode",
             items.item_name_en           AS "itemName",
             un.iuc_id                    AS "uomId",
             un.unit_name                 AS "unitName",
             COALESCE(st.qty, 0) / NULLIF(un.factor, 0) AS "stockQty",
             NULLIF(k.key_mrp, -1)        AS "mrp",
             NULLIF(k.key_sp, -1)         AS "salePrice",
             k.key_mrp                    AS "keyMrp",
             k.key_sp                     AS "keySp",
             ${exact}                     AS "exact",
             p.p_is_bucket                AS "priceIsBucket",
             p.ipm_branch_id              AS "priceBranchId",
             p.ipm_id                     AS "bucketId",
             p.ipm_max_price              AS "maxPrice",
             ${gridCost.rate}             AS "costRate",
             ${gridCost.wot}              AS "costWot",
             ${gridCost.basis}            AS "costBasis",
             p.ipm_min_price              AS "minPrice",
             p.ipm_round_off              AS "roundOff",
             p.ipm_sales_price_a          AS "priceA",
             p.ipm_sales_price_b          AS "priceB",
             p.ipm_sales_price_c          AS "priceC",
             p.ipm_sales_price_d          AS "priceD",
             CASE WHEN ${exact} THEN p.ipm_cost_price END AS "lineCost",
             CASE WHEN ${exact} THEN p.ipm_cost_wot   END AS "lineCostWot",
             CASE WHEN ${exact} THEN p.ipm_price_a_markup_perc END AS "markupA",
             CASE WHEN ${exact} THEN p.ipm_price_b_markup_perc END AS "markupB",
             CASE WHEN ${exact} THEN p.ipm_price_c_markup_perc END AS "markupC",
             CASE WHEN ${exact} THEN p.ipm_price_d_markup_perc END AS "markupD",
             ${stock.wot}                 AS "stockCostWot",
             ${stock.basis}               AS "stockCostBasis",
             COALESCE(NULLIF(btrim(p.ipm_profit_type), ''), 'By User') AS "profitType",
             CASE WHEN ${exact}
                  THEN COALESCE(p.ipm_company_id,
                                CASE WHEN items.item_company_id = ${co}::uuid THEN items.item_company_id END)
                  ELSE ${co}::uuid END   AS "companyId",
             cmp.comp_label               AS "companyName",
             CASE WHEN ${exact} THEN brn.br_label END AS "branchName",
             un.factor                    AS "unitFactor",
             un.iuc_unit_slno             AS "unitSlNo",
             un.iuc_is_default_unit       AS "isDefaultUnit",
             grp.itg_name                 AS "itemGroupName",
             spt.spt_name                 AS "trackPresetName",
             pol.track_mrp                AS "trackMrp",
             pol.track_sp                 AS "trackSalePrice",
             items.item_company_id        AS "itemCompanyId",
             COALESCE(ist.qty, 0) / NULLIF(su.factor, 0) AS "itemStockQty",
             su.unit_name                 AS "itemStockUnit"
        FROM keys k
        JOIN units un ON un.iuc_id = k.iuc_id
        JOIN items    ON items.item_id = k.item_id
        JOIN pol      ON pol.item_id = k.item_id
        LEFT JOIN stock st
               ON st.item_id = k.item_id AND COALESCE(st.mrp, -1) = k.key_mrp AND COALESCE(st.sp, -1) = k.key_sp
        LEFT JOIN mrp_cost mc ON mc.item_id = k.item_id AND mc.mrp = k.key_mrp AND k.key_mrp <> -1
        LEFT JOIN stock.stock_item_cost sic
               ON sic.sic_company_id = ${co}::uuid
              AND sic.sic_branch_id  = ${br}::uuid
              AND sic.sic_item_id    = k.item_id
              AND sic.sic_is_deleted = false
        LEFT JOIN item_stock ist ON ist.item_id = k.item_id
        LEFT JOIN shown_unit su  ON su.item_id = k.item_id
        LEFT JOIN inventory.item_group_master grp ON grp.itg_id = items.item_group_id
        LEFT JOIN stock.stock_track_preset spt
               ON spt.spt_id = COALESCE(items.item_track_preset_id, grp.itg_track_preset_id)
        ${effectivePriceLateral({
            itemId: client_1.Prisma.raw('k.item_id'),
            uomId: client_1.Prisma.raw('k.iuc_id'),
            mrp: client_1.Prisma.raw('NULLIF(k.key_mrp, -1)'),
            salePrice: client_1.Prisma.raw('NULLIF(k.key_sp, -1)'),
            companyId: co,
            branchId: br,
            onDate: client_1.Prisma.raw('CURRENT_DATE'),
        })}
        LEFT JOIN LATERAL (
          SELECT COALESCE(NULLIF(btrim(c.comp_short), ''), c.comp_name) AS comp_label
            FROM public.companys c
           WHERE c.comp_id = CASE WHEN ${exact}
                                  THEN COALESCE(p.ipm_company_id,
                                                CASE WHEN items.item_company_id = ${co}::uuid THEN items.item_company_id END)
                                  ELSE ${co}::uuid END
        ) cmp ON true
        LEFT JOIN LATERAL (
          SELECT COALESCE(NULLIF(btrim(b.br_short), ''), b.br_name) AS br_label
            FROM public.branch_master b
           WHERE b.br_id = p.ipm_branch_id
        ) brn ON true
       ORDER BY items.item_name_en, items.item_id, un.iuc_unit_slno, un.iuc_id,
                (k.key_mrp <> -1 OR k.key_sp <> -1), k.key_mrp, k.key_sp
    `;
        const amount = (value) => value === null || value === undefined ? null : (0, module_service_utils_1.toNumber)(value);
        const items = rows.map((row) => {
            const headlineKey = (0, module_service_utils_1.toNumber)(row.keyMrp) === -1 && (0, module_service_utils_1.toNumber)(row.keySp) === -1;
            const stockQty = amount(row.stockQty) ?? 0;
            const lineKind = row.exact
                ? headlineKey
                    ? 'HEADLINE'
                    : (0, module_service_utils_1.toNumber)(row.keySp) !== -1
                        ? 'SOLD_AT'
                        : 'MRP'
                : headlineKey && stockQty === 0
                    ? 'HEADLINE'
                    : 'NO_PRICE';
            return {
                ...this.toGridRecord(row),
                lineKind,
                lineCost: amount(row.lineCost),
                lineCostWot: amount(row.lineCostWot),
                stockCostWot: amount(row.stockCostWot),
                stockCostBasis: row.stockCostBasis,
                profitType: row.profitType,
                companyId: row.companyId,
                companyName: row.companyName,
                branchId: row.exact ? row.priceBranchId : null,
                branchName: row.exact ? row.branchName : null,
                unitFactor: amount(row.unitFactor) ?? 1,
                unitSlNo: row.unitSlNo ?? 0,
                isDefaultUnit: row.isDefaultUnit === true,
                itemGroupName: row.itemGroupName,
                trackPresetName: row.trackPresetName,
                trackMrp: row.trackMrp,
                trackSalePrice: row.trackSalePrice,
                itemCompanyId: row.itemCompanyId,
                itemStockQty: amount(row.itemStockQty) ?? 0,
                itemStockUnit: row.itemStockUnit,
                storedMarkups: [
                    amount(row.markupA),
                    amount(row.markupB),
                    amount(row.markupC),
                    amount(row.markupD),
                ],
            };
        });
        const count = rows.length ? Number(rows[0].pageItems) : 0;
        return { items, meta: { limit: args.limit, offset: args.offset, count, lines: items.length } };
    }
    async lockPriceRow(tx, ipmId) {
        const [row] = await tx.$queryRaw `
      SELECT p.ipm_id         AS "ipmId",
             p.ipm_company_id AS "companyId",
             p.ipm_branch_id  AS "branchId",
             p.ipm_item_id    AS "itemId",
             p.ipm_uc_unit_id AS "uomId",
             p.ipm_key_mrp    AS "keyMrp",
             p.ipm_key_sp     AS "keySp",
             p.ipm_is_deleted AS "isDeleted",
             i.item_name_en   AS "itemName",
             u.unit_name      AS "unitName"
        FROM inventory.item_price_master p
        LEFT JOIN inventory.item_master i ON i.item_id = p.ipm_item_id
        LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = p.ipm_uc_unit_id
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
       WHERE p.ipm_id = ${ipmId}::uuid
       FOR UPDATE OF p
    `;
        return row
            ? {
                ...row,
                keyMrp: (0, module_service_utils_1.toNumber)(row.keyMrp),
                keySp: (0, module_service_utils_1.toNumber)(row.keySp),
                itemName: row.itemName ?? '',
            }
            : null;
    }
    async liveOwnRowsOfKey(tx, line) {
        return tx.$queryRaw `
      SELECT p.ipm_id AS "ipmId", p.ipm_effective_from::text AS "effectiveFrom"
        FROM inventory.item_price_master p
       WHERE p.ipm_company_id IS NOT DISTINCT FROM ${line.companyId}::uuid
         AND p.ipm_branch_id  = ${line.branchId}::uuid
         AND p.ipm_item_id    = ${line.itemId}::uuid
         AND p.ipm_uc_unit_id = ${line.uomId}::uuid
         AND p.ipm_key_mrp    = ${line.keyMrp}::numeric
         AND p.ipm_key_sp     = ${line.keySp}::numeric
         AND p.ipm_is_deleted = false
         AND p.ipm_effective_to >= CURRENT_DATE
       ORDER BY p.ipm_effective_from, p.ipm_id
       FOR UPDATE OF p
    `;
    }
    async priceAfterRemoval(tx, args) {
        const [row] = await tx.$queryRaw `
      SELECT p.ipm_id AS "ipmId", p.ipm_branch_id AS "branchId",
             p.ipm_key_mrp AS "keyMrp", p.ipm_key_sp AS "keySp",
             p.ipm_sales_price_a AS "priceA", p.ipm_sales_price_b AS "priceB",
             p.ipm_sales_price_c AS "priceC", p.ipm_sales_price_d AS "priceD"
        FROM inventory.item_price_master p
       WHERE p.ipm_item_id    = ${args.itemId}::uuid
         AND p.ipm_uc_unit_id = ${args.uomId}::uuid
         AND p.ipm_is_deleted = false
         AND CURRENT_DATE BETWEEN p.ipm_effective_from AND p.ipm_effective_to
         AND (p.ipm_company_id IS NULL OR p.ipm_company_id = ${args.companyId}::uuid)
         AND (p.ipm_branch_id  IS NULL OR p.ipm_branch_id  = ${args.branchId}::uuid)
         AND (   (p.ipm_key_mrp = ${args.keyMrp}::numeric AND p.ipm_key_sp = ${args.keySp}::numeric)
              OR (p.ipm_key_mrp = -1 AND p.ipm_key_sp = -1))
         AND NOT (p.ipm_id = ANY(${[...args.excludeIds]}::uuid[]))
       ORDER BY (p.ipm_key_mrp = ${args.keyMrp}::numeric AND p.ipm_key_sp = ${args.keySp}::numeric) DESC,
                (p.ipm_branch_id IS NULL), (p.ipm_company_id IS NULL), p.ipm_id
       LIMIT 1
    `;
        if (!row) {
            return null;
        }
        const amount = (value) => (value === null ? 0 : (0, module_service_utils_1.toNumber)(value));
        return {
            ipmId: row.ipmId,
            branchId: row.branchId,
            keyMrp: (0, module_service_utils_1.toNumber)(row.keyMrp),
            keySp: (0, module_service_utils_1.toNumber)(row.keySp),
            prices: [amount(row.priceA), amount(row.priceB), amount(row.priceC), amount(row.priceD)],
        };
    }
    gridStatement(args) {
        const key = (0, stock_voucher_posting_helper_1.bucketKeySql)({
            trackMrp: client_1.Prisma.raw('pol.track_mrp'),
            trackSalePrice: client_1.Prisma.raw('pol.track_sp'),
            mrp: client_1.Prisma.raw('b.sbl_mrp'),
            salePrice: client_1.Prisma.raw('b.sbl_sale_price'),
        });
        const gridCost = costColumns({
            mc: 'mc',
            sic: 'sic',
            p: 'p',
            factor: 'iuc.iuc_to_base_factor',
        });
        return client_1.Prisma.sql `
      WITH items AS (
        SELECT i.item_id, i.item_code, i.item_name_en, i.item_group_id, i.item_default_barcode
          FROM inventory.item_master i
         WHERE i.item_is_deleted = false
           AND (i.item_company_id IS NULL OR i.item_company_id = ${args.companyId}::uuid)
           AND (i.item_branch_id  IS NULL OR i.item_branch_id  = ${args.branchId}::uuid)
           ${args.itemFilter}
      ),
      pol AS (
        SELECT items.item_id,
               COALESCE(stp.stp_track_mrp, false)        AS track_mrp,
               COALESCE(stp.stp_track_sale_price, false) AS track_sp
          FROM items
          ${(0, stock_voucher_posting_helper_1.effectivePolicyLateral)({
            companyId: client_1.Prisma.sql `${args.companyId}::uuid`,
            branchId: client_1.Prisma.sql `${args.branchId}::uuid`,
            itemId: client_1.Prisma.raw('items.item_id'),
            itemGroupId: client_1.Prisma.raw('items.item_group_id'),
            onDate: client_1.Prisma.raw('CURRENT_DATE'),
        })}
      ),
      stock AS (
        SELECT b.sbl_item_id AS item_id,
               ${key.mrp}       AS mrp,
               ${key.salePrice} AS sp,
               SUM(b.sbl_on_hand_qty) AS qty
          FROM stock.stock_balance b
          JOIN pol ON pol.item_id = b.sbl_item_id
         WHERE b.sbl_company_id = ${args.companyId}::uuid
           AND b.sbl_branch_id  = ${args.branchId}::uuid
           AND b.sbl_bucket     = 'SALEABLE'
           AND b.sbl_is_deleted = false
         GROUP BY 1, 2, 3
        HAVING SUM(b.sbl_on_hand_qty) <> 0
      ),
      -- Notes 75: one cost probe per item × MRP in stock (the stock CTE's mrp
      -- is already blanked: non-null only for an MRP-tracked item).
      ${mrpCostCte({
            companyId: args.companyId,
            branchId: args.branchId,
            pairs: client_1.Prisma.sql `SELECT DISTINCT item_id, mrp FROM stock WHERE mrp IS NOT NULL`,
        })},
      buckets AS (
        SELECT item_id, mrp, sp, qty FROM stock
        UNION ALL
        SELECT items.item_id, NULL::numeric, NULL::numeric, 0::numeric
          FROM items
         WHERE NOT EXISTS (SELECT 1 FROM stock s WHERE s.item_id = items.item_id)
      )
      SELECT items.item_id      AS "itemId",
             items.item_code    AS "itemCode",
             items.item_default_barcode AS "barcode",
             items.item_name_en AS "itemName",
             iuc.iuc_id         AS "uomId",
             u.unit_name        AS "unitName",
             bk.qty / NULLIF(iuc.iuc_to_base_factor, 0) AS "stockQty",
             bk.mrp             AS "mrp",
             bk.sp              AS "salePrice",
             p.p_is_bucket      AS "priceIsBucket",
             p.ipm_branch_id    AS "priceBranchId",
             p.ipm_id           AS "bucketId",
             p.ipm_max_price    AS "maxPrice",
             ${gridCost.rate}   AS "costRate",
             ${gridCost.wot}    AS "costWot",
             ${gridCost.basis}  AS "costBasis",
             p.ipm_min_price    AS "minPrice",
             p.ipm_round_off    AS "roundOff",
             p.ipm_sales_price_a AS "priceA",
             p.ipm_sales_price_b AS "priceB",
             p.ipm_sales_price_c AS "priceC",
             p.ipm_sales_price_d AS "priceD"
        FROM buckets bk
        JOIN items ON items.item_id = bk.item_id
        JOIN inventory.item_unit_conversion iuc
          ON iuc.iuc_item_id = bk.item_id AND iuc.iuc_is_deleted = false
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
        LEFT JOIN mrp_cost mc ON mc.item_id = bk.item_id AND mc.mrp = bk.mrp
        LEFT JOIN stock.stock_item_cost sic
               ON sic.sic_company_id = ${args.companyId}::uuid
              AND sic.sic_branch_id  = ${args.branchId}::uuid
              AND sic.sic_item_id    = bk.item_id
              AND sic.sic_is_deleted = false
        ${effectivePriceLateral({
            itemId: client_1.Prisma.raw('bk.item_id'),
            uomId: client_1.Prisma.raw('iuc.iuc_id'),
            mrp: client_1.Prisma.raw('bk.mrp'),
            salePrice: client_1.Prisma.raw('bk.sp'),
            companyId: args.companyId,
            branchId: args.branchId,
            onDate: client_1.Prisma.raw('CURRENT_DATE'),
        })}
       ORDER BY items.item_name_en, items.item_id, iuc.iuc_unit_slno, iuc.iuc_id,
                bk.mrp DESC NULLS LAST, bk.sp DESC NULLS LAST
    `;
    }
    toGridRecord(row) {
        const amount = (value) => (value === null ? 0 : (0, module_service_utils_1.toNumber)(value));
        return {
            itemId: row.itemId,
            itemCode: row.itemCode,
            barcode: row.barcode,
            itemName: row.itemName,
            uomId: row.uomId,
            unitName: row.unitName,
            stockQty: amount(row.stockQty),
            mrp: row.mrp === null ? null : (0, module_service_utils_1.toNumber)(row.mrp),
            salePrice: row.salePrice === null ? null : (0, module_service_utils_1.toNumber)(row.salePrice),
            maxPrice: amount(row.maxPrice),
            priceSource: row.priceIsBucket ? 'BUCKET' : 'MASTER',
            priceScope: row.bucketId === null ? null : row.priceBranchId === null ? 'CHAIN' : 'BRANCH',
            bucketId: row.bucketId,
            costRate: amount(row.costRate),
            costWot: amount(row.costWot),
            costBasis: row.costBasis,
            minPrice: amount(row.minPrice),
            roundOff: amount(row.roundOff),
            prices: [amount(row.priceA), amount(row.priceB), amount(row.priceC), amount(row.priceD)],
        };
    }
};
exports.PriceBucketGateway = PriceBucketGateway;
exports.PriceBucketGateway = PriceBucketGateway = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], PriceBucketGateway);
//# sourceMappingURL=price-bucket.gateway.js.map