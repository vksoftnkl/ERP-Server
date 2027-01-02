import * as guards from '../posting/sales.guards';
import type { SalesRefusal } from '../posting/types/posting.types';
import { BillLifecycleService } from './bill-lifecycle.service';
import {
  billLineTaxRefusals,
  type BillTaxContext,
  type BillTaxHeader,
  type BillTaxLine,
  type BillTaxReader,
} from './bill-line-tax.rule';

const ITEM = '019c6f6c-be87-7a11-8905-36092c46aa01';
const TN = '33';
const KL = '32';

const line = (o: Partial<BillTaxLine> = {}): BillTaxLine => ({
  lineNo: 1,
  itemId: ITEM,
  taxId: 'gst18',
  taxPerc: 18,
  taxableAmt: 200000,
  cgstAmt: 0,
  sgstAmt: 0,
  igstAmt: 0,
  ...o,
});
const local = (o: Partial<BillTaxLine> = {}) => line({ cgstAmt: 18000, sgstAmt: 18000, ...o });
const inter = (o: Partial<BillTaxLine> = {}) => line({ igstAmt: 36000, ...o });
const head = (o: Partial<BillTaxHeader> = {}): BillTaxHeader => ({
  companyId: 'co',
  branchId: 'br',
  custId: 'cust',
  custGstType: 'UNREGISTERED',
  posStcd: KL,
  docType: 'TAX_INVOICE',
  ...o,
});

interface Facts {
  company?: object;
  custType?: string | null;
  noTaxRates?: string[];
  session?: object | null;
}
const reader = (f: Facts = {}) =>
  ({
    company: {
      findUnique: jest.fn(async () => ({
        compStateCode: TN,
        compGstRegType: 'REGULAR',
        compGstApplicable: true,
        compGstinNo: '33AAAAA0000A1Z5',
        ...f.company,
      })),
    },
    customer: { findFirst: jest.fn(async () => ({ cusGstType: f.custType ?? null })) },
    itemMaster: {
      findMany: jest.fn(async () => [
        { itemId: ITEM, itemNameEn: 'Mixer', itemDefaultTaxId: 'gst18' },
      ]),
    },
    taxRateMaster: {
      findMany: jest.fn(async () => (f.noTaxRates ?? []).map((taxId) => ({ taxId }))),
    },
    tillSession: {
      // the till is of company 'co', branch 'br'
      findFirst: jest.fn(async ({ where }: { where: { tssCompanyId?: string; tssBranchId?: string } }) =>
        where.tssCompanyId === 'co' && where.tssBranchId === 'br' ? (f.session ?? null) : null,
      ),
    },
  }) as unknown as BillTaxReader;

const judge = (
  lines: BillTaxLine[],
  o: { bill?: Partial<BillTaxHeader>; facts?: Facts; context?: BillTaxContext } = {},
): Promise<SalesRefusal[]> =>
  billLineTaxRefusals(reader(o.facts), head(o.bill), lines, o.context);

