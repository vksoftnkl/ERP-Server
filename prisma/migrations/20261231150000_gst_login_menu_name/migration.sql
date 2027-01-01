-- Menu 270: "GST Credentials" is called "GST Login" (plan-einvoice-ewaybill-2026-12-31, picture 17). Goes live WITH the
-- phase 1 server: from there on the server knows the menu by its id; before, it looked it up by this name.
UPDATE fixed.menu_master SET menu_name = 'GST Login', menu_modified_on = now()
 WHERE menu_id = 270 AND menu_name = 'GST Credentials';
