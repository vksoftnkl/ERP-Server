import { Prisma } from '@prisma/client';
import { MONEY_DP, QTY_DP, RATE_DP, SCV_LEDGER_ROLES } from './stock-conversion.constants';

/**
 * Kit phase 1 B1 — the arithmetic of a Make and a Break (plan §4.3, §11.1, §11.3; decisions 14,
 * 15, 16, 21), with no database, no request and no clock. Every figure is WITHOUT GST (the stock
 * ledger's footing, plan §4.1) and a Prisma.Decimal: quantities 6 dp, rates 6 dp, money 2 dp,
 * rounded half up — the stock ledger's own ROUND(rate × qty, 2).
 *
 * The golden figures of pictures 4 / 5 are pinned in stock-conversion.rules.spec.ts.
 */

export type Dec = Prisma.Decimal;
export const D = (v: Prisma.Decimal.Value | null | undefined): Dec => new Prisma.Decimal(v ?? 0);
export const ZERO = D(0);
const HALF_UP = Prisma.Decimal.ROUND_HALF_UP;
export const money = (v: Dec): Dec => v.toDecimalPlaces(MONEY_DP, HALF_UP);
export const rate6 = (v: Dec): Dec => v.toDecimalPlaces(RATE_DP, HALF_UP);
export const qty6 = (v: Dec): Dec => v.toDecimalPlaces(QTY_DP, HALF_UP);
export const sum = (values: readonly Dec[]): Dec => values.reduce((s, v) => s.plus(v), ZERO);

/**
 * `total` shared by `weights`, each share rounded to `dp`; the share with the LARGEST weight (the
 * first of equals) takes what rounding left, so the shares add up to `total` exactly (decision 14).
 * No weight (all 0) puts everything on the first share.
 *
 * NIT 3 (fix batch 2): no share ever crosses zero (below 0 for a total ≥ 0, above 0 for a negative
 * one). When the rounded shares overshoot the total by more than the largest share holds (0.03 over
 * 2, 1, 1, 1, 1 rounds to five 0.01s), the largest gives up what it has and the rest of the excess
 * is taken from the others, the next largest weight first (the first of equals).
 */
export function spreadByWeights(total: Dec, weights: readonly Dec[], dp: number): Dec[] {
  if (weights.length === 0) {
    return [];
  }
  if (total.isNegative()) {
    return spreadByWeights(total.negated(), weights, dp).map((v) => (v.isZero() ? ZERO : v.negated()));
  }
  const whole = sum(weights);
  if (!whole.greaterThan(0)) {
    return weights.map((_, i) => (i === 0 ? total : ZERO));
  }
  const shares = weights.map((w) => total.times(w).dividedBy(whole).toDecimalPlaces(dp, HALF_UP));
  // the largest weight first (the first of equals), then the next largest …
  const order = weights.map((w, i) => ({ w, i })).sort((a, b) => b.w.comparedTo(a.w) || a.i - b.i).map((x) => x.i);
  const largest = order[0];
  shares[largest] = shares[largest].plus(total.minus(sum(shares)));
  let owed = shares[largest].isNegative() ? shares[largest].negated() : ZERO;
  if (owed.greaterThan(0)) {
    shares[largest] = ZERO;
    for (const i of order.slice(1)) {
      if (!owed.greaterThan(0)) break;
      const take = Prisma.Decimal.min(owed, shares[i]);
      shares[i] = shares[i].minus(take);
      owed = owed.minus(take);
    }
  }
  return shares;
}

/** What the stock ledger writes for a line: ROUND(rate × qty, 2). */
export function ledgerValue(rate: Dec, qty: Dec): Dec {
  return money(rate.times(qty));
}

// ── lots: the pick (decision 15) ───────────────────────────────────────────

/** One holding an input may be taken from, in the item's issue-strategy order. */
export interface PickableLot {
  lotId: string;
  batchNo: string | null;
  expiryDate: string | null;
  available: Dec;
  /** The cost per base unit w/o GST the engine relieves it at (the lot's own, else the average). */
  rateWot: Dec;
}

