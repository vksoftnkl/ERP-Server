import { Prisma } from '@prisma/client';
import { cardPriceFor, cardTypeOf, dp6, withoutTax, withTax, type TaxIn } from './purchase-price-step.rules';

/**
 * Purchase Invoice — the item card's prices on the line (plan pi-item-card-prices 2026-12-21 rev 2, §3.1, §4.1, §5.2,
 * decision 13). The PURE half: the stored shape of `pur_invoice_item.pii_price_rows`, its checks, and the card's cost
 * move on one row (ItemPriceRule::onCostMove, as pi_item_card_prices_rule.py ports it: `Row.cost_move`). Decimal end to
 * end; the JSON keeps numbers (6 decimals for cost / wot, the price as the card holds it).
 */

type Dec = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value): Dec => new Prisma.Decimal(v);
const HALF_UP = Prisma.Decimal.ROUND_HALF_UP;

/** The card's Profit Type list (ItemPriceRule::profitTypes). */
export const PRICE_ROW_PROFIT_TYPES: readonly string[] = ['By %', 'By Rs', 'By User'];
/** The card's R.Off list (ItemPriceRule::roundOffSteps) and 0 (a stored row with no rounding). */
export const PRICE_ROW_ROUND_OFFS: readonly string[] = ['0', '0.01', '0.05', '0.1', '0.5', '1', '5'];

/** One level of a price row (plan §4.1). `kept` — the card's kept figure (% on By % / By User, ₹ on By Rs). */
export interface PriceRowLevel {
  level: number;
  price: number;
  wot: number | null;
  /** What the card saves in ipm_price_x_markup_perc: the typed % (By % / By User, typed), else what the price earns. */
  markupPerc: number | null;
  kept: number | null;
  typed: boolean;
}

/** One price row the bill line holds: the bought unit's (BOUGHT) or a unit that follows it (CHAIN). */
export interface PriceRow {
  kind: 'BOUGHT' | 'CHAIN';
  uomId: string;
  unitName: string | null;
  /** CHAIN: "÷ 12" / "× 24" (the words of the strip); BOUGHT: null. */
  ratio: string | null;
  /** The item_price_master row it prices (null = no line yet). Set by the server at save. */
  ipmId: string | null;
  target: 'OWN' | 'ALL' | 'NONE' | null;
  profitType: string;
  roundOff: number;
  costWot: number;
  cost: number;
  edited: boolean;
  levels: PriceRowLevel[];
  maxPrice: number | null;
  minPrice: number | null;
}

/** pii_price_rows as rows (anything that is not an array of objects is none). */
export function priceRowsOf(value: unknown): PriceRow[] | null {
  if (!Array.isArray(value) || !value.length) {
    return null;
  }
  const rows = value.filter((r): r is PriceRow => !!r && typeof r === 'object' && typeof (r as PriceRow).uomId === 'string');
  return rows.length ? rows : null;
}

/** The Profit Type is one of the card's. */
export function knownProfitType(value: string | null | undefined): boolean {
  return PRICE_ROW_PROFIT_TYPES.includes((value ?? '').trim());
}

/** The R.Off is 0 or one of the card's steps (0.01, 0.05, 0.10, 0.50, 1.00, 5.00). */
export function knownRoundOff(value: number | null | undefined): boolean {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return false;
  }
  const v = D(value);
  return PRICE_ROW_ROUND_OFFS.some((step) => D(step).equals(v));
}

const n6 = (v: Dec) => Number(dp6(v).toFixed(6));
const n3 = (v: Dec) => Number(v.toDecimalPlaces(3, HALF_UP).toFixed(3));

/** The card's "% on cost w/o tax" of a price w/o tax (ItemPriceRule::percentOn). Null with no cost. */
function percentOn(wot: Dec, costWot: Dec): Dec | null {
  return costWot.greaterThan(0) ? wot.minus(costWot).dividedBy(costWot).times(100) : null;
}

