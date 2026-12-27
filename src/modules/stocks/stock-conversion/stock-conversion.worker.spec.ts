import { SHOP_OUTWARD_LINE } from './stock-conversion.constants';
import { Prisma } from '@prisma/client';
import { StockConversionWorker, renumberLines, usableBulkGodown, type NormalDoc } from './stock-conversion.worker';
import { D } from './stock-conversion.rules';
import type { ScvItemFact, ScvPolicy, ScvSourceMake } from './stock-conversion.gateway';
import { refuse, StockConversionService } from './stock-conversion.service';
import { StockConversionStore } from './stock-conversion.store';
import { presentWork } from './stock-conversion.present';

jest.mock('../stock-voucher/stock-voucher-numbering.helper', () => ({
  ...jest.requireActual('../stock-voucher/stock-voucher-numbering.helper'),
  resolveDeviceCode: jest.fn(async () => 'D9'),
}));
jest.mock('src/common/txn-status-log/txn-status-log.helper', () => ({
  ...jest.requireActual('src/common/txn-status-log/txn-status-log.helper'),
  appendTxnStatusLog: jest.fn(async () => ({})),
}));

const thrown = (fn: () => unknown): { status: number; title: string; codes: string[] } => {
  try {
    fn();
  } catch (e) {
    const err = e as { getStatus(): number; getResponse(): { message?: string; errors?: Array<{ code: string }> } };
    const body = err.getResponse();
    return { status: err.getStatus(), title: String(body.message ?? ''), codes: (body.errors ?? []).map((x) => x.code) };
  }
  throw new Error('did not throw');
};

/**
 * Kit phase 1 B1 — the worked document (plan §10.3 / §10.4 / §11) over an in-memory fixture:
 * every refusal the worker raises, the N4 suggestion, and picture 4's figures through the wiring.
 */

const CO = 'c0000000-0000-4000-8000-000000000001';
const BR = 'b0000000-0000-4000-8000-000000000001';
const MAIN = 'g0000000-0000-4000-8000-000000000001'.replace('g', 'a');
const WH = 'a0000000-0000-4000-8000-000000000002';
const OTHER = 'a0000000-0000-4000-8000-000000000009';

type Fact = Partial<ScvItemFact> & { itemId: string; itemName: string };
const fact = (f: Fact): ScvItemFact => ({
  itemCode: null,
  companyId: CO,
  isService: false,
  isActive: true,
  isDeleted: false,
  stockPolicy: 'NORMAL',
  isPackOfInput: false,
  packingCharge: D(0),
  isScrap: false,
  scrapRate: null,
  scrapOfItemId: null,
  expiryDays: null,
  sticker: false,
  baseUomId: `${f.itemId}-uom`,
  baseUnitName: 'Kilogram',
  bigFactor: null,
  recipeRowCount: 0,
  countWithWeight: false,
  countMinKg: null,
  countMaxKg: null,
  ...f,
});

interface Fixture {
  facts: ScvItemFact[];
  recipes: Array<{ itemId: string; lineNo: number; choiceNo: number; inputItemId: string; qty: number; lossPct: number }>;
  holdings?: Record<string, Array<{ lotId: string; batchNo?: string; expiryDate?: string; available: number; rate: number }>>;
  onHand?: Record<string, number>;
  policies?: Record<string, Partial<ScvPolicy>>;
  bulk?: Array<{ itemId: string; godownId: string }>;
  packUsers?: string[];
  settings?: Record<string, string>;
  taxes?: Record<string, number>;
  prices?: Record<string, { mrp: number | null; ret: number }>;
  godowns?: Record<string, string>;
  lots?: Record<string, { itemId: string; batchNo: string; expiryDate: string | null }>;
  source?: Record<string, ScvSourceMake>;
  sourceUses?: Array<{ inputItemId: string; per1: number; outLineNo: number; recipeLineNo: number }>;
  outRows?: Array<{ lineNo: number; lotId: string; qty: number; rate: number }>;
  employees?: Record<string, { name: string; companyId: string | null }>;
  /** Godowns that are deleted or inactive (names → live false). */
  deadGodowns?: string[];
  /** The last bird receipt's kg a bird, per item. */
  arrivals?: Record<string, number>;
}

function worker(fx: Fixture) {
  const facts = new Map(fx.facts.map((f) => [f.itemId, { ...f, recipeRowCount: fx.recipes.filter((r) => r.itemId === f.itemId).length }]));
  const name = (id: string) => facts.get(id)?.itemName ?? id;
  const gateway = {
    items: async (_c: unknown, ids: string[]) => new Map(ids.filter((i) => facts.has(i)).map((i) => [i, facts.get(i)!])),
    policies: async (_c: unknown, _s: unknown, ids: string[]) =>
      new Map(ids.map((i) => [i, { issueStrategy: 'FEFO', valuation: 'WAVG', allowNegative: 'ALLOW', tracksAny: false, ...(fx.policies?.[i] ?? {}) }])),
    holdings: async (_c: unknown, s: { itemId: string; godownId: string }) =>
      (fx.holdings?.[`${s.itemId}@${s.godownId}`] ?? []).map((h) => ({
        lotId: h.lotId,
        batchNo: h.batchNo ?? null,
        expiryDate: h.expiryDate ?? null,
        available: D(h.available),
        onHand: D(h.available),
        lotRateWot: D(h.rate),
        avgRateWot: D(h.rate),
      })),
    lastArrivals: async (_c: unknown, _s: unknown, ids: string[]) =>
      new Map(ids.filter((i) => fx.arrivals?.[i]).map((i) => [i, { perCount: D(fx.arrivals![i]), refno: 'GRN/1', docDate: '2026-11-24' }])),
    avgRates: async () => new Map(),
    lotRate: async () => null,
    onHand: async () => (itemId: string, godownId: string | null) => D(fx.onHand?.[`${itemId}@${godownId}`] ?? 0),
    lotOnHand: async (_c: unknown, s: { itemId: string; lotId: string }) => D(fx.onHand?.[`${s.itemId}#${s.lotId}`] ?? 0),
    lots: async (_c: unknown, ids: string[]) =>
      new Map(
        ids
          .filter((i) => fx.lots?.[i])
          .map((i) => [i, { lotId: i, itemId: fx.lots![i].itemId, batchNo: fx.lots![i].batchNo, expiryDate: fx.lots![i].expiryDate, mfgDate: null, mrp: null, salePrice: null, serialNo: null, supplierId: null }]),
      ),
    priceLines: async (_c: unknown, _s: unknown, ids: string[]) =>
      new Map(
        ids
          .filter((i) => fx.prices?.[i])
          .map((i) => [i, { itemId: i, ipmId: `${i}-ipm`, uomId: `${i}-uom`, branchId: BR, mrp: fx.prices![i].mrp === null ? null : D(fx.prices![i].mrp!), bucketMrp: null, maxPrice: null, prices: [D(0), D(fx.prices![i].ret), D(0), D(0)], pricesWot: [D(0), D(0), D(0), D(0)], markups: [D(0), D(0), D(0), D(0)], cost: D(0), costWot: D(0), minPrice: null, roundOff: null, profitType: null }]),
      ),
    // as PG answers: the id in lower case (gdl_id = ANY(uuid[]) matches any case)
    names: async (_c: unknown, ids: { godowns?: string[] }) => ({
      godown: new Map(
        (ids.godowns ?? [])
          .filter((g) => !!g)
          .map((g) => g.toLowerCase())
          .map((g) => [g, { name: fx.godowns?.[g] ?? g, branchId: g === OTHER ? 'other-branch' : BR, live: !(fx.deadGodowns ?? []).includes(g) }]),
      ),
      employee: new Map(),
      device: new Map(),
    }),
    sourceMake: async (_c: unknown, s: { lotId: string }) => fx.source?.[s.lotId] ?? null,
    employee: async (_c: unknown, id: string) => fx.employees?.[id] ?? null,
    sourceUses: async () => (fx.sourceUses ?? []).map((u) => ({ ...u, per1: D(u.per1) })),
    ledgerSplits: async () =>
      (fx.outRows ?? []).map((r) => ({ lineNo: r.lineNo, splitNo: 1, lotId: r.lotId, batchNo: null, expiryDate: null, qty: D(r.qty), rateWot: D(r.rate), valueWot: D(r.qty).times(r.rate).toDecimalPlaces(2) })),
  };
  const recipes = {
    recipeRows: async (_c: unknown, ids: string[]) =>
      fx.recipes
        .filter((r) => ids.includes(r.itemId))
        .map((r, k) => ({ iriId: `r${k}`, itemId: r.itemId, lineNo: r.lineNo, choiceNo: r.choiceNo, inputItemId: r.inputItemId, qty: D(r.qty), lossPct: D(r.lossPct), inputName: name(r.inputItemId), inputBaseUnitId: null, inputBaseUnitName: 'Kilogram', inputBaseUnitUqc: 'KGS' })),
    usersOf: async (_c: unknown, ids: string[]) =>
      fx.recipes
        .filter((r) => ids.includes(r.inputItemId))
        .map((r) => ({ inputItemId: r.inputItemId, itemId: r.itemId, itemName: name(r.itemId), lineNo: r.lineNo, choiceNo: r.choiceNo, isFirstChoice: r.choiceNo === 1, qtyPer1: D(r.qty), isPackOfInput: facts.get(r.itemId)?.isPackOfInput ?? false, stockPolicy: 'NORMAL', isActive: true, baseUnitId: null, baseUnitName: null })),
    bulkGodowns: async () => (fx.bulk ?? []).map((b) => ({ ibgId: 'x', itemId: b.itemId, branchId: BR, branchName: 'CBE', godownId: b.godownId, godownName: fx.godowns?.[b.godownId] ?? null, godownOk: true })),
    shelfLevels: async () => new Map(),
  };
  const appSettings = {
    resolveEffective: async () => Object.entries(fx.settings ?? {}).map(([asdKey, value]) => ({ asdKey, value })),
  };
  const client = {
    itemMaster: { findMany: async () => fx.facts.map((f) => ({ itemId: f.itemId, itemDefaultTaxId: fx.taxes?.[f.itemId] !== undefined ? `tax-${fx.taxes[f.itemId]}` : null, itemInclTax: false })) },
    itemTaxHistory: { findMany: async () => [] },
    taxRateMaster: { findMany: async () => Object.values(fx.taxes ?? {}).map((t) => ({ taxId: `tax-${t}`, taxRatePerc: new Prisma.Decimal(t), taxCessBasis: 'NONE', taxAcessBasis: 'NONE' })) },
  };
  return {
    w: new StockConversionWorker(gateway as never, recipes as never, appSettings as never),
    client: client as never,
  };
}