describe('billLineTaxRefusals', () => {
  describe('refused', () => {
    it('another state, no IGST: the bill of 2,00,000 with tax 0', async () => {
      expect(await judge([line()])).toEqual([
        {
          code: 'SALE_BILL_LINE_TAX_MISSING',
          message: 'Line 1: Mixer has 18% GST, but its IGST is 0.00.',
          field: 'sbiTaxPerc',
          line: 1,
          params: { item: 'Mixer', gst: '18', tax: 'IGST' },
        },
      ]);
    });

    it('the same state, no CGST + SGST', async () => {
      const [r] = await judge([line({ lineNo: 2 })], { bill: { posStcd: TN } });
      expect(r).toMatchObject({ line: 2, params: { tax: 'CGST + SGST' } });
    });

    it('the tax of the other side only', async () => {
      expect(await judge([local()])).toHaveLength(1);
      expect(await judge([inter()], { bill: { posStcd: TN } })).toHaveLength(1);
    });

    it.each([
      ['SGST', { cgstAmt: 18000 }],
      ['CGST', { sgstAmt: 18000 }],
    ])('the same state, only the other half: %s is missing', async (tax, o) => {
      const [r] = await judge([line(o)], { bill: { posStcd: TN } });
      expect(r).toMatchObject({
        message: `Line 1: Mixer has 18% GST, but its ${tax} is 0.00.`,
        params: { tax },
      });
    });

    it('no tax at all while the place of supply is not known', async () => {
      expect(await judge([line()], { bill: { posStcd: null } })).toHaveLength(1);
    });

    it('only the lines at fault, one entry for a line split over lots', async () => {
      const found = await judge([inter(), line({ lineNo: 2 }), line({ lineNo: 2 })]);
      expect(found.map((r) => r.line)).toEqual([2]);
    });

    it('a company marked UNREGISTERED (the default) that has a GSTIN', async () => {
      expect(
        await judge([line()], { facts: { company: { compGstRegType: 'UNREGISTERED' } } }),
      ).toHaveLength(1);
    });
  });

  describe('accepted', () => {
    it('a line with the tax its place of supply calls for', async () => {
      expect(await judge([inter()])).toEqual([]);
      expect(await judge([local()], { bill: { posStcd: TN } })).toEqual([]);
      // the place of supply is not known: either kind of tax will do
      expect(await judge([inter(), local()], { bill: { posStcd: '' } })).toEqual([]);
    });

    it.each([
      ['exempt / nil / zero rated / non-GST (0 %)', { taxPerc: 0 }],
      ['free', { taxableAmt: 0 }],
      ['taken to 0.00 by a discount or a coupon', { taxableAmt: '0.00' }],
      ['a return (negative)', { taxableAmt: -100 }],
      ['too small to carry a paisa', { taxableAmt: 0.02 }],
    ])('a line that is %s', async (_label, o) => {
      expect(await judge([line(o)])).toEqual([]);
      expect(await judge([line(o)], { bill: { posStcd: TN } })).toEqual([]);
    });

    it('a small line whose halves round to 0.00 each, in the same state', async () => {
      // 0.05 x 18 % = 0.009: IGST is 0.01, but CGST and SGST are 0.00 each
      const tiny = line({ taxableAmt: 0.05 });
      expect(await judge([tiny], { bill: { posStcd: TN } })).toEqual([]);
      expect(await judge([tiny])).toHaveLength(1);
    });

    it('a GST of one paisa, which one half takes whole; two paise are two halves', async () => {
      const bill = { posStcd: TN };
      // 0.07 x 18 % = 0.0126: 0.01, split 0.01 + 0.00
      expect(await judge([line({ taxableAmt: 0.07, cgstAmt: 0.01 })], { bill })).toEqual([]);
      // 0.12 x 18 % = 0.0216: 0.02, split 0.01 + 0.01
      expect(await judge([line({ taxableAmt: 0.12, cgstAmt: 0.01 })], { bill })).toHaveLength(1);
    });

    it('halves that differ, or that are not what the % gives: the amounts are not judged', async () => {
      const bill = { posStcd: TN };
      expect(await judge([local({ sgstAmt: 17999.5 })], { bill })).toEqual([]);
      expect(await judge([local({ cgstAmt: 1, sgstAmt: 0.01 })], { bill })).toEqual([]);
    });

    it('a bill of supply', async () => {
      expect(await judge([line()], { bill: { docType: 'BILL_OF_SUPPLY' } })).toEqual([]);
    });

    it.each([
      ['composition', { compGstRegType: 'COMPOSITION' }],
      ['in an SEZ', { compGstRegType: 'SEZ' }],
      ['not under GST', { compGstApplicable: false }],
      ['unregistered', { compGstRegType: 'UNREGISTERED', compGstinNo: null }],
    ])('a company that is %s', async (_label, company) => {
      expect(await judge([line()], { facts: { company } })).toEqual([]);
    });

    it.each(['SEZ', 'SEZ Unit', 'OVERSEAS', 'Overseas'])(
      'a customer of type %s, by the bill or by the master',
      async (type) => {
        expect(await judge([line()], { bill: { custGstType: type } })).toEqual([]);
        expect(
          await judge([line()], { bill: { custGstType: null }, facts: { custType: type } }),
        ).toEqual([]);
      },
    );

    it('a place of supply outside India', async () => {
      expect(await judge([line()], { bill: { posStcd: '96', custId: null } })).toEqual([]);
    });

    it('an item under reverse charge, or whose rate is not TAXABLE', async () => {
      expect(await judge([line()], { facts: { noTaxRates: ['gst18'] } })).toEqual([]);
      // /validate does not know the line's rate: the item's own is read
      expect(
        await judge([line({ taxId: null })], { facts: { noTaxRates: ['gst18'] } }),
      ).toEqual([]);
    });
  });

  describe('an amend', () => {
    const was = (posStcd: string, ...lines: BillTaxLine[]) => ({
      context: { posted: { posStcd, lines } },
    });

    it('an old bill with no tax on the line is amended, the state unchanged', async () => {
      const bill = { posStcd: TN };
      // as the desktop sends it (no line id), and by the id
      expect(await judge([line()], { bill, ...was(TN, line({ sbiId: 'a' })) })).toEqual([]);
      expect(
        await judge([line({ sbiId: 'a' })], { bill, ...was(TN, line({ sbiId: 'a' })) }),
      ).toEqual([]);
      // the same line after the save stored it under a new id
      expect(
        await judge([line({ sbiId: 'new' })], { bill, ...was(TN, line({ sbiId: 'a' })) }),
      ).toEqual([]);
      // another state, on the same side of the border
      expect(await judge([line()], was('29', line({ sbiId: 'a' })))).toEqual([]);
    });

    it('a change of state that loses the tax is refused', async () => {
      expect(await judge([line()], was(TN, local({ sbiId: 'a' })))).toHaveLength(1);
      expect(
        await judge([line()], { bill: { posStcd: TN }, ...was(KL, inter({ sbiId: 'a' })) }),
      ).toHaveLength(1);
      expect(await judge([line()], was(TN, line({ sbiId: 'a' })))).toHaveLength(1);
    });

    it('a line that had one half may keep so, but not lose the other half too', async () => {
      const bill = { posStcd: TN };
      const half = { cgstAmt: 18000 };
      const posted = was(TN, line({ sbiId: 'a', ...half }));
      expect(await judge([line(half)], { bill, ...posted })).toEqual([]);
      expect(await judge([line()], { bill, ...posted })).toHaveLength(1);
    });

    it('a new line without tax on an old bill without tax is refused', async () => {
      const found = await judge(
        [line(), line({ lineNo: 2, itemId: 'other' })],
        was(KL, line({ sbiId: 'a' })),
      );
      expect(found.map((r) => r.line)).toEqual([2]);
    });
  });

  describe('made offline', () => {
    const at = (h: number) => new Date(Date.UTC(2027, 0, 1, h));
    const closed = { tssStatus: 'CLOSED', tssBillingEndedOn: at(10), tssClosedOn: at(11) };
    const arrival = (docTime: Date, arrivedAt: Date) => ({
      arrival: { sessionId: 's', docTime, arrivedAt },
    });

    it('a bill uploaded by a phone is accepted', async () => {
      expect(await judge([line()], { context: { arrival: 'phone' } })).toEqual([]);
    });

    it('a bill made before its till stopped billing and arriving after it is accepted', async () => {
      const facts = { session: closed };
      expect(await judge([line()], { facts, context: arrival(at(9), at(12)) })).toEqual([]);
    });

    it.each([['companyId'], ['branchId']])(
      'a closed till of another %s excuses nothing',
      async (field) => {
        const o = { facts: { session: closed }, context: arrival(at(9), at(12)) };
        expect(await judge([line()], { ...o, bill: { [field]: 'other' } })).toHaveLength(1);
      },
    );

    it.each([
      ['made after the till stopped', closed, at(11), at(12)],
      ['already here while the till was open', closed, at(8), at(9)],
      ['of an open till', { ...closed, tssStatus: 'OPEN', tssBillingEndedOn: null, tssClosedOn: null }, at(9), at(12)],
      ['of no till', null, at(9), at(12)],
    ])('a bill %s is judged', async (_label, session, made, arrived) => {
      expect(
        await judge([line()], { facts: { session }, context: arrival(made, arrived) }),
      ).toHaveLength(1);
    });
  });
});

