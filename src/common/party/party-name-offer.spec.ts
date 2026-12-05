import { Prisma } from '@prisma/client';
import { setErrorWording } from '../error-wording/error-wording';
import {
  buildNameOffer,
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