const doc = (over: Partial<NormalDoc>): NormalDoc => ({
  scvId: null,
  accYear: '2026-2027',
  companyId: CO,
  branchId: BR,
  deviceId: 'dev',
  mode: 'MAKE',
  docDate: '2026-11-24',
  toGodownId: MAIN,
  fromGodownId: null,
  packedByEmpId: null,
  remarks: null,
  confirmAboveLoss: false,
  confirmBelowCost: false,
  items: [],
  inputs: [],
  scrap: [],
  back: [],
  frozen: null,
  slno: null,
  deviceCode: null,
  ...over,
});
const line = (lineNo: number, itemId: string, qty: number, extra: Record<string, unknown> = {}) => ({
  lineNo,
  lineId: null,
  itemId,
  qty: D(qty),
  batchNo: null,
  expiryDate: null,
  packingRate: null,
  newMrp: null,
  newPrice: null,
  stickers: null,
  choices: [],
  lotId: null,
  ...extra,
});
const codes = (w: { problems: Array<{ code: string }> }) => w.problems.map((p) => p.code);

// picture 4's world
const SUGAR = fact({ itemId: 'sugar', itemName: 'SUGAR', bigFactor: D(50) });
const TOOR = fact({ itemId: 'toor', itemName: 'TOOR DAL', bigFactor: D(30) });
const P1 = fact({ itemId: 'p1', itemName: 'Sugar 1 kg Pkt', isPackOfInput: true, packingCharge: D(0.8), expiryDays: 180, baseUnitName: 'Packet' });
const P2 = fact({ itemId: 'p2', itemName: 'Sugar 500 g Pkt', isPackOfInput: true, packingCharge: D(0.6), expiryDays: 180, baseUnitName: 'Packet' });
const P3 = fact({ itemId: 'p3', itemName: 'Sugar 250 g Pkt', isPackOfInput: true, packingCharge: D(0.4), expiryDays: 180, baseUnitName: 'Packet' });
const P4 = fact({ itemId: 'p4', itemName: 'Toor Dal 500 g Pkt', isPackOfInput: true, packingCharge: D(0.6), expiryDays: 270, baseUnitName: 'Packet' });
const DAL = fact({ itemId: 'dal', itemName: 'Dal Broken', isScrap: true, scrapRate: D(40), scrapOfItemId: 'toor' });
const BAG_ID = 'b4900000-0000-4000-8000-000000000001';
const BAG = fact({ itemId: BAG_ID, itemName: 'Gunny Bag Empty', isScrap: true, scrapRate: D(12), baseUnitName: 'PCS' });
const picture4: Fixture = {
  facts: [SUGAR, TOOR, P1, P2, P3, P4, DAL, BAG],
  recipes: [
    { itemId: 'p1', lineNo: 1, choiceNo: 1, inputItemId: 'sugar', qty: 1, lossPct: 1 },
    { itemId: 'p2', lineNo: 1, choiceNo: 1, inputItemId: 'sugar', qty: 0.5, lossPct: 1 },
    { itemId: 'p3', lineNo: 1, choiceNo: 1, inputItemId: 'sugar', qty: 0.25, lossPct: 1 },
    { itemId: 'p4', lineNo: 1, choiceNo: 1, inputItemId: 'toor', qty: 0.5, lossPct: 2 },
  ],
  holdings: {
    [`sugar@${WH}`]: [{ lotId: 'S-N', available: 132.4, rate: 40.4 }],
    [`toor@${MAIN}`]: [{ lotId: 'TDB1102', batchNo: 'TDB1102', expiryDate: '2027-07-10', available: 40, rate: 125 }],
  },
  onHand: { [`sugar@${WH}`]: 132.4, [`toor@${MAIN}`]: 40 },
  bulk: [
    { itemId: 'sugar', godownId: WH },
    { itemId: 'toor', godownId: MAIN },
  ],
  settings: { 'inventory.empty_bag_item': BAG_ID, 'inventory.below_cost_price': 'allow' },
  taxes: { p1: 5, p2: 5, p3: 5, p4: 5 },
  prices: { p2: { mrp: 26, ret: 24 } },
};
const repack = (over: Partial<NormalDoc> = {}) =>
  doc({
    items: [line(1, 'p1', 30), line(2, 'p2', 30), line(3, 'p3', 28), line(4, 'p4', 50)],
    inputs: [
      { inputItemId: 'sugar', fromGodownId: null, actualUsed: D('52.4') },
      { inputItemId: 'toor', fromGodownId: null, actualUsed: D(26) },
    ],
    scrap: [{ lineNo: 1, itemId: 'dal', fromInputItemId: 'toor', qty: D('0.6'), rate: null, intoGodownId: null }],
    ...over,
  });

