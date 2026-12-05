import {
  cellShown,
  dmyOf,
  readDate,
  readDecimal,
  readDigits,
  readInt,
  readText,
  readUpper,
  readYesNo,
} from './import-cells';

describe('import cells (Customer Import plan rev 3 §5.1)', () => {
  it('shows a cell as the user sees it', () => {
    expect(cellShown(null)).toBe('');
    expect(cellShown('  Lakshmi  ')).toBe('Lakshmi');
    expect(cellShown(9843011223)).toBe('9843011223');
    expect(cellShown(12.5)).toBe('12.5');
    expect(cellShown(true)).toBe('Yes');
    expect(cellShown(new Date(Date.UTC(1985, 7, 15)))).toBe('15/08/1985');
  });

  it('reads text trimmed, and collapses a name\'s spaces', () => {
    expect(readText('  ')).toEqual({ kind: 'BLANK' });
    expect(readText('  Sri   Murugan  Stores ', { collapse: true })).toEqual({ kind: 'OK', value: 'Sri Murugan Stores' });
    expect(readText(' a  b ')).toEqual({ kind: 'OK', value: 'a  b' });
  });

  it('reads digits from text or an Excel number, dropping spaces + - ( )', () => {
    expect(readDigits('+91 98430-11223')).toEqual({ kind: 'OK', value: '919843011223' });
    expect(readDigits('(0422) 2345678')).toEqual({ kind: 'OK', value: '04222345678' });
    expect(readDigits(9843011223)).toEqual({ kind: 'OK', value: '9843011223' });
    expect(readDigits(641001)).toEqual({ kind: 'OK', value: '641001' });
    expect(readDigits('98430x1223')).toEqual({ kind: 'INVALID', shown: '98430x1223' });
    expect(readDigits(12.5)).toEqual({ kind: 'INVALID', shown: '12.5' });
    expect(readDigits('')).toEqual({ kind: 'BLANK' });
  });

  it('reads GSTIN / PAN upper case without spaces', () => {
    expect(readUpper(' 33aaaca 1234b1z5 ')).toEqual({ kind: 'OK', value: '33AAACA1234B1Z5' });
  });

  it.each([
    ['Yes', true],
    ['y', true],
    ['TRUE', true],
    ['1', true],
    [1, true],
    [true, true],
    ['No', false],
    ['n', false],
    ['False', false],
    ['0', false],
    [false, false],
  ])('reads %p as %p', (raw, value) => {
    expect(readYesNo(raw)).toEqual({ kind: 'OK', value });
  });

  it('refuses a Yes/No that is neither', () => {
    expect(readYesNo('maybe')).toEqual({ kind: 'INVALID', shown: 'maybe' });
  });

  it('reads whole numbers of 0 or more', () => {
    expect(readInt('30')).toEqual({ kind: 'OK', value: 30 });
    expect(readInt(30)).toEqual({ kind: 'OK', value: 30 });
    expect(readInt('1,000')).toEqual({ kind: 'OK', value: 1000 });
    expect(readInt('-1').kind).toBe('INVALID');
    expect(readInt('2.5').kind).toBe('INVALID');
    expect(readInt(2.5).kind).toBe('INVALID');
  });

  it('reads money exactly, to two places', () => {
    expect(readDecimal('25000')).toEqual({ kind: 'OK', value: '25000.00' });
    expect(readDecimal(1234.567)).toEqual({ kind: 'OK', value: '1234.57' });
    expect(readDecimal('1,50,000.5')).toEqual({ kind: 'OK', value: '150000.50' });
    expect(readDecimal('-5').kind).toBe('INVALID');
    expect(readDecimal('abc').kind).toBe('INVALID');
  });

  it('reads dates from an Excel date (UTC day), a serial, dd/mm/yyyy or yyyy-mm-dd', () => {
    expect(readDate(new Date(Date.UTC(1985, 7, 15)))).toEqual({ kind: 'OK', value: '1985-08-15' });
    expect(readDate(31274)).toEqual({ kind: 'OK', value: '1985-08-15' });
    expect(readDate('15/08/1985')).toEqual({ kind: 'OK', value: '1985-08-15' });
    expect(readDate('5-8-1985')).toEqual({ kind: 'OK', value: '1985-08-05' });
    expect(readDate('1985-08-15')).toEqual({ kind: 'OK', value: '1985-08-15' });
    expect(readDate('31/02/1985').kind).toBe('INVALID');
    expect(readDate('08/15/1985').kind).toBe('INVALID');
    expect(readDate('yesterday').kind).toBe('INVALID');
    expect(dmyOf('1985-08-15')).toBe('15/08/1985');
  });
});
