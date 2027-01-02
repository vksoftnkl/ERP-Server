import { Prisma, type SaleBill, type SaleBillItem } from '@prisma/client';
import { HttpException } from '@nestjs/common';
import * as guards from '../posting/sales.guards';
import { createGuardContext, SALES_ERROR_CODES } from '../posting/types/posting.types';
import { BillLifecycleService, orderLineQtys } from './bill-lifecycle.service';

/**
 * The order reservations a bill moves on post, cancel and amend
 * (afterStatusChange). The amend re-post moves them by the NET change per
 * order line: the bill's unwind gives nothing back, so taking the new lines
 * alone consumed the posted quantity a second time (2026-11-11).
 */
const SO_A = '019c6f6c-be87-7a11-8905-36092c46aa01';
const SO_B = '019c6f6c-be87-7a11-8905-36092c46bb02';
const NOW = new Date('2026-11-11T06:00:00.000Z');

const item = (o: {
  so?: string | null;
  line?: number | null;
  qty: number;
  factor?: number;
  type?: string | null;
}): SaleBillItem =>
  ({
    sbiSrcDocType: o.type === undefined ? 'SALES_ORDER' : o.type,
    sbiSrcDocId: o.so === undefined ? SO_A : o.so,
    sbiSrcDocLineNo: o.line === undefined ? 1 : o.line,
    sbiBillQty: new Prisma.Decimal(o.qty),
    sbiToBaseFactor: new Prisma.Decimal(o.factor ?? 1),
  }) as unknown as SaleBillItem;

const bill = (status: string): SaleBill =>
  ({ sbId: 'bill-1', sbAccYear: '2026-2027', sbBillRefno: 'SB/1', sbStatus: status }) as SaleBill;

/** The service with only what afterStatusChange touches. */
const harness = () => {
  const consume = jest.fn().mockResolvedValue(undefined);
  const rederiveOrderLines = jest.fn().mockResolvedValue(undefined);
  const syncOrderFulfilment = jest.fn().mockResolvedValue(undefined);
  const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
  Object.assign(svc, {
    reservations: { consume, rederiveOrderLines },
    saleOrders: { syncOrderFulfilment },
    bills: { orderRefsOf: jest.fn().mockReturnValue([]) },
    dcFulfilment: {
      dcRefsOfBill: jest.fn().mockResolvedValue([]),
      recompute: jest.fn().mockResolvedValue(undefined),
    },
  });
  const tx = {} as Prisma.TransactionClient;
  const run = (b: SaleBill, items: SaleBillItem[], prior?: SaleBillItem[]) =>
    (
      svc as unknown as {
        afterStatusChange: (...a: unknown[]) => Promise<void>;
      }
    ).afterStatusChange(tx, b, items, 'actor', NOW, prior);
  /** [orderId, lineNo, baseQty] of each consume() call. */
  const moves = () =>
    consume.mock.calls.map(([, order, qty]) => [
      (order as { docId: string }).docId,
      (order as { lineNo: number }).lineNo,
      Number(qty as Prisma.Decimal),
    ]);
  return { run, moves, consume, rederiveOrderLines, syncOrderFulfilment, tx };
};

describe('orderLineQtys', () => {
  it('signs each order-sourced line in base units and skips the rest', () => {
    const out = orderLineQtys(
      [
        item({ qty: 2, factor: 12 }),
        item({ qty: 3, type: 'DELIVERY_CHALLAN' }),
        item({ qty: 4, so: null }),
        item({ qty: 5, line: null }),
        item({ qty: 1.5, factor: 0 }),
      ],
      -1,
    );

    expect(out.map((m) => [m.docId, m.lineNo, m.baseQty.toString()])).toEqual([
      [SO_A, 1, '-24'],
      // A factor of 0 (the column default) counts as 1.
      [SO_A, 1, '-1.5'],
    ]);
  });
});

