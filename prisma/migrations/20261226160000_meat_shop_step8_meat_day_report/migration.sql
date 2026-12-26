-- Meat shop pilot, step 8 "Meat Day Report" (plan-meat-shop-step8-one-report-2026-12-26.md, section 5): a read-only report, one line per day and shift.
--  1 · menu 327 "Meat Day Report" under 300 Stock Reports at 40.00 (after 306 Godown Stock Position), verbs VIEW, PRINT, EXPORT.
--      No user_menus rows: the admin ticks View / Print / Export for each user (rule 11-20).
--      New database: menu 300 is not there yet, skipped; Menu_Master.sql brings it.
--  2 · ui_table 109 "MEAT DAY REPORT" (read-only, Desktop) and its 21 columns, ids 3116-3136, numbers 0-20 in the order of the picture.
--      0-1 Date, Shift; 2-10 LIVE BIRDS; 11-19 MEAT; 20 Short ₹. The same heading comes twice on purpose (birds, then meat): the
--      screen goes by the number and draws the two group names above. Widths = the picture's, in percent, 97.00 in all.
--  3 · print purpose MEAT_DAY_REPORT (REPORT, 1 copy, sort 139, after PRICE_LIST_STAFF 138). Purposes have no seed file: this is their only source.
--  Not here: table, column, index, function, trigger, grid. The MEAT_DAY_* messages come with the server part (Error_Messages.json).
--  An id or name held by something else stops the migration. Re-running changes nothing. Only INSERTs and setval: reading is never blocked.
SET LOCAL lock_timeout = '2s';

DO $$
DECLARE v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('menu %s is "%s" under %s', menu_id, menu_name, menu_parent) AS x
          FROM fixed.menu_master
         WHERE (menu_id = 327) <> (menu_parent IS NOT DISTINCT FROM 300 AND menu_name = 'Meat Day Report')
        UNION ALL
        SELECT format('ui_table %s is "%s"', ui_tbl_id, ui_tbl_name)
          FROM fixed.ui_tables
         WHERE (ui_tbl_id = 109) <> (upper(COALESCE(ui_tbl_name, '')) = 'MEAT DAY REPORT')
        UNION ALL
        SELECT format('ui_table_column %s is no %s of table %s', ui_tbl_clm_id, ui_tbl_clm_no, ui_tbl_clm_table_id)
          FROM fixed.ui_table_columns
         WHERE (ui_tbl_clm_id BETWEEN 3116 AND 3136 AND (ui_tbl_clm_table_id, ui_tbl_clm_no) IS DISTINCT FROM (109::bigint, ui_tbl_clm_id - 3116))
            OR (ui_tbl_clm_table_id = 109 AND NOT ui_tbl_clm_is_deleted AND ui_tbl_clm_id NOT BETWEEN 3116 AND 3136)
        UNION ALL
        SELECT format('print purpose %s is %s / %s', ppo_code, ppo_src_module, ppo_doc_type)
          FROM public.print_purpose
         WHERE (ppo_id = '01a2129c-3270-7000-8000-000000000001'
                OR (ppo_company_id IS NULL AND NOT ppo_is_deleted AND lower(ppo_code) = 'meat_day_report'))
           AND (ppo_code, ppo_src_module, ppo_doc_type)::text IS DISTINCT FROM ('MEAT_DAY_REPORT', 'REPORT', 'MEAT_DAY_REPORT')::text
    ) c;
    IF v IS NOT NULL THEN
        RAISE EXCEPTION 'Meat shop step 8: %. Take free ids here, in the seed files and in the server / desktop code. Nothing was changed.', v;
    END IF;
END $$;

-- 1
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_visiblity, menu_position, menu_is_active, menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 327, 300, 'Meat Day Report', true, 40.00, true, false, '{VIEW,PRINT,EXPORT}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 300)
ON CONFLICT (menu_id) DO NOTHING;

-- 2
INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES (109, 'MEAT DAY REPORT', false, 'Desktop', true, false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width, ui_tbl_clm_column_visibility,
        ui_tbl_clm_column_focus, ui_tbl_clm_column_position, ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, 109, v.no, v.name, v.width, true, false, v.no::integer, false, true, false, 'system'
  FROM (VALUES
        (3116::bigint,  0::bigint, 'Date'::text, 4.91::numeric),
        (3117,  1, 'Shift', 3.54),
        (3118,  2, 'Had', 3.77),
        (3119,  3, 'Bought', 4.11),
        (3120,  4, 'Sent out', 4.45),
        (3121,  5, 'Sold alive', 4.79),
        (3122,  6, 'Cleaned', 4.34),
        (3123,  7, 'Dead', 3.42),
        (3124,  8, 'Should be', 4.79),
        (3125,  9, 'Counted', 5.59),
        (3126, 10, 'Short', 3.65),
        (3127, 11, 'Had', 4.91),
        (3128, 12, 'Cleaned', 5.25),
        (3129, 13, 'Billed', 5.25),
        (3130, 14, 'Challan', 4.91),
        (3131, 15, 'Spoiled', 4.34),
        (3132, 16, 'Should be', 5.25),
        (3133, 17, 'Counted', 5.82),
        (3134, 18, 'Short', 4.56),
        (3135, 19, '%', 2.97),
        (3136, 20, 'Short ₹', 6.38)
       ) v(id, no, name, width)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e WHERE e.ui_tbl_clm_table_id = 109)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

-- 3
INSERT INTO public.print_purpose
       (ppo_id, ppo_company_id, ppo_code, ppo_name, ppo_src_module, ppo_doc_type, ppo_copy_count,
        ppo_copy_labels, ppo_allow_reprint, ppo_sort_order, ppo_notes, ppo_is_active, ppo_is_deleted)
SELECT '01a2129c-3270-7000-8000-000000000001'::uuid, NULL, 'MEAT_DAY_REPORT', 'Meat Day Report', 'REPORT', 'MEAT_DAY_REPORT', 1, 'NA', true, 139,
       'The Meat Day Report (menu 327), A4 landscape: one bird and the meat made from it at one branch, one line per day and shift, live birds in numbers and meat in kg, then the total.',
       true, false
 WHERE NOT EXISTS (SELECT 1 FROM public.print_purpose
                    WHERE ppo_id = '01a2129c-3270-7000-8000-000000000001'::uuid
                       OR (ppo_company_id IS NULL AND NOT ppo_is_deleted AND lower(ppo_code) = 'meat_day_report'));

-- The sequences go past the pinned ids, never back.
SELECT setval('fixed.menu_master_menu_id_seq', GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master), (SELECT last_value FROM fixed.menu_master_menu_id_seq)), true);
SELECT setval('fixed.ui_tables_ui_tbl_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_id), 1) FROM fixed.ui_tables), (SELECT last_value FROM fixed.ui_tables_ui_tbl_id_seq)), true);
SELECT setval('fixed.ui_table_columns_ui_tbl_clm_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns), (SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq)), true);
