import { Prisma } from '@prisma/client';
import { approxProfit, billNoValueIssue, poSourceOf, receivedByIssue, sellCellsShown } from './purchase-invoice-extras';
import { PurchaseInvoiceService } from './purchase-invoice.service';
import { AUDIT_SCREEN_MENUS } from 'src/modules/audit-log/audit-screen-menus.constants';
import { SellingPriceBulkService } from 'src/modules/stocks/selling-price-bulk/selling-price-bulk.service';
import { PurchaseLookupService } from '../lookup/purchase-lookup';

// Purchase Entry batch B (22-12-2026) — B8 profit, B9 revisions, B10 source qty / rate, B12 Received by, B13 a bill of 0.00
jest.mock('../common/purchase-settings', () => ({ loadPurchaseSettings: async () => ({ priceUpdate: 'NONE' }) }));
const D = (v: number | string) => new Prisma.Decimal(v);

describe('approxProfit (B8, 3.0 calcTotal)', () => {
  it('the plan\'s example: 10 + 2 free at 100 + 18 %, own freight 20, Sell A 130', () =>
    expect(approxProfit([{ billed: 10, free: 2, sellA: 130, total: 1180 }], 1180, 20)).toEqual({ saleValue: '1560.00', cost: '1200.00', amount: '360.00', pct: '30.00', linesWithoutSellA: 0 }));
  it('a loss is negative', () => expect(approxProfit([{ billed: 10, free: 0, sellA: 90, total: 1000 }], 1000, 0)).toMatchObject({ amount: '-100.00', pct: '-10.00' }));
  it('owner 23-12: a line without Sell A (null or 0) is left out with its cost, and counted', () =>
    expect(approxProfit([{ billed: 1, free: 0, sellA: null, total: 30 }, { billed: 1, free: 0, sellA: 0, total: 30 }, { billed: 1, free: null, sellA: 50, total: 40 }], 100, null))
      .toEqual({ saleValue: '50.00', cost: '40.00', amount: '10.00', pct: '25.00', linesWithoutSellA: 2 }));
  it('charges go with the lines by value: 100 + 300 of goods, net 440, own freight 40 → the 100 line costs 120', () =>
    expect(approxProfit([{ billed: 1, free: 0, sellA: 150, total: 100 }, { billed: 1, free: 0, sellA: null, total: 300 }], 440, 40)).toMatchObject({ cost: '120.00', amount: '30.00' }));
  it('no line has a Sell A: nothing counted', () =>
    expect(approxProfit([{ billed: 1, free: 0, sellA: null, total: 100 }], 100, 0)).toEqual({ saleValue: '0.00', cost: '0.00', amount: '0.00', pct: null, linesWithoutSellA: 1 }));
  it('cost 0 → pct null', () => expect(approxProfit([{ billed: 0, free: 3, sellA: 10, total: 0 }], 0, 0)).toEqual({ saleValue: '30.00', cost: '0.00', amount: '30.00', pct: null, linesWithoutSellA: 0 }));
  it('the Sell cells are there only when Post writes prices', () =>
    expect(['UPDATE_PRICES', 'OPEN_CHANGE_SELLING', 'COST_ONLY', 'NONE', null].map(sellCellsShown)).toEqual([true, true, false, false, false]));
});

describe('billNoValueIssue (B13)', () => {
  it('0.00 → PUR_BILL_NO_VALUE on lines', () => expect(billNoValueIssue(0, 0)).toMatchObject({ code: 'PUR_BILL_NO_VALUE', level: 'REFUSE', field: 'lines', lineNo: null }));
  it('a value, or only our own charges → none', () => { expect(billNoValueIssue(1, 0)).toBeNull(); expect(billNoValueIssue(0, 20)).toBeNull(); });
});

describe('poSourceOf (B10)', () => {
  const po = { poi_qty: D(5), poi_short_closed_qty: D(1), poi_to_base_factor: D(12), poi_rate: D(120), used_base: D(12) };
  it('the PO\'s unit; another unit of the item; never below 0', () => {
    const s = (f: number, p = po) => { const r = poSourceOf(p, f); return [String(r.qty), String(r.rate)]; };
    expect(s(12)).toEqual(['3', '120']);
    expect(s(1)).toEqual(['36', '10']);
    expect(s(12, { ...po, used_base: D(100) })).toEqual(['0', '120']);
  });
});

