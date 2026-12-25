"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderRateKey = void 0;
exports.readWorkOutFacts = readWorkOutFacts;
exports.readStoredBill = readStoredBill;
exports.roleOf = roleOf;
exports.keptOf = keptOf;
exports.postedZeroRoles = postedZeroRoles;
exports.orderIdsOf = orderIdsOf;
exports.readChallanLineIds = readChallanLineIds;
exports.readChallanOrderIds = readChallanOrderIds;
exports.readCarryOrders = readCarryOrders;
exports.readOrderLineRates = readOrderLineRates;
exports.sourceOrderIds = sourceOrderIds;
exports.ownCarried = ownCarried;
exports.isTypedMethod = isTypedMethod;
exports.readChargeRoles = readChargeRoles;
exports.readCarrySources = readCarrySources;
const client_1 = require("@prisma/client");
const price_resolver_1 = require("../../Inventory/items-price-master/price-resolver");
const dc_common_1 = require("../delivery-challan/dc-common");
const charge_carry_service_1 = require("../posting/charge-carry.service");
const bill_api_types_1 = require("./types/bill-api.types");
const bill_auto_charges_1 = require("./bill-auto-charges");
const D = (v) => new client_1.Prisma.Decimal(v);
const dec = (v) => v === null || v === undefined ? D(0) : D(v);
const decOrNull = (v) => v === null || v === undefined ? null : D(v);
const DELIVERY_CHALLAN = 'DELIVERY_CHALLAN';
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
async function readWorkOutFacts(client, q) {
    const itemIds = [...new Set(q.lines.map((l) => l.itemId))];
    const unitIds = [...new Set(q.lines.map((l) => l.unitId))];
    const [kmRows, itemRows, unitRows, bandRows, loadRows, priceRows] = await Promise.all([
        client.$queryRaw `
      SELECT (SELECT s.saa_distance_km FROM accounts.acc_ship_addrs s
               WHERE s.saa_id = ${q.shipAddrId ?? NIL_UUID}::uuid AND s.saa_is_deleted = false) AS ship_km,
             c.cus_distance_km AS cust_km,
             a.arm_distance_km AS area_km
        FROM (SELECT 1) one
        LEFT JOIN sales.customers c
               ON c.cus_id = ${q.custId ?? NIL_UUID}::uuid AND c.cus_is_deleted = false
        LEFT JOIN sales.area_master a
               ON a.arm_id = c.cus_area_id AND a.arm_is_deleted = false`,
        itemIds.length === 0
            ? Promise.resolve([])
            : client.$queryRaw `
          SELECT item_id, item_allow_freight, item_allow_loading
            FROM inventory.item_master
           WHERE item_id = ANY(${itemIds}::uuid[])`,
        unitIds.length === 0
            ? Promise.resolve([])
            : client.$queryRaw `
          SELECT c.iuc_id, c.iuc_uom_weight, c.iuc_to_base_factor,
                 u.unit_uqc AS unit_uqc, b.unit_uqc AS base_uqc
            FROM inventory.item_unit_conversion c
            LEFT JOIN inventory.item_unit_master u ON u.unit_id = c.iuc_unit_id
            LEFT JOIN inventory.item_unit_master b ON b.unit_id = c.iuc_base_unit_id
           WHERE c.iuc_id = ANY(${unitIds}::uuid[])`,
        client.$queryRaw `
      SELECT fr_id, fr_company_id, fr_branch_id, fr_from_km, fr_to_km, fr_rate_per_kg
        FROM sales.sale_freight_charges
       WHERE fr_rate_per_kg IS NOT NULL
         AND fr_is_deleted = false AND fr_is_active = true
         AND (fr_company_id IS NULL OR fr_company_id = ${q.companyId}::uuid)
         AND (fr_branch_id IS NULL OR fr_branch_id = ${q.branchId}::uuid)`,
        client.$queryRaw `
      SELECT ilc_id, ilc_comp_id, ilc_branch_id, ilc_from_weight, ilc_to_weight,
             ilc_load_chrg, ilc_unload_chrg
        FROM sales.sale_loading_charges
       WHERE ilc_is_deleted = false AND ilc_is_active = true
         AND (ilc_comp_id IS NULL OR ilc_comp_id = ${q.companyId}::uuid)
         AND (ilc_branch_id IS NULL OR ilc_branch_id = ${q.branchId}::uuid)`,
        q.needPrices && unitIds.length > 0
            ? client.itemPriceMaster.findMany({
                where: {
                    ipmItemId: { in: itemIds },
                    ipmUcUnitId: { in: unitIds },
                    ipmIsDeleted: false,
                    AND: [
                        { OR: [{ ipmCompanyId: q.companyId }, { ipmCompanyId: null }] },
                        { OR: [{ ipmBranchId: q.branchId }, { ipmBranchId: null }] },
                    ],
                },
                orderBy: { ipmId: 'asc' },
            })
            : Promise.resolve([]),
    ]);
    const prices = new Map();
    const byPair = new Map();
    for (const row of priceRows) {
        const key = `${row.ipmItemId}|${row.ipmUcUnitId}`;
        byPair.set(key, [...(byPair.get(key) ?? []), row]);
    }
    for (const [key, rows] of byPair) {
        const headline = (0, price_resolver_1.resolveEffectivePrice)(rows, price_resolver_1.HEADLINE_KEY, q.onDate, {
            companyId: q.companyId,
            branchId: q.branchId,
        });
        if (headline) {
            prices.set(key, {
                freight: dec(headline.row.ipmFreightCharge),
                loading: dec(headline.row.ipmLoadingCharge),
            });
        }
    }
    const km = kmRows[0] ?? { ship_km: null, cust_km: null, area_km: null };
    return {
        km: { ship: km.ship_km, cust: km.cust_km, area: km.area_km },
        items: new Map(itemRows.map((r) => [
            r.item_id,
            {
                allowFreight: r.item_allow_freight === true,
                allowLoading: r.item_allow_loading === true,
            },
        ])),
        units: new Map(unitRows.map((r) => [
            r.iuc_id,
            {
                uomWeight: decOrNull(r.iuc_uom_weight),
                unitUqc: r.unit_uqc,
                baseUqc: r.base_uqc,
                toBaseFactor: decOrNull(r.iuc_to_base_factor),
            },
        ])),
        prices,
        bands: bandRows.map((r) => ({
            frId: r.fr_id,
            companyId: r.fr_company_id,
            branchId: r.fr_branch_id,
            fromKm: r.fr_from_km ?? 0,
            toKm: r.fr_to_km ?? 0,
            ratePerKg: D(r.fr_rate_per_kg),
        })),
        loadRows: loadRows.map((r) => ({
            ilcId: r.ilc_id,
            companyId: r.ilc_comp_id,
            branchId: r.ilc_branch_id,
            fromKg: dec(r.ilc_from_weight),
            toKg: dec(r.ilc_to_weight),
            load: dec(r.ilc_load_chrg),
            unload: dec(r.ilc_unload_chrg),
        })),
    };
}
async function readStoredBill(client, keys) {
    const year = keys.sbAccYear ?? null;
    const [h] = await client.$queryRaw `
    SELECT b.sb_id, b.sb_acc_year, b.sb_company_id, b.sb_branch_id, b.sb_status, b.sb_cust_id,
           b.sb_has_freight, b.sb_has_load, b.sb_has_unload,
           b.sb_freight_amt, b.sb_load_amt, b.sb_unload_amt,
           b.sb_freight_calc_type, b.sb_loading_calc_type, b.sb_charges_stamped,
           b.sb_freight_km, b.sb_freight_rate_per_kg, b.sb_src_doc_type, b.sb_src_doc_id,
           (SELECT t.ttd_to_addr_id FROM public.txn_transport_detail t
             WHERE t.ttd_doc_type = 'SALE_BILL' AND t.ttd_doc_id = b.sb_id
               AND t.ttd_acc_year = b.sb_acc_year AND t.ttd_is_deleted = false
             ORDER BY t.ttd_created_on DESC LIMIT 1) AS ship_addr_id
      FROM sales.sale_bill b
     WHERE b.sb_id = ${keys.sbId}::uuid
       AND (${year}::text IS NULL OR b.sb_acc_year = ${year}::char(9))
       AND (${keys.sbCompanyId ?? null}::uuid IS NULL OR b.sb_company_id = ${keys.sbCompanyId ?? null}::uuid)
       AND (${keys.sbBranchId ?? null}::uuid IS NULL OR b.sb_branch_id = ${keys.sbBranchId ?? null}::uuid)
       AND b.sb_is_deleted = false
     LIMIT 1`;
    if (!h) {
        return null;
    }
    const [lines, charges] = await Promise.all([
        client.$queryRaw `
      SELECT sbi_id, sbi_line_no, sbi_item_id, sbi_item_unit_id, sbi_bill_qty, sbi_has_freight,
             sbi_kg_per_unit, sbi_freight_qty, sbi_freight_amt, sbi_load_qty, sbi_load_amt,
             sbi_unload_qty, sbi_unload_amt, sbi_chrg_before_tax, sbi_src_doc_type, sbi_src_doc_id,
             sbi_src_item_id
        FROM sales.sale_bill_item
       WHERE sbi_bill_id = ${h.sb_id}::uuid AND sbi_acc_year = ${h.sb_acc_year}::char(9)
         AND sbi_is_deleted = false
       ORDER BY sbi_line_no, sbi_id`,
        client.$queryRaw `
      SELECT c.cd_id, c.cd_chg_id, m.chg_role, c.cd_role, c.cd_method, c.cd_type, c.cd_before_tax,
             c.cd_tax_apl, c.cd_tax_code, c.cd_amount, c.cd_src_cd_id, c.cd_src_acc_year,
             c.cd_carry_basis
        FROM public.txn_charge_detail c
        LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
       WHERE c.cd_doc_type = ${bill_api_types_1.BILL_CHARGE_DOC_TYPE} AND c.cd_doc_id = ${h.sb_id}::uuid
         AND c.cd_is_deleted = false AND c.cd_is_active = true
       ORDER BY c.cd_slno, c.cd_id`,
    ]);
    const challanOrderIds = await readChallanOrderIds(client, h.sb_src_doc_type, h.sb_src_doc_id, lines.map((l) => ({
        srcDocType: l.sbi_src_doc_type,
        srcDocId: l.sbi_src_doc_id,
        srcItemId: l.sbi_src_item_id,
    })));
    return {
        sbId: h.sb_id,
        accYear: h.sb_acc_year.trim(),
        companyId: h.sb_company_id,
        branchId: h.sb_branch_id,
        status: h.sb_status,
        custId: h.sb_cust_id,
        shipAddrId: h.ship_addr_id,
        on: {
            FREIGHT: h.sb_has_freight === true,
            LOADING: h.sb_has_load === true,
            UNLOADING: h.sb_has_unload === true,
        },
        header: {
            FREIGHT: dec(h.sb_freight_amt),
            LOADING: dec(h.sb_load_amt),
            UNLOADING: dec(h.sb_unload_amt),
        },
        freightCalcType: h.sb_freight_calc_type,
        loadingCalcType: h.sb_loading_calc_type,
        stamped: h.sb_charges_stamped === true,
        freightKm: h.sb_freight_km,
        freightRatePerKg: decOrNull(h.sb_freight_rate_per_kg),
        srcDocType: h.sb_src_doc_type,
        srcDocId: h.sb_src_doc_id,
        challanOrderIds,
        lines: lines.map((l) => ({
            sbiId: l.sbi_id,
            lineNo: l.sbi_line_no,
            itemId: l.sbi_item_id,
            unitId: l.sbi_item_unit_id,
            qty: dec(l.sbi_bill_qty),
            hasFreight: l.sbi_has_freight === true,
            kgPerUnit: decOrNull(l.sbi_kg_per_unit),
            freightQty: dec(l.sbi_freight_qty),
            freightAmt: dec(l.sbi_freight_amt),
            loadQty: dec(l.sbi_load_qty),
            loadAmt: dec(l.sbi_load_amt),
            unloadQty: dec(l.sbi_unload_qty),
            unloadAmt: dec(l.sbi_unload_amt),
            chrgBeforeTax: decOrNull(l.sbi_chrg_before_tax),
            srcDocType: l.sbi_src_doc_type,
            srcDocId: l.sbi_src_doc_id,
            srcItemId: l.sbi_src_item_id,
        })),
        charges: charges.map((c) => ({
            cdId: c.cd_id,
            chgId: c.cd_chg_id,
            role: roleOf(c.chg_role, c.cd_role),
            method: c.cd_method,
            type: c.cd_type,
            beforeTax: c.cd_before_tax === true,
            taxApl: c.cd_tax_apl === true,
            taxCode: c.cd_tax_code,
            amount: dec(c.cd_amount),
            srcCdId: c.cd_src_cd_id,
            srcAccYear: c.cd_src_acc_year?.trim() ?? null,
            carryBasis: c.cd_carry_basis,
        })),
    };
}
function roleOf(masterRole, rowRole) {
    const r = (0, charge_carry_service_1.chargeRoleText)(masterRole, rowRole);
    return (0, bill_auto_charges_1.isAutoRole)(r) ? r : null;
}
function keptOf(bill) {
    const lines = new Map();
    for (const l of bill.lines) {
        lines.set(l.sbiId, {
            itemId: l.itemId,
            unitId: l.unitId,
            kgPerUnit: l.kgPerUnit,
            hasFreight: l.hasFreight,
            freightQty: l.freightQty,
            loadQty: l.loadQty,
            unloadQty: l.unloadQty,
        });
    }
    const roleWorked = {};
    for (const role of bill_auto_charges_1.AUTO_ROLES) {
        const typedOrCarried = bill.charges.some((c) => c.role === role && (c.srcCdId !== null || isTypedMethod(c.method)));
        roleWorked[role] = bill.on[role] && !typedOrCarried;
    }
    return {
        custId: bill.custId,
        shipAddrId: bill.shipAddrId,
        km: bill.freightKm,
        ratePerKg: bill.freightRatePerKg,
        lines,
        roleWorked,
    };
}
function postedZeroRoles(posted) {
    if (!posted) {
        return new Set();
    }
    return new Set(bill_auto_charges_1.AUTO_ROLES.filter((role) => !posted.charges.some((c) => c.role === role && !c.amount.isZero())));
}
function orderIdsOf(headType, headId, lines) {
    const ids = new Set();
    for (const src of [{ srcDocType: headType, srcDocId: headId }, ...lines]) {
        if (src.srcDocType === 'SALES_ORDER' && src.srcDocId) {
            ids.add(src.srcDocId);
        }
    }
    return ids;
}
async function readChallanLineIds(client, ...[headType, headId, lines]) {
    const ofChallan = lines.filter((l) => l.srcDocType === DELIVERY_CHALLAN);
    const lineIds = ofChallan.map((l) => l.srcItemId).filter((id) => !!id);
    const docIds = ofChallan.filter((l) => !l.srcItemId).map((l) => l.srcDocId);
    if (ofChallan.length === 0 && headType === DELIVERY_CHALLAN) {
        docIds.push(headId ?? null);
    }
    const whole = [...new Set(docIds.filter((id) => !!id))];
    if (whole.length > 0) {
        const rows = await client.$queryRaw `
      SELECT sdi_id FROM sales.sale_dc_item
       WHERE (sdi_dc_id = ANY(${whole}::uuid[]) OR sdi_id = ANY(${whole}::uuid[]))
         AND sdi_is_deleted = false`;
        lineIds.push(...rows.map((r) => r.sdi_id));
    }
    return lineIds;
}
async function readChallanOrderIds(client, ...source) {
    const lineIds = await readChallanLineIds(client, ...source);
    if (lineIds.length === 0) {
        return new Set();
    }
    return new Set((await (0, dc_common_1.dcSourceOrdersOfLines)(client, lineIds)).orderIds);
}
async function readCarryOrders(client, bill) {
    const orders = new Map();
    if (bill.srcDocType === 'SALES_ORDER' && bill.srcDocId && bill.srcDocYear) {
        orders.set(bill.srcDocId, {
            orderId: bill.srcDocId,
            accYear: bill.srcDocYear,
            refno: null,
            isHeader: true,
            lines: [],
        });
    }
    const direct = bill.items.filter((i) => i.srcItemId && i.srcDocType !== DELIVERY_CHALLAN);
    const ofChallan = bill.items.filter((i) => i.srcItemId && i.srcDocType === DELIVERY_CHALLAN);
    const from = new Map();
    if (direct.length > 0) {
        const rows = await client.$queryRaw `
      SELECT i.soi_id AS src_line_id, i.soi_id, o.so_id, o.so_acc_year, o.so_order_refno
        FROM sales.sale_order_item i
        JOIN sales.sale_order o ON o.so_id = i.soi_order_id AND o.so_acc_year = i.soi_acc_year
       WHERE i.soi_id = ANY(${[...new Set(direct.map((i) => i.srcItemId))]}::uuid[])
       ORDER BY o.so_id`;
        rows.forEach((r) => from.set(r.src_line_id, r));
    }
    if (ofChallan.length > 0) {
        const rows = await client.$queryRaw `
      SELECT d.sdi_id AS src_line_id, o.so_id, o.so_acc_year, o.so_order_refno,
             CASE WHEN d.sdi_src_doc_type = 'SALES_ORDER' THEN d.sdi_src_item_id END AS soi_id
        FROM sales.sale_dc_item d
        JOIN sales.sale_dc c ON c.sdc_id = d.sdi_dc_id AND c.sdc_acc_year = d.sdi_acc_year
        JOIN sales.sale_order o
          ON o.so_id = COALESCE(CASE WHEN d.sdi_src_doc_type = 'SALES_ORDER' THEN d.sdi_src_doc_id END,
                                CASE WHEN c.sdc_src_doc_type = 'SALES_ORDER' THEN c.sdc_src_doc_id END)
       WHERE d.sdi_id = ANY(${[...new Set(ofChallan.map((i) => i.srcItemId))]}::uuid[])
       ORDER BY o.so_id`;
        rows.forEach((r) => from.set(r.src_line_id, r));
    }
    for (const r of from.values()) {
        if (!orders.has(r.so_id)) {
            orders.set(r.so_id, {
                orderId: r.so_id,
                accYear: r.so_acc_year.trim(),
                refno: r.so_order_refno,
                isHeader: false,
                lines: [],
            });
        }
    }
    for (const i of [...direct, ...ofChallan]) {
        const r = from.get(i.srcItemId);
        if (r?.soi_id) {
            orders.get(r.so_id).lines.push({
                srcLineId: r.soi_id,
                taxableAmt: i.taxableAmt,
                qty: i.srcDocType === DELIVERY_CHALLAN ? 0 : (i.netQty ?? 0),
            });
        }
    }
    return [...orders.values()];
}
const orderRateKey = (l) => l.srcItemId && (l.srcDocType === 'SALES_ORDER' || l.srcDocType === DELIVERY_CHALLAN)
    ? `${l.srcDocType}|${l.srcItemId}`
    : null;
