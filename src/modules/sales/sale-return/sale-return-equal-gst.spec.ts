import { Prisma } from '@prisma/client';
import { SaleReturnBillReader, lineFactsOf } from './sale-return-bill-reader';
import {
  D,
  ZERO,
  addParts,
  basisTotals,
  baseOf,
  emptiesBill,
  lastSaleLine,
  mirrorBilledLines,
  mirrorCharges,
  totalsOf,
  zeroParts,
  type BillChargeFacts,
  type BillLineFacts,
  type Dec,
  type PriorBack,
} from './sale-return-money';

/**
 * A return of a bill with equal CGST and SGST (owner, 01-01-2027): 55.50 is stored as 47.03 + 4.23 + 4.23 with a line
 * net of 55.50, and the bill's round off holds the odd paisa. The bills are read from rows as the desktop saves them:
 * 'equal' now, 'split' before (4.24 + 4.23).
 */
type Style = 'equal' | 'split';
const r2 = (v: Dec): Dec => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const halvesOf = (amount: Dec, perc: number, style: Style) => {
  const once = r2(amount.times(perc).div(100));
  const c = style === 'equal' ? r2(amount.times(perc).div(200)) : r2(once.div(2));
  return { once, c, s: style === 'equal' ? c : once.minus(c) };
};

/** `freight`: the line's share of a charge, in its taxable value (before) or after its GST; `net` leaves the second out. */
function soldLine(
  no: number,
  price: number,
  qty: number,
  style: Style,
  gst = 18,
  igst = false,
  freight: { before?: number; after?: number } = {},
) {
  const goods = r2(
    D(price)
      .times(qty)
      .div(1 + gst / 100),
  );
  const taxable = goods.plus(freight.before ?? 0);
  const after = D(freight.after ?? 0);
  const { once, c, s } = halvesOf(taxable, gst, style);
  const net = taxable.plus(once);
  const facts = lineFactsOf({
    sbi_id: `bl-${no}`,
    sbi_acc_year: '2026-2027',
    sbi_line_no: no,
    sbi_item_id: `item-${no}`,
    sbi_item_unit_id: 'pcs',
    sbi_bill_qty: qty,
    sbi_to_base_factor: 1,
    sbi_gross_amt: goods,
    sbi_net_gross: goods,
    sbi_chrg_before_tax: freight.before ?? 0,
    sbi_chrg_after_tax: after,
    sbi_taxable_amt: taxable,
    sbi_cgst_amt: igst ? 0 : c,
    sbi_sgst_amt: igst ? 0 : s,
    sbi_igst_amt: igst ? once : 0,
    sbi_net_amt: r2(net.plus(after)),
    sbi_tax_perc: gst,
    sbi_cgst_perc: igst ? 0 : gst / 2,
    sbi_sgst_perc: igst ? 0 : gst / 2,
    sbi_igst_perc: igst ? gst : 0,
  } as never);
  return { facts, net };
}
type Line = ReturnType<typeof soldLine>;

const noCharges = { asks: new Map(), manual: { freight: false, loading: false } };

