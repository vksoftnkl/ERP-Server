import type { HttpException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { MobileShopInwardSaveDto } from './dto/mobile-shop-inward.dto';
import { MobileShopInwardService } from './mobile-shop-inward.service';

const id = (n: string) => `019a0000-0000-7000-8000-0000000000${n}`;
const [CO, BR, A1, CUT, GD, EMP, UUID] = ['c0', 'b0', 'a1', 'a2', 'd0', 'e0', '01'].map(id);
const BODY = {
  deviceUid: 'VKSHOP-1', clientUuid: UUID, companyId: CO, branchId: BR, docDate: '2026-12-26', entryAt: '2026-12-26T10:00:00+05:30', sentAt: '2026-12-26T10:00:00+05:30',
  type: 'INWARD', fromItemId: A1, toItemId: CUT, godownId: GD, empId: EMP, birds: 120, kg: 251.3,
};

function make(o: { made?: object | null; posted?: object | null; outward?: boolean; perCount?: number | null; employee?: boolean; rights?: object } = {}) {
  const prisma = {
    $queryRaw: jest.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('FROM fixed.device_master')) return [{ devId: 'dev-1', devCode: 'D14', devCompanyId: CO, devBranchId: BR, devIsActive: true, devIsBlocked: false, devBlockReason: null }];
      if (sql.includes('FROM public.user_menus')) return [o.rights ?? { um_can_view: true, um_can_create: true, um_can_edit: true, um_can_post: true }];
      if (sql.includes('FROM public.companys')) return [{ compId: CO, compGstApplicable: true }];
      if (sql.includes('FROM public.branch_master')) return [{ brId: BR, preferred: true, isDefault: true }];
      if (sql.includes('FROM public.employee_master')) return o.employee === false ? [] : [{ ok: 1 }];
      if (sql.includes('FROM public.fiscal_years')) return [{ name: '2026-2027' }];
      throw new Error(`unscripted read: ${sql}`);
    }),
  };
  const document = {
    header: { refno: 'SCV/2026-2027/D14/00031', status: 'POSTED' },
    items: [{ itemId: o.outward ? A1 : CUT, qty: 251.3 }],
    inputs: [{ inputItemId: o.outward ? CUT : A1, count: 120, perCount: o.perCount === undefined ? 2.087 : o.perCount }],
  };
  const cleaning = { madeFrom: jest.fn(async (_item: string, _input: string) => (o.made === undefined ? { itemName: 'BROILER CUTTING', inputName: 'LIVE BROILER', counted: true, madeIsLive: true, recipeLineNo: 1 } : o.made)) };
  const conversion = {
    changesDraft: jest.fn(async () => false),
    postedMake: jest.fn(async () => (o.posted === undefined ? null : (o.posted ?? document))),
    save: jest.fn(async (_b: unknown, _o?: unknown) => ({ notes: [], document })),
  };
  return { s: new MobileShopInwardService(prisma as never, { getUserId: () => 'u' } as never, cleaning as never, conversion as never), conversion, prisma, cleaning };
}
const dto = (over: object = {}) => plainToInstance(MobileShopInwardSaveDto, { ...BODY, ...over });
const errors = async (p: Promise<unknown>) => {
  const e = (await p.then(() => null, (x: unknown) => x)) as HttpException;
  return [e.getStatus(), (e.getResponse() as { errors: { code: string; field: string }[] }).errors.map((x) => `${x.code}@${x.field}`)];
};

