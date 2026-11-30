-- ═══════════════════════════════════════════════════════════════════════════
--  Kit phase 1, Phase B1 (transactions): Stock Conversion, menu 43   2026-11-28
--  Folder: prisma/migrations/20261130100000_kit_p1_b1_stock_conversion/
--  (share copies: Shared/Prathap/inventory/sql/20261130100000_kit_p1_b1_stock_conversion.sql
--  and Shared/Prathap/admin/sql/kit-p1-b1-migration.sql, run by
--  run-kit-p1-b1-apply.sh, checked by kit-p1-b1-assert.sql).
--
--  Plan: Shared/Prathap/inventory/kit-repack/plan-kit-phase-1-2026-11-27.md
--  section 9 (9.1 tables, 9.2 CHECK widenings, 9.3 menus / registries /
--  seeds), with 10.4 (refusal wording), 11 (what posting stores), 15 (rights)
--  and 16 (offline). The user: go, N1-N5 as recommended, 2026-11-28. Binding
--  UI: kit_repack_mockup_4_repack.png (v3), kit_repack_mockup_5_make_break.png
--  (v4). Sorts after 20261129100200_kit_p1_a_wording_2. Every id and name
--  below was read from the live dev DB on 2026-11-28 (ids re-checked: the
--  plan's B1 ids were all still free; ui_table_columns start at 2940).
--
--   0 · guard: an id or name taken by something else stops the migration.
--   1 · five tables, all PARTITION BY LIST (*_acc_year), PK (id, acc_year):
--         stock.stock_conversion        (scv_)  the entry: MAKE | BREAK,
--                                       numbered per device, DRAFT -> POSTED
--                                       -> CANCELLED, totals, the two shadow
--                                       stock vouchers and the accounts voucher
--         stock.stock_conversion_item   (scvi_) made lines (Make) / broken
--                                       lines (Break)
--         stock.stock_conversion_use    (scvu_) Make only: made line x recipe
--                                       line, the recipe frozen at save
--         stock.stock_conversion_input  (scvn_) What goes in (Make) / What
--                                       comes back (Break)
--         stock.stock_conversion_scrap  (scvs_) scrap / by-product lines
--       Value-shape CHECKs only; NO UNIQUE on any child; on the entry only the
--       per-DEVICE number (ux_scv_slno) and the per-branch refno that carries
--       the device code (ux_scv_refno), both partial. The voucher links
--       (scv_out_svh_id, scv_in_svh_id, scv_acc_voucher_id) and the Break's
--       source Make (scvi_src_*) carry no FK, as pi_posted_voucher_id and the
--       label_job sources: rows may reach the cloud in either order.
--   2 · sync triggers + pending index on the five (zz_sync_mark_dirty,
--       zz_sync_log_delete, ix_sync_pending_*), skipped where the sync
--       functions are absent (the VPS). No other trigger, no function.
--   3 · public.ensure_acc_year_partitions: the live body (read back with
--       pg_get_functiondef on 2026-11-28; last redefined by
--       20261126100000_sticker_printing_sp1) copied forward unchanged, the five
--       tables added after label_job_line, parent before child, before the
--       stock engine's call; partitions back-filled for every year
--       public.txn_status_log has a partition for (2024-2025 .. 2027-2028 on
--       dev).
--   4 · CHECK widenings, value lists only (the live list read back, one value
--       appended): public.txn_status_log.ck_tsl_src_doc_type and
--       inventory.item_price_change_log.ck_ipcl_source + 'STOCK_CONVERSION'.
--       The stock CHECKs need nothing (ck_svh_voucher_type / ck_sml_txn_type
--       already allow REPACK_IN / REPACK_OUT; ck_sml_src_module has STOCK).
--   5 · menu 43 "Stock Conversion" under 4 (Stock) at 32.00, verbs
--       {VIEW,CREATE,EDIT,PRINT,EXPORT,POST,CANCEL}; no user_menus rows (the
--       admin ticks each right, rule 11-20).
--   6 · N1 / N2: ledger roles PACKING_CHARGES ("Packing Charges") and
--       PACKING_LOSS ("Packing Loss"), both Direct Expenses; the catalogue
--       accounts.fn_ledger_map_catalogue() restated from its live body with
--       the two rows appended (else the boot seed aborts); mapped by
--       accounts.fn_seed_ledger_map(true, ...) as 20261026100000 did for
--       LOADING_CHARGES (a fresh database maps them at its first boot seed).
--   7 · N2: voucher type SCV "Stock Conversion" (BOTH, STOCK_JOURNAL, affects
--       accounts + inventory, menu 43), looked up by CODE; its id is a
--       sequence value.
--   8 · print purpose STOCK_CONVERSION (STOCK / STOCK_CONVERSION, sort 112).
--   9 · N4: setting inventory.empty_bag_item (INVENTORY / Stock, UUID, max
--       scope COMPANY), "Empty bag scrap item".
--  10 · public.db_table_master 1013-1017 (the 10xx STOCK block).
--  11 · fixed.ui_tables 94-98 + columns 2940-3012 (pictures 4 / 5).
--  12 · grids 225 MAIN LIST - STOCK CONVERSION, 227 POPUP - ITEMS MADE FROM AN
--       INPUT, 228 POPUP - MADE STOCK TO BREAK + columns (226 is B2's).
--  13 · dropdowns 85 ITEMS - SCRAP, 86 ITEMS - MADE FROM, 87 ITEMS - USED AS
--       INPUT + columns.
--  14 · wording (notes 120), 36 rows: the 33 SCV_ codes of plan section 10.4
--       (SCV_RIGHT_* one row per right) and its
--       APP_SETTING_EMPTY_BAG_ITEM_INVALID, + SCV_INPUT_NO_STOCK (the Phase A
--       review's offline pair: a recipe input that became "No stock of its
--       own" at another branch), + STOCK_GODOWN_FROZEN (the user, 2026-11-28:
--       it had no row; worded for every stock post / cancel / recall);
--       catalogue 2026-11-29.3 -> 2026-11-29.4.
--
--  Seed files carrying the same rows: Menu_Master.sql, Db_Table_Master.sql,
--  Ui_Tables.sql, Ui_Table_Columns.sql, Grid_Details.sql, Grid_Columns.sql,
--  Dropdown_Details.sql, Dropdown_Columns.sql, Acc_Voucher_Types_Register.sql
--  (SCV -> menu 43 on a fresh database), Error_Messages.json (version
--  2026-11-29.4). The ledger roles, the voucher type, the print purpose and
--  the setting have no seed file: this migration is their copy (the ledger
--  map is applied again by Acc_Ledger_Map.sql at every boot). Prisma: NEW
--  stocks/stockConversion*.prisma (5 models) + back-relations in
--  public/company.prisma, public/branchMaster.prisma,
--  fixed/deviceListMaster.prisma, inventory/godownMaster.prisma,
--  sales/employeeMaster.prisma, inventory/itemMaster.prisma,
--  inventory/itemUnitConversion.prisma, stocks/stockLot.prisma.
--  Grid and dropdown SQL hold no comment marker; their tokens are always
--  sent and compared as text, never cast. Re-runnable: applied twice in one
--  transaction the second run changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard: ids and names must be free or already ours ─────────────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('menu %s is "%s" (parent %s)', m.menu_id, m.menu_name, m.menu_parent) AS x
          FROM fixed.menu_master m
         WHERE (m.menu_id = 43 AND m.menu_name IS DISTINCT FROM 'Stock Conversion')
            OR (m.menu_id <> 43 AND m.menu_parent = 4 AND m.menu_name = 'Stock Conversion')
        UNION ALL
        SELECT format('grid %s is "%s"', g.grid_id, g.grid_name)
          FROM fixed.grid_details g
          JOIN (VALUES (225::bigint, 'MAIN LIST - STOCK CONVERSION'::text),
                       (227, 'POPUP - ITEMS MADE FROM AN INPUT'),
                       (228, 'POPUP - MADE STOCK TO BREAK')) v(id, name)
            ON v.id = g.grid_id OR upper(g.grid_name) = v.name
         WHERE (g.grid_id, upper(g.grid_name)) IS DISTINCT FROM (v.id, v.name)
        UNION ALL
        SELECT format('grid column %s (grid %s no %s)', c.grid_column_id, c.grid_id, c.grid_column_number)
          FROM fixed.grid_columns c
         WHERE (c.grid_column_id::text LIKE '01a2129c-2250-7000-8000-%'
             OR c.grid_column_id::text LIKE '01a2129c-2270-7000-8000-%'
             OR c.grid_column_id::text LIKE '01a2129c-2280-7000-8000-%')
           AND (c.grid_id, c.grid_column_number)
               IS DISTINCT FROM (substr(c.grid_column_id::text, 10, 3)::bigint, right(c.grid_column_id::text, 3)::int)
        UNION ALL
        SELECT format('ui_tables %s is "%s"', t.ui_tbl_id, t.ui_tbl_name)
          FROM fixed.ui_tables t
          JOIN (VALUES (94::bigint, 'STOCK CONVERSION - ITEMS MADE'::text),
                       (95, 'STOCK CONVERSION - WHAT GOES IN'),
                       (96, 'STOCK CONVERSION - SCRAP'),
                       (97, 'STOCK CONVERSION - BREAK ITEMS'),
                       (98, 'STOCK CONVERSION - WHAT COMES BACK')) v(id, name)
            ON v.id = t.ui_tbl_id
         WHERE t.ui_tbl_name IS DISTINCT FROM v.name
        UNION ALL
        SELECT format('ui_table_columns %s belongs to table %s no %s', c.ui_tbl_clm_id, c.ui_tbl_clm_table_id, c.ui_tbl_clm_no)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_id BETWEEN 2940 AND 3012
           AND COALESCE(c.ui_tbl_clm_table_id, -1) NOT IN (94, 95, 96, 97, 98)
        UNION ALL
        SELECT format('dropdown %s is "%s"', d.dropdown_id, d.dropdown_name)
          FROM fixed.dropdown_details d
          JOIN (VALUES (85, 'ITEMS - SCRAP'::text), (86, 'ITEMS - MADE FROM'), (87, 'ITEMS - USED AS INPUT')) v(id, name)
            ON v.id = d.dropdown_id OR upper(d.dropdown_name) = v.name
         WHERE (d.dropdown_id, upper(d.dropdown_name)) IS DISTINCT FROM (v.id, v.name)
        UNION ALL
        SELECT format('dropdown column %s (dropdown %s no %s)', c.dropdown_columns_id,
                      c.dropdown_columns_dropdown_id, c.dropdown_columns_no)
          FROM fixed.dropdown_columns c
         WHERE (c.dropdown_columns_id::text LIKE '01a2129c-8500-7000-8000-%'
             OR c.dropdown_columns_id::text LIKE '01a2129c-8600-7000-8000-%'
             OR c.dropdown_columns_id::text LIKE '01a2129c-8700-7000-8000-%')
           AND (c.dropdown_columns_dropdown_id, c.dropdown_columns_no)
               IS DISTINCT FROM (substr(c.dropdown_columns_id::text, 10, 2)::int, right(c.dropdown_columns_id::text, 1)::int)
        UNION ALL
        SELECT format('db_table_master %s is %s.%s', d.dtm_id, d.dtm_schema, d.dtm_table)
          FROM public.db_table_master d
          JOIN (VALUES (1013, 'stock_conversion'::text), (1014, 'stock_conversion_item'), (1015, 'stock_conversion_use'),
                       (1016, 'stock_conversion_input'), (1017, 'stock_conversion_scrap')) v(id, tbl)
            ON v.id = d.dtm_id OR (d.dtm_schema = 'stock' AND d.dtm_table = v.tbl)
         WHERE (d.dtm_id, d.dtm_schema::text, d.dtm_table::text) IS DISTINCT FROM (v.id, 'stock', v.tbl)
        UNION ALL
        SELECT format('setting %s (%s, %s)', s.asd_key, s.asd_data_type, s.asd_max_scope)
          FROM public.app_setting_def s
         WHERE s.asd_key = 'inventory.empty_bag_item'
           AND (s.asd_data_type::text, s.asd_max_scope::text) IS DISTINCT FROM ('UUID', 'COMPANY')
        UNION ALL
        SELECT format('print purpose %s (%s / %s, id %s)', p.ppo_code, p.ppo_src_module, p.ppo_doc_type, p.ppo_id)
          FROM public.print_purpose p
         WHERE (p.ppo_id = '01a2129c-9043-7000-8000-000000000043'::uuid
                OR (p.ppo_company_id IS NULL AND lower(p.ppo_code::text) = 'stock_conversion' AND p.ppo_is_deleted = false))
           AND (p.ppo_id, upper(p.ppo_code::text), p.ppo_src_module::text, p.ppo_doc_type::text)
               IS DISTINCT FROM ('01a2129c-9043-7000-8000-000000000043'::uuid, 'STOCK_CONVERSION', 'STOCK', 'STOCK_CONVERSION')
        UNION ALL
        SELECT format('voucher type %s "%s" (%s / %s)', t.vchr_type_code, t.vchr_type_name, t.vchr_category, t.vchr_nature)
          FROM accounts.acc_voucher_types t
         WHERE (t.vchr_type_code = 'SCV' OR (t.vchr_company_id IS NULL AND t.vchr_type_name = 'Stock Conversion'))
           AND (t.vchr_type_code::text, t.vchr_type_name::text, t.vchr_category::text, t.vchr_nature::text)
               IS DISTINCT FROM ('SCV', 'Stock Conversion', 'BOTH', 'STOCK_JOURNAL')
        UNION ALL
        SELECT format('ledger role %s (%s / %s / %s)', r.alr_role, r.alr_group, r.alr_want_type, r.alr_want_nature)
          FROM accounts.acc_ledger_role r
         WHERE r.alr_role IN ('PACKING_CHARGES', 'PACKING_LOSS')
           AND (r.alr_group::text, r.alr_want_type::text, r.alr_want_nature::text) IS DISTINCT FROM ('SHARED', 'EXPENSE', 'Expenses')
        UNION ALL
        SELECT format('table stock.%s exists and is not partitioned', c.relname)
          FROM pg_class c
         WHERE c.relnamespace = 'stock'::regnamespace
           AND c.relname IN ('stock_conversion', 'stock_conversion_item', 'stock_conversion_use',
                             'stock_conversion_input', 'stock_conversion_scrap')
           AND c.relkind <> 'p'
        UNION ALL
        SELECT format('table stock.%s exists without %s', v.tbl, v.col)
          FROM (VALUES ('stock_conversion'::text, 'scv_mode'::text), ('stock_conversion_item', 'scvi_conversion_id'),
                       ('stock_conversion_use', 'scvu_conversion_id'), ('stock_conversion_input', 'scvn_conversion_id'),
                       ('stock_conversion_scrap', 'scvs_conversion_id')) v(tbl, col)
         WHERE to_regclass('stock.' || v.tbl) IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                            WHERE a.attrelid = to_regclass('stock.' || v.tbl)
                              AND a.attname = v.col AND NOT a.attisdropped)
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Kit phase 1 B1: ids or names already taken: %. Pick free ones here, in the seed files and in the server / Qt code.', v_clash;
    END IF;
END $$;


-- ── 1 · the five tables (plan 9.1) ────────────────────────────────────────
-- Column order = the Prisma field order. Money / qty columns are numeric;
-- every figure is w/o GST (the stock ledger's footing, plan 4.1).

-- 1a · stock.stock_conversion: the entry
CREATE TABLE IF NOT EXISTS stock.stock_conversion (
    scv_id                  uuid           NOT NULL DEFAULT uuidv7(),
    scv_acc_year            character(9)   NOT NULL,
    scv_company_id          uuid           NOT NULL,
    scv_branch_id           uuid           NOT NULL,
    scv_tenant_id           uuid,
    scv_device_id           uuid           NOT NULL,
    scv_session_id          uuid,
    scv_mode                varchar(10)    NOT NULL,
    scv_slno                bigint         NOT NULL,
    scv_refno               varchar(100)   NOT NULL,
    scv_doc_date            date           NOT NULL,
    scv_doc_datetime        timestamptz(6) NOT NULL DEFAULT now(),
    scv_to_godown_id        uuid           NOT NULL,
    scv_from_godown_id      uuid,
    scv_packed_by_emp_id    uuid,
    scv_remarks             varchar(250),
    scv_status              varchar(20)    NOT NULL DEFAULT 'DRAFT',
    scv_line_count          integer        NOT NULL DEFAULT 0,
    scv_made_qty            numeric(18,6)  NOT NULL DEFAULT 0,
    scv_input_value         numeric(18,2)  NOT NULL DEFAULT 0,
    scv_packing_value       numeric(18,2)  NOT NULL DEFAULT 0,
    scv_scrap_value         numeric(18,2)  NOT NULL DEFAULT 0,
    scv_written_off_value   numeric(18,2)  NOT NULL DEFAULT 0,
    scv_made_value          numeric(18,2)  NOT NULL DEFAULT 0,
    scv_out_svh_id          uuid,
    scv_in_svh_id           uuid,
    scv_acc_voucher_id      uuid,
    scv_link_src_module     varchar(20),
    scv_link_src_doc_type   varchar(30),
    scv_link_src_doc_id     uuid,
    scv_link_src_acc_year   character(9),
    scv_version_no          integer        NOT NULL DEFAULT 1,
    scv_posted_on           timestamptz(6),
    scv_posted_by           text,
    scv_cancelled_on        timestamptz(6),
    scv_cancelled_by        text,
    scv_cancel_reason       varchar(250),
    scv_is_deleted          boolean        NOT NULL DEFAULT false,
    scv_sync_date           timestamptz(6),
    scv_created_on          timestamptz(6) NOT NULL DEFAULT now(),
    scv_created_by          text,
    scv_modified_on         timestamptz(6),
    scv_modified_by         text,
    CONSTRAINT pk_stock_conversion PRIMARY KEY (scv_id, scv_acc_year),
    CONSTRAINT ck_scv_acc_year CHECK (scv_acc_year ~ '^[0-9]{4}-[0-9]{4}$'
                                      AND right(scv_acc_year, 4)::integer = left(scv_acc_year, 4)::integer + 1),
    CONSTRAINT ck_scv_mode     CHECK (scv_mode IN ('MAKE', 'BREAK')),
    CONSTRAINT ck_scv_status   CHECK (scv_status IN ('DRAFT', 'POSTED', 'CANCELLED')),
    CONSTRAINT ck_scv_slno     CHECK (scv_slno > 0),
    CONSTRAINT ck_scv_version_no CHECK (scv_version_no >= 1),
    CONSTRAINT ck_scv_break_from_godown CHECK (scv_mode = 'MAKE' OR scv_from_godown_id IS NOT NULL),
    CONSTRAINT ck_scv_totals   CHECK (scv_line_count >= 0 AND scv_made_qty >= 0 AND scv_input_value >= 0
                                      AND scv_packing_value >= 0 AND scv_scrap_value >= 0
                                      AND scv_written_off_value >= 0 AND scv_made_value >= 0),
    CONSTRAINT ck_scv_link     CHECK (num_nonnulls(scv_link_src_module, scv_link_src_doc_type, scv_link_src_doc_id) IN (0, 3)
                                      AND (scv_link_src_acc_year IS NULL OR scv_link_src_doc_id IS NOT NULL)),
    CONSTRAINT ck_scv_cancel_reason CHECK (scv_status <> 'CANCELLED' OR length(btrim(COALESCE(scv_cancel_reason, ''))) > 0),
    CONSTRAINT fk_scv_company     FOREIGN KEY (scv_company_id)       REFERENCES public.companys (comp_id)               ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scv_branch      FOREIGN KEY (scv_branch_id)        REFERENCES public.branch_master (br_id)           ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scv_device      FOREIGN KEY (scv_device_id)        REFERENCES fixed.device_master (dev_id)           ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scv_to_godown   FOREIGN KEY (scv_to_godown_id)     REFERENCES inventory.godown_locations (gdl_id)    ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scv_from_godown FOREIGN KEY (scv_from_godown_id)   REFERENCES inventory.godown_locations (gdl_id)    ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scv_packed_by   FOREIGN KEY (scv_packed_by_emp_id) REFERENCES public.employee_master (emp_id)        ON UPDATE CASCADE ON DELETE RESTRICT
) PARTITION BY LIST (scv_acc_year);

-- Offline-safe numbering (plan 16.1): the serial is per DEVICE; the refno is
-- per branch and carries the device code (SCV/2026-2027/D14/00012), so two
-- counters or branches never collide at sync.
CREATE UNIQUE INDEX IF NOT EXISTS ux_scv_slno
    ON stock.stock_conversion (scv_acc_year, scv_company_id, scv_branch_id, scv_device_id, scv_slno)
 WHERE scv_is_deleted = false;
CREATE UNIQUE INDEX IF NOT EXISTS ux_scv_refno
    ON stock.stock_conversion (scv_acc_year, scv_company_id, scv_branch_id, scv_refno)
 WHERE scv_is_deleted = false;
CREATE INDEX IF NOT EXISTS ix_scv_list
    ON stock.stock_conversion (scv_company_id, scv_branch_id, scv_acc_year, scv_doc_date DESC, scv_doc_datetime DESC)
 WHERE scv_is_deleted = false;
CREATE INDEX IF NOT EXISTS ix_scv_link
    ON stock.stock_conversion (scv_link_src_doc_id, scv_link_src_acc_year, scv_link_src_doc_type)
 WHERE scv_link_src_doc_id IS NOT NULL AND scv_is_deleted = false;

COMMENT ON TABLE stock.stock_conversion IS 'Stock Conversion (menu 43, kit phase 1 B1): one Make (inputs -> packs / hampers; titled Repack when every line is a pack) or Break (a made lot -> its inputs back). Numbered per device (ux_scv_slno), refno SCV/<year>/<device code>/<serial>. DRAFT -> POSTED -> CANCELLED; a posted entry is never amended (Q5). Posting writes two shadow stock vouchers through StockPostingService (REPACK_OUT, then REPACK_IN; svh_link_src_* = STOCK / STOCK_CONVERSION / scv_id / year) and, under PERPETUAL, one accounts voucher of type SCV (DR INVENTORY / CR PACKING_CHARGES; DR PACKING_LOSS / CR INVENTORY). Every figure w/o GST.';
COMMENT ON COLUMN stock.stock_conversion.scv_acc_year IS 'The partition key: the entry''s financial year; its shadow stock vouchers and accounts voucher are in the same year.';
COMMENT ON COLUMN stock.stock_conversion.scv_mode IS 'MAKE | BREAK, fixed at the first save (SCV_MODE_LOCKED).';
COMMENT ON COLUMN stock.stock_conversion.scv_slno IS 'Per company + branch + year + DEVICE (ux_scv_slno), allocated at the first save under an advisory lock.';
COMMENT ON COLUMN stock.stock_conversion.scv_refno IS 'SCV/{accYear}/{deviceCode}/{00000}, e.g. SCV/2026-2027/D14/00012; unique per branch and year (ux_scv_refno).';
COMMENT ON COLUMN stock.stock_conversion.scv_to_godown_id IS 'Make: where the items made go. Break: where the inputs come back to.';
COMMENT ON COLUMN stock.stock_conversion.scv_from_godown_id IS 'Break: where the items broken are (required, ck_scv_break_from_godown). Make: NULL (each input row has its own From godown, scvn_godown_id).';
COMMENT ON COLUMN stock.stock_conversion.scv_made_qty IS 'Make: the qty made over all lines (base units). Break: the qty broken.';
COMMENT ON COLUMN stock.stock_conversion.scv_input_value IS 'Make: the REPACK_OUT value of the inputs. Break: the value that comes back.';
COMMENT ON COLUMN stock.stock_conversion.scv_made_value IS 'Make: the value of the items made (inputs into items + packing). Break: the value of the items broken (the REPACK_OUT value).';
COMMENT ON COLUMN stock.stock_conversion.scv_out_svh_id IS 'The REPACK_OUT shadow stock voucher (same acc year). No FK (as pi_posted_voucher_id).';
COMMENT ON COLUMN stock.stock_conversion.scv_in_svh_id IS 'The REPACK_IN shadow stock voucher (same acc year). No FK.';
COMMENT ON COLUMN stock.stock_conversion.scv_acc_voucher_id IS 'The accounts voucher (type SCV, PERPETUAL only; same acc year). No FK.';
COMMENT ON COLUMN stock.stock_conversion.scv_link_src_doc_id IS 'Kit phase C (made at a bill): the bill that made this entry; module / doc type / id all or none (ck_scv_link). NULL in phase 1.';
COMMENT ON COLUMN stock.stock_conversion.scv_cancel_reason IS 'Required when CANCELLED (ck_scv_cancel_reason); txn_status_log carries the same step.';


-- 1b · stock.stock_conversion_item: made lines (Make) / broken lines (Break)
CREATE TABLE IF NOT EXISTS stock.stock_conversion_item (
    scvi_id                 uuid           NOT NULL DEFAULT uuidv7(),
    scvi_acc_year           character(9)   NOT NULL,
    scvi_conversion_id      uuid           NOT NULL,
    scvi_company_id         uuid           NOT NULL,
    scvi_branch_id          uuid           NOT NULL,
    scvi_line_no            integer        NOT NULL,
    scvi_item_id            uuid           NOT NULL,
    scvi_uom_id             uuid           NOT NULL,
    scvi_qty                numeric(18,6)  NOT NULL,
    scvi_godown_id          uuid           NOT NULL,
    scvi_lot_id             uuid,
    scvi_batch_no           varchar(100),
    scvi_mfg_date           date,
    scvi_expiry_date        date,
    scvi_packing_rate       numeric(18,4)  NOT NULL DEFAULT 0,
    scvi_new_mrp            numeric(18,6),
    scvi_new_price          numeric(18,6),
    scvi_old_prices         jsonb,
    scvi_stickers           integer        NOT NULL DEFAULT 0,
    scvi_src_conversion_id  uuid,
    scvi_src_acc_year       character(9),
    scvi_cost_rate          numeric(18,6)  NOT NULL DEFAULT 0,
    scvi_value              numeric(18,2)  NOT NULL DEFAULT 0,
    scvi_is_deleted         boolean        NOT NULL DEFAULT false,
    scvi_sync_date          timestamptz(6),
    scvi_created_on         timestamptz(6) NOT NULL DEFAULT now(),
    scvi_created_by         text,
    scvi_modified_on        timestamptz(6),
    scvi_modified_by        text,
    CONSTRAINT pk_stock_conversion_item PRIMARY KEY (scvi_id, scvi_acc_year),
    CONSTRAINT ck_scvi_acc_year CHECK (scvi_acc_year ~ '^[0-9]{4}-[0-9]{4}$'
                                       AND right(scvi_acc_year, 4)::integer = left(scvi_acc_year, 4)::integer + 1),
    CONSTRAINT ck_scvi_line_no      CHECK (scvi_line_no >= 1),
    CONSTRAINT ck_scvi_qty          CHECK (scvi_qty > 0),
    CONSTRAINT ck_scvi_packing_rate CHECK (scvi_packing_rate >= 0),
    CONSTRAINT ck_scvi_new_prices   CHECK ((scvi_new_mrp IS NULL OR scvi_new_mrp > 0) AND (scvi_new_price IS NULL OR scvi_new_price > 0)),
    CONSTRAINT ck_scvi_stickers     CHECK (scvi_stickers >= 0),
    CONSTRAINT ck_scvi_expiry_order CHECK (scvi_expiry_date IS NULL OR scvi_mfg_date IS NULL OR scvi_expiry_date >= scvi_mfg_date),
    CONSTRAINT ck_scvi_src          CHECK ((scvi_src_conversion_id IS NULL) = (scvi_src_acc_year IS NULL)),
    CONSTRAINT ck_scvi_amounts      CHECK (scvi_cost_rate >= 0 AND scvi_value >= 0),
    CONSTRAINT fk_scvi_conversion FOREIGN KEY (scvi_conversion_id, scvi_acc_year) REFERENCES stock.stock_conversion (scv_id, scv_acc_year) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_scvi_item       FOREIGN KEY (scvi_item_id)   REFERENCES inventory.item_master (item_id)         ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvi_uom        FOREIGN KEY (scvi_uom_id)    REFERENCES inventory.item_unit_conversion (iuc_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvi_godown     FOREIGN KEY (scvi_godown_id) REFERENCES inventory.godown_locations (gdl_id)     ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvi_lot        FOREIGN KEY (scvi_lot_id)    REFERENCES stock.stock_lot (slt_id)                ON UPDATE CASCADE ON DELETE RESTRICT
) PARTITION BY LIST (scvi_acc_year);

-- No UNIQUE: line numbers are the service's (offline).
CREATE INDEX IF NOT EXISTS ix_scvi_doc
    ON stock.stock_conversion_item (scvi_conversion_id, scvi_acc_year, scvi_line_no)
 WHERE scvi_is_deleted = false;
CREATE INDEX IF NOT EXISTS ix_scvi_lot
    ON stock.stock_conversion_item (scvi_lot_id)
 WHERE scvi_lot_id IS NOT NULL AND scvi_is_deleted = false;
CREATE INDEX IF NOT EXISTS ix_scvi_src
    ON stock.stock_conversion_item (scvi_src_conversion_id, scvi_src_acc_year)
 WHERE scvi_src_conversion_id IS NOT NULL AND scvi_is_deleted = false;

COMMENT ON TABLE stock.stock_conversion_item IS 'Stock Conversion lines: Make = one row per item made (What comes out); Break = one row per made lot broken (What goes out). One item once per entry (SCV_ITEM_TWICE). No UNIQUE (offline).';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_uom_id IS 'The item''s base unit row (inventory.item_unit_conversion); qty is in base units.';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_godown_id IS 'Make: the To godown the item is made into. Break: the From godown it is broken from.';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_lot_id IS 'Make: the lot made, written at post (a blank batch gets the entry''s number, e.g. D14-00012). Break: the lot broken (required, SCV_BREAK_LOT_REQUIRED).';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_mfg_date IS 'Packed on (the entry''s date).';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_expiry_date IS 'Make: packed on + the item''s shelf life, never later than the earliest input lot taken (SCV_EXPIRY_AFTER_INPUT).';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_packing_rate IS 'Packing per 1 base unit, w/o GST (from the item''s Made from tab, editable).';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_new_mrp IS 'Q4: a typed MRP; at post it becomes the item''s MRP line at this branch from the post day (origin STOCK_CONVERSION).';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_new_price IS 'Q4: a typed RET (level 2); at post it becomes the price from the post day, below-cost judged on this Make''s cost with GST.';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_old_prices IS 'N5: the price figures a Q4 change replaced, written at post, so a cancel puts them back when the line is untouched since.';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_stickers IS 'Make: pack labels to print (default Qty when the item is ticked Sticker, else 0). Read by Sticker Printing in B2.';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_src_conversion_id IS 'Break: the posted Make (of this branch) that made the lot; with scvi_src_acc_year, both or none (ck_scvi_src). No FK.';
COMMENT ON COLUMN stock.stock_conversion_item.scvi_cost_rate IS 'w/o GST per base unit: Make = (its uses'' value + packing) / qty; Break = the REPACK_OUT cost.';


-- 1c · stock.stock_conversion_use: made line x recipe line (Make only)
CREATE TABLE IF NOT EXISTS stock.stock_conversion_use (
    scvu_id                 uuid           NOT NULL DEFAULT uuidv7(),
    scvu_acc_year           character(9)   NOT NULL,
    scvu_conversion_id      uuid           NOT NULL,
    scvu_company_id         uuid           NOT NULL,
    scvu_branch_id          uuid           NOT NULL,
    scvu_item_line_no       integer        NOT NULL,
    scvu_recipe_line_no     integer        NOT NULL,
    scvu_choice_no          smallint       NOT NULL DEFAULT 1,
    scvu_input_item_id      uuid           NOT NULL,
    scvu_qty_per_1          numeric(18,6)  NOT NULL,
    scvu_loss_pct           numeric(7,4)   NOT NULL DEFAULT 0,
    scvu_needed_qty         numeric(18,6)  NOT NULL,
    scvu_used_qty           numeric(18,6)  NOT NULL DEFAULT 0,
    scvu_value              numeric(18,2)  NOT NULL DEFAULT 0,
    scvu_scrap_value        numeric(18,2)  NOT NULL DEFAULT 0,
    scvu_written_off_value  numeric(18,2)  NOT NULL DEFAULT 0,
    scvu_out_line_no        integer,
    scvu_is_deleted         boolean        NOT NULL DEFAULT false,
    scvu_sync_date          timestamptz(6),
    scvu_created_on         timestamptz(6) NOT NULL DEFAULT now(),
    scvu_created_by         text,
    scvu_modified_on        timestamptz(6),
    scvu_modified_by        text,
    CONSTRAINT pk_stock_conversion_use PRIMARY KEY (scvu_id, scvu_acc_year),
    CONSTRAINT ck_scvu_acc_year CHECK (scvu_acc_year ~ '^[0-9]{4}-[0-9]{4}$'
                                       AND right(scvu_acc_year, 4)::integer = left(scvu_acc_year, 4)::integer + 1),
    CONSTRAINT ck_scvu_line_nos   CHECK (scvu_item_line_no >= 1 AND scvu_recipe_line_no >= 1 AND scvu_choice_no >= 1
                                         AND (scvu_out_line_no IS NULL OR scvu_out_line_no >= 1)),
    CONSTRAINT ck_scvu_qty_per_1  CHECK (scvu_qty_per_1 > 0),
    CONSTRAINT ck_scvu_loss_pct   CHECK (scvu_loss_pct >= 0 AND scvu_loss_pct < 100),
    CONSTRAINT ck_scvu_needed_qty CHECK (scvu_needed_qty > 0),
    CONSTRAINT ck_scvu_amounts    CHECK (scvu_used_qty >= 0 AND scvu_value >= 0 AND scvu_scrap_value >= 0 AND scvu_written_off_value >= 0),
    CONSTRAINT fk_scvu_conversion FOREIGN KEY (scvu_conversion_id, scvu_acc_year) REFERENCES stock.stock_conversion (scv_id, scv_acc_year) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_scvu_input_item FOREIGN KEY (scvu_input_item_id) REFERENCES inventory.item_master (item_id) ON UPDATE CASCADE ON DELETE RESTRICT
) PARTITION BY LIST (scvu_acc_year);

CREATE INDEX IF NOT EXISTS ix_scvu_doc
    ON stock.stock_conversion_use (scvu_conversion_id, scvu_acc_year, scvu_item_line_no, scvu_recipe_line_no)
 WHERE scvu_is_deleted = false;

COMMENT ON TABLE stock.stock_conversion_use IS 'Make only: one row per made line x recipe line, the recipe FROZEN at save (the choice used, qty per 1, allowed loss %). Its REPACK_OUT line (scvu_out_line_no) holds the lots and the ledger value, so a later Break knows each made line''s own lots and costs. No UNIQUE.';
COMMENT ON COLUMN stock.stock_conversion_use.scvu_item_line_no IS 'The made line (stock_conversion_item.scvi_line_no) this use belongs to.';
COMMENT ON COLUMN stock.stock_conversion_use.scvu_input_item_id IS 'The input actually used: the recipe line''s first choice, or the "or" pick (scvu_choice_no, Q19).';
COMMENT ON COLUMN stock.stock_conversion_use.scvu_needed_qty IS 'qty made x qty per 1 (the loss is not in it; the allowed loss is worked per input row).';
COMMENT ON COLUMN stock.stock_conversion_use.scvu_used_qty IS 'At post: this use''s share of the input''s actual used (by needed qty), the qty on its REPACK_OUT line.';
COMMENT ON COLUMN stock.stock_conversion_use.scvu_value IS 'At post: what this use puts into its made line, w/o GST: its share (by needed qty) of the input''s out value less written off less scrap (plan 4.3 step 5). The made line''s value = the sum over its uses + packing.';
COMMENT ON COLUMN stock.stock_conversion_use.scvu_scrap_value IS 'At post: this use''s share of the scrap value that came off its input.';
COMMENT ON COLUMN stock.stock_conversion_use.scvu_written_off_value IS 'At post: this use''s share of the value written off as packing loss (loss above the allowed %, Post anyway).';
COMMENT ON COLUMN stock.stock_conversion_use.scvu_out_line_no IS 'Its line on the REPACK_OUT shadow voucher (svi_line_no).';


-- 1d · stock.stock_conversion_input: What goes in (Make) / What comes back (Break)
CREATE TABLE IF NOT EXISTS stock.stock_conversion_input (
    scvn_id                 uuid           NOT NULL DEFAULT uuidv7(),
    scvn_acc_year           character(9)   NOT NULL,
    scvn_conversion_id      uuid           NOT NULL,
    scvn_company_id         uuid           NOT NULL,
    scvn_branch_id          uuid           NOT NULL,
    scvn_row_no             integer        NOT NULL,
    scvn_input_item_id      uuid           NOT NULL,
    scvn_uom_id             uuid           NOT NULL,
    scvn_godown_id          uuid           NOT NULL,
    scvn_needed_qty         numeric(18,6)  NOT NULL DEFAULT 0,
    scvn_actual_qty         numeric(18,6),
    scvn_same_scrap_qty     numeric(18,6)  NOT NULL DEFAULT 0,
    scvn_loss_qty           numeric(18,6)  NOT NULL DEFAULT 0,
    scvn_allowed_qty        numeric(18,6)  NOT NULL DEFAULT 0,
    scvn_written_off_qty    numeric(18,6)  NOT NULL DEFAULT 0,
    scvn_lot_id             uuid,
    scvn_bucket             varchar(20)    NOT NULL DEFAULT 'SALEABLE',
    scvn_cost_rate          numeric(18,6)  NOT NULL DEFAULT 0,
    scvn_value              numeric(18,2)  NOT NULL DEFAULT 0,
    scvn_written_off_value  numeric(18,2)  NOT NULL DEFAULT 0,
    scvn_scrap_value        numeric(18,2)  NOT NULL DEFAULT 0,
    scvn_is_deleted         boolean        NOT NULL DEFAULT false,
    scvn_sync_date          timestamptz(6),
    scvn_created_on         timestamptz(6) NOT NULL DEFAULT now(),
    scvn_created_by         text,
    scvn_modified_on        timestamptz(6),
    scvn_modified_by        text,
    CONSTRAINT pk_stock_conversion_input PRIMARY KEY (scvn_id, scvn_acc_year),
    CONSTRAINT ck_scvn_acc_year CHECK (scvn_acc_year ~ '^[0-9]{4}-[0-9]{4}$'
                                       AND right(scvn_acc_year, 4)::integer = left(scvn_acc_year, 4)::integer + 1),
    CONSTRAINT ck_scvn_row_no  CHECK (scvn_row_no >= 1),
    CONSTRAINT ck_scvn_qtys    CHECK (scvn_needed_qty >= 0 AND (scvn_actual_qty IS NULL OR scvn_actual_qty >= 0)
                                      AND scvn_same_scrap_qty >= 0 AND scvn_loss_qty >= 0
                                      AND scvn_allowed_qty >= 0 AND scvn_written_off_qty >= 0),
    CONSTRAINT ck_scvn_bucket  CHECK (scvn_bucket IN ('SALEABLE', 'DAMAGED', 'QUARANTINE', 'EXPIRED', 'SAMPLE')),
    CONSTRAINT ck_scvn_amounts CHECK (scvn_cost_rate >= 0 AND scvn_value >= 0 AND scvn_written_off_value >= 0 AND scvn_scrap_value >= 0),
    CONSTRAINT fk_scvn_conversion FOREIGN KEY (scvn_conversion_id, scvn_acc_year) REFERENCES stock.stock_conversion (scv_id, scv_acc_year) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_scvn_input_item FOREIGN KEY (scvn_input_item_id) REFERENCES inventory.item_master (item_id)         ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvn_uom        FOREIGN KEY (scvn_uom_id)        REFERENCES inventory.item_unit_conversion (iuc_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvn_godown     FOREIGN KEY (scvn_godown_id)     REFERENCES inventory.godown_locations (gdl_id)     ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvn_lot        FOREIGN KEY (scvn_lot_id)        REFERENCES stock.stock_lot (slt_id)                ON UPDATE CASCADE ON DELETE RESTRICT
) PARTITION BY LIST (scvn_acc_year);

CREATE INDEX IF NOT EXISTS ix_scvn_doc
    ON stock.stock_conversion_input (scvn_conversion_id, scvn_acc_year, scvn_row_no)
 WHERE scvn_is_deleted = false;

COMMENT ON TABLE stock.stock_conversion_input IS 'Make: What goes in, one row per input item (its own From godown, Actual used, loss check, the first lot used). Break: What comes back, one row per input x lot it goes back to. No UNIQUE.';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_uom_id IS 'The input''s base unit row (inventory.item_unit_conversion).';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_godown_id IS 'Make: the From godown of this input (its own bulk godown row, else the branch''s Bulk godown, else the To godown; Q15 / Q18). Break: the godown it comes back to.';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_needed_qty IS 'Make: the sum of its uses'' needed qty. Break: the default qty back.';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_actual_qty IS 'Make: Actual used (NULL = needed). Break: Back (at most the default, SCV_BREAK_BACK_ABOVE).';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_same_scrap_qty IS 'Make: same-material scrap back (counts as recovered in the loss, Q14 / Q16).';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_loss_qty IS 'Make: actual used - needed - same-material scrap back (never below 0: SCV_ACTUAL_BELOW_NEEDED).';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_allowed_qty IS 'Make: the sum over its uses of needed x the made item''s allowed loss %.';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_written_off_qty IS 'Make: loss - allowed when above it and posted anyway (Q1 b), else 0.';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_lot_id IS 'Make: the first lot used (the engine picks by the item''s issue strategy). Break: the lot it goes back to.';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_bucket IS 'Break: SALEABLE, or EXPIRED when the lot expired before the Break date. Make: SALEABLE.';
COMMENT ON COLUMN stock.stock_conversion_input.scvn_value IS 'Make: its REPACK_OUT value (actual used x the picked lots'' cost). Break: the value back.';


-- 1e · stock.stock_conversion_scrap: scrap / by-product lines
CREATE TABLE IF NOT EXISTS stock.stock_conversion_scrap (
    scvs_id                 uuid           NOT NULL DEFAULT uuidv7(),
    scvs_acc_year           character(9)   NOT NULL,
    scvs_conversion_id      uuid           NOT NULL,
    scvs_company_id         uuid           NOT NULL,
    scvs_branch_id          uuid           NOT NULL,
    scvs_line_no            integer        NOT NULL,
    scvs_item_id            uuid           NOT NULL,
    scvs_uom_id             uuid           NOT NULL,
    scvs_from_input_item_id uuid,
    scvs_same_material      boolean        NOT NULL DEFAULT false,
    scvs_qty                numeric(18,6)  NOT NULL,
    scvs_rate               numeric(18,4)  NOT NULL DEFAULT 0,
    scvs_value              numeric(18,2)  NOT NULL DEFAULT 0,
    scvs_godown_id          uuid           NOT NULL,
    scvs_lot_id             uuid,
    scvs_is_suggested       boolean        NOT NULL DEFAULT false,
    scvs_is_deleted         boolean        NOT NULL DEFAULT false,
    scvs_sync_date          timestamptz(6),
    scvs_created_on         timestamptz(6) NOT NULL DEFAULT now(),
    scvs_created_by         text,
    scvs_modified_on        timestamptz(6),
    scvs_modified_by        text,
    CONSTRAINT pk_stock_conversion_scrap PRIMARY KEY (scvs_id, scvs_acc_year),
    CONSTRAINT ck_scvs_acc_year CHECK (scvs_acc_year ~ '^[0-9]{4}-[0-9]{4}$'
                                       AND right(scvs_acc_year, 4)::integer = left(scvs_acc_year, 4)::integer + 1),
    CONSTRAINT ck_scvs_line_no       CHECK (scvs_line_no >= 1),
    CONSTRAINT ck_scvs_qty           CHECK (scvs_qty > 0),
    CONSTRAINT ck_scvs_amounts       CHECK (scvs_rate >= 0 AND scvs_value >= 0),
    CONSTRAINT ck_scvs_same_material CHECK (NOT scvs_same_material OR scvs_from_input_item_id IS NOT NULL),
    CONSTRAINT fk_scvs_conversion      FOREIGN KEY (scvs_conversion_id, scvs_acc_year) REFERENCES stock.stock_conversion (scv_id, scv_acc_year) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_scvs_item            FOREIGN KEY (scvs_item_id)            REFERENCES inventory.item_master (item_id)         ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvs_uom             FOREIGN KEY (scvs_uom_id)             REFERENCES inventory.item_unit_conversion (iuc_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvs_from_input_item FOREIGN KEY (scvs_from_input_item_id) REFERENCES inventory.item_master (item_id)         ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvs_godown          FOREIGN KEY (scvs_godown_id)          REFERENCES inventory.godown_locations (gdl_id)     ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_scvs_lot             FOREIGN KEY (scvs_lot_id)             REFERENCES stock.stock_lot (slt_id)                ON UPDATE CASCADE ON DELETE RESTRICT
) PARTITION BY LIST (scvs_acc_year);

CREATE INDEX IF NOT EXISTS ix_scvs_doc
    ON stock.stock_conversion_scrap (scvs_conversion_id, scvs_acc_year, scvs_line_no)
 WHERE scvs_is_deleted = false;

COMMENT ON TABLE stock.stock_conversion_scrap IS 'Scrap / by-product that comes out of a Make or Break (Q14 / Q16): an item ticked Scrap, the input it came from, same material or not, qty x rate (its value comes off that input''s items; no rate = 0). It comes into stock on the REPACK_IN voucher. No UNIQUE.';
COMMENT ON COLUMN stock.stock_conversion_scrap.scvs_from_input_item_id IS 'The input whose items the scrap value comes off (SCV_SCRAP_FROM_INVALID when it does not go into the entry).';
COMMENT ON COLUMN stock.stock_conversion_scrap.scvs_same_material IS 'Same material as its input (item_scrap_of_item_id = the input): counts as recovered in that input''s loss. Needs a From input (ck_scvs_same_material).';
COMMENT ON COLUMN stock.stock_conversion_scrap.scvs_lot_id IS 'The lot it came into, written at post.';
COMMENT ON COLUMN stock.stock_conversion_scrap.scvs_is_suggested IS 'The empty-bag line a Make suggests (setting inventory.empty_bag_item, N4).';


-- ── 2 · sync triggers + pending index (sync infra only) ───────────────────
-- What public.sync_install_triggers() does per table, with the two-column key
-- of a partitioned table (as stock_voucher, label_job). Skipped where the sync
-- functions are absent (the VPS: cloud sync is local-only).
DO $sync$
DECLARE
    r record;
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL
       OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'kit phase 1 B1: sync functions absent, sync triggers skipped';
        RETURN;
    END IF;
    FOR r IN SELECT * FROM (VALUES ('stock_conversion'::text,       'scv_id'::text,  'scv_acc_year'::text,  'scv_sync_date'::text),
                                   ('stock_conversion_item',        'scvi_id',       'scvi_acc_year',       'scvi_sync_date'),
                                   ('stock_conversion_use',         'scvu_id',       'scvu_acc_year',       'scvu_sync_date'),
                                   ('stock_conversion_input',       'scvn_id',       'scvn_acc_year',       'scvn_sync_date'),
                                   ('stock_conversion_scrap',       'scvs_id',       'scvs_acc_year',       'scvs_sync_date')) v(tbl, pk1, pk2, col)
    LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON stock.%I FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty(%L)',
                       r.tbl, r.col);
        EXECUTE format('CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON stock.%I FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete(%L, %L, %L, %L)',
                       r.tbl, 'stock', r.tbl, r.pk1, r.pk2);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON stock.%I (%I, %I) WHERE %I IS NULL',
                       left('ix_sync_pending_' || r.tbl, 63), r.tbl, r.pk1, r.pk2, r.col);
    END LOOP;
END $sync$;


-- ── 3 · ensure_acc_year_partitions: + the five tables (plan 9.1) ──────────
-- The live body (last redefined by 20261126100000_sticker_printing_sp1; read
-- back with pg_get_functiondef on 2026-11-28, unchanged since) copied forward
-- unchanged, with the five tables added after label_job_line, the entry
-- before its four children, before the stock engine's call.
CREATE OR REPLACE FUNCTION public.ensure_acc_year_partitions(p_acc_year character)
 RETURNS void
 LANGUAGE plpgsql
AS $function$

DECLARE
    v_year   text := btrim(p_acc_year);
    v_suffix text;
BEGIN
    IF v_year !~ '^[0-9]{4}-[0-9]{4}$' THEN
        RAISE EXCEPTION 'Invalid accounting year %, expected YYYY-YYYY', p_acc_year;
    END IF;

    v_suffix := replace(v_year, '-', '_');

    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_bill FOR VALUES IN (%L)',
        'sale_bill_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_bill_item FOR VALUES IN (%L)',
        'sale_bill_item_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_tender_detail FOR VALUES IN (%L)',
        'acc_tender_detail_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.txn_status_log FOR VALUES IN (%L)',
        'txn_status_log_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.txn_charge_detail FOR VALUES IN (%L)',
        'txn_charge_detail_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.txn_hold FOR VALUES IN (%L)',
        'txn_hold_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_order FOR VALUES IN (%L)',
        'sale_order_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_order_item FOR VALUES IN (%L)',
        'sale_order_item_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_quotation FOR VALUES IN (%L)',
        'sale_quotation_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_quotation_item FOR VALUES IN (%L)',
        'sale_quotation_item_' || v_suffix, v_year);

    -- The bill is partitioned again as of 20260811090000: on the FY it was
    -- RAISED in, which it keeps for life.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_bill_balance FOR VALUES IN (%L)',
        'acc_bill_balance_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_bill_adjustment FOR VALUES IN (%L)',
        'acc_bill_adjustment_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_opening_balance FOR VALUES IN (%L)',
        'acc_opening_balance_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_pdc_register FOR VALUES IN (%L)',
        'acc_pdc_register_' || v_suffix, v_year);

    -- ── Added by 20260915120000 ──────────────────────────────────────────
    --  Header BEFORE lines: acc_vouchers carries fk_av_header into it.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_voucher_header FOR VALUES IN (%L)',
        'acc_voucher_header_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_vouchers FOR VALUES IN (%L)',
        'acc_vouchers_' || v_suffix, v_year);

    -- ── Added by 20260921120000 ──────────────────────────────────────────
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.gst_api_log FOR VALUES IN (%L)',
        'gst_api_log_' || v_suffix, v_year);

    -- ── Added by 20260921140000 ──────────────────────────────────────────
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.loyalty_ledger FOR VALUES IN (%L)',
        'loyalty_ledger_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.loyalty_gift_redeem FOR VALUES IN (%L)',
        'loyalty_gift_redeem_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.loyalty_gift_redeem_item FOR VALUES IN (%L)',
        'loyalty_gift_redeem_item_' || v_suffix, v_year);

    -- ── Added by 20260921160000 ──────────────────────────────────────────
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.loyalty_coupon_txn FOR VALUES IN (%L)',
        'loyalty_coupon_txn_' || v_suffix, v_year);

    -- ── Added by 20260921180000 ──────────────────────────────────────────
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.promotion_usage FOR VALUES IN (%L)',
        'promotion_usage_' || v_suffix, v_year);

    -- ── Added by 20260921200000 ──────────────────────────────────────────
    --  The six sales documents. Parent before child throughout.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_return FOR VALUES IN (%L)',
        'sale_return_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_return_item FOR VALUES IN (%L)',
        'sale_return_item_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_dc FOR VALUES IN (%L)',
        'sale_dc_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_dc_item FOR VALUES IN (%L)',
        'sale_dc_item_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_dc_return FOR VALUES IN (%L)',
        'sale_dc_return_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_dc_return_item FOR VALUES IN (%L)',
        'sale_dc_return_item_' || v_suffix, v_year);

    -- ── Added by 20260922000000 ──────────────────────────────────────────
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_temp_credit FOR VALUES IN (%L)',
        'acc_temp_credit_' || v_suffix, v_year);

    -- ── Added by 20260922040000 ──────────────────────────────────────────
    --  The transport band. Written for every goods-moving document that has a
    --  consignment, so a missing partition stops a dispatch.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.txn_transport_detail FOR VALUES IN (%L)',
        'txn_transport_detail_' || v_suffix, v_year);

    -- ── Added by 20260922100000 ──────────────────────────────────
    --  The GST document band. The register carries fk_*_gdr from the other
    --  three, so it is created first.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_voucher_doc_register FOR VALUES IN (%L)',
        'acc_voucher_doc_register_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_voucher_doc_detail FOR VALUES IN (%L)',
        'acc_voucher_doc_detail_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_voucher_doc_einvoice FOR VALUES IN (%L)',
        'acc_voucher_doc_einvoice_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_voucher_doc_ewaybill FOR VALUES IN (%L)',
        'acc_voucher_doc_ewaybill_' || v_suffix, v_year);

    -- ── Added by 20261008100000 — till management (share file 47) ────────
    --  Parent before child: day → session → variance, count → count line.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_business_day FOR VALUES IN (%L)',
        'till_business_day_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_session FOR VALUES IN (%L)',
        'till_session_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_count FOR VALUES IN (%L)',
        'till_count_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_count_line FOR VALUES IN (%L)',
        'till_count_line_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_cash_movement FOR VALUES IN (%L)',
        'till_cash_movement_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_variance FOR VALUES IN (%L)',
        'till_variance_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_approval FOR VALUES IN (%L)',
        'till_approval_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_event FOR VALUES IN (%L)',
        'till_event_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_session_review FOR VALUES IN (%L)',
        'till_session_review_' || v_suffix, v_year);

    -- ── Added by 20261008130000 — non-cash tender control (share file 49) ─
    --  Import before line: acc_settlement_line carries fk_asl_import.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_settlement_import FOR VALUES IN (%L)',
        'acc_settlement_import_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.acc_settlement_line FOR VALUES IN (%L)',
        'acc_settlement_line_' || v_suffix, v_year);

    -- ── Added by 20261017150000 — void bill (REV 2) ───────────────────────
    --  The void evidence row, and print_log, whose "printed before the void"
    --  rows it reads: both year-partitioned, neither was in the roll before.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS accounts.%I PARTITION OF accounts.till_void FOR VALUES IN (%L)',
        'till_void_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.print_log FOR VALUES IN (%L)',
        'print_log_' || v_suffix, v_year);

    -- ── Added by 20261117100000 — delivery tracking P1 ────────────────────
    --  The note before its lines (fk_sdni_note); the events last.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_delivery_note FOR VALUES IN (%L)',
        'sale_delivery_note_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_delivery_note_item FOR VALUES IN (%L)',
        'sale_delivery_note_item_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.sale_delivery_event FOR VALUES IN (%L)',
        'sale_delivery_event_' || v_suffix, v_year);

    -- ── Added by 20261119100000 — WhatsApp message log ──────────────────
    --  One row per send try; written by the send paths, updated by statuses.
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS public.%I PARTITION OF public.wa_message_log FOR VALUES IN (%L)',
        'wa_message_log_' || v_suffix, v_year);

    -- ── Added by 20261126100000 — sticker printing S-P1 ──────────────────
    --  The job before its lines (fk_lbjl_job).
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS inventory.%I PARTITION OF inventory.label_job FOR VALUES IN (%L)',
        'label_job_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS inventory.%I PARTITION OF inventory.label_job_line FOR VALUES IN (%L)',
        'label_job_line_' || v_suffix, v_year);

    -- ── Added by 20261130100000 — kit phase 1 B1, Stock Conversion ───────
    --  The entry before its four children (fk_scvi / fk_scvu / fk_scvn /
    --  fk_scvs _conversion).
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS stock.%I PARTITION OF stock.stock_conversion FOR VALUES IN (%L)',
        'stock_conversion_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS stock.%I PARTITION OF stock.stock_conversion_item FOR VALUES IN (%L)',
        'stock_conversion_item_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS stock.%I PARTITION OF stock.stock_conversion_use FOR VALUES IN (%L)',
        'stock_conversion_use_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS stock.%I PARTITION OF stock.stock_conversion_input FOR VALUES IN (%L)',
        'stock_conversion_input_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS stock.%I PARTITION OF stock.stock_conversion_scrap FOR VALUES IN (%L)',
        'stock_conversion_scrap_' || v_suffix, v_year);

    -- The stock engine's four, added by 20260907090000. This is the part the
    -- catalogue-driven helper does not reach.
    PERFORM stock.fn_create_stock_partitions(v_year::character(9));
