import { HttpException } from '@nestjs/common';
import { Prisma, SaleOrder, SaleOrderItem } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import {
  TxnStatusEvent,
  appendTxnStatusLog,
} from '../../../common/txn-status-log/txn-status-log.helper';
import { SaleOrderService } from './sale-order.service';
import { SaveSaleOrderDto } from './dto/save-sale-order.dto';
import { SaleOrderLineRef } from './types/sale-order-api.types';
import { SaleOrderErrorCode } from './types/sale-order-error-codes';

// The trail resolves its device against fixed.device_master, which this mock
// does not carry; it has its own tests.
jest.mock('../../../common/txn-status-log/txn-status-log.helper', () => ({
  ...jest.requireActual<object>('../../../common/txn-status-log/txn-status-log.helper'),
  appendTxnStatusLog: jest.fn(() => Promise.resolve({})),
}));

/**
 * The paths sale-order.service.spec.ts does not reach: the fulfilment recompute
 * the sale bill runs inside its own transaction, the bill-driven cancel of the
 * orders it was raised against, and the refusal wording of the save guards.
 */

const ORDER_ID = '019c6f6c-be87-7a11-8905-36092c46a501';
const OTHER_ORDER_ID = '019c6f6c-be87-7a11-8905-36092c46a502';
const LINE_1 = '019c6f6c-be87-7a11-8905-36092c46a511';
const LINE_2 = '019c6f6c-be87-7a11-8905-36092c46a512';
const UNKNOWN_ID = '019c6f6c-be87-7a11-8905-36092c46a5ff';
const ACC_YEAR = '2026-2027';
const ACTOR = 'billing-user';
const NOW = new Date('2026-10-19T06:00:00.000Z');
const D = (value: string | number) => new Prisma.Decimal(value);

const LINE_FIELDS = { docId: 'sbiSrcDocId', accYear: 'sbiSrcDocYear', lineNo: 'sbiSrcDocLineNo' };
const HEADER_FIELDS = { docId: 'sbSrcDocId', accYear: 'sbSrcDocYear' };

const lineRef = (srcDocId: string, soLineNo: number | null = null): SaleOrderLineRef => ({
  srcDocId,
  srcAccYear: ACC_YEAR,
  soLineNo,
  fields: LINE_FIELDS,
});
const headerRef = (srcDocId = ORDER_ID): SaleOrderLineRef => ({
  srcDocId,
  srcAccYear: ACC_YEAR,
  soLineNo: null,
  fields: HEADER_FIELDS,
});

// Two open lines worth 100 and 50 a unit; the header says exactly that, so a
// recompute that finds nothing new has nothing to write.
const orderRow = (overrides: Partial<SaleOrder> = {}): SaleOrder =>
  ({
    soId: ORDER_ID,
    soAccYear: ACC_YEAR,
    soCompanyId: '019c6f6c-be87-7a11-8905-36092c46a503',
    soBranchId: '019c6f6c-be87-7a11-8905-36092c46a504',
    soTenantId: null,
    soOrderRefno: 'sor00101',
    soStatus: 'CONFIRMED',
    soBilledAmt: D('0.00'),
    soCancelledAmt: D('0.00'),
    soPendingAmt: D('1250.00'),
    soTotItems: 2,
    soDeliveredItems: 0,
    soFulfilStatus: 'PENDING',
    soCompletedOn: null,
    soDeviceId: '019c6f6c-be87-7a11-8905-36092c46a505',
    soSessionId: null,
    ...overrides,
  }) as SaleOrder;

const lineRow = (overrides: Partial<SaleOrderItem> = {}): SaleOrderItem =>
  ({
    soiId: LINE_1,
    soiOrderId: ORDER_ID,
    soiAccYear: ACC_YEAR,
    soiLineNo: 1,
    soiNetQty: D('10'),
    soiDeliveredQty: D('0'),
    soiCancelledQty: D('0'),
    soiPendingQty: D('10'),
    soiBilledAmt: D('0'),
    soiNetAmt: D('1000'),
    ...overrides,
  }) as SaleOrderItem;

const LINES = () => [
  lineRow(),
  lineRow({
    soiId: LINE_2,
    soiLineNo: 2,
    soiNetQty: D('5'),
    soiPendingQty: D('5'),
    soiNetAmt: D('250'),
  }),
];

const billed = (srcDocId: string, lineNo: number | null, qty: string, amt: string) => ({
  sbiSrcDocId: srcDocId,
  sbiSrcDocLineNo: lineNo,
  sbiNetQty: D(qty),
  sbiNetAmt: D(amt),
});

/** The status and body of the HttpException a call was refused with. */
async function refusalOf(promise: Promise<unknown>): Promise<{ status: number; body: unknown }> {
  const error = await promise.then(
    () => {
      throw new Error('expected the call to be refused');
    },
    (caught: unknown) => caught,
  );
  if (!(error instanceof HttpException)) throw error;
  return { status: error.getStatus(), body: error.getResponse() };
}

type TxMock = {
  $queryRaw: jest.Mock;
  saleOrder: { findMany: jest.Mock; findFirst: jest.Mock; updateMany: jest.Mock };
  saleOrderItem: { findMany: jest.Mock; update: jest.Mock };
  saleBillItem: { findMany: jest.Mock };
};

