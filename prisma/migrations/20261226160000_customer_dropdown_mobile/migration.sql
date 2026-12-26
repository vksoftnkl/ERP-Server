-- Dropdown 89 CUSTOMERS - THIS COMPANY: a Mobile column that the search also looks in, as dropdowns 76 and 95 have for
-- employees. The number is WhatsApp no., else Phone 1, else Phone 2: the same one Quick Coupon uses. Only fixed.* rows
-- change, no table and no customer. Used by Coupons, Quick Coupon and Price List. Safe to run twice.
-- Seeds: prisma/seed/Dropdown_Details.sql, prisma/seed/Dropdown_Columns.sql.
DO $$
BEGIN
    UPDATE fixed.dropdown_details
       SET dropdown_sql = replace(dropdown_sql, $a$AS level$a$, $a$AS level,
       COALESCE(NULLIF(btrim(c.cus_whatsapp_no), ''), NULLIF(btrim(c.cus_phone1), ''), NULLIF(btrim(c.cus_phone2), ''), '') AS mobile$a$)
     WHERE dropdown_id = 89 AND dropdown_name = 'CUSTOMERS - THIS COMPANY' AND dropdown_sql NOT LIKE '%AS mobile%';
    IF EXISTS (SELECT 1 FROM fixed.dropdown_details WHERE dropdown_id = 89)
       AND NOT EXISTS (SELECT 1 FROM fixed.dropdown_details WHERE dropdown_id = 89 AND dropdown_sql LIKE '%AS mobile%') THEN
        RAISE EXCEPTION 'Dropdown 89 is not the customer list this change was written for.';
    END IF;
END $$;

INSERT INTO fixed.dropdown_columns (dropdown_columns_id, dropdown_columns_dropdown_id, dropdown_columns_no, dropdown_columns_name,
       dropdown_columns_sql_name, dropdown_columns_data_type, dropdown_columns_width, dropdown_columns_allignment,
       dropdown_columns_visiblity, dropdown_columns_filter, dropdown_columns_created_by)
SELECT '01a2129c-8900-7000-8000-000000000894', 89, 4, 'Mobile', 'mobile', 'Text', 22.00, 'Left', true, true, 'system'
 WHERE EXISTS (SELECT 1 FROM fixed.dropdown_details WHERE dropdown_id = 89)
   AND NOT EXISTS (SELECT 1 FROM fixed.dropdown_columns WHERE dropdown_columns_dropdown_id = 89 AND dropdown_columns_sql_name = 'mobile');

-- The shown widths are percent and stay at 100 together.
UPDATE fixed.dropdown_columns c
   SET dropdown_columns_width = v.new_width
  FROM (VALUES ('cus_name', 55.00, 42.00), ('area', 25.00, 20.00), ('level', 20.00, 16.00)) v(sql_name, old_width, new_width)
 WHERE c.dropdown_columns_dropdown_id = 89 AND c.dropdown_columns_sql_name = v.sql_name AND c.dropdown_columns_width = v.old_width;
