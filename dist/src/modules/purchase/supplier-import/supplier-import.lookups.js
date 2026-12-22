"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadImportMasters = loadImportMasters;
exports.loadTemplateBranch = loadTemplateBranch;
exports.loadPhoneHolders = loadPhoneHolders;
exports.loadImportHolders = loadImportHolders;
const import_lookups_1 = require("../../../common/master-import/import-lookups");
const import_scope_1 = require("../../../common/master-import/import-scope");
const party_name_offer_1 = require("../../../common/party/party-name-offer");
async function loadImportMasters(client) {
    const [groups, states] = await Promise.all([
        client.$queryRaw `
      SELECT spg_id AS id, btrim(spg_name) AS name,
             nullif(btrim(spg_short), '') AS short, nullif(btrim(spg_alias), '') AS alias
        FROM purchase.supplier_groups
       WHERE spg_is_deleted = false AND spg_is_active = true AND btrim(coalesce(spg_name, '')) <> ''
       ORDER BY spg_name`,
        (0, import_lookups_1.loadStates)(client),
    ]);
    return { groups, states };
}
async function loadTemplateBranch(client, companyId, branchId) {
    if (!branchId || !(await (0, import_scope_1.isLiveBranchOf)(client, companyId, branchId))) {
        return null;
    }
    const [row] = await client.$queryRaw `
    SELECT btrim(br_name) AS name FROM public.branch_master WHERE br_id = ${branchId}::uuid`;
    return { id: branchId, name: row?.name ?? '' };
}
async function loadPhoneHolders(client, companyId, phones) {
    const keys = [...new Set(phones.map((m) => (0, party_name_offer_1.lastTenDigits)(m)).filter((m) => m !== null))];
    const out = new Map();
    if (keys.length === 0) {
        return out;
    }
    const rows = await client.$queryRaw `
    SELECT right(regexp_replace(s.sup_phone, '\\D', '', 'g'), 10) AS mobile, s.sup_id AS id, s.sup_name AS name
      FROM purchase.suppliers s
     WHERE s.sup_is_deleted = false
       AND (s.sup_company_id IS NULL OR s.sup_company_id = ${companyId}::uuid)
       AND length(regexp_replace(coalesce(s.sup_phone, ''), '\\D', '', 'g')) >= 10
       AND right(regexp_replace(s.sup_phone, '\\D', '', 'g'), 10) = ANY(${keys}::text[])
     ORDER BY s.sup_name`;
    for (const row of rows) {
        const list = out.get(row.mobile) ?? [];
        list.push({ mobile: row.mobile, id: row.id, name: row.name ?? '' });
        out.set(row.mobile, list);
    }
    return out;
}
async function loadImportHolders(client, input) {
    const [names, gstins, phones] = await Promise.all([
        (0, party_name_offer_1.loadNameHolders)(client, { names: input.names, companyId: input.companyId }),
        (0, import_lookups_1.loadGstinHolders)(client, input.companyId, input.gstins),
        loadPhoneHolders(client, input.companyId, input.phones),
    ]);
    return { names, gstins, phones };
}
//# sourceMappingURL=supplier-import.lookups.js.map