-- Meat shop pilot, step 4 "Cleaning" (plan-meat-shop-step4-cleaning-2026-12-25.md): live birds become meat on a Stock Conversion (menu 43).
--  1 · stock.stock_conversion: who the meat is for (COUNTER / CUSTOMER + the customer) and the delivery challan it went on.
--      The challan has no foreign key, as scv_out_svh_id: rows may reach the cloud in either order.
--  2 · stock.stock_conversion_input: birds cleaned, and the kg a bird offered from the last receipt.
--  All NULL on every other conversion. Both parents are LIST-partitioned by accounting year: every year gets them.
--  Nullable columns, no default: catalog only, no row rewritten. No table, function or trigger. Re-running changes nothing.
SET LOCAL lock_timeout = '5s';

ALTER TABLE stock.stock_conversion
    ADD COLUMN IF NOT EXISTS scv_goes_to     varchar(10) NULL,
    ADD COLUMN IF NOT EXISTS scv_customer_id uuid        NULL,
    ADD COLUMN IF NOT EXISTS scv_dc_id       uuid        NULL,
    ADD COLUMN IF NOT EXISTS scv_dc_acc_year char(9)     NULL;

ALTER TABLE stock.stock_conversion_input
    ADD COLUMN IF NOT EXISTS scvn_count         integer       NULL,
    ADD COLUMN IF NOT EXISTS scvn_qty_per_count numeric(18,6) NULL;

DO $ck$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'stock.stock_conversion'::regclass AND conname = 'fk_scv_customer') THEN
        ALTER TABLE stock.stock_conversion ADD CONSTRAINT fk_scv_customer
            FOREIGN KEY (scv_customer_id) REFERENCES sales.customers (cus_id) ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'stock.stock_conversion'::regclass AND conname = 'ck_scv_goes_to') THEN
        ALTER TABLE stock.stock_conversion ADD CONSTRAINT ck_scv_goes_to CHECK (
            COALESCE(scv_goes_to, 'NONE') IN ('NONE', 'COUNTER', 'CUSTOMER')
            AND (COALESCE(scv_goes_to, 'NONE') = 'CUSTOMER') = (scv_customer_id IS NOT NULL)
            AND num_nonnulls(scv_dc_id, scv_dc_acc_year) IN (0, 2)
            AND (scv_dc_id IS NULL OR scv_customer_id IS NOT NULL));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'stock.stock_conversion_input'::regclass AND conname = 'ck_scvn_count') THEN
        ALTER TABLE stock.stock_conversion_input ADD CONSTRAINT ck_scvn_count CHECK (
            (scvn_count IS NULL OR scvn_count > 0)
            AND (scvn_qty_per_count IS NULL OR (scvn_qty_per_count > 0 AND scvn_count IS NOT NULL)));
    END IF;
END $ck$;

-- a challan's cleanings (its post, cancel and delete look them up)
CREATE INDEX IF NOT EXISTS ix_scv_dc ON stock.stock_conversion (scv_dc_id, scv_dc_acc_year)
    WHERE scv_dc_id IS NOT NULL AND scv_is_deleted = false;
