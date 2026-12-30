-- Salesman Commission step 4, part 4a: the amount owed goes to accounts and is paid there (plan-commission-payment-2026-12-29.md,
-- section 4). No new table. Section 4b (TDS setting, TDS Rates) is NOT here.
--   1  voucher type SCom: one entry for each salesman and month. Not in the Voucher Register (P5), so Journal cannot cancel it.
--   2  two ledger roles, for the Ledger Mapping screen. Nobody maps them for the accountant: they start empty (P1, P9).
--   3  accounts.fn_seed_ledger_map(): the live definition, character for character, with one condition added in 2.3 and twice in 2.7, so
--      that these two roles may stay empty. Without it the seed Acc_Ledger_Map.sql stops at every start of the server.
--   4  menu 333: CREATE (post to accounts) and CANCEL (cancel the entry) can be ticked. Nobody gets a right.
--   5  employee_master: commission ledger and TDS choice. LAST, because it is the only step that stops readers of the table.
-- Error texts, bug checks (T8, M13) and audit names come with the seeds. On a new shop the menu comes after this, by Menu_Master.sql.
SET LOCAL lock_timeout = '2s';

-- 1
INSERT INTO accounts.acc_voucher_types
    (vchr_type_code, vchr_type_name, vchr_type_short, vchr_category, vchr_nature, vchr_numbering_mode,
     vchr_no_prefix, vchr_no_suffix, vchr_no_width, vchr_reset_freq, vchr_affects_accounts, vchr_affects_inventory,
     vchr_print_title, vchr_sort_order, vchr_tally_voucher_type_name, vchr_tally_base_voucher_type,
     vchr_party_mode, vchr_party_side, vchr_billwise_mode, vchr_raise_bill_type, vchr_in_register, vchr_menu_id, vchr_created_by)
SELECT 'SCom', 'Salesman Commission', 'SCom', 'ACCOUNTING', 'JOURNAL', 'AUTO',
       'com', '', 5, 'YEARLY', true, false,
       'SALESMAN COMMISSION', 348, 'Journal', 'Journal',
       'ONE', 'CR', 'RAISE', 'JOURNAL', false, NULL, 'system'
 WHERE NOT EXISTS (SELECT 1 FROM accounts.acc_voucher_types t WHERE t.vchr_type_code = 'SCom');

-- 2
INSERT INTO accounts.acc_ledger_role
       (alr_role, alr_label, alr_group, alr_want_type, alr_want_nature, alr_by_supply, alr_by_rate, alr_sort_order, alr_remarks)
VALUES ('SALESMAN_COMMISSION', 'Salesman commission', 'SHARED', 'EXPENSE', 'Expenses', false, false, 710,
        'The expense when an approved month of salesman commission is posted: DR here. Starts empty; posting refuses until it is chosen.'),
       ('SALESMAN_COMM_PAYABLE', 'Commission owed, if not on the card', 'SHARED', NULL, 'Liabilities', false, false, 711,
        'One common ledger for what salesmen are owed: CR here when the employee card has no commission ledger. Stays empty when each has his own.')
ON CONFLICT (alr_role) DO NOTHING;

-- 3
CREATE OR REPLACE FUNCTION accounts.fn_seed_ledger_map(p_skip_if_no_chart boolean DEFAULT false, p_created_by character varying DEFAULT 'system'::character varying)
 RETURNS text
 LANGUAGE plpgsql
AS $function$
DECLARE
    v_bad          text;
    v_new_ledgers  int := 0;
    v_new_maps     int := 0;
    v_roles        int;
