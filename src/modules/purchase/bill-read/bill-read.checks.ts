import { Prisma } from '@prisma/client';
import type { BrTok } from './bill-read.rows';
import type { BrCell, BrCheck, BrEInvoiceQr, BrGstin, BrHeader, BrLine, BrLineKey } from './bill-read.types';
import { editDistance, type BrNumberRead } from './bill-read.text';
import { isGstRate, lineAdds } from './bill-read.table';

/**
 * OCR "Read bill": the arithmetic checks and the corrections they can offer. Pure functions, no DB.
 *
 * The rule of this file: a value is shown as OK on a scan only when the print is clear AND, for qty / rate / amount and the
 * totals, the arithmetic agrees. A likely correction ("434 97" is 434.97; a missing qty is 6) is OFFERED in a check's
 * `suggest` and never written into the cell: the cell keeps value null (or what was read) until the user takes it.
 * The one exception: BR_QTY_RATE_PUT_IN (coordinator 28-12) — a line taught as an item that prints no qty and no rate gets
 * qty 1 and rate = amount written into its cells, both LOOK, raw '' (bill-read.charges.ts fillItemQtyRate).
 */
export const BR = {
  /** qty x rate (less disc) is not the amount. ERROR on the three cells. */
  LINE_AMOUNT: 'BR_LINE_AMOUNT',
  /** A figure was read in two parts ("434 97"): the decimal point is offered because the line's arithmetic proves it. */
  DECIMAL_POINT: 'BR_DECIMAL_POINT',
  /** A letter stands where a digit should ("O4", "$15"): the digit is offered because the arithmetic proves it. */
  DIGIT_DOUBT: 'BR_DIGIT_DOUBT',
  /** A cell could not be read; the other two give it (qty = amount / rate …). */
  CELL_FROM_OTHERS: 'BR_CELL_FROM_OTHERS',
  /** A needed cell (name, qty, rate, amount, bill no, date, total) could not be read and nothing can be offered. */
  CELL_UNREAD: 'BR_CELL_UNREAD',
  /** taxable + tax + round off is not the printed total. */
  TOTAL_SUM: 'BR_TOTAL_SUM',
  /** The lines do not add up to the bill's taxable value / total: a line may be missing or misread. */
  LINES_TOTAL: 'BR_LINES_TOTAL',
  /** Σ line amount x GST % is not the printed tax. */
  TAX_SUM: 'BR_TAX_SUM',
  /** The serial numbers skip: a line may not have been read. */
  LINE_MISSING: 'BR_LINE_MISSING',
  /** GST % on a line is not a GST rate. */
  GST_RATE: 'BR_GST_RATE',
  /** The supplier GSTIN's check digit is wrong (misread or misprinted). */
  GSTIN_CHECK: 'BR_GSTIN_CHECK',
  /** The supplier GSTIN was misread; the one reading with a right check digit is used, for a look. */
  GSTIN_REPAIRED: 'BR_GSTIN_REPAIRED',
  /** IGST on a bill from our own state, or CGST + SGST on one from another state. */
  GSTIN_STATE_TAX: 'BR_GSTIN_STATE_TAX',
  /** The e-invoice QR says something else than the print (the QR's signature is not verified). */
  QR_DIFFERS: 'BR_QR_DIFFERS',
  /** The e-invoice QR counts another number of items than were read. */
  QR_LINE_COUNT: 'BR_QR_LINE_COUNT',
  /** The bill date is in the future or more than 400 days old. */
  DATE_DOUBT: 'BR_DATE_DOUBT',
  /** No item table was found. */
  NO_TABLE: 'BR_NO_TABLE',
  /** The given / saved layout's head words are not on this bill: read by the general way. */
  LAYOUT_MISMATCH: 'BR_LAYOUT_MISMATCH',
  /** The total figure was not read, or differs from the amount in words: the words are taken, for a look. */
  TOTAL_FROM_WORDS: 'BR_TOTAL_FROM_WORDS',
  /**
   * A line taught as an item (an item pick, owner 28-12) prints no qty and no rate, only an amount: qty 1 and rate = amount
   * were put in, for a look (in place of the two CELL_UNREAD). The one place a value not printed is written into cells.
   */
  QTY_RATE_PUT_IN: 'BR_QTY_RATE_PUT_IN',
  /** A minus printed apart before a figure ("- 50.00"): read as plus, for a look, unless the bill's sums prove the plus. */
  MINUS_SIGN: 'BR_MINUS_SIGN',
} as const;

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const money = (v: Prisma.Decimal.Value) => D(v).toFixed(2);

/** A line with the alternatives of its figure cells (kept beside the answer, never sent). `discPct` = its discount is printed with a % (on the figure or in the heading). */
export interface BrWorkLine { line: BrLine; nums: Partial<Record<BrLineKey, BrNumberRead>>; ocr: boolean; discPct?: boolean }
/**
 * A value a cell may stand for. READ = as printed. JOIN = two parts with the lost decimal point put back. FIX = a letter read
 * as the digit it looks like. ZERO = one 6 or 8 taken as a 0 (a dot-matrix or slashed zero reads so). Everything but READ is
 * only ever OFFERED, and only when the arithmetic fits in exactly one way with the fewest such guesses.
 */
