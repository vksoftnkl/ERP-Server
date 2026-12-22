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
exports.SupplierImportExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
const import_exception_filter_1 = require("../../../common/master-import/import-exception.filter");
const supplier_import_error_codes_1 = require("./types/supplier-import-error-codes");
let SupplierImportExceptionFilter = class SupplierImportExceptionFilter extends import_exception_filter_1.MasterImportExceptionFilter {
    constructor() {
        super(supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX, /\b(sup[A-Za-z0-9]+|lba[A-Za-z]+|companyId|branchId|fileHash|rows|yesRows|sheet|nameTaken|problems)\b/);
    }
};
exports.SupplierImportExceptionFilter = SupplierImportExceptionFilter;
exports.SupplierImportExceptionFilter = SupplierImportExceptionFilter = __decorate([
    (0, common_1.Catch)(),
    __metadata("design:paramtypes", [])
], SupplierImportExceptionFilter);
//# sourceMappingURL=supplier-import-exception.filter.js.map