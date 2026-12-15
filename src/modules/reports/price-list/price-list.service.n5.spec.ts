import * as ExcelJS from 'exceljs';
import type { StoredRun } from './price-list-run.store';
import { headFor, priceListWorkbook } from './price-list.service';
import type { PriceListRow, RunChoices } from './types/price-list.types';

/**
 * Review N5 (owner 15-12 "dont show cost price"): a customer on level 7 (Cost)
 * or 6 (Min) — their own or sales.default_price_level — has the Customer
 * column left out for a user without OVERRIDE (head.customer.rateHidden /
 * rateHiddenReason; the xlsx prints "—"). With OVERRIDE it shows.
 */

const choices = {
  companyId: 'c1', branchId: 'b1', asOn: '2026-12-15', customerId: 'cu1', units: 'BASE', paper: 'STANDARD',
  stock: false, groupIds: [], brandIds: [], categoryIds: [], groupBy: 'GROUP', priceListOnly: true, godownId: null,
  withGst: true, noPrice: 'LEAVE_OUT', changedSince: { mode: 'NONE', date: null }, onlyChanged: false,
  columns: { mrp: true, gst: true, offers: true, costMin: false }, paperLevelIds: null, compactLevelId: null,
  print: { qtyOffers: true, schemes: true, itemCode: true, newPagePerGroup: true, tamil: null },
  greeting: null, message: null, validUntil: null, templateId: null,
} as RunChoices;

function runAt(levelId: number): StoredRun {
  const row: PriceListRow = {
    rowKey: 'i1', itemId: 'i1', code: 'C1', name: 'Product', nameTa: null, groupKey: 'g', groupName: 'G', unitsText: 'Pc',
    units: [
      { iucId: 'pc', unitName: 'Pc', factor: '1', role: 'BASE', mrp: '20.00', levels: { '1': '16.50' }, cust: '12.34', custOwn: false, cost: '12.34', min: '15.00', changed: {}, aheadLevels: [] },
    ],
    gstPerc: '18', offerChip: 'QTY', offers: [{ levelId, text: 'Pc 12+: 11.72' }], schemeNos: [], chips: [], noPrice: false, changed: false, ahead: false, stock: null,
  };
  return {
    runId: 'r1', userId: 'u1', companyId: 'c1', createdAt: 0, lastUsed: 0,
    choices,
    head: {
      companyId: 'c1', companyName: 'Acme', branchId: 'b1', branchName: 'CBE', asOn: '2026-12-15', asOnText: '15/12/2026',
      customer: { id: 'cu1', name: 'ZT', area: null, levelId, levelName: `L${levelId}`, lang: 'en' },
      withGst: true, units: 'BASE', paper: 'STANDARD', tamil: false,
    },
    levels: [{ id: 1, name: 'Whole Sale', short: 'WS', letter: 'A' }],
    tiles: {} as StoredRun['tiles'], changedSinceFrom: { mode: 'NONE', date: null, sentOnText: null },
    groups: [], schemes: [], warnings: [], rows: [row], extra: new Map(), stockRead: false,
    at: '2026-12-15T10:00:00', fyText: null, company: { addr1: null, addr2: null, addr3: null, gstin: null, phone: null },
  } as StoredRun;
}

async function sheetRow(run: StoredRun, seeCost: boolean): Promise<Record<string, unknown>> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await priceListWorkbook(run, seeCost)) as never);
  const ws = wb.getWorksheet('Price list')!;
  const head = (ws.getRow(1).values as unknown[]).slice(1).map(String);
  const vals = (ws.getRow(2).values as unknown[]).slice(1);
  const out = Object.fromEntries(head.map((h, i) => [h, vals[i] ?? null]));
  // the one rate column: "Rate (<level>) · Base unit"
  out.rate = out[head.find((h) => h.startsWith('Rate')) ?? ''] ?? null;
  return out;
}

describe('review N5: head.customer.rateHidden / rateHiddenReason', () => {
  it.each([
    [7, 'COST_LEVEL'],
    [6, 'MIN_LEVEL'],
  ])('level %i without OVERRIDE: hidden (%s); with OVERRIDE: shown', (levelId, reason) => {
    const head = runAt(levelId as number).head;
    expect(headFor(head, { override: false }).customer).toMatchObject({ rateHidden: true, rateHiddenReason: reason });
    expect(headFor(head, { override: true }).customer).toMatchObject({ rateHidden: false, rateHiddenReason: null });
    expect(head.customer).not.toHaveProperty('rateHidden'); // the stored run is not touched
  });

  it('any other level and a general list: not hidden', () => {
    expect(headFor(runAt(1).head, { override: false }).customer).toMatchObject({ rateHidden: false, rateHiddenReason: null });
    const general = { ...runAt(1).head, customer: null };
    expect(headFor(general, { override: false })).toBe(general);
  });
});

describe('review N5: the xlsx', () => {
  it('level 7 without OVERRIDE: the Rate column is "—", no qty offer, no figure anywhere', async () => {
    const r = await sheetRow(runAt(7), false);
    expect(r.rate).toBe('—');
    expect(r['Qty offers'] ?? '').toBe('');
    expect(JSON.stringify(r)).not.toContain('12.34');
  });

  it('level 7 with OVERRIDE: the rate and the cost show', async () => {
    const r = await sheetRow(runAt(7), true);
    expect(r.rate).toBe(12.34);
    expect(r['Qty offers']).toBe('Pc 12+: 11.72');
  });

  it('level 1 without OVERRIDE: the rate shows', async () => {
    expect((await sheetRow(runAt(1), false)).rate).toBe(12.34);
  });
});
