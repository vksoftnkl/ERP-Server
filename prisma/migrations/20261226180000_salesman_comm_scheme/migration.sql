-- Salesman Commission, step 2: the scheme (plan-salesman-commission-2026-12-26.md, sections 5.1, 5.3, 5.4, 7).
--  1 · sales.salesman_comm_scheme (csc_), _emp (cse_), _group (csg_), _item (csi_). All MASTER, written at head office.
--      uuidv7 ids. Every CHECK looks at one row only and nothing is UNIQUE, so two servers can never stop a sync. Name taken,
--      same salesman twice, overlapping slabs and two clashing schemes (D9) are checked by the server.
--  2 · the usual two sync triggers and the pending index on these four tables only. sync_install_triggers() is not called: it
--      would lock every table of the database (546 triggers) while people bill.
--  3 · menu 332 "Salesman Commission Schemes" under 17 Sales Masters. No user_menus rows: the admin ticks them.
--  4 · grid 263 MAIN LIST - SALESMAN COMMISSION SCHEMES.
--  5 · ui_tables 110-113 and their columns 3137-3160: the four tables of the entry screen. Widths = the pictures', in percent.
--  6 · history screen 175 and the table register rows 640-643.
--  7 · the links to company, employee, item, brand, section, group and unit. LAST on purpose: each one stops writing (not reading)
--      on that master until the commit.
-- Seeds: Menu_Master.sql, Ui_Tables.sql, Ui_Table_Columns.sql, Audit_Screen.sql, Db_Table_Master.sql, Salesman_Comm_Grid_263.sql.
-- An id held by something else stops the migration. Re-running changes nothing. No function, no trigger of our own.
SET LOCAL lock_timeout = '2s';

DO $$
DECLARE v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('menu %s is "%s"', menu_id, menu_name) AS x FROM fixed.menu_master
         WHERE (menu_id = 332) <> (menu_name = 'Salesman Commission Schemes')
        UNION ALL
        SELECT format('grid %s is "%s"', grid_id, grid_name) FROM fixed.grid_details
         WHERE (grid_id = 263) <> (grid_name = 'MAIN LIST - SALESMAN COMMISSION SCHEMES')
        UNION ALL
        SELECT format('ui_table %s is "%s"', ui_tbl_id, ui_tbl_name) FROM fixed.ui_tables
         WHERE (ui_tbl_id BETWEEN 110 AND 113) <> (COALESCE(ui_tbl_name, '') LIKE 'SALESMAN COMMISSION SCHEME - %')
        UNION ALL
        SELECT format('ui_table_column %s is on table %s', ui_tbl_clm_id, ui_tbl_clm_table_id) FROM fixed.ui_table_columns
         WHERE ui_tbl_clm_id BETWEEN 3137 AND 3160 AND COALESCE(ui_tbl_clm_table_id, 0) NOT BETWEEN 110 AND 113
        UNION ALL
        SELECT format('history screen %s is "%s"', screen_id, screen_name) FROM audit.audit_screen
         WHERE (screen_id = 175) <> (lower(screen_name) = 'salesman commission scheme')
        UNION ALL
        SELECT format('table register %s is %s', dtm_id, dtm_table) FROM public.db_table_master
         WHERE (dtm_id BETWEEN 640 AND 643) <> (dtm_schema = 'sales' AND dtm_table LIKE 'salesman\_comm\_scheme%')
    ) c;
    IF v IS NOT NULL THEN
        RAISE EXCEPTION 'Salesman Commission step 2: %. Take free ids here and in the seed files. Nothing was changed.', v;
    END IF;
END $$;

