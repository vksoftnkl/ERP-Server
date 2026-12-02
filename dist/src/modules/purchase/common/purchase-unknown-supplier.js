"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sameId = exports.GRN_UNKNOWN_SUPPLIER_KEY = void 0;
exports.placeholderIdOf = placeholderIdOf;
exports.unknownSupplierId = unknownSupplierId;
exports.unknownSupplier = unknownSupplier;
exports.unknownSupplierLedgers = unknownSupplierLedgers;
exports.isUnknownSupplierLedger = isUnknownSupplierLedger;
exports.unknownSupplierNotHere = unknownSupplierNotHere;
exports.assertNotUnknownSupplier = assertNotUnknownSupplier;
const purchase_errors_1 = require("./purchase.errors");
exports.GRN_UNKNOWN_SUPPLIER_KEY = 'purchase.grn_unknown_supplier_id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function placeholderIdOf(value) {
    const v = (value ?? '').trim().toLowerCase();
    return UUID.test(v) ? v : null;
}
const sameId = (a, b) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
exports.sameId = sameId;
async function unknownSupplierId(db, companyId, branchId) {
    const [r] = await db.$queryRaw `
    SELECT out_effective_value AS value
      FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid, NULL::uuid, NULL::uuid)
     WHERE out_asd_key = ${exports.GRN_UNKNOWN_SUPPLIER_KEY}`;
    return placeholderIdOf(r?.value);
}
async function unknownSupplier(db, companyId, branchId) {
    const id = await unknownSupplierId(db, companyId, branchId);
    if (!id)
        return null;
    const [s] = await db.$queryRaw `SELECT sup_name FROM purchase.suppliers WHERE sup_id = ${id}::uuid`;
    return { id, name: s?.sup_name ?? 'SUPPLIER NOT KNOWN' };
}
async function unknownSupplierLedgers(db, ids) {
    const want = [...new Set(ids.map((x) => placeholderIdOf(x)).filter((x) => !!x))];
    if (!want.length)
        return new Set();
    const rows = await db.$queryRaw `
    SELECT DISTINCT lower(btrim(v.asv_value)) AS id
      FROM public.app_setting_value v
     WHERE v.asv_setting_key = ${exports.GRN_UNKNOWN_SUPPLIER_KEY} AND NOT v.asv_is_deleted
       AND lower(btrim(v.asv_value)) = ANY(${want}::text[])`;
    return new Set(rows.map((r) => r.id));
}
async function isUnknownSupplierLedger(db, ledId) {
    return (await unknownSupplierLedgers(db, [ledId])).size > 0;
}
function unknownSupplierNotHere(field) {
    return { field, code: purchase_errors_1.PUR.UNKNOWN_SUPPLIER_NOT_HERE,
        message: 'SUPPLIER NOT KNOWN is only for goods received on a GRN — pick the real supplier.' };
}
async function assertNotUnknownSupplier(db, parties) {
    const hits = await unknownSupplierLedgers(db, parties.map((p) => p.id));
    if (!hits.size)
        return;
    const errors = parties.filter((p) => { const id = placeholderIdOf(p.id); return !!id && hits.has(id); }).map((p) => unknownSupplierNotHere(p.field));
    (0, purchase_errors_1.purRefuseMany)(errors[0].message, errors);
}
//# sourceMappingURL=purchase-unknown-supplier.js.map