type Cand = { v: number; why: 'READ' | 'JOIN' | 'FIX' | 'ZERO'; cost: number };
const COST = { READ: 0, JOIN: 1, FIX: 2 } as const;

const cands = (cell: BrCell | null, read: BrNumberRead | undefined, zero = false): Cand[] => {
  if (!cell) return [];
  const base: Cand[] = typeof cell.value === 'number' ? [{ v: cell.value, why: 'READ', cost: 0 }] : (read?.alts ?? []).map((a) => ({ v: a.value, why: a.why, cost: COST[a.why] }));
  if (!zero) return base;
  const out = [...base];
  for (const b of base) {
    const s = Number.isInteger(b.v) ? String(b.v) : b.v.toFixed(2);
    for (let i = 0; i < s.length; i++) {
      if (s[i] !== '6' && s[i] !== '8') continue;
      const v = Number(s.slice(0, i) + '0' + s.slice(i + 1));
      if (v > 0 && !out.some((c) => c.v === v)) out.push({ v, why: 'ZERO', cost: b.cost + 2 });
    }
  }
  return out;
};
const valueOf = (cell: BrCell | null): number | null => (cell && typeof cell.value === 'number' ? cell.value : null);

function offer(checks: BrCheck[], lineNo: number | null, key: string, c: Cand, raw: string): void {
  checks.push({
    code: c.why === 'JOIN' ? BR.DECIMAL_POINT : BR.DIGIT_DOUBT, level: 'LOOK', lineNo, cells: [key],
    message: c.why === 'JOIN' ? `"${raw}" was read without its decimal point. ${money(c.v)} fits the arithmetic.`
      : c.why === 'ZERO' ? `"${raw}" does not fit the arithmetic; a 0 may have been read as 6 or 8. ${c.v} fits.` : `"${raw}" has a letter where a digit should be. ${c.v} fits the arithmetic.`,
    suggest: { cell: key, value: c.v },
  });
}

/**
 * The disc cell is a percent, but a bill may print rupees under "Disc" ("50.00" = Rs. 50 off). A figure printed without a %
 * is taken for what the line's own qty, rate and amount prove it to be: a percent, rupees off the line, or rupees off each
 * unit; rupees come back as the percent they are (4 decimals, as the bill stores it). Unproven = for a look, and a figure
 * that cannot be a percent is not given as one.
 * → pct: what the arithmetic goes by (unrounded); sure: whether it may be used to work out another cell.
 */
export function settleDiscount(w: BrWorkLine): { pct: number | null; sure: boolean } {
  const { cells } = w.line, c = cells.disc;
  if (!c || c.raw === '') return { pct: null, sure: true };
  if (typeof c.value !== 'number') return { pct: null, sure: false };
  const v = c.value;
  if (v === 0) return { pct: 0, sure: true };
  const none = () => { c.value = null; c.state = 'LOOK'; return { pct: null, sure: false }; };
  if (w.discPct) return v < 0 || v > 100 ? none() : { pct: v, sure: true };
  const q = valueOf(cells.qty), r = valueOf(cells.rate), a = valueOf(cells.amount), gst = valueOf(cells.gst);
  if (v > 0 && q !== null && r !== null && a !== null && q > 0 && r > 0) {
    const gross = D(q).times(r);
    const fits = (off: Prisma.Decimal, taxed: boolean) => { const net = gross.minus(off); return net.greaterThanOrEqualTo(0) && (taxed ? net.times(D(100).plus(gst as number)).div(100) : net).minus(a).abs().lessThanOrEqualTo(taxed ? '0.05' : '0.011'); };
    for (const taxed of gst ? [false, true] : [false]) {
      const ways: Prisma.Decimal[] = [];
      if (v <= 100 && lineAdds(q, r, taxed ? D(a).times(100).div(D(100).plus(gst as number)).toNumber() : a, v, null)) ways.push(D(v));
      if (fits(D(v), taxed)) ways.push(D(v).times(100).div(gross));
      if (q !== 1 && fits(D(v).times(q), taxed)) ways.push(D(v).times(100).div(r));
      if (!ways.length) continue;
      if (ways.some((p) => p.minus(ways[0]).abs().greaterThan('0.01'))) break;                    // two readings fit: neither is proved
      const pct = ways[0].toNumber();
      c.value = [2, 3, 4].map((dp) => ways[0].toDecimalPlaces(dp).toNumber()).find((p) => lineAdds(q, r, a, p, gst)) ?? ways[0].toDecimalPlaces(4).toNumber();
      if (!lineAdds(q, r, a, c.value, gst)) c.state = 'LOOK';                                     // a big line: the rounded percent is some paise off
      return { pct, sure: true };
    }
  }
  if (v < 0 || v > 100) return none();
  if (c.state === 'OK') c.state = 'LOOK';
  return { pct: v, sure: false };
}

