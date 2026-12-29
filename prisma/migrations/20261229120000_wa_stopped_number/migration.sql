-- WhatsApp: the numbers that typed STOP (Shared/Prathap/sales/coupons/step7-whatsapp/allow-again/plan.md, section 3; owner's yes 28-12-2026).
--  1 · public.wa_stopped_number (wsn_): one row per STOP of a number, per company. "Allow again" closes the row, it is never deleted;
--      a later STOP makes a new row. Only the main server writes (it alone gets the STOP events), so ux_wsn_open cannot stop a sync.
--  2 · the two usual sync triggers and the pending index, on this table only (sync_install_triggers() would lock every table).
--  3 · table register row 1404.
--  4 · the STOPs known today: ledgers with the STOP date, and messages marked STOP_ALL. Only for companies with a WhatsApp link on
--      this server, so a shop's own server makes no second copy of the same rows.
--  5 · the links to company and user, LAST: each stops writing (not reading) on that master until the commit.
-- Seed: Db_Table_Master.sql (1404). Nothing is changed in acc_ledger_master or wa_message_log. No function, no trigger of our own.
-- Running it again only adds: numbers of ledgers stopped meanwhile that have no row yet, open or closed. So a number that was allowed
-- again stays allowed. Run it again once after the new server has started, for a STOP the old server still handled:
--      psql -1 -v ON_ERROR_STOP=1 -f migration.sql      (in one transaction, for the SET LOCAL)
-- Way back, before the new server runs: DROP TABLE public.wa_stopped_number; DELETE FROM public.db_table_master WHERE dtm_id = 1404;
--      DELETE FROM public._prisma_migrations WHERE migration_name = '20261229120000_wa_stopped_number';
--      Without the last one a later "migrate deploy" thinks the table is there and does not make it.
-- Stopped by the lock timeout (or by the check below): nothing is changed, it is all one transaction. But Prisma keeps a failed row, and every
-- later "migrate deploy" stops with P3009. Then, and only after looking that public.wa_stopped_number is not there:
--      npx prisma migrate resolve --rolled-back 20261229120000_wa_stopped_number      and "migrate deploy" once more, at a quiet moment.
SET LOCAL lock_timeout = '2s';

DO $$
DECLARE v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('table register %s is %s.%s', dtm_id, dtm_schema, dtm_table) AS x FROM public.db_table_master
         WHERE (dtm_id = 1404) <> (dtm_schema = 'public' AND dtm_table = 'wa_stopped_number')
        UNION ALL
        SELECT format('public.wa_stopped_number is there without column %s', c.col)
          FROM unnest(ARRAY['wsn_id', 'wsn_company_id', 'wsn_phone', 'wsn_stopped_on', 'wsn_allowed_on', 'wsn_allowed_by', 'wsn_is_active',
                            'wsn_is_deleted', 'wsn_created_on', 'wsn_created_by', 'wsn_modified_on', 'wsn_modified_by', 'wsn_sync_date']) c(col)
         WHERE to_regclass('public.wa_stopped_number') IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('public.wa_stopped_number')
                              AND a.attname = c.col AND NOT a.attisdropped)
    ) c;
    IF v IS NOT NULL THEN
        RAISE EXCEPTION 'WhatsApp stopped numbers: %. Nothing was changed.', v;
    END IF;
    -- For part 4: is this the first filling? Holds until the end of this transaction.
    PERFORM set_config('nex.wsn_first_fill', (to_regclass('public.wa_stopped_number') IS NULL)::text, true);
END $$;

-- 1
CREATE TABLE IF NOT EXISTS public.wa_stopped_number (
    wsn_id          uuid           NOT NULL DEFAULT uuidv7(),
    wsn_company_id  uuid           NOT NULL,
    wsn_phone       varchar(16)    NOT NULL,
    wsn_stopped_on  timestamptz(6) NOT NULL,
    wsn_allowed_on  timestamptz(6) NULL,
    wsn_allowed_by  uuid           NULL,
    wsn_is_active   boolean        NOT NULL DEFAULT true,
    wsn_is_deleted  boolean        NOT NULL DEFAULT false,
    wsn_created_on  timestamptz(6) NOT NULL DEFAULT now(),
    wsn_created_by  varchar(60)    NOT NULL,
    wsn_modified_on timestamptz(6) NULL,
    wsn_modified_by varchar(60)    NULL,
    wsn_sync_date   timestamptz(6) NULL,
    CONSTRAINT pk_wa_stopped_number PRIMARY KEY (wsn_id),
    CONSTRAINT ck_wsn_phone CHECK (wsn_phone ~ '^[0-9]{11,15}$'),
    CONSTRAINT ck_wsn_open CHECK (wsn_is_active = (wsn_allowed_on IS NULL))
);

-- The look-up before every message, and one open row per number: the same STOP twice is one row.
CREATE UNIQUE INDEX IF NOT EXISTS ux_wsn_open ON public.wa_stopped_number (wsn_company_id, wsn_phone)
    WHERE wsn_is_active AND NOT wsn_is_deleted;

