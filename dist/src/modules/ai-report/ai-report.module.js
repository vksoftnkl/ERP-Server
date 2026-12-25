"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiReportModule = void 0;
const common_1 = require("@nestjs/common");
const app_settings_module_1 = require("../settings/appSettings/app-settings.module");
const ai_ask_registry_1 = require("./ai-ask.registry");
const ai_ask_service_1 = require("./ai-ask.service");
const ai_claude_client_1 = require("./ai-claude.client");
const ai_fake_client_1 = require("./ai-fake.client");
const ai_ollama_client_1 = require("./ai-ollama.client");
const ai_query_runner_1 = require("./ai-query.runner");
const ai_report_exception_filter_1 = require("./ai-report-exception.filter");
const ai_report_controller_1 = require("./ai-report.controller");
const ai_report_core_1 = require("./ai-report.core");
const ai_saved_report_service_1 = require("./ai-saved-report.service");
const ai_sql_access_1 = require("./ai-sql-access");
let AiReportModule = class AiReportModule {
};
exports.AiReportModule = AiReportModule;
exports.AiReportModule = AiReportModule = __decorate([
    (0, common_1.Module)({
        imports: [app_settings_module_1.AppSettingsModule],
        controllers: [ai_report_controller_1.AiReportController],
        providers: [
            ai_claude_client_1.AiClaudeClient,
            ai_fake_client_1.AiFakeClient,
            ai_ollama_client_1.AiOllamaClient,
            ai_sql_access_1.AiSqlAccess,
            ai_query_runner_1.AiQueryRunner,
            ai_ask_registry_1.AiAskRegistry,
            ai_report_core_1.AiReportCore,
            ai_ask_service_1.AiAskService,
            ai_saved_report_service_1.AiSavedReportService,
            ai_report_exception_filter_1.AiReportExceptionFilter,
        ],
    })
], AiReportModule);
//# sourceMappingURL=ai-report.module.js.map