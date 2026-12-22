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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.warningTextsHeader = exports.WARNING_TEXTS_MAX_ENCODED = exports.WARNING_TEXTS_MAX = exports.WARNING_TEXTS_HEADER = exports.StickersController = void 0;
const common_1 = require("@nestjs/common");
const cache_manager_1 = require("@nestjs/cache-manager");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const print_warning_header_1 = require("../../settings/print-render/print-warning-header");
const sticker_request_dto_1 = require("./dto/sticker-request.dto");
const sticker_response_dto_1 = require("./dto/sticker-response.dto");
const sticker_doc_source_service_1 = require("./sticker-doc-source.service");
const sticker_exception_filter_1 = require("./sticker-exception.filter");
const sticker_jobs_service_1 = require("./sticker-jobs.service");
const sticker_lines_service_1 = require("./sticker-lines.service");
const ok = (description, model) => ({
    description,
    schema: {
        properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string' },
            data: { $ref: (0, swagger_1.getSchemaPath)(model) },
        },
    },
});
const JOB_PDF_NOTE = 'Answers application/pdf with X-Sticker-Job-Id, X-Sticker-Job-No, X-Sticker-Acc-Year, ' +
    'X-Sticker-Labels, X-Sticker-Pages, X-Print-Warnings (the count) and, when there is a warning, ' +
    'X-Print-Warning-Texts (standard base64 of the UTF-8 JSON array of the warning strings, at most 20); ' +
    'inspect=true answers JSON instead (the job is still made; data.warnings holds the same strings). ' +
    'The job is SENT; the counter reports PRINTED / FAILED through /jobs/status. Kit phase 1 B2: a ' +
    'PACK_LABEL design gets its legal checks (STICKER_PACK_FIELD_MISSING, STICKER_NETQTY_TOO_SMALL) ' +
    'only on /stickers/preview and the designer /print-render/preview, never on a job print, reprint ' +
    'or resend (user 2026-12-09); the other render warnings stay. E09 / E11 (2026-12-16): a barcode too wide ' +
    'for its box at the design’s bar prints narrower, down to 0.25 mm (2 dots at 203 dpi), without a warning; ' +
    'narrower than that it is refused (STICKER_BARCODE_TOO_WIDE), never printed cut.';
