import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertOrderNotChanged, assertPriceLevelsExist } from './order-save.guards';

const AT = '2026-12-24T10:00:00.123Z';
const stored = (at: string | null) => ({ soModifiedOn: at === null ? null : new Date(at) });

describe('assertOrderNotChanged (two screens on one order)', () => {
  it.each([
    ['the same time', AT, AT],
    ['the same moment written in IST', AT, '2026-12-24T15:30:00.123+05:30'],
    ['never modified', null, null],
    ['a client that sends nothing', AT, undefined],
  ])('passes %s', (_what, now, loaded) => {
    expect(() => assertOrderNotChanged(stored(now), { soBaseModifiedOn: loaded })).not.toThrow();
  });

  it.each([
    ['changed since', '2026-12-24T10:00:00.124Z', AT],
    ['first changed since', AT, null],
    ['not modified, yet a time is sent', null, AT],
  ])('refuses an order %s', (_what, now, loaded) => {
    try {
      assertOrderNotChanged(stored(now), { soBaseModifiedOn: loaded });
    } catch (e) {
      expect(e).toMatchObject({
        status: 409,
        response: { errors: [{ code: 'SALES_REVISION_STALE', field: 'soBaseModifiedOn' }] },
      });
      return;
    }
    throw new Error('was not refused');
  });
});

describe('assertPriceLevelsExist', () => {
  const tx = () => ({
    itemPriceLevel: { findMany: jest.fn().mockResolvedValue([{ iplId: 1 }, { iplId: 2 }]) },
  });
  const check = (t: ReturnType<typeof tx>, dto: object) =>
    assertPriceLevelsExist(t as never, dto as never);

  it('passes levels that are there, and a line that names none', async () => {
    await expect(
      check(tx(), { soPriceLevel: 1, items: [{ soiPriceLevel: 2 }, {}] }),
    ).resolves.toBeUndefined();
  });

  it('names the order and each line whose level is not there', async () => {
    await expect(
      check(tx(), { soPriceLevel: 0, items: [{ soiPriceLevel: 1 }, { soiPriceLevel: 99 }] }),
    ).rejects.toMatchObject({
      status: 409,
      response: {
        errors: [
          { field: 'soPriceLevel', code: 'SALE_ORDER_PRICE_LEVEL_NOT_FOUND' },
          { field: 'items.1.soiPriceLevel', code: 'SALE_ORDER_PRICE_LEVEL_NOT_FOUND' },
        ],
      },
    });
  });

  it('reads nothing when no level is sent', async () => {
    const t = tx();
    await check(t, {});
    expect(t.itemPriceLevel.findMany).not.toHaveBeenCalled();
  });

  it('has its wording', () => {
    const seed = readFileSync(join(process.cwd(), 'prisma/seed/Error_Messages.json'), 'utf8');
    expect(seed).toContain('"SALE_ORDER_PRICE_LEVEL_NOT_FOUND"');
  });
});
