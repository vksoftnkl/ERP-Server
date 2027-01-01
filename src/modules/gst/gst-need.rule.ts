import type {
  RegisterDocFlow,
  RegisterDocType,
  RegisterSourceModule,
  RegisterSupplyNature,
} from 'src/common/posting/doc-register.types';

/**
 * When is an e-invoice or an e-way bill needed (plan-einvoice-ewaybill-2026-12-31 E1). One rule,
 * called by DocRegisterService.write() for every document that files a register row.
 * `fill-again.sql` of the same plan says the same in SQL: change both or neither.
 *
 * E-invoice, a sale: the company tick is on; the date is on or after `comp_einvoice_date` when
 * that is filled; invoice, credit note or debit note, going out; at least one taxable line; and
 * the customer has a GST number, or it is export / SEZ. A bill to a customer without one (B2C)
 * needs none, whatever the turnover.
 *
 * E-invoice, a self-invoice: coming in, not a sales document, reverse charge, the seller has no
 * GST number or is overseas, and the law row EINV_RCM_SELF is in force on the date (01-01-2027).
 *
 * E-way bill: the value is ABOVE the state's limit (StatutoryService.ewayApplicable), for what
 * goes out and for goods our own customer sends back. Never for a document of ACCOUNTS (a voucher
 * or an expense): no goods move with it. Never for a sales bill whose goods all went out on
 * delivery challans (`goodsAlreadyMoved`): each challan has its own need. Purchases coming in are
 * phase 7.
 */
export interface GstNeedDoc {
  docType: RegisterDocType;
  docFlow: RegisterDocFlow;
  sourceModule?: RegisterSourceModule;
  supplyNature?: RegisterSupplyNature | null;
  partyGstin?: string | null;
  isReverseCharge?: boolean;
  goodsAlreadyMoved?: boolean;
  lines: readonly { taxability: string }[];
}

/** What the company says about e-invoicing. `startDate` is 'YYYY-MM-DD' or null. */
export interface EinvoiceCompany {
  on: boolean;
  startDate: string | null;
}

const EINVOICE_TYPES: readonly RegisterDocType[] = ['INVOICE', 'CREDIT_NOTE', 'DEBIT_NOTE'];

/** Which e-invoice rule the document falls under, read off the document alone. Most counter bills end here at NONE. */
export function einvoiceKindOf(doc: GstNeedDoc): 'NONE' | 'SALE' | 'SELF' {
  const hasGstin = (doc.partyGstin ?? '').trim() !== '';
  if (doc.docFlow === 'OUTWARD') {
    const abroadOrSez = doc.supplyNature === 'EXPORT' || doc.supplyNature === 'SEZ';
    return EINVOICE_TYPES.includes(doc.docType) &&
      (hasGstin || abroadOrSez) &&
      doc.lines.some((l) => l.taxability === 'TAXABLE')
      ? 'SALE'
      : 'NONE';
  }
  return doc.docFlow === 'INWARD' &&
    (doc.sourceModule ?? 'SALES') !== 'SALES' &&
    doc.isReverseCharge === true &&
    (!hasGstin || doc.supplyNature === 'IMPORT')
    ? 'SELF'
    : 'NONE';
}

export function einvoiceOnFor(company: EinvoiceCompany | null, docDate: string): boolean {
  return company?.on === true && (company.startDate === null || docDate >= company.startDate);
}

/** Can the document need an e-way bill at all? The value limit is asked only then. */
export function ewayPossible(
  doc: Pick<GstNeedDoc, 'docFlow' | 'sourceModule' | 'goodsAlreadyMoved'>,
): boolean {
  if (doc.goodsAlreadyMoved === true) {
    return false;
  }
  const source = doc.sourceModule ?? 'SALES';
  return (
    (doc.docFlow === 'OUTWARD' && source !== 'ACCOUNTS') ||
    (doc.docFlow === 'INWARD' && source === 'SALES')
  );
}
