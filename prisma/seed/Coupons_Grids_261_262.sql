-- Coupons (menu 326) -- grids 261 MAIN LIST - COUPONS and 262 COUPONS - NUMBERS and the print purpose COUPON, the same rows
-- migration 20261225233000_coupons_step2_screen writes. A targeted seed, as Sales_Agents_Grid_260.sql is. Insert-only.
BEGIN;

INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(261, 'MAIN LIST - COUPONS',
 'Coupons master, menu 326, with the count of its numbers. Tokens: icompany_id, icoupon_state = RUNNING|INACTIVE|EXPIRED|DELETED|QUICK.',
 'lcb_name', 'Ascending', 'Desktop', true, false, 'system',
$g261$SELECT b.lcb_id, b.lcb_code, b.lcb_name,
       CASE WHEN p.prm_status = 'DRAFT'            THEN 'Draft'
            WHEN p.prm_status <> 'APPROVED'        THEN 'Stopped'
            WHEN b.lcb_valid_from > CURRENT_DATE   THEN 'Not started'
            WHEN b.lcb_valid_upto < CURRENT_DATE   THEN 'Ended'
            ELSE 'Active' END                          AS coupon_state,
       b.lcb_season,
       CASE b.lcb_give_by WHEN 'HAND' THEN 'By hand' WHEN 'BILL' THEN 'By the bill' WHEN 'BIRTHDAY' THEN 'Birthday'
                          WHEN 'WEDDING' THEN 'Wedding day' ELSE 'Quick coupon' END AS given_how,
       s.min_bill, s.gives,
       b.lcb_valid_from, b.lcb_valid_upto,
       n.made, n.given, n.used, n.blocked, n.open_now,
       b.lcb_printing_cost, b.lcb_remarks
  FROM sales.loyalty_coupon_batch b
  JOIN sales.promotion_scheme p ON p.prm_coupon_batch_id = b.lcb_id AND p.prm_is_deleted = b.lcb_is_deleted
 CROSS JOIN LATERAL (
       SELECT min(x.prs_exceeds) AS min_bill,
              string_agg(CASE x.prs_benefit WHEN 'DISC_AMT'  THEN 'Rs ' || trim_scale(x.prs_disc_amt)::text || ' off'
                                            WHEN 'DISC_PERC' THEN trim_scale(x.prs_disc_perc)::text || ' % off'
                                            WHEN 'FREE_ITEM' THEN 'Free item'
                                            ELSE 'Price Rs ' || trim_scale(x.prs_fixed_price)::text END,
                         ', ' ORDER BY x.prs_exceeds) AS gives
         FROM sales.promotion_scheme_slab x
        WHERE x.prs_prm_id = p.prm_id AND x.prs_is_deleted = p.prm_is_deleted) s
 CROSS JOIN LATERAL (
       SELECT count(*)                                                      AS made,
              count(*) FILTER (WHERE c.lcp_given_on IS NOT NULL)            AS given,
              count(*) FILTER (WHERE c.lcp_status IN ('REDEEMED','PARTIAL')) AS used,
              count(*) FILTER (WHERE c.lcp_status = 'BLOCKED')              AS blocked,
              count(*) FILTER (WHERE c.lcp_status = 'ISSUED' AND c.lcp_valid_upto >= CURRENT_DATE)               AS open_now
         FROM sales.loyalty_coupon c
        WHERE c.lcp_lcb_id = b.lcb_id AND c.lcp_is_deleted = b.lcb_is_deleted) n
 WHERE b.lcb_comp_id::text = 'icompany_id'
   AND b.lcb_value_type = 'SCHEME'
   AND ('icoupon_state' = 'QUICK') = (NOT b.lcb_is_transferable AND b.lcb_give_by IN ('QUICK', 'BIRTHDAY', 'WEDDING'))
   AND CASE 'icoupon_state'
            WHEN 'QUICK'    THEN NOT b.lcb_is_deleted
            WHEN 'DELETED'  THEN b.lcb_is_deleted
            WHEN 'INACTIVE' THEN NOT b.lcb_is_deleted AND p.prm_status IN ('SUSPENDED', 'CLOSED')
            WHEN 'EXPIRED'  THEN NOT b.lcb_is_deleted AND b.lcb_valid_upto < CURRENT_DATE
            ELSE NOT b.lcb_is_deleted AND p.prm_status IN ('DRAFT', 'APPROVED') AND b.lcb_valid_upto >= CURRENT_DATE END
 ORDER BY b.lcb_valid_from DESC, b.lcb_name$g261$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_is_deleted, grid_column_created_by)
