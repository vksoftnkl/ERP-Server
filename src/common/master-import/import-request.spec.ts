import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import { IsString, MaxLength } from 'class-validator';
import { setErrorWording } from '../error-wording/error-wording';
import type { ImportColumnSpec } from './import-columns';
import {
  assertBatch,
  assertHasRows,
  assertSameFile,
  hasNameColumn,
  matchOrRefuse,
  parseProblemRows,
  parseProblemsOrRefuse,
  problemsOfRefusal,
  rowList,
  validateImportDto,
} from './import-request';
import type { ImportSheet } from './import-types';

const spec = (key: string, header: string, aliases: string[] = []): ImportColumnSpec => ({
  key,
  header,
  aliases,
  kind: 'TEXT',
  always: false,
  mustType: false,
  required: false,
  hidden: false,
});
const SPECS = [spec('supName', 'Supplier name'), spec('supCity', 'City')];

const sheetOf = (headers: string[], rowNos: number[] = [2, 3]): ImportSheet => ({
  fileType: 'XLSX',
  sheets: ['Suppliers'],
  sheet: 'Suppliers',
  headers,
  rows: rowNos.map((rowNo) => ({ rowNo, cells: new Map([[0, `Name ${rowNo}`]]) })),
});

function bodyOf(fn: () => unknown): { status: number; body: Record<string, unknown> } {
  try {
    fn();
  } catch (error) {
    if (error instanceof HttpException) {
      return { status: error.getStatus(), body: error.getResponse() as Record<string, unknown> };
    }
    throw error;
  }
  throw new Error('no refusal');
}

class SampleDto {
  @IsString()
  @MaxLength(3)
  name!: string;
}