let StickersController = class StickersController {
    lines;
    jobs;
    docs;
    constructor(lines, jobs, docs) {
        this.lines = lines;
        this.jobs = jobs;
        this.docs = docs;
    }
    async fromItems(q) {
        const data = await this.jobs.fromItems(q);
        return { success: true, message: `${data.lines.length} line(s)`, data };
    }
    async fromDoc(q) {
        const data = await this.docs.fromDoc(q);
        return { success: true, message: `${data.lines.length} line(s) of ${data.doc.refno}`, data };
    }
    async docState(q) {
        const data = await this.docs.state(q);
        return { success: true, message: `${data.refno}: ${data.state}`, data };
    }
    async resolve(body) {
        const data = await this.jobs.resolve(body);
        return { success: true, message: `${data.lines.length} line(s)`, data };
    }
    async lots(q) {
        await this.lines.assertRight('view');
        const lots = await this.lines.lots(q);
        return { success: true, message: `${lots.length} lot(s)`, data: { lots } };
    }
    async preview(body, response) {
        const outcome = await this.jobs.preview(body);
        this.sendPdf(response, outcome, 'sticker-preview');
    }
    async print(body, response) {
        return this.answerJob(response, await this.jobs.print(body), body.inspect === true, 'Sticker job printed');
    }
    async status(body) {
        const data = await this.jobs.status(body);
        return { success: true, message: `Job ${data.jobNo} ${data.status.toLowerCase()}`, data };
    }
    async reprint(body, response) {
        return this.answerJob(response, await this.jobs.reprint(body), body.inspect === true, 'Sticker job reprinted');
    }
    async resend(body, response) {
        return this.answerJob(response, await this.jobs.resend(body), body.inspect === true, 'Sticker job sent again');
    }
    async get(q) {
        const data = await this.jobs.get(q);
        return { success: true, message: `Job ${String(data.job.jobNo)}`, data };
    }
    async testPrint(body, response) {
        const outcome = await this.jobs.testPrint(body);
        this.sendPdf(response, outcome, 'test-label');
    }
    answerJob(response, answer, inspect, message) {
        response.setHeader('X-Sticker-Job-Id', answer.inspect.jobId);
        response.setHeader('X-Sticker-Job-No', answer.inspect.jobNo);
        response.setHeader('X-Sticker-Acc-Year', answer.inspect.accYear);
        response.setHeader('X-Sticker-Labels', String(answer.inspect.labels));
        response.setHeader('X-Sticker-Pages', String(answer.inspect.pages));
        if (inspect) {
            response.setHeader('X-Print-Warnings', String(answer.inspect.warnings.length));
            return { success: true, message, data: answer.inspect };
        }
        this.sendPdf(response, answer.outcome, answer.inspect.jobNo);
    }
    sendPdf(response, outcome, stem) {
        const safeStem = stem.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80) || 'stickers';
        response.setHeader('Content-Type', 'application/pdf');
        response.setHeader('Content-Length', String(outcome.bytes.length));
        response.setHeader('Content-Disposition', `inline; filename="${safeStem}.pdf"`);
        response.setHeader('X-Print-Template-Id', outcome.templateId);
        response.setHeader('X-Print-Version-Id', outcome.versionId);
        response.setHeader('X-Print-Rev-No', String(outcome.revNo));
        response.setHeader('X-Print-Pages', String(outcome.pageCount));
        response.setHeader('X-Print-Dpi', String(outcome.printDpi));
        response.setHeader('X-Print-Warnings', String(outcome.warnings.length));
        const texts = (0, print_warning_header_1.warningTextsHeader)(outcome);
        if (texts) {
            response.setHeader(print_warning_header_1.WARNING_TEXTS_HEADER, texts);
        }
        response.setHeader('Cache-Control', 'no-store');
        response.end(outcome.bytes);
    }
};
exports.StickersController = StickersController;
__decorate([
    (0, common_1.Get)('lines/from-items'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'Add items · F3: sticker lines for the items a filter picks',
        description: 'Items of the company (or shared), live, active, not services; stickerOnly (default true) = ticked ' +
            '"Sticker". labelsMode ONE / TYPED (labelsEach) / STOCK (SALEABLE stock here in the Def unit, rounded ' +
            'down, a decimal unit at least 1; no stock → not added, counted in skipped.noStock). More than 500 items → ' +
            'STICKER_TOO_MANY_ITEMS.',
    }),
    (0, swagger_1.ApiOkResponse)(ok('lines, skipped, assignment', sticker_response_dto_1.StickerFromItemsDataDto)),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_PURPOSE_INVALID, STICKER_LABELS_INVALID (TYPED), STICKER_TOO_MANY_ITEMS',
    }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerFromItemsQueryDto]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "fromItems", null);
__decorate([
    (0, common_1.Get)('lines/from-doc'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'Load from a document · Ctrl+O: the sticker lines of a posted purchase bill / shortage receipt / Make',
        description: 'S-P2 §7.1. One line per item + lot of the document (two lines of one item + lot merged, srcLineNos), ' +
            'in the item’s Def unit with the row’s lot: needed (received + free, rounded down, min 1; a decimal ' +
            'unit too: 10 kg → 10), printed (this document’s PRINT jobs, not FAILED), carried (a cancelled bill of the same GRN ' +
            'lines), left; labels = left (0 allowed). A bill made from a GRN reads its GRN rows. stickerOnly ' +
            '(default true) = items ticked Sticker; the others are counted in skipped.notTicked. The same counts as ' +
            'grid 224. Kit phase 1 B2: docType STOCK_CONVERSION = a posted Make — its made lines with Stickers > 0 ' +
            'and a lot (needed = the Stickers column, key D:<scvi_id>:<lotId>), in the line’s OWN unit (scvi_uom_id, ' +
            'the base row: one label per pack — not the Def unit), packed on = the Make’s date, use by = the line’s ' +
            'expiry; doc.rule = MAKE. A Make line with Stickers > 0 counts whatever its item’s Sticker tick, ' +
            'stickerOnly too. A Break → STICKER_DOC_TYPE_INVALID rule=BREAK.',
    }),
    (0, swagger_1.ApiOkResponse)(ok('doc, lines, skipped, assignment', sticker_response_dto_1.StickerFromDocDataDto)),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_DOC_NOT_FOUND' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_PURPOSE_INVALID, STICKER_DOC_TYPE_INVALID (rule=BREAK), ' +
            'STICKER_DOC_OTHER_BRANCH, STICKER_DOC_NOT_POSTED, STICKER_DOC_NOTHING_TICKED',
    }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerFromDocQueryDto]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "fromDoc", null);
