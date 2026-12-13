-- ═══════════════════════════════════════════════════════════════════════════
--  Bug capture during the trial: P1 database side                2026-12-13
--  Folder: prisma/migrations/20261213200000_bug_capture/ (share copies:
--  Shared/Prathap/admin/sql/20261213200000_bug_capture.sql and
--  Shared/Prathap/admin/bug-capture/p1/migration/).
--
--  Plan of record: Shared/Prathap/admin/bug-capture/plan-bug-capture-2026-12-03.md
--  (approved 03/12/2026: Q1-Q6 and section 3 P1), mockup bug_capture_mockup_v2.png.
--  Technical points taken 13/12 (recommended 03/12): NO unique open-key index
--  (two sites could both hold an open row with the same key and the cloud push
--  would stall on it): a plain index, de-dup in the app, and bl_source (which
--  server wrote the row); bl_doc_acc_year so Open document can find the voucher.
--  Sorts after 20261212190000_app_theme_template_v73 (applied on dev) and the
--  GT/BO batch's 20261213100000_branch_transfer_post_verbs (worktree, not
--  applied yet). Every id and name below was read from the live dev DB on
--  2026-12-13: menu 311 is free (Audit Logs 106 under 6 Reports at 1.00, hidden;
--  Party Outstanding 279 at 7.50), grid 235 is free (max 234), db_table_master
--  313 / 314 / 315 are free, the three tables and their index names do not exist.
--
--   0 · guard: menu 311, grid 235, db_table_master 313-315, the three tables or
--       their index names already there with another meaning stops the migration.
--   1 · audit.bug_log: one row per problem (an ERROR from the server, a CHECK
--       hit, a CHECK_BROKEN rule). bl_kind ERROR | CHECK | CHECK_BROKEN and
--       bl_severity BUG | WARN are CHECKed (plan P1). No UNIQUE: the runner and
--       the error hook find the open row by (bl_source, bl_key) WHERE
--       bl_closed_on IS NULL and add to bl_times_seen. bl_doc_id is text (a
--       document uuid, a master uuid, a ledger role code or a voucher type id).
--       No foreign keys: a log row outlives what it names, and the cloud push
--       writes rows in any order. bl_sync_date: the cloud push carries site rows.
--       Indexes: ix_bug_log_key (bl_source, bl_key, bl_closed_on),
--       ix_bug_log_last_seen (bl_last_seen_on DESC), ix_bug_log_kind_closed
--       (bl_kind, bl_closed_on).
--   1b· bug_log sync triggers + pending index (house pattern 20261204100000 3b):
--       zz_sync_mark_dirty BEFORE UPDATE, zz_sync_log_delete AFTER DELETE,
--       ix_sync_pending_bug_log (bl_id) WHERE bl_sync_date IS NULL. The
--       EXISTING sync functions, no business trigger; skipped with a NOTICE where
--       they are absent (the VPS: cloud sync is local-only).
--   2 · audit.bug_check: the rules, one row per code. Site-local, no sync
--       column. Filled ONLY by prisma/seed/Bug_Checks.sql (upsert by bc_code;
--       title / area / severity / doc type / sort / sql, never bc_active). Every
--       rule takes $1 = since (timestamptz) and $2 = skip test data (boolean) and
--       returns company_id, branch_id, doc_type, doc_id, doc_acc_year, doc_no,
--       user_id, message, detail. bc_area TXN | MASTER, bc_severity BUG | WARN.
--   3 · audit.bug_check_run: one row per run (the Last run strip, F9 progress).
--       Site-local, no sync column. bcr_trigger NIGHTLY | STARTUP | MANUAL,
--       bcr_status RUNNING | DONE | FAILED.
--   4 · menu 311 "Bug Log" under 6 Reports at 1.10 (right after Audit Logs
--       106 at 1.00), visible, active, verbs {VIEW,CREATE,EDIT,EXPORT} (Q2:
--       VIEW opens the list, CREATE = Run checks now, EDIT = Mark fixed, EXPORT
--       = Excel). No user_menus rows: the admin ticks each right (rule 11-20).
--       Parent 6 absent (a new database: the seeds run after the migrations) =
--       skipped; Menu_Master.sql carries the row and its verbs.
--   5 · grid 235 MAIN LIST - BUG LOG (26 columns, 8 shown: Found on, Kind,
--       Code, Document / route, Message, Branch, User, Seen), pinned column
--       uuids 01a2129c-2350-7000-8000-000000235001 ... 026. Tokens (send every
--       one, compared as text, never cast): icompany_id (rows of this company
--       and rows with no company), ibranch_id ('' = all; a branch also shows the
--       rows with no branch), ifrom_date / ito_date ('YYYY-MM-DD', '' = no
--       bound: a row is listed when it was seen inside the range, first seen
--       on or before To and last seen on or after From, IST days), ikind (''
--       = all, ERROR / CHECK / CHECK_BROKEN), istatus ('' = all, OPEN,
--       CLOSED), isearch ('' = all; code, message, document no, route, user).
--       Open rows first, newest last-seen first (row_rank). Times are IST
--       12-hour text. Grid SQL holds no comment marker, no ';', no write word.
--   6 · db_table_master 313 bug_log (LOG / AUDIT, EDITABLE, 365 days, sync
--       column bl_sync_date, menu 311), 314 bug_check (METADATA / AUDIT,
--       EDITABLE, no sync column, menu 311), 315 bug_check_run (LOG / AUDIT,
--       DERIVED, no sync column, menu 311). Db_Table_Master.sql carries the same
--       rows and owns them (its ON CONFLICT DO UPDATE); here ON CONFLICT DO
--       NOTHING.
--
--  Not here: no function, no business trigger, no partition (nothing for
--  ensure_acc_year_partitions), no ui_table (the screen lays grid 235 out), no
--  dropdown, no bug_check row (Bug_Checks.sql), no wording (Error_Messages.json
--  2026-12-13.x: BUG_RUN_BUSY, BUG_CLOSE_NOT_ERROR, BUG_NOT_FOUND,
--  BUG_RIGHT_VIEW / _CREATE / _EDIT / _EXPORT). Partial indexes (the sync
--  pending one) and the CHECKs are DB-only, invisible to Prisma
--  (prisma/auditlogs/bugCapture.prisma).
--  Offline: bug_log rows are written per server and carry bl_source; nothing
--  two sites could both break (no UNIQUE besides the uuid v7 key). bug_check
--  and bug_check_run never leave the site (no sync column); on a LIVE server
--  vknex-dbsync mirrors site rows (see the P1 report).
--  Seed files carrying the same rows: Menu_Master.sql (311 + its verbs),
--  Grid_Details.sql (235), Grid_Columns.sql (235), Db_Table_Master.sql
--  (313-315), Bug_Checks.sql (the 26 rules of Rules v1).
--  LOCKING: three new tables and INSERTs only; lock_timeout 10s anyway, so an
--  unexpected lock makes the migration give up and roll back.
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
         WHERE m.menu_id = 311
           AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('Bug Log'::varchar, 6)
        UNION ALL
        SELECT format('grid %s is "%s"', g.grid_id, g.grid_name)
          FROM fixed.grid_details g
         WHERE g.grid_id = 235
           AND g.grid_name IS DISTINCT FROM 'MAIN LIST - BUG LOG'
        UNION ALL
        SELECT format('grid column %s belongs to grid %s', c.grid_column_id, c.grid_id)
          FROM fixed.grid_columns c
         WHERE c.grid_column_id::text LIKE '01a2129c-2350-7000-8000-000000235%'
           AND c.grid_id <> 235
        UNION ALL
        SELECT format('db_table_master %s is %s.%s', d.dtm_id, d.dtm_schema, d.dtm_table)
          FROM public.db_table_master d
          JOIN (VALUES (313, 'audit'::text, 'bug_log'::text),
                       (314, 'audit', 'bug_check'),
                       (315, 'audit', 'bug_check_run')) v(id, sch, tbl)
            ON v.id = d.dtm_id OR (d.dtm_schema::text = v.sch AND d.dtm_table::text = v.tbl)
         WHERE (d.dtm_id, d.dtm_schema::text, d.dtm_table::text) IS DISTINCT FROM (v.id, v.sch, v.tbl)
        UNION ALL
        SELECT format('table audit.%s exists without column %s %s', v.tbl, v.col, v.typ)
          FROM (VALUES ('bug_log'::text, 'bl_id'::text, 'uuid'::text),
                       ('bug_log', 'bl_source', 'character varying(100)'),
                       ('bug_log', 'bl_key', 'text'),
                       ('bug_log', 'bl_doc_acc_year', 'character varying(9)'),
                       ('bug_log', 'bl_sync_date', 'timestamp with time zone'),
                       ('bug_check', 'bc_code', 'character varying(10)'),
                       ('bug_check', 'bc_sql', 'text'),
                       ('bug_check', 'bc_active', 'boolean'),
                       ('bug_check_run', 'bcr_id', 'uuid'),
                       ('bug_check_run', 'bcr_status', 'character varying(10)')) v(tbl, col, typ)
         WHERE to_regclass(format('audit.%I', v.tbl)) IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                            WHERE a.attrelid = to_regclass(format('audit.%I', v.tbl))
                              AND a.attname = v.col AND a.attnum > 0 AND NOT a.attisdropped
                              AND format_type(a.atttypid, a.atttypmod) = v.typ)
        UNION ALL
        SELECT format('index audit.%s is on %s', c.relname, i.indrelid::regclass)
          FROM pg_index i
          JOIN pg_class c ON c.oid = i.indexrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'audit'
          JOIN (VALUES ('pk_bug_log'::text, 'bug_log'::text),
                       ('ix_bug_log_key', 'bug_log'),
                       ('ix_bug_log_last_seen', 'bug_log'),
                       ('ix_bug_log_kind_closed', 'bug_log'),
                       ('ix_sync_pending_bug_log', 'bug_log'),
                       ('pk_bug_check', 'bug_check'),
                       ('pk_bug_check_run', 'bug_check_run'),
                       ('ix_bug_check_run_started', 'bug_check_run')) v(idx, tbl)
            ON c.relname = v.idx
         WHERE i.indrelid IS DISTINCT FROM to_regclass(format('audit.%I', v.tbl))
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Bug capture P1: ids or names already taken: %. Pick free ones here, in the seed files and in the server / Qt code.', v_clash;
    END IF;
