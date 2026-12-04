-- ═══════════════════════════════════════════════════════════════════════════
--  Transaction date rule + PC / server clock: P0 database side    2026-12-04
--  Folder: prisma/migrations/20261204100000_txn_date_rule_p0/ (share copy:
--  Shared/Prathap/admin/sql/20261204100000_txn_date_rule_p0.sql).
--
--  Plan of record: Shared/Prathap/admin/txn-date-rule/
--  plan-txn-date-rule-2026-12-03.md REV 2.1 (approved 03/12/2026), section 3.1
--  (this file), 4.5 (the wording rows, in prisma/seed/Error_Messages.json), 8 P0.
--  Sorts after 20261203130000_new_database_alignment (DEV-v1 b58f6f22), which
--  is applied on dev and is not edited. Every id and name below was read from
--  the live dev DB on 2026-12-04: menu 312 is free (max 310; 311 is held by
--  the bug-capture draft), db_table_master 316 / 317 are free (313-315 held by
--  bug capture), SYSTEM setting sort orders 40-42 are free, the three setting
--  keys, the two tables and user_master.usr_back_date_days do not exist.
--
--   0 · guard: menu 312, db_table_master 316 / 317, the two tables, their
--       index names, user_master.usr_back_date_days or the three setting keys
--       already there with another meaning stops the migration.
--   1 · public.user_master.usr_back_date_days smallint NULL (decision 2): with
--       usr_edit_date ("Change date") at most this many days before today;
--       NULL = no day limit. ck_usr_back_date_days 0 ... 999 (= the server's
--       USER_BACK_DATE_DAYS_INVALID check, so a synced row always passes it).
--   2 · public.server_clock_mark (decision 18): the server clock high-water
--       mark, one row (scm_key 'SITE'). Site-local: no sync column, no sync
--       triggers; every site's vknex-dbsync gets public.server_clock_mark
--       APPENDED to its SYNC_EXCLUDE (rollout, decision 67). The row is
--       inserted here (source MIGRATION) so the first login finds one.
--       scm_last_source MIGRATION | LOGIN | SAVE | RESET is checked in code.
--   3 · public.clock_event (decisions 18, 19): the clock log, written on SITE
--       servers only. uuid v7 PK, no UNIQUE, no CHECK on cke_kind
--       (PC_LOGIN | PC_SAVE | INTERNET | SERVER_BEHIND | MARK_RESET) or
--       cke_action (REFUSED | WARNED | ALLOWED | DONE): a newer site syncing
--       into an older live DB must never fail one. cke_device_id = the
--       resolved dev_id.
--   3b· clock_event sync triggers + pending index (decision 46; house pattern
--       20261117100000 6d): zz_sync_mark_dirty BEFORE UPDATE,
--       zz_sync_log_delete AFTER DELETE (pk cke_id, no year key),
--       ix_sync_pending_clock_event (cke_id) WHERE cke_sync_date IS NULL.
--       The EXISTING sync functions, no business trigger. Skipped with a
--       NOTICE where public.fn_sync_mark_dirty() / fn_sync_log_delete() are
--       absent (the VPS: cloud sync is local-only).
--   4 · settings (GLOBAL = one value per server), module SYSTEM, group Clock,
--       sort 40 / 41 / 42: system.clock_check TEXT WARN (OFF / WARN / BLOCK,
--       decision 12), system.clock_limit_minutes INT 10 (1 ... 120,
--       decision 8), system.clock_internet_check BOOL true (decision 13).
--       No seed file holds settings: this migration is their copy.
--   5 · menu 312 "Start New Year" under 7 Settings at 15.00 (between 56
--       Company 10.00 and 191 Branches 20.00), visible, active, verbs
--       {VIEW,CREATE} (decision 30: its own right; POST
--       /fiscal-years/start-next needs CREATE). No user_menus rows: the admin
--       ticks it per user (rule 11-20). Parent 7 absent (a new database: the
--       seeds run after the migrations) = skipped; Menu_Master.sql carries
--       the row (decision 60, the 20261202130000_grn_pending 1 pattern).
--   6 · db_table_master 316 server_clock_mark (SYSTEM / SYSTEM, EDITABLE, no
--       sync column) and 317 clock_event (LOG / SYSTEM, APPEND_ONLY, 365
--       days, sync column cke_sync_date). Db_Table_Master.sql carries the
--       same rows and owns them (its ON CONFLICT DO UPDATE); here ON
--       CONFLICT DO NOTHING.
--
--  Not here: no function, no business trigger, no partition (neither table
--  is partitioned, nothing for ensure_acc_year_partitions), no grid, ui_table
--  or dropdown (decision 24). sales.backdate_mode is retired in P2-4, not
--  here. Partial indexes (ix_sync_pending_clock_event) and the CHECK are
--  DB-only, invisible to Prisma.
--  Offline (plan 3.1): user_master is a two-way MASTER; its CHECK equals the
--  server validation. server_clock_mark never leaves the site. clock_event has
--  no UNIQUE and no CHECK. Menu 312 is a fixed id, the same on every DB.
--  Seed files carrying the same rows: Menu_Master.sql (312 + its verbs),
--  Db_Table_Master.sql (316, 317). Wording: Error_Messages.json 2026-12-04.1.
--  New database (never seeded): every insert that needs a seeded row is
--  guarded (menu 312 on parent 7); the rest needs no seeded row.
--  LOCKING: ALTER TABLE user_master ADD COLUMN (no default, metadata only)
--  takes a short ACCESS EXCLUSIVE lock; lock_timeout 10s, so a long reader
--  (vknex-dbsync) makes the migration give up and roll back instead of
--  queueing every login behind it.
--  Re-runnable: applied twice in one transaction the second run changes
--  nothing; run after the boot seeds it changes nothing they did not.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';