__decorate([
    (0, common_1.Get)('docs/state'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'A document’s sticker state: the pill, the question after Post, the cancel sentence',
        description: 'S-P2 §7.2. Any status (C14). needed / printed / carried / left over the items ticked Sticker, state ' +
            'NONE | NOT | PART | DONE (as grid 224), the document’s jobs, the cancelled bills it carries from, and ' +
            'afterPost = "Stickers after post" for this counter (purchase.labels_after_post with the session’s ' +
            'device; ASK when unset). Kit phase 1 B2: a Make (STOCK_CONVERSION) answers rule = MAKE (Qt’s ' +
            'STICKER_DOC_ASK / STICKER_DOC_PRINTED variant; the cancel of a Make reads it too) and counts every ' +
            'made line with Stickers > 0, ticked Sticker or not; a Break → STICKER_DOC_TYPE_INVALID rule=BREAK.',
    }),
    (0, swagger_1.ApiOkResponse)(ok('the document’s sticker state', sticker_response_dto_1.StickerDocStateDataDto)),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_DOC_NOT_FOUND' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_DOC_TYPE_INVALID (rule=BREAK), STICKER_DOC_OTHER_BRANCH',
    }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerDocStateQueryDto]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "docState", null);
__decorate([
    (0, common_1.Post)('lines/resolve'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'Scan / type, and every re-resolve of the list (purpose or price level changed)',
        description: 'Each line names code or itemId (+ unitId, lotId, templateId, labels). Same order and keys back. A bad ' +
            'line answers 200 with its problem (STICKER_CODE_NOT_FOUND, STICKER_ITEM_NOT_FOUND, ' +
            'STICKER_UNIT_NOT_OF_ITEM, STICKER_LOT_NOT_OF_ITEM, STICKER_DESIGN_*, STICKER_LABELS_INVALID, ' +
            'STICKER_BARCODE_TOO_LONG, STICKER_BATCH_TOO_LONG).',
    }),
    (0, swagger_1.ApiOkResponse)(ok('lines, assignment', sticker_response_dto_1.StickerResolveDataDto)),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_PURPOSE_INVALID, STICKER_TOO_MANY_ITEMS (> 500 lines)',
    }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerResolveDto]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "resolve", null);
__decorate([
    (0, common_1.Get)('lots'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'The lot list of a line: lots with SALEABLE stock here, newest first',
        description: 'onHandQty is in the unit asked for.',
    }),
    (0, swagger_1.ApiOkResponse)(ok('lots', sticker_response_dto_1.StickerLotsDataDto)),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_ITEM_NOT_FOUND' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_UNIT_NOT_OF_ITEM',
    }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerLotsQueryDto]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "lots", null);
__decorate([
    (0, common_1.Post)('preview'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'One label of the selected line (the side pane): a PDF, nothing logged',
        description: 'The label as a person reads it, alone on its page, through the same label path as the jobs. ' +
            'printerDpi snaps the bars (else the design’s dpi). A PACK_LABEL design adds its legal checks ' +
            '(STICKER_PACK_FIELD_MISSING, STICKER_NETQTY_TOO_SMALL) to X-Print-Warning-Texts here — the ' +
            'jobs do not (kit phase 1 B2, user 2026-12-09).',
    }),
    (0, swagger_1.ApiProduces)('application/pdf'),
    (0, swagger_1.ApiNotFoundResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_DESIGN_NOT_FOUND, STICKER_ITEM_NOT_FOUND',
    }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_DESIGN_NOT_PUBLISHED, STICKER_DESIGN_NOT_LABEL, STICKER_UNIT_NOT_OF_ITEM, STICKER_LOT_NOT_OF_ITEM, ' +
            'STICKER_BARCODE_TOO_WIDE (params item, value, design, needed, available, dots)',
    }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerPreviewDto, Object]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "preview", null);
