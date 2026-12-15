-- ═══════════════════════════════════════════════════════════════════════════
--  Price List report (menu 317): P0 database side                 2026-12-14
--  Folder: prisma/migrations/20261214160000_price_list_report/ (share copy:
--  Shared/Prathap/inventory/sql/20261214160000_price_list_report.sql).
--
--  Plan of record: Shared/Prathap/inventory/price-list/plan-price-list-2026-12-14.md
--  section 4 (4.1 tables, 4.2 seed rows, 4.3 error codes, 4.4 checks); the
--  owner approved mockup v3 on 14/12/2026 ("i approve price list mockup write
--  code"); every question takes its (R). N1: nobody gets menu 317 at install;
--  the VKPOS test login gets all eight ticks, for the test suites only.
--  Sorts after 20261214150000_print_dataset_requires_company_restore (another
--  session's, applied; not edited).
--  Read from the live dev DB on 2026-12-14 (re-checked just before writing):
--  menu_master max id 316 (sequence 316), no menu named like "price list";
--  under 6 Reports: 300 Stock Reports 15.00, 290 Price Change Log 20.00,
--  309 WhatsApp Log 25.00 (hidden); grid max 237 (238-240 free); ui_tables
--  max 100 (101 free); ui_table_columns max 3037 (3038-3044 free); dropdown
--  max 88 (89 free); db_table_master 944 / 945 free (inventory block ends at
--  943), prefixes plt_ / pls_ unused; print purpose sorts 137 / 138 free, no
--  PRICE_LIST code; no table named price_list_*; 0 fixed.error_message rows
--  PRICE_LIST%; one live user_master row with login VKPOS; 0 user_menus rows
--  for 317. public.fn_sync_mark_dirty() / fn_sync_log_delete() exist;
--  uuidv7() is PostgreSQL 18's own.
--
--   0 · guard: an id, name, code or pinned uuid below held by something else
--       stops the migration (RAISE). "Already ours" (same id and name, e.g.
--       the boot seeds ran first) passes, and the guarded inserts skip it.
--   1 · inventory.price_list_template (METADATA, edited from the screen): the
--       company's saved choices (plt_choices, a JSON object: everything except
--       company, branch and As on; "Changed since" as a mode, Valid until as
--       days). ck_plt_name (btrim <> ''), ck_plt_choices (an object); FK
--       fk_plt_company (ON UPDATE CASCADE ON DELETE RESTRICT, the house
--       pattern); plt_created_by / plt_modified_by have no FK (as
--       ai_saved_report). NO UNIQUE on the name (decision 12): two offline
--       branches may both save "Weekly"; the server answers 409
--       PRICE_LIST_TEMPLATE_NAME_TAKEN. ix_plt_company (plt_company_id,
--       plt_name) WHERE NOT plt_is_deleted. "Opens with": the server clears
--       the flag from the company's other templates on save; on read the
--       newest flagged one wins (grid 239 shows the same rule).
--   1b· price_list_template sync triggers + pending index (house pattern of
--       20261213400000 1b): zz_sync_mark_dirty BEFORE UPDATE,
--       zz_sync_log_delete AFTER DELETE, ix_sync_pending_price_list_template
--       (plt_id) WHERE plt_sync_date IS NULL. The EXISTING sync functions, no
--       business trigger; skipped with a NOTICE where they are absent.
--   2 · inventory.price_list_sent (LOG, APPEND_ONLY; decision 13: plain, not
--       partitioned, low volume): one row per customer per WhatsApp send (or
--       per typed number). FKs fk_pls_company, fk_pls_branch, fk_pls_customer
--       (-> accounts.acc_ledger_master: one partyId; NULL = a typed number),
--       all ON UPDATE CASCADE ON DELETE RESTRICT. pls_template_id has NO FK:
--       a Sent row may reach the cloud before its template, so the name is
--       copied as text. pls_device_id / pls_user_id have no FK. CHECKs read
--       their own row only: ck_pls_number, ck_pls_way (CHAT | BUSINESS),
--       ck_pls_lang (en | ta, as ck_led_wa_lang), ck_pls_units (TWO | EVERY |
--       FIRST | BASE), ck_pls_paper (STANDARD | COMPACT), ck_pls_choices,
--       ck_pls_row_count (>= 0), ck_pls_page_count (NULL or >= 1). Indexes
--       ix_pls_customer_sent (pls_customer_id, pls_sent_on DESC) for "the
--       customer's last list", ix_pls_scope_sent (pls_company_id,
--       pls_branch_id, pls_sent_on DESC) for the Sent tab and "the branch's
--       last list" (decision 8).
--   2b· price_list_sent sync triggers + pending index (same pattern).
--   3 · menu 317 "Price List" under 6 Reports at 19.00 (just above 290 Price
--       Change Log 20.00, v1 Q22), visible, active, no separator, verbs
--       {VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT,POST,OVERRIDE} (v1 Q21: VIEW
--       opens the screen, CREATE / EDIT / DELETE are the templates, PRINT the
--       paper and PDF, EXPORT Excel, POST = Send on WhatsApp, OVERRIDE = see
--       cost and min price). Parent 6 absent (a new database: the seeds run
--       after the migrations) = skipped; Menu_Master.sql carries the row and
--       its verbs. The sequence moves past the highest id (never back).
--   4 · VKPOS grant (4.2, N1, for the tests only): one user_menus row for
--       each live user whose login is exactly VKPOS: all eight ticks (view,
--       create, edit, delete, print, export, post, override), visible;
--       cancel / amend / retender false; created by VKPOS's own usr_id.
--       Skipped when VKPOS is absent, when menu 317 is not "Price List", and
--       when VKPOS already has a 317 row, live or deleted (a deleted row is an
--       admin's untick). Every other user gets nothing: the admin ticks each
--       right per user (rule 11-20).
--   5 · print purposes PRICE_LIST "Price List" (sort 137) and
--       PRICE_LIST_STAFF "Price List – Staff copy" (sort 138, decision 9):
--       shared (company NULL), REPORT, doc type = the code, 1 copy, reprint
--       allowed, pinned uuids. The designs come with P3. No seed file holds
--       print purposes: this migration is their copy.
--   6 · grids (decision 19: run only by the /price-list/* routes, which
--       check menu 317's rights; GRIDS_SERVED_ELSEWHERE gets 238-240):
--       238 PRICE LIST - SENT (14 columns, 11 shown; pinned uuids
--           01a2129c-2380-7000-8000-000000238001 ...), tokens icompany_id,
--           ibranch_id, ifrom_date, ito_date, icustomer_id, iway;
--       239 PRICE LIST - TEMPLATES (7 columns, 5 shown; ...2390-...239001 ...),
--           token icompany_id;
--       240 PRICE LIST - WHATSAPP RECIPIENTS (12 columns, 7 shown;
--           ...2400-...240001 ...), tokens icompany_id, icustomer_id,
--           igroup_id, iarea_id.
--       Tokens: always sent, '' = no bound, compared as text, never cast.
--       Times as IST 12-hour text (DD/MM/YYYY HH12:MI AM); the hidden sort /
--       lock keys as ISO text. Grid SQL holds no comment marker, no ';', no
--       write word, no top-level WITH.
--   7 · ui_tables 101 PRICE LIST - WHATSAPP SEND (Desktop, editable) and its
--       7 columns, ids 3038-3044, numbers 0-6: Send (tick, the one focus
--       column) · Customer · Area · Number · From · Their list · Status;
--       widths the mockup v1 C1 pixel widths in proportion, 97.00 in all.
--   8 · dropdown 89 CUSTOMERS - THIS COMPANY (decision 20; dropdown 39 is not
--       limited to a company): cus_id (hidden), cus_name, area (arm_name),
--       level (ipl_name); active, not deleted, company NULL or the company;
--       by name. Param icompany_id, always sent, compared as text. Pinned
--       column uuids 01a2129c-8900-7000-8000-000000000890 - ...893.
--   9 · db_table_master 944 price_list_template (METADATA / INVENTORY,
--       EDITABLE, sync column plt_sync_date, menu 317) and 945
--       price_list_sent (LOG / INVENTORY, APPEND_ONLY, sync column
--       pls_sync_date, menu 317). Db_Table_Master.sql carries the same rows
--       and owns them (its ON CONFLICT DO UPDATE); here ON CONFLICT DO
--       NOTHING.
--
--  Not here: no function, no business trigger, no view, no partition (neither
--  table is partitioned: nothing for ensure_acc_year_partitions), no ledger
--  role, no setting. No wording rows: the PRICE_LIST_* codes (4.3) live in
--  prisma/seed/Error_Messages.json 2026-12-14.4 and load with
--  `npm run seed:run -- --only=error-messages` at the apply.
--  Partial indexes and the CHECKs are DB-only, invisible to Prisma
--  (prisma/inventory/priceListTemplate.prisma, priceListSent.prisma: plain
--  columns, no @relation, so no other fragment changes; the FKs live only
--  here).
--  Offline: uuid v7 keys, nothing numbered, no UNIQUE two branches could both
--  break, every CHECK reads its own row; the Sent log only ever gains rows.
--  Seed files carrying the same rows: Menu_Master.sql (317 + its verbs),
--  Grid_Details.sql / Grid_Columns.sql (238-240), Ui_Tables.sql /
--  Ui_Table_Columns.sql (101), Dropdown_Details.sql / Dropdown_Columns.sql
--  (89), Db_Table_Master.sql (944, 945). The VKPOS grant is test data and is
--  in no seed file. Bug_Checks.sql: no change (no transaction form, no
--  posting; rule 12-03).
--  LOCKING: two new tables, INSERTs and setvals only; lock_timeout 10s
--  anyway, so an unexpected lock makes the migration give up and roll back.
--  Re-runnable: applied twice in one transaction the second run changes
--  nothing; run after the boot seeds it changes nothing they did not.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';

-- ── 0 · guard: every id / name / code must be free or already ours ────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('menu %s is "%s" under %s', m.menu_id, m.menu_name, m.menu_parent) AS x
          FROM fixed.menu_master m
         WHERE m.menu_id = 317
           AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('Price List'::varchar, 6)
        UNION ALL
        SELECT format('"%s" is already menu %s under %s', m.menu_name, m.menu_id, m.menu_parent)
          FROM fixed.menu_master m
         WHERE lower(btrim(m.menu_name)) = 'price list'
           AND m.menu_id <> 317
        UNION ALL
        SELECT format('grid %s is "%s"', g.grid_id, g.grid_name)
          FROM fixed.grid_details g
          JOIN (VALUES (238::bigint, 'PRICE LIST - SENT'::text),
                       (239, 'PRICE LIST - TEMPLATES'),
                       (240, 'PRICE LIST - WHATSAPP RECIPIENTS')) v(id, name)
            ON v.id = g.grid_id OR upper(g.grid_name) = v.name
         WHERE (g.grid_id, upper(g.grid_name)) IS DISTINCT FROM (v.id, v.name)
        UNION ALL
        SELECT format('grid column %s belongs to grid %s no %s', c.grid_column_id, c.grid_id, c.grid_column_number)
          FROM fixed.grid_columns c
         WHERE (c.grid_column_id::text LIKE '01a2129c-2380-7000-8000-%'
             OR c.grid_column_id::text LIKE '01a2129c-2390-7000-8000-%'
             OR c.grid_column_id::text LIKE '01a2129c-2400-7000-8000-%')
           AND (c.grid_id, c.grid_column_number)
               IS DISTINCT FROM (substr(c.grid_column_id::text, 10, 3)::bigint, right(c.grid_column_id::text, 3)::int)
        UNION ALL
        SELECT format('ui_tables %s is "%s"', t.ui_tbl_id, t.ui_tbl_name)
          FROM fixed.ui_tables t
         WHERE (t.ui_tbl_id = 101 OR upper(t.ui_tbl_name) = 'PRICE LIST - WHATSAPP SEND')
           AND (t.ui_tbl_id, upper(t.ui_tbl_name)) IS DISTINCT FROM (101::bigint, 'PRICE LIST - WHATSAPP SEND')
        UNION ALL
        SELECT format('ui_table_columns id %s (table %s, no %s)', c.ui_tbl_clm_id, c.ui_tbl_clm_table_id, c.ui_tbl_clm_no)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_id BETWEEN 3038 AND 3044
           AND (c.ui_tbl_clm_table_id, c.ui_tbl_clm_no) IS DISTINCT FROM (101::bigint, c.ui_tbl_clm_id - 3038)
        UNION ALL
        SELECT format('dropdown %s is "%s"', d.dropdown_id, d.dropdown_name)
          FROM fixed.dropdown_details d
         WHERE (d.dropdown_id = 89 OR upper(d.dropdown_name) = 'CUSTOMERS - THIS COMPANY')
           AND (d.dropdown_id, upper(d.dropdown_name)) IS DISTINCT FROM (89, 'CUSTOMERS - THIS COMPANY')
        UNION ALL
        SELECT format('dropdown column %s (dropdown %s no %s)', c.dropdown_columns_id,
                      c.dropdown_columns_dropdown_id, c.dropdown_columns_no)
          FROM fixed.dropdown_columns c
         WHERE c.dropdown_columns_id::text LIKE '01a2129c-8900-7000-8000-%'
           AND (c.dropdown_columns_dropdown_id, c.dropdown_columns_no)
               IS DISTINCT FROM (89, right(c.dropdown_columns_id::text, 1)::int)
        UNION ALL
        SELECT format('db_table_master %s is %s.%s', d.dtm_id, d.dtm_schema, d.dtm_table)
          FROM public.db_table_master d
          JOIN (VALUES (944, 'inventory'::text, 'price_list_template'::text),
                       (945, 'inventory', 'price_list_sent')) v(id, sch, tbl)
            ON v.id = d.dtm_id OR (d.dtm_schema::text = v.sch AND d.dtm_table::text = v.tbl)
         WHERE (d.dtm_id, d.dtm_schema::text, d.dtm_table::text) IS DISTINCT FROM (v.id, v.sch, v.tbl)
        UNION ALL
        SELECT format('print purpose %s is %s (company %s)', p.ppo_id, p.ppo_code, coalesce(p.ppo_company_id::text, 'shared'))
          FROM public.print_purpose p
          JOIN (VALUES ('01a274c5-35a3-7bfe-b18f-2b0ba2984676'::uuid, 'PRICE_LIST'::text),
                       ('01a274c5-35a3-7c0e-b9e4-b3eda10b16fa', 'PRICE_LIST_STAFF')) v(id, code)
            ON p.ppo_id = v.id
            OR (p.ppo_company_id IS NULL AND upper(p.ppo_code::text) = v.code AND p.ppo_is_deleted = false)
         WHERE (p.ppo_id, upper(p.ppo_code::text), p.ppo_src_module::text, p.ppo_doc_type::text)
               IS DISTINCT FROM (v.id, v.code, 'REPORT', v.code)
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Price List P0: an id, name or code this migration needs is taken: %. Pick free ones here, in the seed files and in the server / Qt code.', v_clash;
    END IF;
END $$;

-- ── 1 · inventory.price_list_template ──────────────────────────────────────
CREATE TABLE IF NOT EXISTS inventory.price_list_template (
  plt_id           uuid         NOT NULL DEFAULT uuidv7(),
  plt_company_id   uuid         NOT NULL,
  plt_name         varchar(80)  NOT NULL,
  plt_choices      jsonb        NOT NULL DEFAULT '{}'::jsonb,
  plt_opens_with   boolean      NOT NULL DEFAULT false,
  plt_is_deleted   boolean      NOT NULL DEFAULT false,
  plt_created_on   timestamptz  NOT NULL DEFAULT now(),
  plt_created_by   uuid         NOT NULL,
  plt_modified_on  timestamptz  NULL,
  plt_modified_by  uuid         NULL,
  plt_sync_date    timestamptz  NULL,
  CONSTRAINT pk_price_list_template PRIMARY KEY (plt_id),
  CONSTRAINT fk_plt_company FOREIGN KEY (plt_company_id) REFERENCES public.companys (comp_id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_plt_name CHECK (btrim(plt_name) <> ''),
  CONSTRAINT ck_plt_choices CHECK (jsonb_typeof(plt_choices) = 'object')
);
CREATE INDEX IF NOT EXISTS ix_plt_company ON inventory.price_list_template (plt_company_id, plt_name)
    WHERE NOT plt_is_deleted;

COMMENT ON TABLE inventory.price_list_template IS
  'Price List (menu 317, plan-price-list-2026-12-14 4.1) saved templates: the screen''s choices, company-wide. No UNIQUE on the name: two offline branches may both save one; the server answers 409 PRICE_LIST_TEMPLATE_NAME_TAKEN and "Replace" updates that id (decision 12).';
COMMENT ON COLUMN inventory.price_list_template.plt_choices IS
  'Everything the screen chose except company, branch and As on (Q49): "Changed since" as a mode, Valid until as a number of days. A JSON object (ck_plt_choices); the server checks its shape.';
COMMENT ON COLUMN inventory.price_list_template.plt_opens_with IS
  'The screen opens with this template. Saving one clears it from the company''s other templates; on read the newest flagged one (modified, else created) wins (decision 12).';
COMMENT ON COLUMN inventory.price_list_template.plt_created_by IS
  'The user (user_master.usr_id). No FK, as ai_saved_report.';

-- ── 1b · price_list_template sync triggers + pending index ─────────────────
DO $sync$
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL
       OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'Price List P0: sync functions absent, price_list_template sync triggers skipped';
        RETURN;
    END IF;
    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON inventory.price_list_template
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('plt_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON inventory.price_list_template
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('inventory', 'price_list_template', 'plt_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_price_list_template ON inventory.price_list_template (plt_id)
        WHERE plt_sync_date IS NULL;
END $sync$;

-- ── 2 · inventory.price_list_sent ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inventory.price_list_sent (
  pls_id             uuid          NOT NULL DEFAULT uuidv7(),
  pls_company_id     uuid          NOT NULL,
  pls_branch_id      uuid          NOT NULL,
  pls_device_id      uuid          NULL,
  pls_user_id        uuid          NOT NULL,
  pls_customer_id    uuid          NULL,
  pls_number         varchar(20)   NOT NULL,
  pls_way            varchar(12)   NOT NULL DEFAULT 'CHAT',
  pls_lang           varchar(5)    NOT NULL DEFAULT 'en',
  pls_as_on          date          NOT NULL,
  pls_levels         varchar(120)  NOT NULL DEFAULT '',
  pls_units          varchar(8)    NOT NULL,
  pls_paper          varchar(10)   NOT NULL,
  pls_tamil          boolean       NOT NULL DEFAULT false,
  pls_same_list      boolean       NOT NULL DEFAULT false,
  pls_template_id    uuid          NULL,
  pls_template_name  varchar(80)   NULL,
  pls_greeting       varchar(200)  NULL,
  pls_message        varchar(400)  NULL,
  pls_text           text          NULL,
  pls_choices        jsonb         NOT NULL,
  pls_row_count      integer       NOT NULL,
  pls_page_count     integer       NULL,
  pls_file_name      varchar(120)  NULL,
  pls_sent_on        timestamptz   NOT NULL DEFAULT now(),
  pls_sync_date      timestamptz   NULL,
  CONSTRAINT pk_price_list_sent PRIMARY KEY (pls_id),
  CONSTRAINT fk_pls_company FOREIGN KEY (pls_company_id) REFERENCES public.companys (comp_id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_pls_branch FOREIGN KEY (pls_branch_id) REFERENCES public.branch_master (br_id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_pls_customer FOREIGN KEY (pls_customer_id) REFERENCES accounts.acc_ledger_master (led_id)
      ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_pls_number CHECK (btrim(pls_number) <> ''),
  CONSTRAINT ck_pls_way CHECK (pls_way IN ('CHAT', 'BUSINESS')),
  CONSTRAINT ck_pls_lang CHECK (pls_lang IN ('en', 'ta')),
  CONSTRAINT ck_pls_units CHECK (pls_units IN ('TWO', 'EVERY', 'FIRST', 'BASE')),
  CONSTRAINT ck_pls_paper CHECK (pls_paper IN ('STANDARD', 'COMPACT')),
  CONSTRAINT ck_pls_choices CHECK (jsonb_typeof(pls_choices) = 'object'),
  CONSTRAINT ck_pls_row_count CHECK (pls_row_count >= 0),
  CONSTRAINT ck_pls_page_count CHECK (pls_page_count IS NULL OR pls_page_count >= 1)
);
CREATE INDEX IF NOT EXISTS ix_pls_customer_sent ON inventory.price_list_sent (pls_customer_id, pls_sent_on DESC);
CREATE INDEX IF NOT EXISTS ix_pls_scope_sent ON inventory.price_list_sent (pls_company_id, pls_branch_id, pls_sent_on DESC);

COMMENT ON TABLE inventory.price_list_sent IS
  'Price List (menu 317, plan-price-list-2026-12-14 4.1) Sent log: one row per customer (or typed number) per WhatsApp send. Append only, not partitioned (decision 13). No copy of the PDF is kept.';
COMMENT ON COLUMN inventory.price_list_sent.pls_customer_id IS
  'The customer = its ledger (one partyId). NULL = a number typed for this send only.';
COMMENT ON COLUMN inventory.price_list_sent.pls_template_id IS
  'The template the list came from. No FK: a Sent row may reach the cloud before its template; the name is copied in pls_template_name.';
COMMENT ON COLUMN inventory.price_list_sent.pls_levels IS
  'The levels the paper printed, as text ("Whole Sale", "WS, RET"), taken from the run on the server.';
COMMENT ON COLUMN inventory.price_list_sent.pls_choices IS
  'The run''s choices, taken from the run on the server (decision 23); Enter on a Sent row re-runs them with As on = today.';
COMMENT ON COLUMN inventory.price_list_sent.pls_text IS
  'The chat text as sent (greeting first).';

-- ── 2b · price_list_sent sync triggers + pending index ─────────────────────
DO $sync$
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL
       OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'Price List P0: sync functions absent, price_list_sent sync triggers skipped';
        RETURN;
    END IF;
    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON inventory.price_list_sent
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('pls_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON inventory.price_list_sent
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('inventory', 'price_list_sent', 'pls_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_price_list_sent ON inventory.price_list_sent (pls_id)
        WHERE pls_sync_date IS NULL;
END $sync$;

-- ── 3 · menu 317 Price List (v1 Q21, Q22) ──────────────────────────────────
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 317, 6, 'Price List', NULL, true, 19.00, true, false,
       '{VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT,POST,OVERRIDE}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 6)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 317);

SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));

-- ── 4 · VKPOS: all eight ticks on 317 (N1, tests only) ─────────────────────
INSERT INTO public.user_menus
       (um_user_id, um_menu_id, um_can_view, um_can_create, um_can_edit, um_can_delete,
        um_can_print, um_can_export, um_visibility, um_is_favourite, um_is_pinned,
        um_sort_order, um_is_deleted, um_created_by, um_can_post, um_can_cancel,
        um_can_amend, um_can_override, um_can_retender)
SELECT u.usr_id, 317, true, true, true, true,
       true, true, true, false, false,
       0, false, u.usr_id, true, false,
       false, true, false
  FROM public.user_master u
 WHERE u.usr_login_name = 'VKPOS'
   AND u.usr_is_deleted = false
   AND EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 317 AND m.menu_name = 'Price List')
   AND NOT EXISTS (SELECT 1 FROM public.user_menus x WHERE x.um_user_id = u.usr_id AND x.um_menu_id = 317)
ON CONFLICT (um_user_id, um_menu_id) DO NOTHING;

-- ── 5 · print purposes PRICE_LIST / PRICE_LIST_STAFF (4.2, decision 9) ─────
INSERT INTO public.print_purpose
       (ppo_id, ppo_company_id, ppo_code, ppo_name, ppo_src_module, ppo_doc_type, ppo_copy_count,
        ppo_copy_labels, ppo_allow_reprint, ppo_sort_order, ppo_notes, ppo_is_active, ppo_is_deleted)
SELECT v.id, NULL, v.code, v.name, 'REPORT', v.code, 1, 'NA', true, v.sort, v.notes, true, false
  FROM (VALUES
        ('01a274c5-35a3-7bfe-b18f-2b0ba2984676'::uuid, 'PRICE_LIST'::text, 'Price List'::text, 137::smallint,
         'The customer copy of the Price List (menu 317, plan-price-list-2026-12-14): Standard A4 (design PRICE_LIST_A4: every switched-on level, or the customer''s one Rate, two units on one line, qty offers, the schemes at the end) or Compact A4 in two halves (PRICE_LIST_COMPACT_A4, one rate). Datasets from the providers reports.price_list.head (one), .rows, .schemes and .compact_rows (many), which read the screen''s run and carry no stock, cost or min price; docId = the company; prompt run_id (none = a default run). Also the PDF sent on WhatsApp (Ctrl+W).'::text),
        ('01a274c5-35a3-7c0e-b9e4-b3eda10b16fa', 'PRICE_LIST_STAFF', 'Price List – Staff copy', 138::smallint,
         'The staff copy of the Price List (menu 317, decision 9): Standard A4 only (design PRICE_LIST_STAFF_A4), each product with In hand, Ordered and Available stock in the base unit; never cost or min price; printed or saved as a PDF, never sent on WhatsApp. Datasets from reports.price_list.head and .staff_rows; docId = the company; prompt run_id.')
       ) v(id, code, name, sort, notes)
 WHERE NOT EXISTS (SELECT 1 FROM public.print_purpose p
                    WHERE p.ppo_id = v.id
                       OR (p.ppo_company_id IS NULL AND lower(p.ppo_code::text) = lower(v.code) AND p.ppo_is_deleted = false));

-- ── 6 · grids 238 / 239 / 240 (decision 19) ────────────────────────────────
INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(238, 'PRICE LIST - SENT',
 'Price List (menu 317, plan-price-list-2026-12-14 4.2), the Sent tab: inventory.price_list_sent rows of the company, newest first. Run by GET /price-list/sent. Tokens (always sent, '''' = no bound, compared as text): icompany_id, ibranch_id, ifrom_date, ito_date (YYYY-MM-DD on the IST send date), icustomer_id, iway (CHAT / BUSINESS). Search: customer, number. sent_on_text is IST 12-hour text; sent_on is the IST sort key. their_list = levels · units · paper. Hidden: sent_id, sent_on, way_code.',
 'sent_on', 'Descending', 'Desktop', true, false, 'system',
$g238$SELECT s.pls_id::text AS sent_id,
       to_char(s.pls_sent_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS sent_on,
       to_char(s.pls_sent_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS sent_on_text,
       COALESCE(c.cus_name, l.led_name, '') AS customer,
       s.pls_number AS number,
       CASE s.pls_way WHEN 'CHAT' THEN 'Chat on this PC' WHEN 'BUSINESS' THEN 'WhatsApp Business' ELSE s.pls_way END AS way,
       s.pls_way AS way_code,
       to_char(s.pls_as_on, 'DD/MM/YYYY') AS as_on_text,
       concat_ws(' · ',
                 NULLIF(btrim(s.pls_levels), ''),
                 CASE s.pls_units WHEN 'TWO' THEN 'Two units' WHEN 'EVERY' THEN 'Every unit'
                                  WHEN 'FIRST' THEN 'First unit' WHEN 'BASE' THEN 'Base unit' END,
                 CASE s.pls_paper WHEN 'STANDARD' THEN 'Standard' WHEN 'COMPACT' THEN 'Compact' END) AS their_list,
       s.pls_row_count AS row_count,
       s.pls_page_count AS page_count,
       CASE s.pls_way WHEN 'CHAT' THEN 'CHAT OPENED' ELSE 'SENT' END AS status,
       COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name, '') AS sent_by,
       COALESCE(s.pls_template_name, '') AS template_name
  FROM inventory.price_list_sent s
  LEFT JOIN sales.customers c ON c.cus_id = s.pls_customer_id
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = s.pls_customer_id
  LEFT JOIN public.user_master u ON u.usr_id = s.pls_user_id
 WHERE s.pls_company_id::text = 'icompany_id'
   AND ('ibranch_id' = '' OR s.pls_branch_id::text = 'ibranch_id')
   AND ('ifrom_date' = '' OR to_char(s.pls_sent_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') >= 'ifrom_date')
   AND ('ito_date' = '' OR to_char(s.pls_sent_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') <= 'ito_date')
   AND ('icustomer_id' = '' OR s.pls_customer_id::text = 'icustomer_id')
   AND ('iway' = '' OR s.pls_way = 'iway')
 ORDER BY s.pls_sent_on DESC, s.pls_id DESC$g238$),
(239, 'PRICE LIST - TEMPLATES',
 'Price List (menu 317, plan-price-list-2026-12-14 4.2), the Template list (T1): the company''s live inventory.price_list_template rows by name. Run by GET /price-list/templates. Token (compared as text): icompany_id. Search: name. summary = customer · Stock · units · paper · filters, read from plt_choices (customerId, stock, units, paper, groupIds, brandIds, categoryIds). opens_with is true only on the newest flagged template (decision 12). saved_by / saved_on_text = the last save (modified, else created), IST 12-hour text. Hidden: template_id, modified_on (the same instant as UTC ISO text to the millisecond, as JavaScript toISOString).',
 'name', 'Ascending', 'Desktop', true, false, 'system',
$g239$SELECT t.plt_id::text AS template_id,
       t.plt_name AS name,
       concat_ws(' · ',
                 c.cus_name,
                 CASE WHEN t.plt_choices ->> 'stock' = 'true' THEN 'Stock' END,
                 CASE t.plt_choices ->> 'units' WHEN 'TWO' THEN 'Two units' WHEN 'EVERY' THEN 'Every unit'
                                                WHEN 'FIRST' THEN 'First unit' WHEN 'BASE' THEN 'Base unit' END,
                 CASE t.plt_choices ->> 'paper' WHEN 'STANDARD' THEN 'Standard' WHEN 'COMPACT' THEN 'Compact' END,
                 NULLIF(concat_ws(', ',
                                  CASE k.n_groups WHEN 0 THEN NULL WHEN 1 THEN '1 group' ELSE k.n_groups || ' groups' END,
                                  CASE k.n_brands WHEN 0 THEN NULL WHEN 1 THEN '1 brand' ELSE k.n_brands || ' brands' END,
                                  CASE k.n_categories WHEN 0 THEN NULL WHEN 1 THEN '1 category' ELSE k.n_categories || ' categories' END),
                        '')) AS summary,
       COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name, '') AS saved_by,
       to_char(COALESCE(t.plt_modified_on, t.plt_created_on) AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS saved_on_text,
       (t.plt_opens_with
        AND NOT EXISTS (SELECT 1
                          FROM inventory.price_list_template o
                         WHERE o.plt_company_id = t.plt_company_id
                           AND o.plt_opens_with
                           AND o.plt_is_deleted = false
                           AND (COALESCE(o.plt_modified_on, o.plt_created_on), o.plt_id)
                               > (COALESCE(t.plt_modified_on, t.plt_created_on), t.plt_id))) AS opens_with,
       to_char(COALESCE(t.plt_modified_on, t.plt_created_on) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS modified_on
  FROM inventory.price_list_template t
  CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(t.plt_choices -> 'groupIds') = 'array'
                                  THEN jsonb_array_length(t.plt_choices -> 'groupIds') ELSE 0 END AS n_groups,
                             CASE WHEN jsonb_typeof(t.plt_choices -> 'brandIds') = 'array'
                                  THEN jsonb_array_length(t.plt_choices -> 'brandIds') ELSE 0 END AS n_brands,
                             CASE WHEN jsonb_typeof(t.plt_choices -> 'categoryIds') = 'array'
                                  THEN jsonb_array_length(t.plt_choices -> 'categoryIds') ELSE 0 END AS n_categories) k
  LEFT JOIN sales.customers c ON c.cus_id::text = t.plt_choices ->> 'customerId'
  LEFT JOIN public.user_master u ON u.usr_id = COALESCE(t.plt_modified_by, t.plt_created_by)
 WHERE t.plt_company_id::text = 'icompany_id'
   AND t.plt_is_deleted = false
 ORDER BY lower(t.plt_name), t.plt_created_on, t.plt_id$g239$),
(240, 'PRICE LIST - WHATSAPP RECIPIENTS',
 'Price List (menu 317, plan-price-list-2026-12-14 4.2), the WhatsApp popup''s "+ Customers of a group / area" (F3) and the rows it adds: the company''s customers (sales.customers active, not deleted, company NULL or the company) with their WhatsApp facts from the ledger (one partyId). Run by GET /price-list/send/customers. Tokens (always sent, '''' = any, compared as text): icompany_id, icustomer_id, igroup_id, iarea_id. Search: name, area, number. number = led_whatsapp_no, else led_phone1, else led_phone2; number_from = WHATSAPP / PHONE1 / PHONE2 / '''' (the WhatsApp module''s WaPhoneSource); lang = led_wa_lang, '''' = the company default (whatsapp.default_language); stopped_on_text = led_wa_all_off_on (STOP); last_sent_text = the customer''s newest Sent row in this company (decision 8), IST 12-hour text. Hidden: customer_id, number_from, lang, level_id, allow_promotion.',
 'name', 'Ascending', 'Desktop', true, false, 'system',
$g240$SELECT c.cus_id::text AS customer_id,
       c.cus_name AS name,
       COALESCE(a.arm_name, '') AS area,
       COALESCE(g.cgr_name, '') AS group_name,
       COALESCE(NULLIF(btrim(l.led_whatsapp_no), ''), NULLIF(btrim(l.led_phone1), ''),
                NULLIF(btrim(l.led_phone2), ''), '') AS number,
       CASE WHEN NULLIF(btrim(l.led_whatsapp_no), '') IS NOT NULL THEN 'WHATSAPP'
            WHEN NULLIF(btrim(l.led_phone1), '') IS NOT NULL THEN 'PHONE1'
            WHEN NULLIF(btrim(l.led_phone2), '') IS NOT NULL THEN 'PHONE2'
            ELSE '' END AS number_from,
       COALESCE(l.led_wa_lang, '') AS lang,
       COALESCE(to_char(l.led_wa_all_off_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM'), '') AS stopped_on_text,
       c.cus_price_level_id AS level_id,
       COALESCE(p.ipl_name, '') AS level_name,
       c.cus_allow_promotion AS allow_promotion,
       COALESCE((SELECT to_char(max(x.pls_sent_on) AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM')
                   FROM inventory.price_list_sent x
                  WHERE x.pls_customer_id = c.cus_id
                    AND x.pls_company_id::text = 'icompany_id'), '') AS last_sent_text
  FROM sales.customers c
  JOIN accounts.acc_ledger_master l ON l.led_id = c.cus_id
  LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN sales.cust_groups g ON g.cgr_id = c.cus_group_id
  LEFT JOIN inventory.item_price_levels p ON p.ipl_id = c.cus_price_level_id
 WHERE c.cus_is_active = true
   AND c.cus_is_deleted = false
   AND (c.cus_company_id IS NULL OR c.cus_company_id::text = 'icompany_id')
   AND ('icustomer_id' = '' OR c.cus_id::text = 'icustomer_id')
   AND ('igroup_id' = '' OR c.cus_group_id::text = 'igroup_id')
   AND ('iarea_id' = '' OR c.cus_area_id::text = 'iarea_id')
 ORDER BY lower(c.cus_name), c.cus_id$g240$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_notes, grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, v.fld, false, 'system'
  FROM (VALUES
        ('01a2129c-2380-7000-8000-000000238001'::uuid, 238::bigint, 1::integer, 'When'::text, 'sent_on_text'::text, 'Text'::text, 12.00::numeric, 'Left'::text, true::boolean, false::boolean, 'PRICE LIST - SENT'::text)
       ,('01a2129c-2380-7000-8000-000000238002', 238,  2, 'Customer'    , 'customer'       , 'Text'   , 15.00, 'Left'  , true , true , 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238003', 238,  3, 'Number'      , 'number'         , 'Text'   ,  9.00, 'Left'  , true , true , 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238004', 238,  4, 'Way'         , 'way'            , 'Text'   ,  9.00, 'Left'  , true , false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238005', 238,  5, 'As on'       , 'as_on_text'     , 'Text'   ,  7.00, 'Left'  , true , false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238006', 238,  6, 'Their list'  , 'their_list'     , 'Text'   , 15.00, 'Left'  , true , false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238007', 238,  7, 'Rows'        , 'row_count'      , 'Number' ,  5.00, 'Right' , true , false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238008', 238,  8, 'Pages'       , 'page_count'     , 'Number' ,  5.00, 'Right' , true , false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238009', 238,  9, 'Status'      , 'status'         , 'Text'   ,  9.00, 'Left'  , true , false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238010', 238, 10, 'By'          , 'sent_by'        , 'Text'   ,  6.00, 'Left'  , true , false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238011', 238, 11, 'Template'    , 'template_name'  , 'Text'   ,  8.00, 'Left'  , true , false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238012', 238, 12, 'Sent id'     , 'sent_id'        , 'Text'   ,  0.00, 'Left'  , false, false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238013', 238, 13, 'Sent at'     , 'sent_on'        , 'Text'   ,  0.00, 'Left'  , false, false, 'PRICE LIST - SENT')
       ,('01a2129c-2380-7000-8000-000000238014', 238, 14, 'Way code'    , 'way_code'       , 'Text'   ,  0.00, 'Left'  , false, false, 'PRICE LIST - SENT')
       ,('01a2129c-2390-7000-8000-000000239001', 239,  1, 'Template'    , 'name'           , 'Text'   , 35.00, 'Left'  , true , true , 'PRICE LIST - TEMPLATES')
       ,('01a2129c-2390-7000-8000-000000239002', 239,  2, 'Summary'     , 'summary'        , 'Text'   , 30.00, 'Left'  , true , false, 'PRICE LIST - TEMPLATES')
       ,('01a2129c-2390-7000-8000-000000239003', 239,  3, 'Saved by'    , 'saved_by'       , 'Text'   , 12.00, 'Left'  , true , false, 'PRICE LIST - TEMPLATES')
       ,('01a2129c-2390-7000-8000-000000239004', 239,  4, 'Saved on'    , 'saved_on_text'  , 'Text'   , 15.00, 'Left'  , true , false, 'PRICE LIST - TEMPLATES')
       ,('01a2129c-2390-7000-8000-000000239005', 239,  5, 'Opens with'  , 'opens_with'     , 'Boolean',  8.00, 'Center', true , false, 'PRICE LIST - TEMPLATES')
       ,('01a2129c-2390-7000-8000-000000239006', 239,  6, 'Template id' , 'template_id'    , 'Text'   ,  0.00, 'Left'  , false, false, 'PRICE LIST - TEMPLATES')
       ,('01a2129c-2390-7000-8000-000000239007', 239,  7, 'Modified at' , 'modified_on'    , 'Text'   ,  0.00, 'Left'  , false, false, 'PRICE LIST - TEMPLATES')
       ,('01a2129c-2400-7000-8000-000000240001', 240,  1, 'Customer'    , 'name'           , 'Text'   , 26.00, 'Left'  , true , true , 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240002', 240,  2, 'Area'        , 'area'           , 'Text'   , 13.00, 'Left'  , true , true , 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240003', 240,  3, 'Group'       , 'group_name'     , 'Text'   , 13.00, 'Left'  , true , false, 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240004', 240,  4, 'Number'      , 'number'         , 'Text'   , 13.00, 'Left'  , true , true , 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240005', 240,  5, 'Level'       , 'level_name'     , 'Text'   , 11.00, 'Left'  , true , false, 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240006', 240,  6, 'Stopped on'  , 'stopped_on_text', 'Text'   , 12.00, 'Left'  , true , false, 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240007', 240,  7, 'Last sent'   , 'last_sent_text' , 'Text'   , 12.00, 'Left'  , true , false, 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240008', 240,  8, 'Customer id' , 'customer_id'    , 'Text'   ,  0.00, 'Left'  , false, false, 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240009', 240,  9, 'From'        , 'number_from'    , 'Text'   ,  0.00, 'Left'  , false, false, 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240010', 240, 10, 'Language'    , 'lang'           , 'Text'   ,  0.00, 'Left'  , false, false, 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240011', 240, 11, 'Level id'    , 'level_id'       , 'Number' ,  0.00, 'Right' , false, false, 'PRICE LIST - WHATSAPP RECIPIENTS')
       ,('01a2129c-2400-7000-8000-000000240012', 240, 12, 'Offers OK'   , 'allow_promotion', 'Boolean',  0.00, 'Center', false, false, 'PRICE LIST - WHATSAPP RECIPIENTS')
       ) v(id, grid, no, name, fld, typ, width, align, visible, filter, grid_name)
 WHERE EXISTS (SELECT 1 FROM fixed.grid_details d
                WHERE d.grid_id = v.grid AND d.grid_name = v.grid_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.grid_columns e
                    WHERE e.grid_id = v.grid AND e.grid_column_number = v.no AND e.grid_column_is_deleted = false)
ON CONFLICT (grid_column_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));

-- ── 7 · ui_tables 101 PRICE LIST - WHATSAPP SEND + its columns ─────────────
INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES
    (101, 'PRICE LIST - WHATSAPP SEND', true, 'Desktop', true, false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
        ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
        ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, v.tbl, v.no, v.name, v.width, true, v.focus, v.no, false, true, false, 'system'
  FROM (VALUES
    (3038::bigint, 101::bigint, 0::bigint, 'Send'::text, 3.35::numeric, true::boolean, 'PRICE LIST - WHATSAPP SEND'::text)
   ,(3039, 101, 1, 'Customer'   , 17.66, false, 'PRICE LIST - WHATSAPP SEND')
   ,(3040, 101, 2, 'Area'       ,  9.39, false, 'PRICE LIST - WHATSAPP SEND')
   ,(3041, 101, 3, 'Number'     , 11.62, false, 'PRICE LIST - WHATSAPP SEND')
   ,(3042, 101, 4, 'From'       , 10.73, false, 'PRICE LIST - WHATSAPP SEND')
   ,(3043, 101, 5, 'Their list' , 22.35, false, 'PRICE LIST - WHATSAPP SEND')
   ,(3044, 101, 6, 'Status'     , 21.90, false, 'PRICE LIST - WHATSAPP SEND')
       ) v(id, tbl, no, name, width, focus, tbl_name)
 WHERE EXISTS (SELECT 1 FROM fixed.ui_tables t
                WHERE t.ui_tbl_id = v.tbl AND t.ui_tbl_name = v.tbl_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e
                    WHERE e.ui_tbl_clm_table_id = v.tbl AND e.ui_tbl_clm_no = v.no AND e.ui_tbl_clm_is_deleted = false)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.ui_tables', 'ui_tbl_id'),
              GREATEST((SELECT COALESCE(max(ui_tbl_id), 1) FROM fixed.ui_tables),
                       (SELECT last_value FROM fixed.ui_tables_ui_tbl_id_seq)));
SELECT setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'),
              GREATEST((SELECT COALESCE(max(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns),
                       (SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq)));

-- ── 8 · dropdown 89 CUSTOMERS - THIS COMPANY (decision 20) ─────────────────
INSERT INTO fixed.dropdown_details
       (dropdown_id, dropdown_name, dropdown_description, dropdown_sql,
        dropdown_sort_order, dropdown_sort_column, dropdown_completion,
        dropdown_max_visible_items, dropdown_show_header, dropdown_width,
        dropdown_device_type, dropdown_created_by)
SELECT v.id, v.name, v.descr, v.dsql, 'asc', 'cus_name', 'cus_name', 10, true, 0, 'Desktop', 'system'
  FROM (VALUES
    (89, 'CUSTOMERS - THIS COMPANY'::text,
     'Price List (menu 317, plan-price-list-2026-12-14 decision 20) Customer picker (F8 More filters, WhatsApp popup + Customer F2): this company''s customers and the shared ones (cus_company_id NULL), active, not deleted, by name, with area and price level. Dropdown 39 CUSTOMERS stays for the other forms. Param icompany_id, always sent; compared as text, never cast.'::text,
$d89$SELECT c.cus_id,
       c.cus_name,
       COALESCE(a.arm_name, '') AS area,
       COALESCE(p.ipl_name, '') AS level
  FROM sales.customers c
  LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN inventory.item_price_levels p ON p.ipl_id = c.cus_price_level_id
 WHERE c.cus_is_active = true
   AND c.cus_is_deleted = false
   AND (c.cus_company_id IS NULL OR c.cus_company_id::text = 'icompany_id')
 ORDER BY c.cus_name$d89$::text)
       ) v(id, name, descr, dsql)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.dropdown_details d
                    WHERE d.dropdown_id = v.id OR upper(d.dropdown_name) = v.name);

INSERT INTO fixed.dropdown_columns
       (dropdown_columns_id, dropdown_columns_dropdown_id, dropdown_columns_no, dropdown_columns_data_type,
        dropdown_columns_name, dropdown_columns_alias, dropdown_columns_width,
        dropdown_columns_visiblity, dropdown_columns_allignment, dropdown_columns_filter,
        dropdown_columns_sql_name, dropdown_columns_created_by)
SELECT v.id, v.dd, v.no, v.dtype, v.name, NULL, v.width, v.visible, v.align, v.filter, v.field, 'system'
  FROM (VALUES
    ('01a2129c-8900-7000-8000-000000000890'::uuid, 89, 0, 'Text'::text, '#'::text  , 10.00::numeric, false::boolean, 'Left'::text, false::boolean, 'cus_id'::text)
   ,('01a2129c-8900-7000-8000-000000000891'      , 89, 1, 'Text'      , 'Customer' , 55.00         , true          , 'Left'      , true          , 'cus_name')
   ,('01a2129c-8900-7000-8000-000000000892'      , 89, 2, 'Text'      , 'Area'     , 25.00         , true          , 'Left'      , true          , 'area')
   ,('01a2129c-8900-7000-8000-000000000893'      , 89, 3, 'Text'      , 'Level'    , 20.00         , true          , 'Left'      , false         , 'level')
       ) v(id, dd, no, dtype, name, width, visible, align, filter, field)
 WHERE EXISTS (SELECT 1 FROM fixed.dropdown_details d
                WHERE d.dropdown_id = v.dd AND upper(d.dropdown_name) = 'CUSTOMERS - THIS COMPANY')
   AND NOT EXISTS (SELECT 1 FROM fixed.dropdown_columns c
                    WHERE c.dropdown_columns_dropdown_id = v.dd AND c.dropdown_columns_no = v.no)
ON CONFLICT (dropdown_columns_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.dropdown_details', 'dropdown_id'),
              GREATEST((SELECT COALESCE(max(dropdown_id), 1) FROM fixed.dropdown_details),
                       (SELECT last_value FROM fixed.dropdown_details_dropdown_id_seq)));

-- ── 9 · registry (Db_Table_Master.sql owns these rows) ─────────────────────
INSERT INTO public.db_table_master (dtm_id, dtm_schema, dtm_table, dtm_name, dtm_kind, dtm_module, dtm_col_prefix,
  dtm_menu_id, dtm_write_mode, dtm_retention_days, dtm_description, dtm_is_active, dtm_sync_col)
SELECT v.id, v.sch, v.tbl, v.name, v.kind, v.module, v.prefix,
       (SELECT m.menu_id FROM fixed.menu_master m WHERE m.menu_id = 317),
       v.write_mode, v.keep_days, v.descr, true, v.sync_col
  FROM (VALUES
 (944, 'inventory', 'price_list_template', 'Price List Template', 'METADATA', 'INVENTORY', 'plt_', 'EDITABLE', NULL::integer,
  'A saved set of Price List choices (menu 317): everything except company, branch and As on. Company-wide; no unique name (two offline branches may both save one); one may open the screen.',
  'plt_sync_date'),
 (945, 'inventory', 'price_list_sent', 'Price List Sent', 'LOG', 'INVENTORY', 'pls_', 'APPEND_ONLY', NULL::integer,
  'One row per customer (or typed number) per Price List sent on WhatsApp: number, language, As on, levels, units, paper, template, greeting, message, the chat text, rows and pages. No copy of the PDF.',
  'pls_sync_date')
  ) v(id, sch, tbl, name, kind, module, prefix, write_mode, keep_days, descr, sync_col)
 WHERE NOT EXISTS (SELECT 1 FROM public.db_table_master d
                    WHERE d.dtm_schema::text = v.sch AND d.dtm_table::text = v.tbl)
ON CONFLICT (dtm_id) DO NOTHING;
