import { Prisma } from '@prisma/client';
import { StockConversionService, normalize, refuse } from './stock-conversion.service';
import { StockConversionStore } from './stock-conversion.store';
import { D } from './stock-conversion.rules';
import type { ScvHeaderRow } from './stock-conversion.store';
import type { ScvProblem, Work } from './stock-conversion.worker';
import { presentWork } from './stock-conversion.present';

jest.mock('../stock-voucher/stock-voucher-numbering.helper', () => ({
  ...jest.requireActual('../stock-voucher/stock-voucher-numbering.helper'),
  resolveDeviceCode: jest.fn(async () => 'D9'),
}));
jest.mock('src/common/txn-status-log/txn-status-log.helper', () => ({
  ...jest.requireActual('src/common/txn-status-log/txn-status-log.helper'),
  appendTxnStatusLog: jest.fn(async () => ({})),
}));

/**
 * Kit phase 1 B1 — the service's own refusals (plan §10.4) and the accounts gate (N2):
 * SCV_NOT_FOUND, SCV_NOT_DRAFT, SCV_MODE_LOCKED, SCV_CANCEL_REASON_REQUIRED, SCV_CANCEL_OUTPUT_USED,
 * SCV_NUMBER_TAKEN (a partition's unique index mapped back to ux_scv_slno), the refusal order and
 * the confirm flags, PERPETUAL vs PERIODIC. The worker's refusals: stock-conversion.worker.spec.ts.
 */

const p = (over: Partial<ScvProblem>): ScvProblem => ({ code: 'X', field: 'f', line: null, message: 'm', status: 422, stage: 'SAVE', ...over });
const caught = (fn: () => unknown): { status: number; body: { errors: Array<{ code: string; params?: unknown }> } } => {
  try {
    fn();
  } catch (e) {
    const err = e as { getStatus(): number; getResponse(): unknown };
    return { status: err.getStatus(), body: err.getResponse() as never };
  }
  throw new Error('did not throw');
};

const header = (over: Partial<ScvHeaderRow> = {}): ScvHeaderRow =>
  ({
    scvId: 'scv-1',
    accYear: '2026-2027',
    companyId: 'co',
    branchId: 'br',
    deviceId: 'dev',
    sessionId: null,
    mode: 'MAKE',
    slno: BigInt(12),
    refno: 'SCV/2026-2027/D9/00012',
    docDate: '2026-11-24',
    docDatetime: new Date(),
    toGodownId: 'g',
    fromGodownId: null,
    packedByEmpId: null,
    remarks: null,
    status: 'DRAFT',
    versionNo: 1,
    outSvhId: null,
    inSvhId: 'in-1',
    accVoucherId: null,
    postedOn: null,
    cancelledOn: null,
    cancelReason: null,
    madeQty: new Prisma.Decimal(0),
    inputValue: new Prisma.Decimal(0),
    packingValue: new Prisma.Decimal(0),
    scrapValue: new Prisma.Decimal(0),
    writtenOffValue: new Prisma.Decimal(0),
    madeValue: new Prisma.Decimal(0),
    deviceCode: 'D9',
    packedByName: null,
    createdBy: null,
    ...over,
  }) as ScvHeaderRow;

function service(over: Record<string, unknown> = {}) {
  const tx = { stockConversion: { update: jest.fn() } };
  const prisma = {
    $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)),
    $queryRaw: jest.fn(async () => [{ parentIndex: 'ux_scv_slno' }]),
  };
  const store = {
    header: jest.fn(async () => header()),
    children: jest.fn(async () => ({ items: [], uses: [], inputs: [], scrap: [] })),
    toNormal: jest.fn(),
    storedHeader: jest.fn(),
  };
  const deps = {
    prisma,
    requestContext: { getUserId: () => '019e441b-6e48-7918-b246-b857ffb35db1' },
    worker: {},
    gateway: { voucherTypeId: jest.fn(async () => 114), items: jest.fn(async () => new Map()), lots: jest.fn(async () => new Map()), names: jest.fn(async () => ({ godown: new Map([['g', { name: 'Main Godown' }]]) })), lotOnHand: jest.fn(async () => D(0)) },
    store,
    stockPosting: { cancel: jest.fn() },
    voucherPosting: { postLegs: jest.fn(async () => ({ voucherId: 'avh-1' })), reverseLegs: jest.fn() },
    cogs: { cogsMode: jest.fn(async () => 'PERPETUAL') },
    prices: { undo: jest.fn(async () => []) },
    audit: { logDocumentRevision: jest.fn() },
    // txn date rule (15-12): no date refusal here; the rule itself is stock-conversion-dates.spec.ts
    txnDate: { checkDocDate: jest.fn(async () => []) },
    ...over,
  };
  const svc = new StockConversionService(
    deps.prisma as never,
    deps.requestContext as never,
    deps.worker as never,
    deps.gateway as never,
    deps.store as never,
    deps.stockPosting as never,
    deps.voucherPosting as never,
    deps.cogs as never,
    deps.prices as never,
    deps.audit as never,
    deps.txnDate as never,
  );
  return { svc, deps, tx };
}

