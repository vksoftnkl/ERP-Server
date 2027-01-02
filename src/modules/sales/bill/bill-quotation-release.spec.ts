import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { askCancel as answerOf } from '../../../common/posting/cancel-question';
import { QuotationService } from '../quotation/quotation.service';
import { BillLifecycleService } from './bill-lifecycle.service';
import { BillVoidService } from './bill-void.service';
import { BillService } from './bill.service';

jest.mock('src/modules/purchase/sister/purchase-sister', () => ({
  assertSaleBillNotPulled: jest.fn(),
}));
jest.mock('../../accountsModule/reconcile/books-reconcile.guard', () => ({
  assertBooksReconcile: jest.fn(),
}));

jest.mock('../../../common/posting/rights', () => ({
  ...jest.requireActual<object>('../../../common/posting/rights'),
  loadRights: jest.fn(async () => ({ override: false })),
}));

/**
 * A bill that is cancelled, voided or deleted gives its quotation back.
 * BillVoidService, BillLifecycleService.cancelIn, BillService and QuotationService are the real ones,
 * on a small store whose $transaction puts everything back when it is refused.
 */
const QUOTE = '019c6f6c-be87-7a11-8905-36092c46fa01';
const YEAR = '2026-2027';
const USER = '019c6f6c-be87-7a11-8905-36092c46fa02';
const KEYS = { sbCompanyId: 'co', sbBranchId: 'br', sbAccYear: YEAR };

type Row = Record<string, unknown>;
interface Store {
  quotes: Row[];
  bills: Row[];
  trail: Row[];
  audit: Row[];
}

const matches = (row: Row, where: Row): boolean =>
  Object.entries(where).every(([key, want]) =>
    want !== null && typeof want === 'object' && 'not' in want
      ? row[key] !== want.not
      : row[key] === want,
  );

const billRow = (sbId: string, over: Row = {}): Row => ({
  ...KEYS,
  sbId,
  sbBillRefno: sbId,
  sbStatus: 'POSTED',
  sbIsDeleted: false,
  sbBillAmt: new Prisma.Decimal(212),
  sbSrcDocType: 'QUOTATION',
  sbSrcDocId: QUOTE,
  sbSrcDocYear: YEAR,
  sbCreatedOn: new Date(sbId === 'bill-1' ? '2027-01-01T05:00:00Z' : '2027-01-01T06:00:00Z'),
  ...over,
});

/** The service with only what these calls touch. */
const made = <T extends object>(prototype: T, parts: object): T =>
  Object.assign(Object.create(prototype) as T, parts);

