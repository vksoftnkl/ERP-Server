import { setErrorWording } from 'src/common/error-wording/error-wording';
import { matchHeaders } from 'src/common/master-import/import-columns';
import type { ImportSheetRow, RawCell } from 'src/common/master-import/import-types';
import { gstinCheckCharOk } from 'src/common/party/party-gstin';
import type { NameHolder } from 'src/common/party/party-name-offer';
import { customerColumns, type CustomerFormField } from './customer-import.columns';
import { resolveDefaults } from './customer-import.defaults';
import type { CustomerImportHolders, CustomerImportMasters } from './customer-import.lookups';
import {
  addedOnText,
  buildDto,
  candidateNamesOf,
  checkCustomerRow,
  loyaltyInFile,
  newRowMemory,
  noLoyalty,
  type RowCheckContext,
  type RowCheckMemory,
  type RowLoyaltyContext,
} from './customer-import.rows';
import type { LoyaltyScheme } from '../posting/types/loyalty.types';
import type { NameTakenChoice } from './types/customer-import-api.types';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BRANCH = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const MUSIRI = '019f1710-505d-78f8-9f58-12d242859217';
const THOTTIYAM = '019f1710-0000-7000-8000-000000000002';
const VIP = '019f213b-aa13-745a-aee9-93c7445b407b';

const MASTERS: CustomerImportMasters = {
  areas: [
    { id: MUSIRI, name: 'MUSIRI' },
    { id: THOTTIYAM, name: 'Thottiyam' },
    { id: '019f1710-0000-7000-8000-00000000000a', name: 'Twin' },
    { id: '019f1710-0000-7000-8000-00000000000b', name: 'twin' },
  ],
  groups: [{ id: VIP, name: 'VIP Parties' }],
  priceLevels: [
    { id: 1, name: 'WS Price', short: 'WS' },
    { id: 2, name: 'Retail Price', short: 'RET' },
  ],
  states: [
    { code: '29', name: 'Karnataka', active: true },
    { code: '33', name: 'Tamil Nadu', active: true },
    { code: '96', name: 'Other Country', active: true },
  ],
};

const TEMPLATE = {
  cusAreaId: MUSIRI,
  cusGroupId: VIP,
  cusPriceLevelId: '1',
  cusStateCode: '33',
  cusCountry: 'India',
  cusCreditAllowed: true,
  cusCreditDays: 30,
  cusCreditAmtLimit: 232,
  cusGstType: 'REGULAR',
  cusBranchId: BRANCH,
  cusBranchName: 'Coimbatore',
  cusCollectionDays: [0],
  cusRegionCountry: 'India',
};

const HEADERS = ['Customer name', 'Mobile', 'GSTIN', 'GST type', 'State', 'Area', 'Customer type', 'Price level',
  'Address 1', 'City', 'District', 'PIN', 'Email', 'Credit days', 'Active', 'Birth date', 'PAN'];

const FIELD = (fieldName: string, visible = true): CustomerFormField => ({
  fieldName,
  guiName: null,
  secondaryText: null,
  sectionVisible: true,
  fieldVisible: visible,
});

function holder(over: Partial<NameHolder> & { name: string }): NameHolder {
  return {
    id: `id-${over.name}`,
    kind: 'CUSTOMER',
    companyId: COMPANY,
    areaId: null,
    areaName: null,
    phone: null,
    createdOn: new Date('2026-11-20T10:00:00+05:30'),
    ...over,
  };
}

function context(input: {
  nameTaken?: NameTakenChoice;
  names?: NameHolder[];
  gstins?: CustomerImportHolders['gstins'];
  mobiles?: CustomerImportHolders['mobiles'];
  template?: Record<string, unknown> | null;
  formFields?: CustomerFormField[];
  headers?: string[];
  loyalty?: RowLoyaltyContext;
} = {}): RowCheckContext {
  const specs = customerColumns(input.formFields ?? []);
  const match = matchHeaders(input.headers ?? HEADERS, specs);
  return {
    specs,
    byIndex: match.byIndex,
    masters: MASTERS,
    defaults: resolveDefaults({
      json: input.template === undefined ? TEMPLATE : input.template,
      source: 'COMPANY',
      masters: MASTERS,
      companyId: COMPANY,
      branchLive: true,
    }),
    holders: { names: input.names ?? [], gstins: input.gstins ?? new Map(), mobiles: input.mobiles ?? new Map() },
    nameTaken: input.nameTaken ?? 'SKIP',
    loyalty: input.loyalty ?? noLoyalty('2026-12-05'),
  };
}

/** A sheet row from header → value. */
function row(rowNo: number, values: Record<string, RawCell>, headers = HEADERS): ImportSheetRow {
  const cells = new Map<number, RawCell>();
  for (const [header, value] of Object.entries(values)) {
    const index = headers.indexOf(header);
    if (index < 0) {
      throw new Error(`no header ${header}`);
    }
    if (value !== null && value !== '') {
      cells.set(index, value);
    }
  }
  return { rowNo, cells };
}

const codes = (outcome: { problems: { code: string }[] }) => outcome.problems.map((p) => p.code);
const ADDRESS = { 'Address 1': '12 Main Rd', City: 'Coimbatore', District: 'Coimbatore', PIN: 641001 };

