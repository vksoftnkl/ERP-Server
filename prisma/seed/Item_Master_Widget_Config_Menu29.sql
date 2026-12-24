-- Item Master (menu_id 29) widget-master config — EAN Table + Inventory & Notes.
--
-- Extends the menu-29 config (sections "Core Details" and "Reference Links") so
-- the item form's Rules & Status checkboxes (shown under the EAN Table tab) and
-- the Inventory & Notes fields become re-labelable / re-orderable / hideable from
-- the widget master (fixed.form_section / fixed.form_field), like Core Details.
--
-- field_name MUST equal the form field's binding key (e.g. item_retail_item), not
-- a label-derived name — otherwise the field shows "not on form" in the popup and
-- nothing binds. Every field ships field_visibility = true and field_gui_name =
-- the current hardcoded label, so this is a NO-OP for the rendered form until a
-- user toggles something in the modal's right-click "Visible Settings" popup.
--
-- Idempotent + self-correcting: creates the sections if absent, normalizes the
-- known label-derived field_names an earlier admin-UI pass produced, moves
-- item_sort_order into Inventory & Notes, and inserts any missing fields. Safe to
-- re-run (there is no unique constraint on these tables — migration 20260707120000).
-- Assumes menu 29 and its Core Details / Reference Links sections already exist.
--
-- Kit phase 1 A (migration 20261129100000_kit_p1_made_from, plan-kit-phase-1 §5.4 item 4): the retired
-- ticks item_is_kit / item_auto_make / item_auto_break are no longer listed (the migration deletes their
-- rows, so a re-run must not add them back), and the 8 Made from / Scrap fields are added to the Web
-- "Ean table" section and to the Desktop "attributes" section (the Qt card's Visible Settings; that section
-- is made by the widget master, so the block below only adds to it where it exists). field_secondary_text ''
-- and created_by 'system', as the migration writes them.
--
-- Item card section "Sticker, expiry and scrap" (migration 20261201150000_item_card_sticker_expiry_scrap, the
-- user 2026-12-01): the Desktop block between the >>> / <<< lines below is the migration's own text, so a boot
-- before or after the apply gives the same rows. It makes the Desktop section 'sticker_expiry_scrap' (position 3;
-- unit_conversion / tabs / attributes move to 4 / 5 / 6) and moves Sticker, Has Expiry, Shelf life (days), Alert
-- before (days), Scrap, Scrap rate and Scrap of out of 'attributes' into it, + "Sticker design"
-- (item_barcode_sticker_id). The 'attributes' insert above it therefore lists only the five Made from fields now:
-- with the three Scrap fields still listed it would add them back to 'attributes' on every boot.
BEGIN;

-- ── Sections (create if absent) ─────────────────────────────────────────────
INSERT INTO fixed.form_section
  (section_menu_id, section_name, section_gui_name, section_position, section_visibility, section_platform)
SELECT 29, 'Ean table', 'EAN Table', 3, true, 'Web'
WHERE NOT EXISTS (
  SELECT 1 FROM fixed.form_section
  WHERE section_menu_id = 29 AND section_name = 'Ean table' AND section_platform = 'Web'
);
INSERT INTO fixed.form_section
  (section_menu_id, section_name, section_gui_name, section_position, section_visibility, section_platform)
SELECT 29, 'Inventory& notes', 'Inventory & Notes', 4, true, 'Web'
WHERE NOT EXISTS (
  SELECT 1 FROM fixed.form_section
  WHERE section_menu_id = 29 AND section_name = 'Inventory& notes' AND section_platform = 'Web'
);

-- ── Replace placeholder section gui_names so the tree labels read cleanly ────
UPDATE fixed.form_section SET section_gui_name = 'Core Details'
  WHERE section_menu_id = 29 AND section_name = 'Core Details'     AND section_platform = 'Web';
UPDATE fixed.form_section SET section_gui_name = 'Reference Links'
  WHERE section_menu_id = 29 AND section_name = 'Reference Links'  AND section_platform = 'Web';
UPDATE fixed.form_section SET section_gui_name = 'EAN Table'
  WHERE section_menu_id = 29 AND section_name = 'Ean table'        AND section_platform = 'Web';
UPDATE fixed.form_section SET section_gui_name = 'Inventory & Notes'
  WHERE section_menu_id = 29 AND section_name = 'Inventory& notes' AND section_platform = 'Web';

