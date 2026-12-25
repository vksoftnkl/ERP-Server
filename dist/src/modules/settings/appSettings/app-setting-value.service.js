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
exports.AppSettingValueService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const app_settings_validation_1 = require("./app-settings.validation");
const app_settings_api_types_1 = require("./types/app-settings-api.types");
const app_settings_error_codes_1 = require("./types/app-settings-error-codes");
const purchase_unknown_supplier_1 = require("../../purchase/common/purchase-unknown-supplier");
const APP_SETTING_VALUE_TABLE_NAME = 'app setting value';
const APP_SETTING_VALUE_AUDIT_SCREEN_NAME = 'App Settings';
const APP_SETTING_VALUE_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
const SCOPE_ID_LABEL = {
    asvCompanyId: 'company',
    asvBranchId: 'branch',
    asvDeviceId: 'device',
    asvUserId: 'user',
};
let AppSettingValueService = class AppSettingValueService {
    prisma;
    auditLogService;
    requestContextService;
    constructor(prisma, auditLogService, requestContextService) {
        this.prisma = prisma;
        this.auditLogService = auditLogService;
        this.requestContextService = requestContextService;
    }
    async save(saveDtos) {
        return this.prisma.$transaction(async (tx) => {
            const payloads = [];
            for (const [index, saveDto] of saveDtos.entries()) {
                payloads.push(await this.saveOne(tx, saveDto, index));
            }
            const shiftTargets = new Map();
            for (const [index, payload] of payloads.entries()) {
                if ((0, app_settings_validation_1.isShiftStartKey)(payload.asvSettingKey)) {
                    const target = {
                        scope: payload.asvScope,
                        companyId: payload.asvCompanyId,
                        branchId: payload.asvBranchId,
                    };
                    shiftTargets.set(`${target.scope}:${target.companyId ?? target.branchId ?? ''}`, {
                        target,
                        index,
                    });
                }
            }
            for (const { target, index } of shiftTargets.values()) {
                await this.ensureShiftOrder(tx, target, this.fieldPath(index, 'asvValue'));
            }
            return payloads;
        }, APP_SETTING_VALUE_TRANSACTION_OPTIONS);
    }
    async saveOne(tx, saveDto, index) {
        try {
            return saveDto.asvId
                ? await this.updateValue(tx, saveDto, index)
                : await this.upsertValue(tx, saveDto, index);
        }
        catch (error) {
            (0, module_service_utils_1.throwOnUniqueConstraintError)(error, 'Override already exists', [
                {
                    field: this.fieldPath(index, 'asvScope'),
                    code: app_settings_error_codes_1.AppSettingsErrorCode.OVERRIDE_EXISTS,
                    message: `An override for "${saveDto.asvSettingKey}" already exists on this ` +
                        `${saveDto.asvScope} target`,
                },
            ]);
            throw error;
        }
    }
    async softDelete(asvId) {
        return this.prisma.$transaction(async (tx) => {
            const existing = await tx.appSettingValue.findFirst({
                where: { asvId, asvIsDeleted: false },
            });
            if (!existing) {
                this.throwNotFound(asvId);
            }
            if (existing.asvSettingKey === app_settings_validation_1.GRN_UNKNOWN_SUPPLIER_SETTING_KEY) {
                await this.ensureUnknownSupplierFree(tx, existing.asvValue, await this.unknownSupplierAbove(tx, existing.asvCompanyId), existing.asvCompanyId, 'asvId');
            }
            const actor = this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR;
            const deleted = await tx.appSettingValue.update({
                where: { asvId },
                data: { asvIsDeleted: true, asvModifiedOn: new Date(), asvModifiedBy: actor },
            });
            await this.auditOverride(tx, {
                action: 'cancel',
                before: existing,
                after: deleted,
                actor,
                notes: `Override reset to the ${existing.asvScope} layer above`,
            });
            if ((0, app_settings_validation_1.isShiftStartKey)(existing.asvSettingKey)) {
                await this.ensureShiftOrder(tx, {
                    scope: existing.asvScope,
                    companyId: existing.asvCompanyId,
                    branchId: existing.asvBranchId,
                }, 'asvId');
            }
            return { asvId, asvSettingKey: existing.asvSettingKey, deleted: true };
        });
    }
    async resolveEffective(scope) {
        const rows = await this.prisma.$queryRaw `
      SELECT *
      FROM public.fn_app_settings_effective(
        ${scope.companyId ?? null}::uuid,
        ${scope.branchId ?? null}::uuid,
        ${scope.deviceId ?? null}::uuid,
        ${scope.userId ?? null}::uuid)`;
        return rows.map((row) => this.toEffectiveItem(row));
    }
    toEffectiveItem(row) {
        return {
            asdId: row.out_asd_id,
            asdKey: row.out_asd_key,
            asdModule: row.out_asd_module,
            asdGroup: row.out_asd_group,
            asdLabel: row.out_asd_label,
            asdDescription: row.out_asd_description,
            asdDataType: row.out_asd_data_type,
            asdDefaultValue: row.out_asd_default_value,
            asdAllowedValues: (0, app_settings_validation_1.toAllowedValues)(row.out_asd_allowed_values),
            asdMinValue: (0, module_service_utils_1.toNullableNumber)(row.out_asd_min_value),
            asdMaxValue: (0, module_service_utils_1.toNullableNumber)(row.out_asd_max_value),
            asdMaxScope: row.out_asd_max_scope,
            asdSortOrder: row.out_asd_sort_order,
            asdNeedsRelogin: row.out_asd_needs_relogin,
            source: row.out_source,
            value: row.out_effective_value,
            override: row.out_asv_id === null
                ? null
                : {
                    asvId: row.out_asv_id,
                    asvScope: row.out_asv_scope,
                    asvCompanyId: row.out_asv_company_id,
                    asvBranchId: row.out_asv_branch_id,
                    asvDeviceId: row.out_asv_device_id,
                    asvUserId: row.out_asv_user_id,
                    asvValue: row.out_asv_value,
                    asvRemarks: row.out_asv_remarks,
                    asvSyncDate: row.out_asv_sync_date ? row.out_asv_sync_date.toISOString() : null,
                    asvCreatedOn: row.out_asv_created_on.toISOString(),
                    asvCreatedBy: row.out_asv_created_by,
                    asvModifiedOn: row.out_asv_modified_on ? row.out_asv_modified_on.toISOString() : null,
                    asvModifiedBy: row.out_asv_modified_by,
                },
        };
    }
    async upsertValue(tx, saveDto, index) {
        const asvSettingKey = this.requireField(saveDto.asvSettingKey, 'asvSettingKey', index);
        const asvScope = this.requireScope(saveDto.asvScope, index);
        const target = this.resolveTarget(asvScope, saveDto, index);
        const now = new Date();
        const actor = (0, module_service_utils_1.resolveActor)(saveDto.asvCreatedBy, this.requestContextService.getUserId());
        const def = await this.loadWritableDef(tx, asvSettingKey, index);
        this.ensureScopeIsPermitted(asvScope, def, index);
        await this.ensureTargetExists(tx, target, index);
        const value = (0, app_settings_validation_1.normalizeKeyedValue)(def.asdKey, (0, module_service_utils_1.normalizeNullableString)(saveDto.asvValue) ?? null);
        this.ensureValueIsAllowed(value, def, index);
        await this.ensureBulkGodown(tx, def.asdKey, value, asvScope, target.asvBranchId, index);
        await this.ensureEmptyBagItem(tx, def.asdKey, value, target.asvCompanyId, index);
        await this.ensureUnknownSupplier(tx, def.asdKey, value, target.asvCompanyId, index);
        const existing = await tx.appSettingValue.findFirst({
            where: { asvSettingKey, asvIsDeleted: false, ...target },
        });
        if (existing) {
            return this.applyUpdate(tx, existing, saveDto, value, actor, 'Override updated');
        }
        const created = await tx.appSettingValue.create({
            data: {
                asvSettingKey,
                asvScope,
                ...target,
                asvValue: value,
                asvRemarks: (0, module_service_utils_1.normalizeNullableString)(saveDto.asvRemarks) ?? null,
                asvCreatedOn: now,
                asvCreatedBy: actor,
                ...(saveDto.asvSyncDate !== undefined && { asvSyncDate: saveDto.asvSyncDate }),
            },
        });
        const payload = this.toPayload(created);
        await this.auditOverride(tx, {
            action: 'New',
            before: null,
            after: created,
            actor,
            notes: `${asvScope} override set`,
            label: def.asdLabel,
        });
        return payload;
    }
    async updateValue(tx, saveDto, index) {
        const asvId = saveDto.asvId;
        const actor = (0, module_service_utils_1.resolveActor)(saveDto.asvModifiedBy, this.requestContextService.getUserId());
        const existing = await tx.appSettingValue.findFirst({
            where: { asvId, asvIsDeleted: false },
        });
        if (!existing) {
            this.throwNotFound(asvId, index);
        }
        this.ensureTargetIsUnchanged(saveDto, existing, index);
        const def = await this.loadWritableDef(tx, existing.asvSettingKey, index);
        this.ensureScopeIsPermitted(existing.asvScope, def, index);
        const value = saveDto.asvValue !== undefined
            ? (0, app_settings_validation_1.normalizeKeyedValue)(def.asdKey, (0, module_service_utils_1.normalizeNullableString)(saveDto.asvValue) ?? null)
            : existing.asvValue;
        this.ensureValueIsAllowed(value, def, index);
        await this.ensureBulkGodown(tx, def.asdKey, value, existing.asvScope, existing.asvBranchId, index);
        await this.ensureEmptyBagItem(tx, def.asdKey, value, existing.asvCompanyId, index);
        await this.ensureUnknownSupplier(tx, def.asdKey, value, existing.asvCompanyId, index, { from: existing.asvValue });
        return this.applyUpdate(tx, existing, saveDto, value, actor, 'Override updated');
    }
    async applyUpdate(tx, existing, saveDto, value, actor, notes) {
        const data = {
            asvValue: value,
            asvModifiedOn: new Date(),
            asvModifiedBy: actor,
            ...(saveDto.asvRemarks !== undefined && {
                asvRemarks: (0, module_service_utils_1.normalizeNullableString)(saveDto.asvRemarks) ?? null,
            }),
            ...(saveDto.asvSyncDate !== undefined && { asvSyncDate: saveDto.asvSyncDate }),
        };
        const updated = await tx.appSettingValue.update({ where: { asvId: existing.asvId }, data });
        const payload = this.toPayload(updated);
        await this.auditOverride(tx, {
            action: 'update',
            before: existing,
            after: updated,
            actor,
            notes,
        });
        return payload;
    }
    async auditOverride(tx, change) {
        const { after } = change;
        const label = change.label ??
            (await tx.appSettingDef.findFirst({
                where: { asdKey: after.asvSettingKey },
                select: { asdLabel: true },
            }))?.asdLabel ??
            null;
        const target = await this.describeTarget(tx, after);
        const branchId = after.asvBranchId ?? target.branchId ?? this.requestContextService.getBranchId();
        const settingName = label?.trim() || after.asvSettingKey;
        const withLabel = (record) => ({
            ...this.toPayload(record),
            asdLabel: settingName,
        });
        await this.auditLogService.logEntityChange({
            action: change.action,
            tableName: APP_SETTING_VALUE_TABLE_NAME,
            screenName: APP_SETTING_VALUE_AUDIT_SCREEN_NAME,
            screenType: 'settings',
            pk: after.asvId,
            displayName: target.name
                ? `${settingName} @ ${target.scope}: ${target.name}`
                : `${settingName} @ ${target.scope}`,
            originalRecord: change.before ? withLabel(change.before) : null,
            modifiedRecord: withLabel(after),
            userId: change.actor,
            ...(branchId ? { branchId } : {}),
            notes: change.notes,
        }, tx);
    }
    async describeTarget(tx, record) {
        const scope = record.asvScope.charAt(0) + record.asvScope.slice(1).toLowerCase();
        if (record.asvCompanyId) {
            const company = await tx.company.findFirst({
                where: { compId: record.asvCompanyId },
                select: { compName: true },
            });
            return { scope, name: company?.compName ?? record.asvCompanyId, branchId: null };
        }
        if (record.asvBranchId) {
            const branch = await tx.branchMaster.findFirst({
                where: { brId: record.asvBranchId },
                select: { brName: true },
            });
            return { scope, name: branch?.brName ?? record.asvBranchId, branchId: record.asvBranchId };
        }
        if (record.asvDeviceId) {
            const device = await tx.deviceMaster.findFirst({
                where: { devId: record.asvDeviceId },
                select: { devDeviceName: true, devCode: true, devDeviceUid: true, devBranchId: true },
            });
            return {
                scope,
                name: device ? (0, audit_log_service_1.deviceDisplayName)(device) : record.asvDeviceId,
                branchId: device?.devBranchId ?? null,
            };
        }
        if (record.asvUserId) {
            const user = await tx.userMaster.findFirst({
                where: { usrId: record.asvUserId },
                select: { usrDisplayName: true, usrLoginName: true },
            });
            return {
                scope,
                name: user ? user.usrDisplayName?.trim() || user.usrLoginName : record.asvUserId,
                branchId: null,
            };
        }
        return { scope, name: null, branchId: null };
    }
    async loadWritableDef(tx, asvSettingKey, index) {
        const def = await tx.appSettingDef.findFirst({
            where: { asdKey: asvSettingKey, asdIsDeleted: false },
        });
        if (!def) {
            (0, module_service_utils_1.throwSettingsBadRequest)('Unknown setting', [
                {
                    field: this.fieldPath(index, 'asvSettingKey'),
                    code: app_settings_error_codes_1.AppSettingsErrorCode.UNKNOWN_KEY,
                    message: `No setting exists with key "${asvSettingKey}"`,
                },
            ]);
        }
        if (!def.asdIsActive) {
            (0, module_service_utils_1.throwSettingsConflict)('Setting is retired', [
                {
                    field: this.fieldPath(index, 'asvSettingKey'),
                    code: app_settings_error_codes_1.AppSettingsErrorCode.RETIRED,
                    message: `"${asvSettingKey}" has been retired and can no longer be overridden`,
                },
            ]);
        }
        return def;
    }
    ensureScopeIsPermitted(asvScope, def, index) {
        if (!(0, app_settings_validation_1.isScopeWithinMax)(asvScope, def.asdMaxScope)) {
            (0, module_service_utils_1.throwSettingsBadRequest)('Scope is too deep', [
                {
                    field: this.fieldPath(index, 'asvScope'),
                    code: app_settings_error_codes_1.AppSettingsErrorCode.SCOPE_TOO_DEEP,
                    message: `"${def.asdKey}" may not be overridden below ${def.asdMaxScope} scope ` +
                        `(asked for ${asvScope})`,
                },
            ]);
        }
    }
    ensureValueIsAllowed(value, def, index) {
        const details = (0, app_settings_validation_1.validateSettingValue)(value, {
            asdKey: def.asdKey,
            asdDataType: def.asdDataType,
            asdAllowedValues: (0, app_settings_validation_1.toAllowedValues)(def.asdAllowedValues),
            asdMinValue: (0, module_service_utils_1.toNullableNumber)(def.asdMinValue),
            asdMaxValue: (0, module_service_utils_1.toNullableNumber)(def.asdMaxValue),
        }, this.fieldPath(index, 'asvValue'));
        if (details.length > 0) {
            (0, module_service_utils_1.throwSettingsBadRequest)('Invalid setting value', details);
        }
        const keyed = (0, app_settings_validation_1.keyRuleErrors)(def.asdKey, value, this.fieldPath(index, 'asvValue'));
        if (keyed.length > 0) {
            (0, module_service_utils_1.throwUnprocessable)('Invalid setting value', keyed);
        }
        const time = (0, app_settings_validation_1.shiftTimeErrors)(def.asdKey, value, def.asdLabel, this.fieldPath(index, 'asvValue'));
        if (time.length > 0) {
            (0, module_service_utils_1.throwUnprocessable)('Invalid setting value', time);
        }
    }
    async ensureShiftOrder(tx, target, field) {
        for (const place of await this.shiftPlaces(tx, target)) {
            const rows = await tx.$queryRaw `
        SELECT e.out_asd_key AS "key", e.out_effective_value AS "value"
          FROM public.fn_app_settings_effective(
                 ${place.companyId}::uuid, ${place.branchId}::uuid, NULL::uuid, NULL::uuid) e
         WHERE e.out_asd_key IN (${app_settings_validation_1.SHIFT1_START_KEY}, ${app_settings_validation_1.SHIFT2_START_KEY})`;
            const shift1 = rows.find((row) => row.key === app_settings_validation_1.SHIFT1_START_KEY)?.value ?? null;
            const shift2 = rows.find((row) => row.key === app_settings_validation_1.SHIFT2_START_KEY)?.value ?? null;
            if ((0, app_settings_validation_1.shiftOrderOk)(shift1, shift2)) {
                continue;
            }
            const where = place.name ? `${place.scope} ${place.name}` : 'every company';
            (0, module_service_utils_1.throwUnprocessable)('Invalid setting value', [
                {
                    field,
                    code: app_settings_error_codes_1.AppSettingsErrorCode.SHIFT_ORDER,
                    message: `Shift 2 (${shift2}) must start after shift 1 (${shift1}) at ${where}: ` +
                        `${app_settings_validation_1.SHIFT2_START_KEY} must be later than ${app_settings_validation_1.SHIFT1_START_KEY}.`,
                    params: {
                        shift1: shift1 ?? '',
                        shift2: shift2 ?? '',
                        scope: place.scope,
                        name: place.name ?? '',
                    },
                },
            ]);
        }
    }
    async shiftPlaces(tx, target) {
        if (target.scope === app_settings_api_types_1.AppSettingScope.BRANCH && target.branchId) {
            return tx.$queryRaw `
        SELECT 'BRANCH' AS "scope", b.br_comp_id AS "companyId", b.br_id AS "branchId",
               b.br_name AS "name"
          FROM public.branch_master b
         WHERE b.br_id = ${target.branchId}::uuid`;
        }
        if (target.scope === app_settings_api_types_1.AppSettingScope.COMPANY && target.companyId) {
            return tx.$queryRaw `
        SELECT 'COMPANY' AS "scope", c.comp_id AS "companyId", NULL::uuid AS "branchId",
               c.comp_name AS "name", 0 AS "seq"
          FROM public.companys c
         WHERE c.comp_id = ${target.companyId}::uuid
        UNION ALL
        SELECT 'BRANCH', b.br_comp_id, b.br_id, b.br_name, 1
          FROM public.branch_master b
         WHERE b.br_comp_id = ${target.companyId}::uuid
           AND b.br_is_deleted = false
           AND EXISTS (SELECT 1 FROM public.app_setting_value v
                        WHERE v.asv_is_deleted = false
                          AND v.asv_scope = 'BRANCH'
                          AND v.asv_branch_id = b.br_id
                          AND v.asv_setting_key IN (${app_settings_validation_1.SHIFT1_START_KEY}, ${app_settings_validation_1.SHIFT2_START_KEY}))
         ORDER BY 5, 4`;
        }
        if (target.scope === app_settings_api_types_1.AppSettingScope.GLOBAL) {
            return tx.$queryRaw `
        SELECT 'GLOBAL' AS "scope", NULL::uuid AS "companyId", NULL::uuid AS "branchId",
               NULL::text AS "name", 0 AS "seq"
        UNION ALL
        SELECT 'COMPANY', c.comp_id, NULL::uuid, c.comp_name::text, 1
          FROM public.companys c
         WHERE EXISTS (SELECT 1 FROM public.app_setting_value v
                        WHERE v.asv_is_deleted = false
                          AND v.asv_scope = 'COMPANY'
                          AND v.asv_company_id = c.comp_id
                          AND v.asv_setting_key IN (${app_settings_validation_1.SHIFT1_START_KEY}, ${app_settings_validation_1.SHIFT2_START_KEY}))
        UNION ALL
        SELECT 'BRANCH', b.br_comp_id, b.br_id, b.br_name::text, 2
          FROM public.branch_master b
         WHERE b.br_is_deleted = false
           AND EXISTS (SELECT 1 FROM public.app_setting_value v
                        WHERE v.asv_is_deleted = false
                          AND v.asv_scope = 'BRANCH'
                          AND v.asv_branch_id = b.br_id
                          AND v.asv_setting_key IN (${app_settings_validation_1.SHIFT1_START_KEY}, ${app_settings_validation_1.SHIFT2_START_KEY}))
         ORDER BY 5, 4`;
        }
        return [];
    }
    async ensureBulkGodown(tx, key, value, scope, branchId, index) {
        if (key !== app_settings_validation_1.BULK_GODOWN_SETTING_KEY || value === null || value.trim() === '') {
            return;
        }
        const [row] = await tx.$queryRaw `
      SELECT g.gdl_branch_id                               AS "godownBranchId",
             (g.gdl_is_deleted = false AND g.gdl_is_active) AS "live",
             (SELECT br.br_name FROM public.branch_master br
               WHERE br.br_id = ${branchId}::uuid)           AS "branchName"
        FROM (SELECT 1) one
        LEFT JOIN inventory.godown_locations g ON g.gdl_id = ${value.trim()}::uuid`;
        const ok = scope === app_settings_api_types_1.AppSettingScope.BRANCH &&
            !!branchId &&
            row?.live === true &&
            row.godownBranchId === branchId;
        if (ok) {
            return;
        }
        const branch = scope === app_settings_api_types_1.AppSettingScope.BRANCH
            ? (row?.branchName ?? branchId ?? 'this branch')
            : 'every branch';
        (0, module_service_utils_1.throwUnprocessable)('Invalid setting value', [
            {
                field: this.fieldPath(index, 'asvValue'),
                code: app_settings_error_codes_1.AppSettingsErrorCode.BULK_GODOWN_INVALID,
                message: scope === app_settings_api_types_1.AppSettingScope.BRANCH
                    ? `${value} is not a live godown of ${branch}: ${key} takes one of that branch's godowns.`
                    : `${key} is set per branch (asvScope BRANCH): a godown belongs to one branch, not ${branch}.`,
                params: { branch },
            },
        ]);
    }
    async ensureEmptyBagItem(tx, key, value, companyId, index) {
        if (key !== app_settings_validation_1.EMPTY_BAG_ITEM_SETTING_KEY || value === null || value.trim() === '') {
            return;
        }
        const [row] = await tx.$queryRaw `
      SELECT i.item_name_en AS "name",
             (i.item_is_scrap AND i.item_is_active AND NOT i.item_is_deleted AND NOT i.item_is_service
              AND (${companyId}::uuid IS NULL OR i.item_company_id IS NULL OR i.item_company_id = ${companyId}::uuid)) AS "ok"
        FROM (SELECT 1) one
        LEFT JOIN inventory.item_master i ON i.item_id = ${value.trim()}::uuid`;
        if (row?.ok === true) {
            return;
        }
        const item = row?.name ?? value.trim();
        (0, module_service_utils_1.throwUnprocessable)('Invalid setting value', [
            {
                field: this.fieldPath(index, 'asvValue'),
                code: app_settings_error_codes_1.AppSettingsErrorCode.EMPTY_BAG_ITEM_INVALID,
                message: `${item} is not a live item ticked Scrap of this company: ${key} takes one (dropdown 85).`,
                params: { item },
            },
        ]);
    }
    async ensureUnknownSupplier(tx, key, value, companyId, index, opts = {}) {
        if (key !== app_settings_validation_1.GRN_UNKNOWN_SUPPLIER_SETTING_KEY) {
            return;
        }
        const next = (0, purchase_unknown_supplier_1.placeholderIdOf)(value);
        if (value !== null && value.trim() !== '') {
            const [row] = await tx.$queryRaw `
        SELECT s.sup_name AS "name",
               (s.sup_is_active AND NOT s.sup_is_deleted AND s.sup_company_id IS NULL) AS "ok"
          FROM (SELECT 1) one
          LEFT JOIN purchase.suppliers s ON s.sup_id = ${next}::uuid`;
            if (row?.ok !== true) {
                const supplier = row?.name ?? value.trim();
                (0, module_service_utils_1.throwUnprocessable)('Invalid setting value', [
                    {
                        field: this.fieldPath(index, 'asvValue'),
                        code: app_settings_error_codes_1.AppSettingsErrorCode.UNKNOWN_SUPPLIER_INVALID,
                        message: `${supplier} cannot be SUPPLIER NOT KNOWN: ${key} takes an active shared supplier (no company).`,
                        params: { supplier },
                    },
                ]);
            }
        }
        const from = opts.from !== undefined ? opts.from : await this.unknownSupplierAt(tx, companyId);
        if (next && next !== (0, purchase_unknown_supplier_1.placeholderIdOf)(from)) {
            await this.ensureUnknownSupplierHasNoHistory(tx, next, this.fieldPath(index, 'asvValue'));
        }
        await this.ensureUnknownSupplierFree(tx, from, next, companyId, this.fieldPath(index, 'asvValue'));
    }
    async ensureUnknownSupplierHasNoHistory(tx, supplierId, field) {
        const [h] = await tx.$queryRaw `
      WITH o AS (
        SELECT v.asv_scope, v.asv_company_id, lower(btrim(v.asv_value)) AS v
          FROM public.app_setting_value v
         WHERE v.asv_setting_key = ${app_settings_validation_1.GRN_UNKNOWN_SUPPLIER_SETTING_KEY} AND NOT v.asv_is_deleted
      ), served AS (
        SELECT c.comp_id
          FROM public.companys c
          LEFT JOIN o co ON co.asv_scope = 'COMPANY' AND co.asv_company_id = c.comp_id
         WHERE (CASE WHEN co.asv_company_id IS NOT NULL THEN co.v
                     WHEN EXISTS (SELECT 1 FROM o WHERE o.asv_scope = 'GLOBAL') THEN (SELECT o.v FROM o WHERE o.asv_scope = 'GLOBAL' LIMIT 1)
                     ELSE (SELECT lower(btrim(d.asd_default_value)) FROM public.app_setting_def d WHERE d.asd_key = ${app_settings_validation_1.GRN_UNKNOWN_SUPPLIER_SETTING_KEY}) END)
               = ${supplierId}
      )
      SELECT (SELECT s.sup_name FROM purchase.suppliers s WHERE s.sup_id = ${supplierId}::uuid) AS name,
             (SELECT count(*) FROM purchase.pur_order x WHERE x.po_supplier_id = ${supplierId}::uuid AND NOT x.po_is_deleted AND x.po_status <> 'CANCELLED'
                 AND x.po_company_id NOT IN (SELECT comp_id FROM served)) AS po,
             (SELECT count(*) FROM purchase.pur_grn x WHERE x.grn_supplier_id = ${supplierId}::uuid AND NOT x.grn_is_deleted AND x.grn_status <> 'CANCELLED'
                 AND x.grn_company_id NOT IN (SELECT comp_id FROM served)) AS grn,
             (SELECT count(*) FROM purchase.pur_invoice x WHERE x.pi_supplier_id = ${supplierId}::uuid AND NOT x.pi_is_deleted AND x.pi_status <> 'CANCELLED'
                 AND x.pi_company_id NOT IN (SELECT comp_id FROM served)) AS pi,
             (SELECT count(*) FROM purchase.pur_return x WHERE x.pr_supplier_id = ${supplierId}::uuid AND NOT x.pr_is_deleted AND x.pr_status <> 'CANCELLED'
                 AND x.pr_company_id NOT IN (SELECT comp_id FROM served)) AS pr,
             (SELECT count(*) FROM purchase.pur_shortage_receipt x WHERE x.psr_supplier_id = ${supplierId}::uuid AND NOT x.psr_is_deleted AND x.psr_status <> 'CANCELLED'
                 AND x.psr_company_id NOT IN (SELECT comp_id FROM served)) AS psr,
             (SELECT count(*) FROM purchase.pur_shortage x WHERE x.psh_supplier_id = ${supplierId}::uuid AND NOT x.psh_is_deleted
                 AND x.psh_company_id NOT IN (SELECT comp_id FROM served)) AS psh,
             (SELECT count(*) FROM accounts.acc_vouchers x WHERE x.av_ledger_id = ${supplierId}::uuid AND NOT x.av_is_deleted
                 AND x.av_company_id NOT IN (SELECT comp_id FROM served)) AS av,
             (SELECT count(*) FROM accounts.acc_opening_balance x WHERE x.op_ledger_id = ${supplierId}::uuid AND NOT x.op_is_deleted AND x.op_amount <> 0
                 AND x.op_company_id NOT IN (SELECT comp_id FROM served)) AS op,
             (SELECT count(*) FROM stock.stock_voucher_item x
                JOIN stock.stock_voucher v ON v.svh_id = x.svi_voucher_id AND v.svh_acc_year = x.svi_acc_year
               WHERE x.svi_supplier_id = ${supplierId}::uuid AND NOT x.svi_is_deleted AND NOT v.svh_is_deleted AND v.svh_status <> 'CANCELLED'
                 AND x.svi_company_id NOT IN (SELECT comp_id FROM served)) AS svi,
             (SELECT count(*) FROM stock.stock_lot x WHERE x.slt_supplier_id = ${supplierId}::uuid AND NOT x.slt_is_deleted
                 AND x.slt_company_id NOT IN (SELECT comp_id FROM served)) AS lot,
             (SELECT count(*) FROM purchase.pur_supplier_item x WHERE x.psi_supplier_id = ${supplierId}::uuid AND NOT x.psi_is_deleted
                 AND (x.psi_company_id IS NULL OR x.psi_company_id NOT IN (SELECT comp_id FROM served))) AS psi,
             (SELECT count(*) FROM inventory.item_master x WHERE x.item_supplier_id = ${supplierId}::uuid AND NOT x.item_is_deleted
                 AND (x.item_company_id IS NULL OR x.item_company_id NOT IN (SELECT comp_id FROM served))) AS item,
             (SELECT count(*) FROM accounts.acc_pdc_register x WHERE x.apd_party_id = ${supplierId}::uuid AND NOT x.apd_is_deleted AND x.apd_status <> 'CANCELLED'
                 AND x.apd_company_id NOT IN (SELECT comp_id FROM served)) AS pdc`;
        const kinds = [
            [h?.po, 'purchase order', 'purchase orders'], [h?.grn, 'GRN', 'GRNs'], [h?.pi, 'purchase bill', 'purchase bills'],
            [h?.pr, 'purchase return', 'purchase returns'], [h?.psr, 'Shortage Receipt', 'Shortage Receipts'], [h?.psh, 'shortage row', 'shortage rows'],
            [h?.av, 'voucher line', 'voucher lines'], [h?.op, 'opening balance', 'opening balances'],
            [h?.svi, 'stock voucher line', 'stock voucher lines'], [h?.lot, 'stock lot', 'stock lots'],
            [h?.psi, 'supplier–item row', 'supplier–item rows'], [h?.item, 'item (as its supplier)', 'items (as their supplier)'],
            [h?.pdc, 'post-dated cheque', 'post-dated cheques'],
        ];
        const hit = kinds.find(([n]) => Number(n ?? 0) > 0);
        if (!hit) {
            return;
        }
        const n = Number(hit[0]);
        const what = `${n} ${n === 1 ? hit[1] : hit[2]}`;
        const name = h?.name ?? supplierId;
        (0, module_service_utils_1.throwUnprocessable)('Invalid setting value', [
            {
                field,
                code: app_settings_error_codes_1.AppSettingsErrorCode.UNKNOWN_SUPPLIER_HAS_HISTORY,
                message: `${name} already has ${what} — SUPPLIER NOT KNOWN must be a supplier of its own: make a new shared supplier for it.`,
                params: { name, what },
            },
        ]);
    }
    async ensureUnknownSupplierFree(tx, fromValue, next, companyId, field) {
        const from = (0, purchase_unknown_supplier_1.placeholderIdOf)(fromValue);
        if (!from || from === (0, purchase_unknown_supplier_1.placeholderIdOf)(next)) {
            return;
        }
        const [used] = await tx.$queryRaw `
      SELECT count(*) AS "n", (SELECT s.sup_name FROM purchase.suppliers s WHERE s.sup_id = ${from}::uuid) AS "name"
        FROM purchase.pur_grn g
       WHERE g.grn_supplier_id = ${from}::uuid AND g.grn_status IN ('POSTED', 'DRAFT') AND NOT g.grn_is_deleted
         AND (g.grn_company_id = ${companyId}::uuid
              OR (${companyId}::uuid IS NULL AND NOT EXISTS (
                    SELECT 1 FROM public.app_setting_value v
                     WHERE v.asv_setting_key = ${app_settings_validation_1.GRN_UNKNOWN_SUPPLIER_SETTING_KEY} AND v.asv_scope = 'COMPANY'
                       AND v.asv_company_id = g.grn_company_id AND NOT v.asv_is_deleted)))`;
        const count = Number(used?.n ?? 0);
        if (count === 0) {
            return;
        }
        const name = used?.name ?? 'SUPPLIER NOT KNOWN';
        (0, module_service_utils_1.throwSettingsConflict)('Setting in use', [
            {
                field,
                code: app_settings_error_codes_1.AppSettingsErrorCode.UNKNOWN_SUPPLIER_IN_USE,
                message: `${count} GRN(s) are still under ${name} and not billed — bill them first, then change ${app_settings_validation_1.GRN_UNKNOWN_SUPPLIER_SETTING_KEY}.`,
                params: { count, name },
            },
        ]);
    }
    async unknownSupplierAt(tx, companyId) {
        const [row] = await tx.$queryRaw `
      SELECT out_effective_value AS "value"
        FROM public.fn_app_settings_effective(${companyId}::uuid, NULL::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = ${app_settings_validation_1.GRN_UNKNOWN_SUPPLIER_SETTING_KEY}`;
        return row?.value ?? null;
    }
    async unknownSupplierAbove(tx, companyId) {
        if (companyId) {
            return this.unknownSupplierAt(tx, null);
        }
        const [def] = await tx.$queryRaw `
      SELECT asd_default_value AS "value" FROM public.app_setting_def WHERE asd_key = ${app_settings_validation_1.GRN_UNKNOWN_SUPPLIER_SETTING_KEY}`;
        return def?.value ?? null;
    }
    resolveTarget(asvScope, saveDto, index) {
        const required = app_settings_api_types_1.APP_SETTING_SCOPE_ID_FIELD[asvScope];
        const target = {
            asvCompanyId: null,
            asvBranchId: null,
            asvDeviceId: null,
            asvUserId: null,
        };
        const details = [];
        for (const field of app_settings_api_types_1.APP_SETTING_SCOPE_ID_FIELDS) {
            const supplied = saveDto[field] ?? null;
            if (field === required) {
                if (!supplied) {
                    details.push({
                        field: this.fieldPath(index, field),
                        code: app_settings_error_codes_1.AppSettingsErrorCode.TARGET_ID_REQUIRED,
                        message: `${field} is required when asvScope is ${asvScope}`,
                    });
                    continue;
                }
                target[field] = supplied;
                continue;
            }
            if (supplied) {
                details.push({
                    field: this.fieldPath(index, field),
                    code: app_settings_error_codes_1.AppSettingsErrorCode.TARGET_ID_NOT_ALLOWED,
                    message: `${field} must be omitted when asvScope is ${asvScope} — an override carries the id ` +
                        'its scope names and nothing else',
                });
            }
        }
        if (details.length > 0) {
            (0, module_service_utils_1.throwSettingsBadRequest)('Invalid scope target', details);
        }
        return target;
    }
    ensureTargetIsUnchanged(saveDto, existing, index) {
        const details = [];
        if (saveDto.asvSettingKey && saveDto.asvSettingKey !== existing.asvSettingKey) {
            details.push({
                field: this.fieldPath(index, 'asvSettingKey'),
                code: app_settings_error_codes_1.AppSettingsErrorCode.TARGET_IMMUTABLE,
                message: `asvSettingKey cannot be changed (stored value is "${existing.asvSettingKey}")`,
            });
        }
        if (saveDto.asvScope && saveDto.asvScope !== existing.asvScope) {
            details.push({
                field: this.fieldPath(index, 'asvScope'),
                code: app_settings_error_codes_1.AppSettingsErrorCode.TARGET_IMMUTABLE,
                message: `asvScope cannot be changed (stored value is ${existing.asvScope})`,
            });
        }
        for (const field of app_settings_api_types_1.APP_SETTING_SCOPE_ID_FIELDS) {
            const supplied = saveDto[field];
            if (supplied !== undefined && (supplied ?? null) !== existing[field]) {
                details.push({
                    field: this.fieldPath(index, field),
                    code: app_settings_error_codes_1.AppSettingsErrorCode.TARGET_IMMUTABLE,
                    message: `${field} cannot be changed. Point an override somewhere else by resetting this one ` +
                        'and setting the new target',
                });
            }
        }
        if (details.length > 0) {
            (0, module_service_utils_1.throwSettingsBadRequest)('Override target is immutable', details);
        }
    }
    async ensureTargetExists(tx, target, index) {
        if (target.asvCompanyId) {
            const company = await tx.company.findFirst({
                where: { compId: target.asvCompanyId, compIsDeleted: false },
                select: { compId: true },
            });
            if (!company)
                this.throwMissingTarget('asvCompanyId', target.asvCompanyId, index);
        }
        if (target.asvBranchId) {
            const branch = await tx.branchMaster.findFirst({
                where: { brId: target.asvBranchId, brIsDeleted: false },
                select: { brId: true },
            });
            if (!branch)
                this.throwMissingTarget('asvBranchId', target.asvBranchId, index);
        }
        if (target.asvDeviceId) {
            const device = await tx.deviceMaster.findFirst({
                where: { devId: target.asvDeviceId, devIsDeleted: false },
                select: { devId: true },
            });
            if (!device)
                this.throwMissingTarget('asvDeviceId', target.asvDeviceId, index);
        }
        if (target.asvUserId) {
            const user = await tx.userMaster.findFirst({
                where: { usrId: target.asvUserId, usrIsDeleted: false },
                select: { usrId: true },
            });
            if (!user)
                this.throwMissingTarget('asvUserId', target.asvUserId, index);
        }
    }
    throwMissingTarget(field, id, index) {
        (0, module_service_utils_1.throwSettingsBadRequest)('Scope target does not exist', [
            {
                field: this.fieldPath(index, field),
                code: app_settings_error_codes_1.AppSettingsErrorCode.TARGET_NOT_FOUND,
                message: `No active ${SCOPE_ID_LABEL[field]} found with id ${id}`,
            },
        ]);
    }
    requireScope(asvScope, index) {
        if (!asvScope) {
            (0, module_service_utils_1.throwSettingsBadRequest)('Validation failed', [
                {
                    field: this.fieldPath(index, 'asvScope'),
                    code: app_settings_error_codes_1.AppSettingsErrorCode.FIELD_REQUIRED,
                    message: 'asvScope must be provided when setting an override',
                },
            ]);
        }
        return asvScope;
    }
    requireField(value, field, index) {
        const trimmed = value?.trim();
        if (!trimmed) {
            (0, module_service_utils_1.throwSettingsBadRequest)('Validation failed', [
                {
                    field: this.fieldPath(index, field),
                    code: app_settings_error_codes_1.AppSettingsErrorCode.FIELD_REQUIRED,
                    message: `${field} must be provided when setting an override`,
                },
            ]);
        }
        return trimmed;
    }
    fieldPath(index, field) {
        return `data[${index}].${field}`;
    }
    throwNotFound(asvId, index) {
        (0, module_service_utils_1.throwSettingsNotFound)('Override not found', index === undefined ? 'asvId' : this.fieldPath(index, 'asvId'), `No override found with id ${asvId}`, app_settings_error_codes_1.AppSettingsErrorCode.OVERRIDE_NOT_FOUND);
    }
    toPayload(record) {
        return {
            asvId: record.asvId,
            asvSettingKey: record.asvSettingKey,
            asvScope: record.asvScope,
            asvCompanyId: record.asvCompanyId,
            asvBranchId: record.asvBranchId,
            asvDeviceId: record.asvDeviceId,
            asvUserId: record.asvUserId,
            asvValue: record.asvValue,
            asvRemarks: record.asvRemarks,
            asvIsDeleted: record.asvIsDeleted,
            asvSyncDate: record.asvSyncDate ? record.asvSyncDate.toISOString() : null,
            asvCreatedOn: record.asvCreatedOn.toISOString(),
            asvCreatedBy: record.asvCreatedBy,
            asvModifiedOn: record.asvModifiedOn ? record.asvModifiedOn.toISOString() : null,
            asvModifiedBy: record.asvModifiedBy,
        };
    }
};
exports.AppSettingValueService = AppSettingValueService;
exports.AppSettingValueService = AppSettingValueService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService])
], AppSettingValueService);
//# sourceMappingURL=app-setting-value.service.js.map