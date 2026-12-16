import * as bwipjs from 'bwip-js';
import { fitDotBarcode, minimumModuleDots } from './barcode-fit';

/**
 * E09 / E11 (real printer TT065-50, 203 dpi, 2026-12-16): a Code 128 wider
 * than its box was cut at the label edge and did not scan. Code 128 is
 * 35 + 11 × characters modules; EAN-13 is 95.
 */
const sbsOf = (bcid: string, text: string): number[] =>
  (bwipjs.raw(bcid, text, {}) as Array<{ sbs: number[] }>)[0].sbs;

const RICE = sbsOf('code128', 'ZTSTK-RICE-01'); // 13 chars, 178 modules
const PCK = sbsOf('code128', 'ZTSTK-PCK-06'); // 12 chars, 167 modules
const EAN = sbsOf('ean13', '2998000000503'); // 95 modules

describe('fitDotBarcode — a label barcode fits, or is refused (E09 / E11)', () => {
  it('the step floor is 0.25 mm on whole dots, never under 2 dots', () => {
    expect(minimumModuleDots(203)).toBe(2);
    expect(minimumModuleDots(300)).toBe(3);
    expect(minimumModuleDots(600)).toBe(6);
    expect(minimumModuleDots(150)).toBe(2);
  });

  it('a 13-char Code 128 on 50 × 25 in a 45 mm box steps 3 → 2 dots and fits (44.5 mm)', () => {
    const fit = fitDotBarcode({ sbs: RICE, moduleDots: 3, dpi: 203, xMm: 2.5, boxWidthMm: 45, labelWidthMm: 50 });
    expect(fit.fits).toBe(true);
    expect(fit.designDots).toBe(3);
    expect(fit.moduleDots).toBe(2);
    expect(fit.bars.widthDots).toBe(178 * 2);
    expect(fit.neededMm).toBeCloseTo(44.54, 2);
    // ends at 47.0 mm of 50: 3 mm of quiet zone to the edge
    expect(fit.bars.leftMm + fit.bars.widthMm).toBeLessThan(47.1);
  });

  it('the same code in the old SAMPLE item box (x 2, w 36, 3 dots) cannot fit even at 2 dots: refused', () => {
    const fit = fitDotBarcode({ sbs: RICE, moduleDots: 3, dpi: 203, xMm: 2, boxWidthMm: 36, labelWidthMm: 50 });
    expect(fit.fits).toBe(false);
    expect(fit.moduleDots).toBe(2);
    expect(fit.neededMm).toBeCloseTo(44.54, 2);
    expect(fit.availableMm).toBeCloseTo(36, 1);
  });

  it('never steps to 1 dot, even where 1 dot would fit (22.3 mm in a 36 mm box is not offered)', () => {
    const fit = fitDotBarcode({ sbs: RICE, moduleDots: 2, dpi: 203, xMm: 2, boxWidthMm: 36, labelWidthMm: 50 });
    expect(fit.fits).toBe(false);
    expect(fit.floorDots).toBe(2);
  });

  it('a design that asks for 1 dot keeps it (the step only narrows)', () => {
    const fit = fitDotBarcode({ sbs: RICE, moduleDots: 1, dpi: 203, xMm: 2, boxWidthMm: 36, labelWidthMm: 50 });
    expect(fit.fits).toBe(true);
    expect(fit.moduleDots).toBe(1);
  });

  it('the old SAMPLE pack box (x 38, w 35, 2 dots): ZTSTK-PCK-06 needs 41.8 mm → refused', () => {
    const fit = fitDotBarcode({ sbs: PCK, moduleDots: 2, dpi: 203, xMm: 38, boxWidthMm: 35, labelWidthMm: 75 });
    expect(fit.fits).toBe(false);
    expect(fit.neededMm).toBeCloseTo(41.79, 2);
    expect(fit.availableMm).toBeCloseTo(35, 1);
  });

  it('the new SAMPLE pack box (x 30, w 42, 2 dots): ZTSTK-PCK-06 fits, ends at 71.8 mm of 75', () => {
    const fit = fitDotBarcode({ sbs: PCK, moduleDots: 2, dpi: 203, xMm: 30, boxWidthMm: 42, labelWidthMm: 75 });
    expect(fit.fits).toBe(true);
    expect(fit.moduleDots).toBe(2);
    expect(fit.bars.leftMm + fit.bars.widthMm).toBeCloseTo(71.8, 1);
  });

  it('a box running past the label is cut to the label: the room is to the label edge', () => {
    const fit = fitDotBarcode({ sbs: PCK, moduleDots: 2, dpi: 203, xMm: 38, boxWidthMm: 60, labelWidthMm: 75 });
    expect(fit.fits).toBe(false);
    expect(fit.availableMm).toBeCloseTo(37, 1);
  });

  it('an EAN-13 that fits keeps the design’s bar: 3 dots, 35.6 mm in a 36 mm box', () => {
    const fit = fitDotBarcode({ sbs: EAN, moduleDots: 3, dpi: 203, xMm: 2, boxWidthMm: 36, labelWidthMm: 50 });
    expect(fit.fits).toBe(true);
    expect(fit.moduleDots).toBe(3);
    expect(fit.bars.widthDots).toBe(95 * 3);
  });

  it('at 300 dpi the floor is 3 dots (0.254 mm): a 3-dot design is never narrowed there', () => {
    const fit = fitDotBarcode({ sbs: RICE, moduleDots: 3, dpi: 300, xMm: 2, boxWidthMm: 36, labelWidthMm: 50 });
    // 178 × 3 dots at 300 dpi = 45.2 mm > 36 → refused, not stepped to 2 (0.17 mm)
    expect(fit.fits).toBe(false);
    expect(fit.moduleDots).toBe(3);
  });
});