describe('SaleOrderService — bill-driven paths', () => {
  let tx: TxMock;
  let audit: { logEntityChange: jest.Mock };
  let service: SaleOrderService;
  let lines: SaleOrderItem[];

  beforeEach(() => {
    jest.clearAllMocks();
    lines = LINES();
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ so_id: ORDER_ID }]),
      saleOrder: {
        // resolveOrderRefs: which of the ids are live orders.
        findMany: jest.fn(({ where }: { where: { soId: { in: string[] } } }) =>
          Promise.resolve(where.soId.in.filter((id) => id === ORDER_ID).map((soId) => ({ soId }))),
        ),
        findFirst: jest.fn(() => Promise.resolve(orderRow())),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      saleOrderItem: {
        // Called twice per recompute: once to resolve line ids, once for every line.
        findMany: jest.fn(({ where }: { where: { soiId?: { in: string[] } } }) =>
          Promise.resolve(
            where.soiId
              ? lines
                  .filter((line) => where.soiId!.in.includes(line.soiId))
                  .map(({ soiId, soiOrderId, soiLineNo }) => ({ soiId, soiOrderId, soiLineNo }))
              : lines,
          ),
        ),
        update: jest.fn(({ data }: { data: Record<string, Prisma.Decimal> }) =>
          Promise.resolve({
            ...data,
            soiPendingQty: data.soiNetQty.minus(data.soiDeliveredQty),
            soiLineStatus: 'GENERATED',
          }),
        ),
      },
      saleBillItem: { findMany: jest.fn().mockResolvedValue([]) },
    };
    audit = { logEntityChange: jest.fn().mockResolvedValue(undefined) };
    service = new SaleOrderService(
      {} as PrismaService,
      audit as never,
      { getUserId: () => ACTOR } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  });

  const TX = () => tx as unknown as Prisma.TransactionClient;
  const sync = (refs: SaleOrderLineRef[]) =>
    service.syncOrderFulfilment(TX(), { refs }, ACTOR, NOW);
  const headerWrite = () =>
    (tx.saleOrder.updateMany.mock.calls[0][0] as { data: Record<string, unknown> }).data;

  describe('syncOrderFulfilment', () => {
    it('answers an empty list without reading anything', async () => {
      await expect(sync([])).resolves.toEqual([]);
      expect(tx.saleOrder.findMany).not.toHaveBeenCalled();
    });

    it('refuses with a 400 on the bill field a reference that names no order or line', async () => {
      const refusal = await refusalOf(sync([lineRef(UNKNOWN_ID)]));

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'sbiSrcDocId', code: 'SALES_NOT_FOUND' }] },
      });
      expect(JSON.stringify(refusal.body)).toContain(`in accounting year ${ACC_YEAR}`);
      expect(tx.$queryRaw).not.toHaveBeenCalled();
    });

    it('re-sums a part delivery from the posted bills and leaves the order PARTIAL', async () => {
      tx.saleBillItem.findMany.mockResolvedValue([billed(LINE_1, null, '4', '400')]);

      const [result] = await sync([lineRef(LINE_1)]);

      const [, ...lockValues] = tx.$queryRaw.mock.calls[0] as unknown[];
      expect(lockValues).toEqual([ORDER_ID, ACC_YEAR]);
      // Only POSTED, live bills — in any year — that point at the order or its lines.
      expect(tx.saleBillItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            sbiSrcDocType: 'SALES_ORDER',
            sbiSrcDocId: { in: [ORDER_ID, LINE_1, LINE_2] },
            sbiSrcDocYear: ACC_YEAR,
            sbiIsDeleted: false,
            bill: { sbStatus: 'POSTED', sbIsDeleted: false },
          },
        }),
      );
      expect(tx.saleOrderItem.update).toHaveBeenCalledTimes(1);
      expect(tx.saleOrderItem.update).toHaveBeenCalledWith({
        where: { soiId_soiAccYear: { soiId: LINE_1, soiAccYear: ACC_YEAR } },
        data: {
          soiNetQty: D('10'),
          soiDeliveredQty: D('4'),
          soiBilledAmt: D('400'),
          soiModifiedOn: NOW,
          soiModifiedBy: ACTOR,
        },
      });
      // 6 pending at 100 + 5 pending at 50.
      expect(headerWrite()).toEqual({
        soBilledAmt: D('400'),
        soCancelledAmt: D('0'),
        soPendingAmt: D('850'),
        soTotItems: 2,
        soDeliveredItems: 0,
        soFulfilStatus: 'PARTIAL',
        soModifiedOn: NOW,
        soModifiedBy: ACTOR,
      });
      // PARTIAL is not a status move: no trail step.
      expect(appendTxnStatusLog).not.toHaveBeenCalled();
      expect(result).toEqual({
        soId: ORDER_ID,
        soAccYear: ACC_YEAR,
        soStatus: 'CONFIRMED',
        soFulfilStatus: 'PARTIAL',
        lines: [
          {
            soiId: LINE_1,
            soiLineNo: 1,
            soiNetQty: 10,
            soiDeliveredQty: 4,
            soiCancelledQty: 0,
            soiPendingQty: 6,
            soiBilledAmt: 400,
            soiLineStatus: 'GENERATED',
          },
        ],
      });
    });

    describe('a billed line the order has DELETED since (fault 7, 23-12-2026)', () => {
      const GONE = '019c6f6c-be87-7a11-8905-36092c46a5f7';
      const gone = (over: Partial<SaleOrderItem> = {}) =>
        lineRow({
          soiId: GONE,
          soiItemId: 'rice',
          soiItemUnitId: 'bag',
          soiIsDeleted: true,
          soiDeliveredQty: D('5'),
          soiBilledAmt: D('500'),
          ...over,
        });
      const ref = (held: boolean) => ({ ...headerRef(), soLineNo: 1, soiId: GONE, held });
      const lineWrites = () =>
        tx.saleOrderItem.update.mock.calls.map(
          ([c]: [{ where: { soiId_soiAccYear: { soiId: string } }; data: object }]) => [
            c.where.soiId_soiAccYear.soiId,
            c.data,
          ],
        );
      beforeEach(() => {
        // Number 1 is another line by now, or none.
        lines = [gone(), LINES()[1]];
      });

      it('the bill’s cancel settles the deleted line and gives the order nothing back', async () => {
        const [result] = await sync([ref(true)]);

        expect(lineWrites()).toEqual([
          [GONE, expect.objectContaining({ soiDeliveredQty: D('0'), soiBilledAmt: D('0') })],
        ]);
        // Not revived.
        expect(lineWrites()[0][1]).not.toHaveProperty('soiIsDeleted');
        expect(headerWrite()).toMatchObject({
          soTotItems: 1,
          soPendingAmt: D('250'),
          soBilledAmt: D('0'),
          soFulfilStatus: 'PENDING',
        });
        expect(headerWrite()).not.toHaveProperty('soStatus');
        expect(result.soStatus).toBe('CONFIRMED');
      });

      it('a CANCELLED order stays cancelled', async () => {
        tx.saleOrder.findFirst.mockResolvedValue(orderRow({ soStatus: 'CANCELLED' }));

        const [result] = await sync([ref(true)]);

        expect(result.soStatus).toBe('CANCELLED');
        expect(appendTxnStatusLog).not.toHaveBeenCalled();
      });

      it('the unchanged amend posts on it again: the deleted line follows the bill', async () => {
        tx.saleBillItem.findMany.mockResolvedValue([
          { ...billed(ORDER_ID, 1, '5', '400'), sbiSrcItemId: GONE },
        ]);

        // The amended bill's own reference, and the same one as it was posted.
        await sync([ref(false), ref(true)]);

        expect(lineWrites()).toEqual([
          [GONE, expect.objectContaining({ soiDeliveredQty: D('5'), soiBilledAmt: D('400') })],
        ]);
        expect(headerWrite()).toMatchObject({ soTotItems: 1, soPendingAmt: D('250') });
      });

      it('another line that has its number now is not touched', async () => {
        lines = [gone(), lineRow({ soiItemId: 'oil', soiItemUnitId: 'bag' })];

        await sync([ref(true)]);

        expect(lineWrites().map(([id]) => id)).toEqual([GONE]);
      });

      it('keyed again under its number, the bill stands on the new line', async () => {
        lines = [gone(), lineRow({ soiItemId: 'rice', soiItemUnitId: 'bag' })];
        tx.saleBillItem.findMany.mockResolvedValue([
          { ...billed(ORDER_ID, 1, '5', '500'), sbiSrcItemId: GONE },
        ]);

        await sync([ref(false)]);

        expect(lineWrites()).toContainEqual([
          LINE_1,
          expect.objectContaining({ soiDeliveredQty: D('5') }),
        ]);
      });

      it('a DRAFT’s new link to it is passed over: nothing moves, its post judges it', async () => {
        await expect(sync([{ ...ref(false), draft: true }])).resolves.toHaveLength(1);
        expect(lineWrites()).toEqual([]);
        // Named by number alone, it is still a line the order does not have.
        const byNo = { ...headerRef(), soLineNo: 1, draft: true };
        expect(await refusalOf(sync([byNo]))).toMatchObject({ status: 400 });
        // Nothing live left on the order: its status is not touched.
        lines = [gone()];
        tx.saleOrder.updateMany.mockClear();
        await sync([{ ...ref(false), draft: true }]);
        expect(tx.saleOrder.updateMany).not.toHaveBeenCalled();
      });

      it('a new link to it is still refused with the 400', async () => {
        const refusal = await refusalOf(sync([ref(false)]));

        expect(refusal).toMatchObject({
          status: 400,
          body: { errors: [{ code: 'SALES_LINE_NOT_FOUND' }] },
        });
      });
    });

    it('completes an order delivered whole through a header reference, and logs the move', async () => {
      tx.saleBillItem.findMany.mockResolvedValue([
        billed(ORDER_ID, 1, '10', '1000'),
        billed(ORDER_ID, 2, '5', '260'),
      ]);

      const [result] = await sync([headerRef()]);

      expect(tx.saleOrderItem.update).toHaveBeenCalledTimes(2);
      expect(headerWrite()).toMatchObject({
        soBilledAmt: D('1260'),
        soPendingAmt: D('0'),
        soDeliveredItems: 2,
        soFulfilStatus: 'COMPLETED',
        soStatus: 'COMPLETED',
        soCompletedOn: NOW,
      });
      expect(jest.mocked(appendTxnStatusLog).mock.calls[0][1]).toMatchObject({
        event: TxnStatusEvent.CONVERTED,
        fromStatus: 'CONFIRMED',
        toStatus: 'COMPLETED',
        changedBy: ACTOR,
        remarks: 'Order fulfilment recomputed from its sale bills',
      });
      expect(result).toMatchObject({ soStatus: 'COMPLETED', soFulfilStatus: 'COMPLETED' });
    });

    it('releases a delivery hold when its bills complete the order (the safety net)', async () => {
      tx.saleOrder.findFirst.mockResolvedValue(orderRow({ soDeliveryHold: true }));
      tx.saleBillItem.findMany.mockResolvedValue([
        billed(ORDER_ID, 1, '10', '1000'),
        billed(ORDER_ID, 2, '5', '260'),
      ]);

      await sync([headerRef()]);

      expect(headerWrite()).toMatchObject({
        soStatus: 'COMPLETED',
        soDeliveryHold: false,
        soDeliveryHoldReason: 'Delivery hold released because the order was completed',
        soDeliveryHoldBy: ACTOR,
        soDeliveryHoldOn: NOW,
      });
      expect(jest.mocked(appendTxnStatusLog).mock.calls.map((c) => c[1].event)).toEqual([
        TxnStatusEvent.CONVERTED,
        TxnStatusEvent.DELIVERY_RELEASED,
      ]);
      expect(jest.mocked(appendTxnStatusLog).mock.calls[1][1]).toMatchObject({
        fromStatus: 'COMPLETED',
        toStatus: 'COMPLETED',
        remarks: 'Delivery hold released because the order was completed',
      });
    });

    describe('reopen: a COMPLETED order that gets quantity back is open again (user 2026-11-10)', () => {
      // Line 1: 10 ordered, 2 billed, the other 8 closed on the desk → COMPLETED.
      // The bill is then cancelled: no POSTED bill draws on it any more.
      const closedAfterBilling = () => [
        lineRow({
          soiDeliveredQty: D('2'),
          soiCancelledQty: D('8'),
          soiPendingQty: D('0'),
          soiBilledAmt: D('200'),
        }),
      ];
      const completed = (overrides: Partial<SaleOrder> = {}) =>
        orderRow({
          soStatus: 'COMPLETED',
          soFulfilStatus: 'COMPLETED',
          soCompletedOn: new Date('2026-10-01T00:00:00.000Z'),
          soTotItems: 1,
          soDeliveredItems: 1,
          soBilledAmt: D('200'),
          soCancelledAmt: D('800'),
          soPendingAmt: D('0'),
          ...overrides,
        });

      it('reopens to CONFIRMED when nothing is delivered any more, with a REOPENED step', async () => {
        lines = closedAfterBilling();
        tx.saleOrder.findFirst.mockResolvedValue(completed());
        tx.saleBillItem.findMany.mockResolvedValue([]);

        const [result] = await service.syncOrderFulfilment(
          TX(),
          { refs: [lineRef(LINE_1)], reopenRemark: 'Reopened: bill BIL/0040 cancelled' },
          ACTOR,
          NOW,
        );

        // The restore-pending rule stands: delivered back to 0, so 2 is pending.
        expect(tx.saleOrderItem.update.mock.calls[0][0].data).toMatchObject({
          soiDeliveredQty: D('0'),
          soiBilledAmt: D('0'),
        });
        expect(headerWrite()).toMatchObject({
          soStatus: 'CONFIRMED',
          soFulfilStatus: 'PENDING',
          soCompletedOn: null,
          soPendingAmt: D('200'),
          soDeliveredItems: 0,
        });
        expect(headerWrite()).not.toHaveProperty('soDeliveryHold');
        expect(jest.mocked(appendTxnStatusLog).mock.calls).toHaveLength(1);
        expect(jest.mocked(appendTxnStatusLog).mock.calls[0][1]).toMatchObject({
          event: TxnStatusEvent.REOPENED,
          fromStatus: 'COMPLETED',
          toStatus: 'CONFIRMED',
          remarks: 'Reopened: bill BIL/0040 cancelled',
        });
        expect(result).toMatchObject({ soStatus: 'CONFIRMED', soFulfilStatus: 'PENDING' });
      });

      it('part-delivered reopen → CONFIRMED, fulfil PARTIAL (the status never says PARTIAL)', async () => {
        lines = [
          lineRow({
            soiDeliveredQty: D('4'),
            soiCancelledQty: D('6'),
            soiPendingQty: D('0'),
            soiBilledAmt: D('400'),
          }),
        ];
        tx.saleOrder.findFirst.mockResolvedValue(completed());
        // Two bills had delivered 2 each; one of them is cancelled.
        tx.saleBillItem.findMany.mockResolvedValue([billed(LINE_1, null, '2', '200')]);

        await sync([lineRef(LINE_1)]);

        expect(headerWrite()).toMatchObject({
          soStatus: 'CONFIRMED',
          soFulfilStatus: 'PARTIAL',
          soCompletedOn: null,
        });
        expect(jest.mocked(appendTxnStatusLog).mock.calls[0][1]).toMatchObject({
          event: TxnStatusEvent.REOPENED,
          fromStatus: 'COMPLETED',
          toStatus: 'CONFIRMED',
          remarks: 'Reopened: a bill against it no longer delivers all of it',
        });
      });

      it('never reopens a CANCELLED order: the quantity comes back as pending, the header stays shut', async () => {
        lines = closedAfterBilling();
        tx.saleOrder.findFirst.mockResolvedValue(completed({ soStatus: 'CANCELLED' }));
        tx.saleBillItem.findMany.mockResolvedValue([]);

        const [result] = await sync([lineRef(LINE_1)]);

        expect(headerWrite()).not.toHaveProperty('soStatus');
        expect(headerWrite()).not.toHaveProperty('soCompletedOn');
        expect(appendTxnStatusLog).not.toHaveBeenCalled();
        expect(result.soStatus).toBe('CANCELLED');
      });

      it.each(['CLOSED', 'EXPIRED'])('leaves a %s order shut too', async (soStatus) => {
        lines = closedAfterBilling();
        tx.saleOrder.findFirst.mockResolvedValue(completed({ soStatus }));
        tx.saleBillItem.findMany.mockResolvedValue([]);

        const [result] = await sync([lineRef(LINE_1)]);

        expect(result.soStatus).toBe(soStatus);
        expect(appendTxnStatusLog).not.toHaveBeenCalled();
      });

      it('leaves a COMPLETED order completed while its bills still settle every line', async () => {
        lines = closedAfterBilling();
        tx.saleOrder.findFirst.mockResolvedValue(completed());
        tx.saleBillItem.findMany.mockResolvedValue([billed(LINE_1, null, '2', '200')]);

        const [result] = await sync([lineRef(LINE_1)]);

        expect(result.soStatus).toBe('COMPLETED');
        expect(tx.saleOrder.updateMany).not.toHaveBeenCalled();
        expect(appendTxnStatusLog).not.toHaveBeenCalled();
      });
    });

    it('keeps the first completion date of an order that was completed before', async () => {
      tx.saleOrder.findFirst.mockResolvedValue(
        orderRow({ soCompletedOn: new Date('2026-10-01T00:00:00.000Z') }),
      );
      tx.saleBillItem.findMany.mockResolvedValue([
        billed(LINE_1, null, '10', '1000'),
        billed(LINE_2, null, '5', '250'),
      ]);

      await sync([lineRef(LINE_1)]);

      expect(headerWrite()).not.toHaveProperty('soCompletedOn');
    });

    it('sums several bill lines drawing on one order line in Decimal', async () => {
      tx.saleBillItem.findMany.mockResolvedValue([
        billed(LINE_1, null, '0.1', '10'),
        billed(LINE_1, null, '0.2', '20'),
      ]);

      await sync([lineRef(LINE_1)]);

      expect(tx.saleOrderItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ soiDeliveredQty: D('0.3') }) as object,
        }),
      );
    });

    it('raises the line to what an over-delivering bill took', async () => {
      tx.saleBillItem.findMany.mockResolvedValue([billed(LINE_1, null, '12', '1200')]);

      await sync([lineRef(LINE_1)]);

      expect(tx.saleOrderItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            soiNetQty: D('12'),
            soiDeliveredQty: D('12'),
          }) as object,
        }),
      );
      expect(headerWrite()).toMatchObject({ soDeliveredItems: 1, soFulfilStatus: 'PARTIAL' });
    });

    it('hands a line its quantity back when the bill that drew on it is gone', async () => {
      lines = [
        lineRow({
          soiDeliveredQty: D('4'),
          soiPendingQty: D('6'),
          soiBilledAmt: D('400'),
        }),
      ];
      tx.saleOrder.findFirst.mockResolvedValue(
        orderRow({ soBilledAmt: D('400'), soPendingAmt: D('600'), soTotItems: 1 }),
      );

      await sync([lineRef(LINE_1)]);

      expect(tx.saleOrderItem.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            soiDeliveredQty: D('0'),
            soiBilledAmt: D('0'),
          }) as object,
        }),
      );
      expect(headerWrite()).toMatchObject({
        soBilledAmt: D('0'),
        soPendingAmt: D('1000'),
        soFulfilStatus: 'PENDING',
      });
    });

    it('leaves a cancelled quantity alone and counts a fully settled line', async () => {
      lines = [lineRow({ soiCancelledQty: D('6'), soiPendingQty: D('4') })];
      tx.saleOrder.findFirst.mockResolvedValue(orderRow({ soTotItems: 1 }));
      tx.saleBillItem.findMany.mockResolvedValue([billed(LINE_1, null, '4', '400')]);

      const [result] = await sync([lineRef(LINE_1)]);

      // 4 delivered + 6 written off: settled, and something shipped — COMPLETED.
      expect(headerWrite()).toMatchObject({
        soCancelledAmt: D('600'),
        soPendingAmt: D('0'),
        soDeliveredItems: 1,
        soFulfilStatus: 'COMPLETED',
        soStatus: 'COMPLETED',
      });
      expect(result.lines[0]).toMatchObject({ soiCancelledQty: 6, soiDeliveredQty: 4 });
    });

    it('writes nothing when the bills say what the order already says', async () => {
      // A bill line naming the order but no line draws nothing down.
      tx.saleBillItem.findMany.mockResolvedValue([billed(ORDER_ID, null, '3', '300')]);

      const [result] = await sync([headerRef()]);

      expect(tx.saleOrderItem.update).not.toHaveBeenCalled();
      expect(tx.saleOrder.updateMany).not.toHaveBeenCalled();
      expect(audit.logEntityChange).not.toHaveBeenCalled();
      expect(result).toEqual({
        soId: ORDER_ID,
        soAccYear: ACC_YEAR,
        soStatus: 'CONFIRMED',
        soFulfilStatus: 'PENDING',
        lines: [],
      });
    });

    it('recomputes an order once however many references reach it', async () => {
      tx.saleBillItem.findMany.mockResolvedValue([billed(LINE_1, null, '1', '100')]);

      const results = await sync([lineRef(LINE_1), lineRef(LINE_2), headerRef()]);

      expect(results).toHaveLength(1);
      // One order lock, and (user 11-17) one read of the challans drawing it.
      const sqls = tx.$queryRaw.mock.calls.map((c) => (c[0] as string[]).join('?'));
      expect(sqls.filter((q) => q.includes('FOR UPDATE'))).toHaveLength(1);
      expect(sqls.filter((q) => q.includes('sales.sale_dc_item'))).toHaveLength(1);
    });

    it('locks several orders in so_id order, whichever the bill names first', async () => {
      const ids = [ORDER_ID, OTHER_ORDER_ID];
      tx.saleOrder.findMany.mockResolvedValue(ids.map((soId) => ({ soId })));
      const lockedFor = async (refs: SaleOrderLineRef[]) => {
        tx.$queryRaw.mockClear();
        await sync(refs);
        return (tx.$queryRaw.mock.calls as unknown[][])
          .filter((c) => (c[0] as string[]).join('?').includes('FOR UPDATE'))
          .map((c) => c[1]);
      };
      const orders = [headerRef(OTHER_ORDER_ID), headerRef(ORDER_ID)];
      expect(await lockedFor(orders)).toEqual(ids);
      expect(await lockedFor(orders.reverse())).toEqual(ids);
    });

    it('refuses a line number the order does not have, on the line-number field', async () => {
      const refusal = await refusalOf(sync([lineRef(ORDER_ID, 9)]));

      expect(refusal).toMatchObject({
        status: 400,
        body: {
          errors: [
            {
              field: 'sbiSrcDocLineNo',
              code: 'SALES_LINE_NOT_FOUND',
              message: 'Order sor00101 has no active line numbered 9',
            },
          ],
        },
      });
      expect(tx.saleOrderItem.update).not.toHaveBeenCalled();
    });

    it('refuses an order deleted between resolving the reference and the lock', async () => {
      tx.saleOrder.findFirst.mockResolvedValue(null);

      const refusal = await refusalOf(sync([headerRef()]));

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'sbSrcDocId', code: 'SALES_NOT_FOUND' }] },
      });
    });

    it('answers 404 when the header write finds the order gone', async () => {
      tx.saleBillItem.findMany.mockResolvedValue([billed(LINE_1, null, '4', '400')]);
      tx.saleOrder.updateMany.mockResolvedValue({ count: 0 });

      const refusal = await refusalOf(sync([lineRef(LINE_1)]));

      expect(refusal).toMatchObject({
        status: 404,
        body: { errors: [{ code: 'SALES_NOT_FOUND' }] },
      });
    });
  });

  describe('cancelOpenLinesForRefs', () => {
    it('answers an empty list without reading anything', async () => {
      await expect(
        service.cancelOpenLinesForRefs(TX(), [], 'Bill deleted', ACTOR, NOW),
      ).resolves.toEqual([]);
      expect(tx.saleOrder.findMany).not.toHaveBeenCalled();
    });

    it('cancels every open line of each order the references reach, once per order', async () => {
      const cancel = jest
        .spyOn(service, 'cancelOrderOpenLines')
        .mockResolvedValue({ cancelledLines: 2 } as never);

      const results = await service.cancelOpenLinesForRefs(
        TX(),
        [lineRef(LINE_1), headerRef()],
        'Bill deleted',
        ACTOR,
        NOW,
      );

      expect(results).toEqual([{ cancelledLines: 2 }]);
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(cancel).toHaveBeenCalledWith(TX(), {
        order: expect.objectContaining({ soId: ORDER_ID }) as object,
        srcAccYear: ACC_YEAR,
        // A line reference still cancels the whole order.
        targetLineId: null,
        cancelReason: 'Bill deleted',
        actor: ACTOR,
        now: NOW,
      });
    });

    it('refuses an order deleted after the references were resolved', async () => {
      tx.saleOrder.findFirst.mockResolvedValue(null);
      const cancel = jest.spyOn(service, 'cancelOrderOpenLines');

      const refusal = await refusalOf(
        service.cancelOpenLinesForRefs(TX(), [headerRef()], null, ACTOR, NOW),
      );

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'sbSrcDocId', code: 'SALES_NOT_FOUND' }] },
      });
      expect(cancel).not.toHaveBeenCalled();
    });

    it('refuses a reference to some other document', async () => {
      const refusal = await refusalOf(
        service.cancelOpenLinesForRefs(TX(), [headerRef(OTHER_ORDER_ID)], null, ACTOR, NOW),
      );

      expect(refusal.status).toBe(400);
    });
  });

  describe('prepareSave', () => {
    it('answers a required field sent as null with the shared FIELD_REQUIRED code', () => {
      expect(() =>
        service.prepareSave({ soPriority: null } as unknown as SaveSaleOrderDto),
      ).toThrow(
        expect.objectContaining({
          response: expect.objectContaining({
            errors: [
              expect.objectContaining({ field: 'soPriority', code: 'SALES_FIELD_REQUIRED' }),
            ],
          }) as object,
        }) as Error,
      );
    });

    it('collects every bad value into one refusal', async () => {
      const refusal = await refusalOf(
        Promise.resolve().then(() =>
          service.prepareSave({
            soDocType: 'WHOLESALE',
            soPriority: 'ASAP',
            soAdvancePolicy: null,
          } as unknown as SaveSaleOrderDto),
        ),
      );

      expect(refusal).toMatchObject({
        status: 400,
        body: {
          message: 'Invalid order value',
          errors: [
            { field: 'soDocType', code: SaleOrderErrorCode.VALUE_NOT_ALLOWED },
            { field: 'soPriority', code: SaleOrderErrorCode.VALUE_NOT_ALLOWED },
            { field: 'soAdvancePolicy', code: 'SALES_FIELD_REQUIRED' },
          ],
        },
      });
    });

    it('passes a payload that leaves the guarded fields out', () => {
      expect(() =>
        service.prepareSave({ soAdvanceStatus: null } as unknown as SaveSaleOrderDto),
      ).not.toThrow();
    });
  });

  describe('throwIfDuplicate', () => {
    const uniqueError = (code: string, meta: object) =>
      Object.assign(new Error('Unique constraint failed'), { code, meta });

    it('names the line number when the line index refused', async () => {
      const refusal = await refusalOf(
        Promise.resolve().then(() =>
          service.throwIfDuplicate(uniqueError('P2002', { target: 'ux_sale_order_item_line_no' })),
        ),
      );

      expect(refusal).toMatchObject({
        status: 409,
        body: {
          message: 'Duplicate order line number is not allowed',
          errors: [{ field: 'soiLineNo', code: 'SALES_LINE_NO_DUPLICATE' }],
        },
      });
    });

    it('names the order number for any other unique index, raw or not', async () => {
      for (const error of [
        uniqueError('P2002', { target: ['so_company_id', 'so_order_refno'] }),
        uniqueError('P2010', { code: '23505' }),
      ]) {
        const refusal = await refusalOf(
          Promise.resolve().then(() => service.throwIfDuplicate(error)),
        );
        expect(refusal).toMatchObject({
          status: 409,
          body: { errors: [{ field: 'soOrderRefno', code: SaleOrderErrorCode.ORDER_NO_TAKEN }] },
        });
      }
    });

    it('lets any other error pass untouched', () => {
      expect(() => service.throwIfDuplicate(new Error('deadlock detected'))).not.toThrow();
    });
  });
});