describe('receivedByIssue (B12)', () => {
  it('not sent / cleared: no read; an employee: fine; else PUR_RECEIVED_BY_NOT_FOUND', async () => {
    const q = jest.fn().mockResolvedValueOnce([{ n: 1n }]).mockResolvedValueOnce([{ n: 0n }]);
    const db = { $queryRaw: q } as never;
    expect(await receivedByIssue(db, undefined)).toBeNull();
    expect(await receivedByIssue(db, null)).toBeNull();
    expect(await receivedByIssue(db, 'e0', 'e0')).toBeNull();   // the bill already names him: deleted since is fine
    expect(q).not.toHaveBeenCalled();
    expect(await receivedByIssue(db, 'e1')).toBeNull();
    expect(await receivedByIssue(db, 'e2')).toMatchObject({ code: 'PUR_RECEIVED_BY_NOT_FOUND', field: 'header.receivedById', level: 'REFUSE' });
  });
});

describe('PurchaseInvoiceService.save — the revision (B9) and Received by', () => {
  function setup(o: { employee?: boolean; fail?: boolean } = {}) {
    const tx = { $queryRaw: jest.fn(async () => (o.employee === false ? [{ n: 0n }] : [{ n: 1n }])), $executeRaw: jest.fn(), purItemAlloc: { deleteMany: jest.fn() }, purInvoiceItem: { deleteMany: jest.fn() } };
    const audit = { logDocumentRevision: jest.fn(async () => ({ revNo: 1 })) };
    const svc = new PurchaseInvoiceService({ $transaction: (fn: (t: unknown) => unknown) => fn(tx) } as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never, audit as never);
    const stub = (name: string, v: unknown) => jest.spyOn(svc as never, name as never).mockImplementation((async () => v) as never) as unknown as jest.Mock;
    stub('lockedDraft', { piSlno: 1n, piRefno: 'PUR/1', piDeviceId: 'd', piCompanyId: 'c', piBranchId: 'b' });
    stub('saveDateRefusals', []); stub('assertNotDuplicate', undefined); stub('collectIssues', { issues: [], checks: new Map() });
    const prepare = stub('prepare', {});
    const post = stub('postInTx', []);
    stub('get', { header: {} });
    const write = stub('writeDocument', 'pi1');
    if (o.fail) write.mockRejectedValue(new Error('refused'));
    let n = 0;
    const doc = jest.spyOn(svc as never, 'billDoc' as never).mockImplementation((async () => ({ out: { header: { piRefno: 'PUR/1', piSlno: 7n, read: ++n }, lines: [] } })) as never) as unknown as jest.Mock;
    return { svc, audit, tx, doc, prepare, post };
  }
  const dto = (h: Record<string, unknown> = {}) => ({ header: { piId: 'pi1', companyId: 'c', branchId: 'b', accYear: '2026-2027', deviceId: 'd', ...h }, lines: [] }) as never;

  it('one revision per save, in the save\'s transaction: before read ahead of the deletes, after read last', async () => {
    const h = setup();
    await h.svc.save(dto());
    expect(h.audit.logDocumentRevision).toHaveBeenCalledTimes(1);
    const [input, tx] = h.audit.logDocumentRevision.mock.calls[0] as unknown as [Record<string, unknown>, unknown];
    expect(input).toMatchObject({ screenName: 'purchase invoice', tableName: 'pur_invoice', docId: 'pi1', displayName: 'PUR/1', before: { header: { read: 1, piSlno: '7' } }, after: { header: { read: 2 } }, notes: 'Purchase Entry updated' });
    expect(tx).toBe(h.tx);
    expect(h.doc.mock.invocationCallOrder[0]).toBeLessThan(h.tx.purInvoiceItem.deleteMany.mock.invocationCallOrder[0]);
  });
  it('save and post = one revision, after the post', async () => {
    const h = setup();
    jest.spyOn(h.svc as never, 'assertPrintedAmount' as never).mockImplementation((() => undefined) as never);
    await h.svc.save(dto({ post: true }));
    expect(h.audit.logDocumentRevision).toHaveBeenCalledTimes(1);
    expect(h.audit.logDocumentRevision.mock.calls[0]).toEqual([expect.objectContaining({ notes: 'Purchase Entry updated and posted' }), h.tx]);
    expect(h.post.mock.invocationCallOrder[0]).toBeLessThan(h.doc.mock.invocationCallOrder[1]);
  });
  it('a refused save writes none', async () => {
    const h = setup({ fail: true });
    await expect(h.svc.save(dto())).rejects.toThrow('refused');
    expect(h.audit.logDocumentRevision).not.toHaveBeenCalled();
  });
  it('Received by not an employee: 422 before the bill is worked', async () => {
    const h = setup({ employee: false });
    await expect(h.svc.save(dto({ receivedById: 'e2' }))).rejects.toMatchObject({ status: 422, response: { errors: [{ field: 'header.receivedById', code: 'PUR_RECEIVED_BY_NOT_FOUND' }] } });
    expect(h.prepare).not.toHaveBeenCalled();
  });
});