export interface LotTake {
  lotId: string;
  batchNo: string | null;
  expiryDate: string | null;
  qty: Dec;
  rateWot: Dec;
}

/**
 * The stock engine's pick (pickIssueLots), for one whole input: the lots in order, each up to what
 * it holds, the LAST taking whatever is left (the negative-stock policy decides what that means).
 * No lot at all = no take (the caller refuses or leaves the lot to the engine).
 */
export function pickLots(lots: readonly PickableLot[], need: Dec): LotTake[] {
  const takes: LotTake[] = [];
  let left = need;
  lots.forEach((lot, i) => {
    if (!left.greaterThan(0)) return;
    const last = i === lots.length - 1;
    const take = last ? left : Prisma.Decimal.min(left, lot.available.greaterThan(0) ? lot.available : ZERO);
    if (!take.greaterThan(0)) return;
    takes.push({ lotId: lot.lotId, batchNo: lot.batchNo, expiryDate: lot.expiryDate, qty: take, rateWot: lot.rateWot });
    left = left.minus(take);
  });
  return takes;
}

/**
 * The input's takes handed to its uses in order (OUT line order): each use takes from the first
 * take still holding something. Returns, per use, its splits (one per lot).
 */
export function assignTakes(takes: readonly LotTake[], usedQtys: readonly Dec[]): LotTake[][] {
  const pool = takes.map((t) => ({ ...t }));
  let at = 0;
  return usedQtys.map((need) => {
    const splits: LotTake[] = [];
    let left = need;
    while (left.greaterThan(0) && at < pool.length) {
      const t = pool[at];
      const take = Prisma.Decimal.min(left, t.qty);
      if (take.greaterThan(0)) {
        splits.push({ ...t, qty: take });
        t.qty = t.qty.minus(take);
        left = left.minus(take);
      }
      if (!t.qty.greaterThan(0)) at += 1;
    }
    return splits;
  });
}

/** The earliest expiry among takes (decision 15: the cap), with the take that set it. */
export function expiryCapOf(takes: readonly LotTake[]): LotTake | null {
  let cap: LotTake | null = null;
  for (const t of takes) {
    if (t.expiryDate && (!cap || t.expiryDate < (cap.expiryDate as string))) cap = t;
  }
  return cap;
}

