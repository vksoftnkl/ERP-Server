import type { BrLine } from './bill-read.types';

// Charges printed as lines of the item table (owner 26-12-2026): "Freight Charges GST  80.00", "PACKING & FORWARDING
// CHARGES (GST)  50.00", "FREIGHT RECOVERY  80.00". They go to the bill's Charges, with the amount the Amount column
// prints, not to its items. A charge of the master is picked only when its name and the printed words fit one charge.

/** The words that make a line a charge: a name holding one of them, an amount, and no quantity and no rate. */
export const BR_CHARGE_WORDS = ['freight', 'frieght', 'fright', 'packing', 'forwarding', 'courier', 'transport', 'transportation', 'delivery',
  'cartage', 'carriage', 'loading', 'unloading', 'handling', 'insurance', 'postage', 'hamali', 'coolie', 'charges', 'charge'];

/** Words a charge's name and the printed words share without saying which charge it is. */
const NOT_TELLING = new Set(['charges', 'charge', 'chgs', 'chg', 'gst', 'igst', 'cgst', 'sgst', 'tax', 'with', 'and', 'on', 'the', 'of', 'for', 'amount', 'amt', 'rs', 'inr', 'extra', 'other', 'others']);

const wordsOf = (text: string): string[] => text.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 1);

/** A line of the table that is a charge: a name with a charge word, an amount above 0, no quantity and no rate read. */
export function isChargeLine(line: BrLine): boolean {
  const name = line.cells.name?.value, amount = line.cells.amount?.value;
  if (typeof name !== 'string' || typeof amount !== 'number' || !(amount > 0)) return false;
  if (line.cells.qty?.value != null || line.cells.rate?.value != null) return false;
  return wordsOf(name).some((w) => BR_CHARGE_WORDS.includes(w));
}

/** The words of a charge name that tell which charge it is ("Freight Charges GST" → freight). */
export function chargeWords(name: string): string[] {
  return [...new Set(wordsOf(name).filter((w) => !NOT_TELLING.has(w)))];
}

/**
 * The charge of the master the printed words name: the one charge whose telling words are all among the printed ones
 * ("Freight" for "Freight Charges GST"); when none is, the one among whose words all the printed ones are ("Freight
 * (supplier)" for "FREIGHT"). Two such charges, or none: null (the user picks).
 */
export function chargeByName<T extends { id: string; name: string }>(printed: string, charges: T[]): T | null {
  const bill = chargeWords(printed);
  if (!bill.length) return null;
  const named = charges.map((c) => ({ c, ours: chargeWords(c.name) })).filter((x) => x.ours.length > 0);
  const whole = named.filter((x) => x.ours.every((w) => bill.includes(w)));
  if (whole.length) return whole.length === 1 ? whole[0].c : null;
  const within = named.filter((x) => bill.every((w) => x.ours.includes(w)));
  return within.length === 1 ? within[0].c : null;
}
