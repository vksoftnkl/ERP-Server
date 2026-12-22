"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.grnMfgField = exports.GRN_DATE_FIELD = exports.receivedAtOnDocDate = exports.receivedAtClock = exports.dayOf = exports.businessDayOf = void 0;
exports.grnDateRefusals = grnDateRefusals;
exports.mfgDatesOf = mfgDatesOf;
exports.storedGrnDates = storedGrnDates;
exports.storedGrnLrDate = storedGrnLrDate;
exports.storedGrnPartyDates = storedGrnPartyDates;
const client_1 = require("@prisma/client");
const purchase_doc_dates_1 = require("../common/purchase-doc-dates");
var purchase_doc_dates_2 = require("../common/purchase-doc-dates");
Object.defineProperty(exports, "businessDayOf", { enumerable: true, get: function () { return purchase_doc_dates_2.businessDayOf; } });
Object.defineProperty(exports, "dayOf", { enumerable: true, get: function () { return purchase_doc_dates_2.dayOf; } });
Object.defineProperty(exports, "receivedAtClock", { enumerable: true, get: function () { return purchase_doc_dates_2.receivedAtClock; } });
Object.defineProperty(exports, "receivedAtOnDocDate", { enumerable: true, get: function () { return purchase_doc_dates_2.receivedAtOnDocDate; } });
exports.GRN_DATE_FIELD = {
    DOC: 'docDate',
    CHALLAN: 'challanDate',
    EWB: 'ewbDate',
    LR: 'transport.lrDate',
};
const grnMfgField = (line, row) => `lines.${line}.allocs.${row}.mfgDate`;
exports.grnMfgField = grnMfgField;
async function grnDateRefusals(guard, db, f) {
    const doc = await guard.checkDocDate(db, {
        companyId: f.companyId,
        branchId: f.branchId,
        accYear: f.accYear,
        docDate: f.docDate,
        field: exports.GRN_DATE_FIELD.DOC,
        userId: f.userId,
        kind: 'OTHER',
        mode: f.mode,
        storedDate: f.storedDate ?? null,
    });
    const out = doc.filter((r) => !r.warning);
    if (f.mode === 'CANCEL')
        return out;
    const dated = [f.challanDate, f.ewbDate, f.lrDate, ...(f.mfg ?? []).map((m) => m.date)].some((d) => (0, purchase_doc_dates_1.dayOf)(d));
    const days = dated ? await guard.partyDateDays(db, { companyId: f.companyId, branchId: f.branchId }) : null;
    const party = (partyDate, field, label) => out.push(...guard.checkPartyDate({ docDate: f.docDate, partyDate: (0, purchase_doc_dates_1.dayOf)(partyDate), field, label,
        ...(days ? { today: days.today, calendarToday: days.calendarToday } : {}) }));
    party(f.challanDate, exports.GRN_DATE_FIELD.CHALLAN, 'challan date');
    party(f.ewbDate, exports.GRN_DATE_FIELD.EWB, 'e-way bill date');
    party(f.lrDate, exports.GRN_DATE_FIELD.LR, 'LR date');
    for (const m of f.mfg ?? [])
        party(m.date, (0, exports.grnMfgField)(m.line, m.row), 'mfg date');
    return out;
}
function mfgDatesOf(lines) {
    const out = [];
    lines.forEach((l, i) => (l.allocs ?? []).forEach((a, k) => {
        const date = (0, purchase_doc_dates_1.dayOf)(a.mfgDate);
        if (date)
            out.push({ line: i, row: k, date });
    }));
    return out;
}
async function storedGrnDates(db, grnId, accYear, forUpdate = false) {
    const [r] = await db.$queryRaw `
    SELECT grn_status AS status, grn_company_id AS company_id, grn_branch_id AS branch_id, grn_acc_year AS acc_year, grn_refno AS refno,
           to_char(grn_doc_date, 'YYYY-MM-DD') AS doc_date, to_char(grn_challan_date, 'YYYY-MM-DD') AS challan_date,
           to_char(grn_ewb_date, 'YYYY-MM-DD') AS ewb_date
      FROM purchase.pur_grn WHERE grn_id = ${grnId}::uuid AND grn_acc_year = ${accYear}::bpchar AND NOT grn_is_deleted
      ${forUpdate ? client_1.Prisma.sql `FOR UPDATE` : client_1.Prisma.empty}`;
    if (!r)
        return null;
    return { status: r.status, companyId: r.company_id, branchId: r.branch_id, accYear: r.acc_year.trim(), refno: r.refno, docDate: r.doc_date,
        challanDate: r.challan_date, ewbDate: r.ewb_date };
}
async function storedGrnLrDate(db, grnId, accYear) {
    const [band] = await db.$queryRaw `
    SELECT to_char(ttd_lr_date, 'YYYY-MM-DD') AS d FROM public.txn_transport_detail
     WHERE ttd_doc_type = 'GRN' AND ttd_doc_id = ${grnId}::uuid AND ttd_acc_year = ${accYear}::bpchar AND NOT ttd_is_deleted LIMIT 1`;
    return band?.d ?? null;
}
async function storedGrnPartyDates(db, grnId, accYear) {
    const lrDate = await storedGrnLrDate(db, grnId, accYear);
    const rows = await db.$queryRaw `
    SELECT gri.gri_line_no AS line_no, a.pia_row_no AS row_no, to_char(a.pia_mfg_date, 'YYYY-MM-DD') AS d
      FROM purchase.pur_item_alloc a
      JOIN purchase.pur_grn_item gri ON gri.gri_id = a.pia_line_id AND gri.gri_acc_year = a.pia_acc_year AND NOT gri.gri_is_deleted
     WHERE a.pia_doc_type = 'GRN' AND a.pia_doc_id = ${grnId}::uuid AND a.pia_acc_year = ${accYear}::bpchar AND NOT a.pia_is_deleted
       AND a.pia_mfg_date IS NOT NULL
     ORDER BY gri.gri_line_no, a.pia_row_no`;
    return { lrDate, mfg: rows.map((r) => ({ line: Number(r.line_no) - 1, row: Number(r.row_no) - 1, date: r.d })) };
}
//# sourceMappingURL=purchase-grn-dates.js.map