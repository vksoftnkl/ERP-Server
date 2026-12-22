-- ═══════════════════════════════════════════════════════════════════════════
--  Purchase Invoice (menu 24): the item card's prices on the line, Cost incl.,
--  and 3.0's "GST Bill" tick. The DB part (P0).
--  Folder: prisma/migrations/20261221140000_purchase_invoice_item_card_prices/migration.sql
--  (share copies: Shared/Prathap/purchase/sql/purchase-invoice-item-card-prices-migration.sql and
--  Shared/Prathap/purchase/pi-item-card-prices-2026-12-21/db-p0/).
--  Plan Shared/Prathap/purchase/pi-item-card-prices-2026-12-21/plan-pi-item-card-prices-2026-12-21.md
--  rev 2 §4 (owner's go 21-12-2026; decisions 9-12, 20-28; register PIP-09, PIP-14, PIP-G1, PIP-G7).
--  Sorts after 20261221120000_default_tender_list and 20261221100000_sales_bill_r3_charges.
--
--  1 · ui_table 56 "PURCHASE INVOICE - LINES" (§4.2, PIP-14):
--      33-36 Sell A-D     -> "Price A".."Price D" (the screen heads them "<level code> Price");
--      43 / 49 / 50 / 51 Markup A-D -> "Profit A".."Profit D", shown;
--      41 Cost incl.      -> shown;
--      new 62 Profit Type (3.30, shown), 63 R.Off (2.50, shown), 64-67 Margin A-D (3.00, hidden),
--      68-71 Wot A-D (3.60, hidden), pinned ids 3087-3096 (= 3025 + column number);
--      order: ... Cost w/o, Cost incl., Profit Type, R.Off, then per level Profit, Margin, Wot,
--      Price, then MRP, MSP, then the rest as before. Every live row is re-ranked 0..n-1 with
--      that block placed right after Cost w/o (16); the other columns keep the order they have
--      on the site. On dev (and the seed) that is positions 34-54 for the block, and the
--      columns after it move on by 10 (Check 45 -> 55 ... Decimals 61 -> 71).
--      Runs once: only while the layout has rows and none numbered 62-71 (a re-run, or a site
--      that already has them, changes nothing). A row renamed on the site (not "Sell X" /
--      "Markup X") keeps its name, with a NOTICE. On a new database the layout has no rows yet
--      (UI config is seeded after the migrations): skipped, and Ui_Table_Columns.sql lays the
--      whole table out with the same 72 rows.
--  2 · grid 189 "MAIN LIST - PURCHASE INVOICE" (§4.3, PIP-G7): the query gains
--      CASE WHEN pi.pi_is_gst_bill THEN 'Yes' ELSE 'No' END AS pi_gst_bill, and one column
--      18 "GST Bill" (pi_gst_bill, Text, 6.00, Center, shown, filter on), pinned uuid
--      01a2129c-1890-7000-8000-000000189018. The SQL moves only while it holds the text shipped
--      before (white space folded); already the new text = no change; any other text (edited on
--      a site) = left as is, with a NOTICE, and no column added; grid absent (a new database)
--      = skipped, Grid_Details.sql / Grid_Columns.sql bring it. The SQL holds no comment
--      marker, no ';', no write word; tokens compared as text, as before.
--      Our No (pi_refno) and Supplier (sup_name) 15.00 -> 12.00 (owner 21-12), so the shown
--      widths add up to 100 again with GST Bill's 6.00; only while they hold the shipped 15.00
--      and the GST Bill column is there (a width saved on the site stays).
--  3 · fixed.error_message (§4.4, PIP-09): PUR_PRICE_ROW_BAD and PUR_GST_BILL_LOCKED (new
--      codes), PUR_UNIT_NOT_FOUND rule=PRICE_ROW, PUR_PRICE_ABOVE_MRP / PUR_PRICE_BELOW_COST /
--      PUR_PRICE_BELOW_MSP rule=LEVEL (new variants of existing codes); the plain rows of the
--      existing codes are not changed. fixed.error_message_catalogue -> 2026-12-21.2
--      (Error_Messages.json carries the same rows and version).
--  4 · last, so their locks are held only to the commit, under lock_timeout 10s (§4.1,
--      PIP-G1, decisions 11 / 24):
--      purchase.pur_invoice.pi_is_gst_bill boolean NOT NULL DEFAULT true (3.0's
--      purchases.real_purchase); purchase.pur_invoice_item.pii_price_rows jsonb NULL. Both
--      tables are PARTITION BY LIST (*_acc_year): the ADD on the parent reaches every year
--      partition (2024_2025 .. 2027_2028 on dev). A constant default and a NULL column are
--      catalog-only: no row is rewritten, every existing bill reads true (a GST bill, which is
--      what it is) and every existing line NULL (today's Sell A-D path). No CHECK, no index, no
--      UNIQUE: nothing a branch could break offline. ensure_acc_year_partitions is not changed
--      (it has no purchase table, plan F2, parked).
--
--  Guard (step 0) refuses, naming what it found: ui_table 56 / grid 189 under another name; a
--  pinned id (ui_table column 3087-3096, grid column 01a2129c-1890-...-000000189018) used by
--  another row; a live layout-56 row numbered 62-71 or a live grid-189 column 18 / pi_gst_bill
--  that this migration did not make; one of the 2 columns already there with another type,
--  nullability or default.
--
--  No new table: no Db_Table_Master row (pur_invoice 814, pur_invoice_item 815). No function or
--  trigger. No menu, dropdown or setting (§4.5). Prisma: prisma/purchase/purchase.prisma
--  (PurInvoice.piIsGstBill, PurInvoiceItem.piPriceRows). Seed files carrying the same rows:
--  Ui_Table_Columns.sql, Grid_Details.sql, Grid_Columns.sql, Error_Messages.json (2026-12-21.2).
--  Re-running the file changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard ──────────────────────────────────────────────────────────────
DO $chk$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('ui_table %s is named "%s", expected "PURCHASE INVOICE - LINES"', t.ui_tbl_id, t.ui_tbl_name) AS x
          FROM fixed.ui_tables t
         WHERE t.ui_tbl_id = 56
           AND t.ui_tbl_name IS DISTINCT FROM 'PURCHASE INVOICE - LINES'
        UNION ALL
        SELECT format('grid %s is "%s", expected "MAIN LIST - PURCHASE INVOICE"', g.grid_id, g.grid_name)
          FROM fixed.grid_details g
         WHERE g.grid_id = 189
           AND g.grid_name IS DISTINCT FROM 'MAIN LIST - PURCHASE INVOICE'
        UNION ALL
        SELECT format('ui_table column id %s is table %s column %s, expected table 56 column %s',
                      c.ui_tbl_clm_id, c.ui_tbl_clm_table_id, c.ui_tbl_clm_no, c.ui_tbl_clm_id - 3025)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_id BETWEEN 3087 AND 3096
           AND (c.ui_tbl_clm_table_id IS DISTINCT FROM 56
                OR c.ui_tbl_clm_no IS DISTINCT FROM c.ui_tbl_clm_id - 3025)
        UNION ALL
        SELECT format('ui_table 56 has a live row %s (column %s, "%s") that this migration did not make',
                      c.ui_tbl_clm_id, c.ui_tbl_clm_no, c.ui_tbl_clm_name)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_table_id = 56
           AND c.ui_tbl_clm_is_deleted = false
           AND c.ui_tbl_clm_no BETWEEN 62 AND 71
           AND c.ui_tbl_clm_id <> 3025 + c.ui_tbl_clm_no
        UNION ALL
        SELECT format('grid column id %s is grid %s column %s, expected grid 189 column 18',
                      c.grid_column_id, c.grid_id, c.grid_column_number)
          FROM fixed.grid_columns c
         WHERE c.grid_column_id = '01a2129c-1890-7000-8000-000000189018'::uuid
           AND (c.grid_id <> 189 OR c.grid_column_number <> 18)
        UNION ALL
        SELECT format('grid 189 has a live column %s ("%s", field %s) that this migration did not make',
                      c.grid_column_number, c.grid_column_name, c.grid_column_sql_field_name)
          FROM fixed.grid_columns c
         WHERE c.grid_id = 189
           AND c.grid_column_is_deleted = false
           AND (c.grid_column_number = 18 OR c.grid_column_sql_field_name = 'pi_gst_bill')
           AND c.grid_column_id <> '01a2129c-1890-7000-8000-000000189018'::uuid
        UNION ALL
        SELECT format('column %s.%s already exists as %s%s%s, expected %s',
                      v.tbl, a.attname, format_type(a.atttypid, a.atttypmod),
                      CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE ' NULL' END,
                      COALESCE(' DEFAULT ' || pg_get_expr(d.adbin, d.adrelid), ''), v.want)
          FROM (VALUES ('purchase.pur_invoice', 'pi_is_gst_bill', 'boolean', true, 'true',
                        'boolean NOT NULL DEFAULT true'),
                       ('purchase.pur_invoice_item', 'pii_price_rows', 'jsonb', false, NULL,
                        'jsonb NULL, no default')) AS v(tbl, col, typ, want_nn, dflt, want)
          JOIN pg_attribute a ON a.attrelid = to_regclass(v.tbl) AND a.attname = v.col
                             AND a.attnum > 0 AND NOT a.attisdropped
          LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
         WHERE format_type(a.atttypid, a.atttypmod) <> v.typ
            OR a.attnotnull <> v.want_nn
            OR pg_get_expr(d.adbin, d.adrelid) IS DISTINCT FROM v.dflt
    ) clash;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Purchase Invoice item card prices: % . Nothing was changed.', v_clash;
    END IF;
END
$chk$;


-- ── 1 · ui_table 56 PURCHASE INVOICE - LINES (the line grid of menu 24) ──────
DO $l56$
DECLARE
    v_anchor integer;
    v_odd    text;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_tables t
                    WHERE t.ui_tbl_id = 56 AND t.ui_tbl_name = 'PURCHASE INVOICE - LINES') THEN
        RETURN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns c
                    WHERE c.ui_tbl_clm_table_id = 56 AND c.ui_tbl_clm_is_deleted = false) THEN
        RETURN;
    END IF;
    IF EXISTS (SELECT 1 FROM fixed.ui_table_columns c
                WHERE c.ui_tbl_clm_table_id = 56 AND c.ui_tbl_clm_is_deleted = false
                  AND c.ui_tbl_clm_no BETWEEN 62 AND 71) THEN
        RETURN;
    END IF;

    SELECT string_agg(format('%s "%s" (expected "%s")', c.ui_tbl_clm_no, c.ui_tbl_clm_name, v.old_name), ', '
                      ORDER BY c.ui_tbl_clm_no)
      INTO v_odd
      FROM fixed.ui_table_columns c
      JOIN (VALUES (33::bigint, 'Sell A'::text), (34, 'Sell B'), (35, 'Sell C'), (36, 'Sell D'),
                   (43, 'Markup A'), (49, 'Markup B'), (50, 'Markup C'), (51, 'Markup D')) AS v(no, old_name)
        ON v.no = c.ui_tbl_clm_no
     WHERE c.ui_tbl_clm_table_id = 56
       AND c.ui_tbl_clm_is_deleted = false
       AND c.ui_tbl_clm_name IS DISTINCT FROM v.old_name;
    IF v_odd IS NOT NULL THEN
        RAISE NOTICE '20261221140000: ui_table 56 columns renamed on this site keep their names: %', v_odd;
    END IF;

    UPDATE fixed.ui_table_columns c
       SET ui_tbl_clm_name              = v.new_name,
           ui_tbl_clm_column_visibility = CASE WHEN v.show THEN true ELSE c.ui_tbl_clm_column_visibility END,
           ui_tbl_clm_modified_on       = now(),
           ui_tbl_clm_modified_by       = 'migration 20261221140000'
      FROM (VALUES (33::bigint, 'Sell A'::text,   'Price A'::text,  false::boolean),
                   (34,         'Sell B',         'Price B',        false),
                   (35,         'Sell C',         'Price C',        false),
                   (36,         'Sell D',         'Price D',        false),
                   (43,         'Markup A',       'Profit A',       true),
                   (49,         'Markup B',       'Profit B',       true),
                   (50,         'Markup C',       'Profit C',       true),
                   (51,         'Markup D',       'Profit D',       true)
           ) AS v(no, old_name, new_name, show)
     WHERE c.ui_tbl_clm_table_id = 56
       AND c.ui_tbl_clm_is_deleted = false
       AND c.ui_tbl_clm_no = v.no
       AND c.ui_tbl_clm_name = v.old_name;

    UPDATE fixed.ui_table_columns c
       SET ui_tbl_clm_column_visibility = true,
           ui_tbl_clm_modified_on       = now(),
           ui_tbl_clm_modified_by       = 'migration 20261221140000'
     WHERE c.ui_tbl_clm_table_id = 56
       AND c.ui_tbl_clm_is_deleted = false
       AND c.ui_tbl_clm_no = 41
       AND c.ui_tbl_clm_column_visibility IS DISTINCT FROM true;

    INSERT INTO fixed.ui_table_columns
           (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
            ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
            ui_tbl_clm_column_necessity, ui_tbl_clm_next_column, ui_tbl_clm_previous_column,
            ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
    SELECT 3025 + v.no, 56, v.no, v.name, v.width, v.visible, false, 1000 + v.no::integer, false, NULL, NULL,
           true, false, 'migration 20261221140000'
      FROM (VALUES (62::bigint, 'Profit Type'::text, 3.3::numeric,  true::boolean),
                   (63,         'R.Off',             2.5,           true),
                   (64,         'Margin A',          3.0,           false),
                   (65,         'Margin B',          3.0,           false),
                   (66,         'Margin C',          3.0,           false),
                   (67,         'Margin D',          3.0,           false),
                   (68,         'Wot A',             3.6,           false),
                   (69,         'Wot B',             3.6,           false),
                   (70,         'Wot C',             3.6,           false),
                   (71,         'Wot D',             3.6,           false)
           ) AS v(no, name, width, visible)
    ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

    SELECT c.ui_tbl_clm_column_position INTO v_anchor
      FROM fixed.ui_table_columns c
     WHERE c.ui_tbl_clm_table_id = 56 AND c.ui_tbl_clm_is_deleted = false AND c.ui_tbl_clm_no = 16
     ORDER BY c.ui_tbl_clm_id
     LIMIT 1;
    IF v_anchor IS NULL THEN
        RAISE NOTICE '20261221140000: ui_table 56 has no live column 16 (Cost w/o): the positions were left as they are; the new columns 62-71 sit at the end.';
        RETURN;
    END IF;

    WITH blk(no, k) AS (
        VALUES (41::bigint,  1), (62,  2), (63,  3),
               (43,  4), (64,  5), (68,  6), (33,  7),
               (49,  8), (65,  9), (69, 10), (34, 11),
               (50, 12), (66, 13), (70, 14), (35, 15),
               (51, 16), (67, 17), (71, 18), (36, 19),
               (17, 20), (48, 21)
    ), ranked AS (
        SELECT c.ui_tbl_clm_id AS id,
               (row_number() OVER (ORDER BY CASE WHEN b.k IS NULL THEN c.ui_tbl_clm_column_position::numeric
                                                 ELSE v_anchor + b.k / 100.0 END,
                                            c.ui_tbl_clm_no, c.ui_tbl_clm_id) - 1)::integer AS pos
          FROM fixed.ui_table_columns c
          LEFT JOIN blk b ON b.no = c.ui_tbl_clm_no
         WHERE c.ui_tbl_clm_table_id = 56 AND c.ui_tbl_clm_is_deleted = false
    )
    UPDATE fixed.ui_table_columns c
       SET ui_tbl_clm_column_position = r.pos,
           ui_tbl_clm_modified_on     = now(),
           ui_tbl_clm_modified_by     = 'migration 20261221140000'
      FROM ranked r
     WHERE c.ui_tbl_clm_id = r.id
       AND c.ui_tbl_clm_column_position IS DISTINCT FROM r.pos;
END
$l56$;

--    Only ever moves the sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'), MAX(ui_tbl_clm_id))
  FROM fixed.ui_table_columns
HAVING MAX(ui_tbl_clm_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id')::regclass), 0);


-- ── 2 · grid 189 MAIN LIST - PURCHASE INVOICE (Show List, Ctrl+O, menu 24) ──
DO $g189$
DECLARE
    v_old text := $old189$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year,
       pi.pi_refno, pi.pi_supplier_inv_no, pi.pi_supplier_inv_date, pi.pi_doc_date,
       s.sup_name, pi.pi_taxable_amt, pi.pi_cgst_amt + pi.pi_sgst_amt + pi.pi_igst_amt + pi.pi_cess_amt AS tax_amt,
       pi.pi_net_payable, pi.pi_short_value, pi.pi_status, pi.pi_payment_hold, pi.pi_remarks, pi.pi_created_on
  FROM purchase.pur_invoice pi
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
 WHERE pi.pi_is_deleted = false
   AND pi.pi_company_id::text = 'icompany_id'
   AND pi.pi_branch_id::text = 'ibranch_id'
   AND pi.pi_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR pi.pi_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR pi.pi_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR pi.pi_doc_date::text <= 'ito_date')
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC$old189$;
    v_new text := $mig189$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year,
       pi.pi_refno, pi.pi_supplier_inv_no, pi.pi_supplier_inv_date, pi.pi_doc_date,
       s.sup_name, pi.pi_taxable_amt, pi.pi_cgst_amt + pi.pi_sgst_amt + pi.pi_igst_amt + pi.pi_cess_amt AS tax_amt,
       pi.pi_net_payable, pi.pi_short_value, pi.pi_status, pi.pi_payment_hold, pi.pi_remarks, pi.pi_created_on,
       CASE WHEN pi.pi_is_gst_bill THEN 'Yes' ELSE 'No' END AS pi_gst_bill
  FROM purchase.pur_invoice pi
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
 WHERE pi.pi_is_deleted = false
   AND pi.pi_company_id::text = 'icompany_id'
   AND pi.pi_branch_id::text = 'ibranch_id'
   AND pi.pi_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR pi.pi_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR pi.pi_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR pi.pi_doc_date::text <= 'ito_date')
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC$mig189$;
    v_cur text;
