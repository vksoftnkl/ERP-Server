import type { BrBox, BrPage, BrWord } from './bill-read.types';
import { brMedian, stripControlChars } from './bill-read.text';

/**
 * OCR "Read bill": words → straightened rows. Pure functions, no DB.
 *
 * A scan is tilted and a photo is also seen at an angle, so a printed row is a sloping line and the slope changes down the page
 * (proof-2026-12-23/status-step0.md: grouping by plain y scored 24 / 48 on the tilted scan). Each OCR page is therefore straightened
 * first: the slope of the rows (and how it changes from top to bottom), then the lean of the columns (and how it fans out),
 * are the values that make the words fall into the sharpest rows / column edges. PDF text needs none of it.
 * The straightened x / y are used only to group; every box that leaves this module is the word's own box on the page.
 */
export interface BrTok {
  t: string; c: number; page: number;
  /** As sent: page units. */
  box: BrBox;
  /** Straightened: left, right, centre line. */
  x0: number; x1: number; cy: number; h: number;
  /** A money figure whose misread rupee sign was put right (bill-read.table.ts readRupeeSigns): the word(s) as the scan gave them, the sign first. */
  was?: BrTok[];
  /** … and something else stands before that sign (a minus, a second sign): never sure. */
  signDoubt?: boolean;
  /** A money or quantity figure read as plus although this minus stands apart before it (dashBefore): see checkMinus. */
  minus?: BrTok;
}
export interface BrRow { page: number; y: number; h: number; toks: BrTok[] }
export interface BrStraighten { slope: number; slopeChange: number; lean: number; fan: number }
export interface BrPageRows {
  page: number; source: BrPage['source']; width: number; height: number; medH: number; charW: number; rows: BrRow[]; straighten: BrStraighten;
  /** An OCR page where many words are unsure (a dot-matrix print, a poor photo): nothing unproven on it is shown as OK. */
  poor: boolean;
}

interface Pt { cx: number; cy: number }

/** The slope of a page is told from this many of its words (a scanned page has 150 to 300): all of them, or five bands of a denser page. */
export const BR_SLOPE_WORDS = 450;
/** Bands of neighbouring rows, evenly down the page: single words picked here and there would share no row, and rows are what tells the slope. */
function slopeWords(words: BrWord[]): BrWord[] {
  if (words.length <= BR_SLOPE_WORDS) return words;
  const down = [...words].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2), bands = 5, size = BR_SLOPE_WORDS / bands;
  return Array.from({ length: bands }, (_, k) => { const from = Math.floor((k * (down.length - size)) / (bands - 1)); return down.slice(from, from + size); }).flat();
}

/** More words than this on one straight line is not a printed row: it is cut, so nothing downstream meets an endless row. */
export const BR_ROW_WORDS = 250;

/** The histogram of sharpness(): a bin's number modulo its size (a page is far less than 65536 half letters wide or high). */
const BINS = new Int32Array(65536);

/**
 * How sharply the values main − (s + d·along)·across bunch: Σ n² over a histogram, at two bin offsets so a bunch on a bin edge
 * is not split. Asked some 1700 times a page, hence the plain arrays.
 */
interface Lines { main: Float64Array; along: Float64Array; across: Float64Array }
const { floor } = Math;
const USED = new Int32Array(2 * BR_SLOPE_WORDS);
function sharpness({ main, along, across }: Lines, s: number, d: number, bin: number): number {
  const count = main.length;
  let total = 0;
  for (let off = 0; off < 1; off += 0.5) {
    for (let i = 0; i < count; i++) { const k = floor((main[i] - (s + d * along[i]) * across[i]) / bin + off) & 0xffff; USED[i] = k; total += 2 * BINS[k] + 1; BINS[k]++; }      // (n + 1)² − n²
    for (let i = 0; i < count; i++) BINS[USED[i]] = 0;
  }
  return total;
}

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let v = from; v <= to + step / 2; v += step) out.push(v);
  return out;
}