-- 1
CREATE TABLE IF NOT EXISTS sales.salesman_comm_scheme (
    csc_id              uuid           NOT NULL DEFAULT uuidv7(),
    csc_company_id      uuid           NOT NULL,
    csc_tenant_id       uuid           NULL,
    csc_name            varchar(100)   NOT NULL,
    csc_from            date           NOT NULL,
    csc_to              date           NOT NULL,
    csc_based_on        varchar(10)    NOT NULL,
    csc_is_manual_group boolean        NOT NULL DEFAULT false,
    csc_is_active       boolean        NOT NULL DEFAULT true,
    csc_is_deleted      boolean        NOT NULL DEFAULT false,
    csc_sync_date       timestamptz(6) NULL,
    csc_created_on      timestamptz(6) NOT NULL DEFAULT now(),
    csc_created_by      varchar(50)    NOT NULL,
    csc_modified_on     timestamptz(6) NULL,
    csc_modified_by     varchar(50)    NULL,
    CONSTRAINT pk_salesman_comm_scheme PRIMARY KEY (csc_id),
    CONSTRAINT ck_csc_dates CHECK (csc_to >= csc_from),
    CONSTRAINT ck_csc_based_on CHECK (csc_based_on IN ('ITEM', 'BRAND', 'GROUP', 'SECTION', 'ALL')),
    CONSTRAINT ck_csc_manual_group CHECK (NOT csc_is_manual_group OR csc_based_on <> 'ALL')
);

