import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ClockService } from 'src/modules/clock/clock.service';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { PurchaseShortageService } from './purchase-shortage';

// Txn date rule P2-2 — Shortage Receipt (menu 195): receipt save / post / cancel, close, close-undo and the shortage claim
// settle / undo reached through Supplier Dues (plan §5.8 + Addendum 12-12: Q1, Q2, Q8, Q9, Q12). The REAL TxnDateService on
// a fake database (business day 12/12/2026, year 2026-2027 OPEN). A route that passes the guard stops at a sentinel (PAST).

jest.mock('../common/purchase-unknown-supplier', () => ({ assertNotUnknownSupplier: jest.fn(async () => undefined) }));
jest.mock('../common/purchase-doc.helpers', () => ({
  ...jest.requireActual('../common/purchase-doc.helpers'),
  assertBillsUnsettled: jest.fn(async () => undefined),
}));

const CO = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BR = '019c8ea6-19e9-78a8-b15f-749e1cde7293';
const USER = '019c8ea6-19e9-78a8-b15f-749e1cde7294';
const ID = '019c8ea6-19e9-78a8-b15f-749e1cde7295';
const PAST = new Error('PAST_THE_DATE_GUARD');
const D = (n: number) => new Prisma.Decimal(n);
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

interface World { lock: string | null; status: string; src: { t: string; ref: string; d: string }[]; years: { name: string; begin: string; end: string }[]; voucherDate: string }

function harness(over: Partial<World> = {}, tx: Record<string, unknown> = {}) {
  const w: World = { lock: null, status: 'OPEN', src: [{ t: 'PURCHASE_RETURN', ref: 'PRN/1', d: '2026-12-10' }], voucherDate: '2026-12-10',
                     years: [{ name: '2026-2027', begin: '2026-04-01', end: '2027-03-31' }], ...over };
  const q = jest.fn(async (a: unknown, ...values: unknown[]) => {
    const t = sqlText(a);
    if (t.includes('fn_app_settings_effective')) return values.includes('till.day_cutoff') ? [{ v: '04:00' }] : [];
    if (t.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: '2026-12-12' }];
    if (t.includes('SELECT now() AS now')) return [{ now: new Date('2026-12-12T13:00:00Z') }];
    if (t.includes('FROM public.fiscal_years')) {
      const name = t.includes('fy_year_name = ') ? values.find((v) => typeof v === 'string' && /^\d{4}-\d{4}$/.test(v)) : null;
      const day = t.includes('BETWEEN') ? (values.find((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) as string) : null;
      const y = w.years.find((x) => (name ? x.name === name : day ? day >= x.begin && day <= x.end : false));
      return y ? [{ fy_id: y.name, fy_year_name: y.name, fy_begin_date: y.begin, fy_end_date: y.end, fy_books_begin_date: null, fy_status: w.status, fy_is_current: true }] : [];
    }
    if (t.includes('FROM public.companys')) return [{ lock: w.lock, aato: 'LE_5CR' }];
    if (t.includes('FROM public.user_master')) return [{ tick: true, days: null }];
    if (t.includes('psh_src_doc_type AS t')) return w.src;
    if (t.includes('FROM accounts.acc_voucher_header') && t.includes('avh_voucher_date')) return [{ d: w.voucherDate }];
    if (t.includes('pg_advisory_xact_lock') || t.includes('FOR UPDATE')) return [{ locked: 1 }];
    if (t.includes('psc_reversal_of_id') || t.includes('pcs_reversal_of_id')) return [{ n: 0n }];
    throw PAST;
  });
  const fake = { $queryRaw: q, ...tx };
  const prisma = { ...fake, $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(fake)) };
  const clock = { settings: jest.fn(async () => ({ check: 'OFF', limitMinutes: 10 })), readServerClock: jest.fn() };
  const svc = new PurchaseShortageService(prisma as never, { getUserId: () => USER } as never, {} as never, {} as never,
                                          new TxnDateService(clock as unknown as ClockService));
  return { svc, q, fake };
}
async function err(p: Promise<unknown>) {
  const e = await p.catch((x: unknown) => x);
  if (e === PAST) return 'PAST';
  if (!(e instanceof HttpException)) throw e;
  const r = e.getResponse() as { errors: { field: string; code: string; rule?: string }[] };
  return { status: e.getStatus(), tags: r.errors.map((x) => `${x.field}:${x.code}${x.rule ? `:${x.rule}` : ''}`) };
}
const dto = (h: Record<string, unknown> = {}, line: Record<string, unknown> = {}) => ({
  header: { companyId: CO, branchId: BR, accYear: '2026-2027', deviceId: ID, supplierId: ID, godownId: ID, docDate: '2026-12-11', ...h },
  lines: [{ lineNo: 1, shortageId: ID, shortageAccYear: '2026-2027', qty: 1, ...line }],
}) as never;

