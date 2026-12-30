import * as ExcelJS from 'exceljs';
import { cellShown } from './import-cells';
import type { ImportColumnSpec } from './import-columns';
import type { ImportSheet, RawCell } from './import-types';

/**
 * Customer Import plan rev 3 §5.1 / §5.4 — writes the template (the data sheet with its header
 * only, "How to fill", "Lists") and the problem file (the same, with "Problem" and "Row" in
 * front and the rows sent). Lists are referenced by data validation with errorStyle 'warning',
 * so a value not in the list can still be typed (the check then names it). The digit / GSTIN
 * columns are text-formatted, so Excel keeps "09843011223" as typed.
 */

/** The data rows a template is formatted for (rows 2–2001), unless the spec says `dataRows`. */
export const TEMPLATE_DATA_ROWS = 2000;

const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };

export interface WorkbookColumn {
  header: string;
  /** Required header: shaded. */
  shaded: boolean;
  /** Text format ('@') on the data rows. */
  textFormat: boolean;
  /** The Lists column whose values this column picks from. */
  listName?: string | null;
  /** Opt-in (Item Import 29-12): a value not in the list may be typed; Excel says this and goes on with OK. */
  newValueNote?: string;
  width?: number;
  /** Item Import rev 3, opt-in: the header cell's fill (ARGB), in place of the `shaded` grey. */
  fill?: string;
}

export interface WorkbookList {
  name: string;
  values: string[];
}

/**
 * Item Import rev 3 (R3-8 / R3-9), opt-in: one block of the band row (row 1, merged over its
 * columns); `from` / `to` are indexes into `columns` (the problem file shifts them by its lead).
 */
export interface WorkbookBand {
  title: string;
  from: number;
  to: number;
  /** ARGB fill of the band cell. */
  fill: string;
  /** ARGB colour of its text. */
  color?: string;
}

export interface WorkbookSpec {
  sheetName: string;
  columns: WorkbookColumn[];
  /**
   * "How to fill": a header row and one row per column. `intro` (Item Import rev 3, R3-15, opt-in):
   * lines written above the header row (the short steps).
   */
  howTo?: { sheetName: string; headers: string[]; rows: string[][]; intro?: string[] };
  /**
   * Item Import rev 3, opt-in: a band row 1 over the column names, which then go in row 2 (the data
   * from row 3, the list validations too). Absent = one header row (Customer, Supplier).
   */
  bands?: WorkbookBand[];
  /**
   * Item Import rev 3 (R3-8), opt-in: these columns (indexes into `columns`) are one Excel outline
   * group, collapsed (hidden, outline level 1) behind the [+] above the sheet. `note` is written
   * in the band row of the column right after the group, where Excel draws the [+].
   */
  collapsed?: { from: number; to: number; note?: string };
  /** Item Import rev 3, opt-in: this many template columns stay frozen on the left (after the lead). */
  freezeColumns?: number;
  lists?: { sheetName: string; lists: WorkbookList[] };
  /** The problem file: these columns go in front of the template's ("Problem", "Row"). */
  lead?: string[];
  /** Data rows, one value per lead column then per template column. */
  rows?: RawCell[][];
  /**
   * Item Import P1-E: the data rows the list validations cover (rows 2 to dataRows + 1); default
   * TEMPLATE_DATA_ROWS (2,000), the master's row cap (5,000 for items).
   */
  dataRows?: number;
}

function columnLetter(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

type ValidationTarget = { dataValidations: { add(address: string, validation: ExcelJS.DataValidation): void } };

/** Rev 3 (R3-9): row 1, one merged, filled cell per band, shifted right by the lead columns. */
function writeBands(data: ExcelJS.Worksheet, spec: WorkbookSpec, leadCount: number): void {
  const bandRow = data.getRow(1);
  bandRow.height = 22;
  data.getRow(2).height = 45;
  for (const band of spec.bands ?? []) {
    const first = leadCount + band.from + 1;
    const last = leadCount + band.to + 1;
    if (band.to < band.from || first < 1) {
      continue;
    }
    if (last > first) {
      data.mergeCells(1, first, 1, last);
    }
    const cell = bandRow.getCell(first);
    cell.value = band.title;
    cell.font = { bold: true, ...(band.color ? { color: { argb: band.color } } : {}) };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: band.fill } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  }
}

