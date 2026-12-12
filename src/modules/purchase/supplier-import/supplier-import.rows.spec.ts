import { setErrorWording } from 'src/common/error-wording/error-wording';
import { matchHeaders } from 'src/common/master-import/import-columns';
import type { ImportFormField } from 'src/common/master-import/import-visibility';
import type { ImportSheetRow, RawCell } from 'src/common/master-import/import-types';
import type { NameHolder } from 'src/common/party/party-name-offer';
import { supplierColumns } from './supplier-import.columns';
import { resolveDefaults } from './supplier-import.defaults';
import type { SupplierImportHolders, SupplierImportMasters } from './supplier-import.lookups';
import {
  bankFieldOf,
  buildDto,
  candidateNamesOf,
  checkSupplierRow,
  newRowMemory,
  renameRow,
  type RowCheckContext,
  type RowCheckMemory,
} from './supplier-import.rows';
import type { SupplierNameTakenChoice } from './types/supplier-import-api.types';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BRANCH = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const LOCAL = '019f081c-0000-7000-8000-0000000000a1';
const MILLS = '019f081c-0000-7000-8000-0000000000a2';
const GSTIN = '33ZTCIM0009A1ZD';
const GSTIN_MH = '27AAPFU0939F1ZV';

const MASTERS: SupplierImportMasters = {
  groups: [
    { id: LOCAL, name: 'Local Suppliers', short: 'LOC', alias: null },
    { id: MILLS, name: 'Mills', short: null, alias: 'Spinning mills' },
  ],
  states: [
    { code: '27', name: 'Maharashtra', active: true },
    { code: '33', name: 'Tamil Nadu', active: true },
    { code: '96', name: 'Other Country', active: true },
  ],
};

const TEMPLATE = {
  supGroupId: LOCAL,
  supStateCode: '33',
  supCreditDays: 30,
  supGstType: 'REGULAR',
  supCity: 'Erode',
  supBranchId: BRANCH,
  supCollectionDays: [1, 3],
  supMsmeAgreedDays: 0,
};

const HEADERS = [
  'Supplier name', 'Phone', 'GSTIN', 'GST type', 'State', 'Supplier group', 'City', 'Purchase type', 'Email', 'PIN',
  'Credit days', 'Cash disc %', 'Agreed days', 'MSME category', 'MSME activity', 'Import / overseas', 'Bank name',
  'Account no', 'IFSC', 'Account holder', 'Regional City', 'FSSAI valid to',
];

function holder(over: Partial<NameHolder> & { name: string }): NameHolder {
  return {
    id: `id-${over.name}`,
    kind: 'PARTY',
    companyId: COMPANY,
    areaId: null,
    areaName: null,
    phone: null,
    createdOn: new Date('2026-11-20T10:00:00+05:30'),
    isSupplier: false,
    supplierCity: null,
    supplierPhone: null,
    supplierCreatedOn: null,
    ...over,
  };
}
const supplierHolder = (name: string, over: Partial<NameHolder> = {}) =>
  holder({
    name,
    isSupplier: true,
    supplierCity: 'Erode',
    supplierPhone: '98422 61145',
    supplierCreatedOn: new Date('2026-10-02T10:00:00+05:30'),
    ...over,
  });

function context(input: {
  nameTaken?: SupplierNameTakenChoice;
  names?: NameHolder[];
  gstins?: SupplierImportHolders['gstins'];
  phones?: SupplierImportHolders['phones'];
  template?: Record<string, unknown> | null;
  formFields?: ImportFormField[];
  headers?: string[];
} = {}): RowCheckContext {
  const specs = supplierColumns(input.formFields ?? []);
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
      branch: { id: BRANCH, name: 'Coimbatore' },
    }),
    holders: { names: input.names ?? [], gstins: input.gstins ?? new Map(), phones: input.phones ?? new Map() },
    nameTaken: input.nameTaken ?? 'SKIP',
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

