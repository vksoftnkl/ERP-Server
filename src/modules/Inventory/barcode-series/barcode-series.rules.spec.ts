import {
  afterWeightLabels,
  barcodeOf,
  barcodeOfUnit,
  firstDigitsOk,
  isWeightLabel,
  rangeHitsWeightRule,
  rangeIsWeightLabels,
  rangeTotal,
  weightRuleOf,
} from './barcode-series.rules';

describe('barcode series rules', () => {
  it('first digits: 1 to 3 digits, the first not 0', () => {
    expect(['1', '11', '999'].every(firstDigitsOk)).toBe(true);
    expect(['', '0', '01', '1234', '1a', ' 11', '1.5'].some(firstDigitsOk)).toBe(false);
  });

  it('the numbers of a range', () => {
    expect(rangeTotal('11', 6)).toBe(9999);
    expect(rangeTotal('1', 13)).toBe(999_999_999_999);
    expect(barcodeOf('11', 6, 483)).toBe('110483');
    expect(barcodeOf('1', 13, 999_999_999_999)).toBe('1999999999999');
  });

  const rule = weightRuleOf('{"prefix":"2","itemLen":5,"valueLen":5,"divisor":1000}');

  it('reads the weight label setting; off or broken = no rule', () => {
    expect(rule).toEqual({ prefix: '2', bodyLength: 11 });
    for (const off of [null, '', 'x', 'null', '{}', '{"prefix":"","itemLen":5,"valueLen":5}']) {
      expect(weightRuleOf(off)).toBeNull();
    }
  });

  it('a range that a bill would split as a weight label', () => {
    expect(rule).not.toBeNull();
    const hits = (digits: string, length: number) => rangeHitsWeightRule(rule!, digits, length);
    expect([hits('2', 11), hits('25', 12)]).toEqual([true, true]);
    expect([hits('2', 10), hits('2', 13), hits('12', 11)]).toEqual([false, false, false]);
    expect(rangeHitsWeightRule({ prefix: '21', bodyLength: 12 }, '2', 12)).toBe(true);
    expect(isWeightLabel(rule!, '25000000001')).toBe(true);
    expect(isWeightLabel(rule!, '250000')).toBe(false);
  });

  it('a rule on the whole range, on a piece of it, or beside it', () => {
    const whole = { prefix: '9', bodyLength: 11 };
    expect(rangeIsWeightLabels(whole, '91', 12)).toBe(true);
    expect(rangeIsWeightLabels(whole, '91', 10)).toBe(false);
    expect(rangeIsWeightLabels({ prefix: '912', bodyLength: 12 }, '91', 12)).toBe(false);
    // 11 + 4 digits; the rules read 1120.. to 1129.. and 113...
    const pieces = [
      { prefix: '112', bodyLength: 6 },
      { prefix: '113', bodyLength: 6 },
    ];
    const after = (from: number) => afterWeightLabels(pieces, '11', 6, from);
    expect([after(1), after(1999), after(2000), after(2500), after(4000)]).toEqual([
      1, 1999, 4000, 4000, 4000,
    ]);
    // Up to the end of the range, and over all of it.
    expect(afterWeightLabels([{ prefix: '119', bodyLength: 6 }], '11', 6, 9000)).toBe(10000);
    expect(afterWeightLabels([whole], '91', 12, 1)).toBeGreaterThan(rangeTotal('91', 12));
  });

  describe('barcodeOfUnit', () => {
    const ask = (over: Partial<Parameters<typeof barcodeOfUnit>[0]>) =>
      barcodeOfUnit({
        unitId: 'piece',
        isDefaultUnit: true,
        itemBarcode: 'BOX1',
        eans: new Map([['box', ['BOX1']]]),
        itemUnitIds: ['piece', 'box'],
        ownUnitsOnly: true,
        ...over,
      });

    it('the unit’s own EAN first, then the Barcode box for the default unit only', () => {
      const eans = new Map([['piece', ['P1', 'P2']]]);
      expect(ask({ eans })).toEqual({ barcode: 'P1', source: 'UNIT' });
      expect(ask({ eans: new Map() })).toEqual({ barcode: 'BOX1', source: 'ITEM' });
      expect(ask({ eans: new Map(), isDefaultUnit: false })).toBeNull();
      expect(ask({ eans: new Map(), itemBarcode: null })).toBeNull();
    });

    it('another unit’s EAN in the Barcode box is not the piece’s where barcodes are made', () => {
      expect(ask({})).toBeNull();
      expect(ask({ itemBarcode: 'box1' })).toBeNull();
      expect(ask({ ownUnitsOnly: false })).toEqual({ barcode: 'BOX1', source: 'ITEM' });
    });
  });
});
