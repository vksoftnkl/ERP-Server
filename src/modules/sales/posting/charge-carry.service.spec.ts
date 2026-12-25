import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { roleOf } from '../bill/bill-auto-charges.reader';
import { ChargeCarryService } from './charge-carry.service';
import { SALES_ERROR_CODES } from './types/posting.types';

const ORDER = { orderId: '019c6f6c-be87-7a11-8905-36092c46ac01', accYear: '2026-2027' };
const LINE_1 = '019c6f6c-be87-7a11-8905-36092c46ac11';
const CHARGE_A = '019c6f6c-be87-7a11-8905-36092c46aca1';
const CHARGE_B = '019c6f6c-be87-7a11-8905-36092c46acb2';

type Answer = unknown[] | ((values: unknown[]) => unknown[]);

/** A `$queryRaw` that answers by the SQL it is handed; an unrouted statement fails. */
function routedQuery(routes: [needle: string, answer: Answer][]): jest.Mock {
  return jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?');
    const hit = routes.find(([needle]) => sql.includes(needle));
    if (!hit) {
      throw new Error(`unrouted SQL: ${sql.slice(0, 120)}`);
    }
    return typeof hit[1] === 'function' ? hit[1](values) : hit[1];
  });
}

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

const chargeRow = (overrides: Record<string, unknown> = {}) => ({
  cd_id: CHARGE_A,
  cd_acc_year: '2026-2027',
  cd_chg_id: 'chg-freight',
  cd_chg_name: 'Freight',
  cd_amount: new Prisma.Decimal(100),
  cd_carried_amt: null,
  cd_carry_basis: 'PRORATA',
  chg_role: 'FREIGHT',
  cd_role: 'FREIGHT',
  ...overrides,
});

