import type { BrCell, BrEInvoiceQr, BrGstin, BrLayoutSpot, BrState } from './bill-read.types';
import { type BrPageRows, type BrRow, type BrTok, unionBox } from './bill-read.rows';
import { BR_GSTIN_SHAPE, brKey, isValidGstin, nearWord, parseBillDate, parseNumber, readNumber, repairGstin, stripControlChars, type BrNumberRead } from './bill-read.text';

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
const labelKey = (t: string): string => brKey(t) + (t.includes('#') ? 'no' : '');

interface LabelHit { row: BrRow; from: number; to: number }

/** Every place a label (one of the word sequences) stands on the rows; `notAfter` = a word before it that makes it another label ("Due Date"). */
function findLabels(rows: BrRow[], sequences: string[][], fuzzy: boolean, notAfter: string[] = []): LabelHit[] {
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
        const before = keys.slice(0, i).filter((k) => k !== '').pop();
        if (before && notAfter.includes(before)) continue;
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

/** The bill number: the word after "Bill No" / "Invoice No" / "Inv. No:" …, with the pieces that touch it. */
export function findBillNo(rows: BrRow[], src: BrSrc, page: number): BrCell {
  const ocr = src.ocr;
  for (const hit of findLabels(rows, BILL_NO_LABELS, ocr)) {
    const toks = afterLabel(hit).filter((t) => !/^[:.\-]+$/.test(t.t));
    if (!toks.length) continue;
    const first = toks[0];
    if (!/[0-9A-Za-z]/.test(first.t)) continue;
    const take = [first];
    for (let i = 1; i < toks.length && toks[i].x0 - take[take.length - 1].x1 < hit.row.h * 0.25; i++) take.push(toks[i]);
    const value = take.map((t) => t.t).join('').replace(/^[:.#]+/, '').replace(/[,;:.]+$/, '');
    if (!value || !/\d/.test(value)) continue;
    return cellOf(take, value, page, src);
  }
  return emptyCell(page, 'ERROR');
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

/** The bill date: after "Invoice Date" / "Date" / "Dated" (never "Due Date", "Ack Date" …); with no label, the first date above the table, for a look. */
export function findBillDate(rows: BrRow[], src: BrSrc, page: number): BrCell {
  const ocr = src.ocr;
  for (const labels of [DATE_LABELS_STRONG, DATE_LABELS]) {
    for (const hit of findLabels(rows, labels, ocr, NOT_BILL_DATE)) {
      const d = dateFrom(afterLabel({ ...hit, to: hit.to }).filter((t) => !/^[:.\-]+$/.test(t.t)));
      if (d) return cellOf(d.used, d.value, page, src);
    }
  }
  for (const row of rows) for (let i = 0; i < row.toks.length; i++) {
    const d = dateFrom(row.toks.slice(i, i + 3));
    if (d && /\d{4}|\d{2}[-/.]\d{2}[-/.]\d{2}/.test(d.used.map((t) => t.t).join(' '))) return cellOf(d.used, d.value, page, src, 'LOOK');
  }
  return emptyCell(page, 'ERROR');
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

/** Every GSTIN printed on the rows, in reading order: the first that is not the buyer's is the supplier's. */
export function findGstins(rows: BrRow[], ocr: boolean, buyerGstin: string | null): BrGstin[] {
  const out: BrGstin[] = [];
  const buyer = (buyerGstin ?? '').trim().toUpperCase();
  for (const row of rows) {
    if (out.length >= GSTINS_MOST) break;
    const keys = row.toks.map((t) => brKey(t.t));
    row.toks.forEach((t, i) => {
      if (out.length >= GSTINS_MOST) return;
      const raw = t.t.toUpperCase().replace(/[^0-9A-Z]/g, '');
      if (raw.length < 14 || raw.length > 16 || (raw.match(/\d/g) ?? []).length < 4) return;
      const labelled = keys.slice(0, i).some((k) => GSTIN_LABELS.has(k) || /^gstin/.test(k));
      const shaped = BR_GSTIN_SHAPE.test(raw);
      if (!shaped && !labelled) return;
      let value = raw, valid = shaped && isValidGstin(raw), repaired = false;
      if (!valid) { const fixes = repairGstin(raw); if (fixes.length === 1) { value = fixes[0]; valid = true; repaired = true; } }
      const forBuyer = keys.slice(0, i).some((k) => BUYER_WORDS.has(k));
      const role: BrGstin['role'] = (buyer && value === buyer) || forBuyer ? 'BUYER' : 'SUPPLIER';
      out.push({ value, raw: t.t, valid, repaired, role, page: t.page, box: unionBox([t]), conf: ocr ? Math.round(t.c) : 100 });
    });
  }
  // a second "supplier" GSTIN on the page is somebody else's (transporter, our own when the caller did not say): keep the first
  let seen = false;
  for (const g of out) { if (g.role === 'SUPPLIER') { if (seen) g.role = 'BUYER'; seen = true; } }
  return out;
}

/** The IRN: 64 hex digits, after "IRN" or standing alone. */
export function findIrn(rows: BrRow[], src: BrSrc, page: number): BrCell {
  for (const row of rows) for (const t of row.toks) {
    const s = t.t.replace(/[^0-9a-fA-F]/g, '');
    if (s.length === 64 && s.length >= t.t.length - 2) return cellOf([t], s.toLowerCase(), page, src);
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

export interface BrTotalRead { toks: BrTok[]; read: BrNumberRead }
export interface BrTotals { taxable: BrTotalRead | null; taxParts: { kind: TotalKind; r: BrTotalRead }[]; taxTotal: BrTotalRead | null; roundOff: BrTotalRead | null; total: BrTotalRead | null; /** the total comes from an "Amount Due" line, or a bare "Total" and an "Amount Due" differ: not sure unless the arithmetic proves it */ totalDoubt: boolean; igst: boolean; cgstSgst: boolean }

/** The amount at the right end of a totals row (its last figure; two digits parted from it by a lost point stay with it). */
function rowAmount(toks: BrTok[], charW: number): BrTotalRead | null {
  const figs = toks.filter((t) => /\d/.test(t.t) || /^[O$S]{1,2}\d|^\d[O$S]$|^[Oo]{2}$/.test(t.t)).filter((t) => !/%$/.test(t.t));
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
  return { toks: take, read };
}

/** The totals block: every labelled amount on the rows (those below the item table). */
export function readTotals(rows: BrRow[], ocr: boolean, charW: number): BrTotals {
  const out: BrTotals = { taxable: null, taxParts: [], taxTotal: null, roundOff: null, total: null, totalDoubt: false, igst: false, cgstSgst: false };
  let weak: BrTotalRead | null = null, due: BrTotalRead | null = null;
  for (const row of rows) {
    const keys = row.toks.map((t) => brKey(t.t));
    const solid = keys.map((k, i) => ({ k, i })).filter((x) => x.k !== '');
    let hit: { kind: TotalKind; end: number } | null = null;
    for (const s of [0, 1]) {
      if (hit || s >= solid.length || (s === 1 && /^\d+$/.test(solid[0].k))) continue;
      for (let len = Math.min(4, solid.length - s); len >= 1 && !hit; len--) {
        const part = solid.slice(s, s + len).map((x) => x.k.replace(/\d+$/, ''));
        if (part.some((k) => k === '')) continue;                          // a figure is never part of a label
        const phrase = part.join('');
        for (const [kind, words] of TOTAL_LABELS) if (words.includes(phrase)) { hit = { kind, end: solid[s + len - 1].i + 1 }; break; }
        if (!hit && ocr) for (const [kind, words] of TOTAL_LABELS) if (words.some((w) => w.length >= 5 && nearWord(phrase, w, true))) { hit = { kind, end: solid[s + len - 1].i + 1 }; break; }
      }
    }
    if (!hit) continue;
    // "Total Qty 16", "Total Items 3" count something else than money
    if (hit.kind === 'totalWeak' && COUNTED.test(keys.slice(hit.end).find((k) => k !== '') ?? '')) continue;
    const amount = rowAmount(row.toks.slice(hit.end), charW);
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
