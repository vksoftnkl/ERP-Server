import { Prisma } from '@prisma/client';
import {
  type CalcSource,
  calculate,
  type EmployeeSource,
  type ItemSource,
  type KeptItem,
  type KeptRow,
  type SchemeSource,
  type SourceDoc,
  type SourceLine,
} from './salesman-commission.engine';

const D = (v: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(v);
type Row = SchemeSource['rows'][number];

const emp = (empId: string, e: Partial<EmployeeSource> = {}): EmployeeSource => ({
  empId,
  name: empId,
  branchId: 'B1',
  hasCommission: false,
  commType: null,
  commValue: null,
  ...e,
});
const card = (empId: string, commType: 'PERCENT' | 'AMOUNT', value: number) =>
  emp(empId, { hasCommission: true, commType, commValue: D(value) });

const row = (
  r: Partial<Omit<Row, 'from' | 'to' | 'commission'>> & {
    from?: number;
    to?: number;
    commission: number;
  },
): Row => ({
  groupId: null,
  targetId: null,
  targetName: null,
  unitId: null,
  unitName: null,
  unitFactor: null,
  targetType: 'AMOUNT',
  commType: 'PERCENT',
  ...r,
  from: D(r.from ?? 0),
  to: r.to === undefined ? null : D(r.to),
  commission: D(r.commission),
});
const scheme = (name: string, s: Partial<SchemeSource>): SchemeSource => ({
  schemeId: name,
  name,
  isActive: true,
  from: '2026-10-01',
  to: '2027-03-31',
  createdOn: '2026-10-01',
  basedOn: 'ALL',
  empIds: ['ARUN'],
  groups: [],
  rows: [],
  ...s,
});

let lineNo = 0;
const was = (id: string, k: Partial<KeptItem> = {}): KeptItem => ({ id, sold: { PCS: '1' }, ...k });
const line = (
  l: {
    item?: string;
    qty?: number;
    amount: number;
    cost?: number;
    factor?: number | null;
    unit?: string;
  } & Partial<Pick<SourceLine, 'isFree' | 'isService' | 'soldWithCost' | 'lineId'>>,
): SourceLine => ({
  lineId: `L${++lineNo}`,
  itemId: l.item ?? 'SOAP',
  unitId: l.unit ?? 'PCS',
  isFree: false,
  isService: false,
  ...l,
  factor: l.factor === null ? null : D(l.factor ?? 1),
  qty: D(l.qty ?? 1),
  amount: D(l.amount),
  cost: D(l.cost ?? l.amount),
});
const bill = (
  refno: string,
  date: string,
  salesmen: string[],
  lines: SourceLine[],
  d: Partial<SourceDoc> = {},
): SourceDoc => ({
  docType: 'BILL',
  docId: refno,
  accYear: '2026-2027',
  refno,
  date,
  branchId: 'B1',
  revision: 1,
  kind: 'SALE',
  live: true,
  salesmen,
  ruleDate: date,
  billId: null,
  lines,
  ...d,
});
const back = (
  refno: string,
  date: string,
  salesmen: string[],
  lines: SourceLine[],
  d: Partial<SourceDoc> = {},
) => bill(refno, date, salesmen, lines, { docType: 'RETURN', kind: 'RETURN', ...d });

const item = (i: Partial<ItemSource> = {}): ItemSource => ({
  name: 'x',
  brandId: null,
  sectionId: null,
  groupId: null,
  ...i,
});
const run = (
  s: Partial<Omit<CalcSource, 'employees' | 'items'>> & {
    emps?: EmployeeSource[];
    items?: Record<string, ItemSource>;
  },
) =>
  calculate({
    docs: [],
    schemes: [],
    kept: [],
    paidRates: [],
    returnedBills: new Map(),
    broughtFwd: new Map(),
    ...s,
    employees: new Map((s.emps ?? [emp('ARUN')]).map((e) => [e.empId, e])),
    items: new Map(Object.entries(s.items ?? { SOAP: item() })),
  });

/** The figures of one salesman as text. */
const of = (r: ReturnType<typeof calculate>, empId = 'ARUN') => {
  const e = r.salesmen.find((s) => s.empId === empId);
  if (!e) throw new Error(`${empId} is not in the answer`);
  const f = (v: Prisma.Decimal) => v.toFixed(2);
  return {
    bills: e.billCount,
    sales: f(e.sales),
    returns: f(e.returns),
    earlier: f(e.earlier),
    commission: f(e.commission),
    payable: f(e.payable),
    carry: f(e.carry),
    rules: e.rules.map((x) =>
      `${x.ruleKind} ${x.targetName ?? ''}: ${f(x.commission)}`.replace(' :', ':'),
    ),
  };
};
const billsOf = (r: ReturnType<typeof calculate>, empId = 'ARUN') =>
  Object.fromEntries(
    r.salesmen
      .find((s) => s.empId === empId)!
      .rules.flatMap((x) =>
        x.docs.map((d) => [`${x.ruleKind} ${d.refno}`, d.commission.toFixed(2)]),
      ),
  );

const ALL = [
  row({ to: 50000, commission: 1 }),
  row({ from: 50000, to: 100000, commission: 1.5 }),
  row({ from: 100000, commission: 2 }),
];
const OIL = {
  targetId: 'OIL',
  targetName: 'OIL 1 L',
  unitId: 'PCS',
  unitName: 'PCS',
  unitFactor: D(1),
  targetType: 'QTY',
  commType: 'AMOUNT',
} as const;
const OIL_ROWS = [
  row({ ...OIL, to: 100, commission: 1 }),
  row({ ...OIL, from: 100, commission: 1.5 }),
];
const RICE = scheme('RICE', {
  basedOn: 'ITEM',
  groups: [{ groupId: 'G1', name: 'RICE BAGS', targetQty: D(40), commission: D(500) }],
  rows: [
    row({
      groupId: 'G1',
      targetId: 'RICE',
      targetName: 'RICE 25',
      unitId: 'BAG',
      unitName: 'BAG',
      unitFactor: D(25),
      targetType: null,
      commType: null,
      commission: 0,
    }),
  ],
});

describe('the sample month of the plan (4.9)', () => {
  const schemes = [
    scheme('ALL', { rows: ALL, empIds: ['ARUN', 'BALA'] }),
    scheme('OIL', { basedOn: 'ITEM', rows: OIL_ROWS, empIds: ['ARUN', 'BALA'] }),
    { ...RICE, empIds: ['ARUN', 'BALA'] },
    scheme('SOAP', {
      basedOn: 'BRAND',
      empIds: ['BALA'],
      rows: [row({ targetId: 'BR', targetName: 'ZT', targetType: 'PROFIT', commission: 5 })],
    }),
  ];
  const items = { SOAP: item(), OIL: item(), RICE: item(), ZTSOAP: item({ brandId: 'BR' }) };
  const oil = (qty: number, amount: number) => line({ item: 'OIL', qty, amount });
  const rice = (qty: number, amount: number) =>
    line({ item: 'RICE', unit: 'BAG', factor: 25, qty, amount });
  const emps = [
    emp('ARUN'),
    emp('BALA'),
    emp('X'),
    card('CHITRA', 'AMOUNT', 10),
    card('DEVI', 'PERCENT', 1),
    card('ESWARI', 'PERCENT', 1),
  ];

  it('ARUN: 2,170.00 on a crossed slab, 157.50 on oil, 500.00 for the bags', () => {
    const docs = [
      bill('D7/00901', '2026-11-30', ['ARUN'], [line({ amount: 3100 })], { kind: 'LATE' }),
      bill('D1/00412', '2026-12-02', ['ARUN'], [line({ amount: 18500 })]),
      bill('D1/00455', '2026-12-06', ['ARUN'], [line({ amount: 24000 }), oil(60, 8400)]),
      bill('D4/00188', '2026-12-09', ['ARUN', 'X'], [line({ amount: 31000 }), rice(30, 37500)]),
      bill('D1/00561', '2026-12-14', ['ARUN'], [line({ amount: 22400 }), rice(28, 35000)]),
      bill('D1/00602', '2026-12-18', ['ARUN'], [line({ amount: 16800 })]),
      bill('D1/00620', '2026-12-20', ['ARUN'], [oil(50, 7000)]),
      bill('D1/00655', '2026-12-22', ['ARUN'], [line({ amount: 14200 })]),
      back('CR/00031', '2026-12-27', ['ARUN'], [line({ amount: 6000 })]),
      back('CR/00033', '2026-12-28', ['ARUN'], [oil(5, 700)]),
    ];
    const r = run({ docs, schemes, items, emps });

    expect(of(r)).toEqual({
      bills: 8,
      sales: '180550.00',
      returns: '-6700.00',
      earlier: '3100.00',
      commission: '2827.50',
      payable: '2827.50',
      carry: '0.00',
      rules: ['ALL: 2170.00', 'ITEM OIL 1 L: 157.50', 'MANUAL RICE BAGS: 500.00'],
    });
    // Picture 5: the bills add up to the rule, the fixed 500.00 by the bags of each.
    expect(billsOf(r)).toMatchObject({
      'ALL D7/00901': '62.00',
      'ALL D4/00188': '310.00',
      'ALL CR/00031': '-120.00',
      'MANUAL D4/00188': '174.42',
      'MANUAL D1/00561': '325.58',
      'ITEM CR/00033': '-7.50',
    });
  });

  it('BALA: 444.00 + 40.00 + 90.00 on profit, bags below the target', () => {
    const docs = [
      bill(
        '1',
        '2026-12-02',
        ['BALA'],
        [
          line({ amount: 45600 }),
          oil(40, 5600),
          rice(15, 18750),
          line({ item: 'ZTSOAP', amount: 8000, cost: 6200 }),
        ],
      ),
      back('2', '2026-12-03', ['BALA'], [line({ amount: 1200 })]),
    ];
    expect(of(run({ docs, schemes, items, emps }), 'BALA')).toMatchObject({
      commission: '574.00',
      rules: ['ALL: 444.00', 'ITEM OIL 1 L: 40.00', 'MANUAL RICE BAGS: 0.00', 'BRAND ZT: 90.00'],
    });
  });

  it('CHITRA: 10.00 a bill, 23 bills, one fully returned', () => {
    const docs = Array.from({ length: 23 }, (_, i) =>
      bill(`B${i}`, '2026-12-05', ['CHITRA'], [line({ lineId: `C${i}`, amount: 100 })]),
    );
    const ret = back('R', '2026-12-09', ['CHITRA'], [line({ amount: 100 })], {
      billId: 'B4',
      ruleDate: '2026-12-05',
    });
    const returnedBills = new Map([
      [
        'B4',
        {
          billId: 'B4',
          salesmen: ['CHITRA'],
          date: '2026-12-05',
          lines: docs[4].lines,
          returned: new Map([['C4', { own: D(1), other: D(0) }]]),
          taken: [],
          keptCardQty: new Map(),
        },
      ],
    ]);
    const r = run({ docs: [...docs, ret], schemes, items, emps, returnedBills });
    expect(of(r, 'CHITRA')).toMatchObject({ bills: 23, commission: '220.00' });
    expect(billsOf(r, 'CHITRA')).toMatchObject({ 'CARD R': '-10.00' });
  });

  it('DEVI: more came back than was sold, so nothing is paid and 80.00 goes on; ESWARI: 520.00 less 35.00', () => {
    const docs = [
      bill('1', '2026-12-02', ['DEVI'], [line({ amount: 38000 })]),
      back('2', '2026-12-03', ['DEVI'], [line({ amount: 46000 })]),
      bill('3', '2026-12-02', ['ESWARI'], [line({ amount: 54500 })]),
      back('4', '2026-12-03', ['ESWARI'], [line({ amount: 2500 })]),
    ];
    const r = run({ docs, schemes, items, emps, broughtFwd: new Map([['ESWARI', D(-35)]]) });
    expect(of(r, 'DEVI')).toMatchObject({ commission: '-80.00', payable: '0.00', carry: '-80.00' });
    expect(of(r, 'ESWARI')).toMatchObject({
      commission: '520.00',
      payable: '485.00',
      carry: '0.00',
    });
  });
});

describe('which rule takes the goods', () => {
  const kinds = [
    ['ITEM', { targetId: 'SOAP', unitId: 'PCS', unitFactor: D(1) }],
    ['BRAND', { targetId: 'BR' }],
    ['SECTION', { targetId: 'SE' }],
    ['GROUP', { targetId: 'GR' }],
    ['ALL', {}],
  ] as const;
  const items = { SOAP: item({ brandId: 'BR', sectionId: 'SE', groupId: 'GR' }) };
  const docs = [bill('1', '2026-12-02', ['ARUN'], [line({ amount: 1000 })])];
  const all = kinds.map(([basedOn, t], i) =>
    scheme(basedOn, { basedOn, rows: [row({ ...t, commission: i + 1 })] }),
  );

  it.each(kinds.map(([kind], i) => [kind, i] as const))(
    '%s wins over all that is less exact',
    (kind, i) => {
      const r = run({
        docs,
        items,
        schemes: all.slice(i).reverse(),
        emps: [card('ARUN', 'PERCENT', 9)],
      });
      expect(r.salesmen[0].rules).toHaveLength(1);
      expect(r.salesmen[0].rules[0]).toMatchObject({ ruleKind: kind });
      expect(of(r).commission).toBe(`${(i + 1) * 10}.00`);
      expect(r.clashes).toEqual([]);
    },
  );

  it('the card takes what no scheme of that day and that salesman takes', () => {
    const over = [
      scheme('A', { rows: ALL, to: '2026-12-01' }),
      scheme('B', { rows: ALL, empIds: ['X'] }),
    ];
    expect(of(run({ docs, schemes: over, emps: [card('ARUN', 'PERCENT', 9)] })).rules).toEqual([
      'CARD: 90.00',
    ]);
  });

  it('a clash goes to the later scheme and is said', () => {
    const r = run({
      docs,
      schemes: [
        scheme('OLD', { rows: [row({ commission: 1 })] }),
        scheme('NEW', { from: '2026-12-01', rows: [row({ commission: 3 })] }),
      ],
    });
    expect(of(r).commission).toBe('30.00');
    expect(r.clashes).toEqual(['NEW and OLD']);
  });

  it('a return counts under the rule of the day of its bill', () => {
    const r = run({
      docs: [
        back('R', '2026-12-05', ['ARUN'], [line({ amount: 100 })], { ruleDate: '2026-11-20' }),
      ],
      schemes: [
        scheme('NOV', { to: '2026-11-30', rows: [row({ commission: 1 })] }),
        scheme('DEC', { from: '2026-12-01', rows: [row({ commission: 5 })] }),
      ],
    });
    expect(of(r)).toMatchObject({ commission: '-1.00', carry: '-1.00' });
  });
});

describe('slab and rate', () => {
  const earns = (amount: number, rows: Row[], l: Partial<Parameters<typeof line>[0]> = {}) =>
    of(
      run({
        docs: [bill('1', '2026-12-02', ['ARUN'], [line({ amount, ...l })])],
        schemes: [scheme('S', { rows })],
      }),
    ).commission;

  it.each([
    [49999.99, '500.00'],
    [50000, '750.00'],
    [100000, '2000.00'],
    [100000.5, '2000.01'],
  ])('%s: the rate of its slab on all of it', (amount, expected) => {
    expect(earns(amount, ALL)).toBe(expected);
  });

  it('below the first Start: nothing', () => {
    expect(earns(900, [row({ from: 1000, commission: 5 })])).toBe('0.00');
  });

  it('a fixed amount for Amount and Profit targets is paid once, whatever the number of bills', () => {
    const fixed = (targetType: 'AMOUNT' | 'PROFIT', from: number) => {
      const docs = ['1', '2', '3'].map((n) =>
        bill(n, '2026-12-02', ['ARUN'], [line({ amount: 1000, cost: 800 })]),
      );
      return run({
        docs,
        schemes: [
          scheme('S', { rows: [row({ from, targetType, commType: 'AMOUNT', commission: 100 })] }),
        ],
      });
    };
    expect(of(fixed('AMOUNT', 3000)).commission).toBe('100.00');
    expect(of(fixed('AMOUNT', 3001)).commission).toBe('0.00');
    expect(of(fixed('PROFIT', 600)).commission).toBe('100.00');
    expect(billsOf(fixed('AMOUNT', 0))).toEqual({
      'ALL 1': '33.33',
      'ALL 2': '33.34',
      'ALL 3': '33.33',
    });
  });

  it('a fixed amount is not paid, and not taken back, on a month below zero', () => {
    const docs = [back('R', '2026-12-02', ['ARUN'], [line({ amount: 500 })])];
    expect(
      of(
        run({
          docs,
          schemes: [scheme('S', { rows: [row({ commType: 'AMOUNT', commission: 100 })] })],
        }),
      ).commission,
    ).toBe('0.00');
  });

  it('Qty with a percentage: the slab by qty, the rate on the amount', () => {
    const rows = [
      row({ targetType: 'QTY', to: 10, commission: 1 }),
      row({ targetType: 'QTY', from: 10, commission: 2 }),
    ];
    expect(earns(500, rows, { qty: 10 })).toBe('10.00');
  });

  it('counts an item in the unit of its row: 2 boxes of 12 and 6 pieces are 30 pieces, or 2.5 boxes', () => {
    const docs = [
      bill(
        '1',
        '2026-12-02',
        ['ARUN'],
        [
          line({ item: 'OIL', unit: 'BOX', factor: 12, qty: 2, amount: 240 }),
          line({ item: 'OIL', qty: 6, amount: 60 }),
        ],
      ),
    ];
    const qty = (unitId: string, factor: number) =>
      run({
        docs,
        items: { OIL: item() },
        schemes: [
          scheme('S', {
            basedOn: 'ITEM',
            rows: [row({ ...OIL, unitId, unitFactor: D(factor), commission: 1 })],
          }),
        ],
      }).salesmen[0].rules[0].qty.toString();
    expect(qty('PCS', 1)).toBe('30');
    expect(qty('BOX', 12)).toBe('2.5');
  });
});

describe('equal shares', () => {
  it('three salesmen: a third each, and 3 × a third of 1,00,000.00 reaches the slab', () => {
    const three = ['ARUN', 'BALA', 'CHITRA'];
    const docs = ['1', '2', '3'].map((n) =>
      bill(n, '2026-12-02', three, [line({ amount: 100000 })]),
    );
    const r = run({
      docs,
      schemes: [scheme('S', { rows: ALL, empIds: three })],
      emps: three.map((e) => emp(e)),
    });
    for (const e of three)
      expect(of(r, e)).toMatchObject({ sales: '100000.00', commission: '2000.00' });
    expect(billsOf(r)).toEqual({ 'ALL 1': '666.67', 'ALL 2': '666.66', 'ALL 3': '666.67' });
  });

  it('a salesman outside the scheme still takes his share, by his card', () => {
    const r = run({
      docs: [bill('1', '2026-12-02', ['ARUN', 'BALA'], [line({ amount: 1000 })])],
      schemes: [scheme('S', { rows: [row({ commission: 2 })] })],
      emps: [emp('ARUN'), card('BALA', 'AMOUNT', 15)],
    });
    expect(of(r).commission).toBe('10.00');
    expect(of(r, 'BALA')).toMatchObject({
      sales: '500.00',
      commission: '7.50',
      rules: ['CARD: 7.50'],
    });
  });
});

describe('free goods, cost, and what is left out', () => {
  const profit = [scheme('P', { rows: [row({ targetType: 'PROFIT', commission: 10 })] })];

  it('free goods: no qty, but their cost lowers the profit', () => {
    const docs = [
      bill(
        '1',
        '2026-12-02',
        ['ARUN'],
        [line({ amount: 100, cost: 60 }), line({ amount: 0, cost: 20, isFree: true, qty: 1 })],
      ),
    ];
    expect(of(run({ docs, schemes: profit })).commission).toBe('2.00');
    const byQty = run({
      docs,
      schemes: [
        scheme('Q', { rows: [row({ targetType: 'QTY', commType: 'AMOUNT', commission: 1 })] }),
      ],
    });
    expect(of(byQty).commission).toBe('1.00');
  });

  it('a stock line without cost earns nothing on profit and is listed; a service does earn', () => {
    const docs = [
      bill(
        '1',
        '2026-12-02',
        ['ARUN'],
        [line({ amount: 100, cost: 0 }), line({ amount: 50, cost: 0, isService: true })],
      ),
    ];
    const r = run({ docs, schemes: profit });
    expect(of(r).commission).toBe('5.00');
    expect(r.leftOut).toMatchObject([
      { kind: 'NO_COST', docId: '1', empIds: ['ARUN'], value: D(100) },
    ]);
    // Goods sold with a cost that did not come back (a rate difference): all of it is lost profit.
    const claim = [
      back('R', '2026-12-02', ['ARUN'], [line({ amount: 100, cost: 0, soldWithCost: true })]),
    ];
    expect(of(run({ docs: claim, schemes: profit })).commission).toBe('-10.00');
  });

  it('a unit without a size, a card without a value, a salesman who is not there', () => {
    const qty = [
      scheme('Q', { rows: [row({ targetType: 'QTY', commType: 'AMOUNT', commission: 1 })] }),
    ];
    expect(
      run({
        docs: [bill('1', '2026-12-02', ['ARUN'], [line({ amount: 100, factor: null })])],
        schemes: qty,
      }).leftOut,
    ).toMatchObject([{ kind: 'NO_FACTOR' }]);
    const r = run({
      docs: [bill('1', '2026-12-02', ['ARUN', 'GONE'], [line({ amount: 100 })])],
      emps: [emp('ARUN', { hasCommission: true })],
    });
    expect(of(r)).toMatchObject({ sales: '50.00', commission: '0.00' });
    expect(r.leftOut.map((l) => [l.kind, l.value.toString()])).toEqual([
      ['NO_SALESMAN', '50'],
      ['NO_RATE', '100'],
    ]);
  });

  it('no commission on the card: the sales are shown, at 0, and nothing is listed', () => {
    const r = run({ docs: [bill('1', '2026-12-02', ['ARUN'], [line({ amount: 100 })])] });
    expect(of(r)).toMatchObject({ bills: 1, sales: '100.00', commission: '0.00' });
    expect(r.leftOut).toEqual([]);
  });
});

describe('after an approval', () => {
  const schemes = [scheme('S', { rows: ALL })];
  const kept = (k: Partial<KeptRow>): KeptRow => ({
    docId: '1',
    empId: 'ARUN',
    schemeId: 'S',
    schemeName: 'S',
    ruleKind: 'ALL',
    targetId: null,
    targetName: null,
    targetType: 'AMOUNT',
    unitName: null,
    commType: 'PERCENT',
    rate: D(1),
    salesmenCount: 1,
    value: D(1000),
    qty: D(1),
    amount: D(1000),
    profit: D(0),
    noCost: D(0),
    commission: D(k.amount ?? 1000)
      .times(k.rate ?? 1)
      .dividedBy(100),
    monthId: 'NOV',
    paidOn: '2026-11-30',
    refno: 'BILL/1',
    branchId: 'B1',
    kind: 'SALE',
    items: [was('SOAP')],
    ...k,
  });
  const changed = (salesmen: string[], amount: number) =>
    bill('1', '2026-11-10', salesmen, [line({ amount })], { kind: 'CHANGE', revision: 2 });

  it('a changed bill brings the difference, at the rate it was paid at', () => {
    const docs = [
      changed(['ARUN'], 1600),
      bill('2', '2026-12-02', ['ARUN'], [line({ amount: 60000 })]),
    ];
    const r = run({ docs, schemes, kept: [kept({})] });
    expect(of(r)).toMatchObject({
      bills: 1,
      sales: '60000.00',
      earlier: '600.00',
      commission: '906.00',
    });
    expect(billsOf(r)).toEqual({ 'ALL 1': '6.00', 'ALL 2': '900.00' });
  });

  it('a cancelled bill gives everything back; with nothing else it is carried on', () => {
    const docs = [bill('1', '2026-11-10', ['ARUN'], [], { kind: 'CANCEL', live: false })];
    expect(of(run({ docs, schemes, kept: [kept({})] }))).toMatchObject({
      bills: 0,
      earlier: '-1000.00',
      commission: '-10.00',
      payable: '0.00',
      carry: '-10.00',
    });
  });

  it('a changed salesman: off the one, on the other', () => {
    const r = run({
      docs: [changed(['BALA'], 1000)],
      schemes: [scheme('S', { rows: ALL, empIds: ['ARUN', 'BALA'] })],
      kept: [kept({})],
      emps: [emp('ARUN'), emp('BALA')],
    });
    expect(of(r).commission).toBe('-10.00');
    expect(of(r, 'BALA').commission).toBe('10.00');
  });

  it('a change that changes nothing: a salesman with only that is not in the month', () => {
    const noCost = bill('1', '2026-11-10', ['ARUN'], [line({ amount: 1000, cost: 0 })], {
      kind: 'CHANGE',
      revision: 2,
    });
    const profit = [scheme('S', { rows: [row({ targetType: 'PROFIT', commission: 5 })] })];
    const r = run({ docs: [noCost], schemes: profit, kept: [kept({ targetType: 'PROFIT' })] });
    expect(r).toMatchObject({ salesmen: [], leftOut: [] });
  });

  it('a change that changes nothing beside a bill, or a brought minus: listed, with its new revision', () => {
    const quiet = changed(['ARUN'], 1000);
    const sale = bill('2', '2026-12-02', ['ARUN'], [line({ amount: 500 })]);
    const back2 = back('3', '2026-12-03', ['ARUN'], [line({ amount: 500 })]);
    const beside = run({ docs: [quiet, sale, back2], schemes, kept: [kept({})] });
    // A month that adds up to nothing is still a month with papers.
    expect(of(beside)).toMatchObject({ bills: 1, commission: '0.00', payable: '0.00' });
    expect(beside.salesmen[0].rules.map((x) => x.docs)).toMatchObject([
      [{ kind: 'SALE' }, { kind: 'RETURN' }],
      [{ kind: 'CHANGE', revision: 2, commission: D(0) }],
    ]);
    const carried = run({
      docs: [quiet],
      schemes,
      kept: [kept({})],
      broughtFwd: new Map([['ARUN', D(-35)]]),
    });
    expect(of(carried).carry).toBe('-35.00');
    expect(carried.salesmen[0].rules[0].docs).toHaveLength(1);
  });

  it('corrections with figures stay, also when they make up for each other or earn nothing', () => {
    const second = bill('2', '2026-11-11', ['ARUN'], [line({ amount: 900 })], { kind: 'CHANGE' });
    const r = run({
      docs: [changed(['ARUN'], 1100), second],
      schemes,
      kept: [kept({}), kept({ docId: '2' })],
    });
    expect(of(r)).toMatchObject({ earlier: '0.00', commission: '0.00' });
    expect(r.salesmen[0].rules[0].docs).toHaveLength(2);
    const onlyProfit = run({
      docs: [changed(['ARUN'], 1000)],
      schemes,
      kept: [kept({ profit: D(-50) })],
    });
    expect(onlyProfit.salesmen).toHaveLength(1);
  });

  describe('a paper saved again with nothing that counts changed keeps its rules and adds nothing', () => {
    const paper = (d: Partial<SourceDoc> = {}, amount = 1000) => ({
      ...changed(['ARUN'], amount),
      sameLines: true,
      ...d,
    });
    const emps = [card('ARUN', 'PERCENT', 1), card('BALA', 'PERCENT', 1)];
    const one = (s: SchemeSource[], d = paper(), k: Partial<KeptRow> = {}) =>
      run({ docs: [d], schemes: s, kept: [kept({ rate: D(10), ...k })], emps });
    const ten = { rows: [row({ commission: 10 })] };

    it.each([
      ['stopped', [scheme('S', { ...ten, isActive: false })]],
      ['re-dated', [scheme('S', { ...ten, from: '2026-12-01' })]],
      ['without him', [scheme('S', { ...ten, empIds: ['BALA'] })]],
      ['gone', []],
      [
        'joined by an item scheme',
        [scheme('S', ten), scheme('T', { basedOn: 'ITEM', rows: OIL_ROWS })],
      ],
    ])('scheme %s', (_, s) => {
      expect(one(s)).toMatchObject({ salesmen: [], leftOut: [] });
    });

    it('another cost price is no change', () => {
      expect(one([scheme('S', ten)], paper(), { profit: D(400) }).salesmen).toEqual([]);
    });

    it('but it is a change when the lines, the salesmen or the amount kept are others', () => {
      const s = [scheme('S', { ...ten, empIds: ['ARUN', 'BALA'] })];
      const two = one(s, paper({ salesmen: ['ARUN', 'BALA'] }));
      expect([of(two).commission, of(two, 'BALA').commission]).toEqual(['-50.00', '50.00']);
      // The lines that came after the approval: only 1,000 of 1,600 was kept.
      expect(of(one(s, paper({}, 1600))).commission).toBe('60.00');
      // The scheme is gone, and the goods stay under it: nothing is taken back.
      expect(one([], paper({ sameLines: false })).salesmen).toEqual([]);
    });

    it.each([
      ['stopped', { isActive: false }],
      ['re-dated', { from: '2026-12-01' }],
      ['without him', { empIds: ['BALA'] }],
    ])('a real change, the scheme %s: the new bill still earns by it', (_, s) => {
      const r = one([scheme('S', { ...ten, ...s })], paper({ sameLines: false }, 1200));
      expect(of(r)).toMatchObject({
        earlier: '200.00',
        commission: '20.00',
        rules: ['ALL: 20.00'],
      });
    });

    it('a stopped scheme takes no other paper', () => {
      const other = bill('2', '2026-12-02', ['ARUN'], [line({ amount: 500 })]);
      const r = run({
        docs: [paper(), other],
        schemes: [scheme('S', { ...ten, isActive: false })],
        kept: [kept({ rate: D(10) })],
        emps,
      });
      expect(billsOf(r)).toMatchObject({ 'CARD 2': '5.00' });
    });
  });

  it('a fixed amount: papers of an approved month neither reach the target nor share it', () => {
    const once = [
      scheme('S', { rows: [row({ from: 100000, commType: 'AMOUNT', commission: 500 })] }),
    ];
    const late = bill('1', '2026-11-10', ['ARUN'], [line({ amount: 100000 })], { kind: 'LATE' });
    const sale = (amount: number) => bill('2', '2026-12-02', ['ARUN'], [line({ amount })]);
    expect(of(run({ docs: [late], schemes: once }))).toMatchObject({
      earlier: '100000.00',
      commission: '0.00',
    });
    expect(of(run({ docs: [late, sale(99999)], schemes: once })).commission).toBe('0.00');
    expect(billsOf(run({ docs: [late, sale(100000)], schemes: once }))).toEqual({
      'ALL 1': '0.00',
      'ALL 2': '500.00',
    });
    // A cancelled October bill does not take the target of December away.
    const gone = bill('1', '2026-11-10', ['ARUN'], [], { kind: 'CANCEL', live: false });
    const r = run({
      docs: [gone, sale(100000)],
      schemes: once,
      kept: [kept({ commType: 'AMOUNT', rate: D(500) })],
    });
    expect(of(r).commission).toBe('500.00');
  });

  it('what has no cost is neither cost nor profit, also when it is taken back', () => {
    const lines = [line({ amount: 1000, cost: 600 }), line({ amount: 1000, cost: 0 })];
    const total = (r: ReturnType<typeof calculate>) =>
      [r.salesmen[0].rules[0]].map((x) => [x.amount, x.profit, x.noCost].map(String))[0];
    const now = run({ docs: [bill('1', '2026-12-01', ['ARUN'], lines)], schemes });
    expect(total(now)).toEqual(['2000', '400', '1000']);
    const gone = bill('1', '2026-11-10', ['ARUN'], [], { kind: 'CANCEL', live: false });
    const k = kept({ value: D(2000), amount: D(2000), profit: D(400), noCost: D(1000) });
    expect(total(run({ docs: [gone], schemes, kept: [k] }))).toEqual(['-2000', '-400', '-1000']);
  });

  describe('a paper of an approved month: exactly the rupees paid come back, the rest at the rate paid', () => {
    // November: 1,00,000 paid at 2 %. December: its own slab is 1 %.
    const slabs = [scheme('S', { rows: ALL, empIds: ['ARUN', 'BALA'] })];
    const paid = (k: Partial<KeptRow> = {}) =>
      kept({ value: D(100000), amount: D(100000), rate: D(2), commission: D(2000), ...k });
    const own = bill('2', '2026-12-02', ['ARUN'], [line({ amount: 40000 })]);
    const gone = bill('1', '2026-11-10', ['ARUN'], [], { kind: 'CANCEL', live: false });
    const rest = (r: ReturnType<typeof calculate>, empId = 'ARUN') =>
      r.salesmen
        .find((s) => s.empId === empId)!
        .rules.map((x) => [x.isCorrection, x.rate.toString(), x.commission.toFixed(2)]);

    it.each([
      ['cancelled', gone, '-2000.00'],
      ['amended to 1,10,000', changed(['ARUN'], 110000), '200.00'],
      ['amended to 40,000', changed(['ARUN'], 40000), '-1200.00'],
    ])('%s', (_, doc, commission) => {
      const r = run({ docs: [doc, own], schemes: slabs, kept: [paid()] });
      expect(rest(r)).toEqual([
        [false, '1', '400.00'],
        [true, '2', commission],
      ]);
    });

    it('two salesmen: each his own half; moved to another one: his rate of that month, else as a late bill', () => {
      const half = { salesmenCount: 2, amount: D(50000), commission: D(1000) };
      const two = [paid(half), paid({ ...half, empId: 'BALA' })];
      const emps = [emp('ARUN'), emp('BALA')];
      const off = run({ docs: [gone], schemes: slabs, kept: two, emps });
      expect([rest(off), rest(off, 'BALA')]).toEqual([
        [[true, '2', '-1000.00']],
        [[true, '2', '-1000.00']],
      ]);
      const moved = { docs: [changed(['BALA'], 100000)], schemes: slabs, kept: [paid()], emps };
      const known = run({ ...moved, paidRates: [paid({ empId: 'BALA', rate: D(1.5) })] });
      expect([rest(known), rest(known, 'BALA')]).toEqual([
        [[true, '2', '-2000.00']],
        [[true, '1.5', '1500.00']],
      ]);
      expect(rest(run({ ...moved, docs: [changed(['BALA'], 60000)] }), 'BALA')).toEqual([
        [false, '1.5', '900.00'],
      ]);
    });

    it('amended in two later months, then cancelled: nothing left, nothing twice', () => {
      const first = paid({ value: D(10000), amount: D(10000), commission: D(200), monthId: 'DEC' });
      const down = run({
        docs: [changed(['ARUN'], 40000)],
        schemes: slabs,
        kept: [paid(), first],
      });
      expect(rest(down)).toEqual([[true, '2', '-1400.00']]);
      const second = paid({ value: D(-70000), amount: D(-70000), commission: D(-1400) });
      const all = run({ docs: [gone], schemes: slabs, kept: [paid(), first, second] });
      expect(of(all)).toMatchObject({ earlier: '-40000.00', commission: '-800.00' });
    });

    it('an odd paisa of the spread comes back as well', () => {
      const r = run({ docs: [gone], schemes: slabs, kept: [paid({ commission: D(2000.01) })] });
      expect(of(r).commission).toBe('-2000.01');
    });

    it('a fixed amount once paid stays paid', () => {
      const fix = paid({ commType: 'AMOUNT', rate: D(500), commission: D(333.33) });
      const r = run({ docs: [gone], schemes: [], kept: [fix] });
      expect(of(r)).toMatchObject({ earlier: '-100000.00', commission: '0.00' });
    });

    it('a scheme made after the approval does not take the paper', () => {
      const newer = scheme('T', {
        basedOn: 'ITEM',
        createdOn: '2026-12-05',
        rows: [row({ targetId: 'SOAP', unitId: 'PCS', commission: 7 })],
      });
      const r = run({
        docs: [changed(['ARUN'], 110000)],
        schemes: [...slabs, newer],
        kept: [paid()],
      });
      expect(rest(r)).toEqual([[true, '2', '200.00']]);
    });
  });

  describe('a return of a paid bill: back at the rate that was paid, no slab of this month moves', () => {
    // November: bill B of 1,00,000 at 2 %. December: its own slab is 1 %.
    const slabs = [scheme('S', { rows: ALL, empIds: ['ARUN', 'BALA'] })];
    const paid = (k: Partial<KeptRow> = {}) =>
      kept({
        docId: 'B',
        value: D(100000),
        amount: D(100000),
        rate: D(2),
        commission: D(2000),
        ...k,
      });
    const own = bill('2', '2026-12-02', ['ARUN'], [line({ amount: 60000 })]);
    const ret = (id: string, amount: number, d: Partial<SourceDoc> = {}) =>
      back(id, '2026-12-05', ['ARUN'], [line({ amount })], {
        billId: 'B',
        ruleDate: '2026-11-05',
        ...d,
      });
    const rest = (r: ReturnType<typeof calculate>, empId = 'ARUN') =>
      r.salesmen
        .find((s) => s.empId === empId)!
        .rules.map((x) => [x.isCorrection, x.rate.toString(), x.commission.toFixed(2)]);

    it.each([
      ['all of it', [100000], '-2000.00'],
      ['30,000', [30000], '-600.00'],
      ['twice', [30000, 20000], '-1000.00'],
    ])('%s', (_, amounts, commission) => {
      const docs = [own, ...amounts.map((a, i) => ret(`R${i}`, a))];
      const r = run({ docs, schemes: slabs, kept: [paid()] });
      expect(rest(r)).toEqual([
        [false, '1.5', '900.00'],
        [true, '2', commission],
      ]);
      expect(of(r).returns).toBe(`-${amounts.reduce((a, b) => a + b, 0)}.00`);
    });

    it('two salesmen; a scheme stopped since; one made since', () => {
      const half = { salesmenCount: 2, amount: D(50000), commission: D(1000) };
      const newer = scheme('T', {
        basedOn: 'ITEM',
        createdOn: '2026-12-05',
        rows: [row({ targetId: 'SOAP', unitId: 'PCS', commission: 7 })],
      });
      const stopped = scheme('S', { rows: ALL, empIds: ['ARUN', 'BALA'], isActive: false });
      const r = run({
        docs: [ret('R', 30000, { salesmen: ['ARUN', 'BALA'] })],
        schemes: [stopped, newer],
        kept: [paid(half), paid({ ...half, empId: 'BALA', rate: D(1) })],
        emps: [emp('ARUN'), emp('BALA')],
      });
      expect([rest(r), rest(r, 'BALA')]).toEqual([
        [[true, '2', '-300.00']],
        [[true, '1', '-150.00']],
      ]);
    });

    it('the bill cancelled as well: in total what was paid, nothing twice', () => {
      const gone = bill('B', '2026-11-05', ['ARUN'], [], { kind: 'CANCEL', live: false });
      const same = [gone, ret('R', 30000, { isBillGone: true })];
      expect(rest(run({ docs: same, schemes: slabs, kept: [paid()] }))).toEqual([
        [true, '2', '-2000.00'],
      ]);
      // The return was in an approved month already: its 600 come back, the bill takes 2,000.
      const taken = paid({ docId: 'R', value: D(-30000), amount: D(-30000), commission: D(-600) });
      const later = [gone, ret('R', 30000, { kind: 'CHANGE', sameLines: true, isBillGone: true })];
      expect(rest(run({ docs: later, schemes: slabs, kept: [paid(), taken] }))).toEqual([
        [true, '2', '-1400.00'],
      ]);
    });

    it('the return cancelled later gives back what it took', () => {
      const taken = paid({ docId: 'R', value: D(-30000), amount: D(-30000), commission: D(-600) });
      const off = ret('R', 30000, { kind: 'CANCEL', live: false });
      const r = run({ docs: [off], schemes: slabs, kept: [paid(), taken] });
      expect(rest(r)).toEqual([[true, '2', '600.00']]);
    });

    it('a fixed amount stays paid, and the target of this month does not lose the goods', () => {
      const fixed = scheme('F', {
        rows: [row({ commType: 'AMOUNT', from: 50000, commission: 500 })],
      });
      const old = paid({ schemeId: 'F', commType: 'AMOUNT', rate: D(500), commission: D(500) });
      const r = run({ docs: [own, ret('R', 100000)], schemes: [fixed], kept: [old] });
      expect(rest(r)).toEqual([
        [false, '500', '500.00'],
        [true, '500', '0.00'],
      ]);
    });

    it('rupees a bill of the card go back once, as much as was paid', () => {
      const lines = [line({ lineId: 'a', amount: 100 })];
      const b = {
        billId: 'B',
        salesmen: ['ARUN'],
        date: '2026-11-05',
        lines,
        returned: new Map([['a', { own: D(1), other: D(0) }]]),
        taken: [],
        keptCardQty: new Map<string, Prisma.Decimal>(),
      };
      const old = paid({
        schemeId: null,
        ruleKind: 'CARD',
        targetType: null,
        commType: 'AMOUNT',
        qty: D(1),
        amount: D(100),
        rate: D(10),
        commission: D(10),
      });
      const r = run({
        docs: [ret('R', 100)],
        kept: [old],
        emps: [card('ARUN', 'AMOUNT', 25)],
        returnedBills: new Map([['B', b]]),
      });
      expect(rest(r)).toEqual([[true, '10', '-10.00']]);
    });

    it('a return of a bill of this month, and one without a bill, go by the slab of the month', () => {
      const r = run({
        docs: [own, ret('R', 15000, { billId: '2' }), ret('Q', 5000, { billId: null })],
        schemes: slabs,
        kept: [paid()],
      });
      expect(rest(r)).toEqual([[false, '1', '400.00']]);
    });
  });

  describe('goods stay under the rule they were paid by, whatever became of the item card and the schemes', () => {
    // November: 1,00,000 of SOAP, then of brand X, at 2 %. Card 1 %. Today the slab of X is 3 % from 0.
    const onX = (d: Partial<SchemeSource> = {}) =>
      scheme('S', {
        basedOn: 'BRAND',
        rows: [row({ targetId: 'X', targetName: 'X', commission: 3 })],
        ...d,
      });
    const paid = (k: Partial<KeptRow> = {}) =>
      kept({
        docId: 'B',
        ruleKind: 'BRAND',
        targetId: 'X',
        targetName: 'X',
        value: D(100000),
        amount: D(100000),
        rate: D(2),
        commission: D(2000),
        ...k,
      });
    const emps = [card('ARUN', 'PERCENT', 1)];
    const ret = back('R', '2026-12-05', ['ARUN'], [line({ amount: 100000 })], {
      billId: 'B',
      ruleDate: '2026-11-05',
    });
    const amended = bill('B', '2026-11-05', ['ARUN'], [line({ amount: 100100 })], {
      kind: 'CHANGE',
      revision: 2,
    });
    const rows = (r: ReturnType<typeof calculate>) =>
      r.salesmen[0].rules.map((x) => [
        x.isCorrection,
        x.ruleKind,
        x.targetName,
        x.commission.toFixed(2),
      ]);
    const older = scheme('OLD', {
      basedOn: 'ITEM',
      rows: [row({ targetId: 'SOAP', unitId: 'PCS', commission: 5 })],
    });

    it.each<[string, SchemeSource[], ItemSource]>([
      ['nothing changed', [onX()], item({ brandId: 'X' })],
      ['the item has another brand', [onX()], item({ brandId: 'Y' })],
      [
        'another brand, with a scheme',
        [onX(), onX({ schemeId: 'T', rows: [row({ targetId: 'Y', commission: 9 })] })],
        item({ brandId: 'Y' }),
      ],
      [
        'the row of the scheme is for Y now',
        [onX({ rows: [row({ targetId: 'Y', commission: 9 })] })],
        item({ brandId: 'X' }),
      ],
      ['he was put on an older item scheme', [onX(), older], item({ brandId: 'X' })],
      ['the scheme is deleted', [], item({ brandId: 'X' })],
      ['the scheme is stopped', [onX({ isActive: false })], item({ brandId: 'X' })],
    ])('%s', (_, schemes, now) => {
      const go = (doc: SourceDoc) =>
        rows(run({ docs: [doc], schemes, emps, kept: [paid()], items: { SOAP: now } }));
      expect(go(ret)).toEqual([[true, 'BRAND', 'X', '-2000.00']]);
      expect(go(amended)).toEqual([[true, 'BRAND', 'X', '2.00']]);
    });

    it('the section or the item group changed; the item is gone', () => {
      for (const kind of ['SECTION', 'GROUP'] as const) {
        const was = paid({ ruleKind: kind, targetName: 'OLD NAME' });
        const s = onX({ basedOn: kind });
        const now = item({ sectionId: 'Y', groupId: 'Y' });
        for (const items of [{ SOAP: now }, {}] as Record<string, ItemSource>[]) {
          expect(rows(run({ docs: [ret], schemes: [s], emps, kept: [was], items }))).toEqual([
            [true, kind, 'OLD NAME', '-2000.00'],
          ]);
        }
      }
    });

    it('the slab of this month does not move', () => {
      const own = bill('2', '2026-12-02', ['ARUN'], [line({ amount: 60000 })]);
      const slabs = scheme('S', { rows: ALL });
      const r = run({ docs: [own, ret], schemes: [slabs], emps, kept: [paid()] });
      expect(rows(r)).toEqual([
        [true, 'BRAND', 'X', '-2000.00'],
        [false, 'ALL', null, '900.00'],
      ]);
    });

    it('the card at 10.00 a bill, the item under a scheme brand since', () => {
      const was = paid({
        schemeId: null,
        ruleKind: 'CARD',
        targetId: null,
        targetName: null,
        targetType: null,
        commType: 'AMOUNT',
        qty: D(1),
        rate: D(10),
        commission: D(10),
      });
      const b = {
        billId: 'B',
        salesmen: ['ARUN'],
        date: '2026-11-05',
        lines: [line({ lineId: 'a', amount: 100000 })],
        returned: new Map([['a', { own: D(1), other: D(0) }]]),
        taken: [],
        keptCardQty: new Map<string, Prisma.Decimal>(),
      };
      const r = run({
        docs: [ret],
        schemes: [onX()],
        emps: [card('ARUN', 'AMOUNT', 25)],
        kept: [was],
        items: { SOAP: item({ brandId: 'X' }) },
        returnedBills: new Map([['B', b]]),
      });
      expect(rows(r)).toEqual([[true, 'CARD', null, '-10.00']]);
    });

    it('two items of one bill, paid under two rules, alike today', () => {
      const docs = [
        back(
          'R',
          '2026-12-05',
          ['ARUN'],
          [line({ amount: 1000 }), line({ item: 'OIL', amount: 1000 })],
          { billId: 'B', ruleDate: '2026-11-05' },
        ),
      ];
      const both = [
        paid(),
        paid({ targetId: 'Z', targetName: 'Z', rate: D(5), items: [was('OIL')] }),
      ];
      const r = run({
        docs,
        schemes: [onX()],
        emps,
        kept: both,
        items: { SOAP: item(), OIL: item() },
      });
      expect(rows(r)).toEqual([
        [true, 'BRAND', 'X', '-20.00'],
        [true, 'BRAND', 'Z', '-50.00'],
      ]);
    });

    it('rupees a box, sold in boxes and pieces: one row, in boxes; the scheme is gone', () => {
      const row1 = paid({
        ruleKind: 'ITEM',
        targetId: 'SOAP',
        targetName: 'SOAP',
        targetType: 'QTY',
        unitName: 'BOX',
        commType: 'AMOUNT',
        rate: D(6),
        qty: D(3),
        commission: D(18),
        items: [was('SOAP', { unit: 'BOX', size: '12' })],
      });
      const lines = [
        line({ unit: 'BOX', factor: 12, qty: 1, amount: 120 }),
        line({ unit: 'PCS', qty: 6, amount: 60 }),
      ];
      const docs = [
        back('R', '2026-12-05', ['ARUN'], lines, { billId: 'B', ruleDate: '2026-11-05' }),
      ];
      const r = run({ docs, emps, kept: [row1] });
      expect(rows(r)).toEqual([[true, 'ITEM', 'SOAP', '-9.00']]);
      expect(r.salesmen[0].rules[0].qty.toString()).toBe('-1.5');
    });

    describe('the unit, the qty and the cost are those of the approval too', () => {
      const OF_B = { billId: 'B', ruleDate: '2026-11-05' };
      const total = (docs: SourceDoc[], keptRows: KeptRow[], more = {}) =>
        rows(run({ docs, emps, kept: keptRows, ...more })).map((x) => x[3]);
      const change = (lines: SourceLine[]) =>
        bill('B', '2026-11-05', ['ARUN'], lines, { kind: 'CHANGE', revision: 2 });
      const byQty = (items: KeptItem[], qty: number, rate: number, k: Partial<KeptRow> = {}) =>
        paid({
          ruleKind: 'ITEM',
          targetId: 'SOAP',
          targetName: 'SOAP',
          targetType: 'QTY',
          commType: 'AMOUNT',
          unitName: 'BOX',
          value: D(1000),
          amount: D(1000),
          rate: D(rate),
          qty: D(qty),
          commission: D(qty * rate),
          items,
          ...k,
        });
      const cardRow = paid({
        schemeId: null,
        ruleKind: 'CARD',
        targetId: null,
        targetName: null,
        targetType: null,
        rate: D(1),
        qty: D(1),
        value: D(100),
        amount: D(100),
        commission: D(1),
        items: [was('PEN')],
      });

      it('5.00 a BOX of 10, 120 PCS; the BOX is 12 now', () => {
        const k = [byQty([was('SOAP', { unit: 'BOX', size: '10', qty: '120' })], 12, 5), cardRow];
        const pcs = line({ qty: 120, amount: 1000 });
        const pen = (amount: number) => line({ item: 'PEN', amount });
        expect(total([back('R', '2026-12-05', ['ARUN'], [pcs], OF_B)], k)).toEqual(['-60.00']);
        expect(total([change([pcs, pen(200)])], k)).toEqual(['1.00']);
      });

      it('1.00 a PCS, sold as 1 BOX of 10 without a size on the line; the BOX is 12 now', () => {
        const k = [byQty([was('SOAP', { sold: { BOX: '10' }, qty: '10' })], 10, 1), cardRow];
        const box = line({ unit: 'BOX', factor: 12, amount: 1000 });
        expect(total([back('R', '2026-12-05', ['ARUN'], [box], OF_B)], k)).toEqual(['-10.00']);
        expect(total([change([box, line({ item: 'PEN', amount: 200 })])], k)).toEqual(['1.00']);
      });

      it('one row with an item that has a unit and one that has none', () => {
        const items = [
          was('SOAP', { unit: 'BOX', size: '10', qty: '20' }),
          was('OIL', { qty: '3' }),
        ];
        const k = [byQty(items, 5, 2)];
        const lines = [line({ qty: 20, amount: 500 }), line({ item: 'OIL', qty: 3, amount: 500 })];
        expect(total([back('R', '2026-12-05', ['ARUN'], lines, OF_B)], k)).toEqual(['-10.00']);
        const part = [line({ item: 'OIL', qty: 1, amount: 100 })];
        expect(total([back('R', '2026-12-05', ['ARUN'], part, OF_B)], k)).toEqual(['-2.00']);
      });

      describe('5 % of the profit', () => {
        const profit = (cost: string | null, p: number, k: Partial<KeptRow> = {}) =>
          paid({
            targetType: 'PROFIT',
            rate: D(5),
            value: D(1000),
            amount: D(1000),
            qty: D(10),
            profit: D(p),
            noCost: D(cost === null ? 1000 : 0),
            commission: D(p).times(0.05),
            items: [was('SOAP', { qty: '10', cost })],
            ...k,
          });
        const soap = (cost: number, more = {}) => line({ qty: 10, amount: 1000, cost, ...more });
        const pen = line({ item: 'PEN', amount: 200 });

        it('saved again at the stock cost of today: the goods keep their cost', () => {
          expect(total([change([soap(900), pen])], [profit('600', 400), cardRow])).toEqual([
            '1.00',
          ]);
        });
        it('two more of them: at the cost of the others', () => {
          const twelve = line({ qty: 12, amount: 1200, cost: 5 });
          expect(total([change([twelve])], [profit('600', 400)])).toEqual(['4.00']);
        });
        it('sold without a cost, nothing paid; the stock has one now', () => {
          const k = [profit(null, 0)];
          const r = back('R', '2026-12-05', ['ARUN'], [soap(700)], OF_B);
          expect(total([r], k)).toEqual(['0.00']);
          expect(total([change([soap(700), pen])], [...k, cardRow])).toEqual(['1.00']);
        });
        it('a service that is a stock item now', () => {
          expect(total([change([soap(0), pen])], [profit('0', 1000), cardRow])).toEqual(['1.00']);
        });
        it('goods that did not go back into the stock take back the whole price', () => {
          const lost = back('R', '2026-12-05', ['ARUN'], [soap(0, { soldWithCost: true })], OF_B);
          expect(total([lost], [profit('600', 400)])).toEqual(['-50.00']);
        });
      });

      describe('10 % of the profit, one item on lines with and without a cost', () => {
        const ten = scheme('T', { rows: [row({ targetType: 'PROFIT', commission: 10 })] });
        const pen = (amount: number, cost: number) => line({ item: 'PEN', amount, cost });
        const l = (amount: number, cost: number, more = {}) =>
          line({ qty: 10, amount, cost, ...more });
        /** Paid in November, and what came after it at the stock cost of today. */
        const after = (
          sold: SourceLine[],
          next: SourceDoc[],
          earlier: SourceDoc[] = [],
          billNow: SourceLine[] = [],
        ) => {
          const first = [bill('B', '2026-11-05', ['ARUN'], sold), ...earlier];
          const nov = run({ docs: first, schemes: [ten], returnedBills: noBill() });
          const keptRows = nov.salesmen[0].rules.flatMap((x) =>
            x.docs.map((d) => ({ ...kept({}), ...x, ...d, items: d.items ?? [] })),
          );
          const taken = keptRows
            .filter((k) => k.docType === 'RETURN')
            .map(({ docId, items }) => ({ docId, items }));
          const r = run({
            docs: next,
            schemes: [ten],
            kept: keptRows.filter(
              (k) => k.docType === 'BILL' || next.some((d) => d.docId === k.docId),
            ),
            returnedBills: noBill(taken, billNow),
          });
          const sum = (x: typeof r) => x.salesmen[0]?.commission.toFixed(2) ?? '0.00';
          return [sum(nov), sum(r)];
        };
        const noBill = (
          taken: { docId: string; items: KeptItem[] }[] = [],
          lines: SourceLine[] = [],
        ) =>
          new Map([
            [
              'B',
              {
                billId: 'B',
                salesmen: ['ARUN'],
                date: '2026-11-05',
                lines,
                returned: new Map(),
                taken,
                keptCardQty: new Map(),
              },
            ],
          ]);
        const ret = (id: string, lines: SourceLine[], d = {}) =>
          back(id, '2026-12-05', ['ARUN'], lines, { ...OF_B, ...d });
        const both = () => [l(1000, 600), l(1000, 0)];

        it('one of the lines back: what was paid for that line', () => {
          const costed = l(1000, 600, { soldWithCost: true });
          const bare = l(1000, 0, { soldWithCost: false });
          const go = (...docs: SourceDoc[]) => after(both(), docs, [], both())[1];
          expect(go(ret('R', [costed]))).toBe('-40.00');
          expect(go(ret('R', [bare]))).toBe('0.00');
          expect(go(ret('R1', [bare]), ret('R2', [costed]))).toBe('-40.00');
          expect(go(ret('R', [l(500, 300, { qty: 5, soldWithCost: true })]))).toBe('-20.00');
          // The costed line cut to 5 pieces, the other as it was: 5 x 40 of profit less.
          expect(go(change([l(500, 350, { qty: 5 }), l(1000, 0)]))).toBe('-20.00');
          // The one without a cost gone: nothing was paid for it. The bill does not show any more which line it was.
          expect(go(change([l(1000, 700)]))).toBe('-20.00');
        });
        it('saved again with both at 700', () => {
          expect(after(both(), [ret('R', [l(1000, 700), l(1000, 700)])])).toEqual([
            '40.00',
            '-40.00',
          ]);
          const now = [l(1000, 700), l(1000, 700)];
          expect(after(both(), [change(now)])).toEqual(['40.00', '0.00']);
          expect(after(both(), [change([...now, pen(100, 60)])])).toEqual(['40.00', '4.00']);
        });
        it('at two prices, all together: exactly what was paid', () => {
          const sold = [l(1000, 600), l(3000, 0)];
          const now = [l(1000, 700), l(3000, 700)];
          expect(after(sold, [ret('R', now)])).toEqual(['40.00', '-40.00']);
          expect(after(sold, [change(now)])).toEqual(['40.00', '0.00']);
          expect(after(sold, [ret('R1', [now[1]]), ret('R2', [now[0]])])).toEqual([
            '40.00',
            '-40.00',
          ]);
        });
        it('without any cost; and with free goods that have one', () => {
          expect(after([l(1000, 0)], [ret('R', [l(1000, 700)])])).toEqual(['0.00', '0.00']);
          const free = (cost: number) => l(0, cost, { isFree: true, qty: 2 });
          const sold = [l(1000, 600), free(120), l(1000, 0)];
          const now = [l(1000, 700), free(140), l(1000, 700)];
          expect(after(sold, [ret('R', now)])).toEqual(['28.00', '-28.00']);
          expect(after(sold, [change(now)])).toEqual(['28.00', '0.00']);
        });
        it('a unit without a size: by the amount', () => {
          const x = (cost: number) => l(1000, cost, { factor: null });
          expect(after([x(600)], [ret('R', [x(700)])])).toEqual(['40.00', '-40.00']);
        });
        it('a price cut and then the goods themselves: never more than was paid', () => {
          const cut = ret('R1', [l(1000, 0, { soldWithCost: true })]);
          expect(after([l(1000, 600)], [cut])).toEqual(['40.00', '-40.00']);
          expect(after([l(1000, 600)], [cut, ret('R2', [l(1000, 600)])])).toEqual([
            '40.00',
            '-40.00',
          ]);
          const small = ret('R1', [l(100, 0, { soldWithCost: true })]);
          const half = ret('R2', [l(450, 300, { qty: 5 })]);
          expect(after([l(1000, 600)], [small, half])).toEqual(['40.00', '-25.00']);
        });
        it('half was given back in November already', () => {
          const r1 = back('R1', '2026-11-20', ['ARUN'], [l(500, 300, { qty: 5 })], OF_B);
          expect(after([l(1000, 600)], [ret('R2', [l(1000, 600)])], [r1])).toEqual([
            '20.00',
            '-20.00',
          ]);
        });
        it('sold at a loss: no more is given than was taken', () => {
          const cut = ret('R', [l(1000, 1200, { qty: 12 })]);
          expect(after([l(1000, 1200)], [cut])).toEqual(['-20.00', '20.00']);
        });
        it('the bill was changed to 12 since, then all 12 came back', () => {
          const twelve = l(1200, 840, { qty: 12 });
          expect(after([l(1000, 600)], [change([twelve]), ret('R', [twelve])])).toEqual([
            '40.00',
            '-40.00',
          ]);
        });
      });

      describe('5.00 a BOX of 10, 10 boxes, paid 50.00; the BOX is 12 now', () => {
        const box = [
          byQty(
            [
              was('SOAP', {
                unit: 'BOX',
                size: '10',
                sold: { BOX: '10', PCS: '1' },
                qty: '100',
                amount: '1000',
                cost: '600',
              }),
            ],
            10,
            5,
          ),
        ];
        const ret = (id: string, qty: number, unit = 'PCS') =>
          back(
            id,
            '2026-12-05',
            ['ARUN'],
            [line({ unit, factor: unit === 'BOX' ? 12 : 1, qty, amount: qty })],
            OF_B,
          );
        it.each<[string, SourceDoc[], string]>([
          ['120 pieces', [ret('R1', 120)], '-50.00'],
          ['60 and 60 pieces', [ret('R1', 60), ret('R2', 60)], '-50.00'],
          ['5 boxes and 60 pieces', [ret('R1', 5, 'BOX'), ret('R2', 60)], '-50.00'],
          ['60 pieces', [ret('R1', 60)], '-30.00'],
          ['10 boxes', [ret('R1', 10, 'BOX')], '-50.00'],
        ])('%s back', (_, docs, sum) => {
          expect(total(docs, box)).toEqual([sum]);
        });
        it('60 in an approved month, 60 now', () => {
          const taken = [
            { docId: 'R1', items: [was('SOAP', { qty: '60', amount: '60', cost: '60' })] },
          ];
          const b = {
            billId: 'B',
            salesmen: ['ARUN'],
            date: '2026-11-05',
            lines: [],
            returned: new Map(),
            taken,
            keptCardQty: new Map(),
          };
          const returnedBills = new Map([['B', b]]);
          expect(total([ret('R2', 60)], box, { returnedBills })).toEqual(['-20.00']);
        });
        it('the BOX is called CASE now, and the bill goes to a salesman who was paid 7.00 a BOX', () => {
          const paidRates = [{ ...box[0], empId: 'BALA', rate: D(7) }];
          const s = scheme('S', {
            basedOn: 'ITEM',
            empIds: ['ARUN', 'BALA'],
            rows: [
              row({
                targetId: 'SOAP',
                targetType: 'QTY',
                commType: 'AMOUNT',
                unitId: 'BOX',
                unitName: 'CASE',
                unitFactor: D(12),
                commission: 9,
              }),
            ],
          });
          const moved = bill(
            'B',
            '2026-11-05',
            ['BALA'],
            [line({ unit: 'BOX', factor: 12, qty: 10, amount: 1000 })],
            { kind: 'CHANGE', revision: 2 },
          );
          const r = run({
            docs: [moved],
            schemes: [s],
            emps: [emp('ARUN'), emp('BALA')],
            kept: box,
            paidRates,
          });
          expect(of(r, 'BALA').commission).toBe('70.00');
        });
      });

      it('a paid bill that was kept without its items is named', () => {
        const ret = back('R', '2026-12-05', ['ARUN'], [line({ amount: 100 })], OF_B);
        const go = (k: KeptRow) => run({ docs: [ret], emps, kept: [k] }).withoutItems;
        expect(go(paid({ items: [] }))).toEqual([
          { refno: 'BILL/1', branchId: 'B1', empIds: ['ARUN'] },
        ]);
        expect(go(paid({ items: [], kind: 'CHANGE' }))).toEqual([]);
        expect(go(paid())).toEqual([]);
      });

      it('the card at 10.00 a bill, part returned at the old size of the BOX', () => {
        const k = [
          paid({
            ...cardRow,
            commType: 'AMOUNT',
            rate: D(10),
            commission: D(10),
            items: [was('SOAP', { sold: { BOX: '10' } })],
          }),
        ];
        const settle = (own: number, other: number) =>
          total([back('R', '2026-12-05', ['ARUN'], [line({ amount: 100 })], OF_B)], k, {
            returnedBills: new Map([
              [
                'B',
                {
                  billId: 'B',
                  salesmen: ['ARUN'],
                  date: '2026-11-05',
                  lines: [line({ lineId: 'a', unit: 'BOX', factor: 12, qty: 2, amount: 100 })],
                  returned: new Map([['a', { own: D(own), other: D(other) }]]),
                  taken: [],
                  keptCardQty: new Map(),
                },
              ],
            ]),
          });
        expect(settle(2, 0)).toEqual(['-10.00']);
        expect(settle(1, 10)).toEqual(['-10.00']);
        expect(settle(1, 9)).toEqual(['0.00']);
      });

      it('nothing was paid by the card; the card has a tick without a rate now: no remark', () => {
        const none = paid({ ...cardRow, commType: null, rate: D(0), commission: D(0) });
        const ticked = [{ ...emp('ARUN'), hasCommission: true }];
        const r = run({
          docs: [change([line({ item: 'PEN', amount: 200 })])],
          emps: ticked,
          kept: [none],
        });
        expect(r.leftOut).toEqual([]);
      });
    });

    it('an item that is new on the paid bill is looked up; the kept row names its items', () => {
      const docs = [
        bill(
          'B',
          '2026-11-05',
          ['ARUN'],
          [line({ amount: 100000 }), line({ item: 'PEN', amount: 1000 })],
          { kind: 'CHANGE', revision: 2 },
        ),
      ];
      const items = { SOAP: item({ brandId: 'Y' }), PEN: item({ brandId: 'X' }) };
      const r = run({ docs, schemes: [onX()], emps, kept: [paid()], items });
      // PEN is of brand X, and X was paid 2 % in the month of the bill.
      expect(rows(r)).toEqual([[true, 'BRAND', 'X', '20.00']]);
      expect(r.salesmen[0].rules[0].docs[0]).toMatchObject({
        items: [
          { id: 'SOAP', sold: { PCS: '1' }, qty: '1', amount: '100000', cost: '100000' },
          { id: 'PEN', sold: { PCS: '1' }, qty: '1', amount: '1000', cost: '1000' },
        ],
      });
      // Added up by the reader, one of the two boxes without a size.
      const added: SourceLine = {
        ...line({ amount: 100 }),
        goods: [
          ['SOAP', 'BOX', '12', '2', '40', '30'],
          ['SOAP', 'PCS', '1', '3', '10', '4'],
          ['PEN', 'BOX', '0', '1', '50', '5'],
        ],
      };
      const one = run({ docs: [bill('N', '2026-12-05', ['ARUN'], [added])], emps, items });
      expect(one.salesmen[0].rules[0].docs[0].items).toEqual([
        { id: 'SOAP', sold: { BOX: '12', PCS: '1' }, qty: '27', amount: '50', cost: '34' },
        { id: 'PEN', sold: {}, amount: '50', cost: '5' },
      ]);
    });
  });

  it('another item for the same amount: noted under its rule, so a later change of the item card does not matter', () => {
    const swapped = bill('1', '2026-11-10', ['ARUN'], [line({ item: 'OIL', amount: 1000 })], {
      kind: 'CHANGE',
      revision: 2,
    });
    const r = run({ docs: [swapped], schemes, kept: [kept({ profit: D(1000) })] });
    expect(r.salesmen[0].rules[0].docs[0]).toMatchObject({ items: [{ id: 'OIL' }], revision: 2 });
    expect(of(r).commission).toBe('0.00');
  });

  it('a late bill and its return in the same month: neither counts for the fixed amount', () => {
    const fixed = scheme('F', {
      rows: [row({ commType: 'AMOUNT', from: 50000, commission: 500 })],
    });
    const docs = [
      bill('1', '2026-12-02', ['ARUN'], [line({ amount: 55000 })]),
      bill('L', '2026-11-20', ['ARUN'], [line({ amount: 10000 })], { kind: 'LATE' }),
      back('R', '2026-12-05', ['ARUN'], [line({ amount: 10000 })], {
        billId: 'L',
        ruleDate: '2026-11-20',
      }),
    ];
    expect(of(run({ docs, schemes: [fixed] })).commission).toBe('500.00');
  });

  it('kept twice: only what is not taken yet', () => {
    const r = run({
      docs: [changed(['ARUN'], 1700)],
      schemes,
      kept: [kept({}), kept({ value: D(600), qty: D(0), amount: D(600) })],
    });
    expect(of(r).commission).toBe('1.00');
  });

  it('a rule that left its scheme gives back the rate it was paid at', () => {
    const docs = [bill('1', '2026-11-10', ['ARUN'], [], { kind: 'CANCEL', live: false })];
    const r = run({
      docs,
      schemes,
      kept: [kept({ ruleKind: 'BRAND', targetId: 'BR', targetName: 'ZT', rate: D(7) })],
    });
    expect(of(r)).toMatchObject({ commission: '-70.00', rules: ['BRAND ZT: -70.00'] });
  });

  it('a cancelled bill of a manual group does not take its bags off this month', () => {
    const docs = [
      bill('1', '2026-11-10', ['ARUN'], [], { kind: 'CANCEL', live: false }),
      bill(
        '2',
        '2026-12-02',
        ['ARUN'],
        [line({ item: 'RICE', unit: 'BAG', factor: 25, qty: 45, amount: 100 })],
      ),
    ];
    const old = kept({
      schemeId: 'RICE',
      ruleKind: 'MANUAL',
      targetId: 'G-OLD',
      targetName: 'Rice Bags',
      targetType: 'QTY',
      unitName: 'BAG',
      commType: 'AMOUNT',
      rate: D(500),
      qty: D(6),
    });
    const r = run({ docs, schemes: [RICE], kept: [old], items: { RICE: item() } });
    // 45 bags of this month reach the target of 40, whatever became of the 6 bags of last month.
    expect(of(r)).toMatchObject({ earlier: '-1000.00', commission: '500.00' });
    expect(r.salesmen[0].rules.map((x) => [x.qty.toString(), x.isCorrection])).toEqual([
      ['45', false],
      ['-6', true],
    ]);
  });

  it('the rupees of a bill go back once: not with the first part, not again when they were given back', () => {
    const lines = [line({ lineId: 'a', qty: 2, amount: 100 })];
    const settle = (returned: number, keptQty: number) => {
      const ret = back('R', '2026-12-05', ['ARUN'], [line({ amount: 50 })], {
        billId: 'B',
        ruleDate: '2026-11-05',
      });
      const b = {
        billId: 'B',
        salesmen: ['ARUN'],
        date: '2026-11-05',
        lines,
        returned: new Map([['a', { own: D(returned), other: D(0) }]]),
        taken: [],
        keptCardQty: new Map([['ARUN', D(keptQty)]]),
      };
      return of(
        run({
          docs: [ret],
          emps: [card('ARUN', 'AMOUNT', 10)],
          returnedBills: new Map([['B', b]]),
        }),
      ).commission;
    };
    expect(settle(1, 0)).toBe('0.00');
    expect(settle(2, 0)).toBe('-10.00');
    expect(settle(2, -1)).toBe('0.00');
    // The return that completed it was cancelled after its approval.
    expect(settle(1, -1)).toBe('10.00');
  });

  it('a minus brought from last month is shown also without any bill', () => {
    const r = run({ broughtFwd: new Map([['ARUN', D(-35)]]) });
    expect(of(r)).toMatchObject({
      bills: 0,
      commission: '0.00',
      payable: '0.00',
      carry: '-35.00',
      rules: [],
    });
  });
});
