import { cellOf, chargeAmount, findLabels, labelKey, srcOf, type BrTotalRead } from './bill-read.header';
import { normaliseBillItemName } from './bill-read.match';
import type { BrPageRows, BrRow, BrTok } from './bill-read.rows';
import type { BrCell, BrChargePick, BrDrawnCharge } from './bill-read.types';

/**
 * OCR "Read bill": charges drawn on the Teach (owner 28-12-2026). On the Teach a box is drawn round a charge the bill prints
 * outside its table (below the totals, among them) and Charge is chosen: the pick is saved with the box (`spot`). The
 * supplier's next bills find that charge (owner answer 1, "by its name"):
 *   1. by its name's words on a row that is not a table line: the rows below the table on its last page and the pages after
 *      first, then the other rows (the same label search a taught spot's label uses: readSpot). The amount is the right-most
 *      figure after the words (chargeAmount). It must be below the bill's total when the total is read, and printed as money
 *      is, with paise ("50.00"); a figure without paise only right after the words, with nothing but a colon, Rs, ₹ or INR
 *      between, and only below the table ("Freight : 50"; not "Transport : VRL LR No 45213", coordinator 28-12). The first row
 *      that passes wins. The words found but no such amount after them: no charge (the box is only for words not on the bill).
 *   2. else in its box on the table's last page, padded as readSpot pads a spot: the right-most figure = the amount; it must
 *      look like money (coordinator 28-12): paise printed ("50.00"), and below the bill's total when the total is read; a bank
 *      a/c no, a phone or the total itself is no charge. The name = the words with letters on the amount's row; when that row
 *      has none, the amount must stand in the box itself (no padding), and the name = the words of the rows whose centre is in
 *      the box itself, with no padding (the padding catches the next row's words); when none is, the pick's name, LOOK.
 * The name is OK when its words are the pick's (found by them, on a photo too); LOOK when they are other words (a box's, or
 * a photo's near reading of the pick's), or none.
 * Found with an amount above 0: a drawn charge. It never takes a word of a table line, of a totals row (Taxable, CGST, SGST,
 * IGST, Round off, Total …: BrTotals.taken) or of a charge found before it. Pure: no DB.
 */

export interface BrDrawnArea {
  prs: BrPageRows[];
  /** The rows of the table's heads and lines, on every page: never a drawn charge's. */
  tableRows: Set<BrRow>;
  /** The rows below the table on its last page, then those of the pages after, in reading order. */
  below: BrRow[];
  /** The page the table ends on (1-based): a pick's box is read there. */
  lastPage: number;
  /** The words the totals block took (BrTotals.taken). */
  taken: Set<BrTok>;
  /** lineNo of the first charge found: after the table's last line, so it is unique. */
  firstLineNo: number;
  /** Filled with the charges whose amount a minus stands before (checkMinus). */
  minus?: { charge: BrDrawnCharge; dash: BrTok }[];
  /** The bill's total as read (header.total), null = not read: a figure found in a box must be below it. */
  total: number | null;
}

interface Found { page: number; nameToks: BrTok[]; amount: BrTotalRead; by: 'NAME' | 'BOX' }
const hasLetters = (t: BrTok) => /[A-Za-z]/.test(t.t);
/** Below the bill's total, when the total is read: a charge is never as big as the bill (coordinator 28-12). */
const belowTotal = (a: BrTotalRead, area: BrDrawnArea): boolean => area.total === null || (a.read.value as number) < area.total;
/** Between a charge's words and its amount only these may stand: ":", a dash ("-", "–", "—", "(-)"), "Rs", "Rs.", "₹", "INR". */
const SEPARATOR = (t: BrTok): boolean => ['', 'rs', '₹', 'inr'].includes(t.t.toLowerCase().replace(/[.:=\-–—()]/g, ''));
/** The amount's figure stands right after the words (toks[from] on), with only separators between. */
function rightAfter(toks: BrTok[], from: number, amount: BrTotalRead): boolean {
  const fig = amount.toks.find((t) => /\d/.test(t.t));
  const at = fig ? toks.indexOf(fig) : -1;
  return at >= from && toks.slice(from, at).every(SEPARATOR);
}

/** By the pick's words. undefined = the words are not on the bill outside the table; null = they are, with no amount after them. */
function byName(pick: BrChargePick, order: BrRow[], area: BrDrawnArea, belowSet: Set<BrRow>, free: (t: BrTok) => boolean): Found | null | undefined {
  const want = pick.name.split(/\s+/).map(labelKey).filter((k) => k);
  if (!want.length) return undefined;
  let seen = false;
  for (const row of order) {
    const pr = area.prs[row.page - 1];
    for (const hit of findLabels([row], [want], pr?.source === 'OCR')) {
      const label = row.toks.slice(hit.from, hit.to);
      if (!label.every(free)) continue;                                            // a totals row's words, or a charge found before
      seen = true;
      const after: BrTok[] = [];
      for (const t of row.toks.slice(hit.to)) { if (!free(t)) break; after.push(t); }
      const amount = chargeAmount(after, pr?.charW ?? 1, label[label.length - 1]);
      if (!amount || amount.read.value === null) continue;                       // the words again further on may carry it
      if (!((amount.read.value as number) > 0)) continue;                        // 0.00 (or below): no charge here, the next row may carry it
      if (!belowTotal(amount, area)) continue;
      // money: with paise; without, only right after the words and below the table (a header's phone, an LR number is no charge)
      if (!(amount.read.decimals > 0) && !(belowSet.has(row) && rightAfter(row.toks, hit.to, amount))) continue;
      return { page: row.page, nameToks: label, amount, by: 'NAME' };
    }
  }
  return seen ? null : undefined;
}

