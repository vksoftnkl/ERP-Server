"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lookupSql = lookupSql;
exports.levelsSql = levelsSql;
exports.settingsSql = settingsSql;
exports.productsSql = productsSql;
exports.tickedCountSql = tickedCountSql;
exports.unitsSql = unitsSql;
exports.pricesSql = pricesSql;
exports.custRatesSql = custRatesSql;
exports.qtySlabsSql = qtySlabsSql;
exports.changesSql = changesSql;
exports.lastSentSql = lastSentSql;
exports.inHandSql = inHandSql;
exports.orderedSql = orderedSql;
exports.inHandByGodownSql = inHandByGodownSql;
exports.openOrdersSql = openOrdersSql;
exports.schemesSql = schemesSql;
exports.schemeItemsSql = schemeItemsSql;
exports.schemePartiesSql = schemePartiesSql;
exports.schemeBranchesSql = schemeBranchesSql;
exports.schemeSlabsSql = schemeSlabsSql;
exports.momentSql = momentSql;
exports.fiscalYearSql = fiscalYearSql;
const client_1 = require("@prisma/client");
function lookupSql(p) {
    return client_1.Prisma.sql `
    SELECT c.comp_id, c.comp_name, c.comp_is_deleted, c.comp_gst_applicable,
           NULLIF(btrim(c.comp_addr1), '') AS comp_addr1,
           NULLIF(btrim(c.comp_addr2), '') AS comp_addr2,
           NULLIF(btrim(concat_ws(' ', NULLIF(btrim(c.comp_addr3), ''), NULLIF(btrim(c.comp_city), ''),
                                  NULLIF(btrim(c.comp_pin::text), ''))), '') AS comp_addr3,
           NULLIF(btrim(c.comp_gstin_no), '') AS comp_gstin,
           NULLIF(btrim(c.comp_phone), '') AS comp_phone,
           b.br_id, b.br_name, b.br_comp_id, b.br_is_deleted,
           NULLIF(btrim(b.br_phone), '') AS br_phone,
           cu.cus_id, cu.cus_name, cu.cus_company_id, cu.cus_is_deleted, cu.cus_is_active,
           cu.cus_price_level_id, cu.cus_group_id, cu.cus_area_id,
           a.arm_name, a.arm_city_id,
           NULLIF(btrim(l.led_wa_lang), '') AS led_wa_lang,
           g.gdl_branch_id, g.gdl_name, g.gdl_is_deleted,
           (SELECT count(*)::int FROM inventory.item_group_master x
             WHERE x.itg_id = ANY(${p.groupIds}::uuid[]) AND x.itg_is_deleted = false) AS groups_found,
           (SELECT count(*)::int FROM inventory.item_brand_master x
             WHERE x.brand_id = ANY(${p.brandIds}::uuid[]) AND x.brand_is_deleted = false) AS brands_found,
           (SELECT count(*)::int FROM inventory.item_category_master x
             WHERE x.category_id = ANY(${p.categoryIds}::uuid[]) AND x.category_is_deleted = false) AS categories_found
      FROM (SELECT 1) one
      LEFT JOIN public.companys c ON c.comp_id = ${p.companyId}::uuid
      LEFT JOIN public.branch_master b ON b.br_id = ${p.branchId}::uuid
      LEFT JOIN sales.customers cu ON cu.cus_id = ${p.customerId}::uuid
      LEFT JOIN sales.area_master a ON a.arm_id = cu.cus_area_id
      LEFT JOIN accounts.acc_ledger_master l ON l.led_id = cu.cus_id
      LEFT JOIN inventory.godown_locations g ON g.gdl_id = ${p.godownId}::uuid`;
}
function levelsSql() {
    return client_1.Prisma.sql `
    SELECT price_lvl_id AS id, btrim(price_lvl_name) AS name,
           COALESCE(NULLIF(btrim(price_lvl_short), ''), btrim(price_lvl_name)) AS short,
           COALESCE(price_lvl_is_active, false) AS active, COALESCE(price_lvl_is_admin, false) AS admin
      FROM fixed.price_levels
     WHERE COALESCE("price_lvl_isDeleted", false) = false
     ORDER BY price_lvl_id`;
}
function settingsSql(companyId, branchId) {
    return client_1.Prisma.sql `
    SELECT out_asd_key AS key, out_effective_value AS value
      FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid, NULL::uuid, NULL::uuid)
     WHERE out_asd_key IN ('sales.apply_qty_prices', 'sales.default_price_level', 'whatsapp.default_language')`;
}
function productsSql(s) {
    const ctes = [];
    if (s.groupIds.length) {
        ctes.push(client_1.Prisma.sql `gt AS (
      SELECT x.itg_id AS id FROM inventory.item_group_master x WHERE x.itg_id = ANY(${s.groupIds}::uuid[])
      UNION
      SELECT c.itg_id FROM inventory.item_group_master c JOIN gt ON c.itg_parent_id = gt.id)`);
    }
    if (s.brandIds.length) {
        ctes.push(client_1.Prisma.sql `bt AS (
      SELECT x.brand_id AS id FROM inventory.item_brand_master x WHERE x.brand_id = ANY(${s.brandIds}::uuid[])
      UNION
      SELECT c.brand_id FROM inventory.item_brand_master c JOIN bt ON c.brand_parent_id = bt.id)`);
    }
    if (s.categoryIds.length) {
        ctes.push(client_1.Prisma.sql `ct AS (
      SELECT x.category_id AS id FROM inventory.item_category_master x WHERE x.category_id = ANY(${s.categoryIds}::uuid[])
      UNION
      SELECT c.category_id FROM inventory.item_category_master c JOIN ct ON c.category_parent_id = ct.id)`);
    }
    const withPart = ctes.length ? client_1.Prisma.sql `WITH RECURSIVE ${client_1.Prisma.join(ctes, ',\n')}` : client_1.Prisma.empty;
    return client_1.Prisma.sql `
    ${withPart}
    SELECT i.item_id, NULLIF(btrim(i.item_code), '') AS item_code, i.item_name_en,
           NULLIF(btrim(i.item_name_ta), '') AS item_name_ta,
           i.item_group_id, i.item_brand_id, i.item_category_id, i.item_section_id,
           i.item_sort_order, i.item_is_service, i.item_incl_tax,
           g.itg_name, g.itg_sort, br.brand_name, br.brand_sort, ca.category_name, ca.category_sort
      FROM inventory.item_master i
      LEFT JOIN inventory.item_group_master g ON g.itg_id = i.item_group_id
      LEFT JOIN inventory.item_brand_master br ON br.brand_id = i.item_brand_id
      LEFT JOIN inventory.item_category_master ca ON ca.category_id = i.item_category_id
     WHERE (i.item_company_id IS NULL OR i.item_company_id = ${s.companyId}::uuid)
       AND (i.item_branch_id IS NULL OR i.item_branch_id = ${s.branchId}::uuid)
       AND i.item_is_active = true
       AND i.item_is_deleted = false
       AND i.item_allow_sales = true
       ${s.priceListOnly ? client_1.Prisma.sql `AND i.item_price_list = true` : client_1.Prisma.empty}
       ${s.groupIds.length ? client_1.Prisma.sql `AND i.item_group_id IN (SELECT id FROM gt)` : client_1.Prisma.empty}
       ${s.brandIds.length ? client_1.Prisma.sql `AND i.item_brand_id IN (SELECT id FROM bt)` : client_1.Prisma.empty}
       ${s.categoryIds.length ? client_1.Prisma.sql `AND i.item_category_id IN (SELECT id FROM ct)` : client_1.Prisma.empty}
     ORDER BY i.item_id
     LIMIT ${s.take}`;
}
function tickedCountSql(companyId, branchId) {
    return client_1.Prisma.sql `
    SELECT EXISTS (
      SELECT 1 FROM inventory.item_master i
       WHERE (i.item_company_id IS NULL OR i.item_company_id = ${companyId}::uuid)
         AND (i.item_branch_id IS NULL OR i.item_branch_id = ${branchId}::uuid)
         AND i.item_is_active = true AND i.item_is_deleted = false AND i.item_allow_sales = true
         AND i.item_price_list = true) AS any_ticked`;
}
function unitsSql(itemIds) {
    return client_1.Prisma.sql `
    SELECT u.iuc_id, u.iuc_item_id, u.iuc_to_base_factor, u.iuc_unit_slno,
           COALESCE(u.iuc_is_default_unit, false) AS iuc_is_default_unit,
           COALESCE(u.iuc_is_base_unit, false) AS iuc_is_base_unit,
           COALESCE(u.iuc_is_big_unit, false) AS iuc_is_big_unit,
           COALESCE(NULLIF(btrim(m.unit_name), ''), '?') AS unit_name
      FROM inventory.item_unit_conversion u
      LEFT JOIN inventory.item_unit_master m ON m.unit_id = u.iuc_unit_id
     WHERE u.iuc_item_id = ANY(${itemIds}::uuid[])
       AND u.iuc_is_active = true
       AND u.iuc_is_deleted = false
     ORDER BY u.iuc_item_id, u.iuc_unit_slno, u.iuc_id`;
}
function pricesSql(itemIds, companyId, branchId) {
    return client_1.Prisma.sql `
    SELECT p.ipm_id, p.ipm_item_id, p.ipm_uc_unit_id, p.ipm_company_id, p.ipm_branch_id,
           p.ipm_key_mrp, p.ipm_key_sp, p.ipm_effective_from::text AS ipm_effective_from,
           p.ipm_effective_to::text AS ipm_effective_to, p.ipm_is_deleted,
           p.ipm_sales_price_a, p.ipm_sales_price_b, p.ipm_sales_price_c, p.ipm_sales_price_d,
           p.ipm_price_a_wot, p.ipm_price_b_wot, p.ipm_price_c_wot, p.ipm_price_d_wot,
           p.ipm_max_price, p.ipm_min_price, p.ipm_cost_price, p.ipm_cost_wot
      FROM inventory.item_price_master p
     WHERE p.ipm_item_id = ANY(${itemIds}::uuid[])
       AND p.ipm_is_deleted = false
       AND (p.ipm_company_id IS NULL OR p.ipm_company_id = ${companyId}::uuid)
       AND (p.ipm_branch_id IS NULL OR p.ipm_branch_id = ${branchId}::uuid)
     ORDER BY p.ipm_item_id, p.ipm_uc_unit_id, p.ipm_id`;
}
function custRatesSql(customerId) {
    return client_1.Prisma.sql `
    SELECT DISTINCT ON (r.csr_unit_rate_id) r.csr_unit_rate_id, r.csr_disc_qty
      FROM sales.cust_item_rates r
     WHERE r.csr_customer_id = ${customerId}::uuid
       AND r.csr_is_active = true
       AND r.csr_is_deleted = false
     ORDER BY r.csr_unit_rate_id, r.csr_id`;
}
function qtySlabsSql(itemIds) {
    return client_1.Prisma.sql `
    SELECT q.iqp_id, q.iqp_item_id, q.iqp_item_unit_id, q.iqp_company_id, q.iqp_branch_id,
           q.iqp_party_id, q.iqp_price_level, q.iqp_from_qty, q.iqp_to_qty, q.iqp_price_mode,
           q.iqp_disc_pct, q.iqp_flat_off, q.iqp_price, q.iqp_is_tax_incl,
           q.iqp_effective_from, q.iqp_effective_to, q.iqp_is_active, q.iqp_modified_on
      FROM inventory.item_qty_price q
     WHERE q.iqp_item_id = ANY(${itemIds}::uuid[])
       AND q.iqp_is_deleted = false
       AND q.iqp_is_active = true
     ORDER BY q.iqp_from_qty, q.iqp_id`;
}
function changesSql(itemIds, companyId, branchId, since) {
    return client_1.Prisma.sql `
    SELECT DISTINCT ON (c.ipcl_item_id, c.ipcl_unit_id)
           c.ipcl_item_id, c.ipcl_unit_id, c.ipcl_before
      FROM inventory.item_price_change_log c
     WHERE c.ipcl_price_table = 'IPM'
       AND c.ipcl_item_id = ANY(${itemIds}::uuid[])
       AND c.ipcl_changed_on >= (${since}::timestamp AT TIME ZONE 'Asia/Kolkata')
       AND (c.ipcl_company_id IS NULL OR c.ipcl_company_id = ${companyId}::uuid)
       AND (c.ipcl_branch_id IS NULL OR c.ipcl_branch_id = ${branchId}::uuid)
       AND c.ipcl_bucket_mrp IS NULL
       AND c.ipcl_bucket_sp IS NULL
       AND c.ipcl_before IS NOT NULL
     ORDER BY c.ipcl_item_id, c.ipcl_unit_id, c.ipcl_changed_on, c.ipcl_id`;
}
function lastSentSql(companyId, branchId, customerId) {
    return client_1.Prisma.sql `
    SELECT (s.pls_sent_on AT TIME ZONE 'Asia/Kolkata')::date::text AS d,
           to_char(s.pls_sent_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS at
      FROM inventory.price_list_sent s
     WHERE s.pls_company_id = ${companyId}::uuid
       ${customerId ? client_1.Prisma.sql `AND s.pls_customer_id = ${customerId}::uuid` : client_1.Prisma.sql `AND s.pls_branch_id = ${branchId}::uuid`}
     ORDER BY s.pls_sent_on DESC
     LIMIT 1`;
}
function inHandSql(itemIds, companyId, branchId, godownId) {
    return client_1.Prisma.sql `
    SELECT b.sbl_item_id AS item_id, SUM(b.sbl_on_hand_qty) AS qty
      FROM stock.stock_balance b
     WHERE b.sbl_item_id = ANY(${itemIds}::uuid[])
       AND b.sbl_company_id = ${companyId}::uuid
       AND b.sbl_branch_id = ${branchId}::uuid
       AND b.sbl_bucket = 'SALEABLE'
       AND b.sbl_is_deleted = false
       ${godownId ? client_1.Prisma.sql `AND b.sbl_godown_id = ${godownId}::uuid` : client_1.Prisma.empty}
     GROUP BY b.sbl_item_id`;
}
const OPEN_ORDER_WHERE = (companyId, branchId) => client_1.Prisma.sql `
       o.so_company_id = ${companyId}::uuid
       AND o.so_branch_id = ${branchId}::uuid
       AND o.so_status IN ('CONFIRMED', 'PARTIAL')
       AND o.so_is_deleted = false
       AND i.soi_is_deleted = false
       AND i.soi_line_status <> 'CANCELLED'
       AND i.soi_pending_qty > 0`;