COMMENT ON TABLE public.wa_stopped_number IS 'WhatsApp: numbers that typed STOP, per company. Active row = nothing is sent to the number, whichever customer has it. Allow again closes the row (wsn_allowed_on / _by). Written on the main server only.';
COMMENT ON COLUMN public.wa_stopped_number.wsn_phone IS 'Digits with country code, as normalisePhone writes them: 919000012345.';
COMMENT ON COLUMN public.wa_stopped_number.wsn_is_active IS 'true = still stopped. Always the opposite of wsn_allowed_on being filled (ck_wsn_open).';

-- 2
DO $sync$
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'WhatsApp stopped numbers: sync functions absent, sync triggers skipped';
        RETURN;
    END IF;
    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON public.wa_stopped_number
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('wsn_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON public.wa_stopped_number
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('public', 'wa_stopped_number', 'wsn_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_wa_stopped_number ON public.wa_stopped_number (wsn_id) WHERE wsn_sync_date IS NULL;
END $sync$;

-- 3 (a new database has no menu 309 yet: the seeds bring it)
INSERT INTO public.db_table_master
       (dtm_id, dtm_schema, dtm_table, dtm_parent_id, dtm_name, dtm_kind, dtm_module, dtm_col_prefix, dtm_sync_col, dtm_menu_id, dtm_write_mode, dtm_description)
SELECT 1404, 'public', 'wa_stopped_number', NULL, 'WhatsApp Stopped Number', 'MASTER', 'WHATSAPP', 'wsn_', 'wsn_sync_date',
       (SELECT menu_id FROM fixed.menu_master WHERE menu_id = 309), 'EDITABLE',
       'Numbers that typed STOP on WhatsApp, per company, and when and by whom they were allowed again. Written on the main server only.'
ON CONFLICT (dtm_id) DO NOTHING;

-- 4 · the digits are made as normalisePhone (wa-phone.ts) makes them. A customer with the date: all his mobile numbers, as the
--     server counts them today, for nobody knows from which one he typed it. Deleted customers count too: the number stays stopped.
--     The marks on the log are read on the first filling only. They stay there after "Allow again", so reading them later could stop
--     an allowed number once more; and every STOP the old server handles is on a ledger as well.
WITH company AS (
    SELECT DISTINCT wac_company_id AS id FROM public.wa_connection
), raw AS (
    SELECT c.id AS company_id, n.no AS phone, l.led_wa_all_off_on AS stopped_on
      FROM accounts.acc_ledger_master l
      JOIN company c ON l.led_company_id = c.id OR l.led_company_id IS NULL
     CROSS JOIN LATERAL unnest(ARRAY[l.led_whatsapp_no, l.led_phone1, l.led_phone2]) AS n(no)
     WHERE l.led_wa_all_off_on IS NOT NULL
    UNION ALL
    SELECT m.wml_company_id, m.wml_phone, COALESCE(m.wml_reply_on, m.wml_created_on)
      FROM public.wa_message_log m
      JOIN company c ON c.id = m.wml_company_id
     WHERE m.wml_reply = 'STOP_ALL' AND current_setting('nex.wsn_first_fill', true) = 'true'
), digits AS (
    SELECT company_id, stopped_on, regexp_replace(phone, '[^0-9]', '', 'g') AS d FROM raw WHERE phone IS NOT NULL
), cut AS (
    SELECT company_id, stopped_on,
           CASE WHEN d LIKE '00%' THEN substr(d, 3) WHEN length(d) = 11 AND d LIKE '0%' THEN substr(d, 2) ELSE d END AS d
      FROM digits
), full_no AS (
    SELECT company_id, stopped_on, CASE WHEN length(d) = 10 THEN '91' || d ELSE d END AS d FROM cut
)
INSERT INTO public.wa_stopped_number (wsn_company_id, wsn_phone, wsn_stopped_on, wsn_created_by)
SELECT f.company_id, f.d, min(f.stopped_on), 'migration'
  FROM full_no f
 WHERE length(f.d) BETWEEN 11 AND 15
   AND (f.d NOT LIKE '91%' OR f.d ~ '^91[6-9][0-9]{9}$')
   AND NOT EXISTS (SELECT 1 FROM public.wa_stopped_number x WHERE x.wsn_company_id = f.company_id AND x.wsn_phone = f.d)
 GROUP BY f.company_id, f.d
ON CONFLICT (wsn_company_id, wsn_phone) WHERE wsn_is_active AND NOT wsn_is_deleted DO NOTHING;

-- 5
DO $fk$
DECLARE r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('fk_wsn_company',    'wsn_company_id', 'public.companys (comp_id)'),
        ('fk_wsn_allowed_by', 'wsn_allowed_by', 'public.user_master (usr_id)')
      ) v(con, col, target) LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = r.con AND conrelid = 'public.wa_stopped_number'::regclass) THEN
            EXECUTE format('ALTER TABLE public.wa_stopped_number ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s ON UPDATE CASCADE ON DELETE RESTRICT',
                           r.con, r.col, r.target);
        END IF;
    END LOOP;
END $fk$;