__decorate([
    (0, common_1.Post)('jobs/print'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'Print one design group: re-resolve, freeze, number per counter, render',
        description: 'Order: right → branch → purpose → design (live, published, label sheet, the job’s purpose) → ' +
            'printer → counter → every line re-resolved (item / unit / lot, lot required, barcode when the design ' +
            'prints one, labels 1-9,999) → ≤ 5,000 labels → number + render + job + SENT step in one transaction. ' +
            'S-P2: with `source` (one posted document) every line names its srcLineId, its lot and the item’s Def ' +
            'unit, and inside the transaction, under a lock on the document, the labels per item + lot must be ≤ ' +
            'left; the job keeps the source. Without `source` no line may name a srcLineId. ' +
            JOB_PDF_NOTE,
    }),
    (0, swagger_1.ApiProduces)('application/pdf', 'application/json'),
    (0, swagger_1.ApiOkResponse)(ok('inspect=true', sticker_response_dto_1.StickerJobInspectDto)),
    (0, swagger_1.ApiNotFoundResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_DESIGN_NOT_FOUND, STICKER_ITEM_NOT_FOUND, STOCK_DEVICE_NOT_FOUND, STOCK_DEVICE_BLOCKED',
    }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_PURPOSE_INVALID, STICKER_NO_DESIGN, STICKER_DESIGN_NOT_PUBLISHED, ' +
            'STICKER_DESIGN_NOT_LABEL (rule=PURPOSE), STICKER_NO_PRINTER, STICKER_NOTHING_TO_PRINT, STICKER_TOO_MANY_ITEMS, ' +
            'STICKER_UNIT_NOT_OF_ITEM, STICKER_LOT_NOT_OF_ITEM, STICKER_LOT_REQUIRED, STICKER_LINE_NO_BARCODE, ' +
            'STICKER_LABELS_INVALID, STICKER_TOO_MANY_LABELS, STICKER_BARCODE_TOO_LONG, STICKER_BATCH_TOO_LONG; ' +
            'S-P2: STICKER_DOC_TYPE_INVALID (rule=BREAK), STICKER_DOC_OTHER_BRANCH, STICKER_DOC_NOT_POSTED, ' +
            'STICKER_DOC_LINE_NOT_ON_DOC (rule=UNIT; a Make: rule=MAKE_UNIT), STICKER_DOC_OVER_LEFT (rule=LEFT; meta itemId, lotId, needed, ' +
            'printed, carried, left). 404 STICKER_DOC_NOT_FOUND. E09 / E11: STICKER_BARCODE_TOO_WIDE (field barcode, line, ' +
            'params item, value, design, needed, available, dots; meta neededMm, availableMm, moduleDots, designDots, dpi, …): ' +
            'a barcode that does not fit its box and the label even at 0.25 mm bars — no job, no number.',
    }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerPrintDto, Object]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "print", null);
__decorate([
    (0, common_1.Post)('jobs/status'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'The counter that printed reports PRINTED or FAILED (the one status step)',
        description: 'txn_status_log seq 2 (PRINTED / PRINT_FAILED). printerMessage is kept on FAILED.',
    }),
    (0, swagger_1.ApiOkResponse)(ok('jobId, jobNo, status, statusOn', sticker_response_dto_1.StickerJobStatusDataDto)),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_JOB_NOT_FOUND' }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_JOB_STATUS_SET' }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_JOB_OTHER_COUNTER' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerJobStatusDto]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "status", null);
__decorate([
    (0, common_1.Post)('jobs/reprint'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'Reprint lines of a PRINTED job with a reason: a new REPRINT job',
        description: 'A reprint job’s Reprint opens its original. The new lines copy the original’s frozen figures and ' +
            'design revision and point at the original lines. ' +
            JOB_PDF_NOTE,
    }),
    (0, swagger_1.ApiProduces)('application/pdf', 'application/json'),
    (0, swagger_1.ApiOkResponse)(ok('inspect=true', sticker_response_dto_1.StickerJobInspectDto)),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_JOB_NOT_FOUND' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_REASON_REQUIRED, STICKER_REASON_INVALID, STICKER_NOTE_REQUIRED, STICKER_REPRINT_NOT_PRINTED, ' +
            'STICKER_LINE_NOT_ON_JOB, STICKER_LABELS_INVALID, STICKER_NOTHING_TO_PRINT, STICKER_TOO_MANY_LABELS, ' +
            'STICKER_NO_PRINTER, STICKER_BARCODE_TOO_WIDE (line, params as /jobs/print)',
    }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerReprintDto, Object]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "reprint", null);