CREATE TABLE IF NOT EXISTS sales.salesman_comm_scheme_emp (
    cse_id          uuid           NOT NULL DEFAULT uuidv7(),
    cse_scheme_id   uuid           NOT NULL,
    cse_slno        integer        NOT NULL,
    cse_emp_id      uuid           NOT NULL,
    cse_is_active   boolean        NOT NULL DEFAULT true,
    cse_is_deleted  boolean        NOT NULL DEFAULT false,
    cse_sync_date   timestamptz(6) NULL,
    cse_created_on  timestamptz(6) NOT NULL DEFAULT now(),
    cse_created_by  varchar(50)    NOT NULL,
    cse_modified_on timestamptz(6) NULL,
    cse_modified_by varchar(50)    NULL,
    CONSTRAINT pk_salesman_comm_scheme_emp PRIMARY KEY (cse_id),
    CONSTRAINT fk_cse_scheme FOREIGN KEY (cse_scheme_id) REFERENCES sales.salesman_comm_scheme (csc_id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sales.salesman_comm_scheme_group (
    csg_id          uuid           NOT NULL DEFAULT uuidv7(),
    csg_scheme_id   uuid           NOT NULL,
    csg_slno        integer        NOT NULL,
    csg_name        varchar(100)   NOT NULL,
    csg_target_qty  numeric(18,3)  NOT NULL,
    csg_commission  numeric(18,2)  NOT NULL,
    csg_is_active   boolean        NOT NULL DEFAULT true,
    csg_is_deleted  boolean        NOT NULL DEFAULT false,
    csg_sync_date   timestamptz(6) NULL,
    csg_created_on  timestamptz(6) NOT NULL DEFAULT now(),
    csg_created_by  varchar(50)    NOT NULL,
    csg_modified_on timestamptz(6) NULL,
    csg_modified_by varchar(50)    NULL,
    CONSTRAINT pk_salesman_comm_scheme_group PRIMARY KEY (csg_id),
    CONSTRAINT fk_csg_scheme FOREIGN KEY (csg_scheme_id) REFERENCES sales.salesman_comm_scheme (csc_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_csg_target_qty CHECK (csg_target_qty > 0),
    CONSTRAINT ck_csg_commission CHECK (csg_commission >= 0)
);

CREATE TABLE IF NOT EXISTS sales.salesman_comm_scheme_item (
    csi_id            uuid           NOT NULL DEFAULT uuidv7(),
    csi_scheme_id     uuid           NOT NULL,
    csi_group_id      uuid           NULL,
    csi_slno          integer        NOT NULL,
    csi_item_id       uuid           NULL,
    csi_brand_id      uuid           NULL,
    csi_section_id    uuid           NULL,
    csi_item_group_id uuid           NULL,
    csi_item_unit_id  uuid           NULL,
    csi_from          numeric(18,3)  NOT NULL DEFAULT 0,
    csi_to            numeric(18,3)  NULL,
    csi_target_type   varchar(10)    NULL,
    csi_comm_type     varchar(10)    NULL,
    csi_commission    numeric(18,4)  NOT NULL DEFAULT 0,
    csi_is_active     boolean        NOT NULL DEFAULT true,
    csi_is_deleted    boolean        NOT NULL DEFAULT false,
    csi_sync_date     timestamptz(6) NULL,
    csi_created_on    timestamptz(6) NOT NULL DEFAULT now(),
    csi_created_by    varchar(50)    NOT NULL,
    csi_modified_on   timestamptz(6) NULL,
    csi_modified_by   varchar(50)    NULL,
    CONSTRAINT pk_salesman_comm_scheme_item PRIMARY KEY (csi_id),
    CONSTRAINT fk_csi_scheme FOREIGN KEY (csi_scheme_id) REFERENCES sales.salesman_comm_scheme (csc_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_csi_group FOREIGN KEY (csi_group_id) REFERENCES sales.salesman_comm_scheme_group (csg_id) ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT ck_csi_one_target CHECK (num_nonnulls(csi_item_id, csi_brand_id, csi_section_id, csi_item_group_id) <= 1),
    CONSTRAINT ck_csi_unit CHECK (csi_item_unit_id IS NULL OR csi_item_id IS NOT NULL),
    CONSTRAINT ck_csi_from CHECK (csi_from >= 0),
    CONSTRAINT ck_csi_to CHECK (csi_to IS NULL OR csi_to > csi_from),
    CONSTRAINT ck_csi_target_type CHECK (csi_target_type IS NULL OR csi_target_type IN ('QTY', 'AMOUNT', 'PROFIT')),
    CONSTRAINT ck_csi_comm_type CHECK (csi_comm_type IS NULL OR csi_comm_type IN ('PERCENT', 'AMOUNT')),
    CONSTRAINT ck_csi_types_needed CHECK (csi_group_id IS NOT NULL OR (csi_target_type IS NOT NULL AND csi_comm_type IS NOT NULL)),
    CONSTRAINT ck_csi_commission CHECK (csi_commission >= 0 AND (csi_comm_type IS DISTINCT FROM 'PERCENT' OR csi_commission <= 100))
);

CREATE INDEX IF NOT EXISTS ix_csc_company_dates ON sales.salesman_comm_scheme (csc_company_id, csc_from, csc_to) WHERE csc_is_deleted = false;
CREATE INDEX IF NOT EXISTS ix_cse_scheme     ON sales.salesman_comm_scheme_emp (cse_scheme_id);
CREATE INDEX IF NOT EXISTS ix_cse_emp        ON sales.salesman_comm_scheme_emp (cse_emp_id);
CREATE INDEX IF NOT EXISTS ix_csg_scheme     ON sales.salesman_comm_scheme_group (csg_scheme_id);
CREATE INDEX IF NOT EXISTS ix_csi_scheme     ON sales.salesman_comm_scheme_item (csi_scheme_id, csi_slno);
CREATE INDEX IF NOT EXISTS ix_csi_group      ON sales.salesman_comm_scheme_item (csi_group_id);
CREATE INDEX IF NOT EXISTS ix_csi_item       ON sales.salesman_comm_scheme_item (csi_item_id)       WHERE csi_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_csi_brand      ON sales.salesman_comm_scheme_item (csi_brand_id)      WHERE csi_brand_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_csi_section    ON sales.salesman_comm_scheme_item (csi_section_id)    WHERE csi_section_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_csi_item_group ON sales.salesman_comm_scheme_item (csi_item_group_id) WHERE csi_item_group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_csi_item_unit  ON sales.salesman_comm_scheme_item (csi_item_unit_id)  WHERE csi_item_unit_id IS NOT NULL;

-- 2
DO $sync$
DECLARE r record;
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'Salesman Commission step 2: sync functions absent, sync triggers skipped';
        RETURN;
    END IF;
    FOR r IN SELECT * FROM (VALUES ('salesman_comm_scheme', 'csc_'), ('salesman_comm_scheme_emp', 'cse_'),
                                   ('salesman_comm_scheme_group', 'csg_'), ('salesman_comm_scheme_item', 'csi_')) v(tbl, p) LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON sales.%I FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty(%L)',
                       r.tbl, r.p || 'sync_date');
        EXECUTE format('CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON sales.%I FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete(%L, %L, %L)',
                       r.tbl, 'sales', r.tbl, r.p || 'id');
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON sales.%I (%I) WHERE %I IS NULL',
                       'ix_sync_pending_' || r.tbl, r.tbl, r.p || 'id', r.p || 'sync_date');
    END LOOP;
END $sync$;

-- 3 (a new database has no menu 17 yet: Menu_Master.sql brings both)
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_visiblity, menu_position, menu_is_active, menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 332, 17, 'Salesman Commission Schemes', true, 90.00, true, false, '{VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 17)
ON CONFLICT (menu_id) DO NOTHING;

-- 4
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

-- 5
INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES (110, 'SALESMAN COMMISSION SCHEME - SALESMEN',   true, 'Desktop', true, false, 'system'),
       (111, 'SALESMAN COMMISSION SCHEME - ROWS',       true, 'Desktop', true, false, 'system'),
       (112, 'SALESMAN COMMISSION SCHEME - GROUPS',     true, 'Desktop', true, false, 'system'),
       (113, 'SALESMAN COMMISSION SCHEME - GROUP ROWS', true, 'Desktop', true, false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width, ui_tbl_clm_column_visibility,
        ui_tbl_clm_column_focus, ui_tbl_clm_column_position, ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, v.tbl, v.no, v.name, v.width, v.width > 0, v.focus, v.no::integer, false, true, false, 'system'
  FROM (VALUES
         (3137::bigint, 110::bigint, 0::bigint, '#', 6.45::numeric, false)
        ,(3138, 110, 1, 'Salesman', 48.39, true)
        ,(3139, 110, 2, 'Code', 16.13, false)
        ,(3140, 110, 3, 'Branch', 29.03, false)
        ,(3141, 110, 4, 'EmpId', 0.00, false)
        ,(3142, 111, 0, '#', 2.70, false)
        ,(3143, 111, 1, 'Item', 25.68, true)
        ,(3144, 111, 2, 'UOM', 6.76, true)
        ,(3145, 111, 3, 'Start', 9.46, true)
        ,(3146, 111, 4, 'End', 9.46, true)
        ,(3147, 111, 5, 'Target type', 11.49, true)
        ,(3148, 111, 6, 'Commission', 9.46, true)
        ,(3149, 111, 7, 'Commission type', 24.99, true)
        ,(3150, 111, 8, 'TargetId', 0.00, false)
        ,(3151, 111, 9, 'ItemUnitId', 0.00, false)
        ,(3152, 112, 0, '#', 5.71, false)
        ,(3153, 112, 1, 'Group name', 45.72, true)
        ,(3154, 112, 2, 'Target qty', 21.43, true)
        ,(3155, 112, 3, 'Commission ₹', 27.14, true)
        ,(3156, 113, 0, '#', 5.41, false)
        ,(3157, 113, 1, 'Item', 75.67, true)
        ,(3158, 113, 2, 'UOM', 18.92, true)
        ,(3159, 113, 3, 'TargetId', 0.00, false)
        ,(3160, 113, 4, 'ItemUnitId', 0.00, false)
       ) v(id, tbl, no, name, width, focus)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e WHERE e.ui_tbl_clm_table_id = v.tbl)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

-- 6
INSERT INTO audit.audit_screen (screen_id, screen_name, screen_type, screen_module, screen_status)
SELECT 175, 'Salesman Commission Scheme', 'master', 'SALES', true
 WHERE NOT EXISTS (SELECT 1 FROM audit.audit_screen WHERE screen_id = 175 OR lower(screen_name) = 'salesman commission scheme');

INSERT INTO public.db_table_master
       (dtm_id, dtm_schema, dtm_table, dtm_parent_id, dtm_name, dtm_kind, dtm_module, dtm_col_prefix, dtm_sync_col, dtm_menu_id, dtm_write_mode, dtm_description)
SELECT v.id, 'sales', v.tbl, v.parent, v.name, 'MASTER', 'SALES', v.p, v.p || 'sync_date',
       (SELECT menu_id FROM fixed.menu_master WHERE menu_id = 332), 'EDITABLE', v.descr
  FROM (VALUES
         (640, 'salesman_comm_scheme', NULL::integer, 'Salesman Commission Scheme', 'csc_', 'What salesmen earn in a month: name, dates, based on item / brand / group / section / all. Written at head office.')
        ,(641, 'salesman_comm_scheme_emp', 640, 'Salesman Commission Scheme Salesman', 'cse_', 'Who the scheme pays.')
        ,(642, 'salesman_comm_scheme_group', 640, 'Salesman Commission Scheme Group', 'csg_', 'A manual group: one target qty, one fixed amount for the month.')
        ,(643, 'salesman_comm_scheme_item', 640, 'Salesman Commission Scheme Row', 'csi_', 'One slab of one target, or one line of a manual group.')
       ) v(id, tbl, parent, name, p, descr)
ON CONFLICT (dtm_id) DO NOTHING;

-- The sequences go past the pinned ids, never back.
SELECT setval('fixed.menu_master_menu_id_seq', GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master), (SELECT last_value FROM fixed.menu_master_menu_id_seq)), true);
SELECT setval('fixed.ui_tables_ui_tbl_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_id), 1) FROM fixed.ui_tables), (SELECT last_value FROM fixed.ui_tables_ui_tbl_id_seq)), true);
SELECT setval('fixed.ui_table_columns_ui_tbl_clm_id_seq', GREATEST((SELECT COALESCE(max(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns), (SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq)), true);
SELECT setval('audit.audit_screen_screen_id_seq', GREATEST((SELECT COALESCE(max(screen_id), 1) FROM audit.audit_screen), (SELECT last_value FROM audit.audit_screen_screen_id_seq)), true);

-- 7
DO $fk$
DECLARE r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('salesman_comm_scheme',      'fk_csc_company',    'csc_company_id',    'public.companys (comp_id) ON UPDATE CASCADE'),
        ('salesman_comm_scheme_emp',  'fk_cse_emp',        'cse_emp_id',        'public.employee_master (emp_id) ON UPDATE CASCADE'),
        ('salesman_comm_scheme_item', 'fk_csi_item',       'csi_item_id',       'inventory.item_master (item_id)'),
        ('salesman_comm_scheme_item', 'fk_csi_brand',      'csi_brand_id',      'inventory.item_brand_master (brand_id)'),
        ('salesman_comm_scheme_item', 'fk_csi_section',    'csi_section_id',    'inventory.item_section_master (sec_id)'),
        ('salesman_comm_scheme_item', 'fk_csi_item_group', 'csi_item_group_id', 'inventory.item_group_master (itg_id)'),
        ('salesman_comm_scheme_item', 'fk_csi_item_unit',  'csi_item_unit_id',  'inventory.item_unit_conversion (iuc_id) ON UPDATE CASCADE')
      ) v(tbl, con, col, target) LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = r.con AND conrelid = format('sales.%I', r.tbl)::regclass) THEN
            EXECUTE format('ALTER TABLE sales.%I ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s ON DELETE RESTRICT', r.tbl, r.con, r.col, r.target);
        END IF;
    END LOOP;
END $fk$;
