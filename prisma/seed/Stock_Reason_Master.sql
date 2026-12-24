-- Seed: stock.stock_reason_master -- why stock moved outside a trade document (47 rows).
--
-- This is not decoration. fn_svh_txn_map REFUSES to post an ADJUSTMENT that does
-- not cite a reason, and refuses one whose reason is direction BOTH, because a
-- document that cannot say which way it moved is not a document. With
-- stock_reason_master empty, ADJUSTMENT cannot be posted at all. These rows are
-- what make the stock engine usable on day one.
--
-- srm_company_id NULL = SHARED with every company. Nothing here is copied per
-- company: a company that wants "Pilferage" to read "Shrinkage" inserts its own
-- row with the same srm_code and the picker hides the shared one (the same merge
-- rule as Stock_Track_Presets.sql).
--
-- ── srm_direction is load-bearing ──────────────────────────────────────────
--   IN / OUT  fn_svh_txn_map reads it to decide ADJUST_PLUS vs ADJUST_MINUS.
--             An ADJUSTMENT citing a BOTH reason RAISES.
--   BOTH      only safe where the direction comes from somewhere else -- a
--             PHYSICAL count, where it comes from the counted difference. Every
--             BOTH row below is therefore restricted to PHYSICAL by
--             srm_allowed_txn_types.
--
-- ── srm_allowed_txn_types is load-bearing too ──────────────────────────────
-- Empty array = any movement may cite it. But when a reason names EXACTLY ONE
-- type and the voucher is an ISSUE, fn_svh_txn_map believes the reason and posts
-- that type: an ISSUE citing SAMPLE becomes SAMPLE_ISSUE, not a bare
-- ADJUST_MINUS. That is the whole mechanism by which sample, gift and
-- internal-use issues classify themselves.
--
-- ── srm_gl_ledger_id is left NULL ──────────────────────────────────────────
-- Where the value of written-off stock lands is a chart-of-accounts question and
-- this file does not know your chart. Fill it per company when the accounting
-- side is wired; nothing in the stock engine reads it yet.
--
-- srm_id (uuidv7) is deliberately NOT written out: nothing outside this database
-- refers to it, so each environment generates its own. The stable identity is
-- srm_code, unique per company.
--
-- Guarded on to_regclass so the file is a clean no-op -- not a deploy error --
-- on a database where the stock movement engine has not been migrated in yet.
-- Idempotent: a NOT EXISTS guard on (shared, srm_code). Not ON CONFLICT, because
-- the uniqueness is partial (shared vs company rows) and cannot be named as a
-- conflict target by column list.
-- Run: psql "$DATABASE_URL" -f prisma/seed/Stock_Reason_Master.sql
--      or: npm run seed:run -- --only=Stock_Reason_Master.sql

BEGIN;

DO $do$
BEGIN
    IF to_regclass('stock.stock_reason_master') IS NULL THEN
        RAISE NOTICE 'stock.stock_reason_master does not exist yet -- skipping Stock_Reason_Master.sql.';
        RETURN;
    END IF;

    EXECUTE $sql$
INSERT INTO stock.stock_reason_master
    (srm_company_id, srm_code, srm_name, srm_direction,
     srm_allowed_txn_types, srm_require_remarks, srm_sort_order, srm_remarks)
