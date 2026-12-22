"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.newRowMemory = newRowMemory;
exports.checkSupplierRow = checkSupplierRow;
exports.renameRow = renameRow;
exports.buildDto = buildDto;
exports.bankFieldOf = bankFieldOf;
exports.applyDtoRefusal = applyDtoRefusal;
exports.candidateNamesOf = candidateNamesOf;
const client_1 = require("@prisma/client");
const class_validator_1 = require("class-validator");
const import_cells_1 = require("../../../common/master-import/import-cells");
const import_lookups_1 = require("../../../common/master-import/import-lookups");
const import_problems_1 = require("../../../common/master-import/import-problems");
const party_gst_type_1 = require("../../../common/party/party-gst-type");
const party_gstin_1 = require("../../../common/party/party-gstin");
const party_name_offer_1 = require("../../../common/party/party-name-offer");
const suppliers_service_1 = require("../suppliers/suppliers.service");
const supplier_import_columns_1 = require("./supplier-import.columns");
const supplier_import_defaults_1 = require("./supplier-import.defaults");
const supplier_import_error_codes_1 = require("./types/supplier-import-error-codes");
function newRowMemory() {
    return { names: new Map(), gstins: new Map(), phones: new Map() };
}
const RANGES = {
    supCreditDays: { min: 0, max: 999 },
    supCashDiscPerc: { min: 0, max: 100 },
    supMsmeAgreedDays: { min: 1, max: 45 },
};
const IFSC_PATTERN = /^[A-Z0-9]{11}$/;
const LIST_WORDS = {
    supPurchaseType: { list: supplier_import_defaults_1.PURCHASE_TYPES, allowed: 'Local, Import' },
    supMsmeCategory: { list: supplier_import_defaults_1.MSME_CATEGORIES, allowed: 'Micro, Small, Medium, Not MSME' },
    supMsmeActivity: { list: supplier_import_defaults_1.MSME_ACTIVITIES, allowed: 'Manufacturer, Service, Trader' },
};
function checkSupplierRow(row, ctx, memory) {
    const values = {};
    const filled = {};
    const marks = {};
    const problems = [];
    let duplicate = null;
    let looksSame = false;
    const data = {};
    const headerOf = (key) => ctx.specs.find((spec) => spec.key === key)?.header ?? key;
    const visible = (key) => ctx.specs.some((spec) => spec.key === key && !spec.hidden);
    const mark = (key, level) => {
        if (marks[key] !== 'ERROR') {
            marks[key] = level;
        }
    };
    const add = (severity, code, key, params) => {
        const problem = (0, import_problems_1.wordedProblem)({ severity, code, field: key, column: key ? headerOf(key) : null, params });
        problems.push(problem);
        if (key && (severity === 'ERROR' || severity === 'WARNING')) {
            mark(key, severity);
        }
        return problem;
    };
    const dup = (code, params) => {
        duplicate ??= (0, import_problems_1.wordedProblem)({ severity: 'DUPLICATE', code, field: 'supName', column: headerOf('supName'), params });
    };
    const fill = (key, value, display, how) => {
        data[key] = value;
        if (visible(key)) {
            values[key] = display;
            filled[key] = how;
        }
    };
    const cells = new Map();
    for (const [index, spec] of ctx.byIndex) {
        const raw = row.cells.get(index);
        if (raw !== undefined && raw !== null && (0, import_cells_1.cellShown)(raw) !== '') {
            cells.set(spec.key, raw);
        }
    }
    const lookupCells = new Map();
    for (const spec of ctx.specs) {
        const raw = cells.get(spec.key);
        if (raw === undefined) {
            continue;
        }
        const shown = (0, import_cells_1.cellShown)(raw);
        values[spec.key] = shown;
        const tooLong = (text) => spec.maxLength !== undefined && [...text].length > spec.maxLength;
        const range = RANGES[spec.key];
        const outOfRange = (n) => range !== undefined && (n < range.min || n > range.max);
        switch (spec.kind) {
            case 'TEXT': {
                const read = (0, import_cells_1.readText)(raw, { collapse: spec.key === 'supName' });
                if (read.kind !== 'OK') {
                    break;
                }
                values[spec.key] = read.value;
                if (tooLong(read.value)) {
                    add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.TOO_LONG, spec.key, { max: String(spec.maxLength) });
                }
                else if (spec.key === 'supMailId' && !(0, class_validator_1.isEmail)(read.value)) {
                    add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.EMAIL_INVALID, spec.key, { value: shown });
                }
                else {
                    data[spec.key] = read.value;
                }
                break;
            }
            case 'DIGITS': {
                const read = (0, import_cells_1.readDigits)(raw);
                const code = spec.key === 'supPincode' ? supplier_import_error_codes_1.SupplierImportErrorCode.PIN_INVALID : supplier_import_error_codes_1.SupplierImportErrorCode.PHONE_INVALID;
                if (read.kind !== 'OK') {
                    add('ERROR', code, spec.key, { value: shown });
                    break;
                }
                values[spec.key] = read.value;
                if ((spec.exactLength !== undefined && read.value.length !== spec.exactLength) ||
                    (spec.maxLength !== undefined && read.value.length > spec.maxLength)) {
                    add('ERROR', code, spec.key, { value: shown });
                }
                else {
                    data[spec.key] = read.value;
                }
                break;
            }
            case 'UPPER': {
                const read = (0, import_cells_1.readUpper)(raw);
                if (read.kind !== 'OK') {
                    break;
                }
                values[spec.key] = read.value;
                let ok;
                let code;
                if (spec.key === 'supGstNo') {
                    ok = party_gstin_1.PARTY_GSTIN_PATTERN.test(read.value) && (0, party_gstin_1.gstinCheckCharOk)(read.value);
                    code = supplier_import_error_codes_1.SupplierImportErrorCode.GSTIN_INVALID;
                }
                else if (spec.key === supplier_import_columns_1.BANK_KEYS.ifsc) {
                    ok = IFSC_PATTERN.test(read.value);
                    code = supplier_import_error_codes_1.SupplierImportErrorCode.IFSC_INVALID;
                }
                else {
                    ok = party_gstin_1.PARTY_PAN_PATTERN.test(read.value);
                    code = supplier_import_error_codes_1.SupplierImportErrorCode.PAN_INVALID;
                }
                if (!ok) {
                    add('ERROR', code, spec.key, { value: shown });
                }
                else {
                    data[spec.key] = read.value;
                }
                break;
            }
            case 'YESNO': {
                const read = (0, import_cells_1.readYesNo)(raw);
                if (read.kind === 'OK') {
                    values[spec.key] = read.value ? 'Yes' : 'No';
                    data[spec.key] = read.value;
                }
                else {
                    add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.YES_NO, spec.key, { value: shown });
                }
                break;
            }
            case 'INT': {
                const read = (0, import_cells_1.readInt)(raw);
                if (read.kind !== 'OK') {
                    add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.NUMBER_INVALID, spec.key, { value: shown });
                    break;
                }
                values[spec.key] = String(read.value);
                if (spec.key === 'supMsmeAgreedDays' && read.value === 0) {
                    break;
                }
                if (outOfRange(read.value)) {
                    add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.NUMBER_RANGE, spec.key, { value: shown, min: String(range.min), max: String(range.max) });
                }
                else {
                    data[spec.key] = read.value;
                }
                break;
            }
            case 'DECIMAL': {
                const read = (0, import_cells_1.readDecimal)(raw);
                if (read.kind !== 'OK') {
                    add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.NUMBER_INVALID, spec.key, { value: shown });
                    break;
                }
                values[spec.key] = read.value;
                if (range !== undefined && (new client_1.Prisma.Decimal(read.value).lt(range.min) || new client_1.Prisma.Decimal(read.value).gt(range.max))) {
                    add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.NUMBER_RANGE, spec.key, { value: shown, min: String(range.min), max: String(range.max) });
                }
                else {
                    data[spec.key] = read.value;
                }
                break;
            }
            case 'DATE': {
                const read = (0, import_cells_1.readDate)(raw);
                if (read.kind === 'OK') {
                    values[spec.key] = (0, import_cells_1.dmyOf)(read.value);
                    data[spec.key] = read.value;
                }
                else {
                    add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.DATE_INVALID, spec.key, { value: shown });
                }
                break;
            }
            case 'LOOKUP':
                lookupCells.set(spec.key, shown);
                break;
        }
    }
    const lookupError = (key, notFound, result, shown) => {
        add('ERROR', result.kind === 'MANY' ? supplier_import_error_codes_1.SupplierImportErrorCode.NAME_AMBIGUOUS : notFound, key, { value: shown });
    };
    const groupCell = lookupCells.get('supGroupId');
    if (groupCell !== undefined) {
        const hit = (0, import_lookups_1.matchNameFirst)(groupCell, ctx.masters.groups, (g) => g.name, (g) => [g.short, g.alias], (g) => g.id);
        if (hit.kind === 'OK') {
            data.supGroupId = hit.entry.id;
            values.supGroupId = hit.entry.name;
        }
        else {
            lookupError('supGroupId', supplier_import_error_codes_1.SupplierImportErrorCode.GROUP_NOT_FOUND, hit, groupCell);
        }
    }
    let typedState = null;
    const stateCell = lookupCells.get('supStateCode');
    if (stateCell !== undefined) {
        const hit = (0, import_lookups_1.matchState)(stateCell, ctx.masters.states);
        if (hit.kind === 'OK') {
            typedState = hit.entry;
            values.supStateCode = (0, supplier_import_defaults_1.stateDisplay)(hit.entry.code, hit.entry.name);
        }
        else {
            lookupError('supStateCode', supplier_import_error_codes_1.SupplierImportErrorCode.STATE_NOT_FOUND, hit, stateCell);
        }
    }
    let typedGstType = null;
    let gstTypeBad = false;
    const gstTypeCell = lookupCells.get('supGstType');
    if (gstTypeCell !== undefined) {
        const normalized = (0, party_gst_type_1.normalizePartyGstType)(gstTypeCell);
        if (normalized === 'INVALID' || normalized === null) {
            gstTypeBad = true;
            add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.GST_TYPE_INVALID, 'supGstType', { value: gstTypeCell });
        }
        else {
            typedGstType = normalized;
            values.supGstType = (0, party_gst_type_1.partyGstTypeWord)(normalized);
        }
    }
    for (const [key, words] of Object.entries(LIST_WORDS)) {
        const cell = lookupCells.get(key);
        if (cell === undefined) {
            continue;
        }
        const entry = (0, supplier_import_defaults_1.codedEntry)(cell, words.list);
        if (entry) {
            data[key] = entry.code;
            values[key] = entry.word;
        }
        else {
            add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.NOT_IN_LIST, key, { value: cell, allowed: words.allowed });
        }
    }
    const overseas = typedGstType === 'OVERSEAS';
    if (overseas) {
        if (!cells.has('supPurchaseType')) {
            fill('supPurchaseType', 'IMPORT', 'Import', 'RULE');
        }
        if (!cells.has('supIsImport')) {
            fill('supIsImport', true, 'Yes', 'RULE');
        }
    }
    for (const [key, entry] of ctx.defaults.byKey) {
        if (key === 'supStateCode' || cells.has(key) || data[key] !== undefined) {
            continue;
        }
        fill(key, entry.value, entry.display, entry.source === 'CARD' ? 'CARD' : 'DEFAULT');
    }
    if (data.supGroupId === undefined && !lookupCells.has('supGroupId')) {
        add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.NO_DEFAULT, 'supGroupId');
    }
    const gstin = typeof data.supGstNo === 'string' ? data.supGstNo : null;
    const gstinBad = cells.has('supGstNo') && gstin === null;
    const gstinState = gstin && (0, party_gstin_1.gstinKindOf)(gstin) === 'NORMAL'
        ? (ctx.masters.states.find((s) => s.code === gstin.slice(0, 2)) ?? null)
        : null;
    let stateCode = null;
    let stateName = null;
    if (typedState) {
        stateCode = typedState.code;
        stateName = typedState.name;
        if (gstinState && gstinState.code !== typedState.code) {
            add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.STATE_GSTIN_DIFFER, 'supStateCode', {
                gstinState: gstinState.code,
                gstinStateName: gstinState.name,
                state: typedState.name,
            });
            mark('supGstNo', 'ERROR');
        }
    }
    else if (stateCell === undefined) {
        const overseasState = ctx.masters.states.find((s) => s.code === party_gst_type_1.OVERSEAS_STATE_CODE) ?? null;
        const templateState = ctx.defaults.byKey.get('supStateCode');
        if (gstinState) {
            stateCode = gstinState.code;
            stateName = gstinState.name;
            if (visible('supStateCode')) {
                values.supStateCode = (0, supplier_import_defaults_1.stateDisplay)(stateCode, stateName);
                filled.supStateCode = 'GSTIN';
            }
        }
        else if (overseas && overseasState) {
            stateCode = overseasState.code;
            stateName = overseasState.name;
            if (visible('supStateCode')) {
                values.supStateCode = (0, supplier_import_defaults_1.stateDisplay)(stateCode, stateName);
                filled.supStateCode = 'RULE';
            }
        }
        else if (templateState) {
            stateCode = String(templateState.value);
            stateName = templateState.stateName ?? null;
            if (visible('supStateCode')) {
                values.supStateCode = templateState.display;
                filled.supStateCode = templateState.source === 'CARD' ? 'CARD' : 'DEFAULT';
            }
        }
        else {
            add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.NO_DEFAULT, 'supStateCode');
        }
    }
    if (stateCode) {
        data.supStateCode = stateCode;
        data.supStateName = stateName;
    }
    let gstType = typedGstType;
    if (!gstTypeBad && typedGstType === null && !gstinBad) {
        gstType = gstin ? 'REGULAR' : 'UNREGISTERED';
        if (visible('supGstType')) {
            values.supGstType = (0, party_gst_type_1.partyGstTypeWord)(gstType);
            filled.supGstType = 'RULE';
        }
    }
    if (gstType && !gstinBad && stateCode && !marks.supStateCode) {
        const result = (0, party_gst_type_1.resolvePartyGstType)({ rawType: gstType, gstin, stateCode });
        if ('type' in result) {
            data.supGstType = result.type;
        }
        else {
            const detail = (0, suppliers_service_1.supplierGstRefusal)(result.refusal);
            const key = detail.field ?? 'supGstType';
            problems.push((0, import_problems_1.wordedProblem)({ severity: 'ERROR', code: detail.code, field: key, column: headerOf(key) }));
            mark(key, 'ERROR');
        }
    }
    const typedName = typeof data.supName === 'string' ? data.supName : null;
    const mobile = typeof data.supPhone === 'string' ? (0, party_name_offer_1.lastTenDigits)(data.supPhone) : null;
    const city = typeof data.supCity === 'string' && data.supCity.trim() !== '' ? data.supCity : null;
    const cityBad = cells.has('supCity') && data.supCity === undefined;
    let finalName = null;
    let nameInFile;
    let sameAs = null;
    if (!cells.has('supName')) {
        add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.NAME_BLANK, 'supName');
    }
    else if (typedName !== null) {
        const holder = (0, party_name_offer_1.supplierHolderOf)(typedName, ctx.holders.names);
        const earlier = memory.names.get((0, party_name_offer_1.nameKey)(typedName)) ?? null;
        if (!holder && !earlier) {
            finalName = typedName;
        }
        else if (ctx.nameTaken === 'SKIP') {
            if (holder?.kind === 'SUPPLIER') {
                dup(supplier_import_error_codes_1.SupplierImportErrorCode.ALREADY_SUPPLIER, { addedOn: (0, import_problems_1.addedOnText)(holder.supplierCreatedOn ?? holder.createdOn) });
            }
            else if (earlier) {
                dup(supplier_import_error_codes_1.SupplierImportErrorCode.SAME_NAME_IN_FILE, { row: String(earlier.rowNo) });
            }
            else if (holder) {
                dup(supplier_import_error_codes_1.SupplierImportErrorCode.NAME_TAKEN, { ...(0, party_name_offer_1.nameExistsParams)(holder, typedName) });
            }
        }
        else {
            const renamed = renameRow({
                typedName,
                choice: ctx.nameTaken,
                city,
                cityBad,
                mobile,
                holders: ctx.holders.names,
                memory,
            });
            if (renamed.kind === 'DUPLICATE') {
                dup(renamed.code, renamed.params);
            }
            else if (renamed.kind === 'ERROR') {
                add('ERROR', renamed.code, 'supName', renamed.params);
            }
            else if (renamed.kind === 'RENAMED') {
                finalName = renamed.name;
                nameInFile = typedName;
                values.supName = renamed.name;
                filled.supName = 'RENAMED';
                add('NOTE', supplier_import_error_codes_1.SupplierImportErrorCode.RENAMED, 'supName', { nameInFile: typedName, newName: renamed.name });
                if (holder?.kind === 'SUPPLIER') {
                    sameAs = {
                        name: holder.name,
                        city: holder.supplierCity ?? null,
                        mobile: (0, party_name_offer_1.lastTenDigits)(holder.supplierPhone ?? null),
                        supplierId: holder.id,
                    };
                }
                else if (holder?.kind === 'CUSTOMER') {
                    add('WARNING', supplier_import_error_codes_1.SupplierImportErrorCode.NAME_IS_CUSTOMER, 'supName', { holder: holder.name, newName: renamed.name });
                }
                else if (!holder && earlier) {
                    sameAs = { name: earlier.name, city: earlier.city, mobile: earlier.mobile, supplierId: null };
                }
            }
        }
    }
    if (finalName !== null) {
        data.supName = finalName;
    }
    let sameMobileSupplierId = null;
    let sameMobileEarlierRow = false;
    if (sameAs && finalName) {
        if (mobile && sameAs.mobile === mobile) {
            add('WARNING', supplier_import_error_codes_1.SupplierImportErrorCode.LOOKS_SAME_MOBILE, 'supPhone', { holder: sameAs.name, mobile, newName: finalName });
            mark('supName', 'WARNING');
            looksSame = true;
            if (sameAs.supplierId) {
                sameMobileSupplierId = sameAs.supplierId;
            }
            else {
                sameMobileEarlierRow = true;
            }
        }
        if (ctx.nameTaken === 'CITY' && city && sameAs.city && (0, party_name_offer_1.nameKey)(sameAs.city) === (0, party_name_offer_1.nameKey)(city)) {
            add('WARNING', supplier_import_error_codes_1.SupplierImportErrorCode.LOOKS_SAME_CITY, 'supCity', { holder: sameAs.name, city: city.trim(), newName: finalName });
            mark('supName', 'WARNING');
            looksSame = true;
        }
    }
    let gstinWarned = false;
    if (gstin) {
        const others = ctx.holders.gstins.get(gstin) ?? [];
        const suppliers = others.filter((holder) => holder.kind === 'SUPPLIER');
        const rest = others.filter((holder) => holder.kind !== 'SUPPLIER');
        if (suppliers.length > 0) {
            add('WARNING', supplier_import_error_codes_1.SupplierImportErrorCode.LOOKS_SAME_GSTIN, 'supGstNo', { holder: suppliers[0].name });
            looksSame = true;
            gstinWarned = true;
        }
        if (rest.length > 0) {
            add('WARNING', supplier_import_error_codes_1.SupplierImportErrorCode.GSTIN_IN_USE, 'supGstNo', { holders: (0, import_lookups_1.gstinHoldersText)(rest) });
            gstinWarned = true;
        }
        const earlierRow = memory.gstins.get(gstin);
        if (earlierRow !== undefined) {
            add('WARNING', supplier_import_error_codes_1.SupplierImportErrorCode.GSTIN_TWICE_IN_FILE, 'supGstNo', { row: String(earlierRow) });
            gstinWarned = true;
        }
    }
    if (mobile && visible('supPhone')) {
        const others = (ctx.holders.phones.get(mobile) ?? []).filter((h) => h.id !== sameMobileSupplierId);
        if (others.length > 0) {
            add('WARNING', supplier_import_error_codes_1.SupplierImportErrorCode.PHONE_IN_USE, 'supPhone', { value: mobile, supplier: others[0].name });
        }
        const earlierRow = memory.phones.get(mobile);
        if (earlierRow !== undefined && !sameMobileEarlierRow) {
            add('WARNING', supplier_import_error_codes_1.SupplierImportErrorCode.PHONE_TWICE_IN_FILE, 'supPhone', { row: String(earlierRow) });
        }
    }
    const bankTyped = [...cells.keys()].some(supplier_import_columns_1.isBankKey);
    if (bankTyped) {
        const missing = [supplier_import_columns_1.BANK_KEYS.bankName, supplier_import_columns_1.BANK_KEYS.accountNo].filter((key) => !cells.has(key));
        if (missing.length > 0) {
            add('ERROR', supplier_import_error_codes_1.SupplierImportErrorCode.BANK_INCOMPLETE, missing[0]);
        }
        else if (!cells.has(supplier_import_columns_1.BANK_KEYS.holder) && typedName !== null) {
            fill(supplier_import_columns_1.BANK_KEYS.holder, typedName, typedName, 'RULE');
        }
    }
    if (finalName) {
        memory.names.set((0, party_name_offer_1.nameKey)(finalName), { rowNo: row.rowNo, name: finalName, city, mobile });
    }
    if (gstin && !memory.gstins.has(gstin)) {
        memory.gstins.set(gstin, row.rowNo);
    }
    if (mobile && !memory.phones.has(mobile)) {
        memory.phones.set(mobile, row.rowNo);
    }
    const status = (0, import_problems_1.rowStatusOf)(problems, duplicate);
    const finalProblems = duplicate ? [duplicate] : problems;
    const finalMarks = duplicate ? {} : marks;
    let dto = null;
    if (status === 'READY' || status === 'WARNING') {
        dto = buildDto(data, ctx.defaults, gstinWarned);
    }
    return {
        rowNo: row.rowNo,
        status,
        ticked: (status === 'READY' || status === 'WARNING') && !looksSame,
        values,
        filled,
        marks: finalMarks,
        problems: finalProblems,
        ...(nameInFile !== undefined && status !== 'DUPLICATE' ? { nameInFile } : {}),
        dto,
        looksSame: looksSame && (status === 'READY' || status === 'WARNING'),
    };
}
function renameRow(input) {
    const { typedName, choice } = input;
    if (choice === 'MOBILE' && !input.mobile) {
        return { kind: 'DUPLICATE', code: supplier_import_error_codes_1.SupplierImportErrorCode.NO_MOBILE_TO_ADD, params: {} };
    }
    if (choice === 'CITY' && !input.city) {
        return input.cityBad ? { kind: 'CITY_IN_ERROR' } : { kind: 'DUPLICATE', code: supplier_import_error_codes_1.SupplierImportErrorCode.NO_CITY_TO_ADD, params: {} };
    }
    const formed = choice === 'CITY' ? (0, party_name_offer_1.nameWithCity)(typedName, input.city) : (0, party_name_offer_1.nameWithMobile)(typedName, input.mobile);
    const newName = formed ?? typedName;
    if ([...newName].length > party_name_offer_1.PARTY_NAME_MAX_LENGTH) {
        return { kind: 'ERROR', code: supplier_import_error_codes_1.SupplierImportErrorCode.NEW_NAME_TOO_LONG, params: { newName } };
    }
    const holder = (0, party_name_offer_1.supplierHolderOf)(newName, input.holders);
    if (holder?.kind === 'SUPPLIER') {
        return {
            kind: 'DUPLICATE',
            code: supplier_import_error_codes_1.SupplierImportErrorCode.ALREADY_SUPPLIER,
            params: { addedOn: (0, import_problems_1.addedOnText)(holder.supplierCreatedOn ?? holder.createdOn) },
        };
    }
    if (holder) {
        return { kind: 'DUPLICATE', code: supplier_import_error_codes_1.SupplierImportErrorCode.NEW_NAME_TAKEN, params: { newName, ...(0, party_name_offer_1.nameExistsParams)(holder, newName) } };
    }
    const earlier = input.memory.names.get((0, party_name_offer_1.nameKey)(newName));
    if (earlier || formed === null) {
        return { kind: 'DUPLICATE', code: supplier_import_error_codes_1.SupplierImportErrorCode.SAME_NAME_IN_FILE, params: { row: String(earlier?.rowNo ?? '') } };
    }
    return { kind: 'RENAMED', name: newName };
}
const DTO_KEYS = new Set([
    'supName', 'supShort', 'supGstNo', 'supPanNo', 'supGstType', 'supGroupId', 'supPurchaseType', 'supDrugLiscenceNo',
    'supIsActive', 'supAddr1', 'supAddr2', 'supAddr3', 'supCity', 'supDistrict', 'supStateCode', 'supStateName',
    'supPincode', 'supCountry', 'supTel', 'supPhone', 'supMailId', 'supWhatsappNo', 'supWebsiteAddress',
    'supChequePreName', 'supCreditDays', 'supCashDiscPerc', 'supCollectionDays', 'supNotes', 'supMsmeCategory',
    'supMsmeActivity', 'supMsmeAgreement', 'supMsmeAgreedDays', 'supDrugLicenceExpiry', 'supFssaiNo', 'supFssaiValidTo',
    'supShowNotesOnEntry', 'supIsImport', 'supRegionName', 'supRegionAddr1', 'supRegionAddr2', 'supRegionAddr3',
    'supRegionCity', 'supRegionDistrict', 'supRegionStateName', 'supRegionCountry',
]);
function buildDto(data, defaults, gstinConfirmed) {
    const dto = {};
    for (const [key, value] of Object.entries(data)) {
        if (DTO_KEYS.has(key) && value !== undefined && value !== null) {
            dto[key] = key === 'supCashDiscPerc' ? Number(value) : value;
        }
    }
    dto.supCompanyId = defaults.companyId;
    dto.supBranchId = defaults.branchId;
    if (gstinConfirmed) {
        dto.supGstinConfirmed = true;
    }
    if (typeof data[supplier_import_columns_1.BANK_KEYS.bankName] === 'string' && typeof data[supplier_import_columns_1.BANK_KEYS.accountNo] === 'string') {
        const item = {
            lbaBankName: data[supplier_import_columns_1.BANK_KEYS.bankName],
            lbaAccountNo: data[supplier_import_columns_1.BANK_KEYS.accountNo],
            lbaAccountHolder: data[supplier_import_columns_1.BANK_KEYS.holder],
            lbaIsDefault: true,
            lbaIsActive: true,
        };
        for (const key of [supplier_import_columns_1.BANK_KEYS.ifsc, supplier_import_columns_1.BANK_KEYS.branch, supplier_import_columns_1.BANK_KEYS.upi]) {
            if (typeof data[key] === 'string') {
                item[key] = data[key];
            }
        }
        dto.ledgerBankAccount = [item];
    }
    return dto;
}
function bankFieldOf(field) {
    if (!field) {
        return null;
    }
    const match = /^ledgerBankAccount(?:\.\d+|\[\d+\])?\.(lba[A-Za-z]+)$/.exec(field);
    return match ? match[1] : field;
}
function applyDtoRefusal(outcome, details, specs) {
    (0, import_problems_1.applyDtoRefusal)(outcome, details.map((detail) => ({ field: bankFieldOf(detail.field) })), specs, supplier_import_error_codes_1.SupplierImportErrorCode.VALUE_INVALID);
}
function candidateNamesOf(rows, byIndex, defaults) {
    const indexOf = (key) => {
        for (const [index, spec] of byIndex) {
            if (spec.key === key) {
                return index;
            }
        }
        return null;
    };
    const nameAt = indexOf('supName');
    const cityAt = indexOf('supCity');
    const phoneAt = indexOf('supPhone');
    const gstinAt = indexOf('supGstNo');
    const defaultCity = defaults.byKey.get('supCity')?.display ?? null;
    const names = [];
    const gstins = [];
    const phones = [];
    for (const row of rows) {
        const nameRead = nameAt === null ? null : (0, import_cells_1.readText)(row.cells.get(nameAt) ?? null, { collapse: true });
        const phoneRead = phoneAt === null ? null : (0, import_cells_1.readDigits)(row.cells.get(phoneAt) ?? null);
        const phone = phoneRead?.kind === 'OK' ? phoneRead.value : null;
        if (phone) {
            phones.push(phone);
        }
        const gstinRead = gstinAt === null ? null : (0, import_cells_1.readUpper)(row.cells.get(gstinAt) ?? null);
        if (gstinRead?.kind === 'OK') {
            gstins.push(gstinRead.value);
        }
        if (nameRead?.kind !== 'OK') {
            continue;
        }
        const name = nameRead.value;
        names.push(name);
        const cityRead = cityAt === null ? null : (0, import_cells_1.readText)(row.cells.get(cityAt) ?? null);
        const city = cityRead?.kind === 'OK' ? cityRead.value : cityRead?.kind === 'BLANK' || cityRead === null ? defaultCity : null;
        const withCity = (0, party_name_offer_1.nameWithCity)(name, city);
        const withMobile = (0, party_name_offer_1.nameWithMobile)(name, phone);
        if (withCity) {
            names.push(withCity);
        }
        if (withMobile) {
            names.push(withMobile);
        }
    }
    return { names, gstins, phones };
}
//# sourceMappingURL=supplier-import.rows.js.map