-- Salesman Commission, step 3: the approved month (plan-salesman-commission-2026-12-26.md, sections 4.8, 5.2, 5.3, 5.4).
--  1 · sales.salesman_comm_month (ccm_), _emp (cme_), _rule (cmr_), _doc (cmd_), PARTITION BY LIST on their acc_year, key (id, acc_year).
--      TRANSACTION, written once when head office approves a month, never edited. Every CHECK looks at one row only and nothing is
--      UNIQUE, so two servers can never stop a sync. One approval for each company and month is checked by the server, under a lock.
--      Minus figures (returns, a changed bill, a minus carried on) are stored with their minus.
--  2 · the usual two sync triggers and the pending index on these four tables only (sync_install_triggers() would lock every table).
--  3 · public.ensure_acc_year_partitions: the body of 20261130100000 copied forward unchanged, plus the four tables, parent before
--      child, before the stock engine's call. Then the partitions of every year public.txn_status_log has one for. A new database has
--      no year yet: company create, Start New Year and the server start call the function.
--  4 · menu 333 "Salesman Commission" under 330 Sales Reports. POST = approve, OVERRIDE = see cost and profit. No user_menus rows.
--  5 · ui_tables 114-118 and their columns 3162-3215: the statement, how it is worked out, the bills of one salesman, what was left
--      out, the shops in the approve window. Widths = the pictures', in percent. Cost and Profit of 116 are hidden in the layout.
--  6 · print purposes SALESMAN_COMM_SCHEME (sort 161) and SALESMAN_COMMISSION (sort 140). Purposes have no seed file: this is their only source.
--  7 · table register rows 644-647.
--  8 · the links to company, branch, employee and scheme. LAST on purpose: each one stops writing (not reading) there until the commit.
-- Seeds: Menu_Master.sql, Ui_Tables.sql, Ui_Table_Columns.sql, Db_Table_Master.sql, Error_Messages.json.
-- An id held by something else stops the migration. Re-running changes nothing. No new function, no trigger of our own.
SET LOCAL lock_timeout = '2s';

DO $$
DECLARE v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('menu %s is "%s"', menu_id, menu_name) AS x FROM fixed.menu_master
         WHERE (menu_id = 333) <> (menu_name = 'Salesman Commission')
        UNION ALL
        SELECT format('ui_table %s is "%s"', ui_tbl_id, ui_tbl_name) FROM fixed.ui_tables
         WHERE (ui_tbl_id BETWEEN 114 AND 118) <> (COALESCE(ui_tbl_name, '') LIKE 'SALESMAN COMMISSION - %')
        UNION ALL
        SELECT format('ui_table_column %s is on table %s', ui_tbl_clm_id, ui_tbl_clm_table_id) FROM fixed.ui_table_columns
         WHERE ui_tbl_clm_id BETWEEN 3162 AND 3215 AND COALESCE(ui_tbl_clm_table_id, 0) NOT BETWEEN 114 AND 118
        UNION ALL
        SELECT format('table register %s is %s', dtm_id, dtm_table) FROM public.db_table_master
         WHERE (dtm_id BETWEEN 644 AND 647) <> (dtm_schema = 'sales' AND dtm_table LIKE 'salesman\_comm\_month%')
        UNION ALL
        SELECT format('print purpose %s has the id %s', ppo_code, ppo_id) FROM public.print_purpose
         WHERE (ppo_id = '01a2129c-3330-7000-8000-000000000001'::uuid AND ppo_code <> 'SALESMAN_COMM_SCHEME')
            OR (ppo_id = '01a2129c-3330-7000-8000-000000000002'::uuid AND ppo_code <> 'SALESMAN_COMMISSION')
        UNION ALL
        SELECT format('sales.%s is there and not partitioned', c.relname) FROM pg_class c
         WHERE c.relnamespace = 'sales'::regnamespace AND c.relkind <> 'p'
           AND c.relname IN ('salesman_comm_month', 'salesman_comm_month_emp', 'salesman_comm_month_rule', 'salesman_comm_month_doc')
    ) c;
    IF v IS NOT NULL THEN
        RAISE EXCEPTION 'Salesman Commission step 3: %. Take free ids here and in the seed files. Nothing was changed.', v;
    END IF;
