/**
 * Real-printer stickers E09 / E11 (2026-12-16) — a linear barcode on a label
 * must fit, or it is not printed at all.
 *
 * The label path clips every cell to its own label (review SF3), so a symbol
 * wider than the room it has loses its RIGHT end: the check character and the
 * stop pattern. A Code 128 without its stop pattern beeps nothing at the
 * counter — worse than no barcode. So, before anything is drawn:
 *
 *   1. the symbol is laid out at the design's narrow bar (`moduleDots`);
 *   2. when it does not fit its box AND the label, the narrow bar steps down
 *      one dot at a time, to no less than the smallest bar a shop scanner
 *      reads reliably: 0.25 mm on whole dots, and never under 2 dots
 *      (`minimumModuleDots`: 2 at 203 dpi, 3 at 300, 6 at 600). A design
 *      that already asks for less keeps its own — this only ever narrows;
 *   3. still too wide → `fits: false`, with the width it needs and the room
 *      it has, and the caller refuses the label (STICKER_BARCODE_TOO_WIDE)
 *      instead of printing a cut code.
 *
 * Pure: no Nest, no PDFKit. The service's pre-check and the renderer's draw
 * call the same function, so the two can never disagree about a label.
 */
import { layoutBars, MODULE_DOTS_MAX, MODULE_DOTS_MIN, mmToDots, SnappedBars } from './bar-snap';

/** The narrowest bar a step may reach, in millimetres (a shop scanner's floor). */
export const STEP_MIN_MODULE_MM = 0.25;

/** …and never fewer printer dots than this, whatever the dpi. */
export const STEP_MIN_MODULE_DOTS = 2;

/** What a box or label edge may be overrun by before it counts (snapping slack). */
export const BARCODE_FIT_TOLERANCE_MM = 0.05;

/** The narrow bar a step may go down to at `dpi`: 0.25 mm on whole dots, at least 2. */
export function minimumModuleDots(dpi: number): number {
  return Math.max(STEP_MIN_MODULE_DOTS, Math.round(mmToDots(STEP_MIN_MODULE_MM, dpi)));
}

export interface DotBarcodeFitInput {
  /** bwip-js `sbs`: bar, space, bar, … in modules. */
  readonly sbs: readonly number[];
  /** The design's narrow bar in printer dots. */
  readonly moduleDots: number;
  readonly dpi: number;
  /** The barcode box, in the label's own millimetres. */
  readonly xMm: number;
  readonly boxWidthMm: number;
  /** The label's width as read (the cell is clipped to it). */
  readonly labelWidthMm: number;
}

export interface DotBarcodeFit {
  readonly fits: boolean;
  /** The narrow bar the design asks for (clamped to 1-10). */
  readonly designDots: number;
  /** The narrow bar used: the design's, or narrower to fit. The last one tried when it does not fit. */
  readonly moduleDots: number;
  /** The narrowest bar a step may reach at this dpi (`minimumModuleDots`, or the design's when less). */
  readonly floorDots: number;
  /** The symbol laid out at `moduleDots`. */
  readonly bars: SnappedBars;
  /** The symbol's width at `moduleDots` (first bar to last bar). */
  readonly neededMm: number;
  /** The room it has: from its left edge to the nearer of the box's right edge and the label's. */
  readonly availableMm: number;
}

/**
 * The design's narrow bar if the symbol fits there, else the widest narrower
 * one that fits (down to the floor), else not fitting at the floor.
 */
export function fitDotBarcode(input: DotBarcodeFitInput): DotBarcodeFit {
  const designDots = Math.max(
    MODULE_DOTS_MIN,
    Math.min(MODULE_DOTS_MAX, Math.round(input.moduleDots)),
  );
  const floorDots = Math.min(designDots, minimumModuleDots(input.dpi));
  const rightMm = Math.min(input.xMm + input.boxWidthMm, input.labelWidthMm);

  let bars = layoutBars(input.sbs, designDots, input.dpi, input.xMm);
  let availableMm = rightMm - bars.leftMm;
  for (let dots = designDots; dots >= floorDots; dots -= 1) {
    bars = layoutBars(input.sbs, dots, input.dpi, input.xMm);
    availableMm = rightMm - bars.leftMm;
    if (bars.widthMm <= availableMm + BARCODE_FIT_TOLERANCE_MM) {
      return {
        fits: true,
        designDots,
        moduleDots: dots,
        floorDots,
        bars,
        neededMm: bars.widthMm,
        availableMm,
      };
    }
  }
  return {
    fits: false,
    designDots,
    moduleDots: floorDots,
    floorDots,
    bars,
    neededMm: bars.widthMm,
    availableMm,
  };
}