describe('StockConversionWorker — a Make', () => {
  it('works picture 4 through the wiring: costs, loss, cap, the suggested empty bag', async () => {
    const { w, client } = worker(picture4);
    const work = await w.buildMake(client, repack());
    expect(codes(work)).toEqual([]);
    expect(work.title).toBe('REPACK');
    expect(work.lines.map((l) => [l.costRate.toFixed(2), l.value.toFixed(2)])).toEqual([
      ['41.28', '1238.40'],
      ['20.84', '625.20'],
      ['10.52', '294.56'],
      ['65.12', '3256.00'],
    ]);
    expect(work.lines[3].expirySuggested).toBe('2027-07-10');
    expect(work.lines[0].expirySuggested).toBe('2027-05-23');
    expect(work.inputs.map((r) => [r.godownId, r.fromRule])).toEqual([
      [WH, 'OWN_ROW'],
      [MAIN, 'OWN_ROW'],
    ]);
    expect(work.scrap.map((s) => [s.itemId, s.qty.toFixed(0), s.value.toFixed(2), s.suggested])).toEqual([
      ['dal', '1', '24.00', false],
      [BAG_ID, '1', '12.00', true],
    ]);
    expect([work.madeValue.toFixed(2), work.packingValue.toFixed(2), work.scrapValue.toFixed(2)]).toEqual(['5414.16', '83.20', '36.00']);
  });

  describe('NIT 5 (review 2026-12-09): the Bulk godown setting as grid 226 reads it', () => {
    const noOwnRows = (bulkGodown: string, more: Partial<Fixture> = {}): Fixture => ({
      ...picture4,
      bulk: [],
      settings: { ...picture4.settings, 'inventory.bulk_godown': bulkGodown },
      ...more,
    });
    const rules = async (fx: Fixture) => {
      const { w, client } = worker(fx);
      const work = await w.buildMake(client, repack({ inputs: [] }));
      return work.inputs.map((r) => [r.inputItemId, r.godownId, r.fromRule]);
    };

    it('a live godown of this branch → BULK_GODOWN for a pack’s input', async () => {
      expect(await rules(noOwnRows(WH))).toEqual([
        ['sugar', WH, 'BULK_GODOWN'],
        ['toor', WH, 'BULK_GODOWN'],
      ]);
    });

    it('an inactive / deleted godown or one of another branch is ignored → the To godown', async () => {
      expect(await rules(noOwnRows(WH, { deadGodowns: [WH] }))).toEqual([
        ['sugar', MAIN, 'TO_GODOWN'],
        ['toor', MAIN, 'TO_GODOWN'],
      ]);
      expect(await rules(noOwnRows(OTHER))).toEqual([
        ['sugar', MAIN, 'TO_GODOWN'],
        ['toor', MAIN, 'TO_GODOWN'],
      ]);
      expect(await rules(noOwnRows('not-a-godown'))).toEqual([
        ['sugar', MAIN, 'TO_GODOWN'],
        ['toor', MAIN, 'TO_GODOWN'],
      ]);
    });

    it('the setting typed in upper case with spaces still finds its godown (grid: lower(btrim()))', async () => {
      expect(await rules(noOwnRows(`  ${WH.toUpperCase()} `))).toEqual([
        ['sugar', WH, 'BULK_GODOWN'],
        ['toor', WH, 'BULK_GODOWN'],
      ]);
    });

    it('the input’s own bulk godown row still comes first', async () => {
      expect(await rules(noOwnRows(WH, { bulk: [{ itemId: 'toor', godownId: MAIN }] }))).toEqual([
        ['sugar', WH, 'BULK_GODOWN'],
        ['toor', MAIN, 'OWN_ROW'],
      ]);
    });

    it('usableBulkGodown: live + this branch only; lower case', () => {
      expect(usableBulkGodown(WH, { branchId: BR, live: true }, BR)).toBe(WH);
      expect(usableBulkGodown(WH.toUpperCase(), { branchId: BR.toUpperCase(), live: true }, BR)).toBe(WH);
      expect(usableBulkGodown(WH, { branchId: BR, live: false }, BR)).toBeNull();
      expect(usableBulkGodown(WH, { branchId: 'other-branch', live: true }, BR)).toBeNull();
      expect(usableBulkGodown(WH, undefined, BR)).toBeNull();
      expect(usableBulkGodown(null, { branchId: BR, live: true }, BR)).toBeNull();
    });
  });

  it('a qty-0 empty-bag line stops the suggestion (N4)', async () => {
    const { w, client } = worker(picture4);
    const work = await w.buildMake(client, repack({ scrap: [{ lineNo: 1, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(0), rate: null, intoGodownId: null }] }));
    expect(work.scrap.map((s) => s.itemId)).toEqual([]);
  });

  it('N4 b: the bag is suggested for a NEW body only — a stored doc (frozen) or a body with scvId set keeps what its save decided', async () => {
    const { w, client } = worker(picture4);
    const bagIds = (work: { scrap: Array<{ itemId: string }> }) => work.scrap.filter((s) => s.itemId === BAG_ID).length;
    expect(bagIds(await w.buildMake(client, repack()))).toBe(1);
    const frozen = (await w.buildMake(client, repack())).lines.flatMap((l) => l.uses.map((u) => ({ itemLineNo: u.lineNo, recipeLineNo: u.recipeLineNo, choiceNo: u.choiceNo, inputItemId: u.inputItemId, per1: u.per1, lossPct: u.lossPct, needed: u.needed })));
    expect(bagIds(await w.buildMake(client, repack({ frozen })))).toBe(0);
    expect(bagIds(await w.buildMake(client, repack({ scvId: 'scv-1' })))).toBe(0);
  });

  it('refuses: SCV_NO_LINES, SCV_ITEM_TWICE, SCV_ITEM_NO_RECIPE, SCV_ITEM_NO_STOCK', async () => {
    const { w, client } = worker({ ...picture4, facts: [...picture4.facts, fact({ itemId: 'kit', itemName: 'Pooja Kit', stockPolicy: 'NO_STOCK' })], recipes: [...picture4.recipes, { itemId: 'kit', lineNo: 1, choiceNo: 1, inputItemId: 'sugar', qty: 1, lossPct: 0 }] });
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'p1', 0)] })))).toEqual(['SCV_NO_LINES']);
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'p1', 1), line(2, 'p1', 2)] })))).toEqual(['SCV_ITEM_TWICE']);
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'sugar', 1)] })))).toEqual(['SCV_ITEM_NO_RECIPE']);
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'kit', 1)] })))).toEqual(['SCV_ITEM_NO_STOCK']);
  });

  it('refuses: SCV_RECIPE_BROKEN (a row twice), SCV_CHOICE_NOT_LISTED, SCV_ITEM_IS_INPUT', async () => {
    const H = fact({ itemId: 'h', itemName: 'Hamper' });
    const { w, client } = worker({
      ...picture4,
      facts: [...picture4.facts, H],
      recipes: [
        ...picture4.recipes,
        { itemId: 'p1', lineNo: 1, choiceNo: 1, inputItemId: 'toor', qty: 1, lossPct: 0 },
        { itemId: 'h', lineNo: 1, choiceNo: 1, inputItemId: 'p2', qty: 1, lossPct: 0 },
        { itemId: 'h', lineNo: 2, choiceNo: 1, inputItemId: 'toor', qty: 1, lossPct: 0 },
      ],
    });
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'p1', 1)] })))).toContain('SCV_RECIPE_BROKEN');
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'h', 1, { choices: [{ recipeLineNo: 2, inputItemId: 'sugar' }] })] })))).toContain('SCV_CHOICE_NOT_LISTED');
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'h', 1), line(2, 'p2', 2)] })))).toContain('SCV_ITEM_IS_INPUT');
  });

  it('refuses an input whose Stock policy became "No stock of its own" (SCV_INPUT_NO_STOCK, review N8) and a hamper inside a hamper (NIT 9)', async () => {
    const NS = fact({ itemId: 'ns', itemName: 'Gift Wrap', stockPolicy: 'NO_STOCK' });
    const H2 = fact({ itemId: 'h2', itemName: 'Inner Hamper', stockPolicy: 'MAKE_WHEN_SHORT' });
    const H = fact({ itemId: 'h', itemName: 'Hamper' });
    const { w, client } = worker({
      ...picture4,
      facts: [...picture4.facts, NS, H, H2],
      recipes: [
        ...picture4.recipes,
        { itemId: 'h', lineNo: 1, choiceNo: 1, inputItemId: 'ns', qty: 1, lossPct: 0 },
        { itemId: 'h', lineNo: 2, choiceNo: 1, inputItemId: 'h2', qty: 1, lossPct: 0 },
        { itemId: 'h2', lineNo: 1, choiceNo: 1, inputItemId: 'sugar', qty: 1, lossPct: 0 },
        { itemId: 'h2', lineNo: 2, choiceNo: 1, inputItemId: 'toor', qty: 1, lossPct: 0 },
      ],
    });
    const work = await w.buildMake(client, doc({ items: [line(1, 'h', 1)] }));
    expect(codes(work)).toEqual(expect.arrayContaining(['SCV_INPUT_NO_STOCK', 'ITEM_RECIPE_INPUT_IS_HAMPER']));
    const ns = work.problems.find((p) => p.code === 'SCV_INPUT_NO_STOCK')!;
    expect(ns.params).toEqual({ input: 'Gift Wrap', item: 'Hamper' });
  });

  it('refuses an input short under BLOCK with what can be made (SCV_INPUT_SHORT), and a tracked input with no lot at all', async () => {
    const { w, client } = worker({ ...picture4, policies: { sugar: { allowNegative: 'BLOCK' } }, onHand: { [`sugar@${WH}`]: 10, [`toor@${MAIN}`]: 40 } });
    const work = await w.buildMake(client, doc({ items: [line(1, 'p2', 30)] }));
    const short = work.problems.find((p) => p.code === 'SCV_INPUT_SHORT')!;
    expect(short).toMatchObject({ status: 422, stage: 'POST', params: { have: '10', needed: '15', canMake: '20' } });
    const { w: w2, client: c2 } = worker({ ...picture4, holdings: {}, policies: { toor: { tracksAny: true } } });
    expect(codes(await w2.buildMake(c2, doc({ items: [line(1, 'p4', 2)] })))).toEqual(['SCV_INPUT_SHORT']);
    // an untracked input that allows negative stock posts short
    const { w: w3, client: c3 } = worker({ ...picture4, onHand: {} });
    expect(codes(await w3.buildMake(c3, doc({ items: [line(1, 'p2', 30)] })))).toEqual([]);
  });

  it('refuses: SCV_ACTUAL_BELOW_NEEDED, SCV_LOSS_ABOVE_ALLOWED (409, confirmable), the expiry pair', async () => {
    const { w, client } = worker(picture4);
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'p2', 30)], inputs: [{ inputItemId: 'sugar', fromGodownId: null, actualUsed: D(14) }] })))).toEqual(['SCV_ACTUAL_BELOW_NEEDED']);
    const above = await w.buildMake(client, doc({ items: [line(1, 'p2', 30)], inputs: [{ inputItemId: 'sugar', fromGodownId: null, actualUsed: D(16) }], scrap: [{ lineNo: 1, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(0), rate: null, intoGodownId: null }] }));
    expect(above.problems).toEqual([expect.objectContaining({ code: 'SCV_LOSS_ABOVE_ALLOWED', status: 409, confirm: 'LOSS' })]);
    expect(above.writtenOff.toFixed(2)).toBe('34.34');
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'p4', 2, { expiryDate: '2027-12-31' })] })))).toEqual(['SCV_EXPIRY_AFTER_INPUT']);
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'p4', 2, { expiryDate: '2026-11-01' })] })))).toEqual(['SCV_EXPIRY_BEFORE_PACKED']);
  });

  it('refuses scrap: SCV_SCRAP_NOT_SCRAP_ITEM, SCV_SCRAP_FROM_INVALID (and rule MISSING on a several-input Make)', async () => {
    const { w, client } = worker(picture4);
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'p2', 2)], scrap: [{ lineNo: 1, itemId: 'sugar', fromInputItemId: null, qty: D(1), rate: null, intoGodownId: null }] })))).toEqual(['SCV_SCRAP_NOT_SCRAP_ITEM']);
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'p2', 2)], scrap: [{ lineNo: 1, itemId: 'dal', fromInputItemId: 'toor', qty: D(1), rate: null, intoGodownId: null }] })))).toEqual(['SCV_SCRAP_FROM_INVALID']);
    const missing = await w.buildMake(client, doc({ items: [line(1, 'p2', 2), line(2, 'p4', 2)], scrap: [{ lineNo: 1, itemId: 'dal', fromInputItemId: null, qty: D('0.1'), rate: null, intoGodownId: null }] }));
    expect(missing.problems).toEqual([expect.objectContaining({ code: 'SCV_SCRAP_FROM_INVALID', rule: 'MISSING' })]);
  });

  it('Q4: SCV_PRICE_ABOVE_MRP; SCV_PRICE_BELOW_COST by inventory.below_cost_price (restrict 422, warning 409 confirmable, allow none)', async () => {
    const above = worker(picture4);
    expect(codes(await above.w.buildMake(above.client, doc({ items: [line(1, 'p2', 30, { newPrice: D(30) })] })))).toEqual(['SCV_PRICE_ABOVE_MRP']);
    for (const [policy, want] of [
      ['restrict', { status: 422 }],
      ['warning', { status: 409, confirm: 'COST' }],
    ] as const) {
      const { w, client } = worker({ ...picture4, settings: { ...picture4.settings, 'inventory.below_cost_price': policy } });
      const work = await w.buildMake(client, doc({ items: [line(1, 'p2', 30, { newPrice: D(10) })], scrap: [{ lineNo: 1, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(0), rate: null, intoGodownId: null }] }));
      // (15 kg × 40.40 + 30 × 0.60) ÷ 30 = 20.80 w/o GST → 21.84 with GST 5 %: 10.00 is below it
      expect(work.problems).toEqual([expect.objectContaining({ code: 'SCV_PRICE_BELOW_COST', params: expect.objectContaining({ cost: '21.84' }), ...want })]);
    }
    const allow = worker(picture4);
    expect(codes(await allow.w.buildMake(allow.client, doc({ items: [line(1, 'p2', 30, { newPrice: D(10) })] })))).toEqual([]);
  });

  it('refuses a godown of another branch; the date is no longer its to judge (txn date rule, 15-12)', async () => {
    const { w, client } = worker(picture4);
    expect(codes(await w.buildMake(client, doc({ toGodownId: OTHER, items: [line(1, 'p2', 2)] })))).toContain('SCV_GODOWN_NOT_IN_BRANCH');
    // the service's guard answers TXN_DATE_OUTSIDE_YEAR (stock-conversion-dates.spec.ts); the April–March check is retired
    expect(codes(await w.buildMake(client, doc({ docDate: '2027-04-05', items: [line(1, 'p2', 2)] })))).not.toContain('SCV_DATE_OUTSIDE_YEAR');
  });

  it('re-costs from the REPACK_OUT ledger rows at post (the engine\'s cost wins)', async () => {
    const { w, client } = worker(picture4);
    const work = await w.buildMake(client, doc({ items: [line(1, 'p2', 30)], scrap: [{ lineNo: 1, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(0), rate: null, intoGodownId: null }] }));
    w.recostMake(work, [{ lineNo: 1, splitNo: 1, lotId: 'S-N', batchNo: null, expiryDate: null, qty: D('15.15'), rateWot: D(42), valueWot: D('636.30') }]);
    expect([work.outValue.toFixed(2), work.lines[0].costRate.toFixed(2)]).toEqual(['636.30', '21.81']);
  });
});