END $$;

-- 1
CREATE TABLE IF NOT EXISTS sales.salesman_comm_month (
    ccm_id               uuid           NOT NULL DEFAULT uuidv7(),
    ccm_company_id       uuid           NOT NULL,
    ccm_branch_id        uuid           NOT NULL,
    ccm_acc_year         character(9)   NOT NULL,
    ccm_tenant_id        uuid           NULL,
    ccm_month            date           NOT NULL,
    ccm_status           varchar(10)    NOT NULL DEFAULT 'APPROVED',
    ccm_approved_on      timestamptz(6) NOT NULL,
    ccm_approved_by      varchar(50)    NOT NULL,
    ccm_sync_checked     boolean        NOT NULL DEFAULT false,
    ccm_shop_state       jsonb          NOT NULL DEFAULT '[]'::jsonb,
    ccm_left_out         jsonb          NOT NULL DEFAULT '{}'::jsonb,
    ccm_total_commission numeric(18,2)  NOT NULL DEFAULT 0,
    ccm_total_payable    numeric(18,2)  NOT NULL DEFAULT 0,
    ccm_total_carry      numeric(18,2)  NOT NULL DEFAULT 0,
    ccm_is_active        boolean        NOT NULL DEFAULT true,
    ccm_is_deleted       boolean        NOT NULL DEFAULT false,
    ccm_sync_date        timestamptz(6) NULL,
    ccm_created_on       timestamptz(6) NOT NULL DEFAULT now(),
    ccm_created_by       varchar(50)    NOT NULL,
    ccm_modified_on      timestamptz(6) NULL,
    ccm_modified_by      varchar(50)    NULL,
    CONSTRAINT pk_salesman_comm_month PRIMARY KEY (ccm_id, ccm_acc_year),
    CONSTRAINT ck_ccm_month CHECK (EXTRACT(DAY FROM ccm_month) = 1),
    CONSTRAINT ck_ccm_status CHECK (ccm_status IN ('APPROVED', 'CANCELLED'))
) PARTITION BY LIST (ccm_acc_year);

CREATE TABLE IF NOT EXISTS sales.salesman_comm_month_emp (
    cme_id            uuid           NOT NULL DEFAULT uuidv7(),
    cme_month_id      uuid           NOT NULL,
    cme_company_id    uuid           NOT NULL,
    cme_branch_id     uuid           NOT NULL,
    cme_acc_year      character(9)   NOT NULL,
    cme_tenant_id     uuid           NULL,
    cme_emp_id        uuid           NOT NULL,
    cme_emp_name      varchar(200)   NOT NULL,
    cme_emp_branch_id uuid           NULL,
    cme_bill_count    integer        NOT NULL DEFAULT 0,
    cme_sales         numeric(18,2)  NOT NULL DEFAULT 0,
    cme_returns       numeric(18,2)  NOT NULL DEFAULT 0,
    cme_earlier       numeric(18,2)  NOT NULL DEFAULT 0,
    cme_commission    numeric(18,2)  NOT NULL DEFAULT 0,
    cme_brought_fwd   numeric(18,2)  NOT NULL DEFAULT 0,
    cme_payable       numeric(18,2)  NOT NULL DEFAULT 0,
    cme_carry         numeric(18,2)  NOT NULL DEFAULT 0,
    cme_is_active     boolean        NOT NULL DEFAULT true,
    cme_is_deleted    boolean        NOT NULL DEFAULT false,
    cme_sync_date     timestamptz(6) NULL,
    cme_created_on    timestamptz(6) NOT NULL DEFAULT now(),
    cme_created_by    varchar(50)    NOT NULL,
    cme_modified_on   timestamptz(6) NULL,
    cme_modified_by   varchar(50)    NULL,
    CONSTRAINT pk_salesman_comm_month_emp PRIMARY KEY (cme_id, cme_acc_year),
    CONSTRAINT fk_cme_month FOREIGN KEY (cme_month_id, cme_acc_year) REFERENCES sales.salesman_comm_month (ccm_id, ccm_acc_year) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_cme_bill_count CHECK (cme_bill_count >= 0),
    CONSTRAINT ck_cme_payable CHECK (cme_payable = GREATEST(cme_commission + cme_brought_fwd, 0)),
    CONSTRAINT ck_cme_carry CHECK (cme_carry = LEAST(cme_commission + cme_brought_fwd, 0))
) PARTITION BY LIST (cme_acc_year);

