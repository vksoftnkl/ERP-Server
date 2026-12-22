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
exports.BugCheckLastRunSuccessDto = exports.BugCheckLastRunDto = exports.BugCheckRunSuccessDto = exports.BugCheckRunDto = exports.BugLogRowSuccessDto = exports.BugLogRowDto = exports.BugLogExportSuccessDto = exports.BugLogExportDataDto = exports.BugLogExportColumnDto = exports.BugLogListSuccessDto = exports.BugLogListDataDto = exports.BugLogListMetaDto = exports.BugLogCountsDto = exports.BugLogCloseDto = exports.BugLogIdParamDto = exports.BugLogListQueryDto = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../common/dto/dtoDecorators");
const DtoTransforms_1 = require("../../../common/dto/DtoTransforms");
const bug_log_constants_1 = require("../bug-log.constants");
const OptionalUpperIn = (values) => (0, common_1.applyDecorators)((0, class_validator_1.IsOptional)(), (0, class_transformer_1.Transform)(({ value }) => (0, DtoTransforms_1.toOptionalTrimmedString)(value)?.toUpperCase()), (0, class_validator_1.IsIn)([...values]));
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const CONTROL_CHARS_BUT_LINE_BREAKS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const NoControlChars = (allowLineBreaks = false) => (0, class_validator_1.ValidateBy)({
    name: 'noControlChars',
    validator: {
        validate: (value) => typeof value !== 'string' || !(allowLineBreaks ? CONTROL_CHARS_BUT_LINE_BREAKS : CONTROL_CHARS).test(value),
        defaultMessage: () => '$property must not hold control characters',
    },
});
const OptionalIsoDay = () => (0, common_1.applyDecorators)((0, class_validator_1.IsOptional)(), (0, class_transformer_1.Transform)(({ value }) => (0, DtoTransforms_1.toOptionalTrimmedString)(value)), (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}$/, { message: '$property must be YYYY-MM-DD' }), (0, class_validator_1.IsISO8601)({ strict: true, strictSeparator: true }, { message: '$property must be a real day (YYYY-MM-DD)' }));
class BugLogListQueryDto {
    companyId;
    branchId;
    fromDate;
    toDate;
    kind;
    status;
    search;
    page;
    limit;
}
exports.BugLogListQueryDto = BugLogListQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: "The login's working company (403 AUTH_COMPANY_NOT_ALLOWED otherwise). Rows of this company and rows with no company are listed." }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], BugLogListQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: "'' / absent = all branches; a branch also lists the rows with no branch. A live branch of the company (403 AUTH_BRANCH_NOT_ALLOWED)." }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], BugLogListQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '2026-04-01', description: "IST day; a row is listed when it was seen on or after it (last seen ≥ from). '' = no bound." }),
    OptionalIsoDay(),
    __metadata("design:type", String)
], BugLogListQueryDto.prototype, "fromDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '2026-12-13', description: "IST day; a row is listed when it was first seen on or before it. '' = no bound." }),
    OptionalIsoDay(),
    __metadata("design:type", String)
], BugLogListQueryDto.prototype, "toDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: bug_log_constants_1.BUG_KINDS, description: "'' / absent = all kinds." }),
    OptionalUpperIn(bug_log_constants_1.BUG_KINDS),
    __metadata("design:type", String)
], BugLogListQueryDto.prototype, "kind", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: bug_log_constants_1.BUG_STATUSES, description: "OPEN (not fixed), CLOSED (fixed); '' / absent = both." }),
    OptionalUpperIn(bug_log_constants_1.BUG_STATUSES),
    __metadata("design:type", String)
], BugLogListQueryDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 100, description: 'Code, message, document no, route or user (contains, any case).' }),
    (0, dtoDecorators_1.OptionalTrimmedString)(100),
    NoControlChars(),
    __metadata("design:type", String)
], BugLogListQueryDto.prototype, "search", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 1, maximum: bug_log_constants_1.BUG_LIST_MAX_PAGE, default: 1, description: 'GET /bug-log only (the export reads every row).' }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, bug_log_constants_1.BUG_LIST_MAX_PAGE),
    __metadata("design:type", Number)
], BugLogListQueryDto.prototype, "page", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 1, maximum: bug_log_constants_1.BUG_LIST_MAX_LIMIT, default: 100, description: 'GET /bug-log only.' }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, bug_log_constants_1.BUG_LIST_MAX_LIMIT),
    __metadata("design:type", Number)
], BugLogListQueryDto.prototype, "limit", void 0);
class BugLogIdParamDto {
    id;
}
exports.BugLogIdParamDto = BugLogIdParamDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'bl_id (a row) or bcr_id (a run).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], BugLogIdParamDto.prototype, "id", void 0);
class BugLogCloseDto {
    note;
}
exports.BugLogCloseDto = BugLogCloseDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: bug_log_constants_1.BUG_COL.closeNote, description: 'What was done (bl_close_note). Optional.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(bug_log_constants_1.BUG_COL.closeNote),
    NoControlChars(true),
    __metadata("design:type", String)
], BugLogCloseDto.prototype, "note", void 0);
class BugLogCountsDto {
    rows;
    open;
    fixed;
    errors;
    checks;
    broken;
}
exports.BugLogCountsDto = BugLogCountsDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Rows the filters match.' }),
    __metadata("design:type", Number)
], BugLogCountsDto.prototype, "rows", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Of those, not fixed.' }),
    __metadata("design:type", Number)
], BugLogCountsDto.prototype, "open", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Of those, fixed / closed.' }),
    __metadata("design:type", Number)
], BugLogCountsDto.prototype, "fixed", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Of those, kind ERROR.' }),
    __metadata("design:type", Number)
], BugLogCountsDto.prototype, "errors", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Of those, kind CHECK.' }),
    __metadata("design:type", Number)
], BugLogCountsDto.prototype, "checks", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Of those, kind CHECK_BROKEN.' }),
    __metadata("design:type", Number)
], BugLogCountsDto.prototype, "broken", void 0);
class BugLogListMetaDto {
    page;
    limit;
    total;
}
exports.BugLogListMetaDto = BugLogListMetaDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugLogListMetaDto.prototype, "page", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugLogListMetaDto.prototype, "limit", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugLogListMetaDto.prototype, "total", void 0);
class BugLogListDataDto {
    items;
    meta;
    counts;
}
exports.BugLogListDataDto = BugLogListDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'Grid 235 rows, its own column names: bl_id, row_rank, found_on, kind, code, doc_text, message, branch_name, ' +
            'user_name, times_seen, last_seen_on, severity, status_text (Open / Fixed), closed_on, closed_by_name, close_note, ' +
            'doc_type, doc_id, doc_acc_year, doc_no, route, menu_id, app_version, source, branch_id, user_id. Times are IST ' +
            "'DD-MM-YYYY hh:mm AM' text. Open rows first, newest last-seen first.",
        type: 'array',
        items: { type: 'object', additionalProperties: true },
    }),
    __metadata("design:type", Array)
], BugLogListDataDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: BugLogListMetaDto }),
    __metadata("design:type", BugLogListMetaDto)
], BugLogListDataDto.prototype, "meta", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: BugLogCountsDto }),
    __metadata("design:type", BugLogCountsDto)
], BugLogListDataDto.prototype, "counts", void 0);
class BugLogListSuccessDto {
    success;
    message;
    data;
}
exports.BugLogListSuccessDto = BugLogListSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], BugLogListSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugLogListSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: BugLogListDataDto }),
    __metadata("design:type", BugLogListDataDto)
], BugLogListSuccessDto.prototype, "data", void 0);
class BugLogExportColumnDto {
    field;
    header;
    width;
    align;
    dataType;
}
exports.BugLogExportColumnDto = BugLogExportColumnDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'found_on' }),
    __metadata("design:type", String)
], BugLogExportColumnDto.prototype, "field", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Found on' }),
    __metadata("design:type", String)
], BugLogExportColumnDto.prototype, "header", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 10 }),
    __metadata("design:type", Number)
], BugLogExportColumnDto.prototype, "width", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Left' }),
    __metadata("design:type", String)
], BugLogExportColumnDto.prototype, "align", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Text' }),
    __metadata("design:type", String)
], BugLogExportColumnDto.prototype, "dataType", void 0);
class BugLogExportDataDto {
    columns;
    items;
    totalRows;
    truncated;
    counts;
}
exports.BugLogExportDataDto = BugLogExportDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        type: [BugLogExportColumnDto],
        description: "The sheet's headings in order: grid 235's visible columns plus Status, Fixed on, Fixed by, Fix note (after Seen).",
    }),
    __metadata("design:type", Array)
], BugLogExportDataDto.prototype, "columns", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: 'array', items: { type: 'object', additionalProperties: true }, description: 'Every grid 235 row of the filters (all columns), up to 20,000.' }),
    __metadata("design:type", Array)
], BugLogExportDataDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugLogExportDataDto.prototype, "totalRows", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'true when more than 20,000 rows matched: only the first 20,000 are here.' }),
    __metadata("design:type", Boolean)
], BugLogExportDataDto.prototype, "truncated", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: BugLogCountsDto }),
    __metadata("design:type", BugLogCountsDto)
], BugLogExportDataDto.prototype, "counts", void 0);
class BugLogExportSuccessDto {
    success;
    message;
    data;
}
exports.BugLogExportSuccessDto = BugLogExportSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], BugLogExportSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugLogExportSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: BugLogExportDataDto }),
    __metadata("design:type", BugLogExportDataDto)
], BugLogExportSuccessDto.prototype, "data", void 0);
class BugLogRowDto {
    blId;
    kind;
    severity;
    code;
    message;
    status;
    menuId;
    route;
    docType;
    docId;
    docAccYear;
    docNo;
    companyId;
    branchId;
    branchName;
    userId;
    userName;
    deviceId;
    appVersion;
    source;
    details;
    timesSeen;
    firstSeenOn;
    firstSeenOnText;
    lastSeenOn;
    lastSeenOnText;
    closedOn;
    closedOnText;
    closedBy;
    closedByName;
    closeNote;
}
exports.BugLogRowDto = BugLogRowDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "blId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: bug_log_constants_1.BUG_KINDS }),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "kind", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['BUG', 'WARN'] }),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "severity", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'G2' }),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: bug_log_constants_1.BUG_STATUSES }),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: Number, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "menuId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, example: 'POST purchase/grns/save' }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "route", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, example: 'VOUCHER' }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "docType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "docId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, example: '2026-2027' }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "docAccYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, example: 'rct00148' }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "docNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "branchName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "userId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "userName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "deviceId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "appVersion", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The server that wrote the row (bl_source).' }),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "source", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'object',
        additionalProperties: true,
        nullable: true,
        description: 'ERROR: { status, method, url, route, params, query, body, error{name, message, code, meta}, stack, client, ip } (secrets removed). CHECK: the rule\'s detail. CHECK_BROKEN: { error }. For "Copy details".',
    }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "details", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugLogRowDto.prototype, "timesSeen", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'ISO instant.' }),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "firstSeenOn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: "IST 'DD-MM-YYYY hh:mm AM'." }),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "firstSeenOnText", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "lastSeenOn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugLogRowDto.prototype, "lastSeenOnText", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "closedOn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "closedOnText", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "closedBy", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "closedByName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugLogRowDto.prototype, "closeNote", void 0);
