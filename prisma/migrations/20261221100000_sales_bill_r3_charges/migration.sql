-- ═══════════════════════════════════════════════════════════════════════════
--  Sales Bill rework R3 (menu 12, Qt): charges, the DB part.
--  Folder: prisma/migrations/20261221100000_sales_bill_r3_charges/migration.sql
--  (share copy: Shared/Prathap/sales/sql/sales-bill-r3-charges-migration.sql).
--  Addendum Shared/Prathap/sales/sales-bill-rework-2026-12-18/
--  addendum-2-r3-charges-2026-12-18.md rev 2 §4 (D1-D10; owner's answers 19-12:
--  Q2 b no minimum freight, Q4 b a saved bill keeps its rates, Q5 b an order's
--  charges are carried as typed); picture sales_bill_rework_r3_charge_tables_rev2.png.
--  Sorts after 20261219200000_sticker_labels_decimal_units and after R2's
--  20261218200000_sales_bill_r2_lines.
--
--  1 · grid 74 "MAIN LIST - FREIGHT CHARGES" (menu 130), rebuilt in place (D3):
--      one row per km band with its Rs a kg (fr_rate_per_kg, shown as text with
--      2-4 places); the old per-bag rows (no rate) are not listed (risk R-10);
--      "All companies" / "All branches" when a band has none; token icompany_id
--      is optional ('' or unsent = every company, so today's list, which does
--      not send it yet, still shows the company rows). Columns: # (hidden),
--      Company, Branch, From km, To km, Rs a kg (new, pinned id), Active; the
--      From Weight / To Weight / Freight columns go.
--  2 · grid 76 "MAIN LIST - LOADING CHARGES" (menu 177), the same shape: From kg,
--      To kg, Loading Rs a bag, Unloading Rs a bag, Active; optional tokens
--      icompany_id and iilc_branch_id. Same 8 column ids.
--  3 · grid 82 "POPUP - CHARGE MASTER" (the Add charge picker of every charge
--      grid), rebuilt in place (D4): Charge, Add / Less, How, Taxed, Default
--      shown; chg_id and chg_role hidden; display order, then name; optional
--      token iskip_roles (comma list; the Sales Bill sends
--      FREIGHT,LOADING,UNLOADING; unsent or '' = nothing left out).
--  4 · dropdown 95 "EMPLOYEES BY BILL ROLE" (D5, staff pickers): this company's
--      active, not Resigned employees of the branch (or of no branch) whose
--      designation code or name is irole; everyone while nobody holds that
--      role, or when irole is ''. Tokens substituted as text literals
--      (substituteGridPrm), compared as text, never cast.
--  5 · dropdown 56 "VEHICLES" (D6): hidden columns 5 veh_driver_id, 6
--      driver_name (the driver while an active, not deleted, not Resigned
--      employee) and 7 veh_transporter_id; the visible columns do not change.
--  6 · ui_table 108 "SALE BILL - CHARGES" (D7): 35 rows 0-34 = ChargeCols
--      (ColumnCount 35, as layout 75), names as layout 69 but 13 "GST amt" and
--      27 "GST" (the before / after column), 33 On the bill / 34 Back before
--      (as 75). Shown: Charge 18 · Basis 36 · Rate 10 · Amount 14 · GST 17 =
--      95.00 (room for the "#" row gutter, as 69); focus Charge, Rate, Amount;
--      everything else hidden. Pinned ids 3050-3084.
--  7 · layout 22 "SALE BILL - LINES" (D8): 106 UnloadPerQty (7.63) and 107
--      UnloadAmt (8.18), hidden, positions 106 / 107, pinned ids 3085 / 3086;
--      only where layout 22 already has rows (else Ui_Table_Columns.sql brings
--      the whole layout).
--  8 · hide tree, menu 12 Desktop (D9): section "transport" gets sbVehicleId
--      Vehicle 1, sbTransporterId Transporter 2, sbLrNo "LR no · date" 3,
--      sbDistanceKm "Distance km" 4, sbShipAddrId "Ship-to address" 5 (visible;
--      ids from the sequence, matched by name); col.chargeLine is renamed
--      "Freight · Loading · Unloading per line" while it holds R1's label.
--  9 · fixed.error_message: 20 rows (D10); fixed.error_message_catalogue
--      -> 2026-12-21.1 (Error_Messages.json carries the same rows and version).
-- 10 · last, so their locks are held only to the commit, under lock_timeout 10s:
--      D1 sales.sale_freight_charges.fr_rate_per_kg numeric(12,4) NULL with
--         ck_fr_rate_per_kg CHECK (NULL or >= 0). A master, not partitioned
--         (17 rows on dev, 3 live); the CHECK scans it once.
--      D2 sales.sale_bill.sb_freight_km integer NULL, sb_freight_rate_per_kg
--         numeric(12,4) NULL, sb_charges_stamped boolean NOT NULL DEFAULT false;
--         sales.sale_bill_item.sbi_kg_per_unit numeric(18,6) NULL. Both tables
--         are PARTITION BY LIST (*_acc_year): the ADD on the parent reaches every
--         year partition, and public.ensure_acc_year_partitions (CREATE TABLE ...
--         PARTITION OF) gives a new year the columns, so the helper is not
--         changed. A NULL column with no default and a boolean with a constant
--         default are catalog-only (no row is rewritten; every existing bill
--         reads sb_charges_stamped = false = "from before R3", A2-28). No CHECK
--         on the bill tables (it would scan every partition under lock); the
--         server writes them from masters that have their own >= 0 CHECK.
--
--  Config steps 1-3 and 5 move a row only while it holds the text shipped
--  before (white space folded, as 20261215233500); already the new text = no
--  change; any other text (edited on a site) = left as is, with a NOTICE; row
--  absent (a new database: UI config is seeded after the migrations) = skipped,
--  and the seed files bring the new rows. Steps 4 and 6 insert new rows (ON
--  CONFLICT DO NOTHING, a column only under a row of the expected name with no
--  column of that number). Grid / dropdown SQL holds no comment marker, no ';',
--  no write word, no positional parameter (the runner refuses them).
--
--  Guard (step 0) refuses, naming what it found: ui_table 108 / 22, grids 74 /
--  76 / 82 or dropdowns 56 / 95 under another name; a pinned id (ui_table
--  column 3050-3086, grid / dropdown column uuid 01a1b2c0-...) used by another
--  row; a live layout-108 row not ours, or a live layout-22 row 106 / 107 not
--  ours; one of the 5 new columns already there with another type;
--  ck_fr_rate_per_kg with another rule; a transport field name already in
--  another section of menu 12 Desktop.
--
--  No new table: no Db_Table_Master row. No function or trigger. Prisma:
--  prisma/sales/saleFreightCharges.prisma (frRatePerKg), saleBill.prisma
--  (sbFreightKm, sbFreightRatePerKg, sbChargesStamped), saleBillItem.prisma
--  (sbiKgPerUnit). Seed files carrying the same rows (changed only after this
--  migration is applied: PM2 :3000 runs every working-tree seed at boot):
--  Grid_Details.sql, Grid_Columns.sql, Dropdown_Details.sql,
--  Dropdown_Columns.sql, Ui_Tables.sql, Ui_Table_Columns.sql,
--  Sale_Bill_Widget_Config_Menu12_Desktop.sql, seed.manifest.json,
--  Error_Messages.json (2026-12-21.1). Re-running the file changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard ──────────────────────────────────────────────────────────────
DO $chk$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('ui_table %s is named "%s", expected "%s"', t.ui_tbl_id, t.ui_tbl_name, v.name) AS x
          FROM fixed.ui_tables t
          JOIN (VALUES (22::bigint, 'SALE BILL - LINES'::text),
                       (108, 'SALE BILL - CHARGES')) AS v(id, name) ON v.id = t.ui_tbl_id
         WHERE t.ui_tbl_name IS DISTINCT FROM v.name
        UNION ALL
        SELECT format('grid %s is "%s", expected "%s"', g.grid_id, g.grid_name, v.name)
          FROM fixed.grid_details g
          JOIN (VALUES (74::bigint, 'MAIN LIST - FREIGHT CHARGES'::text),
                       (76, 'MAIN LIST - LOADING CHARGES'),
                       (82, 'POPUP - CHARGE MASTER')) AS v(id, name) ON v.id = g.grid_id
         WHERE g.grid_name IS DISTINCT FROM v.name
        UNION ALL
        SELECT format('dropdown %s is "%s", expected "%s"', d.dropdown_id, d.dropdown_name, v.name)
          FROM fixed.dropdown_details d
          JOIN (VALUES (56, 'VEHICLES'::text),
                       (95, 'EMPLOYEES BY BILL ROLE')) AS v(id, name) ON v.id = d.dropdown_id
         WHERE d.dropdown_name IS DISTINCT FROM v.name
        UNION ALL
        SELECT format('ui_table column id %s is table %s column %s, expected table %s column %s',
                      c.ui_tbl_clm_id, c.ui_tbl_clm_table_id, c.ui_tbl_clm_no, e.tbl, e.no)
          FROM fixed.ui_table_columns c
          JOIN (SELECT 3050 + n AS id, 108 AS tbl, n AS no FROM generate_series(0, 34) AS n
                UNION ALL VALUES (3085, 22, 106), (3086, 22, 107)) AS e ON e.id = c.ui_tbl_clm_id
         WHERE c.ui_tbl_clm_table_id IS DISTINCT FROM e.tbl
            OR c.ui_tbl_clm_no IS DISTINCT FROM e.no
        UNION ALL
        SELECT format('ui_table %s has a live row %s (column %s, "%s") that this migration did not make',
                      c.ui_tbl_clm_table_id, c.ui_tbl_clm_id, c.ui_tbl_clm_no, c.ui_tbl_clm_name)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_is_deleted = false
           AND ((c.ui_tbl_clm_table_id = 108 AND c.ui_tbl_clm_id NOT BETWEEN 3050 AND 3084)
             OR (c.ui_tbl_clm_table_id = 22 AND c.ui_tbl_clm_no IN (106, 107) AND c.ui_tbl_clm_id NOT IN (3085, 3086)))
        UNION ALL
        SELECT format('grid column id %s is grid %s column %s, expected grid %s column %s',
                      c.grid_column_id, c.grid_id, c.grid_column_number,
                      substr(c.grid_column_id::text, 32, 3)::integer, right(c.grid_column_id::text, 2)::integer)
          FROM fixed.grid_columns c
         WHERE c.grid_column_id::text ~ '^01a1b2c0-0(74|82)0-7000-8000-0000000(074|082)[0-9]{2}$'
           AND (c.grid_id <> substr(c.grid_column_id::text, 32, 3)::integer
                OR c.grid_column_number <> right(c.grid_column_id::text, 2)::integer)
        UNION ALL
        SELECT format('dropdown column id %s is dropdown %s column %s, expected dropdown %s column %s',
                      c.dropdown_columns_id, c.dropdown_columns_dropdown_id, c.dropdown_columns_no,
                      substr(c.dropdown_columns_id::text, 34, 2)::integer, right(c.dropdown_columns_id::text, 1)::integer)
          FROM fixed.dropdown_columns c
         WHERE c.dropdown_columns_id::text ~ '^01a1b2c0-(95|56)00-7000-8000-000000000(95|56)[0-9]$'
           AND (c.dropdown_columns_dropdown_id <> substr(c.dropdown_columns_id::text, 34, 2)::integer
                OR c.dropdown_columns_no <> right(c.dropdown_columns_id::text, 1)::integer)
        UNION ALL
        SELECT format('column %s.%s already exists as %s, expected %s',
                      v.tbl, a.attname, format_type(a.atttypid, a.atttypmod), v.typ)
          FROM (VALUES ('sales.sale_freight_charges', 'fr_rate_per_kg', 'numeric(12,4)'),
                       ('sales.sale_bill', 'sb_freight_km', 'integer'),
                       ('sales.sale_bill', 'sb_freight_rate_per_kg', 'numeric(12,4)'),
                       ('sales.sale_bill', 'sb_charges_stamped', 'boolean'),
                       ('sales.sale_bill_item', 'sbi_kg_per_unit', 'numeric(18,6)')) AS v(tbl, col, typ)
          JOIN pg_attribute a ON a.attrelid = to_regclass(v.tbl) AND a.attname = v.col
                             AND a.attnum > 0 AND NOT a.attisdropped
         WHERE format_type(a.atttypid, a.atttypmod) <> v.typ
        UNION ALL
        SELECT format('constraint ck_fr_rate_per_kg already exists with another rule: %s', pg_get_constraintdef(k.oid))
          FROM pg_constraint k
         WHERE k.conrelid = 'sales.sale_freight_charges'::regclass
           AND k.conname = 'ck_fr_rate_per_kg'
           AND regexp_replace(pg_get_constraintdef(k.oid), '\s+', '', 'g')
               <> 'CHECK(((fr_rate_per_kgISNULL)OR(fr_rate_per_kg>=(0)::numeric)))'
        UNION ALL
        SELECT format('field %s "%s" already sits in menu 12 Desktop section "%s", expected "transport"',
                      f.field_id, f.field_name, s.section_name)
          FROM fixed.form_field f
          JOIN fixed.form_section s ON s.section_id = f.field_section_id
         WHERE s.section_menu_id = 12
           AND s.section_platform = 'Desktop'
           AND lower(btrim(f.field_name)) IN ('sbvehicleid', 'sbtransporterid', 'sblrno', 'sbdistancekm', 'sbshipaddrid')
           AND lower(btrim(s.section_name)) <> 'transport'
    ) clash;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Sales Bill R3: % . Nothing was changed.', v_clash;
    END IF;
