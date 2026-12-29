import { parseBill } from '../bill-read.parser';
import type { BrPage } from '../bill-read.types';

// A scan reads the rupee sign as "%", "£", "=", "X" … (owner 29-12-2026): the figure behind it counts, in the money columns only. Made-up ZT bills.
type Cell = [text: string, x: number];
type Row = [number, Cell[]];
const page = (rows: Row[], source: BrPage['source'] = 'OCR'): BrPage => ({ source, width: 600, height: 800, qr: [],
  words: rows.flatMap(([y, cells]) => cells.map(([t, x]) => ({ t, x, y, w: t.length * 5, h: 8, c: 95 }))) });
const head: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], ['Price/', 365], ['Unit', 400], ['Amount', 515]]];
/** A figure ending at `right`, its sign (if any) a letter before it. */
const fig = (sign: string, t: string, right: number): Cell[] => [...(sign ? [[sign, right - t.length * 5 - 4 - sign.length * 5] as Cell] : []), [t, right - t.length * 5]];
const DATA: [string, string, string, string][] = [['Lace', '6', '100.00', '600.00'], ['Ribbon', '10', '40.50', '405.00'], ['Buckle', '2', '250.25', '500.50'], ['Zip', '5', '1,050.00', '5,250.00']];
const bill = (signs: [string, string][], source?: BrPage['source'], h = head) => page([h, ...DATA.map(([name, qty, rate, amount], i): Row =>
  [120 + i * 16, [[String(i + 1), 30], ['ZT', 55], [name, 70], [qty, 300], ...fig(signs[i][0], rate, 415), ...fig(signs[i][1], amount, 550)]]), [200, [['Total', 55], ['23', 300], ['6,755.50', 510]]]], source);
const cells = (p: BrPage, layout = undefined as never) => parseBill([p], { layout }).lines.map((l) => [l.cells.qty?.value, l.cells.rate?.value, l.cells.amount?.value]);
const RIGHT = [[6, 100, 600], [10, 40.5, 405], [2, 250.25, 500.5], [5, 1050, 5250]];
const all = (s: string): [string, string][] => DATA.map(() => [s, s]);

describe('a misread rupee sign before a price or an amount', () => {
  it.each(['%', '£', '€', '=', '<', '@', '®', '©', '&', '?', '¥', '₹'])('"%s 350.00" is read as its figure, no unit is made up', (s) => {
    const r = parseBill([bill(all(s))]);
    expect(cells(bill(all(s)))).toEqual(RIGHT);
    expect(r.lines.every((l) => l.cells.unit === null)).toBe(true);
  });
  it('another reading on every row, and one row with none', () => expect(cells(bill([['%', '£'], ['', '='], ['®', ''], ['<', '%']]))).toEqual(RIGHT));
  it('the sign against the figure ("£230.00", "%40.50")', () => {
    const p = bill(all(''));
    p.words.forEach((w) => { if (/\d\.\d\d$/.test(w.t) && w.y < 200) { w.t = `${w.t.startsWith('4') ? '%' : '£'}${w.t}`; w.x -= 5; w.w += 5; } });
    expect(cells(p)).toEqual(RIGHT);
  });
  it('whole-rupee prices under a money heading', () => {
    const p = page([head, [120, [['1', 30], ['ZT', 55], ['Lace', 70], ['6', 300], ...fig('%', '100', 415), ...fig('£', '600', 550)]], [136, [['2', 30], ['ZT', 55], ['Zip', 70], ['5', 300], ...fig('%', '50', 415), ...fig('£', '250', 550)]]]);
    expect(cells(p)).toEqual([[6, 100, 600], [5, 50, 250]]);
  });
  it('a lone letter only where the column shows the sign on two more rows', () => {
    expect(cells(bill([['%', '%'], ['X', 'Z'], ['=', '£'], ['£', '%']]))).toEqual(RIGHT);
    const lone = cells(bill([['', ''], ['X', ''], ['', ''], ['', '']]));
    expect(lone[1][1]).toBeNull();                                 // nothing says it is a rupee sign: left for a look
    expect(lone.filter((_, i) => i !== 1)).toEqual(RIGHT.filter((_, i) => i !== 1));
  });
  it('on a next page with no heading, and by a taught layout', () => {
    const p1 = bill(all('%')); p1.words = p1.words.filter((w) => w.y < 200);
    const p2 = bill(all('£')); p2.words = p2.words.filter((w) => w.y > 100);
    const r = parseBill([p1, p2]);
    expect(r.lines.map((l) => [l.cells.qty?.value, l.cells.rate?.value, l.cells.amount?.value])).toEqual([...RIGHT, ...RIGHT]);
    const layout = parseBill([bill(all(''))]).detectedLayout!;
    const taught = parseBill([bill(all('%'))], { layout });
    expect(taught.layoutUsed).toBe('GIVEN');
    expect(taught.lines.map((l) => [l.cells.qty?.value, l.cells.rate?.value, l.cells.amount?.value])).toEqual(RIGHT);
  });
});

