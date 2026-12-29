import type { BrCell, BrEInvoiceQr, BrGstin, BrLayoutSpot, BrState } from './bill-read.types';
import { type BrPageRows, type BrRow, type BrTok, dashBefore, dashOfLeft, unionBox } from './bill-read.rows';
import { BR_GSTIN_SHAPE, brKey, editDistance, isValidGstin, nearWord, parseBillDate, parseNumber, readNumber, repairGstin, stripControlChars, type BrNumberRead } from './bill-read.text';

/**
 * OCR "Read bill": the header of a bill (bill no, date, GSTINs, IRN), its totals block and the e-invoice QR.
 * Pure functions, no DB. A value is found by its printed label; a supplier's taught spot (label or box) comes first when given.
 */

/** Below this an OCR word is shown for a look even when it parses. Chosen on the sample scans: see spec/bill-read.samples.spec.ts. */
export const BR_CONF_OK = 85;

/** Digits that nothing proves (HSN, bill no, date, MRP) need a surer read than words do: one digit is as likely as another. */
export const BR_CONF_OK_DIGITS = 90;
/** Where a value was read: PDF text is exact; an OCR word is as sure as its confidence; on a poor OCR page nothing unproven is OK. */
export interface BrSrc { ocr: boolean; poor: boolean }
export const srcOf = (pr: { source: string; poor: boolean } | undefined): BrSrc => ({ ocr: pr?.source === 'OCR', poor: !!pr?.poor });

export function cellOf(toks: BrTok[], value: BrCell['value'], page: number, src: BrSrc, state?: BrState): BrCell {
  const conf = toks.length ? (src.ocr ? Math.round(Math.min(...toks.map((t) => t.c))) : 100) : 0;
  const need = typeof value === 'number' || toks.some((t) => /\d/.test(t.t)) ? BR_CONF_OK_DIGITS : BR_CONF_OK;
  const st: BrState = state ?? (value === null ? 'LOOK' : !src.ocr || (!src.poor && conf >= need) ? 'OK' : 'LOOK');
  return { value, raw: toks.map((t) => t.t).join(' '), page: toks[0]?.page ?? page, box: unionBox(toks), conf, state: st };
}
export const emptyCell = (page: number, state: BrState = 'OK'): BrCell => ({ value: null, raw: '', page, box: null, conf: 0, state });

/** A token's label key: "Inv#" → "invno", "#" → "no", "No." → "no". */
export const labelKey = (t: string): string => brKey(t) + (t.includes('#') ? 'no' : '');

/** A label found on a row: its words are row.toks[from .. to - 1] (a "&" or ":" between them included). */
export interface LabelHit { row: BrRow; from: number; to: number }

/** Every place a label (one of the word sequences) stands on the rows; `notAfter` = a word before it that makes it another label ("Due Date"). */
export function findLabels(rows: BrRow[], sequences: string[][], fuzzy: boolean, notAfter: string[] = []): LabelHit[] {
  const hits: LabelHit[] = [];
  for (const row of rows) {
    const keys = row.toks.map((t) => labelKey(t.t));
    for (let i = 0; i < keys.length; i++) {
      for (const seq of sequences) {
        let j = i, ok = true;
        for (const want of seq) {
          while (j < keys.length && keys[j] === '') j++;
          if (j >= keys.length || !nearWord(keys[j], want, fuzzy)) { ok = false; break; }
          j++;
        }
        if (!ok) continue;
        // "Due Date"; and two words back: "Ack No. Date", "Buyer's Order No. Dated", "Delivery Note Date" are other labels
        const before = keys.slice(0, i).filter((k) => k !== '').slice(-2);
        const last = before[before.length - 1];
        if (last && before.some((k) => notAfter.includes(k)) && (notAfter.includes(last) || ['no', 'note', 'ref'].includes(last))) continue;
        hits.push({ row, from: i, to: j });
        break;
      }
    }
  }
  return hits;
}

const BILL_NO_LABELS: string[][] = [['invoice', 'no'], ['invoice', 'number'], ['inv', 'no'], ['bill', 'no'], ['bill', 'number'], ['invoiceno'], ['invno'], ['billno'], ['invoiceno'],
  ['voucher', 'no'], ['memo', 'no'], ['doc', 'no'], ['document', 'no'], ['docno'], ['ref', 'no'], ['invoice', 'num']];
const DATE_LABELS_STRONG: string[][] = [['invoice', 'date'], ['bill', 'date'], ['inv', 'date'], ['invoicedate'], ['billdate'], ['invdate'], ['date', 'of', 'invoice'], ['doc', 'date'], ['invoice', 'dt'], ['bill', 'dt']];
const DATE_LABELS: string[][] = [['date'], ['dated'], ['dt']];
const NOT_BILL_DATE = ['due', 'ack', 'exp', 'expiry', 'delivery', 'order', 'po', 'lr', 'challan', 'dc', 'eway', 'ewb', 'mfg', 'supply', 'irn', 'print', 'payment', 'pay', 'grn', 'despatch', 'dispatch', 'so'];
const NEXT_LABEL = new Set(['date', 'dated', 'dt', 'gstin', 'gst', 'state', 'pan', 'phone', 'ph', 'mobile', 'time', 'page', 'po', 'order', 'due', 'eway', 'place', 'invoice', 'bill']);

