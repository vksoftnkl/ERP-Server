import { StockConversionController } from './stock-conversion.controller';

/**
 * Kit phase 1 B1 (plan §15): each route on its own right of menu 43, no implied right (user rule
 * 11-20). 403 SCV_RIGHT_<RIGHT>; the service is never reached.
 */

type Flags = Partial<Record<'um_can_view' | 'um_can_create' | 'um_can_edit' | 'um_can_post' | 'um_can_cancel', boolean>>;

function controller(flags: Flags | null) {
  const prisma = { $queryRaw: jest.fn(async () => (flags ? [flags] : [])) };
  const doc = { header: { refno: 'SCV/2026-2027/D9/00001' } };
  const service = {
    save: jest.fn(async () => ({ document: doc, notes: [] })),
    validate: jest.fn(async () => ({ ...doc, problems: [] })),
    post: jest.fn(async () => ({ document: doc, notes: [] })),
    get: jest.fn(async () => doc),
    cancel: jest.fn(async () => ({ document: doc, notes: [] })),
  };
  const ctx = { getUserId: () => '019e441b-6e48-7918-b246-b857ffb35db1' };
  return { c: new StockConversionController(service as never, prisma as never, ctx as never), service, prisma };
}

const body = (over: Record<string, unknown> = {}) =>
  ({ header: { accYear: '2026-2027', companyId: 'c', branchId: 'b', deviceId: 'd', mode: 'MAKE', docDate: '2026-11-24', toGodownId: 'g', ...over }, items: [] }) as never;
const ref = { scvId: 's', accYear: '2026-2027', companyId: 'c', branchId: 'b' };

async function code(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (e) {
    return (e as { getResponse(): { errors: Array<{ code: string }> } }).getResponse().errors[0].code;
  }
}

describe('StockConversionController — rights on menu 43', () => {
  it('no row, no rights: every route is refused with its own code', async () => {
    const { c, service } = controller(null);
    expect(await code(c.validate(body()))).toBe('SCV_RIGHT_VIEW');
    expect(await code(c.get({ ...ref } as never))).toBe('SCV_RIGHT_VIEW');
    expect(await code(c.save(body()))).toBe('SCV_RIGHT_CREATE');
    expect(await code(c.save(body({ scvId: 's' })))).toBe('SCV_RIGHT_EDIT');
    expect(await code(c.post(ref as never))).toBe('SCV_RIGHT_POST');
    expect(await code(c.cancel({ ...ref, reason: 'x' } as never))).toBe('SCV_RIGHT_CANCEL');
    expect(service.save).not.toHaveBeenCalled();
  });

  it('Create does not imply Post: a save with post: true needs both', async () => {
    const { c, service } = controller({ um_can_view: true, um_can_create: true });
    expect(await code(c.save(body({ post: true })))).toBe('SCV_RIGHT_POST');
    expect(await code(c.save(body()))).toBeNull();
    expect(service.save).toHaveBeenCalledTimes(1);
  });

  it('Edit does not imply Create, nor Cancel Post', async () => {
    const { c } = controller({ um_can_edit: true, um_can_cancel: true });
    expect(await code(c.save(body()))).toBe('SCV_RIGHT_CREATE');
    expect(await code(c.save(body({ scvId: 's' })))).toBeNull();
    expect(await code(c.post(ref as never))).toBe('SCV_RIGHT_POST');
    expect(await code(c.cancel({ ...ref, reason: 'x' } as never))).toBeNull();
  });
});
