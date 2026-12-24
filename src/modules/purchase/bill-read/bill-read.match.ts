/**
 * OCR "Read bill": which of our items a printed name most likely is. Pure functions, no DB.
 * Used only as the LAST step of the item match (after barcode, supplier item code and learned name), over the short
 * list of items this supplier has sold us, and its answer is always shown for a look (how = SIMILAR), never as sure.
 * Done in code, not with pg_trgm, so a shop database needs no extension (plan 5.4).
 */
import { runSteps } from './bill-read.yield';

const UNIT_ALIAS: Record<string, string> = { GM: 'G', GMS: 'G', GRM: 'G', GRAM: 'G', GRAMS: 'G', KGS: 'KG', KILO: 'KG', LTR: 'L', LTRS: 'L', LIT: 'L', LITRE: 'L', LITRES: 'L', LITER: 'L',
  MLS: 'ML', PC: 'PCS', PIECE: 'PCS', PIECES: 'PCS', NO: 'NOS', PKT: 'PACK', PKTS: 'PACK', PAC: 'PACK', PACKET: 'PACK', PACKS: 'PACK' };

/**
 * A printed item name in the one form used to compare and to remember it (the learned-names table keys on this):
 * upper case, punctuation to spaces, "500G" / "500 GM" → "500 G", single spaces.
 */
export function normaliseBillItemName(name: string): string {
  return name.toUpperCase().replace(/[^A-Z0-9.]+/g, ' ').replace(/(\d)\s*([A-Z]+)\b/g, '$1 $2').replace(/\.(?!\d)/g, ' ')
    .split(/\s+/).filter((w) => w).map((w) => UNIT_ALIAS[w] ?? w).join(' ');
}

const trigrams = (s: string): Map<string, number> => {
  const out = new Map<string, number>();
  const p = `  ${s} `;
  for (let i = 0; i + 3 <= p.length; i++) { const g = p.slice(i, i + 3); out.set(g, (out.get(g) ?? 0) + 1); }
  return out;
};
function dice(a: Map<string, number>, b: Map<string, number>): number {
  let both = 0, na = 0, nb = 0;
  for (const [g, n] of a) { na += n; both += Math.min(n, b.get(g) ?? 0); }
  for (const n of b.values()) nb += n;
  return na + nb ? (2 * both) / (na + nb) : 0;
}
/** "CLSC" for "CLASSIC", "PREM" for "PREMIUM": same first letter, its letters in order inside the longer word. */
function abbreviates(short: string, long: string): boolean {
  if (short.length < 3 || short.length >= long.length || short[0] !== long[0]) return false;
  let i = 0;
  for (const ch of long) if (ch === short[i]) i++;
  return i === short.length && !/\d/.test(short);
}

/** A name made ready to be compared: normalised once, its words, its numbers (the pack), its letter triples. */
interface Name { norm: string; words: string[]; nums: string; tri: Map<string, number>; triples: number }
function readyName(name: string): Name {
  const norm = normaliseBillItemName(name), words = norm ? norm.split(' ') : [];
  const tri = norm ? trigrams(norm) : new Map<string, number>();
  let triples = 0;
  for (const n of tri.values()) triples += n;
  return { norm, words, nums: words.filter((w) => /^\d+(\.\d+)?$/.test(w)).join(' '), tri, triples };
}
/** 500 G is not 200 G: the numbers of a name are the pack, and a different pack is a different item. */
const otherPack = (a: Name, b: Name): boolean => a.nums !== '' && b.nums !== '' && a.nums !== b.nums;
const wordScore = (w: string, x: string): number => (x === w ? 1 : abbreviates(w, x) || abbreviates(x, w) ? 0.7 : 0);

