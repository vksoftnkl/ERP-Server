import { deflateRawSync } from 'node:zlib';
import * as ExcelJS from 'exceljs';
import { zipEntries } from 'src/common/master-import/import-file.reader';
import { inflateRawSync } from 'node:zlib';
import { plainNumber, type BrGrid, type BrGridCell, type BrSheetFile } from '../bill-read.sheet-file';
import { gstinCheckChar } from '../bill-read.text';

/** Made-up sheets for the specs of Read bill from Excel. Nothing here comes from a real bill. */
export type V = string | number | null | BrGridCell;
const cell = (v: V): BrGridCell | null => (v === null || v === '' ? null : typeof v === 'number' ? { k: 'N', t: plainNumber(v), n: v } : typeof v === 'string' ? { k: 'T', t: v } : v);
export const F = (formula: string): BrGridCell => ({ k: 'F', t: formula, formula });
export const E = (t = '#N/A'): BrGridCell => ({ k: 'E', t });
export const day = (iso: string): BrGridCell => ({ k: 'D', t: iso.split('-').reverse().join('-'), iso, n: 1 });
export const sum = (n: number, formula = '=SUM(F2:F9)'): BrGridCell => ({ k: 'N', t: plainNumber(n), n, formula });

export function grid(rows: V[][], rest: Partial<BrGrid> = {}): BrGrid {
  const cells = rows.map((r) => r.map(cell));
  return { name: 'Bill', hidden: false, rows: cells, used: cells.filter((r) => r.some((c) => c)).length, merges: [], hiddenParts: false, cut: false, ...rest };
}
export const file = (rows: V[][], rest: Partial<BrGrid> = {}, type: BrSheetFile['type'] = 'XLSX'): BrSheetFile => ({ type, date1904: false, sheets: [grid(rows, rest)] });

const first14 = '33ABCDE1234F1Z';
/** A made-up GSTIN with a right check digit. */
export const GSTIN = first14 + gstinCheckChar(first14);
const other14 = '33PQRSX5678K1Z';
export const OUR_GSTIN = other14 + gstinCheckChar(other14);

/** Bill no, date and total above the table, as most sheets have them. */
export const top = (total: V = null): V[][] => [['Supplier', 'Demo Traders'], ['Bill No', 'D/418'], ['Bill Date', day('2026-12-26')], ['Bill Total', total], []];
export const HEAD = ['Sl', 'Item name', 'HSN', 'Qty', 'Rate', 'Amount'];

export async function xlsx(build: (wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  build(wb);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** A zip of the given parts. `declared` = the unpacked size the directory claims, when it should lie. */
export function zip(parts: Record<string, string | Buffer>, opts: { declared?: number; encrypted?: boolean } = {}): Buffer {
  const files: Buffer[] = [], dir: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(parts)) {
    const plain = Buffer.from(content as string), data = deflateRawSync(plain), n = Buffer.from(name);
    const local = Buffer.alloc(30), central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(opts.encrypted ? 1 : 0, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(opts.declared ?? plain.length, 22); local.writeUInt16LE(n.length, 26);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(opts.declared ?? plain.length, 24);
    central.writeUInt16LE(n.length, 28); central.writeUInt32LE(offset, 42);
    files.push(local, n, data); dir.push(central, n);
    offset += 30 + n.length + data.length;
  }
  const d = Buffer.concat(dir), end = Buffer.alloc(22), count = Object.keys(parts).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(d.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, d, end]);
}
/** The parts of a workbook, to change one and zip them again. */
export function unzip(buffer: Buffer): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of zipEntries(buffer) ?? []) {
    const at = e.localOffset, nameEnd = at + 30 + buffer.readUInt16LE(at + 26), from = nameEnd + buffer.readUInt16LE(at + 28);
    const data = buffer.subarray(from, from + e.compressedSize);
    out[buffer.toString('utf8', at + 30, nameEnd)] = (e.method === 8 ? inflateRawSync(data) : data).toString('utf8');
  }
  return out;
}

export async function refusal(run: () => unknown): Promise<{ status: number; code: string }> {
  try { await run(); } catch (error) {
    const e = error as { getStatus(): number; getResponse(): { errors: { code: string }[] } };
    if (typeof e.getStatus !== 'function') throw error;
    return { status: e.getStatus(), code: e.getResponse().errors[0].code };
  }
  throw new Error('It was not refused');
}
