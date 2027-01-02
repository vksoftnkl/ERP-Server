import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { type PromoScheme, buildIndexes } from '../../reports/price-list/price-list.schemes';
import type { CouponClient, CouponUseReader } from '../coupon/coupon-use.reader';
import type { CouponNumber } from '../coupon/coupon-use.rule';
import { type CouponTxnWriter, CouponUseService } from '../coupon/coupon-use.service';
import { couponInputOf } from './bill-coupons';
import { docTaxOf, partyDebitOf, snapshotFromDto, snapshotFromRows } from './bill-snapshot';
import type { SaveBillDto } from './dto/save-bill.dto';

/**
 * Equal CGST and SGST on the Sales Bill (owner, 01-01-2027): the desktop rounds each half by itself and puts the odd
 * paisa in the round off. The server checks a bill with a coupon against its own figures, for the desktop that does so
 * ('equal') and for the one before it ('split': the GST rounded once, then shared out).
 */
type Style = 'equal' | 'split';
interface Sold {
  price: number;
  gst?: number;
  qty?: number;
  style?: Style;
}
interface Charge {
  amount: number;
  /** Its own GST; 0 = none (Tax Applicable off). */
  gst: number;
  type?: 'ADD' | 'DEDUCT';
  /** Its share on each line, as the desktop spreads it; without it the charge is on its own row only. */
  shares?: number[];
  /** Apply Before Tax: in the taxable value of the lines. */
  beforeTax?: boolean;
}
interface Shop {
  sold: Sold[];
  style: Style;
  coupon?: number;
  igst?: boolean;
  charges?: Charge[];
  step?: number;
}

const r2 = (v: number): number => Number(new Prisma.Decimal(v.toFixed(8)).toFixed(2));
const sum = (v: number[]): number => r2(v.reduce((a, b) => a + b, 0));

/** As applyGstAndCess() and ChargeGridController::applyTax() split the GST of an amount. */
function gstOf(amount: number, perc: number, style: Style, igst: boolean) {
  const once = r2((amount * perc) / 100);
  if (igst) return { once, c: 0, s: 0, i: once };
  if (style === 'equal') {
    const half = r2((amount * perc) / 200);
    return { once, c: half, s: half, i: 0 };
  }
  const c = r2(once / 2);
  return { once, c, s: r2(once - c), i: 0 };
}

const d = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
function serviceWith(off: number): CouponUseService {
  const scheme = buildIndexes({
    id: 'prm-1',
    benefit: 'DISC_AMT',
    applyOn: 'BILL_AMOUNT',
    status: 'APPROVED',
    stackMode: 'EXCLUSIVE',
    branchId: '',
    billType: 'ALL',
    minBillAmount: d(0),
    minQty: d(0),
    maxBenefitPerBill: d(0),
    priceLevelId: 0,
    validWeekdays: '',
    isActive: true,
    branches: [],
    parties: [],
    items: [],
    slabs: [
      {
        id: 's1',
        benefit: 'DISC_AMT',
        exceeds: d(0),
        upto: null,
        discAmt: d(off),
        maxBenefitAmt: d(0),
      },
    ],
  } as unknown as PromoScheme);
  const number: CouponNumber = {
    lcpId: 'lcp-1',
    code: 'PG1-AAAA',
    status: 'ISSUED',
    custId: null,
    custName: null,
    givenOn: null,
    validFrom: null,
    validUpto: null,
    usedOn: null,
    givenHere: false,
    uses: { total: 0, amount: d(0), byCust: 0, byCustToday: 0 },
    own: null,
    kind: {
      lcbId: 'lcb-1',
      name: 'PONGAL',
      isActive: true,
      validFrom: null,
      validUpto: null,
      measureOn: 'BILL',
      withGst: true,
      maxPercOfBill: d(0),
      maxPerBill: 1,
      maxPerCust: 0,
      maxPerCustDay: 0,
      maxUses: 0,
      budget: d(0),
      paidBy: 'ANY',
      belowCost: 'ALLOW',
      isTransferable: true,
      allowTypedDisc: false,
      freeItems: new Map(),
      scheme,
    },
  };
  const reader = {
    clock: async () => '10:00:00',
    items: async () => new Map(),
    unitFactors: async () => new Map(),
    customer: async () => null,
    find: async (_c: unknown, _co: string, typed: string[]) =>
      typed.map((t) => ({ typed: t, lcpId: 'lcp-1', many: false })),
    numbers: async () => new Map([['lcp-1', number]]),
    customerCoupons: async () => [],
    kinds: async () => ({ kinds: new Map(), years: [] }),
  } as unknown as CouponUseReader;
  const config = { get: () => false } as unknown as ConfigService;
  return new CouponUseService(reader, {} as CouponTxnWriter, config);
}