function alike(a: Name, b: Name): number {
  if (!a.norm || !b.norm) return 0;
  if (a.norm === b.norm) return 1;
  const used = new Set<number>();
  let hit = 0;
  for (const w of a.words) {
    let best = -1, score = 0;
    b.words.forEach((x, j) => {
      if (used.has(j)) return;
      const s = wordScore(w, x);
      if (s > score) { score = s; best = j; }
    });
    if (best >= 0) { used.add(best); hit += score; }
  }
  const words = (2 * hit) / (a.words.length + b.words.length);
  const score = 0.6 * words + 0.4 * dice(a.tri, b.tri) - (otherPack(a, b) ? 0.25 : 0);
  return Math.max(0, Math.min(1, score));
}

/** 0..1: how alike two item names are (words in common, abbreviations at 0.7, letter triples; another pack size costs a lot). */
export const nameSimilarity = (printed: string, ours: string): number => alike(readyName(printed), readyName(ours));

/** Below this two names have nothing to do with each other: no candidate for the picker. */
export const BR_ALIKE_MIN = 0.3;
/** The printed name speaks against the item: nothing alike, or another pack size. */
export function namesDisagree(printed: string, ours: string): boolean {
  const a = readyName(printed), b = readyName(ours);
  return !!a.norm && !!b.norm && (otherPack(a, b) || alike(a, b) < BR_ALIKE_MIN);
}

export interface BrMatchItem { itemId: string; itemName: string; hsn: string | null; gstPct: number | null; mrp: number | null }
export interface BrMatchHint { name: string; hsn: string | null; gstPct: number | null; mrp: number | null }
export interface BrCandidate { itemId: string; itemName: string; score: number }

/** Taken as the item only at or above this, and only when clearly ahead of the next one. */
export const BR_SIMILAR_MIN = 0.6;
export const BR_SIMILAR_LEAD = 0.05;

/** The most letters of a printed name that are compared (a learned name keeps as many: BR_POST_LIMITS.nameLength). */
export const BR_NAME_LETTERS = 300;
const round3 = (s: number): number => Math.round(Math.max(0, Math.min(1, s)) * 1000) / 1000;

/**
 * The supplier's items, made ready once for all the lines of a bill. For a line, the letter triples and words it shares with
 * each item are counted through two indexes; that gives every item's highest possible score, and only the items that can still
 * reach the first five are compared in full. The answer is the one a full comparison with every item gives.
 */
export class BrItemIndex {
  /** By name, so that the first of two equal scores is met first. */
  private readonly items: { it: BrMatchItem; name: Name }[] = [];
  /** triple → item no, count, item no, count … */
  private readonly byTriple = new Map<string, number[]>();
  private readonly byWord = new Map<string, number[]>();
  private readonly wordsByLetter = new Map<string, string[]>();
  private readonly near = new Map<string, { exact: string | null; short: string[] }>();
  private shared = new Float64Array(0);
  private hits = new Float64Array(0);
  private lastWord = new Int32Array(0);

  /** One `yield` after each batch of items (bill-read.yield.ts runs it). */
  static *build(items: BrMatchItem[]): Generator<void, BrItemIndex> {
    const index = new BrItemIndex();
    const order = new Intl.Collator();
    const sorted = [...items].sort((a, b) => order.compare(a.itemName, b.itemName));
    yield;
    for (let i = 0; i < sorted.length; i++) { index.add(sorted[i]); if (i % 200 === 199) yield; }
    index.shared = new Float64Array(sorted.length); index.hits = new Float64Array(sorted.length); index.lastWord = new Int32Array(sorted.length);
    return index;
  }

  private add(it: BrMatchItem): void {
    const no = this.items.length, name = readyName(it.itemName);
    this.items.push({ it, name });
    for (const [g, n] of name.tri) { const l = this.byTriple.get(g); if (l) l.push(no, n); else this.byTriple.set(g, [no, n]); }
    for (const w of new Set(name.words)) {
      const l = this.byWord.get(w);
      if (l) { l.push(no); continue; }
      this.byWord.set(w, [no]);
      const same = this.wordsByLetter.get(w[0]);
      if (same) same.push(w); else this.wordsByLetter.set(w[0], [w]);
    }
  }
  /** Our words a printed word stands for: itself, and those it abbreviates or is the long form of. */
  private nearWords(w: string): { exact: string | null; short: string[] } {
    const known = this.near.get(w);
    if (known) return known;
    const out = { exact: this.byWord.has(w) ? w : null, short: (this.wordsByLetter.get(w[0]) ?? []).filter((x) => x !== w && wordScore(w, x) > 0) };
    this.near.set(w, out);
    return out;
  }

