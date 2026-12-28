import { BR, type BrWorkLine } from './bill-read.checks';
import { normaliseBillItemName } from './bill-read.match';
import type { BrCheck, BrChargePick, BrLine } from './bill-read.types';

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

// Charges TAUGHT for the supplier (Teach bill layout, owner 26-12-2026): a pick names a printed row by its name as printed
// and says which purchase charge it is (chargeId), or only that it is a charge (null: picked in the bill). Matched on
// normaliseBillItemName: exactly to make an item line a charge; for a line that is a charge also by whole words at the
// start (chargePicksFor), never by a near spelling. A name that normalises to nothing names no row.
const pickKey = (name: string): string => normaliseBillItemName(name);

// Items TAUGHT (owner 28-12-2026, "if I choose Item it goes to item"): a pick with `item: true` says a printed row the reading
// takes for a charge by its words ("PACKING & FORWARDING CHARGES 50.00") is an item. It names the row exactly
// (normaliseBillItemName), never by the start of the name, and never makes, names or finds a charge.
const isItemPick = (p: BrChargePick): boolean => p.item === true;
/** The picks that say a row is a charge: all but the item picks. */
const chargeOnly = (picks: BrChargePick[]): BrChargePick[] => picks.filter((p) => !isItemPick(p));

/** The printed names (normalised) the item picks name. */
export function itemPickNames(picks: BrChargePick[]): Set<string> {
  return new Set(picks.filter(isItemPick).map((p) => pickKey(p.name)).filter((k) => k));
}

/** A line whose printed name an item pick names exactly (itemPickNames): it stays an item line, whatever its words. */
export function isItemPicked(line: BrLine, itemNames: Set<string>): boolean {
  const name = line.cells.name?.value;
  if (!itemNames.size || typeof name !== 'string') return false;
  const key = pickKey(name);
  return !!key && itemNames.has(key);
}

/**
 * A line kept as an item by an item pick that prints no qty and no rate, only an amount above 0 (coordinator 28-12:
 * "PACKING & FORWARDING CHARGES (GST)  50.00" taught as an item): qty 1 and rate = the amount are put in, both LOOK, raw ''
 * and no box (nothing was printed for them), and one LOOK check (QTY_RATE_PUT_IN) says so in place of the two "could not be
 * read" ERRORs. Only when nothing at all is printed in the qty, rate and disc cells (a figure printed there but not read is
 * left to the line's arithmetic). The bill must have the qty and rate columns. Changes the line's cells in place.
 * true = put in: the line's arithmetic is not checked then (1 x amount = amount).
 */
export function fillItemQtyRate(w: BrWorkLine, itemNames: Set<string>, checks: BrCheck[]): boolean {
  const { cells, lineNo } = w.line;
  const q = cells.qty, r = cells.rate, a = cells.amount, d = cells.disc;
  if (!q || !r || !a || !isItemPicked(w.line, itemNames)) return false;
  if (q.value !== null || r.value !== null || q.raw !== '' || r.raw !== '' || (d && (d.value !== null || d.raw !== ''))) return false;
  const amount = a.value;
  if (typeof amount !== 'number' || !(amount > 0)) return false;
  cells.qty = { ...q, value: 1, raw: '', box: null, conf: 0, state: 'LOOK' };
  cells.rate = { ...r, value: amount, raw: '', box: null, conf: 0, state: 'LOOK' };
  if (w.ocr && a.state === 'OK') a.state = 'LOOK';                       // as the line's arithmetic leaves it: the bill's totals may prove it
  checks.push({ code: BR.QTY_RATE_PUT_IN, level: 'LOOK', lineNo, cells: ['qty', 'rate'], message: `Line ${lineNo}: no qty or rate printed: qty 1 and rate = amount were put in. Check them.` });
  return true;
}

/**
 * Lines the reading took for items that a pick names become charges (`charge: true`): a printed name a charge pick matches
 * and an amount read above 0 ("LABOUR 200"). A line that is a charge already is left as it is, but for one an item pick
 * names exactly: it is an item line again (`charge` false, not marked), also when a charge pick names it too. The lines are
 * not changed in place. `marked` = the lineNo of each line made a charge so.
 */
export function markPickedCharges(lines: BrLine[], picks: BrChargePick[]): { lines: BrLine[]; marked: Set<number> } {
  const marked = new Set<number>();
  const items = itemPickNames(picks);
  const names = new Set(chargeOnly(picks).map((p) => pickKey(p.name)).filter((k) => k));
  if (!names.size && !items.size) return { lines, marked };
  const out = lines.map((l) => {
    if (isItemPicked(l, items)) return l.charge ? { ...l, charge: false } : l;
    if (l.charge) return l;
    const name = l.cells.name?.value, amount = l.cells.amount?.value;
    if (typeof name !== 'string' || typeof amount !== 'number' || !(amount > 0)) return l;
    const key = pickKey(name);
    if (!key || !names.has(key)) return l;
    marked.add(l.lineNo);
    return { ...l, charge: true };
  });
  return { lines: out, marked };
}

/** The charge picks whose name is the printed one (normalised), in the order taught. Marking uses this exact rule alone. */
export function picksFor(printed: string, picks: BrChargePick[]): BrChargePick[] {
  const key = pickKey(printed);
  return key ? chargeOnly(picks).filter((p) => pickKey(p.name) === key) : [];
}

