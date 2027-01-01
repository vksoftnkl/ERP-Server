-- E-invoice and e-way bill, phase 1, part B (plan-einvoice-ewaybill-2026-12-31.md, sections C2, C3, C5, E1). Needs part A (20261231140000).
--  1 · menu 335 "E-invoice and E-way Bills" under 1 Sales {VIEW,EXPORT}; the OVERRIDE right on 251 Challan Return. No user_menus rows: the admin ticks them.
--  2 · five law limits, the setting sales.gst_warn_days. Neither has a seed file: this is their only source.
--  3 · grid 264 (the list), ui_tables 120 and 121 with columns 3224-3259. Widths = the pictures', in percent.
--  4 · public.gst_sender (gsd_): which server may send for a branch. A setting, so not partitioned and without an accounting year.
--      Its two sync triggers and the pending index, on this table only (sync_install_triggers() would lock every table). Register row 1111.
--  5 · new values in the checks of gst_provider_endpoint, gst_provider_error_map and, near the end, txn_status_log.
--  6 · one-time fill: posted bills that need one get a PENDING row WITHOUT a next try, so nothing sends them. Its id IS the id of its register row: every server fills for itself
--      and the synced rows must meet, not collide on uq_gde_gdr / uq_gdw_gdr. Papers of ACCOUNTS (no goods move) never need an e-way bill,
--      nor does a sale bill whose goods lines ALL came from a delivery challan: the challan has its own. The two "applicable" flags follow the same rule. Before the table changes, so those are held only for a moment.
--  7 · acc_voucher_doc_einvoice (gde_) and acc_voucher_doc_ewaybill (gdw_): new columns, checks and indexes. uq_gdw_gdr counts living rows only,
--      so a new e-way bill can follow a cancelled one. ix_gde_retry / ix_gdw_retry give way to ix_gde_due / ix_gdw_due.
--  8 · the links of gst_sender. LAST on purpose: each one stops writing (not reading) companys / branch_master until the commit.
-- Seeds: Menu_Master.sql, Gst_Documents_Grid_264.sql + seed.manifest.json, Ui_Tables.sql, Ui_Table_Columns.sql, Db_Table_Master.sql, Error_Messages.json.
-- An id held by something else stops the migration. Re-running changes nothing. No new function, no trigger of our own.
SET LOCAL lock_timeout = '2s';

DO $$
DECLARE v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('menu %s is "%s"', menu_id, menu_name) AS x FROM fixed.menu_master
         WHERE (menu_id = 335) <> (menu_name = 'E-invoice and E-way Bills')
        UNION ALL
        SELECT format('grid %s is "%s"', grid_id, grid_name) FROM fixed.grid_details
         WHERE (grid_id = 264) <> (grid_name = 'MAIN LIST - E-INVOICE AND E-WAY BILLS')
        UNION ALL
        SELECT format('ui_table %s is "%s"', ui_tbl_id, ui_tbl_name) FROM fixed.ui_tables
         WHERE (ui_tbl_id IN (120, 121)) <> (COALESCE(ui_tbl_name, '') LIKE 'E-INVOICE AND E-WAY BILLS - %')
        UNION ALL
        SELECT format('ui_table_column %s is on table %s', ui_tbl_clm_id, ui_tbl_clm_table_id) FROM fixed.ui_table_columns
         WHERE ui_tbl_clm_id BETWEEN 3224 AND 3259 AND COALESCE(ui_tbl_clm_table_id, 0) NOT IN (120, 121)
        UNION ALL
        SELECT format('table register %s is %s', dtm_id, dtm_table) FROM public.db_table_master
         WHERE (dtm_id = 1111) <> (dtm_schema = 'public' AND dtm_table = 'gst_sender')
        UNION ALL
        SELECT format('setting %s is of another module or type', asd_key) FROM public.app_setting_def
         WHERE asd_key = 'sales.gst_warn_days' AND (asd_module <> 'SALES' OR asd_data_type <> 'INT' OR asd_is_deleted)
        UNION ALL
        SELECT format('status %s.%s is missing, run 20261231140000 first', t.typ, l.lbl)
          FROM (VALUES ('GdeStatus'), ('GdwStatus')) t(typ) CROSS JOIN (VALUES ('IN_FILE'), ('LEFT_OUT')) l(lbl)
         WHERE NOT EXISTS (SELECT 1 FROM pg_enum e JOIN pg_type y ON y.oid = e.enumtypid
                            WHERE y.typnamespace = 'accounts'::regnamespace AND y.typname = t.typ AND e.enumlabel = l.lbl)
    ) c;
    IF v IS NOT NULL THEN
        RAISE EXCEPTION 'E-invoice phase 1: %. Nothing was changed.', v;
    END IF;
END $$;

-- 1 (a new database has no menu 1 yet: Menu_Master.sql brings both)
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_visiblity, menu_position, menu_is_active, menu_separator, menu_verbs)
SELECT 335, 1, 'E-invoice and E-way Bills', true, 44, true, false, '{VIEW,EXPORT}'::text[]
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 1)
ON CONFLICT (menu_id) DO NOTHING;

UPDATE fixed.menu_master
   SET menu_verbs = array_append(menu_verbs, 'OVERRIDE'), menu_modified_on = now()
 WHERE menu_id = 251 AND menu_name = 'Challan Return' AND NOT ('OVERRIDE' = ANY (menu_verbs));

-- 2
INSERT INTO public.statutory_limits
       (stl_code, stl_law, stl_section, stl_label, stl_value_type, stl_value, stl_applies_to, stl_effective_from, stl_enforce, stl_source_ref, stl_created_by)
