import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ClockService } from 'src/modules/clock/clock.service';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { PurchaseGrnService, type SaveGrnDto } from './purchase-grn';
import { businessDayOf, grnDateRefusals, mfgDatesOf, receivedAtOnDocDate } from './purchase-grn-dates';

// Txn date rule P2-1 — Purchase Note / GRN (menu 196), plan rev 2.1 §5.8 row 1 / §6.4: every dated GRN route judges its dates
// with the REAL TxnDateService on a fake database (today 04/12/2026, year 2026-2027 OPEN). A route that passes the guard stops
// at a sentinel just after it (PAST), so "nothing was written" is proven by where it stopped.

const CO = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BR = '019c8ea6-19e9-78a8-b15f-749e1cde7293';
const USER = '019c8ea6-19e9-78a8-b15f-749e1cde7294';
const GRN = '019c8ea6-19e9-78a8-b15f-749e1cde7295';
const YEAR = '2026-2027';
const PAST = new Error('PAST_THE_DATE_GUARD');
const WRITE = new Error('WRITE_REACHED');
const D = (n: number) => new Prisma.Decimal(n);
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

interface World {
  today: string;
  /** The IST calendar day now (decision 04-12 b); the business day when not given. */
  calendar: string | null;
  /** The DB's now() (receivedAt's clamp). Default 04/12 03:30 PM IST. */
  now: Date;
  year: { status: string; begin: string; end: string; books: string | null } | null;
  lock: string | null;
  tick: boolean;
  days: number | null;
  /** What storedGrnDates reads (null = no live row). */
  stored: { status: string; doc_date: string; challan_date: string | null; ewb_date: string | null; refno?: string } | null;
  band: string | null;
  mfg: { line_no: number; row_no: number; d: string }[];
  /** true: the first read of prepare() throws PAST (the guard let the save through). */
  stopAtPrepare: boolean;
  clock: 'OFF' | 'WARN' | 'BLOCK';
  behind: boolean;
}

function harness(over: Partial<World> = {}, tx: Record<string, unknown> = {}) {
  const w: World = {
    today: '2026-12-04', calendar: null, now: new Date('2026-12-04T10:00:00Z'), year: { status: 'OPEN', begin: '2026-04-01', end: '2027-03-31', books: null }, lock: null, tick: true, days: null,
    stored: null, band: null, mfg: [], stopAtPrepare: true, clock: 'OFF', behind: false, ...over,
  };
  const locked: string[] = [];
  const q = jest.fn(async (a: unknown, ...values: unknown[]) => {
    const t = sqlText(a);
    if (t.includes('fn_app_settings_effective')) return values.includes('till.day_cutoff') ? [{ v: '04:00' }] : [];
    if (t.includes("to_char(now() AT TIME ZONE 'Asia/Kolkata'")) return [{ d: w.calendar ?? w.today }];
    if (t.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: w.today }];
    if (t.includes('SELECT now() AS now')) return [{ now: w.now }];
    if (t.includes('FROM public.fiscal_years')) {
      return w.year ? [{ fy_id: 'fy', fy_year_name: YEAR, fy_begin_date: w.year.begin, fy_end_date: w.year.end, fy_books_begin_date: w.year.books,
                         fy_status: w.year.status, fy_is_current: true }] : [];
    }
    if (t.includes('FROM public.companys')) return [{ lock: w.lock, aato: 'LE_5CR' }];
    if (t.includes('FROM public.user_master')) return [{ tick: w.tick, days: w.days }];
    if (t.includes('FROM purchase.pur_grn WHERE grn_id')) {
      if (values.some((v) => typeof v === 'object' && v !== null && (v as { sql?: string }).sql === 'FOR UPDATE')) locked.push(String(values[0]));
      return w.stored ? [{ ...w.stored, company_id: CO, branch_id: BR, acc_year: YEAR, status: w.stored.status }] : [];
    }
    if (t.includes('br_name AS name')) return [{ name: 'Coimbatore' }];   // the stored branch's name (PUR_DOC_OTHER_BRANCH)
    if (t.includes('FROM public.txn_transport_detail')) return w.band ? [{ d: w.band }] : [];
    if (t.includes('pia_mfg_date IS NOT NULL')) return w.mfg;
    if (t.includes("FILTER (WHERE p.pi_status = 'DRAFT')") || t.includes('FROM purchase.pur_invoice_item pii')) throw PAST;   // amendBlockOf / cancel's billed check
    if (t.includes('FROM purchase.suppliers')) {
      if (w.stopAtPrepare) throw PAST;
      return [{ sup_id: 's1', sup_name: 'ZT-PUR Supplier', sup_state_code: '33', sup_gst_type: 'REGULAR', sup_gst_no: null, sup_credit_days: 0, sup_company_id: null }];
    }
    if (t.includes('FROM inventory.item_unit_conversion iuc')) {
      return [{ iuc_id: 'u', iuc_item_id: 'i', iuc_to_base_factor: D(1), base_iuc_id: 'u', item_default_tax_id: null, item_hsn_code: null, item_name: 'Soap' }];
    }
    if (t.includes('COALESCE(MAX(')) return [{ n: BigInt(1) }];
    return [];
  });
  const clock = {
    settings: jest.fn(async () => ({ check: w.clock, limitMinutes: 10, internetCheck: false })),
    readServerClock: jest.fn(async () => ({ behind: w.behind, markAt: w.behind ? '2026-12-04T12:00:00.000Z' : null, serverTime: '2026-12-04T10:00:00.000Z' })),
  };
  const t = { $queryRaw: q, $executeRaw: jest.fn().mockResolvedValue(1), ...tx };
  const prisma = { $queryRaw: q, $transaction: jest.fn((fn: (x: unknown) => unknown) => fn(t)) };
  const stock = { post: jest.fn(), cancel: jest.fn() };
  const vouchers = { reverseLegs: jest.fn(), retireForRestate: jest.fn(), postLegs: jest.fn() };
  const svc = new PurchaseGrnService(prisma as never, { getUserId: () => USER } as never, vouchers as never, stock as never, {} as never, { read: jest.fn(), remove: jest.fn() } as never,
                                     new TxnDateService(clock as unknown as ClockService));
  return { w, q, svc, tx: t, vouchers, stock, locked };
}