CREATE TABLE IF NOT EXISTS sales.salesman_comm_month_rule (
    cmr_id           uuid           NOT NULL DEFAULT uuidv7(),
    cmr_month_emp_id uuid           NOT NULL,
    cmr_company_id   uuid           NOT NULL,
    cmr_branch_id    uuid           NOT NULL,
    cmr_acc_year     character(9)   NOT NULL,
    cmr_tenant_id    uuid           NULL,
    cmr_scheme_id    uuid           NULL,
    cmr_scheme_name  varchar(100)   NOT NULL,
    cmr_rule_kind    varchar(10)    NOT NULL,
    cmr_target_id    uuid           NULL,
    cmr_target_name  varchar(200)   NULL,
    cmr_target_type  varchar(10)    NULL,
    cmr_unit_name    varchar(50)    NULL,
    cmr_qty          numeric(18,4)  NOT NULL DEFAULT 0,
    cmr_amount       numeric(18,4)  NOT NULL DEFAULT 0,
    cmr_profit       numeric(18,4)  NOT NULL DEFAULT 0,
    cmr_slab_from    numeric(18,3)  NULL,
    cmr_slab_to      numeric(18,3)  NULL,
    cmr_comm_type    varchar(10)    NULL,
    cmr_rate         numeric(18,4)  NOT NULL DEFAULT 0,
    cmr_commission   numeric(18,2)  NOT NULL DEFAULT 0,
    cmr_is_active    boolean        NOT NULL DEFAULT true,
    cmr_is_deleted   boolean        NOT NULL DEFAULT false,
    cmr_sync_date    timestamptz(6) NULL,
    cmr_created_on   timestamptz(6) NOT NULL DEFAULT now(),
    cmr_created_by   varchar(50)    NOT NULL,
    cmr_modified_on  timestamptz(6) NULL,
    cmr_modified_by  varchar(50)    NULL,
    CONSTRAINT pk_salesman_comm_month_rule PRIMARY KEY (cmr_id, cmr_acc_year),
    CONSTRAINT fk_cmr_month_emp FOREIGN KEY (cmr_month_emp_id, cmr_acc_year) REFERENCES sales.salesman_comm_month_emp (cme_id, cme_acc_year) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_cmr_rule_kind CHECK (cmr_rule_kind IN ('ITEM', 'BRAND', 'SECTION', 'GROUP', 'ALL', 'MANUAL', 'CARD')),
    CONSTRAINT ck_cmr_card CHECK ((cmr_rule_kind = 'CARD') = (cmr_scheme_id IS NULL)),
    CONSTRAINT ck_cmr_target_type CHECK (cmr_target_type IS NULL OR cmr_target_type IN ('QTY', 'AMOUNT', 'PROFIT')),
    CONSTRAINT ck_cmr_comm_type CHECK (cmr_comm_type IS NULL OR cmr_comm_type IN ('PERCENT', 'AMOUNT'))
) PARTITION BY LIST (cmr_acc_year);