SELECT v.id::uuid, 261, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.shown, v.shown, false, false, false, 'system'
  FROM (VALUES
         ('01a2129c-2610-7000-8000-000000261001', 1, 'ID', 'lcb_id', 'Text', 0.00, 'left', false)
        ,('01a2129c-2610-7000-8000-000000261002', 2, 'Code', 'lcb_code', 'Text', 9.00, 'left', true)
        ,('01a2129c-2610-7000-8000-000000261003', 3, 'Coupon', 'lcb_name', 'Text', 18.00, 'left', true)
        ,('01a2129c-2610-7000-8000-000000261004', 4, 'State', 'coupon_state', 'Text', 8.00, 'center', true)
        ,('01a2129c-2610-7000-8000-000000261005', 5, 'Season', 'lcb_season', 'Text', 11.00, 'left', true)
        ,('01a2129c-2610-7000-8000-000000261006', 6, 'Given', 'given_how', 'Text', 9.00, 'left', true)
        ,('01a2129c-2610-7000-8000-000000261007', 7, 'Min bill', 'min_bill', 'NumericTS', 8.00, 'right', true)
        ,('01a2129c-2610-7000-8000-000000261008', 8, 'Gives', 'gives', 'Text', 18.00, 'left', true)
        ,('01a2129c-2610-7000-8000-000000261009', 9, 'From', 'lcb_valid_from', 'Date', 8.00, 'center', true)
        ,('01a2129c-2610-7000-8000-000000261010', 10, 'Use up to', 'lcb_valid_upto', 'Date', 8.00, 'center', true)
        ,('01a2129c-2610-7000-8000-000000261011', 11, 'Made', 'made', 'Number', 6.00, 'right', true)
        ,('01a2129c-2610-7000-8000-000000261012', 12, 'Given Nos', 'given', 'Number', 6.00, 'right', true)
        ,('01a2129c-2610-7000-8000-000000261013', 13, 'Used', 'used', 'Number', 6.00, 'right', true)
        ,('01a2129c-2610-7000-8000-000000261014', 14, 'Blocked', 'blocked', 'Number', 6.00, 'right', true)
        ,('01a2129c-2610-7000-8000-000000261015', 15, 'Open', 'open_now', 'Number', 6.00, 'right', true)
        ,('01a2129c-2610-7000-8000-000000261016', 16, 'Printing cost', 'lcb_printing_cost', 'NumericTS', 0.00, 'right', false)
        ,('01a2129c-2610-7000-8000-000000261017', 17, 'Remarks', 'lcb_remarks', 'Text', 0.00, 'left', false)
       ) v(id, no, name, fld, typ, width, align, shown)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.grid_columns e WHERE e.grid_id = 261)
ON CONFLICT (grid_column_id) DO NOTHING;

INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(262, 'COUPONS - NUMBERS',
 'Numbers of one coupon (Coupons, menu 326). Tokens: icompany_id, icoupon_id, icoupon_show = statuses by comma, empty = all.',
 'lcp_serial_no', 'Ascending', 'Desktop', true, false, 'system',
$g262$SELECT c.lcp_id, c.lcp_serial_no, c.lcp_code,
       CASE WHEN c.lcp_status = 'MADE'                                            THEN 'Not given'
            WHEN c.lcp_status IN ('REDEEMED', 'PARTIAL')                          THEN 'Used'
            WHEN c.lcp_status = 'BLOCKED'                                         THEN 'Blocked'
            WHEN c.lcp_status = 'ISSUED' AND c.lcp_valid_upto < CURRENT_DATE      THEN 'Ended'
            WHEN c.lcp_status = 'ISSUED'                                          THEN 'Given'
            ELSE 'Ended' END                               AS coupon_state,
       cu.cus_name, cu.cus_phone1,
       c.lcp_given_on, c.lcp_valid_from, c.lcp_valid_upto,
       u.bill_no, u.used_on, u.discount,
       br.br_name, c.lcp_cancel_reason
  FROM sales.loyalty_coupon c
  LEFT JOIN sales.customers cu      ON cu.cus_id = c.lcp_cust_id
  LEFT JOIN public.branch_master br ON br.br_id = c.lcp_branch_id
  LEFT JOIN LATERAL (
       SELECT max(t.lct_src_doc_refno) AS bill_no, max(t.lct_txn_date) AS used_on, sum(t.lct_amount) AS discount
         FROM sales.loyalty_coupon_txn t
        WHERE t.lct_lcp_id = c.lcp_id AND t.lct_txn_type = 'DISCOUNT' AND t.lct_is_deleted = false
          AND c.lcp_status IN ('REDEEMED', 'PARTIAL')) u ON true
 WHERE c.lcp_lcb_id::text = 'icoupon_id'
   AND c.lcp_comp_id::text = 'icompany_id'
   AND c.lcp_is_deleted = false
   AND ('icoupon_show' = '' OR c.lcp_status = ANY (string_to_array('icoupon_show', ',')))
 ORDER BY c.lcp_serial_no$g262$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_is_deleted, grid_column_created_by)
