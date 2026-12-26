-- Salesman Commission Schemes (menu 332) -- grid 263, the same rows migration 20261226180000_salesman_comm_scheme writes. Insert-only.
BEGIN;

INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(263, 'MAIN LIST - SALESMAN COMMISSION SCHEMES',
 'Salesman Commission Schemes master, menu 332. Tokens: icompany_id, ischeme_state = RUNNING|INACTIVE|EXPIRED|DELETED.',
 'csc_name', 'Ascending', 'Desktop', true, false, 'system',
$g263$SELECT s.csc_id, s.csc_name, c.comp_name,
       CASE s.csc_based_on WHEN 'ITEM' THEN 'Item' WHEN 'BRAND' THEN 'Brand' WHEN 'GROUP' THEN 'Group'
                           WHEN 'SECTION' THEN 'Section' ELSE 'All Items' END AS based_on,
       m.salesmen, s.csc_from, s.csc_to, r.row_count,
       CASE WHEN NOT s.csc_is_manual_group THEN ''
            WHEN g.group_count = 1 THEN '1 group'
            ELSE g.group_count::text || ' groups' END AS manual_group,
       s.csc_is_active, r.targets
  FROM sales.salesman_comm_scheme s
  JOIN public.companys c ON c.comp_id = s.csc_company_id
 CROSS JOIN LATERAL (
       SELECT string_agg(e.emp_name, ', ' ORDER BY x.cse_slno) AS salesmen
         FROM sales.salesman_comm_scheme_emp x
         JOIN public.employee_master e ON e.emp_id = x.cse_emp_id
        WHERE x.cse_scheme_id = s.csc_id
          AND (x.cse_is_deleted = false OR (s.csc_is_deleted AND x.cse_modified_on = s.csc_modified_on))) m
 CROSS JOIN LATERAL (
       SELECT count(*) AS group_count
         FROM sales.salesman_comm_scheme_group x
        WHERE x.csg_scheme_id = s.csc_id
          AND (x.csg_is_deleted = false OR (s.csc_is_deleted AND x.csg_modified_on = s.csc_modified_on))) g
 CROSS JOIN LATERAL (
       SELECT count(*) AS row_count,
              string_agg(DISTINCT COALESCE(i.item_name_en, b.brand_name, sec.sec_name, itg.itg_name), ', ') AS targets
         FROM sales.salesman_comm_scheme_item x
         LEFT JOIN inventory.item_master i           ON i.item_id = x.csi_item_id
         LEFT JOIN inventory.item_brand_master b     ON b.brand_id = x.csi_brand_id
         LEFT JOIN inventory.item_section_master sec ON sec.sec_id = x.csi_section_id
         LEFT JOIN inventory.item_group_master itg   ON itg.itg_id = x.csi_item_group_id
        WHERE x.csi_scheme_id = s.csc_id
          AND (x.csi_is_deleted = false OR (s.csc_is_deleted AND x.csi_modified_on = s.csc_modified_on))) r
 WHERE s.csc_company_id::text = 'icompany_id'
   AND CASE 'ischeme_state'
            WHEN 'DELETED'  THEN s.csc_is_deleted
            WHEN 'INACTIVE' THEN NOT s.csc_is_deleted AND NOT s.csc_is_active
            WHEN 'EXPIRED'  THEN NOT s.csc_is_deleted AND s.csc_is_active AND s.csc_to < CURRENT_DATE
            ELSE NOT s.csc_is_deleted AND s.csc_is_active AND s.csc_to >= CURRENT_DATE END
 ORDER BY s.csc_name, s.csc_from$g263$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_is_deleted, grid_column_created_by)
SELECT v.id::uuid, 263, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.width > 0, v.search, false, false, false, 'system'
  FROM (VALUES
         ('01a2129c-2630-7000-8000-000000263001', 1 , 'ID'          , 'csc_id'       , 'Text'   , 0.00 , 'left'  , false)
        ,('01a2129c-2630-7000-8000-000000263002', 2 , 'Scheme'      , 'csc_name'     , 'Text'   , 19.00, 'left'  , true )
        ,('01a2129c-2630-7000-8000-000000263003', 3 , 'Company'     , 'comp_name'    , 'Text'   , 13.00, 'left'  , true )
        ,('01a2129c-2630-7000-8000-000000263004', 4 , 'Based on'    , 'based_on'     , 'Text'   , 8.00 , 'left'  , true )
        ,('01a2129c-2630-7000-8000-000000263005', 5 , 'Salesmen'    , 'salesmen'     , 'Text'   , 23.00, 'left'  , true )
        ,('01a2129c-2630-7000-8000-000000263006', 6 , 'From'        , 'csc_from'     , 'Date'   , 8.00 , 'center', false)
        ,('01a2129c-2630-7000-8000-000000263007', 7 , 'To'          , 'csc_to'       , 'Date'   , 8.00 , 'center', false)
        ,('01a2129c-2630-7000-8000-000000263008', 8 , 'Rows'        , 'row_count'    , 'Number' , 4.00 , 'right' , false)
        ,('01a2129c-2630-7000-8000-000000263009', 9 , 'Manual group', 'manual_group' , 'Text'   , 9.00 , 'left'  , false)
        ,('01a2129c-2630-7000-8000-000000263010', 10, 'Active'      , 'csc_is_active', 'Boolean', 8.00 , 'left'  , false)
        ,('01a2129c-2630-7000-8000-000000263011', 11, 'Items'       , 'targets'      , 'Text'   , 0.00 , 'left'  , true )
       ) v(id, no, name, fld, typ, width, align, search)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.grid_columns e WHERE e.grid_id = 263)
ON CONFLICT (grid_column_id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details), (SELECT last_value FROM fixed.grid_details_grid_id_seq)));

COMMIT;