/** qty x rate = amount on every line: proves the three cells, or marks them and offers what fits. */
export function checkLineArithmetic(work: BrWorkLine[], checks: BrCheck[]): void {
  for (const w of work) {
    const { cells, lineNo } = w.line;
    const q = cells.qty, r = cells.rate, a = cells.amount;
    for (const key of ['name', 'qty', 'rate', 'amount'] as BrLineKey[]) { const c = cells[key]; if (c && c.value === null) c.state = 'ERROR'; }
    const { pct: disc, sure: discSure } = settleDiscount(w);
    if (!q || !r || !a) { for (const c of [q, r, a]) if (c && w.ocr && c.state === 'OK') c.state = 'LOOK'; continue; }
    const gst = valueOf(cells.gst);
    const Qz = cands(q, w.nums.qty, w.ocr).filter((c) => c.v > 0), Rz = cands(r, w.nums.rate, w.ocr).filter((c) => c.v > 0), Az = cands(a, w.nums.amount, w.ocr).filter((c) => c.v > 0);
    const Q = Qz.filter((c) => c.why !== 'ZERO'), R = Rz.filter((c) => c.why !== 'ZERO'), A = Az.filter((c) => c.why !== 'ZERO');
    const fits: [Cand, Cand, Cand][] = [];
    for (const qc of Qz) for (const rc of Rz) for (const ac of Az) if (lineAdds(qc.v, rc.v, ac.v, disc, gst)) fits.push([qc, rc, ac]);
    const guesses = (f: [Cand, Cand, Cand]) => f.reduce((s, c) => s + c.cost, 0);
    if (fits.length) {
      const least = Math.min(...fits.map(guesses));
      const best = fits.filter((f) => guesses(f) === least);
      if (best.length === 1) {
        ([['qty', q, best[0][0]], ['rate', r, best[0][1]], ['amount', a, best[0][2]]] as [BrLineKey, BrCell, Cand][]).forEach(([key, cell, c]) => {
          if (c.why === 'READ') cell.state = 'OK';
          else { cell.state = cell.value === null ? 'LOOK' : 'ERROR'; offer(checks, lineNo, key, c, cell.raw); }
        });
        continue;
      }
    }
    // nothing fits as read. One cell unread and the other two give it?
    const unread = ([['qty', q, Q], ['rate', r, R], ['amount', a, A]] as [BrLineKey, BrCell, Cand[]][]).filter(([, , c]) => !c.length);
    if (unread.length === 1 && discSure) {
      const [key] = unread[0];
      const found: { v: number; q?: Cand; r?: Cand; a?: Cand }[] = [];
      const factor = disc ? D(100).minus(disc).div(100) : D(1);
      if (key === 'qty') for (const rc of R) for (const ac of A) {
        const qv = D(ac.v).div(D(rc.v).times(factor));
        const whole = qv.toDecimalPlaces(0);
        if (whole.greaterThan(0) && whole.lessThan(100000) && lineAdds(whole.toNumber(), rc.v, ac.v, disc, null)) found.push({ v: whole.toNumber(), r: rc, a: ac });
      }
      if (key === 'rate') for (const qc of Q) for (const ac of A) {
        const rv = D(ac.v).div(D(qc.v).times(factor)).toDecimalPlaces(2);
        if (rv.greaterThan(0) && lineAdds(qc.v, rv.toNumber(), ac.v, disc, null)) found.push({ v: rv.toNumber(), q: qc, a: ac });
      }
      // an amount worked out from qty x rate proves nothing: offered only where the two are exact (PDF text), never from a scan's own reading
      if (key === 'amount' && !w.ocr) for (const qc of Q) for (const rc of R) if (qc.why === 'READ' && rc.why === 'READ') found.push({ v: D(qc.v).times(rc.v).times(factor).toDecimalPlaces(2).toNumber(), q: qc, r: rc });
      if (found.length === 1) {
        const f = found[0];
        const others = key === 'qty' ? 'amount / rate' : key === 'rate' ? 'amount / qty' : 'qty x rate';
        checks.push({ code: BR.CELL_FROM_OTHERS, level: 'LOOK', lineNo, cells: [key], message: `${key === 'qty' ? 'Qty' : key === 'rate' ? 'Rate' : 'Amount'} could not be read. ${others} gives ${key === 'qty' ? f.v : money(f.v)}.`, suggest: { cell: key, value: f.v } });
        ([['qty', q, f.q], ['rate', r, f.r], ['amount', a, f.a]] as [BrLineKey, BrCell, Cand | undefined][]).forEach(([k, cell, c]) => {
          if (!c) return;
          if (c.why !== 'READ') { cell.state = 'LOOK'; offer(checks, lineNo, k, c, cell.raw); } else if (w.ocr) cell.state = 'LOOK';
        });
        unread[0][1].state = 'LOOK';
        continue;
      }
    }
    if (unread.length) {
      for (const [key, cell] of unread) { cell.state = 'ERROR'; checks.push({ code: BR.CELL_UNREAD, level: 'ERROR', lineNo, cells: [key], message: `Line ${lineNo}: ${key} could not be read${cell.raw ? ` ("${cell.raw}")` : ''}. Type it from the bill.` }); }
      for (const c of [q, r, a]) if (c.value !== null && w.ocr) c.state = 'LOOK';
      continue;
    }
    // all three read, and they do not agree
    const qv = Q.find((c) => c.why === 'READ'), rv = R.find((c) => c.why === 'READ'), av = A.find((c) => c.why === 'READ');
    const check: BrCheck = { code: BR.LINE_AMOUNT, level: 'ERROR', lineNo, cells: ['qty', 'rate', 'amount'],
      message: qv && rv && av ? `Line ${lineNo}: ${qv.v} x ${money(rv.v)} is ${money(D(qv.v).times(rv.v))}, the bill says ${money(av.v)}.` : `Line ${lineNo}: qty x rate is not the amount.` };
    if (w.ocr && discSure && qv && rv && av) {
      // offer a value for the least sure cell, when the other two give a clean one
      const weakest = ([['qty', q], ['rate', r], ['amount', a]] as [BrLineKey, BrCell][]).sort((x, y) => x[1].conf - y[1].conf)[0][0];
      const factor = disc ? D(100).minus(disc).div(100) : D(1);
      if (weakest === 'qty') { const n = D(av.v).div(D(rv.v).times(factor)).toDecimalPlaces(0); if (n.greaterThan(0) && lineAdds(n.toNumber(), rv.v, av.v, disc, null)) check.suggest = { cell: 'qty', value: n.toNumber() }; }
      if (weakest === 'rate') { const n = D(av.v).div(D(qv.v).times(factor)).toDecimalPlaces(2); if (lineAdds(qv.v, n.toNumber(), av.v, disc, null)) check.suggest = { cell: 'rate', value: n.toNumber() }; }
      if (weakest === 'amount') check.suggest = { cell: 'amount', value: D(qv.v).times(rv.v).times(factor).toDecimalPlaces(2).toNumber() };
    }
    checks.push(check);
    for (const c of [q, r, a]) c.state = 'ERROR';
  }
}

