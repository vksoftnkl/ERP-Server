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
var ItemImportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ItemImportService = exports.XLSX_CONTENT_TYPE = exports.ITEM_IMPORT_MAX_BATCH = exports.ITEM_IMPORT_MAX_ROWS = exports.ITEM_IMPORT_SHEET = exports.ITEM_CARD_MENU_ID = exports.ITEM_IMPORT_MENU_ID = void 0;
exports.assertNotOldTemplate = assertNotOldTemplate;
const common_1 = require("@nestjs/common");
const import_columns_1 = require("../../../common/master-import/import-columns");
const import_defaults_1 = require("../../../common/master-import/import-defaults");
const import_file_reader_1 = require("../../../common/master-import/import-file.reader");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const import_problems_1 = require("../../../common/master-import/import-problems");
const import_request_1 = require("../../../common/master-import/import-request");
const import_scope_1 = require("../../../common/master-import/import-scope");
const import_visibility_1 = require("../../../common/master-import/import-visibility");
const import_workbook_writer_1 = require("../../../common/master-import/import-workbook.writer");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const app_setting_value_service_1 = require("../../settings/appSettings/app-setting-value.service");
const save_item_composite_dto_1 = require("../items-master/dto/save-item-composite.dto");
const item_hsn_check_service_1 = require("../items-master/item-hsn-check.service");
const items_master_service_1 = require("../items-master/items-master.service");
const item_import_columns_1 = require("./item-import.columns");
const item_import_defaults_1 = require("./item-import.defaults");
const item_import_lookups_1 = require("./item-import.lookups");
const item_import_prices_1 = require("./item-import.prices");
const item_import_refusals_1 = require("./item-import.refusals");
const item_import_rows_1 = require("./item-import.rows");
const item_import_error_codes_1 = require("./types/item-import-error-codes");
exports.ITEM_IMPORT_MENU_ID = 316;
exports.ITEM_CARD_MENU_ID = 29;
exports.ITEM_IMPORT_SHEET = 'Items';
exports.ITEM_IMPORT_MAX_ROWS = 5000;
exports.ITEM_IMPORT_MAX_BATCH = 200;
exports.XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SLOTS = ['a', 'b', 'c', 'd'];
const LIST = {
    UNITS: 'Units',
    GROUPS: 'Item groups',
    BRANDS: 'Brands',
    CATEGORIES: 'Categories',
    SECTIONS: 'Sections',
    TAXES: 'Taxes',
    PRESETS: 'Tracked as',
    SUPPLIERS: 'Suppliers',
    GODOWNS: 'Godowns',
    YESNO: 'Yes / No',
    REORDER_TYPES: 'Reorder types',
    FOOD: 'Food types',
    ITC: 'ITC',
};
const HOW_TO_STEPS = [
    '1  One row per item. Fill the columns you need; everything under MORE (optional), behind the [+] above the columns, may stay empty.',
    '2  Units BIGGEST first: Unit 1 = the unit you buy in. The LAST unit you fill is the base: stock is counted in it.',
    '3  Unit 2 in one Unit 1 = how many Unit 2 make one Unit 1 (10 DZ in a BOX). Unit 3 in one Unit 2 the same (12 PCS in a DZ).',
    '4  Weight: type it once, on Unit 1. The other units get their share (BOX 50 kg -> DZ 5 kg -> PCS 0.416667 kg).',
    '5  Cost: type it on one unit; a unit you name with a blank cost gets its share (BOX 60 -> DZ 6.00 -> PCS 0.50). Selling prices and MRP: type them on each unit you sell in; a blank one stays blank.',
    '6  Prices with tax? Yes or blank = your Cost and prices include GST; No = without GST. MRP is always with GST.',
    '7  Barcode: the code of that unit\'s pack; two or more: commas between them.',
    '8  Do not change rows 1 and 2. Lists come from the Lists sheet: create a missing unit, group or brand first.',
];
const REORDER_UNIT_WORDS = 'A number in Unit 1 (the biggest unit), e.g. boxes.';
const WHAT_TO_TYPE = {
    item_name_en: 'As it should read on bills. A name already an item: skipped.',
    item_default_tax_id: 'A tax from the list, or its rate when only one tax has it (e.g. 18).',
    item_hsn_code: 'The HSN / SAC code in digits, up to 8, e.g. 19053100.',
    item_group_id: 'An item group from the list.',
    item_brand_id: 'A brand from the list.',
    [item_import_columns_1.SWITCH_KEYS.prices]: 'Yes or No: are the Cost and prices of this row typed with GST?',
    [item_import_columns_1.UNIT_KEYS.unit(1)]: 'The biggest unit (BOX), or the only one (PCS).',
    [item_import_columns_1.UNIT_KEYS.weight(1)]: 'Weight of one Unit 1 in kg, e.g. 50. The other units get their share.',
    [item_import_columns_1.UNIT_KEYS.unit(2)]: 'A smaller unit inside Unit 1 (DZ).',
    [item_import_columns_1.UNIT_KEYS.count(2)]: 'How many Unit 2 make one Unit 1: a count above 1 (10).',
    [item_import_columns_1.UNIT_KEYS.unit(3)]: 'A smaller unit inside Unit 2 (PCS).',
    [item_import_columns_1.UNIT_KEYS.count(3)]: 'How many Unit 3 make one Unit 2: a count above 1 (12).',
    [item_import_columns_1.DEFAULT_UNIT_KEY]: 'The unit bills start in. Type the name of one of this row\'s units, e.g. DZ, or leave it blank.',
    [item_import_columns_1.BIG_UNIT_KEY]: 'The item\'s big unit. Type the name of one of this row\'s units, e.g. BOX, or leave it blank.',
    [item_import_columns_1.UNIT_KEYS.weight(2)]: 'Weight of one Unit 2 in kg, when it is not its share of Unit 1 (packing).',
    [item_import_columns_1.UNIT_KEYS.weight(3)]: 'Weight of one Unit 3 in kg, when it is not its share.',
    [item_import_columns_1.SWITCH_KEYS.cost]: 'Yes or No: is the Cost typed with GST (e.g. No for costs from bills without GST)?',
    [item_import_columns_1.REORDER_KEYS.godown]: 'A godown of this branch from the list.',
    [item_import_columns_1.REORDER_KEYS.min]: `${REORDER_UNIT_WORDS} The least stock to keep: 5 = 5 boxes.`,
    [item_import_columns_1.REORDER_KEYS.max]: `${REORDER_UNIT_WORDS} The most stock to keep.`,
    [item_import_columns_1.REORDER_KEYS.level]: `${REORDER_UNIT_WORDS} Order again when stock falls to this.`,
    [item_import_columns_1.REORDER_KEYS.qty]: `${REORDER_UNIT_WORDS} How much to order each time.`,
    [item_import_columns_1.REORDER_KEYS.type]: 'Purchase or Production.',
    item_track_preset_id: 'How stock is kept: a Tracked as from the list (e.g. Plain stock, Batch + expiry).',
    item_itc_class: 'Eligible, Ineligible or Blocked 17(5).',
    item_food_type: 'Veg, Non-veg or Not food.',
    item_min_shelf_life_pct: 'A number from 0 to 100.',
    item_shortage_pct: 'A number from 0 to 100.',
};
function unitWhatToType(key) {
    const m = /^u([123])_(barcode|cost|price_[a-d]|mrp|min)$/.exec(key);
    if (!m)
        return null;
    const unit = `one Unit ${m[1]}`;
    switch (m[2]) {
        case 'barcode':
            return `The barcode on ${unit}; two or more: commas between them.`;
        case 'cost':
            return `The cost of ${unit}, with or without GST as "Cost with tax?" says.`;
        case 'mrp':
            return `The MRP of ${unit}, with GST.`;
        case 'min':
            return `The lowest price ${unit} may be sold at, with GST.`;
        default:
            return `This price of ${unit}, with or without GST as "Prices with tax?" says.`;
    }
}
const WHAT_BY_KIND = {
    TEXT: 'Text.',
    DIGITS: 'Digits only.',
    LOOKUP: 'A value from the list.',
    YESNO: 'Yes or No.',
    INT: 'A whole number of 0 or more.',
    DECIMAL: 'A number of 0 or more.',
};
const BLOCK_LOOK = {
    ITEM: { title: 'ITEM', band: 'FFD9DEE6', tint: 'FFEEF1F5', ink: 'FF334155' },
    U1: { title: 'UNIT 1 · the BIGGEST unit (a one-unit item: its only unit)', band: 'FFBFE3CB', tint: 'FFE7F5EC', ink: 'FF166534' },
    U2: { title: 'UNIT 2 · inside Unit 1 (optional)', band: 'FFC9D6F5', tint: 'FFE8EEFC', ink: 'FF1E40AF' },
    U3: { title: 'UNIT 3 · inside Unit 2 (optional)', band: 'FFF3D7A6', tint: 'FFFDF3E3', ink: 'FF92400E' },
    MORE: { title: 'MORE (optional)', band: 'FFE2E4E8', tint: 'FFF3F4F6', ink: 'FF4B5563' },
};
const REQUIRED_TINT = 'FFFCE7E7';
function widthOf(key, header, block) {
    if (key === 'item_name_en')
        return 30;
    if (key === 'item_group_id')
        return 18;
    if (key === 'item_brand_id')
        return 14;
    if (/_barcode$/.test(key))
        return 18;
    if (block === 'MORE')
        return Math.min(24, Math.max(12, header.length + 2));
    return 11;
}
function assertNotOldTemplate(sheet) {
    const marker = (0, item_import_columns_1.oldTemplateMarker)(sheet.headers);
    if (marker === null) {
        return;
    }
    (0, module_shared_utils_1.throwUnprocessable)('Import file refused', [
        {
            field: 'file',
            code: item_import_error_codes_1.ItemImportErrorCode.OLD_TEMPLATE,
            message: `The file was made from the 14-12 template (it has "${marker}"); units now go biggest first`,
            params: { column: marker, sheet: sheet.sheet },
        },
    ]);
}
function settingOf(items, key) {
    const item = items.find((entry) => entry.asdKey === key);
    return item?.value ?? item?.asdDefaultValue ?? null;
}
let ItemImportService = ItemImportService_1 = class ItemImportService {
    prisma;
    requestContext;
    appSettingValues;
    itemsMasterService;
    itemHsnCheck;
    logger = new common_1.Logger(ItemImportService_1.name);
    constructor(prisma, requestContext, appSettingValues, itemsMasterService, itemHsnCheck) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.appSettingValues = appSettingValues;
        this.itemsMasterService = itemsMasterService;
        this.itemHsnCheck = itemHsnCheck;
    }
    async template(dto) {
        await this.assertAllowed('view', 'open Item Import', dto);
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const bytes = await this.writeWorkbook(ctx, null);
        return { bytes, fileName: 'item-import-template.xlsx' };
    }
    async check(dto, upload) {
        await this.assertAllowed('view', 'open Item Import', dto);
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const read = await this.readFile(upload, dto.sheet, ctx.specs);
        const match = this.matchOrRefuse(read.sheet, ctx.specs);
        (0, import_request_1.assertHasRows)(read.sheet, item_import_error_codes_1.ITEM_IMPORT_RIGHT_PREFIX);
        const outcomes = await this.checkRows(ctx, read.sheet, match, null);
        await this.safetyNet(outcomes, ctx.specs);
        const inFile = new Set([...match.byIndex.values()].map((spec) => spec.key));
        return {
            fileName: read.fileName,
            fileHash: read.fileHash,
            sheet: read.sheet.sheet,
            sheets: read.sheet.sheets,
            columns: (0, item_import_columns_1.gridColumns)(ctx.specs, inFile, ctx.levels.filter((level) => level.on).map((level) => level.slot)),
            notes: this.notesOf(match, ctx),
            defaults: (0, item_import_defaults_1.defaultsList)(ctx.defaults, ctx.specs),
            priceLevels: ctx.levels.filter((level) => level.on).map(({ on: _on, ...level }) => level),
            counts: (0, import_problems_1.countRows)(outcomes, 'item_name_en'),
            rows: outcomes.map((outcome) => this.rowOf(outcome)),
        };
    }
    async run(dto, upload) {
        await this.assertAllowed('create', 'import items', dto);
        const wanted = (0, import_request_1.rowList)(dto.rows);
        (0, import_request_1.assertBatch)(wanted, item_import_error_codes_1.ITEM_IMPORT_RIGHT_PREFIX, exports.ITEM_IMPORT_MAX_BATCH);
        const yes = new Set((0, import_request_1.rowList)(dto.yesRows));
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const read = await this.readFile(upload, dto.sheet, ctx.specs);
        (0, import_request_1.assertSameFile)(read.fileHash, dto.fileHash, read.sheet, wanted, item_import_error_codes_1.ITEM_IMPORT_RIGHT_PREFIX);
        const match = this.matchOrRefuse(read.sheet, ctx.specs);
        const outcomes = await this.checkRows(ctx, read.sheet, match, Math.max(...wanted));
        const wantedSet = new Set(wanted);
        const results = [];
        for (const outcome of outcomes) {
            if (wantedSet.has(outcome.rowNo)) {
                results.push(await this.importRow(outcome, yes, ctx, read.fileName));
            }
        }
        const added = results.filter((result) => result.status === 'ADDED').length;
        return {
            fileName: read.fileName,
            counts: { sent: wanted.length, added, notAdded: results.length - added },
            results,
        };
    }
    async problemFile(dto, upload) {
        await this.assertAllowed('view', 'open Item Import', dto);
        const problems = (0, import_request_1.parseProblemsOrRefuse)(dto.problems, item_import_error_codes_1.ITEM_IMPORT_RIGHT_PREFIX, exports.ITEM_IMPORT_MAX_ROWS);
        const ctx = await this.loadContext(dto.companyId, dto.branchId);
        const read = await this.readFile(upload, dto.sheet, ctx.specs);
        (0, import_request_1.assertSameFile)(read.fileHash, dto.fileHash, read.sheet, problems.map((p) => p.rowNo), item_import_error_codes_1.ITEM_IMPORT_RIGHT_PREFIX);
        const match = this.matchOrRefuse(read.sheet, ctx.specs);
        const columns = ctx.specs.filter((spec) => !spec.hidden);
        const rows = (0, import_workbook_writer_1.problemFileRows)(problems, read.sheet, match.byIndex, columns);
        const bytes = await this.writeWorkbook(ctx, { lead: import_workbook_writer_1.PROBLEM_FILE_LEAD, rows });
        const stem = read.fileName.replace(/\.[^.]*$/, '') || 'items';
        return { bytes, fileName: `${stem}-problems.xlsx` };
    }
    async assertAllowed(right, action, scope) {
        await (0, import_scope_1.assertImportAllowed)(this.prisma, {
            userId: this.requestContext.getUserId(),
            workCompanyId: this.requestContext.getCompanyId(),
            menuId: exports.ITEM_IMPORT_MENU_ID,
            codePrefix: item_import_error_codes_1.ITEM_IMPORT_RIGHT_PREFIX,
            right,
            action,
            companyId: scope.companyId,
            branchId: scope.branchId,
        });
    }
    async loadContext(companyId, branchId) {
        const [formFields, masters, settings, levelRows, hsnRule] = await Promise.all([
            (0, import_visibility_1.loadFormFields)(this.prisma, exports.ITEM_CARD_MENU_ID),
            (0, item_import_lookups_1.loadItemImportMasters)(this.prisma, { companyId, branchId }),
            this.appSettingValues.resolveEffective({ companyId, branchId, deviceId: null, userId: null }),
            (0, item_import_lookups_1.loadPriceLevels)(this.prisma),
            this.itemHsnCheck.ruleFor({ companyId, branchId }),
        ]);
        const count = Math.min(4, Math.max(1, Number.parseInt(settingOf(settings, 'inventory.price_level_count') ?? '4', 10) || 4));
        const levels = SLOTS.map((slot, index) => {
            const row = levelRows.find((level) => level.id === index + 1);
            return {
                slot,
                id: index + 1,
                name: row?.name?.trim() || `Price ${slot.toUpperCase()}`,
                short: row?.short ?? null,
                on: row?.active === true && index + 1 <= count,
            };
        });
        const skipMrp = (settingOf(settings, 'inventory.skip_mrp') ?? '').trim().toLowerCase() === 'true';
        const belowCost = (0, item_import_prices_1.belowCostActionOf)(settingOf(settings, 'inventory.below_cost_price'));
        const template = (0, import_defaults_1.readFormDefaults)(settings, item_import_defaults_1.ITEM_TEMPLATE_SETTING_KEY);
        const defaults = (0, item_import_defaults_1.resolveItemDefaults)({ json: template.json, source: template.source, masters });
        const specs = (0, item_import_columns_1.itemColumns)({ formFields, levels, skipMrp });
        return { companyId, branchId, specs, masters, defaults, levels, skipMrp, belowCost, hsnRule };
    }
    async readFile(upload, sheet, specs) {
        const read = await (0, import_file_reader_1.readImportFile)(upload, {
            codePrefix: item_import_error_codes_1.ITEM_IMPORT_RIGHT_PREFIX,
            sheet,
            defaultSheet: exports.ITEM_IMPORT_SHEET,
            maxRows: exports.ITEM_IMPORT_MAX_ROWS,
            isDataSheet: (0, import_request_1.hasNameColumn)(specs, 'item_name_en'),
            headerRows: 2,
        });
        assertNotOldTemplate(read.sheet);
        return read;
    }
    matchOrRefuse(sheet, specs) {
        return (0, import_request_1.matchOrRefuse)(sheet, specs, { codePrefix: item_import_error_codes_1.ITEM_IMPORT_RIGHT_PREFIX, key: 'item_name_en', header: 'Item name' });
    }
    notesOf(match, ctx) {
        const off = (0, item_import_columns_1.offLevelKeys)(ctx.levels);
        const mrpOff = (0, item_import_columns_1.mrpOffKeys)(ctx.skipMrp);
        const header = (0, item_import_defaults_1.templateHeaderOf)(ctx.specs);
        const notes = [];
        for (const column of match.hidden) {
            const key = [...(0, import_columns_1.matchHeaders)([column], ctx.specs).found][0];
            notes.push((0, import_problems_1.wordedProblem)({
                severity: 'NOTE',
                code: off.has(key) ? item_import_error_codes_1.ItemImportErrorCode.LEVEL_OFF : mrpOff.has(key) ? item_import_error_codes_1.ItemImportErrorCode.MRP_OFF : item_import_error_codes_1.ItemImportErrorCode.COLUMN_HIDDEN,
                column,
            }));
        }
        for (const column of match.unknown) {
            notes.push((0, import_problems_1.wordedProblem)({ severity: 'NOTE', code: item_import_error_codes_1.ItemImportErrorCode.COLUMN_UNKNOWN, column }));
        }
        for (const key of ctx.defaults.gone) {
            notes.push((0, import_problems_1.wordedProblem)({ severity: 'NOTE', code: item_import_error_codes_1.ItemImportErrorCode.DEFAULT_GONE, field: key, column: header(key) }));
        }
        return notes;
    }
    async checkRows(ctx, sheet, match, lastRow) {
        const rows = lastRow === null ? sheet.rows : sheet.rows.filter((row) => row.rowNo <= lastRow);
        const cellIndex = new Map();
        for (const [index, spec] of match.byIndex) {
            cellIndex.set(spec.key, index);
        }
        const inputs = (0, item_import_rows_1.holderInputsOf)(rows, cellIndex);
        const [holders, inList] = await Promise.all([
            (0, item_import_lookups_1.loadItemHolders)(this.prisma, { companyId: ctx.companyId, ...inputs }),
            ctx.hsnRule.mode === 'OFF'
                ? Promise.resolve(new Set())
                : this.itemHsnCheck.codesInList((0, item_import_rows_1.hsnCandidatesOf)(rows, cellIndex, ctx.masters, ctx.defaults)),
        ]);
        const memory = (0, item_import_rows_1.newRowMemory)();
        const context = {
            companyId: ctx.companyId,
            branchId: ctx.branchId,
            specs: ctx.specs,
            cellIndex,
            masters: ctx.masters,
            defaults: ctx.defaults,
            holders,
            levels: ctx.levels.filter((level) => level.on),
            skipMrp: ctx.skipMrp,
            belowCost: ctx.belowCost,
            hsn: { mode: ctx.hsnRule.mode, minDigits: ctx.hsnRule.minDigits, inList },
        };
        return rows.map((row) => (0, item_import_rows_1.checkItemRow)(row, context, memory));
    }
    async safetyNet(outcomes, specs) {
        for (const outcome of outcomes) {
            if (!outcome.dto) {
                continue;
            }
            const checked = await (0, import_request_1.validateImportDto)(outcome.dto, save_item_composite_dto_1.SaveItemCompositeDto);
            if ('details' in checked) {
                (0, item_import_rows_1.applyDtoRefusal)(outcome, checked.details, specs);
            }
        }
    }
    async importRow(outcome, yes, ctx, fileName) {
        const notAdded = (problems) => ({
            rowNo: outcome.rowNo,
            status: 'NOT_ADDED',
            problems,
        });
        if (!outcome.dto || outcome.status === 'DUPLICATE' || outcome.status === 'ERROR') {
            return notAdded(outcome.problems.filter((problem) => problem.severity !== 'NOTE'));
        }
        if (outcome.status === 'WARNING' && !yes.has(outcome.rowNo)) {
            return notAdded([(0, import_problems_1.wordedProblem)({ severity: 'ERROR', code: item_import_error_codes_1.ItemImportErrorCode.NOT_CONFIRMED })]);
        }
        const body = outcome.hsnWarning ? { ...outcome.dto, item_hsn_confirmed: true } : outcome.dto;
        const checked = await (0, import_request_1.validateImportDto)(body, save_item_composite_dto_1.SaveItemCompositeDto);
        if ('details' in checked) {
            (0, item_import_rows_1.applyDtoRefusal)(outcome, checked.details, ctx.specs);
            return notAdded(outcome.problems.filter((problem) => problem.code === item_import_error_codes_1.ItemImportErrorCode.VALUE_INVALID));
        }
        try {
            const saved = await this.itemsMasterService.saveComposite(checked.dto, {
                auditNote: `Imported from ${fileName}, row ${outcome.rowNo}`,
            });
            return {
                rowNo: outcome.rowNo,
                status: 'ADDED',
                itemId: saved.item.item_id,
                itemName: saved.item.item_name_en,
            };
        }
        catch (error) {
            if (error instanceof common_1.HttpException) {
                const problems = await (0, item_import_refusals_1.refusalProblems)(error, { dto: checked.dto, values: outcome.values }, {
                    specs: ctx.specs,
                    taxes: ctx.masters.taxes,
                    loadHolders: (input) => (0, item_import_lookups_1.loadItemHolders)(this.prisma, { companyId: ctx.companyId, ...input }),
                }, (failure) => {
                    const why = failure instanceof Error ? failure.message : String(failure);
                    this.logger.error(`Item import row ${outcome.rowNo}: its refusal could not be read: ${why}`);
                });
                return notAdded(problems);
            }
            const message = error instanceof Error ? error.message : String(error);
            this.logger.error(`Item import row ${outcome.rowNo} failed: ${message}`);
            return notAdded([(0, import_problems_1.wordedProblem)({ severity: 'ERROR', code: item_import_error_codes_1.ItemImportErrorCode.ROW_FAILED, message })]);
        }
    }
    rowOf(outcome) {
        const { dto: _dto, looksSame: _looksSame, hsnWarning: _hsnWarning, ...row } = outcome;
        return row;
    }
    async writeWorkbook(ctx, problemRows) {
        const visible = ctx.specs.filter((spec) => !spec.hidden);
        const blocks = (0, item_import_columns_1.itemColumnBlocks)(ctx.levels);
        const blockOf = (spec) => blocks.get(spec.key) ?? 'MORE';
        const listOf = (spec) => {
            switch (spec.key) {
                case item_import_columns_1.UNIT_KEYS.unit(1):
                case item_import_columns_1.UNIT_KEYS.unit(2):
                case item_import_columns_1.UNIT_KEYS.unit(3):
                case item_import_columns_1.DEFAULT_UNIT_KEY:
                case item_import_columns_1.BIG_UNIT_KEY:
                    return LIST.UNITS;
                case 'item_group_id':
                    return LIST.GROUPS;
                case 'item_brand_id':
                    return LIST.BRANDS;
                case 'item_category_id':
                    return LIST.CATEGORIES;
                case 'item_section_id':
                    return LIST.SECTIONS;
                case 'item_default_tax_id':
                    return LIST.TAXES;
                case 'item_track_preset_id':
                    return LIST.PRESETS;
                case 'item_supplier_id':
                    return LIST.SUPPLIERS;
                case item_import_columns_1.REORDER_KEYS.godown:
                    return LIST.GODOWNS;
                case item_import_columns_1.REORDER_KEYS.type:
                    return LIST.REORDER_TYPES;
                case 'item_food_type':
                    return LIST.FOOD;
                case 'item_itc_class':
                    return LIST.ITC;
                default:
                    return spec.kind === 'YESNO' ? LIST.YESNO : null;
            }
        };
        const textKeys = new Set(['item_hsn_code', 'item_code', 'item_sku', ...[1, 2, 3].map((n) => item_import_columns_1.UNIT_KEYS.barcode(n))]);
        const columns = visible.map((spec) => ({
            header: spec.header,
            shaded: spec.required,
            fill: spec.required ? REQUIRED_TINT : BLOCK_LOOK[blockOf(spec)].tint,
            width: widthOf(spec.key, spec.header, blockOf(spec)),
            textFormat: textKeys.has(spec.key),
            listName: listOf(spec),
        }));
        const bands = [];
        let current = null;
        visible.forEach((spec, index) => {
            const block = blockOf(spec);
            if (block === current) {
                bands[bands.length - 1].to = index;
                return;
            }
            current = block;
            const look = BLOCK_LOOK[block];
            bands.push({ title: look.title, from: index, to: index, fill: look.band, color: look.ink });
        });
        const more = bands.find((band) => band.title === BLOCK_LOOK.MORE.title) ?? null;
        const defaults = new Map((0, item_import_defaults_1.defaultsList)(ctx.defaults, ctx.specs).map((entry) => [entry.key, entry]));
        const howToRow = (spec) => {
            const entry = defaults.get(spec.key);
            const plain = spec.header.replace(/\s*\*$/, '');
            const mustFill = spec.mustType
                ? 'Yes'
                : spec.required
                    ? entry?.display
                        ? 'Yes*'
                        : 'Yes'
                    : spec.key === item_import_columns_1.UNIT_KEYS.count(2) || spec.key === item_import_columns_1.UNIT_KEYS.count(3)
                        ? 'If its unit'
                        : 'No';
            const what = WHAT_TO_TYPE[spec.key] ?? unitWhatToType(spec.key) ?? WHAT_BY_KIND[spec.kind] ?? '';
            const limit = spec.maxLength && spec.kind === 'TEXT' ? ` Up to ${spec.maxLength} letters.` : '';
            return [plain, mustFill, `${what}${limit}`, this.blankTakes(spec, entry?.display ?? '', ctx)];
        };
        const inView = visible.filter((spec) => blockOf(spec) !== 'MORE');
        const inMore = visible.filter((spec) => blockOf(spec) === 'MORE');
        const godownNames = ctx.masters.godowns.map((g) => g.name);
        return (0, import_workbook_writer_1.writeImportWorkbook)({
            sheetName: exports.ITEM_IMPORT_SHEET,
            columns,
            bands,
            ...(more ? { collapsed: { from: more.from, to: more.to, note: `[+] above: MORE (optional), ${more.to - more.from + 1} columns` } } : {}),
            freezeColumns: 1,
            howTo: {
                sheetName: 'How to fill',
                intro: [...HOW_TO_STEPS],
                headers: ['Column', 'Must fill?', 'What to type', 'A blank cell takes'],
                rows: [
                    ...inView.map(howToRow),
                    ...(inMore.length > 0
                        ? [
                            [
                                'MORE (optional)',
                                '',
                                'Behind the [+] above the Items columns. Blank = the default template, else the card\'s start. One line each:',
                                '',
                            ],
                            ...inMore.map(howToRow),
                        ]
                        : []),
                    ['', '', 'Yes* = needed, but a blank cell is filled for you (the default template, then the group).', ''],
                ],
            },
            lists: {
                sheetName: 'Lists',
                lists: [
                    { name: LIST.UNITS, values: ctx.masters.units.map((u) => u.name) },
                    { name: LIST.GROUPS, values: ctx.masters.groups.map((g) => g.name) },
                    { name: LIST.BRANDS, values: ctx.masters.brands.map((b) => b.name) },
                    { name: LIST.CATEGORIES, values: ctx.masters.categories.map((c) => c.name) },
                    { name: LIST.SECTIONS, values: ctx.masters.sections.map((s) => s.name) },
                    { name: LIST.TAXES, values: ctx.masters.taxes.map((t) => t.name) },
                    { name: LIST.PRESETS, values: ctx.masters.presets.map((p) => p.name) },
                    { name: LIST.SUPPLIERS, values: ctx.masters.suppliers.map((s) => s.name) },
                    { name: LIST.GODOWNS, values: godownNames },
                    { name: LIST.YESNO, values: ['Yes', 'No'] },
                    { name: LIST.REORDER_TYPES, values: [...item_import_columns_1.REORDER_TYPE_WORDS] },
                    { name: LIST.FOOD, values: item_import_columns_1.FOOD_TYPE_WORDS.map((w) => w.word) },
                    { name: LIST.ITC, values: item_import_columns_1.ITC_WORDS.map((w) => w.word) },
                ],
            },
            dataRows: exports.ITEM_IMPORT_MAX_ROWS,
            ...(problemRows ? { lead: problemRows.lead, rows: problemRows.rows } : {}),
        });
    }
    blankTakes(spec, display, ctx) {
        const key = spec.key;
        const n = /^u([123])_/.exec(key)?.[1];
        if (key === 'item_name_en')
            return 'Not allowed: the row is an error.';
        if (key === 'item_default_tax_id' || key === 'item_hsn_code') {
            return display || "The item group's, else the category's; else an error.";
        }
        if (key === 'item_group_id' || key === 'item_brand_id') {
            return display ? `${display} (template)` : 'An error: the default template has none.';
        }
        if (key === item_import_columns_1.SWITCH_KEYS.prices)
            return 'Yes.';
        if (key === item_import_columns_1.SWITCH_KEYS.cost)
            return 'The same as Prices with tax?.';
        if (key === item_import_columns_1.UNIT_KEYS.unit(1)) {
            if (ctx.defaults.units && ctx.defaults.units.length > 1) {
                return `The template's units: ${display}; the Unit 1 columns and the reorder figures go on ${ctx.defaults.units[0].name}.`;
            }
            return display || "The item group's unit, else the category's; else an error.";
        }
        if (key === item_import_columns_1.UNIT_KEYS.unit(2) || key === item_import_columns_1.UNIT_KEYS.unit(3))
            return 'None: the item has no such unit.';
        if (key === item_import_columns_1.UNIT_KEYS.count(2) || key === item_import_columns_1.UNIT_KEYS.count(3))
            return 'An error when its unit is filled.';
        if (key === item_import_columns_1.UNIT_KEYS.weight(1))
            return 'None (0 kg).';
        if (key === item_import_columns_1.UNIT_KEYS.weight(2) || key === item_import_columns_1.UNIT_KEYS.weight(3))
            return 'Its share of the weight typed (Unit 1 kg).';
        if (/^u[123]_barcode$/.test(key))
            return 'None.';
        if (n && key === item_import_columns_1.PRICE_KEYS.cost(Number(n))) {
            return 'When its unit is filled: its share of the nearest unit\'s cost (by the counts); else none.';
        }
        if (n && /^u[123]_price_[a-d]$/.test(key))
            return 'None: this unit has no such price (nothing is worked out).';
        if (n && (key === item_import_columns_1.PRICE_KEYS.mrp(Number(n)) || key === item_import_columns_1.PRICE_KEYS.min(Number(n))))
            return 'None.';
        if (key === item_import_columns_1.DEFAULT_UNIT_KEY)
            return 'The base unit (the last unit filled).';
        if (key === item_import_columns_1.BIG_UNIT_KEY)
            return 'None.';
        if (key === 'item_track_preset_id')
            return display || "The item group's, else Plain stock.";
        if (key === item_import_columns_1.REORDER_KEYS.godown) {
            return ctx.masters.godowns.length === 1
                ? `${ctx.masters.godowns[0].name} (this branch's only godown).`
                : ctx.masters.godowns.length === 0
                    ? 'An error when a reorder figure is filled (this branch has no godown).'
                    : 'An error when a reorder figure is filled (this branch has more than one godown).';
        }
        if (display)
            return display;
        return spec.required ? 'An error: the default template has none.' : 'Left empty.';
    }
};
exports.ItemImportService = ItemImportService;
exports.ItemImportService = ItemImportService = ItemImportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        app_setting_value_service_1.AppSettingValueService,
        items_master_service_1.ItemsMasterService,
        item_hsn_check_service_1.ItemHsnCheckService])
], ItemImportService);
//# sourceMappingURL=item-import.service.js.map