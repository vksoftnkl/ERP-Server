import { Prisma } from '@prisma/client';
import { resolveSaleLinePrice } from './sale-line-price';

/**
 * Review step 6 (D12): the shared sale-line price resolver the item-price lookup and the
 * Sale Bill rate lock both use. Its misses are reasons, never throws; the customer rate
 * only lowers levels 1–4. (The lookup's own suite covers the payload built around it.)
 */
const d = (v: number | string) => new Prisma.Decimal(v);
const ITEM = '019c6f6c-be87-7a11-8905-36092c46f701';
const IUC = '019c6f6c-be87-7a11-8905-36092c46f702';
const UNIT = '019c6f6c-be87-7a11-8905-36092c46f703';

const row = (o: Record<string, unknown> = {}) => ({
  ipmId: 'ipm-1',
  ipmItemId: ITEM,
  ipmUcUnitId: IUC,
  ipmCompanyId: null,
  ipmBranchId: null,
  ipmKeyMrp: d(-1),
  ipmKeySp: d(-1),
  ipmEffectiveFrom: new Date('2026-01-01T00:00:00.000Z'),
  ipmEffectiveTo: new Date('9999-12-31T00:00:00.000Z'),
  ipmIsDeleted: false,
  ipmSalesPriceA: d(100),
  ipmSalesPriceB: d(95),
  ipmSalesPriceC: d(0),
  ipmSalesPriceD: d(0),
  ipmMaxPrice: d(120),
  ipmMinPrice: d(80),
  ipmCostPrice: d(70),
  ipmDiscPerc: d(5),
  ipmDiscQty: d(0),
  itemUnitConversion: { iucId: IUC, iucUnitId: UNIT, iucUnitSlno: 1, unit: null },
  ...o,
});

const client = (o: Record<string, unknown> = {}) => ({
  itemMaster: {
    findFirst: jest.fn(async () => ({
      itemId: ITEM,
      itemRetailItem: false,
      itemCompanyId: null,
      itemBranchId: null,
      itemWeighScale: false,
    })),
  },
  itemPriceMaster: { findMany: jest.fn(async () => [row()]) },
  stockLot: { findFirst: jest.fn(async () => null) },
  custItemRate: { findFirst: jest.fn(async () => ({ csrDiscQty: d(3) })) },
  itemQtyPrice: { findMany: jest.fn(async () => []) },
  $queryRaw: jest.fn(async () => [{ ord: BigInt(1), trackMrp: false, trackSalePrice: false }]),
  ...o,
});

const query = (o: Record<string, unknown> = {}) => ({
  itemId: ITEM,
  unitId: UNIT,
  companyId: 'c',
  branchId: 'b',
  priceLevel: 1,
  docDate: '2026-11-20',
  ...o,
});

