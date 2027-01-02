import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';
import { GIVE_NOTES } from '../coupon/coupon-give.rule';
import { giveWarnings } from './bill-coupons';
import { BillLifecycleService } from './bill-lifecycle.service';

const KEYS = { sbCompanyId: 'co', sbBranchId: 'br', sbAccYear: '2026-2027' };
const GIVING = { billId: 'b', companyId: 'co', branchId: 'br', accYear: '2026-2027' };
const CTX = {
  actor: 'VKPOS',
  businessToday: '2026-12-26',
  rights: { amend: true },
  settings: { defaultCustomerId: 'walk-in', allowPostedAmend: true },
};
const NOTE = GIVE_NOTES.customerNeeded();

/** The bill service with every part it calls written down in order. */
const setup = (over: { gives?: boolean; given?: string[]; bill?: object } = {}) => {
  const calls: string[] = [];
  const say =
    (word: string, answer: unknown = undefined) =>
    (..._a: unknown[]) => (calls.push(word), Promise.resolve(answer));
  const bill = {
    ...KEYS,
    sbId: 'b',
    sbStatus: 'POSTED',
    sbCustId: 'ravi',
    sbRevisionNo: 1,
    sbClientUuid: null,
    ...over.bill,
  };
  const giving = {
    prepare: jest.fn(say('prepare', over.gives ?? true)),
    lockCustomer: jest.fn(say('customer')),
    givenIds: jest.fn(say('given', over.given ?? [])),
    settle: jest.fn(say('settle', { given: [], notes: [NOTE] })),
    cancel: jest.fn(say('take back', { cancelled: 1, notes: [NOTE] })),
  };
  const coupons = { lock: jest.fn(say('coupons', false)) };
  const parts = {
    couponGiving: giving,
    coupons,
    prisma: {
      $transaction: async (fn: (tx: unknown) => unknown) => (calls.push('begin'), fn(tx)),
    },
    bills: {
      prepareSave: jest.fn(),
      lockHeader: jest.fn(say('header', bill)),
      createBillInTx: jest.fn(say('save', bill)),
      updateBillInTx: jest.fn(say('save', bill)),
      getById: jest.fn(async () => ({ sbId: 'b' })),
    },
    salesContext: {
      settings: jest.fn(async () => CTX.settings),
      resolve: jest.fn(async () => CTX),
    },
    stock: { lockGoods: jest.fn(say('goods')) },
    afterPost: jest.fn(),
    withGodownSlips: jest.fn(async (p: unknown) => p),
    postDraftInTx: jest.fn(say('post', { couponNotes: [NOTE] })),
    assertUnwindable: jest.fn(),
    assertNumbersGone: jest.fn(),
    unwind: jest.fn(
      (..._a: unknown[]) => (calls.push('unwind'), Promise.reject(new Error('stop here'))),
    ),
  };
  const tx = {
    saleBillItem: { findMany: jest.fn(async () => []) },
    $queryRaw: jest.fn(async () => []),
  };
  const svc = Object.assign(
    Object.create(BillLifecycleService.prototype) as object,
    parts,
  ) as never as Record<string, (...a: unknown[]) => Promise<Record<string, unknown>>>;
  return { svc, calls, giving, coupons, parts, tx };
};

describe('a bill gives coupons — post', () => {
  it('makes numbers before the transaction, holds the customer right after the header', async () => {
    const { svc, calls, parts, giving } = setup();
    const answer = await svc.post({ ...KEYS, sbId: 'b' });
    expect(calls).toEqual(['prepare', 'begin', 'header', 'customer', 'post']);
    expect(giving.lockCustomer.mock.calls[0][1]).toEqual({
      companyId: 'co',
      custId: 'ravi',
      isWalkIn: false,
    });
    expect(parts.postDraftInTx.mock.calls[0][2]).toMatchObject({ giveCoupons: true });
    expect(answer.warnings).toEqual(giveWarnings([NOTE]));
  });

  it('a company without such a coupon: the one look, no lock', async () => {
    const { svc, calls, parts } = setup({ gives: false });
    await svc.post({ ...KEYS, sbId: 'b' });
    expect(calls).toEqual(['prepare', 'begin', 'header', 'post']);
    expect(parts.postDraftInTx.mock.calls[0][2]).toMatchObject({ giveCoupons: false });
  });

  it('a repeated post tells nothing again', async () => {
    const { svc, parts } = setup();
    parts.postDraftInTx.mockResolvedValue(null as never);
    expect((await svc.post({ ...KEYS, sbId: 'b' })).warnings).toEqual([]);
  });

  it('the walk-in customer is named as one', async () => {
    const { svc, giving } = setup({ bill: { sbCustId: 'walk-in' } });
    await svc.post({ ...KEYS, sbId: 'b' });
    expect(giving.lockCustomer.mock.calls[0][1]).toMatchObject({ isWalkIn: true });
  });
});

describe('a bill gives coupons — save and post in one call', () => {
  it('holds the customer, then the coupons used, before the bill number is drawn', async () => {
    const { svc, calls } = setup();
    const answer = await svc.saveAndPost({
      ...KEYS,
      sbCustId: 'ravi',
      sbCoupons: [{ lcpCode: 'PG1' }],
    });
    expect(calls).toEqual(['prepare', 'begin', 'customer', 'coupons', 'save', 'header', 'post']);
    expect(answer.warnings).toHaveLength(1);
  });

  it('a stored draft: its header first', async () => {
    const { svc, calls } = setup();
    await svc.saveAndPost({ ...KEYS, sbId: 'b' });
    expect(calls).toEqual(['prepare', 'begin', 'header', 'customer', 'save', 'header', 'post']);
  });

  it('a bill of the phone gives none: it calls saveAndPostInTx without the word', async () => {
    const { svc, calls, parts, tx } = setup();
    await svc.saveAndPostInTx(tx, { ...KEYS, sbCustId: 'ravi' });
    expect(calls).toEqual(['save', 'header', 'post']);
    expect(parts.postDraftInTx.mock.calls[0][2]).toMatchObject({ giveCoupons: false });
  });
});

