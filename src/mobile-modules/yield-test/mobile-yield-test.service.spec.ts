import type { HttpException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { throwUnprocessable } from '../../common/utils/module-shared.utils';
import { MobileCleaningService } from '../cleaning/mobile-cleaning.service';
import { MobileShopInwardService } from '../shop-inward/mobile-shop-inward.service';
import { MobileYieldTestSaveDto } from './dto/mobile-yield-test.dto';
import { MobileYieldTestService } from './mobile-yield-test.service';

const id = (n: string) => `019a0000-0000-7000-8000-0000000000${n}`;
const [CO, BR, A1, CUT, MEAT, G1, G2, EMP, TEST, INWARD] = ['c0', 'b0', 'a1', 'a2', 'a3', 'd1', 'd2', 'e0', '01', '02'].map(id);
const BODY = {
  deviceUid: 'VKSHOP-1', clientUuid: TEST, inwardUuid: INWARD, companyId: CO, branchId: BR, docDate: '2026-12-26', entryAt: '2026-12-26T10:00:00+05:30', sentAt: '2026-12-26T10:00:00+05:30',
  fromItemId: A1, birdItemId: CUT, meatItemId: MEAT, empId: EMP, birds: 3, liveKg: 6.35, meatKg: 4.375, fromGodownId: G1, toGodownId: G2, notes: 'big birds',
};
const ONE = { inwardUuid: null, fromItemId: null, birdItemId: A1 };

function make(o: { stored?: object | null; fails?: () => void; madeFromBird?: object | null; made?: (item: string, input: string) => object | null; dayPct?: number | null; rights?: object } = {}) {
  let done: object | null = o.stored ?? null;
  const prisma = {
    $queryRaw: jest.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('FROM fixed.device_master')) return [{ devId: 'dev-1', devCode: 'D14', devCompanyId: CO, devBranchId: BR, devIsActive: true, devIsBlocked: false, devBlockReason: null }];
      if (sql.includes('FROM public.user_menus')) return [o.rights ?? { um_can_view: true, um_can_create: true, um_can_edit: true, um_can_post: true }];
      if (sql.includes('FROM public.companys')) return [{ compId: CO, compGstApplicable: true }];
      if (sql.includes('FROM public.branch_master')) return [{ brId: BR, preferred: true, isDefault: true }];
      if (sql.includes('FROM public.employee_master')) return [{ ok: 1 }];
      if (sql.includes('FROM public.fiscal_years')) return [{ name: '2026-2027' }];
      throw new Error(`unscripted read: ${sql}`);
    }),
  };
  const document = (bird: string, over: object = {}) => ({
    header: { refno: 'SCV/13', status: 'POSTED', branchId: BR, docDate: '2026-12-26', isTest: true, ...(bird === CUT ? { inwardId: INWARD, inwardRefno: 'SCV/12' } : {}), ...over },
    items: [{ itemId: MEAT, qty: 4.375 }],
    inputs: [{ inputItemId: bird, count: 3, actualUsed: 6.35, actualUsedDefault: 6.3, madePct: 68.9 }],
  });
  const stock = {
    madeFrom: jest.fn(async (item: string, input: string) => (o.made ? o.made(item, input) : { itemName: item, inputName: input, counted: true, madeIsLive: item === CUT, recipeLineNo: 1 })),
    madeFromBird: jest.fn(async () => o.madeFromBird ?? null),
    tests: jest.fn(async () => [{ inputItemId: A1, dayPct: 1 }, { inputItemId: CUT, dayPct: o.dayPct ?? null }]),
  };
  const conversion = {
    changesDraft: jest.fn(async () => false),
    postedMake: jest.fn(async () => done),
    save: jest.fn(),
    saveTogether: jest.fn(async (papers: { dto: { inputs: { inputItemId: string }[] } }[], _o: unknown) => {
      o.fails?.();
      done = document(papers[papers.length - 1].dto.inputs[0].inputItemId);
    }),
  };
  const context = { getUserId: () => 'u' };
  const build = <T>(C: new (...a: never[]) => T): T => new C(...([prisma, context, stock, conversion] as never[]));
  const s = new MobileYieldTestService(prisma as never, context as never, stock as never, conversion as never, build(MobileShopInwardService), build(MobileCleaningService));
  return { s, conversion, stock, prisma, document, post: (d: object) => (done = d) };
}
const dto = (over: object = {}) => plainToInstance(MobileYieldTestSaveDto, { ...BODY, ...over });
const errors = async (p: Promise<unknown>) => {
  const e = (await p.then(() => null, (x: unknown) => x)) as HttpException;
  return [e.getStatus(), (e.getResponse() as { errors: { code: string; field: string }[] }).errors.map((x) => `${x.code}@${x.field}`)];
};

