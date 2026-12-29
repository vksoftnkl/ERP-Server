import type { BrCell, BrCheck, BrDrawnCharge, BrHeader, BrLayout, BrLayoutSpot, BrLine, BrLineCells, BrLineKey, BrPage, BrParsed, BrParseOptions, BrState } from './bill-read.types';
import { BR_LINE_KEYS } from './bill-read.types';
import { pageRows, unionBox, type BrPageRows, type BrRow, type BrTok } from './bill-read.rows';
import { brKey, parseBillDate, parseExpiry, parsePercent, readNumber, type BrNumberRead } from './bill-read.text';
import { lineAdds, readPageTable, readPageTableByLayout, signsUnproven, splitQtyUnit, UNIT_WORDS, type BrCol, type BrPageTable, type BrRawLine } from './bill-read.table';
import { drawnPicksFree, fillItemQtyRate, isChargeLine, isItemPicked, itemPickNames } from './bill-read.charges';
import { findDrawnCharges } from './bill-read.drawn';
import { amountInWords, BR_CONF_OK, cellOf, decodeEInvoiceQr, emptyCell, findAckNo, findBillNoAndDate, findGstins, findIrn, findSupplierName, minusOf, readSpot, readTotals, srcOf, type BrSrc, type BrTotalRead } from './bill-read.header';
import { applyQr, BR, checkGstin, checkLineArithmetic, checkMinus, checkSerials, checkTotals, closeTotals, type BrMinusMark, type BrTotalsWork, type BrWorkLine } from './bill-read.checks';
import { runSteps, runStepsAsync } from './bill-read.yield';

/**
 * OCR "Read bill" (Purchase Entry): the words of a bill → header, item lines, checks. Pure: no DB, no clock, no file names.
 * The supplier, the items, the duplicate-bill test and the waiting GRNs are the service's (bill-read.service.ts).
 */

const NUMBER_KEYS: BrLineKey[] = ['qty', 'free', 'mrp', 'rate', 'amount'];
const NEEDED: BrLineKey[] = ['name', 'qty', 'rate', 'amount'];

/** One line cell from its words. */
function lineCell(key: BrLineKey, toks: BrTok[], page: number, src: BrSrc, nums: Partial<Record<BrLineKey, BrNumberRead>>): BrCell {
  const ocr = src.ocr;
  if (!toks.length) return emptyCell(page, NEEDED.includes(key) ? 'ERROR' : 'OK');
  const texts = toks.map((t) => t.t);
  const raw = texts.join(' ');
  let value: BrCell['value'] = null;
  let doubt = false;
  if (NUMBER_KEYS.includes(key)) {
    const read = readNumber(texts);
    nums[key] = read;
    value = read.value;
    if (value !== null && value < 0) doubt = true;
  } else if (key === 'disc') { value = parsePercent(texts) ?? readNumber(texts).value; }
  else if (key === 'gst') value = parsePercent(texts);
  else if (key === 'expiry') value = parseExpiry(texts.join(''));
  else if (key === 'hsn') { value = raw.replace(/[^0-9A-Za-z]/g, '') || null; if (value && !/^(\d{4}|\d{6}|\d{8})$/.test(value)) doubt = true; }
  else if (key === 'barcode') { value = raw.replace(/\s+/g, '') || null; if (value && !/^\d{8,14}$/.test(value)) doubt = true; }
  else if (key === 'unit') { value = raw.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim() || null; if (value && ocr && !UNIT_WORDS.has(value)) doubt = true; }
  // A name, batch or code read from a picture is never vouched for here: nothing on the bill proves it, and a word the
  // reading dropped ("… Toothbrush" for "… Toothbrush 150 g") or swapped with full confidence ("90 mi" for "90 ml") leaves no trace.
  // The service raises a name to OK only when the line is tied to one of our items by barcode or the supplier's code.
  else { value = raw.replace(/\s+/g, ' ').trim() || null; if (ocr) doubt = true; }
  const cell = cellOf(toks, value, page, src);
  if (toks.some((t) => t.was)) cell.raw = toks.flatMap((t) => t.was ?? [t]).map((t) => t.t).join(' ');      // as the scan gave it, not the rupee sign put right
  // a unit is one of a short list of words: a fair read of one is enough
  if (key === 'unit' && value !== null && !doubt && src.ocr && !src.poor && cell.conf >= 60) cell.state = 'OK';
  if (value === null) cell.state = NEEDED.includes(key) ? 'ERROR' : 'LOOK';
  else if (doubt && cell.state === 'OK') cell.state = 'LOOK';
  return cell;
}

