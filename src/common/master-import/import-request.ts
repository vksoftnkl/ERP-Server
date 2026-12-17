import { BadRequestException, HttpException, type Type } from '@nestjs/common';
import { wordingFor } from '../error-wording/error-wording';
import { throwBadRequest, throwConflict, throwUnprocessable } from '../utils/module-shared.utils';
import { validateDto } from '../utils/request-payload-validation.util';
import { matchHeaders, type HeaderMatch, type ImportColumnSpec } from './import-columns';
import { IMPORT_MAX_ROWS } from './import-file.reader';
import { wordedProblem } from './import-problems';
import type { ImportProblem, ImportSheet } from './import-types';

/**
 * Supplier Import plan rev 1 §5.0 (P1-E) — the request parts every master import shares, moved
 * out of customer-import.service.ts unchanged: the row lists, the problem rows, the whole-request
 * refusals (`<prefix>_ROWS_MISSING`, `_BATCH_TOO_BIG`, `_FILE_CHANGED`, `_NO_NAME_COLUMN`,
 * `_HEADER_TWICE`, `_NO_ROWS`, `_PROBLEMS_INVALID`), a refused save as row problems, and the
 * DTO safety net's pipe.
 */

/** Splits "2, 3,4" into distinct row numbers, in the order sent. */
export function rowList(text: string | null | undefined): number[] {
  const out: number[] = [];
  for (const part of (text ?? '').split(',')) {
    const trimmed = part.trim();
    if (trimmed && /^\d+$/.test(trimmed)) {
      const n = Number.parseInt(trimmed, 10);
      if (!out.includes(n)) {
        out.push(n);
      }
    }
  }
  return out;
}

/**
 * The problems the problem file takes: `[{ rowNo, text }]`, 1–`maxRows` (default 2,000; Item
 * Import P1-E: the master's own row cap, 5,000 for items), or null when not that.
 */
export function parseProblemRows(
  text: string | null | undefined,
  maxRows: number = IMPORT_MAX_ROWS,
): { rowNo: number; text: string }[] | null {
  if (!text) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > maxRows) {
    return null;
  }
  const out: { rowNo: number; text: string }[] = [];
  for (const item of parsed) {
    if (
      !item ||
      typeof item !== 'object' ||
      !Number.isInteger((item as { rowNo?: unknown }).rowNo) ||
      typeof (item as { text?: unknown }).text !== 'string'
    ) {
      return null;
    }
    out.push({ rowNo: (item as { rowNo: number }).rowNo, text: (item as { text: string }).text });
  }
  return out;
}

/** parseProblemRows, or 400 `<prefix>_PROBLEMS_INVALID` (up to `maxRows`, default 2,000). */
export function parseProblemsOrRefuse(
  text: string | null | undefined,
  codePrefix: string,
  maxRows: number = IMPORT_MAX_ROWS,
): { rowNo: number; text: string }[] {
  const problems = parseProblemRows(text, maxRows);
  if (!problems) {
    throwBadRequest('Problem rows refused', [
      {
        field: 'problems',
        code: `${codePrefix}_PROBLEMS_INVALID`,
        message: `problems must be JSON [{ "rowNo": <int>, "text": "…" }] with 1–${maxRows} items`,
      },
    ]);
  }
  return problems;
}

/**
 * The house body of a refused save, as row problems in the card's codes. `nameExistsCode` (the
 * card's "name already used" code) is worded with its "offer=no" variant: no names are offered
 * in an import. A refusal with no error list is `rowFailedCode` with the server's message.
 */
export function problemsOfRefusal(
  error: HttpException,
  specs: readonly ImportColumnSpec[],
  codes: { rowFailedCode: string; nameExistsCode: string },
): ImportProblem[] {
  const body = error.getResponse();
  const errors =
    typeof body === 'object' && body !== null && Array.isArray((body as { errors?: unknown }).errors)
      ? ((body as { errors: Record<string, unknown>[] }).errors)
      : [];
  if (errors.length === 0) {
    return [wordedProblem({ severity: 'ERROR', code: codes.rowFailedCode, message: error.message })];
  }
  return errors.map((detail) => {
    const code = typeof detail.code === 'string' ? detail.code : codes.rowFailedCode;
    const field = typeof detail.field === 'string' ? detail.field : null;
    const column = specs.find((spec) => spec.key === field)?.header ?? null;
    const params =
      detail.params && typeof detail.params === 'object'
        ? Object.fromEntries(
            Object.entries(detail.params as Record<string, unknown>)
              .filter(([, value]) => value !== null && value !== undefined)
              .map(([key, value]) => [key, String(value)]),
          )
        : undefined;
    const problem: ImportProblem = {
      severity: 'ERROR',
      code,
      field,
      column,
      ...(params ? { params } : {}),
    };
    // A name taken since the check: the card's "offer=no" words (no names are offered here).
    const words = wordingFor(code === codes.nameExistsCode ? { ...detail, offer: 'no' } : detail);
    if (words) {
      problem.title = words.title;
      problem.line = words.line;
      problem.todo = words.todo;
    }
    return problem;
  });
}