describe('BillLifecycleService.afterStatusChange — order reservations', () => {
  it('a post takes each line’s quantity', async () => {
    const h = harness();

    await h.run(bill('POSTED'), [item({ qty: 4 }), item({ line: 2, qty: 1, factor: 10 })]);

    expect(h.moves()).toEqual([
      [SO_A, 1, 4],
      [SO_A, 2, 10],
    ]);
    expect(h.syncOrderFulfilment).toHaveBeenCalledTimes(1);
  });

  it('a cancel gives each line’s quantity back', async () => {
    const h = harness();

    await h.run(bill('CANCELLED'), [item({ qty: 4 })]);

    expect(h.moves()).toEqual([[SO_A, 1, -4]]);
  });

  describe('an amend’s re-post moves the net change, never old + new', () => {
    it('quantity up: takes only the increase', async () => {
      const h = harness();

      await h.run(bill('POSTED'), [item({ qty: 7 })], [item({ qty: 4 })]);

      expect(h.moves()).toEqual([[SO_A, 1, 3]]);
    });

    it('quantity down: gives back only the decrease', async () => {
      const h = harness();

      await h.run(bill('POSTED'), [item({ qty: 2 })], [item({ qty: 4 })]);

      expect(h.moves()).toEqual([[SO_A, 1, -2]]);
    });

    it('quantity unchanged (a rate or lot change): touches no reservation', async () => {
      const h = harness();

      await h.run(bill('POSTED'), [item({ qty: 4 })], [item({ qty: 4 })]);

      expect(h.consume).not.toHaveBeenCalled();
      // The fulfilment is still re-derived.
      expect(h.syncOrderFulfilment).toHaveBeenCalledTimes(1);
    });

    it('a dropped line gives its whole quantity back; an added line from another order takes', async () => {
      const h = harness();

      await h.run(
        bill('POSTED'),
        [item({ qty: 4 }), item({ so: SO_B, line: 3, qty: 6 })],
        [item({ qty: 4 }), item({ line: 2, qty: 5 })],
      );

      expect(h.moves()).toEqual([
        [SO_B, 3, 6],
        [SO_A, 2, -5],
      ]);
    });

    it('a line split over two bill rows, or a unit change, nets in base units', async () => {
      const h = harness();

      // Posted: 1 box of 12. Now: 5 pieces + 5 pieces on two rows of the same order line.
      await h.run(
        bill('POSTED'),
        [item({ qty: 5 }), item({ qty: 5 })],
        [item({ qty: 1, factor: 12 })],
      );

      expect(h.moves()).toEqual([[SO_A, 1, -2]]);
    });

    it('a line moved from one order line to another gives back on the old and takes on the new', async () => {
      const h = harness();

      await h.run(bill('POSTED'), [item({ line: 2, qty: 4 })], [item({ line: 1, qty: 4 })]);

      expect(h.moves()).toEqual([
        [SO_A, 2, 4],
        [SO_A, 1, -4],
      ]);
    });

    it('passes exact decimals to consume()', async () => {
      const h = harness();

      await h.run(bill('POSTED'), [item({ qty: 0.3 })], [item({ qty: 0.1 })]);

      expect((h.consume.mock.calls[0][2] as Prisma.Decimal).toString()).toBe('0.2');
    });
  });
});

describe('BillLifecycleService.afterStatusChange — the orders re-derived', () => {
  it('re-derives the orders of the posted lines too after an amend (a dropped order line)', async () => {
    const h = harness();
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    const orderRefsOf = jest.fn((_b: unknown, list: SaleBillItem[]) =>
      list.map((i) => ({ srcDocId: i.sbiSrcDocId })),
    );
    Object.assign(svc, {
      reservations: { consume: jest.fn(), rederiveOrderLines: jest.fn() },
      saleOrders: { syncOrderFulfilment: h.syncOrderFulfilment },
      bills: { orderRefsOf },
      dcFulfilment: { dcRefsOfBill: jest.fn().mockResolvedValue([]), recompute: jest.fn() },
    });

    await (
      svc as unknown as { afterStatusChange: (...a: unknown[]) => Promise<void> }
    ).afterStatusChange(h.tx, bill('POSTED'), [item({ qty: 4 })], 'actor', NOW, [
      item({ qty: 4 }),
      item({ so: SO_B, qty: 2 }),
    ]);

    const refs = (h.syncOrderFulfilment.mock.calls[0][1] as { refs: { srcDocId: string }[] }).refs;
    expect(refs.map((r) => r.srcDocId)).toEqual([SO_A, SO_A, SO_B]);
  });
});

