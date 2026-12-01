"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LABEL_PAPER_CODES = exports.LABEL_ROTATES = void 0;
exports.cellSize = cellSize;
exports.isSheet = isSheet;
exports.cellsPerPage = cellsPerPage;
exports.workedOutPage = workedOutPage;
exports.cellOrigin = cellOrigin;
exports.cellTransform = cellTransform;
exports.effectiveStartAt = effectiveStartAt;
exports.impose = impose;
const paper_presets_1 = require("../../definition/paper-presets");
const bar_snap_1 = require("./bar-snap");
exports.LABEL_ROTATES = [0, 90, 180, 270];
exports.LABEL_PAPER_CODES = ['LABEL', 'A4'];
function cellSize(spec) {
    return spec.rotate === 90 || spec.rotate === 270
        ? { widthMm: spec.labelHeightMm, heightMm: spec.labelWidthMm }
        : { widthMm: spec.labelWidthMm, heightMm: spec.labelHeightMm };
}
function isSheet(spec) {
    return spec.down > 1;
}
function cellsPerPage(spec) {
    return Math.max(1, spec.across) * Math.max(1, spec.down);
}
const twoDp = (value) => Math.round(value * 100) / 100;
function workedOutPage(spec) {
    if (spec.paperCode.trim().toUpperCase() === 'LABEL') {
        const cell = cellSize(spec);
        return {
            widthMm: twoDp(2 * spec.marginLeftMm + spec.across * cell.widthMm + (spec.across - 1) * spec.gapXMm),
            heightMm: twoDp(spec.down * cell.heightMm +
                (spec.down - 1) * spec.gapYMm +
                spec.marginTopMm +
                spec.marginBottomMm),
        };
    }
    const preset = (0, paper_presets_1.findPaperPreset)(spec.paperCode) ?? (0, paper_presets_1.findPaperPreset)('A4');
    return { widthMm: preset?.widthMm ?? 210, heightMm: preset?.heightMm ?? 297 };
}
function cellOrigin(spec, cellIndex, dpi) {
    const cell = cellSize(spec);
    const across = Math.max(1, spec.across);
    const column = cellIndex % across;
    const row = Math.floor(cellIndex / across);
    const gapY = isSheet(spec) ? spec.gapYMm : 0;
    const xMm = spec.marginLeftMm + column * (cell.widthMm + spec.gapXMm);
    const yMm = spec.marginTopMm + row * (cell.heightMm + gapY);
    return {
        xMm: (0, bar_snap_1.dotsToMm)(Math.round((0, bar_snap_1.mmToDots)(xMm, dpi)), dpi),
        yMm: (0, bar_snap_1.dotsToMm)(Math.round((0, bar_snap_1.mmToDots)(yMm, dpi)), dpi),
    };
}
function cellTransform(spec, origin, dpi) {
    const cell = cellSize(spec);
    const onDot = (mm) => (0, bar_snap_1.dotsToMm)(Math.round((0, bar_snap_1.mmToDots)(mm, dpi)), dpi);
    switch (spec.rotate) {
        case 90:
            return { translateXMm: onDot(origin.xMm + cell.widthMm), translateYMm: origin.yMm, rotate: 90 };
        case 180:
            return {
                translateXMm: onDot(origin.xMm + cell.widthMm),
                translateYMm: onDot(origin.yMm + cell.heightMm),
                rotate: 180,
            };
        case 270:
            return { translateXMm: origin.xMm, translateYMm: onDot(origin.yMm + cell.heightMm), rotate: 270 };
        default:
            return { translateXMm: origin.xMm, translateYMm: origin.yMm, rotate: 0 };
    }
}
function effectiveStartAt(spec, startAt) {
    if (!isSheet(spec)) {
        return 1;
    }
    const requested = Number.isFinite(startAt) ? Math.trunc(startAt) : 1;
    return Math.max(1, Math.min(cellsPerPage(spec), requested));
}
function impose(spec, counts, options) {
    const page = workedOutPage(spec);
    const pageDots = (0, bar_snap_1.pageInWholeDots)(page.widthMm, page.heightMm, options.dpi);
    const perPage = cellsPerPage(spec);
    const startAt = effectiveStartAt(spec, options.startAt);
    const origins = Array.from({ length: perPage }, (_unused, index) => cellOrigin(spec, index, options.dpi));
    const pages = [];
    let current = [];
    let cell = startAt - 1;
    let labelCount = 0;
    counts.forEach((count, rowIndex) => {
        const labels = Math.max(0, Math.trunc(count));
        for (let copyIndex = 0; copyIndex < labels; copyIndex += 1) {
            if (cell >= perPage) {
                pages.push(current);
                current = [];
                cell = 0;
            }
            const origin = origins[cell];
            current.push({ rowIndex, copyIndex, cellIndex: cell, xMm: origin.xMm, yMm: origin.yMm });
            cell += 1;
            labelCount += 1;
        }
    });
    if (current.length > 0) {
        pages.push(current);
    }
    return { page: pageDots, pages, labelCount, startAt };
}
//# sourceMappingURL=label-sheet.js.map