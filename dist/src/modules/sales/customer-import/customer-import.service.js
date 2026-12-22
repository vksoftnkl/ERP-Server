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
var CustomerImportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomerImportService = exports.rowList = exports.parseProblemRows = exports.XLSX_CONTENT_TYPE = exports.CUSTOMER_IMPORT_MAX_BATCH = exports.CUSTOMER_IMPORT_SHEET = exports.CUSTOMER_IMPORT_MENU_ID = void 0;
exports.problemsOfRefusal = problemsOfRefusal;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const import_file_reader_1 = require("../../../common/master-import/import-file.reader");
const import_problems_1 = require("../../../common/master-import/import-problems");
const import_request_1 = require("../../../common/master-import/import-request");
Object.defineProperty(exports, "parseProblemRows", { enumerable: true, get: function () { return import_request_1.parseProblemRows; } });
Object.defineProperty(exports, "rowList", { enumerable: true, get: function () { return import_request_1.rowList; } });
const import_scope_1 = require("../../../common/master-import/import-scope");
const import_workbook_writer_1 = require("../../../common/master-import/import-workbook.writer");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const app_setting_value_service_1 = require("../../settings/appSettings/app-setting-value.service");
const till_dates_1 = require("../../till/till-dates");
const business_day_1 = require("../../txn-date/business-day");
const customer_service_1 = require("../customer/customer.service");
const loyalty_ledger_service_1 = require("../posting/loyalty-ledger.service");
const save_customer_dto_1 = require("../customer/dto/save-customer.dto");
const customer_import_columns_1 = require("./customer-import.columns");
const customer_import_defaults_1 = require("./customer-import.defaults");
const customer_import_lookups_1 = require("./customer-import.lookups");
const customer_import_rows_1 = require("./customer-import.rows");
const customer_import_visibility_1 = require("./customer-import.visibility");
const customer_import_error_codes_1 = require("./types/customer-import-error-codes");
exports.CUSTOMER_IMPORT_MENU_ID = 313;
exports.CUSTOMER_IMPORT_SHEET = 'Customers';
exports.CUSTOMER_IMPORT_MAX_BATCH = 200;
exports.XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const NEW_CUSTOMER_ID = '00000000-0000-0000-0000-000000000000';
function expiryRuleText(program) {
    switch (program.expiryBasis) {
        case 'EARN_DATE':
            return `${program.validDays ?? 0} days after the import day`;
        case 'MONTH_END':
            return 'at the end of the import month';
        case 'YEAR_END':
            return 'on 31/03, the end of the financial year';
        case 'SCHEME_END_DATE':
            return program.endDate ? `on the program's end date, ${dmyText(program.endDate)}` : 'never';
        default:
            return 'never';
    }
}
function coverageText(program) {
    const except = program.typesOut.length > 0 ? ` except ${program.typesOut.join(', ')}` : '';
    if (program.custScope === 'ALL') {
        return `every Customer type${except}`;
    }
    const label = program.typesIn.length === 1 ? 'Customer type' : 'Customer types';
    return `${label} ${program.typesIn.join(', ')}${except}`;
}
function dmyText(iso) {
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
}
function isCardNoClash(error) {
    if (!(0, module_shared_utils_1.isUniqueConstraintError)(error)) {
        return false;
    }
    const meta = error.meta;
    const text = `${error instanceof Error ? error.message : ''} ${typeof meta?.message === 'string' ? meta.message : ''}`;
    return /lmb_card_no/i.test(text);
}
function pointsText(points) {
    return new client_1.Prisma.Decimal(points).toString();
}
const LIST = {
    AREAS: 'Areas',
    TYPES: 'Customer types',
    LEVELS: 'Price levels',
    STATES: 'States',
    GST: 'GST types',
    YESNO: 'Yes / No',
};
const GST_TYPE_WORDS = ['Regular', 'Composition', 'SEZ', 'Overseas', 'Unregistered'];
const WHAT_TO_TYPE = {
    cusName: 'The customer\'s name. If it is already used, the choice on the import screen decides (Skip, add the area, add the mobile).',
    cusGstNo: 'The 15-character GSTIN. A blank State is taken from it.',
    cusGroupId: 'A customer type from the Lists sheet.',
    cusAreaId: 'An area from the Lists sheet.',
    cusGstType: 'Regular, Composition, SEZ, Overseas or Unregistered. Blank = Regular with a GSTIN, Unregistered without.',
    cusPriceLevelId: 'A price level from the Lists sheet (its name or short name).',
    cusPanNo: '5 letters, 4 digits, 1 letter.',
    cusStateCode: 'The state name or its 2-digit code, e.g. Tamil Nadu or 33.',
    cusPin: 'The 6-digit PIN.',
    cusPhone1: 'Digits only, up to 20. Spaces, + and - are dropped.',
    cusEmail: 'An email address.',
    cusAadharNo: 'The 12 digits.',
    cusBirthDate: 'dd/mm/yyyy, e.g. 15/08/1985.',
    cusMarriageDate: 'dd/mm/yyyy, e.g. 15/08/1985.',
    loyaltyPoints: 'Opening loyalty points: a number more than 0, at most 2 decimals. Blank or 0 = no opening points.',
    loyaltyExpiresOn: 'dd/mm/yyyy, on or after the import day. Read only when the row has opening points.',
    loyaltyCardNo: `The loyalty card no: up to ${customer_import_columns_1.LOYALTY_CARD_MAX} letters, digits or -. Not on another customer's card. A card with no points still opens the wallet.`,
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
    return (0, import_request_1.problemsOfRefusal)(error, specs, { rowFailedCode: customer_import_error_codes_1.CustomerImportErrorCode.ROW_FAILED, nameExistsCode: 'CUSTOMER_NAME_EXISTS' });
}
let CustomerImportService = CustomerImportService_1 = class CustomerImportService {
    prisma;
    requestContext;
    appSettingValues;
    customerService;
    loyaltyLedger;
    logger = new common_1.Logger(CustomerImportService_1.name);
    constructor(prisma, requestContext, appSettingValues, customerService, loyaltyLedger) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.appSettingValues = appSettingValues;
        this.customerService = customerService;
        this.loyaltyLedger = loyaltyLedger;
    }
    async template(dto) {
        await this.assertAllowed('view', 'open Customer Import', dto);
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const bytes = await this.writeWorkbook(ctx, null);
        return { bytes, fileName: 'customer-import-template.xlsx' };
    }
    async check(dto, upload) {
        await this.assertAllowed('view', 'open Customer Import', dto);
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const read = await (0, import_file_reader_1.readImportFile)(upload, {
            codePrefix: customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX,
            sheet: dto.sheet,
            defaultSheet: exports.CUSTOMER_IMPORT_SHEET,
            isDataSheet: (0, import_request_1.hasNameColumn)(ctx.specs, 'cusName'),
        });
        const match = this.matchOrRefuse(read.sheet, ctx.specs);
        (0, import_request_1.assertHasRows)(read.sheet, customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX);
        const nameTaken = dto.nameTaken ?? 'SKIP';
        const outcomes = await this.checkRows(ctx, read.sheet, match, nameTaken, null);
        await this.safetyNet(outcomes, ctx.specs);
        const counts = (0, import_problems_1.countRows)(outcomes, 'cusName');
        let loyaltyPoints = new client_1.Prisma.Decimal(0);
        for (const outcome of outcomes) {
            if (outcome.ticked && outcome.loyalty?.points) {
                loyaltyPoints = loyaltyPoints.plus(outcome.loyalty.points);
            }
        }
        const inFile = new Set([...match.byIndex.values()].map((spec) => spec.key));
        const headers = new Map(ctx.specs.map((spec) => [spec.key, spec.header]));
        return {
            fileName: read.fileName,
            fileHash: read.fileHash,
            sheet: read.sheet.sheet,
            sheets: read.sheet.sheets,
            nameTaken,
            columns: (0, customer_import_columns_1.gridColumns)(ctx.specs, inFile),
            notes: (0, import_problems_1.fileNotes)(match, ctx.defaults.gone, customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX, customer_import_defaults_1.templateHeaderOf),
            defaults: (0, customer_import_defaults_1.defaultsList)(ctx.defaults, headers),
            counts,
            loyaltyPoints: loyaltyPoints.toFixed(2),
            rows: outcomes.map((outcome) => this.rowOf(outcome)),
        };
    }
    async run(dto, upload) {
        await this.assertAllowed('create', 'import customers', dto);
        const wanted = (0, import_request_1.rowList)(dto.rows);
        (0, import_request_1.assertBatch)(wanted, customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX, exports.CUSTOMER_IMPORT_MAX_BATCH);
        const yes = new Set((0, import_request_1.rowList)(dto.yesRows));
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const read = await (0, import_file_reader_1.readImportFile)(upload, {
            codePrefix: customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX,
            sheet: dto.sheet,
            defaultSheet: exports.CUSTOMER_IMPORT_SHEET,
            isDataSheet: (0, import_request_1.hasNameColumn)(ctx.specs, 'cusName'),
        });
        this.assertSameFile(read.fileHash, dto.fileHash, read.sheet, wanted);
        const match = this.matchOrRefuse(read.sheet, ctx.specs);
        const nameTaken = dto.nameTaken ?? 'SKIP';
        const last = Math.max(...wanted);
        const outcomes = await this.checkRows(ctx, read.sheet, match, nameTaken, last);
        const wantedSet = new Set(wanted);
        const results = [];
        for (const outcome of outcomes) {
            if (!wantedSet.has(outcome.rowNo)) {
                continue;
            }
            results.push(await this.importRow(outcome, yes, ctx, read.fileName, read.fileHash));
        }
        const added = results.filter((result) => result.status === 'ADDED').length;
        return {
            fileName: read.fileName,
            counts: { sent: wanted.length, added, notAdded: results.length - added },
            results,
        };
    }
    async problemFile(dto, upload) {
        await this.assertAllowed('view', 'open Customer Import', dto);
        const problems = (0, import_request_1.parseProblemsOrRefuse)(dto.problems, customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX);
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const read = await (0, import_file_reader_1.readImportFile)(upload, {
            codePrefix: customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX,
            sheet: dto.sheet,
            defaultSheet: exports.CUSTOMER_IMPORT_SHEET,
            isDataSheet: (0, import_request_1.hasNameColumn)(ctx.specs, 'cusName'),
        });
        this.assertSameFile(read.fileHash, dto.fileHash, read.sheet, problems.map((p) => p.rowNo));
        const match = this.matchOrRefuse(read.sheet, ctx.specs);
        const columns = ctx.specs.filter((spec) => !spec.hidden);
        const rows = (0, import_workbook_writer_1.problemFileRows)(problems, read.sheet, match.byIndex, columns);
        const bytes = await this.writeWorkbook(ctx, { lead: import_workbook_writer_1.PROBLEM_FILE_LEAD, rows });
        const stem = read.fileName.replace(/\.[^.]*$/, '') || 'customers';
        return { bytes, fileName: `${stem}-problems.xlsx` };
    }
    async assertAllowed(right, action, scope) {
        await (0, import_scope_1.assertImportAllowed)(this.prisma, {
            userId: this.requestContext.getUserId(),
            workCompanyId: this.requestContext.getCompanyId(),
            menuId: exports.CUSTOMER_IMPORT_MENU_ID,
            codePrefix: customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX,
            right,
            action,
            companyId: scope.companyId,
            branchId: scope.branchId,
        });
    }
    async loadContext(companyId, branchId) {
        const [formFields, masters, settings, day] = await Promise.all([
            (0, customer_import_visibility_1.loadCustomerFormFields)(this.prisma),
            (0, customer_import_lookups_1.loadImportMasters)(this.prisma, companyId),
            this.appSettingValues.resolveEffective({ companyId, branchId, deviceId: null, userId: null }),
            (0, business_day_1.businessTodayFor)(this.prisma, { companyId, branchId }),
        ]);
        const [year, programs] = await Promise.all([
            (0, business_day_1.yearHoldingDate)(this.prisma, companyId, day),
            (0, customer_import_lookups_1.loadLivePrograms)(this.prisma, { companyId, branchId, day }),
        ]);
        const template = (0, customer_import_defaults_1.templateOf)(settings);
        const templateBranch = (0, customer_import_defaults_1.templateBranchId)(template.json);
        const branchLive = templateBranch !== null && (await (0, import_scope_1.isLiveBranchOf)(this.prisma, companyId, templateBranch));
        const defaults = (0, customer_import_defaults_1.resolveDefaults)({
            json: template.json,
            source: template.source,
            masters,
            companyId,
            branchLive,
        });
        return {
            companyId,
            branchId,
            specs: (0, customer_import_columns_1.customerColumns)(formFields),
            masters,
            defaults,
            loyalty: { day, accYear: year?.fyYearName ?? (0, till_dates_1.accYearOf)(day), programs },
        };
    }
    matchOrRefuse(sheet, specs) {
        return (0, import_request_1.matchOrRefuse)(sheet, specs, { codePrefix: customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX, key: 'cusName', header: 'Customer name' });
    }
    assertSameFile(hash, sent, sheet, rowNos) {
        (0, import_request_1.assertSameFile)(hash, sent, sheet, rowNos, customer_import_error_codes_1.CUSTOMER_IMPORT_RIGHT_PREFIX);
    }
    async checkRows(ctx, sheet, match, nameTaken, lastRow) {
        const rows = lastRow === null ? sheet.rows : sheet.rows.filter((row) => row.rowNo <= lastRow);
        const candidates = (0, customer_import_rows_1.candidateNamesOf)(rows, match.byIndex, ctx.masters, ctx.defaults);
        const holders = await (0, customer_import_lookups_1.loadImportHolders)(this.prisma, { companyId: ctx.companyId, ...candidates });
        const loyalty = await this.loyaltyContext(ctx, sheet, match);
        const memory = (0, customer_import_rows_1.newRowMemory)();
        const context = {
            specs: ctx.specs,
            byIndex: match.byIndex,
            masters: ctx.masters,
            defaults: ctx.defaults,
            holders,
            nameTaken,
            loyalty,
        };
        return rows.map((row) => (0, customer_import_rows_1.checkCustomerRow)(row, context, memory));
    }
    async loyaltyContext(ctx, sheet, match) {
        const inFile = (0, customer_import_rows_1.loyaltyInFile)(sheet.rows, match.byIndex);
        if (!inFile.wanted) {
            return (0, customer_import_rows_1.noLoyalty)(ctx.loyalty.day);
        }
        const cardHolders = await (0, customer_import_lookups_1.loadCardHolders)(this.prisma, ctx.companyId, [...inFile.cardRows.keys()]);
        const schemes = new Map();
        if (ctx.loyalty.programs.length > 0) {
            const groupIds = ['', ...ctx.masters.groups.map((group) => group.id)];
            const found = await Promise.all(groupIds.map((groupId) => this.loyaltyLedger.resolveScheme(this.prisma, {
                companyId: ctx.companyId,
                branchId: ctx.branchId,
                custId: NEW_CUSTOMER_ID,
                docDate: ctx.loyalty.day,
                billType: 'ALL',
                custGroupId: groupId || null,
            })));
            groupIds.forEach((groupId, i) => schemes.set(groupId, found[i]));
        }
        return { day: ctx.loyalty.day, schemes, cardHolders, cardRows: inFile.cardRows };
    }
    async safetyNet(outcomes, specs) {
        for (const outcome of outcomes) {
            if (!outcome.dto) {
                continue;
            }
            const checked = await this.throughPipe(outcome.dto);
            if ('details' in checked) {
                (0, customer_import_rows_1.applyDtoRefusal)(outcome, checked.details, specs);
            }
        }
    }
    async throughPipe(dto) {
        return (0, import_request_1.validateImportDto)(dto, save_customer_dto_1.SaveCustomerDto);
    }
    async importRow(outcome, yes, ctx, fileName, fileHash) {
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
            return notAdded([(0, customer_import_rows_1.wordedProblem)({ severity: 'ERROR', code: customer_import_error_codes_1.CustomerImportErrorCode.NOT_CONFIRMED })]);
        }
        const checked = await this.throughPipe(outcome.dto);
        if ('details' in checked) {
            (0, customer_import_rows_1.applyDtoRefusal)(outcome, checked.details, specs);
            return notAdded(outcome.problems.filter((problem) => problem.code === customer_import_error_codes_1.CustomerImportErrorCode.VALUE_INVALID));
        }
        const dto = checked.dto;
        const loyalty = outcome.loyalty;
        const wantsLoyalty = loyalty !== null && loyalty.schemeId !== null && (loyalty.points !== null || loyalty.cardNo !== null);
        const note = `Imported from ${fileName}, row ${outcome.rowNo}` +
            (outcome.nameInFile !== undefined ? ` (name in the file: "${outcome.nameInFile}")` : '') +
            (wantsLoyalty && loyalty.points !== null
                ? ` · Opening points ${pointsText(loyalty.points)}` +
                    (loyalty.expiresOn ? ` (expire ${dmyText(loyalty.expiresOn)})` : ' (no expiry)')
                : '') +
            (wantsLoyalty && loyalty.cardNo !== null ? ` · card ${loyalty.cardNo}` : '');
        let wallet;
        try {
            const saved = await this.customerService.save(dto, {
                auditNote: note,
                ...(wantsLoyalty
                    ? {
                        afterCreate: async (tx, created) => {
                            wallet = await this.writeLoyalty(tx, ctx, outcome, created.cusId, { fileName, fileHash });
                        },
                    }
                    : {}),
            });
            return {
                rowNo: outcome.rowNo,
                status: 'ADDED',
                cusId: saved.cusId,
                cusName: saved.cusName ?? dto.cusName ?? '',
                ...(outcome.nameInFile !== undefined ? { nameInFile: outcome.nameInFile } : {}),
                ...(wallet ? { loyalty: wallet } : {}),
            };
        }
        catch (error) {
            if (error instanceof common_1.HttpException) {
                return notAdded(problemsOfRefusal(error, specs));
            }
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error(`Customer import row ${outcome.rowNo} failed: ${message}`);
            return notAdded([(0, customer_import_rows_1.wordedProblem)({ severity: 'ERROR', code: customer_import_error_codes_1.CustomerImportErrorCode.ROW_FAILED, message })]);
        }
    }
    async writeLoyalty(tx, ctx, outcome, cusId, file) {
        const loyalty = outcome.loyalty;
        const userId = this.requestContext.getUserId() ?? null;
        const createdBy = await this.actorName(tx, userId);
        let memberId;
        try {
            memberId = await this.loyaltyLedger.enrol(tx, {
                companyId: ctx.companyId,
                branchId: ctx.branchId,
                accYear: ctx.loyalty.accYear,
                custId: cusId,
                enrolledOn: ctx.loyalty.day,
                schemeId: loyalty.schemeId,
                cardNo: loyalty.cardNo,
                createdBy,
            });
        }
        catch (error) {
            if (loyalty.cardNo && isCardNoClash(error)) {
                const holders = await (0, customer_import_lookups_1.loadCardHolders)(this.prisma, ctx.companyId, [loyalty.cardNo]);
                const holder = holders.get(loyalty.cardNo.toUpperCase()) ?? '';
                (0, module_shared_utils_1.throwConflict)('Card already used', [
                    {
                        field: customer_import_columns_1.LOYALTY_CARD_KEY,
                        code: customer_import_error_codes_1.CustomerImportErrorCode.CARD_IN_USE,
                        message: `Card ${loyalty.cardNo} is already on another wallet of this company`,
                        params: { card: loyalty.cardNo, holder },
                    },
                ]);
            }
            throw error;
        }
        if (loyalty.points !== null) {
            await this.loyaltyLedger.opening(tx, {
                companyId: ctx.companyId,
                branchId: ctx.branchId,
                accYear: ctx.loyalty.accYear,
                memberId,
                schemeId: loyalty.schemeId,
                points: Number(loyalty.points),
                txnDate: ctx.loyalty.day,
                expiresOn: outcome.loyaltyExpiryTyped,
                srcKey: `CUSTOMER_IMPORT|${file.fileHash.toLowerCase()}|row ${outcome.rowNo}`,
                srcRefno: `${file.fileName} row ${outcome.rowNo}`,
                remarks: 'Opening points (Customer Import)',
                userId,
                deviceId: this.requestContext.getDeviceId() ?? null,
                createdBy,
            });
        }
        return { memberId, points: loyalty.points, expiresOn: loyalty.expiresOn, cardNo: loyalty.cardNo };
    }
    async actorName(tx, userId) {
        if (!userId) {
            return 'SYSTEM';
        }
        const [user] = await tx.$queryRaw `
      SELECT usr_login_name FROM public.user_master WHERE usr_id = ${userId}::uuid`;
        return (user?.usr_login_name ?? 'SYSTEM').slice(0, 50);
    }
    rowOf(outcome) {
        const { dto: _dto, looksSame: _looksSame, loyaltyExpiryTyped: _typed, ...row } = outcome;
        return row;
    }
    async writeWorkbook(ctx, problemRows) {
        const visible = ctx.specs.filter((spec) => !spec.hidden);
        const listOf = (spec) => {
            switch (spec.key) {
                case 'cusAreaId':
                    return LIST.AREAS;
                case 'cusGroupId':
                    return LIST.TYPES;
                case 'cusPriceLevelId':
                    return LIST.LEVELS;
                case 'cusStateCode':
                    return LIST.STATES;
                case 'cusGstType':
                    return LIST.GST;
                default:
                    return spec.kind === 'YESNO' ? LIST.YESNO : null;
            }
        };
        const columns = visible.map((spec) => ({
            header: spec.header,
            shaded: spec.required,
            textFormat: spec.kind === 'DIGITS' || spec.kind === 'UPPER' || spec.key === customer_import_columns_1.LOYALTY_CARD_KEY,
            listName: listOf(spec),
        }));
        const howToRows = visible.map((spec) => {
            const entry = ctx.defaults.byKey.get(spec.key);
            const mustFill = spec.mustType ? 'Yes' : spec.required ? (entry ? 'Yes*' : 'Yes') : 'No';
            let blank;
            if (spec.key === customer_import_columns_1.LOYALTY_POINTS_KEY) {
                blank = 'No opening points.';
            }
            else if (spec.key === customer_import_columns_1.LOYALTY_EXPIRY_KEY) {
                blank = "The program's own rule, counted from the import day.";
            }
            else if (spec.key === customer_import_columns_1.LOYALTY_CARD_KEY) {
                blank = 'No card.';
            }
            else if (spec.key === 'cusName') {
                blank = 'Not allowed: the row is an error.';
            }
            else if (spec.key === 'cusGstType') {
                blank = 'Regular with a GSTIN, Unregistered without.';
            }
            else if (spec.key === 'cusStateCode') {
                blank = `From the GSTIN; Overseas = 96; else ${entry ? entry.display : 'an error (no default)'}.`;
            }
            else if (entry) {
                blank = `Blank = ${entry.display}`;
            }
            else {
                blank = spec.required ? 'An error: the default template has none.' : 'Left empty.';
            }
            const what = WHAT_TO_TYPE[spec.key] ??
                ((0, customer_import_columns_1.isRegionalKey)(spec.key) ? 'Text in any language, e.g. Tamil.' : (WHAT_BY_KIND[spec.kind] ?? ''));
            const limit = (0, customer_import_columns_1.isLoyaltyKey)(spec.key)
                ? ''
                : spec.exactLength
                    ? ` Exactly ${spec.exactLength}.`
                    : spec.maxLength && spec.kind === 'TEXT'
                        ? ` Up to ${spec.maxLength} letters.`
                        : '';
            return [spec.header, mustFill, `${what}${limit}`, blank];
        });
        const regionalLines = visible.some((spec) => (0, customer_import_columns_1.isRegionalKey)(spec.key))
            ? [
                ['', '', '', ''],
                ['Regional', '', 'The name and address in the regional language, as on the card\'s Regional tab.', ''],
            ]
            : [];
        const loyaltyLines = [];
        loyaltyLines.push(['', '', '', '']);
        if (ctx.loyalty.programs.length === 0) {
            loyaltyLines.push([
                'Loyalty',
                '',
                'No loyalty program is running at this branch: leave these 3 columns blank, or set one up in Loyalty Programs first.',
                '',
            ]);
        }
        else {
            loyaltyLines.push([
                'Loyalty',
                '',
                'Opening points go to the loyalty program the customer\'s bills would earn under (by Customer type). Programs running at this branch on ' +
                    `${dmyText(ctx.loyalty.day)}:`,
                '',
            ]);
            for (const program of ctx.loyalty.programs) {
                loyaltyLines.push([
                    '',
                    '',
                    `${program.name}: for ${coverageText(program)}; points expire ${expiryRuleText(program)}.`,
                    '',
                ]);
            }
        }
        loyaltyLines.push([
            '',
            '',
            'A row with opening points or a loyalty card no gets Allow loyalty = Yes when that cell is blank; a row that says No there is an error.',
            '',
        ]);
        return (0, import_workbook_writer_1.writeImportWorkbook)({
            sheetName: exports.CUSTOMER_IMPORT_SHEET,
            columns,
            howTo: {
                sheetName: 'How to fill',
                headers: ['Column', 'Must fill?', 'What to type', 'A blank cell takes'],
                rows: [
                    ...howToRows,
                    ['', '', 'Yes* = the default template fills a blank cell.', ''],
                    ...regionalLines,
                    ...loyaltyLines,
                ],
            },
            lists: {
                sheetName: 'Lists',
                lists: [
                    { name: LIST.AREAS, values: ctx.masters.areas.map((a) => a.name) },
                    { name: LIST.TYPES, values: ctx.masters.groups.map((g) => g.name) },
                    { name: LIST.LEVELS, values: ctx.masters.priceLevels.map((p) => p.name) },
                    { name: LIST.STATES, values: ctx.masters.states.filter((s) => s.active).map((s) => s.name) },
                    { name: LIST.GST, values: GST_TYPE_WORDS },
                    { name: LIST.YESNO, values: ['Yes', 'No'] },
                ],
            },
            ...(problemRows ? { lead: problemRows.lead, rows: problemRows.rows } : {}),
        });
    }
};
exports.CustomerImportService = CustomerImportService;
exports.CustomerImportService = CustomerImportService = CustomerImportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        app_setting_value_service_1.AppSettingValueService,
        customer_service_1.CustomerService,
        loyalty_ledger_service_1.LoyaltyLedgerService])
], CustomerImportService);
//# sourceMappingURL=customer-import.service.js.map