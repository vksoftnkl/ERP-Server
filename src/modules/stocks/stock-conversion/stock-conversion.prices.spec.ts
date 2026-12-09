import { D } from './stock-conversion.rules';
import { StockConversionPrices } from './stock-conversion.prices';
import { whenText } from '../selling-price-bulk/purchase-price-step.service';
import type { Work } from './stock-conversion.worker';

jest.mock('../stock-voucher/stock-voucher-posting.helper', () => ({
  ...jest.requireActual('../stock-voucher/stock-voucher-posting.helper'),
  readBucketTrackFlags: jest.fn(async (_tx: unknown, rows: unknown[]) => rows.map(() => ({ trackMrp: false, trackSalePrice: false }))),
}));

/**
 * Kit phase 1 B1 — Q4 / N5 prices, the fix batch of 11-30:
 *   - S6: PUR_PRICE_KEPT_ON_CANCEL carries {when} {who} {source} of the row's last logged change (as P2);
 *   - N2: a NEW price line is inserted inside a savepoint — a 23P01 race keeps the other writer's line,
 *     the post goes on (no 500, no Q4 entry); the RETs posted past SCV_PRICE_BELOW_COST are named
 *     in the price audit (confirmedBelowCost).
 */

function prices(over: Record<string, unknown> = {}) {
  const deps = {
    bulk: { applyBucketPrice: jest.fn(async () => ({ ipmId: 'ipm-new', lineNo: 2 })), auditWrites: jest.fn(async () => new Map()) },
    priceGateway: { findBucketRowForUpdate: jest.fn(async () => null), snapshotRows: jest.fn(async () => new Map()), findPriceRows: jest.fn(async () => []) },
    stepGateway: {
      rowFigures: jest.fn(async () => new Map()),
      rowTokens: jest.fn(async () => new Map([['ipm-new', 'tok']])),
      lockRowStates: jest.fn(async () => new Map([['ipm-1', { isDeleted: false, token: 'changed-since' }]])),
      lastChange: jest.fn(async () => ({ at: new Date('2026-11-30T04:45:00Z'), who: 'VKPOS', source: 'ITEM_CARD' })),
    },
    writer: { softDeletePriceRow: jest.fn(), updatePrice: jest.fn() },
    audit: { logEntityChange: jest.fn() },
    gateway: { priceLines: jest.fn(async () => new Map()) },
    ...over,
  };
  const svc = new StockConversionPrices(
    deps.bulk as never,
    deps.priceGateway as never,
    deps.stepGateway as never,
    deps.writer as never,
    deps.audit as never,
    deps.gateway as never,
  );
  return { svc, deps };
}

const tx = () => ({ $executeRaw: jest.fn(async () => 0) });

const work = (confirmBelowCost: boolean): Work =>
  ({
    doc: { companyId: 'co', branchId: 'br', docDate: '2026-11-24', confirmBelowCost },
    lines: [
      {
        lineNo: 2,
        itemId: 'p2',
        fact: { itemCode: null, itemName: 'Sugar 500 g Pkt', baseUomId: 'uom-p2', baseUnitName: 'Packet' },
        newMrp: null,
        newPrice: D('10.00'),
        taxPerc: 5,
      },
    ],
    problems: [
      {
        code: 'SCV_PRICE_BELOW_COST',
        field: 'items.2.newPrice',
        line: 2,
        message: 'RET 10.00 of Sugar 500 g Pkt is below this Make\'s cost 21.84 (with GST).',
        params: { price: '10.00', item: 'Sugar 500 g Pkt', cost: '21.84' },
        status: 409,
        stage: 'POST',
        confirm: 'COST',
      },
    ],
  }) as unknown as Work;