const TX = {} as CouponClient;
const OPTS = { day: '2027-01-12', defaultCustomerId: null, roundOffStep: 1, dryRun: true };

/** The body the desktop sends; `parts` and `billAmt` are the server's answer for the coupon. */
function bodyOf(shop: Shop, parts: number[] = [], billAmt?: number): SaveBillDto {
  const igst = shop.igst ?? false;
  const step = shop.step ?? 1;
  const shareOf = (i: number, beforeTax: boolean) =>
    sum(
      (shop.charges ?? [])
        .filter((c) => (c.beforeTax ?? false) === beforeTax)
        .map((c) => (c.type === 'DEDUCT' ? -1 : 1) * (c.shares?.[i] ?? 0)),
    );
  const items = shop.sold.map((x, i) => {
    const gst = x.gst ?? 18;
    const qty = x.qty ?? 1;
    const coupon = parts[i] ?? 0;
    const netGross = Number(((x.price * qty) / (1 + gst / 100) - coupon).toFixed(4));
    const [before, after] = [shareOf(i, true), shareOf(i, false)];
    const taxable = r2(netGross + before);
    const tax = gstOf(taxable, gst, x.style ?? shop.style, igst);
    return {
      sbiLineNo: i + 1,
      sbiItemId: `item-${i}`,
      sbiItemUnitId: 'pcs',
      sbiBillQty: qty,
      sbiNetQty: qty,
      sbiNetGross: netGross,
      sbiTaxableAmt: taxable,
      sbiChrgBeforeTax: before,
      sbiChrgAfterTax: after,
      sbiBillSchAmt: coupon,
      sbiCouponAmt: coupon,
      sbiTaxPerc: gst,
      sbiCgstPerc: igst ? 0 : gst / 2,
      sbiSgstPerc: igst ? 0 : gst / 2,
      sbiIgstPerc: igst ? gst : 0,
      sbiCgstAmt: tax.c,
      sbiSgstAmt: tax.s,
      sbiIgstAmt: tax.i,
      sbiNetAmt: r2(taxable + tax.once + after),
    };
  });
  const charges = (shop.charges ?? []).map((c) => {
    const tax = gstOf(c.amount, c.gst, shop.style, igst);
    return {
      cdType: c.type ?? 'ADD',
      cdAmount: c.amount,
      cdBeforeTax: c.beforeTax ?? false,
      cdTaxApl: c.gst > 0,
      cdCgstAmt: tax.c,
      cdSgstAmt: tax.s,
      cdIgstAmt: tax.i,
      cdCessAmt: 0,
      cdNetAmt: r2(c.amount + tax.once),
    };
  });
  const sign = (c: { cdType: string }) => (c.cdType === 'DEDUCT' ? -1 : 1);
  const once = sum([
    ...items.map((i) => i.sbiNetAmt - i.sbiChrgAfterTax),
    ...charges.map((c) => (c.cdBeforeTax ? 0 : sign(c) * c.cdNetAmt)),
  ]);
  const taxable = sum([
    ...items.map((i) => i.sbiTaxableAmt),
    ...charges.map((c) => (c.cdTaxApl ? sign(c) * c.cdAmount : 0)),
  ]);
  const untaxed = sum(charges.map((c) => (c.cdTaxApl || c.cdBeforeTax ? 0 : sign(c) * c.cdAmount)));
  const tax = sum([
    ...items.map((i) => i.sbiCgstAmt + i.sbiSgstAmt + i.sbiIgstAmt),
    ...charges.map((c) => sign(c) * (c.cdCgstAmt + c.cdSgstAmt + c.cdIgstAmt)),
  ]);
  const total = billAmt ?? (step > 0 ? r2(Math.floor((once + step / 2) / step) * step) : once);
  return {
    sbCompanyId: 'comp',
    sbBranchId: 'main',
    sbAccYear: '2026-2027',
    sbBillType: 'CASH',
    sbPriceLevel: 1,
    sbRoundOffStep: step,
    sbTaxableAmt: taxable,
    sbTaxAmt: tax,
    sbRoundOff: r2(total - taxable - tax - untaxed),
    sbBillAmt: total,
    sbCoupons: shop.coupon ? [{ lcpCode: 'PG1-AAAA', amount: shop.coupon }] : [],
    items,
    charges,
  } as unknown as SaveBillDto;
}

