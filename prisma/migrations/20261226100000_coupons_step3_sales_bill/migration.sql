-- Coupon on the Sales Bill (step 3). Two columns; no table, check, index, trigger, function, menu or grid.
--   sale_bill.sb_draft_coupons     codes of a bill that is not posted yet: [{"lcpCode": "...", "amount": 100}]. Posting writes
--                                  sales.loyalty_coupon_txn and sets this to NULL, as sb_draft_cheques does.
--   sale_bill_item.sbi_coupon_amt  how much of sbi_bill_sch_amt is the coupon, without GST. It is part of that amount, never added to it.
-- Both tables are partitioned by accounting year: the columns reach every year, and a year opened later has them too.
-- Constant default, so no row is rewritten. IF NOT EXISTS: vknex-dbsync may have added the columns on its target already.
-- The error messages come from prisma/seed/Error_Messages.json, as in step 2.
SET LOCAL lock_timeout = '3s';
ALTER TABLE sales.sale_bill      ADD COLUMN IF NOT EXISTS sb_draft_coupons jsonb;
ALTER TABLE sales.sale_bill_item ADD COLUMN IF NOT EXISTS sbi_coupon_amt numeric(18,2) NOT NULL DEFAULT 0;
