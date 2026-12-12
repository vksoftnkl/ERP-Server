import {
  gridColumnsOf,
  regionalHeader,
  takenHeaderKeys,
  type ImportColumnSpec,
} from 'src/common/master-import/import-columns';
import type { ImportColumnKind } from 'src/common/master-import/import-types';
import type { ImportFormField } from 'src/common/master-import/import-visibility';
import type { SupplierImportColumn } from './types/supplier-import-api.types';

/**
 * Supplier Import plan rev 1 §5.2 — the supplier column spec. The template follows the Supplier
 * card's Visibility Settings (fixed.form_section / form_field, menu 22, Desktop; seeded by P0,
 * N1): card order, a hidden field or section has no column, a client label is the header (Q15).
 * Left out on purpose (Q11): Company, Branch, Collection days, Default godown, CST no; Company /
 * Branch / Collection days still take the default template's value (decisions 29, 31).
 *
 * Lengths are SaveSupplierDto's (= what the save takes): Address 1–3 200, City / District 100,
 * Regional address 200, Regional city / district / state 100 — the plan's N3 said the live
 * columns' 250, but the DTO refuses more than its limits, so the template promises no more.
 */

interface BaseColumn {
  key: string;
  /** The standard header. */
  header: string;
  kind: ImportColumnKind;
  maxLength?: number;
  exactLength?: number;
  /** In the template even when hidden on the card. */
  always?: boolean;
  /** The save needs it (blank = the default template / a rule, else NO_DEFAULT). */
  required?: boolean;
  /** The card's form_field row that shows / hides it (default: the key itself). */
  formField?: string;
  /** Never takes the client label (the bank columns share one form row). */
  ownHeader?: boolean;
}

/** The one bank account a row may carry (Q9): its six columns, keyed as the bank item's keys. */
export const BANK_KEYS = {
  bankName: 'lbaBankName',
  accountNo: 'lbaAccountNo',
  ifsc: 'lbaIfscCode',
  holder: 'lbaAccountHolder',
  branch: 'lbaBranchName',
  upi: 'lbaUpiId',
} as const;
const BANK_FORM_FIELD = 'ledgerBankAccount';

