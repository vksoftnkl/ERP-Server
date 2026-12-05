-- ═══════════════════════════════════════════════════════════════════════════
--  The three seeded themes get the colours the reference database has       2026-12-05
--
--  Found on a new database (vknexerp, user 05-12: "theme is not loaded
--  properly in new db"). Two sets of colours were typed into the reference
--  database (ERP) by hand in October and never written by a migration, so a
--  new database lacks them (the same kind of gap as system.font_capitalization
--  in 20261203130000_new_database_alignment):
--
--  1. The v2 brand tints (primary.soft / .softer / .soft.border /
--     .pressed.bg / .pressed.border; plan-app-theme-template.md §3.1). The
--     template uses them ~100 times (hover, pressed, focus-row, chip and
--     tile backgrounds). The client fills a missing key from its compiled
--     MAROON defaults (theme_tokens.h), so on a YELLOW or BLUE company the
--     buttons were amber / blue with maroon-pink hovers and highlights.
--     Added to MAROON (1), YELLOW (2) and BLUE (3) when missing — a key the
--     row already has is kept (an edited theme is never overwritten).
--
--  2. MAROON's five grid colours. 20260930190000_app_theme_tokens took them
--     from theme.h (grey header, blue selection); the screens and the
--     client's defaults use the maroon set below, which the reference
--     database has had since 2026-10-07. Changed only while a value is still
--     the 09-30 stock value, key by key.
--
--  Values are the reference database's rows as of 2026-12-05. Idempotent: a
--  database that already has them (the reference one) is not touched.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. The brand tints, per seeded theme
WITH ref(thm_id, tints) AS (
    VALUES
      (1, $j${"primary.soft": "#F8E8E8", "primary.softer": "#FFF7F7", "primary.soft.border": "#F1CFCF",
              "primary.pressed.bg": "#F4E7E7", "primary.pressed.border": "#D9B3B3"}$j$::jsonb),
      (2, $j${"primary.soft": "#FEF3E2", "primary.softer": "#FFFAF0", "primary.soft.border": "#F5D9A8",
              "primary.pressed.bg": "#FBEBCF", "primary.pressed.border": "#E8C07A"}$j$::jsonb),
      (3, $j${"primary.soft": "#E8EEFC", "primary.softer": "#F5F8FF", "primary.soft.border": "#C7D7F5",
              "primary.pressed.bg": "#DCE6FA", "primary.pressed.border": "#A9BFEA"}$j$::jsonb)
)
UPDATE public.app_theme_master t
   SET thm_tokens      = r.tints || t.thm_tokens,          -- right side wins: the row's own keys stay
       thm_modified_on = CURRENT_TIMESTAMP,
       thm_modified_by = 'SYSTEM'
  FROM ref r
 WHERE t.thm_id = r.thm_id
   AND t.thm_is_deleted = false
   AND t.thm_tokens <> '{}'::jsonb
   AND NOT (t.thm_tokens ?& ARRAY['primary.soft', 'primary.softer', 'primary.soft.border',
                                  'primary.pressed.bg', 'primary.pressed.border']);

-- 2. MAROON's grid colours, each only while it is still the 09-30 stock value
WITH stock(k, old_v, new_v) AS (
    VALUES
      ('table.header.bg',   '#DDDDDD', '#EEF1F5'),
      ('table.header.fg',   '#000000', '#8B1A1A'),
      ('table.row.alt',     '#F5F5F5', '#FFFBFA'),
      ('table.selected',    '#0078D7', '#E8C4C4'),
      ('table.selected.fg', '#FFFFFF', '#111827')
),
fix AS (
    SELECT t.thm_id, jsonb_object_agg(s.k, s.new_v) AS patch
      FROM public.app_theme_master t
      JOIN stock s ON upper(t.thm_tokens ->> s.k) = s.old_v
     WHERE t.thm_id = 1
       AND t.thm_name = 'MAROON'
       AND t.thm_is_deleted = false
     GROUP BY t.thm_id
)
UPDATE public.app_theme_master t
   SET thm_tokens      = t.thm_tokens || f.patch,
       thm_modified_on = CURRENT_TIMESTAMP,
       thm_modified_by = 'SYSTEM'
  FROM fix f
 WHERE t.thm_id = f.thm_id;