const dto = (h: Partial<SaveGrnDto['header']> = {}, allocs?: { qty: number; mfgDate?: string }[]): SaveGrnDto => ({
  header: { companyId: CO, branchId: BR, accYear: YEAR, deviceId: 'd', godownId: 'g', docDate: '2026-12-04', supplierId: 's1', ...h },
  lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', receivedQty: 1, rate: 10 },
          { lineNo: 2, itemId: 'i', uomId: 'u', receivedQty: 2, rate: 10, ...(allocs ? { allocs: allocs as never } : {}) }],
});
type Err = { field: string; code: string; message: string; params: Record<string, string>; rule?: string };
const errorsOf = (e: unknown) => {
  expect(e).toBeInstanceOf(HttpException);
  expect((e as HttpException).getStatus()).toBe(422);
  return ((e as HttpException).getResponse() as { errors: Err[] }).errors;
};
const codes = (errs: Err[]) => errs.map((x) => `${x.field}:${x.code}${x.rule ? `:${x.rule}` : ''}`);
const run = (p: Promise<unknown>) => p.catch((x: unknown) => x);

/** A stored GRN row for findFirst (save of an existing one / cancel). */
const cur = (o: Record<string, unknown> = {}) => ({
  grnId: GRN, grnAccYear: YEAR, grnRefno: 'GRN/2026-2027/D14/00001', grnStatus: 'POSTED', grnDocDate: new Date('2026-12-01T00:00:00Z'), grnCompanyId: CO, grnBranchId: BR,
  grnDeviceId: 'd', grnSupplierId: 's1', grnChallanNo: null, grnSupplierInvNo: null, grnSlno: BigInt(1), grnReceivedAt: null, grnPostedVoucherId: 'v1', grnRevisionNo: 0, ...o,
});