END $$;

-- ── 1 · audit.bug_log ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS audit.bug_log (
  bl_id             uuid         NOT NULL DEFAULT uuidv7(),
  bl_source         varchar(100) NOT NULL,
  bl_company_id     uuid         NULL,
  bl_branch_id      uuid         NULL,
  bl_kind           varchar(12)  NOT NULL,
  bl_severity       varchar(4)   NOT NULL DEFAULT 'BUG',
  bl_code           varchar(60)  NOT NULL,
  bl_key            text         NOT NULL,
  bl_message        text         NOT NULL,
  bl_menu_id        integer      NULL,
  bl_route          varchar(300) NULL,
  bl_doc_type       varchar(40)  NULL,
  bl_doc_id         varchar(64)  NULL,
  bl_doc_acc_year   varchar(9)   NULL,
  bl_doc_no         varchar(200) NULL,
  bl_user_id        uuid         NULL,
  bl_device_id      uuid         NULL,
  bl_app_version    varchar(40)  NULL,
  bl_details        jsonb        NULL,
  bl_first_seen_on  timestamptz  NOT NULL DEFAULT now(),
  bl_last_seen_on   timestamptz  NOT NULL DEFAULT now(),
  bl_times_seen     integer      NOT NULL DEFAULT 1,
  bl_closed_on      timestamptz  NULL,
  bl_closed_by      uuid         NULL,
  bl_close_note     varchar(500) NULL,
  bl_sync_date      timestamptz  NULL,
  bl_created_on     timestamptz  NOT NULL DEFAULT now(),
  bl_modified_on    timestamptz  NULL,
  CONSTRAINT pk_bug_log PRIMARY KEY (bl_id),
  CONSTRAINT ck_bl_kind CHECK (bl_kind IN ('ERROR', 'CHECK', 'CHECK_BROKEN')),
  CONSTRAINT ck_bl_severity CHECK (bl_severity IN ('BUG', 'WARN'))
);
CREATE INDEX IF NOT EXISTS ix_bug_log_key ON audit.bug_log (bl_source, bl_key, bl_closed_on);
CREATE INDEX IF NOT EXISTS ix_bug_log_last_seen ON audit.bug_log (bl_last_seen_on DESC);
CREATE INDEX IF NOT EXISTS ix_bug_log_kind_closed ON audit.bug_log (bl_kind, bl_closed_on);

