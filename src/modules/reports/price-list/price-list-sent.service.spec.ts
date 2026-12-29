import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import type { MenuRights } from '../../../common/posting/rights';
import { assertPriceListView } from './price-list.errors';
import { PriceListSentService } from './price-list-sent.service';
import type { StoredRun } from './price-list-run.store';
import type { RunCustomer } from './types/price-list.types';

/**
 * Review 15-12 (inventory/price-list/review-price-list-2026-12-15.md):
 *  S1 — a run made for a customer is recorded only for that customer;
 *  S2 — grid 240 (numbers, languages, STOP) needs the Send right;
 *  N4 — the Sent row's customer must be active.
 */

jest.mock('./price-list.errors', () => ({
  ...jest.requireActual('./price-list.errors'),
  assertPriceListView: jest.fn(),
}));
jest.mock('./price-list-grids', () => ({
  ...jest.requireActual('./price-list-grids'),
  assertGridScope: jest.fn().mockResolvedValue(undefined),
  runPriceListGrid: jest.fn().mockResolvedValue({ items: [], meta: { page: 1, limit: 200, total: 0 } }),
}));

const CO = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BR = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
const CUS_A = '01a16777-a6fa-784e-b298-de64015a58c2';
const CUS_B = '01a16777-a6fa-784e-b298-de64015a58c3';
const RUN_ID = '01a27000-0000-7000-8000-000000000001';

const RIGHTS: MenuRights = {
  view: true,
  create: false,
  edit: false,
  delete: false,
  print: true,
  export: false,
  post: true,
  cancel: false,
  amend: false,
  override: false,
  retender: false,
};

function runFor(customer: RunCustomer | null): StoredRun {
  return {
    runId: RUN_ID,
    userId: 'u1',
    companyId: CO,
    createdAt: 0,
    lastUsed: 0,
    choices: {
      companyId: CO,
      branchId: BR,
      asOn: '2026-12-15',
      customerId: customer?.id ?? null,
      units: 'TWO',
      paper: 'STANDARD',
      greeting: null,
      message: null,
      templateId: null,
      paperLevelIds: null,
      compactLevelId: null,
    },
    head: { customer, tamil: false },
    levels: [{ id: 1, name: 'Whole Sale', short: 'WS', letter: 'A' }],
    rows: [],
  } as unknown as StoredRun;
}

const A: RunCustomer = { id: CUS_A, name: 'ZT Annai', area: 'Gandhipuram', levelId: 1, levelName: 'Whole Sale', lang: 'en' };

function makeService(run: StoredRun, ok = true, stopped = false) {
  const prisma = {
    $queryRaw: jest.fn(async (strings: string[]) =>
      strings.join('?').includes('AS stopped') ? [{ stopped }] : [{ ok }],
    ) as jest.Mock,
    priceListSent: {
      create: jest.fn().mockImplementation(({ data }: { data: { plsSentOn: Date } }) =>
        Promise.resolve({ plsId: 'sent-1', plsSentOn: data.plsSentOn }),
      ),
    },
  };
  const requestContext = { getUserId: () => 'u1', getDeviceId: () => null };
  const priceList = { liveRun: jest.fn().mockReturnValue(run) };
  const service = new PriceListSentService(prisma as never, requestContext as never, {} as never, priceList as never);
  return { service, prisma };
}

async function refusal(p: Promise<unknown>): Promise<{ status: number; errors: Record<string, unknown>[] }> {
  try {
    await p;
  } catch (e) {
    const ex = e as ForbiddenException | UnprocessableEntityException;
    return { status: ex.getStatus(), errors: (ex.getResponse() as { errors: Record<string, unknown>[] }).errors };
  }
  throw new Error('expected a refusal');
}

beforeEach(() => {
  (assertPriceListView as jest.Mock).mockResolvedValue({ ...RIGHTS });
});