describe('what keeps its meaning', () => {
  const one = (rate: Cell[], amount: Cell[], h = head, source?: BrPage['source']) => {
    const rows = DATA.map(([name, qty, r, a], i): Row => [120 + i * 16, [[String(i + 1), 30], ['ZT', 55], [name, 70], [qty, 300], ...(i === 1 ? rate : fig('', r, 415)), ...(i === 1 ? amount : fig('', a, 550))]]);
    return parseBill([page([h, ...rows], source)]).lines[1].cells;
  };
  it('a minus, a bracketed negative and Rs', () => {
    expect(one(fig('', '40.50', 415), fig('', '-405.00', 550)).amount?.value).toBe(-405);
    expect(one(fig('', '40.50', 415), fig('', '(405.00)', 550)).amount?.value).toBe(-405);
    expect(one(fig('Rs', '40.50', 415), fig('Rs.', '405.00', 550))).toMatchObject({ rate: { value: 40.5 }, amount: { value: 405 } });
    for (const minus of ['-%', '-£', '(%']) expect(one(fig('', '40.50', 415), fig(minus, '405.00', 550)).amount?.value ?? null).toBeNull();   // may be a negative: never read as plus
  });
  it('a minus or bracket standing apart before the sign: left unread, never a plus', () => {
    for (const minus of ['-', '(']) expect(one(fig('', '40.50', 415), [[minus, 502], ['£', 509], ['405.00', 518]]).amount?.value ?? null).toBeNull();
  });
  it('digits before a figure are never dropped', () => expect(one(fig('', '40.50', 415), fig('7', '405.00', 550)).amount?.value ?? null).toBeNull());
  it('a "%" that belongs to the discount on its left stays the discount\'s', () => {
    const h: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], ['Rate', 375], ['Disc', 440], ['Amount', 515]]];
    const rows = [['Lace', '6', '100.00', '5', '570.00'], ['Zip', '10', '40.00', '10', '360.00'], ['Pin', '2', '250.00', '5', '475.00']]
      .map(([name, qty, rate, disc, amount], i): Row => [120 + i * 16, [[String(i + 1), 30], ['ZT', 55], [name, 70], [qty, 300], ...fig('%', rate, 405), [disc, 455 - disc.length * 5], ['%', 458], ...fig('£', amount, 550)]]);
    const r = parseBill([page([h, ...rows])]);
    expect(r.lines.map((l) => [l.cells.rate?.value, l.cells.disc?.value, l.cells.disc?.raw, l.cells.amount?.value])).toEqual([[100, 5, '5 %', 570], [40, 10, '10 %', 360], [250, 5, '5 %', 475]]);
  });
  it('a "%" right before the money column, no Disc heading read: still the discount\'s', () => {
    const h: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], ['Rate', 375], ['Amount', 515]]];
    const row = (y: number, name: string, amount: string): Row => [y, [['1', 30], ['ZT', 55], [name, 70], ['6', 300], ['100.00', 375], ['5', 490], ['%', 497], [amount, 512]]];
    const p = page([h, row(120, 'Lace', '570.00'), row(136, 'Zip', '570.00')]);
    expect(parseBill([p]).lines.every((l) => !/₹/.test(JSON.stringify(l.cells)))).toBe(true);
  });
  it('a unit letter before a price is no sign ("5 L 100.00")', () => {
    const h: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], ['Unit', 350], ['Rate', 395], ['Amount', 515]]];
    const row = (y: number, name: string): Row => [y, [['1', 30], ['ZT', 55], [name, 70], ['5', 300], ['L', 355], ['100.00', 390], ['500.00', 515]]];
    expect(parseBill([page([h, row(120, 'Oil'), row(136, 'Ink')])]).lines.map((l) => [l.cells.qty?.value, l.cells.unit?.value, l.cells.rate?.value])).toEqual([[5, 'L', 100], [5, 'L', 100]]);
  });
  it('PDF text is left as it is: nothing is misread there', () => {
    const r = parseBill([bill(all('%'), 'PDF_TEXT')]);
    expect(r.lines.every((l) => (l.cells.rate?.value ?? null) === null)).toBe(true);
    expect(cells(bill(all('₹'), 'PDF_TEXT'))).toEqual(RIGHT);
  });
});

