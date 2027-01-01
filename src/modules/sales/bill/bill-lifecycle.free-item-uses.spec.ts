import { BillLifecycleService } from './bill-lifecycle.service';

interface Applied {
  schemeId: string;
  freeQty: number;
  lineCount: number;
}

const applied = (items: object[], couponSchemeIds: string[] = []): Applied[] =>
  (
    Object.create(BillLifecycleService.prototype) as {
      promoApplied(snap: object): Applied[];
    }
  ).promoApplied({ items, couponSchemeIds });

const freeLine = (freeType: string | null) => ({
  schemeId: 'free-scheme',
  taxableAmt: 0,
  qty: 1,
  schDiscAmt: 0,
  billSchAmt: 0,
  couponAmt: 0,
  isFree: true,
  freeType,
});

/** A use is only recorded when freeQty or the discount is not 0, and the use limits count those records. */
describe('free-item offers: the use is counted', () => {
  it('without a free type, as the desktop sends the line of an offer', () => {
    expect(applied([freeLine(null)])).toMatchObject([
      { schemeId: 'free-scheme', freeQty: 1, lineCount: 1 },
    ]);
  });

  it('with the type SCHEME', () => {
    expect(applied([freeLine('SCHEME')])[0].freeQty).toBe(1);
  });

  it.each(['SAMPLE', 'REPLACEMENT'])('a %s is no free item of the offer', (type) => {
    expect(applied([freeLine(type)])[0].freeQty).toBe(0);
  });

  it("a coupon's free item stays out", () => {
    expect(applied([freeLine(null)], ['free-scheme'])).toEqual([]);
  });
});