END;
$function$;

-- Backfill: the five tables' partitions for every year public.txn_status_log
-- has a partition for (read from pg_inherits, never hard-coded). Only these
-- five are touched here; the other tables' partitions are left as they are.
DO $$
DECLARE
    v_year text;
    v_tbl  text;
BEGIN
    FOR v_year IN
        SELECT DISTINCT substring(pg_get_expr(c.relpartbound, c.oid) FROM '''([0-9]{4}-[0-9]{4})''')
          FROM pg_inherits i
          JOIN pg_class c ON c.oid = i.inhrelid
         WHERE i.inhparent = 'public.txn_status_log'::regclass
         ORDER BY 1
    LOOP
        CONTINUE WHEN v_year IS NULL;
        FOREACH v_tbl IN ARRAY ARRAY['stock_conversion', 'stock_conversion_item', 'stock_conversion_use',
                                     'stock_conversion_input', 'stock_conversion_scrap']
        LOOP
            EXECUTE format('CREATE TABLE IF NOT EXISTS stock.%I PARTITION OF stock.%I FOR VALUES IN (%L)',
                           v_tbl || '_' || replace(v_year, '-', '_'), v_tbl, v_year);
        END LOOP;
    END LOOP;
END $$;


-- ── 4 · CHECK widenings, value lists only (plan 9.2) ──────────────────────
-- The live value list is read back and STOCK_CONVERSION appended, so a value
-- another migration added is never lost. No CHECK there = nothing to widen.
DO $$
DECLARE
    r      record;
    v_def  text;
    v_vals text;
