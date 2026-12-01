"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REPRINT_REASONS = exports.LABELS_MODES = exports.LABEL_PURPOSES = exports.LABEL_COST_CODE_SETTING = exports.STICKER_DEFAULT_PRICE_LEVEL = exports.STICKER_CODE_MAX = exports.STICKER_BATCH_MAX = exports.STICKER_BARCODE_MAX = exports.STICKER_MAX_LABELS_PER_JOB = exports.STICKER_MAX_LABELS_PER_LINE = exports.STICKER_MAX_LINES = exports.PRINT_ASSIGNMENTS_MENU_ID = exports.STICKER_MENU_ID = void 0;
exports.asLabelPurpose = asLabelPurpose;
exports.asReprintReason = asReprintReason;
exports.reasonText = reasonText;
exports.cipherCode = cipherCode;
exports.labelsFromStock = labelsFromStock;
exports.pickLot = pickLot;
exports.sizeKey = sizeKey;
exports.sizeText = sizeText;
exports.jobRefno = jobRefno;
exports.istDateTimeText = istDateTimeText;
exports.isoDay = isoDay;
exports.dmyText = dmyText;
exports.dayToDate = dayToDate;
exports.money = money;
exports.money2 = money2;
exports.savingOf = savingOf;
exports.bodyHasBarcode = bodyHasBarcode;
const client_1 = require("@prisma/client");
exports.STICKER_MENU_ID = 32;
exports.PRINT_ASSIGNMENTS_MENU_ID = 248;
exports.STICKER_MAX_LINES = 500;
exports.STICKER_MAX_LABELS_PER_LINE = 9_999;
exports.STICKER_MAX_LABELS_PER_JOB = 5_000;
exports.STICKER_BARCODE_MAX = 50;
exports.STICKER_BATCH_MAX = 60;
exports.STICKER_CODE_MAX = 12;
exports.STICKER_DEFAULT_PRICE_LEVEL = 2;
exports.LABEL_COST_CODE_SETTING = 'inventory.label_cost_code';
exports.LABEL_PURPOSES = ['ITEM_LABEL', 'PACK_LABEL', 'SHELF_LABEL'];
function asLabelPurpose(code) {
    const upper = (code ?? '').trim().toUpperCase();
    return exports.LABEL_PURPOSES.includes(upper) ? upper : null;
}
exports.LABELS_MODES = ['ONE', 'TYPED', 'STOCK'];
exports.REPRINT_REASONS = {
    JAMMED: 'Labels jammed / spoiled',
    ROLL_OUT: 'Roll ran out in the middle',
    TORN: 'Label torn / fell off',
    OTHER: 'Other',
};
function asReprintReason(code) {
    const upper = (code ?? '').trim().toUpperCase();
    return Object.prototype.hasOwnProperty.call(exports.REPRINT_REASONS, upper)
        ? upper
        : null;
}
function reasonText(code, note) {
    const reason = asReprintReason(code);
    if (!reason) {
        return null;
    }
    const words = exports.REPRINT_REASONS[reason];
    const typed = note?.trim();
    return typed ? `${words}: ${typed}` : words;
}
function cipherCode(amount, letters) {
    const cipher = (letters ?? '').trim().toUpperCase();
    if (!/^[A-Z]{10}$/.test(cipher) || new Set(cipher).size !== 10) {
        return null;
    }
    if (amount === null || amount === undefined || amount === '') {
        return null;
    }
    let whole;
    try {
        whole = new client_1.Prisma.Decimal(amount).toDecimalPlaces(0, client_1.Prisma.Decimal.ROUND_HALF_UP);
    }
    catch {
        return null;
    }
    if (whole.isNegative()) {
        return null;
    }
    const code = whole
        .toFixed(0)
        .split('')
        .map((digit) => cipher[digit.charCodeAt(0) - 48])
        .join('');
    return code.length > 0 && code.length <= exports.STICKER_CODE_MAX ? code : null;
}
function labelsFromStock(stockInUnit, unitHasDecimals) {
    if (stockInUnit === null || stockInUnit === undefined) {
        return 0;
    }
    const stock = new client_1.Prisma.Decimal(stockInUnit);
    if (!stock.greaterThan(0)) {
        return 0;
    }
    if (unitHasDecimals) {
        return 1;
    }
    const whole = stock.floor().toNumber();
    return Math.min(exports.STICKER_MAX_LABELS_PER_LINE, Math.max(0, whole));
}
function pickLot(lots) {
    if (lots.length === 0) {
        return { lotId: null, lotRequired: false };
    }
    const mrps = new Set(lots.map((lot) => (lot.mrp === null ? '' : lot.mrp.toFixed(2))));
    if (mrps.size <= 1) {
        return { lotId: lots[0].lotId, lotRequired: false };
    }
    return { lotId: null, lotRequired: true };
}
const trimNumber = (value) => {
    const fixed = value.toFixed(2);
    return fixed.replace(/\.?0+$/, '');
};
function sizeKey(widthMm, heightMm, across) {
    return `${trimNumber(widthMm)}x${trimNumber(heightMm)}x${across}`;
}
function sizeText(widthMm, heightMm, across) {
    return `${trimNumber(widthMm)} × ${trimNumber(heightMm)} mm · ${across} across`;
}
function jobRefno(deviceCode, slno) {
    return `${deviceCode.trim()}-${slno.toString().padStart(6, '0')}`;
}
const IST_OFFSET_MS = 330 * 60 * 1000;
function istDateTimeText(value) {
    if (!value) {
        return null;
    }
    const ist = new Date(value.getTime() + IST_OFFSET_MS);
    const pad = (n) => n.toString().padStart(2, '0');
    const hours = ist.getUTCHours();
    const twelve = hours % 12 === 0 ? 12 : hours % 12;
    return (`${pad(ist.getUTCDate())}/${pad(ist.getUTCMonth() + 1)}/${ist.getUTCFullYear()} ` +
        `${pad(twelve)}:${pad(ist.getUTCMinutes())} ${hours < 12 ? 'AM' : 'PM'}`);
}
function isoDay(value) {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    return typeof value === 'string' ? value.slice(0, 10) : value.toISOString().slice(0, 10);
}
function dmyText(value) {
    const day = isoDay(value);
    return day && /^\d{4}-\d{2}-\d{2}$/.test(day)
        ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`
        : null;
}
function dayToDate(day) {
    return day ? new Date(`${day}T00:00:00.000Z`) : null;
}
function money(value) {
    return value === null || value === undefined ? null : Number(value.toFixed(2));
}
function money2(value) {
    return value === null || value === undefined
        ? null
        : value.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
function savingOf(mrp, price) {
    if (!mrp || !price) {
        return null;
    }
    const saving = mrp.minus(price);
    return saving.greaterThan(0) ? saving : null;
}
function bodyHasBarcode(body) {
    if (!body) {
        return false;
    }
    try {
        const parsed = JSON.parse(body);
        return (parsed.bands ?? []).some((band) => (band?.elements ?? []).some((element) => element?.kind === 'BARCODE'));
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=sticker.rules.js.map