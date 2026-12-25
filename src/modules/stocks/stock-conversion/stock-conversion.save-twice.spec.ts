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
