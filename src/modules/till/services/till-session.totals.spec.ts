import { Prisma } from '@prisma/client';
import { TillSessionStatus } from '../types/till-enum';
import { TillSessionService } from './till-session.service';

/**
 * sessions/get totals: the tss_*_count columns are written only at close, so a session not yet
 * CLOSED / VOIDED answers the counts of its documents, and an ended one the frozen columns.
 */
describe('TillSessionService.get totals', () => {
  const KEY = { companyId: 'co', branchId: 'br', accYear: '2026-2027', tssId: 'tss-1' };
  const D = (v: string) => new Prisma.Decimal(v);

  const row = (status: TillSessionStatus) => ({
    tssId: KEY.tssId,
    tssAccYear: KEY.accYear,
    tssCompanyId: KEY.companyId,
    tssBranchId: KEY.branchId,
    tssBusinessDate: new Date('2026-12-28T00:00:00Z'),
    tssOpenedOn: new Date('2026-12-28T04:00:00Z'),
    tssOperatorId: 'cashier',
    tssDeviceId: 'dev',
    tssCounterId: 'ctr',
    tssStatus: status,
    tssCountMode: 'BLIND',
    tssCloseCountId: null,
    // what an earlier close froze
    tssBillCount: 9,
    tssReturnCount: 8,
    tssReceiptCount: 7,
    tssPaymentCount: 6,
    tssExpenseCount: 5,
    tssNetSales: D('999.00'),
    counter: { tcnCode: 'C1', tcnName: 'Counter 1', tcnSafeId: null },
  });

  function setup(status: TillSessionStatus) {
    const queryRaw = jest.fn((sql: TemplateStringsArray) => {
      const text = sql.join('?');
      if (text.includes('sales.sale_bill')) {
        return Promise.resolve([
          { bills: 2, bill_amt: D('2150.00'), returns: 1, return_amt: D('150.50') },
        ]);
      }
      if (text.includes('acc_tender_detail')) {
        return Promise.resolve([{ receipts: 3, payments: 4, expenses: 1 }]);
      }
      return Promise.resolve([{ n: 0 }]);
    });
    const none = { findMany: jest.fn().mockResolvedValue([]) };
    const prisma = {
      $queryRaw: queryRaw,
      tillSession: { findFirst: jest.fn().mockResolvedValue(row(status)) },
      userMaster: { findUnique: jest.fn().mockResolvedValue(null) },
      tillCashMovement: none,
      tillVariance: none,
      tillCounter: {
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue({ tcnCashAlertLimit: D('0'), tcnCashBlockLimit: D('0') }),
      },
    };
    const context = {
      settings: jest.fn().mockResolvedValue({ blindClose: true }),
      rights: jest.fn().mockResolvedValue({ override: true }),
    };
    const ledger = {
      dropSafeFor: jest.fn().mockResolvedValue(null),
      expected: jest.fn().mockResolvedValue([]),
    };
    const service = new TillSessionService(
      prisma as never,
      {} as never,
      context as never,
      {} as never,
      ledger as never,
      {} as never,
      {} as never,
    );
    return { service, queryRaw };
  }

  // COUNTING is also what a reopened session goes back to: its columns still hold the first close.
  it.each([
    TillSessionStatus.OPEN,
    TillSessionStatus.SUSPENDED,
    TillSessionStatus.COUNTING,
    TillSessionStatus.PENDING_APPROVAL,
  ])('%s: counts the documents, not the columns', async (status) => {
    const { service } = setup(status);
    const { totals } = await service.get(KEY);
    expect(totals).toMatchObject({
      billCount: 2,
      returnCount: 1,
      receiptCount: 3,
      paymentCount: 4,
      expenseCount: 1,
      netSales: 1999.5,
    });
  });

  it.each([TillSessionStatus.CLOSED, TillSessionStatus.VOIDED])(
    '%s: the frozen columns, and no count query',
    async (status) => {
      const { service, queryRaw } = setup(status);
      const { totals } = await service.get(KEY);
      expect(totals).toMatchObject({
        billCount: 9,
        returnCount: 8,
        receiptCount: 7,
        paymentCount: 6,
        expenseCount: 5,
        netSales: 999,
      });
      expect(queryRaw).not.toHaveBeenCalled();
    },
  );

  it('hides netSales from the blind cashier and still shows the counts', async () => {
    const { service } = setup(TillSessionStatus.OPEN);
    const { totals, expectedVisible } = await service.get(KEY, { asOperator: true });
    expect(expectedVisible).toBe(false);
    expect(totals.netSales).toBeNull();
    expect(totals.billCount).toBe(2);
  });
});
