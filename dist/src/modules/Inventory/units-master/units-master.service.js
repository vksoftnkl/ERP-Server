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
exports.UnitsMasterService = void 0;
const common_1 = require("@nestjs/common");
const save_unit_dto_1 = require("./dto/save-unit.dto");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const master_tree_helper_1 = require("../utils/master-tree.helper");
const unit_error_codes_1 = require("./types/unit-error-codes");
const UNIT_TABLE_NAME = 'item_unit_master';
const UNIT_AUDIT_SCREEN_NAME = 'Units Master';
const UNIT_REFERENCES = [
    {
        table: 'inventory.item_unit_master',
        column: 'unit_base_unit_id',
        live: 'unit_is_deleted = false',
        label: 'pack units built on it',
    },
    {
        table: 'inventory.item_unit_conversion',
        column: 'iuc_unit_id',
        live: 'iuc_is_deleted = false',
        label: 'item unit conversions',
    },
    {
        table: 'inventory.item_unit_conversion',
        column: 'iuc_base_unit_id',
        live: 'iuc_is_deleted = false',
        label: 'item unit conversions (as their base unit)',
    },
    {
        table: 'inventory.item_master',
        column: 'item_base_unit_id',
        live: 'item_is_deleted = false',
        label: 'items (as their base unit)',
    },
    {
        table: 'inventory.item_master',
        column: 'item_count_unit_id',
        live: 'item_is_deleted = false',
        label: 'items (as their count unit)',
    },
    {
        table: 'inventory.item_group_master',
        column: 'itg_default_uom_id',
        live: 'itg_is_deleted = false',
        label: 'item groups (as their default unit)',
    },
    {
        table: 'inventory.item_category_master',
        column: 'category_default_uom_id',
        live: 'category_is_deleted = false',
        label: 'item categories (as their default unit)',
    },
];
const UNIT_DELETE_STATE = {
    label: 'unit',
    idField: 'unit_id',
    restoreRoute: '/units/restore',
    alreadyDeletedCode: unit_error_codes_1.UnitErrorCode.ALREADY_DELETED,
    notDeletedCode: unit_error_codes_1.UnitErrorCode.NOT_DELETED,
    inUseCode: unit_error_codes_1.UnitErrorCode.IN_USE,
};
const UQC_PATTERN = /^[A-Z]{3}$/;
let UnitsMasterService = class UnitsMasterService {
    prisma;
    auditLogService;
    requestContextService;
    constructor(prisma, auditLogService, requestContextService) {
        this.prisma = prisma;
        this.auditLogService = auditLogService;
        this.requestContextService = requestContextService;
    }
    async save(saveUnitDto) {
        if (saveUnitDto.unit_id) {
            return this.updateUnit(saveUnitDto);
        }
        return this.createUnit(saveUnitDto);
    }
    async getById(unitId) {
        const record = await this.prisma.unit.findFirst({
            where: { unit_id: unitId, unit_is_deleted: false },
            include: {
                baseUnit: { select: { unit_name: true } },
                gstUnit: { select: { itemGstUnitName: true } },
            },
        });
        if (!record) {
            (0, module_service_utils_1.throwInventoryNotFound)('Unit not found', 'unit_id', `No active unit found with id ${unitId}`, unit_error_codes_1.UnitErrorCode.NOT_FOUND);
        }
        const payload = this.toPayload(record, record.baseUnit?.unit_name ?? null, record.gstUnit?.itemGstUnitName ?? null);
        return {
            unit_id: payload.unit_id,
            unit_name: payload.unit_name,
            unit_alias: payload.unit_alias,
            unit_code: payload.unit_code,
            unit_code_name: payload.unit_code_name,
            unit_description: payload.unit_description,
            unit_decimal_count: payload.unit_decimal_count,
            unit_weight: payload.unit_weight,
            unit_loading: payload.unit_loading,
            unit_unloading: payload.unit_unloading,
            unit_attach_charge: payload.unit_attach_charge,
            unit_is_pack_unit: payload.unit_is_pack_unit,
            unit_base_unit_id: payload.unit_base_unit_id,
            unit_base_unit_name: payload.unit_base_unit_name,
            unit_conversion: payload.unit_conversion,
            unit_is_active: payload.unit_is_active,
        };
    }
    async softDelete(unitId) {
        return this.setDeleted(unitId, true);
    }
    async restore(unitId) {
        return this.setDeleted(unitId, false);
    }
    async setDeleted(unitId, wantDeleted) {
        try {
            return await this.prisma.$transaction(async (tx) => {
                const existing = await tx.unit.findFirst({
                    where: { unit_id: unitId },
                });
                if (!existing) {
                    (0, module_service_utils_1.throwInventoryNotFound)('Unit not found', 'unit_id', `No unit found with id ${unitId}`, unit_error_codes_1.UnitErrorCode.NOT_FOUND);
                }
                (0, master_tree_helper_1.assertDeleteState)(existing.unit_is_deleted, wantDeleted, UNIT_DELETE_STATE);
                if (wantDeleted) {
                    await (0, master_tree_helper_1.assertNoLiveReferences)(tx, UNIT_REFERENCES, unitId, UNIT_DELETE_STATE);
                }
                else {
                    await this.assertNameFree(tx, existing.unit_name, unitId);
                }
                if (!wantDeleted && existing.unit_base_unit_id) {
                    const base = await tx.unit.findFirst({
                        where: { unit_id: existing.unit_base_unit_id, unit_is_deleted: false },
                        select: { unit_id: true },
                    });
                    if (!base) {
                        (0, module_service_utils_1.throwInventoryConflict)('The base unit is deleted', [
                            {
                                field: 'unit_base_unit_id',
                                code: unit_error_codes_1.UnitErrorCode.BASE_DELETED,
                                message: `Restore base unit ${existing.unit_base_unit_id} first.`,
                            },
                        ]);
                    }
                }
                const wasDeleted = existing.unit_is_deleted;
                const nextDeleted = wantDeleted;
                const modifiedOn = new Date();
                const userId = this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR;
                const result = await tx.unit.updateMany({
                    where: { unit_id: unitId, unit_is_deleted: wasDeleted },
                    data: {
                        unit_is_deleted: nextDeleted,
                        unit_modified_on: modifiedOn,
                        unit_modified_by: userId,
                    },
                });
                if (result.count === 0) {
                    (0, module_service_utils_1.throwInventoryNotFound)('Unit not found', 'unit_id', `No unit found with id ${unitId}`, unit_error_codes_1.UnitErrorCode.NOT_FOUND);
                }
                const originalRecord = this.toPayload(existing);
                const modifiedRecord = this.toPayload({
                    ...existing,
                    unit_is_deleted: nextDeleted,
                    unit_modified_on: modifiedOn,
                    unit_modified_by: userId,
                });
                await this.auditLogService.logEntityChange({
                    action: nextDeleted ? 'cancel' : 'update',
                    tableName: UNIT_TABLE_NAME,
                    screenName: UNIT_AUDIT_SCREEN_NAME,
                    screenType: 'master',
                    pk: unitId,
                    displayName: existing.unit_name,
                    originalRecord,
                    modifiedRecord,
                    userId,
                    notes: nextDeleted ? 'Unit soft deleted' : 'Unit restored',
                }, tx);
                return { unit_id: unitId, deleted: nextDeleted };
            });
        }
        catch (error) {
            this.handleWriteError(error);
            throw error;
        }
    }
    async createUnit(saveUnitDto) {
        const baseUnitId = saveUnitDto.unit_base_unit_id ?? null;
        const conversion = saveUnitDto.unit_conversion ?? null;
        this.validateConversionRules(baseUnitId, conversion);
        this.validatePackRule(saveUnitDto.unit_is_pack_unit ?? false, baseUnitId);
        const now = new Date();
        const createdBy = (0, module_service_utils_1.resolveActor)(saveUnitDto.unit_created_by, this.requestContextService.getUserId());
        const data = {
            unit_name: saveUnitDto.unit_name.trim(),
            unit_created_on: now,
            unit_created_by: createdBy,
        };
        this.applyOptionalFields(data, saveUnitDto);
        if (saveUnitDto.unit_decimal_count === undefined || saveUnitDto.unit_decimal_count === null) {
            data.unit_decimal_count = save_unit_dto_1.NEW_UNIT_DECIMAL_COUNT;
        }
        try {
            return await this.prisma.$transaction(async (tx) => {
                await this.assertReferences(tx, saveUnitDto, null);
                await this.assertNameFree(tx, data.unit_name, null);
                const created = await tx.unit.create({ data });
                const payload = this.toPayload(created);
                await this.auditLogService.logEntityChange({
                    action: 'New',
                    tableName: UNIT_TABLE_NAME,
                    screenName: UNIT_AUDIT_SCREEN_NAME,
                    screenType: 'master',
                    pk: payload.unit_id,
                    displayName: payload.unit_name,
                    originalRecord: null,
                    modifiedRecord: payload,
                    userId: createdBy,
                    notes: 'Unit created',
                }, tx);
                return payload;
            });
        }
        catch (error) {
            this.handleWriteError(error);
            throw error;
        }
    }
    async updateUnit(saveUnitDto) {
        const unitId = saveUnitDto.unit_id;
        try {
            return await this.prisma.$transaction(async (tx) => {
                const existing = await tx.unit.findFirst({
                    where: { unit_id: unitId, unit_is_deleted: false },
                });
                if (!existing) {
                    (0, module_service_utils_1.throwInventoryNotFound)('Unit not found', 'unit_id', `No active unit found with id ${unitId}`, unit_error_codes_1.UnitErrorCode.NOT_FOUND);
                }
                const baseUnitId = saveUnitDto.unit_base_unit_id !== undefined
                    ? (saveUnitDto.unit_base_unit_id ?? null)
                    : existing.unit_base_unit_id;
                const conversion = saveUnitDto.unit_conversion !== undefined
                    ? (saveUnitDto.unit_conversion ?? null)
                    : (0, module_service_utils_1.toNullableNumber)(existing.unit_conversion);
                if (baseUnitId !== null && baseUnitId === unitId) {
                    (0, module_service_utils_1.throwInventoryBadRequest)('Validation error', [
                        {
                            field: 'unit_base_unit_id',
                            code: unit_error_codes_1.UnitErrorCode.SELF_BASE,
                            message: 'unit_base_unit_id cannot be same as unit_id',
                        },
                    ]);
                }
                this.validateConversionRules(baseUnitId, conversion);
                this.validatePackRule(saveUnitDto.unit_is_pack_unit ?? existing.unit_is_pack_unit, baseUnitId);
                await this.assertReferences(tx, saveUnitDto, existing);
                const unitName = saveUnitDto.unit_name.trim();
                if (unitName.toLowerCase() !== existing.unit_name.toLowerCase()) {
                    await this.assertNameFree(tx, unitName, unitId);
                }
                const data = {
                    unit_name: unitName,
                    unit_modified_on: new Date(),
                    unit_modified_by: (0, module_service_utils_1.resolveActor)(saveUnitDto.unit_modified_by, this.requestContextService.getUserId()),
                };
                this.applyOptionalFields(data, saveUnitDto);
                const updated = await tx.unit.update({ where: { unit_id: unitId }, data });
                const payload = this.toPayload(updated);
                await this.auditLogService.logEntityChange({
                    action: 'update',
                    tableName: UNIT_TABLE_NAME,
                    screenName: UNIT_AUDIT_SCREEN_NAME,
                    screenType: 'master',
                    pk: unitId,
                    displayName: payload.unit_name,
                    originalRecord: this.toPayload(existing),
                    modifiedRecord: payload,
                    userId: payload.unit_modified_by,
                    notes: 'Unit updated',
                }, tx);
                return payload;
            });
        }
        catch (error) {
            this.handleWriteError(error);
            throw error;
        }
    }
    validateConversionRules(baseUnitId, conversion) {
        if (baseUnitId !== null) {
            if (conversion === null || conversion === undefined) {
                (0, module_service_utils_1.throwInventoryBadRequest)('Validation error', [
                    {
                        field: 'unit_conversion',
                        code: unit_error_codes_1.UnitErrorCode.TO_BASE_REQUIRED,
                        message: 'unit_conversion is required when unit_base_unit_id is set',
                    },
                ]);
            }
            if (Number(conversion) <= 0) {
                (0, module_service_utils_1.throwInventoryBadRequest)('Validation error', [
                    {
                        field: 'unit_conversion',
                        code: unit_error_codes_1.UnitErrorCode.TO_BASE_NOT_POSITIVE,
                        message: 'unit_conversion must be greater than 0',
                    },
                ]);
            }
        }
    }
    validatePackRule(isPackUnit, baseUnitId) {
        if (isPackUnit && baseUnitId === null) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Validation error', [
                {
                    field: 'unit_is_pack_unit',
                    code: unit_error_codes_1.UnitErrorCode.PACK_BASE_REQUIRED,
                    message: 'A pack unit needs unit_base_unit_id and unit_conversion.',
                },
            ]);
        }
    }
    async assertReferences(tx, saveUnitDto, existing) {
        const code = saveUnitDto.unit_code;
        if (code && code !== existing?.unit_code) {
            const gstUnit = await tx.itemGstUnits.findUnique({
                where: { itemGstUnitCode: code },
                select: { itemGstUnitId: true },
            });
            if (!gstUnit) {
                (0, module_service_utils_1.throwInventoryBadRequest)('Validation error', [
                    {
                        field: 'unit_code',
                        code: unit_error_codes_1.UnitErrorCode.CODE_NOT_FOUND,
                        message: `No GST unit has the code "${code}".`,
                    },
                ]);
            }
        }
        const baseUnitId = saveUnitDto.unit_base_unit_id;
        if (baseUnitId && baseUnitId !== existing?.unit_base_unit_id) {
            const base = await tx.unit.findFirst({
                where: { unit_id: baseUnitId, unit_is_deleted: false },
                select: { unit_id: true },
            });
            if (!base) {
                (0, module_service_utils_1.throwInventoryBadRequest)('Validation error', [
                    {
                        field: 'unit_base_unit_id',
                        code: unit_error_codes_1.UnitErrorCode.BASE_NOT_FOUND,
                        message: `No live unit has the id ${baseUnitId}.`,
                    },
                ]);
            }
        }
    }
    async assertNameFree(tx, unitName, unitId) {
        const folded = unitName.toLowerCase();
        await tx.$queryRaw `
      SELECT count(pg_advisory_xact_lock(hashtext('inventory.item_unit_master.unit_name'), hashtext(${folded})))::int AS locked
    `;
        const [clash] = await tx.$queryRaw `
      SELECT unit_id::text, unit_name
        FROM inventory.item_unit_master
       WHERE lower(unit_name) = ${folded}
         AND unit_is_deleted = false
         AND (${unitId}::uuid IS NULL OR unit_id <> ${unitId}::uuid)
       LIMIT 1
    `;
        if (clash) {
            (0, module_service_utils_1.throwInventoryConflict)('Unit name already exists', [
                {
                    field: 'unit_name',
                    code: unit_error_codes_1.UnitErrorCode.NAME_TAKEN,
                    message: `Unit "${clash.unit_name}" (${clash.unit_id}) already has this name.`,
                },
            ]);
        }
    }
    applyOptionalFields(data, saveUnitDto) {
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_alias'))
            data.unit_alias = saveUnitDto.unit_alias;
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_code')) {
            data.unit_code = saveUnitDto.unit_code;
            if (saveUnitDto.unit_code !== undefined) {
                const code = saveUnitDto.unit_code?.trim().toUpperCase() ?? '';
                data.unitUqc = UQC_PATTERN.test(code) ? code : null;
            }
        }
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_description'))
            data.unit_description = saveUnitDto.unit_description;
        if (saveUnitDto.unit_decimal_count !== undefined && saveUnitDto.unit_decimal_count !== null)
            data.unit_decimal_count = saveUnitDto.unit_decimal_count;
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_weight'))
            data.unit_weight = saveUnitDto.unit_weight;
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_loading'))
            data.unit_loading = saveUnitDto.unit_loading;
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_unloading'))
            data.unit_unloading = saveUnitDto.unit_unloading;
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_attach_charge'))
            data.unit_attach_charge = saveUnitDto.unit_attach_charge;
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_is_pack_unit'))
            data.unit_is_pack_unit = saveUnitDto.unit_is_pack_unit;
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_base_unit_id'))
            data.unit_base_unit_id = saveUnitDto.unit_base_unit_id;
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_conversion'))
            data.unit_conversion = saveUnitDto.unit_conversion;
        if ((0, module_service_utils_1.hasOwnProperty)(saveUnitDto, 'unit_is_active'))
            data.unit_is_active = saveUnitDto.unit_is_active;
    }
    toPayload(record, baseUnitName = null, unitCodeName = null) {
        return {
            unit_id: record.unit_id,
            unit_name: record.unit_name,
            unit_alias: record.unit_alias,
            unit_code: record.unit_code,
            unit_code_name: unitCodeName,
            unit_description: record.unit_description,
            unit_decimal_count: record.unit_decimal_count,
            unit_weight: (0, module_service_utils_1.toNullableNumber)(record.unit_weight),
            unit_loading: (0, module_service_utils_1.toNullableNumber)(record.unit_loading),
            unit_unloading: (0, module_service_utils_1.toNullableNumber)(record.unit_unloading),
            unit_attach_charge: (0, module_service_utils_1.toNullableNumber)(record.unit_attach_charge),
            unit_is_pack_unit: record.unit_is_pack_unit,
            unit_base_unit_id: record.unit_base_unit_id,
            unit_base_unit_name: baseUnitName,
            unit_conversion: (0, module_service_utils_1.toNullableNumber)(record.unit_conversion),
            unit_is_active: record.unit_is_active,
            unit_is_deleted: record.unit_is_deleted,
            unit_sync_date: record.unit_sync_date ? record.unit_sync_date.toISOString() : null,
            unit_created_on: record.unit_created_on.toISOString(),
            unit_created_by: record.unit_created_by,
            unit_modified_on: record.unit_modified_on.toISOString(),
            unit_modified_by: record.unit_modified_by,
        };
    }
    handleWriteError(error) {
        (0, module_service_utils_1.throwOnUniqueConstraintError)(error, 'Unit name already exists', [
            {
                field: 'unit_name',
                code: unit_error_codes_1.UnitErrorCode.NAME_TAKEN,
                message: 'Duplicate unit_name is not allowed',
            },
        ]);
    }
};
exports.UnitsMasterService = UnitsMasterService;
exports.UnitsMasterService = UnitsMasterService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService])
], UnitsMasterService);
//# sourceMappingURL=units-master.service.js.map