/** `taxParts` = how many printed amounts make up the tax (CGST + SGST = 2): each is rounded to the paisa on its own, so their sum may be a paisa off per part. */
export interface BrTotalsWork { reads: Partial<Record<'taxable' | 'tax' | 'roundOff' | 'total', BrNumberRead>>; ocr: boolean; taxParts: number }

/** The distinct sums of some of the amounts (0 = none of them), of the first 4: which drawn charges the bill prints after the tax. */
function someOf(amounts: number[]): Prisma.Decimal[] {
  let sums = [D(0)];
  for (const a of amounts.slice(0, 4)) sums = [...sums, ...sums.map((s) => s.plus(a))];
  const seen = new Set<string>();
  return sums.filter((s) => { const k = s.toFixed(2); if (seen.has(k)) return false; seen.add(k); return true; });
}

/**
 * taxable + tax + round off = total; the lines add up to the bill; Σ tax; GST rates.
 * `drawn` = the charges drawn on the Teach that this bill prints outside its table (owner 28-12-2026). They count like a charge
 * printed as a line: in the lines' sum, against the taxable value, taxable + tax, and total less round off. One printed after
 * the tax also counts as lines + charges + tax + round off = total, and as taxable + tax + it + round off = total (the sums
 * of some of them are tried: which of them come after the tax). None = the checks exactly as they were.
 */
