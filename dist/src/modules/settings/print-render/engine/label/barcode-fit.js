"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BARCODE_FIT_TOLERANCE_MM = exports.STEP_MIN_MODULE_DOTS = exports.STEP_MIN_MODULE_MM = void 0;
exports.minimumModuleDots = minimumModuleDots;
exports.fitDotBarcode = fitDotBarcode;
const bar_snap_1 = require("./bar-snap");
exports.STEP_MIN_MODULE_MM = 0.25;
exports.STEP_MIN_MODULE_DOTS = 2;
exports.BARCODE_FIT_TOLERANCE_MM = 0.05;
function minimumModuleDots(dpi) {
    return Math.max(exports.STEP_MIN_MODULE_DOTS, Math.round((0, bar_snap_1.mmToDots)(exports.STEP_MIN_MODULE_MM, dpi)));
}
function fitDotBarcode(input) {
    const designDots = Math.max(bar_snap_1.MODULE_DOTS_MIN, Math.min(bar_snap_1.MODULE_DOTS_MAX, Math.round(input.moduleDots)));
    const floorDots = Math.min(designDots, minimumModuleDots(input.dpi));
    const rightMm = Math.min(input.xMm + input.boxWidthMm, input.labelWidthMm);
    let bars = (0, bar_snap_1.layoutBars)(input.sbs, designDots, input.dpi, input.xMm);
    let availableMm = rightMm - bars.leftMm;
    for (let dots = designDots; dots >= floorDots; dots -= 1) {
        bars = (0, bar_snap_1.layoutBars)(input.sbs, dots, input.dpi, input.xMm);
        availableMm = rightMm - bars.leftMm;
        if (bars.widthMm <= availableMm + exports.BARCODE_FIT_TOLERANCE_MM) {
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
//# sourceMappingURL=barcode-fit.js.map