/** `YYYY-MM-DD` + n days (UTC calendar arithmetic: no zone). */
export function addDays(isoDay: string, days: number): string {
  const d = new Date(`${isoDay}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Plan §10.3 item 4: the expiry a made line gets when none is typed = packed on + the item's shelf
 * life, never later than the earliest input lot inside (the cap); no shelf life = the cap. Never
 * EARLIER than packed on (fix batch B1, U1): an expired lot is never picked, so a cap before packed
 * on can only be a backstop case — the packed-on day itself, which ck_svi / ck_slt_expiry_order take.
 */
export function suggestedExpiry(packedOn: string, shelfDays: number | null, cap: string | null): string | null {
  const own = shelfDays && shelfDays > 0 ? addDays(packedOn, shelfDays) : null;
  const day = own && cap ? (own < cap ? own : cap) : (own ?? cap);
  return day !== null && day < packedOn ? packedOn : day;
}

/** U1: a lot that expired BEFORE the entry date (an expiry on the day itself is still good). */
export function expiredOn(expiryDate: string | null | undefined, onDay: string): boolean {
  return !!expiryDate && expiryDate < onDay;
}

// ── a Make (plan §4.3) ─────────────────────────────────────────────────────

/** One use: a made line × one recipe line (the choice used). */
export interface MakeUseIn {
  lineNo: number;
  needed: Dec;
  lossPct: Dec;
}

/** One What-goes-in row with its uses, in OUT line order. */
export interface MakeInputIn {
  inputItemId: string;
  /** Actual used; null = needed + same-material scrap back (P2: zero loss). */
  actual: Dec | null;
  /** Same-material scrap back (counts as recovered in the loss, Q14 / Q16). */
  sameScrap: Dec;
  uses: MakeUseIn[];
}

/** The loss check of one input row (plan §4.3 steps 2–3, Q1 b). */
export interface LossCheck {
  needed: Dec;
  actual: Dec;
  lossQty: Dec;
  /** loss ÷ needed × 100, 2 dp. */
  lossPct: Dec;
  allowedQty: Dec;
  /** allowed ÷ needed × 100, 2 dp (the uses' own % weighted by needed). */
  allowedPct: Dec;
  /** actual < needed + same-material scrap (SCV_ACTUAL_BELOW_NEEDED). */
  belowNeeded: boolean;
  above: boolean;
  /** loss − allowed when above, else 0. Written off only when posted anyway. */
  excessQty: Dec;
}

/** P2 (fix batch 11-30): a blank Actual used = needed + the same-material scrap back, i.e. no loss. */
export function defaultActual(input: Pick<MakeInputIn, 'sameScrap' | 'uses'>): Dec {
  return sum(input.uses.map((u) => u.needed)).plus(input.sameScrap);
}

export function lossCheck(input: MakeInputIn): LossCheck {
  const needed = sum(input.uses.map((u) => u.needed));
  const actual = input.actual ?? defaultActual(input);
  const raw = actual.minus(needed).minus(input.sameScrap);
  const belowNeeded = raw.lessThan(0);
  const lossQty = belowNeeded ? ZERO : qty6(raw);
  const allowedQty = qty6(sum(input.uses.map((u) => u.needed.times(u.lossPct).dividedBy(100))));
  const pct = (q: Dec) => (needed.greaterThan(0) ? q.times(100).dividedBy(needed).toDecimalPlaces(2, HALF_UP) : ZERO);
  const above = lossQty.greaterThan(allowedQty);
  return {
    needed,
    actual,
    lossQty,
    lossPct: pct(lossQty),
    allowedQty,
    allowedPct: pct(allowedQty),
    belowNeeded,
    above,
    excessQty: above ? lossQty.minus(allowedQty) : ZERO,
  };
}

/** Each use's share of the actual used (6 dp, the largest needed takes the remainder). */
export function usedQtys(input: MakeInputIn): Dec[] {
  const needed = input.uses.map((u) => u.needed);
  return spreadByWeights(input.actual ?? defaultActual(input), needed, QTY_DP);
}

export interface InputCostIn {
  /** Actual used (base units). */
  actual: Dec;
  /** Σ the REPACK_OUT ledger values of its uses (sml_cost_value_wot). */
  outValue: Dec;
  /** Loss above allowed, written off (0 unless posted anyway). */
  writtenOffQty: Dec;
  /** Σ the scrap lines naming this input (qty × rate). */
  scrapValue: Dec;
  /** The uses' needed qty, in OUT line order. */
  usesNeeded: Dec[];
}

export interface InputCost {
  writtenOffValue: Dec;
  scrapValue: Dec;
  intoItems: Dec;
  /** Per use: what it puts into its made line, its share of the scrap and of the write-off. */
  useValues: Dec[];
  useScrap: Dec[];
  useWrittenOff: Dec[];
  /** intoItems ÷ needed, 6 dp ("Per kg made"). */
  perUnitMade: Dec;
  /** outValue ÷ actual, 6 dp. */
  costRate: Dec;
}

/** Plan §4.3 steps 3–5: written off, scrap off, into the items, spread by needed. */
export function inputCost(c: InputCostIn): InputCost {
  const writtenOffValue =
    c.writtenOffQty.greaterThan(0) && c.actual.greaterThan(0)
      ? money(c.writtenOffQty.times(c.outValue).dividedBy(c.actual))
      : ZERO;
  const intoItems = c.outValue.minus(writtenOffValue).minus(c.scrapValue);
  const needed = sum(c.usesNeeded);
  return {
    writtenOffValue,
    scrapValue: c.scrapValue,
    intoItems,
    useValues: spreadByWeights(intoItems, c.usesNeeded, MONEY_DP),
    useScrap: spreadByWeights(c.scrapValue, c.usesNeeded, MONEY_DP),
    useWrittenOff: spreadByWeights(writtenOffValue, c.usesNeeded, MONEY_DP),
    perUnitMade: needed.greaterThan(0) ? rate6(intoItems.dividedBy(needed)) : ZERO,
    costRate: c.actual.greaterThan(0) ? rate6(c.outValue.dividedBy(c.actual)) : ZERO,
  };
}

export interface MadeLineValue {
  /** Σ its uses' value. */
  fromInputs: Dec;
  /** What packing put in: packing rate × qty, plus the paise the 6 dp rate could not carry. */
  packingValue: Dec;
  /** The line's value = what its REPACK_IN ledger row will hold. */
  value: Dec;
  costRate: Dec;
}

/**
 * Plan §4.3 step 6: a made line's value = Σ its uses' value + packing rate × qty; cost rate =
 * value ÷ qty (6 dp). The ledger writes ROUND(rate × qty, 2): where that differs from the value by
 * a paisa (a qty past 10,000), the packing takes the difference, so Σ IN − Σ OUT is still the
 * packing less the write-off, exactly (the post asserts it against the ledger).
 */
export function madeLineValue(fromInputs: Dec, packingRate: Dec, qty: Dec): MadeLineValue {
  const packing = money(packingRate.times(qty));
  const wanted = fromInputs.plus(packing);
  const costRate = qty.greaterThan(0) ? rate6(wanted.dividedBy(qty)) : ZERO;
  const value = ledgerValue(costRate, qty);
  return { fromInputs, packingValue: value.minus(fromInputs), value, costRate };
}

/** N4 — empty bags: floor(actual used ÷ the input's Big unit factor); no Big unit = none. */
export function emptyBags(actual: Dec, bigFactor: Dec | null): number {
  if (!bigFactor || !bigFactor.greaterThan(1)) return 0;
  return actual.dividedBy(bigFactor).floor().toNumber();
}

/**
 * The most of one made line its inputs allow, the other lines' needs held (no loss, as the card's
 * Can make). Per use: floor((have − what the other uses of that input need) ÷ qty per 1); the
 * least over the line's uses, never below 0.
 */
export function canMake(
  line: { uses: Array<{ inputItemId: string; per1: Dec; needed: Dec }> },
  haveOf: (inputItemId: string) => Dec,
  totalNeedOf: (inputItemId: string) => Dec,
): Dec {
  let best: Dec | null = null;
  for (const u of line.uses) {
    if (!u.per1.greaterThan(0)) continue;
    const room = haveOf(u.inputItemId).minus(totalNeedOf(u.inputItemId).minus(u.needed));
    const n = room.lessThan(0) ? ZERO : room.dividedBy(u.per1).floor();
    best = best === null || n.lessThan(best) ? n : best;
  }
  return best ?? ZERO;
}

// ── a Break (plan §11.3) ───────────────────────────────────────────────────

/** One lot a source use took, in its OUT split order, with the rate it went in at. */
export interface SourceTake {
  lotId: string;
  qty: Dec;
  rateWot: Dec;
}

/**
 * Plan §11.3 item 2: the default back of one source use for `broken` of `made` = qty per 1 ×
 * broken, into the lots its OUT rows took, the LAST lot taken first, each up to what that lot gave.
 */
export function defaultBack(per1: Dec, broken: Dec, takes: readonly SourceTake[]): Array<SourceTake> {
  let left = qty6(per1.times(broken));
  const out: SourceTake[] = [];
  for (let i = takes.length - 1; i >= 0 && left.greaterThan(0); i -= 1) {
    const t = takes[i];
    const q = i === 0 ? left : Prisma.Decimal.min(left, t.qty);
    if (q.greaterThan(0)) out.push({ lotId: t.lotId, qty: q, rateWot: t.rateWot });
    left = left.minus(q);
  }
  return out;
}

export interface BackRowIn {
  back: Dec;
  rateWot: Dec;
}

export interface BreakWork {
  /** Per back row: its rate and value after any scaling. */
  rows: Array<{ rateWot: Dec; value: Dec }>;
  backValue: Dec;
  writtenOff: Dec;
  /** true when the back values were scaled down to the value broken (the remark says so). */
  scaled: boolean;
}

/**
 * Plan §11.3 item 4: written off = OUT value − back − scrap, never below 0. When the back would be
 * worth more than what was broken (less scrap), the back rates are scaled down (6 dp, down) so it
 * is not, and the largest row gives up any paise rounding left.
 */
export function breakWork(outValue: Dec, scrapValue: Dec, rows: readonly BackRowIn[]): BreakWork {
  let work = rows.map((r) => ({ rateWot: r.rateWot, value: ledgerValue(r.rateWot, r.back) }));
  let backValue = sum(work.map((w) => w.value));
  const room = Prisma.Decimal.max(outValue.minus(scrapValue), ZERO);
  let scaled = false;
  if (backValue.greaterThan(room) && backValue.greaterThan(0)) {
    scaled = true;
    const factor = room.dividedBy(backValue);
    work = rows.map((r) => {
      const rate = r.rateWot.times(factor).toDecimalPlaces(RATE_DP, Prisma.Decimal.ROUND_DOWN);
      return { rateWot: rate, value: ledgerValue(rate, r.back) };
    });
    backValue = sum(work.map((w) => w.value));
    for (let guard = 0; guard < 5 && backValue.greaterThan(room); guard += 1) {
      let k = 0;
      work.forEach((w, i) => {
        if (w.value.greaterThan(work[k].value)) k = i;
      });
      const r = rows[k];
      if (!r.back.greaterThan(0)) break;
      const target = work[k].value.minus(backValue.minus(room));
      const rate = Prisma.Decimal.max(target, ZERO).dividedBy(r.back).toDecimalPlaces(RATE_DP, Prisma.Decimal.ROUND_DOWN);
      work[k] = { rateWot: rate, value: ledgerValue(rate, r.back) };
      backValue = sum(work.map((w) => w.value));
    }
  }
  return { rows: work, backValue, writtenOff: Prisma.Decimal.max(outValue.minus(backValue).minus(scrapValue), ZERO), scaled };
}

// ── the accounts voucher (N1 / N2) ─────────────────────────────────────────

export interface ScvLeg {
  role: string;
  drCr: 'DR' | 'CR';
  amount: Dec;
}

/**
 * One SCV voucher, legs netted per ledger: DR INVENTORY / CR PACKING_CHARGES = the packing put
 * into stock; DR PACKING_LOSS / CR INVENTORY = what was written off. INVENTORY carries the net.
 *
 * Built from SIGNED amounts (fix batch S2): each ledger's debit is + its figure (INVENTORY packing −
 * written off, PACKING_CHARGES − packing, PACKING_LOSS + written off), a positive one a DR leg, a
 * negative one a CR leg of its absolute value, so the legs always balance. A packing of −0.01 (the
 * 6 dp cost rate rounding a large qty down a paisa, madeLineValue) is DR PACKING_CHARGES / CR
 * INVENTORY 0.01, never a one-legged voucher. DR legs first, then CR, each in role order.
 */
export function conversionLegs(packing: Dec, writtenOff: Dec): ScvLeg[] {
  const signed: Array<[string, Dec]> = [
    [SCV_LEDGER_ROLES.INVENTORY, packing.minus(writtenOff)],
    [SCV_LEDGER_ROLES.PACKING_LOSS, writtenOff],
    [SCV_LEDGER_ROLES.PACKING_CHARGES, packing.negated()],
  ];
  const dr = signed.filter(([, v]) => v.greaterThan(0)).map(([role, v]): ScvLeg => ({ role, drCr: 'DR', amount: v }));
  const cr = signed.filter(([, v]) => v.lessThan(0)).map(([role, v]): ScvLeg => ({ role, drCr: 'CR', amount: v.negated() }));
  return [...dr, ...cr];
}

/** The accounting year a `YYYY-MM-DD` date falls in ('2026-2027' runs 1 April 2026 – 31 March 2027). */
export function dateInAccYear(isoDay: string, accYear: string): boolean {
  const m = /^(\d{4})-(\d{4})$/.exec(accYear.trim());
  if (!m) return false;
  return isoDay >= `${m[1]}-04-01` && isoDay <= `${m[2]}-03-31`;
}

/** Text without trailing zeros, for words ("52.4", "0.52"). */
export function qtyText(v: Dec): string {
  return v.toDecimalPlaces(3, HALF_UP).toFixed();
}
