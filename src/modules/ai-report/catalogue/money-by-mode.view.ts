import type { AiView } from './catalogue.types';

/**
 * money_by_mode — one row per money line (cash, card, UPI, cheque, bank, wallet, gift voucher,
 * loyalty) of a POSTED sale bill, sale return, receipt, payment or sales-order advance.
 *
 * Tender rows outlive their document (plan §10 risk 1): each row is kept only when its own
 * source is POSTED — sale bill → sb_status, sale return → sr_status, anything else → the
 * voucher it posted (td_voucher_id) with nature RECEIPT / PAYMENT, and that voucher is not a
 * reversal (a reversal's parent is CANCELLED; a post-dated cheque's parent is POSTED).
 * Left out: CREDIT / TEMP_CR lines (not money), till moves (CONTRA) and journals (cheque
 * bounce, tender settlement, till variance), and the SALES / CREDIT_NOTE voucher copies of
 * sale-bill tenders (the bill's own rows already count them).
 */
const SQL = `
SELECT CASE td.td_src_doc_type
         WHEN 'SALE_BILL' THEN 'SALE BILL'
         WHEN 'SALE_RETURN' THEN 'SALE RETURN'
         WHEN 'SALES_ORDER' THEN 'SALES ORDER'
         ELSE vt.vchr_nature::text END AS doc_kind,
       COALESCE(sb.sb_bill_refno, sr.sr_return_refno, sv.avh_voucher_refno, v.avh_voucher_refno)::text AS doc_no,
       td.td_doc_date AS doc_date,
       btrim(td.td_acc_year)::text AS acc_year,
       br.br_name::text AS branch_name,
       l.led_name::text AS party_name,
       td.td_party_ledger_id AS party_id,
       tt.ttm_display_name::text AS mode,
       CASE WHEN btrim(td.td_dr_cr) = 'DR' THEN 'IN' ELSE 'OUT' END::text AS direction,
       COALESCE(td.td_amount, 0) AS amount,
       CASE WHEN btrim(td.td_dr_cr) = 'DR' THEN COALESCE(td.td_amount, 0)
            ELSE -COALESCE(td.td_amount, 0) END AS signed_amount,
       COALESCE(td.td_is_pdc, false) AS is_post_dated,
       td.td_instrument_date AS instrument_date,
       u.usr_display_name::text AS entered_by
  FROM accounts.acc_tender_detail td
  JOIN accounts.acc_tender_types tt ON tt.ttm_type_id = td.td_tender_type_id
  JOIN public.branch_master br ON br.br_id = td.td_branch_id
  LEFT JOIN sales.sale_bill sb
    ON td.td_src_doc_type = 'SALE_BILL' AND sb.sb_id = td.td_src_doc_id AND sb.sb_acc_year = td.td_acc_year
  LEFT JOIN sales.sale_return sr
    ON td.td_src_doc_type = 'SALE_RETURN' AND sr.sr_id = td.td_src_doc_id AND sr.sr_acc_year = td.td_acc_year
  LEFT JOIN accounts.acc_voucher_header v
    ON td.td_src_doc_type NOT IN ('SALE_BILL', 'SALE_RETURN')
   AND v.avh_voucher_id = td.td_voucher_id AND v.avh_acc_year = td.td_acc_year
  LEFT JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = v.avh_voucher_type_id
  LEFT JOIN accounts.acc_voucher_header sv
    ON td.td_src_doc_type NOT IN ('SALE_BILL', 'SALE_RETURN')
   AND sv.avh_voucher_id = td.td_src_doc_id AND sv.avh_acc_year = td.td_acc_year
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = td.td_party_ledger_id
  LEFT JOIN public.user_master u ON u.usr_id = td.td_user_id
 WHERE td.td_company_id = $1::uuid
   AND td.td_branch_id = ANY ($2::uuid[])
   AND td.td_is_deleted = false
   AND td.td_is_voided = false
   AND tt.ttm_type_name NOT IN ('CREDIT', 'TEMP_CR')
   AND (   (td.td_src_doc_type = 'SALE_BILL' AND sb.sb_status = 'POSTED' AND sb.sb_is_deleted = false)
        OR (td.td_src_doc_type = 'SALE_RETURN' AND sr.sr_status = 'POSTED' AND sr.sr_is_deleted = false)
        OR (td.td_src_doc_type NOT IN ('SALE_BILL', 'SALE_RETURN')
            AND v.avh_voucher_status = 'POSTED'
            AND v.avh_is_deleted = false
            AND vt.vchr_nature IN ('RECEIPT', 'PAYMENT')
            AND (v.avh_against_voucher_id IS NULL
                 OR EXISTS (SELECT 1 FROM accounts.acc_voucher_header p
                             WHERE p.avh_voucher_id = v.avh_against_voucher_id
                               AND p.avh_acc_year = v.avh_against_acc_year
                               AND p.avh_voucher_status = 'POSTED'))))`;

export const MONEY_BY_MODE_VIEW: AiView = {
  name: 'money_by_mode',
  title: 'Money by mode',
  grain: 'one row per money line (cash, card, UPI, cheque, …) of a posted document',
  description:
    'Money taken or paid on posted sale bills, sale returns, receipts, payments and sales-order ' +
    "advances. Credit sales are not money and are not here. direction 'IN' = received, 'OUT' = paid; " +
    'SUM(signed_amount) is the net. A post-dated cheque has is_post_dated true; count it by ' +
    'instrument_date when the user asks when the money comes in. Bounced cheques are not taken off.',
  columns: [
    {
      name: 'doc_kind',
      type: 'text',
      meaning: "'SALE BILL', 'SALE RETURN', 'RECEIPT', 'PAYMENT' or 'SALES ORDER'",
    },
    { name: 'doc_no', type: 'text', meaning: 'document number' },
    { name: 'doc_date', type: 'date', meaning: 'document date' },
    { name: 'acc_year', type: 'text', meaning: 'financial year' },
    { name: 'branch_name', type: 'text', meaning: 'branch' },
    { name: 'party_name', type: 'text', meaning: 'party (NULL for a walk-in cash sale)' },
    { name: 'party_id', type: 'uuid', meaning: 'join key to party' },
    {
      name: 'mode',
      type: 'text',
      meaning:
        "'Cash', 'Card', 'UPI', 'Wallet', 'Cheque', 'Bank Transfer', 'RRN', 'Gift Voucher', 'Loyalty Points'",
    },
    { name: 'direction', type: 'text', meaning: "'IN' money received, 'OUT' money paid" },
    { name: 'amount', type: 'numeric', meaning: 'amount (always plus)' },
    { name: 'signed_amount', type: 'numeric', meaning: 'plus when IN, minus when OUT' },
    { name: 'is_post_dated', type: 'boolean', meaning: 'a post-dated cheque' },
    { name: 'instrument_date', type: 'date', meaning: 'cheque / instrument date' },
    { name: 'entered_by', type: 'text', meaning: 'user who took or paid it' },
  ],
  sql: () => SQL,
};