describe('Supplier Import row check (plan rev 1 §5.3)', () => {
  let memory: RowCheckMemory;
  beforeEach(() => {
    memory = newRowMemory();
  });
  afterEach(() => setErrorWording([], null));

  it('a READY row: the GSTIN gives the State, the rule the GST type, the template the rest; one bank account', () => {
    const out = checkSupplierRow(
      row(2, {
        'Supplier name': '  Sri   Murugan Traders ',
        Phone: 9842261145,
        GSTIN: GSTIN.toLowerCase(),
        'Cash disc %': 2.5,
        'Bank name': 'SBI',
        'Account no': '00123456789',
        IFSC: 'sbin0001234',
      }),
      context(),
      memory,
    );
    expect(out.status).toBe('READY');
    expect(out.ticked).toBe(true);
    expect(out.problems).toEqual([]);
    expect(out.values).toMatchObject({
      supName: 'Sri Murugan Traders',
      supStateCode: '33 · Tamil Nadu',
      supGstType: 'Regular',
      supGroupId: 'Local Suppliers',
      supPurchaseType: 'Local',
      supCity: 'Erode',
      lbaAccountHolder: 'Sri Murugan Traders',
    });
    expect(out.filled).toMatchObject({
      supStateCode: 'GSTIN',
      supGstType: 'RULE',
      supGroupId: 'DEFAULT',
      supPurchaseType: 'CARD',
      supCity: 'DEFAULT',
      lbaAccountHolder: 'RULE',
    });
    expect(out.dto).toEqual({
      supName: 'Sri Murugan Traders',
      supPhone: '9842261145',
      supGstNo: GSTIN,
      supCashDiscPerc: 2.5,
      supGroupId: LOCAL,
      supStateCode: '33',
      supStateName: 'Tamil Nadu',
      supGstType: 'REGULAR',
      supPurchaseType: 'LOCAL',
      supIsActive: true,
      supCity: 'Erode',
      supCountry: 'India',
      supCreditDays: 30,
      supCollectionDays: [1, 3],
      supMsmeAgreement: false,
      supShowNotesOnEntry: false,
      supIsImport: false,
      supCompanyId: COMPANY,
      supBranchId: BRANCH,
      ledgerBankAccount: [
        {
          lbaBankName: 'SBI',
          lbaAccountNo: '00123456789',
          lbaAccountHolder: 'Sri Murugan Traders',
          lbaIfscCode: 'SBIN0001234',
          lbaIsDefault: true,
          lbaIsActive: true,
        },
      ],
    });
    // Never a link or an update (Q7).
    expect(out.dto).not.toHaveProperty('supLinkLedId');
    expect(out.dto).not.toHaveProperty('supId');
  });

  it('cell errors: lists, ranges, IFSC, email, PIN, a lookup not found', () => {
    const out = checkSupplierRow(
      row(2, {
        'Supplier name': 'A',
        'Supplier group': 'Oils',
        State: 'Kerala',
        'Purchase type': 'Abroad',
        'MSME category': 'Big',
        'Credit days': 1000,
        'Cash disc %': 150,
        'Agreed days': 46,
        IFSC: 'SBIN-001',
        'Bank name': 'SBI',
        'Account no': '1',
        Email: 'nope',
        PIN: 64100,
      }),
      context(),
      memory,
    );
    expect(out.status).toBe('ERROR');
    expect(out.ticked).toBe(false);
    expect(out.dto).toBeNull();
    expect(codes(out).sort()).toEqual(
      [
        'SUPPLIER_IMPORT_EMAIL_INVALID',
        'SUPPLIER_IMPORT_GROUP_NOT_FOUND',
        'SUPPLIER_IMPORT_IFSC_INVALID',
        'SUPPLIER_IMPORT_NOT_IN_LIST',
        'SUPPLIER_IMPORT_NOT_IN_LIST',
        'SUPPLIER_IMPORT_NUMBER_RANGE',
        'SUPPLIER_IMPORT_NUMBER_RANGE',
        'SUPPLIER_IMPORT_NUMBER_RANGE',
        'SUPPLIER_IMPORT_PIN_INVALID',
        'SUPPLIER_IMPORT_STATE_NOT_FOUND',
      ].sort(),
    );
    expect(out.problems.find((p) => p.field === 'supPurchaseType')?.params).toEqual({
      column: 'Purchase type',
      value: 'Abroad',
      allowed: 'Local, Import',
    });
    expect(out.problems.find((p) => p.field === 'supMsmeAgreedDays')?.params).toEqual({
      column: 'Agreed days',
      value: '46',
      min: '1',
      max: '45',
    });
    expect(out.marks).toMatchObject({ supGroupId: 'ERROR', lbaIfscCode: 'ERROR', supCashDiscPerc: 'ERROR' });
  });

  it('a group by short name or alias; two matches are NAME_AMBIGUOUS; no group at all is NO_DEFAULT', () => {
    expect(checkSupplierRow(row(2, { 'Supplier name': 'A', 'Supplier group': 'loc' }), context(), memory).dto).toMatchObject({
      supGroupId: LOCAL,
    });
    expect(
      checkSupplierRow(row(3, { 'Supplier name': 'B', 'Supplier group': 'spinning  MILLS' }), context(), memory).dto,
    ).toMatchObject({ supGroupId: MILLS });
    const twin = context();
    twin.masters = { ...MASTERS, groups: [...MASTERS.groups, { id: 'x', name: 'Twin', short: null, alias: null }, { id: 'y', name: 'twin', short: null, alias: null }] };
    expect(codes(checkSupplierRow(row(4, { 'Supplier name': 'C', 'Supplier group': 'Twin' }), twin, memory))).toEqual([
      'SUPPLIER_IMPORT_NAME_AMBIGUOUS',
    ]);
    const none = checkSupplierRow(row(5, { 'Supplier name': 'D' }), context({ template: null }), memory);
    expect(codes(none)).toEqual(['SUPPLIER_IMPORT_NO_DEFAULT', 'SUPPLIER_IMPORT_NO_DEFAULT']);
    expect(none.problems.map((p) => p.field)).toEqual(['supGroupId', 'supStateCode']);
  });

  it('Agreed days 0 = none; MSME words or codes; dates as typed', () => {
    const out = checkSupplierRow(
      row(2, {
        'Supplier name': 'A',
        'Agreed days': 0,
        'MSME category': 'not msme',
        'MSME activity': 'Service provider',
        'FSSAI valid to': '31/03/2027',
      }),
      context(),
      memory,
    );
    expect(out.status).toBe('READY');
    expect(out.values).toMatchObject({ supMsmeAgreedDays: '0', supMsmeCategory: 'Not MSME', supMsmeActivity: 'Service' });
    expect(out.dto).not.toHaveProperty('supMsmeAgreedDays');
    expect(out.dto).toMatchObject({ supMsmeCategory: 'NONE', supMsmeActivity: 'SERVICE', supFssaiValidTo: '2027-03-31' });
  });

  it('Overseas (Q12): State 96, Purchase type IMPORT and Import / overseas Yes by rule; a GSTIN is the card\'s refusal', () => {
    const out = checkSupplierRow(row(2, { 'Supplier name': 'Lanka Spices', 'GST type': 'Overseas' }), context(), memory);
    expect(out.status).toBe('READY');
    expect(out.filled).toMatchObject({ supStateCode: 'RULE', supPurchaseType: 'RULE', supIsImport: 'RULE' });
    expect(out.dto).toMatchObject({
      supGstType: 'OVERSEAS',
      supStateCode: '96',
      supPurchaseType: 'IMPORT',
      supIsImport: true,
    });
    const typed = checkSupplierRow(
      row(3, { 'Supplier name': 'B', 'GST type': 'Overseas', 'Purchase type': 'Local', 'Import / overseas': 'No' }),
      context(),
      memory,
    );
    expect(typed.dto).toMatchObject({ supPurchaseType: 'LOCAL', supIsImport: false });
    const withGstin = checkSupplierRow(
      row(4, { 'Supplier name': 'C', 'GST type': 'Overseas', GSTIN: GSTIN_MH }),
      context(),
      memory,
    );
    expect(codes(withGstin)).toEqual(['PURCHASE_SUPPLIER_GSTIN_NOT_ALLOWED']);
    expect(withGstin.marks).toMatchObject({ supGstNo: 'ERROR' });
  });

  it('a typed State that differs from the GSTIN is STATE_GSTIN_DIFFER; a bad check character GSTIN_INVALID', () => {
    const differ = checkSupplierRow(row(2, { 'Supplier name': 'A', GSTIN: GSTIN_MH, State: 'Tamil Nadu' }), context(), memory);
    expect(differ.problems).toEqual([
      expect.objectContaining({
        code: 'SUPPLIER_IMPORT_STATE_GSTIN_DIFFER',
        params: { column: 'State', gstinState: '27', gstinStateName: 'Maharashtra', state: 'Tamil Nadu' },
      }),
    ]);
    const typo = checkSupplierRow(row(3, { 'Supplier name': 'B', GSTIN: '33ZTCIM0009A1Z5' }), context(), memory);
    expect(codes(typo)).toEqual(['SUPPLIER_IMPORT_GSTIN_INVALID']);
  });

  it('bank: both Bank name and Account no, or BANK_INCOMPLETE; a typed holder is kept', () => {
    const half = checkSupplierRow(row(2, { 'Supplier name': 'A', IFSC: 'SBIN0001234' }), context(), memory);
    expect(half.problems).toEqual([expect.objectContaining({ code: 'SUPPLIER_IMPORT_BANK_INCOMPLETE', field: 'lbaBankName' })]);
    const holderTyped = checkSupplierRow(
      row(3, { 'Supplier name': 'B', 'Bank name': 'IOB', 'Account no': '77', 'Account holder': 'B Traders' }),
      context(),
      memory,
    );
    expect(holderTyped.dto).toMatchObject({ ledgerBankAccount: [{ lbaAccountHolder: 'B Traders' }] });
    expect(holderTyped.filled).not.toHaveProperty('lbaAccountHolder');
  });

  describe('the name, with the per-file choice', () => {
    it('Skip: a supplier holder is ALREADY_SUPPLIER with its date; a customer / account NAME_TAKEN; an earlier row', () => {
      const names = [supplierHolder('Velan Agencies'), holder({ name: 'Ravi Stores', kind: 'CUSTOMER' })];
      const sup = checkSupplierRow(row(2, { 'Supplier name': 'velan agencies' }), context({ names }), memory);
      expect(sup.status).toBe('DUPLICATE');
      expect(sup.ticked).toBe(false);
      expect(sup.problems).toEqual([
        expect.objectContaining({ code: 'SUPPLIER_IMPORT_ALREADY_SUPPLIER', params: { column: 'Supplier name', addedOn: '02/10/2026' } }),
      ]);
      expect(sup.marks).toEqual({});
      const cus = checkSupplierRow(row(3, { 'Supplier name': 'Ravi Stores' }), context({ names }), memory);
      expect(cus.problems).toEqual([
        expect.objectContaining({
          code: 'SUPPLIER_IMPORT_NAME_TAKEN',
          params: { column: 'Supplier name', holderWord: 'customer', holder: 'Ravi Stores' },
        }),
      ]);
      checkSupplierRow(row(4, { 'Supplier name': 'New One' }), context({ names }), memory);
      const again = checkSupplierRow(row(5, { 'Supplier name': 'NEW  one' }), context({ names }), memory);
      expect(again.problems).toEqual([expect.objectContaining({ code: 'SUPPLIER_IMPORT_SAME_NAME_IN_FILE', params: { column: 'Supplier name', row: '4' } })]);
    });

    it('Add the city: renamed; the same city as the supplier holding the name starts unticked', () => {
      const names = [supplierHolder('Velan Agencies')];
      const out = checkSupplierRow(
        row(2, { 'Supplier name': 'Velan Agencies', City: ' erode ' }),
        context({ names, nameTaken: 'CITY' }),
        memory,
      );
      expect(out.status).toBe('WARNING');
      expect(out.ticked).toBe(false);
      expect(out.looksSame).toBe(true);
      expect(out.nameInFile).toBe('Velan Agencies');
      expect(out.values.supName).toBe('Velan Agencies (erode)');
      expect(out.filled.supName).toBe('RENAMED');
      expect(codes(out)).toEqual(['SUPPLIER_IMPORT_RENAMED', 'SUPPLIER_IMPORT_LOOKS_SAME_CITY']);
      expect(out.problems[1].params).toEqual({
        column: 'City',
        holder: 'Velan Agencies',
        city: 'erode',
        newName: 'Velan Agencies (erode)',
      });
      expect(out.dto).toMatchObject({ supName: 'Velan Agencies (erode)' });
    });

    it('decision 32: the City from the template forms the name; another city is a plain rename', () => {
      const names = [supplierHolder('Velan Agencies')];
      const fromTemplate = checkSupplierRow(
        row(2, { 'Supplier name': 'Velan Agencies' }),
        context({ names, nameTaken: 'CITY' }),
        memory,
      );
      expect(fromTemplate.values.supName).toBe('Velan Agencies (Erode)');
      expect(fromTemplate.filled.supCity).toBe('DEFAULT');
      const other = checkSupplierRow(
        row(3, { 'Supplier name': 'Velan Agencies', City: 'Salem' }),
        context({ names, nameTaken: 'CITY' }),
        newRowMemory(),
      );
      expect(other.status).toBe('READY');
      expect(other.ticked).toBe(true);
      expect(codes(other)).toEqual(['SUPPLIER_IMPORT_RENAMED']);
    });

    it('Add the mobile: the same phone as the supplier holding the name starts unticked, no PHONE_IN_USE for it', () => {
      const names = [supplierHolder('Velan Agencies')];
      const phones = new Map([
        ['9842261145', [{ mobile: '9842261145', id: 'id-Velan Agencies', name: 'Velan Agencies' }]],
      ]);
      const out = checkSupplierRow(
        row(2, { 'Supplier name': 'Velan Agencies', Phone: '+91 98422 61145' }),
        context({ names, phones, nameTaken: 'MOBILE' }),
        memory,
      );
      expect(out.values.supName).toBe('Velan Agencies (9842261145)');
      expect(codes(out)).toEqual(['SUPPLIER_IMPORT_RENAMED', 'SUPPLIER_IMPORT_LOOKS_SAME_MOBILE']);
      expect(out.ticked).toBe(false);
      expect(out.marks).toMatchObject({ supPhone: 'WARNING', supName: 'WARNING' });
    });

    it('a customer holder: a separate supplier, NAME_IS_CUSTOMER, still ticked (decision 7)', () => {
      const names = [holder({ name: 'Ravi Stores', kind: 'CUSTOMER' })];
      const out = checkSupplierRow(
        row(2, { 'Supplier name': 'Ravi Stores', City: 'Musiri' }),
        context({ names, nameTaken: 'CITY' }),
        memory,
      );
      expect(out.status).toBe('WARNING');
      expect(out.ticked).toBe(true);
      expect(out.looksSame).toBe(false);
      expect(out.problems[1]).toMatchObject({
        code: 'SUPPLIER_IMPORT_NAME_IS_CUSTOMER',
        params: { column: 'Supplier name', holder: 'Ravi Stores', newName: 'Ravi Stores (Musiri)' },
      });
    });

    it('no city / no mobile to add; the new name taken; the re-import case is ALREADY_SUPPLIER', () => {
      const names = [
        supplierHolder('Velan Agencies'),
        supplierHolder('Velan Agencies (Salem)', { id: 'id-2' }),
        holder({ name: 'Velan Agencies (9443300112)', kind: 'LEDGER' }),
      ];
      const noCity = checkSupplierRow(
        row(2, { 'Supplier name': 'Velan Agencies' }),
        context({ names, nameTaken: 'CITY', template: { supGroupId: LOCAL, supStateCode: '33' } }),
        memory,
      );
      expect(codes(noCity)).toEqual(['SUPPLIER_IMPORT_NO_CITY_TO_ADD']);
      const noMobile = checkSupplierRow(row(3, { 'Supplier name': 'Velan Agencies', Phone: '1234' }), context({ names, nameTaken: 'MOBILE' }), memory);
      expect(codes(noMobile)).toEqual(['SUPPLIER_IMPORT_NO_MOBILE_TO_ADD']);
      const reImport = checkSupplierRow(row(4, { 'Supplier name': 'Velan Agencies', City: 'Salem' }), context({ names, nameTaken: 'CITY' }), memory);
      expect(codes(reImport)).toEqual(['SUPPLIER_IMPORT_ALREADY_SUPPLIER']);
      const taken = checkSupplierRow(
        row(5, { 'Supplier name': 'Velan Agencies', Phone: '9443300112' }),
        context({ names, nameTaken: 'MOBILE' }),
        memory,
      );
      expect(taken.problems).toEqual([
        expect.objectContaining({
          code: 'SUPPLIER_IMPORT_NEW_NAME_TAKEN',
          params: { column: 'Supplier name', newName: 'Velan Agencies (9443300112)', holderWord: 'account', holder: 'Velan Agencies (9443300112)' },
        }),
      ]);
    });

    it('a City in error does not also skip the row as "no city"', () => {
      const names = [supplierHolder('Velan Agencies')];
      const out = checkSupplierRow(
        row(2, { 'Supplier name': 'Velan Agencies', City: 'x'.repeat(101) }),
        context({ names, nameTaken: 'CITY' }),
        memory,
      );
      expect(out.status).toBe('ERROR');
      expect(codes(out)).toEqual(['SUPPLIER_IMPORT_TOO_LONG']);
    });

    it('renameRow: a name over 200 letters is NEW_NAME_TOO_LONG', () => {
      expect(
        renameRow({ typedName: 'V'.repeat(195), choice: 'CITY', city: 'Salem', mobile: null, holders: [], memory }),
      ).toEqual({ kind: 'ERROR', code: 'SUPPLIER_IMPORT_NEW_NAME_TOO_LONG', params: { newName: `${'V'.repeat(195)} (Salem)` } });
    });
  });

  describe('the warnings', () => {
    it('the GSTIN on a supplier looks the same (unticked); on a customer it is GSTIN_IN_USE (ticked); both confirm the save', () => {
      const gstins = new Map([
        [
          GSTIN,
          [
            { gstin: GSTIN, id: 's1', name: 'Velan Agencies', kind: 'SUPPLIER' as const },
            { gstin: GSTIN, id: 'c1', name: 'Ravi Stores', kind: 'CUSTOMER' as const },
          ],
        ],
      ]);
      const out = checkSupplierRow(row(2, { 'Supplier name': 'New Firm', GSTIN }), context({ gstins }), memory);
      expect(codes(out)).toEqual(['SUPPLIER_IMPORT_LOOKS_SAME_GSTIN', 'SUPPLIER_IMPORT_GSTIN_IN_USE']);
      expect(out.problems[0].params).toEqual({ column: 'GSTIN', holder: 'Velan Agencies' });
      expect(out.problems[1].params).toEqual({ column: 'GSTIN', holders: 'customer "Ravi Stores"' });
      expect(out.ticked).toBe(false);
      expect(out.looksSame).toBe(true);
      expect(out.dto).toMatchObject({ supGstinConfirmed: true });

      const customerOnly = new Map([[GSTIN, [{ gstin: GSTIN, id: 'c1', name: 'Ravi Stores', kind: 'CUSTOMER' as const }]]]);
      const ticked = checkSupplierRow(row(3, { 'Supplier name': 'Other Firm', GSTIN }), context({ gstins: customerOnly }), newRowMemory());
      expect(codes(ticked)).toEqual(['SUPPLIER_IMPORT_GSTIN_IN_USE']);
      expect(ticked.ticked).toBe(true);
    });

    it('the GSTIN and the phone twice in the file; the phone on another supplier', () => {
      const phones = new Map([['9842261145', [{ mobile: '9842261145', id: 's9', name: 'Kumar Oils' }]]]);
      checkSupplierRow(row(2, { 'Supplier name': 'A', GSTIN, Phone: '9842261145' }), context({ phones }), memory);
      const second = checkSupplierRow(row(3, { 'Supplier name': 'B', GSTIN, Phone: '09842261145' }), context({ phones }), memory);
      expect(codes(second)).toEqual([
        'SUPPLIER_IMPORT_GSTIN_TWICE_IN_FILE',
        'SUPPLIER_IMPORT_PHONE_IN_USE',
        'SUPPLIER_IMPORT_PHONE_TWICE_IN_FILE',
      ]);
      expect(second.problems[1].params).toEqual({ column: 'Phone', value: '9842261145', supplier: 'Kumar Oils' });
      expect(second.ticked).toBe(true);
      expect(second.dto).toMatchObject({ supGstinConfirmed: true });
    });
  });

  it('the candidate names: typed, with the city (typed, else the template\'s) and with the mobile', () => {
    const ctx = context();
    const rows = [
      row(2, { 'Supplier name': 'Velan', City: 'Salem', Phone: '9443300112', GSTIN }),
      row(3, { 'Supplier name': 'Ravi' }),
      row(4, { Phone: '9000000000' }),
    ];
    expect(candidateNamesOf(rows, ctx.byIndex, ctx.defaults)).toEqual({
      names: ['Velan', 'Velan (Salem)', 'Velan (9443300112)', 'Ravi', 'Ravi (Erode)'],
      gstins: [GSTIN],
      phones: ['9443300112', '9000000000'],
    });
  });

  it('a bank refusal of the pipe names its column', () => {
    expect(bankFieldOf('ledgerBankAccount.0.lbaIfscCode')).toBe('lbaIfscCode');
    expect(bankFieldOf('supCity')).toBe('supCity');
    expect(bankFieldOf(null)).toBeNull();
    expect(buildDto({ supName: 'A', lbaBankName: 'SBI' }, context().defaults, false)).not.toHaveProperty('ledgerBankAccount');
  });
});