SELECT v.company, v.code, v.name, v.direction,
       v.allowed, v.require_remarks, v.sort_order, v.note
  FROM (VALUES
    -- ── physical count variances ────────────────────────────────────────
    (NULL::uuid, 'SHORTAGE'::varchar, 'Physical shortage'::varchar, 'OUT'::varchar,
     ARRAY['PHYSICAL_MINUS']::text[],                     false, 10,
     'Counted less than the book. The default explanation for a count that came up short.'::varchar),
    (NULL, 'EXCESS',      'Physical excess',           'IN',
     ARRAY['PHYSICAL_PLUS']::text[],                      false, 20,
     'Counted more than the book.'),
    (NULL, 'COUNT_ERROR', 'Counting error',            'BOTH',
     ARRAY['PHYSICAL_PLUS','PHYSICAL_MINUS']::text[],     true,  30,
     'The count was wrong, not the stock. BOTH is safe here because a count takes its direction from the counted difference. Remarks required -- a recount should say what was recounted.'),
    (NULL, 'UNIT_ERROR',  'Wrong unit conversion',     'BOTH',
     ARRAY['PHYSICAL_PLUS','PHYSICAL_MINUS']::text[],     true,  40,
     'Keyed in the wrong unit somewhere upstream. Fix the source document as well; this only squares the quantity.'),
    (NULL, 'UNPOSTED',    'Unposted sale or purchase', 'BOTH',
     ARRAY['PHYSICAL_PLUS','PHYSICAL_MINUS']::text[],     true,  50,
     'The stock moved but the document did not. Raise the missing document rather than leaving this adjustment as the only record.'),

    -- ── stock genuinely leaving ─────────────────────────────────────────
    (NULL, 'DAMAGE',      'Damaged',                   'OUT',
     ARRAY['DAMAGE']::text[],                             true,  60,
     'Broken, spoiled or unsaleable. Remarks required because this is a write-off somebody will ask about.'),
    (NULL, 'DEAD',        'Dead birds',                'OUT',
     ARRAY['DAMAGE']::text[],                             false, 62,
     'Live birds that died in our care: on the road, in the godown or at the shop.'),
    (NULL, 'SPOILED',     'Meat spoiled',              'OUT',
     ARRAY['DAMAGE']::text[],                             true,  64,
     'Cleaned meat thrown away. Remarks say why.'),
    (NULL, 'EXPIRY',      'Expired',                   'OUT',
     ARRAY['EXPIRY_WRITEOFF']::text[],                    false, 70,
     'Past its expiry date. Pairs with stp_block_expired_sale and the near-expiry report.'),
    (NULL, 'PILFERAGE',   'Pilferage or theft',        'OUT',
     ARRAY[]::text[],                                     true,  80,
     'Remarks required. Deliberately has no allowed-type list so it can be cited on an adjustment or a count alike.'),
    (NULL, 'SAMPLE',      'Sample issued',             'OUT',
     ARRAY['SAMPLE_ISSUE']::text[],                       false, 90,
     'Exactly one allowed type, so an ISSUE citing this posts as SAMPLE_ISSUE and separates from ordinary shrinkage in every report.'),
    (NULL, 'GIFT',        'Gift issued',               'OUT',
     ARRAY['GIFT_ISSUE']::text[],                         false, 100,
     'As SAMPLE. Loyalty gift redemptions post through here.'),
    (NULL, 'INTERNAL',    'Internal use',              'OUT',
     ARRAY['ADJUST_MINUS']::text[],                       false, 110,
     'Consumed by the shop itself -- cleaning stock, staff tea, display units.'),
    (NULL, 'WEIGHT_LOSS', 'Weight loss',               'OUT',
     ARRAY['ADJUST_MINUS']::text[],                       false, 112,
     'Kg lost with no bird lost: road, holding or drying.'),
    (NULL, 'TRANSIT_LOSS', 'Lost in transit',          'OUT',
     ARRAY['TRANSFER_OUT']::text[],                       false, 115,
     'Despatched and never arrived. Cited by a transfer short-settlement (POST /stock/transfer/receive/settle-short); its GL ledger, or the STOCK_SHORTAGE role, takes short x cost.'),

    -- ── stock genuinely arriving ────────────────────────────────────────
    (NULL, 'FOUND',       'Found on shelf',            'IN',
     ARRAY['ADJUST_PLUS']::text[],                        true,  120,
     'Stock that exists but the system never knew about. Remarks required: an unexplained increase is worth a sentence.'),
    (NULL, 'RETURN_IN',   'Returned from a customer',  'IN',
     ARRAY['ADJUST_PLUS']::text[],                        false, 130,
     'Only for goods coming back OUTSIDE a sale return document. A real sale return posts SALE_RETURN and needs no reason.'),

    (NULL, 'CORRECTION',  'Correction',                'BOTH',
     ARRAY['PHYSICAL_PLUS','PHYSICAL_MINUS']::text[],     true,  140,
     'The catch-all, restricted to counts. It is NOT usable on an ADJUSTMENT -- deliberately: "correction" does not say which way stock moved, and fn_svh_txn_map will refuse it. Pick FOUND or PILFERAGE instead.'),

    -- ── re-classification: the same stock, a different lot identity ─────
    -- Always used as a PAIR on one ADJUSTMENT, one line each way, same
    -- quantity and same cost. Nothing is gained or lost; the stock simply
    -- stops being in a lot whose identity was wrong. This is the repair for
    -- "we turned MRP tracking on after stock was already on the shelf": the
    -- old lot has no MRP, the soap on the shelf plainly does, and no amount
    -- of picking at the counter can reconcile that.
    --
    -- Do NOT instead UPDATE slt_mrp in place. stock_lot is identity: editing
    -- it silently rewrites what every past movement meant, while the
    -- sml_mrp snapshots on those ledger rows still say NULL.
    (NULL, 'RELOT_OUT',   'Re-classify -- out of the old lot',   'OUT',
     ARRAY['ADJUST_MINUS']::text[],                       true,  150,
     'Half of a re-lot pair. Never valid on its own: if stock leaves a lot and does not arrive in another, that is shrinkage, and PILFERAGE or DAMAGE is the honest reason.'),
    (NULL, 'RELOT_IN',    'Re-classify -- into the correct lot', 'IN',
     ARRAY['ADJUST_PLUS']::text[],                        true,  160,
     'The other half. Carry the SAME cost rate as the outgoing line, or the re-lot moves value as well as identity and the moving average shifts for no reason.'),

    -- ── bucket moves: the same lot, a different bucket (notes 60, D-A3) ──
    -- Cited by "Move stock" (a stock adjustment with voucherType BUCKET_MOVE):
    -- ONE line per move, the engine writes BUCKET_OUT from the line's bucket
    -- and BUCKET_IN into its toBucket, same lot, same cost, no accounts leg.
    -- The stock stays the company's. BOTH because the pair goes both ways;
    -- the allowed types keep them off every other kind, and keep every
    -- any-movement reason (PILFERAGE) off a move. The screen defaults the
    -- to-bucket from the code: MOVE_DAMAGED -> DAMAGED, MOVE_SALEABLE -> SALEABLE.
    (NULL, 'MOVE_DAMAGED',  'Damaged — hold for return', 'BOTH',
     ARRAY['BUCKET_OUT','BUCKET_IN']::text[],             false, 170,
     'Out of SALEABLE into DAMAGED, still ours: pick-stock with bucket=DAMAGED then lists what goes back to which supplier (the lot names it). A purchase return sends it back, or a DAMAGE write-off clears it.'),
    (NULL, 'MOVE_SALEABLE', 'Back to saleable',          'BOTH',
     ARRAY['BUCKET_OUT','BUCKET_IN']::text[],             false, 180,
     'The reverse move: the supplier would not take it back, or it was fine after all. Same lot, same cost.'),

    -- ── transfers: why stock went from one godown to another (notes 153) ──
    -- The Godown Transfer header's Reason. BOTH because a transfer moves the
    -- stock out of one godown and into another; the picker
    -- (/stock/reasons?voucherType=TRANSFER_OUT) lists only BOTH reasons naming
    -- a transfer type, so TRANSIT_LOSS above -- the short-settlement's write-off
    -- -- is not offered on a transfer. Migration 20261026110000 inserts the same
    -- three on a database that already has the table.
    (NULL, 'REPLENISH',     'Replenish godown',          'BOTH',
     ARRAY['TRANSFER_OUT','TRANSFER_IN']::text[],         false, 190,
     'Topping up a godown or a cold room from stock held elsewhere.'),
    (NULL, 'REARRANGE',     'Re-arrange stock',          'BOTH',
     ARRAY['TRANSFER_OUT','TRANSFER_IN']::text[],         false, 200,
     'Moving stock to where it is better kept or picked from. Nothing is gained or lost.'),
    (NULL, 'RETURN_STORE',  'Back to main store',        'BOTH',
     ARRAY['TRANSFER_OUT','TRANSFER_IN']::text[],         false, 210,
     'Unsold or surplus stock sent back to the main store.'),
    -- The system reason of the same-branch transfer a Delivery Note posts when the
    -- goods were given from another godown than the bill's (delivery tracking P1,
    -- decision 38). Migration 20261117100000_delivery_tracking inserts the same row
    -- on a database that already has the table.
    (NULL, 'DELIVERY_GODOWN', 'Given from another godown at delivery', 'BOTH',
     ARRAY['TRANSFER_OUT','TRANSFER_IN']::text[],         false, 220,
     'Posted by a Delivery Note: the books follow the goods to the bill''s godown.'),

    -- ── purchase returns: why goods went back to the supplier ─────────────
    -- The per-line reason on a Purchase Return (menu 25). OUT, and named only
    -- for PURCHASE_RETURN, so no adjustment or count picker offers them.
    -- PRET_ prefix because EXPIRY and DAMAGE above are already shared codes.
    -- Migration 20261029130000 inserts the same seven on a database that
    -- already has the table.
    (NULL, 'PRET_EXPIRY',     'Expired',                   'OUT',
     ARRAY['PURCHASE_RETURN']::text[],                    false, 310,
     'Purchase return: past its expiry date, sent back to the supplier.'),
    (NULL, 'PRET_BREAKAGE',   'Breakage',                  'OUT',
     ARRAY['PURCHASE_RETURN']::text[],                    false, 320,
     'Purchase return: broken in transit or on receipt.'),
    (NULL, 'PRET_DAMAGE',     'Damaged',                   'OUT',
     ARRAY['PURCHASE_RETURN']::text[],                    false, 330,
     'Purchase return: damaged or unsaleable.'),
    (NULL, 'PRET_WRONG_ITEM', 'Wrong item',                'OUT',
     ARRAY['PURCHASE_RETURN']::text[],                    false, 340,
     'Purchase return: not what was ordered.'),
    (NULL, 'PRET_EXCESS',     'Excess supply',             'OUT',
     ARRAY['PURCHASE_RETURN']::text[],                    false, 350,
     'Purchase return: more than was ordered.'),
    (NULL, 'PRET_QUALITY',    'Quality',                   'OUT',
     ARRAY['PURCHASE_RETURN']::text[],                    false, 360,
     'Purchase return: below the agreed quality.'),
    (NULL, 'PRET_RATE',       'Rate difference',           'OUT',
     ARRAY['PURCHASE_RETURN']::text[],                    false, 370,
     'Purchase return / claim: billed at a rate other than agreed.')
  ) AS v(company, code, name, direction, allowed, require_remarks, sort_order, note)
 WHERE NOT EXISTS (
        SELECT 1
          FROM stock.stock_reason_master e
         WHERE e.srm_company_id IS NULL
           AND e.srm_code       = v.code
           AND e.srm_is_deleted = false)
    $sql$;
