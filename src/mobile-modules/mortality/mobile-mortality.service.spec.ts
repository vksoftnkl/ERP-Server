import { HttpException, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { MobileMortalitySaveDto } from './dto/mobile-mortality.dto';
import { MobileMortalityService, type MobileMortalityOpen } from './mobile-mortality.service';

const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const [CO, BR, GD, BIRD, MEAT, LOT, KG, UUID, DEAD, DAMAGE, SPOILED, THEFT] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(id);
const D = (v: number) => new Prisma.Decimal(v);
const BODY = {
  deviceUid: 'S', clientUuid: UUID, companyId: CO, branchId: BR, docDate: '2026-12-24', entryAt: '2026-12-24T11:40:00+05:30', sentAt: '2026-12-24T12:10:00+05:30',
  itemId: BIRD, godownId: GD, birds: 2, kg: null, reasonId: DEAD, note: null,
};
const dto = (over: object = {}) => plainToInstance(MobileMortalitySaveDto, { ...BODY, ...over });
const reason = (srmId: string, code: string, allowedTxnTypes: string[], requireRemarks = false) => ({ srmId, code, name: code, allowedTxnTypes, requireRemarks });

interface Stored { type: string; status: string; device: string; itemId: string; birds: number | null; kg: number; at: Date }
function shop(o: { rights?: object; kind?: string; perCount?: number | null; check?: string; lots?: number; later?: boolean; stored?: Stored; saveError?: unknown; dates?: object[] } = {}) {
  const state = { stored: o.stored ?? null as Stored | null };
  const asked: string[] = [];
  const client = {
    $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...args: unknown[]) => {
      const q = Prisma.sql(strings, ...(args as never[]));
      const sql = q.sql;
      asked.push(sql);
      if (sql.includes('WHERE h.svh_id = ')) {
        const v = state.stored;
        return v ? [{ refno: 'DMG/1', at: v.at, status: v.status, mine: v.type === 'DAMAGE' && v.device === 'S', itemId: v.itemId, itemName: 'LIVE BROILER', birds: v.birds, kg: D(v.kg), reason: 'Dead birds' }] : [];
      }
      if (sql.includes('i.svi_count > 0')) return [{ id: UUID, refno: 'DMG/1', at: new Date('2026-12-24T06:10:00Z'), itemId: BIRD, itemName: 'LIVE BROILER', godownId: GD, birds: 1, kg: D(2.066), reason: 'Dead birds', note: null, by: 'Sathya' }];
      if (sql.includes('FROM fixed.device_master')) return [{ devId: 'dev-1', devCode: 'D14', devCompanyId: CO, devBranchId: BR, devIsActive: true, devIsBlocked: false, devBlockReason: null }];
      if (sql.includes('FROM public.user_menus')) return [o.rights ?? { um_can_create: true, um_can_post: true }];
      if (sql.includes('comp_name AS "company"')) return [{ id: BR, name: 'Main', companyId: CO, company: 'Acme' }];
      if (sql.includes('FROM public.companys')) return [{ compId: CO, compGstApplicable: true }];
      if (sql.includes('FROM public.branch_master')) return [{ brId: BR, preferred: true, isDefault: true }];
      if (sql.includes('FROM public.fiscal_years')) return [{ name: '2026-2027' }];
      if (sql.includes('fn_app_settings_effective')) return [{ v: '04:00', value: o.check ?? 'WARN' }];
      if (sql.includes("AT TIME ZONE 'Asia/Kolkata'") || sql.includes('now()')) {
        const at = (q.values.find((v) => v instanceof Date) as Date | undefined) ?? new Date();
        return [{ d: new Date(at.getTime() + 90 * 60_000).toISOString().slice(0, 10) }];
      }
      if (sql.includes('pg_advisory') || sql.includes('FOR UPDATE')) return [];
      if (sql.includes('FROM inventory.godown_locations')) return sql.includes('ORDER BY') ? [{ godownId: GD, name: 'SHOP' }] : [{ id: GD, name: 'SHOP' }];
      if (sql.includes('sbl_base_uom_id AS "baseUomId"')) return Array.from({ length: o.lots ?? 1 }, () => ({ itemId: BIRD, godownId: GD, lotId: LOT, baseUomId: KG }));
      if (sql.includes('AS "lotId", svh.svh_refno')) return o.later ? [{ lotId: LOT, refno: 'PHY/9', at: new Date('2026-12-24T08:12:00Z') }] : [];
      throw new Error(`unscripted read: ${sql.trim().slice(0, 200)}`);
    }),
  };
  const prisma = { ...client, $transaction: jest.fn(async (w: (t: unknown) => unknown) => w(client)) };
  const meat = {
    items: jest.fn(async () => [{ itemId: BIRD, itemName: 'LIVE BROILER', kind: o.kind ?? 'BIRD', minKg: 1.5, maxKg: 3 }]),
    perCounts: jest.fn(async (_s: unknown, _b: unknown) => new Map(o.perCount === null ? [] : [[BIRD, D(o.perCount ?? 2.066)]])),
    names: jest.fn(async () => new Map([[MEAT, 'BROILER MEAT']])),
  };
  const adjustments = {
    save: jest.fn(async (body: { lines: { itemId: string; baseQty: number }[] }, how: { docTime: Date; birds: Map<number, number> }) => {
      if (o.saveError) throw o.saveError;
      state.stored = { type: 'DAMAGE', status: 'POSTED', device: 'S', itemId: body.lines[0].itemId, birds: how.birds.get(1)!, kg: body.lines[0].baseQty, at: how.docTime };
    }),
  };
  const reasons = { pick: jest.fn(async () => [reason(THEFT, 'PILFERAGE', []), reason(DAMAGE, 'DAMAGE', ['DAMAGE'], true), reason(SPOILED, 'SPOILED', ['DAMAGE'], true), reason(DEAD, 'DEAD', ['DAMAGE'])]) };
  const txnDate = { checkDocDate: jest.fn(async (_t: unknown, _i: unknown) => o.dates ?? []) };
  const s = new MobileMortalityService(prisma as never, { getUserId: () => 'u' } as never, meat as never, adjustments as never, reasons as never, txnDate as never);
  return { s, state, adjustments, meat, txnDate, asked };
}
const errors = async (p: Promise<unknown>) => {
  const e = (await p.then(() => { throw new Error('was not refused'); }, (x: unknown) => x)) as HttpException;
  if (typeof e.getStatus !== 'function') throw e;
  return { status: e.getStatus(), errors: (e.getResponse() as { errors: { code: string; field: string }[] }).errors };
};

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'], now: new Date('2026-12-24T06:40:00Z') });
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