END
$chk$;


-- ── 1 · grid 74 MAIN LIST - FREIGHT CHARGES (menu 130) ────────────────────
DO $g74$
DECLARE
    v_old text := $old74$SELECT
    FM.fr_id,
    BM.br_name,
    CM.comp_name,
    FM.fr_from_km,
    FM.fr_to_km,
    FM.fr_from_weight,
    FM.fr_to_weight,
    FM.fr_freight_chrg,
    FM.fr_is_active
FROM sales.sale_freight_charges FM
     LEFT JOIN public.branch_master BM ON BM.br_id = FM.fr_branch_id
     LEFT JOIN public.companys CM ON CM.comp_id = FM.fr_company_id
WHERE FM.fr_is_deleted = ifr_is_deleted
  AND (NULLIF('ifr_branch_id', '') IS NULL OR FM.fr_branch_id::text = 'ifr_branch_id')
ORDER BY FM.fr_company_id, FM.fr_branch_id, FM.fr_from_km, FM.fr_from_weight$old74$;
    v_new text := $mig74$SELECT FM.fr_id,
       COALESCE(CM.comp_name, 'All companies') AS comp_name,
       COALESCE(BM.br_name, 'All branches') AS br_name,
       FM.fr_from_km,
       FM.fr_to_km,
       to_char(FM.fr_rate_per_kg, 'FM99999990.0099') AS fr_rate_per_kg,
       FM.fr_is_active
  FROM sales.sale_freight_charges FM
  LEFT JOIN public.branch_master BM ON BM.br_id = FM.fr_branch_id
  LEFT JOIN public.companys CM ON CM.comp_id = FM.fr_company_id
 WHERE FM.fr_is_deleted = ifr_is_deleted
   AND FM.fr_rate_per_kg IS NOT NULL
   AND ('icompany_id' IN ('', 'icompany' || '_id') OR FM.fr_company_id IS NULL OR FM.fr_company_id::text = 'icompany_id')
   AND (NULLIF('ifr_branch_id', '') IS NULL OR FM.fr_branch_id::text = 'ifr_branch_id')
 ORDER BY FM.fr_company_id NULLS LAST, FM.fr_branch_id NULLS FIRST, FM.fr_from_km$mig74$;
    v_cur text;