/** guardSources on its own: the source orders under their lock, and the hold. */
describe('BillLifecycleService.guardSources — the delivery hold', () => {
  const LINE = '019c6f6c-be87-7a11-8905-36092c46cc01';
  const sources = (rows: Record<string, unknown>[]) => {
    const queryRaw = jest.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('FOR UPDATE OF h')) return rows;
      if (sql.includes('SELECT soi_id, soi_order_id'))
        return [{ soi_id: LINE, soi_order_id: SO_A }];
      if (sql.includes('soi_pending_qty'))
        return [{ soi_id: LINE, soi_pending_qty: new Prisma.Decimal(100), so_status: 'CONFIRMED' }];
      return [];
    });
    return { queryRaw, tx: { $queryRaw: queryRaw } as unknown as Prisma.TransactionClient };
  };
  const HELD = {
    so_id: SO_A,
    so_order_refno: 'SO/7',
    so_status: 'CONFIRMED',
    so_delivery_hold: true,
    so_delivery_hold_reason: 'After 15th',
  };
  const snap = (qty: number, extra: Record<string, unknown>[] = []) =>
    ({
      srcDocType: 'SALES_ORDER',
      srcDocId: SO_A,
      items: [
        { srcDocType: 'SALES_ORDER', srcDocId: SO_A, srcItemId: LINE, qty, toBaseFactor: 1 },
        ...extra,
      ],
    }) as never;
  const prior = (qty: number) =>
    ({
      sbiSrcDocType: 'SALES_ORDER',
      sbiSrcDocId: SO_A,
      sbiSrcItemId: LINE,
      sbiSrcDocLineNo: 1,
      sbiBillQty: new Prisma.Decimal(qty),
      sbiToBaseFactor: new Prisma.Decimal(1),
    }) as unknown as SaleBillItem;
  const run = async (tx: Prisma.TransactionClient, s: unknown, before?: SaleBillItem[]) => {
    const g = createGuardContext({ throwOnRefusal: false });
    const svc = Object.create(BillLifecycleService.prototype) as {
      guardSources: (...a: unknown[]) => Promise<void>;
    };
    await svc.guardSources(tx, s, g, false, before);
    return g.refusals.map((r) => r.code);
  };

  it('locks the source orders FOR UPDATE, in so_id order, before reading anything else', async () => {
    const { tx, queryRaw } = sources([HELD]);

    await run(tx, snap(4));

    const first = (queryRaw.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(first).toContain('ORDER BY h.so_id');
    expect(first).toContain('FOR UPDATE OF h');
    expect(first).toContain('h.so_delivery_hold');
  });

  describe('an order of another company (review 23-12)', () => {
    const OPEN = { ...HELD, so_delivery_hold: false, so_delivery_hold_reason: null };
    const of = (company: string) => sources([{ ...OPEN, so_company_id: company }]);
    const billOf = (company: string, qty = 4) => ({ ...(snap(qty) as object), companyId: company });

    it('is refused at validate and post; the bill’s own company passes', async () => {
      expect(await run(of('co-1').tx, billOf('co-1'))).toEqual([]);
      const g = createGuardContext({ throwOnRefusal: false });
      const svc = Object.create(BillLifecycleService.prototype) as {
        guardSources: (...a: unknown[]) => Promise<void>;
      };
      await svc.guardSources(of('co-2').tx, billOf('co-1'), g, false);
      expect(g.refusals).toEqual([
        expect.objectContaining({
          code: SALES_ERROR_CODES.ORDER_NOT_OPEN,
          message: 'Order SO/7 belongs to another company',
          field: 'items',
        }),
      ]);
    });

    it('an amend of a bill that was POSTED on that order still goes through', async () => {
      expect(await run(of('co-2').tx, billOf('co-1'), [prior(4)])).toEqual([]);
      // A bill posted without it cannot take it on at its amend.
      const plain = { sbiSrcDocType: null, sbiSrcDocId: null, sbiSrcItemId: null };
      expect(await run(of('co-2').tx, billOf('co-1'), [plain as unknown as SaleBillItem])).toEqual(
        [SALES_ERROR_CODES.ORDER_NOT_OPEN],
      );
    });
  });

  describe('an order of another customer (owner 23-12: sales.allow_customer_change_on_import)', () => {
    const order = sources([
      {
        ...HELD,
        so_delivery_hold: false,
        so_delivery_hold_reason: null,
        so_company_id: 'co-1',
        so_cust_id: 'cust-A',
        so_cust_name: 'Ravi Stores',
      },
    ]);
    const billFor = (custId: string | null) => ({
      ...(snap(4) as object),
      companyId: 'co-1',
      custId,
    });
    const judge = async (
      custId: string | null,
      party?: { allowChange: boolean; priorCustId?: string | null },
      before?: SaleBillItem[],
    ) => {
      const g = createGuardContext({ throwOnRefusal: false });
      const svc = Object.create(BillLifecycleService.prototype) as {
        guardSources: (...a: unknown[]) => Promise<void>;
      };
      await svc.guardSources(order.tx, billFor(custId), g, false, before, party);
      return g.refusals;
    };
    const OFF = { allowChange: false };
    const plain = { sbiSrcDocType: null, sbiSrcDocId: null, sbiSrcItemId: null };

    it('setting off: refused at validate and post, in plain words; the order’s own customer passes', async () => {
      expect(await judge('cust-A', OFF)).toEqual([]);
      expect(await judge('cust-B', OFF)).toEqual([
        expect.objectContaining({
          code: 'SALES_BILL_ORDER_OTHER_CUSTOMER',
          message: "Order SO/7 is for Ravi Stores, not this bill's customer",
          field: 'items',
          params: { order: 'SO/7', party: 'Ravi Stores' },
        }),
      ]);
      // A bill with no customer is not the order's customer either; off is also the default.
      expect((await judge(null, OFF)).map((r) => r.code)).toEqual([
        'SALES_BILL_ORDER_OTHER_CUSTOMER',
      ]);
      expect(await judge('cust-B')).toHaveLength(1);
    });

    it('setting on: allowed, as before and as in 3.0', async () => {
      expect(await judge('cust-B', { allowChange: true })).toEqual([]);
      expect(await judge('cust-B', { allowChange: true, priorCustId: 'cust-A' }, [prior(4)])).toEqual(
        [],
      );
    });

    it('a bill POSTED on that order still amends with the setting off, for the same customer', async () => {
      expect(await judge('cust-B', { ...OFF, priorCustId: 'cust-B' }, [prior(4)])).toEqual([]);
      // A bill posted without the order cannot take it on at its amend.
      expect(
        await judge('cust-B', { ...OFF, priorCustId: 'cust-B' }, [plain as unknown as SaleBillItem]),
      ).toEqual([expect.objectContaining({ code: 'SALES_BILL_ORDER_OTHER_CUSTOMER', field: 'items' })]);
    });

    it('an amend that CHANGES the customer of an order bill is refused with the setting off (the customer lock)', async () => {
      // Posted for the order's customer, amended to another.
      expect(await judge('cust-B', { ...OFF, priorCustId: 'cust-A' }, [prior(4)])).toEqual([
        expect.objectContaining({ code: 'SALES_BILL_ORDER_OTHER_CUSTOMER', field: 'sbCustId' }),
      ]);
      // Posted for another customer (the setting was on then), amended to a third.
      expect(await judge('cust-C', { ...OFF, priorCustId: 'cust-B' }, [prior(4)])).toHaveLength(1);
      // Put back to the order's own customer: nothing to refuse.
      expect(await judge('cust-A', { ...OFF, priorCustId: 'cust-B' }, [prior(4)])).toEqual([]);
    });
  });

  it('refuses a new post on a held order', async () => {
    const { tx } = sources([HELD]);

    expect(await run(tx, snap(4))).toEqual([SALES_ERROR_CODES.ORDER_DELIVERY_HOLD]);
  });

  it.each([
    ['the same qty (a rate fix)', 4],
    ['a lower qty', 2],
  ])('lets an amend with %s through on a held order', async (_label, qty) => {
    const { tx } = sources([HELD]);

    expect(await run(tx, snap(qty), [prior(4)])).toEqual([]);
  });

  it('lets an amend that drops the held order’s line through', async () => {
    const { tx } = sources([HELD]);
    const other = { srcDocType: null, srcDocId: null, srcItemId: null, qty: 1, toBaseFactor: 1 };

    expect(await run(tx, { srcDocType: null, srcDocId: null, items: [other] }, [prior(4)])).toEqual(
      [],
    );
  });

  it('refuses an amend that raises the qty, or adds a line, from the held order', async () => {
    const { tx } = sources([HELD]);
    expect(await run(tx, snap(5), [prior(4)])).toEqual([SALES_ERROR_CODES.ORDER_DELIVERY_HOLD]);

    const added = sources([HELD]);
    const extra = {
      srcDocType: 'SALES_ORDER',
      srcDocId: SO_A,
      srcItemId: null,
      qty: 1,
      toBaseFactor: 1,
    };
    expect(await run(added.tx, snap(4, [extra]), [prior(4)])).toEqual([
      SALES_ERROR_CODES.ORDER_DELIVERY_HOLD,
    ]);
  });

  describe('the order line was deleted since the bill was posted (fault 7, 23-12-2026)', () => {
    const gone = (status: string, over: object = {}) => {
      const queryRaw = jest.fn(async (strings: TemplateStringsArray) => {
        const sql = strings.join('?');
        if (sql.includes('FOR UPDATE OF h'))
          return [{ ...HELD, so_delivery_hold: false, so_status: status }];
        if (sql.includes('soi_stands_as'))
          return [
            {
              soi_id: LINE,
              soi_order_id: SO_A,
              soi_line_no: 1,
              soi_item_id: 'rice',
              soi_stands_as: null,
            },
          ];
        if (sql.includes('SELECT soi_id, soi_order_id'))
          return [{ soi_id: LINE, soi_order_id: SO_A }];
        if (sql.includes('soi_pending_qty'))
          return [
            {
              soi_id: LINE,
              soi_pending_qty: new Prisma.Decimal(0),
              so_status: status,
              soi_is_deleted: true,
              soi_line_no: 1,
              so_order_refno: 'SO/7',
              ...over,
            },
          ];
        return [];
      });
      return { $queryRaw: queryRaw } as unknown as Prisma.TransactionClient;
    };

    it.each(['CONFIRMED', 'CANCELLED', 'COMPLETED'])(
      'the unchanged amend goes through on a %s order',
      async (status) => {
        expect(await run(gone(status), snap(4), [prior(4)])).toEqual([]);
        expect(await run(gone(status), snap(2), [prior(4)])).toEqual([]);
      },
    );

    it('taking more is refused', async () => {
      expect(await run(gone('CONFIRMED'), snap(5), [prior(4)])).toEqual([
        SALES_ERROR_CODES.ORDER_LINE_OVER,
      ]);
      expect(await run(gone('CANCELLED'), snap(5), [prior(4)])).toEqual([
        SALES_ERROR_CODES.ORDER_NOT_OPEN,
        SALES_ERROR_CODES.ORDER_LINE_OVER,
      ]);
    });

    it('a new bill or a draft on it is refused, in plain words', async () => {
      const g = createGuardContext({ throwOnRefusal: false });
      const svc = Object.create(BillLifecycleService.prototype) as {
        guardSources: (...a: unknown[]) => Promise<void>;
      };
      await svc.guardSources(gone('CONFIRMED'), snap(4), g, false);
      expect(g.refusals).toEqual([
        expect.objectContaining({
          code: 'SALES_ORDER_LINE_OVER',
          message: 'Order SO/7 no longer has line 1: take the line off the bill',
          field: 'items',
        }),
      ]);
    });
  });

  it('validate of a POSTED bill counts the quantity the bill itself holds', async () => {
    // 10 ordered, 4 on this bill, 6 pending: its amend may go to 10.
    const queryRaw = jest.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('FOR UPDATE OF h')) return [{ ...HELD, so_delivery_hold: false }];
      if (sql.includes('soi_stands_as')) return [];
      if (sql.includes('SELECT soi_id, soi_order_id'))
        return [{ soi_id: LINE, soi_order_id: SO_A }];
      if (sql.includes('soi_pending_qty'))
        return [{ soi_id: LINE, soi_pending_qty: new Prisma.Decimal(6), so_status: 'CONFIRMED' }];
      return [];
    });
    const before = { ...(prior(4) as object), sbiNetQty: new Prisma.Decimal(4) };
    const judge = async (qty: number) => {
      const g = createGuardContext({ throwOnRefusal: false });
      const svc = Object.create(BillLifecycleService.prototype) as {
        guardSources: (...a: unknown[]) => Promise<void>;
      };
      await svc.guardSources({ $queryRaw: queryRaw }, snap(qty), g, false, [before], {
        allowChange: true,
        stillPosted: true,
      });
      return g.refusals.map((r) => r.code);
    };
    expect(await judge(10)).toEqual([]);
    expect(await judge(11)).toEqual([SALES_ERROR_CODES.ORDER_LINE_OVER]);
  });

  it('still refuses an order that is not open, read under the same lock', async () => {
    const { tx } = sources([{ ...HELD, so_delivery_hold: false, so_status: 'DRAFT' }]);

    expect(await run(tx, snap(4))).toEqual([SALES_ERROR_CODES.ORDER_NOT_OPEN]);
  });
});