CREATE TABLE IF NOT EXISTS sales.salesman_comm_month_doc (
    cmd_id             uuid           NOT NULL DEFAULT uuidv7(),
    cmd_month_rule_id  uuid           NOT NULL,
    cmd_company_id     uuid           NOT NULL,
    cmd_branch_id      uuid           NOT NULL,
    cmd_acc_year       character(9)   NOT NULL,
    cmd_tenant_id      uuid           NULL,
    cmd_emp_id         uuid           NOT NULL,
    cmd_doc_type       varchar(10)    NOT NULL,
    cmd_doc_id         uuid           NOT NULL,
    cmd_doc_acc_year   character(9)   NOT NULL,
    cmd_doc_refno      varchar(100)   NULL,
    cmd_doc_date       date           NOT NULL,
    cmd_doc_branch_id  uuid           NOT NULL,
    cmd_revision       integer        NOT NULL,
    cmd_kind           varchar(10)    NOT NULL,
    cmd_salesmen_count integer        NOT NULL DEFAULT 1,
    cmd_value          numeric(18,2)  NOT NULL DEFAULT 0,
    cmd_qty            numeric(18,4)  NOT NULL DEFAULT 0,
    cmd_amount         numeric(18,4)  NOT NULL DEFAULT 0,
    cmd_profit         numeric(18,4)  NOT NULL DEFAULT 0,
    cmd_commission     numeric(18,2)  NOT NULL DEFAULT 0,
    cmd_is_active      boolean        NOT NULL DEFAULT true,
    cmd_is_deleted     boolean        NOT NULL DEFAULT false,
    cmd_sync_date      timestamptz(6) NULL,
    cmd_created_on     timestamptz(6) NOT NULL DEFAULT now(),
    cmd_created_by     varchar(50)    NOT NULL,
    cmd_modified_on    timestamptz(6) NULL,
    cmd_modified_by    varchar(50)    NULL,
    CONSTRAINT pk_salesman_comm_month_doc PRIMARY KEY (cmd_id, cmd_acc_year),
    CONSTRAINT fk_cmd_month_rule FOREIGN KEY (cmd_month_rule_id, cmd_acc_year) REFERENCES sales.salesman_comm_month_rule (cmr_id, cmr_acc_year) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_cmd_doc_type CHECK (cmd_doc_type IN ('BILL', 'RETURN')),
    CONSTRAINT ck_cmd_kind CHECK (cmd_kind IN ('SALE', 'RETURN', 'LATE', 'CHANGE', 'CANCEL')),
    CONSTRAINT ck_cmd_salesmen_count CHECK (cmd_salesmen_count >= 1)
) PARTITION BY LIST (cmd_acc_year);

CREATE INDEX IF NOT EXISTS ix_ccm_company_month ON sales.salesman_comm_month (ccm_company_id, ccm_month);
CREATE INDEX IF NOT EXISTS ix_ccm_branch        ON sales.salesman_comm_month (ccm_branch_id);
CREATE INDEX IF NOT EXISTS ix_cme_month         ON sales.salesman_comm_month_emp (cme_month_id, cme_acc_year);
CREATE INDEX IF NOT EXISTS ix_cme_emp           ON sales.salesman_comm_month_emp (cme_emp_id);
CREATE INDEX IF NOT EXISTS ix_cmr_month_emp     ON sales.salesman_comm_month_rule (cmr_month_emp_id, cmr_acc_year);
CREATE INDEX IF NOT EXISTS ix_cmr_scheme        ON sales.salesman_comm_month_rule (cmr_scheme_id) WHERE cmr_scheme_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_cmd_month_rule    ON sales.salesman_comm_month_doc (cmd_month_rule_id, cmd_acc_year);
CREATE INDEX IF NOT EXISTS ix_cmd_doc           ON sales.salesman_comm_month_doc (cmd_doc_id, cmd_doc_acc_year);

