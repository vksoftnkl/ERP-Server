import { parseBill } from '../bill-read.parser';
import { BR } from '../bill-read.checks';
import type { BrPage } from '../bill-read.types';

// A dash between two words of an item name stays, and what stands behind it is not lost ("ZT Soap 10 - 50", owner 29-12-2026). Made-up ZT bills.
type Cell = [text: string, x: number];
type Row = [number, Cell[]];
type Source = BrPage['source'];
const page = (rows: Row[], source: Source): BrPage => ({ source, width: 600, height: 800, qr: [],
  words: rows.flatMap(([y, cells]) => cells.map(([t, x]) => ({ t, x, y, w: t.length * 5, h: 8, c: 95 }))) });
const head: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Qty', 295], ['Rate', 395], ['Amount', 520]]];
/** Words from x = 55 on, a letter's space between. */
const words = (text: string, x = 55): Cell[] => text.split(' ').map((t) => { const c: Cell = [t, x]; x += t.length * 5 + 4; return c; });
const line = (i: number, name: string, beside: Cell[] = []): Row => [120 + i * 16, [[String(i + 1), 30], ...words(name), ...beside, ['2', 305], ['50.00', 390], ['100.00', 520]]];
const bill = (names: string[], src: Source, beside: Cell[] = []) => page([head, ...names.map((n, i) => line(i, n, beside)), [140 + names.length * 16, [['Total', 55], [`${names.length}00.00`, 520]]]], src);
const namesOf = (p: BrPage, opt = {}) => parseBill([p], opt).lines.map((l) => l.cells.name?.value);
const figuresOf = (p: BrPage) => parseBill([p]).lines.map((l) => [l.cells.qty?.value, l.cells.rate?.value, l.cells.amount?.value]);
const three = (n: number) => Array.from({ length: n }, () => [2, 50, 100]);

describe.each<Source>(['PDF_TEXT', 'OCR'])('a dash inside an item name (%s)', (src) => {
  it.each(['-', '–', '—'])('"ZT Soap 10 %s 50" is kept as printed', (d) => {
    for (const name of [`ZT Soap 10 ${d} 50`, `ZT Size 10 ${d} 50 g`, `ZT Tea ${d} Red`, `ZT Pen ${d} 5 ${d} 10`]) {
      const p = bill([name, 'ZT Lace', 'ZT Zip'], src);
      expect(namesOf(p)).toEqual([name, 'ZT Lace', 'ZT Zip']);
      expect(figuresOf(p)).toEqual(three(3));
      expect(parseBill([p]).lines[0].cells.name?.raw).toBe(name);
      expect(parseBill([p]).checks.filter((c) => c.code === BR.MINUS_SIGN)).toEqual([]);
    }
  });
  it('on every line, beside a longer name, and by a taught layout', () => {
    const all = ['ZT Soap 10 - 50', 'ZT Lace 5 - 7', 'ZT Zip 100 - 200'];
    expect(namesOf(bill(all, src))).toEqual(all);
    const longer = ['ZT Soap 10 - 50', 'ZT Washing Powder Blue Large'];
    expect(namesOf(bill(longer, src))).toEqual(longer);
    const layout = parseBill([bill(longer, src)]).detectedLayout!;
    const taught = parseBill([bill(['ZT Soap 10 - 50', 'ZT Lace'], src)], { layout });
    expect([taught.layoutUsed, taught.lines[0].cells.name?.value]).toEqual(['GIVEN', 'ZT Soap 10 - 50']);
  });
  it('a name over two rows: a dash in either row stays, none is made between them', () => {
    const p = bill(['ZT Soap 10 - 50', 'ZT Lace'], src);
    p.words.forEach((w) => { if (w.y === 136 || w.y === 172) w.y += 16; });
    p.words.push(...words('Blue - Large').map(([t, x]) => ({ t, x, y: 131, w: t.length * 5, h: 8, c: 95 })));
    expect(namesOf(p)).toEqual(['ZT Soap 10 - 50 Blue - Large', 'ZT Lace']);
  });
  it('a dash at the start or the end of a name is dropped as before', () => {
    expect(namesOf(bill(['ZT Lace -', '- ZT Zip'], src))).toEqual(['ZT Lace', 'ZT Zip']);
  });
  it('the figures of a column without a heading never slip into the name', () => {
    const p = bill(['ZT Soap 10 -', 'ZT Lace', 'ZT Zip'], src, [['640', 120]]);                    // 640 stands right behind the dash of line 1
    expect(namesOf(p)).toEqual(['ZT Soap 10', 'ZT Lace', 'ZT Zip']);
    const far = bill(['ZT Soap 10 - 50', 'ZT Lace', 'ZT Zip'], src, [['640', 215]]);
    expect(namesOf(far)).toEqual(['ZT Soap 10 - 50', 'ZT Lace', 'ZT Zip']);
    expect(figuresOf(far)).toEqual(three(3));
  });
  it('figures beside their heading stay in their column, also with a dash before them on every row', () => {
    const at = (heading: string, names: string[], value: (i: number) => string, x = 130) => page([[100, [['#', 30], ['Item', 55], ['name', 80], [heading, x], ['Rate', 395], ['Amount', 520]]],
      ...names.map((n, i): Row => [120 + i * 16, [[String(i + 1), 30], ['ZT', 55], [n, 70], ['-', 95], [value(i), 106], ['50.00', 390], [`${(i + 2) * 50}.00`, 520]]])], src);
    for (const names of [['Soap'], ['Soap', 'Lace', 'Zips']]) {
      const r = parseBill([at('Qty', names, (i) => String(i + 2))]);
      expect(r.lines.map((l) => [l.cells.name?.value, l.cells.qty?.value])).toEqual(names.map((n, i) => [`ZT ${n}`, i + 2]));
    }
    expect(namesOf(at('Qty', ['Soap', 'Lace'], (i) => String(i + 2), 180))).toEqual(['ZT Soap', 'ZT Lace']);        // far from Qty, which has no words: not the name's either
    expect(parseBill([at('HSN', ['Soap'], () => '3401')]).lines.map((l) => [l.cells.name?.value, l.cells.hsn?.value])).toEqual([['ZT Soap', '3401']]);
    // no HSN code and no unit: the name's
    for (const h of ['HSN', 'Unit']) expect(namesOf(at(h, ['Soap'], () => '50'))).toEqual(['ZT Soap - 50']);
  });
  it('a dash far from its words is none of the name', () => {
    const p = bill(['ZT Lace', 'ZT Washing Powder Blue Large Pack'], src);
    p.words.push({ t: '-', x: 125, y: 120, w: 5, h: 8, c: 95 }, { t: 'Red', x: 160, y: 120, w: 15, h: 8, c: 95 });
    expect(namesOf(p)[0]).toBe('ZT Lace Red');
  });
});
it('a speck on a scan is no dash: barely read, or not at half height', () => {
  for (const change of [{ c: 60 }, { y: 126, h: 2 }]) {
    const p = bill(['ZT Tea - Red', 'ZT Lace'], 'OCR');
    Object.assign(p.words.find((w) => w.t === '-')!, change);
    expect(namesOf(p)[0]).toBe('ZT Tea Red');
  }
});