/**
 * In the pick's box on the table's last page: the right-most figure is the amount when it looks like money; the words with
 * letters on its row are the name, else those of the rows in the box itself; none = nameToks [] (the pick's name stands).
 */
function byBox(pick: BrChargePick, area: BrDrawnArea, free: (t: BrTok) => boolean): Found | null {
  const pr = area.prs[area.lastPage - 1];
  const s = pick.spot;
  if (!pr || !s || !(s.w > 0 && s.h > 0)) return null;
  const x0 = s.x * pr.width, x1 = (s.x + s.w) * pr.width, y0 = s.y * pr.height, y1 = (s.y + s.h) * pr.height;
  const padX = (x1 - x0) * 0.1, padY = (y1 - y0) * 0.25;
  const inBox = (t: BrTok, pad: boolean) => {
    const cx = (t.x0 + t.x1) / 2, px = pad ? padX : 0, py = pad ? padY : 0;
    return cx >= x0 - px && cx <= x1 + px && t.cy >= y0 - py && t.cy <= y1 + py;
  };
  const rows = pr.rows.filter((r) => !area.tableRows.has(r)).map((r) => ({ row: r, toks: r.toks.filter((t) => inBox(t, true) && free(t)) })).filter((x) => x.toks.length);
  let best: { a: BrTotalRead; toks: BrTok[] } | null = null;
  const end = (r: BrTotalRead) => Math.max(...r.toks.map((t) => t.box.x + t.box.w));
  for (const x of rows) {
    const a = chargeAmount(x.toks, pr.charW);
    if (!a || a.read.value === null) continue;
    if (!best || end(a) > end(best.a)) best = { a, toks: x.toks };
  }
  if (!best) return null;
  // money (coordinator 28-12): with paise, and below the bill's total when it is read ("Bank A/c No 50200012345678" is no charge)
  if (!(best.a.read.decimals > 0) || !belowTotal(best.a, area)) return null;
  const used = new Set(best.a.toks);
  // the words of the amount's own row: a box drawn by hand also catches a word or two of the rows above and below it;
  // only when that row has none, the words of the rows whose centre is in the box itself, with no padding (a name printed
  // over the amount; the padding would pull in the next row's "Amount Chargeable (in words)")
  // the name words of the amount's row are those in the box itself, top to bottom (no padding): a row the padding catches can
  // run into the amount's ("50.00" and "Amount Chargeable (in words)" read as one row, live 28-12)
  const own = best.toks.filter((t) => hasLetters(t) && !used.has(t) && t.cy >= y0 && t.cy <= y1);
  if (!own.length) {
    // no name beside it: the amount itself must stand in the box, not in its padding only (coordinator 28-12)
    const figs = best.a.toks.filter((t) => /\d/.test(t.t));
    const cx = (Math.min(...figs.map((t) => t.x0)) + Math.max(...figs.map((t) => t.x1))) / 2, cy = figs.reduce((s, t) => s + t.cy, 0) / figs.length;
    if (!(cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1)) return null;
  }
  const nameToks = own.length ? own
    : rows.filter((x) => x.row.y >= y0 && x.row.y <= y1).flatMap((x) => x.toks.filter((t) => inBox(t, false) && hasLetters(t) && !used.has(t)));
  return { page: pr.page, nameToks, amount: best.a, by: 'BOX' };
}

/** The drawn charges this bill prints, one per pick at most, in the order of the picks. Picks without a spot are passed over. */
export function findDrawnCharges(picks: BrChargePick[], area: BrDrawnArea): BrDrawnCharge[] {
  const belowSet = new Set(area.below);
  const order = [...area.below, ...area.prs.flatMap((pr) => pr.rows.filter((r) => !belowSet.has(r)))].filter((r) => !area.tableRows.has(r));
  const used = new Set<BrTok>();
  const free = (t: BrTok) => !area.taken.has(t) && !used.has(t);
  const out: BrDrawnCharge[] = [];
  for (const pick of picks) {
    if (!pick.spot) continue;
    const named = byName(pick, order, area, belowSet, free);
    const f = named === undefined ? byBox(pick, area, free) : named;
    if (!f || !((f.amount.read.value as number) > 0)) continue;
    const pr = area.prs[f.page - 1];
    const src = srcOf(pr);
    const nameText = f.nameToks.map((t) => t.t).join(' ').replace(/\s+/g, ' ').trim();
    // the pick's own words (found by them; on a photo too, coordinator 28-12): OK; other words in the box, a photo's near reading
    // of them: LOOK; no words for the name in the box: the pick's name, LOOK (raw '' and no box: nothing was read for it)
    const same = normaliseBillItemName(nameText) === normaliseBillItemName(pick.name);
    const name: BrCell = f.nameToks.length ? cellOf(f.nameToks, nameText, f.page, src, same || (f.by === 'NAME' && !src.ocr) ? 'OK' : 'LOOK')
      : cellOf([], pick.name, f.page, src, 'LOOK');
    const amount: BrCell = cellOf(f.amount.toks, f.amount.read.value, f.page, src);
    if (src.ocr && amount.state === 'OK') amount.state = 'LOOK';                    // as a charge line's: the bill's arithmetic may prove it
    for (const t of [...f.nameToks, ...f.amount.toks]) used.add(t);
    out.push({ lineNo: area.firstLineNo + out.length, page: f.page, pick, name, amount, by: f.by });
    if (f.amount.minus) area.minus?.push({ charge: out[out.length - 1], dash: f.amount.minus });
  }
  return out;
}