-- 2
DO $sync$
DECLARE r record;
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'Salesman Commission step 3: sync functions absent, sync triggers skipped';
        RETURN;
    END IF;
    FOR r IN SELECT * FROM (VALUES ('salesman_comm_month', 'ccm_'), ('salesman_comm_month_emp', 'cme_'),
                                   ('salesman_comm_month_rule', 'cmr_'), ('salesman_comm_month_doc', 'cmd_')) v(tbl, p) LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON sales.%I FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty(%L)',
                       r.tbl, r.p || 'sync_date');
        EXECUTE format('CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON sales.%I FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete(%L, %L, %L, %L)',
                       r.tbl, 'sales', r.tbl, r.p || 'id', r.p || 'acc_year');
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON sales.%I (%I, %I) WHERE %I IS NULL',
                       'ix_sync_pending_' || r.tbl, r.tbl, r.p || 'id', r.p || 'acc_year', r.p || 'sync_date');
    END LOOP;
END $sync$;

-- 3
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

    -- ── Added by 20261227120000 — salesman commission, the approved month ────
    --  The month, its salesmen, their rules, the bills (fk_cme_month, fk_cmr_month_emp, fk_cmd_month_rule).
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.salesman_comm_month FOR VALUES IN (%L)',
        'salesman_comm_month_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.salesman_comm_month_emp FOR VALUES IN (%L)',
        'salesman_comm_month_emp_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.salesman_comm_month_rule FOR VALUES IN (%L)',
        'salesman_comm_month_rule_' || v_suffix, v_year);
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.salesman_comm_month_doc FOR VALUES IN (%L)',
        'salesman_comm_month_doc_' || v_suffix, v_year);

    -- The stock engine's four, added by 20260907090000. This is the part the
    -- catalogue-driven helper does not reach.
    PERFORM stock.fn_create_stock_partitions(v_year::character(9));
END;
$function$;

DO $$
DECLARE v_year text; v_tbl text;
BEGIN
    FOR v_year IN
        SELECT DISTINCT substring(pg_get_expr(c.relpartbound, c.oid) FROM '''([0-9]{4}-[0-9]{4})''')
          FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
         WHERE i.inhparent = 'public.txn_status_log'::regclass
         ORDER BY 1
    LOOP
        CONTINUE WHEN v_year IS NULL;
        FOREACH v_tbl IN ARRAY ARRAY['salesman_comm_month', 'salesman_comm_month_emp', 'salesman_comm_month_rule', 'salesman_comm_month_doc'] LOOP
            EXECUTE format('CREATE TABLE IF NOT EXISTS sales.%I PARTITION OF sales.%I FOR VALUES IN (%L)', v_tbl || '_' || replace(v_year, '-', '_'), v_tbl, v_year);
        END LOOP;
    END LOOP;
END $$;

-- 4 (a new database has no menu 330 yet: Menu_Master.sql brings both)
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_visiblity, menu_position, menu_is_active, menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 333, 330, 'Salesman Commission', true, 20.00, true, false, '{VIEW,PRINT,EXPORT,POST,OVERRIDE}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 330)
ON CONFLICT (menu_id) DO NOTHING;