// review 29-12: "~", "=" are common scans of a minus, "§", "&" of a digit
describe('how sure a repaired figure is', () => {
  const HEAD: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], ['Rate', 375], ['Amount', 515]]];
  /** Lines of qty 1; `amounts` as printed, the sign apart when a space is in it. */
  const lines = (amounts: string[]) => parseBill([page([HEAD, ...amounts.map((a, i): Row => {
    const [sign, num] = a.includes(' ') ? a.split(' ') : ['', a];
    return [120 + i * 14, [[String(i + 1), 30], ['ZT', 55], ['Lace', 70], ['1', 300], ['50.00', 380], ...fig(sign, num, 550)]];
  })])]).lines.map((l) => l.cells);
  const SIGNS = ['~', '=', '§', '&', '¬', '$', '!', '#', '*', '<', '?', '£', '%'];
  it.each(SIGNS)('one line with "%s50.00" or "%s 50.00" on a bill that prints no rupee sign: never sure, though 1 x 50.00 fits', (s) => {
    for (const odd of [`${s}50.00`, `${s} 50.00`]) {
      const c = lines(['50.00', '50.00', '50.00', odd, '50.00'])[3];
      expect(c.amount?.state).not.toBe('OK');
      expect([50, null]).toContain(c.amount?.value ?? null);
      expect(c.amount?.raw).toBe(odd);                                                      // what the scan saw, not what was made of it
    }
  });
  it('a return line on a bill that prints the sign on every line', () => {
    const plain = ['% 50.00', '£ 50.00', '% 50.00', '® 50.00', '% 50.00', '£ 50.00'];
    expect(lines(plain).map((c) => [c.amount?.value, c.amount?.state, c.amount?.raw])).toEqual(plain.map((raw) => [50, 'OK', raw]));
    for (const odd of ['= 50.00', '~ 50.00', '=50.00', '~50.00', '& 50.00', '&50.00', '§50.00', '§ 50.00']) {
      const c = lines([...plain, odd])[6].amount!;
      expect([c.value, c.state, c.raw]).toEqual([50, 'LOOK', odd]);
    }
    expect(lines([...plain, '50.00'])[6].amount).toMatchObject({ value: 50, state: 'OK' });
  });
  it('a credit note, every minus read as "=" or "~": all for a look', () => {
    for (const signs of [['=', '=', '=', '='], ['~', '=', '~', '=']]) for (const gap of ['', ' ']) {
      expect(lines(signs.map((s) => `${s}${gap}50.00`)).map((c) => c.amount?.state)).toEqual(['LOOK', 'LOOK', 'LOOK', 'LOOK']);
    }
  });
  it('"=" is never sure by being common; it is when all the lines add up to the total printed, and a hidden minus does not', () => {
    const six = ['% 50.00', '= 50.00', '£ 50.00', '= 50.00', '% 50.00', '= 50.00'];
    const states = (total: string) => {
      const p = page([HEAD, ...six.map((a, i): Row => [120 + i * 14, [[String(i + 1), 30], ['ZT', 55], ['Lace', 70], ['1', 300], ['50.00', 380], ...fig(a.split(' ')[0], '50.00', 550)]]),
        ...(total ? [[220, [['Total', 55], ['6', 300], [total, 550 - total.length * 5]]] as Row] : [])]);
      return parseBill([p]).lines.map((l) => l.cells.amount?.state).join(' ');
    };
    const amber = 'OK LOOK OK LOOK OK LOOK';
    expect(states('')).toBe(amber);
    expect(states('300.00')).toBe('OK OK OK OK OK OK');
    expect(states('200.00')).toBe(amber);                                    // one of them was -50.00
  });
  it('the amounts adding up do not prove a rate: only its own line, qty x rate = amount, does', () => {
    const cellsOf = (rate: string, amount: string, total: string) => parseBill([page([HEAD,
      [120, [['1', 30], ['ZT', 55], ['Lace', 70], ['6', 300], ['100.00', 385], ['600.00', 520]]],
      [134, [['2', 30], ['ZT', 55], ['Pin', 70], ['1', 300], [rate, 380], [amount, 520]]],
      [156, [['Total', 55], ['7', 300], [total, 510]]]])]).lines[1].cells;
    const lost = cellsOf('&50.00', '850.00', '1,450.00');                                  // 850.00 printed, its 8 read as "&"
    expect(lost.rate).toMatchObject({ value: 50, raw: '&50.00' });
    expect(lost.rate?.state).not.toBe('OK');
    expect(cellsOf('&50.00', '50.00', '650.00').rate).toMatchObject({ value: 50, state: 'OK' });
    expect(cellsOf('&50.00', '50.00', '1,450.00').rate).toMatchObject({ value: 50, state: 'LOOK' });
  });
  it('an MRP is not proved by the amounts adding up: its odd sign stays for a look', () => {
    const h: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 245], ['MRP', 310], ['Rate', 385], ['Amount', 515]]];
    const row = (y: number, sign: string): Row => [y, [['1', 30], ['ZT', 55], ['Lace', 70], ['1', 260], ...fig(sign, '60.00', 330), ['50.00', 380], ['50.00', 520]]];
    const mrp = parseBill([page([h, row(120, ''), row(134, '&'), row(148, ''), [170, [['Total', 55], ['3', 260], ['150.00', 515]]]])]).lines.map((l) => l.cells.mrp);
    expect(mrp.map((c) => [c?.value, c?.state])).toEqual([[60, 'OK'], [60, 'LOOK'], [60, 'OK']]);
  });
  it('a second sign or a minus before the sign: never sure, never a plus made of what was unread', () => {
    const more = ['% 50.00', '£ 50.00', '% 50.00', '= 50.00', '= 50.00', '= 50.00'];
    const p = page([HEAD, ...more.map((a, i): Row => [120 + i * 14, [[String(i + 1), 30], ['ZT', 55], ['Lace', 70], ['1', 300], ['50.00', 380], ...fig(a.split(' ')[0], '50.00', 550)]]),
      [204, [['7', 30], ['ZT', 55], ['Lace', 70], ['1', 300], ['50.00', 380], ['-', 506], ...fig('=', '50.00', 550)]],
      [218, [['8', 30], ['ZT', 55], ['Lace', 70], ['1', 300], ['50.00', 380], ['%', 508], ['=50.00', 520]]],
      [232, [['9', 30], ['ZT', 55], ['Lace', 70], ['1', 300], ['50.00', 380], ['-', 508], ['£50.00', 520]]]]);
    const c = parseBill([p]).lines.map((l) => l.cells.amount);
    expect(c.slice(6).map((x) => x?.state === 'OK')).toEqual([false, false, false]);
    expect(c.slice(7).map((x) => x?.value ?? null)).toEqual([null, null]);
  });
});

