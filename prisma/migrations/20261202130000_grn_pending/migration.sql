-- ═══════════════════════════════════════════════════════════════════════════
--  Pending GRNs (menu 310) + the placeholder supplier: seeds only  2026-12-02
--  Folder: prisma/migrations/20261202130000_grn_pending/ (share copy:
--  Shared/Prathap/purchase/sql/20261202130000_grn_pending.sql, run by
--  Shared/Prathap/admin/sql/run-grn-pending-apply.sh, checked by
--  grn-pending-assert.sql and grn-pending-dryrun-checks.sql there).
--
--  Plan: Shared/Prathap/purchase/mockup-grn-pending-v3-2026-12-02.md section
--  4.2 (picture grn_pending_mockup_v3.png), every question decided by the
--  user on 2026-12-02 ("go with all recommend"; "start the GRN pending
--  build"). Sorts after 20261202120000_dropdown56_vehicle_search, which is
--  applied on dev and is not edited. Every id and name below was read from
--  the live dev DB on 2026-12-02 after the PO / GRN batch (commit 71971b6d):
--  menu 310, grids 232-234, ui_tables 99-100, ui_table_columns ids 3014-3037,
--  the setting key and the print purpose code are free. Grid 226 stays kit
--  B2's.
--
--   0 · guard: an id or a name below taken by something else, the setting key
--       with another type / scope, or the print purpose code under another
--       id stops the migration.
--   1 · menu 310 "Pending GRNs" under 2 Purchase at 4.20 (Purchase Note 196
--       = 4.00, Supplier Dues 297 = 4.50), visible, active, verbs
--       {VIEW,PRINT,EXPORT} (a read-only desk, as 304 Pending Deliveries).
--       No user_menus rows (Q2): the admin ticks View / Print / Export per
--       user (rule 11-20). Parent 2 absent (a fresh database: the seeds run
--       after the migrations) = skipped; Menu_Master.sql carries the row.
--   2 · setting purchase.grn_unknown_supplier_id (N1, PH-01): PURCHASE /
--       Entry, UUID, default NULL (= no placeholder), max scope COMPANY, sort
--       50 (after Stickers after post 40), no relogin. The value is a shared
--       supplier (sup_company_id NULL) = its ledger id (one partyId); the
--       server checks it (APP_SETTING_UNKNOWN_SUPPLIER_INVALID / _IN_USE),
--       App Settings picks it from dropdown 88, never a typed uuid. The
--       placeholder supplier itself is NOT seeded (N1: the admin creates it
--       once). No seed file holds settings: this migration is its copy (as
--       inventory.empty_bag_item, 20261130100000).
--   3 · print purpose GRN_PENDING "Pending GRNs" (Q9), PURCHASE, doc type
--       GRN_PENDING, shared (company NULL, as PENDING_DELIVERIES), 1 copy,
--       sort 315 (after GRN 310). The A4 template comes with the print step.
--       No seed file holds print purposes: this migration is its copy.
--   4 · grids 232 / 233 / 234 + their columns (pinned uuids
--       01a2129c-2320- / -2330- / -2340-7000-8000-000000232001 ...):
--       232 MAIN LIST - PENDING GRN LINES (31 columns, 14 shown): one row
--           per open line of a POSTED, not deleted GRN of this company and
--           branch (Q10: this branch only), GRN date in From - To, godown =
--           the filter; listed while no POSTED purchase bill names the line (a
--           cancelled one does not count; a DRAFT one marks it ON_DRAFT_BILL
--           with the bill's number, id and year) and its qty is above 0.
--           qty = received + damaged + free - returned (qty + free) +
--           received on a Shortage Receipt, in the line's unit.
--           open_value = gri_value - pri_taxable_amt of POSTED returns against
--           the line + psri_value of POSTED Shortage Receipts on its challan
--           short (the SHORT_CHALLAN shortage not yet adopted by a bill):
--           exactly grniOpen in purchase-invoice.service.ts (grnFacts), the
--           figure the bill's post debits GRNI with. Notes figures:
--           excess_held_qty (gri_excess_qty when the action is HOLD_FOR_BILL),
--           short_open_qty (challan short - received - closed, base / factor),
--           damaged_qty. Vehicle no = pur_grn.grn_vehicle_no, Area =
--           grn_area_id -> sales.area_master.arm_name. is_unknown_supplier =
--           grn_supplier_id is the iunknown_supplier_id token. Ordered
--           SUPPLIER NOT KNOWN first, then GRN date, GRN no, line, numbered
--           in row_rank (the grid's sort column: a caller paging the grid may
--           send sort_by row_rank).
--       233 PENDING GRNS - SUPPLIERS (8 columns, 5 shown): the same lines per
--           supplier: grns, lines, open_value, oldest_date; SUPPLIER NOT
--           KNOWN first, then by value.
--       234 PENDING GRNS - ITEM-WISE (13 columns, 8 shown): the same lines
--           per item x unit x supplier: lines, qty, open_value, oldest_date,
--           days; by item, then oldest GRN, then supplier.
--       The open-value formula lives in grid 232 only: its WITH grn_lines /
--       grn_open base is the master text and 233 / 234 carry it unchanged
--       (grid SQL cannot hold a comment, so this header and the grid
--       descriptions say so; grn-pending-assert.sql checks the three bases
--       are the same text). The books route (GET /purchase/grn-pending/books)
--       sums grid 232.
--       Tokens (all six, every grid, always sent, compared as text, never
--       cast): icompany_id, ibranch_id, igodown_id ('' = every godown),
--       ifrom_date, ito_date ('YYYY-MM-DD' on grn_doc_date, '' = no bound,
--       as grid 191), iunknown_supplier_id (the effective company setting
--       purchase.grn_unknown_supplier_id, '' = none). Dates are date columns
--       (sent as 'YYYY-MM-DD' text); no timestamp is emitted. Grid SQL holds
--       no comment marker, no ';', no write word; each main SELECT reads the
--       CTE grn_open (the runner anchors on it).
--   5 · ui_tables 99 PENDING GRNS - LINES (16 columns, ids 3014-3029: 0 tick
--       · GRN no · Date · Days · Supplier · Vehicle no · Area · Item · Unit ·
--       Qty · Rate · Open value · Status · Challan no · PO no · Notes) and
--       100 PENDING GRNS - ITEMS (8 columns, ids 3030-3037: Item · Unit ·
--       Supplier · GRN lines · Qty · Open value · Oldest GRN · Days): every
--       column shown, read-only (no focus, no necessity), widths the mockup
--       v3 pixel widths in proportion adding up to 97.00 (as the Pending
--       Deliveries tables 80-85), the rounding rest to Supplier. The numbers
--       are the desk's column enums (qt-screen). No hint text anywhere.
--
--  Not here (plan 4.2): no table, column, CHECK, UNIQUE, index, function,
--  trigger or partition: no db_table_master row, nothing for
--  ensure_acc_year_partitions, no Prisma change. No dropdown (88 SUPPLIERS OF
--  THE COMPANY and 26 are reused). No wording rows: Error_Messages.json and
--  fixed.error_message are the server agent's part of this plan.
--  Offline (plan 4.7): seed rows only; no row two branches could both write,
--  no constraint sync could break, no number allocated. The setting is per
--  company.
--  Seed files carrying the same rows: Menu_Master.sql (310 + its verbs),
--  Grid_Details.sql (232-234), Grid_Columns.sql (232-234), Ui_Tables.sql (99,
--  100), Ui_Table_Columns.sql (99, 100).
--  LOCKING: INSERTs only (ROW EXCLUSIVE), which do not wait for the readers of
--  vknex-dbsync; lock_timeout 10s anyway, so an unexpected DDL lock makes the
--  migration give up and roll back instead of queueing the tables' readers.
--  Re-runnable: applied twice in one transaction the second run changes
--  nothing; run after the boot seeds it changes nothing they did not.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';


-- ── 0 · guard: ids and names must be free or already ours ─────────────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('menu %s is "%s" under %s', m.menu_id, m.menu_name, m.menu_parent) AS x
          FROM fixed.menu_master m
         WHERE m.menu_id = 310
           AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('Pending GRNs'::varchar, 2)
        UNION ALL
        SELECT format('grid %s is "%s"', g.grid_id, g.grid_name)
          FROM fixed.grid_details g
          JOIN (VALUES (232::bigint, 'MAIN LIST - PENDING GRN LINES'::text),
                       (233, 'PENDING GRNS - SUPPLIERS'),
                       (234, 'PENDING GRNS - ITEM-WISE')) v(id, name)
            ON v.id = g.grid_id OR upper(g.grid_name) = v.name
         WHERE (g.grid_id, upper(g.grid_name)) IS DISTINCT FROM (v.id, v.name)
        UNION ALL
        SELECT format('grid column %s (grid %s no %s)', c.grid_column_id, c.grid_id, c.grid_column_number)
          FROM fixed.grid_columns c
         WHERE (c.grid_column_id::text LIKE '01a2129c-2320-7000-8000-%'
             OR c.grid_column_id::text LIKE '01a2129c-2330-7000-8000-%'
             OR c.grid_column_id::text LIKE '01a2129c-2340-7000-8000-%')
           AND (c.grid_id, c.grid_column_number)
               IS DISTINCT FROM (substr(c.grid_column_id::text, 10, 3)::bigint, right(c.grid_column_id::text, 3)::int)
        UNION ALL
        SELECT format('ui_tables %s is "%s"', t.ui_tbl_id, t.ui_tbl_name)
          FROM fixed.ui_tables t
          JOIN (VALUES (99::bigint, 'PENDING GRNS - LINES'::text),
                       (100, 'PENDING GRNS - ITEMS')) v(id, name)
            ON v.id = t.ui_tbl_id OR upper(t.ui_tbl_name) = v.name
         WHERE (t.ui_tbl_id, upper(t.ui_tbl_name)) IS DISTINCT FROM (v.id, v.name)
        UNION ALL
        SELECT format('ui_table_columns id %s (table %s, no %s)', c.ui_tbl_clm_id, c.ui_tbl_clm_table_id, c.ui_tbl_clm_no)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_id BETWEEN 3014 AND 3037
           AND (c.ui_tbl_clm_table_id, c.ui_tbl_clm_no)
               IS DISTINCT FROM (CASE WHEN c.ui_tbl_clm_id <= 3029 THEN 99 ELSE 100 END::bigint,
                                 CASE WHEN c.ui_tbl_clm_id <= 3029 THEN c.ui_tbl_clm_id - 3014 ELSE c.ui_tbl_clm_id - 3030 END)
        UNION ALL
        SELECT format('setting %s (%s, %s)', s.asd_key, s.asd_data_type, s.asd_max_scope)
          FROM public.app_setting_def s
         WHERE s.asd_key = 'purchase.grn_unknown_supplier_id'
           AND (s.asd_data_type::text, s.asd_max_scope::text) IS DISTINCT FROM ('UUID', 'COMPANY')
        UNION ALL
        SELECT format('print purpose %s is %s (company %s)', p.ppo_id, p.ppo_code, coalesce(p.ppo_company_id::text, 'shared'))
          FROM public.print_purpose p
         WHERE (p.ppo_id = '01a2357b-d87c-70fe-b15a-b1a05bc8a850'::uuid AND upper(p.ppo_code) <> 'GRN_PENDING')
            OR (p.ppo_id <> '01a2357b-d87c-70fe-b15a-b1a05bc8a850'::uuid AND p.ppo_company_id IS NULL
                AND lower(p.ppo_code) = 'grn_pending' AND p.ppo_is_deleted = false)
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'GRN pending: ids or names already taken: %. Pick free ones here, in the seed files and in the server / Qt code.', v_clash;
    END IF;
END $$;


-- ── 1 · menu 310 Pending GRNs (Q1, Q2) ────────────────────────────────────
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 310, 2, 'Pending GRNs', NULL, true, 4.20, true, false, '{VIEW,PRINT,EXPORT}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 2)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 310);

SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));