END
$do$;

-- ── sale returns: why goods came back from the customer ─────────────────
-- The header Reason on a Sale Return (menu 13, dropdown 78). IN, and named only
-- for SALE_RETURN, so no adjustment, count or purchase-return picker offers
-- them. SR_ prefix: DAMAGE, EXPIRY and PRET_* are already shared codes. They
-- carry the two columns 20261113160000_sale_return_screen added
-- (srm_default_condition = the Condition a new line takes, srm_refund_charges =
-- give the after-tax additions back by default), so this block waits for that
-- migration; the migration inserts the same eight on a database that already
-- has the table (plan-sale-return v5 §5.3, D12, D40).
DO $do$
BEGIN
    IF to_regclass('stock.stock_reason_master') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'stock' AND table_name = 'stock_reason_master'
                         AND column_name = 'srm_default_condition') THEN
        RAISE NOTICE 'stock.stock_reason_master has no srm_default_condition yet -- skipping the sale-return reasons.';
        RETURN;
    END IF;

    EXECUTE $sql$
INSERT INTO stock.stock_reason_master
    (srm_company_id, srm_code, srm_name, srm_direction,
     srm_allowed_txn_types, srm_require_remarks, srm_sort_order, srm_remarks,
     srm_default_condition, srm_refund_charges)