/** In card order; the name has no form_field row and is always first. */
export const SUPPLIER_BASE_COLUMNS: readonly BaseColumn[] = [
  { key: 'supName', header: 'Supplier name', kind: 'TEXT', maxLength: 200, always: true, required: true },
  { key: 'supGstNo', header: 'GSTIN', kind: 'UPPER', maxLength: 15, always: true },
  { key: 'supShort', header: 'Short name', kind: 'TEXT', maxLength: 50 },
  { key: 'supGroupId', header: 'Supplier group', kind: 'LOOKUP', always: true, required: true },
  { key: 'supGstType', header: 'GST type', kind: 'LOOKUP' },
  { key: 'supPurchaseType', header: 'Purchase type', kind: 'LOOKUP' },
  { key: 'supPanNo', header: 'PAN', kind: 'UPPER', maxLength: 10 },
  { key: 'supDrugLiscenceNo', header: 'Drug licence no', kind: 'TEXT', maxLength: 100 },
  { key: 'supIsActive', header: 'Active', kind: 'YESNO' },
  { key: 'supAddr1', header: 'Address 1', kind: 'TEXT', maxLength: 200 },
  { key: 'supAddr2', header: 'Address 2', kind: 'TEXT', maxLength: 200 },
  { key: 'supAddr3', header: 'Address 3', kind: 'TEXT', maxLength: 200 },
  { key: 'supCity', header: 'City', kind: 'TEXT', maxLength: 100 },
  { key: 'supDistrict', header: 'District', kind: 'TEXT', maxLength: 100 },
  { key: 'supStateCode', header: 'State', kind: 'LOOKUP', always: true, required: true },
  { key: 'supPincode', header: 'PIN', kind: 'DIGITS', exactLength: 6 },
  { key: 'supCountry', header: 'Country', kind: 'TEXT', maxLength: 60 },
  { key: 'supTel', header: 'Telephone', kind: 'DIGITS', maxLength: 20 },
  { key: 'supPhone', header: 'Phone', kind: 'DIGITS', maxLength: 20 },
  { key: 'supMailId', header: 'Email', kind: 'TEXT', maxLength: 120 },
  { key: 'supWhatsappNo', header: 'WhatsApp', kind: 'DIGITS', maxLength: 20 },
  { key: 'supWebsiteAddress', header: 'Website', kind: 'TEXT', maxLength: 200 },
  { key: 'supChequePreName', header: 'Cheque pre-name', kind: 'TEXT', maxLength: 200 },
  { key: 'supCreditDays', header: 'Credit days', kind: 'INT' },
  { key: 'supCashDiscPerc', header: 'Cash disc %', kind: 'DECIMAL' },
  { key: BANK_KEYS.bankName, header: 'Bank name', kind: 'TEXT', maxLength: 200, formField: BANK_FORM_FIELD, ownHeader: true },
  { key: BANK_KEYS.accountNo, header: 'Account no', kind: 'TEXT', maxLength: 50, formField: BANK_FORM_FIELD, ownHeader: true },
  { key: BANK_KEYS.ifsc, header: 'IFSC', kind: 'UPPER', exactLength: 11, formField: BANK_FORM_FIELD, ownHeader: true },
  { key: BANK_KEYS.holder, header: 'Account holder', kind: 'TEXT', maxLength: 200, formField: BANK_FORM_FIELD, ownHeader: true },
  { key: BANK_KEYS.branch, header: 'Bank branch', kind: 'TEXT', maxLength: 200, formField: BANK_FORM_FIELD, ownHeader: true },
  { key: BANK_KEYS.upi, header: 'UPI ID', kind: 'TEXT', maxLength: 100, formField: BANK_FORM_FIELD, ownHeader: true },
  { key: 'supNotes', header: 'Notes', kind: 'TEXT', maxLength: 250 },
  { key: 'supMsmeCategory', header: 'MSME category', kind: 'LOOKUP' },
  { key: 'supMsmeActivity', header: 'MSME activity', kind: 'LOOKUP' },
  { key: 'supMsmeAgreement', header: 'Written agreement', kind: 'YESNO' },
  { key: 'supMsmeAgreedDays', header: 'Agreed days', kind: 'INT' },
  { key: 'supDrugLicenceExpiry', header: 'Drug licence valid to', kind: 'DATE' },
  { key: 'supFssaiNo', header: 'FSSAI no', kind: 'TEXT', maxLength: 20 },
  { key: 'supFssaiValidTo', header: 'FSSAI valid to', kind: 'DATE' },
  { key: 'supShowNotesOnEntry', header: 'Show notes on entry', kind: 'YESNO' },
  { key: 'supIsImport', header: 'Import / overseas', kind: 'YESNO' },
];

/**
 * The card's Regional tab, as a block after the card's own columns (as Customer Import's): free
 * text in any script, trimmed. `header` is the card's label on that tab; a label that would read
 * as another column ("City", "Address 1" …) gets "Regional " in front (regionalHeader).
 */
export const SUPPLIER_REGIONAL_COLUMNS: readonly BaseColumn[] = [
  { key: 'supRegionName', header: 'Regional Name', kind: 'TEXT', maxLength: 200 },
  { key: 'supRegionAddr1', header: 'Address 1', kind: 'TEXT', maxLength: 200 },
  { key: 'supRegionAddr2', header: 'Address 2', kind: 'TEXT', maxLength: 200 },
  { key: 'supRegionAddr3', header: 'Address 3', kind: 'TEXT', maxLength: 200 },
  { key: 'supRegionCity', header: 'City', kind: 'TEXT', maxLength: 100 },
  { key: 'supRegionDistrict', header: 'District', kind: 'TEXT', maxLength: 100 },
  { key: 'supRegionStateName', header: 'State', kind: 'TEXT', maxLength: 100 },
  { key: 'supRegionCountry', header: 'Country', kind: 'TEXT', maxLength: 60 },
];

/** The six bank columns, in their order. */
export const SUPPLIER_BANK_COLUMN_KEYS: readonly string[] = Object.values(BANK_KEYS);
const BANK_KEY_SET: ReadonlySet<string> = new Set(SUPPLIER_BANK_COLUMN_KEYS);

