import { BR_CHARGE_WORDS, chargeByName, chargePicksFor, chargeWords, drawnPicksFree, fillItemQtyRate, isChargeLine, isItemPicked, itemPickNames, markPickedCharges, picksFor, picksOf, taughtCharge, taughtPick } from '../bill-read.charges';
import { BR } from '../bill-read.checks';
import type { BrCheck } from '../bill-read.types';
import type { BrCell, BrLine, BrLineKey } from '../bill-read.types';

// Charges printed as lines of the item table (owner 26-12-2026): the bill's Charges, with the printed amount
const cell = (value: string | number | null): BrCell => ({ value, raw: String(value ?? ''), page: 1, box: null, conf: 90, state: 'OK' });
const line = (cells: Partial<Record<BrLineKey, string | number | null>>): BrLine =>
  ({ lineNo: 5, page: 1, slPrinted: 5, cells: Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, cell(v ?? null)])) as BrLine['cells'] });

describe('a charge printed as a line', () => {
  it('is a name with a charge word and an amount, no quantity and no rate', () => {
    expect(isChargeLine(line({ name: 'Freight Charges GST', hsn: '996511', amount: 80 }))).toBe(true);
    expect(isChargeLine(line({ name: 'PACKING & FORWARDING CHARGES (GST)', amount: 50 }))).toBe(true);
    expect(isChargeLine(line({ name: 'FREIGHT RECOVERY', amount: 80 }))).toBe(true);
  });
  it('an item line is not: a quantity or a rate is read, or the name has no charge word, or there is no amount', () => {
    expect(isChargeLine(line({ name: 'Freight Charges', qty: 1, amount: 80 }))).toBe(false);
    expect(isChargeLine(line({ name: 'Freight Charges', rate: 80, amount: 80 }))).toBe(false);
    expect(isChargeLine(line({ name: 'SANDISK 500GB SATA', amount: 8400 }))).toBe(false);
    expect(isChargeLine(line({ name: 'Mobile Charger 2A', amount: 150 }))).toBe(false);   // "charger" is no charge word
    expect(isChargeLine(line({ name: 'Freight Charges', amount: null }))).toBe(false);
    expect(isChargeLine(line({ name: 'Freight Charges', amount: 0 }))).toBe(false);
    expect(BR_CHARGE_WORDS).toContain('freight');
  });
});

describe('the charge of the master its words name', () => {
  const master = [{ id: 'c-frt', name: 'Freight' }, { id: 'c-pf', name: 'Packing and Forwarding' }, { id: 'c-ins', name: 'Transit Insurance' }];
  it('the telling words only: charges, GST and the like say nothing', () => {
    expect(chargeWords('Freight Charges GST')).toEqual(['freight']);
    expect(chargeWords('PACKING & FORWARDING CHARGES (GST)')).toEqual(['packing', 'forwarding']);
    expect(chargeWords('Charges')).toEqual([]);
  });
  it('one charge whose words are among the printed ones, or the printed ones among its words', () => {
    expect(chargeByName('Freight Charges GST', master)?.id).toBe('c-frt');
    expect(chargeByName('FREIGHT RECOVERY', master)?.id).toBe('c-frt');
    expect(chargeByName('PACKING & FORWARDING CHARGES (GST)', master)?.id).toBe('c-pf');
    expect(chargeByName('Insurance', master)?.id).toBe('c-ins');
  });
  it('a charge whose whole name is on the bill comes before one that only holds the printed words', () => {
    const both = [{ id: 'c-frt', name: 'Freight' }, { id: 'c-zt', name: 'ZT Freight (supplier)' }];
    expect(chargeByName('Freight Charges GST', both)?.id).toBe('c-frt');
    expect(chargeByName('Freight Charges GST', [both[1]])?.id).toBe('c-zt');
    expect(chargeByName('Freight Charges GST', [both[1], { id: 'c-own', name: 'Own lorry freight' }])).toBeNull();
  });
  it('none, two, or only words that say nothing: no charge (the user picks)', () => {
    expect(chargeByName('Courier Charges', master)).toBeNull();
    expect(chargeByName('Charges', master)).toBeNull();
    expect(chargeByName('Freight', [...master, { id: 'c-frt2', name: 'Freight Charges' }])).toBeNull();   // two whole names fit
    expect(chargeByName('Freight Charges', [])).toBeNull();
  });
});

