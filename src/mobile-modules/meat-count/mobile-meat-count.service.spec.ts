import { HttpException, Logger, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { countShiftAt, MeatSheetService } from '../../modules/stocks/physical-stock-voucher/meat-sheet.service';
import { StockVoucherService } from '../../modules/stocks/stock-voucher/stock-voucher.service';
import { MobileMeatCountSaveDto } from './dto/mobile-meat-count.dto';
import { MobileMeatCountService } from './mobile-meat-count.service';

jest.mock('src/common/Sequence/voucher-sequence.helper', () => ({ allocateVoucherNumber: jest.fn(async () => ({ lastNo: BigInt(1), refno: 'PHY', periodKey: '2026-2027' })) }));

/**
 * The plan's worked example (section 8) on a small shop: a ledger of movements with their own times. The mobile service,
 * MeatSheetService and the whole save of StockVoucherService are the real ones; the engine's posting writes to this ledger,
 * and the two reads of a book figure are answered from it: with the time the SQL was given, or the stock now without one.
 */
const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const CO = id(1);
const BR = id(2);
const LIVE = id(11);
const CUT = id(12);
const BIRD = id(21);
const MEAT = id(22);
const RICE = id(23);
const KG = id(31);
const COUNT = id(41);
const COUNT2 = id(42);
const DEAD = id(43);
const LOTS: Record<string, string> = { [BIRD]: id(51), [MEAT]: id(52) };
const NAME: Record<string, string> = { [BIRD]: 'Broiler live', [MEAT]: 'Chicken', [RICE]: 'Rice' };
const ALL = { um_can_view: true, um_can_create: true, um_can_post: true };
const ist = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:30`);
const T = (clock: string) => ist('2026-12-24', clock);

interface Move { item: string; godown: string; qty: number; at: Date }
interface Voucher { id: string; type: string; refno: string; docDate: string; at: Date; shift: number | null; status: string; device: string; lines: Array<Record<string, unknown>> }

function shop(o: { rights?: Record<number, object>; userId?: string | null; perCount?: number | null; check?: string; extraLots?: object[]; items?: string[]; godown?: boolean; dateErrors?: object[]; device?: object; pending?: number; branches?: object[]; dead?: object[] } = {}) {
  const state = {
    now: T('13:55'),
    moves: [
      // 24-12: birds 142 + 895 - 300 - 12 - 270 = 455; meat 22.200 + 384.450 - 232.400 - 60.000 - 0.800 = 113.450 kg
      { item: BIRD, godown: LIVE, qty: 940.03, at: T('12:00') },
      ...[22.2, 384.45, -232.4, -60, -0.8].map((qty, i) => ({ item: MEAT, godown: CUT, qty, at: T(`1${i > 2 ? 2 : 1}:0${i}`) })),
    ] as Move[],
    vouchers: [] as Voucher[],
  };
  const book = (item: string, godown: string, at?: Date) =>
    state.moves.filter((m) => m.item === item && m.godown === godown && (!at || m.at <= at)).reduce((s, m) => s.plus(m.qty), new Prisma.Decimal(0));
  const bookReads: Array<Date | undefined> = [];
  const read = async (strings: TemplateStringsArray, ...args: unknown[]): Promise<unknown[]> => {
    const q = Prisma.sql(strings, ...(args as never[]));
    const sql = q.sql;
    const v = q.values as unknown[];
    const times = v.filter((x): x is Date => x instanceof Date);
    if (sql.includes('FROM fixed.device_master') && !sql.includes('svh_voucher_type')) return [o.device ?? { devId: 'dev-1', devCode: 'D14', devCompanyId: CO, devBranchId: BR, devIsActive: true, devIsBlocked: false, devBlockReason: null }];
    if (sql.includes('FROM public.user_menus')) return [o.rights?.[v[1] as number] ?? ALL];
    if (sql.includes('comp_name AS "company"')) return [{ id: BR, name: 'Main', companyId: CO, company: 'Acme' }, { id: id(3), name: 'Second', companyId: CO, company: 'Acme' }];
    if (sql.includes('FROM public.companys')) return [{ compId: CO, compGstApplicable: true }];
    if (sql.includes('FROM public.branch_master')) return o.branches ?? [{ brId: BR, preferred: true, isDefault: true }];
    if (sql.includes('FROM public.fiscal_years')) return [{ name: '2026-2027' }];
    if (sql.includes('fn_app_settings_effective')) return [{ v: sql.includes('shift2_start') ? null : '04:00', value: o.check ?? 'WARN' }];
    if (sql.includes("AT TIME ZONE 'Asia/Kolkata'") || sql.includes('now()')) {
      const at = times[0] ?? state.now;
      return [{ d: new Date(at.getTime() + (330 - 240) * 60_000).toISOString().slice(0, 10) }];
    }
    if (sql.includes(') AS taken')) return [{ taken: false }];
    if (sql.includes('pg_advisory') || sql.includes('FOR UPDATE')) return [];
    if (sql.includes(`'BIRD' AS "kind"`)) {
      const only = v.find(Array.isArray) as string[] | undefined;
      return (o.items ?? [BIRD, MEAT])
        .filter((i) => !only || only.includes(i))
        .map((i) => ({ itemId: i, itemName: NAME[i], kind: i === BIRD ? 'BIRD' : 'MEAT', minKg: i === BIRD ? new Prisma.Decimal(1.5) : null, maxKg: i === BIRD ? new Prisma.Decimal(3) : null }));
    }
    if (sql.includes('FROM inventory.item_master WHERE item_id')) return (v[0] as string[]).map((i) => ({ id: i, name: NAME[i] }));
    if (sql.includes('FROM inventory.godown_locations')) {
      if (sql.includes('ORDER BY')) return [{ godownId: CUT, name: 'Cutting' }, { godownId: LIVE, name: 'Live' }];
      return o.godown === false ? [] : [{ id: v[0], name: v[0] === LIVE ? 'Live' : 'Cutting' }];
    }
    if (sql.includes('sbl_base_uom_id AS "baseUomId"')) {
      const godowns = v.filter(Array.isArray)[1] as string[];
      return [{ itemId: BIRD, godownId: LIVE, lotId: LOTS[BIRD], baseUomId: KG }, { itemId: MEAT, godownId: CUT, lotId: LOTS[MEAT], baseUomId: KG }, ...(o.extraLots ?? [])].filter((l) => godowns.includes((l as { godownId: string }).godownId));
    }
    if (sql.includes('WITH dead')) {
      expect(q.sql).toContain('c.svh_doc_datetime >= d.at');
      return o.dead ?? [];
    }
    if (sql.includes('FROM stock.stock_reason_master')) return [{ id: id(61) }];
    if (sql.includes('svh_voucher_type AS "type"')) {
      return state.vouchers
        .filter((x) => (v[1] as string[]).includes(x.id))
        .map((x) => ({ ...x, lines: undefined, accYear: '2026-2027', companyId: CO, branchId: BR, mine: x.device === v[0] && (x.type === 'DAMAGE' || x.shift !== null) }));
    }
    if (sql.includes('svh_count_shift::int')) return state.vouchers.filter((x) => x.shift !== null).map((x) => ({ refno: x.refno, countShift: x.shift, at: x.at, by: 'Ravi' }));
    if (sql.includes('AS "lotId", svh.svh_refno')) {
      const at = times[0];
      return (v.find(Array.isArray) as string[]).flatMap((lotId) => {
        const later = state.vouchers.filter((x) => x.type === 'PHYSICAL' && x.status === 'POSTED' && x.at > at && x.lines.some((l) => l.sviLotId === lotId)).at(-1);
        return later ? [{ lotId, refno: later.refno, at: later.at }] : [];
      });
    }
    if (sql.includes('JOIN stock.stock_lot slt')) {
      bookReads.push(times[0]);
      return [[BIRD, LIVE], [MEAT, CUT]].map(([i, g]) => ({ sbl_lot_id: LOTS[i], sbl_item_id: i, sbl_godown_id: g, sbl_bucket: 'SALEABLE', sbl_base_uom_id: KG, sbl_on_hand_qty: book(i, g, times[0]) }));
    }
    if (sql.includes('op.pending_qty, op.pending_base')) return o.pending ? [{ godown_id: CUT, item_id: MEAT, lot_id: LOTS[MEAT], bucket: 'SALEABLE', pending_qty: new Prisma.Decimal(o.pending), pending_base: new Prisma.Decimal(o.pending), unit_name: 'Kg' }] : [];
    if (sql.includes('MAX(svh_slno)') || sql.includes('next_slno')) return [{ next_slno: BigInt(state.vouchers.length + 1) }];
    throw new Error(`unscripted read: ${sql.trim().slice(0, 300)}`);
  };
  const stockVoucher = {
    create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
      if (state.vouchers.some((x) => x.id === data.svhId)) throw new Error('duplicate key');
      const made: Voucher = { id: data.svhId as string, type: 'PHYSICAL', refno: `PHY${String(state.vouchers.length + 1).padStart(4, '0')}`, docDate: (data.svhDocDate as Date).toISOString().slice(0, 10), at: data.svhDocDatetime as Date, shift: (data.svhCountShift as number) ?? null, status: 'POSTED', device: 'S', lines: [] };
      state.vouchers.push(made);
      return { svhId: made.id, svhAccYear: '2026-2027', svhRefno: made.refno };
    }),
    update: jest.fn(),
    findUnique: jest.fn(),
  };
  const client = {
    $queryRaw: jest.fn(read),
    $executeRaw: jest.fn(async () => 1),
    stockVoucher,
    stockVoucherItem: { createMany: jest.fn(async ({ data }: { data: Array<Record<string, unknown>> }) => void state.vouchers.at(-1)!.lines.push(...data)), findMany: jest.fn(async () => []) },
    stockReasonMaster: { findMany: jest.fn(async () => []) },
    deviceMaster: { findFirst: jest.fn(async () => ({ devCode: 'D14', devIsActive: true, devIsBlocked: false, devBlockReason: null })) },
  };
  const prisma = {
    ...client,
    $transaction: jest.fn(async (work: (tx: unknown) => unknown) => {
      const before = { moves: [...state.moves], vouchers: [...state.vouchers] };
      try {
        return await work(client);
      } catch (e) {
        Object.assign(state, before);
        throw e;
      }
    }),
  };
  const context = { getUserId: () => (o.userId === undefined ? id(9) : o.userId) };
  const engine = {
    post: jest.fn(async () => {
      const v = state.vouchers.at(-1)!;
      let rowsPosted = 0;
      for (const l of v.lines) {
        const diff = (l.sviCountedQty as Prisma.Decimal).minus(l.sviBookQty as Prisma.Decimal);
        if (diff.isZero()) continue;
        rowsPosted += 1;
        state.moves.push({ item: l.sviItemId as string, godown: l.sviGodownId as string, qty: diff.toNumber(), at: v.at });
      }
      return { rowsPosted, status: 'POSTED' };
    }),
  };
  const vouchers = new StockVoucherService(prisma as never, { logDocumentRevision: jest.fn(async () => ({ revNo: 1 })), logEntityChange: jest.fn() } as never, context as never, engine as never, {} as never);
  // what is not under test here: the document read, the locks, the preflight (own specs), the status log
  const inner = vouchers as unknown as Record<string, (...a: unknown[]) => unknown>;
  const stub = (name: string, value?: unknown) => (jest.spyOn(inner, name) as unknown as jest.Mock).mockResolvedValue(value);
  const preflight = stub('assertPostable');
  stub('lockForPreflight');
  stub('logStatusChange');
  stub('logRevision');
  stub('loadRefno', 'PHY');
  jest.spyOn(vouchers, 'getById').mockImplementation((async (_r: unknown, svhId: string) => {
    const v = state.vouchers.find((x) => x.id === svhId)!;
    const n = (x: unknown) => (x === null || x === undefined ? null : Number(x));
    return {
      header: { svhId, companyId: CO, branchId: BR, countShift: v.shift },
      lines: v.lines.map((l) => ({
        itemId: l.sviItemId, itemName: NAME[l.sviItemId as string], shelfQty: n(l.sviShelfQty), countedQty: n(l.sviCountedQty), count: l.sviCount ?? null,
        physicalQty: new Prisma.Decimal(l.sviBookQty as never).plus(l.sviUndeliveredQty as never).toNumber(),
        diffQty: new Prisma.Decimal(l.sviCountedQty as never).minus(l.sviBookQty as never).toNumber(),
      })),
    };
  }) as never);
  // Stock Adjustment as the engine sees it: a DAMAGE voucher under the id it was given, out at the time it was given
  const adjustments = {
    save: jest.fn(async (body: { header: { docDate: string; fromGodownId: string }; lines: Array<{ itemId: string; baseQty: number }> }, how: { newSvhId: string; docTime: Date }) => {
      const [l] = body.lines;
      state.vouchers.push({ id: how.newSvhId, type: 'DAMAGE', refno: `DMG${state.vouchers.length + 1}`, docDate: body.header.docDate, at: how.docTime, shift: null, status: 'POSTED', device: 'S', lines: [] });
      state.moves.push({ item: l.itemId, godown: body.header.fromGodownId, qty: -l.baseQty, at: how.docTime });
    }),
  };
  const gateway = { lastArrivals: jest.fn(async (_c: unknown, _s: unknown, birds: string[]) => new Map(o.perCount === null ? [] : birds.map((b) => [b, { perCount: new Prisma.Decimal(o.perCount ?? 2.066) }]))) };
  const txnDate = { checkDocDate: jest.fn(async () => o.dateErrors ?? []) };
  const service = new MobileMeatCountService(prisma as never, context as never, new MeatSheetService(prisma as never, gateway as never), vouchers, adjustments as never, txnDate as never);
  /** Send at `sent` a count taken at `taken`, both on the server's clock; the phone's clock is `wrong` minutes ahead. */
  const send = (dto: Partial<MobileMeatCountSaveDto>, taken: Date, sent: Date = taken, wrong = 0) => {
    state.now = sent;
    jest.setSystemTime(sent);
    const phone = (d: Date) => new Date(d.getTime() + wrong * 60_000).toISOString();
    return service.save({ deviceUid: 'S', clientUuid: COUNT, companyId: CO, branchId: BR, docDate: '2026-12-24', countShift: 1, godownId: CUT, lines: [], ...dto, entryAt: phone(taken), sentAt: phone(sent) } as MobileMeatCountSaveDto);
  };
  return { service, state, send, stockVoucher, engine, preflight, adjustments, bookReads, book, prisma, txnDate };
}

const BIRDS = { godownId: LIVE, lines: [{ itemId: BIRD, birds: 450, kg: null, weighed: false }], dead: [{ clientUuid: DEAD, itemId: BIRD, birds: 3, kg: null }] };
const MEATS = { clientUuid: COUNT2, godownId: CUT, lines: [{ itemId: MEAT, birds: null, kg: 106.75, weighed: true }] };
const refusal = async (p: Promise<unknown>) => {
  const e = (await p.then(() => { throw new Error('was not refused'); }, (x: unknown) => x)) as HttpException;
  if (typeof e.getStatus !== 'function') throw e;
  return { status: e.getStatus(), errors: (e.getResponse() as { errors: Array<{ code: string; field: string; params?: object; rule?: string }> }).errors };
};

beforeEach(() => jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] }));
afterEach(() => jest.useRealTimers());

describe('the worked example, 24-12 at 1:42 PM', () => {
  it('birds: 3 dead written off first, then 450 of 452 birds: 4.132 kg short', async () => {
    const s = shop();
    // 455 birds x 2.066
    expect(s.book(BIRD, LIVE).toNumber()).toBe(940.03);
    const r = await s.send(BIRDS, T('13:42'));
    expect(r).toEqual({
      clientUuid: COUNT, refno: 'PHY0002', countShift: 1, countedAt: expect.stringContaining('2026-12-24T13:42:00'), deadRefnos: ['DMG1'],
      lines: [{ itemId: BIRD, itemName: 'Broiler live', birds: 450, countedKg: 929.7, bookKg: 933.832, diffKg: -4.132, diffBirds: -2 }],
    });
    expect(s.book(BIRD, LIVE).toNumber()).toBe(929.7);
    const [body, how] = s.adjustments.save.mock.calls[0] as unknown as [{ header: object; lines: object[] }, { newSvhId: string; docTime: Date; birds: Map<number, number> }];
    expect(body.header).toMatchObject({ voucherType: 'DAMAGE', fromGodownId: LIVE, reasonId: id(61), docDate: '2026-12-24', post: true });
    expect(body.lines).toEqual([expect.objectContaining({ itemId: BIRD, qty: 6.198, baseQty: 6.198, lotId: LOTS[BIRD], uomId: KG, bucket: 'SALEABLE' })]);
    expect(how).toMatchObject({ newSvhId: DEAD, docTime: T('13:42') });
    expect(how.birds.get(1)).toBe(3);
  });

  it('meat: the 1.500 kg billed at 1:50 PM, before the count arrived, is not missing meat: 6.700 kg short', async () => {
    const s = shop();
    s.state.moves.push({ item: MEAT, godown: CUT, qty: -1.5, at: T('13:50') });
    expect(s.book(MEAT, CUT).toNumber()).toBe(111.95);
    const r = await s.send(MEATS, T('13:42'), T('13:55'));
    expect(r.lines).toEqual([{ itemId: MEAT, itemName: 'Chicken', birds: null, countedKg: 106.75, bookKg: 113.45, diffKg: -6.7, diffBirds: null }]);
    // the bill stays a sale: counted less what was sold since
    expect(s.book(MEAT, CUT).toNumber()).toBe(105.25);
    expect(s.bookReads).toEqual([T('13:42')]);
    // the preflight at posting reads the same figure, not the stock now
    expect(s.preflight.mock.calls[0].at(-1)).toBe(true);
  });

  it('stored: the shift, its own time, no sync date, the birds on the line', async () => {
    const s = shop();
    await s.send(BIRDS, T('13:42'), T('13:55'));
    const { data } = s.stockVoucher.create.mock.calls[0][0];
    expect(data).toMatchObject({ svhId: COUNT, svhCountShift: 1, svhDocDatetime: T('13:42') });
    expect((data as { svhSyncDate?: unknown }).svhSyncDate ?? null).toBeNull();
    expect((data.svhDocDate as Date).toISOString().slice(0, 10)).toBe('2026-12-24');
    expect(s.state.vouchers[1].lines[0]).toMatchObject({ sviCount: 450, sviLineNo: 1, sviLotId: LOTS[BIRD] });
  });
});

describe('the time of the count', () => {
  it.each([
    ['three hours late', 180, 0],
    ['with the phone clock 40 minutes fast', 13, 40],
    ['with the phone clock 40 minutes slow', 13, -40],
  ])('%s: the same answer', async (_w, late, wrong) => {
    const s = shop();
    s.state.moves.push({ item: MEAT, godown: CUT, qty: -1.5, at: T('13:50') });
    const r = await s.send(MEATS, T('13:42'), new Date(T('13:42').getTime() + late * 60_000), wrong);
    expect(r.lines[0]).toMatchObject({ bookKg: 113.45, diffKg: -6.7 });
    expect(s.stockVoucher.create.mock.calls[0][0].data.svhDocDatetime).toEqual(T('13:42'));
  });

  it('at 1 AM it gets the day before, whatever day the phone says', async () => {
    const s = shop();
    await s.send({ ...MEATS, countShift: 2, docDate: '2026-12-25' }, ist('2026-12-25', '01:00'));
    expect((s.stockVoucher.create.mock.calls[0][0].data.svhDocDate as Date).toISOString().slice(0, 10)).toBe('2026-12-24');
    expect(s.txnDate.checkDocDate).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ docDate: '2026-12-24', kind: 'MOBILE', noTill: true, mode: 'NEW' }));
  });

  it('a cleaning typed after the count: over and short now, right again at the next count', async () => {
    const s = shop();
    // 20 birds were cleaned at 1:30 but typed at 2:00 without a time of their own
    const first = await s.send({ ...BIRDS, dead: null, lines: [{ itemId: BIRD, birds: 435, kg: null, weighed: false }] }, T('13:42'));
    expect(first.lines[0].diffBirds).toBe(-20);
    s.state.moves.push({ item: BIRD, godown: LIVE, qty: -41.32, at: T('14:00') });
    const next = await s.send({ ...BIRDS, clientUuid: COUNT2, countShift: 2, dead: null, lines: [{ itemId: BIRD, birds: 435, kg: null, weighed: false }] }, T('22:00'));
    expect(next.lines[0].diffBirds).toBe(20);
    expect(s.book(BIRD, LIVE).toNumber()).toBe(898.71);
  });

  it('the same cleaning with its own time (1:30) before the count is in its book: nothing is short', async () => {
    const s = shop();
    s.state.moves.push({ item: BIRD, godown: LIVE, qty: -41.32, at: T('13:30') });
    const r = await s.send({ ...BIRDS, dead: null, lines: [{ itemId: BIRD, birds: 435, kg: null, weighed: false }] }, T('13:42'));
    expect(r.lines[0]).toMatchObject({ diffKg: 0, diffBirds: 0 });
  });

  it('a later count of the same item and godown: every covered entry is named, nothing is stored, the rest goes under the same id', async () => {
    // the birds stand in both godowns, the meat in Cutting only; the birds there were counted again at 1:50
    const s = shop({ extraLots: [{ itemId: BIRD, godownId: CUT, lotId: LOTS[BIRD], baseUomId: KG }] });
    s.state.vouchers.push({ id: id(80), type: 'PHYSICAL', refno: 'PHY0001', docDate: '2026-12-24', at: T('13:50'), shift: 1, status: 'POSTED', device: 'other', lines: [{ sviLotId: LOTS[BIRD] }] });
    const all = { godownId: CUT, lines: [...MEATS.lines, { itemId: BIRD, birds: 5, kg: null }], dead: [{ clientUuid: DEAD, itemId: BIRD, birds: 1, kg: null }] };
    const no = await refusal(s.send(all, T('13:42'), T('14:30')));
    const same = {
      code: 'MEAT_COUNT_COUNTED_LATER', itemId: BIRD, itemName: 'Broiler live', godownId: CUT, godownName: 'Cutting', laterRefno: 'PHY0001',
      laterCountedAt: expect.stringContaining('2026-12-24T13:50:00'), params: { item: 'Broiler live', godown: 'Cutting', refno: 'PHY0001', time: '13:50' }, message: expect.any(String),
    };
    expect(no).toEqual({ status: 409, errors: [{ ...same, field: 'lines.1', kind: 'COUNT', index: 1 }, { ...same, field: 'dead.0', kind: 'DEAD', index: 0 }] });
    expect(s.state.vouchers).toHaveLength(1);
    expect(s.adjustments.save).not.toHaveBeenCalled();
    const rest = await s.send({ ...all, lines: MEATS.lines, dead: [] }, T('13:42'), T('14:35'));
    expect(rest).toMatchObject({ clientUuid: COUNT, lines: [{ itemId: MEAT, bookKg: 113.45, diffKg: -6.7 }], deadRefnos: [] });
  });
});

describe('saving', () => {
  it('a resend answers only who may see the stock, only what this phone wrote, and only while it stands', async () => {
    const s = shop();
    await s.send(BIRDS, T('13:42'));
    const [dead, count] = s.state.vouchers;
    // the office cancelled the dead birds only
    dead.status = 'CANCELLED';
    await expect(s.send(BIRDS, T('13:42'))).resolves.toMatchObject({ refno: 'PHY0002', deadRefnos: [] });
    count.status = 'CANCELLED';
    expect(await refusal(s.send(BIRDS, T('13:42')))).toEqual({ status: 409, errors: [{ code: 'MEAT_COUNT_CANCELLED', field: 'clientUuid', message: expect.any(String), params: { refno: 'PHY0002' } }] });
    count.status = dead.status = 'POSTED';
    // written by another phone or on the desktop, or an ordinary Physical Stock sheet
    count.device = 'desktop';
    expect((await refusal(s.send(BIRDS, T('13:42')))).errors[0].code).toBe('MOBILE_CLIENT_UUID_REUSED');
    count.device = 'S';
    count.shift = null;
    expect((await refusal(s.send(BIRDS, T('13:42')))).errors[0].code).toBe('MOBILE_CLIENT_UUID_REUSED');
    expect(s.state.vouchers).toHaveLength(2);
  });

  it('a resend without View, or for a branch that is not the company\'s, gets no answer', async () => {
    const o: Parameters<typeof shop>[0] = {};
    const s = shop(o);
    await s.send(BIRDS, T('13:42'));
    o.rights = { 45: { ...ALL, um_can_view: false } };
    expect(await refusal(s.send(BIRDS, T('13:42')))).toMatchObject({ status: 403, errors: [{ code: 'PHY_RIGHT_VIEW' }] });
    o.rights = undefined;
    o.branches = [];
    expect((await refusal(s.send(BIRDS, T('13:42')))).errors[0].code).toMatch(/^MOBILE_BRANCH_/);
  });

  it('sent again: one count, one write-off, the same answer, also from a phone that is blocked since', async () => {
    const s = shop();
    const first = await s.send(BIRDS, T('13:42'));
    const again = await s.send(BIRDS, T('13:42'), T('15:00'));
    expect(again).toEqual(first);
    expect(s.state.vouchers.map((v) => v.type)).toEqual(['DAMAGE', 'PHYSICAL']);
    expect(s.engine.post).toHaveBeenCalledTimes(1);
    expect(s.adjustments.save).toHaveBeenCalledTimes(1);
  });

  it('two copies at the same moment: the second finds the first behind the lock', async () => {
    const s = shop();
    const a = await s.send(BIRDS, T('13:42'));
    // the early look misses it, the look inside the transaction finds it
    const spy = jest.spyOn(s.service as never as { answered: () => Promise<unknown> }, 'answered').mockResolvedValueOnce(null);
    await expect(s.send(BIRDS, T('13:42'))).resolves.toEqual(a);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(s.state.vouchers).toHaveLength(2);
  });

  it('an id that is already another paper is refused', async () => {
    const s = shop();
    await s.send(BIRDS, T('13:42'));
    expect((await refusal(s.send({ ...MEATS, clientUuid: DEAD }, T('13:42')))).errors[0].code).toBe('MOBILE_CLIENT_UUID_REUSED');
    expect((await refusal(s.send({ ...BIRDS, clientUuid: COUNT2 }, T('13:42')))).errors[0].code).toBe('MOBILE_CLIENT_UUID_REUSED');
    expect((await refusal(s.send({ ...BIRDS, clientUuid: id(70), dead: [{ clientUuid: id(70), itemId: BIRD, birds: 1 }] }, T('13:42')))).errors[0].code).toBe('MOBILE_CLIENT_UUID_REUSED');
  });

  it('the count is refused after the dead birds were written: neither stays, and the resend saves both', async () => {
    const s = shop();
    s.engine.post.mockRejectedValueOnce(new Error('the count did not post'));
    await expect(s.send(BIRDS, T('13:42'))).rejects.toThrow('did not post');
    expect(s.state.vouchers).toEqual([]);
    expect(s.book(BIRD, LIVE).toNumber()).toBe(940.03);
    await expect(s.send(BIRDS, T('13:42'), T('14:10'))).resolves.toMatchObject({ lines: [{ diffKg: -4.132 }], deadRefnos: [expect.any(String)] });
  });

  it('a second count of the same shift measures only what is new', async () => {
    const s = shop();
    await s.send(BIRDS, T('13:42'));
    const r = await s.send({ ...BIRDS, clientUuid: COUNT2, dead: null, lines: [{ itemId: BIRD, birds: 449, kg: null, weighed: false }] }, T('13:50'));
    expect(r.lines[0]).toMatchObject({ bookKg: 929.7, diffKg: -2.066, diffBirds: -1 });
  });

  it('exactly right: posted, no stock moved; more than the book: excess', async () => {
    const s = shop();
    const n = s.state.moves.length;
    const r = await s.send({ ...MEATS, lines: [{ itemId: MEAT, birds: null, kg: 113.45, weighed: true }] }, T('13:42'));
    expect(r).toMatchObject({ refno: 'PHY0001', lines: [{ diffKg: 0 }] });
    expect(s.state.moves).toHaveLength(n);
    const over = await s.send({ ...MEATS, clientUuid: id(44), lines: [{ itemId: MEAT, birds: null, kg: 114, weighed: true }] }, T('13:43'));
    expect(over.lines[0].diffKg).toBe(0.55);
  });

  it('two godowns are two counts, each against its own stock', async () => {
    const s = shop();
    expect((await s.send(BIRDS, T('13:42'))).lines).toHaveLength(1);
    expect((await s.send(MEATS, T('13:43'))).lines[0]).toMatchObject({ bookKg: 113.45, diffKg: -6.7 });
  });

  it('meat a customer paid for and did not take yet is not extra', async () => {
    const s = shop({ pending: 2 });
    const r = await s.send({ ...MEATS, lines: [{ itemId: MEAT, birds: null, kg: 115.45, weighed: true }] }, T('13:42'));
    expect(r.lines[0]).toMatchObject({ countedKg: 115.45, bookKg: 115.45, diffKg: 0 });
  });

  it('only dead birds: a write-off, no count', async () => {
    const s = shop();
    const send = () => s.send({ ...BIRDS, lines: [{ itemId: BIRD, birds: null, kg: null }] }, T('13:42'));
    const r = await send();
    expect(r).toEqual({ clientUuid: COUNT, refno: null, countShift: 1, countedAt: expect.any(String), lines: [], deadRefnos: ['DMG1'] });
    expect(await send()).toEqual(r);
    expect(s.engine.post).not.toHaveBeenCalled();
  });

  it('none left is a count of 0; an empty box is not', async () => {
    const s = shop();
    const r = await s.send({ ...BIRDS, dead: null, lines: [{ itemId: BIRD, birds: 0, kg: null }, { itemId: MEAT, birds: null, kg: null }] }, T('13:42'));
    expect(r.lines).toEqual([expect.objectContaining({ countedKg: 0, diffKg: -940.03, diffBirds: -455 })]);
  });
});

describe('refusals write nothing', () => {
  const weighed = { ...BIRDS, dead: null, lines: [{ itemId: BIRD, birds: 450, kg: 450, weighed: true }] };
  it.each<[string, Parameters<typeof shop>[0], Partial<MobileMeatCountSaveDto>, number, object]>([
    ['nothing typed', {}, { lines: [{ itemId: BIRD, birds: null, kg: null }], godownId: LIVE }, 422, { code: 'MEAT_COUNT_NOTHING', field: 'lines' }],
    ['never received there', {}, { ...MEATS, godownId: LIVE }, 422, { code: 'MEAT_COUNT_NO_STOCK', field: 'lines.0', params: { item: 'Chicken', godown: 'Live' } }],
    ['two batches', { extraLots: [{ itemId: MEAT, godownId: CUT, lotId: id(59), baseUomId: KG }] }, MEATS, 422, { code: 'MEAT_COUNT_MANY_LOTS', params: { item: 'Chicken', godown: 'Cutting' } }],
    ['not a meat item', {}, { ...MEATS, lines: [{ itemId: RICE, birds: null, kg: 5 }] }, 422, { code: 'MEAT_COUNT_NOT_MEAT', params: { item: 'Rice' } }],
    ['dead "birds" of the meat', {}, { ...MEATS, dead: [{ clientUuid: DEAD, itemId: MEAT, birds: 1 }] }, 422, { code: 'MEAT_COUNT_NOT_MEAT', field: 'dead.0' }],
    ['meat with birds but no kg', {}, { ...MEATS, lines: [{ itemId: MEAT, birds: 5, kg: null }], dead: [] }, 422, { code: 'MEAT_COUNT_KG_REQUIRED', rule: 'MEAT', field: 'lines.0.kg', params: { item: 'Chicken' } }],
    ['no View on 45', { rights: { 45: { ...ALL, um_can_view: false } } }, BIRDS, 403, { code: 'PHY_RIGHT_VIEW' }],
    ['no receipt yet', { perCount: null }, { ...BIRDS, dead: null }, 422, { code: 'MEAT_COUNT_KG_REQUIRED', field: 'lines.0.kg' }],
    ['kg a bird, asked', {}, weighed, 409, { code: 'MEAT_COUNT_KG_OUTSIDE', confirmable: true, params: { item: 'Broiler live', kg: '1.000', limits: '1.500 to 3.000' } }],
    ['kg a bird, refused', { check: 'REFUSE' }, { ...weighed, confirmKgPerBird: true }, 422, { code: 'MEAT_COUNT_KG_OUTSIDE', rule: 'REFUSE' }],
    ['a godown that is gone', { godown: false }, BIRDS, 422, { code: 'MOBILE_GODOWN_INVALID' }],
    ['a day too old', { dateErrors: [{ code: 'TXN_MOBILE_DATE_TOO_OLD', field: 'docDate', message: 'm' }] }, BIRDS, 422, { code: 'TXN_MOBILE_DATE_TOO_OLD' }],
    ['no Create on 45', { rights: { 45: { ...ALL, um_can_create: false } } }, BIRDS, 403, { code: 'PHY_RIGHT_CREATE' }],
    ['no Post on 45', { rights: { 45: { ...ALL, um_can_post: false } } }, BIRDS, 403, { code: 'PHY_RIGHT_POST' }],
    ['no Create on 264 with dead birds', { rights: { 264: { ...ALL, um_can_create: false } } }, BIRDS, 403, { code: 'ADJ_RIGHT_CREATE' }],
    ['no Post on 264 with dead birds', { rights: { 264: { ...ALL, um_can_post: false } } }, BIRDS, 403, { code: 'ADJ_RIGHT_POST' }],
  ])('%s', async (_w, o, dto, status, error) => {
    const s = shop(o);
    expect(await refusal(s.send(dto, T('13:42')))).toMatchObject({ status, errors: [error] });
    expect(s.state.vouchers).toEqual([]);
  });

  it('no right on 264 does not stop a count without dead birds; the kg question can be answered', async () => {
    await expect(shop({ rights: { 264: {} } }).send({ ...BIRDS, dead: null }, T('13:42'))).resolves.toMatchObject({ refno: 'PHY0001' });
    await expect(shop().send({ ...weighed, confirmKgPerBird: true }, T('13:42'))).resolves.toMatchObject({ lines: [{ countedKg: 450 }] });
    // worked out from the receipt, not weighed: never asked
    await expect(shop({ perCount: 1.2 }).send({ ...BIRDS, dead: null }, T('13:42'))).resolves.toMatchObject({ lines: [{ countedKg: 540 }] });
  });

  describe("the engine's refusals never tell the stock", () => {
    const figure = '933.832';
    const http = (code: string, status: number) => new HttpException({ success: false, message: `holds ${figure}`, errors: [{ field: 'lines.0', code, message: `takes 940 but this godown holds ${figure}`, params: { have: figure } }] }, status);
    const raised = (code: string, message: string) => Object.assign(new Error(`Raw query failed: ${message}`), { code: 'P2010', meta: { code, message } });
    const whole = async (p: Promise<unknown>) => {
      const e = (await p.then(() => { throw new Error('was not refused'); }, (x: unknown) => x)) as HttpException;
      return { status: e.getStatus(), body: e.getResponse() as { errors: Array<{ code: string }> }, text: `${e.message} ${JSON.stringify(e)} ${JSON.stringify(e.getResponse())}` };
    };
    let log: jest.SpyInstance;
    beforeEach(() => { log = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined); });
    afterEach(() => log.mockRestore());

    it.each([
      ['the check of Stock Adjustment', http('STOCK_INSUFFICIENT_STOCK', 422)],
      ['the posting', http('STOCK_NEGATIVE_BLOCKED', 409)],
    ])('more dead birds than the stock, refused by %s', async (_w, e) => {
      const s = shop();
      s.adjustments.save.mockRejectedValueOnce(e);
      const r = await whole(s.send({ ...BIRDS, dead: [{ clientUuid: DEAD, itemId: BIRD, birds: 455, kg: null }] }, T('13:42')));
      expect(r).toMatchObject({ status: 422, body: { errors: [{ code: 'MEAT_COUNT_DEAD_ABOVE_STOCK', field: 'dead.0', params: { item: 'Broiler live', godown: 'Live' } }] } });
      expect(r.text).not.toContain(figure);
      expect(r.text).not.toMatch(/\d+\.\d+/);
      expect(s.state.vouchers).toEqual([]);
      // the office finds the figure in the log
      expect(log.mock.calls.flat().join()).toContain(figure);
    });

    it.each([
      ['a coded refusal', http('STOCK_NEGATIVE_BLOCKED', 409), 409, 'STOCK_NEGATIVE_BLOCKED'],
      ['one raised in the database', raised('23514', `check: stock ${figure} is short`), 422, expect.stringMatching(/^STOCK_/)],
      ['one without a code', new HttpException(`book was ${figure}`, 422), 422, expect.stringMatching(/^STOCK_/)],
    ])('the count itself: %s', async (_w, e, status, code) => {
      const s = shop();
      s.engine.post.mockRejectedValueOnce(e);
      const r = await whole(s.send(BIRDS, T('13:42')));
      expect(r).toMatchObject({ status, body: { errors: [{ code, field: 'lines' }] } });
      expect(r.text).not.toContain(figure);
      expect(s.state.vouchers).toEqual([]);
    });
  });

  it('no login', async () => {
    await expect(shop({ userId: null }).send(BIRDS, T('13:42'))).rejects.toBeInstanceOf(UnauthorizedException);
  });
});

describe('open', () => {
  it('lists what to count and holds no stock figure under any name', async () => {
    const s = shop();
    s.state.moves = [{ item: BIRD, godown: LIVE, qty: 987.654, at: T('10:00') }, { item: MEAT, godown: CUT, qty: 123.321, at: T('10:00') }];
    await s.send({ ...MEATS, lines: [{ itemId: MEAT, birds: null, kg: 111.222, weighed: true }] }, T('13:42'));
    const r = await s.service.open({ deviceUid: 'S' });
    expect(r).toEqual({
      company: { id: CO, name: 'Acme' }, branch: { id: BR, name: 'Main' }, branches: [], today: '2026-12-24', dayStart: '04:00', shift2Start: '13:30',
      accYear: '2026-2027', canSave: true, canSaveDead: true,
      godowns: [{ godownId: CUT, name: 'Cutting' }, { godownId: LIVE, name: 'Live' }],
      items: [
        { itemId: BIRD, itemName: 'Broiler live', kind: 'BIRD', minKg: 1.5, maxKg: 3, perCount: 2.066, godownIds: [LIVE], deadSince: [] },
        { itemId: MEAT, itemName: 'Chicken', kind: 'MEAT', minKg: null, maxKg: null, perCount: null, godownIds: [CUT], deadSince: [] },
      ],
      counts: [{ refno: 'PHY0001', countShift: 1, countedAt: expect.stringContaining('T13:42:00'), by: 'Ravi' }],
    });
    // neither the stock, nor the counted kg, nor the difference
    for (const figure of ['987.654', '123.321', '111.222', '12.099']) expect(JSON.stringify(r)).not.toContain(figure);
    // the read of the balance rows does not even ask for a quantity
    const reads = s.prisma.$queryRaw.mock.calls.map(([q]) => (q as unknown as string[]).join('?')).filter((q) => q.includes('stock_balance') && !q.includes('stock_lot'));
    expect(reads.length).toBeGreaterThan(0);
    for (const q of reads) expect(q).not.toMatch(/qty/);
  });

  it('View is needed; canSaveDead needs both menus; a login without a branch picks one', async () => {
    expect((await refusal(shop({ rights: { 45: {} } }).service.open({ deviceUid: 'S' }))).errors[0].code).toBe('PHY_RIGHT_VIEW');
    await expect(shop({ rights: { 264: {} } }).service.open({ deviceUid: 'S' })).resolves.toMatchObject({ canSave: true, canSaveDead: false });
    await expect(shop({ rights: { 45: { um_can_view: true } } }).service.open({ deviceUid: 'S' })).resolves.toMatchObject({ canSave: false, canSaveDead: false });
    const device = { devId: 'd', devCode: 'D', devCompanyId: null, devBranchId: null, devIsActive: true, devIsBlocked: false, devBlockReason: null };
    await expect(shop({ device }).service.open({ deviceUid: 'S' })).resolves.toEqual({ branch: null, branches: [{ id: BR, name: 'Main' }, { id: id(3), name: 'Second' }] });
  });
});

describe('the body', () => {
  const good = { deviceUid: 'S', clientUuid: COUNT, companyId: CO, branchId: BR, docDate: '2026-12-24', entryAt: '2026-12-24T13:42:00+05:30', sentAt: '2026-12-24T08:25:10.123Z', countShift: 1, ...BIRDS };
  const wrong = (over: object) => validateSync(plainToInstance(MobileMeatCountSaveDto, { ...good, ...over }), { whitelist: true, forbidNonWhitelisted: true }).map((e) => e.property);
  it.each([
    ['good', {}, []],
    ['dead null', { dead: null }, []],
    ['no entryAt', { entryAt: undefined }, ['entryAt']],
    ['a time without its offset', { sentAt: '2026-12-24T13:42:00' }, ['sentAt']],
    ['shift 3', { countShift: 3 }, ['countShift']],
    ['an item twice', { lines: [{ itemId: BIRD }, { itemId: BIRD }] }, ['lines']],
    ['grams of a gram', { lines: [{ itemId: BIRD, kg: 1.2345 }] }, ['lines']],
    ['half a bird', { lines: [{ itemId: BIRD, birds: 1.5 }] }, ['lines']],
    ['no dead bird', { dead: [{ clientUuid: DEAD, itemId: BIRD, birds: 0 }] }, ['dead']],
    ['a sync date', { syncDate: '2026-12-24' }, ['syncDate']],
  ])('%s', (_w, over, props) => expect(wrong(over)).toEqual(props));
});

describe('countShiftAt', () => {
  it.each([['04:00', 1], ['13:42', 1], ['20:44', 1], ['20:45', 2], ['23:30', 2], ['01:00', 2], ['03:59', 2]])('%s is count %i', (clock, n) => {
    expect(countShiftAt(T(clock), '04:00', '13:30')).toBe(n);
  });
});

describe('dead birds already entered (meat shop step 8b)', () => {
  const at = (clock: string, birds: number, n = 1) => ({ id: id(90 + n), itemId: BIRD, godownId: LIVE, birds, at: T(clock) });

  it('open shows them at their bird', async () => {
    const r = await shop({ dead: [at('11:40', 1)] }).service.open({ deviceUid: 'S' });
    expect((r as { items: object[] }).items).toMatchObject([
      { itemId: BIRD, deadSince: [{ id: id(91), godownId: LIVE, birds: 1, at: expect.stringContaining('2026-12-24T11:40:00') }] },
      { itemId: MEAT, deadSince: [] },
    ]);
  });

  it('asked per entry, nothing is written; yes saves it under the same id', async () => {
    const s = shop({ dead: [at('11:40', 1)] });
    expect(await refusal(s.send({ ...BIRDS, confirmDeadAgain: false }, T('13:42')))).toEqual({
      status: 409,
      errors: [{ field: 'dead.0', code: 'MEAT_COUNT_DEAD_ALREADY_ENTERED', confirmable: true, birds: 1, message: expect.stringContaining('1 dead bird is'), params: { item: 'Broiler live', birds: '1', time: '11:40 AM' } }],
    });
    expect(s.state.vouchers).toEqual([]);
    await expect(s.send({ ...BIRDS, confirmDeadAgain: true }, T('13:42'))).resolves.toMatchObject({ deadRefnos: ['DMG1'] });
  });

  it('several: added up, with the time of the last', async () => {
    const no = await refusal(shop({ dead: [at('11:40', 1), at('12:30', 2, 2)] }).send({ ...BIRDS, confirmDeadAgain: false }, T('13:42')));
    expect(no.errors[0]).toMatchObject({ birds: 3, params: { birds: '3', time: '12:30 PM' } });
  });

  it('app 1.1.0 does not send the key: saved as before, not asked', async () => {
    await expect(shop({ dead: [at('11:40', 1)] }).send(BIRDS, T('13:42'))).resolves.toMatchObject({ deadRefnos: ['DMG1'] });
  });

  it('no dead birds in the count, or none entered before: no question', async () => {
    await expect(shop({ dead: [at('11:40', 1)] }).send({ ...BIRDS, dead: [], confirmDeadAgain: false }, T('13:42'))).resolves.toMatchObject({ refno: 'PHY0001' });
    await expect(shop().send({ ...BIRDS, confirmDeadAgain: false }, T('13:42'))).resolves.toMatchObject({ refno: 'PHY0002' });
  });
});
