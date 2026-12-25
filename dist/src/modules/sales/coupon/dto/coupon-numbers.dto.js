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
exports.BlockCouponsDto = exports.GiveCouponsDto = exports.CouponRangeDto = void 0;
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
class CouponRangeDto {
    lcb_id;
    from_no;
    to_no;
}
exports.CouponRangeDto = CouponRangeDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], CouponRangeDto.prototype, "lcb_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, example: 1001 }),
    (0, dtoDecorators_1.RequiredInteger)(1, 999999999),
    __metadata("design:type", Number)
], CouponRangeDto.prototype, "from_no", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, example: 1500 }),
    (0, dtoDecorators_1.RequiredInteger)(1, 999999999),
    __metadata("design:type", Number)
], CouponRangeDto.prototype, "to_no", void 0);
class GiveCouponsDto extends CouponRangeDto {
    cust_id;
}
exports.GiveCouponsDto = GiveCouponsDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, description: 'sales.customers(cus_id)' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], GiveCouponsDto.prototype, "cust_id", void 0);
class BlockCouponsDto extends CouponRangeDto {
    reason;
}
exports.BlockCouponsDto = BlockCouponsDto;
__decorate([
    (0, swagger_1.ApiProperty)({ maxLength: 250, example: 'Bundle lost' }),
    (0, dtoDecorators_1.TrimmedString)(250),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], BlockCouponsDto.prototype, "reason", void 0);
//# sourceMappingURL=coupon-numbers.dto.js.map