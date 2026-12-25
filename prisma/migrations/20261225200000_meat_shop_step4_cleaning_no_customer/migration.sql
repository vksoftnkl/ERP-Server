-- Meat shop pilot, step 4 "Cleaning" (plan rev 2, owner 25-12): a cleaning only turns birds into meat; the customer is named
-- on the bill or challan. Takes back the 4 columns 20261225190000 added to stock.stock_conversion (never used, never released);
-- their CHECK, foreign key and index go with them. The bird columns on stock_conversion_input stay.
-- Refuses when any of them holds a value. Re-running changes nothing.
SET LOCAL lock_timeout = '5s';

DO $drop$
DECLARE used boolean;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'stock.stock_conversion'::regclass AND attname = 'scv_goes_to' AND NOT attisdropped) THEN RETURN; END IF;
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM stock.stock_conversion WHERE num_nonnulls(scv_goes_to, scv_customer_id, scv_dc_id, scv_dc_acc_year) > 0)' INTO used;
    IF used THEN RAISE EXCEPTION 'Meat shop step 4: a conversion holds a customer or a challan. Nothing was changed.'; END IF;
    ALTER TABLE stock.stock_conversion
        DROP CONSTRAINT IF EXISTS ck_scv_goes_to,
        DROP COLUMN scv_goes_to, DROP COLUMN scv_customer_id, DROP COLUMN scv_dc_id, DROP COLUMN scv_dc_acc_year;
END $drop$;