describe('PriceListSentService.record — S1 a customer list goes only to that customer', () => {
  it('refuses another customer on a run made for A (422 SENT_OTHER_CUSTOMER, params.customer)', async () => {
    const { service, prisma } = makeService(runFor(A));
    const r = await refusal(service.record({ runId: RUN_ID, customerId: CUS_B, number: '9876543210', sameList: true }));
    expect(r.status).toBe(422);
    expect(r.errors[0]).toMatchObject({
      field: 'customerId',
      code: 'PRICE_LIST_SENT_OTHER_CUSTOMER',
      params: { customer: 'ZT Annai' },
    });
    expect(prisma.priceListSent.create).not.toHaveBeenCalled();
  });

  it('refuses a typed number (no customer) on a run made for A', async () => {
    const { service, prisma } = makeService(runFor(A));
    const r = await refusal(service.record({ runId: RUN_ID, customerId: null, number: '9876543210' }));
    expect(r.status).toBe(422);
    expect(r.errors[0].code).toBe('PRICE_LIST_SENT_OTHER_CUSTOMER');
    const r2 = await refusal(service.record({ runId: RUN_ID, number: '9876543210' }));
    expect(r2.errors[0].code).toBe('PRICE_LIST_SENT_OTHER_CUSTOMER');
    expect(prisma.priceListSent.create).not.toHaveBeenCalled();
  });

  it('records A on A\'s own run (any case of the id), same list or own', async () => {
    const { service, prisma } = makeService(runFor(A));
    await expect(
      service.record({ runId: RUN_ID, customerId: CUS_A.toUpperCase(), number: '9876543210', sameList: true }),
    ).resolves.toMatchObject({ sentId: 'sent-1' });
    expect(prisma.priceListSent.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ plsCustomerId: CUS_A, plsNumber: '919876543210' }) }),
    );
  });

  it('a general run (no customer) records any customer and a typed number', async () => {
    const { service, prisma } = makeService(runFor(null));
    await expect(service.record({ runId: RUN_ID, customerId: CUS_B, number: '9876543210', sameList: true })).resolves.toBeTruthy();
    await expect(service.record({ runId: RUN_ID, customerId: null, number: '9876543210', sameList: true })).resolves.toBeTruthy();
    expect(prisma.priceListSent.create).toHaveBeenCalledTimes(2);
  });

  it('an unknown / inactive customer is CUSTOMER_NOT_FOUND before the run-customer check', async () => {
    const { service } = makeService(runFor(A), false);
    const r = await refusal(service.record({ runId: RUN_ID, customerId: CUS_B, number: '9876543210' }));
    expect(r.errors[0].code).toBe('PRICE_LIST_CUSTOMER_NOT_FOUND');
  });

  it('a stopped customer or number is refused, a typed number too', async () => {
    const { service, prisma } = makeService(runFor(null), true, true);
    for (const customerId of [CUS_B, null]) {
      const r = await refusal(service.record({ runId: RUN_ID, customerId, number: '9876543210' }));
      expect([r.status, r.errors[0].code]).toEqual([422, 'PRICE_LIST_SENT_STOPPED']);
      expect(prisma.$queryRaw.mock.calls.at(-1).slice(2)).toEqual(['919876543210', customerId]);
    }
    expect(prisma.priceListSent.create).not.toHaveBeenCalled();
  });

  it('the number check (400) and TEXT_TOO_LONG still come first', async () => {
    const { service } = makeService(runFor(A));
    const r = await refusal(service.record({ runId: RUN_ID, number: '12345' }));
    expect(r.status).toBe(400);
    expect(r.errors[0].code).toBe('PRICE_LIST_SENT_NUMBER_INVALID');
    const t = await refusal(service.record({ runId: RUN_ID, number: '9876543210', greeting: 'g'.repeat(201) }));
    expect(t.errors[0].code).toBe('PRICE_LIST_TEXT_TOO_LONG');
  });
});

describe('PriceListSentService.record — N4 the customer must be active', () => {
  it('the customer read requires cus_is_active, deleted = false and the company', async () => {
    const { service, prisma } = makeService(runFor(A));
    await service.record({ runId: RUN_ID, customerId: CUS_A, number: '9876543210' });
    const sql = (prisma.$queryRaw.mock.calls[0][0] as string[]).join('?');
    expect(sql).toContain('c.cus_is_active = true');
    expect(sql).toContain('c.cus_is_deleted = false');
    expect(sql).toContain('c.cus_company_id IS NULL OR c.cus_company_id =');
  });
});

describe('PriceListSentService.customers — S2 grid 240 needs Send', () => {
  it('View only: 403 PRICE_LIST_RIGHT_SEND, the grid never runs', async () => {
    (assertPriceListView as jest.Mock).mockResolvedValue({ ...RIGHTS, post: false });
    const { runPriceListGrid } = jest.requireMock('./price-list-grids') as { runPriceListGrid: jest.Mock };
    runPriceListGrid.mockClear();
    const { service } = makeService(runFor(null));
    const r = await refusal(service.customers({ companyId: CO }));
    expect(r.status).toBe(403);
    expect(r.errors[0].code).toBe('PRICE_LIST_RIGHT_SEND');
    expect(runPriceListGrid).not.toHaveBeenCalled();
  });

  it('View + Send: the grid runs', async () => {
    const { runPriceListGrid } = jest.requireMock('./price-list-grids') as { runPriceListGrid: jest.Mock };
    runPriceListGrid.mockClear();
    const { service } = makeService(runFor(null));
    await expect(service.customers({ companyId: CO })).resolves.toMatchObject({ items: [] });
    expect(runPriceListGrid).toHaveBeenCalledTimes(1);
  });

  it('a number that typed STOP shows its day; the day on the ledger stays', async () => {
    const { runPriceListGrid } = jest.requireMock('./price-list-grids') as { runPriceListGrid: jest.Mock };
    const item = (number: string, stopped_on_text = '') => ({ number, stopped_on_text });
    const items = [item('98765 43210'), item('9876543211'), item('+919876543210', '01/12/2026 09:00 AM'), item('')];
    runPriceListGrid.mockResolvedValueOnce({ items, meta: {} });
    const { service, prisma } = makeService(runFor(null));
    prisma.$queryRaw.mockResolvedValueOnce([{ phone: '919876543210', since: new Date('2026-12-14T10:00:00Z') }]);
    const page = await service.customers({ companyId: CO });
    expect(page.items.map((i) => i.stopped_on_text)).toEqual(['14/12/2026 03:30 PM', '', '01/12/2026 09:00 AM', '']);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