/** The words that follow a label on its row, up to the next label. */
function afterLabel(hit: LabelHit): BrTok[] {
  const out: BrTok[] = [];
  for (let i = hit.to; i < hit.row.toks.length; i++) {
    const t = hit.row.toks[i];
    const k = labelKey(t.t);
    if (k === '') continue;                       // ":" "-"
    if (NEXT_LABEL.has(k) || NEXT_LABEL.has(k.replace(/no$/, ''))) break;
    out.push(t);
  }
  return out;
}

/** The width of one printed letter, from a label's own words. */
function letterW(toks: BrTok[]): number {
  const n = toks.reduce((s, t) => s + t.t.length, 0);
  return n ? Math.max(1e-6, toks.reduce((s, t) => s + (t.x1 - t.x0), 0) / n) : 1;
}

/**
 * A boxed header (Tally's "Invoice No. | Dated", values in the box UNDER them) prints a value under its label: the words of
 * the first row below (at most 3 rows down, within 3.5 row heights) that start under the label, up to the next label of the
 * label's row. A row whose words there hold no digit is another box's label: the search ends at it.
 */
function underLabel(rows: BrRow[], hit: LabelHit): BrTok[] {
  const i = rows.indexOf(hit.row);
  const label = hit.row.toks.slice(hit.from, hit.to).filter((t) => labelKey(t.t) !== '');
  if (i < 0 || !label.length) return [];
  const cw = letterW(label);
  const x0 = label[0].x0, labelEnd = label[label.length - 1].x1;
  const next = hit.row.toks.slice(hit.to).find((t) => /[A-Za-z]{3}/.test(t.t) && t.x0 > labelEnd + cw);
  const right = next ? next.x0 - cw * 0.5 : Infinity;
  for (let j = i + 1; j < rows.length && j <= i + 3; j++) {
    const r = rows[j];
    if (r.y - hit.row.y > Math.max(hit.row.h, r.h) * 3.5) break;
    const at = r.toks.findIndex((t) => t.x0 >= x0 - cw * 2 && t.x0 <= x0 + cw * 8 && t.x0 < right && labelKey(t.t) !== '');
    if (at < 0) continue;
    const out = [r.toks[at]];
    for (let k = at + 1; k < r.toks.length && r.toks[k].x0 - out[out.length - 1].x1 < r.h * 0.6 && r.toks[k].x0 < right; k++) out.push(r.toks[k]);
    return /\d/.test(out.map((t) => t.t).join('')) ? out : [];
  }
  return [];
}

/** A value right of its label that is far from it (another box's print, a QR's specks) or barely read: a value under the label wins over it. */
function weakRight(hit: LabelHit, take: BrTok[], ocr: boolean): boolean {
  const label = hit.row.toks.slice(hit.from, hit.to).filter((t) => labelKey(t.t) !== '');
  if (!label.length || !take.length) return true;
  return take[0].x0 - label[label.length - 1].x1 > letterW(label) * 8 || (ocr && Math.min(...take.map((t) => t.c)) < 45);
}

