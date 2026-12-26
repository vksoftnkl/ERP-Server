import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { PromotionUsageService } from './promotion-usage.service';
import { SALES_ERROR_CODES } from './types/posting.types';
import type { PromotionApplied, PromotionCheckOptions, PromotionUsageDoc } from './types/promotion.types';

const SCHEME_A = '019c6f6c-be87-7a11-8905-36092c46b001';
const SCHEME_B = '019c6f6c-be87-7a11-8905-36092c46b002';
const CUST_ID = '019c6f6c-be87-7a11-8905-36092c46b003';

const DOC: PromotionUsageDoc = {
  docId: '019c6f6c-be87-7a11-8905-36092c46b0d1',
  accYear: '2026-2027',
  companyId: 'company-1',
  branchId: 'branch-1',
  custId: CUST_ID,
  docDate: '2026-10-19',
  docType: 'SALE_BILL',
};

const applied = (overrides: Partial<PromotionApplied> = {}): PromotionApplied => ({
  schemeId: SCHEME_A,
  baseAmount: 1000,
  baseQty: 4,
  benefitAmt: 100,
  freeQty: 0,
  lineCount: 2,
  ...overrides,
});

describe('PromotionUsageService', () => {
  const service = new PromotionUsageService({} as PrismaService);

  describe('record', () => {
    it('writes nothing when no scheme gave anything', async () => {
      const executeRaw = jest.fn();

      await expect(
        service.record(
          { $executeRaw: executeRaw } as unknown as Prisma.TransactionClient,
          DOC,
          [applied({ benefitAmt: 0, freeQty: 0 })],
        ),
      ).resolves.toBe(0);
      expect(executeRaw).not.toHaveBeenCalled();
    });

    it('writes one row per scheme that gave, with exact numeric text and positive figures', async () => {
      const executeRaw = jest.fn().mockResolvedValue(2);

      const written = await service.record(
        { $executeRaw: executeRaw } as unknown as Prisma.TransactionClient,
        DOC,
        [
          applied(),
          applied({ schemeId: SCHEME_B, benefitAmt: 0, freeQty: -1.5, baseAmount: 249.995 }),
          applied({ schemeId: 'gave-nothing', benefitAmt: 0, freeQty: 0 }),
        ],
      );

      expect(written).toBe(2);
      // A changed bill: the reversals of the offers it still has are retired first.
      const [retire, , , , ids] = executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(retire.join('?')).toContain('SET pru_is_deleted = true');
      expect(ids).toEqual([SCHEME_A, SCHEME_B]);
      const [strings, rows] = executeRaw.mock.calls[1] as [TemplateStringsArray, Prisma.Sql];
      expect(strings.join('?')).toContain('DO UPDATE SET');
      expect(rows.values).toEqual(
        expect.arrayContaining([SCHEME_A, SCHEME_B, '100.00', '1.5000', '250.00']),
      );
      expect(rows.values).not.toContain('gave-nothing');
    });
  });

  it('reverse mirrors the document’s live rows under the given reason', async () => {
    const executeRaw = jest.fn().mockResolvedValue(1);

    await expect(
      service.reverse(
        { $executeRaw: executeRaw } as unknown as Prisma.TransactionClient,
        { docId: DOC.docId, accYear: DOC.accYear },
        'Bill cancelled',
        'actor',
      ),
    ).resolves.toBe(1);

    const [strings, ...values] = executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(strings.join('?')).toContain('-o.pru_benefit_amt');
    expect(values).toEqual(['Bill cancelled', 'actor', DOC.docId, DOC.accYear]);
  });

  describe('check', () => {
    const row = (over: Record<string, unknown> = {}) => ({
      prm_id: SCHEME_A, prm_name: 'Diwali 10', prm_branch_id: null, prm_status: 'APPROVED',
      prm_is_active: true, prm_is_deleted: false, prm_bill_type: 'ALL', prm_branch_scope: 'ALL',
      prm_cust_scope: 'ALL', prm_valid_weekdays: null, start_date: '2026-10-01', end_date: '2026-10-31',
      from_time: null, to_time: null, now_time: '12:00:00', prm_max_uses_total: 0,
      prm_max_uses_per_cust: 0, prm_budget_amount: new Prisma.Decimal(0), branch_exclude: null,
      party_exclude: null, uses: 0, cust_uses: 0, given: new Prisma.Decimal(0), ...over,
    });
    const run = (
      over: Record<string, unknown>,
      opts: PromotionCheckOptions = {},
      doc: Partial<PromotionUsageDoc> = {},
    ) =>
      service
        .check(
          { $queryRaw: jest.fn().mockResolvedValue([row(over)]) } as unknown as Prisma.TransactionClient,
          { ...DOC, ...doc },
          [applied()],
          opts,
        )
        .then((r) => r.map((i) => `${i.code} ${i.reason}`));
    const LIVE = SALES_ERROR_CODES.PROMO_NOT_LIVE;
    const LIMIT = SALES_ERROR_CODES.PROMO_LIMIT;

    it('asks nothing for a bill without offers', async () => {
      const queryRaw = jest.fn();
      await expect(
        service.check({ $queryRaw: queryRaw } as unknown as Prisma.TransactionClient, DOC, []),
      ).resolves.toEqual([]);
      expect(queryRaw).not.toHaveBeenCalled();
    });

    it('locks limited offers on a save only', async () => {
      const queryRaw = jest.fn().mockResolvedValue([row()]);
      const tx = { $queryRaw: queryRaw } as unknown as Prisma.TransactionClient;
      await service.check(tx, DOC, [applied()]);
      expect(queryRaw).toHaveBeenCalledTimes(1);
      await service.check(tx, DOC, [applied()], { lock: true });
      expect((queryRaw.mock.calls[1][0] as string[]).join('?')).toContain('FOR NO KEY UPDATE');
    });

    // 2026-10-19 is a Monday.
    it.each([
      [{}, []],
      // The offer behind a coupon is no ordinary offer, live or not.
      [
        { prm_coupon_batch_id: 'lcb', prm_status: 'SUSPENDED' },
        [`${SALES_ERROR_CODES.COUPON_NOT_OFFER} works only with its coupon number`],
      ],
      [{ prm_status: 'SUSPENDED' }, [`${LIVE} is stopped`]],
      [{ prm_is_active: false }, [`${LIVE} is stopped`]],
      [{ start_date: '2026-10-20' }, [`${LIVE} has not started`]],
      [{ end_date: '2026-10-18' }, [`${LIVE} has ended`]],
      [{ end_date: '2026-10-19' }, []],
      [{ prm_valid_weekdays: 'SAT,SUN' }, [`${LIVE} is not on today`]],
      [{ prm_valid_weekdays: 'mon, TUE' }, []],
      [{ from_time: '09:00:00', to_time: '11:00:00' }, [`${LIVE} is not on at this time`]],
      [{ from_time: '22:00:00', to_time: '04:00:00', now_time: '23:30:00' }, []],
      [{ from_time: '22:00:00', to_time: '04:00:00' }, [`${LIVE} is not on at this time`]],
      [{ prm_bill_type: 'CREDIT' }, [`${LIVE} is not for this bill type`]],
      [{ prm_branch_id: 'branch-2' }, [`${LIVE} is not for this branch`]],
      [{ prm_branch_scope: 'LIST' }, [`${LIVE} is not for this branch`]],
      [{ prm_branch_scope: 'LIST', branch_exclude: true }, [`${LIVE} is not for this branch`]],
      [{ prm_branch_scope: 'LIST', branch_exclude: false }, []],
      [{ prm_cust_scope: 'LIST' }, [`${LIVE} is not for this customer`]],
      [{ prm_cust_scope: 'LIST', party_exclude: true }, [`${LIVE} is not for this customer`]],
      [{ prm_cust_scope: 'LIST', party_exclude: false }, []],
      [{ prm_max_uses_total: 5, uses: 4 }, []],
      [{ prm_max_uses_total: 5, uses: 5 }, [`${LIMIT} has reached its number of uses`]],
      [{ prm_max_uses_per_cust: 1, cust_uses: 1 }, [`${LIMIT} is already used by this customer`]],
      [{ prm_budget_amount: 500, given: 400 }, []],
      [{ prm_budget_amount: 500, given: 400.01 }, [`${LIMIT} has no budget left for this bill`]],
    ])('%j gives %j', async (over, expected) => {
      await expect(run(over, {}, { billType: 'CASH' })).resolves.toEqual(expected);
    });

    it('refuses an offer the company does not have', async () => {
      const tx = { $queryRaw: jest.fn().mockResolvedValue([]) } as unknown as Prisma.TransactionClient;
      await expect(service.check(tx, DOC, [applied()])).resolves.toMatchObject([{ code: LIVE }]);
    });

    it('has no limit per customer for the walk-in customer', async () => {
      await expect(run({ prm_max_uses_per_cust: 1, cust_uses: 9 }, { isWalkIn: true })).resolves.toEqual([]);
    });

    describe('a changed bill that already had the offer', () => {
      const prior = { applied: [applied()], custId: CUST_ID };

      it('keeps it although it has ended, stopped or reached its uses', async () => {
        const over = { end_date: '2026-10-01', prm_status: 'SUSPENDED', prm_max_uses_total: 1, uses: 3 };
        await expect(run(over, { prior })).resolves.toEqual([]);
      });

      it('judges a new customer on the customer list and on the uses per customer', async () => {
        const other = { prior: { ...prior, custId: 'someone-else' } };
        await expect(run({ prm_cust_scope: 'LIST' }, other)).resolves.toEqual([
          `${LIVE} is not for this customer`,
        ]);
        await expect(run({ prm_max_uses_per_cust: 1, cust_uses: 1 }, other)).resolves.toEqual([
          `${LIMIT} is already used by this customer`,
        ]);
      });

      it('judges the budget only when the discount grows', async () => {
        const over = { prm_budget_amount: 500, given: 900 };
        await expect(run(over, { prior })).resolves.toEqual([]);
        await expect(
          run(over, { prior: { ...prior, applied: [applied({ benefitAmt: 60 })] } }),
        ).resolves.toEqual([`${LIMIT} has no budget left for this bill`]);
      });
    });
  });
});
