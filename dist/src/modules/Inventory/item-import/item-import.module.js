"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ItemImportModule = void 0;
const common_1 = require("@nestjs/common");
const app_settings_module_1 = require("../../settings/appSettings/app-settings.module");
const items_master_module_1 = require("../items-master/items-master.module");
const item_import_exception_filter_1 = require("./item-import-exception.filter");
const item_import_controller_1 = require("./item-import.controller");
const item_import_service_1 = require("./item-import.service");
let ItemImportModule = class ItemImportModule {
};
exports.ItemImportModule = ItemImportModule;
exports.ItemImportModule = ItemImportModule = __decorate([
    (0, common_1.Module)({
        imports: [items_master_module_1.ItemsMasterModule, app_settings_module_1.AppSettingsModule],
        controllers: [item_import_controller_1.ItemImportController],
        providers: [item_import_service_1.ItemImportService, item_import_exception_filter_1.ItemImportExceptionFilter],
    })
], ItemImportModule);
//# sourceMappingURL=item-import.module.js.map