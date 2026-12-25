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
exports.MobileCleaningSaveDto = exports.MobileCleaningOpenQueryDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../common/dto/dtoDecorators");
const mobile_item_dto_1 = require("../../item/dto/mobile-item.dto");
class MobileCleaningOpenQueryDto {
    deviceUid;
    branchId;
}
exports.MobileCleaningOpenQueryDto = MobileCleaningOpenQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        maxLength: mobile_item_dto_1.MOBILE_DEVICE_UID_MAX_LENGTH,
        description: "The phone's registered device uid: the login's own branch on it is the one read (403 MOBILE_DEVICE_* otherwise).",
    }),
    (0, dtoDecorators_1.TrimmedString)(mobile_item_dto_1.MOBILE_DEVICE_UID_MAX_LENGTH),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], MobileCleaningOpenQueryDto.prototype, "deviceUid", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'The branch picked on the phone, of any active company; read only when the login has no branch of its own.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], MobileCleaningOpenQueryDto.prototype, "branchId", void 0);
class MobileCleaningSaveDto {
    deviceUid;
    clientUuid;
    companyId;
    branchId;
    docDate;
    itemId;
    inputItemId;
    empId;
    birds;
    cleanedKg;
    liveKg;
    fromGodownId;
    toGodownId;
    confirmKgPerBird;
    confirmAboveLoss;
    confirmBelowCost;
}
exports.MobileCleaningSaveDto = MobileCleaningSaveDto;
__decorate([
    (0, swagger_1.ApiProperty)({ maxLength: mobile_item_dto_1.MOBILE_DEVICE_UID_MAX_LENGTH, description: "The phone's registered device uid: the number series." }),
    (0, dtoDecorators_1.TrimmedString)(mobile_item_dto_1.MOBILE_DEVICE_UID_MAX_LENGTH),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "deviceUid", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: "The phone's own id of this cleaning (uuidv7). Sent again, it answers the cleaning already posted; nothing is written twice." }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "clientUuid", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'As /open answered when the cleaning was typed.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'As /open answered when the cleaning was typed: another login on the phone since then does not move it.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-12-25', description: 'The day it was cleaned. Up to system.mobile_doc_max_days (7) back; no Change date right needed.' }),
    (0, dtoDecorators_1.TrimmedString)(10),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}$/, { message: 'docDate must be YYYY-MM-DD' }),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The meat made.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The live bird it is made from.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "inputItemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'Cleaned by (employee_master.emp_id).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "empId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1 }),
    (0, dtoDecorators_1.RequiredInteger)(1),
    __metadata("design:type", Number)
], MobileCleaningSaveDto.prototype, "birds", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 0.001 }),
    (0, dtoDecorators_1.RequiredNumber)(0.001),
    __metadata("design:type", Number)
], MobileCleaningSaveDto.prototype, "cleanedKg", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 0, description: 'Only when the birds were weighed. Blank = birds x the last receipt\'s kg a bird.' }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], MobileCleaningSaveDto.prototype, "liveKg", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'Where the birds are.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "fromGodownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'Where the meat goes.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], MobileCleaningSaveDto.prototype, "toGodownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Post past SCV_COUNT_KG_OUTSIDE.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], MobileCleaningSaveDto.prototype, "confirmKgPerBird", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Post past SCV_LOSS_ABOVE_ALLOWED.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], MobileCleaningSaveDto.prototype, "confirmAboveLoss", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Post past SCV_PRICE_BELOW_COST.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], MobileCleaningSaveDto.prototype, "confirmBelowCost", void 0);
//# sourceMappingURL=mobile-cleaning.dto.js.map