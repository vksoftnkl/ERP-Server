import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { calcPurchase, type CalcLineIn } from '../common/purchase-calc';
import { purchaseChargeInput, type PurchaseChargeMaster } from '../common/purchase-charges';
import { poChargeRate, poFigures, poGoodsValue, poSavedTaxSplit, poSupplierTaxMode, type PoTaxMode } from './purchase-order-figures';
import { PurchaseOrderService, poSaveProblems, type SavePurchaseOrderDto } from './purchase-order';
import type { PrismaService } from 'src/database/prisma/prisma.service';
import type { RequestContextService } from 'src/common/request-context/request-context.service';
import type { AuditLogService } from 'src/modules/audit-log/audit-log.service';

// PO rework Phase 2b (plan-po-rework-2026-11-28 §5.1 / §5.2). Expected figures are worked by hand from the rules.
const s = (v: Prisma.Decimal) => v.toFixed(2);
const D = (v: number | string) => new Prisma.Decimal(v);

const master = (m: Partial<PurchaseChargeMaster>): PurchaseChargeMaster => ({
  chg_id: 'c', chg_name: 'charge', chg_type: 'ADD', chg_method: 'FIXED', chg_default_rate: null, chg_cost_alloc: 'VALUE',
  chg_before_tax: false, chg_tax_apl: false, chg_landing_cost: true, chg_on_bill: true, chg_ledger_code: 'l', chg_role: null,
  tax_rate_perc: null, chg_tax_id: null, ...m,
});
/** As compute() builds it, now with the supplier's tax mode. */
function po(lines: { qty: number; rate: number; gstPct: number; cessPct?: number }[], opts: { interState?: boolean; taxMode?: PoTaxMode; charges?: PurchaseChargeMaster[] } = {}) {
  const ins: CalcLineIn[] = lines.map((l, i) => ({ key: String(i + 1), billedQty: l.qty, receivedQty: l.qty, damagedQty: 0, freeQty: 0, rate: l.rate, gstPct: l.gstPct, cessPct: l.cessPct }));
  const calc = calcPurchase({ interState: !!opts.interState, supplierTaxMode: opts.taxMode ?? null, roundOffStep: 0, lines: ins,
    charges: (opts.charges ?? []).map((m, i) => purchaseChargeInput(m, {}, String(i))) });
  return poFigures(calc, lines);
}

describe('B17 — the supplier\'s tax mode (as the Purchase Entry reads sup_gst_type)', () => {
  it('COMP… → COMPOSITION, UNREG… → UNREGISTERED, anything else REGULAR', () => {
    expect(['COMPOSITION', 'Composition', 'UNREGISTERED', 'Unregistered', 'REGULAR', 'SEZ', 'OVERSEAS', '', null, undefined].map(poSupplierTaxMode))
      .toEqual(['COMPOSITION', 'COMPOSITION', 'UNREGISTERED', 'UNREGISTERED', 'REGULAR', 'REGULAR', 'REGULAR', 'REGULAR', 'REGULAR', 'REGULAR']);
  });

  it('unregistered / composition: no GST on the lines nor on an after-tax charge; the PO total is the goods + charge', () => {
    const charge = master({ chg_tax_apl: true, tax_rate_perc: D(18), chg_default_rate: D(50) });
    for (const taxMode of ['UNREGISTERED', 'COMPOSITION'] as const) {
      const r = po([{ qty: 10, rate: 100, gstPct: 18 }], { taxMode, charges: [charge] });
      expect([s(r.lines[0].gstPct), s(r.lines[0].tax), s(r.totals.tax), s(r.totals.cgst), s(r.totals.sgst), s(r.totals.igst), s(r.totals.cess), s(r.totals.chargeTax), s(r.totals.poTotal)])
        .toEqual(['0.00', '0.00', '0.00', '0.00', '0.00', '0.00', '0.00', '0.00', '1050.00']);
    }
  });

  it('the approval basis drops the GST too (goods 1000, not 1180)', () => {
    const lines: CalcLineIn[] = [{ key: '1', billedQty: 10, rate: 100, gstPct: 18 }];
    expect([s(poGoodsValue(lines, false).value), s(poGoodsValue(lines, false, 'REGULAR').value), s(poGoodsValue(lines, false, 'UNREGISTERED').value), s(poGoodsValue(lines, true, 'COMPOSITION').value)])
      .toEqual(['1180.00', '1180.00', '1000.00', '1000.00']);
  });
});

