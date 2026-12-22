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
exports.ItemImportExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
const import_exception_filter_1 = require("../../../common/master-import/import-exception.filter");
const item_import_error_codes_1 = require("./types/item-import-error-codes");
let ItemImportExceptionFilter = class ItemImportExceptionFilter extends import_exception_filter_1.MasterImportExceptionFilter {
    constructor() {
        super(item_import_error_codes_1.ITEM_IMPORT_RIGHT_PREFIX, /\b(item_[a-z_]+|u[123]_[a-z_]+|ro_[a-z]+|default_unit|big_unit|companyId|branchId|accYear|fileHash|rows|yesRows|sheet|problems)\b/);
    }
};
exports.ItemImportExceptionFilter = ItemImportExceptionFilter;
exports.ItemImportExceptionFilter = ItemImportExceptionFilter = __decorate([
    (0, common_1.Catch)(),
    __metadata("design:paramtypes", [])
], ItemImportExceptionFilter);
//# sourceMappingURL=item-import-exception.filter.js.map