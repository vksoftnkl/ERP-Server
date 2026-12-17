import { deflateRawSync } from 'node:zlib';
import * as ExcelJS from 'exceljs';
import {
  fileHashOf,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_UNZIPPED_BYTES,
  readImportFile,
  sniffFileType,
  zipInflatesWithin,
  zipUnpackedSize,
} from './import-file.reader';

/**
 * A one-entry zip whose central directory DECLARES `declaredSize` unzipped bytes, while the
 * entry really inflates to `content` (review S4: the sizes in a crafted file can lie).
 */
function lyingZip(content: Buffer, declaredSize: number, method: 0 | 8 = 8): Buffer {
  const name = Buffer.from('xl/worksheets/sheet1.xml');
  const data = method === 8 ? deflateRawSync(content) : content;
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(method, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(declaredSize, 22);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);
  central.writeUInt16LE(20, 6);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(declaredSize, 24);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const dirOffset = local.length + name.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + name.length, 12);
  end.writeUInt32LE(dirOffset, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}

const OPTIONS = { codePrefix: 'CUSTOMER_IMPORT', defaultSheet: 'Customers' };

async function xlsx(build: (wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  build(wb);
  return Buffer.from((await wb.xlsx.writeBuffer()) as unknown as ArrayBuffer);
}

async function refusal(promise: Promise<unknown>): Promise<{ status: number; code: string; params?: unknown }> {
  try {
    await promise;
  } catch (error) {
    const e = error as { getStatus(): number; getResponse(): { errors: { code: string; params?: unknown }[] } };
    return { status: e.getStatus(), code: e.getResponse().errors[0].code, params: e.getResponse().errors[0].params };
  }
  throw new Error('expected a refusal');
}

describe('import file reader (Customer Import plan rev 3 §5.1)', () => {
  it('judges the type from the bytes', () => {
    expect(sniffFileType(Buffer.from('PK\x03\x04rest'), 'x.csv')).toBe('XLSX');
    expect(sniffFileType(Buffer.from('a,b\n1,2'), 'list.CSV')).toBe('CSV');
    expect(sniffFileType(Buffer.from('a,b\n1,2'), 'list.txt')).toBeNull();
    expect(sniffFileType(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0]), 'x.xlsx')).toBe('OLE');
  });

  it('reads the sheet named like the master, its header and non-blank rows', async () => {
    const buffer = await xlsx((wb) => {
      wb.addWorksheet('How to fill').addRow(['x']);
      const ws = wb.addWorksheet('Customers');
      ws.addRow(['Customer name', 'Mobile']);
      ws.addRow(['Sri Murugan Stores', 9843011223]);
      ws.addRow([]);
      ws.addRow(['  ', '']);
      ws.addRow([{ richText: [{ text: 'Lakshmi ' }, { text: 'Traders' }] }, null]);
    });
    const read = await readImportFile({ buffer, originalname: 'c.xlsx' }, OPTIONS);
    expect(read.sheet.sheet).toBe('Customers');
    expect(read.sheet.sheets).toEqual(['How to fill', 'Customers']);
    expect(read.sheet.headers).toEqual(['Customer name', 'Mobile']);
    expect(read.sheet.rows.map((r) => [r.rowNo, [...r.cells.entries()]])).toEqual([
      [2, [[0, 'Sri Murugan Stores'], [1, 9843011223]]],
      [5, [[0, 'Lakshmi Traders']]],
    ]);
    expect(read.fileHash).toBe(fileHashOf(buffer));
    expect(read.fileHash).toMatch(/^[0-9a-f]{64}$/);
    expect(zipUnpackedSize(buffer)).toBeGreaterThan(0);
  });

  it('reads a UTF-8 CSV (BOM dropped) with line numbers as rowNo', async () => {
    const buffer = Buffer.from('﻿Customer name,Area\n"Annapoorna, Bakery",MUSIRI\n,\nசரவணா,Thottiyam\n', 'utf8');
    const read = await readImportFile({ buffer, originalname: 'list.csv' }, OPTIONS);
    expect(read.sheet.fileType).toBe('CSV');
    expect(read.sheet.headers).toEqual(['Customer name', 'Area']);
    expect(read.sheet.rows.map((r) => [r.rowNo, r.cells.get(0)])).toEqual([
      [2, 'Annapoorna, Bakery'],
      [4, 'சரவணா'],
    ]);
  });

  it('refuses no file (400), a big one, a wrong type, a non-UTF-8 CSV and a missing sheet (422)', async () => {
    expect(await refusal(readImportFile(undefined, OPTIONS))).toEqual({ status: 400, code: 'CUSTOMER_IMPORT_FILE_MISSING' });
    const big = Buffer.alloc(IMPORT_MAX_BYTES + 1, 0x41);
    expect(await refusal(readImportFile({ buffer: big, originalname: 'a.csv' }, OPTIONS))).toEqual({
      status: 422,
      code: 'CUSTOMER_IMPORT_FILE_TOO_BIG',
      params: { sizeMb: '5.0' },
    });
    expect((await refusal(readImportFile({ buffer: Buffer.from('a'), originalname: 'a.pdf' }, OPTIONS))).code).toBe(
      'CUSTOMER_IMPORT_FILE_TYPE',
    );
    const latin1 = Buffer.from([0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x43, 0x61, 0x66, 0xe9, 0x0a]);
    expect((await refusal(readImportFile({ buffer: latin1, originalname: 'a.csv' }, OPTIONS))).code).toBe(
      'CUSTOMER_IMPORT_CSV_NOT_UTF8',
    );
    const buffer = await xlsx((wb) => wb.addWorksheet('Customers').addRow(['Customer name']));
    expect(await refusal(readImportFile({ buffer, originalname: 'a.xlsx' }, { ...OPTIONS, sheet: 'Sheet9' }))).toEqual({
      status: 422,
      code: 'CUSTOMER_IMPORT_SHEET_NOT_FOUND',
      params: { sheet: 'Sheet9', sheets: ['Customers'] },
    });
  });

  describe('II-C07: no sheet named like the master', () => {
    const named = (headers: readonly string[]) => headers.includes('Customer name');
    const book = () =>
      xlsx((wb) => {
        wb.addWorksheet('Notes').addRow(['Read me first']);
        const ws = wb.addWorksheet('My customers');
        ws.addRow(['Customer name', 'Mobile']);
        ws.addRow(['Sri Murugan Stores', 9843011223]);
      });

    it('reads the first sheet whose row 1 has the name column, not the Notes in front of it', async () => {
      const read = await readImportFile({ buffer: await book(), originalname: 'c.xlsx' }, { ...OPTIONS, isDataSheet: named });
      expect(read.sheet.sheet).toBe('My customers');
      expect(read.sheet.sheets).toEqual(['Notes', 'My customers']);
      expect(read.sheet.rows).toHaveLength(1);
    });

    it('falls back to the first sheet when none has the name column, or no check is given', async () => {
      const none = await xlsx((wb) => {
        wb.addWorksheet('Notes').addRow(['Read me first']);
        wb.addWorksheet('Other').addRow(['Mobile']);
      });
      const read = await readImportFile({ buffer: none, originalname: 'c.xlsx' }, { ...OPTIONS, isDataSheet: named });
      expect(read.sheet.sheet).toBe('Notes');
      expect((await readImportFile({ buffer: await book(), originalname: 'c.xlsx' }, OPTIONS)).sheet.sheet).toBe('Notes');
    });

    it('a sheet named like the master wins, and a sheet asked for is read as asked', async () => {
      const both = await xlsx((wb) => {
        wb.addWorksheet('Mine').addRow(['Customer name']);
        wb.addWorksheet('Customers').addRow(['Customer name']);
      });
      const opts = { ...OPTIONS, isDataSheet: named };
      expect((await readImportFile({ buffer: both, originalname: 'c.xlsx' }, opts)).sheet.sheet).toBe('Customers');
      expect((await readImportFile({ buffer: both, originalname: 'c.xlsx' }, { ...opts, sheet: 'Mine' })).sheet.sheet).toBe('Mine');
    });
  });

  it('refuses a damaged workbook and a password-protected one as unreadable', async () => {
    const damaged = Buffer.concat([Buffer.from('PK\x03\x04'), Buffer.alloc(40)]);
    expect((await refusal(readImportFile({ buffer: damaged, originalname: 'a.xlsx' }, OPTIONS))).code).toBe(
      'CUSTOMER_IMPORT_FILE_UNREADABLE',
    );
    const ole = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 1, 2]);
    expect((await refusal(readImportFile({ buffer: ole, originalname: 'a.xlsx' }, OPTIONS))).code).toBe(
      'CUSTOMER_IMPORT_FILE_UNREADABLE',
    );
  });

  it('refuses more data rows than allowed', async () => {
    const buffer = Buffer.from(['Customer name', 'a', 'b', 'c'].join('\n'), 'utf8');
    expect(await refusal(readImportFile({ buffer, originalname: 'a.csv' }, { ...OPTIONS, maxRows: 2 }))).toEqual({
      status: 422,
      code: 'CUSTOMER_IMPORT_TOO_MANY_ROWS',
      params: { rows: '3', limit: '2', sheet: 'a', sheets: ['a'] },
    });
  });

  describe('review S4: the unzipped cap is measured, not believed', () => {
    it('refuses a zip that declares 100 bytes but inflates past 50 MB, before exceljs reads it', async () => {
      const bomb = lyingZip(Buffer.alloc(IMPORT_MAX_UNZIPPED_BYTES + 1024 * 1024), 100);
      expect(bomb.length).toBeLessThan(IMPORT_MAX_BYTES); // a small upload
      expect(zipUnpackedSize(bomb)).toBe(100); // the directory lies
      expect(zipInflatesWithin(bomb, IMPORT_MAX_UNZIPPED_BYTES)).toBe(false);
      // exceljs is never reached: its `xlsx` getter is not even read.
      const xlsxGetter = jest.spyOn(ExcelJS.Workbook.prototype, 'xlsx', 'get');
      try {
        expect(await refusal(readImportFile({ buffer: bomb, originalname: 'c.xlsx' }, OPTIONS))).toEqual({
          status: 422,
          code: 'CUSTOMER_IMPORT_FILE_UNREADABLE',
          params: undefined,
        });
        expect(xlsxGetter).not.toHaveBeenCalled();
      } finally {
        xlsxGetter.mockRestore();
      }
    });

    it('counts a stored entry by its length, and passes a zip within the budget', () => {
      expect(zipInflatesWithin(lyingZip(Buffer.alloc(2048), 10, 0), 1024)).toBe(false);
      expect(zipInflatesWithin(lyingZip(Buffer.alloc(2048), 10), 4096)).toBe(true);
      expect(zipInflatesWithin(lyingZip(Buffer.alloc(2048), 10), 2047)).toBe(false);
    });

    it('a real workbook passes', async () => {
      const buffer = await xlsx((wb) => wb.addWorksheet('Customers').addRow(['Customer name']));
      expect(zipInflatesWithin(buffer, IMPORT_MAX_UNZIPPED_BYTES)).toBe(true);
    });
  });

  it('review N1: a CSV ignores the sheet asked for, and its sheet name fits the DTO (255)', async () => {
    const read = await readImportFile(
      { buffer: Buffer.from('Customer name\nA\n'), originalname: `${'x'.repeat(300)}.csv` },
      { ...OPTIONS, sheet: 'Nope' },
    );
    expect(read.sheet.sheet).toHaveLength(255);
    expect(read.sheet.rows).toHaveLength(1);
  });
});