/** Lock order (review 2026-11-11): the source orders before any stock write. */
describe('BillLifecycleService.cancelIn — lock order', () => {
  it('locks the bill’s source orders before the unwind touches stock', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const tx = {
      $queryRaw: queryRaw,
      saleBillItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            sbiSrcDocType: 'SALES_ORDER',
            sbiSrcDocId: SO_A,
            sbiSrcItemId: '019c6f6c-be87-7a11-8905-36092c46cc01',
            sbiItemId: 'item-1',
          },
        ]),
      },
    } as unknown as Prisma.TransactionClient;
    const unwind = jest.fn().mockRejectedValue(new HttpException('stop here', 418));
    const lockGoods = jest.fn();
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    Object.assign(svc, { stock: { lockGoods }, coupons: { lock: jest.fn(async () => false) }, couponGiving: { givenIds: jest.fn(async () => []), prepare: jest.fn(async () => false) }, assertUnwindable: jest.fn(), unwind });

    await expect(
      (svc as unknown as { cancelIn: (...a: unknown[]) => Promise<unknown> }).cancelIn(
        tx,
        { ...bill('POSTED'), sbSrcDocType: 'SALES_ORDER', sbSrcDocId: SO_A },
        { actor: 'a', actorName: 'A' },
        'why',
        NOW,
      ),
    ).rejects.toThrow('stop here');

    const lockCall = queryRaw.mock.calls.findIndex((c) =>
      (c[0] as TemplateStringsArray).join('?').includes('FOR UPDATE OF h'),
    );
    expect(lockCall).toBeGreaterThanOrEqual(0);
    expect(queryRaw.mock.calls[lockCall].slice(1)).toEqual([
      [SO_A],
      ['019c6f6c-be87-7a11-8905-36092c46cc01'],
    ]);
    // Deadlock of 26-12-2026: orders, then every item, then the unwind (which draws the voucher serial).
    expect(queryRaw.mock.invocationCallOrder[lockCall]).toBeLessThan(lockGoods.mock.invocationCallOrder[0]);
    expect(lockGoods.mock.invocationCallOrder[0]).toBeLessThan(unwind.mock.invocationCallOrder[0]);
    expect(lockGoods).toHaveBeenCalledTimes(1);
    expect(lockGoods.mock.calls[0].slice(2)).toEqual([
      { itemIds: ['item-1'], orderIds: [SO_A, SO_A], orderLineIds: ['019c6f6c-be87-7a11-8905-36092c46cc01'] },
      'cancel',
    ]);
  });
});

