/**
 * OCR "Read bill": the supplier by the NAME printed on the bill, when its GSTIN finds none (not read, misread, or not on our
 * supplier's master). Pure: the caller gives the header rows above the buyer's block and this company's suppliers.
 * A supplier found by name is always for a look (the service says so with BR_SUPPLIER_BY_NAME): two shops can share a name.
 */

/** Words that say what a business is, not which: left out on both sides ("Navkar Computers Pvt Ltd" = "NAVKAR COMPUTERS"). */
const FORM_WORDS = new Set(['M/S', 'MS', 'THE', 'PVT', 'PRIVATE', 'LTD', 'LIMITED', 'LLP', 'INC', 'CO', 'CORP', 'AND']);

/** "M/s. Navkar Computers (P) Ltd [2025-2026]" → "NAVKARCOMPUTERSP": upper case letters and digits, form words out. */
export function nameKey(name: string): string {
  return name.toUpperCase().replace(/\[[^\]]*\]/g, ' ').replace(/&/g, ' AND ').replace(/M\/S\.?/g, ' ')
    .split(/[^A-Z0-9]+/).filter((w) => w && !FORM_WORDS.has(w)).join('');
}

/** Slips a key of this length may carry and still be that name. */
const slipsFor = (len: number): number => (len >= 14 ? 2 : len >= 7 ? 1 : 0);

/** Whether `want` stands in `text` with at most `slips` letters wrong, missing or extra (Sellers' search). */
export function nearIn(want: string, text: string, slips: number): boolean {
  if (!want) return false;
  if (text.includes(want)) return true;
  if (!slips || text.length < want.length - slips) return false;
  let prev = new Array<number>(text.length + 1).fill(0);
  for (let i = 1; i <= want.length; i++) {
    const cur = new Array<number>(text.length + 1);
    cur[0] = i;
    for (let j = 1; j <= text.length; j++) cur[j] = Math.min(prev[j - 1] + (want[i - 1] === text[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1);
    prev = cur;
  }
  return Math.min(...prev) <= slips;
}

const trigrams = (s: string): string[] => { const out: string[] = []; for (let i = 0; i + 3 <= s.length; i++) out.push(s.slice(i, i + 3)); return out; };

export interface BrSupplierByName { id: string; name: string }
export type BrNameMatch = { kind: 'ONE'; supplier: BrSupplierByName } | { kind: 'MANY'; suppliers: BrSupplierByName[] } | { kind: 'NONE' };

/**
 * The supplier whose name is printed in the header rows: its name (form words out) within a row, or two rows read as one
 * (a name broken over two lines), with a slip per 7 letters at most; or the printed name within the supplier's (the master
 * adds a town). Names of fewer than 5 letters are not looked for. Several: a whole name on the bill before a part one, then the
 * longest; two as long = MANY.
 */
export function supplierByName(rows: string[], suppliers: BrSupplierByName[], printed: string | null): BrNameMatch {
  const texts = rows.map(nameKey).filter((t) => t.length >= 3);
  for (let i = 0; i + 1 < rows.length; i++) texts.push(nameKey(`${rows[i]} ${rows[i + 1]}`));
  if (!texts.length) return { kind: 'NONE' };
  const grams = new Set(texts.flatMap(trigrams));
  const printedKey = printed ? nameKey(printed) : '';
  // level 2: the supplier's whole name is on the bill; level 1: the printed name is within the master's longer one
  const hits: { s: BrSupplierByName; len: number; level: number }[] = [];
  for (const s of suppliers) {
    const key = nameKey(s.name);
    if (key.length < 5) continue;
    const slips = slipsFor(key.length);
    const g = trigrams(key);
    const seen = g.filter((x) => grams.has(x)).length;
    let level = 0;
    if (seen >= Math.max(1, g.length - 3 * slips) && texts.some((t) => nearIn(key, t, slips))) level = 2;
    // the master's name is longer than the print ("NAVKAR COMPUTERS CHENNAI" for "NAVKAR COMPUTERS")
    else if (printedKey.length >= 8 && key.length > printedKey.length && nearIn(printedKey, key, slipsFor(printedKey.length))) level = 1;
    if (level) hits.push({ s, len: key.length, level });
  }
  if (!hits.length) return { kind: 'NONE' };
  hits.sort((a, b) => b.level - a.level || b.len - a.len);
  const top = hits.filter((h) => h.level === hits[0].level && h.len === hits[0].len);
  if (top.length === 1) return { kind: 'ONE', supplier: top[0].s };
  return { kind: 'MANY', suppliers: top.map((h) => h.s) };
}
