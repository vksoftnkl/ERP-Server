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
exports.PrintTemplateService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const print_template_constants_1 = require("./print-template.constants");
const label_sheet_1 = require("../print-render/engine/label/label-sheet");
const print_template_error_codes_1 = require("./types/print-template-error-codes");
const print_template_invariants_1 = require("./utils/print-template-invariants");
const print_template_frozen_compare_1 = require("./utils/print-template-frozen-compare");
const print_template_utils_1 = require("./utils/print-template.utils");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const TEMPLATE_TABLE_NAME = 'print template';
const LABEL_RULE_CODES = new Set([
    print_template_error_codes_1.PrintTemplateErrorCode.LABEL_SHEET_REQUIRED,
    print_template_error_codes_1.PrintTemplateErrorCode.LABEL_SHEET_INVALID,
    print_template_error_codes_1.PrintTemplateErrorCode.LABEL_SHEET_NOT_LABEL,
    print_template_error_codes_1.PrintTemplateErrorCode.LABEL_BODY_INVALID,
]);
const VERSION_TABLE_NAME = 'print template version';
const DATASET_TABLE_NAME = 'print template dataset';
let PrintTemplateService = class PrintTemplateService {
    prisma;
    auditLogService;
    requestContextService;
    constructor(prisma, auditLogService, requestContextService) {
        this.prisma = prisma;
        this.auditLogService = auditLogService;
        this.requestContextService = requestContextService;
    }
    async getTemplateById(ptlId, includeDeletedVersions = false) {
        const template = await this.findTemplate(this.prisma, ptlId, includeDeletedVersions);
        if (!template) {
            this.throwNotFound('ptlId', ptlId, 'Print template not found');
        }
        return this.withUserNames((0, print_template_utils_1.toTemplatePayload)(template));
    }
    async withUserNames(payload) {
        const ids = [
            payload.ptlCreatedBy,
            payload.ptlModifiedBy,
            ...payload.versions.flatMap((version) => [
                version.ptvCreatedBy,
                version.ptvModifiedBy,
                version.ptvApprovedBy,
            ]),
        ].filter((id) => typeof id === 'string' && USER_UUID_PATTERN.test(id));
        const unique = [...new Set(ids)];
        const users = unique.length === 0
            ? []
            : await this.prisma.userMaster.findMany({
                where: { usrId: { in: unique } },
                select: { usrId: true, usrDisplayName: true, usrLoginName: true },
            });
        const nameById = new Map(users.map((user) => [user.usrId, user.usrDisplayName?.trim() || user.usrLoginName]));
        const nameOf = (id) => (id ? (nameById.get(id) ?? null) : null);
        return {
            ...payload,
            ptlCreatedByName: nameOf(payload.ptlCreatedBy),
            ptlModifiedByName: nameOf(payload.ptlModifiedBy),
            versions: payload.versions.map((version) => ({
                ...version,
                ptvCreatedByName: nameOf(version.ptvCreatedBy),
                ptvModifiedByName: nameOf(version.ptvModifiedBy),
                ptvApprovedByName: nameOf(version.ptvApprovedBy),
            })),
        };
    }
    async listTemplates(query) {
        const page = query.page ?? module_service_utils_1.DEFAULT_PAGE;
        const limit = query.limit ?? module_service_utils_1.DEFAULT_LIMIT;
        const includeVersions = query.includeVersions ?? true;
        const where = { ptlIsDeleted: false };
        if (query.ptlCompanyId) {
            if (query.onlyOwned) {
                where.ptlCompanyId = query.ptlCompanyId;
            }
            else {
                where.OR = [{ ptlCompanyId: query.ptlCompanyId }, { ptlCompanyId: null }];
            }
        }
        if (query.ptlPurposeId) {
            where.ptlPurposeId = query.ptlPurposeId;
        }
        if (query.ptlIsActive !== undefined) {
            where.ptlIsActive = query.ptlIsActive;
        }
        if (query.isPublished !== undefined) {
            where.ptlPublishedRevId = query.isPublished ? { not: null } : null;
        }
        if (query.engine) {
            where.publishedRev = { ptvEngine: query.engine };
        }
        if (query.search) {
            const search = query.search.trim();
            where.AND = [
                {
                    OR: [
                        { ptlCode: { contains: search, mode: 'insensitive' } },
                        { ptlName: { contains: search, mode: 'insensitive' } },
                    ],
                },
            ];
        }
        const [rows, total] = await Promise.all([
            this.prisma.printTemplate.findMany({
                where,
                orderBy: [{ ptlSortOrder: 'asc' }, { ptlCode: 'asc' }, { ptlId: 'asc' }],
                skip: (page - 1) * limit,
                take: limit,
                include: includeVersions
                    ? print_template_utils_1.TEMPLATE_INCLUDE
                    : {
                        company: print_template_utils_1.TEMPLATE_INCLUDE.company,
                        purpose: print_template_utils_1.TEMPLATE_INCLUDE.purpose,
                        forkedFrom: print_template_utils_1.TEMPLATE_INCLUDE.forkedFrom,
                        publishedRev: print_template_utils_1.TEMPLATE_INCLUDE.publishedRev,
                    },
            }),
            this.prisma.printTemplate.count({ where }),
        ]);
        return {
            items: rows.map((row) => (0, print_template_utils_1.toTemplatePayload)(row)),
            page,
            limit,
            total,
            total_pages: total === 0 ? 0 : Math.ceil(total / limit),
        };
    }
    async saveTemplate(dto) {
        return this.prisma
            .$transaction(async (tx) => {
            const existing = dto.ptlId ? await this.findTemplate(tx, dto.ptlId, true) : null;
            if (dto.ptlId && !existing) {
                this.throwNotFound('ptlId', dto.ptlId, 'Print template not found');
            }
            const errors = [];
            const header = this.planHeader(existing, dto, errors);
            const purposeId = String(header.create.ptlPurposeId ?? '');
            const isLabelPurpose = existing && existing.ptlPurposeId === purposeId
                ? (0, print_template_constants_1.isLabelPurposeCode)(existing.purpose?.ppoCode)
                : await this.isLabelPurpose(tx, purposeId);
            const versionPlans = this.planVersions(existing, dto.versions, errors, isLabelPurpose);
            const pointer = this.planPointer(existing, dto, versionPlans, errors);
            if (errors.length > 0) {
                if (errors.some((error) => LABEL_RULE_CODES.has(error.code))) {
                    (0, module_service_utils_1.throwUnprocessable)('Validation failed', errors);
                }
                this.throwBadRequest('Validation failed', errors);
            }
            await this.assertCodeIsFree(tx, header.effective.companyId, header.effective.ptlCode, existing?.ptlId ?? null);
            const template = existing
                ? await tx.printTemplate.update({
                    where: { ptlId: existing.ptlId },
                    data: header.update,
                })
                : await tx.printTemplate.create({ data: header.create });
            if (!existing) {
                await this.audit(tx, 'insert', TEMPLATE_TABLE_NAME, template.ptlId, template.ptlName, null, (0, print_template_utils_1.toTemplatePayload)(template), 'Print template created');
            }
            const publishedRevId = await this.applyVersionPlans(tx, template, versionPlans);
            await this.applyPointer(tx, template, pointer, publishedRevId, versionPlans);
            const after = await this.findTemplate(tx, template.ptlId, true);
            if (existing) {
                await this.audit(tx, 'update', TEMPLATE_TABLE_NAME, template.ptlId, template.ptlName, (0, print_template_utils_1.toTemplatePayload)(existing), after ? (0, print_template_utils_1.toTemplatePayload)(after) : null, 'Print template updated');
            }
            return after ? (0, print_template_utils_1.toTemplatePayload)(after) : (0, print_template_utils_1.toTemplatePayload)(template);
        })
            .catch((error) => {
            (0, print_template_utils_1.handlePrintTemplateWriteError)(error);
            throw error;
        });
    }
    async softDeleteTemplate(ptlId, modifiedBy) {
        return this.prisma.$transaction(async (tx) => {
            const existing = await this.findTemplate(tx, ptlId, true);
            if (!existing) {
                this.throwNotFound('ptlId', ptlId, 'Print template not found');
            }
            await this.assertNotAssigned(tx, ptlId);
            const modifiedOn = new Date();
            const actor = this.resolveWriteActor(modifiedBy);
            const versionIds = existing.versions.map((version) => version.ptvId);
            const updated = await tx.printTemplate.update({
                where: { ptlId },
                data: {
                    ptlIsDeleted: true,
                    ptlIsActive: false,
                    ptlModifiedOn: modifiedOn,
                    ptlModifiedBy: actor,
                },
            });
            if (versionIds.length > 0) {
                await tx.printTemplateDataset.updateMany({
                    where: { ptdVersionId: { in: versionIds }, ptdIsDeleted: false },
                    data: { ptdIsDeleted: true, ptdModifiedOn: modifiedOn, ptdModifiedBy: actor },
                });
                await tx.printTemplateVersion.updateMany({
                    where: { ptvTemplateId: ptlId, ptvIsDeleted: false },
                    data: { ptvIsDeleted: true, ptvModifiedOn: modifiedOn, ptvModifiedBy: actor },
                });
            }
            await this.audit(tx, 'cancel', TEMPLATE_TABLE_NAME, ptlId, existing.ptlName, (0, print_template_utils_1.toTemplatePayload)(existing), (0, print_template_utils_1.toTemplatePayload)(updated), 'Print template soft deleted with every revision and dataset');
            return { deleted: true, ptlId };
        });
    }
    planHeader(existing, dto, errors) {
        const companyId = (0, module_service_utils_1.isPresentField)(dto, 'ptlCompanyId')
            ? (dto.ptlCompanyId ?? null)
            : (existing?.ptlCompanyId ?? null);
        const purposeId = dto.ptlPurposeId ?? existing?.ptlPurposeId ?? '';
        const code = dto.ptlCode ?? existing?.ptlCode ?? '';
        const name = dto.ptlName ?? existing?.ptlName ?? '';
        if (!existing) {
            if (!purposeId) {
                errors.push({
                    field: 'ptlPurposeId',
                    code: print_template_error_codes_1.PrintTemplateErrorCode.FIELD_REQUIRED,
                    message: 'ptlPurposeId is required',
                });
            }
            if (!code) {
                errors.push({
                    field: 'ptlCode',
                    code: print_template_error_codes_1.PrintTemplateErrorCode.FIELD_REQUIRED,
                    message: 'ptlCode is required',
                });
            }
            if (!name) {
                errors.push({
                    field: 'ptlName',
                    code: print_template_error_codes_1.PrintTemplateErrorCode.FIELD_REQUIRED,
                    message: 'ptlName is required',
                });
            }
        }
        const forkedFromId = (0, module_service_utils_1.isPresentField)(dto, 'ptlForkedFromId')
            ? (dto.ptlForkedFromId ?? null)
            : (existing?.ptlForkedFromId ?? null);
        const forkedFromRev = (0, module_service_utils_1.isPresentField)(dto, 'ptlForkedFromRev')
            ? (dto.ptlForkedFromRev ?? null)
            : (existing?.ptlForkedFromRev ?? null);
        const sortOrder = dto.ptlSortOrder ?? existing?.ptlSortOrder ?? 100;
        const effective = {
            ptlId: existing?.ptlId ?? null,
            ptlCode: code,
            ptlSortOrder: sortOrder,
            ptlForkedFromId: forkedFromId,
            ptlForkedFromRev: forkedFromRev,
            companyId,
        };
        errors.push(...(0, print_template_invariants_1.collectTemplateInvariantErrors)(effective));
        const create = {
            ptlCompanyId: companyId,
            ptlPurposeId: purposeId,
            ptlCode: code,
            ptlName: name,
            ptlDescription: (0, module_service_utils_1.normalizeNullableString)(dto.ptlDescription) ?? null,
            ptlForkedFromId: forkedFromId,
            ptlForkedFromRev: forkedFromRev,
            ptlSortOrder: sortOrder,
            ptlIsActive: dto.ptlIsActive ?? true,
            ptlCreatedBy: this.resolveWriteActor(dto.ptlCreatedBy),
        };
        const update = {
            ptlModifiedOn: new Date(),
            ptlModifiedBy: this.resolveWriteActor(dto.ptlModifiedBy),
        };
        if ((0, module_service_utils_1.isPresentField)(dto, 'ptlCompanyId'))
            update.ptlCompanyId = companyId;
        if ((0, module_service_utils_1.isPresentField)(dto, 'ptlPurposeId'))
            update.ptlPurposeId = purposeId;
        if ((0, module_service_utils_1.isPresentField)(dto, 'ptlCode'))
            update.ptlCode = code;
        if ((0, module_service_utils_1.isPresentField)(dto, 'ptlName'))
            update.ptlName = name;
        if ((0, module_service_utils_1.isPresentField)(dto, 'ptlDescription')) {
            update.ptlDescription = (0, module_service_utils_1.normalizeNullableString)(dto.ptlDescription) ?? null;
        }
        if ((0, module_service_utils_1.isPresentField)(dto, 'ptlForkedFromId'))
            update.ptlForkedFromId = forkedFromId;
        if ((0, module_service_utils_1.isPresentField)(dto, 'ptlForkedFromRev'))
            update.ptlForkedFromRev = forkedFromRev;
        if ((0, module_service_utils_1.isPresentField)(dto, 'ptlSortOrder'))
            update.ptlSortOrder = sortOrder;
        if ((0, module_service_utils_1.isPresentField)(dto, 'ptlIsActive'))
            update.ptlIsActive = dto.ptlIsActive ?? true;
        return { create, update, effective };
    }
    async assertCodeIsFree(client, companyId, code, ignoreTemplateId) {
        if (!code) {
            return;
        }
        const clash = await client.printTemplate.findFirst({
            where: {
                ptlCompanyId: companyId,
                ptlIsDeleted: false,
                ptlCode: { equals: code, mode: 'insensitive' },
                ...(ignoreTemplateId ? { ptlId: { not: ignoreTemplateId } } : {}),
            },
            select: { ptlId: true },
        });
        if (clash) {
            this.throwConflict('Duplicate template code', [
                {
                    field: 'ptlCode',
                    code: print_template_error_codes_1.PrintTemplateErrorCode.CODE_TAKEN,
                    message: companyId
                        ? `ptlCode ${code} already exists for this company`
                        : `ptlCode ${code} already exists among the shipped templates`,
                },
            ]);
        }
    }
    async assertNotAssigned(client, ptlId) {
        const assignment = await client.printTemplateAssignment.findFirst({
            where: { ptaTemplateId: ptlId, ptaIsDeleted: false },
            select: { ptaId: true },
        });
        if (assignment) {
            this.throwConflict('Print template is still assigned', [
                {
                    field: 'ptlId',
                    code: print_template_error_codes_1.PrintTemplateErrorCode.STILL_ASSIGNED,
                    message: 'One or more print template assignments still point at this template. Remove them ' +
                        'first, or point them at another design.',
                },
            ]);
        }
    }
    async isLabelPurpose(tx, purposeId) {
        if (!purposeId) {
            return false;
        }
        const purpose = await tx.printPurpose.findUnique({
            where: { ppoId: purposeId },
            select: { ppoCode: true },
        });
        return (0, print_template_constants_1.isLabelPurposeCode)(purpose?.ppoCode);
    }
    planVersions(existing, rows, errors, isLabelPurpose = false) {
        if (rows === undefined) {
            return [];
        }
        const byId = new Map();
        for (const version of existing?.versions ?? []) {
            byId.set(version.ptvId, version);
        }
        let nextRevNo = Math.max(0, ...(existing?.versions ?? []).map((v) => v.ptvRevNo)) + 1;
        const claimedRevNos = new Set((existing?.versions ?? []).map((v) => v.ptvRevNo));
        const plans = [];
        rows.forEach((row, index) => {
            const path = `versions[${index}]`;
            const current = row.ptvId ? byId.get(row.ptvId) : undefined;
            if (row.ptvId && !current) {
                errors.push({
                    field: `${path}.ptvId`,
                    code: print_template_error_codes_1.PrintTemplateErrorCode.VERSION_NOT_FOUND,
                    message: `No revision ${row.ptvId} belongs to this template`,
                });
                return;
            }
            if (row.ptvIsDeleted === true) {
                const plan = this.planVersionDelete(existing, current ?? null, row, path, errors);
                if (plan) {
                    plans.push(plan);
                }
                return;
            }
            if (current && current.ptvStatus !== 'DRAFT') {
                const plan = this.planFrozenVersion(existing, current, row, path, errors, current.datasets ?? []);
                if (plan) {
                    plans.push(plan);
                }
                return;
            }
            const revNo = row.ptvRevNo ?? current?.ptvRevNo ?? nextRevNo;
            if (!current && row.ptvRevNo === undefined) {
                nextRevNo += 1;
            }
            if (!current && row.ptvRevNo !== undefined && claimedRevNos.has(row.ptvRevNo)) {
                errors.push({
                    field: `${path}.ptvRevNo`,
                    code: print_template_error_codes_1.PrintTemplateErrorCode.REV_NO_TAKEN,
                    message: `Revision ${row.ptvRevNo} already exists on this template. Revision numbers are ` +
                        'never reused — omit ptvRevNo and the next one is assigned.',
                });
            }
            claimedRevNos.add(revNo);
            const effective = this.effectiveVersion(current ?? null, row, revNo);
            errors.push(...(0, print_template_invariants_1.collectVersionInvariantErrors)(effective, path));
            const publishes = effective.ptvStatus === 'PUBLISHED' && current?.ptvStatus !== 'PUBLISHED';
            const datasets = this.planDatasets(current ?? null, row.datasets, path, errors);
            const label = this.effectiveLabelSheet(current ?? null, row);
            const labelErrors = (0, print_template_invariants_1.collectLabelSheetErrors)({ ...effective, ...label }, isLabelPurpose, path);
            errors.push(...labelErrors);
            if (isLabelPurpose && publishes) {
                errors.push(...(0, print_template_invariants_1.collectLabelBodyErrors)(effective.ptvBody, datasets
                    ? datasets.plans.map((plan) => plan.effective)
                    : (current?.datasets ?? []).filter((dataset) => !dataset.ptdIsDeleted), path));
            }
            const derivedPage = isLabelPurpose && labelErrors.length === 0 && (0, print_template_invariants_1.hasLabelSheet)(label)
                ? this.workedOutPageOf(effective, label)
                : null;
            plans.push({
                path,
                row,
                existing: current ?? null,
                effective,
                datasets,
                publishes,
                releasesPointer: false,
                deletes: false,
                label,
                derivedPage,
            });
        });
        return plans;
    }
    planFrozenVersion(existing, current, row, path, errors, storedDatasets = []) {
        const sentDesign = this.designKeysPresent(row);
        const design = (0, print_template_frozen_compare_1.changedVersionKeys)(row, current, sentDesign);
        if (design.length > 0) {
            errors.push({
                field: `${path}.${design[0]}`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.VERSION_FROZEN,
                message: `Revision ${current.ptvRevNo} is ${current.ptvStatus} and can no longer be edited — ` +
                    'print_log points at these exact bytes. Send a version row with NO ptvId instead and ' +
                    `it becomes the next revision. (Refused: ${design.join(', ')}.)`,
            });
            return null;
        }
        const datasetsChange = row.datasets === undefined ? null : (0, print_template_frozen_compare_1.datasetsDifference)(row.datasets, storedDatasets);
        if (datasetsChange) {
            errors.push({
                field: `${path}.datasets`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.VERSION_FROZEN,
                message: `The datasets of ${current.ptvStatus} revision ${current.ptvRevNo} are frozen with its ` +
                    `design. Add a new revision to change what feeds it. (Differs: ${datasetsChange}.)`,
            });
            return null;
        }
        if (sentDesign.length > 0 || row.datasets !== undefined) {
            const slim = Object.assign(Object.create(Object.getPrototypeOf(row)), row);
            for (const key of sentDesign)
                delete slim[key];
            delete slim.datasets;
            row = slim;
        }
        const target = row.ptvStatus ?? current.ptvStatus;
        if (target === current.ptvStatus) {
            return null;
        }
        if (!(current.ptvStatus === 'PUBLISHED' && target === 'RETIRED')) {
            errors.push({
                field: `${path}.ptvStatus`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.STATUS_MOVE_INVALID,
                message: `A ${current.ptvStatus} revision cannot become ${target}. The only move left to a ` +
                    'published revision is RETIRED.',
            });
            return null;
        }
        return {
            path,
            row,
            existing: current,
            effective: this.effectiveVersion(current, row, current.ptvRevNo),
            datasets: null,
            publishes: false,
            releasesPointer: existing?.ptlPublishedRevId === current.ptvId,
            deletes: false,
            label: this.effectiveLabelSheet(current, {}),
            derivedPage: null,
        };
    }
    planVersionDelete(existing, current, row, path, errors) {
        if (!current) {
            errors.push({
                field: `${path}.ptvId`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.VERSION_DELETE_NEEDS_ID,
                message: 'ptvIsDeleted needs a ptvId — there is nothing to delete without one',
            });
            return null;
        }
        if (current.ptvIsDeleted) {
            return null;
        }
        if (current.ptvStatus === 'PUBLISHED') {
            errors.push({
                field: `${path}.ptvIsDeleted`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.VERSION_DELETE_PUBLISHED,
                message: `Revision ${current.ptvRevNo} is PUBLISHED. Retire it first — a revision that has ` +
                    'printed cannot be deleted out from under print_log.',
            });
            return null;
        }
        if (existing?.ptlPublishedRevId === current.ptvId) {
            errors.push({
                field: `${path}.ptvIsDeleted`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.VERSION_DELETE_IS_LIVE,
                message: `Revision ${current.ptvRevNo} is the one this template publishes. Point the template elsewhere first.`,
            });
            return null;
        }
        return {
            path,
            row,
            existing: current,
            effective: this.effectiveVersion(current, {}, current.ptvRevNo),
            datasets: null,
            publishes: false,
            releasesPointer: false,
            deletes: true,
            label: this.effectiveLabelSheet(current, {}),
            derivedPage: null,
        };
    }
    designKeysPresent(row) {
        const designKeys = [
            'ptvRevNo',
            'ptvEngine',
            'ptvBody',
            'ptvSchemaVer',
            'ptvPaperCode',
            'ptvOrientation',
            'ptvWidthMm',
            'ptvHeightMm',
            'ptvMarginTopMm',
            'ptvMarginBottomMm',
            'ptvMarginLeftMm',
            'ptvMarginRightMm',
            'ptvColumns',
            'ptvLang',
            'ptvFontFamily',
            'ptvParams',
            'ptvNote',
            ...print_template_constants_1.PTV_LABEL_SHEET_KEYS,
        ];
        return designKeys.filter((key) => (0, module_service_utils_1.isPresentField)(row, key));
    }
    effectiveLabelSheet(current, row) {
        const nullable = (key, stored) => (row[key] !== undefined ? (row[key] ?? null) : numberOrNull(stored));
        const nullableInt = (key, stored) => (row[key] !== undefined ? (row[key] ?? null) : (stored ?? null));
        return {
            ptvLabelWidthMm: nullable('ptvLabelWidthMm', current?.ptvLabelWidthMm),
            ptvLabelHeightMm: nullable('ptvLabelHeightMm', current?.ptvLabelHeightMm),
            ptvLabelAcross: nullableInt('ptvLabelAcross', current?.ptvLabelAcross),
            ptvLabelDown: nullableInt('ptvLabelDown', current?.ptvLabelDown),
            ptvLabelGapXMm: row.ptvLabelGapXMm !== undefined ? row.ptvLabelGapXMm : numberOr(current?.ptvLabelGapXMm, 0),
            ptvLabelGapYMm: row.ptvLabelGapYMm !== undefined ? row.ptvLabelGapYMm : numberOr(current?.ptvLabelGapYMm, 0),
            ptvLabelRotate: row.ptvLabelRotate !== undefined ? row.ptvLabelRotate : (current?.ptvLabelRotate ?? 0),
            ptvLabelDpi: nullableInt('ptvLabelDpi', current?.ptvLabelDpi),
        };
    }
    workedOutPageOf(version, label) {
        const paperCode = version.ptvPaperCode.trim().toUpperCase();
        if (paperCode !== 'LABEL') {
            return { widthMm: null, heightMm: null, marginRightMm: version.ptvMarginRightMm };
        }
        const page = (0, label_sheet_1.workedOutPage)({
            labelWidthMm: label.ptvLabelWidthMm ?? 0,
            labelHeightMm: label.ptvLabelHeightMm ?? 0,
            across: label.ptvLabelAcross ?? 1,
            down: label.ptvLabelDown ?? 1,
            gapXMm: label.ptvLabelGapXMm,
            gapYMm: label.ptvLabelGapYMm,
            rotate: label.ptvLabelRotate,
            paperCode,
            marginLeftMm: version.ptvMarginLeftMm,
            marginRightMm: version.ptvMarginLeftMm,
            marginTopMm: version.ptvMarginTopMm,
            marginBottomMm: version.ptvMarginBottomMm,
            dpi: label.ptvLabelDpi ?? 203,
        });
        return { widthMm: page.widthMm, heightMm: page.heightMm, marginRightMm: version.ptvMarginLeftMm };
    }
    effectiveVersion(current, row, revNo) {
        const pick = (key, fallback) => {
            const value = row[key];
            return value === undefined ? fallback : value;
        };
        const status = pick('ptvStatus', current?.ptvStatus ?? print_template_constants_1.PTV_DEFAULT_STATUS);
        return {
            ptvRevNo: revNo,
            ptvStatus: status,
            ptvEngine: pick('ptvEngine', current?.ptvEngine ?? print_template_constants_1.PTV_DEFAULT_ENGINE),
            ptvBody: pick('ptvBody', current?.ptvBody ?? ''),
            ptvPaperCode: pick('ptvPaperCode', current?.ptvPaperCode ?? 'A4'),
            ptvOrientation: pick('ptvOrientation', current?.ptvOrientation ?? print_template_constants_1.PTV_DEFAULT_ORIENTATION),
            ptvWidthMm: pick('ptvWidthMm', numberOrNull(current?.ptvWidthMm)),
            ptvHeightMm: pick('ptvHeightMm', numberOrNull(current?.ptvHeightMm)),
            ptvMarginTopMm: pick('ptvMarginTopMm', numberOr(current?.ptvMarginTopMm, 0)),
            ptvMarginBottomMm: pick('ptvMarginBottomMm', numberOr(current?.ptvMarginBottomMm, 0)),
            ptvMarginLeftMm: pick('ptvMarginLeftMm', numberOr(current?.ptvMarginLeftMm, 0)),
            ptvMarginRightMm: pick('ptvMarginRightMm', numberOr(current?.ptvMarginRightMm, 0)),
            ptvColumns: pick('ptvColumns', current?.ptvColumns ?? null),
            ptvLang: pick('ptvLang', current?.ptvLang ?? print_template_constants_1.PTV_DEFAULT_LANG),
            ptvParams: (0, module_service_utils_1.isPresentField)(row, 'ptvParams')
                ? (row.ptvParams ?? null)
                : (current?.ptvParams ?? null),
            ptvApprovedBy: pick('ptvApprovedBy', current?.ptvApprovedBy ?? null) ??
                (status === 'PUBLISHED' ? this.requestContextService.getUserId() : null),
        };
    }
    planDatasets(current, rows, versionPath, errors) {
        if (rows === undefined) {
            return null;
        }
        const byId = new Map();
        for (const dataset of current?.datasets ?? []) {
            byId.set(dataset.ptdId, dataset);
        }
        const plans = [];
        rows.forEach((row, index) => {
            const path = `${versionPath}.datasets[${index}]`;
            const existing = row.ptdId ? byId.get(row.ptdId) : undefined;
            if (row.ptdId && !existing) {
                errors.push({
                    field: `${path}.ptdId`,
                    code: print_template_error_codes_1.PrintTemplateErrorCode.DATASET_NOT_FOUND,
                    message: `No dataset ${row.ptdId} belongs to this revision`,
                });
                return;
            }
            const effective = this.effectiveDataset(existing ?? null, row, path, errors);
            errors.push(...(0, print_template_invariants_1.collectDatasetInvariantErrors)(effective, path));
            plans.push({ path, existing: existing ?? null, effective, row });
        });
        errors.push(...(0, print_template_invariants_1.collectDatasetSetInvariantErrors)(plans.map((plan) => ({ dataset: plan.effective, path: plan.path }))));
        return { plans };
    }
    effectiveDataset(existing, row, path, errors) {
        const role = row.ptdRole ?? existing?.ptdRole ?? print_template_constants_1.PTD_DEFAULT_ROLE;
        const name = row.ptdName ?? existing?.ptdName ?? '';
        if (!existing && !name) {
            errors.push({
                field: `${path}.ptdName`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.FIELD_REQUIRED,
                message: 'ptdName is required',
            });
        }
        const datasetNo = row.ptdDatasetNo ?? existing?.ptdDatasetNo ?? (role === 'MASTER' ? 0 : Number.NaN);
        if (!existing && Number.isNaN(datasetNo)) {
            errors.push({
                field: `${path}.ptdDatasetNo`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.FIELD_REQUIRED,
                message: 'ptdDatasetNo is required for a DETAIL dataset — it is what a band points at',
            });
        }
        return {
            ptdRole: role,
            ptdDatasetNo: Number.isNaN(datasetNo) ? -1 : datasetNo,
            ptdName: name,
            ptdSourceKind: row.ptdSourceKind ?? existing?.ptdSourceKind ?? print_template_constants_1.PTD_DEFAULT_SOURCE_KIND,
            ptdProviderCode: (0, module_service_utils_1.isPresentField)(row, 'ptdProviderCode')
                ? (row.ptdProviderCode ?? null)
                : (existing?.ptdProviderCode ?? null),
            ptdSql: (0, module_service_utils_1.isPresentField)(row, 'ptdSql') ? (row.ptdSql ?? null) : (existing?.ptdSql ?? null),
            ptdParentNo: (0, module_service_utils_1.isPresentField)(row, 'ptdParentNo')
                ? (row.ptdParentNo ?? null)
                : (existing?.ptdParentNo ?? null),
            ptdLinkFields: (0, module_service_utils_1.isPresentField)(row, 'ptdLinkFields')
                ? (row.ptdLinkFields ?? null)
                : (existing?.ptdLinkFields ?? null),
            ptdRowLimit: row.ptdRowLimit ?? existing?.ptdRowLimit ?? print_template_constants_1.PTD_DEFAULT_ROW_LIMIT,
            ptdTimeoutMs: row.ptdTimeoutMs ?? existing?.ptdTimeoutMs ?? print_template_constants_1.PTD_DEFAULT_TIMEOUT_MS,
        };
    }
    planPointer(existing, dto, plans, errors) {
        const publishing = plans.filter((plan) => plan.publishes);
        if (publishing.length > 1) {
            errors.push({
                field: `${publishing[1].path}.ptvStatus`,
                code: print_template_error_codes_1.PrintTemplateErrorCode.PUBLISH_TWO,
                message: 'Only one revision may be published per request — the template has one published ' +
                    'pointer, and two candidates leave no way to say which is live.',
            });
        }
        if (!(0, module_service_utils_1.isPresentField)(dto, 'ptlPublishedRevId')) {
            return { explicit: false, value: null };
        }
        const requested = dto.ptlPublishedRevId ?? null;
        if (requested === null) {
            return { explicit: true, value: null };
        }
        if (publishing.length > 0) {
            errors.push({
                field: 'ptlPublishedRevId',
                code: print_template_error_codes_1.PrintTemplateErrorCode.PUBLISH_BOTH_WAYS,
                message: 'Send either ptlPublishedRevId or a revision with ptvStatus PUBLISHED, not both — they ' +
                    'are two ways of moving the same pointer.',
            });
            return { explicit: true, value: requested };
        }
        const target = existing?.versions.find((version) => version.ptvId === requested);
        if (!target) {
            errors.push({
                field: 'ptlPublishedRevId',
                code: print_template_error_codes_1.PrintTemplateErrorCode.PUBLISH_NOT_OURS,
                message: 'ptlPublishedRevId must name a revision of THIS template',
            });
        }
        else if (target.ptvIsDeleted) {
            errors.push({
                field: 'ptlPublishedRevId',
                code: print_template_error_codes_1.PrintTemplateErrorCode.PUBLISH_DELETED,
                message: `Revision ${target.ptvRevNo} is deleted and cannot be published`,
            });
        }
        else if (target.ptvStatus !== 'PUBLISHED') {
            errors.push({
                field: 'ptlPublishedRevId',
                code: print_template_error_codes_1.PrintTemplateErrorCode.PUBLISH_NOT_PUBLISHED,
                message: `Revision ${target.ptvRevNo} is ${target.ptvStatus}. Only a PUBLISHED revision may be ` +
                    'the one a render uses — set its ptvStatus to PUBLISHED in the same call.',
            });
        }
        return { explicit: true, value: requested };
    }
    async applyVersionPlans(tx, template, plans) {
        let publishedRevId = null;
        for (const plan of plans) {
            if (plan.deletes) {
                await this.deleteVersion(tx, template, plan);
                continue;
            }
            const version = plan.existing
                ? await this.updateVersion(tx, template, plan)
                : await this.createVersion(tx, template, plan);
            if (plan.datasets) {
                await this.applyDatasetPlan(tx, version, plan);
            }
            if (plan.publishes) {
                publishedRevId = version.ptvId;
            }
        }
        return publishedRevId;
    }
    async createVersion(tx, template, plan) {
        const effective = plan.effective;
        const data = {
            ptvTemplateId: template.ptlId,
            ptvRevNo: effective.ptvRevNo,
            ptvStatus: effective.ptvStatus,
            ptvEngine: effective.ptvEngine,
            ptvBody: effective.ptvBody,
            ptvSchemaVer: plan.row.ptvSchemaVer ?? 1,
            ptvPaperCode: effective.ptvPaperCode,
            ptvOrientation: effective.ptvOrientation,
            ptvWidthMm: effective.ptvWidthMm,
            ptvHeightMm: effective.ptvHeightMm,
            ptvMarginTopMm: effective.ptvMarginTopMm,
            ptvMarginBottomMm: effective.ptvMarginBottomMm,
            ptvMarginLeftMm: effective.ptvMarginLeftMm,
            ptvMarginRightMm: effective.ptvMarginRightMm,
            ptvColumns: effective.ptvColumns,
            ptvLang: effective.ptvLang,
            ptvFontFamily: (0, module_service_utils_1.normalizeNullableString)(plan.row.ptvFontFamily) ?? null,
            ptvParams: toJsonInput(effective.ptvParams),
            ptvNote: (0, module_service_utils_1.normalizeNullableString)(plan.row.ptvNote) ?? null,
            ptvApprovedBy: effective.ptvApprovedBy,
            ptvApprovedOn: effective.ptvStatus === 'PUBLISHED' ? new Date() : null,
            ptvCreatedBy: this.resolveWriteActor(plan.row.ptvCreatedBy),
            ...this.labelSheetData(plan, true),
        };
        const version = await tx.printTemplateVersion.create({ data });
        await this.audit(tx, 'insert', VERSION_TABLE_NAME, version.ptvId, revisionDisplayName(template, version.ptvRevNo), null, (0, print_template_utils_1.toVersionPayload)(version, null), `Print template revision ${version.ptvRevNo} created as ${version.ptvStatus}`);
        return version;
    }
    async updateVersion(tx, template, plan) {
        const existing = plan.existing;
        const row = plan.row;
        const effective = plan.effective;
        const data = {
            ptvModifiedOn: new Date(),
            ptvModifiedBy: this.resolveWriteActor(row.ptvModifiedBy),
        };
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvRevNo'))
            data.ptvRevNo = effective.ptvRevNo;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvStatus'))
            data.ptvStatus = effective.ptvStatus;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvEngine'))
            data.ptvEngine = effective.ptvEngine;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvBody'))
            data.ptvBody = effective.ptvBody;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvSchemaVer'))
            data.ptvSchemaVer = row.ptvSchemaVer;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvPaperCode'))
            data.ptvPaperCode = effective.ptvPaperCode;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvOrientation'))
            data.ptvOrientation = effective.ptvOrientation;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvWidthMm'))
            data.ptvWidthMm = effective.ptvWidthMm;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvHeightMm'))
            data.ptvHeightMm = effective.ptvHeightMm;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvMarginTopMm'))
            data.ptvMarginTopMm = effective.ptvMarginTopMm;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvMarginBottomMm')) {
            data.ptvMarginBottomMm = effective.ptvMarginBottomMm;
        }
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvMarginLeftMm'))
            data.ptvMarginLeftMm = effective.ptvMarginLeftMm;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvMarginRightMm')) {
            data.ptvMarginRightMm = effective.ptvMarginRightMm;
        }
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvColumns'))
            data.ptvColumns = effective.ptvColumns;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvLang'))
            data.ptvLang = effective.ptvLang;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvFontFamily')) {
            data.ptvFontFamily = (0, module_service_utils_1.normalizeNullableString)(row.ptvFontFamily) ?? null;
        }
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvParams'))
            data.ptvParams = toJsonInput(effective.ptvParams);
        if ((0, module_service_utils_1.isPresentField)(row, 'ptvNote')) {
            data.ptvNote = (0, module_service_utils_1.normalizeNullableString)(row.ptvNote) ?? null;
        }
        Object.assign(data, this.labelSheetData(plan, false));
        if (plan.publishes) {
            data.ptvApprovedBy = effective.ptvApprovedBy;
            data.ptvApprovedOn = new Date();
        }
        else if ((0, module_service_utils_1.isPresentField)(row, 'ptvApprovedBy')) {
            data.ptvApprovedBy = effective.ptvApprovedBy;
        }
        const updated = await tx.printTemplateVersion.update({
            where: { ptvId: existing.ptvId },
            data,
        });
        await this.audit(tx, plan.publishes ? 'approve' : 'update', VERSION_TABLE_NAME, updated.ptvId, revisionDisplayName(template, updated.ptvRevNo), (0, print_template_utils_1.toVersionPayload)(existing, null), (0, print_template_utils_1.toVersionPayload)(updated, null), plan.publishes
            ? `Print template revision ${updated.ptvRevNo} published`
            : `Print template revision ${updated.ptvRevNo} updated`);
        return updated;
    }
    labelSheetData(plan, creating) {
        const data = {};
        const sent = (key) => creating || (0, module_service_utils_1.isPresentField)(plan.row, key);
        if (sent('ptvLabelWidthMm'))
            data.ptvLabelWidthMm = plan.label.ptvLabelWidthMm;
        if (sent('ptvLabelHeightMm'))
            data.ptvLabelHeightMm = plan.label.ptvLabelHeightMm;
        if (sent('ptvLabelAcross'))
            data.ptvLabelAcross = plan.label.ptvLabelAcross;
        if (sent('ptvLabelDown'))
            data.ptvLabelDown = plan.label.ptvLabelDown;
        if (sent('ptvLabelGapXMm'))
            data.ptvLabelGapXMm = plan.label.ptvLabelGapXMm;
        if (sent('ptvLabelGapYMm'))
            data.ptvLabelGapYMm = plan.label.ptvLabelGapYMm;
        if (sent('ptvLabelRotate'))
            data.ptvLabelRotate = plan.label.ptvLabelRotate;
        if (sent('ptvLabelDpi'))
            data.ptvLabelDpi = plan.label.ptvLabelDpi;
        if (plan.derivedPage) {
            data.ptvWidthMm = plan.derivedPage.widthMm;
            data.ptvHeightMm = plan.derivedPage.heightMm;
            data.ptvMarginRightMm = plan.derivedPage.marginRightMm;
        }
        return data;
    }
    async deleteVersion(tx, template, plan) {
        const existing = plan.existing;
        const modifiedOn = new Date();
        const actor = this.resolveWriteActor(plan.row.ptvModifiedBy);
        await tx.printTemplateDataset.updateMany({
            where: { ptdVersionId: existing.ptvId, ptdIsDeleted: false },
            data: { ptdIsDeleted: true, ptdModifiedOn: modifiedOn, ptdModifiedBy: actor },
        });
        const updated = await tx.printTemplateVersion.update({
            where: { ptvId: existing.ptvId },
            data: { ptvIsDeleted: true, ptvModifiedOn: modifiedOn, ptvModifiedBy: actor },
        });
        await this.audit(tx, 'cancel', VERSION_TABLE_NAME, existing.ptvId, revisionDisplayName(template, existing.ptvRevNo), (0, print_template_utils_1.toVersionPayload)(existing, null), (0, print_template_utils_1.toVersionPayload)(updated, null), `Print template revision ${existing.ptvRevNo} soft deleted with its datasets`);
    }
    async applyDatasetPlan(tx, version, plan) {
        const set = plan.datasets;
        const actor = this.resolveWriteActor(plan.row.ptvModifiedBy ?? plan.row.ptvCreatedBy);
        const modifiedOn = new Date();
        const before = await tx.printTemplateDataset.findMany({
            where: { ptdVersionId: version.ptvId, ptdIsDeleted: false },
        });
        const kept = new Set(set.plans
            .map((datasetPlan) => datasetPlan.existing?.ptdId)
            .filter((id) => id !== undefined));
        if (before.length > 0) {
            await tx.printTemplateDataset.updateMany({
                where: { ptdVersionId: version.ptvId, ptdIsDeleted: false },
                data: { ptdIsDeleted: true, ptdModifiedOn: modifiedOn, ptdModifiedBy: actor },
            });
        }
        for (const datasetPlan of set.plans) {
            if (datasetPlan.existing) {
                await this.updateDataset(tx, datasetPlan);
            }
            else {
                await this.createDataset(tx, version, datasetPlan);
            }
        }
        for (const row of before) {
            if (kept.has(row.ptdId)) {
                continue;
            }
            await this.audit(tx, 'cancel', DATASET_TABLE_NAME, row.ptdId, `${row.ptdName} (#${row.ptdDatasetNo})`, (0, print_template_utils_1.toDatasetPayload)(row), (0, print_template_utils_1.toDatasetPayload)({
                ...row,
                ptdIsDeleted: true,
                ptdModifiedOn: modifiedOn,
                ptdModifiedBy: actor,
            }), 'Print template dataset soft deleted — absent from the datasets array');
        }
    }
    async createDataset(tx, version, plan) {
        const effective = plan.effective;
        const created = await tx.printTemplateDataset.create({
            data: {
                ptdVersionId: version.ptvId,
                ptdRole: effective.ptdRole,
                ptdDatasetNo: effective.ptdDatasetNo,
                ptdSortOrder: plan.row.ptdSortOrder ?? 0,
                ptdName: effective.ptdName,
                ptdLabel: (0, module_service_utils_1.normalizeNullableString)(plan.row.ptdLabel) ?? null,
                ptdSourceKind: effective.ptdSourceKind,
                ptdProviderCode: effective.ptdProviderCode,
                ptdSql: effective.ptdSql,
                ptdRequiresCompany: typeof plan.row.ptdRequiresCompany === 'boolean' ? plan.row.ptdRequiresCompany : true,
                ptdParentNo: effective.ptdParentNo,
                ptdLinkFields: effective.ptdLinkFields,
                ptdRowLimit: effective.ptdRowLimit,
                ptdTimeoutMs: effective.ptdTimeoutMs,
                ptdRemarks: (0, module_service_utils_1.normalizeNullableString)(plan.row.ptdRemarks) ?? null,
                ptdCreatedBy: this.resolveWriteActor(plan.row.ptdCreatedBy),
            },
        });
        await this.audit(tx, 'insert', DATASET_TABLE_NAME, created.ptdId, `${created.ptdName} (#${created.ptdDatasetNo})`, null, (0, print_template_utils_1.toDatasetPayload)(created), `Print template dataset ${created.ptdName} created`);
        return created;
    }
    async updateDataset(tx, plan) {
        const existing = plan.existing;
        const row = plan.row;
        const effective = plan.effective;
        const data = {
            ptdIsDeleted: false,
            ptdModifiedOn: new Date(),
            ptdModifiedBy: this.resolveWriteActor(row.ptdModifiedBy),
        };
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdRole'))
            data.ptdRole = effective.ptdRole;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdDatasetNo'))
            data.ptdDatasetNo = effective.ptdDatasetNo;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdSortOrder'))
            data.ptdSortOrder = row.ptdSortOrder;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdName'))
            data.ptdName = effective.ptdName;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdLabel')) {
            data.ptdLabel = (0, module_service_utils_1.normalizeNullableString)(row.ptdLabel) ?? null;
        }
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdSourceKind'))
            data.ptdSourceKind = effective.ptdSourceKind;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdProviderCode'))
            data.ptdProviderCode = effective.ptdProviderCode;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdSql'))
            data.ptdSql = effective.ptdSql;
        if (typeof row.ptdRequiresCompany === 'boolean')
            data.ptdRequiresCompany = row.ptdRequiresCompany;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdParentNo'))
            data.ptdParentNo = effective.ptdParentNo;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdLinkFields'))
            data.ptdLinkFields = effective.ptdLinkFields;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdRowLimit'))
            data.ptdRowLimit = effective.ptdRowLimit;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdTimeoutMs'))
            data.ptdTimeoutMs = effective.ptdTimeoutMs;
        if ((0, module_service_utils_1.isPresentField)(row, 'ptdRemarks')) {
            data.ptdRemarks = (0, module_service_utils_1.normalizeNullableString)(row.ptdRemarks) ?? null;
        }
        const updated = await tx.printTemplateDataset.update({
            where: { ptdId: existing.ptdId },
            data,
        });
        await this.audit(tx, 'update', DATASET_TABLE_NAME, updated.ptdId, `${updated.ptdName} (#${updated.ptdDatasetNo})`, (0, print_template_utils_1.toDatasetPayload)(existing), (0, print_template_utils_1.toDatasetPayload)(updated), `Print template dataset ${updated.ptdName} updated`);
        return updated;
    }
    async applyPointer(tx, template, pointer, publishedRevId, plans) {
        let target;
        if (publishedRevId) {
            target = publishedRevId;
        }
        else if (pointer.explicit) {
            target = pointer.value;
        }
        else if (plans.some((plan) => plan.releasesPointer)) {
            target = null;
        }
        if (target === undefined || target === template.ptlPublishedRevId) {
            return;
        }
        await tx.printTemplate.update({
            where: { ptlId: template.ptlId },
            data: {
                ptlPublishedRevId: target,
                ptlModifiedOn: new Date(),
                ptlModifiedBy: this.resolveWriteActor(null),
            },
        });
    }
    async findTemplate(client, ptlId, includeDeletedVersions) {
        return client.printTemplate.findFirst({
            where: { ptlId, ptlIsDeleted: false },
            include: {
                ...print_template_utils_1.TEMPLATE_INCLUDE,
                versions: {
                    ...(includeDeletedVersions ? {} : { where: { ptvIsDeleted: false } }),
                    orderBy: { ptvRevNo: 'desc' },
                    include: {
                        datasets: { where: { ptdIsDeleted: false }, orderBy: print_template_utils_1.DATASET_ORDER_BY },
                    },
                },
            },
        });
    }
    resolveWriteActor(explicit) {
        const value = explicit?.trim();
        if (value) {
            return value;
        }
        return this.requestContextService.getUserId() ?? null;
    }
    resolveAuditActor() {
        return this.requestContextService.getUserId() ?? module_service_utils_1.DEFAULT_AUDIT_ACTOR;
    }
    async audit(tx, action, tableName, pk, displayName, originalRecord, modifiedRecord, notes) {
        await this.auditLogService.logEntityChange({
            action,
            tableName,
            screenName: print_template_constants_1.PRINT_TEMPLATE_SCREEN_NAME,
            screenType: 'settings',
            pk,
            displayName,
            originalRecord,
            modifiedRecord,
            userId: this.resolveAuditActor(),
            notes,
            skipWhenUnchanged: true,
        }, tx);
    }
    throwBadRequest(message, errors) {
        (0, module_service_utils_1.throwSettingsBadRequest)(message, errors);
    }
    throwConflict(message, errors) {
        (0, module_service_utils_1.throwSettingsConflict)(message, errors);
    }
    throwNotFound(field, value, message) {
        (0, module_service_utils_1.throwSettingsNotFound)(message, field, `${field} ${value} was not found`, print_template_error_codes_1.PrintTemplateErrorCode.NOT_FOUND);
    }
};
exports.PrintTemplateService = PrintTemplateService;
exports.PrintTemplateService = PrintTemplateService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService])
], PrintTemplateService);
const numberOrNull = (value) => value === null || value === undefined ? null : Number(value.toString());
const numberOr = (value, fallback) => value === null || value === undefined ? fallback : Number(value.toString());
const toJsonInput = (value) => value === null || value === undefined ? client_1.Prisma.DbNull : value;
function revisionDisplayName(template, revNo) {
    return `${template.ptlName} rev ${revNo}`;
}
const USER_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
//# sourceMappingURL=print-template.service.js.map