import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Prisma } from '@prisma/client';
import { setErrorWording, wordingFor, type ErrorWordingRow } from '../error-wording/error-wording';
import {
  buildNameOffer,
  buildSupplierNameOffer,
  isLedgerNameUniqueViolation,
  nameWithCity,
  supplierHolderOf,
  supplierOfferCandidateNames,
  supplierOfferHolderOf,
  PARTY_NAME_OFFER_IS_CUSTOMER,
  PARTY_NAME_OFFER_NO_CITY,
  PARTY_NAME_OFFER_SAME_CITY,
  PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE,
  PARTY_NAME_OFFER_SUPPLIER_VARIANT,
  holderOf,
  lastTenDigits,
  loadNameHolders,
  nameExistsParams,
  nameKey,
  nameWithArea,
  nameWithMobile,
  offerCandidateNames,
  offerHolderOf,
  PARTY_NAME_OFFER_NO_MOBILE,
  PARTY_NAME_OFFER_SAME_AREA,
  PARTY_NAME_OFFER_SAME_MOBILE,
  PARTY_NAME_OFFER_TAKEN,
  PARTY_NAME_OFFER_TOO_LONG,
  type NameHolder,
} from './party-name-offer';

type NameClient = Parameters<typeof loadNameHolders>[0];
const clientOf = (rows: unknown[]) => {
  const mock = {
    $queryRaw: jest.fn((_q: Prisma.Sql | TemplateStringsArray, ..._v: unknown[]) =>
      Promise.resolve(rows),
    ),
  };
  return mock as typeof mock & NameClient;
};

const AREA_A = '019c6f6c-be87-7a11-8905-36092c46e201';
const AREA_B = '019c6f6c-be87-7a11-8905-36092c46e202';

const holder = (overrides: Partial<NameHolder> = {}): NameHolder => ({
  id: 'h1',
  name: 'Sri Murugan Stores',
  kind: 'CUSTOMER',
  companyId: 'c1',
  areaId: AREA_A,
  areaName: 'MUSIRI',
  phone: '+91 98430 11223',
  createdOn: null,
  ...overrides,
});

