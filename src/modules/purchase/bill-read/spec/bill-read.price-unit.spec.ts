import { parseBill } from '../bill-read.parser';
import type { BrLayout, BrPage, BrParsed } from '../bill-read.types';

// "Price/ Unit" is ONE heading (the rate); Price | Unit side by side are two columns (owner 29-12-2026). Made-up ZT bills only.
type Cell = [text: string, x: number];
type Row = [number, Cell[]];
/** Each word 5 units a letter wide, 8 high. */
const page = (rows: Row[], source: BrPage['source']): BrPage => ({ source, width: 600, height: 800, qr: [],
  words: rows.flatMap(([y, cells]) => cells.map(([t, x]) => ({ t, x, y, w: t.length * 5, h: 8, c: 95 }))) });
const SOURCES: BrPage['source'][] = ['PDF_TEXT', 'OCR'];
const top: Row[] = [[20, [['ZT', 30], ['TRIMMINGS', 45]]], [40, [['Invoice', 400], ['No.', 440], ['ZT-901', 460]]], [55, [['Date', 400], ['15/12/2026', 425]]]];

/** Three lines under a head whose rate heading is given; `units` = a unit word printed beside each price. */
const small = (rateHead: Cell[], units: string[] | null, source: BrPage['source']): BrPage => {
  const row = (y: number, sl: string, name: string, qty: string, rate: string, amount: string, i: number): Row =>
    [y, [[sl, 30], ['ZT', 55], [name, 70], [qty, 300], [rate, 365], ...(units ? [[units[i], 400] as Cell] : []), [amount, 515]]];
  return page([...top, [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], ...rateHead, ['Amount', 515]]],
    row(120, '1', 'Lace', '6', '100.00', '600.00', 0), row(136, '2', 'Ribbon', '10', '40.50', '405.00', 1), row(152, '3', 'Buckle', '2', '250.25', '500.50', 2),
    [175, [['Total', 55], ['18', 300], ['1,505.50', 515]]]], source);
};
const cells = (r: BrParsed) => r.lines.map((l) => [l.cells.qty?.value, l.cells.unit?.value ?? null, l.cells.rate?.value, l.cells.amount?.value]);
const meanings = (r: BrParsed) => r.detectedLayout?.columns.map((c) => c.meaning);
const ONE = [[6, null, 100, 600], [10, null, 40.5, 405], [2, null, 250.25, 500.5]];
const TWO = [[6, 'NOS', 100, 600], [10, 'PKT', 40.5, 405], [2, 'PCS', 250.25, 500.5]];
const UNITS = ['NOS', 'PKT', 'PCS'];

const SLASH: [string, Cell[]][] = [
  ['Price/ Unit', [['Price/', 362], ['Unit', 398]]], ['Price / Unit', [['Price', 360], ['/', 388], ['Unit', 398]]], ['Price /Unit', [['Price', 362], ['/Unit', 393]]],
  ['Price/Unit', [['Price/Unit', 362]]], ['Price/Unit(₹)', [['Price/Unit(₹)', 355]]],
  ['Rate/ Unit', [['Rate/', 365], ['Unit', 398]]], ['Rate/Unit', [['Rate/Unit', 362]]]];

