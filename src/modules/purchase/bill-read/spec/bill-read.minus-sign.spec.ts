import { parseBill } from '../bill-read.parser';
import { BR } from '../bill-read.checks';
import type { BrChargePick, BrPage } from '../bill-read.types';

// A minus printed apart from its figure ("- 50.00") never reads as a sure plus (owner 29-12-2026). Made-up ZT bills.
type Cell = [text: string, x: number];
type Row = [number, Cell[]];
type Source = BrPage['source'];
const page = (rows: Row[], source: Source): BrPage => ({ source, width: 600, height: 800, qr: [],
  words: rows.flatMap(([y, cells]) => cells.map(([t, x]) => ({ t, x, y, w: t.length * 5, h: 8, c: 95 }))) });
const head: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Qty', 295], ['Rate', 395], ['Amount', 520]]];
/** A figure ending at `right`, with a mark one letter before it. */
const fig = (t: string, right: number, mark = '', gap = 5): Cell[] => [...(mark ? [[mark, right - t.length * 5 - gap - mark.length * 5] as Cell] : []), [t, right - t.length * 5]];
interface L { name?: Cell[]; qty?: Cell[]; rate?: Cell[]; amount?: Cell[] }
const BASE: [string, string, string, string][] = [['Lace', '6', '100.00', '600.00'], ['Ribbon', '10', '40.50', '405.00'], ['Zip', '1', '50.00', '50.00']];
const bill = (source: Source, last: L, foot: Row[] = [[180, [['Total', 55], ...fig('1,055.00', 550)]]]) => page([head, ...BASE.map(([n, q, r, a], i): Row => {
  const o = i === 2 ? last : {};
  return [120 + i * 16, [[String(i + 1), 30], ...(o.name ?? [['ZT', 55], [n, 70]] as Cell[]), ...(o.qty ?? fig(q, 310)), ...(o.rate ?? fig(r, 415)), ...(o.amount ?? fig(a, 550))]];
}), ...foot], source);
const read = (p: BrPage, opt = {}) => parseBill([p], opt);
const cell = (p: BrPage, key: 'qty' | 'rate' | 'amount', line = 2) => { const c = read(p).lines[line].cells[key]; return [c?.value ?? null, c?.state]; };
const minusOf = (r: ReturnType<typeof parseBill>) => r.checks.filter((c) => c.code === BR.MINUS_SIGN);
const total = (t: string): Row[] => [[180, [['Total', 55], ...fig(t, 550)]]];
const SOURCES: Source[] = ['PDF_TEXT', 'OCR'];