describe('a name is never changed', () => {
  const HEAD: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Quantity', 285], ['Rate', 375], ['Amount', 515]]];
  const row = (y: number, name: Cell[], signs = true): Row => [y, [['1', 30], ...name, ['6', 300], ...fig(signs ? '%' : '', '100.00', 415), ...fig(signs ? '£' : '', '600.00', 550)]];
  it('"@ 12.50", "& 1.50", "£1.50" in a name running past its heading, beside signs that are put right', () => {
    for (const signs of [true, false]) {
      const r = parseBill([page([HEAD, row(120, [['ZT', 55], ['Lace', 70], ['roll', 95], ['@', 120], ['12.50', 130]], signs), row(136, [['ZT', 55], ['Thread', 70], ['&', 105], ['1.50', 115]], signs),
        row(152, [['ZT', 55], ['Pin', 70], ['box', 90], ['£1.50', 115]], signs)])]);
      expect(r.lines.map((l) => l.cells.name?.value)).toEqual(['ZT Lace roll @ 12.50', 'ZT Thread & 1.50', 'ZT Pin box £1.50']);
      expect(r.lines.map((l) => [l.cells.rate?.value, l.cells.amount?.value])).toEqual([[100, 600], [100, 600], [100, 600]]);
    }
  });
  it('a name\'s second line that starts with such a sign, left of a centred heading or right of it', () => {
    const wide: Row = [100, [['#', 30], ['Item', 90], ['name', 115], ['Quantity', 285], ['Rate', 375], ['Amount', 515]]];
    const r = parseBill([page([wide, row(120, [['ZT', 55], ['Thread', 70], ['White', 105]]), [130, [['&', 55], ['1.50', 65], ['MM', 90]]], row(150, [['ZT', 55], ['Lace', 70], ['roll', 95], ['@', 120], ['12.50', 130]])])]);
    expect(r.lines.map((l) => l.cells.name?.value)).toEqual(['ZT Thread White & 1.50 MM', 'ZT Lace roll @ 12.50']);
  });
  it('by a taught layout and on a page with no heading too', () => {
    const name: Cell[] = [['ZT', 55], ['Lace', 70], ['roll', 95], ['@', 120], ['12.50', 130]];
    const rows = [row(120, name), row(136, [['ZT', 55], ['Ribbon', 70], ['satin', 105], ['white', 135]])], first = page([HEAD, ...rows]);
    const layout = parseBill([first]).detectedLayout!;
    for (const r of [parseBill([first], { layout }), parseBill([first, page(rows)])]) expect(new Set(r.lines.map((l) => l.cells.name?.value))).toEqual(new Set(['ZT Lace roll @ 12.50', 'ZT Ribbon satin white']));
  });
});