VALUES ('EWAY_EXTEND_HOURS', 'GST', 'R138(10)', 'E-way bill may be extended from this many hours before to this many hours after its end', 'HOURS', 8, 'ALL', '2019-06-28', 'REFUSE', 'Notification 31/2019-CT, rule 18(b)', 'system'),
       ('EWAY_DOC_AGE_DAYS', 'GST', 'EWB', 'E-way bill only for a bill up to this many days old', 'DAYS', 180, 'ALL', '2025-01-01', 'REFUSE', 'GSTN advisory 17-12-2024', 'system'),
       ('EWAY_EXTEND_CAP_DAYS', 'GST', 'EWB', 'E-way bill may be extended up to this many days from the day it was made', 'DAYS', 360, 'ALL', '2025-01-01', 'REFUSE', 'GSTN advisory 17-12-2024', 'system'),
       ('SELF_INVOICE_DAYS', 'GST', 'R47A', 'Self-invoice (reverse charge) within this many days of receipt', 'DAYS', 30, 'ALL', '2024-11-01', 'WARN', 'Notification 20/2024-CT, rule 4', 'system'),
       ('EINV_RCM_SELF', 'GST', 'R48(4)', 'Self-invoice (reverse charge, seller without GST number or abroad) needs an e-invoice', 'BOOL', 1, 'ALL', '2027-01-01', 'REFUSE', 'GSTN advisory 17-11-2026; Notifications 04 and 05/2026', 'system')
ON CONFLICT DO NOTHING;

