-- ═══════════════════════════════════════════════════════════════════════════
--  Ask NexERP (menu 315): a read-only database role for the AI's queries
--                                                                 2026-12-14
--  Folder: prisma/migrations/20261214100000_ai_reader_role/ (share copy:
--  Shared/Prathap/admin/sql/20261214100000_ai_reader_role.sql).
--  Sorts after 20261213400000_ai_report (applied on dev, not edited).
--
--  Why (security review + owner decision, 13-12): the Ask NexERP query pool
--  used the main connection string, which on dev and at the sites is the
--  superuser postgres. One miss in the SQL guard would then read pg_authid,
--  every company's rows, and server files through pg_read_file. The AI's
--  queries now log in as nexerp_ai_reader, which can read only the tables the
--  8 catalogue views read (src/modules/ai-report/catalogue/*.ts, ai-cat-1).
--
--  LOGIN and the password are NOT set here: the role is created NOLOGIN.
--  Dev: the owner runs ALTER ROLE nexerp_ai_reader LOGIN PASSWORD '...' by
--  hand; sites: the installer. Until then Ask NexERP stays "not set up".
--
--   0 · Needs a superuser (CREATE ROLE, the role's NOSUPERUSER / NOREPLICATION
--       / NOBYPASSRLS and temp_file_limit are superuser-only on PG 16+). Any
--       other migration user: a NOTICE and the whole block is skipped. All the
--       work runs in ONE sub-block: an error inside it (insufficient_privilege
--       = NOTICE, anything else = WARNING) rolls the sub-block back, so nothing
--       is left half-made, and the upgrade goes on. To set it up later, a
--       superuser runs this file again (psql -1 -v ON_ERROR_STOP=1 -f ...).
--   1 · Role nexerp_ai_reader, created only when absent: NOLOGIN NOSUPERUSER
--       NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS
--       CONNECTION LIMIT 5. Every run re-asserts those attributes (never LOGIN
--       or the password) and the role defaults:
--         default_transaction_read_only on
--         temp_file_limit 256MB        (superuser-only: the role cannot raise it)
--         work_mem 32MB
--         statement_timeout 60s        (the runner's SET LOCAL is lower)
--         idle_in_transaction_session_timeout 60s (a hung AI connection cannot
--                                      hold locks against a migration)
--         search_path pg_catalog       (unqualified names = built-ins only; the
--                                      views name every table with its schema)
--       Roles are cluster-wide: the limit of 5 and the defaults are shared by
--       every database on the server; the grants below are per database.
--   2 · Clean slate for the role in THIS database: memberships in other roles
--       (e.g. a hand-given pg_read_all_data), and any privilege it holds on a
--       table / sequence / view (table or column level), a schema or this
--       database, are revoked. A brand-new role holds none: nothing happens
--       (the database ACL is touched only if it names the role).
--   3 · Grants: CONNECT comes from PUBLIC (PostgreSQL's default) and is
--       granted to the role only where PUBLIC has lost it, so the database ACL
--       stays as it is; USAGE on accounts, inventory,
--       public, purchase, sales, stock (not fixed, audit, vknex_sync); SELECT
--       on 26 whole tables; column SELECT on 8 tables that hold credentials or
--       personal data (owner decision 13-12), on exactly the columns the 8
--       views read and nothing else:
--         user_master        2 columns: the password and PIN hashes stay out
--         employee_master    2 columns: salary, Aadhaar, PAN, bank stay out
--         customers         13 columns: Aadhaar, PAN stay out
--         acc_ledger_master  7 columns: Aadhaar, PAN stay out
--         sale_bill         35 columns: the customer's PAN stays out
--         suppliers         10 columns: PAN stays out
--         acc_tender_detail 16 columns: beneficiary account / IFSC, bank stay out
--         branch_master      2 columns: PAN, bank stay out
--       (count(*) on such a table works: it needs SELECT on any one column.)
--       Partitioned tables: SELECT on the PARENT only (whole or column). A
--       query through the parent needs nothing on the partitions (new ones
--       from ensure_acc_year_partitions included); a partition named directly
--       is refused. No EXECUTE: the views call only pg_catalog built-ins
--       (btrim lower replace round sum count min max bool_or string_agg
--       unnest extract timezone).
--   4 · Nothing PUBLIC holds is changed (owner decision 13-12): TEMPORARY on
--       the database stays with PUBLIC (PG 18 default), so the role could make
--       a temp table in a read-write transaction; the role's default and the
--       runner's BEGIN READ ONLY refuse it. CREATE on a schema: PG 15+ never
--       gives it to PUBLIC, but a database pg_upgrade'd from PG 14 or older
--       keeps the old "PUBLIC may CREATE in public". That is only REPORTED
--       (NOTICE) for the 6 schemas the role uses, never revoked here.
--
--  Tables and the views that read them (catalogue ai-cat-1, rendered from the
--  view code on 2026-12-14 and parsed with libpg-query; stock_now through
--  Stock Summary's balanceNowSql, pending_bill through Party Outstanding's
--  billsWith). The column lists come from PostgreSQL itself: each view built
--  as a temp view in a rolled-back transaction, its column dependencies read
--  from pg_depend (the same columns the privilege check asks for):
--    accounts.acc_bill_adjustment ......... pending_bill
--    accounts.acc_bill_balance ............ pending_bill
--    accounts.acc_group_master ............ pending_bill
--    accounts.acc_ledger_master (7 cols) .. pending_bill receipt_payment money_by_mode party
--    accounts.acc_tender_detail (16 cols) . receipt_payment money_by_mode
--    accounts.acc_tender_types ............ receipt_payment money_by_mode
--    accounts.acc_voucher_header .......... receipt_payment money_by_mode
--    accounts.acc_voucher_types ........... sales_bill receipt_payment money_by_mode
--    inventory.godown_locations ........... sales_line stock_now
--    inventory.item_brand_master .......... sales_line purchase_line stock_now
--    inventory.item_group_master .......... sales_line purchase_line stock_now
--    inventory.item_master ................ sales_line purchase_line stock_now
--    inventory.item_reorders .............. stock_now
--    inventory.item_unit_conversion ....... sales_line purchase_line stock_now
--    inventory.item_unit_master ........... sales_line purchase_line stock_now
--    public.branch_master (2 cols) ........ all but party
--    public.employee_master (2 cols) ...... sales_bill
--    public.fiscal_years .................. pending_bill
--    public.user_master (2 cols) .......... sales_bill receipt_payment money_by_mode
--    purchase.pur_invoice ................. purchase_line
--    purchase.pur_invoice_item ............ purchase_line
--    purchase.pur_return .................. purchase_line
--    purchase.pur_return_item ............. purchase_line
--    purchase.supplier_groups ............. party
--    purchase.suppliers (10 cols) ......... purchase_line pending_bill party
--    sales.area_master .................... sales_bill pending_bill party
--    sales.cust_groups .................... party
--    sales.customers (13 cols) ............ sales_bill pending_bill party
--    sales.sale_bill (35 cols) ............ sales_bill sales_line money_by_mode
--    sales.sale_bill_item ................. sales_line
--    sales.sale_return .................... sales_bill sales_line money_by_mode
--    sales.sale_return_item ............... sales_line
--    stock.stock_balance .................. stock_now
--    stock.stock_lot ...................... stock_now
--  (12 of them are partitioned parents: acc_bill_adjustment, acc_bill_balance,
--  acc_tender_detail, acc_voucher_header, pur_invoice, pur_invoice_item,
--  pur_return, pur_return_item, sale_bill, sale_bill_item, sale_return,
--  sale_return_item: 4 partitions each on dev.)
--
--  RULE FOR LATER: when a catalogue view starts reading another table, the
--  SAME commit adds a migration granting SELECT on it to nexerp_ai_reader.
--  When a view starts reading another COLUMN of one of the 8 column-limited
--  tables (user_master, employee_master, customers, acc_ledger_master,
--  sale_bill, suppliers, acc_tender_detail, branch_master), the SAME commit
--  adds a migration granting SELECT on that column. Otherwise that view
--  answers "permission denied" (AIR_QUERY_FAILED) for every question. Never
--  grant an Aadhaar, PAN, bank account / IFSC, password or PIN column.
--
--  Not here: no table, column, function, trigger or seed row, so no Prisma
--  model change, no Db_Table_Master.sql row, no seed file edit and nothing
--  for ensure_acc_year_partitions. Bug_Checks.sql: no change (rule 12-03).
--  A dump of a database that ran this file names nexerp_ai_reader in its
--  GRANTs: restoring it on a server without the role reports those GRANTs
--  as errors (harmless; or run this file there first).
--  LOCKING: catalogue updates only (GRANT / REVOKE / roles); lock_timeout 10s
--  anyway.
--  Re-runnable: a second run in the same database ends with the same grants.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';

DO $mig$
DECLARE
    c_role    constant name := 'nexerp_ai_reader';
    c_db      constant name := current_database();
    v_oid     oid;
    v_cols    text;
    v_gone    text[];
    v_missing text[] := '{}';
    v_done    text[] := '{}';
    r         record;
BEGIN
    -- 0 · superuser only; anyone else skips with a NOTICE
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = current_user AND rolsuper) THEN
        RAISE NOTICE 'Ask NexERP reader role: skipped, the migration user % is not a superuser. Ask NexERP stays "not set up" here until a superuser runs this file again (it is re-runnable).', current_user;
        RETURN;
    END IF;

    BEGIN
        -- 1 · the role and its defaults
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = c_role) THEN
            CREATE ROLE nexerp_ai_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE
                NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;
            v_done := v_done || 'role created NOLOGIN'::text;
        ELSE
            v_done := v_done || 'role already there, LOGIN and password left as they are'::text;
        END IF;
        ALTER ROLE nexerp_ai_reader NOSUPERUSER NOCREATEDB NOCREATEROLE
            NOINHERIT NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 5;
        ALTER ROLE nexerp_ai_reader SET default_transaction_read_only = on;
        ALTER ROLE nexerp_ai_reader SET temp_file_limit = '256MB';
        ALTER ROLE nexerp_ai_reader SET work_mem = '32MB';
        ALTER ROLE nexerp_ai_reader SET statement_timeout = '60s';
        ALTER ROLE nexerp_ai_reader SET idle_in_transaction_session_timeout = '60s';
        ALTER ROLE nexerp_ai_reader SET search_path = pg_catalog;
        SELECT oid INTO v_oid FROM pg_roles WHERE rolname = c_role;

        -- 2 · clean slate in this database
        FOR r IN
            SELECT m.roleid::regrole::text AS grp, m.grantor::regrole::text AS grantor
              FROM pg_auth_members m
             WHERE m.member = v_oid
        LOOP
            EXECUTE format('REVOKE %s FROM %I GRANTED BY %s', r.grp, c_role, r.grantor);
            v_done := v_done || format('membership in %s revoked', r.grp);
        END LOOP;

        FOR r IN
            SELECT n.nspname, c.relname, c.relkind
              FROM pg_class c
              JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE EXISTS (SELECT 1 FROM aclexplode(c.relacl) a WHERE a.grantee = v_oid)
                OR EXISTS (SELECT 1
                             FROM pg_attribute t
                            CROSS JOIN LATERAL aclexplode(t.attacl) a
                            WHERE t.attrelid = c.oid AND a.grantee = v_oid)
        LOOP
            EXECUTE format('REVOKE ALL ON %s %I.%I FROM %I',
                           CASE r.relkind WHEN 'S' THEN 'SEQUENCE' ELSE 'TABLE' END,
                           r.nspname, r.relname, c_role);
        END LOOP;

        FOR r IN
            SELECT n.nspname
              FROM pg_namespace n
             WHERE EXISTS (SELECT 1 FROM aclexplode(n.nspacl) a WHERE a.grantee = v_oid)
        LOOP
            EXECUTE format('REVOKE ALL ON SCHEMA %I FROM %I', r.nspname, c_role);
        END LOOP;

        IF EXISTS (SELECT 1
                     FROM pg_database d
                    CROSS JOIN LATERAL aclexplode(d.datacl) a
                    WHERE d.datname = c_db AND a.grantee = v_oid) THEN
            EXECUTE format('REVOKE ALL ON DATABASE %I FROM %I', c_db, c_role);
        END IF;

        -- 3 · grants (CONNECT comes from PUBLIC; granted only where PUBLIC lost it)
        IF NOT has_database_privilege(c_role, c_db, 'CONNECT') THEN
            EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', c_db, c_role);
            v_done := v_done || 'CONNECT granted (PUBLIC cannot connect here)'::text;
        END IF;

        FOR r IN
            SELECT s.nsp
              FROM unnest(ARRAY['accounts', 'inventory', 'public', 'purchase', 'sales', 'stock']) AS s(nsp)
        LOOP
            IF to_regnamespace(r.nsp) IS NULL THEN
                v_missing := v_missing || format('schema %I', r.nsp);
            ELSE
                EXECUTE format('GRANT USAGE ON SCHEMA %I TO %I', r.nsp, c_role);
            END IF;
        END LOOP;

        FOR r IN
            SELECT t.sch, t.tbl
              FROM (VALUES
                ('accounts',  'acc_bill_adjustment'),
                ('accounts',  'acc_bill_balance'),
                ('accounts',  'acc_group_master'),
                ('accounts',  'acc_tender_types'),
                ('accounts',  'acc_voucher_header'),
                ('accounts',  'acc_voucher_types'),
                ('inventory', 'godown_locations'),
                ('inventory', 'item_brand_master'),
                ('inventory', 'item_group_master'),
                ('inventory', 'item_master'),
                ('inventory', 'item_reorders'),
                ('inventory', 'item_unit_conversion'),
                ('inventory', 'item_unit_master'),
                ('public',    'fiscal_years'),
                ('purchase',  'pur_invoice'),
                ('purchase',  'pur_invoice_item'),
                ('purchase',  'pur_return'),
                ('purchase',  'pur_return_item'),
                ('purchase',  'supplier_groups'),
                ('sales',     'area_master'),
                ('sales',     'cust_groups'),
                ('sales',     'sale_bill_item'),
                ('sales',     'sale_return'),
                ('sales',     'sale_return_item'),
                ('stock',     'stock_balance'),
                ('stock',     'stock_lot')
              ) AS t(sch, tbl)
        LOOP
            IF to_regclass(format('%I.%I', r.sch, r.tbl)) IS NULL THEN
                v_missing := v_missing || format('%I.%I', r.sch, r.tbl);
            ELSE
                EXECUTE format('GRANT SELECT ON TABLE %I.%I TO %I', r.sch, r.tbl, c_role);
            END IF;
        END LOOP;

        FOR r IN
            SELECT t.sch, t.tbl, t.cols
              FROM (VALUES
                ('accounts', 'acc_ledger_master', ARRAY[
                        'led_id', 'led_group_id', 'led_name', 'led_phone1',
                        'led_is_active', 'led_is_deleted', 'led_company_id']),
                ('accounts', 'acc_tender_detail', ARRAY[
                        'td_company_id', 'td_branch_id', 'td_acc_year', 'td_src_doc_type',
                        'td_src_doc_id', 'td_doc_date', 'td_party_ledger_id', 'td_voucher_id',
                        'td_tender_type_id', 'td_dr_cr', 'td_amount', 'td_instrument_date',
                        'td_is_pdc', 'td_user_id', 'td_is_deleted', 'td_is_voided']),
                ('public', 'branch_master', ARRAY[
                        'br_name', 'br_id']),
                ('public', 'employee_master', ARRAY[
                        'emp_id', 'emp_name']),
                ('public', 'user_master', ARRAY[
                        'usr_id', 'usr_display_name']),
                ('purchase', 'suppliers', ARRAY[
                        'sup_city', 'sup_company_id', 'sup_credit_days', 'sup_group_id',
                        'sup_gst_type', 'sup_id', 'sup_is_deleted', 'sup_name',
                        'sup_phone', 'sup_state_name']),
                ('sales', 'customers', ARRAY[
                        'cus_id', 'cus_city', 'cus_state_name', 'cus_phone1',
                        'cus_phone2', 'cus_credit_amt_limit', 'cus_credit_days', 'cus_gst_type',
                        'cus_default_salesman', 'cus_area_id', 'cus_group_id', 'cus_is_deleted',
                        'cus_company_id']),
                ('sales', 'sale_bill', ARRAY[
                        'sb_id', 'sb_company_id', 'sb_branch_id', 'sb_acc_year',
                        'sb_bill_type', 'sb_bill_refno', 'sb_bill_date', 'sb_bill_datetime',
                        'sb_cust_id', 'sb_cust_name', 'sb_user_id', 'sb_salesman_id',
                        'sb_gross_amt', 'sb_item_disc', 'sb_spl_disc', 'sb_sch_disc',
                        'sb_bill_sch_disc', 'sb_addl_disc1', 'sb_addl_disc2', 'sb_cash_disc',
                        'sb_taxable_amt', 'sb_tax_amt', 'sb_freight_amt', 'sb_load_amt',
                        'sb_unload_amt', 'sb_other_amt1', 'sb_other_amt2', 'sb_round_off',
                        'sb_bill_amt', 'sb_paid_amt', 'sb_balance_amt', 'sb_status',
                        'sb_is_deleted', 'sb_bill_mode', 'sb_vchr_type_id'])
              ) AS t(sch, tbl, cols)
        LOOP
            IF to_regclass(format('%I.%I', r.sch, r.tbl)) IS NULL THEN
                v_missing := v_missing || format('%I.%I', r.sch, r.tbl);
                CONTINUE;
            END IF;
            SELECT string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum)
              INTO v_cols
              FROM pg_attribute a
             WHERE a.attrelid = to_regclass(format('%I.%I', r.sch, r.tbl))
               AND a.attnum > 0 AND NOT a.attisdropped
               AND a.attname::text = ANY (r.cols);
            SELECT array_agg(format('%I.%I.%I', r.sch, r.tbl, c.col))
              INTO v_gone
              FROM unnest(r.cols) AS c(col)
             WHERE NOT EXISTS (SELECT 1 FROM pg_attribute a
                                WHERE a.attrelid = to_regclass(format('%I.%I', r.sch, r.tbl))
                                  AND a.attnum > 0 AND NOT a.attisdropped
                                  AND a.attname::text = c.col);
            v_missing := v_missing || COALESCE(v_gone, '{}');
            IF v_cols IS NOT NULL THEN
                EXECUTE format('GRANT SELECT (%s) ON TABLE %I.%I TO %I', v_cols, r.sch, r.tbl, c_role);
            END IF;
        END LOOP;

        -- 4 · nothing PUBLIC holds is changed; a PUBLIC CREATE left over from
        --     PG 14 or older on a schema the role uses is only reported
        FOR r IN
            SELECT n.nspname
              FROM pg_namespace n
             WHERE n.nspname IN ('accounts', 'inventory', 'public', 'purchase', 'sales', 'stock')
               AND EXISTS (SELECT 1 FROM aclexplode(n.nspacl) a
                            WHERE a.grantee = 0 AND a.privilege_type = 'CREATE')
        LOOP
            RAISE NOTICE 'Ask NexERP reader role: PUBLIC may CREATE in schema % here (a database from PostgreSQL 14 or older), so nexerp_ai_reader may too outside a read-only transaction. Not changed by this migration.', r.nspname;
        END LOOP;

        IF cardinality(v_missing) > 0 THEN
            RAISE NOTICE 'Ask NexERP reader role: not found here, so not granted (the views reading them will fail): %',
                array_to_string(v_missing, ', ');
        END IF;
        RAISE NOTICE 'Ask NexERP reader role: ready in database % (%).', c_db, array_to_string(v_done, '; ');
    EXCEPTION
        WHEN insufficient_privilege THEN
            RAISE NOTICE 'Ask NexERP reader role: skipped, % (SQLSTATE %). Nothing was changed; Ask NexERP stays "not set up" until a superuser runs this file again.', SQLERRM, SQLSTATE;
        WHEN OTHERS THEN
            RAISE WARNING 'Ask NexERP reader role: skipped, % (SQLSTATE %). Nothing was changed; Ask NexERP stays "not set up" until this file runs again without the error.', SQLERRM, SQLSTATE;
    END;
END
$mig$;
