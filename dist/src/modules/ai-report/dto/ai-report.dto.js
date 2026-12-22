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
exports.AiCatalogueQueryDto = exports.AiReportDeleteDto = exports.AiReportRenameDto = exports.AiReportRunDto = exports.AiReportSaveDto = exports.AiListQueryDto = exports.AiAskIdDto = exports.AiAskGetQueryDto = exports.AiAskDto = exports.AiStatusQueryDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../common/dto/dtoDecorators");
const ai_report_constants_1 = require("../ai-report.constants");
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const CONTROL_CHARS_BUT_LINE_BREAKS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const NoControlChars = (allowLineBreaks = false) => (0, class_validator_1.ValidateBy)({
    name: 'noControlChars',
    validator: {
        validate: (value) => typeof value !== 'string' ||
            !(allowLineBreaks ? CONTROL_CHARS_BUT_LINE_BREAKS : CONTROL_CHARS).test(value),
        defaultMessage: () => '$property must not hold control characters',
    },
});
const COMPANY = "The login's working company (403 AUTH_COMPANY_NOT_ALLOWED otherwise).";
const BRANCH = 'The login branch: a live branch of the company (403 AUTH_BRANCH_NOT_ALLOWED otherwise).';
class AiStatusQueryDto {
    companyId;
    branchId;
}
exports.AiStatusQueryDto = AiStatusQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiStatusQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: BRANCH }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiStatusQueryDto.prototype, "branchId", void 0);
class AiAskDto {
    companyId;
    branchId;
    question;
    followUpOf;
}
exports.AiAskDto = AiAskDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiAskDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: BRANCH }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiAskDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        maxLength: 500,
        example: "Today's sales by branch",
        description: 'The question in plain words (English, Tanglish, Tamil). Trimmed; inner runs of spaces become one. ' +
            '400 AIR_QUESTION_EMPTY (empty or spaces), AIR_QUESTION_TOO_LONG (over 500 letters), ' +
            'VALIDATION_NO_CONTROL_CHARS.',
    }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(5000),
    NoControlChars(true),
    __metadata("design:type", String)
], AiAskDto.prototype, "question", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: "A follow-up: the askId of the answer this question follows (one of the login's own; its thread's last " +
            '3 steps go to the AI with it). 404 AIR_FOLLOWUP_NOT_FOUND otherwise.',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], AiAskDto.prototype, "followUpOf", void 0);
class AiAskGetQueryDto {
    companyId;
    branchId;
    askId;
}
exports.AiAskGetQueryDto = AiAskGetQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiAskGetQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: BRANCH }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiAskGetQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: "The askId from POST /ai-report/ask (the login's own)." }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiAskGetQueryDto.prototype, "askId", void 0);
class AiAskIdDto {
    companyId;
    branchId;
    askId;
}
exports.AiAskIdDto = AiAskIdDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiAskIdDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: BRANCH }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiAskIdDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: "An askId of the login's own." }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiAskIdDto.prototype, "askId", void 0);
class AiListQueryDto {
    companyId;
    branchId;
    page;
    limit;
    search;
}
exports.AiListQueryDto = AiListQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiListQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'The login branch (checked when sent; the lists do not filter by it).',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], AiListQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 1, default: 1 }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, 100_000),
    __metadata("design:type", Number)
], AiListQueryDto.prototype, "page", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 1, maximum: ai_report_constants_1.AI_LIST_MAX_LIMIT, default: 50 }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, ai_report_constants_1.AI_LIST_MAX_LIMIT),
    __metadata("design:type", Number)
], AiListQueryDto.prototype, "limit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        maxLength: 100,
        description: "Words to find in the grid's search column (236: the question, 237: the name), any order, any case.",
    }),
    (0, dtoDecorators_1.OptionalTrimmedString)(100),
    NoControlChars(),
    __metadata("design:type", String)
], AiListQueryDto.prototype, "search", void 0);
class AiReportSaveDto {
    companyId;
    branchId;
    askId;
    name;
    confirmSameName;
}
exports.AiReportSaveDto = AiReportSaveDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportSaveDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: BRANCH }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportSaveDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: "The answer to save: an askId of the login's own whose outcome is ANSWER (422 AIR_NOT_AN_ANSWER " +
            'otherwise). The SQL, columns and chart are copied from the ask log by the server.',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportSaveDto.prototype, "askId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        maxLength: 80,
        example: 'Daily sales by branch',
        description: '400 AIR_REPORT_NAME_EMPTY / _TOO_LONG.',
    }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    NoControlChars(),
    __metadata("design:type", String)
], AiReportSaveDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'true = save even when a live report of the company already has this name (any case). Without it ' +
            'that answers 409 AIR_REPORT_NAME_TAKEN (params.reportId names the other one).',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], AiReportSaveDto.prototype, "confirmSameName", void 0);
class AiReportRunDto {
    companyId;
    branchId;
    reportId;
}
exports.AiReportRunDto = AiReportRunDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportRunDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: BRANCH }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportRunDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'A saved report of the company (404 AIR_REPORT_NOT_FOUND otherwise).',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportRunDto.prototype, "reportId", void 0);
class AiReportRenameDto {
    companyId;
    branchId;
    reportId;
    name;
    confirmSameName;
}
exports.AiReportRenameDto = AiReportRenameDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportRenameDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: BRANCH + ' Optional here.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], AiReportRenameDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'A saved report of the company (404 AIR_REPORT_NOT_FOUND otherwise).',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportRenameDto.prototype, "reportId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ maxLength: 80, description: '400 AIR_REPORT_NAME_EMPTY / _TOO_LONG.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    NoControlChars(),
    __metadata("design:type", String)
], AiReportRenameDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'As in report/save: true = keep a name another live report has too.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], AiReportRenameDto.prototype, "confirmSameName", void 0);
class AiReportDeleteDto {
    companyId;
    branchId;
    reportId;
}
exports.AiReportDeleteDto = AiReportDeleteDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportDeleteDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: BRANCH + ' Optional here.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], AiReportDeleteDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'A saved report of the company (404 AIR_REPORT_NOT_FOUND otherwise).',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiReportDeleteDto.prototype, "reportId", void 0);
class AiCatalogueQueryDto {
    companyId;
    branchId;
}
exports.AiCatalogueQueryDto = AiCatalogueQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: COMPANY }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], AiCatalogueQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: BRANCH + ' Optional here.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], AiCatalogueQueryDto.prototype, "branchId", void 0);
//# sourceMappingURL=ai-report.dto.js.map