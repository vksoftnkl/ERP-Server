import { Prisma } from '@prisma/client';

/**
 * The odd paisa of equal GST halves (owner, 01-01-2027). The Sales Bill rounds CGST and SGST each by itself, so they are
 * equal, and keeps the GST rounded once in the net of the line or the charge. The net is then a paisa more or less than
 * its parts; the bill carries that in its round off.
 *
 * 0 for everything saved before: there the net is exactly its parts. Also 0 with IGST, with no net, and when the net is
 * further off than rounding explains.
 */
export function oddTaxOf(
  net: Prisma.Decimal.Value | null | undefined,
  /** Amount + every tax, as stored. */
  parts: Prisma.Decimal,
  igst: Prisma.Decimal.Value,
): Prisma.Decimal {
  const none = new Prisma.Decimal(0);
  if (net === null || net === undefined || net === '' || !new Prisma.Decimal(igst).isZero()) {
    return none;
  }
  const odd = new Prisma.Decimal(net).minus(parts).toDecimalPlaces(2);
  return odd.abs().lte('0.01') ? odd : none;
}