describe('party-name-offer (Customer Import plan rev 3, §4.5)', () => {
  afterEach(() => setErrorWording([], null));

  describe('the name forms (decision 40)', () => {
    it('keeps the last 10 digits of a mobile, no spaces', () => {
      expect(lastTenDigits('+91 98430 11223')).toBe('9843011223');
      expect(lastTenDigits('98430-11223')).toBe('9843011223');
      expect(lastTenDigits('984301122')).toBeNull();
      expect(lastTenDigits(null)).toBeNull();
    });

    it('forms "<name> (<area>)" with the area trimmed, one space before the bracket', () => {
      expect(nameWithArea('  Sri Murugan Stores ', ' MUSIRI ')).toBe('Sri Murugan Stores (MUSIRI)');
      expect(nameWithArea('Sri Murugan Stores', null)).toBeNull();
      expect(nameWithArea('Sri Murugan Stores', '  ')).toBeNull();
    });

    it('forms "<name> (<last 10 digits>)", none with fewer than 10 digits', () => {
      expect(nameWithMobile('Sri Murugan Stores', '+91 98430 11223')).toBe(
        'Sri Murugan Stores (9843011223)',
      );
      expect(nameWithMobile('Sri Murugan Stores', '12345')).toBeNull();
    });

    it('forms nothing when the name already ends with that bracket (any case, any spacing)', () => {
      expect(nameWithArea('Sri Murugan Stores (musiri)', 'MUSIRI')).toBeNull();
      expect(nameWithArea('Sri Murugan Stores(MUSIRI)', 'MUSIRI')).toBeNull();
      expect(nameWithMobile('Sri Murugan Stores (9843011223)', '9843011223')).toBeNull();
    });

    it('compares names trimmed, with runs of spaces as one, any case', () => {
      expect(nameKey('  Sri   Murugan  STORES ')).toBe('sri murugan stores');
    });

    it('lists the candidate names for the lookup: the name and each formable suggestion', () => {
      expect(offerCandidateNames('Sri Murugan Stores', 'MUSIRI', '9500011122')).toEqual([
        'Sri Murugan Stores',
        'Sri Murugan Stores (MUSIRI)',
        'Sri Murugan Stores (9500011122)',
      ]);
      expect(offerCandidateNames('Sri Murugan Stores', null, '')).toEqual(['Sri Murugan Stores']);
    });
  });

  describe('loadNameHolders (decision 41)', () => {
    it('reads every candidate in one query and names each holder by its role', async () => {
      const client = clientOf([
        {
          id: 'c',
          name: 'Sri Murugan Stores',
          company_id: 'c1',
          ledger_type: 'PARTY',
          is_customer: true,
          is_supplier: true,
          area_id: AREA_A,
          area_name: ' MUSIRI ',
          phone: '9843011223',
          created_on: null,
        },
        {
          id: 's',
          name: 'X (MUSIRI)',
          company_id: null,
          ledger_type: null,
          is_customer: false,
          is_supplier: true,
          area_id: null,
          area_name: null,
          phone: null,
          created_on: null,
        },
        {
          id: 'p',
          name: 'Y',
          company_id: 'c1',
          ledger_type: 'PARTY',
          is_customer: false,
          is_supplier: false,
          area_id: AREA_B,
          area_name: 'Z',
          phone: '1',
          created_on: null,
        },
        {
          id: 'l',
          name: 'Z',
          company_id: 'c1',
          ledger_type: 'EXPENSE',
          is_customer: false,
          is_supplier: false,
          area_id: null,
          area_name: null,
          phone: null,
          created_on: null,
        },
      ]);

      const holders = await loadNameHolders(client, {
        names: ['  Sri  Murugan Stores ', 'sri murugan stores', '', null],
        companyId: 'c1',
      });

      expect(client.$queryRaw).toHaveBeenCalledTimes(1);
      // The keys are sent de-duplicated, trimmed, spaces collapsed, lower case.
      expect(client.$queryRaw.mock.calls[0]).toContainEqual(['sri murugan stores']);
      expect(holders.map((h) => [h.id, h.kind])).toEqual([
        ['c', 'CUSTOMER'],
        ['s', 'SUPPLIER'],
        ['p', 'PARTY'],
        ['l', 'LEDGER'],
      ]);
      expect(holders[0]).toMatchObject({ areaId: AREA_A, areaName: 'MUSIRI', phone: '9843011223' });
      // Area and phone are a customer's only.
      expect(holders[2]).toMatchObject({ areaId: null, areaName: null, phone: null });
    });

    it('does not query for no names', async () => {
      const client = clientOf([]);
      await expect(loadNameHolders(client, { names: ['  '], companyId: null })).resolves.toEqual([]);
      expect(client.$queryRaw).not.toHaveBeenCalled();
    });
  });

  describe('holderOf', () => {
    it('prefers the exact name, then a customer, then a company row over a shared one', () => {
      const shared = holder({ id: 'shared', companyId: null, kind: 'LEDGER' });
      const supplier = holder({ id: 'sup', kind: 'SUPPLIER' });
      const customer = holder({ id: 'cus' });
      const spaced = holder({ id: 'spaced', name: 'Sri  Murugan Stores' });
      expect(holderOf('Sri Murugan Stores', [shared, supplier, spaced, customer])?.id).toBe('cus');
      expect(holderOf('sri murugan stores', [shared, supplier])?.id).toBe('sup');
      expect(holderOf('Other', [customer])).toBeNull();
    });
  });

  describe('buildNameOffer', () => {
    const offerFor = (
      over: Partial<Parameters<typeof buildNameOffer>[0]> = {},
      holders: NameHolder[] = [holder()],
    ) =>
      buildNameOffer({
        name: 'Sri Murugan Stores',
        areaId: AREA_B,
        areaName: 'THOTTIYAM',
        mobile: '95000 11122',
        holders,
        ...over,
      });

    it('G1: another area and mobile → two usable suggestions, AREA then MOBILE, no warning', () => {
      const offer = offerFor();
      expect(offer).toEqual({
        holder: {
          id: 'h1',
          name: 'Sri Murugan Stores',
          kind: 'CUSTOMER',
          areaName: 'MUSIRI',
          mobile: '9843011223',
        },
        suggestions: [
          {
            kind: 'AREA',
            name: 'Sri Murugan Stores (THOTTIYAM)',
            free: true,
            usable: true,
            reason: null,
            reasonText: null,
          },
          {
            kind: 'MOBILE',
            name: 'Sri Murugan Stores (9500011122)',
            free: true,
            usable: true,
            reason: null,
            reasonText: null,
          },
        ],
        looksSame: [],
        offer: 'yes',
      });
    });

    it('G3: the same area → a looksSame AREA warning; the AREA suggestion stays usable', () => {
      const offer = offerFor({ areaId: AREA_A, areaName: 'MUSIRI' });
      expect(offer.looksSame).toEqual([
        {
          by: 'AREA',
          value: 'MUSIRI',
          code: PARTY_NAME_OFFER_SAME_AREA,
          text: 'Looks like the same customer: "Sri Murugan Stores" is in the same area MUSIRI.',
        },
      ]);
      expect(offer.suggestions[0]).toMatchObject({
        kind: 'AREA',
        name: 'Sri Murugan Stores (MUSIRI)',
        usable: true,
      });
      expect(offer.offer).toBe('yes');
    });

    it('G4: the same last 10 digits → a looksSame MOBILE warning; both suggestions usable', () => {
      const offer = offerFor({ mobile: '9843011223' });
      expect(offer.looksSame).toEqual([
        {
          by: 'MOBILE',
          value: '9843011223',
          code: PARTY_NAME_OFFER_SAME_MOBILE,
          text: 'Looks like the same customer: "Sri Murugan Stores" has the same mobile 9843011223.',
        },
      ]);
      expect(offer.suggestions.map((s) => s.usable)).toEqual([true, true]);
    });

    it('gives both warnings, AREA then MOBILE, when both are the same', () => {
      const offer = offerFor({ areaId: AREA_A, areaName: 'MUSIRI', mobile: '09843011223' });
      expect(offer.looksSame.map((l) => l.by)).toEqual(['AREA', 'MOBILE']);
    });

    it('G5: fewer than 10 digits (or none) → MOBILE is NO_MOBILE with no name', () => {
      for (const mobile of ['12345', '', null]) {
        const offer = offerFor({ mobile });
        expect(offer.suggestions[1]).toEqual({
          kind: 'MOBILE',
          name: null,
          free: false,
          usable: false,
          reason: PARTY_NAME_OFFER_NO_MOBILE,
          reasonText: 'There is no 10-digit mobile to add to the name.',
        });
        expect(offer.offer).toBe('yes');
      }
    });

    it('G6: both suggestions held → both TAKEN and offer "no"', () => {
      const offer = offerFor({}, [
        holder(),
        holder({ id: 'x', name: 'sri murugan stores (thottiyam)', kind: 'LEDGER' }),
        holder({ id: 'y', name: 'Sri Murugan Stores  (9500011122)', kind: 'SUPPLIER' }),
      ]);
      expect(offer.suggestions).toEqual([
        expect.objectContaining({
          kind: 'AREA',
          free: false,
          usable: false,
          reason: PARTY_NAME_OFFER_TAKEN,
          reasonText: '"Sri Murugan Stores (THOTTIYAM)" is also used already.',
        }),
        expect.objectContaining({ kind: 'MOBILE', free: false, reason: PARTY_NAME_OFFER_TAKEN }),
      ]);
      expect(offer.offer).toBe('no');
    });

    it('G7: a suggestion over 200 characters is TOO_LONG and never cut', () => {
      const long = 'A'.repeat(195);
      const offer = offerFor({ name: long }, [holder({ name: long })]);
      expect(offer.suggestions[0]).toMatchObject({
        kind: 'AREA',
        name: `${long} (THOTTIYAM)`,
        free: true,
        usable: false,
        reason: PARTY_NAME_OFFER_TOO_LONG,
      });
      expect(offer.suggestions[0].name).toHaveLength(207);
    });

    it('G8 / G9: a supplier or an account holder gets suggestions but no looksSame', () => {
      for (const kind of ['SUPPLIER', 'PARTY', 'LEDGER'] as const) {
        const offer = offerFor({ areaId: AREA_A, mobile: '9843011223' }, [
          holder({ kind, areaId: null, areaName: null, phone: null }),
        ]);
        expect(offer.holder).toEqual({ id: 'h1', name: 'Sri Murugan Stores', kind });
        expect(offer.looksSame).toEqual([]);
        expect(offer.offer).toBe('yes');
      }
    });

    it('leaves out a suggestion the name already ends with', () => {
      const offer = offerFor({ name: 'Sri Murugan Stores (THOTTIYAM)' }, [
        holder({ name: 'Sri Murugan Stores (THOTTIYAM)' }),
      ]);
      expect(offer.suggestions.map((s) => s.kind)).toEqual(['MOBILE']);
    });

    it('builds an offer with no holder when none was read', () => {
      const offer = offerFor({}, []);
      expect(offer.holder).toBeNull();
      expect(offer.looksSame).toEqual([]);
      expect(offer.offer).toBe('yes');
    });

    it('words reasons and warnings from the catalogue once its rows are loaded', () => {
      setErrorWording(
        [
          {
            code: PARTY_NAME_OFFER_TAKEN,
            variant: '',
            lang: 'en',
            title: 'Also used',
            line: '«{name}» is taken.',
            todo: 'x',
          },
          {
            code: PARTY_NAME_OFFER_SAME_AREA,
            variant: '',
            lang: 'en',
            title: 't',
            line: 'Same area {area} as {holder}.',
            todo: 'x',
          },
        ],
        'test',
      );
      const offer = offerFor({ areaId: AREA_A, areaName: 'MUSIRI' }, [
        holder(),
        holder({ id: 'x', name: 'Sri Murugan Stores (MUSIRI)', kind: 'LEDGER' }),
      ]);
      expect(offer.suggestions[0].reasonText).toBe('«Sri Murugan Stores (MUSIRI)» is taken.');
      expect(offer.looksSame[0].text).toBe('Same area MUSIRI as Sri Murugan Stores.');
    });
  });

  describe('the wording params and the holder shape', () => {
    it('says customer, supplier or account', () => {
      expect(nameExistsParams(holder(), 'x')).toEqual({ holderWord: 'customer', holder: 'Sri Murugan Stores' });
      expect(nameExistsParams(holder({ kind: 'SUPPLIER' }), 'x').holderWord).toBe('supplier');
      expect(nameExistsParams(holder({ kind: 'PARTY' }), 'x').holderWord).toBe('account');
      expect(nameExistsParams(holder({ kind: 'LEDGER' }), 'x').holderWord).toBe('account');
    });

    it('falls back to "account" and the name sent when no holder was read', () => {
      expect(nameExistsParams(null, ' Ravi Stores ')).toEqual({ holderWord: 'account', holder: 'Ravi Stores' });
    });

    it('gives area and mobile for a customer holder only', () => {
      expect(offerHolderOf(holder({ phone: '0431 2345' }))).toMatchObject({ mobile: '04312345' });
      expect(offerHolderOf(holder({ phone: null }))).toMatchObject({ mobile: null });
      expect(offerHolderOf(holder({ kind: 'SUPPLIER' }))).not.toHaveProperty('areaName');
    });
  });
});

