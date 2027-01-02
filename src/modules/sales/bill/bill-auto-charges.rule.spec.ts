import { Prisma } from '@prisma/client';
import { workOutCharges, type AutoRole, type CalcType } from './bill-auto-charges';
import type { CarrySourceFact } from './bill-auto-charges.reader';
import {
  autoChargeRefusals,
  rolesNotWorked,
  type RuleBill,
  type RuleCharge,
  type RuleLine,
} from './bill-auto-charges.rule';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const MANUAL: RuleBill['calc'] = { freight: 'manual', loading: 'manual' };
const ORDER = 'order-1';
const SRC = 'src-cd';

const ruleLine = (over: Partial<RuleLine> = {}): RuleLine => ({
  lineNo: 1,
  hasFreight: true,
  freightQty: D('12.5'),
  freightAmt: D(50),
  loadQty: D(5),
  loadAmt: D(20),
  unloadQty: D(3),
  unloadAmt: D(12),
  chrgBeforeTax: D(82),
  ...over,
});
const NO_FREIGHT = { freightQty: D(0), freightAmt: D(0) };
const row = (role: AutoRole, amount: number, over: Partial<RuleCharge> = {}): RuleCharge => ({
  role,
  method: 'KG',
  type: 'ADD',
  beforeTax: true,
  taxApl: false,
  taxCode: null,
  amount: D(amount),
  srcCdId: null,
  carryBasis: null,
  ...over,
});
/** 4 bags of 25 kg, 0.50 a kg, 5.00 / 3.00 a bag: 50.00 / 20.00 / 12.00. */
const bill = (over: Partial<RuleBill> = {}): RuleBill => ({
  stamped: true,
  calc: { freight: 'auto', loading: 'auto' },
  on: { FREIGHT: true, LOADING: true, UNLOADING: true },
  header: { FREIGHT: D(50), LOADING: D(20), UNLOADING: D(12) },
  orderIds: new Set([ORDER]),
  lines: [ruleLine()],
  charges: [row('FREIGHT', 50), row('LOADING', 20), row('UNLOADING', 12)],
  ...over,
});
/** The bill with its freight row replaced, at `amount`. */
const freightRow = (over: Partial<RuleCharge>, line: Partial<RuleLine> = NO_FREIGHT, amount = 70) =>
  bill({
    header: { FREIGHT: D(amount), LOADING: D(20), UNLOADING: D(12) },
    lines: [ruleLine(line)],
    charges: [row('FREIGHT', amount, over), row('LOADING', 20), row('UNLOADING', 12)],
  });
const carriedRow = (over: Partial<RuleCharge> = {}) => ({
  srcCdId: SRC,
  carryBasis: 'PRORATA',
  method: 'FIXED',
  ...over,
});
const goodSource: CarrySourceFact = { docType: 'ORDER', docId: ORDER, role: 'FREIGHT', live: true };

/** The stored bill already holds the carried row (made before 23-12-2026), at another amount. */
const HELD: RuleCharge[] = [row('FREIGHT', 1, carriedRow())];

interface JudgeOpts {
  canEditRate?: boolean;
  source?: CarrySourceFact | null;
  storedCharges?: RuleCharge[];
  postedCharges?: RuleCharge[];
}
function judge(b: RuleBill, opts: JudgeOpts = {}) {
  const { skip, carried } = rolesNotWorked(b);
  const expected = workOutCharges({
    companyId: 'co',
    branchId: 'br',
    stamped: b.stamped,
    calc: b.calc,
    on: b.on,
    skip,
    carried,
    postedZero: new Set(),
    custId: null,
    shipAddrId: null,
    km: { ship: null, cust: null, area: 46 },
    lines: b.lines.map((l) => ({
      key: String(l.lineNo),
      sbiId: null,
      itemId: 'rice',
      unitId: 'bag',
      qty: D(4),
    })),
    items: new Map([['rice', { allowFreight: true, allowLoading: true }]]),
    units: new Map([
      ['bag', { uomWeight: D(25), unitUqc: null, baseUqc: null, toBaseFactor: null }],
    ]),
    prices: new Map(),
    bands: [
      { frId: 'b', companyId: null, branchId: null, fromKm: 41, toKm: 60, ratePerKg: D('0.5') },
    ],
    loadRows: [
      {
        ilcId: 'l',
        companyId: null,
        branchId: null,
        fromKg: D(20),
        toKg: D(40),
        load: D(5),
        unload: D(3),
      },
    ],
    kept: null,
    retryGaps: true,
  });
  const source = opts.source === undefined ? goodSource : opts.source;
  return autoChargeRefusals({
    bill: b,
    expected,
    canEditRate: opts.canEditRate ?? false,
    storedCharges: opts.storedCharges ?? HELD,
    postedCharges: opts.postedCharges ?? [],
    sources: source ? new Map([[SRC, source]]) : new Map(),
  });
}
const codes = (b: RuleBill, opts?: Parameters<typeof judge>[1]) =>
  judge(b, opts).map((r) => r.code.replace('SALE_BILL_CHARGE_', ''));

