import { Prisma } from '@prisma/client';

/**
 * Kit phase 1 (plan inventory/kit-repack/plan-kit-phase-1-2026-11-27.md §4.2) — THE recipe cost
 * rule, written once. PURE: no Prisma client, no Nest, no clock. The Qt client ports it
 * (`src/modules/inventory/common/recipe_cost_rules.cpp`) and both are held to the one golden
 * table in `recipe-cost.rules.spec.ts` (§4.4's figures).
 *
 * THE FOOTING (11-27): every figure here is WITHOUT GST, the stock ledger's footing. A with-GST
 * figure is never made here: it is always `stockCostWithGst(recipeCostWot, GST % of the item it
 * belongs to)` (src/modules/stocks/selling-price-bulk/stock-cost.reader.ts).
 *
 * For one made item, per 1 of its BASE unit, w/o GST:
 *
 *   recipeCostWot = Σ over the recipe's lines (the FIRST choice of each line):
 *                     costPer1Wot(line) = round6( inputLineCostWot × qtyPer1 × (1 + lossPct ÷ 100) )
 *                 + packingCharge                                      → round6 (half up)
 *
 *   inputLineCostWot = the input's own recipeCostWot when the input has a recipe (a pack: one
 *                      level, Q10), else the input's base-unit price line cost w/o GST in force
 *                      at the branch (the reader decides which line: see ItemRecipeGateway
 *                      .baseLineCosts), else null.
 *   One first-choice input without a cost → the made item's recipe cost is null, and `missing`
 *   names that input ("no line cost: <input>").
 *
 * "First choice" = the LOWEST choice number of a line (1 normally; an offline merge that left a
 * line without its 1 still has a first choice). Lines in line-number order. "Or" rows never
 * enter the cost (Q12 b: a Make starts with the first choice).
 *
 * Rounding: each line's Cost per 1 (the card's column) is rounded to 6 dp half up, then the sum
 * plus packing is rounded to 6 dp half up. The card shows 2 dp (21.002 → 21.00); the rules keep
 * 6 (picture 3's hamper takes the 1 kg pack at 41.604, not 41.60).
 */

export const RECIPE_COST_DP = 6;

type DecimalValue = Prisma.Decimal.Value;

const toDecimal = (value: DecimalValue): Prisma.Decimal => new Prisma.Decimal(value);

/** One recipe row as the rule reads it (a first choice or an "or" row). */
export interface RecipeCostLine {
  lineNo: number;
  /** 1 = first choice; 2.. = the "or" rows of the line. */
  choiceNo: number;
  inputItemId: string;
  inputName?: string | null;
  /** The input's base unit name, for recipeText ("kg"). */
  inputUnitName?: string | null;
  /** In the input's base unit, per 1 base unit of the made item. */
  qtyPer1: DecimalValue;
  /** Allowed loss %, 0 to below 100. */
  lossPct: DecimalValue;
  /** The input's line cost w/o GST per its base unit; null = none. */
  inputLineCostWot: DecimalValue | null;
}

/** One first-choice line, worked. */
export interface RecipeCostLineResult {
  lineNo: number;
  choiceNo: number;
  inputItemId: string;
  inputName: string | null;
  inputUnitName: string | null;
  qtyPer1: Prisma.Decimal;
  lossPct: Prisma.Decimal;
  inputLineCostWot: Prisma.Decimal | null;
  /** The card's "Cost per 1" column: null when the input has no cost. */
  costPer1Wot: Prisma.Decimal | null;
}

export interface RecipeCostResult {
  /** Per 1 base unit of the made item, w/o GST, 6 dp. Null: no recipe, or an input without a cost. */
  costWot: Prisma.Decimal | null;
  /** The first choice of every line, in line order. */
  lines: RecipeCostLineResult[];
  /** The first first-choice line whose input has no cost; null when every one has one. */
  missing: RecipeCostLineResult | null;
  packingCharge: Prisma.Decimal;
}

/** The first choice (lowest choice number) of each line, in line order. */
export function firstChoices<T extends { lineNo: number; choiceNo: number }>(
  rows: readonly T[],
): T[] {
  const byLine = new Map<number, T>();
  for (const row of rows) {
    const kept = byLine.get(row.lineNo);
    if (!kept || row.choiceNo < kept.choiceNo) {
      byLine.set(row.lineNo, row);
    }
  }
  return [...byLine.values()].sort((a, b) => a.lineNo - b.lineNo);
}

/**
 * One line's Cost per 1: inputLineCostWot × qtyPer1 × (1 + lossPct ÷ 100), 6 dp half up.
 * Null when the input has no cost.
 */
export function recipeLineCostWot(
  inputLineCostWot: DecimalValue | null | undefined,
  qtyPer1: DecimalValue,
  lossPct: DecimalValue,
): Prisma.Decimal | null {
  if (inputLineCostWot === null || inputLineCostWot === undefined) {
    return null;
  }
  return toDecimal(inputLineCostWot)
    .times(qtyPer1)
    .times(toDecimal(1).plus(toDecimal(lossPct).dividedBy(100)))
    .toDecimalPlaces(RECIPE_COST_DP, Prisma.Decimal.ROUND_HALF_UP);
}

