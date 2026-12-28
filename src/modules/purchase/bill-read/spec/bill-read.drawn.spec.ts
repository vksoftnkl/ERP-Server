import { parseBill } from '../bill-read.parser';
import { BR } from '../bill-read.checks';
import { drawnPicksFree } from '../bill-read.charges';
import { pageRows } from '../bill-read.rows';
import type { BrChargePick, BrLine, BrPage, BrWord } from '../bill-read.types';

// OCR Read bill — charges drawn on the Teach (owner 28-12-2026): a box round a charge printed outside the table, chosen as a
// Charge; the supplier's next bills find it by its name (answer 1), the box only when the words are not there
type Cell = [text: string, x: number];
/** A page from rows of [y, [text, x] …]: each word 5 units a letter wide, 8 high. */
function page(rows: [number, Cell[]][], opts: { source?: BrPage['source']; conf?: number } = {}): BrPage {
  const words: BrWord[] = rows.flatMap(([y, cells]) => cells.map(([t, x]) => ({ t, x, y, w: t.length * 5, h: 8, c: opts.conf ?? 100 })));
  return { source: opts.source ?? 'PDF_TEXT', width: 600, height: 800, words, qr: [] };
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
const items = (n: 3 | 4): [number, Cell[]][] => [
  item(120, '1', [['Green', 55], ['Tea', 85]], '090240', '5', '6', 'NOS', '100.00', '600.00'),
  item(136, '2', [['Brown', 55], ['Bread', 85]], '190590', '5', '10', 'PKT', '40.50', '405.00'),
  item(152, '3', [['Hair', 55], ['Cream', 80]], '330510', '18', '2', 'PCS', '250.25', '500.50'),
  ...(n === 4 ? [item(168, '4', [['Garden', 55], ['Hose', 90]], '391739', '18', '1', 'NOS', '99.00', '99.00')] : [])];
const FREIGHT: Cell[] = [['Freight', 360], ['Charges', 400], ['50.00', 530]];
/**
 * Freight printed AFTER the tax (an untaxed charge): taxable + tax + freight + round off = total. 3 items: 1,505.50 + 140.34 + 50
 * + 0.16 = 1,696.00; 4 items (everything 16 lower): 1,604.50 + 158.16 + 50 + 0.34 = 1,813.00. `freight` = the words of its row.
 */
const afterTax = (n: 3 | 4, freight: Cell[] = FREIGHT, extra: [number, Cell[]][] = []) => {
  const dy = n === 4 ? 16 : 0;
  const [taxable, half, ro, total] = n === 4 ? ['1,604.50', '79.08', '0.34', '1,813.00'] : ['1,505.50', '70.17', '0.16', '1,696.00'];
  return page([...top, head, ...items(n),
    [180 + dy, [['Taxable', 360], ['Value', 400], [taxable, 515]]], [194 + dy, [['CGST', 360], [half, 525]]], [208 + dy, [['SGST', 360], [half, 525]]],
    [222 + dy, freight], [236 + dy, [['Round', 360], ['Off', 395], [ro, 540]]], [250 + dy, [['Net', 360], ['Amount', 380], [total, 515]]], ...extra]);
};
/** The box the Teach drew round the 3-item bill's freight row (y 222): fractions of the page. */
const SPOT = { x: 0.59, y: 0.275, w: 0.345, h: 0.015 };
const FRT = '385cc2f6-7517-47d1-8008-03e06315882b';
const freightPick: BrChargePick = { name: 'Freight Charges', chargeId: FRT, spot: SPOT };
const pageRowsOf = (p: BrPage) => pageRows(p, 1).rows;
const codes = (r: ReturnType<typeof parseBill>) => r.checks.map((c) => c.code);
const drawnOf = (r: ReturnType<typeof parseBill>) => r.drawn.map((d) => [d.lineNo, d.page, d.name.value, d.amount.value, d.by, d.pick.name]);

describe('a charge drawn on the Teach, found on the next bills', () => {
  it('by its name, after the row moved down (one line more): the amount right of the words; lineNo after the last line', () => {
    const r = parseBill([afterTax(4)], { buyerGstin: US, picks: [freightPick] });
    expect(r.lines).toHaveLength(4);
    expect(r.lines.some((l) => l.charge)).toBe(false);
    expect(drawnOf(r)).toEqual([[5, 1, 'Freight Charges', 50, 'NAME', 'Freight Charges']]);
    expect(r.drawn[0].name).toMatchObject({ raw: 'Freight Charges', page: 1, box: { x: 360, y: 238, w: 75, h: 8 }, state: 'OK' });
    expect(r.drawn[0].amount).toMatchObject({ value: 50, raw: '50.00', page: 1, box: { x: 530, y: 238, w: 25, h: 8 }, state: 'OK' });
    expect(r.drawn[0].pick).toBe(freightPick);
  });
  it('by its box when its words are not on the bill: the words with letters = the name (for a look: not the taught words), the right-most figure = the amount', () => {
    const r = parseBill([afterTax(3, [['Frt.', 360], ['Chgs', 385], ['50.00', 530]])], { buyerGstin: US, picks: [freightPick] });
    expect(drawnOf(r)).toEqual([[4, 1, 'Frt. Chgs', 50, 'BOX', 'Freight Charges']]);
    expect(r.drawn[0].name.state).toBe('LOOK');
    expect(r.drawn[0].amount.state).toBe('OK');
    // the box itself holding the taught words: OK (found by the words first anyway)
    expect(parseBill([afterTax(3)], { buyerGstin: US, picks: [freightPick] }).drawn[0]).toMatchObject({ by: 'NAME', name: { state: 'OK' } });
  });
  it('by its box: the name is the words of the amount\'s row (a hand-drawn box catches bits of the rows round it); the rows above when that row has none', () => {
    const p = afterTax(3, [['Frt.', 360], ['Chgs', 385], ['50.00', 530]], [[231, [['Goods', 360], ['once', 395], ['sold', 420]]]]);
    expect(pageRowsOf(p).some((r) => r.toks.map((t) => t.t).join(' ') === 'Goods once sold')).toBe(true);     // a row of its own, in the box
    expect(drawnOf(parseBill([p], { buyerGstin: US, picks: [freightPick] }))).toEqual([[4, 1, 'Frt. Chgs', 50, 'BOX', 'Freight Charges']]);
    // a name printed over its amount, both in the box: the name from the row above
    const tall = { ...freightPick, spot: { x: 0.59, y: 0.27, w: 0.345, h: 0.035 } };              // y 216 to 244
    const over = afterTax(3, [['Frt.', 360], ['Chgs', 385]], [[231, [['50.00', 530]]]]);
    expect(drawnOf(parseBill([over], { buyerGstin: US, picks: [tall] }))).toEqual([[4, 1, 'Frt. Chgs', 50, 'BOX', 'Freight Charges']]);
  });
  it('by its box, an amount with no name beside it must stand in the box itself (coordinator 28-12): in the padding only, nothing', () => {
    // 50.00 centred at y 235: past the box (220 to 232), in its padding; the name row in the box
    const over = afterTax(3, [['Frt.', 360], ['Chgs', 385]], [[231, [['50.00', 530]]]]);
    expect(parseBill([over], { buyerGstin: US, picks: [freightPick] }).drawn).toEqual([]);
    // a lone amount in the padding read as one row with words of the next row there: those words are no name in the box, nothing
    const run = afterTax(3, [], [[229, [['50.00', 530]]], [230, [['Amount', 360], ['Chargeable', 400], ['(in', 455], ['words)', 475]]]]);
    expect(pageRowsOf(run).some((r) => r.toks.map((t) => t.t).join(' ') === 'Amount Chargeable (in words) 50.00')).toBe(true);
    expect(parseBill([run], { buyerGstin: US, picks: [freightPick] }).drawn).toEqual([]);
    // the same amount beside its name: found (the row holds a name)
    expect(drawnOf(parseBill([afterTax(3, [['Frt.', 360], ['Chgs', 385], ['50.00', 530]])], { buyerGstin: US, picks: [freightPick] }))).toEqual([[4, 1, 'Frt. Chgs', 50, 'BOX', 'Freight Charges']]);
  });
  it('by its box, the figure must look like money (coordinator 28-12): a bank a/c no in the box gives nothing', () => {
    const bank = afterTax(3, [['Bank', 360], ['A/c', 385], ['No', 405], ['50200012345678', 425]]);
    expect(pageRowsOf(bank).some((r) => r.toks.map((t) => t.t).join(' ') === 'Bank A/c No 50200012345678')).toBe(true);
    expect(parseBill([bank], { buyerGstin: US, picks: [freightPick] }).drawn).toEqual([]);
    // no paise printed: nothing either ("Frt. Chgs 50")
    expect(parseBill([afterTax(3, [['Frt.', 360], ['Chgs', 385], ['50', 540]])], { buyerGstin: US, picks: [freightPick] }).drawn).toEqual([]);
  });
  it('by its box, a figure not below the bill\'s total gives nothing (the total is 1,696.00)', () => {
    for (const fig of ['2,500.00', '1,696.00']) {
      const r = parseBill([afterTax(3, [['Frt.', 360], ['Chgs', 385], [fig, 520]])], { buyerGstin: US, picks: [freightPick] });
      expect(r.header.total.value).toBe(1696);
      expect(r.drawn).toEqual([]);
    }
    expect(drawnOf(parseBill([afterTax(3, [['Frt.', 360], ['Chgs', 385], ['1,695.99', 520]])], { buyerGstin: US, picks: [freightPick] }))).toEqual([[4, 1, 'Frt. Chgs', 1695.99, 'BOX', 'Freight Charges']]);
  });
  it('by its box, a lone 50.00 with a words row at the box\'s edge (in the padding only): named by the pick, for a look', () => {
    const edge = afterTax(3, [['50.00', 530]], [[231, [['Amount', 360], ['Chargeable', 400], ['(in', 455], ['words)', 475]]]]);
    const rows = pageRowsOf(edge).filter((r) => r.toks.some((t) => t.t === 'Chargeable' || t.t === '50.00'));
    expect(rows.map((r) => [r.toks.map((t) => t.t).join(' '), r.y])).toEqual([['50.00', 226], ['Amount Chargeable (in words)', 235]]);   // 235: past the box (220 to 232), in its padding
    const r = parseBill([edge], { buyerGstin: US, picks: [freightPick] });
    expect(drawnOf(r)).toEqual([[4, 1, 'Freight Charges', 50, 'BOX', 'Freight Charges']]);
    expect(r.drawn[0].name).toEqual({ value: 'Freight Charges', raw: '', page: 1, box: null, conf: 0, state: 'LOOK' });
    expect(r.drawn[0].amount).toMatchObject({ value: 50, raw: '50.00', state: 'OK' });
  });
  it('its words on the bill with no figure after them: no charge, and the box is not read then', () => {
    const toPay: [number, Cell[]] = [280, [['Freight', 30], ['Charges', 70], [':', 110], ['To', 120], ['Pay', 135]]];
    const r = parseBill([afterTax(3, [['Frt.', 360], ['Chgs', 385], ['50.00', 530]], [toPay])], { buyerGstin: US, picks: [freightPick] });
    expect(r.drawn).toEqual([]);
    // printed as 0.00: no charge either
    expect(parseBill([afterTax(3, [['Freight', 360], ['Charges', 400], ['0.00', 535]])], { buyerGstin: US, picks: [freightPick] }).drawn).toEqual([]);
    // the words in the header with a number that is no money (an LR no): no charge
    const lr: [number, Cell[]] = [85, [['Freight', 360], ['Charges', 400], ['LR', 450], ['4512', 465]]];
    const p = afterTax(3, [['Frt.', 360], ['Chgs', 385], ['50.00', 530]]);
    p.words.push(...lr[1].map(([t, x]) => ({ t, x, y: lr[0], w: t.length * 5, h: 8, c: 100 })));
    expect(parseBill([p], { buyerGstin: US, picks: [freightPick] }).drawn).toEqual([]);
  });
  it('a word after the figure ends the amount ("Freight 50.00  CGST @ 9% 45.00": 50.00); a pick with no spot is not looked for', () => {
    const r = parseBill([afterTax(3, [['Freight', 300], ['Charges', 340], ['50.00', 400], ['Courier', 450], ['40.00', 530]])], { buyerGstin: US, picks: [freightPick] });
    expect(drawnOf(r)).toEqual([[4, 1, 'Freight Charges', 50, 'NAME', 'Freight Charges']]);
    expect(parseBill([afterTax(3)], { buyerGstin: US, picks: [{ name: 'Freight Charges', chargeId: FRT }] }).drawn).toEqual([]);
  });
  it('never the charge of a table line again: a pick that names one (exactly or by the start) is not looked for, also when the words are printed again below', () => {
    const pf: [number, Cell[]] = [168, [['Packing', 55], ['&', 95], ['Forwarding', 105], ['Charges', 160], ['(GST)', 200], ['50.00', 530]]];
    const again: [number, Cell[]] = [280, [['Packing', 30], ['&', 70], ['Forwarding', 80], ['Charges', 135], ['50.00', 530]]];
    const p = page([...top, head, ...items(3), pf, [190, [['Taxable', 360], ['Value', 400], ['1,555.50', 515]]], [204, [['CGST', 360], ['74.67', 525]]], [218, [['SGST', 360], ['74.67', 525]]],
      [232, [['Round', 360], ['Off', 395], ['0.16', 540]]], [246, [['Net', 360], ['Amount', 380], ['1,705.00', 515]]], again]);
    const spot = { x: 0.04, y: 0.345, w: 0.92, h: 0.015 };
    for (const name of ['Packing & Forwarding Charges', 'PACKING & FORWARDING CHARGES (GST)', 'packing forwarding charges gst extra']) {
      const r = parseBill([p], { buyerGstin: US, picks: [{ name, chargeId: FRT, spot }] });
      expect([name, r.lines.filter((l) => l.charge).map((l) => l.cells.name?.value), r.drawn]).toEqual([name, ['Packing & Forwarding Charges (GST)'], []]);
    }
    // an item line a pick makes a charge (exact name) is a charge line too
    const lines = parseBill([p]).lines;
    expect(drawnPicksFree(lines, [{ name: 'Green Tea', chargeId: null, spot }])).toEqual([]);
    expect(drawnPicksFree(lines, [{ name: 'Courier', chargeId: null, spot }, { name: 'Green Tea', chargeId: null }])).toEqual([{ name: 'Courier', chargeId: null, spot }]);
  });
  it('never a word of the Taxable / CGST / SGST / Round off / Total rows, nor of a table line, nor of a charge found before', () => {
    const at = (y: number) => ({ x: 0.55, y: (y - 2) / 800, w: 0.43, h: 12 / 800 });
    const picks: BrChargePick[] = [{ name: 'Round Off', chargeId: null, spot: at(236) }, { name: 'CGST', chargeId: null, spot: at(194) }, { name: 'Net Charges', chargeId: null, spot: at(250) },
      { name: 'Taxable Value', chargeId: null, spot: at(180) }, { name: 'Courier', chargeId: null, spot: { x: 0.04, y: 134 / 800, w: 0.92, h: 12 / 800 } }];
    const plain = parseBill([afterTax(3)], { buyerGstin: US });
    const r = parseBill([afterTax(3)], { buyerGstin: US, picks });
    expect(r.drawn).toEqual([]);
    expect(r.header).toEqual(plain.header);
    // two picks for one printed charge: the first takes it, the second finds nothing left
    const two = parseBill([afterTax(3)], { buyerGstin: US, picks: [{ name: 'Freight', chargeId: null, spot: SPOT }, freightPick] });
    expect(drawnOf(two)).toEqual([[4, 1, 'Freight', 50, 'NAME', 'Freight']]);
  });
  it('a picture: found by the pick\'s own words, the name is OK (coordinator 28-12); the amount OK when the bill\'s arithmetic proves it', () => {
    const scan = afterTax(3);
    scan.source = 'OCR'; scan.words.forEach((w) => { w.c = 96; });
    const r = parseBill([scan], { buyerGstin: US, picks: [freightPick] });
    expect(r.drawn.map((d) => [d.name.value, d.name.state, d.by, d.amount.value, d.amount.state])).toEqual([['Freight Charges', 'OK', 'NAME', 50, 'OK']]);
    expect(codes(r)).not.toContain(BR.TOTAL_SUM);
    // found by a near reading of the words ("Frelght"): other words, for a look; the amount as before
    const near = afterTax(3, [['Frelght', 360], ['Charges', 400], ['50.00', 530]]);
    near.source = 'OCR'; near.words.forEach((w) => { w.c = 96; });
    expect(parseBill([near], { buyerGstin: US, picks: [freightPick] }).drawn.map((d) => [d.name.value, d.name.state, d.by, d.amount.state])).toEqual([['Frelght Charges', 'LOOK', 'NAME', 'OK']]);
    // found in its box with other words: LOOK; with low-confidence words its amount is LOOK until the arithmetic proves it
    const box = afterTax(3, [['Frt.', 360], ['Chgs', 385], ['50.00', 530]]);
    box.source = 'OCR'; box.words.forEach((w) => { w.c = 96; });
    expect(parseBill([box], { buyerGstin: US, picks: [freightPick] }).drawn.map((d) => [d.name.state, d.by])).toEqual([['LOOK', 'BOX']]);
  });
  it('a dash standing alone between the words and the figure is a separator, never a minus (api-tester 28-12); a row of 0.00 is passed over', () => {
    const at = (cells: Cell[], extra: [number, Cell[]][] = []) => parseBill([afterTax(3, [['Frt.', 360], ['Chgs', 385], ['50.00', 530]], [[280, cells], ...extra])], { buyerGstin: US, picks: [{ ...freightPick, name: 'Transport' }] });
    for (const dash of ['-', '–', '—', '(-)']) {
      expect([dash, at([['Transport', 30], [dash, 85], ['75', 150]]).drawn.map((d) => [d.amount.value, d.amount.raw, d.by])]).toEqual([dash, [[75, '75', 'NAME']]]);
      expect([dash, at([['Transport', 30], [dash, 85], ['75.00', 150]]).drawn.map((d) => d.amount.value)]).toEqual([dash, [75]]);
    }
    expect(at([['Transport', 30], [':', 85], ['75.00', 150]]).drawn.map((d) => d.amount.value)).toEqual([75]);
    // by its box: "XYZ CHGS - 50.00" at the drawn place
    expect(drawnOf(parseBill([afterTax(3, [['XYZ', 360], ['CHGS', 385], ['-', 420], ['50.00', 530]])], { buyerGstin: US, picks: [freightPick] }))).toEqual([[4, 1, 'XYZ CHGS', 50, 'BOX', 'Freight Charges']]);
    // the words on two rows, the first with 0.00: passed over, the next one is the charge
    expect(at([['Transport', 30], [':', 85], ['0.00', 150]], [[294, [['Transport', 30], [':', 85], ['30.00', 150]]]]).drawn.map((d) => [d.amount.value, d.by])).toEqual([[30, 'NAME']]);
    // the totals keep their sign: a round off of "- 0.16" is still -0.16 (rowAmount)
    const minus = afterTax(3, FREIGHT);
    const ro = minus.words.find((w) => w.t === '0.16')!; minus.words.push({ ...ro, t: '-', x: ro.x - 15, w: 5 });
    expect(parseBill([minus], { buyerGstin: US }).header.roundOff.value).toBe(-0.16);
  });
  it('by its words: the amount must be below the total; without paise only right after the words (":", "Rs", "₹", "INR" between); the first row that passes wins', () => {
    const at = (cells: Cell[]) => parseBill([afterTax(3, [['Frt.', 360], ['Chgs', 385], ['50.00', 530]], [[280, cells]])], { buyerGstin: US, picks: [{ ...freightPick, name: 'Transport' }] });
    // "Transport : VRL LR No 45213": an LR number, not a charge (and above the total)
    expect(at([['Transport', 30], [':', 85], ['VRL', 95], ['LR', 120], ['No', 135], ['45213', 150]]).drawn).toEqual([]);
    expect(at([['Transport', 30], [':', 85], ['VRL', 95], ['LR', 120], ['No', 135], ['452', 150]]).drawn).toEqual([]);          // no paise, not right after
    for (const between of [[], [':'], ['Rs.'], ['₹'], ['INR'], [':', 'Rs']]) {
      const cells: Cell[] = [['Transport', 30], ...between.map((t, i): Cell => [t, 85 + i * 20]), ['50', 150]];
      expect([between, at(cells).drawn.map((d) => d.amount.value)]).toEqual([between, [50]]);
    }
    expect(at([['Transport', 30], [':', 85], ['2,500.00', 150]]).drawn).toEqual([]);                                                 // above the total 1,696.00
    expect(at([['Transport', 30], [':', 85], ['1,696.00', 150]]).drawn).toEqual([]);                                                 // the total itself
    expect(at([['Transport', 30], ['VRL', 85], ['Logistics', 105], ['40.00', 150]]).drawn.map((d) => d.amount.value)).toEqual([40]);      // with paise: after other words too
    // two rows with the words: the first that passes wins
    const two = afterTax(3, FREIGHT, [[280, [['Transport', 30], [':', 85], ['LR', 95], ['45213', 110]]], [294, [['Transport', 30], [':', 85], ['30.00', 150]]]]);
    expect(parseBill([two], { buyerGstin: US, picks: [{ ...freightPick, name: 'Transport' }] }).drawn.map((d) => [d.amount.value, d.by])).toEqual([[30, 'NAME']]);
  });
});

describe('a drawn charge counts in the bill\'s arithmetic like a charge line', () => {
  it('printed after the tax: taxable + tax + it + round off = total, lines + charges + tax + round off = total; the tax of the lines still checked', () => {
    const without = parseBill([afterTax(3)], { buyerGstin: US });
    expect(codes(without)).toContain(BR.TOTAL_SUM);                                          // as before: the freight is not seen
    const r = parseBill([afterTax(3)], { buyerGstin: US, picks: [freightPick] });
    expect(codes(r)).not.toContain(BR.TOTAL_SUM);
    expect(codes(r)).not.toContain(BR.LINES_TOTAL);
    expect(codes(r)).not.toContain(BR.TAX_SUM);
    expect(['taxable', 'tax', 'roundOff', 'total'].map((k) => r.header[k as 'total'].state)).toEqual(['OK', 'OK', 'OK', 'OK']);
    expect(parseBill([afterTax(4)], { buyerGstin: US, picks: [freightPick] }).checks.map((c) => c.code)).not.toContain(BR.TOTAL_SUM);
  });
  it('printed above the taxable value (in it): lines + charges = taxable; the tax is then not worked out from the lines (the charge\'s rate is not printed)', () => {
    const p = page([...top, head, ...items(3), [166, FREIGHT], [180, [['Taxable', 360], ['Value', 400], ['1,555.50', 515]]], [194, [['CGST', 360], ['74.67', 525]]], [208, [['SGST', 360], ['74.67', 525]]],
      [222, [['Round', 360], ['Off', 395], ['0.16', 540]]], [236, [['Net', 360], ['Amount', 380], ['1,705.00', 515]]]]);
    const without = parseBill([p], { buyerGstin: US });
    expect(without.lines).toHaveLength(3);                                                     // the freight row ends the table
    expect(codes(without)).toEqual(expect.arrayContaining([BR.LINES_TOTAL, BR.TAX_SUM]));
    expect(without.checks.find((c) => c.code === BR.LINES_TOTAL)?.message).toBe('The lines add up to 1505.50, the bill says 1555.50: a line may be missing or misread.');
    const r = parseBill([p], { buyerGstin: US, picks: [{ ...freightPick, spot: { x: 0.59, y: 0.205, w: 0.345, h: 0.015 } }] });
    expect(drawnOf(r)).toEqual([[4, 1, 'Freight Charges', 50, 'NAME', 'Freight Charges']]);
    expect(codes(r)).not.toContain(BR.LINES_TOTAL);
    expect(codes(r)).not.toContain(BR.TAX_SUM);
    expect(codes(r)).not.toContain(BR.TOTAL_SUM);
  });
  it('a drawn charge that does not fit is said: the lines and charges add up to …', () => {
    const r = parseBill([afterTax(3, [['Freight', 360], ['Charges', 400], ['60.00', 530]])], { buyerGstin: US, picks: [freightPick] });
    expect(r.drawn[0].amount.value).toBe(60);
    expect(r.checks.find((c) => c.code === BR.LINES_TOTAL)?.message).toBe('The lines and charges add up to 1565.50, the bill says 1505.50: a line may be missing or misread.');
  });
  it('no pick with a spot: the reading is exactly as it was', () => {
    for (const p of [afterTax(3), afterTax(4)]) {
      const plain = parseBill([p], { buyerGstin: US });
      expect(plain.drawn).toEqual([]);
      for (const picks of [[], [{ name: 'Freight Charges', chargeId: FRT }], [{ name: 'Freight Charges', chargeId: FRT, spot: null }]] as BrChargePick[][])
        expect(JSON.stringify(parseBill([p], { buyerGstin: US, picks }))).toBe(JSON.stringify(plain));
    }
  });
});

describe('drawnPicksFree', () => {
  const line = (lineNo: number, name: string, amount: number, qty: number | null = null): BrLine => ({ lineNo, page: 1, slPrinted: null, charge: undefined,
    cells: { name: { value: name, raw: name, page: 1, box: null, conf: 100, state: 'OK' }, amount: { value: amount, raw: String(amount), page: 1, box: null, conf: 100, state: 'OK' },
      qty: qty === null ? null : { value: qty, raw: String(qty), page: 1, box: null, conf: 100, state: 'OK' } } as BrLine['cells'] });
  it('only picks with a spot, and only those no charge line of the table is', () => {
    const lines = [line(1, 'Green Tea', 600, 6), line(2, 'Freight Charges GST', 80), line(3, 'LABOUR', 200)];
    const spot = { x: 0.1, y: 0.8, w: 0.5, h: 0.02 };
    // exactly its name, or a name it starts alike with ("freight charges"): that line's; another charge: free; no spot: not drawn
    expect(drawnPicksFree(lines, [{ name: 'Freight Charges GST', chargeId: null, spot }, { name: 'freight charges', chargeId: null, spot }, { name: 'Courier Charges', chargeId: null, spot }, { name: 'Courier', chargeId: null }]))
      .toEqual([{ name: 'Courier Charges', chargeId: null, spot }]);
    expect(drawnPicksFree(lines, [{ name: 'Labour', chargeId: null, spot }])).toEqual([]);                 // the pick makes line 3 a charge line
    expect(drawnPicksFree(lines, [{ name: 'Green Tea', chargeId: null, spot }])).toEqual([]);              // so does an exact pick of an item line
    expect(drawnPicksFree(lines, [])).toEqual([]);
  });
  it('never a drawn pick of an item pick\'s name: its line is an item, the amount would count twice (api-tester 28-12)', () => {
    const lines = [line(1, 'Green Tea', 600, 6), line(2, 'LABOUR', 200)];
    const spot = { x: 0.1, y: 0.8, w: 0.5, h: 0.02 };
    const drawn = { name: 'Packing & Forwarding Charges', chargeId: null, spot };
    expect(drawnPicksFree(lines, [drawn])).toEqual([drawn]);
    expect(drawnPicksFree(lines, [drawn, { name: 'PACKING & FORWARDING CHARGES', chargeId: null, item: true }])).toEqual([]);
    expect(drawnPicksFree(lines, [drawn, { name: 'PACKING & FORWARDING', chargeId: null, item: true }])).toEqual([drawn]);   // exactly its name only
  });
});
