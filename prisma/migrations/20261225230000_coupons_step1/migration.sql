-- Coupons, step 1 (plan-coupons-2026-12-25.md): columns only, on tables that exist.
--  1 · loyalty_coupon_batch: the coupon's own limits and how it is given. Item / customer / branch / bill-type / date rules
--      and the Min bill - Max bill rows stay on its promotion scheme (prm_coupon_batch_id), read as today.
--  2 · loyalty_coupon: running number, when and by whom it was given; MADE = printed, not given yet.
--  3 · loyalty_coupon_txn: DISCOUNT = used as a discount on a bill (REDEEM stays the payment by a sold voucher).
--  4 · customers: agreed to get offers on WhatsApp.
--  Every new column is nullable or has a constant default: catalog only, no row rewritten. The CHECKs only get wider.
--  No table, function or trigger. Re-running changes nothing.
SET LOCAL lock_timeout = '5s';

ALTER TABLE sales.loyalty_coupon_batch
    ADD COLUMN IF NOT EXISTS lcb_season             varchar(60)   NULL,
    ADD COLUMN IF NOT EXISTS lcb_printing_cost      numeric(18,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS lcb_measure_on         varchar(10)   NOT NULL DEFAULT 'BILL',
    ADD COLUMN IF NOT EXISTS lcb_amount_with_gst    boolean       NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS lcb_max_perc_of_bill   numeric(6,3)  NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS lcb_max_per_cust_day   integer       NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS lcb_paid_by            varchar(10)   NOT NULL DEFAULT 'ANY',
    ADD COLUMN IF NOT EXISTS lcb_below_cost         varchar(10)   NOT NULL DEFAULT 'REFUSE',
    ADD COLUMN IF NOT EXISTS lcb_starts_after_days  integer       NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS lcb_give_by            varchar(10)   NOT NULL DEFAULT 'HAND',
    ADD COLUMN IF NOT EXISTS lcb_give_bill_above    numeric(18,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS lcb_give_every         numeric(18,2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS lcb_give_max_per_bill  integer       NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS lcb_give_max_per_cust  integer       NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS lcb_give_need_cust     boolean       NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS lcb_give_from          date          NULL,
    ADD COLUMN IF NOT EXISTS lcb_give_upto          date          NULL;

ALTER TABLE sales.loyalty_coupon_batch
    DROP CONSTRAINT IF EXISTS ck_lcb_value_type,
    DROP CONSTRAINT IF EXISTS ck_lcb_value,
    DROP CONSTRAINT IF EXISTS ck_lcb_limits,
    DROP CONSTRAINT IF EXISTS ck_lcb_give;
ALTER TABLE sales.loyalty_coupon_batch
    ADD CONSTRAINT ck_lcb_value_type CHECK (lcb_value_type IN ('AMOUNT', 'PERCENT', 'SCHEME')),
    ADD CONSTRAINT ck_lcb_value CHECK (
        CASE lcb_value_type
            WHEN 'AMOUNT'  THEN lcb_face_value > 0 AND lcb_percent = 0
            WHEN 'PERCENT' THEN lcb_percent > 0 AND lcb_percent <= 100
            ELSE lcb_source = 'CAMPAIGN' AND lcb_face_value = 0 AND lcb_percent = 0
        END),
    ADD CONSTRAINT ck_lcb_limits CHECK (
        lcb_printing_cost >= 0
        AND lcb_measure_on IN ('BILL', 'ITEMS')
        AND lcb_max_perc_of_bill BETWEEN 0 AND 100
        AND lcb_max_per_cust_day >= 0
        AND lcb_paid_by IN ('ANY', 'CASH', 'CARD', 'UPI')
        AND lcb_below_cost IN ('REFUSE', 'WARN', 'ALLOW')
        AND lcb_starts_after_days >= 0),
    ADD CONSTRAINT ck_lcb_give CHECK (
        lcb_give_by IN ('HAND', 'BILL', 'BIRTHDAY', 'WEDDING', 'QUICK')
        AND lcb_give_bill_above >= 0 AND lcb_give_every >= 0
        AND lcb_give_max_per_bill >= 1 AND lcb_give_max_per_cust >= 0
        AND (lcb_give_need_cust OR lcb_give_by = 'HAND')
        AND (lcb_give_from IS NULL OR lcb_give_upto IS NULL OR lcb_give_upto >= lcb_give_from));

ALTER TABLE sales.loyalty_coupon
    ADD COLUMN IF NOT EXISTS lcp_serial_no integer     NULL,
    ADD COLUMN IF NOT EXISTS lcp_given_on  date        NULL,
    ADD COLUMN IF NOT EXISTS lcp_given_by  varchar(50) NULL;
ALTER TABLE sales.loyalty_coupon
    DROP CONSTRAINT IF EXISTS ck_lcp_status,
    DROP CONSTRAINT IF EXISTS ck_lcp_face,
    DROP CONSTRAINT IF EXISTS ck_lcp_serial;
ALTER TABLE sales.loyalty_coupon
    ADD CONSTRAINT ck_lcp_status CHECK (lcp_status IN ('MADE', 'ISSUED', 'PARTIAL', 'REDEEMED', 'EXPIRED', 'CANCELLED', 'BLOCKED')),
    ADD CONSTRAINT ck_lcp_face CHECK (lcp_face_value >= 0),
    ADD CONSTRAINT ck_lcp_serial CHECK (lcp_serial_no IS NULL OR lcp_serial_no > 0);

-- give / print / block from - to; the branch is in it because two shops may number offline
CREATE UNIQUE INDEX IF NOT EXISTS ux_lcp_serial ON sales.loyalty_coupon
    (lcp_lcb_id, COALESCE(lcp_branch_id, '00000000-0000-0000-0000-000000000000'::uuid), lcp_serial_no)
    WHERE lcp_serial_no IS NOT NULL AND lcp_is_deleted = false;

ALTER TABLE sales.loyalty_coupon_txn
    DROP CONSTRAINT IF EXISTS ck_lct_txn_type,
    DROP CONSTRAINT IF EXISTS ck_lct_no_tender;
ALTER TABLE sales.loyalty_coupon_txn
    ADD CONSTRAINT ck_lct_txn_type CHECK (lct_txn_type IN ('REDEEM', 'TOPUP', 'CANCEL', 'EXPIRE', 'DISCOUNT')),
    ADD CONSTRAINT ck_lct_no_tender CHECK (lct_txn_type NOT IN ('EXPIRE', 'CANCEL', 'DISCOUNT') OR lct_tender_id IS NULL);

ALTER TABLE sales.customers
    ADD COLUMN IF NOT EXISTS cus_wa_offers    boolean        NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS cus_wa_offers_on timestamptz(6) NULL,
    ADD COLUMN IF NOT EXISTS cus_wa_offers_by varchar(50)    NULL;