describe('"Price/ Unit" printed as one heading', () => {
  for (const source of SOURCES) {
    it.each(SLASH)(`%s over figures only is one column, the rate, and no unit is made up (${source})`, (_, head) => {
      const r = parseBill([small(head, null, source)]);
      expect(meanings(r)).toEqual(['sl', 'name', 'qty', 'rate', 'amount']);
      expect(cells(r)).toEqual(ONE);
      expect(r.lines.every((l) => l.cells.unit === null)).toBe(true);
    });
    it.each(SLASH)(`%s with the unit printed beside each price: the rate and the unit are both read (${source})`, (_, head) => {
      expect(cells(parseBill([small(head, UNITS, source)]))).toEqual(TWO);
    });
  }
  it.each<[string, Cell[]]>([['PricelUnit', [['PricelUnit', 362]]], ['PriceIUnit', [['PriceIUnit', 362]]], ['Price|Unit', [['Price|Unit', 362]]], ['Prlce/Unlt', [['Prlce/Unlt', 362]]], ['PriceUnit', [['PriceUnit', 362]]]])(
    'a scan reads the slash of the one word as a letter (%s): the rate, or two columns when units stand there', (_, head) => {
      // the prices run under the end of the word, as they do where it is one column
      const one = small(head, null, 'OCR');
      one.words.forEach((w) => { if (/^(100\.00|40\.50|250\.25)$/.test(w.t)) w.x = 382; });
      expect(meanings(parseBill([one]))).toEqual(['sl', 'name', 'qty', 'rate', 'amount']);
      expect(cells(parseBill([one]))).toEqual(ONE);
      expect(cells(parseBill([small(head, UNITS, 'OCR')]))).toEqual(TWO);
    });
  it.each<[string, Cell[]]>([['Price l Unit', [['Price', 360], ['l', 388], ['Unit', 398]]], ['Pricel Unit', [['Pricel', 362], ['Unit', 398]]], ['Price lUnit', [['Price', 362], ['lUnit', 393]]],
    ['Price | Unit', [['Price', 360], ['|', 388], ['Unit', 398]]], ['Prices Unit', [['Prices', 362], ['Unit', 398]]], ['Price Unit', [['Price', 362], ['Unit', 398]]]])(
    'a scan loses the slash (%s): one column when the prices run under "Unit", two when units stand there', (_, head) => {
      const one = small(head, null, 'OCR');
      one.words.forEach((w) => { if (/^(100\.00|40\.50|250\.25)$/.test(w.t)) w.x = 385; });
      expect(meanings(parseBill([one]))).toEqual(['sl', 'name', 'qty', 'rate', 'amount']);
      expect(cells(parseBill([one]))).toEqual(ONE);
      expect(cells(parseBill([small(head, UNITS, 'OCR')]))).toEqual(TWO);
    });
});

describe('Price | Unit as two columns', () => {
  for (const source of SOURCES) {
    it.each<[string, Cell[]]>([['Price  Unit', [['Price', 365], ['Unit', 400]]], ['Rate  Unit', [['Rate', 365], ['Unit', 400]]], ['Rate, Unit very close', [['Rate', 370], ['Unit', 395]]]])(
      `%s stay two, the unit is read (${source})`, (_, head) => {
        const r = parseBill([small(head, UNITS, source)]);
        expect(meanings(r)).toEqual(['sl', 'name', 'qty', 'rate', 'unit', 'amount']);
        expect(cells(r)).toEqual(TWO);
      });
    it(`a Unit column with nothing in it stays a column, its cells empty (${source})`, () => {
      const r = parseBill([small([['Price', 365], ['Unit', 402]], null, source)]);
      expect(meanings(r)).toEqual(['sl', 'name', 'qty', 'rate', 'unit', 'amount']);
      expect(cells(r)).toEqual(ONE);
    });
    it(`a Unit column that is filled on some rows only stays a column (${source})`, () => {
      const p = small([['Price/', 362], ['Unit', 398]], UNITS, source);
      p.words = p.words.filter((w) => w.t !== 'NOS' && w.t !== 'PCS');
      expect(cells(parseBill([p]))).toEqual([ONE[0], TWO[1], ONE[2]]);
    });
  }
  it('one unit among twelve lines: two columns in PDF text (exact); on a scan a word that rare is a speck', () => {
    const rows = Array.from({ length: 12 }, (_, i): Row => [120 + i * 14, [[String(i + 1), 30], ['ZT', 55], ['Lace', 70], ['6', 300], ['100.00', 365], ...(i === 7 ? [['NOS', 400] as Cell] : []), ['600.00', 515]]]);
    const bill: Row[] = [...top, [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], ['Price/', 362], ['Unit', 398], ['Amount', 515]]], ...rows];
    const pdf = parseBill([page(bill, 'PDF_TEXT')]);
    expect(cells(pdf)).toEqual(rows.map((_, i) => [6, i === 7 ? 'NOS' : null, 100, 600]));
    const scan = cells(parseBill([page(bill, 'OCR')]));
    expect(scan.filter((_, i) => i !== 7)).toEqual(Array.from({ length: 11 }, () => [6, null, 100, 600]));
  });
  it('"Unit" beside "Price/ Unit": the unit and the rate, not a "Unit Price"', () => {
    for (const source of SOURCES) {
      const row = (y: number, sl: string, name: string, qty: string, unit: string, rate: string, amount: string): Row => [y, [[sl, 30], ['ZT', 55], [name, 70], [qty, 300], [unit, 340], [rate, 375], [amount, 515]]];
      const r = parseBill([page([...top, [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], ['Unit', 340], ['Price/', 372], ['Unit', 407], ['Amount', 515]]],
        row(120, '1', 'Lace', '6', 'NOS', '100.00', '600.00'), row(136, '2', 'Ribbon', '10', 'PKT', '40.50', '405.00'), row(152, '3', 'Buckle', '2', 'PCS', '250.25', '500.50'),
        [175, [['Total', 55], ['18', 300], ['1,505.50', 515]]]], source)]);
      expect(cells(r)).toEqual(TWO);
    }
  });
});

