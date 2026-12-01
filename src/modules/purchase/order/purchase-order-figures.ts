import { Prisma } from '@prisma/client';
import { calcPurchase, type CalcLineIn, type CalcOut } from '../common/purchase-calc';

/**
 * The PO's figures from ONE calcPurchase run over its lines AND its charges (user 2026-11-02: the PO applies its
 * charges "full, like Sale Entry"). Everything ordered is taken as received (received = ordered, free = free, nothing
 * damaged or short), so the landed figures are those of the whole order.
 *
 * Per line (money 2 places, landed costs 6 places like the calc's own landedCostWot and the poi_rate column):
 *   taxable        = net gross + before-tax on-bill charge shares       (the GST base — sec 15(2)(c))
 *   tax            = GST + cess on that taxable
 *   total          = taxable + tax                                       (poi_total_amt)
 *   amount         = taxable + tax + after-tax on-bill charge shares     (Sale Entry's line Total)
 *   landedValue    = taxable − before-tax non-landing shares + after-tax landing shares + off-bill shares
 *   landedCost     = landedValue ÷ (qty + free), per the line's OWN unit (the unit its Rate is in), without GST
 *   landedCostIncl = (landedValue + tax) ÷ (qty + free), same unit, with the line's GST
 *
 * Totals (nothing counted twice):
 *   net (= orderedValue, po_net_amt)  = Σ line total = taxable + tax       (holds the before-tax charges and their GST)
 *   chargesTotal                      = Σ every charge's signed amount     (ADD − DEDUCT, on- and off-bill, as keyed)
 *   chargesEstimate (po_charges_amt)  = chargesTotal − Σ before-tax shares on the lines + chargeTax
 *                                     = after-tax on-bill + their own GST + off-bill (+ a before-tax charge no line could take)
 *   poTotal                           = net + chargesEstimate
 *
 * Approval is NOT on these: it stays on the goods alone (poGoodsValue).
 */
const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
const ZERO = D(0);
const r6 = (v: Prisma.Decimal) => v.toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);

export interface PoLineFigures {
  key: string;
  gross: Prisma.Decimal; discAmt: Prisma.Decimal; netGross: Prisma.Decimal;
  chrgBeforeTax: Prisma.Decimal; chrgAfterTax: Prisma.Decimal; offbillShare: Prisma.Decimal;
  taxable: Prisma.Decimal; gstPct: Prisma.Decimal; tax: Prisma.Decimal; total: Prisma.Decimal; amount: Prisma.Decimal;
  landedValue: Prisma.Decimal; landedCost: Prisma.Decimal; landedCostIncl: Prisma.Decimal;
}
export interface PoTotals {
  gross: Prisma.Decimal; netGross: Prisma.Decimal; chrgBeforeTax: Prisma.Decimal; taxable: Prisma.Decimal; tax: Prisma.Decimal; net: Prisma.Decimal;
  /** The lines' GST split (C21 / C23): cgst + sgst + igst + cess = tax. A charge's own GST is chargeTax, not in here. */
  cgst: Prisma.Decimal; sgst: Prisma.Decimal; igst: Prisma.Decimal; cess: Prisma.Decimal;
  chrgAfterTax: Prisma.Decimal; chargeTax: Prisma.Decimal; offbill: Prisma.Decimal; chargesTotal: Prisma.Decimal; chargesEstimate: Prisma.Decimal;
  amount: Prisma.Decimal; landedValue: Prisma.Decimal; poTotal: Prisma.Decimal;
}

/** The supplier's GST footing on a PO: what calcPurchase's `supplierTaxMode` takes. */
export type PoTaxMode = 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED';

/**
 * B17 (PO rework, user 2026-11-28): a PO from a composition or unregistered supplier carries no GST (reverse charge, if
 * any, is settled on the purchase bill). Read from `suppliers.sup_gst_type` exactly as the Purchase Entry reads it
 * (purchase-invoice.service prepare()): COMP… → COMPOSITION, UNREG… → UNREGISTERED, anything else (SEZ, OVERSEAS,
 * blank) → REGULAR.
 */
export function poSupplierTaxMode(gstType: string | null | undefined): PoTaxMode {
  const gt = (gstType ?? 'REGULAR').toUpperCase();
  return gt.startsWith('COMP') ? 'COMPOSITION' : gt.startsWith('UNREG') ? 'UNREGISTERED' : 'REGULAR';
}

/**
 * The GOODS value of PO lines — the same calc with NO charge: net gross + its GST. The approval basis only (user
 * 2026-10-29: the charges estimate never counts towards approval), never a figure that is shown as the PO's or stored.
 * `taxMode` (B17): a composition / unregistered supplier's goods carry no GST, so the basis has none either.
 */