describe('refuse(): the order and the confirm flags', () => {
  it('a 404 first, then 409, 400, 422, and the confirmables last', () => {
    const all = [p({ code: 'C', status: 409, confirm: 'LOSS' }), p({ code: 'U', status: 422 }), p({ code: 'N', status: 404 })];
    expect(caught(() => refuse(all, {})).status).toBe(404);
    expect(caught(() => refuse(all.slice(0, 2), {}))).toMatchObject({ status: 422, body: { errors: [{ code: 'U' }] } });
    expect(caught(() => refuse(all.slice(0, 1), {}))).toMatchObject({ status: 409, body: { errors: [{ code: 'C' }] } });
  });
  it('a confirmed LOSS / COST passes; the other does not', () => {
    expect(() => refuse([p({ status: 409, confirm: 'LOSS' })], { confirmAboveLoss: true })).not.toThrow();
    expect(() => refuse([p({ status: 409, confirm: 'COST' })], { confirmBelowCost: true })).not.toThrow();
    expect(caught(() => refuse([p({ code: 'SCV_PRICE_BELOW_COST', status: 409, confirm: 'COST' })], { confirmAboveLoss: true })).status).toBe(409);
  });
  it('carries line, params and rule to errors[]', () => {
    const r = caught(() => refuse([p({ code: 'SCV_SCRAP_FROM_INVALID', line: 2, params: { item: 'X' }, rule: 'MISSING' })], {}));
    expect(r.body.errors[0]).toEqual({ field: 'f', code: 'SCV_SCRAP_FROM_INVALID', message: 'm', line: 2, params: { item: 'X' }, rule: 'MISSING' });
  });
});

describe('refuse(): the 422 title (NIT 8)', () => {
  it('at a post it is "cannot be posted" even when every problem is a SAVE-stage one; at a save by the stage', () => {
    const save = [p({ code: 'SCV_ITEM_INACTIVE', stage: 'SAVE' })];
    expect(caught(() => refuse(save, { at: 'POST' })).body).toMatchObject({ message: 'This stock conversion cannot be posted' });
    expect(caught(() => refuse(save, {})).body).toMatchObject({ message: 'This stock conversion cannot be saved' });
    expect(caught(() => refuse([p({ stage: 'POST' })], {})).body).toMatchObject({ message: 'This stock conversion cannot be posted' });
  });
});

