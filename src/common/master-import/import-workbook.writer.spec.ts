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