describe('ChargeCarryService', () => {
  const service = new ChargeCarryService({} as PrismaService);

  describe('propose', () => {
    /** An order whose lines total 300 taxable, with `openLeft` lines this bill does not take. */
    const orderTx = (charges: unknown[], openLeft: number, orderTaxable = 300) => {
      const queryRaw = routedQuery([
        ['public.txn_charge_detail', charges],
        ['SUM(soi_taxable_amt)', [{ order_taxable: new Prisma.Decimal(orderTaxable) }]],
        ['COUNT(*) AS n', [{ n: BigInt(openLeft) }]],
      ]);
      return { queryRaw, tx: { $queryRaw: queryRaw } as unknown as Prisma.TransactionClient };
    };
    const billLines = [{ srcLineId: LINE_1, taxableAmt: 100, qty: 4 }];

    it('offers nothing, and reads no further, for an order with no charges', async () => {
      const { tx, queryRaw } = orderTx([], 0);

      await expect(service.propose(tx, ORDER, billLines)).resolves.toEqual([]);
      expect(queryRaw).toHaveBeenCalledTimes(1);
    });

    it('counts what this same posted bill took as free again, for its amend', async () => {
      const { tx } = orderTx([chargeRow({ cd_carried_amt: new Prisma.Decimal(100) })], 0);
      const own = new Map([[CHARGE_A, new Prisma.Decimal(100)]]);
      const [mine] = await service.propose(tx, ORDER, billLines, { own });
      expect(mine).toMatchObject({ alreadyCarried: 0, proposed: 100 });
    });

    it('offers a PRORATA charge in proportion to the taxable value the bill takes', async () => {
      const { tx } = orderTx([chargeRow()], 2);

      await expect(service.propose(tx, ORDER, billLines)).resolves.toEqual([
        {
          srcChargeId: CHARGE_A,
          srcAccYear: '2026-2027',
          chargeId: 'chg-freight',
          chargeName: 'Freight',
          role: 'FREIGHT',
          amount: 100,
          alreadyCarried: 0,
          remaining: 100,
          basis: 'PRORATA',
          proposed: 33.33,
          completesOrder: false,
        },
      ]);
    });

    it.each([
      ['LOADING', 'FREIGHT', 'LOADING'],
      ['  ', 'freight', 'FREIGHT'],
      [null, null, null],
    ])('reads the role master first: master %p, row %p = %p', async (chg_role, cd_role, role) => {
      const { tx } = orderTx([chargeRow({ chg_role, cd_role })], 2);

      const [proposal] = await service.propose(tx, ORDER, billLines);

      expect(proposal.role).toBe(role);
      // The save check reads the same row the same way.
      expect(roleOf(chg_role, cd_role)).toBe(role);
    });

    it('never offers more than is left of the charge', async () => {
      const { tx } = orderTx([chargeRow({ cd_carried_amt: new Prisma.Decimal(90) })], 1);

      const [proposal] = await service.propose(tx, ORDER, billLines);

      expect(proposal).toMatchObject({ remaining: 10, proposed: 10 });
    });

    it('hands the bill that completes the order the remainder, closing the rounding gap', async () => {
      const { tx } = orderTx([chargeRow({ cd_carried_amt: new Prisma.Decimal(66.66) })], 0);

      const [proposal] = await service.propose(tx, ORDER, billLines);

      expect(proposal).toMatchObject({ completesOrder: true, remaining: 33.34, proposed: 33.34 });
    });

    it('asks which order lines the bill leaves open by the ids and quantities it takes', async () => {
      const { tx, queryRaw } = orderTx([chargeRow()], 1);

      await service.propose(tx, ORDER, [
        { srcLineId: LINE_1, taxableAmt: 50, qty: 4 },
        { srcLineId: 'line-2', taxableAmt: 50, qty: 1.5 },
      ]);

      const [, ...values] = queryRaw.mock.calls[2] as [TemplateStringsArray, ...unknown[]];
      expect(values).toEqual([
        [LINE_1, 'line-2'],
        ['4', '1.5'],
        ORDER.orderId,
        ORDER.accYear,
        null,
      ]);
    });

    it.each([
      ['FULL', 100],
      ['NONE', 0],
      ['MANUAL', 0],
    ])('offers a %s charge %p', async (basis, proposed) => {
      const { tx } = orderTx([chargeRow({ cd_carry_basis: basis })], 2);

      const [proposal] = await service.propose(tx, ORDER, billLines);

      expect(proposal).toMatchObject({ basis, proposed });
    });

    it('offers a POSTED bill what it took itself: its amend gives that back first', async () => {
      const { tx } = orderTx([chargeRow({ cd_carried_amt: new Prisma.Decimal(100) })], 0);

      const [others] = await service.propose(tx, ORDER, billLines);
      const [own] = await service.propose(tx, ORDER, billLines, {
        own: new Map([[CHARGE_A, new Prisma.Decimal(60)]]),
      });

      expect(others.proposed).toBe(0);
      expect(own).toMatchObject({ alreadyCarried: 40, remaining: 60, proposed: 60 });
    });

    it('takes the caller default basis for a charge that names none', async () => {
      const { tx } = orderTx([chargeRow({ cd_carry_basis: null })], 2);

      const [proposal] = await service.propose(tx, ORDER, billLines, { defaultBasis: 'FULL' });

      expect(proposal).toMatchObject({ basis: 'FULL', proposed: 100 });
    });

    it('offers nothing under PRORATA when the order has no taxable value to share by', async () => {
      const { tx } = orderTx([chargeRow()], 2, 0);

      const [proposal] = await service.propose(tx, ORDER, billLines);

      expect(proposal.proposed).toBe(0);
    });
  });

  describe('consume / release', () => {
    /** `roles`: the order rows' roles by id (none = a charge with no role, e.g. a discount). */
    const carryTx = (locked: unknown[], roles: Record<string, string> = {}) => {
      const queryRaw = routedQuery([
        ['FOR NO KEY UPDATE', locked],
        [
          'SELECT c.cd_id, m.chg_role, c.cd_role',
          ([ids]) =>
            (ids as string[]).map((id) => ({
              cd_id: id,
              chg_role: roles[id] ?? null,
              cd_role: null,
            })),
        ],
      ]);
      const executeRaw = jest.fn().mockResolvedValue(1);
      return {
        queryRaw,
        executeRaw,
        tx: { $queryRaw: queryRaw, $executeRaw: executeRaw } as unknown as Prisma.TransactionClient,
      };
    };
    const locked = (id: string, amount: number, carried: number | null) => ({
      cd_id: id,
      cd_amount: new Prisma.Decimal(amount),
      cd_carried_amt: carried === null ? null : new Prisma.Decimal(carried),
    });
    const deltasWritten = (executeRaw: jest.Mock) =>
      executeRaw.mock.calls.map(([, delta, id]) => [id, delta] as [unknown, unknown]);

    describe('overCarried: the post’s test, read only, for /bills/validate (23-12)', () => {
      const answer = async (
        amount: number,
        carried: number,
        opts: { role?: string; others?: number } & Parameters<typeof service.overCarried>[2] = {},
      ) => {
        const queryRaw = routedQuery([
          ['SELECT cd_id, cd_amount, cd_carried_amt', [locked(CHARGE_A, 250, carried)]],
          ['AS taken', [{ cd_src_cd_id: CHARGE_A, taken: new Prisma.Decimal(opts.others ?? 0) }]],
          [
            'SELECT c.cd_id, m.chg_role, c.cd_role',
            [{ cd_id: CHARGE_A, chg_role: opts.role ?? null, cd_role: null }],
          ],
        ]);
        const executeRaw = jest.fn();
        const out = await service.overCarried(
          { $queryRaw: queryRaw, $executeRaw: executeRaw } as unknown as Prisma.TransactionClient,
          [{ srcChargeId: CHARGE_A, amount }] as never,
          opts,
        );
        expect(executeRaw).not.toHaveBeenCalled();
        for (const [sql] of queryRaw.mock.calls as [TemplateStringsArray][]) {
          expect(sql.join('?')).not.toContain('FOR NO KEY UPDATE');
        }
        return out.map((o) => [o.after.toNumber(), o.whole.toNumber()]);
      };

      it('lists what goes above the order row, old freight rows included', async () => {
        await expect(answer(250, 0)).resolves.toEqual([]);
        await expect(answer(100, 200)).resolves.toEqual([[300, 250]]);
        await expect(answer(100, 200, { role: 'FREIGHT' })).resolves.toEqual([[300, 250]]);
      });

      it('a POSTED bill: its own share is not counted twice, and its held freight stands', async () => {
        await expect(answer(100, 200, { postedBillId: 'b', others: 100 })).resolves.toEqual([]);
        await expect(answer(100, 200, { postedBillId: 'b', others: 200 })).resolves.toEqual([
          [300, 250],
        ]);
        const held = new Map([[CHARGE_A, new Prisma.Decimal(100)]]);
        await expect(
          answer(100, 200, { postedBillId: 'b', others: 200, held, role: 'FREIGHT' }),
        ).resolves.toEqual([]);
      });
    });

    it('does nothing for rows that point at no order charge or carry nothing', async () => {
      const { tx, queryRaw } = carryTx([]);

      await expect(
        service.consume(tx, [
          { srcChargeId: null, srcAccYear: null, amount: 50 },
          { srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount: 0 },
        ]),
      ).resolves.toBe(0);
      expect(queryRaw).not.toHaveBeenCalled();
    });

    it('locks the source rows once each, in id order, before writing', async () => {
      const { tx, queryRaw } = carryTx([locked(CHARGE_A, 100, 0), locked(CHARGE_B, 100, 0)]);

      await service.consume(tx, [
        { srcChargeId: CHARGE_B, srcAccYear: '2026-2027', amount: 10 },
        { srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount: 10 },
        { srcChargeId: CHARGE_B, srcAccYear: '2026-2027', amount: 5 },
      ]);

      expect(queryRaw.mock.calls[0][1]).toEqual([CHARGE_A, CHARGE_B]);
      // Not FOR UPDATE: it would wait for a new bill's foreign key lock on the same row.
      expect((queryRaw.mock.calls[0][0] as string[]).join('?')).toContain('FOR NO KEY UPDATE');
    });

    it('nets several bill rows on one charge into one write', async () => {
      const { tx, executeRaw } = carryTx([locked(CHARGE_A, 100, 0), locked(CHARGE_B, 100, 0)]);

      await expect(
        service.consume(tx, [
          { srcChargeId: CHARGE_B, srcAccYear: '2026-2027', amount: 10 },
          { srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount: 12.5 },
          { srcChargeId: CHARGE_B, srcAccYear: '2026-2027', amount: 5 },
        ]),
      ).resolves.toBe(2);
      expect(deltasWritten(executeRaw)).toEqual([
        [CHARGE_B, '15.00'],
        [CHARGE_A, '12.50'],
      ]);
    });

    it('refuses to carry more than the order charge, judging the netted move', async () => {
      const { tx, executeRaw } = carryTx([locked(CHARGE_A, 100, 80)]);

      const refusal = await refusalOf(
        service.consume(tx, [
          { srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount: 15 },
          { srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount: 15 },
        ]),
      );

      expect(refusal).toMatchObject({
        status: 422,
        body: { errors: [{ field: 'charges', code: SALES_ERROR_CODES.CHARGE_OVER_CARRY }] },
      });
      expect(executeRaw).not.toHaveBeenCalled();
    });

    it('a freight / loading / unloading row: free only up to what the bill was POSTED with', async () => {
      // The order may have lowered the row since (the Sales Order no longer refuses that), so the
      // old bill's amend takes again what it held, whatever the order row says now.
      const row = (amount: number) => [{ srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount }];
      const held = new Map([[CHARGE_A, new Prisma.Decimal(30)]]);
      for (const role of ['FREIGHT', 'LOADING', 'UNLOADING']) {
        const roles = { [CHARGE_A]: role };
        const again = carryTx([locked(CHARGE_A, 100, 80)], roles);
        await expect(service.consume(again.tx, row(30), { held })).resolves.toBe(1);
        expect(deltasWritten(again.executeRaw)).toEqual([[CHARGE_A, '30.00']]);
        const lower = carryTx([locked(CHARGE_A, 100, 80)], roles);
        await expect(service.consume(lower.tx, row(10), { held })).resolves.toBe(1);
        // More than it held, and a bill that held none (an old draft adding the row): judged
        // against the order row as any charge (review 23-12).
        for (const opts of [{ held }, {}]) {
          const over = carryTx([locked(CHARGE_A, 100, 80)], roles);
          const refusal = await refusalOf(service.consume(over.tx, row(30.01), opts));
          expect(refusal).toMatchObject({
            status: 422,
            body: { errors: [{ code: SALES_ERROR_CODES.CHARGE_OVER_CARRY }] },
          });
          expect(over.executeRaw).not.toHaveBeenCalled();
        }
        // Inside what the order row has left it needs no exemption.
        const fits = carryTx([locked(CHARGE_A, 100, 80)], roles);
        await expect(service.consume(fits.tx, row(20))).resolves.toBe(1);
      }
      // Any other role keeps the refusal, beside a freight row in the same bill too.
      const { tx, executeRaw } = carryTx([locked(CHARGE_A, 100, 80), locked(CHARGE_B, 100, 80)], {
        [CHARGE_A]: 'FREIGHT',
        [CHARGE_B]: 'CASH_DISC',
      });
      const refusal = await refusalOf(
        service.consume(
          tx,
          [
            { srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount: 30 },
            { srcChargeId: CHARGE_B, srcAccYear: '2026-2027', amount: 30 },
          ],
          // Held of both: only the freight row is let through for it.
          { held: new Map([CHARGE_A, CHARGE_B].map((id) => [id, new Prisma.Decimal(30)])) },
        ),
      );
      expect(refusal).toMatchObject({
        status: 422,
        body: { errors: [{ code: SALES_ERROR_CODES.CHARGE_OVER_CARRY }] },
      });
      expect(executeRaw).not.toHaveBeenCalled();
    });

    it('lets a carry land exactly on the order charge', async () => {
      const { tx, executeRaw } = carryTx([locked(CHARGE_A, 100, 80)]);

      await service.consume(tx, [{ srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount: 20 }]);

      expect(executeRaw).toHaveBeenCalledTimes(1);
    });

    it('judges in Decimal: float sums neither refuse an exact carry nor let a paisa through', async () => {
      const row = (amount: number) => ({ srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount });
      // 0.1 + 0.2 is 0.30000000000000004 as floats: exactly the 0.30 that is left.
      const exact = carryTx([locked(CHARGE_A, 100, 99.7)]);
      await service.consume(exact.tx, [row(0.1), row(0.2)]);
      expect(deltasWritten(exact.executeRaw)).toEqual([[CHARGE_A, '0.30']]);
      // One paisa over is refused, with both figures at 2 places.
      const over = carryTx([locked(CHARGE_A, 100, 99.7)]);
      await expect(service.consume(over.tx, [row(0.1), row(0.21)])).rejects.toMatchObject({
        message: expect.stringContaining('carries 100.01 of an order charge of 100.00'),
      });
      expect(over.executeRaw).not.toHaveBeenCalled();
    });

    it('lets an override carry past the order charge', async () => {
      const { tx, executeRaw } = carryTx([locked(CHARGE_A, 100, 80)]);

      await service.consume(tx, [{ srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount: 30 }], {
        canOverride: true,
      });

      expect(deltasWritten(executeRaw)).toEqual([[CHARGE_A, '30.00']]);
    });

    describe('release', () => {
      const BILL = '019c6f6c-be87-7a11-8905-36092c46acc3';
      const mine = [{ srcChargeId: CHARGE_A, srcAccYear: '2026-2027', amount: 33.33 }];
      const releaseTx = (others: number | null) => {
        const executeRaw = jest.fn().mockResolvedValue(1);
        const queryRaw = routedQuery([
          ['FOR NO KEY UPDATE', []],
          [
            'SUM(ABS(c.cd_amount))',
            others === null ? [] : [{ cd_src_cd_id: CHARGE_A, taken: new Prisma.Decimal(others) }],
          ],
        ]);
        const tx = { $queryRaw: queryRaw, $executeRaw: executeRaw };
        return { queryRaw, executeRaw, tx: tx as unknown as Prisma.TransactionClient };
      };

      it('leaves on the order row what the other posted bills carry, 0 when there are none', async () => {
        for (const [others, left] of [
          [66.67, '66.67'],
          [null, '0.00'],
        ] as const) {
          const { tx, executeRaw, queryRaw } = releaseTx(others);
          await expect(service.release(tx, mine, BILL)).resolves.toBe(1);
          expect(deltasWritten(executeRaw)).toEqual([[CHARGE_A, left]]);
          // The lock first, then the count, without the bill itself.
          const sql = queryRaw.mock.calls.map((c) => (c[0] as string[]).join('?'));
          expect(sql[0]).toContain('FOR NO KEY UPDATE');
          expect(sql[1]).toContain("b.sb_status = 'POSTED'");
          expect(queryRaw.mock.calls[1][2]).toBe(BILL);
        }
      });

      it('touches nothing for a bill that carried nothing', async () => {
        const { tx, queryRaw } = releaseTx(null);
        const own = [{ srcChargeId: null, srcAccYear: null, amount: 50 }];
        await expect(service.release(tx, own, BILL)).resolves.toBe(0);
        expect(queryRaw).not.toHaveBeenCalled();
      });
    });
  });
});
