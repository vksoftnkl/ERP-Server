import { HttpException } from '@nestjs/common';
import type { ClockService } from 'src/modules/clock/clock.service';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { PurchaseInvoiceService } from './purchase-invoice.service';

// Txn date rule P2-2 — Purchase Entry (menu 24), plan §5.8 row 6 + Addendum 12-12: the REAL TxnDateService on a fake database
// (business day 12/12/2026, year 2026-2027 OPEN). A route that passes the guard stops at a sentinel just after it (PAST).

const CO = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BR = '019c8ea6-19e9-78a8-b15f-749e1cde7293';
const CO2 = '019c8ea6-19e9-78a8-b15f-749e1cde7299';
const PI = '019c8ea6-19e9-78a8-b15f-749e1cde7295';
const USER = '019c8ea6-19e9-78a8-b15f-749e1cde7294';
const GRI = '019c8ea6-19e9-78a8-b15f-749e1cde7296';
const PAST = new Error('PAST_THE_DATE_GUARD');
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

interface World {
  lock: string | null;
  tick: boolean;
  status: string;
  grn: { ref: string; d: string }[];
  stored: { status: string; company_id: string; branch_id: string; doc: string; inv: string | null; grcv: string | null; ewb: string | null } | null;
  band: string | null;
  mfg: { line_no: number; row_no: number; d: string }[];
}

function harness(over: Partial<World> = {}, findFirst: unknown = null) {
  const w: World = { lock: null, tick: true, status: 'OPEN', grn: [], stored: null, band: null, mfg: [], ...over };
  const scopes: unknown[][] = [];
  const q = jest.fn(async (a: unknown, ...values: unknown[]) => {
    const t = sqlText(a);
    if (t.includes('fn_app_settings_effective')) { scopes.push(values); return values.includes('till.day_cutoff') ? [{ v: '04:00' }] : []; }
    if (t.includes("to_char(now() AT TIME ZONE 'Asia/Kolkata'")) return [{ d: '2026-12-12' }];
    if (t.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: '2026-12-12' }];
    if (t.includes('FROM public.fiscal_years')) {
      return [{ fy_id: 'fy', fy_year_name: '2026-2027', fy_begin_date: '2026-04-01', fy_end_date: '2027-03-31', fy_books_begin_date: null, fy_status: w.status, fy_is_current: true }];
    }
    if (t.includes('FROM public.companys')) return [{ lock: w.lock, aato: 'LE_5CR' }];
    if (t.includes('FROM public.user_master')) return [{ tick: w.tick, days: null }];
    if (t.includes('FROM purchase.pur_grn_item gri')) return w.grn;
    if (t.includes('FROM public.txn_transport_detail')) return w.band ? [{ d: w.band }] : [];
    if (t.includes('FROM purchase.pur_item_alloc a')) return w.mfg;
    if (t.includes('FROM purchase.pur_invoice WHERE pi_id') && t.includes('pi_supplier_inv_date')) return w.stored ? [w.stored] : [];
    if (t.includes('FOR UPDATE')) return [];
    if (t.includes('br_name AS name')) return [{ name: 'ZT Branch' }];   // owner 16-12 (A): the stored branch a re-save from another one is told
    // the first read after the guard: prepare's supplier (save / validate), the bill rows' payment check (cancel)
    if (t.includes('FROM purchase.suppliers s') || t.includes('FROM accounts.acc_bill_balance')) throw PAST;
    throw new Error(`unexpected SQL: ${t.slice(0, 90)}`);
  });
  const tx = { $queryRaw: q, purInvoice: { findFirst: jest.fn(async () => { if (findFirst === PAST) throw PAST; return findFirst; }) } };
  const prisma = { ...tx, $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
  const clock = { settings: jest.fn(async () => ({ check: 'OFF', limitMinutes: 10 })), readServerClock: jest.fn() };
  const svc = new PurchaseInvoiceService(prisma as never, { getUserId: () => USER } as never, {} as never, {} as never, {} as never, {} as never, {} as never,
                                         new TxnDateService(clock as unknown as ClockService), {} as never);
  return { svc, q, scopes, tx };
}
const dto = (h: Record<string, unknown> = {}, lines: Record<string, unknown>[] = [{}]) => ({
  header: { companyId: CO, branchId: BR, accYear: '2026-2027', deviceId: 'd', godownId: 'g', supplierId: 's', supplierInvNo: 'ZT-1', supplierInvDate: '2026-12-11',
            docDate: '2026-12-11', invoiceAmountPrinted: 0, ...h },
  lines: lines.map((l, i) => ({ lineNo: i + 1, itemId: 'i', uomId: 'u', billedQty: 1, rate: 1, ...l })),
}) as never;
async function err(p: Promise<unknown>) {
  const e = await p.catch((x: unknown) => x);
  if (e === PAST) return 'PAST';
  const r = (e as HttpException).getResponse() as { errors: { field: string; code: string; rule?: string }[] };
  return { status: (e as HttpException).getStatus(), tags: r.errors.map((x) => `${x.field}:${x.code}${x.rule ? `:${x.rule}` : ''}`) };
}

