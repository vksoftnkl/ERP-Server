import { BR_SHEET_LIMITS, cellAt, csvSeparator, formatKind, readSheetFile, serialToIso, splitCsv } from '../bill-read.sheet-file';
import { refusal, unzip, xlsx, zip } from './sheet-maker';

const texts = (rows: ({ t: string } | null)[][]) => rows.map((r) => r.map((c) => c?.t ?? ''));
const read = async (text: string | Buffer, name = 'bill.csv') => (await readSheetFile(Buffer.isBuffer(text) ? text : Buffer.from(text), name)).sheets[0];

describe('an .xlsx file', () => {
  it('gives text, numbers, dates, errors and formulas as they are', async () => {
    const buffer = await xlsx((wb) => {
      const ws = wb.addWorksheet('Bill');
      ws.addRow(['Rice  5 kg\nnew', 412.49999999999994, new Date(Date.UTC(2026, 11, 26)), { error: '#N/A' }, { formula: 'B1*2', result: 825 }, { formula: 'B1*3' }, true]);
      ws.getCell('C1').numFmt = 'dd-mm-yyyy';
      ws.getCell('H1').value = 0.05; ws.getCell('H1').numFmt = '0.00%';
      ws.getCell('I1').value = { richText: [{ text: 'So' }, { text: 'ap' }] };
      ws.getCell('J1').value = { text: 'Oil', hyperlink: 'https://example.com' };
      ws.getCell('K1').value = new Date(Date.UTC(2028, 4, 1)); ws.getCell('K1').numFmt = 'mmm-yy';
      ws.getCell('L1').value = 8900000000017; ws.getCell('M1').value = '0890000000017';
    });
    const { sheets, type } = await readSheetFile(buffer, 'whatever.csv');                        // the bytes say what it is, not the name
    expect(type).toBe('XLSX');
    expect(sheets[0].rows[0]).toEqual([
      { k: 'T', t: 'Rice 5 kg new' }, { k: 'N', t: '412.5', n: 412.49999999999994 }, { k: 'D', t: '26-12-2026', n: 46382, iso: '2026-12-26' }, { k: 'E', t: '#N/A' },
      { k: 'N', t: '825', n: 825, formula: '=B1*2' }, { k: 'F', t: '=B1*3', formula: '=B1*3' }, { k: 'T', t: 'TRUE' }, { k: 'N', t: '5%', n: 0.05, pct: true },
      { k: 'T', t: 'Soap' }, { k: 'T', t: 'Oil' }, { k: 'D', t: '05-2028', n: 46874, iso: '2028-05' }, { k: 'N', t: '8900000000017', n: 8900000000017 }, { k: 'T', t: '0890000000017' }]);
  });
  it('a formula saved with an empty text is an empty cell, not one without a result', async () => {
    const parts = unzip(await xlsx((wb) => { wb.addWorksheet('Bill').addRow(['x', 1]); }));
    parts['xl/worksheets/sheet1.xml'] = parts['xl/worksheets/sheet1.xml'].replace(/<c r="B1"[^>]*>.*?<\/c>/, '<c r="B1" t="str"><f>IF(A9="","",1)</f><v></v></c><c r="C1"><f>A1*2</f><v></v></c><c r="D1" t="str"><f>A1</f><v>x</v></c>');
    const { sheets } = await readSheetFile(zip(parts));
    expect(sheets[0].rows[0].map((c) => c?.k ?? null)).toEqual(['T', null, 'F', 'T']);
  });
  it('counts dates from 1904 when the file does', async () => {
    const parts = unzip(await xlsx((wb) => { const ws = wb.addWorksheet('Bill'); ws.getCell('A1').value = 44920; ws.getCell('A1').numFmt = 'dd/mm/yyyy'; }));
    parts['xl/workbook.xml'] = parts['xl/workbook.xml'].replace(/<workbookPr[^>]*>/, '<workbookPr date1904="1"/>');
    const got = await readSheetFile(zip(parts));
    expect(got.date1904).toBe(true);
    expect(got.sheets[0].rows[0][0]).toMatchObject({ k: 'D', iso: '2026-12-26' });
  });
  it('a number format of zeros only gives back the zeros in front; a real date, a price and a plain 0 stay as they are', async () => {
    const { sheets } = await readSheetFile(await xlsx((wb) => {
      const ws = wb.addWorksheet('Bill');
      ([[890000000017, '0000000000000'], [123, '000000'], [1234567, '0000'], [5, '0'], [7.5, '0000'], [-5, '0000'], [5, '000.00'], [12, '[Red]0000;0']] as [number, string][]).forEach(([v, f], i) => { ws.getCell(1, i + 1).value = v; ws.getCell(1, i + 1).numFmt = f; });
    }));
    expect(sheets[0].rows[0].map((c) => c?.t)).toEqual(['0890000000017', '000123', '1234567', '5', '7.5', '-5', '5', '0012']);
    expect(sheets[0].rows[0][0]).toEqual({ k: 'N', t: '0890000000017', n: 890000000017, zeros: true });
  });
  it('sheets under other names than Excel gives them, rows and cells without an address, a shared formula, an ISO date', async () => {
    const parts = unzip(await xlsx((wb) => { wb.addWorksheet('Bill').addRow(['x']); }));
    parts['xl/worksheets/first.xml'] = '<worksheet><cols><col min="2" max="2" hidden="true"/></cols><sheetData><row><c t="inlineStr"><is><t>Rice &amp; &#65;</t><rPh><t>no</t></rPh></is></c><c><f t="shared" ref="B1:B2" si="0">$A$1*C1&amp;"C1"</f><v>4</v></c></row><row><c/><c><f t="shared" si="0"/><v>5</v></c><c t="d"><v>2026-12-26T00:00:00</v></c></row></sheetData></worksheet>';
    delete parts['xl/worksheets/sheet1.xml'];
    parts['xl/_rels/workbook.xml.rels'] = parts['xl/_rels/workbook.xml.rels'].replace('worksheets/sheet1.xml', '/xl/worksheets/first.xml');
    const { sheets } = await readSheetFile(zip(parts));
    expect(sheets[0].hiddenParts).toBe(true);
    expect(sheets[0].rows).toEqual([[{ k: 'T', t: 'Rice & A' }, { k: 'N', t: '4', n: 4, formula: '=$A$1*C1&"C1"' }], [null, { k: 'N', t: '5', n: 5, formula: '=$A$1*C2&"C1"' }, { k: 'D', t: '26-12-2026', n: 46382, iso: '2026-12-26' }]]);
  });
  it('a money format with a letter in it is no date', async () => {
    const { sheets } = await readSheetFile(await xlsx((wb) => { const ws = wb.addWorksheet('Bill'); ws.getCell('A1').value = 210.5; ws.getCell('A1').numFmt = '\\R\\s\\ #,##0.00'; }));
    expect(sheets[0].rows[0][0]).toEqual({ k: 'N', t: '210.5', n: 210.5 });
  });
  it('several sheets, hidden sheets, hidden rows and columns, merged cells', async () => {
    const { sheets } = await readSheetFile(await xlsx((wb) => {
      const a = wb.addWorksheet('Bill & more'); a.addRows([['a', 'b'], ['c', 'd']]); a.getRow(2).hidden = true; a.mergeCells('A1:A2');
      const b = wb.addWorksheet('Secret', { state: 'hidden' }); b.addRow([1]);
      const c = wb.addWorksheet('Side'); c.addRow([1, 2]); c.getColumn(2).hidden = true;
      wb.addWorksheet('Nothing');
    }));
    expect(sheets.map((s) => [s.name, s.hidden, s.hiddenParts, s.used])).toEqual([['Bill & more', false, true, 2], ['Secret', true, false, 1], ['Side', false, true, 1], ['Nothing', false, false, 0]]);
    expect(sheets[0].merges).toEqual([{ r0: 0, c0: 0, r1: 1, c1: 0 }]);
    expect(texts(sheets[0].rows)).toEqual([['a', 'b'], ['', 'd']]);                               // the merged value stands once
  });
  it('a file with tags written <x:row> is read, and a broken picture in it does not matter', async () => {
    const parts = unzip(await xlsx((wb) => { wb.addWorksheet('Bill').addRow(['Rice', 5]); }));
    for (const p of ['xl/workbook.xml', 'xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml'])
      parts[p] = parts[p].replace(/<(\/?)(\w)/g, '<$1x:$2').replace('<x:worksheet ', '<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ');
    parts['xl/drawings/drawing1.xml'] = '<broken';
    expect(texts((await readSheetFile(zip(parts))).sheets[0].rows)).toEqual([['Rice', '5']]);
  });
  it('looks at 5000 rows and 60 columns, and says when there is more', async () => {
    const { sheets } = await readSheetFile(await xlsx((wb) => { const ws = wb.addWorksheet('Bill'); ws.getCell('A1').value = 1; ws.getCell('A5000').value = 2; ws.getCell('A5001').value = 3; const b = wb.addWorksheet('Wide'); b.getCell(1, 61).value = 1; b.getCell(1, 1).value = 1; }));
    expect([sheets[0].rows.length, sheets[0].cut, sheets[1].rows[0].length, sheets[1].cut]).toEqual([5000, true, 1, true]);
  });
  it('a merged range over the whole sheet costs nothing', async () => {
    const parts = unzip(await xlsx((wb) => { wb.addWorksheet('Bill').addRow(['x']); }));
    parts['xl/worksheets/sheet1.xml'] = parts['xl/worksheets/sheet1.xml'].replace('</sheetData>', '</sheetData><mergeCells count="1"><mergeCell ref="A1:XFD1048576"/></mergeCells><dataValidations count="1"><dataValidation type="whole" sqref="A1:XFD1048576"><formula1>1</formula1></dataValidation></dataValidations>');
    const from = performance.now();
    expect((await readSheetFile(zip(parts))).sheets[0].rows).toHaveLength(1);
    expect(performance.now() - from).toBeLessThan(2000);
  });
});

