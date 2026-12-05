import { headerFullKey, headerKey, type ImportColumnSpec } from 'src/common/master-import/import-columns';
import type { ImportColumnKind } from 'src/common/master-import/import-types';
import type { CustomerImportColumn } from './types/customer-import-api.types';

/**
 * Customer Import plan rev 3 §5.2 — the customer column spec. The template follows the Customer
 * card's Visibility Settings (fixed.form_section / form_field, menu 10, Desktop): card order, a
 * hidden field or section has no column, a client label is the header (Q16 revised). Left out on
 * purpose: Company, Branch, e-Commerce GSTIN and Collection days; they take the default
 * template's value (decision 26). The Regional tab is a block of its own after the card's
 * columns (user 05-12, reversing Q16's "left out"), then the Loyalty block last.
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
  /** The save needs it (blank = the default template, else NO_DEFAULT). */
  required?: boolean;
}

/** In card order; the name has no form_field row and is always first. */
export const CUSTOMER_BASE_COLUMNS: readonly BaseColumn[] = [
  { key: 'cusName', header: 'Customer name', kind: 'TEXT', maxLength: 200, always: true, required: true },
  { key: 'cusGstNo', header: 'GSTIN', kind: 'UPPER', maxLength: 15, always: true },
  { key: 'cusShort', header: 'Short name', kind: 'TEXT', maxLength: 50 },
  { key: 'cusGroupId', header: 'Customer type', kind: 'LOOKUP', always: true, required: true },
  { key: 'cusAreaId', header: 'Area', kind: 'LOOKUP', always: true, required: true },
  { key: 'cusGstType', header: 'GST type', kind: 'LOOKUP' },
  { key: 'cusPriceLevelId', header: 'Price level', kind: 'LOOKUP', always: true, required: true },
  { key: 'cusPanNo', header: 'PAN', kind: 'UPPER', maxLength: 10 },
  { key: 'cusIsActive', header: 'Active', kind: 'YESNO' },
  { key: 'cusAddr1', header: 'Address 1', kind: 'TEXT', maxLength: 200 },
  { key: 'cusAddr2', header: 'Address 2', kind: 'TEXT', maxLength: 200 },
  { key: 'cusAddr3', header: 'Address 3', kind: 'TEXT', maxLength: 200 },
  { key: 'cusCity', header: 'City', kind: 'TEXT', maxLength: 100 },
  { key: 'cusDistrict', header: 'District', kind: 'TEXT', maxLength: 100 },
  { key: 'cusStateCode', header: 'State', kind: 'LOOKUP', always: true, required: true },
  { key: 'cusPin', header: 'PIN', kind: 'DIGITS', exactLength: 6 },
  { key: 'cusCountry', header: 'Country', kind: 'TEXT', maxLength: 60 },
  { key: 'cusTel', header: 'Telephone', kind: 'DIGITS', maxLength: 20 },
  { key: 'cusPhone1', header: 'Mobile', kind: 'DIGITS', maxLength: 20 },
  { key: 'cusPhone2', header: 'Phone 2', kind: 'DIGITS', maxLength: 20 },
  { key: 'cusWhatsappNo', header: 'WhatsApp', kind: 'DIGITS', maxLength: 20 },
  { key: 'cusEmail', header: 'Email', kind: 'TEXT', maxLength: 120 },
  { key: 'cusAadharNo', header: 'Aadhaar', kind: 'DIGITS', exactLength: 12 },
  { key: 'cusCreditAllowed', header: 'Credit allowed', kind: 'YESNO' },
  { key: 'cusCreditDays', header: 'Credit days', kind: 'INT' },
  { key: 'cusCreditBillLimit', header: 'Credit bill limit', kind: 'INT' },
  { key: 'cusCreditAmtLimit', header: 'Credit amount limit', kind: 'DECIMAL' },
  { key: 'cusDebitGraceDays', header: 'Grace days', kind: 'INT' },
  { key: 'cusAllowDiscount', header: 'Allow discount', kind: 'YESNO' },
  { key: 'cusAllowLoyalty', header: 'Allow loyalty', kind: 'YESNO' },
  { key: 'cusAllowPromotion', header: 'Allow promotion', kind: 'YESNO' },
  { key: 'cusEnableSms', header: 'Enable SMS', kind: 'YESNO' },
  { key: 'cusOverdueSms', header: 'Overdue SMS', kind: 'YESNO' },
  { key: 'cusOverdueBilling', header: 'Overdue billing', kind: 'YESNO' },
  { key: 'cusTcsApplicable', header: 'TCS applicable', kind: 'YESNO' },
  { key: 'cusItcollExempted', header: 'IT coll. exempted', kind: 'YESNO' },
  { key: 'cusFreightCharge', header: 'Freight charge', kind: 'YESNO' },
  { key: 'cusLoadingCharge', header: 'Loading charge', kind: 'YESNO' },
  { key: 'cusUnloadingCharge', header: 'Unloading charge', kind: 'YESNO' },
  { key: 'cusContactPerson', header: 'Contact person', kind: 'TEXT', maxLength: 150 },
  { key: 'cusTransportName', header: 'Transport name', kind: 'TEXT', maxLength: 200 },
  { key: 'cusLandmark', header: 'Landmark', kind: 'TEXT', maxLength: 200 },
  { key: 'cusDistanceKm', header: 'Distance (km)', kind: 'INT' },
  { key: 'cusBirthDate', header: 'Birth date', kind: 'DATE' },
  { key: 'cusMarriageDate', header: 'Marriage date', kind: 'DATE' },
  { key: 'cusNotes', header: 'Notes', kind: 'TEXT', maxLength: 250 },
];

