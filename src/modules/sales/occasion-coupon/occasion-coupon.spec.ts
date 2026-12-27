import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BadRequestException, HttpException, type Type } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import { type MenuRight, NO_RIGHTS, RIGHT_COLUMN } from '../../../common/posting/rights';
import type { RequestContextService } from '../../../common/request-context/request-context.service';
import type { PrismaService } from '../../../database/prisma/prisma.service';
import type { AppSettingValueService } from '../../settings/appSettings/app-setting-value.service';
import type { CouponPersonalService } from '../quick-coupon/coupon-personal.service';
import { OccasionCouponController } from './occasion-coupon.controller';
import {
  OccasionDueQueryDto,
  PrepareOccasionCouponsDto,
  SaveOccasionSettingsDto,
} from './occasion-coupon.dto';
import {
  type DuePerson,
  dueRows,
  giveToken,
  markSamePerson,
  toGive,
  undecided,
} from './occasion-coupon.rule';
import { OccasionCouponService } from './occasion-coupon.service';
import type { DueCoupon } from './occasion-coupon.sql';
import {
  OccasionCouponErrorCode,
  OCCASION_COUPON_MENU_ID,
  type OccasionSettings,
} from './occasion-coupon.types';

const TODAY = '2027-01-14';
const COMPANY = '019c6f6c-be87-7a11-8905-36092c46e511';
const USER = '019c6f6c-be87-7a11-8905-36092c46e513';

const TOKEN = 'a1'.repeat(32);

const errorsOf = async (call: Promise<unknown>) => {
  const error = await call.then(
    () => new Error('expected a refusal'),
    (e: unknown) => e,
  );
  if (!(error instanceof HttpException)) throw error;
  const { errors } = error.getResponse() as { errors: { field: string; code: string }[] };
  return { status: error.getStatus(), errors };
};

const customer = (over: Partial<DuePerson> = {}): DuePerson => ({
  custId: 'selvi',
  name: 'SELVI',
  mobile: null,
  agreed: false,
  branchId: null,
  occasion: 'WEDDING',
  occasionOn: '2027-01-21',
  firstDay: '2015-01-21',
  createdOn: new Date('2020-01-01'),
  isActive: true,
  atBranch: true,
  hadOn: null,
  sameAs: null,
  ...over,
});

describe('the list', () => {
  const coupon = (over: Partial<DueCoupon> = {}): DueCoupon => ({
    couponId: 'c1',
    custId: 'ravi',
    name: 'RAVI',
    mobile: null,
    agreed: true,
    occasion: 'BIRTHDAY',
    occasionOn: '2027-01-21',
    code: 'BD1001-7K2P',
    validUpto: '2027-01-28',
    state: 'ISSUED',
    usedOn: null,
    billNo: null,
    ...over,
  });
  it.each<[string, Partial<DueCoupon>, string, string]>([
    ['open', {}, 'GIVEN', 'Tell the code at the counter'],
    ['open on its last day', { validUpto: TODAY }, 'GIVEN', 'Tell the code at the counter'],
    ['over', { validUpto: '2027-01-13' }, 'ENDED', 'Not used, ended 13/01'],
    [
      'used',
      { state: 'REDEEMED', usedOn: '2027-01-13', billNo: 'D3/01061' },
      'USED',
      'Used 13/01, bill D3/01061',
    ],
    ['used, bill not here yet', { state: 'REDEEMED', usedOn: '2027-01-13' }, 'USED', 'Used 13/01'],
    ['blocked', { state: 'BLOCKED' }, 'BLOCKED', 'Blocked'],
  ])('coupon %s', (_, over, status, statusText) => {
    expect(dueRows([coupon(over)], [], TODAY)[0]).toMatchObject({
      status,
      statusText,
      canSend: false,
    });
  });

  it.each<[string, Partial<DuePerson>, string]>([
    ['the day is ahead', {}, 'NOT_MADE'],
    ['the day is today', { occasionOn: TODAY }, 'NOT_MADE'],
    ['the day went by', { occasionOn: '2027-01-13' }, 'MISSED'],
    ['had one for another day', { hadOn: '2026-06-05' }, 'HAD_ONE'],
    ['entered twice', { sameAs: 'RAVI' }, 'SAME_PERSON'],
  ])('no coupon, %s', (_, over, status) => {
    expect(dueRows([], [customer(over)], TODAY)).toEqual([
      expect.objectContaining({ couponId: null, code: null, validUpto: null, status }),
    ]);
  });

  it('leaves out a customer of another branch, and one no longer active', () => {
    const others = [customer({ atBranch: false }), customer({ isActive: false, hadOn: TODAY })];
    expect(dueRows([], others, TODAY)).toEqual([]);
  });

  it('one row per customer and occasion, the day furthest ahead on top', () => {
    const rows = dueRows(
      [coupon({ occasionOn: '2027-01-18' }), coupon({ occasion: 'WEDDING', couponId: 'c2' })],
      [customer(), customer({ custId: 'ravi', hadOn: '2027-01-21' })],
      TODAY,
    );
    expect(rows.map((r) => [r.name, r.occasion, r.occasionOn])).toEqual([
      ['RAVI', 'WEDDING', '2027-01-21'],
      ['SELVI', 'WEDDING', '2027-01-21'],
      ['RAVI', 'BIRTHDAY', '2027-01-18'],
    ]);
  });
});

