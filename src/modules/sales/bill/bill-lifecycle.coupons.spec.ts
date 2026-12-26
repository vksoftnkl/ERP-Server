import { createGuardContext } from '../posting/types/posting.types';
import { BillLifecycleService } from './bill-lifecycle.service';

const KEYS = { sbCompanyId: 'co', sbBranchId: 'br', sbAccYear: '2026-2027' };
const CTX = {
  actor: 'VKPOS',
  userId: 'u',
  businessToday: '2026-12-26',
  settings: { defaultCustomerId: null, roundOffStep: 1 },
};
const service = (parts: object) =>
  Object.assign(Object.create(BillLifecycleService.prototype) as object, parts) as never as Record<
    string,
    (...a: unknown[]) => Promise<unknown>
  >;

describe('coupons — a bill saved and posted in one call', () => {
  const run = async (dto: object) => {
    const calls: string[] = [];
    const svc = service({
      bills: {
        prepareSave: jest.fn(),
        lockHeader: jest.fn(async () => calls.push('header')),
        createBillInTx: jest.fn(async () => calls.push('save')),
        applySaveInTx: jest.fn(async () => calls.push('save')),
      },
      coupons: {
        lock: jest.fn(async (_tx: unknown, _bill: unknown, codes: string[]) =>
          calls.push(`coupons ${codes.join()}`),
        ),
      },
      postDraftInTx: jest.fn(async () => calls.push('post')),
    });
    await svc.saveAndPostInTx({}, { ...KEYS, ...dto });
    return calls;
  };

  it('no coupon key: nothing is asked (the phone and an older desktop)', async () => {
    expect(await run({})).toEqual(['save', 'header', 'post']);
    expect(await run({ sbCoupons: [] })).toEqual(['save', 'header', 'post']);
  });

  it('holds the coupons before the bill number is drawn', async () => {
    expect(await run({ sbCoupons: [{ lcpCode: 'PG1' }] })).toEqual([
      'coupons PG1',
      'save',
      'header',
      'post',
    ]);
  });
});

describe('coupons — cancel and void', () => {
  const run = async (hasCoupon: boolean) => {
    const calls: string[] = [];
    const svc = service({
      assertUnwindable: jest.fn(),
      couponGiving: {
        givenIds: jest.fn(async () => []),
        dropFreed: jest.fn(async (_t: unknown, _b: unknown, ids: string[]) => {
          calls.push(`drop ${ids.join()}`);
          throw new Error('stop here');
        }),
      },
      coupons: {
        lock: jest.fn(async () => (calls.push('lock'), hasCoupon)),
        reverse: jest.fn(async (_t: unknown, _b: unknown, _s: unknown, why: string) => {
          calls.push(`free: ${why}`);
          return ['n1'];
        }),
      },
      stock: {
        lockGoods: jest.fn(async () => calls.push('goods')),
        registeredDevice: jest.fn(async () => null),
      },
      unwind: jest.fn(async () => (calls.push('unwind'), { reversalVoucherId: null })),
    });
    const tx = {
      saleBillItem: { findMany: jest.fn(async () => []) },
      $queryRaw: jest.fn(async () => []),
    };
    const bill = { ...KEYS, sbId: 'b', sbStatus: 'POSTED' };
    await svc.cancelIn(tx, bill, CTX, 'Wrong bill', new Date()).catch(() => undefined);
    return calls;
  };

  it('locks first and frees the coupon after the unwind', async () => {
    expect(await run(true)).toEqual(['lock', 'goods', 'unwind', 'free: Wrong bill', 'drop n1']);
  });

  it('a bill without a coupon frees nothing', async () => {
    expect(await run(false)).toEqual(['lock', 'goods', 'unwind']);
  });
});

describe('coupons — a client that does not send them', () => {
  const findFirst = jest.fn();
  const run = async (dto: Record<string, unknown>, stored: object) => {
    findFirst.mockResolvedValue({ sbRoundOffStep: 0.5, ...stored });
    const svc = service({
      prisma: {
        saleBill: { findFirst },
        saleBillItem: { findMany: jest.fn(async () => [{ sbiId: 'l1', sbiCouponAmt: 84.75 }]) },
      },
      coupons: { ofBill: jest.fn(async () => [{ lcpCode: 'PG1', amount: 100, lcbName: 'P' }]) },
    });
    await svc.keepCoupons(dto);
    return dto;
  };
  const sent = (over: object = {}) => ({
    ...KEYS,
    sbId: 'b',
    items: [{ sbiId: 'l1' }, { sbiId: undefined }] as { sbiId?: string; sbiCouponAmt?: number }[],
    ...over,
  });

  it('keeps those of a posted bill, with the parts of its lines', async () => {
    const dto = await run(sent(), { sbStatus: 'POSTED', sbDraftCoupons: null });
    expect(dto.sbCoupons).toEqual([{ lcpCode: 'PG1', amount: 100 }]);
    expect((dto.items as { sbiCouponAmt?: number }[]).map((i) => i.sbiCouponAmt)).toEqual([
      84.75,
      undefined,
    ]);
  });

  it('keeps those of a draft', async () => {
    const draft = { sbStatus: 'DRAFT', sbDraftCoupons: [{ lcpCode: 'PG2', amount: 5 }] };
    expect((await run(sent(), draft)).sbCoupons).toEqual([{ lcpCode: 'PG2', amount: 5 }]);
  });

  it('reads the bill of this company and branch only', async () => {
    await run(sent(), { sbStatus: 'DRAFT', sbDraftCoupons: null });
    expect(findFirst.mock.lastCall[0].where).toMatchObject(KEYS);
  });

  it('a round off step left out is the one of the saved bill, as the save keeps it', async () => {
    const draft = { sbStatus: 'DRAFT', sbDraftCoupons: null };
    expect((await run(sent({ sbCoupons: [] }), draft)).sbRoundOffStep).toBe(0.5);
    expect((await run(sent({ sbRoundOffStep: 1 }), draft)).sbRoundOffStep).toBe(1);
  });

  it('[] takes them off', async () => {
    const dto = await run(sent({ sbCoupons: [] }), { sbStatus: 'POSTED', sbDraftCoupons: null });
    expect(dto.sbCoupons).toEqual([]);
  });
});

