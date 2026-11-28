import { Prisma } from '@prisma/client';
import { stockCostWithGst } from 'src/modules/stocks/selling-price-bulk/stock-cost.reader';
import {
  canMake,
  firstChoices,
  recipeCostWot,
  recipeLineCostWot,
  recipeText,
  type RecipeCostLine,
} from './recipe-cost.rules';

/**
 * THE GOLDEN TABLE (plan kit phase 1 §4.4 A, pictures 2 / 3, RP3). The Qt port
 * (recipe_cost_rules.cpp) must answer these same figures, to the last of 6 decimals.
 */
const line = (
  lineNo: number,
  inputName: string,
  qtyPer1: string,
  lossPct: string,
  inputLineCostWot: string | null,
  choiceNo = 1,
  inputUnitName: string | null = null,
): RecipeCostLine => ({
  lineNo,
  choiceNo,
  inputItemId: `${inputName}-id`,
  inputName,
  inputUnitName,
  qtyPer1,
  lossPct,
  inputLineCostWot,
});

const str = (value: Prisma.Decimal | null): string | null =>
  value === null ? null : value.toFixed();

// The packs of pictures 2 / 4 (SUGAR at 40.40 a kg, TOOR DAL at 125.00 a kg, w/o GST).
const SUGAR_500G = { lines: [line(1, 'SUGAR', '0.500', '1', '40.40', 1, 'kg')], packing: '0.60' };
const SUGAR_1KG = { lines: [line(1, 'SUGAR', '1.000', '1', '40.40', 1, 'kg')], packing: '0.80' };
const SUGAR_250G = { lines: [line(1, 'SUGAR', '0.250', '1', '40.40', 1, 'kg')], packing: '0.40' };
const TOOR_500G = {
  lines: [line(1, 'TOOR DAL', '0.500', '2', '125.00', 1, 'kg')],
  packing: '0.60',
};

/** Picture 3's hamper: a pack input's line cost is ITS recipe cost (one level, unrounded 6 dp). */
function diwaliCombo(brandBFirst = false) {
  const sugar1kg = recipeCostWot(SUGAR_1KG.lines, SUGAR_1KG.packing).costWot!.toFixed();
  const toor500g = recipeCostWot(TOOR_500G.lines, TOOR_500G.packing).costWot!.toFixed();
  return {
    lines: [
      line(1, 'Annapurna Organic Sona Masoori Rice 1 kg', '1', '0', '88.00'),
      line(2, 'Sugar 1 kg Pkt', '1', '0', sugar1kg),
      line(3, 'Toor Dal 500 g Pkt', '1', '0', toor500g),
      line(4, 'Sunflower Oil 1 L Pouch', '1', '0', '131.00'),
      line(5, 'Kaju Katli Box 250 g - Brand A', '1', '0', '200.00', brandBFirst ? 2 : 1),
      line(5, 'Kaju Katli Box 250 g - Brand B', '1', '0', '190.00', brandBFirst ? 1 : 2),
      line(6, 'Chocolate Gift Box 120 g', '1', '0', '80.00'),
    ],
    packing: '25.00',
  };
}

describe('recipeCostWot — the golden table (plan §4.4 A)', () => {
  it.each([
    // name, recipe, recipeCostWot, with GST % , recipeCost (stockCostWithGst)
    ['Sugar 500 g Pkt', SUGAR_500G, '21.002', 5, 22.0521],
    ['Sugar 1 kg Pkt', SUGAR_1KG, '41.604', 5, 43.6842],
    ['Sugar 250 g Pkt', SUGAR_250G, '10.601', 5, 11.13105],
    ['Toor Dal 500 g Pkt', TOOR_500G, '64.35', 5, 67.5675],
    ['Diwali Combo 2026 (Brand A first)', diwaliCombo(false), '629.954', 18, 743.34572],
    ['Diwali Combo 2026 (Brand B first)', diwaliCombo(true), '619.954', 18, 731.54572],
  ])('%s', (_name, recipe, wot, gst, withGst) => {
    const result = recipeCostWot(recipe.lines, recipe.packing);
    expect(str(result.costWot)).toBe(wot);
    expect(result.missing).toBeNull();
    // The with-GST figure is ALWAYS stockCostWithGst (no second cost reader).
    expect(stockCostWithGst(result.costWot, gst)).toBe(withGst);
  });

  it("the card's Cost per 1 column: 20.402 for SUGAR in the 500 g pack (picture 2)", () => {
    const result = recipeCostWot(SUGAR_500G.lines, SUGAR_500G.packing);
    expect(result.lines).toHaveLength(1);
    expect(str(result.lines[0].costPer1Wot)).toBe('20.402');
    // The card shows 2 dp.
    expect(result.costWot!.toFixed(2)).toBe('21.00');
  });

  it('the hamper sums the FIRST choice of every line: 604.954 + 25.00 packing', () => {
    const result = recipeCostWot(diwaliCombo().lines, diwaliCombo().packing);
    expect(result.lines.map((l) => l.lineNo)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.lines[4].inputName).toBe('Kaju Katli Box 250 g - Brand A');
    const inputs = result.lines.reduce((s, l) => s.plus(l.costPer1Wot!), new Prisma.Decimal(0));
    expect(inputs.toFixed()).toBe('604.954');
    // Picture 3 shows 629.95 (2 dp); with GST from the 6 dp figure: 743.35, not 743.34.
    expect(result.costWot!.toFixed(2)).toBe('629.95');
    expect(new Prisma.Decimal(stockCostWithGst(result.costWot, 18)!).toFixed(2)).toBe('743.35');
  });

  it('an input without a line cost: the recipe cost is null and the input is named', () => {
    const result = recipeCostWot(
      [line(1, 'SUGAR', '0.5', '1', '40.40'), line(2, 'BOX', '1', '0', null)],
      '0.60',
    );
    expect(result.costWot).toBeNull();
    expect(result.missing?.inputName).toBe('BOX');
    expect(result.lines[0].costPer1Wot?.toFixed()).toBe('20.402');
  });

  it('an "or" row without a cost does not matter: only first choices count', () => {
    const result = recipeCostWot(
      [line(1, 'SONA RICE BULK', '5', '1', '60'), line(1, 'PONNI RICE BULK', '5', '1.5', null, 2)],
      0,
    );
    expect(str(result.costWot)).toBe('303');
  });

  it('no lines: no recipe cost, nothing missing', () => {
    const result = recipeCostWot([], '0.60');
    expect(result.costWot).toBeNull();
    expect(result.missing).toBeNull();
  });

  it('3.0 "49 kg from 50": qty 1 + loss 2.0408 %', () => {
    // 50.00 × 1 × 1.020408 = 51.0204 (≈ 50 ÷ 49 × 50 = 51.0204)
    expect(recipeLineCostWot('50', '1', '2.0408')!.toFixed()).toBe('51.0204');
  });

  it('rounds each line to 6 dp half up before the sum', () => {
    // 0.3333333 × 1 × 1 → 0.333333 per line; two lines → 0.666666 (not 0.6666666 → 0.666667)
    const result = recipeCostWot(
      [line(1, 'A', '1', '0', '0.3333333'), line(2, 'B', '1', '0', '0.3333333')],
      0,
    );
    expect(str(result.costWot)).toBe('0.666666');
  });
});