-- ── 0 · guard: ids and names must be free or already ours ─────────────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('menu %s is "%s" under %s', m.menu_id, m.menu_name, m.menu_parent) AS x
          FROM fixed.menu_master m
         WHERE m.menu_id = 312
           AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('Start New Year'::varchar, 7)
        UNION ALL
        SELECT format('db_table_master %s is %s.%s', d.dtm_id, d.dtm_schema, d.dtm_table)
          FROM public.db_table_master d
          JOIN (VALUES (316, 'public'::text, 'server_clock_mark'::text),
                       (317, 'public', 'clock_event')) v(id, sch, tbl)
            ON v.id = d.dtm_id OR (d.dtm_schema::text = v.sch AND d.dtm_table::text = v.tbl)
         WHERE (d.dtm_id, d.dtm_schema::text, d.dtm_table::text) IS DISTINCT FROM (v.id, v.sch, v.tbl)
        UNION ALL
        SELECT format('table public.%s exists without column %s %s', v.tbl, v.col, v.typ)
          FROM (VALUES ('server_clock_mark'::text, 'scm_key'::text, 'character varying(20)'::text),
                       ('server_clock_mark', 'scm_last_seen_at', 'timestamp with time zone'),
                       ('clock_event', 'cke_kind', 'character varying(20)'),
                       ('clock_event', 'cke_server_time', 'timestamp with time zone'),
                       ('clock_event', 'cke_sync_date', 'timestamp with time zone')) v(tbl, col, typ)
         WHERE to_regclass(format('public.%I', v.tbl)) IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                            WHERE a.attrelid = to_regclass(format('public.%I', v.tbl))
                              AND a.attname = v.col AND a.attnum > 0 AND NOT a.attisdropped
                              AND format_type(a.atttypid, a.atttypmod) = v.typ)
        UNION ALL
        SELECT format('index public.%s is on %s', i.indexrelid::regclass, i.indrelid::regclass)
          FROM pg_index i
          JOIN pg_class c ON c.oid = i.indexrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
          JOIN (VALUES ('uq_server_clock_mark_key'::text, 'server_clock_mark'::text),
                       ('ix_clock_event_time', 'clock_event'),
                       ('ix_sync_pending_clock_event', 'clock_event')) v(idx, tbl)
            ON c.relname = v.idx
         WHERE i.indrelid IS DISTINCT FROM to_regclass(format('public.%I', v.tbl))
        UNION ALL
        SELECT format('user_master.usr_back_date_days is %s', format_type(a.atttypid, a.atttypmod))
          FROM pg_attribute a
         WHERE a.attrelid = 'public.user_master'::regclass
           AND a.attname = 'usr_back_date_days' AND a.attnum > 0 AND NOT a.attisdropped
           AND format_type(a.atttypid, a.atttypmod) <> 'smallint'
        UNION ALL
        SELECT format('constraint ck_usr_back_date_days is %s', pg_get_constraintdef(k.oid))
          FROM pg_constraint k
         WHERE k.conrelid = 'public.user_master'::regclass
           AND k.conname = 'ck_usr_back_date_days'
           AND pg_get_constraintdef(k.oid) NOT LIKE '%usr_back_date_days%'
        UNION ALL
        SELECT format('setting %s (%s, %s)', s.asd_key, s.asd_data_type, s.asd_max_scope)
          FROM public.app_setting_def s
          JOIN (VALUES ('system.clock_check'::text, 'TEXT'::text),
                       ('system.clock_limit_minutes', 'INT'),
                       ('system.clock_internet_check', 'BOOL')) v(k, t)
            ON v.k = s.asd_key::text
         WHERE (s.asd_data_type::text, s.asd_max_scope::text) IS DISTINCT FROM (v.t, 'GLOBAL')
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Txn date rule P0: ids or names already taken: %. Pick free ones here, in the seed files and in the server / Qt code.', v_clash;
    END IF;