function totalCell(r: BrTotalRead | null, page: number, src: BrSrc): BrCell {
  if (!r) return emptyCell(page);
  return cellOf(r.toks, r.read.value, page, src);
}

const frac = (v: number, of: number): number => (of > 0 ? Math.round((v / of) * 10000) / 10000 : 0);
const spotOf = (label: string, cell: BrCell, pr: BrPageRows): BrLayoutSpot | null =>
  (cell.box && cell.page === pr.page ? { label, x: frac(cell.box.x, pr.width), y: frac(cell.box.y, pr.height), w: frac(cell.box.w, pr.width), h: frac(cell.box.h, pr.height) } : null);

/** The label printed left of a value on its row (what a taught spot remembers). */
function labelBefore(cell: BrCell, pr: BrPageRows): string {
  if (!cell.box || cell.page !== pr.page) return '';
  const box = cell.box;
  const row = pr.rows.find((r) => r.toks.some((t) => t.box.x === box.x && t.box.y === box.y));
  if (!row) return '';
  const before = row.toks.filter((t) => t.box.x + t.box.w <= box.x + 0.01 && /[A-Za-z]/.test(t.t));
  const out: BrTok[] = [];
  for (let i = before.length - 1; i >= 0 && out.length < 3; i--) {
    if (out.length && out[0].x0 - before[i].x1 > row.h * 2.5) break;
    out.unshift(before[i]);
  }
  return out.map((t) => t.t.replace(/[:.]+$/, '')).join(' ').trim();
}

/** The layout this bill was read by, as a starting point for the teach screen (fractions of the first table page). */
function layoutOf(table: BrPageTable, pr: BrPageRows, header: BrHeader, pages: BrPage[]): BrLayout {
  const cols = table.cols.filter((c) => c.meaning !== null);
  const edges = cols.map((c, i) => {
    const left = i === 0 ? c.x0 - pr.charW : (cols[i - 1].x1 + c.x0) / 2;
    const right = i === cols.length - 1 ? c.x1 + pr.charW : (c.x1 + cols[i + 1].x0) / 2;
    return { meaning: c.meaning, x0: Math.max(0, frac(left, pr.width)), x1: Math.min(1, frac(right, pr.width)) };
  });
  const rows: BrRow[] = [...(table.headRow ? [table.headRow] : []), ...table.lines.flatMap((l) => l.rows)];
  const box = unionBox(rows.flatMap((r) => r.toks));
  return {
    kind: pages.every((p) => p.source === 'PDF_TEXT') ? 'PDF' : 'SCAN',
    table: box ? { x0: frac(box.x, pr.width), y0: frac(box.y, pr.height), x1: frac(box.x + box.w, pr.width), y1: frac(box.y + box.h, pr.height) } : { x0: 0, y0: 0, x1: 1, y1: 1 },
    headWords: table.headRow ? table.headRow.toks.map((t) => t.t) : [],
    columns: edges,
    spots: { billNo: spotOf(labelBefore(header.billNo, pr), header.billNo, pr), billDate: spotOf(labelBefore(header.billDate, pr), header.billDate, pr), total: spotOf(labelBefore(header.total, pr), header.total, pr) },
  };
}

/** A bill of more lines than this is not read further (a posted bill teaches at most as many names: BR_POST_LIMITS.names). */
export const BR_MOST_LINES = 1000;
/** Whether a discount column says it is a percent: "Disc%", "Disc Per", "Disc Pct". */
const saysPercent = (c: BrCol | undefined): boolean => !!c && (c.pct || /(per|pct|percent|percentage)$/.test(brKey(c.head ?? '')));

/** The whole reading in one go. */
export const parseBill = (pages: BrPage[], opts: BrParseOptions = {}): BrParsed => runSteps(parseSteps(pages, opts));
/** The same, letting other requests in between two steps: what the route uses. */
export const parseBillAsync = (pages: BrPage[], opts: BrParseOptions = {}): Promise<BrParsed> => runStepsAsync(parseSteps(pages, opts));