/** The import call's row numbers: 400 `<prefix>_ROWS_MISSING` when none, `_BATCH_TOO_BIG` over `max`. */
export function assertBatch(wanted: readonly number[], codePrefix: string, max: number): void {
  if (wanted.length === 0) {
    throwBadRequest('No rows to import', [
      { field: 'rows', code: `${codePrefix}_ROWS_MISSING`, message: 'rows lists no row number' },
    ]);
  }
  if (wanted.length > max) {
    throwBadRequest('Too many rows at once', [
      {
        field: 'rows',
        code: `${codePrefix}_BATCH_TOO_BIG`,
        message: `rows lists ${wanted.length} rows; one call takes up to ${max}`,
      },
    ]);
  }
}

/** The fileHash the check answered, and only data rows of that file (409 `<prefix>_FILE_CHANGED`). */
export function assertSameFile(
  hash: string,
  sent: string,
  sheet: ImportSheet,
  rowNos: readonly number[],
  codePrefix: string,
): void {
  const rows = new Set(sheet.rows.map((row) => row.rowNo));
  const stray = rowNos.find((rowNo) => !rows.has(rowNo));
  if (hash.toLowerCase() !== sent.toLowerCase() || stray !== undefined) {
    throwConflict('File changed', [
      {
        field: hash.toLowerCase() !== sent.toLowerCase() ? 'fileHash' : 'rows',
        code: `${codePrefix}_FILE_CHANGED`,
        message:
          hash.toLowerCase() !== sent.toLowerCase()
            ? 'The file is not the one that was checked (fileHash differs)'
            : `Row ${stray} is not a data row of the sheet`,
      },
    ]);
  }
}

/**
 * The reader's `isDataSheet` for a master (II-C07, 14-12): the row holds its name column, read the
 * way `matchOrRefuse` reads it. Item Import rev 3 (R3-9): the reader asks it of row 1 and, with two
 * header rows, of row 2 too (the names under the band).
 */
export function hasNameColumn(
  specs: readonly ImportColumnSpec[],
  nameKey: string,
): (headers: readonly string[]) => boolean {
  return (headers) => matchHeaders(headers, specs).found.has(nameKey);
}

/**
 * The sheet read and every sheet of the file (II-C07, 14-12), on each refusal raised after the
 * workbook was read, so the screen can fill its Sheet box and the user can pick another sheet.
 */
function sheetParams(sheet: ImportSheet): { sheet: string; sheets: string[] } {
  return { sheet: sheet.sheet, sheets: sheet.sheets };
}

/**
 * The header row matched; a header twice (`<prefix>_HEADER_TWICE`), or no name column
 * (`<prefix>_NO_NAME_COLUMN`, "Row 1 has no <nameHeader> column"), refuses the file.
 */
export function matchOrRefuse(
  sheet: ImportSheet,
  specs: readonly ImportColumnSpec[],
  name: { codePrefix: string; key: string; header: string },
): HeaderMatch {
  const match = matchHeaders(sheet.headers, specs);
  if (match.twice !== null) {
    throwUnprocessable('Import file refused', [
      {
        field: 'file',
        code: `${name.codePrefix}_HEADER_TWICE`,
        message: `Two columns are both "${match.twice}"`,
        params: { column: match.twice, ...sheetParams(sheet) },
      },
    ]);
  }
  if (!match.found.has(name.key)) {
    throwUnprocessable('Import file refused', [
      {
        field: 'file',
        code: `${name.codePrefix}_NO_NAME_COLUMN`,
        // Item Import rev 3 (R3-9): a two-header-row read looked at rows 1 and 2.
        message: sheet.headerRow === undefined ? `Row 1 has no ${name.header} column` : `Rows 1 and 2 have no ${name.header} column`,
        params: sheetParams(sheet),
      },
    ]);
  }
  return match;
}

/** A check needs at least one data row (422 `<prefix>_NO_ROWS`). */
export function assertHasRows(sheet: ImportSheet, codePrefix: string): void {
  if (sheet.rows.length === 0) {
    throwUnprocessable('Import file refused', [
      {
        field: 'file',
        code: `${codePrefix}_NO_ROWS`,
        message: 'The sheet has no data row under the header',
        params: sheetParams(sheet),
      },
    ]);
  }
}

/** The save's object through the house pipe: the DTO, or the refused fields. */
export async function validateImportDto<T extends object>(
  dto: Record<string, unknown>,
  cls: Type<T>,
): Promise<{ dto: T } | { details: { field?: string | null }[] }> {
  try {
    return { dto: await validateDto(dto, cls) };
  } catch (error) {
    if (error instanceof BadRequestException) {
      const body = error.getResponse() as { errors?: { field?: string | null }[] };
      return { details: Array.isArray(body.errors) && body.errors.length > 0 ? body.errors : [{ field: null }] };
    }
    throw error;
  }
}