exports.orderRateKey = orderRateKey;
async function readOrderLineRates(client, companyId, lines, held = []) {
    const idsOf = (type, of = lines) => [
        ...new Set(of.filter((l) => l.srcDocType === type && l.srcItemId).map((l) => l.srcItemId)),
    ];
    const direct = idsOf('SALES_ORDER');
    const ofChallan = idsOf(DELIVERY_CHALLAN);
    const [orderRows, challanRows] = await Promise.all([
        direct.length === 0
            ? Promise.resolve([])
            : client.$queryRaw `
          SELECT i.soi_id AS src_id, i.soi_item_id, i.soi_item_unit_id, u.iuc_to_base_factor,
                 i.soi_freight_qty, i.soi_load_qty
            FROM sales.sale_order_item i
            JOIN sales.sale_order o ON o.so_id = i.soi_order_id AND o.so_acc_year = i.soi_acc_year
            LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.soi_item_unit_id
           WHERE i.soi_id = ANY(${direct}::uuid[])
             AND ((o.so_company_id = ${companyId}::uuid AND i.soi_is_deleted = false)
                  OR i.soi_id = ANY(${idsOf('SALES_ORDER', held)}::uuid[]))`,
        ofChallan.length === 0
            ? Promise.resolve([])
            : client.$queryRaw `
          SELECT d.sdi_id AS src_id, i.soi_item_id, i.soi_item_unit_id, u.iuc_to_base_factor,
                 i.soi_freight_qty, i.soi_load_qty
            FROM sales.sale_dc_item d
            JOIN sales.sale_order_item i ON i.soi_id = d.sdi_src_item_id
            JOIN sales.sale_order o ON o.so_id = i.soi_order_id AND o.so_acc_year = i.soi_acc_year
            LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.soi_item_unit_id
           WHERE d.sdi_id = ANY(${ofChallan}::uuid[]) AND d.sdi_src_doc_type = 'SALES_ORDER'
             AND ((o.so_company_id = ${companyId}::uuid AND i.soi_is_deleted = false)
                  OR d.sdi_id = ANY(${idsOf(DELIVERY_CHALLAN, held)}::uuid[]))`,
    ]);
    const out = new Map();
    const put = (type, rows) => rows.forEach((r) => out.set(`${type}|${r.src_id}`, {
        itemId: r.soi_item_id,
        unitId: r.soi_item_unit_id,
        toBaseFactor: decOrNull(r.iuc_to_base_factor),
        freight: dec(r.soi_freight_qty),
        load: dec(r.soi_load_qty),
    }));
    put('SALES_ORDER', orderRows);
    put(DELIVERY_CHALLAN, challanRows);
    return out;
}
function sourceOrderIds(bill) {
    return new Set([
        ...orderIdsOf(bill.srcDocType, bill.srcDocId, bill.lines),
        ...bill.challanOrderIds,
    ]);
}
function ownCarried(bill) {
    const own = new Map();
    if (bill?.status !== 'POSTED') {
        return own;
    }
    for (const c of bill.charges) {
        if (c.srcCdId) {
            own.set(c.srcCdId, (own.get(c.srcCdId) ?? D(0)).plus(c.amount.abs()));
        }
    }
    return own;
}
function isTypedMethod(method) {
    const m = (method ?? '').trim().toUpperCase();
    return m === '' || m === 'FIXED';
}
async function readChargeRoles(client, chgIds) {
    const ids = [...new Set(chgIds.filter(Boolean))];
    if (ids.length === 0) {
        return new Map();
    }
    const rows = await client.$queryRaw `
    SELECT chg_id, chg_role FROM public.charge_master WHERE chg_id = ANY(${ids}::uuid[])`;
    return new Map(rows.map((r) => [r.chg_id, r.chg_role]));
}
async function readCarrySources(client, srcIds) {
    const ids = [...new Set(srcIds.filter(Boolean))];
    if (ids.length === 0) {
        return new Map();
    }
    const rows = await client.$queryRaw `
    SELECT c.cd_id, c.cd_doc_type, c.cd_doc_id, m.chg_role, c.cd_role,
           (c.cd_is_deleted = false AND c.cd_is_active = true) AS live
      FROM public.txn_charge_detail c
      LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
     WHERE c.cd_id = ANY(${ids}::uuid[])`;
    return new Map(rows.map((r) => [
        r.cd_id,
        {
            docType: r.cd_doc_type,
            docId: r.cd_doc_id,
            role: roleOf(r.chg_role, r.cd_role),
            live: r.live,
        },
    ]));
}
//# sourceMappingURL=bill-auto-charges.reader.js.map