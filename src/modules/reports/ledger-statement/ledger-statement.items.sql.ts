import { Prisma } from '@prisma/client';

/**
 * Ledger Statement redesign (plan-ledger-statement-2026-12-15 §5.3, LS-09): the
 * SQL behind `/voucher-legs`'s `items`, `bill` and `settles` — the Space unfold
 * and the Details pane.
 *
 * READ-ONLY. The sales and purchase item tables are read here, in this module's
 * own file, so no sales or purchase file changes (the owner: "avoid the sales
 * module now"). Every value is a parameter; the only `Prisma.raw` text is the
 * table and column names of ITEM_SOURCES below, a fixed whitelist.
 */

interface ItemSource {
  table: string;
  /** The document id column (the FK to the header). */
  doc: string;
  year: string;
  deleted: string;
  line: string;
  item: string;
  qty: string;
  rate: string;
  amount: string;
  /** An FK to inventory.item_unit_conversion.iuc_id (checked in pg_constraint 15/12). */
  unit: string;
}

/**
 * avh_src_doc_type → the item table. Each has an index led by (doc, year,
 * line) WHERE live: ix_sbi_bill (P0, 20261215220000), ix_sri_return, ix_sdi_dc,
 * ix_sdri_return, ix_pii_pi, ix_pri_pr — so the filter is doc + year + live and
 * the order is the line number.
 */
export const ITEM_SOURCES: Readonly<Record<string, ItemSource>> = {
  SALE_BILL: {
    table: 'sales.sale_bill_item',
    doc: 'sbi_bill_id',
    year: 'sbi_acc_year',
    deleted: 'sbi_is_deleted',
    line: 'sbi_line_no',
    item: 'sbi_item_id',
    qty: 'sbi_bill_qty',
    rate: 'sbi_rate',
    amount: 'sbi_net_amt',
    unit: 'sbi_item_unit_id',
  },
  SALE_RETURN: {
    table: 'sales.sale_return_item',
    doc: 'sri_return_id',
    year: 'sri_acc_year',
    deleted: 'sri_is_deleted',
    line: 'sri_line_no',
    item: 'sri_item_id',
    qty: 'sri_return_qty',
    rate: 'sri_rate',
    amount: 'sri_net_amt',
    unit: 'sri_item_unit_id',
  },
  DELIVERY_CHALLAN: {
    table: 'sales.sale_dc_item',
    doc: 'sdi_dc_id',
    year: 'sdi_acc_year',
    deleted: 'sdi_is_deleted',
    line: 'sdi_line_no',
    item: 'sdi_item_id',
    qty: 'sdi_dc_qty',
    rate: 'sdi_rate',
    amount: 'sdi_net_amt',
    unit: 'sdi_item_unit_id',
  },
  DC_RETURN: {
    table: 'sales.sale_dc_return_item',
    doc: 'sdri_return_id',
    year: 'sdri_acc_year',
    deleted: 'sdri_is_deleted',
    line: 'sdri_line_no',
    item: 'sdri_item_id',
    qty: 'sdri_return_qty',
    rate: 'sdri_rate',
    amount: 'sdri_net_amt',
    unit: 'sdri_item_unit_id',
  },
  PURCHASE_BILL: {
    table: 'purchase.pur_invoice_item',
    doc: 'pii_pi_id',
    year: 'pii_acc_year',
    deleted: 'pii_is_deleted',
    line: 'pii_line_no',
    item: 'pii_item_id',
    qty: 'pii_billed_qty',
    rate: 'pii_rate',
    amount: 'pii_total_amt',
    unit: 'pii_uom_id',
  },
  PURCHASE_RETURN: {
    table: 'purchase.pur_return_item',
    doc: 'pri_pr_id',
    year: 'pri_acc_year',
    deleted: 'pri_is_deleted',
    line: 'pri_line_no',
    item: 'pri_item_id',
    qty: 'pri_qty',
    rate: 'pri_rate',
    amount: 'pri_total_amt',
    unit: 'pri_uom_id',
  },
};

/**
 * 2026-12-16 (owner decision on the review's "purchase rates in the unfold"):
 * the purchase-side documents, by avh_src_doc_type, whose item RATE and AMOUNT
 * `/voucher-legs` answers only to a user with View on menu 24 (Purchase Entry).
 * PURCHASE_BILL = voucher types 53 Purchase and 24 Journal; PURCHASE_RETURN =
 * 51; GRN = 50 (Goods Received Note, no item source above yet, so its items are
 * [] today). Sales-side documents are not in it.
 */
