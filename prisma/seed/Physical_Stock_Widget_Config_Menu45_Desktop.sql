-- Physical Stock ("Physical Stock Count", menu 45) — its Desktop widget-master
-- config: the same rows migration 20261207100000_physical_stock_line_card_widgets
-- writes.
--
-- 1 fixed.form_section row (platform Desktop) and the 5 fixed.form_field rows
-- under it: what the Qt screen's right-click "Visibility Settings" and menu 243
-- "Widgets" edit, and what NexDialog reads to hide a widget whose .ui fieldKey /
-- sectionKey matches.
--
--   line_card   the "this line" card under the grid (frameLineInfo): unticked,
--               the whole card is hidden
--     lineInfoHead, lineInfoPhysical, lineInfoShelf, lineInfoBills, lineInfoItem
--               its five parts, each hideable on its own
--
-- Everything ships visible. WHY A TARGETED SEED: Form_Section.sql skips a menu
-- that already has any section and Form_Field.sql a section that already has any
-- field, so neither adds a newly configured screen to a laid-out database
-- (precedent: Sale_Order_Widget_Config_Menu11_Desktop.sql).
--
-- Matched by NAME, never by id. Existing rows are never updated, so a site's own
-- hides and labels survive every run. Runs after Menu_Master.sql (FK) and
-- Form_Section.sql / Form_Field.sql (manifest order); does nothing while menu 45
-- is absent.
--
-- Idempotent: a second run inserts nothing. Safe to re-run.
-- Run: psql "$DATABASE_URL" -f prisma/seed/Physical_Stock_Widget_Config_Menu45_Desktop.sql
--      or: npm run seed:run -- --only=Physical_Stock_Widget_Config_Menu45_Desktop.sql

BEGIN;

SELECT setval(pg_get_serial_sequence('fixed.form_section', 'section_id'), MAX(section_id))
  FROM fixed.form_section
HAVING MAX(section_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.form_section', 'section_id')::regclass), 0);

SELECT setval(pg_get_serial_sequence('fixed.form_field', 'field_id'), MAX(field_id))
  FROM fixed.form_field
HAVING MAX(field_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.form_field', 'field_id')::regclass), 0);

INSERT INTO fixed.form_section
       (section_menu_id, section_name, section_gui_name, section_position,
        section_visibility, section_platform, section_created_by)
SELECT 45, 'line_card', 'This-line card (under the grid)', 1, true, 'Desktop', 'system'
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 45)
   AND NOT EXISTS (SELECT 1 FROM fixed.form_section s
                    WHERE s.section_menu_id = 45
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(s.section_name)) = 'line_card');

WITH sec AS (
    SELECT section_id
      FROM fixed.form_section
     WHERE section_menu_id = 45
       AND section_platform = 'Desktop'
       AND lower(btrim(section_name)) = 'line_card'
     ORDER BY section_id
     LIMIT 1
)
INSERT INTO fixed.form_field
       (field_section_id, field_name, field_gui_name, field_position,
        field_visibility, field_created_by)
SELECT sec.section_id, v.fname, v.gui, v.pos, true, 'system'
  FROM sec
 CROSS JOIN (VALUES
    ('lineInfoHead',     'Line · item · lot · bucket',          1),
    ('lineInfoPhysical', 'Physical (book + billed not delivered)', 2),
    ('lineInfoShelf',    'Shelf counted → difference',          3),
    ('lineInfoBills',    'Bills not delivered',                 4),
    ('lineInfoItem',     'Item total in the godown',            5)
       ) AS v(fname, gui, pos)
 WHERE NOT EXISTS (SELECT 1
                     FROM fixed.form_field f
                     JOIN fixed.form_section s ON s.section_id = f.field_section_id
                    WHERE s.section_menu_id = 45
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(f.field_name)) = lower(v.fname))
 ORDER BY v.pos;

COMMIT;