describe('C21 / C23 — the totals\' GST split (Σ = tax)', () => {
  it('intra-state: CGST + SGST halves, cess apart, Σ = tax', () => {
    // 10 × 100 @ 18 % + 1 % cess → 90 + 90 + 10; 5 × 200 @ 5 % → 25 + 25
    const t = po([{ qty: 10, rate: 100, gstPct: 18, cessPct: 1 }, { qty: 5, rate: 200, gstPct: 5 }]).totals;
    expect([s(t.cgst), s(t.sgst), s(t.igst), s(t.cess), s(t.tax)]).toEqual(['115.00', '115.00', '0.00', '10.00', '240.00']);
    expect(s(t.cgst.plus(t.sgst).plus(t.igst).plus(t.cess))).toBe(s(t.tax));
  });
  it('inter-state: all IGST', () => {
    const t = po([{ qty: 10, rate: 100, gstPct: 18 }], { interState: true }).totals;
    expect([s(t.cgst), s(t.sgst), s(t.igst), s(t.tax)]).toEqual(['0.00', '0.00', '180.00', '180.00']);
  });
  it('a charge\'s own GST stays out of the split (it is chargeTax)', () => {
    const t = po([{ qty: 10, rate: 100, gstPct: 18 }], { charges: [master({ chg_tax_apl: true, tax_rate_perc: D(18), chg_default_rate: D(50) })] }).totals;
    expect([s(t.cgst), s(t.sgst), s(t.tax), s(t.chargeTax)]).toEqual(['90.00', '90.00', '180.00', '9.00']);
  });
  it('/get: the saved lines summed, 2 places', () => {
    expect(poSavedTaxSplit([{ poiCgstAmt: D('9.5'), poiSgstAmt: D('9.5'), poiIgstAmt: D(0), poiCessAmt: null },
                            { poiCgstAmt: '1.25', poiSgstAmt: '1.25', poiIgstAmt: D(0), poiCessAmt: D(2) }]))
      .toEqual({ cgst: '10.75', sgst: '10.75', igst: '0.00', cess: '2.00' });
    expect(poSavedTaxSplit([])).toEqual({ cgst: '0.00', sgst: '0.00', igst: '0.00', cess: '0.00' });
  });
});

describe('B18 — a typed charge amount clears the rate', () => {
  it('amount and no rate → rate 0; a sent rate is kept; neither → the master\'s default', () => {
    expect([
      poChargeRate({ amount: 80 }, D(25)), poChargeRate({ amount: 80, rate: null }, D(25)),
      poChargeRate({ amount: 80, rate: 30 }, D(25)), poChargeRate({ rate: 30 }, D(25)),
      poChargeRate({}, D(25)), poChargeRate({}, null),
      poChargeRate({ amount: 0 }, D(25)),   // 0 is not a typed amount: calcPurchase prices it by the rate
    ].map(String)).toEqual(['0', '0', '30', '30', '25', '0', '25']);
  });
});

const header = (h: Partial<SavePurchaseOrderDto['header']> = {}): SavePurchaseOrderDto['header'] => ({
  companyId: 'c', branchId: 'b', accYear: '2026-2027', deviceId: 'd', supplierId: 's', docDate: '2026-11-25', ...h,
});
const line = (l: Partial<SavePurchaseOrderDto['lines'][number]> = {}): SavePurchaseOrderDto['lines'][number] => ({ lineNo: 1, itemId: 'i', uomId: 'u', qty: 6, rate: 50, ...l });

