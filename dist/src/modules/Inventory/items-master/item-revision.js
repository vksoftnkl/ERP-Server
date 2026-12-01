"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ITEM_REVISION_TABLE = exports.ITEM_REVISION_SCREEN_NAME = void 0;
exports.itemRevisionSnapshot = itemRevisionSnapshot;
exports.sameRevision = sameRevision;
exports.ITEM_REVISION_SCREEN_NAME = 'Item Revision';
exports.ITEM_REVISION_TABLE = 'item_master';
const HEADER_SKIP = new Set([
    'item_created_on',
    'item_created_by',
    'item_modified_on',
    'item_modified_by',
    'item_is_deleted',
    'item_units_in_use',
    'item_photo',
    'item_image_url',
    'item_stock_policy_at_bill',
]);
const num = (v) => {
    if (v === null || v === undefined || v === '')
        return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};
const text = (v) => {
    if (v === null || v === undefined)
        return null;
    const s = String(v).trim();
    return s === '' ? null : s;
};
const yesNo = (v) => (v === true || v === 'true' ? 'Yes' : 'No');
const joinName = (...parts) => parts.filter((p) => !!p).join(' · ');
function itemRevisionSnapshot(composite) {
    const header = {};
    for (const [key, value] of Object.entries(composite.item)) {
        if (!HEADER_SKIP.has(key))
            header[key] = typeof value === 'boolean' ? yesNo(value) : value;
    }
    const lines = [];
    const push = (line) => lines.push({ lineNo: lines.length + 1, ...line });
    const units = [...(composite.unit_conversions ?? [])].sort((a, b) => (num(a.iuc_unit_slno) ?? 0) - (num(b.iuc_unit_slno) ?? 0));
    for (const u of units) {
        const row = u;
        push({
            lineId: u.iuc_id,
            section: 'Unit',
            name: joinName(text(row.iuc_unit_name) ?? text(u.iuc_unit_id), u.iuc_is_base_unit ? '(stock unit)' : null),
            unitId: u.iuc_unit_id,
            conv: num(u.iuc_unit_factor),
            toBase: num(u.iuc_to_base_factor),
            weight: num(u.iuc_uom_weight),
            isDefault: yesNo(u.iuc_is_default_unit),
            remarks: text(u.iuc_uom_remarks),
        });
    }
    const prices = [...(composite.prices ?? [])].sort((a, b) => (num(a.ipm_sl_no) ?? 0) - (num(b.ipm_sl_no) ?? 0));
    for (const p of prices) {
        const row = p;
        const mrpBucket = num(row.ipm_bucket_mrp);
        push({
            lineId: p.ipm_id,
            section: 'Price',
            name: joinName(text(row.ipm_unit_name), text(row.ipm_branch_name), text(row.ipm_godown_name), mrpBucket ? `MRP ${mrpBucket}` : null),
            unitId: p.ipm_uc_unit_id,
            profitType: text(p.ipm_profit_type),
            roundOff: num(p.ipm_round_off),
            cost: num(p.ipm_cost_price),
            priceA: num(p.ipm_sales_price_a),
            priceB: num(p.ipm_sales_price_b),
            priceC: num(p.ipm_sales_price_c),
            priceD: num(p.ipm_sales_price_d),
            profitA: num(p.ipm_price_a_markup_perc),
            profitB: num(p.ipm_price_b_markup_perc),
            mrp: num(p.ipm_max_price),
            minPrice: num(p.ipm_min_price),
            discPerc: num(p.ipm_disc_perc),
            isActive: yesNo(p.ipm_is_active),
        });
    }
    for (const e of composite.ean_codes ?? []) {
        const row = e;
        push({
            lineId: e.ean_id,
            section: 'Barcode',
            name: joinName(text(row.ean_unit_name) ?? text(e.ean_unit_id), e.ean_is_default ? '(default)' : null),
            unitId: e.ean_unit_id,
            barcode: text(e.ean_code),
            isActive: yesNo(e.ean_is_active),
        });
    }
    for (const r of composite.reorders ?? []) {
        const row = r;
        push({
            lineId: r.ir_id,
            section: 'Reorder',
            name: joinName(text(row.ir_unit_name) ?? 'any unit', text(row.ir_branch_name), text(row.ir_godown_name)),
            unitId: r.ir_unit_id,
            minLevel: num(r.ir_min_level),
            maxLevel: num(r.ir_max_level),
            reorderLevel: num(r.ir_reorder_level),
            reorderQty: num(r.ir_reorder_qty),
            isActive: yesNo(r.ir_is_active),
        });
    }
    const recipe = [...(composite.recipe_inputs ?? [])].sort((a, b) => a.iri_line_no - b.iri_line_no || a.iri_choice_no - b.iri_choice_no);
    for (const r of recipe) {
        push({
            lineId: r.iri_id,
            section: 'Made from',
            name: joinName(`${r.iri_line_no}${r.iri_choice_no > 1 ? ` or ${r.iri_choice_no - 1}` : ''}`, text(r.input_item_name)),
            inputItemId: r.iri_input_item_id,
            qtyPer1: num(r.iri_qty),
            lossPct: num(r.iri_loss_pct),
        });
    }
    for (const g of composite.bulk_godowns ?? []) {
        push({
            lineId: g.ibg_id,
            section: 'Bulk godown',
            name: joinName(text(g.branch_name) ?? g.ibg_branch_id, text(g.godown_name)),
            branchId: g.ibg_branch_id,
            godownId: g.ibg_godown_id,
        });
    }
    return { header, lines };
}
const stableJson = (v) => JSON.stringify(v, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => x.localeCompare(y)))
    : value);
function sameRevision(a, b) {
    if (a === null)
        return false;
    return stableJson(a) === stableJson(b);
}
//# sourceMappingURL=item-revision.js.map