INSERT INTO public.app_setting_def
       (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_min_value, asd_max_value, asd_max_scope,
        asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES ('sales.gst_warn_days', 'SALES', 'GST', 'INT', '7', 1, 15, 'COMPANY',
        'Warn before the last day (days)',
        'For a turnover of 10 crore and above: the list of E-invoice and E-way Bills marks a bill this many days before its last day. The 30 days are law and stay.', 122, 'system')
ON CONFLICT (asd_key) DO NOTHING;

-- 3
INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(264, 'MAIN LIST - E-INVOICE AND E-WAY BILLS',
 'E-invoice and E-way Bills, menu 335. Tokens: iuser_id (the logged-in user, set by the server only), icompany_id, ibranch_ids and imenu_ids (comma lists, empty = all), ifrom_date, ito_date (yyyy-mm-dd), isearch, iwarn_days (sales.gst_warn_days), ishow = TODO|ALL|EINVOICE|EWAY|LEFT_OUT|FAILED|WAITING|NOT_MADE|IN_FILE|TOO_LATE|LAST_DAY_TODAY|LAST_DAY_SOON|EWAY_ENDS_TODAY|EINVOICE_DONE|EWAY_DONE|CANCELLED|NOT_NEEDED.',
 'list_rank', 'Ascending', 'Desktop', true, false, 'system',
$g264$WITH base AS (
  SELECT g.gdr_id, g.gdr_acc_year, g.gdr_company_id, g.gdr_branch_id, g.gdr_voucher_id, g.gdr_source_doc_id,
         g.gdr_party_id, g.gdr_doc_date, g.gdr_doc_no, g.gdr_party_name, g.gdr_party_gstin, g.gdr_bill_value,
         g.gdr_source_module, g.gdr_doc_type, b.br_name, um.um_menu_id AS menu_id,
         COALESCE(rt.vchr_type_name, vt.vchr_type_name) AS type_name,
         (g.gdr_doc_status = 'CANCELED') AS bill_cancelled,
         (g.gdr_doc_type IN ('DELIVERY_CHALLAN', 'CHALLAN') OR g.gdr_tran_nature::text = 'PURCHASE_RETURN') AS never_einvoice,
         (g.gdr_source_module::text = 'ACCOUNTS') AS never_eway,
         e.gde_id, e.gde_status::text AS e_status, e.gde_irn, e.gde_made_via, e.gde_last_message, e.gde_next_attempt_on,
         e.gde_left_reason, e.gde_amount_differs, (e.gde_claim_upto > now()) AS e_sending,
         (e.gde_next_attempt_on IS NOT NULL OR e.gde_ask_first) AS e_waiting,
         w.gdw_id, w.gdw_status::text AS w_status, w.gdw_no, w.gdw_generated_via, w.gdw_last_message, w.gdw_next_attempt_on,
         w.gdw_left_reason, w.gdw_amount_differs, (w.gdw_claim_upto > now()) AS w_sending,
         (w.gdw_next_attempt_on IS NOT NULL OR w.gdw_ask_first) AS w_waiting,
         COALESCE(w.gdw_extended_upto, w.gdw_valid_upto) AS valid_upto,
         (g.gdr_doc_date + r.days - 1) AS last_day,
         (now() AT TIME ZONE 'Asia/Kolkata')::date AS today
    FROM accounts.acc_voucher_doc_register g
    JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = g.gdr_voucher_type_id
    LEFT JOIN accounts.acc_voucher_types rt ON rt.vchr_type_id = vt.vchr_parent_id
    JOIN public.user_menus um
      ON um.um_menu_id = COALESCE(vt.vchr_menu_id, rt.vchr_menu_id,
                                  CASE COALESCE(vt.vchr_parent_id, vt.vchr_type_id) WHEN 3 THEN 12 WHEN 18 THEN 13 END)
     AND um.um_user_id = 'iuser_id'::uuid AND um.um_is_deleted = false AND um.um_can_view = true
    JOIN public.branch_master b ON b.br_id = g.gdr_branch_id
    JOIN public.companys c ON c.comp_id = g.gdr_company_id
    LEFT JOIN accounts.acc_voucher_doc_einvoice e
      ON e.gde_gdr_id = g.gdr_id AND e.gde_acc_year = g.gdr_acc_year AND e.gde_is_deleted = false AND e.gde_status <> 'NA'
    LEFT JOIN accounts.acc_voucher_doc_ewaybill w
      ON w.gdw_gdr_id = g.gdr_id AND w.gdw_acc_year = g.gdr_acc_year AND w.gdw_is_deleted = false AND w.gdw_status <> 'NA'
    LEFT JOIN LATERAL (
      SELECT s.stl_value::int AS days
        FROM public.statutory_limits s
       WHERE e.gde_status IN ('PENDING', 'FAILED', 'IN_FILE')
         AND s.stl_code = 'EINV_REPORT_DAYS' AND s.stl_is_deleted = false AND s.stl_is_active = true
         AND (s.stl_company_id IS NULL OR s.stl_company_id = g.gdr_company_id)
         AND s.stl_applies_to = 'ALL'
         AND (s.stl_aato_class IS NULL OR s.stl_aato_class = c.comp_aato_class)
         AND s.stl_effective_from <= g.gdr_doc_date
         AND (s.stl_effective_to IS NULL OR s.stl_effective_to >= g.gdr_doc_date)
       ORDER BY (s.stl_company_id IS NOT NULL) DESC, (s.stl_aato_class IS NOT NULL) DESC, s.stl_effective_from DESC
       LIMIT 1) r ON true
   WHERE g.gdr_company_id = 'icompany_id'::uuid
     AND ('ibranch_ids' = '' OR g.gdr_branch_id::text = ANY (string_to_array('ibranch_ids', ',')))
     AND g.gdr_doc_date BETWEEN 'ifrom_date'::date AND 'ito_date'::date
     AND g.gdr_acc_year >= to_char('ifrom_date'::date - interval '3 months', 'YYYY')
     AND g.gdr_acc_year <= to_char('ito_date'::date - interval '3 months', 'YYYY') || '-9999'
     AND g.gdr_is_deleted = false
     AND (g.gdr_doc_status = 'POSTED'
          OR (g.gdr_doc_status = 'CANCELED' AND (e.gde_status IN ('GENERATED', 'CANCELED', 'IN_FILE')
                                                 OR w.gdw_status IN ('GENERATED', 'CANCELED', 'IN_FILE'))))
     AND (g.gdr_doc_flow = 'OUTWARD' OR g.gdr_source_module::text = 'SALES' OR e.gde_id IS NOT NULL OR w.gdw_id IS NOT NULL
          OR (g.gdr_is_reverse_charge AND (COALESCE(btrim(g.gdr_party_gstin), '') = '' OR g.gdr_supply_nature = 'IMPORT')))
     AND ('imenu_ids' = '' OR um.um_menu_id::text = ANY (string_to_array('imenu_ids', ',')))
     AND ('isearch' = '' OR g.gdr_doc_no ILIKE '%' || 'isearch' || '%' OR g.gdr_party_name ILIKE '%' || 'isearch' || '%'
          OR g.gdr_party_gstin ILIKE '%' || 'isearch' || '%')
),
word AS (
  SELECT x.*,
         CASE WHEN x.gde_id IS NULL THEN CASE WHEN x.never_einvoice THEN 'None' ELSE 'Not needed' END
              WHEN x.bill_cancelled AND x.e_status IN ('PENDING', 'FAILED', 'LEFT_OUT') THEN 'Not needed'
              WHEN x.e_status = 'GENERATED' THEN CASE WHEN x.gde_made_via = 'HAND' THEN 'By hand' ELSE 'Done' END
              WHEN x.e_status = 'CANCELED' THEN CASE WHEN x.bill_cancelled THEN 'Cancelled' ELSE 'Portal only' END
              WHEN x.e_status = 'LEFT_OUT' THEN 'Left out'
              WHEN x.e_status = 'IN_FILE' THEN 'In file'
              WHEN x.e_sending THEN 'Being sent'
              WHEN x.last_day < x.today THEN 'Too late'
              WHEN x.e_status = 'FAILED' THEN 'Failed'
              WHEN x.e_waiting THEN 'Waiting'
              ELSE 'Not made' END AS e_word,
         CASE WHEN x.gdw_id IS NULL THEN CASE WHEN x.never_eway THEN 'None' ELSE 'Not needed' END
              WHEN x.bill_cancelled AND x.w_status IN ('PENDING', 'FAILED', 'LEFT_OUT') THEN 'Not needed'
              WHEN x.w_status = 'EXPIRED' OR (x.w_status = 'GENERATED' AND x.valid_upto < now()) THEN 'Ended'
              WHEN x.w_status = 'GENERATED' AND (x.valid_upto AT TIME ZONE 'Asia/Kolkata')::date = x.today THEN 'Ends today'
              WHEN x.w_status = 'GENERATED' THEN CASE WHEN x.gdw_generated_via = 'HAND' THEN 'By hand' ELSE 'Done' END
              WHEN x.w_status = 'CANCELED' THEN 'Cancelled'
              WHEN x.w_status = 'LEFT_OUT' THEN 'Left out'
              WHEN x.w_status = 'IN_FILE' THEN 'In file'
              WHEN x.w_sending THEN 'Being sent'
              WHEN x.w_status = 'FAILED' THEN 'Failed'
              WHEN x.w_waiting THEN 'Waiting'
              ELSE 'Not made' END AS w_word
    FROM base x
),
line AS (
  SELECT y.*, (y.last_day - y.today) AS days_left,
         (y.e_word IN ('Not made', 'Failed', 'Waiting', 'Being sent', 'In file', 'Too late', 'Portal only')
          OR y.w_word IN ('Not made', 'Failed', 'Waiting', 'Being sent', 'In file', 'Ends today')
          OR (y.bill_cancelled AND (y.e_word IN ('Done', 'By hand') OR y.w_word IN ('Done', 'By hand')))) AS is_todo
    FROM word y
)
SELECT l.gdr_id, l.gdr_acc_year, l.gdr_company_id, l.gdr_branch_id, l.menu_id, l.gdr_source_doc_id, l.gdr_voucher_id, l.gdr_party_id,
       l.gdr_doc_date, l.type_name, l.gdr_doc_no, l.gdr_party_name, l.gdr_bill_value, l.e_word, l.last_day, l.days_left,
       CASE WHEN l.e_word NOT IN ('Not made', 'Failed', 'Waiting', 'Being sent', 'In file', 'Too late') THEN ''
            WHEN l.last_day IS NULL THEN CASE l.today - l.gdr_doc_date WHEN 0 THEN 'bill of today' WHEN 1 THEN '1 day old'
                                              ELSE (l.today - l.gdr_doc_date)::text || ' days old' END
            ELSE to_char(l.last_day, 'DD-MM') || CASE WHEN l.days_left < 0 THEN ' · over' WHEN l.days_left = 0 THEN ' · today'
                                                      WHEN l.days_left = 1 THEN ' · 1 day' ELSE ' · ' || l.days_left::text || ' days' END
            END AS last_day_text,
       l.w_word,
       CASE WHEN l.w_word IN ('Done', 'By hand', 'Ends today', 'Ended')
            THEN to_char(l.valid_upto AT TIME ZONE 'Asia/Kolkata', 'DD-MM HH12:MI AM') END AS valid_text,
       CASE WHEN l.e_word = 'Portal only' THEN 'Cancelled on the portal. Cancel the bill here too.'
            WHEN l.bill_cancelled AND (l.e_word IN ('Done', 'By hand') OR l.w_word IN ('Done', 'By hand', 'Ends today'))
              THEN 'The bill is cancelled here, but its number is alive on the portal.'
            WHEN l.e_word = 'Too late' THEN 'Ask the auditor, or Leave out.'
            WHEN l.e_word = 'Failed' THEN COALESCE(NULLIF(l.gde_last_message, ''), 'The portal refused the e-invoice.')
            WHEN l.w_word = 'Failed' THEN COALESCE(NULLIF(l.gdw_last_message, ''), 'The portal refused the e-way bill.')
            WHEN l.gde_amount_differs OR l.gdw_amount_differs THEN 'The amount on the portal is different.'
            WHEN l.e_word = 'In file' OR l.w_word = 'In file' THEN 'In a JSON file. Bring the result back.'
            WHEN l.e_word = 'Waiting' OR l.w_word = 'Waiting' THEN 'No answer yet.'
                 || COALESCE(' Next try ' || to_char((CASE WHEN l.e_word = 'Waiting' THEN l.gde_next_attempt_on ELSE l.gdw_next_attempt_on END)
                                                     AT TIME ZONE 'Asia/Kolkata', 'HH12:MI AM') || '.', '')
            WHEN l.w_word = 'Not made' AND NOT EXISTS (
                   SELECT 1 FROM public.txn_transport_detail t
                    WHERE t.ttd_doc_id = l.gdr_source_doc_id AND t.ttd_acc_year = l.gdr_acc_year::char(9)
                      AND t.ttd_doc_type IN ('SALE_BILL', 'SALE_RETURN', 'DELIVERY_CHALLAN', 'DC_RETURN', 'PURCHASE_RETURN', 'PURCHASE_BILL')
                      AND t.ttd_is_deleted = false AND t.ttd_distance_km > 0) THEN 'Fill the vehicle and distance.'
            WHEN l.w_word = 'Ends today' THEN 'On the road? Extend the time.'
            WHEN l.w_word = 'Ended' THEN 'Goods delivered? Nothing to do.'
            WHEN l.e_word = 'Left out' THEN l.gde_left_reason
            WHEN l.w_word = 'Left out' THEN l.gdw_left_reason
            ELSE '' END AS what_wrong,
       l.br_name, l.gdr_party_gstin, l.gde_irn, l.gdw_no, l.is_todo, l.bill_cancelled,
       row_number() OVER (ORDER BY l.last_day NULLS LAST, l.gdr_doc_date DESC, l.type_name, l.gdr_doc_no DESC, l.gdr_id) AS list_rank
  FROM line l
 WHERE CASE 'ishow'
            WHEN 'ALL'            THEN true
            WHEN 'EINVOICE'       THEN l.e_word NOT IN ('None', 'Not needed')
            WHEN 'EWAY'           THEN l.w_word NOT IN ('None', 'Not needed')
            WHEN 'LEFT_OUT'       THEN 'Left out' IN (l.e_word, l.w_word)
            WHEN 'FAILED'         THEN 'Failed' IN (l.e_word, l.w_word)
            WHEN 'WAITING'        THEN l.e_word IN ('Waiting', 'Being sent') OR l.w_word IN ('Waiting', 'Being sent')
            WHEN 'NOT_MADE'       THEN 'Not made' IN (l.e_word, l.w_word)
            WHEN 'IN_FILE'        THEN 'In file' IN (l.e_word, l.w_word)
            WHEN 'TOO_LATE'       THEN l.e_word = 'Too late'
            WHEN 'LAST_DAY_TODAY' THEN l.days_left = 0
            WHEN 'LAST_DAY_SOON'  THEN l.days_left BETWEEN 1 AND COALESCE(NULLIF('iwarn_days', ''), '7')::int
            WHEN 'EWAY_ENDS_TODAY' THEN l.w_word = 'Ends today'
            WHEN 'EINVOICE_DONE'  THEN l.e_word IN ('Done', 'By hand')
            WHEN 'EWAY_DONE'      THEN l.w_word IN ('Done', 'By hand', 'Ends today')
            WHEN 'CANCELLED'      THEN l.e_word IN ('Cancelled', 'Portal only') OR l.w_word = 'Cancelled'
            WHEN 'NOT_NEEDED'     THEN l.e_word IN ('None', 'Not needed') AND l.w_word IN ('None', 'Not needed')
            ELSE l.is_todo END
 ORDER BY list_rank$g264$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_is_deleted, grid_column_created_by)
SELECT v.id::uuid, 264, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.width > 0, v.search, false, false, false, 'system'
  FROM (VALUES
         ('01a2129c-2640-7000-8000-000000264001', 1, 'ID', 'gdr_id', 'Text', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264002', 2, 'Accounting year', 'gdr_acc_year', 'Text', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264003', 3, 'Company ID', 'gdr_company_id', 'Text', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264004', 4, 'Branch ID', 'gdr_branch_id', 'Text', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264005', 5, 'Menu ID', 'menu_id', 'Number', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264006', 6, 'Bill ID', 'gdr_source_doc_id', 'Text', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264007', 7, 'Voucher ID', 'gdr_voucher_id', 'Text', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264008', 8, 'Party ID', 'gdr_party_id', 'Text', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264009', 9, 'Date', 'gdr_doc_date', 'Date', 5.50, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264010', 10, 'Bill type', 'type_name', 'Text', 11.50, 'left', true)
        ,('01a2129c-2640-7000-8000-000000264011', 11, 'Number', 'gdr_doc_no', 'Text', 9.00, 'left', true)
        ,('01a2129c-2640-7000-8000-000000264012', 12, 'Party', 'gdr_party_name', 'Text', 11.00, 'left', true)
        ,('01a2129c-2640-7000-8000-000000264013', 13, 'Value', 'gdr_bill_value', 'Decimal', 7.50, 'right', false)
        ,('01a2129c-2640-7000-8000-000000264014', 14, 'E-invoice', 'e_word', 'Text', 7.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264015', 15, 'Last day (date)', 'last_day', 'Date', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264016', 16, 'Days left', 'days_left', 'Number', 0.00, 'right', false)
        ,('01a2129c-2640-7000-8000-000000264017', 17, 'Last day', 'last_day_text', 'Text', 8.50, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264018', 18, 'E-way bill', 'w_word', 'Text', 7.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264019', 19, 'Valid until', 'valid_text', 'Text', 8.50, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264020', 20, 'What is wrong, what to do', 'what_wrong', 'Text', 17.50, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264021', 21, 'Branch', 'br_name', 'Text', 7.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264022', 22, 'GST number', 'gdr_party_gstin', 'Text', 0.00, 'left', true)
        ,('01a2129c-2640-7000-8000-000000264023', 23, 'IRN', 'gde_irn', 'Text', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264024', 24, 'E-way bill No', 'gdw_no', 'Text', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264025', 25, 'To do', 'is_todo', 'Boolean', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264026', 26, 'Bill cancelled', 'bill_cancelled', 'Boolean', 0.00, 'left', false)
        ,('01a2129c-2640-7000-8000-000000264027', 27, 'Rank', 'list_rank', 'Number', 0.00, 'right', false)
       ) v(id, no, name, fld, typ, width, align, search)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.grid_columns e WHERE e.grid_id = 264)
ON CONFLICT (grid_column_id) DO NOTHING;

INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES (120, 'E-INVOICE AND E-WAY BILLS - LIST', false, 'Desktop', true, false, 'system'),
       (121, 'E-INVOICE AND E-WAY BILLS - CHECK BEFORE SENDING', false, 'Desktop', true, false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width, ui_tbl_clm_column_visibility,
        ui_tbl_clm_column_focus, ui_tbl_clm_column_position, ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, v.tbl, v.no, v.name, v.width, v.visible, false, v.no::integer, false, true, false, 'system'
  FROM (VALUES
         (3224::bigint, 120::bigint, 0::bigint, '✓'::text, 2.25::numeric, true)
        ,(3225, 120, 1, 'Date', 3.90, true)
        ,(3226, 120, 2, 'Bill type', 11.71, true)
        ,(3227, 120, 3, 'Number', 6.16, true)
        ,(3228, 120, 4, 'Party', 10.96, true)
        ,(3229, 120, 5, 'Value', 7.36, true)
        ,(3230, 120, 6, 'E-invoice', 6.76, true)
        ,(3231, 120, 7, 'Last day', 8.71, true)
        ,(3232, 120, 8, 'E-way bill', 7.06, true)
        ,(3233, 120, 9, 'Valid until', 8.56, true)
        ,(3234, 120, 10, 'What is wrong, what to do', 19.67, true)
        ,(3235, 120, 11, 'Branch', 6.90, true)
        ,(3236, 120, 12, 'GdrId', 0.00, false)
        ,(3237, 120, 13, 'AccYear', 0.00, false)
        ,(3238, 120, 14, 'CompanyId', 0.00, false)
        ,(3239, 120, 15, 'BranchId', 0.00, false)
        ,(3240, 120, 16, 'MenuId', 0.00, false)
        ,(3241, 120, 17, 'SourceDocId', 0.00, false)
        ,(3242, 120, 18, 'VoucherId', 0.00, false)
        ,(3243, 120, 19, 'PartyId', 0.00, false)
        ,(3244, 120, 20, 'PartyGstin', 0.00, false)
        ,(3245, 120, 21, 'Irn', 0.00, false)
        ,(3246, 120, 22, 'EwayNo', 0.00, false)
        ,(3247, 120, 23, 'LastDayDate', 0.00, false)
        ,(3248, 120, 24, 'DaysLeft', 0.00, false)
        ,(3249, 120, 25, 'IsTodo', 0.00, false)
        ,(3250, 120, 26, 'BillCancelled', 0.00, false)
        ,(3251, 121, 0, 'What is wrong', 26.64, true)
        ,(3252, 121, 1, 'Customer or item', 16.87, true)
        ,(3253, 121, 2, 'Bills', 4.44, true)
        ,(3254, 121, 3, 'Bill numbers', 23.09, true)
        ,(3255, 121, 4, 'How to put it right', 28.96, true)
        ,(3256, 121, 5, 'FaultCode', 0.00, false)
        ,(3257, 121, 6, 'FixKind', 0.00, false)
        ,(3258, 121, 7, 'FixId', 0.00, false)
        ,(3259, 121, 8, 'Docs', 0.00, false)
       ) v(id, tbl, no, name, width, visible)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e WHERE e.ui_tbl_clm_table_id = v.tbl)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

SELECT setval('fixed.menu_master_menu_id_seq', GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master), (SELECT last_value FROM fixed.menu_master_menu_id_seq)), true);
SELECT setval('fixed.grid_details_grid_id_seq', GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details), (SELECT last_value FROM fixed.grid_details_grid_id_seq)), true);
SELECT setval('fixed.ui_tables_ui_tbl_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_id), 1) FROM fixed.ui_tables), (SELECT last_value FROM fixed.ui_tables_ui_tbl_id_seq)), true);
SELECT setval('fixed.ui_table_columns_ui_tbl_clm_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns), (SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq)), true);

-- 4
CREATE TABLE IF NOT EXISTS public.gst_sender (
    gsd_id               uuid           NOT NULL DEFAULT uuidv7(),
    gsd_company_id       uuid           NOT NULL,
    gsd_branch_id        uuid           NOT NULL,
    gsd_tenant_id        uuid           NULL,
    gsd_environment      varchar(10)    NOT NULL,
    gsd_server_key       varchar(64)    NOT NULL,
    gsd_server_name      varchar(100)   NULL,
    gsd_taken_on         timestamptz(6) NOT NULL,
    gsd_taken_by         varchar(50)    NOT NULL,
    gsd_is_active        boolean        NOT NULL DEFAULT true,
    gsd_is_deleted       boolean        NOT NULL DEFAULT false,
    gsd_sync_date        timestamptz(6) NULL,
    gsd_created_on       timestamptz(6) NOT NULL DEFAULT now(),
    gsd_created_by       varchar(50)    NOT NULL,
    gsd_modified_on      timestamptz(6) NULL,
    gsd_modified_by      varchar(50)    NULL,
    CONSTRAINT pk_gst_sender PRIMARY KEY (gsd_id),
    CONSTRAINT ck_gsd_environment CHECK (gsd_environment IN ('SANDBOX', 'PRODUCTION')),
    CONSTRAINT ck_gsd_server_key CHECK (btrim(gsd_server_key) <> '')
);
COMMENT ON TABLE public.gst_sender IS 'The one server that may send e-invoices and e-way bills of a branch, TEST and LIVE apart. Another server refuses.';
CREATE UNIQUE INDEX IF NOT EXISTS ux_gsd_branch_env ON public.gst_sender (gsd_branch_id, gsd_environment) WHERE gsd_is_deleted = false;
CREATE INDEX IF NOT EXISTS ix_gsd_company ON public.gst_sender (gsd_company_id) WHERE gsd_is_deleted = false;
CREATE INDEX IF NOT EXISTS ix_sync_pending_gst_sender ON public.gst_sender (gsd_id) WHERE gsd_sync_date IS NULL;
CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON public.gst_sender FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('gsd_sync_date');
CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON public.gst_sender FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('public', 'gst_sender', 'gsd_id');

-- (a new database has no menu 270 yet: Db_Table_Master.sql fills the link)
INSERT INTO public.db_table_master
       (dtm_id, dtm_schema, dtm_table, dtm_parent_id, dtm_name, dtm_kind, dtm_module, dtm_col_prefix, dtm_sync_col, dtm_menu_id, dtm_write_mode, dtm_description)
SELECT 1111, 'public', 'gst_sender', NULL, 'GST Sender', 'SETTING', 'GST', 'gsd_', 'gsd_sync_date',
       (SELECT menu_id FROM fixed.menu_master WHERE menu_id = 270), 'EDITABLE',
       'Which server may send e-invoices and e-way bills for a branch.'
ON CONFLICT (dtm_id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('public.db_table_master', 'dtm_id'), GREATEST((SELECT max(dtm_id) FROM public.db_table_master), 1));

-- 5 (a check is taken as it stands and only gets the missing values, so a value added by another change stays)
DO $chk$
DECLARE r record; d text; m text[]; v text;
BEGIN
    FOR r IN SELECT * FROM (VALUES
            (1, 'public.gst_provider_endpoint',  'ck_gpe_action',       ARRAY['GET_EWB_BY_DOC', 'GET_EWB_BY_IRN']),
            (2, 'public.gst_provider_error_map', 'ck_gem_our_code',     ARRAY['EWB_ALIVE', 'TOO_OLD', 'ALREADY_CANCELED', 'CHECKED_ON_ROAD', 'NUMBER_CANCELED', 'SHEET_REFUSED'])
        ) x(n, tbl, con, vals) ORDER BY n
    LOOP
        SELECT pg_get_constraintdef(oid) INTO STRICT d FROM pg_constraint WHERE conrelid = r.tbl::regclass AND conname = r.con;
        SELECT array_agg(u ORDER BY o) INTO m FROM unnest(r.vals) WITH ORDINALITY t(u, o) WHERE position(quote_literal(u) IN d) = 0;
        CONTINUE WHEN m IS NULL;
        SELECT string_agg(quote_literal(q[1]), ', ') INTO v FROM regexp_matches(d, '''([A-Z0-9_]+)''', 'g') q;
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I, ADD CONSTRAINT %I CHECK (%I IN (%s, %s))', r.tbl, r.con, r.con,
                       CASE r.con WHEN 'ck_gpe_action' THEN 'gpe_action' ELSE 'gem_our_code' END, v,
                       (SELECT string_agg(quote_literal(u), ', ') FROM unnest(m) u));
    END LOOP;
END $chk$;

-- 6
CREATE TEMP TABLE gst_need ON COMMIT DROP AS
SELECT g.gdr_id, g.gdr_acc_year, g.gdr_voucher_id, g.gdr_company_id, g.gdr_branch_id,
       (c.comp_einvoice_applicable AND g.gdr_doc_date >= COALESCE(c.comp_einvoice_date, g.gdr_doc_date)
        AND CASE WHEN g.gdr_doc_flow = 'OUTWARD'
                 THEN g.gdr_doc_type::text IN ('INVOICE', 'CREDIT_NOTE', 'DEBIT_NOTE')
                      AND (COALESCE(btrim(g.gdr_party_gstin), '') <> '' OR COALESCE(g.gdr_supply_nature::text, '') IN ('EXPORT', 'SEZ'))
                      AND EXISTS (SELECT 1 FROM accounts.acc_voucher_doc_detail t
                                   WHERE t.vtx_gdr_id = g.gdr_id AND t.vtx_acc_year = g.gdr_acc_year AND t.vtx_is_deleted = false
                                     AND t.vtx_taxability::text = 'TAXABLE')
                 ELSE g.gdr_doc_flow = 'INWARD' AND g.gdr_source_module::text <> 'SALES' AND g.gdr_is_reverse_charge
                      AND (COALESCE(btrim(g.gdr_party_gstin), '') = '' OR COALESCE(g.gdr_supply_nature::text, '') = 'IMPORT')
                      AND COALESCE(rcm.stl_value, 0) = 1 END) AS need_einvoice,
       CASE WHEN g.gdr_source_module::text <> 'ACCOUNTS'
                 AND (g.gdr_doc_flow = 'OUTWARD' OR (g.gdr_doc_flow = 'INWARD' AND g.gdr_source_module::text = 'SALES'))
                 AND COALESCE(g.gdr_bill_value > lim.stl_value, false)
            THEN NOT (g.gdr_source_module::text = 'SALES' AND g.gdr_tran_nature::text = 'SALE'
                      AND COALESCE((SELECT bool_and(COALESCE(i.sbi_src_doc_type, '') = 'DELIVERY_CHALLAN') FROM sales.sale_bill_item i
                                     WHERE i.sbi_bill_id = g.gdr_source_doc_id AND i.sbi_acc_year = g.gdr_acc_year::char(9)
                                       AND i.sbi_is_deleted = false AND i.sbi_is_service = false AND i.sbi_bill_qty > 0), false))
            ELSE false END AS need_ewaybill
  FROM accounts.acc_voucher_doc_register g
  JOIN public.companys c ON c.comp_id = g.gdr_company_id
  LEFT JOIN LATERAL (
       SELECT s.stl_value FROM public.statutory_limits s
        WHERE s.stl_code = 'EINV_RCM_SELF' AND s.stl_is_deleted = false AND s.stl_is_active = true
          AND (s.stl_company_id IS NULL OR s.stl_company_id = g.gdr_company_id) AND s.stl_applies_to = 'ALL' AND s.stl_aato_class IS NULL
          AND s.stl_effective_from <= g.gdr_doc_date AND (s.stl_effective_to IS NULL OR s.stl_effective_to >= g.gdr_doc_date)
        ORDER BY (s.stl_company_id IS NOT NULL) DESC, s.stl_effective_from DESC LIMIT 1) rcm ON true
  LEFT JOIN LATERAL (
       SELECT s.stl_value
         FROM (VALUES (1, CASE WHEN g.gdr_supply_nature = 'INTER_STATE' THEN NULL
                               ELSE COALESCE(NULLIF(btrim(g.gdr_place_of_supply_code), ''),
                                             CASE WHEN g.gdr_doc_type::text IN ('DELIVERY_CHALLAN', 'CHALLAN')
                                                  THEN NULLIF(btrim(c.comp_state_code), '') END) END),
                      (2, CASE WHEN g.gdr_supply_nature = 'INTER_STATE' THEN 'INTER_STATE' ELSE 'INTRA_STATE' END)) q(step, applies)
         JOIN public.statutory_limits s ON s.stl_code = 'EWAY_VALUE_LIMIT' AND q.applies IS NOT NULL AND s.stl_applies_to IN ('ALL', q.applies)
        WHERE s.stl_is_deleted = false AND s.stl_is_active = true AND s.stl_aato_class IS NULL
          AND (s.stl_company_id IS NULL OR s.stl_company_id = g.gdr_company_id)
          AND s.stl_effective_from <= g.gdr_doc_date AND (s.stl_effective_to IS NULL OR s.stl_effective_to >= g.gdr_doc_date)
        ORDER BY q.step, (s.stl_company_id IS NOT NULL) DESC, (s.stl_applies_to <> 'ALL') DESC, s.stl_effective_from DESC LIMIT 1) lim ON true
 WHERE g.gdr_doc_status = 'POSTED' AND g.gdr_is_deleted = false;

INSERT INTO accounts.acc_voucher_doc_einvoice
       (gde_id, gde_gdr_id, gde_voucher_id, gde_acc_year, gde_company_id, gde_branch_id, gde_status)
SELECT n.gdr_id, n.gdr_id, n.gdr_voucher_id, n.gdr_acc_year, n.gdr_company_id, n.gdr_branch_id, 'PENDING'
  FROM gst_need n
 WHERE n.need_einvoice
   AND NOT EXISTS (SELECT 1 FROM accounts.acc_voucher_doc_einvoice e WHERE e.gde_gdr_id = n.gdr_id AND e.gde_acc_year = n.gdr_acc_year)
ON CONFLICT DO NOTHING;

INSERT INTO accounts.acc_voucher_doc_ewaybill
       (gdw_id, gdw_gdr_id, gdw_voucher_id, gdw_acc_year, gdw_company_id, gdw_branch_id, gdw_status)
SELECT n.gdr_id, n.gdr_id, n.gdr_voucher_id, n.gdr_acc_year, n.gdr_company_id, n.gdr_branch_id, 'PENDING'
  FROM gst_need n
 WHERE n.need_ewaybill
   AND NOT EXISTS (SELECT 1 FROM accounts.acc_voucher_doc_ewaybill w WHERE w.gdw_gdr_id = n.gdr_id AND w.gdw_acc_year = n.gdr_acc_year)
ON CONFLICT DO NOTHING;

UPDATE accounts.acc_voucher_doc_register g
   SET gdr_is_einvoice_applicable = n.need_einvoice, gdr_is_ewaybill_applicable = n.need_ewaybill, gdr_updated_on = now()
  FROM gst_need n
 WHERE g.gdr_id = n.gdr_id AND g.gdr_acc_year = n.gdr_acc_year
   AND (g.gdr_is_einvoice_applicable, g.gdr_is_ewaybill_applicable) IS DISTINCT FROM (n.need_einvoice, n.need_ewaybill);

-- 7
ALTER TABLE accounts.acc_voucher_doc_einvoice
    ADD COLUMN IF NOT EXISTS gde_environment    varchar(10)    NULL,
    ADD COLUMN IF NOT EXISTS gde_made_via       varchar(12)    NULL,
    ADD COLUMN IF NOT EXISTS gde_portal_value   numeric(18,2)  NULL,
    ADD COLUMN IF NOT EXISTS gde_amount_differs boolean        NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS gde_cancel_code    smallint       NULL,
    ADD COLUMN IF NOT EXISTS gde_cancelled_via  varchar(12)    NULL,
    ADD COLUMN IF NOT EXISTS gde_left_reason    varchar(200)   NULL,
    ADD COLUMN IF NOT EXISTS gde_seller_gstin   varchar(15)    NULL,
    ADD COLUMN IF NOT EXISTS gde_batch_id       uuid           NULL,
    ADD COLUMN IF NOT EXISTS gde_ask_first      boolean        NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS gde_claim_by       varchar(80)    NULL,
    ADD COLUMN IF NOT EXISTS gde_claim_upto     timestamptz(6) NULL;
ALTER TABLE accounts.acc_voucher_doc_ewaybill
    ADD COLUMN IF NOT EXISTS gdw_environment    varchar(10)    NULL,
    ADD COLUMN IF NOT EXISTS gdw_portal_value   numeric(18,2)  NULL,
    ADD COLUMN IF NOT EXISTS gdw_amount_differs boolean        NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS gdw_cancel_code    smallint       NULL,
    ADD COLUMN IF NOT EXISTS gdw_cancelled_via  varchar(12)    NULL,
    ADD COLUMN IF NOT EXISTS gdw_left_reason    varchar(200)   NULL,
    ADD COLUMN IF NOT EXISTS gdw_seller_gstin   varchar(15)    NULL,
    ADD COLUMN IF NOT EXISTS gdw_batch_id       uuid           NULL,
    ADD COLUMN IF NOT EXISTS gdw_ask_first      boolean        NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS gdw_claim_by       varchar(80)    NULL,
    ADD COLUMN IF NOT EXISTS gdw_claim_upto     timestamptz(6) NULL;

DO $con$
DECLARE r record; p text; t text;
BEGIN
    -- the old status checks list the values one by one
    FOR r IN SELECT * FROM (VALUES ('gde', 'acc_voucher_doc_einvoice', 'GdeStatus'), ('gdw', 'acc_voucher_doc_ewaybill', 'GdwStatus')) x(p, tbl, typ)
    LOOP
        IF position('LEFT_OUT' IN (SELECT pg_get_constraintdef(oid) FROM pg_constraint
                                    WHERE conrelid = format('accounts.%I', r.tbl)::regclass AND conname = 'chk_' || r.p || '_status')) = 0 THEN
            EXECUTE format('ALTER TABLE accounts.%I DROP CONSTRAINT %I, ADD CONSTRAINT %I CHECK (%I = ANY (ARRAY[%s]))', r.tbl,
                           'chk_' || r.p || '_status', 'chk_' || r.p || '_status', r.p || '_status',
                           (SELECT string_agg(format('%L::accounts.%I', e.enumlabel, r.typ), ', ' ORDER BY e.enumsortorder)
                              FROM pg_enum e JOIN pg_type y ON y.oid = e.enumtypid
                             WHERE y.typnamespace = 'accounts'::regnamespace AND y.typname = r.typ));
        END IF;
    END LOOP;
    FOR r IN SELECT q.p, q.tbl, q.p || '_' || c.con AS con, replace(c.def, '@', q.p || '_') AS def
               FROM (VALUES ('gde', 'acc_voucher_doc_einvoice'), ('gdw', 'acc_voucher_doc_ewaybill')) q(p, tbl)
               JOIN (VALUES
                    ('both', 'environment',   '@environment IS NULL OR @environment IN (''SANDBOX'', ''PRODUCTION'')'),
                    ('gde',  'made_via',      '@made_via IS NULL OR @made_via IN (''GSP'', ''FILE'', ''HAND'', ''PORTAL'')'),
                    ('gdw',  'generated_via', '@generated_via IS NULL OR @generated_via IN (''EWB_PORTAL'', ''IRP_WITH_IRN'', ''IRP_BY_IRN'', ''FILE'', ''HAND'', ''PORTAL'')'),
                    ('both', 'cancel_code',   '@cancel_code IS NULL OR @cancel_code BETWEEN 1 AND 4'),
                    ('both', 'cancelled_via', '@cancelled_via IS NULL OR @cancelled_via IN (''GSP'', ''HAND'', ''PORTAL'')'),
                    ('both', 'generated_who', '@status <> ''GENERATED'' OR (@environment IS NOT NULL AND @seller_gstin IS NOT NULL)'),
                    ('both', 'in_file_batch', '@status <> ''IN_FILE'' OR @batch_id IS NOT NULL'),
                    ('both', 'left_reason',   '@status <> ''LEFT_OUT'' OR COALESCE(btrim(@left_reason), '''') <> ''''')
               ) c(k, con, def) ON c.k IN ('both', q.p)
    LOOP
        CONTINUE WHEN EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = format('accounts.%I', r.tbl)::regclass AND conname = 'chk_' || r.con);
        EXECUTE format('ALTER TABLE accounts.%I ADD CONSTRAINT %I CHECK (%s)', r.tbl, 'chk_' || r.con, r.def);
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'accounts.acc_voucher_doc_ewaybill'::regclass AND conname = 'uq_gdw_gdr') THEN
        ALTER TABLE accounts.acc_voucher_doc_ewaybill DROP CONSTRAINT uq_gdw_gdr;
    END IF;
