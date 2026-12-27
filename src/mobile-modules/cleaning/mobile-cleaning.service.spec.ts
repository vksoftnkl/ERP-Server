import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { MobileCleaningSaveDto } from './dto/mobile-cleaning.dto';
import { MobileCleaningService } from './mobile-cleaning.service';

const CO = '019a0000-0000-7000-8000-0000000000c0';
const BR = '019a0000-0000-7000-8000-0000000000b0';
const BR2 = '019a0000-0000-7000-8000-0000000000b2';
const DEV = { devId: 'dev-1', devCode: 'D14', devCompanyId: CO, devBranchId: BR, devIsActive: true, devIsBlocked: false, devBlockReason: null };
const ALL = { um_can_view: true, um_can_create: true, um_can_edit: true, um_can_post: true };

const DTO: MobileCleaningSaveDto = {
  deviceUid: 'VKSHOP-1',
  clientUuid: '019a0000-0000-7000-8000-000000000001',
  companyId: CO,
  branchId: BR,
  docDate: '2026-12-25',
  itemId: 'meat',
  inputItemId: 'bird',
  empId: 'emp',
  birds: 20,
  cleanedKg: 26.3,
  fromGodownId: 'g-live',
  toGodownId: 'g-cut',
};

function make(o: { rights?: object; device?: object | null; branches?: object[]; userId?: string | null; draft?: boolean; named?: object[]; cleaner?: boolean; posted?: boolean; made?: object | null; now?: string; cutoffs?: Record<string, string>; pairs?: object[]; tests?: object[] } = {}) {
  const prisma = {
    $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('FROM fixed.device_master')) return o.device === null ? [] : [o.device ?? DEV];
      if (sql.includes('FROM public.user_menus')) return [o.rights ?? ALL];
      if (sql.includes('comp_name AS "company"')) return o.named ?? [{ id: BR, name: 'Main', companyId: CO, company: 'Acme' }, { id: BR2, name: 'Second', companyId: CO, company: 'Acme' }];
      if (sql.includes('FROM public.companys')) return [{ compId: CO, compGstApplicable: true }];
      if (sql.includes('FROM public.branch_master')) return o.branches ?? [{ brId: BR, preferred: true, isDefault: true }];
      if (sql.includes('FROM public.employee_master')) return o.cleaner === false ? [] : [{ ok: 1 }];
      // the setting's value by branch (values[1]); none = unset
      if (sql.includes('fn_app_settings_effective')) return [{ v: o.cutoffs?.[values[1] as string] }];
      // the shop's clock less the cut-off, as the database works it out
      if (sql.includes('now()')) {
        const [h, m] = (values[0] as string).split(':').map(Number);
        return [{ d: new Date(Date.parse(`${o.now ?? '2026-12-25T12:00'}Z`) - (h * 60 + m) * 60_000).toISOString().slice(0, 10) }];
      }
      if (sql.includes('FROM public.fiscal_years')) return [{ name: '2026-2027' }];
      throw new Error(`unscripted read: ${sql}`);
    }),
  };
  const document = {
    header: { refno: 'SCV/2026-2027/D14/00012', status: 'POSTED' },
    items: [{ qty: 26.3 }],
    inputs: [{ inputItemId: 'bird', count: 20, actualUsed: null, actualUsedDefault: 40.35, madePct: 65.2 }],
  };
  const cleaning = { madeFrom: jest.fn(async () => (o.made === undefined ? { itemName: 'Chicken', inputName: 'Broiler', counted: true, recipeLineNo: 2 } : o.made)), setup: jest.fn(async () => ({ items: [], staff: [], godowns: [] })), day: jest.fn(async () => ({ docDate: '2026-12-25', rows: [], totals: [], byCleaner: [] })), inwardPairs: jest.fn(async () => o.pairs ?? []), inwardsOf: jest.fn(async () => []), tests: jest.fn(async () => o.tests ?? []) };
  const conversion = {
    changesDraft: jest.fn(async () => o.draft === true),
    postedMake: jest.fn(async () => (o.posted ? document : null)),
    save: jest.fn(async (_body: unknown, _options?: unknown) => ({ notes: [], document })),
  };
  const context = { getUserId: () => (o.userId === undefined ? 'user-1' : o.userId) };
  return { service: new MobileCleaningService(prisma as never, context as never, cleaning as never, conversion as never), prisma, cleaning, conversion };
}

