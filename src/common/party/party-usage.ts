import { Prisma } from '@prisma/client';

/**
 * Masters batch 2026-12-01 (form-open-items "Masters Suppliers / Customers / Ledgers", user
 * decision 1): a supplier, customer or ledger is NOT deleted while anything uses it. The
 * refusal names what, by kind, with counts ("12 purchase orders, 1 purchase bill"); the user
 * is told to untick Active instead.
 *
 * What counts as a use:
 * - a document in any status but CANCELLED (drafts count: a draft names the party and would
 *   post to a deleted ledger) and not soft-deleted;
 * - a voucher that is neither CANCELLED nor the reversal of a cancelled one;
 * - a live (not soft-deleted) master row that points at the ledger.
 *
 * Scopes:
 * - SUPPLIER: the supplier role's own documents (used when a live customer keeps the ledger);
 * - CUSTOMER: the customer role's own documents (when a live supplier keeps the ledger);
 * - LEDGER: both roles' documents, plus every other use of the ledger row (vouchers, opening
 *   balances, the posting map, masters that point at it). Used by the ledger delete and by a
 *   party delete that takes the ledger with it.
 *
 * Left out on purpose (they are lines or mirrors of documents counted above, or the ledger's
 * own detail rows): tender / charge / bill-balance / bill-adjustment / TDS / TCS / GST register
 * rows, stock-ledger rows, bank accounts and ship-to addresses of the ledger itself.
 */
export type PartyUseScope = 'SUPPLIER' | 'CUSTOMER' | 'LEDGER';

/** One kind of use and how many rows of it. `label` is already singular / plural. */
export interface PartyUse {
  kind: string;
  label: string;
  count: number;
}

type UsageClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
type UseGroup = 'SUPPLIER' | 'CUSTOMER' | 'LEDGER' | 'OWNER';

interface UseKind {
  kind: string;
  one: string;
  many: string;
  group: UseGroup;
  /** A scalar count; `p.id` is the ledger / party id. */
  sql: Prisma.Sql;
}

/** A voucher that is the reversal written by a cancel (its original names it). */
const NOT_A_REVERSAL = Prisma.sql`NOT EXISTS (SELECT 1 FROM accounts.acc_voucher_header o
                                       WHERE o.avh_reversal_voucher_id = h.avh_voucher_id)`;

/** Base voucher types (child types take their parent's): receipts and payments. */
const RECEIPT_TYPES = Prisma.sql`(12, 30)`;
const PAYMENT_TYPES = Prisma.sql`(31, 33)`;

/** Voucher source types whose document is counted by its own kind below. */
const DOCUMENT_SOURCES = Prisma.sql`('PURCHASE_BILL', 'GRN', 'PURCHASE_RETURN', 'SHORTAGE_RECEIPT',
  'SALE_BILL', 'SALE_RETURN', 'DELIVERY_CHALLAN', 'DC_RETURN', 'SALES_ORDER', 'SALE_BILL_RETENDER')`;

const doc = (table: string, partyCol: string, statusCol: string, deletedCol: string): Prisma.Sql =>
  Prisma.sql`SELECT count(*)::int FROM ${Prisma.raw(table)}
              WHERE ${Prisma.raw(partyCol)} = p.id AND ${Prisma.raw(deletedCol)} = false
                AND ${Prisma.raw(statusCol)} <> 'CANCELLED'`;

const live = (table: string, where: string, deletedCol: string): Prisma.Sql =>
  Prisma.sql`SELECT count(*)::int FROM ${Prisma.raw(table)}
              WHERE (${Prisma.raw(where)}) AND ${Prisma.raw(deletedCol)} = false`;

