"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lineIndexOf = exports.dayOf = void 0;
exports.docDateRefusals = docDateRefusals;
exports.latestSource = latestSource;
exports.mfgPartyDates = mfgPartyDates;
exports.businessDayOf = businessDayOf;
exports.receivedAtOnDocDate = receivedAtOnDocDate;
exports.receivedAtClock = receivedAtClock;
exports.storedLrDate = storedLrDate;
exports.storedMfgDates = storedMfgDates;
const business_day_1 = require("../../txn-date/business-day");
const txn_date_service_1 = require("../../txn-date/txn-date.service");
const dayOf = (v) => v instanceof Date ? (Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10)) : v && v.trim() ? v.trim().slice(0, 10) : null;
exports.dayOf = dayOf;
async function docDateRefusals(guard, db, f) {
    const doc = await guard.checkDocDate(db, {
        companyId: f.companyId,
        branchId: f.branchId,
        accYear: f.accYear,
        docDate: f.docDate,
        field: f.docField,
        userId: f.userId,
        kind: f.kind ?? 'OTHER',
        mode: f.mode,
        storedDate: f.storedDate ?? null,
    });
    const out = doc.filter((r) => !r.warning);
    if (f.mode === 'CANCEL')
        return out;
    const latest = latestSource(f.sources ?? []);
    if (latest)
        out.push(...(0, txn_date_service_1.checkSourceDate)({ docDate: f.docDate, sourceDate: latest.date, field: f.docField, sourceLabel: latest.label, sourceRef: latest.ref }));
    const dated = (f.party ?? []).map((p) => ({ ...p, day: (0, exports.dayOf)(p.date) })).filter((p) => p.day);
    const days = dated.length ? await guard.partyDateDays(db, { companyId: f.companyId, branchId: f.branchId }) : null;
    for (const p of dated) {
        out.push(...guard.checkPartyDate({ docDate: f.docDate, partyDate: p.day, field: p.field, label: p.label, ...(p.mayFollowDoc ? { mayFollowDoc: true } : {}),
            ...(days ? { today: days.today, calendarToday: days.calendarToday } : {}) }));
    }
    return out;
}
function latestSource(sources) {
    let best = null;
    for (const s of sources) {
        const d = (0, exports.dayOf)(s.date);
        if (d && (!best || d > best.date))
            best = { date: d, label: s.label, ref: s.ref };
    }
    return best;
}
function mfgPartyDates(lines, skip) {
    const out = [];
    lines.forEach((l, i) => {
        if (skip?.(l))
            return;
        (l.allocs ?? []).forEach((a, k) => {
            if ((0, exports.dayOf)(a.mfgDate))
                out.push({ date: (0, exports.dayOf)(a.mfgDate), field: `lines.${i}.allocs.${k}.mfgDate`, label: 'mfg date' });
        });
    });
    return out;
}
const lineIndexOf = (field) => {
    const m = /^lines\.(\d+)/.exec(field);
    return m ? Number(m[1]) : null;
};
exports.lineIndexOf = lineIndexOf;
const IST_MS = 330 * 60_000;
const cutoffMinutes = (cutoff) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(cutoff.trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};
function businessDayOf(at, cutoff) {
    return new Date(at.getTime() + IST_MS - cutoffMinutes(cutoff) * 60_000).toISOString().slice(0, 10);
}
function receivedAtOnDocDate(docDate, at, cutoff, now) {
    const doc = (0, exports.dayOf)(docDate);
    if (!doc || Number.isNaN(at.getTime()))
        return at;
    const ist = new Date(at.getTime() + IST_MS);
    const beforeCutoff = ist.getUTCHours() * 60 + ist.getUTCMinutes() < cutoffMinutes(cutoff);
    const [y, m, d] = doc.split('-').map(Number);
    const composed = new Date(Date.UTC(y, m - 1, d + (beforeCutoff ? 1 : 0), ist.getUTCHours(), ist.getUTCMinutes(), ist.getUTCSeconds(), ist.getUTCMilliseconds()) - IST_MS);
    const out = composed.getTime() === at.getTime() ? at : composed;
    return out.getTime() > now.getTime() ? now : out;
}
async function receivedAtClock(db, scope) {
    const cutoff = await (0, business_day_1.readDayCutoff)(db, scope);
    const [row] = await db.$queryRaw `SELECT now() AS now`;
    return { cutoff, now: row?.now ? new Date(row.now) : new Date() };
}
async function storedLrDate(db, docType, docId, accYear) {
    const [band] = await db.$queryRaw `
    SELECT to_char(ttd_lr_date, 'YYYY-MM-DD') AS d FROM public.txn_transport_detail
     WHERE ttd_doc_type = ${docType} AND ttd_doc_id = ${docId}::uuid AND ttd_acc_year = ${accYear}::bpchar AND NOT ttd_is_deleted LIMIT 1`;
    return band?.d ?? null;
}
async function storedMfgDates(db, docType, docId, accYear, lineTable) {
    const rows = lineTable === 'INVOICE'
        ? await db.$queryRaw `
        SELECT l.pii_line_no AS line_no, a.pia_row_no AS row_no, to_char(a.pia_mfg_date, 'YYYY-MM-DD') AS d
          FROM purchase.pur_item_alloc a
          JOIN purchase.pur_invoice_item l ON l.pii_id = a.pia_line_id AND l.pii_acc_year = a.pia_acc_year AND NOT l.pii_is_deleted
         WHERE a.pia_doc_type = ${docType} AND a.pia_doc_id = ${docId}::uuid AND a.pia_acc_year = ${accYear}::bpchar AND NOT a.pia_is_deleted
           AND a.pia_mfg_date IS NOT NULL
         ORDER BY l.pii_line_no, a.pia_row_no`
        : await db.$queryRaw `
        SELECT l.psri_line_no AS line_no, a.pia_row_no AS row_no, to_char(a.pia_mfg_date, 'YYYY-MM-DD') AS d
          FROM purchase.pur_item_alloc a
          JOIN purchase.pur_shortage_receipt_item l ON l.psri_id = a.pia_line_id AND l.psri_acc_year = a.pia_acc_year AND NOT l.psri_is_deleted
         WHERE a.pia_doc_type = ${docType} AND a.pia_doc_id = ${docId}::uuid AND a.pia_acc_year = ${accYear}::bpchar AND NOT a.pia_is_deleted
           AND a.pia_mfg_date IS NOT NULL
         ORDER BY l.psri_line_no, a.pia_row_no`;
    return rows.map((r) => ({ date: r.d, field: `lines.${Number(r.line_no) - 1}.allocs.${Number(r.row_no) - 1}.mfgDate`, label: 'mfg date' }));
}
//# sourceMappingURL=purchase-doc-dates.js.map