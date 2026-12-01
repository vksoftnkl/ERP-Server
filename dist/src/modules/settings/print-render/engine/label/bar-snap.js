"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MODULE_DOTS_MAX = exports.MODULE_DOTS_MIN = exports.LABEL_DPIS = exports.MM_PER_INCH = void 0;
exports.isUsableDpi = isUsableDpi;
exports.mmToDots = mmToDots;
exports.dotsToMm = dotsToMm;
exports.dotsToPoints = dotsToPoints;
exports.snapMmToDot = snapMmToDot;
exports.moduleWidthMm = moduleWidthMm;
exports.pageInWholeDots = pageInWholeDots;
exports.layoutBars = layoutBars;
exports.MM_PER_INCH = 25.4;
exports.LABEL_DPIS = [203, 300, 600];
exports.MODULE_DOTS_MIN = 1;
exports.MODULE_DOTS_MAX = 10;
function isUsableDpi(dpi) {
    return typeof dpi === 'number' && Number.isFinite(dpi) && dpi >= 72 && dpi <= 2400;
}
function mmToDots(mm, dpi) {
    return (mm * dpi) / exports.MM_PER_INCH;
}
function dotsToMm(dots, dpi) {
    return (dots * exports.MM_PER_INCH) / dpi;
}
function dotsToPoints(dots, dpi) {
    return (dots * 72) / dpi;
}
function snapMmToDot(mm, dpi) {
    return dotsToMm(Math.round(mmToDots(mm, dpi)), dpi);
}
function moduleWidthMm(moduleDots, dpi) {
    return dotsToMm(moduleDots, dpi);
}
function pageInWholeDots(widthMm, heightMm, dpi) {
    const widthDots = Math.max(1, Math.round(mmToDots(widthMm, dpi)));
    const heightDots = Math.max(1, Math.round(mmToDots(heightMm, dpi)));
    return {
        widthDots,
        heightDots,
        widthMm: dotsToMm(widthDots, dpi),
        heightMm: dotsToMm(heightDots, dpi),
        widthPt: dotsToPoints(widthDots, dpi),
        heightPt: dotsToPoints(heightDots, dpi),
    };
}
function layoutBars(sbs, moduleDots, dpi, leftMm) {
    const dotsPerModule = Math.max(exports.MODULE_DOTS_MIN, Math.min(exports.MODULE_DOTS_MAX, Math.round(moduleDots)));
    const leftDots = Math.round(mmToDots(leftMm, dpi));
    const bars = [];
    let cursor = leftDots;
    sbs.forEach((modules, index) => {
        const widthDots = Math.max(1, Math.round(modules)) * dotsPerModule;
        if (index % 2 === 0) {
            bars.push({
                xDots: cursor,
                widthDots,
                xMm: dotsToMm(cursor, dpi),
                widthMm: dotsToMm(widthDots, dpi),
            });
        }
        cursor += widthDots;
    });
    const widthDots = cursor - leftDots;
    return {
        leftMm: dotsToMm(leftDots, dpi),
        leftDots,
        bars,
        widthMm: dotsToMm(widthDots, dpi),
        widthDots,
    };
}
//# sourceMappingURL=bar-snap.js.map