describe('files that are refused', () => {
  const ole = (stream: string) => Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), Buffer.alloc(600), Buffer.from(stream, 'utf16le'), Buffer.alloc(100)]);
  const sheet = (xml: string, extra: Record<string, string> = {}) => ({ '[Content_Types].xml': '<Types/>', 'xl/workbook.xml': '<workbook><sheets><sheet name="A" sheetId="1" r:id="r1"/></sheets></workbook>', 'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="r1" Type="t" Target="worksheets/sheet1.xml"/></Relationships>', 'xl/worksheets/sheet1.xml': xml, ...extra });
  it.each<[string, () => Buffer | undefined, number, string]>([
    ['no file', () => undefined, 400, 'PUR_BILL_SHEET_FILE_MISSING'],
    ['an empty file', () => Buffer.alloc(0), 400, 'PUR_BILL_SHEET_FILE_MISSING'],
    ['over 5 MB', () => Buffer.alloc(5 * 1024 * 1024 + 1, 65), 413, 'PUR_BILL_SHEET_FILE_TOO_BIG'],
    ['an old .xls', () => ole('Workbook'), 422, 'PUR_BILL_SHEET_OLD_XLS'],
    ['a very old .xls', () => Buffer.from([0x09, 0x04, 0x06, 0x00, 0x07, 0x00, 0x10, 0x00]), 422, 'PUR_BILL_SHEET_OLD_XLS'],
    ['an .xlsx with a password', () => ole('EncryptedPackage'), 422, 'PUR_BILL_SHEET_PASSWORD'],
    ['a zip with a password', () => zip(sheet('<worksheet><sheetData/></worksheet>'), { encrypted: true }), 422, 'PUR_BILL_SHEET_PASSWORD'],
    ['a Word .doc', () => ole('WordDocument'), 422, 'PUR_BILL_SHEET_UNREADABLE'],
    ['another zip', () => zip({ 'word/document.xml': '<x/>' }), 422, 'PUR_BILL_SHEET_UNREADABLE'],
    ['a cut-off zip', () => zip(sheet('<worksheet><sheetData/></worksheet>')).subarray(0, 200), 422, 'PUR_BILL_SHEET_UNREADABLE'],
    ['a damaged sheet', () => zip(sheet('<worksheet><sheetData><row r="1"><c r="A1"><v>1</v>')), 422, 'PUR_BILL_SHEET_UNREADABLE'],
    ['a picture', () => Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), 422, 'PUR_BILL_SHEET_UNREADABLE'],
    ['a PDF', () => Buffer.from('%PDF-1.7 ...'), 422, 'PUR_BILL_SHEET_UNREADABLE'],
    ['a web page called .xls', () => Buffer.from('<html><table><tr><td>Qty</td></tr></table></html>'), 422, 'PUR_BILL_SHEET_UNREADABLE'],
  ])('%s', async (_what, make, status, code) => {
    expect(await refusal(() => readSheetFile(make(), 'bill.xlsx'))).toEqual({ status, code });
  });
  it('a zip bomb stops at 20 MB, whatever its directory says', async () => {
    const bomb = '<worksheet><sheetData>' + ' '.repeat(30 * 1024 * 1024);
    for (const declared of [undefined, 1000]) {
      const buffer = zip(sheet(bomb), { declared });
      expect(buffer.length).toBeLessThan(200_000);
      expect(await refusal(() => readSheetFile(buffer))).toEqual({ status: 413, code: 'PUR_BILL_SHEET_FILE_TOO_BIG' });
    }
  });
  it('a bomb among the parts we do not read is never unpacked', async () => {
    const parts = unzip(await xlsx((wb) => { wb.addWorksheet('Bill').addRow(['x']); }));
    parts['xl/media/image1.png'] = ' '.repeat(80 * 1024 * 1024);
    expect((await readSheetFile(zip(parts))).sheets[0].used).toBe(1);
  });
  it('a sheet made to slow the reading down is refused quickly', async () => {
    for (const [parts, code] of [[sheet('<worksheet><sheetData>' + '<c '.repeat(5_000_000) + '</sheetData></worksheet>'), 'UNREADABLE'], [sheet('<worksheet><sheetData/></worksheet>', { 'xl/sharedStrings.xml': '<sst>' + '<si><t>a</t></si>'.repeat(1_000_000) + '</sst>' }), 'FILE_TOO_BIG']] as const) {
      const from = performance.now();
      expect((await refusal(() => readSheetFile(zip(parts)))).code).toBe(`PUR_BILL_SHEET_${code}`);
      expect(performance.now() - from).toBeLessThan(5000);
    }
  }, 30000);
  it('more than 300,000 cells', async () => {
    const rows = Array.from({ length: 4000 }, (_, r) => `<row r="${r + 1}">${'<c/>'.repeat(80)}</row>`).join('');
    expect(await refusal(() => readSheetFile(zip(sheet(`<worksheet><sheetData>${rows}</sheetData></worksheet>`))))).toEqual({ status: 413, code: 'PUR_BILL_SHEET_FILE_TOO_BIG' });
  });
});

