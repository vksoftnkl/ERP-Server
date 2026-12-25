import { StockConversionService } from './stock-conversion.service';

/** Meat shop step 4: the client mints a new entry's id, so a save sent again never makes a second entry (S6). */
describe('StockConversionService.save — the same save again', () => {
  const ID = '01a2c000-0000-7000-8000-0000000000aa';
  const header = { companyId: 'co', branchId: 'br', accYear: '2026-2027', deviceId: 'd', mode: 'MAKE', docDate: '2026-12-25', post: true, newScvId: ID };
  const row = (over = {}) => ({ scvId: ID, status: 'POSTED', companyId: 'CO', branchId: 'br', mode: 'MAKE', ...over });
  const make = (headers: unknown[], tx: () => Promise<unknown>) => {
    const service = Object.create(StockConversionService.prototype);
    const run = jest.fn(tx);
    Object.assign(service, {
      store: { header: jest.fn(async () => headers.shift() ?? null) },
      run,
      requestContext: { getUserId: () => 'u' },
      read: jest.fn(async (id: string) => ({ header: { scvId: id } })),
    });
    return { run, save: () => service.save({ header, items: [], inputs: [] }, 'u') };
  };

  it('answers the posted entry and writes nothing', async () => {
    const { run, save } = make([row()], async () => ({}));
    expect((await save()).document.header.scvId).toBe(ID);
    expect(run).not.toHaveBeenCalled();
  });

  it('answers it too when the other save posted while this one was refused', async () => {
    const { save } = make([null, row()], async () => {
      throw new Error('not enough stock');
    });
    expect((await save()).document.header.scvId).toBe(ID);
  });

  it('keeps the refusal when nothing was posted, and never answers another branch\'s entry', async () => {
    const fail = async () => {
      throw new Error('not enough stock');
    };
    await expect(make([null, null], fail).save()).rejects.toThrow('not enough stock');
    await expect(make([row({ branchId: 'other' }), row({ branchId: 'other' })], fail).save()).rejects.toThrow('not enough stock');
  });

  it('postedMake answers the entry in the year it was posted, for its own company and branch only', async () => {
    const service = Object.create(StockConversionService.prototype);
    const postedMakeYear = jest.fn(async (_c: unknown, _id: string, _co: string, br: string) => (br === 'br' ? '2025-2026' : null));
    const read = jest.fn(async (id: string) => ({ header: { scvId: id } }));
    Object.assign(service, { store: { postedMakeYear }, read });
    expect((await service.postedMake(ID, 'co', 'br')).header.scvId).toBe(ID);
    expect(read).toHaveBeenCalledWith(ID, '2025-2026');
    expect(await service.postedMake(ID, 'co', 'other')).toBeNull();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('refuses a cancelled entry sent again, and posts nothing', async () => {
    const service = Object.create(StockConversionService.prototype);
    const cancelled = { ...row({ status: 'CANCELLED', companyId: 'co', refno: 'SCV/1' }) };
    const create = jest.fn();
    Object.assign(service, {
      store: { header: jest.fn(async () => cancelled) },
      run: (fn: (tx: unknown) => unknown) => fn({ stockConversion: { create, update: create } }),
      requestContext: { getUserId: () => 'u' },
    });
    const e = await service.save({ header, items: [], inputs: [] }, { phone: true }).catch((x: unknown) => x);
    expect(e.getStatus()).toBe(409);
    expect(JSON.stringify(e.getResponse())).toContain('SCV_NOT_DRAFT');
    expect(create).not.toHaveBeenCalled();
  });

  it('updates the draft the other save made at the same moment', async () => {
    let n = 0;
    const { run, save } = make([null, row({ status: 'DRAFT' }), row({ status: 'DRAFT' })], async () => {
      if (n++ === 0) throw Object.assign(new Error('pk'), { code: 'P2002' });
      return { scvId: ID, accYear: '2026-2027' };
    });
    expect((await save()).document.header.scvId).toBe(ID);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