describe('the same person entered twice', () => {
  const a = customer({ custId: 'a', name: 'A', mobile: '9843011223' });
  const b = customer({ custId: 'b', name: 'B', mobile: '9843011223' });
  const sameAs = (list: DuePerson[], bills: [string, string][] = []) =>
    markSamePerson(list, new Map(bills)).map((c) => c.sameAs);

  it.each<[string, Partial<DuePerson>, boolean]>([
    ['the same mobile', {}, true],
    ['+91 and spaces', { mobile: '+91 98430 11223' }, true],
    ['a 0 in front', { mobile: '09843-011223' }, true],
    ['another mobile', { mobile: '9843011224' }, false],
    ['no mobile', { mobile: null }, false],
    ['too few digits', { mobile: '843011223' }, false],
    ['another year', { firstDay: '2014-01-21' }, false],
    ['the other occasion', { occasion: 'BIRTHDAY' }, false],
  ])('%s', (_, over, same) => {
    expect(sameAs([a, { ...b, ...over }])).toEqual([null, same ? 'A' : null]);
  });

  it('two without a mobile, or both with 0000000000, are two persons', () => {
    for (const mobile of [null, '', '-', '0000000000']) {
      expect(sameAs([a, b].map((c) => ({ ...c, mobile })))).toEqual([null, null]);
    }
  });

  it('who gets it: the one that has a coupon, else billed last, else the oldest record', () => {
    const older = { ...b, createdOn: new Date('2019-01-01') };
    expect(sameAs([a, older])).toEqual(['B', null]);
    expect(sameAs([a, older], [['a', '2026-12-01']])).toEqual([null, 'A']);
    const bills: [string, string][] = [
      ['a', '2026-12-01'],
      ['b', '2026-12-02'],
    ];
    expect(sameAs([a, b], bills)).toEqual(['B', null]);
    expect(sameAs([{ ...a, hadOn: '2027-01-21' }, b], bills)).toEqual([null, 'A']);
    expect(undecided([a, b, customer()])).toEqual(['a', 'b']);
    expect(undecided([{ ...a, hadOn: '2027-01-21' }, b])).toEqual([]);
  });

  it('three records: one gets it; two that have one keep both', () => {
    const c = { ...b, custId: 'c', name: 'C' };
    expect(sameAs([c, b, a])).toEqual(['A', 'A', null]);
    const had = { hadOn: '2027-01-21' };
    expect(sameAs([{ ...a, ...had }, { ...b, ...had }, c])).toEqual([null, null, 'A']);
  });
});