BEGIN
    SELECT g.grid_sql INTO v_cur FROM fixed.grid_details g WHERE g.grid_id = 74;
    IF NOT FOUND THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) = btrim(regexp_replace(v_new, '\s+', ' ', 'g')) THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) <> btrim(regexp_replace(v_old, '\s+', ' ', 'g')) THEN
        RAISE NOTICE '20261221100000: grid 74 SQL is not the text shipped before (edited on this site?). Left as is, with its columns: the Freight Charges list keeps its old look here.';
        RETURN;
    END IF;

    UPDATE fixed.grid_details
       SET grid_sql         = v_new,
           grid_description = 'Freight Charges list (menu 130), Sales Bill rework R3: one row per km band with its Rs a kg (fr_rate_per_kg as text, 2-4 places); the old per-bag rows (no rate, from before R3) are not listed. Company / Branch read All companies / All branches when the band has none. Tokens: ifr_is_deleted (true / false, always sent), ifr_branch_id ('''' = every branch), icompany_id (the session company: its bands and the ones for all companies; '''' or unsent = every company). Compared as text.',
           grid_modified_by = 'migration 20261221100000',
           grid_modified_on = now()
     WHERE grid_id = 74;

    DELETE FROM fixed.grid_columns
     WHERE grid_id = 74
       AND grid_column_sql_field_name IN ('fr_from_weight', 'fr_to_weight', 'fr_freight_chrg');

    UPDATE fixed.grid_columns c
       SET grid_column_number      = v.no,
           grid_column_position    = v.no,
           grid_column_name        = v.name,
           grid_column_width       = v.width,
           grid_column_alignment   = v.align,
           grid_column_visibility  = v.visible,
           grid_column_modified_by = 'migration 20261221100000',
           grid_column_modified_on = now()
      FROM (VALUES ('fr_id'::text,      1::integer, '#'::text, 10.00::numeric, 'Left'::text, false::boolean),
                   ('comp_name',        2, 'Company',  25.00, 'Left',   true),
                   ('br_name',          3, 'Branch',   24.00, 'Left',   true),
                   ('fr_from_km',       4, 'From km',  12.00, 'Center', true),
                   ('fr_to_km',         5, 'To km',    12.00, 'Center', true),
                   ('fr_is_active',     7, 'Active',   10.00, 'Center', true)
           ) AS v(fld, no, name, width, align, visible)
     WHERE c.grid_id = 74
       AND c.grid_column_sql_field_name = v.fld;

    INSERT INTO fixed.grid_columns
           (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
            grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
            grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
            grid_column_is_deleted, grid_column_created_by)
    SELECT '01a1b2c0-0740-7000-8000-000000007406'::uuid, 74, 6, '₹ a kg', 'fr_rate_per_kg',
           'Text', 14.00, 6, 'Right', true, false, false, false, false, 'migration 20261221100000'
     WHERE NOT EXISTS (SELECT 1 FROM fixed.grid_columns c
                        WHERE c.grid_id = 74 AND c.grid_column_number = 6 AND c.grid_column_is_deleted = false)
    ON CONFLICT (grid_column_id) DO NOTHING;
END
$g74$;


-- ── 2 · grid 76 MAIN LIST - LOADING CHARGES (menu 177) ────────────────────
DO $g76$
DECLARE
    v_old text := $old76$SELECT
    LC.ilc_id,
    CM.comp_name,
    BM.br_name,
    LC.ilc_from_weight,
    LC.ilc_to_weight,
    LC.ilc_load_chrg,
    LC.ilc_unload_chrg,
    LC.ilc_is_active
