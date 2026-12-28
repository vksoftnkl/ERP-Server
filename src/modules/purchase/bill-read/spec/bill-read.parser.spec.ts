import { parseBill } from '../bill-read.parser';
import { pageRows } from '../bill-read.rows';
import { decodeEInvoiceQr } from '../bill-read.header';
import { splitTagged, stopKind } from '../bill-read.table';
import { BR } from '../bill-read.checks';
import type { BrPage, BrWord } from '../bill-read.types';

// OCR Read bill — the pure parser on small made-up pages (the 14 sample bills are in bill-read.samples.spec.ts)
type Cell = [text: string, x: number];
/** A page from rows of [y, [text, x] …]: each word 5 units a letter wide, 8 high. */
function page(rows: [number, Cell[]][], opts: { source?: BrPage['source']; qr?: string[]; conf?: number } = {}): BrPage {
  const words: BrWord[] = rows.flatMap(([y, cells]) => cells.map(([t, x]) => ({ t, x, y, w: t.length * 5, h: 8, c: opts.conf ?? 100 })));
  return { source: opts.source ?? 'PDF_TEXT', width: 600, height: 800, words, qr: opts.qr ?? [] };
}
/** The page turned by `slope` about its middle and seen at an angle (`keystone`), as a scan or photo: boxes stay upright. */
function tilt(p: BrPage, slope: number, keystone = 0): BrPage {
  const X0 = p.width / 2, Y0 = p.height / 2;
  return { ...p, source: 'OCR', words: p.words.map((w) => {
    const cx = w.x + w.w / 2, cy = w.y + w.h / 2;
    const s = slope + (keystone * (cy - Y0)) / Y0;
    const ny = cy + s * (cx - X0), nx = cx - slope * (cy - Y0);
    return { ...w, x: nx - w.w / 2, y: ny - w.h / 2, c: 95 };
  }) };
}
const SUP = '33AAAAA0001A1Z8', US = '33AAAAA9000A1ZR';
const top: [number, Cell[]][] = [
  [20, [['DEMO', 30], ['AGENCIES', 60]]],
  [40, [['GSTIN:', 30], [SUP, 70], ['Bill', 360], ['No.', 385], ['DA-77', 410]]],
  [55, [['Date', 360], [':', 385], ['16/12/2026', 395]]],
  [70, [['To:', 30], ['OUR', 50], ['SHOP', 75], ['GSTIN:', 110], [US, 150]]],
];
const head: [number, Cell[]] = [100, [['Sl', 30], ['Description', 55], ['of', 115], ['Goods', 130], ['HSN', 250], ['GST%', 310], ['Qty', 365], ['Unit', 395], ['Rate', 450], ['Amount', 520]]];
const item = (y: number, sl: string, name: Cell[], hsn: string, gst: string, qty: string, unit: string, rate: string, amount: string): [number, Cell[]] =>
  [y, [[sl, 30], ...name, [hsn, 250], [gst, 320], [qty, 368], [unit, 395], [rate, 445], [amount, 515]]];
const tail = (y: number, taxable: string, half: string, ro: string, total: string): [number, Cell[]][] => [
  [y, [['Taxable', 360], ['Value', 400], [taxable, 515]]], [y + 14, [['CGST', 360], [half, 525]]], [y + 28, [['SGST', 360], [half, 525]]],
  [y + 42, [['Round', 360], ['Off', 395], [ro, 540]]], [y + 56, [['Net', 360], ['Amount', 380], [total, 515]]],
];
const plain = page([...top, head,
  item(120, '1', [['Green', 55], ['Tea', 85], ['500', 105], ['g', 125]], '090240', '5', '6', 'NOS', '100.00', '600.00'),
  item(136, '2', [['Brown', 55], ['Bread', 85], ['400', 115], ['g', 135]], '190590', '5', '10', 'PKT', '40.50', '405.00'),
  item(152, '3', [['Hair', 55], ['Cream', 80], ['90', 110], ['ml', 125]], '330510', '18', '2', 'PCS', '250.25', '500.50'),
  ...tail(180, '1,505.50', '70.17', '0.16', '1,646.00')]);

describe('a layout whose table is grown past the totals (owner 28-12, "grow the table": a line under the Total boxed as an Item)', () => {
  // 3 lines in the table, the 4th printed under the Net Amount; the totals are of all 4: 1,604.50 + 79.08 x 2 + 0.34 = 1,763.00
  const under = page([...top, head,
    item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'),
    item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00'),
    item(152, '3', [['Hair', 55], ['Cream', 80]], '330510', '18', '2', 'PCS', '250.25', '500.50'),
    ...tail(180, '1,604.50', '79.08', '0.34', '1,763.00'),
    item(256, '4', [['Garden', 55], ['Hose', 90]], '391739', '18', '1', 'NOS', '99.00', '99.00')]);
  const general = parseBill([under], { buyerGstin: US });
  const grown = { ...general.detectedLayout!, table: { ...general.detectedLayout!.table, y1: 270 / 800 } };
  it('the general reading (and the layout as taught) ends at the Taxable row: 3 lines, they do not add up', () => {
    expect(general.lines.map((l) => l.cells.name?.value)).toEqual(['Green Tea', 'Brown Bread', 'Hair Cream']);
    expect(general.checks.map((c) => c.code)).toContain(BR.LINES_TOTAL);
    expect(general.detectedLayout!.table.y1).toBeLessThan(180 / 800);
    expect(parseBill([under], { buyerGstin: US, layout: general.detectedLayout }).lines).toHaveLength(3);
  });
  it('grown to take in the line under the Total: it is an item line; the totals rows are no lines and are read as before (all OK)', () => {
    const r = parseBill([under], { buyerGstin: US, layout: grown });
    expect(r.layoutUsed).toBe('GIVEN');
    expect(r.lines.map((l) => [l.lineNo, l.cells.name?.value, l.cells.qty?.value, l.cells.rate?.value, l.cells.amount?.value, !!l.charge])).toEqual([
      [1, 'Green Tea', 6, 100, 600, false], [2, 'Brown Bread', 10, 40.5, 405, false], [3, 'Hair Cream', 2, 250.25, 500.5, false], [4, 'Garden Hose', 1, 99, 99, false]]);
    expect([r.header.taxable, r.header.tax, r.header.roundOff, r.header.total].map((c) => [c.value, c.state])).toEqual([[1604.5, 'OK'], [158.16, 'OK'], [0.34, 'OK'], [1763, 'OK']]);
    expect(r.checks).toEqual([]);
  });
  it('a charge-like line there (Packing & Forwarding) is a line too: a charge by its words, an item with an item pick; Total / words rows never', () => {
    const pf = page([...top, head,
      item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'),
      item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00'),
      ...tail(180, '1,055.00', '26.38', '0.24', '1,108.00'),
      [250, [['Packing', 55], ['&', 95], ['Forwarding', 105], ['Charges', 160], ['50.00', 515]]],
      [262, [['Despatched', 55], ['through', 110], ['VRL', 150], ['LR', 175], ['45213', 250]]],       // no figure in the Amount column: no line
      [274, [['Amount', 30], ['Chargeable', 70], ['(in', 125], ['words)', 145], ['1,108.00', 515]]]]);
    const lay = parseBill([pf], { buyerGstin: US }).detectedLayout!;
    const big = { ...lay, table: { ...lay.table, y1: 290 / 800 } };
    const r = parseBill([pf], { buyerGstin: US, layout: big });
    expect(r.lines.map((l) => [l.cells.name?.value, l.cells.amount?.value, !!l.charge])).toEqual([['Green Tea', 600, false], ['Brown Bread', 405, false], ['Packing & Forwarding Charges', 50, true]]);
    expect(r.checks.map((c) => c.code)).not.toContain(BR.LINES_TOTAL);
    expect(r.header.total).toMatchObject({ value: 1108, state: 'OK' });
    const asItem = parseBill([pf], { buyerGstin: US, layout: big, picks: [{ name: 'Packing & Forwarding Charges', chargeId: null, item: true }] });
    expect(asItem.lines.map((l) => [l.cells.name?.value, l.cells.qty?.value, l.cells.rate?.value, !!l.charge])[2]).toEqual(['Packing & Forwarding Charges', 1, 50, false]);
    expect(asItem.checks.map((c) => c.code)).not.toContain(BR.LINES_TOTAL);
  });
});