function setup(over: { quote?: Row | null; bills?: Row[]; from?: string } = {}) {
  let store: Store = {
    quotes:
      over.quote === null
        ? []
        : [
            {
              sqId: QUOTE,
              sqAccYear: YEAR,
              sqQuoteRefno: 'Q0358',
              sqQuoteSlno: 358n,
              sqStatus: 'CONVERTED',
              sqConvertedDocType: 'SALE_BILL',
              sqConvertedDocId: 'bill-1',
              sqConvertedOn: new Date('2027-01-01T05:00:00Z'),
              sqIsDeleted: false,
              ...over.quote,
            },
          ],
    bills: over.bills ?? [billRow('bill-1')],
    trail: [
      {
        tslSrcModule: 'SALES',
        tslSrcDocType: 'QUOTATION',
        tslSrcDocId: QUOTE,
        tslAccYear: YEAR,
        tslFromStatus: over.from ?? 'SENT',
        tslToStatus: 'CONVERTED',
        tslSeqNo: 2,
        tslIsDeleted: false,
      },
    ],
    audit: [],
  };
  const steps: string[] = [];
  const tx = {
    $queryRaw: jest.fn(async (sql: TemplateStringsArray) => {
      if (sql.join('?').includes('sales.sale_quotation')) steps.push('lock quotation');
      return [];
    }),
    saleQuotation: {
      // A copy, as a read is: the write after it must not change what was read.
      findFirst: jest.fn(async ({ where }: { where: Row }) => {
        const row = store.quotes.find((q) => matches(q, where));
        return row ? { ...row } : null;
      }),
      updateMany: jest.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const hit = store.quotes.filter((q) => matches(q, where));
        hit.forEach((q) => Object.assign(q, data));
        return { count: hit.length };
      }),
    },
    saleBill: {
      findFirst: jest.fn(
        async ({ where }: { where: Row }) =>
          store.bills
            .filter((b) => matches(b, where))
            .sort((a, b) => Number(a.sbCreatedOn) - Number(b.sbCreatedOn))[0] ?? null,
      ),
      update: jest.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const { sbId } = where.sbId_sbAccYear as { sbId: string };
        const row = store.bills.find((b) => b.sbId === sbId) as Row;
        steps.push('bill written');
        return Object.assign(row, data);
      }),
    },
    saleBillItem: { findMany: jest.fn(async () => []) },
    txnStatusLog: {
      // The newest step that fits.
      findFirst: jest.fn(
        async ({ where }: { where: Row }) =>
          store.trail.filter((t) => matches(t, where)).slice(-1)[0] ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Row }) => {
        store.trail.push({ tslIsDeleted: false, ...data });
        return data;
      }),
    },
    deviceMaster: { findFirst: jest.fn(async () => null) },
    tillSession: {
      findFirst: jest.fn(async () => ({
        tssId: 's',
        tssSessionNo: 'S1',
        tssStatus: 'OPEN',
        tssOperatorId: USER,
      })),
    },
    tillVoid: {
      findFirst: jest.fn(async () => null),
      count: jest.fn(async () => 0),
      create: jest.fn(async ({ data }: { data: Row }) => data),
    },
    tillReason: {
      findFirst: jest.fn(async () => ({ trsId: 'r', trsName: 'Wrong bill', trsNeedsNote: false })),
    },
  };
  /** The connection outside the transaction: it opens one and is good for nothing else. */
  const root = new Proxy(
    {
      $transaction: async (run: (client: unknown) => Promise<unknown>) => {
        const before = structuredClone({
          ...store,
          bills: store.bills.map((b) => ({ ...b, sbBillAmt: Number(b.sbBillAmt) })),
        });
        try {
          return await run(tx);
        } catch (error) {
          store = before;
          throw error;
        }
      },
    },
    {
      get: (target, key) => {
        if (key in target) return Reflect.get(target, key) as unknown;
        throw new Error(`used outside the transaction: ${String(key)}`);
      },
    },
  );
  const audit = {
    logEntityChange: jest.fn(async (entry: Row, client: unknown) => {
      expect(client).toBe(tx);
      store.audit.push(entry);
    }),
  };
  const quotations = new QuotationService(
    root as never,
    audit as never,
    { getUserId: () => USER } as never,
  );
  const ctx = {
    actor: USER,
    actorName: 'vk',
    rights: { cancel: true },
    businessToday: '2027-01-02',
  };
  const salesContext = {
    actor: () => USER,
    actorName: async () => 'vk',
    resolve: async () => ctx,
  };
  const bills = made(BillService.prototype, {
    prisma: root,
    quotationService: quotations,
    salesContext,
    saleOrderService: { syncOrderFulfilment: jest.fn() },
    chargeDetailService: { syncDocumentCharges: jest.fn() },
    tenderDetailService: { syncDocumentTenders: jest.fn() },
    transportBand: { remove: jest.fn() },
    auditLogService: audit,
    lockHeader: async (_tx: unknown, keys: { sbId: string }) => ({
      ...store.bills.find((b) => b.sbId === keys.sbId),
    }),
    toPayload: (bill: Row) => ({ sbId: bill.sbId }),
  });
  const numbersGone = jest.fn(async () => {
    steps.push('number asked');
  });
  const lifecycle = made(BillLifecycleService.prototype, {
    prisma: root,
    bills,
    audit,
    salesContext,
    till: { assertCancellable: jest.fn() },
    stock: { lockGoods: jest.fn(async () => void steps.push('goods')) },
    coupons: { lock: jest.fn(async () => false) },
    couponGiving: { givenIds: jest.fn(async () => []) },
    deliveryStatus: { recompute: jest.fn() },
    liveSessionOf: jest.fn(async () => null),
    assertUnwindable: jest.fn(),
    unwind: jest.fn(async () => ({ reversalRefno: null, reversalVoucherId: null })),
    afterStatusChange: jest.fn(),
    assertNumbersGone: numbersGone,
  });
  const voids = made(BillVoidService.prototype, {
    prisma: root,
    bills,
    lifecycle,
    salesContext,
    sessionOf: async () => ({ tssId: 's', tssSessionNo: 'S1', tssStatus: 'OPEN' }),
    callerOf: () => ({ deviceId: null }),
    lockSession: async () => ({ tssId: 's' }),
    evidence: async () => ({ voidNo: 1, cashAmount: new Prisma.Decimal(0) }),
    approvals: { assessGate: async () => ({ state: 'NONE' }), settleGate: async () => null },
    events: { log: jest.fn() },
    response: async () => ({ voided: true }),
  });
  const quoteSteps = () => store.trail.slice(1).filter((t) => t.tslSrcDocType === 'QUOTATION');
  return {
    steps,
    quotations,
    bills,
    lifecycle,
    voids,
    numbersGone,
    root,
    store: () => store,
    quote: () => store.quotes[0],
    quoteSteps,
    quoteAudits: () => store.audit.filter((a) => a.tableName === 'sale_quotation'),
    cancel: (sbId = 'bill-1') => lifecycle.cancel({ ...KEYS, sbId, reason: 'Wrong' }),
    voidBill: (sbId = 'bill-1') => voids.void({ ...KEYS, sbId, reasonId: 'r' }),
    remove: (sbId = 'bill-1') => bills.deleteDraft({ ...KEYS, sbId }),
  };
}

const BACK = (sqStatus: string) => ({
  sqStatus,
  sqConvertedDocType: null,
  sqConvertedDocId: null,
  sqConvertedOn: null,
});