export async function writeImportWorkbook(spec: WorkbookSpec): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NexERP';
  workbook.created = new Date();
  const lead = spec.lead ?? [];
  // Rev 3: a band row puts the names in row 2 and the data from row 3; none = row 1 / row 2.
  const banded = (spec.bands?.length ?? 0) > 0;
  const nameRow = banded ? 2 : 1;
  const frozen = banded || spec.freezeColumns
    ? { state: 'frozen' as const, ySplit: nameRow, ...(spec.freezeColumns ? { xSplit: lead.length + spec.freezeColumns } : {}) }
    : { state: 'frozen' as const, ySplit: 1 };
  const data = workbook.addWorksheet(spec.sheetName, { views: [frozen] });
  const headers = [...lead, ...spec.columns.map((column) => column.header)];
  const headerRow = data.getRow(nameRow);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    cell.font = { bold: true };
    const column = index >= lead.length ? spec.columns[index - lead.length] : null;
    if (column?.fill) {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: column.fill } };
    } else if (column?.shaded) {
      cell.fill = HEADER_FILL;
    }
    if (banded) {
      cell.alignment = { wrapText: true, vertical: 'middle' };
    }
  });
  if (banded) {
    writeBands(data, spec, lead.length);
  }
  headers.forEach((header, index) => {
    const column = index >= lead.length ? spec.columns[index - lead.length] : null;
    const width = column?.width ?? Math.min(40, Math.max(12, header.length + 4));
    data.getColumn(index + 1).width = index < lead.length && index === 0 ? 50 : width;
    if (column?.textFormat) {
      data.getColumn(index + 1).numFmt = '@';
    }
  });
  if (spec.collapsed) {
    // Rev 3 (R3-8): the outline group, collapsed; the sheet's outline level makes Excel show the bar.
    for (let index = spec.collapsed.from; index <= spec.collapsed.to; index += 1) {
      const column = data.getColumn(lead.length + index + 1);
      column.outlineLevel = 1;
      column.hidden = true;
    }
    data.properties.outlineLevelCol = 1;
    if (spec.collapsed.note) {
      const noteCell = data.getRow(1).getCell(lead.length + spec.collapsed.to + 2);
      noteCell.value = spec.collapsed.note;
      noteCell.font = { bold: true, italic: true, color: { argb: 'FF4B5563' } };
    }
  }
  (spec.rows ?? []).forEach((values, rowIndex) => {
    const row = data.getRow(rowIndex + nameRow + 1);
    values.forEach((value, index) => {
      if (value !== null && value !== '') {
        const column = index >= lead.length ? spec.columns[index - lead.length] : null;
        // A text column keeps its digits as text (no 9.84E+09, no lost leading 0).
        row.getCell(index + 1).value =
          column?.textFormat && typeof value === 'number' ? String(value) : value;
      }
    });
  });

  if (spec.howTo) {
    const howTo = workbook.addWorksheet(spec.howTo.sheetName);
    for (const line of spec.howTo.intro ?? []) {
      howTo.addRow([line]);
    }
    howTo.addRow(spec.howTo.headers).font = { bold: true };
    for (const row of spec.howTo.rows) {
      howTo.addRow(row);
    }
    howTo.columns.forEach((column, index) => {
      column.width = [28, 12, 60, 36][index] ?? 20;
    });
  }

  if (spec.lists) {
    const listSheet = workbook.addWorksheet(spec.lists.sheetName);
    const lastDataRow = Math.max(spec.dataRows ?? TEMPLATE_DATA_ROWS, (spec.rows ?? []).length) + nameRow;
    spec.lists.lists.forEach((list, listIndex) => {
      const letter = columnLetter(listIndex);
      listSheet.getCell(`${letter}1`).value = list.name;
      listSheet.getCell(`${letter}1`).font = { bold: true };
      list.values.forEach((value, index) => {
        listSheet.getCell(`${letter}${index + 2}`).value = value;
      });
      listSheet.getColumn(listIndex + 1).width = Math.min(40, Math.max(14, list.name.length + 4));
      if (list.values.length === 0) {
        return;
      }
      const sheetRef = `'${spec.lists!.sheetName.replace(/'/g, "''")}'`;
      const range = `${sheetRef}!$${letter}$2:$${letter}$${list.values.length + 1}`;
      spec.columns.forEach((column, index) => {
        if (column.listName !== list.name) {
          return;
        }
        const target = columnLetter(lead.length + index);
        (data as unknown as ValidationTarget).dataValidations.add(`${target}${nameRow + 1}:${target}${lastDataRow}`, {
          type: 'list',
          allowBlank: true,
          formulae: [range],
          showErrorMessage: true,
          errorStyle: column.newValueNote ? 'information' : 'warning',
          errorTitle: column.header,
          error: column.newValueNote ?? 'This is not in the list. It will be checked when the file is imported.',
        });
      });
    });
    // Protected with no password, so it is not edited by mistake.
    await listSheet.protect('', {});
  }

  const bytes = await workbook.xlsx.writeBuffer();
  return Buffer.from(bytes as unknown as ArrayBuffer);
}

/** The problem file's lead columns, in front of the template's. */
export const PROBLEM_FILE_LEAD = ['Problem', 'Row'];

/**
 * Supplier Import plan rev 1 §5.0 (P1-E, moved out of CustomerImportService.problemFile
 * unchanged) — the problem file's data rows: per problem row (sorted by row number) its text,
 * its row number, then the file's cells under this client's visible columns (`columns`, template
 * order) as typed; a DIGITS cell as its shown text (no 9.84E+09), a date as a date. Feed them to
 * writeImportWorkbook with `lead: PROBLEM_FILE_LEAD`.
 */
export function problemFileRows(
  problems: readonly { rowNo: number; text: string }[],
  sheet: ImportSheet,
  byIndex: ReadonlyMap<number, ImportColumnSpec>,
  columns: readonly ImportColumnSpec[],
): RawCell[][] {
  const byRow = new Map(sheet.rows.map((row) => [row.rowNo, row]));
  const indexOf = new Map([...byIndex].map(([index, spec]) => [spec.key, index]));
  return [...problems]
    .sort((a, b) => a.rowNo - b.rowNo)
    .map((problem) => {
      const sheetRow = byRow.get(problem.rowNo);
      return [
        problem.text,
        problem.rowNo,
        ...columns.map((spec) => {
          const index = indexOf.get(spec.key);
          const raw = index === undefined ? null : (sheetRow?.cells.get(index) ?? null);
          return raw === null ? null : raw instanceof Date ? raw : spec.kind === 'DIGITS' ? cellShown(raw) : raw;
        }),
      ];
    });
}
