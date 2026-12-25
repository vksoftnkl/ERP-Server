"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ParseBillDto = exports.BillReadLayoutRule = exports.BillReadPagesRule = exports.BR_LIMITS = void 0;
exports.pagesProblem = pagesProblem;
exports.layoutProblem = layoutProblem;
const class_transformer_1 = require("class-transformer");
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
const bill_read_text_1 = require("./bill-read.text");
const bill_read_types_1 = require("./bill-read.types");
exports.BR_LIMITS = { pages: 20, wordsPerPage: 6000, wordsInAll: 30000, wordLength: 200, qrPerPage: 10, qrLength: 4096, pageSize: 100000, layoutColumns: 40, layoutHeadWords: 60, labelLength: 60 };
const isNum = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const onlyKeys = (o, keys) => Object.keys(o).find((k) => !keys.includes(k)) ?? null;
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
function pagesProblem(pages) {
    if (!Array.isArray(pages) || pages.length < 1)
        return 'pages must hold at least one page';
    if (pages.length > exports.BR_LIMITS.pages)
        return `pages: at most ${exports.BR_LIMITS.pages} pages`;
    let total = 0;
    for (let p = 0; p < pages.length; p++) {
        const page = pages[p];
        if (!isObj(page))
            return `pages.${p} must be an object`;
        const extra = onlyKeys(page, ['source', 'width', 'height', 'words', 'qr']);
        if (extra)
            return `pages.${p}.${extra} is not a known key`;
        if (page.source !== 'PDF_TEXT' && page.source !== 'OCR')
            return `pages.${p}.source must be PDF_TEXT or OCR`;
        if (!isNum(page.width, 1, exports.BR_LIMITS.pageSize) || !isNum(page.height, 1, exports.BR_LIMITS.pageSize))
            return `pages.${p}.width / height must be numbers from 1 to ${exports.BR_LIMITS.pageSize}`;
        if (!Array.isArray(page.words))
            return `pages.${p}.words must be a list`;
        if (page.words.length > exports.BR_LIMITS.wordsPerPage)
            return `pages.${p}.words: at most ${exports.BR_LIMITS.wordsPerPage} words on a page`;
        total += page.words.length;
        if (total > exports.BR_LIMITS.wordsInAll)
            return `pages: at most ${exports.BR_LIMITS.wordsInAll} words in all`;
        for (let i = 0; i < page.words.length; i++) {
            const w = page.words[i];
            const at = `pages.${p}.words.${i}`;
            if (!isObj(w))
                return `${at} must be an object`;
            const bad = onlyKeys(w, ['t', 'x', 'y', 'w', 'h', 'c']);
            if (bad)
                return `${at}.${bad} is not a known key`;
            if (typeof w.t !== 'string' || w.t.length > exports.BR_LIMITS.wordLength)
                return `${at}.t must be text of at most ${exports.BR_LIMITS.wordLength} characters`;
            if (!isNum(w.x, -exports.BR_LIMITS.pageSize, exports.BR_LIMITS.pageSize) || !isNum(w.y, -exports.BR_LIMITS.pageSize, exports.BR_LIMITS.pageSize))
                return `${at}.x / y must be numbers`;
            if (!isNum(w.w, 0, exports.BR_LIMITS.pageSize) || !isNum(w.h, 0, exports.BR_LIMITS.pageSize))
                return `${at}.w / h must be numbers, 0 or more`;
            if (!isNum(w.c, 0, 100))
                return `${at}.c must be a number from 0 to 100`;
        }
        if (page.qr !== undefined) {
            if (!Array.isArray(page.qr) || page.qr.length > exports.BR_LIMITS.qrPerPage)
                return `pages.${p}.qr must be a list of at most ${exports.BR_LIMITS.qrPerPage} texts`;
            if (page.qr.some((q) => typeof q !== 'string' || q.length > exports.BR_LIMITS.qrLength))
                return `pages.${p}.qr: each must be text of at most ${exports.BR_LIMITS.qrLength} characters`;
        }
    }
    return null;
}
const MEANINGS = [...bill_read_types_1.BR_LINE_KEYS, 'sl', 'other'];
function layoutProblem(layout) {
    if (!isObj(layout))
        return 'layout must be an object';
    const extra = onlyKeys(layout, ['kind', 'table', 'headWords', 'columns', 'spots']);
    if (extra)
        return `layout.${extra} is not a known key`;
    if (layout.kind !== 'PDF' && layout.kind !== 'SCAN')
        return 'layout.kind must be PDF or SCAN';
    const t = layout.table;
    if (!isObj(t) || onlyKeys(t, ['x0', 'y0', 'x1', 'y1']) || !['x0', 'y0', 'x1', 'y1'].every((k) => isNum(t[k], 0, 1)))
        return 'layout.table must be { x0, y0, x1, y1 } as fractions of the page (0 to 1)';
    if (!Array.isArray(layout.headWords) || layout.headWords.length > exports.BR_LIMITS.layoutHeadWords || layout.headWords.some((w) => typeof w !== 'string' || w.length > exports.BR_LIMITS.labelLength))
        return `layout.headWords must be a list of at most ${exports.BR_LIMITS.layoutHeadWords} words`;
    if (layout.headWords.some((w) => (0, bill_read_text_1.hasControlChars)(w)))
        return 'layout.headWords must be plain text (no control characters)';
    if (!Array.isArray(layout.columns) || layout.columns.length < 1 || layout.columns.length > exports.BR_LIMITS.layoutColumns)
        return `layout.columns must hold 1 to ${exports.BR_LIMITS.layoutColumns} columns`;
    for (let i = 0; i < layout.columns.length; i++) {
        const c = layout.columns[i];
        if (!isObj(c) || onlyKeys(c, ['meaning', 'x0', 'x1']))
            return `layout.columns.${i} must be { meaning, x0, x1 }`;
        if (typeof c.meaning !== 'string' || !MEANINGS.includes(c.meaning))
            return `layout.columns.${i}.meaning must be one of ${MEANINGS.join(', ')}`;
        if (!isNum(c.x0, 0, 1) || !isNum(c.x1, 0, 1) || c.x1 <= c.x0)
            return `layout.columns.${i}: x0 and x1 must be fractions of the page width, x0 before x1`;
    }
    if (layout.spots !== undefined) {
        if (!isObj(layout.spots))
            return 'layout.spots must be an object';
        const bad = onlyKeys(layout.spots, ['billNo', 'billDate', 'total']);
        if (bad)
            return `layout.spots.${bad} is not a known key`;
        for (const k of ['billNo', 'billDate', 'total']) {
            const s = layout.spots[k];
            if (s === undefined || s === null)
                continue;
            if (!isObj(s) || onlyKeys(s, ['label', 'x', 'y', 'w', 'h']))
                return `layout.spots.${k} must be { label, x, y, w, h }`;
            if (typeof s.label !== 'string' || s.label.length > exports.BR_LIMITS.labelLength)
                return `layout.spots.${k}.label must be text of at most ${exports.BR_LIMITS.labelLength} characters`;
            if ((0, bill_read_text_1.hasControlChars)(s.label))
                return `layout.spots.${k}.label must be plain text (no control characters)`;
            if (!['x', 'y', 'w', 'h'].every((n) => isNum(s[n], 0, 1)))
                return `layout.spots.${k}: x, y, w, h must be fractions of the page (0 to 1)`;
        }
    }
    return null;
}
let BillReadPagesRule = class BillReadPagesRule {
    validate(value) { return pagesProblem(value) === null; }
    defaultMessage(args) { return pagesProblem(args.value) ?? 'pages is not valid'; }
};
exports.BillReadPagesRule = BillReadPagesRule;
exports.BillReadPagesRule = BillReadPagesRule = __decorate([
    (0, class_validator_1.ValidatorConstraint)({ name: 'billReadPages', async: false })
], BillReadPagesRule);
let BillReadLayoutRule = class BillReadLayoutRule {
    validate(value) { return layoutProblem(value) === null; }
    defaultMessage(args) { return layoutProblem(args.value) ?? 'layout is not valid'; }
};
exports.BillReadLayoutRule = BillReadLayoutRule;
exports.BillReadLayoutRule = BillReadLayoutRule = __decorate([
    (0, class_validator_1.ValidatorConstraint)({ name: 'billReadLayout', async: false })
], BillReadLayoutRule);
const WORD_SCHEMA = { type: 'object', required: ['t', 'x', 'y', 'w', 'h', 'c'], properties: { t: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' }, c: { type: 'number', minimum: 0, maximum: 100 } } };
class ParseBillDto {
    companyId;
    branchId;
    accYear;
    supplierId;
    layout;
    fileSha256;
    pages;
}
exports.ParseBillDto = ParseBillDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ParseBillDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ParseBillDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The accounting year of the entry being made (2026-2027): the duplicate-bill test looks in it, as the save does.', example: '2026-2027' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    (0, class_validator_1.Matches)(/^[^\u0000-\u001f\u007f]*$/, { message: 'accYear must be plain text' }),
    __metadata("design:type", String)
], ParseBillDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The supplier picked by hand. Omit = found by the GSTIN printed on the bill (or in its e-invoice QR).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ParseBillDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Teach screen: a layout to try that is not saved yet. { kind PDF | SCAN, table { x0, y0, x1, y1 }, headWords [], columns [ { meaning, x0, x1 } ], spots { billNo, billDate, total: { label, x, y, w, h } } }: every x / y a fraction of the page.',
        type: 'object', additionalProperties: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Type)(() => Object),
    (0, class_validator_1.Validate)(BillReadLayoutRule),
    __metadata("design:type", Object)
], ParseBillDto.prototype, "layout", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'SHA-256 of the bill file: 64 lower-case hex digits. Not used by the parse; the post logs it (billRead.fileSha256).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^[0-9a-f]{64}$/, { message: 'fileSha256 must be 64 lower-case hex digits' }),
    __metadata("design:type", String)
], ParseBillDto.prototype, "fileSha256", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: `The bill as words with their boxes, page by page (page units, origin top-left; c = confidence 0..100; qr = the texts of the QR codes on the page). At most ${exports.BR_LIMITS.pages} pages, ${exports.BR_LIMITS.wordsPerPage} words a page, ${exports.BR_LIMITS.wordsInAll} in all, ${exports.BR_LIMITS.wordLength} characters a word.`,
        type: 'array', items: { type: 'object', required: ['source', 'width', 'height', 'words'],
            properties: { source: { type: 'string', enum: ['PDF_TEXT', 'OCR'] }, width: { type: 'number' }, height: { type: 'number' }, words: { type: 'array', items: WORD_SCHEMA }, qr: { type: 'array', items: { type: 'string' } } } } }),
    (0, class_transformer_1.Type)(() => Object),
    (0, class_validator_1.Validate)(BillReadPagesRule),
    __metadata("design:type", Array)
], ParseBillDto.prototype, "pages", void 0);
//# sourceMappingURL=bill-read.dto.js.map