/** Deadlock of 26-12-2026: a post holds the orders, then the goods, before the offers' rows. */
describe('BillLifecycleService.runGuards — lock order', () => {
  afterEach(() => jest.restoreAllMocks());

  const run = async (dryRun: boolean) => {
    const calls: string[] = [];
    jest.spyOn(guards, 'assertAccYearWritable').mockResolvedValue(undefined as never);
    jest.spyOn(guards, 'assertVoucherPartitionExists').mockResolvedValue(undefined as never);
    jest.spyOn(guards, 'loadDayClosed').mockResolvedValue(false as never);
    const lockGoods = jest.fn(async (..._a: unknown[]) => void calls.push('goods'));
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    Object.assign(svc, {
      stock: { lockGoods },
      guardSources: jest.fn(async () => void calls.push('orders')),
      guardCoupons: jest.fn(async () => {
        calls.push('coupons and offers');
        throw new Error('stop here');
      }),
    });
    // The guards before the sources read other tables: all of them answer empty here.
    const empty = { findFirst: jest.fn(async () => null), findMany: jest.fn(async () => []) };
    const tx = new Proxy({}, { get: (_t, k) => (k === '$queryRaw' ? jest.fn(async () => []) : empty) });
    const snap = {
      sbId: 'b1', companyId: 'c', branchId: 'b', accYear: '2026-2027', deviceId: 'd', billDate: '2026-12-26',
      custId: null, srcDocType: null, srcDocId: null, salesmanId: [], tenders: [], charges: [], billAmt: 0, taxAmt: 0,
      items: [{ itemId: 'item-1', lineNo: 1, srcDocType: 'SALES_ORDER', srcDocId: SO_A, srcItemId: 'l1', taxPerc: 0, taxableAmt: 0 }],
    };
    await (svc as unknown as { runGuards: (...a: unknown[]) => Promise<void> })
      .runGuards(tx, snap, { settings: {}, businessToday: '2026-12-26' }, { dryRun, refusals: [], warnings: [], overrides: [] }, {})
      .catch((e: Error) => calls.push(e.message));
    return { calls, lockGoods };
  };

  it('a post locks the goods after the orders and before the offers', async () => {
    const { calls, lockGoods } = await run(false);
    expect(calls).toEqual(['orders', 'goods', 'coupons and offers', 'stop here']);
    expect(lockGoods.mock.calls[0].slice(2)).toEqual([
      { itemIds: ['item-1'], orderIds: [SO_A], orderLineIds: ['l1'] },
      'post',
    ]);
  });

  it('/validate locks no goods', async () => {
    expect((await run(true)).calls).toEqual(['orders', 'coupons and offers', 'stop here']);
  });
});