SELECT v.company, v.code, v.name, 'IN',
       ARRAY['SALE_RETURN']::text[], false, v.sort_order, v.note,
       v.cond, v.charges
  FROM (VALUES
    (NULL::uuid, 'SR_DAMAGED'::varchar,      'Damaged / leaking'::varchar,           410, 'DAMAGED'::varchar, true,
     'Sale return: came back damaged or leaking.'::varchar),
    (NULL, 'SR_EXPIRED',      'Expired / near expiry',        420, 'EXPIRED', true,
     'Sale return: past or near its expiry date.'),
    (NULL, 'SR_WRONG_ITEM',   'Wrong item sent',              430, 'RESTOCK', true,
     'Sale return: we sent the wrong item.'),
    (NULL, 'SR_QUALITY',      'Quality complaint',            440, 'DAMAGED', true,
     'Sale return: the customer complained about the quality.'),
    (NULL, 'SR_EXCESS',       'Excess / not ordered',         450, 'RESTOCK', false,
     'Sale return: more than the customer ordered, or not ordered.'),
    (NULL, 'SR_CHANGED_MIND', 'Customer changed mind',        460, 'RESTOCK', false,
     'Sale return: good stock the customer no longer wants.'),
    (NULL, 'SR_EXPIRED_SHOP', 'Expired at the shop (claim)',  470, 'EXPIRED', true,
     'Claim: expired on the customer''s shelf.'),
    (NULL, 'SR_DAMAGED_SHOP', 'Damaged at the shop (claim)',  480, 'DAMAGED', true,
     'Claim: damaged at the customer''s shop.')
  ) AS v(company, code, name, sort_order, cond, charges, note)
 WHERE NOT EXISTS (
        SELECT 1
          FROM stock.stock_reason_master e
         WHERE e.srm_company_id IS NULL
           AND e.srm_code       = v.code
           AND e.srm_is_deleted = false)
    $sql$;
