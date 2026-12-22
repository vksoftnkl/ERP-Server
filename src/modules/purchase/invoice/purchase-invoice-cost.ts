import { Prisma } from '@prisma/client';
import { calcPurchase, type CalcIn, type CalcLineIn, type CalcOut } from '../common/purchase-calc';
import { reliableDecimals } from 'src/modules/stocks/selling-price-bulk/purchase-price-step.rules';

/**
 * Purchase Invoice — PI item card prices (Shared/Prathap/purchase/pi-item-card-prices-2026-12-21 plan rev 2 §3.2, §3.4,
 * §5.2, §5.5): the GST Bill tick and the line's Cost incl. Pure; the service feeds it.
 */

const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
const HUNDRED = D(100);

export type SupplierTaxMode = 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED';

/**
 * PIP-G1 / G5 / G6 — the GST Bill tick as it will be saved, and why the screen locks it:
 *  - a COMPOSITION / UNREGISTERED supplier: false whatever was sent (the bill of supply has no GST anyway), locked SUPPLIER;
 *  - a bill made from a sister company's sale: locked SISTER_SALE, and `refuse` when it was sent false (PUR_GST_BILL_LOCKED);
 *  - else what was sent; omitted: the draft's stored tick on an EDIT (review S5 — an older desktop that never sends it keeps
 *    an unticked draft unticked), true on a new bill.
 */
export function gstBillState(
  taxMode: SupplierTaxMode,
  sent: boolean | null | undefined,
  fromSisterSale: boolean,
  stored: boolean | null = null,
): { gstBill: boolean; locked: 'SUPPLIER' | 'SISTER_SALE' | null; refuse: boolean } {
  if (taxMode !== 'REGULAR') {
    return { gstBill: false, locked: 'SUPPLIER', refuse: false };
  }
  if (fromSisterSale) {
    return { gstBill: true, locked: 'SISTER_SALE', refuse: sent === false };
  }
  return { gstBill: (sent ?? stored ?? true) !== false, locked: null, refuse: false };
}

/**
 * PIP-10 — Cost w/o per billed unit = the landed cost a base unit (6 places) × the unit factor, kept to the decimals the per-base
 * figure vouches for (the price step's billCost: 146.666667 × 12 = 1,760.000004 → 1,760.0000), so the line and its price rows
 * show one cost.
 */
export function costWotUnitOf(landedPerBase: Prisma.Decimal, factor: Prisma.Decimal.Value): Prisma.Decimal {
  const f = D(factor);
  return landedPerBase.times(f).toDecimalPlaces(reliableDecimals(f), Prisma.Decimal.ROUND_HALF_UP);
}

/** The pieces a line brings in, in its own unit: received (billed − damaged when not given) + damaged + free — the calc's in-qty. */
export function piecesOf(
  billedQty: Prisma.Decimal.Value,
  receivedQty: Prisma.Decimal.Value | null | undefined,
  damagedQty: Prisma.Decimal.Value | null | undefined,
  freeQty: Prisma.Decimal.Value | null | undefined,
): Prisma.Decimal {
  const billed = D(billedQty), dmg = D(damagedQty);
  const recd = receivedQty === undefined || receivedQty === null ? Prisma.Decimal.max(billed.minus(dmg), 0) : D(receivedQty);
  return recd.plus(dmg).plus(D(freeQty));
}

/**
 * The cess a unit as a piece's Cost incl. carries it. The calc charges it on the BILLED qty only (purchase-calc: cess =
 * taxable × cess % + billed × cess a unit), so it is spread over the pieces like the cost: 10 + 2 free carry the cess of 10
 * over 12 pieces. No pieces: the cess a unit as it is.
 */
export function cessShareOf(
  cessPerUnit: Prisma.Decimal.Value | null | undefined,
  billedQty: Prisma.Decimal.Value,
  pieces: Prisma.Decimal.Value,
): Prisma.Decimal {
  const p = D(pieces);
  return p.greaterThan(0) ? D(cessPerUnit).times(D(billedQty)).dividedBy(p) : D(cessPerUnit);
}

/** Cost incl. unrounded (costInclOf without its 2 places): what ENT-04 solves against. */
export function costInclRaw(
  wotUnit: Prisma.Decimal,
  gstPct: Prisma.Decimal.Value,
  cessPct: Prisma.Decimal.Value,
  cessShare: Prisma.Decimal.Value,
  itcClass: string | null,
): Prisma.Decimal {
  const gst = D(gstPct), cess = D(cessPct), perUnit = D(cessShare);
  if (itcClass === 'INELIGIBLE' || itcClass === 'BLOCKED_17_5' || (gst.isZero() && cess.isZero() && perUnit.isZero())) {
    return wotUnit;
  }
  return wotUnit.times(HUNDRED.plus(gst).plus(cess)).dividedBy(HUNDRED).plus(perUnit);
}

