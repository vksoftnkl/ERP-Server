-- E-invoice and E-way Bills (menu 335) -- grid 264, the same rows migration 20261231141000_gst_documents_p1 writes. Insert-only.
BEGIN;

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
SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details), (SELECT last_value FROM fixed.grid_details_grid_id_seq)));

COMMIT;
