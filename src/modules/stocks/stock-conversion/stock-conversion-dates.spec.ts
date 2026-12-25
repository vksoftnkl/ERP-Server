import { HttpException } from '@nestjs/common';
import { loadDayClosed } from 'src/modules/sales/posting/sales.guards';
import type { ClockService } from 'src/modules/clock/clock.service';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { StockConversionService } from './stock-conversion.service';
import type { ScvHeaderRow } from './stock-conversion.store';

jest.mock('../stock-voucher/stock-voucher-numbering.helper', () => ({
  ...jest.requireActual('../stock-voucher/stock-voucher-numbering.helper'),
  resolveDeviceCode: jest.fn(async () => 'D9'),
}));
// /validate's answer is the worked document; here only its problems matter
jest.mock('./stock-conversion.present', () => ({
  ...jest.requireActual('./stock-conversion.present'),
  presentWork: jest.fn((work: { problems: unknown[] }) => ({ problems: work.problems })),
}));

jest.mock('src/modules/sales/posting/sales.guards', () => ({ loadDayClosed: jest.fn() }));

/**
 * Txn date rule on Stock Conversion, menu 43 (owner decision 15-12; plan txn-date-rule rev 2.1 §5.8 row 12, kind
 * OTHER; the P2-2 pattern). The REAL TxnDateService on a fake database: business day 15/12/2026, year 2026-2027 OPEN.
 *   /save (new and a draft re-save) and /post (the stored draft date) judge NEW before any write — one 422, field
 *   header.docDate; /validate lists the refusals in problems[] (stage SAVE, status 422); /cancel of a POSTED entry is
 *   judged CANCEL on its stored day (locked books → rule CHANGE; a closed year → VCH_YEAR_CLOSED); a DRAFT cancel is not.
 * The case of SC-K02: a Make dated 30/03/2027 (inside the year, after today) is refused TXN_DATE_FUTURE.
 */

const CO = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BR = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const USER = '019c8ea6-19e9-78a8-b15f-749e1cde7294';
const SCV = '019c8ea6-19e9-78a8-b15f-749e1cde7295';
const DEV = '01a12f63-5117-7a52-9e10-b5979d464059';
const TODAY = '2026-12-15';
/** Thrown by the first read after the date guard: the guard let the request through. */
const PAST = new Error('PAST_THE_DATE_GUARD');
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

interface World {
  /** usr_edit_date + usr_back_date_days. */
  user?: { tick: boolean; days: number | null };
  lock?: string | null;
  yearStatus?: 'OPEN' | 'CLOSED' | 'LOCKED' | null;
  /** The stored entry /save (re-save), /post and /cancel read. */
  stored?: Partial<ScvHeaderRow> | null;
  /** The till day is CLOSED at the branch. */
  tillClosed?: boolean;
}

function harness(w: World = {}) {
  (loadDayClosed as jest.Mock).mockReset().mockResolvedValue(w.tillClosed === true);
  const user = w.user ?? { tick: false, days: null };
  const q = jest.fn(async (a: unknown, ...values: unknown[]) => {
    const t = sqlText(a);
    if (t.includes('fn_app_settings_effective')) return values.includes('till.day_cutoff') ? [{ v: '04:00' }] : [];
    if (t.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: TODAY }];
    if (t.includes('FROM public.fiscal_years')) {
      return w.yearStatus === null
        ? []
        : [{ fy_id: 'y', fy_year_name: '2026-2027', fy_begin_date: '2026-04-01', fy_end_date: '2027-03-31', fy_books_begin_date: null, fy_status: w.yearStatus ?? 'OPEN', fy_is_current: true }];
    }
    if (t.includes('FROM public.companys')) return [{ lock: w.lock ?? null, aato: 'LE_5CR' }];
    if (t.includes('FROM public.user_master')) return [user];
    throw PAST; // the number (advisory lock), or any other read after the guard
  });
  const tx = { $queryRaw: q, stockConversion: { create: jest.fn(), update: jest.fn() } };
  const prisma = { ...tx, $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) };
  const header = (over: Partial<ScvHeaderRow>): ScvHeaderRow =>
    ({ scvId: SCV, accYear: '2026-2027', companyId: CO, branchId: BR, deviceId: DEV, mode: 'MAKE', slno: BigInt(3), refno: 'SCV/2026-2027/D9/00003', docDate: TODAY, status: 'DRAFT', deviceCode: 'D9', ...over }) as ScvHeaderRow;
  const store = { header: jest.fn(async () => (w.stored ? header(w.stored) : null)), children: jest.fn(), toNormal: jest.fn(), storedHeader: jest.fn(() => null) };
  const worker = { buildMake: jest.fn(async () => ({ problems: [{ code: 'SCV_INPUT_SHORT', field: 'inputs.1', line: 1, message: 'm', status: 422, stage: 'POST' }] })) };
  const clock = { settings: jest.fn(async () => ({ check: 'OFF', limitMinutes: 10 })), readServerClock: jest.fn() };
  const guard = new TxnDateService(clock as unknown as ClockService);
  const check = jest.spyOn(guard, 'checkDocDate');
  const svc = new StockConversionService(
    prisma as never,
    { getUserId: () => USER } as never,
    worker as never,
    {} as never,
    store as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    guard,
  );
  // the document read right after the guard (post / cancel): reaching it = the guard passed
  jest.spyOn(svc, 'document').mockRejectedValue(PAST);
  return { svc, tx, check, worker };
}

