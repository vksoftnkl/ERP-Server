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
var SupplierImportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SupplierImportService = exports.XLSX_CONTENT_TYPE = exports.SUPPLIER_IMPORT_MAX_BATCH = exports.SUPPLIER_IMPORT_SHEET = exports.SUPPLIER_CARD_MENU_ID = exports.SUPPLIER_IMPORT_MENU_ID = void 0;
exports.problemsOfRefusal = problemsOfRefusal;
const common_1 = require("@nestjs/common");
const import_file_reader_1 = require("../../../common/master-import/import-file.reader");
const import_problems_1 = require("../../../common/master-import/import-problems");
const import_request_1 = require("../../../common/master-import/import-request");
const import_scope_1 = require("../../../common/master-import/import-scope");
const import_visibility_1 = require("../../../common/master-import/import-visibility");
const import_workbook_writer_1 = require("../../../common/master-import/import-workbook.writer");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const app_setting_value_service_1 = require("../../settings/appSettings/app-setting-value.service");
const save_supplier_dto_1 = require("../suppliers/dto/save-supplier.dto");
const suppliers_service_1 = require("../suppliers/suppliers.service");
const supplier_error_codes_1 = require("../suppliers/types/supplier-error-codes");
const supplier_import_columns_1 = require("./supplier-import.columns");
const supplier_import_defaults_1 = require("./supplier-import.defaults");
const supplier_import_lookups_1 = require("./supplier-import.lookups");
const supplier_import_rows_1 = require("./supplier-import.rows");
const supplier_import_error_codes_1 = require("./types/supplier-import-error-codes");
exports.SUPPLIER_IMPORT_MENU_ID = 314;
exports.SUPPLIER_CARD_MENU_ID = 22;
exports.SUPPLIER_IMPORT_SHEET = 'Suppliers';
exports.SUPPLIER_IMPORT_MAX_BATCH = 200;
exports.XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const LIST = {
    GROUPS: 'Supplier groups',
    STATES: 'States',
    GST: 'GST types',
    PURCHASE: 'Purchase types',
    MSME_CATEGORY: 'MSME categories',
    MSME_ACTIVITY: 'MSME activities',
    YESNO: 'Yes / No',
};
const GST_TYPE_WORDS = ['Regular', 'Composition', 'SEZ', 'Overseas', 'Unregistered'];
const WHAT_TO_TYPE = {
    supName: 'The supplier name, as it should appear on bills.',
    supGstNo: '15 letters and digits, e.g. 33AAAAA0000A1Z5.',
    supGroupId: 'A Supplier group from the Lists sheet (its name or short name).',
    supGstType: 'Regular, Composition, SEZ, Overseas or Unregistered.',
    supPurchaseType: 'Local or Import.',
    supPanNo: '5 letters, 4 digits, 1 letter.',
    supStateCode: 'The state name or its 2-digit code, e.g. Tamil Nadu or 33.',
    supPincode: '6 digits.',
    supTel: 'Digits only.',
    supPhone: 'Digits only; the last 10 are the mobile.',
    supWhatsappNo: 'Digits only.',
    supMailId: 'An email address.',
    supCreditDays: 'Whole days, 0 to 999.',
    supCashDiscPerc: 'A number from 0 to 100.',
    [supplier_import_columns_1.BANK_KEYS.bankName]: 'The bank; needs Account no too.',
    [supplier_import_columns_1.BANK_KEYS.accountNo]: 'The account number; needs Bank name too.',
    [supplier_import_columns_1.BANK_KEYS.ifsc]: '11 letters and digits, e.g. SBIN0001234.',
    [supplier_import_columns_1.BANK_KEYS.holder]: 'Blank = the supplier name.',
    supMsmeCategory: 'Micro, Small, Medium or Not MSME.',
    supMsmeActivity: 'Manufacturer, Service or Trader.',
    supMsmeAgreedDays: 'Days agreed in writing, 1 to 45 (0 = none).',
};
const WHAT_BY_KIND = {
    TEXT: 'Text.',
    DIGITS: 'Digits only.',
    UPPER: 'Letters and digits.',
    LOOKUP: 'A value from the Lists sheet.',
    YESNO: 'Yes or No.',
    INT: 'A whole number of 0 or more.',
    DECIMAL: 'A number of 0 or more.',
    DATE: 'dd/mm/yyyy.',
};
function problemsOfRefusal(error, specs) {
    return (0, import_request_1.problemsOfRefusal)(error, specs, { rowFailedCode: supplier_import_error_codes_1.SupplierImportErrorCode.ROW_FAILED, nameExistsCode: supplier_error_codes_1.SupplierErrorCode.NAME_EXISTS });
}
let SupplierImportService = SupplierImportService_1 = class SupplierImportService {
    prisma;
    requestContext;
    appSettingValues;
    suppliersService;
    logger = new common_1.Logger(SupplierImportService_1.name);
    constructor(prisma, requestContext, appSettingValues, suppliersService) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.appSettingValues = appSettingValues;
        this.suppliersService = suppliersService;
    }
    async template(dto) {
        await this.assertAllowed('view', 'open Supplier Import', dto);
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const bytes = await this.writeWorkbook(ctx, null);
        return { bytes, fileName: 'supplier-import-template.xlsx' };
    }
    async check(dto, upload) {
        await this.assertAllowed('view', 'open Supplier Import', dto);
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const read = await this.readFile(upload, dto.sheet, ctx.specs);
        const match = this.matchOrRefuse(read.sheet, ctx.specs);
        (0, import_request_1.assertHasRows)(read.sheet, supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX);
        const nameTaken = dto.nameTaken ?? 'SKIP';
        const outcomes = await this.checkRows(ctx, read.sheet, match, nameTaken, null);
        await this.safetyNet(outcomes, ctx.specs);
        const inFile = new Set([...match.byIndex.values()].map((spec) => spec.key));
        const headers = new Map(ctx.specs.map((spec) => [spec.key, spec.header]));
        return {
            fileName: read.fileName,
            fileHash: read.fileHash,
            sheet: read.sheet.sheet,
            sheets: read.sheet.sheets,
            nameTaken,
            columns: (0, supplier_import_columns_1.gridColumns)(ctx.specs, inFile),
            notes: (0, import_problems_1.fileNotes)(match, ctx.defaults.gone, supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX, supplier_import_defaults_1.templateHeaderOf),
            defaults: (0, supplier_import_defaults_1.defaultsList)(ctx.defaults, headers),
            counts: (0, import_problems_1.countRows)(outcomes, 'supName'),
            rows: outcomes.map((outcome) => this.rowOf(outcome)),
        };
    }
    async run(dto, upload) {
        await this.assertAllowed('create', 'import suppliers', dto);
        const wanted = (0, import_request_1.rowList)(dto.rows);
        (0, import_request_1.assertBatch)(wanted, supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX, exports.SUPPLIER_IMPORT_MAX_BATCH);
        const yes = new Set((0, import_request_1.rowList)(dto.yesRows));
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const read = await this.readFile(upload, dto.sheet, ctx.specs);
        (0, import_request_1.assertSameFile)(read.fileHash, dto.fileHash, read.sheet, wanted, supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX);
        const match = this.matchOrRefuse(read.sheet, ctx.specs);
        const nameTaken = dto.nameTaken ?? 'SKIP';
        const outcomes = await this.checkRows(ctx, read.sheet, match, nameTaken, Math.max(...wanted));
        const wantedSet = new Set(wanted);
        const results = [];
        for (const outcome of outcomes) {
            if (!wantedSet.has(outcome.rowNo)) {
                continue;
            }
            results.push(await this.importRow(outcome, yes, ctx, read.fileName));
        }
        const added = results.filter((result) => result.status === 'ADDED').length;
        return {
            fileName: read.fileName,
            counts: { sent: wanted.length, added, notAdded: results.length - added },
            results,
        };
    }
    async problemFile(dto, upload) {
        await this.assertAllowed('view', 'open Supplier Import', dto);
        const problems = (0, import_request_1.parseProblemsOrRefuse)(dto.problems, supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX);
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const read = await this.readFile(upload, dto.sheet, ctx.specs);
        (0, import_request_1.assertSameFile)(read.fileHash, dto.fileHash, read.sheet, problems.map((p) => p.rowNo), supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX);
        const match = this.matchOrRefuse(read.sheet, ctx.specs);
        const columns = ctx.specs.filter((spec) => !spec.hidden);
        const rows = (0, import_workbook_writer_1.problemFileRows)(problems, read.sheet, match.byIndex, columns);
        const bytes = await this.writeWorkbook(ctx, { lead: import_workbook_writer_1.PROBLEM_FILE_LEAD, rows });
        const stem = read.fileName.replace(/\.[^.]*$/, '') || 'suppliers';
        return { bytes, fileName: `${stem}-problems.xlsx` };
    }
    async assertAllowed(right, action, scope) {
        await (0, import_scope_1.assertImportAllowed)(this.prisma, {
            userId: this.requestContext.getUserId(),
            workCompanyId: this.requestContext.getCompanyId(),
            menuId: exports.SUPPLIER_IMPORT_MENU_ID,
            codePrefix: supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX,
            right,
            action,
            companyId: scope.companyId,
            branchId: scope.branchId,
        });
    }
    async loadContext(companyId, branchId) {
        const [formFields, masters, settings] = await Promise.all([
            (0, import_visibility_1.loadFormFields)(this.prisma, exports.SUPPLIER_CARD_MENU_ID),
            (0, supplier_import_lookups_1.loadImportMasters)(this.prisma),
            this.appSettingValues.resolveEffective({ companyId, branchId, deviceId: null, userId: null }),
        ]);
        const template = (0, supplier_import_defaults_1.templateOf)(settings);
        const branch = await (0, supplier_import_lookups_1.loadTemplateBranch)(this.prisma, companyId, (0, supplier_import_defaults_1.templateBranchId)(template.json));
        const defaults = (0, supplier_import_defaults_1.resolveDefaults)({ json: template.json, source: template.source, masters, companyId, branch });
        return { companyId, branchId, specs: (0, supplier_import_columns_1.supplierColumns)(formFields), masters, defaults };
    }
    readFile(upload, sheet, specs) {
        return (0, import_file_reader_1.readImportFile)(upload, {
            codePrefix: supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX,
            sheet,
            defaultSheet: exports.SUPPLIER_IMPORT_SHEET,
            isDataSheet: (0, import_request_1.hasNameColumn)(specs, 'supName'),
        });
    }
    matchOrRefuse(sheet, specs) {
        return (0, import_request_1.matchOrRefuse)(sheet, specs, { codePrefix: supplier_import_error_codes_1.SUPPLIER_IMPORT_RIGHT_PREFIX, key: 'supName', header: 'Supplier name' });
    }
    async checkRows(ctx, sheet, match, nameTaken, lastRow) {
        const rows = lastRow === null ? sheet.rows : sheet.rows.filter((row) => row.rowNo <= lastRow);
        const candidates = (0, supplier_import_rows_1.candidateNamesOf)(rows, match.byIndex, ctx.defaults);
        const holders = await (0, supplier_import_lookups_1.loadImportHolders)(this.prisma, { companyId: ctx.companyId, ...candidates });
        const memory = (0, supplier_import_rows_1.newRowMemory)();
        const context = {
            specs: ctx.specs,
            byIndex: match.byIndex,
            masters: ctx.masters,
            defaults: ctx.defaults,
            holders,
            nameTaken,
        };
        return rows.map((row) => (0, supplier_import_rows_1.checkSupplierRow)(row, context, memory));
    }
    async safetyNet(outcomes, specs) {
        for (const outcome of outcomes) {
            if (!outcome.dto) {
                continue;
            }
            const checked = await (0, import_request_1.validateImportDto)(outcome.dto, save_supplier_dto_1.SaveSupplierDto);
            if ('details' in checked) {
                (0, supplier_import_rows_1.applyDtoRefusal)(outcome, checked.details, specs);
            }
        }
    }
    async importRow(outcome, yes, ctx, fileName) {
        const specs = ctx.specs;
        const notAdded = (problems) => ({
            rowNo: outcome.rowNo,
            status: 'NOT_ADDED',
            problems,
        });
        if (!outcome.dto || outcome.status === 'DUPLICATE' || outcome.status === 'ERROR') {
            return notAdded(outcome.problems.filter((problem) => problem.severity !== 'NOTE'));
        }
        if (outcome.status === 'WARNING' && !yes.has(outcome.rowNo)) {
            return notAdded([(0, import_problems_1.wordedProblem)({ severity: 'ERROR', code: supplier_import_error_codes_1.SupplierImportErrorCode.NOT_CONFIRMED })]);
        }
        const checked = await (0, import_request_1.validateImportDto)(outcome.dto, save_supplier_dto_1.SaveSupplierDto);
        if ('details' in checked) {
            (0, supplier_import_rows_1.applyDtoRefusal)(outcome, checked.details, specs);
            return notAdded(outcome.problems.filter((problem) => problem.code === supplier_import_error_codes_1.SupplierImportErrorCode.VALUE_INVALID));
        }
        const dto = checked.dto;
        const note = `Imported from ${fileName}, row ${outcome.rowNo}` +
            (outcome.nameInFile !== undefined ? ` (name in the file: "${outcome.nameInFile}")` : '');
        try {
            const saved = await this.suppliersService.save(dto, { auditNote: note });
            return {
                rowNo: outcome.rowNo,
                status: 'ADDED',
                supId: saved.supId,
                supName: saved.supName ?? dto.supName ?? '',
                ...(outcome.nameInFile !== undefined ? { nameInFile: outcome.nameInFile } : {}),
            };
        }
        catch (error) {
            if (error instanceof common_1.HttpException) {
                return notAdded(problemsOfRefusal(error, specs));
            }
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error(`Supplier import row ${outcome.rowNo} failed: ${message}`);
            return notAdded([(0, import_problems_1.wordedProblem)({ severity: 'ERROR', code: supplier_import_error_codes_1.SupplierImportErrorCode.ROW_FAILED, message })]);
        }
    }
    rowOf(outcome) {
        const { dto: _dto, looksSame: _looksSame, ...row } = outcome;
        return row;
    }
    async writeWorkbook(ctx, problemRows) {
        const visible = ctx.specs.filter((spec) => !spec.hidden);
        const listOf = (spec) => {
            switch (spec.key) {
                case 'supGroupId':
                    return LIST.GROUPS;
                case 'supStateCode':
                    return LIST.STATES;
                case 'supGstType':
                    return LIST.GST;
                case 'supPurchaseType':
                    return LIST.PURCHASE;
                case 'supMsmeCategory':
                    return LIST.MSME_CATEGORY;
                case 'supMsmeActivity':
                    return LIST.MSME_ACTIVITY;
                default:
                    return spec.kind === 'YESNO' ? LIST.YESNO : null;
            }
        };
        const columns = visible.map((spec) => ({
            header: spec.header,
            shaded: spec.required,
            textFormat: spec.kind === 'DIGITS' || spec.kind === 'UPPER' || spec.key === supplier_import_columns_1.BANK_KEYS.accountNo,
            listName: listOf(spec),
        }));
        const howToRows = visible.map((spec) => {
            const entry = ctx.defaults.byKey.get(spec.key);
            const mustFill = spec.mustType ? 'Yes' : spec.required ? (entry ? 'Yes*' : 'Yes') : 'No';
            let blank;
            if (spec.key === 'supName') {
                blank = 'Not allowed: the row is an error.';
            }
            else if (spec.key === 'supGstType') {
                blank = 'Regular with a GSTIN, Unregistered without.';
            }
            else if (spec.key === 'supStateCode') {
                blank = `From the GSTIN; Overseas = 96; else ${entry ? entry.display : 'an error (no default)'}.`;
            }
            else if (spec.key === 'supPurchaseType') {
                blank = `Import for an Overseas supplier; else ${entry ? entry.display : 'Local'}.`;
            }
            else if (spec.key === 'supIsImport') {
                blank = `Yes for an Overseas supplier; else ${entry ? entry.display : 'No'}.`;
            }
            else if (spec.key === supplier_import_columns_1.BANK_KEYS.holder) {
                blank = 'The supplier name as typed in this file.';
            }
            else if ((0, supplier_import_columns_1.isBankKey)(spec.key)) {
                blank = 'Left empty (no bank account when Bank name and Account no are both blank).';
            }
            else if (entry) {
                blank = `Blank = ${entry.display}`;
            }
            else {
                blank = spec.required ? 'An error: the default template has none.' : 'Left empty.';
            }
            const what = WHAT_TO_TYPE[spec.key] ??
                ((0, supplier_import_columns_1.isRegionalKey)(spec.key) ? 'Text in any language, e.g. Tamil.' : (WHAT_BY_KIND[spec.kind] ?? ''));
            const limit = spec.exactLength
                ? ` Exactly ${spec.exactLength}.`
                : spec.maxLength && spec.kind === 'TEXT'
                    ? ` Up to ${spec.maxLength} letters.`
                    : '';
            return [spec.header, mustFill, `${what}${limit}`, blank];
        });
        const regionalLines = visible.some((spec) => (0, supplier_import_columns_1.isRegionalKey)(spec.key))
            ? [
                ['', '', '', ''],
                ['Regional', '', "The name and address in the regional language, as on the card's Regional tab.", ''],
            ]
            : [];
        const bankLines = visible.some((spec) => (0, supplier_import_columns_1.isBankKey)(spec.key))
            ? [
                ['', '', '', ''],
                ['Bank', '', 'One bank account per row, saved as the default account. Add more accounts on the Supplier card.', ''],
            ]
            : [];
        return (0, import_workbook_writer_1.writeImportWorkbook)({
            sheetName: exports.SUPPLIER_IMPORT_SHEET,
            columns,
            howTo: {
                sheetName: 'How to fill',
                headers: ['Column', 'Must fill?', 'What to type', 'A blank cell takes'],
                rows: [
                    ...howToRows,
                    ['', '', 'Yes* = the default template fills a blank cell.', ''],
                    ...bankLines,
                    ...regionalLines,
                ],
            },
            lists: {
                sheetName: 'Lists',
                lists: [
                    { name: LIST.GROUPS, values: ctx.masters.groups.map((g) => g.name) },
                    { name: LIST.STATES, values: ctx.masters.states.filter((s) => s.active).map((s) => s.name) },
                    { name: LIST.GST, values: GST_TYPE_WORDS },
                    { name: LIST.PURCHASE, values: supplier_import_defaults_1.PURCHASE_TYPES.map((p) => p.word) },
                    { name: LIST.MSME_CATEGORY, values: supplier_import_defaults_1.MSME_CATEGORIES.map((m) => m.word) },
                    { name: LIST.MSME_ACTIVITY, values: supplier_import_defaults_1.MSME_ACTIVITIES.map((m) => m.word) },
                    { name: LIST.YESNO, values: ['Yes', 'No'] },
                ],
            },
            ...(problemRows ? { lead: problemRows.lead, rows: problemRows.rows } : {}),
        });
    }
};
exports.SupplierImportService = SupplierImportService;
exports.SupplierImportService = SupplierImportService = SupplierImportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        app_setting_value_service_1.AppSettingValueService,
        suppliers_service_1.SuppliersService])
], SupplierImportService);
//# sourceMappingURL=supplier-import.service.js.map