END $con$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_gdw_gdr ON accounts.acc_voucher_doc_ewaybill (gdw_gdr_id, gdw_acc_year) WHERE gdw_is_deleted = false;
CREATE INDEX IF NOT EXISTS ix_gde_due ON accounts.acc_voucher_doc_einvoice (gde_company_id, gde_next_attempt_on)
    WHERE gde_is_deleted = false AND gde_status IN ('PENDING', 'FAILED') AND gde_next_attempt_on IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_gdw_due ON accounts.acc_voucher_doc_ewaybill (gdw_company_id, gdw_next_attempt_on)
    WHERE gdw_is_deleted = false AND gdw_status IN ('PENDING', 'FAILED') AND gdw_next_attempt_on IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_gde_todo ON accounts.acc_voucher_doc_einvoice (gde_company_id, gde_branch_id, gde_status)
    WHERE gde_is_deleted = false AND gde_status IN ('PENDING', 'FAILED', 'IN_FILE');
CREATE INDEX IF NOT EXISTS ix_gdw_todo ON accounts.acc_voucher_doc_ewaybill (gdw_company_id, gdw_branch_id, gdw_status)
    WHERE gdw_is_deleted = false AND gdw_status IN ('PENDING', 'FAILED', 'IN_FILE');
CREATE INDEX IF NOT EXISTS ix_gde_batch ON accounts.acc_voucher_doc_einvoice (gde_batch_id) WHERE gde_batch_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_gdw_batch ON accounts.acc_voucher_doc_ewaybill (gdw_batch_id) WHERE gdw_batch_id IS NOT NULL;
DROP INDEX IF EXISTS accounts.ix_gde_retry;
DROP INDEX IF EXISTS accounts.ix_gdw_retry;