describe('a whole bill of this shape: #, Item name, HSN/ SAC (empty), Quantity, Price/ Unit, Amount', () => {
  const head: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['HSN/', 230], ['SAC', 255], ['Quantity', 300], ['Price/', 375], ['Unit', 410], ['Amount', 520]]];
  // figures stand to the right of their columns, the rupee sign a letter before each
  const money = (t: string, right: number): Cell[] => [['₹', right - t.length * 5 - 9], [t, right - t.length * 5]];
  const line = (y: number, sl: string, name: Cell[], qty: string, rate: string, amount: string): Row => [y, [[sl, 30], ...name, [qty, 340 - qty.length * 5], ...money(rate, 430), ...money(amount, 550)]];
  const p1: Row[] = [...top, head,
    line(120, '1', [['ZT', 55], ['POLY', 70], ['THREAD', 95], ['100T', 130]], '15', '350.00', '5,250.00'),
    line(140, '2', [['ZT', 55], ['WIDE', 70], ['ELASTIC', 95], ['1.50', 135]], '1', '250.00', '250.00'), [150, [['INCH', 55]]],
    line(166, '3', [['ZT', 55], ['MARKER', 70]], '3', '60.00', '180.00')];
  const p2: Row[] = [...top, head,
    line(120, '4', [['ZT', 55], ['BUTTON', 70], ['PKT', 105]], '9', '30.00', '270.00'),
    line(140, '5', [['ZT', 55], ['BOBBIN', 70], ['CASE', 105], ['BIG', 130]], '50', '32.00', '1,600.00'), [150, [['SPL', 55]]]];
  const p3: Row[] = [...top, head,
    line(120, '6', [['ZT', 55], ['PEN', 70], ['WHITE', 90]], '2', '130.00', '260.00'),
    [140, [['Total', 55], ['80', 330], ...money('7,810.00', 550)]],
    [170, [['Invoice', 30], ['Amount', 70], ['In', 105], ['Words', 120]]], [182, [['Seven', 30], ['Thousand', 60], ['Eight', 105], ['Hundred', 135], ['Ten', 175], ['Rupees', 195], ['only', 230]]]];
  const want = [['ZT POLY THREAD 100T', 15, 350, 5250], ['ZT WIDE ELASTIC 1.50 INCH', 1, 250, 250], ['ZT MARKER', 3, 60, 180],
    ['ZT BUTTON PKT', 9, 30, 270], ['ZT BOBBIN CASE BIG SPL', 50, 32, 1600], ['ZT PEN WHITE', 2, 130, 260]];
  const lines = (r: BrParsed) => r.lines.map((l) => [l.cells.name?.value, l.cells.qty?.value, l.cells.rate?.value, l.cells.amount?.value]);
  for (const source of SOURCES) {
    const pages = [p1, p2, p3].map((rows) => page(rows, source));
    it(`every line right over three pages, the Total row is no line, no unit is made up (${source})`, () => {
      const r = parseBill(pages);
      expect(lines(r)).toEqual(want);
      expect(r.lines.map((l) => [l.slPrinted, l.page])).toEqual([[1, 1], [2, 1], [3, 1], [4, 2], [5, 2], [6, 3]]);
      expect(r.lines.every((l) => l.cells.unit === null && l.cells.hsn?.value == null)).toBe(true);
      expect(r.header.total.value).toBe(7810);
      expect(r.checks.filter((c) => c.level === 'ERROR')).toEqual([]);
    });
    it(`the layout it offers for teaching, given back, reads the bill the same (${source})`, () => {
      const layout = parseBill(pages).detectedLayout!;
      expect(layout.headWords).toEqual(['#', 'Item', 'name', 'HSN/', 'SAC', 'Quantity', 'Price/', 'Unit', 'Amount']);
      const r = parseBill(pages, { layout });
      expect(r.layoutUsed).toBe('GIVEN');
      expect(lines(r)).toEqual(want);
    });
  }
  it('a layout taught before this rule (head words as printed, one wide rate column, or a rate and a unit column) is read as it was taught', () => {
    const now = parseBill([page(p1, 'PDF_TEXT')]).detectedLayout!;
    const rate = now.columns.find((c) => c.meaning === 'rate')!;
    expect(lines(parseBill([page(p1, 'PDF_TEXT')], { layout: now }))).toEqual(want.slice(0, 3));
    const split: BrLayout = { ...now, columns: now.columns.flatMap((c) => (c === rate ? [{ ...c, x1: 432 / 600 }, { meaning: 'unit' as const, x0: 432 / 600, x1: c.x1 }] : [c])) };
    const r = parseBill([page(p1, 'PDF_TEXT')], { layout: split });
    expect(r.layoutUsed).toBe('GIVEN');
    expect(lines(r)).toEqual(want.slice(0, 3));
    expect(r.lines.every((l) => l.cells.unit?.value === null)).toBe(true);          // the taught Unit column is kept, empty
  });
});