describe('§5.1 — the save\'s refusals (B5, B6, B7, A3)', () => {
  it('a clean PO has none; the edges pass (qty 0 + free 2, 100 %, expected = PO date, 3650 days)', () => {
    expect(poSaveProblems({ header: header(), lines: [line()] })).toEqual([]);
    expect(poSaveProblems({ header: header({ expectedDate: '2026-11-25', creditDays: 3650 }),
                            lines: [line({ qty: 0, freeQty: 2 }), line({ lineNo: 2, discPct: 100, schPct: 100 })] })).toEqual([]);
  });

  it('B5: ordered + free = 0 → PUR_PO_LINE_NO_QTY on lines.{i}.qty', () => {
    expect(poSaveProblems({ header: header(), lines: [line(), line({ lineNo: 2, qty: 0 }), line({ lineNo: 3, qty: 0, freeQty: 0 })] })).toEqual([
      { field: 'lines.1.qty', code: 'PUR_PO_LINE_NO_QTY', message: 'Line 2: ordered and free are both 0' },
      { field: 'lines.2.qty', code: 'PUR_PO_LINE_NO_QTY', message: 'Line 3: ordered and free are both 0' },
    ]);
  });

  it('B6: discount and scheme above 100 → PUR_PO_DISC_OVER_100 on each field', () => {
    expect(poSaveProblems({ header: header(), lines: [line({ discPct: 101, schPct: 150 })] })).toEqual([
      { field: 'lines.0.discPct', code: 'PUR_PO_DISC_OVER_100', message: 'Line 1: discount 101 % is above 100' },
      { field: 'lines.0.schPct', code: 'PUR_PO_DISC_OVER_100', message: 'Line 1: scheme 150 % is above 100' },
    ]);
  });

  it('B7 / A3: expected before the PO date, credit days above 3650 → the header ones, after every line problem', () => {
    expect(poSaveProblems({ header: header({ expectedDate: '2026-11-20', creditDays: 4000 }), lines: [line({ qty: 0 })] })).toEqual([
      { field: 'lines.0.qty', code: 'PUR_PO_LINE_NO_QTY', message: 'Line 1: ordered and free are both 0' },
      { field: 'header.expectedDate', code: 'PUR_PO_EXPECTED_BEFORE_DATE', message: 'Expected 20/11/2026 is before the PO date 25/11/2026' },
      { field: 'header.creditDays', code: 'PUR_PO_CREDIT_DAYS_MAX', message: 'Credit days 4000: 3650 at most' },
    ]);
  });
});