FROM sales.sale_loading_charges LC
     LEFT JOIN public.companys CM ON CM.comp_id = LC.ilc_comp_id
     LEFT JOIN public.branch_master BM ON BM.br_id = LC.ilc_branch_id
WHERE LC.ilc_is_deleted = iilc_is_deleted
ORDER BY LC.ilc_comp_id, LC.ilc_branch_id, LC.ilc_from_weight$old76$;
    v_new text := $mig76$SELECT LC.ilc_id,
       COALESCE(CM.comp_name, 'All companies') AS comp_name,
       COALESCE(BM.br_name, 'All branches') AS br_name,
       trim_scale(LC.ilc_from_weight)::text AS ilc_from_weight,
       trim_scale(LC.ilc_to_weight)::text AS ilc_to_weight,
       to_char(LC.ilc_load_chrg, 'FM999999990.0099') AS ilc_load_chrg,
       to_char(LC.ilc_unload_chrg, 'FM999999990.0099') AS ilc_unload_chrg,
       LC.ilc_is_active
  FROM sales.sale_loading_charges LC
  LEFT JOIN public.companys CM ON CM.comp_id = LC.ilc_comp_id
  LEFT JOIN public.branch_master BM ON BM.br_id = LC.ilc_branch_id
 WHERE LC.ilc_is_deleted = iilc_is_deleted
   AND ('icompany_id' IN ('', 'icompany' || '_id') OR LC.ilc_comp_id IS NULL OR LC.ilc_comp_id::text = 'icompany_id')
   AND ('iilc_branch_id' IN ('', 'iilc_branch' || '_id') OR LC.ilc_branch_id::text = 'iilc_branch_id')
 ORDER BY LC.ilc_comp_id NULLS LAST, LC.ilc_branch_id NULLS FIRST, LC.ilc_from_weight$mig76$;
    v_cur text;
BEGIN
    SELECT g.grid_sql INTO v_cur FROM fixed.grid_details g WHERE g.grid_id = 76;
    IF NOT FOUND THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) = btrim(regexp_replace(v_new, '\s+', ' ', 'g')) THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) <> btrim(regexp_replace(v_old, '\s+', ' ', 'g')) THEN
        RAISE NOTICE '20261221100000: grid 76 SQL is not the text shipped before (edited on this site?). Left as is, with its columns: the Loading Charges list keeps its old look here.';
        RETURN;
    END IF;

    UPDATE fixed.grid_details
       SET grid_sql         = v_new,
           grid_description = 'Loading Charges list (menu 177), Sales Bill rework R3: one row per kg range with its loading and unloading Rs a bag (as text, 2-4 places). Company / Branch read All companies / All branches when the row has none. Tokens: iilc_is_deleted (true / false, always sent), icompany_id (the session company: its rows and the ones for all companies) and iilc_branch_id ('''' or unsent = all). Compared as text.',
           grid_modified_by = 'migration 20261221100000',
           grid_modified_on = now()
     WHERE grid_id = 76;

    UPDATE fixed.grid_columns c
       SET grid_column_number      = v.no,
           grid_column_position    = v.no,
           grid_column_name        = v.name,
           grid_column_width       = v.width,
           grid_column_alignment   = v.align,
           grid_column_visibility  = v.visible,
           grid_column_modified_by = 'migration 20261221100000',
           grid_column_modified_on = now()
      FROM (VALUES ('ilc_id'::text,     1::integer, '#'::text,            10.00::numeric, 'Left'::text, false::boolean),
                   ('comp_name',        2, 'Company',             22.00, 'Left',   true),
                   ('br_name',          3, 'Branch',              21.00, 'Left',   true),
                   ('ilc_from_weight',  4, 'From kg',             10.00, 'Right',  true),
                   ('ilc_to_weight',    5, 'To kg',               10.00, 'Right',  true),
                   ('ilc_load_chrg',    6, 'Loading ₹ a bag',     12.00, 'Right',  true),
                   ('ilc_unload_chrg',  7, 'Unloading ₹ a bag',   13.00, 'Right',  true),
                   ('ilc_is_active',    8, 'Active',               9.00, 'Center', true)
           ) AS v(fld, no, name, width, align, visible)
     WHERE c.grid_id = 76
       AND c.grid_column_sql_field_name = v.fld;
END
$g76$;


-- ── 3 · grid 82 POPUP - CHARGE MASTER (Add charge picker, every charge grid) ──
DO $g82$
DECLARE
    v_old text := $old82$SELECT
    chg_id,
    chg_name
FROM public.charge_master
WHERE chg_is_active = true
    AND chg_is_deleted = false
    AND chg_module IN ('B', 'imodule_name')
ORDER BY chg_name$old82$;
    v_new text := $mig82$SELECT c.chg_id,
       c.chg_name,
       CASE WHEN c.chg_type = 'DEDUCT' THEN 'Less' ELSE 'Add' END AS chg_add_less,
       CASE upper(COALESCE(c.chg_method, ''))
            WHEN 'FIXED' THEN 'Fixed amount'
            WHEN 'PERCENT' THEN '% of goods'
            WHEN 'QTY' THEN 'Per qty'
            WHEN 'NET_QTY' THEN 'Per net qty'
            WHEN 'KG' THEN 'Per kg'
            WHEN 'QTL' THEN 'Per quintal'
            WHEN 'TON' THEN 'Per ton'
            ELSE '' END AS chg_how,
       CASE WHEN c.chg_before_tax THEN 'With goods (before tax)'
            WHEN c.chg_tax_apl AND t.tax_id IS NOT NULL THEN 'Own GST ' || trim_scale(t.tax_rate_perc)::text || ' %'
            WHEN c.chg_tax_apl THEN 'Own GST'
            ELSE 'No GST' END AS chg_taxed,
       to_char(c.chg_default_rate, 'FM9999999990.0099') AS chg_default_rate,
       COALESCE(c.chg_role, '') AS chg_role
  FROM public.charge_master c
  LEFT JOIN inventory.tax_rate_master t ON t.tax_id = c.chg_tax_id
 WHERE c.chg_is_active = true
   AND c.chg_is_deleted = false
   AND c.chg_module IN ('B', 'imodule_name')
   AND (NULLIF('iskip_roles'::text, '') IS NULL
        OR COALESCE(c.chg_role, '') <> ALL (string_to_array('iskip_roles'::text, ',')))
 ORDER BY c.chg_disp_order, c.chg_name$mig82$;
    v_cur text;
BEGIN
    SELECT g.grid_sql INTO v_cur FROM fixed.grid_details g WHERE g.grid_id = 82;
    IF NOT FOUND THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) = btrim(regexp_replace(v_new, '\s+', ' ', 'g')) THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) <> btrim(regexp_replace(v_old, '\s+', ' ', 'g')) THEN
        RAISE NOTICE '20261221100000: grid 82 SQL is not the text shipped before (edited on this site?). Left as is, with its columns: the Add charge picker keeps its old look, and the Sales Bill''s iskip_roles has no effect here.';
        RETURN;
    END IF;

    UPDATE fixed.grid_details
       SET grid_sql         = v_new,
           grid_description = 'Add charge picker of the charge grids (ChargeGridController: Sales Bill, Sales Order, Quotation and the other charge screens), Sales Bill rework R3: the active charges of the module and of both (B), in display order then name, with Add / Less, How (the method), Taxed (with the goods, its own GST %, or none) and the default rate; chg_id and chg_role hidden. Tokens: imodule_name (S / P), iskip_roles (a comma list of roles to leave out; the Sales Bill sends FREIGHT,LOADING,UNLOADING; '''' or unsent = none). Compared as text.',
           grid_modified_by = 'migration 20261221100000',
           grid_modified_on = now()
     WHERE grid_id = 82;

    UPDATE fixed.grid_columns c
       SET grid_column_name        = v.name,
           grid_column_width       = v.width,
           grid_column_modified_by = 'migration 20261221100000',
           grid_column_modified_on = now()
      FROM (VALUES ('chg_id'::text, '#'::text, 10.00::numeric),
                   ('chg_name', 'Charge', 34.00)) AS v(fld, name, width)
     WHERE c.grid_id = 82
       AND c.grid_column_sql_field_name = v.fld;

    INSERT INTO fixed.grid_columns
           (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
            grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
            grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
            grid_column_is_deleted, grid_column_created_by)
    SELECT v.id, 82, v.no, v.name, v.fld, 'Text', v.width, v.no, v.align, v.visible,
           false, false, false, false, 'migration 20261221100000'
      FROM (VALUES
        ('01a1b2c0-0820-7000-8000-000000008203'::uuid, 3::integer, 'Add / Less'::text, 'chg_add_less'::text,     10.00::numeric, 'Center'::text, true::boolean),
        ('01a1b2c0-0820-7000-8000-000000008204',       4,          'How',              'chg_how',                18.00,          'Left',         true),
        ('01a1b2c0-0820-7000-8000-000000008205',       5,          'Taxed',            'chg_taxed',              26.00,          'Left',         true),
        ('01a1b2c0-0820-7000-8000-000000008206',       6,          'Default',          'chg_default_rate',       12.00,          'Right',        true),
        ('01a1b2c0-0820-7000-8000-000000008207',       7,          'Role',             'chg_role',                0.00,          'Left',         false)
           ) AS v(id, no, name, fld, width, align, visible)
     WHERE NOT EXISTS (SELECT 1 FROM fixed.grid_columns c
                        WHERE c.grid_id = 82 AND c.grid_column_number = v.no AND c.grid_column_is_deleted = false)
    ON CONFLICT (grid_column_id) DO NOTHING;
