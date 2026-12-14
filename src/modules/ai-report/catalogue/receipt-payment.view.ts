import type { AiView } from './catalogue.types';

/**
 * receipt_payment — one row per POSTED receipt or payment voucher.
 *
 * Found on the live DB (13-12): cancelling a receipt / payment posts a reversal voucher of the
 * SAME type with status POSTED, as a child of the cancelled one (avh_against_voucher_id). A
 * post-dated cheque is also a POSTED child (of a POSTED parent) carrying the cheque's amount,
 * and the parent's amount leaves the cheque out. So: top-level vouchers only (no parent), like
 * the Receipts / Payments lists (grids 108 / 123); the cheques of a parent are shown as
 * post_dated_amount. avh_opposite_ledger_id is empty on most vouchers, so "paid through" is
 * read from the voucher's money lines (acc_tender_detail).
 */
const SQL = `
SELECT vt.vchr_nature::text AS kind,
       vt.vchr_type_name::text AS voucher_type,
       h.avh_voucher_refno::text AS voucher_no,
       h.avh_voucher_date AS voucher_date,
       btrim(h.avh_acc_year)::text AS acc_year,
       br.br_name::text AS branch_name,
       l.led_name::text AS party_name,
       h.avh_party_id AS party_id,
       COALESCE(h.avh_doc_amount, 0) AS amount,
       COALESCE(t.pdc_amount, 0) AS post_dated_amount,
       t.modes AS paid_through,
       h.avh_remarks::text AS remarks,
       u.usr_display_name::text AS entered_by,
       COALESCE(t.has_pdc, false) AS has_post_dated_cheque
  FROM accounts.acc_voucher_header h
  JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = h.avh_voucher_type_id
  JOIN public.branch_master br ON br.br_id = h.avh_branch_id
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = h.avh_party_id
  LEFT JOIN public.user_master u ON u.usr_id = h.avh_user_id
  LEFT JOIN LATERAL (
    SELECT string_agg(DISTINCT tt.ttm_display_name, ', ')::text AS modes,
           bool_or(td.td_is_pdc) AS has_pdc,
           SUM(td.td_amount) FILTER (WHERE td.td_is_pdc AND cv.avh_voucher_status = 'POSTED'
                                       AND cv.avh_is_deleted = false) AS pdc_amount
      FROM accounts.acc_tender_detail td
      JOIN accounts.acc_tender_types tt ON tt.ttm_type_id = td.td_tender_type_id
      LEFT JOIN accounts.acc_voucher_header cv
        ON cv.avh_voucher_id = td.td_voucher_id AND cv.avh_acc_year = td.td_acc_year
     WHERE td.td_src_doc_id = h.avh_voucher_id
       AND td.td_acc_year = h.avh_acc_year
       AND td.td_is_deleted = false
       AND td.td_is_voided = false) t ON true
 WHERE h.avh_company_id = $1::uuid
   AND h.avh_branch_id = ANY ($2::uuid[])
   AND h.avh_voucher_status = 'POSTED'
   AND h.avh_is_deleted = false
   AND h.avh_against_voucher_id IS NULL
   AND vt.vchr_nature IN ('RECEIPT', 'PAYMENT')`;

export const RECEIPT_PAYMENT_VIEW: AiView = {
  name: 'receipt_payment',
  title: 'Receipts and payments',
  grain: 'one row per posted receipt or payment voucher',
  description:
    'Posted vouchers only; cancelled ones and their reversals are left out. Money taken at the ' +
    'counter on sale bills is not here: use money_by_mode for money by cash / card / UPI. ' +
    'amount leaves out post-dated cheques, which are in post_dated_amount. party_name is NULL on ' +
    'vouchers with no single party (several parties, expenses, till paid in / out), and party (the ' +
    'view) holds only customer and supplier cards: a filter or join on the party leaves money out, ' +
    'so show what it left out as one last row (see the rules).',
  columns: [
    { name: 'kind', type: 'text', meaning: "'RECEIPT' (money in) or 'PAYMENT' (money out)" },
    {
      name: 'voucher_type',
      type: 'text',
      meaning:
        'e.g. Receipt (Bill-wise), Receipt Voucher, Order Advance Receipt, Payment Voucher, Expense Voucher, Till Paid In / Out',
    },
    { name: 'voucher_no', type: 'text', meaning: 'voucher number' },
    { name: 'voucher_date', type: 'date', meaning: 'voucher date' },
    { name: 'acc_year', type: 'text', meaning: 'financial year' },
    { name: 'branch_name', type: 'text', meaning: 'branch' },
    {
      name: 'party_name',
      type: 'text',
      meaning: 'party received from / paid to (NULL when the voucher has no single party)',
    },
    { name: 'party_id', type: 'uuid', meaning: 'join key to party' },
    { name: 'amount', type: 'numeric', meaning: 'amount received or paid now' },
    {
      name: 'post_dated_amount',
      type: 'numeric',
      meaning: 'post-dated cheques taken with this voucher',
    },
    { name: 'paid_through', type: 'text', meaning: "how it was paid, e.g. 'Cash, Cheque'" },
    { name: 'remarks', type: 'text', meaning: 'narration' },
    { name: 'entered_by', type: 'text', meaning: 'user who saved it' },
    {
      name: 'has_post_dated_cheque',
      type: 'boolean',
      meaning: 'a post-dated cheque is part of it',
    },
  ],
  sql: () => SQL,
};
