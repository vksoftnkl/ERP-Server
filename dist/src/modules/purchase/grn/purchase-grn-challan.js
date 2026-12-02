"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalizeDocNo = normalizeDocNo;
exports.findChallanHolders = findChallanHolders;
exports.holdersText = holdersText;
exports.challanDuplicateRefusal = challanDuplicateRefusal;
exports.assertChallanFree = assertChallanFree;
exports.challanFieldsToAsk = challanFieldsToAsk;
const client_1 = require("@prisma/client");
const error_wording_1 = require("../../../common/error-wording/error-wording");
const purchase_errors_1 = require("../common/purchase.errors");
function normalizeDocNo(v) {
    return (v ?? '').replace(/\s+/g, '').toUpperCase();
}
const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
async function findChallanHolders(db, a) {
    const norm = normalizeDocNo(a.number);
    if (!norm)
        return [];
    const col = client_1.Prisma.raw(a.field === 'header.challanNo' ? 'g.grn_challan_no' : 'g.grn_supplier_inv_no');
    const rows = await db.$queryRaw(client_1.Prisma.sql `
    SELECT g.grn_id, btrim(g.grn_acc_year) AS acc_year, g.grn_refno AS refno, to_char(g.grn_doc_date, 'YYYY-MM-DD') AS doc_date, g.grn_status AS status, ${col} AS num
      FROM purchase.pur_grn g
     WHERE g.grn_company_id = ${a.companyId}::uuid AND g.grn_supplier_id = ${a.supplierId}::uuid
       AND NOT g.grn_is_deleted AND g.grn_status <> 'CANCELLED'
       AND upper(regexp_replace(${col}, '[[:space:]]', '', 'g')) = ${norm}
       AND (${a.excludeGrnId ?? null}::uuid IS NULL OR g.grn_id <> ${a.excludeGrnId ?? null}::uuid)
     ORDER BY g.grn_doc_date DESC, g.grn_created_on DESC
     LIMIT 5`);
    return rows.map((r) => ({ grnId: r.grn_id, accYear: r.acc_year, refno: r.refno, docDate: r.doc_date, status: r.status, number: r.num }));
}
function holdersText(holders) {
    const named = holders.slice(0, 3).map((h) => `${h.refno} (${dmy(h.docDate)})`);
    const more = holders.length > 3 ? ` and ${holders.length - 3} more` : '';
    return named.length > 1 ? `${named.slice(0, -1).join(', ')}${more ? ', ' : ' and '}${named[named.length - 1]}${more}` : `${named[0] ?? ''}${more}`;
}
function challanDuplicateRefusal(field, number, holders) {
    const what = field === 'header.challanNo' ? 'Challan' : 'Supplier invoice';
    const on = holdersText(holders);
    const detail = { field, code: purchase_errors_1.PUR.GRN_CHALLAN_DUPLICATE,
        message: `${what} ${number} of this supplier is already on ${on}. Send challanDupConfirmed: true to save anyway.` };
    const words = (0, error_wording_1.wordingFor)(detail);
    return { ...detail, ...(words ? { user: { ...words, line: `This ${field === 'header.challanNo' ? 'challan' : 'invoice'} no is already on ${on}.` } } : {}),
        confirmable: true, holders: [...holders] };
}
async function assertChallanFree(db, a) {
    if (a.confirmed === true || !a.supplierId)
        return;
    const ask = a.fields ?? ['header.challanNo', 'header.supplierInvNo'];
    const errors = [];
    for (const [field, number] of [['header.challanNo', a.challanNo], ['header.supplierInvNo', a.supplierInvNo]]) {
        if (!ask.includes(field) || !normalizeDocNo(number))
            continue;
        const holders = await findChallanHolders(db, { companyId: a.companyId, supplierId: a.supplierId, field, number: number, excludeGrnId: a.excludeGrnId });
        if (holders.length)
            errors.push(challanDuplicateRefusal(field, number.trim(), holders));
    }
    if (errors.length)
        (0, purchase_errors_1.purConflictMany)(errors[0].message, errors);
}
function challanFieldsToAsk(stored, next) {
    const all = ['header.challanNo', 'header.supplierInvNo'];
    if (!stored || (next.post && stored.status === 'DRAFT'))
        return all;
    if ((stored.supplierId ?? '').toLowerCase() !== (next.supplierId ?? '').toLowerCase())
        return all;
    return all.filter((f) => f === 'header.challanNo'
        ? normalizeDocNo(next.challanNo) !== normalizeDocNo(stored.challanNo)
        : normalizeDocNo(next.supplierInvNo) !== normalizeDocNo(stored.supplierInvNo));
}
//# sourceMappingURL=purchase-grn-challan.js.map