class BugLogRowSuccessDto {
    success;
    message;
    data;
}
exports.BugLogRowSuccessDto = BugLogRowSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], BugLogRowSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugLogRowSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: BugLogRowDto }),
    __metadata("design:type", BugLogRowDto)
], BugLogRowSuccessDto.prototype, "data", void 0);
class BugCheckRunDto {
    runId;
    trigger;
    status;
    userId;
    userName;
    since;
    startedOn;
    startedOnText;
    endedOn;
    endedOnText;
    durationMs;
    rulesTotal;
    rulesDone;
    rulesBroken;
    hitsNew;
    hitsClosed;
    error;
}
exports.BugCheckRunDto = BugCheckRunDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugCheckRunDto.prototype, "runId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['NIGHTLY', 'STARTUP', 'MANUAL'] }),
    __metadata("design:type", String)
], BugCheckRunDto.prototype, "trigger", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['RUNNING', 'DONE', 'FAILED'] }),
    __metadata("design:type", String)
], BugCheckRunDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, description: 'Who pressed Run checks now (null for NIGHTLY / STARTUP).' }),
    __metadata("design:type", Object)
], BugCheckRunDto.prototype, "userId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugCheckRunDto.prototype, "userName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, description: 'The rules\' $1: 01/04 of the year, IST (ISO).' }),
    __metadata("design:type", Object)
], BugCheckRunDto.prototype, "since", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugCheckRunDto.prototype, "startedOn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugCheckRunDto.prototype, "startedOnText", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugCheckRunDto.prototype, "endedOn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugCheckRunDto.prototype, "endedOnText", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: Number, nullable: true, description: 'endedOn − startedOn; null while RUNNING.' }),
    __metadata("design:type", Object)
], BugCheckRunDto.prototype, "durationMs", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugCheckRunDto.prototype, "rulesTotal", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugCheckRunDto.prototype, "rulesDone", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugCheckRunDto.prototype, "rulesBroken", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugCheckRunDto.prototype, "hitsNew", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], BugCheckRunDto.prototype, "hitsClosed", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugCheckRunDto.prototype, "error", void 0);
class BugCheckRunSuccessDto {
    success;
    message;
    data;
}
exports.BugCheckRunSuccessDto = BugCheckRunSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], BugCheckRunSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugCheckRunSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: BugCheckRunDto }),
    __metadata("design:type", BugCheckRunDto)
], BugCheckRunSuccessDto.prototype, "data", void 0);
class BugCheckLastRunDto {
    run;
    running;
    scheduled;
    nextRunOn;
    nextRunOnText;
    serverRole;
    captureOn;
}
exports.BugCheckLastRunDto = BugCheckLastRunDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: BugCheckRunDto, nullable: true, description: 'The newest run (RUNNING ones included); null when none ever ran.' }),
    __metadata("design:type", Object)
], BugCheckLastRunDto.prototype, "run", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'A run is going on now.' }),
    __metadata("design:type", Boolean)
], BugCheckLastRunDto.prototype, "running", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'This server runs the checks by itself (nightly + at start).' }),
    __metadata("design:type", Boolean)
], BugCheckLastRunDto.prototype, "scheduled", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, description: 'Next nightly run (ISO); null when not scheduled here.' }),
    __metadata("design:type", Object)
], BugCheckLastRunDto.prototype, "nextRunOn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], BugCheckLastRunDto.prototype, "nextRunOnText", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        enum: ['SITE', 'LIVE', 'NONE'],
        description: 'SERVER_ROLE as written on this server; NONE = not set (owner 13-12: bug capture is off then, as on LIVE).',
    }),
    __metadata("design:type", String)
], BugCheckLastRunDto.prototype, "serverRole", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'Bug capture works here (SERVER_ROLE=SITE): Run checks now and Mark fixed are allowed; false = both answer 422 BUG_LIVE_READ_ONLY.',
    }),
    __metadata("design:type", Boolean)
], BugCheckLastRunDto.prototype, "captureOn", void 0);
class BugCheckLastRunSuccessDto {
    success;
    message;
    data;
}
exports.BugCheckLastRunSuccessDto = BugCheckLastRunSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], BugCheckLastRunSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], BugCheckLastRunSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: BugCheckLastRunDto }),
    __metadata("design:type", BugCheckLastRunDto)
], BugCheckLastRunSuccessDto.prototype, "data", void 0);
//# sourceMappingURL=bug-log.dto.js.map