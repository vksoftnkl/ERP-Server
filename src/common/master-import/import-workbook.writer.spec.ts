import * as ExcelJS from 'exceljs';
import { writeImportWorkbook } from './import-workbook.writer';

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