describe.each(SOURCES)('a minus printed apart from its figure (%s)', (src) => {
  it.each(['-', '–', '—', '_', '(-)', '(', '--', '-.'])('"%s 50.00" in the amount: the value stays, for a look, with the reason', (m) => {
    const r = read(bill(src, { amount: fig('50.00', 550, m) }, total('955.00')));
    expect([r.lines[2].cells.amount?.value, r.lines[2].cells.amount?.state]).toEqual([50, 'LOOK']);
    expect(r.lines[2].cells.amount?.raw).toBe(`${m} 50.00`);
    expect(minusOf(r).map((c) => [c.level, c.lineNo, c.cells])).toEqual([['LOOK', 3, ['amount']]]);
    expect(minusOf(r)[0].message).toContain(`${m === '(' ? 'a bracket' : 'a minus sign'} stands before the amount`);
    expect(r.lines.slice(0, 2).every((l) => l.cells.amount?.state === 'OK')).toBe(true);
  });
  it('"− 50.00" (the maths sign) is left unread, as before', () => expect(cell(bill(src, { amount: fig('50.00', 550, '−') }, total('955.00')), 'amount')[0]).toBeNull());
  it('no total on the bill: nothing proves the plus', () => expect(cell(bill(src, { amount: fig('50.00', 550, '-') }, []), 'amount')).toEqual([50, 'LOOK']));
  it('before the rate and the quantity', () => {
    expect(cell(bill(src, { rate: fig('50.00', 415, '-') }, total('955.00')), 'rate')).toEqual([50, 'LOOK']);
    expect(cell(bill(src, { qty: fig('1', 310, '-') }, total('955.00')), 'qty')).toEqual([1, 'LOOK']);
    expect(minusOf(read(bill(src, { qty: fig('1', 310, '-') }, total('955.00'))))[0].message).toContain('stands before the quantity');
  });
  it('a wider gap, and a rupee sign between', () => {
    expect(cell(bill(src, { amount: fig('50.00', 550, '-', 12) }, total('955.00')), 'amount')).toEqual([50, 'LOOK']);
    expect(cell(bill(src, { amount: [['-', 505], ['₹', 515], ['50.00', 525]] }, total('955.00')), 'amount')).toEqual([50, 'LOOK']);
  });
  it.each([18, 25, 40, 70])('a dash %s left of its figure (accounting print), in the amount and the rate', (gap) => {
    expect(cell(bill(src, { amount: fig('50.00', 550, '-', gap) }, total('955.00')), 'amount')).toEqual([50, 'LOOK']);
    expect(cell(bill(src, { rate: fig('50.00', 415, '-', Math.min(gap, 60)) }, total('955.00')), 'rate')).toEqual([50, 'LOOK']);
    expect(cell(bill(src, { amount: fig('50.00', 550, '-', gap) }), 'amount')).toEqual([50, 'OK']);          // the sums prove the plus
  });
  it('a dash by the figure of the column before it is still not a sure plus; a nil under the heading of an empty column marks nothing', () => {
    expect(cell(bill(src, { amount: [['-', 420], ['50.00', 525]] }, total('955.00')), 'amount')).toEqual([50, 'LOOK']);        // the rate ends at 415
    const wide = bill(src, { rate: [['-', 440]] }, total('955.00'));                                                              // rates end at 415, their heading at 445
    wide.words.push(...[['of', 418], ['each', 430]].map(([t, x]) => ({ t: t as string, x: x as number, y: 100, w: (t as string).length * 5, h: 8, c: 95 })));
    expect(minusOf(read(wide))).toEqual([]);
  });
  it('the sums fit as well with the marked line as a minus: not cleared', () => {
    const foot: Row[] = [[180, [['Taxable', 400], ['Value', 440], ...fig('955.00', 550)]], [196, [['IGST', 400], ...fig('100.00', 550)]], [212, [['Grand', 400], ['Total', 430], ...fig('1,055.00', 550)]]];
    for (const [key, last] of [['amount', { amount: fig('50.00', 550, '-') }], ['rate', { rate: fig('50.00', 415, '-') }], ['qty', { qty: fig('1', 310, '-') }]] as ['amount' | 'rate' | 'qty', L][]) {
      const r = read(bill(src, last, foot));
      expect([key, r.lines[2].cells[key]?.state, minusOf(r).map((c) => c.cells)]).toEqual([key, 'LOOK', [[key]]]);
    }
    // two marked lines that only together make the other sum
    const two = bill(src, { amount: fig('50.00', 550, '-') }, [[180, [['Taxable', 400], ['Value', 440], ...fig('145.00', 550)]], [196, [['IGST', 400], ...fig('910.00', 550)]], [212, [['Grand', 400], ['Total', 430], ...fig('1,055.00', 550)]]]);
    two.words.push({ t: '-', x: 510, y: 136, w: 5, h: 8, c: 95 });
    expect(minusOf(read(two)).map((c) => c.lineNo)).toEqual([2, 3]);
  });
  it('the sums prove the plus: the dash is a mark of the column', () => {
    for (const last of [{ amount: fig('50.00', 550, '-') }, { rate: fig('50.00', 415, '-') }, { qty: fig('1', 310, '-') }]) {
      const r = read(bill(src, last));
      expect([r.lines[2].cells.qty, r.lines[2].cells.rate, r.lines[2].cells.amount].map((c) => c?.state)).toEqual(['OK', 'OK', 'OK']);
      expect(minusOf(r)).toEqual([]);
    }
  });
  it('an exact sum does not clear another cell: a rate its own line does not prove, a rate and quantity both marked', () => {
    const r = read(bill(src, { rate: fig('58.00', 415, '-') }));
    expect(r.lines[2].cells.rate?.state).not.toBe('OK');
    expect(minusOf(r).map((c) => c.cells)).toEqual([['rate']]);
    expect(minusOf(read(bill(src, { qty: fig('1', 310, '-'), rate: fig('50.00', 415, '-') }))).map((c) => c.cells)).toEqual([['qty'], ['rate']]);
  });
  it('a total with a minus of its own proves nothing', () => {
    const r = read(bill(src, { amount: fig('50.00', 550, '-') }, [[180, [['Total', 55], ...fig('1,055.00', 550, '_')]]]));
    expect([r.lines[2].cells.amount?.state, r.header.total.state]).toEqual(['LOOK', 'LOOK']);
  });
  it('no false alarm: a nil, a name, a code, a range, the next column, a table rule', () => {
    const off = total('955.00');
    const none = (l: L) => expect(minusOf(read(bill(src, l, off)))).toEqual([]);
    none({ amount: [['-', 530]] });                                                             // nil amount
    none({ rate: [['-', 402]] });                                                               // nil rate, the amount beside it
    none({ qty: [['-', 303]] });
    none({ name: [['ZT', 55], ['Zip', 70], ['-', 90], ['Red', 100]] });
    none({ name: [['ZT', 55], ['Zip', 70], ['-', 88]] });                                       // the name ends in a dash
    none({ name: [['ZT', 55], ['Zip', 70], ['10', 90], ['-', 105], ['50', 115]] });              // a range in the name
    none({ name: [['ZT', 55], ['A', 70], ['-', 80], ['12', 90]] });                              // a code
    none({ name: [['ZT', 55], ['Zip', 70], ['-', 88]], qty: [] });                              // … and no quantity, the rate far right
    none({ rate: [['-', 410]] });                                                               // nil at the right edge of its column
    none({ qty: [['--', 298]], rate: [['--', 400]] });
    none({ amount: fig('50.00', 550, '|') });
  });
  it('a sign against its figure reads as before', () => {
    const now = read(bill(src, { amount: [['-50.00', 520]] }, total('955.00')));
    expect(now.lines[2].cells.amount?.value).toBe(-50);
    expect(minusOf(now)).toEqual([]);
  });
});