/**
 * User 05-12 (reverses Q16's "Regional tab left out"): the card's Regional tab, as a block after
 * the card's own columns and before Loyalty. Free text in any script, trimmed; the limits are
 * SaveCustomerDto's (= led_region_*). `header` is the card's label on that tab; a label that
 * would read as another column ("City", "Address 1" …) gets "Regional " in front (see
 * `regionalHeader`).
 */
export const CUSTOMER_REGIONAL_COLUMNS: readonly BaseColumn[] = [
  { key: 'cusRegionName', header: 'Regional Name', kind: 'TEXT', maxLength: 200 },
  { key: 'cusRegionAddr1', header: 'Address 1', kind: 'TEXT', maxLength: 200 },
  { key: 'cusRegionAddr2', header: 'Address 2', kind: 'TEXT', maxLength: 200 },
  { key: 'cusRegionAddr3', header: 'Address 3', kind: 'TEXT', maxLength: 200 },
  { key: 'cusRegionCity', header: 'City', kind: 'TEXT', maxLength: 100 },
  { key: 'cusRegionDistrict', header: 'District', kind: 'TEXT', maxLength: 100 },
  { key: 'cusRegionStateName', header: 'State', kind: 'TEXT', maxLength: 100 },
  { key: 'cusRegionCountry', header: 'Country', kind: 'TEXT', maxLength: 60 },
];
const REGIONAL_KEYS: ReadonlySet<string> = new Set(CUSTOMER_REGIONAL_COLUMNS.map((column) => column.key));

/** One of the Regional block's eight keys. */
export function isRegionalKey(key: string): boolean {
  return REGIONAL_KEYS.has(key);
}

/**
 * Addendum L (05-12): the Loyalty block, at the END of the template after the Regional block.
 * Always in the template, the check's columns and the problem file (user 05-12, reversing §3's
 * "only when a program is live"); with no program live, How to fill says so and a row that
 * fills points or a card is NO_LOYALTY_SCHEME.
 */
export const LOYALTY_POINTS_KEY = 'loyaltyPoints';
export const LOYALTY_EXPIRY_KEY = 'loyaltyExpiresOn';
export const LOYALTY_CARD_KEY = 'loyaltyCardNo';
/** `sales.loyalty_member.lmb_card_no` is varchar(30). */
export const LOYALTY_CARD_MAX = 30;
export const CUSTOMER_LOYALTY_COLUMNS: readonly ImportColumnSpec[] = [
  {
    key: LOYALTY_POINTS_KEY,
    header: 'Opening points',
    aliases: ['Loyalty points', 'Opening loyalty points'],
    kind: 'DECIMAL',
    always: false,
    mustType: false,
    required: false,
    hidden: false,
  },
  {
    key: LOYALTY_EXPIRY_KEY,
    header: 'Points expire on',
    aliases: ['Points expiry', 'Points expiry date'],
    kind: 'DATE',
    always: false,
    mustType: false,
    required: false,
    hidden: false,
  },
  {
    key: LOYALTY_CARD_KEY,
    header: 'Loyalty card no',
    aliases: ['Loyalty card', 'Loyalty card number', 'Card no'],
    kind: 'TEXT',
    maxLength: LOYALTY_CARD_MAX,
    always: false,
    mustType: false,
    required: false,
    hidden: false,
  },
];
const LOYALTY_KEYS: ReadonlySet<string> = new Set(CUSTOMER_LOYALTY_COLUMNS.map((spec) => spec.key));

/** One of the Loyalty block's three keys. */
export function isLoyaltyKey(key: string): boolean {
  return LOYALTY_KEYS.has(key);
}

