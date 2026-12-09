import { Prisma } from '@prisma/client';
import {
  PackItemFacts,
  PackRecipe,
  foodMark,
  fssaiDateText,
  istDay,
  netQtyText,
  packLabelValues,
  qtyText,
  recipeOf,
  shelfLifeDays,
  unitPriceText,
} from './sticker-pack-label';

/**
 * Kit phase 1 B2 (sticker S-P3, plan §14.2 item 2): the pack fields of a
 * label — net qty from the Made from tab, unit sale price (LM PC r.6), food
 * mark, label note and the FSSAI 5(10) text dates.
 */

const D = (value: number | string) => new Prisma.Decimal(value);
const one = (
  qty: number | string,
  uqc: string | null,
  unitName: string | null = uqc,
): PackRecipe => ({
  kind: 'ONE',
  qtyPer1: D(qty),
  uqc,
  unitName,
});
const LAW = { ddmmyyMaxDays: 90, unitPriceSmallMax: 1000 };

describe('qtyText', () => {
  it('at most 3 dp, no trailing zeros', () => {
    expect(qtyText(D('0.5'))).toBe('0.5');
    expect(qtyText(D('250.000'))).toBe('250');
    expect(qtyText(D('1.2500'))).toBe('1.25');
    expect(qtyText(D('0.0004'))).toBe('0');
  });
});

describe('netQtyText (the recipe × the label unit)', () => {
  it('mass: KGS input → g below 1000, kg from 1000', () => {
    expect(netQtyText(one('0.5', 'KGS'), D(1), 'PKT')).toBe('500 g');
    expect(netQtyText(one('0.25', 'KGS'), D(1), 'PKT')).toBe('250 g');
    expect(netQtyText(one('1', 'KGS'), D(1), 'PKT')).toBe('1 kg');
    expect(netQtyText(one('1.5', 'KGS'), D(1), 'PKT')).toBe('1.5 kg');
    expect(netQtyText(one('200', 'GMS'), D(1), 'PKT')).toBe('200 g');
  });

  it('volume: LTR / MLT → ml or L', () => {
    expect(netQtyText(one('0.5', 'LTR'), D(1), 'BTL')).toBe('500 ml');
    expect(netQtyText(one('1', 'LTR'), D(1), 'BTL')).toBe('1 L');
    expect(netQtyText(one('750', 'MLT'), D(1), 'BTL')).toBe('750 ml');
  });

  it('the label unit’s factor multiplies (a CASE of 10 × 500 g = 5 kg)', () => {
    expect(netQtyText(one('0.5', 'KGS'), D(10), 'CASE')).toBe('5 kg');
  });

  it('another UQC prints the qty and the input unit’s name; a hamper "1 <unit>"; no recipe blank', () => {
    expect(netQtyText(one('6', 'NOS', 'NOS'), D(1), 'BOX')).toBe('6 NOS');
    expect(netQtyText({ kind: 'MANY' }, D(1), 'HAMPER')).toBe('1 HAMPER');
    expect(netQtyText(null, D(1), 'PKT')).toBeNull();
    expect(netQtyText(one('0', 'KGS'), D(1), 'PKT')).toBeNull();
  });
});