describe('a .csv file', () => {
  const body = 'Item name,Qty,Rate\r\n"Soap, white",2,10.50\r\n';
  const want = [['Item name', 'Qty', 'Rate'], ['Soap, white', '2', '10.50']];
  it.each<[string, Buffer]>([
    ['UTF-8', Buffer.from(body)], ['UTF-8 with mark', Buffer.from('\ufeff' + body)], ['UTF-16 LE', Buffer.from('\ufeff' + body, 'utf16le')],
    ['UTF-16 BE', Buffer.from('\ufeff' + body, 'utf16le').swap16()],
  ])('%s', async (_what, buffer) => { expect(texts((await read(buffer)).rows)).toEqual(want); });
  it('Windows-1252 and UTF-8 letters', async () => {
    expect((await read(Buffer.from('Caf\xe9 \x80,1\n', 'latin1'))).rows[0][0]?.t).toBe('Café €');
    expect((await read('அரிசி,1\n')).rows[0][0]?.t).toBe('அரிசி');
  });
  it.each([[','], [';'], ['\t'], ['|']])('separator %j', async (s) => {
    const text = [['Supplier', 'Demo, Traders', ''], ['Item', 'Qty', 'Rate'], ['Oil', '1', '210,50']].map((r) => r.map((v) => (v.includes(s) ? `"${v}"` : v)).join(s)).join('\n');
    expect(csvSeparator(text)).toBe(s);
    expect((await read(text)).rows[2].map((c) => c?.t)).toEqual(['Oil', '1', '210,50']);
  });
  it('quotes: a line break inside, a doubled quote, an inch mark, a quote that never closes', async () => {
    expect(splitCsv('"a\r\nb","say ""hi""",Pipe 2" black\r\nx,y,z', ',', 9).rows).toEqual([['a\r\nb', 'say "hi"', 'Pipe 2" black'], ['x', 'y', 'z']]);
    expect(splitCsv('a,"open\nb,2\nc,3\n', ',', 9).rows).toEqual([['a', '"open'], ['b', '2'], ['c', '3']]);
    expect((await read('"Rice\r\n5 kg",2\r\n')).rows[0][0]?.t).toBe('Rice 5 kg');
  });
  it('="001", the way to keep zeros in a .csv, is 001; other formulas stay as they are', async () => {
    expect((await read('Item,Code\nRice,="0012"\n"=""a """"b""""""",=A1\n')).rows.map((r) => r.map((c) => c?.t))).toEqual([['Item', 'Code'], ['Rice', '0012'], ['a "b"', '=A1']]);
  });
  it('the line "sep=;" that Excel writes is obeyed and is no row', async () => { expect(texts((await read('sep=;\r\na;b\r\n')).rows)).toEqual([['a', 'b']]); });
  it('empty lines keep their row number; rows past 5000 are not read', async () => {
    expect((await read('a,b\n\n\nc,d\n')).rows.map((r) => r.length)).toEqual([2, 0, 0, 2]);
    const long = await read('a,b\n'.repeat(5001));
    expect([long.rows.length, long.cut]).toEqual([5000, true]);
    expect((await read('a,b\n'.repeat(5000))).cut).toBe(false);
  });
  it('takes the name of the file for the sheet', async () => { expect((await read('a,b\n', 'C:\\bills\\dec 26.csv')).name).toBe('dec 26'); });
});