END
$g82$;


-- ── 4 · dropdown 95 EMPLOYEES BY BILL ROLE (the bill's staff pickers) ──────
INSERT INTO fixed.dropdown_details
       (dropdown_id, dropdown_name, dropdown_description, dropdown_sort_column, dropdown_sort_order,
        dropdown_max_visible_items, dropdown_show_header, dropdown_width, dropdown_device_type,
        dropdown_completion, dropdown_created_by, dropdown_sql, dropdown_sql_regional)
VALUES
(95, 'EMPLOYEES BY BILL ROLE',
 'Sales Bill (menu 12) staff pickers, R3 (SBR-58): Salesman, Driver, Supervisor (single) and Loadman, Packed by (several). This company''s active, not Resigned employees of the branch or of no branch, whose designation code or name is irole (SALESMAN, LOADMAN, DRIVER, PACKER, SUPERVISOR); everyone while nobody holds that role, or when irole is ''''. Params icompany_id (required), ibranch_id ('''' or unsent = every branch), irole; compared as text, never cast.',
 'emp_name', 'asc', 10, true, 0, 'Desktop', 'emp_name', 'migration 20261221100000',
$mig95$SELECT e.emp_id,
       e.emp_name,
       e.emp_code,
       COALESCE(d.ed_name, '') AS emp_designation,
       e.emp_mobile1
  FROM public.employee_master e
  LEFT JOIN public.employee_designations d ON d.ed_id = e.emp_designation_id AND d.ed_is_deleted = false
 WHERE e.emp_is_active = true
   AND e.emp_is_deleted = false
   AND upper(btrim(COALESCE(e.emp_status, ''))) <> 'RESIGNED'
   AND e.emp_company_id::text = 'icompany_id'
   AND ('ibranch_id' IN ('', 'ibranch' || '_id') OR e.emp_branch_id IS NULL OR e.emp_branch_id::text = 'ibranch_id')
   AND (NULLIF('irole'::text, '') IS NULL
        OR upper(d.ed_code) = upper('irole'::text)
        OR upper(d.ed_name) = upper('irole'::text)
        OR NOT EXISTS (SELECT 1
                         FROM public.employee_master e2
                         JOIN public.employee_designations d2 ON d2.ed_id = e2.emp_designation_id AND d2.ed_is_deleted = false
                        WHERE e2.emp_is_active = true
                          AND e2.emp_is_deleted = false
                          AND upper(btrim(COALESCE(e2.emp_status, ''))) <> 'RESIGNED'
                          AND e2.emp_company_id::text = 'icompany_id'
                          AND ('ibranch_id' IN ('', 'ibranch' || '_id') OR e2.emp_branch_id IS NULL OR e2.emp_branch_id::text = 'ibranch_id')
                          AND (upper(d2.ed_code) = upper('irole'::text) OR upper(d2.ed_name) = upper('irole'::text))))
 ORDER BY e.emp_name$mig95$, NULL)
ON CONFLICT (dropdown_id) DO NOTHING;

INSERT INTO fixed.dropdown_columns
       (dropdown_columns_id, dropdown_columns_dropdown_id, dropdown_columns_no, dropdown_columns_name,
        dropdown_columns_sql_name, dropdown_columns_alias, dropdown_columns_data_type, dropdown_columns_width,
        dropdown_columns_visiblity, dropdown_columns_allignment, dropdown_columns_filter, dropdown_columns_created_by)
SELECT v.id, 95, v.no, v.name, v.fld, NULL, 'Text', v.width, v.visible, 'Left', v.filter, 'migration 20261221100000'
  FROM (VALUES
    ('01a1b2c0-9500-7000-8000-000000000950'::uuid, 0::integer, '#'::text,     'emp_id'::text,     10.00::numeric, false::boolean, false::boolean),
    ('01a1b2c0-9500-7000-8000-000000000951',       1,          'Name',        'emp_name',         40.00,          true,           true),
    ('01a1b2c0-9500-7000-8000-000000000952',       2,          'Code',        'emp_code',         15.00,          true,           true),
    ('01a1b2c0-9500-7000-8000-000000000953',       3,          'Designation', 'emp_designation',  25.00,          true,           false),
    ('01a1b2c0-9500-7000-8000-000000000954',       4,          'Mobile',      'emp_mobile1',      20.00,          true,           true)
       ) AS v(id, no, name, fld, width, visible, filter)
 WHERE EXISTS (SELECT 1 FROM fixed.dropdown_details d
                WHERE d.dropdown_id = 95 AND d.dropdown_name = 'EMPLOYEES BY BILL ROLE')
   AND NOT EXISTS (SELECT 1 FROM fixed.dropdown_columns c
                    WHERE c.dropdown_columns_dropdown_id = 95 AND c.dropdown_columns_no = v.no)
ON CONFLICT (dropdown_columns_id) DO NOTHING;

--    Only ever moves the sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.dropdown_details', 'dropdown_id'), MAX(dropdown_id))
  FROM fixed.dropdown_details
HAVING MAX(dropdown_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.dropdown_details', 'dropdown_id')::regclass), 0);


-- ── 5 · dropdown 56 VEHICLES: the vehicle's driver and transporter, hidden ──
DO $d56$
DECLARE
    v_old text := $old56$SELECT v.veh_id, v.veh_vehicle_no, v.veh_type, t.trn_name, v.veh_capacity_kg
FROM public.vehicle_master v
LEFT JOIN public.transporter_master t ON t.trn_id = v.veh_transporter_id
WHERE v.veh_is_active = true AND v.veh_is_deleted = false
  AND (v.veh_company_id IS NULL OR v.veh_company_id = iveh_company_id::uuid)
ORDER BY v.veh_vehicle_no$old56$;
    v_new text := $mig56$SELECT v.veh_id, v.veh_vehicle_no, v.veh_type, t.trn_name, v.veh_capacity_kg,
       dr.emp_id::text AS veh_driver_id,
       COALESCE(dr.emp_name, '') AS driver_name,
       v.veh_transporter_id::text AS veh_transporter_id
FROM public.vehicle_master v
LEFT JOIN public.transporter_master t ON t.trn_id = v.veh_transporter_id
LEFT JOIN public.employee_master dr ON dr.emp_id = v.veh_driver_id
                                   AND dr.emp_is_active = true
                                   AND dr.emp_is_deleted = false
                                   AND upper(btrim(COALESCE(dr.emp_status, ''))) <> 'RESIGNED'
WHERE v.veh_is_active = true AND v.veh_is_deleted = false
  AND (v.veh_company_id IS NULL OR v.veh_company_id = iveh_company_id::uuid)
ORDER BY v.veh_vehicle_no$mig56$;
    v_cur text;
BEGIN
    SELECT d.dropdown_sql INTO v_cur FROM fixed.dropdown_details d WHERE d.dropdown_id = 56;
    IF NOT FOUND THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) = btrim(regexp_replace(v_old, '\s+', ' ', 'g')) THEN
        UPDATE fixed.dropdown_details
           SET dropdown_sql         = v_new,
               dropdown_description = 'public.vehicle_master for the shared transport band (plan-qt-sales 1.6). Shared rows (NULL company) plus the company''s own. Param iveh_company_id. The pick writes the document''s HEADER vehicle (sbVehicleId / sbVehicleNo). Sales Bill rework R3 (D6): hidden columns veh_driver_id / driver_name (the vehicle''s driver while an active, not deleted, not Resigned employee) and veh_transporter_id, so a picked vehicle fills the Driver and the Transporter.',
               dropdown_modified_by = 'migration 20261221100000',
               dropdown_modified_on = now()
         WHERE dropdown_id = 56;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) <> btrim(regexp_replace(v_new, '\s+', ' ', 'g')) THEN
        RAISE NOTICE '20261221100000: dropdown 56 SQL is not the text shipped before (edited on this site?). Left as is, without the driver / transporter columns: a picked vehicle fills no driver here.';
        RETURN;
    END IF;

    --  The SQL is the new text now: add the 3 hidden columns where 56 is laid out
    --  (column 1 Vehicle No present) and the number is free.
    INSERT INTO fixed.dropdown_columns
           (dropdown_columns_id, dropdown_columns_dropdown_id, dropdown_columns_no, dropdown_columns_name,
            dropdown_columns_sql_name, dropdown_columns_alias, dropdown_columns_data_type, dropdown_columns_width,
            dropdown_columns_visiblity, dropdown_columns_allignment, dropdown_columns_filter, dropdown_columns_created_by)
    SELECT v.id, 56, v.no, v.name, v.fld, NULL, 'text', 0.00, false, NULL, false, 'migration 20261221100000'
      FROM (VALUES
        ('01a1b2c0-5600-7000-8000-000000000565'::uuid, 5::integer, 'Driver id'::text,      'veh_driver_id'::text),
        ('01a1b2c0-5600-7000-8000-000000000566',       6,          'Driver',               'driver_name'),
        ('01a1b2c0-5600-7000-8000-000000000567',       7,          'Transporter id',       'veh_transporter_id')
           ) AS v(id, no, name, fld)
     WHERE EXISTS (SELECT 1 FROM fixed.dropdown_columns c
                    WHERE c.dropdown_columns_dropdown_id = 56 AND c.dropdown_columns_no = 1)
       AND NOT EXISTS (SELECT 1 FROM fixed.dropdown_columns c
                        WHERE c.dropdown_columns_dropdown_id = 56 AND c.dropdown_columns_no = v.no)
    ON CONFLICT (dropdown_columns_id) DO NOTHING;