describe('GRN /save — a new or draft GRN (mode NEW)', () => {
  it('today passes the guard (stops at the first read of prepare: nothing written)', async () => {
    const create = jest.fn();
    const { svc } = harness({}, { purGrn: { create } });
    expect(await run(svc.save(dto()))).toBe(PAST);
    expect(create).not.toHaveBeenCalled();
  });
  it.each([
    ['future', {}, { docDate: '2026-12-05' }, ['docDate:TXN_DATE_FUTURE']],
    ['next year', {}, { docDate: '2027-04-02' }, ['docDate:TXN_DATE_OUTSIDE_YEAR', 'docDate:TXN_DATE_FUTURE']],
    ['no right (yesterday without the tick)', { tick: false }, { docDate: '2026-12-03' }, ['docDate:TXN_DATE_NO_RIGHT']],
    ['beyond N (3 days back allowed)', { days: 3 }, { docDate: '2026-11-30' }, ['docDate:TXN_DATE_BEYOND_USER_DAYS']],
    ['books lock (locked up to 30/11)', { lock: '2026-11-30' }, { docDate: '2026-11-30' }, ['docDate:TXN_DATE_BOOKS_LOCKED']],
    ['before the books begin', { year: { status: 'OPEN', begin: '2026-04-01', end: '2027-03-31', books: '2026-12-01' } }, { docDate: '2026-11-20' }, ['docDate:TXN_DATE_OUTSIDE_YEAR:BOOKS_BEGIN']],
    ['a year that is not OPEN', { year: { status: 'CLOSED', begin: '2026-04-01', end: '2027-03-31', books: null } }, {}, ['docDate:VCH_YEAR_CLOSED']],
    ['a year not set up', { year: null }, {}, ['docDate:TXN_YEAR_NOT_SET_UP']],
  ] as const)('%s → 422, before any read of the save', async (_n, world, h, want) => {
    const { svc } = harness(world as Partial<World>);
    const errs = errorsOf(await run(svc.save(dto(h as Partial<SaveGrnDto['header']>))));
    expect(codes(errs)).toEqual(want);
  });
  it('a draft saved again is judged as new (§5.9 case 1): a no-tick user cannot keep yesterday', async () => {
    const { svc } = harness({ tick: false }, { purGrn: { findFirst: jest.fn().mockResolvedValue(cur({ grnStatus: 'DRAFT' })) } });
    expect(codes(errorsOf(await run(svc.save(dto({ grnId: GRN, docDate: '2026-12-03' })))))).toEqual(['docDate:TXN_DATE_NO_RIGHT']);
  });
  it('challan date after the doc date → TXN_PARTY_DATE_AFTER_DOC on challanDate (its catalogue variant), params dd/MM/yyyy', async () => {
    const { svc } = harness();
    const errs = errorsOf(await run(svc.save(dto({ docDate: '2026-12-03', challanDate: '2026-12-04' }))));
    expect(errs).toEqual([{ field: 'challanDate', code: 'TXN_PARTY_DATE_AFTER_DOC', message: expect.any(String),
                            params: { label: 'challan date', partyDate: '04/12/2026', docDate: '03/12/2026' } }]);
  });
  it('mfg after the doc date → lines.{i}.allocs.{k}.mfgDate; e-way bill / LR date after it too; all in ONE 422', async () => {
    const { svc } = harness();
    const d = dto({ docDate: '2026-12-02', challanDate: '2026-12-02', ewbDate: '2026-12-03', transport: { lrDate: '2026-12-04' } as never },
                  [{ qty: 1, mfgDate: '2026-11-01' }, { qty: 1, mfgDate: '2026-12-03' }]);
    expect(codes(errorsOf(await run(svc.save(d))))).toEqual(['ewbDate:TXN_PARTY_DATE_AFTER_DOC', 'transport.lrDate:TXN_PARTY_DATE_AFTER_DOC',
                                                             'lines.1.allocs.1.mfgDate:TXN_PARTY_DATE_AFTER_DOC']);
  });
  it('the doc date and a party date together: both in the one 422 (no right + challan after)', async () => {
    const { svc } = harness({ tick: false });
    expect(codes(errorsOf(await run(svc.save(dto({ docDate: '2026-12-03', challanDate: '2026-12-04' })))))).toEqual(['docDate:TXN_DATE_NO_RIGHT', 'challanDate:TXN_PARTY_DATE_AFTER_DOC']);
  });
  it('the server clock behind the mark: BLOCK refuses (TXN_CLOCK_BEHIND_LAST_ENTRY), WARN lets the save on (log only, not shown)', async () => {
    expect(codes(errorsOf(await run(harness({ clock: 'BLOCK', behind: true }).svc.save(dto()))))).toEqual(['docDate:TXN_CLOCK_BEHIND_LAST_ENTRY']);
    expect(await run(harness({ clock: 'WARN', behind: true }).svc.save(dto()))).toBe(PAST);
  });
  it('N6: save + post with NO supplier and a future date → the 422, the SUPPLIER NOT KNOWN question never reached', async () => {
    const { svc, q } = harness();
    expect(codes(errorsOf(await run(svc.save(dto({ supplierId: undefined, post: true, docDate: '2026-12-05' })))))).toEqual(['docDate:TXN_DATE_FUTURE']);
    expect(q.mock.calls.some((c) => sqlText(c[0]).includes("LIKE 'purchase.%'"))).toBe(false);
  });
});

describe('GRN /save of a POSTED GRN with post = amend (mode AMEND, B1)', () => {
  const amend = (world: Partial<World>, h: Partial<SaveGrnDto['header']>, stored = '2026-12-01') => {
    const { svc } = harness(world, { purGrn: { findFirst: jest.fn().mockResolvedValue(cur({ grnDocDate: new Date(`${stored}T00:00:00Z`) })) } });
    return run(svc.save(dto({ grnId: GRN, post: true, ...h })));
  };
  it('same date, no tick: passes (an amend keeps its date; reaches the amend block check)', async () => {
    expect(await amend({ tick: false }, { docDate: '2026-12-01' })).toBe(PAST);
  });
  it('same date in locked books → TXN_DATE_BOOKS_LOCKED rule CHANGE', async () => {
    expect(codes(errorsOf(await amend({ lock: '2026-12-01' }, { docDate: '2026-12-01' })))).toEqual(['docDate:TXN_DATE_BOOKS_LOCKED:CHANGE']);
  });
  it('date changed without the tick → TXN_DATE_NO_RIGHT rule CHANGE (once)', async () => {
    expect(codes(errorsOf(await amend({ tick: false }, { docDate: '2026-12-02' })))).toEqual(['docDate:TXN_DATE_NO_RIGHT:CHANGE']);
  });
  it('date changed INTO a locked day → TXN_DATE_BOOKS_LOCKED (on the new date)', async () => {
    expect(codes(errorsOf(await amend({ lock: '2026-11-30' }, { docDate: '2026-11-29' }, '2026-12-02')))).toEqual(['docDate:TXN_DATE_BOOKS_LOCKED']);
  });
  it('date changed OUT of a locked day → TXN_DATE_BOOKS_LOCKED rule CHANGE (on the stored date)', async () => {
    expect(codes(errorsOf(await amend({ lock: '2026-11-30' }, { docDate: '2026-12-02' }, '2026-11-29')))).toEqual(['docDate:TXN_DATE_BOOKS_LOCKED:CHANGE']);
  });
  it('date changed into another year → TXN_DATE_OUTSIDE_YEAR (the stored year)', async () => {
    expect(codes(errorsOf(await amend({}, { docDate: '2027-04-02' })))).toEqual(['docDate:TXN_DATE_OUTSIDE_YEAR', 'docDate:TXN_DATE_FUTURE']);
  });
  it('date changed with the tick, inside the window: passes', async () => {
    expect(await amend({}, { docDate: '2026-12-03' })).toBe(PAST);
  });
  it('header.transport omitted keeps the saved band: its stored LR date is judged against the new date; transport null (band removed) is not', async () => {
    expect(codes(errorsOf(await amend({ band: '2026-12-02' }, { docDate: '2026-12-01' }, '2026-12-03')))).toEqual(['transport.lrDate:TXN_PARTY_DATE_AFTER_DOC']);
    expect(await amend({ band: '2026-12-02' }, { docDate: '2026-12-01', transport: null }, '2026-12-03')).toBe(PAST);
  });
  it('POSTED without post: the old 409 PUR_NOT_DRAFT comes first (the guard is not asked)', async () => {
    const e = await amend({ tick: false }, { post: false, docDate: '2026-12-02' }) as HttpException;
    expect(e.getStatus()).toBe(409);
  });
});