const partyVouchers = (baseTypes: Prisma.Sql): Prisma.Sql =>
  Prisma.sql`SELECT count(*)::int FROM accounts.acc_voucher_header h
               JOIN accounts.acc_voucher_types t ON t.vchr_type_id = h.avh_voucher_type_id
              WHERE h.avh_party_id = p.id AND h.avh_is_deleted = false
                AND h.avh_voucher_status <> 'CANCELLED' AND h.avh_src_doc_type IS NULL
                AND COALESCE(t.vchr_parent_id, t.vchr_type_id) IN ${baseTypes}
                AND ${NOT_A_REVERSAL}`;

const cheques = (traType: 'P' | 'R'): Prisma.Sql =>
  Prisma.sql`SELECT count(*)::int FROM accounts.acc_pdc_register
              WHERE apd_party_id = p.id AND apd_tra_type = ${traType} AND apd_is_deleted = false
                AND apd_status <> 'CANCELLED'`;

/**
 * Every other voucher on the ledger: a live leg on it, or its party / opposite ledger. The
 * party's own documents (and its receipts / payments) are counted by their kinds, not here.
 */
const OTHER_VOUCHERS = Prisma.sql`SELECT count(*)::int FROM accounts.acc_voucher_header h
    JOIN accounts.acc_voucher_types t ON t.vchr_type_id = h.avh_voucher_type_id
   WHERE h.avh_is_deleted = false AND h.avh_voucher_status <> 'CANCELLED'
     AND (h.avh_party_id = p.id OR h.avh_opposite_ledger_id = p.id
          OR h.avh_voucher_id IN (SELECT v.av_voucher_id FROM accounts.acc_vouchers v
                                   WHERE v.av_ledger_id = p.id AND v.av_is_deleted = false))
     AND ${NOT_A_REVERSAL}
     AND NOT COALESCE(h.avh_party_id = p.id
                      AND (h.avh_src_doc_type IN ${DOCUMENT_SOURCES}
                           OR (h.avh_src_doc_type IS NULL
                               AND COALESCE(t.vchr_parent_id, t.vchr_type_id) IN (12, 30, 31, 33))),
                      false)`;