describe('autoChargeRefusals', () => {
  it('passes the bill the work-out gave, and any bill from before R3', () => {
    expect(judge(bill())).toEqual([]);
    expect(
      judge(bill({ stamped: false, header: { FREIGHT: D(1), LOADING: D(2), UNLOADING: D(3) } })),
    ).toEqual([]);
  });

  it('names a changed line figure with its line and both figures', () => {
    const [first] = judge(bill({ lines: [ruleLine({ lineNo: 3, loadQty: D('4.5') })] }));
    expect(first).toMatchObject({
      code: 'SALE_BILL_CHARGE_CHANGED',
      field: 'sbiLoadQty',
      line: 3,
      params: {
        charge: 'Loading',
        expected: '5.000',
        sent: '4.500',
        lineText: ' on line 3',
        line: 3,
      },
    });
  });

  it('is exact to the paisa on the row and the header', () => {
    const out = judge(
      bill({
        header: { FREIGHT: D('50.01'), LOADING: D(20), UNLOADING: D(12) },
        charges: [row('FREIGHT', 50.01), row('LOADING', 20), row('UNLOADING', 12)],
      }),
    );
    expect(out.map((r) => [r.code, r.field])).toEqual([
      ['SALE_BILL_CHARGE_CHANGED', 'cdAmount'],
      ['SALE_BILL_CHARGE_CHANGED', 'sbFreightAmt'],
      ['SALE_BILL_CHARGE_ROW_WRONG', 'charges'],
    ]);
    expect(out[0].params).toMatchObject({ expected: '50.00', sent: '50.01', lineText: '' });
  });

  it('refuses tax flags that do not go together, two rows, and a header that is not the row', () => {
    for (const over of [
      { taxApl: true },
      { taxApl: true, taxCode: 'GST18' },
      { taxCode: 'GST18' },
      { beforeTax: false, taxCode: 'GST18' },
    ]) {
      expect(codes(freightRow(over, {}, 50))).toEqual(['ROW_WRONG']);
      expect(codes({ ...freightRow(over, {}, 50), calc: MANUAL })).toEqual(['ROW_WRONG']);
    }
    expect(codes(bill({ charges: [...bill().charges, row('FREIGHT', 5)] }))).toEqual(['ROW_WRONG']);
    expect(codes(bill({ header: { FREIGHT: D(0), LOADING: D(20), UNLOADING: D(12) } }))).toEqual([
      'CHANGED',
      'ROW_WRONG',
    ]);
  });

  it('refuses a row that is deducted, in every mode; a blank type is the column’s ADD', () => {
    const manual: { freight: CalcType; loading: CalcType } = {
      freight: 'manual',
      loading: 'manual',
    };
    const deduct = freightRow({ type: 'DEDUCT' }, {}, 50);
    expect(codes(deduct)).toEqual(['ROW_WRONG']);
    expect(codes({ ...deduct, calc: manual })).toEqual(['ROW_WRONG']);
    expect(codes(freightRow(carriedRow({ type: 'DEDUCT' })))).toEqual(['ROW_WRONG']);
    expect(codes(freightRow({ type: null }, {}, 50))).toEqual([]);
  });

  it('refuses any figure of a charge whose tick is off', () => {
    const on = { FREIGHT: false, LOADING: true, UNLOADING: true };
    expect(codes(bill({ on }))).toEqual(['ROW_WRONG']);
    const clean = {
      on,
      header: { FREIGHT: D(0), LOADING: D(20), UNLOADING: D(12) },
      lines: [ruleLine(NO_FREIGHT)],
      charges: [row('LOADING', 20), row('UNLOADING', 12)],
    };
    expect(codes(bill(clean))).toEqual([]);
  });

  it('wants the line’s before-tax charges to hold the three', () => {
    expect(judge(bill({ lines: [ruleLine({ chrgBeforeTax: D('81.99') })] }))).toMatchObject([
      { code: 'SALE_BILL_CHARGE_ROW_WRONG', field: 'sbiChrgBeforeTax', line: 1 },
    ]);
  });

  it('a typed row needs the rate right, and its lines at 0', () => {
    const typed = freightRow({ method: 'FIXED' });
    expect(codes(typed)).toEqual(['TYPED_NOT_ALLOWED']);
    expect(codes(typed, { canEditRate: true })).toEqual([]);
    expect(codes(freightRow({ method: 'FIXED' }, {}), { canEditRate: true })).toEqual([
      'ROW_WRONG',
    ]);
  });

  describe('a typed amount without the rate right (owner 22-12)', () => {
    const typed = freightRow({ method: 'FIXED' });
    const stored = (amount: number, over: Partial<RuleCharge> = {}) => ({
      storedCharges: [row('FREIGHT', amount, { method: 'FIXED', ...over })],
    });

    it('passes when the stored bill already holds that typed amount', () => {
      expect(codes(typed, stored(70))).toEqual([]);
    });

    it.each([
      ['another amount', stored(69.99)],
      ['an amount the bill had worked out itself', stored(70, { method: 'KG' })],
      ['another charge’s typed amount', stored(70, { role: 'LOADING' })],
      ['a carried amount', stored(70, { srcCdId: SRC, carryBasis: 'MANUAL' })],
      ['nothing', { storedCharges: [] }],
    ])('is refused when the stored bill holds %s', (_name, opts) => {
      expect(codes(typed, opts)).toEqual(['TYPED_NOT_ALLOWED']);
    });

    it('goes for a MANUAL carried amount too, of the same order row', () => {
      const manual = freightRow(carriedRow({ carryBasis: 'MANUAL' }));
      const was = { srcCdId: SRC, carryBasis: 'MANUAL' };
      expect(codes(manual, stored(70, was))).toEqual([]);
      // Another order row: not a row this bill held, so it may not be carried at all.
      expect(codes(manual, stored(70, { ...was, srcCdId: 'other' }))).toEqual(['ROW_WRONG']);
      expect(codes(manual, stored(70, { ...was, carryBasis: 'PRORATA' }))).toEqual([
        'TYPED_NOT_ALLOWED',
      ]);
    });
  });

  it('a phone bill: ticks but no figures passes in manual mode, and is refused in auto', () => {
    const phone = bill({
      header: { FREIGHT: D(0), LOADING: D(0), UNLOADING: D(0) },
      on: { FREIGHT: true, LOADING: true, UNLOADING: false },
      lines: [
        ruleLine({
          ...NO_FREIGHT,
          loadQty: D(0),
          loadAmt: D(0),
          unloadQty: D(0),
          unloadAmt: D(0),
          chrgBeforeTax: null,
        }),
      ],
      charges: [],
    });
    expect(codes({ ...phone, calc: { freight: 'manual', loading: 'manual' } })).toEqual([]);
    expect(new Set(codes(phone))).toEqual(new Set(['CHANGED']));
  });

  it('manual mode checks the shape only', () => {
    const manual: { freight: CalcType; loading: CalcType } = {
      freight: 'manual',
      loading: 'manual',
    };
    expect(codes({ ...freightRow({ method: 'FIXED' }), calc: manual })).toEqual([]);
    expect(codes({ ...freightRow(carriedRow()), calc: manual }, { source: null })).toEqual([]);
    expect(codes({ ...freightRow({ beforeTax: false }), calc: manual })).toEqual([]);
    expect(codes({ ...freightRow({ taxCode: 'GST18' }), calc: manual })).toEqual(['ROW_WRONG']);
  });

  describe('a charge after tax: the Charge Master’s "Apply Before Tax" is off (owner 01-01-2027)', () => {
    const AFTER = { beforeTax: false };
    const shapes: [string, Partial<RuleCharge>][] = [
      ['without GST', AFTER],
      ['with its own GST', { ...AFTER, taxApl: true, taxCode: 'GST12' }],
      ['with its own GST at its ledger’s rate (no rate named)', { ...AFTER, taxApl: true }],
    ];
    /** Freight after tax; loading + unloading (32.00) stay in the line's before-tax part. */
    const after = (over: Partial<RuleCharge>, chrgBeforeTax: Prisma.Decimal | null = D(32)) =>
      freightRow(over, { chrgBeforeTax }, 50);

    it.each(shapes)('passes %s: worked out, typed, manual', (_name, over) => {
      expect(judge(after(over))).toEqual([]);
      const typed = freightRow(
        { ...over, method: 'FIXED' },
        { ...NO_FREIGHT, chrgBeforeTax: D(32) },
      );
      expect(codes(typed, { canEditRate: true })).toEqual([]);
      expect(codes(typed)).toEqual(['TYPED_NOT_ALLOWED']);
      expect(codes({ ...typed, calc: MANUAL })).toEqual([]);
    });

    it.each(shapes)('a changed figure is refused %s', (_name, over) => {
      const b = after(over);
      expect(
        codes({ ...b, lines: [ruleLine({ freightAmt: D(49), chrgBeforeTax: D(32) })] }),
      ).toEqual(['CHANGED', 'ROW_WRONG']);
      expect(codes(freightRow(over, { chrgBeforeTax: D(32) }, 49))).toEqual([
        'CHANGED',
        'CHANGED',
        'ROW_WRONG',
      ]);
      expect(codes(freightRow({ ...over, type: 'DEDUCT' }, { chrgBeforeTax: D(32) }, 50))).toEqual([
        'ROW_WRONG',
      ]);
    });

    it('the line still holds the charges before tax, and names those only', () => {
      const [refusal, ...more] = judge(after(AFTER, D('31.99')));
      expect(more).toEqual([]);
      expect(refusal).toMatchObject({
        code: 'SALE_BILL_CHARGE_ROW_WRONG',
        field: 'sbiChrgBeforeTax',
        line: 1,
        params: { charge: 'Loading' },
      });
      expect(refusal.message).toMatch(/loading \+ unloading 32\.00/);
    });

    it('with all three after tax the line needs no before-tax charge', () => {
      const all = bill({
        lines: [ruleLine({ chrgBeforeTax: null })],
        charges: bill().charges.map((c) => ({ ...c, beforeTax: false })),
      });
      expect(judge(all)).toEqual([]);
    });
  });

  describe('a row carried from an order', () => {
    it('passes for a user without the rate right, on a bill that already holds it', () => {
      expect(codes(freightRow(carriedRow()))).toEqual([]);
      expect(codes(freightRow(carriedRow()), { storedCharges: [], postedCharges: HELD })).toEqual(
        [],
      );
    });

    it('is no longer taken by a bill that did not hold it (owner 23-12: the order LINES’ rates)', () => {
      const b = freightRow(carriedRow());
      const [refusal, ...more] = judge(b, { storedCharges: [] });
      expect(more).toEqual([]);
      expect(refusal).toMatchObject({
        code: 'SALE_BILL_CHARGE_ROW_WRONG',
        field: 'charges',
        params: { charge: 'Freight' },
      });
      expect(refusal.message).toMatch(/no longer carried from the order/);
      // Held as another charge, as another order row, or at 0.00 (= no row): not held.
      for (const was of [
        row('LOADING', 70, carriedRow()),
        row('FREIGHT', 70, carriedRow({ srcCdId: 'other' })),
        row('FREIGHT', 0, carriedRow()),
        row('FREIGHT', 70, { method: 'FIXED' }),
      ]) {
        expect(codes(b, { storedCharges: [was] })).toEqual(['ROW_WRONG']);
      }
    });

    it('nor in manual mode, for any of the three (live run 23-12, fault 4)', () => {
      const manual = { freight: 'manual', loading: 'manual' } as const;
      for (const role of ['FREIGHT', 'LOADING', 'UNLOADING'] as const) {
        const base = freightRow({ method: 'FIXED' });
        const b: RuleBill = {
          ...base,
          calc: manual,
          charges: base.charges.map((c) => (c.role === role ? { ...c, ...carriedRow() } : c)),
        };
        // A new carried row: refused, as in the other modes.
        const [refusal, ...more] = judge(b, { storedCharges: [] });
        expect(more).toEqual([]);
        expect(refusal).toMatchObject({ code: 'SALE_BILL_CHARGE_ROW_WRONG', field: 'charges' });
        expect(refusal.message).toMatch(/no longer carried from the order/);
        // A bill that already holds that row keeps it: stored (a draft) or as it was POSTED.
        const held = b.charges.filter((c) => c.role === role);
        expect(codes(b, { storedCharges: held })).toEqual([]);
        expect(codes(b, { storedCharges: [], postedCharges: held })).toEqual([]);
        // Held of another order row: not held.
        expect(codes(b, { storedCharges: held.map((c) => ({ ...c, srcCdId: 'other' })) })).toEqual([
          'ROW_WRONG',
        ]);
      }
    });

    it.each([
      ['no such row', null],
      ['a deleted row', { ...goodSource, live: false }],
      ['another role', { ...goodSource, role: 'LOADING' as const }],
      ['another order', { ...goodSource, docId: 'order-2' }],
      ['a row of another kind of document', { ...goodSource, docType: 'INVOICE' }],
    ])('refuses %s as its source', (_name, source) => {
      expect(codes(freightRow(carriedRow()), { source })).toEqual(['ROW_WRONG']);
    });

    it('a source the order has dropped passes on the amend of the bill POSTED with it, no higher', () => {
      const source = { ...goodSource, live: false };
      const posted = (amount: number, over: Partial<RuleCharge> = {}) => ({
        source,
        postedCharges: [row('FREIGHT', amount, carriedRow(over))],
      });
      const b = freightRow(carriedRow());
      expect(codes(b, posted(70))).toEqual([]);
      expect(codes(b, posted(100))).toEqual([]);
      expect(codes(b, posted(69.99))).toEqual(['ROW_WRONG']);
      expect(codes(b, posted(70, { srcCdId: 'other' }))).toEqual(['ROW_WRONG']);
      // Held only by a draft: nothing was ever taken with it.
      expect(codes(b, { source, storedCharges: [row('FREIGHT', 70, carriedRow())] })).toEqual([
        'ROW_WRONG',
      ]);
    });

    it('two of one charge pass when each names its own order row, and only then', () => {
      const two = (over: Partial<RuleCharge>, header = 100) => {
        const b = freightRow(carriedRow());
        return {
          ...b,
          header: { ...b.header, FREIGHT: D(header) },
          charges: [...b.charges, row('FREIGHT', 30, carriedRow(over))],
        };
      };
      const ok = two({ srcCdId: 'src-2' });
      const both = new Map([SRC, 'src-2'].map((id) => [id, goodSource]));
      const why = (b: RuleBill, sources = both) =>
        autoChargeRefusals({
          bill: b,
          expected: {
            items: [],
            freight: { amount: D(0) },
            loading: { amount: D(20) },
            unloading: { amount: D(12) },
          } as never,
          canEditRate: false,
          storedCharges: b.charges.filter((c) => c.srcCdId),
          postedCharges: [],
          sources,
        }).filter((r) => r.params?.charge === 'Freight').length;
      expect(why(ok)).toBe(0);
      // The header must be the two together; both must be this bill's orders'.
      expect(why(two({ srcCdId: 'src-2' }, 70))).toBe(1);
      expect(why(ok, new Map([[SRC, goodSource]]))).toBe(1);
      // The same order row twice, or one carried and one worked out.
      expect(why(two({}))).toBe(1);
      expect(why(two({ srcCdId: null, method: 'KG' }))).toBe(1);
    });

    it('passes an after-tax one it holds, and refuses a line figure for it', () => {
      expect(codes(freightRow(carriedRow({ beforeTax: false })))).toEqual([]);
      expect(codes(freightRow(carriedRow(), {}))).toEqual(['ROW_WRONG']);
    });

    it('MANUAL basis is a typed amount', () => {
      const manual = freightRow(carriedRow({ carryBasis: 'MANUAL' }));
      expect(codes(manual)).toEqual(['TYPED_NOT_ALLOWED']);
      expect(codes(manual, { canEditRate: true })).toEqual([]);
    });
  });
});
