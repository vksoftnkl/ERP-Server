import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ClockService } from 'src/modules/clock/clock.service';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { PurchaseReturnService } from './purchase-return';

// Txn date rule P2-2 — Purchase Return (menu 25) + claim settle / undo (also reached through Supplier Dues, menu 297), plan
// §5.8 row 7 + Addendum 12-12 (Q1, Q2, Q8). The REAL TxnDateService on a fake database (business day 12/12/2026, year
// 2026-2027 OPEN). A route that passes the guard stops at a sentinel just after it (PAST).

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

interface World { lock: string | null; status: string; src: { ref: string; d: string }[]; years: { name: string; begin: string; end: string }[] }

function harness(over: Partial<World> = {}, tx: Record<string, unknown> = {}) {
  const w: World = { lock: null, status: 'OPEN', src: [{ ref: 'PUR/1', d: '2026-12-10' }], years: [{ name: '2026-2027', begin: '2026-04-01', end: '2027-03-31' }], ...over };
  const q = jest.fn(async (a: unknown, ...values: unknown[]) => {
    const t = sqlText(a);
    if (t.includes('fn_app_settings_effective')) return values.includes('till.day_cutoff') ? [{ v: '04:00' }] : [];
    if (t.includes("to_char(now() AT TIME ZONE 'Asia/Kolkata'")) return [{ d: '2026-12-12' }];
    if (t.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: '2026-12-12' }];
    if (t.includes('FROM public.fiscal_years')) {
      const name = t.includes('fy_year_name = ') ? values.find((v) => typeof v === 'string' && /^\d{4}-\d{4}$/.test(v)) : null;
      const day = t.includes('BETWEEN') ? (values.find((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) as string) : null;
      const y = w.years.find((x) => (name ? x.name === name : day ? day >= x.begin && day <= x.end : false));
      return y ? [{ fy_id: y.name, fy_year_name: y.name, fy_begin_date: y.begin, fy_end_date: y.end, fy_books_begin_date: null, fy_status: w.status, fy_is_current: true }] : [];
    }
    if (t.includes('FROM public.companys')) return [{ lock: w.lock, aato: 'LE_5CR' }];
    if (t.includes('FROM public.user_master')) return [{ tick: true, days: null }];
    if (t.includes('FROM purchase.pur_invoice') || t.includes('FROM purchase.pur_grn')) return w.src;
    if (t.includes('pg_advisory_xact_lock') || t.includes('FOR UPDATE')) return [{ locked: 1 }];
    if (t.includes('pcs_reversal_of_id')) return [{ n: 0n }];
    if (t.includes('FROM purchase.pur_claim_settlement')) return [];
    if (t.includes('FROM accounts.acc_bill_balance')) throw PAST;
    throw new Error(`unexpected SQL: ${t.slice(0, 90)}`);
  });
  const fake = { $queryRaw: q, purInvoice: { findFirst: jest.fn(async () => { throw PAST; }) }, ...tx };
  const prisma = { ...fake, $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(fake)) };
  const clock = { settings: jest.fn(async () => ({ check: 'OFF', limitMinutes: 10 })), readServerClock: jest.fn() };
  const svc = new PurchaseReturnService(prisma as never, { getUserId: () => USER } as never, {} as never, {} as never, {} as never, {} as never,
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
const dto = (h: Record<string, unknown> = {}) => ({
  header: { companyId: CO, branchId: BR, accYear: '2026-2027', deviceId: 'd', kind: 'AGAINST_INVOICE', srcDocId: ID, srcAccYear: '2026-2027', docDate: '2026-12-11', ...h },
  lines: [{ lineNo: 1, srcItemId: ID, outcome: 'RETURN', qty: 1 }],
}) as never;

describe('PR /save — one 422 before anything; Q8 the source; the CN date may follow the return', () => {
  it('clean: on to prepare', async () => {
    expect(await err(harness().svc.save(dto()))).toBe('PAST');
  });
  it('dated before the bill it returns from → TXN_DATE_BEFORE_SOURCE (header.docDate), params name the bill', async () => {
    const h = harness();
    const e = (await h.svc.save(dto({ docDate: '2026-12-09' })).then(() => null, (x: HttpException) => x.getResponse())) as { errors: { code: string; params: unknown }[] };
    expect(e.errors.map((x) => x.code)).toEqual(['TXN_DATE_BEFORE_SOURCE']);
    expect(e.errors[0].params).toEqual({ date: '09/12/2026', sourceLabel: 'purchase bill', sourceRef: 'PUR/1', sourceDate: '10/12/2026' });
  });
  it('CN date after the return but not after today passes; after today → TXN_PARTY_DATE_FUTURE; e-way bill / LR after the return → AFTER_DOC', async () => {
    expect(await err(harness().svc.save(dto({ supplierCnDate: '2026-12-12' })))).toBe('PAST');
    expect(await err(harness().svc.save(dto({ supplierCnDate: '2026-12-13', ewbDate: '2026-12-12', transport: { lrDate: '2026-12-12' } })))).toEqual({
      status: 422, tags: ['header.supplierCnDate:TXN_PARTY_DATE_FUTURE', 'header.ewbDate:TXN_PARTY_DATE_AFTER_DOC', 'header.transport.lrDate:TXN_PARTY_DATE_AFTER_DOC'] });
  });
});

describe('PR /cancel — only a POSTED return is judged (CANCEL on its date)', () => {
  const row = (status: string) => ({ prId: ID, prStatus: status, prCompanyId: CO, prBranchId: BR, prAccYear: '2026-2027', prRefno: 'PRN/1', prDocDate: new Date('2026-12-10T00:00:00Z') });
  it('POSTED in locked books → TXN_DATE_BOOKS_LOCKED rule CHANGE', async () => {
    const h = harness({ lock: '2026-12-10' }, { purReturn: { findFirst: jest.fn(async () => row('POSTED')) } });
    expect(await err(h.svc.cancel({ prId: ID, accYear: '2026-2027', reason: 'x' } as never))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BOOKS_LOCKED:CHANGE'] });
  });
  it('a DRAFT in locked books takes no date check (on to the R18 check)', async () => {
    const h = harness({ lock: '2026-12-10' }, { purReturn: { findFirst: jest.fn(async () => row('DRAFT')) } });
    h.q.mockImplementationOnce(async () => [{ locked: 1 }]).mockImplementationOnce(async () => { throw PAST; });
    expect(await err(h.svc.cancel({ prId: ID, accYear: '2026-2027', reason: 'x' } as never))).toBe('PAST');
  });
});

describe('claim settle — an event on its own date (Q2: the year holding it)', () => {
  const claim = { purReturnItem: { findFirst: jest.fn(async () => ({ priId: ID, priPrId: ID, priOutcome: 'CLAIM_SENT', priLineNo: 1, priTotalAmt: D(118), priTaxableAmt: D(100),
                                                                    priCgstAmt: D(9), priSgstAmt: D(9), priIgstAmt: D(0), priCessAmt: D(0), priClaimPartyId: ID, priTaxId: null })) },
                  purReturn: { findFirst: jest.fn(async () => ({ prId: ID, prStatus: 'POSTED', prRefno: 'PRN/1', prCompanyId: CO, prBranchId: BR })) } };
  const base = { returnItemId: ID, accYear: '2025-2026', deviceId: 'd', action: 'REJECTED' };
  it('no docDate, no settleAccYear: the business day, in the year that holds it (not the row\'s year)', async () => {
    const h = harness({ years: [{ name: '2025-2026', begin: '2025-04-01', end: '2026-03-31' }, { name: '2026-2027', begin: '2026-04-01', end: '2027-03-31' }] }, claim);
    const out = await h.svc.settleIn(h.fake as never, base as never, USER, { dryRun: true });
    expect(out.accYear).toBe('2026-2027');
  });
  it('docDate tomorrow → TXN_DATE_FUTURE (field docDate), dryRun too; cnDate tomorrow → TXN_PARTY_DATE_FUTURE (field cnDate)', async () => {
    const h = harness({}, claim);
    expect(await err(h.svc.settleIn(h.fake as never, { ...base, accYear: '2026-2027', docDate: '2026-12-13' } as never, USER, { dryRun: true })))
      .toEqual({ status: 422, tags: ['docDate:TXN_DATE_FUTURE'] });
    expect(await err(h.svc.settleIn(h.fake as never, { ...base, accYear: '2026-2027', action: 'CREDIT', cnDate: '2026-12-13' } as never, USER, { dryRun: true })))
      .toEqual({ status: 422, tags: ['cnDate:TXN_PARTY_DATE_FUTURE'] });
  });
});

describe('claim settle-undo — Q1: a CANCEL on the ORIGINAL settlement date; the undo row dated the business day', () => {
  const settled = { pcsId: ID, pcsAccYear: '2026-2027', pcsReversalOfId: null, pcsReturnItemId: ID, pcsReturnItemAccYear: '2026-2027', pcsCompanyId: CO, pcsBranchId: BR,
                    pcsDeviceId: 'd', pcsAction: 'REJECTED', pcsReceivedAs: null, pcsAmount: D(40), pcsGstReavailed: D(0), pcsCnNo: null, pcsCnDate: null, pcsVoucherId: null,
                    pcsDocDate: new Date('2026-12-10T00:00:00Z') };
  it('the settlement\'s day in locked books → TXN_DATE_BOOKS_LOCKED rule CHANGE (field docDate); nothing written', async () => {
    const create = jest.fn();
    const h = harness({ lock: '2026-12-10' }, { purClaimSettlement: { findFirst: jest.fn(async () => settled), create } });
    expect(await err(h.svc.settleUndo({ settlementId: ID, accYear: '2026-2027', reason: 'x' }))).toEqual({ status: 422, tags: ['docDate:TXN_DATE_BOOKS_LOCKED:CHANGE'] });
    expect(create).not.toHaveBeenCalled();
  });
  it('its year closed → VCH_YEAR_CLOSED; outside the lock: the reversal row is dated the business day (12/12), in the settlement\'s year', async () => {
    expect(await err(harness({ status: 'CLOSED' }, { purClaimSettlement: { findFirst: jest.fn(async () => settled), create: jest.fn() } })
      .svc.settleUndo({ settlementId: ID, accYear: '2026-2027', reason: 'x' }))).toEqual({ status: 422, tags: ['docDate:VCH_YEAR_CLOSED'] });
    const create = jest.fn(async () => { throw PAST; });
    const h = harness({}, { purClaimSettlement: { findFirst: jest.fn(async () => settled), create } });
    expect(await err(h.svc.settleUndo({ settlementId: ID, accYear: '2026-2027', reason: 'x' }))).toBe('PAST');
    expect(create.mock.calls[0]).toEqual([expect.objectContaining({ data: expect.objectContaining({ pcsDocDate: new Date('2026-12-12T00:00:00Z'), pcsAccYear: '2026-2027' }) })]);
  });
});
