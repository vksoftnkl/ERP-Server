"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockConversionGateway = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const stock_voucher_posting_helper_1 = require("../stock-voucher/stock-voucher-posting.helper");
const stock_conversion_rules_1 = require("./stock-conversion.rules");
const unique = (ids) => [
    ...new Set(ids.filter((id) => !!id)),
];
let StockConversionGateway = class StockConversionGateway {
    async items(client, ids) {
        const list = unique(ids);
        if (!list.length)
            return new Map();
        const rows = await client.$queryRaw `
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
        return new Map(rows.map((r) => [
            r.itemId,
            {
                ...r,
                packingCharge: (0, stock_conversion_rules_1.D)(r.packingCharge),
                scrapRate: r.scrapRate === null ? null : (0, stock_conversion_rules_1.D)(r.scrapRate),
                bigFactor: r.bigFactor === null ? null : (0, stock_conversion_rules_1.D)(r.bigFactor),
                countMinKg: r.countMinKg === null ? null : (0, stock_conversion_rules_1.D)(r.countMinKg),
                countMaxKg: r.countMaxKg === null ? null : (0, stock_conversion_rules_1.D)(r.countMaxKg),
            },
        ]));
    }
    async lastArrivals(client, s, ids) {
        const list = unique(ids);
        if (!list.length)
            return new Map();
        const from = Number(s.accYear.slice(0, 4));
        const years = [`${from - 1}-${from}`, s.accYear.trim()];
        const rows = await client.$queryRaw `
      SELECT DISTINCT ON (a.item_id) a.item_id AS "itemId", a.kg / a.birds AS "perCount", a.refno, a.doc_date::text AS "docDate"
        FROM (SELECT l.gri_item_id AS item_id, l.gri_received_qty * l.gri_to_base_factor AS kg, l.gri_received_count AS birds,
                     h.grn_refno AS refno, h.grn_doc_date AS doc_date, h.grn_doc_datetime AS at
                FROM purchase.pur_grn_item l
                JOIN purchase.pur_grn h ON h.grn_id = l.gri_grn_id AND h.grn_acc_year = l.gri_acc_year
               WHERE l.gri_item_id = ANY(${list}::uuid[]) AND l.gri_acc_year = ANY(${years}::bpchar[])
                 AND l.gri_received_count > 0 AND NOT l.gri_is_deleted
                 AND h.grn_company_id = ${s.companyId}::uuid AND h.grn_branch_id = ${s.branchId}::uuid
                 AND h.grn_status = 'POSTED' AND NOT h.grn_is_deleted AND h.grn_doc_date <= ${s.onDate}::date
              UNION ALL
              SELECT l.pii_item_id, l.pii_received_qty * l.pii_to_base_factor, l.pii_received_count,
                     h.pi_refno, h.pi_doc_date, h.pi_doc_datetime
                FROM purchase.pur_invoice_item l
                JOIN purchase.pur_invoice h ON h.pi_id = l.pii_pi_id AND h.pi_acc_year = l.pii_acc_year
               WHERE l.pii_item_id = ANY(${list}::uuid[]) AND l.pii_acc_year = ANY(${years}::bpchar[])
                 AND l.pii_received_count > 0 AND NOT l.pii_is_deleted
                 AND h.pi_company_id = ${s.companyId}::uuid AND h.pi_branch_id = ${s.branchId}::uuid
                 AND h.pi_status = 'POSTED' AND NOT h.pi_is_deleted AND h.pi_doc_date <= ${s.onDate}::date) a
       WHERE a.kg > 0
       ORDER BY a.item_id, a.doc_date DESC, a.at DESC`;
        return new Map(rows.map((r) => [r.itemId, { perCount: (0, stock_conversion_rules_1.D)(r.perCount).toDecimalPlaces(6), refno: r.refno, docDate: r.docDate }]));
    }
    async policies(client, scope, ids) {
        const list = unique(ids);
        if (!list.length)
            return new Map();
        const rows = await client.$queryRaw `
      SELECT itm.item_id AS "itemId",
             upper(COALESCE(stp.stp_issue_strategy, 'FEFO')) AS "issueStrategy",
             COALESCE(stp.stp_valuation_method, 'WAVG') AS "valuation",
             COALESCE(stp.stp_allow_negative, 'ALLOW') AS "allowNegative",
             (COALESCE(stp.stp_track_batch, false) OR COALESCE(stp.stp_track_mrp, false)
              OR COALESCE(stp.stp_track_sale_price, false) OR COALESCE(stp.stp_track_expiry, false)
              OR COALESCE(stp.stp_track_serial, false) OR COALESCE(stp.stp_track_supplier, false)) AS "tracksAny"
        FROM inventory.item_master itm
        ${(0, stock_voucher_posting_helper_1.effectivePolicyLateral)({
            companyId: client_1.Prisma.sql `${scope.companyId}::uuid`,
            branchId: client_1.Prisma.sql `${scope.branchId}::uuid`,
            itemId: client_1.Prisma.raw('itm.item_id'),
            itemGroupId: client_1.Prisma.raw('itm.item_group_id'),
            onDate: client_1.Prisma.sql `${scope.onDate}::date`,
        })}
       WHERE itm.item_id = ANY(${list}::uuid[])`;
        return new Map(rows.map((r) => [r.itemId, r]));
    }
    async holdings(client, scope) {
        const order = scope.strategy === 'LIFO'
            ? client_1.Prisma.sql `b.sbl_first_in_date DESC NULLS LAST, slt.slt_created_on DESC`
            : scope.strategy === 'FIFO'
                ? client_1.Prisma.sql `b.sbl_first_in_date ASC NULLS LAST, slt.slt_created_on ASC`
                : client_1.Prisma.sql `slt.slt_expiry_date ASC NULLS LAST, b.sbl_first_in_date ASC NULLS LAST, slt.slt_created_on ASC`;
        const rows = await client.$queryRaw `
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
            available: (0, stock_conversion_rules_1.D)(r.available),
            onHand: (0, stock_conversion_rules_1.D)(r.onHand),
            lotRateWot: r.lotRateWot === null ? null : (0, stock_conversion_rules_1.D)(r.lotRateWot),
            avgRateWot: r.avgRateWot === null ? null : (0, stock_conversion_rules_1.D)(r.avgRateWot),
        }));
    }
    async avgRates(client, scope, ids) {
        const list = unique(ids);
        if (!list.length)
            return new Map();
        const rows = await client.$queryRaw `
      SELECT sic.sic_item_id AS "itemId",
             CASE WHEN NULLIF(sic.sic_avg_cost_rate, 0) IS NOT NULL
                  THEN NULLIF(GREATEST(sic.sic_avg_cost_rate_wot, 0), 0) END AS "rate"
        FROM stock.stock_item_cost sic
       WHERE sic.sic_company_id = ${scope.companyId}::uuid AND sic.sic_branch_id = ${scope.branchId}::uuid
         AND sic.sic_item_id = ANY(${list}::uuid[]) AND sic.sic_is_deleted = false`;
        return new Map(rows.filter((r) => r.rate !== null).map((r) => [r.itemId, (0, stock_conversion_rules_1.D)(r.rate)]));
    }
    async lotRate(client, scope) {
        const [row] = await client.$queryRaw `
      SELECT CASE WHEN NULLIF(MAX(x.sbl_avg_cost_rate), 0) IS NOT NULL
                  THEN NULLIF(GREATEST(MAX(x.sbl_avg_cost_rate_wot), 0), 0) END AS "rate"
        FROM stock.stock_balance x
       WHERE x.sbl_company_id = ${scope.companyId}::uuid AND x.sbl_branch_id = ${scope.branchId}::uuid
         AND x.sbl_item_id = ${scope.itemId}::uuid AND x.sbl_lot_id = ${scope.lotId}::uuid
         AND x.sbl_is_deleted = false`;
        return row?.rate === null || row?.rate === undefined ? null : (0, stock_conversion_rules_1.D)(row.rate);
    }
    async onHand(client, scope, itemIds) {
        const list = unique(itemIds);
        const usable = scope.usableOn
            ? client_1.Prisma.sql `AND NOT EXISTS (SELECT 1 FROM stock.stock_lot slt
                                    WHERE slt.slt_id = b.sbl_lot_id AND slt.slt_expiry_date < ${scope.usableOn}::date)`
            : client_1.Prisma.empty;
        const rows = list.length
            ? await client.$queryRaw `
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
        const by = new Map(rows.map((r) => [`${r.itemId}|${r.godownId}`, (0, stock_conversion_rules_1.D)(r.qty)]));
        return (itemId, godownId) => (godownId ? (by.get(`${itemId}|${godownId}`) ?? (0, stock_conversion_rules_1.D)(0)) : (0, stock_conversion_rules_1.D)(0));
    }
    async lotOnHand(client, scope) {
        const [row] = await client.$queryRaw `
      SELECT SUM(b.sbl_on_hand_qty) AS "qty"
        FROM stock.stock_balance b
       WHERE b.sbl_company_id = ${scope.companyId}::uuid AND b.sbl_branch_id = ${scope.branchId}::uuid
         AND b.sbl_godown_id = ${scope.godownId}::uuid AND b.sbl_item_id = ${scope.itemId}::uuid
         AND b.sbl_lot_id = ${scope.lotId}::uuid AND b.sbl_bucket = ${scope.bucket}
         AND b.sbl_is_deleted = false`;
        return (0, stock_conversion_rules_1.D)(row?.qty);
    }
    async lots(client, ids) {
        const list = unique(ids);
        if (!list.length)
            return new Map();
        const rows = await client.$queryRaw `
      SELECT slt_id AS "lotId", slt_item_id AS "itemId", slt_batch_no AS "batchNo",
             slt_expiry_date::text AS "expiryDate", slt_mfg_date::text AS "mfgDate",
             slt_mrp AS "mrp", slt_sale_price AS "salePrice", slt_serial_no AS "serialNo",
             slt_supplier_id AS "supplierId"
        FROM stock.stock_lot WHERE slt_id = ANY(${list}::uuid[])`;
        return new Map(rows.map((r) => [r.lotId, { ...r, mrp: r.mrp === null ? null : (0, stock_conversion_rules_1.D)(r.mrp), salePrice: r.salePrice === null ? null : (0, stock_conversion_rules_1.D)(r.salePrice) }]));
    }
    async priceLines(client, scope, ids) {
        const list = unique(ids);
        if (!list.length)
            return new Map();
        const rows = await client.$queryRaw `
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
        const dn = (v) => (v === null || v === undefined ? null : (0, stock_conversion_rules_1.D)(v));
        const d0 = (v) => (0, stock_conversion_rules_1.D)((v ?? 0));
        return new Map(rows.map((r) => [
            r.itemId,
            {
                itemId: r.itemId,
                ipmId: r.ipmId,
                uomId: r.uomId,
                branchId: r.branchId ?? null,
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
                profitType: r.profitType ?? null,
            },
        ]));
    }
    async ledgerSplits(client, svhId, accYear) {
        const rows = await client.$queryRaw `
      SELECT sml.sml_line_no AS "lineNo", sml.sml_split_no AS "splitNo", sml.sml_lot_id AS "lotId",
             slt.slt_batch_no AS "batchNo", slt.slt_expiry_date::text AS "expiryDate",
             (sml.sml_base_qty + sml.sml_free_base_qty) AS "qty",
             sml.sml_cost_rate_wot AS "rateWot", sml.sml_cost_value_wot AS "valueWot"
        FROM stock.stock_ledger sml
        LEFT JOIN stock.stock_lot slt ON slt.slt_id = sml.sml_lot_id
       WHERE sml.sml_src_doc_id = ${svhId}::uuid AND sml.sml_acc_year = ${accYear}::bpchar
         AND sml.sml_is_deleted = false AND sml.sml_is_reversal = false
       ORDER BY sml.sml_line_no, sml.sml_split_no`;
        return rows.map((r) => ({ ...r, lineNo: Number(r.lineNo), splitNo: Number(r.splitNo), qty: (0, stock_conversion_rules_1.D)(r.qty), rateWot: (0, stock_conversion_rules_1.D)(r.rateWot), valueWot: (0, stock_conversion_rules_1.D)(r.valueWot) }));
    }
    async voucherLineLots(client, svhId, accYear) {
        const rows = await client.$queryRaw `
      SELECT svi_line_no AS "lineNo", MIN(svi_lot_id::text)::uuid AS "lotId"
        FROM stock.stock_voucher_item
       WHERE svi_voucher_id = ${svhId}::uuid AND svi_acc_year = ${accYear}::bpchar AND svi_is_deleted = false
       GROUP BY svi_line_no`;
        return new Map(rows.map((r) => [Number(r.lineNo), r.lotId]));
    }
    async sourceMake(client, scope) {
        const [row] = await client.$queryRaw `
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
        return row ? { ...row, lineNo: Number(row.lineNo), qty: (0, stock_conversion_rules_1.D)(row.qty), costRate: (0, stock_conversion_rules_1.D)(row.costRate) } : null;
    }
    async sourceUses(client, scvId, accYear, itemLineNo) {
        const rows = await client.$queryRaw `
      SELECT scvu_input_item_id AS "inputItemId", scvu_qty_per_1 AS "per1", scvu_out_line_no AS "outLineNo",
             scvu_recipe_line_no AS "recipeLineNo"
        FROM stock.stock_conversion_use
       WHERE scvu_conversion_id = ${scvId}::uuid AND scvu_acc_year = ${accYear}::bpchar
         AND scvu_item_line_no = ${itemLineNo} AND scvu_is_deleted = false
       ORDER BY scvu_recipe_line_no, scvu_out_line_no`;
        return rows.map((r) => ({ ...r, per1: (0, stock_conversion_rules_1.D)(r.per1), outLineNo: r.outLineNo === null ? null : Number(r.outLineNo), recipeLineNo: Number(r.recipeLineNo) }));
    }
    async names(client, ids) {
        const g = unique(ids.godowns ?? []);
        const e = unique(ids.employees ?? []);
        const d = unique(ids.devices ?? []);
        const [gr, er, dr] = await Promise.all([
            g.length
                ? client.$queryRaw `
            SELECT gdl_id AS "id", gdl_name AS "name", gdl_branch_id AS "branchId",
                   (gdl_is_deleted = false AND gdl_is_active) AS "live"
              FROM inventory.godown_locations WHERE gdl_id = ANY(${g}::uuid[])`
                : Promise.resolve([]),
            e.length
                ? client.$queryRaw `
            SELECT emp_id AS "id", emp_name AS "name" FROM public.employee_master WHERE emp_id = ANY(${e}::uuid[])`
                : Promise.resolve([]),
            d.length
                ? client.$queryRaw `
            SELECT dev_id AS "id", COALESCE(dev_code, '') AS "name" FROM fixed.device_master WHERE dev_id = ANY(${d}::uuid[])`
                : Promise.resolve([]),
        ]);
        return {
            godown: new Map(gr.map((r) => [r.id, { name: r.name, branchId: r.branchId, live: r.live }])),
            employee: new Map(er.map((r) => [r.id, r.name])),
            device: new Map(dr.map((r) => [r.id, r.name])),
        };
    }
    async employee(client, empId) {
        const [row] = await client.$queryRaw `
      SELECT emp_name AS "name", emp_company_id AS "companyId" FROM public.employee_master WHERE emp_id = ${empId}::uuid`;
        return row ?? null;
    }
    async voucherTypeId(client, code) {
        const [row] = await client.$queryRaw `
      SELECT vchr_type_id AS "id" FROM accounts.acc_voucher_types
       WHERE vchr_type_code = ${code} AND vchr_is_active LIMIT 1`;
        return row ? Number(row.id) : null;
    }
    async branchOfCompany(client, companyId, branchId) {
        const [row] = await client.$queryRaw `
      SELECT EXISTS (SELECT 1 FROM public.branch_master WHERE br_id = ${branchId}::uuid AND br_comp_id = ${companyId}::uuid) AS "ok"`;
        return row?.ok === true;
    }
};
exports.StockConversionGateway = StockConversionGateway;
exports.StockConversionGateway = StockConversionGateway = __decorate([
    (0, common_1.Injectable)()
], StockConversionGateway);
//# sourceMappingURL=stock-conversion.gateway.js.map