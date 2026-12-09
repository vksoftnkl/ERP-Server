-- ═══════════════════════════════════════════════════════════════════════════
--  Physical Stock (menu 45): the "this line" card under the grid joins the
--  Desktop widget-master config (Visibility Settings)               2026-12-07
--
--  User 07-12: "keep the yellow frame size small, add it into widget
--  visibility setting as migration". One Desktop section and five fields,
--  matched by the Qt .ui (physical_stock_entry.ui):
--
--    line_card  (sectionKey on frameLineInfo)   unticked = the whole card hidden
--      lineInfoHead      LINE n · item · lot · bucket
--      lineInfoPhysical  Physical = book + billed not delivered
--      lineInfoShelf     Shelf counted → difference
--      lineInfoBills     the bills not delivered on this shelf
--      lineInfoItem      the item's total in the godown
--
--  Everything ships visible: the screen looks the same until someone hides
--  something. Matched by NAME (menu 45 + Desktop + section / field name),
--  ids from the sequences (pushed past the table's max first, never behind).
--  Existing rows are never updated. Idempotent; does nothing while menu 45 is
--  absent. The same rows as prisma/seed/Physical_Stock_Widget_Config_Menu45_Desktop.sql.
-- ═══════════════════════════════════════════════════════════════════════════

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
