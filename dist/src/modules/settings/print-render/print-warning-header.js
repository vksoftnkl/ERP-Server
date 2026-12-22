"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WARNING_TEXTS_MAX_ENCODED = exports.WARNING_TEXTS_MAX = exports.WARNING_TEXTS_HEADER = void 0;
exports.warningTextsHeader = warningTextsHeader;
exports.WARNING_TEXTS_HEADER = 'X-Print-Warning-Texts';
exports.WARNING_TEXTS_MAX = 20;
exports.WARNING_TEXTS_MAX_ENCODED = 2048;
const encodeTexts = (texts) => Buffer.from(JSON.stringify(texts), 'utf8').toString('base64');
function warningTextsHeader(outcome) {
    if (outcome.warnings.length === 0) {
        return null;
    }
    let texts = outcome.warnings.slice(0, exports.WARNING_TEXTS_MAX).map((warning) => warning.message);
    let encoded = encodeTexts(texts);
    while (encoded.length > exports.WARNING_TEXTS_MAX_ENCODED && texts.length > 1) {
        texts = texts.slice(0, -1);
        encoded = encodeTexts(texts);
    }
    if (encoded.length <= exports.WARNING_TEXTS_MAX_ENCODED) {
        return encoded;
    }
    const chars = [...texts[0]];
    let low = 0;
    let high = chars.length;
    while (low < high) {
        const middle = Math.ceil((low + high) / 2);
        if (encodeTexts([`${chars.slice(0, middle).join('')}…`]).length <= exports.WARNING_TEXTS_MAX_ENCODED) {
            low = middle;
        }
        else {
            high = middle - 1;
        }
    }
    return encodeTexts([`${chars.slice(0, low).join('')}…`]);
}
//# sourceMappingURL=print-warning-header.js.map