describe('import file reader: two header rows (Item Import rev 3 R3-9, opt-in)', () => {
  const TWO = { ...OPTIONS, defaultSheet: 'Items', isDataSheet: (headers: readonly string[]) => headers.includes('Item name'), headerRows: 2 as const };

  it('a band in row 1 and the names in row 2: the names are read, data from row 3, headerRow 2', async () => {
    const buffer = await xlsx((wb) => {
      const ws = wb.addWorksheet('Items');
      ws.addRow(['ITEM', null, 'UNIT 1']);
      ws.addRow(['Item name', 'Item group', 'Unit 1']);
      ws.addRow(['ZT Dal', 'Pulses', 'BAG']);
      ws.addRow([]);
      ws.addRow(['ZT Rice', null, 'KG']);
    });
    const read = await readImportFile({ buffer, originalname: 'i.xlsx' }, TWO);
    expect(read.sheet.headerRow).toBe(2);
    expect(read.sheet.headers).toEqual(['Item name', 'Item group', 'Unit 1']);
    expect(read.sheet.rows.map((r) => [r.rowNo, r.cells.get(0)])).toEqual([
      [3, 'ZT Dal'],
      [5, 'ZT Rice'],
    ]);
  });

  it('names typed in row 1 (no band) are still read, headerRow 1', async () => {
    const buffer = await xlsx((wb) => {
      const ws = wb.addWorksheet('Items');
      ws.addRow(['Item name', 'Unit 1']);
      ws.addRow(['ZT Dal', 'BAG']);
    });
    const read = await readImportFile({ buffer, originalname: 'i.xlsx' }, TWO);
    expect(read.sheet.headerRow).toBe(1);
    expect(read.sheet.headers).toEqual(['Item name', 'Unit 1']);
    expect(read.sheet.rows.map((r) => r.rowNo)).toEqual([2]);
  });

  it('a CSV with a band line, and a workbook whose banded sheet has another name (found by row 2)', async () => {
    const csv = Buffer.from('ITEM,,UNIT 1\nItem name,Item group,Unit 1\nZT Dal,Pulses,BAG\n', 'utf8');
    const read = await readImportFile({ buffer: csv, originalname: 'i.csv' }, TWO);
    expect(read.sheet.headerRow).toBe(2);
    expect(read.sheet.headers).toEqual(['Item name', 'Item group', 'Unit 1']);
    expect(read.sheet.rows.map((r) => [r.rowNo, r.cells.get(2)])).toEqual([[3, 'BAG']]);
    const renamed = await xlsx((wb) => {
      wb.addWorksheet('Notes').addRow(['x']);
      const ws = wb.addWorksheet('My items');
      ws.addRow(['ITEM']);
      ws.addRow(['Item name']);
      ws.addRow(['ZT Dal']);
    });
    const found = await readImportFile({ buffer: renamed, originalname: 'i.xlsx' }, TWO);
    expect([found.sheet.sheet, found.sheet.headerRow, found.sheet.rows.length]).toEqual(['My items', 2, 1]);
  });

  it('without the option nothing changes: row 1 is the header and no headerRow key is set', async () => {
    const buffer = await xlsx((wb) => {
      const ws = wb.addWorksheet('Customers');
      ws.addRow(['BAND']);
      ws.addRow(['Customer name']);
    });
    const read = await readImportFile({ buffer, originalname: 'c.xlsx' }, OPTIONS);
    expect(read.sheet.headers).toEqual(['BAND']);
    expect(read.sheet.rows.map((r) => r.rowNo)).toEqual([2]);
    expect('headerRow' in read.sheet).toBe(false);
  });
});