BEGIN
    -- ── 2.1 · PREFLIGHT ──────────────────────────────────────────────────
    --  Everything below resolves by name. A missing prerequisite would
    --  otherwise show up as a role that quietly stayed unmapped, which is the
    --  failure this whole file is fixing.
    SELECT count(*) INTO v_roles FROM accounts.acc_ledger_role;
    IF v_roles = 0 THEN
        RAISE EXCEPTION
            'accounts.acc_ledger_role is empty — migration 20260911070000 has not run.';
    END IF;

    --  Each group the catalogue names must resolve to EXACTLY ONE global,
    --  undeleted row. There is no unique index on acc_group_name, so two
    --  global groups of the same name would silently double every ledger
    --  §2.2 creates under it.
    SELECT string_agg(format('%s (%s)', t.group_name,
                             CASE WHEN t.n = 0 THEN 'not found'
                                  ELSE t.n || ' matches' END),
                      ', ' ORDER BY t.group_name)
      INTO v_bad
      FROM (SELECT DISTINCT c.group_name,
                   (SELECT count(*)
                      FROM accounts.acc_group_master g
                     WHERE g.acc_group_name = c.group_name
                       AND g.acc_group_company_id IS NULL
                       AND NOT g.acc_group_is_deleted) AS n
              FROM accounts.fn_ledger_map_catalogue() c) t
     WHERE t.n <> 1;

    IF v_bad IS NOT NULL THEN
        IF p_skip_if_no_chart THEN
            RAISE NOTICE
                'accounts.fn_seed_ledger_map: chart of accounts not ready (%) — deferred to prisma/seed/Acc_Ledger_Map.sql.',
                v_bad;
            RETURN format('skipped: %s', v_bad);
        END IF;
        RAISE EXCEPTION
            'Each account group the catalogue names needs exactly one global row: %. Run prisma/seed/Account_Groups.sql first.',
            v_bad;
    END IF;

    -- ── 2.2 · The ledgers that do not exist yet ──────────────────────────
    --  Created GLOBAL (led_company_id NULL) to match the shared-chart model
    --  every other posting ledger follows, and the model §2.4's join assumes.
    INSERT INTO accounts.acc_ledger_master
           (led_group_id, led_name, led_company_id, led_ledger_type,
            led_gst_duty_head, led_is_active, led_is_deleted,
            led_remarks, led_created_by, led_modified_by)
    SELECT g.acc_group_id, c.ledger_name, NULL, c.ledger_type,
           c.duty_head, true, false,
           format('Posting ledger for the %s role.', c.role_code),
           p_created_by, p_created_by
      FROM accounts.fn_ledger_map_catalogue() c
      JOIN accounts.acc_group_master g
        ON g.acc_group_name = c.group_name
       AND g.acc_group_company_id IS NULL
       AND NOT g.acc_group_is_deleted
     WHERE NOT EXISTS (
            SELECT 1 FROM accounts.acc_ledger_master l
             WHERE l.led_name = c.ledger_name
               AND l.led_company_id IS NULL
               AND NOT l.led_is_deleted);
    GET DIAGNOSTICS v_new_ledgers = ROW_COUNT;

    -- ── 2.3 · Every active role must be in the catalogue ─────────────────
    --  Catches a role added to acc_ledger_role without being given a home,
    --  which would otherwise become another silent null at posting time.
    SELECT string_agg(r.alr_role, ', ' ORDER BY r.alr_role)
      INTO v_bad
      FROM accounts.acc_ledger_role r
     WHERE r.alr_is_active
       AND r.alr_role NOT IN ('SALESMAN_COMMISSION', 'SALESMAN_COMM_PAYABLE')  -- left to the accountant
       AND NOT EXISTS (SELECT 1 FROM accounts.fn_ledger_map_catalogue() c
                        WHERE c.role_code = r.alr_role);
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION
            'These active roles are not in accounts.fn_ledger_map_catalogue(): %. Add them there.',
            v_bad;
    END IF;

    -- ── 2.4 · Every named ledger must exist, exactly once, globally ──────
    SELECT string_agg(format('%s -> "%s" (%s)', c.role_code, c.ledger_name,
                             CASE WHEN x.n = 0 THEN 'not found'
                                  ELSE x.n || ' matches' END),
                      E'\n  ' ORDER BY c.role_code)
      INTO v_bad
      FROM accounts.fn_ledger_map_catalogue() c
      CROSS JOIN LATERAL (
            SELECT count(*) AS n
              FROM accounts.acc_ledger_master l
             WHERE l.led_name = c.ledger_name
               AND l.led_company_id IS NULL
               AND NOT l.led_is_deleted) x
     WHERE x.n <> 1;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION E'Each role needs exactly one global ledger of that name:\n  %', v_bad;
    END IF;

    -- ── 2.5 · Every pair must FIT its role ───────────────────────────────
    --  There is no trigger doing this. See the header. Read alr_want_* as:
    --  NULL means "not checked on this axis".
    SELECT string_agg(
             format('%s -> "%s": %s', c.role_code, c.ledger_name,
                    concat_ws('; ',
                      CASE WHEN r.alr_want_type IS NOT NULL
                            AND l.led_ledger_type IS DISTINCT FROM r.alr_want_type
                           THEN format('wants led_ledger_type %L, ledger is %L',
                                       r.alr_want_type, l.led_ledger_type) END,
                      CASE WHEN r.alr_want_duty IS NOT NULL
                            AND l.led_gst_duty_head IS DISTINCT FROM r.alr_want_duty
                           THEN format('wants duty head %L, ledger is %L',
                                       r.alr_want_duty, l.led_gst_duty_head) END,
                      CASE WHEN r.alr_want_nature IS NOT NULL
                            AND g.acc_group_nature IS DISTINCT FROM r.alr_want_nature
                           THEN format('wants group nature %L, ledger sits under %L which is %L',
                                       r.alr_want_nature, g.acc_group_name,
                                       g.acc_group_nature) END)),
             E'\n  ' ORDER BY c.role_code)
      INTO v_bad
      FROM accounts.fn_ledger_map_catalogue() c
      JOIN accounts.acc_ledger_role   r ON r.alr_role = c.role_code
      JOIN accounts.acc_ledger_master l ON l.led_name = c.ledger_name
                                       AND l.led_company_id IS NULL
                                       AND NOT l.led_is_deleted
      LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
     WHERE (r.alr_want_type   IS NOT NULL AND l.led_ledger_type   IS DISTINCT FROM r.alr_want_type)
        OR (r.alr_want_duty   IS NOT NULL AND l.led_gst_duty_head IS DISTINCT FROM r.alr_want_duty)
        OR (r.alr_want_nature IS NOT NULL AND g.acc_group_nature  IS DISTINCT FROM r.alr_want_nature);
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION E'These ledgers do not fit their role:\n  %', v_bad;
    END IF;

    -- ── 2.6 · Write the map ──────────────────────────────────────────────
    --  ux_alm_role is UNIQUE (company, branch, role, supply_nature) NULLS NOT
    --  DISTINCT WHERE NOT deleted, so a second live row for the same role IS
    --  refused and ON CONFLICT would be safe here. NOT EXISTS is used anyway,
    --  for the same reason as §2.2 and so a re-run reports 0 rather than
    --  swallowing a conflict.
    --
    --  A row that has been retired by hand (alm_is_deleted, or alm_is_active
    --  false) is left alone: the NOT EXISTS below only skips a LIVE row, so a
    --  soft-deleted mapping is replaced, while an inactive one is not — an
    --  operator who switched a role off keeps it off, and §2.7 then names it.
    INSERT INTO accounts.acc_ledger_map
           (alm_company_id, alm_branch_id, alm_supply_nature,
            alm_role, alm_ledger_id, alm_remarks, alm_created_by)
    SELECT NULL, NULL, NULL,
           c.role_code, l.led_id,
           'seeded from the global chart by name',
           p_created_by
      FROM accounts.fn_ledger_map_catalogue() c
      JOIN accounts.acc_ledger_master l
        ON l.led_name = c.ledger_name
       AND l.led_company_id IS NULL
       AND NOT l.led_is_deleted
     WHERE NOT EXISTS (
            SELECT 1 FROM accounts.acc_ledger_map x
             WHERE x.alm_role          = c.role_code
               AND x.alm_company_id    IS NULL
               AND x.alm_branch_id     IS NULL
               AND x.alm_supply_nature IS NULL
               AND NOT x.alm_is_deleted);
    GET DIAGNOSTICS v_new_maps = ROW_COUNT;

    -- ── 2.7 · VERIFY — every role must resolve ───────────────────────────
    SELECT string_agg(r.alr_role, ', ' ORDER BY r.alr_sort_order)
      INTO v_bad
      FROM accounts.acc_ledger_role r
     WHERE r.alr_is_active
       AND r.alr_role NOT IN ('SALESMAN_COMMISSION', 'SALESMAN_COMM_PAYABLE')  -- left to the accountant
       AND NOT EXISTS (
            SELECT 1 FROM accounts.acc_ledger_map x
             WHERE x.alm_role = r.alr_role
               AND NOT x.alm_is_deleted AND x.alm_is_active);
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION
            'Still unmapped after seeding: %. A row for it exists but is inactive — reactivate it, or delete it and re-run.',
            v_bad;
    END IF;

    SELECT count(*) INTO v_roles FROM accounts.acc_ledger_role r WHERE r.alr_is_active
       AND r.alr_role NOT IN ('SALESMAN_COMMISSION', 'SALESMAN_COMM_PAYABLE');  -- left to the accountant
    RAISE NOTICE 'accounts.fn_seed_ledger_map: % ledger(s) created, % role(s) mapped, all % active roles resolve.',
        v_new_ledgers, v_new_maps, v_roles;

    RETURN format('%s ledger(s) created, %s role(s) mapped, %s active role(s) resolve',
                  v_new_ledgers, v_new_maps, v_roles);