describe('charges taught for the supplier (Teach bill layout, owner 26-12)', () => {
  const at = (lineNo: number, cells: Partial<Record<BrLineKey, string | number | null>>, charge?: boolean): BrLine => ({ ...line(cells), lineNo, ...(charge ? { charge } : {}) });
  it('mark: a line read as an item whose printed name a pick names, with an amount above 0, becomes a charge; the lines are not changed in place', () => {
    const lines = [at(1, { name: 'SANDISK 500GB SATA', qty: 1, rate: 8400, amount: 8400 }), at(2, { name: 'LABOUR', amount: 200 }), at(3, { name: 'Service  Charge', qty: 1, rate: 150, amount: 150 })];
    const { lines: out, marked } = markPickedCharges(lines, [{ name: 'labour', chargeId: null }, { name: 'SERVICE CHARGE', chargeId: 'c-svc' }]);
    expect(out.map((l) => !!l.charge)).toEqual([false, true, true]);              // a qty / rate read does not stop a pick
    expect([...marked]).toEqual([2, 3]);
    expect(lines.map((l) => l.charge)).toEqual([undefined, undefined, undefined]);
  });
  it('mark: no amount, an amount of 0, no name, a name that only nearly fits, or a line that is a charge already: not marked', () => {
    const lines = [at(1, { name: 'LABOUR', amount: null }), at(2, { name: 'LABOUR', amount: 0 }), at(3, { amount: 200 }), at(4, { name: 'LABOUR CHARGES', amount: 200 }), at(5, { name: 'Freight Charges', amount: 80 }, true)];
    const { lines: out, marked } = markPickedCharges(lines, [{ name: 'LABOUR', chargeId: null }, { name: 'FREIGHT CHARGES', chargeId: 'c-frt' }]);
    expect(marked.size).toBe(0);
    expect(out.map((l) => !!l.charge)).toEqual([false, false, false, false, true]);
    expect(out[4]).toBe(lines[4]);
  });
  it('mark: no picks, or picks whose names normalise to nothing, name no line', () => {
    const lines = [at(1, { name: '...', amount: 10 })];
    expect(markPickedCharges(lines, []).marked.size).toBe(0);
    expect(markPickedCharges(lines, [{ name: '. .', chargeId: null }]).marked.size).toBe(0);
  });
  it('the picks of a printed name: by normaliseBillItemName, in the order taught', () => {
    const picks = [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'a' }, { name: 'Packing  Forwarding Charges GST', chargeId: 'b' }, { name: 'Freight', chargeId: 'c' }];
    expect(picksFor('packing & forwarding charges (gst)', picks).map((p) => p.chargeId)).toEqual(['a', 'b']);
    expect(picksFor('Freight Charges', picks)).toEqual([]);
    expect(picksFor('', picks)).toEqual([]);
  });
  it('taught: the first pick of the name whose charge is usable; a pick with no charge id or a charge switched off since is passed over', () => {
    const usable = [{ id: 'c-pf', name: 'Packing and Forwarding' }, { id: 'C-FRT', name: 'Freight' }];
    expect(taughtCharge('LABOUR', [{ name: 'LABOUR', chargeId: null }], usable)).toBeNull();
    expect(taughtCharge('P&F', [{ name: 'P&F', chargeId: 'c-off' }], usable)).toBeNull();
    expect(taughtCharge('P&F', [{ name: 'P&F', chargeId: 'c-off' }, { name: 'p & f', chargeId: 'c-pf' }], usable)?.id).toBe('c-pf');
    expect(taughtCharge('Freight', [{ name: 'FREIGHT', chargeId: 'c-frt' }], usable)?.name).toBe('Freight');       // ids compared without case
    expect(taughtCharge('Courier', [{ name: 'FREIGHT', chargeId: 'c-frt' }], usable)).toBeNull();
  });
});

