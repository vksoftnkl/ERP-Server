import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Prisma } from '@prisma/client';
import {
  GivenNumber,
  GiveTerms,
  GIVE_NOTES,
  amountPaid,
  couponsDue,
  isGiveDay,
  mayTakeBack,
  numbersToMake,
  onBillCancelled,
  onBillReturned,
  settlePlan,
} from './coupon-give.rule';

const dec = (value: number | string) => new Prisma.Decimal(value);
const terms = (over: Partial<GiveTerms> = {}): GiveTerms => ({
  every: dec(2000),
  billAbove: dec(0),
  maxPerBill: 3,
  maxPerCust: 0,
  ...over,
});
const number = (serialNo: number, over: Partial<GivenNumber> = {}): GivenNumber => ({
  lcpId: `n${serialNo}`,
  lcpCode: `PG${serialNo}`,
  lcbId: 'c1',
  lcbName: 'PONGAL',
  custId: 'ravi',
  serialNo,
  status: 'ISSUED',
  givenOn: '2027-01-12',
  ...over,
});
const serials = (numbers: GivenNumber[]) => numbers.map((n) => n.serialNo);

describe('coupon-give.rule', () => {
  describe('couponsDue: plan table 5.1, one for every 2,000, most 3', () => {
    it.each([
      [1999, 0],
      [4500, 2],
      [7000, 3],
      [9000, 3],
    ])('a bill of %d gives %d', (bill, gives) => {
      expect(couponsDue(dec(bill), terms(), 0)).toBe(gives);
    });

    it.each([
      ['1999.99', 0],
      ['2000', 1],
      ['5999.99', 2],
      ['6000', 3],
    ])('turns at the exact rupee: %s gives %d', (bill, gives) => {
      expect(couponsDue(dec(bill), terms(), 0)).toBe(gives);
    });
  });

  describe('couponsDue: the other limits', () => {
    it('gives none below Bill above, and counts from it on', () => {
      const t = terms({ billAbove: dec(5000) });

      expect(couponsDue(dec('4999.99'), t, 0)).toBe(0);
      expect(couponsDue(dec(5000), t, 0)).toBe(2);
    });

    it('gives one for the bill when One for every is 0', () => {
      expect(couponsDue(dec(9000), terms({ every: dec(0), billAbove: dec(500) }), 0)).toBe(1);
    });

    it.each([
      [0, 3],
      [2, 2],
      [4, 0],
      [6, 0],
    ])('a customer who has %d of at most 4 gets %d', (has, gives) => {
      expect(couponsDue(dec(9000), terms({ maxPerCust: 4 }), has)).toBe(gives);
    });

    it('a bill of nothing gives none', () => {
      expect(couponsDue(dec(0), terms({ every: dec(0) }), 0)).toBe(0);
    });

    it('measures what the customer pays without TCS', () => {
      expect(couponsDue(amountPaid(dec('2001.50'), dec('2')), terms(), 0)).toBe(0);
    });
  });

  it.each([
    ['2027-01-04', false],
    ['2027-01-05', true],
    ['2027-01-25', true],
    ['2027-01-26', false],
  ])('Given from 05/01 up to 25/01 on %s: %s', (today, open) => {
    expect(isGiveDay(today, '2027-01-05', '2027-01-25')).toBe(open);
    expect(isGiveDay(today, null, null)).toBe(true);
  });

  it('given coupons are taken back only from a smaller bill or for another customer', () => {
    const before = { custId: 'ravi', paid: dec(7000) };
    expect(mayTakeBack(before, { custId: 'ravi', paid: dec(7000) })).toBe(false);
    expect(mayTakeBack(before, { custId: 'ravi', paid: dec(9000) })).toBe(false);
    expect(mayTakeBack(before, { custId: 'ravi', paid: dec('6999.99') })).toBe(true);
    expect(mayTakeBack(before, { custId: 'mani', paid: dec(7000) })).toBe(true);
    expect(mayTakeBack(null, { custId: 'mani', paid: dec(1) })).toBe(false);
  });

  describe('settlePlan', () => {
    it('keeps every printed coupon when nothing may be taken back', () => {
      const held = [number(1), number(2), number(3, { custId: 'mani' })];
      expect(settlePlan(1, held, 'ravi', false)).toEqual({ cancel: [], add: 0 });
    });

    it('adds all on the first post and nothing when the post is repeated', () => {
      expect(settlePlan(3, [], 'ravi', true)).toEqual({ cancel: [], add: 3 });
      expect(settlePlan(3, [number(1), number(2), number(3)], 'ravi', true)).toEqual({
        cancel: [],
        add: 0,
      });
    });

    it('adds the missing ones when the bill grows', () => {
      expect(settlePlan(3, [number(1)], 'ravi', true)).toEqual({ cancel: [], add: 2 });
    });

    it('takes the last given back first when the bill shrinks', () => {
      const held = [number(9), number(1, { givenOn: '2027-01-14' }), number(8)];

      expect(serials(settlePlan(2, held, 'ravi', true).cancel)).toEqual([1]);
      expect(serials(settlePlan(1, held, 'ravi', true).cancel)).toEqual([1, 9]);
    });

    it('never takes a used one back', () => {
      const held = [
        number(1),
        number(2, { status: 'REDEEMED' }),
        number(3, { status: 'REDEEMED' }),
      ];

      expect(serials(settlePlan(1, held, 'ravi', true).cancel)).toEqual([1]);
      expect(settlePlan(1, held, 'ravi', true).add).toBe(0);
    });

    it('a blocked one is not replaced by an amend', () => {
      expect(settlePlan(1, [number(1, { status: 'BLOCKED' })], 'ravi', true)).toEqual({
        cancel: [],
        add: 0,
      });
    });

    it('another customer: the old one loses the unused, the new one gets all', () => {
      const held = [number(1), number(2, { status: 'REDEEMED' })];
      const plan = settlePlan(2, held, 'mani', true);

      expect(serials(plan.cancel)).toEqual([1]);
      expect(plan.add).toBe(2);
    });

    it('changed to a walk-in bill: every unused one is taken back', () => {
      const plan = settlePlan(0, [number(1), number(2, { custId: null })], null, true);

      expect(serials(plan.cancel)).toEqual([1, 2]);
      expect(plan.add).toBe(0);
    });
  });

  describe('the three questions of plan section 7', () => {
    const given = [
      number(1),
      number(2, { status: 'REDEEMED' }),
      number(3, { status: 'PARTIAL' }),
      number(4, { status: 'BLOCKED' }),
    ];

    it('1: a cancelled bill takes the unused back and names the used', () => {
      expect(serials(onBillCancelled(given).cancel)).toEqual([1]);
      expect(serials(onBillCancelled(given).used)).toEqual([2, 3]);
    });

    it('2: only a full return takes the unused back', () => {
      expect(serials(onBillReturned(given, true))).toEqual([1]);
      expect(onBillReturned(given, false)).toEqual([]);
    });

    it.each([
      [20, 3, 0],
      [19, 3, 100],
      [0, 3, 100],
      [30, 40, 100],
      [0, 250, 250],
    ])('3: with %d free and most %d a bill, %d are made', (free, maxPerBill, made) => {
      expect(numbersToMake(free, maxPerBill)).toBe(made);
    });
  });

  it('every note the seed words has the same code and params there', () => {
    const { rows } = JSON.parse(
      readFileSync(resolve(__dirname, '../../../../prisma/seed/Error_Messages.json'), 'utf8'),
    ) as { rows: Array<{ code: string; line: string; todo: string }> };
    const notes = [
      GIVE_NOTES.customerNeeded(),
      GIVE_NOTES.offline(),
      GIVE_NOTES.noNumbers(2),
      GIVE_NOTES.givenUsed('PG1', 'D1/00077'),
    ];

    for (const note of notes) {
      const row = rows.find((r) => r.code === note.code);
      const words = `${row?.line} ${row?.todo}`.replace(/\{(\w+)\}/g, (_, k: string) =>
        String(note.params[k]),
      );
      expect(words).toContain(note.message);
    }
  });
});
