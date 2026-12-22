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
exports.ItemHsnCheckService = exports.DEFAULT_HSN_CHECK_MODE = exports.HSN_CHECK_MODES = exports.HSN_MIN_LENGTH_SETTING_KEY = exports.HSN_CHECK_SETTING_KEY = void 0;
exports.resolveHsnCheckMode = resolveHsnCheckMode;
exports.hsnProblem = hsnProblem;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const statutory_service_1 = require("../../../common/posting/statutory.service");
const app_setting_value_service_1 = require("../../settings/appSettings/app-setting-value.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const item_error_codes_1 = require("./types/item-error-codes");
exports.HSN_CHECK_SETTING_KEY = 'inventory.hsn_check';
exports.HSN_MIN_LENGTH_SETTING_KEY = 'inventory.hsn_min_length';
exports.HSN_CHECK_MODES = ['OFF', 'WARN', 'BLOCK'];
exports.DEFAULT_HSN_CHECK_MODE = 'WARN';
function resolveHsnCheckMode(effective) {
    const value = effective.find((e) => e.asdKey === exports.HSN_CHECK_SETTING_KEY)?.value?.trim().toUpperCase();
    return exports.HSN_CHECK_MODES.includes(value ?? '') ? value : exports.DEFAULT_HSN_CHECK_MODE;
}
function hsnProblem(code, inList, minDigits) {
    if (!inList) {
        return {
            code: item_error_codes_1.ItemErrorCode.HSN_NOT_IN_LIST,
            message: `HSN / SAC ${code} is not in the GST HSN / SAC list.`,
        };
    }
    if (minDigits > 0 && code.length < minDigits) {
        return {
            code: item_error_codes_1.ItemErrorCode.HSN_TOO_SHORT,
            message: `HSN / SAC ${code} has ${code.length} digits; this company must use at least ${minDigits}.`,
        };
    }
    return null;
}
function ownMinLength(effective) {
    const own = Number.parseInt(effective.find((e) => e.asdKey === exports.HSN_MIN_LENGTH_SETTING_KEY)?.value ?? '0', 10);
    return Number.isNaN(own) ? 0 : own;
}
function istToday(now = new Date()) {
    return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
let ItemHsnCheckService = class ItemHsnCheckService {
    prisma;
    requestContext;
    statutory;
    appSettingValueService;
    constructor(prisma, requestContext, statutory, appSettingValueService) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.statutory = statutory;
        this.appSettingValueService = appSettingValueService;
    }
    async assertHsn(dto) {
        const code = (dto.item_hsn_code ?? '').trim();
        const companyId = dto.item_company_id || this.requestContext.getCompanyId();
        if (!code || !companyId) {
            return;
        }
        const { mode, problem } = await this.checkHsn(code, {
            companyId,
            branchId: dto.item_branch_id || this.requestContext.getWorkBranchId() || null,
            deviceId: this.requestContext.getDeviceId() ?? null,
            userId: this.requestContext.getUserId() ?? null,
        });
        if (!problem || (mode === 'WARN' && dto.item_hsn_confirmed === true)) {
            return;
        }
        (0, module_service_utils_1.throwInventoryBadRequest)('HSN / SAC check', [
            {
                field: 'item_hsn_code',
                code: problem.code,
                message: mode === 'WARN'
                    ? `${problem.message} Save anyway, or pick the right code from the list.`
                    : `${problem.message} Pick the right code from the list.`,
                confirmable: mode === 'WARN',
            },
        ]);
    }
    async checkHsn(code, scope) {
        const trimmed = code.trim();
        const effective = await this.effectiveOf(scope);
        const mode = resolveHsnCheckMode(effective);
        if (mode === 'OFF' || !trimmed) {
            return { mode, problem: null };
        }
        const rows = await this.prisma.$queryRaw `
      SELECT EXISTS (SELECT 1 FROM fixed.hsn_master WHERE hsn_code = ${trimmed} AND hsn_is_active) AS found`;
        const { digits } = await this.statutory.hsnDigits(scope.companyId, istToday());
        const minDigits = Math.max(digits ?? 0, ownMinLength(effective));
        return { mode, problem: hsnProblem(trimmed, rows[0]?.found === true, minDigits) };
    }
    async ruleFor(scope) {
        const effective = await this.effectiveOf(scope);
        const mode = resolveHsnCheckMode(effective);
        if (mode === 'OFF') {
            return { mode, minDigits: 0 };
        }
        const { digits } = await this.statutory.hsnDigits(scope.companyId, istToday());
        return { mode, minDigits: Math.max(digits ?? 0, ownMinLength(effective)) };
    }
    async codesInList(codes) {
        const wanted = [...new Set(codes.map((c) => c.trim()).filter((c) => c !== ''))];
        if (wanted.length === 0) {
            return new Set();
        }
        const rows = await this.prisma.$queryRaw `
      SELECT DISTINCT hsn_code AS code FROM fixed.hsn_master
       WHERE hsn_code = ANY(${wanted}::text[]) AND hsn_is_active`;
        return new Set(rows.map((row) => row.code));
    }
    effectiveOf(scope) {
        return this.appSettingValueService.resolveEffective({
            companyId: scope.companyId,
            branchId: scope.branchId || undefined,
            deviceId: scope.deviceId ?? undefined,
            userId: scope.userId ?? undefined,
        });
    }
};
exports.ItemHsnCheckService = ItemHsnCheckService;
exports.ItemHsnCheckService = ItemHsnCheckService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        statutory_service_1.StatutoryService,
        app_setting_value_service_1.AppSettingValueService])
], ItemHsnCheckService);
//# sourceMappingURL=item-hsn-check.service.js.map