/** The check while billing, then the save: what the server answers and how it judges the bill. */
async function sell(shop: Shop, change: (dto: SaveBillDto) => void = () => undefined) {
  const service = serviceWith(shop.coupon ?? 0);
  const inputOf = (dto: SaveBillDto) => couponInputOf(snapshotFromDto(dto, new Map()), OPTS);
  const answer = await service.preview(TX, inputOf(bodyOf(shop)));
  const dto = bodyOf(
    shop,
    answer.lines.map((l) => l.couponAmt),
    shop.coupon ? answer.totals.billAmt : undefined,
  );
  change(dto);
  const snap = snapshotFromDto(dto, new Map());
  const { refusals } = await service.judge(TX, couponInputOf(snap, OPTS));
  return {
    answer: answer.totals,
    billAmt: Number(dto.sbBillAmt),
    roundOff: Number(dto.sbRoundOff),
    refusals: refusals.map((r) => r.code),
    /** The guard SALES_AMOUNT_MISMATCH: both within a paisa. */
    addsUp:
      Math.abs(r2(partyDebitOf(snap, false) - snap.billAmt)) <= 0.01 &&
      Math.abs(r2(docTaxOf(snap) - snap.taxAmt)) <= 0.01,
  };
}
const OK = { refusals: [], addsUp: true };
const two55 = (style: Style): Shop => ({
  sold: [
    { price: 55, qty: 2 },
    { price: 77.77, gst: 28 },
  ],
  style,
  coupon: 10,
});