BEGIN
    FOR r IN SELECT * FROM (VALUES ('public.txn_status_log'::text,          'ck_tsl_src_doc_type'::text, 'tsl_src_doc_type'::text),
                                   ('inventory.item_price_change_log',      'ck_ipcl_source',            'ipcl_source')) v(tbl, con, col)
    LOOP
        SELECT pg_get_constraintdef(c.oid) INTO v_def
          FROM pg_constraint c
         WHERE c.conrelid = r.tbl::regclass AND c.conname = r.con;
        IF v_def IS NULL THEN
            RAISE NOTICE 'kit phase 1 B1: % has no %, nothing to widen', r.tbl, r.con;
            CONTINUE;
        END IF;
        CONTINUE WHEN v_def LIKE '%''STOCK_CONVERSION''%';
        SELECT string_agg(quote_literal(m[1]), ', ' ORDER BY n) INTO v_vals
          FROM regexp_matches(v_def, '''([A-Z_]+)''', 'g') WITH ORDINALITY AS t(m, n);
        EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.con);
        EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I CHECK (%I IN (%s, %L))', r.tbl, r.con, r.col, v_vals, 'STOCK_CONVERSION');
    END LOOP;
END $$;


-- ── 5 · menu 43 Stock Conversion (plan 9.3 item 1, rights section 15) ─────
-- Under 4 (Stock), after Stock Adjustment (30.00), before Godown Transfer
-- (40.00). No user_menus rows: the admin ticks each right (rule 11-20). On a
-- fresh database the menu tree is a seed: Menu_Master.sql carries the row.
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 43, 4, 'Stock Conversion', NULL, true, 32.00, true, false,
       '{VIEW,CREATE,EDIT,PRINT,EXPORT,POST,CANCEL}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 4)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 43);

