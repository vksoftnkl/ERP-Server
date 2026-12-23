import { Prisma } from '@prisma/client';
import { pendingLineOf, PurchaseOrderService, poLineStatus } from './purchase-order';
import { keptFreeExcess, poLineDue, poUsedRowsSql, type PoLineQty } from './purchase-order-free';

// Purchase Entry batch B (22-12-2026), points 5 / 46: the PO's free pieces followed on the pending list, status, short close, merge, cancel
const D = (v: number | string) => new Prisma.Decimal(v);
const line = (l: Partial<PoLineQty> = {}): PoLineQty => ({ qty: 100, freeQty: 10, factor: 1, shortClosedQty: 0, shortCloseReason: null, ...l });
const due = (l: Partial<PoLineQty>, paid = 0, free = 0, paidBefore = 0) => {
  const r = poLineDue(line(l), { paid: D(paid), free: D(free), paidBefore: D(paidBefore) });
  return [r.received, r.pending, r.receivedFree, r.pendingFree].map(String);
};

describe('poLineDue — paid and free, received and still due', () => {
  it('100 + 10: nothing in; 50 + 5 in; all in', () => {
    expect(due({})).toEqual(['0', '100', '0', '10']);
    expect(due({}, 50, 5)).toEqual(['50', '50', '5', '5']);
    expect(due({}, 100, 10)).toEqual(['100', '0', '10', '0']);
  });
  it('the paid all in, no free yet: the free is still due (it used to be forgotten)', () => expect(due({}, 100)).toEqual(['100', '0', '0', '10']));
  it('more than ordered never goes below 0', () => expect(due({}, 120, 15)).toEqual(['120', '0', '15', '0']));
  it('in the line\'s unit: PO in boxes of 12, received in pieces', () => expect(due({ qty: 5, freeQty: 2, factor: 12 }, 36, 12)).toEqual(['3', '2', '1', '1']));
  it('a free-only line', () => { expect(due({ qty: 0 })).toEqual(['0', '0', '0', '10']); expect(due({ qty: 0 }, 0, 10)).toEqual(['0', '0', '10', '0']); });
  it('a short-close reason closes the free', () => expect(due({ shortClosedQty: 60, shortCloseReason: 'no stock' }, 40, 4)).toEqual(['40', '0', '4', '0']));
  it('an old line: all paid in on documents made before the free was followed → closed; one still part due is not', () => {
    expect(due({}, 100, 0, 100)).toEqual(['100', '0', '0', '0']);
    expect(due({}, 100, 0, 60)).toEqual(['100', '0', '0', '10']);
    expect(due({ shortClosedQty: 40 }, 60, 0, 60)).toEqual(['60', '0', '0', '0']);
    expect(due({ qty: 0 }, 0, 0, 0)).toEqual(['0', '0', '0', '10']);   // free-only: no paid pieces that could have closed it
  });
  it('factor 1/3: no crumb keeps an old line open', () => expect(due({ qty: 3, factor: '0.333333' }, 0.999999, 0, 0.999999)[3]).toBe('0'));
  it('factor 0 reads as 1, no free ordered', () => expect(due({ factor: 0, freeQty: null }, 0)).toEqual(['0', '100', '0', '0']));
});

describe('keptFreeExcess — a GRN whose extra was kept as free, saved again', () => {
  it('first save: what was moved; sent back as answered: the stored extra; more typed: both; free taken away: not more than is left', () => {
    expect([keptFreeExcess(D(3), 0, 0), keptFreeExcess(D(0), 3, 3), keptFreeExcess(D(2), 3, 3), keptFreeExcess(D(3), 0, 3), keptFreeExcess(D(0), 1, 3), keptFreeExcess(D(0), 5, 3)].map(String))
      .toEqual(['3', '3', '5', '3', '1', '3']);
  });
  it('PO 100 + 5, first saved as 105 + 5 (stored 100 / 10 / extra 5): the same figures again keep 5; as answered 5; more free typed 10', () => {
    expect([keptFreeExcess(D(5), 5, 5, 5), keptFreeExcess(D(0), 10, 5, 5), keptFreeExcess(D(5), 10, 5, 5)].map(String)).toEqual(['5', '5', '10']);
  });
  it('only the extra came (105 + 0, stored 100 / 5 / extra 5): 2 more typed = 7; the first figures again = 5', () => {
    expect([keptFreeExcess(D(2), 5, 5, 0), keptFreeExcess(D(5), 0, 5, 0), keptFreeExcess(D(0), 5, 5, 0)].map(String)).toEqual(['7', '5', '5']);
  });
});