describe('GRN /post of a stored draft (its STORED date, mode NEW)', () => {
  const post = (world: Partial<World>) => {
    const findFirst = jest.fn().mockRejectedValue(PAST);   // postInTx's first read: past the guard
    const h = harness(world, { purGrn: { findFirst } });
    return { out: run(h.svc.post(GRN, YEAR)), findFirst };
  };
  it('stored yesterday, no tick → TXN_DATE_NO_RIGHT; postInTx never reached', async () => {
    const r = post({ tick: false, stored: { status: 'DRAFT', doc_date: '2026-12-03', challan_date: null, ewb_date: null } });
    expect(codes(errorsOf(await r.out))).toEqual(['docDate:TXN_DATE_NO_RIGHT']);
    expect(r.findFirst).not.toHaveBeenCalled();
  });
  it('stored challan / e-way bill / LR / mfg after the stored date → one 422 (mfg row: line no 2, row 1 → lines.1.allocs.0)', async () => {
    const r = post({ stored: { status: 'DRAFT', doc_date: '2026-12-02', challan_date: '2026-12-03', ewb_date: '2026-12-03' }, band: '2026-12-04',
                     mfg: [{ line_no: 2, row_no: 1, d: '2026-12-04' }, { line_no: 2, row_no: 2, d: '2026-11-01' }] });
    expect(codes(errorsOf(await r.out))).toEqual(['challanDate:TXN_PARTY_DATE_AFTER_DOC', 'ewbDate:TXN_PARTY_DATE_AFTER_DOC', 'transport.lrDate:TXN_PARTY_DATE_AFTER_DOC',
                                                  'lines.1.allocs.0.mfgDate:TXN_PARTY_DATE_AFTER_DOC']);
  });
  it('a stored draft in locked books → TXN_DATE_BOOKS_LOCKED', async () => {
    const r = post({ lock: '2026-12-02', stored: { status: 'DRAFT', doc_date: '2026-12-02', challan_date: null, ewb_date: null } });
    expect(codes(errorsOf(await r.out))).toEqual(['docDate:TXN_DATE_BOOKS_LOCKED']);
  });
  it('dated today: passes to postInTx', async () => {
    const r = post({ stored: { status: 'DRAFT', doc_date: '2026-12-04', challan_date: '2026-12-04', ewb_date: null } });
    expect(await r.out).toBe(PAST);
  });
  it('not a live draft (POSTED, or gone): the guard steps aside, postInTx answers as before', async () => {
    expect(await post({ tick: false, stored: { status: 'POSTED', doc_date: '2026-11-01', challan_date: null, ewb_date: null } }).out).toBe(PAST);
    expect(await post({ tick: false, stored: null }).out).toBe(PAST);
  });
});

describe('GRN /cancel (mode CANCEL on the stored date)', () => {
  const cancel = (world: Partial<World>, stored = '2026-11-20') => {
    const h = harness(world, { purGrn: { findFirst: jest.fn().mockResolvedValue(cur({ grnDocDate: new Date(`${stored}T00:00:00Z`) })), update: jest.fn() } });
    return { out: run(h.svc.cancel({ grnId: GRN, accYear: YEAR, reason: 'ZT test' })), h };
  };
  it('in locked books → TXN_DATE_BOOKS_LOCKED rule CHANGE; nothing reversed', async () => {
    const r = cancel({ lock: '2026-11-30' });
    expect(codes(errorsOf(await r.out))).toEqual(['docDate:TXN_DATE_BOOKS_LOCKED:CHANGE']);
    expect(r.h.vouchers.reverseLegs).not.toHaveBeenCalled();
  });
  it('its year not OPEN → VCH_YEAR_CLOSED', async () => {
    expect(codes(errorsOf(await cancel({ year: { status: 'LOCKED', begin: '2026-04-01', end: '2027-03-31', books: null } }).out))).toEqual(['docDate:VCH_YEAR_CLOSED']);
  });
  it('an old GRN, no tick, no lock: passes (a cancel needs no Change date right) — on to the billed check', async () => {
    expect(await cancel({ tick: false }).out).toBe(PAST);
  });
});