END
$d56$;


-- ── 6 · ui_table 108 SALE BILL - CHARGES (the bill's charge rows) ─────────
INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted,
        ui_tbl_created_by)
VALUES (108, 'SALE BILL - CHARGES', true, 'Desktop', true, false, 'migration 20261221100000')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
        ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
        ui_tbl_clm_column_necessity, ui_tbl_clm_next_column, ui_tbl_clm_previous_column,
        ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT 3050 + v.no, 108, v.no, v.name, v.width, v.visible, v.focus, v.pos, false, NULL, NULL, true, false,
       'migration 20261221100000'
  FROM (VALUES
    ( 0::bigint, '#'::text,        0.00::numeric, false::boolean, false::boolean,  5::integer),
    ( 1, 'Charge',            18.00, true,  true,   0),
    ( 2, 'Ledger Name',        0.00, false, false,  6),
    ( 3, 'Basis',             36.00, true,  false,  1),
    ( 4, 'Type',               0.00, false, false,  7),
    ( 5, 'Apply On',           0.00, false, false,  8),
    ( 6, 'Unit',               0.00, false, false,  9),
    ( 7, 'QtyVal',             0.00, false, false, 10),
    ( 8, 'Weight',             0.00, false, false, 11),
    ( 9, 'Rate',              10.00, true,  true,   2),
    (10, 'Amount',            14.00, true,  true,   3),
    (11, 'Hsn',                0.00, false, false, 12),
    (12, 'TaxPerc',            0.00, false, false, 13),
    (13, 'GST amt',            0.00, false, false, 14),
    (14, 'SgstPerc',           0.00, false, false, 15),
    (15, 'SgstAmt',            0.00, false, false, 16),
    (16, 'CgstPerc',           0.00, false, false, 17),
    (17, 'CgstAmt',            0.00, false, false, 18),
    (18, 'IgstPerc',           0.00, false, false, 19),
    (19, 'IgstAmt',            0.00, false, false, 20),
    (20, 'CessPerc',           0.00, false, false, 21),
    (21, 'CessAmt',            0.00, false, false, 22),
    (22, 'Net',                0.00, false, false, 23),
    (23, 'Remarks',            0.00, false, false, 24),
    (24, 'Role',               0.00, false, false, 25),
    (25, 'LandingCost',        0.00, false, false, 26),
    (26, 'CostAlloc',          0.00, false, false, 27),
    (27, 'GST',               17.00, true,  false,  4),
    (28, 'SepPost',            0.00, false, false, 28),
    (29, 'ChargeId',           0.00, false, false, 29),
    (30, 'LedgerCode',         0.00, false, false, 30),
    (31, 'TaxCode',            0.00, false, false, 31),
    (32, 'TaxApl',             0.00, false, false, 32),
    (33, 'On the bill',        0.00, false, false, 33),
    (34, 'Back before',        0.00, false, false, 34)
       ) AS v(no, name, width, visible, focus, pos)
 WHERE EXISTS (SELECT 1 FROM fixed.ui_tables t WHERE t.ui_tbl_id = 108 AND t.ui_tbl_name = 'SALE BILL - CHARGES')
   AND NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns c
                    WHERE c.ui_tbl_clm_table_id = 108 AND c.ui_tbl_clm_no = v.no AND c.ui_tbl_clm_is_deleted = false)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;