describe('a plain digital bill', () => {
  const r = parseBill([plain], { buyerGstin: US });
  it('reads the header by its labels', () => {
    expect(r.header.billNo).toMatchObject({ value: 'DA-77', state: 'OK', page: 1 });
    expect(r.header.billDate).toMatchObject({ value: '2026-12-16', state: 'OK' });
    expect(r.header.total).toMatchObject({ value: 1646, state: 'OK' });
    expect(r.header.taxable.value).toBe(1505.5);
    expect(r.header.tax).toMatchObject({ value: 140.34, raw: '70.17 + 70.17' });
    expect(r.header.roundOff.value).toBe(0.16);
  });
  it('takes the first GSTIN that is not ours as the supplier\'s', () => {
    expect(r.gstins.map((g) => [g.value, g.role, g.valid])).toEqual([[SUP, 'SUPPLIER', true], [US, 'BUYER', true]]);
    expect(parseBill([plain]).gstins.map((g) => g.role)).toEqual(['SUPPLIER', 'BUYER']);          // "To:" marks the buyer without being told
  });
  it('finds the columns and reads every line', () => {
    expect(r.lines.map((l) => [l.lineNo, l.slPrinted, l.cells.name?.value, l.cells.hsn?.value, l.cells.gst?.value, l.cells.qty?.value, l.cells.unit?.value, l.cells.rate?.value, l.cells.amount?.value])).toEqual([
      [1, 1, 'Green Tea 500 g', '090240', 5, 6, 'NOS', 100, 600], [2, 2, 'Brown Bread 400 g', '190590', 5, 10, 'PKT', 40.5, 405], [3, 3, 'Hair Cream 90 ml', '330510', 18, 2, 'PCS', 250.25, 500.5]]);
    expect(r.lines.every((l) => ['name', 'qty', 'rate', 'amount'].every((k) => l.cells[k as 'name']?.state === 'OK'))).toBe(true);
    expect(r.lines[0].cells.mrp).toBeNull();                       // no such column on the bill
    expect(r.checks).toEqual([]);
  });
  it('gives each cell its own box on the page', () => expect(r.lines[1].cells.name?.box).toEqual({ x: 55, y: 136, w: 85, h: 8 }));
  it('offers the layout it read by, in fractions of the page', () => {
    const l = r.detectedLayout!;
    expect(l.kind).toBe('PDF');
    expect(l.headWords).toEqual(['Sl', 'Description', 'of', 'Goods', 'HSN', 'GST%', 'Qty', 'Unit', 'Rate', 'Amount']);
    expect(l.columns.map((c) => c.meaning)).toEqual(['sl', 'name', 'hsn', 'gst', 'qty', 'unit', 'rate', 'amount']);
    expect(l.columns.every((c, i) => c.x0 < c.x1 && (i === 0 || c.x0 >= l.columns[i - 1].x1 - 1e-9) && c.x1 <= 1)).toBe(true);
    expect(l.spots.billNo).toMatchObject({ label: 'Bill No' });
    expect(l.spots.total).toMatchObject({ label: 'Net Amount' });
  });
  it('that layout, given back, reads the same bill the same way', () => {
    const again = parseBill([plain], { layout: r.detectedLayout, buyerGstin: US });
    expect(again.layoutUsed).toBe('GIVEN');
    expect(again.detectedLayout).toBeNull();
    expect(again.lines.map((l) => l.cells.amount?.value)).toEqual([600, 405, 500.5]);
    expect(again.header.billNo.value).toBe('DA-77');
  });
  it('a layout whose head words are not on the bill is dropped for the general reading, and said', () => {
    const other = { ...r.detectedLayout!, headWords: ['Code', 'Particulars', 'Batch', 'Expiry', 'MRP', 'Net'] };
    const fallback = parseBill([plain], { layout: other });
    expect(fallback.layoutUsed).toBe('GENERAL');
    expect(fallback.lines).toHaveLength(3);
    expect(fallback.checks.map((c) => c.code)).toEqual([BR.LAYOUT_MISMATCH]);
  });
});

describe('rows follow the slope of the text', () => {
  it('a tilted scan: plain y would mix the rows, the straightened rows are the printed ones', () => {
    const scan = tilt(plain, 0.035);
    const byY = new Set(scan.words.map((w) => Math.round((w.y + 4) / 4))).size;
    expect(byY).toBeGreaterThan(20);                                                    // the words of one row are many y apart
    const pr = pageRows(scan, 1);
    expect(pr.straighten.slope).toBeCloseTo(0.035, 2);
    expect(pr.rows.map((r) => r.toks.length)).toEqual(pageRows(plain, 1).rows.map((r) => r.toks.length));
    const r = parseBill([scan], { buyerGstin: US });
    expect(r.lines.map((l) => [l.cells.name?.value, l.cells.qty?.value, l.cells.rate?.value, l.cells.amount?.value])).toEqual([['Green Tea 500 g', 6, 100, 600], ['Brown Bread 400 g', 10, 40.5, 405], ['Hair Cream 90 ml', 2, 250.25, 500.5]]);
  });
  it('a photo: the slope changes down the page and the rows still come out', () => {
    const tall = page([...top, head,
      ...Array.from({ length: 30 }, (_, i) => item(120 + i * 20, String(i + 1), [['Green', 55], ['Tea', 85], ['500', 105], ['g', 125]], '090240', '5', '6', 'NOS', '100.00', '600.00')),
      ...tail(730, '18,000.00', '450.00', '0.00', '18,900.00')]);
    const photo = tilt(tall, -0.01, 0.03);
    const pr = pageRows(photo, 1);
    expect(pr.straighten.slopeChange).toBeCloseTo(0.03, 2);
    const r = parseBill([photo]);
    expect(r.lines.map((l) => l.cells.amount?.value)).toEqual(Array.from({ length: 30 }, () => 600));
    expect(r.header.total.value).toBe(18900);
  });
  it('PDF text is left as it is', () => expect(pageRows(plain, 1).straighten).toEqual({ slope: 0, slopeChange: 0, lean: 0, fan: 0 }));
  it('a photo of a sheet that is not flat (25-12, a real bill): its rows slope differently top, middle and foot, band by band', () => {
    // one steady change of slope cannot follow a curl (that reading found no line at all)
    const foot: [number, Cell[]][] = Array.from({ length: 16 }, (_, i) => [440 + i * 22, [['We', 30], ['declare', 50], ['that', 95], ['this', 120], ['invoice', 145], ['shows', 185], ['the', 220],
      ['actual', 240], ['price', 275], ['of', 305], ['the', 320], ['goods', 340], ['described', 375], ['and', 425], ['that', 450], ['all', 475], ['particulars', 495], ['are', 555]]]);
    const flatTop = page([...top, head,
      ...Array.from({ length: 12 }, (_, i) => item(120 + i * 18, String(i + 1), [['Green', 55], ['Tea', 85], ['500', 105], ['g', 125]], '090240', '5', '6', 'NOS', '100.00', '600.00')),
      ...tail(345, '7,200.00', '180.00', '0.00', '7,560.00'), ...foot]);
    const curled: BrPage = { ...flatTop, source: 'OCR', words: flatTop.words.map((w) => {
      const cx = w.x + w.w / 2, cy = w.y + w.h / 2, u = (cy - 400) / 400, s = -0.1 * u * u;   // level across the middle, curling at top and foot
      return { ...w, y: cy + s * (cx - 300) - w.h / 2, c: 95 };
    }) };
    const r = parseBill([curled]);
    expect(r.lines.map((l) => [l.slPrinted, l.cells.name?.value, l.cells.qty?.value, l.cells.rate?.value, l.cells.amount?.value])).toEqual(Array.from({ length: 12 }, (_, i) => [i + 1, 'Green Tea 500 g', 6, 100, 600]));
    expect([r.header.billNo.value, r.header.total.value]).toEqual(['DA-77', 7560]);
  });
});