describe('Supplier Import columns (plan rev 1 §5.2)', () => {
  const field = (fieldName: string, over: Partial<ImportFormField> = {}): ImportFormField => ({
    fieldName,
    guiName: null,
    secondaryText: null,
    sectionVisible: true,
    fieldVisible: true,
    ...over,
  });

  it('card order, the client label as the header, a hidden field has no column, the bank row hides all six', () => {
    const specs = supplierColumns([
      field('supGstNo', { fieldVisible: false }),
      field('supCity', { guiName: 'City', secondaryText: 'Town' }),
      field('ledgerBankAccount', { guiName: 'Bank Details', sectionVisible: false }),
      field('supWebsiteAddress', { fieldVisible: false }),
      field('supRegionCity', { guiName: 'City' }),
    ]);
    const byKey = new Map(specs.map((spec) => [spec.key, spec]));
    expect(specs.slice(0, 3).map((spec) => spec.key)).toEqual(['supName', 'supGstNo', 'supCity']);
    expect(byKey.get('supGstNo')).toMatchObject({ header: 'GSTIN (optional)', hidden: false, always: true });
    expect(byKey.get('supCity')).toMatchObject({ header: 'Town', aliases: ['City', 'Town', 'supCity'] });
    for (const key of ['lbaBankName', 'lbaAccountNo', 'lbaIfscCode', 'lbaAccountHolder', 'lbaBranchName', 'lbaUpiId']) {
      expect(byKey.get(key)).toMatchObject({ hidden: true });
    }
    expect(byKey.get('lbaBankName')?.header).toBe('Bank name');
    expect(byKey.get('supWebsiteAddress')?.hidden).toBe(true);
    expect(byKey.get('supRegionCity')).toMatchObject({ header: 'Regional City', hidden: false });
    expect(specs[specs.length - 1].key).toBe('supRegionCountry');
    expect(specs.filter((spec) => spec.required).map((spec) => spec.key)).toEqual(['supName', 'supGroupId', 'supStateCode']);
    expect(specs).toHaveLength(49);
  });
});
