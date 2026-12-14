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
  width?: number;
}

export interface WorkbookList {
  name: string;
  values: string[];
}

export interface WorkbookSpec {
  sheetName: string;
  columns: WorkbookColumn[];
  /** "How to fill": a header row and one row per column. */
  howTo?: { sheetName: string; headers: string[]; rows: string[][] };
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

export async function writeImportWorkbook(spec: WorkbookSpec): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NexERP';
  workbook.created = new Date();
  const data = workbook.addWorksheet(spec.sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
  const lead = spec.lead ?? [];
  const headers = [...lead, ...spec.columns.map((column) => column.header)];
  const headerRow = data.getRow(1);
  headers.forEach((header, index) => {
    const cell = headerRow.getCell(index + 1);
    cell.value = header;
    cell.font = { bold: true };
    const column = index >= lead.length ? spec.columns[index - lead.length] : null;
    if (column?.shaded) {
      cell.fill = HEADER_FILL;
    }
  });
  headers.forEach((header, index) => {
    const column = index >= lead.length ? spec.columns[index - lead.length] : null;
    const width = column?.width ?? Math.min(40, Math.max(12, header.length + 4));
    data.getColumn(index + 1).width = index < lead.length && index === 0 ? 50 : width;
    if (column?.textFormat) {
      data.getColumn(index + 1).numFmt = '@';
    }
  });
  (spec.rows ?? []).forEach((values, rowIndex) => {
    const row = data.getRow(rowIndex + 2);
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
    const lastDataRow = Math.max(spec.dataRows ?? TEMPLATE_DATA_ROWS, (spec.rows ?? []).length) + 1;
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
        (data as unknown as ValidationTarget).dataValidations.add(`${target}2:${target}${lastDataRow}`, {
          type: 'list',
          allowBlank: true,
          formulae: [range],
          showErrorMessage: true,
          errorStyle: 'warning',
          errorTitle: column.header,
          error: 'This is not in the list. It will be checked when the file is imported.',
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
