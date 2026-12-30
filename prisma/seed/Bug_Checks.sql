-- Seed: audit.bug_check -- the bug capture rules (Rules v1, 34 rules: T3 added 2026-12-16, M16 2026-12-23, T4 and T5 2026-12-25, T6 and T7 2026-12-26, M17 2026-12-27, T8 2026-12-29).
--
-- Plan of record: Shared/Prathap/admin/bug-capture/plan-bug-capture-2026-12-03.md (P1, Rules v1
-- with D4 / D5 handed over by the date rule P2-1 on 04-12). The table is migration
-- 20261213200000_bug_capture. The server's bug check runner (P2) runs every active rule
-- read-only with a statement timeout: nightly at 02:00, at startup when the last run is over
-- 20 hours old, and on Run checks now (menu 311, CREATE).
--
-- Every rule takes $1 = since (timestamptz; the runner passes 01/04 of the current year, IST)
-- and $2 = skip test data (boolean; true when NODE_ENV is not production: party / item /
-- ledger / company names starting ZT, E2E or ZZ, and remarks holding ZT- / E2E-, are left out),
-- and returns company_id uuid, branch_id uuid, doc_type text, doc_id text, doc_acc_year text,
-- doc_no text, user_id uuid, message text, detail jsonb. Master rules (M) check every live row
-- whatever $1 says. No comment, no ';' inside a rule.
--
-- This file owns the rules: ON CONFLICT (bc_code) DO UPDATE of title, area, severity, doc type,
-- sort and SQL only when one of them differs; bc_active is NEVER written here (a site may switch
-- a noisy rule off and keeps it off). A code no longer in this file is deleted (its open
-- Bug Log rows are closed by the runner's next pass, P2).
--
-- M16 (20261223130000_purchase_bill_read): purchase.pur_bill_layout and pur_supplier_item_name keep ONE live
-- row per company + supplier + key by their uuid v5 id alone (no UNIQUE, the offline rule); this rule is the
-- net under it. The bill read log (pur_bill_read_log) is no document and has no rule.
--
-- USER RULE 12-03 (erp-bug-checks-change-with-code): a new transaction form, a renamed or
-- dropped column, or a posting change updates this file in the same commit.
-- Runs after the listed seeds (not in seed.manifest.json: name order, mode always).

BEGIN;

INSERT INTO audit.bug_check AS b
    (bc_code, bc_title, bc_area, bc_severity, bc_doc_type, bc_sort, bc_sql)
VALUES
     ('G1', 'Posted voucher: debit is not equal to credit, or its lines do not add up to its totals', 'TXN', 'BUG', 'VOUCHER', 10,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
vb AS (
  SELECT t0.vchr_type_id,
         r.vchr_type_id AS base_id,
         r.vchr_type_code AS base_code,
         CASE WHEN NOT r.vchr_affects_accounts THEN 'NUMBERING_ONLY'
              WHEN r.vchr_in_register THEN 'VOUCHER_REGISTER'
              ELSE 'DOCUMENT' END AS base_kind
    FROM accounts.acc_voucher_types t0
    LEFT JOIN accounts.acc_voucher_types t1 ON t1.vchr_type_id = t0.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t2 ON t2.vchr_type_id = t1.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t3 ON t3.vchr_type_id = t2.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types r
      ON r.vchr_type_id = CASE WHEN t0.vchr_parent_id IS NULL THEN t0.vchr_type_id
                               WHEN t1.vchr_parent_id IS NULL THEN t1.vchr_type_id
                               WHEN t2.vchr_parent_id IS NULL THEN t2.vchr_type_id
                               WHEN t3.vchr_parent_id IS NULL THEN t3.vchr_type_id END
),
h AS (
  SELECT h.avh_company_id, h.avh_branch_id, h.avh_voucher_id, h.avh_acc_year, h.avh_voucher_refno,
         h.avh_voucher_type_id, h.avh_user_id, h.avh_total_debit, h.avh_total_credit
    FROM accounts.acc_voucher_header h
    CROSS JOIN p
    LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = h.avh_party_id
   WHERE h.avh_voucher_status = 'POSTED'
     AND h.avh_is_deleted = false
     AND COALESCE(h.avh_modified_on, h.avh_created_on) >= $1::timestamptz
     AND h.avh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND NOT (p.skip_test AND (COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)'
                               OR COALESCE(h.avh_remarks, '') ~* '(^|[^a-z0-9])(zt|e2e)'))
),
ln AS (
  SELECT l.av_voucher_id, l.av_acc_year,
         COALESCE(sum(l.av_amount) FILTER (WHERE l.av_dr_cr = 'DR'), 0) AS line_dr,
         COALESCE(sum(l.av_amount) FILTER (WHERE l.av_dr_cr = 'CR'), 0) AS line_cr,
         count(*) AS line_count
    FROM accounts.acc_vouchers l
   WHERE l.av_is_deleted = false
     AND l.av_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (l.av_voucher_id, l.av_acc_year) IN (SELECT h.avh_voucher_id, h.avh_acc_year FROM h)
   GROUP BY l.av_voucher_id, l.av_acc_year
)
SELECT h.avh_company_id AS company_id,
       h.avh_branch_id AS branch_id,
       'VOUCHER'::text AS doc_type,
       h.avh_voucher_id::text AS doc_id,
       h.avh_acc_year::text AS doc_acc_year,
       h.avh_voucher_refno::text AS doc_no,
       h.avh_user_id AS user_id,
       format('Posted voucher %s does not balance: its lines are debit %s and credit %s (header %s / %s).',
              h.avh_voucher_refno, ln.line_dr, ln.line_cr, h.avh_total_debit, h.avh_total_credit) AS message,
       jsonb_build_object('voucher_type_id', h.avh_voucher_type_id, 'voucher_base_type_id', vb.base_id,
                          'voucher_base_type_code', vb.base_code, 'voucher_base_kind', vb.base_kind,
                          'line_count', ln.line_count,
                          'line_dr', ln.line_dr, 'line_cr', ln.line_cr,
                          'total_debit', h.avh_total_debit, 'total_credit', h.avh_total_credit) AS detail
  FROM h
  JOIN ln ON ln.av_voucher_id = h.avh_voucher_id AND ln.av_acc_year = h.avh_acc_year
  LEFT JOIN vb ON vb.vchr_type_id = h.avh_voucher_type_id
 WHERE ln.line_dr <> ln.line_cr OR ln.line_dr <> h.avh_total_debit OR ln.line_cr <> h.avh_total_credit$rule$)
    ,('G2', 'Posted voucher with no ledger lines', 'TXN', 'BUG', 'VOUCHER', 20,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
vb AS (
  SELECT t0.vchr_type_id,
         r.vchr_type_id AS base_id,
         r.vchr_type_code AS base_code,
         CASE WHEN NOT r.vchr_affects_accounts THEN 'NUMBERING_ONLY'
              WHEN r.vchr_in_register THEN 'VOUCHER_REGISTER'
              ELSE 'DOCUMENT' END AS base_kind
    FROM accounts.acc_voucher_types t0
    LEFT JOIN accounts.acc_voucher_types t1 ON t1.vchr_type_id = t0.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t2 ON t2.vchr_type_id = t1.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t3 ON t3.vchr_type_id = t2.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types r
      ON r.vchr_type_id = CASE WHEN t0.vchr_parent_id IS NULL THEN t0.vchr_type_id
                               WHEN t1.vchr_parent_id IS NULL THEN t1.vchr_type_id
                               WHEN t2.vchr_parent_id IS NULL THEN t2.vchr_type_id
                               WHEN t3.vchr_parent_id IS NULL THEN t3.vchr_type_id END
)
SELECT h.avh_company_id AS company_id,
       h.avh_branch_id AS branch_id,
       'VOUCHER'::text AS doc_type,
       h.avh_voucher_id::text AS doc_id,
       h.avh_acc_year::text AS doc_acc_year,
       h.avh_voucher_refno::text AS doc_no,
       h.avh_user_id AS user_id,
       format('Voucher %s dated %s is posted for %s with no ledger lines.',
              h.avh_voucher_refno, to_char(h.avh_voucher_date, 'DD-MM-YYYY'), h.avh_total_debit) AS message,
       jsonb_build_object('voucher_type_id', h.avh_voucher_type_id, 'voucher_base_type_id', vb.base_id,
                          'voucher_base_type_code', vb.base_code, 'voucher_base_kind', vb.base_kind,
                          'src_doc_type', h.avh_src_doc_type,
                          'src_doc_id', h.avh_src_doc_id, 'doc_amount', h.avh_doc_amount) AS detail
  FROM accounts.acc_voucher_header h
  CROSS JOIN p
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = h.avh_party_id
  LEFT JOIN vb ON vb.vchr_type_id = h.avh_voucher_type_id
 WHERE h.avh_voucher_status = 'POSTED'
   AND h.avh_is_deleted = false
   AND COALESCE(h.avh_modified_on, h.avh_created_on) >= $1::timestamptz
   AND h.avh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
   AND NOT EXISTS (SELECT 1
                     FROM accounts.acc_vouchers l
                    WHERE l.av_voucher_id = h.avh_voucher_id
                      AND l.av_acc_year = h.avh_acc_year
                      AND l.av_is_deleted = false)
   AND NOT EXISTS (SELECT 1
                     FROM accounts.acc_voucher_header o
                     JOIN accounts.acc_voucher_types t ON t.vchr_type_id = o.avh_voucher_type_id
                     LEFT JOIN accounts.acc_voucher_types tp ON tp.vchr_type_id = t.vchr_parent_id
                     JOIN accounts.acc_voucher_header c
                       ON c.avh_against_voucher_id = o.avh_voucher_id
                      AND c.avh_voucher_type_id = o.avh_voucher_type_id
                      AND c.avh_is_deleted = false
                      AND c.avh_voucher_status IN ('POSTED', 'CANCELLED')
                      AND c.avh_voucher_id IS DISTINCT FROM o.avh_reversal_voucher_id
                    WHERE COALESCE(tp.vchr_type_code, t.vchr_type_code) IN ('Rct', 'Pmt')
                      AND o.avh_is_deleted = false
                      AND ((o.avh_voucher_id = h.avh_voucher_id AND o.avh_acc_year = h.avh_acc_year)
                           OR (o.avh_voucher_id = h.avh_against_voucher_id
                               AND o.avh_acc_year = h.avh_against_acc_year
                               AND o.avh_reversal_voucher_id = h.avh_voucher_id))
                      AND NOT EXISTS (SELECT 1
                                        FROM accounts.acc_vouchers ol
                                       WHERE ol.av_voucher_id = o.avh_voucher_id
                                         AND ol.av_acc_year = o.avh_acc_year
                                         AND ol.av_is_deleted = false)
                      AND EXISTS (SELECT 1
                                    FROM accounts.acc_vouchers cl
                                   WHERE cl.av_voucher_id = c.avh_voucher_id
                                     AND cl.av_acc_year = c.avh_acc_year
                                     AND cl.av_is_deleted = false))
   AND NOT (p.skip_test AND (COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)'
                             OR COALESCE(h.avh_remarks, '') ~* '(^|[^a-z0-9])(zt|e2e)'))$rule$)
    ,('G3', 'Stock voucher: no lines, no stock entry, or header qty / line count not the sum of its lines', 'TXN', 'BUG', NULL, 30,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
v AS (
  SELECT h.svh_company_id, h.svh_branch_id, h.svh_to_branch_id, h.svh_id, h.svh_acc_year, h.svh_refno, h.svh_voucher_type,
         h.svh_created_by, h.svh_line_count, h.svh_total_qty, h.svh_link_src_doc_type, h.svh_link_src_doc_id,
         ln.live_lines, ln.line_qty, ln.variance_lines,
         EXISTS (SELECT 1
                   FROM stock.stock_ledger s
                  WHERE s.sml_src_doc_id = h.svh_id
                    AND s.sml_acc_year = h.svh_acc_year
                    AND s.sml_is_deleted = false) AS has_ledger
    FROM stock.stock_voucher h
    CROSS JOIN p
    LEFT JOIN accounts.acc_ledger_master sl ON sl.led_id = h.svh_supplier_id
    CROSS JOIN LATERAL (
      SELECT count(*) AS live_lines,
             COALESCE(sum(i.svi_base_qty + COALESCE(i.svi_free_base_qty, 0)), 0) AS line_qty,
             count(*) FILTER (WHERE COALESCE(i.svi_diff_qty, 0) <> 0) AS variance_lines
        FROM stock.stock_voucher_item i
       WHERE i.svi_voucher_id = h.svh_id
         AND i.svi_acc_year = h.svh_acc_year
         AND i.svi_is_deleted = false) ln
   WHERE h.svh_status IN ('POSTED', 'IN_TRANSIT', 'RECEIVED')
     AND h.svh_is_deleted = false
     AND COALESCE(h.svh_modified_on, h.svh_created_on) >= $1::timestamptz
     AND h.svh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND NOT (p.skip_test AND (COALESCE(sl.led_name, '') ~* '^\s*(zt|e2e|zz)'
                               OR COALESCE(h.svh_remarks, '') ~* '(^|[^a-z0-9])(zt|e2e)'
                               OR COALESCE(h.svh_party_ref, '') ~* '^\s*(zt|e2e|zz)'))
),
w AS (
  SELECT v.*,
         NOT v.has_ledger AND (v.svh_voucher_type <> 'PHYSICAL' OR v.variance_lines > 0) AS no_ledger
    FROM v
)
SELECT v.svh_company_id AS company_id,
       v.svh_branch_id AS branch_id,
       (CASE WHEN v.svh_voucher_type = 'TRANSFER_OUT'
              THEN CASE WHEN v.svh_to_branch_id IS NOT NULL AND v.svh_to_branch_id <> v.svh_branch_id
                        THEN 'BRANCH_OUTWARD' ELSE 'STOCK_TRANSFER' END
              ELSE 'STOCK_' || v.svh_voucher_type END)::text AS doc_type,
       v.svh_id::text AS doc_id,
       v.svh_acc_year::text AS doc_acc_year,
       v.svh_refno::text AS doc_no,
       CASE WHEN v.svh_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v.svh_created_by::uuid END AS user_id,
       CASE WHEN v.live_lines = 0 THEN format('Stock entry %s is posted with no lines.', v.svh_refno)
            WHEN v.no_ledger THEN format('Stock entry %s is posted but moved no stock (no stock ledger rows).', v.svh_refno)
            WHEN v.svh_line_count IS DISTINCT FROM v.live_lines
                 THEN format('Stock entry %s says %s lines but has %s.', v.svh_refno, v.svh_line_count, v.live_lines)
            ELSE format('Stock entry %s says quantity %s but its lines add up to %s.', v.svh_refno,
                        trim_scale(abs(v.svh_total_qty)), trim_scale(v.line_qty))
       END AS message,
       jsonb_build_object('voucher_type', v.svh_voucher_type, 'header_lines', v.svh_line_count,
                          'live_lines', v.live_lines, 'header_qty', v.svh_total_qty, 'line_qty', v.line_qty,
                          'has_ledger', v.has_ledger, 'variance_lines', v.variance_lines,
                          'link_doc_type', v.svh_link_src_doc_type, 'link_doc_id', v.svh_link_src_doc_id) AS detail
  FROM w v
 WHERE v.live_lines = 0
    OR v.no_ledger
    OR v.svh_line_count IS DISTINCT FROM v.live_lines
    OR (v.svh_voucher_type IN ('ISSUE', 'RECEIPT', 'OPENING', 'TRANSFER_OUT', 'TRANSFER_IN', 'DAMAGE',
                               'EXPIRY_WRITEOFF', 'REPACK_IN', 'REPACK_OUT')
        AND abs(v.svh_total_qty) <> v.line_qty)$rule$)
    ,('G4', 'Same document number twice in a GST series (not cancelled)', 'TXN', 'BUG', NULL, 40,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
d AS (
  SELECT 'SALE_BILL'::text AS doc_type, b.sb_id AS doc_id, b.sb_acc_year::text AS acc_year, b.sb_company_id AS company_id,
         b.sb_branch_id AS branch_id, b.sb_bill_refno::text AS doc_no, b.sb_bill_date AS doc_date, b.sb_user_id AS user_id,
         b.sb_cust_id AS party_id
    FROM sales.sale_bill b
   WHERE b.sb_status NOT IN ('DRAFT', 'CANCELLED') AND b.sb_is_deleted = false AND COALESCE(btrim(b.sb_bill_refno), '') <> ''
  UNION ALL
  SELECT 'SALE_RETURN', r.sr_id, r.sr_acc_year::text, r.sr_company_id, r.sr_branch_id, r.sr_return_refno::text, r.sr_return_date,
         r.sr_user_id, r.sr_cust_id
    FROM sales.sale_return r
   WHERE r.sr_status NOT IN ('DRAFT', 'CANCELLED') AND r.sr_is_deleted = false AND COALESCE(btrim(r.sr_return_refno), '') <> ''
  UNION ALL
  SELECT 'DELIVERY_CHALLAN', c.sdc_id, c.sdc_acc_year::text, c.sdc_company_id, c.sdc_branch_id, c.sdc_dc_refno::text, c.sdc_dc_date,
         c.sdc_user_id, c.sdc_cust_id
    FROM sales.sale_dc c
   WHERE c.sdc_status NOT IN ('DRAFT', 'CANCELLED') AND c.sdc_is_deleted = false AND COALESCE(btrim(c.sdc_dc_refno), '') <> ''
  UNION ALL
  SELECT 'DC_RETURN', x.sdr_id, x.sdr_acc_year::text, x.sdr_company_id, x.sdr_branch_id, x.sdr_return_refno::text, x.sdr_return_date,
         x.sdr_user_id, x.sdr_cust_id
    FROM sales.sale_dc_return x
   WHERE x.sdr_status NOT IN ('DRAFT', 'CANCELLED') AND x.sdr_is_deleted = false AND COALESCE(btrim(x.sdr_return_refno), '') <> ''
  UNION ALL
  SELECT 'PURCHASE_RETURN', q.pr_id, q.pr_acc_year::text, q.pr_company_id, q.pr_branch_id, q.pr_refno::text, q.pr_doc_date,
         CASE WHEN q.pr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN q.pr_created_by::uuid END,
         q.pr_supplier_id
    FROM purchase.pur_return q
   WHERE q.pr_status NOT IN ('DRAFT', 'CANCELLED') AND q.pr_is_deleted = false AND COALESCE(btrim(q.pr_refno), '') <> ''
),
k AS (
  SELECT d.*,
         COALESCE(NULLIF(btrim(br.br_gstin_no), ''), NULLIF(btrim(co.comp_gstin_no), ''), d.branch_id::text) AS gstin_key,
         count(*) OVER (PARTITION BY d.doc_type, d.company_id, d.acc_year, upper(btrim(d.doc_no)),
                        COALESCE(NULLIF(btrim(br.br_gstin_no), ''), NULLIF(btrim(co.comp_gstin_no), ''), d.branch_id::text)) AS same_no
    FROM d
    CROSS JOIN p
    LEFT JOIN public.branch_master br ON br.br_id = d.branch_id
    LEFT JOIN public.companys co ON co.comp_id = d.company_id
   WHERE make_date(right(d.acc_year, 4)::int, 3, 31) >= (p.since AT TIME ZONE 'Asia/Kolkata')::date
)
SELECT k.company_id,
       k.branch_id,
       k.doc_type,
       k.doc_id::text AS doc_id,
       k.acc_year AS doc_acc_year,
       k.doc_no,
       k.user_id,
       format('Number %s is used by %s %s documents of the same GSTIN in %s (this one dated %s).',
              k.doc_no, k.same_no, replace(replace(lower(replace(k.doc_type, '_', ' ')), 'grn', 'GRN'), 'dc return', 'DC return'), k.acc_year, to_char(k.doc_date, 'DD-MM-YYYY')) AS message,
       jsonb_build_object('same_no_count', k.same_no, 'gstin_key', k.gstin_key) AS detail
  FROM k
  CROSS JOIN p
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = k.party_id
 WHERE k.same_no > 1
   AND NOT (p.skip_test AND COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('D1', 'Posted document whose accounts voucher is missing or not posted', 'TXN', 'BUG', NULL, 50,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
cogs_mode AS (
  SELECT co.comp_id AS company_id,
         COALESCE((SELECT upper(btrim(v.asv_value))
                     FROM public.app_setting_value v
                    WHERE v.asv_setting_key = 'accounts.cogs_mode'
                      AND v.asv_scope = 'COMPANY'
                      AND v.asv_company_id = co.comp_id
                      AND v.asv_is_deleted = false
                    ORDER BY COALESCE(v.asv_modified_on, v.asv_created_on) DESC
                    LIMIT 1),
                  (SELECT upper(btrim(s.asd_default_value))
                     FROM public.app_setting_def s
                    WHERE s.asd_key = 'accounts.cogs_mode'),
                  'PERPETUAL') AS mode
    FROM public.companys co
),
d AS (
  SELECT 'SALE_BILL'::text AS doc_type, b.sb_id AS doc_id, b.sb_acc_year::text AS acc_year, b.sb_company_id AS company_id,
         b.sb_branch_id AS branch_id, b.sb_bill_refno::text AS doc_no, b.sb_bill_date AS doc_date, b.sb_user_id AS user_id,
         b.sb_cust_id AS party_id, b.sb_posted_voucher_id AS voucher_id, true AS needs_voucher
    FROM sales.sale_bill b
   WHERE b.sb_status = 'POSTED' AND b.sb_is_deleted = false
     AND COALESCE(b.sb_modified_on, b.sb_created_on) >= $1::timestamptz
     AND b.sb_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SALE_RETURN', r.sr_id, r.sr_acc_year::text, r.sr_company_id, r.sr_branch_id, r.sr_return_refno::text, r.sr_return_date,
         r.sr_user_id, r.sr_cust_id, r.sr_posted_voucher_id,
         COALESCE(r.sr_return_amt, 0) <> 0 OR (COALESCE(r.sr_total_cost, 0) > 0 AND cm.mode = 'PERPETUAL')
    FROM sales.sale_return r
    LEFT JOIN cogs_mode cm ON cm.company_id = r.sr_company_id
   WHERE r.sr_status = 'POSTED' AND r.sr_is_deleted = false
     AND COALESCE(r.sr_modified_on, r.sr_created_on) >= $1::timestamptz
     AND r.sr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DELIVERY_CHALLAN', c.sdc_id, c.sdc_acc_year::text, c.sdc_company_id, c.sdc_branch_id, c.sdc_dc_refno::text, c.sdc_dc_date,
         c.sdc_user_id, c.sdc_cust_id, c.sdc_posted_voucher_id,
         COALESCE(c.sdc_total_cost, 0) > 0 AND c.sdc_cust_id IS NOT NULL AND cm.mode = 'PERPETUAL'
    FROM sales.sale_dc c
    LEFT JOIN cogs_mode cm ON cm.company_id = c.sdc_company_id
   WHERE c.sdc_status = 'POSTED' AND c.sdc_is_deleted = false
     AND COALESCE(c.sdc_modified_on, c.sdc_created_on) >= $1::timestamptz
     AND c.sdc_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DC_RETURN', x.sdr_id, x.sdr_acc_year::text, x.sdr_company_id, x.sdr_branch_id, x.sdr_return_refno::text, x.sdr_return_date,
         x.sdr_user_id, x.sdr_cust_id, x.sdr_posted_voucher_id,
         COALESCE(x.sdr_total_cost, 0) > 0 AND x.sdr_cust_id IS NOT NULL AND cm.mode = 'PERPETUAL'
    FROM sales.sale_dc_return x
    LEFT JOIN cogs_mode cm ON cm.company_id = x.sdr_company_id
   WHERE x.sdr_status = 'POSTED' AND x.sdr_is_deleted = false
     AND COALESCE(x.sdr_modified_on, x.sdr_created_on) >= $1::timestamptz
     AND x.sdr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'GRN', g.grn_id, g.grn_acc_year::text, g.grn_company_id, g.grn_branch_id, g.grn_refno::text, g.grn_doc_date,
         CASE WHEN g.grn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN g.grn_created_by::uuid END,
         g.grn_supplier_id, g.grn_posted_voucher_id, true
    FROM purchase.pur_grn g
   WHERE g.grn_status = 'POSTED' AND g.grn_is_deleted = false
     AND COALESCE(g.grn_modified_on, g.grn_created_on) >= $1::timestamptz
     AND g.grn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_BILL', i.pi_id, i.pi_acc_year::text, i.pi_company_id, i.pi_branch_id, i.pi_refno::text, i.pi_doc_date,
         CASE WHEN i.pi_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.pi_created_by::uuid END,
         i.pi_supplier_id, i.pi_posted_voucher_id, true
    FROM purchase.pur_invoice i
   WHERE i.pi_status = 'POSTED' AND i.pi_is_deleted = false
     AND COALESCE(i.pi_modified_on, i.pi_created_on) >= $1::timestamptz
     AND i.pi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_RETURN', q.pr_id, q.pr_acc_year::text, q.pr_company_id, q.pr_branch_id, q.pr_refno::text, q.pr_doc_date,
         CASE WHEN q.pr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN q.pr_created_by::uuid END,
         q.pr_supplier_id, q.pr_posted_voucher_id, true
    FROM purchase.pur_return q
   WHERE q.pr_status = 'POSTED' AND q.pr_is_deleted = false
     AND COALESCE(q.pr_modified_on, q.pr_created_on) >= $1::timestamptz
     AND q.pr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SHORTAGE_RECEIPT', s.psr_id, s.psr_acc_year::text, s.psr_company_id, s.psr_branch_id, s.psr_refno::text, s.psr_doc_date,
         CASE WHEN s.psr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s.psr_created_by::uuid END,
         s.psr_supplier_id, s.psr_posted_voucher_id, COALESCE(s.psr_value, 0) > 0
    FROM purchase.pur_shortage_receipt s
   WHERE s.psr_status = 'POSTED' AND s.psr_is_deleted = false
     AND COALESCE(s.psr_modified_on, s.psr_created_on) >= $1::timestamptz
     AND s.psr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
)
SELECT d.company_id,
       d.branch_id,
       d.doc_type,
       d.doc_id::text AS doc_id,
       d.acc_year AS doc_acc_year,
       d.doc_no,
       d.user_id,
       CASE WHEN d.voucher_id IS NULL
            THEN format('Posted %s %s dated %s has no accounts voucher.', replace(replace(lower(replace(d.doc_type, '_', ' ')), 'grn', 'GRN'), 'dc return', 'DC return'), d.doc_no,
                        to_char(d.doc_date, 'DD-MM-YYYY'))
            WHEN h.avh_voucher_id IS NULL
            THEN format('Posted %s %s dated %s points to an accounts voucher that is not there.', replace(replace(lower(replace(d.doc_type, '_', ' ')), 'grn', 'GRN'), 'dc return', 'DC return'),
                        d.doc_no, to_char(d.doc_date, 'DD-MM-YYYY'))
            ELSE format('Posted %s %s dated %s: its accounts voucher %s is %s.', replace(replace(lower(replace(d.doc_type, '_', ' ')), 'grn', 'GRN'), 'dc return', 'DC return'), d.doc_no,
                        to_char(d.doc_date, 'DD-MM-YYYY'), h.avh_voucher_refno,
                        CASE WHEN h.avh_is_deleted THEN 'deleted' ELSE lower(h.avh_voucher_status) END)
       END AS message,
       jsonb_build_object('voucher_id', d.voucher_id, 'voucher_status', h.avh_voucher_status,
                          'voucher_deleted', h.avh_is_deleted) AS detail
  FROM d
  CROSS JOIN p
  LEFT JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = d.voucher_id
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = d.party_id
 WHERE d.needs_voucher
   AND (h.avh_voucher_id IS NULL OR h.avh_voucher_status <> 'POSTED' OR h.avh_is_deleted)
   AND NOT (p.skip_test AND COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('D2', 'Cancelled document whose accounts voucher is still posted', 'TXN', 'BUG', NULL, 60,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
d AS (
  SELECT 'SALE_BILL'::text AS doc_type, b.sb_id AS doc_id, b.sb_acc_year::text AS acc_year, b.sb_company_id AS company_id,
         b.sb_branch_id AS branch_id, b.sb_bill_refno::text AS doc_no, b.sb_bill_date AS doc_date, b.sb_user_id AS user_id,
         b.sb_cust_id AS party_id, b.sb_posted_voucher_id AS voucher_id
    FROM sales.sale_bill b
   WHERE b.sb_status = 'CANCELLED' AND b.sb_is_deleted = false AND b.sb_posted_voucher_id IS NOT NULL
     AND COALESCE(b.sb_modified_on, b.sb_created_on) >= $1::timestamptz
     AND b.sb_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SALE_RETURN', r.sr_id, r.sr_acc_year::text, r.sr_company_id, r.sr_branch_id, r.sr_return_refno::text, r.sr_return_date,
         r.sr_user_id, r.sr_cust_id, r.sr_posted_voucher_id
    FROM sales.sale_return r
   WHERE r.sr_status = 'CANCELLED' AND r.sr_is_deleted = false AND r.sr_posted_voucher_id IS NOT NULL
     AND COALESCE(r.sr_modified_on, r.sr_created_on) >= $1::timestamptz
     AND r.sr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DELIVERY_CHALLAN', c.sdc_id, c.sdc_acc_year::text, c.sdc_company_id, c.sdc_branch_id, c.sdc_dc_refno::text, c.sdc_dc_date,
         c.sdc_user_id, c.sdc_cust_id, c.sdc_posted_voucher_id
    FROM sales.sale_dc c
   WHERE c.sdc_status = 'CANCELLED' AND c.sdc_is_deleted = false AND c.sdc_posted_voucher_id IS NOT NULL
     AND COALESCE(c.sdc_modified_on, c.sdc_created_on) >= $1::timestamptz
     AND c.sdc_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DC_RETURN', x.sdr_id, x.sdr_acc_year::text, x.sdr_company_id, x.sdr_branch_id, x.sdr_return_refno::text, x.sdr_return_date,
         x.sdr_user_id, x.sdr_cust_id, x.sdr_posted_voucher_id
    FROM sales.sale_dc_return x
   WHERE x.sdr_status = 'CANCELLED' AND x.sdr_is_deleted = false AND x.sdr_posted_voucher_id IS NOT NULL
     AND COALESCE(x.sdr_modified_on, x.sdr_created_on) >= $1::timestamptz
     AND x.sdr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'GIFT_REDEEM', lg.lgr_id, lg.lgr_acc_year::text, lg.lgr_comp_id, lg.lgr_branch_id, lg.lgr_redeem_refno::text, lg.lgr_redeem_date,
         lg.lgr_user_id, lg.lgr_cust_id, lg.lgr_posted_voucher_id
    FROM sales.loyalty_gift_redeem lg
   WHERE lg.lgr_status = 'CANCELLED' AND lg.lgr_is_deleted = false AND lg.lgr_posted_voucher_id IS NOT NULL
     AND COALESCE(lg.lgr_modified_on, lg.lgr_created_on) >= $1::timestamptz
     AND lg.lgr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'GRN', g.grn_id, g.grn_acc_year::text, g.grn_company_id, g.grn_branch_id, g.grn_refno::text, g.grn_doc_date,
         CASE WHEN g.grn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN g.grn_created_by::uuid END,
         g.grn_supplier_id, g.grn_posted_voucher_id
    FROM purchase.pur_grn g
   WHERE g.grn_status = 'CANCELLED' AND g.grn_is_deleted = false AND g.grn_posted_voucher_id IS NOT NULL
     AND COALESCE(g.grn_modified_on, g.grn_created_on) >= $1::timestamptz
     AND g.grn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_BILL', i.pi_id, i.pi_acc_year::text, i.pi_company_id, i.pi_branch_id, i.pi_refno::text, i.pi_doc_date,
         CASE WHEN i.pi_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.pi_created_by::uuid END,
         i.pi_supplier_id, i.pi_posted_voucher_id
    FROM purchase.pur_invoice i
   WHERE i.pi_status = 'CANCELLED' AND i.pi_is_deleted = false AND i.pi_posted_voucher_id IS NOT NULL
     AND COALESCE(i.pi_modified_on, i.pi_created_on) >= $1::timestamptz
     AND i.pi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_RETURN', q.pr_id, q.pr_acc_year::text, q.pr_company_id, q.pr_branch_id, q.pr_refno::text, q.pr_doc_date,
         CASE WHEN q.pr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN q.pr_created_by::uuid END,
         q.pr_supplier_id, q.pr_posted_voucher_id
    FROM purchase.pur_return q
   WHERE q.pr_status = 'CANCELLED' AND q.pr_is_deleted = false AND q.pr_posted_voucher_id IS NOT NULL
     AND COALESCE(q.pr_modified_on, q.pr_created_on) >= $1::timestamptz
     AND q.pr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SHORTAGE_RECEIPT', s.psr_id, s.psr_acc_year::text, s.psr_company_id, s.psr_branch_id, s.psr_refno::text, s.psr_doc_date,
         CASE WHEN s.psr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s.psr_created_by::uuid END,
         s.psr_supplier_id, s.psr_posted_voucher_id
    FROM purchase.pur_shortage_receipt s
   WHERE s.psr_status = 'CANCELLED' AND s.psr_is_deleted = false AND s.psr_posted_voucher_id IS NOT NULL
     AND COALESCE(s.psr_modified_on, s.psr_created_on) >= $1::timestamptz
     AND s.psr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'STOCK_CONVERSION', k.scv_id, k.scv_acc_year::text, k.scv_company_id, k.scv_branch_id, k.scv_refno::text, k.scv_doc_date,
         CASE WHEN k.scv_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN k.scv_created_by::uuid END,
         NULL::uuid, k.scv_acc_voucher_id
    FROM stock.stock_conversion k
   WHERE k.scv_status = 'CANCELLED' AND k.scv_is_deleted = false AND k.scv_acc_voucher_id IS NOT NULL
     AND COALESCE(k.scv_modified_on, k.scv_created_on) >= $1::timestamptz
     AND k.scv_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
)
SELECT d.company_id,
       d.branch_id,
       d.doc_type,
       d.doc_id::text AS doc_id,
       d.acc_year AS doc_acc_year,
       d.doc_no,
       d.user_id,
       format('Cancelled %s %s dated %s: its accounts voucher %s is still posted.', replace(replace(lower(replace(d.doc_type, '_', ' ')), 'grn', 'GRN'), 'dc return', 'DC return'), d.doc_no,
              to_char(d.doc_date, 'DD-MM-YYYY'), h.avh_voucher_refno) AS message,
       jsonb_build_object('voucher_id', h.avh_voucher_id, 'voucher_acc_year', h.avh_acc_year,
                          'voucher_total', h.avh_total_debit) AS detail
  FROM d
  CROSS JOIN p
  JOIN accounts.acc_voucher_header h
    ON h.avh_voucher_id = d.voucher_id
   AND h.avh_voucher_status = 'POSTED'
   AND h.avh_is_deleted = false
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = d.party_id
 WHERE NOT (p.skip_test AND COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('D3', 'Posted stock-moving document with no stock entry', 'TXN', 'BUG', NULL, 70,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
d AS (
  SELECT 'SALE_BILL'::text AS doc_type, b.sb_id AS doc_id, b.sb_acc_year::text AS acc_year, b.sb_company_id AS company_id,
         b.sb_branch_id AS branch_id, b.sb_bill_refno::text AS doc_no, b.sb_bill_date AS doc_date, b.sb_user_id AS user_id,
         b.sb_cust_id AS party_id, 'SALE_BILL'::text AS link_type
    FROM sales.sale_bill b
   WHERE b.sb_status = 'POSTED' AND b.sb_is_deleted = false
     AND COALESCE(b.sb_modified_on, b.sb_created_on) >= $1::timestamptz
     AND b.sb_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (b.sb_id, b.sb_acc_year) IN (
           SELECT l.sbi_bill_id, l.sbi_acc_year FROM sales.sale_bill_item l JOIN inventory.item_master im ON im.item_id = l.sbi_item_id
            WHERE l.sbi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
              AND l.sbi_is_deleted = false
              AND COALESCE(im.item_is_service, false) = false
              AND l.sbi_src_doc_type IS DISTINCT FROM 'DELIVERY_CHALLAN')
  UNION ALL
  SELECT 'SALE_RETURN', r.sr_id, r.sr_acc_year::text, r.sr_company_id, r.sr_branch_id, r.sr_return_refno::text, r.sr_return_date,
         r.sr_user_id, r.sr_cust_id, 'SALE_RETURN'
    FROM sales.sale_return r
   WHERE r.sr_status = 'POSTED' AND r.sr_is_deleted = false
     AND COALESCE(r.sr_modified_on, r.sr_created_on) >= $1::timestamptz
     AND r.sr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (r.sr_id, r.sr_acc_year) IN (
           SELECT l.sri_return_id, l.sri_acc_year FROM sales.sale_return_item l JOIN inventory.item_master im ON im.item_id = l.sri_item_id
            WHERE l.sri_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
              AND l.sri_is_deleted = false
              AND COALESCE(im.item_is_service, false) = false)
  UNION ALL
  SELECT 'DELIVERY_CHALLAN', c.sdc_id, c.sdc_acc_year::text, c.sdc_company_id, c.sdc_branch_id, c.sdc_dc_refno::text, c.sdc_dc_date,
         c.sdc_user_id, c.sdc_cust_id, 'DELIVERY_CHALLAN'
    FROM sales.sale_dc c
   WHERE c.sdc_status = 'POSTED' AND c.sdc_is_deleted = false
     AND COALESCE(c.sdc_modified_on, c.sdc_created_on) >= $1::timestamptz
     AND c.sdc_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (c.sdc_id, c.sdc_acc_year) IN (
           SELECT l.sdi_dc_id, l.sdi_acc_year FROM sales.sale_dc_item l JOIN inventory.item_master im ON im.item_id = l.sdi_item_id
            WHERE l.sdi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
              AND l.sdi_is_deleted = false
              AND COALESCE(im.item_is_service, false) = false)
  UNION ALL
  SELECT 'DC_RETURN', x.sdr_id, x.sdr_acc_year::text, x.sdr_company_id, x.sdr_branch_id, x.sdr_return_refno::text, x.sdr_return_date,
         x.sdr_user_id, x.sdr_cust_id, 'DC_RETURN'
    FROM sales.sale_dc_return x
   WHERE x.sdr_status = 'POSTED' AND x.sdr_is_deleted = false
     AND COALESCE(x.sdr_modified_on, x.sdr_created_on) >= $1::timestamptz
     AND x.sdr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (x.sdr_id, x.sdr_acc_year) IN (
           SELECT l.sdri_return_id, l.sdri_acc_year FROM sales.sale_dc_return_item l JOIN inventory.item_master im ON im.item_id = l.sdri_item_id
            WHERE l.sdri_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
              AND l.sdri_is_deleted = false
              AND COALESCE(im.item_is_service, false) = false)
  UNION ALL
  SELECT 'GRN', g.grn_id, g.grn_acc_year::text, g.grn_company_id, g.grn_branch_id, g.grn_refno::text, g.grn_doc_date,
         CASE WHEN g.grn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN g.grn_created_by::uuid END,
         g.grn_supplier_id, 'GRN'
    FROM purchase.pur_grn g
   WHERE g.grn_status = 'POSTED' AND g.grn_is_deleted = false
     AND COALESCE(g.grn_modified_on, g.grn_created_on) >= $1::timestamptz
     AND g.grn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (g.grn_id, g.grn_acc_year) IN (
           SELECT l.gri_grn_id, l.gri_acc_year FROM purchase.pur_grn_item l JOIN inventory.item_master im ON im.item_id = l.gri_item_id
            WHERE l.gri_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
              AND l.gri_is_deleted = false
              AND COALESCE(im.item_is_service, false) = false)
  UNION ALL
  SELECT 'PURCHASE_BILL', i.pi_id, i.pi_acc_year::text, i.pi_company_id, i.pi_branch_id, i.pi_refno::text, i.pi_doc_date,
         CASE WHEN i.pi_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.pi_created_by::uuid END,
         i.pi_supplier_id, 'PURCHASE_BILL'
    FROM purchase.pur_invoice i
   WHERE i.pi_status = 'POSTED' AND i.pi_is_deleted = false
     AND COALESCE(i.pi_modified_on, i.pi_created_on) >= $1::timestamptz
     AND i.pi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (i.pi_id, i.pi_acc_year) IN (
           SELECT l.pii_pi_id, l.pii_acc_year FROM purchase.pur_invoice_item l JOIN inventory.item_master im ON im.item_id = l.pii_item_id
            WHERE l.pii_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
              AND l.pii_is_deleted = false
              AND COALESCE(im.item_is_service, false) = false
              AND l.pii_src_doc_type IS DISTINCT FROM 'GRN')
  UNION ALL
  SELECT 'PURCHASE_RETURN', q.pr_id, q.pr_acc_year::text, q.pr_company_id, q.pr_branch_id, q.pr_refno::text, q.pr_doc_date,
         CASE WHEN q.pr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN q.pr_created_by::uuid END,
         q.pr_supplier_id, 'PURCHASE_RETURN'
    FROM purchase.pur_return q
   WHERE q.pr_status = 'POSTED' AND q.pr_is_deleted = false
     AND COALESCE(q.pr_modified_on, q.pr_created_on) >= $1::timestamptz
     AND q.pr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (q.pr_id, q.pr_acc_year) IN (
           SELECT l.pri_pr_id, l.pri_acc_year FROM purchase.pur_return_item l JOIN inventory.item_master im ON im.item_id = l.pri_item_id
            WHERE l.pri_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
              AND l.pri_is_deleted = false
              AND COALESCE(im.item_is_service, false) = false)
  UNION ALL
  SELECT 'SHORTAGE_RECEIPT', s.psr_id, s.psr_acc_year::text, s.psr_company_id, s.psr_branch_id, s.psr_refno::text, s.psr_doc_date,
         CASE WHEN s.psr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s.psr_created_by::uuid END,
         s.psr_supplier_id, 'SHORTAGE_RECEIPT'
    FROM purchase.pur_shortage_receipt s
   WHERE s.psr_status = 'POSTED' AND s.psr_is_deleted = false
     AND COALESCE(s.psr_modified_on, s.psr_created_on) >= $1::timestamptz
     AND s.psr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (s.psr_id, s.psr_acc_year) IN (
           SELECT l.psri_psr_id, l.psri_acc_year FROM purchase.pur_shortage_receipt_item l JOIN inventory.item_master im ON im.item_id = l.psri_item_id
            WHERE l.psri_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
              AND l.psri_is_deleted = false
              AND COALESCE(im.item_is_service, false) = false)
),
conv AS (
  SELECT k.scv_company_id AS company_id, k.scv_branch_id AS branch_id, k.scv_id AS doc_id, k.scv_acc_year::text AS acc_year,
         k.scv_refno::text AS doc_no, k.scv_doc_date AS doc_date,
         CASE WHEN k.scv_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN k.scv_created_by::uuid END AS user_id,
         k.scv_out_svh_id, k.scv_in_svh_id
    FROM stock.stock_conversion k
   WHERE k.scv_status = 'POSTED' AND k.scv_is_deleted = false
     AND COALESCE(k.scv_modified_on, k.scv_created_on) >= $1::timestamptz
     AND k.scv_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
     AND (NOT EXISTS (SELECT 1 FROM stock.stock_voucher o
                       WHERE o.svh_id = k.scv_out_svh_id AND o.svh_status = 'POSTED' AND o.svh_is_deleted = false)
          OR NOT EXISTS (SELECT 1 FROM stock.stock_voucher n
                          WHERE n.svh_id = k.scv_in_svh_id AND n.svh_status = 'POSTED' AND n.svh_is_deleted = false))
)
SELECT d.company_id,
       d.branch_id,
       d.doc_type,
       d.doc_id::text AS doc_id,
       d.acc_year AS doc_acc_year,
       d.doc_no,
       d.user_id,
       format('Posted %s %s dated %s moved no stock (no posted stock entry).', replace(replace(lower(replace(d.doc_type, '_', ' ')), 'grn', 'GRN'), 'dc return', 'DC return'), d.doc_no,
              to_char(d.doc_date, 'DD-MM-YYYY')) AS message,
       jsonb_build_object('link_doc_type', d.link_type) AS detail
  FROM d
  CROSS JOIN p
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = d.party_id
 WHERE NOT EXISTS (SELECT 1
                     FROM stock.stock_voucher v
                    WHERE v.svh_link_src_doc_id = d.doc_id
                      AND v.svh_link_src_doc_type = d.link_type
                      AND v.svh_status = 'POSTED'
                      AND v.svh_is_deleted = false)
   AND NOT (p.skip_test AND COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)')
UNION ALL
SELECT c.company_id, c.branch_id, 'STOCK_CONVERSION', c.doc_id::text, c.acc_year, c.doc_no, c.user_id,
       format('Posted stock conversion %s dated %s is missing its posted stock entries (out and in).', c.doc_no,
              to_char(c.doc_date, 'DD-MM-YYYY')),
       jsonb_build_object('out_svh_id', c.scv_out_svh_id, 'in_svh_id', c.scv_in_svh_id)
  FROM conv c$rule$)
    ,('D4', 'Document dated after the day it was saved', 'TXN', 'BUG', NULL, 80,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
vb AS (
  SELECT t0.vchr_type_id,
         r.vchr_type_id AS base_id,
         r.vchr_type_code AS base_code,
         CASE WHEN NOT r.vchr_affects_accounts THEN 'NUMBERING_ONLY'
              WHEN r.vchr_in_register THEN 'VOUCHER_REGISTER'
              ELSE 'DOCUMENT' END AS base_kind
    FROM accounts.acc_voucher_types t0
    LEFT JOIN accounts.acc_voucher_types t1 ON t1.vchr_type_id = t0.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t2 ON t2.vchr_type_id = t1.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t3 ON t3.vchr_type_id = t2.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types r
      ON r.vchr_type_id = CASE WHEN t0.vchr_parent_id IS NULL THEN t0.vchr_type_id
                               WHEN t1.vchr_parent_id IS NULL THEN t1.vchr_type_id
                               WHEN t2.vchr_parent_id IS NULL THEN t2.vchr_type_id
                               WHEN t3.vchr_parent_id IS NULL THEN t3.vchr_type_id END
),
d AS (
  SELECT 'SALE_BILL'::text AS doc_type, b.sb_id AS doc_id, b.sb_acc_year::text AS acc_year, b.sb_company_id AS company_id,
         b.sb_branch_id AS branch_id, b.sb_bill_refno::text AS doc_no, b.sb_bill_date AS doc_date, b.sb_user_id AS user_id,
         b.sb_cust_id AS party_id, b.sb_created_on AS created_on, COALESCE(b.sb_modified_on, b.sb_created_on) AS changed_on,
         NULL::timestamptz AS posted_on, NULL::text AS note, NULL::bigint AS voucher_type_id
    FROM sales.sale_bill b
   WHERE b.sb_status = 'POSTED' AND b.sb_is_deleted = false
     AND COALESCE(b.sb_modified_on, b.sb_created_on) >= $1::timestamptz
     AND b.sb_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SALE_RETURN', r.sr_id, r.sr_acc_year::text, r.sr_company_id, r.sr_branch_id, r.sr_return_refno::text, r.sr_return_date,
         r.sr_user_id,
         r.sr_cust_id, r.sr_created_on, COALESCE(r.sr_modified_on, r.sr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_return r
   WHERE r.sr_status = 'POSTED' AND r.sr_is_deleted = false
     AND COALESCE(r.sr_modified_on, r.sr_created_on) >= $1::timestamptz
     AND r.sr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DELIVERY_CHALLAN', c.sdc_id, c.sdc_acc_year::text, c.sdc_company_id, c.sdc_branch_id, c.sdc_dc_refno::text, c.sdc_dc_date,
         c.sdc_user_id,
         c.sdc_cust_id, c.sdc_created_on, COALESCE(c.sdc_modified_on, c.sdc_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_dc c
   WHERE c.sdc_status = 'POSTED' AND c.sdc_is_deleted = false
     AND COALESCE(c.sdc_modified_on, c.sdc_created_on) >= $1::timestamptz
     AND c.sdc_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DC_RETURN', x.sdr_id, x.sdr_acc_year::text, x.sdr_company_id, x.sdr_branch_id, x.sdr_return_refno::text, x.sdr_return_date,
         x.sdr_user_id,
         x.sdr_cust_id, x.sdr_created_on, COALESCE(x.sdr_modified_on, x.sdr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_dc_return x
   WHERE x.sdr_status = 'POSTED' AND x.sdr_is_deleted = false
     AND COALESCE(x.sdr_modified_on, x.sdr_created_on) >= $1::timestamptz
     AND x.sdr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DELIVERY_NOTE', n.sdn_id, n.sdn_acc_year::text, n.sdn_company_id, n.sdn_branch_id, n.sdn_refno::text, n.sdn_date,
         CASE WHEN n.sdn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN n.sdn_created_by::uuid END,
         NULL::uuid, n.sdn_created_on, COALESCE(n.sdn_modified_on, n.sdn_created_on), n.sdn_posted_on, NULL::text, NULL::bigint
    FROM sales.sale_delivery_note n
   WHERE n.sdn_status = 'POSTED' AND n.sdn_is_deleted = false
     AND COALESCE(n.sdn_modified_on, n.sdn_created_on) >= $1::timestamptz
     AND n.sdn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'GIFT_REDEEM', lg.lgr_id, lg.lgr_acc_year::text, lg.lgr_comp_id, lg.lgr_branch_id, lg.lgr_redeem_refno::text, lg.lgr_redeem_date,
         lg.lgr_user_id,
         lg.lgr_cust_id, lg.lgr_created_on, COALESCE(lg.lgr_modified_on, lg.lgr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.loyalty_gift_redeem lg
   WHERE lg.lgr_status = 'POSTED' AND lg.lgr_is_deleted = false
     AND COALESCE(lg.lgr_modified_on, lg.lgr_created_on) >= $1::timestamptz
     AND lg.lgr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_ORDER', o.po_id, o.po_acc_year::text, o.po_company_id, o.po_branch_id, o.po_refno::text, o.po_doc_date,
         CASE WHEN o.po_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN o.po_created_by::uuid END,
         o.po_supplier_id, o.po_created_on, COALESCE(o.po_modified_on, o.po_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_order o
   WHERE o.po_status = 'POSTED' AND o.po_is_deleted = false
     AND COALESCE(o.po_modified_on, o.po_created_on) >= $1::timestamptz
     AND o.po_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'GRN', g.grn_id, g.grn_acc_year::text, g.grn_company_id, g.grn_branch_id, g.grn_refno::text, g.grn_doc_date,
         CASE WHEN g.grn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN g.grn_created_by::uuid END,
         g.grn_supplier_id, g.grn_created_on, COALESCE(g.grn_modified_on, g.grn_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_grn g
   WHERE g.grn_status = 'POSTED' AND g.grn_is_deleted = false
     AND COALESCE(g.grn_modified_on, g.grn_created_on) >= $1::timestamptz
     AND g.grn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_BILL', i.pi_id, i.pi_acc_year::text, i.pi_company_id, i.pi_branch_id, i.pi_refno::text, i.pi_doc_date,
         CASE WHEN i.pi_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.pi_created_by::uuid END,
         i.pi_supplier_id, i.pi_created_on, COALESCE(i.pi_modified_on, i.pi_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_invoice i
   WHERE i.pi_status = 'POSTED' AND i.pi_is_deleted = false
     AND COALESCE(i.pi_modified_on, i.pi_created_on) >= $1::timestamptz
     AND i.pi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_RETURN', q.pr_id, q.pr_acc_year::text, q.pr_company_id, q.pr_branch_id, q.pr_refno::text, q.pr_doc_date,
         CASE WHEN q.pr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN q.pr_created_by::uuid END,
         q.pr_supplier_id, q.pr_created_on, COALESCE(q.pr_modified_on, q.pr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_return q
   WHERE q.pr_status = 'POSTED' AND q.pr_is_deleted = false
     AND COALESCE(q.pr_modified_on, q.pr_created_on) >= $1::timestamptz
     AND q.pr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SHORTAGE_RECEIPT', s.psr_id, s.psr_acc_year::text, s.psr_company_id, s.psr_branch_id, s.psr_refno::text, s.psr_doc_date,
         CASE WHEN s.psr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s.psr_created_by::uuid END,
         s.psr_supplier_id, s.psr_created_on, COALESCE(s.psr_modified_on, s.psr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_shortage_receipt s
   WHERE s.psr_status = 'POSTED' AND s.psr_is_deleted = false
     AND COALESCE(s.psr_modified_on, s.psr_created_on) >= $1::timestamptz
     AND s.psr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'STOCK_CONVERSION', k.scv_id, k.scv_acc_year::text, k.scv_company_id, k.scv_branch_id, k.scv_refno::text, k.scv_doc_date,
         CASE WHEN k.scv_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN k.scv_created_by::uuid END,
         NULL::uuid, k.scv_created_on, COALESCE(k.scv_modified_on, k.scv_created_on), k.scv_posted_on, NULL::text, NULL::bigint
    FROM stock.stock_conversion k
   WHERE k.scv_status = 'POSTED' AND k.scv_is_deleted = false
     AND COALESCE(k.scv_modified_on, k.scv_created_on) >= $1::timestamptz
     AND k.scv_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT CASE WHEN v.svh_voucher_type = 'TRANSFER_OUT'
              THEN CASE WHEN v.svh_to_branch_id IS NOT NULL AND v.svh_to_branch_id <> v.svh_branch_id
                        THEN 'BRANCH_OUTWARD' ELSE 'STOCK_TRANSFER' END
              ELSE 'STOCK_' || v.svh_voucher_type END, v.svh_id, v.svh_acc_year::text, v.svh_company_id, v.svh_branch_id, v.svh_refno::text, v.svh_doc_date,
         CASE WHEN v.svh_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v.svh_created_by::uuid END,
         v.svh_supplier_id, v.svh_created_on, COALESCE(v.svh_modified_on, v.svh_created_on), NULL::timestamptz, v.svh_remarks::text, NULL::bigint
    FROM stock.stock_voucher v
   WHERE v.svh_status IN ('POSTED', 'IN_TRANSIT', 'RECEIVED') AND v.svh_is_deleted = false AND (v.svh_link_src_doc_id IS NULL OR v.svh_link_src_doc_type = 'STOCK_VOUCHER')
     AND COALESCE(v.svh_modified_on, v.svh_created_on) >= $1::timestamptz
     AND v.svh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'VOUCHER', h.avh_voucher_id, h.avh_acc_year::text, h.avh_company_id, h.avh_branch_id, h.avh_voucher_refno::text,
         h.avh_voucher_date,
         h.avh_user_id,
         h.avh_party_id, h.avh_created_on, COALESCE(h.avh_modified_on, h.avh_created_on), h.avh_posted_on, h.avh_remarks::text, h.avh_voucher_type_id::bigint
    FROM accounts.acc_voucher_header h
   WHERE h.avh_voucher_status = 'POSTED' AND h.avh_is_deleted = false
     AND h.avh_src_doc_id IS NULL
     AND h.avh_against_voucher_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM accounts.acc_pdc_register pd
                      WHERE h.avh_voucher_id IN (pd.apd_voucher_id, pd.apd_clear_voucher_id,
                                                 pd.apd_bounce_voucher_id, pd.apd_charge_voucher_id))
     AND COALESCE(h.avh_modified_on, h.avh_created_on) >= $1::timestamptz
     AND h.avh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
)
SELECT d.company_id,
       d.branch_id,
       d.doc_type,
       d.doc_id::text AS doc_id,
       d.acc_year AS doc_acc_year,
       d.doc_no,
       d.user_id,
       format('%s %s is dated %s, after the day it was posted or last saved (%s).',
              replace(replace(initcap(lower(replace(d.doc_type, '_', ' '))), 'Grn', 'GRN'), 'Dc ', 'DC '), d.doc_no, to_char(d.doc_date, 'DD-MM-YYYY'),
              to_char(COALESCE(d.posted_on, d.changed_on) AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM')) AS message,
       jsonb_build_object('doc_date', d.doc_date,
                          'saved_on_ist', to_char(d.created_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'),
                          'posted_or_saved_on_ist', to_char(COALESCE(d.posted_on, d.changed_on) AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'),
                          'days_ahead', d.doc_date - (COALESCE(d.posted_on, d.changed_on) AT TIME ZONE 'Asia/Kolkata')::date)
         || CASE WHEN d.voucher_type_id IS NULL THEN '{}'::jsonb
              ELSE jsonb_build_object('voucher_type_id', d.voucher_type_id, 'voucher_base_type_id', vb.base_id,
                                      'voucher_base_type_code', vb.base_code, 'voucher_base_kind', vb.base_kind) END AS detail
  FROM d
  CROSS JOIN p
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = d.party_id
  LEFT JOIN vb ON vb.vchr_type_id = d.voucher_type_id
 WHERE d.doc_date > (COALESCE(d.posted_on, d.changed_on) AT TIME ZONE 'Asia/Kolkata')::date
   AND NOT (p.skip_test AND (COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)'
                             OR COALESCE(d.note, '') ~* '(^|[^a-z0-9])(zt|e2e)'))$rule$)
    ,('D5', 'Document dated outside its own accounting year', 'TXN', 'BUG', NULL, 90,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
vb AS (
  SELECT t0.vchr_type_id,
         r.vchr_type_id AS base_id,
         r.vchr_type_code AS base_code,
         CASE WHEN NOT r.vchr_affects_accounts THEN 'NUMBERING_ONLY'
              WHEN r.vchr_in_register THEN 'VOUCHER_REGISTER'
              ELSE 'DOCUMENT' END AS base_kind
    FROM accounts.acc_voucher_types t0
    LEFT JOIN accounts.acc_voucher_types t1 ON t1.vchr_type_id = t0.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t2 ON t2.vchr_type_id = t1.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t3 ON t3.vchr_type_id = t2.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types r
      ON r.vchr_type_id = CASE WHEN t0.vchr_parent_id IS NULL THEN t0.vchr_type_id
                               WHEN t1.vchr_parent_id IS NULL THEN t1.vchr_type_id
                               WHEN t2.vchr_parent_id IS NULL THEN t2.vchr_type_id
                               WHEN t3.vchr_parent_id IS NULL THEN t3.vchr_type_id END
),
d AS (
  SELECT 'SALE_BILL'::text AS doc_type, b.sb_id AS doc_id, b.sb_acc_year::text AS acc_year, b.sb_company_id AS company_id,
         b.sb_branch_id AS branch_id, b.sb_bill_refno::text AS doc_no, b.sb_bill_date AS doc_date, b.sb_user_id AS user_id,
         b.sb_cust_id AS party_id, b.sb_created_on AS created_on, COALESCE(b.sb_modified_on, b.sb_created_on) AS changed_on,
         NULL::timestamptz AS posted_on, NULL::text AS note, NULL::bigint AS voucher_type_id
    FROM sales.sale_bill b
   WHERE b.sb_status = 'POSTED' AND b.sb_is_deleted = false
     AND COALESCE(b.sb_modified_on, b.sb_created_on) >= $1::timestamptz
     AND b.sb_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SALE_RETURN', r.sr_id, r.sr_acc_year::text, r.sr_company_id, r.sr_branch_id, r.sr_return_refno::text, r.sr_return_date,
         r.sr_user_id,
         r.sr_cust_id, r.sr_created_on, COALESCE(r.sr_modified_on, r.sr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_return r
   WHERE r.sr_status = 'POSTED' AND r.sr_is_deleted = false
     AND COALESCE(r.sr_modified_on, r.sr_created_on) >= $1::timestamptz
     AND r.sr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DELIVERY_CHALLAN', c.sdc_id, c.sdc_acc_year::text, c.sdc_company_id, c.sdc_branch_id, c.sdc_dc_refno::text, c.sdc_dc_date,
         c.sdc_user_id,
         c.sdc_cust_id, c.sdc_created_on, COALESCE(c.sdc_modified_on, c.sdc_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_dc c
   WHERE c.sdc_status = 'POSTED' AND c.sdc_is_deleted = false
     AND COALESCE(c.sdc_modified_on, c.sdc_created_on) >= $1::timestamptz
     AND c.sdc_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DC_RETURN', x.sdr_id, x.sdr_acc_year::text, x.sdr_company_id, x.sdr_branch_id, x.sdr_return_refno::text, x.sdr_return_date,
         x.sdr_user_id,
         x.sdr_cust_id, x.sdr_created_on, COALESCE(x.sdr_modified_on, x.sdr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_dc_return x
   WHERE x.sdr_status = 'POSTED' AND x.sdr_is_deleted = false
     AND COALESCE(x.sdr_modified_on, x.sdr_created_on) >= $1::timestamptz
     AND x.sdr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DELIVERY_NOTE', n.sdn_id, n.sdn_acc_year::text, n.sdn_company_id, n.sdn_branch_id, n.sdn_refno::text, n.sdn_date,
         CASE WHEN n.sdn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN n.sdn_created_by::uuid END,
         NULL::uuid, n.sdn_created_on, COALESCE(n.sdn_modified_on, n.sdn_created_on), n.sdn_posted_on, NULL::text, NULL::bigint
    FROM sales.sale_delivery_note n
   WHERE n.sdn_status = 'POSTED' AND n.sdn_is_deleted = false
     AND COALESCE(n.sdn_modified_on, n.sdn_created_on) >= $1::timestamptz
     AND n.sdn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'GIFT_REDEEM', lg.lgr_id, lg.lgr_acc_year::text, lg.lgr_comp_id, lg.lgr_branch_id, lg.lgr_redeem_refno::text, lg.lgr_redeem_date,
         lg.lgr_user_id,
         lg.lgr_cust_id, lg.lgr_created_on, COALESCE(lg.lgr_modified_on, lg.lgr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.loyalty_gift_redeem lg
   WHERE lg.lgr_status = 'POSTED' AND lg.lgr_is_deleted = false
     AND COALESCE(lg.lgr_modified_on, lg.lgr_created_on) >= $1::timestamptz
     AND lg.lgr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_ORDER', o.po_id, o.po_acc_year::text, o.po_company_id, o.po_branch_id, o.po_refno::text, o.po_doc_date,
         CASE WHEN o.po_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN o.po_created_by::uuid END,
         o.po_supplier_id, o.po_created_on, COALESCE(o.po_modified_on, o.po_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_order o
   WHERE o.po_status = 'POSTED' AND o.po_is_deleted = false
     AND COALESCE(o.po_modified_on, o.po_created_on) >= $1::timestamptz
     AND o.po_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'GRN', g.grn_id, g.grn_acc_year::text, g.grn_company_id, g.grn_branch_id, g.grn_refno::text, g.grn_doc_date,
         CASE WHEN g.grn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN g.grn_created_by::uuid END,
         g.grn_supplier_id, g.grn_created_on, COALESCE(g.grn_modified_on, g.grn_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_grn g
   WHERE g.grn_status = 'POSTED' AND g.grn_is_deleted = false
     AND COALESCE(g.grn_modified_on, g.grn_created_on) >= $1::timestamptz
     AND g.grn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_BILL', i.pi_id, i.pi_acc_year::text, i.pi_company_id, i.pi_branch_id, i.pi_refno::text, i.pi_doc_date,
         CASE WHEN i.pi_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.pi_created_by::uuid END,
         i.pi_supplier_id, i.pi_created_on, COALESCE(i.pi_modified_on, i.pi_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_invoice i
   WHERE i.pi_status = 'POSTED' AND i.pi_is_deleted = false
     AND COALESCE(i.pi_modified_on, i.pi_created_on) >= $1::timestamptz
     AND i.pi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_RETURN', q.pr_id, q.pr_acc_year::text, q.pr_company_id, q.pr_branch_id, q.pr_refno::text, q.pr_doc_date,
         CASE WHEN q.pr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN q.pr_created_by::uuid END,
         q.pr_supplier_id, q.pr_created_on, COALESCE(q.pr_modified_on, q.pr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_return q
   WHERE q.pr_status = 'POSTED' AND q.pr_is_deleted = false
     AND COALESCE(q.pr_modified_on, q.pr_created_on) >= $1::timestamptz
     AND q.pr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SHORTAGE_RECEIPT', s.psr_id, s.psr_acc_year::text, s.psr_company_id, s.psr_branch_id, s.psr_refno::text, s.psr_doc_date,
         CASE WHEN s.psr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s.psr_created_by::uuid END,
         s.psr_supplier_id, s.psr_created_on, COALESCE(s.psr_modified_on, s.psr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_shortage_receipt s
   WHERE s.psr_status = 'POSTED' AND s.psr_is_deleted = false
     AND COALESCE(s.psr_modified_on, s.psr_created_on) >= $1::timestamptz
     AND s.psr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'STOCK_CONVERSION', k.scv_id, k.scv_acc_year::text, k.scv_company_id, k.scv_branch_id, k.scv_refno::text, k.scv_doc_date,
         CASE WHEN k.scv_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN k.scv_created_by::uuid END,
         NULL::uuid, k.scv_created_on, COALESCE(k.scv_modified_on, k.scv_created_on), k.scv_posted_on, NULL::text, NULL::bigint
    FROM stock.stock_conversion k
   WHERE k.scv_status = 'POSTED' AND k.scv_is_deleted = false
     AND COALESCE(k.scv_modified_on, k.scv_created_on) >= $1::timestamptz
     AND k.scv_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT CASE WHEN v.svh_voucher_type = 'TRANSFER_OUT'
              THEN CASE WHEN v.svh_to_branch_id IS NOT NULL AND v.svh_to_branch_id <> v.svh_branch_id
                        THEN 'BRANCH_OUTWARD' ELSE 'STOCK_TRANSFER' END
              ELSE 'STOCK_' || v.svh_voucher_type END, v.svh_id, v.svh_acc_year::text, v.svh_company_id, v.svh_branch_id, v.svh_refno::text, v.svh_doc_date,
         CASE WHEN v.svh_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v.svh_created_by::uuid END,
         v.svh_supplier_id, v.svh_created_on, COALESCE(v.svh_modified_on, v.svh_created_on), NULL::timestamptz, v.svh_remarks::text, NULL::bigint
    FROM stock.stock_voucher v
   WHERE v.svh_status IN ('POSTED', 'IN_TRANSIT', 'RECEIVED') AND v.svh_is_deleted = false AND (v.svh_link_src_doc_id IS NULL OR v.svh_link_src_doc_type = 'STOCK_VOUCHER')
     AND COALESCE(v.svh_modified_on, v.svh_created_on) >= $1::timestamptz
     AND v.svh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'VOUCHER', h.avh_voucher_id, h.avh_acc_year::text, h.avh_company_id, h.avh_branch_id, h.avh_voucher_refno::text,
         h.avh_voucher_date,
         h.avh_user_id,
         h.avh_party_id, h.avh_created_on, COALESCE(h.avh_modified_on, h.avh_created_on), h.avh_posted_on, h.avh_remarks::text, h.avh_voucher_type_id::bigint
    FROM accounts.acc_voucher_header h
   WHERE h.avh_voucher_status = 'POSTED' AND h.avh_is_deleted = false
     AND h.avh_src_doc_id IS NULL
     AND h.avh_against_voucher_id IS NULL
     AND NOT EXISTS (SELECT 1 FROM accounts.acc_pdc_register pd
                      WHERE h.avh_voucher_id IN (pd.apd_voucher_id, pd.apd_clear_voucher_id,
                                                 pd.apd_bounce_voucher_id, pd.apd_charge_voucher_id))
     AND COALESCE(h.avh_modified_on, h.avh_created_on) >= $1::timestamptz
     AND h.avh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
)
SELECT d.company_id,
       d.branch_id,
       d.doc_type,
       d.doc_id::text AS doc_id,
       d.acc_year AS doc_acc_year,
       d.doc_no,
       d.user_id,
       format('%s %s is dated %s, outside its year %s (%s to %s).',
              replace(replace(initcap(lower(replace(d.doc_type, '_', ' '))), 'Grn', 'GRN'), 'Dc ', 'DC '), d.doc_no, to_char(d.doc_date, 'DD-MM-YYYY'), d.acc_year,
              to_char(y.begin_date, 'DD-MM-YYYY'), to_char(y.end_date, 'DD-MM-YYYY')) AS message,
       jsonb_build_object('doc_date', d.doc_date, 'year_begin', y.begin_date, 'year_end', y.end_date,
                          'year_from_fiscal_years', y.from_table)
         || CASE WHEN d.voucher_type_id IS NULL THEN '{}'::jsonb
              ELSE jsonb_build_object('voucher_type_id', d.voucher_type_id, 'voucher_base_type_id', vb.base_id,
                                      'voucher_base_type_code', vb.base_code, 'voucher_base_kind', vb.base_kind) END AS detail
  FROM d
  CROSS JOIN p
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = d.party_id
  LEFT JOIN vb ON vb.vchr_type_id = d.voucher_type_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(f.fy_begin_date, make_date(left(d.acc_year, 4)::int, 4, 1)) AS begin_date,
           COALESCE(f.fy_end_date, make_date(right(d.acc_year, 4)::int, 3, 31)) AS end_date,
           f.fy_id IS NOT NULL AS from_table
      FROM (SELECT 1) one
      LEFT JOIN public.fiscal_years f
        ON f.comp_id = d.company_id
       AND f.fy_year_name = d.acc_year
       AND f.is_deleted = false
  ) y
 WHERE d.acc_year ~ '^[0-9]{4}-[0-9]{4}$'
   AND (d.doc_date < y.begin_date OR d.doc_date > y.end_date)
   AND NOT (p.skip_test AND (COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)'
                             OR COALESCE(d.note, '') ~* '(^|[^a-z0-9])(zt|e2e)'))$rule$)
    ,('T1', 'Bill tax is not CGST + SGST + IGST + cess', 'TXN', 'BUG', NULL, 100,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
d AS (
  SELECT 'SALE_BILL'::text AS doc_type, b.sb_id AS doc_id, b.sb_acc_year::text AS acc_year, b.sb_company_id AS company_id,
         b.sb_branch_id AS branch_id, b.sb_bill_refno::text AS doc_no, b.sb_bill_date AS doc_date, b.sb_user_id AS user_id,
         b.sb_cust_id AS party_id,
         b.sb_tax_amt AS tax_total,
         COALESCE(b.sb_cgst_amt, 0) AS cgst, COALESCE(b.sb_sgst_amt, 0) AS sgst,
         COALESCE(b.sb_igst_amt, 0) AS igst, COALESCE(b.sb_cess_amt, 0) AS cess
    FROM sales.sale_bill b
   WHERE b.sb_status = 'POSTED' AND b.sb_is_deleted = false
     AND COALESCE(b.sb_modified_on, b.sb_created_on) >= $1::timestamptz
     AND b.sb_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SALE_RETURN', r.sr_id, r.sr_acc_year::text, r.sr_company_id, r.sr_branch_id, r.sr_return_refno::text, r.sr_return_date,
         r.sr_user_id, r.sr_cust_id,
         r.sr_tax_amt, COALESCE(r.sr_cgst_amt, 0), COALESCE(r.sr_sgst_amt, 0), COALESCE(r.sr_igst_amt, 0), COALESCE(r.sr_cess_amt, 0)
    FROM sales.sale_return r
   WHERE r.sr_status = 'POSTED' AND r.sr_is_deleted = false
     AND COALESCE(r.sr_modified_on, r.sr_created_on) >= $1::timestamptz
     AND r.sr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_BILL', i.pi_id, i.pi_acc_year::text, i.pi_company_id, i.pi_branch_id, i.pi_refno::text, i.pi_doc_date,
         CASE WHEN i.pi_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.pi_created_by::uuid END,
         i.pi_supplier_id,
         ln.cgst + ln.sgst + ln.igst + ln.cess,
         COALESCE(i.pi_cgst_amt, 0), COALESCE(i.pi_sgst_amt, 0), COALESCE(i.pi_igst_amt, 0), COALESCE(i.pi_cess_amt, 0)
    FROM purchase.pur_invoice i
    CROSS JOIN LATERAL (
      SELECT COALESCE(sum(l.pii_cgst_amt), 0) AS cgst, COALESCE(sum(l.pii_sgst_amt), 0) AS sgst,
             COALESCE(sum(l.pii_igst_amt), 0) AS igst, COALESCE(sum(l.pii_cess_amt), 0) AS cess
        FROM purchase.pur_invoice_item l
       WHERE l.pii_pi_id = i.pi_id AND l.pii_acc_year = i.pi_acc_year AND l.pii_is_deleted = false) ln
   WHERE i.pi_status = 'POSTED' AND i.pi_is_deleted = false
     AND COALESCE(i.pi_modified_on, i.pi_created_on) >= $1::timestamptz
     AND i.pi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
)
SELECT d.company_id,
       d.branch_id,
       d.doc_type,
       d.doc_id::text AS doc_id,
       d.acc_year AS doc_acc_year,
       d.doc_no,
       d.user_id,
       CASE WHEN d.doc_type = 'PURCHASE_BILL'
            THEN format('Purchase bill %s dated %s: its lines'' tax is %s but the bill says CGST %s + SGST %s + IGST %s + cess %s.',
                        d.doc_no, to_char(d.doc_date, 'DD-MM-YYYY'), COALESCE(d.tax_total, 0), d.cgst, d.sgst, d.igst, d.cess)
            ELSE format('%s %s dated %s: tax %s is not CGST %s + SGST %s + IGST %s + cess %s.',
                        replace(replace(initcap(lower(replace(d.doc_type, '_', ' '))), 'Grn', 'GRN'), 'Dc ', 'DC '), d.doc_no, to_char(d.doc_date, 'DD-MM-YYYY'),
                        COALESCE(d.tax_total, 0), d.cgst, d.sgst, d.igst, d.cess)
       END AS message,
       jsonb_build_object('tax_total', d.tax_total, 'cgst', d.cgst, 'sgst', d.sgst, 'igst', d.igst, 'cess', d.cess,
                          'difference', COALESCE(d.tax_total, 0) - (d.cgst + d.sgst + d.igst + d.cess)) AS detail
  FROM d
  CROSS JOIN p
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = d.party_id
 WHERE COALESCE(d.tax_total, 0) <> d.cgst + d.sgst + d.igst + d.cess
   AND NOT (p.skip_test AND COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('T2', 'Draft older than one day that holds a number', 'TXN', 'WARN', NULL, 110,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
vb AS (
  SELECT t0.vchr_type_id,
         r.vchr_type_id AS base_id,
         r.vchr_type_code AS base_code,
         CASE WHEN NOT r.vchr_affects_accounts THEN 'NUMBERING_ONLY'
              WHEN r.vchr_in_register THEN 'VOUCHER_REGISTER'
              ELSE 'DOCUMENT' END AS base_kind
    FROM accounts.acc_voucher_types t0
    LEFT JOIN accounts.acc_voucher_types t1 ON t1.vchr_type_id = t0.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t2 ON t2.vchr_type_id = t1.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types t3 ON t3.vchr_type_id = t2.vchr_parent_id
    LEFT JOIN accounts.acc_voucher_types r
      ON r.vchr_type_id = CASE WHEN t0.vchr_parent_id IS NULL THEN t0.vchr_type_id
                               WHEN t1.vchr_parent_id IS NULL THEN t1.vchr_type_id
                               WHEN t2.vchr_parent_id IS NULL THEN t2.vchr_type_id
                               WHEN t3.vchr_parent_id IS NULL THEN t3.vchr_type_id END
),
d AS (
  SELECT 'SALE_BILL'::text AS doc_type, b.sb_id AS doc_id, b.sb_acc_year::text AS acc_year, b.sb_company_id AS company_id,
         b.sb_branch_id AS branch_id, b.sb_bill_refno::text AS doc_no, b.sb_bill_date AS doc_date, b.sb_user_id AS user_id,
         b.sb_cust_id AS party_id, b.sb_created_on AS created_on, COALESCE(b.sb_modified_on, b.sb_created_on) AS changed_on,
         NULL::timestamptz AS posted_on, NULL::text AS note, NULL::bigint AS voucher_type_id
    FROM sales.sale_bill b
   WHERE b.sb_status = 'DRAFT' AND b.sb_is_deleted = false
     AND b.sb_created_on >= $1::timestamptz
     AND b.sb_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SALE_RETURN', r.sr_id, r.sr_acc_year::text, r.sr_company_id, r.sr_branch_id, r.sr_return_refno::text, r.sr_return_date,
         r.sr_user_id,
         r.sr_cust_id, r.sr_created_on, COALESCE(r.sr_modified_on, r.sr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_return r
   WHERE r.sr_status = 'DRAFT' AND r.sr_is_deleted = false
     AND r.sr_created_on >= $1::timestamptz
     AND r.sr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DELIVERY_CHALLAN', c.sdc_id, c.sdc_acc_year::text, c.sdc_company_id, c.sdc_branch_id, c.sdc_dc_refno::text, c.sdc_dc_date,
         c.sdc_user_id,
         c.sdc_cust_id, c.sdc_created_on, COALESCE(c.sdc_modified_on, c.sdc_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_dc c
   WHERE c.sdc_status = 'DRAFT' AND c.sdc_is_deleted = false
     AND c.sdc_created_on >= $1::timestamptz
     AND c.sdc_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DC_RETURN', x.sdr_id, x.sdr_acc_year::text, x.sdr_company_id, x.sdr_branch_id, x.sdr_return_refno::text, x.sdr_return_date,
         x.sdr_user_id,
         x.sdr_cust_id, x.sdr_created_on, COALESCE(x.sdr_modified_on, x.sdr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_dc_return x
   WHERE x.sdr_status = 'DRAFT' AND x.sdr_is_deleted = false
     AND x.sdr_created_on >= $1::timestamptz
     AND x.sdr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'DELIVERY_NOTE', n.sdn_id, n.sdn_acc_year::text, n.sdn_company_id, n.sdn_branch_id, n.sdn_refno::text, n.sdn_date,
         CASE WHEN n.sdn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN n.sdn_created_by::uuid END,
         NULL::uuid, n.sdn_created_on, COALESCE(n.sdn_modified_on, n.sdn_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM sales.sale_delivery_note n
   WHERE n.sdn_status = 'DRAFT' AND n.sdn_is_deleted = false
     AND n.sdn_created_on >= $1::timestamptz
     AND n.sdn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_ORDER', o.po_id, o.po_acc_year::text, o.po_company_id, o.po_branch_id, o.po_refno::text, o.po_doc_date,
         CASE WHEN o.po_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN o.po_created_by::uuid END,
         o.po_supplier_id, o.po_created_on, COALESCE(o.po_modified_on, o.po_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_order o
   WHERE o.po_status = 'DRAFT' AND o.po_is_deleted = false
     AND o.po_created_on >= $1::timestamptz
     AND o.po_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'GRN', g.grn_id, g.grn_acc_year::text, g.grn_company_id, g.grn_branch_id, g.grn_refno::text, g.grn_doc_date,
         CASE WHEN g.grn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN g.grn_created_by::uuid END,
         g.grn_supplier_id, g.grn_created_on, COALESCE(g.grn_modified_on, g.grn_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_grn g
   WHERE g.grn_status = 'DRAFT' AND g.grn_is_deleted = false
     AND g.grn_created_on >= $1::timestamptz
     AND g.grn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_BILL', i.pi_id, i.pi_acc_year::text, i.pi_company_id, i.pi_branch_id, i.pi_refno::text, i.pi_doc_date,
         CASE WHEN i.pi_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.pi_created_by::uuid END,
         i.pi_supplier_id, i.pi_created_on, COALESCE(i.pi_modified_on, i.pi_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_invoice i
   WHERE i.pi_status = 'DRAFT' AND i.pi_is_deleted = false
     AND i.pi_created_on >= $1::timestamptz
     AND i.pi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_RETURN', q.pr_id, q.pr_acc_year::text, q.pr_company_id, q.pr_branch_id, q.pr_refno::text, q.pr_doc_date,
         CASE WHEN q.pr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN q.pr_created_by::uuid END,
         q.pr_supplier_id, q.pr_created_on, COALESCE(q.pr_modified_on, q.pr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_return q
   WHERE q.pr_status = 'DRAFT' AND q.pr_is_deleted = false
     AND q.pr_created_on >= $1::timestamptz
     AND q.pr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SHORTAGE_RECEIPT', s.psr_id, s.psr_acc_year::text, s.psr_company_id, s.psr_branch_id, s.psr_refno::text, s.psr_doc_date,
         CASE WHEN s.psr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s.psr_created_by::uuid END,
         s.psr_supplier_id, s.psr_created_on, COALESCE(s.psr_modified_on, s.psr_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM purchase.pur_shortage_receipt s
   WHERE s.psr_status = 'DRAFT' AND s.psr_is_deleted = false
     AND s.psr_created_on >= $1::timestamptz
     AND s.psr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'STOCK_CONVERSION', k.scv_id, k.scv_acc_year::text, k.scv_company_id, k.scv_branch_id, k.scv_refno::text, k.scv_doc_date,
         CASE WHEN k.scv_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN k.scv_created_by::uuid END,
         NULL::uuid, k.scv_created_on, COALESCE(k.scv_modified_on, k.scv_created_on), NULL::timestamptz, NULL::text, NULL::bigint
    FROM stock.stock_conversion k
   WHERE k.scv_status = 'DRAFT' AND k.scv_is_deleted = false
     AND k.scv_created_on >= $1::timestamptz
     AND k.scv_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT CASE WHEN v.svh_voucher_type = 'TRANSFER_OUT'
              THEN CASE WHEN v.svh_to_branch_id IS NOT NULL AND v.svh_to_branch_id <> v.svh_branch_id
                        THEN 'BRANCH_OUTWARD' ELSE 'STOCK_TRANSFER' END
              ELSE 'STOCK_' || v.svh_voucher_type END, v.svh_id, v.svh_acc_year::text, v.svh_company_id, v.svh_branch_id, v.svh_refno::text, v.svh_doc_date,
         CASE WHEN v.svh_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN v.svh_created_by::uuid END,
         v.svh_supplier_id, v.svh_created_on, COALESCE(v.svh_modified_on, v.svh_created_on), NULL::timestamptz, v.svh_remarks::text, NULL::bigint
    FROM stock.stock_voucher v
   WHERE v.svh_status = 'DRAFT' AND v.svh_is_deleted = false
     AND v.svh_created_on >= $1::timestamptz
     AND v.svh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'VOUCHER', h.avh_voucher_id, h.avh_acc_year::text, h.avh_company_id, h.avh_branch_id, h.avh_voucher_refno::text,
         h.avh_voucher_date,
         h.avh_user_id,
         h.avh_party_id, h.avh_created_on, COALESCE(h.avh_modified_on, h.avh_created_on), NULL::timestamptz, h.avh_remarks::text, h.avh_voucher_type_id::bigint
    FROM accounts.acc_voucher_header h
   WHERE h.avh_voucher_status = 'DRAFT' AND h.avh_is_deleted = false
     AND h.avh_created_on >= $1::timestamptz
     AND h.avh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
)
SELECT d.company_id,
       d.branch_id,
       d.doc_type,
       d.doc_id::text AS doc_id,
       d.acc_year AS doc_acc_year,
       d.doc_no,
       d.user_id,
       format('%s %s dated %s is still a draft since %s and holds its number.',
              replace(replace(initcap(lower(replace(d.doc_type, '_', ' '))), 'Grn', 'GRN'), 'Dc ', 'DC '), d.doc_no,
              to_char(d.doc_date, 'DD-MM-YYYY'),
              to_char(d.created_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM')) AS message,
       jsonb_build_object('saved_on_ist', to_char(d.created_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'),
                          'days_old', (now() AT TIME ZONE 'Asia/Kolkata')::date - (d.created_on AT TIME ZONE 'Asia/Kolkata')::date)
         || CASE WHEN d.voucher_type_id IS NULL THEN '{}'::jsonb
              ELSE jsonb_build_object('voucher_type_id', d.voucher_type_id, 'voucher_base_type_id', vb.base_id,
                                      'voucher_base_type_code', vb.base_code, 'voucher_base_kind', vb.base_kind) END AS detail
  FROM d
  CROSS JOIN p
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = d.party_id
  LEFT JOIN vb ON vb.vchr_type_id = d.voucher_type_id
 WHERE COALESCE(btrim(d.doc_no), '') <> ''
   AND d.created_on < now() - interval '1 day'
   AND NOT (p.skip_test AND (COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)'
                             OR COALESCE(d.note, '') ~* '(^|[^a-z0-9])(zt|e2e)'))$rule$)
    -- T3 (2026-12-16, purchase number fix): a purchase document numbered on one device must stay under that device.
    -- Its device code is in the refno and the per-device series counts by device id, so a row moved to another
    -- device left its number behind (PUR/2026-2027/D14/02490 on D8: every D14 bill then answered 500 on ux_pi_refno).
    -- Saves keep the numbering device since 16-12. Five rows moved before the fix are known and left as they are
    -- (the allocator steps over them), so the rule skips them by id:
    --   PUR/2026-2027/D14/02490 on D8 POSTED, PO/2026-2027/D14/00698 on D1 CANCELLED,
    --   PO/2026-2027/D14/00699 on D47 POSTED, PRN/2026-2027/D14/00331 on D47 POSTED,
    --   PUR/2026-2027/D56/00001 on D57 CANCELLED, the ZT reproduction of the fix.
    -- Skipping CANCELLED rows instead would not do: three of the five are POSTED.
    ,('T3', 'Purchase document numbered on one device but saved under another', 'TXN', 'BUG', NULL, 120,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
d AS (
  SELECT 'PURCHASE_BILL'::text AS doc_type, i.pi_id AS doc_id, i.pi_acc_year::text AS acc_year, i.pi_company_id AS company_id,
         i.pi_branch_id AS branch_id, i.pi_refno::text AS doc_no, i.pi_device_id AS device_id, i.pi_status::text AS status,
         CASE WHEN i.pi_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.pi_created_by::uuid END AS user_id,
         i.pi_supplier_id AS party_id, COALESCE(i.pi_modified_on, i.pi_created_on) AS changed_on
    FROM purchase.pur_invoice i
   WHERE i.pi_is_deleted = false
     AND COALESCE(i.pi_modified_on, i.pi_created_on) >= $1::timestamptz
     AND i.pi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_ORDER', o.po_id, o.po_acc_year::text, o.po_company_id, o.po_branch_id, o.po_refno::text, o.po_device_id, o.po_status::text,
         CASE WHEN o.po_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN o.po_created_by::uuid END,
         o.po_supplier_id, COALESCE(o.po_modified_on, o.po_created_on)
    FROM purchase.pur_order o
   WHERE o.po_is_deleted = false
     AND COALESCE(o.po_modified_on, o.po_created_on) >= $1::timestamptz
     AND o.po_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'GRN', g.grn_id, g.grn_acc_year::text, g.grn_company_id, g.grn_branch_id, g.grn_refno::text, g.grn_device_id, g.grn_status::text,
         CASE WHEN g.grn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN g.grn_created_by::uuid END,
         g.grn_supplier_id, COALESCE(g.grn_modified_on, g.grn_created_on)
    FROM purchase.pur_grn g
   WHERE g.grn_is_deleted = false
     AND COALESCE(g.grn_modified_on, g.grn_created_on) >= $1::timestamptz
     AND g.grn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'PURCHASE_RETURN', q.pr_id, q.pr_acc_year::text, q.pr_company_id, q.pr_branch_id, q.pr_refno::text, q.pr_device_id, q.pr_status::text,
         CASE WHEN q.pr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN q.pr_created_by::uuid END,
         q.pr_supplier_id, COALESCE(q.pr_modified_on, q.pr_created_on)
    FROM purchase.pur_return q
   WHERE q.pr_is_deleted = false
     AND COALESCE(q.pr_modified_on, q.pr_created_on) >= $1::timestamptz
     AND q.pr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
  UNION ALL
  SELECT 'SHORTAGE_RECEIPT', s.psr_id, s.psr_acc_year::text, s.psr_company_id, s.psr_branch_id, s.psr_refno::text, s.psr_device_id, s.psr_status::text,
         CASE WHEN s.psr_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN s.psr_created_by::uuid END,
         s.psr_supplier_id, COALESCE(s.psr_modified_on, s.psr_created_on)
    FROM purchase.pur_shortage_receipt s
   WHERE s.psr_is_deleted = false
     AND COALESCE(s.psr_modified_on, s.psr_created_on) >= $1::timestamptz
     AND s.psr_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
)
SELECT d.company_id,
       d.branch_id,
       d.doc_type,
       d.doc_id::text AS doc_id,
       d.acc_year AS doc_acc_year,
       d.doc_no,
       d.user_id,
       format('%s %s was numbered on device %s but is saved under device %s.',
              replace(initcap(lower(replace(d.doc_type, '_', ' '))), 'Grn', 'GRN'), d.doc_no,
              split_part(d.doc_no, '/', 3), COALESCE(dm.dev_code::text, d.device_id::text)) AS message,
       jsonb_build_object('number_device', split_part(d.doc_no, '/', 3), 'saved_device', dm.dev_code, 'saved_device_id', d.device_id,
                          'status', d.status,
                          'changed_on_ist', to_char(d.changed_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS')) AS detail
  FROM d
  CROSS JOIN p
  LEFT JOIN fixed.device_master dm ON dm.dev_id = d.device_id
  LEFT JOIN accounts.acc_ledger_master pl ON pl.led_id = d.party_id
 WHERE d.doc_no ~ '^[A-Z]+/[0-9]{4}-[0-9]{4}/[^/]+/[0-9]+$'
   AND upper(split_part(d.doc_no, '/', 3)) IS DISTINCT FROM upper(dm.dev_code::text)
   AND d.doc_id NOT IN ('01a273bf-e523-771d-a0c9-575c5d5c883f'::uuid, '01a21113-b91f-7684-b4ae-a2c1b14a9b3b'::uuid,
                        '01a21113-b9a5-7da0-922a-6a41ef02c260'::uuid, '01a268ae-226d-7487-a29a-3c10b53a9438'::uuid,
                        '01a27d25-84e5-7e80-b6eb-65f74ddac531'::uuid)
   AND NOT (p.skip_test AND COALESCE(pl.led_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    -- T4 (meat shop step 2, 25-12-2026): a posted purchase bill with dead birds has ONE posted DAMAGE voucher of its own.
    ,('T4', 'Dead birds on a purchase bill are not written off', 'TXN', 'BUG', 'PURCHASE_BILL', 130,
$rule$SELECT i.pi_company_id AS company_id, i.pi_branch_id AS branch_id, 'PURCHASE_BILL'::text AS doc_type, i.pi_id::text AS doc_id,
       i.pi_acc_year::text AS doc_acc_year, i.pi_refno::text AS doc_no,
       CASE WHEN i.pi_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.pi_created_by::uuid END AS user_id,
       'The bill has ' || x.dead || ' dead birds but ' || x.vouchers || ' stock write-off for them.' AS message,
       jsonb_build_object('dead', x.dead, 'dead_kg', x.kg, 'vouchers', x.vouchers) AS detail
  FROM purchase.pur_invoice i
  JOIN purchase.suppliers s ON s.sup_id = i.pi_supplier_id
 CROSS JOIN LATERAL (
        SELECT (SELECT sum(l.pii_damaged_count) FROM purchase.pur_invoice_item l
                 WHERE l.pii_pi_id = i.pi_id AND l.pii_acc_year = i.pi_acc_year AND NOT l.pii_is_deleted) AS dead,
               (SELECT sum(l.pii_damaged_qty) FROM purchase.pur_invoice_item l
                 WHERE l.pii_pi_id = i.pi_id AND l.pii_acc_year = i.pi_acc_year AND NOT l.pii_is_deleted AND l.pii_damaged_count > 0) AS kg,
               (SELECT count(*) FROM stock.stock_voucher v
                 WHERE v.svh_link_src_doc_type = 'PURCHASE_BILL' AND v.svh_link_src_doc_id = i.pi_id AND v.svh_acc_year = i.pi_acc_year
                   AND v.svh_voucher_type = 'DAMAGE' AND v.svh_status = 'POSTED') AS vouchers) x
 WHERE i.pi_status = 'POSTED' AND NOT i.pi_is_deleted
   AND COALESCE(i.pi_modified_on, i.pi_created_on) >= $1::timestamptz
   AND i.pi_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
   AND x.dead > 0 AND x.vouchers <> 1
   AND NOT ($2::boolean AND s.sup_name ~* '^(ZT|E2E|ZZ)')$rule$)
    -- T5 (meat shop step 3, 25-12-2026): a posted GRN with dead birds has ONE posted DAMAGE voucher of its own.
    ,('T5', 'Dead birds on a GRN are not written off', 'TXN', 'BUG', 'GRN', 131,
$rule$SELECT i.grn_company_id AS company_id, i.grn_branch_id AS branch_id, 'GRN'::text AS doc_type, i.grn_id::text AS doc_id,
       i.grn_acc_year::text AS doc_acc_year, i.grn_refno::text AS doc_no,
       CASE WHEN i.grn_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN i.grn_created_by::uuid END AS user_id,
       'The GRN has ' || x.dead || ' dead birds but ' || x.vouchers || ' stock write-off for them.' AS message,
       jsonb_build_object('dead', x.dead, 'dead_kg', x.kg, 'vouchers', x.vouchers) AS detail
  FROM purchase.pur_grn i
  JOIN purchase.suppliers s ON s.sup_id = i.grn_supplier_id
 CROSS JOIN LATERAL (
        SELECT (SELECT sum(l.gri_damaged_count) FROM purchase.pur_grn_item l
                 WHERE l.gri_grn_id = i.grn_id AND l.gri_acc_year = i.grn_acc_year AND NOT l.gri_is_deleted) AS dead,
               (SELECT sum(l.gri_damaged_qty) FROM purchase.pur_grn_item l
                 WHERE l.gri_grn_id = i.grn_id AND l.gri_acc_year = i.grn_acc_year AND NOT l.gri_is_deleted AND l.gri_damaged_count > 0) AS kg,
               (SELECT count(*) FROM stock.stock_voucher v
                 WHERE v.svh_link_src_doc_type = 'GRN' AND v.svh_link_src_doc_id = i.grn_id AND v.svh_acc_year = i.grn_acc_year
                   AND v.svh_voucher_type = 'DAMAGE' AND v.svh_status = 'POSTED') AS vouchers) x
 WHERE i.grn_status = 'POSTED' AND NOT i.grn_is_deleted
   AND COALESCE(i.grn_modified_on, i.grn_created_on) >= $1::timestamptz
   AND i.grn_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
   AND x.dead > 0 AND x.vouchers <> 1
   AND NOT ($2::boolean AND s.sup_name ~* '^(ZT|E2E|ZZ)')$rule$)
    -- T6 (meat shop step 8b, 26-12-2026): a Shop inward (a live bird made from another live bird) only renames the birds.
    ,('T6', 'Shop inward: kg or value is not the same on both sides', 'TXN', 'BUG', 'STOCK_CONVERSION', 132,
$rule$SELECT h.scv_company_id AS company_id, h.scv_branch_id AS branch_id, 'STOCK_CONVERSION'::text AS doc_type, h.scv_id::text AS doc_id,
       h.scv_acc_year::text AS doc_acc_year, h.scv_refno::text AS doc_no,
       CASE WHEN h.scv_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN h.scv_created_by::uuid END AS user_id,
       'The Shop inward took ' || x.out_kg || ' kg worth ' || x.out_value || ' and brought ' || x.in_kg || ' kg worth ' || x.in_value || '. Both sides must be the same.' AS message,
       jsonb_build_object('out_kg', x.out_kg, 'in_kg', x.in_kg, 'out_value', x.out_value, 'in_value', x.in_value) AS detail
  FROM stock.stock_conversion h
  JOIN stock.stock_conversion_input n ON n.scvn_conversion_id = h.scv_id AND n.scvn_acc_year = h.scv_acc_year AND NOT n.scvn_is_deleted
  JOIN inventory.item_master l ON l.item_id = n.scvn_input_item_id AND l.item_count_with_weight
  JOIN stock.stock_conversion_item m ON m.scvi_conversion_id = h.scv_id AND m.scvi_acc_year = h.scv_acc_year AND NOT m.scvi_is_deleted
  JOIN inventory.item_master c ON c.item_id = m.scvi_item_id AND c.item_count_with_weight
 CROSS JOIN LATERAL (
        SELECT trim_scale(COALESCE(-sum(s.sml_signed_base_qty) FILTER (WHERE s.sml_src_doc_id = h.scv_out_svh_id), 0)) AS out_kg,
               trim_scale(COALESCE(sum(s.sml_signed_base_qty) FILTER (WHERE s.sml_src_doc_id = h.scv_in_svh_id), 0)) AS in_kg,
               COALESCE(sum(s.sml_cost_value_wot) FILTER (WHERE s.sml_src_doc_id = h.scv_out_svh_id), 0) AS out_value,
               COALESCE(sum(s.sml_cost_value_wot) FILTER (WHERE s.sml_src_doc_id = h.scv_in_svh_id), 0) AS in_value
          FROM stock.stock_ledger s
         WHERE s.sml_src_doc_id IN (h.scv_out_svh_id, h.scv_in_svh_id) AND s.sml_src_doc_type = 'STOCK_CONVERSION'
           AND s.sml_src_acc_year = h.scv_acc_year AND NOT s.sml_is_deleted) x
 WHERE h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted
   AND COALESCE(h.scv_modified_on, h.scv_created_on) >= $1::timestamptz
   AND h.scv_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
   AND (x.out_kg <> x.in_kg OR x.out_value <> x.in_value)
   AND NOT ($2::boolean AND (l.item_name_en ~* '^\s*(zt|e2e|zz)' OR COALESCE(h.scv_remarks, '') ~* '(^|[^a-z0-9])(zt|e2e)'))$rule$)
    -- T7 (meat shop step 8b, 26-12-2026): the two papers of a test average stand together; its inward is cancelled last.
    ,('T7', 'Test average: its cleaning is posted but its Shop inward is not', 'TXN', 'BUG', 'STOCK_CONVERSION', 133,
$rule$SELECT h.scv_company_id AS company_id, h.scv_branch_id AS branch_id, 'STOCK_CONVERSION'::text AS doc_type, h.scv_id::text AS doc_id,
       h.scv_acc_year::text AS doc_acc_year, h.scv_refno::text AS doc_no,
       CASE WHEN h.scv_created_by ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN h.scv_created_by::uuid END AS user_id,
       'The test ' || h.scv_refno || ' cleaned birds of a Shop inward that is ' || COALESCE(lower(k.scv_status), 'not there') || '.' AS message,
       jsonb_build_object('inward_id', h.scv_link_src_doc_id, 'inward_no', k.scv_refno, 'inward_status', k.scv_status) AS detail
  FROM stock.stock_conversion h
  LEFT JOIN stock.stock_conversion k ON k.scv_id = h.scv_link_src_doc_id AND k.scv_acc_year = h.scv_link_src_acc_year AND NOT k.scv_is_deleted
 WHERE h.scv_is_test AND h.scv_link_src_doc_type = 'STOCK_CONVERSION' AND h.scv_link_src_doc_id IS NOT NULL
   AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted
   AND COALESCE(h.scv_modified_on, h.scv_created_on) >= $1::timestamptz
   AND h.scv_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
   AND k.scv_status IS DISTINCT FROM 'POSTED'
   AND NOT ($2::boolean AND COALESCE(h.scv_remarks, '') ~* '(^|[^a-z0-9])(zt|e2e)')$rule$)
    -- T8 (Salesman Commission step 4, 29-12-2026): a live entry of a salesman's commission stands on the approval that counts (of two
    -- approvals of a month the earlier one, as approvedMonths() in salesman-commission.months.ts), has the amount of that month, and is the only one of that salesman and month.
    -- LEFT salesman row, month: an entry that has lost one of them must be reported too, not dropped.
    -- ux_avh_src holds the accounting year, so it does not stop a second entry in another year: every year is looked at for that.
    ,('T8', 'Salesman commission in accounts does not match the approved month', 'TXN', 'BUG', 'VOUCHER', 134,
$rule$SELECT h.avh_company_id AS company_id, h.avh_branch_id AS branch_id, 'VOUCHER'::text AS doc_type, h.avh_voucher_id::text AS doc_id,
       h.avh_acc_year::text AS doc_acc_year, h.avh_voucher_refno::text AS doc_no, h.avh_user_id AS user_id,
       CASE WHEN e.cme_id IS NULL THEN 'The entry ' || h.avh_voucher_refno || ' belongs to no salesman of an approved month.'
            WHEN NOT c.counts THEN 'The entry ' || h.avh_voucher_refno || ' of ' || e.cme_emp_name || ' stands on an approval of ' || to_char(m.ccm_month, 'FMMonth YYYY') || ' that does not count.'
            WHEN x.others IS NOT NULL THEN 'The commission of ' || e.cme_emp_name || ' for ' || to_char(m.ccm_month, 'FMMonth YYYY') || ' is in accounts more than once: ' || h.avh_voucher_refno || ' and ' || x.others || '.'
            ELSE 'The entry ' || h.avh_voucher_refno || ' of ' || e.cme_emp_name || ' for ' || to_char(m.ccm_month, 'FMMonth YYYY') || ' is ' || h.avh_total_debit || ', but the month says ' || e.cme_payable || '.'
       END AS message,
       jsonb_build_object('salesman', e.cme_emp_name, 'month', m.ccm_month, 'approval_id', m.ccm_id, 'approval_status', m.ccm_status,
                          'counts', c.counts, 'entry_amount', h.avh_total_debit, 'month_amount', e.cme_payable, 'other_entries', x.others) AS detail
  FROM accounts.acc_voucher_header h
  JOIN accounts.acc_voucher_types t ON t.vchr_type_id = h.avh_voucher_type_id AND t.vchr_type_code = 'SCom'
  LEFT JOIN sales.salesman_comm_month_emp e ON e.cme_id = h.avh_src_doc_id AND h.avh_src_module = 'SALES' AND h.avh_src_doc_type = 'SALESMAN_COMM'
        AND e.cme_company_id = h.avh_company_id AND NOT e.cme_is_deleted
  LEFT JOIN sales.salesman_comm_month m ON m.ccm_id = e.cme_month_id AND m.ccm_acc_year = e.cme_acc_year
 CROSS JOIN LATERAL (
        SELECT COALESCE(m.ccm_status = 'APPROVED' AND NOT m.ccm_is_deleted
                        AND NOT EXISTS (SELECT 1 FROM sales.salesman_comm_month o
                                         WHERE o.ccm_company_id = m.ccm_company_id AND o.ccm_month = m.ccm_month
                                           AND o.ccm_status = 'APPROVED' AND NOT o.ccm_is_deleted
                                           AND (o.ccm_approved_on, o.ccm_id) < (m.ccm_approved_on, m.ccm_id)), false) AS counts) c
 CROSS JOIN LATERAL (
        SELECT string_agg(o.avh_voucher_refno || ' (' || o.avh_acc_year || ')', ', ' ORDER BY o.avh_acc_year, o.avh_voucher_refno) AS others
          FROM accounts.acc_voucher_header o
         WHERE o.avh_company_id = h.avh_company_id AND o.avh_src_module = 'SALES' AND o.avh_src_doc_type = 'SALESMAN_COMM' AND o.avh_src_doc_id = e.cme_id
           AND o.avh_voucher_type_id = h.avh_voucher_type_id AND o.avh_voucher_status = 'POSTED' AND NOT o.avh_is_deleted
           AND o.avh_voucher_id <> h.avh_voucher_id) x
 WHERE h.avh_voucher_status = 'POSTED' AND NOT h.avh_is_deleted
   AND COALESCE(h.avh_modified_on, h.avh_created_on) >= $1::timestamptz
   AND h.avh_acc_year >= to_char(($1::timestamptz AT TIME ZONE 'Asia/Kolkata') - interval '3 months', 'YYYY')::bpchar
   AND (e.cme_id IS NULL OR NOT c.counts OR x.others IS NOT NULL OR h.avh_total_debit <> e.cme_payable)
   AND NOT ($2::boolean AND (COALESCE(e.cme_emp_name, '') ~* '^\s*(zt|e2e|zz)' OR COALESCE(h.avh_remarks, '') ~* '(^|[^a-z0-9])(zt|e2e)'))$rule$)
    ,('M1', 'Goods item with no HSN code', 'MASTER', 'BUG', 'ITEM', 210,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test)
SELECT i.item_company_id AS company_id,
       NULL::uuid AS branch_id,
       'ITEM'::text AS doc_type,
       i.item_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(i.item_code), ''), NULLIF(btrim(i.item_sku), ''), i.item_name_en)::text AS doc_no,
       NULL::uuid AS user_id,
       format('Goods item "%s" has no HSN code.', i.item_name_en) AS message,
       jsonb_build_object('item_name', i.item_name_en, 'item_code', i.item_code) AS detail
  FROM inventory.item_master i
  CROSS JOIN p
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND COALESCE(i.item_is_service, false) = false
   AND COALESCE(btrim(i.item_hsn_code), '') = ''
   AND NOT (p.skip_test AND COALESCE(i.item_name_en, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M2', 'Item with no tax, or a deleted / switched-off tax', 'MASTER', 'BUG', 'ITEM', 220,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test)
SELECT i.item_company_id AS company_id,
       NULL::uuid AS branch_id,
       'ITEM'::text AS doc_type,
       i.item_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(i.item_code), ''), NULLIF(btrim(i.item_sku), ''), i.item_name_en)::text AS doc_no,
       NULL::uuid AS user_id,
       CASE WHEN i.item_default_tax_id IS NULL THEN format('Item "%s" has no tax.', i.item_name_en)
            WHEN t.tax_id IS NULL THEN format('Item "%s" points to a tax that is not there.', i.item_name_en)
            ELSE format('Item "%s" uses tax "%s", which is deleted or switched off.', i.item_name_en, t.tax_name)
       END AS message,
       jsonb_build_object('item_name', i.item_name_en, 'tax_id', i.item_default_tax_id) AS detail
  FROM inventory.item_master i
  CROSS JOIN p
  LEFT JOIN inventory.tax_rate_master t ON t.tax_id = i.item_default_tax_id
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND (i.item_default_tax_id IS NULL OR t.tax_id IS NULL OR t.tax_is_deleted OR NOT t.tax_is_active)
   AND NOT (p.skip_test AND COALESCE(i.item_name_en, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M3', 'Goods item with no base unit', 'MASTER', 'BUG', 'ITEM', 230,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test)
SELECT i.item_company_id AS company_id,
       NULL::uuid AS branch_id,
       'ITEM'::text AS doc_type,
       i.item_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(i.item_code), ''), NULLIF(btrim(i.item_sku), ''), i.item_name_en)::text AS doc_no,
       NULL::uuid AS user_id,
       format('Item "%s" has no base unit.', i.item_name_en) AS message,
       jsonb_build_object('item_name', i.item_name_en, 'item_base_unit_id', i.item_base_unit_id,
                          'unit_rows', (SELECT count(*) FROM inventory.item_unit_conversion c
                                         WHERE c.iuc_item_id = i.item_id AND c.iuc_is_deleted = false)) AS detail
  FROM inventory.item_master i
  CROSS JOIN p
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND COALESCE(i.item_is_service, false) = false
   AND i.item_base_unit_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM inventory.item_unit_conversion c
                    WHERE c.iuc_item_id = i.item_id AND c.iuc_is_deleted = false AND c.iuc_is_base_unit = true)
   AND NOT (p.skip_test AND COALESCE(i.item_name_en, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M4', 'Unit conversion factor zero or empty', 'MASTER', 'BUG', 'ITEM', 240,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
bad AS (
  SELECT c.iuc_item_id,
         count(*) AS bad_rows,
         string_agg(COALESCE(u.unit_name, c.iuc_unit_id::text) || ' = ' || COALESCE(trim_scale(c.iuc_to_base_factor)::text, 'empty'),
                    ', ' ORDER BY c.iuc_unit_slno) AS units
    FROM inventory.item_unit_conversion c
    LEFT JOIN inventory.item_unit_master u ON u.unit_id = c.iuc_unit_id
   WHERE c.iuc_is_deleted = false
     AND (c.iuc_to_base_factor IS NULL OR c.iuc_to_base_factor <= 0
          OR (c.iuc_unit_factor IS NOT NULL AND c.iuc_unit_factor <= 0))
   GROUP BY c.iuc_item_id
)
SELECT i.item_company_id AS company_id,
       NULL::uuid AS branch_id,
       'ITEM'::text AS doc_type,
       i.item_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(i.item_code), ''), NULLIF(btrim(i.item_sku), ''), i.item_name_en)::text AS doc_no,
       NULL::uuid AS user_id,
       format('Item "%s" has a unit with a zero or empty conversion factor (%s).', i.item_name_en, b.units) AS message,
       jsonb_build_object('item_name', i.item_name_en, 'bad_rows', b.bad_rows, 'units', b.units) AS detail
  FROM bad b
  JOIN inventory.item_master i ON i.item_id = b.iuc_item_id
  CROSS JOIN p
 WHERE i.item_is_deleted = false
   AND NOT (p.skip_test AND COALESCE(i.item_name_en, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M5', 'Same default barcode on two active items', 'MASTER', 'BUG', 'ITEM', 250,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
live AS (
  SELECT i.item_id, i.item_company_id, i.item_name_en, i.item_code, upper(btrim(i.item_default_barcode)) AS barcode
    FROM inventory.item_master i
   WHERE i.item_is_deleted = false
     AND i.item_is_active = true
     AND COALESCE(btrim(i.item_default_barcode), '') <> ''
),
pairs AS (
  SELECT a.item_id, a.item_company_id, a.item_name_en, a.item_code, a.barcode,
         count(*) AS others,
         string_agg(b.item_name_en, ', ' ORDER BY b.item_name_en) AS other_names
    FROM live a
    JOIN live b
      ON b.barcode = a.barcode
     AND b.item_id <> a.item_id
     AND (a.item_company_id IS NULL OR b.item_company_id IS NULL OR a.item_company_id = b.item_company_id)
   GROUP BY a.item_id, a.item_company_id, a.item_name_en, a.item_code, a.barcode
)
SELECT x.item_company_id AS company_id,
       NULL::uuid AS branch_id,
       'ITEM'::text AS doc_type,
       x.item_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(x.item_code), ''), x.item_name_en)::text AS doc_no,
       NULL::uuid AS user_id,
       format('Barcode %s of "%s" is also the barcode of %s.', x.barcode, x.item_name_en, x.other_names) AS message,
       jsonb_build_object('barcode', x.barcode, 'other_items', x.others) AS detail
  FROM pairs x
  CROSS JOIN p
 WHERE NOT (p.skip_test AND COALESCE(x.item_name_en, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M6', 'Customer with no ledger', 'MASTER', 'BUG', 'CUSTOMER', 260,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test)
SELECT c.cus_company_id AS company_id,
       c.cus_branch_id AS branch_id,
       'CUSTOMER'::text AS doc_type,
       c.cus_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(c.cus_code), ''), c.cus_name)::text AS doc_no,
       NULL::uuid AS user_id,
       CASE WHEN l.led_id IS NULL THEN format('Customer "%s" has no ledger.', c.cus_name)
            ELSE format('Customer "%s": its ledger is deleted.', c.cus_name) END AS message,
       jsonb_build_object('customer_name', c.cus_name, 'ledger_deleted', l.led_is_deleted) AS detail
  FROM sales.customers c
  CROSS JOIN p
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = c.cus_id
 WHERE c.cus_is_deleted = false
   AND (l.led_id IS NULL OR l.led_is_deleted)
   AND NOT (p.skip_test AND COALESCE(c.cus_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M7', 'Supplier with no ledger', 'MASTER', 'BUG', 'SUPPLIER', 270,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test)
SELECT s.sup_company_id AS company_id,
       s.sup_branch_id AS branch_id,
       'SUPPLIER'::text AS doc_type,
       s.sup_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(s.sup_short), ''), s.sup_name)::text AS doc_no,
       NULL::uuid AS user_id,
       CASE WHEN l.led_id IS NULL THEN format('Supplier "%s" has no ledger.', s.sup_name)
            ELSE format('Supplier "%s": its ledger is deleted.', s.sup_name) END AS message,
       jsonb_build_object('supplier_name', s.sup_name, 'ledger_deleted', l.led_is_deleted) AS detail
  FROM purchase.suppliers s
  CROSS JOIN p
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = s.sup_id
 WHERE s.sup_is_deleted = false
   AND (l.led_id IS NULL OR l.led_is_deleted)
   AND NOT (p.skip_test AND COALESCE(s.sup_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M8', 'GSTIN not in the 15-character pattern', 'MASTER', 'BUG', NULL, 280,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
parties AS (
  SELECT 'CUSTOMER'::text AS doc_type, c.cus_id AS doc_id, c.cus_company_id AS company_id, c.cus_branch_id AS branch_id,
         c.cus_code::text AS doc_no, c.cus_name::text AS name, upper(btrim(c.cus_gst_no)) AS gstin, btrim(c.cus_state_code) AS state_code
    FROM sales.customers c
   WHERE c.cus_is_deleted = false
  UNION ALL
  SELECT 'SUPPLIER', s.sup_id, s.sup_company_id, s.sup_branch_id, s.sup_short::text, s.sup_name::text,
         upper(btrim(s.sup_gst_no)), btrim(s.sup_state_code)
    FROM purchase.suppliers s
   WHERE s.sup_is_deleted = false
  UNION ALL
  SELECT 'COMPANY', co.comp_id, co.comp_id, NULL::uuid, NULL::text, co.comp_name::text,
         upper(btrim(co.comp_gstin_no)), btrim(co.comp_state_code::text)
    FROM public.companys co
   WHERE co.comp_is_deleted = false
  UNION ALL
  SELECT 'BRANCH', b.br_id, b.br_comp_id, b.br_id, NULL::text, b.br_name::text,
         upper(btrim(b.br_gstin_no)), btrim(b.br_state_code::text)
    FROM public.branch_master b
   WHERE b.br_is_deleted = false
)
SELECT x.company_id,
       x.branch_id,
       x.doc_type,
       x.doc_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(x.doc_no), ''), x.name) AS doc_no,
       NULL::uuid AS user_id,
       format('%s "%s": GSTIN %s is not a valid GSTIN (not the pattern of a regular, TDS, TCS, UIN or OIDAR GSTIN).', initcap(lower(x.doc_type)), x.name, x.gstin) AS message,
       jsonb_build_object('gstin', x.gstin, 'length', length(x.gstin)) AS detail
  FROM parties x
  CROSS JOIN p
 WHERE COALESCE(x.gstin, '') <> ''
   AND x.gstin !~ '^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z][ZC][0-9A-Z]|[0-9]{2}[A-Z]{4}[A-Z0-9][0-9]{4}[A-Z][1-9A-Z]D[0-9A-Z]|[0-9]{4}[A-Z]{3}[0-9]{5}[UO]N[0-9A-Z]|9999[0-9]{2}[A-Z]{3}[0-9]{5}OS[0-9A-Z])$'
   AND NOT (p.skip_test AND COALESCE(x.name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M9', 'GSTIN''s first 2 digits are not the state code', 'MASTER', 'BUG', NULL, 290,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
parties AS (
  SELECT 'CUSTOMER'::text AS doc_type, c.cus_id AS doc_id, c.cus_company_id AS company_id, c.cus_branch_id AS branch_id,
         c.cus_code::text AS doc_no, c.cus_name::text AS name, upper(btrim(c.cus_gst_no)) AS gstin, btrim(c.cus_state_code) AS state_code
    FROM sales.customers c
   WHERE c.cus_is_deleted = false
  UNION ALL
  SELECT 'SUPPLIER', s.sup_id, s.sup_company_id, s.sup_branch_id, s.sup_short::text, s.sup_name::text,
         upper(btrim(s.sup_gst_no)), btrim(s.sup_state_code)
    FROM purchase.suppliers s
   WHERE s.sup_is_deleted = false
  UNION ALL
  SELECT 'COMPANY', co.comp_id, co.comp_id, NULL::uuid, NULL::text, co.comp_name::text,
         upper(btrim(co.comp_gstin_no)), btrim(co.comp_state_code::text)
    FROM public.companys co
   WHERE co.comp_is_deleted = false
  UNION ALL
  SELECT 'BRANCH', b.br_id, b.br_comp_id, b.br_id, NULL::text, b.br_name::text,
         upper(btrim(b.br_gstin_no)), btrim(b.br_state_code::text)
    FROM public.branch_master b
   WHERE b.br_is_deleted = false
)
SELECT x.company_id,
       x.branch_id,
       x.doc_type,
       x.doc_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(x.doc_no), ''), x.name) AS doc_no,
       NULL::uuid AS user_id,
       format('%s "%s": GSTIN %s starts with %s but the state code is %s.', initcap(lower(x.doc_type)), x.name, x.gstin,
              left(x.gstin, 2), x.state_code) AS message,
       jsonb_build_object('gstin', x.gstin, 'state_code', x.state_code) AS detail
  FROM parties x
  CROSS JOIN p
 WHERE x.gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'
   AND COALESCE(x.state_code, '') ~ '^[0-9]{2}$'
   AND left(x.gstin, 2) <> x.state_code
   AND NOT (p.skip_test AND COALESCE(x.name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M10', 'State code not a 2-digit number, or a GSTIN with no state code', 'MASTER', 'BUG', NULL, 300,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
parties AS (
  SELECT 'CUSTOMER'::text AS doc_type, c.cus_id AS doc_id, c.cus_company_id AS company_id, c.cus_branch_id AS branch_id,
         c.cus_code::text AS doc_no, c.cus_name::text AS name, upper(btrim(c.cus_gst_no)) AS gstin, btrim(c.cus_state_code) AS state_code
    FROM sales.customers c
   WHERE c.cus_is_deleted = false
  UNION ALL
  SELECT 'SUPPLIER', s.sup_id, s.sup_company_id, s.sup_branch_id, s.sup_short::text, s.sup_name::text,
         upper(btrim(s.sup_gst_no)), btrim(s.sup_state_code)
    FROM purchase.suppliers s
   WHERE s.sup_is_deleted = false
  UNION ALL
  SELECT 'COMPANY', co.comp_id, co.comp_id, NULL::uuid, NULL::text, co.comp_name::text,
         upper(btrim(co.comp_gstin_no)), btrim(co.comp_state_code::text)
    FROM public.companys co
   WHERE co.comp_is_deleted = false
  UNION ALL
  SELECT 'BRANCH', b.br_id, b.br_comp_id, b.br_id, NULL::text, b.br_name::text,
         upper(btrim(b.br_gstin_no)), btrim(b.br_state_code::text)
    FROM public.branch_master b
   WHERE b.br_is_deleted = false
)
SELECT x.company_id,
       x.branch_id,
       x.doc_type,
       x.doc_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(x.doc_no), ''), x.name) AS doc_no,
       NULL::uuid AS user_id,
       CASE WHEN COALESCE(x.state_code, '') = ''
            THEN format('%s "%s" has GSTIN %s but no state code.', initcap(lower(x.doc_type)), x.name, x.gstin)
            ELSE format('%s "%s": state code "%s" is not a 2-digit number.', initcap(lower(x.doc_type)), x.name, x.state_code)
       END AS message,
       jsonb_build_object('state_code', x.state_code, 'gstin', x.gstin) AS detail
  FROM parties x
  CROSS JOIN p
 WHERE ((COALESCE(x.state_code, '') <> '' AND x.state_code !~ '^[0-9]{2}$')
        OR (COALESCE(x.state_code, '') = '' AND COALESCE(x.gstin, '') <> ''))
   AND NOT (p.skip_test AND COALESCE(x.name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M11', 'Same GSTIN on two active customers', 'MASTER', 'WARN', 'CUSTOMER', 310,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
live AS (
  SELECT c.cus_id, c.cus_company_id, c.cus_branch_id, c.cus_code, c.cus_name, upper(btrim(c.cus_gst_no)) AS gstin
    FROM sales.customers c
   WHERE c.cus_is_deleted = false
     AND c.cus_is_active = true
     AND COALESCE(btrim(c.cus_gst_no), '') <> ''
),
dup AS (
  SELECT a.cus_id, a.cus_company_id, a.cus_branch_id, a.cus_code, a.cus_name, a.gstin,
         count(*) AS others,
         string_agg(b.cus_name, ', ' ORDER BY b.cus_name) AS other_names
    FROM live a
    JOIN live b
      ON b.gstin = a.gstin
     AND b.cus_id <> a.cus_id
     AND (a.cus_company_id IS NULL OR b.cus_company_id IS NULL OR a.cus_company_id = b.cus_company_id)
   GROUP BY a.cus_id, a.cus_company_id, a.cus_branch_id, a.cus_code, a.cus_name, a.gstin
)
SELECT d.cus_company_id AS company_id,
       d.cus_branch_id AS branch_id,
       'CUSTOMER'::text AS doc_type,
       d.cus_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(d.cus_code), ''), d.cus_name)::text AS doc_no,
       NULL::uuid AS user_id,
       format('Customer "%s" has GSTIN %s, the same as %s.', d.cus_name, d.gstin, d.other_names) AS message,
       jsonb_build_object('gstin', d.gstin, 'other_customers', d.others) AS detail
  FROM dup d
  CROSS JOIN p
 WHERE NOT (p.skip_test AND COALESCE(d.cus_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M12', 'Ledger with no group', 'MASTER', 'BUG', 'LEDGER', 320,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test)
SELECT l.led_company_id AS company_id,
       l.led_branch_id AS branch_id,
       'LEDGER'::text AS doc_type,
       l.led_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(l.led_short), ''), l.led_name)::text AS doc_no,
       NULL::uuid AS user_id,
       CASE WHEN l.led_group_id IS NULL THEN format('Ledger "%s" has no group.', l.led_name)
            WHEN g.acc_group_id IS NULL THEN format('Ledger "%s" points to a group that is not there.', l.led_name)
            ELSE format('Ledger "%s" is under group "%s", which is deleted.', l.led_name, g.acc_group_name)
       END AS message,
       jsonb_build_object('ledger_name', l.led_name, 'group_id', l.led_group_id) AS detail
  FROM accounts.acc_ledger_master l
  CROSS JOIN p
  LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE l.led_is_deleted = false
   AND (l.led_group_id IS NULL OR g.acc_group_id IS NULL OR g.acc_group_is_deleted)
   AND NOT (p.skip_test AND COALESCE(l.led_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    -- M13: the two roles of salesman commission may stay empty (step 4); posting itself refuses and says which one is missing.
    ,('M13', 'Posting role with no ledger mapped', 'MASTER', 'BUG', 'LEDGER_ROLE', 330,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test)
SELECT co.comp_id AS company_id,
       NULL::uuid AS branch_id,
       'LEDGER_ROLE'::text AS doc_type,
       r.alr_role::text AS doc_id,
       NULL::text AS doc_acc_year,
       r.alr_role::text AS doc_no,
       NULL::uuid AS user_id,
       format('Posting role "%s" (%s) has no ledger mapped for %s.', r.alr_label, r.alr_role, co.comp_name) AS message,
       jsonb_build_object('role', r.alr_role, 'role_group', r.alr_group, 'by_rate', r.alr_by_rate,
                          'by_supply', r.alr_by_supply) AS detail
  FROM accounts.acc_ledger_role r
  CROSS JOIN public.companys co
  CROSS JOIN p
 WHERE r.alr_is_active = true
   AND r.alr_role NOT IN ('SALESMAN_COMMISSION', 'SALESMAN_COMM_PAYABLE')
   AND co.comp_is_deleted = false
   AND co.comp_is_active = true
   AND NOT EXISTS (SELECT 1
                     FROM accounts.acc_ledger_map m
                     JOIN accounts.acc_ledger_master l ON l.led_id = m.alm_ledger_id AND l.led_is_deleted = false
                    WHERE m.alm_role = r.alr_role
                      AND m.alm_is_active = true
                      AND m.alm_is_deleted = false
                      AND (m.alm_company_id IS NULL OR m.alm_company_id = co.comp_id))
   AND NOT (r.alr_by_rate
            AND EXISTS (SELECT 1
                          FROM inventory.tax_rate_ledger t
                          JOIN accounts.acc_ledger_master l ON l.led_id = t.trl_ledger_id AND l.led_is_deleted = false
                         WHERE t.trl_role = r.alr_role
                           AND t.trl_is_active = true
                           AND t.trl_is_deleted = false))
   AND NOT (p.skip_test AND COALESCE(co.comp_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M14', 'Tax rate: CGST + SGST is not IGST, or a GST rate with no tax ledger', 'MASTER', 'BUG', 'TAX_RATE', 340,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
t AS (
  SELECT x.*
    FROM inventory.tax_rate_master x
   WHERE x.tax_is_deleted = false
     AND x.tax_is_active = true
),
split AS (
  SELECT t.tax_id, t.tax_name, t.tax_code,
         format('Tax "%s": CGST %s + SGST %s is not IGST %s, or IGST is not the rate %s.', t.tax_name,
                trim_scale(COALESCE(t.tax_cgst_perc, 0)), trim_scale(COALESCE(t.tax_sgst_perc, 0)),
                trim_scale(COALESCE(t.tax_igst_perc, 0)), trim_scale(COALESCE(t.tax_rate_perc, 0))) AS message,
         jsonb_build_object('rate', t.tax_rate_perc, 'cgst', t.tax_cgst_perc, 'sgst', t.tax_sgst_perc,
                            'igst', t.tax_igst_perc) AS detail
    FROM t
   WHERE COALESCE(t.tax_cgst_perc, 0) + COALESCE(t.tax_sgst_perc, 0) <> COALESCE(t.tax_igst_perc, 0)
      OR COALESCE(t.tax_igst_perc, 0) <> COALESCE(t.tax_rate_perc, 0)
),
need AS (
  SELECT t.tax_id, t.tax_name, t.tax_code, r.alr_role
    FROM t
    JOIN accounts.acc_ledger_role r
      ON r.alr_is_active = true
     AND (r.alr_role IN ('OUTPUT_CGST', 'OUTPUT_SGST', 'OUTPUT_IGST', 'INPUT_CGST', 'INPUT_SGST', 'INPUT_IGST')
          OR (r.alr_role IN ('OUTPUT_CESS', 'INPUT_CESS')
              AND (COALESCE(t.tax_cess_perc, 0) > 0 OR COALESCE(t.tax_cess_per_unit, 0) > 0)))
   WHERE COALESCE(t.tax_rate_perc, 0) > 0
),
noledger AS (
  SELECT n.tax_id, n.tax_name, n.tax_code,
         string_agg(n.alr_role, ', ' ORDER BY n.alr_role) AS roles
    FROM need n
   WHERE NOT EXISTS (SELECT 1
                       FROM inventory.tax_rate_ledger l
                       JOIN accounts.acc_ledger_master lm ON lm.led_id = l.trl_ledger_id AND lm.led_is_deleted = false
                      WHERE l.trl_tax_id = n.tax_id AND l.trl_role = n.alr_role
                        AND l.trl_is_active = true AND l.trl_is_deleted = false)
     AND NOT EXISTS (SELECT 1
                       FROM accounts.acc_ledger_map m
                       JOIN accounts.acc_ledger_master lm ON lm.led_id = m.alm_ledger_id AND lm.led_is_deleted = false
                      WHERE m.alm_role = n.alr_role AND m.alm_is_active = true AND m.alm_is_deleted = false)
   GROUP BY n.tax_id, n.tax_name, n.tax_code
)
SELECT NULL::uuid AS company_id, NULL::uuid AS branch_id, 'TAX_RATE'::text AS doc_type, s.tax_id::text AS doc_id,
       NULL::text AS doc_acc_year, COALESCE(NULLIF(btrim(s.tax_code::text), ''), s.tax_name)::text AS doc_no, NULL::uuid AS user_id, s.message, s.detail
  FROM split s
  CROSS JOIN p
 WHERE NOT (p.skip_test AND COALESCE(s.tax_name, '') ~* '^\s*(zt|e2e|zz)')
UNION ALL
SELECT NULL::uuid, NULL::uuid, 'TAX_RATE', n.tax_id::text, NULL::text, COALESCE(NULLIF(btrim(n.tax_code::text), ''), n.tax_name)::text, NULL::uuid,
       format('Tax "%s" has no ledger for %s.', n.tax_name, n.roles),
       jsonb_build_object('roles', n.roles)
  FROM noledger n
  CROSS JOIN p
 WHERE NOT (p.skip_test AND COALESCE(n.tax_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M15', 'Bill series with no number prefix of its own, or the same numbers as another type', 'MASTER', 'BUG', 'VOUCHER_TYPE', 350,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
s AS (
  SELECT v.vchr_type_id, v.vchr_type_name, v.vchr_type_code, v.vchr_parent_id, v.vchr_company_id,
         upper(btrim(COALESCE(v.vchr_no_prefix, ''))) || '|' || upper(btrim(COALESCE(v.vchr_no_suffix, ''))) AS series
    FROM accounts.acc_voucher_types v
   WHERE v.vchr_is_active = true
),
child AS (
  SELECT c.*,
         (SELECT string_agg(o.vchr_type_name, ', ' ORDER BY o.vchr_type_id)
            FROM s o
           WHERE o.vchr_type_id <> c.vchr_type_id
             AND o.series = c.series
             AND (o.vchr_type_id = c.vchr_parent_id OR o.vchr_parent_id = c.vchr_parent_id)
             AND (o.vchr_company_id IS NULL OR o.vchr_company_id = c.vchr_company_id)) AS clash
    FROM s c
   WHERE c.vchr_parent_id IS NOT NULL
)
SELECT c.vchr_company_id AS company_id,
       NULL::uuid AS branch_id,
       'VOUCHER_TYPE'::text AS doc_type,
       c.vchr_type_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(c.vchr_type_code::text), ''), c.vchr_type_name)::text AS doc_no,
       NULL::uuid AS user_id,
       CASE WHEN c.series = '|' THEN format('Bill series "%s" has no number prefix of its own.', c.vchr_type_name)
            ELSE format('Bill series "%s" prints the same numbers as %s.', c.vchr_type_name, c.clash) END AS message,
       jsonb_build_object('series', c.series, 'parent_id', c.vchr_parent_id, 'same_as', c.clash) AS detail
  FROM child c
  CROSS JOIN p
 WHERE (c.series = '|' OR c.clash IS NOT NULL)
   AND NOT (p.skip_test AND COALESCE(c.vchr_type_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    ,('M16', 'Read bill: two live bill layouts, or two learned item names, for one supplier and key', 'MASTER', 'BUG', 'SUPPLIER', 360,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
dup AS (
  SELECT l.pbl_company_id AS company_id, l.pbl_supplier_id AS supplier_id,
         'bill layout'::text AS what, l.pbl_kind::text AS key_text, count(*) AS n
    FROM purchase.pur_bill_layout l
   WHERE l.pbl_is_deleted = false
   GROUP BY l.pbl_company_id, l.pbl_supplier_id, l.pbl_kind
  HAVING count(*) > 1
  UNION ALL
  SELECT n.psn_company_id, n.psn_supplier_id, 'learned item name'::text, n.psn_name_norm::text, count(*)
    FROM purchase.pur_supplier_item_name n
   WHERE n.psn_is_deleted = false
   GROUP BY n.psn_company_id, n.psn_supplier_id, n.psn_name_norm
  HAVING count(*) > 1
),
per_supplier AS (
  SELECT d.company_id, d.supplier_id, count(*) AS clashes, sum(d.n) AS row_count,
         string_agg(d.what || ' "' || d.key_text || '" x ' || d.n::text, ', ' ORDER BY d.what, d.key_text) AS clash_text
    FROM dup d
   GROUP BY d.company_id, d.supplier_id
)
SELECT x.company_id AS company_id,
       NULL::uuid AS branch_id,
       'SUPPLIER'::text AS doc_type,
       x.supplier_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       COALESCE(NULLIF(btrim(s.sup_short), ''), s.sup_name)::text AS doc_no,
       NULL::uuid AS user_id,
       format('Supplier "%s" has more than one live row where Read bill allows one: %s.', s.sup_name, left(x.clash_text, 300)) AS message,
       jsonb_build_object('clashes', x.clashes, 'rows', x.row_count) AS detail
  FROM per_supplier x
  CROSS JOIN p
  JOIN purchase.suppliers s ON s.sup_id = x.supplier_id
 WHERE NOT (p.skip_test AND COALESCE(s.sup_name, '') ~* '^\s*(zt|e2e|zz)')$rule$)
    -- M17 (barcode at print, 20261228100000_item_barcode_series): two servers cannot stop each other's digits at sync, so this is the net under it.
    ,('M17', 'Barcodes made at print: two branches use the same first digits, or the last number is past the end', 'MASTER', 'BUG', 'BRANCH', 370,
$rule$WITH p AS (SELECT $1::timestamptz AS since, $2::boolean AS skip_test),
s AS (
  SELECT i.ibs_id, i.ibs_company_id, i.ibs_branch_id, i.ibs_server_key, i.ibs_first_digits, i.ibs_length, i.ibs_last_no,
         i.ibs_created_on, i.ibs_created_by, b.br_name, c.comp_name,
         power(10::numeric, i.ibs_length - length(i.ibs_first_digits))::bigint - 1 AS total
    FROM inventory.item_barcode_series i
    JOIN public.branch_master b ON b.br_id = i.ibs_branch_id
    JOIN public.companys c ON c.comp_id = i.ibs_company_id
    CROSS JOIN p
   WHERE i.ibs_is_deleted = false
     AND NOT (p.skip_test AND (COALESCE(b.br_name, '') ~* '^\s*(zt|e2e|zz)' OR COALESCE(c.comp_name, '') ~* '^\s*(zt|e2e|zz)'))
),
bad AS (
  SELECT y.*, 'First digits ' || y.ibs_first_digits || ' (' || y.ibs_length || ' digits long) clash with ' || o.ibs_first_digits || ' of '
              || CASE WHEN o.ibs_branch_id = y.ibs_branch_id THEN 'the same branch on another server'
                      ELSE 'branch "' || o.br_name || '"' END || '.' AS what
    FROM s y
    JOIN s o ON o.ibs_length = y.ibs_length
            AND (o.ibs_branch_id <> y.ibs_branch_id OR o.ibs_server_key <> y.ibs_server_key)
            AND (starts_with(o.ibs_first_digits, y.ibs_first_digits) OR starts_with(y.ibs_first_digits, o.ibs_first_digits))
            AND (o.ibs_created_on, o.ibs_id) < (y.ibs_created_on, y.ibs_id)
  UNION ALL
  SELECT y.*, 'The last number of ' || y.ibs_first_digits || ' is ' || y.ibs_last_no || ', but it has only ' || y.total || ' numbers.'
    FROM s y
   WHERE y.ibs_last_no > y.total
)
SELECT x.ibs_company_id AS company_id,
       x.ibs_branch_id AS branch_id,
       'BRANCH'::text AS doc_type,
       x.ibs_branch_id::text AS doc_id,
       NULL::text AS doc_acc_year,
       x.br_name::text AS doc_no,
       (array_agg(x.ibs_created_by ORDER BY x.ibs_created_on DESC))[1] AS user_id,
       'Branch "' || x.br_name || '": ' || left(string_agg(x.what, ' ' ORDER BY x.what), 400) AS message,
       jsonb_build_object('problems', count(*), 'series', jsonb_agg(DISTINCT x.ibs_id)) AS detail
  FROM bad x
 GROUP BY x.ibs_company_id, x.ibs_branch_id, x.br_name$rule$)
ON CONFLICT (bc_code) DO UPDATE SET
    bc_title       = EXCLUDED.bc_title,
    bc_area        = EXCLUDED.bc_area,
    bc_severity    = EXCLUDED.bc_severity,
    bc_doc_type    = EXCLUDED.bc_doc_type,
    bc_sort        = EXCLUDED.bc_sort,
    bc_sql         = EXCLUDED.bc_sql,
    bc_modified_on = now()
 WHERE (b.bc_title, b.bc_area, b.bc_severity, b.bc_doc_type, b.bc_sort, b.bc_sql)
       IS DISTINCT FROM
       (EXCLUDED.bc_title, EXCLUDED.bc_area, EXCLUDED.bc_severity, EXCLUDED.bc_doc_type,
        EXCLUDED.bc_sort, EXCLUDED.bc_sql);

DELETE FROM audit.bug_check
 WHERE bc_code NOT IN ('G1', 'G2', 'G3', 'G4', 'D1', 'D2', 'D3', 'D4', 'D5', 'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9', 'M10', 'M11', 'M12', 'M13', 'M14', 'M15', 'M16', 'M17');

COMMIT;