  /** HSN, GST % and MRP that agree lift a candidate a little, ones that disagree lower it. */
  private static hintScore(hint: BrMatchHint, it: BrMatchItem): number {
    let s = 0;
    if (hint.hsn && it.hsn) s += hint.hsn.slice(0, 4) === it.hsn.slice(0, 4) ? 0.05 : -0.05;
    if (hint.gstPct !== null && it.gstPct !== null) s += hint.gstPct === it.gstPct ? 0.03 : -0.05;
    if (hint.mrp !== null && it.mrp !== null && it.mrp > 0) s += Math.abs(hint.mrp - it.mrp) < 0.005 ? 0.05 : 0;
    return s;
  }

  /** `pick` is the top one when it is alike enough and clearly ahead; candidates[] (up to 5) is for the picker. */
  rank(hint: BrMatchHint): { pick: BrCandidate | null; candidates: BrCandidate[] } {
    const a = readyName(hint.name.slice(0, BR_NAME_LETTERS));
    const { shared, hits, lastWord } = this;
    shared.fill(0); hits.fill(0); lastWord.fill(0);
    for (const [g, n] of a.tri) { const l = this.byTriple.get(g); if (l) for (let i = 0; i < l.length; i += 2) shared[l[i]] += Math.min(n, l[i + 1]); }
    a.words.forEach((w, k) => {
      const { exact, short } = this.nearWords(w);
      const count = (x: string, score: number) => { for (const no of this.byWord.get(x)!) if (lastWord[no] !== k + 1) { lastWord[no] = k + 1; hits[no] += score; } };
      if (exact) count(exact, 1);
      for (const x of short) count(x, 0.7);
    });
    const top: BrCandidate[] = [];
    for (let no = 0; no < this.items.length; no++) {
      if (!shared[no] && !hits[no]) continue;                                   // nothing in common: never a candidate
      const { it, name } = this.items[no];
      const hintScore = BrItemIndex.hintScore(hint, it);
      const most = a.norm === name.norm ? 1 : 0.6 * Math.min(1, (2 * hits[no]) / (a.words.length + name.words.length)) + (0.8 * shared[no]) / (a.triples + name.triples) - (otherPack(a, name) ? 0.25 : 0);
      const reach = round3(Math.max(0, most) + hintScore + 1e-9);
      if (reach < BR_ALIKE_MIN || (top.length === 5 && reach <= top[4].score)) continue;
      const score = round3(alike(a, name) + hintScore);
      if (score < BR_ALIKE_MIN || (top.length === 5 && score <= top[4].score)) continue;
      let at = top.length;
      while (at > 0 && top[at - 1].score < score) at--;
      top.splice(at, 0, { itemId: it.itemId, itemName: it.itemName, score });
      if (top.length > 5) top.pop();
    }
    const [first, next] = top;
    return { pick: first && first.score >= BR_SIMILAR_MIN && (!next || first.score - next.score >= BR_SIMILAR_LEAD) ? first : null, candidates: top };
  }
}

/** One printed line against a list of items (the service keeps one BrItemIndex for all lines). */
export const rankSimilar = (hint: BrMatchHint, items: BrMatchItem[]): { pick: BrCandidate | null; candidates: BrCandidate[] } => runSteps(BrItemIndex.build(items)).rank(hint);

/** A printed unit against a unit's names (name, alias, code, UQC): the same word, nothing guessed (NOS is not PCS). */
export function sameUnit(printed: string, names: (string | null | undefined)[]): boolean {
  const k = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const p = k(printed);
  return !!p && names.some((n) => !!n && k(n) === p);
}
