import type { BrCell, BrParsed, BrValue } from '../bill-read.types';

/**
 * Scores a parsed sample bill against its truth file (spec/fixtures/*.truth.json): per cell
 *   right        the value is the printed one (rightLook = right, but shown for a look)
 *   offered      nothing was written into the cell, and a check offers the right value
 *   missing      nothing read, nothing (right) offered
 *   wrongFlagged a wrong value, shown as LOOK / ERROR
 *   wrongOk      a wrong value shown as OK: the harmful kind, must stay 0
 * The truth's own date / number formats are parsed here, apart from the parser's code.
 */
export interface BrTruth { file: string; gstin: string; bill_no: string; date_printed: string; taxable: string; tax: string; round_off: string; total: string; columns: string[]; lines: Record<string, string | number>[] }
export interface BrTally { right: number; rightLook: number; offered: number; missing: number; wrongFlagged: number; wrongOk: number; /** a check offered a value that is not the printed one */ wrongOffer: number }
export interface BrScore { cells: BrTally; header: BrTally; linesRead: number; linesTruth: number; detail: string[] }

const tally = (): BrTally => ({ right: 0, rightLook: 0, offered: 0, missing: 0, wrongFlagged: 0, wrongOk: 0, wrongOffer: 0 });
const numOf = (s: string): number => Number(String(s).replace(/,/g, '').replace(/%$/, ''));
const MON: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
function truthDate(s: string): string {
  const p = s.split(/[-/.]/);
  const y = p[2].length === 2 ? `20${p[2]}` : p[2];
  const m = MON[p[1].toLowerCase()] ?? p[1].padStart(2, '0');
  return `${y}-${m}-${p[0].padStart(2, '0')}`;
}
const NUMERIC = new Set(['qty', 'free', 'mrp', 'rate', 'disc', 'gst', 'amount']);

function wanted(key: string, v: string): BrValue {
  if (NUMERIC.has(key)) return numOf(v);
  if (key === 'expiry') { const [m, y] = v.split('/'); return `20${y}-${m.padStart(2, '0')}`; }
  if (key === 'unit') return v.toUpperCase();
  return v;
}
/** Text is compared without its spaces ("100g" = "100 g"): a lost space changes no item. */
const same = (a: BrValue, b: BrValue, slack = 0): boolean => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.0005 + slack : String(a).replace(/\s+/g, '') === String(b).replace(/\s+/g, ''));

function judge(t: BrTally, detail: string[], where: string, want: BrValue, cell: BrCell | null | undefined, offered: BrValue | undefined, slack = 0): void {
  if (offered !== undefined && !same(offered, want, slack)) { t.wrongOffer++; detail.push(`${where}: WRONG OFFER ${offered} want=${want}`); }
  if (cell && cell.value === null && cell.raw === '' && (want === 0 || want === '')) { t.right++; return; }      // printed blank = nothing
  if (!cell || cell.value === null) {
    if (offered !== undefined && same(offered, want, slack)) { t.offered++; return; }
    t.missing++;
    detail.push(`${where}: MISSING want=${want} raw="${cell?.raw ?? ''}"${offered !== undefined ? ` (offered ${offered})` : ''}`);
    return;
  }
  if (same(cell.value, want, slack)) { if (cell.state === 'OK') t.right++; else { t.rightLook++; detail.push(`${where}: right but ${cell.state} (${cell.value}, conf ${cell.conf})`); } return; }
  if (cell.state === 'OK') { t.wrongOk++; detail.push(`${where}: WRONG SHOWN OK got=${cell.value} want=${want} raw="${cell.raw}" conf ${cell.conf}`); }
  else { t.wrongFlagged++; detail.push(`${where}: wrong (${cell.state}) got=${cell.value} want=${want} raw="${cell.raw}" conf ${cell.conf}`); }
}

export function scoreBill(parsed: BrParsed, truth: BrTruth): BrScore {
  const s: BrScore = { cells: tally(), header: tally(), linesRead: parsed.lines.length, linesTruth: truth.lines.length, detail: [] };
  const offer = (lineNo: number | null, cell: string) => parsed.checks.find((c) => c.lineNo === lineNo && c.suggest?.cell === cell)?.suggest?.value;
  truth.lines.forEach((tl, i) => {
    const line = parsed.lines[i];
    for (const col of truth.columns) {
      if (col === 'sl') continue;
      const key = col === 'exp' ? 'expiry' : col;
      judge(s.cells, s.detail, `L${i + 1}.${key}`, wanted(key, String(tl[col])), line?.cells[key as keyof typeof line.cells], line ? offer(line.lineNo, key) : undefined);
    }
  });
  for (const extra of parsed.lines.slice(truth.lines.length)) s.detail.push(`EXTRA LINE ${extra.lineNo}: ${extra.cells.name?.raw ?? ''}`);
  const h = parsed.header;
  judge(s.header, s.detail, 'H.billNo', truth.bill_no, h.billNo, offer(null, 'billNo'));
  judge(s.header, s.detail, 'H.billDate', truthDate(truth.date_printed), h.billDate, offer(null, 'billDate'));
  judge(s.header, s.detail, 'H.total', numOf(truth.total), h.total, offer(null, 'total'));
  judge(s.header, s.detail, 'H.taxable', numOf(truth.taxable), h.taxable, offer(null, 'taxable'));
  // the truth's tax is the unrounded sum; a bill prints CGST and SGST each rounded to the paisa, so their sum may be 0.01 off it
  judge(s.header, s.detail, 'H.tax', numOf(truth.tax), h.tax, offer(null, 'tax'), 0.011);
  judge(s.header, s.detail, 'H.roundOff', numOf(truth.round_off), h.roundOff, offer(null, 'roundOff'));
  const sup = parsed.gstins.find((g) => g.role === 'SUPPLIER');
  judge(s.header, s.detail, 'H.gstin', truth.gstin, sup ? { value: sup.value, raw: sup.raw, page: sup.page, box: sup.box, conf: sup.conf, state: sup.valid && !sup.repaired ? 'OK' : 'LOOK' } : null, undefined);
  return s;
}

const show = (t: BrTally): string => `right ${t.right}+${t.rightLook}look offered ${t.offered} missing ${t.missing} wrong ${t.wrongFlagged} WRONG-OK ${t.wrongOk} wrong-offer ${t.wrongOffer}`;
export const fmtScore = (name: string, s: BrScore): string => `${name.padEnd(26)} lines ${s.linesRead}/${s.linesTruth} | cells: ${show(s.cells)} | header: ${show(s.header)}`;