/**
 * How many whole words two normalised names share when the shorter is the start of the longer and has at least 2 words
 * ("PACKING FORWARDING CHARGES" and "PACKING FORWARDING CHARGES GST": 3); 0 = they do not ("FREIGHT" / "FREIGHT CHARGES":
 * one word says too little).
 */
function sharedStart(a: string, b: string): number {
  const x = a ? a.split(' ') : [], y = b ? b.split(' ') : [];
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return 0;
  return n;
}

/**
 * The picks that may name the charge of a line that is a charge (coordinator 26-12, for owner answer 1 "PDF and photo
 * alike": one kind of bill prints "… CHARGES (GST)", the other "… CHARGES"): those of exactly its name; only when there
 * is none, those whose name and the printed one start alike (sharedStart), with the words they share. In the order taught.
 * Item picks are never among them.
 */
export function chargePicksFor(printed: string, all: BrChargePick[]): { exact: boolean; found: { pick: BrChargePick; shared: number }[] } {
  const key = pickKey(printed);
  const picks = chargeOnly(all);
  if (!key || !picks.length) return { exact: false, found: [] };
  const exact = picks.filter((p) => pickKey(p.name) === key);
  if (exact.length) return { exact: true, found: exact.map((pick) => ({ pick, shared: 0 })) };
  return { exact: false, found: picks.map((pick) => ({ pick, shared: sharedStart(key, pickKey(pick.name)) })).filter((f) => f.shared > 0) };
}

/**
 * The taught charge of a line that is a charge, and the pick that names the row; charge null = none (the name guess
 * decides, never an error).
 * - A pick of exactly its name: the charge is that of the first such pick whose chargeId is one of `usable` (the purchase
 *   charges the bill can take now); a pick with no chargeId, or one whose charge was switched off since, is passed over,
 *   and a prefix pick is then not asked. pickName = the first such pick's name as stored, usable or not (the Teach clears
 *   or removes it by that name).
 * - No pick of exactly its name: among the picks that start alike and name a usable charge, those sharing the most words;
 *   when they name two different charges, none. pickName = the name of the pick that won, else null.
 */
export function taughtPick<T extends { id: string; name: string }>(printed: string, picks: BrChargePick[], usable: T[]): { charge: T | null; pickName: string | null } {
  const usableOf = (p: BrChargePick): T | null => { const id = p.chargeId?.toLowerCase(); return id ? usable.find((c) => c.id.toLowerCase() === id) ?? null : null; };
  const { exact, found } = chargePicksFor(printed, picks);
  if (exact) {
    for (const f of found) { const hit = usableOf(f.pick); if (hit) return { charge: hit, pickName: found[0].pick.name }; }
    return { charge: null, pickName: found[0].pick.name };
  }
  const live = found.map((f) => ({ shared: f.shared, pick: f.pick, hit: usableOf(f.pick) })).filter((f): f is { shared: number; pick: BrChargePick; hit: T } => f.hit !== null);
  if (!live.length) return { charge: null, pickName: null };
  const most = Math.max(...live.map((f) => f.shared));
  const best = live.filter((f) => f.shared === most);
  return new Set(best.map((f) => f.hit.id.toLowerCase())).size === 1 ? { charge: best[0].hit, pickName: best[0].pick.name } : { charge: null, pickName: null };
}

/**
 * The picks drawn on the Teach (with a spot, owner 28-12-2026) that are not a charge line of the table already: a line that is a
 * charge (isChargeLine) or that a pick makes one (markPickedCharges), whose printed name the pick names by the rule a charge
 * line takes a pick by (chargePicksFor: exactly, else by the start of the name). A drawn charge never doubles a charge line.
 * A line an item pick names is no charge line. An item pick is never drawn, nor a drawn pick of an item pick's name (its line
 * is counted as an item: the amount would count twice, api-tester 28-12).
 */
export function drawnPicksFree(lines: BrLine[], picks: BrChargePick[]): BrChargePick[] {
  const items = itemPickNames(picks);
  const drawn = chargeOnly(picks).filter((p) => p.spot && !items.has(pickKey(p.name)));
  if (!drawn.length) return [];
  const names = markPickedCharges(lines, picks).lines.filter((l) => l.charge || (isChargeLine(l) && !isItemPicked(l, items))).map((l) => String(l.cells.name?.value ?? '')).filter((n) => n);
  return drawn.filter((p) => !names.some((n) => chargePicksFor(n, [p]).found.length > 0));
}

/**
 * The picks of a layout as a reading takes them and the answer gives them back: { name, chargeId }, with the spot when a box
 * was drawn, with item true for an item pick (owner 28-12: the key only when true; an item pick has no spot).
 */
export function picksOf(charges: BrChargePick[] | null | undefined): BrChargePick[] {
  return (charges ?? []).map((c) => {
    if (c.item === true) return { name: c.name, chargeId: c.chargeId, item: true };
    return c.spot ? { name: c.name, chargeId: c.chargeId, spot: { x: c.spot.x, y: c.spot.y, w: c.spot.w, h: c.spot.h } } : { name: c.name, chargeId: c.chargeId };
  });
}

/** The taught charge alone (taughtPick). */
export function taughtCharge<T extends { id: string; name: string }>(printed: string, picks: BrChargePick[], usable: T[]): T | null {
  return taughtPick(printed, picks, usable).charge;
}
