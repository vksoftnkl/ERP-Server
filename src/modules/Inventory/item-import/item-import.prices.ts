import { Prisma } from '@prisma/client';

/**
 * Item Import plan rev 2 decisions 5–8, rev 3 R3-3 / R3-5 — the figures of the file, worked out as
 * the Item card's price grid does (NexERP item_price_rule.h, ItemPriceRule::withTax / withoutTax),
 * in Decimal:
 *
 *   withTax(wot)  = wot + wot × (GST% + cess%) / 100 + cess per unit
 *   withoutTax(v) = (v − cess per unit) / (1 + (GST% + cess%) / 100)
 *
 * cess% = tax_cess_perc + tax_acess_perc; cess per unit = tax_cess_per_unit + tax_acess_per_unit.
 * A worked-out twin is rounded to 2 places (half up).
 */
export interface PriceTax {
  gst: Prisma.Decimal;
  cessPerc: Prisma.Decimal;
  cessQty: Prisma.Decimal;
}

const HUNDRED = new Prisma.Decimal(100);
const ZERO = new Prisma.Decimal(0);

export function round2(value: Prisma.Decimal): Prisma.Decimal {
  return value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function withTax(wot: Prisma.Decimal, tax: PriceTax): Prisma.Decimal {
  return wot.plus(wot.times(tax.gst.plus(tax.cessPerc)).div(HUNDRED)).plus(tax.cessQty);
}

export function withoutTax(value: Prisma.Decimal, tax: PriceTax): Prisma.Decimal {
  const divisor = new Prisma.Decimal(1).plus(tax.gst.plus(tax.cessPerc).div(HUNDRED));
  return divisor.isZero() ? ZERO : value.minus(tax.cessQty).div(divisor);
}

/** One figure as the import saves it: with tax and without, and whether the twin was worked out. */
export type FigureOutcome =
  | { kind: 'OK'; price: Prisma.Decimal; wot: Prisma.Decimal; twinWorked: boolean }
  | { kind: 'BELOW_CESS'; price: Prisma.Decimal; wot: Prisma.Decimal; cess: Prisma.Decimal };

/**
 * R3-5 (replaces the twin columns of decisions 5 / 8) — a cost or price typed WITH tax or WITHOUT
 * tax, as its switch says ("Prices with tax?", "Cost with tax?"); the other figure (the twin) is
 * worked out at the item's tax and rounded to 2 places, as the card's price grid does. With no tax
 * known (`tax` null) the twin cannot be worked out: it is left 0 and nothing is judged. Review fix 1
 * stays: a w/o tax figure below 0 (a figure with tax below the tax's cess per unit, e.g. 3.00 at
 * "GST 12% + cess Rs 5 a unit" = -1.79) is BELOW_CESS, typed or worked out (chk_ipm_nonnegative).
 */
export function figureOf(value: Prisma.Decimal, typedWithTax: boolean, tax: PriceTax | null): FigureOutcome {
  if (!tax) {
    return typedWithTax
      ? { kind: 'OK', price: value, wot: ZERO, twinWorked: false }
      : { kind: 'OK', price: ZERO, wot: value, twinWorked: false };
  }
  const out = typedWithTax
    ? { price: value, wot: round2(withoutTax(value, tax)) }
    : { price: round2(withTax(value, tax)), wot: value };
  if (out.wot.lessThan(0)) {
    return { kind: 'BELOW_CESS', ...out, cess: tax.cessQty };
  }
  return { kind: 'OK', ...out, twinWorked: true };
}

/**
 * R3-3 (owner, 17-12: "calculate only cost when user enter uom text") — a named unit's blank COST
 * as its share of another unit's typed cost: value × (its base units) ÷ (the other unit's base
 * units), from the typed figure (never from a rounded middle unit), to the paisa. Going down to a
 * smaller unit is a division by the counts between (60.00 ÷ 10 = 6.00), going up a multiplication.
 * `count` is the ratio of the two units (10, 120, 12) for the tip.
 */
export function shareOf(
  value: Prisma.Decimal,
  fromHolds: Prisma.Decimal,
  toHolds: Prisma.Decimal,
): { value: Prisma.Decimal; op: '÷' | '×'; count: Prisma.Decimal } {
  const down = fromHolds.greaterThan(toHolds);
  return {
    value: round2(value.times(toHolds).div(fromHolds)),
    op: down ? '÷' : '×',
    count: down ? fromHolds.div(toHolds) : toHolds.div(fromHolds),
  };
}

/** What the card's checks read of one unit's price line (all with tax). */
export interface PriceLineFigures {
  cost: Prisma.Decimal;
  mrp: Prisma.Decimal;
  min: Prisma.Decimal;
  /** The levels priced: slot → the price with tax (0 = not priced). */
  levels: { slot: string; price: Prisma.Decimal }[];
}

export type BelowCostAction = 'restrict' | 'warning' | 'allow';

/** One finding of the card's price checks; the row check words it. */
export type PriceFinding =
  | { code: 'MIN_ABOVE_MRP'; severity: 'ERROR'; min: Prisma.Decimal; mrp: Prisma.Decimal }
  | { code: 'MRP_BELOW_COST'; severity: 'WARNING'; mrp: Prisma.Decimal; cost: Prisma.Decimal }
  | { code: 'PRICE_ABOVE_MRP'; severity: 'ERROR'; slot: string; value: Prisma.Decimal; mrp: Prisma.Decimal }
  | {
      code: 'PRICE_BELOW_COST';
      severity: 'ERROR' | 'WARNING';
      slot: string;
      value: Prisma.Decimal;
      cost: Prisma.Decimal;
    }
  | { code: 'PRICE_BELOW_MIN'; severity: 'ERROR'; slot: string; value: Prisma.Decimal; min: Prisma.Decimal };

/**
 * Decision 7 — the card's price checks (ItemPriceGridController::validate): Min > MRP Error;
 * MRP < cost Warning; a price > MRP Error (not under inventory.skip_mrp); a price < cost by
 * inventory.below_cost_price (restrict Error, warning Warning, allow nothing); a price < Min Error.
 * A figure of 0 is "not set" and is never judged.
 */
export function priceFindings(
  line: PriceLineFigures,
  rules: { skipMrp: boolean; belowCost: BelowCostAction },
): PriceFinding[] {
  const out: PriceFinding[] = [];
  const { cost, mrp, min } = line;
  if (min.greaterThan(0) && mrp.greaterThan(0) && min.greaterThan(mrp)) {
    out.push({ code: 'MIN_ABOVE_MRP', severity: 'ERROR', min, mrp });
  }
  if (mrp.greaterThan(0) && cost.greaterThan(0) && cost.greaterThan(mrp)) {
    out.push({ code: 'MRP_BELOW_COST', severity: 'WARNING', mrp, cost });
  }
  for (const { slot, price } of line.levels) {
    if (!price.greaterThan(0)) {
      continue;
    }
    if (!rules.skipMrp && mrp.greaterThan(0) && price.greaterThan(mrp)) {
      out.push({ code: 'PRICE_ABOVE_MRP', severity: 'ERROR', slot, value: price, mrp });
    }
    if (rules.belowCost !== 'allow' && cost.greaterThan(0) && price.lessThan(cost)) {
      out.push({
        code: 'PRICE_BELOW_COST',
        severity: rules.belowCost === 'restrict' ? 'ERROR' : 'WARNING',
        slot,
        value: price,
        cost,
      });
    }
    if (min.greaterThan(0) && price.lessThan(min)) {
      out.push({ code: 'PRICE_BELOW_MIN', severity: 'ERROR', slot, value: price, min });
    }
  }
  return out;
}

/** inventory.below_cost_price as the card reads it (blank / unknown = warning). */
export function belowCostActionOf(value: string | null | undefined): BelowCostAction {
  const word = (value ?? '').trim().toLowerCase();
  return word === 'restrict' || word === 'allow' ? word : 'warning';
}

/**
 * The level's markup as the card sends it (ItemPriceGridController::collectJson, markupPerc): % on the
 * cost w/o tax, 3 places (ItemPriceRule::percentOn), and 0 when the level has no figure (no cost, or
 * no price) — never the price save's own fill, which reads -100 for a level left unpriced.
 */
export function markupOf(price: Prisma.Decimal, wot: Prisma.Decimal, costWot: Prisma.Decimal): Prisma.Decimal {
  if (!costWot.greaterThan(0) || price.isZero() || wot.isZero()) {
    return ZERO;
  }
  return wot.minus(costWot).div(costWot).times(HUNDRED).toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
}

/** A money figure as shown: 2 places. */
export function money(value: Prisma.Decimal): string {
  return value.toFixed(2);
}