describe('StockConversionWorker — fix batch 11-30', () => {
  const noBag = { lineNo: 9, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(0), rate: null, intoGodownId: null };
  const toorLots = (lots: Array<{ lotId: string; expiryDate: string; available: number; rate: number }>): Fixture => ({
    ...picture4,
    holdings: { ...picture4.holdings, [`toor@${MAIN}`]: lots.map((l) => ({ ...l, batchNo: l.lotId })) },
    policies: { toor: { tracksAny: true } },
  });

  it('U1 (B1 blocker): a lot expired before the entry date is never picked — FEFO takes the next good lot, the expiry is not before packed on', async () => {
    const { w, client } = worker(
      toorLots([
        { lotId: 'TD-OLD', expiryDate: '2026-11-20', available: 40, rate: 120 },
        { lotId: 'TDB1102', expiryDate: '2027-07-10', available: 40, rate: 125 },
      ]),
    );
    const work = await w.buildMake(client, doc({ items: [line(1, 'p4', 50)] }));
    expect(codes(work)).toEqual([]);
    expect(work.lines[0].uses[0].splits.map((t) => t.lotId)).toEqual(['TDB1102']);
    expect(work.lines[0].expirySuggested).toBe('2027-07-10');
    expect(work.lines[0].costRate.toFixed(2)).toBe('63.10'); // 25 × 125 ÷ 50 + 0.60, never the 120.00 lot
  });

  it('U1 / V2: only expired stock left → 409 SCV_INPUT_ONLY_EXPIRED at the input\'s From godown (stage POST: a draft saves), not SCV_INPUT_SHORT', async () => {
    const { w, client } = worker({
      ...toorLots([{ lotId: 'TD-OLD', expiryDate: '2026-11-20', available: 40, rate: 120 }]),
      onHand: { [`sugar@${WH}`]: 132.4, [`toor@${MAIN}`]: 0 },
      godowns: { [MAIN]: 'Main Godown' },
    });
    const work = await w.buildMake(client, doc({ items: [line(1, 'p4', 50)] }));
    expect(work.problems).toEqual([
      expect.objectContaining({
        code: 'SCV_INPUT_ONLY_EXPIRED',
        field: 'inputs.1.fromGodownId',
        line: null,
        status: 409,
        stage: 'POST',
        params: { input: 'TOOR DAL', godown: 'Main Godown' },
      }),
    ]);
    expect(work.inputs[0].problem).toBe('INPUT_ONLY_EXPIRED');
  });

  it('V2: the POST-stage 409 no longer hides a /save\'s 422s — a save refuses only the SAVE stage (422), the post sees the 409', async () => {
    const { w, client } = worker({
      ...toorLots([{ lotId: 'TD-OLD', expiryDate: '2026-11-20', available: 40, rate: 120 }]),
      onHand: { [`sugar@${WH}`]: 132.4, [`toor@${MAIN}`]: 0 },
    });
    // the expired TOOR DAL beside an expiry before packed on (a SAVE-stage 422)
    const work = await w.buildMake(client, doc({ items: [line(1, 'p4', 50), line(2, 'p2', 2, { expiryDate: '2026-11-01' })] }));
    expect(codes(work)).toEqual(expect.arrayContaining(['SCV_INPUT_ONLY_EXPIRED', 'SCV_EXPIRY_BEFORE_PACKED']));
    const save = work.problems.filter((p) => p.stage === 'SAVE');
    expect(save.map((p) => p.code)).toEqual(['SCV_EXPIRY_BEFORE_PACKED']);
    expect(thrown(() => refuse(save, {}))).toMatchObject({ status: 422, codes: ['SCV_EXPIRY_BEFORE_PACKED'] });
    expect(thrown(() => refuse(work.problems, { at: 'POST' }))).toMatchObject({ status: 409, codes: ['SCV_INPUT_ONLY_EXPIRED'] });
    // alone, it refuses nothing at a save
    const alone = await w.buildMake(client, doc({ items: [line(1, 'p4', 50)] }));
    expect(() => refuse(alone.problems.filter((p) => p.stage === 'SAVE'), {})).not.toThrow();
  });

  it('U3: a Make input\'s scrap worth more than it → 422 SCV_SCRAP_ABOVE_INPUT at the scrap Qty, and judged again on the post\'s ledger cost', async () => {
    const { w, client } = worker(picture4);
    // 15 kg SUGAR × 40.40 = 606.00 out; an empty bag typed at 1,000.00
    const above = await w.buildMake(client, doc({ items: [line(1, 'p2', 30)], scrap: [{ lineNo: 1, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(1), rate: D(1000), intoGodownId: null }] }));
    expect(above.problems).toEqual([
      expect.objectContaining({
        code: 'SCV_SCRAP_ABOVE_INPUT',
        field: 'scrap.1.qty',
        status: 422,
        stage: 'SAVE',
        params: { scrap: 'Gunny Bag Empty', scrapValue: '1,000.00', input: 'SUGAR', outValue: '606.00' },
      }),
    ]);
    // 500.00 passes the preview, but the engine relieved the sugar at 30.00: 450.00 < 500.00 at post
    const fine = await w.buildMake(client, doc({ items: [line(1, 'p2', 30)], scrap: [{ lineNo: 1, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(1), rate: D(500), intoGodownId: null }] }));
    expect(codes(fine)).toEqual([]);
    w.recostMake(fine, [{ lineNo: 1, splitNo: 1, lotId: 'S-N', batchNo: null, expiryDate: null, qty: D(15), rateWot: D(30), valueWot: D('450.00') }]);
    expect(fine.problems).toEqual([expect.objectContaining({ code: 'SCV_SCRAP_ABOVE_INPUT', params: expect.objectContaining({ outValue: '450.00' }) })]);
  });

  it('U3: the write-off counts — scrap + written off above the OUT value is refused, outValue = what is left after the write-off', async () => {
    const { w, client } = worker(picture4);
    // 16 kg used, 15 needed: 0.850 kg above the allowed = 34.34 written off of 646.40; scrap 620.00 > 612.06
    const work = await w.buildMake(client, doc({ items: [line(1, 'p2', 30)], inputs: [{ inputItemId: 'sugar', fromGodownId: null, actualUsed: D(16) }], scrap: [{ lineNo: 1, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(1), rate: D(620), intoGodownId: null }] }));
    expect(codes(work).sort()).toEqual(['SCV_LOSS_ABOVE_ALLOWED', 'SCV_SCRAP_ABOVE_INPUT']);
    expect(work.problems.find((p) => p.code === 'SCV_SCRAP_ABOVE_INPUT')!.params).toEqual({ scrap: 'Gunny Bag Empty', scrapValue: '620.00', input: 'SUGAR', outValue: '612.06' });
  });

  it('P2: a blank Actual used with same-material scrap passes (needed + scrap back, no loss)', async () => {
    const { w, client } = worker(picture4);
    const work = await w.buildMake(client, doc({ items: [line(1, 'p4', 50)], scrap: [{ lineNo: 1, itemId: 'dal', fromInputItemId: 'toor', qty: D('0.6'), rate: null, intoGodownId: null }] }));
    expect(codes(work)).toEqual([]);
    const toor = work.inputs[0];
    expect([toor.actualTyped, toor.loss.actual.toFixed(3), toor.loss.lossQty.toFixed(3), toor.uses[0].used.toFixed(3)]).toEqual([null, '25.600', '0.000', '25.600']);
  });

  it('S3: SCV_CHOICE_NOT_LISTED names the input picked (params.input is its name, not its id)', async () => {
    const H = fact({ itemId: 'h', itemName: 'Hamper' });
    const { w, client } = worker({
      ...picture4,
      facts: [...picture4.facts, H],
      recipes: [
        { itemId: 'h', lineNo: 1, choiceNo: 1, inputItemId: 'p2', qty: 1, lossPct: 0 },
        { itemId: 'h', lineNo: 2, choiceNo: 1, inputItemId: 'toor', qty: 1, lossPct: 0 },
      ],
    });
    const work = await w.buildMake(client, doc({ items: [line(1, 'h', 1, { choices: [{ recipeLineNo: 2, inputItemId: 'sugar' }] })] }));
    expect(work.problems.find((p) => p.code === 'SCV_CHOICE_NOT_LISTED')!.params).toEqual({ input: 'SUGAR', item: 'Hamper' });
  });

  it('P1: a stored draft is worked from its frozen use rows — a recipe edited (or emptied) since neither refuses nor changes it', async () => {
    const frozen = [{ itemLineNo: 1, recipeLineNo: 1, choiceNo: 1, inputItemId: 'sugar', per1: D('0.5'), lossPct: D(1), needed: D(15) }];
    for (const recipes of [
      [{ itemId: 'p2', lineNo: 1, choiceNo: 1, inputItemId: 'toor', qty: 0.6, lossPct: 3 }],
      [],
    ]) {
      const { w, client } = worker({ ...picture4, recipes });
      const work = await w.buildMake(client, doc({ items: [line(1, 'p2', 30, { packingRate: D('0.6') })], scrap: [], frozen }));
      expect(codes(work)).toEqual([]);
      expect(work.lines[0].uses.map((u) => [u.inputItemId, u.per1.toFixed(2), u.needed.toFixed(3), u.lossPct.toFixed(0)])).toEqual([['sugar', '0.50', '15.000', '1']]);
      expect(work.lines[0].costRate.toFixed(2)).toBe('20.80'); // (15 × 40.40 + 30 × 0.60) ÷ 30
    }
    // the same body without the frozen rows reads the edited recipe (a re-save judges it anew)
    const { w, client } = worker({ ...picture4, recipes: [] });
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'p2', 30)] })))).toEqual(['SCV_ITEM_NO_RECIPE']);
  });

  it('N5: a made item, a scrap item or a packer of another company → 422 SCV_COMPANY_MISMATCH (a NULL company passes)', async () => {
    const OTHER_CO = 'c0000000-0000-4000-8000-000000000002';
    const FOREIGN = fact({ itemId: 'fp', itemName: 'Foreign Pack', companyId: OTHER_CO, isPackOfInput: true });
    const FSCRAP = fact({ itemId: 'fs', itemName: 'Foreign Scrap', companyId: OTHER_CO, isScrap: true });
    const SHARED = fact({ itemId: 'ss', itemName: 'Shared Scrap', companyId: null, isScrap: true, scrapRate: D(1) });
    const { w, client } = worker({
      ...picture4,
      facts: [...picture4.facts, FOREIGN, FSCRAP, SHARED],
      recipes: [...picture4.recipes, { itemId: 'fp', lineNo: 1, choiceNo: 1, inputItemId: 'sugar', qty: 1, lossPct: 0 }],
      employees: { e1: { name: 'Ravi', companyId: OTHER_CO }, e2: { name: 'Shared Packer', companyId: null }, e3: { name: 'Mani', companyId: CO } },
    });
    const made = await w.buildMake(client, doc({ items: [line(1, 'fp', 1)] }));
    expect(made.problems).toEqual([expect.objectContaining({ code: 'SCV_COMPANY_MISMATCH', field: 'items.1.itemId', line: 1, status: 422, params: { what: 'item', name: 'Foreign Pack' } })]);
    const scrap = await w.buildMake(client, doc({ items: [line(1, 'p2', 2)], scrap: [{ lineNo: 1, itemId: 'fs', fromInputItemId: 'sugar', qty: D(1), rate: null, intoGodownId: null }] }));
    expect(scrap.problems).toEqual([expect.objectContaining({ code: 'SCV_COMPANY_MISMATCH', field: 'scrap.1.itemId', params: { what: 'scrap item', name: 'Foreign Scrap' } })]);
    const packer = await w.buildMake(client, doc({ packedByEmpId: 'e1', items: [line(1, 'p2', 2)] }));
    expect(packer.problems).toEqual([expect.objectContaining({ code: 'SCV_COMPANY_MISMATCH', field: 'header.packedByEmpId', line: null, params: { what: 'packer', name: 'Ravi' } })]);
    for (const emp of ['e2', 'e3']) {
      expect(codes(await w.buildMake(client, doc({ packedByEmpId: emp, items: [line(1, 'p2', 2)], scrap: [{ lineNo: 1, itemId: 'ss', fromInputItemId: 'sugar', qty: D(1), rate: null, intoGodownId: null }] })))).toEqual([]);
    }
  });
});

