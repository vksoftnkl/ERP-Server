import { Prisma } from '@prisma/client';
import type { BrLayout, BrMeaning } from './bill-read.types';
import { dashBefore, dashOfLeft, unionBox, type BrPageRows, type BrRow, type BrTok } from './bill-read.rows';
import { brKey, brMedian, nearWord, parseExpiry, parseNumber, parsePercent, readNumber } from './bill-read.text';

/**
 * OCR "Read bill": the item table. Pure functions, no DB.
 *
 * 1. The head row is the row whose words name the most kinds of column (a dictionary of the headings Indian bills use).
 * 2. The columns come from the DATA: the white gaps that run down between the words of the item rows. The head words only
 *    name the columns; a column whose heading could not be read is named by what it holds (a unit word, an HSN, a GST rate)
 *    and qty / rate / amount by the arithmetic qty x rate = amount.
 * 3. A row that carries figures is an item; a row with only name words belongs to the item it stands closer to
 *    (a wrapped name below, or a first name line above the figures).
 * Nothing here knows a supplier or a file.
 */

// ── headings ─────────────────────────────────────────────────────────────
export const HEADINGS: [BrMeaning, string[]][] = [
  ['sl', ['sl', 'slno', 'sno', 'srno', 'sr', 'sn', 'sino', 'serial', 'serialno', 'lineno']],
  ['name', ['description', 'descriptionofgoods', 'descriptionofgoodsservices', 'descriptionofgoodsandservices', 'particulars', 'item', 'items', 'itemname', 'itemdescription', 'itemdetails',
            'product', 'products', 'productname', 'productdescription', 'goods', 'name', 'commodity', 'material', 'nameofitem', 'nameofproduct', 'nameofgoods', 'details', 'articles', 'article']],
  ['code', ['code', 'itemcode', 'productcode', 'partno', 'sku', 'artno', 'pcode', 'itemno']],
  ['barcode', ['barcode', 'ean', 'eancode', 'upc', 'gtin']],
  ['hsn', ['hsn', 'hsnsac', 'hsncode', 'sac', 'hsnsaccode', 'hsnno']],
  ['qty', ['qty', 'quantity', 'qnty', 'billedqty', 'billqty', 'qtys', 'quan']],
  ['free', ['free', 'freeqty', 'schqty', 'bonus', 'freeqnty', 'schemeqty', 'foc']],
  ['unit', ['unit', 'units', 'uom', 'per', 'um', 'pack']],
  ['mrp', ['mrp', 'maxretailprice']],
  ['rate', ['rate', 'price', 'unitprice', 'unitrate', 'basicrate', 'prate', 'rateperunit', 'ratermrp', 'purrate']],
  ['disc', ['disc', 'discount', 'dis', 'discper', 'discpct', 'discpercent', 'tradedisc', 'td', 'cd', 'dispct', 'discountpercent']],
  ['gst', ['gst', 'tax', 'gstrate', 'taxrate', 'gstper', 'taxper', 'taxpct', 'gstpct', 'igst', 'gstpercent', 'taxpercent', 'vat']],
  ['batch', ['batch', 'batchno', 'lot', 'lotno', 'batchnumber']],
  ['expiry', ['exp', 'expiry', 'expdt', 'expdate', 'expirydate', 'bestbefore', 'expy', 'usebefore']],
  ['amount', ['amount', 'amt', 'netamt', 'netamount', 'value', 'total', 'taxablevalue', 'taxableamount', 'taxableamt', 'taxable', 'linetotal', 'grossamount', 'grossamt', 'netvalue',
              'totalamount', 'totalamt', 'totalvalue', 'amountrs', 'amountinr']],
  ['other', ['cgst', 'sgst', 'utgst', 'cess', 'taxamt', 'gstamt', 'taxamount', 'gstamount', 'discamt', 'discamount', 'discountamount', 'weight', 'mfg', 'mfgdate', 'mfgdt', 'cgstamt', 'sgstamt', 'igstamt',
             'pkg', 'packing', 'size', 'brand', 'remarks']],
];
const HEADING_OF = new Map<string, BrMeaning>(HEADINGS.flatMap(([m, words]) => words.map((w) => [w, m] as [string, BrMeaning])));

function headingMeaning(key: string, fuzzy: boolean): BrMeaning | null {
  const exact = HEADING_OF.get(key);
  if (exact) return exact;
  if (!fuzzy || key.length < 5) return null;
  for (const [want, m] of HEADING_OF) if (want.length >= 5 && nearWord(key, want, true)) return m;
  return null;
}

export interface BrHeadCol { meaning: BrMeaning | null; text: string; x0: number; x1: number; pct: boolean;
  /** "Unit Price" / "Unit Rate" of two words: the two of them, for splitUnitPrice */ pair?: [BrHeadCol, BrHeadCol] }

// ── "Price/ Unit": one heading or two columns ────────────────────────────
const nearAny = (key: string, words: string[], fuzzy: boolean): boolean => words.some((w) => nearWord(key, w, fuzzy));
const isUnitHead = (t: string, fuzzy: boolean): boolean => nearAny(brKey(t), ['unit', 'units'], fuzzy);
const endsInPrice = (t: string, fuzzy: boolean): boolean => {
  const words = t.split(/[^A-Za-z0-9]+/).filter((w) => w && !/^[li1]$/i.test(w));          // a slash read as a letter is no word
  return words.length > 0 && nearAny(brKey(words[words.length - 1]), ['price', 'rate'], fuzzy);
};
/** "Price/Unit", "RateUnit", "PricelUnit" (the slash read as a letter) printed as one word: where its Unit part starts (0..1), else null. */
function gluedPriceUnit(t: string, fuzzy: boolean): number | null {
  const m = /^\W*(?:price|rate)([^a-z0-9]*|[li1])units?\W*$/i.exec(t);
  if (m && (fuzzy || !/[li1]/i.test(m[1]))) return t.toLowerCase().lastIndexOf('unit') / t.length;
  const slash = t.search(/[/\\]/);                                                          // "Prlce/Unlt": either side read with a slip
  return slash > 0 && endsInPrice(t.slice(0, slash), fuzzy) && isUnitHead(t.slice(slash + 1), fuzzy) ? (slash + 1) / t.length : null;
}

/** The columns a row of words names, left to right; unknown words stay as columns with no meaning. "Price/ Unit" is named as two here: see joinPriceUnit. */
export function readHeadRow(row: BrRow, fuzzy: boolean): BrHeadCol[] {
  const toks = row.toks, keys = toks.map((t) => brKey(t.t));
  const cols: BrHeadCol[] = [];
  let i = 0;
  while (i < toks.length) {
    const t = toks[i];
    if (keys[i] === '') {
      if (t.t.includes('#') && !cols.length) cols.push({ meaning: 'sl', text: t.t, x0: t.x0, x1: t.x1, pct: false });
      else if (cols.length && t.x0 - cols[cols.length - 1].x1 < row.h * 1.5) { const c = cols[cols.length - 1]; c.x1 = t.x1; c.text += ` ${t.t}`; if (t.t.includes('%')) c.pct = true; }
      i++;
      continue;
    }
    const cut = gluedPriceUnit(t.t, fuzzy);
    if (cut !== null) {
      const x = t.x0 + (t.x1 - t.x0) * cut, at = Math.round(t.t.length * cut);
      cols.push({ meaning: 'rate', text: t.t.slice(0, at), x0: t.x0, x1: x, pct: false }, { meaning: 'unit', text: t.t.slice(at), x0: x, x1: t.x1, pct: false });
      i++;
      continue;
    }
    let hit: { len: number; meaning: BrMeaning } | null = null;
    for (let len = Math.min(4, toks.length - i); len >= 1 && !hit; len--) {
      let close = true;
      for (let j = i + 1; j < i + len; j++) if (toks[j].x0 - toks[j - 1].x1 > row.h * 2) close = false;
      if (!close) continue;
      // "Unit" beside "Price/ Unit": the first Unit is a column of its own, not the "Unit Price"
      if (len >= 2 && isUnitHead(t.t, fuzzy) && endsInPrice(toks[i + len - 1].t, fuzzy)) {
        const next = [i + len, i + len + 1].find((j) => toks[j] && isUnitHead(toks[j].t, fuzzy));
        if (next !== undefined && toks.slice(i + len - 1, next + 1).some((x) => /[/\\]/.test(x.t))) continue;
      }
      const phrase = keys.slice(i, i + len).join('');
      let m = headingMeaning(phrase, fuzzy && len === 1);
      if (!m && len === 1 && phrase === 'no' && !cols.length) m = 'sl';
      if (m) hit = { len, meaning: m };
    }
    const len = hit?.len ?? 1;
    const part = toks.slice(i, i + len);
    const last = part[part.length - 1];
    const col: BrHeadCol = { meaning: hit?.meaning ?? null, text: part.map((p) => p.t).join(' '), x0: part[0].x0, x1: last.x1, pct: part.some((p) => p.t.includes('%')) };
    if (len >= 2 && col.meaning === 'rate' && isUnitHead(part[0].t, fuzzy) && endsInPrice(last.t, fuzzy)) {
      col.pair = [{ meaning: 'unit', text: part[0].t, x0: part[0].x0, x1: part[0].x1, pct: false }, { meaning: 'rate', text: last.t, x0: last.x0, x1: last.x1, pct: false }];
    }
    cols.push(col);
    i += len;
  }
  // an unknown word right beside a known heading is part of it ("Item Details", "Rate Rs")
  const out: BrHeadCol[] = [];
  for (const c of cols) {
    const prev = out[out.length - 1];
    if (prev && c.meaning === null && prev.meaning !== null && c.x0 - prev.x1 < row.h * 0.6) { prev.x1 = c.x1; prev.text += ` ${c.text}`; if (c.pct) prev.pct = true; } else out.push(c);
  }
  return out;
}