describe('a charge line takes a pick whose name starts alike (PDF and photo alike, coordinator 26-12)', () => {
  const PF = { id: 'c-pf', name: 'PACKING & FORWARDING CHARGES (GST)' }, FRT = { id: 'c-frt', name: 'Freight' }, INS = { id: 'c-ins', name: 'Transit Insurance' };
  const usable = [PF, FRT, INS];
  it('a pick taught on the PDF "… CHARGES (GST)" names the photo row "… CHARGES"', () => {
    expect(taughtCharge('PACKING & FORWARDING CHARGES', [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }], usable)).toBe(PF);
    expect(chargePicksFor('PACKING & FORWARDING CHARGES', [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }]))
      .toEqual({ exact: false, found: [{ pick: { name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }, shared: 3 }] });
  });
  it('the other way round: a pick taught as "… CHARGES" names the row "… CHARGES (GST)"', () => {
    expect(taughtCharge('PACKING & FORWARDING CHARGES (GST)', [{ name: 'Packing & Forwarding Charges', chargeId: 'c-pf' }], usable)).toBe(PF);
  });
  it('a shorter name of 1 word does not: "FREIGHT" and "FREIGHT CHARGES"; nor words that are not at the start, nor part of a word', () => {
    expect(taughtCharge('FREIGHT CHARGES', [{ name: 'FREIGHT', chargeId: 'c-frt' }], usable)).toBeNull();
    expect(taughtCharge('FREIGHT', [{ name: 'FREIGHT CHARGES', chargeId: 'c-frt' }], usable)).toBeNull();
    expect(taughtCharge('INWARD FREIGHT CHARGES', [{ name: 'FREIGHT CHARGES', chargeId: 'c-frt' }], usable)).toBeNull();
    expect(taughtCharge('FREIGHT CHARGESX', [{ name: 'FREIGHT CHARGES', chargeId: 'c-frt' }], usable)).toBeNull();
    expect(chargePicksFor('FREIGHT CHARGES', [{ name: 'FREIGHT', chargeId: 'c-frt' }]).found).toEqual([]);
  });
  it('exact beats prefix: a pick of exactly the name rules, even when its charge is off or it has none', () => {
    const picks = [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }, { name: 'PACKING & FORWARDING CHARGES', chargeId: 'c-ins' }];
    expect(taughtCharge('PACKING & FORWARDING CHARGES', picks, usable)).toBe(INS);
    expect(taughtCharge('PACKING & FORWARDING CHARGES', [picks[0], { name: 'PACKING & FORWARDING CHARGES', chargeId: 'c-off' }], usable)).toBeNull();
    expect(taughtCharge('PACKING & FORWARDING CHARGES', [picks[0], { name: 'Packing & Forwarding Charges', chargeId: null }], usable)).toBeNull();
    expect(chargePicksFor('PACKING & FORWARDING CHARGES', picks)).toEqual({ exact: true, found: [{ pick: picks[1], shared: 0 }] });
  });
  it('among prefix picks the longest shared start wins; a tie of two different charges is none; a tie of one charge is that one', () => {
    const longest = [{ name: 'PACKING FORWARDING', chargeId: 'c-ins' }, { name: 'PACKING FORWARDING CHARGES', chargeId: 'c-pf' }];
    expect(taughtCharge('PACKING & FORWARDING CHARGES (GST)', longest, usable)).toBe(PF);
    const tie = [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }, { name: 'PACKING & FORWARDING CHARGES EXTRA', chargeId: 'c-ins' }];
    expect(taughtCharge('PACKING & FORWARDING CHARGES', tie, usable)).toBeNull();
    const same = [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }, { name: 'PACKING & FORWARDING CHARGES EXTRA', chargeId: 'C-PF' }];
    expect(taughtCharge('PACKING & FORWARDING CHARGES', same, usable)).toBe(PF);
    // a prefix pick whose charge is off or has none takes no part: the usable one is taken
    expect(taughtCharge('PACKING & FORWARDING CHARGES', [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-off' }, { name: 'PACKING FORWARDING', chargeId: 'c-pf' }], usable)).toBe(PF);
  });
  it('marking ignores prefixes: an item line becomes a charge only by exactly its name', () => {
    const lines = [{ ...line({ name: 'SERVICE VISIT', amount: 150 }), lineNo: 1 }, { ...line({ name: 'SERVICE VISIT ONSITE', amount: 300 }), lineNo: 2 }];
    expect(markPickedCharges(lines, [{ name: 'SERVICE VISIT ONSITE EXTRA', chargeId: null }, { name: 'SERVICE VISIT ON', chargeId: null }]).marked.size).toBe(0);
    expect([...markPickedCharges(lines, [{ name: 'service visit', chargeId: null }]).marked]).toEqual([1]);
    expect(picksFor('SERVICE VISIT', [{ name: 'SERVICE VISIT ONSITE', chargeId: null }])).toEqual([]);
  });
});

