-- Sales Order Management list (grid 201 MAIN LIST - SALE ORDER DESK): the Status word PART-BILLED becomes
-- PART-DELIVERED. The flag behind it means "some quantity delivered", by a challan or by a bill.
-- Only that one word in the text of one grid. No table, menu, right, filter or output column is changed.
-- Stops if grid 201 is not the one this was written for. Does nothing on a new database: the seed
-- Grid_Details.sql brings the same text. Safe to run twice.
SET LOCAL lock_timeout = '3s';

DO $$
DECLARE
    v_md5  text;
    v_name text;
    v_rows int;
BEGIN
    SELECT md5(grid_sql), grid_name INTO v_md5, v_name FROM fixed.grid_details WHERE grid_id = 201 FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE 'Grid 201 is not here yet: the seed brings it.';
        RETURN;
    END IF;
    IF v_name <> 'MAIN LIST - SALE ORDER DESK'
       OR v_md5 IS NULL OR v_md5 NOT IN ('44ee84289a49dcfe2c4116563d7da3aa', '6e69347f83c1de4391933eeeb4543215') THEN
        RAISE EXCEPTION 'Grid 201 is not the Sales Order Management list this change was written for (%, %). Nothing was changed.', v_name, v_md5;
    END IF;

    IF v_md5 = '44ee84289a49dcfe2c4116563d7da3aa' THEN
        UPDATE fixed.grid_details
           SET grid_sql = replace(grid_sql, 'THEN ''PART-BILLED''', 'THEN ''PART-DELIVERED'''),
               grid_modified_on = now(), grid_modified_by = 'migration 20270102180000'
         WHERE grid_id = 201;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        IF v_rows <> 1 OR (SELECT md5(grid_sql) FROM fixed.grid_details WHERE grid_id = 201) <> '6e69347f83c1de4391933eeeb4543215' THEN
            RAISE EXCEPTION 'The new SQL of grid 201 is not as tested. Nothing was changed.';
        END IF;
        RAISE NOTICE 'grid_details: % row changed', v_rows;
    END IF;
END $$;
