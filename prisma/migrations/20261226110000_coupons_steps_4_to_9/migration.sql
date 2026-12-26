-- Coupons, steps 4, 6, 7, 8 and 9 (build-plan-steps-4-6-10-2026-12-26.md, section 4). Comes after step 3 (20261226100000).
-- No new table, trigger or function. Four new columns, two new checks, one unique index, five checks made wider.
--  1 · user_master.usr_max_coupon_amt: highest Quick Coupon amount of a user. Empty = may not give one (the server refuses).
--  2 · loyalty_coupon.lcp_occasion / _on / _year: the birthday or wedding day a coupon is for, one per customer, day and year.
--      Written on the main server only, so two offline shops can never break ux_lcp_occasion.
--  3 · wa_message_log and wa_template also take COUPON messages; the log also takes the trigger AUTO (by itself, step 9).
--      wa_message_log is partitioned by accounting year: the parent's checks reach every year.
--  4 · settings (start values only; a row that exists is left alone), highest level COMPANY.
--  5 · menus 328 Quick Coupon, 329 Birthday and Wedding Coupons, 330 Sales Reports, 331 Coupon Report. 327 is kept free for
--      the meat shop's Meat Day Report. No user_menus rows: the admin ticks them.
--  6 · grid 222 (WhatsApp Log) shows the word Coupon.
-- Seeds: Menu_Master.sql, Grid_Details.sql, WhatsApp_Grid_222.sql, Error_Messages.json (the messages come from that file only).
-- Safe to run twice: vknex-dbsync may have put the columns, checks and index on its target already.
SET LOCAL lock_timeout = '3s';

DO $$
DECLARE v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('menu %s is "%s"', m.menu_id, m.menu_name) AS x
          FROM fixed.menu_master m
          JOIN (VALUES (328, 'Quick Coupon'), (329, 'Birthday and Wedding Coupons'), (330, 'Sales Reports'), (331, 'Coupon Report')) n(id, nm) ON n.id = m.menu_id
         WHERE m.menu_name <> n.nm
        UNION ALL
        -- A word another change has added to one of the five checks must not get lost here.
        SELECT format('%s already allows %s', c.conname, w[1])
          FROM pg_constraint c
          JOIN (VALUES ('ck_wml_kind', '{BILL,ORDER,RECEIPT,REMINDER,TEST,COUPON}'::text[]),
                       ('ck_wml_doc', '{BILL,ORDER,RECEIPT,COUPON}'),
                       ('ck_wml_src_doc_type', '{SALE_BILL,SALES_ORDER,RECEIPT,COUPON}'),
                       ('ck_wml_trigger', '{ON_POST,MANUAL,BULK,RETRY,TEST,AUTO}'),
                       ('ck_wat_purpose', '{BILL,ORDER,RECEIPT,REMINDER,TEST,COUPON}')) k(nm, known) ON k.nm = c.conname
         CROSS JOIN LATERAL regexp_matches(pg_get_constraintdef(c.oid), '''([A-Z_]+)''', 'g') w
         WHERE c.conrelid IN ('public.wa_message_log'::regclass, 'public.wa_template'::regclass) AND w[1] <> ALL (k.known)
    ) c;
    IF v IS NOT NULL THEN RAISE EXCEPTION 'Coupons steps 4 to 9: %. Take free menu ids, or add the word here.', v; END IF;
END $$;

-- 1
ALTER TABLE public.user_master
    ADD COLUMN IF NOT EXISTS usr_max_coupon_amt numeric(18,2),
    DROP CONSTRAINT IF EXISTS ck_usr_max_coupon_amt,
    ADD CONSTRAINT ck_usr_max_coupon_amt CHECK (usr_max_coupon_amt IS NULL OR usr_max_coupon_amt >= 0);

