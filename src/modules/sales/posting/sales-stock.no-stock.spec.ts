import { ConflictException, HttpException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { SalesStockService, type SalesStockDoc, type SalesStockLine } from './sales-stock.service';

jest.mock('../../stocks/stock-voucher/stock-voucher-numbering.helper', () => ({
  lockStockVoucherSlno: jest.fn(),
  nextStockVoucherSlno: jest.fn().mockResolvedValue(1n),
}));

// Meat shop step 5: BONELESS and SKINLESS have no stock of their own; CLEANED MEAT moves.
const id = (n: number) => `019c6f6c-be87-7a11-8905-36092c46c${String(n).padStart(3, '0')}`;
const [DOC, CO, BR, DEV, GDN, SVH] = [1, 2, 3, 4, 5, 6].map(id);
const [BONELESS, SKINLESS, MEAT, LEG, SOAP, HAMPER] = [11, 12, 13, 14, 15, 16].map(id);
const [KG_CUT, G500, KG_MEAT, KG_LEG, PCS_SOAP] = [21, 22, 23, 24, 25].map(id);
const [LOT1, LOT2, SRC, SRC2] = [31, 32, 41, 42].map(id);
const D = (v: string | number) => new Prisma.Decimal(v);

const UNITS = [
  { iuc_id: KG_CUT, factor: 1, base: KG_CUT },
  { iuc_id: G500, factor: 0.5, base: KG_CUT },
  { iuc_id: KG_MEAT, factor: 1, base: KG_MEAT },
  { iuc_id: KG_LEG, factor: 1, base: KG_LEG },
  { iuc_id: PCS_SOAP, factor: 1, base: PCS_SOAP },
];
const madeFrom = (
  item: string,
  name: string,
  rows: [number, number, string, string, string][],
): Record<string, unknown>[] =>
  rows.map(([line_no, choice_no, input_id, base_iuc_id, qty]) => ({
    item_id: item,
    item_name: name,
    line_no,
    choice_no,
    input_id,
    input_name: input_id === MEAT ? 'CLEANED MEAT' : input_id === LEG ? 'LEG PIECE' : 'SOAP',
    unit_name: 'Kg',
    base_iuc_id,
    qty: D(qty),
  }));
const RECIPES = [
  ...madeFrom(BONELESS, 'BONELESS', [[1, 1, MEAT, KG_MEAT, '1.3']]),
  ...madeFrom(SKINLESS, 'SKINLESS', [[1, 1, MEAT, KG_MEAT, '1.1']]),
  ...madeFrom(HAMPER, 'HAMPER', [
    [1, 1, MEAT, KG_MEAT, '1'],
    [1, 2, LEG, KG_LEG, '1.2'],
    [2, 1, SOAP, PCS_SOAP, '2'],
  ]),
];

interface Row {
  line: number;
  item: string;
  uom: string;
  lot: string | null;
  qty: Prisma.Decimal;
  base: Prisma.Decimal;
  free: Prisma.Decimal;
  rate: string;
  wot: string;
}

/** A tx that keeps what the shadow voucher was written with and costs it at `rates`. */
function world(o: {
  recipe?: unknown[];
  sold?: unknown[];
  onHand?: unknown[];
  short?: unknown[];
  rates?: Record<string, number>;
  /** Splits stock line 1 over two lots. */
  twoLots?: boolean;
  movedOff?: string;
}) {
  const rows: Row[] = [];
  const locks: string[][] = [];
  const reads: string[] = [];
  const queryRaw = jest.fn(async (strings: TemplateStringsArray, ...v: unknown[]) => {
    const sql = Prisma.sql(strings, ...v);
    const t = sql.sql;
    if (t.includes('item_recipe_input')) {
      reads.push('recipe');
      const ids = sql.values[0] as string[];
      return ((o.recipe ?? RECIPES) as { item_id: string }[]).filter((r) =>
        ids.includes(r.item_id),
      );
    }
    if (t.includes('WITH sold AS')) {
      reads.push('sold');
      return o.sold ?? [];
    }
    if (t.includes('WITH need AS')) return o.short ?? [];
    if (t.includes('pg_advisory_xact_lock')) {
      locks.push(sql.values[2] as string[]);
      return [];
    }
    if (t.includes('SUM(sbl_on_hand_qty) AS qty')) return o.onHand ?? [];
    if (t.includes('inventory.item_unit_conversion')) {
      return UNITS.map((u) => ({
        iuc_id: u.iuc_id,
        iuc_unit_id: 'u',
        iuc_base_unit_id: 'u',
        iuc_to_base_factor: D(u.factor),
        base_iuc_id: u.base,
      }));
    }
    if (t.includes('fixed.device_master')) return [{ dev_id: DEV }];
    if (t.includes('INSERT INTO stock.stock_voucher (')) return [{ svh_id: SVH }];
    if (t.includes('SUM(sml_qty + sml_free_qty)')) {
      const sum = (l: Row[]) => l.reduce((s, r) => s.plus(r.qty).plus(r.free), D(0));
      const opened = rows.filter((r) => (sql.values[0] as number[]).includes(r.line));
      return [
        {
          qty: sum(rows).plus(o.movedOff ?? 0),
          opened_qty: sum(opened).plus(o.movedOff ?? 0),
          rows: 1n,
        },
      ];
    }
    if (t.includes('GROUP BY svi.svi_line_no')) {
      return rows.flatMap((r) => {
        const total = r.base.plus(r.free);
        const rate = o.rates?.[r.item] ?? 0;
        const part = (qty: Prisma.Decimal, lot: string | null) => ({
          svi_line_no: r.line,
          svi_lot_id: lot,
          cost: qty.times(rate).toDecimalPlaces(2),
          rate_x_qty: qty.times(rate),
          base_qty: qty,
        });
        return o.twoLots && r.line === 1
          ? [part(D(1), LOT1), part(total.minus(1), LOT2)]
          : [part(total, r.lot ?? LOT1)];
      });
    }
    throw new Error(`unrouted SQL: ${t.slice(0, 80)}`);
  });
  const executeRaw = jest.fn(async (strings: TemplateStringsArray, ...v: unknown[]) => {
    const sql = Prisma.sql(strings, ...v);
    if (sql.sql.includes('INSERT INTO stock.stock_voucher_item')) {
      // 29 bound values a line (writeShadow's VALUES order).
      const n = 29;
      expect(sql.values.length % n).toBe(0);
      for (let i = 0; i < sql.values.length; i += n) {
        const c = sql.values.slice(i, i + n);
        rows.push({
          line: c[5] as number,
          item: c[6] as string,
          uom: c[7] as string,
          lot: c[11] as string | null,
          qty: c[19] as Prisma.Decimal,
          base: c[20] as Prisma.Decimal,
          free: c[22] as Prisma.Decimal,
          rate: String(c[24]),
          wot: String(c[25]),
        });
      }
    }
    return 1;
  });
  return { tx: { $queryRaw: queryRaw, $executeRaw: executeRaw }, rows, locks, reads };
}

const cut = (o: Partial<SalesStockLine> = {}): SalesStockLine => ({
  lineId: 'cut',
  lineNo: 1,
  itemId: BONELESS,
  itemUnitId: KG_CUT,
  godownId: GDN,
  qty: 2,
  mrp: 400,
  rate: 380,
  taxPerc: 5,
  batchNo: 'B1',
  ...o,
});
const doc = (lines: SalesStockLine[], o: Partial<SalesStockDoc> = {}): SalesStockDoc => ({
  docType: 'SALE_BILL',
  docId: DOC,
  accYear: '2026-2027',
  companyId: CO,
  branchId: BR,
  deviceId: DEV,
  docDate: '2026-12-26',
  docDatetime: new Date('2026-12-26T06:00:00Z'),
  refno: 'B1',
  revision: 1,
  direction: 'OUT',
  txnType: 'SALE',
  lines,
  ...o,
});
const RETURN = { docType: 'SALE_RETURN', direction: 'IN', txnType: 'SALE_RETURN' } as const;

describe('SalesStockService — an item with no stock of its own', () => {
  const engine = { post: jest.fn(), cancel: jest.fn() };
  let service: SalesStockService;
  beforeEach(() => {
    engine.post.mockReset().mockResolvedValue({ rowsPosted: 1 });
    service = new SalesStockService(
      {} as PrismaService,
      engine as never,
      { getDeviceId: () => null } as never,
    );
  });
  const post = (w: ReturnType<typeof world>, d: SalesStockDoc) =>
    service.post(w.tx as never, d, id(99), new Date());
  const show = (w: ReturnType<typeof world>) =>
    w.rows.map((r) => [r.line, r.item, r.base.toString(), r.free.toString()]);
  const refused = async (p: Promise<unknown>) => {
    const e = await p.then(
      () => null,
      (x: unknown) => x,
    );
    if (!(e instanceof HttpException)) throw e ?? new Error('not refused');
    return {
      status: e.getStatus(),
      body: e.getResponse() as { errors: Record<string, unknown>[] },
    };
  };

  it('BONELESS 2 kg takes 2.6 kg of the meat, with no price, batch, lot or tax of the cut', async () => {
    const w = world({ rates: { [MEAT]: 200 } });
    const r = await post(w, doc([cut()]));
    expect(show(w)).toEqual([[1, MEAT, '2.6', '0']]);
    expect(w.rows[0].uom).toBe(KG_MEAT);
    expect(w.rows[0].lot).toBeNull();
    // 2.6 kg × 200 = 520 on the line; 260 per kg of BONELESS; the lot is the meat's, not the line's.
    expect(r.costByLine.get('cut')).toBe(520);
    expect(String(r.rateByLine!.get('cut'))).toBe('260');
    expect(r.lotByLine.get('cut')).toBeNull();
    expect(r.cogsTotal).toBe(520);
  });

  it('opens the free quantity, and another unit, through the cut’s base quantity', async () => {
    const w = world({});
    await post(w, doc([cut({ itemUnitId: G500, qty: 3, freeQty: 1 })]));
    expect(show(w)).toEqual([[1, MEAT, '1.95', '0.65']]);
  });

  it('keeps six places of an odd scale weight', async () => {
    const w = world({
      recipe: madeFrom(BONELESS, 'BONELESS', [[1, 1, MEAT, KG_MEAT, '1.333333']]),
    });
    await post(w, doc([cut({ qty: 1.235 })]));
    expect(show(w)).toEqual([[1, MEAT, '1.646666', '0']]);
  });

  it('a cut and the meat itself on one bill: two stock lines; the meat line as it always was', async () => {
    const w = world({ rates: { [MEAT]: 200 } });
    const meat = cut({
      lineId: 'meat',
      lineNo: 2,
      itemId: MEAT,
      itemUnitId: KG_MEAT,
      qty: 1,
      lotId: LOT2,
    });
    const r = await post(w, doc([cut(), meat]));
    expect(show(w)).toEqual([
      [1, MEAT, '2.6', '0'],
      [2, MEAT, '1', '0'],
    ]);
    expect(r.lotByLine.get('meat')).toBe(LOT2);
    expect(r.costByLine.get('meat')).toBe(200);
    expect(r.cogsTotal).toBe(720);
  });

  it('adds a line’s cost up over two lots of the meat', async () => {
    const r = await post(world({ rates: { [MEAT]: 200 }, twoLots: true }), doc([cut()]));
    expect(r.costByLine.get('cut')).toBe(520);
    expect(String(r.rateByLine!.get('cut'))).toBe('260');
  });

  it('a hamper: one row per input, the first "or" choice that has enough, and the cost of both', async () => {
    const onHand = [
      { item_id: MEAT, godown_id: GDN, bucket: 'SALEABLE', qty: D(5) },
      { item_id: LEG, godown_id: GDN, bucket: 'SALEABLE', qty: D(50) },
    ];
    const hamper = cut({ itemId: HAMPER, qty: 3 });
    const w = world({ onHand, rates: { [MEAT]: 200, [SOAP]: 10 } });
    const r = await post(w, doc([hamper]));
    expect(show(w)).toEqual([
      [1, MEAT, '3', '0'],
      [10001, SOAP, '6', '0'],
    ]);
    expect(r.costByLine.get('cut')).toBe(660);
    expect(String(r.rateByLine!.get('cut'))).toBe('220');

    // The bill's own 2.6 kg for BONELESS leaves 2.4 kg: not enough for 3, so the second choice.
    const w2 = world({ onHand });
    await post(w2, doc([cut(), { ...hamper, lineId: 'h', lineNo: 2 }]));
    expect(show(w2)).toEqual([
      [1, MEAT, '2.6', '0'],
      [2, LEG, '3.6', '0'],
      [10002, SOAP, '6', '0'],
    ]);

    // Nobody has enough: the first choice, and the engine decides.
    const w3 = world({ onHand: [] });
    await post(w3, doc([hamper]));
    expect(w3.rows[0].item).toBe(MEAT);
  });

  it('locks the cut and every input — "or" choices too — in the one item lock, reading the card once', async () => {
    const w = world({});
    const d = doc([cut({ itemId: HAMPER })]);
    await service.lockGoods(w.tx as never, d, { itemIds: [HAMPER] }, 'post');
    await post(w, d);
    expect(w.locks).toHaveLength(1);
    expect(new Set(w.locks[0])).toEqual(new Set([HAMPER, MEAT, LEG, SOAP]));
    expect(w.reads).toEqual(['recipe']);
  });

  it('takes that lock itself when the document came without one, and none for normal items', async () => {
    const w = world({});
    await post(w, doc([cut()]));
    expect(w.locks).toEqual([[BONELESS, MEAT]]);
    const n = world({});
    await post(n, doc([cut({ itemId: SOAP, itemUnitId: PCS_SOAP })]));
    expect(n.locks).toEqual([]);
    expect(show(n)).toEqual([[1, SOAP, '2', '0']]);
  });

  it('a cancel reads no card: what was posted is what is locked', async () => {
    const w = world({});
    await service.lockGoods(w.tx as never, doc([]), { itemIds: [BONELESS] }, 'cancel');
    expect(w.reads).toEqual([]);
    expect(w.locks).toEqual([[BONELESS]]);
  });

  it('refuses a no-stock item with no Made from row', async () => {
    const none = [{ item_id: BONELESS, item_name: 'BONELESS', line_no: null, input_id: null }];
    const r = await refused(post(world({ recipe: none }), doc([cut()])));
    expect(r.status).toBe(422);
    expect(r.body.errors[0]).toMatchObject({
      code: 'SALES_NO_STOCK_NO_RECIPE',
      params: { item: 'BONELESS' },
    });
    expect(engine.post).not.toHaveBeenCalled();
  });

  it('refuses when ONE Made from line has nothing usable left: it never sells on the other inputs alone', async () => {
    // Line 2's input became "No stock of its own" on another counter (input_id null), or has no base unit.
    const [meat, , soap] = madeFrom(HAMPER, 'HAMPER', [
      [1, 1, MEAT, KG_MEAT, '1'],
      [1, 2, LEG, KG_LEG, '1.2'],
      [2, 1, SOAP, PCS_SOAP, '2'],
    ]);
    for (const gone of [
      { ...soap, input_id: null, base_iuc_id: null },
      { ...soap, base_iuc_id: null },
    ]) {
      const w = world({ recipe: [meat, gone] });
      const r = await refused(post(w, doc([cut({ itemId: HAMPER })])));
      expect(r.body.errors[0]).toMatchObject({
        code: 'SALES_NO_STOCK_NO_RECIPE',
        params: { item: 'HAMPER' },
      });
      expect(w.rows).toEqual([]);
    }
  });

  it('an "or" line with one usable choice left still sells, on that choice', async () => {
    const [meat, leg] = madeFrom(HAMPER, 'HAMPER', [
      [1, 1, MEAT, KG_MEAT, '1'],
      [1, 2, LEG, KG_LEG, '1.2'],
    ]);
    const w = world({ recipe: [{ ...meat, input_id: null, base_iuc_id: null }, leg] });
    await post(w, doc([cut({ itemId: HAMPER, qty: 1 })]));
    expect(show(w)).toEqual([[1, LEG, '1.2', '0']]);
  });

  it('refuses when the ledger did not take exactly the opened quantity', async () => {
    await expect(post(world({ movedOff: '0.000001' }), doc([cut()]))).rejects.toThrow(
      'SALES_STOCK_QTY_MISMATCH',
    );
  });

  describe('not enough of the input', () => {
    const blocked = (code: string, field = 'lines.1') =>
      new (code === 'STOCK_PICK_NO_STOCK' ? UnprocessableEntityException : ConflictException)({
        message: 'x',
        errors: [{ field, code, message: 'x' }],
      });
    const short = [
      {
        item_id: MEAT,
        input: 'CLEANED MEAT',
        godown: 'SHOP',
        unit: 'Kg',
        decimals: 3,
        need: D('5.2'),
        on_hand: D(3),
      },
    ];

    it('names the meat, what there is and what the bill needs', async () => {
      engine.post.mockRejectedValue(blocked('STOCK_NEGATIVE_BLOCKED'));
      const r = await refused(post(world({ short }), doc([cut({ qty: 4 })])));
      expect(r.status).toBe(422);
      expect(r.body.errors).toEqual([
        expect.objectContaining({
          code: 'SALES_STOCK_NEGATIVE',
          rule: 'made_from',
          params: {
            input: 'CLEANED MEAT',
            godown: 'SHOP',
            onHand: '3.000 Kg',
            need: '5.200 Kg',
            doc: 'bill',
          },
        }),
      ]);
    });

    it('a hamper gets its own words, and a tracked meat with no lot left the same refusal', async () => {
      engine.post.mockRejectedValue(blocked('STOCK_PICK_NO_STOCK'));
      const r = await refused(post(world({ short }), doc([cut({ itemId: HAMPER })])));
      expect(r.body.errors[0]).toMatchObject({
        code: 'SALES_STOCK_NEGATIVE',
        rule: 'made_from_hamper',
      });
    });

    it('keeps today’s refusal when it is another item that is short', async () => {
      engine.post.mockRejectedValue(blocked('STOCK_NEGATIVE_BLOCKED'));
      const r = await refused(post(world({ short: [] }), doc([cut()])));
      expect(r.body.errors[0].code).toBe('SALES_STOCK_NEGATIVE');
      expect(r.body.errors[0].rule).toBeUndefined();
    });
  });

  describe('a return', () => {
    const src = { id: SRC, accYear: '2026-2027' };
    const from = (o: Record<string, unknown> = {}) => ({
      line_id: SRC,
      sold_base: D(2),
      item_id: MEAT,
      base_iuc_id: KG_MEAT,
      lot_id: LOT1,
      qty: D('2.6'),
      value: D(520),
      value_wot: D(500),
      ...o,
    });
    const back = (o: Partial<SalesStockLine> = {}) =>
      doc([cut({ qty: 1, costRate: 260, sourceLine: src, ...o })], RETURN);

    it('brings back what the bill took × returned ÷ sold, whatever the card says now', async () => {
      const changed = madeFrom(BONELESS, 'BONELESS', [[1, 1, MEAT, KG_MEAT, '1.5']]);
      const w = world({ recipe: changed, sold: [from()] });
      await post(w, back());
      expect(show(w)).toEqual([[1, MEAT, '1.3', '0']]);
      expect(w.rows[0].lot).toBe(LOT1);
      // 1 kg × 260 = 260 over 1.3 kg = 200 a kg; without GST at the meat's own 500 / 520.
      expect(w.rows[0].rate).toBe('200');
      expect(Number(w.rows[0].wot)).toBeCloseTo(192.307692, 5);
      expect(w.locks).toEqual([[BONELESS, MEAT, MEAT]]);
    });

    it('brings the meat back even when the item holds its own stock now', async () => {
      const w = world({ recipe: [], sold: [from()] });
      await post(w, back());
      expect(show(w)).toEqual([[1, MEAT, '1.3', '0']]);
    });

    it('is not refused for a broken card when the bill says what it took', async () => {
      const broken = madeFrom(BONELESS, 'BONELESS', [[1, 1, MEAT, KG_MEAT, '1.3']]).map((r) => ({
        ...r,
        input_id: null,
        base_iuc_id: null,
      }));
      const w = world({ recipe: broken, sold: [from()] });
      await post(w, back());
      expect(show(w)).toEqual([[1, MEAT, '1.3', '0']]);
    });

    it('shares the money over two lots so that the rows add up to the line', async () => {
      const w = world({
        sold: [
          from({ qty: D(1), value: D('66.67') }),
          from({ lot_id: LOT2, qty: D('1.6'), value: D('133.33') }),
        ],
      });
      await post(w, back({ costRate: 100.01 }));
      expect(w.rows.map((r) => [r.line, r.lot, r.base.toString()])).toEqual([
        [1, LOT1, '0.5'],
        [10001, LOT2, '0.8'],
      ]);
      const value = w.rows.reduce((s, r) => s.plus(r.base.times(r.rate)), D(0));
      expect(value.toDecimalPlaces(2).toString()).toBe('100.01');
    });

    it('without a bill, or of an old bill that sold its own stock, uses today’s card at average cost', async () => {
      for (const d of [back({ sourceLine: null }), back({ sourceLine: { ...src, id: SRC2 } })]) {
        const w = world({ sold: [] });
        await post(w, d);
        expect(show(w)).toEqual([[1, MEAT, '1.3', '0']]);
        expect(w.rows[0].rate).toBe('0');
      }
    });

    it('a normal item returned from a bill keeps its own row, lot and cost', async () => {
      const w = world({ sold: [] });
      await post(w, back({ itemId: SOAP, itemUnitId: PCS_SOAP, lotId: LOT2, costRate: 105 }));
      expect(show(w)).toEqual([[1, SOAP, '1', '0']]);
      expect([w.rows[0].lot, w.rows[0].rate, w.rows[0].wot]).toEqual([LOT2, '105', '100']);
    });
  });

  it('the plan’s worked example (section 8): 2.355 kg at 150 for the bill, 0.700 kg back for the return', async () => {
    const recipe = [
      ...madeFrom(BONELESS, 'BONELESS', [[1, 1, MEAT, KG_MEAT, '1.4']]),
      ...madeFrom(SKINLESS, 'CHICKEN', [[1, 1, MEAT, KG_MEAT, '1']]),
      ...madeFrom(HAMPER, 'LEG PIECE', [[1, 1, MEAT, KG_MEAT, '1']]),
    ];
    const bill = (boneless: number) =>
      doc([
        cut({ lineId: 'chicken', lineNo: 1, itemId: SKINLESS, qty: 0.455 }),
        cut({ lineId: 'leg', lineNo: 2, itemId: HAMPER, qty: 0.5 }),
        cut({ lineId: 'boneless', lineNo: 3, qty: boneless }),
      ]);
    const w = world({ recipe, rates: { [MEAT]: 150 } });
    const r = await post(w, bill(1));
    expect(w.rows.reduce((s, x) => s.plus(x.base), D(0)).toString()).toBe('2.355');
    expect([...r.costByLine.values()]).toEqual([68.25, 75, 210]);
    expect(r.cogsTotal).toBe(353.25);

    const amended = await post(world({ recipe, rates: { [MEAT]: 150 } }), bill(2));
    expect(amended.cogsTotal).toBe(563.25);

    const sold = [
      {
        line_id: SRC,
        sold_base: D(2),
        item_id: MEAT,
        base_iuc_id: KG_MEAT,
        lot_id: LOT1,
        qty: D('2.8'),
        value: D(420),
        value_wot: D(420),
      },
    ];
    const back = world({ recipe, sold, rates: { [MEAT]: 150 } });
    const ret = await post(
      back,
      doc(
        [cut({ qty: 0.5, costRate: 210, sourceLine: { id: SRC, accYear: '2026-2027' } })],
        RETURN,
      ),
    );
    expect(show(back)).toEqual([[1, MEAT, '0.7', '0']]);
    expect(back.rows[0].rate).toBe('150');
    expect(ret.cogsTotal).toBe(105);
  });

  it('SKINLESS uses its own row', async () => {
    const w = world({});
    await post(w, doc([cut({ itemId: SKINLESS, qty: 1.5 })]));
    expect(show(w)).toEqual([[1, MEAT, '1.65', '0']]);
  });
});
