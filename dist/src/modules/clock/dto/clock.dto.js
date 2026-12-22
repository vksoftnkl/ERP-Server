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
exports.ClockResetSuccessDto = exports.ClockResetResultDto = exports.ClockTimeSuccessDto = exports.ClockTimeDto = exports.ClockResetDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
class ClockResetDto {
    reason;
}
exports.ClockResetDto = ClockResetDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        nullable: true,
        example: 'Server clock set right after the CMOS battery change',
        description: 'At least 10 letters, spaces at the ends not counted: 422 CLOCK_RESET_REASON_REQUIRED otherwise.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", Object)
], ClockResetDto.prototype, "reason", void 0);
class ClockTimeDto {
    serverTime;
    epochMs;
}
exports.ClockTimeDto = ClockTimeDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-12-04T15:30:12.345+05:30', description: "This server's time, ISO on the shop's clock." }),
    __metadata("design:type", String)
], ClockTimeDto.prototype, "serverTime", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1796377212345, description: 'The same instant in milliseconds since 1970 (UTC).' }),
    __metadata("design:type", Number)
], ClockTimeDto.prototype, "epochMs", void 0);
class ClockTimeSuccessDto {
    success;
    message;
    data;
}
exports.ClockTimeSuccessDto = ClockTimeSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], ClockTimeSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], ClockTimeSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: ClockTimeDto }),
    __metadata("design:type", ClockTimeDto)
], ClockTimeSuccessDto.prototype, "data", void 0);
class ClockResetResultDto {
    markBefore;
    markAfter;
    serverTime;
}
exports.ClockResetResultDto = ClockResetResultDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, description: 'The mark before (ISO +05:30); null on LIVE or when there was none.' }),
    __metadata("design:type", Object)
], ClockResetResultDto.prototype, "markBefore", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, nullable: true, description: 'The mark now (ISO +05:30); null on LIVE.' }),
    __metadata("design:type", Object)
], ClockResetResultDto.prototype, "markAfter", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-12-04T15:30:12.345+05:30' }),
    __metadata("design:type", String)
], ClockResetResultDto.prototype, "serverTime", void 0);
class ClockResetSuccessDto {
    success;
    message;
    data;
}
exports.ClockResetSuccessDto = ClockResetSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], ClockResetSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], ClockResetSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: ClockResetResultDto }),
    __metadata("design:type", ClockResetResultDto)
], ClockResetSuccessDto.prototype, "data", void 0);
//# sourceMappingURL=clock.dto.js.map