describe('PE /save — every save (the draft too, PE-A12) judges its dates first: ONE 422, nothing else reached', () => {
  it('PE-A12: a draft dated 02/04/2027 → 422 TXN_DATE_OUTSIDE_YEAR + TXN_DATE_FUTURE on header.docDate', async () => {
    const h = harness();
    expect(await err(h.svc.save(dto({ docDate: '2027-04-02', supplierInvDate: '2027-04-02' })))).toEqual({
      status: 422, tags: ['header.docDate:TXN_DATE_OUTSIDE_YEAR', 'header.docDate:TXN_DATE_FUTURE'] });
  });
  it('yesterday with the tick passes on to prepare', async () => {
    expect(await err(harness().svc.save(dto()))).toBe('PAST');
  });
  it('supplier invoice / goods received / e-way bill / LR / a direct line\'s mfg after the doc date: one 422, in that order; a GRN line\'s allocs are not judged', async () => {
    const h = harness();
    const e = await err(h.svc.save(dto({ supplierInvDate: '2026-12-12', goodsReceivedOn: '2026-12-12', ewbDate: '2026-12-12', transport: { lrDate: '2026-12-12' } },
                                       [{ allocs: [{ qty: 1, mfgDate: '2026-12-12' }] }, { grnItemId: GRI, allocs: [{ qty: 1, mfgDate: '2026-12-12' }] }])));
    expect(e).toEqual({ status: 422, tags: ['header.supplierInvDate:TXN_PARTY_DATE_AFTER_DOC', 'header.goodsReceivedOn:TXN_PARTY_DATE_AFTER_DOC',
                                            'header.ewbDate:TXN_PARTY_DATE_AFTER_DOC', 'header.transport.lrDate:TXN_PARTY_DATE_AFTER_DOC',
                                            'lines.0.allocs.0.mfgDate:TXN_PARTY_DATE_AFTER_DOC'] });
  });
  it('Q8: dated before the latest GRN its lines bill → TXN_DATE_BEFORE_SOURCE (header.docDate)', async () => {
    const h = harness({ grn: [{ ref: 'GRN/1', d: '2026-12-10' }, { ref: 'GRN/2', d: '2026-12-12' }] });
    expect(await err(h.svc.save(dto({}, [{ grnItemId: GRI }])))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BEFORE_SOURCE'] });
  });
  it('a draft re-save: the row is locked, only a DRAFT goes on, judged under the STORED company / branch; transport omitted = the stored LR date', async () => {
    // owner 16-12 (A): a re-save names the bill's own company / branch (another one is 409 PUR_DOC_OTHER_BRANCH, below); the
    // request spells the same ids in upper case, so the stored row's (lower case) are seen to be the ones judged
    const h = harness({ band: '2026-12-12' }, { piId: PI, piStatus: 'DRAFT', piCompanyId: CO, piBranchId: BR, piRefno: 'PUR/1', piSlno: 1n });
    expect(await err(h.svc.save(dto({ piId: PI, companyId: CO.toUpperCase(), branchId: BR.toUpperCase() })))).toEqual({ status: 422, tags: ['header.transport.lrDate:TXN_PARTY_DATE_AFTER_DOC'] });
    expect(h.q.mock.calls.some(([a]) => sqlText(a).includes('FROM purchase.pur_invoice WHERE pi_id') && sqlText(a).includes('FOR UPDATE'))).toBe(true);
    expect(h.scopes[0]).toEqual([CO, BR, 'till.day_cutoff']);
    const posted = harness({}, { piId: PI, piStatus: 'POSTED', piCompanyId: CO, piBranchId: BR, piRefno: 'PUR/1' });
    expect(await err(posted.svc.save(dto({ piId: PI })))).toEqual({ status: 409, tags: ['piId:PUR_NOT_DRAFT'] });
  });
  it('owner 16-12 (A): a draft re-save from another company / branch → 409 PUR_DOC_OTHER_BRANCH, before any date read', async () => {
    const h = harness({ band: '2026-12-12' }, { piId: PI, piStatus: 'DRAFT', piCompanyId: CO2, piBranchId: BR, piRefno: 'PUR/1', piSlno: 1n });
    expect(await err(h.svc.save(dto({ piId: PI })))).toEqual({ status: 409, tags: ['request:PUR_DOC_OTHER_BRANCH'] });
    expect(h.scopes).toEqual([]);
  });
});

describe('PE /validate — the date refusals are listed first in refusals[], never thrown', () => {
  it('a future date: listed (REFUSE, field, params); the rest of the answer is still built (reaches prepare)', async () => {
    const h = harness();
    const spy = jest.spyOn(h.svc as unknown as { saveDateRefusals: () => unknown }, 'saveDateRefusals');
    await expect(h.svc.preview(dto({ docDate: '2026-12-13' }))).rejects.toBe(PAST);
    const out = await (spy.mock.results[0].value as Promise<{ code: string }[]>);
    expect(out.map((x) => x.code)).toEqual(['TXN_DATE_FUTURE']);
  });
});

describe('PE /post of a stored draft — its STORED dates, the row locked', () => {
  const stored = { status: 'DRAFT', company_id: CO, branch_id: BR, doc: '2026-12-11', inv: '2026-12-11', grcv: '2026-12-11', ewb: null };
  it('stored date in locked books → TXN_DATE_BOOKS_LOCKED; postInTx never reached', async () => {
    const h = harness({ stored, lock: '2026-12-11' }, PAST);
    expect(await err(h.svc.post(PI, '2026-2027'))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BOOKS_LOCKED'] });
    expect(h.tx.purInvoice.findFirst).not.toHaveBeenCalled();
  });
  it('stored mfg (line 2, row 1) / LR after the stored date, and its GRN later than it → one 422', async () => {
    const h = harness({ stored, band: '2026-12-12', mfg: [{ line_no: 2, row_no: 1, d: '2026-12-12' }], grn: [{ ref: 'GRN/9', d: '2026-12-12' }] }, PAST);
    expect(await err(h.svc.post(PI, '2026-2027'))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BEFORE_SOURCE', 'header.transport.lrDate:TXN_PARTY_DATE_AFTER_DOC',
                                                                           'lines.1.allocs.0.mfgDate:TXN_PARTY_DATE_AFTER_DOC'] });
  });
  it('clean: on to postInTx; not a live draft: the guard steps aside', async () => {
    expect(await err(harness({ stored }, PAST).svc.post(PI, '2026-2027'))).toBe('PAST');
    expect(await err(harness({ stored: { ...stored, status: 'POSTED', doc: '2026-01-01' } }, PAST).svc.post(PI, '2026-2027'))).toBe('PAST');
  });
});

describe('PE /cancel — CANCEL on the stored date', () => {
  const row = { piId: PI, piStatus: 'POSTED', piCompanyId: CO, piBranchId: BR, piAccYear: '2026-2027', piRefno: 'PUR/1', piDocDate: new Date('2026-12-10T00:00:00Z') };
  it('in locked books → TXN_DATE_BOOKS_LOCKED rule CHANGE; its year closed → VCH_YEAR_CLOSED', async () => {
    expect(await err(harness({ lock: '2026-12-10' }, row).svc.cancel({ piId: PI, accYear: '2026-2027', reason: 'x' } as never)))
      .toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BOOKS_LOCKED:CHANGE'] });
    expect(await err(harness({ status: 'CLOSED' }, row).svc.cancel({ piId: PI, accYear: '2026-2027', reason: 'x' } as never)))
      .toEqual({ status: 422, tags: ['header.docDate:VCH_YEAR_CLOSED'] });
  });
  it('an old bill, no tick, no lock: passes (a cancel needs no Change date right)', async () => {
    expect(await err(harness({ tick: false }, row).svc.cancel({ piId: PI, accYear: '2026-2027', reason: 'x' } as never))).toBe('PAST');
  });
});
