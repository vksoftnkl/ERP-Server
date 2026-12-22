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
exports.EmployeeMasterService = exports.EMPLOYEE_NAME_LOOKUP_MENU_IDS = exports.EMPLOYEE_MASTER_MENU_ID = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const staff_advance_ledger_service_1 = require("./staff-advance-ledger.service");
const employee_master_error_codes_1 = require("./types/employee-master-error-codes");
const employee_master_values_1 = require("./types/employee-master-values");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const code_from_name_1 = require("../shared/code-from-name");
const code_series_lock_1 = require("../shared/code-series-lock");
const unique_violation_1 = require("../shared/unique-violation");
const rights_1 = require("../../../common/posting/rights");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const EMPLOYEE_MASTER_TABLE_NAME = 'emp_master';
const EMPLOYEE_MASTER_AUDIT_SCREEN_NAME = 'Employee Master';
exports.EMPLOYEE_MASTER_MENU_ID = 57;
exports.EMPLOYEE_NAME_LOOKUP_MENU_IDS = [99, 100, 260, 261];
const VALIDATION_FAILED_MESSAGE = 'Validation failed';
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const EMPLOYEE_MASTER_OPTIONAL_FIELDS = [
    'empBranchId',
    'empCode',
    'empAlias',
    'empMobile1',
    'empMobile2',
    'empEmail',
    'empAddr1',
    'empAddr2',
    'empAddr3',
    'empCity',
    'empDistrict',
    'empState',
    'empPincode',
    'empGender',
    'empMaritalStatus',
    'empBloodGroup',
    'empDob',
    'empDepartmentId',
    'empDesignationId',
    'empEmploymentType',
    'empStatus',
    'empJoinedOn',
    'empProbationEndOn',
    'empConfirmationOn',
    'empLeftOn',
    'empShiftId',
    'empAttConstraintId',
    'empHolidayGroupId',
    'empOvertimeAllowed',
    'empHasCommission',
    'empCommissionType',
    'empCommissionValue',
    'empSalaryAmount',
    'empBataAmount',
    'empKmBataAmount',
    'empPanNo',
    'empAadharNo',
    'empPfNo',
    'empEsiNo',
    'empUanNo',
    'empBankName',
    'empBankAccountNo',
    'empBankIfsc',
    'empEmergencyContactName',
    'empEmergencyContactPhone',
    'empPhotoUrl',
    'empPhoto',
    'empRemarks',
    'empIsActive',
];
let EmployeeMasterService = class EmployeeMasterService {
    prisma;
    auditLogService;
    requestContextService;
    staffAdvanceLedgers;
    constructor(prisma, auditLogService, requestContextService, staffAdvanceLedgers) {
        this.prisma = prisma;
        this.auditLogService = auditLogService;
        this.requestContextService = requestContextService;
        this.staffAdvanceLedgers = staffAdvanceLedgers;
    }
    async assertMenuRight(right, action, alsoMenus = []) {
        const userId = this.requestContextService.getUserId();
        if (userId) {
            for (const menuId of [exports.EMPLOYEE_MASTER_MENU_ID, ...alsoMenus]) {
                if ((await (0, rights_1.loadRights)(this.prisma, userId, menuId))[right])
                    return;
            }
        }
        const message = `This user may not ${action} (menu ${exports.EMPLOYEE_MASTER_MENU_ID}: the ${right} right is not granted)`;
        (0, module_shared_utils_1.throwForbidden)(message, [
            { field: 'menu', message, code: 'NO_MENU_RIGHT' },
        ]);
    }
    async save(saveEmployeeMasterDto) {
        await this.assertMenuRight(saveEmployeeMasterDto.empId ? 'edit' : 'create', saveEmployeeMasterDto.empId ? 'edit employees' : 'create employees');
        if (saveEmployeeMasterDto.empId) {
            return this.updateEmployee(saveEmployeeMasterDto);
        }
        return this.createEmployee(saveEmployeeMasterDto);
    }
    async getById(empId) {
        await this.assertMenuRight('view', 'view employees', exports.EMPLOYEE_NAME_LOOKUP_MENU_IDS);
        const record = await this.prisma.employeeMaster.findFirst({
            where: {
                empId,
                empIsDeleted: false,
            },
        });
        if (!record) {
            this.throwNotFound(empId);
        }
        const payload = this.toPayload(record);
        const relatedNames = await this.resolveRelatedNames(this.prisma, record);
        return { ...payload, ...relatedNames };
    }
    async resolveRelatedNames(client, record) {
        const [company, branch, department, designation, loanLedger] = await Promise.all([
            record.empCompanyId
                ? client.company.findFirst({
                    where: { compId: record.empCompanyId },
                    select: { compName: true },
                })
                : null,
            record.empBranchId
                ? client.branchMaster.findFirst({
                    where: { brId: record.empBranchId },
                    select: { brName: true },
                })
                : null,
            record.empDepartmentId
                ? client.employeeDepartment.findFirst({
                    where: { edptId: record.empDepartmentId },
                    select: { edptName: true },
                })
                : null,
            record.empDesignationId
                ? client.employeeDesignation.findFirst({
                    where: { edId: record.empDesignationId },
                    select: { edName: true },
                })
                : null,
            record.empLoanLedgerId
                ? client.accLedgerMaster.findFirst({
                    where: { ledId: record.empLoanLedgerId },
                    select: { ledName: true },
                })
                : null,
        ]);
        return {
            empCompanyName: company?.compName ?? null,
            empBranchName: branch?.brName ?? null,
            empDepartmentName: department?.edptName ?? null,
            empDesignationName: designation?.edName ?? null,
            empLoanLedgerName: loanLedger?.ledName ?? null,
        };
    }
    async assertNotInUse(tx, employee) {
        const vehicle = await tx.vehicleMaster.findFirst({
            where: { vehDriverId: employee.empId, vehIsDeleted: false },
            select: { vehVehicleNo: true },
        });
        if (vehicle) {
            (0, module_service_utils_1.throwUnprocessable)('Employee is a driver', [
                {
                    field: 'empId',
                    code: employee_master_error_codes_1.EmployeeMasterErrorCode.IN_USE_DRIVER,
                    message: `${employee.empName} is the driver of vehicle ${vehicle.vehVehicleNo}.`,
                    params: { employee: employee.empName, vehicle: vehicle.vehVehicleNo },
                },
            ]);
        }
        const user = await tx.userMaster.findFirst({
            where: { usrEmployeeId: employee.empId, usrIsDeleted: false },
            select: { usrLoginName: true },
        });
        if (user) {
            (0, module_service_utils_1.throwUnprocessable)('Employee is a user', [
                {
                    field: 'empId',
                    code: employee_master_error_codes_1.EmployeeMasterErrorCode.IN_USE_USER,
                    message: `${employee.empName} is linked to user ${user.usrLoginName}.`,
                    params: { employee: employee.empName, login: user.usrLoginName },
                },
            ]);
        }
    }
    async softDelete(empId) {
        await this.assertMenuRight('delete', 'delete employees');
        return this.prisma.$transaction(async (tx) => {
            const existing = await tx.employeeMaster.findFirst({
                where: {
                    empId,
                    empIsDeleted: false,
                },
            });
            if (!existing) {
                this.throwNotFound(empId);
            }
            await this.assertNotInUse(tx, existing);
            const ledger = await this.staffAdvanceLedgers.liveLedgerOf(tx, existing);
            if (ledger) {
                await this.staffAdvanceLedgers.ensureSettled(tx, existing, ledger);
            }
            const modifiedOn = new Date();
            const result = await tx.employeeMaster.updateMany({
                where: {
                    empId,
                    empIsDeleted: false,
                },
                data: {
                    empIsDeleted: true,
                    empIsActive: false,
                    empModifiedOn: modifiedOn,
                    empModifiedBy: this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR,
                },
            });
            if (result.count === 0) {
                this.throwNotFound(empId);
            }
            const ledgerRetired = ledger
                ? await this.staffAdvanceLedgers.retire(tx, ledger, this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR, modifiedOn)
                : false;
            const originalRecord = this.toPayload(existing);
            const modifiedRecord = this.toPayload({
                ...existing,
                empIsDeleted: true,
                empIsActive: false,
                empModifiedOn: modifiedOn,
                empModifiedBy: this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR,
            });
            await this.auditLogService.logEntityChange({
                action: 'cancel',
                tableName: EMPLOYEE_MASTER_TABLE_NAME,
                screenName: EMPLOYEE_MASTER_AUDIT_SCREEN_NAME,
                screenType: 'master',
                pk: empId,
                displayName: existing.empName,
                originalRecord,
                modifiedRecord,
                userId: this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR,
                notes: ledgerRetired
                    ? `Employee soft deleted with staff advance ledger "${ledger.ledName}"`
                    : 'Employee soft deleted',
            }, tx);
            return {
                empId,
                deleted: true,
            };
        });
    }
    async backfillStaffAdvanceLedgers() {
        await this.assertMenuRight('create', 'create staff advance ledgers');
        const pending = await this.prisma.employeeMaster.findMany({
            where: { empIsDeleted: false, empLoanLedgerId: null },
            select: { empId: true, empName: true },
            orderBy: { empCreatedOn: 'asc' },
        });
        const report = {
            walked: pending.length,
            created: [],
            failed: [],
        };
        for (const { empId, empName } of pending) {
            try {
                report.created.push(await this.provisionStaffAdvanceLedger(empId));
            }
            catch (error) {
                const response = error
                    .response;
                report.failed.push({
                    empId,
                    empName,
                    message: response?.errors?.[0]?.message ??
                        (error instanceof Error ? error.message : String(error)),
                });
            }
        }
        return report;
    }
    async provisionStaffAdvanceLedger(empId) {
        return this.prisma.$transaction(async (tx) => {
            const existing = await tx.employeeMaster.findFirst({
                where: { empId, empIsDeleted: false },
            });
            if (!existing) {
                this.throwNotFound(empId);
            }
            const actor = this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR;
            const settled = await this.staffAdvanceLedgers.settle(tx, existing, null, null);
            const updated = await tx.employeeMaster.update({
                where: { empId },
                data: { empModifiedOn: new Date(), empModifiedBy: actor },
            });
            const ledger = await tx.accLedgerMaster.findUniqueOrThrow({
                where: { ledId: settled.empLoanLedgerId },
                select: { ledId: true, ledName: true },
            });
            await this.auditLogService.logEntityChange({
                action: 'update',
                tableName: EMPLOYEE_MASTER_TABLE_NAME,
                screenName: EMPLOYEE_MASTER_AUDIT_SCREEN_NAME,
                screenType: 'master',
                pk: empId,
                displayName: existing.empName,
                originalRecord: this.toPayload(existing),
                modifiedRecord: this.toPayload(updated),
                userId: actor,
                notes: `Staff advance ledger "${ledger.ledName}" created (backfill, notes 95)`,
            }, tx);
            return { empId, empName: existing.empName, ledId: ledger.ledId, ledName: ledger.ledName };
        });
    }
    async createEmployee(saveEmployeeMasterDto) {
        try {
            return await this.prisma.$transaction(async (tx) => {
                const empName = this.normalizeRequiredValue(saveEmployeeMasterDto.empName, 'empName', employee_master_error_codes_1.EmployeeMasterErrorCode.NAME_REQUIRED);
                const empSalaryType = this.normalizeRequiredValue(saveEmployeeMasterDto.empSalaryType, 'empSalaryType', employee_master_error_codes_1.EmployeeMasterErrorCode.SALARY_TYPE_REQUIRED);
                const empCompanyId = saveEmployeeMasterDto.empCompanyId ?? this.requestContextService.getCompanyId() ?? null;
                await this.ensureCompanyExists(empCompanyId, tx);
                await this.ensureDepartmentExists(saveEmployeeMasterDto.empDepartmentId, tx);
                await this.ensureDesignationExists(saveEmployeeMasterDto.empDesignationId, tx);
                await (0, code_series_lock_1.lockCodeSeries)(tx, code_series_lock_1.EMPLOYEE_CODE_SERIES);
                const typedCode = (0, module_service_utils_1.normalizeNullableString)(saveEmployeeMasterDto.empCode) ?? null;
                await this.ensureCodeIsUnique(tx, typedCode);
                const empCode = typedCode ?? (await this.nextEmployeeCode(tx, empName));
                const now = new Date();
                const data = {
                    empCompanyId,
                    empName,
                    empSalaryType,
                    empCreatedOn: now,
                    empCreatedBy: this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR,
                };
                this.applyOptionalFields(data, saveEmployeeMasterDto);
                data.empCode = empCode;
                data.empStatus = this.statusOf(saveEmployeeMasterDto.empStatus);
                const created = await this.staffAdvanceLedgers.settle(tx, await tx.employeeMaster.create({ data }), null, saveEmployeeMasterDto.empLoanLedgerId);
                const payload = this.toPayload(created);
                await this.auditLogService.logEntityChange({
                    action: 'New',
                    tableName: EMPLOYEE_MASTER_TABLE_NAME,
                    screenName: EMPLOYEE_MASTER_AUDIT_SCREEN_NAME,
                    screenType: 'master',
                    pk: payload.empId,
                    displayName: payload.empName,
                    originalRecord: null,
                    modifiedRecord: payload,
                    userId: this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR,
                    notes: 'Employee created',
                }, tx);
                return payload;
            });
        }
        catch (error) {
            this.handleWriteError(error);
            throw error;
        }
    }
    async updateEmployee(saveEmployeeMasterDto) {
        const empId = saveEmployeeMasterDto.empId;
        try {
            return await this.prisma.$transaction(async (tx) => {
                const existing = await tx.employeeMaster.findFirst({
                    where: {
                        empId,
                        empIsDeleted: false,
                    },
                });
                if (!existing) {
                    this.throwNotFound(empId);
                }
                const empName = this.normalizeRequiredValue(saveEmployeeMasterDto.empName, 'empName', employee_master_error_codes_1.EmployeeMasterErrorCode.NAME_REQUIRED);
                const empSalaryType = this.normalizeRequiredValue(saveEmployeeMasterDto.empSalaryType, 'empSalaryType', employee_master_error_codes_1.EmployeeMasterErrorCode.SALARY_TYPE_REQUIRED);
                await this.ensureCompanyExists(saveEmployeeMasterDto?.empCompanyId, tx);
                await this.ensureDepartmentExists(saveEmployeeMasterDto.empDepartmentId, tx);
                await this.ensureDesignationExists(saveEmployeeMasterDto.empDesignationId, tx);
                const typedCode = (0, module_service_utils_1.normalizeNullableString)(saveEmployeeMasterDto.empCode);
                if (typedCode) {
                    await (0, code_series_lock_1.lockCodeSeries)(tx, code_series_lock_1.EMPLOYEE_CODE_SERIES);
                    await this.ensureCodeIsUnique(tx, typedCode, empId);
                }
                const data = {
                    empCompanyId: saveEmployeeMasterDto?.empCompanyId,
                    empName,
                    empSalaryType,
                    empModifiedOn: new Date(),
                    empModifiedBy: this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR,
                };
                this.applyOptionalFields(data, saveEmployeeMasterDto);
                if (typedCode !== undefined) {
                    data.empCode = typedCode;
                }
                if (saveEmployeeMasterDto.empStatus !== undefined) {
                    data.empStatus = this.statusOf(saveEmployeeMasterDto.empStatus);
                }
                const updated = await this.staffAdvanceLedgers.settle(tx, await tx.employeeMaster.update({
                    where: {
                        empId,
                    },
                    data,
                }), existing, saveEmployeeMasterDto.empLoanLedgerId);
                const payload = this.toPayload(updated);
                await this.auditLogService.logEntityChange({
                    action: 'update',
                    tableName: EMPLOYEE_MASTER_TABLE_NAME,
                    screenName: EMPLOYEE_MASTER_AUDIT_SCREEN_NAME,
                    screenType: 'master',
                    pk: empId,
                    displayName: payload.empName,
                    originalRecord: this.toPayload(existing),
                    modifiedRecord: payload,
                    userId: this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_ACTOR,
                    notes: 'Employee updated',
                }, tx);
                return payload;
            });
        }
        catch (error) {
            this.handleWriteError(error);
            throw error;
        }
    }
    statusOf(value) {
        const status = (0, employee_master_values_1.canonicalListValue)(value ?? null, employee_master_values_1.EMPLOYEE_STATUSES, employee_master_values_1.EMPLOYEE_STATUS_WORKING);
        return typeof status === 'string' ? status : employee_master_values_1.EMPLOYEE_STATUS_WORKING;
    }
    async ensureCodeIsUnique(tx, empCode, excludeEmpId) {
        if (!empCode) {
            return;
        }
        const clash = await tx.employeeMaster.findFirst({
            where: {
                empIsDeleted: false,
                empCode: { equals: empCode, mode: 'insensitive' },
                ...(excludeEmpId ? { empId: { not: excludeEmpId } } : {}),
            },
            select: { empId: true },
        });
        if (clash) {
            (0, module_service_utils_1.throwSettingsConflict)('Employee code already exists', [
                {
                    field: 'empCode',
                    message: 'Duplicate empCode is not allowed',
                    code: employee_master_error_codes_1.EmployeeMasterErrorCode.CODE_DUPLICATE,
                },
            ]);
        }
    }
    async nextEmployeeCode(tx, empName) {
        return (0, code_from_name_1.nextFreeCode)((0, code_from_name_1.initialsCode)(empName, code_from_name_1.EMPLOYEE_CODE_RULE), async (base) => {
            const rows = await tx.employeeMaster.findMany({
                where: { empIsDeleted: false, empCode: { startsWith: base, mode: 'insensitive' } },
                select: { empCode: true },
            });
            return rows.map((row) => row.empCode);
        });
    }
    async ensureCompanyExists(compId, tx) {
        if (compId === undefined || compId === null) {
            return;
        }
        const company = await tx.company.findFirst({
            where: {
                compId,
                compIsDeleted: false,
            },
            select: {
                compId: true,
            },
        });
        if (!company) {
            this.throwBadRequest('Company does not exist', [
                {
                    field: 'empCompanyId',
                    message: `No active company found with id ${compId}`,
                    code: employee_master_error_codes_1.EmployeeMasterErrorCode.COMPANY_NOT_FOUND,
                },
            ]);
        }
    }
    async ensureDesignationExists(empDesignationId, tx) {
        if (empDesignationId === undefined || empDesignationId === null) {
            return;
        }
        const designation = await tx.employeeDesignation.findFirst({
            where: {
                edId: empDesignationId,
                edIsDeleted: false,
            },
            select: {
                edId: true,
            },
        });
        if (!designation) {
            this.throwBadRequest('Employee designation does not exist', [
                {
                    field: 'empDesignationId',
                    message: `No active employee designation found with id ${empDesignationId}`,
                    code: employee_master_error_codes_1.EmployeeMasterErrorCode.DESIGNATION_NOT_FOUND,
                },
            ]);
        }
    }
    async ensureDepartmentExists(empDepartmentId, tx) {
        if (empDepartmentId === undefined || empDepartmentId === null) {
            return;
        }
        const department = await tx.employeeDepartment.findFirst({
            where: {
                edptId: empDepartmentId,
                edptIsDeleted: false,
            },
            select: {
                edptId: true,
            },
        });
        if (!department) {
            this.throwBadRequest('Employee department does not exist', [
                {
                    field: 'empDepartmentId',
                    message: `No active employee department found with id ${empDepartmentId}`,
                    code: employee_master_error_codes_1.EmployeeMasterErrorCode.DEPARTMENT_NOT_FOUND,
                },
            ]);
        }
    }
    applyOptionalFields(data, saveEmployeeMasterDto) {
        (0, module_service_utils_1.applyPresentFields)(data, saveEmployeeMasterDto, EMPLOYEE_MASTER_OPTIONAL_FIELDS, {
            empPhoto: (value) => this.decodePhoto(value),
            empCommissionValue: (value) => value === null || value === '' ? null : new client_1.Prisma.Decimal(value),
        });
        if (saveEmployeeMasterDto.empHasCommission === false) {
            data.empCommissionType = null;
            data.empCommissionValue = null;
        }
    }
    normalizeRequiredValue(value, field, code) {
        return (0, module_service_utils_1.normalizeRequiredText)(value, field, `${field} must not be empty`, code);
    }
    decodePhoto(value) {
        if (value === undefined) {
            return undefined;
        }
        if (value === null) {
            return null;
        }
        const trimmed = value.trim();
        if (!trimmed) {
            return null;
        }
        const extracted = this.extractBase64Payload(trimmed);
        const normalized = extracted.replace(/\s+/g, '');
        if (!normalized || normalized.length % 4 !== 0 || !BASE64_PATTERN.test(normalized)) {
            this.throwBadRequest(VALIDATION_FAILED_MESSAGE, [
                {
                    field: 'empPhoto',
                    message: 'empPhoto must be a valid base64 string',
                    code: employee_master_error_codes_1.EmployeeMasterErrorCode.PHOTO_INVALID,
                },
            ]);
        }
        return Uint8Array.from(Buffer.from(normalized, 'base64')).slice();
    }
    extractBase64Payload(value) {
        if (!value.startsWith('data:')) {
            return value;
        }
        const separatorIndex = value.indexOf(',');
        if (separatorIndex === -1) {
            return '';
        }
        return value.slice(separatorIndex + 1).trim();
    }
    toPayload(record) {
        return {
            empId: record.empId,
            empCompanyId: record.empCompanyId,
            empBranchId: record.empBranchId,
            empCode: record.empCode,
            empName: record.empName,
            empAlias: record.empAlias,
            empMobile1: record.empMobile1,
            empMobile2: record.empMobile2,
            empEmail: record.empEmail,
            empAddr1: record.empAddr1,
            empAddr2: record.empAddr2,
            empAddr3: record.empAddr3,
            empCity: record.empCity,
            empDistrict: record.empDistrict,
            empState: record.empState,
            empPincode: record.empPincode,
            empGender: record.empGender,
            empMaritalStatus: record.empMaritalStatus,
            empBloodGroup: record.empBloodGroup,
            empDob: record.empDob ? record.empDob.toISOString() : null,
            empDepartmentId: record.empDepartmentId,
            empDesignationId: record.empDesignationId,
            empEmploymentType: record.empEmploymentType,
            empStatus: record.empStatus,
            empJoinedOn: record.empJoinedOn ? record.empJoinedOn.toISOString() : null,
            empProbationEndOn: record.empProbationEndOn ? record.empProbationEndOn.toISOString() : null,
            empConfirmationOn: record.empConfirmationOn ? record.empConfirmationOn.toISOString() : null,
            empLeftOn: record.empLeftOn ? record.empLeftOn.toISOString() : null,
            empShiftId: record.empShiftId,
            empAttConstraintId: record.empAttConstraintId,
            empHolidayGroupId: record.empHolidayGroupId,
            empOvertimeAllowed: record.empOvertimeAllowed,
            empHasCommission: record.empHasCommission,
            empCommissionType: record.empCommissionType,
            empCommissionValue: record.empCommissionValue ? record.empCommissionValue.toFixed(3) : null,
            empSalaryType: record.empSalaryType,
            empSalaryAmount: (0, module_service_utils_1.toNumber)(record.empSalaryAmount),
            empBataAmount: (0, module_service_utils_1.toNumber)(record.empBataAmount),
            empKmBataAmount: (0, module_service_utils_1.toNumber)(record.empKmBataAmount),
            empPanNo: record.empPanNo,
            empAadharNo: record.empAadharNo,
            empPfNo: record.empPfNo,
            empEsiNo: record.empEsiNo,
            empUanNo: record.empUanNo,
            empBankName: record.empBankName,
            empBankAccountNo: record.empBankAccountNo,
            empBankIfsc: record.empBankIfsc,
            empEmergencyContactName: record.empEmergencyContactName,
            empEmergencyContactPhone: record.empEmergencyContactPhone,
            empLoanLedgerId: record.empLoanLedgerId,
            empPhotoUrl: record.empPhotoUrl,
            empPhoto: record.empPhoto ? Buffer.from(record.empPhoto).toString('base64') : null,
            empRemarks: record.empRemarks,
            empIsActive: record.empIsActive,
            empIsDeleted: record.empIsDeleted,
            empSyncDate: record.empSyncDate ? record.empSyncDate.toISOString() : null,
            empCreatedOn: record.empCreatedOn.toISOString(),
            empCreatedBy: record.empCreatedBy,
            empModifiedOn: record.empModifiedOn.toISOString(),
            empModifiedBy: record.empModifiedBy,
        };
    }
    handleWriteError(error) {
        if ((0, unique_violation_1.isUniqueViolationOf)(error, 'ux_emp_code', 'emp_code')) {
            (0, module_service_utils_1.throwSettingsConflict)('Employee code already exists', [
                {
                    field: 'empCode',
                    message: 'Another employee took this code at the same moment',
                    code: employee_master_error_codes_1.EmployeeMasterErrorCode.CODE_DUPLICATE,
                },
            ]);
        }
        (0, module_service_utils_1.throwOnUniqueConstraintError)(error, 'Employee already exists', [
            {
                field: 'empCode',
                message: 'Duplicate employee unique value is not allowed',
                code: employee_master_error_codes_1.EmployeeMasterErrorCode.DUPLICATE,
            },
        ]);
        if ((0, module_service_utils_1.isForeignKeyConstraintError)(error)) {
            (0, module_service_utils_1.throwSettingsBadRequest)('Invalid relation reference', [
                {
                    field: 'empCompanyId',
                    message: 'Referenced relation does not exist',
                    code: employee_master_error_codes_1.EmployeeMasterErrorCode.RELATION_NOT_FOUND,
                },
            ]);
        }
    }
    throwNotFound(empId) {
        (0, module_service_utils_1.throwSettingsNotFound)('Employee not found', 'empId', `No active employee found with id ${empId}`, employee_master_error_codes_1.EmployeeMasterErrorCode.NOT_FOUND);
    }
    throwBadRequest(message, errors) {
        (0, module_service_utils_1.throwSettingsBadRequest)(message, errors);
    }
    buildErrorResponse(message, errors = []) {
        return (0, module_service_utils_1.buildSettingsErrorResponse)(message, errors);
    }
};
exports.EmployeeMasterService = EmployeeMasterService;
exports.EmployeeMasterService = EmployeeMasterService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService,
        staff_advance_ledger_service_1.StaffAdvanceLedgerService])
], EmployeeMasterService);
//# sourceMappingURL=employee-master.service.js.map