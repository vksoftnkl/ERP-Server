"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.poUsedRowsSql = poUsedRowsSql;
exports.poLineUsage = poLineUsage;
exports.keptFreeExcess = keptFreeExcess;
exports.poLineDue = poLineDue;
const client_1 = require("@prisma/client");
const D = (v) => new client_1.Prisma.Decimal(v ?? 0);
const ZERO = D(0);
function poUsedRowsSql(poId) {
    const grnOf = poId ? client_1.Prisma.sql `AND gri.gri_src_doc_id = ${poId}::uuid` : client_1.Prisma.empty;
    const billOf = poId ? client_1.Prisma.sql `AND pii.pii_src_doc_id = ${poId}::uuid` : client_1.Prisma.empty;
    return client_1.Prisma.sql `
    SELECT d.id, d.q, d.free, CASE WHEN d.made_on < c.since THEN d.q ELSE 0 END AS before
      FROM (
        SELECT gri.gri_src_item_id AS id, (gri.gri_received_qty + gri.gri_damaged_qty) * gri.gri_to_base_factor AS q,
               CASE WHEN gri.gri_excess_action = 'KEEP_FREE' THEN GREATEST(gri.gri_free_qty - gri.gri_excess_qty, 0) ELSE gri.gri_free_qty END * gri.gri_to_base_factor AS free,
               g.grn_created_on AS made_on
          FROM purchase.pur_grn_item gri JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
         WHERE gri.gri_src_doc_type = 'PURCHASE_ORDER' ${grnOf} AND NOT gri.gri_is_deleted AND NOT g.grn_is_deleted AND g.grn_status <> 'CANCELLED'
        UNION ALL
        SELECT pii.pii_src_item_id, pii.pii_billed_qty * pii.pii_to_base_factor, pii.pii_free_qty * pii.pii_to_base_factor, p.pi_created_on
          FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
         WHERE pii.pii_src_doc_type = 'PURCHASE_ORDER' ${billOf} AND NOT pii.pii_is_deleted AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED') d
     CROSS JOIN (SELECT COALESCE((SELECT NULLIF(btrim(asd_default_value), '')::timestamptz FROM public.app_setting_def
                                   WHERE asd_key = 'purchase.po_free_followed_from' LIMIT 1), 'infinity'::timestamptz) AS since) c`;
}
async function poLineUsage(db, poId) {
    const rows = await db.$queryRaw `
    SELECT x.id, SUM(x.q) AS q, SUM(x.free) AS free, SUM(x.before) AS before FROM (${poUsedRowsSql(poId)}) x GROUP BY x.id`;
    return new Map(rows.map((r) => [r.id, { paid: D(r.q), free: D(r.free), paidBefore: D(r.before) }]));
}
function keptFreeExcess(moved, freeSent, storedExcess, typedFree) {
    if (typedFree != null && moved.greaterThan(0) && D(freeSent).lessThanOrEqualTo(D(typedFree)))
        return moved;
    return moved.plus(client_1.Prisma.Decimal.min(D(storedExcess), D(freeSent)));
}
function poLineDue(l, used) {
    const f = D(l.factor).isZero() ? D(1) : D(l.factor);
    const qty = D(l.qty), closed = D(l.shortClosedQty);
    const paid = D(used?.paid), free = D(used?.free), before = D(used?.paidBefore);
    const received = paid.dividedBy(f).toDecimalPlaces(6);
    const receivedFree = free.dividedBy(f).toDecimalPlaces(6);
    const oldAndDone = qty.greaterThan(0) && before.plus(closed.times(f)).greaterThanOrEqualTo(qty.times(f));
    const freeClosed = (l.shortCloseReason ?? null) !== null || oldAndDone;
    return {
        received, receivedFree,
        pending: client_1.Prisma.Decimal.max(qty.minus(received).minus(closed), ZERO),
        pendingFree: freeClosed ? ZERO : client_1.Prisma.Decimal.max(D(l.freeQty).minus(receivedFree), ZERO),
    };
}
//# sourceMappingURL=purchase-order-free.js.map