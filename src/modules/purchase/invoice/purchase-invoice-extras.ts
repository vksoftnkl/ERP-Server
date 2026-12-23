import { Prisma } from '@prisma/client';
import { PUR } from '../common/purchase.errors';
import type { PurIssue } from './purchase-invoice-checks';

/**
 * Purchase Entry batch B (22-12-2026; plan-purchase-entry-batch-b.md): the bill's approximate profit (B8), the cess a line
 * was worked on (B6), what its GRN / PO line had when it was brought in (B10), who received the goods (B12) and the bill of
 * 0.00 (B13). Pure apart from `receivedByIssue`; the service feeds them.
 */

const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
const ZERO = D(0);
const r2 = (v: Prisma.Decimal) => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/** The audit screen / table a bill's revisions are kept under (audit-screen-menus: View on menu 24). */
export const PI_AUDIT = { screenName: 'purchase invoice', tableName: 'pur_invoice' } as const;

/** The Sell cells are on the screen only when Post writes prices ("After a purchase"); under Cost only / Do nothing they are not. */
export function sellCellsShown(priceUpdate: string | null | undefined): boolean {
  return priceUpdate === 'UPDATE_PRICES' || priceUpdate === 'OPEN_CHANGE_SELLING';
}

export interface ApproxProfit { saleValue: string; cost: string; amount: string; pct: string | null; linesWithoutSellA: number }

/**
 * B8, as 3.0's calcTotal. Sale value = Σ (billed + free) × Sell A of the line's unit (with GST); a short piece counts as
 * billed. Cost = net payable (TCS in it) + our own off-bill charges. pct = amount ÷ cost × 100, null when the cost is 0.
 * Owner 23-12: a line with no Sell A (or 0) is left out, its cost too, and counted in linesWithoutSellA. The cost of the lines
 * that are in = the bill's cost × their share of the line totals (`total`), so charges, TCS and rounding go with the lines by value.
 */
export function approxProfit(
  lines: ReadonlyArray<{ billed: Prisma.Decimal.Value; free: Prisma.Decimal.Value | null | undefined; sellA: Prisma.Decimal.Value | null | undefined; total: Prisma.Decimal.Value | null | undefined }>,
  netPayable: Prisma.Decimal.Value,
  offbill: Prisma.Decimal.Value | null | undefined,
): ApproxProfit {
  let sale = ZERO, without = 0, all = ZERO, counted = ZERO;
  for (const l of lines) {
    const a = D(l.sellA);
    all = all.plus(D(l.total));
    if (!a.greaterThan(0)) { without++; continue; }
    counted = counted.plus(D(l.total));
    sale = sale.plus(D(l.billed).plus(D(l.free)).times(a));
  }
  const billCost = D(netPayable).plus(D(offbill));
  const share = without === lines.length ? ZERO : without === 0 || all.isZero() ? new Prisma.Decimal(1) : counted.dividedBy(all);
  const saleValue = r2(sale), cost = r2(billCost.times(share));
  const amount = saleValue.minus(cost);
  return {
    saleValue: saleValue.toFixed(2), cost: cost.toFixed(2), amount: amount.toFixed(2),
    pct: cost.isZero() ? null : r2(amount.dividedBy(cost).times(100)).toFixed(2), linesWithoutSellA: without,
  };
}

/** B13 — a bill whose net payable and own charges come to 0.00 has nothing to post (it reached the voucher with no legs: 500). */
export function billNoValueIssue(netPayable: Prisma.Decimal.Value, offbill: Prisma.Decimal.Value | null | undefined): PurIssue | null {
  if (!r2(D(netPayable)).isZero() || !r2(D(offbill)).isZero()) return null;
  return { code: PUR.BILL_NO_VALUE, level: 'REFUSE', lineNo: null, field: 'lines', needsRight: null,
    message: 'This bill comes to 0.00, so there is nothing to post. Enter a rate, or put the free goods on the bill they came with.' };
}

/** B10 — the PO line's paid qty still due and its rate, in the bill line's unit. */
export function poSourceOf(
  po: { poi_qty: Prisma.Decimal; poi_short_closed_qty: Prisma.Decimal; poi_to_base_factor: Prisma.Decimal; poi_rate: Prisma.Decimal; used_base: Prisma.Decimal },
  factor: Prisma.Decimal.Value,
): { qty: Prisma.Decimal; rate: Prisma.Decimal } {
  const f = D(factor).isZero() ? D(1) : D(factor), pf = D(po.poi_to_base_factor).isZero() ? D(1) : D(po.poi_to_base_factor);
  const base = Prisma.Decimal.max(D(po.poi_qty).minus(D(po.poi_short_closed_qty)).times(pf).minus(D(po.used_base)), ZERO);
  return { qty: base.dividedBy(f).toDecimalPlaces(6), rate: D(po.poi_rate).dividedBy(pf).times(f).toDecimalPlaces(6) };
}

/** B12 — Received by is an employee (public.employee_master, not deleted); null / not sent = fine, and so is the one the bill already names (`storedId`), deleted since or not. */
export async function receivedByIssue(db: Pick<Prisma.TransactionClient, '$queryRaw'>, employeeId: string | null | undefined, storedId?: string | null): Promise<PurIssue | null> {
  if (!employeeId || employeeId === storedId) return null;
  const [e] = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM public.employee_master WHERE emp_id = ${employeeId}::uuid AND NOT emp_is_deleted`;
  if (Number(e?.n)) return null;
  return { code: PUR.RECEIVED_BY_NOT_FOUND, level: 'REFUSE', lineNo: null, field: 'header.receivedById', needsRight: null,
    message: 'That person is not in the employee list. Pick Received by again.' };
}