/** The registry, in the order the refusal names the kinds. */
export const PARTY_USE_KINDS: readonly UseKind[] = [
  // ── the supplier role ────────────────────────────────────────────────────────
  { kind: 'PURCHASE_ORDER', one: 'purchase order', many: 'purchase orders', group: 'SUPPLIER',
    sql: doc('purchase.pur_order', 'po_supplier_id', 'po_status', 'po_is_deleted') },
  { kind: 'GRN', one: 'GRN', many: 'GRNs', group: 'SUPPLIER',
    sql: doc('purchase.pur_grn', 'grn_supplier_id', 'grn_status', 'grn_is_deleted') },
  { kind: 'PURCHASE_BILL', one: 'purchase bill', many: 'purchase bills', group: 'SUPPLIER',
    sql: doc('purchase.pur_invoice', 'pi_supplier_id', 'pi_status', 'pi_is_deleted') },
  { kind: 'PURCHASE_RETURN', one: 'purchase return', many: 'purchase returns', group: 'SUPPLIER',
    sql: doc('purchase.pur_return', 'pr_supplier_id', 'pr_status', 'pr_is_deleted') },
  { kind: 'SHORTAGE_RECEIPT', one: 'shortage receipt', many: 'shortage receipts', group: 'SUPPLIER',
    sql: doc('purchase.pur_shortage_receipt', 'psr_supplier_id', 'psr_status', 'psr_is_deleted') },
  { kind: 'PAYMENT', one: 'payment', many: 'payments', group: 'SUPPLIER', sql: partyVouchers(PAYMENT_TYPES) },
  { kind: 'CHEQUE_ISSUED', one: 'issued cheque', many: 'issued cheques', group: 'SUPPLIER', sql: cheques('P') },
  // ── the customer role ────────────────────────────────────────────────────────
  { kind: 'SALE_BILL', one: 'sale bill', many: 'sale bills', group: 'CUSTOMER',
    sql: doc('sales.sale_bill', 'sb_cust_id', 'sb_status', 'sb_is_deleted') },
  { kind: 'SALE_ORDER', one: 'sale order', many: 'sale orders', group: 'CUSTOMER',
    sql: doc('sales.sale_order', 'so_cust_id', 'so_status', 'so_is_deleted') },
  { kind: 'QUOTATION', one: 'quotation', many: 'quotations', group: 'CUSTOMER',
    sql: doc('sales.sale_quotation', 'sq_cust_id', 'sq_status', 'sq_is_deleted') },
  { kind: 'DELIVERY_CHALLAN', one: 'delivery challan', many: 'delivery challans', group: 'CUSTOMER',
    sql: doc('sales.sale_dc', 'sdc_cust_id', 'sdc_status', 'sdc_is_deleted') },
  { kind: 'DC_RETURN', one: 'challan return', many: 'challan returns', group: 'CUSTOMER',
    sql: doc('sales.sale_dc_return', 'sdr_cust_id', 'sdr_status', 'sdr_is_deleted') },
  { kind: 'SALE_RETURN', one: 'sale return', many: 'sale returns', group: 'CUSTOMER',
    sql: doc('sales.sale_return', 'sr_cust_id', 'sr_status', 'sr_is_deleted') },
  { kind: 'RECEIPT', one: 'receipt', many: 'receipts', group: 'CUSTOMER', sql: partyVouchers(RECEIPT_TYPES) },
  { kind: 'CHEQUE_RECEIVED', one: 'received cheque', many: 'received cheques', group: 'CUSTOMER', sql: cheques('R') },
  // ── the ledger row itself ────────────────────────────────────────────────────
  { kind: 'VOUCHER', one: 'voucher', many: 'vouchers', group: 'LEDGER', sql: OTHER_VOUCHERS },
  { kind: 'OPENING_BALANCE', one: 'opening balance', many: 'opening balances', group: 'LEDGER',
    sql: Prisma.sql`SELECT count(*)::int FROM accounts.acc_opening_balance
                     WHERE op_ledger_id = p.id AND op_is_deleted = false AND op_amount <> 0` },
  { kind: 'LEDGER_MAP', one: 'ledger mapping', many: 'ledger mappings', group: 'LEDGER',
    sql: live('accounts.acc_ledger_map', 'alm_ledger_id = p.id', 'alm_is_deleted') },
  { kind: 'BANK_CHEQUE', one: 'cheque on this bank', many: 'cheques on this bank', group: 'LEDGER',
    sql: Prisma.sql`SELECT count(*)::int FROM accounts.acc_pdc_register
                     WHERE apd_bank_ledger_id = p.id AND apd_is_deleted = false
                       AND apd_status <> 'CANCELLED'` },
  { kind: 'CHEQUE_BOOK', one: 'cheque book', many: 'cheque books', group: 'LEDGER',
    sql: live('accounts.acc_cheque_book', 'acb_bank_ledger_id = p.id', 'acb_is_deleted') },
  { kind: 'TENDER', one: 'payment type', many: 'payment types', group: 'LEDGER',
    sql: live(
      'accounts.acc_tender_master',
      'tnd_ledger_id = p.id OR tnd_settlement_ledger_id = p.id OR tnd_surcharge_ledger_id = p.id',
      'tnd_is_deleted',
    ) },
  { kind: 'CHARGE', one: 'charge', many: 'charges', group: 'LEDGER',
    sql: live('public.charge_master', 'chg_ledger_code = p.id', 'chg_is_deleted') },
  { kind: 'STOCK_REASON', one: 'stock reason', many: 'stock reasons', group: 'LEDGER',
    sql: live('stock.stock_reason_master', 'srm_gl_ledger_id = p.id', 'srm_is_deleted') },
  { kind: 'TAX_RATE', one: 'tax rate', many: 'tax rates', group: 'LEDGER',
    sql: live('inventory.tax_rate_ledger', 'trl_ledger_id = p.id', 'trl_is_deleted') },
  { kind: 'SAFE', one: 'safe', many: 'safes', group: 'LEDGER',
    sql: live('accounts.till_safe', 'tsf_ledger_id = p.id', 'tsf_is_deleted') },
  { kind: 'TILL_REASON', one: 'till reason', many: 'till reasons', group: 'LEDGER',
    sql: live('accounts.till_reason', 'trs_ledger_id = p.id', 'trs_is_deleted') },
  { kind: 'LOYALTY_MEMBER', one: 'loyalty member', many: 'loyalty members', group: 'LEDGER',
    sql: live('sales.loyalty_member', 'lmb_party_ledger_id = p.id', 'lmb_is_deleted') },
  { kind: 'TAX_CERTIFICATE', one: 'tax certificate', many: 'tax certificates', group: 'LEDGER',
    sql: live('accounts.acc_party_tax_certificate', 'ptc_party_id = p.id', 'ptc_is_deleted') },
  // ── other masters that ARE this ledger (a party delete that takes the ledger) ──
  { kind: 'SALE_AGENT', one: 'sale agent', many: 'sale agents', group: 'OWNER',
    sql: live('sales.sale_agents', 'sa_id = p.id', 'sa_is_deleted') },
  { kind: 'EMPLOYEE', one: 'employee', many: 'employees', group: 'OWNER',
    sql: live('public.employee_master', 'emp_loan_ledger_id = p.id OR emp_commission_ledger_id = p.id', 'emp_is_deleted') },
  { kind: 'PURCHASE_AGENT', one: 'purchase agent', many: 'purchase agents', group: 'OWNER',
    sql: live('purchase.pur_agent', 'pag_id = p.id', 'pag_is_deleted') },
  { kind: 'TRANSPORTER', one: 'transporter', many: 'transporters', group: 'OWNER',
    sql: live('public.transporter_master', 'trn_ledger_id = p.id', 'trn_is_deleted') },
];

