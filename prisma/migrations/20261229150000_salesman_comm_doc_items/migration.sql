-- Salesman Commission, step 3b: what a kept bill row was made of (plan section 4.8, D25). TRANSACTION table, written once at approval.
-- A later change or return of the bill goes by this. By the item master, the units and the schemes of today it would find another
-- rule, another qty or another profit once one of them was changed, and pay or take back what was never paid.
--  cmd_items: a JSON array, one object for each item of the bill or return under this rule. Numbers are text, so they stay exact.
--    id    the item
--    unit  the unit its rule counts in, size = base units in it; both missing = base units
--    sold  { unit: base units in it } for every unit it was sold in
--    qty   base units on the whole paper, free = those of them that were free; qty missing = the size of a unit was not known
--    amount   what they were sold for, bare = the part of it on lines without a cost, bareQty = the base units of those lines
--    cost  their stock cost; null = all of it sold without a cost; missing = not known: goods came back that did not go into the
--          stock again. Then profit = amount less bare less the cost that is known
--    tookQty, tookProfit   a return of a paid bill, only where it took back something else than its lines say, so that all
--          returns together never take back more than was paid on
--    A key that is missing and not named above is 0. The type is KeptItem in salesman-commission.engine.ts
-- JSON as ccm_shop_state, not a table of its own: that would be a row with 14 more columns for every bill line, and this is only
-- ever read and synced together with its row.
-- On the partitioned parent (every year's partition gets it), a constant default: no row is rewritten.
SET LOCAL lock_timeout = '2s';

ALTER TABLE sales.salesman_comm_month_doc
    ADD COLUMN cmd_items jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD CONSTRAINT ck_cmd_items CHECK (jsonb_typeof(cmd_items) = 'array');

COMMENT ON COLUMN sales.salesman_comm_month_doc.cmd_items IS 'The items of the bill or return under this rule, with units, qty and cost as the approval found them.';