describe('master import request parts (Supplier Import plan rev 1 §5.0)', () => {
  afterEach(() => setErrorWording([], null));

  it('reads a row list: distinct, in order, digits only', () => {
    expect(rowList(' 3, 2,3 ,x, 10')).toEqual([3, 2, 10]);
    expect(rowList(null)).toEqual([]);
  });

  it('reads the problem rows, or null when not the list', () => {
    expect(parseProblemRows('[{"rowNo":4,"text":"bad"}]')).toEqual([{ rowNo: 4, text: 'bad' }]);
    expect(parseProblemRows('[]')).toBeNull();
    expect(parseProblemRows('[{"rowNo":"4","text":"bad"}]')).toBeNull();
    expect(parseProblemRows('nope')).toBeNull();
  });

  it('Item Import P1-E: the problem rows take the master cap (default 2,000)', () => {
    const many = JSON.stringify(Array.from({ length: 2001 }, (_, i) => ({ rowNo: i + 2, text: 'x' })));
    expect(parseProblemRows(many)).toBeNull();
    expect(parseProblemRows(many, 5000)).toHaveLength(2001);
    const { status, body } = bodyOf(() => parseProblemsOrRefuse('[]', 'ITEM_IMPORT', 5000));
    expect(status).toBe(400);
    expect(body).toMatchObject({
      errors: [{ code: 'ITEM_IMPORT_PROBLEMS_INVALID', message: 'problems must be JSON [{ "rowNo": <int>, "text": "…" }] with 1–5000 items' }],
    });
    expect(parseProblemsOrRefuse(many, 'ITEM_IMPORT', 5000)).toHaveLength(2001);
  });

  it('refuses bad problem rows with <prefix>_PROBLEMS_INVALID', () => {
    const { status, body } = bodyOf(() => parseProblemsOrRefuse('[]', 'SUPPLIER_IMPORT'));
    expect(status).toBe(400);
    expect(body).toMatchObject({
      message: 'Problem rows refused',
      errors: [
        {
          field: 'problems',
          code: 'SUPPLIER_IMPORT_PROBLEMS_INVALID',
          message: 'problems must be JSON [{ "rowNo": <int>, "text": "…" }] with 1–2000 items',
        },
      ],
    });
  });

  it('refuses an empty batch and one over the limit', () => {
    expect(bodyOf(() => assertBatch([], 'SUPPLIER_IMPORT', 200)).body).toMatchObject({
      message: 'No rows to import',
      errors: [{ field: 'rows', code: 'SUPPLIER_IMPORT_ROWS_MISSING', message: 'rows lists no row number' }],
    });
    const many = Array.from({ length: 201 }, (_, i) => i + 2);
    expect(bodyOf(() => assertBatch(many, 'SUPPLIER_IMPORT', 200)).body).toMatchObject({
      message: 'Too many rows at once',
      errors: [{ field: 'rows', code: 'SUPPLIER_IMPORT_BATCH_TOO_BIG', message: 'rows lists 201 rows; one call takes up to 200' }],
    });
    expect(() => assertBatch([2], 'SUPPLIER_IMPORT', 200)).not.toThrow();
  });

  it('refuses another file, or a row that is not a data row, with 409 FILE_CHANGED', () => {
    const sheet = sheetOf(['Supplier name']);
    const hash = bodyOf(() => assertSameFile('ABC', 'abd', sheet, [2], 'SUPPLIER_IMPORT'));
    expect(hash.status).toBe(409);
    expect(hash.body).toMatchObject({
      message: 'File changed',
      errors: [
        {
          field: 'fileHash',
          code: 'SUPPLIER_IMPORT_FILE_CHANGED',
          message: 'The file is not the one that was checked (fileHash differs)',
        },
      ],
    });
    expect(bodyOf(() => assertSameFile('abc', 'ABC', sheet, [2, 9], 'SUPPLIER_IMPORT')).body).toMatchObject({
      errors: [{ field: 'rows', message: 'Row 9 is not a data row of the sheet' }],
    });
    expect(() => assertSameFile('abc', 'ABC', sheet, [2, 3], 'SUPPLIER_IMPORT')).not.toThrow();
  });

  it('matches the header row; a header twice or no name column refuses the file', () => {
    const name = { codePrefix: 'SUPPLIER_IMPORT', key: 'supName', header: 'Supplier name' };
    expect(matchOrRefuse(sheetOf(['Supplier name', 'City']), SPECS, name).found).toEqual(new Set(['supName', 'supCity']));

    const twice = bodyOf(() => matchOrRefuse(sheetOf(['Supplier name', 'city', 'CITY']), SPECS, name));
    expect(twice.status).toBe(422);
    expect(twice.body).toMatchObject({
      message: 'Import file refused',
      errors: [
        {
          field: 'file',
          code: 'SUPPLIER_IMPORT_HEADER_TWICE',
          message: 'Two columns are both "CITY"',
          params: { column: 'CITY', sheet: 'Suppliers', sheets: ['Suppliers'] },
        },
      ],
    });
    expect(bodyOf(() => matchOrRefuse(sheetOf(['City']), SPECS, name)).body).toMatchObject({
      errors: [{ field: 'file', code: 'SUPPLIER_IMPORT_NO_NAME_COLUMN', message: 'Row 1 has no Supplier name column' }],
    });
    // Item Import rev 3: a sheet read with two header rows names both rows.
    expect(bodyOf(() => matchOrRefuse({ ...sheetOf(['City']), headerRow: 1 }, SPECS, name)).body).toMatchObject({
      errors: [{ field: 'file', code: 'SUPPLIER_IMPORT_NO_NAME_COLUMN', message: 'Rows 1 and 2 have no Supplier name column' }],
    });
  });

  it('II-C07: the refusals after the read carry the sheet read and every sheet of the file', () => {
    const name = { codePrefix: 'SUPPLIER_IMPORT', key: 'supName', header: 'Supplier name' };
    const notes: ImportSheet = { ...sheetOf(['Read me first']), sheets: ['Notes', 'My suppliers'], sheet: 'Notes' };
    expect(bodyOf(() => matchOrRefuse(notes, SPECS, name)).body).toMatchObject({
      errors: [{ code: 'SUPPLIER_IMPORT_NO_NAME_COLUMN', params: { sheet: 'Notes', sheets: ['Notes', 'My suppliers'] } }],
    });
    expect(bodyOf(() => assertHasRows({ ...notes, rows: [] }, 'SUPPLIER_IMPORT')).body).toMatchObject({
      errors: [{ code: 'SUPPLIER_IMPORT_NO_ROWS', params: { sheet: 'Notes', sheets: ['Notes', 'My suppliers'] } }],
    });
  });

  it('II-C07: hasNameColumn reads row 1 the way matchOrRefuse does (aliases, case)', () => {
    const isData = hasNameColumn([spec('supName', 'Supplier name', ['Party name']), spec('supCity', 'City')], 'supName');
    expect(isData(['SUPPLIER NAME', 'City'])).toBe(true);
    expect(isData(['Party name'])).toBe(true);
    expect(isData(['City', 'Mobile'])).toBe(false);
    expect(isData([])).toBe(false);
  });

  it('refuses a sheet with no data row', () => {
    const { status, body } = bodyOf(() => assertHasRows(sheetOf(['Supplier name'], []), 'SUPPLIER_IMPORT'));
    expect(status).toBe(422);
    expect(body).toMatchObject({
      errors: [{ field: 'file', code: 'SUPPLIER_IMPORT_NO_ROWS', message: 'The sheet has no data row under the header' }],
    });
  });

  it('turns a refused save into row problems, the name clash in its "offer=no" words', () => {
    setErrorWording(
      [
        { code: 'PURCHASE_SUPPLIER_NAME_EXISTS', lang: 'en', variant: '', title: 'Taken', line: 'Offered', todo: 't' },
        { code: 'PURCHASE_SUPPLIER_NAME_EXISTS', lang: 'en', variant: 'offer=no', title: 'Taken', line: 'Not offered', todo: 't' },
      ] as never,
      null,
    );
    const refusal = new ConflictException({
      success: false,
      message: 'Supplier name already exists for this company',
      errors: [
        { field: 'supName', code: 'PURCHASE_SUPPLIER_NAME_EXISTS', message: 'm', offer: 'yes', params: { holder: 'X', n: null } },
      ],
    });
    const codes = { rowFailedCode: 'SUPPLIER_IMPORT_ROW_FAILED', nameExistsCode: 'PURCHASE_SUPPLIER_NAME_EXISTS' };
    expect(problemsOfRefusal(refusal, SPECS, codes)).toEqual([
      {
        severity: 'ERROR',
        code: 'PURCHASE_SUPPLIER_NAME_EXISTS',
        field: 'supName',
        column: 'Supplier name',
        params: { holder: 'X' },
        title: 'Taken',
        line: 'Not offered',
        todo: 't',
      },
    ]);
    const plain = problemsOfRefusal(new BadRequestException('boom'), SPECS, codes);
    expect(plain).toEqual([{ severity: 'ERROR', code: 'SUPPLIER_IMPORT_ROW_FAILED', field: null, column: null, message: 'boom' }]);
  });

  it('puts the save object through the house pipe', async () => {
    await expect(validateImportDto({ name: 'x' }, SampleDto)).resolves.toMatchObject({ dto: { name: 'x' } });
    const refused = await validateImportDto({ name: 'toolong' }, SampleDto);
    expect('details' in refused && refused.details.map((d) => d.field)).toEqual(['name']);
    const extra = await validateImportDto({ name: 'x', extra: 1 }, SampleDto);
    expect('details' in extra && extra.details.map((d) => d.field)).toEqual(['extra']);
  });
});
