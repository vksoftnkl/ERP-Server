import { setErrorWording } from '../error-wording/error-wording';
import type { ImportColumnSpec } from './import-columns';
import {
  addedOnText,
  applyDtoRefusal,
  countRows,
  fileNotes,
  rowStatusOf,
  wordedProblem,
  type RefusableRow,
} from './import-problems';

describe('master import row problems (Supplier Import plan rev 1 §5.0)', () => {
  afterEach(() => setErrorWording([], null));

  it('Item Import P1-E: a severity=ERROR variant is picked by the problem severity', () => {
    setErrorWording(
      [
        { code: 'X_BELOW', lang: 'en', variant: '', title: 'Below', line: '{column} low', todo: 'Imports after your Yes.' },
        { code: 'X_BELOW', lang: 'en', variant: 'severity=ERROR', title: 'Below', line: '{column} low', todo: 'Raise it.' },
      ] as never,
      null,
    );
    expect(wordedProblem({ severity: 'WARNING', code: 'X_BELOW', column: 'Retail price' }).todo).toBe('Imports after your Yes.');
    expect(wordedProblem({ severity: 'ERROR', code: 'X_BELOW', column: 'Retail price' }).todo).toBe('Raise it.');
    // The severity is not a param: the answer keeps only column / params.
    expect(wordedProblem({ severity: 'ERROR', code: 'X_BELOW', column: 'Retail price' }).params).toEqual({
      column: 'Retail price',
    });
  });

  it('words a problem from the catalogue, the column as a placeholder', () => {
    setErrorWording(
      [{ code: 'X_TOO_LONG', lang: 'en', variant: '', title: 'Too long', line: '{column} over {max}', todo: 'Cut it' }] as never,
      null,
    );
    expect(
      wordedProblem({ severity: 'ERROR', code: 'X_TOO_LONG', field: 'supCity', column: 'City', params: { max: '100' } }),
    ).toEqual({
      severity: 'ERROR',
      code: 'X_TOO_LONG',
      field: 'supCity',
      column: 'City',
      params: { column: 'City', max: '100' },
      title: 'Too long',
      line: 'City over 100',
      todo: 'Cut it',
    });
    expect(wordedProblem({ severity: 'NOTE', code: 'X_NONE', message: 'm' })).toEqual({
      severity: 'NOTE',
      code: 'X_NONE',
      field: null,
      column: null,
      message: 'm',
    });
  });

  it('ranks a row: DUPLICATE, then the worst severity; a NOTE changes nothing', () => {
    const p = (severity: 'ERROR' | 'WARNING' | 'NOTE') => ({ severity, code: 'c' });
    expect(rowStatusOf([], null)).toBe('READY');
    expect(rowStatusOf([p('NOTE')], null)).toBe('READY');
    expect(rowStatusOf([p('WARNING'), p('NOTE')], null)).toBe('WARNING');
    expect(rowStatusOf([p('WARNING'), p('ERROR'), p('WARNING')], null)).toBe('ERROR');
    expect(rowStatusOf([p('ERROR')], { severity: 'DUPLICATE', code: 'd' })).toBe('DUPLICATE');
  });

  it('writes a created-on as dd/MM/yyyy in India time', () => {
    expect(addedOnText(new Date('2026-12-08T20:00:00Z'))).toBe('09/12/2026');
    expect(addedOnText(null)).toBe('');
    expect(addedOnText(new Date('x'))).toBe('');
  });

  it('counts the rows, the renamed READY / WARNING ones and the looks-same ones', () => {
    const row = (status: 'READY' | 'WARNING' | 'ERROR' | 'DUPLICATE', renamed = false, looksSame = false) => ({
      status,
      filled: (renamed ? { supName: 'RENAMED' } : {}) as Record<string, string>,
      looksSame,
    });
    expect(
      countRows(
        [row('READY', true), row('WARNING', true, true), row('ERROR', true), row('DUPLICATE'), row('READY')],
        'supName',
      ),
    ).toEqual({ all: 5, ready: 2, warning: 1, duplicate: 1, error: 1, renamed: 2, looksSame: 1 });
  });

  it('lists the file notes: hidden, unknown, a template value gone', () => {
    const notes = fileNotes({ hidden: ['Website'], unknown: ['Colour'] }, ['supGroupId'], 'SUPPLIER_IMPORT', (key) =>
      key === 'supGroupId' ? 'Supplier group' : key,
    );
    expect(notes.map((n) => [n.severity, n.code, n.field, n.column])).toEqual([
      ['NOTE', 'SUPPLIER_IMPORT_COLUMN_HIDDEN', null, 'Website'],
      ['NOTE', 'SUPPLIER_IMPORT_COLUMN_UNKNOWN', null, 'Colour'],
      ['NOTE', 'SUPPLIER_IMPORT_DEFAULT_GONE', 'supGroupId', 'Supplier group'],
    ]);
  });

  it('turns the pipe refusal into VALUE_INVALID problems on the columns', () => {
    const specs = [{ key: 'supCity', header: 'City' } as ImportColumnSpec];
    const row: RefusableRow = {
      status: 'READY',
      ticked: true,
      values: { supCity: 'Erode' },
      marks: {},
      problems: [],
      dto: { supCity: 'Erode' },
    };
    applyDtoRefusal(row, [{ field: 'supCity' }, { field: null }], specs, 'SUPPLIER_IMPORT_VALUE_INVALID');
    expect(row).toMatchObject({ status: 'ERROR', ticked: false, dto: null, marks: { supCity: 'ERROR' } });
    expect(row.problems.map((p) => [p.code, p.field, p.column, p.params?.value])).toEqual([
      ['SUPPLIER_IMPORT_VALUE_INVALID', 'supCity', 'City', 'Erode'],
      ['SUPPLIER_IMPORT_VALUE_INVALID', null, '', ''],
    ]);
  });
});
