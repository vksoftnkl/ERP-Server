import * as fs from 'fs';
import * as path from 'path';
import { editDistance, fixDigits, gstinCheckChar, isValidGstin, parseBillDate, parseExpiry, parseNumber, parsePercent, readNumber, repairGstin } from '../bill-read.text';

// OCR Read bill — reading single values (contract 2026-12-23 B; proof status-step0: lost decimal points)
describe('parseNumber: a printed number, nothing guessed', () => {
  it('reads Indian and plain grouping, signs and paise', () => {
    expect(parseNumber('1,04,066.00')).toMatchObject({ value: 104066, decimals: 2 });
    expect(parseNumber('104,066.5')).toMatchObject({ value: 104066.5, decimals: 1 });
    expect(parseNumber('583.01')?.value).toBe(583.01);
    expect(parseNumber('-0.35')).toMatchObject({ value: -0.35, negative: true });
    expect(parseNumber('(-)0.35')?.value).toBe(-0.35);
    expect(parseNumber('Rs.250')?.value).toBe(250);
    expect(parseNumber('-0')).toMatchObject({ negative: true });
  });
  it('refuses what is not a clean number', () => {
    for (const s of ['', 'abc', '12a', '1,2', '631,39', '$15', 'O4', '6,719.', '12..5', '1 2']) expect(parseNumber(s)).toBeNull();
  });
});

describe('readNumber: a cell of one or more words', () => {
  it('one clean word is the value', () => expect(readNumber(['11,660.20'])).toMatchObject({ value: 11660.2, alts: [] }));
  it('words that meet at a comma or point are one number', () => expect(readNumber(['63,510.', '00']).value).toBe(63510));
  it('"434 97" is NOT read as 434.97: it is only an alternative', () => {
    expect(readNumber(['434', '97'])).toMatchObject({ value: null, alts: [{ value: 434.97, why: 'JOIN' }] });
    expect(readNumber(['8,441', '28'])).toMatchObject({ value: null, alts: [{ value: 8441.28, why: 'JOIN' }] });
  });
  it('never joins two words into a longer whole number', () => expect(readNumber(['148', '23']).alts.map((a) => a.value)).toEqual([148.23]));
  it('offers no join when the second part is not two digits', () => expect(readNumber(['434', '9'])).toMatchObject({ value: null, alts: [] }));
  it('a letter for a digit is an alternative, never the value', () => {
    expect(readNumber(['$15', '69'])).toMatchObject({ value: null, alts: [{ value: 515.69, why: 'FIX' }] });
    expect(readNumber(['55,258', 'O4'])).toMatchObject({ value: null, alts: [{ value: 55258.04, why: 'FIX' }] });
    expect(readNumber(['631,39'])).toMatchObject({ value: null, alts: [{ value: 631.39, why: 'FIX' }] });
  });
  it('a speck after the last digit is dropped; a trailing point is not (digits may be missing)', () => {
    expect(readNumber(['350.35,']).value).toBe(350.35);
    expect(readNumber(['6,719.']).value).toBeNull();
  });
  it('keeps the minus of "-0 40"', () => expect(readNumber(['-0', '40']).alts).toEqual([{ value: -0.4, why: 'JOIN' }]));
  it('garbage gives nothing', () => expect(readNumber(['TeiLo', 'a4'])).toMatchObject({ value: null, alts: [] }));
});

describe('fixDigits', () => {
  it('only a mostly-digit token is fixed', () => {
    expect(fixDigits('O4')).toBe('04');
    expect(fixDigits('OO4')).toBeNull();         // more letters than digits: not a number
    expect(fixDigits('1O4')).toBe('104');
    expect(fixDigits('$15')).toBe('515');
    expect(fixDigits('SOLD')).toBeNull();
    expect(fixDigits('123')).toBeNull();
  });
});

describe('percent, dates, expiry', () => {
  it('percent', () => { expect(parsePercent(['5%'])).toBe(5); expect(parsePercent(['2.5'])).toBe(2.5); expect(parsePercent(['18', '%'])).toBe(18); expect(parsePercent(['120'])).toBeNull(); });
  it('bill dates are day first', () => {
    expect(parseBillDate('16/12/2026')).toBe('2026-12-16');
    expect(parseBillDate('15-12-2026')).toBe('2026-12-15');
    expect(parseBillDate('18.12.26')).toBe('2026-12-18');
    expect(parseBillDate('17-Dec-2026')).toBe('2026-12-17');
    expect(parseBillDate('17 Dec 2026')).toBe('2026-12-17');
    expect(parseBillDate('2026-12-17')).toBe('2026-12-17');
    expect(parseBillDate('31/02/2026')).toBeNull();
    expect(parseBillDate('13/13/2026')).toBeNull();
    expect(parseBillDate('DA-1181')).toBeNull();
  });
  it('an expiry with no day stays month and year', () => { expect(parseExpiry('05/28')).toBe('2028-05'); expect(parseExpiry('May-2028')).toBe('2028-05'); expect(parseExpiry('31/05/2028')).toBe('2028-05-31'); expect(parseExpiry('B679K')).toBeNull(); });
});

describe('GSTIN check digit', () => {
  const dir = path.join(__dirname, 'fixtures');
  const gstins = fs.readdirSync(dir).filter((f) => f.endsWith('.truth.json')).map((f) => (JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { gstin: string }).gstin);
  it('every sample GSTIN carries the right check digit', () => { expect(gstins.length).toBe(14); for (const g of gstins) expect([g, isValidGstin(g)]).toEqual([g, true]); });
  it('a real, public GSTIN shape works out too', () => expect(gstinCheckChar('27AAPFU0939F1Z')).toBe('V'));
  it('one wrong character fails', () => { expect(isValidGstin('33AAAAA0001A1Z9')).toBe(false); expect(isValidGstin('33AAAAB0001A1Z8')).toBe(false); expect(isValidGstin('33AAAAA0001A1Z')).toBe(false); });
  it('repairs a misread only to a reading with the right check digit', () => {
    expect(repairGstin('33AAAAA0009A12Z0')).toEqual(['33AAAAA0009A1Z0']);        // one character too many
    expect(repairGstin('33AAAAAO0O1A1Z8')).toEqual(['33AAAAA0001A1Z8']);         // O for 0
    expect(repairGstin('S3AABAAGO13A124')).toEqual([]);                          // too far gone: not repaired
    expect(repairGstin('33AAAAA0001A1Z8')).toEqual([]);                          // already right: nothing to repair
  });
});

describe('editDistance', () => {
  it('counts slips, capped', () => { expect(editDistance('anount', 'amount')).toBe(1); expect(editDistance('netamount', 'gstamount')).toBe(2); expect(editDistance('abc', 'xyzuvw', 2)).toBe(3); });
});