describe('small rules', () => {
  it('addresses', () => { expect([cellAt(10, 5), cellAt(0, 26), cellAt(4, 59)]).toEqual(['F11', 'AA1', 'BH5']); });
  it('serials', () => { expect([serialToIso(46382, false), serialToIso(46382.75, false), serialToIso(44920, true), serialToIso(-1, false)]).toEqual(['2026-12-26', '2026-12-26', '2026-12-26', null]); });
  it.each<[string, ReturnType<typeof formatKind>]>([['General', null], ['0.00', null], ['#,##0.00;[Red]-#,##0.00', null], ['"Rs. "0.00', null], ['0.00%', 'PERCENT'], ['dd-mm-yyyy', 'DATE'], ['[$-409]d-mmm-yy;@', 'DATE'], ['mmm-yy', 'MONTH'], ['mm/yyyy', 'MONTH'], ['hh:mm:ss', 'TIME'], ['_ * #,##0.00_ ;_ * \\-#,##0.00_ ', null]])(
    'format %s', (f, want) => { expect(formatKind(f)).toBe(want); });
});

describe('a file of tricks, second round', () => {
  const S1 = 'xl/worksheets/sheet1.xml';
  const make = (sheets: string, rels: string, more: Record<string, string>) => ({ 'xl/workbook.xml': `<workbook><sheets>${sheets}</sheets></workbook>`, 'xl/_rels/workbook.xml.rels': `<Relationships>${rels}</Relationships>`, ...more });
  const rel = (i: number, to = `worksheets/sheet${i}.xml`) => `<Relationship Id="r${i}" Target="${to}"/>`;
  const cells = (xml: string) => `<worksheet><sheetData><row r="1">${xml}</row></sheetData></worksheet>`;
  const one = (xml: string, more: Record<string, string> = {}) => make('<sheet name="A" r:id="r1"/>', rel(1), { [S1]: cells(xml), ...more });
  const row = async (parts: Record<string, string>) => (await readSheetFile(zip(parts))).sheets[0].rows[0].map((c) => c?.t ?? null);
  const many = (n: number, state = '') => { const all = Array.from({ length: n }, (_, i) => i + 1); return make(all.map((i) => `<sheet name="S${i}"${i > 1 ? state : ''} r:id="r${i}"/>`).join(''), all.map((i) => rel(i)).join(''), Object.fromEntries(all.map((i) => [`xl/worksheets/sheet${i}.xml`, cells('<c><v>1</v></c>')]))); };

  it('20 sheets are read, 21 are refused, hidden ones counted', async () => {
    expect((await readSheetFile(zip(many(20)))).sheets).toHaveLength(20);
    expect(await refusal(() => readSheetFile(zip(many(21))))).toEqual({ status: 413, code: 'PUR_BILL_SHEET_FILE_TOO_BIG' });
    expect(await refusal(() => readSheetFile(zip(many(21, ' state="hidden"'))))).toEqual({ status: 413, code: 'PUR_BILL_SHEET_FILE_TOO_BIG' });
  });
  it('two sheets on one part: refused, also when the names differ only in case', async () => {
    for (const to of ['worksheets/sheet1.xml', '/xl/Worksheets/SHEET1.xml'])
      expect(await refusal(() => readSheetFile(zip(make('<sheet name="A" r:id="r1"/><sheet name="B" r:id="r2"/>', rel(1) + rel(2, to), { [S1]: cells('<c><v>1</v></c>') }))))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_UNREADABLE' });
  });
  it('the whole file has one limit of work and one of time', async () => {
    const limits = BR_SHEET_LIMITS as unknown as Record<string, number>, was = { ...limits };
    try {
      limits.work = 300;
      expect(await refusal(() => readSheetFile(zip(many(5))))).toEqual({ status: 413, code: 'PUR_BILL_SHEET_FILE_TOO_BIG' });
      limits.work = was.work;
      limits.ms = -1;
      expect(await refusal(() => readSheetFile(zip(many(5))))).toEqual({ status: 413, code: 'PUR_BILL_SHEET_FILE_TOO_BIG' });
    } finally { Object.assign(limits, was); }
    expect((await readSheetFile(zip(many(5)))).sheets).toHaveLength(5);
  });
  it('merged cells are found behind anything, with a prefix too', async () => {
    const tail = (t: string) => ({ ...one(''), [S1]: `<x:worksheet><x:sheetData><x:row r="1"><x:c><x:v>1</x:v></x:c></x:row></x:sheetData>${t}</x:worksheet>` });
    const merges = async (t: string) => (await readSheetFile(zip(tail(t)))).sheets[0].merges.length;
    expect(await merges('<a mergeCells="1"/><x:mergeCells count="1"><x:mergeCell ref="A1:B1"/></x:mergeCells>')).toBe(1);
    expect(await merges('<mergeCells><mergeCell ref="A1:B1"/><mergeCell ref="A2:B2"/></mergeCells>')).toBe(2);
    expect(await merges('<mergeCells/><mergeCell ref="A1:B1"/>')).toBe(0);
  });
  it('letters written as _xHHHH_', async () => {
    const parts = one('<c t="s"><v>0</v></c><c t="s"><v>1</v></c><c t="str"><v>A_x000D__x000A_B</v></c><c t="inlineStr"><is><t>5_x20B9_ _x0041_</t></is></c><c t="str"><v>a_x00ZZ_b_x41_</v></c>', { 'xl/sharedStrings.xml': '<sst><si><t>Pipe_x005F_x000D_2</t></si><si><t>x_x0007_y</t></si></sst>' });
    expect(await row(parts)).toEqual(['Pipe_x000D_2', 'xy', 'A B', '5\u20b9 A', 'a_x00ZZ_b_x41_']);
  });
  it('a .csv has no such letters', async () => { expect((await read('Item,Qty\nA_x0041_,1')).rows[1][0]?.t).toBe('A_x0041_'); });
  it('part names in other cases', async () => {
    expect(await row({ 'XL/Workbook.xml': '<workbook><sheets><sheet name="A" r:id="r1"/></sheets></workbook>', 'xl/_rels/Workbook.xml.rels': `<Relationships>${rel(1, 'Worksheets/Sheet1.xml')}</Relationships>`, [S1]: cells('<c t="s"><v>0</v></c>'), 'xl/SharedStrings.xml': '<sst><si><t>Rice</t></si></sst>' })).toEqual(['Rice']);
  });
  it('a text that is not there: damaged; an empty text is an empty cell', async () => {
    const sst = { 'xl/sharedStrings.xml': '<sst><si><t>Rice</t></si><si><t/></si></sst>' };
    expect(await row(one('<c t="s"><v>0</v></c><c t="s"><v>1</v></c><c><v>2</v></c>', sst))).toEqual(['Rice', null, '2']);
    for (const v of ['2', '-1', '0.5', 'x']) expect(await refusal(() => readSheetFile(zip(one(`<c t="s"><v>${v}</v></c>`, sst))))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_UNREADABLE' });
    expect(await refusal(() => readSheetFile(zip(one('<c t="s"><v>0</v></c>'))))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_UNREADABLE' });
  });
  it('a comment inside a value', async () => { expect(await row(one('<c><v>12<!-- 9 --><!--<v>7</v>-->34</v></c><c t="str"><v><!-- no -->a<![CDATA[<b>]]></v></c>'))).toEqual(['1234', 'a<b>']); });
});
