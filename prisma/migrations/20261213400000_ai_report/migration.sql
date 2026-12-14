-- ═══════════════════════════════════════════════════════════════════════════
--  Ask NexERP (menu 315): P0 database side                       2026-12-13
--  Folder: prisma/migrations/20261213400000_ai_report/ (share copy:
--  Shared/Prathap/admin/sql/20261213400000_ai_report.sql).
--
--  Plan of record: Shared/Prathap/admin/ai-assistant/plan-ask-nexerp-2026-12-13.md
--  rev 1, section 3 (3.1-3.8) and 11; the owner answered Q1-Q18 with the
--  recommended answers on 13/12/2026 and said go. Mockup ask_nexerp_mockup_v2.png.
--  Sorts after 20261213300000_bug_log_grid_widths (applied on dev, not edited).
--  Read from the live dev DB on 2026-12-13: menu 315 is free (max 314; under
--  6 Reports: Audit Logs 106 at 1.00 hidden, Bug Log 311 at 1.10, nothing
--  below 1.00), no menu named like "ask"; grids 236 / 237 free (max 235);
--  db_table_master 1501 / 1502 free (max 1403), prefixes ail_ / asr_ unused;
--  no ai.* setting, no AIR_ error code, no ai_ table; one live VKPOS user;
--  public.companys(comp_id), public.branch_master(br_id), public.user_master
--  (usr_display_name blank on 795 of 1475 rows, hence the login-name fallback
--  in grid 237); uuidv7() is PostgreSQL 18's own.
--
--   0 · clash check: menu 315, grids 236 / 237, their pinned column uuids,
--       db_table_master 1501 / 1502 held by something else are REPORTED with a
--       NOTICE (plan 3.8: this migration never RAISEs); every insert below is
--       guarded on "free or already ours", so a clash only skips that insert.
--   1 · audit.ai_ask_log (LOG, written only by the server): one row per Ask
--       NexERP question, follow-up, re-run or saved-report run; the question,
--       the AI's SQL (never the rows), counts, times, tokens, cost, outcome.
--       CHECKs read their own row only (ck_ail_kind, ck_ail_state,
--       ck_ail_outcome, ck_ail_tokens, ck_ail_cost). No UNIQUE besides the
--       uuid v7 key (one RUNNING ask per user is the app's 409). FKs
--       fk_ail_company / fk_ail_branch (ON UPDATE CASCADE ON DELETE RESTRICT,
--       the house pattern); ail_followup_of / ail_saved_report_id / ail_user_id
--       have none (plan 3.1: app-checked, sync order). Indexes:
--       ix_ail_company_day (ail_company_id, ail_day) WHERE ail_ai_called (the
--       daily caps), ix_ail_user_recent (ail_user_id, ail_company_id,
--       ail_asked_on DESC) (Recent, grid 236). ail_stop_reason is varchar(40),
--       not the plan's 20: the API's stop reasons include
--       'model_context_window_exceeded' (29 characters).
--   1b· ai_ask_log sync triggers + pending index (house pattern
--       20261213200000 1b; Q16 = pushed to the cloud like bug_log):
--       zz_sync_mark_dirty BEFORE UPDATE, zz_sync_log_delete AFTER DELETE,
--       ix_sync_pending_ai_ask_log (ail_id) WHERE ail_sync_date IS NULL. The
--       EXISTING sync functions, no business trigger; skipped with a NOTICE
--       where they are absent (the VPS: cloud sync is local-only).
--   2 · public.ai_saved_report (METADATA, edited from the screen): a question
--       and its checked SQL, re-run with no AI. ck_asr_name (btrim <> ''); FK
--       fk_asr_company; ix_asr_company (asr_company_id, asr_name) WHERE NOT
--       asr_is_deleted. NO UNIQUE on the name: two offline branches may both
--       save "Daily sales" (the server warns, 409 AIR_REPORT_NAME_TAKEN).
--   2b· ai_saved_report sync triggers + pending index (same pattern).
--   3 · menu 315 "Ask NexERP" under 6 Reports at 0.50 (the first item, Q13),
--       visible, active, no separator, verbs {VIEW,CREATE,EDIT,DELETE,EXPORT}
--       (decision 20 / Q5: VIEW opens the page, runs saved reports and the
--       user's own past questions; CREATE asks the AI and saves a report; EDIT
--       renames one; DELETE deletes one; EXPORT is Excel / Copy). Parent 6
--       absent (a new database: the seeds run after the migrations) = skipped;
--       Menu_Master.sql carries the row and its verbs. The sequence moves past
--       the highest id (never back).
--   4 · VKPOS grant (plan 3.4, for the tests; as 20261209130000 2): one
--       user_menus row for each live user whose login is exactly VKPOS, view +
--       create + edit + delete + export, visible, print and the posting flags
--       false, created by VKPOS's own usr_id. Skipped when VKPOS is absent, when
--       menu 315 is not "Ask NexERP", and when VKPOS already has a 315 row, live
--       or deleted (a deleted row is an admin's untick). Every other user gets
--       nothing: the admin ticks each right (rule 11-20). Asking stays off
--       anyway until ai.ask_enabled is switched on for the company.
--   5 · grids 236 AI ASK - RECENT QUESTIONS (8 columns, 4 shown) and 237 AI
--       ASK - SAVED REPORTS (7 columns, 3 shown), pinned column uuids
--       01a2129c-2360-7000-8000-000000236001 ... and ...2370-...237001 ....
--       Run by the module's own routes (decision 12), like grid 235. Tokens
--       (compared as text, never cast): 236 icompany_id + iuser_id (the login,
--       bound by the server), 237 icompany_id. Search = the flagged column
--       (question / name). Times as IST 12-hour text (asked_on_text,
--       saved_on_text); the hidden sort keys asked_on / saved_on are IST ISO
--       text with microseconds (sortable as text, never a UTC instant). Grid SQL
--       holds no comment marker, no ';', no write word, no top-level WITH.
--   6 · public.app_setting_def: 9 rows, module AI, group Ask NexERP (plan 3.6,
--       Q7): ai.ask_enabled false (COMPANY), ai.daily_questions_company 100
--       (0-5000, COMPANY), ai.daily_questions_user 30 (0-1000, USER),
--       ai.daily_cost_limit_usd 5 (0-500, COMPANY), ai.show_query true
--       (COMPANY), ai.branch_scope COMPANY | LOGIN_BRANCH (COMPANY),
--       ai.row_cap 2000 (100-10000, GLOBAL), ai.query_timeout_seconds 10
--       (2-60, GLOBAL), ai.effort medium | low | high (GLOBAL). ON CONFLICT
--       (asd_key) DO NOTHING (ux_app_setting_def_key). No seed file holds
--       settings: this migration is their copy.
--   7 · db_table_master 1501 ai_ask_log (LOG / AI, DERIVED, 365 days, sync
--       column ail_sync_date, menu 315) and 1502 ai_saved_report (METADATA /
--       AI, EDITABLE, sync column asr_sync_date, menu 315): the new 15xx AI
--       block. Db_Table_Master.sql carries the same rows and owns them (its ON
--       CONFLICT DO UPDATE); here ON CONFLICT DO NOTHING.
--
--  Not here: no function, no business trigger, no view (plan 3 / Q15: the
--  report views are server code), no partition (neither table is a
--  transaction table: nothing for ensure_acc_year_partitions), no ui_table, no
--  dropdown. No wording rows: the AIR_ codes live in Error_Messages.json
--  2026-12-13.6 and load with `npm run seed:run -- --only=error-messages` at
--  the apply (the seed owns fixed.error_message and its catalogue version, as
--  for Bug Log). Partial indexes and the CHECKs are DB-only, invisible to
--  Prisma (prisma/ai/aiReport.prisma).
--  Offline: uuid v7 keys, nothing numbered, no UNIQUE two branches could both
--  break, every CHECK reads its own row; daily caps are counted from this
--  server's own log rows (decision 17).
--  Seed files carrying the same rows: Menu_Master.sql (315 + its verbs),
--  Grid_Details.sql (236, 237), Grid_Columns.sql (236, 237),
--  Db_Table_Master.sql (1501, 1502). Bug_Checks.sql: no change (no
--  transaction form, no posting; rule 12-03 checked).
--  LOCKING: two new tables and INSERTs only; lock_timeout 10s anyway, so an
--  unexpected lock makes the migration give up and roll back.
--  Re-runnable: applied twice in one transaction the second run changes
--  nothing; run after the boot seeds it changes nothing they did not.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';

-- ── 0 · clash check (NOTICE only; the guarded inserts below skip a clash) ──
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('menu %s is "%s" under %s', m.menu_id, m.menu_name, m.menu_parent) AS x
          FROM fixed.menu_master m
         WHERE m.menu_id = 315
           AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('Ask NexERP'::varchar, 6)
        UNION ALL
        SELECT format('menu %s is also named "Ask NexERP"', m.menu_id)
          FROM fixed.menu_master m
         WHERE m.menu_name = 'Ask NexERP' AND m.menu_id <> 315
        UNION ALL
        SELECT format('grid %s is "%s"', g.grid_id, g.grid_name)
          FROM fixed.grid_details g
          JOIN (VALUES (236::bigint, 'AI ASK - RECENT QUESTIONS'::text),
                       (237, 'AI ASK - SAVED REPORTS')) v(id, name) ON v.id = g.grid_id
         WHERE g.grid_name IS DISTINCT FROM v.name
        UNION ALL
        SELECT format('grid column %s belongs to grid %s', c.grid_column_id, c.grid_id)
          FROM fixed.grid_columns c
         WHERE (c.grid_column_id::text LIKE '01a2129c-2360-7000-8000-000000236%' AND c.grid_id <> 236)
            OR (c.grid_column_id::text LIKE '01a2129c-2370-7000-8000-000000237%' AND c.grid_id <> 237)
        UNION ALL
        SELECT format('db_table_master %s is %s.%s', d.dtm_id, d.dtm_schema, d.dtm_table)
          FROM public.db_table_master d
          JOIN (VALUES (1501, 'audit'::text, 'ai_ask_log'::text),
                       (1502, 'public', 'ai_saved_report')) v(id, sch, tbl)
            ON v.id = d.dtm_id OR (d.dtm_schema::text = v.sch AND d.dtm_table::text = v.tbl)
         WHERE (d.dtm_id, d.dtm_schema::text, d.dtm_table::text) IS DISTINCT FROM (v.id, v.sch, v.tbl)
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE NOTICE 'Ask NexERP P0: ids already taken, their inserts are skipped: %', v_clash;
    END IF;
END $$;

-- ── 1 · audit.ai_ask_log ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit.ai_ask_log (
  ail_id                  uuid          NOT NULL DEFAULT uuidv7(),
  ail_company_id          uuid          NOT NULL,
  ail_branch_id           uuid          NULL,
  ail_user_id             uuid          NOT NULL,
  ail_device_id           varchar(250)  NULL,
  ail_kind                varchar(12)   NOT NULL,
  ail_followup_of         uuid          NULL,
  ail_saved_report_id     uuid          NULL,
  ail_question            varchar(500)  NOT NULL,
  ail_state               varchar(10)   NOT NULL DEFAULT 'RUNNING',
  ail_outcome             varchar(14)   NULL,
  ail_error_code          varchar(60)   NULL,
  ail_error_detail        text          NULL,
  ail_title               varchar(200)  NULL,
  ail_counts_text         varchar(500)  NULL,
  ail_reply               text          NULL,
  ail_sql                 text          NULL,
  ail_columns             jsonb         NULL,
  ail_chart               jsonb         NULL,
  ail_catalogue_version   varchar(20)   NOT NULL,
  ail_row_count           integer       NULL,
  ail_truncated           boolean       NOT NULL DEFAULT false,
  ail_retried             boolean       NOT NULL DEFAULT false,
  ail_ai_called           boolean       NOT NULL DEFAULT false,
  ail_model               varchar(60)   NULL,
  ail_fallback_used       boolean       NOT NULL DEFAULT false,
  ail_effort              varchar(10)   NULL,
  ail_stop_reason         varchar(40)   NULL,
  ail_input_tokens        integer       NOT NULL DEFAULT 0,
  ail_cache_write_tokens  integer       NOT NULL DEFAULT 0,
  ail_cache_read_tokens   integer       NOT NULL DEFAULT 0,
  ail_output_tokens       integer       NOT NULL DEFAULT 0,
  ail_cost_usd            numeric(12,6) NOT NULL DEFAULT 0,
  ail_ai_ms               integer       NULL,
  ail_db_ms               integer       NULL,
  ail_total_ms            integer       NULL,
  ail_day                 date          NOT NULL,
  ail_asked_on            timestamptz   NOT NULL DEFAULT now(),
  ail_done_on             timestamptz   NULL,
  ail_sync_date           timestamptz   NULL,
  CONSTRAINT pk_ai_ask_log PRIMARY KEY (ail_id),
  CONSTRAINT fk_ail_company FOREIGN KEY (ail_company_id) REFERENCES public.companys (comp_id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_ail_branch FOREIGN KEY (ail_branch_id) REFERENCES public.branch_master (br_id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_ail_kind CHECK (ail_kind IN ('ASK', 'FOLLOW_UP', 'RERUN', 'SAVED_RUN')),
  CONSTRAINT ck_ail_state CHECK (ail_state IN ('RUNNING', 'DONE', 'FAILED', 'STOPPED')),
  CONSTRAINT ck_ail_outcome CHECK (ail_outcome IS NULL OR ail_outcome IN ('ANSWER', 'CANNOT_ANSWER', 'NEED_DETAIL')),
  CONSTRAINT ck_ail_tokens CHECK (ail_input_tokens >= 0 AND ail_cache_write_tokens >= 0
                                  AND ail_cache_read_tokens >= 0 AND ail_output_tokens >= 0),
  CONSTRAINT ck_ail_cost CHECK (ail_cost_usd >= 0)
);
CREATE INDEX IF NOT EXISTS ix_ail_company_day ON audit.ai_ask_log (ail_company_id, ail_day)
    WHERE ail_ai_called;
CREATE INDEX IF NOT EXISTS ix_ail_user_recent ON audit.ai_ask_log (ail_user_id, ail_company_id, ail_asked_on DESC);

COMMENT ON TABLE audit.ai_ask_log IS
  'Ask NexERP (plan-ask-nexerp-2026-12-13, menu 315): one row per question (ASK), follow-up (FOLLOW_UP), run-again (RERUN) or saved-report run (SAVED_RUN). Holds the question and the AI''s SQL, never the data rows. Written only by the server; the daily caps count today''s ail_ai_called rows of this server. Pushed to the cloud (Q16).';
COMMENT ON COLUMN audit.ai_ask_log.ail_id IS
  'The askId the screen polls with.';
COMMENT ON COLUMN audit.ai_ask_log.ail_followup_of IS
  'The ask this one follows (same thread). No FK: app-checked, and the cloud push writes rows in any order.';
COMMENT ON COLUMN audit.ai_ask_log.ail_question IS
  'The question as typed; for SAVED_RUN the saved report''s name.';
COMMENT ON COLUMN audit.ai_ask_log.ail_error_detail IS
  'Guard reason, Postgres message or SDK error, for the server log only; never shown to the user.';
COMMENT ON COLUMN audit.ai_ask_log.ail_sql IS
  'The AI''s SQL as finally run, in catalogue view names (not the server''s expansion).';
COMMENT ON COLUMN audit.ai_ask_log.ail_ai_called IS
  'True when this row called the AI: it counts against ai.daily_questions_company / _user and ai.daily_cost_limit_usd.';
COMMENT ON COLUMN audit.ai_ask_log.ail_day IS
  'The IST day of ail_asked_on, set by the app; the daily caps count by it.';
COMMENT ON COLUMN audit.ai_ask_log.ail_cost_usd IS
  'US$ for both calls of a retry together, from the token counts and the model''s price.';

-- ── 1b · ai_ask_log sync triggers + pending index ──────────────────────────
-- What public.sync_install_triggers() does per table (house pattern
-- 20261213200000 1b). Skipped where the sync functions are absent.
DO $sync$
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL
       OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'Ask NexERP P0: sync functions absent, ai_ask_log sync triggers skipped';
        RETURN;
    END IF;
    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON audit.ai_ask_log
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('ail_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON audit.ai_ask_log
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('audit', 'ai_ask_log', 'ail_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_ai_ask_log ON audit.ai_ask_log (ail_id)
        WHERE ail_sync_date IS NULL;
END $sync$;

-- ── 2 · public.ai_saved_report ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ai_saved_report (
  asr_id                 uuid          NOT NULL DEFAULT uuidv7(),
  asr_company_id         uuid          NOT NULL,
  asr_name               varchar(80)   NOT NULL,
  asr_question           varchar(500)  NOT NULL,
  asr_title              varchar(200)  NOT NULL,
  asr_counts_text        varchar(500)  NULL,
  asr_sql                text          NOT NULL,
  asr_columns            jsonb         NOT NULL,
  asr_chart              jsonb         NULL,
  asr_catalogue_version  varchar(20)   NOT NULL,
  asr_from_ask_id        uuid          NULL,
  asr_is_deleted         boolean       NOT NULL DEFAULT false,
  asr_created_on         timestamptz   NOT NULL DEFAULT now(),
  asr_created_by         uuid          NOT NULL,
  asr_modified_on        timestamptz   NULL,
  asr_modified_by        uuid          NULL,
  asr_sync_date          timestamptz   NULL,
  CONSTRAINT pk_ai_saved_report PRIMARY KEY (asr_id),
  CONSTRAINT fk_asr_company FOREIGN KEY (asr_company_id) REFERENCES public.companys (comp_id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_asr_name CHECK (btrim(asr_name) <> '')
);
CREATE INDEX IF NOT EXISTS ix_asr_company ON public.ai_saved_report (asr_company_id, asr_name)
    WHERE NOT asr_is_deleted;

COMMENT ON TABLE public.ai_saved_report IS
  'Ask NexERP saved reports (plan-ask-nexerp-2026-12-13 3.2, menu 315): a question and its checked SQL, run again with no AI and no cost. Company-wide (Q14). No UNIQUE on the name: two offline branches may both save one; the server warns (AIR_REPORT_NAME_TAKEN) and saves on confirm.';
COMMENT ON COLUMN public.ai_saved_report.asr_sql IS
  'Copied by the server from audit.ai_ask_log.ail_sql of asr_from_ask_id, never taken from the client.';
COMMENT ON COLUMN public.ai_saved_report.asr_catalogue_version IS
  'The catalogue the SQL was written against; a server without it answers AIR_REPORT_NEEDS_UPDATE.';
COMMENT ON COLUMN public.ai_saved_report.asr_from_ask_id IS
  'The ask it was saved from. No FK: the log row may be purged or not yet synced.';

-- ── 2b · ai_saved_report sync triggers + pending index ─────────────────────
DO $sync$
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL
       OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'Ask NexERP P0: sync functions absent, ai_saved_report sync triggers skipped';
        RETURN;
    END IF;
    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON public.ai_saved_report
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('asr_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON public.ai_saved_report
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('public', 'ai_saved_report', 'asr_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_ai_saved_report ON public.ai_saved_report (asr_id)
        WHERE asr_sync_date IS NULL;
END $sync$;

-- ── 3 · menu 315 Ask NexERP (Q13, Q5) ──────────────────────────────────────
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 315, 6, 'Ask NexERP', NULL, true, 0.50, true, false, '{VIEW,CREATE,EDIT,DELETE,EXPORT}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 6)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 315);
SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));

-- ── 4 · VKPOS grant (for the tests) ────────────────────────────────────────
INSERT INTO public.user_menus
       (um_user_id, um_menu_id, um_can_view, um_can_create, um_can_edit, um_can_delete,
        um_can_print, um_can_export, um_visibility, um_is_favourite, um_is_pinned,
        um_sort_order, um_is_deleted, um_created_by, um_can_post, um_can_cancel,
        um_can_amend, um_can_override, um_can_retender)
SELECT u.usr_id, 315, true, true, true, true,
       false, true, true, false, false,
       0, false, u.usr_id, false, false,
       false, false, false
  FROM public.user_master u
 WHERE u.usr_login_name = 'VKPOS'
   AND u.usr_is_deleted = false
   AND EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 315 AND m.menu_name = 'Ask NexERP')
   AND NOT EXISTS (SELECT 1 FROM public.user_menus x WHERE x.um_user_id = u.usr_id AND x.um_menu_id = 315)
ON CONFLICT (um_user_id, um_menu_id) DO NOTHING;

-- ── 5 · grids 236 / 237 ────────────────────────────────────────────────────
INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(236, 'AI ASK - RECENT QUESTIONS',
 'Ask NexERP (menu 315, plan-ask-nexerp-2026-12-13 3.5): the login''s own questions and follow-ups (audit.ai_ask_log kinds ASK, FOLLOW_UP) in this company, newest first. Run by GET /ai-report/asks. Tokens (send both, compared as text): icompany_id, iuser_id (the login, set by the server). Search: question. asked_on_text is IST 12-hour text; asked_on is the IST sort key. Hidden: ask_id, asked_on, kind, state.',
 'asked_on', 'Descending', 'Desktop', true, false, 'system',
$g236$SELECT l.ail_id::text AS ask_id,
       l.ail_question AS question,
       l.ail_kind AS kind,
       l.ail_state AS state,
       COALESCE(l.ail_outcome, '') AS outcome,
       l.ail_row_count AS row_count,
       to_char(l.ail_asked_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS asked_on,
       to_char(l.ail_asked_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS asked_on_text
  FROM audit.ai_ask_log l
 WHERE l.ail_company_id::text = 'icompany_id'
   AND l.ail_user_id::text = 'iuser_id'
   AND l.ail_kind IN ('ASK', 'FOLLOW_UP')
 ORDER BY l.ail_asked_on DESC, l.ail_id DESC$g236$),
(237, 'AI ASK - SAVED REPORTS',
 'Ask NexERP (menu 315, plan-ask-nexerp-2026-12-13 3.5): the company''s saved reports (public.ai_saved_report, not deleted), by name. Run by GET /ai-report/reports. Token (compared as text): icompany_id. Search: name. Saved by = the user''s display name, else the login name. saved_on_text is IST 12-hour text; saved_on is the IST sort key. Hidden: report_id, title, question, saved_on.',
 'name', 'Ascending', 'Desktop', true, false, 'system',
$g237$SELECT r.asr_id::text AS report_id,
       r.asr_name AS name,
       r.asr_title AS title,
       r.asr_question AS question,
       COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name, '') AS saved_by,
       to_char(r.asr_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS saved_on,
       to_char(r.asr_created_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS saved_on_text
  FROM public.ai_saved_report r
  LEFT JOIN public.user_master u ON u.usr_id = r.asr_created_by
 WHERE r.asr_company_id::text = 'icompany_id'
   AND r.asr_is_deleted = false
 ORDER BY lower(r.asr_name), r.asr_created_on$g237$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_notes, grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, v.fld, false, 'system'
  FROM (VALUES
        ('01a2129c-2360-7000-8000-000000236001'::uuid, 236::bigint, 1::integer, 'Question'::text, 'question'::text, 'Text'::text, 60.00::numeric, 'Left'::text, true::boolean, true::boolean, 'AI ASK - RECENT QUESTIONS'::text)
       ,('01a2129c-2360-7000-8000-000000236002', 236, 2, 'Asked on', 'asked_on_text', 'Text', 22.00, 'Left', true, false, 'AI ASK - RECENT QUESTIONS')
       ,('01a2129c-2360-7000-8000-000000236003', 236, 3, 'Outcome', 'outcome', 'Text', 10.00, 'Left', true, false, 'AI ASK - RECENT QUESTIONS')
       ,('01a2129c-2360-7000-8000-000000236004', 236, 4, 'Rows', 'row_count', 'Number', 8.00, 'Right', true, false, 'AI ASK - RECENT QUESTIONS')
       ,('01a2129c-2360-7000-8000-000000236005', 236, 5, 'Ask id', 'ask_id', 'Text', 0.00, 'Left', false, false, 'AI ASK - RECENT QUESTIONS')
       ,('01a2129c-2360-7000-8000-000000236006', 236, 6, 'Asked at', 'asked_on', 'Text', 0.00, 'Left', false, false, 'AI ASK - RECENT QUESTIONS')
       ,('01a2129c-2360-7000-8000-000000236007', 236, 7, 'Kind', 'kind', 'Text', 0.00, 'Left', false, false, 'AI ASK - RECENT QUESTIONS')
       ,('01a2129c-2360-7000-8000-000000236008', 236, 8, 'State', 'state', 'Text', 0.00, 'Left', false, false, 'AI ASK - RECENT QUESTIONS')
       ,('01a2129c-2370-7000-8000-000000237001', 237, 1, 'Report', 'name', 'Text', 55.00, 'Left', true, true, 'AI ASK - SAVED REPORTS')
       ,('01a2129c-2370-7000-8000-000000237002', 237, 2, 'Saved by', 'saved_by', 'Text', 20.00, 'Left', true, false, 'AI ASK - SAVED REPORTS')
       ,('01a2129c-2370-7000-8000-000000237003', 237, 3, 'Saved on', 'saved_on_text', 'Text', 25.00, 'Left', true, false, 'AI ASK - SAVED REPORTS')
       ,('01a2129c-2370-7000-8000-000000237004', 237, 4, 'Report id', 'report_id', 'Text', 0.00, 'Left', false, false, 'AI ASK - SAVED REPORTS')
       ,('01a2129c-2370-7000-8000-000000237005', 237, 5, 'Title', 'title', 'Text', 0.00, 'Left', false, false, 'AI ASK - SAVED REPORTS')
       ,('01a2129c-2370-7000-8000-000000237006', 237, 6, 'Question', 'question', 'Text', 0.00, 'Left', false, false, 'AI ASK - SAVED REPORTS')
       ,('01a2129c-2370-7000-8000-000000237007', 237, 7, 'Saved at', 'saved_on', 'Text', 0.00, 'Left', false, false, 'AI ASK - SAVED REPORTS')
       ) v(id, grid, no, name, fld, typ, width, align, visible, filter, grid_name)
 WHERE EXISTS (SELECT 1 FROM fixed.grid_details d
                WHERE d.grid_id = v.grid AND d.grid_name = v.grid_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.grid_columns e
                    WHERE e.grid_id = v.grid AND e.grid_column_number = v.no AND e.grid_column_is_deleted = false)
ON CONFLICT (grid_column_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));

-- ── 6 · settings (plan 3.6; Q7: off until switched on per company) ─────────
INSERT INTO public.app_setting_def
  (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
   asd_min_value, asd_max_value, asd_max_scope, asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES
 ('ai.ask_enabled', 'AI', 'Ask NexERP', 'BOOL', 'false', NULL, NULL, NULL, 'COMPANY',
  'Ask NexERP: asking the AI is on',
  'Off until it is switched on for the company. When off, Ask NexERP still opens and still runs saved reports and past questions (no AI, no cost); a new question is refused (AIR_OFF).',
  10, 'system'),
 ('ai.daily_questions_company', 'AI', 'Ask NexERP', 'INT', '100', NULL, 0, 5000, 'COMPANY',
  'Questions a day for the company',
  'AI questions and follow-ups the whole company may ask in one day (IST), counted from this server''s Ask log. Run again, Recent and saved reports are not counted.',
  20, 'system'),
 ('ai.daily_questions_user', 'AI', 'Ask NexERP', 'INT', '30', NULL, 0, 1000, 'USER',
  'Questions a day for one user (0 = this user may not ask)',
  'AI questions and follow-ups one user may ask in one day (IST), counted from this server''s Ask log. Can be set per user.',
  30, 'system'),
 ('ai.daily_cost_limit_usd', 'AI', 'Ask NexERP', 'DECIMAL', '5', NULL, 0, 500, 'COMPANY',
  'AI spend a day (US$)',
  'The most the company''s AI questions may cost in one day (IST), added up from the Ask log. When it is reached, asking stops until tomorrow; saved reports still work.',
  40, 'system'),
 ('ai.show_query', 'AI', 'Ask NexERP', 'BOOL', 'true', NULL, NULL, NULL, 'COMPANY',
  'Show the AI''s query under the answer',
  'Shows "How this was worked out" (the query; it names only report views and columns) under every answer. Off: the query is not sent to the screen.',
  50, 'system'),
 ('ai.branch_scope', 'AI', 'Ask NexERP', 'TEXT', 'COMPANY', '["COMPANY","LOGIN_BRANCH"]'::jsonb, NULL, NULL, 'COMPANY',
  'Which branches a question may cover',
  'COMPANY = every branch of the company, like the other reports. LOGIN_BRANCH = only the branch the user logged in to.',
  60, 'system'),
 ('ai.row_cap', 'AI', 'Ask NexERP', 'INT', '2000', NULL, 100, 10000, 'GLOBAL',
  'Rows shown at most',
  'The most rows one answer shows; an answer with more is cut there and says so. One value for this server.',
  70, 'system'),
 ('ai.query_timeout_seconds', 'AI', 'Ask NexERP', 'INT', '10', NULL, 2, 60, 'GLOBAL',
  'Longest a query may run (seconds)',
  'A query that runs longer is stopped and the answer says to ask for a shorter period or one branch (AIR_QUERY_TOO_SLOW). One value for this server.',
  80, 'system'),
 ('ai.effort', 'AI', 'Ask NexERP', 'TEXT', 'medium', '["low","medium","high"]'::jsonb, NULL, NULL, 'GLOBAL',
  'How hard the AI thinks (cost vs care)',
  'low is quicker and cheaper; high is more careful and costs more. medium is the model''s own default; raise it to high if answers come back wrong.',
  90, 'system')
ON CONFLICT (asd_key) DO NOTHING;

-- ── 7 · registry (Db_Table_Master.sql owns these rows) ─────────────────────
INSERT INTO public.db_table_master (dtm_id, dtm_schema, dtm_table, dtm_name, dtm_kind, dtm_module, dtm_col_prefix,
  dtm_menu_id, dtm_write_mode, dtm_retention_days, dtm_description, dtm_is_active, dtm_sync_col)
SELECT v.id, v.sch, v.tbl, v.name, v.kind, v.module, v.prefix,
       (SELECT m.menu_id FROM fixed.menu_master m WHERE m.menu_id = 315),
       v.write_mode, v.keep_days, v.descr, true, v.sync_col
  FROM (VALUES
 (1501, 'audit', 'ai_ask_log', 'AI Ask Log', 'LOG', 'AI', 'ail_', 'DERIVED', 365,
  'One row per Ask NexERP question, follow-up, re-run or saved-report run: the question, the AI''s SQL (never the rows), row count, times, tokens, cost, outcome. Written by the server; pushed to the cloud.',
  'ail_sync_date'),
 (1502, 'public', 'ai_saved_report', 'AI Saved Report', 'METADATA', 'AI', 'asr_', 'EDITABLE', NULL::integer,
  'A question and its checked SQL saved from Ask NexERP; runs again without the AI. Company-wide; no unique name (two offline branches may both save one).',
  'asr_sync_date')
  ) v(id, sch, tbl, name, kind, module, prefix, write_mode, keep_days, descr, sync_col)
 WHERE NOT EXISTS (SELECT 1 FROM public.db_table_master d
                    WHERE d.dtm_schema::text = v.sch AND d.dtm_table::text = v.tbl)
ON CONFLICT (dtm_id) DO NOTHING;
