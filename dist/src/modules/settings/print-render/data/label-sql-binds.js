"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LABEL_LINE_PROMPTS = exports.LABEL_BIND_NAMES = void 0;
exports.labelBindValues = labelBindValues;
exports.labelLineAnswers = labelLineAnswers;
exports.labelLineCode = labelLineCode;
exports.LABEL_BIND_NAMES = ['item_id', 'unit_id', 'lot_id', 'batch_no', 'labels'];
exports.LABEL_LINE_PROMPTS = ['code', 'copies', 'price_level'];
const text = (value) => {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed === '' ? null : trimmed;
    }
    if (typeof value === 'number' && Number.isFinite(value)) {
        return String(value);
    }
    return null;
};
function labelBindValues(binds, labels) {
    return {
        item_id: binds?.itemId ?? null,
        unit_id: binds?.unitId ?? null,
        lot_id: binds?.lotId ?? null,
        batch_no: text(binds?.batchNo) ?? null,
        labels: labels ?? null,
    };
}
function labelLineAnswers(declared, row, binds) {
    const answers = {};
    if (declared.has('code')) {
        answers.code = text(row.barcode) ?? text(row.item_code);
    }
    if (declared.has('copies')) {
        answers.copies = 1;
    }
    if (declared.has('price_level') && binds?.priceLevel !== null && binds?.priceLevel !== undefined) {
        answers.price_level = binds.priceLevel;
    }
    return answers;
}
function labelLineCode(row) {
    return text(row.barcode) ?? text(row.item_code);
}
//# sourceMappingURL=label-sql-binds.js.map