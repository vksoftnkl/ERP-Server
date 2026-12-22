"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadGstinHolders = exports.isLiveBranchOf = void 0;
exports.loadImportMasters = loadImportMasters;
exports.loadMobileHolders = loadMobileHolders;
exports.loadImportHolders = loadImportHolders;
exports.loadLivePrograms = loadLivePrograms;
exports.loadCardHolders = loadCardHolders;
const import_lookups_1 = require("../../../common/master-import/import-lookups");
Object.defineProperty(exports, "loadGstinHolders", { enumerable: true, get: function () { return import_lookups_1.loadGstinHolders; } });
const import_scope_1 = require("../../../common/master-import/import-scope");
Object.defineProperty(exports, "isLiveBranchOf", { enumerable: true, get: function () { return import_scope_1.isLiveBranchOf; } });
const party_name_offer_1 = require("../../../common/party/party-name-offer");
async function loadImportMasters(client, companyId) {
    const [areas, groups, priceLevels, states] = await Promise.all([
        client.$queryRaw `
      SELECT arm_id AS id, btrim(arm_name) AS name
        FROM sales.area_master
       WHERE arm_is_deleted = false AND arm_is_active = true AND btrim(coalesce(arm_name, '')) <> ''
       ORDER BY arm_name`,
        client.$queryRaw `
      SELECT cgr_id AS id, btrim(cgr_name) AS name
        FROM sales.cust_groups
       WHERE cgr_is_deleted = false AND cgr_is_active = true AND btrim(coalesce(cgr_name, '')) <> ''
         AND (cgr_company_id IS NULL OR cgr_company_id = ${companyId}::uuid)
       ORDER BY cgr_name`,
        client.$queryRaw `
      SELECT ipl_id AS id, btrim(ipl_name) AS name, nullif(btrim(ipl_uname), '') AS short
        FROM inventory.item_price_levels
       WHERE ipl_is_deleted = false AND ipl_status = true
       ORDER BY ipl_id`,
        (0, import_lookups_1.loadStates)(client),
    ]);
    return {
        areas,
        groups,
        priceLevels: priceLevels.map((row) => ({ ...row, id: Number(row.id) })),
        states,
    };
}
async function loadMobileHolders(client, companyId, mobiles) {
    const keys = [...new Set(mobiles.map((m) => (0, party_name_offer_1.lastTenDigits)(m)).filter((m) => m !== null))];
    const out = new Map();
    if (keys.length === 0) {
        return out;
    }
    const rows = await client.$queryRaw `
    SELECT right(regexp_replace(c.cus_phone1, '\\D', '', 'g'), 10) AS mobile, c.cus_id AS id, c.cus_name AS name
      FROM sales.customers c
     WHERE c.cus_is_deleted = false
       AND (c.cus_company_id IS NULL OR c.cus_company_id = ${companyId}::uuid)
       AND length(regexp_replace(coalesce(c.cus_phone1, ''), '\\D', '', 'g')) >= 10
       AND right(regexp_replace(c.cus_phone1, '\\D', '', 'g'), 10) = ANY(${keys}::text[])
     ORDER BY c.cus_name`;
    for (const row of rows) {
        const list = out.get(row.mobile) ?? [];
        list.push({ mobile: row.mobile, id: row.id, name: row.name ?? '' });
        out.set(row.mobile, list);
    }
    return out;
}
async function loadImportHolders(client, input) {
    const [names, gstins, mobiles] = await Promise.all([
        (0, party_name_offer_1.loadNameHolders)(client, { names: input.names, companyId: input.companyId }),
        (0, import_lookups_1.loadGstinHolders)(client, input.companyId, input.gstins),
        loadMobileHolders(client, input.companyId, input.mobiles),
    ]);
    return { names, gstins, mobiles };
}
const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
async function loadLivePrograms(client, scope) {
    const weekday = WEEKDAYS[new Date(`${scope.day}T00:00:00Z`).getUTCDay()];
    const rows = await client.$queryRaw `
    SELECT s.lsc_id AS id, btrim(s.lsc_name) AS name, s.lsc_expiry_basis AS basis,
           s.lsc_points_valid_days AS days, to_char(s.lsc_end_date, 'YYYY-MM-DD') AS end_date,
           s.lsc_cust_scope AS cust_scope,
           ARRAY(SELECT btrim(g.cgr_name)
                   FROM sales.loyalty_scheme_party p
                   JOIN sales.cust_groups g ON g.cgr_id = p.lsp_cust_group_id
                  WHERE p.lsp_lsc_id = s.lsc_id AND p.lsp_kind = 'CUSTOMER_GROUP'
                    AND p.lsp_is_exclude = false AND p.lsp_is_deleted = false AND p.lsp_is_active = true
                  ORDER BY g.cgr_name) AS types_in,
           ARRAY(SELECT btrim(g.cgr_name)
                   FROM sales.loyalty_scheme_party p
                   JOIN sales.cust_groups g ON g.cgr_id = p.lsp_cust_group_id
                  WHERE p.lsp_lsc_id = s.lsc_id AND p.lsp_kind = 'CUSTOMER_GROUP'
                    AND p.lsp_is_exclude = true AND p.lsp_is_deleted = false AND p.lsp_is_active = true
                  ORDER BY g.cgr_name) AS types_out
      FROM sales.loyalty_scheme s
     WHERE s.lsc_comp_id    = ${scope.companyId}::uuid
       AND s.lsc_is_deleted = false
       AND s.lsc_is_active  = true
       AND s.lsc_status     = 'APPROVED'
       AND s.lsc_type IN ('EARN', 'BOTH')
       AND (s.lsc_start_date IS NULL OR s.lsc_start_date <= ${scope.day}::date)
       AND (s.lsc_end_date   IS NULL OR s.lsc_end_date   >= ${scope.day}::date)
       AND (s.lsc_valid_weekdays IS NULL OR ${weekday} = ANY(string_to_array(s.lsc_valid_weekdays, ',')))
       AND s.lsc_bill_type = 'ALL'
       AND (s.lsc_branch_scope = 'ALL' OR EXISTS (
             SELECT 1 FROM sales.loyalty_scheme_branch b
              WHERE b.lsb_lsc_id = s.lsc_id AND b.lsb_branch_id = ${scope.branchId}::uuid
                AND b.lsb_is_exclude = false AND b.lsb_is_deleted = false AND b.lsb_is_active = true))
       AND NOT EXISTS (
             SELECT 1 FROM sales.loyalty_scheme_branch b
              WHERE b.lsb_lsc_id = s.lsc_id AND b.lsb_branch_id = ${scope.branchId}::uuid
                AND b.lsb_is_exclude = true AND b.lsb_is_deleted = false AND b.lsb_is_active = true)
       AND (s.lsc_cust_scope = 'ALL' OR EXISTS (
             SELECT 1 FROM sales.loyalty_scheme_party p
              WHERE p.lsp_lsc_id = s.lsc_id AND p.lsp_kind = 'CUSTOMER_GROUP'
                AND p.lsp_is_exclude = false AND p.lsp_is_deleted = false AND p.lsp_is_active = true))
     ORDER BY s.lsc_priority DESC, s.lsc_created_on DESC`;
    return rows.map((row) => ({
        id: row.id,
        name: row.name,
        expiryBasis: row.basis,
        validDays: row.days === null ? null : Number(row.days),
        endDate: row.end_date,
        custScope: row.cust_scope === 'LIST' ? 'LIST' : 'ALL',
        typesIn: row.types_in ?? [],
        typesOut: row.types_out ?? [],
    }));
}
async function loadCardHolders(client, companyId, cards) {
    const keys = [...new Set(cards.map((card) => card.trim().toUpperCase()).filter(Boolean))];
    const out = new Map();
    if (keys.length === 0) {
        return out;
    }
    const rows = await client.$queryRaw `
    SELECT upper(m.lmb_card_no) AS card, c.cus_name AS name
      FROM sales.loyalty_member m
      LEFT JOIN sales.customers c ON c.cus_id = m.lmb_cust_id
     WHERE m.lmb_comp_id    = ${companyId}::uuid
       AND m.lmb_is_deleted = false
       AND m.lmb_card_no IS NOT NULL
       AND upper(m.lmb_card_no) = ANY(${keys}::text[])`;
    for (const row of rows) {
        out.set(row.card, row.name ?? '');
    }
    return out;
}
//# sourceMappingURL=customer-import.lookups.js.map