COMMENT ON TABLE audit.bug_log IS
  'Bug capture (plan-bug-capture-2026-12-03, menu 311): one row per problem: a server ERROR (status >= 500), a CHECK hit of a bug_check rule, or a CHECK_BROKEN rule. No UNIQUE: the app finds the open row by (bl_source, bl_key) with bl_closed_on NULL and adds to bl_times_seen. CHECK rows close themselves on the next run; ERROR rows by Mark fixed.';
COMMENT ON COLUMN audit.bug_log.bl_source IS
  'Which server wrote the row (set by the app, the same text on every write of one server). Part of the de-dup key, so two sites never merge into one row on the cloud.';
COMMENT ON COLUMN audit.bug_log.bl_key IS
  'De-dup key. CHECK / CHECK_BROKEN: rule code + company + doc type + doc id. ERROR: route + error code + message with ids and numbers masked.';
COMMENT ON COLUMN audit.bug_log.bl_doc_id IS
  'Text: a document or master uuid, a ledger role code (M13) or a voucher type id (M15).';
COMMENT ON COLUMN audit.bug_log.bl_doc_acc_year IS
  'The document''s accounting year (YYYY-YYYY), so Open document can find a partitioned document / voucher.';
COMMENT ON COLUMN audit.bug_log.bl_details IS
  'ERROR: the request (password, pin, otp, token, authorization, cookie stripped) and the stack. CHECK: the rule''s detail column.';