/**
 * PIP-10 / PIP-13 — Cost incl. per billed unit = Cost w/o (landed a base unit × the unit factor: free goods and charges in)
 * × (1 + (GST % + cess %) ÷ 100) + the cess a unit spread over the pieces (cessShareOf), 2 places. Ineligible / blocked ITC
 * (the GST is already in the landed cost) and a line with no tax (a bill without GST, a bill of supply): Cost incl. = Cost w/o.
 */
export function costInclOf(
  wotUnit: Prisma.Decimal,
  gstPct: Prisma.Decimal.Value,
  cessPct: Prisma.Decimal.Value,
  cessShare: Prisma.Decimal.Value,
  itcClass: string | null,
): Prisma.Decimal {
  return costInclRaw(wotUnit, gstPct, cessPct, cessShare, itcClass).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * ENT-04 — the part of a line's Cost incl. that is not its own net value, as last worked: the charges spread on it (and their
 * tax on an ineligible line), less a pending short. `shown` = the last calc's Cost incl. unrounded (costInclRaw of landed
 * value ÷ pieces). 0 when the line brings in nothing.
 */
export function chargeShareOf(args: {
  shown: Prisma.Decimal.Value;
  netGross: Prisma.Decimal.Value;
  gstPct: Prisma.Decimal.Value;
  cessPct: Prisma.Decimal.Value;
  cessPerUnit: Prisma.Decimal.Value;
  billedQty: Prisma.Decimal.Value;
  pieces: Prisma.Decimal.Value;
}): Prisma.Decimal {
  const p = D(args.pieces);
  if (!p.greaterThan(0)) return D(0);
  const own = D(args.netGross).dividedBy(p).times(HUNDRED.plus(D(args.gstPct)).plus(D(args.cessPct))).dividedBy(HUNDRED)
    .plus(cessShareOf(args.cessPerUnit, args.billedQty, p));
  return D(args.shown).minus(own);
}

/**
 * PIP-11 (ENT-04, plan §5.5) — the rate a typed Cost incl. stands for, undoing the calc step by step:
 *  1. the charges' share as last worked (`chargeShare`, chargeShareOf; 0 = none);
 *  2. the tax: − the cess a unit spread over the pieces, ÷ (1 + (GST % + cess %) ÷ 100) → a piece's net value;
 *  3. the free-qty spread: × pieces → the line's net value (netGross);
 *  4. the extra discount, the scheme and the discount as the calc takes them (a % first, else per qty, else the amount);
 *  5. ÷ billed → the rate, 4 places.
 * Null when there is nothing to solve (no billed qty or pieces, a 100 % discount or scheme, no positive rate).
 */
export function rateFromCostIncl(args: {
  costIncl: Prisma.Decimal.Value;
  gstPct: Prisma.Decimal.Value;
  cessPct: Prisma.Decimal.Value;
  cessPerUnit: Prisma.Decimal.Value;
  billedQty: Prisma.Decimal.Value;
  receivedQty: Prisma.Decimal.Value | null | undefined;
  damagedQty: Prisma.Decimal.Value | null | undefined;
  freeQty: Prisma.Decimal.Value | null | undefined;
  discPct: Prisma.Decimal.Value | null | undefined;
  discPerQty: Prisma.Decimal.Value | null | undefined;
  discAmt?: Prisma.Decimal.Value | null;
  schPct: Prisma.Decimal.Value | null | undefined;
  schPerQty: Prisma.Decimal.Value | null | undefined;
  schAmt?: Prisma.Decimal.Value | null;
  extraDiscAmt?: Prisma.Decimal.Value | null;
  chargeShare?: Prisma.Decimal.Value | null;
}): Prisma.Decimal | null {
  const billed = D(args.billedQty);
  const pieces = piecesOf(billed, args.receivedQty, args.damagedQty, args.freeQty);
  if (!billed.greaterThan(0) || !pieces.greaterThan(0)) return null;
  const div = HUNDRED.plus(D(args.gstPct)).plus(D(args.cessPct)).dividedBy(HUNDRED);
  const wot = D(args.costIncl).minus(D(args.chargeShare)).minus(cessShareOf(args.cessPerUnit, billed, pieces)).dividedBy(div);
  const afterSch = wot.times(pieces).plus(D(args.extraDiscAmt));
  let afterDisc: Prisma.Decimal;
  if (!D(args.schPct).isZero()) {
    const s = D(1).minus(D(args.schPct).dividedBy(HUNDRED));
    if (!s.greaterThan(0)) return null;
    afterDisc = afterSch.dividedBy(s);
  } else {
    afterDisc = afterSch.plus(!D(args.schPerQty).isZero() ? billed.times(D(args.schPerQty)) : D(args.schAmt));
  }
  let gross: Prisma.Decimal;
  if (!D(args.discPct).isZero()) {
    const d = D(1).minus(D(args.discPct).dividedBy(HUNDRED));
    if (!d.greaterThan(0)) return null;
    gross = afterDisc.dividedBy(d);
  } else {
    gross = afterDisc.plus(!D(args.discPerQty).isZero() ? billed.times(D(args.discPerQty)) : D(args.discAmt));
  }
  const rate = gross.dividedBy(billed).toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);
  return rate.greaterThan(0) ? rate : null;
}