export function checkTotals(header: BrHeader, tw: BrTotalsWork, work: BrWorkLine[], checks: BrCheck[], drawn: BrWorkLine[] = []): void {
  const keys = ['taxable', 'tax', 'roundOff', 'total'] as const;
  const C = Object.fromEntries(keys.map((k) => [k, cands(header[k].raw ? header[k] : null, tw.reads[k], tw.ocr)])) as Record<(typeof keys)[number], Cand[]>;
  const drawnSum = drawn.reduce((s, w) => s.plus(valueOf(w.line.cells.amount) ?? 0), D(0));
  const extras = someOf(drawn.map((w) => valueOf(w.line.cells.amount)).filter((v): v is number => v !== null));
  let sumProven = false;
  /** Of the drawn charges, what the proven sum took as printed after the tax (0 = none, or not proven). */
  let afterTax = D(0);
  if (C.taxable.length && C.total.length && (C.tax.length || !header.tax.raw)) {
    const fits: { f: Cand[]; extra: Prisma.Decimal }[] = [];
    const zero: Cand[] = [{ v: 0, why: 'READ', cost: 0 }];
    for (const t of C.taxable) for (const x of C.tax.length ? C.tax : zero) for (const ro of C.roundOff.length ? C.roundOff : zero) for (const tot of C.total) for (const e of extras)
      if (D(t.v).plus(x.v).plus(ro.v).plus(e).minus(tot.v).abs().lessThanOrEqualTo(D('0.005').times(tw.taxParts).plus('0.001'))) fits.push({ f: [t, x, ro, tot], extra: e });
    const guesses = (f: Cand[]) => f.reduce((s, c) => s + c.cost, 0);
    const least = fits.length ? Math.min(...fits.map((x) => guesses(x.f))) : -1;
    const best = fits.filter((x) => guesses(x.f) === least);
    if (best.length === 1) {
      sumProven = least === 0;
      afterTax = best[0].extra;
      keys.forEach((k, i) => {
        const cell = header[k], c = best[0].f[i];
        if (!cell.raw) return;
        if (c.why === 'READ') cell.state = 'OK'; else { cell.state = cell.value === null ? 'LOOK' : 'ERROR'; offer(checks, null, k, c, cell.raw); }
      });
    } else if (!fits.length && keys.every((k) => !header[k].raw || typeof header[k].value === 'number')) {
      const sum = D(header.taxable.value as number).plus((header.tax.value as number | null) ?? 0).plus((header.roundOff.value as number | null) ?? 0);
      checks.push({ code: BR.TOTAL_SUM, level: 'ERROR', lineNo: null, cells: keys.filter((k) => header[k].raw), message: `Taxable + tax + round off is ${money(sum)}, the bill's total says ${money(header.total.value as number)}.` });
      for (const k of keys) if (header[k].raw) header[k].state = 'ERROR';
    } else for (const k of keys) if (header[k].raw && header[k].state === 'OK' && tw.ocr) header[k].state = 'LOOK';
  } else for (const k of keys) if (header[k].raw && header[k].state === 'OK' && tw.ocr) header[k].state = 'LOOK';

  // the lines against the bill (the drawn charges with them, as charge lines are)
  const all = drawn.length ? [...work, ...drawn] : work;
  const amounts = all.map((w) => valueOf(w.line.cells.amount));
  const taxable = valueOf(header.taxable), tax = valueOf(header.tax), total = valueOf(header.total), ro = valueOf(header.roundOff) ?? 0;
  if (work.length && amounts.every((v) => v !== null)) {
    const sum = amounts.reduce((s, v) => s.plus(v as number), D(0));
    const targets = [taxable, taxable !== null && tax !== null ? D(taxable).plus(tax).toNumber() : null, total !== null ? D(total).minus(ro).toNumber() : null,
      // a drawn charge printed after the tax: lines + charges + tax + round off = total
      drawn.length && total !== null && tax !== null ? D(total).minus(ro).minus(tax).toNumber() : null].filter((v): v is number => v !== null);
    if (targets.length) {
      if (targets.some((t) => sum.minus(t).abs().lessThanOrEqualTo('0.011'))) {
        if (sumProven || !tw.ocr) for (const w of all) { const c = w.line.cells.amount; if (c && c.state === 'LOOK' && c.value !== null) c.state = 'OK'; }
      } else {
        const says = taxable ?? targets[0];
        checks.push({ code: BR.LINES_TOTAL, level: 'ERROR', lineNo: null, cells: taxable !== null ? ['taxable', 'total'] : ['total'], message: `The lines ${drawn.length ? 'and charges ' : ''}add up to ${money(sum)}, the bill says ${money(says)}: a line may be missing or misread.` });
      }
    }
  } else if (work.length && amounts.filter((v) => v === null).length === 1 && taxable !== null && sumProven) {
    // one amount unread and the bill's own total is proven: the rest of it is that line's (a drawn charge always has its amount;
    // one printed after the tax is not in the taxable value)
    const i = amounts.findIndex((v) => v === null);
    const rest = D(taxable).minus(amounts.reduce((s, v) => s.plus(v ?? 0), D(0))).plus(afterTax);
    const cell = all[i].line.cells.amount;
    // … unless what was read there (some digits) looks nothing like it: then the doubt is elsewhere and nothing is offered
    const seen = (cell?.raw ?? '').replace(/\D/g, '');
    const alike = !seen || editDistance(seen, rest.toFixed(2).replace('.', ''), 2) <= 2;
    if (cell && alike && rest.greaterThan(0) && !checks.some((c) => c.lineNo === all[i].line.lineNo && c.suggest?.cell === 'amount')) {
      checks.push({ code: BR.CELL_FROM_OTHERS, level: 'LOOK', lineNo: all[i].line.lineNo, cells: ['amount'], message: `Amount could not be read. The bill's taxable value less the other lines gives ${money(rest)}.`, suggest: { cell: 'amount', value: rest.toNumber() } });
    }
  }

  // GST % and the printed tax
  for (const w of work) {
    const g = w.line.cells.gst;
    if (g && typeof g.value === 'number' && !isGstRate(g.value)) { g.state = 'LOOK'; checks.push({ code: BR.GST_RATE, level: 'LOOK', lineNo: w.line.lineNo, cells: ['gst'], message: `Line ${w.line.lineNo}: ${g.value} % is not a GST rate.` }); }
  }
  // a drawn charge within the taxable value is taxed at a rate the bill does not print beside it: as for a charge line
  // without a GST %, the tax is not worked out from the lines then
  const taxed = afterTax.equals(drawnSum) ? work : all;
  if (tax !== null && work.length && taxed.every((w) => valueOf(w.line.cells.gst) !== null && valueOf(w.line.cells.amount) !== null)) {
    const on = work.reduce((s, w) => s.plus(D(valueOf(w.line.cells.amount) as number).times(valueOf(w.line.cells.gst) as number).div(100)), D(0));
    const within = work.reduce((s, w) => { const g = valueOf(w.line.cells.gst) as number; return s.plus(D(valueOf(w.line.cells.amount) as number).times(g).div(D(100).plus(g))); }, D(0));
    const tol = D('0.05').plus(D('0.02').times(work.length));
    if (on.minus(tax).abs().lessThanOrEqualTo(tol) || within.minus(tax).abs().lessThanOrEqualTo(tol)) {
      if (sumProven || !tw.ocr) for (const w of work) { const g = w.line.cells.gst; if (g && g.state === 'LOOK' && isGstRate(g.value as number)) g.state = 'OK'; }
    } else checks.push({ code: BR.TAX_SUM, level: 'LOOK', lineNo: null, cells: ['tax'], message: `GST worked out from the lines is ${money(on)}, the bill says ${money(tax)}.` });
  }
}

