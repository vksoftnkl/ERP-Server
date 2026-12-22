"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cellShown = cellShown;
exports.isBlankCell = isBlankCell;
exports.readText = readText;
exports.readDigits = readDigits;
exports.readUpper = readUpper;
exports.readYesNo = readYesNo;
exports.readInt = readInt;
exports.readDecimal = readDecimal;
exports.readDate = readDate;
exports.dmyOf = dmyOf;
const client_1 = require("@prisma/client");
const BLANK = { kind: 'BLANK' };
const ok = (value) => ({ kind: 'OK', value });
const invalid = (raw) => ({ kind: 'INVALID', shown: cellShown(raw) });
const pad2 = (n) => String(n).padStart(2, '0');
function cellShown(raw) {
    if (raw === null || raw === undefined) {
        return '';
    }
    if (raw instanceof Date) {
        return Number.isNaN(raw.getTime())
            ? ''
            : `${pad2(raw.getUTCDate())}/${pad2(raw.getUTCMonth() + 1)}/${raw.getUTCFullYear()}`;
    }
    if (typeof raw === 'number') {
        return Number.isInteger(raw) && Math.abs(raw) < 1e21 ? raw.toFixed(0) : String(raw);
    }
    if (typeof raw === 'boolean') {
        return raw ? 'Yes' : 'No';
    }
    return String(raw).trim();
}
function isBlankCell(raw) {
    return cellShown(raw) === '';
}
function readText(raw, options = {}) {
    const shown = cellShown(raw);
    if (!shown) {
        return BLANK;
    }
    return ok(options.collapse ? shown.replace(/\s+/g, ' ') : shown);
}
function readDigits(raw) {
    if (typeof raw === 'number') {
        return Number.isInteger(raw) && raw >= 0 && raw < 1e21 ? ok(raw.toFixed(0)) : invalid(raw);
    }
    const shown = cellShown(raw);
    if (!shown) {
        return BLANK;
    }
    const digits = shown.replace(/[\s\-()+]/g, '');
    return /^\d+$/.test(digits) ? ok(digits) : invalid(raw);
}
function readUpper(raw) {
    const shown = cellShown(raw);
    if (!shown) {
        return BLANK;
    }
    return ok(shown.replace(/\s+/g, '').toUpperCase());
}
const YES = new Set(['yes', 'y', 'true', '1']);
const NO = new Set(['no', 'n', 'false', '0']);
function readYesNo(raw) {
    if (typeof raw === 'boolean') {
        return ok(raw);
    }
    const shown = cellShown(raw).toLowerCase();
    if (!shown) {
        return BLANK;
    }
    if (YES.has(shown)) {
        return ok(true);
    }
    if (NO.has(shown)) {
        return ok(false);
    }
    return invalid(raw);
}
function readInt(raw) {
    if (typeof raw === 'number') {
        return Number.isInteger(raw) && raw >= 0 && raw <= 2_147_483_647 ? ok(raw) : invalid(raw);
    }
    const shown = cellShown(raw).replace(/,/g, '');
    if (!shown) {
        return BLANK;
    }
    if (!/^\d+$/.test(shown)) {
        return invalid(raw);
    }
    const value = Number.parseInt(shown, 10);
    return value <= 2_147_483_647 ? ok(value) : invalid(raw);
}
function readDecimal(raw) {
    let text;
    if (typeof raw === 'number') {
        if (!Number.isFinite(raw)) {
            return invalid(raw);
        }
        text = String(raw);
    }
    else {
        text = cellShown(raw).replace(/,/g, '');
        if (!text) {
            return BLANK;
        }
    }
    if (!/^\d+(\.\d+)?$|^\.\d+$/.test(text)) {
        return invalid(raw);
    }
    return ok(new client_1.Prisma.Decimal(text).toDecimalPlaces(2).toFixed(2));
}
const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;
function isoOf(year, month, day) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (year < 1900 ||
        year > 9999 ||
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day) {
        return null;
    }
    return `${year}-${pad2(month)}-${pad2(day)}`;
}
function readDate(raw) {
    if (raw instanceof Date) {
        if (Number.isNaN(raw.getTime())) {
            return invalid(raw);
        }
        const iso = isoOf(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate());
        return iso ? ok(iso) : invalid(raw);
    }
    if (typeof raw === 'number') {
        if (!Number.isInteger(raw) || raw < 1 || raw > 2_958_465) {
            return invalid(raw);
        }
        const date = new Date(EXCEL_EPOCH_MS + raw * MS_PER_DAY);
        const iso = isoOf(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
        return iso ? ok(iso) : invalid(raw);
    }
    const shown = cellShown(raw);
    if (!shown) {
        return BLANK;
    }
    let match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(shown);
    if (match) {
        const iso = isoOf(Number(match[3]), Number(match[2]), Number(match[1]));
        return iso ? ok(iso) : invalid(raw);
    }
    match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(shown);
    if (match) {
        const iso = isoOf(Number(match[1]), Number(match[2]), Number(match[3]));
        return iso ? ok(iso) : invalid(raw);
    }
    return invalid(raw);
}
function dmyOf(iso) {
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
}
//# sourceMappingURL=import-cells.js.map