describe('coupons — the guard', () => {
  const snap = (over: object = {}) => ({
    items: [],
    tenders: [],
    charges: [],
    coupons: [{ lcpCode: 'PG1', amount: 100 }],
    ...over,
  });
  const run = async (s: object, judged: object) => {
    const judge = jest.fn(async () => ({
      refusals: [],
      warnings: [],
      uses: [],
      schemeIds: [],
      ...judged,
    }));
    const g = createGuardContext({ throwOnRefusal: false });
    await service({ coupons: { judge } }).guardCoupons({}, s, CTX, g);
    return { judge, g };
  };

  it('a bill without a coupon asks nothing', async () => {
    const { judge, g } = await run(snap({ coupons: [] }), {});
    expect(judge).not.toHaveBeenCalled();
    expect(g.refusals).toEqual([]);
  });

  it('refuses with the wording variant of the reason', async () => {
    const reason = { code: 'SALES_COUPON_BLOCKED', message: 'm', params: {}, status: 'CANCELLED' };
    const { g } = await run(snap(), { refusals: [reason] });
    expect(g.refusals).toEqual([
      expect.objectContaining({
        code: 'SALES_COUPON_BLOCKED',
        field: 'sbCoupons',
        status: 'CANCELLED',
      }),
    ]);
  });

  it('refuses a coupon part that no coupon explains', async () => {
    const { g } = await run(snap({ coupons: [], items: [{ couponAmt: 5, billSchAmt: 5 }] }), {});
    expect(g.refusals.map((r) => r.code)).toEqual(['SALES_COUPON_CHANGED']);
  });
});

describe('coupons — the uses of a post and an amend', () => {
  const run = async (isAmend: boolean) => {
    const calls: string[] = [];
    const svc = service({
      stock: { registeredDevice: jest.fn(async () => null) },
      coupons: {
        reverse: jest.fn(async () => (calls.push('back'), ['n1'])),
        record: jest.fn(async (_t: unknown, _b: unknown, _u: unknown, s: { custId: string }) =>
          calls.push(`use ${s.custId}`),
        ),
      },
      couponGiving: {
        dropFreed: jest.fn(async (_t: unknown, _b: unknown, ids: string[]) =>
          calls.push(`drop ${ids.join()}`),
        ),
      },
    });
    const snap = { refno: 'D3/1', custId: 'ravi', billAmt: 100, couponUses: [{ lcpId: 'n1' }] };
    await svc.writeCouponUses({}, { ...KEYS, sbId: 'b' }, snap, CTX, isAmend);
    return calls;
  };

  it('an amend judges a freed coupon only after the new uses are written', async () => {
    expect(await run(true)).toEqual(['back', 'use ravi', 'drop n1']);
  });

  it('a post takes nothing back', async () => {
    expect(await run(false)).toEqual(['use ravi', 'drop ']);
  });
});

describe('coupons — who and where of a use', () => {
  it('a device that is not registered falls back as the stock does', async () => {
    const registeredDevice = jest.fn(async () => 'counter');
    const bill = { sbDeviceId: 'gone' };
    const stamp = await service({ stock: { registeredDevice } }).couponStamp({}, bill, CTX);
    expect(registeredDevice).toHaveBeenCalledWith({}, 'gone');
    expect(stamp).toMatchObject({ deviceId: 'counter', day: '2026-12-26' });
  });
});

describe('coupons — beside the offers', () => {
  const line = (over: object) => ({
    schemeId: 'offer',
    taxableAmt: 100,
    qty: 1,
    schDiscAmt: 0,
    billSchAmt: 0,
    isFree: false,
    freeType: null,
    ...over,
  });

  it('an offer is not counted for the coupon part or the coupon’s free item', () => {
    const applied = service({}).promoApplied({
      items: [
        line({ schDiscAmt: 10, billSchAmt: 25, couponAmt: 20 }),
        line({ schemeId: 'hidden', isFree: true, taxableAmt: 0 }),
      ],
      couponSchemeIds: ['hidden'],
    }) as unknown as { schemeId: string; benefitAmt: number }[];
    expect(applied.map((a) => [a.schemeId, a.benefitAmt])).toEqual([['offer', 15]]);
  });
});
