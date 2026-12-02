"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUPPLIER_REQUIRED = void 0;
exports.grnSupplierRules = grnSupplierRules;
exports.trackedBySupplier = trackedBySupplier;
exports.realSupplierRequired = realSupplierRequired;
exports.blankSupplierOutcome = blankSupplierOutcome;
exports.blankSupplierIssue = blankSupplierIssue;
exports.resolveBlankSupplier = resolveBlankSupplier;
const client_1 = require("@prisma/client");
const stock_voucher_posting_helper_1 = require("../../stocks/stock-voucher/stock-voucher-posting.helper");
const purchase_errors_1 = require("../common/purchase.errors");
const purchase_settings_1 = require("../common/purchase-settings");
const purchase_unknown_supplier_1 = require("../common/purchase-unknown-supplier");
async function grnSupplierRules(db, a) {
    const placeholderId = a.placeholderId !== undefined ? a.placeholderId : await (0, purchase_unknown_supplier_1.unknownSupplierId)(db, a.companyId, a.branchId);
    const problems = [];
    if (!a.supplierId)
        return { placeholderId, underPlaceholder: false, problems };
    const underPlaceholder = (0, purchase_unknown_supplier_1.sameId)(a.supplierId, placeholderId);
    const poLines = a.lines.filter((l) => !!l.poItemId);
    if (underPlaceholder) {
        for (const l of poLines) {
            problems.push({ field: `lines.${l.index}.poItemId`, code: purchase_errors_1.PUR.GRN_MISMATCH, rule: 'PLACEHOLDER_PO',
                message: `Line ${l.lineNo}: SUPPLIER NOT KNOWN has no POs — receive a PO line under its own supplier.` });
        }
        const tracked = await trackedBySupplier(db, a.companyId, a.branchId, a.docDate, a.lines.map((l) => l.itemId));
        for (const l of a.lines) {
            if (!tracked.has(l.itemId.toLowerCase()))
                continue;
            problems.push({ field: `lines.${l.index}.itemId`, code: purchase_errors_1.PUR.UNKNOWN_SUPPLIER_TRACKED, params: { line: l.lineNo },
                message: `Line ${l.lineNo}: this item's stock is kept supplier-wise — pick the real supplier for this GRN.` });
        }
        return { placeholderId, underPlaceholder, problems };
    }
    if ((await (0, purchase_unknown_supplier_1.unknownSupplierLedgers)(db, [a.supplierId])).size) {
        problems.push((0, purchase_unknown_supplier_1.unknownSupplierNotHere)('header.supplierId'));
        return { placeholderId, underPlaceholder, problems };
    }
    if (poLines.length) {
        const pos = await db.$queryRaw `
      SELECT poi.poi_id, po.po_refno, po.po_supplier_id, po.po_company_id, po.po_branch_id
        FROM purchase.pur_order_item poi
        JOIN purchase.pur_order po ON po.po_id = poi.poi_po_id AND po.po_acc_year = poi.poi_acc_year
       WHERE poi.poi_id = ANY(${[...new Set(poLines.map((l) => l.poItemId))]}::uuid[])`;
        const byId = new Map(pos.map((p) => [p.poi_id.toLowerCase(), p]));
        for (const l of poLines) {
            const p = byId.get(l.poItemId.toLowerCase());
            if (!p)
                continue;
            if (!(0, purchase_unknown_supplier_1.sameId)(p.po_supplier_id, a.supplierId)) {
                problems.push({ field: `lines.${l.index}.poItemId`, code: purchase_errors_1.PUR.GRN_MISMATCH, message: `Line ${l.lineNo}: ${p.po_refno} is another supplier's PO.` });
            }
            else if (!(0, purchase_unknown_supplier_1.sameId)(p.po_company_id, a.companyId) || !(0, purchase_unknown_supplier_1.sameId)(p.po_branch_id, a.branchId)) {
                problems.push({ field: `lines.${l.index}.poItemId`, code: purchase_errors_1.PUR.GRN_MISMATCH, message: `Line ${l.lineNo}: ${p.po_refno} is another branch's PO.` });
            }
        }
    }
    return { placeholderId, underPlaceholder, problems };
}
async function trackedBySupplier(db, companyId, branchId, docDate, itemIds) {
    const ids = [...new Set(itemIds)];
    if (!ids.length)
        return new Set();
    const rows = await db.$queryRaw `
    SELECT itm.item_id
      FROM inventory.item_master itm
      ${(0, stock_voucher_posting_helper_1.effectivePolicyLateral)({
        companyId: client_1.Prisma.sql `${companyId}::uuid`,
        branchId: client_1.Prisma.sql `${branchId}::uuid`,
        itemId: client_1.Prisma.raw('itm.item_id'),
        itemGroupId: client_1.Prisma.raw('itm.item_group_id'),
        onDate: client_1.Prisma.sql `${docDate.slice(0, 10)}::date`,
    })}
     WHERE itm.item_id = ANY(${ids}::uuid[]) AND COALESCE(stp.stp_track_supplier, false)`;
    return new Set(rows.map((r) => r.item_id.toLowerCase()));
}
exports.SUPPLIER_REQUIRED = { field: 'header.supplierId', code: 'PUR_SUPPLIER_REQUIRED', message: 'Pick the supplier — a GRN posts against its supplier.' };
function realSupplierRequired() {
    return { field: 'header.supplierId', code: purchase_errors_1.PUR.GRN_REAL_SUPPLIER_REQUIRED,
        message: 'This company needs the real supplier on every GRN (purchase.grn_supplier_required) — SUPPLIER NOT KNOWN is not taken.' };
}
async function blankSupplierOutcome(db, companyId, branchId) {
    const settings = await (0, purchase_settings_1.loadPurchaseSettings)(db, companyId, branchId);
    if (settings.grnSupplierRequired)
        return { kind: 'REQUIRED' };
    const placeholder = await (0, purchase_unknown_supplier_1.unknownSupplier)(db, companyId, branchId);
    return placeholder ? { kind: 'ASK', placeholder } : { kind: 'NOT_SET' };
}
const NOT_SET_MESSAGE = 'No supplier is picked, and SUPPLIER NOT KNOWN is not set in App Settings — pick the supplier, or ask the admin to set it.';
const askMessage = (name) => `No supplier is picked — save this GRN under ${name}? The bill will set the real supplier. Send unknownSupplierConfirmed: true to go on.`;
function blankSupplierIssue(o) {
    if (o.kind === 'REQUIRED')
        return { ...exports.SUPPLIER_REQUIRED, level: 'REFUSE' };
    if (o.kind === 'NOT_SET')
        return { field: 'header.supplierId', code: purchase_errors_1.PUR.UNKNOWN_SUPPLIER_NOT_SET, message: NOT_SET_MESSAGE, level: 'REFUSE' };
    return { field: 'header.supplierId', code: purchase_errors_1.PUR.GRN_UNKNOWN_SUPPLIER_ASK, message: askMessage(o.placeholder.name), params: { name: o.placeholder.name }, level: 'WARN' };
}
async function resolveBlankSupplier(db, a) {
    const o = await blankSupplierOutcome(db, a.companyId, a.branchId);
    if (o.kind === 'REQUIRED')
        (0, purchase_errors_1.purRefuse)(exports.SUPPLIER_REQUIRED.message, exports.SUPPLIER_REQUIRED.code, exports.SUPPLIER_REQUIRED.field);
    if (o.kind === 'NOT_SET')
        (0, purchase_errors_1.purRefuse)(NOT_SET_MESSAGE, purchase_errors_1.PUR.UNKNOWN_SUPPLIER_NOT_SET, 'header.supplierId');
    if (!a.confirmed) {
        const message = askMessage(o.placeholder.name);
        (0, purchase_errors_1.purConflictMany)(message, [{ field: 'header.supplierId', code: purchase_errors_1.PUR.GRN_UNKNOWN_SUPPLIER_ASK, message, params: { name: o.placeholder.name }, confirmable: true }]);
    }
    return o.placeholder.id;
}
//# sourceMappingURL=purchase-grn-unknown-supplier.js.map