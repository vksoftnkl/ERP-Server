-- Quotation list (grid 83 TXN MAIN LIST - QUOTATION), two corrections:
--   1  deleted quotations are left out of the list (they showed as DRAFT)
--   2  the Total column is searchable, as on the Sales Order list (grid 87)
-- Only the text of one grid and one flag. No table, menu, right or output column is changed.
-- Stops if grid 83 is not the one this was written for. Does nothing on a new database: the seeds
-- Grid_Details.sql and Grid_Columns.sql bring the same values. Safe to run twice.
SET LOCAL lock_timeout = '3s';

DO $$
DECLARE
    v_md5  text;
    v_name text;
    v_rows int;
BEGIN
    SELECT md5(grid_sql), grid_name INTO v_md5, v_name FROM fixed.grid_details WHERE grid_id = 83 FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE 'Grid 83 is not here yet: the seeds bring it.';
        RETURN;
    END IF;
    IF v_name <> 'TXN MAIN LIST - QUOTATION'
       OR v_md5 IS NULL OR v_md5 NOT IN ('ce79d15a80f914a5dc369ba46a4cad32', '07e108895d5c22bcdc2020e0d20ef679') THEN
        RAISE EXCEPTION 'Grid 83 is not the Quotation list this change was written for (%, %). Nothing was changed.', v_name, v_md5;
    END IF;

    SELECT count(*) INTO v_rows FROM fixed.grid_columns
     WHERE grid_id = 83 AND grid_column_id = '019fb17c-e1a3-7030-898d-5d11ef42e80a'
       AND grid_column_sql_field_name = 'sq_quote_amt' AND NOT grid_column_is_deleted;
    IF v_rows <> 1 THEN
        RAISE EXCEPTION 'The Total column of grid 83 is not as expected. Nothing was changed.';
    END IF;

    IF v_md5 = 'ce79d15a80f914a5dc369ba46a4cad32' THEN
        UPDATE fixed.grid_details
           SET grid_sql = replace(grid_sql,
                   E'\n  AND q.sq_acc_year   = ''iacc_year''\n',
                   E'\n  AND q.sq_acc_year   = ''iacc_year''\n  AND NOT q.sq_is_deleted\n'),
               grid_modified_on = now(), grid_modified_by = 'migration 20270102160000'
         WHERE grid_id = 83;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        IF v_rows <> 1 OR (SELECT md5(grid_sql) FROM fixed.grid_details WHERE grid_id = 83)
                          <> '07e108895d5c22bcdc2020e0d20ef679' THEN
            RAISE EXCEPTION 'The new SQL of grid 83 is not as tested. Nothing was changed.';
        END IF;
        RAISE NOTICE 'grid_details: % row changed', v_rows;
    END IF;

    UPDATE fixed.grid_columns
       SET grid_column_filter = true,
           grid_column_modified_on = now(), grid_column_modified_by = 'migration 20270102160000'
     WHERE grid_id = 83 AND grid_column_id = '019fb17c-e1a3-7030-898d-5d11ef42e80a'
       AND NOT grid_column_filter;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    RAISE NOTICE 'grid_columns: % row changed', v_rows;
END $$;