/**
 * The last word on the totals, after the QR has filled or confirmed what it could: a total nobody read is said, and while the
 * lines do not add up to the bill neither its taxable value nor its total stands as OK (whatever else agrees with them).
 */
export function closeTotals(header: BrHeader, checks: BrCheck[]): void {
  if (header.total.value === null && !checks.some((c) => c.lineNo === null && c.cells.includes('total') && c.suggest)) {
    header.total.state = 'ERROR';
    checks.push({ code: BR.CELL_UNREAD, level: 'ERROR', lineNo: null, cells: ['total'], message: 'The bill total could not be read. Type it from the bill.' });
  }
  if (checks.some((c) => c.code === BR.LINES_TOTAL)) for (const k of ['taxable', 'total'] as const) if (header[k].raw && header[k].state === 'OK') header[k].state = 'LOOK';
}

type TotalKey = 'taxable' | 'tax' | 'roundOff' | 'total';
export interface BrMinusMark { w: BrWorkLine; key: BrLineKey; dash: BrTok; /** a charge: named by its name, not a line number */ charge?: boolean }
const FIGURE_WORD: Record<string, string> = { qty: 'quantity', free: 'free quantity', mrp: 'MRP', rate: 'rate', amount: 'amount', taxable: 'taxable value', tax: 'tax', roundOff: 'round off', total: 'bill total' };

/**
 * A minus printed apart before a figure (owner 29-12-2026): the value stays the plus it was read as, for a look with the reason, unless
 * the bill's own sums prove the plus (the dash was a mark of the column then). What proves what:
 *   a total     taxable + tax + round off = total, and no other choice of signs of the marked figures fits as well
 *   an amount   all the lines and charges add up, to the paisa, to a printed total that is not in doubt itself
 *   qty, rate   that, and qty x rate = amount on its own line with the other of the two sure and without a minus
 *   free, MRP   nothing on a bill does
 * And not when the sums fit as well with a marked line as a minus (lines 1,055.00 = the total, but the taxable value is 955.00).
 * `totalSure` = the amount in words or the e-invoice QR says the same total. Runs last: no arithmetic after it makes a cell OK.
 */