END;
$function$;

-- 4
UPDATE fixed.menu_master
   SET menu_verbs = '{VIEW,PRINT,EXPORT,POST,OVERRIDE,CREATE,CANCEL}', menu_modified_on = now()
 WHERE menu_id = 333
   AND menu_name = 'Salesman Commission'
   AND NOT menu_verbs @> '{CREATE,CANCEL}';

-- 5
ALTER TABLE public.employee_master
    ADD COLUMN IF NOT EXISTS emp_commission_ledger_id uuid,
    ADD COLUMN IF NOT EXISTS emp_commission_tds varchar(16);
DO $fk$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.employee_master'::regclass AND conname = 'fk_emp_commission_ledger') THEN
        ALTER TABLE public.employee_master
            ADD CONSTRAINT fk_emp_commission_ledger FOREIGN KEY (emp_commission_ledger_id)
                REFERENCES accounts.acc_ledger_master (led_id) ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;
    END IF;
END $fk$;
ALTER TABLE public.employee_master VALIDATE CONSTRAINT fk_emp_commission_ledger;
CREATE INDEX IF NOT EXISTS ix_emp_commission_ledger ON public.employee_master (emp_commission_ledger_id)
    WHERE emp_commission_ledger_id IS NOT NULL;
COMMENT ON COLUMN public.employee_master.emp_commission_ledger_id IS 'Ledger his commission is owed to. Several salesmen may share one. NULL = the ledger mapped to SALESMAN_COMM_PAYABLE, if any.';
COMMENT ON COLUMN public.employee_master.emp_commission_tds IS 'TDS on commission: NULL = not decided (posting refuses), NONE = no TDS in this entry, else a section of accounts.tds_rates (194H).';