describe('BillLifecycleService.runGuards', () => {
  afterEach(() => jest.restoreAllMocks());

  const run = async (opts: object, company: object = {}) => {
    jest.spyOn(guards, 'assertAccYearWritable').mockResolvedValue(undefined as never);
    jest.spyOn(guards, 'assertVoucherPartitionExists').mockResolvedValue(undefined as never);
    jest.spyOn(guards, 'loadDayClosed').mockResolvedValue(false as never);
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    svc.guardSources = jest.fn().mockRejectedValue(new Error('stop here'));
    const facts = reader({ company }) as unknown as Record<string, unknown>;
    const empty = { findFirst: jest.fn(async () => null), findMany: jest.fn(async () => []) };
    const tx = new Proxy({}, {
      get: (_t, k) => (k === '$queryRaw' ? jest.fn(async () => []) : (facts[k as string] ?? empty)),
    });
    const g = { refusals: [] as SalesRefusal[], warnings: [], overrides: [] };
    const snap = {
      ...head({ custId: null }),
      branchId: 'b', accYear: '2026-2027', billDate: '2027-01-02', sbId: null,
      salesmanId: [], tenders: [], charges: [], items: [line()], billAmt: 0, taxAmt: 0,
    };
    await (svc as unknown as { runGuards: (...a: unknown[]) => Promise<void> })
      .runGuards(tx, snap, { settings: {}, businessToday: '2027-01-02' }, g, opts)
      .catch(() => undefined);
    return g.refusals.filter((r) => r.code === 'SALE_BILL_LINE_TAX_MISSING').map((r) => r.line);
  };
  const row = {
    sbiId: 'a', sbiLineNo: 1, sbiItemId: ITEM, sbiTaxId: null, sbiTaxPerc: 18, sbiTaxableAmt: 200000,
    sbiCgstAmt: 0, sbiSgstAmt: 0, sbiIgstAmt: 0,
  };

  it('validate and post refuse the line', async () => {
    expect(await run({})).toEqual([1]);
  });

  it('an amend judges it against the bill as posted', async () => {
    expect(await run({ priorItems: [row], priorPosStcd: TN })).toEqual([1]);
    expect(await run({ priorItems: [row], priorPosStcd: KL })).toEqual([]);
  });

  it('a phone’s bill is accepted', async () => {
    expect(await run({ arrival: 'phone' })).toEqual([]);
  });
});