describe('StockConversionPrices — fix batch 11-30', () => {
  it('S6: PUR_PRICE_KEPT_ON_CANCEL names when, who and where the row was changed since (its last logged change)', async () => {
    const { svc, deps } = prices();
    const notes = await svc.undo(
      tx() as never,
      [{ lineNo: 2, oldPrices: [{ ipmId: 'ipm-1', action: 'UPDATE', before: null, afterToken: 'tok', itemName: 'Sugar 500 g Pkt', unitName: 'Packet', newMrp: null, newPrice: 24.5 }] }],
      { refno: 'SCV/2026-2027/D9/00001', actor: 'u' },
    );
    expect(deps.stepGateway.lastChange).toHaveBeenCalledWith(expect.anything(), 'ipm-1');
    const when = whenText(new Date('2026-11-30T04:45:00Z'), false);
    expect(when).toMatch(/^30-11 10:15\sAM$/u);
    expect(notes).toEqual([
      {
        code: 'PUR_PRICE_KEPT_ON_CANCEL',
        field: 'items.2',
        lineNo: 2,
        message: `Sugar 500 g Pkt Packet was changed after SCV/2026-2027/D9/00001 (${when}, VKPOS, item card): its prices were not put back.`,
        params: { item: 'Sugar 500 g Pkt', unit: 'Packet', bill: 'SCV/2026-2027/D9/00001', when, who: 'VKPOS', source: 'item card' },
      },
    ]);
    expect(deps.writer.updatePrice).not.toHaveBeenCalled();
  });

  it('S6: no logged change → the note keeps its three base params only', async () => {
    const { svc } = prices({
      stepGateway: {
        lockRowStates: jest.fn(async () => new Map([['ipm-1', { isDeleted: false, token: 'x' }]])),
        lastChange: jest.fn(async () => null),
      },
    });
    const [note] = await svc.undo(tx() as never, [{ lineNo: 1, oldPrices: [{ ipmId: 'ipm-1', action: 'UPDATE', before: null, afterToken: 'tok', itemName: 'A', unitName: null, newMrp: null, newPrice: 1 }] }], {
      refno: 'R',
      actor: 'u',
    });
    expect(note.params).toEqual({ item: 'A', unit: '', bill: 'R' });
  });

  it('N2: a new line lost to another writer (23P01) is rolled back to its savepoint and kept — no 500, no Q4 entry, no audit', async () => {
    const race = Object.assign(new Error('conflicting key value violates exclusion constraint "ex_ipm_overlap"'), { code: '23P01' });
    const { svc, deps } = prices({ bulk: { applyBucketPrice: jest.fn(async () => Promise.reject(race)), auditWrites: jest.fn() } });
    const t = tx();
    const out = await svc.apply(t as never, work(false), { refno: 'SCV/1', actor: 'u', today: '2026-11-24' });
    expect(out.oldPrices.size).toBe(0);
    expect(deps.bulk.auditWrites).not.toHaveBeenCalled();
    const sql = (t.$executeRaw.mock.calls as unknown as Array<[TemplateStringsArray]>).map((c) => c[0].join('?').trim());
    expect(sql).toEqual(['SAVEPOINT csp_price_insert', 'ROLLBACK TO SAVEPOINT csp_price_insert']);
  });

  it('V4 c: the lost line is said — PUR_PRICE_KEPT_NEWER at items.N with P2\'s params, from the winning line\'s last logged change', async () => {
    const race = Object.assign(new Error('conflicting key value violates exclusion constraint "ex_ipm_overlap"'), { code: '23P01' });
    const findPriceRows = jest.fn(async () => [{ index: 0, ipmId: 'ipm-winner', effectiveFrom: '2026-11-24', future: false }]);
    const { svc, deps } = prices({
      bulk: { applyBucketPrice: jest.fn(async () => Promise.reject(race)), auditWrites: jest.fn() },
      priceGateway: { findBucketRowForUpdate: jest.fn(async () => null), snapshotRows: jest.fn(async () => new Map()), findPriceRows },
    });
    const out = await svc.apply(tx() as never, work(false), { refno: 'SCV/1', actor: 'u', today: '2026-11-24' });
    // the probe: this company, the branch the write targets, the item's base unit, its key
    expect(findPriceRows).toHaveBeenCalledWith(expect.anything(), [expect.objectContaining({ companyId: 'co', itemId: 'p2', uomId: 'uom-p2', mrp: null, salePrice: null })], undefined);
    expect(deps.stepGateway.lastChange).toHaveBeenCalledWith(expect.anything(), 'ipm-winner');
    const when = whenText(new Date('2026-11-30T04:45:00Z'), true);
    expect(when).toMatch(/^30-11-2026 10:15\sAM$/u);
    expect(out.notes).toEqual([
      {
        code: 'PUR_PRICE_KEPT_NEWER',
        rule: 'MAKE',
        field: 'items.2',
        lineNo: 2,
        message: `Line 2: Sugar 500 g Pkt Packet price not updated — changed at the same moment on ${when} (item card, VKPOS); that change stands and the entry keeps its typed price as history.`,
        params: { n: 2, item: 'Sugar 500 g Pkt', unit: 'Packet', when, who: 'VKPOS', source: 'item card' },
      },
    ]);
    // no winning line found (or no log): the three base params only
    const bare = prices({
      bulk: { applyBucketPrice: jest.fn(async () => Promise.reject(race)), auditWrites: jest.fn() },
      priceGateway: { findBucketRowForUpdate: jest.fn(async () => null), snapshotRows: jest.fn(async () => new Map()), findPriceRows: jest.fn(async () => []) },
    });
    const none = await bare.svc.apply(tx() as never, work(false), { refno: 'SCV/1', actor: 'u', today: '2026-11-24' });
    expect(none.notes.map((n) => n.params)).toEqual([{ n: 2, item: 'Sugar 500 g Pkt', unit: 'Packet' }]);
    expect(none.notes.map((n) => n.rule)).toEqual(['MAKE']);
  });

  it('N2: an UPDATE of an existing line is not wrapped; the confirmed below-cost RETs reach the price audit', async () => {
    const { svc, deps } = prices({
      priceGateway: { findBucketRowForUpdate: jest.fn(async () => ({ ipmId: 'ipm-new' })), snapshotRows: jest.fn(async () => new Map()) },
    });
    const t = tx();
    const out = await svc.apply(t as never, work(true), { refno: 'SCV/1', actor: 'u', today: '2026-11-24' });
    expect(out.oldPrices.get(2)).toEqual([expect.objectContaining({ ipmId: 'ipm-new', action: 'UPDATE', afterToken: 'tok' })]);
    expect(out.notes).toEqual([]);
    expect(t.$executeRaw).not.toHaveBeenCalled();
    const ctx = (deps.bulk.auditWrites.mock.calls as unknown as unknown[][])[0][2] as { confirmedBelowCost: Array<Record<string, unknown>> };
    expect(ctx.confirmedBelowCost).toEqual([
      expect.objectContaining({ lineNo: 2, itemId: 'p2', verdict: 'BELOW_COST', level: 2, code: 'SCV_PRICE_BELOW_COST', cost: 21.84 }),
    ]);
    // not confirmed (the policy did not ask): none named
    const again = prices({ priceGateway: { findBucketRowForUpdate: jest.fn(async () => ({ ipmId: 'ipm-new' })), snapshotRows: jest.fn(async () => new Map()) } });
    await again.svc.apply(tx() as never, work(false), { refno: 'SCV/1', actor: 'u', today: '2026-11-24' });
    expect(((again.deps.bulk.auditWrites.mock.calls as unknown as unknown[][])[0][2] as { confirmedBelowCost: unknown[] }).confirmedBelowCost).toEqual([]);
  });
});