-- ── 7 · layout 22 SALE BILL - LINES: 106 UnloadPerQty, 107 UnloadAmt ───────
--    Only where layout 22 already has rows: on a new database Ui_Table_Columns.sql
--    lays the whole table out (it skips a table that has any row).
INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
        ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
        ui_tbl_clm_column_necessity, ui_tbl_clm_next_column, ui_tbl_clm_previous_column,
        ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, 22, v.no, v.name, v.width, false, false, v.no, false, NULL, NULL, true, false,
       'migration 20261221100000'
  FROM (VALUES (3085::bigint, 106::bigint, 'UnloadPerQty'::text, 7.63::numeric),
               (3086, 107, 'UnloadAmt', 8.18)) AS v(id, no, name, width)
 WHERE EXISTS (SELECT 1 FROM fixed.ui_tables t WHERE t.ui_tbl_id = 22 AND t.ui_tbl_name = 'SALE BILL - LINES')
   AND EXISTS (SELECT 1 FROM fixed.ui_table_columns c
                WHERE c.ui_tbl_clm_table_id = 22 AND c.ui_tbl_clm_no = 105 AND c.ui_tbl_clm_is_deleted = false)
   AND NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns c
                    WHERE c.ui_tbl_clm_table_id = 22 AND c.ui_tbl_clm_no = v.no AND c.ui_tbl_clm_is_deleted = false)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

--    Only ever moves the sequences forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.ui_tables', 'ui_tbl_id'), MAX(ui_tbl_id))
  FROM fixed.ui_tables