/** The groups a scope counts. */
export function useGroupsOf(scope: PartyUseScope, withOwners: boolean): UseGroup[] {
  if (scope !== 'LEDGER') {
    return [scope];
  }
  return withOwners ? ['SUPPLIER', 'CUSTOMER', 'LEDGER', 'OWNER'] : ['SUPPLIER', 'CUSTOMER', 'LEDGER'];
}

/**
 * What uses the ledger / party `ledId`, kinds with a count above 0 only, in registry order.
 * One round trip. `withOwners` adds the masters that are this ledger (sale agent, employee,
 * purchase agent, transporter) — for a party delete that takes the ledger; the ledger delete
 * refuses those first with LEDGER_OWNED_BY_MASTER.
 */
export async function partyUses(
  client: UsageClient,
  ledId: string,
  scope: PartyUseScope,
  withOwners = false,
): Promise<PartyUse[]> {
  const groups = useGroupsOf(scope, withOwners);
  const kinds = PARTY_USE_KINDS.filter((k) => groups.includes(k.group));
  const rows = await client.$queryRaw<{ kind: string; n: number }[]>`
    WITH p AS (SELECT ${ledId}::uuid AS id)
    SELECT v.kind, v.n
      FROM p CROSS JOIN LATERAL (VALUES ${Prisma.join(
        kinds.map((k) => Prisma.sql`(${k.kind}::text, (${k.sql}))`),
      )}) AS v(kind, n)`;
  const counts = new Map(rows.map((r) => [r.kind, Number(r.n ?? 0)]));
  const out: PartyUse[] = [];
  for (const k of kinds) {
    const count = counts.get(k.kind) ?? 0;
    if (count > 0) {
      out.push({ kind: k.kind, label: count === 1 ? k.one : k.many, count });
    }
  }
  return out;
}

/** "12 purchase orders, 1 purchase bill". */
export function describeUses(uses: readonly PartyUse[]): string {
  return uses.map((u) => `${u.count} ${u.label}`).join(', ');
}