/** One of the bank block's six keys. */
export function isBankKey(key: string): boolean {
  return BANK_KEY_SET.has(key);
}

const REGIONAL_KEYS: ReadonlySet<string> = new Set(SUPPLIER_REGIONAL_COLUMNS.map((column) => column.key));

/** One of the Regional block's eight keys. */
export function isRegionalKey(key: string): boolean {
  return REGIONAL_KEYS.has(key);
}

const BASE_BY_FIELD = new Map<string, BaseColumn[]>();
for (const column of SUPPLIER_BASE_COLUMNS) {
  const field = column.formField ?? column.key;
  BASE_BY_FIELD.set(field, [...(BASE_BY_FIELD.get(field) ?? []), column]);
}

/** The grid's first columns (the PNG's order), then the rest in template order. */
export const SUPPLIER_GRID_LEAD = ['supName', 'supPhone', 'supGstNo', 'supGstType', 'supStateCode', 'supGroupId', 'supCity'];

/**
 * The client's columns in card order (the form rows' order), each with its header (the client
 * label, else the standard one; an "always" column hidden on the card gets " (optional)"), its
 * aliases, and `hidden` for a column the card hides. A base column with no form row (the name,
 * or a row someone deleted) is visible; the name stays first.
 */
export function supplierColumns(formFields: readonly ImportFormField[]): ImportColumnSpec[] {
  const out: ImportColumnSpec[] = [];
  const seen = new Set<string>();
  const add = (base: BaseColumn, field: ImportFormField | null): void => {
    if (seen.has(base.key)) {
      return;
    }
    seen.add(base.key);
    const hiddenOnCard = field !== null && (!field.sectionVisible || !field.fieldVisible);
    const label = (base.ownHeader ? '' : field?.secondaryText?.trim()) || base.header;
    const header = hiddenOnCard && base.always ? `${label} (optional)` : label;
    const aliases = [
      base.header,
      base.ownHeader ? '' : (field?.guiName ?? ''),
      base.ownHeader ? '' : (field?.secondaryText ?? ''),
      base.key,
    ].filter((alias) => alias.trim() !== '');
    out.push({
      key: base.key,
      header,
      aliases: [...new Set(aliases)],
      kind: base.kind,
      maxLength: base.maxLength,
      exactLength: base.exactLength,
      always: base.always === true,
      mustType: base.key === 'supName',
      required: base.required === true,
      hidden: hiddenOnCard && base.always !== true,
    });
  };
  add(SUPPLIER_BASE_COLUMNS[0], null);
  for (const field of formFields) {
    for (const base of BASE_BY_FIELD.get(field.fieldName) ?? []) {
      add(base, field);
    }
  }
  for (const base of SUPPLIER_BASE_COLUMNS) {
    add(base, null);
  }
  // The Regional block (its own form rows: the client label, the visibility), last.
  const taken = takenHeaderKeys(out);
  const fieldOf = new Map(formFields.map((field) => [field.fieldName, field]));
  for (const base of SUPPLIER_REGIONAL_COLUMNS) {
    const field = fieldOf.get(base.key) ?? null;
    const hiddenOnCard = field !== null && (!field.sectionVisible || !field.fieldVisible);
    const label = field?.secondaryText?.trim() || field?.guiName?.trim() || base.header;
    const names = [label, field?.guiName ?? '', field?.secondaryText ?? '', base.header, `Regional ${base.header}`]
      .map((name) => name.trim())
      .filter((name) => name !== '')
      .map((name) => regionalHeader(name, taken));
    out.push({
      key: base.key,
      header: regionalHeader(label, taken),
      aliases: [...new Set([...names, base.key])],
      kind: base.kind,
      maxLength: base.maxLength,
      always: false,
      mustType: false,
      required: false,
      hidden: hiddenOnCard,
    });
  }
  return out;
}

/** The check answer's `columns[]`: the visible columns in grid order. */
export function gridColumns(specs: readonly ImportColumnSpec[], inFile: ReadonlySet<string>): SupplierImportColumn[] {
  return gridColumnsOf(specs, inFile, SUPPLIER_GRID_LEAD, 'supName');
}
