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
exports.BillAutoChargesDto = exports.BillAutoChargeLineDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const bill_auto_charges_1 = require("../bill-auto-charges");
class BillAutoChargeLineDto {
    key;
    sbiId;
    sbiItemId;
    sbiItemUnitId;
    sbiBillQty;
    sbiSrcDocType;
    sbiSrcDocId;
    sbiSrcItemId;
}
exports.BillAutoChargeLineDto = BillAutoChargeLineDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        maxLength: 60,
        nullable: true,
        description: "The screen's own key of the row, answered back; left out = the row's place (1…)",
    }),
    (0, dtoDecorators_1.NullableString)(60),
    __metadata("design:type", Object)
], BillAutoChargeLineDto.prototype, "key", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'The stored line (its kept kg and rates apply); null = a new line',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], BillAutoChargeLineDto.prototype, "sbiId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], BillAutoChargeLineDto.prototype, "sbiItemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'item_unit_conversion id, as on the bill line' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], BillAutoChargeLineDto.prototype, "sbiItemUnitId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '4', description: 'Free lines count too: the goods still travel' }),
    (0, dtoDecorators_1.RequiredNumber)(),
    __metadata("design:type", Object)
], BillAutoChargeLineDto.prototype, "sbiBillQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        maxLength: 30,
        nullable: true,
        description: 'The line’s source, as on /bills/create; left out = the stored line’s',
    }),
    (0, dtoDecorators_1.NullableStringStrict)(30),
    __metadata("design:type", Object)
], BillAutoChargeLineDto.prototype, "sbiSrcDocType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], BillAutoChargeLineDto.prototype, "sbiSrcDocId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'The order line or challan line: its order line’s saved freight / loading rate a unit is ' +
            'what the line is charged',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], BillAutoChargeLineDto.prototype, "sbiSrcItemId", void 0);
class BillAutoChargesDto {
    sbCompanyId;
    sbBranchId;
    sbId;
    sbAccYear;
    sbCustId;
    sbShipAddrId;
    sbPriceLevel;
    sbHasFreight;
    sbHasLoad;
    sbHasUnload;
    carriedRoles;
    sbSrcDocType;
    sbSrcDocId;
    items;
}
exports.BillAutoChargesDto = BillAutoChargesDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], BillAutoChargesDto.prototype, "sbCompanyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], BillAutoChargesDto.prototype, "sbBranchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'The saved bill: its calc types and kept rates apply; null = a new bill',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], BillAutoChargesDto.prototype, "sbId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '2026-2027' }),
    (0, dtoDecorators_1.NullableStringStrict)(9),
    __metadata("design:type", Object)
], BillAutoChargesDto.prototype, "sbAccYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], BillAutoChargesDto.prototype, "sbCustId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], BillAutoChargesDto.prototype, "sbShipAddrId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        description: 'Taken but not used: freight and loading do not differ by price level',
    }),
    (0, dtoDecorators_1.NullableInteger)(),
    __metadata("design:type", Object)
], BillAutoChargesDto.prototype, "sbPriceLevel", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], BillAutoChargesDto.prototype, "sbHasFreight", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], BillAutoChargesDto.prototype, "sbHasLoad", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], BillAutoChargesDto.prototype, "sbHasUnload", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: bill_auto_charges_1.AUTO_ROLES,
        isArray: true,
        description: 'Normally NOT sent: the route reads off the STORED bill which roles hold a row carried ' +
            'from an order charge (bills from before 23-12-2026). Send it only to narrow that: the ' +
            'roles whose carried row is still on the screen ([] = the user removed them all)',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsIn)(bill_auto_charges_1.AUTO_ROLES, { each: true }),
    __metadata("design:type", Array)
], BillAutoChargesDto.prototype, "carriedRoles", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        maxLength: 30,
        nullable: true,
        description: 'The bill’s source, as on /bills/create. Taken, not used: the LINES’ sources say which ' +
            'order line each comes from',
    }),
    (0, dtoDecorators_1.NullableStringStrict)(30),
    __metadata("design:type", Object)
], BillAutoChargesDto.prototype, "sbSrcDocType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], BillAutoChargesDto.prototype, "sbSrcDocId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: () => [BillAutoChargeLineDto],
        description: 'In line order (sbiLineNo): the last freight line with weight takes the paisa left over',
    }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => BillAutoChargeLineDto),
    __metadata("design:type", Array)
], BillAutoChargesDto.prototype, "items", void 0);
//# sourceMappingURL=bill-auto-charges.dto.js.map