describe('a bill that goes gives its quotation back', () => {
  it.each(['DRAFT', 'SENT', 'ACCEPTED'])('cancelled: back to %s, where it was', async (from) => {
    const t = setup({ from });
    await t.cancel();
    expect(t.store().bills[0].sbStatus).toBe('CANCELLED');
    expect(t.quote()).toMatchObject(BACK(from));
    expect(t.quoteSteps()).toMatchObject([{ tslFromStatus: 'CONVERTED', tslToStatus: from }]);
    expect(t.quoteAudits()).toHaveLength(1);
  });

  it('locks the quotation before the goods, and asks the GST number last', async () => {
    const t = setup();
    await t.cancel();
    expect(t.steps).toEqual([
      'lock quotation',
      'goods',
      'bill written',
      'lock quotation',
      'number asked',
    ]);
  });

  it('voided: once, through cancelIn', async () => {
    const t = setup();
    const release = jest.spyOn(t.bills, 'releaseQuotation');
    await expect(t.voidBill()).resolves.toEqual({ voided: true });
    expect(release).toHaveBeenCalledTimes(1);
    expect(t.quote()).toMatchObject(BACK('SENT'));
    expect(t.quoteSteps()).toHaveLength(1);
    expect(t.quoteAudits()).toHaveLength(1);
  });

  it('a draft deleted', async () => {
    const t = setup({ bills: [billRow('bill-1', { sbStatus: 'DRAFT' })] });
    await expect(t.remove()).resolves.toEqual({ sbId: 'bill-1', deleted: true });
    expect(t.quote()).toMatchObject(BACK('SENT'));
  });

  it('billed twice: converted until the second goes too', async () => {
    const t = setup({ bills: [billRow('bill-1'), billRow('bill-2')] });
    await t.cancel('bill-1');
    expect(t.quote()).toMatchObject({ sqStatus: 'CONVERTED', sqConvertedDocId: 'bill-2' });
    expect(t.quoteSteps()).toHaveLength(0);
    await t.cancel('bill-2');
    expect(t.quote()).toMatchObject(BACK('SENT'));
  });

  it.each([
    ['deleted', { sqIsDeleted: true }],
    ['not there', null],
  ])('a quotation %s stops neither a cancel, a void nor a delete', async (_what, quote) => {
    const cancelled = setup({ quote });
    await cancelled.cancel();
    const voided = setup({ quote });
    await voided.voidBill();
    const deleted = setup({ quote, bills: [billRow('bill-1', { sbStatus: 'DRAFT' })] });
    await deleted.remove();
    expect(cancelled.store().bills[0].sbStatus).toBe('CANCELLED');
    expect(voided.store().bills[0].sbStatus).toBe('CANCELLED');
    expect(deleted.store().bills[0].sbIsDeleted).toBe(true);
    for (const t of [cancelled, voided, deleted]) {
      expect(t.quoteSteps()).toHaveLength(0);
      expect(t.quoteAudits()).toHaveLength(0);
    }
  });

  it('a bill of no quotation touches none', async () => {
    const t = setup({ bills: [billRow('bill-1', { sbSrcDocType: null, sbSrcDocId: null })] });
    await t.cancel();
    expect(t.steps).not.toContain('lock quotation');
    expect(t.quote()).toMatchObject({ sqStatus: 'CONVERTED' });
  });
});

describe('a cancel that is only asked, or refused, leaves the quotation as it was', () => {
  const unchanged = (t: ReturnType<typeof setup>) => {
    expect(t.store().bills[0].sbStatus).toBe('POSTED');
    expect(t.quote()).toMatchObject({ sqStatus: 'CONVERTED', sqConvertedDocId: 'bill-1' });
    expect(t.store().trail).toHaveLength(1);
    expect(t.store().audit).toHaveLength(0);
  };
  const KEY = { id: 'bill-1', companyId: 'co', branchId: 'br', accYear: YEAR } as never;

  it('asked as a cancel: it got as far as the quotation, and all is rolled back', async () => {
    const t = setup();
    const release = jest.spyOn(t.bills, 'releaseQuotation');
    await expect(t.lifecycle.askCancel(KEY)).resolves.toMatchObject({ possible: true });
    expect(release).toHaveBeenCalledTimes(1);
    unchanged(t);
  });

  it('asked as a void', async () => {
    const t = setup();
    const release = jest.spyOn(t.bills, 'releaseQuotation');
    await expect(
      answerOf(() => t.voids.void({ ...KEYS, sbId: 'bill-1', reasonId: '' }, true), 'VOID'),
    ).resolves.toMatchObject({ possible: true, by: 'VOID' });
    expect(release).toHaveBeenCalledTimes(1);
    unchanged(t);
  });

  it('refused by a living number', async () => {
    const t = setup();
    t.numbersGone.mockRejectedValue(new HttpException('e-invoice live', 409));
    await expect(t.cancel()).rejects.toThrow('e-invoice live');
    unchanged(t);
  });
});
