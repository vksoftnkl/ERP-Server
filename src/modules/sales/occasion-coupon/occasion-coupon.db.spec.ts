import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma, PrismaClient } from '@prisma/client';
import type { RequestContextService } from '../../../common/request-context/request-context.service';
import type { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { CouponReportService } from '../../reports/coupon-report/coupon-report.service';
import { AppSettingValueService } from '../../settings/appSettings/app-setting-value.service';
import { CouponUseReader } from '../coupon/coupon-use.reader';
import { type CouponBillInput, CouponUseService } from '../coupon/coupon-use.service';
import { CouponService } from '../coupon/coupon.service';
import { LoyaltyLedgerService } from '../posting/loyalty-ledger.service';
import { PromotionSchemeService } from '../promotion-scheme/promotion-scheme.service';
import { CouponPersonalService } from '../quick-coupon/coupon-personal.service';
import type { WaOfferService } from '../../whatsapp/wa-offer.service';
import { WA_SETTING_DEFAULTS } from '../../whatsapp/wa-settings.service';
import { OccasionCouponController } from './occasion-coupon.controller';
import type { SaveOccasionSettingsDto } from './occasion-coupon.dto';
import { OccasionCouponService } from './occasion-coupon.service';
import type { OccasionDue, OccasionRow } from './occasion-coupon.types';

/**
 * Birthday and wedding coupons on the real tables: ZT companies are written in ONE transaction, worked on by the real
 * services, and rolled back. Nothing stays. Run by hand:
 *   OCCASION_COUPON_DB=1 npx jest occasion-coupon.db
 */
const describeDb = process.env.OCCASION_COUPON_DB === '1' ? describe : describe.skip;

let today = '2027-01-14';
jest.mock('../../txn-date/business-day', () => ({
  ...jest.requireActual<object>('../../txn-date/business-day'),
  businessTodayFor: async () => today,
}));

/** Set: the next code is drawn with these letters. */
let tail: string | null = null;
jest.mock('../coupon/utils/coupon.utils', () => {
  const real = jest.requireActual<{ randomTail: (n?: number) => string }>(
    '../coupon/utils/coupon.utils',
  );
  return {
    ...real,
    randomTail: (n?: number) => {
      const out = tail ?? real.randomTail(n);
      tail = null;
      return out;
    },
  };
});

class RollBack extends Error {}

interface Shop {
  comp: string;
  a: string;
  b: string;
}
type CustomerData = {
  born?: string | null;
  married?: string | null;
  branch?: string | null;
  shared?: boolean;
  agreed?: boolean;
  active?: boolean;
  deleted?: boolean;
  phone?: string | null;
  whatsapp?: string | null;
  created?: string;
};

describeDb('Birthday and wedding coupons on the database (rolled back)', () => {
  const root = new PrismaClient();
  let tx: Prisma.TransactionClient;
  let undo: () => void = () => undefined;
  let done: Promise<unknown>;
  const comps: string[] = [];
  const [user, noRight] = [randomUUID(), randomUUID()];
  let shop: Shop;
  let loginUser: string;
  let offline: boolean;
  let serial = 1000;
  let phoneNo = 40_000_000;
  const names = new Map<string, string>();

  let db: PrismaService;
  let service: OccasionCouponService;
  let personal: CouponPersonalService;
  let controller: OccasionCouponController;
  let coupons: CouponService;
  let uses: CouponUseService;
  let report: CouponReportService;

  // ─── writing the ZT data ──────────────────────────────────────────────────

  async function copyRow(table: string, change: Record<string, unknown>): Promise<void> {
    await tx.$executeRawUnsafe(
      `INSERT INTO ${table} SELECT (jsonb_populate_record(NULL::${table}, to_jsonb(x) || $1::jsonb)).* FROM (SELECT * FROM ${table} LIMIT 1) x`,
      JSON.stringify(change),
    );
  }

  async function newShop(): Promise<Shop> {
    const s = { comp: randomUUID(), a: randomUUID(), b: randomUUID() };
    comps.push(s.comp);
    await copyRow('public.companys', {
      comp_id: s.comp,
      comp_name: `ZT-OCC ${s.comp}`,
      comp_code: s.comp.slice(0, 8),
      comp_gstin_no: null,
      comp_is_active: true,
      comp_is_deleted: false,
    });
    for (const [id, name] of [
      [s.a, 'ZT A'],
      [s.b, 'ZT B'],
    ]) {
      await copyRow('public.branch_master', {
        br_id: id,
        br_comp_id: s.comp,
        br_name: name,
        br_code: id.slice(0, 8),
        br_is_default: false,
        br_is_deleted: false,
      });
    }
    return s;
  }

  async function customer(name: string, p: CustomerData = {}): Promise<string> {
    const id = randomUUID();
    names.set(id, name);
    await copyRow('accounts.acc_ledger_master', {
      led_id: id,
      led_name: `ZT ${id}`,
      led_tally_guid: null,
      led_tally_master_id: null,
      led_tally_name: null,
    });
    await copyRow('sales.customers', {
      cus_id: id,
      cus_name: `ZT ${name}`,
      cus_company_id: p.shared ? null : shop.comp,
      cus_branch_id: p.branch ?? null,
      cus_birth_date: p.born ?? null,
      cus_marriage_date: p.married ?? null,
      cus_wa_offers: p.agreed ?? false,
      cus_whatsapp_no: p.whatsapp ?? null,
      // a mobile of his own, unless the test says otherwise
      cus_phone1: p.phone === undefined ? `98${++phoneNo}` : p.phone,
      cus_phone2: null,
      cus_created_on: p.created ?? '2026-01-01T10:00:00+05:30',
      cus_is_active: p.active ?? true,
      cus_is_deleted: p.deleted ?? false,
    });
    return id;
  }

  const setBirthday = (id: string, born: string) =>
    tx.$executeRaw`UPDATE sales.customers SET cus_birth_date = ${born}::date WHERE cus_id = ${id}::uuid`;

  // ─── asking ───────────────────────────────────────────────────────────────

  const settings = (over: Partial<SaveOccasionSettingsDto> = {}): SaveOccasionSettingsDto => ({
    birthday: { amount: 100, minBill: 1000, daysBefore: 7, daysAfter: 7 },
    wedding: { amount: 100, minBill: 1000, daysBefore: 7, daysAfter: 7 },
    usedAt: 'ALL',
    ...over,
  });

  /** Only the ZT customers: the owner's shared customers belong to every company, this one too. */
  const mine = (d: OccasionDue): OccasionRow[] => d.rows.filter((r) => names.has(r.custId));
  const rowOf = async (custId: string, occasion = 'BIRTHDAY'): Promise<OccasionRow | undefined> =>
    (await service.due(null)).rows.find((r) => r.custId === custId && r.occasion === occasion);

  /** Look at the list, then give what it shows. */
  const give = async () => service.prepare((await service.due(null)).toGive.token);

  interface Made {
    cust: string;
    occasion: string;
    on_day: string;
    year: number;
    valid_from: string;
    upto: string;
    status: string;
    branch: string | null;
    batch: string;
    scope: string;
    amount: Prisma.Decimal;
  }
  const made = (custId?: string): Promise<Made[]> => tx.$queryRaw<Made[]>`
    SELECT n.lcp_cust_id AS cust, n.lcp_occasion AS occasion, n.lcp_occasion_on::text AS on_day,
           n.lcp_occasion_year::int AS year, n.lcp_valid_from::text AS valid_from, n.lcp_valid_upto::text AS upto,
           n.lcp_status AS status, n.lcp_branch_id::text AS branch, n.lcp_lcb_id::text AS batch,
           b.lcb_branch_scope AS scope, s.prs_disc_amt AS amount
      FROM sales.loyalty_coupon n
      JOIN sales.loyalty_coupon_batch b ON b.lcb_id = n.lcp_lcb_id
      JOIN sales.promotion_scheme p ON p.prm_coupon_batch_id = b.lcb_id
      JOIN sales.promotion_scheme_slab s ON s.prs_prm_id = p.prm_id
     WHERE n.lcp_comp_id = ${shop.comp}::uuid
       AND (${custId ?? null}::uuid IS NULL OR n.lcp_cust_id = ${custId ?? null}::uuid)
     ORDER BY n.lcp_occasion_on, n.lcp_occasion`;

  async function codesOf(call: Promise<unknown>): Promise<string[]> {
    const error = await call.then(
      () => new Error('expected a refusal'),
      (e: unknown) => e,
    );
    if (!(error instanceof HttpException)) throw error;
    return (error.getResponse() as { errors: { code: string }[] }).errors.map((e) => e.code);
  }

  function wire(): void {
    db = new Proxy(tx, {
      get: (t, key) =>
        key === '$transaction'
          ? (work: (c: Prisma.TransactionClient) => Promise<unknown>) => work(tx)
          : (t as unknown as Record<PropertyKey, unknown>)[key],
    }) as unknown as PrismaService;
    const ctx = {
      getUserId: () => loginUser,
      getUserType: () => 'ADMIN',
      getCompanyId: () => shop.comp,
      getBranchId: () => null,
      getWorkBranchId: () => shop.a,
      getDeviceId: () => null,
      getIpAddress: () => null,
    } as unknown as RequestContextService;
    const config = { get: () => offline } as unknown as ConfigService;
    const audit = new AuditLogService(db, ctx);
    const schemes = new PromotionSchemeService(db, audit, ctx);
    const values = new AppSettingValueService(db, audit, ctx);
    // Sending has its own live tests; here WhatsApp is not connected.
    const offers = {
      site: async () => ({
        block: { code: 'WA_NOT_ACTIVATED', text: '' },
        settings: WA_SETTING_DEFAULTS,
      }),
      views: async () => new Map(),
      missingRight: async () => null,
    } as unknown as WaOfferService;
    personal = new CouponPersonalService(db, schemes, values, audit, ctx, config, offers);
    service = new OccasionCouponService(db, personal, values, ctx, config, offers);
    controller = new OccasionCouponController(service, db, ctx);
    coupons = new CouponService(db, schemes, audit, ctx);
    uses = new CouponUseService(new CouponUseReader(), new LoyaltyLedgerService(db), config);
    report = new CouponReportService(db, ctx);
  }

  beforeAll(async () => {
    await new Promise<void>((ready, fail) => {
      done = root
        .$transaction(
          async (t) => {
            tx = t;
            await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`;
            shop = await newShop();
            for (const id of [user, noRight]) {
              await copyRow('public.user_master', {
                usr_id: id,
                usr_login_name: `ZT-${id.slice(0, 13)}`,
                usr_company_id: shop.comp,
                usr_branch_id: null,
              });
            }
            await tx.$executeRaw`
              INSERT INTO public.user_menus (um_user_id, um_menu_id, um_can_view, um_can_create, um_can_edit, um_created_by)
              SELECT ${user}::uuid, m, true, true, true, ${user}::uuid FROM unnest(ARRAY[329, 331]) m`;
            wire();
            const asked = new Promise<void>((r) => (undo = r));
            ready();
            await asked;
            throw new RollBack();
          },
          { timeout: 90_000, maxWait: 10_000 },
        )
        .catch((e: unknown) => {
          if (!(e instanceof RollBack)) fail(e instanceof Error ? e : new Error(String(e)));
        });
    });
  }, 60_000);

  beforeEach(async () => {
    today = '2027-01-14';
    loginUser = user;
    offline = false;
    shop = await newShop();
  });

  afterAll(async () => {
    undo();
    await done;
    const [left] = await root.$queryRaw<{ n: number }[]>`
      SELECT ((SELECT count(*) FROM public.companys WHERE comp_id = ANY(${comps}::uuid[]))
            + (SELECT count(*) FROM sales.loyalty_coupon WHERE lcp_comp_id = ANY(${comps}::uuid[]))
            + (SELECT count(*) FROM sales.customers WHERE cus_id = ANY(${[...names.keys()]}::uuid[])))::int AS n`;
    await root.$disconnect();
    expect(left.n).toBe(0);
  });

  it('window edges: 7 days ahead up to the day itself get a coupon, the days after are listed only', async () => {
    const tooFar = await customer('8 AHEAD', { born: '1990-01-22' });
    const first = await customer('7 AHEAD', {
      born: '1990-01-21',
      agreed: true,
      branch: shop.a,
      phone: '9843011223',
    });
    const onDay = await customer('TODAY', { born: '1990-01-14' });
    const dayAfter = await customer('1 GONE', { born: '1990-01-13' });
    const last = await customer('7 GONE', { born: '1990-01-07' });
    const gone = await customer('8 GONE', { born: '1990-01-06' });

    const before = await service.due(null);
    expect(mine(before).map((r) => [names.get(r.custId), r.status])).toEqual([
      ['7 AHEAD', 'NOT_MADE'],
      ['TODAY', 'NOT_MADE'],
      ['1 GONE', 'MISSED'],
      ['7 GONE', 'MISSED'],
    ]);
    expect(await give()).toMatchObject({ today, birthday: 2, wedding: 0, made: 2 });

    expect(await made(first)).toMatchObject([
      {
        occasion: 'BIRTHDAY',
        on_day: '2027-01-21',
        year: 2027,
        valid_from: '2027-01-14',
        upto: '2027-01-28',
        status: 'ISSUED',
        branch: shop.a,
        scope: 'ALL',
      },
    ]);
    expect(await made(onDay)).toMatchObject([{ on_day: '2027-01-14', upto: '2027-01-21' }]);
    for (const none of [tooFar, dayAfter, last, gone]) expect(await made(none)).toEqual([]);

    const due = await service.due(null);
    expect(mine(due)[0]).toEqual({
      couponId: expect.any(String),
      custId: first,
      name: 'ZT 7 AHEAD',
      mobile: '9843011223',
      occasion: 'BIRTHDAY',
      occasionOn: '2027-01-21',
      agreed: true,
      code: expect.stringMatching(/^BD100[12]-[A-HJKMNP-Z2-9]{4}$/),
      validUpto: '2027-01-28',
      status: 'GIVEN',
      statusText: 'Tell the code at the counter',
      canSend: false,
      waStatus: null,
    });
    expect(due.tiles).toMatchObject({
      toSend: 0,
      noPermission: 1,
      sentThisMonth: 0,
      usedThisMonth: 0,
    });
  });

  it('31 December and 1 January', async () => {
    today = '2026-12-28';
    const january = await customer('2 JAN', { born: '1990-01-02' });
    const december = await customer('30 DEC', { born: '1990-12-30' });
    await give();
    expect(await made(january)).toMatchObject([
      { on_day: '2027-01-02', year: 2027, upto: '2027-01-09' },
    ]);
    expect(await made(december)).toMatchObject([
      { on_day: '2026-12-30', year: 2026, upto: '2027-01-06' },
    ]);
    today = '2027-01-03';
    expect(await rowOf(december)).toMatchObject({ occasionOn: '2026-12-30', status: 'GIVEN' });
    expect(await give()).toMatchObject({ made: 0 });
    // the next year each gets one again
    today = '2027-12-28';
    expect(await give()).toMatchObject({ made: 2 });
    expect((await made(december)).map((m) => m.year)).toEqual([2026, 2027]);
  });

  it('born on 29 February: the 28th in a normal year, the 29th in a leap year', async () => {
    const leap = await customer('LEAP', { born: '1992-02-29' });
    today = '2027-02-21';
    await give();
    expect(await made(leap)).toMatchObject([{ on_day: '2027-02-28', upto: '2027-03-07' }]);
    today = '2028-02-21';
    expect(await give()).toMatchObject({ made: 0 });
    today = '2028-02-22';
    expect(await give()).toMatchObject({ made: 1 });
    expect((await made(leap))[1]).toMatchObject({ on_day: '2028-02-29', upto: '2028-03-07' });
  });

  it('both on one day: two coupons; prepare again makes nothing', async () => {
    const both = await customer('BOTH', { born: '1990-01-20', married: '2015-01-20' });
    expect(await give()).toMatchObject({ birthday: 1, wedding: 1, made: 2 });
    expect((await made(both)).map((m) => m.occasion)).toEqual(['BIRTHDAY', 'WEDDING']);
    expect(await give()).toMatchObject({ birthday: 0, wedding: 0, made: 0 });
    expect(await made(both)).toHaveLength(2);
    expect((await rowOf(both, 'WEDDING'))?.code).toMatch(/^WD1001-/);
  });

  it('never before the date itself, and no coupon on a day still to come in a later year', async () => {
    const tomorrow = await customer('WEDS TOMORROW', { married: '2027-01-15' });
    const later = await customer('WEDS 2028', { married: '2028-01-15' });
    await give();
    expect(await made(tomorrow)).toHaveLength(1);
    expect(await made(later)).toEqual([]);
  });

  it('no birthday on or before the day of birth; the wedding day itself counts', async () => {
    const baby = await customer('BABY', { born: '2027-01-14', married: '2027-01-14' });
    const unborn = await customer('UNBORN', { born: '2027-01-19' });
    expect(await give()).toMatchObject({ birthday: 0, wedding: 1 });
    expect((await made(baby)).map((m) => m.occasion)).toEqual(['WEDDING']);
    expect(await rowOf(unborn)).toBeUndefined();
    today = '2028-01-13';
    expect(await give()).toMatchObject({ birthday: 2, wedding: 1 });
  });

  it('gives exactly what was on the screen, or nothing', async () => {
    const c = await customer('SHOWN', { born: '1990-01-20', branch: shop.a });
    const { toGive } = await service.due(shop.b);
    expect(toGive).toEqual({
      token: expect.stringMatching(/^[0-9a-f]{64}$/),
      count: 1,
      birthday: { count: 1, amount: 100, minBill: 1000, daysAfter: 7 },
      wedding: { count: 0, amount: 100, minBill: 1000, daysAfter: 7 },
      usedAt: 'ALL',
    });
    // for the whole company, whatever branch the list shows
    expect((await service.due(null)).toGive).toEqual(toGive);
    const refused = async () => {
      expect(await codesOf(service.prepare(toGive.token))).toEqual(['OCC_CHANGED']);
      expect(await made()).toEqual([]);
    };

    // as many people, but others
    const swap = await customer('SWAP', { born: '1990-01-20' });
    const only = (id: string) =>
      tx.$executeRaw`UPDATE sales.customers SET cus_is_active = (cus_id = ${id}::uuid) WHERE cus_id = ANY(${[c, swap]}::uuid[])`;
    await only(swap);
    expect((await service.due(null)).toGive.count).toBe(1);
    await refused();
    await only(c);

    const part = { amount: 100, minBill: 1000, daysBefore: 7, daysAfter: 7 };
    for (const over of [
      { birthday: { ...part, amount: 101 } },
      { birthday: { ...part, minBill: 1001 } },
      { birthday: { ...part, daysAfter: 8 } },
      { usedAt: 'BRANCH' },
    ]) {
      await service.saveSettings(settings(over));
      await refused();
    }
    await service.saveSettings(settings());
    today = '2027-01-15';
    await refused();
    today = '2027-01-14';
    await setBirthday(c, '1990-01-19');
    await refused();
    await setBirthday(c, '1990-01-20');

    expect(await service.prepare(toGive.token)).toMatchObject({ made: 1 });
    // the same press again
    expect(await codesOf(service.prepare(toGive.token))).toEqual(['OCC_CHANGED']);
    expect(await made()).toHaveLength(1);
  });

  it('an amount above its min bill, as App Settings can store it: listed, not given', async () => {
    const c = await customer('WRONG SETTING', { born: '1990-01-20' });
    const minBill = async (value: string) => {
      await tx.$executeRaw`DELETE FROM public.app_setting_value WHERE asv_company_id = ${shop.comp}::uuid`;
      await tx.$executeRaw`
        INSERT INTO public.app_setting_value (asv_setting_key, asv_scope, asv_company_id, asv_value, asv_created_by)
        VALUES ('coupon.birthday_min_bill', 'COMPANY', ${shop.comp}::uuid, ${value}, 'ZT')`;
    };
    for (const low of ['99.99', '0']) {
      await minBill(low);
      expect(await rowOf(c)).toMatchObject({ status: 'NOT_MADE' });
      expect(await codesOf(give())).toEqual(['OCC_SETTING_WRONG']);
      expect(await made(c)).toEqual([]);
    }
    await minBill('100');
    expect(await give()).toMatchObject({ made: 1 });
  });

  it('an open coupon stays listed until its last day, also when the days were lowered', async () => {
    const c = await customer('LOWERED', { born: '1990-01-20', branch: shop.a });
    const days = (daysBefore: number, daysAfter: number) =>
      settings({ birthday: { amount: 100, minBill: 1000, daysBefore, daysAfter } });
    await service.saveSettings(days(7, 30));
    await give();
    await service.saveSettings(days(0, 0));
    // its day is still ahead, and then long gone
    for (today of ['2027-01-14', '2027-02-19']) {
      expect(await rowOf(c)).toMatchObject({ status: 'GIVEN', validUpto: '2027-02-19' });
    }
    expect((await service.due(null)).tiles.noPermission).toBe(1);
    expect(mine(await service.due(shop.b))).toEqual([]);
    today = '2027-02-20';
    expect(await rowOf(c)).toBeUndefined();
  });

  it('a shared customer with a branch of another company is one of no branch', async () => {
    const theirs = shop;
    shop = await newShop();
    const c = await customer('FOREIGN', { born: '1990-01-20', shared: true, branch: theirs.a });
    await customer('NO DATE', { shared: true, branch: theirs.a });
    const noDate = (await service.due(null)).tiles.noDate;
    await give();
    expect(await made(c)).toMatchObject([{ branch: null }]);
    for (const branch of [null, shop.a, shop.b]) {
      const due = await service.due(branch);
      expect(mine(due).map((r) => r.custId)).toEqual([c]);
      expect(due.tiles.noDate).toBe(noDate);
    }
    shop = theirs;
    expect(mine(await service.due(shop.a)).map((r) => r.custId)).toEqual([c]);
    expect(mine(await service.due(shop.b))).toEqual([]);
    await tx.$executeRaw`UPDATE sales.customers SET cus_is_active = false WHERE cus_id = ANY(${[...names.keys()]}::uuid[])`;
  });

  // ─── the same person entered twice ────────────────────────────────────────

  /** Name → status and text, for the customers of the test. */
  const states = async (branch: string | null = null) =>
    Object.fromEntries(
      mine(await service.due(branch)).map((r) => [
        names.get(r.custId),
        `${r.status}: ${r.statusText}`,
      ]),
    );
  const phone = '9843011223';
  const born = '1990-01-20';

  it('entered three times, at two branches, one shared: one coupon, also in the count', async () => {
    const first = await customer('FIRST', { born, phone, branch: shop.a, created: '2025-01-01' });
    const second = await customer('SECOND', {
      born,
      phone: '1',
      whatsapp: '+91 98430 11223',
      branch: shop.b,
    });
    const third = await customer('THIRD', { born, phone: '098430-11223', shared: true });
    await customer('OTHER YEAR', { born: '1991-01-20', phone });
    await customer('OTHER MOBILE', { born, phone: '9843011224' });
    await customer('NO MOBILE', { born, phone: null });
    await customer('NO MOBILE 2', { born, phone: null });
    expect((await service.due(shop.b)).toGive.count).toBe(5);
    // the record that has it may be at another branch than the list
    expect(await states(shop.b)).toMatchObject({
      SECOND: 'SAME_PERSON: Same person as ZT FIRST',
      THIRD: 'SAME_PERSON: Same person as ZT FIRST',
    });
    expect(await give()).toMatchObject({ made: 5 });
    expect([await made(second), await made(third)]).toEqual([[], []]);
    expect(await made(first)).toHaveLength(1);
    // and it stays so
    expect(await states()).toMatchObject({ SECOND: 'SAME_PERSON: Same person as ZT FIRST' });
    expect(await give()).toMatchObject({ made: 0 });
    await tx.$executeRaw`UPDATE sales.customers SET cus_is_active = false WHERE cus_id = ${third}::uuid`;
  });

  it('the record billed last gets it, not the oldest', async () => {
    const old = await customer('OLD', { born, phone, created: '2020-01-01' });
    const inUse = await customer('IN USE', { born, phone });
    await tx.$executeRaw`
      INSERT INTO sales.sale_bill (sb_id, sb_company_id, sb_branch_id, sb_acc_year, sb_device_type, sb_device_id,
             sb_price_level, sb_bill_date, sb_bill_datetime, sb_cust_id, sb_cust_name, sb_user_id, sb_created_by,
             sb_status, sb_bill_refno)
      VALUES (${randomUUID()}::uuid, ${shop.comp}::uuid, ${shop.a}::uuid, '2026-2027', 'DESKTOP', 'ZT', 1, ${today}::date,
              ${today + 'T10:00:00+05:30'}::timestamptz, ${inUse}::uuid, 'ZT', ${user}::uuid, 'ZT', 'POSTED',
              ${'ZT' + ++serial})`;
    await give();
    expect([(await made(old)).length, (await made(inUse)).length]).toEqual([0, 1]);
  });

  it('one that has a coupon already, also when it is no longer active', async () => {
    const newer = await customer('NEWER', { born, phone });
    await give();
    const older = await customer('OLDER', { born, phone, created: '2020-01-01' });
    expect(await states()).toMatchObject({ OLDER: 'SAME_PERSON: Same person as ZT NEWER' });
    expect(await give()).toMatchObject({ made: 0 });
    await tx.$executeRaw`UPDATE sales.customers SET cus_is_active = false WHERE cus_id = ${newer}::uuid`;
    expect(await give()).toMatchObject({ made: 0 });
    expect(await made(older)).toEqual([]);
    // the next year only the active record is left
    today = '2028-01-14';
    expect(await give()).toMatchObject({ made: 1 });
    expect(await made(older)).toHaveLength(1);
  });

  it.each<[string, string, string, number]>([
    ['deleted, coupon not used: the other gets one', 'cus_is_deleted', 'ISSUED', 1],
    ['deleted, coupon blocked: the other gets one', 'cus_is_deleted', 'BLOCKED', 1],
    ['deleted, coupon used: no second one', 'cus_is_deleted', 'REDEEMED', 0],
    ['only inactive, coupon not used: no second one', 'cus_is_active', 'ISSUED', 0],
  ])('the record with the coupon is %s', async (_, column, status, more) => {
    const a = await customer('A', { born, phone, created: '2020-01-01' });
    const b = await customer('B', { born, phone });
    await give();
    expect(await made(a)).toHaveLength(1);
    await tx.$executeRaw`UPDATE sales.loyalty_coupon SET lcp_status = ${status} WHERE lcp_cust_id = ${a}::uuid`;
    await tx.$executeRaw`
      UPDATE sales.customers SET cus_is_deleted = ${column === 'cus_is_deleted'}, cus_is_active = false
       WHERE cus_id = ${a}::uuid`;
    const due = await service.due(null);
    expect(due.toGive.count).toBe(more);
    expect(due.rows.find((r) => r.custId === b)?.status).toBe(more ? 'NOT_MADE' : 'SAME_PERSON');
    expect(await service.prepare(due.toGive.token)).toMatchObject({ made: more });
    expect(await made(b)).toHaveLength(more);
    expect(await give()).toMatchObject({ made: 0 });
  });

  it('the date corrected later: no second coupon, and none is taken back', async () => {
    const right = await customer('RIGHT', { born, phone });
    const wrong = await customer('WRONG', { born: '1990-01-18', phone });
    const late = await customer('LATE', { born: '1990-08-18', phone });
    expect(await give()).toMatchObject({ made: 2 });
    await setBirthday(wrong, born);
    await setBirthday(late, born);
    expect(await states()).toEqual({
      RIGHT: 'GIVEN: Tell the code at the counter',
      WRONG: 'GIVEN: Tell the code at the counter',
      LATE: expect.stringMatching(/^SAME_PERSON: Same person as ZT (RIGHT|WRONG)$/),
    });
    expect(await give()).toMatchObject({ made: 0 });
    expect([(await made(right)).length, (await made(wrong)).length]).toEqual([1, 1]);
  });

  it('a code already in use: he gets another code in the same call', async () => {
    await customer('CODE', { born });
    await give();
    const code = async (custId: string) => {
      const [row] = await tx.$queryRaw<{ code: string }[]>`
        SELECT lcp_code AS code FROM sales.loyalty_coupon WHERE lcp_cust_id = ${custId}::uuid`;
      return row.code;
    };
    // a new amount is a new batch, so its first number is 1001 again
    await service.saveSettings(
      settings({ birthday: { amount: 150, minBill: 1000, daysBefore: 7, daysAfter: 7 } }),
    );
    const [taken] = (await service.due(null)).rows.flatMap((r) => r.code ?? []);
    const next = await customer('CODE 2', { born });
    const { token } = (await service.due(null)).toGive;
    // the batch code is drawn first, so only freeCodes is given the taken letters
    const draw = personal['freeCodes'].bind(personal);
    const spy = jest.spyOn(personal as never, 'freeCodes').mockImplementation(((
      ...a: Parameters<typeof draw>
    ) => {
      tail = taken.slice(-4);
      return draw(...a);
    }) as never);
    expect(await service.prepare(token)).toMatchObject({ made: 1 });
    spy.mockRestore();
    expect(tail).toBeNull();
    expect(await code(next)).toMatch(/^BD1001-/);
    expect(await code(next)).not.toBe(taken);
  });

  it('settings: only what changed is written; a new amount leaves the given coupon alone', async () => {
    expect(await service.settings()).toEqual({
      ...settings(),
      sendMode: 'MANUAL',
      autoSendTime: '10:00',
      autoDailyLimit: 50,
      autoMonthBudget: 500,
    });
    const written = () => tx.appSettingValue.count({ where: { asvCompanyId: shop.comp } });
    await service.saveSettings(settings());
    expect(await written()).toBe(0);

    const early = await customer('EARLY', { born: '1990-01-20' });
    await give();
    const changed = settings({
      birthday: { amount: 150.5, minBill: 2000, daysBefore: 10, daysAfter: 3 },
    });
    expect(await service.saveSettings(changed)).toMatchObject(changed);
    expect(await written()).toBe(4);
    const log = await tx.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM audit.audit_log WHERE log_user_id = ${user}::uuid
         AND log_pk IN (SELECT asv_id::text FROM public.app_setting_value WHERE asv_company_id = ${shop.comp}::uuid)`;
    expect(log[0].n).toBe(4);

    const late = await customer('LATE', { born: '1990-01-24' });
    expect(await give()).toMatchObject({ made: 1 });
    const [old] = await made(early);
    const [fresh] = await made(late);
    expect([old.amount.toNumber(), old.upto]).toEqual([100, '2027-01-27']);
    expect([fresh.amount.toNumber(), fresh.upto]).toEqual([150.5, '2027-01-27']);
    expect(fresh.batch).not.toBe(old.batch);
  });

  it('amount 0 switches one occasion off', async () => {
    await customer('OFF', { born: '1990-01-20', married: '2015-01-20' });
    await service.saveSettings(
      settings({ birthday: { amount: 0, minBill: 0, daysBefore: 7, daysAfter: 7 } }),
    );
    expect(await give()).toMatchObject({ birthday: 0, wedding: 1 });
    expect(mine(await service.due(null)).map((r) => r.occasion)).toEqual(['WEDDING']);
  });

  it('a corrected birth date gives no second coupon within 300 days', async () => {
    const c = await customer('CORRECTED', { born: '1990-01-20' });
    await give();
    await setBirthday(c, '1990-01-16');
    expect(await give()).toMatchObject({ made: 0 });
    expect(mine(await service.due(null))).toMatchObject([
      { occasionOn: '2027-01-20', status: 'GIVEN' },
    ]);

    await setBirthday(c, '1990-06-05');
    today = '2027-06-01';
    expect(await give()).toMatchObject({ made: 0 });
    expect(await rowOf(c)).toMatchObject({
      couponId: null,
      occasionOn: '2027-06-05',
      status: 'HAD_ONE',
      statusText: 'Already got one for 20/01/2027',
    });
    // more than 300 days, but still the same year
    await setBirthday(c, '1990-12-20');
    today = '2027-12-15';
    expect(await give()).toMatchObject({ made: 0 });
    // over New Year, 299 and 300 days away
    today = '2027-11-14';
    await setBirthday(c, '1990-11-15');
    expect(await give()).toMatchObject({ made: 0 });
    today = '2028-01-14';
    await setBirthday(c, '1990-01-15');
    expect(await give()).toMatchObject({ made: 1 });
  });

  it('who gets none: another company, inactive, deleted, the walk-in customer', async () => {
    const own = shop;
    const inactive = await customer('INACTIVE', { born: '1990-01-20', active: false });
    const deleted = await customer('DELETED', { born: '1990-01-20', deleted: true });
    const walkIn = await customer('WALK-IN', { born: '1990-01-20' });
    await tx.$executeRaw`
      INSERT INTO public.app_setting_value (asv_setting_key, asv_scope, asv_company_id, asv_value, asv_created_by)
      VALUES ('sales.default_customer_id', 'COMPANY', ${own.comp}::uuid, ${walkIn}, 'ZT')`;
    const shared = await customer('SHARED', { born: '1990-01-20', shared: true });
    const theirs = await (async () => {
      shop = await newShop();
      return customer('THEIRS', { born: '1990-01-20' });
    })();
    const other = shop;

    shop = own;
    expect(await give()).toMatchObject({ made: 1 });
    expect(mine(await service.due(null)).map((r) => r.custId)).toEqual([shared]);
    for (const none of [inactive, deleted, walkIn, theirs]) expect(await made(none)).toEqual([]);

    // a shared customer gets one from each company, and neither sees the other's
    shop = other;
    expect(await rowOf(shared)).toMatchObject({ status: 'NOT_MADE', couponId: null });
    expect(await give()).toMatchObject({ made: 2 });
    expect(await made(shared)).toHaveLength(1);
    expect(await codesOf(service.due(own.a))).toEqual(['AUTH_BRANCH_NOT_ALLOWED']);
    shop = own;
    expect(await made(shared)).toHaveLength(1);
    // the other tests' companies must not see him
    await tx.$executeRaw`UPDATE sales.customers SET cus_is_active = false WHERE cus_id = ${shared}::uuid`;
  });

  it('used at the own branch only, and the list of one branch', async () => {
    const atA = await customer('AT A', { born: '1990-01-20', branch: shop.a });
    const atB = await customer('AT B', { born: '1990-01-20', branch: shop.b });
    const none = await customer('NO BRANCH', { born: '1990-01-20' });
    await service.saveSettings(settings({ usedAt: 'BRANCH' }));
    expect(await give()).toMatchObject({ made: 3 });
    const [a, b, n] = [(await made(atA))[0], (await made(atB))[0], (await made(none))[0]];
    expect([a.scope, b.scope, n.scope]).toEqual(['LIST', 'LIST', 'ALL']);
    expect(new Set([a.batch, b.batch, n.batch]).size).toBe(3);
    expect(mine(await service.due(shop.a)).map((r) => r.custId)).toEqual([atA, none]);
    expect(await useOn(atB, shop.a)).toMatchObject({ ok: false });
    expect(await useOn(atB, shop.b)).toMatchObject({ ok: true });
    expect(await useOn(none, shop.a)).toMatchObject({ ok: true });
  });

  it('customers with no date', async () => {
    const before = (await service.due(null)).tiles.noDate;
    await customer('NEITHER');
    await customer('NEITHER 2', { active: false });
    await customer('ONE', { married: '2015-06-01' });
    expect((await service.due(null)).tiles.noDate).toBe(before + 1);
  });

  // ─── the coupon on a bill ─────────────────────────────────────────────────

  async function billInput(custId: string, branchId: string): Promise<CouponBillInput> {
    const [item] = await tx.$queryRaw<{ item: string; unit: string }[]>`
      SELECT sbi_item_id AS item, sbi_item_unit_id AS unit FROM sales.sale_bill_item
       WHERE sbi_acc_year = '2026-2027' LIMIT 1`;
    return {
      companyId: shop.comp,
      branchId,
      accYear: '2026-2027',
      billId: null,
      custId,
      isWalkIn: false,
      billType: 'CASH',
      priceLevel: 1,
      day: today,
      roundOffStep: 1,
      extra: 0,
      extraOdd: 0,
      paid: null,
      roundOff: 0,
      billAmt: 2360,
      coupons: [],
      lines: [
        {
          lineNo: 1,
          itemId: item.item,
          itemUnitId: item.unit,
          priceLevel: 1,
          isFree: false,
          schemeId: null,
          netQty: 1,
          stockQty: 1,
          toBaseFactor: 1,
          netGross: 2000,
          couponAmt: 0,
          typedDisc: 0,
          schDisc: 0,
          billSchAmt: 0,
          chargeBefore: 0,
          chargeAfter: 0,
          gstPerc: 18,
          cessPerc: 0,
          cessPerUnit: 0,
          localGst: null,
          cost: null,
        },
      ],
    };
  }

  /** What the bill's own check says to the birthday coupon of this customer. */
  async function useOn(custId: string, branchId: string, buyer = custId) {
    const row = await rowOf(custId);
    const input = await billInput(buyer, branchId);
    const answer = await uses.preview(tx, { ...input, coupons: [{ lcpCode: row?.code ?? '' }] });
    const { ok, amount, reason } = answer.coupons[0];
    return { ok, amount, code: reason?.code };
  }

  it('works on a bill, shows the bill number, is one row in the Coupon Report, and is locked in Coupons', async () => {
    const cust = await customer('BUYER', { born: '1990-01-20' });
    const friend = await customer('FRIEND');
    await give();
    expect(await useOn(cust, shop.b)).toMatchObject({ ok: true, amount: 100 });
    expect(await useOn(cust, shop.a, friend)).toMatchObject({
      ok: false,
      code: 'SALES_COUPON_CUSTOMER',
    });

    const row = await rowOf(cust);
    const lcpId = row?.couponId as string;
    const [{ batch }] = await made(cust);
    const billId = randomUUID();
    await tx.$executeRaw`
      INSERT INTO sales.sale_bill (sb_id, sb_company_id, sb_branch_id, sb_acc_year, sb_device_type, sb_device_id,
             sb_price_level, sb_bill_date, sb_bill_datetime, sb_cust_id, sb_cust_name, sb_user_id, sb_created_by,
             sb_status, sb_bill_refno)
      VALUES (${billId}::uuid, ${shop.comp}::uuid, ${shop.a}::uuid, '2026-2027', 'DESKTOP', 'ZT', 1, ${today}::date,
              ${today + 'T10:00:00+05:30'}::timestamptz, ${cust}::uuid, 'ZT', ${user}::uuid, 'ZT', 'POSTED',
              ${'ZT' + ++serial})`;
    const bill = { ...(await billInput(cust, shop.a)), billId };
    const stamp = {
      day: today,
      billRefno: `ZT${serial}`,
      userId: user,
      sessionId: null,
      deviceId: null,
      actor: 'ZT',
    };
    const zero = new Prisma.Decimal(0);
    await uses.record(
      tx,
      bill,
      [{ lcpId, lcbId: batch, amount: new Prisma.Decimal(100), percent: zero, day: null }],
      { ...stamp, custId: cust, billAmt: 2260 },
    );
    const used = await service.due(null);
    expect(mine(used).find((r) => r.custId === cust)).toMatchObject({
      status: 'USED',
      statusText: `Used 14/01, bill ZT${serial}`,
    });
    expect(used.tiles).toMatchObject({ usedThisMonth: 1, noPermission: 0 });
    expect(await give()).toMatchObject({ made: 0 });
    expect(await useOn(cust, shop.a)).toMatchObject({ ok: false });

    const month = { from: '2027-01-01', to: '2027-01-31' };
    const wed = await customer('BRIDE', { married: '2015-01-20' });
    await give();
    expect((await report.summary(month)).rows).toMatchObject([
      { rowKey: 'BIRTHDAY', name: 'Birthday Coupon', given: 1, used: 1, discount: '100.00' },
      { rowKey: 'WEDDING', name: 'Wedding Coupon', given: 1, used: 0 },
    ]);

    const range = { lcb_id: (await made(wed))[0].batch, from_no: 1001, to_no: 1001 };
    for (const call of [
      () => coupons.save({ lcb_id: batch, lcb_name: 'ZT' }),
      () => coupons.remove(batch),
      () => coupons.makeNumbers({ ...range, from_no: 1002, to_no: 1003 }),
      () => coupons.giveNumbers({ ...range, cust_id: cust }),
    ]) {
      expect(await codesOf(call())).toEqual(['COUPON_MADE_BY_NEXERP']);
    }
    await coupons.blockNumbers({ ...range, reason: 'ZT' });
    expect(await rowOf(wed, 'WEDDING')).toMatchObject({ status: 'BLOCKED' });
    // a blocked coupon is not replaced
    expect(await give()).toMatchObject({ made: 0 });

    // the bill is cancelled: the coupon is open again
    await uses.reverse(tx, bill, stamp, 'ZT');
    expect(await rowOf(cust)).toMatchObject({ status: 'GIVEN' });
    expect((await service.due(null)).tiles.usedThisMonth).toBe(0);
  });

  // ─── who may, and two at once ─────────────────────────────────────────────

  it('without the right, and at a shop server, nothing is answered or made', async () => {
    const c = await customer('RIGHTS', { born: '1990-01-20' });
    const { token } = (await service.due(null)).toGive;
    loginUser = noRight;
    expect(await codesOf(controller.settings())).toEqual(['OCC_RIGHT_VIEW']);
    expect(await codesOf(controller.due({}))).toEqual(['OCC_RIGHT_VIEW']);
    expect(await codesOf(controller.prepare({ give: true, token }))).toEqual(['OCC_RIGHT_CREATE']);
    expect(await codesOf(controller.saveSettings(settings()))).toEqual(['OCC_RIGHT_EDIT']);
    loginUser = user;
    offline = true;
    for (const call of [
      () => controller.settings(),
      () => controller.due({}),
      () => controller.prepare({ give: true, token }),
      () => controller.saveSettings(settings()),
    ]) {
      expect(await codesOf(call())).toEqual(['OCC_MAIN_ONLY']);
    }
    expect(await made(c)).toEqual([]);
    offline = false;
    expect((await controller.prepare({ give: true, token })).data).toMatchObject({ made: 1 });
  });

  it('two screens: the second waits at the lock, and the index refuses a second coupon', async () => {
    const c = await customer('TWICE', { born: '1990-01-20' });
    await give();
    // Another connection asks for the lock this unfinished prepare holds.
    const free = async (key: string) => {
      const [row] = await root.$queryRaw<{ free: boolean }[]>`
        SELECT pg_try_advisory_xact_lock(hashtextextended(${key}::text, 0)) AS free`;
      return row.free;
    };
    expect(await free(`occasion_coupon|${shop.comp}`)).toBe(false);
    expect(await free(`occasion_coupon|${randomUUID()}`)).toBe(true);

    // Past the lock: a list read too early gives nobody a second one, and nothing to anyone else either.
    const other = await customer('OTHER', { born: '1990-01-20' });
    const gift = { branchId: null, occasionOn: '2027-01-20', validUpto: '2027-01-27' };
    const terms = {
      kind: 'BIRTHDAY' as const,
      amount: new Prisma.Decimal(100),
      minBill: new Prisma.Decimal(1000),
      branchId: null,
    };
    const gifts = [other, c].map((custId) => ({ ...gift, custId }));
    await tx.$executeRaw`SAVEPOINT zt`;
    await expect(
      personal.giveOccasion(tx, shop.comp, today, [{ terms, gifts }]),
    ).rejects.toMatchObject({ code: 'P2002' });
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT zt`;
    expect(await made(other)).toEqual([]);
    expect(await made(c)).toHaveLength(1);
    await tx.$executeRaw`SAVEPOINT zt`;
    const copy = tx.$executeRaw`
      INSERT INTO sales.loyalty_coupon (lcp_comp_id, lcp_acc_year, lcp_lcb_id, lcp_code, lcp_face_value, lcp_cust_id,
             lcp_occasion, lcp_occasion_on, lcp_occasion_year)
      SELECT lcp_comp_id, lcp_acc_year, lcp_lcb_id, 'ZT-TWICE', 0, lcp_cust_id, lcp_occasion, lcp_occasion_on, lcp_occasion_year
        FROM sales.loyalty_coupon WHERE lcp_comp_id = ${shop.comp}::uuid`;
    await expect(copy).rejects.toThrow(/23505|lcp_occasion/);
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT zt`;
  });
});