-- ── 1b · bug_log sync triggers + pending index ─────────────────────────────
-- What public.sync_install_triggers() does per table (house pattern
-- 20261204100000 3b). Skipped where the sync functions are absent.
DO $sync$
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL
       OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'bug capture P1: sync functions absent, bug_log sync triggers skipped';
        RETURN;
    END IF;
    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON audit.bug_log
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('bl_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON audit.bug_log
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('audit', 'bug_log', 'bl_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_bug_log ON audit.bug_log (bl_id)
        WHERE bl_sync_date IS NULL;
END $sync$;

-- ── 2 · audit.bug_check (the rules; Bug_Checks.sql fills it) ───────────────
CREATE TABLE IF NOT EXISTS audit.bug_check (
  bc_code         varchar(10)  NOT NULL,
  bc_title        varchar(200) NOT NULL,
  bc_area         varchar(6)   NOT NULL,
  bc_severity     varchar(4)   NOT NULL DEFAULT 'BUG',
  bc_sql          text         NOT NULL,
  bc_doc_type     varchar(40)  NULL,
  bc_sort         smallint     NOT NULL DEFAULT 0,
  bc_active       boolean      NOT NULL DEFAULT true,
  bc_last_run_on  timestamptz  NULL,
  bc_last_hits    integer      NULL,
  bc_last_ms      integer      NULL,
  bc_last_error   text         NULL,
  bc_created_on   timestamptz  NOT NULL DEFAULT now(),
  bc_modified_on  timestamptz  NULL,
  CONSTRAINT pk_bug_check PRIMARY KEY (bc_code),
  CONSTRAINT ck_bc_area CHECK (bc_area IN ('TXN', 'MASTER')),
  CONSTRAINT ck_bc_severity CHECK (bc_severity IN ('BUG', 'WARN'))
);

COMMENT ON TABLE audit.bug_check IS
  'Bug capture rules, filled only by prisma/seed/Bug_Checks.sql (upsert by bc_code; never touches bc_active, so a site can switch a noisy rule off). Each bc_sql takes $1 = since (timestamptz) and $2 = skip test data (boolean) and returns company_id, branch_id, doc_type, doc_id, doc_acc_year, doc_no, user_id, message, detail. Runs read-only with a statement timeout. Site-local: no sync column.';

-- ── 3 · audit.bug_check_run (one row per run) ──────────────────────────────
CREATE TABLE IF NOT EXISTS audit.bug_check_run (
  bcr_id            uuid         NOT NULL DEFAULT uuidv7(),
  bcr_trigger       varchar(10)  NOT NULL,
  bcr_user_id       uuid         NULL,
  bcr_since         timestamptz  NULL,
  bcr_started_on    timestamptz  NOT NULL DEFAULT now(),
  bcr_ended_on      timestamptz  NULL,
  bcr_status        varchar(10)  NOT NULL DEFAULT 'RUNNING',
  bcr_rules_total   integer      NOT NULL DEFAULT 0,
  bcr_rules_done    integer      NOT NULL DEFAULT 0,
  bcr_rules_broken  integer      NOT NULL DEFAULT 0,
  bcr_hits_new      integer      NOT NULL DEFAULT 0,
  bcr_hits_closed   integer      NOT NULL DEFAULT 0,
  bcr_error         text         NULL,
  CONSTRAINT pk_bug_check_run PRIMARY KEY (bcr_id),
  CONSTRAINT ck_bcr_trigger CHECK (bcr_trigger IN ('NIGHTLY', 'STARTUP', 'MANUAL')),
  CONSTRAINT ck_bcr_status CHECK (bcr_status IN ('RUNNING', 'DONE', 'FAILED'))
);
CREATE INDEX IF NOT EXISTS ix_bug_check_run_started ON audit.bug_check_run (bcr_started_on DESC);

COMMENT ON TABLE audit.bug_check_run IS
  'One row per bug check run (NIGHTLY 02:00, STARTUP catch-up when the last run is over 20 h old, MANUAL = Run checks now): the Last run strip and the F9 progress. Site-local: no sync column.';

-- ── 4 · menu 311 Bug Log (Q1, Q2) ──────────────────────────────────────────
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 311, 6, 'Bug Log', NULL, true, 1.10, true, false, '{VIEW,CREATE,EDIT,EXPORT}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 6)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 311);
SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));