describe('GRN /validate — the date refusals are collected, never thrown', () => {
  it('future doc date + mfg after it: refusals[] with level, lineNo, params; the rest of the answer still built', async () => {
    const { svc } = harness({ stopAtPrepare: false });
    const out = await svc.validate(dto({ docDate: '2026-12-05' }, [{ qty: 1, mfgDate: '2026-12-06' }, { qty: 1 }])) as unknown as { refusals: Record<string, unknown>[]; lines: unknown[] };
    expect(out.lines).toHaveLength(2);
    expect(out.refusals).toEqual(expect.arrayContaining([
      { code: 'TXN_DATE_FUTURE', level: 'REFUSE', lineNo: null, field: 'docDate', message: expect.any(String), needsRight: null, params: { date: '05/12/2026', today: '04/12/2026' } },
      expect.objectContaining({ code: 'TXN_PARTY_DATE_AFTER_DOC', level: 'REFUSE', lineNo: 2, field: 'lines.1.allocs.0.mfgDate', params: { label: 'mfg date', partyDate: '06/12/2026', docDate: '05/12/2026' } }),
    ]));
  });
  it('an edit of a POSTED GRN is judged as its amend: a changed date without the tick → TXN_DATE_NO_RIGHT rule CHANGE', async () => {
    const { svc } = harness({ stopAtPrepare: false, tick: false, stored: { status: 'POSTED', doc_date: '2026-12-01', challan_date: null, ewb_date: null } });
    const out = await svc.validate(dto({ grnId: GRN, docDate: '2026-12-02' })) as unknown as { refusals: Record<string, unknown>[] };
    expect(out.refusals.filter((r) => String(r.code).startsWith('TXN_'))).toEqual([expect.objectContaining({ code: 'TXN_DATE_NO_RIGHT', rule: 'CHANGE', field: 'docDate' })]);
  });
  it('owner 16-12 (A): a GRN stored in another branch lists the save\'s PUR_DOC_OTHER_BRANCH FIRST, its date refusals after it (judged under the stored branch)', async () => {
    const { svc, q } = harness({ stopAtPrepare: false, stored: { status: 'DRAFT', doc_date: '2026-12-04', challan_date: null, ewb_date: null, refno: 'GRN/2026-2027/D14/00009' } });
    const out = await svc.validate(dto({ grnId: GRN, branchId: '019c8ea6-19e9-78a8-b15f-749e1cde72ff', docDate: '2026-12-05' })) as unknown as { refusals: Record<string, unknown>[]; lines: unknown[] };
    expect(out.refusals.map((r) => r.code).slice(0, 2)).toEqual(['PUR_DOC_OTHER_BRANCH', 'TXN_DATE_FUTURE']);
    expect(out.refusals[0]).toEqual({ code: 'PUR_DOC_OTHER_BRANCH', level: 'REFUSE', lineNo: null, field: 'request', needsRight: null,
      message: 'GRN/2026-2027/D14/00009 belongs to Coimbatore. Nothing was saved: open it in that branch to change it.', params: { doc: 'GRN/2026-2027/D14/00009', branch: 'Coimbatore' } });
    expect(out.lines).toHaveLength(2);
    // the stored branch is named (bound value), never the request's
    expect(q.mock.calls.filter(([a]) => sqlText(a).includes('br_name AS name')).map((c) => c.slice(1))).toEqual([[BR]]);
  });
  it('the same GRN from its own branch: no PUR_DOC_OTHER_BRANCH (and no branch read)', async () => {
    const { svc, q } = harness({ stopAtPrepare: false, stored: { status: 'DRAFT', doc_date: '2026-12-04', challan_date: null, ewb_date: null, refno: 'GRN/2026-2027/D14/00009' } });
    const out = await svc.validate(dto({ grnId: GRN, companyId: CO.toUpperCase() })) as unknown as { refusals: { code: string }[] };
    expect(out.refusals.map((r) => r.code)).not.toContain('PUR_DOC_OTHER_BRANCH');
    expect(q.mock.calls.some(([a]) => sqlText(a).includes('br_name AS name'))).toBe(false);
  });
});