describe('the pick that names a charge row (pickName: the Teach clears or removes a pick by it)', () => {
  const PF = { id: 'c-pf', name: 'PACKING & FORWARDING CHARGES (GST)' }, INS = { id: 'c-ins', name: 'Transit Insurance' };
  const usable = [PF, INS];
  it('an exact pick: the first of the name, as stored, whichever of them gives the charge', () => {
    const picks = [{ name: 'packing & forwarding charges', chargeId: null }, { name: 'PACKING & FORWARDING CHARGES', chargeId: 'c-pf' }];
    expect(taughtPick('Packing & Forwarding Charges', picks, usable)).toEqual({ charge: PF, pickName: 'packing & forwarding charges' });
  });
  it('an exact pick whose charge is switched off (or has none): named all the same, no charge', () => {
    expect(taughtPick('PACKING & FORWARDING CHARGES', [{ name: 'Packing & Forwarding Charges', chargeId: 'c-off' }], usable)).toEqual({ charge: null, pickName: 'Packing & Forwarding Charges' });
    expect(taughtPick('LABOUR', [{ name: 'labour', chargeId: null }], usable)).toEqual({ charge: null, pickName: 'labour' });
    // an exact pick names the row even when a prefix pick would have given a charge
    expect(taughtPick('PACKING & FORWARDING CHARGES', [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }, { name: 'packing forwarding charges', chargeId: null }], usable))
      .toEqual({ charge: null, pickName: 'packing forwarding charges' });
  });
  it('no exact pick: the prefix pick that won; none won (a tie of two charges, none usable, none alike): null', () => {
    expect(taughtPick('PACKING & FORWARDING CHARGES', [{ name: 'PACKING FORWARDING', chargeId: 'c-ins' }, { name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }], usable))
      .toEqual({ charge: PF, pickName: 'PACKING & FORWARDING CHARGES (GST)' });
    expect(taughtPick('PACKING & FORWARDING CHARGES', [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }, { name: 'PACKING & FORWARDING CHARGES EXTRA', chargeId: 'c-ins' }], usable))
      .toEqual({ charge: null, pickName: null });
    expect(taughtPick('PACKING & FORWARDING CHARGES', [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-off' }], usable)).toEqual({ charge: null, pickName: null });
    expect(taughtPick('COURIER CHARGES', [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: 'c-pf' }], usable)).toEqual({ charge: null, pickName: null });
    expect(taughtPick('COURIER CHARGES', [], usable)).toEqual({ charge: null, pickName: null });
  });
});

