-- ═══════════════════════════════════════════════════════════════════════════
--  Item card (Items, menu 29): the section "Sticker, expiry and scrap"   2026-12-01
--  Folder: prisma/migrations/20261201150000_item_card_sticker_expiry_scrap/
--  (share copy: Shared/Prathap/inventory/sql/20261201150000_item_card_sticker_expiry_scrap.sql,
--  run by Shared/Prathap/admin/sql/run-item-card-sections-apply.sh, checked by
--  item-card-sections-assert.sql). Sorts after 20261201140000_app_theme_template_v71.
--
--  The user, 2026-12-01: "add them all and check into widget visibility". On the Qt
--  card (NexERP item_entry.ui) Sticker + Sticker design, Has expiry + Shelf life days +
--  Alert before days, and Scrap + Scrap rate + Scrap of move out of Attributes into a
--  new section under Basic Information. The Visible Settings config follows, so an
--  admin can hide the whole section (its heading's sectionKey is the section_name
--  'sticker_expiry_scrap') or any one of its fields (fieldKey = field_name).
--  NexDialog::applyFieldConfig matches by those names only; it reads no position. The
--  positions order the rows in /widget-masters/config (section_position, section_id;
--  field_position, field_id): no unique or dense rule (Attributes already skips 14 / 16
--  / 25), so nothing else in Attributes is renumbered.
--
--   1 · fixed.form_section + fixed.form_field, menu 29 Desktop (the block below, the same
--       text as in prisma/seed/Item_Master_Widget_Config_Menu29.sql): dev today
--         new  176 sticker_expiry_scrap  position 3;  82 unit_conversion 3 -> 4,
--              83 tabs 4 -> 5,  84 attributes 5 -> 6;
--         moved from 84 into 176:  804 item_barcode_sticker 20 -> 1,
--              806 item_is_expiry_item 22 -> 3,  807 item_expiry_days 23 -> 4,
--              808 item_intimate_before_days 24 -> 5,  1273 item_is_scrap 31 -> 6,
--              1272 item_scrap_rate 32 -> 7,  1271 item_scrap_of_item_id 33 -> 8;
--         new  1287 item_barcode_sticker_id "Sticker design" 2 (the dropdown's fieldKey,
--              no row until now).
--   2 · fixed.ui_table_columns, table 91 ITEM MADE FROM - INPUTS (the Made from tab's
--       inputs grid, NexERP item_made_from_tab.cpp kInputsTable): columns 5 Taken from,
--       9 Stock there, 10 Can make hidden (the user takes them off the card: Stock
--       Conversion, menu 43, shows them when making). The rows stay, so the screen's
--       15 columns and the layout still agree. Widths as every item-card grid keeps them
--       (hidden 0, the shown ones 100.00): the three to 0, the eight shown x 100 / 74.09,
--       the rounding rest to Input item: # 4.20, Input item 37.76, Unit 9.79, Qty per 1
--       10.49, Allowed loss % 9.79, Line cost 10.91, Cost per 1 10.49, GST 6.57. A
--       column is hidden only while it is that column (table 91, its number and title);
--       the widths change only while all eleven still hold the kit migration's widths.
--
--  Seed files carrying the same rows: Item_Master_Widget_Config_Menu29.sql (the block
--  below; its own 'attributes' insert no longer lists the three Scrap fields, which it
--  would otherwise add back on every boot), Ui_Table_Columns.sql (table 91). Form_Section.sql
--  / Form_Field.sql hold only the Web rows of menu 29: not touched.
--  Needs menu 29's Desktop layout: on a fresh DB (menus come from the seeds, after the
--  migrations) part 1 does nothing. No new table, column, constraint, function or trigger,
--  no DELETE; no Prisma change. Re-runnable: applied twice the second run changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1 · menu 29 Desktop: the section and its 8 fields ──────────────────────
-- >>> item card section "sticker_expiry_scrap" (this block is the same text in migration
-- >>> 20261201150000_item_card_sticker_expiry_scrap and in Item_Master_Widget_Config_Menu29.sql)
-- Menu 29 Desktop only; the Web sections are not touched. Matched by NAME (menu 29 +
-- 'Desktop' + section_name / field_name): the Desktop rows were made through the API on
-- dev and are in no other seed, so ids differ or rows are missing elsewhere.
--   1. Where the card's Desktop layout exists (its 'attributes' section) and the new
--      section does not: section 'sticker_expiry_scrap' "Sticker, expiry and scrap",
--      visible, position 3 (id 176 where free, else the sequence), and, in the same
--      step only, unit_conversion 3 -> 4, tabs 4 -> 5, attributes 5 -> 6, each only from
--      that old position (a NOTICE otherwise).
--   2. The 8 fields into it, positions 1-8: a row still in 'attributes' moves (its
--      label, hide and secondary text kept); a row already in the new section stays; a
--      row in another Desktop section is left there with a NOTICE; a name with no Desktop
--      row at all is added (item_barcode_sticker_id "Sticker design": id 1287 where free).
--   Nothing is deleted. Re-running changes nothing.
DO $ics$
DECLARE
    v_attr  integer;
    v_new   integer;
    v_id    integer;
    v_where text;
    r       record;