describe('poUsedRowsSql', () => {
  const sql = (id: string | null) => poUsedRowsSql(id).sql.replace(/\s+/g, ' ');
  it('KEEP_FREE excess is taken off, cancelled left out, the cutoff read with "missing = all old"', () => {
    const t = sql(null);
    expect(t).toContain("WHEN gri.gri_excess_action = 'KEEP_FREE' THEN GREATEST(gri.gri_free_qty - gri.gri_excess_qty, 0)");
    expect(t).toContain("g.grn_status <> 'CANCELLED'");
    expect(t).toContain("p.pi_status <> 'CANCELLED'");
    expect(t).toContain("asd_key = 'purchase.po_free_followed_from' LIMIT 1), 'infinity'::timestamptz)");
    expect(poUsedRowsSql(null).values).toEqual([]);
  });
  it('one PO: both sides narrowed', () => expect(poUsedRowsSql('po1').values).toEqual(['po1', 'po1']));
});

describe('poLineStatus with free pieces', () => {
  const st = (qty: number, recd: number, closed: number, ordered: number, freeIn: number, pending: number, closedByReason = false) =>
    poLineStatus(D(qty), D(recd), D(closed), { ordered: D(ordered), received: D(freeIn), pending: D(pending), closedByReason });
  it('DONE only when the free is in too', () => { expect(st(100, 100, 0, 10, 0, 10)).toBe('PART'); expect(st(100, 100, 0, 10, 10, 0)).toBe('DONE'); });
  it('free first, paid not yet → PART', () => expect(st(100, 0, 0, 10, 10, 0)).toBe('PART'));
  it('free-only: OPEN → PART → DONE; closed by hand → SHORT_CLOSED', () => {
    expect(st(0, 0, 0, 10, 0, 10)).toBe('OPEN'); expect(st(0, 0, 0, 10, 4, 6)).toBe('PART'); expect(st(0, 0, 0, 10, 10, 0)).toBe('DONE');
    expect(st(0, 0, 0, 10, 0, 0, true)).toBe('SHORT_CLOSED');
  });
  it('paid in, free given up with a reason → SHORT_CLOSED; closed as an old line → DONE', () => {
    expect(st(100, 100, 0, 10, 0, 0, true)).toBe('SHORT_CLOSED'); expect(st(100, 100, 0, 10, 0, 0)).toBe('DONE');
  });
});

describe('pendingLineOf (GET /purchase/orders/pending-lines)', () => {
  const row = (r: Record<string, unknown>) => ({ poiId: 'l', orderedQty: D(100), freeQty: D(10), shortClosedQty: D(0), factor: D(1), closeReason: null, usedPaid: D(0), usedFree: D(0), usedBefore: D(0),
                                                 pendingQty: D(100), pendingValue: D('11800'), ...r });
  it('adds the free figures and hides the working columns', () => {
    const r = pendingLineOf(row({ usedPaid: D(50), usedFree: D(5), pendingQty: D(50) }))!;
    expect([r.freeQty, r.receivedFreeQty, r.pendingFreeQty, r.pendingQty, r.pendingValue].map(String)).toEqual(['10', '5', '5', '50', '11800']);
    expect(Object.keys(r)).not.toEqual(expect.arrayContaining(['usedPaid']));
    for (const k of ['usedPaid', 'usedFree', 'usedBefore', 'factor', 'closeReason']) expect(r).not.toHaveProperty(k);
  });
  it('free only: kept, pendingQty and pendingValue 0 (also when the paid came in over)', () => {
    for (const x of [row({ orderedQty: D(0), pendingQty: D(0), pendingValue: null }), row({ usedPaid: D(110), pendingQty: D(-10), pendingValue: D(-1180) })])
      expect([pendingLineOf(x)!.pendingQty, pendingLineOf(x)!.pendingValue, pendingLineOf(x)!.pendingFreeQty].map(String)).toEqual(['0', '0', '10']);
  });
  it('nothing due → out', () => expect(pendingLineOf(row({ usedPaid: D(100), usedFree: D(10), pendingQty: D(0) }))).toBeNull());
});