describe('a head printed over two rows, quantities with their unit, charges as lines (25-12, real photo bills)', () => {
  const twoRowHead: [number, Cell[]][] = [
    [100, [['Sl', 30], ['Description', 55], ['of', 115], ['Goods', 130], ['HSN/SAC', 230], ['Quantity', 300], ['Rate', 370], ['Rate', 440], ['per', 480], ['Amount', 525]]],
    [111, [['No.', 30], ['(Incl.', 360], ['of', 390], ['Tax)', 402]]],
  ];
  const bill = page([...top, ...twoRowHead,
    [130, [['1', 30], ['Green', 55], ['Tea', 85], ['500', 105], ['g', 125], ['090240', 230], ['6NOS', 310], ['105.00', 365], ['100.00', 440], ['NOS', 480], ['600.00', 525]]],
    [146, [['2', 30], ['Brown', 55], ['Bread', 85], ['090240', 230], ['10', 305], ['PKT.', 320], ['42.53', 370], ['40.50', 445], ['PKT', 480], ['405.00', 525]]],
    [170, [['Packing', 55], ['&', 95], ['Forwarding', 105], ['Charges', 160], ['(GST)', 200], ['50.00', 530]]],   // as the real bill prints it
    ...tail(200, '1,055.00', '26.38', '0.24', '1,108.00')]);
  const r = parseBill([bill], { buyerGstin: US });
  it('the head\'s second row ("No.", "(Incl. of Tax)") is no line, and the rate is the plain Rate, not the one incl. of tax', () => {
    expect(r.lines.map((l) => [l.cells.name?.value, l.cells.qty?.value, l.cells.unit?.value, l.cells.rate?.value, l.cells.amount?.value])).toEqual([
      ['Green Tea 500 g', 6, 'NOS', 100, 600], ['Brown Bread', 10, 'PKT', 40.5, 405], ['Packing & Forwarding Charges (GST)', null, null, null, 50]]);
  });
  it('the lines add up to the taxable value with the charge line', () => {
    expect(r.checks.map((c) => c.code)).not.toContain(BR.LINES_TOTAL);
  });
  it('the charge line is marked for the bill\'s Charges (owner 26-12); the item lines are not', () => {
    expect(r.lines.map((l) => !!l.charge)).toEqual([false, false, true]);
  });
  it('taught as an item (owner 28-12, "if I choose Item it goes to item"): the line stays an item line, the arithmetic still adds up', () => {
    const pfItem = { name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: null, item: true };
    const it1 = parseBill([bill], { buyerGstin: US, picks: [pfItem] });
    expect(it1.lines.map((l) => !!l.charge)).toEqual([false, false, false]);
    expect(it1.lines[2].cells.amount?.value).toBe(50);
    expect(it1.drawn).toEqual([]);
    expect(it1.checks.map((c) => c.code)).not.toContain(BR.LINES_TOTAL);
    expect(it1.checks.filter((c) => c.level === 'ERROR')).toEqual([]);
    expect(it1.checks.filter((c) => c.lineNo === null)).toEqual(r.checks.filter((c) => c.lineNo === null));   // the bill's arithmetic as when it is a charge line
    // no qty and no rate printed (coordinator 28-12): qty 1 and rate = amount put in, for a look, in place of the two "could not be read"
    expect(it1.lines[2].cells.qty).toEqual({ value: 1, raw: '', page: 1, box: null, conf: 0, state: 'LOOK' });
    expect(it1.lines[2].cells.rate).toEqual({ value: 50, raw: '', page: 1, box: null, conf: 0, state: 'LOOK' });
    expect(it1.lines[2].cells.amount).toMatchObject({ value: 50, raw: '50.00', state: 'OK' });
    expect(it1.checks.filter((c) => c.lineNo === 3)).toEqual([{ code: BR.QTY_RATE_PUT_IN, level: 'LOOK', lineNo: 3, cells: ['qty', 'rate'],
      message: 'Line 3: no qty or rate printed: qty 1 and rate = amount were put in. Check them.' }]);
    expect(it1.checks.map((c) => c.code)).not.toContain(BR.CELL_UNREAD);
    // without the item pick the line's qty and rate are left unread (a charge line: the service drops its checks)
    expect(r.lines[2].cells.qty).toMatchObject({ value: null, state: 'ERROR' });
    expect(r.checks.filter((c) => c.lineNo === 3).map((c) => [c.code, c.cells])).toEqual([[BR.CELL_UNREAD, ['qty']], [BR.CELL_UNREAD, ['rate']]]);
    // only by exactly its name: one that only starts alike leaves it a charge line
    expect(parseBill([bill], { buyerGstin: US, picks: [{ ...pfItem, name: 'Packing & Forwarding' }] }).lines.map((l) => !!l.charge)).toEqual([false, false, true]);
  });
  it('an item pick of a name the bill does not print, or of a line whose qty and rate are printed, changes nothing', () => {
    const other = parseBill([bill], { buyerGstin: US, picks: [{ name: 'Garden Hose Pipe', chargeId: null, item: true }] });
    expect(JSON.stringify(other)).toBe(JSON.stringify(r));
    const tea = parseBill([bill], { buyerGstin: US, picks: [{ name: 'Green Tea 500 g', chargeId: null, item: true }] });
    expect(JSON.stringify(tea)).toBe(JSON.stringify(r));
  });
  it('a line no item pick names, with no qty and no rate read: unchanged, still "could not be read"', () => {
    const labour = page([...top, ...twoRowHead,
      [130, [['1', 30], ['Green', 55], ['Tea', 85], ['500', 105], ['g', 125], ['090240', 230], ['6NOS', 310], ['105.00', 365], ['100.00', 440], ['NOS', 480], ['600.00', 525]]],
      [146, [['2', 30], ['Brown', 55], ['Bread', 85], ['090240', 230], ['10', 305], ['PKT.', 320], ['42.53', 370], ['40.50', 445], ['PKT', 480], ['405.00', 525]]],
      [170, [['Labour', 55], ['Work', 90], ['Done', 120], ['50.00', 530]]],
      ...tail(200, '1,055.00', '26.38', '0.24', '1,108.00')]);
    const plain = parseBill([labour], { buyerGstin: US });
    const picked = parseBill([labour], { buyerGstin: US, picks: [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: null, item: true }] });
    expect(JSON.stringify(picked)).toBe(JSON.stringify(plain));
    expect(plain.lines[2].cells.name?.value).toBe('Labour Work Done');
    expect(plain.lines[2].charge).toBeUndefined();                                                  // an item line by its words
    expect(plain.checks.filter((c) => c.lineNo === 3).map((c) => [c.code, c.cells])).toEqual([[BR.CELL_UNREAD, ['qty']], [BR.CELL_UNREAD, ['rate']]]);
    expect(plain.lines[2].cells.qty).toMatchObject({ value: null, state: 'ERROR' });
  });
  it('a quantity glued to its unit is split only for a unit word', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { unitWord, splitQtyUnit } = require('../bill-read.table') as typeof import('../bill-read.table');
    expect(['NOS’', 'NO.', 'Nos.', 'NOS),', 'kgs', 'BOXES', 'X', 'NOSE'].map(unitWord)).toEqual(['NOS', 'NO', 'NOS', 'NOS', 'KGS', 'BOXES', null, null]);
    const tok = (t: string, x: number) => ({ t, x0: x, x1: x + t.length * 5, cy: 0, h: 8, c: 90, page: 1, box: { x, y: 0, w: t.length * 5, h: 8 } });
    const split = (...words: string[]) => { const l = { page: 1, rows: [], toks: { qty: words.map((w, i) => tok(w, i * 40)) } as Record<string, ReturnType<typeof tok>[]> }; splitQtyUnit(l as never); return [l.toks.qty.map((t) => t.t).join(' '), (l.toks.unit ?? []).map((t) => t.t).join(' ')]; };
    expect([split('25NOS'), split('15', 'NOS’'), split('3', 'NO:', 'S/'), split('1NO.'), split('12', 'KGX'), split('2.5KG')]).toEqual([
      ['25', 'NOS'], ['15', 'NOS'], ['3', 'NOS'], ['1', 'NO'], ['12 KGX', ''], ['2.5', 'KG']]);
  });
});