/** Slope of the rows at mid page and its change towards top / bottom (both as dy/dx). */
function rowSlope(pts: Pt[], width: number, height: number, medH: number): { slope: number; slopeChange: number } {
  const X0 = width / 2, Y0 = height / 2, bin = Math.max(medH * 0.5, 1e-6);
  const lines: Lines = { main: Float64Array.from(pts, (p) => p.cy), along: Float64Array.from(pts, (p) => (p.cy - Y0) / Y0), across: Float64Array.from(pts, (p) => p.cx - X0) };
  const score = (s: number, d: number) => sharpness(lines, s, d, bin);
  const flat = score(0, 0);
  let best = { s: 0, d: 0, v: flat };
  for (const s of range(-0.12, 0.12, 0.004)) { const v = score(s, 0); if (v > best.v) best = { s, d: 0, v }; }
  const s0 = best.s;
  let straight = best;
  for (const s of range(s0 - 0.004, s0 + 0.004, 0.001)) { const v = score(s, 0); if (v > straight.v) straight = { s, d: 0, v }; }
  best = straight;
  for (const d of range(-0.05, 0.05, 0.0025)) for (const s of range(s0 - 0.012, s0 + 0.012, 0.001)) { const v = score(s, d); if (v > best.v) best = { s, d, v }; }
  // a change of slope down the page is believed only when it clearly sharpens the rows
  if (best.d !== 0 && best.v < straight.v * 1.02) best = straight;
  if (best.v < flat * 1.02) return { slope: 0, slopeChange: 0 };
  return { slope: best.s, slopeChange: best.d };
}

/** Σ n² of values over bins of `bin`, at two offsets (as sharpness(), for values already worked out). */
function bunching(values: Float64Array, bin: number): number {
  let total = 0;
  for (let off = 0; off < 1; off += 0.5) {
    const n = new Map<number, number>();
    for (const v of values) { const k = floor(v / bin + off); n.set(k, (n.get(k) ?? 0) + 1); }
    for (const c of n.values()) total += c * c;
  }
  return total;
}

/** Below this many words a band of the page cannot tell its own slope. */
export const BR_BAND_WORDS = 40;

/**
 * A photo of a sheet that is not flat: the rows slope one way at the top and another at the bottom, more than a steady change
 * (slopeChange) follows. The slope of 3 to 6 bands of the page (by words, top to bottom; some 60 words a band), joined in straight
 * pieces from band to band: slope(cy). null = too few words.
 */
function bandSlopes(pts: Pt[], width: number, medH: number): ((cy: number) => number) | null {
  if (pts.length < 3 * BR_BAND_WORDS) return null;
  const X0 = width / 2, bin = Math.max(medH * 0.5, 1e-6);
  const down = [...pts].sort((a, b) => a.cy - b.cy);
  const n = Math.max(3, Math.min(6, Math.floor(down.length / (1.5 * BR_BAND_WORDS))));
  const size = Math.floor(down.length / n);
  const bands = Array.from({ length: n }, (_, k) => down.slice(k * size, k === n - 1 ? down.length : (k + 1) * size)).map((band) => {
    const lines: Lines = { main: Float64Array.from(band, (p) => p.cy), along: new Float64Array(band.length), across: Float64Array.from(band, (p) => p.cx - X0) };
    let best = { s: 0, v: sharpness(lines, 0, 0, bin) };
    for (const v of range(-0.12, 0.12, 0.004)) { const sc = sharpness(lines, v, 0, bin); if (sc > best.v) best = { s: v, v: sc }; }
    const s0 = best.s;
    for (const v of range(s0 - 0.004, s0 + 0.004, 0.001)) { const sc = sharpness(lines, v, 0, bin); if (sc > best.v) best = { s: v, v: sc }; }
    return { y: brMedian(band.map((p) => p.cy)), s: best.s };
  });
  return (cy: number) => {
    if (cy <= bands[0].y) return bands[0].s;
    const k = bands.findIndex((b) => b.y >= cy);
    if (k < 0) return bands[bands.length - 1].s;
    const a = bands[k - 1], b = bands[k];
    return a.s + ((b.s - a.s) * (cy - a.y)) / Math.max(b.y - a.y, 1e-6);
  };
}