export function poGoodsValue(lines: CalcLineIn[], interState: boolean, taxMode: PoTaxMode | null = null) {
  const g = calcPurchase({ interState, supplierTaxMode: taxMode, roundOffStep: 0, lines });
  return { taxable: g.taxable, cgst: g.cgst, sgst: g.sgst, igst: g.igst, cess: g.cess, value: g.taxable.plus(g.cgst).plus(g.sgst).plus(g.igst).plus(g.cess) };
}

/**
 * /get totals (C21 / C23): the GST split of the PO as SAVED, summed from its lines (poi_cgst_amt …), 2 places. A PO
 * saved before B17 keeps the GST it was saved with (Q15: no rewrite) — this reads what is stored, nothing recalculated.
 */
export function poSavedTaxSplit(lines: { poiCgstAmt?: unknown; poiSgstAmt?: unknown; poiIgstAmt?: unknown; poiCessAmt?: unknown }[]) {
  const sum = (f: (l: (typeof lines)[number]) => unknown) => lines.reduce((a, l) => a.plus(D(f(l) as Prisma.Decimal.Value | null)), ZERO);
  return {
    cgst: sum((l) => l.poiCgstAmt).toFixed(2), sgst: sum((l) => l.poiSgstAmt).toFixed(2),
    igst: sum((l) => l.poiIgstAmt).toFixed(2), cess: sum((l) => l.poiCessAmt).toFixed(2),
  };
}

/**
 * B18 (PO rework): the Rate a charge row keeps. A typed Amount (sent, not 0 — the amount calcPurchase lets win) with no
 * Rate is stored with rate 0, so /get answers rate "0" and the screen shows the Rate blank instead of guessing "typed"
 * by comparing; a Rate that is sent is kept as sent; neither = the master's default rate (as before).
 */
export function poChargeRate(keyed: { rate?: number | null; amount?: number | null }, masterDefault: Prisma.Decimal.Value | null | undefined) {
  if (keyed.rate !== null && keyed.rate !== undefined) return D(keyed.rate);
  const typedAmount = keyed.amount !== null && keyed.amount !== undefined && !D(keyed.amount).isZero();
  return typedAmount ? ZERO : D(masterDefault ?? 0);
}

/** `lines[i]` is the keyed line calc.lines[i] came from (its qty and free qty, in the line's own unit). */
export function poFigures(calc: CalcOut, lines: { qty: Prisma.Decimal.Value; freeQty?: Prisma.Decimal.Value | null }[]): { lines: PoLineFigures[]; totals: PoTotals } {
  const out: PoLineFigures[] = calc.lines.map((o, i) => {
    const tax = o.cgst.plus(o.sgst).plus(o.igst).plus(o.cess);
    const inQty = D(lines[i]?.qty).plus(D(lines[i]?.freeQty));
    return {
      key: o.key, gross: o.gross, discAmt: o.discAmt, netGross: o.netGross,
      chrgBeforeTax: o.chrgBeforeTax, chrgAfterTax: o.chrgAfterTax, offbillShare: o.offbillShare,
      taxable: o.taxable, gstPct: o.gstPct, tax, total: o.total, amount: o.total.plus(o.chrgAfterTax),
      landedValue: o.landedValue,
      landedCost: inQty.isZero() ? ZERO : r6(o.landedValue.dividedBy(inQty)),
      landedCostIncl: inQty.isZero() ? ZERO : r6(o.landedValue.plus(tax).dividedBy(inQty)),
    };
  });
  const sum = (f: (l: PoLineFigures) => Prisma.Decimal) => out.reduce((a, l) => a.plus(f(l)), ZERO);
  const taxable = sum((l) => l.taxable), tax = sum((l) => l.tax), net = taxable.plus(tax);
  const chrgBeforeTax = sum((l) => l.chrgBeforeTax);
  const chargesTotal = calc.charges.reduce((a, c) => a.plus(c.amount), ZERO);
  const chargesEstimate = chargesTotal.minus(chrgBeforeTax).plus(calc.chargeTax);
  return {
    lines: out,
    totals: {
      gross: calc.gross, netGross: sum((l) => l.netGross), chrgBeforeTax, taxable, tax, net,
      cgst: calc.cgst, sgst: calc.sgst, igst: calc.igst, cess: calc.cess,
      chrgAfterTax: sum((l) => l.chrgAfterTax), chargeTax: calc.chargeTax, offbill: calc.offbillCharges, chargesTotal, chargesEstimate,
      amount: sum((l) => l.amount), landedValue: sum((l) => l.landedValue), poTotal: net.plus(chargesEstimate),
    },
  };
}
