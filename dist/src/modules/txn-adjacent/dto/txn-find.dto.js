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
exports.TxnFindSuccessDto = exports.TxnFindPayloadDto = exports.TxnFindMatchDto = exports.TxnFindQueryDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../common/dto/dtoDecorators");
const txn_adjacent_registry_1 = require("../txn-adjacent.registry");
class TxnFindQueryDto {
    docType;
    companyId;
    branchId;
    accYear;
    number;
}
exports.TxnFindQueryDto = TxnFindQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: txn_adjacent_registry_1.TXN_DOC_TYPES, example: 'PURCHASE_ORDER' }),
    (0, class_validator_1.IsIn)(txn_adjacent_registry_1.TXN_DOC_TYPES),
    __metadata("design:type", String)
], TxnFindQueryDto.prototype, "docType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], TxnFindQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], TxnFindQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027', description: 'The year — the partition searched.' }),
    (0, class_validator_1.Matches)(/^\d{4}-\d{4}$/),
    __metadata("design:type", String)
], TxnFindQueryDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: '711',
        minLength: 1,
        maxLength: 60,
        description: 'The number as printed / scanned (PO/2026-2027/D14/00711, any case), or its last digits ' +
            '(711 or 00711 finds every number whose serial is 711: …/D14/00711, …/D8/00711).',
    }),
    (0, dtoDecorators_1.TrimmedString)(60),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], TxnFindQueryDto.prototype, "number", void 0);
class TxnFindMatchDto {
    docId;
    accYear;
    refno;
    docDate;
    status;
}
exports.TxnFindMatchDto = TxnFindMatchDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], TxnFindMatchDto.prototype, "docId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], TxnFindMatchDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'PO/2026-2027/D14/00711' }),
    __metadata("design:type", String)
], TxnFindMatchDto.prototype, "refno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-30' }),
    __metadata("design:type", String)
], TxnFindMatchDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'POSTED' }),
    __metadata("design:type", String)
], TxnFindMatchDto.prototype, "status", void 0);
class TxnFindPayloadDto {
    matches;
}
exports.TxnFindPayloadDto = TxnFindPayloadDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        type: [TxnFindMatchDto],
        description: 'An exact number (any case) when there is one; else every number ending in the typed serial. ' +
            'Newest first, at most 10. Never empty: no match is a 404.',
    }),
    __metadata("design:type", Array)
], TxnFindPayloadDto.prototype, "matches", void 0);
class TxnFindSuccessDto {
    success;
    message;
    data;
}
exports.TxnFindSuccessDto = TxnFindSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], TxnFindSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], TxnFindSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: TxnFindPayloadDto }),
    __metadata("design:type", TxnFindPayloadDto)
], TxnFindSuccessDto.prototype, "data", void 0);
//# sourceMappingURL=txn-find.dto.js.map