__decorate([
    (0, common_1.Post)('jobs/resend'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'Send a FAILED job again: a new PRINT job, no reason',
        description: 'Same frozen lines and revision; refused once a resend of it has printed. ' + JOB_PDF_NOTE,
    }),
    (0, swagger_1.ApiProduces)('application/pdf', 'application/json'),
    (0, swagger_1.ApiOkResponse)(ok('inspect=true', sticker_response_dto_1.StickerJobInspectDto)),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_JOB_NOT_FOUND' }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_ALREADY_RESENT' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_RESEND_NOT_FAILED, STICKER_NO_PRINTER, STICKER_BARCODE_TOO_WIDE (line, params as /jobs/print)',
    }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerResendDto, Object]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "resend", null);
__decorate([
    (0, common_1.Get)('jobs/get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'One job: head, frozen lines with Reprinted, and its reprints',
        description: 'The Printed jobs list itself is grid 223. S-P2: job.srcKind (MANUAL | DOCUMENT), srcDocType, ' +
            'srcDocId, srcAccYear, srcRefno; lines[].srcLineId.',
    }),
    (0, swagger_1.ApiOkResponse)(ok('job, lines, reprints', sticker_response_dto_1.StickerJobGetDataDto)),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_JOB_NOT_FOUND' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerJobGetQueryDto]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "get", null);
__decorate([
    (0, common_1.Post)('test-print'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'Print Assignments · Test print: ONE test label in cell 1 of the design’s page',
        description: 'Frame, "TEST · counter · printer", dpi and size, a 1-4 dot bar ladder, Aa 6 / 8 / 10, Tamil, EAN-13 ' +
            '4006381333931. The published revision, else the newest. Not logged. Needs Print on menu 248.',
    }),
    (0, swagger_1.ApiProduces)('application/pdf'),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRINT_ASSIGN_RIGHT_PRINT' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'STICKER_DESIGN_NOT_FOUND' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_DESIGN_NOT_LABEL',
    }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [sticker_request_dto_1.StickerTestPrintDto, Object]),
    __metadata("design:returntype", Promise)
], StickersController.prototype, "testPrint", null);
exports.StickersController = StickersController = __decorate([
    (0, swagger_1.ApiTags)('Sticker Printing'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'STICKER_RIGHT_VIEW / STICKER_RIGHT_PRINT',
    }),
    (0, swagger_1.ApiExtraModels)(sticker_response_dto_1.StickerFromDocDataDto, sticker_response_dto_1.StickerDocStateDataDto, sticker_response_dto_1.StickerFromItemsDataDto, sticker_response_dto_1.StickerResolveDataDto, sticker_response_dto_1.StickerLotsDataDto, sticker_response_dto_1.StickerJobInspectDto, sticker_response_dto_1.StickerJobStatusDataDto, sticker_response_dto_1.StickerJobGetDataDto),
    (0, common_1.Controller)('stickers'),
    (0, common_1.UseFilters)(sticker_exception_filter_1.StickerExceptionFilter),
    __metadata("design:paramtypes", [sticker_lines_service_1.StickerLinesService,
        sticker_jobs_service_1.StickerJobsService,
        sticker_doc_source_service_1.StickerDocSourceService])
], StickersController);
var print_warning_header_2 = require("../../settings/print-render/print-warning-header");
Object.defineProperty(exports, "WARNING_TEXTS_HEADER", { enumerable: true, get: function () { return print_warning_header_2.WARNING_TEXTS_HEADER; } });
Object.defineProperty(exports, "WARNING_TEXTS_MAX", { enumerable: true, get: function () { return print_warning_header_2.WARNING_TEXTS_MAX; } });
Object.defineProperty(exports, "WARNING_TEXTS_MAX_ENCODED", { enumerable: true, get: function () { return print_warning_header_2.WARNING_TEXTS_MAX_ENCODED; } });
Object.defineProperty(exports, "warningTextsHeader", { enumerable: true, get: function () { return print_warning_header_2.warningTextsHeader; } });
//# sourceMappingURL=stickers.controller.js.map