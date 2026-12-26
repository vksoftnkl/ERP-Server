-- Coupons list (menu 326, grid 261): the coupons NexERP makes itself (Quick Coupon, birthday, wedding day) are left out
-- and shown only with the new state QUICK ("Show Quick" on the list). One row per amount and min bill would bury the
-- shop's own coupons. Same mark as isMadeByNexErp in coupon.utils.ts. No table, column or data row changes.
-- Safe to run twice. Seed: prisma/seed/Coupons_Grids_261_262.sql.
DO $$
DECLARE n int;
BEGIN
    UPDATE fixed.grid_details
       SET grid_sql = replace(grid_sql,
             $a$   AND CASE 'icoupon_state'$a$,
             $a$   AND ('icoupon_state' = 'QUICK') = (NOT b.lcb_is_transferable AND b.lcb_give_by IN ('QUICK', 'BIRTHDAY', 'WEDDING'))
   AND CASE 'icoupon_state'
            WHEN 'QUICK'    THEN NOT b.lcb_is_deleted$a$),
           grid_description = replace(grid_description, 'RUNNING|INACTIVE|EXPIRED|DELETED', 'RUNNING|INACTIVE|EXPIRED|DELETED|QUICK')
     WHERE grid_id = 261 AND grid_name = 'MAIN LIST - COUPONS'
       AND grid_sql NOT LIKE $b$%'icoupon_state' = 'QUICK'%$b$;
    GET DIAGNOSTICS n = ROW_COUNT;
    IF NOT EXISTS (SELECT 1 FROM fixed.grid_details WHERE grid_id = 261 AND grid_sql LIKE $b$%'icoupon_state' = 'QUICK'%$b$)
       AND EXISTS (SELECT 1 FROM fixed.grid_details WHERE grid_id = 261) THEN
        RAISE EXCEPTION 'Grid 261 is not the Coupons list this change was written for (% rows changed).', n;
    END IF;
END $$;