describe('resolveSaleLinePrice', () => {
  it('prices the level on the headline row; no customer = no customer rate read', async () => {
    const c = client();
    const answer = await resolveSaleLinePrice(c as never, query());
    expect(answer).toMatchObject({ ok: true, basePrice: 100, customerDiscQty: 0, salesPrice: 100 });
    expect(c.custItemRate.findFirst).not.toHaveBeenCalled();
  });

  it('a customer rate takes its per-unit discount off levels 1–4 only', async () => {
    expect(
      await resolveSaleLinePrice(client() as never, query({ customerId: 'cus' })),
    ).toMatchObject({
      basePrice: 100,
      customerDiscQty: 3,
      salesPrice: 97,
    });
    expect(
      await resolveSaleLinePrice(client() as never, query({ customerId: 'cus', priceLevel: 5 })),
    ).toMatchObject({ basePrice: 120, customerDiscQty: 0, salesPrice: 120 });
  });

  it('misses are reasons, not throws', async () => {
    expect(
      await resolveSaleLinePrice(
        client({ itemMaster: { findFirst: jest.fn(async () => null) } }) as never,
        query(),
      ),
    ).toEqual({ ok: false, reason: 'ITEM_NOT_FOUND' });
    expect(
      await resolveSaleLinePrice(client() as never, query({ unitId: 'another-unit' })),
    ).toEqual({ ok: false, reason: 'PRICE_NOT_FOUND' });
    expect(
      await resolveSaleLinePrice(client() as never, query({ lotId: 'lot-of-another-item' })),
    ).toEqual({ ok: false, reason: 'LOT_NOT_FOUND' });
  });

  describe('R2 A5b: a held lot whose bucket has no price row', () => {
    const tracked = async () => [{ ord: BigInt(1), trackMrp: true, trackSalePrice: true }];
    /** Headline only, every price 0: the textile item on dev (01a16de4-283b…). */
    const zeroHeadline = row({
      ipmSalesPriceA: d(0),
      ipmSalesPriceB: d(0),
      ipmMaxPrice: d(0),
      ipmMinPrice: d(480),
      ipmCostPrice: d(250),
    });
    const lotClient = (o: Record<string, unknown> = {}) =>
      client({
        itemPriceMaster: { findMany: jest.fn(async () => [zeroHeadline]) },
        stockLot: { findFirst: jest.fn(async () => ({ sltMrp: d(550), sltSalePrice: d(450) })) },
        $queryRaw: jest.fn(tracked),
        ...o,
      });

    it('takes the lot’s MRP and, at level A, its sale price; the rest is the headline’s', async () => {
      const answer = await resolveSaleLinePrice(lotClient() as never, query({ lotId: 'lot' }));
      expect(answer).toMatchObject({
        ok: true,
        key: { mrp: 550, salePrice: 450 },
        resolved: { source: 'MASTER' },
        basePrice: 450,
        salesPrice: 450,
        maxPrice: 550,
        // R2 review m2 (owner 19-12): the headline's minimum 480 is for the normal price
        minPrice: 0,
        priceFromLot: true,
      });
      // level 5 = the MRP
      expect(
        await resolveSaleLinePrice(lotClient() as never, query({ lotId: 'lot', priceLevel: 5 })),
      ).toMatchObject({ basePrice: 550, maxPrice: 550, minPrice: 0, priceFromLot: true });
    });

    it('every selling level A–D takes the lot’s sale price (owner 19-12); min / cost stay the headline’s', async () => {
      for (const priceLevel of [2, 3, 4]) {
        expect(
          await resolveSaleLinePrice(lotClient() as never, query({ lotId: 'lot', priceLevel })),
        ).toMatchObject({ basePrice: 450, maxPrice: 550, priceFromLot: true });
      }
      expect(
        await resolveSaleLinePrice(lotClient() as never, query({ lotId: 'lot', priceLevel: 6 })),
      ).toMatchObject({ basePrice: 480, maxPrice: 550, minPrice: 480, priceFromLot: false });
      expect(
        await resolveSaleLinePrice(lotClient() as never, query({ lotId: 'lot', priceLevel: 7 })),
      ).toMatchObject({ basePrice: 250, maxPrice: 550, priceFromLot: false });
    });

    it('the customer’s per-unit discount still comes off the lot’s price', async () => {
      expect(
        await resolveSaleLinePrice(
          lotClient() as never,
          query({ lotId: 'lot', customerId: 'cus' }),
        ),
      ).toMatchObject({ basePrice: 450, customerDiscQty: 3, salesPrice: 447 });
    });

    it('a priced bucket wins over the lot’s own figures (BUCKET, as before)', async () => {
      const bucket = row({
        ipmId: 'ipm-550',
        ipmKeyMrp: d(550),
        ipmKeySp: d(450),
        ipmSalesPriceA: d(430),
        ipmMaxPrice: d(550),
      });
      const c = lotClient({
        itemPriceMaster: { findMany: jest.fn(async () => [zeroHeadline, bucket]) },
      });
      expect(await resolveSaleLinePrice(c as never, query({ lotId: 'lot' }))).toMatchObject({
        resolved: { source: 'BUCKET' },
        basePrice: 430,
        maxPrice: 550,
        // a BUCKET line keeps its row's minimum (the row() default, 80)
        minPrice: 80,
        priceFromLot: false,
      });
      // at level B too: the bucket row's own B price, not the lot's sale price
      expect(
        await resolveSaleLinePrice(c as never, query({ lotId: 'lot', priceLevel: 2 })),
      ).toMatchObject({ resolved: { source: 'BUCKET' }, basePrice: 95, priceFromLot: false });
    });

    it('an untracked dimension is blanked: no lot figure stands in for it', async () => {
      const mrpOnly = lotClient({
        $queryRaw: jest.fn(async () => [{ ord: BigInt(1), trackMrp: true, trackSalePrice: false }]),
      });
      expect(await resolveSaleLinePrice(mrpOnly as never, query({ lotId: 'lot' }))).toMatchObject({
        key: { mrp: 550, salePrice: null },
        basePrice: 0,
        maxPrice: 550,
        minPrice: 480,
        priceFromLot: false,
      });
      // an item that tracks neither asks for its headline: nothing of the lot is used
      expect(
        await resolveSaleLinePrice(
          lotClient({
            $queryRaw: jest.fn(async () => [
              { ord: BigInt(1), trackMrp: false, trackSalePrice: false },
            ]),
          }) as never,
          query({ lotId: 'lot' }),
        ),
      ).toMatchObject({ basePrice: 0, maxPrice: 0, priceFromLot: false });
    });

    it('without a lot, a typed MRP / sale price with no row is still the headline (plan test 2/3)', async () => {
      expect(
        await resolveSaleLinePrice(lotClient() as never, query({ mrp: 550, salePrice: 450 })),
      ).toMatchObject({
        resolved: { source: 'MASTER' },
        basePrice: 0,
        maxPrice: 0,
        priceFromLot: false,
      });
    });
  });

  it('a row not yet in force is not a price', async () => {
    const c = client({
      itemPriceMaster: {
        findMany: jest.fn(async () => [
          row({ ipmEffectiveFrom: new Date('2026-12-01T00:00:00.000Z') }),
        ]),
      },
    });
    expect(await resolveSaleLinePrice(c as never, query())).toEqual({
      ok: false,
      reason: 'PRICE_NOT_FOUND',
    });
  });
});