describe('BillLifecycleService.amend — lock order', () => {
  it('locks the posted AND the new lines’ source orders before the unwind touches stock', async () => {
    const NEW_LINE = '019c6f6c-be87-7a11-8905-36092c46cc02';
    const queryRaw = jest.fn().mockResolvedValue([]);
    const tx = {
      $queryRaw: queryRaw,
      saleBillItem: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { sbiItemId: 'old', sbiSrcDocType: 'SALES_ORDER', sbiSrcDocId: SO_A, sbiSrcItemId: null },
          ]),
      },
    };
    const unwind = jest.fn().mockRejectedValue(new HttpException('stop here', 418));
    const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
    const lockGoods = jest.fn();
    Object.assign(svc, { stock: { lockGoods }, coupons: { lock: jest.fn(async () => false) }, couponGiving: { givenIds: jest.fn(async () => []), prepare: jest.fn(async () => false) },
      prisma: { $transaction: jest.fn(async (fn: (t: unknown) => unknown) => fn(tx)) },
      bills: {
        lockHeader: jest.fn().mockResolvedValue({
          ...bill('POSTED'),
          sbCompanyId: 'c',
          sbBranchId: 'b',
          sbRevisionNo: 1,
          sbDocRegisterId: null,
        }),
        getById: jest.fn().mockResolvedValue({}),
      },
      salesContext: {
        resolve: jest.fn().mockResolvedValue({
          actor: 'a',
          rights: { amend: true },
          settings: { allowPostedAmend: true },
        }),
      },
      assertUnwindable: jest.fn(),
      assertNumbersGone: jest.fn(),
      unwind,
    });

    await expect(
      (svc as unknown as { amend: (d: unknown) => Promise<unknown> }).amend({
        sbId: 'bill-1',
        sbCompanyId: 'c',
        sbBranchId: 'b',
        sbAccYear: '2026-2027',
        baseRevision: 1,
        editRemark: 'more',
        items: [{ sbiItemId: 'new', sbiSrcDocType: 'SALES_ORDER', sbiSrcDocId: SO_B, sbiSrcItemId: NEW_LINE }],
      }),
    ).rejects.toThrow('stop here');

    const lockCall = queryRaw.mock.calls.findIndex((c) =>
      (c[0] as TemplateStringsArray).join('?').includes('FOR UPDATE OF h'),
    );
    expect(queryRaw.mock.calls[lockCall].slice(1)).toEqual([[SO_A, SO_B], [NEW_LINE]]);
    expect(queryRaw.mock.invocationCallOrder[lockCall]).toBeLessThan(lockGoods.mock.invocationCallOrder[0]);
    // Old and new items in ONE call, before the unwind.
    expect(lockGoods.mock.invocationCallOrder[0]).toBeLessThan(unwind.mock.invocationCallOrder[0]);
    expect(lockGoods).toHaveBeenCalledTimes(1);
    expect(lockGoods.mock.calls[0].slice(2)).toEqual([
      { itemIds: ['old', 'new'], orderIds: [SO_A, SO_B], orderLineIds: ['', NEW_LINE] },
      'post',
    ]);
  });
});

// User 2026-11-17 — after its net moves the bill re-derives each order line it
// names (bills + challans − returns): a no-op when the moves landed whole.
describe('BillLifecycleService.afterStatusChange — reservations re-derived (user 11-17)', () => {
  it('re-derives every order line the bill names now and named before, once per order', async () => {
    const h = harness();
    await h.run(bill('POSTED'), [item({ qty: 2 }), item({ qty: 1, line: 2 })], [item({ qty: 1, so: SO_B, line: 3 })]);

    expect(h.rederiveOrderLines.mock.calls.map(([, so, lines]) => [so, lines])).toEqual([
      [SO_A, [1, 2]],
      [SO_B, [3]],
    ]);
    // after the net moves
    expect(h.rederiveOrderLines.mock.invocationCallOrder[0]).toBeGreaterThan(
      h.consume.mock.invocationCallOrder.at(-1)!,
    );
  });

  it('re-derives nothing for a bill whose lines name no order (a challan bill consumes nothing)', async () => {
    const h = harness();
    await h.run(bill('POSTED'), [item({ qty: 2, type: 'DELIVERY_CHALLAN' })]);

    expect(h.rederiveOrderLines).not.toHaveBeenCalled();
    expect(h.consume).not.toHaveBeenCalled();
  });
});