const code = async (p: Promise<unknown>): Promise<string> => {
  const e = await p.then(() => null, (x: unknown) => x);
  return JSON.stringify((e as ForbiddenException).getResponse());
};

describe('MobileCleaningService', () => {
  it('open gives the last tests of the branch, up to its business day', async () => {
    const tests = [{ date: '2026-12-24', inputItemId: 'bird', tests: 1, pct: 68.9, dayPct: null }];
    const { service, cleaning } = make({ tests });
    await expect(service.open({ deviceUid: 'VKSHOP-1' })).resolves.toMatchObject({ tests });
    expect(cleaning.tests).toHaveBeenCalledWith(expect.objectContaining({ companyId: CO, branchId: BR, docDate: '2026-12-25' }));
  });

  it("open reads the phone's own branch on the business day", async () => {
    const { service, cleaning } = make();
    const r = await service.open({ deviceUid: 'VKSHOP-1', branchId: BR2 });
    expect(r).toMatchObject({ company: { id: CO, name: 'Acme' }, branch: { id: BR, name: 'Main' }, branches: [], today: '2026-12-25', dayStart: '04:00', accYear: '2026-2027', canSave: true });
    expect(cleaning.day).toHaveBeenCalledWith({ companyId: CO, branchId: BR, accYear: '2026-2027', docDate: '2026-12-25' });
  });

  it.each([
    ['2026-12-26T02:00', '2026-12-25'],
    ['2026-12-26T03:59', '2026-12-25'],
    ['2026-12-26T04:00', '2026-12-26'],
  ])('open at %s is the business day %s', async (now, day) => {
    const { service, cleaning } = make({ now });
    await expect(service.open({ deviceUid: 'x' })).resolves.toMatchObject({ today: day, dayStart: '04:00' });
    expect(cleaning.day).toHaveBeenCalledWith(expect.objectContaining({ docDate: day }));
    expect(cleaning.setup).toHaveBeenCalledWith(expect.objectContaining({ docDate: day }));
  });

  it("open uses the picked branch's own cut-off", async () => {
    const o = { device: { ...DEV, devBranchId: null }, now: '2026-12-26T02:00', cutoffs: { [BR2]: '01:30' } };
    await expect(make(o).service.open({ deviceUid: 'x', branchId: BR2 })).resolves.toMatchObject({ today: '2026-12-26', dayStart: '01:30' });
    await expect(make(o).service.open({ deviceUid: 'x', branchId: BR })).resolves.toMatchObject({ today: '2026-12-25', dayStart: '04:00' });
  });

  it('open says canSave false without Post, and refuses without View', async () => {
    expect(await make({ rights: { ...ALL, um_can_post: false } }).service.open({ deviceUid: 'x' })).toMatchObject({ canSave: false });
    expect(await code(make({ rights: {} }).service.open({ deviceUid: 'x' }))).toContain('SCV_RIGHT_VIEW');
  });

  it('a login with no branch of its own picks one; it is never guessed', async () => {
    const device = { ...DEV, devBranchId: null };
    const none = make({ device });
    await expect(none.service.open({ deviceUid: 'x' })).resolves.toEqual({
      branch: null, branches: [{ id: BR, name: 'Main' }, { id: BR2, name: 'Second' }],
    });
    expect(none.cleaning.day).not.toHaveBeenCalled();
    await expect(make({ device }).service.open({ deviceUid: 'x', branchId: BR2 })).resolves.toMatchObject({ branch: { name: 'Second' }, branches: [{}, {}] });
    await expect(make({ device }).service.open({ deviceUid: 'x', branchId: CO })).resolves.toMatchObject({ branch: null });
    await expect(make({ device, named: [{ id: BR2, name: 'Only', companyId: CO, company: 'Acme' }] }).service.open({ deviceUid: 'x' })).resolves.toMatchObject({ branch: { name: 'Only' }, branches: [] });
  });

  it("a pick may be another company's branch, even on a phone with no company; everything is then read for that company", async () => {
    const CO2 = '019a0000-0000-7000-8000-0000000000c2';
    const named = [{ id: BR, name: 'Main', companyId: CO, company: 'Acme' }, { id: BR2, name: 'Mill', companyId: CO2, company: 'Saw' }];
    const device = { ...DEV, devCompanyId: null, devBranchId: null };
    await expect(make({ device, named }).service.open({ deviceUid: 'x' })).resolves.toEqual({
      branch: null, branches: [{ id: BR, name: 'Main (Acme)' }, { id: BR2, name: 'Mill (Saw)' }],
    });
    const { service, cleaning } = make({ device, named });
    await expect(service.open({ deviceUid: 'x', branchId: BR2 })).resolves.toMatchObject({ company: { id: CO2, name: 'Saw' }, branch: { id: BR2, name: 'Mill' } });
    expect(cleaning.day).toHaveBeenCalledWith(expect.objectContaining({ companyId: CO2, branchId: BR2 }));
  });

  it('save makes and posts one Make: birds, cleaned kg, the cleaner, and the phone id as the double-save key', async () => {
    const { service, conversion } = make();
    await expect(service.save(DTO)).resolves.toEqual({
      clientUuid: DTO.clientUuid, refno: 'SCV/2026-2027/D14/00012', status: 'POSTED', birds: 20, liveKg: 40.35, cleanedKg: 26.3, madePct: 65.2,
    });
    expect(conversion.save).toHaveBeenCalledWith({
      header: expect.objectContaining({ newScvId: DTO.clientUuid, deviceId: 'dev-1', branchId: BR, mode: 'MAKE', post: true, packedByEmpId: 'emp', toGodownId: 'g-cut', confirmKgPerCount: false, confirmAboveLoss: false }),
      items: [{ lineNo: 1, itemId: 'meat', qty: 26.3, choices: [{ recipeLineNo: 2, inputItemId: 'bird' }] }],
      inputs: [{ inputItemId: 'bird', fromGodownId: 'g-live', count: 20, actualUsed: null }],
    }, { phone: true, docTime: undefined });
  });

  it('entryAt and sentAt give the cleaning its own time; one alone gives none', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-25T09:00:00Z') });
    try {
      const at = async (over: object) => {
        const { service, conversion } = make();
        await service.save({ ...DTO, ...over });
        return (conversion.save.mock.calls[0][1] as { docTime?: Date }).docTime;
      };
      // the phone's clock is 40 minutes fast in both
      expect(await at({ entryAt: '2026-12-25T13:40:00+05:30', sentAt: '2026-12-25T15:10:00+05:30' })).toEqual(new Date('2026-12-25T07:30:00Z'));
      expect(await at({ entryAt: '2026-12-25T13:40:00+05:30' })).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });

  it("open never tells the stock: the birds' godowns stay, most first, without the kg", async () => {
    const { service, cleaning } = make();
    const item = { inputItemId: 'bird', stock: [{ godownId: 'a', godownName: 'A', kg: 12.345 }, { godownId: 'b', godownName: 'B', kg: 933.832 }] };
    cleaning.setup.mockResolvedValue({ items: [item], staff: [], godowns: [] } as never);
    const r = await service.open({ deviceUid: 'x' });
    expect(r).toMatchObject({ setup: { items: [{ stock: [{ godownId: 'b', kg: null }, { godownId: 'a', kg: null }] }] } });
    expect(JSON.stringify(r)).not.toMatch(/933\.832|12\.345/);
    // the desktop's own setup is not changed by it
    expect(item.stock[0]).toEqual({ godownId: 'a', godownName: 'A', kg: 12.345 });
  });

  it('weighed birds and the answers to the questions go along', async () => {
    const { service, conversion } = make();
    await service.save({ ...DTO, liveKg: 41, confirmKgPerBird: true, confirmAboveLoss: true });
    const body = conversion.save.mock.calls[0][0] as { header: object; inputs: Array<{ actualUsed: number }> };
    expect(body.inputs[0].actualUsed).toBe(41);
    expect(body.header).toMatchObject({ confirmKgPerCount: true, confirmAboveLoss: true, confirmBelowCost: false });
  });

  it('already posted: the first answer again, before the phone, branch, rights, cleaner, bird and date are looked at', async () => {
    const first = await make().service.save(DTO);
    const { service, prisma, cleaning, conversion } = make({ posted: true, device: null, branches: [], rights: {}, cleaner: false, made: null });
    await expect(service.save(DTO)).resolves.toEqual(first);
    expect(conversion.postedMake).toHaveBeenCalledWith(DTO.clientUuid, CO, BR);
    for (const f of [prisma.$queryRaw, cleaning.madeFrom, conversion.changesDraft, conversion.save]) expect(f).not.toHaveBeenCalled();
  });

  it('already posted still needs a login', async () => {
    const { service, conversion } = make({ posted: true, userId: null });
    await expect(service.save(DTO)).rejects.toBeInstanceOf(UnauthorizedException);
    expect(conversion.postedMake).not.toHaveBeenCalled();
  });

  it.each([
    ['lost its tick', { itemName: 'Chicken', inputName: 'Broiler', counted: false, recipeLineNo: 1 }, ['SCV_INPUT_NOT_COUNTED', 'Broiler is not set up as a live bird now']],
    ['left Made from', { itemName: 'Chicken', inputName: 'Broiler', counted: true, recipeLineNo: null }, ['SCV_CHOICE_NOT_LISTED', '"rule":"CLEANING"', 'Chicken is not made from Broiler now']],
    ['is unknown', null, ['SCV_CHOICE_NOT_LISTED', 'This meat is not made from this bird now']],
  ])('a bird that %s is refused, never posted as a plain Make', async (_w, made, texts) => {
    const { service, conversion } = make({ made });
    const p = service.save(DTO);
    await expect(p).rejects.toMatchObject({ status: 422 });
    const said = await code(p);
    for (const t of texts) expect(said).toContain(t);
    expect(conversion.save).not.toHaveBeenCalled();
  });

  it("the cleaner is looked for in the entry's company or in none, active or not", async () => {
    const { service, prisma } = make();
    await service.save(DTO);
    const [sql, ...values] = prisma.$queryRaw.mock.calls.find(([q]) => q.join('?').includes('FROM public.employee_master')) as unknown as [string[], ...unknown[]];
    expect(sql.join('?')).toContain('(emp_company_id IS NULL OR emp_company_id = ?::uuid)');
    expect(sql.join('?')).not.toContain('emp_is_active');
    expect(values).toEqual(['emp', CO]);
  });

  it.each([
    ['Create', { ...ALL, um_can_create: false }, false, 'SCV_RIGHT_CREATE'],
    ['Post', { ...ALL, um_can_post: false }, false, 'SCV_RIGHT_POST'],
    ['Edit on a draft', { ...ALL, um_can_edit: false }, true, 'SCV_RIGHT_EDIT'],
  ])('save without %s is refused and writes nothing', async (_w, rights, draft, expected) => {
    const { service, conversion } = make({ rights, draft });
    expect(await code(service.save(DTO))).toContain(expected);
    expect(conversion.save).not.toHaveBeenCalled();
  });

  it('an unknown phone, a cleaner who is gone, a branch of another company and no login are refused before the save', async () => {
    const a = make({ device: null });
    expect(await code(a.service.save(DTO))).toContain('MOBILE_DEVICE_NOT_REGISTERED');
    const b = make({ branches: [] });
    expect(await code(b.service.save(DTO))).toContain('MOBILE_BRANCH_NOT_OF_COMPANY');
    const c = make({ userId: null });
    await expect(c.service.save(DTO)).rejects.toBeInstanceOf(UnauthorizedException);
    const d = make({ cleaner: false });
    expect(await code(d.service.save(DTO))).toContain('SCV_CLEANED_BY_REQUIRED');
    for (const x of [a, b, c, d]) expect(x.conversion.save).not.toHaveBeenCalled();
  });

  it('open gives the Shop inward pairs without the stock; none in a shop with one live item', async () => {
    await expect(make().service.open({ deviceUid: 'x' })).resolves.toMatchObject({ inwards: [], inwardsToday: [] });
    const stock = [{ godownId: 'g1', godownName: 'Cold', kg: 2 }, { godownId: 'g2', godownName: 'Main', kg: 90 }];
    await expect(make({ pairs: [{ fromItemId: 'a1', toItemId: 'cut', stock }] }).service.open({ deviceUid: 'x' })).resolves.toMatchObject({
      inwards: [{ fromItemId: 'a1', toItemId: 'cut', stock: [{ godownId: 'g2', kg: null }, { godownId: 'g1', kg: null }] }],
    });
  });

  it('a cleaning cannot make a live bird: that is a Shop inward', async () => {
    const { service, conversion } = make({ made: { itemName: 'BROILER CUTTING', inputName: 'LIVE BROILER', counted: true, madeIsLive: true, recipeLineNo: 1 } });
    expect(await code(service.save(DTO))).toContain('CLEANING_OUTPUT_IS_LIVE');
    expect(conversion.save).not.toHaveBeenCalled();
  });
});
