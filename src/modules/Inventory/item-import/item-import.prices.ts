import { Prisma } from '@prisma/client';

/**
 * Item Import plan rev 2 decisions 5–8 — the price pairs of the file, worked out as the Item card's
 * price grid does (NexERP item_price_rule.h, ItemPriceRule::withTax / withoutTax), in Decimal:
 *
 *   withTax(wot)  = wot + wot × (GST% + cess%) / 100 + cess per unit
 *   withoutTax(v) = (v − cess per unit) / (1 + (GST% + cess%) / 100)
 *
 * cess% = tax_cess_perc + tax_acess_perc; cess per unit = tax_cess_per_unit + tax_acess_per_unit.
 * A worked-out twin is rounded to 2 places (half up); both cells filled must agree within 0.01.
 */
export interface PriceTax {
  gst: Prisma.Decimal;
  cessPerc: Prisma.Decimal;
  cessQty: Prisma.Decimal;
}

const HUNDRED = new Prisma.Decimal(100);
const PAISA = new Prisma.Decimal('0.01');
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

/** One price pair as the file gave it, and what the import saves. */
export type PairOutcome =
  | { kind: 'BLANK' }
  | { kind: 'OK'; price: Prisma.Decimal; wot: Prisma.Decimal; worked: 'PRICE' | 'WOT' | null }
  | { kind: 'DIFFER'; price: Prisma.Decimal; wot: Prisma.Decimal }
  | { kind: 'BELOW_CESS'; price: Prisma.Decimal; wot: Prisma.Decimal; cess: Prisma.Decimal };

/**
 * A price (with tax) and its "w/o tax" twin: either one fills the other (`worked` says which was
 * worked out); both filled must agree within a paisa either way; neither = BLANK. With no tax
 * known (`tax` null), a lone cell cannot be worked out: the twin is left 0 and nothing is judged.
 * Review fix 1: a w/o tax figure below 0 (a price with tax below the tax's cess per unit, e.g. 3.00
 * at "GST 12% + cess Rs 5 a unit" = -1.79) is BELOW_CESS: the price table refuses a figure below 0
 * (chk_ipm_nonnegative), so the check says so first.
 */
export function pairOf(price: Prisma.Decimal | null, wot: Prisma.Decimal | null, tax: PriceTax | null): PairOutcome {
  if (price === null && wot === null) {
    return { kind: 'BLANK' };
  }
  if (price !== null && wot !== null) {
    if (!tax) {
      return { kind: 'OK', price, wot, worked: null };
    }
    const agrees =
      withTax(wot, tax).minus(price).abs().lessThanOrEqualTo(PAISA) ||
      withoutTax(price, tax).minus(wot).abs().lessThanOrEqualTo(PAISA);
    return agrees ? belowCessOr({ kind: 'OK', price, wot, worked: null }, tax) : { kind: 'DIFFER', price, wot };
  }
  if (price !== null) {
    return belowCessOr({ kind: 'OK', price, wot: tax ? round2(withoutTax(price, tax)) : ZERO, worked: tax ? 'WOT' : null }, tax);
  }
  return belowCessOr({ kind: 'OK', price: tax ? round2(withTax(wot!, tax)) : ZERO, wot: wot!, worked: tax ? 'PRICE' : null }, tax);
}

/** A pair whose w/o tax figure (typed or worked out) is below 0 = BELOW_CESS; any other as it is. */
function belowCessOr(pair: Extract<PairOutcome, { kind: 'OK' }>, tax: PriceTax | null): PairOutcome {
  if (pair.wot.lessThan(0)) {
    return { kind: 'BELOW_CESS', price: pair.price, wot: pair.wot, cess: tax?.cessQty ?? ZERO };
  }
  return pair;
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