-- ── 2 · setting purchase.grn_unknown_supplier_id (N1, PH-01) ──────────────
INSERT INTO public.app_setting_def
    (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
     asd_min_value, asd_max_value, asd_max_scope, asd_label, asd_description, asd_sort_order,
     asd_needs_relogin, asd_created_by)
VALUES
    ('purchase.grn_unknown_supplier_id', 'PURCHASE', 'Entry', 'UUID', NULL, NULL,
     NULL, NULL, 'COMPANY', 'Supplier not known (GRN)',
     'The shared supplier a GRN is posted under when the real supplier is not known at the gate. Picked, never typed (a shared supplier, no company). Empty = no placeholder.',
     50, false, 'system')
ON CONFLICT (asd_key) DO NOTHING;


-- ── 3 · print purpose GRN_PENDING (Q9; the template comes later) ──────────
INSERT INTO public.print_purpose
       (ppo_id, ppo_company_id, ppo_code, ppo_name, ppo_src_module, ppo_doc_type, ppo_copy_count,
        ppo_copy_labels, ppo_allow_reprint, ppo_sort_order, ppo_notes, ppo_is_active, ppo_is_deleted)
SELECT '01a2357b-d87c-70fe-b15a-b1a05bc8a850'::uuid, NULL, 'GRN_PENDING', 'Pending GRNs', 'PURCHASE',
       'GRN_PENDING', 1, 'NA', true, 315,
       'Pending GRNs (menu 310) Ctrl+P / F7: the open GRN lines as filtered (grid 232), A4 portrait, grouped by supplier with SUPPLIER NOT KNOWN first, subtotals, the grand total and the GRNI books line at the end.',
       true, false
 WHERE NOT EXISTS (SELECT 1 FROM public.print_purpose p
                    WHERE p.ppo_id = '01a2357b-d87c-70fe-b15a-b1a05bc8a850'::uuid
                       OR (p.ppo_company_id IS NULL AND lower(p.ppo_code::text) = 'grn_pending' AND p.ppo_is_deleted = false));


