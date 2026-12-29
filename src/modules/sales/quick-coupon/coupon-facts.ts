import { Prisma } from '@prisma/client';
import { ddmmyyyy } from '../../txn-date/business-day';
import { rupees } from '../coupon/coupon-use.rule';
import { NEXERP_GIVE_BY } from '../coupon/utils/coupon.utils';
import {
  MESSAGE_KEYS,
  couponMessage,
  oneLine,
  usedAtText,
  type CouponMessage,
  type MessageKey,
} from './coupon-message';
import { QUICK_REASONS, REASON_WORDS, type QuickReason } from './quick-coupon.types';

/** One quick, birthday or wedding coupon, as its window, its message and its sending read it. */
export interface CouponRow {
  coupon_id: string;
  acc_year: string;
  branch_id: string | null;
  lcb_id: string;
  serial_no: number;
  code: string;
  status: string;
  valid_from: string;
  valid_upto: string;
  remarks: string | null;
  give_by: (typeof NEXERP_GIVE_BY)[number];
  amount: Prisma.Decimal;
  min_bill: Prisma.Decimal;
  cust_id: string;
  cust_name: string;
  mobile: string | null;
  company_name: string;
  /** The branch it works at; null = every branch. */
  branch_name: string | null;
}

export async function readCoupon(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  companyId: string,
  couponId: string,
): Promise<CouponRow | null> {
  const [row] = await client.$queryRaw<CouponRow[]>`
    SELECT c.lcp_id AS coupon_id, btrim(c.lcp_acc_year) AS acc_year, c.lcp_branch_id AS branch_id,
           b.lcb_id, c.lcp_serial_no AS serial_no, c.lcp_code AS code,
           c.lcp_status AS status, c.lcp_remarks AS remarks, b.lcb_give_by AS give_by,
           to_char(c.lcp_valid_from, 'YYYY-MM-DD') AS valid_from,
           to_char(c.lcp_valid_upto, 'YYYY-MM-DD') AS valid_upto,
           s.prs_disc_amt AS amount, s.prs_exceeds AS min_bill,
           cu.cus_id AS cust_id, COALESCE(cu.cus_name, '') AS cust_name,
           COALESCE(NULLIF(btrim(cu.cus_whatsapp_no), ''), NULLIF(btrim(cu.cus_phone1), ''),
                    NULLIF(btrim(cu.cus_phone2), '')) AS mobile,
           co.comp_name AS company_name, br.br_name AS branch_name
      FROM sales.loyalty_coupon c
      JOIN sales.loyalty_coupon_batch b ON b.lcb_id = c.lcp_lcb_id
      JOIN sales.promotion_scheme p ON p.prm_coupon_batch_id = b.lcb_id AND p.prm_is_deleted = false
      JOIN sales.promotion_scheme_slab s ON s.prs_prm_id = p.prm_id AND s.prs_is_deleted = false
      JOIN sales.customers cu ON cu.cus_id = c.lcp_cust_id
      JOIN public.companys co ON co.comp_id = c.lcp_comp_id
      -- LEFT: a batch for every branch has none
      LEFT JOIN public.branch_master br ON br.br_id = b.lcb_branch_id
     WHERE c.lcp_id = ${couponId}::uuid
       AND c.lcp_comp_id = ${companyId}::uuid
       AND c.lcp_is_deleted = false
       AND b.lcb_is_transferable = false
       AND b.lcb_give_by = ANY(${[...NEXERP_GIVE_BY]}::text[])`;
  return row ?? null;
}

export function reasonOf(row: CouponRow): QuickReason | null {
  return QUICK_REASONS.find((r) => REASON_WORDS[r] === row.remarks) ?? null;
}

/** The wording asked for, else the one that fits the coupon. */
export function messageKeyOf(row: CouponRow, asked?: MessageKey): MessageKey {
  const reason = reasonOf(row);
  return (
    asked ??
    MESSAGE_KEYS.find((k) => k === reason) ??
    MESSAGE_KEYS.find((k) => k === row.give_by) ??
    'GENERAL'
  );
}

/** Without where it works, which each language says in its own words. */
function valuesOf(row: CouponRow): Record<string, string> {
  return {
    customer_name: oneLine(row.cust_name) || 'Customer',
    amount: rupees(row.amount),
    min_bill: rupees(row.min_bill),
    code: row.code,
    last_date: ddmmyyyy(row.valid_upto),
  };
}

/** The text on the screen. */
export function messageOf(row: CouponRow, key: MessageKey): CouponMessage {
  return couponMessage(key, row.company_name, row.branch_name, valuesOf(row));
}

/** The same values, named as the wording at Meta names them. */
export function sentValuesOf(row: CouponRow, lang: string): Record<string, string> {
  const usedAt = usedAtText(row.branch_name);
  return { ...valuesOf(row), used_at: lang === 'ta' ? usedAt.ta : usedAt.en };
}

/** For the Copy code button: Meta does not say it takes a hyphen, and a bill finds the coupon without one too. */
export function copyCodeOf(row: Pick<CouponRow, 'code'>): string {
  return row.code.replace(/-/g, '');
}
