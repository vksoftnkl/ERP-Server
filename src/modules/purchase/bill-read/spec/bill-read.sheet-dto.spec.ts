import { HttpException } from '@nestjs/common';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import { SaveBillLayoutDto } from '../bill-layouts';
import { ParseBillSheetDto, sheetLayoutProblem } from '../bill-read.sheet.dto';

// Read bill from Excel — the form fields of parse-sheet and the check of a sheet's layout
const CO = '01a2aaaa-0000-7000-8000-0000000000c0', SUP = '01a2aaaa-0000-7000-8000-00000000005a';
const layout = { kind: 'XLSX', sheet: 'Bill', columns: [{ heading: 'Item', col: 'B', meaning: 'name' }, { heading: 'Qty', col: 'D', meaning: 'qty' }], header: { billNo: { label: 'Bill No', cell: 'C3' }, total: null } };
const pipe = createHouseValidationPipe();
const form = (over: object) => pipe.transform({ companyId: CO, branchId: CO, accYear: '2026-2027', ...over }, { type: 'body', metatype: ParseBillSheetDto }) as Promise<ParseBillSheetDto>;
const codeOf = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { return ((e as HttpException).getResponse() as { errors: { code: string }[] }).errors.map((x) => x.code); } };

it.each<[string, object | string | null]>([
  ['no object', 'x'], ['null', null], ['another kind', { ...layout, kind: 'PDF' }], ['an unknown key', { ...layout, table: {} }], ['no sheet name', { ...layout, sheet: ' ' }],
  ['no columns', { ...layout, columns: [] }], ['no qty', { ...layout, columns: [layout.columns[0]] }], ['no item column', { ...layout, columns: [layout.columns[1]] }],
  ['a column twice', { ...layout, columns: [...layout.columns, { heading: 'x', col: 'B', meaning: 'other' }] }], ['past the last column', { ...layout, columns: [...layout.columns, { heading: 'x', col: 'BI', meaning: 'other' }] }],
  ['an unknown meaning', { ...layout, columns: [...layout.columns, { heading: 'x', col: 'E', meaning: 'price' }] }], ['a control character', { ...layout, sheet: 'Bi\u0000ll' }],
  ['an unknown place', { ...layout, header: { gstin: { label: 'x', cell: 'A1' } } }], ['a bad cell', { ...layout, header: { billNo: { label: 'x', cell: 'C0' } } }], ['a row past the end', { ...layout, header: { billNo: { label: 'x', cell: 'C5001' } } }],
  ['a prototype name as a key', JSON.parse('{"kind":"XLSX","sheet":"a","columns":[],"__proto__":{}}') as object],
])('a layout with %s is not valid', (_name, bad) => expect(sheetLayoutProblem(bad)).not.toBeNull());
it('a right one, with the last column and rate with GST, or without header', () => {
  expect(sheetLayoutProblem(layout)).toBeNull();
  expect(sheetLayoutProblem({ kind: 'XLSX', sheet: 'Bill', columns: [...layout.columns, { heading: '', col: 'BH', meaning: 'rateGst' }] })).toBeNull();
});
describe('the form', () => {
  it('takes texts, an empty one is left out, the layout is JSON', async () => {
    const d = await form({ supplierId: '', sheet: ' ', gstBill: 'false', layout: JSON.stringify(layout) });
    expect([d.supplierId, d.sheet, d.gstBill, d.layout]).toEqual([undefined, undefined, 'false', layout]);
    expect((await form({ layout: '', gstBill: '' })).layout).toBeUndefined();
  });
  it.each([['{'], ['5'], ['{"kind":"XLSX"}'], ['[]']])('layout %s is refused under its own code', async (text) => expect(await codeOf(form({ layout: text }))).toEqual(['VALIDATION_BILL_SHEET_LAYOUT']));
  it('an unknown field, a gstBill of another word', async () => {
    expect(await codeOf(form({ more: '1' }))).toHaveLength(1);
    expect(await codeOf(form({ gstBill: 'yes' }))).toEqual(['VALIDATION_IS_IN']);
  });
});
describe('bill-layouts/save', () => {
  const save = (over: object) => pipe.transform({ companyId: CO, supplierId: SUP, kind: 'XLSX', layout, ...over }, { type: 'body', metatype: SaveBillLayoutDto }) as Promise<SaveBillLayoutDto>;
  it('takes a sheet\'s layout; each sort is refused under its own code', async () => {
    expect((await save({})).layout).toEqual(layout);
    expect(await codeOf(save({ layout: { ...layout, columns: [] } }))).toEqual(['VALIDATION_BILL_SHEET_LAYOUT']);
    expect(await codeOf(save({ kind: 'PDF', layout: { kind: 'PDF' } }))).toEqual(['VALIDATION_BILL_READ_LAYOUT']);
    expect(await codeOf(save({ layout: undefined }))).not.toBeNull();
  });
});