describe('customer import row check (plan rev 3 §5.3)', () => {
  let memory: RowCheckMemory;
  beforeEach(() => {
    memory = newRowMemory();
    setErrorWording([], null);
  });

  it('a plain row: blanks take the template / card, GST type by rule, a READY ticked row with its DTO', () => {
    const out = checkCustomerRow(row(2, { 'Customer name': '  Sri   Murugan Stores ', Mobile: '+91 98430 11223' }), context(), memory);
    expect(out.status).toBe('READY');
    expect(out.ticked).toBe(true);
    expect(out.problems).toEqual([]);
    expect(out.values).toMatchObject({
      cusName: 'Sri Murugan Stores',
      cusPhone1: '919843011223',
      cusAreaId: 'MUSIRI',
      cusGroupId: 'VIP Parties',
      cusPriceLevelId: 'WS Price',
      cusStateCode: '33 · Tamil Nadu',
      cusGstType: 'Unregistered',
      cusCreditDays: '30',
      cusIsActive: 'Yes',
    });
    expect(out.filled).toMatchObject({
      cusAreaId: 'DEFAULT',
      cusStateCode: 'DEFAULT',
      cusGstType: 'RULE',
      cusIsActive: 'CARD',
      cusCreditDays: 'DEFAULT',
    });
    expect(out.dto).toMatchObject({
      cusName: 'Sri Murugan Stores',
      cusPhone1: '919843011223',
      cusAreaId: MUSIRI,
      cusGroupId: VIP,
      cusPriceLevelId: 1,
      cusStateCode: '33',
      cusStateName: 'Tamil Nadu',
      cusGstType: 'UNREGISTERED',
      cusCompanyId: COMPANY,
      cusBranchId: BRANCH,
      cusCreditAmtLimit: 232,
      cusCollectionDays: [0],
      cusRegionCountry: 'India',
      cusIsActive: true,
    });
    expect(out.dto).not.toHaveProperty('cusId');
    expect(out.dto).not.toHaveProperty('cusLinkLedId');
    expect(out.dto).not.toHaveProperty('cusGstinConfirmed');
  });

  it('a GSTIN fills a blank State and makes the type Regular; the four address parts are then needed', () => {
    const out = checkCustomerRow(row(2, { 'Customer name': 'A', GSTIN: '29aaaca1234b1ze' }), context(), memory);
    expect(out.values.cusStateCode).toBe('29 · Karnataka');
    expect(out.filled).toMatchObject({ cusStateCode: 'GSTIN', cusGstType: 'RULE' });
    expect(out.values.cusGstType).toBe('Regular');
    expect(codes(out)).toEqual(Array(4).fill('CUSTOMER_IMPORT_GST_ADDRESS'));
    expect(out.problems.map((p) => p.column)).toEqual(['Address 1', 'City', 'District', 'PIN']);
    expect(out.status).toBe('ERROR');
    expect(out.ticked).toBe(false);
    expect(out.dto).toBeNull();

    const full = checkCustomerRow(row(3, { 'Customer name': 'B', GSTIN: '29AAACA1234B2ZD', ...ADDRESS }), context(), memory);
    expect(full.status).toBe('READY');
    expect(full.dto).toMatchObject({ cusGstNo: '29AAACA1234B2ZD', cusGstType: 'REGULAR', cusStateCode: '29', cusPin: '641001' });
  });

  it('a typed State that differs from the GSTIN is STATE_GSTIN_DIFFER', () => {
    setErrorWording(
      [{ code: 'CUSTOMER_IMPORT_STATE_GSTIN_DIFFER', variant: '', lang: 'en', title: 'GSTIN and State differ',
        line: 'The GSTIN is for state {gstinState} ({gstinStateName}), but State is {state}.', todo: 'Fix one of them.' }],
      't',
    );
    const out = checkCustomerRow(row(2, { 'Customer name': 'A', GSTIN: '29AAACA1234B1ZE', State: 'Tamil Nadu', ...ADDRESS }), context(), memory);
    expect(codes(out)).toEqual(['CUSTOMER_IMPORT_STATE_GSTIN_DIFFER']);
    expect(out.problems[0].line).toBe('The GSTIN is for state 29 (Karnataka), but State is Tamil Nadu.');
    expect(out.marks).toMatchObject({ cusStateCode: 'ERROR', cusGstNo: 'ERROR' });
  });

  it('review N8: the address a GST type needs is reported alongside a State error', () => {
    const out = checkCustomerRow(row(2, { 'Customer name': 'A', GSTIN: '29AAACA1234B1ZE', State: 'Tamil Nadu' }), context(), memory);
    expect(codes(out)).toEqual(['CUSTOMER_IMPORT_STATE_GSTIN_DIFFER', ...Array(4).fill('CUSTOMER_IMPORT_GST_ADDRESS')]);
    const unknownState = checkCustomerRow(row(3, { 'Customer name': 'B', 'GST type': 'Regular', GSTIN: '33AAACA1234B1ZP', State: 'Atlantis' }), context(), memory);
    expect(codes(unknownState)).toEqual(['CUSTOMER_IMPORT_STATE_NOT_FOUND', ...Array(4).fill('CUSTOMER_IMPORT_GST_ADDRESS')]);
  });

  it('review S1: addedOnText is dd/MM/yyyy on the India clock, whatever the locale order', () => {
    expect(addedOnText(new Date('2026-11-20T20:00:00Z'))).toBe('21/11/2026'); // 01:30 IST next day
    expect(addedOnText(new Date('2026-01-05T10:00:00Z'))).toBe('05/01/2026');
    expect(addedOnText(null)).toBe('');
  });

  it('the GST refusals come in the card\'s codes; Overseas takes state 96', () => {
    const withGstin = checkCustomerRow(row(2, { 'Customer name': 'A', GSTIN: '33AAACA1234B1ZP', 'GST type': 'Unregistered' }), context(), memory);
    expect(codes(withGstin)).toEqual(['CUSTOMER_GSTIN_NOT_ALLOWED']);
    const regular = checkCustomerRow(row(3, { 'Customer name': 'B', 'GST type': 'regular', ...ADDRESS }), context(), memory);
    expect(codes(regular)).toEqual(['CUSTOMER_GSTIN_REQUIRED']);
    const overseas = checkCustomerRow(row(4, { 'Customer name': 'C', 'GST type': 'Overseas' }), context(), memory);
    expect(overseas.status).toBe('READY');
    expect(overseas.filled.cusStateCode).toBe('RULE');
    expect(overseas.dto).toMatchObject({ cusStateCode: '96', cusGstType: 'OVERSEAS' });
    const overseasState = checkCustomerRow(row(5, { 'Customer name': 'D', 'GST type': 'Overseas', State: '33' }), context(), memory);
    expect(codes(overseasState)).toEqual(['CUSTOMER_OVERSEAS_STATE']);
    const bad = checkCustomerRow(row(6, { 'Customer name': 'E', 'GST type': 'Exempt' }), context(), memory);
    expect(codes(bad)).toEqual(['CUSTOMER_IMPORT_GST_TYPE_INVALID']);
  });

  // 2026-12-07 test sheet (CIM-J06 / K01 / K02): an import kept 33ZTCIM0009A1Z5, whose last
  // character is wrong, and the card then refused that customer on every save.
  it('a GSTIN whose check character is wrong is GSTIN_INVALID, as on the card', () => {
    const typo = checkCustomerRow(row(2, { 'Customer name': 'A', GSTIN: '33ZTCIM0009A1Z5', ...ADDRESS }), context(), memory);
    expect(typo.status).toBe('ERROR');
    expect(typo.problems).toEqual([
      expect.objectContaining({ code: 'CUSTOMER_IMPORT_GSTIN_INVALID', field: 'cusGstNo', params: { column: 'GSTIN', value: '33ZTCIM0009A1Z5' } }),
    ]);
    const right = checkCustomerRow(row(3, { 'Customer name': 'B', GSTIN: '33ztcim0009a1zd', ...ADDRESS }), context(), memory);
    expect(right.status).toBe('READY');
    expect(right.dto).toMatchObject({ cusGstNo: '33ZTCIM0009A1ZD' });
    expect(gstinCheckCharOk('27AAPFU0939F1ZV')).toBe(true);    // a well-known published GSTIN
    expect(gstinCheckCharOk('27AAPFU0939F1ZW')).toBe(false);
    expect(gstinCheckCharOk('0717USA12345NFX')).toBe(true);    // not the NORMAL shape: no check character test
  });

  it('lookups: not found, more than one match, by short name or code', () => {
    const out = checkCustomerRow(
      row(2, { 'Customer name': 'A', Area: 'Gandhipuram', 'Customer type': 'Nobody', 'Price level': 'XX', State: 'Atlantis' }),
      context(),
      memory,
    );
    expect(codes(out)).toEqual([
      'CUSTOMER_IMPORT_AREA_NOT_FOUND',
      'CUSTOMER_IMPORT_TYPE_NOT_FOUND',
      'CUSTOMER_IMPORT_PRICE_LEVEL_NOT_FOUND',
      'CUSTOMER_IMPORT_STATE_NOT_FOUND',
    ]);
    expect(out.problems[0].params).toEqual({ column: 'Area', value: 'Gandhipuram' });
    const twin = checkCustomerRow(row(3, { 'Customer name': 'B', Area: 'TWIN' }), context(), memory);
    expect(codes(twin)).toEqual(['CUSTOMER_IMPORT_NAME_AMBIGUOUS']);
    const coded = checkCustomerRow(row(4, { 'Customer name': 'C', Area: 'thottiyam', 'Price level': 'ret', State: 33 }), context(), memory);
    expect(coded.status).toBe('READY');
    expect(coded.dto).toMatchObject({ cusAreaId: THOTTIYAM, cusPriceLevelId: 2, cusStateCode: '33' });
  });

  it('a blank required value with no template is NO_DEFAULT (State too: no 33 stop-gap)', () => {
    const out = checkCustomerRow(row(2, { 'Customer name': 'A' }), context({ template: null }), memory);
    expect(codes(out)).toEqual([
      'CUSTOMER_IMPORT_NO_DEFAULT',
      'CUSTOMER_IMPORT_NO_DEFAULT',
      'CUSTOMER_IMPORT_NO_DEFAULT',
      'CUSTOMER_IMPORT_NO_DEFAULT',
    ]);
    expect(out.problems.map((p) => p.field)).toEqual(['cusGroupId', 'cusAreaId', 'cusPriceLevelId', 'cusStateCode']);
  });

  it('cell format errors', () => {
    const out = checkCustomerRow(
      row(2, {
        'Customer name': 'x'.repeat(201),
        Mobile: '98430-abc',
        PIN: '6410',
        Email: 'not-an-email',
        'Credit days': '-3',
        Active: 'maybe',
        'Birth date': '31/02/1990',
        GSTIN: 'ABC',
        PAN: '12345',
      }),
      context(),
      memory,
    );
    expect(codes(out).sort()).toEqual(
      [
        'CUSTOMER_IMPORT_TOO_LONG',
        'CUSTOMER_IMPORT_PHONE_INVALID',
        'CUSTOMER_IMPORT_PIN_INVALID',
        'CUSTOMER_IMPORT_EMAIL_INVALID',
        'CUSTOMER_IMPORT_NUMBER_INVALID',
        'CUSTOMER_IMPORT_YES_NO',
        'CUSTOMER_IMPORT_DATE_INVALID',
        'CUSTOMER_IMPORT_GSTIN_INVALID',
        'CUSTOMER_IMPORT_PAN_INVALID',
      ].sort(),
    );
    expect(out.problems.find((p) => p.code === 'CUSTOMER_IMPORT_TOO_LONG')?.params).toEqual({ column: 'Customer name', max: '200' });
  });

  it('a blank name is NAME_BLANK', () => {
    const out = checkCustomerRow(row(2, { Mobile: '9843011223' }), context(), memory);
    expect(codes(out)).toEqual(['CUSTOMER_IMPORT_NAME_BLANK']);
  });

  describe('the name under Skip', () => {
    it('a customer\'s name is ALREADY_CUSTOMER with its date; only that problem is listed', () => {
      const ctx = context({ names: [holder({ name: 'Lakshmi Traders' })] });
      const out = checkCustomerRow(row(2, { 'Customer name': 'lakshmi  traders', Area: 'Gandhipuram' }), ctx, memory);
      expect(out.status).toBe('DUPLICATE');
      expect(out.ticked).toBe(false);
      expect(out.problems).toEqual([
        expect.objectContaining({ severity: 'DUPLICATE', code: 'CUSTOMER_IMPORT_ALREADY_CUSTOMER', params: { column: 'Customer name', addedOn: '20/11/2026' } }),
      ]);
      expect(out.dto).toBeNull();
      // Review (a): no red cells on a Duplicate row (the screen greys it), not even for the
      // area it does not list.
      expect(out.marks).toEqual({});
    });

    it.each([
      ['SUPPLIER', 'supplier'],
      ['PARTY', 'account'],
      ['LEDGER', 'account'],
    ] as const)('a %s\'s name is NAME_TAKEN (%s)', (kind, word) => {
      const ctx = context({ names: [holder({ name: 'Annapoorna Foods', kind })] });
      const out = checkCustomerRow(row(2, { 'Customer name': 'Annapoorna Foods' }), ctx, memory);
      expect(out.problems).toEqual([
        expect.objectContaining({ code: 'CUSTOMER_IMPORT_NAME_TAKEN', params: { column: 'Customer name', holderWord: word, holder: 'Annapoorna Foods' } }),
      ]);
    });

    it('the same name twice in the file: the later row is SAME_NAME_IN_FILE', () => {
      const ctx = context();
      expect(checkCustomerRow(row(2, { 'Customer name': 'Kumar Stores' }), ctx, memory).status).toBe('READY');
      const out = checkCustomerRow(row(7, { 'Customer name': 'KUMAR STORES' }), ctx, memory);
      expect(out.problems).toEqual([expect.objectContaining({ code: 'CUSTOMER_IMPORT_SAME_NAME_IN_FILE', params: { column: 'Customer name', row: '2' } })]);
    });
  });

  describe('the name under Add the area / Add the mobile (rev 3)', () => {
    it('renames to "Name (Area)": READY, ticked, a RENAMED note, nameInFile', () => {
      const ctx = context({ nameTaken: 'AREA', names: [holder({ name: 'Lakshmi Traders', areaId: THOTTIYAM, phone: '9000000001' })] });
      const out = checkCustomerRow(row(3, { 'Customer name': 'Lakshmi Traders', Mobile: '9843011223' }), ctx, memory);
      expect(out.status).toBe('READY');
      expect(out.ticked).toBe(true);
      expect(out.values.cusName).toBe('Lakshmi Traders (MUSIRI)');
      expect(out.filled.cusName).toBe('RENAMED');
      expect(out.nameInFile).toBe('Lakshmi Traders');
      expect(out.problems).toEqual([
        expect.objectContaining({ severity: 'NOTE', code: 'CUSTOMER_IMPORT_RENAMED', params: { column: 'Customer name', nameInFile: 'Lakshmi Traders', newName: 'Lakshmi Traders (MUSIRI)' } }),
      ]);
      expect(out.dto?.cusName).toBe('Lakshmi Traders (MUSIRI)');
    });

    it('same area / same mobile as the customer holding the name: WARNING, starts unticked', () => {
      const ctx = context({
        nameTaken: 'AREA',
        names: [holder({ name: 'Lakshmi Traders', areaId: MUSIRI, phone: '+91 98430 11223' })],
        mobiles: new Map([['9843011223', [{ mobile: '9843011223', id: 'id-Lakshmi Traders', name: 'Lakshmi Traders' }]]]),
      });
      const out = checkCustomerRow(row(3, { 'Customer name': 'Lakshmi Traders', Mobile: '9843011223' }), ctx, memory);
      expect(out.status).toBe('WARNING');
      expect(out.ticked).toBe(false);
      expect(out.looksSame).toBe(true);
      expect(codes(out)).toEqual(['CUSTOMER_IMPORT_RENAMED', 'CUSTOMER_IMPORT_LOOKS_SAME_MOBILE', 'CUSTOMER_IMPORT_LOOKS_SAME_AREA']);
      // Review N5: the same row with an error of its own does not count as looks-same.
      const bad = checkCustomerRow(row(4, { 'Customer name': 'Lakshmi Traders', Mobile: '9843011223', Email: 'nope' }), context({
        nameTaken: 'AREA',
        names: [holder({ name: 'Lakshmi Traders', areaId: MUSIRI, phone: '+91 98430 11223' })],
      }), newRowMemory());
      expect(bad.status).toBe('ERROR');
      expect(bad.looksSame).toBe(false);
      expect(out.problems[1].params).toEqual({ column: 'Mobile', holder: 'Lakshmi Traders', mobile: '9843011223', newName: 'Lakshmi Traders (MUSIRI)' });
      expect(out.problems[2].params).toEqual({ column: 'Area', holder: 'Lakshmi Traders', area: 'MUSIRI', newName: 'Lakshmi Traders (MUSIRI)' });
      // One warning per fact: no MOBILE_IN_USE for that same customer.
      expect(codes(out)).not.toContain('CUSTOMER_IMPORT_MOBILE_IN_USE');
      expect(out.dto?.cusName).toBe('Lakshmi Traders (MUSIRI)');
    });

    it('with Add the mobile the same area is not compared (Q-K); a supplier holder is never "the same"', () => {
      const ctx = context({ nameTaken: 'MOBILE', names: [holder({ name: 'Lakshmi Traders', areaId: MUSIRI })] });
      const out = checkCustomerRow(row(3, { 'Customer name': 'Lakshmi Traders', Mobile: '9843011223' }), ctx, memory);
      expect(out.status).toBe('READY');
      expect(out.values.cusName).toBe('Lakshmi Traders (9843011223)');
      const supplier = context({ nameTaken: 'AREA', names: [holder({ name: 'Ravi', kind: 'SUPPLIER', areaId: MUSIRI })] });
      const s = checkCustomerRow(row(4, { 'Customer name': 'Ravi' }), supplier, newRowMemory());
      expect(s.status).toBe('READY');
      expect(s.values.cusName).toBe('Ravi (MUSIRI)');
    });

    it('the new name held by a customer is ALREADY_CUSTOMER (a re-import stays safe); by another, NEW_NAME_TAKEN', () => {
      const ctx = context({
        nameTaken: 'AREA',
        names: [holder({ name: 'Lakshmi Traders' }), holder({ name: 'Lakshmi Traders (MUSIRI)', createdOn: new Date('2026-12-01T09:00:00+05:30') })],
      });
      expect(checkCustomerRow(row(2, { 'Customer name': 'Lakshmi Traders' }), ctx, memory).problems).toEqual([
        expect.objectContaining({ code: 'CUSTOMER_IMPORT_ALREADY_CUSTOMER', params: { column: 'Customer name', addedOn: '01/12/2026' } }),
      ]);
      const ledger = context({ nameTaken: 'AREA', names: [holder({ name: 'Ravi' }), holder({ name: 'Ravi (MUSIRI)', kind: 'LEDGER' })] });
      expect(checkCustomerRow(row(3, { 'Customer name': 'Ravi' }), ledger, memory).problems).toEqual([
        expect.objectContaining({ code: 'CUSTOMER_IMPORT_NEW_NAME_TAKEN', params: { column: 'Customer name', newName: 'Ravi (MUSIRI)', holderWord: 'account', holder: 'Ravi (MUSIRI)' } }),
      ]);
    });

    it('no 10-digit mobile is NO_MOBILE_TO_ADD; over 200 letters is NEW_NAME_TOO_LONG', () => {
      const ctx = context({ nameTaken: 'MOBILE', names: [holder({ name: 'Ravi' })] });
      expect(codes(checkCustomerRow(row(2, { 'Customer name': 'Ravi', Mobile: '12345' }), ctx, memory))).toEqual(['CUSTOMER_IMPORT_NO_MOBILE_TO_ADD']);
      const long = 'L'.repeat(195);
      const area = context({ nameTaken: 'AREA', names: [holder({ name: long })] });
      const out = checkCustomerRow(row(3, { 'Customer name': long }), area, memory);
      expect(codes(out)).toEqual(['CUSTOMER_IMPORT_NEW_NAME_TOO_LONG']);
      expect(out.status).toBe('ERROR');
    });

    it('a name that already ends with the area bracket is "the new name is taken"', () => {
      const ctx = context({ nameTaken: 'AREA', names: [holder({ name: 'Ravi (MUSIRI)', kind: 'SUPPLIER' })] });
      expect(codes(checkCustomerRow(row(2, { 'Customer name': 'Ravi (MUSIRI)' }), ctx, memory))).toEqual(['CUSTOMER_IMPORT_NEW_NAME_TAKEN']);
    });

    it('an earlier row of the file: renamed, and "looks the same" against that row', () => {
      const ctx = context({ nameTaken: 'AREA' });
      expect(checkCustomerRow(row(2, { 'Customer name': 'Kumar', Mobile: '9843011223' }), ctx, memory).status).toBe('READY');
      const out = checkCustomerRow(row(5, { 'Customer name': 'Kumar', Mobile: '9843011223' }), ctx, memory);
      expect(out.values.cusName).toBe('Kumar (MUSIRI)');
      expect(codes(out)).toEqual(['CUSTOMER_IMPORT_RENAMED', 'CUSTOMER_IMPORT_LOOKS_SAME_MOBILE', 'CUSTOMER_IMPORT_LOOKS_SAME_AREA']);
      expect(out.ticked).toBe(false);
      // A third row: its new name is the second row's final name.
      const third = checkCustomerRow(row(9, { 'Customer name': 'Kumar' }), ctx, memory);
      expect(third.problems).toEqual([expect.objectContaining({ code: 'CUSTOMER_IMPORT_SAME_NAME_IN_FILE', params: { column: 'Customer name', row: '5' } })]);
    });
  });

  it('warnings: GSTIN on another party / twice; mobile on another customer / twice', () => {
    const ctx = context({
      gstins: new Map([['33AAACA1234B1ZP', [
        { gstin: '33AAACA1234B1ZP', id: 's1', name: 'Annapoorna Foods', kind: 'SUPPLIER' },
        { gstin: '33AAACA1234B1ZP', id: 'c1', name: 'Anna', kind: 'CUSTOMER' },
        { gstin: '33AAACA1234B1ZP', id: 'l1', name: 'L1', kind: 'LEDGER' },
        { gstin: '33AAACA1234B1ZP', id: 'l2', name: 'L2', kind: 'LEDGER' },
      ]]]),
      mobiles: new Map([['9843011223', [{ mobile: '9843011223', id: 'c9', name: 'Old Customer' }]]]),
    });
    const first = checkCustomerRow(row(2, { 'Customer name': 'A', GSTIN: '33AAACA1234B1ZP', Mobile: '09843011223', ...ADDRESS }), ctx, memory);
    expect(first.status).toBe('WARNING');
    expect(first.ticked).toBe(true);
    expect(first.problems).toEqual([
      expect.objectContaining({ code: 'CUSTOMER_IMPORT_GSTIN_IN_USE', params: { column: 'GSTIN', holders: 'supplier "Annapoorna Foods", customer "Anna", ledger "L1" and 1 more' } }),
      expect.objectContaining({ code: 'CUSTOMER_IMPORT_MOBILE_IN_USE', params: { column: 'Mobile', value: '9843011223', customer: 'Old Customer' } }),
    ]);
    expect(first.dto?.cusGstinConfirmed).toBe(true);
    const second = checkCustomerRow(row(4, { 'Customer name': 'B', GSTIN: '33AAACA1234B1ZP', Mobile: '9843011223', ...ADDRESS }), ctx, memory);
    expect(codes(second)).toEqual([
      'CUSTOMER_IMPORT_GSTIN_IN_USE',
      'CUSTOMER_IMPORT_GSTIN_TWICE_IN_FILE',
      'CUSTOMER_IMPORT_MOBILE_IN_USE',
      'CUSTOMER_IMPORT_MOBILE_TWICE_IN_FILE',
    ]);
    expect(second.problems[1].params).toEqual({ column: 'GSTIN', row: '2' });
  });

  it('a column hidden on the card is not read; it takes the template', () => {
    const ctx = context({ formFields: [FIELD('cusCreditDays', false)] });
    const out = checkCustomerRow(row(2, { 'Customer name': 'A', 'Credit days': 'abc' }), ctx, memory);
    expect(out.status).toBe('READY');
    expect(out.values).not.toHaveProperty('cusCreditDays');
    expect(out.dto?.cusCreditDays).toBe(30);
  });

  it('candidate names: typed + area form + mobile form; GSTINs and mobiles', () => {
    const ctx = context();
    const rows = [
      row(2, { 'Customer name': 'Ravi', Area: 'thottiyam', Mobile: '9843011223', GSTIN: '33aaaca1234b1zp' }),
      row(3, { 'Customer name': 'Kumar' }),
    ];
    expect(candidateNamesOf(rows, ctx.byIndex, MASTERS, ctx.defaults)).toEqual({
      names: ['Ravi', 'Ravi (Thottiyam)', 'Ravi (9843011223)', 'Kumar', 'Kumar (MUSIRI)'],
      gstins: ['33AAACA1234B1ZP'],
      mobiles: ['9843011223'],
    });
  });

  it('buildDto: only save keys, the company / branch of decision 25, the GSTIN confirm', () => {
    const defaults = context().defaults;
    expect(buildDto({ cusName: 'A', cusId: 'x', cusLinkLedId: 'y', cusCreditAmtLimit: '1500.50', junk: 1 }, defaults, true)).toEqual({
      cusName: 'A',
      cusCreditAmtLimit: 1500.5,
      cusCompanyId: COMPANY,
      cusBranchId: BRANCH,
      cusGstinConfirmed: true,
    });
  });

  describe('the Regional block (user 05-12)', () => {
    // The card's Regional tab rows as the live DB has them: its own labels, "City" etc.
    const REGIONAL_FIELDS: CustomerFormField[] = [
      ['cusRegionName', 'Regional Name'], ['cusRegionAddr1', 'Address 1'], ['cusRegionAddr2', 'Address 2'],
      ['cusRegionAddr3', 'Address 3'], ['cusRegionCity', 'City'], ['cusRegionDistrict', 'District'],
      ['cusRegionStateName', 'State'], ['cusRegionCountry', 'Country'],
    ].map(([fieldName, guiName]) => ({ ...FIELD(fieldName), guiName }));
    const R_HEADERS = ['Customer name', 'Address 1', 'City', 'Regional Name', 'Regional Address 1', 'Regional City', 'Regional Country'];

    it('comes after the card\'s columns and before Loyalty; a label that reads as another column gets "Regional "', () => {
      const specs = customerColumns([FIELD('cusAddr1'), FIELD('cusCity'), ...REGIONAL_FIELDS]);
      const keys = specs.map((spec) => spec.key);
      expect(keys.slice(-11)).toEqual([
        'cusRegionName', 'cusRegionAddr1', 'cusRegionAddr2', 'cusRegionAddr3', 'cusRegionCity',
        'cusRegionDistrict', 'cusRegionStateName', 'cusRegionCountry',
        'loyaltyPoints', 'loyaltyExpiresOn', 'loyaltyCardNo',
      ]);
      expect(specs.slice(-11, -3).map((spec) => [spec.header, spec.maxLength])).toEqual([
        ['Regional Name', 200], ['Regional Address 1', 200], ['Regional Address 2', 200], ['Regional Address 3', 200],
        ['Regional City', 100], ['Regional District', 100], ['Regional State', 100], ['Regional Country', 60],
      ]);
      // The plain "City" / "Address 1" never read as the regional column (review N6 matching).
      const match = matchHeaders(R_HEADERS, specs);
      expect(match.twice).toBeNull();
      expect([...match.byIndex.values()].map((spec) => spec.key)).toEqual([
        'cusName', 'cusAddr1', 'cusCity', 'cusRegionName', 'cusRegionAddr1', 'cusRegionCity', 'cusRegionCountry',
      ]);
    });

    it('a client label that is free stays as it is; a hidden Regional tab has no column', () => {
      const own = customerColumns([{ ...FIELD('cusRegionCity'), guiName: 'City', secondaryText: 'ஊர்' }]);
      const city = own.find((spec) => spec.key === 'cusRegionCity')!;
      expect(city.header).toBe('ஊர்');
      expect(city.aliases).toEqual(expect.arrayContaining(['Regional City', 'cusRegionCity']));
      expect(city.aliases).not.toContain('City');
      const hidden = customerColumns([{ ...FIELD('cusRegionName'), sectionVisible: false }]);
      expect(hidden.find((spec) => spec.key === 'cusRegionName')?.hidden).toBe(true);
    });

    it('Tamil text is read as typed (trimmed) into the DTO; too long is TOO_LONG; a blank takes the template', () => {
      const ctx = context({ formFields: REGIONAL_FIELDS, headers: R_HEADERS });
      const out = checkCustomerRow(
        row(2, { 'Customer name': 'Murugan Stores', 'Regional Name': '  முருகன் ஸ்டோர்ஸ் ', 'Regional City': 'கோயம்புத்தூர்' }, R_HEADERS),
        ctx,
        memory,
      );
      expect(out.status).toBe('READY');
      expect(out.values).toMatchObject({ cusRegionName: 'முருகன் ஸ்டோர்ஸ்', cusRegionCity: 'கோயம்புத்தூர்', cusRegionCountry: 'India' });
      expect(out.filled.cusRegionCountry).toBe('DEFAULT');
      expect(out.dto).toMatchObject({
        cusRegionName: 'முருகன் ஸ்டோர்ஸ்',
        cusRegionCity: 'கோயம்புத்தூர்',
        cusRegionCountry: 'India',
      });
      expect(out.dto).not.toHaveProperty('cusRegionAddr1');

      const long = checkCustomerRow(
        row(3, { 'Customer name': 'B', 'Regional Country': 'இ'.repeat(61) }, R_HEADERS),
        ctx,
        newRowMemory(),
      );
      expect(long.problems.map((p) => [p.code, p.column, p.params?.max])).toEqual([
        ['CUSTOMER_IMPORT_TOO_LONG', 'Regional Country', '60'],
      ]);
      expect(long.marks.cusRegionCountry).toBe('ERROR');
      expect(long.dto).toBeNull();
    });
  });

  describe('Addendum L: the Loyalty step', () => {
    const L_HEADERS = ['Customer name', 'Customer type', 'Allow loyalty', 'Opening points', 'Points expire on', 'Loyalty card no'];
    const MONTHLY = { lscId: 'scheme-m', name: 'Monthly', expiryBasis: 'MONTH_END', pointsValidDays: null, endDate: null } as unknown as LoyaltyScheme;
    const lctx = (loyalty: Partial<RowLoyaltyContext> = {}) =>
      context({
        headers: L_HEADERS,
        loyalty: { ...noLoyalty('2026-12-05'), schemes: new Map([[VIP, MONTHLY]]), ...loyalty },
      });
    const lrow = (rowNo: number, values: Record<string, RawCell>) => row(rowNo, values, L_HEADERS);

    it('0 points and no card: no loyalty; an expiry without points is not read', () => {
      const out = checkCustomerRow(lrow(2, { 'Customer name': 'A', 'Opening points': 0, 'Points expire on': 'soon' }), lctx(), memory);
      expect(out.status).toBe('READY');
      expect(out.loyalty).toBeNull();
      expect(out.values.loyaltyPoints).toBe('0.00');
      expect(out.dto).not.toHaveProperty('loyaltyPoints');
    });

    it('points: the program by Customer type, its own expiry rule from the business day', () => {
      const out = checkCustomerRow(lrow(2, { 'Customer name': 'A', 'Opening points': '1,250.5' }), lctx(), memory);
      expect(out.status).toBe('READY');
      expect(out.loyalty).toEqual({ points: '1250.50', expiresOn: '2026-12-31', cardNo: null, schemeId: 'scheme-m', schemeName: 'Monthly' });
      expect(out.loyaltyExpiryTyped).toBeNull();
      expect(out.filled.loyaltyExpiresOn).toBe('RULE');
    });

    it.each([['-5'], ['abc'], ['1.005'], [1.001]])('points %p are POINTS_INVALID', (points) => {
      const out = checkCustomerRow(lrow(2, { 'Customer name': 'A', 'Opening points': points }), lctx(), memory);
      expect(codes(out)).toEqual(['CUSTOMER_IMPORT_POINTS_INVALID']);
      expect(out.loyalty).toBeNull();
    });

    it('review N4 (Addendum §6): points ≤ 0 are refused or opened as nothing — never an opening row', () => {
      // Below 0, typed or as a number cell: POINTS_INVALID, the row is not imported.
      for (const points of ['-0.01', -5]) {
        const out = checkCustomerRow(lrow(2, { 'Customer name': 'A', 'Opening points': points }), lctx(), newRowMemory());
        expect(codes(out)).toEqual(['CUSTOMER_IMPORT_POINTS_INVALID']);
        expect(out.dto).toBeNull();
      }
      // 0 is "no opening points": the row imports, with no points to open.
      for (const points of ['0', 0, '0.00']) {
        const out = checkCustomerRow(lrow(3, { 'Customer name': 'B', 'Opening points': points }), lctx(), newRowMemory());
        expect(out.status).toBe('READY');
        expect(out.loyalty?.points ?? null).toBeNull();
      }
    });

    it('a typed expiry on the business day is kept; one before it is EXPIRY_INVALID', () => {
      const ok = checkCustomerRow(lrow(2, { 'Customer name': 'A', 'Opening points': 5, 'Points expire on': '05-12-2026' }), lctx(), memory);
      expect(ok.loyalty?.expiresOn).toBe('2026-12-05');
      expect(ok.loyaltyExpiryTyped).toBe('2026-12-05');
      const bad = checkCustomerRow(lrow(3, { 'Customer name': 'B', 'Opening points': 5, 'Points expire on': '31/02/2027' }), lctx(), memory);
      expect(bad.problems.map((p) => [p.code, p.params])).toEqual([
        ['CUSTOMER_IMPORT_EXPIRY_INVALID', { column: 'Points expire on', value: '31/02/2027', date: '05/12/2026' }],
      ]);
    });

    it('a card: too long, characters other than letters / digits / -, a Customer type in error', () => {
      const long = checkCustomerRow(lrow(2, { 'Customer name': 'A', 'Loyalty card no': 'X'.repeat(31) }), lctx(), memory);
      expect(long.problems.map((p) => [p.code, p.params])).toEqual([
        ['CUSTOMER_IMPORT_CARD_TOO_LONG', { column: 'Loyalty card no', max: '30' }],
      ]);
      const spaced = checkCustomerRow(lrow(3, { 'Customer name': 'B', 'Loyalty card no': 'LC 10' }), lctx(), memory);
      expect(codes(spaced)).toEqual(['CUSTOMER_IMPORT_VALUE_INVALID']);
      // A Customer type that is not found is the row's error; no second "no program" for it.
      const typeBad = checkCustomerRow(lrow(4, { 'Customer name': 'C', 'Customer type': 'Nobody', 'Loyalty card no': 'LC-1' }), lctx(), memory);
      expect(codes(typeBad)).toEqual(['CUSTOMER_IMPORT_TYPE_NOT_FOUND']);
    });

    it('a card alone opens a wallet with no points; with no program it is NO_LOYALTY_SCHEME', () => {
      const card = checkCustomerRow(lrow(2, { 'Customer name': 'A', 'Loyalty card no': ' lc-7 ' }), lctx(), memory);
      expect(card.status).toBe('READY');
      expect(card.loyalty).toEqual({ points: null, expiresOn: null, cardNo: 'lc-7', schemeId: 'scheme-m', schemeName: 'Monthly' });
      const none = checkCustomerRow(lrow(3, { 'Customer name': 'B', 'Loyalty card no': 'LC-8' }), lctx({ schemes: new Map() }), memory);
      expect(none.problems.map((p) => [p.code, p.field])).toEqual([['CUSTOMER_IMPORT_NO_LOYALTY_SCHEME', 'loyaltyCardNo']]);
    });

    it('points or a card: a blank Allow loyalty is set Yes (filled LOYALTY); a No is LOYALTY_OFF (user 05-12)', () => {
      const blank = checkCustomerRow(lrow(2, { 'Customer name': 'A', 'Opening points': 10 }), lctx(), memory);
      expect(blank.status).toBe('READY');
      expect(blank.values.cusAllowLoyalty).toBe('Yes');
      expect(blank.filled.cusAllowLoyalty).toBe('LOYALTY');
      expect(blank.dto?.cusAllowLoyalty).toBe(true);

      const no = checkCustomerRow(lrow(3, { 'Customer name': 'B', 'Loyalty card no': 'LC-5', 'Allow loyalty': 'no' }), lctx(), memory);
      expect(no.status).toBe('ERROR');
      expect(no.problems.map((p) => [p.code, p.field, p.params])).toEqual([
        ['CUSTOMER_IMPORT_LOYALTY_OFF', 'cusAllowLoyalty', { column: 'Allow loyalty', value: 'no' }],
      ]);
      expect(no.marks.cusAllowLoyalty).toBe('ERROR');

      const yes = checkCustomerRow(lrow(4, { 'Customer name': 'C', 'Opening points': 1, 'Allow loyalty': 'Yes' }), lctx(), memory);
      expect(yes.problems).toEqual([]);
      expect(yes.filled.cusAllowLoyalty).toBeUndefined();
      expect(yes.dto?.cusAllowLoyalty).toBe(true);

      // No points, no card: the template / card default stands, and No is no problem.
      const plain = checkCustomerRow(lrow(5, { 'Customer name': 'D', 'Allow loyalty': 'No' }), lctx(), memory);
      expect(plain.problems).toEqual([]);
      expect(plain.dto?.cusAllowLoyalty).toBe(false);
      const plainBlank = checkCustomerRow(lrow(6, { 'Customer name': 'E' }), lctx(), memory);
      expect(plainBlank.filled.cusAllowLoyalty).toBe('CARD');
      expect(plainBlank.dto?.cusAllowLoyalty).toBe(false);
    });

    it('loyaltyInFile: cards of the whole file (case ignored) and whether any row asks for loyalty', () => {
      const ctx = lctx();
      const rows = [
        lrow(2, { 'Customer name': 'A', 'Loyalty card no': 'LC-1' }),
        lrow(3, { 'Customer name': 'B' }),
        lrow(4, { 'Customer name': 'C', 'Loyalty card no': ' lc-1' }),
      ];
      expect(loyaltyInFile(rows, ctx.byIndex)).toEqual({ cardRows: new Map([['LC-1', [2, 4]]]), wanted: true });
      expect(loyaltyInFile([rows[1]], ctx.byIndex).wanted).toBe(false);
      expect(loyaltyInFile([lrow(5, { 'Customer name': 'D', 'Opening points': 3 })], ctx.byIndex).wanted).toBe(true);
    });
  });
});