BEGIN
    SELECT s.section_id INTO v_attr
      FROM fixed.form_section s
     WHERE s.section_menu_id = 29 AND s.section_platform = 'Desktop' AND s.section_name = 'attributes'
     ORDER BY s.section_id
     LIMIT 1;
    IF v_attr IS NULL THEN
        RAISE NOTICE 'item card sections: menu 29 has no Desktop "attributes" section here. Nothing to do.';
        RETURN;
    END IF;

    SELECT s.section_id INTO v_new
      FROM fixed.form_section s
     WHERE s.section_menu_id = 29 AND s.section_platform = 'Desktop' AND s.section_name = 'sticker_expiry_scrap'
     ORDER BY s.section_id
     LIMIT 1;

    IF v_new IS NULL THEN
        INSERT INTO fixed.form_section
               (section_id, section_menu_id, section_name, section_gui_name, section_position,
                section_visibility, section_platform, section_created_by)
        VALUES (CASE WHEN EXISTS (SELECT 1 FROM fixed.form_section x WHERE x.section_id = 176)
                     THEN nextval(pg_get_serial_sequence('fixed.form_section', 'section_id'))::integer
                     ELSE 176 END,
                29, 'sticker_expiry_scrap', 'Sticker, expiry and scrap', 3,
                true, 'Desktop', 'system')
        RETURNING section_id INTO v_new;
        PERFORM setval(pg_get_serial_sequence('fixed.form_section', 'section_id'),
                       GREATEST((SELECT last_value FROM fixed.form_section_section_id_seq),
                                (SELECT max(section_id) FROM fixed.form_section)), true);

        FOR r IN SELECT * FROM (VALUES ('unit_conversion'::text, 3, 4),
                                       ('tabs',                  4, 5),
                                       ('attributes',            5, 6)) v(name, old_pos, new_pos)
        LOOP
            UPDATE fixed.form_section s
               SET section_position   = r.new_pos,
                   section_updated_on = CURRENT_TIMESTAMP,
                   section_updated_by = 'system'
             WHERE s.section_menu_id = 29 AND s.section_platform = 'Desktop'
               AND s.section_name = r.name AND s.section_position = r.old_pos;
            IF NOT FOUND THEN
                RAISE NOTICE 'item card sections: Desktop section "%" is not at position % here. Left where it is.',
                             r.name, r.old_pos;
            END IF;
        END LOOP;
    END IF;

    FOR r IN SELECT * FROM (VALUES ('item_barcode_sticker'::text,  'Sticker'::text,        1),
                                   ('item_barcode_sticker_id',     'Sticker design',       2),
                                   ('item_is_expiry_item',         'Has Expiry',           3),
                                   ('item_expiry_days',            'Shelf life (days)',    4),
                                   ('item_intimate_before_days',   'Alert before (days)',  5),
                                   ('item_is_scrap',               'Scrap',                6),
                                   ('item_scrap_rate',             'Scrap rate',           7),
                                   ('item_scrap_of_item_id',       'Scrap of',             8)) v(name, gui, pos)
    LOOP
        IF EXISTS (SELECT 1 FROM fixed.form_field f WHERE f.field_section_id = v_new AND f.field_name = r.name) THEN
            IF EXISTS (SELECT 1 FROM fixed.form_field f WHERE f.field_section_id = v_attr AND f.field_name = r.name) THEN
                RAISE NOTICE 'item card sections: a second "%" row is still in attributes. Left there.', r.name;
            END IF;
            CONTINUE;
        END IF;

        SELECT min(f.field_id) INTO v_id
          FROM fixed.form_field f
         WHERE f.field_section_id = v_attr AND f.field_name = r.name;
        IF v_id IS NOT NULL THEN
            UPDATE fixed.form_field
               SET field_section_id = v_new,
                   field_position   = r.pos,
                   field_updated_on = CURRENT_TIMESTAMP,
                   field_updated_by = 'system'
             WHERE field_id = v_id;
            CONTINUE;
        END IF;

        SELECT string_agg(DISTINCT s.section_name, ', ') INTO v_where
          FROM fixed.form_field f
          JOIN fixed.form_section s ON s.section_id = f.field_section_id
         WHERE s.section_menu_id = 29 AND s.section_platform = 'Desktop' AND f.field_name = r.name;
        IF v_where IS NOT NULL THEN
            RAISE NOTICE 'item card sections: "%" is in Desktop section(s) %, not in attributes. Left there.', r.name, v_where;
            CONTINUE;
        END IF;

        INSERT INTO fixed.form_field
               (field_id, field_section_id, field_name, field_gui_name, field_secondary_text,
                field_position, field_visibility, field_created_by)
        VALUES (CASE WHEN r.name = 'item_barcode_sticker_id'
                          AND NOT EXISTS (SELECT 1 FROM fixed.form_field x WHERE x.field_id = 1287)
                     THEN 1287
                     ELSE nextval(pg_get_serial_sequence('fixed.form_field', 'field_id'))::integer END,
                v_new, r.name, r.gui, '', r.pos, true, 'system');
    END LOOP;

    PERFORM setval(pg_get_serial_sequence('fixed.form_field', 'field_id'),
                   GREATEST((SELECT last_value FROM fixed.form_field_field_id_seq),
                            (SELECT max(field_id) FROM fixed.form_field)), true);