describe('StockConversionService', () => {
  it('SCV_NOT_FOUND: an entry of another branch', async () => {
    const { svc } = service();
    await expect(svc.get({ companyId: 'co', branchId: 'other', accYear: '2026-2027', scvId: 'scv-1' })).rejects.toMatchObject({
      response: { errors: [expect.objectContaining({ code: 'SCV_NOT_FOUND' })] },
    });
  });

  it('SCV_NOT_DRAFT and SCV_MODE_LOCKED on a save of a stored entry', async () => {
    const posted = service({ store: { header: jest.fn(async () => header({ status: 'POSTED' })) } });
    const body = { header: { scvId: 'scv-1', accYear: '2026-2027', companyId: 'co', branchId: 'br', deviceId: 'dev', mode: 'MAKE', docDate: '2026-11-24', toGodownId: 'g' }, items: [] } as never;
    await expect(posted.svc.save(body)).rejects.toMatchObject({
      status: 409,
      response: { errors: [expect.objectContaining({ code: 'SCV_NOT_DRAFT', params: { status: 'posted', refno: 'SCV/2026-2027/D9/00012' } })] },
    });
    const locked = service({ store: { header: jest.fn(async () => header({ mode: 'BREAK' })) } });
    await expect(locked.svc.save(body)).rejects.toMatchObject({ status: 422, response: { errors: [expect.objectContaining({ code: 'SCV_MODE_LOCKED', params: { mode: 'Break' } })] } });
  });

  it('SCV_CANCEL_REASON_REQUIRED before anything is read', async () => {
    const { svc, deps } = service();
    await expect(svc.cancel({ scvId: 'scv-1', accYear: '2026-2027', companyId: 'co', branchId: 'br', reason: '  ' })).rejects.toMatchObject({
      status: 422,
      response: { errors: [expect.objectContaining({ code: 'SCV_CANCEL_REASON_REQUIRED' })] },
    });
    expect(deps.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('SCV_CANCEL_OUTPUT_USED when a made lot no longer holds what the Make put there', async () => {
    const children = {
      items: [{ scviItemId: 'pack', scviLotId: 'lot-1', scviGodownId: 'g', scviQty: new Prisma.Decimal(30), scviBatchNo: 'D9-00012', scviLineNo: 1, scviOldPrices: null }],
      uses: [],
      inputs: [],
      scrap: [],
    };
    const { svc, deps } = service({
      store: { header: jest.fn(async () => header({ status: 'POSTED' })), children: jest.fn(async () => children) },
      gateway: {
        items: jest.fn(async () => new Map([['pack', { itemName: 'Sugar 500 g Pkt' }]])),
        lots: jest.fn(async () => new Map()),
        names: jest.fn(async () => ({ godown: new Map([['g', { name: 'Main Godown' }]]) })),
        lotOnHand: jest.fn(async () => D(18)),
      },
    });
    jest.spyOn(svc, 'document').mockResolvedValue({} as never);
    await expect(svc.cancel({ scvId: 'scv-1', accYear: '2026-2027', companyId: 'co', branchId: 'br', reason: 'wrong packs' })).rejects.toMatchObject({
      status: 409,
      response: { errors: [expect.objectContaining({ code: 'SCV_CANCEL_OUTPUT_USED', params: { qty: '12', item: 'Sugar 500 g Pkt', batch: 'D9-00012', godown: 'Main Godown' } })] },
    });
    expect(deps.stockPosting.cancel).not.toHaveBeenCalled();
  });

  it("a test's inward is cancelled only after its cleaning, also when other birds cover the kg", async () => {
    const children = { items: [{ scviItemId: 'cut', scviLotId: 'lot-1', scviGodownId: 'g', scviQty: new Prisma.Decimal('6.35'), scviBatchNo: null, scviLineNo: 1, scviOldPrices: null }], uses: [], inputs: [], scrap: [] };
    const run = (cleanings: object[], isTest = true) => {
      const $queryRaw = jest.fn(async () => cleanings);
      const made = service({
        prisma: { $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn({ stockConversion: { update: jest.fn(async () => ({})) }, $queryRaw })) },
        store: { header: jest.fn(async () => header({ status: 'POSTED', isTest })), children: jest.fn(async () => children) },
        gateway: {
          items: jest.fn(async () => new Map([['cut', { itemName: 'BROILER CUTTING' }]])), lots: jest.fn(async () => new Map()),
          names: jest.fn(async () => ({ godown: new Map([['g', { name: 'Main Godown' }]]) })), lotOnHand: jest.fn(async () => D(500)),
        },
      });
      jest.spyOn(made.svc, 'document').mockResolvedValue({} as never);
      return { ...made, $queryRaw, done: made.svc.cancel({ scvId: 'scv-1', accYear: '2026-2027', companyId: 'co', branchId: 'br', reason: 'wrong' }) };
    };
    const held = run([{ refno: 'SCV/13' }]);
    await expect(held.done).rejects.toMatchObject({
      status: 409,
      response: { errors: [expect.objectContaining({ code: 'SCV_CANCEL_OUTPUT_USED', rule: 'TEST', params: { qty: '6.35', item: 'BROILER CUTTING', batch: '', godown: 'Main Godown', refno: 'SCV/13' } })] },
    });
    expect(held.deps.stockPosting.cancel).not.toHaveBeenCalled();
    const free = run([]);
    await free.done;
    expect(free.deps.stockPosting.cancel).toHaveBeenCalled();
    const plain = run([{ refno: 'never asked' }], false);
    await plain.done;
    expect(plain.$queryRaw).not.toHaveBeenCalled();
  });

  it('a Shop inward is cancelled only when no later paper of its cutting item stands: named, before the kg is looked at', async () => {
    const live = (id: string, itemName: string) => [id, { itemName, countWithWeight: true }] as const;
    const run = (later: object[], o: { recipeLine?: number; from?: string; have?: number } = {}) => {
      const $queryRaw = jest.fn(async (_q: Prisma.Sql) => later);
      const children = {
        items: [{ scviItemId: 'cut', scviLotId: 'lot-1', scviGodownId: 'g', scviQty: new Prisma.Decimal(21), scviBatchNo: null, scviLineNo: 1, scviOldPrices: null }],
        uses: [{ scvuInputItemId: o.from ?? 'a1', scvuRecipeLineNo: o.recipeLine ?? 1 }], inputs: [], scrap: [],
      };
      const made = service({
        prisma: { $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn({ stockConversion: { update: jest.fn(async () => ({})) }, $queryRaw })) },
        store: { header: jest.fn(async () => header({ status: 'POSTED', isTest: false })), children: jest.fn(async () => children) },
        gateway: {
          items: jest.fn(async () => new Map<string, object>([live('cut', 'BROILER CUTTING'), live('a1', 'LIVE BROILER'), ['meat', { itemName: 'CLEANED CHICKEN', countWithWeight: false }]])), lots: jest.fn(async () => new Map()),
          names: jest.fn(async () => ({ godown: new Map([['g', { name: 'Main Godown' }]]) })), lotOnHand: jest.fn(async () => D(o.have ?? 500)),
        },
      });
      jest.spyOn(made.svc, 'document').mockResolvedValue({} as never);
      return { ...made, $queryRaw, done: made.svc.cancel({ scvId: 'scv-1', accYear: '2026-2027', companyId: 'co', branchId: 'br', reason: 'wrong' }) };
    };
    for (const have of [500, 0]) {
      const held = run([{ refno: 'SCV/13', what: 'cleaning' }], { have });
      await expect(held.done).rejects.toMatchObject({
        status: 409,
        response: { errors: [expect.objectContaining({ code: 'SCV_CANCEL_OUTPUT_USED', rule: 'LATER', params: { qty: '21', item: 'BROILER CUTTING', batch: '', godown: 'Main Godown', refno: 'SCV/13', what: 'cleaning' } })] },
      });
      expect(held.deps.stockPosting.cancel).not.toHaveBeenCalled();
    }
    const free = run([]);
    await free.done;
    expect(free.deps.stockPosting.cancel).toHaveBeenCalled();
    // an outward, and a Make of a live bird from something else, have the kg check only
    for (const o of [{ recipeLine: 9999 }, { from: 'meat' }]) {
      const other = run([{ refno: 'never asked' }], o);
      await other.done;
      expect(other.$queryRaw).not.toHaveBeenCalled();
    }
    await expect(run([], { recipeLine: 9999, have: 1 }).done).rejects.toMatchObject({ response: { errors: [expect.not.objectContaining({ rule: 'LATER' })] } });
  });

  it('SCV_NUMBER_TAKEN: a unique clash on a partition index maps back to ux_scv_slno', async () => {
    const clash = new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x', meta: { target: 'stock_conversion_2026_2027_scv_acc_year_scv_company_id_scv_bran_idx' } });
    const { svc } = service({
      prisma: {
        $transaction: jest.fn(async () => {
          throw clash;
        }),
        $queryRaw: jest.fn(async () => [{ parentIndex: 'ux_scv_slno' }]),
      },
    });
    await expect(svc.post({ scvId: 'scv-1', accYear: '2026-2027', companyId: 'co', branchId: 'br' })).rejects.toMatchObject({
      status: 409,
      response: { errors: [expect.objectContaining({ code: 'SCV_NUMBER_TAKEN' })] },
    });
  });

  describe('SCV_NUMBER_TAKEN only for ux_scv_slno / ux_scv_refno (open item 3)', () => {
    const post = (error: unknown, parentIndex: string) => {
      const { svc } = service({
        prisma: {
          $transaction: jest.fn(async () => {
            throw error;
          }),
          $queryRaw: jest.fn(async () => (parentIndex ? [{ parentIndex }] : [])),
        },
      });
      return svc.post({ scvId: 'scv-1', accYear: '2026-2027', companyId: 'co', branchId: 'br' });
    };
    const p2002 = (target: unknown) => new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x', meta: { target } });

    it('a resent primary key (its partition\'s pkey) is NOT a number taken: the clash goes up as it is', async () => {
      const pk = p2002('stock_conversion_2026_2027_pkey');
      await expect(post(pk, 'stock_conversion_pkey')).rejects.toBe(pk);
      const pkCols = p2002(['scv_id', 'scv_acc_year']);
      await expect(post(pkCols, '')).rejects.toBe(pkCols);
      // another index of the family (a child row, a shadow voucher) is not either
      const other = p2002('stock_conversion_item_2026_2027_pkey');
      await expect(post(other, 'stock_conversion_item_pkey')).rejects.toBe(other);
    });

    it('ux_scv_refno by a raw query (P2010 / 23505) and the scv_slno column set are', async () => {
      const raw = new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2010',
        clientVersion: 'x',
        meta: { code: '23505', message: 'duplicate key value violates unique constraint "stock_conversion_2026_2027_scv_acc_year_scv_company_id_scv_b_idx1"' },
      });
      await expect(post(raw, 'ux_scv_refno')).rejects.toMatchObject({ status: 409, response: { errors: [expect.objectContaining({ code: 'SCV_NUMBER_TAKEN', field: 'header.scvId' })] } });
      const cols = p2002(['scv_acc_year', 'scv_company_id', 'scv_branch_id', 'scv_device_id', 'scv_slno']);
      await expect(post(cols, '')).rejects.toMatchObject({ status: 409, response: { errors: [expect.objectContaining({ code: 'SCV_NUMBER_TAKEN' })] } });
    });
  });

  it('N1: the items and the scrap lines are numbered 1..n as sent — a duplicate lineNo cannot reach the worker', () => {
    const doc = normalize({
      header: { accYear: '2026-2027', companyId: 'co', branchId: 'br', deviceId: 'dev', mode: 'MAKE', docDate: '2026-11-24', toGodownId: 'g' },
      items: [
        { lineNo: 1, itemId: 'a', qty: 1 },
        { lineNo: 1, itemId: 'b', qty: 0 },
        { lineNo: 7, itemId: 'c', qty: 2 },
      ],
      scrap: [
        { lineNo: 5, itemId: 's1', qty: 1 },
        { lineNo: 5, itemId: 's2', qty: 1 },
      ],
    } as never);
    expect(doc.items.map((i) => [i.lineNo, i.itemId])).toEqual([
      [1, 'a'],
      [2, 'b'],
      [3, 'c'],
    ]);
    expect(doc.scrap.map((x) => [x.lineNo, x.itemId])).toEqual([
      [1, 's1'],
      [2, 's2'],
    ]);
    expect(doc.frozen).toBeNull();
  });

  it('P1 / S3: a stored Make is read back with its use rows FROZEN and no "or" pick made of them', () => {
    const store = new StockConversionStore({} as never);
    const children = {
      items: [{ scviLineNo: 1, scviId: 'l1', scviItemId: 'pack', scviQty: new Prisma.Decimal(30), scviBatchNo: null, scviExpiryDate: null, scviPackingRate: new Prisma.Decimal('0.6'), scviNewMrp: null, scviNewPrice: null, scviStickers: 0, scviLotId: null }],
      uses: [{ scvuItemLineNo: 1, scvuRecipeLineNo: 1, scvuChoiceNo: 2, scvuInputItemId: 'brandB', scvuQtyPer1: new Prisma.Decimal('0.5'), scvuLossPct: new Prisma.Decimal(1), scvuNeededQty: new Prisma.Decimal(15) }],
      inputs: [],
      scrap: [],
    };
    const doc = store.toNormal(header(), children as never);
    expect(doc.items[0].choices).toEqual([]);
    expect(doc.frozen!.map((u) => [u.itemLineNo, u.recipeLineNo, u.choiceNo, u.inputItemId, u.per1.toFixed(2), u.lossPct.toFixed(0), u.needed.toFixed(0)])).toEqual([[1, 1, 2, 'brandB', '0.50', '1', '15']]);
    expect(store.toNormal(header({ mode: 'BREAK' }), children as never).frozen).toBeNull();
  });

  it('a posted entry says too which item made is counted with weight, also of an item switched off since; a test names its inward', async () => {
    const fact = { baseUnitName: 'KG', isPackOfInput: false };
    const gateway = {
      items: jest.fn(async () => new Map([['cut', { ...fact, itemId: 'cut', itemName: 'BROILER CUTTING', countWithWeight: true, isActive: false }], ['meat', { ...fact, itemId: 'meat', itemName: 'CLEANED CHICKEN', countWithWeight: false }]])),
      lots: jest.fn(async () => new Map()), names: jest.fn(async () => ({ godown: new Map() })), ledgerSplits: jest.fn(async () => []), priceLines: jest.fn(async () => new Map()),
    };
    const none = { findMany: async () => [] };
    const store = new StockConversionStore(gateway as never);
    const item = (no: number, id: string) => ({ scviLineNo: no, scviId: id, scviItemId: id, scviQty: new Prisma.Decimal(3), scviPackingRate: new Prisma.Decimal(0), scviStickers: 0, scviLotId: 'L', scviCostRate: new Prisma.Decimal(116), scviValue: new Prisma.Decimal(348) });
    const read = async (over: Partial<ScvHeaderRow>) => {
      const h = header({ status: 'POSTED', ...over });
      const work = await store.postedWork({ itemMaster: none, itemTaxHistory: none, taxRateMaster: none, $queryRaw: async () => [] } as never, h, { items: [item(1, 'cut'), item(2, 'meat')], uses: [], inputs: [], scrap: [] } as never);
      return presentWork(work, store.storedHeader(h));
    };
    const plain = await read({ isTest: false, inwardId: null, inwardRefno: null });
    expect(plain.items.map((i) => i.countWithWeight)).toEqual([true, false]);
    expect(Object.keys(plain.header).filter((k) => ['isTest', 'inwardId', 'inwardRefno'].includes(k))).toEqual([]);
    expect((await read({ isTest: true, inwardId: 'in', inwardRefno: 'SCV/12' })).header).toMatchObject({ isTest: true, inwardId: 'in', inwardRefno: 'SCV/12' });
  });

  it('NIT 4 / parked 2: a Break\'s What comes back answers per1 null when POSTED / CANCELLED, inStock null always (a draft too)', async () => {
    const gateway = {
      items: jest.fn(async () => new Map([['h', { itemId: 'h', itemName: 'Diwali Combo', baseUnitName: 'Box', isPackOfInput: false }], ['kaju', { itemId: 'kaju', itemName: 'Kaju Katli B', baseUnitName: 'Box' }]])),
      lots: jest.fn(async () => new Map()),
      names: jest.fn(async () => ({ godown: new Map([['g', { name: 'Main Godown' }], ['f', { name: 'Shop' }]]) })),
      ledgerSplits: jest.fn(async () => []),
      priceLines: jest.fn(async () => new Map()),
    };
    const client = {
      $queryRaw: jest.fn(async () => []),
      itemMaster: { findMany: async () => [] },
      itemTaxHistory: { findMany: async () => [] },
      taxRateMaster: { findMany: async () => [] },
    };
    const store = new StockConversionStore(gateway as never);
    const children = {
      items: [{ scviLineNo: 1, scviId: 'l1', scviItemId: 'h', scviQty: new Prisma.Decimal(3), scviBatchNo: 'D9-00003', scviExpiryDate: null, scviPackingRate: new Prisma.Decimal(0), scviNewMrp: null, scviNewPrice: null, scviStickers: 0, scviLotId: 'HL', scviSrcConversionId: null, scviSrcAccYear: null, scviCostRate: new Prisma.Decimal(200), scviValue: new Prisma.Decimal(600) }],
      uses: [],
      inputs: [{ scvnRowNo: 1, scvnInputItemId: 'kaju', scvnGodownId: 'g', scvnLotId: 'KB', scvnNeededQty: new Prisma.Decimal(3), scvnActualQty: new Prisma.Decimal(3), scvnCostRate: new Prisma.Decimal(190), scvnValue: new Prisma.Decimal(570), scvnBucket: 'SALEABLE' }],
      scrap: [],
    };
    for (const status of ['POSTED', 'CANCELLED'] as const) {
      const h = header({ mode: 'BREAK', status, fromGodownId: 'f', outSvhId: 'out' });
      const work = await store.postedWork(client as never, h, children as never);
      const out = presentWork(work, store.storedHeader(h));
      expect(out.inputs.map((r) => [r.per1, r.inStock, r.back, r.backDefault])).toEqual([[null, null, 3, 3]]);
      expect(out.items.map((i) => i.inStock)).toEqual([null]);
    }
  });

  describe('V4 c: /post and /save with post answer the post\'s Q4 notes', () => {
    const note = { code: 'PUR_PRICE_KEPT_NEWER', field: 'items.1', lineNo: 1, message: 'm', params: { n: 1, item: 'A', unit: 'Packet' } };
    const doc = { header: { refno: 'SCV/1' } };

    it('/post returns postIn\'s notes with the document', async () => {
      const { svc } = service();
      jest.spyOn(svc as never, 'postIn').mockResolvedValue([note] as never);
      jest.spyOn(svc, 'document').mockResolvedValue(doc as never);
      const out = await svc.post({ scvId: 'scv-1', accYear: '2026-2027', companyId: 'co', branchId: 'br' });
      expect(out).toEqual({ document: doc, notes: [note] });
    });

    it('/save with post: true returns them too; a plain /save answers none and never posts', async () => {
      const { svc } = service();
      jest.spyOn(svc as never, 'saveIn').mockResolvedValue({ scvId: 'scv-1', accYear: '2026-2027' } as never);
      const postIn = jest.spyOn(svc as never, 'postIn').mockResolvedValue([note] as never);
      jest.spyOn(svc, 'document').mockResolvedValue(doc as never);
      const body = (post: boolean) =>
        ({ header: { accYear: '2026-2027', companyId: 'co', branchId: 'br', deviceId: 'dev', mode: 'MAKE', docDate: '2026-11-24', toGodownId: 'g', post }, items: [] }) as never;
      expect(await svc.save(body(true))).toEqual({ document: doc, notes: [note] });
      expect(await svc.save(body(false))).toEqual({ document: doc, notes: [] });
      expect(postIn).toHaveBeenCalledTimes(1);
    });
  });

  it('SF2: a save stores the kept lines 1..n (with their uses, the input\'s line and the scrap) — renumbered before writeChildren', async () => {
    const use = (lineNo: number, index: number) => ({ index, lineNo, recipeLineNo: 1, choiceNo: 1, inputItemId: 'sugar' });
    const u2 = use(2, 0);
    const u3 = use(3, 1);
    const work = {
      doc: {},
      lines: [
        { lineNo: 2, itemId: 'B', uses: [u2], batchNo: 'X' },
        { lineNo: 3, itemId: 'C', uses: [u3], batchNo: 'Y' },
      ],
      inputs: [{ rowNo: 1, inputItemId: 'sugar', uses: [u2, u3], canMakeLine: 2 }],
      backs: [],
      scrap: [{ lineNo: 2, itemId: 'dal' }],
      problems: [{ code: 'SCV_EXPIRY_AFTER_INPUT', field: 'items.2.expiryDate', line: 2, status: 422, stage: 'POST', message: 'm' }],
    };
    let stored: unknown = null;
    const writeChildren = jest.fn(async (_tx: unknown, w: typeof work) => {
      stored = {
        lines: w.lines.map((l) => [l.lineNo, l.itemId, l.uses.map((x) => x.lineNo)]),
        canMakeLine: w.inputs[0].canMakeLine,
        scrap: w.scrap.map((x) => x.lineNo),
      };
    });
    const tx = {
      $queryRaw: jest.fn().mockResolvedValueOnce([{ locked: 1 }]).mockResolvedValueOnce([{ n: BigInt(7) }]),
      stockConversion: { create: jest.fn(async () => ({ scvId: 'scv-new' })) },
    };
    const { svc } = service({
      prisma: { $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
      worker: { buildMake: jest.fn(async () => work) },
      store: { header: jest.fn(), children: jest.fn(), toNormal: jest.fn(), storedHeader: jest.fn(), totals: jest.fn(() => ({})), writeChildren },
    });
    jest.spyOn(svc, 'document').mockResolvedValue({ header: { refno: 'SCV/2026-2027/D9/00007' } } as never);
    const at = new Date('2026-11-24T08:00:00Z');
    await svc.save({
      header: { accYear: '2026-2027', companyId: 'co', branchId: 'br', deviceId: 'dev', mode: 'MAKE', docDate: '2026-11-24', toGodownId: 'g' },
      items: [
        { lineNo: 1, itemId: 'A', qty: 0 },
        { lineNo: 2, itemId: 'B', qty: 1 },
        { lineNo: 3, itemId: 'C', qty: 1 },
      ],
    } as never, { docTime: at });
    // meat shop step 6: the entry has the time it was made
    expect(tx.stockConversion.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ scvDocDatetime: at }) }));
    expect(writeChildren).toHaveBeenCalledTimes(1);
    expect(stored).toEqual({
      lines: [
        [1, 'B', [1]],
        [2, 'C', [2]],
      ],
      canMakeLine: 1,
      scrap: [1],
    });
  });

  describe('SF2 follow-up: a refusal names the sent position at /save (post: true), the stored number at /post', () => {
    // rows A (Qty 0), B, C as sent; stored B = 1, C = 2; C is refused at the post stage
    const use = (lineNo: number, index: number) => ({ index, lineNo, recipeLineNo: 1, choiceNo: 1, inputItemId: 'sugar' });
    const saveWork = () => {
      const u2 = use(2, 0);
      const u3 = use(3, 1);
      return {
        doc: {},
        lines: [
          { lineNo: 2, itemId: 'B', uses: [u2], batchNo: 'X' },
          { lineNo: 3, itemId: 'C', uses: [u3], batchNo: 'Y' },
        ],
        inputs: [{ rowNo: 1, inputItemId: 'sugar', uses: [u2, u3], canMakeLine: 2 }],
        backs: [],
        scrap: [{ lineNo: 2, itemId: 'dal' }, { lineNo: 4, itemId: 'bag' }],
        problems: [],
      };
    };
    // the post works the stored rows: C is line 2; the dal / bag scrap lines 1 / 2
    const postWork = () => ({
      doc: {},
      lines: [],
      inputs: [],
      backs: [],
      scrap: [],
      problems: [
        { code: 'SCV_EXPIRY_AFTER_INPUT', field: 'items.2.expiryDate', line: 2, message: 'm', status: 422, stage: 'POST' },
        { code: 'SCV_INPUT_SHORT', field: 'inputs.1', line: 2, message: 'm', status: 422, stage: 'POST' },
        { code: 'SCV_SCRAP_ABOVE_INPUT', field: 'scrap.2.qty', line: null, message: 'm', status: 422, stage: 'SAVE' },
      ],
    });
    const deps = (buildMake: jest.Mock) => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValueOnce([{ locked: 1 }]).mockResolvedValueOnce([{ n: BigInt(7) }]),
        stockConversion: { create: jest.fn(async () => ({ scvId: 'scv-new' })) },
      };
      const { svc } = service({
        prisma: { $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
        worker: { buildMake },
        store: {
          header: jest.fn(async () => header({ scvId: 'scv-new', companyId: 'co', branchId: 'br' })),
          children: jest.fn(async () => ({ items: [], uses: [], inputs: [], scrap: [] })),
          toNormal: jest.fn(() => ({ mode: 'MAKE' })),
          storedHeader: jest.fn(),
          totals: jest.fn(() => ({})),
          writeChildren: jest.fn(),
        },
      });
      jest.spyOn(svc, 'document').mockResolvedValue({ header: { refno: 'SCV/2026-2027/D9/00007' } } as never);
      return svc;
    };
    const errorsOf = async (call: Promise<unknown>) => {
      try {
        await call;
      } catch (e) {
        const err = e as { getStatus(): number; getResponse(): { message: string; errors: Array<{ code: string; field: string; line?: number }> } };
        return { status: err.getStatus(), message: err.getResponse().message, errors: err.getResponse().errors.map((x) => [x.code, x.field, x.line ?? null]) };
      }
      throw new Error('did not throw');
    };

    it('/save with post: true → items.3 (row C as sent), line 3; scrap.4 (the sent bag line)', async () => {
      const svc = deps(jest.fn().mockResolvedValueOnce(saveWork()).mockResolvedValueOnce(postWork()));
      const body = {
        header: { accYear: '2026-2027', companyId: 'co', branchId: 'br', deviceId: 'dev', mode: 'MAKE', docDate: '2026-11-24', toGodownId: 'g', post: true },
        items: [
          { lineNo: 1, itemId: 'A', qty: 0 },
          { lineNo: 2, itemId: 'B', qty: 1 },
          { lineNo: 3, itemId: 'C', qty: 1 },
        ],
      };
      expect(await errorsOf(svc.save(body as never))).toEqual({
        status: 422,
        message: 'This stock conversion cannot be posted',
        errors: [
          ['SCV_EXPIRY_AFTER_INPUT', 'items.3.expiryDate', 3],
          ['SCV_INPUT_SHORT', 'inputs.1', 3],
          ['SCV_SCRAP_ABOVE_INPUT', 'scrap.4.qty', null],
        ],
      });
    });

    it('/post of the same draft → items.2 (the stored number, as /get shows it)', async () => {
      const svc = deps(jest.fn().mockResolvedValueOnce(postWork()));
      expect(await errorsOf(svc.post({ scvId: 'scv-new', accYear: '2026-2027', companyId: 'co', branchId: 'br' }))).toEqual({
        status: 422,
        message: 'This stock conversion cannot be posted',
        errors: [
          ['SCV_EXPIRY_AFTER_INPUT', 'items.2.expiryDate', 2],
          ['SCV_INPUT_SHORT', 'inputs.1', 2],
          ['SCV_SCRAP_ABOVE_INPUT', 'scrap.2.qty', null],
        ],
      });
    });
  });

  describe('the accounts voucher (N1 / N2)', () => {
    const work = (packing: string, writtenOff: string) => ({ packingValue: D(packing), writtenOff: D(writtenOff) }) as unknown as Work;
    const call = (svc: StockConversionService, w: Work) =>
      (svc as unknown as { accountsVoucher(tx: unknown, h: ScvHeaderRow, w: Work, a: string): Promise<string | null> }).accountsVoucher({}, header(), w, 'u');

    it('PERPETUAL: one SCV voucher, legs netted per ledger, the entry\'s refno, no presetNo', async () => {
      const { svc, deps } = service();
      expect(await call(svc, work('83.20', '27.47'))).toBe('avh-1');
      const arg = (deps.voucherPosting.postLegs.mock.calls as unknown as unknown[][])[0][1] as { header: Record<string, unknown>; legs: Array<Record<string, unknown>> };
      expect(arg.header).toMatchObject({ voucherTypeId: 114, srcModule: 'STOCK', srcDocType: 'STOCK_CONVERSION', srcDocId: 'scv-1', presetRefno: 'SCV/2026-2027/D9/00012', docAmount: 83.2 });
      expect(arg.header).not.toHaveProperty('presetNo');
      expect(arg.legs.map((l) => [l.role, l.drCr, l.amount])).toEqual([
        ['INVENTORY', 'DR', 55.73],
        ['PACKING_LOSS', 'DR', 27.47],
        ['PACKING_CHARGES', 'CR', 83.2],
      ]);
    });

    it('S2: a packing of −0.01 (rounding at qty 30,000) is DR Packing Charges / CR Inventory 0.01 — two legs, never one', async () => {
      const { svc, deps } = service();
      expect(await call(svc, work('-0.01', '0'))).toBe('avh-1');
      const arg = (deps.voucherPosting.postLegs.mock.calls as unknown as unknown[][])[0][1] as { header: Record<string, unknown>; legs: Array<Record<string, unknown>> };
      expect(arg.legs.map((l) => [l.role, l.drCr, l.amount])).toEqual([
        ['PACKING_CHARGES', 'DR', 0.01],
        ['INVENTORY', 'CR', 0.01],
      ]);
      expect(arg.header.docAmount).toBe(0.01);
    });

    it('PERIODIC: nothing is posted', async () => {
      const { svc, deps } = service({ cogs: { cogsMode: jest.fn(async () => 'PERIODIC') } });
      expect(await call(svc, work('83.20', '0'))).toBeNull();
      expect(deps.voucherPosting.postLegs).not.toHaveBeenCalled();
    });

    it('nothing to post when there is no packing and nothing written off', async () => {
      const { svc, deps } = service();
      expect(await call(svc, work('0', '0'))).toBeNull();
      expect(deps.cogs.cogsMode).not.toHaveBeenCalled();
    });
  });
});
