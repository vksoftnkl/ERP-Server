"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SupplierImportModule = void 0;
const common_1 = require("@nestjs/common");
const app_settings_module_1 = require("../../settings/appSettings/app-settings.module");
const suppliers_module_1 = require("../suppliers/suppliers.module");
const supplier_import_exception_filter_1 = require("./supplier-import-exception.filter");
const supplier_import_controller_1 = require("./supplier-import.controller");
const supplier_import_service_1 = require("./supplier-import.service");
let SupplierImportModule = class SupplierImportModule {
};
exports.SupplierImportModule = SupplierImportModule;
exports.SupplierImportModule = SupplierImportModule = __decorate([
    (0, common_1.Module)({
        imports: [suppliers_module_1.SuppliersModule, app_settings_module_1.AppSettingsModule],
        controllers: [supplier_import_controller_1.SupplierImportController],
        providers: [supplier_import_service_1.SupplierImportService, supplier_import_exception_filter_1.SupplierImportExceptionFilter],
    })
], SupplierImportModule);
//# sourceMappingURL=supplier-import.module.js.map