BEGIN
    SELECT g.grid_sql INTO v_cur FROM fixed.grid_details g WHERE g.grid_id = 189;
    IF NOT FOUND THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) = btrim(regexp_replace(v_new, '\s+', ' ', 'g')) THEN
        NULL;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) <> btrim(regexp_replace(v_old, '\s+', ' ', 'g')) THEN
        RAISE NOTICE '20261221140000: grid 189 SQL is not the text shipped before (edited on this site?). Left as is, with its columns: the Purchase Entry list shows no GST Bill column here.';
        RETURN;
    ELSE
        UPDATE fixed.grid_details
           SET grid_sql         = v_new,
               grid_description = 'Purchase invoices (purchase.pur_invoice) for the Purchase Entry list, menu 24. istatus = DRAFT / POSTED / CANCELLED or ''''. pi_gst_bill = Yes / No, the bill''s GST Bill tick (pi_is_gst_bill).',
               grid_modified_by = 'migration 20261221140000',
               grid_modified_on = now()
         WHERE grid_id = 189;
    END IF;

    INSERT INTO fixed.grid_columns
           (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
            grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
            grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
            grid_column_is_deleted, grid_column_created_by)
    SELECT '01a2129c-1890-7000-8000-000000189018'::uuid, 189, 18, 'GST Bill', 'pi_gst_bill',
           'Text', 6.00, 18.00, 'Center', true, true, false, false, false, 'migration 20261221140000'
     WHERE NOT EXISTS (SELECT 1 FROM fixed.grid_columns c
                        WHERE c.grid_id = 189 AND c.grid_column_is_deleted = false
                          AND (c.grid_column_number = 18 OR c.grid_column_sql_field_name = 'pi_gst_bill'))
    ON CONFLICT (grid_column_id) DO NOTHING;

    UPDATE fixed.grid_columns c
       SET grid_column_width       = 12.00,
           grid_column_modified_by = 'migration 20261221140000',
           grid_column_modified_on = now()
     WHERE c.grid_id = 189
       AND c.grid_column_is_deleted = false
       AND c.grid_column_sql_field_name IN ('pi_refno', 'sup_name')
       AND c.grid_column_width = 15.00
       AND EXISTS (SELECT 1 FROM fixed.grid_columns g
                    WHERE g.grid_column_id = '01a2129c-1890-7000-8000-000000189018'::uuid
                      AND g.grid_id = 189 AND g.grid_column_is_deleted = false);
END
$g189$;


-- ── 3 · error wording (Error_Messages.json 2026-12-21.2 carries the same rows) ──
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('PUR_PRICE_ROW_BAD', '', 'en', 'Price row not known',
      'Line {n}: {item} {unit} has a Profit Type or R.Off the item card does not have.',
      'Pick it again from the list.'),
     ('PUR_GST_BILL_LOCKED', '', 'en', 'GST Bill stays on',
      'This bill is made from {company}''s sale {refno}, which carries GST, so it cannot be a bill without GST.',
      'Keep GST Bill ticked.'),
     ('PUR_UNIT_NOT_FOUND', 'rule=PRICE_ROW', 'en', 'Wrong unit',
      'Line {n}: {unit} is not a unit of {item} any more, so its price row cannot be kept.',
      'Pick the line''s item again.'),
     ('PUR_PRICE_ABOVE_MRP', 'rule=LEVEL', 'en', 'Price above MRP',
      'Line {n}: {level} price {price} of {item} {unit} is above the MRP {mrp}.',
      'Lower the price or check the MRP.'),
     ('PUR_PRICE_BELOW_COST', 'rule=LEVEL', 'en', 'Price below cost',
      'Line {n}: {level} price {price} of {item} {unit} is below its cost {cost}.',
      'Check the price before you post.'),
     ('PUR_PRICE_BELOW_MSP', 'rule=LEVEL', 'en', 'Price below MSP',
      'Line {n}: {level} price {price} of {item} {unit} is below its minimum {min}.',
      'Raise the price or lower the minimum.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-12-21.2',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-12-21.2';


-- ── 4 · the two columns (last, so their locks are held only to the commit) ──
--    lock_timeout 10s, as 20261111130000 and 20261221100000: if a long transaction holds a
--    bill, the migration fails fast instead of queueing every bill save behind it. Deploy
--    again once it is free. Both ADDs are catalog-only (no row rewritten), so the ACCESS
--    EXCLUSIVE locks on the parents and their year partitions last only to the commit.
SET LOCAL lock_timeout = '10s';

ALTER TABLE purchase.pur_invoice
    ADD COLUMN IF NOT EXISTS pi_is_gst_bill boolean NOT NULL DEFAULT true;

ALTER TABLE purchase.pur_invoice_item
    ADD COLUMN IF NOT EXISTS pii_price_rows jsonb NULL;

COMMENT ON COLUMN purchase.pur_invoice.pi_is_gst_bill IS
  'GST Bill (3.0 purchases.real_purchase): false = the supplier''s bill carries no GST; every line 0 %, no input tax. Posts and reports like any purchase.';

COMMENT ON COLUMN purchase.pur_invoice_item.pii_price_rows IS
  'The item card price rows the bill shows for this line (bought unit + the units that follow): Rule, R.Off, cost, every level''s price / wot / profit, MRP, MIN. NULL = a line saved before this change (today''s Sell A-D path).';