describe('a bill gives coupons — amend', () => {
  const amend = async (s: ReturnType<typeof setup>, dto: object = {}) => {
    await expect(
      s.svc.amend({ ...KEYS, sbId: 'b', baseRevision: 1, editRemark: 'Wrong', items: [], ...dto }),
    ).rejects.toThrow('stop here');
    return s;
  };

  it('holds the NEW customer, then used and given numbers together, before the goods', async () => {
    const { calls, giving, coupons } = await amend(setup({ given: ['n1', 'n2'] }), {
      sbCustId: 'mala',
      sbCoupons: [{ lcpCode: 'PG1' }],
    });
    expect(calls).toEqual([
      'prepare',
      'begin',
      'header',
      'customer',
      'given',
      'coupons',
      'goods',
      'unwind',
    ]);
    expect(giving.prepare.mock.calls[0][0]).toEqual({ ...GIVING, billDate: null });
    expect(giving.lockCustomer.mock.calls[0][1]).toMatchObject({ custId: 'mala' });
    expect(coupons.lock.mock.calls[0].slice(2)).toEqual([['PG1'], '2026-12-26', ['n1', 'n2']]);
  });

  it('a phone bill, and a company without such a coupon, hold nothing', async () => {
    const plain = ['prepare', 'begin', 'header', 'coupons', 'goods', 'unwind'];
    expect((await amend(setup({ bill: { sbClientUuid: 'phone' } }))).calls).toEqual(plain);
    expect((await amend(setup({ gives: false }))).calls).toEqual(plain);
  });
});

describe('a bill gives coupons — the look before the transaction', () => {
  it('knows the bill, the date it sends, and asks the right of the save', async () => {
    const { svc, giving, parts } = setup({ gives: false });
    const rights = jest.fn(async () => ({ post: true, amend: false }));
    Object.assign(parts.salesContext, { rights });
    await svc.saveAndPost({ ...KEYS, sbBillDate: '2026-12-20' });
    await svc.amend({ ...KEYS, sbId: 'b', baseRevision: 1, items: [] }).catch(() => undefined);
    const [first, second] = giving.prepare.mock.calls;
    expect(first[0]).toEqual({ ...GIVING, billId: null, billDate: '2026-12-20' });
    expect(rights).not.toHaveBeenCalled();
    expect(await (first[1] as () => Promise<boolean>)()).toBe(true);
    expect(await (second[1] as () => Promise<boolean>)()).toBe(false);
  });
});

describe('a bill gives coupons — cancel and void', () => {
  it('locks used and given together before the goods, and takes the given back after the unwind', async () => {
    const { svc, calls, tx, parts, giving, coupons } = setup({ given: ['n1'] });
    parts.unwind.mockImplementation(() => (calls.push('unwind'), Promise.resolve({})) as never);
    giving.cancel.mockImplementation(
      () => (calls.push('take back'), Promise.reject(new Error('end'))),
    );
    const bill = { ...KEYS, sbId: 'b', sbStatus: 'POSTED' };
    await expect(svc.cancelIn(tx, bill, CTX, 'Wrong bill', new Date())).rejects.toThrow('end');
    expect(calls).toEqual(['given', 'coupons', 'goods', 'unwind', 'take back']);
    expect(coupons.lock.mock.calls[0][4]).toEqual(['n1']);
    expect(giving.cancel.mock.calls[0].slice(1)).toEqual([GIVING, 'Wrong bill']);
  });
});

describe('a bill gives coupons — what is asked and told', () => {
  it('the amount, the TCS and the walk-in customer go to the giving', async () => {
    const { svc, giving, tx } = setup();
    const snap = {
      refno: 'D3/1',
      billDate: '2026-12-20',
      custId: 'walk-in',
      billAmt: 7070,
      tcsAmt: 70,
    };
    const before = { custId: 'ravi', paid: new Prisma.Decimal(7000) };
    const notes = await svc.settleCoupons(tx, { ...KEYS, sbId: 'b' }, snap, CTX, before);
    expect(notes).toEqual([NOTE]);
    expect(giving.settle.mock.calls[0][1]).toEqual({
      ...GIVING,
      billRefno: 'D3/1',
      billDate: '2026-12-20',
      before,
      custId: 'walk-in',
      isWalkIn: true,
      billAmt: new Prisma.Decimal(7070),
      tcsAmt: new Prisma.Decimal(70),
    });
  });

  it('every note is a warning that refuses nothing, and has its wording row', () => {
    const notes = [
      NOTE,
      GIVE_NOTES.offline(),
      GIVE_NOTES.noNumbers(2),
      GIVE_NOTES.failed(),
      GIVE_NOTES.noDays('PONGAL'),
      GIVE_NOTES.givenCancelled(['PG1', 'PG2']),
      GIVE_NOTES.givenUsed('PG1', 'D3/2'),
    ];
    const file = join(process.cwd(), 'prisma/seed/Error_Messages.json');
    const seed = readFileSync(file, 'utf8');
    for (const w of giveWarnings(notes)) {
      expect(w).toMatchObject({ level: 'INFO', overridable: false, field: 'couponsGiven' });
      expect(seed).toContain(`"code": "${w.code}"`);
    }
  });
});
