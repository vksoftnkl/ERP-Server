-- Coupons list (grid 261): "Open" counts only coupons a customer can still use, not the ones whose last date is over.
SET LOCAL lock_timeout = '5s';
UPDATE fixed.grid_details
   SET grid_sql = replace(grid_sql, 'FILTER (WHERE c.lcp_status = ''ISSUED'')', 'FILTER (WHERE c.lcp_status = ''ISSUED'' AND c.lcp_valid_upto >= CURRENT_DATE)')
 WHERE grid_id = 261;
