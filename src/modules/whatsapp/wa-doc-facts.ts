import { Prisma } from '@prisma/client';
import { waRefuse } from './wa-errors';
import { billVoucherTypeBlock } from '../sales/bill/bill-voucher-type.helper';
import { einvoiceState } from '../sales/posting/print-before-einvoice';
import { WA_CODES, WA_KIND_OF_DOC, WA_VT, type WaDocType, type WaDocKind } from './wa.constants';

type Raw = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** What a send needs to know of one posted document (§5.2 step 2). */
export interface DocFacts {
  docType: WaDocType;
  kind: WaDocKind;
  docId: string;
  accYear: string;
  companyId: string;
  branchId: string;
  refno: string;
  /** YYYY-MM-DD */
  date: string;
  amount: Prisma.Decimal;
  /** The document's status, unchanged by a send (the tsl step's to_status). */
  status: string;
  posted: boolean;
  cancelled: boolean;
  partyId: string | null;
  /** The name printed on the document (a walk-in's typed name). */
  docPartyName: string | null;
  /** The number typed on the document (an order: so_cust_phone, else so_contact_phone). */
  docPhone: string | null;
  vchrTypeId: number | null;
  deviceId: string | null;
  /** The print purpose the PDF renders under (§5.2 step 7). */
  printPurposeCode: string;
  /** A bill: sb_revision_no, one more with every edit of the posted bill. */
  revision?: number;
  /** A bill that needs an e-invoice and has no IRN yet. */
  einvoicePending?: boolean;
  /** A bill: its e-invoice as the screens see it. */
  einvoice?: ReturnType<typeof einvoiceState>;
}

export interface PartyFacts {
  partyId: string;
  name: string;
  whatsapp: string | null;
  phone1: string | null;
  phone2: string | null;
  lang: string | null;
  remindersOffOn: Date | null;
  allOffOn: Date | null;
}