/** A bill line as ENT-04 reads it (the save body's line): a typed Cost incl. and what the rate passes through. */
export interface TypedCostLine {
  costIncl?: number | null;
  rate: number;
  billedQty: number;
  receivedQty?: number | null;
  damagedQty?: number | null;
  freeQty?: number | null;
  discPct?: number | null;
  discPerQty?: number | null;
  discAmt?: number | null;
  schPct?: number | null;
  schPerQty?: number | null;
  schAmt?: number | null;
  extraDiscAmt?: number | null;
}

/**
 * ENT-04 (PIP-11, plan §5.5) over a whole bill: every line with a typed Cost incl. gets the rate that stands for it
 * (rateFromCostIncl, its `rate` set in place), the charges' share taken as last worked. A share that moves with the rate (a
 * charge spread on value over several lines, a % charge, a pending short) is taken again from each new calc, at most 4
 * passes, until the line shows the typed figure to the paisa. Returns the last calc: its Cost incl. is what shows.
 * `billTaxed` = a regular supplier's GST bill; a line the calc does not tax (bill of supply, RCM class) undoes no tax.
 */
export function solveTypedCostIncl(calcIn: CalcIn, lines: TypedCostLine[], billTaxed: boolean, linesIn: () => CalcLineIn[]): CalcOut {
  let calc = calcPurchase(calcIn);
  const typedAt = lines.map((l, i) => (l.costIncl !== undefined && l.costIncl !== null && l.costIncl > 0 ? i : -1)).filter((i) => i >= 0);
  for (let pass = 0; typedAt.length && pass < 4; pass++) {
    let moved = false;
    for (const i of typedAt) {
      const l = lines[i], o = calc.lines[i], ci = calcIn.lines[i];
      const pieces = piecesOf(l.billedQty, l.receivedQty, l.damagedQty, l.freeQty);
      if (!pieces.greaterThan(0)) continue;
      const taxed = billTaxed && !(o.itcClass === 'COMPOSITION' || o.itcClass === 'UNREGISTERED' || o.itcClass === 'RCM');
      const gstPct = taxed ? o.gstPct : D(0), cessPct = taxed ? D(ci.cessPct) : D(0), cessPerUnit = taxed ? D(ci.cessPerUnit) : D(0);
      const shown = costInclRaw(o.landedValue.dividedBy(pieces), gstPct, cessPct, cessShareOf(cessPerUnit, l.billedQty, pieces), o.itcClass);
      if (pass > 0 && shown.minus(D(l.costIncl)).abs().lessThan('0.005')) continue;
      const rate = rateFromCostIncl({
        costIncl: l.costIncl!, gstPct, cessPct, cessPerUnit,
        billedQty: l.billedQty, receivedQty: l.receivedQty, damagedQty: l.damagedQty, freeQty: l.freeQty,
        discPct: l.discPct, discPerQty: l.discPerQty, discAmt: l.discAmt, schPct: l.schPct, schPerQty: l.schPerQty, schAmt: l.schAmt,
        extraDiscAmt: l.extraDiscAmt,
        chargeShare: chargeShareOf({ shown, netGross: o.netGross, gstPct, cessPct, cessPerUnit, billedQty: l.billedQty, pieces }),
      });
      if (rate !== null && !rate.equals(D(l.rate))) {
        l.rate = Number(rate);
        moved = true;
      }
    }
    if (!moved) break;
    calcIn.lines = linesIn();
    calc = calcPurchase(calcIn);
  }
  return calc;
}