describe('names on two lines', () => {
  it('a wrapped name below its figures joins the line above', () => {
    const p = page([...top, head,
      item(120, '1', [['Whole', 55], ['Wheat', 85], ['Brown', 115]], '190590', '5', '6', 'NOS', '100.00', '600.00'),
      [128, [['Bread', 55], ['200', 85], ['g', 105]]],
      item(145, '2', [['Green', 55], ['Tea', 85]], '090240', '5', '1', 'NOS', '50.00', '50.00'),
      ...tail(170, '650.00', '16.25', '0.50', '683.00')]);
    expect(parseBill([p]).lines.map((l) => l.cells.name?.value)).toEqual(['Whole Wheat Brown Bread 200 g', 'Green Tea']);
  });
  it('a first name line above its figures (it carries the serial no) joins the line below', () => {
    const p = page([...top, head,
      [120, [['1', 30], ['TASTY', 55], ['TIME', 85], ['INSTANT', 110]]],
      [128, [['NOODLES', 55], ['180', 95], ['G', 115], ['190230', 250], ['12', 320], ['6', 368], ['NOS', 395], ['100.00', 445], ['600.00', 515]]],
      [145, [['2', 30], ['GREEN', 55], ['TEA', 85], ['090240', 250], ['5', 320], ['1', 368], ['NOS', 395], ['50.00', 445], ['50.00', 515]]],
      ...tail(170, '650.00', '37.25', '0.50', '725.00')]);
    const r = parseBill([p]);
    expect(r.lines.map((l) => [l.slPrinted, l.cells.name?.value])).toEqual([[1, 'TASTY TIME INSTANT NOODLES 180 G'], [2, 'GREEN TEA']]);
  });
  it('a line under the name that names its own value is not part of the name', () => {
    const p = page([...top, head,
      item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'),
      [128, [['Barcode', 55], ['8901000007183', 95]]],
      ...tail(170, '600.00', '15.00', '0.00', '630.00')]);
    const l = parseBill([p]).lines[0];
    expect(l.cells.name?.value).toBe('Green Tea');
    expect(l.cells.barcode).toMatchObject({ value: '8901000007183', state: 'OK' });
  });
  it('splitTagged leaves ordinary name words alone', () => {
    const tok = (t: string) => ({ t, c: 100, page: 1, box: { x: 0, y: 0, w: 1, h: 1 }, x0: 0, x1: 1, cy: 0, h: 1 });
    expect(splitTagged(['Batch', 'of', 'Biscuits'].map(tok)).tagged).toEqual([]);
    expect(splitTagged(['Batch:', 'B12', 'Exp:', '05/28'].map(tok)).tagged.map(([m, v]) => [m, v[0].t])).toEqual([['batch', 'B12'], ['expiry', '05/28']]);
  });
});

describe('several pages', () => {
  const p1 = page([...top, head,
    item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'),
    item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00'),
    [160, [['continued...', 500]]]]);
  const rows2: [number, Cell[]][] = [
    item(120, '3', [['Hair', 55], ['Cream', 80]], '330510', '18', '2', 'PCS', '250.25', '500.50'),
    ...tail(150, '1,505.50', '70.17', '0.16', '1,646.00')];
  it('"continued" ends a page, the next page (head repeated) goes on, the totals come from the last', () => {
    const r = parseBill([p1, page([...top, head, ...rows2])]);
    expect(r.lines.map((l) => [l.lineNo, l.page, l.cells.name?.value])).toEqual([[1, 1, 'Green Tea'], [2, 1, 'Brown Bread'], [3, 2, 'Hair Cream']]);
    expect(r.header.total).toMatchObject({ value: 1646, page: 2, state: 'OK' });
    expect(r.checks).toEqual([]);
  });
  it('a next page with no head row is read by the first page\'s columns', () => {
    const r = parseBill([p1, page(rows2)]);
    expect(r.lines.map((l) => [l.page, l.cells.amount?.value])).toEqual([[1, 600], [1, 405], [2, 500.5]]);
  });
  it('stopKind: a totals label ends the table; an item named "Total …" does not', () => {
    const row = (...t: string[]) => pageRows(page([[10, t.map((x, i) => [x, 30 + i * 60] as Cell)]]), 1).rows[0];
    expect(stopKind(row('Taxable', 'Value', '93,424.00'), false)).toBe('TOTALS');
    expect(stopKind(row('Total', '55,082.00'), false)).toBe('TOTALS');
    expect(stopKind(row('continued...'), false)).toBe('CONTINUED');
    expect(stopKind(row('Total', 'Care', 'Herbal', 'Shampoo', 'Sachet', '12', '10.00', '120.00'), false)).toBeNull();
    expect(stopKind(row('3', 'Total', 'Care', 'Soap', '12', '10.00', '120.00'), false)).toBeNull();
  });
});

