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
exports.AiReportExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
const server_error_sink_1 = require("../../common/bug-capture/server-error-sink");
const error_wording_1 = require("../../common/error-wording/error-wording");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
const ai_report_errors_1 = require("./ai-report.errors");
let AiReportExceptionFilter = class AiReportExceptionFilter extends module_shared_utils_1.ModuleExceptionFilter {
    constructor() {
        super(/\b(companyId|branchId|askId|reportId|question|followUpOf|name|confirmSameName|page|limit|search)\b/);
    }
    catch(exception, host) {
        const ex = (0, ai_report_errors_1.isAiReportError)(exception)
            ? (0, ai_report_errors_1.toAirHttpException)((0, ai_report_errors_1.publicAirError)(exception))
            : exception;
        if (ex instanceof common_1.HttpException && (0, ai_report_errors_1.isAirOutsideFailure)((0, server_error_sink_1.houseErrorCodeOf)(ex.getResponse()))) {
            const http = host.switchToHttp();
            (0, error_wording_1.wordedResponse)(http.getResponse(), http.getRequest())
                .status(ex.getStatus())
                .json(ex.getResponse());
            return;
        }
        super.catch(ex, host);
    }
};
exports.AiReportExceptionFilter = AiReportExceptionFilter;
exports.AiReportExceptionFilter = AiReportExceptionFilter = __decorate([
    (0, common_1.Catch)(),
    __metadata("design:paramtypes", [])
], AiReportExceptionFilter);
//# sourceMappingURL=ai-report-exception.filter.js.map