/** Returns one after the other, each `{ line number: quantity }`, with the bill's own round off at the end. */
function returnAll(
  lines: Line[],
  returns: Record<number, number>[],
  o: { step?: number; charges?: BillChargeFacts[] } = {},
) {
  const step = D(o.step ?? 1);
  const facts: BillLineFacts[] = lines.map((l) => l.facts);
  const charges = o.charges ?? [];
  /** One before tax is in its lines already. */
  const chargeParts = (c: BillChargeFacts) =>
    c.beforeTax
      ? ZERO
      : c.onBill.amount.plus(c.onBill.cgst).plus(c.onBill.sgst).plus(c.onBill.igst);
  const price = lines
    .reduce((t, l) => t.plus(l.net), ZERO)
    .plus(charges.reduce((t, c) => t.plus(chargeParts(c)).plus(c.oddTax ?? ZERO), ZERO));
  const billAmt = step.isZero() ? price : price.div(step).toDecimalPlaces(0, 4).times(step);
  const parts = facts
    .reduce(
      (t, l) =>
        t
          .plus(l.parts.taxableAmt)
          .plus(l.parts.cgstAmt)
          .plus(l.parts.sgstAmt)
          .plus(l.parts.igstAmt),
      ZERO,
    )
    .plus(charges.reduce((t, c) => t.plus(chargeParts(c)), ZERO));
  const prior = new Map<string, PriorBack>();
  const before = charges.map((c) => ({ ...c.backBefore }));
  let roundOffLeft = billAmt.minus(parts);
  const notes = returns.map((r) => {
    const done = mirrorBilledLines(
      { refno: 'b', date: '2027-01-01' },
      facts,
      prior,
      Object.entries(r).map(([no, qty], index) => ({
        index,
        lineNo: Number(no),
        splitNo: 1,
        itemId: `item-${no}`,
        itemUnitId: 'pcs',
        qty: D(qty),
        factor: D(1),
        billItemId: `bl-${no}`,
      })),
    );
    const empties = emptiesBill(facts, prior, done);
    const back = mirrorCharges({
      ...noCharges,
      charges: charges.map((c, i) => ({ ...c, backBefore: before[i] })),
      billBasis: basisTotals(facts.map((l) => ({ qtyBase: baseOf(l), parts: l.parts }))),
      returnBasis: basisTotals(done),
      emptiesBill: empties,
      defaultGiveBack: true,
    });
    const t = totalsOf({
      lines: done,
      charges: back,
      cashDisc: ZERO,
      roundOffStep: step,
      billRoundOffLeft: empties ? roundOffLeft : null,
    });
    roundOffLeft = roundOffLeft.minus(t.roundOff);
    back.forEach((c, i) => {
      for (const k of ['amount', 'cgst', 'sgst', 'igst', 'cess'] as const) {
        before[i][k] = before[i][k].plus(c.back[k]);
      }
    });
    for (const l of done) {
      const was = prior.get(l.billItemId!) ?? { base: ZERO, parts: zeroParts() };
      prior.set(l.billItemId!, {
        base: was.base.plus(l.qtyBase),
        parts: addParts(was.parts, l.parts),
      });
    }
    return t;
  });
  const total = (n: typeof notes) => n.reduce((t, x) => t.plus(x.creditNote), ZERO);
  return {
    billAmt: billAmt.toNumber(),
    notes,
    credit: notes.map((t) => t.creditNote.toNumber()),
    total: total(notes).toNumber(),
  };
}

const bill3 = (style: Style) => [55.5, 55, 77.77].map((p, i) => soldLine(i + 1, p, 1, style));