describe('party-name-offer, the Supplier card (Supplier Import plan rev 1, §4.5)', () => {
  afterEach(() => setErrorWording([], null));

  const supplier = (overrides: Partial<NameHolder> = {}): NameHolder => ({
    id: 's1',
    name: 'Velan Agencies',
    kind: 'SUPPLIER',
    companyId: 'c1',
    areaId: null,
    areaName: null,
    phone: null,
    createdOn: null,
    isSupplier: true,
    supplierCity: 'Erode',
    supplierPhone: '+91 98422 61145',
    supplierCreatedOn: null,
    ...overrides,
  });

  it('forms "<name> (<city>)" with the city trimmed, spaces collapsed, as typed', () => {
    expect(nameWithCity('  Velan Agencies ', '  Salem   Town ')).toBe('Velan Agencies (Salem Town)');
    expect(nameWithCity('Velan Agencies', '  ')).toBeNull();
    expect(nameWithCity('Velan Agencies (Salem)', 'salem')).toBeNull();
  });

  it('lists the name and both formable suggestions as candidates', () => {
    expect(supplierOfferCandidateNames('Velan Agencies', 'Salem', '9443300112')).toEqual([
      'Velan Agencies',
      'Velan Agencies (Salem)',
      'Velan Agencies (9443300112)',
    ]);
    expect(supplierOfferCandidateNames('Velan Agencies', null, '12')).toEqual(['Velan Agencies']);
  });

  it('reads the supplier row of a holder, whatever its rank', async () => {
    const client = clientOf([
      {
        id: 'both',
        name: 'Velan Agencies',
        company_id: 'c1',
        ledger_type: 'PARTY',
        is_customer: true,
        is_supplier: true,
        area_id: AREA_A,
        area_name: 'MUSIRI',
        phone: '9843011223',
        created_on: null,
        sup_city: ' Erode ',
        sup_phone: '9842261145',
        sup_created_on: null,
      },
      {
        id: 'cus',
        name: 'Other',
        company_id: 'c1',
        ledger_type: 'PARTY',
        is_customer: true,
        is_supplier: false,
        area_id: null,
        area_name: null,
        phone: null,
        created_on: null,
        sup_city: null,
        sup_phone: null,
        sup_created_on: null,
      },
    ]);
    const holders = await loadNameHolders(client, { names: ['Velan Agencies'], companyId: 'c1' });
    // The customer side is as before: a party that is both is ranked CUSTOMER.
    expect(holders[0]).toMatchObject({ kind: 'CUSTOMER', isSupplier: true, supplierCity: 'Erode', supplierPhone: '9842261145' });
    expect(holders[1]).toMatchObject({ isSupplier: false, supplierCity: null, supplierPhone: null });
    // The supplier side sees it as a supplier.
    expect(supplierHolderOf('velan agencies', holders)).toMatchObject({ id: 'both', kind: 'SUPPLIER' });
    expect(supplierOfferHolderOf(holders[0])).toEqual({
      id: 'both',
      name: 'Velan Agencies',
      kind: 'SUPPLIER',
      city: 'Erode',
      mobile: '9842261145',
    });
    // offerHolderOf (the Customer card's) is unchanged.
    expect(offerHolderOf(holders[0])).toEqual({
      id: 'both',
      name: 'Velan Agencies',
      kind: 'CUSTOMER',
      areaName: 'MUSIRI',
      mobile: '9843011223',
    });
  });

  it('prefers a supplier among holders of one name, then the exact name', () => {
    const shared = supplier({ id: 'shared', companyId: null, kind: 'LEDGER', isSupplier: false });
    const customer = supplier({ id: 'cus', kind: 'CUSTOMER', isSupplier: false });
    const sup = supplier({ id: 'sup' });
    expect(supplierHolderOf('Velan Agencies', [shared, customer, sup])?.id).toBe('sup');
    expect(supplierHolderOf('Velan Agencies', [shared, customer])?.id).toBe('cus');
    expect(supplierHolderOf('Other', [sup])).toBeNull();
  });

  it('offers CITY then MOBILE, usable when free', () => {
    const offer = buildSupplierNameOffer({
      name: ' Velan Agencies ',
      city: 'Salem',
      mobile: '94433 00112',
      holders: [supplier()],
    });
    expect(offer).toEqual({
      holder: { id: 's1', name: 'Velan Agencies', kind: 'SUPPLIER', city: 'Erode', mobile: '9842261145' },
      suggestions: [
        { kind: 'CITY', name: 'Velan Agencies (Salem)', free: true, usable: true, reason: null, reasonText: null },
        { kind: 'MOBILE', name: 'Velan Agencies (9443300112)', free: true, usable: true, reason: null, reasonText: null },
      ],
      looksSame: [],
      offer: 'yes',
    });
  });

  it('says NO_CITY / NO_MOBILE, TAKEN and TOO_LONG, and offer "no" when nothing is usable', () => {
    const none = buildSupplierNameOffer({ name: 'Velan Agencies', city: ' ', mobile: '123', holders: [supplier()] });
    expect(none.suggestions.map((s) => [s.kind, s.name, s.reason])).toEqual([
      ['CITY', null, PARTY_NAME_OFFER_NO_CITY],
      ['MOBILE', null, PARTY_NAME_OFFER_NO_MOBILE],
    ]);
    expect(none.suggestions[0].reasonText).toBe('There is no city to add to the name.');
    expect(none.offer).toBe('no');

    const taken = buildSupplierNameOffer({
      name: 'Velan Agencies',
      city: 'Salem',
      mobile: null,
      holders: [supplier(), supplier({ id: 'x', name: 'velan  agencies (SALEM)' })],
    });
    expect(taken.suggestions[0]).toMatchObject({ kind: 'CITY', free: false, usable: false, reason: PARTY_NAME_OFFER_TAKEN });

    const long = 'V'.repeat(195);
    const tooLong = buildSupplierNameOffer({ name: long, city: 'Salem', mobile: '9443300112', holders: [supplier({ name: long })] });
    expect(tooLong.suggestions.map((s) => s.reason)).toEqual([PARTY_NAME_OFFER_TOO_LONG, PARTY_NAME_OFFER_TOO_LONG]);
    expect(tooLong.offer).toBe('no');
  });

  it('leaves a suggestion out when the name already ends with that bracket', () => {
    const offer = buildSupplierNameOffer({
      name: 'Velan Agencies (Salem)',
      city: 'salem',
      mobile: '9443300112',
      holders: [supplier({ name: 'Velan Agencies (Salem)' })],
    });
    expect(offer.suggestions.map((s) => s.kind)).toEqual(['MOBILE']);
  });

  it('warns the same city (case and spaces ignored) and the same phone for a supplier holder', () => {
    const offer = buildSupplierNameOffer({
      name: 'Velan Agencies',
      city: '  ERODE ',
      mobile: '98422-61145',
      holders: [supplier()],
    });
    expect(offer.looksSame).toEqual([
      {
        by: 'CITY',
        value: 'Erode',
        code: PARTY_NAME_OFFER_SAME_CITY,
        text: 'Looks like the same supplier: "Velan Agencies" is in the same city Erode.',
      },
      {
        by: 'MOBILE',
        value: '9842261145',
        code: PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE,
        text: 'Looks like the same supplier: "Velan Agencies" has the same phone 9842261145.',
      },
    ]);
    // Warnings block nothing.
    expect(offer.offer).toBe('yes');
  });

  it('adds the IS_CUSTOMER line for a customer holder, and nothing for an account', () => {
    const customer = supplier({ kind: 'CUSTOMER', isSupplier: false, areaName: 'MUSIRI', phone: '9843011223' });
    const offer = buildSupplierNameOffer({ name: 'Velan Agencies', city: 'Erode', mobile: '9843011223', holders: [customer] });
    expect(offer.holder).toEqual({ id: 's1', name: 'Velan Agencies', kind: 'CUSTOMER', areaName: 'MUSIRI', mobile: '9843011223' });
    expect(offer.looksSame).toEqual([
      {
        by: 'CUSTOMER',
        value: 'Velan Agencies',
        code: PARTY_NAME_OFFER_IS_CUSTOMER,
        // User 12-12 (Qt P2-S): the line itself carries the "Also a supplier" words.
        text: '"Velan Agencies" is a customer. Same party? Cancel and use "Also a supplier" on the Customer card: one account.',
      },
    ]);

    const account = supplier({ kind: 'LEDGER', isSupplier: false });
    const plain = buildSupplierNameOffer({ name: 'Velan Agencies', city: 'Erode', mobile: null, holders: [account] });
    expect(plain.holder).toEqual({ id: 's1', name: 'Velan Agencies', kind: 'LEDGER' });
    expect(plain.looksSame).toEqual([]);
    expect(nameExistsParams(plain.holder, 'Velan Agencies')).toEqual({ holderWord: 'account', holder: 'Velan Agencies' });
  });

  it('words the lines from the catalogue once it is loaded', () => {
    setErrorWording(
      [
        {
          code: PARTY_NAME_OFFER_SAME_CITY,
          lang: 'en',
          variant: '',
          title: 't',
          line: 'Same city as {holder}: {city}.',
          todo: 'd',
        },
      ] as never,
      null,
    );
    const offer = buildSupplierNameOffer({ name: 'Velan Agencies', city: 'Erode', mobile: null, holders: [supplier()] });
    expect(offer.looksSame[0].text).toBe('Same city as Velan Agencies: Erode.');
  });

  it('says "phone" for NO_MOBILE on the Supplier card (party=SUPPLIER), the customer words unchanged', () => {
    expect(PARTY_NAME_OFFER_SUPPLIER_VARIANT).toEqual({ party: 'SUPPLIER' });
    // Before the catalogue loads: the supplier fallback line.
    const early = buildSupplierNameOffer({ name: 'Velan Agencies', city: 'Salem', mobile: '123', holders: [supplier()] });
    expect(early.suggestions[1]).toEqual({
      kind: 'MOBILE',
      name: null,
      free: false,
      usable: false,
      reason: PARTY_NAME_OFFER_NO_MOBILE,
      reasonText: 'There is no 10-digit phone to add to the name.',
    });

    // With the catalogue: the supplier offer takes the party=SUPPLIER row, the customer offer
    // the plain row; a code with no supplier row (NO_CITY) keeps its plain row on the supplier.
    setErrorWording(
      [
        {
          code: PARTY_NAME_OFFER_NO_MOBILE,
          variant: '',
          lang: 'en',
          title: 'No mobile',
          line: 'There is no 10-digit mobile to add to the name.',
          todo: 'Type the mobile, or use the area.',
        },
        {
          code: PARTY_NAME_OFFER_NO_MOBILE,
          variant: 'party=SUPPLIER',
          lang: 'en',
          title: 'No phone',
          line: 'There is no 10-digit phone to add to the name.',
          todo: 'Type the Phone, or use the city.',
        },
        {
          code: PARTY_NAME_OFFER_NO_CITY,
          variant: '',
          lang: 'en',
          title: 'No city',
          line: 'Plain no-city line.',
          todo: 'd',
        },
      ],
      'test',
    );
    const supplierOffer = buildSupplierNameOffer({ name: 'Velan Agencies', city: ' ', mobile: null, holders: [supplier()] });
    expect(supplierOffer.suggestions.map((s) => s.reasonText)).toEqual([
      'Plain no-city line.',
      'There is no 10-digit phone to add to the name.',
    ]);
    const customerOffer = buildNameOffer({
      name: 'Sri Murugan Stores',
      areaId: null,
      areaName: 'THOTTIYAM',
      mobile: null,
      holders: [],
    });
    expect(customerOffer.suggestions[1].reasonText).toBe('There is no 10-digit mobile to add to the name.');
  });

  it('the seed catalogue (2026-12-12.2): the Supplier card says phone and "Also a supplier", the Customer card is unchanged', () => {
    const file = JSON.parse(
      readFileSync(resolve(__dirname, '../../../prisma/seed/Error_Messages.json'), 'utf8'),
    ) as { version: string; rows: (Omit<ErrorWordingRow, 'variant' | 'lang'> & { variant?: string; lang?: string })[] };
    expect(file.version >= '2026-12-12.2').toBe(true);
    setErrorWording(
      file.rows.map((r) => ({ ...r, variant: r.variant ?? '', lang: r.lang ?? 'en' })),
      file.version,
    );
    const customerHolder = supplier({ kind: 'CUSTOMER', isSupplier: false, areaName: 'MUSIRI', phone: '9843011223' });
    const onSupplierCard = buildSupplierNameOffer({ name: 'Velan Agencies', city: ' ', mobile: null, holders: [customerHolder] });
    expect(onSupplierCard.suggestions.map((s) => s.reasonText)).toEqual([
      'There is no city to add to the name.',
      'There is no 10-digit phone to add to the name.',
    ]);
    expect(onSupplierCard.looksSame.map((l) => l.text)).toEqual([
      '"Velan Agencies" is a customer. Same party? Cancel and use "Also a supplier" on the Customer card: one account.',
    ]);
    expect(wordingFor({ code: PARTY_NAME_OFFER_NO_MOBILE, ...PARTY_NAME_OFFER_SUPPLIER_VARIANT })).toEqual({
      title: 'No phone',
      line: 'There is no 10-digit phone to add to the name.',
      todo: 'Type the Phone, or use the city.',
    });

    const onCustomerCard = buildNameOffer({
      name: 'Sri Murugan Stores',
      areaId: null,
      areaName: null,
      mobile: '123',
      holders: [],
    });
    expect(onCustomerCard.suggestions.map((s) => s.reasonText)).toEqual([
      'There is no 10-digit mobile to add to the name.',
    ]);
    expect(wordingFor({ code: PARTY_NAME_OFFER_NO_MOBILE })).toEqual({
      title: 'No mobile',
      line: 'There is no 10-digit mobile to add to the name.',
      todo: 'Type the mobile, or use the area.',
    });
  });

  it('knows the ledger-name unique violation (both Prisma shapes), not others', () => {
    expect(isLedgerNameUniqueViolation(Object.assign(new Error('x'), { code: 'P2002', meta: { target: 'uq_led_name_shared' } }))).toBe(true);
    expect(
      isLedgerNameUniqueViolation(
        Object.assign(new Error('x'), {
          code: 'P2010',
          meta: { code: '23505', message: 'Key (led_company_id, lower((led_name)::text))=(…) already exists.' },
        }),
      ),
    ).toBe(true);
    expect(isLedgerNameUniqueViolation(Object.assign(new Error('x'), { code: 'P2002', meta: { target: ['sup_id'] } }))).toBe(false);
    expect(isLedgerNameUniqueViolation(new Error('x'))).toBe(false);
  });
});
