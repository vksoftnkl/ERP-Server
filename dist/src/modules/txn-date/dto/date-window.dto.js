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
exports.TxnDateWindowSuccessDto = exports.TxnDateWindowDto = exports.TxnDateWindowClockDto = exports.TxnDateWindowQueryDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
class TxnDateWindowQueryDto {
    accYear;
}
exports.TxnDateWindowQueryDto = TxnDateWindowQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027', description: 'The year picked in Acc. Year.' }),
    (0, class_validator_1.Matches)(/^\d{4}-\d{4}$/, { message: 'accYear must be YYYY-YYYY' }),
    __metadata("design:type", String)
], TxnDateWindowQueryDto.prototype, "accYear", void 0);
class TxnDateWindowClockDto {
    check;
    limitMinutes;
}
exports.TxnDateWindowClockDto = TxnDateWindowClockDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['OFF', 'WARN', 'BLOCK'] }),
    __metadata("design:type", String)
], TxnDateWindowClockDto.prototype, "check", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 10 }),
    __metadata("design:type", Number)
], TxnDateWindowClockDto.prototype, "limitMinutes", void 0);
class TxnDateWindowDto {
    serverTime;
    businessToday;
    dayCutoff;
    accYear;
    yearBegin;
    yearEnd;
    booksBegin;
    yearStatus;
    booksLockDate;
    canChangeDate;
    backDateDays;
    minDate;
    maxDate;
    minReason;
    maxReason;
    clock;
}
exports.TxnDateWindowDto = TxnDateWindowDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-12-04T15:30:12.345+05:30', description: "The server's time, ISO on the shop's clock." }),
    __metadata("design:type", String)
], TxnDateWindowDto.prototype, "serverTime", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-12-04', description: '(now in Asia/Kolkata) − till.day_cutoff.' }),
    __metadata("design:type", String)
], TxnDateWindowDto.prototype, "businessToday", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '04:00', description: 'till.day_cutoff for this company / branch.' }),
    __metadata("design:type", String)
], TxnDateWindowDto.prototype, "dayCutoff", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], TxnDateWindowDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-04-01' }),
    __metadata("design:type", String)
], TxnDateWindowDto.prototype, "yearBegin", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2027-03-31' }),
    __metadata("design:type", String)
], TxnDateWindowDto.prototype, "yearEnd", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-04-01', description: 'max(fy_begin_date, fy_books_begin_date).' }),
    __metadata("design:type", String)
], TxnDateWindowDto.prototype, "booksBegin", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['OPEN', 'CLOSED', 'LOCKED'] }),
    __metadata("design:type", String)
], TxnDateWindowDto.prototype, "yearStatus", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, example: null, description: 'companys.comp_books_lock_date.' }),
    __metadata("design:type", Object)
], TxnDateWindowDto.prototype, "booksLockDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The "Change date" tick AND more than one day to pick from.' }),
    __metadata("design:type", Boolean)
], TxnDateWindowDto.prototype, "canChangeDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: Number, nullable: true, description: 'Back date days; null = no day limit (or no tick).' }),
    __metadata("design:type", Object)
], TxnDateWindowDto.prototype, "backDateDays", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, description: 'null when the year is not OPEN or no day fits.' }),
    __metadata("design:type", Object)
], TxnDateWindowDto.prototype, "minDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], TxnDateWindowDto.prototype, "maxDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['BOOKS_BEGIN', 'BOOKS_LOCK', 'USER_DAYS', 'TODAY_ONLY'], nullable: true }),
    __metadata("design:type", Object)
], TxnDateWindowDto.prototype, "minReason", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['TODAY', 'YEAR_END'], nullable: true }),
    __metadata("design:type", Object)
], TxnDateWindowDto.prototype, "maxReason", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: TxnDateWindowClockDto }),
    __metadata("design:type", TxnDateWindowClockDto)
], TxnDateWindowDto.prototype, "clock", void 0);
class TxnDateWindowSuccessDto {
    success;
    message;
    data;
}
exports.TxnDateWindowSuccessDto = TxnDateWindowSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], TxnDateWindowSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], TxnDateWindowSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: TxnDateWindowDto }),
    __metadata("design:type", TxnDateWindowDto)
], TxnDateWindowSuccessDto.prototype, "data", void 0);
//# sourceMappingURL=date-window.dto.js.map