// User 2026-11-17 — a delivery challan draws its order down and a DC return
// re-opens it: delivered = Σ the line's own POSTED bills + Σ its POSTED
// challans − Σ their POSTED returns (order-challan-draws), re-derived here.
describe('SaleOrderService — challans draw the order down (user 11-17)', () => {
  let tx: TxMock;
  let service: SaleOrderService;
  let lines: SaleOrderItem[];
  let draws: { soi_id: string; dc_qty: Prisma.Decimal | null; returned_qty: Prisma.Decimal | null; dc_billed_amt?: Prisma.Decimal | null }[];
  let bills: ReturnType<typeof billed>[];

  beforeEach(() => {
    jest.clearAllMocks();
    lines = LINES();
    draws = [];
    bills = [];
    tx = {
      $queryRaw: jest.fn((strings: TemplateStringsArray) =>
        Promise.resolve(strings.join('?').includes('sales.sale_dc_item') ? draws : [{ so_id: ORDER_ID }]),
      ),
      saleOrder: {
        findMany: jest.fn(async () => [{ soId: ORDER_ID }]),
        findFirst: jest.fn(async () => orderRow()),
        updateMany: jest.fn(async () => ({ count: 1 })),
      },
      saleOrderItem: {
        findMany: jest.fn(async (args: { select?: unknown }) =>
          args.select ? lines.map((l) => ({ soiId: l.soiId, soiOrderId: ORDER_ID, soiLineNo: l.soiLineNo })) : lines,
        ),
        update: jest.fn(async ({ data, where }: { data: Partial<SaleOrderItem>; where: { soiId_soiAccYear: { soiId: string } } }) => {
          const line = lines.find((l) => l.soiId === where.soiId_soiAccYear.soiId)!;
          const net = D(String(data.soiNetQty ?? line.soiNetQty));
          const delivered = D(String(data.soiDeliveredQty ?? line.soiDeliveredQty));
          return { ...line, ...data, soiPendingQty: net.minus(delivered).minus(D(String(line.soiCancelledQty))) };
        }),
      },
      saleBillItem: { findMany: jest.fn(async () => bills) },
    };
    service = new SaleOrderService(
      tx as unknown as PrismaService,
      { logEntityChange: jest.fn() } as never,
      { getUserId: () => ACTOR } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
  });

  const sync = (refs: SaleOrderLineRef[] = [lineRef(LINE_1)], reopenRemark?: string) =>
    service.syncOrderFulfilment(tx as unknown as Prisma.TransactionClient, { refs, reopenRemark }, ACTOR, NOW);
  const written = (soiId: string) =>
    tx.saleOrderItem.update.mock.calls.find((c) => c[0].where.soiId_soiAccYear.soiId === soiId)?.[0].data;

  it('draws a line down by its POSTED challans, net of their POSTED returns', async () => {
    draws = [{ soi_id: LINE_1, dc_qty: D('4'), returned_qty: D('1') }];

    await sync();

    expect(written(LINE_1)).toMatchObject({ soiDeliveredQty: D('3'), soiNetQty: D('10') });
    // billed money is the bills' alone: a challan bills nothing
    expect(written(LINE_1)!.soiBilledAmt).toEqual(D('0'));
    const sql = (tx.$queryRaw.mock.calls.find((c) => (c[0] as string[]).join('?').includes('sales.sale_dc_item'))![0] as string[]).join('?');
    expect(sql).toContain("h.sdc_status = 'POSTED'");
    expect(sql).toContain("rh.sdr_status = 'POSTED'");
    expect(sql).toContain("d.sdi_src_doc_type = 'SALES_ORDER'");
  });

  it('adds the line\'s own bills to its challans, and keeps a bill re-derive from wiping the challans', async () => {
    draws = [{ soi_id: LINE_1, dc_qty: D('3'), returned_qty: D('0') }];
    bills = [billed(LINE_1, null, '2', '236')];

    await sync();

    expect(written(LINE_1)).toMatchObject({ soiDeliveredQty: D('5'), soiBilledAmt: D('236') });
  });

  it('re-derives a line its challans drew though the caller named another line', async () => {
    draws = [{ soi_id: LINE_2, dc_qty: D('5'), returned_qty: D('0') }];

    await sync([lineRef(LINE_1)]);

    expect(written(LINE_2)).toMatchObject({ soiDeliveredQty: D('5') });
  });

  it('completes the order when its challans and bills deliver every line', async () => {
    draws = [
      { soi_id: LINE_1, dc_qty: D('10'), returned_qty: D('0') },
      { soi_id: LINE_2, dc_qty: D('3'), returned_qty: D('0') },
    ];
    bills = [billed(LINE_2, null, '2', '100')];

    await sync([lineRef(LINE_1), lineRef(LINE_2)]);

    expect(tx.saleOrder.updateMany.mock.calls[0][0].data).toMatchObject({
      soFulfilStatus: 'COMPLETED',
      soStatus: 'COMPLETED',
      soDeliveredItems: 2,
    });
  });

  it('re-opens a COMPLETED order when a return gives quantity back, with the caller\'s remark', async () => {
    lines = [
      lineRow({ soiDeliveredQty: D('10'), soiPendingQty: D('0'), soiLineStatus: 'DELIVERED' } as Partial<SaleOrderItem>),
      lineRow({ soiId: LINE_2, soiLineNo: 2, soiNetQty: D('5'), soiDeliveredQty: D('5'), soiPendingQty: D('0'), soiNetAmt: D('250') }),
    ];
    tx.saleOrder.findFirst.mockResolvedValue(
      orderRow({ soStatus: 'COMPLETED', soFulfilStatus: 'COMPLETED', soDeliveredItems: 2, soPendingAmt: D('0') }),
    );
    draws = [
      { soi_id: LINE_1, dc_qty: D('10'), returned_qty: D('4') },
      { soi_id: LINE_2, dc_qty: D('5'), returned_qty: D('0') },
    ];

    await sync([lineRef(LINE_1)], 'Reopened: DC return DR2627D14-00001 posted');

    expect(written(LINE_1)).toMatchObject({ soiDeliveredQty: D('6') });
    expect(tx.saleOrder.updateMany.mock.calls[0][0].data).toMatchObject({ soStatus: 'CONFIRMED', soFulfilStatus: 'PARTIAL' });
    expect(jest.mocked(appendTxnStatusLog).mock.calls[0][1]).toMatchObject({
      event: TxnStatusEvent.REOPENED,
      fromStatus: 'COMPLETED',
      toStatus: 'CONFIRMED',
      remarks: 'Reopened: DC return DR2627D14-00001 posted',
    });
  });

  // User 11-17 (Q3): the bills of its challans bill the order line too, once.
  it('adds the money of the bills of its challans to the line\'s own bills', async () => {
    draws = [{ soi_id: LINE_1, dc_qty: D('3'), returned_qty: D('1'), dc_billed_amt: D('210.00') }];
    bills = [billed(LINE_1, null, '2', '236')];

    await sync();

    expect(written(LINE_1)).toMatchObject({ soiDeliveredQty: D('4'), soiBilledAmt: D('446') });
    expect(tx.saleOrder.updateMany.mock.calls[0][0].data).toMatchObject({ soBilledAmt: D('446') });
  });

  it('leaves a line no challan or bill drew, and no caller named, as it stands', async () => {
    draws = [];

    await sync([lineRef(LINE_1)]);

    expect(written(LINE_2)).toBeUndefined();
  });
});