END
$ics$;
-- <<< item card section "sticker_expiry_scrap"


-- ── 2 · ui_table 91 ITEM MADE FROM - INPUTS: 5 / 9 / 10 hidden, widths ──────
DO $mig$
DECLARE
    v_hidden  integer;
    v_missing text;
    v_old     integer;
    v_new     integer;
    v_all     integer;
    v_done    integer;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_tables t
                    WHERE t.ui_tbl_id = 91 AND t.ui_tbl_name = 'ITEM MADE FROM - INPUTS') THEN
        RAISE NOTICE '20261201150000: ui_table 91 ITEM MADE FROM - INPUTS is not here (Ui_Table_Columns.sql carries it). Skipped.';
        RETURN;
    END IF;

    WITH k(no, name) AS (VALUES (5::bigint, 'Taken from'::text), (9, 'Stock there'), (10, 'Can make')),
    cur AS (
        SELECT k.no, k.name, c.ui_tbl_clm_id AS id, c.ui_tbl_clm_column_visibility AS vis
          FROM k
          LEFT JOIN fixed.ui_table_columns c
                 ON c.ui_tbl_clm_table_id = 91 AND c.ui_tbl_clm_no = k.no
                AND c.ui_tbl_clm_name = k.name AND NOT c.ui_tbl_clm_is_deleted
    ),
    upd AS (
        UPDATE fixed.ui_table_columns c
           SET ui_tbl_clm_column_visibility = false,
               ui_tbl_clm_modified_by       = 'system',
               ui_tbl_clm_modified_on       = now()
          FROM cur
         WHERE c.ui_tbl_clm_id = cur.id
           AND cur.vis IS DISTINCT FROM false
        RETURNING c.ui_tbl_clm_id
    )
    SELECT (SELECT count(*) FROM upd),
           (SELECT string_agg(format('%s %s', cur.no, cur.name), ', ' ORDER BY cur.no) FROM cur WHERE cur.id IS NULL)
      INTO v_hidden, v_missing;
    IF v_missing IS NOT NULL THEN
        RAISE NOTICE '20261201150000: ui_table 91 has no live column %. Not hidden.', v_missing;
    END IF;

    WITH k(no, name, old_w, new_w) AS (VALUES
        (0::bigint, '#'::text,            3.11::numeric,  4.20::numeric),
        (1,  'Input item',               27.99,          37.76),
        (2,  'Unit',                      7.25,           9.79),
        (3,  'Qty per 1',                 7.77,          10.49),
        (4,  'Allowed loss %',            7.25,           9.79),
        (5,  'Taken from',               11.09,           0.00),
        (6,  'Line cost (w/o GST)',       8.08,          10.91),
        (7,  'Cost per 1',                7.77,          10.49),
        (8,  'GST',                       4.87,           6.57),
        (9,  'Stock there',               7.88,           0.00),
        (10, 'Can make',                  6.94,           0.00)),
    cur AS (
        SELECT k.*, c.ui_tbl_clm_id AS id, c.ui_tbl_clm_column_width AS w
          FROM k
          LEFT JOIN fixed.ui_table_columns c
                 ON c.ui_tbl_clm_table_id = 91 AND c.ui_tbl_clm_no = k.no
                AND c.ui_tbl_clm_name = k.name AND NOT c.ui_tbl_clm_is_deleted
    ),
    st AS (
        SELECT count(*) FILTER (WHERE cur.w = cur.old_w) AS n_old,
               count(*) FILTER (WHERE cur.w = cur.new_w) AS n_new,
               count(cur.id)                             AS n_all
          FROM cur
    ),
    upd AS (
        UPDATE fixed.ui_table_columns c
           SET ui_tbl_clm_column_width = cur.new_w,
               ui_tbl_clm_modified_by  = 'system',
               ui_tbl_clm_modified_on  = now()
          FROM cur, st
         WHERE c.ui_tbl_clm_id = cur.id
           AND st.n_old = 11
           AND cur.w = cur.old_w
        RETURNING c.ui_tbl_clm_id
    )
    SELECT st.n_old, st.n_new, st.n_all, (SELECT count(*) FROM upd)
      INTO v_old, v_new, v_all, v_done
      FROM st;
    IF v_old <> 11 AND v_new <> 11 THEN
        RAISE NOTICE '20261201150000: ui_table 91 columns 0-10 hold a site''s own widths (% of 11 found, % at the old widths, % at the new). Widths left as they are.',
                     v_all, v_old, v_new;
    END IF;
END
$mig$;