describe('a coupon on a bill with equal CGST and SGST', () => {
  it('2 x 55 + 77.77 with a 10 coupon: 178.00, round off 0.24', async () => {
    expect(await sell(two55('equal'))).toMatchObject({ ...OK, billAmt: 178, roundOff: 0.24 });
  });

  it('a desktop from before keeps 178.00 and 0.22, and the check answers that round off', async () => {
    const r = await sell(two55('split'));
    expect(r).toMatchObject({ ...OK, billAmt: 178, roundOff: 0.22 });
    expect(r.answer).toMatchObject({ billAmt: 178, roundOff: 0.22 });
  });

  it('the round off of the other desktop is refused on either bill', async () => {
    const as = (v: number) => (dto: SaveBillDto) => void (dto.sbRoundOff = v);
    for (const r of [
      await sell(two55('equal'), as(0.22)),
      await sell(two55('split'), as(0.24)),
      await sell(two55('equal'), as(0.26)),
    ]) {
      expect(r.refusals).toEqual(['SALES_COUPON_CHANGED']);
    }
  });

  it('a GST that is neither of the two does not move the round off further', async () => {
    const r = await sell(two55('equal'), (dto) => {
      dto.items![0].sbiCgstAmt = 9;
      dto.sbRoundOff = -5;
    });
    expect(r.refusals).toEqual(['SALES_COUPON_CHANGED']);
  });

  it('a bill with lines of both kinds is judged line by line', async () => {
    const sold: Sold[] = [
      ...Array<Sold>(4).fill({ price: 55, style: 'split' }),
      ...Array<Sold>(4).fill({ price: 55 }),
    ];
    const r = await sell({ sold, style: 'equal', coupon: 0.01 });
    expect(r).toMatchObject(OK);
  });

  it('50 x 55.00 is 2750.00 with round off 0.50, and a coupon of 50 makes it 2700.00', async () => {
    const sold = Array<Sold>(50).fill({ price: 55 });
    expect(await sell({ sold, style: 'equal' })).toMatchObject({
      ...OK,
      billAmt: 2750,
      roundOff: 0.5,
    });
    expect(await sell({ sold, style: 'equal', coupon: 50 })).toMatchObject({
      ...OK,
      billAmt: 2700,
    });
  });

  it('one line of 55.50 is 56.00', async () => {
    const shop: Shop = { sold: [{ price: 55.5 }], style: 'equal' };
    expect(await sell(shop)).toMatchObject({ ...OK, billAmt: 56, roundOff: 0.51 });
  });

  it('an IGST bill is as before: 178.00 and 0.22', async () => {
    expect(await sell({ ...two55('equal'), igst: true })).toMatchObject({
      ...OK,
      billAmt: 178,
      roundOff: 0.22,
    });
  });

  it('a charge with its own GST: its odd paisa is in the bill amount and in the round off', async () => {
    // 23.08 + 12 % is 25.85 with the GST rounded once and 25.84 by the halves; the lines are 59.65.
    const shop = (style: Style): Shop => ({
      sold: [{ price: 59.65, gst: 0 }],
      style,
      coupon: 1,
      charges: [{ amount: 23.08, gst: 12 }],
    });
    const before = await sell(shop('split'));
    const after = await sell(shop('equal'));
    expect(before).toMatchObject({ ...OK, billAmt: 85, answer: { billAmt: 85 } });
    expect(after).toMatchObject({ ...OK, billAmt: 85, answer: { billAmt: 85 } });
    expect(r2(after.roundOff - before.roundOff)).toBe(0.01);
  });

  it('a deducting charge takes its odd paisa off', async () => {
    const shop = (style: Style): Shop => ({
      sold: [{ price: 500 }],
      style,
      coupon: 10,
      charges: [{ amount: 23.08, gst: 12, type: 'DEDUCT' }],
    });
    const before = await sell(shop('split'));
    const after = await sell(shop('equal'));
    expect(after).toMatchObject({ ...OK, billAmt: before.billAmt });
    expect(before).toMatchObject(OK);
  });

  it('a net of a charge that is not its GST rounded once is not taken', () => {
    const oddWith = (cdNetAmt: number | null) => {
      const dto = bodyOf({ sold: [], style: 'equal', charges: [{ amount: 23.08, gst: 12 }] });
      dto.charges![0].cdNetAmt = cdNetAmt;
      return snapshotFromDto(dto, new Map()).charges[0].oddTax;
    };
    expect([25.85, 25.84, 30, null].map(oddWith)).toEqual([0.01, 0, 0, 0]);
  });

  it('a stored bill gives the same odd paisa as its body', () => {
    const dto = bodyOf({
      sold: [],
      style: 'equal',
      charges: [{ amount: 23.08, gst: 12, type: 'DEDUCT' }],
    });
    const stored = snapshotFromRows(
      { sbBillDate: new Date() } as never,
      [],
      dto.charges as never,
      [],
    );
    expect([stored, snapshotFromDto(dto, new Map())].map((s) => s.charges[0].oddTax)).toEqual([
      -0.01, -0.01,
    ]);
  });

  describe('with freight before and after tax (owner 01-01-2027, the Charge Master tick)', () => {
    /** Goods 1000.00 + 18 % on two lines, freight 100.00. */
    const shop = (freight: Partial<Charge>, over: Partial<Shop> = {}): Shop => ({
      sold: [{ price: 708 }, { price: 472 }],
      style: 'equal',
      charges: [{ amount: 100, gst: 0, shares: [60, 40], ...freight }],
      ...over,
    });
    const ticks: [string, Partial<Charge>, number][] = [
      ['with the goods', { beforeTax: true }, 1298],
      ['after tax', {}, 1280],
      ['after tax with its own 12 %', { gst: 12 }, 1292],
      ['after tax, on its own row only', { shares: undefined }, 1280],
    ];

    it.each(ticks)('%s: the coupon takes 50 off the same bill', async (_name, freight, billAmt) => {
      for (const igst of [false, true]) {
        for (const style of ['equal', 'split'] as const) {
          const as = (coupon?: number) => sell(shop(freight, { igst, style, coupon }));
          expect(await as()).toMatchObject({ ...OK, billAmt });
          expect(await as(50)).toMatchObject({ ...OK, billAmt: billAmt - 50 });
        }
      }
    });

    it('the coupon is worked out on the goods: the line parts are the same for every tick', async () => {
      const partsOf = async (freight: Partial<Charge>) => {
        const dto = bodyOf(shop(freight, { coupon: 50 }));
        const service = serviceWith(50);
        const r = await service.preview(TX, couponInputOf(snapshotFromDto(dto, new Map()), OPTS));
        return r.lines.map((l) => l.couponAmt);
      };
      const parts = await partsOf({});
      expect(parts).toHaveLength(2);
      expect(await partsOf({ beforeTax: true })).toEqual(parts);
      expect(await partsOf({ gst: 12 })).toEqual(parts);
    });

    it('a bill amount without the freight is refused', async () => {
      const r = await sell(shop({}, { coupon: 50 }), (dto) => void (dto.sbBillAmt = 1130));
      expect(r.refusals).toEqual(['SALES_COUPON_CHANGED']);
      expect(r.addsUp).toBe(false);
    });

    it('a row sent after tax while its lines still hold it before tax does not add up', async () => {
      const r = await sell(shop({ beforeTax: true }), (dto) => {
        dto.charges![0].cdBeforeTax = false;
      });
      expect(r.addsUp).toBe(false);
    });

    it('300 bills: every tick adds up, with equal halves and the odd paisa in the round off', async () => {
      let seed = 31;
      const next = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
      for (let k = 0; k < 300; k++) {
        const sold = Array.from({ length: 1 + next(8) }, () => ({
          price: (2000 + next(50000)) / 100,
          gst: [0, 5, 12, 18, 28][next(5)],
        }));
        const shares = sold.map(() => next(3000) / 100);
        const freight = { amount: sum(shares), shares };
        const rest = {
          sold,
          coupon: next(2) ? 1 + next(15) : undefined,
          igst: next(4) === 0,
          step: [1, 0.5, 0.01][k % 3],
        };
        for (const tick of [{ gst: 0, beforeTax: true }, { gst: 0 }, { gst: 12 }]) {
          const as = (style: Style) =>
            sell({ ...rest, style, charges: freight.amount > 0 ? [{ ...freight, ...tick }] : [] });
          const now = await as('equal');
          expect({ k, tick, ...now }).toMatchObject({ k, tick, ...OK });
          expect({ k, tick, billAmt: (await as('split')).billAmt }).toEqual({
            k,
            tick,
            billAmt: now.billAmt,
          });
        }
      }
    });
  });

  it('400 bills: both desktops save, at the same bill amount', async () => {
    let seed = 7;
    const next = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 400; k++) {
      const shop = (style: Style): Shop => ({
        sold,
        style,
        coupon,
        charges,
        step: [1, 0.5, 0.01][k % 3],
      });
      const sold = Array.from({ length: 1 + next(25) }, () => ({
        price: (2000 + next(50000)) / 100,
        gst: [0, 0.25, 3, 5, 12, 18, 28, 40][next(8)],
        qty: 1 + next(4),
      }));
      const coupon = 1 + next(15);
      const charges: Charge[] = Array.from({ length: next(3) }, () => ({
        amount: (100 + next(3000)) / 100,
        gst: [5, 12, 18][next(3)],
        type: next(3) ? 'ADD' : 'DEDUCT',
      }));
      const before = await sell(shop('split'));
      const after = await sell(shop('equal'));
      expect({ k, ...before }).toMatchObject({ k, ...OK });
      expect({ k, ...after }).toMatchObject({ k, ...OK, billAmt: before.billAmt });
    }
  });
});