describe('StockConversionWorker — fix batch 2 (11-30)', () => {
  const noBag = { lineNo: 9, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(0), rate: null, intoGodownId: null };

  it('V4 b: a made item switched off or deleted → 422 SCV_ITEM_INACTIVE at items.N.itemId (save path), split from SCV_ITEM_NO_RECIPE', async () => {
    for (const off of [{ isActive: false }, { isDeleted: true }]) {
      const { w, client } = worker({ ...picture4, facts: picture4.facts.map((f) => (f.itemId === 'p2' ? { ...f, ...off } : f)) });
      const work = await w.buildMake(client, doc({ items: [line(1, 'p1', 2), line(2, 'p2', 2)] }));
      expect(work.problems).toEqual([
        expect.objectContaining({ code: 'SCV_ITEM_INACTIVE', field: 'items.2.itemId', line: 2, status: 422, stage: 'SAVE', params: { item: 'Sugar 500 g Pkt' } }),
      ]);
      expect(work.lines[1].problem).toBe('ITEM_INACTIVE');
    }
    // an item that is not there at all is the same refusal (named by its id)
    const { w, client } = worker(picture4);
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'gone', 1)] })))).toEqual(['SCV_ITEM_INACTIVE']);
    // a live item with no recipe rows is still SCV_ITEM_NO_RECIPE
    expect(codes(await w.buildMake(client, doc({ items: [line(1, 'sugar', 1)] })))).toEqual(['SCV_ITEM_NO_RECIPE']);
  });

  it('V4 b: a draft saved before its made item was switched off is refused at its post (the frozen branch)', async () => {
    const frozen = [{ itemLineNo: 1, recipeLineNo: 1, choiceNo: 1, inputItemId: 'sugar', per1: D('0.5'), lossPct: D(1), needed: D(15) }];
    const { w, client } = worker({ ...picture4, facts: picture4.facts.map((f) => (f.itemId === 'p2' ? { ...f, isActive: false } : f)) });
    const work = await w.buildMake(client, doc({ items: [line(1, 'p2', 30, { packingRate: D('0.6') })], scrap: [], frozen }));
    expect(work.problems).toEqual([expect.objectContaining({ code: 'SCV_ITEM_INACTIVE', field: 'items.1.itemId', line: 1, status: 422 })]);
    expect(thrown(() => refuse(work.problems, { at: 'POST' }))).toEqual({ status: 422, title: 'This stock conversion cannot be posted', codes: ['SCV_ITEM_INACTIVE'] });
    // a live item on the draft posts from its frozen rows as before
    const live = worker(picture4);
    expect(codes(await live.w.buildMake(live.client, doc({ items: [line(1, 'p2', 30, { packingRate: D('0.6') })], scrap: [], frozen })))).toEqual([]);
  });

  it('SF2: rows A (Qty 0), B, C are stored as 1, 2 — lines, uses, the input\'s line, the scrap — and a post refusal on B names items.1', async () => {
    const { w, client } = worker(picture4);
    // A = Sugar 1 kg (Qty 0), B = Toor Dal 500 g with an expiry past its dal lot, C = Sugar 500 g; scrap 1 = Qty 0, 2 = dal
    const body = doc({
      items: [line(1, 'p1', 0), line(2, 'p4', 2, { expiryDate: '2027-12-31' }), line(3, 'p2', 30)],
      scrap: [
        { lineNo: 1, itemId: 'dal', fromInputItemId: 'toor', qty: D(0), rate: null, intoGodownId: null },
        { lineNo: 2, itemId: 'dal', fromInputItemId: 'toor', qty: D('0.1'), rate: null, intoGodownId: null },
        { ...noBag, lineNo: 3 },
      ],
    });
    const work = await w.buildMake(client, body);
    // the save's own view (and /validate) keep the positions as sent
    expect(work.lines.map((l) => l.lineNo)).toEqual([2, 3]);
    expect(work.problems).toEqual([expect.objectContaining({ code: 'SCV_EXPIRY_AFTER_INPUT', field: 'items.2.expiryDate', line: 2, stage: 'POST' })]);
    renumberLines(work);
    expect(work.lines.map((l) => [l.lineNo, l.itemId])).toEqual([
      [1, 'p4'],
      [2, 'p2'],
    ]);
    expect(work.lines.flatMap((l) => l.uses.map((u) => [u.lineNo, u.inputItemId, u.index]))).toEqual([
      [1, 'toor', 0],
      [2, 'sugar', 1],
    ]);
    expect(work.inputs.map((r) => [r.inputItemId, r.canMakeLine])).toEqual([
      ['toor', 1],
      ['sugar', 2],
    ]);
    expect(work.scrap.map((x) => [x.lineNo, x.itemId])).toEqual([[1, 'dal']]);
    expect(work.problems).toEqual([expect.objectContaining({ code: 'SCV_EXPIRY_AFTER_INPUT', field: 'items.1.expiryDate', line: 1 })]);
    // the draft as stored (store.toNormal): the post works it from rows 1, 2 and names B as items.1
    const stored = doc({
      items: work.lines.map((l) => line(l.lineNo, l.itemId, l.qty.toNumber(), { expiryDate: l.typedExpiry, packingRate: l.packingRate })),
      scrap: work.scrap.map((x) => ({ lineNo: x.lineNo, itemId: x.itemId, fromInputItemId: x.fromInputItemId, qty: x.qty, rate: x.rate, intoGodownId: x.godownId })),
      frozen: work.lines.flatMap((l) => l.uses.map((u) => ({ itemLineNo: u.lineNo, recipeLineNo: u.recipeLineNo, choiceNo: u.choiceNo, inputItemId: u.inputItemId, per1: u.per1, lossPct: u.lossPct, needed: u.needed }))),
    });
    const atPost = await w.buildMake(client, stored);
    const refused = thrown(() => refuse(atPost.problems, { at: 'POST' }));
    expect(refused).toMatchObject({ status: 422, codes: ['SCV_EXPIRY_AFTER_INPUT'] });
    expect(atPost.problems[0]).toMatchObject({ field: 'items.1.expiryDate', line: 1 });
  });

  it('SF2: a Break\'s kept lines and its scrap are renumbered the same way', async () => {
    const HAMPER = fact({ itemId: 'h', itemName: 'Diwali Combo', baseUnitName: 'Box' });
    const KAJU = fact({ itemId: 'kaju', itemName: 'Kaju Katli B', baseUnitName: 'Box' });
    const { w, client } = worker({
      facts: [HAMPER, KAJU],
      recipes: [],
      lots: { HL: { itemId: 'h', batchNo: 'D9-00003', expiryDate: '2027-11-25' }, KB: { itemId: 'kaju', batchNo: 'KB1015', expiryDate: '2027-11-25' } },
      source: { HL: { scvId: 'mk', accYear: '2026-2027', refno: 'SCV/1', docDate: '2026-11-24', outSvhId: 'out', lineId: 'l1', lineNo: 1, qty: D(25), costRate: D(200) } },
      sourceUses: [{ inputItemId: 'kaju', per1: 1, outLineNo: 1, recipeLineNo: 1 }],
      outRows: [{ lineNo: 1, lotId: 'KB', qty: 25, rate: 190 }],
      onHand: { 'h#HL': 25 },
    });
    const work = await w.buildBreak(client, doc({ mode: 'BREAK', docDate: '2026-11-28', fromGodownId: MAIN, items: [line(1, 'h', 0, { lotId: 'HL' }), line(2, 'h', 3, { lotId: 'HL' })] }));
    expect(codes(work)).toEqual([]);
    renumberLines(work);
    expect(work.lines.map((l) => l.lineNo)).toEqual([1]);
    expect(work.backs.map((b) => b.rowNo)).toEqual([1]);
  });

  it('NIT 5: several scrap lines on one input → {scrap} names them all (", "), {scrapValue} is their total, the field is the largest line', async () => {
    const { w, client } = worker(picture4);
    const work = await w.buildMake(
      client,
      doc({
        items: [line(1, 'p2', 30)],
        scrap: [
          { lineNo: 1, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(1), rate: D(200), intoGodownId: null },
          { lineNo: 2, itemId: BAG_ID, fromInputItemId: 'sugar', qty: D(1), rate: D(100), intoGodownId: null },
          { lineNo: 3, itemId: 'dal', fromInputItemId: 'sugar', qty: D(1), rate: D(400), intoGodownId: null },
        ],
      }),
    );
    expect(work.problems.find((p) => p.code === 'SCV_SCRAP_ABOVE_INPUT')).toMatchObject({
      field: 'scrap.3.qty',
      params: { scrap: 'Gunny Bag Empty, Dal Broken', scrapValue: '700.00', input: 'SUGAR', outValue: '606.00' },
    });
  });

  it('NIT 6: SCV_GODOWN_NOT_IN_BRANCH names the field the godown came in — header, an input row, a scrap line (once per godown)', async () => {
    const { w, client } = worker(picture4);
    const header = await w.buildMake(client, doc({ toGodownId: OTHER, items: [line(1, 'p4', 2)], scrap: [noBag] }));
    expect(header.problems.filter((p) => p.code === 'SCV_GODOWN_NOT_IN_BRANCH').map((p) => p.field)).toEqual(['header.toGodownId']);
    const input = await w.buildMake(client, doc({ items: [line(1, 'p2', 2), line(2, 'p4', 2)], inputs: [{ inputItemId: 'toor', fromGodownId: OTHER, actualUsed: null }], scrap: [noBag] }));
    expect(input.problems.filter((p) => p.code === 'SCV_GODOWN_NOT_IN_BRANCH').map((p) => p.field)).toEqual(['inputs.2.fromGodownId']);
    const scrap = await w.buildMake(client, doc({ items: [line(1, 'p4', 2)], scrap: [{ lineNo: 1, itemId: 'dal', fromInputItemId: 'toor', qty: D('0.1'), rate: null, intoGodownId: OTHER }] }));
    expect(scrap.problems.filter((p) => p.code === 'SCV_GODOWN_NOT_IN_BRANCH').map((p) => p.field)).toEqual(['scrap.1.intoGodownId']);
    // a Break: the From godown is the header's
    const brk = await w.buildBreak(client, doc({ mode: 'BREAK', fromGodownId: OTHER, items: [line(1, 'p2', 1, { lotId: 'x' })] }));
    expect(brk.problems.filter((p) => p.code === 'SCV_GODOWN_NOT_IN_BRANCH').map((p) => p.field)).toEqual(['header.fromGodownId']);
  });
});

