-- The shipped default of sales.default_customer_id was a customer id of the
-- development database. In a new shop that customer does not exist, so every new
-- Sales Bill answered "Customer not found". No default: a new bill starts with an
-- empty customer until the shop picks its own walk-in customer in App Settings.
-- Values a shop has saved itself (app_setting_value) are not touched.
UPDATE public.app_setting_def
   SET asd_default_value = NULL,
       asd_modified_on   = now(),
       asd_modified_by   = 'SYSTEM'
 WHERE asd_key = 'sales.default_customer_id'
   AND asd_default_value = '019f659c-3942-7237-89b0-c4899603dd7a';