-- 2
ALTER TABLE sales.loyalty_coupon
    ADD COLUMN IF NOT EXISTS lcp_occasion      varchar(10),
    ADD COLUMN IF NOT EXISTS lcp_occasion_on   date,
    ADD COLUMN IF NOT EXISTS lcp_occasion_year smallint,
    DROP CONSTRAINT IF EXISTS ck_lcp_occasion,
    ADD CONSTRAINT ck_lcp_occasion CHECK (
        (lcp_occasion IS NULL AND lcp_occasion_on IS NULL AND lcp_occasion_year IS NULL)
        OR (lcp_occasion IS NOT NULL AND lcp_occasion IN ('BIRTHDAY', 'WEDDING') AND lcp_occasion_on IS NOT NULL
            AND lcp_occasion_year IS NOT NULL AND lcp_cust_id IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS ux_lcp_occasion ON sales.loyalty_coupon (lcp_comp_id, lcp_cust_id, lcp_occasion, lcp_occasion_year)
    WHERE lcp_occasion IS NOT NULL AND lcp_is_deleted = false;

-- 3
ALTER TABLE public.wa_message_log
    DROP CONSTRAINT IF EXISTS ck_wml_kind,
    ADD CONSTRAINT ck_wml_kind CHECK (wml_kind IN ('BILL', 'ORDER', 'RECEIPT', 'REMINDER', 'TEST', 'COUPON')),
    DROP CONSTRAINT IF EXISTS ck_wml_doc,
    ADD CONSTRAINT ck_wml_doc CHECK ((wml_kind IN ('BILL', 'ORDER', 'RECEIPT', 'COUPON')) = (wml_src_doc_id IS NOT NULL)),
    DROP CONSTRAINT IF EXISTS ck_wml_src_doc_type,
    ADD CONSTRAINT ck_wml_src_doc_type CHECK (wml_src_doc_type IS NULL OR wml_src_doc_type IN ('SALE_BILL', 'SALES_ORDER', 'RECEIPT', 'COUPON')),
    DROP CONSTRAINT IF EXISTS ck_wml_trigger,
    ADD CONSTRAINT ck_wml_trigger CHECK (wml_trigger IN ('ON_POST', 'MANUAL', 'BULK', 'RETRY', 'TEST', 'AUTO'));
ALTER TABLE public.wa_template
    DROP CONSTRAINT IF EXISTS ck_wat_purpose,
    ADD CONSTRAINT ck_wat_purpose CHECK (wat_purpose IN ('BILL', 'ORDER', 'RECEIPT', 'REMINDER', 'TEST', 'COUPON'));

-- 4
INSERT INTO public.app_setting_def
       (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values, asd_min_value, asd_max_value,
        asd_max_scope, asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES
 ('coupon.quick_min_bill', 'SALES', 'Quick coupon', 'DECIMAL', '500', NULL, 0, NULL, 'COMPANY', 'Quick coupon: min bill',
  'The bill amount a quick coupon starts with. It can be changed on each coupon.', 10, 'system'),
 ('coupon.quick_days', 'SALES', 'Quick coupon', 'INT', '15', NULL, 1, 365, 'COMPANY', 'Quick coupon: use within days',
  'How many days a quick coupon works, counted from the day it is given. It can be changed on each coupon.', 20, 'system'),
 ('coupon.birthday_amount', 'SALES', 'Birthday and wedding coupons', 'DECIMAL', '100', NULL, 0, NULL, 'COMPANY', 'Birthday: amount off',
  'Rupees off for a birthday coupon.', 10, 'system'),
 ('coupon.birthday_min_bill', 'SALES', 'Birthday and wedding coupons', 'DECIMAL', '1000', NULL, 0, NULL, 'COMPANY', 'Birthday: min bill',
  'A birthday coupon works on a bill from this amount.', 20, 'system'),
 ('coupon.birthday_days_before', 'SALES', 'Birthday and wedding coupons', 'INT', '7', NULL, 0, 30, 'COMPANY', 'Birthday: give days before',
  'The coupon is made this many days before the birthday.', 30, 'system'),
 ('coupon.birthday_days_after', 'SALES', 'Birthday and wedding coupons', 'INT', '7', NULL, 0, 60, 'COMPANY', 'Birthday: works days after',
  'The coupon can be used up to this many days after the birthday.', 40, 'system'),
 ('coupon.wedding_amount', 'SALES', 'Birthday and wedding coupons', 'DECIMAL', '100', NULL, 0, NULL, 'COMPANY', 'Wedding day: amount off',
  'Rupees off for a wedding day coupon.', 50, 'system'),
 ('coupon.wedding_min_bill', 'SALES', 'Birthday and wedding coupons', 'DECIMAL', '1000', NULL, 0, NULL, 'COMPANY', 'Wedding day: min bill',
  'A wedding day coupon works on a bill from this amount.', 60, 'system'),
 ('coupon.wedding_days_before', 'SALES', 'Birthday and wedding coupons', 'INT', '7', NULL, 0, 30, 'COMPANY', 'Wedding day: give days before',
  'The coupon is made this many days before the wedding day.', 70, 'system'),
 ('coupon.wedding_days_after', 'SALES', 'Birthday and wedding coupons', 'INT', '7', NULL, 0, 60, 'COMPANY', 'Wedding day: works days after',
  'The coupon can be used up to this many days after the wedding day.', 80, 'system'),
 ('coupon.occasion_used_at', 'SALES', 'Birthday and wedding coupons', 'TEXT', 'ALL', '["ALL", "BRANCH"]', NULL, NULL, 'COMPANY', 'Where the coupon works',
  'ALL: at every branch. BRANCH: at the customer''s own branch only; a customer without a branch can use it everywhere.', 90, 'system'),
 ('coupon.occasion_send_mode', 'SALES', 'Birthday and wedding coupons', 'TEXT', 'MANUAL', '["MANUAL", "AUTO"]', NULL, NULL, 'COMPANY', 'Sending on WhatsApp',
  'MANUAL: a person presses Send. AUTO: NexERP sends by itself every day. Change it on the Birthday and Wedding Coupons screen.', 100, 'system'),
 ('coupon.auto_send_time', 'SALES', 'Birthday and wedding coupons', 'TEXT', '10:00', NULL, NULL, NULL, 'COMPANY', 'Send by itself from',
  'The time sending starts when it runs by itself (24-hour HH:mm, Indian time).', 110, 'system'),
 ('coupon.auto_daily_limit', 'SALES', 'Birthday and wedding coupons', 'INT', '50', NULL, 1, 1000, 'COMPANY', 'Most messages a day',
  'Sending by itself stops for the day after this many messages.', 120, 'system'),
 ('coupon.auto_month_budget', 'SALES', 'Birthday and wedding coupons', 'DECIMAL', '500', NULL, 0, NULL, 'COMPANY', 'Most rupees a month',
  'Sending by itself stops for the month when the offer messages have cost this much.', 130, 'system'),
 ('whatsapp.rate_per_offer', 'WHATSAPP', 'Cost', 'DECIMAL', '0.8631', NULL, 0, NULL, 'COMPANY', 'Meta''s rate per offer message (approx.)',
  'Rupees per offer message (coupons). Meta charges more for offers than for bills. Check Meta''s price list before the first send.', 75, 'system')
ON CONFLICT (asd_key) DO NOTHING;

-- 5. On an empty database the parents 6 and 66 are not there yet: prisma/seed/Menu_Master.sql puts these rows in.
INSERT INTO fixed.menu_master (menu_id, menu_parent, menu_name, menu_visiblity, menu_position, menu_is_active, menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT v.id, v.parent, v.nm, true, v.pos, true, false, v.verbs::text[], now(), now()
  FROM (VALUES (328,  66, 'Quick Coupon',                 30.00, '{VIEW,CREATE,PRINT}'),
               (329,  66, 'Birthday and Wedding Coupons', 40.00, '{VIEW,CREATE,EDIT,PRINT}'),
               (330,   6, 'Sales Reports',                12.00, '{VIEW}')) v(id, parent, nm, pos, verbs)
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = v.parent)
ON CONFLICT (menu_id) DO NOTHING;
INSERT INTO fixed.menu_master (menu_id, menu_parent, menu_name, menu_visiblity, menu_position, menu_is_active, menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 331, 330, 'Coupon Report', true, 10.00, true, false, '{VIEW,PRINT,EXPORT}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 330)
ON CONFLICT (menu_id) DO NOTHING;
SELECT setval('fixed.menu_master_menu_id_seq', GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master), (SELECT last_value FROM fixed.menu_master_menu_id_seq)), true);

-- 6
UPDATE fixed.grid_details
   SET grid_sql = replace(grid_sql, $g$WHEN 'TEST' THEN 'Test message'$g$, $g$WHEN 'COUPON' THEN 'Coupon'
                       WHEN 'TEST' THEN 'Test message'$g$),
       grid_description = replace(grid_description, 'REMINDER / TEST)', 'REMINDER / COUPON / TEST)')
 WHERE grid_id = 222 AND grid_name = 'MAIN LIST - WHATSAPP LOG' AND grid_sql NOT LIKE '%''COUPON''%';