describe('StockConversionWorker — a Break', () => {
  const HAMPER = fact({ itemId: 'h', itemName: 'Diwali Combo', baseUnitName: 'Box' });
  const KAJU = fact({ itemId: 'kaju', itemName: 'Kaju Katli B', baseUnitName: 'Box' });
  const CHOC = fact({ itemId: 'choc', itemName: 'Chocolate Gift Box', baseUnitName: 'Box' });
  const SRC: ScvSourceMake = { scvId: 'mk', accYear: '2026-2027', refno: 'SCV/2026-2027/D9/00003', docDate: '2026-11-24', outSvhId: 'out', lineId: 'l1', lineNo: 1, qty: D(25), costRate: D('336.28') };
  const fx: Fixture = {
    facts: [HAMPER, KAJU, CHOC],
    recipes: [{ itemId: 'h', lineNo: 1, choiceNo: 1, inputItemId: 'kaju', qty: 1, lossPct: 0 }],
    lots: { HL: { itemId: 'h', batchNo: 'D9-00003', expiryDate: '2026-11-25' }, KB: { itemId: 'kaju', batchNo: 'KB1015', expiryDate: '2026-11-25' }, CG: { itemId: 'choc', batchNo: 'CG0820', expiryDate: '2027-08-20' } },
    source: { HL: SRC },
    sourceUses: [
      { inputItemId: 'kaju', per1: 1, outLineNo: 1, recipeLineNo: 1 },
      { inputItemId: 'choc', per1: 1, outLineNo: 2, recipeLineNo: 2 },
    ],
    outRows: [
      { lineNo: 1, lotId: 'KB', qty: 25, rate: 190 },
      { lineNo: 2, lotId: 'CG', qty: 25, rate: 80 },
    ],
    onHand: { 'h#HL': 25 },
  };
  const brk = (items: ReturnType<typeof line>[], back: NormalDoc['back'] = []) =>
    doc({ mode: 'BREAK', docDate: '2026-11-28', fromGodownId: MAIN, items, back });

  it('works the default back from the source Make, EXPIRED when the lot expired before the Break', async () => {
    const { w, client } = worker(fx);
    const work = await w.buildBreak(client, brk([line(1, 'h', 12, { lotId: 'HL' })]));
    expect(codes(work)).toEqual([]);
    // parked 2 (fix batch 2): a draft's back rows answer inStock null (never read), per1 from the source use
    const out = presentWork(work, null);
    expect(out.inputs.map((r) => [r.inStock, r.per1])).toEqual([
      [null, 1],
      [null, 1],
    ]);
    expect(work.backs.map((b) => [b.inputItemId, b.backDefault.toFixed(0), b.bucket, b.rateWot.toFixed(2)])).toEqual([
      ['kaju', '12', 'EXPIRED', '190.00'],
      ['choc', '12', 'SALEABLE', '80.00'],
    ]);
  });

  it('a live bird made from a live bird is not broken: a Break has no birds; every other item breaks as before', async () => {
    const live = (over: Partial<Fixture>, hamper = true, kaju = true): Fixture => ({ ...fx, facts: [{ ...HAMPER, countWithWeight: hamper }, { ...KAJU, countWithWeight: kaju }, CHOC], ...over });
    const run = async (f: Fixture) => {
      const { w, client } = worker(f);
      return w.buildBreak(client, brk([line(1, 'h', 12, { lotId: 'HL' })]));
    };
    const refused = { code: 'SHOP_INWARD_NOT_LIVE_ITEMS', rule: 'BREAK', field: 'items.1', line: 1, stage: 'POST', status: 422, params: { item: 'Diwali Combo', input: 'Kaju Katli B' } };
    expect((await run(live({}))).problems).toMatchObject([refused]);
    // also when nothing could come back, or more is broken than is there: this is the reason to show
    expect((await run(live({ outRows: [], onHand: {} }))).problems).toMatchObject([refused]);
    const plain = await run(fx);
    for (const [h, k] of [[true, false], [false, true]]) {
      const work = await run(live({}, h, k));
      expect(work.problems).toEqual([]);
      expect(work.backs.map((b) => [b.lotId, b.back.toFixed(), b.rateWot.toFixed()])).toEqual(plain.backs.map((b) => [b.lotId, b.back.toFixed(), b.rateWot.toFixed()]));
    }
  });

  it('refuses: SCV_BREAK_LOT_REQUIRED, SCV_BREAK_NOT_MADE_HERE, SCV_BREAK_ABOVE_STOCK, SCV_BREAK_BACK_ABOVE', async () => {
    const { w, client } = worker(fx);
    expect(codes(await w.buildBreak(client, brk([line(1, 'h', 1)])))).toEqual(['SCV_BREAK_LOT_REQUIRED']);
    expect(codes(await w.buildBreak(client, brk([line(1, 'kaju', 1, { lotId: 'KB' })])))).toEqual(['SCV_BREAK_NOT_MADE_HERE']);
    expect(codes(await w.buildBreak(client, brk([line(1, 'h', 30, { lotId: 'HL' })])))).toEqual(['SCV_BREAK_ABOVE_STOCK']);
    expect(codes(await w.buildBreak(client, brk([line(1, 'h', 12, { lotId: 'HL' })], [{ inputItemId: 'choc', lotId: 'CG', back: D(13) }])))).toEqual(['SCV_BREAK_BACK_ABOVE']);
  });

  it('U3: scrap worth more than what was broken → 422 SCV_SCRAP_ABOVE_INPUT at the scrap Qty (and again on the post\'s ledger value)', async () => {
    const CHOCD = fact({ itemId: 'chocd', itemName: 'Chocolate Box Damaged', baseUnitName: 'Box', isScrap: true, scrapRate: D(10), scrapOfItemId: 'choc' });
    const { w, client } = worker({ ...fx, facts: [...fx.facts, CHOCD] });
    const scrap = (rate: number) => [{ lineNo: 1, itemId: 'chocd', fromInputItemId: 'choc', qty: D(1), rate: D(rate), intoGodownId: null }];
    // 12 × 336.28 = 4,035.36 broken (the source Make's cost); a damaged box typed at 5,000.00
    const above = await w.buildBreak(client, { ...brk([line(1, 'h', 12, { lotId: 'HL' })]), scrap: scrap(5000) });
    expect(above.problems).toEqual([
      expect.objectContaining({
        code: 'SCV_SCRAP_ABOVE_INPUT',
        field: 'scrap.1.qty',
        status: 422,
        stage: 'SAVE',
        params: { scrap: 'Chocolate Box Damaged', scrapValue: '5,000.00', input: 'Diwali Combo', outValue: '4,035.36' },
      }),
    ]);
    const fine = await w.buildBreak(client, { ...brk([line(1, 'h', 12, { lotId: 'HL' })]), scrap: scrap(4000) });
    expect(codes(fine)).toEqual([]);
    w.recostBreak(fine, [{ lineNo: 1, splitNo: 1, lotId: 'HL', batchNo: null, expiryDate: null, qty: D(12), rateWot: D(300), valueWot: D('3600.00') }]);
    expect(fine.problems).toEqual([expect.objectContaining({ code: 'SCV_SCRAP_ABOVE_INPUT', params: expect.objectContaining({ outValue: '3,600.00' }) })]);
  });
});

describe('StockConversionWorker — a cleaning (meat shop step 4)', () => {
  const LIVE = fact({ itemId: 'live', itemName: 'LIVE BROILER', countWithWeight: true, countMinKg: D(1.5), countMaxKg: D(3) });
  const MEAT = fact({ itemId: 'meat', itemName: 'BROILER MEAT' });
  const birds: Fixture = {
    facts: [LIVE, MEAT, SUGAR, P1],
    recipes: [
      { itemId: 'meat', lineNo: 1, choiceNo: 1, inputItemId: 'live', qty: 1, lossPct: 48.59 },
      { itemId: 'p1', lineNo: 1, choiceNo: 1, inputItemId: 'sugar', qty: 1, lossPct: 1 },
    ],
    holdings: { [`live@${MAIN}`]: [{ lotId: 'L', available: 629, rate: 116.15 }] },
    onHand: { [`live@${MAIN}`]: 629 },
    arrivals: { live: 2.111 },
  };
  const clean = (input: Record<string, unknown>, over: Partial<NormalDoc> = {}) =>
    doc({ packedByEmpId: 'kumar', items: [line(1, 'meat', 28.5)], inputs: [{ inputItemId: 'live', fromGodownId: null, actualUsed: null, ...input }], ...over });
  const run = (d: NormalDoc, fx: Fixture = birds) => {
    const { w, client } = worker({ ...fx, employees: { kumar: { name: 'KUMAR', companyId: CO } } });
    return w.buildMake(client, d);
  };

  it('takes the live kg from birds × the last receipt, and puts the cleaning loss into the cost', async () => {
    const w = await run(clean({ count: 20 }));
    expect(codes(w)).toEqual([]);
    const row = presentWork(w, null).inputs[0];
    expect(row).toMatchObject({ countWithWeight: true, count: 20, perCount: 2.111, weighed: false, actualUsed: null, actualUsedDefault: 42.22, madePct: 67.5, check: 'WITHIN' });
    expect(w.lines[0].costRate.toFixed(2)).toBe('172.06');
  });

  it('keeps a typed kg over the average', async () => {
    const row = presentWork(await run(clean({ count: 20, actualUsed: D(41.5) })), null).inputs[0];
    expect(row).toMatchObject({ weighed: true, actualUsed: 41.5, perCount: 2.111, madePct: 68.7 });
  });

  it('names what is missing, for the post only: a draft still saves', async () => {
    const w = await run(clean({}, { packedByEmpId: null }));
    expect(codes(w)).toEqual(['SCV_COUNT_REQUIRED', 'SCV_CLEANED_BY_REQUIRED']);
    expect(w.problems.every((p) => p.stage === 'POST')).toBe(true);
  });

  it('asks for the kg when no receipt says what a bird weighs', async () => {
    expect(codes(await run(clean({ count: 20 }), { ...birds, arrivals: {} }))).toEqual(['SCV_COUNT_KG_REQUIRED']);
    expect(codes(await run(clean({ count: 20, actualUsed: D(42) }), { ...birds, arrivals: {} }))).toEqual([]);
  });

  it('asks about a typed kg outside the limits; refuses it when the setting says so', async () => {
    const ask = await run(clean({ count: 20, actualUsed: D(80) }, { items: [line(1, 'meat', 54)] }));
    expect(codes(ask)).toEqual(['SCV_COUNT_KG_OUTSIDE']);
    expect(thrown(() => refuse(ask.problems, {}))).toMatchObject({ status: 409, codes: ['SCV_COUNT_KG_OUTSIDE'] });
    expect(() => refuse(ask.problems, { confirmKgPerCount: true })).not.toThrow();
    const no = await run(clean({ count: 20, actualUsed: D(80) }, { items: [line(1, 'meat', 54)] }), { ...birds, settings: { 'meatshop.kg_per_bird_check': 'REFUSE' } });
    expect(thrown(() => refuse(no.problems, { confirmKgPerCount: true }))).toMatchObject({ status: 422, codes: ['SCV_COUNT_KG_OUTSIDE'] });
  });

  it('asks when the meat is too low, and refuses more meat than live kg', async () => {
    const low = await run(clean({ count: 20 }, { items: [line(1, 'meat', 25)] }));
    expect(low.problems).toMatchObject([{ code: 'SCV_LOSS_ABOVE_ALLOWED', confirm: 'LOSS' }]);
    const over = await run(clean({ count: 20 }, { items: [line(1, 'meat', 45)] }));
    expect(over.problems).toMatchObject([{ code: 'SCV_ACTUAL_BELOW_NEEDED', rule: 'CLEANING' }]);
  });

  it("works a stored draft on its own kg a bird, not a newer receipt's", async () => {
    const w = await run(clean({ count: 20, actualUsed: D(40), perCount: D(2) }));
    expect(presentWork(w, null).inputs[0]).toMatchObject({ perCount: 2, weighed: false, actualUsed: null, actualUsedDefault: 40 });
  });

  it('keeps a draft\'s birds when the item\'s tick is taken off before the post', async () => {
    const w = await run(clean({ count: 20, actualUsed: D(40), perCount: D(2) }), { ...birds, facts: [{ ...LIVE, countWithWeight: false }, MEAT] });
    expect(presentWork(w, null).inputs[0]).toMatchObject({ count: 20, perCount: 2, actualUsedDefault: 40 });
  });

  it('leaves every other Make alone, a sent count too', async () => {
    const w = await run(doc({ items: [line(1, 'p1', 10)], inputs: [{ inputItemId: 'sugar', fromGodownId: null, actualUsed: null, count: 5 }] }));
    expect(codes(w)).toEqual([]);
    expect(presentWork(w, null).inputs[0]).toMatchObject({ countWithWeight: false, count: null, perCount: null, weighed: null, madePct: null });
  });
});

