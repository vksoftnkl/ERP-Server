"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PARTY_GSTIN_IN_USE = void 0;
exports.normalizeGstinForCompare = normalizeGstinForCompare;
exports.findGstinHolders = findGstinHolders;
exports.gstinInUseRefusal = gstinInUseRefusal;
exports.assertGstinFree = assertGstinFree;
exports.gstinCheckNeeded = gstinCheckNeeded;
const module_shared_utils_1 = require("../utils/module-shared.utils");
const party_balance_service_1 = require("./party-balance.service");
exports.PARTY_GSTIN_IN_USE = 'PARTY_GSTIN_IN_USE';
const KIND_WORD = {
    SUPPLIER: 'supplier',
    CUSTOMER: 'customer',
    LEDGER: 'ledger',
};
function normalizeGstinForCompare(gstin) {
    return (gstin ?? '').trim().toUpperCase();
}
async function findGstinHolders(client, input) {
    const gstin = normalizeGstinForCompare(input.gstin);
    if (!gstin) {
        return [];
    }
    const rows = await client.$queryRaw `
    SELECT x.id, x.name, x.kind, x.company_id
      FROM (
        SELECT s.sup_id AS id, s.sup_name AS name, 'SUPPLIER' AS kind, s.sup_company_id AS company_id, 1 AS pref
          FROM purchase.suppliers s
         WHERE s.sup_is_deleted = false AND upper(btrim(s.sup_gst_no)) = ${gstin}
        UNION ALL
        SELECT c.cus_id, c.cus_name, 'CUSTOMER', c.cus_company_id, 2
          FROM sales.customers c
         WHERE c.cus_is_deleted = false AND upper(btrim(c.cus_gst_no)) = ${gstin}
        UNION ALL
        SELECT l.led_id, l.led_name, 'LEDGER', l.led_company_id, 3
          FROM accounts.acc_ledger_master l
         WHERE l.led_is_deleted = false AND upper(btrim(l.led_gstin_no)) = ${gstin}
      ) x
     WHERE (${input.excludeId ?? null}::uuid IS NULL OR x.id <> ${input.excludeId ?? null}::uuid)
       AND (${input.companyId}::uuid IS NULL OR x.company_id IS NULL
            OR x.company_id = ${input.companyId}::uuid)
     ORDER BY x.pref, x.name`;
    const seen = new Set();
    const out = [];
    for (const row of rows) {
        if (typeof row.id !== 'string' || seen.has(row.id)) {
            continue;
        }
        seen.add(row.id);
        out.push({ id: row.id, name: row.name ?? '', kind: row.kind, companyId: row.company_id });
    }
    return out;
}
function gstinInUseRefusal(field, gstin, holders) {
    const named = holders
        .slice(0, 3)
        .map((h) => `${KIND_WORD[h.kind]} "${h.name}"`)
        .join(', ');
    const more = holders.length > 3 ? ` and ${holders.length - 3} more` : '';
    const refusal = (0, party_balance_service_1.withFigures)({
        field,
        code: exports.PARTY_GSTIN_IN_USE,
        message: `GSTIN ${gstin} is already on ${named}${more}. Send the confirm flag to save anyway.`,
    }, `This GST No is already on ${named}${more}.`);
    return { ...refusal, confirmable: true, holders: [...holders] };
}
async function assertGstinFree(client, input) {
    const gstin = normalizeGstinForCompare(input.gstin);
    if (!gstin || input.confirmed === true) {
        return;
    }
    const holders = await findGstinHolders(client, {
        gstin,
        companyId: input.companyId,
        excludeId: input.excludeId ?? null,
    });
    if (holders.length > 0) {
        (0, module_shared_utils_1.throwConflict)('GST No already used by another party', [
            gstinInUseRefusal(input.field, gstin, holders),
        ]);
    }
}
function gstinCheckNeeded(isCreate, next, stored) {
    if (!normalizeGstinForCompare(next.gstin)) {
        return false;
    }
    if (isCreate || !stored) {
        return true;
    }
    return (normalizeGstinForCompare(next.gstin) !== normalizeGstinForCompare(stored.gstin) ||
        (next.companyId ?? null) !== (stored.companyId ?? null));
}
//# sourceMappingURL=party-gstin-duplicate.js.map