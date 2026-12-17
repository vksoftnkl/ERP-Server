import * as ExcelJS from 'exceljs';
import { PROBLEM_FILE_LEAD, problemFileRows, writeImportWorkbook } from './import-workbook.writer';
import type { ImportColumnSpec } from './import-columns';

async function load(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
  return wb;
}

describe('import workbook writer (Customer Import plan rev 3 §5.4)', () => {
  it('writes the template: header only, shaded required headers, text columns, lists with warnings', async () => {
    const bytes = await writeImportWorkbook({
      sheetName: 'Customers',
      columns: [
        { header: 'Customer name', shaded: true, textFormat: false },
        { header: 'Mobile', shaded: false, textFormat: true },
        { header: 'Area', shaded: true, textFormat: false, listName: 'Areas' },
      ],
      howTo: { sheetName: 'How to fill', headers: ['Column', 'Must fill?'], rows: [['Customer name', 'Yes']] },
      lists: { sheetName: 'Lists', lists: [{ name: 'Areas', values: ['MUSIRI', 'Thottiyam'] }] },
    });
    const wb = await load(bytes);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(['Customers', 'How to fill', 'Lists']);
    const data = wb.getWorksheet('Customers')!;
    expect(data.getRow(1).values).toEqual([undefined, 'Customer name', 'Mobile', 'Area']);
    expect(data.rowCount).toBe(1);
    expect((data.getCell('A1').fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFD9D9D9');
    expect((data.getCell('B1').fill as ExcelJS.FillPattern | undefined)?.fgColor).toBeUndefined();
    expect(data.getColumn(2).numFmt).toBe('@');
    const validation = data.getCell('C2').dataValidation;
    expect(validation).toMatchObject({ type: 'list', errorStyle: 'warning', formulae: ["'Lists'!$A$2:$A$3"] });
    expect(data.getCell('C2001').dataValidation?.type).toBe('list');
    const lists = wb.getWorksheet('Lists')!;
    expect(lists.getColumn(1).values).toEqual([undefined, 'Areas', 'MUSIRI', 'Thottiyam']);
  });

  it('writes the problem file with Problem and Row in front, digits kept as text', async () => {
    const bytes = await writeImportWorkbook({
      sheetName: 'Customers',
      columns: [
        { header: 'Customer name', shaded: true, textFormat: false },
        { header: 'Mobile', shaded: false, textFormat: true },
      ],
      lead: ['Problem', 'Row'],
      rows: [['Area "X" is not in Areas.', 5, 'Lakshmi Traders', 9843011223]],
    });
    const data = (await load(bytes)).getWorksheet('Customers')!;
    expect(data.getRow(1).values).toEqual([undefined, 'Problem', 'Row', 'Customer name', 'Mobile']);
    expect(data.getRow(2).values).toEqual([undefined, 'Area "X" is not in Areas.', 5, 'Lakshmi Traders', '9843011223']);
  });
});

describe('problemFileRows (Supplier Import plan rev 1 §5.0)', () => {
  const col = (key: string, kind: ImportColumnSpec['kind'] = 'TEXT') =>
    ({ key, header: key, aliases: [], kind, always: false, mustType: false, required: false, hidden: false }) as ImportColumnSpec;

  it('lists each problem row: text, row number, then the cells under the visible columns as typed', () => {
    const name = col('supName');
    const phone = col('supPhone', 'DIGITS');
    const since = col('supMsmeRegDate', 'DATE');
    const city = col('supCity');
    const date = new Date('2026-04-01T00:00:00Z');
    const sheet = {
      fileType: 'XLSX' as const,
      sheets: ['Suppliers'],
      sheet: 'Suppliers',
      headers: ['Supplier name', 'Mobile', 'MSME date'],
      rows: [
        { rowNo: 2, cells: new Map<number, string | number | Date>([[0, 'Velan'], [1, 9842261145], [2, date]]) },
        { rowNo: 3, cells: new Map<number, string | number | Date>([[0, 'Ganesh']]) },
      ],
    };
    const byIndex = new Map([
      [0, name],
      [1, phone],
      [2, since],
    ]);
    expect(PROBLEM_FILE_LEAD).toEqual(['Problem', 'Row']);
    expect(
      problemFileRows(
        [
          { rowNo: 3, text: 'Name taken' },
          { rowNo: 2, text: 'GSTIN wrong' },
        ],
        sheet,
        byIndex,
        [name, phone, since, city],
      ),
    ).toEqual([
      ['GSTIN wrong', 2, 'Velan', '9842261145', date, null],
      ['Name taken', 3, 'Ganesh', null, null, null],
    ]);
  });

  it('Item Import P1-E: the list validations cover `dataRows` rows (default 2,000)', async () => {
    const spec = (dataRows?: number) => ({
      sheetName: 'Items',
      columns: [
        { header: 'Item name', shaded: true, textFormat: false },
        { header: 'Base unit', shaded: true, textFormat: false, listName: 'Units' },
      ],
      lists: { sheetName: 'Lists', lists: [{ name: 'Units', values: ['PCS', 'BOX'] }] },
      ...(dataRows ? { dataRows } : {}),
    });
    const ranges = async (dataRows?: number) => {
      const wb = await load(await writeImportWorkbook(spec(dataRows)));
      const model = (wb.getWorksheet('Items') as unknown as { dataValidations: { model: Record<string, unknown> } })
        .dataValidations.model;
      return Object.keys(model);
    };
    expect((await ranges()).join(' ')).toContain('B2001');
    expect((await ranges(5000)).join(' ')).toContain('B5001');
  });
});

describe('import workbook writer: bands, a collapsed group, frozen columns, How to fill steps (Item Import rev 3, opt-in)', () => {
  const columns = [
    { header: 'Item name *', shaded: true, textFormat: false, fill: 'FFFCE7E7' },
    { header: 'Unit 1 *', shaded: true, textFormat: false, fill: 'FFFCE7E7', listName: 'Units' },
    { header: 'Unit 1 cost', shaded: false, textFormat: false, fill: 'FFE7F5EC' },
    { header: 'Default unit', shaded: false, textFormat: false, fill: 'FFF3F4F6', listName: 'Units' },
    { header: 'Notes', shaded: false, textFormat: true, fill: 'FFF3F4F6' },
  ];
  const spec = {
    sheetName: 'Items',
    columns,
    bands: [
      { title: 'ITEM', from: 0, to: 0, fill: 'FFD9DEE6' },
      { title: 'UNIT 1', from: 1, to: 2, fill: 'FFBFE3CB', color: 'FF166534' },
      { title: 'MORE (optional)', from: 3, to: 4, fill: 'FFE2E4E8' },
    ],
    collapsed: { from: 3, to: 4, note: '[+] above: MORE' },
    freezeColumns: 1,
    howTo: { sheetName: 'How to fill', intro: ['1  One row per item.', '2  Units biggest first.'], headers: ['Column', 'Must fill?'], rows: [['Item name', 'Yes']] },
    lists: { sheetName: 'Lists', lists: [{ name: 'Units', values: ['BOX', 'PCS'] }] },
  };

  it('the template: band row 1 (merged, filled), names in row 2, MORE grouped and hidden, rows 1-2 and column A frozen', async () => {
    const wb = await load(await writeImportWorkbook(spec));
    const data = wb.getWorksheet('Items')!;
    expect(data.getRow(1).getCell(1).value).toBe('ITEM');
    expect(data.getRow(1).getCell(2).value).toBe('UNIT 1');
    expect(data.getRow(1).getCell(4).value).toBe('MORE (optional)');
    expect(data.getCell('B1').isMerged && data.getCell('C1').isMerged).toBe(true);
    expect((data.getCell('B1').fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFBFE3CB');
    expect(data.getRow(2).values).toEqual([undefined, 'Item name *', 'Unit 1 *', 'Unit 1 cost', 'Default unit', 'Notes']);
    expect((data.getCell('C2').fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFE7F5EC');
    expect((data.getCell('A2').fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFFCE7E7');
    expect([4, 5].map((n) => [data.getColumn(n).outlineLevel, data.getColumn(n).hidden])).toEqual([
      [1, true],
      [1, true],
    ]);
    expect([data.getColumn(3).outlineLevel ?? 0, data.getColumn(3).hidden]).toEqual([0, false]);
    expect(data.getCell('F1').value).toBe('[+] above: MORE');
    expect(data.views[0]).toMatchObject({ state: 'frozen', xSplit: 1, ySplit: 2 });
    // Validations and text formats start under the names (row 3).
    expect(data.getCell('B3').dataValidation?.type).toBe('list');
    expect(data.getCell('B2').dataValidation?.type).toBeUndefined();
    expect(data.getCell('D2001').dataValidation?.type).toBe('list');
    const howTo = wb.getWorksheet('How to fill')!;
    expect([1, 2, 3, 4].map((r) => howTo.getRow(r).getCell(1).value)).toEqual(['1  One row per item.', '2  Units biggest first.', 'Column', 'Item name']);
  });

  it('the problem file: the bands move right past Problem and Row; data from row 3', async () => {
    const wb = await load(
      await writeImportWorkbook({ ...spec, lead: ['Problem', 'Row'], rows: [['Unit 2 count missing', 4, 'ZT Dal', 'BAG', 60, null, '007']] }),
    );
    const data = wb.getWorksheet('Items')!;
    expect([data.getCell('A1').value ?? null, data.getCell('C1').value, data.getCell('D1').value]).toEqual([null, 'ITEM', 'UNIT 1']);
    expect(data.getRow(2).values).toEqual([undefined, 'Problem', 'Row', 'Item name *', 'Unit 1 *', 'Unit 1 cost', 'Default unit', 'Notes']);
    expect(data.getRow(3).values).toEqual([undefined, 'Unit 2 count missing', 4, 'ZT Dal', 'BAG', 60, undefined, '007']);
    expect(data.views[0]).toMatchObject({ state: 'frozen', xSplit: 3, ySplit: 2 });
    expect([6, 7].map((n) => data.getColumn(n).outlineLevel)).toEqual([1, 1]);
  });

  it('without the options the sheet is as before: one header row, frozen row 1 only', async () => {
    const wb = await load(await writeImportWorkbook({ sheetName: 'Customers', columns: [{ header: 'Customer name', shaded: true, textFormat: false }] }));
    const data = wb.getWorksheet('Customers')!;
    expect(data.getRow(1).values).toEqual([undefined, 'Customer name']);
    expect(data.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect((data.views[0] as { xSplit?: number }).xSplit ?? 0).toBe(0);
    expect((data.getCell('A1').fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFD9D9D9');
  });
});