describe('firstChoices', () => {
  it('takes the lowest choice of each line, lines in order (a line without its 1 still has one)', () => {
    const rows = [
      { lineNo: 2, choiceNo: 3 },
      { lineNo: 1, choiceNo: 2 },
      { lineNo: 1, choiceNo: 1 },
      { lineNo: 2, choiceNo: 2 },
    ];
    expect(firstChoices(rows)).toEqual([
      { lineNo: 1, choiceNo: 1 },
      { lineNo: 2, choiceNo: 2 },
    ]);
  });
});

describe('canMake (pictures 2 / 3)', () => {
  it('SUGAR 132.400 kg ÷ 0.500 = 264 (no loss in Can make)', () => {
    const result = canMake([{ lineNo: 1, choiceNo: 1, qtyPer1: '0.500', stockQty: '132.400' }]);
    expect(result.canMake?.toFixed()).toBe('264');
    expect(result.limitingLineNo).toBe(1);
  });

  it('per line the best single choice; the lowest line limits the hamper (Chocolate 45)', () => {
    const result = canMake([
      { lineNo: 1, choiceNo: 1, qtyPer1: 1, stockQty: 140 },
      { lineNo: 2, choiceNo: 1, qtyPer1: 1, stockQty: 64 },
      { lineNo: 3, choiceNo: 1, qtyPer1: 1, stockQty: 75 },
      { lineNo: 4, choiceNo: 1, qtyPer1: 1, stockQty: 120 },
      { lineNo: 5, choiceNo: 1, qtyPer1: 1, stockQty: 38 },
      { lineNo: 5, choiceNo: 2, qtyPer1: 1, stockQty: 60 },
      { lineNo: 6, choiceNo: 1, qtyPer1: 1, stockQty: 45 },
    ]);
    expect(result.lines.find((l) => l.lineNo === 5)).toEqual({
      lineNo: 5,
      bestChoiceNo: 2,
      canMake: new Prisma.Decimal(60),
    });
    expect(result.canMake?.toFixed()).toBe('45');
    expect(result.limitingLineNo).toBe(6);
  });

  it('negative or unknown stock counts as 0; no lines answers null', () => {
    expect(canMake([{ lineNo: 1, choiceNo: 1, qtyPer1: 1, stockQty: -3 }]).canMake?.toFixed()).toBe(
      '0',
    );
    expect(
      canMake([{ lineNo: 1, choiceNo: 1, qtyPer1: 1, stockQty: null }]).canMake?.toFixed(),
    ).toBe('0');
    expect(canMake([]).canMake).toBeNull();
  });
});

describe('recipeText (menu 30, picture C)', () => {
  it('a pack: "SUGAR 0.500 kg × 40.40 + 1 % + packing 0.60"', () => {
    expect(recipeText(recipeCostWot(SUGAR_500G.lines, SUGAR_500G.packing))).toBe(
      'SUGAR 0.500 kg × 40.40 + 1 % + packing 0.60',
    );
  });

  it('a pack line in another unit says the factor', () => {
    expect(
      recipeText(recipeCostWot(SUGAR_1KG.lines, SUGAR_1KG.packing), {
        unitFactor: 10,
        unitName: 'Bundle',
      }),
    ).toBe('SUGAR 1.000 kg × 40.40 + 1 % + packing 0.80 (× 10 per Bundle)');
  });

  it('a pack input keeps its 6 dp cost in words to 2..4 dp; a missing cost is said', () => {
    expect(
      recipeText(
        recipeCostWot(
          [
            line(1, 'Sugar 1 kg Pkt', '1', '0', '41.604', 1, 'Packet'),
            line(2, 'BOX', '2', '0', null),
          ],
          0,
        ),
      ),
    ).toBe('Sugar 1 kg Pkt 1.000 Packet × 41.604 + BOX 2.000 × no line cost');
  });

  it('no recipe: null', () => {
    expect(recipeText(recipeCostWot([], 0))).toBeNull();
  });
});