const SO_POSTED = ['CONFIRMED', 'PARTIAL', 'COMPLETED', 'CLOSED', 'EXPIRED'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const iso = (d: Date | null): string => (d ? d.toISOString().slice(0, 10) : '');

/** Reads the document, refusing a missing one with WA_DOC_NOT_FOUND. */
export async function readDocFacts(
  client: Raw,
  p: { companyId: string; docType: WaDocType; docId: string; accYear: string },
): Promise<DocFacts> {
  const kind = WA_KIND_OF_DOC[p.docType];
  if (p.docType === 'SALE_BILL') return readBillFacts(client, p);
  // Receipts come later.
  if (p.docType !== 'SALES_ORDER') {
    notFound(p);
  }
  const [r] = await client.$queryRaw<
    {
      so_branch_id: string;
      so_order_refno: string | null;
      so_order_date: Date | null;
      so_order_amt: Prisma.Decimal | null;
      so_status: string;
      so_cust_id: string | null;
      so_cust_name: string | null;
      so_cust_phone: string | null;
      so_contact_phone: string | null;
      so_device_id: string | null;
    }[]
  >`
    SELECT so_branch_id, so_order_refno, so_order_date, so_order_amt, so_status, so_cust_id, so_cust_name,
           so_cust_phone, so_contact_phone, so_device_id
      FROM sales.sale_order
     WHERE so_id = ${p.docId}::uuid AND so_acc_year = ${p.accYear}::bpchar
       AND so_company_id = ${p.companyId}::uuid AND so_is_deleted = false`;
  if (!r) notFound(p);
  return {
    docType: p.docType,
    kind,
    docId: p.docId,
    accYear: p.accYear,
    companyId: p.companyId,
    branchId: r.so_branch_id,
    refno: r.so_order_refno ?? '',
    date: iso(r.so_order_date),
    amount: new Prisma.Decimal(r.so_order_amt ?? 0),
    status: r.so_status,
    posted: SO_POSTED.includes(r.so_status),
    cancelled: r.so_status === 'CANCELLED',
    partyId: r.so_cust_id,
    docPartyName: r.so_cust_name,
    docPhone: r.so_cust_phone || r.so_contact_phone,
    vchrTypeId: WA_VT.ORDER,
    deviceId: r.so_device_id,
    printPurposeCode: 'SALE_ORDER',
  };
}

/**
 * A Sales Bill, the shop's own bill types included. Posted = POSTED only; a held bill is a DRAFT, a void one CANCELLED.
 *
 * Printed with the design of its voucher type, as the bill screen does. E-invoice: the register row of the bill says
 * "applicable" for a walk-in bill too, so it must also have a GSTIN or be an export; then anything but a made,
 * not-needed or left-out e-invoice is pending, no row at all included. The status is read as text: newer databases
 * have more of them.
 */
async function readBillFacts(
  client: Raw,
  p: { companyId: string; docId: string; accYear: string },
): Promise<DocFacts> {
  const [r] = await client.$queryRaw<
    {
      sb_branch_id: string;
      sb_bill_refno: string | null;
      sb_bill_date: Date | null;
      sb_bill_amt: Prisma.Decimal | null;
      sb_status: string;
      sb_cust_id: string | null;
      sb_cust_name: string | null;
      sb_cust_phone: string | null;
      sb_vchr_type_id: number | null;
      sb_device_id: string | null;
      sb_revision_no: number;
      einvoice_pending: boolean;
      gde_status: string | null;
      gde_environment: string | null;
      gde_irn: string | null;
    }[]
  >`
    SELECT e.gde_status::text AS gde_status, e.gde_environment::text AS gde_environment, e.gde_irn, b.sb_branch_id, b.sb_bill_refno, b.sb_bill_date, b.sb_bill_amt, b.sb_status, b.sb_cust_id, b.sb_cust_name,
           b.sb_cust_phone, b.sb_vchr_type_id, b.sb_device_id, b.sb_revision_no,
           EXISTS (
             SELECT 1 FROM accounts.acc_voucher_doc_register g
              WHERE g.gdr_id = b.sb_doc_register_id AND g.gdr_acc_year = b.sb_acc_year::text
                AND NOT g.gdr_is_deleted AND g.gdr_is_einvoice_applicable
                AND (btrim(COALESCE(g.gdr_party_gstin, '')) <> '' OR g.gdr_supply_nature::text IN ('EXPORT', 'SEZ'))
                AND NOT EXISTS (
                  SELECT 1 FROM accounts.acc_voucher_doc_einvoice e
                   WHERE e.gde_gdr_id = g.gdr_id AND e.gde_acc_year = g.gdr_acc_year AND NOT e.gde_is_deleted
                     AND e.gde_status::text IN ('GENERATED', 'NA', 'LEFT_OUT'))) AS einvoice_pending
      FROM sales.sale_bill b
      LEFT JOIN accounts.acc_voucher_doc_einvoice e
             ON e.gde_gdr_id = b.sb_doc_register_id AND e.gde_acc_year = b.sb_acc_year AND NOT e.gde_is_deleted
     WHERE b.sb_id = ${p.docId}::uuid AND b.sb_acc_year = ${p.accYear}::bpchar
       AND b.sb_company_id = ${p.companyId}::uuid AND b.sb_is_deleted = false`;
  if (!r) notFound({ docType: 'SALE_BILL', ...p });
  const type = await billVoucherTypeBlock(client, { sbVchrTypeId: r.sb_vchr_type_id, sbCompanyId: p.companyId });
  return {
    docType: 'SALE_BILL',
    kind: WA_KIND_OF_DOC.SALE_BILL,
    docId: p.docId,
    accYear: p.accYear,
    companyId: p.companyId,
    branchId: r.sb_branch_id,
    refno: r.sb_bill_refno ?? '',
    date: iso(r.sb_bill_date),
    amount: new Prisma.Decimal(r.sb_bill_amt ?? 0),
    status: r.sb_status,
    posted: r.sb_status === 'POSTED',
    cancelled: r.sb_status === 'CANCELLED',
    partyId: r.sb_cust_id,
    docPartyName: r.sb_cust_name,
    docPhone: r.sb_cust_phone,
    vchrTypeId: r.sb_vchr_type_id ?? WA_VT.BILL,
    deviceId: r.sb_device_id && UUID.test(r.sb_device_id) ? r.sb_device_id : null,
    printPurposeCode: type.printPurposeCode,
    revision: r.sb_revision_no,
    einvoicePending: r.einvoice_pending,
    einvoice: einvoiceState(r),
  };
}

function notFound(p: { docType: string; docId: string; accYear: string }): never {
  waRefuse(
    WA_CODES.DOC_NOT_FOUND,
    `No ${p.docType} ${p.docId} in year ${p.accYear} for this company`,
    'docId',
  );
}

export async function readParty(client: Raw, partyId: string): Promise<PartyFacts | null> {
  const [r] = await client.$queryRaw<
    {
      led_id: string;
      led_name: string;
      led_whatsapp_no: string | null;
      led_phone1: string | null;
      led_phone2: string | null;
      led_wa_lang: string | null;
      led_wa_reminders_off_on: Date | null;
      led_wa_all_off_on: Date | null;
    }[]
  >`
    SELECT led_id, led_name, led_whatsapp_no, led_phone1, led_phone2, led_wa_lang,
           led_wa_reminders_off_on, led_wa_all_off_on
      FROM accounts.acc_ledger_master
     WHERE led_id = ${partyId}::uuid AND led_is_deleted = false`;
  return r
    ? {
        partyId: r.led_id,
        name: r.led_name,
        whatsapp: r.led_whatsapp_no,
        phone1: r.led_phone1,
        phone2: r.led_phone2,
        lang: r.led_wa_lang,
        remindersOffOn: r.led_wa_reminders_off_on,
        allOffOn: r.led_wa_all_off_on,
      }
    : null;
}

/** The phone a customer is told to call: the branch's, else the company's. */
export async function shopPhone(client: Raw, companyId: string, branchId: string | null): Promise<string | null> {
  const [r] = await client.$queryRaw<{ phone: string | null }[]>`
    SELECT COALESCE(NULLIF(btrim(b.br_phone), ''), NULLIF(btrim(b.br_tel), ''),
                    NULLIF(btrim(c.comp_phone), ''), NULLIF(btrim(c.comp_tel), '')) AS phone
      FROM public.companys c
      LEFT JOIN public.branch_master b ON b.br_id = ${branchId}::uuid
     WHERE c.comp_id = ${companyId}::uuid`;
  return r?.phone ?? null;
}

/** 1234567.5 → "12,34,567.50" (the print designs' ##,##,##0.00). */
export function inr(v: Prisma.Decimal | number | string): string {
  const d = new Prisma.Decimal(v).abs().toFixed(2);
  const [whole, frac] = d.split('.');
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}` : last3;
  return `${grouped}.${frac}`;
}

/** YYYY-MM-DD → DD-MM-YYYY. */
export function dmy(isoDate: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate ?? '');
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}

/**
 * The values a template's named parameters take (§4.3 texts). Only the
 * template's own `params` are sent (the relay refuses an extra or an empty one);
 * a value that is blank goes as "-".
 */
export function templateParams(names: readonly string[], values: Record<string, string | null | undefined>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of names) {
    const v = (values[n] ?? '').toString().replace(/\s+/g, ' ').trim();
    out[n] = (v || '-').slice(0, 1024);
  }
  return out;
}

/** A PDF file name WhatsApp shows the customer: "Bill-BIL04857.pdf". */
export function pdfName(prefix: string, ref: string): string {
  const safe = `${prefix}-${ref}`.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return `${safe.slice(0, 90) || prefix}.pdf`;
}
