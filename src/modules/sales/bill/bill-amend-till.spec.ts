import { keepTillOnAmend } from './bill-amend-till';
import { BillLifecycleService } from './bill-lifecycle.service';
import type { SaveBillDto } from './dto/save-bill.dto';

/** An amend keeps the till the bill was posted in (bil12129, bil12150 lost theirs, 01-01-2027). */
const TILL = '019c6f6c-be87-7a11-8905-36092c46aa01';
const OTHER_TILL = '019c6f6c-be87-7a11-8905-36092c46aa02';
const LOGIN = '019c6f6c-be87-7a11-8905-36092c46aa03'; // a uuid that names no till session
const COUNTER = '019c6f6c-be87-7a11-8905-36092c46cc01';

const client = () => ({
  tillSession: {
    findFirst: jest.fn(async ({ where }: { where: { tssId: string } }) =>
      [TILL, OTHER_TILL].includes(where.tssId) ? { tssId: where.tssId } : null,
    ),
  },
});
const stored = { sbSessionId: TILL, sbCounterId: COUNTER };
const run = async (bill: { sbSessionId: string | null; sbCounterId: string | null }, dto: object) => {
  await keepTillOnAmend(client() as never, bill, dto as SaveBillDto);
  return dto as Record<string, unknown>;
};

describe('keepTillOnAmend', () => {
  it.each([
    ['null', { sbSessionId: null, sbCounterId: null }],
    ['left out', {}],
    ['a uuid that is no till session', { sbSessionId: LOGIN, sbCounterId: null }],
  ])('keeps the stored session and counter when the one sent is %s', async (_label, sent) => {
    expect(await run(stored, { ...sent })).toMatchObject({ sbSessionId: TILL, sbCounterId: COUNTER });
  });

  it('keeps the counter when the same till is sent without it', async () => {
    expect(await run(stored, { sbSessionId: TILL, sbCounterId: null })).toMatchObject({
      sbSessionId: TILL,
      sbCounterId: COUNTER,
    });
  });

  it('leaves another real till session as sent (the rule of today)', async () => {
    expect(await run(stored, { sbSessionId: OTHER_TILL, sbCounterId: null })).toEqual({
      sbSessionId: OTHER_TILL,
      sbCounterId: null,
    });
  });

  it.each([[null], [LOGIN]])('leaves the body alone when the stored session is %s', async (id) => {
    const tenders = [{ tdSessionId: null }];
    expect(
      await run({ sbSessionId: id, sbCounterId: null }, { sbSessionId: null, tenders }),
    ).toEqual({ sbSessionId: null, tenders: [{ tdSessionId: null }] });
  });

  it('a tender row with no real session counts as not sent; a real one stays', async () => {
    const dto = await run(stored, {
      tenders: [{ tdSessionId: null }, { tdSessionId: LOGIN }, { tdSessionId: OTHER_TILL }, {}],
    });
    expect((dto.tenders as { tdSessionId?: string }[]).map((t) => t.tdSessionId)).toEqual([
      undefined,
      undefined,
      OTHER_TILL,
      undefined,
    ]);
  });
});

describe('BillLifecycleService.amend', () => {
  it('saves a bill of a till in its till, though the body says no till', async () => {
    const header = {
      sbId: 'bill-1',
      sbAccYear: '2026-2027',
      sbStatus: 'POSTED',
      sbRevisionNo: 1,
      sbDocRegisterId: null,
      ...stored,
    };
    const applySaveInTx = jest.fn().mockRejectedValue(new Error('stop here'));
    const tx = {
      ...client(),
      $queryRaw: jest.fn().mockResolvedValue([]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      saleBillItem: { findMany: jest.fn().mockResolvedValue([]) },
      saleBill: { update: jest.fn().mockResolvedValue({ ...header, sbStatus: 'DRAFT' }) },
      txnStatusLog: { create: jest.fn(), findFirst: jest.fn().mockResolvedValue(null) },
    };
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    Object.assign(svc, {
      stock: { lockGoods: jest.fn() },
      coupons: { lock: jest.fn(async () => false) },
      couponGiving: { givenIds: jest.fn(async () => []), prepare: jest.fn(async () => false) },
      prisma: { $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
      bills: {
        lockHeader: jest.fn().mockResolvedValue(header),
        getById: jest.fn().mockResolvedValue({}),
        applySaveInTx,
      },
      salesContext: {
        resolve: jest.fn().mockResolvedValue({
          actor: 'a',
          rights: { amend: true },
          settings: { allowPostedAmend: true },
        }),
      },
      assertUnwindable: jest.fn(),
      assertNumbersGone: jest.fn(), // e-invoice phase 2 splits it from the line above
      unwind: jest.fn().mockResolvedValue({ restateVoucherId: null }),
    });

    await expect(
      (svc as unknown as { amend: (d: unknown) => Promise<unknown> }).amend({
        sbId: 'bill-1',
        sbAccYear: '2026-2027',
        baseRevision: 1,
        editRemark: 'more',
        sbSessionId: null,
        sbCounterId: null,
        tenders: [{ tdAmount: 10, tdSessionId: null }],
      }),
    ).rejects.toThrow('stop here');

    expect(applySaveInTx.mock.calls[0][2]).toMatchObject({
      sbSessionId: TILL,
      sbCounterId: COUNTER,
      tenders: [{ tdAmount: 10, tdSessionId: undefined }],
    });
  });
});