describe.each(SOURCES)('a minus apart in the totals (%s)', (src) => {
  const foot = (ro: Cell[], tot: string): Row[] => [[180, [['Taxable', 400], ['Value', 440], ...fig('1,055.00', 550)]], [196, [['Round', 400], ['Off', 430], ...ro]], [212, [['Grand', 400], ['Total', 430], ...fig(tot, 550)]]];
  it('"- 0.16" of the round off stays the negative it is read as', () => {
    const r = read(bill(src, {}, foot(fig('0.16', 550, '-'), '1,054.84')));
    expect(r.header.roundOff.value).toBe(-0.16);
    expect(minusOf(r)).toEqual([]);
  });
  it('"_ 0.16" is plus for a look, unless the sums prove the plus', () => {
    const r = read(bill(src, {}, foot(fig('0.16', 550, '_'), '1,054.84')));
    expect([r.header.roundOff.value, r.header.roundOff.state === 'OK']).toEqual([0.16, false]);
    expect(minusOf(r).map((c) => [c.lineNo, c.cells])).toEqual([[null, ['roundOff']]]);
    const plus = read(bill(src, {}, foot(fig('0.16', 550, '_'), '1,055.16')));
    expect([plus.header.roundOff.value, plus.header.roundOff.state, minusOf(plus)]).toEqual([0.16, 'OK', []]);
  });
  it('"_ 1,055.00" of the total', () => {
    const r = read(bill(src, { amount: fig('55.00', 550) }, [[180, [['Total', 55], ...fig('1,055.00', 550, '_')]]]));
    expect([r.header.total.value, r.header.total.state]).toEqual([1055, 'LOOK']);
  });
});