export function checkMinus(header: BrHeader, marks: BrMinusMark[], totals: Partial<Record<TotalKey, BrTok>>, work: BrWorkLine[], drawn: BrWorkLine[], taxParts: number, totalSure: boolean, checks: BrCheck[]): void {
  const doubt = (cell: BrCell, dash: BrTok, lineNo: number | null, key: string, where: string): void => {
    cell.raw = `${dash.t} ${cell.raw}`;
    if (cell.state === 'OK') cell.state = 'LOOK';
    checks.push({ code: BR.MINUS_SIGN, level: 'LOOK', lineNo, cells: [key],
      message: `${where} ${/^\($/.test(dash.t) ? 'a bracket' : 'a minus sign'} stands before the ${FIGURE_WORD[key]} ("${cell.raw}"). It is read as ${key === 'qty' || key === 'free' ? cell.value : money(cell.value as number)}: check whether it is less than 0.` });
  };
  const all = [...work, ...drawn], amounts = all.map((w) => valueOf(w.line.cells.amount));
  const sum = amounts.length && amounts.every((v) => v !== null) ? amounts.reduce((s, v) => s.plus(v as number), D(0)) : null;
  const printed = (k: TotalKey) => header[k].raw !== '';
  const has = (k: TotalKey) => valueOf(header[k]) !== null;

  const odd = (['taxable', 'tax', 'roundOff', 'total'] as const).filter((k) => totals[k] && (valueOf(header[k]) ?? 0) > 0);
  const inDoubt = new Set<TotalKey>(odd), tol = D('0.005').times(taxParts).plus('0.001');
  if (totalSure) inDoubt.delete('total');
  // the lines stand in for a taxable value that is not printed, when none of them is in doubt itself
  const base = printed('taxable') ? valueOf(header.taxable) : marks.some((m) => m.key === 'amount') || !sum ? null : sum.toNumber();
  if (inDoubt.size && base !== null && has('total') && (!printed('tax') || has('tax')) && (!printed('roundOff') || has('roundOff'))) {
    const free = [...inDoubt], extras = printed('taxable') ? someOf(drawn.map((w) => valueOf(w.line.cells.amount)).filter((v): v is number => v !== null)) : [D(0)];
    // a charge a minus stands before may be a minus in the other choices of signs
    const extrasBelow = printed('taxable') ? someOf(drawn.map((w) => { const v = valueOf(w.line.cells.amount); return v !== null && marks.some((m) => m.w === w && m.key === 'amount') ? -v : v; }).filter((v): v is number => v !== null)) : [];
    const fits = (minus: number): boolean => {
      const v = (k: TotalKey) => D(k === 'taxable' ? base : valueOf(header[k]) ?? 0).times(minus & (1 << free.indexOf(k)) ? -1 : 1);     // not in `free`: 1 << -1 meets no bit used
      return (minus ? [...extras, ...extrasBelow] : extras).some((e) => v('taxable').plus(v('tax')).plus(v('roundOff')).plus(e).minus(v('total')).abs().lessThanOrEqualTo(tol));
    };
    if (fits(0) && !Array.from({ length: (1 << free.length) - 1 }, (_, i) => i + 1).some(fits)) inDoubt.clear();
  }
  for (const k of odd) if (inDoubt.has(k)) doubt(header[k], totals[k] as BrTok, null, k, 'On this bill');

  if (!marks.length) return;
  const sure = (k: TotalKey): Prisma.Decimal | null => (has(k) && !inDoubt.has(k) && header[k].state !== 'ERROR' ? D(valueOf(header[k]) as number) : null);
  const targetsOf = (read: typeof sure): Prisma.Decimal[] => {
    const taxable = read('taxable'), tax = read('tax'), total = read('total'), round = printed('roundOff') ? read('roundOff') : D(0);
    const net = total && round ? total.minus(round) : null;
    return [taxable, taxable && tax ? taxable.plus(tax) : null, net, net && tax ? net.minus(tax) : null].filter((t): t is Prisma.Decimal => t !== null);
  };
  const addsUp = sum !== null && targetsOf(sure).some((t) => t.toFixed(2) === sum.toFixed(2));
  // the marked lines that may as well be a minus: with some of them below 0 the sum is a printed total too (a doubtful one counts here)
  const below = new Set<BrWorkLine>();
  if (addsUp && sum) {
    const lines = [...new Set(marks.filter((m) => m.key === 'amount' || m.key === 'qty' || m.key === 'rate').map((m) => m.w))].filter((w) => (valueOf(w.line.cells.amount) ?? 0) > 0);
    const any = targetsOf((k) => (has(k) ? D(valueOf(header[k]) as number) : null)).map((t) => sum.minus(t).toNumber()), off = tol.toNumber() + 1e-6;
    const hits = (ws: BrWorkLine[]) => { const cut = 2 * ws.reduce((s, w) => s + (valueOf(w.line.cells.amount) as number), 0); if (any.some((a) => Math.abs(a - cut) <= off)) ws.forEach((w) => below.add(w)); };
    // every choice of up to 10 marked lines; of more, each alone, each pair and all together
    if (lines.length <= 10) for (let s = 1; s < 1 << lines.length; s++) hits(lines.filter((_, i) => s & (1 << i)));
    else { hits(lines); lines.forEach((w, i) => { hits([w]); lines.slice(i + 1).forEach((o) => hits([w, o])); }); }
  }
  const minusOn = (w: BrWorkLine, key: BrLineKey) => marks.some((m) => m.w === w && m.key === key);
  // judged on the states as they stand, before any of them is changed
  const open = marks.filter(({ w, key }) => {
    if (!addsUp || below.has(w)) return true;
    if (key === 'amount') return false;
    const other = key === 'qty' ? 'rate' : key === 'rate' ? 'qty' : null, { cells } = w.line;
    const q = valueOf(cells.qty), r = valueOf(cells.rate), a = valueOf(cells.amount);
    return !(other && cells[other]?.state === 'OK' && !minusOn(w, other) && q !== null && r !== null && a !== null && lineAdds(q, r, a, valueOf(cells.disc), valueOf(cells.gst)));
  });
  for (const { w, key, dash, charge } of open) doubt(w.line.cells[key] as BrCell, dash, w.line.lineNo, key, charge ? `Charge "${w.line.cells.name?.value ?? ''}":` : `Line ${w.line.lineNo}:`);
}