/** One `yield` after each piece of work that may take some milliseconds (a page, a batch of lines). */
function* parseSteps(pages: BrPage[], opts: BrParseOptions): Generator<void, BrParsed> {
  const prs = opts.rows ?? [];
  for (let i = prs.length; i < pages.length; i++) { prs.push(pageRows(pages[i], i + 1)); yield; }
  const checks: BrCheck[] = [];

  // ── the item table, page after page ──
  let layoutUsed: BrParsed['layoutUsed'] = 'GENERAL';
  let tables: BrPageTable[] = [];
  const readAll = function* (byLayout: BrLayout | null): Generator<void, BrPageTable[]> {
    const out: BrPageTable[] = [];
    let carry: BrCol[] | null = null;
    for (const pr of prs) {
      const t: BrPageTable | null = byLayout ? (yield* readPageTableByLayout(pr, byLayout)) ?? (out.length ? yield* readPageTable(pr, carry) : null) : yield* readPageTable(pr, carry);
      yield;
      if (!t) { if (out.length) break; continue; }
      out.push(t);
      carry = t.cols;
      if (t.stop === 'TOTALS') break;
    }
    return out;
  };
  if (opts.layout) {
    tables = yield* readAll(opts.layout);
    if (tables.length && tables.some((t) => t.lines.length)) layoutUsed = 'GIVEN';
    else { tables = []; checks.push({ code: BR.LAYOUT_MISMATCH, level: 'LOOK', lineNo: null, cells: [], message: "This bill does not look like the supplier's saved layout, so it was read the general way." }); }
  }
  if (!tables.length) tables = yield* readAll(null);

  const work: BrWorkLine[] = [];
  const minus: BrMinusMark[] = [];                                                         // figures a minus stands apart before: see checkMinus
  const signed: { cells: BrLineCells; cell: BrCell; key: BrLineKey; toks: BrTok[] }[] = [];                   // the money cells: see signsUnproven
  const pushLine = (raw: BrRawLine, has: Set<string>, discPct: boolean) => {
    const src = srcOf(prs[raw.page - 1]);
    const nums: Partial<Record<BrLineKey, BrNumberRead>> = {};
    const cells = Object.fromEntries(BR_LINE_KEYS.map((k) => [k, has.has(k) ? lineCell(k, raw.toks[k] ?? [], raw.page, src, nums) : null])) as BrLineCells;
    const sl = (raw.toks.sl ?? []).map((t) => t.t.replace(/\D/g, '')).join('');
    if (src.ocr) for (const key of ['rate', 'mrp', 'amount'] as const) { const toks = raw.toks[key], cell = cells[key]; if (toks?.length && cell) signed.push({ cells, cell, key, toks }); }
    work.push({ line: { lineNo: work.length + 1, page: raw.page, slPrinted: /^\d{1,4}$/.test(sl) ? parseInt(sl, 10) : null, cells }, nums, ocr: src.ocr, discPct: discPct || (raw.toks.disc ?? []).some((t) => t.t.includes('%')) });
    noteMinus(raw, work[work.length - 1]);
  };
  const noteMinus = (raw: BrRawLine, w: BrWorkLine) => {
    for (const key of NUMBER_KEYS) { const dash = raw.toks[key]?.find((t) => t.minus)?.minus, v = w.line.cells[key]?.value; if (dash && typeof v === 'number' && v > 0) minus.push({ w, key, dash }); }
  };
  for (const t of tables) for (const raw of t.lines) splitQtyUnit(raw);   // "25NOS" in the Qty column
  const has = new Set<string>([...tables.flatMap((t) => t.cols.map((c) => c.meaning as string)), ...tables.flatMap((t) => t.lines.flatMap((l) => Object.keys(l.toks)))]);
  const found = tables.reduce((n, t) => n + t.lines.length, 0);
  for (const t of tables) {
    const discPct = saysPercent(t.cols.find((c) => c.meaning === 'disc'));
    for (const raw of t.lines) { if (work.length >= BR_MOST_LINES) break; pushLine(raw, has, discPct); if (work.length % 50 === 0) yield; }
  }
  const lines: BrLine[] = work.map((w) => w.line);
  if (!lines.length) checks.push({ code: BR.NO_TABLE, level: 'ERROR', lineNo: null, cells: [], message: 'No item lines could be found on this bill. Enter the lines by hand, or teach this supplier\'s layout.' });

  // ── header: page 1 above the table ──
  const first = prs[0];
  const firstTable = tables.find((t) => t.page === 1);
  const headRows = first ? (firstTable && firstTable.headIndex > 0 ? first.rows.slice(0, firstTable.headIndex) : first.rows) : [];
  const ocr1 = srcOf(first);
  const spots = layoutUsed === 'GIVEN' ? opts.layout?.spots : undefined;
  // a taught spot: its label on the page wins; its bare box is used only where the general reading found nothing
  const byLabel = findBillNoAndDate(headRows, ocr1, 1);
  const spotCell = (key: 'billNo' | 'billDate'): BrCell => {
    const spot = first ? readSpot(spots?.[key], first) : null;
    if (!spot || (!spot.byLabel && byLabel[key].value !== null)) return byLabel[key];
    if (key === 'billNo') {
      const v = spot.toks[0].t.replace(/^[:.#]+/, '').replace(/[,;:.]+$/, '');
      return /\d/.test(v) ? cellOf([spot.toks[0]], v, 1, ocr1) : byLabel[key];
    }
    for (const n of [1, 2, 3]) {
      const part = spot.toks.slice(0, n);
      const v = parseBillDate(part.map((t) => t.t).join(' ')) ?? parseBillDate(part.map((t) => t.t).join(''));
      if (v) return cellOf(part, v, 1, ocr1);
    }
    return byLabel[key];
  };
  const header: BrHeader = {
    billNo: spotCell('billNo'), billDate: spotCell('billDate'),
    total: emptyCell(1), taxable: emptyCell(1), tax: emptyCell(1), roundOff: emptyCell(1),
    irn: prs.map((pr) => findIrn(pr.rows, srcOf(pr), pr.page)).find((c) => c.value !== null) ?? emptyCell(1),
    ackNo: findAckNo(headRows, ocr1, 1),
  };
  let gstins = findGstins(headRows, ocr1.ocr, opts.buyerGstin ?? null);
  if (!gstins.some((g) => g.role === 'SUPPLIER')) gstins = prs.flatMap((pr) => findGstins(pr.rows, pr.source === 'OCR', opts.buyerGstin ?? null));

  // ── totals: below the table on its last page, and any page after ──
  const last = tables[tables.length - 1];
  const lastPr = last ? prs[last.page - 1] : prs[prs.length - 1];
  const totalRows: BrRow[] = last ? [...lastPr.rows.slice(last.stopIndex), ...prs.slice(last.page).flatMap((p) => p.rows)] : lastPr?.rows ?? [];
  const totalsOcr = srcOf(lastPr);
  yield;
  const totals = readTotals(totalRows, totalsOcr.ocr, lastPr?.charW ?? 1);
  const page = lastPr?.page ?? 1;
  header.taxable = totalCell(totals.taxable, page, totalsOcr);
  header.roundOff = totalCell(totals.roundOff, page, totalsOcr);
  header.total = totalCell(totals.total, page, totalsOcr);
  if (totals.totalDoubt && header.total.state === 'OK') header.total.state = 'LOOK';     // checkTotals makes it OK when taxable + tax + round off prove it
  const tw: BrTotalsWork = { reads: { taxable: totals.taxable?.read, roundOff: totals.roundOff?.read, total: totals.total?.read }, ocr: totalsOcr.ocr, taxParts: Math.max(1, totals.taxParts.length) };
  if (totals.taxParts.length) {
    const toks = totals.taxParts.flatMap((p) => p.r.toks);
    const all = totals.taxParts.every((p) => p.r.read.value !== null);
    const sum = (pick: (r: BrNumberRead) => number | null): number | null => {
      let cents = 0;
      for (const p of totals.taxParts) { const v = pick(p.r.read); if (v === null) return null; cents += Math.round(v * 100); }
      return cents / 100;
    };
    header.tax = cellOf(toks, all ? sum((r) => r.value) : null, page, totalsOcr);
    header.tax.raw = totals.taxParts.map((p) => p.r.toks.map((t) => t.t).join(' ')).join(' + ');
    const alt = all ? null : sum((r) => r.value ?? r.alts[0]?.value ?? null);
    tw.reads.tax = { value: header.tax.value as number | null, decimals: 2, alts: alt !== null ? [{ value: alt, why: totals.taxParts.some((p) => p.r.read.alts[0]?.why === 'FIX') ? 'FIX' : 'JOIN' }] : [] };
  } else if (totals.taxTotal) { header.tax = totalCell(totals.taxTotal, page, totalsOcr); tw.reads.tax = totals.taxTotal.read; }
  const oddTotals: Parameters<typeof checkMinus>[2] = { taxable: totals.taxable?.minus, roundOff: totals.roundOff?.minus, total: totals.total?.minus,
    tax: totals.taxParts.length ? totals.taxParts.find((p) => p.r.minus)?.r.minus : totals.taxTotal?.minus };
  if (spots?.total && lastPr) {
    const spot = readSpot(spots.total, lastPr);
    const tok = spot ? spot.toks[spot.toks.length - 1] : null;
    const read = tok ? readNumber([tok.t]) : null;
    if (tok && read && read.value !== null && (spot?.byLabel || header.total.value === null)) { header.total = cellOf([tok], read.value, page, totalsOcr); tw.reads.total = read; oddTotals.total = minusOf(lastPr.rows.find((r) => r.toks.includes(tok))?.toks ?? [], tok, read, lastPr.charW).minus; }
  }

  // the amount in words (Tally: "Amount Chargeable (in words)") is a second reading of the total: printed figure and words that
  // agree make it sure; an unread or other figure gives way to the words, for a look
  const words = amountInWords(totalRows);
  let wordsAgree = false;
  if (words) {
    if (typeof header.total.value === 'number' && Math.abs(header.total.value - words.value) < 0.005) wordsAgree = true;
    else {
      const was = header.total.value;
      header.total = cellOf(words.toks, words.value, page, totalsOcr, 'LOOK');
      oddTotals.total = undefined;
      header.total.raw = words.toks.map((t) => t.t).join(' ');
      tw.reads.total = { value: words.value, decimals: 2, alts: [] };
      checks.push({ code: BR.TOTAL_FROM_WORDS, level: 'LOOK', lineNo: null, cells: ['total'],
        message: was === null ? `The bill total is read from the amount in words: ${words.value.toFixed(2)}. Check it.`
          : `The amount in words says ${words.value.toFixed(2)}, the total figure reads ${was}: the words are taken. Check it.` });
    }
  }

  // ── charges drawn on the Teach (owner 28-12): printed outside the table; they count in the arithmetic below like charge lines ──
  const free = drawnPicksFree(lines, opts.picks ?? []);
  let drawn: BrDrawnCharge[] = [];
  const drawnMinus: { charge: BrDrawnCharge; dash: BrTok }[] = [];
  if (free.length) {
    const tableRows = new Set<BrRow>(tables.flatMap((t) => [...(t.headRow ? [t.headRow] : []), ...t.lines.flatMap((l) => l.rows)]));
    drawn = findDrawnCharges(free, { prs, tableRows, below: totalRows, lastPage: page, taken: totals.taken, minus: drawnMinus, firstLineNo: lines.length + 1,
      total: typeof header.total.value === 'number' ? header.total.value : null });
  }
  const drawnWork: BrWorkLine[] = drawn.map((d) => ({
    line: { lineNo: d.lineNo, page: d.page, slPrinted: null, cells: Object.fromEntries(BR_LINE_KEYS.map((k) => [k, k === 'name' ? d.name : k === 'amount' ? d.amount : null])) as BrLineCells },
    nums: {}, ocr: srcOf(prs[d.page - 1]).ocr }));

  // ── checks ──
  if (found > BR_MOST_LINES) checks.push({ code: BR.LINE_MISSING, level: 'ERROR', lineNo: null, cells: [], message: `This bill has ${found} lines; only the first ${BR_MOST_LINES} were read.` });
  // a row taught as an item that prints no qty and no rate (coordinator 28-12): qty 1 and rate = amount put in, for a look
  const itemNames = itemPickNames(opts.picks ?? []);
  const filled = new Set<BrWorkLine>(itemNames.size ? work.filter((w) => fillItemQtyRate(w, itemNames, checks)) : []);
  const toCheck = filled.size ? work.filter((w) => !filled.has(w)) : work;
  for (let i = 0; i < toCheck.length; i += 50) { checkLineArithmetic(toCheck.slice(i, i + 50), checks); yield; }
  checkTotals(header, tw, work, checks, drawnWork);
  checkSerials(lines, checks);
  const taxKinds = { igst: totals.igst, cgstSgst: totals.cgstSgst };
  checkGstin(gstins, opts.buyerGstin ?? null, taxKinds, checks);
  for (const key of ['billNo', 'billDate'] as const) {
    if (header[key].value === null) { header[key].state = 'ERROR'; }
  }
  const einvoice = pages.flatMap((p) => p.qr ?? []).map(decodeEInvoiceQr).find((q) => q !== null) ?? null;
  applyQr(header, gstins, einvoice, lines.length, checks);
  closeTotals(header, checks);
  if (wordsAgree && header.total.state === 'LOOK' && !checks.some((c) => c.level === 'ERROR' && c.cells.includes('total'))) header.total.state = 'OK';
  // A bill no read from a picture is never vouched for: it feeds the duplicate-bill test, and one misread character
  // ("DA-1181" for "DA-1187") would pass a bill that is already entered. Only the e-invoice QR saying the same makes it sure.
  if (ocr1.ocr && header.billNo.state === 'OK' && header.billNo.box !== null
      && !(einvoice?.docNo && String(header.billNo.value).trim().toUpperCase() === einvoice.docNo.trim().toUpperCase())) header.billNo.state = 'LOOK';
  for (const [key, word] of [['billNo', 'bill number'], ['billDate', 'bill date']] as const) {
    if (header[key].value === null) checks.push({ code: BR.CELL_UNREAD, level: 'ERROR', lineNo: null, cells: [key], message: `The ${word} could not be read. Type it from the bill.` });
  }
  if (opts.today && typeof header.billDate.value === 'string') {
    const days = (Date.parse(`${opts.today}T00:00:00Z`) - Date.parse(`${header.billDate.value}T00:00:00Z`)) / 86400000;
    if (days < 0 || days > 400) { header.billDate.state = worse(header.billDate.state, 'LOOK'); checks.push({ code: BR.DATE_DOUBT, level: 'LOOK', lineNo: null, cells: ['billDate'], message: days < 0 ? `The bill date ${header.billDate.value} is after today.` : `The bill date ${header.billDate.value} is more than 400 days old.` }); }
  }

  // a misread rupee sign that may be a minus or a digit is not sure because qty x rate fits; it is when every line's amount is
  // read and they add up to the taxable value or the total printed: one hidden minus or lost digit would show there
  const cents = lines.map((l) => (typeof l.cells.amount?.value === 'number' ? Math.round(l.cells.amount.value * 100) : NaN)).reduce((a, b) => a + b, 0);
  const addsUp = [oddTotals.taxable ? null : header.taxable, oddTotals.total ? null : header.total].some((c) => c && c.raw !== '' && typeof c.value === 'number' && Math.round(c.value * 100) === cents);
  // the sum proves the amounts only: a rate goes by its own line then, qty (read sure) x rate = that amount; an MRP by nothing
  const num = (c: BrCell | null) => (typeof c?.value === 'number' ? c.value : null);
  const proved = ({ key, cells }: (typeof signed)[number]): boolean => {
    if (!addsUp || key === 'mrp') return false;
    if (key === 'amount') return true;
    const q = num(cells.qty), rate = num(cells.rate), a = num(cells.amount);
    return cells.qty?.state === 'OK' && q !== null && rate !== null && a !== null && lineAdds(q, rate, a, num(cells.disc), num(cells.gst));
  };
  signsUnproven(signed).forEach((unproven, i) => { if (unproven && !proved(signed[i])) signed[i].cell.state = worse(signed[i].cell.state, 'LOOK'); });

  // charges printed as lines (owner 26-12): marked for the bill's Charges; they still count in the arithmetic above.
  // A line an item pick names exactly (Teach "Item", owner 28-12) stays an item line.
  for (const l of lines) if (isChargeLine(l) && !isItemPicked(l, itemNames)) l.charge = true;

  // the last word on a minus printed apart: nothing after it makes a cell OK
  if (minus.length || drawnMinus.length || Object.values(oddTotals).some((t) => t)) {
    const marks = [...minus.map((m) => ({ ...m, charge: !!m.w.line.charge })), ...drawnMinus.map(({ charge, dash }): BrMinusMark => ({ w: drawnWork[drawn.indexOf(charge)], key: 'amount', dash, charge: true }))];
    checkMinus(header, marks, oddTotals, work, drawnWork, tw.taxParts, wordsAgree || (einvoice?.totalValue != null && einvoice.totalValue === header.total.value), checks);
  }

  const general = layoutUsed === 'GENERAL' ? tables[0] : undefined;
  const supplierName = findSupplierName(headRows, ocr1.ocr);
  return { header, gstins, taxKinds, lines, drawn, checks, einvoice, supplierName, layoutUsed, detectedLayout: general ? layoutOf(general, prs[general.page - 1], header, pages) : null };
}

const RANK: Record<BrState, number> = { OK: 0, LOOK: 1, ERROR: 2 };
export const worse = (a: BrState, b: BrState): BrState => (RANK[a] >= RANK[b] ? a : b);
export { BR_CONF_OK };