describe('unitPriceText (LM PC r.6: per g / ml below LM_UNIT_PRICE_SMALL_MAX, else per kg / L)', () => {
  it('500 g at ₹25 → 0.05 per g; 999 g / 999 ml are still "small"', () => {
    expect(unitPriceText(D(25), one('0.5', 'KGS'), D(1), 1000)).toBe('0.05 per g');
    expect(unitPriceText(D('99.9'), one('0.999', 'KGS'), D(1), 1000)).toBe('0.10 per g');
    expect(unitPriceText(D('99.9'), one('999', 'MLT'), D(1), 1000)).toBe('0.10 per ml');
  });

  it('SHOULD-FIX 5 (user 2026-12-09): exactly 1 kg / 1 L / 1000 g prints per kg / L, not 0.07 per g', () => {
    expect(unitPriceText(D(68), one('1', 'KGS'), D(1), 1000)).toBe('68.00 per kg');
    expect(unitPriceText(D(64), one('1000', 'GMS'), D(1), 1000)).toBe('64.00 per kg');
    expect(unitPriceText(D(120), one('1', 'LTR'), D(1), 1000)).toBe('120.00 per L');
    // a CASE of 2 × 500 g is 1 kg too
    expect(unitPriceText(D(50), one('0.5', 'KGS'), D(2), 1000)).toBe('50.00 per kg');
  });

  it('above the limit → per kg / L, 2 dp half up', () => {
    expect(unitPriceText(D(340), one('5', 'KGS'), D(1), 1000)).toBe('68.00 per kg');
    expect(unitPriceText(D(199), one('2', 'LTR'), D(1), 1000)).toBe('99.50 per L');
    expect(unitPriceText(D('100.01'), one('1.5', 'KGS'), D(1), 1000)).toBe('66.67 per kg');
  });

  it('blank: no MRP, a hamper, another UQC, no statutory row', () => {
    expect(unitPriceText(null, one('0.5', 'KGS'), D(1), 1000)).toBeNull();
    expect(unitPriceText(D(25), { kind: 'MANY' }, D(1), 1000)).toBeNull();
    expect(unitPriceText(D(25), one('6', 'NOS'), D(1), 1000)).toBeNull();
    expect(unitPriceText(D(25), one('0.5', 'KGS'), D(1), null)).toBeNull();
  });
});

describe('FSSAI 5(10) dates', () => {
  it('shelf life ≤ 90 days → DD/MM/YY, else MMM YYYY (upper case)', () => {
    expect(fssaiDateText('2026-12-09', 30, 90)).toBe('09/12/26');
    expect(fssaiDateText('2026-12-09', 90, 90)).toBe('09/12/26');
    expect(fssaiDateText('2026-12-09', 91, 90)).toBe('DEC 2026');
    expect(fssaiDateText('2027-05-31', 180, 90)).toBe('MAY 2027');
  });

  it('no statutory row → DD/MM/YY; unknown shelf life with a row → MMM YYYY; no date → blank', () => {
    expect(fssaiDateText('2026-12-09', 400, null)).toBe('09/12/26');
    expect(fssaiDateText('2026-12-09', null, 90)).toBe('DEC 2026');
    expect(fssaiDateText(null, 30, 90)).toBeNull();
  });

  it('shelf life: the shorter of the item’s expiry days and the label’s own span (SHOULD-FIX 4)', () => {
    // a use by capped by an input lot: 180 days on the item, 27 on the label → 27
    expect(shelfLifeDays(180, '2026-12-09', '2027-01-05')).toBe(27);
    expect(shelfLifeDays(180, '2026-12-09', '2026-12-20')).toBe(11);
    // the label's span longer than the item's days → the item's days
    expect(shelfLifeDays(60, '2026-12-09', '2027-06-07')).toBe(60);
    // one known → that one (the blank-shelf-life fallback, kept)
    expect(shelfLifeDays(null, '2026-12-09', '2027-01-08')).toBe(30);
    expect(shelfLifeDays(180, '2026-12-09', null)).toBe(180);
    expect(shelfLifeDays(180, null, '2027-01-08')).toBe(180);
    expect(shelfLifeDays(0, '2026-12-09', null)).toBeNull();
    // not a date → that side is unknown
    expect(shelfLifeDays(180, 'bad', '2027-01-08')).toBe(180);
    expect(shelfLifeDays(null, 'bad', '2027-01-08')).toBeNull();
  });
});