/** More columns than this do not fit on a printed page (an A4 row holds some 120 letters, a column needs a letter and a gap): no table. */
export const BR_TABLE_COLUMNS = 80;

const headScore = (cols: BrHeadCol[]): number => new Set(cols.map((c) => c.meaning).filter((m) => m && m !== 'other')).size;

/** The head row of a page: the row naming the most kinds of column (3 or more, one of them name / qty / rate / amount). */
export function* findHead(pr: BrPageRows, fromRow = 0): Generator<void, { index: number; cols: BrHeadCol[] } | null> {
  let best: { index: number; cols: BrHeadCol[]; score: number } | null = null;
  for (let i = fromRow; i < pr.rows.length; i++) {
    if (i % 50 === 49) yield;
    const cols = readHeadRow(pr.rows[i], pr.source === 'OCR');
    const score = headScore(cols);
    if (score < 3 || cols.length > BR_TABLE_COLUMNS || !cols.some((c) => c.meaning === 'name' || c.meaning === 'qty' || c.meaning === 'rate' || c.meaning === 'amount')) continue;
    if (!best || score > best.score) best = { index: i, cols, score };
  }
  return best;
}

// ── where the table stops ────────────────────────────────────────────────
const STOP_STRONG = ['taxablevalue', 'taxableamount', 'taxableamt', 'taxable', 'subtotal', 'grosstotal', 'grossamount', 'grandtotal', 'nettotal', 'netamount', 'netamt', 'netpayable', 'totalamount',
  'totalvalue', 'totaltax', 'totalqty', 'totalitems', 'cgst', 'sgst', 'igst', 'utgst', 'roundoff', 'roundedoff', 'rounding', 'amountinwords', 'rupees', 'carriedforward', 'carriedover', 'broughtforward',
  'authorisedsignatory', 'authorizedsignatory', 'bankdetails', 'termsandconditions', 'termsconditions', 'declaration', 'invoicetotal', 'billamount', 'billtotal', 'amountpayable', 'invoicevalue', 'invoiceamount',
  'goodsoncesold', 'eoe', 'totalbeforetax', 'outputcgst', 'outputsgst', 'outputigst', 'amountdue', 'balancedue', 'totaldue', 'inputcgst', 'inputsgst', 'inputigst', 'addcgst', 'addsgst', 'addigst', 'gsttotal', 'taxtotal', 'noofitems'];
const STOP_WEAK = ['total', 'less', 'add', 'discount', 'page', 'bank', 'terms', 'cess', 'freight', 'packing', 'tcs', 'payable', 'note', 'remarks', 'transport', 'cartage', 'loading'];
const CONTINUED = ['continued', 'contd', 'continuedonnextpage', 'continuedonpage', 'cf', 'pto', 'continuednextpage', 'carriedforward', 'carriedover', 'contdonnextpage'];

export type BrStop = 'TOTALS' | 'CONTINUED';

/** Why a row ends the item rows: its kind, and the weak word that ends it (null = a strong label or "continued"). */
function stopOf(row: BrRow, fuzzy: boolean): { kind: BrStop; weak: string | null } | null {
  const keys = row.toks.map((t) => brKey(t.t)).filter((k) => k !== '');
  if (!keys.length) return null;
  const alpha = keys.filter((k) => /[a-z]/.test(k) && !/\d/.test(k)).length;
  const starts = /^\d+$/.test(keys[0]) ? [0] : [0, 1];
  for (const s of starts) {
    for (let len = Math.min(4, keys.length - s); len >= 1; len--) {
      const phrase = keys.slice(s, s + len).join('');
      if (CONTINUED.some((w) => nearWord(phrase, w, fuzzy)) || /^continued/.test(phrase) || /^contd/.test(phrase)) return { kind: 'CONTINUED', weak: null };
      if (STOP_STRONG.some((w) => nearWord(phrase, w, fuzzy))) return { kind: 'TOTALS', weak: null };
      // a weak word ends the table only when little else is on the row ("Total 55,082.00", not "Total Care Shampoo 2 L …")
      if (len === 1 && s === 0 && STOP_WEAK.includes(phrase) && alpha <= 3) return { kind: 'TOTALS', weak: phrase };
    }
  }
  return null;
}

/** Is this row the end of the item rows (a totals label, "continued", the footer)? */
export function stopKind(row: BrRow, fuzzy: boolean): BrStop | null {
  return stopOf(row, fuzzy)?.kind ?? null;
}

/** The weak words that end the general reading but may stand on a line a layout's table takes in below them (a charge-like line). */
const LINE_WEAK = new Set(['freight', 'packing', 'transport', 'cartage', 'loading']);
/**
 * A row of the totals block or the footer: Taxable, CGST, SGST, IGST, Round off, Total, the amount in words, Bank, Terms,
 * "continued" … (every row that ends the item rows, but for a charge-like weak word: LINE_WEAK). Never an item line, also
 * where a layout's table runs on below them (readPageTableByLayout).
 */
export function totalsRow(row: BrRow, fuzzy: boolean): boolean {
  const s = stopOf(row, fuzzy);
  if (s) return !(s.weak && LINE_WEAK.has(s.weak));
  const keys = row.toks.map((t) => brKey(t.t)).filter((k) => k !== '');
  return keys.some((k, i) => k === 'inwords' || k === 'rupees' || (k === 'words' && keys[i - 1] === 'in'));   // "Amount Chargeable (in words)", "INR Rupees …"
}

// ── columns ──────────────────────────────────────────────────────────────
export interface BrCol { meaning: BrMeaning; x0: number; x1: number; head: string | null; pct: boolean; /** named by its heading (false = by what it holds) */ byHead: boolean; /** where its heading stands (x0, x1): a nil "-" may be under the heading only (markMinus) */ under?: [number, number]; /** its edges are the taught layout's, wider than what stands in it */ taught?: boolean }
export interface BrBodyRow { row: BrRow; cells: BrTok[][] }

