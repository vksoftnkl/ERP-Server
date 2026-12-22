"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ItemBatchStockExceptionFilter = void 0;
const common_1 = require("@nestjs/common");
const error_wording_1 = require("../../../common/error-wording/error-wording");
const server_error_sink_1 = require("../../../common/bug-capture/server-error-sink");
const house_validation_1 = require("../../../common/validation/house-validation");
let ItemBatchStockExceptionFilter = class ItemBatchStockExceptionFilter {
    catch(exception, host) {
        const request = host.switchToHttp().getRequest();
        const response = (0, error_wording_1.wordedResponse)(host.switchToHttp().getResponse(), request);
        if (exception instanceof common_1.HttpException) {
            const statusCode = exception.getStatus();
            const rawResponse = exception.getResponse();
            if (statusCode >= 500) {
                (0, server_error_sink_1.reportServerError)({
                    exception,
                    request,
                    statusCode,
                    code: (0, server_error_sink_1.houseErrorCodeOf)(rawResponse) ?? `HTTP_${statusCode}`,
                });
            }
            if (this.isItemBatchStockErrorResponse(rawResponse)) {
                response.status(statusCode).json(rawResponse);
                return;
            }
            if (statusCode === 400 && this.isValidationExceptionPayload(rawResponse)) {
                response.status(statusCode).json(this.mapValidationPayload(rawResponse));
                return;
            }
            const message = this.resolveErrorMessage(rawResponse, exception.message);
            response.status(statusCode).json({
                success: false,
                message,
                errors: [{ field: 'request', code: `HTTP_${statusCode}`, message }],
            });
            return;
        }
        (0, server_error_sink_1.reportServerError)({
            exception,
            request,
            statusCode: common_1.HttpStatus.INTERNAL_SERVER_ERROR,
            code: 'INTERNAL_ERROR',
        });
        response.status(common_1.HttpStatus.INTERNAL_SERVER_ERROR).json({
            success: false,
            message: 'Internal server error',
            errors: [{ field: 'request', code: 'INTERNAL_ERROR', message: 'Internal server error' }],
        });
    }
    isItemBatchStockErrorResponse(value) {
        if (typeof value !== 'object' || value === null) {
            return false;
        }
        const candidate = value;
        return (candidate.success === false &&
            typeof candidate.message === 'string' &&
            Array.isArray(candidate.errors));
    }
    isValidationExceptionPayload(value) {
        if (typeof value !== 'object' || value === null) {
            return false;
        }
        const candidate = value;
        return typeof candidate.message === 'string' || Array.isArray(candidate.message);
    }
    mapValidationPayload(payload) {
        const messages = Array.isArray(payload.message)
            ? payload.message
            : payload.message
                ? [payload.message]
                : ['Validation failed'];
        const errors = messages.map((message) => ({
            field: this.inferFieldName(message),
            code: (0, house_validation_1.frameworkValidationCode)(message),
            message,
        }));
        return {
            success: false,
            message: 'Validation failed',
            errors,
        };
    }
    resolveErrorMessage(rawResponse, fallback) {
        if (typeof rawResponse === 'string') {
            return rawResponse;
        }
        if (typeof rawResponse === 'object' && rawResponse !== null && 'message' in rawResponse) {
            const message = rawResponse.message;
            if (typeof message === 'string') {
                return message;
            }
        }
        return fallback || 'Request failed';
    }
    inferFieldName(message) {
        const fieldMatch = message.match(/\b(ibs_acc_year|ibs_company_id|ibs_branch_id|ibs_godown_id|ibs_item_id|ibs_unit_id|ibs_batch_id|ibs_stock_bucket|ibs_is_active|ibs_is_deleted|search)\b/i);
        if (fieldMatch) {
            return fieldMatch[1];
        }
        return 'request';
    }
};
exports.ItemBatchStockExceptionFilter = ItemBatchStockExceptionFilter;
exports.ItemBatchStockExceptionFilter = ItemBatchStockExceptionFilter = __decorate([
    (0, common_1.Catch)()
], ItemBatchStockExceptionFilter);
//# sourceMappingURL=itemBatchStockExceptionFilter.js.map