const billNoValue = (toks: BrTok[]): string => toks.map((t) => t.t).join('').replace(/^[:.#]+/, '').replace(/[,;:.]+$/, '');

/** The bill number and the row of its label (the bill date is looked for near it). */
function billNoHit(rows: BrRow[], src: BrSrc, page: number): { cell: BrCell; row: BrRow | null } {
  const ocr = src.ocr;
  for (const hit of findLabels(rows, BILL_NO_LABELS, ocr)) {
    const toks = afterLabel(hit).filter((t) => !/^[:.\-]+$/.test(t.t));
    let take: BrTok[] = [];
    if (toks.length && /[0-9A-Za-z]/.test(toks[0].t)) {
      take = [toks[0]];
      for (let i = 1; i < toks.length && toks[i].x0 - take[take.length - 1].x1 < hit.row.h * 0.25; i++) take.push(toks[i]);
      if (!/\d/.test(billNoValue(take))) take = [];
    }
    if (!take.length || weakRight(hit, take, ocr)) {
      const below = underLabel(rows, hit);
      if (below.length && billNoValue(below)) take = below;
    }
    const value = billNoValue(take);
    if (!value || !/\d/.test(value)) continue;
    return { cell: cellOf(take, value, page, src), row: hit.row };
  }
  return { cell: emptyCell(page, 'ERROR'), row: null };
}

/** The bill number: the word after "Bill No" / "Invoice No" / "Inv. No:" …, with the pieces that touch it; or the word under that label (a boxed header). */
export function findBillNo(rows: BrRow[], src: BrSrc, page: number): BrCell {
  return billNoHit(rows, src, page).cell;
}

function dateFrom(toks: BrTok[]): { value: string; used: BrTok[] } | null {
  for (let n = 1; n <= Math.min(3, toks.length); n++) {
    const part = toks.slice(0, n);
    for (const joiner of [' ', '', '-']) {
      const v = parseBillDate(part.map((t) => t.t.replace(/^[:.]+/, '').replace(/[,;.]+$/, '')).join(joiner));
      if (v) return { value: v, used: part };
    }
  }
  return null;
}

/**
 * The bill date: after "Invoice Date" / "Date" / "Dated" (never "Due Date", "Ack Date" …), or under that label (a boxed header);
 * a bare "Date" / "Dated" nearest the bill no's label first. With no label, the first date above the table, for a look.
 */
export function findBillDate(rows: BrRow[], src: BrSrc, page: number, near: BrRow | null = null): BrCell {
  const ocr = src.ocr;
  for (const labels of [DATE_LABELS_STRONG, DATE_LABELS]) {
    const hits = findLabels(rows, labels, ocr, NOT_BILL_DATE);
    if (near && labels === DATE_LABELS) hits.sort((a, b) => Math.abs(a.row.y - near.y) - Math.abs(b.row.y - near.y));
    for (const hit of hits) {
      const d = dateFrom(afterLabel({ ...hit, to: hit.to }).filter((t) => !/^[:.\-—–]+$/.test(t.t))) ?? dateFrom(underLabel(rows, hit));
      if (d) return cellOf(d.used, d.value, page, src);
    }
  }
  for (const row of rows) for (let i = 0; i < row.toks.length; i++) {
    const d = dateFrom(row.toks.slice(i, i + 3));
    if (d && /\d{4}|\d{2}[-/.]\d{2}[-/.]\d{2}|\d{1,2}[-/. ]?[A-Za-z]{3,9}[-/. ]?\d{2}/.test(d.used.map((t) => t.t).join(' '))) return cellOf(d.used, d.value, page, src, 'LOOK');
  }
  return emptyCell(page, 'ERROR');
}

/** The bill no and the bill date read together: a bare "Dated" is the one beside (or nearest) the bill no's label. */
export function findBillNoAndDate(rows: BrRow[], src: BrSrc, page: number): { billNo: BrCell; billDate: BrCell } {
  const no = billNoHit(rows, src, page);
  return { billNo: no.cell, billDate: findBillDate(rows, src, page, no.row) };
}

/**
 * The value at a taught spot: after its label when the label is on the page (`byLabel`), else the words inside its box.
 * A box alone is a weaker pointer than a printed label: the caller uses it only when the general reading found nothing.
 */
export function readSpot(spot: BrLayoutSpot | null | undefined, pr: BrPageRows): { toks: BrTok[]; byLabel: boolean } | null {
  if (!spot) return null;
  const ocr = pr.source === 'OCR';
  const want = spot.label.split(/\s+/).map(labelKey).filter((k) => k);
  if (want.length) {
    const hit = findLabels(pr.rows, [want], ocr)[0];
    if (hit) { const toks = afterLabel(hit).filter((t) => !/^[:.\-]+$/.test(t.t)); if (toks.length) return { toks, byLabel: true }; }
  }
  if (!(spot.w > 0 && spot.h > 0)) return null;
  const x0 = spot.x * pr.width, x1 = (spot.x + spot.w) * pr.width, y0 = spot.y * pr.height, y1 = (spot.y + spot.h) * pr.height;
  const padX = (x1 - x0) * 0.1, padY = (y1 - y0) * 0.25;
  const toks = pr.rows.flatMap((r) => r.toks).filter((t) => { const cx = (t.x0 + t.x1) / 2; return cx >= x0 - padX && cx <= x1 + padX && t.cy >= y0 - padY && t.cy <= y1 + padY; });
  return toks.length ? { toks: toks.sort((a, b) => a.cy - b.cy || a.x0 - b.x0), byLabel: false } : null;
}

const GSTIN_LABELS = new Set(['gstin', 'gst', 'gstno', 'gstinuin', 'gstn', 'gstinno', 'gstin/uin']);
const BUYER_WORDS = new Set(['to', 'buyer', 'billto', 'shipto', 'consignee', 'customer', 'billedto', 'shippedto', 'party', 'buyers', 'recipient', 'deliverto']);

/** A bill prints a handful of GSTINs; the search ends at this many. */
const GSTINS_MOST = 40;

/**
 * Where the buyer's block starts: "Buyer (Bill to)", "Consignee (Ship to)", "Bill To", "Billed to", "Details of Receiver" …
 * (a heading row; "Buyer's Order No." is not one). The GSTINs printed under it, in its column, are the buyer's.
 */
const BUYER_HEADS = new Set(['buyer', 'consignee', 'receiver', 'billto', 'shipto', 'billedto', 'shippedto', 'soldto', 'deliverto', 'deliveredto']);
export function buyerHeadings(rows: BrRow[]): { x: number; y: number; row: BrRow }[] {
  const out: { x: number; y: number; row: BrRow }[] = [];
  for (const row of rows) {
    const solid = row.toks.map((t) => ({ t, k: brKey(t.t) })).filter((s) => s.k !== '');
    for (let i = 0; i < solid.length; i++) {
      const k = solid[i].k, next = solid[i + 1]?.k ?? '';
      const two = k + next;
      const head = (BUYER_HEADS.has(k) && !(k === 'buyer' && next === 'order')) || (k === 'buyers' && next !== 'order' && next !== 'ref')
        || ['billto', 'shipto', 'billedto', 'shippedto', 'soldto', 'deliverto', 'deliveredto'].includes(two);
      if (head) { out.push({ x: solid[i].t.x0, y: row.y, row }); break; }
    }
  }
  return out;
}

/** A GSTIN printed in two words ("33FVHPS 59903M1ZU"), or broken over two rows by a photo's tilt: the word that goes on with it. */
function gstinRest(rows: BrRow[], ri: number, i: number): BrTok | null {
  const t = rows[ri].toks[i];
  const raw = t.t.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (raw.length < 4 || raw.length > 13 || !/^\d{2}[A-Z]/.test(raw)) return null;
  const cw = letterW([t]);
  const fits = (c: BrTok | undefined) => {
    if (!c) return false;
    const r = c.t.toUpperCase().replace(/[^0-9A-Z]/g, '');
    return r.length >= 2 && raw.length + r.length >= 15 && raw.length + r.length <= 16 && /\d/.test(r);
  };
  const same = rows[ri].toks[i + 1];
  if (fits(same) && same.x0 - t.x1 < cw * 1.5) return same;
  const below = rows[ri + 1];
  if (below && below.y - rows[ri].y < Math.max(rows[ri].h, below.h) * 2.2)
    return below.toks.find((c) => fits(c) && Math.abs(c.x0 - t.x1) < cw * 2) ?? null;
  return null;
}

/**
 * Every GSTIN printed on the rows, in reading order: the first that is not the buyer's is the supplier's.
 * The buyer's: our own GSTIN (also misread by a letter or two), one after a buyer word on its row, or one under a buyer heading.
 */
export function findGstins(rows: BrRow[], ocr: boolean, buyerGstin: string | null): BrGstin[] {
  const out: BrGstin[] = [];
  const buyer = (buyerGstin ?? '').trim().toUpperCase();
  const width = Math.max(1, ...rows.flatMap((r) => r.toks.map((t) => t.x1)));
  const heads = buyerHeadings(rows);
  const used = new Set<BrTok>();
  rows.forEach((row, ri) => {
    if (out.length >= GSTINS_MOST) return;
    const keys = row.toks.map((t) => brKey(t.t));
    row.toks.forEach((t, i) => {
      if (out.length >= GSTINS_MOST || used.has(t)) return;
      let toks = [t];
      let raw = t.t.toUpperCase().replace(/[^0-9A-Z]/g, '');
      const rest = gstinRest(rows, ri, i);
      if (rest) { toks = [t, rest]; raw += rest.t.toUpperCase().replace(/[^0-9A-Z]/g, ''); }
      if (raw.length < 14 || raw.length > 16 || (raw.match(/\d/g) ?? []).length < 4) return;
      const labelled = keys.slice(0, i).some((k) => GSTIN_LABELS.has(k) || /^gstin/.test(k));
      const shaped = BR_GSTIN_SHAPE.test(raw);
      if (!shaped && !labelled && !rest) return;                                     // two words are taken below only when they make a right GSTIN
      let value = raw, valid = shaped && isValidGstin(raw), repaired = false;
      if (!valid) { const fixes = repairGstin(raw); if (fixes.length === 1) { value = fixes[0]; valid = true; repaired = true; } }
      if (rest && !valid) return;                                                   // two words make a GSTIN only when they make a right one
      if (rest) used.add(rest);
      const forBuyer = keys.slice(0, i).some((k) => BUYER_WORDS.has(k))
        || heads.some((h) => row.y > h.y && t.x0 >= h.x - width * 0.12 && t.x0 <= h.x + width * 0.4);
      const ours = !!buyer && (value === buyer || raw === buyer || editDistance(value, buyer, 2) <= 2);
      const role: BrGstin['role'] = ours || forBuyer ? 'BUYER' : 'SUPPLIER';
      out.push({ value, raw: toks.map((x) => x.t).join(' '), valid, repaired, role, page: t.page, box: unionBox(toks), conf: ocr ? Math.round(Math.min(...toks.map((x) => x.c))) : 100 });
    });
  });
  // a second "supplier" GSTIN on the page is somebody else's (transporter, our own when the caller did not say): keep the first,
  // unless it is the same GSTIN printed again and only that print reads right
  const sup = out.filter((g) => g.role === 'SUPPLIER');
  const keep = sup[0] && !sup[0].valid ? sup.find((g) => g.valid && editDistance(g.value, sup[0].value, 3) <= 3) ?? sup[0] : sup[0];
  for (const g of sup) if (g !== keep) g.role = 'BUYER';
  return out;
}

/** Words that make a header row a title or a label, never the supplier's name. */
/** The same words misread by OCR ("e-Involce", "(ORIGINS"). */
const NOT_NAME_NEAR = ['invoice', 'einvoice', 'taxinvoice', 'original', 'duplicate', 'triplicate', 'recipient', 'quotation', 'estimate'];
const NOT_NAME = /^(tax|taxinvoice|invoice|gst|gstin|gstinuin|uin|irn|ack|ackno|original|duplicate|triplicate|recipient|forrecipient|bill|billofsupply|memo|estimate|quotation|einvoice|phone|ph|mobile|mob|cell|email|mail|state|code|date|dated|pan|cin|fssai|website|www|page|printed)$/;

/**
 * The supplier's name as printed: the first header row above the buyer's block that is a name — its left group of words
 * (a big gap parts it from the right half's boxes), with no title or label word, mostly letters, read well; a bracketed
 * part ("[2025-2026]") left out. Upper case. null when none is found. Used to name the supplier when its GSTIN finds none.
 */
export function findSupplierName(rows: BrRow[], ocr: boolean): { name: string; rows: string[] } | null {
  const heads = buyerHeadings(rows);
  const stop = heads.length ? heads[0].y : Infinity;
  const texts: string[] = [];
  for (const row of rows.slice(0, 30)) {
    if (row.y >= stop) break;
    // groups of words parted by a wide gap
    const groups: BrTok[][] = [];
    for (const t of row.toks) {
      if (ocr && (t.c < 50 || (t.t.length === 1 && !/[A-Za-z0-9]/.test(t.t)))) continue;
      const g = groups[groups.length - 1];
      if (g && t.x0 - g[g.length - 1].x1 < row.h * 2.5) g.push(t); else groups.push([t]);
    }
    for (const g of groups) {
      const text = g.map((t) => t.t).join(' ').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
      const keys = text.split(' ').map(brKey).filter((k) => k !== '');
      const letters = (text.match(/[A-Za-z]/g) ?? []).length, digits = (text.match(/\d/g) ?? []).length;
      if (letters < 4 || digits > letters / 3 || keys.some((k) => NOT_NAME.test(k) || (ocr && k.length >= 5 && NOT_NAME_NEAR.some((w) => nearWord(k, w, true))))
          || /@|\.com\b/i.test(text)) continue;
      if (keys.length === 1 && keys[0].length < 5) continue;
      texts.push(text.toUpperCase());
      break;
    }
  }
  return texts.length ? { name: texts[0], rows: texts } : null;
}

/** The IRN: 64 hex digits, after "IRN" or standing alone; after "IRN" also printed over two rows ("a54c…db2-" / "e480…c454", as Tally prints it). */
export function findIrn(rows: BrRow[], src: BrSrc, page: number): BrCell {
  for (const row of rows) for (const t of row.toks) {
    const s = t.t.replace(/[^0-9a-fA-F]/g, '');
    if (s.length === 64 && s.length >= t.t.length - 2) return cellOf([t], s.toLowerCase(), page, src);
  }
  const hexOf = (t: BrTok) => (/^[:\-]*[0-9a-fA-F]{4,}[-:]?$/.test(t.t) ? t.t.replace(/[^0-9a-fA-F]/g, '') : null);
  for (let ri = 0; ri < rows.length; ri++) {
    const row = rows[ri];
    const at = row.toks.findIndex((t) => brKey(t.t) === 'irn' || brKey(t.t) === 'irnno');
    if (at < 0) continue;
    const take: BrTok[] = [];
    let hex = '';
    for (const t of row.toks.slice(at + 1)) { if (/^[:\-]+$/.test(t.t)) continue; const h = hexOf(t); if (h === null) break; take.push(t); hex += h; }
    const next = rows[ri + 1];
    if (take.length && hex.length < 64 && next && next.y - row.y < Math.max(row.h, next.h) * 2) {
      for (const t of next.toks.filter((x) => x.x0 >= take[0].x0 - letterW(take) * 2)) { const h = hexOf(t); if (h === null) break; take.push(t); hex += h; if (hex.length >= 64) break; }
    }
    if (hex.length === 64) return cellOf(take, hex.toLowerCase(), page, src);
  }
  return emptyCell(page);
}

/** The e-invoice Ack No (12 to 20 digits) after "Ack No" / "Acknowledgement No". */
export function findAckNo(rows: BrRow[], src: BrSrc, page: number): BrCell {
  for (const hit of findLabels(rows, [['ack', 'no'], ['ackno'], ['acknowledgement', 'no'], ['ack', 'number']], src.ocr)) {
    const toks = afterLabel(hit).filter((t) => !/^[:.\-]+$/.test(t.t));
    const v = toks[0]?.t.replace(/^[:.]+/, '').replace(/[.,;]+$/, '') ?? '';
    if (/^\d{12,20}$/.test(v)) return cellOf([toks[0]], v, page, src);
  }
  return emptyCell(page);
}

// ── totals ───────────────────────────────────────────────────────────────
type TotalKind = 'taxable' | 'cgst' | 'sgst' | 'igst' | 'cess' | 'taxTotal' | 'roundOff' | 'total' | 'totalWeak' | 'totalDue';
const TOTAL_LABELS: [TotalKind, string[]][] = [
  ['taxable', ['taxablevalue', 'taxableamount', 'taxableamt', 'taxable', 'subtotal', 'grossamount', 'grosstotal', 'totalbeforetax', 'basicamount', 'goodsvalue', 'assessablevalue', 'grossvalue', 'totaltaxablevalue', 'totaltaxable']],
  ['cgst', ['cgst', 'outputcgst', 'addcgst', 'inputcgst', 'centraltax', 'cgstamount', 'cgstamt']],
  ['sgst', ['sgst', 'outputsgst', 'addsgst', 'inputsgst', 'statetax', 'utgst', 'sgstamount', 'sgstamt', 'sgstutgst']],
  ['igst', ['igst', 'outputigst', 'addigst', 'inputigst', 'integratedtax', 'igstamount', 'igstamt']],
  ['cess', ['cess', 'compcess', 'gstcess']],
  ['taxTotal', ['totaltax', 'gstamount', 'taxamount', 'totalgst', 'gsttotal', 'taxtotal', 'totaltaxamount', 'totalgstamount']],
  ['roundOff', ['roundoff', 'roundedoff', 'rounding', 'roff', 'roundoffamount', 'roundingoff', 'rounded']],
  ['total', ['netamount', 'netamt', 'grandtotal', 'nettotal', 'netpayable', 'totalamount', 'invoicetotal', 'billamount', 'billtotal', 'amountpayable', 'invoicevalue', 'invoiceamount', 'totalvalue',
             'netvalue', 'totalinvoicevalue', 'totalpayable', 'netamountpayable', 'totalinvoiceamount']],
  ['totalWeak', ['total', 'payable', 'net']],
  // what the shop still owes: with an old balance on it, or less an advance, it is not this bill's total
  ['totalDue', ['amountdue', 'balancedue', 'totaldue', 'netdue', 'dueamount', 'balanceamountdue', 'totalamountdue', 'netamountdue', 'totalbalancedue']],
];

const COUNTED = /^(qty|quantity|items?|pcs|nos|units?|lines?|bags?|box(es)?|cases?)$/;
/** With "Taxable" on one row: the head of the tax summary table. */
const SUMMARY_WORDS = /^(cgst|sgst|igst|utgst|sgstutgst|cess|centraltax|statetax|integratedtax|hsnsac|hsn|sac|rate|taxamount|tax)/;

// ── the amount in words ("Amount Chargeable (in words): INR Four Thousand Seven Hundred Seventy Four Only") ──
const SMALL: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE: Record<string, number> = { hundred: 100, thousand: 1000, lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000, crore: 10000000, crores: 10000000 };
const NUMBER_WORDS = [...Object.keys(SMALL), ...Object.keys(SCALE)];
/** A number word as OCR read it: exact, else the one word it is a slip away from (longer words only). */
function numberWord(k: string): string | null {
  if (SMALL[k] !== undefined || SCALE[k] !== undefined) return k;
  if (k.length < 5) return null;
  const near = NUMBER_WORDS.filter((w) => w.length >= 5 && nearWord(k, w, true));
  return near.length === 1 ? near[0] : null;
}
/** "four thousand seven hundred seventy four" → 4774 (Indian scales: thousand, lakh, crore). null = not only number words. */
function wordsValue(words: string[]): number | null {
  if (!words.length) return null;
  let total = 0, cur = 0, any = false;
  for (const w of words) {
    if (SMALL[w] !== undefined) { cur += SMALL[w]; any = true; }
    else if (w === 'hundred') cur = (cur || 1) * 100;
    else if (SCALE[w] !== undefined) { total += (cur || 1) * SCALE[w]; cur = 0; }
    else return null;
  }
  return any || total ? total + cur : null;
}

/**
 * The bill's amount in words: the words after "Amount Chargeable (in words)" (or "Rupees … Only" standing alone), up to "Only",
 * as a number. Never "Tax Amount (in words)". null when it is not there or a word in it is not a number word.
 */
export function amountInWords(rows: BrRow[]): { value: number; toks: BrTok[] } | null {
  for (let ri = 0; ri < rows.length; ri++) {
    const toks = rows[ri].toks;
    const keys = toks.map((t) => brKey(t.t));
    const wordsAt = keys.findIndex((k, i) => k === 'words' || k === 'inwords' || (k === 'in' && keys[i + 1] === 'words'));
    const moneyAt = keys.findIndex((k) => k === 'rupees' || k === 'inr' || k === 'rs');
    const labelled = wordsAt >= 0 && !keys.slice(0, wordsAt).some((k) => k === 'tax' || k === 'taxamount' || k === 'gst');
    if (!labelled && moneyAt < 0) continue;
    if (moneyAt >= 0 && keys.slice(0, moneyAt).some((k) => k === 'tax' || k === 'taxamount' || k === 'gst')) continue;
    // the words: on this row after the label, or on the next row (Tally), up to "Only"
    const pool: BrTok[] = [...toks.slice(Math.max(wordsAt, moneyAt) + 1)];
    for (let j = ri + 1; j <= ri + 2 && j < rows.length && !pool.some((t) => brKey(t.t) === 'only'); j++) {
      const nk = rows[j].toks.map((t) => brKey(t.t));
      if (nk.includes('tax') || nk.includes('words')) break;                         // the next "… (in words)" line
      pool.push(...rows[j].toks);
    }
    const used: BrTok[] = [];
    const rupees: string[] = [], paise: string[] = [];
    let into = rupees, seenOnly = false, started = false;
    for (const t of pool) {
      const k = brKey(t.t);
      if (k === '' ) continue;
      if (['rupees', 'rupee', 'inr', 'rs', 'indian', 'amount', 'chargeable', 'in', 'words', 'inwords'].includes(k) && !started) continue;
      if (k === 'only') { seenOnly = true; used.push(t); break; }
      if (k === 'and') { if (pool.some((x) => /^pais[ae]$/.test(brKey(x.t)))) into = paise; continue; }
      if (/^pais[ae]$/.test(k)) { into = paise; continue; }
      const w = numberWord(k);
      if (!w) { if (started) break; continue; }
      started = true;
      into.push(w); used.push(t);
    }
    if (!seenOnly || !rupees.length) continue;
    const r = wordsValue(rupees), p = paise.length ? wordsValue(paise) : 0;
    if (r === null || p === null || p > 99) continue;
    return { value: Math.round((r + p / 100) * 100) / 100, toks: used };
  }
  return null;
}

/** `minus` = a minus stands apart before the figure, which is read as plus: checkMinus judges it. */
export interface BrTotalRead { toks: BrTok[]; read: BrNumberRead; minus?: BrTok }
/** The minus before a figure read as plus: any before a totals figure (its sums prove which it is). */
export const minusOf = (toks: BrTok[], fig: BrTok, read: BrNumberRead, charW: number): { minus?: BrTok } => {
  const d = read.value !== null && read.value > 0 ? dashBefore(toks, toks.indexOf(fig), charW) : null;
  return d ? { minus: d.dash } : {};
};
export interface BrTotals { taxable: BrTotalRead | null; taxParts: { kind: TotalKind; r: BrTotalRead }[]; taxTotal: BrTotalRead | null; roundOff: BrTotalRead | null; total: BrTotalRead | null; /** the total comes from an "Amount Due" line, or a bare "Total" and an "Amount Due" differ: not sure unless the arithmetic proves it */ totalDoubt: boolean; igst: boolean; cgstSgst: boolean;
  /** Every word of a row the totals block names (Taxable, CGST, SGST, IGST, Round off, Total …, its figures with it) and a figure taken off the next row: a charge drawn on the Teach never takes one (bill-read.drawn.ts). */
  taken: Set<BrTok> }

/** A count, not money: "58" before "NOS", "4NO", "16 Pcs." (the Total row of an item table counts the quantity too). */
const UNIT_AFTER = /^(nos?|pcs?|pieces?|qty|units?|pkts?|box(es)?|bags?|kgs?|ltrs?|doz|sets?|prs?|pairs?)$/;
function isCount(toks: BrTok[], i: number): boolean {
  const t = toks[i].t;
  if (/^\d+\s*(nos?|pcs?|pkts?|kgs?)\.?$/i.test(t)) return true;
  const next = toks.slice(i + 1).find((x) => brKey(x.t) !== '');
  return /^\d+$/.test(t.replace(/[.,]$/, '')) && !!next && UNIT_AFTER.test(brKey(next.t));
}

/** The amount at the right end of a totals row (its last figure; two digits parted from it by a lost point stay with it). */
function rowAmount(toks: BrTok[], charW: number): BrTotalRead | null {
  const figs = toks.filter((t, i) => (/\d/.test(t.t) || /^[O$S]{1,2}\d|^\d[O$S]$|^[Oo]{2}$/.test(t.t)) && !isCount(toks, i)).filter((t) => !/%$/.test(t.t));
  if (!figs.length) return null;
  const last = figs[figs.length - 1];
  const prev = figs[figs.length - 2];
  let take = [last];
  if (prev && last.t.length === 2 && !/[.,]/.test(last.t) && last.x0 - prev.x1 < charW * 2.5) {
    const p = parseNumber(prev.t) ?? parseNumber(prev.t.replace(/[.,]$/, ''));
    if ((p && p.decimals === 0) || /[.,]$/.test(prev.t)) take = [prev, last];
  }
  const sign = toks[toks.indexOf(take[0]) - 1];
  const read = readNumber(take.map((t) => t.t));
  if (sign && /^(\(-\)|-|—|–)$/.test(sign.t)) { if (read.value !== null) read.value = -Math.abs(read.value); read.alts = read.alts.map((a) => ({ ...a, value: -Math.abs(a.value) })); take = [sign, ...take]; }
  return { toks: take, read, ...minusOf(toks, take[0], read, charW) };
}

/**
 * The amount of a charge printed after its name (a charge drawn on the Teach, owner 28-12-2026): the right-most figure of the
 * words that follow, up to a word that starts another label after a figure ("Freight 50.00  CGST @ 9% 45.00" → 50.00). Words
 * before the figure belong with the name ("Freight (Rs.) 50.00"); a unit after a count ("2 Nos") goes on; a percent and a
 * count are no amount (rowAmount). A dash standing alone ("-", "–", "—", "(-)") is a separator, never a minus sign
 * ("Transport - 75.00" is 75.00, api-tester 28-12): a charge is never below 0 (rowAmount's sign stays for the totals' round off).
 */
export function chargeAmount(toks: BrTok[], charW: number, label?: BrTok): BrTotalRead | null {
  const plain = toks.filter((t) => !LONE_DASH.test(t.t));
  let end = plain.length, fig = false;
  for (let i = 0; i < plain.length; i++) {
    const t = plain[i];
    if (/\d/.test(t.t) && !/%$/.test(t.t)) { fig = true; continue; }
    if (fig && /[A-Za-z]{2,}/.test(t.t) && !UNIT_AFTER.test(brKey(t.t))) { end = i; break; }
  }
  const a = rowAmount(plain.slice(0, end), charW);
  if (!a || a.read.value === null) return a;
  // the value stays plus; a dash that does not clearly go with the words before it is noted (checkMinus)
  const all = label ? [label, ...toks] : toks, d = a.read.value > 0 ? dashBefore(all, all.indexOf(a.toks[0]), charW) : null;
  return { toks: a.toks, read: a.read, ...(d && !dashOfLeft(d, charW) ? { minus: d.dash } : {}) };
}
const LONE_DASH = /^(\(-\)|-|—|–)$/;

/** The totals block: every labelled amount on the rows (those below the item table). */
export function readTotals(rows: BrRow[], ocr: boolean, charW: number): BrTotals {
  const out: BrTotals = { taxable: null, taxParts: [], taxTotal: null, roundOff: null, total: null, totalDoubt: false, igst: false, cgstSgst: false, taken: new Set<BrTok>() };
  let weak: BrTotalRead | null = null, due: BrTotalRead | null = null;
  // the tax summary under the bill (Tally's "HSN/SAC | Taxable Value | CGST | SGST | Total Tax Amount"): its own "Total" row is not the bill's
  let summary = false;
  for (let ri = 0; ri < rows.length; ri++) {
    const row = rows[ri];
    const keys = row.toks.map((t) => brKey(t.t));
    if (!summary && keys.some((k) => k.startsWith('taxable')) && keys.some((k) => SUMMARY_WORDS.test(k))) summary = true;
    const solid = keys.map((k, i) => ({ k, i })).filter((x) => x.k !== '');
    let hit: { kind: TotalKind; end: number } | null = null;
    // an exact label first (also one word in: a speck "t" before "Total"), then a misread one ("ttotal" is not "Tax Total")
    for (const fuzzy of ocr ? [false, true] : [false]) for (const s of [0, 1]) {
      if (hit || s >= solid.length || (s === 1 && /^\d+$/.test(solid[0].k))) continue;
      for (let len = Math.min(4, solid.length - s); len >= 1 && !hit; len--) {
        const part = solid.slice(s, s + len).map((x) => x.k.replace(/\d+$/, ''));
        if (part.some((k) => k === '')) continue;                          // a figure is never part of a label
        const phrase = part.join('');
        if (!fuzzy) { for (const [kind, words] of TOTAL_LABELS) if (words.includes(phrase)) { hit = { kind, end: solid[s + len - 1].i + 1 }; break; } }
        else for (const [kind, words] of TOTAL_LABELS) if (words.some((w) => w.length >= 5 && nearWord(phrase, w, true))) { hit = { kind, end: solid[s + len - 1].i + 1 }; break; }
      }
    }
    if (!hit) continue;
    for (const t of row.toks) out.taken.add(t);
    // "Total Qty 16", "Total Items 3" count something else than money
    if (hit.kind === 'totalWeak' && COUNTED.test(keys.slice(hit.end).find((k) => k !== '') ?? '')) continue;
    // the summary's own Total row (three figures or more: taxable value first, the tax last) is never the bill's total
    const sumFigs = summary && hit.kind === 'totalWeak' ? row.toks.slice(hit.end).filter((t) => /\d/.test(t.t) && !/%/.test(t.t)) : [];
    if (sumFigs.length >= 3) {
      const first = readNumber([sumFigs[0].t]);
      if (first.value !== null && first.decimals === 2) out.taxable ??= { toks: [sumFigs[0]], read: first, ...minusOf(row.toks, sumFigs[0], first, charW) };
      const lastFig = readNumber([sumFigs[sumFigs.length - 1].t]);
      if (lastFig.value !== null && lastFig.decimals === 2) out.taxTotal ??= { toks: [sumFigs[sumFigs.length - 1]], read: lastFig, ...minusOf(row.toks, sumFigs[sumFigs.length - 1], lastFig, charW) };
      continue;
    }
    let amount = rowAmount(row.toks.slice(hit.end), charW);
    if (!amount && hit.kind === 'totalWeak') {
      // "Total  4 Nos." with its amount fallen onto the next row (a photo's tilt): the figure far right on that row
      const next = rows[ri + 1];
      const labelEnd = row.toks[hit.end - 1].x1;
      const fig = next && next.y - row.y < Math.max(row.h, next.h) * 1.8 ? next.toks[next.toks.length - 1] : undefined;
      const read = fig && fig.x0 > labelEnd + charW * 20 ? readNumber([fig.t]) : null;
      if (fig && read && read.value !== null && read.decimals === 2) { amount = { toks: [fig], read, ...minusOf(next.toks, fig, read, charW) }; out.taken.add(fig); }
    }
    if (!amount) continue;
    if (hit.kind === 'taxable') out.taxable ??= amount;
    else if (hit.kind === 'cgst' || hit.kind === 'sgst' || hit.kind === 'igst' || hit.kind === 'cess') { out.taxParts.push({ kind: hit.kind, r: amount }); if (hit.kind === 'igst') out.igst = true; if (hit.kind === 'cgst' || hit.kind === 'sgst') out.cgstSgst = true; }
    else if (hit.kind === 'taxTotal') out.taxTotal ??= amount;
    else if (hit.kind === 'roundOff') out.roundOff ??= amount;
    else if (hit.kind === 'total') out.total = amount;                    // the last one named is the bill's
    else if (hit.kind === 'totalDue') due = amount;
    else weak = amount;
  }
  if (!out.total) {
    out.total = weak ?? due;
    out.totalDoubt = !!due && (!weak || weak.read.value !== due.read.value);
  }
  return out;
}

// ── e-invoice QR ─────────────────────────────────────────────────────────
const str = (v: unknown): string | null => {
  const s = typeof v === 'string' ? stripControlChars(v).trim() : typeof v === 'number' ? String(v) : '';
  return s || null;
};
const num = (v: unknown): number | null => { const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };

/**
 * The payload of an e-invoice QR (a signed JWT whose `data` is the invoice summary). DECODE ONLY: the signature is not
 * checked against the portal's public key here, so `signatureVerified` is always false. null = not an e-invoice QR.
 */
export function decodeEInvoiceQr(text: string): BrEInvoiceQr | null {
  const s = (text ?? '').trim();
  if (!s || s.length > 8192) return null;
  let payload: unknown = null;
  try {
    const parts = s.split('.');
    if (parts.length === 3 && parts.every((p) => /^[A-Za-z0-9_\-+/=]+$/.test(p))) payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    else if (s.startsWith('{')) payload = JSON.parse(s);
  } catch { return null; }
  if (!payload || typeof payload !== 'object') return null;
  let data: unknown = (payload as Record<string, unknown>).data ?? payload;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch { return null; } }
  if (!data || typeof data !== 'object') return null;
  const d = data as Record<string, unknown>;
  if (d.SellerGstin === undefined && d.DocNo === undefined && d.Irn === undefined) return null;
  const date = str(d.DocDt);
  const irn = str(d.Irn);
  return {
    sellerGstin: str(d.SellerGstin)?.toUpperCase() ?? null, buyerGstin: str(d.BuyerGstin)?.toUpperCase() ?? null, docNo: str(d.DocNo), docType: str(d.DocTyp),
    docDate: date ? parseBillDate(date) : null, totalValue: num(d.TotInvVal), itemCount: num(d.ItemCnt), mainHsn: str(d.MainHsnCode),
    irn: irn && /^[0-9a-fA-F]{64}$/.test(irn) ? irn.toLowerCase() : irn, irnDate: str(d.IrnDt), signatureVerified: false,
  };
}
