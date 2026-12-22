"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TxnDateModule = void 0;
const common_1 = require("@nestjs/common");
const clock_module_1 = require("../clock/clock.module");
const txn_date_controller_1 = require("./txn-date.controller");
const txn_date_service_1 = require("./txn-date.service");
let TxnDateModule = class TxnDateModule {
};
exports.TxnDateModule = TxnDateModule;
exports.TxnDateModule = TxnDateModule = __decorate([
    (0, common_1.Module)({
        imports: [clock_module_1.ClockModule],
        controllers: [txn_date_controller_1.TxnDateController],
        providers: [txn_date_service_1.TxnDateService],
        exports: [txn_date_service_1.TxnDateService],
    })
], TxnDateModule);
//# sourceMappingURL=txn-date.module.js.map