describe('columns named by what they hold', () => {
  it('half the headings unreadable: unit by its words, HSN and GST % by their values, qty / rate / amount by the arithmetic', () => {
    const p = page([...top,
      [100, [['Description', 55], ['of', 115], ['Goods', 130], ['ey', 250], ['Gbl', 310], ['Qty', 365], ['anes', 395], ['Rxlo', 450], ['Amount', 520]]],
      [120, [['Green', 55], ['Tea', 85], ['090240', 250], ['5', 320], ['6', 368], ['NOS', 395], ['100.00', 445], ['600.00', 515]]],
      [136, [['Brown', 55], ['Bread', 85], ['190590', 250], ['5', 320], ['10', 368], ['PKT', 395], ['40.50', 445], ['405.00', 515]]],
      [152, [['Hair', 55], ['Cream', 80], ['330510', 250], ['18', 320], ['2', 368], ['PCS', 395], ['250.25', 445], ['500.50', 515]]],
      ...tail(180, '1,505.50', '70.17', '0.16', '1,646.00')], { source: 'OCR', conf: 95 });
    const r = parseBill([p]);
    expect(r.detectedLayout?.columns.map((c) => c.meaning)).toEqual(['name', 'hsn', 'gst', 'qty', 'unit', 'rate', 'amount']);
    expect(r.lines.map((l) => [l.cells.hsn?.value, l.cells.gst?.value, l.cells.qty?.value, l.cells.unit?.value, l.cells.rate?.value])).toEqual([['090240', 5, 6, 'NOS', 100], ['190590', 5, 10, 'PKT', 40.5], ['330510', 18, 2, 'PCS', 250.25]]);
  });
});