describe('a return of a bill with equal CGST and SGST', () => {
  it('only the 55.50 line gives back 56, as on a bill from before', () => {
    for (const style of ['split', 'equal'] as const) {
      expect(returnAll(bill3(style), [{ 1: 1 }]).credit).toEqual([56]);
    }
  });

  it('the halves go back equal, and the round off holds the odd paisa', () => {
    const [t] = returnAll(bill3('equal'), [{ 1: 1 }]).notes;
    expect([t.taxable, t.cgst, t.sgst, t.goods, t.roundOff].map(Number)).toEqual([
      47.03, 4.23, 4.23, 55.49, 0.51,
    ]);
  });

  it('the whole bill gives its full amount, at once and line by line', () => {
    for (const style of ['split', 'equal'] as const) {
      const whole = returnAll(bill3(style), [{ 1: 1, 2: 1, 3: 1 }]);
      expect([whole.billAmt, ...whole.credit]).toEqual([188, 188]);
      expect(returnAll(bill3(style), [{ 1: 1 }, { 2: 1 }, { 3: 1 }]).credit).toEqual([56, 55, 77]);
    }
  });

  it('50 x 55.00: 49 lines give 2695, the last gives 55', () => {
    const lines = Array.from({ length: 50 }, (_, i) => soldLine(i + 1, 55, 1, 'equal'));
    const first = Object.fromEntries(lines.slice(1).map((_, i) => [i + 1, 1]));
    const r = returnAll(lines, [first, { 50: 1 }]);
    expect([r.billAmt, ...r.credit]).toEqual([2750, 2695, 55]);
  });

  it('a line returned in parts gives each part its price, and the whole line in the end', () => {
    // 2 x 55.50 is 94.07 + 8.47 + 8.47 = 111.01: here the odd paisa is taken off.
    const lines = (style: Style) => [soldLine(1, 55.5, 2, style), soldLine(2, 20, 1, style)];
    const credit = (style: Style) => returnAll(lines(style), [{ 1: 1 }, { 1: 1 }, { 2: 1 }]).credit;
    expect(credit('equal')).toEqual([56, 56, 19]);
    // A bill from before is left as it was: its second piece is 55.49 by what is left of the parts.
    expect(credit('split')).toEqual([56, 55, 20]);
  });

  it('300 bills returned in two parts of each line give back the bill, and never more on the way', () => {
    let seed = 23;
    const next = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 300; k++) {
      const sold = Array.from({ length: 1 + next(6) }, () => ({
        price: (1000 + next(40000)) / 100,
        qty: 2 + next(4),
        gst: [5, 12, 18, 28][next(4)],
      }));
      const r = returnAll(
        sold.map((x, i) => soldLine(i + 1, x.price, x.qty, 'equal', x.gst)),
        sold.flatMap((x, i) => [{ [i + 1]: 1 }, { [i + 1]: x.qty - 1 }]),
      );
      expect({ k, total: r.total }).toEqual({ k, total: r.billAmt });
      expect({ k, least: Math.min(...r.credit) >= 0 }).toEqual({ k, least: true });
      r.notes.forEach((t) => expect(t.cgst.toString()).toBe(t.sgst.toString()));
    }
  });

  it('with no rounding a 55.00 line gives 55.00, not 54.99', () => {
    for (const step of [0, 0.01]) {
      expect(returnAll(bill3('equal'), [{ 2: 1 }], { step }).credit).toEqual([55]);
    }
  });

  it('an IGST bill has no odd paisa', () => {
    const { facts } = soldLine(1, 55.5, 1, 'equal', 18, true);
    expect(facts.oddTax!.toNumber()).toBe(0);
  });

  it('a stored net that rounding does not explain is left alone', () => {
    const row = (net: unknown) =>
      lineFactsOf({
        sbi_taxable_amt: 100,
        sbi_cgst_amt: 9,
        sbi_sgst_amt: 9,
        sbi_net_amt: net,
      } as never);
    expect([118.01, 117.99, 118, 118.02, 0, null].map((v) => row(v).oddTax!.toNumber())).toEqual([
      0.01, -0.01, 0, 0, 0, 0,
    ]);
  });

  it('a return without the bill, priced from the last sale, gives the price paid', () => {
    const { facts } = soldLine(1, 55.5, 1, 'equal');
    const ask = {
      index: 0,
      lineNo: 1,
      splitNo: 1,
      itemId: 'i',
      itemUnitId: 'u',
      qty: D(1),
      factor: D(1),
    };
    const note = (nature: 'INTRA' | 'INTER') =>
      totalsOf({
        lines: [lastSaleLine(facts, { refno: 'b', date: null }, ask, nature)],
        charges: [],
        cashDisc: ZERO,
        roundOffStep: D(1),
        billRoundOffLeft: null,
      });
    // To another state the tax is IGST rounded once: 8.47 and nothing odd.
    expect([note('INTRA'), note('INTER')].map((t) => [+t.roundOff, +t.creditNote])).toEqual([
      [0.51, 56],
      [0.5, 56],
    ]);
  });

  it('a charge with its own GST gives its odd paisa back with it', async () => {
    const client = {
      $queryRaw: async () => [
        {
          cd_id: 'cd-1',
          cd_acc_year: '2026-2027',
          cd_type: 'ADD',
          cd_tax_apl: true,
          cd_method: 'QTY',
          amount: 23.08,
          cgst: 1.38,
          sgst: 1.38,
          net: 25.85,
        },
      ],
    } as unknown as Prisma.TransactionClient;
    const charges = await new SaleReturnBillReader().billCharges(
      client,
      { sbId: 'b', accYear: 'y' },
      null,
    );
    expect(charges[0].oddTax!.toNumber()).toBe(0.01);
    // 59.65 + 25.85 = 85.50: the bill is 86, and so is its return.
    expect(returnAll([soldLine(1, 59.65, 1, 'equal', 0)], [{ 1: 1 }], { charges }).credit).toEqual([
      86,
    ]);
    // Half of it is 29.83 + 12.93 = 42.76, and the rest closes the bill.
    const r = returnAll([soldLine(1, 29.825, 2, 'equal', 0)], [{ 1: 1 }, { 1: 1 }], { charges });
    expect([r.billAmt, ...r.credit]).toEqual([86, 43, 43]);
  });

  describe('with freight before and after tax (owner 01-01-2027, the Charge Master tick)', () => {
    /** The freight row as the bill stores it, read by the return. */
    const freightRow = async (amount: number, over: Record<string, unknown> = {}) => {
      const row = {
        cd_id: 'cd-1',
        cd_acc_year: '2026-2027',
        cd_role: 'FREIGHT',
        cd_type: 'ADD',
        cd_before_tax: false,
        cd_tax_apl: false,
        cd_method: 'FIXED',
        amount,
        cgst: 0,
        sgst: 0,
        igst: 0,
        net: amount,
        ...over,
      };
      const client = { $queryRaw: async () => [row] } as unknown as Prisma.TransactionClient;
      return new SaleReturnBillReader().billCharges(client, { sbId: 'b', accYear: 'y' }, null);
    };
    /** Goods 600.00 + 400.00 and 18 %, freight 60.00 + 40.00. */
    const lines = (side: 'before' | 'after', igst = false) => [
      soldLine(1, 708, 1, 'equal', 18, igst, { [side]: 60 }),
      soldLine(2, 472, 1, 'equal', 18, igst, { [side]: 40 }),
    ];
    const ticks: [string, 'before' | 'after', Record<string, unknown>, number, number[]][] = [
      ['with the goods', 'before', { cd_before_tax: true }, 1298, [779, 519]],
      ['after tax', 'after', {}, 1280, [768, 512]],
      [
        'after tax with its own 12 %',
        'after',
        { cd_tax_apl: true, cgst: 6, sgst: 6, net: 112 },
        1292,
        [775, 517],
      ],
    ];

    it.each(ticks)(
      '%s: the whole bill, and line by line',
      async (_name, side, over, bill, parts) => {
        const charges = await freightRow(100, over);
        const whole = returnAll(lines(side), [{ 1: 1, 2: 1 }], { charges });
        expect([whole.billAmt, ...whole.credit]).toEqual([bill, bill]);
        const [t] = whole.notes;
        expect(t.cgst.toString()).toBe(t.sgst.toString());
        expect(returnAll(lines(side), [{ 1: 1 }, { 2: 1 }], { charges }).credit).toEqual(parts);
      },
    );

    it('the same to another state', async () => {
      const igst = { cd_tax_apl: true, igst: 12, net: 112 };
      for (const [side, over, bill] of [
        ['before', { cd_before_tax: true }, 1298],
        ['after', {}, 1280],
        ['after', igst, 1292],
      ] as const) {
        const charges = await freightRow(100, over);
        const r = returnAll(lines(side, true), [{ 1: 1 }, { 2: 1 }], { charges });
        expect([r.billAmt, r.total]).toEqual([bill, bill]);
        expect(r.notes.map((t) => +t.cgst)).toEqual([0, 0]);
      }
    });

    describe('a typed charge that splits to half a paisa on a line', () => {
      /** Two equal lines of `price`, each with `share` of the charge after tax. */
      const twoLines = (price: number, share: number, style: Style = 'equal') =>
        [1, 2].map((no) => soldLine(no, price, 1, style, 18, false, { after: share }));
      const each: Record<number, number>[] = [{ 1: 1 }, { 2: 1 }];

      it('is not taken for an odd paisa of the GST', () => {
        const oddOf = (price: number, share: number, style?: Style) =>
          twoLines(price, share, style)[0].facts.oddTax!.toNumber() + 0;
        expect([50.005, 50.0049, 50.0051, -50.005].map((v) => oddOf(118, v))).toEqual([0, 0, 0, 0]);
        // 55.50 has one of its own, 55.49 + 0.01: it stays. Split the old way it has none.
        expect([50.005, 50.0049, 50.0051, -50.005].map((v) => oddOf(55.5, v))).toEqual([
          0.01, 0.01, 0.01, 0.01,
        ]);
        expect(oddOf(55.5, 50.005, 'split')).toBe(0);
      });

      it('100.01 over two lines, no round off: 168.01 and 168.00', async () => {
        const r = returnAll(twoLines(118, 50.005), each, {
          charges: await freightRow(100.01),
          step: 0,
        });
        expect([r.billAmt, ...r.credit]).toEqual([336.01, 168.01, 168]);
        expect(r.notes.map((t) => +t.roundOff)).toEqual([0, 0]);
      });

      it('100.01 over two lines, round off to 1: 168 and 168', async () => {
        const r = returnAll(twoLines(118, 50.005), each, { charges: await freightRow(100.01) });
        expect([r.billAmt, ...r.credit]).toEqual([336, 168, 168]);
      });

      it('a part return of 168.49 is 168, and one of 168.50 is 169', async () => {
        // 100.97 is 50.485 a line: 168.49 back, which the paisa made 168.50. 100.99 is a true 168.50.
        const credit = async (freight: number, share: number) => {
          const r = returnAll(twoLines(118, share), each, { charges: await freightRow(freight) });
          expect(r.total).toBe(r.billAmt);
          return r.credit;
        };
        expect(await credit(100.97, 50.485)).toEqual([168, 169]);
        expect(await credit(100.99, 50.495)).toEqual([169, 168]);
      });

      it('300 bills with typed freight, returned line by line, give back the bill', async () => {
        let seed = 41;
        const next = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
        for (let k = 0; k < 300; k++) {
          const count = 2 + next(4);
          const freight = (100 + next(20000)) / 100;
          const price = (1000 + next(40000)) / 100;
          const sold = Array.from({ length: count }, (_, i) =>
            soldLine(i + 1, price, 1, 'equal', [5, 12, 18, 28][next(4)], false, {
              after: Number((freight / count).toFixed(4)),
            }),
          );
          const r = returnAll(
            sold,
            sold.map((_, i) => ({ [i + 1]: 1 })),
            { charges: await freightRow(freight), step: [0, 0.5, 1][k % 3] },
          );
          expect({ k, total: r.total }).toEqual({ k, total: r.billAmt });
        }
      });
    });
  });

  it('300 bills returned line by line give what a bill from before gives, and in the end the bill', () => {
    let seed = 11;
    const next = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 300; k++) {
      const sold = Array.from({ length: 1 + next(8) }, () => [
        (1000 + next(40000)) / 100,
        1 + next(3),
        [0, 5, 12, 18, 28][next(5)],
      ]);
      const as = (style: Style) =>
        returnAll(
          sold.map(([price, qty, gst], i) => soldLine(i + 1, price, qty, style, gst)),
          sold.map(([, qty], i) => ({ [i + 1]: qty })),
        );
      const now = as('equal');
      expect({ k, credit: now.credit }).toEqual({ k, credit: as('split').credit });
      expect({ k, total: now.total }).toEqual({ k, total: now.billAmt });
    }
  });
});