describe('header.receivedAt follows docDate (one widget on screen) — composed by BUSINESS day', () => {
  const IST = (v: string) => new Date(`${v}+05:30`);
  const LATER = IST('2026-12-06T00:00:00');   // "now" well after every case (no clamp)
  const on = (doc: string, at: Date, now = LATER, cutoff = '04:00') => receivedAtOnDocDate(doc, at, cutoff, now);
  it('the coordinator cases (04:00 cut-off): the moment whose business day is the doc date, at the sent time of day', () => {
    expect(on('2026-12-04', IST('2026-12-04T02:00:00')).toISOString()).toBe(IST('2026-12-05T02:00:00').toISOString());   // Qt sends doc date + 02:00 → 05/12 02:00
    const late = IST('2026-12-05T02:00:00');
    expect(on('2026-12-04', late)).toBe(late);                                                                            // already on business day 04/12: kept
    expect(on('2026-12-04', IST('2026-12-05T10:00:00')).toISOString()).toBe(IST('2026-12-04T10:00:00').toISOString());
    expect(on('2026-12-04', IST('2026-12-03T23:00:00')).toISOString()).toBe(IST('2026-12-04T23:00:00').toISOString());
  });
  it('every composed moment sits on the doc date\'s business day; seconds kept; a date-time docDate is cut to its day', () => {
    for (const at of ['2026-12-01T00:00:00', '2026-12-01T03:59:59', '2026-12-01T04:00:00', '2026-12-09T23:59:00', '2026-11-30T12:00:00']) {
      expect(businessDayOf(on('2026-12-04', IST(at)), '04:00')).toBe('2026-12-04');
    }
    expect(on('2026-12-02', IST('2026-12-04T10:30:15.250')).toISOString()).toBe(IST('2026-12-02T10:30:15.250').toISOString());
    expect(on('2026-12-01T00:00:00+05:30', new Date('2026-12-04T09:00:00Z')).toISOString()).toBe(IST('2026-12-01T14:30:00').toISOString());
    expect(on('2026-12-31', IST('2026-12-31T01:15:00'), IST('2027-01-02T00:00:00')).toISOString()).toBe(IST('2027-01-01T01:15:00').toISOString());   // month / year roll
  });
  it('a 00:00 cut-off is the calendar day: 02:00 on a 04/12 GRN stays 04/12 02:00', () => {
    expect(on('2026-12-04', IST('2026-12-05T02:00:00'), LATER, '00:00').toISOString()).toBe(IST('2026-12-04T02:00:00').toISOString());
  });
  it('NIT 9: never after now — a draft received 03/12 18:00, re-dated 04/12, saved at 10:00 → 04/12 10:00', () => {
    const now = IST('2026-12-04T10:00:00');
    expect(on('2026-12-04', IST('2026-12-03T18:00:00'), now)).toBe(now);
    expect(on('2026-12-04', IST('2026-12-04T02:00:00'), IST('2026-12-05T01:30:00')).toISOString()).toBe(IST('2026-12-05T01:30:00').toISOString());
    expect(on('2026-12-04', IST('2026-12-04T09:59:00'), now).toISOString()).toBe(IST('2026-12-04T09:59:00').toISOString());
  });

  const saveHarness = (world: Partial<World>, curRow?: Record<string, unknown>) => {
    const create = jest.fn().mockRejectedValue(WRITE);
    const update = jest.fn().mockRejectedValue(WRITE);
    const h = harness({ stopAtPrepare: false, ...world }, {
      purGrn: { create, update, findFirst: jest.fn().mockResolvedValue(curRow ? cur(curRow) : null) },
      purItemAlloc: { deleteMany: jest.fn() }, purGrnItem: { deleteMany: jest.fn() },
      deviceMaster: { findFirst: jest.fn().mockResolvedValue({ devCode: 'D14', devIsActive: true, devIsBlocked: false }) },
    });
    const stored = () => ((create.mock.calls[0] ?? update.mock.calls[0])[0].data.grnReceivedAt as Date).toISOString();
    return { ...h, stored };
  };
  it('save at 05/12 02:30 (business day 04/12): the screen\'s 04/12 02:00 is stored 05/12 02:00; 05/12 02:00 sent is stored as sent', async () => {
    const at0230 = { now: IST('2026-12-05T02:30:00'), calendar: '2026-12-05' };
    const a = saveHarness(at0230);
    expect(await run(a.svc.save(dto({ docDate: '2026-12-04', receivedAt: '2026-12-04T02:00:00+05:30' })))).toBe(WRITE);
    expect(a.stored()).toBe(IST('2026-12-05T02:00:00').toISOString());
    const b = saveHarness(at0230);
    expect(await run(b.svc.save(dto({ docDate: '2026-12-04', receivedAt: '2026-12-05T02:00:00+05:30' })))).toBe(WRITE);
    expect(b.stored()).toBe(IST('2026-12-05T02:00:00').toISOString());
  });
  it('a back-dated GRN: a receivedAt typed on another day lands on the doc date; none sent → now\'s time of day on the doc date\'s business day', async () => {
    const a = saveHarness({});
    expect(await run(a.svc.save(dto({ docDate: '2026-12-02', receivedAt: '2026-12-04T16:45:00+05:30' })))).toBe(WRITE);
    expect(a.stored()).toBe(IST('2026-12-02T16:45:00').toISOString());
    const b = saveHarness({});
    expect(await run(b.svc.save(dto({ docDate: '2026-12-02' })))).toBe(WRITE);
    expect(businessDayOf(new Date(b.stored()), '04:00')).toBe('2026-12-02');
  });
  it('NIT 9 on save: a draft received 03/12 18:00, re-dated 04/12 and saved at 10:00 (receivedAt not sent) stores 04/12 10:00', async () => {
    const now = IST('2026-12-04T10:00:00');
    const h = saveHarness({ now }, { grnStatus: 'DRAFT', grnDocDate: new Date('2026-12-03T00:00:00Z'), grnReceivedAt: IST('2026-12-03T18:00:00') });
    expect(await run(h.svc.save(dto({ grnId: GRN, docDate: '2026-12-04' })))).toBe(WRITE);
    expect(h.stored()).toBe(now.toISOString());
  });
});

