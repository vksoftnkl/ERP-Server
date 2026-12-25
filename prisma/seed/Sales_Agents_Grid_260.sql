-- Sales Agents (menu 325) -- grid 260 MAIN LIST - SALES AGENTS and the agent group "General", the same rows migration
-- 20261225130000_sales_agents_master writes. A targeted seed, as Purchase_Bill_Read_Grid_249.sql is. Insert-only.
BEGIN;

INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(260, 'MAIN LIST - SALES AGENTS',
 'Sales agents (sales.sale_agents + ledger) for the Sales Agents master, menu 325. iinactive = ''true'' shows switched-off ones.',
 'sa_name', 'Ascending', 'Desktop', true, false, 'system',
$g260$SELECT a.sa_id, a.sa_company_id, a.sa_code, a.sa_name, a.sa_alias, a.sa_mobile1, a.sa_mobile2,
       a.sa_city, a.sa_state, a.sa_pan_no, a.sa_gstin, a.sa_is_active, g.acc_group_name AS ledger_group
  FROM sales.sale_agents a
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = a.sa_id
  LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE a.sa_is_deleted = false
   AND a.sa_company_id::text = 'icompany_id'
   AND ('iinactive' = 'true' OR a.sa_is_active)
 ORDER BY a.sa_name$g260$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_is_deleted, grid_column_created_by)
SELECT v.id::uuid, 260, v.no, v.name, v.fld, CASE v.fld WHEN 'sa_is_active' THEN 'Boolean' ELSE 'Text' END, v.width, v.no, 'left', v.shown, v.shown AND v.fld <> 'sa_is_active',
       false, false, false, 'system'
  FROM (VALUES
        ('01a2129c-2600-7000-8000-000000260001', 1 , '#'       , 'sa_id'        , 0.00 , false)
       ,('01a2129c-2600-7000-8000-000000260002', 2 , 'Company' , 'sa_company_id', 0.00 , false)
       ,('01a2129c-2600-7000-8000-000000260003', 3 , 'Code'    , 'sa_code'      , 8.00 , true )
       ,('01a2129c-2600-7000-8000-000000260004', 4 , 'Name'    , 'sa_name'      , 22.00, true )
       ,('01a2129c-2600-7000-8000-000000260005', 5 , 'Alias'   , 'sa_alias'     , 0.00 , false)
       ,('01a2129c-2600-7000-8000-000000260006', 6 , 'Mobile'  , 'sa_mobile1'   , 11.00, true )
       ,('01a2129c-2600-7000-8000-000000260007', 7 , 'Mobile 2', 'sa_mobile2'   , 0.00 , false)
       ,('01a2129c-2600-7000-8000-000000260008', 8 , 'City'    , 'sa_city'      , 11.00, true )
       ,('01a2129c-2600-7000-8000-000000260009', 9 , 'State'   , 'sa_state'     , 10.00, true )
       ,('01a2129c-2600-7000-8000-000000260010', 10, 'PAN'     , 'sa_pan_no'    , 9.00 , true )
       ,('01a2129c-2600-7000-8000-000000260011', 11, 'GSTIN'   , 'sa_gstin'     , 12.00, true )
       ,('01a2129c-2600-7000-8000-000000260012', 12, 'Active'  , 'sa_is_active' , 5.00 , true )
       ,('01a2129c-2600-7000-8000-000000260013', 13, 'Group'   , 'ledger_group' , 10.00, true )
       ) v(id, no, name, fld, width, shown)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.grid_columns e WHERE e.grid_id = 260)
ON CONFLICT (grid_column_id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));

INSERT INTO sales.sale_agent_groups (sa_grp_id, sa_grp_name, sa_grp_code, sa_grp_pos, sa_grp_desc, sa_grp_created_by)
VALUES ('01a2129c-6070-7000-8000-000000000001', 'General', 'GEN', 0, 'The group of an agent saved without one.',
        '00000000-0000-0000-0000-000000000000')
ON CONFLICT (sa_grp_id) DO NOTHING;

COMMIT;