const JUNK = /^[|_—–\-.:,'‘’"~=*°·•{}[\]()\\/!]+$/;   // a ruled line or a box edge read as a speck
export const UNIT_WORDS = new Set(['PCS', 'PC', 'NOS', 'NO', 'PKT', 'PKTS', 'PAC', 'PACK', 'KG', 'KGS', 'G', 'GM', 'GMS', 'GRM', 'L', 'LTR', 'LTRS', 'LIT', 'ML', 'BOX', 'BOXES', 'BAG', 'BAGS', 'DOZ', 'DZ', 'DZN',
  'BTL', 'BOTTLE', 'CASE', 'CS', 'CASES', 'JAR', 'TIN', 'EA', 'EACH', 'BDL', 'BUNDLE', 'ROLL', 'SET', 'PAIR', 'MTR', 'M', 'UNT', 'UNIT', 'CTN', 'CAR', 'CARTON', 'STRIP', 'TUBE', 'CAN', 'PKG', 'POUCH', 'SACHET', 'QTL', 'TON', 'MT']);
const GST_RATES = new Set([0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40]);
export const isGstRate = (n: number): boolean => GST_RATES.has(n);

const cellText = (toks: BrTok[]): string => toks.map((t) => t.t).join(' ');
/** A figure's words without a unit word printed with it ("25NOS", "1 Nos.", "8,983.05 Nos"): what the arithmetic reads. */
function stripUnit(toks: BrTok[]): BrTok[] {
  if (!toks.length) return toks;
  const out = toks.map((t) => { const g = /^(\d[\d.,]*)([A-Za-z].*)$/.exec(t.t); return g && unitWord(g[2]) ? { ...t, t: g[1] } : t; });
  for (let k = 1; k < out.length; k++) if (/\d/.test(out[k - 1].t) && unitWord(out.slice(k).map((t) => t.t).join(''))) return out.slice(0, k);
  return out;
}
const hasNumber = (toks: BrTok[]): boolean => { if (!toks.length) return false; const r = readNumber(stripUnit(toks).map((t) => t.t)); return r.value !== null || r.alts.length > 0; };
const overlap = (a0: number, a1: number, b0: number, b1: number): number => Math.min(a1, b1) - Math.max(a0, b0);

/** The dash printed between two words of a name ("10 - 50", owner 29-12-2026), a space or so on either side; `next` = the word behind it. On a scan a speck reads as a dash too: only a sure one, at half height. */
function dashInName(row: BrRow, next: BrTok, charW: number): { left: BrTok; dash: BrTok } | null {
  const at = row.toks.indexOf(next), left = row.toks[at - 2], dash = row.toks[at - 1];
  if (at < 2 || !/^[-–—]$/.test(dash.t) || JUNK.test(left.t) || dash.x0 - left.x1 > charW * 2 || next.x0 - dash.x1 > charW * 2) return null;
  return dash.c >= 85 && Math.abs(dash.cy - (left.cy + next.cy) / 2) <= row.h * 0.25 ? { left, dash } : null;
}

interface Seg { x0: number; x1: number; toks: BrTok[] }

/** The runs of words separated by white gaps that go down the whole table. */
function segments(toks: BrTok[], minGap: number): Seg[] {
  const sorted = [...toks].sort((a, b) => a.x0 - b.x0);
  const segs: Seg[] = [];
  for (const t of sorted) {
    const last = segs[segs.length - 1];
    if (last && t.x0 - last.x1 < minGap) { last.x1 = Math.max(last.x1, t.x1); last.toks.push(t); } else segs.push({ x0: t.x0, x1: t.x1, toks: [t] });
  }
  return segs;
}

function share(toks: BrTok[], test: (t: BrTok) => boolean): number { return toks.length ? toks.filter(test).length / toks.length : 0; }
const isNumTok = (t: BrTok): boolean => parseNumber(t.t.replace(/%$/, '')) !== null;

/**
 * The columns of a table from its head and its item rows. `usable` = the words that count for finding gaps
 * (a scan's doubtful specks are left out there, yet still fall into a column afterwards). null = more columns than a page can hold.
 */
export function buildColumns(heads: BrHeadCol[], body: BrRow[], pr: BrPageRows): BrCol[] | null {
  const ocr = pr.source === 'OCR';
  const all = body.flatMap((r) => r.toks).filter((t) => !JUNK.test(t.t));
  const usable = all.filter((t) => !ocr || t.c >= 30);
  const charW = brMedian(usable.filter((t) => t.t.length >= 2).map((t) => (t.x1 - t.x0) / t.t.length)) || pr.charW;
  const segs = segments(usable, charW * 1.0);
  if (segs.length > BR_TABLE_COLUMNS) return null;
  type Draft = { head: BrHeadCol | null; toks: BrTok[] };
  const drafts: Draft[] = heads.map((h) => ({ head: h, toks: [] }));
  const loose: Seg[] = [];
  for (const seg of segs) {
    const over = heads.map((h, i) => ({ i, o: overlap(seg.x0, seg.x1, h.x0, h.x1) })).filter((x) => x.o > 0);
    if (over.length === 1) drafts[over[0].i].toks.push(...seg.toks);
    else if (over.length > 1) {
      // no white gap between two headed columns here: each word goes to the heading it lies under, else the nearer one
      for (const t of seg.toks) {
        const best = over.map((x) => ({ i: x.i, o: overlap(t.x0, t.x1, heads[x.i].x0, heads[x.i].x1), d: Math.abs((t.x0 + t.x1) / 2 - (heads[x.i].x0 + heads[x.i].x1) / 2) }))
          .sort((a, b) => (b.o > 0 ? 1 : 0) - (a.o > 0 ? 1 : 0) || (a.o > 0 && b.o > 0 ? b.o - a.o : a.d - b.d))[0];
        drafts[best.i].toks.push(t);
      }
    } else loose.push(seg);
  }
  const nameIdx = heads.findIndex((h) => h.meaning === 'name');
  const extra: Draft[] = [];
  for (const seg of loose) {
    const numeric = share(seg.toks, isNumTok) >= 0.6;
    const left = heads.map((h, i) => ({ h, i })).filter((x) => x.h.x1 <= seg.x0).pop();
    const right = heads.map((h, i) => ({ h, i })).find((x) => x.h.x0 >= seg.x1);
    if (!numeric && nameIdx >= 0 && left && left.i === nameIdx) { drafts[nameIdx].toks.push(...seg.toks); continue; }   // the name runs on past its heading
    // a narrow heading over a wide column: the nearest heading that has no words of its own yet
    const near = [left, right].filter((x): x is { h: BrHeadCol; i: number } => !!x && drafts[x.i].toks.length === 0)
      .map((x) => ({ i: x.i, d: Math.max(seg.x0 - x.h.x1, x.h.x0 - seg.x1) })).sort((a, b) => a.d - b.d)[0];
    // words parted from the name by its own dash only ("Soap 10 - 50"), on every row that has any here: a column of its own has other rows.
    // A heading close by keeps its figures ("Soap", nil "-", 12 beside Qty): only Unit, or HSN when these are no HSN codes, has no claim to
    // them. And while Qty, Rate or Amount has no words at all, further off too, they may be its: not put in the name
    const nearBy = near && near.d < charW * 6 ? heads[near.i].meaning : undefined;
    const open = (nearBy === undefined || nearBy === 'unit' || (nearBy === 'hsn' && !seg.toks.every((t) => /^(\d{4}|\d{6}|\d{8})$/.test(t.t))))
      && !heads.some((h, i) => (h.meaning === 'qty' || h.meaning === 'rate' || h.meaning === 'amount') && !drafts[i].toks.length);
    const here = new Set(seg.toks), named = new Set(open && nameIdx >= 0 ? drafts[nameIdx].toks : []);
    if (named.size && body.every((r) => { const t = r.toks.find((x) => here.has(x)), d = t && dashInName(r, t, charW); return !t || (!!d && named.has(d.left)); })) { drafts[nameIdx].toks.push(...seg.toks); continue; }
    if (near && near.d < charW * 6) { drafts[near.i].toks.push(...seg.toks); continue; }
    // two digits standing just right of a figure column = its paise, parted by a lost decimal point
    const paise = share(seg.toks, (t) => /^\d{2}$/.test(t.t) || t.t.length === 2) >= 0.7;
    if (paise && left && seg.x0 - Math.max(left.h.x1, ...drafts[left.i].toks.map((t) => t.x1)) < charW * 2.5 && share(drafts[left.i].toks, isNumTok) >= 0.6) { drafts[left.i].toks.push(...seg.toks); continue; }
    if (!numeric && left && left.h.meaning === null && seg.x0 - left.h.x1 < charW * 2) { drafts[left.i].toks.push(...seg.toks); continue; }
    extra.push({ head: null, toks: [...seg.toks] });
  }
  const cols: BrCol[] = [...drafts, ...extra].filter((d) => d.head !== null || d.toks.length)
    .map((d) => {
      const x0 = d.toks.length ? Math.min(...d.toks.map((t) => t.x0)) : d.head!.x0;
      const x1 = d.toks.length ? Math.max(...d.toks.map((t) => t.x1)) : d.head!.x1;
      return { meaning: (d.head?.meaning ?? null) as BrMeaning, x0, x1, head: d.head?.text ?? null, pct: d.head?.pct ?? false, byHead: !!d.head?.meaning, ...(d.head ? { under: [d.head.x0, d.head.x1] as [number, number] } : {}) };
    })
    .sort((a, b) => a.x0 - b.x0);
  // two paise-only columns can also sit under no heading at all: join a headless two-digit column to the figure column on its left
  for (let i = cols.length - 1; i > 0; i--) {
    const c = cols[i], p = cols[i - 1];
    if (c.head !== null || c.x0 - p.x1 > charW * 2.5) continue;
    const mine = all.filter((t) => t.x0 >= c.x0 - 0.01 && t.x1 <= c.x1 + 0.01);
    const theirs = all.filter((t) => t.x0 >= p.x0 - 0.01 && t.x1 <= p.x1 + 0.01);
    if (mine.length && share(mine, (t) => /^\d{2}$/.test(t.t)) >= 0.7 && share(theirs, isNumTok) >= 0.6 && share(theirs, (t) => /\./.test(t.t)) < 0.3) { p.x1 = c.x1; cols.splice(i, 1); }
  }
  return cols;
}

const GLUED_SIGN = /^[%£€¥®©<>@=&?¢§#*~]{1,2}(?=\d)/;     // printed against the figure
/** A figure, also one with a misread rupee sign against it on a scan ("£230.00"). */
const isFigure = (t: BrTok, ocr: boolean): boolean => isNumTok(ocr && GLUED_SIGN.test(t.t) ? { ...t, t: t.t.replace(GLUED_SIGN, '') } : t);

/**
 * "Price/ Unit" (also "Rate/Unit") is ONE heading, the rate, where Price | Unit side by side are two columns. The words of the
 * head alone do not tell: a scan reads the slash as a letter or loses it, and some bills print "100.00 NOS" under "Price/ Unit".
 * What stands under the pair tells:
 *   a unit word, or a second figure, beside the price        → two columns (also under a printed slash: the unit is read)
 *   figures only, and the slash was read                     → one column
 *   figures only, no slash read, and they run under "Unit"   → one column; else the two stay as printed
 */
export function joinPriceUnit(heads: BrHeadCol[], body: BrRow[], pr: BrPageRows): BrHeadCol[] {
  const fuzzy = pr.source === 'OCR';
  const out = heads.map((h) => ({ ...h }));
  for (let k = 0; k < out.length - 1; k++) {
    const price = out[k];
    if (price.meaning !== 'rate' || !endsInPrice(price.text, fuzzy)) continue;
    const u = out[k + 1].meaning === null && /^\W*[li1|/\\]\W*$/i.test(out[k + 1].text) ? k + 2 : k + 1;      // the slash on its own, read as a letter
    const unit = out[u];
    if (!unit || (unit.meaning !== 'unit' && unit.meaning !== null) || !isUnitHead(unit.text, fuzzy) || unit.x0 - price.x1 > pr.medH * 2) continue;
    const slash = /[/\\]/.test(out.slice(k, u + 1).map((h) => h.text).join(' '));
    const mid = (price.x0 + price.x1) / 2;
    let priced = 0, split = 0, under = 0;
    for (const row of body) {
      const toks = row.toks.filter((t) => overlap(t.x0, t.x1, price.x0, unit.x1) > 0 && !JUNK.test(t.t));
      const figures = toks.filter((t) => isFigure(t, fuzzy));
      const word = toks.some((t) => (t.x0 + t.x1) / 2 > mid && !/^(rs|inr)\W*$/i.test(t.t) && (/[A-Za-z]{2}/.test(t.t) || (!fuzzy && unitWord(t.t) !== null)));
      if (!figures.length && !word) continue;
      priced++;
      if (word || figures.some((t, i) => i > 0 && t.x0 - figures[i - 1].x1 > pr.medH)) split++;
      if (figures.some((t) => overlap(t.x0, t.x1, unit.x0, unit.x1) > 0)) under++;
    }
    // a scan may read a speck as a word: there 1 row in 5 must show it; PDF text is exact, one is enough
    if (!priced || split >= Math.max(1, fuzzy ? priced * 0.2 : 1) || !(slash || under * 2 > priced)) continue;
    out.splice(k, u - k + 1, { ...price, x1: unit.x1, text: out.slice(k, u + 1).map((h) => h.text).join(' ') });
  }
  return out;
}

/**
 * "Unit Price" / "Unit Rate" is one heading, unless a unit word (or a second figure) stands under "Unit", left of the price:
 * then it is the two columns Unit | Rate printed close together. As in joinPriceUnit the words below tell, not the head.
 */
export function splitUnitPrice(heads: BrHeadCol[], body: BrRow[], pr: BrPageRows): BrHeadCol[] {
  return heads.flatMap((h) => {
    if (!h.pair) return [h];
    const [unit, price] = h.pair;
    let priced = 0, split = 0;
    for (const row of body) {
      const figure = row.toks.filter((t) => isFigure(t, pr.source === 'OCR') && overlap(t.x0, t.x1, h.x0, h.x1) > 0).pop();
      if (!figure) continue;
      priced++;
      // only a known unit word tells here: the letters a scan makes of the rupee sign stand in the same place
      if (row.toks.some((t, at) => t.x1 <= figure.x0 && !runsOn(row.toks, at, pr.medH) && overlap(t.x0, t.x1, unit.x0, unit.x1) > 0 && (unitWord(t.t) !== null || (isNumTok(t) && figure.x0 - t.x1 > pr.medH)))) split++;
    }
    // "Unit Price" is the common heading: most rows must show a unit, one word of a long name under "Unit" is none
    return split && split * 2 > priced ? [unit, { ...price, meaning: h.meaning }] : [h];
  });
}

/** The columns whose figures are money, or may be (no heading read, a column we do not return). */
const MAYBE_MONEY = new Set<BrMeaning | null>(['rate', 'mrp', 'amount', 'other', null]);
const MONEY = new Set<BrMeaning | null>(['rate', 'mrp', 'amount']);
const PAISE = /^\d[\d,]*[.,]\d{2}$/;
/** What a scan makes of a rupee sign: one or two signs that are no digit, minus, plus, bracket, point, comma or ruled line ("%", "£", "®"). */
const SIGN = /^(?=.*[^A-Za-z])[^\d\s()[\]{}+\-–—−.,:;'"`‘’₹|_\\/]{1,2}$/;
const MINUS = /^[-–—−(]+$/;

/** Does the word run on from text on its left ("Lace roll @ 12.50", "Soap 100 G")? A unit word or a figure alone is no text. */
function runsOn(toks: BrTok[], at: number, reach: number): boolean {
  for (let k = at; k > 0 && toks[k].x0 - toks[k - 1].x1 <= reach; k--) if (/[A-Za-z]{2}/.test(toks[k - 1].t) && unitWord(toks[k - 1].t) === null) return true;
  return false;
}

/**
 * The rupee sign a scan misread ("% 350.00", "£230.00", "X 70.00") put right in the money columns of the item rows: every figure
 * there would else be lost. PDF text is left as it is. A lone letter counts only where the same column shows the sign on two more
 * rows; a "%" that belongs to the figure on its left ("5 % 100.00") and a sign within text ("roll @ 12.50") stay.
 * The word as read is kept (BrTok.was): whether the figure may be shown as sure is signsUnproven's to say.
 */
export function readRupeeSigns(rows: BrRow[], cols: { meaning: BrMeaning | null; x0: number; x1: number }[], pr: BrPageRows): BrRow[] {
  if (pr.source !== 'OCR') return rows;
  const colsOver = (t: BrTok) => cols.filter((c) => overlap(t.x0, t.x1, c.x0, c.x1) > 0);
  const money = (t: BrTok): boolean => {
    const over = colsOver(t);
    return PAISE.test(t.t) ? over.every((c) => MAYBE_MONEY.has(c.meaning)) : isNumTok(t) && over.length > 0 && over.every((c) => MONEY.has(c.meaning));
  };
  const signs: { row: number; at: number; fig: BrTok; sure: boolean }[] = [];
  const out = rows.map((r) => ({ ...r, toks: r.toks.map((t, at) => {
    const g = GLUED_SIGN.exec(t.t), left = r.toks[at - 1];
    if (!g || runsOn(r.toks, at, pr.medH)) return t;
    if (left && t.x0 - left.x1 <= pr.medH * 1.5 && (MINUS.test(left.t) || SIGN.test(left.t) || left.t === '₹')) return t;      // "- £50.00", "₹ =50.00": may be a negative, left unread
    const bare = { ...t, t: t.t.slice(g[0].length) };
    return money(bare) ? { ...t, t: `₹${bare.t}`, was: [t] } : t;
  }) }));
  out.forEach((r, row) => r.toks.forEach((t, at) => {
    const fig = r.toks[at + 1], left = r.toks[at - 1];
    const sure = SIGN.test(t.t), letter = /^[A-Za-z]$/.test(t.t) && unitWord(t.t) === null;
    if (!fig || (!sure && !letter) || !money(fig)) return;
    const gap = fig.x0 - t.x1;
    if (gap > pr.medH * 1.5 || colsOver(t).some((c) => !MAYBE_MONEY.has(c.meaning)) || runsOn(r.toks, at, pr.medH)) return;
    if (left && /\d$/.test(left.t) && t.x0 - left.x1 <= Math.max(gap, pr.medH * 0.5)) return;       // it belongs to the figure on its left
    // "- £ 50.00": may be a negative, left unread. A sign that counts as a speck elsewhere ("- = 50.00") is taken, to be marked unsure
    if (left && MINUS.test(left.t) && t.x0 - left.x1 <= pr.medH * 1.5 && !JUNK.test(t.t)) return;
    signs.push({ row, at, fig, sure });
  }));
  const gone = new Set<BrTok>();
  for (const s of signs) {
    if (!s.sure && signs.filter((o) => o.sure && o.row !== s.row && overlap(o.fig.x0, o.fig.x1, s.fig.x0, s.fig.x1) > 0).length < 2) continue;
    const toks = out[s.row].toks, t = toks[s.at], left = toks[s.at - 1];
    const signDoubt = !!left && t.x0 - left.x1 <= pr.medH * 1.5 && (MINUS.test(left.t) || SIGN.test(left.t) || left.t === '₹');
    // sign and figure are one word from here on: the sign's doubt cannot fall into another column
    toks[s.at + 1] = { ...s.fig, t: `₹${s.fig.t}`, box: unionBox([t, s.fig])!, was: [t, s.fig], ...(signDoubt ? { signDoubt } : {}) };
    gone.add(t);
  }
  return out.map((row) => ({ ...row, toks: row.toks.filter((t) => !gone.has(t)) }));
}

/** Outside the money columns every word goes back to what was read: a name never changes. */
export function keepWords(cols: BrCol[], rows: BrBodyRow[]): BrBodyRow[] {
  return rows.map((r) => ({ ...r, cells: r.cells.map((cell, i) => (MONEY.has(cols[i].meaning) || !cell.some((t) => t.was) ? cell : cell.flatMap((t) => t.was ?? [t]).filter((t) => !JUNK.test(t.t)))) }));
}

const spanOf = (toks: BrTok[]): [number, number] | undefined => (toks.length ? [Math.min(...toks.map((t) => t.x0)), Math.max(...toks.map((t) => t.x1))] : undefined);
/** The columns whose figures a minus can stand before. */
const MINUS_COLS = new Set<BrMeaning | null>(['qty', 'free', 'mrp', 'rate', 'amount']);
/**
 * A minus printed apart before a figure ("- 50.00") is dropped as a speck by fillRows, and the figure reads as plus: it is noted on the
 * figure (BrTok.minus), for checkMinus to judge. How far it stands does not matter (accounting print: "-          50.00"), only whose it is.
 * Another column's: one under the heading of a column that is empty on this row, or in line with that column's figures, is a nil; one by
 * the word on its left goes with that word (the end of a name), but after a figure of another column (a rate, a GST %) it is no part of that one.
 */
export function markMinus(cols: BrCol[], rows: BrBodyRow[], pr: BrPageRows): BrBodyRow[] {
  // where a column's nils stand: under its heading, and in line with its figures; a taught column's own edges run on into the white beside it
  const spans: [number, number][][] = [];
  const nilSpans = (i: number): [number, number][] => (spans[i] ??= [cols[i].under, cols[i].taught ? spanOf(rows.flatMap((r) => r.cells[i])) : [cols[i].x0, cols[i].x1]].filter((s): s is [number, number] => !!s));
  return rows.map((r) => ({ ...r, cells: r.cells.map((cell, c) => {
    if (!MINUS_COLS.has(cols[c].meaning)) return cell;
    const k = cell.findIndex((t) => /\d/.test(t.t));
    const fig = cell[k];
    if (!fig || cell.slice(0, k).some((t) => /[A-Za-z0-9]/.test(t.t) && !/^(rs\.?|inr)$/i.test(t.t))) return cell;
    const own = fig.was ?? [fig], at = r.row.toks.findIndex((t) => t === own[own.length - 1] || (t.box === fig.box && t.x0 === fig.x0));
    const d = at > 0 ? dashBefore(r.row.toks, at, pr.charW, own) : null;
    if (!d) return cell;
    if (!(overlap(d.dash.x0, d.dash.x1, cols[c].x0, cols[c].x1) > 0)) {
      if (cols.some((_, i) => i !== c && r.cells[i].length === 0 && nilSpans(i).some(([x0, x1]) => overlap(d.dash.x0, d.dash.x1, x0, x1) > -pr.charW))) { if (d.gap > pr.charW * 1.5) return cell; }
      else {
        const before = cols.map((_, i) => i).filter((i) => i !== c && r.cells[i].some((t) => t.x0 < d.dash.x0)).pop();
        const owner = before === undefined ? null : cols[before].meaning;
        if ((owner === null || owner === 'name') && dashOfLeft(d, pr.charW)) return cell;
      }
    }
    return cell.map((t) => (t === fig ? { ...t, minus: d.dash } : t));
  }) }));
}

/** Signs that are a rupee sign and nothing else: no scan makes them of a minus or a digit. */
const RUPEE_ONLY = /^[%£€¥®©@¢]{1,2}$/;
/** Letters no digit is read as (Z = 2, S = 5, O = 0 … are not among them). */
const NO_DIGIT = /^[ACEFHJKMNPRTUVWXY]$/i;

/**
 * The money figures whose misread sign may as well be a minus or a lost digit ("=50.00" for -50.00, "&50.00" for 850.00): not to
 * be shown as sure, also where qty x rate = amount (a return line prints a positive qty and rate). Sure is only a sign that
 * can be nothing but a rupee sign ("%", "£", "®", a lone "X"), and only where the whole bill shows that this column prints one:
 * at least 3 figures, 2 in 3 of them with a sign, 1 in 5 (and 2) with one that can be nothing else. "=" is never sure here,
 * however common: the one that was a minus looks the same.
 */
export function signsUnproven(cells: { key: BrMeaning; toks: BrTok[] }[]): boolean[] {
  const signOf = (toks: BrTok[]) => toks.find((t) => t.was || t.t === '₹' || /^₹\d/.test(t.t));
  const wordOf = (t: BrTok) => (!t.was ? '₹' : t.was[0].t.replace(/\d.*$/, ''));
  const proven = new Set([...MONEY].filter((key) => {
    const mine = cells.filter((c) => c.key === key && c.toks.some((t) => /\d/.test(t.t)));
    const words = mine.map((c) => signOf(c.toks)).filter((t): t is BrTok => !!t).map(wordOf);
    return mine.length >= 3 && words.length * 3 >= mine.length * 2 && words.filter((w) => w === '₹' || RUPEE_ONLY.test(w)).length >= Math.max(2, mine.length / 5);
  }));
  return cells.map(({ key, toks }) => toks.some((t) => !!t.was && (!!t.signDoubt || !proven.has(key) || !(RUPEE_ONLY.test(wordOf(t)) || NO_DIGIT.test(wordOf(t))))));
}

/** The item rows with their words in the columns, the rupee signs put right; each row stays the page's own row. */
const fillBody = (cols: BrCol[], body: BrRow[], pr: BrPageRows): BrBodyRow[] => markMinus(cols, keepWords(cols, fillRows(cols, readRupeeSigns(body, cols, pr))).map((r, i) => ({ ...r, row: body[i] })), pr);

/** Each word of each row into its column: the column it overlaps most, else the nearest. */
export function fillRows(cols: BrCol[], body: BrRow[]): BrBodyRow[] {
  return body.map((row) => {
    const cells: BrTok[][] = cols.map(() => []);
    for (const t of row.toks) {
      if (JUNK.test(t.t)) continue;
      let best = -1, bestO = 0, near = -1, nearD = Infinity;
      cols.forEach((c, i) => {
        const o = overlap(t.x0, t.x1, c.x0, c.x1);
        if (o > bestO) { bestO = o; best = i; }
        const d = Math.max(c.x0 - t.x1, t.x0 - c.x1, 0);
        if (d < nearD) { nearD = d; near = i; }
      });
      const i = best >= 0 ? best : near;
      if (i >= 0) cells[i].push(t);
    }
    return { row, cells };
  });
}

const D = (v: number) => new Prisma.Decimal(v);
/** qty x rate, less disc %, is the amount (to the paisa; a discount or tax may round a few paise). Also true when the amount carries the tax. */
export function lineAdds(qty: number, rate: number, amount: number, discPct: number | null, gstPct: number | null): boolean {
  // plain numbers settle what is clearly in or out; the exact figures decide wherever rounding could matter
  const near = qty * rate * (1 - (discPct ?? 0) / 100), far = (net: number, tol: number): boolean | null => {
    const off = Math.abs(net - amount), err = 1e-9 + 1e-12 * (Math.abs(net) + Math.abs(amount));
    return off > tol + err ? false : off < tol - err ? true : null;
  };
  const plain = far(near, discPct ? 0.05 : 0.011), taxed = gstPct ? far(near * (1 + gstPct / 100), 0.05) : false;
  if (plain === true || taxed === true) return true;
  if (plain === false && taxed === false) return false;
  const gross = D(qty).times(rate);
  const net = discPct ? gross.times(D(100).minus(discPct)).div(100) : gross;
  const tol = discPct ? '0.05' : '0.011';
  if (net.minus(amount).abs().lessThanOrEqualTo(tol)) return true;
  if (gstPct && net.times(D(100).plus(gstPct)).div(100).minus(amount).abs().lessThanOrEqualTo('0.05')) return true;
  return false;
}

const numbersOf = (toks: BrTok[]): number[] => { const r = readNumber(stripUnit(toks).map((t) => t.t)); return r.value !== null ? [r.value] : r.alts.map((a) => a.value); };

/**
 * How many rows satisfy qty x rate = amount, for every choice of one column from each list (a lost decimal point counts when
 * the joined value fits): the count of (qs[i], rs[j], as[k]) stands at [(i * rs.length + j) * as.length + k].
 * Each row's cells are read once and its amounts are looked up by value, so the work grows with the pairs of columns, not with
 * the triples. Plain numbers: this only NAMES columns; every figure is proved exactly afterwards (checkLineArithmetic).
 */
function* addsCounts(rows: BrBodyRow[], qs: number[], rs: number[], as: number[], disc: number, gst: number, rateFirst: boolean): Generator<void, Int32Array> {
  const counts = new Int32Array(qs.length * rs.length * as.length), seen = new Int32Array(counts.length);
  const need = [...new Set([...qs, ...rs, ...as])];
  for (let n = 0; n < rows.length; n++) {
    const row = rows[n];
    if (n % 10 === 9) yield;
    const vals = new Map(need.map((c) => [c, numbersOf(row.cells[c])] as [number, number[]]));
    const amounts = as.flatMap((c, k) => vals.get(c)!.map((v) => ({ v, k, c }))).sort((x, y) => x.v - y.v);
    if (!amounts.length) continue;
    const d = disc >= 0 ? parsePercent(row.cells[disc].map((t) => t.t)) : null;
    const g = gst >= 0 ? parsePercent(row.cells[gst].map((t) => t.t)) : null;
    const mark = (i: number, j: number, sum: number, tol: number) => {
      const slack = tol + 1e-7;
      let lo = 0, hi = amounts.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (amounts[mid].v < sum - slack) lo = mid + 1; else hi = mid; }
      for (; lo < amounts.length && amounts[lo].v <= sum + slack; lo++) {
        const { c, k } = amounts[lo];
        if (c === qs[i] || c === rs[j] || (rateFirst && rs[j] > c)) continue;
        const at = (i * rs.length + j) * as.length + k;
        if (seen[at] !== n + 1) { seen[at] = n + 1; counts[at]++; }
      }
    };
    qs.forEach((q, i) => rs.forEach((r, j) => {
      if (q === r) return;
      for (const qv of vals.get(q)!) for (const rv of vals.get(r)!) {
        if (!(qv > 0 && rv > 0)) continue;
        const net = qv * rv * (1 - (d ?? 0) / 100);
        mark(i, j, net, d ? 0.05 : 0.011);
        if (g) mark(i, j, net * (1 + g / 100), 0.05);
      }
    }));
  }
  return counts;
}

/** Names the columns their headings left unnamed, and drops a meaning the column's content contradicts. */
export function* nameColumns(cols: BrCol[], rows: BrBodyRow[]): Generator<void, void> {
  const filled = (i: number) => rows.map((r) => r.cells[i]).filter((c) => c.length);
  const numericShare = (i: number) => { const f = filled(i); return f.length ? f.filter(hasNumber).length / f.length : 0; };
  const idx = (m: BrMeaning) => cols.findIndex((c) => c.meaning === m);

  // a "GST" / "Tax" column that holds money is the tax amount, not the rate
  cols.forEach((c, i) => {
    if (c.meaning !== 'gst') return;
    const f = filled(i);
    const rates = f.filter((cell) => { const p = parsePercent(cell.map((t) => t.t)); return p !== null && isGstRate(p); }).length;
    if (f.length && rates / f.length < 0.6) c.meaning = 'other';
  });

  // the same meaning twice: the amount is the one the arithmetic fits; else the first keeps it
  for (const m of new Set(cols.map((c) => c.meaning))) {
    if (m === 'other' || m === null) continue;
    const same = cols.map((c, i) => ({ c, i })).filter((x) => x.c.meaning === m);
    if (same.length < 2) continue;
    let keep = same[0].i;
    if (m === 'amount' && idx('qty') >= 0 && idx('rate') >= 0) {
      const counts = yield* addsCounts(rows, [idx('qty')], [idx('rate')], same.map((x) => x.i), idx('disc'), -1, false);
      const scored = same.map((x, k) => ({ i: x.i, n: counts[k] })).sort((a, b) => b.n - a.n);
      if (scored[0].n > 0) keep = scored[0].i;
    }
    for (const x of same) if (x.i !== keep) x.c.meaning = 'other';
  }

  // qty / rate / amount among the unnamed figure columns: the three that satisfy qty x rate = amount on most rows
  const roles: BrMeaning[] = ['qty', 'rate', 'amount'];
  const missing = roles.filter((m) => idx(m) < 0);
  const free = cols.map((c, i) => i).filter((i) => cols[i].meaning === null && numericShare(i) >= 0.6);
  if (missing.length && free.length) {
    const from = (m: BrMeaning) => (missing.includes(m) ? free : [idx(m)]);
    const qs = from('qty'), rs = from('rate'), as = from('amount');
    const counts = yield* addsCounts(rows, qs, rs, as, idx('disc'), idx('gst'), true);
    let best = -1;
    for (let k = 0; k < counts.length; k++) if (counts[k] > (best < 0 ? 0 : counts[best])) best = k;          // the first of the best
    // two rows that multiply out to the paisa are no accident (on a poor photo most rows miss one of the three figures)
    const need = Math.min(2, rows.filter((r) => r.cells.some(hasNumber)).length);
    if (best >= 0 && counts[best] >= Math.max(1, need)) {
      const pair = Math.floor(best / as.length);
      cols[qs[Math.floor(pair / rs.length)]].meaning = 'qty'; cols[rs[pair % rs.length]].meaning = 'rate'; cols[as[best % as.length]].meaning = 'amount';
    }
  }
  if (idx('amount') < 0) {
    // no arithmetic to go by: the amount is the last column of figures with paise
    const cand = cols.map((c, i) => i).filter((i) => cols[i].meaning === null && numericShare(i) >= 0.6).pop();
    if (cand !== undefined) cols[cand].meaning = 'amount';
  }

  // the rest by what they hold
  cols.forEach((c, i) => {
    if (c.meaning !== null) return;
    const f = filled(i);
    if (!f.length) { c.meaning = 'other'; return; }
    const texts = f.map(cellText);
    const frac = (test: (s: string) => boolean) => texts.filter(test).length / texts.length;
    if (frac((s) => UNIT_WORDS.has(s.toUpperCase().replace(/[^A-Z]/g, ''))) >= 0.6 && idx('unit') < 0) c.meaning = 'unit';
    else if (frac((s) => /^(\d{6}|\d{8})$/.test(s)) >= 0.6 && idx('hsn') < 0) c.meaning = 'hsn';
    else if (frac((s) => { const p = parsePercent([s]); return p !== null && isGstRate(p); }) >= 0.8 && idx('gst') < 0 && (frac((s) => s.includes('%')) > 0 || idx('qty') >= 0)) c.meaning = 'gst';
    else if (frac((s) => /[-/]/.test(s) && parseExpiry(s) !== null) >= 0.6 && idx('expiry') < 0) c.meaning = 'expiry';
    else c.meaning = 'other';
  });
  // the serial numbers: the first column, when it counts 1, 2, 3 …
  if (idx('sl') < 0 && cols.length) {
    const f = filled(0).map(cellText);
    if (cols[0].meaning === 'other' && f.length >= 2 && f.every((s) => /^\d{1,3}\.?$/.test(s)) && f.every((s, k) => k === 0 || parseInt(s, 10) === parseInt(f[k - 1], 10) + 1)) cols[0].meaning = 'sl';
  }
  // no name heading: the column with the most words is the name
  if (idx('name') < 0) {
    const wordy = cols.map((c, i) => ({ i, n: c.meaning === 'other' ? rows.reduce((s, r) => s + r.cells[i].filter((t) => /[A-Za-z]{2}/.test(t.t)).length, 0) : 0 })).sort((a, b) => b.n - a.n)[0];
    if (wordy && wordy.n >= rows.length) cols[wordy.i].meaning = 'name';
  }
}

// ── item lines ───────────────────────────────────────────────────────────
export interface BrRawLine { page: number; rows: BrRow[]; toks: Partial<Record<BrMeaning, BrTok[]>> }

const TAGS: [BrMeaning, string[], (v: string) => boolean][] = [
  ['barcode', ['barcode', 'ean', 'eancode', 'upc', 'gtin'], (v) => /^\d{8,14}$/.test(v)],
  ['hsn', ['hsn', 'hsncode', 'hsnsac', 'sac'], (v) => /^\d{4,8}$/.test(v)],
  ['batch', ['batch', 'batchno', 'lot', 'lotno'], (v) => /[0-9A-Za-z]/.test(v)],
  ['expiry', ['exp', 'expiry', 'expdt', 'expdate'], (v) => parseExpiry(v) !== null],
  ['mrp', ['mrp'], (v) => parseNumber(v) !== null],
  ['code', ['code', 'itemcode', 'sku'], (v) => /[0-9]/.test(v)],
];

/**
 * A line under the item name that names its own values ("Barcode 8901000007183", "Batch: B12 Exp: 05/28"): those values are
 * not part of the name. Only a name-cell row that STARTS with such a label is read this way.
 */
export function splitTagged(cell: BrTok[]): { name: BrTok[]; tagged: [BrMeaning, BrTok[]][] } {
  const tagOf = (t: BrTok) => TAGS.find(([, words]) => words.includes(brKey(t.t)));
  if (cell.length < 2 || !tagOf(cell[0])) return { name: cell, tagged: [] };
  const tagged: [BrMeaning, BrTok[]][] = [];
  let i = 0;
  while (i < cell.length) {
    const tag = tagOf(cell[i]);
    if (!tag) return { name: cell, tagged: [] };           // something else stands here: leave the row as name text
    let j = i + 1;
    while (j < cell.length && brKey(cell[j].t) === '') j++;
    const value = cell[j];
    if (!value || !tag[2](value.t.replace(/^[:#.\-]+/, '').replace(/[,;.]+$/, ''))) return { name: cell, tagged: [] };
    tagged.push([tag[0], [value]]);
    i = j + 1;
  }
  return { name: [], tagged };
}

/** Rows → items. A row with figures is an item; a row with only name words joins the item it stands closer to. */
export function assembleLines(cols: BrCol[], rows: BrBodyRow[], pr: BrPageRows, opts: { headless?: boolean } = {}): BrRawLine[] {
  const ocr = pr.source === 'OCR';
  const at = (m: BrMeaning) => cols.findIndex((c) => c.meaning === m);
  const iName = at('name'), iSl = at('sl'), iCode = at('code'), iAmount = at('amount');
  const figureCols = (['qty', 'rate', 'amount', 'mrp'] as BrMeaning[]).map(at).filter((i) => i >= 0);
  const nameCols = new Set([iName, iSl, iCode].filter((i) => i >= 0));
  type Kind = 'ITEM' | 'NAME' | 'SKIP';
  const kinds: Kind[] = rows.map((r) => {
    const figures = figureCols.filter((i) => hasNumber(r.cells[i])).length;
    const amount = iAmount >= 0 && hasNumber(r.cells[iAmount]);
    const toks = r.cells.flat();
    if (!toks.length) return 'SKIP';
    const conf = toks.reduce((s, t) => s + t.c, 0) / toks.length;
    // an item row: two figures, or (a scan that lost some) one figure with another filled column, or three filled columns beside the name
    const beside = r.cells.filter((c, i) => c.length && !nameCols.has(i)).length;
    if (figures >= 2 || (amount && figureCols.length <= 2) || (figures >= 1 && beside >= 2) || beside >= 3) return ocr && conf < 30 ? 'SKIP' : 'ITEM';
    // a charge printed as a line, a name and its amount only ("Packing & Forwarding Charges  50.00"): an item line of its own
    if (amount && figures === 1 && iName >= 0 && r.cells[iName].filter((t) => /[A-Za-z]{2}/.test(t.t)).length >= 2 && r.cells[iAmount].some((t) => /\d[.,]\d{2}$/.test(t.t))) return ocr && conf < 40 ? 'SKIP' : 'ITEM';
    if (ocr && conf < 40) return 'SKIP';                                   // a ruled line read as letters
    const nameToks = (iName >= 0 ? r.cells[iName].length : 0) + (iCode >= 0 ? r.cells[iCode].length : 0) + (iSl >= 0 ? r.cells[iSl].length : 0);
    return nameToks > 0 && nameToks >= toks.length - 1 ? 'NAME' : 'SKIP';
  });
  const items = rows.map((r, i) => i).filter((i) => kinds[i] === 'ITEM');
  if (!items.length) return [];
  const pitch = items.length >= 2 ? brMedian(items.slice(1).map((i, k) => rows[i].row.y - rows[items[k]].row.y)) : pr.medH * 3;
  const mineOf = new Map<number, number[]>(items.map((i) => [i, [i]]));      // ITEM row → its rows
  const prevItem: (number | undefined)[] = [], nextItem: (number | undefined)[] = [];
  for (let i = 0, last: number | undefined; i < rows.length; i++) { prevItem[i] = last; if (kinds[i] === 'ITEM') last = i; }
  for (let i = rows.length - 1, last: number | undefined; i >= 0; i--) { nextItem[i] = last; if (kinds[i] === 'ITEM') last = i; }
  rows.forEach((r, i) => {
    if (kinds[i] !== 'NAME') return;
    const prev = prevItem[i], next = nextItem[i];
    // rows between the name row and the item must all be name rows of the same item
    const dPrev = prev !== undefined ? r.row.y - rows[prev].row.y : Infinity;
    const dNext = next !== undefined ? rows[next].row.y - r.row.y : Infinity;
    const startsLine = (iSl >= 0 && r.cells[iSl].some((t) => /^\d{1,4}\.?$/.test(t.t))) || (iCode >= 0 && r.cells[iCode].length > 0);
    let to: number | undefined;
    if (startsLine) to = next !== undefined && dNext <= pitch * 1.2 ? next : undefined;
    else if (prev === undefined) to = next !== undefined && dNext <= pitch * (opts.headless ? 0.9 : 1.2) ? next : undefined;
    else if (next === undefined) to = dPrev <= pitch * 0.9 ? prev : undefined;
    else if (dPrev <= dNext * 0.8) to = prev;
    else if (dNext <= dPrev * 0.8) to = next;
    else to = iSl >= 0 && rows[next].cells[iSl].length > 0 ? prev : iName >= 0 && rows[next].cells[iName].length === 0 ? next : prev;
    if (to !== undefined) mineOf.get(to)!.push(i);
  });
  return items.map((it) => {
    const mine = mineOf.get(it)!.sort((a, b) => a - b);
    const toks: Partial<Record<BrMeaning, BrTok[]>> = {};
    for (const i of mine) cols.forEach((c, k) => {
      if (c.meaning === 'other' || !rows[i].cells[k].length) return;
      if (c.meaning !== 'name') { (toks[c.meaning] ??= []).push(...rows[i].cells[k]); return; }
      const { name, tagged } = splitTagged(rows[i].cells[k]);
      if (name.length) (toks.name ??= []).push(...name.flatMap((t, n) => { const d = n > 0 ? dashInName(rows[i].row, t, pr.charW) : null; return d && d.left === name[n - 1] ? [d.dash, t] : [t]; }));
      for (const [m, v] of tagged) if (!toks[m]?.length && at(m) < 0) toks[m] = v; else (toks.name ??= []).push(...v);
    });
    return { page: pr.page, rows: mine.map((i) => rows[i].row), toks };
  });
}

/** A unit word as a photo reads it: "NOS’", "NO.", "Nos.", "NOS),", "NO: S/" → NOS / NO; null when it is no unit. */
export function unitWord(text: string): string | null {
  const w = text.toUpperCase().replace(/[^A-Z]/g, '');
  return w && UNIT_WORDS.has(w) ? w : null;
}

/**
 * A quantity printed with its unit in the Qty column ("25NOS", "1NO.", "15 NOS’"): the figure is the quantity and the word goes to
 * the unit (when the line has none of its own). Only a known unit word is split off; anything else stays as read.
 */
export function splitQtyUnit(line: BrRawLine): boolean {
  const q = line.toks.qty;
  if (!q?.length) return false;
  const at = q.findIndex((t) => /^\d/.test(t.t));
  if (at < 0) return false;
  const t = q[at];
  const glued = /^(\d+(?:[.,]\d+)?)([A-Za-z].*)$/.exec(t.t);
  let qty: BrTok[], unit: BrTok[];
  if (glued && unitWord(glued[2])) { qty = [...q.slice(0, at), { ...t, t: glued[1] }]; unit = [{ ...t, t: unitWord(glued[2])! }, ...q.slice(at + 1)]; }
  else if (at < q.length - 1 && unitWord(q.slice(at + 1).map((u) => u.t).join(''))) { qty = q.slice(0, at + 1); unit = q.slice(at + 1); }
  else return false;
  unit = [{ ...unit[0], t: unitWord(unit.map((u) => u.t).join('')) ?? unit[0].t }];   // the unit word as the list has it
  line.toks.qty = qty;
  if (!line.toks.unit?.length) line.toks.unit = unit;
  return true;
}

// ── one page ─────────────────────────────────────────────────────────────
export interface BrPageTable { page: number; headIndex: number; cols: BrCol[]; lines: BrRawLine[]; stop: BrStop | null; stopIndex: number; bodyRows: BrRow[]; headRow: BrRow | null }

/** The rows from `from` down to the row that ends the table. */
function* bodyOf(pr: BrPageRows, from: number): Generator<void, { body: BrRow[]; stop: BrStop | null; stopIndex: number }> {
  const fuzzy = pr.source === 'OCR';
  for (let i = from; i < pr.rows.length; i++) {
    if (i % 50 === 49) yield;
    const s = stopKind(pr.rows[i], fuzzy);
    if (s) return { body: pr.rows.slice(from, i), stop: s, stopIndex: i };
  }
  return { body: pr.rows.slice(from), stop: null, stopIndex: pr.rows.length };
}

const INCL_TAX = /incl|inclusive|tax/i;
/** Words a head's second printed row is made of ("Sl / No.", "Rate / (Incl. of Tax)", "Description of / Goods and Services"). */
const HEAD_MORE = new Set(['no', 'nos', 'of', 'incl', 'inclusive', 'including', 'excl', 'exclusive', 'tax', 'taxes', 'goods', 'and', 'services', 'service', 'value', 'rs', 'inr',
  'rupees', 'per', 'unit', 'units', 'amount', 'amt', 'rate', 'qty', 'gst', 'percent', 'pct', 'code', 'paise', 'ps', 'mrp', 'price', 'details', 'name', 'description', 'hsn', 'sac', 'hsnsac', 'disc', 'rateunit', 'priceunit']);

/**
 * The head printed over two rows: the row(s) right under it that hold no figure and are made of head words join the head (their
 * words go to the column they stand under) and are never an item line. Then, of two Rate columns, the one "incl. of tax" is not
 * the rate (a bill with only such a column keeps it as its rate).
 */
export function headMore(pr: BrPageRows, head: { index: number; cols: BrHeadCol[] }): { next: number; cols: BrHeadCol[] } {
  const cols = head.cols.map((c) => ({ ...c }));
  let next = head.index + 1, lastY = pr.rows[head.index].y;
  for (let k = 0; k < 3 && next < pr.rows.length; k++) {
    const row = pr.rows[next];
    const toks = row.toks.filter((t) => !JUNK.test(t.t));
    if (row.y - lastY > Math.max(pr.medH, row.h) * 2.4) break;
    if (!toks.length) { next++; continue; }                                    // a ruled line read as a speck
    const keys = toks.map((t) => brKey(t.t)).filter((key) => key !== '');
    if (toks.some((t) => /\d/.test(t.t)) || !keys.some((key) => HEAD_MORE.has(key) || HEADING_OF.has(key)) || stopKind(row, pr.source === 'OCR')) break;
    for (const t of toks) {
      const c = cols.map((col) => ({ col, o: overlap(t.x0, t.x1, col.x0, col.x1) })).filter((x) => x.o > 0).sort((a, b) => b.o - a.o)[0]?.col;
      if (c) c.text += ` ${t.t}`;
    }
    lastY = row.y;
    next++;
  }
  const rates = cols.filter((c) => c.meaning === 'rate');
  for (const c of rates) {
    if (!INCL_TAX.test(c.text)) continue;
    if (rates.some((r) => r !== c && !INCL_TAX.test(r.text))) c.meaning = 'other';
    else if (cols.some((o) => o.meaning === null && o.x0 > c.x1)) c.meaning = null;   // a Rate beside it whose heading was misread: the arithmetic tells
  }
  return { next, cols };
}

/** The table of a page by the general reading. `carry` = the columns of the page before, for a page that repeats no head. */
export function* readPageTable(pr: BrPageRows, carry: BrCol[] | null): Generator<void, BrPageTable | null> {
  const found = yield* findHead(pr);
  yield;
  if (found) {
    const more = headMore(pr, found);
    const head = { index: found.index, cols: more.cols };
    const { body, stop, stopIndex } = yield* bodyOf(pr, more.next);
    const heads = splitUnitPrice(joinPriceUnit(head.cols, body, pr), body, pr);
    const seen = readRupeeSigns(body, heads, pr);
    const cols = buildColumns(heads, seen, pr);
    if (!cols) return null;
    const filled = fillRows(cols, seen).map((r, i) => ({ ...r, row: body[i] }));             // the page's own rows
    yield;
    yield* nameColumns(cols, filled);
    // the "Rate (Incl. of Tax)" left to the arithmetic, which found no other rate: it is the rate after all
    if (!cols.some((c) => c.meaning === 'rate')) { const back = cols.find((c) => c.head !== null && /^\W*rate/i.test(c.head) && INCL_TAX.test(c.head) && c.meaning === 'other'); if (back) back.meaning = 'rate'; }
    return { page: pr.page, headIndex: head.index, cols, lines: assembleLines(cols, markMinus(cols, keepWords(cols, filled), pr), pr), stop, stopIndex, bodyRows: body, headRow: pr.rows[head.index] };
  }
  if (!carry) return null;
  const { body, stop, stopIndex } = yield* bodyOf(pr, 0);
  const cols = carry.map((c) => ({ ...c }));
  const lines = assembleLines(cols, fillBody(cols, body, pr), pr, { headless: true });
  return lines.length ? { page: pr.page, headIndex: -1, cols, lines, stop, stopIndex, bodyRows: body, headRow: null } : null;
}

/** The table of a page by a given layout: its columns as taught; the head row is found by the layout's head words. */
export function* readPageTableByLayout(pr: BrPageRows, layout: BrLayout): Generator<void, BrPageTable | null> {
  const fuzzy = pr.source === 'OCR';
  const want = layout.headWords.map(brKey).filter((k) => k);
  let headIndex = -1, bestHits = 0;
  if (want.length) {
    for (let i = 0; i < pr.rows.length; i++) {
      if (i % 10 === 9) yield;
      const keys = pr.rows[i].toks.map((t) => brKey(t.t)).filter((k) => k);
      const hits = want.filter((w) => keys.some((k) => nearWord(k, w, fuzzy))).length;
      if (hits > bestHits) { bestHits = hits; headIndex = i; }
    }
    if (bestHits < Math.max(2, Math.ceil(want.length * 0.6))) return null;       // not this layout
  }
  let from: number;
  if (headIndex >= 0) from = headIndex + 1;
  else { const top = layout.table.y0 * pr.height; from = pr.rows.findIndex((r) => r.y >= top); if (from < 0) return null; }
  const { body: toStop, stop, stopIndex } = yield* bodyOf(pr, from);
  const bottom = layout.table.y1 * pr.height;
  const main = headIndex >= 0 || !(bottom > 0) ? toStop : toStop.filter((r) => r.y <= bottom);
  const base: BrCol[] = layout.columns.map((c) => ({ meaning: c.meaning, x0: c.x0 * pr.width, x1: c.x1 * pr.width, head: null, pct: false, byHead: true, taught: true })).sort((a, b) => a.x0 - b.x0);
  if (!base.length) return null;
  // a scan never lies on the glass twice the same way: slide the taught columns sideways to where the words sit best
  let shift = 0;
  if (layout.kind === 'SCAN' || pr.source === 'OCR') {
    const toks = main.flatMap((r) => r.toks).filter((t) => !JUNK.test(t.t));
    const inside = (dx: number) => {
      let n = 0;
      for (const t of toks) for (const c of base) if (t.x0 >= c.x0 + dx - 1 && t.x1 <= c.x1 + dx + 1) { n++; break; }
      return n;
    };
    let best = inside(0);
    const step = pr.charW * 0.5 || 1;
    for (let k = -40; k <= 40; k++) { if (k % 10 === 0) yield; const n = inside(k * step); if (n > best || (n === best && Math.abs(k * step) < Math.abs(shift))) { best = n; shift = k * step; } }
  }
  const headToks = headIndex >= 0 ? pr.rows[headIndex].toks.filter((t) => /[A-Za-z]/.test(t.t)) : [];
  const cols = base.map((c) => {
    const x0 = c.x0 + shift, x1 = c.x1 + shift;
    return { ...c, x0, x1, under: spanOf(headToks.filter((t) => (t.x0 + t.x1) / 2 > x0 && (t.x0 + t.x1) / 2 < x1)) };
  });
  // the layout's table runs on down to its y1, past the row that ends the general reading (owner 28-12, "grow the table": a line
  // printed under the totals, boxed on the Teach as an Item). There a row is a line only when it is no totals row (totalsRow),
  // has a word and a figure in the Amount column; stopIndex stays at the first stop row, so the totals are read as before.
  const amountCol = cols.find((c) => c.meaning === 'amount');
  const inAmount = (t: BrTok) => !!amountCol && /\d/.test(t.t) && (t.x0 + t.x1) / 2 >= amountCol.x0 - pr.charW && (t.x0 + t.x1) / 2 <= amountCol.x1 + pr.charW;
  const past = bottom > 0 && amountCol ? pr.rows.slice(stopIndex).filter((r) => r.y <= bottom && !totalsRow(r, fuzzy) && r.toks.some((t) => /[A-Za-z]{2,}/.test(t.t)) && r.toks.some(inAmount)) : [];
  const body = past.length ? [...main, ...past] : main;
  const lines = assembleLines(cols, fillBody(cols, body, pr), pr);
  return { page: pr.page, headIndex, cols, lines, stop, stopIndex, bodyRows: body, headRow: headIndex >= 0 ? pr.rows[headIndex] : null };
}