describe('NIT 8 / NIT 13 — the stored row\'s scope; /post locks the draft', () => {
  const OTHER_CO = '019c8ea6-19e9-78a8-b15f-749e1cde72a1';
  const OTHER_BR = '019c8ea6-19e9-78a8-b15f-749e1cde72a2';
  const companyReads = (q: jest.Mock) => q.mock.calls.filter((c) => sqlText(c[0]).includes('FROM public.companys')).map((c) => c[1]);
  const cutoffScopes = (q: jest.Mock) => q.mock.calls.filter((c) => sqlText(c[0]).includes('fn_app_settings_effective')).map((c) => [c[1], c[2]]);
  // owner 16-12 (A): a re-save names the GRN's own company / branch (another one is 409 PUR_DOC_OTHER_BRANCH, below); the request
  // spells the same ids in upper case, so the stored row's (lower case) are seen to be the ones judged
  const sameIdsUpper = { companyId: CO.toUpperCase(), branchId: BR.toUpperCase() };
  it('an amend is judged under the STORED company / branch, not the request\'s', async () => {
    const { svc, q } = harness({}, { purGrn: { findFirst: jest.fn().mockResolvedValue(cur()) } });
    expect(await run(svc.save(dto({ grnId: GRN, post: true, docDate: '2026-12-01', ...sameIdsUpper })))).toBe(PAST);
    expect(companyReads(q)).toEqual([CO]);
    expect(cutoffScopes(q)).toEqual([[CO, BR]]);
  });
  it('a draft saved again: the same (stored scope)', async () => {
    const { svc, q } = harness({}, { purGrn: { findFirst: jest.fn().mockResolvedValue(cur({ grnStatus: 'DRAFT' })) } });
    expect(await run(svc.save(dto({ grnId: GRN, docDate: '2026-12-04', ...sameIdsUpper })))).toBe(PAST);
    expect(companyReads(q)).toEqual([CO]);
  });
  it.each([['an amend', 'POSTED', true], ['a draft saved again', 'DRAFT', false]])(
    'owner 16-12 (A): %s from another company / branch → 409 PUR_DOC_OTHER_BRANCH, before any date read', async (_n, status, post) => {
      const { svc, q } = harness({}, { purGrn: { findFirst: jest.fn().mockResolvedValue(cur({ grnStatus: status, grnCompanyId: OTHER_CO, grnBranchId: OTHER_BR })) } });
      const e = await run(svc.save(dto({ grnId: GRN, post, docDate: '2026-12-04' }))) as HttpException;
      expect(e).toBeInstanceOf(HttpException);
      expect(e.getStatus()).toBe(409);
      expect((e.getResponse() as { errors: { code: string }[] }).errors.map((x) => x.code)).toEqual(['PUR_DOC_OTHER_BRANCH']);
      expect(companyReads(q)).toEqual([]);
      expect(cutoffScopes(q)).toEqual([]);
    });
  it('/post reads the draft FOR UPDATE inside the transaction postInTx runs in', async () => {
    const findFirst = jest.fn().mockRejectedValue(PAST);
    const h = harness({ stored: { status: 'DRAFT', doc_date: '2026-12-04', challan_date: null, ewb_date: null } }, { purGrn: { findFirst } });
    expect(await run(h.svc.post(GRN, YEAR))).toBe(PAST);
    expect(h.locked).toEqual([GRN]);
    expect(findFirst).toHaveBeenCalledTimes(1);
  });
  it('/validate does not lock', async () => {
    const h = harness({ stopAtPrepare: false, stored: { status: 'DRAFT', doc_date: '2026-12-04', challan_date: null, ewb_date: null } });
    await h.svc.validate(dto({ grnId: GRN }));
    expect(h.locked).toEqual([]);
  });
});

