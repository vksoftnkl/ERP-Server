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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClockController = void 0;
const common_1 = require("@nestjs/common");
const cache_manager_1 = require("@nestjs/cache-manager");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../common/constants/api-version");
const public_decorator_1 = require("../../common/decorators/public.decorator");
const http_error_response_dto_1 = require("../../common/dto/http-error-response.dto");
const request_context_service_1 = require("../../common/request-context/request-context.service");
const business_day_1 = require("../txn-date/business-day");
const clock_service_1 = require("./clock.service");
const clock_dto_1 = require("./dto/clock.dto");
let ClockController = class ClockController {
    clock;
    requestContext;
    constructor(clock, requestContext) {
        this.clock = clock;
        this.requestContext = requestContext;
    }
    time() {
        const now = Date.now();
        return { success: true, message: 'Server time', data: { serverTime: (0, business_day_1.istIso)(now), epochMs: now } };
    }
    async reset(dto) {
        const data = await this.clock.reset({ userId: this.requestContext.getUserId(), reason: dto.reason });
        return {
            success: true,
            message: data.markAfter ? 'Clock stop cleared' : 'Nothing to clear on this server',
            data,
        };
    }
};
exports.ClockController = ClockController;
__decorate([
    (0, public_decorator_1.Public)(),
    (0, common_1.Get)('time'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, common_1.Header)('Cache-Control', 'no-store'),
    (0, swagger_1.ApiOperation)({
        summary: "This server's time (public, no database)",
        description: 'The internet time a shop server compares its own clock with at login (CLOCK_INTERNET_URL on the ' +
            'site points at the live API’s /clock/time). No token, no database read, never cached.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: clock_dto_1.ClockTimeSuccessDto }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Object)
], ClockController.prototype, "time", null);
__decorate([
    (0, common_1.Post)('reset'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiOperation)({
        summary: 'Clear a "server clock went back" stop (SUPER ADMIN, with a reason)',
        description: 'TD-09. Only a SUPER ADMIN (read from user_master, never from the token): 403 ' +
            '`CLOCK_RESET_NOT_SUPER_ADMIN`. The reason must be at least 10 letters: 422 ' +
            '`CLOCK_RESET_REASON_REQUIRED` (field reason). Sets the server clock mark to now (lowering it) and ' +
            'writes a MARK_RESET row to the clock log. On a LIVE-role server nothing changes and ' +
            '`markBefore` / `markAfter` are null.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: clock_dto_1.ClockResetSuccessDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [clock_dto_1.ClockResetDto]),
    __metadata("design:returntype", Promise)
], ClockController.prototype, "reset", null);
exports.ClockController = ClockController = __decorate([
    (0, swagger_1.ApiTags)('Clock'),
    (0, common_1.Controller)('clock'),
    __metadata("design:paramtypes", [clock_service_1.ClockService,
        request_context_service_1.RequestContextService])
], ClockController);
//# sourceMappingURL=clock.controller.js.map