describe('what the user confirms', () => {
  const part = { amount: 100, minBill: 1000, daysBefore: 7, daysAfter: 7 };
  const base: OccasionSettings = {
    birthday: part,
    wedding: part,
    usedAt: 'ALL',
    sendMode: 'MANUAL',
    autoSendTime: '10:00',
    autoDailyLimit: 50,
    autoMonthBudget: 500,
  };
  const people = [customer(), customer({ custId: 'ravi' })];
  const token = (over: Partial<OccasionSettings> = {}, who = people, today = TODAY) =>
    giveToken(COMPANY, today, { ...base, ...over }, who);

  it('is the same in any order, and another one as soon as anything differs', () => {
    expect(token()).toMatch(/^[0-9a-f]{64}$/);
    expect(token({}, [...people].reverse())).toBe(token());
    const others = [
      token({ birthday: { ...part, amount: 101 } }),
      token({ wedding: { ...part, amount: 101 } }),
      token({ birthday: { ...part, minBill: 1001 } }),
      token({ wedding: { ...part, daysAfter: 8 } }),
      token({ usedAt: 'BRANCH' }),
      token({}, people, '2027-01-15'),
      token({}, [people[0]]),
      token({}, [people[0], customer({ custId: 'mani' })]),
      token({}, [people[0], customer({ custId: 'ravi', occasionOn: '2027-01-20' })]),
      token({}, [people[0], customer({ custId: 'ravi', branchId: 'b' })]),
      token({}, [people[0], customer({ custId: 'ravi', occasion: 'BIRTHDAY' })]),
      giveToken(USER, TODAY, base, people),
    ];
    expect(new Set([token(), ...others]).size).toBe(others.length + 1);
  });

  it('leaves out who had one, is the same person, is inactive, or whose day went by', () => {
    const out = [
      { hadOn: '2026-06-05' },
      { sameAs: 'X' },
      { isActive: false },
      { occasionOn: '2027-01-13' },
    ];
    expect(toGive([...out.map((o) => customer(o)), people[0]], TODAY)).toEqual([people[0]]);
    // another branch than the one on the screen gets its coupons too
    expect(toGive([customer({ atBranch: false })], TODAY)).toHaveLength(1);
  });
});