describe('decision 04-12 (b): between midnight and the cut-off a party date may be the IST calendar day', () => {
  const at0200 = { today: '2026-12-04', calendar: '2026-12-05', now: new Date('2026-12-05T02:00:00+05:30') };
  const allOn = (doc: string, day: string) => dto({ docDate: doc, challanDate: day, ewbDate: day, transport: { lrDate: day } as never }, [{ qty: 1, mfgDate: day }]);
  it('GRN dated the business day (04/12) at 05/12 02:00: challan / e-way bill / LR / mfg dated 05/12 pass', async () => {
    expect(await run(harness(at0200).svc.save(allOn('2026-12-04', '2026-12-05')))).toBe(PAST);
  });
  it('… one day later (06/12) is refused on all four, params carry maxDate', async () => {
    const errs = errorsOf(await run(harness(at0200).svc.save(allOn('2026-12-04', '2026-12-06'))));
    expect(codes(errs)).toEqual(['challanDate:TXN_PARTY_DATE_AFTER_DOC', 'ewbDate:TXN_PARTY_DATE_AFTER_DOC', 'transport.lrDate:TXN_PARTY_DATE_AFTER_DOC',
                                 'lines.1.allocs.0.mfgDate:TXN_PARTY_DATE_AFTER_DOC']);
    expect(errs[0].params).toEqual({ label: 'challan date', partyDate: '06/12/2026', docDate: '04/12/2026', maxDate: '05/12/2026' });
  });
  it('a back-dated GRN (03/12) keeps the strict rule: 04/12 or 05/12 refused, no maxDate', async () => {
    const errs = errorsOf(await run(harness(at0200).svc.save(dto({ docDate: '2026-12-03', challanDate: '2026-12-04', ewbDate: '2026-12-05' }))));
    expect(codes(errs)).toEqual(['challanDate:TXN_PARTY_DATE_AFTER_DOC', 'ewbDate:TXN_PARTY_DATE_AFTER_DOC']);
    expect(errs[0].params).toEqual({ label: 'challan date', partyDate: '04/12/2026', docDate: '03/12/2026' });
  });
  it('after the cut-off (calendar = business day) nothing is relaxed: 05/12 on a 04/12 GRN refused', async () => {
    expect(codes(errorsOf(await run(harness({ today: '2026-12-04', calendar: '2026-12-04' }).svc.save(dto({ docDate: '2026-12-04', challanDate: '2026-12-05' }))))))
      .toEqual(['challanDate:TXN_PARTY_DATE_AFTER_DOC']);
  });
  it('/post of a draft dated the business day, stored challan / LR / mfg on the calendar day: passes; /validate shows none', async () => {
    const stored = { status: 'DRAFT', doc_date: '2026-12-04', challan_date: '2026-12-05', ewb_date: '2026-12-05' };
    const findFirst = jest.fn().mockRejectedValue(PAST);
    const h = harness({ ...at0200, stored, band: '2026-12-05', mfg: [{ line_no: 1, row_no: 1, d: '2026-12-05' }] }, { purGrn: { findFirst } });
    expect(await run(h.svc.post(GRN, YEAR))).toBe(PAST);
    const v = harness({ ...at0200, stopAtPrepare: false });
    const out = await v.svc.validate(allOn('2026-12-04', '2026-12-05')) as unknown as { refusals: { code: string }[] };
    expect(out.refusals.filter((r) => r.code.startsWith('TXN_'))).toEqual([]);
  });
});

describe('grnDateRefusals / mfgDatesOf', () => {
  it('a guard warning is not a refusal; CANCEL asks no party dates', async () => {
    const checkPartyDate = jest.fn(() => []);
    const guard = { checkDocDate: jest.fn().mockResolvedValue([{ code: 'TXN_CLOCK_BEHIND_LAST_ENTRY', field: 'docDate', message: 'm', params: {}, warning: true }]), checkPartyDate };
    expect(await grnDateRefusals(guard as never, {} as never, { companyId: CO, branchId: BR, accYear: YEAR, userId: USER, docDate: '2026-12-01', mode: 'CANCEL',
                                                                storedDate: '2026-12-01', challanDate: '2026-12-09' })).toEqual([]);
    expect(checkPartyDate).not.toHaveBeenCalled();
    expect(guard.checkDocDate).toHaveBeenCalledWith({}, expect.objectContaining({ kind: 'OTHER', mode: 'CANCEL', field: 'docDate', storedDate: '2026-12-01' }));
  });
  it('no party date: the two days are not read; with one they are, and passed to checkPartyDate', async () => {
    const partyDateDays = jest.fn().mockResolvedValue({ today: '2026-12-04', calendarToday: '2026-12-05' });
    const checkPartyDate = jest.fn(() => []);
    const guard = { checkDocDate: jest.fn().mockResolvedValue([]), checkPartyDate, partyDateDays };
    const f = { companyId: CO, branchId: BR, accYear: YEAR, userId: USER, docDate: '2026-12-04', mode: 'NEW' as const };
    await grnDateRefusals(guard as never, {} as never, f);
    expect(partyDateDays).not.toHaveBeenCalled();
    await grnDateRefusals(guard as never, {} as never, { ...f, lrDate: '2026-12-05' });
    expect(partyDateDays).toHaveBeenCalledWith({}, { companyId: CO, branchId: BR });
    expect(checkPartyDate).toHaveBeenCalledWith(expect.objectContaining({ field: 'transport.lrDate', today: '2026-12-04', calendarToday: '2026-12-05' }));
  });
  it('mfg dates with their 0-based line / row; blanks skipped; date-times cut to the day', () => {
    expect(mfgDatesOf([{ allocs: [{ mfgDate: '2026-11-01' }] }, { allocs: null }, { allocs: [{ mfgDate: '' }, { mfgDate: '2026-10-05T00:00:00+05:30' }] }]))
      .toEqual([{ line: 0, row: 0, date: '2026-11-01' }, { line: 2, row: 1, date: '2026-10-05' }]);
  });
});