-- A menu 43 the boot seed put in first carries the default verbs: set ours.
UPDATE fixed.menu_master
   SET menu_verbs = '{VIEW,CREATE,EDIT,PRINT,EXPORT,POST,CANCEL}'
 WHERE menu_id = 43
   AND menu_verbs = '{VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT}';

-- The sequence never hands out a pinned id: GREATEST, so a box whose sequence
-- already ran past it is not wound back.
SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));


-- ── 6 · ledger roles PACKING_CHARGES / PACKING_LOSS (N1 / N2, Q23) ────────
INSERT INTO accounts.acc_ledger_role
       (alr_role, alr_label, alr_group, alr_want_type, alr_want_duty, alr_want_nature,
        alr_by_supply, alr_by_rate, alr_sort_order, alr_remarks)
VALUES ('PACKING_CHARGES', 'Packing charges put into stock', 'SHARED', 'EXPENSE', NULL, 'Expenses',
        false, false, 670,
        'A Make (menu 43) adds the packing charge to the packs'' stock value: CR here, DR INVENTORY. PERPETUAL only. A direct expense.'),
       ('PACKING_LOSS', 'Packing loss written off', 'SHARED', 'EXPENSE', NULL, 'Expenses',
        false, false, 671,
        'A loss above the allowed % posted anyway, and a Break''s write-off (packing that does not come back): DR here, CR INVENTORY. PERPETUAL only.')
ON CONFLICT (alr_role) DO NOTHING;

--  The catalogue, restated: the live definition (read back with
--  pg_get_functiondef on 2026-11-28; last redefined by
--  20261028100000_purchase_b0_prereqs) character for character, with the two
--  rows appended. Without them accounts.fn_seed_ledger_map() refuses every
--  boot ("active roles not in the catalogue").
CREATE OR REPLACE FUNCTION accounts.fn_ledger_map_catalogue()
 RETURNS TABLE(role_code text, ledger_name text, ledger_type text, duty_head text, group_name text)
 LANGUAGE sql
 IMMUTABLE