describe('the bill\'s profit when it has no Sell cells', () => {
  it('Cost only / Do nothing: the item\'s Sell A in force; with Sell cells a blank one stays blank and nothing is read', async () => {
    const currentSellA = jest.fn(async () => [D(130), null]);
    const svc = new PurchaseInvoiceService({} as never, {} as never, {} as never, {} as never, { currentSellA } as never, {} as never, {} as never, {} as never, {} as never) as never as {
      profitOf: (...a: unknown[]) => Promise<unknown> };
    const lines = [{ itemId: 'i', uomId: 'u', mrp: null, billed: 10, free: 2, sellA: null }, { itemId: 'j', uomId: 'u', mrp: null, billed: 1, free: 0, sellA: null }];
    expect(await svc.profitOf({}, 'c', 'b', 'COST_ONLY', D(1180), D(20), lines)).toEqual({ saleValue: '1560.00', cost: '1200.00', amount: '360.00', pct: '30.00', linesWithoutSellA: 1 });
    expect(currentSellA).toHaveBeenCalledTimes(1);
    expect(await svc.profitOf({}, 'c', 'b', 'UPDATE_PRICES', D(1180), D(20), lines)).toMatchObject({ saleValue: '0.00', linesWithoutSellA: 2 });
    expect(currentSellA).toHaveBeenCalledTimes(1);
  });
  it('currentSellA: Price A of the row in force, null when the unit has none', async () => {
    const svc = Object.create(SellingPriceBulkService.prototype) as SellingPriceBulkService;
    Object.assign(svc, { gateway: { loadRowCosts: async () => [{ prices: [130, 0, 0, 0] }, { prices: [0, 9, 0, 0] }, {}] } });
    const r = { itemId: 'i', uomId: 'u', mrp: null };
    expect((await svc.currentSellA({} as never, 'c', 'b', [r, r, r])).map((v) => v && String(v))).toEqual(['130', null, null]);
  });
});

describe('the readers around it', () => {
  it('the revisions are read with View on Purchase Entry (menu 24)', () => expect(AUDIT_SCREEN_MENUS.get('purchase invoice')).toEqual([24]));
  it('the item strip\'s PO rate skips a line with only free pieces due', async () => {
    const base = { itemId: 'i', discPct: D(0), schPct: D(0), refno: 'PO/1', poId: 'p', accYear: 'y' };
    const orders = { pendingLines: async () => [{ ...base, poiId: 'free', pendingQty: D(0), rate: D(0) }, { ...base, poiId: 'paid', pendingQty: D(4), rate: D(90) }] };
    const db = { $queryRaw: jest.fn(async (a: unknown) => ((a as string[]).join('?').includes('AS item_name, b.iuc_id') ? [{ item_name: 'ZT', base_iuc: 'u', base_unit: 'Pcs' }] : [])) };
    const svc = new PurchaseLookupService(db as never, orders as never);
    const r = await svc.itemContext({ companyId: 'c', branchId: 'b', supplierId: 's', itemId: 'i', onDate: '2026-12-22' } as never) as unknown as { poRate: { poiId: string } };
    expect(r.poRate.poiId).toBe('paid');
  });
});