describe('settings', () => {
  let save: jest.Mock;
  let values: Record<string, string | null>;
  let offline: boolean;
  let company: string | null;
  let service: OccasionCouponService;
  const body = (birthday: object = {}, over: object = {}) =>
    ({
      birthday: { amount: 100, minBill: 1000, daysBefore: 7, daysAfter: 7, ...birthday },
      wedding: { amount: 100, minBill: 1000, daysBefore: 7, daysAfter: 7 },
      usedAt: 'ALL',
      ...over,
    }) as SaveOccasionSettingsDto;

  beforeEach(() => {
    save = jest.fn();
    offline = false;
    company = COMPANY;
    values = { 'coupon.occasion_used_at': 'ALL', 'coupon.occasion_send_mode': 'MANUAL' };
    const limits: Record<string, number | null> = {};
    for (const part of ['birthday', 'wedding']) {
      for (const [field, value, max] of [
        ['amount', '100', null],
        ['min_bill', '1000.00', null],
        ['days_before', '7', 30],
        ['days_after', '7', 60],
      ] as const) {
        values[`coupon.${part}_${field}`] = value;
        limits[`coupon.${part}_${field}`] = max;
      }
    }
    service = new OccasionCouponService(
      {
        $transaction: async (work: (tx: object) => unknown) => work({}),
      } as unknown as PrismaService,
      { lockKey: jest.fn() } as unknown as CouponPersonalService,
      {
        save,
        resolveEffective: async () =>
          Object.entries(values).map(([asdKey, value]) => ({
            asdKey,
            value,
            asdDefaultValue: '5',
            asdMinValue: 0,
            asdMaxValue: limits[asdKey] ?? null,
          })),
      } as unknown as AppSettingValueService,
      { getCompanyId: () => company } as unknown as RequestContextService,
      { get: () => offline } as unknown as ConfigService,
    );
  });

  it('writes nothing when nothing changed, else the changed ones in one call, for the company', async () => {
    await service.saveSettings(body());
    expect(save).not.toHaveBeenCalled();
    await service.saveSettings(body({ amount: 75.499, daysBefore: 0 }, { usedAt: 'BRANCH' }));
    const row = { asvScope: 'COMPANY', asvCompanyId: COMPANY };
    expect(save.mock.calls).toEqual([
      [
        [
          { ...row, asvSettingKey: 'coupon.birthday_amount', asvValue: '75.5' },
          { ...row, asvSettingKey: 'coupon.birthday_days_before', asvValue: '0' },
          { ...row, asvSettingKey: 'coupon.occasion_used_at', asvValue: 'BRANCH' },
        ],
      ],
    ]);
  });

  it('an emptied setting goes by its start value, and saving fills it', async () => {
    values['coupon.birthday_days_after'] = null;
    expect((await service.settings()).birthday.daysAfter).toBe(5);
    await service.saveSettings(body({ daysAfter: 5 }));
    expect(save.mock.calls[0][0]).toHaveLength(1);
  });

  it.each<[string, object, object, string[]]>([
    ['empty', { amount: null }, {}, ['birthday.amount']],
    ['below 0', { amount: -1 }, {}, ['birthday.amount']],
    ['min bill below the amount', { minBill: 99 }, {}, ['birthday.minBill']],
    ['31 days before', { daysBefore: 31 }, {}, ['birthday.daysBefore']],
    ['61 days after', { daysAfter: 61 }, {}, ['birthday.daysAfter']],
    ['half a day', { daysAfter: 1.5 }, {}, ['birthday.daysAfter']],
    ['another place', {}, { usedAt: 'SHOP' }, ['usedAt']],
    ['two at once', { amount: null, daysAfter: 61 }, {}, ['birthday.amount', 'birthday.daysAfter']],
  ])('refuses %s and writes nothing', async (_, birthday, over, fields) => {
    const { status, errors } = await errorsOf(service.saveSettings(body(birthday, over)));
    expect(status).toBe(400);
    expect(errors.map((e) => e.field)).toEqual(fields);
    expect(new Set(errors.map((e) => e.code))).toEqual(new Set(['OCC_SETTING_WRONG']));
    expect(save).not.toHaveBeenCalled();
  });

  it('gives nothing while an amount is above its min bill, and says which', async () => {
    values['coupon.birthday_min_bill'] = '99';
    values['coupon.wedding_min_bill'] = '0';
    expect(await errorsOf(service.prepare(TOKEN))).toMatchObject({
      status: 400,
      errors: [
        { field: 'birthday.minBill', code: 'OCC_SETTING_WRONG' },
        { field: 'wedding.minBill', code: 'OCC_SETTING_WRONG' },
      ],
    });
  });

  it("is refused at a shop's own server, and without a company", async () => {
    company = null;
    expect((await errorsOf(service.settings())).errors[0].code).toBe('COUPON_COMPANY_REQUIRED');
    offline = true;
    for (const call of [
      service.settings(),
      service.saveSettings(body()),
      service.prepare(TOKEN),
      service.due(null),
    ]) {
      expect(await errorsOf(call)).toMatchObject({
        status: 403,
        errors: [{ code: 'OCC_MAIN_ONLY' }],
      });
    }
  });
});