describe('StockConversionWorker — a Shop inward (meat shop step 8b)', () => {
  const A1 = fact({ itemId: 'a1', itemName: 'LIVE BROILER', countWithWeight: true, countMinKg: D(1.5), countMaxKg: D(3) });
  const CUT = fact({ itemId: 'cut', itemName: 'BROILER CUTTING', countWithWeight: true, packingCharge: D(2), sticker: true });
  const world: Fixture = {
    facts: [A1, CUT, SUGAR],
    recipes: [{ itemId: 'cut', lineNo: 1, choiceNo: 1, inputItemId: 'a1', qty: 1, lossPct: 0 }],
    holdings: { [`a1@${MAIN}`]: [{ lotId: 'L1', available: 100, rate: 114.9 }, { lotId: 'L2', available: 529, rate: 116.153 }] },
    onHand: { [`a1@${MAIN}`]: 629 },
    arrivals: { a1: 2.111 },
  };
  const inward = (kg: number, input: Record<string, unknown>, over: Partial<NormalDoc> = {}) =>
    doc({ packedByEmpId: 'kumar', items: [line(1, 'cut', kg)], inputs: [{ inputItemId: 'a1', fromGodownId: null, actualUsed: null, ...input }], ...over });
  const run = (d: NormalDoc, fx: Fixture = world) => {
    const { w, client } = worker({ ...fx, employees: { kumar: { name: 'KUMAR', companyId: CO } } });
    return w.buildMake(client, d);
  };

  it('birds, kg and rupees are the same on both sides: no loss, no packing, no stickers, whatever the item card says', async () => {
    for (const actualUsed of [null, D(251.3)]) {
      const w = await run(inward(251.3, { count: 120, actualUsed }));
      expect(codes(w)).toEqual([]);
      const row = presentWork(w, null).inputs[0];
      expect(row).toMatchObject({ count: 120, perCount: 2.111, actualUsedDefault: 251.3 });
      expect(w.lines[0].value.toFixed(2)).toBe(w.inputs[0].outValue.toFixed(2));
      expect(w.lines[0]).toMatchObject({ packingValue: D(0), stickers: 0 });
    }
  });

  it('says that the item made is counted with weight; a meat item is not', async () => {
    expect(presentWork(await run(inward(251.3, { count: 120 })), null).items[0].countWithWeight).toBe(true);
    const { w, client } = worker(picture4);
    expect(presentWork(await w.buildMake(client, repack()), null).items.map((i) => i.countWithWeight)).toEqual([false, false, false, false]);
  });

  it('another kg used than made is refused: the same birds weigh the same', async () => {
    const w = await run(inward(251.3, { count: 120, actualUsed: D(255) }));
    expect(w.problems).toMatchObject([{ code: 'SHOP_INWARD_KG_REQUIRED', rule: 'SAME_KG', field: 'inputs.1.actualUsed', stage: 'POST', status: 422 }]);
  });

  it('asks about the kg a bird, also when nothing was typed as used; refuses it when the setting says so', async () => {
    const w = await run(inward(480, { count: 120 }));
    expect(codes(w)).toEqual(['SCV_COUNT_KG_OUTSIDE']);
    expect(() => refuse(w.problems, { confirmKgPerCount: true })).not.toThrow();
    const no = await run(inward(480, { count: 120 }), { ...world, settings: { 'meatshop.kg_per_bird_check': 'REFUSE' } });
    expect(thrown(() => refuse(no.problems, { confirmKgPerCount: true }))).toMatchObject({ status: 422 });
  });

  it('names the missing birds and who took them, in its own words', async () => {
    const w = await run(inward(251.3, {}, { packedByEmpId: null }));
    expect(w.problems).toMatchObject([{ code: 'SCV_COUNT_REQUIRED' }, { code: 'SCV_CLEANED_BY_REQUIRED', message: 'Pick who took the birds.' }]);
  });

  it('a scrap line would take kg and rupees off the birds: refused at the post; an empty bag is not suggested', async () => {
    const LIMP = fact({ itemId: 'dust', itemName: 'FEATHERS', isScrap: true, scrapRate: D(20) });
    const scrap = (qty: number) => [{ lineNo: 1, itemId: 'dust', fromInputItemId: null, qty: D(qty), rate: null, intoGodownId: null }];
    const w = await run(inward(200, { count: 95 }, { scrap: scrap(5) }), { ...world, facts: [...world.facts, LIMP] });
    expect(w.problems).toMatchObject([{ code: 'SHOP_INWARD_NOT_LIVE_ITEMS', rule: 'SCRAP', field: 'scrap.1', stage: 'POST', status: 422, params: { item: 'BROILER CUTTING', input: 'LIVE BROILER' } }]);
    expect(codes(await run(inward(200, { count: 95 }, { scrap: scrap(0) }), { ...world, facts: [...world.facts, LIMP] }))).toEqual([]);
    const bagged = await run(inward(200, { count: 95 }), { ...world, facts: [{ ...A1, bigFactor: D(50) }, CUT, SUGAR, BAG], settings: { 'inventory.empty_bag_item': BAG_ID } });
    expect([codes(bagged), bagged.scrap]).toEqual([[], []]);
    expect(bagged.lines[0].value.toFixed(2)).toBe(bagged.inputs[0].outValue.toFixed(2));
  });

  it('works without a receipt: the kg is on the scale', async () => {
    const w = await run(inward(251.3, { count: 120 }), { ...world, arrivals: {} });
    expect(codes(w)).toEqual([]);
    expect(presentWork(w, null).inputs[0]).toMatchObject({ count: 120, perCount: null });
  });

  it('a recipe that is not 1 kg for 1 kg, or a second input, could lose the birds: refused at the post', async () => {
    const half = await run(inward(100, { count: 50 }), { ...world, recipes: [{ ...world.recipes[0], qty: 0.5 }] });
    expect(half.problems).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'SHOP_INWARD_NOT_LIVE_ITEMS', rule: 'ONE_FOR_ONE', stage: 'POST' })]));
    const two = await run(inward(100, { count: 50 }), { ...world, recipes: [...world.recipes, { itemId: 'cut', lineNo: 2, choiceNo: 1, inputItemId: 'sugar', qty: 1, lossPct: 0 }] });
    expect(codes(two)).toContain('SHOP_INWARD_NOT_LIVE_ITEMS');
  });
});

describe('StockConversionWorker — a Shop outward (meat shop step 8b)', () => {
  const A1 = fact({ itemId: 'a1', itemName: 'LIVE BROILER', countWithWeight: true, countMinKg: D(5), packingCharge: D(3), sticker: true });
  const CUT = fact({ itemId: 'cut', itemName: 'BROILER CUTTING', countWithWeight: true, countMinKg: D(0.8), countMaxKg: D(4) });
  // the item card says cutting is made from the store bird, and nothing the other way
  const world: Fixture = {
    facts: [A1, CUT, SUGAR],
    recipes: [{ itemId: 'cut', lineNo: 1, choiceNo: 1, inputItemId: 'a1', qty: 1, lossPct: 0 }],
    holdings: { [`cut@${MAIN}`]: [{ lotId: 'C', available: 120, rate: 117.5 }] },
    onHand: { [`cut@${MAIN}`]: 120 },
    arrivals: { cut: 2.1, a1: 9 },
  };
  const back = (kg: number, count: number | null = 30, over: Partial<NormalDoc> = {}, pick = { recipeLineNo: SHOP_OUTWARD_LINE, inputItemId: 'cut' }) =>
    doc({ packedByEmpId: 'kumar', items: [line(1, 'a1', kg, { choices: [pick] })], inputs: [{ inputItemId: 'cut', fromGodownId: MAIN, actualUsed: D(kg), count }] as never, ...over });
  const run = (d: NormalDoc, fx: Fixture = world) => {
    const { w, client } = worker({ ...fx, employees: { kumar: { name: 'KUMAR', companyId: CO } } });
    return w.buildMake(client, d);
  };

  it('60 kg / 30 birds out of a mix of 117.50 come back at 7,050.00, birds and kg the same on both sides', async () => {
    const w = await run(back(60));
    expect(codes(w)).toEqual([]);
    expect([w.inputs[0].outValue.toFixed(2), w.lines[0].value.toFixed(2), w.lines[0].costRate.toFixed(2)]).toEqual(['7050.00', '7050.00', '117.50']);
    const out = presentWork(w, null);
    expect(out.header.shopMove).toBe('OUTWARD');
    expect(out.items).toMatchObject([{ itemId: 'a1', qty: 60, countWithWeight: true, packingValue: 0, stickers: 0 }]);
    // the kg a bird is the cutting bird's
    expect(out.inputs).toMatchObject([{ inputItemId: 'cut', count: 30, perCount: 2.1, actualUsed: 60, countWithWeight: true }]);
  });

  it('the draft goes on as an outward at its post, whatever the item cards say by then', async () => {
    const first = await run(back(60));
    const frozen = first.lines[0].uses.map((u) => ({ itemLineNo: 1, recipeLineNo: u.recipeLineNo, choiceNo: u.choiceNo, inputItemId: u.inputItemId, per1: u.per1, lossPct: u.lossPct, needed: u.needed }));
    const w = await run(back(60, 30, { frozen, items: [line(1, 'a1', 60)] }), { ...world, recipes: [] });
    expect(codes(w)).toEqual([]);
    expect(presentWork(w, null).header.shopMove).toBe('OUTWARD');
  });

  it("asks by the cutting item's kg limits, not the store item's; wants birds and a person as an inward", async () => {
    expect((await run(back(60, 10))).problems).toMatchObject([{ code: 'SCV_COUNT_KG_OUTSIDE', confirm: 'KG', params: { input: 'BROILER CUTTING' } }]);
    expect(codes(await run(back(60, null, { packedByEmpId: null })))).toEqual(['SCV_COUNT_REQUIRED', 'SCV_CLEANED_BY_REQUIRED']);
  });

  it('more kg than the cutting stock has: the usual shortage, by its Stock policy', async () => {
    const w = await run(back(130, 60), { ...world, policies: { cut: { allowNegative: 'BLOCK' } } });
    expect(w.problems).toMatchObject([{ code: 'SCV_INPUT_SHORT', params: { input: 'BROILER CUTTING', have: '120', needed: '130' } }]);
  });

  it('only a pair of live birds, 1 for 1 on the card of the cutting item; without the outward line it is an item with no Made from', async () => {
    const refused = [{ code: 'SHOP_INWARD_NOT_LIVE_ITEMS', rule: 'ONE_FOR_ONE', field: 'items.1.choices', stage: 'SAVE' }];
    for (const fx of [{ recipes: [] }, { recipes: [{ ...world.recipes[0], qty: 0.5 }] }, { facts: [A1, { ...CUT, countWithWeight: false }] }, { facts: [{ ...A1, countWithWeight: false }, CUT] }]) {
      expect((await run(back(60), { ...world, ...fx })).problems).toMatchObject(refused);
    }
    expect(codes(await run(back(60, 30, {}, { recipeLineNo: 1, inputItemId: 'cut' })))).toContain('SCV_ITEM_NO_RECIPE');
  });

  it('an inward says INWARD, every other Make nothing', async () => {
    const inward = doc({ packedByEmpId: 'kumar', items: [line(1, 'cut', 10)], inputs: [{ inputItemId: 'a1', fromGodownId: null, actualUsed: null, count: 2 }] as never });
    expect(presentWork(await run(inward), null).header.shopMove).toBe('INWARD');
    const { w, client } = worker(picture4);
    expect('shopMove' in presentWork(await w.buildMake(client, repack()), null).header).toBe(false);
  });
});