describe('foodMark / recipeOf / istDay', () => {
  it('VEG / NON_VEG print; NOT_FOOD and blank do not', () => {
    expect(foodMark('VEG')).toBe('VEG');
    expect(foodMark('non_veg')).toBe('NON_VEG');
    expect(foodMark('NOT_FOOD')).toBeNull();
    expect(foodMark(null)).toBeNull();
  });

  it('no line → null; one line → ONE; several → MANY', () => {
    expect(recipeOf(0, null, null, null)).toBeNull();
    expect(recipeOf(1, '0.5', 'KGS', 'KG')).toEqual(one('0.5', 'KGS', 'KG'));
    expect(recipeOf(3, '1', 'NOS', 'NOS')).toEqual({ kind: 'MANY' });
  });

  it('IST day: 20:00 UTC is the next day in India', () => {
    expect(istDay(new Date('2026-12-09T20:00:00Z'))).toBe('2026-12-10');
    expect(istDay(new Date('2026-12-09T10:00:00Z'))).toBe('2026-12-09');
  });
});

describe('packLabelValues', () => {
  const sugar: PackItemFacts = {
    foodType: 'VEG',
    labelNote: 'Store in a cool, dry place',
    expiryDays: 180,
    recipe: one('1', 'KGS', 'KG'),
  };

  it('a Make’s frozen recipe (0.5 kg) wins over the item’s current one (1 kg)', () => {
    const values = packLabelValues(
      {
        facts: sugar,
        recipe: one('0.5', 'KGS', 'KG'),
        unitFactor: D(1),
        unitName: 'PKT',
        mrp: D(34),
        packedOn: '2026-11-20',
        useBy: '2027-05-19',
      },
      LAW,
    );
    expect(values).toEqual({
      net_qty: '500 g',
      unit_price: '0.07 per g',
      food_mark: 'VEG',
      label_note: 'Store in a cool, dry place',
      packed_on_text: 'NOV 2026',
      use_by_text: 'MAY 2027',
    });
  });

  it('no Make recipe → the item’s own; a short shelf life → DD/MM/YY; exactly 1 kg → per kg', () => {
    const values = packLabelValues(
      {
        facts: { ...sugar, expiryDays: 60 },
        unitFactor: D(1),
        unitName: 'PKT',
        mrp: D(68),
        packedOn: '2026-12-09',
        useBy: '2027-02-07',
      },
      LAW,
    );
    expect(values.net_qty).toBe('1 kg');
    expect(values.unit_price).toBe('68.00 per kg');
    expect(values.packed_on_text).toBe('09/12/26');
    expect(values.use_by_text).toBe('07/02/27');
  });

  it('SHOULD-FIX 4: 180 days on the item but a use by capped to 27 days → DD/MM/YY on both dates', () => {
    const values = packLabelValues(
      {
        facts: sugar,
        recipe: one('0.5', 'KGS', 'KG'),
        unitFactor: D(1),
        unitName: 'PKT',
        mrp: D(34),
        packedOn: '2026-12-09',
        useBy: '2027-01-05',
      },
      LAW,
    );
    expect(values.packed_on_text).toBe('09/12/26');
    expect(values.use_by_text).toBe('05/01/27');
    // the same item with its full 180 days → MMM YYYY
    const full = packLabelValues(
      {
        facts: sugar,
        recipe: one('0.5', 'KGS', 'KG'),
        unitFactor: D(1),
        unitName: 'PKT',
        mrp: D(34),
        packedOn: '2026-12-09',
        useBy: '2027-06-07',
      },
      LAW,
    );
    expect([full.packed_on_text, full.use_by_text]).toEqual(['DEC 2026', 'JUN 2027']);
  });

  it('an item with no facts (not found) → all blank but the dates', () => {
    const values = packLabelValues(
      {
        facts: undefined,
        unitFactor: null,
        unitName: null,
        mrp: null,
        packedOn: '2026-12-09',
        useBy: null,
      },
      LAW,
    );
    expect(values).toEqual({
      net_qty: null,
      unit_price: null,
      food_mark: null,
      label_note: null,
      packed_on_text: 'DEC 2026',
      use_by_text: null,
    });
  });
});