/** Lean of the columns at mid page and how it fans out towards the sides (dx/dy). A turned page leans by minus its row slope. */
function columnLean(edges: { x: number; y: number }[], width: number, height: number, charW: number, slope: number): { lean: number; fan: number } {
  const X0 = width / 2, Y0 = height / 2, bin = Math.max(charW * 0.5, 1e-6);
  const lines: Lines = { main: Float64Array.from(edges, (p) => p.x), along: Float64Array.from(edges, (p) => (p.x - X0) / X0), across: Float64Array.from(edges, (p) => p.y - Y0) };
  const score = (k: number, e: number) => sharpness(lines, k, e, bin);
  const base = { k: -slope, e: 0, v: score(-slope, 0) };
  let best = base;
  for (const e of range(-0.05, 0.05, 0.005)) for (const k of range(-slope - 0.03, -slope + 0.03, 0.002)) { const v = score(k, e); if (v > best.v) best = { k, e, v }; }
  if (best.v < base.v * 1.03) best = base;
  return { lean: best.k, fan: best.e };
}

/** More than this share of an OCR page's words under confidence 60 = a poor page. */
export const BR_POOR_SHARE = 0.08;

/**
 * A word or two that the row grouping left on a row of their own although they stand on the line of the row beside them
 * (a tall box from a trailing dot, a descender): put them back, so they are not taken for a wrapped name line.
 */
function mergeStrays(rows: BrRow[], medH: number): void {
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (r.toks.length > 2) continue;
    const near = [rows[i - 1], rows[i + 1]].filter((n): n is BrRow => !!n && Math.abs(n.y - r.y) < medH * 0.9).sort((a, b) => Math.abs(a.y - r.y) - Math.abs(b.y - r.y))[0];
    if (!near) continue;
    const onLine = r.toks.every((t) => Math.abs(t.cy - near.y) < t.h * 0.5 && t.h > near.h * 1.15);
    const clear = r.toks.every((t) => near.toks.every((n) => t.x1 <= n.x0 || t.x0 >= n.x1));
    if (!onLine || !clear) continue;
    near.toks.push(...r.toks);
    near.toks.sort((a, b) => a.x0 - b.x0);
    rows.splice(i, 1);
  }
}

/** One page's words as straightened rows, top to bottom; each row's words left to right. */
export function pageRows(page: BrPage, pageNo: number): BrPageRows {
  const words = page.words.map((w) => ({ ...w, t: stripControlChars(w.t).trim() })).filter((w) => w.t !== '' && w.w > 0 && w.h > 0);
  const width = page.width, height = page.height;
  const medH = brMedian(words.map((w) => w.h)) || 1;
  const charW = brMedian(words.filter((w) => w.t.length >= 2).map((w) => w.w / w.t.length)) || medH * 0.5;
  let st: BrStraighten = { slope: 0, slopeChange: 0, lean: 0, fan: 0 };
  const sure = words.filter((w) => w.c >= 30);
  const basis = slopeWords(sure.length >= 20 ? sure : words);
  let slopeAt: ((cy: number) => number) | null = null;
  if (page.source === 'OCR' && basis.length >= 8) {
    const pts = basis.map((w) => ({ cx: w.x + w.w / 2, cy: w.y + w.h / 2 }));
    const r = rowSlope(pts, width, height, medH);
    const X0 = width / 2, Y0 = height / 2;
    slopeAt = (cy: number) => r.slope + (r.slopeChange * (cy - Y0)) / Y0;
    // a sheet that is not flat: the slope band by band, when it lines the rows up clearly better than one steady slope
    const banded = bandSlopes(pts, width, medH);
    if (banded) {
      const bin = Math.max(medH * 0.5, 1e-6), steady = slopeAt;
      const sharp = (at: (cy: number) => number) => bunching(Float64Array.from(pts, (p) => p.cy - at(p.cy) * (p.cx - X0)), bin);
      if (sharp(banded) > sharp(steady) * 1.05) slopeAt = banded;
    }
    const at = slopeAt;
    const cyOf = (w: { x: number; y: number; w: number; h: number }) => { const cy = w.y + w.h / 2; return cy - at(cy) * (w.x + w.w / 2 - X0); };
    const edges = basis.flatMap((w) => { const y = cyOf(w); return [{ x: w.x, y }, { x: w.x + w.w, y }]; });
    const c = columnLean(edges, width, height, charW, r.slope);
    st = { slope: r.slope, slopeChange: r.slopeChange, lean: c.lean, fan: c.fan };
  }
  const X0 = width / 2, Y0 = height / 2;
  const toks: BrTok[] = words.map((w) => {
    const rawCy = w.y + w.h / 2;
    const cy = rawCy - (slopeAt ? slopeAt(rawCy) : st.slope + (st.slopeChange * (rawCy - Y0)) / Y0) * (w.x + w.w / 2 - X0);
    const fx = (x: number) => x - (st.lean + (st.fan * (x - X0)) / X0) * (cy - Y0);
    return { t: w.t, c: w.c, page: pageNo, box: { x: w.x, y: w.y, w: w.w, h: w.h }, x0: fx(w.x), x1: fx(w.x + w.w), cy, h: w.h };
  });
  toks.sort((a, b) => a.cy - b.cy);
  const rows: BrRow[] = [];
  const gap = medH * 0.45;
  let cur: BrTok[] = [];
  const flush = () => {
    if (!cur.length) return;
    cur.sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i < cur.length; i += BR_ROW_WORDS) {
      const part = cur.length <= BR_ROW_WORDS ? cur : cur.slice(i, i + BR_ROW_WORDS);
      rows.push({ page: pageNo, y: brMedian(part.map((t) => t.cy)), h: brMedian(part.map((t) => t.h)), toks: part });
    }
    cur = [];
  };
  for (const t of toks) {
    if (cur.length && t.cy - cur[cur.length - 1].cy > gap) flush();
    cur.push(t);
  }
  flush();
  mergeStrays(rows, medH);
  const poor = page.source === 'OCR' && words.length > 0 && words.filter((w) => w.c < 60).length / words.length > BR_POOR_SHARE;
  return { page: pageNo, source: page.source, width, height, medH, charW, rows, straighten: st, poor };
}