export const PURCHASE_SIDE_DOC_TYPES: ReadonlySet<string> = new Set([
  'PURCHASE_BILL',
  'PURCHASE_RETURN',
  'GRN',
]);

/** fixed.menu_master 24 "Purchase Entry": View on it shows purchase item rates. */
export const PURCHASE_ENTRY_MENU_ID = 24;

export interface ItemLineRow {
  line_no: number;
  item_name: string | null;
  qty: Prisma.Decimal | null;
  unit: string | null;
  rate: Prisma.Decimal | null;
  amount: Prisma.Decimal | null;
}

/**
 * The live lines of one document, by line number. null for a docType with no
 * item table (receipts, journals, stock vouchers …): the caller answers [].
 * `accYear` = the voucher's avh_acc_year (the document's partition).
 */
export function itemLinesSql(
  docType: string | null,
  docId: string | null,
  accYear: string,
): Prisma.Sql | null {
  const src = docType ? ITEM_SOURCES[docType] : undefined;
  if (!src || !docId) {
    return null;
  }
  const c = (column: string) => Prisma.raw(`x.${column}`);
  return Prisma.sql`
    SELECT ${c(src.line)} AS line_no, i.item_name_en AS item_name, ${c(src.qty)} AS qty,
           um.unit_name AS unit, ${c(src.rate)} AS rate, ${c(src.amount)} AS amount
      FROM ${Prisma.raw(src.table)} x
      LEFT JOIN inventory.item_master i ON i.item_id = ${c(src.item)}
      LEFT JOIN inventory.item_unit_conversion uc ON uc.iuc_id = ${c(src.unit)}
      LEFT JOIN inventory.item_unit_master um ON um.unit_id = uc.iuc_unit_id
     WHERE ${c(src.doc)} = ${docId}::uuid
       AND ${c(src.year)} = ${accYear}::char(9)
       AND ${c(src.deleted)} = false
     ORDER BY ${c(src.line)}`;
}

export interface RaisedBillRow {
  abl_id: string;
  abl_acc_year: string;
  is_this_ledger: boolean;
  bill_no: string | null;
  bill_amount: Prisma.Decimal;
  pending: Prisma.Decimal;
  due_date: Date | null;
  settled_on: Date | null;
}

/**
 * The bills a voucher raises (ix_abl_voucher), this ledger's first. The first
 * row's due date is the head's dueDate; it is `bill` only when it is this
 * ledger's. Pending is the cached figure, i.e. as of today.
 */