describe('a Shop inward and outward through /save, the stored rows and /post (meat shop step 8b)', () => {
  const A1 = fact({ itemId: 'a1', itemName: 'LIVE BROILER', countWithWeight: true, countMinKg: D(1), countMaxKg: D(4) });
  const CUT = fact({ itemId: 'cut', itemName: 'BROILER CUTTING', countWithWeight: true, countMinKg: D(1), countMaxKg: D(4) });
  const SKIN = fact({ itemId: 'skin', itemName: 'SKIN', isScrap: true, scrapRate: D(5) });
  const world: Fixture = {
    facts: [A1, CUT, SKIN],
    recipes: [{ itemId: 'cut', lineNo: 1, choiceNo: 1, inputItemId: 'a1', qty: 1, lossPct: 0 }],
    holdings: { [`a1@${MAIN}`]: [{ lotId: 'A', available: 50, rate: 100 }], [`cut@${MAIN}`]: [{ lotId: 'C', available: 50, rate: 100 }] },
    onHand: { [`a1@${MAIN}`]: 50, [`cut@${MAIN}`]: 50 },
    arrivals: { a1: 2, cut: 2 },
    employees: { kumar: { name: 'KUMAR', companyId: CO } },
  };

  /** The real service, worker and store over rows in memory; a transaction that throws leaves them as they were. */
  function shop(fx: Fixture = world) {
    const { w, client } = worker(fx);
    type Row = Record<string, unknown>;
    let db: { header: Row | null; rows: Record<string, Row[]> } = { header: null, rows: {} };
    const table = (name: string) => ({
      createMany: async ({ data }: { data: Row[] }) => void (db.rows[name] = [...(db.rows[name] ?? []), ...data]),
      deleteMany: async () => void (db.rows[name] = []),
      findMany: async () => db.rows[name] ?? [],
    });
    const tx = {
      ...(client as object),
      $queryRaw: async () => [{ n: 1n }],
      stockConversion: {
        create: async ({ data }: { data: Row }) => {
          db.header = { ...data, scvId: 'scv-1' };
          return { scvId: 'scv-1' };
        },
        update: async ({ data }: { data: Row }) => void (db.header = { ...db.header, ...data }),
      },
      stockConversionItem: table('item'), stockConversionUse: table('use'), stockConversionInput: table('input'), stockConversionScrap: table('scrap'),
    };
    const prisma = {
      ...tx,
      $transaction: async (fn: (t: unknown) => Promise<unknown>) => {
        const before = { header: db.header, rows: { ...db.rows } };
        try {
          return await fn(tx);
        } catch (e) {
          db = before;
          throw e;
        }
      },
    };
    const gateway = (w as unknown as { gateway: object }).gateway;
    const store = new StockConversionStore(gateway as never);
    jest.spyOn(store, 'header').mockImplementation(async () => {
      const h = db.header;
      return h && ({
        scvId: 'scv-1', accYear: h.scvAccYear, companyId: h.scvCompanyId, branchId: h.scvBranchId, deviceId: h.scvDeviceId, mode: h.scvMode, slno: h.scvSlno, refno: h.scvRefno,
        docDate: '2026-12-26', docDatetime: new Date(), toGodownId: h.scvToGodownId, fromGodownId: null, packedByEmpId: h.scvPackedByEmpId, remarks: null, status: h.scvStatus, versionNo: 1,
        outSvhId: null, inSvhId: null, accVoucherId: null, postedOn: null, cancelledOn: null, cancelReason: null, deviceCode: 'D9', packedByName: 'KUMAR', isTest: false, inwardId: null, inwardRefno: null,
      } as never);
    });
    const svc = new StockConversionService(
      prisma as never, { getUserId: () => 'u' } as never, w as never, gateway as never, store as never, {} as never, {} as never, {} as never, {} as never,
      { logDocumentRevision: jest.fn() } as never, { checkDocDate: jest.fn(async () => []) } as never,
    );
    // the ledger is not in memory: a post that comes this far was not refused
    jest.spyOn(svc as never, 'shadow' as never).mockRejectedValue(new Error('REACHED THE LEDGER') as never);
    return { svc, db: () => db };
  }

  const scope = { accYear: '2026-2027', companyId: CO, branchId: BR };
  const body = (way: 'INWARD' | 'OUTWARD', o: { used?: number | null; count?: number | null; by?: string | null; scrap?: object[]; post?: boolean }) => {
    const [made, from, recipeLineNo] = way === 'INWARD' ? ['cut', 'a1', 1] : ['a1', 'cut', SHOP_OUTWARD_LINE];
    return {
      header: { ...scope, deviceId: 'dev', mode: 'MAKE', docDate: '2026-12-26', toGodownId: MAIN, packedByEmpId: o.by === undefined ? 'kumar' : o.by, post: o.post === true },
      items: [{ lineNo: 1, itemId: made, qty: 4, choices: [{ recipeLineNo, inputItemId: from }] }],
      inputs: [{ inputItemId: from, fromGodownId: MAIN, count: o.count === undefined ? 2 : o.count, actualUsed: o.used === undefined ? 4 : o.used }],
      scrap: o.scrap ?? [],
    } as never;
  };
  const problemsOf = async (p: Promise<unknown>) => {
    const e = (await p.then(() => null, (x: unknown) => x)) as { getStatus?(): number; getResponse(): { errors: Array<{ code: string; rule?: string; params?: object }> } } | null;
    if (!e?.getStatus) return e;
    return [e.getStatus(), ...e.getResponse().errors.map((x) => [x.code, x.rule].filter(Boolean).join(' '))];
  };
  const LEDGER = new Error('REACHED THE LEDGER');
  const post = (s: ReturnType<typeof shop>) => s.svc.post({ ...scope, scvId: 'scv-1' } as never);

  describe.each(['INWARD', 'OUTWARD'] as const)('%s', (way) => {
    it.each([5, 3, 0])('4 kg made, %d kg typed as used: refused by save + post with nothing written; the draft keeps it and its post refuses too', async (used) => {
      const at = shop();
      expect(await problemsOf(at.svc.save(body(way, { used, post: true })))).toEqual([422, 'SHOP_INWARD_KG_REQUIRED SAME_KG']);
      expect(at.db().header).toBeNull();
      expect(Object.values(at.db().rows).flat()).toEqual([]);

      const s = shop();
      const { document } = await s.svc.save(body(way, { used }));
      expect(document.inputs[0]).toMatchObject({ actualUsed: used, count: 2 });
      expect(String(s.db().rows.input[0].scvnActualQty)).toBe(String(used));
      expect(await problemsOf(post(s))).toEqual([422, 'SHOP_INWARD_KG_REQUIRED SAME_KG']);
      // corrected in the draft: it posts
      await s.svc.save({ ...(body(way, { used: 4 }) as { header: object }), header: { ...(body(way, {}) as { header: object }).header, scvId: 'scv-1' } } as never);
      expect(await problemsOf(post(s))).toEqual(LEDGER);
    });

    it.each([4, null])('the same kg typed, or left blank (%s), goes on to the ledger, from the save and from a draft', async (used) => {
      expect(await problemsOf(shop().svc.save(body(way, { used, post: true })))).toEqual(LEDGER);
      const s = shop();
      await s.svc.save(body(way, { used }));
      expect(await problemsOf(post(s))).toEqual(LEDGER);
    });

    it.each([
      ['a scrap line', { scrap: [{ itemId: 'skin', fromInputItemId: way === 'INWARD' ? 'a1' : 'cut', qty: 0.2 }] }, [422, 'SHOP_INWARD_NOT_LIVE_ITEMS SCRAP'], world],
      ['no birds', { count: null }, [422, 'SCV_COUNT_REQUIRED'], world],
      ['nobody took them', { by: null }, [422, 'SCV_CLEANED_BY_REQUIRED'], world],
      ['a kg a bird outside the limits', { count: 1 }, [409, 'SCV_COUNT_KG_OUTSIDE'], { ...world, facts: [A1, CUT].map((f) => ({ ...f, countMaxKg: D(3) })) }],
    ])('%s: the same refusal by /validate, by save + post and by the post of the draft', async (_t, over, want, fx) => {
      const shown = await shop(fx as Fixture).svc.validate(body(way, over));
      expect(shown.problems?.map((x) => x.code)).toContain(String(want[1]).split(' ')[0]);
      expect(await problemsOf(shop(fx as Fixture).svc.save(body(way, { ...over, post: true })))).toEqual(want);
      const s = shop(fx as Fixture);
      await s.svc.save(body(way, over));
      expect(await problemsOf(post(s))).toEqual(want);
    });
  });

  it("the inward of a test, and an entry of the phone, are refused the same way", async () => {
    const inward = body('INWARD', { used: 5, post: true }) as { header: object };
    const paper = { ...inward, header: { ...inward.header, newScvId: 'scv-1' } } as never;
    const options = { phone: true, docTime: new Date() };
    const s = shop();
    expect(await problemsOf(s.svc.saveTogether([{ dto: paper, mark: { test: true } }], options))).toEqual([422, 'SHOP_INWARD_KG_REQUIRED SAME_KG']);
    expect(await problemsOf(s.svc.save(paper, options))).toEqual([422, 'SHOP_INWARD_KG_REQUIRED SAME_KG']);
    expect(s.db().header).toBeNull();
  });

  it('a Made from that is not 1 for 1 stays refused at the post of its draft', async () => {
    const fx = { ...world, recipes: [{ ...world.recipes[0], qty: 0.5 }] };
    const s = shop(fx);
    await s.svc.save(body('INWARD', { used: 2 }));
    expect(await problemsOf(post(s))).toEqual([422, 'SHOP_INWARD_NOT_LIVE_ITEMS ONE_FOR_ONE']);
  });
});