describe('arithmetic checks and what they offer', () => {
  const bill = (lines: [number, Cell[]][], totals = tail(180, '1,005.00', '25.12', '0.76', '1,056.00'), conf = 95) => page([...top, head, ...lines, ...totals], { source: 'OCR', conf });
  it('a lost decimal point is offered when qty x rate = amount proves it, and is never written into the cell', () => {
    const r = parseBill([bill([
      [120, [['1', 30], ['Green', 55], ['Tea', 85], ['090240', 250], ['5', 320], ['6', 368], ['NOS', 395], ['100', 445], ['00', 465], ['600', 515], ['00', 535]]],
      item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00')])]);
    const l = r.lines[0];
    expect(l.cells.rate).toMatchObject({ value: null, raw: '100 00', state: 'LOOK' });
    expect(l.cells.amount).toMatchObject({ value: null, raw: '600 00', state: 'LOOK' });
    expect(l.cells.qty).toMatchObject({ value: 6, state: 'OK' });
    expect(r.checks.filter((c) => c.lineNo === 1).map((c) => [c.code, c.level, c.cells, c.suggest])).toEqual([
      [BR.DECIMAL_POINT, 'LOOK', ['rate'], { cell: 'rate', value: 100 }], [BR.DECIMAL_POINT, 'LOOK', ['amount'], { cell: 'amount', value: 600 }]]);
  });
  it('with nothing to prove it, "434 97" is offered nothing: the cell is unread', () => {
    const r = parseBill([bill([
      [120, [['1', 30], ['Green', 55], ['Tea', 85], ['090240', 250], ['5', 320], ['6', 368], ['NOS', 395], ['434', 445], ['97', 465], ['999', 515], ['99', 535]]]], tail(180, '1,005.00', '25.12', '0.76', '1,056.00'))]);
    expect(r.lines[0].cells.rate).toMatchObject({ value: null, raw: '434 97' });
    expect(r.checks.some((c) => c.lineNo === 1 && c.suggest)).toBe(false);
    expect(r.lines[0].cells.qty?.state).not.toBe('OK');
  });
  it('on a scan a figure is OK only when the line adds up; a line that does not add up is ERROR on its three cells', () => {
    const r = parseBill([bill([
      item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'),
      item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '409.00')])]);
    expect(['qty', 'rate', 'amount'].map((k) => r.lines[0].cells[k as 'qty']?.state)).toEqual(['OK', 'OK', 'OK']);
    expect(['qty', 'rate', 'amount'].map((k) => r.lines[1].cells[k as 'qty']?.state)).toEqual(['ERROR', 'ERROR', 'ERROR']);
    expect(r.lines[1].cells.amount?.value).toBe(409);                                   // what was read stays; nothing is corrected
    expect(r.checks.find((c) => c.code === BR.LINE_AMOUNT)).toMatchObject({ level: 'ERROR', lineNo: 2, cells: ['qty', 'rate', 'amount'] });
  });
  it('a qty that was not read is offered from amount / rate', () => {
    const r = parseBill([bill([
      [120, [['1', 30], ['Green', 55], ['Tea', 85], ['090240', 250], ['5', 320], ['NOS', 395], ['100.00', 445], ['600.00', 515]]],
      item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00')])]);
    expect(r.lines[0].cells.qty).toMatchObject({ value: null, state: 'LOOK' });
    expect(r.checks.find((c) => c.code === BR.CELL_FROM_OTHERS)).toMatchObject({ lineNo: 1, cells: ['qty'], suggest: { cell: 'qty', value: 6 } });
  });
  it('an amount is never made up from a scan\'s own qty x rate', () => {
    const r = parseBill([bill([
      [120, [['1', 30], ['Green', 55], ['Tea', 85], ['090240', 250], ['5', 320], ['6', 368], ['NOS', 395], ['100.00', 445]]],
      item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00')])]);
    expect(r.lines[0].cells.amount).toMatchObject({ value: null, state: 'ERROR' });
    expect(r.checks.filter((c) => c.lineNo === 1 && /qty x rate/.test(c.message))).toEqual([]);
    // … but the bill's own proven taxable value, less the other lines, may offer it
    expect(r.checks.filter((c) => c.lineNo === 1).map((c) => [c.code, c.suggest])).toEqual([[BR.CELL_UNREAD, undefined], [BR.CELL_FROM_OTHERS, { cell: 'amount', value: 600 }]]);
    expect(r.checks.find((c) => c.code === BR.CELL_FROM_OTHERS)?.message).toMatch(/taxable value less the other lines/);
  });
  it('taxable + tax + round off must be the total; the lines must add up to the bill', () => {
    const lines = [item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'), item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00')];
    const good = parseBill([bill(lines)]);
    expect(good.checks).toEqual([]);
    expect([good.header.taxable.state, good.header.tax.state, good.header.roundOff.state, good.header.total.state]).toEqual(['OK', 'OK', 'OK', 'OK']);
    const badTotal = parseBill([bill(lines, tail(180, '1,005.00', '25.12', '0.76', '1,058.00'))]);
    expect(badTotal.checks.map((c) => c.code)).toEqual([BR.TOTAL_SUM]);
    expect(badTotal.header.total.state).toBe('ERROR');
    const lineLost = parseBill([bill(lines.slice(0, 1))]);
    expect(lineLost.checks.map((c) => c.code)).toContain(BR.LINES_TOTAL);
  });
  it('a serial number that jumps says a line was not read', () => {
    const r = parseBill([bill([item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'), item(136, '3', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00')])]);
    expect(r.checks.find((c) => c.code === BR.LINE_MISSING)).toMatchObject({ lineNo: 2, level: 'LOOK' });
  });
  it('on a poor page (many unsure words) nothing unproven is OK', () => {
    const p = bill([item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'), item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00')]);
    p.words.slice(0, 8).forEach((w) => { w.c = 40; });
    const r = parseBill([p]);
    expect(r.lines[1].cells.hsn?.state).toBe('LOOK');
    expect(r.lines[1].cells.name?.state).toBe('LOOK');
    expect(r.lines[1].cells.amount?.state).toBe('OK');                                  // proven by the arithmetic
  });
  it('a name read from a picture is never OK, however sure the reading says it is (a dropped word leaves no trace)', () => {
    const r = parseBill([bill([item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'), item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00')], undefined, 100)]);
    expect(r.lines.map((l) => [l.cells.name?.value, l.cells.name?.state, l.cells.amount?.state])).toEqual([['Green Tea', 'LOOK', 'OK'], ['Brown Bread', 'LOOK', 'OK']]);
  });
  it('no table at all is said, not guessed', () => {
    const r = parseBill([page(top)]);
    expect(r.lines).toEqual([]);
    expect(r.checks.map((c) => c.code)).toEqual(expect.arrayContaining([BR.NO_TABLE]));
    expect(r.detectedLayout).toBeNull();
  });
});

describe('GSTIN', () => {
  it('a wrong check digit is said and the GSTIN is not valid', () => {
    const rows = top.map(([y, c]) => [y, c.map(([t, x]) => [t === SUP ? '33AAAAA0001A1Z9' : t, x] as Cell)] as [number, Cell[]]);
    const r = parseBill([page([...rows, head, item(120, '1', [['Tea', 55]], '090240', '5', '6', 'NOS', '100.00', '600.00')])], { buyerGstin: US });
    expect(r.gstins[0]).toMatchObject({ role: 'SUPPLIER', valid: false });
    expect(r.checks.map((c) => c.code)).toContain(BR.GSTIN_CHECK);
  });
  it('IGST from our own state, or CGST + SGST from another, is shown for a look', () => {
    const igst: [number, Cell[]][] = [[180, [['Taxable', 360], ['Value', 400], ['600.00', 515]]], [194, [['IGST', 360], ['30.00', 525]]], [208, [['Net', 360], ['Amount', 380], ['630.00', 515]]]];
    const r = parseBill([page([...top, head, item(120, '1', [['Tea', 55]], '090240', '5', '6', 'NOS', '100.00', '600.00'), ...igst])], { buyerGstin: US });
    expect(r.taxKinds).toEqual({ igst: true, cgstSgst: false });
    expect(r.checks.map((c) => c.code)).toEqual([BR.GSTIN_STATE_TAX]);
  });
});

describe('e-invoice QR', () => {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const qr = (data: Record<string, unknown>) => `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ data: JSON.stringify(data), iss: 'NIC' })}.c2lnbmF0dXJl`;
  const data = { SellerGstin: SUP, BuyerGstin: US, DocNo: 'DA-77', DocTyp: 'INV', DocDt: '16/12/2026', TotInvVal: 1646, ItemCnt: 3, MainHsnCode: '090240', Irn: 'a'.repeat(64), IrnDt: '2026-12-16 10:00:00' };
  it('is decoded, and never said to be verified', () => {
    expect(decodeEInvoiceQr(qr(data))).toEqual({ sellerGstin: SUP, buyerGstin: US, docNo: 'DA-77', docType: 'INV', docDate: '2026-12-16', totalValue: 1646, itemCount: 3, mainHsn: '090240', irn: 'a'.repeat(64), irnDate: '2026-12-16 10:00:00', signatureVerified: false });
  });
  it('anything else is not an e-invoice QR', () => {
    for (const s of ['', 'upi://pay?pa=shop@bank&am=100', 'a.b.c', `${b64({})}.${b64({ hello: 1 })}.x`, '{"x":1}', 'x'.repeat(9000)]) expect(decodeEInvoiceQr(s)).toBeNull();
  });
  it('agrees with the print: no check; the IRN comes from it', () => {
    const r = parseBill([{ ...plain, qr: [qr(data)] }], { buyerGstin: US });
    expect(r.checks).toEqual([]);
    expect(r.header.irn).toMatchObject({ value: 'a'.repeat(64), state: 'OK' });
    expect(r.einvoice?.signatureVerified).toBe(false);
  });
  it('differs from the print: the print stays, for a look, and the QR\'s value is offered', () => {
    const r = parseBill([{ ...plain, qr: [qr({ ...data, DocDt: '15/12/2026', ItemCnt: 4 })] }], { buyerGstin: US });
    expect(r.header.billDate).toMatchObject({ value: '2026-12-16', state: 'LOOK' });
    expect(r.checks.map((c) => [c.code, c.cells, c.suggest])).toEqual([[BR.QR_DIFFERS, ['billDate'], { cell: 'billDate', value: '2026-12-15' }], [BR.QR_LINE_COUNT, [], undefined]]);
  });
  it('a bill no read from a picture is for a look unless the QR says the same (it feeds the duplicate-bill test)', () => {
    const scan: BrPage = { ...plain, source: 'OCR', words: plain.words.map((w) => ({ ...w, c: 99 })) };
    expect(parseBill([scan]).header.billNo).toMatchObject({ value: 'DA-77', state: 'LOOK' });
    expect(parseBill([{ ...scan, qr: [qr(data)] }]).header.billNo).toMatchObject({ value: 'DA-77', state: 'OK' });
    expect(parseBill([{ ...scan, qr: [qr({ ...data, DocNo: 'DA-71' })] }]).header.billNo).toMatchObject({ value: 'DA-77', state: 'LOOK' });
    expect(parseBill([plain]).header.billNo.state).toBe('OK');                       // PDF text is the bill's own text
  });
  it('fills a header value the print did not give', () => {
    const noBillNo = page([...top.map(([y, c]) => [y, c.filter(([t]) => !['Bill', 'No.', 'DA-77'].includes(t))] as [number, Cell[]]), head, item(120, '1', [['Tea', 55]], '090240', '5', '6', 'NOS', '100.00', '600.00')], { qr: [qr(data)] });
    expect(parseBill([noBillNo]).header.billNo).toMatchObject({ value: 'DA-77', box: null, state: 'OK' });
  });
});

describe('dates against today', () => {
  it('a bill dated after today, or long ago, is for a look', () => {
    expect(parseBill([plain], { today: '2026-12-10' }).checks.map((c) => c.code)).toEqual([BR.DATE_DOUBT]);
    expect(parseBill([plain], { today: '2028-03-01' }).header.billDate.state).toBe('LOOK');
    expect(parseBill([plain], { today: '2026-12-23' }).checks).toEqual([]);
  });
});

describe('the total of the bill', () => {
  const lines3 = [item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'), item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00')];
  const row = (y: number, label: string, v: string): [number, Cell[]] => [y, [...label.split(' ').map((t, i) => [t, 360 + i * 45] as Cell), [v, 515]]];
  const total = (...rows: [string, string][]) => parseBill([page([...top, head, ...lines3, ...rows.map(([l, v], i) => row(170 + i * 14, l, v))])], { buyerGstin: US }).header.total;
  it('is Net Amount / Grand Total, not what the shop still owes', () => {
    expect(total(['Net Amount', '1005.00'], ['Balance Due', '3055.00'])).toMatchObject({ value: 1005, state: 'OK' });
    expect(total(['Amount Due', '3055.00'], ['Grand Total', '1005.00'])).toMatchObject({ value: 1005, state: 'OK' });
    expect(total(['Grand Total', '1005.00'], ['Total Due', '3055.00'])).toMatchObject({ value: 1005, state: 'OK' });
  });
  it('an amount due that stands alone, or differs from a bare Total, is for a look unless the arithmetic proves it', () => {
    expect(total(['Total Qty', '16'], ['Balance Due', '3055.00'])).toMatchObject({ value: 3055, state: 'LOOK' });
    expect(total(['Total', '1005.00'], ['Balance Due', '3055.00'])).toMatchObject({ value: 1005, state: 'LOOK' });
    expect(total(['Total', '1005.00'], ['Balance Due', '1005.00'])).toMatchObject({ value: 1005, state: 'OK' });
    expect(total(['Taxable Value', '1005.00'], ['CGST', '25.00'], ['SGST', '25.00'], ['Balance Due', '1055.00'])).toMatchObject({ value: 1055, state: 'OK' });
  });
  it('never stands as OK while the lines do not add up to the bill, whatever agrees with it', () => {
    const rows: [string, string][] = [['Taxable Value', '1505.00'], ['CGST', '25.00'], ['SGST', '25.00'], ['Net Amount', '1555.00']];
    const p = page([...top, head, ...lines3, ...rows.map(([l, v], i) => row(170 + i * 14, l, v))]);
    const qr = JSON.stringify({ SellerGstin: SUP, DocNo: 'DA-77', DocDt: '16/12/2026', TotInvVal: 1555, ItemCnt: 2 });
    for (const b of [p, { ...p, qr: [qr] }]) {
      const r = parseBill([b], { buyerGstin: US });
      expect(r.checks.find((c) => c.code === BR.LINES_TOTAL)).toMatchObject({ level: 'ERROR', cells: ['taxable', 'total'] });
      expect([r.header.total.value, r.header.total.state, r.header.taxable.state]).toEqual([1555, 'LOOK', 'LOOK']);
    }
  });
  it('filled by the QR, it is not also said to be unread', () => {
    const qr = JSON.stringify({ SellerGstin: SUP, DocNo: 'DA-77', DocDt: '16/12/2026', TotInvVal: 1055, ItemCnt: 2 });
    const p = page([...top, head, ...lines3], { qr: [qr] });
    const r = parseBill([p], { buyerGstin: US });
    expect(r.header.total).toMatchObject({ value: 1055, state: 'OK' });
    expect(r.checks).toEqual([]);
    expect(parseBill([{ ...p, qr: [] }], { buyerGstin: US }).checks.map((c) => [c.code, c.cells])).toEqual([[BR.CELL_UNREAD, ['total']]]);
  });
});

describe('a discount', () => {
  const dHead = (disc: string): [number, Cell[]] => [100, [['Description', 30], ['Qty', 200], ['Rate', 260], [disc, 340], ['Amount', 430]]];
  const disc = (heading: string, qty: string, rate: string, d: string, amount: string, source: BrPage['source'] = 'PDF_TEXT') => {
    const r = parseBill([page([...top, dHead(heading), [120, [['Soap', 30], ['2', 200], ['10.00', 260], ['0', 340], ['20.00', 430]]], [136, [['Shampoo', 30], [qty, 200], [rate, 260], [d, 340], [amount, 430]]]], { source, conf: 96 })], { buyerGstin: US });
    const c = r.lines[1].cells;
    return { value: c.disc?.value, state: c.disc?.state, raw: c.disc?.raw, amount: c.amount?.state, codes: r.checks.filter((k) => k.lineNo === 2).map((k) => [k.code, k.suggest?.value]) };
  };
  it('in percent stays the percent it is', () => expect(disc('Disc', '10', '100.00', '5', '950.00')).toMatchObject({ value: 5, state: 'OK', amount: 'OK', codes: [] }));
  it('in rupees off the line comes back as its percent', () => {
    expect(disc('Disc', '10', '100.00', '50.00', '950.00')).toEqual({ value: 5, state: 'OK', raw: '50.00', amount: 'OK', codes: [] });
    expect(disc('Disc', '10', '100.00', '150.00', '850.00')).toMatchObject({ value: 15, state: 'OK', amount: 'OK' });      // over 100: was given as 150 %
    expect(disc('Disc', '3', '99.90', '10.00', '289.70')).toMatchObject({ value: 3.34, state: 'OK', amount: 'OK' });
  });
  it('in rupees off each unit too', () => expect(disc('Disc', '10', '80.00', '4.00', '760.00')).toMatchObject({ value: 5, state: 'OK', amount: 'OK' }));
  it('that nothing proves is not OK, never over 100, and nothing is worked out from it', () => {
    expect(disc('Disc', '10', '100.00', '50.00', '777.00')).toMatchObject({ value: 50, state: 'LOOK', amount: 'ERROR' });
    expect(disc('Disc', '10', '100.00', '150.00', '777.00')).toMatchObject({ value: null, state: 'LOOK', raw: '150.00' });
    expect(disc('Disc', '--x', '100.00', '50.00', '950.00').codes).toEqual([[BR.CELL_UNREAD, undefined]]);                 // 950 / (100 less 50 %) = 19 was offered; it is 10
  });
  it('printed with a % is a percent, proved or not', () => {
    expect(disc('Disc%', '10', '100.00', '50.00', '777.00')).toMatchObject({ value: 50, state: 'OK' });
    expect(disc('Disc', '10', '100.00', '50%', '777.00')).toMatchObject({ value: 50, state: 'OK' });
  });
});

describe('control characters', () => {
  it('are dropped from the words and from the QR', () => {
    const nul = String.fromCharCode(0);
    const qr = JSON.stringify({ SellerGstin: SUP, DocNo: `DA${nul}-77`, DocDt: '16/12/2026', TotInvVal: 1646, ItemCnt: 3 });
    const p: BrPage = { ...plain, words: plain.words.map((w) => ({ ...w, t: `${w.t.slice(0, 1)}${nul}${w.t.slice(1)}` })), qr: [qr] };
    const r = parseBill([p, page([[10, [[nul, 10]]]])], { buyerGstin: US });
    expect(JSON.stringify(r)).not.toContain('u0000');
    expect([r.header.billNo.value, r.header.billNo.state, r.lines[0].cells.name?.value]).toEqual(['DA-77', 'OK', 'Green Tea 500 g']);
  });
});

// ── a Tally-style bill (25-12-2026, from the owner's first real bills): values UNDER their labels in boxes, the supplier's
// GSTIN printed in two words, the buyer's block under a "Consignee" / "Buyer (Bill to)" heading, CGST / SGST / Round off inside the
// item table, a "Total" row that also counts the quantity, the amount in words, and a tax summary with its own "Total"
describe('a Tally-style bill', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { gstinCheckChar } = require('../bill-read.text') as typeof import('../bill-read.text');
  const T_SUP = `33AAAAA0007A1Z${gstinCheckChar('33AAAAA0007A1Z')}`;
  const OURS_MISREAD = `${US.slice(0, 14)}${US[14] === 'Q' ? 'R' : 'Q'}`;                  // our own GSTIN with its last letter misread
  const IRN = 'a54c2025b2a04532113149f8e1c22b0234f3d5443db2e4807ec672835971c454';
  const tallyRows = (totalFigure: string | null): [number, Cell[]][] => [
    [10, [['IRN', 30], [':', 50], [`${IRN.slice(0, 40)}-`, 60]]],
    [22, [[IRN.slice(40), 60]]],
    [34, [['Ack', 30], ['No.', 50], [':', 68], ['112010036563310', 75]]],
    [46, [['TAX', 250], ['INVOICE', 270]]],
    [58, [['SHREE', 30], ['GANESH', 60], ['TRADERS', 95], ['Invoice', 330], ['No.', 370], ['Dated', 460]]],
    [70, [['12,', 30], ['MAIN', 48], ['ROAD', 72], ['ST/1187', 330], ['17-Dec-26', 460]]],
    [82, [['GSTIN/UIN:', 30], [T_SUP.slice(0, 7), 85], [T_SUP.slice(7), 123]]],
    [94, [['Consignee', 30], ['(Ship', 80], ['to)', 110], ['Delivery', 330], ['Note', 375], ['Dated', 460]]],
    [106, [['OUR', 30], ['SHOP', 50]]],
    [118, [['GSTIN/UIN', 30], [':', 85], [US, 95]]],
    [130, [['Buyer', 30], ['(Bill', 60], ['to)', 90], ["Buyer's", 330], ['Order', 370], ['No.', 400], ['Dated', 460]]],
    [142, [['OUR', 30], ['SHOP', 50], ['PO-9', 330], ['01-Dec-26', 460]]],
    [154, [['GSTIN/UIN', 30], [':', 85], [OURS_MISREAD, 95]]],
    [180, [['Sl', 30], ['Description', 55], ['of', 115], ['Goods', 130], ['HSN', 250], ['GST%', 310], ['Qty', 365], ['Unit', 395], ['Rate', 450], ['Amount', 520]]],
    item(200, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'),
    item(216, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00'),
    [236, [['CGST', 200], ['25.13', 525]]],
    [250, [['SGST', 200], ['25.13', 525]]],
    [264, [['Round', 200], ['Off', 230], ['(-)0.26', 515]]],
    [290, [['Total', 250], ['16', 368], ['NOS', 385], ...(totalFigure ? [[totalFigure, 515] as Cell] : [])]],
    [304, [['Amount', 30], ['Chargeable', 70], ['(in', 125], ['words)', 140], ['E.', 520], ['&', 530], ['O.E', 540]]],
    [316, [['INR', 30], ['One', 50], ['Thousand', 70], ['Fifty', 115], ['Five', 145], ['Only', 170]]],
    [340, [['HSN/SAC', 30], ['Taxable', 250], ['CGST', 330], ['SGST/UTGST', 400], ['Total', 480]]],
    [352, [['Value', 250], ['Rate', 320], ['Amount', 345], ['Rate', 400], ['Amount', 425], ['Tax', 480], ['Amount', 500]]],
    [364, [['090240', 30], ['1,005.00', 250], ['2.5%', 320], ['25.13', 345], ['2.5%', 400], ['25.13', 425], ['50.26', 500]]],
    [376, [['Total:', 200], ['1,005.00', 250], ['25.13', 345], ['25.13', 425], ['50.26', 500]]],
    [390, [['Tax', 30], ['Amount', 50], ['(in', 85], ['words)', 100], [':', 130], ['INR', 140], ['Fifty', 160], ['and', 190], ['Twenty', 210], ['Six', 245], ['paise', 265], ['Only', 295]]],
  ];
  const r = parseBill([page(tallyRows('1,055.00'))], { buyerGstin: US });
  it('reads bill no and date from under their labels, not the order\'s "Dated"', () => {
    expect(r.header.billNo).toMatchObject({ value: 'ST/1187', state: 'OK' });
    expect(r.header.billDate).toMatchObject({ value: '2026-12-17', state: 'OK' });
  });
  it('takes the Total row\'s amount, not its count nor the tax summary\'s Total; the words prove it', () => {
    expect(r.header.total).toMatchObject({ value: 1055, state: 'OK', raw: '1,055.00' });
    expect(r.header.taxable.value).toBe(1005);
    expect(r.header.tax.value).toBe(50.26);
    expect(r.header.roundOff.value).toBe(-0.26);
    expect(r.checks.filter((c) => c.lineNo === null).map((c) => c.code)).toEqual([]);
  });
  it('joins the supplier GSTIN printed in two words; the GSTINs under the buyer\'s headings are the buyer\'s, a misread one too', () => {
    expect(r.gstins.map((g) => [g.value, g.role, g.valid])).toEqual([[T_SUP, 'SUPPLIER', true], [US, 'BUYER', true], [OURS_MISREAD, 'BUYER', false]]);
    expect(parseBill([page(tallyRows('1,055.00'))]).gstins.map((g) => g.role)).toEqual(['SUPPLIER', 'BUYER', 'BUYER']);     // the headings alone say so
  });
  it('reads the IRN printed over two rows, the Ack No, and the supplier\'s name', () => {
    expect(r.header.irn).toMatchObject({ value: IRN, state: 'OK' });
    expect(r.header.ackNo).toMatchObject({ value: '112010036563310', state: 'OK' });
    expect(r.supplierName?.name).toBe('SHREE GANESH TRADERS');
    expect(r.supplierName?.rows[0]).toBe('SHREE GANESH TRADERS');
  });
  it('the total figure missing: the amount in words gives it, for a look (sure only when taxable + tax + round off prove it)', () => {
    const w = parseBill([page(tallyRows(null))], { buyerGstin: US });
    expect(w.header.total).toMatchObject({ value: 1055, state: 'OK' });
    expect(w.checks.find((c) => c.code === BR.TOTAL_FROM_WORDS)?.message).toBe('The bill total is read from the amount in words: 1055.00. Check it.');
    const bare = parseBill([page(tallyRows(null).filter(([y]) => ![236, 250, 264, 340, 352, 364, 376].includes(y)))], { buyerGstin: US });
    expect(bare.header.total).toMatchObject({ value: 1055, state: 'LOOK' });
  });
  it('a figure that is not the words: the words are taken and said (here taxable + tax + round off prove them)', () => {
    const w = parseBill([page(tallyRows('1,955.00'))], { buyerGstin: US });
    expect(w.header.total).toMatchObject({ value: 1055, state: 'OK' });
    expect(w.checks.find((c) => c.code === BR.TOTAL_FROM_WORDS)?.message).toBe('The amount in words says 1055.00, the total figure reads 1955: the words are taken. Check it.');
  });
  it('the same bill as a tilted photo: the same values, for a look', () => {
    const o = parseBill([tilt(page(tallyRows('1,055.00')), 0.01)], { buyerGstin: US });
    expect([o.header.billNo.value, o.header.billDate.value, o.header.total.value, o.supplierName?.name]).toEqual(['ST/1187', '2026-12-17', 1055, 'SHREE GANESH TRADERS']);
    expect(o.gstins.find((g) => g.role === 'SUPPLIER')?.value).toBe(T_SUP);
  });
});

describe('the amount in words', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { amountInWords } = require('../bill-read.header') as typeof import('../bill-read.header');
  const of = (...lines: Cell[][]) => amountInWords(pageRows(page(lines.map((l, i) => [20 + i * 14, l] as [number, Cell[]])), 1).rows)?.value ?? null;
  const say = (text: string) => text.split(' ').map((t, i) => [t, 30 + i * 60] as Cell);
  it('reads Indian amounts, with paise', () => {
    expect(of(say('Amount Chargeable (in words)'), say('Rupees Twenty One Thousand Eight Hundred Nineteen Only'))).toBe(21819);
    expect(of(say('Indian Rupees One Lakh Five Thousand and Fifty paise Only'))).toBe(105000.5);
    expect(of(say('Rs. Two Crore Thirty Lakhs Only'))).toBe(23000000);
    expect(of(say('INR Seven Hundred Twenty Eight and Paise Thirty Only'))).toBe(728.3);
  });
  it('never the tax in words, nor words that are not all numbers', () => {
    expect(of(say('Tax Amount (in words) : INR Seven Hundred Only'))).toBeNull();
    expect(of(say('Rupees Five Hundred Thirty Bananas Only'))).toBeNull();
    expect(of(say('Rupees Five Hundred'))).toBeNull();                                         // no "Only": not sure where it ends
  });
});