-- 5, the last of the three (every save writes this table, so it is held shortest)
DO $tsl$
DECLARE d text; v text;
BEGIN
    SELECT pg_get_constraintdef(oid) INTO STRICT d FROM pg_constraint
     WHERE conrelid = 'public.txn_status_log'::regclass AND conname = 'ck_tsl_src_doc_type';
    IF position('''VEHICLE_LOAD''' IN d) = 0 THEN
        SELECT string_agg(quote_literal(q[1]), ', ') INTO v FROM regexp_matches(d, '''([A-Z0-9_]+)''', 'g') q;
        EXECUTE format('ALTER TABLE public.txn_status_log DROP CONSTRAINT ck_tsl_src_doc_type, ADD CONSTRAINT ck_tsl_src_doc_type CHECK (tsl_src_doc_type IN (%s, ''VEHICLE_LOAD''))', v);
    END IF;
END $tsl$;

-- 8
DO $fk$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.gst_sender'::regclass AND conname = 'fk_gsd_company') THEN
        ALTER TABLE public.gst_sender ADD CONSTRAINT fk_gsd_company FOREIGN KEY (gsd_company_id) REFERENCES public.companys (comp_id) ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.gst_sender'::regclass AND conname = 'fk_gsd_branch') THEN
        ALTER TABLE public.gst_sender ADD CONSTRAINT fk_gsd_branch FOREIGN KEY (gsd_branch_id) REFERENCES public.branch_master (br_id) ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
END $fk$;