describe('MobileMortalityService', () => {
  it('open: the birds, the reasons for birds (Dead birds first) and today\'s entries; no stock figure', async () => {
    const r = (await shop().s.open({ deviceUid: 'S' })) as MobileMortalityOpen;
    expect(r).toMatchObject({ today: '2026-12-24', dayStart: '04:00', canSave: true, godowns: [{ godownId: GD }] });
    expect(r.items).toEqual([{ itemId: BIRD, itemName: 'LIVE BROILER', perCount: 2.066, minKg: 1.5, maxKg: 3, godownIds: [GD] }]);
    expect(r.reasons).toEqual([{ reasonId: DEAD, code: 'DEAD', name: 'DEAD', needsNote: false }, { reasonId: DAMAGE, code: 'DAMAGE', name: 'DAMAGE', needsNote: true }]);
    expect(r.entriesToday).toEqual([{ id: UUID, refno: 'DMG/1', at: '2026-12-24T11:40:00.000+05:30', itemId: BIRD, itemName: 'LIVE BROILER', godownId: GD, birds: 1, kg: 2.066, reason: 'Dead birds', note: null, by: 'Sathya' }]);
    expect((await errors(shop({ rights: { um_can_view: true } }).s.open({ deviceUid: 'S' }))).status).toBe(403);
  });

  it('one Damage write-off at the entry\'s own time, with the birds on the line; sent again it is not written twice', async () => {
    const w = shop();
    const first = await w.s.save(dto());
    expect(first).toEqual({ clientUuid: UUID, refno: 'DMG/1', at: '2026-12-24T11:40:00.000+05:30', itemId: BIRD, itemName: 'LIVE BROILER', birds: 2, kg: 4.132, reason: 'Dead birds' });
    expect(w.adjustments.save).toHaveBeenCalledWith(
      {
        header: { accYear: '2026-2027', companyId: CO, branchId: BR, deviceId: 'dev-1', docDate: '2026-12-24', post: true, voucherType: 'DAMAGE', fromGodownId: GD, reasonId: DEAD, remarks: null },
        lines: [{ lineNo: 1, itemId: BIRD, uomId: KG, baseUomId: KG, toBaseFactor: 1, qty: 4.132, baseQty: 4.132, godownId: GD, lotId: LOT, bucket: 'SALEABLE' }],
      },
      { tx: expect.anything(), newSvhId: UUID, docTime: new Date('2026-12-24T06:10:00Z'), birds: new Map([[1, 2]]) },
    );
    expect(w.meat.perCounts.mock.calls[0][0]).toMatchObject({ onDate: '2026-12-24', before: new Date('2026-12-24T06:10:00Z') });
    await expect(w.s.save(dto())).resolves.toEqual(first);
    expect(w.adjustments.save).toHaveBeenCalledTimes(1);
  });

  it('at 1 AM it is the day before, whatever day the phone says', async () => {
    jest.setSystemTime(new Date('2026-12-24T19:30:00Z'));
    const w = shop();
    await w.s.save(dto({ docDate: '2026-12-25', entryAt: '2026-12-25T01:00:00+05:30', sentAt: '2026-12-25T01:00:00+05:30' }));
    expect(w.txnDate.checkDocDate.mock.calls[0][1]).toMatchObject({ docDate: '2026-12-24', kind: 'MOBILE', noTill: true });
  });

  it('the kg the phone showed is not questioned; a typed one is, with the item\'s limits', async () => {
    await expect(shop({ perCount: 1.2 }).s.save(dto({ kg: 2.4 }))).resolves.toMatchObject({ kg: 2.4 });
    const typed = dto({ kg: 9 });
    expect(await errors(shop().s.save(typed))).toMatchObject({ status: 409, errors: [{ code: 'MEAT_COUNT_KG_OUTSIDE', field: 'kg', confirmable: true, params: { kg: '4.500' } }] });
    await expect(shop().s.save(dto({ kg: 9, confirmKgPerCount: true }))).resolves.toMatchObject({ kg: 9 });
    expect(await errors(shop({ check: 'REFUSE' }).s.save(dto({ kg: 9, confirmKgPerCount: true })))).toMatchObject({ status: 422, errors: [{ code: 'MEAT_COUNT_KG_OUTSIDE', rule: 'REFUSE' }] });
  });

  it.each<[string, Parameters<typeof shop>[0], object, number, object]>([
    ['no receipt yet', { perCount: null }, {}, 422, { code: 'MEAT_COUNT_KG_REQUIRED', field: 'kg' }],
    ['not a live bird now', { kind: 'MEAT' }, {}, 422, { code: 'MEAT_COUNT_NOT_MEAT', field: 'itemId' }],
    ['never in that godown', { lots: 0 }, {}, 422, { code: 'MEAT_COUNT_NO_STOCK', field: 'itemId' }],
    ['two batches', { lots: 2 }, {}, 422, { code: 'MEAT_COUNT_MANY_LOTS', field: 'itemId' }],
    ['counted later', { later: true }, {}, 409, { code: 'MEAT_COUNT_COUNTED_LATER', field: 'itemId', rule: 'MORTALITY', laterRefno: 'PHY/9' }],
    ['a reason of meat', {}, { reasonId: SPOILED, note: 'x' }, 422, { code: 'STOCK_REASON_NOT_FOUND', field: 'reasonId' }],
    ['a reason that needs a note', {}, { reasonId: DAMAGE, note: '  ' }, 422, { code: 'STOCK_REASON_REMARK_REQUIRED', field: 'note' }],
    ['a day too old', { dates: [{ code: 'TXN_MOBILE_DATE_TOO_OLD', field: 'docDate', message: 'm' }] }, {}, 422, { code: 'TXN_MOBILE_DATE_TOO_OLD' }],
    ['no Post', { rights: { um_can_create: true } }, {}, 403, { code: 'ADJ_RIGHT_POST' }],
  ])('refused, nothing written: %s', async (_n, o, body, status, error) => {
    const w = shop(o);
    expect(await errors(w.s.save(dto(body)))).toMatchObject({ status, errors: [error] });
    expect(w.adjustments.save).not.toHaveBeenCalled();
  });

  it('more dead than there are: said without the stock', async () => {
    const saveError = new HttpException({ success: false, message: 'holds 3.1', errors: [{ code: 'STOCK_INSUFFICIENT_STOCK', message: 'holds 3.1' }] }, 422);
    const r = await errors(shop({ saveError }).s.save(dto()));
    expect(r).toMatchObject({ status: 422, errors: [{ code: 'MEAT_COUNT_DEAD_ABOVE_STOCK', field: 'birds' }] });
    expect(JSON.stringify(r)).not.toContain('3.1');
  });

  it('an id of another paper, or an entry cancelled at the office since', async () => {
    const stored: Stored = { type: 'DAMAGE', status: 'POSTED', device: 'S', itemId: BIRD, birds: 2, kg: 4, at: new Date() };
    for (const other of [{ type: 'PHYSICAL' }, { device: 'T' }, { itemId: MEAT }, { birds: null }]) {
      expect(await errors(shop({ stored: { ...stored, ...other } }).s.save(dto()))).toMatchObject({ status: 409, errors: [{ code: 'MOBILE_CLIENT_UUID_REUSED' }] });
    }
    expect(await errors(shop({ stored: { ...stored, status: 'CANCELLED' } }).s.save(dto()))).toMatchObject({ status: 409, errors: [{ code: 'MEAT_COUNT_CANCELLED' }] });
  });

  it('the body: these keys and no others', () => {
    const bad = (over: object) => validateSync(dto(over), { whitelist: true, forbidNonWhitelisted: true }).map((e) => e.property);
    expect(bad({})).toEqual([]);
    expect(bad({ birds: 0 })).toEqual(['birds']);
    expect(bad({ sentAt: null })).toEqual(['sentAt']);
    expect(bad({ stock: 1 })).toEqual(['stock']);
  });
});
