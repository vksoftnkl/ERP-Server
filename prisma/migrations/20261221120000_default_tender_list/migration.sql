-- =============================================================================
-- 20261221120000_default_tender_list
-- Every company gets a starting tender list (accounts.acc_tender_master).
-- =============================================================================
--
-- WHY
--   The tender TYPES (acc_tender_types, 11 rows) come from migration
--   20260731080000 and prisma/seed/Acc_Tender_Types.sql. The tender LIST that
--   the sale bill / receipt / till offers is acc_tender_master, and nothing
--   ever created it: no seed file writes it and company create does not either.
--   A new install therefore had an empty tender list, and the counter could
--   not take money until someone built CASH, CARD, UPI ... by hand.
--
--   The list cannot simply be a seed file. It is per company (tnd_company_id
--   NOT NULL), and on a new database migrations and seeds both run before the
--   first company exists. So this migration ships ONE function that builds the
--   list for one company, and uses it in two places:
--     1. here, for every live company that has no tender row yet;
--     2. CompanyMasterService.createCompany(), in the create transaction, so
--        a company made later (a new install's first company) gets it too.
--
-- WHAT accounts.fn_seed_default_tenders(company, actor) DOES
--   * A company that already has ANY tender row (live or deleted) is left
--     alone: its list is its own, and a tender someone deleted stays deleted.
--     Returns 0 then. Safe to call again.
--   * Otherwise it adds, company-wide (tnd_branch_id NULL), in the type's
--     display order:
--         CASH     CASH     -> Cash In Hand              (CASH, Cash-in-Hand)   default
--         CARD     CARD     -> Card Settlement Clearing  (GENERAL, Current Assets)
--         UPI      UPI      -> UPI Clearing              (GENERAL, Current Assets)
--         WALLET   WALLET   -> Wallet Clearing           (GENERAL, Current Assets)
--         CHEQUE   CHQ      -> Cheques In Hand           (GENERAL, Current Assets)
--         RRN      RRN      -> no ledger
--         TEMP.CR  TEMP.CR  -> no ledger
--         CREDIT   CREDIT   -> no ledger
--         LOYALTY  LOYALTY  -> no ledger
--     Names, short names and ledgers are the dev box's working list.
--   * A ledger is found by name (the company's own first, then a shared one);
--     a missing one is created as a SHARED ledger (led_company_id NULL), like
--     the 60 posting ledgers Acc_Ledger_Map.sql makes. If another company
--     already owns a company-scoped ledger of that name (a shared one would
--     clash, fn_led_name_scope_guard), it is created for this company instead.
--   * The tender-master save rules (notes 126/128) hold: CASH -> a CASH ledger;
--     CARD / UPI / WALLET / CHEQUE -> never a CASH or BANK ledger; RRN /
--     TEMP_CR / CREDIT / LOYALTY -> no ledger (ck_tnd_ledger_required). A found
--     ledger of the wrong kind is not used: that tender is skipped (NOTICE)
--     and left for the user to add.
--   * needs-ref / allow-change / allow-in-return stay NULL = inherit from the
--     tender type, which every reader COALESCEs.
--
-- NOT ADDED (they need the business's own choice)
--   BANK (6)     needs the company's bank ledger (led_ledger_type BANK).
--   VOUCHER (11) gift vouchers need the liability ledger they redeem against.
--   Card / UPI / wallet settlement bank and MDR stay empty until a bank exists.
--
-- NEW DATABASE
--   No company exists while this runs, so the backfill does nothing and no
--   ledger is made; the function waits for company create. If the chart's
--   groups are missing the ledger-backed tenders are skipped, never an error.
-- =============================================================================

CREATE OR REPLACE FUNCTION accounts.fn_seed_default_tenders(
    p_company_id uuid,
    p_actor      text DEFAULT 'system'
) RETURNS integer
LANGUAGE plpgsql
AS $fn$
DECLARE
    v_actor  varchar(50) := left(COALESCE(NULLIF(btrim(p_actor), ''), 'system'), 50);
    v_row    record;
    v_led    uuid;
    v_kind   text;
    v_grp    uuid;
    v_scope  uuid;
    v_pos    integer := 0;
    v_new    integer := 0;
BEGIN
    IF p_company_id IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.companys c
                       WHERE c.comp_id = p_company_id
                         AND NOT c.comp_is_deleted)
       OR EXISTS (SELECT 1 FROM accounts.acc_tender_master t
                   WHERE t.tnd_company_id = p_company_id) THEN
        RETURN 0;
    END IF;

    FOR v_row IN
        SELECT d.type_id, d.tnd_name, d.short_name, d.ledger_name, d.group_name,
               d.ledger_type, d.is_default
          FROM (VALUES
                ( 1, 'CASH',    'CASH',    'Cash In Hand',             'Cash-in-Hand',   'CASH',    true ),
                ( 2, 'CARD',    'CARD',    'Card Settlement Clearing', 'Current Assets', 'GENERAL', false),
                ( 3, 'UPI',     'UPI',     'UPI Clearing',             'Current Assets', 'GENERAL', false),
                ( 4, 'WALLET',  'WALLET',  'Wallet Clearing',          'Current Assets', 'GENERAL', false),
                ( 5, 'CHEQUE',  'CHQ',     'Cheques In Hand',          'Current Assets', 'GENERAL', false),
                ( 7, 'RRN',     'RRN',     NULL,                       NULL,             NULL,      false),
                ( 8, 'TEMP.CR', 'TEMP.CR', NULL,                       NULL,             NULL,      false),
                ( 9, 'CREDIT',  'CREDIT',  NULL,                       NULL,             NULL,      false),
                (10, 'LOYALTY', 'LOYALTY', NULL,                       NULL,             NULL,      false)
               ) AS d(type_id, tnd_name, short_name, ledger_name, group_name, ledger_type, is_default)
          JOIN accounts.acc_tender_types y
            ON y.ttm_type_id = d.type_id
           AND y.ttm_is_active
           AND NOT y.ttm_is_deleted
         ORDER BY y.ttm_display_order, d.type_id
    LOOP
        v_led  := NULL;
        v_kind := NULL;

        IF v_row.ledger_name IS NOT NULL THEN
            -- The company's own ledger of that name first, then a shared one.
            SELECT l.led_id, upper(COALESCE(l.led_ledger_type, ''))
              INTO v_led, v_kind
              FROM accounts.acc_ledger_master l
             WHERE lower(l.led_name) = lower(v_row.ledger_name)
               AND NOT l.led_is_deleted
               AND (l.led_company_id = p_company_id OR l.led_company_id IS NULL)
             ORDER BY (l.led_company_id IS NULL), l.led_id
             LIMIT 1;

            IF v_led IS NULL THEN
                SELECT g.acc_group_id
                  INTO v_grp
                  FROM accounts.acc_group_master g
                 WHERE lower(g.acc_group_name) = lower(v_row.group_name)
                   AND NOT g.acc_group_is_deleted
                   AND (g.acc_group_company_id = p_company_id OR g.acc_group_company_id IS NULL)
                 ORDER BY (g.acc_group_company_id IS NULL) DESC, g.acc_group_id
                 LIMIT 1;

                IF v_grp IS NULL THEN
                    RAISE NOTICE 'fn_seed_default_tenders: no "%" group, % tender skipped',
                        v_row.group_name, v_row.tnd_name;
                    CONTINUE;
                END IF;

                -- Shared, unless another company owns a scoped ledger of that
                -- name (a shared one would then clash in that company).
                v_scope := CASE
                    WHEN EXISTS (SELECT 1 FROM accounts.acc_ledger_master o
                                  WHERE o.led_company_id IS NOT NULL
                                    AND NOT o.led_is_deleted
                                    AND lower(o.led_name) = lower(v_row.ledger_name))
                    THEN p_company_id
                    ELSE NULL
                END;

                INSERT INTO accounts.acc_ledger_master
                       (led_group_id, led_name, led_company_id, led_ledger_type,
                        led_is_active, led_is_deleted, led_remarks,
                        led_created_by, led_modified_by)
                VALUES (v_grp, v_row.ledger_name, v_scope, v_row.ledger_type,
                        true, false,
                        format('Ledger of the default %s tender.', v_row.tnd_name),
                        v_actor, v_actor)
                RETURNING led_id, upper(COALESCE(led_ledger_type, ''))
                     INTO v_led, v_kind;
            END IF;

            -- The tender-master save rules (notes 126/128): CASH needs a CASH
            -- ledger; card / UPI / wallet / cheque never sit in cash or bank.
            IF (v_row.type_id = 1 AND v_kind <> 'CASH')
               OR (v_row.type_id <> 1 AND v_kind IN ('CASH', 'BANK')) THEN
                RAISE NOTICE 'fn_seed_default_tenders: ledger "%" is %, % tender skipped',
                    v_row.ledger_name, NULLIF(v_kind, ''), v_row.tnd_name;
                CONTINUE;
            END IF;
        END IF;

        v_pos := v_pos + 1;
        INSERT INTO accounts.acc_tender_master
               (tnd_company_id, tnd_branch_id, tnd_type_id, tnd_name, tnd_short_name,
                tnd_ledger_id, tnd_is_default, tnd_display_position,
                tnd_is_active, tnd_is_deleted, tnd_created_by)
        VALUES (p_company_id, NULL, v_row.type_id, v_row.tnd_name, v_row.short_name,
                v_led, v_row.is_default, v_pos,
                true, false, v_actor);
        v_new := v_new + 1;
    END LOOP;

    RETURN v_new;
END;
$fn$;

COMMENT ON FUNCTION accounts.fn_seed_default_tenders(uuid, text) IS
    'Builds the starting tender list (CASH default, CARD, UPI, WALLET, CHEQUE, RRN, TEMP.CR, CREDIT, LOYALTY) '
    'for one company that has no tender row yet; returns the rows added (0 = left alone). Called by migration '
    '20261221120000 for existing companies and by CompanyMasterService.createCompany for new ones.';

-- ── Backfill: every live company without a tender row ───────────────────────
DO $$
DECLARE
    r     record;
    v_n   integer;
BEGIN
    FOR r IN
        SELECT c.comp_id, c.comp_name
          FROM public.companys c
         WHERE NOT c.comp_is_deleted
         ORDER BY c.comp_created_on NULLS LAST, c.comp_id
    LOOP
        v_n := accounts.fn_seed_default_tenders(r.comp_id, 'system');
        IF v_n > 0 THEN
            RAISE NOTICE 'default tender list: % tenders for %', v_n, r.comp_name;
        END IF;
    END LOOP;
END;
$$;