describe.each(SOURCES)('a minus apart before a charge (%s)', (src) => {
  it('a charge printed as a row of the table', () => {
    const last = { name: [['Freight', 55], ['Charges', 95]] as Cell[], qty: [], rate: [] };
    const at = (tot: string) => read(bill(src, { ...last, amount: fig('50.00', 550, '-') }, total(tot)));
    const r = at('955.00');
    expect([r.lines[2].charge, r.lines[2].cells.amount?.value, r.lines[2].cells.amount?.state]).toEqual([true, 50, 'LOOK']);
    expect(minusOf(r)[0].message).toContain('Charge "Freight Charges": a minus sign stands before the amount');
    // proved: as the same bill with no dash reads it
    const plain = read(bill(src, { ...last, amount: fig('50.00', 550) }, total('1,055.00')));
    expect([at('1,055.00').lines[2].cells.amount, minusOf(at('1,055.00'))]).toEqual([plain.lines[2].cells.amount, []]);
  });
  it('a charge drawn on the Teach: a dash by the figure is for a look, one by its words is a separator', () => {
    const pick = { name: 'Transport', chargeId: null, chargeName: 'Freight', spot: { page: 1, x: 0.6, y: 0.24, w: 0.35, h: 0.02 } } as unknown as BrChargePick;
    const at = (dashX: number, tot: string) => read(bill(src, {}, [[180, [['Taxable', 400], ['Value', 440], ...fig('1,055.00', 550)]], [196, [['Transport', 400], ['-', dashX], ...fig('75.00', 550)]], [212, [['Grand', 400], ['Total', 430], ...fig(tot, 550)]]]), { picks: [pick] });
    const r = at(515, '980.00');
    expect(r.drawn.map((d) => [d.amount.value, d.amount.state])).toEqual([[75, 'LOOK']]);
    expect(minusOf(r).map((c) => c.cells)).toEqual([['amount']]);
    expect([at(448, '1,130.00').drawn[0].amount.value, minusOf(at(448, '980.00'))]).toEqual([75, []]);
    expect([at(515, '1,130.00').drawn[0].amount.state, minusOf(at(515, '1,130.00'))]).toEqual(['OK', []]);
  });
});

describe.each(SOURCES)('a minus beside an empty column (%s)', (src) => {
  const head6: Row = [100, [['#', 30], ['Item', 55], ['name', 80], ['Qty', 295], ['Rate', 370], ['Disc', 450], ['Amount', 520]]];
  const at = (last: Cell[], tot: string, disc = '0.00') => page([head6,
    [120, [['1', 30], ['ZT', 55], ['Lace', 70], ...fig('6', 310), ...fig('100.00', 400), ...(disc ? fig(disc, 470) : []), ...fig('600.00', 550)]],
    [136, [['2', 30], ['ZT', 55], ['Ribbon', 70], ...fig('10', 310), ...fig('40.50', 400), ...(disc ? fig(disc, 470) : []), ...fig('405.00', 550)]],
    [152, [['3', 30], ['ZT', 55], ['Zip', 70], ...fig('1', 310), ...fig('50.00', 400), ...last]], [180, [['Total', 55], ...fig(tot, 550)]]], src);
  const layout = parseBill([at([...fig('0.00', 470), ...fig('50.00', 550)], '1,055.00')]).detectedLayout!;
  it.each([5, 20, 30, 40])('%s left of its figure, in the white of the empty column: for a look, read the general way and by a taught layout', (gap) => {
    const p = at(fig('50.00', 550, '-', gap), '955.00');
    for (const opt of [{}, { layout }]) {
      const r = read(p, opt);
      expect([r.layoutUsed, r.lines[2].cells.amount?.value, r.lines[2].cells.amount?.state, minusOf(r).map((c) => c.cells)]).toEqual(['layout' in opt ? 'GIVEN' : 'GENERAL', 50, 'LOOK', [['amount']]]);
    }
  });
  it('a nil in line with the figures of its column, or under its heading only, marks nothing', () => {
    for (const x of [450, 457, 465]) for (const opt of [{}, { layout }]) expect(minusOf(read(at([['-', x], ...fig('50.00', 550)], '955.00'), opt))).toEqual([]);
    for (const opt of [{}, { layout }]) expect(minusOf(read(at([['-', 457], ...fig('50.00', 550)], '955.00', ''), opt))).toEqual([]);      // no figure in the column at all
  });
  it('a taught column with no figure and no heading read on the page: nothing says it is a nil, for a look', () => {
    const p = at([['-', 457], ...fig('50.00', 550)], '955.00', '');
    p.words = p.words.filter((w) => w.t !== 'Disc');
    const r = read(p, { layout });
    expect([r.layoutUsed, minusOf(r).map((c) => c.cells)]).toEqual(['GIVEN', [['amount']]]);
  });
});