describe('MobileShopInwardService', () => {
  it('posts one Make with the birds and the same kg on both sides, on the phone\'s time', async () => {
    const { s, conversion } = make();
    await expect(s.save(dto())).resolves.toEqual({
      clientUuid: UUID, refno: 'SCV/2026-2027/D14/00031', status: 'POSTED', birds: 120, kg: 251.3, kgPerBird: 2.094, averageKg: 250.44, diffKg: 0.86,
    });
    const [body, options] = conversion.save.mock.calls[0];
    expect(body).toEqual({
      header: { accYear: '2026-2027', companyId: CO, branchId: BR, deviceId: 'dev-1', docDate: '2026-12-26', newScvId: UUID, mode: 'MAKE', toGodownId: GD, packedByEmpId: EMP, remarks: null, post: true, confirmKgPerCount: false },
      items: [{ lineNo: 1, itemId: CUT, qty: 251.3, choices: [{ recipeLineNo: 1, inputItemId: A1 }] }],
      inputs: [{ inputItemId: A1, fromGodownId: GD, count: 120, actualUsed: 251.3 }],
    });
    expect(options).toEqual({ phone: true, docTime: expect.any(Date) });
  });

  it('OUTWARD turns the pair round in the Make, not in the request; the pair is checked as the item card has it', async () => {
    const { s, conversion, cleaning } = make({ outward: true });
    await expect(s.save(dto({ type: 'OUTWARD' }))).resolves.toMatchObject({ refno: 'SCV/2026-2027/D14/00031', birds: 120, kg: 251.3, averageKg: 250.44, diffKg: 0.86 });
    expect(cleaning.madeFrom).toHaveBeenCalledWith(CUT, A1);
    expect(conversion.save.mock.calls[0][0]).toMatchObject({
      header: { mode: 'MAKE', toGodownId: GD, packedByEmpId: EMP, post: true },
      items: [{ lineNo: 1, itemId: A1, qty: 251.3, choices: [{ recipeLineNo: 9999, inputItemId: CUT }] }],
      inputs: [{ inputItemId: CUT, fromGodownId: GD, count: 120, actualUsed: 251.3 }],
    });
  });

  it("an inward's id sent as an outward is another entry, and the other way round", async () => {
    expect(await errors(make({ posted: null }).s.save(dto({ type: 'OUTWARD' })))).toEqual([409, ['MOBILE_CLIENT_UUID_REUSED@clientUuid']]);
    expect(await errors(make({ posted: null, outward: true }).s.save(dto()))).toEqual([409, ['MOBILE_CLIENT_UUID_REUSED@clientUuid']]);
    await expect(make({ posted: null, outward: true }).s.save(dto({ type: 'OUTWARD' }))).resolves.toMatchObject({ birds: 120 });
  });

  it('no receipt yet: no average to compare with', async () => {
    await expect(make({ perCount: null }).s.save(dto())).resolves.toMatchObject({ averageKg: null, diffKg: null });
  });

  it('sent again it answers the posted one, before every check; a cleaning under that id is refused', async () => {
    const again = make({ posted: null, made: null, employee: false });
    await expect(again.s.save(dto())).resolves.toMatchObject({ refno: 'SCV/2026-2027/D14/00031', birds: 120 });
    expect(again.prisma.$queryRaw).not.toHaveBeenCalled();
    const cleaning = make({ posted: { header: { refno: 'SCV/1', status: 'POSTED' }, items: [{ itemId: 'meat', qty: 20 }], inputs: [{ inputItemId: A1, count: 10, perCount: 2 }] } });
    expect(await errors(cleaning.s.save(dto()))).toEqual([409, ['MOBILE_CLIENT_UUID_REUSED@clientUuid']]);
    expect(cleaning.conversion.save).not.toHaveBeenCalled();
  });

  it('the birds, the kg and who took them are asked for by name; nothing is written', async () => {
    const { s, conversion } = make();
    for (const none of [null, 0, undefined]) {
      expect(await errors(s.save(dto({ birds: none, kg: none })))).toEqual([422, ['SCV_COUNT_REQUIRED@birds', 'SHOP_INWARD_KG_REQUIRED@kg']]);
    }
    expect(await errors(s.save(dto({ empId: null })))).toEqual([422, ['SCV_CLEANED_BY_REQUIRED@empId']]);
    expect(await errors(make({ employee: false }).s.save(dto()))).toEqual([422, ['SCV_CLEANED_BY_REQUIRED@empId']]);
    expect(conversion.save).not.toHaveBeenCalled();
  });

  it('both items must be live birds and in the Made from', async () => {
    const base = { itemName: 'X', inputName: 'Y', counted: true, madeIsLive: true, recipeLineNo: 1 };
    for (const made of [null, { ...base, counted: false }, { ...base, madeIsLive: false }, { ...base, recipeLineNo: null }]) {
      expect(await errors(make({ made }).s.save(dto()))).toEqual([422, ['SHOP_INWARD_NOT_LIVE_ITEMS@toItemId']]);
    }
  });

  it('needs Create and Post on Stock Conversion', async () => {
    expect((await errors(make({ rights: { um_can_view: true, um_can_create: true } }).s.save(dto())))[0]).toBe(403);
  });

  it('the body: these keys and no others; INWARD or OUTWARD', () => {
    const bad = (over: object) => validateSync(dto(over), { whitelist: true, forbidNonWhitelisted: true }).map((e) => e.property);
    expect(bad({})).toEqual([]);
    expect(bad({ birds: null, kg: 0, notes: null })).toEqual([]);
    expect(bad({ type: 'OUTWARD' })).toEqual([]);
    expect(bad({ type: 'BACK' })).toEqual(['type']);
    expect(bad({ kg: 1.2345 })).toEqual(['kg']);
    expect(bad({ birds: 1.5 })).toEqual(['birds']);
    expect(bad({ isTest: true })).toEqual(['isTest']);
  });
});