function orderedSql(itemIds, companyId, branchId) {
    return client_1.Prisma.sql `
    SELECT i.soi_item_id AS item_id, SUM(i.soi_pending_qty * COALESCE(i.soi_to_base_factor, 1)) AS qty
      FROM sales.sale_order_item i
      JOIN sales.sale_order o ON o.so_id = i.soi_order_id AND o.so_acc_year = i.soi_acc_year
     WHERE i.soi_item_id = ANY(${itemIds}::uuid[])
       AND ${OPEN_ORDER_WHERE(companyId, branchId)}
     GROUP BY i.soi_item_id`;
}
function inHandByGodownSql(itemId, companyId, branchId, godownId) {
    return client_1.Prisma.sql `
    SELECT b.sbl_godown_id AS godown_id, COALESCE(g.gdl_name, '') AS name, SUM(b.sbl_on_hand_qty) AS qty
      FROM stock.stock_balance b
      LEFT JOIN inventory.godown_locations g ON g.gdl_id = b.sbl_godown_id
     WHERE b.sbl_item_id = ${itemId}::uuid
       AND b.sbl_company_id = ${companyId}::uuid
       AND b.sbl_branch_id = ${branchId}::uuid
       AND b.sbl_bucket = 'SALEABLE'
       AND b.sbl_is_deleted = false
       ${godownId ? client_1.Prisma.sql `AND b.sbl_godown_id = ${godownId}::uuid` : client_1.Prisma.empty}
     GROUP BY b.sbl_godown_id, g.gdl_name, g.gdl_sort
    HAVING SUM(b.sbl_on_hand_qty) <> 0
     ORDER BY g.gdl_sort NULLS LAST, lower(COALESCE(g.gdl_name, ''))`;
}
function openOrdersSql(itemId, companyId, branchId) {
    return client_1.Prisma.sql `
    SELECT o.so_id AS order_id, NULLIF(btrim(o.so_order_refno), '') AS ref_no,
           o.so_order_date::text AS order_date, NULLIF(btrim(o.so_cust_name), '') AS customer,
           i.soi_pending_qty AS qty, COALESCE(m.unit_name, '') AS unit
      FROM sales.sale_order_item i
      JOIN sales.sale_order o ON o.so_id = i.soi_order_id AND o.so_acc_year = i.soi_acc_year
      LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.soi_item_unit_id
      LEFT JOIN inventory.item_unit_master m ON m.unit_id = u.iuc_unit_id
     WHERE i.soi_item_id = ${itemId}::uuid
       AND ${OPEN_ORDER_WHERE(companyId, branchId)}
     ORDER BY o.so_order_date, o.so_order_refno, i.soi_line_no`;
}
function schemesSql(companyId, asOn) {
    return client_1.Prisma.sql `
    SELECT p.prm_id, p.prm_code, p.prm_name, p.prm_comp_id, p.prm_branch_id, p.prm_status,
           p.prm_apply_on, p.prm_benefit, p.prm_priority, p.prm_stack_mode, p.prm_auto_apply,
           p.prm_calc_on_amount_type, p.prm_include_tax, p.prm_bill_type, p.prm_min_bill_amount,
           p.prm_min_qty, p.prm_branch_scope, p.prm_cust_scope, p.prm_item_scope,
           p.prm_price_level_id, p.prm_max_benefit_per_bill, p.prm_coupon_batch_id,
           p.prm_start_date::text AS prm_start_date, p.prm_end_date::text AS prm_end_date,
           to_char(p.prm_valid_from_time, 'HH24:MI:SS') AS prm_valid_from_time,
           to_char(p.prm_valid_to_time, 'HH24:MI:SS') AS prm_valid_to_time,
           p.prm_valid_weekdays, p.prm_is_active
      FROM sales.promotion_scheme p
     WHERE p.prm_comp_id = ${companyId}::uuid
       AND p.prm_is_deleted = false
       AND p.prm_is_active = true
       AND p.prm_status = 'APPROVED'
       AND p.prm_auto_apply = true
       AND p.prm_coupon_batch_id IS NULL
       AND (p.prm_start_date IS NULL OR p.prm_start_date <= ${asOn}::date)
       AND (p.prm_end_date IS NULL OR p.prm_end_date >= ${asOn}::date)
     ORDER BY p.prm_name, p.prm_id`;
}
function schemeItemsSql(ids) {
    return client_1.Prisma.sql `
    SELECT r.pri_id, r.pri_prm_id, r.pri_kind, r.pri_scope_id, r.pri_unit_id, r.pri_is_exclude,
           r.pri_disc_perc, r.pri_disc_qty, r.pri_disc_amt, r.pri_min_qty, r.pri_match_priority,
           COALESCE(it.item_name_en, g.itg_name, ca.category_name, br.brand_name, se.sec_name) AS scope_name,
           um.unit_name
      FROM sales.promotion_scheme_item r
      LEFT JOIN inventory.item_master it ON r.pri_kind = 'ITEM' AND it.item_id = r.pri_scope_id
      LEFT JOIN inventory.item_group_master g ON r.pri_kind = 'ITEM_GROUP' AND g.itg_id = r.pri_scope_id
      LEFT JOIN inventory.item_category_master ca ON r.pri_kind = 'ITEM_CATEGORY' AND ca.category_id = r.pri_scope_id
      LEFT JOIN inventory.item_brand_master br ON r.pri_kind = 'ITEM_BRAND' AND br.brand_id = r.pri_scope_id
      LEFT JOIN inventory.item_section_master se ON r.pri_kind = 'ITEM_SECTION' AND se.sec_id = r.pri_scope_id
      LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = r.pri_unit_id
      LEFT JOIN inventory.item_unit_master um ON um.unit_id = u.iuc_unit_id
     WHERE r.pri_prm_id = ANY(${ids}::uuid[])
       AND r.pri_is_active = true
       AND r.pri_is_deleted = false
     ORDER BY r.pri_prm_id, r.pri_slno, r.pri_id`;
}
function schemePartiesSql(ids) {
    return client_1.Prisma.sql `
    SELECT r.prp_id, r.prp_prm_id, r.prp_kind, r.prp_scope_id, r.prp_is_exclude, r.prp_match_priority,
           COALESCE(cu.cus_name, cg.cgr_name, a.arm_name, ci.ctm_name) AS scope_name
      FROM sales.promotion_scheme_party r
      LEFT JOIN sales.customers cu ON r.prp_kind = 'CUSTOMER' AND cu.cus_id = r.prp_scope_id
      LEFT JOIN sales.cust_groups cg ON r.prp_kind = 'CUSTOMER_GROUP' AND cg.cgr_id = r.prp_scope_id
      LEFT JOIN sales.area_master a ON r.prp_kind = 'AREA' AND a.arm_id = r.prp_scope_id
      LEFT JOIN sales.city_master ci ON r.prp_kind = 'CITY' AND ci.ctm_id = r.prp_scope_id
     WHERE r.prp_prm_id = ANY(${ids}::uuid[])
       AND r.prp_is_active = true
       AND r.prp_is_deleted = false
     ORDER BY r.prp_prm_id, r.prp_slno, r.prp_id`;
}
function schemeBranchesSql(ids) {
    return client_1.Prisma.sql `
    SELECT r.prb_id, r.prb_prm_id, r.prb_branch_id, r.prb_is_exclude, b.br_name
      FROM sales.promotion_scheme_branch r
      LEFT JOIN public.branch_master b ON b.br_id = r.prb_branch_id
     WHERE r.prb_prm_id = ANY(${ids}::uuid[])
       AND r.prb_is_active = true
       AND r.prb_is_deleted = false
     ORDER BY r.prb_prm_id, r.prb_slno, r.prb_id`;
}
function schemeSlabsSql(ids) {
    return client_1.Prisma.sql `
    SELECT s.prs_id, s.prs_prm_id, s.prs_benefit, s.prs_exceeds, s.prs_upto, s.prs_each,
           s.prs_is_repeat, s.prs_max_repeats, s.prs_free_item_id, s.prs_free_qty,
           s.prs_disc_perc, s.prs_disc_qty, s.prs_disc_amt, s.prs_fixed_price, s.prs_max_benefit_amt,
           fi.item_name_en AS free_item_name, fm.unit_name AS free_unit_name
      FROM sales.promotion_scheme_slab s
      LEFT JOIN inventory.item_master fi ON fi.item_id = s.prs_free_item_id
      LEFT JOIN inventory.item_unit_conversion fu ON fu.iuc_id = s.prs_free_unit_id
      LEFT JOIN inventory.item_unit_master fm ON fm.unit_id = fu.iuc_unit_id
     WHERE s.prs_prm_id = ANY(${ids}::uuid[])
       AND s.prs_is_active = true
       AND s.prs_is_deleted = false
     ORDER BY s.prs_prm_id, s.prs_slno, s.prs_id`;
}
function momentSql() {
    return client_1.Prisma.sql `
    SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date::text AS d,
           to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS') AS at`;
}
function fiscalYearSql(companyId, on) {
    return client_1.Prisma.sql `
    SELECT btrim(fy_year_name) AS name
      FROM public.fiscal_years
     WHERE comp_id = ${companyId}::uuid AND is_deleted = false
       AND ${on}::date BETWEEN fy_begin_date AND fy_end_date
     ORDER BY fy_begin_date DESC
     LIMIT 1`;
}
//# sourceMappingURL=price-list.sql.js.map