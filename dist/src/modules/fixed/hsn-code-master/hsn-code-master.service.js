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
exports.HsnCodeMasterService = void 0;
exports.hsnIdOfCode = hsnIdOfCode;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const hsn_code_master_error_codes_1 = require("./types/hsn-code-master-error-codes");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
function hsnIdOfCode(code) {
    return code.length * 100_000_000 + Number(code);
}
let HsnCodeMasterService = class HsnCodeMasterService {
    prisma;
    audit;
    ctx;
    constructor(prisma, audit, ctx) {
        this.prisma = prisma;
        this.audit = audit;
        this.ctx = ctx;
    }
    async save(dto) {
        const code = dto.hsnCode.trim();
        const name = dto.hsnName.replace(/\s+/g, ' ').trim();
        if (!name)
            (0, module_shared_utils_1.throwBadRequest)('Give the code a description.', [
                {
                    field: 'hsnName',
                    message: 'Give the code a description.',
                    code: hsn_code_master_error_codes_1.HsnCodeMasterErrorCode.NAME_REQUIRED,
                },
            ]);
        const actor = this.ctx.getUserId() ?? module_shared_utils_1.DEFAULT_ACTOR;
        return this.prisma.$transaction(async (tx) => {
            let before = null;
            let after;
            if (dto.hsnId) {
                before = await tx.hsnMaster.findUnique({ where: { hsnId: dto.hsnId } });
                if (!before) {
                    const message = `HSN code not found for hsnId ${dto.hsnId}`;
                    (0, module_shared_utils_1.throwNotFound)(message, 'hsnId', message, hsn_code_master_error_codes_1.HsnCodeMasterErrorCode.NOT_FOUND);
                }
                if (before.hsnCode !== code) {
                    const message = `The code ${before.hsnCode} cannot be changed. Add ${code} as a new code.`;
                    (0, module_shared_utils_1.throwBadRequest)(message, [
                        { field: 'hsnCode', message, code: hsn_code_master_error_codes_1.HsnCodeMasterErrorCode.CODE_LOCKED },
                    ]);
                }
                after = await tx.hsnMaster.update({
                    where: { hsnId: dto.hsnId },
                    data: {
                        hsnName: name,
                        ...(dto.hsnDescription !== undefined ? { hsnDescription: dto.hsnDescription } : {}),
                        ...(dto.hsnIsActive !== undefined ? { hsnIsActive: dto.hsnIsActive } : {}),
                    },
                });
            }
            else {
                if (!/^(\d{4}|\d{6}|\d{8})$/.test(code)) {
                    const message = 'An HSN / SAC code is 4, 6 or 8 digits.';
                    (0, module_shared_utils_1.throwBadRequest)(message, [
                        { field: 'hsnCode', message, code: hsn_code_master_error_codes_1.HsnCodeMasterErrorCode.CODE_INVALID },
                    ]);
                }
                const hsnId = hsnIdOfCode(code);
                const taken = await tx.hsnMaster.findFirst({
                    where: { OR: [{ hsnCode: code }, { hsnId }] },
                });
                if (taken) {
                    const message = `HSN ${code} is in the list already${taken.hsnIsActive ? '' : ', switched off'}.`;
                    (0, module_shared_utils_1.throwConflict)(message, [
                        { field: 'hsnCode', message, code: hsn_code_master_error_codes_1.HsnCodeMasterErrorCode.CODE_EXISTS },
                    ]);
                }
                after = await tx.hsnMaster.create({
                    data: {
                        hsnId,
                        hsnCode: code,
                        hsnName: name,
                        hsnDescription: dto.hsnDescription ?? null,
                        hsnIsService: code.startsWith('99'),
                        hsnIsActive: dto.hsnIsActive ?? true,
                    },
                });
            }
            const payload = this.toPayload(after);
            await this.audit.logEntityChange({
                action: before ? 'update' : 'New',
                tableName: 'hsn master',
                screenName: 'HSN Codes',
                screenType: 'master',
                pk: String(after.hsnId),
                displayName: `${after.hsnCode} ${after.hsnName}`,
                originalRecord: before ? this.toPayload(before) : null,
                modifiedRecord: payload,
                userId: actor,
                notes: before ? 'HSN code updated' : 'HSN code added',
            }, tx);
            return payload;
        });
    }
    async get(queryDto) {
        const activeOnly = queryDto.activeOnly ?? true;
        const normalizedHsnCode = queryDto.hsnCode?.trim();
        const where = {};
        if (queryDto.hsnId !== undefined) {
            where.hsnId = queryDto.hsnId;
        }
        if (normalizedHsnCode) {
            where.hsnCode = {
                equals: normalizedHsnCode,
                mode: 'insensitive',
            };
        }
        if (activeOnly) {
            where.hsnIsActive = true;
        }
        const records = await this.prisma.hsnMaster.findMany({
            where,
            orderBy: [{ hsnCode: 'asc' }, { hsnId: 'asc' }],
            select: {
                hsnId: true,
                hsnCode: true,
                hsnName: true,
                hsnDescription: true,
                hsnIsService: true,
                hsnUqc: true,
                hsnIsActive: true,
                hsnRateOfTax: true,
            },
        });
        if ((queryDto.hsnId !== undefined || normalizedHsnCode) && records.length === 0) {
            const message = `HSN code not found for filters hsnId=${queryDto.hsnId ?? 'NA'}, hsnCode=${normalizedHsnCode ?? 'NA'}`;
            (0, module_shared_utils_1.throwNotFound)(message, queryDto.hsnId !== undefined ? 'hsnId' : 'hsnCode', message, hsn_code_master_error_codes_1.HsnCodeMasterErrorCode.NOT_FOUND);
        }
        const items = records.map((record) => this.toPayload(record));
        return {
            items,
            meta: {
                hsnId: queryDto.hsnId,
                hsnCode: normalizedHsnCode,
                activeOnly,
                count: items.length,
            },
        };
    }
    toPayload(record) {
        return {
            hsnId: record.hsnId,
            hsnCode: record.hsnCode,
            hsnName: record.hsnName,
            hsnDescription: record.hsnDescription,
            hsnIsService: record.hsnIsService,
            hsnUqc: record.hsnUqc,
            hsnIsActive: record.hsnIsActive,
            hsnRateOfTax: Number(record.hsnRateOfTax),
        };
    }
};
exports.HsnCodeMasterService = HsnCodeMasterService;
exports.HsnCodeMasterService = HsnCodeMasterService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService])
], HsnCodeMasterService);
//# sourceMappingURL=hsn-code-master.service.js.map