describe('Unit | Rate standing close is two columns, "Unit Rate" over prices is one', () => {
  const bill = (h: [string, string], left: string[] | null, source: BrPage['source']): BrPage => {
    const row = (y: number, sl: string, name: string, qty: string, rate: string, amount: string, i: number): Row =>
      [y, [[sl, 30], ['ZT', 55], [name, 70], [qty, 300], ...(left ? [[left[i], 366] as Cell] : []), [rate, 392], [amount, 515]]];
    return page([...top, [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], [h[0], 365], [h[1], 395], ['Amount', 515]]],
      row(120, '1', 'Lace', '6', '100.00', '600.00', 0), row(136, '2', 'Ribbon', '10', '40.50', '405.00', 1), row(152, '3', 'Buckle', '2', '250.25', '500.50', 2),
      [175, [['Total', 55], ['18', 300], ['1,505.50', 515]]]], source);
  };
  for (const source of SOURCES) for (const h of [['Unit', 'Rate'], ['Unit', 'Price']] as [string, string][]) {
    it(`${h.join(' | ')} with units below: both read (${source})`, () => {
      const r = parseBill([bill(h, UNITS, source)]);
      expect(meanings(r)).toEqual(['sl', 'name', 'qty', 'unit', 'rate', 'amount']);
      expect(cells(r)).toEqual(TWO);
    });
    it(`"${h.join(' ')}" over prices only stays one heading, no unit made up (${source})`, () => {
      const r = parseBill([bill(h, null, source)]);
      expect(meanings(r)).toEqual(['sl', 'name', 'qty', 'rate', 'amount']);
      expect(cells(r)).toEqual(ONE);
    });
    it(`"${h.join(' ')}" with Rs before each price stays one heading (${source})`, () => {
      expect(cells(parseBill([bill(h, ['Rs', 'Rs.', 'Rs'], source)]))).toEqual(ONE);
    });
  }
  it('one long name with a unit word under "Unit" of "Unit Price" does not make a unit column', () => {
    for (const source of SOURCES) {
      const p = bill(['Unit', 'Price'], null, source);
      p.words.push({ t: '100', x: 345, y: 152, w: 15, h: 8, c: 95 }, { t: 'G', x: 366, y: 152, w: 5, h: 8, c: 95 });
      const r = parseBill([p]);
      expect(meanings(r)).not.toContain('unit');
      expect(cells(r).slice(0, 2)).toEqual(ONE.slice(0, 2));
    }
  });
});