-- 5
INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES (114, 'SALESMAN COMMISSION - SALESMEN', false, 'Desktop', true, false, 'system'),
       (115, 'SALESMAN COMMISSION - HOW IT IS WORKED OUT', false, 'Desktop', true, false, 'system'),
       (116, 'SALESMAN COMMISSION - BILLS OF ONE SALESMAN', false, 'Desktop', true, false, 'system'),
       (117, 'SALESMAN COMMISSION - LEFT OUT', false, 'Desktop', true, false, 'system'),
       (118, 'SALESMAN COMMISSION - SHOPS', false, 'Desktop', true, false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width, ui_tbl_clm_column_visibility,
        ui_tbl_clm_column_focus, ui_tbl_clm_column_position, ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, v.tbl, v.no, v.name, v.width, v.visible, false, v.no::integer, false, true, false, 'system'
  FROM (VALUES
         (3162::bigint, 114::bigint, 0::bigint, '#'::text, 2.70::numeric, true)
        ,(3163, 114, 1, 'Salesman', 14.20, true)
        ,(3164, 114, 2, 'Branch', 8.78, true)
        ,(3165, 114, 3, 'Bills', 4.73, true)
        ,(3166, 114, 4, 'Sales, no GST', 9.46, true)
        ,(3167, 114, 5, 'Returns', 8.78, true)
        ,(3168, 114, 6, 'Earlier months', 8.78, true)
        ,(3169, 114, 7, 'Net', 9.46, true)
        ,(3170, 114, 8, 'Commission', 8.78, true)
        ,(3171, 114, 9, 'Brought fwd', 8.11, true)
        ,(3172, 114, 10, 'To pay', 8.11, true)
        ,(3173, 114, 11, 'Next month', 8.11, true)
        ,(3174, 114, 12, 'EmpId', 0.00, false)
        ,(3175, 115, 0, 'Scheme', 16.89, true)
        ,(3176, 115, 1, 'Rule', 20.27, true)
        ,(3177, 115, 2, 'Net sales', 10.14, true)
        ,(3178, 115, 3, 'Counted', 11.49, true)
        ,(3179, 115, 4, 'Slab reached', 20.93, true)
        ,(3180, 115, 5, 'Rate', 10.14, true)
        ,(3181, 115, 6, 'Commission', 10.14, true)
        ,(3182, 116, 0, '#', 2.70, true)
        ,(3183, 116, 1, 'Date', 6.42, true)
        ,(3184, 116, 2, 'Bill No', 6.42, true)
        ,(3185, 116, 3, 'Branch', 6.08, true)
        ,(3186, 116, 4, 'Customer', 11.15, true)
        ,(3187, 116, 5, 'What', 13.18, true)
        ,(3188, 116, 6, 'Scheme', 10.14, true)
        ,(3189, 116, 7, 'Value, no GST', 8.78, true)
        ,(3190, 116, 8, 'Salesmen', 6.08, true)
        ,(3191, 116, 9, 'Share', 8.78, true)
        ,(3192, 116, 10, 'Qty share', 8.78, true)
        ,(3193, 116, 11, 'Cost', 8.11, false)
        ,(3194, 116, 12, 'Profit', 8.11, false)
        ,(3195, 116, 13, 'Commission', 11.49, true)
        ,(3196, 116, 14, 'DocType', 0.00, false)
        ,(3197, 116, 15, 'DocId', 0.00, false)
        ,(3198, 116, 16, 'AccYear', 0.00, false)
        ,(3199, 117, 0, '#', 2.70, true)
        ,(3200, 117, 1, 'Date', 6.42, true)
        ,(3201, 117, 2, 'Bill No', 8.78, true)
        ,(3202, 117, 3, 'Branch', 8.78, true)
        ,(3203, 117, 4, 'Customer', 14.86, true)
        ,(3204, 117, 5, 'Item', 20.28, true)
        ,(3205, 117, 6, 'Salesman', 12.50, true)
        ,(3206, 117, 7, 'Why', 15.54, true)
        ,(3207, 117, 8, 'Value, no GST', 10.14, true)
        ,(3208, 117, 9, 'DocType', 0.00, false)
        ,(3209, 117, 10, 'DocId', 0.00, false)
        ,(3210, 117, 11, 'AccYear', 0.00, false)
        ,(3211, 118, 0, 'Shop', 28.80, true)
        ,(3212, 118, 1, 'Last bill date', 19.59, true)
        ,(3213, 118, 2, 'Last received here', 27.65, true)
        ,(3214, 118, 3, 'Bills in month', 23.96, true)
        ,(3215, 118, 4, 'BranchId', 0.00, false)
       ) v(id, tbl, no, name, width, visible)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e WHERE e.ui_tbl_clm_table_id = v.tbl)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

-- 6
INSERT INTO public.print_purpose
       (ppo_id, ppo_company_id, ppo_code, ppo_name, ppo_src_module, ppo_doc_type, ppo_copy_count,
        ppo_copy_labels, ppo_allow_reprint, ppo_sort_order, ppo_notes, ppo_is_active, ppo_is_deleted)
