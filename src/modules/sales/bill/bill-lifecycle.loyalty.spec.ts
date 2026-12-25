import type { Prisma } from '@prisma/client';
import { BillLifecycleService } from './bill-lifecycle.service';
import type { BillSnapshot } from './bill-snapshot';

/** Who may touch points: the master switch, the bill's Loyalty tick, the customer's Allow loyalty. */
type Party = { off: string | null; custGroupId: string | null };

const ask = (enabled: boolean, hasLoyalty: boolean, cus: unknown[]) => {
  const svc = Object.create(BillLifecycleService.prototype) as {
    loyaltyParty: (tx: Prisma.TransactionClient, s: BillSnapshot, on: boolean) => Promise<Party>;
  };
  const queryRaw = jest.fn().mockResolvedValue(cus);
  const result = svc.loyaltyParty(
    { $queryRaw: queryRaw } as unknown as Prisma.TransactionClient,
    { custId: 'c', hasLoyalty } as BillSnapshot,
    enabled,
  );
  return { result, queryRaw };
};

describe('BillLifecycleService loyalty on / off', () => {
  const allowed = [{ cus_group_id: 'g1', cus_allow_loyalty: true }];

  it('allows an allowed customer and hands on its group', async () => {
    await expect(ask(true, true, allowed).result).resolves.toEqual({
      off: null,
      custGroupId: 'g1',
    });
  });

  it.each([
    ['the company switch is off', false, true, allowed, /switched off for this company/],
    ['the bill is unticked', true, false, allowed, /tick is off/],
    [
      'the customer is not allowed',
      true,
      true,
      [{ cus_group_id: 'g1', cus_allow_loyalty: false }],
      /not allowed/,
    ],
    ['the customer is unknown', true, true, [], /not allowed/],
  ])('is off when %s', async (_n, on, tick, cus, why) => {
    const { off } = await ask(on, tick, cus).result;
    expect(off).toMatch(why);
  });
});
