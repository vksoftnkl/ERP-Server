-- Test Average report (plan-test-average-report-2026-12-28.md, section 3): a read-only report, one line per day and bird. Rows only.
--  1 · menu 334 "Test Average" under 300 Stock Reports at 50.00 (after 327 Meat Day Report), verbs VIEW, PRINT, EXPORT.
--      No user_menus rows: the admin ticks View / Print / Export for each user (rule 11-20).
--      New database: menu 300 is not there yet, skipped; Menu_Master.sql brings it. Menu 327 may be missing: nothing here needs it.
--  2 · ui_table 119 "TEST AVERAGE REPORT" (read-only, Desktop) and its 8 columns, ids 3216-3223, numbers 0-7 in the order of the picture.
--      Widths = the picture's, in percent, 97.00 in all, as table 109.
--  3 · print purpose TEST_AVERAGE_REPORT (REPORT, 1 copy, sort 141, after SALESMAN_COMMISSION 140). Purposes have no seed file: this is their only source.
--  Not here: table, column, index, function, trigger, grid. The TEST_AVERAGE_* messages are in Error_Messages.json.
--  An id or name held by something else stops the migration. Re-running changes nothing. Only INSERTs and setval: reading is never blocked.
SET LOCAL lock_timeout = '2s';

DO $$
DECLARE v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('menu %s is "%s" under %s', menu_id, menu_name, menu_parent) AS x
          FROM fixed.menu_master
         WHERE (menu_id = 334) <> (menu_parent IS NOT DISTINCT FROM 300 AND menu_name = 'Test Average')
        UNION ALL
        SELECT format('ui_table %s is "%s"', ui_tbl_id, ui_tbl_name)
          FROM fixed.ui_tables
         WHERE (ui_tbl_id = 119) <> (upper(COALESCE(ui_tbl_name, '')) = 'TEST AVERAGE REPORT')
        UNION ALL
        SELECT format('ui_table_column %s is no %s of table %s', ui_tbl_clm_id, ui_tbl_clm_no, ui_tbl_clm_table_id)
          FROM fixed.ui_table_columns
         WHERE (ui_tbl_clm_id BETWEEN 3216 AND 3223 AND (ui_tbl_clm_table_id, ui_tbl_clm_no) IS DISTINCT FROM (119::bigint, ui_tbl_clm_id - 3216))
            OR (ui_tbl_clm_table_id = 119 AND NOT ui_tbl_clm_is_deleted AND ui_tbl_clm_id NOT BETWEEN 3216 AND 3223)
        UNION ALL
        SELECT format('print purpose %s is %s / %s', ppo_code, ppo_src_module, ppo_doc_type)
          FROM public.print_purpose
         WHERE (ppo_id = '01a2129c-3340-7000-8000-000000000001'
                OR (ppo_company_id IS NULL AND NOT ppo_is_deleted AND lower(ppo_code) = 'test_average_report'))
           AND (ppo_code, ppo_src_module, ppo_doc_type)::text IS DISTINCT FROM ('TEST_AVERAGE_REPORT', 'REPORT', 'TEST_AVERAGE_REPORT')::text
    ) c;
    IF v IS NOT NULL THEN
        RAISE EXCEPTION 'Test Average report: %. Take free ids here, in the seed files and in the server / desktop code. Nothing was changed.', v;
    END IF;
END $$;

-- 1
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_visiblity, menu_position, menu_is_active, menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 334, 300, 'Test Average', true, 50.00, true, false, '{VIEW,PRINT,EXPORT}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 300)
ON CONFLICT (menu_id) DO NOTHING;

-- 2
INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES (119, 'TEST AVERAGE REPORT', false, 'Desktop', true, false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width, ui_tbl_clm_column_visibility,
        ui_tbl_clm_column_focus, ui_tbl_clm_column_position, ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, 119, v.no, v.name, v.width, true, false, v.no::integer, false, true, false, 'system'
  FROM (VALUES
        (3216::bigint, 0::bigint, 'Date'::text, 8.71::numeric),
        (3217, 1, 'Bird', 18.15),
        (3218, 2, 'Live kg', 9.08),
        (3219, 3, 'Meat kg', 9.08),
        (3220, 4, 'Test %', 7.99),
        (3221, 5, 'Day %', 7.99),
        (3222, 6, 'Difference', 9.08),
        (3223, 7, 'Employee', 26.92)
       ) v(id, no, name, width)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e WHERE e.ui_tbl_clm_table_id = 119)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

-- 3
INSERT INTO public.print_purpose
       (ppo_id, ppo_company_id, ppo_code, ppo_name, ppo_src_module, ppo_doc_type, ppo_copy_count,
        ppo_copy_labels, ppo_allow_reprint, ppo_sort_order, ppo_notes, ppo_is_active, ppo_is_deleted)
SELECT '01a2129c-3340-7000-8000-000000000001'::uuid, NULL, 'TEST_AVERAGE_REPORT', 'Test Average', 'REPORT', 'TEST_AVERAGE_REPORT', 1, 'NA', true, 141,
       'The Test Average report (menu 334), A4: one bird at one branch, one line per day and bird with the test %, the day % and the difference, then the total.',
       true, false
 WHERE NOT EXISTS (SELECT 1 FROM public.print_purpose
                    WHERE ppo_id = '01a2129c-3340-7000-8000-000000000001'::uuid
                       OR (ppo_company_id IS NULL AND NOT ppo_is_deleted AND lower(ppo_code) = 'test_average_report'));

-- The sequences go past the pinned ids, never back.
SELECT setval('fixed.menu_master_menu_id_seq', GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master), (SELECT last_value FROM fixed.menu_master_menu_id_seq)), true);
SELECT setval('fixed.ui_tables_ui_tbl_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_id), 1) FROM fixed.ui_tables), (SELECT last_value FROM fixed.ui_tables_ui_tbl_id_seq)), true);
SELECT setval('fixed.ui_table_columns_ui_tbl_clm_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns), (SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq)), true);