describe('PurchaseOrderService — short close, cancel, merge', () => {
  const po = (id: string) => ({ poId: id, poAccYear: '2026-2027', poRefno: `PO/${id}`, poStatus: 'POSTED', poSupplierId: 's', poCompanyId: 'c', poBranchId: 'b', poDocDate: new Date('2026-12-22'), poDeliverGodownId: null, poCreditDays: 0 });
  const item = (l: Record<string, unknown>) => ({ poiItemId: 'i', poiUomId: 'u', poiToBaseFactor: D(1), poiQty: D(100), poiFreeQty: D(10), poiShortClosedQty: D(0), poiShortCloseReason: null, poiRate: D(5), poiDiscPct: D(0), poiSchPct: D(0),
                                                  poiTaxId: null, poiMrp: null, poiWeight: null, poiLineNo: 1, ...l });
  function setup(used: Record<string, unknown>[], lines: Record<string, unknown>[]) {
    const q = jest.fn(async (a: unknown) => {
      const t = (a as string[]).join('?');
      if (t.includes('SUM(x.q)')) return used;
      if (t.includes('SELECT po_refno')) return [{ po_refno: 'PO/NEW' }];
      return [];
    });
    const update = jest.fn();
    const tx = { deviceMaster: { findFirst: jest.fn(async () => null) }, $queryRaw: q, purOrder: { findFirst: jest.fn(async (a: { where: { poId: string } }) => po(a.where.poId)), update: jest.fn() }, purOrderItem: { findMany: jest.fn(async () => lines), update },
                 txnStatusLog: { create: jest.fn(), aggregate: jest.fn(async () => ({ _max: {} })), findFirst: jest.fn(async () => null) } };
    const prisma = { ...tx, $transaction: async (fn: (t: unknown) => unknown) => fn(tx) };
    const svc = new PurchaseOrderService(prisma as never, { getUserId: () => 'u1' } as never, {} as never,
      { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-22', calendarToday: '2026-12-22' }) } as never);
    jest.spyOn(svc, 'get').mockResolvedValue({} as never);
    return { svc, tx, update };
  }
  it('short close: a line with only free due is closed by its reason, its short-closed qty unchanged', async () => {
    const { svc, update } = setup([{ id: 'l1', q: D(100), free: D(0), before: D(0) }], [item({ poiId: 'l1' }), item({ poiId: 'l2', poiQty: D(0) })]);
    await svc.shortClose({ poId: 'p1', accYear: '2026-2027', reason: 'not coming' } as never);
    expect(update.mock.calls.map((c) => [c[0].where.poiId_poiAccYear.poiId, String(c[0].data.poiShortClosedQty), c[0].data.poiShortCloseReason])).toEqual([['l1', '0', 'not coming'], ['l2', '0', 'not coming']]);
  });
  it('short close: nothing due → 409', async () => {
    const { svc } = setup([{ id: 'l1', q: D(100), free: D(10), before: D(0) }], [item({ poiId: 'l1' })]);
    await expect(svc.shortClose({ poId: 'p1', accYear: '2026-2027', reason: 'x' } as never)).rejects.toMatchObject({ status: 409 });
  });
  it('cancel: refused when only free pieces came in', async () => {
    const { svc } = setup([{ id: 'l1', q: D(0), free: D(4), before: D(0) }], [item({ poiId: 'l1' })]);
    await expect(svc.cancel({ poId: 'p1', accYear: '2026-2027', reason: 'x' } as never)).rejects.toMatchObject({ status: 409 });
  });
  it('merge: the free due comes with the paid due; a free-only rest comes too', async () => {
    const { svc } = setup([{ id: 'l1', q: D(50), free: D(5), before: D(0) }, { id: 'l2', q: D(100), free: D(0), before: D(0) }], [item({ poiId: 'l1' }), item({ poiId: 'l2', poiRate: D(7) })]);
    const saveIn = jest.spyOn(svc as never, 'saveIn').mockResolvedValue('new' as never) as unknown as jest.Mock;
    await svc.merge({ sources: [{ poId: 'p1', accYear: '2026-2027' }, { poId: 'p2', accYear: '2026-2027' }], accYear: '2026-2027', deviceId: 'd', docDate: '2026-12-22' } as never);
    expect(saveIn.mock.calls[0][1].lines.map((l: { qty: number; freeQty: number; rate: number }) => [l.qty, l.freeQty, l.rate])).toEqual([[100, 10, 5], [0, 20, 7]]);
  });
});