AS $function$
    SELECT *
      FROM (VALUES
        -- role                 ledger name                       type        duty head         group
        -- ── REVENUE ────────────────────────────────────────────────────────
        ('SALES',              'Sales Account',                  'INCOME',   NULL,             'Sales Accounts'),
        ('SALES_RETURN',       'Sales Return',                   'INCOME',   NULL,             'Sales Accounts'),
        -- ── OUTPUT_TAX ─────────────────────────────────────────────────────
        ('OUTPUT_CGST',        'Output CGST',                    'TAX',      'Central Tax',    'Duties & Taxes'),
        ('OUTPUT_SGST',        'Output SGST',                    'TAX',      'State Tax',      'Duties & Taxes'),
        ('OUTPUT_IGST',        'Output IGST',                    'TAX',      'Integrated Tax', 'Duties & Taxes'),
        ('OUTPUT_CESS',        'Output Cess',                    'TAX',      'Cess',           'Duties & Taxes'),
        ('OUTPUT_ACESS',       'Output State Cess',              'TAX',      'State Cess',     'Duties & Taxes'),
        -- ── PURCHASE ───────────────────────────────────────────────────────
        ('PURCHASE',           'Purchase Account',               'EXPENSE',  NULL,             'Purchase Accounts'),
        ('PURCHASE_RETURN',    'Purchase Return',                'EXPENSE',  NULL,             'Purchase Accounts'),
        -- ── INPUT_TAX ──────────────────────────────────────────────────────
        ('INPUT_CGST',         'Input CGST',                     'TAX',      'Central Tax',    'Duties & Taxes'),
        ('INPUT_SGST',         'Input SGST',                     'TAX',      'State Tax',      'Duties & Taxes'),
        ('INPUT_IGST',         'Input IGST',                     'TAX',      'Integrated Tax', 'Duties & Taxes'),
        ('INPUT_CESS',         'Input Cess',                     'TAX',      'Cess',           'Duties & Taxes'),
        ('INPUT_ACESS',        'Input State Cess',               'TAX',      'State Cess',     'Duties & Taxes'),
        -- ── SHARED ─────────────────────────────────────────────────────────
        ('ROUND_OFF',          'Round Off',                      'ROUNDOFF', NULL,             'Indirect Expenses'),
        ('DISCOUNT_ALLOWED',   'Discount Allowed',               'DISCOUNT', NULL,             'Indirect Expenses'),
        ('WRITE_OFF',          'Bad Debts Written Off',          'EXPENSE',  NULL,             'Indirect Expenses'),
        ('ADVANCE_RECEIVED',   'Customer Advances Received',     'GENERAL',  NULL,             'Current Liabilities'),
        ('OPENING_DIFFERENCE', 'Difference in Opening Balances', 'GENERAL',  NULL,             'Suspense A/c'),
        ('RETAINED_EARNINGS',  'Retained Earnings',              'GENERAL',  NULL,             'Reserves & Surplus'),
        -- ── FUTURE — nothing posts to these yet ────────────────────────────
        ('TCS_PAYABLE',        'TCS Payable',                    'TAX',      NULL,             'Duties & Taxes'),
        ('TDS_PAYABLE',        'TDS Payable',                    'TAX',      NULL,             'Duties & Taxes'),
        -- ── RECEIPT — 20260915120000 ───────────────────────────────────────
        ('TDS_RECEIVABLE',      'TDS Receivable',              'GENERAL', NULL, 'Current Assets'),
        ('BANK_CHARGES',        'Bank Charges',                'EXPENSE', NULL, 'Indirect Expenses'),
        ('SURCHARGE_RECOVERED', 'Card Surcharge Recovered',    'INCOME',  NULL, 'Indirect Incomes'),
        ('CLAIMS_ALLOWED',      'Customer Claims Allowed',     'EXPENSE', NULL, 'Indirect Expenses'),
        ('INTEREST_INCOME',     'Interest on Overdue',         'INCOME',  NULL, 'Indirect Incomes'),
        -- ── RECEIVED CHEQUES — 20260916120000 ──────────────────────────────
        ('BOUNCE_CHARGES_RECOVERED', 'Cheque Bounce Charges Recovered', 'INCOME', NULL, 'Indirect Incomes'),
        -- ── SALES DOCUMENTS — 20260921220000 §8, catalogued here ───────────
        ('COGS',               'Cost of Goods Sold',            'EXPENSE', NULL, 'Direct Expenses'),
        ('INVENTORY',          'Stock in Hand',                  NULL,     NULL, 'Stock-in-Hand'),
        ('LOYALTY_REDEMPTION', 'Loyalty Points Redeemed',       'EXPENSE', NULL, 'Indirect Expenses'),
        ('SCHEME_DISCOUNT',    'Scheme Discount Allowed',       'EXPENSE', NULL, 'Indirect Expenses'),
        -- ── VOUCHER REGISTER — 20260925160000 §4, catalogued here ──────────
        ('INTEREST_PAID',      'Interest Paid',                 'EXPENSE',  NULL,             'Indirect Expenses'),
        ('RATE_DIFFERENCE',    'Rate Difference',               'DISCOUNT', NULL,             'Indirect Expenses'),
        ('RCM_CGST_PAYABLE',   'RCM CGST Payable',              'TAX',      'Central Tax',    'Duties & Taxes'),
        ('RCM_SGST_PAYABLE',   'RCM SGST Payable',              'TAX',      'State Tax',      'Duties & Taxes'),
        ('RCM_IGST_PAYABLE',   'RCM IGST Payable',              'TAX',      'Integrated Tax', 'Duties & Taxes'),
        -- ── STOCK → ACCOUNTS — 20260928100000 §1.9 ─────────────────────────
        ('STOCK_SHORTAGE',     'Stock Shortage',                'EXPENSE',  NULL,             'Indirect Expenses'),
        ('STOCK_EXCESS',       'Stock Excess',                  'INCOME',   NULL,             'Indirect Incomes'),
        -- ── PAYMENT — 20260929090000 ───────────────────────────────────────
        --  The payment's three, the mirrors of ADVANCE_RECEIVED, DISCOUNT_ALLOWED
        --  and WRITE_OFF. ADVANCE_PAID is GENERAL for the reason ADVANCE_RECEIVED
        --  is: it constrains the NATURE (Assets) and lets the chart choose.
        ('ADVANCE_PAID',          'Advances to Suppliers',        'GENERAL',  NULL,             'Loans & Advances (Asset)'),
        ('DISCOUNT_RECEIVED',     'Discount Received',            'INCOME',   NULL,             'Indirect Incomes'),
        ('BALANCES_WRITTEN_BACK', 'Balances Written Back',        'INCOME',   NULL,             'Indirect Incomes'),
        -- ── TILL — 20261008100000 (share file 47 §10.1) ────────────────────
        --  The safe and cash-in-transit are cash: both under Cash-in-Hand, so
        --  TFlt / TDrp / CRem stay valid Tally Contras. TENDER_SUSPENSE wants
        --  Assets, and 'Suspense A/c' is a Liabilities group here — so it
        --  sits under Current Assets.
        ('SAFE_CASH',          'Store Safe Cash',               'CASH',     NULL,             'Cash-in-Hand'),
        ('CASH_IN_TRANSIT',    'Cash in Transit',               'CASH',     NULL,             'Cash-in-Hand'),
        ('CASH_SHORT_EXCESS',  'Cash Short & Excess',           'EXPENSE',  NULL,             'Indirect Expenses'),
        ('TENDER_SUSPENSE',    'Till Variance Suspense',        'GENERAL',  NULL,             'Current Assets'),
        -- ── NON-CASH TENDER CONTROL — 20261008130000 (share file 49 §8) ────
        --  Tax on the acquirer's fee that is NOT input credit until its tax
        --  invoice is entered: an asset, and not a TAX ledger the returns read.
        --  'Duties & Taxes' is a Liabilities group here, so Current Assets.
        ('GST_ON_CHARGES_PENDING', 'GST on Payment Charges (Pending)', 'GENERAL', NULL,         'Current Assets'),
        -- ── CASH AWAITING RECEIPT — 20261014100000 (notes 113) ─────────────
        --  Cash the cashier handed over that no supervisor has received yet. It
        --  is cash, so Cash-in-Hand like the safe: TDrp / TRcv stay valid Tally
        --  Contras. Not CASH_IN_TRANSIT, which is the bank / CIT remittance leg.
        ('TILL_CASH_AWAITING', 'Till Cash Awaiting Receipt',    'CASH',     NULL,             'Cash-in-Hand'),
        -- ── TRANSFER LOADING / UNLOADING — 20261026100000 (notes 153) ─────
        --  The labour of moving stock between godowns: a direct expense, owed
        --  to the crew until a Payment (menu 100) settles the payable.
        ('LOADING_CHARGES',    'Loading & Unloading Charges',   'EXPENSE',  NULL,             'Direct Expenses'),
        ('LOADING_PAYABLE',    'Loading Charges Payable',       'GENERAL',  NULL,             'Current Liabilities'),
        -- ── PURCHASE — 20261028100000 (plan-purchase-backend B0, notes-162 P8) ─
        --  GRNI: goods received, bill not yet entered. The three receivables
        --  hold what the supplier / transporter still owes us. INPUT_TAX_PENDING
        --  is GST on short qty — not input credit until the goods arrive, so an
        --  asset and NOT a TAX ledger the returns read (as GST_ON_CHARGES_PENDING).
        ('GRNI',                    'Goods Received Not Invoiced',  'GENERAL',  NULL,          'Current Liabilities'),
        ('SHORTAGE_RECEIVABLE',     'Shortage Receivable',          'GENERAL',  NULL,          'Current Assets'),
        ('CLAIM_RECEIVABLE',        'Claims Receivable',            'GENERAL',  NULL,          'Current Assets'),
        ('INPUT_TAX_PENDING',       'Input GST Pending (short qty)','GENERAL',  NULL,          'Current Assets'),
        ('ITC_REVERSAL',            'Input Credit Reversed',        'EXPENSE',  NULL,          'Indirect Expenses'),
        ('PURCHASE_PRICE_VARIANCE', 'Purchase Price Variance',      'EXPENSE',  NULL,          'Direct Expenses'),
        ('RCM_CESS_PAYABLE',        'RCM Cess Payable',             'TAX',      'Cess',        'Duties & Taxes'),
        ('TCS_RECEIVABLE',          'TCS Receivable',               'GENERAL',  NULL,          'Current Assets'),
        -- ── STOCK CONVERSION — 20261130100000 (kit phase 1 B1, N1 / N2) ────
        --  A Make moves the packing charge into stock (DR INVENTORY / CR
        --  PACKING_CHARGES); a loss above the allowed % posted anyway and a
        --  Break's write-off leave it (DR PACKING_LOSS / CR INVENTORY).
        ('PACKING_CHARGES',         'Packing Charges',              'EXPENSE',  NULL,          'Direct Expenses'),
        ('PACKING_LOSS',            'Packing Loss',                 'EXPENSE',  NULL,          'Direct Expenses')
      ) AS v(role_code, ledger_name, ledger_type, duty_head, group_name);
$function$;

COMMENT ON FUNCTION accounts.fn_ledger_map_catalogue() IS
    'Role -> ledger, one row per accounts.acc_ledger_role, with the shape each ledger must have if it does not exist yet. The configuration accounts.fn_seed_ledger_map() applies; edit it with CREATE OR REPLACE in a new migration.';

-- p_skip_if_no_chart = true: on a fresh database the chart is a seed that has
-- not run yet; Acc_Ledger_Map.sql maps it at first boot. Here it creates the
-- two global ledgers "Packing Charges" / "Packing Loss" under Direct Expenses
-- and maps the two roles (global rows, company / branch NULL).
SELECT accounts.fn_seed_ledger_map(true, 'migration 20261130100000');


-- ── 7 · voucher type SCV "Stock Conversion" (N2, plan 9.3 item 5) ─────────
-- The accounts voucher a posted Make / Break raises under PERPETUAL; looked up
-- by CODE (the id is a sequence value). Numbered SCV00001, yearly; not in the
-- voucher register. menu 43 only where the menu tree exists already: on a
-- fresh database Acc_Voucher_Types_Register.sql links it once Menu_Master.sql
-- ran.
INSERT INTO accounts.acc_voucher_types
    (vchr_type_code, vchr_type_name, vchr_type_short, vchr_category, vchr_nature, vchr_numbering_mode,
     vchr_no_prefix, vchr_no_suffix, vchr_no_width, vchr_reset_freq,
     vchr_affects_accounts, vchr_affects_inventory, vchr_is_cash_voucher, vchr_is_bank_voucher,
     vchr_print_title, vchr_sort_order, vchr_is_active,
     vchr_tally_export_enabled, vchr_tally_voucher_type_name, vchr_tally_base_voucher_type,
     vchr_menu_id, vchr_created_by)
SELECT 'SCV', 'Stock Conversion', 'SCV', 'BOTH'::accounts."VoucherCategory", 'STOCK_JOURNAL'::accounts."VoucherNature",
       'AUTO'::accounts."VoucherNumberingMode",
       'SCV', '', 5, 'YEARLY'::accounts."VoucherResetFreq",
       true, true, false, false,
       'STOCK CONVERSION', 355, true,
       true, 'Stock Journal', 'Stock Journal',
       (SELECT m.menu_id FROM fixed.menu_master m WHERE m.menu_id = 43), 'system'
 WHERE NOT EXISTS (SELECT 1 FROM accounts.acc_voucher_types t WHERE t.vchr_type_code = 'SCV');

UPDATE accounts.acc_voucher_types
   SET vchr_menu_id    = 43,
       vchr_updated_on = now(),
       vchr_updated_by = 'migration 20261130100000'
 WHERE vchr_type_code = 'SCV'
   AND vchr_menu_id IS NULL
   AND EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 43);


-- ── 8 · print purpose STOCK_CONVERSION (plan 9.3 item 6) ──────────────────
-- Shared (company NULL). The data provider stock.conversion is server code
-- (nestjs-backend, B1); the SAMPLE A5 design is installed by the user.
INSERT INTO public.print_purpose
       (ppo_id, ppo_company_id, ppo_code, ppo_name, ppo_src_module, ppo_doc_type, ppo_copy_count,
        ppo_copy_labels, ppo_allow_reprint, ppo_sort_order, ppo_notes, ppo_is_active, ppo_is_deleted)
SELECT '01a2129c-9043-7000-8000-000000000043'::uuid, NULL, 'STOCK_CONVERSION', 'Stock Conversion', 'STOCK', 'STOCK_CONVERSION', 1,
       'NA', true, 112,
       'A Make or Break of Stock Conversion (menu 43), Ctrl+P on the entry. Datasets from the provider stock.conversion: header, items, inputs, scrap, cost (all w/o GST).',
       true, false
 WHERE NOT EXISTS (SELECT 1 FROM public.print_purpose p
                    WHERE p.ppo_id = '01a2129c-9043-7000-8000-000000000043'::uuid
                       OR (p.ppo_company_id IS NULL AND lower(p.ppo_code::text) = 'stock_conversion' AND p.ppo_is_deleted = false));


-- ── 9 · setting inventory.empty_bag_item (N4, plan 9.3 item 7) ────────────
-- Per company. The server checks the value is an item ticked Scrap of the
-- company (APP_SETTING_EMPTY_BAG_ITEM_INVALID); App Settings picks it from
-- dropdown 85, never a typed uuid.
INSERT INTO public.app_setting_def
    (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
     asd_min_value, asd_max_value, asd_max_scope, asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES
    ('inventory.empty_bag_item', 'INVENTORY', 'Stock', 'UUID', NULL, NULL,
     NULL, NULL, 'COMPANY', 'Empty bag scrap item',
     'The item a Make suggests as empty bags (an item ticked Scrap, e.g. Gunny Bag Empty): per input that has a Big unit, floor(actual used / the Big unit factor), editable. Picked, never typed (APP_SETTING_EMPTY_BAG_ITEM_INVALID). Empty = no suggestion.',
     30, 'system')
ON CONFLICT (asd_key) DO NOTHING;


-- ── 10 · table registry rows 1013-1017 (Db_Table_Master.sql carries them) ──
INSERT INTO public.db_table_master
       (dtm_id, dtm_schema, dtm_table, dtm_parent_id, dtm_name, dtm_kind, dtm_module,
        dtm_col_prefix, dtm_sync_col, dtm_menu_id, dtm_write_mode, dtm_retention_days, dtm_is_active,
        dtm_description)
SELECT v.id, 'stock', v.tbl, v.parent, v.name, 'TRANSACTION', 'STOCK', v.prefix, v.sync_col,
       (SELECT m.menu_id FROM fixed.menu_master m WHERE m.menu_id = 43),
       'EDITABLE', NULL, true, v.descr
  FROM (VALUES
        (1013, 'stock_conversion'::text, NULL::integer, 'Stock Conversion'::text, 'scv_'::text, 'scv_sync_date'::text,
         'A Make (inputs -> packs / hampers) or Break (a made lot -> its inputs) of menu 43, numbered per device; posts two shadow stock vouchers (REPACK_OUT / REPACK_IN) and, under PERPETUAL, an SCV accounts voucher.'::text),
        (1014, 'stock_conversion_item', 1013, 'Stock Conversion Item', 'scvi_', 'scvi_sync_date',
         'Made lines (Make) / broken lines (Break): item, qty, godown, lot, batch, packed on, expiry, packing, Q4 prices, stickers, cost.'),
        (1015, 'stock_conversion_use', 1013, 'Stock Conversion Use', 'scvu_', 'scvu_sync_date',
         'Make only: made line x recipe line, the recipe frozen at save; its REPACK_OUT line and values.'),
        (1016, 'stock_conversion_input', 1013, 'Stock Conversion Input', 'scvn_', 'scvn_sync_date',
         'What goes in (Make: per input, From godown, actual used, loss check) / What comes back (Break: per input x lot, bucket).'),
        (1017, 'stock_conversion_scrap', 1013, 'Stock Conversion Scrap', 'scvs_', 'scvs_sync_date',
         'Scrap / by-product lines of a Make or Break: scrap item, from input, same material, qty x rate, into godown.')
       ) v(id, tbl, parent, name, prefix, sync_col, descr)
 WHERE to_regclass('stock.' || v.tbl) IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.db_table_master d
                    WHERE d.dtm_id = v.id OR (d.dtm_schema = 'stock' AND d.dtm_table = v.tbl))
 ORDER BY v.id;

SELECT setval(pg_get_serial_sequence('public.db_table_master', 'dtm_id'),
              GREATEST((SELECT COALESCE(max(dtm_id), 1) FROM public.db_table_master),
                       (SELECT last_value FROM public.db_table_master_dtm_id_seq)));