describe('OccasionCouponController', () => {
  let rights: MenuRight[];
  const service = {
    settings: jest.fn(async () => 'x'),
    saveSettings: jest.fn(async () => 'x'),
    prepare: jest.fn(async () => 'x'),
    due: jest.fn(async () => 'x'),
  };
  const queryRaw = jest.fn(async (..._: unknown[]) => [
    Object.fromEntries(
      (Object.keys(NO_RIGHTS) as MenuRight[]).map((r) => [RIGHT_COLUMN[r], rights.includes(r)]),
    ),
  ]);
  const controller = new OccasionCouponController(
    service as unknown as OccasionCouponService,
    { $queryRaw: queryRaw } as unknown as PrismaService,
    { getUserId: () => USER } as unknown as RequestContextService,
  );

  it.each<[keyof typeof service, MenuRight, () => Promise<unknown>]>([
    ['settings', 'view', () => controller.settings()],
    ['saveSettings', 'edit', () => controller.saveSettings({} as SaveOccasionSettingsDto)],
    ['prepare', 'create', () => controller.prepare({ give: true, token: TOKEN })],
    ['due', 'view', () => controller.due({})],
  ])('%s needs only the %s right on menu 329', async (method, right, call) => {
    rights = (Object.keys(NO_RIGHTS) as MenuRight[]).filter((r) => r !== right);
    expect((await errorsOf(call())).errors[0].code).toBe(`OCC_RIGHT_${right.toUpperCase()}`);
    expect(service[method]).not.toHaveBeenCalled();
    rights = [right];
    await expect(call()).resolves.toMatchObject({ success: true, data: 'x' });
    expect(queryRaw.mock.calls[0].slice(1)).toEqual([USER, OCCASION_COUPON_MENU_ID]);
  });
});

describe('request bodies', () => {
  const pipe = createHouseValidationPipe();
  const validate = (metatype: Type, body: unknown): Promise<unknown> =>
    pipe.transform(body, { type: 'body', metatype });

  it('an empty prepare does nothing: it would hand out coupons', async () => {
    const good = { give: true, token: TOKEN };
    const bad = [
      ...[false, null, 'true', 'false', 'no', 1, [true], {}].map((give) => ({ ...good, give })),
      ...[null, '', 'x', true, 1, TOKEN.toUpperCase(), [TOKEN], {}].map((token) => ({
        ...good,
        token,
      })),
      { give: true },
      { token: TOKEN },
      {},
    ];
    for (const body of bad) {
      await expect(validate(PrepareOccasionCouponsDto, body)).rejects.toThrow(BadRequestException);
    }
    await expect(validate(PrepareOccasionCouponsDto, good)).resolves.toEqual(good);
  });

  it('settings need both parts and take no other key; an empty field reaches the service', async () => {
    const part = { amount: 100, minBill: 1000, daysBefore: 7, daysAfter: 7 };
    const good = { birthday: { ...part, amount: null }, wedding: part, usedAt: 'ALL' };
    await expect(validate(SaveOccasionSettingsDto, good)).resolves.toMatchObject(good);
    // an empty text is an empty field, not 0: 0 would switch the occasion off
    const empty = { ...good, birthday: { ...part, amount: '' } };
    await expect(validate(SaveOccasionSettingsDto, empty)).resolves.toMatchObject(good);
    for (const bad of [
      { ...good, wedding: undefined },
      { ...good, wedding: { ...part, extra: 1 } },
      { ...good, sendMode: 'AUTO' },
      ...[true, false, [], [5], 'x', {}].map((amount) => ({
        ...good,
        birthday: { ...part, amount },
      })),
    ]) {
      await expect(validate(SaveOccasionSettingsDto, bad)).rejects.toThrow(BadRequestException);
    }
  });

  it('due takes a branch id or none', async () => {
    await expect(validate(OccasionDueQueryDto, {})).resolves.toEqual({});
    await expect(validate(OccasionDueQueryDto, { branchId: 'x' })).rejects.toThrow(
      BadRequestException,
    );
  });
});

it('every refusal has its wording', () => {
  const { rows } = JSON.parse(
    readFileSync(resolve(__dirname, '../../../../prisma/seed/Error_Messages.json'), 'utf8'),
  ) as { rows: { code: string; lang: string }[] };
  for (const code of [
    ...Object.values(OccasionCouponErrorCode),
    'OCC_RIGHT_VIEW',
    'OCC_RIGHT_CREATE',
    'OCC_RIGHT_EDIT',
    'COUPON_COMPANY_REQUIRED',
    'AUTH_BRANCH_NOT_ALLOWED',
  ]) {
    expect(rows.some((r) => r.code === code && r.lang === 'en')).toBe(true);
  }
});
