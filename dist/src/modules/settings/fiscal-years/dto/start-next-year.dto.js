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
exports.StartedYearSuccessDto = exports.StartedYearDto = exports.StartNextYearDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
class StartNextYearDto {
    companyId;
}
exports.StartNextYearDto = StartNextYearDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The company (the one this login works in).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StartNextYearDto.prototype, "companyId", void 0);
class StartedYearDto {
    fyId;
    fyYearName;
    fyBeginDate;
    fyEndDate;
    fyStatus;
    previousYear;
}
exports.StartedYearDto = StartedYearDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'UUID v5 of (company, year name): the same on every server.' }),
    __metadata("design:type", String)
], StartedYearDto.prototype, "fyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2027-2028' }),
    __metadata("design:type", String)
], StartedYearDto.prototype, "fyYearName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2027-04-01' }),
    __metadata("design:type", String)
], StartedYearDto.prototype, "fyBeginDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2028-03-31' }),
    __metadata("design:type", String)
], StartedYearDto.prototype, "fyEndDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'OPEN' }),
    __metadata("design:type", String)
], StartedYearDto.prototype, "fyStatus", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027', description: 'The year it follows (fy_prev_fy_id).' }),
    __metadata("design:type", String)
], StartedYearDto.prototype, "previousYear", void 0);
class StartedYearSuccessDto {
    success;
    message;
    data;
}
exports.StartedYearSuccessDto = StartedYearSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], StartedYearSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], StartedYearSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: StartedYearDto }),
    __metadata("design:type", StartedYearDto)
], StartedYearSuccessDto.prototype, "data", void 0);
//# sourceMappingURL=start-next-year.dto.js.map