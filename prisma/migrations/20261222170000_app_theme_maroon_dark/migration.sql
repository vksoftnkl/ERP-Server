-- ═══════════════════════════════════════════════════════════════════════════
--  The MAROON DARK theme row                                       2026-12-22
--
--  Built 14-12 as part 2 of the v75 theme migration, which never went into
--  this folder (v75 was published through the API = template text only), so
--  no database has the row. The template (v81) already holds its rules:
--  MenuWindow[nexBase="DARK"]. This adds the theme row only; the template,
--  the other themes and every company's chosen theme are not touched.
--  Inserted only when no live theme is named MAROON DARK (any case: ux_thm_name). Not the default,
--  no company is moved to it: a company picks it on Company Master. A FIXED id, 4 (like MAROON 1 /
--  YELLOW 2 / BLUE 3): app_theme_master syncs HQ <-> site, so every server must give MAROON DARK the
--  same id, never its own serial number. The sequence is then caught up (never lowered) - the
--  20260930190100 resync, again - so a later theme never collides with 4.
DO $thm$
DECLARE
    v_seq  text;
    v_next bigint;
    v_id   integer;
BEGIN
    IF to_regclass('public.app_theme_master') IS NULL THEN
        RAISE NOTICE 'MAROON DARK: no app_theme_master table, MAROON DARK not added';
        RETURN;
    END IF;

    IF EXISTS (SELECT 1 FROM public.app_theme_master
                WHERE lower(thm_name) = lower('MAROON DARK') AND thm_is_deleted = false) THEN
        RAISE NOTICE 'MAROON DARK: a theme named MAROON DARK is already there, left alone';
        RETURN;
    END IF;

    IF EXISTS (SELECT 1 FROM public.app_theme_master WHERE thm_id = 4) THEN
        RAISE WARNING 'MAROON DARK: thm_id 4 is taken by another theme, MAROON DARK not added';
        RETURN;
    END IF;

    BEGIN
        INSERT INTO public.app_theme_master
               (thm_id, thm_name, thm_base, thm_tokens, thm_is_active, thm_is_deleted, thm_is_default, thm_remarks, thm_created_by)
        VALUES (4, 'MAROON DARK', 'DARK', $tok${"primary": "#5C0A0F", "primary.hover": "#440709", "on.primary": "#FFFFFF", "surface": "#FFFFFF", "surface.alt": "#F3F1F1", "text": "#111827", "text.muted": "#6B7280", "border": "#E4DEDE", "focus": "#2563EB", "title.bg": "#5C0A0F", "title.fg": "#FFFFFF", "menu.bg": "#3D0609", "menu.fg": "#FFFFFF", "table.header.bg": "#F2E4E5", "table.header.fg": "#5C0A0F", "table.row": "#FFFFFF", "table.row.alt": "#FBF6F6", "table.row.hover": "#F8FBFF", "table.selected": "#E6C3C6", "table.selected.fg": "#111827", "table.txn.selected": "#B9D8DF", "table.checked": "#98FB98", "table.free": "#FFF4D6", "danger": "#C01C28", "danger.bg": "#FECACA", "warning": "#92400E", "warning.bg": "#FEF3C7", "success": "#15803D", "success.bg": "#DCFCE7", "info": "#2563EB", "info.bg": "#EFF6FF", "rate.below": "#C62828", "rate.above": "#2E7D32", "primary.soft": "#F3E2E3", "primary.softer": "#FBF3F4", "primary.soft.border": "#E5C4C7", "primary.pressed.bg": "#EFDCDD", "primary.pressed.border": "#CFA4A8"}$tok$::jsonb, true, false, false,
                'A deeper maroon; the top bar and the status bar take menu.bg / menu.fg (thm_base DARK)', 'SYSTEM')
        RETURNING thm_id INTO v_id;
        v_seq := pg_get_serial_sequence('public.app_theme_master', 'thm_id');
        IF v_seq IS NOT NULL THEN
            EXECUTE format('SELECT CASE WHEN is_called THEN last_value + 1 ELSE last_value END FROM %s', v_seq)
               INTO v_next;
            PERFORM setval(v_seq,
                           GREATEST(COALESCE((SELECT max(thm_id) FROM public.app_theme_master), 0) + 1, v_next),
                           false);
        END IF;
        RAISE NOTICE 'MAROON DARK: MAROON DARK added (thm_id %)', v_id;
    EXCEPTION WHEN others THEN
        RAISE WARNING 'MAROON DARK: MAROON DARK not added (%: %)', SQLSTATE, SQLERRM;
    END;
END $thm$;