describe('a row taught as an item (Teach "Item", owner 28-12: "if I choose Item it goes to item")', () => {
  const at = (lineNo: number, cells: Partial<Record<BrLineKey, string | number | null>>, charge?: boolean): BrLine => ({ ...line(cells), lineNo, ...(charge ? { charge } : {}) });
  const PF_ITEM = { name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: null, item: true };
  const usable = [{ id: 'c-pf', name: 'Packing and Forwarding' }];
  it('a line that is a charge by its words and that an item pick names exactly is an item line again: charge false, not marked', () => {
    const lines = [at(1, { name: 'Green Tea', qty: 6, rate: 100, amount: 600 }), at(2, { name: 'Packing & Forwarding Charges (GST)', amount: 50 }, true), at(3, { name: 'Courier Charges', amount: 40 }, true)];
    expect(isChargeLine(lines[1])).toBe(true);
    const { lines: out, marked } = markPickedCharges(lines, [PF_ITEM]);
    expect(out.map((l) => !!l.charge)).toEqual([false, false, true]);
    expect(marked.size).toBe(0);
    expect(lines[1].charge).toBe(true);                                                            // not changed in place
    expect(isItemPicked(lines[1], itemPickNames([PF_ITEM]))).toBe(true);
  });
  it('an item pick wins over a charge pick of the same name; an item pick never marks a line a charge', () => {
    const lines = [at(1, { name: 'PACKING & FORWARDING CHARGES (GST)', qty: 1, rate: 50, amount: 50 }), at(2, { name: 'LABOUR', amount: 200 })];
    const both = markPickedCharges(lines, [{ name: 'Packing & Forwarding Charges (GST)', chargeId: 'c-pf' }, PF_ITEM, { name: 'LABOUR', chargeId: null, item: true }]);
    expect(both.lines.map((l) => !!l.charge)).toEqual([false, false]);
    expect(both.marked.size).toBe(0);
  });
  it('exactly its name: no start-alike rule for an item pick ("PACKING & FORWARDING" leaves "… CHARGES (GST)" a charge)', () => {
    const l = at(2, { name: 'Packing & Forwarding Charges (GST)', amount: 50 }, true);
    expect(markPickedCharges([l], [{ name: 'PACKING & FORWARDING', chargeId: null, item: true }]).lines[0].charge).toBe(true);
    expect(markPickedCharges([l], [{ name: 'PACKING & FORWARDING CHARGES (GST) EXTRA', chargeId: null, item: true }]).lines[0].charge).toBe(true);
  });
  it('an item pick never names a charge: not among the picks of a printed name, exact or by the start, nor the taught one', () => {
    expect(picksFor('PACKING & FORWARDING CHARGES (GST)', [PF_ITEM])).toEqual([]);
    expect(chargePicksFor('PACKING & FORWARDING CHARGES (GST)', [PF_ITEM])).toEqual({ exact: false, found: [] });
    expect(chargePicksFor('PACKING & FORWARDING CHARGES', [PF_ITEM])).toEqual({ exact: false, found: [] });
    const charge = { name: 'PACKING & FORWARDING CHARGES', chargeId: 'c-pf' };
    expect(chargePicksFor('PACKING & FORWARDING CHARGES (GST)', [PF_ITEM, charge]).found.map((f) => f.pick)).toEqual([charge]);
    expect(taughtPick('PACKING & FORWARDING CHARGES', [{ ...PF_ITEM, name: 'PACKING & FORWARDING CHARGES' }], usable)).toEqual({ charge: null, pickName: null });
  });
  it('a drawn pick is free when the line of its name is an item line; an item pick is never looked for', () => {
    const lines = [at(2, { name: 'Packing & Forwarding Charges (GST)', amount: 50 })];
    const drawn = { name: 'Packing & Forwarding Charges (GST)', chargeId: 'c-pf', spot: { x: 0.5, y: 0.6, w: 0.4, h: 0.02 } };
    expect(drawnPicksFree(lines, [drawn])).toEqual([]);                                            // a charge line of its name already
    expect(drawnPicksFree(lines, [drawn, PF_ITEM])).toEqual([]);                                   // the line is an item now: never drawn again (T1)
    const other = { ...drawn, name: 'Courier Charges' };
    expect(drawnPicksFree(lines, [other, PF_ITEM])).toEqual([other]);
    expect(drawnPicksFree(lines, [{ ...PF_ITEM, spot: { x: 0.5, y: 0.6, w: 0.4, h: 0.02 } } as never])).toEqual([]);
  });
  it('qty 1 and rate = amount put in (LOOK, raw \'\', no box) for an item-picked line printing neither; one LOOK check', () => {
    const empty = (): BrCell => ({ value: null, raw: '', page: 1, box: null, conf: 0, state: 'OK' });
    const work = (cells: Partial<Record<BrLineKey, BrCell | null>>, ocr = false) => ({ line: { lineNo: 3, page: 1, slPrinted: null, cells: { name: cell('Packing & Forwarding Charges (GST)'), qty: empty(), rate: empty(), disc: null, amount: cell(50), ...cells } as BrLine['cells'] }, nums: {}, ocr });
    const names = itemPickNames([PF_ITEM]);
    const checks: BrCheck[] = [];
    const w = work({});
    expect(fillItemQtyRate(w, names, checks)).toBe(true);
    expect(w.line.cells.qty).toEqual({ value: 1, raw: '', page: 1, box: null, conf: 0, state: 'LOOK' });
    expect(w.line.cells.rate).toEqual({ value: 50, raw: '', page: 1, box: null, conf: 0, state: 'LOOK' });
    expect(w.line.cells.amount?.state).toBe('OK');
    expect(checks).toEqual([{ code: BR.QTY_RATE_PUT_IN, level: 'LOOK', lineNo: 3, cells: ['qty', 'rate'], message: 'Line 3: no qty or rate printed: qty 1 and rate = amount were put in. Check them.' }]);
    const ocr = work({}, true);
    expect(fillItemQtyRate(ocr, names, [])).toBe(true);
    expect(ocr.line.cells.amount?.state).toBe('LOOK');                                              // a picture's amount: for a look until the totals prove it
    // not put in: no item pick of the name, a qty or a rate read or printed, a disc printed, no amount / 0, no qty or rate column
    const no: [string, ReturnType<typeof work>, Set<string>][] = [
      ['no pick', work({}), itemPickNames([{ name: 'LABOUR', chargeId: null, item: true }])],
      ['charge pick', work({}), itemPickNames([{ name: PF_ITEM.name, chargeId: null }])],
      ['qty read', work({ qty: cell(1) }), names], ['rate read', work({ rate: cell(50) }), names],
      ['qty printed, unread', work({ qty: { ...empty(), raw: 'l' } }), names], ['disc printed', work({ disc: cell(10) }), names],
      ['amount 0', work({ amount: cell(0) }), names], ['amount unread', work({ amount: empty() }), names], ['no rate column', work({ rate: null }), names]];
    for (const [tag, x, n] of no) {
      const before = JSON.stringify(x), said: BrCheck[] = [];
      expect([tag, fillItemQtyRate(x, n, said), said.length, JSON.stringify(x) === before]).toEqual([tag, false, 0, true]);
    }
  });
  it('echoed: item true kept, the key only when true; no spot on an item pick', () => {
    expect(picksOf([PF_ITEM, { name: 'Freight', chargeId: 'c-frt', item: false }, { name: 'LABOUR', chargeId: null }])).toEqual([
      { name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: null, item: true }, { name: 'Freight', chargeId: 'c-frt' }, { name: 'LABOUR', chargeId: null }]);
    expect(Object.keys(picksOf([{ name: 'Freight', chargeId: 'c-frt', item: false }])[0])).toEqual(['name', 'chargeId']);
  });
});