-- ── Normalize label-derived field_names to real binding keys ─────────────────
UPDATE fixed.form_field f SET field_name = 'item_retail_item'
  FROM fixed.form_section s WHERE f.field_section_id = s.section_id
  AND s.section_menu_id = 29 AND f.field_name = 'item_Retail Item';
UPDATE fixed.form_field f SET field_name = 'item_allow_neg_stock'
  FROM fixed.form_section s WHERE f.field_section_id = s.section_id
  AND s.section_menu_id = 29 AND f.field_name = 'item_allow_negative_stock';
UPDATE fixed.form_field f SET field_name = 'item_is_batch_based'
  FROM fixed.form_section s WHERE f.field_section_id = s.section_id
  AND s.section_menu_id = 29 AND f.field_name = 'item_batch_based';
UPDATE fixed.form_field f SET field_name = 'item_is_service'
  FROM fixed.form_section s WHERE f.field_section_id = s.section_id
  AND s.section_menu_id = 29 AND f.field_name = 'item_service_item';
UPDATE fixed.form_field f SET field_name = 'item_is_expiry_item'
  FROM fixed.form_section s WHERE f.field_section_id = s.section_id
  AND s.section_menu_id = 29 AND f.field_name = 'item_expiry_item';
UPDATE fixed.form_field f SET field_name = 'item_weigh_scale'
  FROM fixed.form_section s WHERE f.field_section_id = s.section_id
  AND s.section_menu_id = 29 AND f.field_name = 'item_weigh-scale';
UPDATE fixed.form_field f SET field_name = 'item_image_url'
  FROM fixed.form_section s WHERE f.field_section_id = s.section_id
  AND s.section_menu_id = 29 AND f.field_name = 'item_image_URL';

-- ── Move item_sort_order from Reference Links into Inventory & Notes ─────────
UPDATE fixed.form_field SET field_position = 1, field_section_id = (
    SELECT section_id FROM fixed.form_section
    WHERE section_menu_id = 29 AND section_name = 'Inventory& notes' AND section_platform = 'Web' LIMIT 1)
WHERE field_name = 'item_sort_order' AND field_section_id = (
    SELECT section_id FROM fixed.form_section
    WHERE section_menu_id = 29 AND section_name = 'Reference Links' AND section_platform = 'Web' LIMIT 1);

-- ── EAN Table fields (Rules & Status checkboxes + expiry number fields) ──────
WITH sec AS (
  SELECT section_id FROM fixed.form_section
  WHERE section_menu_id = 29 AND section_name = 'Ean table' AND section_platform = 'Web' LIMIT 1
)
INSERT INTO fixed.form_field (field_section_id, field_name, field_gui_name, field_position, field_visibility)
SELECT sec.section_id, v.field_name, v.gui_name, v.pos, true
FROM sec CROSS JOIN (VALUES
  ('item_retail_item',        'Retail Item',            1),
  ('item_allow_sales',        'Allow Sales',            2),
  ('item_allow_loading',      'Allow Loading',          3),
  ('item_damagable_product',  'Damagable Product',      4),
  ('item_allow_neg_stock',    'Allow Negative Stock',   5),
  ('item_allow_promo',        'Allow Promo',            6),
  ('item_price_list',         'Price List',             7),
  ('item_allow_sales_return', 'Allow Sales Return',     8),
  ('item_allow_freight',      'Allow Freight',          9),
  ('item_allow_negative_so',  'Allow Negative SO',     11),
  ('item_allow_loyalty',      'Allow Loyalty',         12),
  ('item_is_batch_based',     'Batch Based',           13),
  ('item_allow_purchase',     'Allow Purchase',        14),
  ('item_is_demand',          'Is Demand',             16),
  ('item_has_offer',          'Has Offer',             17),
  ('item_barcode_sticker',    'Barcode Sticker',       18),
  ('item_is_service',         'Service Item',          19),
  ('item_allow_po',           'Allow PO',              20),
  ('item_is_expiry_item',     'Expiry Item',           22),
  ('item_random_stock',       'Random Stock',          23),
  ('item_allow_so',           'Allow SO',              24),
  ('item_weigh_scale',        'Weigh Scale',           25),
  ('item_expiry_days',        'Expiry Days',           26),
  ('item_intimate_before_days','Intimate Before Days', 27),
  -- kit phase 1 A (migration 20261129100000_kit_p1_made_from): the Made from tab and Scrap fields
  ('item_stock_policy',       'Stock policy',          28),
  ('item_is_pack_of_input',   'A pack of its input',   29),
  ('item_packing_charge',     'Packing charge',        30),
  ('item_food_type',          'Food type',             31),
  ('item_label_note',         'Label note',            32),
  ('item_is_scrap',           'Scrap',                 33),
  ('item_scrap_rate',         'Scrap rate',            34),
  ('item_scrap_of_item_id',   'Scrap of',              35)
) AS v(field_name, gui_name, pos)
WHERE NOT EXISTS (
  SELECT 1 FROM fixed.form_field f
  WHERE f.field_section_id = sec.section_id AND f.field_name = v.field_name
);