async function err(p: Promise<unknown>) {
  const e = await p.catch((x: unknown) => x);
  if (e === PAST) return 'PAST';
  if (!(e instanceof HttpException)) throw e;
  const r = e.getResponse() as { errors: { field: string; code: string; rule?: string; params?: Record<string, string> }[] };
  return { status: e.getStatus(), tags: r.errors.map((x) => `${x.field}:${x.code}${x.rule ? `:${x.rule}` : ''}`) };
}

const body = (docDate: string, over: Record<string, unknown> = {}) =>
  ({ header: { accYear: '2026-2027', companyId: CO, branchId: BR, deviceId: DEV, mode: 'MAKE', docDate, toGodownId: 'g', ...over }, items: [{ lineNo: 1, itemId: 'p', qty: 2 }] }) as never;
const post = { scvId: SCV, accYear: '2026-2027', companyId: CO, branchId: BR };
const cancel = { ...post, reason: 'wrong packs' };

describe('Stock Conversion /save — the date judged NEW before the number is taken', () => {
  it('SC-K02: a Make dated 30/03/2027 (in the year, after today) → 422 header.docDate TXN_DATE_FUTURE, nothing written', async () => {
    const { svc, tx } = harness();
    expect(await err(svc.save(body('2027-03-30')))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_FUTURE'] });
    expect(tx.stockConversion.create).not.toHaveBeenCalled();
  });

  it('a user without the Change date tick: yesterday → TXN_DATE_NO_RIGHT; today passes', async () => {
    expect(await err(harness().svc.save(body('2026-12-14')))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_NO_RIGHT'] });
    expect(await err(harness().svc.save(body(TODAY)))).toBe('PAST');
  });

  it('the tick with 3 days back: 12/12 passes, 11/12 → TXN_DATE_BEYOND_USER_DAYS', async () => {
    const tick3 = { user: { tick: true, days: 3 } };
    expect(await err(harness(tick3).svc.save(body('2026-12-12')))).toBe('PAST');
    expect(await err(harness(tick3).svc.save(body('2026-12-11')))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BEYOND_USER_DAYS'] });
  });

  it('a date of another year → TXN_DATE_OUTSIDE_YEAR (the fiscal_years row) with TXN_DATE_FUTURE, not SCV_DATE_OUTSIDE_YEAR', async () => {
    expect(await err(harness({ user: { tick: true, days: null } }).svc.save(body('2027-04-02')))).toEqual({
      status: 422,
      tags: ['header.docDate:TXN_DATE_OUTSIDE_YEAR', 'header.docDate:TXN_DATE_FUTURE'],
    });
  });

  it('locked books / a year not set up', async () => {
    expect(await err(harness({ user: { tick: true, days: null }, lock: '2026-12-10' }).svc.save(body('2026-12-10')))).toEqual({
      status: 422,
      tags: ['header.docDate:TXN_DATE_BOOKS_LOCKED'],
    });
    expect(await err(harness({ yearStatus: null }).svc.save(body(TODAY)))).toEqual({ status: 422, tags: ['header.docDate:TXN_YEAR_NOT_SET_UP'] });
  });

  it('a draft re-save is NEW too (no amend: a posted entry is never edited), on the stored scope, with save + post the same', async () => {
    const { svc, check } = harness({ stored: { docDate: '2026-12-10' } });
    expect(await err(svc.save(body('2026-12-14', { scvId: SCV, post: true })))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_NO_RIGHT'] });
    expect(check).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ docDate: '2026-12-14', mode: 'NEW', kind: 'OTHER', field: 'header.docDate', companyId: CO, branchId: BR, accYear: '2026-2027', userId: USER }));
  });

  it('the header\'s own refusal (not a draft) still comes first', async () => {
    expect(await err(harness({ stored: { status: 'POSTED', docDate: '2027-03-30' } }).svc.save(body('2027-03-30', { scvId: SCV })))).toEqual({
      status: 409,
      tags: ['scvId:SCV_NOT_DRAFT'],
    });
  });
});

describe("the shop app's save (ScvSaveOptions.phone) — judged MOBILE, without the till rule", () => {
  const phone = { phone: true };
  it('7 days back passes without the Change date tick, on a closed till day too; 8 days back → TXN_MOBILE_DATE_TOO_OLD', async () => {
    expect(await err(harness({ tillClosed: true }).svc.save(body('2026-12-08'), phone))).toBe('PAST');
    expect(await err(harness({ user: { tick: true, days: null } }).svc.save(body('2026-12-07'), phone))).toEqual({ status: 422, tags: ['header.docDate:TXN_MOBILE_DATE_TOO_OLD'] });
  });
  it('a future day, locked books and a closed year stay refused', async () => {
    expect(await err(harness().svc.save(body('2026-12-16'), phone))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_FUTURE'] });
    expect(await err(harness({ lock: '2026-12-14' }).svc.save(body('2026-12-14'), phone))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BOOKS_LOCKED'] });
    expect(await err(harness({ yearStatus: 'CLOSED' }).svc.save(body(TODAY), phone))).toEqual({ status: 422, tags: ['header.docDate:VCH_YEAR_CLOSED'] });
  });
  it('the post inside the same save is judged the same way', async () => {
    const { svc, check } = harness({ stored: { docDate: '2026-12-14' } });
    jest.spyOn(svc as never, 'saveIn' as never).mockResolvedValue({ scvId: SCV, accYear: '2026-2027' } as never);
    expect(await err(svc.save(body('2026-12-14', { post: true }), phone))).toBe('PAST');
    expect(check).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ kind: 'MOBILE', noTill: true, docDate: '2026-12-14' }));
  });
  it('a request body cannot ask for it: the same words in the body leave the desktop rule', async () => {
    const sent = { ...(body('2026-12-14', { phone: true, kind: 'MOBILE' }) as object), phone: true } as never;
    expect(await err(harness().svc.save(sent))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_NO_RIGHT'] });
  });
});

describe('Stock Conversion /post — the stored draft date judged NEW', () => {
  it('a draft dated after today (saved before the rule) → 422 TXN_DATE_FUTURE before anything is posted', async () => {
    expect(await err(harness({ stored: { docDate: '2027-03-30' } }).svc.post(post))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_FUTURE'] });
  });
  it('a draft dated yesterday, posted by a user without the tick → TXN_DATE_NO_RIGHT; dated today it goes on', async () => {
    expect(await err(harness({ stored: { docDate: '2026-12-14' } }).svc.post(post))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_NO_RIGHT'] });
    expect(await err(harness({ stored: { docDate: TODAY } }).svc.post(post))).toBe('PAST');
  });
});

describe('Stock Conversion /validate — the date refusals listed', () => {
  it('first in problems[] (after the header\'s own), stage SAVE, status 422, field header.docDate, with params; the worker\'s next', async () => {
    const { svc } = harness();
    const out = (await svc.validate(body('2027-03-30'))) as unknown as { problems: Array<Record<string, unknown>> };
    expect(out.problems.map((p) => p.code)).toEqual(['TXN_DATE_FUTURE', 'SCV_INPUT_SHORT']);
    expect(out.problems[0]).toEqual({
      code: 'TXN_DATE_FUTURE',
      field: 'header.docDate',
      line: null,
      message: expect.any(String),
      params: { date: '30/03/2027', today: '15/12/2026' },
      status: 422,
      stage: 'SAVE',
    });
  });
  it('today: no date problem', async () => {
    const out = (await harness().svc.validate(body(TODAY))) as unknown as { problems: Array<{ code: string }> };
    expect(out.problems.map((p) => p.code)).toEqual(['SCV_INPUT_SHORT']);
  });
});

describe('Stock Conversion /cancel — a POSTED entry judged CANCEL on its stored day', () => {
  it('in locked books → 422 TXN_DATE_BOOKS_LOCKED rule CHANGE (a cancel needs no tick)', async () => {
    const { svc, check } = harness({ stored: { status: 'POSTED', docDate: '2026-12-01' }, lock: '2026-12-05' });
    expect(await err(svc.cancel(cancel))).toEqual({ status: 422, tags: ['header.docDate:TXN_DATE_BOOKS_LOCKED:CHANGE'] });
    expect(check).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ docDate: '2026-12-01', storedDate: '2026-12-01', mode: 'CANCEL' }));
  });
  it('in a CLOSED year → 422 VCH_YEAR_CLOSED', async () => {
    expect(await err(harness({ stored: { status: 'POSTED', docDate: '2026-12-01' }, yearStatus: 'CLOSED' }).svc.cancel(cancel))).toEqual({
      status: 422,
      tags: ['header.docDate:VCH_YEAR_CLOSED'],
    });
  });
  it('a back-dated POSTED entry outside the lock, by a user without the tick, goes on (the tick is not asked on a cancel)', async () => {
    expect(await err(harness({ stored: { status: 'POSTED', docDate: '2026-12-01' } }).svc.cancel(cancel))).toBe('PAST');
  });
  it('a DRAFT takes no date check (it moved no stock), even in locked books or a closed year', async () => {
    const { svc, check } = harness({ stored: { status: 'DRAFT', docDate: '2026-12-01' }, lock: '2026-12-05', yearStatus: 'CLOSED' });
    expect(await err(svc.cancel(cancel))).toBe('PAST');
    expect(check).not.toHaveBeenCalled();
  });
});