HAVING MAX(ui_tbl_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.ui_tables', 'ui_tbl_id')::regclass), 0);

SELECT setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'), MAX(ui_tbl_clm_id))
  FROM fixed.ui_table_columns
HAVING MAX(ui_tbl_clm_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id')::regclass), 0);


-- ── 8 · hide tree, menu 12 Desktop: the transport fields, the line label ───
--    Only ever moves the sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.form_field', 'field_id'), MAX(field_id))
  FROM fixed.form_field
HAVING MAX(field_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.form_field', 'field_id')::regclass), 0);

WITH sec AS (
    SELECT s.section_id
      FROM fixed.form_section s
     WHERE s.section_menu_id = 12
       AND s.section_platform = 'Desktop'
       AND lower(btrim(s.section_name)) = 'transport'
     ORDER BY s.section_id
     LIMIT 1
)
INSERT INTO fixed.form_field
       (field_section_id, field_name, field_gui_name, field_position,
        field_visibility, field_created_by)
SELECT sec.section_id, v.fname, v.gui, v.pos, true, 'migration 20261221100000'
  FROM (VALUES
    ('sbVehicleId', 'Vehicle', 1),
    ('sbTransporterId', 'Transporter', 2),
    ('sbLrNo', 'LR no · date', 3),
    ('sbDistanceKm', 'Distance km', 4),
    ('sbShipAddrId', 'Ship-to address', 5)
       ) AS v(fname, gui, pos)
 CROSS JOIN sec
 WHERE NOT EXISTS (SELECT 1
                     FROM fixed.form_field f
                     JOIN fixed.form_section s ON s.section_id = f.field_section_id
                    WHERE s.section_menu_id = 12
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(f.field_name)) = lower(v.fname))
 ORDER BY v.pos;

UPDATE fixed.form_field f
   SET field_gui_name   = 'Freight · Loading · Unloading per line',
       field_updated_on = now(),
       field_updated_by = 'migration 20261221100000'
  FROM fixed.form_section s
 WHERE s.section_id = f.field_section_id
   AND s.section_menu_id = 12
   AND s.section_platform = 'Desktop'
   AND lower(btrim(f.field_name)) = 'col.chargeline'
   AND f.field_gui_name = 'Freight · Loading per line';


-- ── 9 · error wording (Error_Messages.json 2026-12-21.1 carries the same rows) ──
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('SALE_BILL_CHARGE_CHANGED', '', 'en', 'Charge changed',
      '{charge} is now {expected}, not {sent}{lineText}. Something it is worked out from has changed: a charge table, an item''s weight or the distance.',
      'Check the bill''s charges and save again.'),
     ('SALE_BILL_CHARGE_TYPED_NOT_ALLOWED', '', 'en', 'Charge change not allowed',
      'You may not type the {charge} amount yourself.',
      'Leave it as the bill or the order gives it, or ask a user who may change rates.'),
     ('SALE_BILL_CHARGE_ROW_WRONG', '', 'en', 'Something went wrong',
      'The app sent the {charge} row wrongly.',
      'Close the bill without saving and key it again. If it repeats, call support.'),
     ('FREIGHT_BAND_OVERLAPS', '', 'en', 'Bands overlap',
      '{from}–{to} km overlaps the band {otherFrom}–{otherTo} km of the same company and branch.',
      'Change the km so the bands do not overlap.'),
     ('FREIGHT_RANGE_INVALID', '', 'en', 'Wrong km',
      '"To km" must be more than "From km".',
      'Correct the km.'),
     ('FREIGHT_NOT_FOUND', '', 'en', 'Not found',
      'This freight band no longer exists.',
      'Refresh the list.'),
     ('FREIGHT_RANGE_EXISTS', '', 'en', 'Band exists',
      'The same band already exists for this company and branch.',
      'Change the km, or edit the existing band.'),
     ('FREIGHT_REFERENCE_NOT_FOUND', '', 'en', 'Not found',
      'The company or branch picked no longer exists.',
      'Pick it again.'),
     ('LOADING_NOT_FOUND', '', 'en', 'Not found',
      'This loading row no longer exists.',
      'Refresh the list.'),
     ('LOADING_RANGE_EXISTS', '', 'en', 'Row exists',
      'The same weight row already exists for this company and branch.',
      'Change the kg, or edit the existing row.'),
     ('LOADING_RANGE_OVERLAPS', '', 'en', 'Rows overlap',
      '{from}–{to} kg overlaps another row of the same company and branch.',
      'Change the kg so the rows do not overlap.'),
     ('LOADING_REFERENCE_NOT_FOUND', '', 'en', 'Not found',
      'The company or branch picked no longer exists.',
      'Pick it again.'),
     ('FREIGHT_RIGHT_VIEW', '', 'en', 'Not allowed',
      'You have no right to open this.',
      'Call manager.'),
     ('FREIGHT_RIGHT_CREATE', '', 'en', 'Not allowed',
      'You have no right to make new ones.',
      'Call manager.'),
     ('FREIGHT_RIGHT_EDIT', '', 'en', 'Not allowed',
      'You have no right to change this.',
      'Call manager.'),
     ('FREIGHT_RIGHT_DELETE', '', 'en', 'Not allowed',
      'You have no right to delete this.',
      'Call manager.'),
     ('LOADING_RIGHT_VIEW', '', 'en', 'Not allowed',
      'You have no right to open this.',
      'Call manager.'),
     ('LOADING_RIGHT_CREATE', '', 'en', 'Not allowed',
      'You have no right to make new ones.',
      'Call manager.'),
     ('LOADING_RIGHT_EDIT', '', 'en', 'Not allowed',
      'You have no right to change this.',
      'Call manager.'),
     ('LOADING_RIGHT_DELETE', '', 'en', 'Not allowed',
      'You have no right to delete this.',
      'Call manager.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-12-21.1',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-12-21.1';


-- ── 10 · the five columns (D1, D2; last, so their locks are held only to the commit) ──
--    lock_timeout 10s, as 20261111130000 (the user's choice, 2026-11-11): if a long
--    transaction holds a bill, the migration fails fast instead of queueing every
--    bill save behind it. Deploy again once it is free. Every ADD is catalog-only
--    (no row rewritten), so the ACCESS EXCLUSIVE locks last only to the commit.
SET LOCAL lock_timeout = '10s';

ALTER TABLE sales.sale_freight_charges
    ADD COLUMN IF NOT EXISTS fr_rate_per_kg numeric(12,4) NULL;

DO $ck$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'sales.sale_freight_charges'::regclass
                      AND conname = 'ck_fr_rate_per_kg') THEN
        ALTER TABLE sales.sale_freight_charges
            ADD CONSTRAINT ck_fr_rate_per_kg CHECK (fr_rate_per_kg IS NULL OR fr_rate_per_kg >= 0);
    END IF;
END
$ck$;

COMMENT ON COLUMN sales.sale_freight_charges.fr_rate_per_kg IS 'R3: Rs a kg of this km band (since R3 a freight row is one km band; fr_from_weight / fr_to_weight / fr_freight_chrg stay 0 on it). NULL = an old per-bag row from before R3 (still read by Sales Order / Quotation, SBR-116).';

ALTER TABLE sales.sale_bill
    ADD COLUMN IF NOT EXISTS sb_freight_km          integer       NULL,
    ADD COLUMN IF NOT EXISTS sb_freight_rate_per_kg numeric(12,4) NULL,
    ADD COLUMN IF NOT EXISTS sb_charges_stamped     boolean       NOT NULL DEFAULT false;

ALTER TABLE sales.sale_bill_item
    ADD COLUMN IF NOT EXISTS sbi_kg_per_unit        numeric(18,6) NULL;

COMMENT ON COLUMN sales.sale_bill.sb_freight_km          IS 'R3: the km this bill''s freight was worked out with (the customer''s or the ship-to address''s distance), kept for edits and shown again on reopen. NULL = no km. Not ttd_distance_km (Transport, e-way bill).';
COMMENT ON COLUMN sales.sale_bill.sb_freight_rate_per_kg IS 'R3: the band''s Rs a kg this bill keeps (Q4 b). NULL = none kept (no km, no band, freight never worked out).';
COMMENT ON COLUMN sales.sale_bill.sb_charges_stamped     IS 'R3: true = a bill made after R3 (its charges follow the R3 rules and keep their rates). false = a bill from before R3: its charges stay as stored.';
COMMENT ON COLUMN sales.sale_bill_item.sbi_kg_per_unit   IS 'R3: the kg a unit this line was worked out with (A2-4), kept for edits. NULL = not worked out.';