describe('MobileYieldTestService', () => {
  it('sends its Shop inward and its cleaning together, the same birds and kg, marked and linked, at one time', async () => {
    const { s, conversion } = make({ dayPct: 67.5 });
    await expect(s.save(dto())).resolves.toEqual({ clientUuid: TEST, refno: 'SCV/13', inwardRefno: 'SCV/12', status: 'POSTED', birds: 3, liveKg: 6.35, meatKg: 4.375, pct: 68.9, dayPct: 67.5 });
    expect(conversion.saveTogether).toHaveBeenCalledTimes(1);
    const [papers, options] = conversion.saveTogether.mock.calls[0];
    const head = { accYear: '2026-2027', companyId: CO, branchId: BR, deviceId: 'dev-1', docDate: '2026-12-26', mode: 'MAKE', packedByEmpId: EMP, post: true, confirmKgPerCount: false, remarks: 'big birds' };
    expect(papers).toEqual([
      {
        dto: {
          header: { ...head, newScvId: INWARD, toGodownId: G1 },
          items: [{ lineNo: 1, itemId: CUT, qty: 6.35, choices: [{ recipeLineNo: 1, inputItemId: A1 }] }],
          inputs: [{ inputItemId: A1, fromGodownId: G1, count: 3, actualUsed: 6.35 }],
        },
        mark: { test: true },
      },
      {
        dto: {
          header: { ...head, newScvId: TEST, toGodownId: G2, confirmAboveLoss: false, confirmBelowCost: false },
          items: [{ lineNo: 1, itemId: MEAT, qty: 4.375, choices: [{ recipeLineNo: 1, inputItemId: CUT }] }],
          inputs: [{ inputItemId: CUT, fromGodownId: G1, count: 3, actualUsed: 6.35 }],
        },
        mark: { test: true, inward: { scvId: INWARD, accYear: '2026-2027' } },
      },
    ]);
    expect(options).toEqual({ phone: true, docTime: expect.any(Date) });
    expect(conversion.save).not.toHaveBeenCalled();
  });

  it('a shop with one live item: only the cleaning', async () => {
    const { s, conversion } = make();
    await expect(s.save(dto(ONE))).resolves.toMatchObject({ refno: 'SCV/13', inwardRefno: null });
    const [papers] = conversion.saveTogether.mock.calls[0];
    expect(papers).toMatchObject([{ dto: { header: { newScvId: TEST } }, mark: { test: true } }]);
    expect(papers[0]).not.toHaveProperty('mark.inward');
  });

  it('a cutting item without its inward is refused, so is half a pair, or one id for both', async () => {
    const { s, conversion } = make({ madeFromBird: { itemName: 'BROILER CUTTING', inputName: 'LIVE BROILER' } });
    expect(await errors(s.save(dto({ inwardUuid: null, fromItemId: null })))).toEqual([422, ['SHOP_INWARD_NOT_LIVE_ITEMS@fromItemId']]);
    expect(await errors(s.save(dto({ inwardUuid: null })))).toEqual([400, ['VALIDATION_ERROR@inwardUuid']]);
    expect(await errors(s.save(dto({ fromItemId: null })))).toEqual([400, ['VALIDATION_ERROR@fromItemId']]);
    expect((await errors(s.save(dto({ inwardUuid: TEST }))))[0]).toBe(400);
    expect(conversion.saveTogether).not.toHaveBeenCalled();
  });

  it('the meat must weigh less than the birds', async () => {
    const { s, conversion } = make();
    for (const meatKg of [6.35, 7]) expect(await errors(s.save(dto({ meatKg })))).toEqual([422, ['YIELD_TEST_MEAT_NOT_BELOW_LIVE@meatKg']]);
    expect(conversion.saveTogether).not.toHaveBeenCalled();
  });

  it("the items are checked as on the inward's and the cleaning's own page, under the names this page sends", async () => {
    const no = (bad: string) => make({ made: (item, input) => ({ itemName: item, inputName: input, counted: true, madeIsLive: item === CUT, recipeLineNo: item === bad ? null : 1 }) });
    expect(await errors(no(CUT).s.save(dto()))).toEqual([422, ['SHOP_INWARD_NOT_LIVE_ITEMS@fromItemId']]);
    expect(await errors(no(MEAT).s.save(dto()))).toEqual([422, ['SCV_CHOICE_NOT_LISTED@birdItemId']]);
  });

  it('sent again it answers the posted test before every check; another entry under that id is refused', async () => {
    const again = make();
    again.post(again.document(CUT));
    await expect(again.s.save(dto({ meatKg: 9 }))).resolves.toMatchObject({ refno: 'SCV/13', meatKg: 4.375 });
    expect(again.prisma.$queryRaw).not.toHaveBeenCalled();
    expect(again.conversion.saveTogether).not.toHaveBeenCalled();
    again.post(again.document(CUT, { isTest: undefined }));
    expect(await errors(again.s.save(dto()))).toEqual([409, ['MOBILE_CLIENT_UUID_REUSED@clientUuid']]);
  });

  it('two copies at the same moment: the refused one answers the test the other posted; a real refusal stays', async () => {
    const twice: ReturnType<typeof make> = make({ fails: () => {
      twice.post(twice.document(CUT));
      throw new Error('number taken');
    } });
    await expect(twice.s.save(dto())).resolves.toMatchObject({ refno: 'SCV/13' });
    const short = make({ fails: () => throwUnprocessable('Stock', [{ field: 'inputs.0', code: 'SCV_INPUT_SHORT', message: 'short' }]) });
    expect(await errors(short.s.save(dto()))).toEqual([422, ['SCV_INPUT_SHORT@inputs.0']]);
  });

  it('needs Create and Post on Stock Conversion', async () => {
    expect((await errors(make({ rights: { um_can_view: true, um_can_create: true } }).s.save(dto())))[0]).toBe(403);
  });

  it('the body: these keys and no others', () => {
    const bad = (over: object) => validateSync(dto(over), { whitelist: true, forbidNonWhitelisted: true }).map((e) => e.property);
    expect(bad({})).toEqual([]);
    expect(bad(ONE)).toEqual([]);
    expect(bad({ birds: 0, liveKg: 0, meatKg: 1.2345 }).sort()).toEqual(['birds', 'liveKg', 'meatKg']);
    expect(bad({ isTest: true })).toEqual(['isTest']);
  });
});