const BASE_BY_KEY = new Map(CUSTOMER_BASE_COLUMNS.map((column) => [column.key, column]));

/** The grid's first columns (N2: the PNG order), then the rest in template order. */
export const CUSTOMER_GRID_LEAD = [
  'cusName',
  'cusPhone1',
  'cusGstNo',
  'cusGstType',
  'cusStateCode',
  'cusAreaId',
  'cusGroupId',
  'cusPriceLevelId',
];

/** One Desktop form_field row of menu 10 with its section's visibility. */
export interface CustomerFormField {
  fieldName: string;
  guiName: string | null;
  secondaryText: string | null;
  sectionVisible: boolean;
  fieldVisible: boolean;
}

/**
 * The client's columns in card order (the form rows' order), each with its header (the client
 * label, else the standard one; an "always" column hidden on the card gets " (optional)"), its
 * aliases, and `hidden` for a column the card hides. A base column with no form row (the name,
 * or a row someone deleted) is visible; the name stays first.
 */
export function customerColumns(formFields: readonly CustomerFormField[]): ImportColumnSpec[] {
  const out: ImportColumnSpec[] = [];
  const seen = new Set<string>();
  const add = (base: BaseColumn, field: CustomerFormField | null): void => {
    if (seen.has(base.key)) {
      return;
    }
    seen.add(base.key);
    const hiddenOnCard = field !== null && (!field.sectionVisible || !field.fieldVisible);
    const label = field?.secondaryText?.trim() || base.header;
    const header = hiddenOnCard && base.always ? `${label} (optional)` : label;
    const aliases = [base.header, field?.guiName ?? '', field?.secondaryText ?? '', base.key].filter(
      (alias) => alias.trim() !== '',
    );
    out.push({
      key: base.key,
      header,
      aliases,
      kind: base.kind,
      maxLength: base.maxLength,
      exactLength: base.exactLength,
      always: base.always === true,
      mustType: base.key === 'cusName',
      required: base.required === true,
      hidden: hiddenOnCard && base.always !== true,
    });
  };
  add(BASE_BY_KEY.get('cusName')!, null);
  for (const field of formFields) {
    const base = BASE_BY_KEY.get(field.fieldName);
    if (base) {
      add(base, field);
    }
  }
  for (const base of CUSTOMER_BASE_COLUMNS) {
    add(base, null);
  }
  // The Regional block (its own form rows: the client label, the visibility), then Loyalty last.
  const loyalty = CUSTOMER_LOYALTY_COLUMNS.map((spec) => ({ ...spec, aliases: [...spec.aliases] }));
  const taken = takenHeaderKeys([...out, ...loyalty]);
  const fieldOf = new Map(formFields.map((field) => [field.fieldName, field]));
  for (const base of CUSTOMER_REGIONAL_COLUMNS) {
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
  out.push(...loyalty);
  return out;
}

/** Every header / alias / key of `specs`, in both the forms `matchHeaders` compares. */
function takenHeaderKeys(specs: readonly ImportColumnSpec[]): Set<string> {
  const taken = new Set<string>();
  for (const spec of specs) {
    for (const name of [spec.header, spec.key, ...spec.aliases]) {
      taken.add(`F:${headerFullKey(name)}`);
      taken.add(`S:${headerKey(name)}`);
    }
  }
  return taken;
}

/**
 * A Regional label as its header: as it is, unless it would read as a column already there (in
 * full or without its brackets, review N6) — then "Regional " in front ("City" → "Regional City").
 */
export function regionalHeader(label: string, taken: ReadonlySet<string>): string {
  const clashes = taken.has(`F:${headerFullKey(label)}`) || taken.has(`S:${headerKey(label)}`);
  return clashes && !/^regional\b/i.test(label) ? `Regional ${label}` : label;
}

/** The check answer's `columns[]`: the visible columns in grid order. */
export function gridColumns(
  specs: readonly ImportColumnSpec[],
  inFile: ReadonlySet<string>,
): CustomerImportColumn[] {
  const visible = specs.filter((spec) => !spec.hidden);
  const lead = CUSTOMER_GRID_LEAD.map((key) => visible.find((spec) => spec.key === key)).filter(
    (spec): spec is ImportColumnSpec => spec !== undefined,
  );
  const rest = visible.filter((spec) => !CUSTOMER_GRID_LEAD.includes(spec.key));
  return [...lead, ...rest].map((spec) => ({
    key: spec.key,
    header: spec.header,
    required: spec.required,
    inFile: inFile.has(spec.key),
    frozen: spec.key === 'cusName',
    kind: spec.kind,
  }));
}