describe('receipt /save — one 422 before anything; Q8 the source; Q9 mfg', () => {
  it('clean: on to the shortage facts', async () => {
    expect(await err(harness().svc.save(dto()))).toBe('PAST');
  });
  it('dated before the return whose shortage it receives → TXN_DATE_BEFORE_SOURCE, params name it', async () => {
    const e = await harness().svc.save(dto({ docDate: '2026-12-09' })).then(() => null, (x: HttpException) => x.getResponse()) as { errors: { code: string; params: unknown }[] };
    expect(e.errors.map((x) => x.code)).toEqual(['TXN_DATE_BEFORE_SOURCE']);
    expect(e.errors[0].params).toEqual({ date: '09/12/2026', sourceLabel: 'purchase return', sourceRef: 'PRN/1', sourceDate: '10/12/2026' });
  });
  it('tomorrow → TXN_DATE_FUTURE; an allocation mfg date after the receipt → lines.0.allocs.0.mfgDate AFTER_DOC', async () => {
    expect(await err(harness().svc.save(dto({ docDate: '2026-12-13' })))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_FUTURE'] });
    expect(await err(harness().svc.save(dto({}, { allocs: [{ qty: 1, mfgDate: '2026-12-12' }] }))))
      .toEqual({ status: 422, tags: ['lines.0.allocs.0.mfgDate:TXN_PARTY_DATE_AFTER_DOC'] });
  });
});

describe('receipt /cancel — only a POSTED receipt is judged (CANCEL on its date)', () => {
  const row = (status: string) => ({ psrId: ID, psrStatus: status, psrCompanyId: CO, psrBranchId: BR, psrAccYear: '2026-2027', psrRefno: 'SHR/1', psrDocDate: new Date('2026-12-10T00:00:00Z') });
  it('POSTED in locked books → TXN_DATE_BOOKS_LOCKED rule CHANGE; a DRAFT goes on (no date check)', async () => {
    expect(await err(harness({ lock: '2026-12-10' }, { purShortageReceipt: { findFirst: jest.fn(async () => row('POSTED')) } })
      .svc.cancel({ psrId: ID, accYear: '2026-2027', reason: 'x' }))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BOOKS_LOCKED:CHANGE'] });
    const update = jest.fn(async () => { throw PAST; });
    expect(await err(harness({ lock: '2026-12-10' }, { purShortageReceipt: { findFirst: jest.fn(async () => row('DRAFT')), update } })
      .svc.cancel({ psrId: ID, accYear: '2026-2027', reason: 'x' }))).toBe('PAST');
    expect(update).toHaveBeenCalled();
  });
});

describe('close-undo / claim settle-undo — Q1: a CANCEL on the ORIGINAL date', () => {
  const close = { pscId: ID, pscAccYear: '2026-2027', pscShortageId: ID, pscReversalOfId: null, pscVoucherId: ID, pscCompanyId: CO, pscBranchId: BR, pscKind: 'WRITE_OFF',
                  pscQtyBase: D(1), pscAmount: D(10) };
  it('the close voucher\'s day in locked books → docDate TXN_DATE_BOOKS_LOCKED rule CHANGE; a close with no voucher takes no check', async () => {
    expect(await err(harness({ lock: '2026-12-10' }, { purShortageClose: { findFirst: jest.fn(async () => close) } })
      .svc.closeUndo({ closeId: ID, accYear: '2026-2027', reason: 'x' }))).toEqual({ status: 422, tags: ['docDate:TXN_DATE_BOOKS_LOCKED:CHANGE'] });
    const create = jest.fn(async () => { throw PAST; });
    expect(await err(harness({ lock: '2026-12-10' }, { purShortageClose: { findFirst: jest.fn(async () => ({ ...close, pscVoucherId: null })), create } })
      .svc.closeUndo({ closeId: ID, accYear: '2026-2027', reason: 'x' }))).toBe('PAST');
  });
  it('settle-undo: the settlement\'s year closed → VCH_YEAR_CLOSED; else the undo row dated the business day', async () => {
    const s = { pcsId: ID, pcsAccYear: '2026-2027', pcsShortageCloseId: ID, pcsShortageCloseAccYear: '2026-2027', pcsReversalOfId: null, pcsCompanyId: CO, pcsBranchId: BR,
                pcsDeviceId: ID, pcsAction: 'REJECTED', pcsReceivedAs: null, pcsAmount: D(10), pcsGstReavailed: D(0), pcsCnNo: null, pcsCnDate: null, pcsVoucherId: null,
                pcsDocDate: new Date('2026-12-10T00:00:00Z') };
    const h1 = harness({ status: 'CLOSED' }, { purClaimSettlement: { findFirst: jest.fn(async () => s) } });
    expect(await err(h1.svc.settleClaimUndoIn(h1.fake as never, ID, '2026-2027', 'x', USER))).toEqual({ status: 422, tags: ['docDate:VCH_YEAR_CLOSED'] });
    const create = jest.fn(async () => { throw PAST; });
    const h2 = harness({}, { purClaimSettlement: { findFirst: jest.fn(async () => s), create } });
    expect(await err(h2.svc.settleClaimUndoIn(h2.fake as never, ID, '2026-2027', 'x', USER))).toBe('PAST');
    expect(create.mock.calls[0]).toEqual([expect.objectContaining({ data: expect.objectContaining({ pcsDocDate: new Date('2026-12-12T00:00:00Z') }) })]);
  });
});

describe('shortage claim settle — an event on its own date (Q2)', () => {
  const close = { pscId: ID, pscAccYear: '2025-2026', pscKind: 'CLAIM', pscReversalOfId: null, pscPartyId: ID, pscVoucherId: null, pscCompanyId: CO, pscBranchId: BR, pscAmount: D(50) };
  const years = [{ name: '2025-2026', begin: '2025-04-01', end: '2026-03-31' }, { name: '2026-2027', begin: '2026-04-01', end: '2027-03-31' }];
  it('no docDate / settleAccYear: dated the business day in the year holding it (not the claim\'s year); tomorrow → TXN_DATE_FUTURE', async () => {
    const h = harness({ years }, { purShortageClose: { findFirst: jest.fn(async () => close) } });
    h.q.mockImplementation(((orig) => async (a: unknown, ...v: unknown[]) => (sqlText(a).includes('pcs_shortage_close_id') ? [] : orig(a, ...v)))(h.q.getMockImplementation()!));
    const out = await h.svc.settleClaimIn(h.fake as never, { shortageCloseId: ID, accYear: '2025-2026', deviceId: ID, action: 'REJECTED' }, USER, { dryRun: true });
    expect(out.accYear).toBe('2026-2027');
    expect(await err(h.svc.settleClaimIn(h.fake as never, { shortageCloseId: ID, accYear: '2025-2026', deviceId: ID, action: 'REJECTED', docDate: '2026-12-13' }, USER, { dryRun: true })))
      .toEqual({ status: 422, tags: ['docDate:TXN_DATE_FUTURE'] });
  });
});