/** The recipe cost of one made item (see the file header). */
export function recipeCostWot(
  rows: readonly RecipeCostLine[],
  packingCharge: DecimalValue | null | undefined,
): RecipeCostResult {
  const packing = toDecimal(packingCharge ?? 0);
  const lines: RecipeCostLineResult[] = firstChoices(rows).map((row) => ({
    lineNo: row.lineNo,
    choiceNo: row.choiceNo,
    inputItemId: row.inputItemId,
    inputName: row.inputName ?? null,
    inputUnitName: row.inputUnitName ?? null,
    qtyPer1: toDecimal(row.qtyPer1),
    lossPct: toDecimal(row.lossPct),
    inputLineCostWot: row.inputLineCostWot === null ? null : toDecimal(row.inputLineCostWot),
    costPer1Wot: recipeLineCostWot(row.inputLineCostWot, row.qtyPer1, row.lossPct),
  }));
  if (!lines.length) {
    return { costWot: null, lines, missing: null, packingCharge: packing };
  }
  const missing = lines.find((line) => line.costPer1Wot === null) ?? null;
  if (missing) {
    return { costWot: null, lines, missing, packingCharge: packing };
  }
  const costWot = lines
    .reduce((sum, line) => sum.plus(line.costPer1Wot!), toDecimal(0))
    .plus(packing)
    .toDecimalPlaces(RECIPE_COST_DP, Prisma.Decimal.ROUND_HALF_UP);
  return { costWot, lines, missing: null, packingCharge: packing };
}

/** One recipe row with the stock where it is taken from (its base unit), for Can make. */
export interface CanMakeLine {
  lineNo: number;
  choiceNo: number;
  qtyPer1: DecimalValue;
  /** The input's stock at its Taken from godown, base unit; null = unknown (counts as 0). */
  stockQty: DecimalValue | null;
}

export interface CanMakeResult {
  /** Per line: the best single choice (the "or" row with the most), whole units. */
  lines: Array<{ lineNo: number; bestChoiceNo: number; canMake: Prisma.Decimal }>;
  /** The made item's Can make now: the lowest line; null with no lines. */
  canMake: Prisma.Decimal | null;
  /** The line that limits it (its first line on a tie); null with no lines. */
  limitingLineNo: number | null;
}

/**
 * Can make (picture 2 / 3): per choice floor(stock ÷ qty per 1) — no loss, as drawn (132.400 ÷
 * 0.500 = 264); per line the best single choice (picture 3: Kaju Katli Brand B's 60); the made
 * item = the lowest line (Chocolate's 45). Stock below 0 counts as 0.
 */
export function canMake(rows: readonly CanMakeLine[]): CanMakeResult {
  const byLine = new Map<number, { bestChoiceNo: number; canMake: Prisma.Decimal }>();
  for (const row of rows) {
    const qty = toDecimal(row.qtyPer1);
    const stock = toDecimal(row.stockQty ?? 0);
    const n =
      qty.greaterThan(0) && stock.greaterThan(0)
        ? stock.dividedBy(qty).toDecimalPlaces(0, Prisma.Decimal.ROUND_FLOOR)
        : toDecimal(0);
    const kept = byLine.get(row.lineNo);
    if (
      !kept ||
      n.greaterThan(kept.canMake) ||
      (n.equals(kept.canMake) && row.choiceNo < kept.bestChoiceNo)
    ) {
      byLine.set(row.lineNo, { bestChoiceNo: row.choiceNo, canMake: n });
    }
  }
  const lines = [...byLine.entries()]
    .sort(([a], [b]) => a - b)
    .map(([lineNo, v]) => ({ lineNo, ...v }));
  if (!lines.length) {
    return { lines, canMake: null, limitingLineNo: null };
  }
  const limiting = lines.reduce((low, line) => (line.canMake.lessThan(low.canMake) ? line : low));
  return { lines, canMake: limiting.canMake, limitingLineNo: limiting.lineNo };
}

/** 2..4 decimals: 0.6 → "0.60", 0.625 → "0.625", 40.4 → "40.40". */
function money(value: Prisma.Decimal): string {
  let text = value.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP).toFixed(4);
  while (text.endsWith('0') && text.length - text.indexOf('.') > 3) {
    text = text.slice(0, -1);
  }
  return text;
}

/** A percentage without trailing zeros: 1.0000 → "1", 2.0408 → "2.0408". */
function percent(value: Prisma.Decimal): string {
  return value
    .toFixed()
    .replace(/(\.\d*?)0+$/, '$1')
    .replace(/\.$/, '');
}

/**
 * The recipe in words, per 1 base unit of the made item (menu 30's recipeText, picture C):
 * "SUGAR 0.500 kg × 40.40 + 1 % + packing 0.60". A hamper joins its first choices with " + ".
 * An input without a cost reads "× no line cost". Null with no lines. `per` adds the unit of a
 * line that is not the base unit: "… (× 10 per Box)".
 */
export function recipeText(
  result: RecipeCostResult,
  per?: { unitFactor: DecimalValue; unitName: string | null } | null,
): string | null {
  if (!result.lines.length) {
    return null;
  }
  const parts = result.lines.map((line) => {
    const name = line.inputName ?? line.inputItemId;
    const unit = line.inputUnitName ? ` ${line.inputUnitName}` : '';
    const cost = line.inputLineCostWot === null ? 'no line cost' : money(line.inputLineCostWot);
    const loss = line.lossPct.greaterThan(0) ? ` + ${percent(line.lossPct)} %` : '';
    return `${name} ${line.qtyPer1.toFixed(3)}${unit} × ${cost}${loss}`;
  });
  let text = parts.join(' + ');
  if (result.packingCharge.greaterThan(0)) {
    text += ` + packing ${money(result.packingCharge)}`;
  }
  if (per) {
    const factor = toDecimal(per.unitFactor);
    if (!factor.equals(1)) {
      text += ` (× ${percent(factor)}${per.unitName ? ` per ${per.unitName}` : ''})`;
    }
  }
  return text;
}