-- ── 5 · grid 235 MAIN LIST - BUG LOG ───────────────────────────────────────
INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(235, 'MAIN LIST - BUG LOG',
 'Bug Log (menu 311, plan-bug-capture-2026-12-03): audit.bug_log rows of the company (and rows with no company), open first, newest last-seen first (row_rank). Tokens (send every one, compared as text): icompany_id, ibranch_id ('''' = all; a branch also lists rows with no branch), ifrom_date / ito_date (''YYYY-MM-DD'' IST days, '''' = no bound; a row is listed when it was seen inside the range), ikind ('''' = all, ERROR / CHECK / CHECK_BROKEN), istatus ('''' = all, OPEN, CLOSED), isearch (code, message, document no, route, user). Times are IST 12-hour text. Hidden: last seen, severity, status, closed on / by / note, doc_type, doc_id, doc_acc_year, doc_no, route, menu_id, app_version, source, branch_id, user_id, bl_id, row_rank.',
 'row_rank', 'Ascending', 'Desktop', true, false, 'system',
$g235$WITH bl AS (
  SELECT b.*
    FROM audit.bug_log b
   WHERE (b.bl_company_id IS NULL OR b.bl_company_id::text = 'icompany_id')
     AND ('ibranch_id' = '' OR b.bl_branch_id IS NULL OR b.bl_branch_id::text = 'ibranch_id')
     AND ('ifrom_date' = '' OR to_char(b.bl_last_seen_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') >= 'ifrom_date')
     AND ('ito_date' = '' OR to_char(b.bl_first_seen_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') <= 'ito_date')
     AND ('ikind' = '' OR b.bl_kind = 'ikind')
     AND ('istatus' = ''
          OR ('istatus' = 'OPEN' AND b.bl_closed_on IS NULL)
          OR ('istatus' = 'CLOSED' AND b.bl_closed_on IS NOT NULL))
)
SELECT b.bl_id::text AS bl_id,
       row_number() OVER (ORDER BY (b.bl_closed_on IS NULL) DESC, b.bl_last_seen_on DESC, b.bl_id) AS row_rank,
       to_char(b.bl_first_seen_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS found_on,
       b.bl_kind AS kind,
       b.bl_code AS code,
       CASE WHEN COALESCE(b.bl_doc_no, '') <> ''
            THEN concat_ws(' ',
                           replace(replace(initcap(lower(replace(COALESCE(b.bl_doc_type, ''), '_', ' '))), 'Grn', 'GRN'), 'Dc ', 'DC '),
                           b.bl_doc_no)
            ELSE COALESCE(b.bl_route, '') END AS doc_text,
       b.bl_message AS message,
       COALESCE(br.br_name, '') AS branch_name,
       COALESCE(u.usr_login_name, '') AS user_name,
       b.bl_times_seen AS times_seen,
       to_char(b.bl_last_seen_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS last_seen_on,
       b.bl_severity AS severity,
       CASE WHEN b.bl_closed_on IS NULL THEN 'Open' ELSE 'Fixed' END AS status_text,
       COALESCE(to_char(b.bl_closed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM'), '') AS closed_on,
       COALESCE(cu.usr_login_name, '') AS closed_by_name,
       COALESCE(b.bl_close_note, '') AS close_note,
       COALESCE(b.bl_doc_type, '') AS doc_type,
       COALESCE(b.bl_doc_id, '') AS doc_id,
       COALESCE(b.bl_doc_acc_year, '') AS doc_acc_year,
       COALESCE(b.bl_doc_no, '') AS doc_no,
       COALESCE(b.bl_route, '') AS route,
       b.bl_menu_id AS menu_id,
       COALESCE(b.bl_app_version, '') AS app_version,
       b.bl_source AS source,
       COALESCE(b.bl_branch_id::text, '') AS branch_id,
       COALESCE(b.bl_user_id::text, '') AS user_id
  FROM bl b
  LEFT JOIN public.branch_master br ON br.br_id = b.bl_branch_id
  LEFT JOIN public.user_master u ON u.usr_id = b.bl_user_id
  LEFT JOIN public.user_master cu ON cu.usr_id = b.bl_closed_by
 WHERE ('isearch' = ''
        OR concat_ws(' ', b.bl_code, b.bl_message, b.bl_doc_no, b.bl_route, u.usr_login_name) ILIKE '%' || 'isearch' || '%')
 ORDER BY row_rank$g235$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_notes, grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, v.fld, false, 'system'
  FROM (VALUES
        ('01a2129c-2350-7000-8000-000000235001'::uuid, 235::bigint, 1::integer, 'Found on'::text, 'found_on'::text, 'Text'::text, 10.00::numeric, 'Left'::text, true::boolean, false::boolean, 'MAIN LIST - BUG LOG'::text)
       ,('01a2129c-2350-7000-8000-000000235002', 235, 2, 'Kind', 'kind', 'Text', 6.00, 'Left', true, true, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235003', 235, 3, 'Code', 'code', 'Text', 11.00, 'Left', true, true, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235004', 235, 4, 'Document / route', 'doc_text', 'Text', 15.00, 'Left', true, true, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235005', 235, 5, 'Message', 'message', 'Text', 40.00, 'Left', true, true, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235006', 235, 6, 'Branch', 'branch_name', 'Text', 8.50, 'Left', true, true, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235007', 235, 7, 'User', 'user_name', 'Text', 5.50, 'Left', true, true, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235008', 235, 8, 'Seen', 'times_seen', 'Number', 4.00, 'Right', true, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235009', 235, 9, 'Last seen', 'last_seen_on', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235010', 235, 10, 'Severity', 'severity', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235011', 235, 11, 'Status', 'status_text', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235012', 235, 12, 'Fixed on', 'closed_on', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235013', 235, 13, 'Fixed by', 'closed_by_name', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235014', 235, 14, 'Fix note', 'close_note', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235015', 235, 15, 'Doc type', 'doc_type', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235016', 235, 16, 'Doc id', 'doc_id', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235017', 235, 17, 'Doc year', 'doc_acc_year', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235018', 235, 18, 'Doc no', 'doc_no', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235019', 235, 19, 'Route', 'route', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235020', 235, 20, 'Menu id', 'menu_id', 'Number', 0.00, 'Right', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235021', 235, 21, 'App version', 'app_version', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235022', 235, 22, 'Source', 'source', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235023', 235, 23, 'Branch id', 'branch_id', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235024', 235, 24, 'User id', 'user_id', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235025', 235, 25, 'Bug id', 'bl_id', 'Text', 0.00, 'Left', false, false, 'MAIN LIST - BUG LOG')
       ,('01a2129c-2350-7000-8000-000000235026', 235, 26, 'Rank', 'row_rank', 'Number', 0.00, 'Right', false, false, 'MAIN LIST - BUG LOG')
       ) v(id, grid, no, name, fld, typ, width, align, visible, filter, grid_name)
 WHERE EXISTS (SELECT 1 FROM fixed.grid_details d
                WHERE d.grid_id = v.grid AND d.grid_name = v.grid_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.grid_columns e
                    WHERE e.grid_id = v.grid AND e.grid_column_number = v.no AND e.grid_column_is_deleted = false)
ON CONFLICT (grid_column_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));

-- ── 6 · registry (Db_Table_Master.sql owns these rows) ─────────────────────
INSERT INTO public.db_table_master (dtm_id, dtm_schema, dtm_table, dtm_name, dtm_kind, dtm_module, dtm_col_prefix,
  dtm_menu_id, dtm_write_mode, dtm_retention_days, dtm_description, dtm_is_active, dtm_sync_col)
SELECT v.id, v.sch, v.tbl, v.name, v.kind, v.module, v.prefix,
       (SELECT m.menu_id FROM fixed.menu_master m WHERE m.menu_id = 311),
       v.write_mode, v.keep_days, v.descr, true, v.sync_col
  FROM (VALUES
 (313, 'audit', 'bug_log', 'Bug Log', 'LOG', 'AUDIT', 'bl_', 'EDITABLE', 365,
  'Bug capture: one row per server error (status >= 500), bug-check hit or broken rule; de-dup by (bl_source, bl_key) in the app, no UNIQUE. CHECK rows close themselves, ERROR rows by Mark fixed (menu 311). Pushed to the cloud.',
  'bl_sync_date'),
 (314, 'audit', 'bug_check', 'Bug Check Rule', 'METADATA', 'AUDIT', 'bc_', 'EDITABLE', NULL,
  'Bug capture rules (read-only SQL, $1 = since, $2 = skip test data), filled only by Bug_Checks.sql; bc_active is the site''s own switch. Site-local.',
  NULL),
 (315, 'audit', 'bug_check_run', 'Bug Check Run', 'LOG', 'AUDIT', 'bcr_', 'DERIVED', NULL,
  'One row per bug check run (NIGHTLY / STARTUP / MANUAL): the Last run strip and the Run checks now progress. Site-local.',
  NULL)
  ) v(id, sch, tbl, name, kind, module, prefix, write_mode, keep_days, descr, sync_col)
ON CONFLICT (dtm_id) DO NOTHING;
