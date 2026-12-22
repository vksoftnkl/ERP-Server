"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PurchasePriceStepGateway = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const cost_price_bulk_gateway_1 = require("../cost-price-bulk/cost-price-bulk.gateway");
let PurchasePriceStepGateway = class PurchasePriceStepGateway {
    async readBill(client, piId, accYear, opts = {}) {
        const [row] = await client.$queryRaw `
      SELECT h.pi_id::text            AS "piId",
             h.pi_acc_year::text      AS "accYear",
             h.pi_refno               AS "refno",
             h.pi_company_id::text    AS "companyId",
             h.pi_branch_id::text     AS "branchId",
             COALESCE(NULLIF(btrim(b.br_short), ''), b.br_name) AS "branchName",
             h.pi_status              AS "status",
             h.pi_doc_date::text      AS "docDate",
             h.pi_doc_datetime        AS "docDatetime",
             h.pi_supplier_inv_no     AS "supplierInvNo",
             s.sup_name               AS "supplierName",
             h.pi_device_id::text     AS "deviceId",
             h.pi_policy              AS "policy"
        FROM purchase.pur_invoice h
        LEFT JOIN public.branch_master b ON b.br_id = h.pi_branch_id
        LEFT JOIN purchase.suppliers s ON s.sup_id = h.pi_supplier_id
       WHERE h.pi_id = ${piId}::uuid
         AND h.pi_acc_year = ${accYear}::bpchar
         AND h.pi_is_deleted = false
       ${opts.lock === 'SHARE' ? client_1.Prisma.sql `FOR SHARE OF h` : client_1.Prisma.empty}
    `;
        return row ? { ...row, accYear: row.accYear.trim() } : null;
    }
    async readLines(client, piId, accYear) {
        const rows = await client.$queryRaw `
      SELECT l.pii_id::text        AS "piiId",
             l.pii_line_no         AS "lineNo",
             l.pii_item_id::text   AS "itemId",
             i.item_name_en        AS "itemName",
             l.pii_uom_id::text    AS "uomId",
             u.unit_name           AS "unitName",
             l.pii_to_base_factor  AS "factor",
             l.pii_billed_qty      AS "billedQty",
             l.pii_free_qty        AS "freeQty",
             l.pii_received_qty    AS "receivedQty",
             l.pii_damaged_qty     AS "damagedQty",
             l.pii_rate            AS "rate",
             l.pii_landed_cost_wot AS "landedCostWot",
             l.pii_mrp             AS "mrp",
             l.pii_sell_a AS "sellA", l.pii_sell_b AS "sellB", l.pii_sell_c AS "sellC", l.pii_sell_d AS "sellD",
             l.pii_min_price       AS "minPrice",
             l.pii_price_update_result AS "result",
             l.pii_old_prices      AS "oldPrices",
             l.pii_price_rows      AS "priceRows",
             (SELECT h.pi_is_gst_bill FROM purchase.pur_invoice h
               WHERE h.pi_id = l.pii_pi_id AND h.pi_acc_year = l.pii_acc_year) AS "gstBill",
             l.pii_gst_pct::text   AS "gstPct",
             l.pii_cess_pct::text  AS "cessPct",
             l.pii_cess_per_unit::text AS "cessPerUnit",
             l.pii_cess_amt::text  AS "cessAmt",
             l.pii_itc_class       AS "itcClass",
             (SELECT json_agg(json_build_object('mrp', k.mrp::text, 'sp', k.sp::text, 'qty', k.qty::text))
                FROM (SELECT COALESCE(a.pia_mrp, l.pii_mrp) AS mrp,
                             COALESCE(a.pia_sale_price, l.pii_sell_a) AS sp,
                             SUM((a.pia_qty + a.pia_free_qty) * l.pii_to_base_factor) AS qty,
                             MIN(a.pia_row_no) AS first_row
                        FROM purchase.pur_item_alloc a
                       WHERE a.pia_doc_type = 'PURCHASE_BILL'
                         AND a.pia_line_id = l.pii_id
                         AND a.pia_acc_year = l.pii_acc_year
                         AND a.pia_is_deleted = false
                       GROUP BY 1, 2
                       ORDER BY first_row) k) AS "portions"
        FROM purchase.pur_invoice_item l
        LEFT JOIN inventory.item_master i ON i.item_id = l.pii_item_id
        LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = l.pii_uom_id
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
       WHERE l.pii_pi_id = ${piId}::uuid
         AND l.pii_acc_year = ${accYear}::bpchar
         AND l.pii_is_deleted = false
       ORDER BY l.pii_line_no, l.pii_id
    `;
        const D = (v) => new client_1.Prisma.Decimal(v);
        return rows.map((row) => {
            const portions = (row.portions ?? []).map((p) => ({
                mrp: p.mrp === null ? null : D(p.mrp),
                salePrice: p.sp === null ? null : D(p.sp),
                baseQty: D(p.qty ?? 0),
            }));
            return {
                piiId: row.piiId,
                lineNo: Number(row.lineNo),
                itemId: row.itemId,
                itemName: row.itemName ?? '',
                uomId: row.uomId,
                unitName: row.unitName,
                factor: D(row.factor),
                billedQty: D(row.billedQty),
                freeQty: D(row.freeQty),
                rate: D(row.rate),
                landedCostWot: D(row.landedCostWot ?? 0),
                mrp: row.mrp === null ? null : D(row.mrp),
                sells: [row.sellA, row.sellB, row.sellC, row.sellD].map((v) => (v === null ? null : D(v))),
                minPrice: row.minPrice === null ? null : D(row.minPrice),
                result: row.result,
                oldPrices: row.oldPrices,
                priceRows: row.priceRows ?? null,
                tax: {
                    gstBill: row.gstBill !== false,
                    gstPct: D(row.gstPct ?? 0),
                    cessPct: D(row.cessPct ?? 0),
                    cessPerUnit: D(row.cessPerUnit ?? 0),
                    cessOn: !D(row.cessAmt ?? 0).isZero(),
                    itcClass: row.itcClass,
                    pieces: D(row.receivedQty).plus(D(row.damagedQty)).plus(D(row.freeQty)),
                },
                portions: portions.length
                    ? portions
                    : [
                        {
                            mrp: row.mrp === null ? null : D(row.mrp),
                            salePrice: row.sellA === null ? null : D(row.sellA),
                            baseQty: D(row.receivedQty).plus(D(row.damagedQty)).plus(D(row.freeQty)).times(D(row.factor)),
                        },
                    ],
            };
        });
    }
    async laterLines(client, args) {
        if (!args.itemIds.length) {
            return [];
        }
        const rows = await client.$queryRaw `
      SELECT DISTINCT
             h.pi_id::text          AS "piId",
             h.pi_acc_year::text    AS "accYear",
             h.pi_refno             AS "refno",
             h.pi_doc_date::text    AS "docDate",
             h.pi_doc_datetime      AS "docDatetime",
             h.pi_branch_id::text   AS "branchId",
             COALESCE(NULLIF(btrim(b.br_short), ''), b.br_name) AS "branchName",
             l.pii_item_id::text    AS "itemId",
             l.pii_to_base_factor   AS "factor",
             COALESCE(a.pia_mrp, l.pii_mrp)           AS "mrp",
             COALESCE(a.pia_sale_price, l.pii_sell_a) AS "sp",
             l.pii_landed_cost_wot  AS "landedCostWot"
        FROM purchase.pur_invoice h
        JOIN purchase.pur_invoice_item l
          ON l.pii_pi_id = h.pi_id AND l.pii_acc_year = h.pi_acc_year AND l.pii_is_deleted = false
        LEFT JOIN purchase.pur_item_alloc a
          ON a.pia_doc_type = 'PURCHASE_BILL' AND a.pia_line_id = l.pii_id
         AND a.pia_acc_year = l.pii_acc_year AND a.pia_is_deleted = false
        LEFT JOIN public.branch_master b ON b.br_id = h.pi_branch_id
       WHERE h.pi_company_id = ${args.companyId}::uuid
         AND h.pi_status = 'POSTED'
         AND h.pi_is_deleted = false
         AND l.pii_item_id = ANY(${[...args.itemIds]}::uuid[])
         AND l.pii_landed_cost_wot > 0
         AND (h.pi_doc_date, h.pi_doc_datetime, h.pi_id)
             > (${args.docDate}::date, ${args.docDatetime}::timestamptz, ${args.piId}::uuid)
       ORDER BY "docDate" DESC, "docDatetime" DESC, "piId" DESC
    `;
        const D = (v) => new client_1.Prisma.Decimal(v);
        return rows.map((row) => ({
            piId: row.piId,
            accYear: row.accYear.trim(),
            refno: row.refno,
            docDate: row.docDate,
            docDatetime: row.docDatetime,
            branchId: row.branchId,
            branchName: row.branchName,
            itemId: row.itemId,
            factor: D(row.factor),
            mrp: row.mrp === null ? null : D(row.mrp),
            salePrice: row.sp === null ? null : D(row.sp),
            landedCostWot: D(row.landedCostWot),
        }));
    }
    async newerChanges(client, args) {
        if (!args.itemIds.length) {
            return [];
        }
        const own = args.exceptBill
            ? client_1.Prisma.sql `
         AND NOT (starts_with(COALESCE(l.ipcl_reason, '')::text, ${`Purchase ${args.exceptBill} `}::text)
                  OR starts_with(COALESCE(l.ipcl_reason, '')::text, ${`From purchase ${args.exceptBill} `}::text))`
            : client_1.Prisma.empty;
        return client.$queryRaw `
      SELECT DISTINCT ON (l.ipcl_item_id, l.ipcl_unit_id, COALESCE(l.ipcl_bucket_mrp, -1), COALESCE(l.ipcl_bucket_sp, -1),
                          (l.ipcl_company_id IS NULL))
             l.ipcl_item_id::text AS "itemId",
             l.ipcl_unit_id::text AS "unitId",
             COALESCE(l.ipcl_bucket_mrp, -1) AS "keyMrp",
             COALESCE(l.ipcl_bucket_sp, -1)  AS "keySp",
             (l.ipcl_company_id IS NULL) AS "companyNull",
             l.ipcl_changed_on    AS "at",
             l.ipcl_user_name     AS "who",
             l.ipcl_source        AS "source"
        FROM inventory.item_price_change_log l
       WHERE (l.ipcl_company_id = ${args.companyId}::uuid OR l.ipcl_company_id IS NULL)
         AND (l.ipcl_branch_id IS NULL OR l.ipcl_branch_id = ${args.branchId}::uuid)
         AND l.ipcl_price_table = 'IPM'
         AND l.ipcl_item_id = ANY(${[...args.itemIds]}::uuid[])
         AND l.ipcl_changed_on > ${args.after}${own}
       ORDER BY l.ipcl_item_id, l.ipcl_unit_id, COALESCE(l.ipcl_bucket_mrp, -1), COALESCE(l.ipcl_bucket_sp, -1),
                (l.ipcl_company_id IS NULL), l.ipcl_changed_on DESC
    `;
    }
    async cessOfTaxes(client, taxIds) {
        const ids = [...new Set(taxIds)];
        if (!ids.length) {
            return new Map();
        }
        const rows = await client.$queryRaw `
      SELECT tax_id::text AS id,
             COALESCE(tax_cess_perc, 0) + COALESCE(tax_acess_perc, 0) AS perc,
             COALESCE(tax_cess_per_unit, 0) + COALESCE(tax_acess_per_unit, 0) AS qty
        FROM inventory.tax_rate_master
       WHERE tax_id = ANY(${ids}::uuid[])`;
        return new Map(rows.map((row) => [row.id, { cessPerc: new client_1.Prisma.Decimal(row.perc ?? 0), cessQty: new client_1.Prisma.Decimal(row.qty ?? 0) }]));
    }
    async levelCatalogue(client) {
        const rows = await client.$queryRaw `
      SELECT price_lvl_id::int AS id, price_lvl_name AS name, price_lvl_short AS short,
             (price_lvl_is_active IS TRUE AND "price_lvl_isDeleted" IS NOT TRUE) AS active
        FROM fixed.price_levels
       WHERE price_lvl_id BETWEEN 1 AND 4`;
        const byId = new Map(rows.map((row) => [Number(row.id), row]));
        return [1, 2, 3, 4].map((level) => {
            const row = byId.get(level);
            const fallback = `Price ${'ABCD'[level - 1]}`;
            return {
                level,
                code: row?.short?.trim() || row?.name?.trim() || fallback,
                name: row?.name?.trim() || row?.short?.trim() || fallback,
                active: row?.active === true,
            };
        });
    }
    async stepSettings(client, companyId, branchId) {
        const rows = await client.$queryRaw `
      SELECT out_asd_key AS key, out_effective_value AS value
        FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key IN ('inventory.below_cost_price', 'inventory.skip_mrp', 'sales.default_price_level')`;
        const value = (key) => rows.find((row) => row.key === key)?.value?.trim() ?? '';
        const policy = value('inventory.below_cost_price').toLowerCase();
        const level = Number.parseInt(value('sales.default_price_level'), 10);
        return {
            belowCost: policy === 'restrict' || policy === 'allow' ? policy : 'warning',
            skipMrp: ['true', '1', 'yes', 'y', 'on'].includes(value('inventory.skip_mrp').toLowerCase()),
            defaultLevel: Number.isInteger(level) && level >= 1 && level <= 4 ? level : 1,
        };
    }
    async lockRows(client, ipmIds) {
        const ids = [...new Set(ipmIds)].sort();
        if (!ids.length) {
            return new Map();
        }
        const rows = await client.$queryRaw `
      SELECT p.ipm_id::text AS "ipmId", p.ipm_company_id::text AS "companyId"
        FROM inventory.item_price_master p
       WHERE p.ipm_id = ANY(${ids}::uuid[])
       ORDER BY p.ipm_id
       FOR UPDATE OF p`;
        return new Map(rows.map((row) => [row.ipmId, row.companyId]));
    }
    async rowCompanies(client, ipmIds) {
        const ids = [...new Set(ipmIds)];
        if (!ids.length) {
            return new Map();
        }
        const rows = await client.$queryRaw `
      SELECT p.ipm_id::text AS "ipmId", p.ipm_company_id::text AS "companyId"
        FROM inventory.item_price_master p
       WHERE p.ipm_id = ANY(${ids}::uuid[])`;
        return new Map(rows.map((row) => [row.ipmId, row.companyId]));
    }
    async lockRowStates(client, ipmIds) {
        const ids = [...new Set(ipmIds)].sort();
        if (!ids.length) {
            return new Map();
        }
        const rows = await client.$queryRaw `
      SELECT p.ipm_id::text AS "ipmId", ${(0, cost_price_bulk_gateway_1.rowTokenSql)('p')} AS "token", p.ipm_is_deleted AS "isDeleted"
        FROM inventory.item_price_master p
       WHERE p.ipm_id = ANY(${ids}::uuid[])
       ORDER BY p.ipm_id
       FOR UPDATE OF p`;
        return new Map(rows.map((row) => [row.ipmId, row]));
    }
    async rowTokens(client, ipmIds) {
        const ids = [...new Set(ipmIds)];
        if (!ids.length) {
            return new Map();
        }
        const rows = await client.$queryRaw `
      SELECT p.ipm_id::text AS "ipmId", ${(0, cost_price_bulk_gateway_1.rowTokenSql)('p')} AS "token"
        FROM inventory.item_price_master p
       WHERE p.ipm_id = ANY(${ids}::uuid[])`;
        return new Map(rows.map((row) => [row.ipmId, row.token]));
    }
    async rowFigures(client, ipmIds) {
        const ids = [...new Set(ipmIds)];
        if (!ids.length) {
            return new Map();
        }
        const rows = await client.$queryRaw `
      SELECT p.ipm_id::text AS "ipmId",
             p.ipm_cost_price::text AS "cost", p.ipm_cost_wot::text AS "costWot",
             p.ipm_sales_price_a::text AS pa, p.ipm_sales_price_b::text AS pb,
             p.ipm_sales_price_c::text AS pc, p.ipm_sales_price_d::text AS pd,
             p.ipm_price_a_wot::text AS wa, p.ipm_price_b_wot::text AS wb,
             p.ipm_price_c_wot::text AS wc, p.ipm_price_d_wot::text AS wd,
             p.ipm_price_a_markup_perc::text AS ma, p.ipm_price_b_markup_perc::text AS mb,
             p.ipm_price_c_markup_perc::text AS mc, p.ipm_price_d_markup_perc::text AS md,
             p.ipm_min_price::text AS "min", p.ipm_max_price::text AS "max",
             p.ipm_profit_type AS "profitType", p.ipm_round_off::text AS "roundOff"
        FROM inventory.item_price_master p
       WHERE p.ipm_id = ANY(${ids}::uuid[])`;
        return new Map(rows.map((row) => [
            row.ipmId,
            {
                cost: row.cost,
                costWot: row.costWot,
                prices: [row.pa, row.pb, row.pc, row.pd],
                pricesWot: [row.wa, row.wb, row.wc, row.wd],
                markups: [row.ma, row.mb, row.mc, row.md],
                min: row.min,
                max: row.max,
                profitType: row.profitType,
                roundOff: row.roundOff,
            },
        ]));
    }
    async lastChange(client, ipmId) {
        const [row] = await client.$queryRaw `
      SELECT ipcl_changed_on AS "at", ipcl_user_name AS "who", ipcl_source AS "source"
        FROM inventory.item_price_change_log
       WHERE ipcl_price_table = 'IPM' AND ipcl_row_id = ${ipmId}::uuid
       ORDER BY ipcl_changed_on DESC, ipcl_id DESC
       LIMIT 1`;
        return row ?? null;
    }
    async lastStep(client, piId, accYear, event) {
        const [row] = await client.$queryRaw `
      SELECT to_char(t.tsl_changed_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS') || '+05:30' AS "on",
             COALESCE(u.usr_login_name, t.tsl_created_by) AS "by",
             t.tsl_changed_on AS "at"
        FROM public.txn_status_log t
        LEFT JOIN public.user_master u ON u.usr_id = t.tsl_changed_by
       WHERE t.tsl_src_doc_type = 'PURCHASE_BILL'
         AND t.tsl_src_doc_id = ${piId}::uuid
         AND t.tsl_acc_year = ${accYear}::bpchar
         AND t.tsl_event = ${event}
         AND t.tsl_is_deleted = false
       ORDER BY t.tsl_seq_no DESC
       LIMIT 1`;
        return row ? { on: row.on, by: row.by, ...(row.at ? { at: row.at } : {}) } : null;
    }
};
exports.PurchasePriceStepGateway = PurchasePriceStepGateway;
exports.PurchasePriceStepGateway = PurchasePriceStepGateway = __decorate([
    (0, common_1.Injectable)()
], PurchasePriceStepGateway);
//# sourceMappingURL=purchase-price-step.gateway.js.map