SELECT v.id::uuid, 262, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.shown, v.shown, false, false, false, 'system'
  FROM (VALUES
         ('01a2129c-2620-7000-8000-000000262001', 1, 'ID', 'lcp_id', 'Text', 0.00, 'left', false)
        ,('01a2129c-2620-7000-8000-000000262002', 2, 'No', 'lcp_serial_no', 'Number', 0.00, 'right', false)
        ,('01a2129c-2620-7000-8000-000000262003', 3, 'Coupon No', 'lcp_code', 'Text', 14.00, 'left', true)
        ,('01a2129c-2620-7000-8000-000000262004', 4, 'Status', 'coupon_state', 'Text', 8.00, 'left', true)
        ,('01a2129c-2620-7000-8000-000000262005', 5, 'Customer', 'cus_name', 'Text', 13.00, 'left', true)
        ,('01a2129c-2620-7000-8000-000000262006', 6, 'Mobile', 'cus_phone1', 'Text', 8.00, 'left', true)
        ,('01a2129c-2620-7000-8000-000000262007', 7, 'Given on', 'lcp_given_on', 'Date', 7.00, 'center', true)
        ,('01a2129c-2620-7000-8000-000000262008', 8, 'Works from', 'lcp_valid_from', 'Date', 0.00, 'center', false)
        ,('01a2129c-2620-7000-8000-000000262009', 9, 'Use up to', 'lcp_valid_upto', 'Date', 7.00, 'center', true)
        ,('01a2129c-2620-7000-8000-000000262010', 10, 'Bill No', 'bill_no', 'Text', 9.00, 'left', true)
        ,('01a2129c-2620-7000-8000-000000262011', 11, 'Used on', 'used_on', 'Date', 7.00, 'center', true)
        ,('01a2129c-2620-7000-8000-000000262012', 12, 'Discount', 'discount', 'NumericTS', 7.00, 'right', true)
        ,('01a2129c-2620-7000-8000-000000262013', 13, 'Branch', 'br_name', 'Text', 10.00, 'left', true)
        ,('01a2129c-2620-7000-8000-000000262014', 14, 'Reason', 'lcp_cancel_reason', 'Text', 10.00, 'left', true)
       ) v(id, no, name, fld, typ, width, align, shown)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.grid_columns e WHERE e.grid_id = 262)
ON CONFLICT (grid_column_id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));

INSERT INTO public.print_purpose
       (ppo_id, ppo_company_id, ppo_code, ppo_name, ppo_src_module, ppo_doc_type, ppo_copy_count,
        ppo_copy_labels, ppo_allow_reprint, ppo_sort_order, ppo_notes, ppo_is_active, ppo_is_deleted)
SELECT '01a2129c-3260-7000-8000-000000000001'::uuid, NULL, 'COUPON', 'Coupon', 'SALES', 'COUPON', 1, 'NA', true, 160,
       'Coupons printed from the Coupons screen (menu 326), from no - to no. One coupon per page of the design.', true, false
 WHERE NOT EXISTS (SELECT 1 FROM public.print_purpose p
                    WHERE p.ppo_id = '01a2129c-3260-7000-8000-000000000001'::uuid
                       OR (p.ppo_company_id IS NULL AND lower(p.ppo_code::text) = 'coupon' AND p.ppo_is_deleted = false));

COMMIT;
