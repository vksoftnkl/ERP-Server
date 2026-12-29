-- Salesman Commission, step 3b: two columns for the approved month (plan sections 4.1 and 4.8, decisions of 28-12). TRANSACTION
-- tables, written once at approval.
--  1 · cmd_no_cost: the part of a bill's sales that has no cost, so the Cost column does not show its selling price. No commission
--      depends on it. A month approved before this has 0 there and still shows the old cost.
--  2 · cmr_is_correction: a rule row that holds changed and cancelled papers of approved months, and returns of their
--      bills, at the rate that was paid then.
-- Each on the partitioned parent (every year's partition gets it), with a constant default: no row is rewritten.
SET LOCAL lock_timeout = '2s';

ALTER TABLE sales.salesman_comm_month_doc
    ADD COLUMN IF NOT EXISTS cmd_no_cost numeric(18,4) NOT NULL DEFAULT 0;
ALTER TABLE sales.salesman_comm_month_rule
    ADD COLUMN IF NOT EXISTS cmr_is_correction boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN sales.salesman_comm_month_doc.cmd_no_cost IS 'The part of cmd_amount whose lines have no cost: neither cost nor profit.';
COMMENT ON COLUMN sales.salesman_comm_month_rule.cmr_is_correction IS 'Changed and cancelled papers of approved months, and returns of their bills, at the rate that was paid.';