/**
 * Decision 13 — the card's cost move on ONE row, as the screen runs it when the line's cost moves
 * (pi_item_card_prices_rule.py `Row.cost_move`; ItemPriceRule::onCostMove):
 *   - the row takes Cost Wot = `costWot`, Cost = withTax(Cost Wot) by the item's sales tax as the card has it (GST % +
 *     cess %, + cess a unit; CardTax), 6 places;
 *   - each ACTIVE level re-prices from its kept figure by the row's Rule (By % keeps the %, By Rs the ₹ on the cost
 *     with tax), rounded to the row's R.Off — except By User, a price of 0, no kept figure (the profit is worked out,
 *     the price stays), a level a stock bucket locks, or no cost;
 *   - every level's Wot is its price w/o tax again, and its markupPerc what the card saves (a typed % as typed, else
 *     what the price earns, 3 places);
 *   - the kept figure, as ItemPriceGridController::applyCostMove leaves it: an ACTIVE level whose price STAYS (By User,
 *     a price of 0, a locked level) keeps its kept figure but no longer as typed (the typed figure no longer describes
 *     the price); a re-priced level keeps its kept figure and its typed flag (it was re-priced from it). Then a first
 *     cost (no kept figure), or no cost, keeps what the price earns NOW (keepShownFigure: By Rs price − cost, else the
 *     % on the cost w/o tax; none without a cost, a price or a wot), never typed.
 */
export function reworkPriceRow(
  row: PriceRow,
  move: { cost: Dec; costWot: Dec; tax: TaxIn; activeLevels: readonly number[]; lockedLevel: number | null },
): PriceRow {
  const type = cardTypeOf(row.profitType);
  const costWot = dp6(move.costWot);
  const cost = dp6(move.cost);
  const step = D(row.roundOff ?? 0);
  const levels = row.levels.map((level) => {
    let price = D(level.price ?? 0);
    let kept = level.kept === null || level.kept === undefined || !Number.isFinite(level.kept) ? null : D(level.kept);
    let typed = level.typed === true && kept !== null;
    const active = move.activeLevels.includes(level.level);
    const moves =
      active &&
      type !== 'BY_USER' &&
      !price.isZero() &&
      kept !== null &&
      costWot.greaterThan(0) &&
      level.level !== move.lockedLevel;
    if (moves) {
      price = dp6(cardPriceFor(type, cost, costWot, kept as Dec, step, move.tax));
    } else if (active && typed) {
      typed = false;
    }
    const wot = price.isZero() ? D(0) : dp6(withoutTax(price, move.tax));
    const earns = percentOn(wot, costWot);
    let keptOut = kept === null ? null : (level.kept as number);
    if (!costWot.greaterThan(0) || kept === null) {
      // keepShownFigure — the card's figure the price earns now (ItemPriceRule::hasFigure / cardFigure).
      kept = costWot.greaterThan(0) && !price.isZero() && !wot.isZero() ? (type === 'BY_RUPEES' ? price.minus(cost) : earns) : null;
      keptOut = kept === null ? null : n6(kept);
      typed = false;
    }
    const markup = type !== 'BY_RUPEES' && typed && kept !== null ? kept : earns;
    return {
      ...level,
      price: n6(price),
      wot: n6(wot),
      markupPerc: markup === null || price.isZero() ? null : n3(markup),
      kept: keptOut,
      typed,
    };
  });
  return { ...row, cost: n6(cost), costWot: n6(costWot), levels };
}

/** A row's cost pair as the card has it: Cost = withTax(Cost Wot) by the item's sales tax (GST % + cess %, + cess a unit), 6 places. */
export function rowCostPair(costWot: Dec, tax: TaxIn): { cost: Dec; costWot: Dec } {
  return { cost: dp6(withTax(dp6(costWot), tax)), costWot: dp6(costWot) };
}

/** The row's cost w/o tax is the server's, to 6 places (decision 13: kept as sent). */
export function sameRowCost(row: Pick<PriceRow, 'costWot'>, costWot: Dec): boolean {
  return Number.isFinite(row.costWot) && dp6(D(row.costWot)).equals(dp6(costWot));
}