END
$do$;

-- ── challan returns: why un-billed challan goods came back ──────────────
-- The header Reason on a Challan Return (menu 251, dropdown 79). IN, and named
-- only for DC_RETURN, so no other picker offers them. DCR_ prefix, like SR_ above;
-- DCR_DAMAGED gives a new line the condition Damaged, DCR_OTHER needs remarks.
-- Migration 20261118100000_dc_dc_return inserts the same six on a database that
-- already has the table (plan-dc-dc-return §7.3, Q16).
DO $do$
BEGIN
    IF to_regclass('stock.stock_reason_master') IS NULL
       OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'stock' AND table_name = 'stock_reason_master'
                         AND column_name = 'srm_default_condition') THEN
        RAISE NOTICE 'stock.stock_reason_master has no srm_default_condition yet -- skipping the challan-return reasons.';
        RETURN;
    END IF;

    EXECUTE $sql$
INSERT INTO stock.stock_reason_master
    (srm_company_id, srm_code, srm_name, srm_direction,
     srm_allowed_txn_types, srm_require_remarks, srm_sort_order, srm_remarks,
     srm_default_condition)
SELECT v.company, v.code, v.name, 'IN',
       ARRAY['DC_RETURN']::text[], v.require_remarks, v.sort_order, v.note,
       v.cond
  FROM (VALUES
    (NULL::uuid, 'DCR_NOT_NEEDED'::varchar,    'Not needed / over-supply'::varchar, false, 510, NULL::varchar,
     'Challan return: the customer did not need the goods, or more went than asked.'::varchar),
    (NULL, 'DCR_APPROVAL_BACK', 'Approval goods not taken', false, 520, NULL,
     'Challan return: goods sent on approval came back.'),
    (NULL, 'DCR_JOB_WORK_BACK', 'Back from job work',       false, 530, NULL,
     'Challan return: goods sent for job work came back.'),
    (NULL, 'DCR_WRONG_ITEM',    'Wrong item sent',          false, 540, NULL,
     'Challan return: we sent the wrong item.'),
    (NULL, 'DCR_DAMAGED',       'Damaged in transit',       false, 550, 'DAMAGED',
     'Challan return: damaged on the way; a new line takes the condition Damaged.'),
    (NULL, 'DCR_OTHER',         'Other',                    true,  590, NULL,
     'Challan return: any other reason; the remarks say which.')
  ) AS v(company, code, name, require_remarks, sort_order, cond, note)
 WHERE NOT EXISTS (
        SELECT 1
          FROM stock.stock_reason_master e
         WHERE e.srm_company_id IS NULL
           AND e.srm_code       = v.code
           AND e.srm_is_deleted = false)
    $sql$;
END
$do$;

COMMIT;

-- Verification, safe to run any time:
--   SELECT srm_code, srm_direction, srm_allowed_txn_types, srm_require_remarks
--     FROM stock.stock_reason_master WHERE srm_company_id IS NULL
--    ORDER BY srm_sort_order;