/** A minus standing as a word of its own: "-", "–", "—", "−", "(-)", an opening bracket, and "_" (a scan reads a minus so); also doubled or with a speck ("--", "-."). "|" is a table rule. */
const DASH = /^(?:[.,'’]?\(?[-–—−_]{1,3}\)?[.,'’]?|\()$/;
const CURRENCY_WORD = /^(?:₹|rs\.?|inr)$/i;
/**
 * The minus printed apart before the figure toks[at] ("- 50.00", "- ₹ 50.00"), with the gap to what follows it and to the word on its
 * left (Infinity = none, or a table rule). `skip` = words that belong to the figure (a rupee sign put right). A dash longer than 3 letters is a ruled line.
 */
export function dashBefore(toks: BrTok[], at: number, charW: number, skip: BrTok[] = []): { dash: BrTok; gap: number; leftGap: number } | null {
  let i = at - 1;
  while (i >= 0 && (CURRENCY_WORD.test(toks[i].t) || skip.includes(toks[i]))) i--;
  const dash = toks[i];
  if (!dash || !DASH.test(dash.t) || dash.x1 - dash.x0 > charW * 3) return null;
  const left = toks[i - 1];
  return { dash, gap: toks[i + 1].x0 - dash.x1, leftGap: !left || left.t === '|' ? Infinity : dash.x0 - left.x1 };
}
/** Does the dash belong to the word on its left ("Transport -      75.00", "Lace -     6")? It stands by it (3 letters at most) and further from the figure. */
export const dashOfLeft = (d: { gap: number; leftGap: number }, charW: number): boolean => d.leftGap <= charW * 3 && d.gap > Math.max(d.leftGap, 0) * 1.5;

/** The box that holds all the words (page units), or null for none. */
export function unionBox(toks: BrTok[]): BrBox | null {
  if (!toks.length) return null;
  const x = Math.min(...toks.map((t) => t.box.x)), y = Math.min(...toks.map((t) => t.box.y));
  const r = Math.max(...toks.map((t) => t.box.x + t.box.w)), b = Math.max(...toks.map((t) => t.box.y + t.box.h));
  return { x, y, w: r - x, h: b - y };
}

export const rowText = (row: BrRow): string => row.toks.map((t) => t.t).join(' ');