export function raisedBillsSql(voucherId: string, accYear: string, ledgerId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT b.abl_id, b.abl_acc_year, (b.abl_party_id = ${ledgerId}::uuid) AS is_this_ledger,
           COALESCE(b.abl_voucher_refno, b.abl_doc_refno) AS bill_no,
           b.abl_bill_amount AS bill_amount, b.abl_pending_amount AS pending,
           b.abl_due_date AS due_date, b.abl_settled_on AS settled_on
      FROM accounts.acc_bill_balance b
     WHERE b.abl_voucher_id = ${voucherId}::uuid AND b.abl_acc_year = ${accYear}::char(9)
       AND b.abl_is_deleted = false
     ORDER BY (b.abl_party_id = ${ledgerId}::uuid) DESC, b.abl_created_on, b.abl_id`;
}

export interface SettledByRow {
  adj_date: Date;
  voucher_no: string | null;
  type_short: string | null;
  amt: Prisma.Decimal;
}

/**
 * What settled one bill (ix_abj_bill), one entry per settling document.
 *
 * Net of retracted rows: a reversal row (abj_reversal_of_id) is summed with
 * the row it retracts, whatever voucher carries it — a receipt amended (same
 * voucher) or cancelled (the mirror voucher) drops out. The settling document
 * is the root row's voucher; a NOTE / ADVANCE adjustment carries none, so it is
 * the voucher of the bill it was set against (a return's credit, an advance).
 */
export function billSettledBySql(billId: string, billYear: string): Prisma.Sql {
  return Prisma.sql`
    WITH r AS (
      SELECT a.abj_id, COALESCE(a.abj_reversal_of_id, a.abj_id) AS root_id, a.abj_amount,
             a.abj_adj_date, a.abj_voucher_id, a.abj_voucher_acc_year,
             a.abj_against_bill_id, a.abj_against_bill_acc_year
        FROM accounts.acc_bill_adjustment a
       WHERE a.abj_bill_id = ${billId}::uuid AND a.abj_bill_acc_year = ${billYear}::char(9)
         AND a.abj_is_deleted = false),
    g AS (
      SELECT root_id, SUM(abj_amount) AS amt FROM r GROUP BY root_id HAVING SUM(abj_amount) <> 0),
    s AS (
      SELECT ro.abj_adj_date AS adj_date,
             COALESCE(ro.abj_voucher_id, ab.abl_voucher_id) AS vid,
             COALESCE(ro.abj_voucher_acc_year, ab.abl_acc_year) AS vyr,
             COALESCE(ab.abl_voucher_refno, ab.abl_doc_refno) AS against_no,
             ro.abj_against_bill_id AS against_id,
             g.amt
        FROM g
        JOIN r ro ON ro.abj_id = g.root_id
        LEFT JOIN accounts.acc_bill_balance ab
          ON ro.abj_voucher_id IS NULL
         AND ab.abl_id = ro.abj_against_bill_id AND ab.abl_acc_year = ro.abj_against_bill_acc_year)
    SELECT MIN(s.adj_date) AS adj_date,
           COALESCE(h.avh_voucher_refno, MIN(s.against_no)) AS voucher_no,
           t.vchr_type_short AS type_short,
           SUM(s.amt) AS amt
      FROM s
      LEFT JOIN accounts.acc_voucher_header h
        ON h.avh_voucher_id = s.vid AND h.avh_acc_year = s.vyr
      LEFT JOIN accounts.acc_voucher_types t ON t.vchr_type_id = h.avh_voucher_type_id
     GROUP BY s.vid, s.vyr, CASE WHEN s.vid IS NULL THEN s.against_id END,
              h.avh_voucher_refno, t.vchr_type_short
    HAVING SUM(s.amt) <> 0
     ORDER BY MIN(s.adj_date), 2`;
}

export interface SettlesRow {
  bill_no: string | null;
  bill_date: Date | null;
  amt: Prisma.Decimal;
}

/**
 * The bills one voucher adjusts for one ledger (ix_abj_voucher), net of
 * retracted rows the same way as billSettledBySql: each of the voucher's rows
 * is summed with the row it retracts / the rows retracting it. A bill the
 * voucher raises itself is left out — a counter tender on a sale bill is an
 * ALLOCATION row of the bill's own voucher, and `bill.settledBy` shows it.
 */
export function voucherSettlesSql(voucherId: string, accYear: string, ledgerId: string): Prisma.Sql {
  return Prisma.sql`
    WITH mine AS (
      SELECT DISTINCT COALESCE(a.abj_reversal_of_id, a.abj_id) AS root_id
        FROM accounts.acc_bill_adjustment a
       WHERE a.abj_voucher_id = ${voucherId}::uuid AND a.abj_voucher_acc_year = ${accYear}::char(9)
         AND a.abj_party_id = ${ledgerId}::uuid AND a.abj_is_deleted = false),
    fam AS (
      SELECT a.abj_bill_id, a.abj_bill_acc_year, a.abj_amount
        FROM accounts.acc_bill_adjustment a JOIN mine m ON a.abj_id = m.root_id
       WHERE a.abj_is_deleted = false
      UNION ALL
      SELECT a.abj_bill_id, a.abj_bill_acc_year, a.abj_amount
        FROM accounts.acc_bill_adjustment a JOIN mine m ON a.abj_reversal_of_id = m.root_id
       WHERE a.abj_is_deleted = false)
    SELECT COALESCE(b.abl_voucher_refno, b.abl_doc_refno) AS bill_no, b.abl_doc_date AS bill_date,
           SUM(f.abj_amount) AS amt
      FROM fam f
      JOIN accounts.acc_bill_balance b
        ON b.abl_id = f.abj_bill_id AND b.abl_acc_year = f.abj_bill_acc_year
     WHERE b.abl_voucher_id IS DISTINCT FROM ${voucherId}::uuid
     GROUP BY f.abj_bill_id, f.abj_bill_acc_year, b.abl_voucher_refno, b.abl_doc_refno, b.abl_doc_date
    HAVING SUM(f.abj_amount) <> 0
     ORDER BY b.abl_doc_date, 1`;
}