-- ── 4 · grids 232 / 233 / 234 (plan 4.2) ──────────────────────────────────
INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(232, 'MAIN LIST - PENDING GRN LINES',
 'Pending GRNs (menu 310) Lines tab: one row per open line of a POSTED, not deleted GRN of this company and branch: no POSTED purchase bill names the line (a cancelled one does not count; a DRAFT one marks it ON_DRAFT_BILL) and its qty is above 0. qty = received + damaged + free - returned (qty + free, posted returns against the line) + received on posted Shortage Receipts (in the line unit). open_value = gri_value - taxable value of posted returns against the line + value of posted Shortage Receipts on its challan short: the figure the bill post debits GRNI with (purchase-invoice.service.ts grnFacts / grniOpen). status NOT_BILLED, or ON_DRAFT_BILL (draft_bill_refno, draft_bill_id, draft_bill_acc_year). Notes figures: excess_held_qty (gri_excess_qty when Hold for bill), short_open_qty (challan short still open), damaged_qty. SUPPLIER NOT KNOWN first (is_unknown_supplier), then GRN date, GRN no, line (row_rank). THIS grid holds the master text of the WITH grn_lines / grn_open base; 233 and 234 carry it unchanged. Tokens (send every one, compared as text): icompany_id, ibranch_id, igodown_id (blank = all godowns), ifrom_date, ito_date (YYYY-MM-DD on grn_doc_date, blank = no bound), iunknown_supplier_id (the company setting purchase.grn_unknown_supplier_id, blank = none). Hidden: the ids, years, line, flags, row_rank.',
 'row_rank', 'Ascending', 'Desktop', true, false, 'system',
$g232$WITH grn_lines AS (
  SELECT g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_doc_date, g.grn_supplier_id, g.grn_godown_id,
         g.grn_vehicle_no, g.grn_area_id, g.grn_challan_no,
         gri.gri_id, gri.gri_acc_year, gri.gri_line_no, gri.gri_item_id, gri.gri_uom_id, gri.gri_to_base_factor,
         gri.gri_received_qty, gri.gri_damaged_qty, gri.gri_free_qty, gri.gri_excess_qty, gri.gri_excess_action,
         gri.gri_provisional_rate, gri.gri_value, gri.gri_src_doc_type, gri.gri_src_doc_id, gri.gri_src_doc_year,
         COALESCE(ret.qty, 0) AS returned_qty,
         COALESCE(ret.free, 0) AS returned_free,
         COALESCE(ret.value, 0) AS returned_value,
         sh.psh_id AS short_id,
         sh.psh_qty_base AS short_qty_base,
         COALESCE(sh.rcv_base, 0) AS short_rcv_base,
         COALESCE(sh.rcv_value, 0) AS short_rcv_value,
         COALESCE(sh.closed_base, 0) AS short_closed_base,
         dr.pi_id AS draft_bill_id,
         dr.pi_acc_year AS draft_bill_acc_year,
         dr.pi_refno AS draft_bill_refno
    FROM purchase.pur_grn g
    JOIN purchase.pur_grn_item gri ON gri.gri_grn_id = g.grn_id AND gri.gri_acc_year = g.grn_acc_year
    LEFT JOIN LATERAL (
      SELECT SUM(ri.pri_qty) AS qty, SUM(ri.pri_free_qty) AS free, SUM(ri.pri_taxable_amt) AS value
        FROM purchase.pur_return_item ri
        JOIN purchase.pur_return pr ON pr.pr_id = ri.pri_pr_id AND pr.pr_acc_year = ri.pri_acc_year
       WHERE ri.pri_src_doc_type = 'GRN' AND ri.pri_src_item_id = gri.gri_id AND NOT ri.pri_is_deleted
         AND pr.pr_status = 'POSTED' AND NOT pr.pr_is_deleted) ret ON true
    LEFT JOIN LATERAL (
      SELECT s.psh_id, s.psh_qty_base,
             (SELECT SUM(i.psri_qty * i.psri_to_base_factor) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_base,
             (SELECT SUM(i.psri_value) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_value,
             (SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted) AS closed_base
        FROM purchase.pur_shortage s
       WHERE s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = gri.gri_id AND s.psh_src_doc_year = gri.gri_acc_year
         AND s.psh_reason = 'SHORT_CHALLAN' AND s.psh_bill_item_id IS NULL AND NOT s.psh_is_deleted
       LIMIT 1) sh ON true
    LEFT JOIN LATERAL (
      SELECT p.pi_id, p.pi_acc_year, p.pi_refno
        FROM purchase.pur_invoice_item x
        JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
       WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
         AND NOT p.pi_is_deleted AND p.pi_status = 'DRAFT'
       ORDER BY p.pi_created_on, p.pi_id
       LIMIT 1) dr ON true
   WHERE g.grn_company_id::text = 'icompany_id'
     AND g.grn_branch_id::text = 'ibranch_id'
     AND g.grn_status = 'POSTED'
     AND NOT g.grn_is_deleted
     AND NOT gri.gri_is_deleted
     AND (NULLIF('igodown_id', '') IS NULL OR g.grn_godown_id::text = 'igodown_id')
     AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
     AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
     AND NOT EXISTS (SELECT 1 FROM purchase.pur_invoice_item x
                       JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
                      WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
                        AND NOT p.pi_is_deleted AND p.pi_status = 'POSTED')
), grn_open AS (
  SELECT l.*,
         (l.grn_supplier_id::text = 'iunknown_supplier_id') AS is_unknown_supplier,
         round(l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
               + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) AS open_qty,
         l.gri_value - l.returned_value + l.short_rcv_value AS open_value,
         CASE WHEN l.short_id IS NULL THEN 0
              ELSE round(GREATEST(0, l.short_qty_base - l.short_rcv_base - l.short_closed_base)
                         / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) END AS short_open_qty,
         CASE WHEN l.gri_excess_action = 'HOLD_FOR_BILL' THEN l.gri_excess_qty ELSE 0 END AS excess_held_qty
    FROM grn_lines l
   WHERE l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
         + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1) > 0
)
SELECT o.grn_id::text AS grn_id,
       o.grn_acc_year::text AS grn_acc_year,
       o.gri_id::text AS gri_id,
       o.gri_acc_year::text AS gri_acc_year,
       o.gri_line_no AS gri_line_no,
       o.grn_refno AS grn_refno,
       o.grn_doc_date AS grn_doc_date,
       (current_date - o.grn_doc_date) AS days,
       o.grn_supplier_id::text AS supplier_id,
       COALESCE(s.sup_name, '') AS supplier_name,
       o.is_unknown_supplier AS is_unknown_supplier,
       COALESCE(o.grn_vehicle_no, '') AS vehicle_no,
       COALESCE(ar.arm_name, '') AS area_name,
       o.gri_item_id::text AS item_id,
       im.item_name_en AS item_name,
       o.gri_uom_id::text AS uom_id,
       COALESCE(um.unit_name, '') AS unit_name,
       o.open_qty AS qty,
       o.gri_provisional_rate AS provisional_rate,
       o.open_value AS open_value,
       CASE WHEN o.draft_bill_id IS NULL THEN 'NOT_BILLED' ELSE 'ON_DRAFT_BILL' END AS status,
       COALESCE(o.draft_bill_refno, '') AS draft_bill_refno,
       o.draft_bill_id::text AS draft_bill_id,
       o.draft_bill_acc_year::text AS draft_bill_acc_year,
       COALESCE(o.grn_challan_no, '') AS challan_no,
       COALESCE(po.po_refno, '') AS po_refno,
       o.excess_held_qty AS excess_held_qty,
       o.short_open_qty AS short_open_qty,
       o.gri_damaged_qty AS damaged_qty,
       o.grn_godown_id::text AS godown_id,
       row_number() OVER (ORDER BY o.is_unknown_supplier DESC, o.grn_doc_date, o.grn_refno, o.gri_line_no, o.gri_id)::integer AS row_rank
  FROM grn_open o
  LEFT JOIN purchase.suppliers s ON s.sup_id = o.grn_supplier_id
  JOIN inventory.item_master im ON im.item_id = o.gri_item_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = o.gri_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
  LEFT JOIN sales.area_master ar ON ar.arm_id = o.grn_area_id
  LEFT JOIN purchase.pur_order po ON o.gri_src_doc_type = 'PURCHASE_ORDER' AND po.po_id = o.gri_src_doc_id AND po.po_acc_year = o.gri_src_doc_year
 ORDER BY row_rank$g232$),
(233, 'PENDING GRNS - SUPPLIERS',
 'Pending GRNs (menu 310) Suppliers panel: the open GRN lines of grid 232 (the same WITH grn_lines / grn_open base, copied unchanged from 232, the master) grouped per supplier: GRNs, lines, open value, oldest GRN date. SUPPLIER NOT KNOWN first, then by value (row_rank). Tokens as grid 232 (send every one, compared as text): icompany_id, ibranch_id, igodown_id, ifrom_date, ito_date, iunknown_supplier_id. Hidden: supplier_id, is_unknown_supplier, row_rank.',
 'row_rank', 'Ascending', 'Desktop', true, false, 'system',
$g233$WITH grn_lines AS (
  SELECT g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_doc_date, g.grn_supplier_id, g.grn_godown_id,
         g.grn_vehicle_no, g.grn_area_id, g.grn_challan_no,
         gri.gri_id, gri.gri_acc_year, gri.gri_line_no, gri.gri_item_id, gri.gri_uom_id, gri.gri_to_base_factor,
         gri.gri_received_qty, gri.gri_damaged_qty, gri.gri_free_qty, gri.gri_excess_qty, gri.gri_excess_action,
         gri.gri_provisional_rate, gri.gri_value, gri.gri_src_doc_type, gri.gri_src_doc_id, gri.gri_src_doc_year,
         COALESCE(ret.qty, 0) AS returned_qty,
         COALESCE(ret.free, 0) AS returned_free,
         COALESCE(ret.value, 0) AS returned_value,
         sh.psh_id AS short_id,
         sh.psh_qty_base AS short_qty_base,
         COALESCE(sh.rcv_base, 0) AS short_rcv_base,
         COALESCE(sh.rcv_value, 0) AS short_rcv_value,
         COALESCE(sh.closed_base, 0) AS short_closed_base,
         dr.pi_id AS draft_bill_id,
         dr.pi_acc_year AS draft_bill_acc_year,
         dr.pi_refno AS draft_bill_refno
    FROM purchase.pur_grn g
    JOIN purchase.pur_grn_item gri ON gri.gri_grn_id = g.grn_id AND gri.gri_acc_year = g.grn_acc_year
    LEFT JOIN LATERAL (
      SELECT SUM(ri.pri_qty) AS qty, SUM(ri.pri_free_qty) AS free, SUM(ri.pri_taxable_amt) AS value
        FROM purchase.pur_return_item ri
        JOIN purchase.pur_return pr ON pr.pr_id = ri.pri_pr_id AND pr.pr_acc_year = ri.pri_acc_year
       WHERE ri.pri_src_doc_type = 'GRN' AND ri.pri_src_item_id = gri.gri_id AND NOT ri.pri_is_deleted
         AND pr.pr_status = 'POSTED' AND NOT pr.pr_is_deleted) ret ON true
    LEFT JOIN LATERAL (
      SELECT s.psh_id, s.psh_qty_base,
             (SELECT SUM(i.psri_qty * i.psri_to_base_factor) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_base,
             (SELECT SUM(i.psri_value) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_value,
             (SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted) AS closed_base
        FROM purchase.pur_shortage s
       WHERE s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = gri.gri_id AND s.psh_src_doc_year = gri.gri_acc_year
         AND s.psh_reason = 'SHORT_CHALLAN' AND s.psh_bill_item_id IS NULL AND NOT s.psh_is_deleted
       LIMIT 1) sh ON true
    LEFT JOIN LATERAL (
      SELECT p.pi_id, p.pi_acc_year, p.pi_refno
        FROM purchase.pur_invoice_item x
        JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
       WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
         AND NOT p.pi_is_deleted AND p.pi_status = 'DRAFT'
       ORDER BY p.pi_created_on, p.pi_id
       LIMIT 1) dr ON true
   WHERE g.grn_company_id::text = 'icompany_id'
     AND g.grn_branch_id::text = 'ibranch_id'
     AND g.grn_status = 'POSTED'
     AND NOT g.grn_is_deleted
     AND NOT gri.gri_is_deleted
     AND (NULLIF('igodown_id', '') IS NULL OR g.grn_godown_id::text = 'igodown_id')
     AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
     AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
     AND NOT EXISTS (SELECT 1 FROM purchase.pur_invoice_item x
                       JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
                      WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
                        AND NOT p.pi_is_deleted AND p.pi_status = 'POSTED')
), grn_open AS (
  SELECT l.*,
         (l.grn_supplier_id::text = 'iunknown_supplier_id') AS is_unknown_supplier,
         round(l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
               + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) AS open_qty,
         l.gri_value - l.returned_value + l.short_rcv_value AS open_value,
         CASE WHEN l.short_id IS NULL THEN 0
              ELSE round(GREATEST(0, l.short_qty_base - l.short_rcv_base - l.short_closed_base)
                         / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) END AS short_open_qty,
         CASE WHEN l.gri_excess_action = 'HOLD_FOR_BILL' THEN l.gri_excess_qty ELSE 0 END AS excess_held_qty
    FROM grn_lines l
   WHERE l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
         + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1) > 0
)
SELECT o.grn_supplier_id::text AS supplier_id,
       COALESCE(s.sup_name, '') AS supplier_name,
       o.is_unknown_supplier AS is_unknown_supplier,
       count(DISTINCT o.grn_id)::integer AS grns,
       count(*)::integer AS lines,
       sum(o.open_value) AS open_value,
       min(o.grn_doc_date) AS oldest_date,
       row_number() OVER (ORDER BY o.is_unknown_supplier DESC, sum(o.open_value) DESC, COALESCE(s.sup_name, ''), o.grn_supplier_id)::integer AS row_rank
  FROM grn_open o
  LEFT JOIN purchase.suppliers s ON s.sup_id = o.grn_supplier_id
 GROUP BY o.grn_supplier_id, s.sup_name, o.is_unknown_supplier
 ORDER BY row_rank$g233$),
(234, 'PENDING GRNS - ITEM-WISE',
 'Pending GRNs (menu 310) Item-wise tab: the open GRN lines of grid 232 (the same WITH grn_lines / grn_open base, copied unchanged from 232, the master) grouped per item x unit x supplier (SUPPLIER NOT KNOWN is its own supplier): GRN lines, qty in that unit, open value, oldest GRN date and its days. By item, then oldest GRN first, then supplier (row_rank). Tokens as grid 232 (send every one, compared as text): icompany_id, ibranch_id, igodown_id, ifrom_date, ito_date, iunknown_supplier_id. Hidden: item_id, uom_id, supplier_id, is_unknown_supplier, row_rank.',
 'row_rank', 'Ascending', 'Desktop', true, false, 'system',
$g234$WITH grn_lines AS (
  SELECT g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_doc_date, g.grn_supplier_id, g.grn_godown_id,
         g.grn_vehicle_no, g.grn_area_id, g.grn_challan_no,
         gri.gri_id, gri.gri_acc_year, gri.gri_line_no, gri.gri_item_id, gri.gri_uom_id, gri.gri_to_base_factor,
         gri.gri_received_qty, gri.gri_damaged_qty, gri.gri_free_qty, gri.gri_excess_qty, gri.gri_excess_action,
         gri.gri_provisional_rate, gri.gri_value, gri.gri_src_doc_type, gri.gri_src_doc_id, gri.gri_src_doc_year,
         COALESCE(ret.qty, 0) AS returned_qty,
         COALESCE(ret.free, 0) AS returned_free,
         COALESCE(ret.value, 0) AS returned_value,
         sh.psh_id AS short_id,
         sh.psh_qty_base AS short_qty_base,
         COALESCE(sh.rcv_base, 0) AS short_rcv_base,
         COALESCE(sh.rcv_value, 0) AS short_rcv_value,
         COALESCE(sh.closed_base, 0) AS short_closed_base,
         dr.pi_id AS draft_bill_id,
         dr.pi_acc_year AS draft_bill_acc_year,
         dr.pi_refno AS draft_bill_refno
    FROM purchase.pur_grn g
    JOIN purchase.pur_grn_item gri ON gri.gri_grn_id = g.grn_id AND gri.gri_acc_year = g.grn_acc_year
    LEFT JOIN LATERAL (
      SELECT SUM(ri.pri_qty) AS qty, SUM(ri.pri_free_qty) AS free, SUM(ri.pri_taxable_amt) AS value
        FROM purchase.pur_return_item ri
        JOIN purchase.pur_return pr ON pr.pr_id = ri.pri_pr_id AND pr.pr_acc_year = ri.pri_acc_year
       WHERE ri.pri_src_doc_type = 'GRN' AND ri.pri_src_item_id = gri.gri_id AND NOT ri.pri_is_deleted
         AND pr.pr_status = 'POSTED' AND NOT pr.pr_is_deleted) ret ON true
    LEFT JOIN LATERAL (
      SELECT s.psh_id, s.psh_qty_base,
             (SELECT SUM(i.psri_qty * i.psri_to_base_factor) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_base,
             (SELECT SUM(i.psri_value) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_value,
             (SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted) AS closed_base
        FROM purchase.pur_shortage s
       WHERE s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = gri.gri_id AND s.psh_src_doc_year = gri.gri_acc_year
         AND s.psh_reason = 'SHORT_CHALLAN' AND s.psh_bill_item_id IS NULL AND NOT s.psh_is_deleted
       LIMIT 1) sh ON true
    LEFT JOIN LATERAL (
      SELECT p.pi_id, p.pi_acc_year, p.pi_refno
        FROM purchase.pur_invoice_item x
        JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
       WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
         AND NOT p.pi_is_deleted AND p.pi_status = 'DRAFT'
       ORDER BY p.pi_created_on, p.pi_id
       LIMIT 1) dr ON true
   WHERE g.grn_company_id::text = 'icompany_id'
     AND g.grn_branch_id::text = 'ibranch_id'
     AND g.grn_status = 'POSTED'
     AND NOT g.grn_is_deleted
     AND NOT gri.gri_is_deleted
     AND (NULLIF('igodown_id', '') IS NULL OR g.grn_godown_id::text = 'igodown_id')
     AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
     AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
     AND NOT EXISTS (SELECT 1 FROM purchase.pur_invoice_item x
                       JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
                      WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
                        AND NOT p.pi_is_deleted AND p.pi_status = 'POSTED')
), grn_open AS (
  SELECT l.*,
         (l.grn_supplier_id::text = 'iunknown_supplier_id') AS is_unknown_supplier,
         round(l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
               + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) AS open_qty,
         l.gri_value - l.returned_value + l.short_rcv_value AS open_value,
         CASE WHEN l.short_id IS NULL THEN 0
              ELSE round(GREATEST(0, l.short_qty_base - l.short_rcv_base - l.short_closed_base)
                         / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) END AS short_open_qty,
         CASE WHEN l.gri_excess_action = 'HOLD_FOR_BILL' THEN l.gri_excess_qty ELSE 0 END AS excess_held_qty
    FROM grn_lines l
   WHERE l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
         + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1) > 0
)
SELECT o.gri_item_id::text AS item_id,
       im.item_name_en AS item_name,
       o.gri_uom_id::text AS uom_id,
       COALESCE(um.unit_name, '') AS unit_name,
       o.grn_supplier_id::text AS supplier_id,
       COALESCE(s.sup_name, '') AS supplier_name,
       o.is_unknown_supplier AS is_unknown_supplier,
       count(*)::integer AS lines,
       sum(o.open_qty) AS qty,
       sum(o.open_value) AS open_value,
       min(o.grn_doc_date) AS oldest_date,
       (current_date - min(o.grn_doc_date)) AS days,
       row_number() OVER (ORDER BY im.item_name_en, min(o.grn_doc_date), COALESCE(s.sup_name, ''), o.gri_item_id, o.gri_uom_id, o.grn_supplier_id)::integer AS row_rank
  FROM grn_open o
  JOIN inventory.item_master im ON im.item_id = o.gri_item_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = o.gri_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
  LEFT JOIN purchase.suppliers s ON s.sup_id = o.grn_supplier_id
 GROUP BY o.gri_item_id, im.item_name_en, o.gri_uom_id, um.unit_name, o.grn_supplier_id, s.sup_name, o.is_unknown_supplier
 ORDER BY row_rank$g234$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_notes, grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, v.fld, false, 'system'
  FROM (VALUES
    ('01a2129c-2320-7000-8000-000000232001'::uuid, 232::bigint, 1::integer, 'GRN id'::text, 'grn_id'::text, 'Text'::text, 0.00::numeric, 'Left'::text, false::boolean, false::boolean, 'MAIN LIST - PENDING GRN LINES'::text)
   ,('01a2129c-2320-7000-8000-000000232002', 232,  2, 'GRN year'        , 'grn_acc_year'        , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232003', 232,  3, 'Line id'         , 'gri_id'              , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232004', 232,  4, 'Line year'       , 'gri_acc_year'        , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232005', 232,  5, 'Line'            , 'gri_line_no'         , 'Number'         ,   0.00, 'Right' , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232006', 232,  6, 'GRN no'          , 'grn_refno'           , 'Text'           ,  10.06, 'Left'  , true , true , 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232007', 232,  7, 'Date'            , 'grn_doc_date'        , 'Date'           ,   5.03, 'Left'  , true , false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232008', 232,  8, 'Days'            , 'days'                , 'Number'         ,   2.71, 'Right' , true , false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232009', 232,  9, 'Supplier id'     , 'supplier_id'         , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232010', 232, 10, 'Supplier'        , 'supplier_name'       , 'Text'           ,  10.58, 'Left'  , true , true , 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232011', 232, 11, 'Not known'       , 'is_unknown_supplier' , 'Boolean'        ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232012', 232, 12, 'Vehicle no'      , 'vehicle_no'          , 'Text'           ,   6.19, 'Left'  , true , true , 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232013', 232, 13, 'Area'            , 'area_name'           , 'Text'           ,   5.93, 'Left'  , true , true , 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232014', 232, 14, 'Item id'         , 'item_id'             , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232015', 232, 15, 'Item'            , 'item_name'           , 'Text'           ,   9.93, 'Left'  , true , true , 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232016', 232, 16, 'Unit id'         , 'uom_id'              , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232017', 232, 17, 'Unit'            , 'unit_name'           , 'Text'           ,   3.35, 'Left'  , true , false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232018', 232, 18, 'Qty'             , 'qty'                 , 'Number'         ,   3.22, 'Right' , true , false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232019', 232, 19, 'Rate'            , 'provisional_rate'    , 'NumericDecimal' ,   4.13, 'Right' , true , false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232020', 232, 20, 'Open value'      , 'open_value'          , 'Currency'       ,   5.42, 'Right' , true , false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232021', 232, 21, 'Status'          , 'status'              , 'Text'           ,   6.71, 'Left'  , true , true , 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232022', 232, 22, 'Draft bill'      , 'draft_bill_refno'    , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232023', 232, 23, 'Draft bill id'   , 'draft_bill_id'       , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232024', 232, 24, 'Draft bill year' , 'draft_bill_acc_year' , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232025', 232, 25, 'Challan no'      , 'challan_no'          , 'Text'           ,   5.55, 'Left'  , true , true , 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232026', 232, 26, 'PO no'           , 'po_refno'            , 'Text'           ,   9.67, 'Left'  , true , true , 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232027', 232, 27, 'Excess held'     , 'excess_held_qty'     , 'Number'         ,   0.00, 'Right' , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232028', 232, 28, 'Short'           , 'short_open_qty'      , 'Number'         ,   0.00, 'Right' , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232029', 232, 29, 'Damaged'         , 'damaged_qty'         , 'Number'         ,   0.00, 'Right' , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232030', 232, 30, 'Godown id'       , 'godown_id'           , 'Text'           ,   0.00, 'Left'  , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2320-7000-8000-000000232031', 232, 31, 'Rank'            , 'row_rank'            , 'Number'         ,   0.00, 'Right' , false, false, 'MAIN LIST - PENDING GRN LINES')
   ,('01a2129c-2330-7000-8000-000000233001', 233,  1, 'Supplier id'     , 'supplier_id'         , 'Text'           ,   0.00, 'Left'  , false, false, 'PENDING GRNS - SUPPLIERS')
   ,('01a2129c-2330-7000-8000-000000233002', 233,  2, 'Supplier'        , 'supplier_name'       , 'Text'           ,  43.00, 'Left'  , true , true , 'PENDING GRNS - SUPPLIERS')
   ,('01a2129c-2330-7000-8000-000000233003', 233,  3, 'Not known'       , 'is_unknown_supplier' , 'Boolean'        ,   0.00, 'Left'  , false, false, 'PENDING GRNS - SUPPLIERS')
   ,('01a2129c-2330-7000-8000-000000233004', 233,  4, 'GRNs'            , 'grns'                , 'Number'         ,   8.00, 'Right' , true , false, 'PENDING GRNS - SUPPLIERS')
   ,('01a2129c-2330-7000-8000-000000233005', 233,  5, 'Lines'           , 'lines'               , 'Number'         ,   9.00, 'Right' , true , false, 'PENDING GRNS - SUPPLIERS')
   ,('01a2129c-2330-7000-8000-000000233006', 233,  6, 'Value'           , 'open_value'          , 'Currency'       ,  17.50, 'Right' , true , false, 'PENDING GRNS - SUPPLIERS')
   ,('01a2129c-2330-7000-8000-000000233007', 233,  7, 'Oldest'          , 'oldest_date'         , 'Date'           ,  22.50, 'Right' , true , false, 'PENDING GRNS - SUPPLIERS')
   ,('01a2129c-2330-7000-8000-000000233008', 233,  8, 'Rank'            , 'row_rank'            , 'Number'         ,   0.00, 'Right' , false, false, 'PENDING GRNS - SUPPLIERS')
   ,('01a2129c-2340-7000-8000-000000234001', 234,  1, 'Item id'         , 'item_id'             , 'Text'           ,   0.00, 'Left'  , false, false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234002', 234,  2, 'Item'            , 'item_name'           , 'Text'           ,  23.63, 'Left'  , true , true , 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234003', 234,  3, 'Unit id'         , 'uom_id'              , 'Text'           ,   0.00, 'Left'  , false, false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234004', 234,  4, 'Unit'            , 'unit_name'           , 'Text'           ,   6.58, 'Left'  , true , false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234005', 234,  5, 'Supplier id'     , 'supplier_id'         , 'Text'           ,   0.00, 'Left'  , false, false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234006', 234,  6, 'Supplier'        , 'supplier_name'       , 'Text'           ,  25.70, 'Left'  , true , true , 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234007', 234,  7, 'Not known'       , 'is_unknown_supplier' , 'Boolean'        ,   0.00, 'Left'  , false, false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234008', 234,  8, 'GRN lines'       , 'lines'               , 'Number'         ,   8.01, 'Right' , true , false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234009', 234,  9, 'Qty'             , 'qty'                 , 'Number'         ,   7.19, 'Right' , true , false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234010', 234, 10, 'Open value'      , 'open_value'          , 'Currency'       ,  10.28, 'Right' , true , false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234011', 234, 11, 'Oldest GRN'      , 'oldest_date'         , 'Date'           ,   9.86, 'Left'  , true , false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234012', 234, 12, 'Days'            , 'days'                , 'Number'         ,   5.75, 'Right' , true , false, 'PENDING GRNS - ITEM-WISE')
   ,('01a2129c-2340-7000-8000-000000234013', 234, 13, 'Rank'            , 'row_rank'            , 'Number'         ,   0.00, 'Right' , false, false, 'PENDING GRNS - ITEM-WISE')
       ) v(id, grid, no, name, fld, typ, width, align, visible, filter, grid_name)
 WHERE EXISTS (SELECT 1 FROM fixed.grid_details d
                WHERE d.grid_id = v.grid AND d.grid_name = v.grid_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.grid_columns e
                    WHERE e.grid_id = v.grid AND e.grid_column_number = v.no AND e.grid_column_is_deleted = false)
ON CONFLICT (grid_column_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));


-- ── 5 · ui_tables 99 / 100 + their columns (plan 4.2) ─────────────────────
INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES
    (99,  'PENDING GRNS - LINES', false, 'Desktop', true, false, 'system'),
    (100, 'PENDING GRNS - ITEMS', false, 'Desktop', true, false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
        ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
        ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, v.tbl, v.no, v.name, v.width, true, false, v.no, false, true, false, 'system'
  FROM (VALUES
    (3014::bigint, 99::bigint, 0::bigint, ''::text, 1.81::numeric, 'PENDING GRNS - LINES'::text)
   ,(3015,  99,  1, 'GRN no'     , 10.06, 'PENDING GRNS - LINES')
   ,(3016,  99,  2, 'Date'       ,  5.03, 'PENDING GRNS - LINES')
   ,(3017,  99,  3, 'Days'       ,  2.71, 'PENDING GRNS - LINES')
   ,(3018,  99,  4, 'Supplier'   , 10.58, 'PENDING GRNS - LINES')
   ,(3019,  99,  5, 'Vehicle no' ,  6.19, 'PENDING GRNS - LINES')
   ,(3020,  99,  6, 'Area'       ,  5.93, 'PENDING GRNS - LINES')
   ,(3021,  99,  7, 'Item'       ,  9.93, 'PENDING GRNS - LINES')
   ,(3022,  99,  8, 'Unit'       ,  3.35, 'PENDING GRNS - LINES')
   ,(3023,  99,  9, 'Qty'        ,  3.22, 'PENDING GRNS - LINES')
   ,(3024,  99, 10, 'Rate'       ,  4.13, 'PENDING GRNS - LINES')
   ,(3025,  99, 11, 'Open value' ,  5.42, 'PENDING GRNS - LINES')
   ,(3026,  99, 12, 'Status'     ,  6.71, 'PENDING GRNS - LINES')
   ,(3027,  99, 13, 'Challan no' ,  5.55, 'PENDING GRNS - LINES')
   ,(3028,  99, 14, 'PO no'      ,  9.67, 'PENDING GRNS - LINES')
   ,(3029,  99, 15, 'Notes'      ,  6.71, 'PENDING GRNS - LINES')
   ,(3030, 100,  0, 'Item'       , 23.63, 'PENDING GRNS - ITEMS')
   ,(3031, 100,  1, 'Unit'       ,  6.58, 'PENDING GRNS - ITEMS')
   ,(3032, 100,  2, 'Supplier'   , 25.70, 'PENDING GRNS - ITEMS')
   ,(3033, 100,  3, 'GRN lines'  ,  8.01, 'PENDING GRNS - ITEMS')
   ,(3034, 100,  4, 'Qty'        ,  7.19, 'PENDING GRNS - ITEMS')
   ,(3035, 100,  5, 'Open value' , 10.28, 'PENDING GRNS - ITEMS')
   ,(3036, 100,  6, 'Oldest GRN' ,  9.86, 'PENDING GRNS - ITEMS')
   ,(3037, 100,  7, 'Days'       ,  5.75, 'PENDING GRNS - ITEMS')
       ) v(id, tbl, no, name, width, tbl_name)
 WHERE EXISTS (SELECT 1 FROM fixed.ui_tables t
                WHERE t.ui_tbl_id = v.tbl AND t.ui_tbl_name = v.tbl_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e
                    WHERE e.ui_tbl_clm_table_id = v.tbl AND e.ui_tbl_clm_no = v.no AND e.ui_tbl_clm_is_deleted = false)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.ui_tables', 'ui_tbl_id'),
              GREATEST((SELECT COALESCE(max(ui_tbl_id), 1) FROM fixed.ui_tables),
                       (SELECT last_value FROM fixed.ui_tables_ui_tbl_id_seq)));
SELECT setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'),
              GREATEST((SELECT COALESCE(max(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns),
                       (SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq)));