-- ── 11 · ui_tables 94-98 + columns 2940-3012 (plan 9.3 item 3) ────────────
-- Numbers are the Qt column enums. Shown widths are the mockup PNGs' pixel
-- widths in proportion (picture 4: items made, what goes in, scrap; picture
-- 5: break items, what comes back), 100.00 over the shown columns, the
-- rounding rest to the widest; hidden id columns 0. Focus = the Enter stops
-- (the cells a DRAFT can edit, plan 12). A column id taken by another
-- table's column gets a fresh id from the sequence (section 0 stops first,
-- so this only matters on another database).
INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES (94, 'STOCK CONVERSION - ITEMS MADE',      true, 'Desktop', true, false, 'system'),
       (95, 'STOCK CONVERSION - WHAT GOES IN',    true, 'Desktop', true, false, 'system'),
       (96, 'STOCK CONVERSION - SCRAP',           true, 'Desktop', true, false, 'system'),
       (97, 'STOCK CONVERSION - BREAK ITEMS',     true, 'Desktop', true, false, 'system'),
       (98, 'STOCK CONVERSION - WHAT COMES BACK', true, 'Desktop', true, false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
        ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
        ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT CASE WHEN EXISTS (SELECT 1 FROM fixed.ui_table_columns x WHERE x.ui_tbl_clm_id = v.id)
            THEN nextval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'))
            ELSE v.id END,
       v.tbl, v.no, v.name, v.width, v.visible, v.focus, v.no, false, true, false, 'system'
  FROM (VALUES
    -- 94 STOCK CONVERSION - ITEMS MADE
    (2940::bigint, 94::bigint, 0::bigint, '#'::text, 1.74::numeric, true::boolean, false::boolean, 'STOCK CONVERSION - ITEMS MADE'::text)
   ,(2941, 94,  1, 'Item made'                 ,  12.96, true , true , 'STOCK CONVERSION - ITEMS MADE')
   ,(2942, 94,  2, 'Input'                     ,   9.17, true , false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2943, 94,  3, 'Unit'                      ,   3.95, true , false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2944, 94,  4, 'Input per 1'               ,   5.06, true , false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2945, 94,  5, 'Qty to make'               ,   4.43, true , true , 'STOCK CONVERSION - ITEMS MADE')
   ,(2946, 94,  6, 'Input needed'              ,   5.93, true , false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2947, 94,  7, 'Batch'                     ,   6.17, true , true , 'STOCK CONVERSION - ITEMS MADE')
   ,(2948, 94,  8, 'Packed on'                 ,   5.93, true , false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2949, 94,  9, 'Expiry'                    ,   6.09, true , true , 'STOCK CONVERSION - ITEMS MADE')
   ,(2950, 94, 10, 'Packing ₹ / 1'             ,   4.58, true , true , 'STOCK CONVERSION - ITEMS MADE')
   ,(2951, 94, 11, 'Cost ₹ / 1'                ,   4.98, true , false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2952, 94, 12, 'MRP'                       ,   4.35, true , true , 'STOCK CONVERSION - ITEMS MADE')
   ,(2953, 94, 13, 'RET price'                 ,   4.58, true , true , 'STOCK CONVERSION - ITEMS MADE')
   ,(2954, 94, 14, 'On shelf'                  ,   4.03, true , false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2955, 94, 15, 'Shelf min'                 ,   3.64, true , false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2956, 94, 16, 'Stickers'                  ,   5.06, true , true , 'STOCK CONVERSION - ITEMS MADE')
   ,(2957, 94, 17, 'Value'                     ,   7.35, true , false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2958, 94, 18, 'LineId'                    ,   0.00, false, false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2959, 94, 19, 'ItemId'                    ,   0.00, false, false, 'STOCK CONVERSION - ITEMS MADE')
   ,(2960, 94, 20, 'UnitId'                    ,   0.00, false, false, 'STOCK CONVERSION - ITEMS MADE')
    -- 95 STOCK CONVERSION - WHAT GOES IN
   ,(2961, 95,  0, '#'                         ,   1.94, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2962, 95,  1, 'Input item'                ,  17.58, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2963, 95,  2, 'For'                       ,   8.39, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2964, 95,  3, 'From godown'               ,   9.04, true , true , 'STOCK CONVERSION - WHAT GOES IN')
   ,(2965, 95,  4, 'In stock'                  ,   6.30, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2966, 95,  5, 'Needed'                    ,   6.78, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2967, 95,  6, 'Actual used'               ,   5.89, true , true , 'STOCK CONVERSION - WHAT GOES IN')
   ,(2968, 95,  7, 'Same-material scrap back'  ,   7.51, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2969, 95,  8, 'Loss'                      ,   9.12, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2970, 95,  9, 'Allowed'                   ,   8.72, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2971, 95, 10, 'Check'                     ,   5.65, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2972, 95, 11, 'Lot · expiry used'         ,  13.08, true , false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2973, 95, 12, 'InputItemId'               ,   0.00, false, false, 'STOCK CONVERSION - WHAT GOES IN')
   ,(2974, 95, 13, 'GodownId'                  ,   0.00, false, false, 'STOCK CONVERSION - WHAT GOES IN')
    -- 96 STOCK CONVERSION - SCRAP
   ,(2975, 96,  0, '#'                         ,   3.35, true , false, 'STOCK CONVERSION - SCRAP')
   ,(2976, 96,  1, 'Scrap item'                ,  21.16, true , true , 'STOCK CONVERSION - SCRAP')
   ,(2977, 96,  2, 'From input'                ,  22.06, true , true , 'STOCK CONVERSION - SCRAP')
   ,(2978, 96,  3, 'Same material'             ,   7.31, true , false, 'STOCK CONVERSION - SCRAP')
   ,(2979, 96,  4, 'Unit'                      ,   9.74, true , false, 'STOCK CONVERSION - SCRAP')
   ,(2980, 96,  5, 'Qty'                       ,   6.39, true , true , 'STOCK CONVERSION - SCRAP')
   ,(2981, 96,  6, 'Rate'                      ,   6.85, true , true , 'STOCK CONVERSION - SCRAP')
   ,(2982, 96,  7, 'Value'                     ,   8.68, true , false, 'STOCK CONVERSION - SCRAP')
   ,(2983, 96,  8, 'Into godown'               ,  14.46, true , true , 'STOCK CONVERSION - SCRAP')
   ,(2984, 96,  9, 'ItemId'                    ,   0.00, false, false, 'STOCK CONVERSION - SCRAP')
   ,(2985, 96, 10, 'FromInputItemId'           ,   0.00, false, false, 'STOCK CONVERSION - SCRAP')
   ,(2986, 96, 11, 'UnitId'                    ,   0.00, false, false, 'STOCK CONVERSION - SCRAP')
   ,(2987, 96, 12, 'GodownId'                  ,   0.00, false, false, 'STOCK CONVERSION - SCRAP')
    -- 97 STOCK CONVERSION - BREAK ITEMS
   ,(2988, 97,  0, '#'                         ,   2.44, true , false, 'STOCK CONVERSION - BREAK ITEMS')
   ,(2989, 97,  1, 'Item'                      ,  25.06, true , true , 'STOCK CONVERSION - BREAK ITEMS')
   ,(2990, 97,  2, 'Unit'                      ,   5.87, true , false, 'STOCK CONVERSION - BREAK ITEMS')
   ,(2991, 97,  3, 'Qty to break'              ,   6.36, true , true , 'STOCK CONVERSION - BREAK ITEMS')
   ,(2992, 97,  4, 'In stock'                  ,   6.72, true , false, 'STOCK CONVERSION - BREAK ITEMS')
   ,(2993, 97,  5, 'Batch'                     ,   9.78, true , true , 'STOCK CONVERSION - BREAK ITEMS')
   ,(2994, 97,  6, 'Made by'                   ,  24.69, true , false, 'STOCK CONVERSION - BREAK ITEMS')
   ,(2995, 97,  7, 'Cost ₹ / 1'                ,   9.54, true , false, 'STOCK CONVERSION - BREAK ITEMS')
   ,(2996, 97,  8, 'Value'                     ,   9.54, true , false, 'STOCK CONVERSION - BREAK ITEMS')
   ,(2997, 97,  9, 'LineId'                    ,   0.00, false, false, 'STOCK CONVERSION - BREAK ITEMS')
   ,(2998, 97, 10, 'ItemId'                    ,   0.00, false, false, 'STOCK CONVERSION - BREAK ITEMS')
   ,(2999, 97, 11, 'UnitId'                    ,   0.00, false, false, 'STOCK CONVERSION - BREAK ITEMS')
   ,(3000, 97, 12, 'LotId'                     ,   0.00, false, false, 'STOCK CONVERSION - BREAK ITEMS')
    -- 98 STOCK CONVERSION - WHAT COMES BACK
   ,(3001, 98,  0, '#'                         ,   2.44, true , false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3002, 98,  1, 'Input item'                ,  29.09, true , false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3003, 98,  2, 'Unit'                      ,   6.85, true , false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3004, 98,  3, 'Per 1'                     ,   5.87, true , false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3005, 98,  4, 'Back'                      ,   5.87, true , true , 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3006, 98,  5, 'Lot · expiry'              ,  20.42, true , false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3007, 98,  6, 'Bucket'                    ,  11.00, true , false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3008, 98,  7, 'Cost back'                 ,   8.80, true , false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3009, 98,  8, 'Value'                     ,   9.66, true , false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3010, 98,  9, 'InputItemId'               ,   0.00, false, false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3011, 98, 10, 'UnitId'                    ,   0.00, false, false, 'STOCK CONVERSION - WHAT COMES BACK')
   ,(3012, 98, 11, 'LotId'                     ,   0.00, false, false, 'STOCK CONVERSION - WHAT COMES BACK')
       ) v(id, tbl, no, name, width, visible, focus, tbl_name)
 WHERE EXISTS (SELECT 1 FROM fixed.ui_tables t WHERE t.ui_tbl_id = v.tbl AND t.ui_tbl_name = v.tbl_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e
                    WHERE e.ui_tbl_clm_table_id = v.tbl AND e.ui_tbl_clm_no = v.no AND e.ui_tbl_clm_is_deleted = false)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

SELECT setval('fixed.ui_tables_ui_tbl_id_seq',
              GREATEST((SELECT last_value FROM fixed.ui_tables_ui_tbl_id_seq),
                       (SELECT COALESCE(MAX(ui_tbl_id), 1) FROM fixed.ui_tables)), true);
SELECT setval('fixed.ui_table_columns_ui_tbl_clm_id_seq',
              GREATEST((SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq),
                       (SELECT COALESCE(MAX(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns)), true);


-- ── 12 · grids 225 / 227 / 228 (plan 9.3 item 2) ──────────────────────────
-- Tokens are always sent and compared as text, never cast. Dates leave as
-- date (225, as grid 122) or DD-MM-YYYY text (228); no timestamp leaves the
-- grids. 226 is B2's To Pack grid. The grid SQL holds no comment marker.
INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(225, 'MAIN LIST - STOCK CONVERSION',
 'Stock Conversion (menu 43) list, TxnMainView: one row per Make / Break of this branch and year, newest first. Tokens (send every one; compared as text): icompany_id, ibranch_id, iacc_year, ifrom_date, ito_date (yyyy-MM-dd on scv_doc_date; '''' = no bound), istatus ('''' / DRAFT / POSTED / CANCELLED), imode ('''' / MAKE / BREAK / REPACK; MAKE lists the repacks too). Title = Repack when every line is a pack, else Make; Break. Godown = the To godown of a Make, the From godown of a Break. Values w/o GST. Hidden: scv_id, scv_company_id, scv_branch_id, scv_acc_year, scv_mode, title_code, scv_device_id.',
 'scv_doc_date', 'Descending', 'Desktop', true, false, 'system',
$g225$SELECT h.scv_refno,
       h.scv_doc_date,
       CASE t.title_code WHEN 'REPACK' THEN 'Repack' WHEN 'BREAK' THEN 'Break' ELSE 'Make' END AS title_text,
       h.scv_status,
       COALESCE(g.gdl_name, '') AS godown_name,
       h.scv_line_count,
       h.scv_made_qty,
       h.scv_made_value,
       h.scv_written_off_value,
       COALESCE(e.emp_name, '') AS packed_by_name,
       COALESCE(NULLIF(d.dev_device_name, ''), d.dev_code, '') AS device_name,
       COALESCE(NULLIF(u.usr_display_name, ''), u.usr_login_name, h.scv_created_by, '') AS created_by_name,
       COALESCE(h.scv_remarks, '') AS scv_remarks,
       h.scv_id,
       h.scv_company_id,
       h.scv_branch_id,
       h.scv_acc_year,
       h.scv_mode,
       t.title_code,
       h.scv_device_id
  FROM stock.stock_conversion h
  CROSS JOIN LATERAL (
    SELECT CASE
             WHEN h.scv_mode = 'BREAK' THEN 'BREAK'
             WHEN EXISTS (SELECT 1
                            FROM stock.stock_conversion_item i
                           WHERE i.scvi_conversion_id = h.scv_id
                             AND i.scvi_acc_year = h.scv_acc_year
                             AND i.scvi_is_deleted = false)
              AND NOT EXISTS (SELECT 1
                                FROM stock.stock_conversion_item i
                                JOIN inventory.item_master m ON m.item_id = i.scvi_item_id
                               WHERE i.scvi_conversion_id = h.scv_id
                                 AND i.scvi_acc_year = h.scv_acc_year
                                 AND i.scvi_is_deleted = false
                                 AND m.item_is_pack_of_input = false) THEN 'REPACK'
             ELSE 'MAKE' END AS title_code
  ) t
  LEFT JOIN inventory.godown_locations g
         ON g.gdl_id = CASE WHEN h.scv_mode = 'BREAK' THEN h.scv_from_godown_id ELSE h.scv_to_godown_id END
  LEFT JOIN public.employee_master e ON e.emp_id = h.scv_packed_by_emp_id
  LEFT JOIN fixed.device_master d ON d.dev_id = h.scv_device_id
  LEFT JOIN public.user_master u ON u.usr_id::text = h.scv_created_by
 WHERE h.scv_company_id::text = 'icompany_id'
   AND h.scv_branch_id::text = 'ibranch_id'
   AND h.scv_acc_year = 'iacc_year'
   AND h.scv_is_deleted = false
   AND (NULLIF('ifrom_date', '') IS NULL OR h.scv_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR h.scv_doc_date::text <= 'ito_date')
   AND ('istatus' = '' OR h.scv_status = 'istatus')
   AND ('imode' = '' OR h.scv_mode = 'imode' OR t.title_code = 'imode')
 ORDER BY h.scv_doc_date DESC, h.scv_doc_datetime DESC, h.scv_id DESC$g225$)
,(227, 'POPUP - ITEMS MADE FROM AN INPUT',
 'Stock Conversion (menu 43) Quick fill: the live, active items whose Made from names this input (first choice or an "or" row), "No stock of its own" items left out (SCV_ITEM_NO_STOCK). Tokens (send every one; compared as text): icompany_id, iinput_item_id (ibranch_id may be sent, it is not used). Packs first. Hidden: item_id, base_uom_id (the made item''s base unit row), iri_line_no, iri_choice_no, item_is_pack_of_input, item_stock_policy.',
 'item_name_en', 'Ascending', 'Desktop', true, false, 'system',
$g227$SELECT i.item_name_en,
       COALESCE(i.item_code, '') AS item_code,
       COALESCE(u.unit_name, '') AS unit_name,
       r.iri_qty AS qty_per_1,
       COALESCE(iu.unit_name, '') AS input_unit_name,
       i.item_packing_charge,
       CASE WHEN i.item_is_pack_of_input THEN 'Yes' ELSE '' END AS pack_text,
       CASE i.item_stock_policy WHEN 'MAKE_WHEN_SHORT' THEN 'Make when short' ELSE 'Normal' END AS policy_text,
       CASE WHEN r.iri_choice_no > 1 THEN 'or' ELSE '' END AS choice_text,
       i.item_id,
       bu.iuc_id AS base_uom_id,
       r.iri_line_no,
       r.iri_choice_no,
       i.item_is_pack_of_input,
       i.item_stock_policy
  FROM inventory.item_recipe_input r
  JOIN inventory.item_master i ON i.item_id = r.iri_item_id
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN inventory.item_master ii ON ii.item_id = r.iri_input_item_id
  LEFT JOIN inventory.item_unit_master iu ON iu.unit_id = ii.item_base_unit_id
  LEFT JOIN inventory.item_unit_conversion bu ON bu.iuc_item_id = i.item_id
                                             AND bu.iuc_is_base_unit = true
                                             AND bu.iuc_is_active = true
                                             AND bu.iuc_is_deleted = false
 WHERE r.iri_input_item_id::text = 'iinput_item_id'
   AND r.iri_is_deleted = false
   AND r.iri_is_active = true
   AND i.item_is_deleted = false
   AND i.item_is_active = true
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
   AND i.item_stock_policy <> 'NO_STOCK'
 ORDER BY i.item_is_pack_of_input DESC, r.iri_qty DESC, i.item_name_en$g227$)
,(228, 'POPUP - MADE STOCK TO BREAK',
 'Stock Conversion (menu 43) Break batch picker (F3): the SALEABLE lots in this godown of items with a live Made from, stock > 0. Made by = the latest POSTED Make of THIS branch that made the lot (refno · date), its cost per 1 (w/o GST); a lot no Make of this branch made shows Made by blank and is refused by the Break (SCV_BREAK_NOT_MADE_HERE), listed last. Tokens (send every one; compared as text): icompany_id, ibranch_id, igodown_id. Hidden: item_id, lot_id, base_uom_id, src_conversion_id, src_acc_year, src_line_id, made_here (1 / 0).',
 'item_name_en', 'Ascending', 'Desktop', true, false, 'system',
$g228$SELECT i.item_name_en,
       COALESCE(i.item_code, '') AS item_code,
       COALESCE(u.unit_name, '') AS unit_name,
       COALESCE(l.slt_batch_no, '') AS batch_no,
       CASE WHEN l.slt_expiry_date IS NULL THEN '' ELSE to_char(l.slt_expiry_date, 'DD-MM-YYYY') END AS expiry_text,
       b.on_hand AS stock_qty,
       CASE WHEN mk.scv_id IS NULL THEN ''
            ELSE mk.scv_refno || ' · ' || to_char(mk.scv_doc_date, 'DD-MM-YYYY') END AS made_by_text,
       COALESCE(mk.scvi_cost_rate, 0) AS cost_rate,
       i.item_id,
       b.sbl_lot_id AS lot_id,
       bu.iuc_id AS base_uom_id,
       mk.scv_id AS src_conversion_id,
       mk.scv_acc_year AS src_acc_year,
       mk.scvi_id AS src_line_id,
       CASE WHEN mk.scv_id IS NULL THEN 0 ELSE 1 END AS made_here
  FROM (SELECT s.sbl_item_id, s.sbl_lot_id, SUM(s.sbl_on_hand_qty) AS on_hand
          FROM stock.stock_balance s
         WHERE s.sbl_is_deleted = false
           AND s.sbl_bucket = 'SALEABLE'
           AND s.sbl_lot_id IS NOT NULL
           AND s.sbl_company_id::text = 'icompany_id'
           AND s.sbl_branch_id::text = 'ibranch_id'
           AND s.sbl_godown_id::text = 'igodown_id'
         GROUP BY s.sbl_item_id, s.sbl_lot_id
        HAVING SUM(s.sbl_on_hand_qty) > 0) b
  JOIN inventory.item_master i ON i.item_id = b.sbl_item_id
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN stock.stock_lot l ON l.slt_id = b.sbl_lot_id
  LEFT JOIN inventory.item_unit_conversion bu ON bu.iuc_item_id = i.item_id
                                             AND bu.iuc_is_base_unit = true
                                             AND bu.iuc_is_active = true
                                             AND bu.iuc_is_deleted = false
  LEFT JOIN LATERAL (SELECT h.scv_id, h.scv_acc_year, h.scv_refno, h.scv_doc_date, x.scvi_id, x.scvi_cost_rate
                       FROM stock.stock_conversion_item x
                       JOIN stock.stock_conversion h ON h.scv_id = x.scvi_conversion_id
                                                    AND h.scv_acc_year = x.scvi_acc_year
                      WHERE x.scvi_lot_id = b.sbl_lot_id
                        AND x.scvi_item_id = b.sbl_item_id
                        AND x.scvi_is_deleted = false
                        AND h.scv_mode = 'MAKE'
                        AND h.scv_status = 'POSTED'
                        AND h.scv_is_deleted = false
                        AND h.scv_branch_id::text = 'ibranch_id'
                      ORDER BY h.scv_doc_date DESC, h.scv_doc_datetime DESC
                      LIMIT 1) mk ON true
 WHERE i.item_is_deleted = false
   AND EXISTS (SELECT 1
                 FROM inventory.item_recipe_input r
                WHERE r.iri_item_id = i.item_id
                  AND r.iri_is_deleted = false
                  AND r.iri_is_active = true)
 ORDER BY CASE WHEN mk.scv_id IS NULL THEN 1 ELSE 0 END, i.item_name_en, l.slt_expiry_date NULLS LAST, COALESCE(l.slt_batch_no, '')$g228$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_notes, grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, v.fld, false, 'system'
  FROM (VALUES
    ('01a2129c-2250-7000-8000-000000225001'::uuid, 225::bigint, 1::integer, 'Doc no'::text, 'scv_refno'::text, 'Text'::text, 14.00::numeric, 'Left'::text, true::boolean, true::boolean, 'MAIN LIST - STOCK CONVERSION'::text)
   ,('01a2129c-2250-7000-8000-000000225002', 225,  2, 'Date'          , 'scv_doc_date'           , 'Date'    ,  7.00, 'Center', true , true , 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225003', 225,  3, 'Title'         , 'title_text'             , 'Text'    ,  6.00, 'Left'  , true , true , 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225004', 225,  4, 'Status'        , 'scv_status'             , 'Text'    ,  7.00, 'Center', true , true , 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225005', 225,  5, 'Godown'        , 'godown_name'            , 'Text'    , 11.00, 'Left'  , true , true , 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225006', 225,  6, 'Lines'         , 'scv_line_count'         , 'Number'  ,  4.00, 'Right' , true , false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225007', 225,  7, 'Made qty'      , 'scv_made_qty'           , 'Number'  ,  7.00, 'Right' , true , false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225008', 225,  8, 'Made value'    , 'scv_made_value'         , 'Currency',  8.00, 'Right' , true , false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225009', 225,  9, 'Written off'   , 'scv_written_off_value'  , 'Currency',  7.00, 'Right' , true , false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225010', 225, 10, 'Packed by'     , 'packed_by_name'         , 'Text'    ,  9.00, 'Left'  , true , true , 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225011', 225, 11, 'Counter'       , 'device_name'            , 'Text'    ,  7.00, 'Left'  , true , true , 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225012', 225, 12, 'By'            , 'created_by_name'        , 'Text'    ,  7.00, 'Left'  , true , true , 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225013', 225, 13, 'Remarks'       , 'scv_remarks'            , 'Text'    ,  6.00, 'Left'  , true , true , 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225014', 225, 14, 'Id'            , 'scv_id'                 , 'Text'    ,  0.00, 'Left'  , false, false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225015', 225, 15, 'Company'       , 'scv_company_id'         , 'Text'    ,  0.00, 'Left'  , false, false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225016', 225, 16, 'Branch'        , 'scv_branch_id'          , 'Text'    ,  0.00, 'Left'  , false, false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225017', 225, 17, 'Year'          , 'scv_acc_year'           , 'Text'    ,  0.00, 'Left'  , false, false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225018', 225, 18, 'Mode'          , 'scv_mode'               , 'Text'    ,  0.00, 'Left'  , false, false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225019', 225, 19, 'Title code'    , 'title_code'             , 'Text'    ,  0.00, 'Left'  , false, false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2250-7000-8000-000000225020', 225, 20, 'Device id'     , 'scv_device_id'          , 'Text'    ,  0.00, 'Left'  , false, false, 'MAIN LIST - STOCK CONVERSION')
   ,('01a2129c-2270-7000-8000-000000227001', 227,  1, 'Item made'     , 'item_name_en'           , 'Text'    , 34.00, 'Left'  , true , true , 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227002', 227,  2, 'Code'          , 'item_code'              , 'Text'    , 10.00, 'Left'  , true , true , 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227003', 227,  3, 'Unit'          , 'unit_name'              , 'Text'    ,  8.00, 'Left'  , true , false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227004', 227,  4, 'Qty per 1'     , 'qty_per_1'              , 'Number'  , 10.00, 'Right' , true , false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227005', 227,  5, 'Input unit'    , 'input_unit_name'        , 'Text'    ,  8.00, 'Left'  , true , false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227006', 227,  6, 'Packing'       , 'item_packing_charge'    , 'Number'  ,  8.00, 'Right' , true , false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227007', 227,  7, 'A pack'        , 'pack_text'              , 'Text'    ,  6.00, 'Center', true , false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227008', 227,  8, 'Stock policy'  , 'policy_text'            , 'Text'    , 12.00, 'Left'  , true , false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227009', 227,  9, 'Or'            , 'choice_text'            , 'Text'    ,  4.00, 'Center', true , false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227010', 227, 10, 'Item id'       , 'item_id'                , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227011', 227, 11, 'Base unit id'  , 'base_uom_id'            , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227012', 227, 12, 'Line no'       , 'iri_line_no'            , 'Number'  ,  0.00, 'Left'  , false, false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227013', 227, 13, 'Choice no'     , 'iri_choice_no'          , 'Number'  ,  0.00, 'Left'  , false, false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227014', 227, 14, 'Pack'          , 'item_is_pack_of_input'  , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2270-7000-8000-000000227015', 227, 15, 'Policy'        , 'item_stock_policy'      , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - ITEMS MADE FROM AN INPUT')
   ,('01a2129c-2280-7000-8000-000000228001', 228,  1, 'Item'          , 'item_name_en'           , 'Text'    , 26.00, 'Left'  , true , true , 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228002', 228,  2, 'Code'          , 'item_code'              , 'Text'    ,  8.00, 'Left'  , true , true , 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228003', 228,  3, 'Unit'          , 'unit_name'              , 'Text'    ,  6.00, 'Left'  , true , false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228004', 228,  4, 'Batch'         , 'batch_no'               , 'Text'    , 10.00, 'Left'  , true , true , 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228005', 228,  5, 'Expiry'        , 'expiry_text'            , 'Text'    ,  8.00, 'Center', true , false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228006', 228,  6, 'In stock'      , 'stock_qty'              , 'Number'  ,  8.00, 'Right' , true , false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228007', 228,  7, 'Made by'       , 'made_by_text'           , 'Text'    , 24.00, 'Left'  , true , true , 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228008', 228,  8, 'Cost ₹ / 1'    , 'cost_rate'              , 'Number'  , 10.00, 'Right' , true , false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228009', 228,  9, 'Item id'       , 'item_id'                , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228010', 228, 10, 'Lot id'        , 'lot_id'                 , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228011', 228, 11, 'Base unit id'  , 'base_uom_id'            , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228012', 228, 12, 'Make id'       , 'src_conversion_id'      , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228013', 228, 13, 'Make year'     , 'src_acc_year'           , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228014', 228, 14, 'Make line id'  , 'src_line_id'            , 'Text'    ,  0.00, 'Left'  , false, false, 'POPUP - MADE STOCK TO BREAK')
   ,('01a2129c-2280-7000-8000-000000228015', 228, 15, 'Made here'     , 'made_here'              , 'Number'  ,  0.00, 'Left'  , false, false, 'POPUP - MADE STOCK TO BREAK')
       ) v(id, grid, no, name, fld, typ, width, align, visible, filter, grid_name)
 WHERE EXISTS (SELECT 1 FROM fixed.grid_details d
                WHERE d.grid_id = v.grid AND d.grid_name = v.grid_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.grid_columns e
                    WHERE e.grid_id = v.grid AND e.grid_column_number = v.no AND e.grid_column_is_deleted = false)
ON CONFLICT (grid_column_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));


-- ── 13 · dropdowns 85 / 86 / 87 (plan 9.3 item 4) ─────────────────────────
-- Params always sent, compared as text, never cast. A dropdown that exists
-- (by id or name) is left as it is.
INSERT INTO fixed.dropdown_details
       (dropdown_id, dropdown_name, dropdown_description, dropdown_sql,
        dropdown_sort_order, dropdown_sort_column, dropdown_completion,
        dropdown_max_visible_items, dropdown_show_header, dropdown_width,
        dropdown_device_type, dropdown_created_by)
SELECT v.id, v.name, v.descr, v.dsql, 'asc', v.sort_col, v.sort_col, 12, true, 0, 'Desktop', 'system'
  FROM (VALUES
    (85, 'ITEMS - SCRAP'::text,
     'Stock Conversion (menu 43) Scrap item picker, and App Settings inventory.empty_bag_item (N4): live, active items ticked Scrap of this company or shared (company NULL); code, name, base unit, Scrap rate (w/o GST per base unit, 0 when none), Scrap of; barcode searched but hidden; item_scrap_of_item_id hidden. Param icompany_id, always sent; compared as text, never cast.'::text,
$d85$SELECT i.item_id,
       COALESCE(i.item_code, '') AS item_code,
       i.item_name_en,
       COALESCE(u.unit_name, '') AS unit_name,
       COALESCE(i.item_scrap_rate, 0) AS scrap_rate,
       COALESCE(so.item_name_en, '') AS scrap_of_name,
       COALESCE(i.item_default_barcode, '') AS item_default_barcode,
       i.item_scrap_of_item_id
  FROM inventory.item_master i
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN inventory.item_master so ON so.item_id = i.item_scrap_of_item_id
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND i.item_is_scrap = true
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
 ORDER BY i.item_name_en$d85$::text, 'item_name_en'::text)
   ,(86, 'ITEMS - MADE FROM',
     'Stock Conversion (menu 43) Item made picker: live, active, non-service items of this company or shared that have a live Made from, "No stock of its own" left out; code, name, base unit, Made from (the one input''s name, or "6 inputs"), A pack, SALEABLE on-hand stock at this branch (all godowns, base unit); barcode searched but hidden. Params icompany_id, ibranch_id, always sent; compared as text, never cast.',
$d86$SELECT i.item_id,
       COALESCE(i.item_code, '') AS item_code,
       i.item_name_en,
       COALESCE(u.unit_name, '') AS unit_name,
       CASE WHEN rc.line_count = 1 THEN COALESCE(f.item_name_en, '')
            ELSE rc.line_count || ' inputs' END AS inputs_text,
       CASE WHEN i.item_is_pack_of_input THEN 'Yes' ELSE '' END AS pack_text,
       COALESCE(s.stock_qty, 0) AS stock_qty,
       COALESCE(i.item_default_barcode, '') AS item_default_barcode
  FROM inventory.item_master i
  JOIN (SELECT r.iri_item_id, count(DISTINCT r.iri_line_no) AS line_count
          FROM inventory.item_recipe_input r
         WHERE r.iri_is_deleted = false
           AND r.iri_is_active = true
         GROUP BY r.iri_item_id) rc ON rc.iri_item_id = i.item_id
  LEFT JOIN LATERAL (SELECT m.item_name_en
                       FROM inventory.item_recipe_input r
                       JOIN inventory.item_master m ON m.item_id = r.iri_input_item_id
                      WHERE r.iri_item_id = i.item_id
                        AND r.iri_is_deleted = false
                        AND r.iri_is_active = true
                      ORDER BY r.iri_line_no, r.iri_choice_no
                      LIMIT 1) f ON true
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN (SELECT b.sbl_item_id, SUM(b.sbl_on_hand_qty) AS stock_qty
               FROM stock.stock_balance b
              WHERE b.sbl_is_deleted = false
                AND b.sbl_bucket = 'SALEABLE'
                AND b.sbl_company_id::text = 'icompany_id'
                AND b.sbl_branch_id::text = 'ibranch_id'
              GROUP BY b.sbl_item_id) s ON s.sbl_item_id = i.item_id
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND i.item_is_service = false
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
   AND i.item_stock_policy <> 'NO_STOCK'
 ORDER BY i.item_name_en$d86$, 'item_name_en')
   ,(87, 'ITEMS - USED AS INPUT',
     'Stock Conversion (menu 43) Quick fill input picker: live, active items that a live Made from of a live item of this company names (first choice or an "or" row; "No stock of its own" made items not counted); code, name, base unit, Goes into ("3 items"), SALEABLE on-hand stock at this branch (all godowns, base unit); barcode searched but hidden. Params icompany_id, ibranch_id, always sent; compared as text, never cast.',
$d87$SELECT i.item_id,
       COALESCE(i.item_code, '') AS item_code,
       i.item_name_en,
       COALESCE(u.unit_name, '') AS unit_name,
       uc.made_count || CASE WHEN uc.made_count = 1 THEN ' item' ELSE ' items' END AS made_text,
       COALESCE(s.stock_qty, 0) AS stock_qty,
       COALESCE(i.item_default_barcode, '') AS item_default_barcode
  FROM inventory.item_master i
  JOIN (SELECT r.iri_input_item_id, count(DISTINCT r.iri_item_id) AS made_count
          FROM inventory.item_recipe_input r
          JOIN inventory.item_master m ON m.item_id = r.iri_item_id
         WHERE r.iri_is_deleted = false
           AND r.iri_is_active = true
           AND m.item_is_deleted = false
           AND m.item_is_active = true
           AND m.item_stock_policy <> 'NO_STOCK'
           AND (m.item_company_id IS NULL OR m.item_company_id::text = 'icompany_id')
         GROUP BY r.iri_input_item_id) uc ON uc.iri_input_item_id = i.item_id
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN (SELECT b.sbl_item_id, SUM(b.sbl_on_hand_qty) AS stock_qty
               FROM stock.stock_balance b
              WHERE b.sbl_is_deleted = false
                AND b.sbl_bucket = 'SALEABLE'
                AND b.sbl_company_id::text = 'icompany_id'
                AND b.sbl_branch_id::text = 'ibranch_id'
              GROUP BY b.sbl_item_id) s ON s.sbl_item_id = i.item_id
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
 ORDER BY i.item_name_en$d87$, 'item_name_en')
       ) v(id, name, descr, dsql, sort_col)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.dropdown_details d
                    WHERE d.dropdown_id = v.id OR upper(d.dropdown_name) = v.name);

INSERT INTO fixed.dropdown_columns
       (dropdown_columns_id, dropdown_columns_dropdown_id, dropdown_columns_no, dropdown_columns_data_type,
        dropdown_columns_name, dropdown_columns_alias, dropdown_columns_width,
        dropdown_columns_visiblity, dropdown_columns_allignment, dropdown_columns_filter,
        dropdown_columns_sql_name, dropdown_columns_created_by)
SELECT v.id, v.dd, v.no, v.dtype, v.name, NULL, v.width, v.visible, v.align, v.filter, v.field, 'system'
  FROM (VALUES
    ('01a2129c-8500-7000-8000-000000000850'::uuid, 85, 0, 'Text'::text, '#'::text, 10.00::numeric, false::boolean, 'Left'::text, false::boolean, 'item_id'::text, 'ITEMS - SCRAP'::text)
   ,('01a2129c-8500-7000-8000-000000000851', 85, 1, 'Text'   , 'Code'       , 15.00, true , 'Left'  , true , 'item_code'             , 'ITEMS - SCRAP')
   ,('01a2129c-8500-7000-8000-000000000852', 85, 2, 'Text'   , 'Item'       , 40.00, true , 'Left'  , true , 'item_name_en'          , 'ITEMS - SCRAP')
   ,('01a2129c-8500-7000-8000-000000000853', 85, 3, 'Text'   , 'Unit'       , 10.00, true , 'Left'  , false, 'unit_name'             , 'ITEMS - SCRAP')
   ,('01a2129c-8500-7000-8000-000000000854', 85, 4, 'Numeric', 'Scrap rate' , 15.00, true , 'Right' , false, 'scrap_rate'            , 'ITEMS - SCRAP')
   ,('01a2129c-8500-7000-8000-000000000855', 85, 5, 'Text'   , 'Scrap of'   , 20.00, true , 'Left'  , true , 'scrap_of_name'         , 'ITEMS - SCRAP')
   ,('01a2129c-8500-7000-8000-000000000856', 85, 6, 'Text'   , 'Barcode'    , 10.00, false, 'Left'  , true , 'item_default_barcode'  , 'ITEMS - SCRAP')
   ,('01a2129c-8500-7000-8000-000000000857', 85, 7, 'Text'   , 'Scrap of id',  0.00, false, 'Left'  , false, 'item_scrap_of_item_id' , 'ITEMS - SCRAP')
   ,('01a2129c-8600-7000-8000-000000000860', 86, 0, 'Text'   , '#'          , 10.00, false, 'Left'  , false, 'item_id'               , 'ITEMS - MADE FROM')
   ,('01a2129c-8600-7000-8000-000000000861', 86, 1, 'Text'   , 'Code'       , 12.00, true , 'Left'  , true , 'item_code'             , 'ITEMS - MADE FROM')
   ,('01a2129c-8600-7000-8000-000000000862', 86, 2, 'Text'   , 'Item'       , 40.00, true , 'Left'  , true , 'item_name_en'          , 'ITEMS - MADE FROM')
   ,('01a2129c-8600-7000-8000-000000000863', 86, 3, 'Text'   , 'Unit'       , 10.00, true , 'Left'  , false, 'unit_name'             , 'ITEMS - MADE FROM')
   ,('01a2129c-8600-7000-8000-000000000864', 86, 4, 'Text'   , 'Made from'  , 20.00, true , 'Left'  , true , 'inputs_text'           , 'ITEMS - MADE FROM')
   ,('01a2129c-8600-7000-8000-000000000865', 86, 5, 'Text'   , 'A pack'     ,  6.00, true , 'Center', false, 'pack_text'             , 'ITEMS - MADE FROM')
   ,('01a2129c-8600-7000-8000-000000000866', 86, 6, 'Numeric', 'Stock'      , 12.00, true , 'Right' , false, 'stock_qty'             , 'ITEMS - MADE FROM')
   ,('01a2129c-8600-7000-8000-000000000867', 86, 7, 'Text'   , 'Barcode'    , 10.00, false, 'Left'  , true , 'item_default_barcode'  , 'ITEMS - MADE FROM')
   ,('01a2129c-8700-7000-8000-000000000870', 87, 0, 'Text'   , '#'          , 10.00, false, 'Left'  , false, 'item_id'               , 'ITEMS - USED AS INPUT')
   ,('01a2129c-8700-7000-8000-000000000871', 87, 1, 'Text'   , 'Code'       , 15.00, true , 'Left'  , true , 'item_code'             , 'ITEMS - USED AS INPUT')
   ,('01a2129c-8700-7000-8000-000000000872', 87, 2, 'Text'   , 'Item'       , 45.00, true , 'Left'  , true , 'item_name_en'          , 'ITEMS - USED AS INPUT')
   ,('01a2129c-8700-7000-8000-000000000873', 87, 3, 'Text'   , 'Unit'       , 10.00, true , 'Left'  , false, 'unit_name'             , 'ITEMS - USED AS INPUT')
   ,('01a2129c-8700-7000-8000-000000000874', 87, 4, 'Text'   , 'Goes into'  , 15.00, true , 'Left'  , false, 'made_text'             , 'ITEMS - USED AS INPUT')
   ,('01a2129c-8700-7000-8000-000000000875', 87, 5, 'Numeric', 'Stock'      , 15.00, true , 'Right' , false, 'stock_qty'             , 'ITEMS - USED AS INPUT')
   ,('01a2129c-8700-7000-8000-000000000876', 87, 6, 'Text'   , 'Barcode'    , 10.00, false, 'Left'  , true , 'item_default_barcode'  , 'ITEMS - USED AS INPUT')
       ) v(id, dd, no, dtype, name, width, visible, align, filter, field, dd_name)
 WHERE EXISTS (SELECT 1 FROM fixed.dropdown_details d WHERE d.dropdown_id = v.dd AND upper(d.dropdown_name) = v.dd_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.dropdown_columns c
                    WHERE c.dropdown_columns_dropdown_id = v.dd AND c.dropdown_columns_no = v.no)
ON CONFLICT (dropdown_columns_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.dropdown_details', 'dropdown_id'),
              GREATEST((SELECT COALESCE(max(dropdown_id), 1) FROM fixed.dropdown_details),
                       (SELECT last_value FROM fixed.dropdown_details_dropdown_id_seq)));


-- ── 14 · wording rows (notes 120), catalogue 2026-11-29.4 (plan 10.4) ─────
-- {name} values are filled by the server (titles too); the filler drops a
-- name it cannot fill. prisma/seed/Error_Messages.json carries the same rows.
-- SCV_RIGHT_*: one row per right, the verb written out (no {action} param).
-- SCV_INPUT_NO_STOCK: the Phase A review's offline pair (an input that became
-- "No stock of its own" at another branch while this branch gave it to a
-- recipe); its own SCV_ code, not ITEM_RECIPE_INPUT_NO_STOCK, whose to-do
-- speaks to the item card.
-- STOCK_GODOWN_FROZEN (the user, 2026-11-28: it had no wording row): raised
-- by StockPostingService.assertNotFrozen on EVERY stock post, cancel and
-- transfer recall (stock documents, purchase / sales shadow vouchers, Stock
-- Conversion) with field docDatetime and NO params, so the words name no
-- godown or time and suggest nothing a cancel cannot do. Its title is
-- DN_GODOWN_FROZEN's (the delivery note's own code for the same freeze).
-- Not here, "as today": STOCK_DEVICE_NOT_FOUND / STOCK_DEVICE_BLOCKED
-- (worded already).
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('SCV_RIGHT_VIEW', '', 'en', 'Not allowed', 'You have no right to open a stock conversion.', 'Ask the admin.')
    ,('SCV_RIGHT_CREATE', '', 'en', 'Not allowed', 'You have no right to create a stock conversion.', 'Ask the admin.')
    ,('SCV_RIGHT_EDIT', '', 'en', 'Not allowed', 'You have no right to edit a stock conversion.', 'Ask the admin.')
    ,('SCV_RIGHT_POST', '', 'en', 'Not allowed', 'You have no right to post a stock conversion.', 'Ask the admin.')
    ,('SCV_RIGHT_CANCEL', '', 'en', 'Not allowed', 'You have no right to cancel a stock conversion.', 'Ask the admin.')
    ,('SCV_RIGHT_PRINT', '', 'en', 'Not allowed', 'You have no right to print a stock conversion.', 'Ask the admin.')
    ,('SCV_NOT_FOUND', '', 'en', 'Entry not found', 'This stock conversion is not there, or it belongs to another branch.', 'Open it again from the list (Ctrl+O).')
    ,('SCV_NOT_DRAFT', '', 'en', 'Already {status}', '{refno} is {status}.', 'A posted entry is corrected with a Break or a Stock Adjustment.')
    ,('SCV_MODE_LOCKED', '', 'en', 'Mode is fixed', 'This entry was saved as {mode}.', 'Start a new entry (Ctrl+N).')
    ,('SCV_NO_LINES', '', 'en', 'Nothing to make', 'No line has a qty.', 'Type a qty on a line.')
    ,('SCV_ITEM_TWICE', '', 'en', 'Item twice', '{item} is on two lines.', 'Add the qty on one line.')
    ,('SCV_ITEM_NO_RECIPE', '', 'en', 'No recipe', '{item} has no Made from.', 'Fill its Made from tab first.')
    ,('SCV_ITEM_NO_STOCK', '', 'en', 'Made at the bill only', '{item} has no stock of its own.', 'It is made at the bill; nothing to make ahead.')
    ,('SCV_ITEM_IS_INPUT', '', 'en', 'One level only', '{item} is made on this entry and also goes into it.', 'Make it in its own entry first.')
    ,('SCV_CHOICE_NOT_LISTED', '', 'en', 'Not on the recipe', '{input} is not a choice for {item}.', 'Pick one of its listed inputs.')
    ,('SCV_RECIPE_BROKEN', '', 'en', 'Recipe needs a look', '{item}''s Made from has a row twice.', 'Open its card and save the Made from tab again.')
    ,('SCV_INPUT_NO_STOCK', '', 'en', 'Input has no stock', '{input} in {item}''s Made from has no stock of its own, so nothing can be taken from it.', 'Open {item}''s card and pick another input, or set {input}''s Stock policy back to Normal.')
    ,('SCV_INPUT_SHORT', '', 'en', 'Not enough {input}', '{godown} has {have} of the {needed} needed: {canMake} can be made now.', 'Make {canMake} (Alt+M), or bring {input} in first.')
    ,('SCV_ACTUAL_BELOW_NEEDED', '', 'en', 'Actual used too low', '{input}: {actual} used cannot make packs that hold {needed}.', 'Check the actual used.')
    ,('SCV_LOSS_ABOVE_ALLOWED', '', 'en', 'Above the allowed loss', '{input}: {loss} is {lossPct} % of {needed}, above its {allowedPct} %.', 'Post anyway: {allowedQty} goes into the cost, {writtenOff} is written off as packing loss.')
    ,('SCV_EXPIRY_AFTER_INPUT', '', 'en', 'Expiry too late', '{item} expires {cap} with {lot} of {input} inside.', 'Type {cap} or earlier.')
    ,('SCV_EXPIRY_BEFORE_PACKED', '', 'en', 'Wrong expiry', 'Expiry is before the packed-on date.', 'Type a later date.')
    ,('SCV_SCRAP_NOT_SCRAP_ITEM', '', 'en', 'Not a scrap item', '{item} is not ticked Scrap.', 'Tick Scrap on its card, or pick another.')
    ,('SCV_SCRAP_FROM_INVALID', '', 'en', 'Wrong input', '{input} does not go into this entry.', 'Pick one of its inputs.')
    ,('SCV_PRICE_ABOVE_MRP', '', 'en', 'Price above MRP', 'RET {price} is above the MRP {mrp}.', 'Type a lower price or a new MRP.')
    ,('SCV_PRICE_BELOW_COST', '', 'en', 'Price below cost', 'RET {price} of {item} is below this Make''s cost {cost}.', 'Type a higher price (or Post anyway when allowed).')
    ,('SCV_GODOWN_NOT_IN_BRANCH', '', 'en', 'Wrong godown', '{godown} is not in this branch.', 'Pick one of this branch.')
    ,('SCV_DATE_OUTSIDE_YEAR', '', 'en', 'Wrong date', '{date} is not in {accYear}.', 'Pick a date in this year.')
    ,('SCV_BREAK_LOT_REQUIRED', '', 'en', 'Pick the batch', 'Which batch of {item} is broken?', 'Pick it from the list (F3).')
    ,('SCV_BREAK_NOT_MADE_HERE', '', 'en', 'Not made here', '{batch} of {item} was not made by a Make at this branch.', 'Correct it with a Stock Adjustment.')
    ,('SCV_BREAK_ABOVE_STOCK', '', 'en', 'Not that many', '{godown} has {have} of {item} {batch}.', 'Type {have} or less.')
    ,('SCV_BREAK_BACK_ABOVE', '', 'en', 'Too many back', '{input}: only {default} went into {qty} {item}.', 'Type {default} or less.')
    ,('SCV_CANCEL_REASON_REQUIRED', '', 'en', 'Reason needed', 'Say why this entry is cancelled.', 'Type the reason.')
    ,('SCV_CANCEL_OUTPUT_USED', '', 'en', 'Already used', '{qty} of {item} {batch} has left {godown} since this Make.', 'Correct it with a Break or a Stock Adjustment.')
    ,('APP_SETTING_EMPTY_BAG_ITEM_INVALID', '', 'en', 'Not a scrap item', '{item} is not ticked Scrap.', 'Pick an item ticked Scrap.')
    ,('STOCK_GODOWN_FROZEN', '', 'en', 'Godown being counted', 'A godown on this document is frozen for a physical stock count at this time.', 'Post or cancel that count (Physical Stock) first, then try again.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-11-29.4',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-11-29.4';
