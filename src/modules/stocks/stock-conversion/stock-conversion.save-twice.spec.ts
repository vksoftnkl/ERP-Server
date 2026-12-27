import { StockConversionService } from './stock-conversion.service';

jest.mock('../stock-voucher/stock-voucher-numbering.helper', () => ({
  ...jest.requireActual('../stock-voucher/stock-voucher-numbering.helper'),
  resolveDeviceCode: jest.fn(async () => 'D9'),
}));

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

/** Meat shop step 8b: a test average is two entries, both or neither. */
describe('StockConversionService.saveTogether', () => {
  const YEAR = '2026-2027';
  const paper = (id: string, mark: object) => ({ dto: { header: { newScvId: id, accYear: YEAR, companyId: 'co', branchId: 'br', deviceId: 'd', mode: 'MAKE', docDate: '2026-12-25', toGodownId: 'g', confirmAboveLoss: true }, items: [], inputs: [] }, mark });
  const PAPERS = [paper('in', { test: true }), paper('cl', { test: true, inward: { scvId: 'in', accYear: YEAR } })];
  const docTime = new Date('2026-12-25T06:00:00Z');
  const make = (o: { used?: object; fail?: string } = {}) => {
    const service = Object.create(StockConversionService.prototype);
    const create = jest.fn(async ({ data }: { data: { scvId: string } }) => ({ scvId: data.scvId }));
    const tx = { stockConversion: { create } };
    const $transaction = jest.fn(async (fn: (t: unknown) => unknown) => fn(tx));
    const postIn = jest.fn(async (...a: unknown[]) => {
      if (a[1] === o.fail) throw new Error('not enough stock');
    });
    Object.assign(service, {
      prisma: { $transaction }, requestContext: { getUserId: () => 'u' }, postIn,
      store: { header: jest.fn(async () => o.used ?? null), totals: () => ({}), writeChildren: jest.fn() },
      assertDate: jest.fn(), assertScope: jest.fn(), build: jest.fn(async () => ({ problems: [], lines: [], inputs: [], scrap: [], back: [] })),
      allocateNumber: jest.fn(async () => ({ slno: 1n, refno: 'SCV/1' })), step: jest.fn(), revision: jest.fn(),
    });
    return { service, create, postIn, tx, $transaction };
  };

  it('saves and posts both in one transaction, marked as a test, the cleaning linked to its inward', async () => {
    const { service, create, postIn, tx, $transaction } = make();
    await service.saveTogether(PAPERS, { phone: true, docTime });
    expect($transaction).toHaveBeenCalledTimes(1);
    const [inward, cleaning] = create.mock.calls.map(([a]) => a.data);
    expect(inward).toMatchObject({ scvId: 'in', scvIsTest: true });
    expect(inward).not.toHaveProperty('scvLinkSrcDocId');
    expect(cleaning).toMatchObject({ scvId: 'cl', scvIsTest: true, scvLinkSrcModule: 'STOCK', scvLinkSrcDocType: 'STOCK_CONVERSION', scvLinkSrcDocId: 'in', scvLinkSrcAccYear: YEAR });
    expect(postIn.mock.calls.map((a) => [a[0], a[1], a[6], a[7]])).toEqual([[tx, 'in', true, docTime], [tx, 'cl', true, docTime]]);
    // the inward is posted before the cleaning is worked: it brings the birds
    expect(postIn.mock.invocationCallOrder[0]).toBeLessThan(create.mock.invocationCallOrder[1]);
  });

  it('a refused cleaning throws out of the one transaction, so the inward goes back with it', async () => {
    const { service, $transaction } = make({ fail: 'cl' });
    await expect(service.saveTogether(PAPERS, { phone: true, docTime })).rejects.toThrow('not enough stock');
    await expect($transaction.mock.results[0].value).rejects.toThrow('not enough stock');
  });

  it('an id that is an entry already (cancelled, or a draft) is refused; nothing is written', async () => {
    const { service, create } = make({ used: { status: 'CANCELLED', refno: 'SCV/1' } });
    const e = await service.saveTogether(PAPERS, { phone: true, docTime }).catch((x: unknown) => x);
    expect(JSON.stringify(e.getResponse())).toContain('SCV_NOT_DRAFT');
    expect(create).not.toHaveBeenCalled();
  });
});