describe('PurchaseOrderService (Prisma mocked)', () => {
  let queryRaw: jest.Mock;
  let transaction: jest.Mock;
  let service: PurchaseOrderService;
  const sqlOf = (call: unknown[]) => (call[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ');

  beforeEach(() => {
    queryRaw = jest.fn().mockResolvedValue([]);
    transaction = jest.fn();
    service = new PurchaseOrderService(
      { $queryRaw: queryRaw, $transaction: transaction } as unknown as PrismaService,
      { getUserId: () => 'user-1' } as unknown as RequestContextService,
      {} as AuditLogService,
      { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-12', calendarToday: '2026-12-12' }), businessToday: async () => '2026-12-12', yearHolding: async () => null } as never,
    );
  });

  it('save: refused 422 with every problem before any read or write', async () => {
    const dto = { header: header({ creditDays: 3651 }), lines: [line({ discPct: 120 })] } as SavePurchaseOrderDto;
    const e = await service.save(dto).catch((x: unknown) => x) as HttpException;
    expect(e).toBeInstanceOf(HttpException);
    expect(e.getStatus()).toBe(422);
    expect(e.getResponse()).toEqual({ success: false, message: 'Line 1: discount 120 % is above 100', errors: [
      { field: 'lines.0.discPct', code: 'PUR_PO_DISC_OVER_100', message: 'Line 1: discount 120 % is above 100' },
      { field: 'header.creditDays', code: 'PUR_PO_CREDIT_DAYS_MAX', message: 'Credit days 3651: 3650 at most' },
    ] });
    expect(transaction).not.toHaveBeenCalled();
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('validate: an unregistered supplier answers taxMode UNREGISTERED, no GST, the split all 0 — and refuses nothing', async () => {
    queryRaw.mockImplementation((strings: TemplateStringsArray) => {
      const t = strings.join('?');
      if (t.includes('FROM purchase.suppliers')) return Promise.resolve([{ sup_id: 's', sup_name: 'Balathevan Agency', sup_state_code: '33', sup_gst_type: 'UNREGISTERED', sup_gst_no: null, sup_credit_days: 0 }]);
      if (t.includes('FROM public.branch_master')) return Promise.resolve([{ state: '33' }]);
      if (t.includes('FROM inventory.item_unit_conversion iuc')) return Promise.resolve([{ iuc_id: 'u', iuc_item_id: 'i', iuc_to_base_factor: D(1), base_iuc_id: 'u', item_default_tax_id: 't', item_hsn_code: null, item_name: 'x' }]);
      if (t.includes('FROM inventory.tax_rate_master')) return Promise.resolve([{ tax_id: 't', tax_rate_perc: D(18), tax_cess_perc: null, tax_cess_per_unit: null }]);
      return Promise.resolve([]);
    });
    // qty 0 (B5) and 150 % (B6) are save refusals only: validate still answers figures
    const out = await service.preview({ header: header(), lines: [line({ qty: 10, rate: 100 }), line({ lineNo: 2, qty: 0, freeQty: 0, discPct: 150 })] } as SavePurchaseOrderDto) as unknown as {
      header: Record<string, unknown>; lines: Record<string, unknown>[]; totals: Record<string, unknown> };
    expect(out.header.taxMode).toBe('UNREGISTERED');
    expect([String(out.lines[0].gstPct), String(out.lines[0].tax), String(out.totals.tax)]).toEqual(['0', '0', '0']);
    expect([out.totals.cgst, out.totals.sgst, out.totals.igst, out.totals.cess]).toEqual(['0.00', '0.00', '0.00', '0.00']);
    expect(String(out.totals.taxable)).toBe('1000');
  });

  it('validate: a regular intra-state supplier splits CGST / SGST', async () => {
    queryRaw.mockImplementation((strings: TemplateStringsArray) => {
      const t = strings.join('?');
      if (t.includes('FROM purchase.suppliers')) return Promise.resolve([{ sup_id: 's', sup_name: 'ZT-PUR Supplier', sup_state_code: '33', sup_gst_type: 'REGULAR', sup_gst_no: '33ABCDE1234F1Z5', sup_credit_days: 30 }]);
      if (t.includes('FROM public.branch_master')) return Promise.resolve([{ state: '33' }]);
      if (t.includes('FROM inventory.item_unit_conversion iuc')) return Promise.resolve([{ iuc_id: 'u', iuc_item_id: 'i', iuc_to_base_factor: D(1), base_iuc_id: 'u', item_default_tax_id: 't', item_hsn_code: null, item_name: 'x' }]);
      if (t.includes('FROM inventory.tax_rate_master')) return Promise.resolve([{ tax_id: 't', tax_rate_perc: D(18), tax_cess_perc: null, tax_cess_per_unit: null }]);
      return Promise.resolve([]);
    });
    const out = await service.preview({ header: header(), lines: [line({ qty: 10, rate: 100 })] } as SavePurchaseOrderDto) as unknown as { header: Record<string, unknown>; totals: Record<string, unknown> };
    expect(out.header.taxMode).toBe('REGULAR');
    expect([out.totals.cgst, out.totals.sgst, out.totals.igst, out.totals.cess, String(out.totals.tax)]).toEqual(['90.00', '90.00', '0.00', '0.00', '180']);
    // owner 16-12 (A): refusals[] carries only PUR_DOC_OTHER_BRANCH (a stored PO of another branch) — a new PO: empty, no PO read
    expect((out as unknown as { refusals: unknown[] }).refusals).toEqual([]);
  });

  it('pending-lines: the six new keys are in the SELECT; pendingQty keeps its expression; rows with nothing pending dropped', async () => {
    queryRaw.mockResolvedValueOnce([{ poiId: 'a', pendingQty: D(4) }, { poiId: 'b', pendingQty: D(0) }]);
    const rows = await service.pendingLines({ companyId: 'c', branchId: 'b', supplierId: 's' });
    expect(rows).toEqual([{ poiId: 'a', pendingQty: D(4), freeQty: D(0), receivedFreeQty: D(0), pendingFreeQty: D(0) }]);
    const sql = sqlOf(queryRaw.mock.calls[0]);
    for (const k of ['po.po_expected_date AS "expectedDate"', 'ROUND(uq.q / NULLIF(poi.poi_to_base_factor, 0), 6) AS "receivedQty"', 'poi.poi_short_closed_qty AS "shortClosedQty"',
                     'poi.poi_gst_pct AS "gstPct"', '* poi.poi_total_amt / NULLIF(poi.poi_qty, 0), 2) AS "pendingValue"', 'po.po_net_amt AS "poNetAmt"',
                     'poi.poi_qty - uq.q / NULLIF(poi.poi_to_base_factor, 0) - poi.poi_short_closed_qty AS "pendingQty"',
                     'CROSS JOIN LATERAL (SELECT COALESCE(SUM(used.q), 0) AS q, COALESCE(SUM(used.free), 0) AS free, COALESCE(SUM(used.before), 0) AS before FROM used WHERE used.id = poi.poi_id) uq'])
      expect(sql).toContain(k);
  });

  it('get: header.taxMode from the supplier now, totals.cgst / sgst / igst / cess from the saved lines', async () => {
    const hdr = { poId: 'p', poAccYear: '2026-2027', poCompanyId: 'c', poBranchId: 'b', poSupplierId: 's', poDeliverGodownId: null, poAgentId: null, poTermsId: null,
                  poStatus: 'POSTED', poApprovalStatus: 'NOT_REQUIRED', poRevisionNo: 1, poNetAmt: D('1180'), poChargesAmt: D(0), poRefno: 'PO/2026-2027/D14/00001' };
    const ln = { poiId: 'l1', poiItemId: 'i', poiUomId: 'u', poiToBaseFactor: D(1), poiQty: D(10), poiShortClosedQty: D(0), poiTotalAmt: D('1180'),
                 poiCgstAmt: D(90), poiSgstAmt: D(90), poiIgstAmt: D(0), poiCessAmt: D(0) };
    const prisma = {
      $queryRaw: jest.fn().mockImplementation((strings: TemplateStringsArray) =>
        Promise.resolve(strings.join('?').includes('SELECT sup_gst_type FROM purchase.suppliers') ? [{ sup_gst_type: 'Composition' }] : [])),
      purOrder: { findFirst: jest.fn().mockResolvedValue(hdr) },
      purOrderItem: { findMany: jest.fn().mockResolvedValue([ln]) },
    };
    const svc = new PurchaseOrderService(prisma as unknown as PrismaService, { getUserId: () => 'u' } as unknown as RequestContextService, {} as AuditLogService, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-12', calendarToday: '2026-12-12' }), businessToday: async () => '2026-12-12', yearHolding: async () => null } as never);
    const out = await svc.get('p', '2026-2027') as unknown as { header: Record<string, unknown>; totals: Record<string, unknown> };
    // a PO saved with GST keeps it (Q15): the split is what is stored, taxMode is what a save would now apply
    expect(out.header.taxMode).toBe('COMPOSITION');
    expect([out.totals.cgst, out.totals.sgst, out.totals.igst, out.totals.cess, out.totals.orderedValue]).toEqual(['90.00', '90.00', '0.00', '0.00', '1180.00']);
    expect(out.header.isConverted).toBe(false);
  });
});