-- ── Desktop "attributes" section (Qt item card): Made from fields ──────────
-- Same rows as migration 20261129100000_kit_p1_made_from; skipped where the section is absent.
-- Its three Scrap fields (31-33 there) live in 'sticker_expiry_scrap' since 20261201150000: the block below.
WITH sec AS (
  SELECT section_id FROM fixed.form_section
  WHERE section_menu_id = 29 AND section_name = 'attributes' AND section_platform = 'Desktop'
)
INSERT INTO fixed.form_field (field_section_id, field_name, field_gui_name, field_secondary_text, field_position, field_visibility, field_created_by)
SELECT sec.section_id, v.field_name, v.gui_name, '', v.pos, true, 'system'
FROM sec CROSS JOIN (VALUES
  ('item_stock_policy',       'Stock policy',          26),
  ('item_is_pack_of_input',   'A pack of its input',   27),
  ('item_packing_charge',     'Packing charge',        28),
  ('item_food_type',          'Food type',             29),
  ('item_label_note',         'Label note',            30)
) AS v(field_name, gui_name, pos)
WHERE NOT EXISTS (
  SELECT 1 FROM fixed.form_field f
  WHERE f.field_section_id = sec.section_id AND f.field_name = v.field_name
);

-- ── Desktop "sticker_expiry_scrap" section (Qt item card) ───────────────────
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

-- ── Desktop "sticker_expiry_scrap" section: Count with weight (meat shop step 1) ──
-- Same rows as migration 20261223130000_meat_shop_step1_setup: added by NAME where menu 29 has no Desktop
-- row of that name yet, visible, ids from the sequence. Skipped where the section is absent. A row that
-- exists (shown or hidden by the site) is left as it is.
WITH sec AS (
  SELECT section_id FROM fixed.form_section
  WHERE section_menu_id = 29 AND section_name = 'sticker_expiry_scrap' AND section_platform = 'Desktop'
  ORDER BY section_id LIMIT 1
)
INSERT INTO fixed.form_field (field_section_id, field_name, field_gui_name, field_secondary_text, field_position, field_visibility, field_created_by)
SELECT sec.section_id, v.field_name, v.gui_name, '', v.pos, true, 'system'
FROM sec CROSS JOIN (VALUES
  ('item_count_with_weight', 'Count with weight',  9),
  ('item_count_unit_id',     'Count unit',         10),
  ('item_count_min_kg',      'Kg per bird from',   11),
  ('item_count_max_kg',      'Kg per bird to',     12)
) AS v(field_name, gui_name, pos)
WHERE NOT EXISTS (
  SELECT 1 FROM fixed.form_field f
  JOIN fixed.form_section s ON s.section_id = f.field_section_id
  WHERE s.section_menu_id = 29 AND s.section_platform = 'Desktop' AND f.field_name = v.field_name
);

-- ── Inventory & Notes fields ────────────────────────────────────────────────
WITH sec AS (
  SELECT section_id FROM fixed.form_section
  WHERE section_menu_id = 29 AND section_name = 'Inventory& notes' AND section_platform = 'Web' LIMIT 1
)
INSERT INTO fixed.form_field (field_section_id, field_name, field_gui_name, field_position, field_visibility)
SELECT sec.section_id, v.field_name, v.gui_name, v.pos, true
FROM sec CROSS JOIN (VALUES
  ('item_sort_order',       'Sort Order',       1),
  ('item_storage_location', 'Storage Location', 2),
  ('item_image_url',        'Image URL',        3),
  ('item_photo_file',       'Photo File',       4),
  ('item_notes',            'Notes',            5)
) AS v(field_name, gui_name, pos)
WHERE NOT EXISTS (
  SELECT 1 FROM fixed.form_field f
  WHERE f.field_section_id = sec.section_id AND f.field_name = v.field_name
);

COMMIT;