/** The serial numbers printed on the lines run 1, 2, 3 …: a jump means a line was not read. */
export function checkSerials(lines: BrLine[], checks: BrCheck[]): void {
  const withSl = lines.filter((l) => l.slPrinted !== null);
  if (withSl.length < Math.max(2, lines.length * 0.6)) return;
  let prev: BrLine | null = null;
  for (const l of lines) {
    if (l.slPrinted === null) continue;
    if (prev && l.slPrinted !== (prev.slPrinted as number) + lines.slice(lines.indexOf(prev) + 1, lines.indexOf(l) + 1).length)
      checks.push({ code: BR.LINE_MISSING, level: 'LOOK', lineNo: l.lineNo, cells: [], message: `The serial numbers go from ${prev.slPrinted} to ${l.slPrinted}: a line may not have been read.` });
    prev = l;
  }
}

/** The supplier GSTIN: check digit, and its state against IGST / CGST + SGST. */
export function checkGstin(gstins: BrGstin[], buyerGstin: string | null, taxKinds: { igst: boolean; cgstSgst: boolean }, checks: BrCheck[]): void {
  const sup = gstins.find((g) => g.role === 'SUPPLIER');
  if (!sup) return;
  if (!sup.valid) { checks.push({ code: BR.GSTIN_CHECK, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `The supplier GSTIN reads "${sup.raw}": its check digit is wrong. Pick the supplier by hand.` }); return; }
  if (sup.repaired) checks.push({ code: BR.GSTIN_REPAIRED, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `The supplier GSTIN reads "${sup.raw}"; ${sup.value} is the reading with a right check digit. Check the supplier.` });
  const ours = (buyerGstin ?? gstins.find((g) => g.role === 'BUYER' && g.valid)?.value ?? '').slice(0, 2);
  if (!/^\d{2}$/.test(ours)) return;
  const same = sup.value.slice(0, 2) === ours;
  if (same && taxKinds.igst && !taxKinds.cgstSgst) checks.push({ code: BR.GSTIN_STATE_TAX, level: 'LOOK', lineNo: null, cells: ['gstin', 'tax'], message: 'The supplier GSTIN is of our own state, but the bill charges IGST.' });
  if (!same && taxKinds.cgstSgst && !taxKinds.igst) checks.push({ code: BR.GSTIN_STATE_TAX, level: 'LOOK', lineNo: null, cells: ['gstin', 'tax'], message: 'The supplier GSTIN is of another state, but the bill charges CGST + SGST.' });
}

/** The e-invoice QR against the print. Agreeing values are sure; a difference is shown and the QR's value offered (its signature is not verified). */
export function applyQr(header: BrHeader, gstins: BrGstin[], qr: BrEInvoiceQr | null, lineCount: number, checks: BrCheck[]): void {
  if (!qr) return;
  const same = (a: unknown, b: unknown) => String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
  const pairs: ['billNo' | 'billDate' | 'total' | 'irn', string | number | null, string][] = [['billNo', qr.docNo, 'bill no'], ['billDate', qr.docDate, 'bill date'], ['total', qr.totalValue, 'total'], ['irn', qr.irn, 'IRN']];
  for (const [key, qv, word] of pairs) {
    if (qv === null) continue;
    const cell = header[key];
    if (cell.value === null) {
      // what was said about the unread print (an offered reading) is settled by the QR
      for (let i = checks.length - 1; i >= 0; i--) if (checks[i].lineNo === null && checks[i].cells.length === 1 && checks[i].cells[0] === key) checks.splice(i, 1);
      header[key] = { value: qv, raw: String(qv), page: cell.page, box: null, conf: 100, state: 'OK' };
      continue;
    }
    const agree = key === 'total' ? D(cell.value as number).minus(qv as number).abs().lessThanOrEqualTo('0.005') : same(cell.value, qv);
    if (agree) { if (cell.state === 'LOOK') cell.state = 'OK'; continue; }
    if (cell.state === 'OK') cell.state = 'LOOK';
    checks.push({ code: BR.QR_DIFFERS, level: 'LOOK', lineNo: null, cells: [key], message: `The e-invoice QR says ${word} ${qv}, the bill prints ${cell.value}.`, suggest: { cell: key, value: qv } });
  }
  const sup = gstins.find((g) => g.role === 'SUPPLIER');
  if (qr.sellerGstin && sup && sup.valid && sup.value !== qr.sellerGstin) checks.push({ code: BR.QR_DIFFERS, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `The e-invoice QR says supplier GSTIN ${qr.sellerGstin}, the bill prints ${sup.value}.`, suggest: { cell: 'gstin', value: qr.sellerGstin } });
  if (qr.itemCount !== null && lineCount > 0 && qr.itemCount !== lineCount) checks.push({ code: BR.QR_LINE_COUNT, level: 'LOOK', lineNo: null, cells: [], message: `The e-invoice QR counts ${qr.itemCount} items, ${lineCount} were read.` });
}
