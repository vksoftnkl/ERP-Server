-- Coupons numbers list (grid 262): widths that show the branch and the reason without scrolling.
SET LOCAL lock_timeout = '5s';
UPDATE fixed.grid_columns g
   SET grid_column_width = v.w
  FROM (VALUES ('lcp_code', 14), ('coupon_state', 8), ('cus_name', 13), ('cus_phone1', 8), ('lcp_given_on', 7), ('lcp_valid_upto', 7), ('bill_no', 9), ('used_on', 7), ('discount', 7), ('br_name', 10), ('lcp_cancel_reason', 10)) v(f, w)
 WHERE g.grid_id = 262 AND g.grid_column_sql_field_name = v.f;