END $$;

-- ── 1 · per-user back-date days (decision 2) ──────────────────────────────
ALTER TABLE public.user_master ADD COLUMN IF NOT EXISTS usr_back_date_days smallint NULL;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'public.user_master'::regclass
                      AND conname = 'ck_usr_back_date_days') THEN
        ALTER TABLE public.user_master ADD CONSTRAINT ck_usr_back_date_days
            CHECK (usr_back_date_days IS NULL OR usr_back_date_days BETWEEN 0 AND 999);
    END IF;
END $$;

COMMENT ON COLUMN public.user_master.usr_back_date_days IS
  'With usr_edit_date: at most this many days before today. NULL = no day limit (down to the books lock / books-begin date). Read only with usr_edit_date; saved as NULL when the tick is off.';

-- ── 2 · the server clock high-water mark (decision 18) ────────────────────
CREATE TABLE IF NOT EXISTS public.server_clock_mark (
  scm_id           uuid        NOT NULL DEFAULT uuidv7(),
  scm_key          varchar(20) NOT NULL DEFAULT 'SITE',
  scm_last_seen_at timestamptz NOT NULL DEFAULT now(),
  scm_last_source  varchar(10) NULL,
  scm_reset_on     timestamptz NULL,
  scm_reset_by     uuid        NULL,
  scm_created_on   timestamptz NOT NULL DEFAULT now(),
  scm_modified_on  timestamptz NULL,
  CONSTRAINT pk_server_clock_mark PRIMARY KEY (scm_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_server_clock_mark_key ON public.server_clock_mark (scm_key);

INSERT INTO public.server_clock_mark (scm_key, scm_last_seen_at, scm_last_source)
VALUES ('SITE', now(), 'MIGRATION')
ON CONFLICT DO NOTHING;

-- ── 3 · the clock log (decisions 18, 19) ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.clock_event (
  cke_id           uuid         NOT NULL DEFAULT uuidv7(),
  cke_kind         varchar(20)  NOT NULL,
  cke_action       varchar(10)  NOT NULL,
  cke_mode         varchar(5)   NULL,
  cke_user_id      uuid         NULL,
  cke_login_name   varchar(100) NULL,
  cke_device_id    uuid         NULL,
  cke_company_id   uuid         NULL,
  cke_branch_id    uuid         NULL,
  cke_server_time  timestamptz  NOT NULL DEFAULT now(),
  cke_other_time   timestamptz  NULL,
  cke_skew_seconds integer      NULL,
  cke_route        varchar(200) NULL,
  cke_reason       text         NULL,
  cke_sync_date    timestamptz  NULL,
  cke_created_on   timestamptz  NOT NULL DEFAULT now(),
  cke_created_by   text         NULL,
  CONSTRAINT pk_clock_event PRIMARY KEY (cke_id)
);
CREATE INDEX IF NOT EXISTS ix_clock_event_time ON public.clock_event (cke_server_time DESC);

-- ── 3b · clock_event sync triggers + pending index (decision 46) ──────────
-- What public.sync_install_triggers() does per table (house pattern
-- 20261117100000 6d). Skipped where the sync functions are absent.
DO $sync$
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL
       OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'txn date rule P0: sync functions absent, clock_event sync triggers skipped';
        RETURN;
    END IF;
    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON public.clock_event
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('cke_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON public.clock_event
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('public', 'clock_event', 'cke_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_clock_event ON public.clock_event (cke_id)
        WHERE cke_sync_date IS NULL;
END $sync$;

-- ── 4 · settings (GLOBAL = one value per server; decisions 8, 12, 13) ─────
INSERT INTO public.app_setting_def
  (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
   asd_min_value, asd_max_value, asd_max_scope, asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES
 ('system.clock_check', 'SYSTEM', 'Clock', 'TEXT', 'WARN', '["OFF","WARN","BLOCK"]'::jsonb, NULL, NULL, 'GLOBAL',
  'PC / server clock check',
  'Compares the PC clock with the server at login and on every save, and the server clock with the last saved entry. OFF = no check. WARN = written to the clock log only. BLOCK = refused. Start on WARN for the first week, then BLOCK.',
  40, 'system'),
 ('system.clock_limit_minutes', 'SYSTEM', 'Clock', 'INT', '10', NULL, 1, 120, 'GLOBAL',
  'Allowed clock difference (minutes)', 'A clock further off than this counts as wrong.', 41, 'system'),
 ('system.clock_internet_check', 'SYSTEM', 'Clock', 'BOOL', 'true', NULL, NULL, NULL, 'GLOBAL',
  'Check the shop server''s clock against internet time at login',
  'For a one-PC shop, where the PC and the server share one clock. Needs CLOCK_INTERNET_URL on the server. No answer = skipped. A certificate-date error = asked once more without the certificate check, and that time is compared.',
  42, 'system')
ON CONFLICT (asd_key) DO NOTHING;

-- ── 5 · menu 312 Start New Year (decisions 30, 60) ────────────────────────
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 312, 7, 'Start New Year', NULL, true, 15.00, true, false, '{VIEW,CREATE}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 7)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 312);
SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));

-- ── 6 · registry (Db_Table_Master.sql owns these rows) ────────────────────
INSERT INTO public.db_table_master (dtm_id, dtm_schema, dtm_table, dtm_name, dtm_kind, dtm_module, dtm_col_prefix,
  dtm_menu_id, dtm_write_mode, dtm_retention_days, dtm_description, dtm_is_active, dtm_sync_col)
VALUES
 (316, 'public', 'server_clock_mark', 'Server clock mark', 'SYSTEM', 'SYSTEM', 'scm_', NULL, 'EDITABLE', NULL,
  'One row per site DB: the latest server time seen at login / save. Site-local; excluded from vknex-dbsync.', true, NULL),
 (317, 'public', 'clock_event', 'Clock events', 'LOG', 'SYSTEM', 'cke_', NULL, 'APPEND_ONLY', 365,
  'PC / internet / server clock checks that refused or warned, and SUPER ADMIN clock resets. Written on SITE servers only.',
  true, 'cke_sync_date')
ON CONFLICT (dtm_id) DO NOTHING;
