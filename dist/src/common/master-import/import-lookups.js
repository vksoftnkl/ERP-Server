"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.matchOne = matchOne;
exports.matchNameFirst = matchNameFirst;
exports.matchState = matchState;
exports.loadStates = loadStates;
exports.gstinHoldersText = gstinHoldersText;
exports.loadGstinHolders = loadGstinHolders;
const party_name_offer_1 = require("../party/party-name-offer");
const import_problems_1 = require("./import-problems");
function matchOne(value, entries, keysOf, idOf) {
    const key = (0, party_name_offer_1.nameKey)(value);
    const hits = new Map();
    for (const entry of entries) {
        if (keysOf(entry).some((k) => k !== null && (0, party_name_offer_1.nameKey)(k) === key)) {
            hits.set(idOf(entry), entry);
        }
    }
    if (hits.size === 0) {
        return { kind: 'NONE' };
    }
    if (hits.size > 1) {
        return { kind: 'MANY' };
    }
    return { kind: 'OK', entry: [...hits.values()][0] };
}
function matchNameFirst(value, entries, nameOf, otherKeysOf, idOf) {
    const byName = matchOne(value, entries, (entry) => [nameOf(entry)], idOf);
    if (byName.kind !== 'NONE') {
        return byName;
    }
    return matchOne(value, entries, otherKeysOf, idOf);
}
function matchState(value, states) {
    const coded = /^(\d{1,2})(?:\s*[·.\-–]\s*.*)?$/.exec(value.trim());
    if (coded) {
        const code = coded[1].padStart(2, '0');
        const state = states.find((entry) => entry.code === code);
        return state ? { kind: 'OK', entry: state } : { kind: 'NONE' };
    }
    return matchOne(value, states, (state) => [state.name], (state) => state.code);
}
async function loadStates(client) {
    return client.$queryRaw `
      SELECT btrim(state_code) AS code, btrim(state_name) AS name, coalesce(is_active, true) AS active
        FROM fixed.state_codes
       WHERE is_deleted = false
       ORDER BY state_code`;
}
const GSTIN_HOLDER_WORD = {
    SUPPLIER: 'supplier',
    CUSTOMER: 'customer',
    LEDGER: 'ledger',
};
function gstinHoldersText(holders) {
    const named = holders
        .slice(0, import_problems_1.MAX_SHOWN)
        .map((h) => `${GSTIN_HOLDER_WORD[h.kind]} "${h.name}"`)
        .join(', ');
    return holders.length > import_problems_1.MAX_SHOWN ? `${named} and ${holders.length - import_problems_1.MAX_SHOWN} more` : named;
}
async function loadGstinHolders(client, companyId, gstins) {
    const keys = [...new Set(gstins.map((g) => g.trim().toUpperCase()).filter(Boolean))];
    const out = new Map();
    if (keys.length === 0) {
        return out;
    }
    const rows = await client.$queryRaw `
    SELECT x.gstin, x.id, x.name, x.kind
      FROM (
        SELECT upper(btrim(s.sup_gst_no)) AS gstin, s.sup_id AS id, s.sup_name AS name,
               'SUPPLIER' AS kind, s.sup_company_id AS company_id, 1 AS pref
          FROM purchase.suppliers s
         WHERE s.sup_is_deleted = false AND upper(btrim(s.sup_gst_no)) = ANY(${keys}::text[])
        UNION ALL
        SELECT upper(btrim(c.cus_gst_no)), c.cus_id, c.cus_name, 'CUSTOMER', c.cus_company_id, 2
          FROM sales.customers c
         WHERE c.cus_is_deleted = false AND upper(btrim(c.cus_gst_no)) = ANY(${keys}::text[])
        UNION ALL
        SELECT upper(btrim(l.led_gstin_no)), l.led_id, l.led_name, 'LEDGER', l.led_company_id, 3
          FROM accounts.acc_ledger_master l
         WHERE l.led_is_deleted = false AND upper(btrim(l.led_gstin_no)) = ANY(${keys}::text[])
      ) x
     WHERE x.company_id IS NULL OR x.company_id = ${companyId}::uuid
     ORDER BY x.gstin, x.pref, x.name`;
    const seen = new Set();
    for (const row of rows) {
        const key = `${row.gstin}|${row.id}`;
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        const list = out.get(row.gstin) ?? [];
        list.push({ gstin: row.gstin, id: row.id, name: row.name ?? '', kind: row.kind });
        out.set(row.gstin, list);
    }
    return out;
}
//# sourceMappingURL=import-lookups.js.map