SELECT v.id, NULL, v.code, v.name, v.module, v.code, 1, 'NA', true, v.sort, v.notes, true, false
  FROM (VALUES
        ('01a2129c-3330-7000-8000-000000000001'::uuid, 'SALESMAN_COMM_SCHEME'::text, 'Salesman Commission Scheme'::text, 'SALES'::text, 161::smallint,
         'One salesman commission scheme (menu 332): name, dates, salesmen, and its rows or groups.'::text),
        ('01a2129c-3330-7000-8000-000000000002', 'SALESMAN_COMMISSION', 'Salesman Commission', 'REPORT', 140,
         'The monthly salesman commission statement (menu 333): each salesman''s sales, returns, commission and amount to pay, and how it was worked out.')
       ) v(id, code, name, module, sort, notes)
 WHERE NOT EXISTS (SELECT 1 FROM public.print_purpose p
                    WHERE p.ppo_id = v.id OR (p.ppo_company_id IS NULL AND NOT p.ppo_is_deleted AND lower(p.ppo_code) = lower(v.code)));

-- 7
INSERT INTO public.db_table_master
       (dtm_id, dtm_schema, dtm_table, dtm_parent_id, dtm_name, dtm_kind, dtm_module, dtm_col_prefix, dtm_sync_col, dtm_menu_id, dtm_write_mode, dtm_description)
SELECT v.id, 'sales', v.tbl, v.parent, v.name, 'TRANSACTION', 'SALES', v.p, v.p || 'sync_date',
       (SELECT menu_id FROM fixed.menu_master WHERE menu_id = 333), 'APPEND_ONLY', v.descr
  FROM (VALUES
         (644, 'salesman_comm_month', NULL::integer, 'Salesman Commission Month', 'ccm_', 'An approved month of salesman commission: who approved it and when, the state of the shops that day, the totals. Written once at head office.')
        ,(645, 'salesman_comm_month_emp', 644, 'Salesman Commission Month Salesman', 'cme_', 'One salesman of the month: sales, returns, commission, brought forward, to pay, carried on.')
        ,(646, 'salesman_comm_month_rule', 645, 'Salesman Commission Month Rule', 'cmr_', 'How it was worked out: one rule of one salesman, the slab reached, the rate.')
        ,(647, 'salesman_comm_month_doc', 646, 'Salesman Commission Month Bill', 'cmd_', 'One bill or return under one rule, with the revision that was counted.')
       ) v(id, tbl, parent, name, p, descr)
ON CONFLICT (dtm_id) DO NOTHING;

-- The sequences go past the pinned ids, never back.
SELECT setval('fixed.menu_master_menu_id_seq', GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master), (SELECT last_value FROM fixed.menu_master_menu_id_seq)), true);
SELECT setval('fixed.ui_tables_ui_tbl_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_id), 1) FROM fixed.ui_tables), (SELECT last_value FROM fixed.ui_tables_ui_tbl_id_seq)), true);
SELECT setval('fixed.ui_table_columns_ui_tbl_clm_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns), (SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq)), true);

-- 8
DO $fk$
DECLARE r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('salesman_comm_month',      'fk_ccm_company', 'ccm_company_id', 'public.companys (comp_id)'),
        ('salesman_comm_month',      'fk_ccm_branch',  'ccm_branch_id',  'public.branch_master (br_id)'),
        ('salesman_comm_month_emp',  'fk_cme_emp',     'cme_emp_id',     'public.employee_master (emp_id)'),
        ('salesman_comm_month_rule', 'fk_cmr_scheme',  'cmr_scheme_id',  'sales.salesman_comm_scheme (csc_id)')
      ) v(tbl, con, col, target) LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = r.con AND conrelid = format('sales.%I', r.tbl)::regclass) THEN
            EXECUTE format('ALTER TABLE sales.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s ON UPDATE CASCADE ON DELETE RESTRICT', r.tbl, r.con, r.col, r.target);
        END IF;
    END LOOP;
END $fk$;
