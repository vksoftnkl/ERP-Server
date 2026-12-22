"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.wordedProblem = exports.gstinHoldersText = exports.addedOnText = void 0;
exports.noLoyalty = noLoyalty;
exports.newRowMemory = newRowMemory;
exports.loyaltyInFile = loyaltyInFile;
exports.checkCustomerRow = checkCustomerRow;
exports.renameRow = renameRow;
exports.buildDto = buildDto;
exports.applyDtoRefusal = applyDtoRefusal;
exports.candidateNamesOf = candidateNamesOf;
const client_1 = require("@prisma/client");
const class_validator_1 = require("class-validator");
const import_cells_1 = require("../../../common/master-import/import-cells");
const import_lookups_1 = require("../../../common/master-import/import-lookups");
Object.defineProperty(exports, "gstinHoldersText", { enumerable: true, get: function () { return import_lookups_1.gstinHoldersText; } });
const import_problems_1 = require("../../../common/master-import/import-problems");
Object.defineProperty(exports, "addedOnText", { enumerable: true, get: function () { return import_problems_1.addedOnText; } });
Object.defineProperty(exports, "wordedProblem", { enumerable: true, get: function () { return import_problems_1.wordedProblem; } });
const party_gst_address_1 = require("../../../common/party/party-gst-address");
const party_gst_type_1 = require("../../../common/party/party-gst-type");
const party_gstin_1 = require("../../../common/party/party-gstin");
const party_name_offer_1 = require("../../../common/party/party-name-offer");
const customer_service_1 = require("../customer/customer.service");
const loyalty_ledger_service_1 = require("../posting/loyalty-ledger.service");
const customer_import_columns_1 = require("./customer-import.columns");
const customer_import_defaults_1 = require("./customer-import.defaults");
const customer_import_error_codes_1 = require("./types/customer-import-error-codes");
function noLoyalty(day) {
    return { day, schemes: new Map(), cardHolders: new Map(), cardRows: new Map() };
}
function newRowMemory() {
    return { names: new Map(), gstins: new Map(), mobiles: new Map() };
}
const PHONE_KEYS = new Set(['cusTel', 'cusPhone1', 'cusPhone2', 'cusWhatsappNo']);
const ADDRESS_KEY_OF = {
    addr1: 'cusAddr1',
    city: 'cusCity',
    district: 'cusDistrict',
    pin: 'cusPin',
};
function matchState(value, masters) {
    return (0, import_lookups_1.matchState)(value, masters.states);
}
function readPoints(raw) {
    let text;
    if (typeof raw === 'number') {
        if (!Number.isFinite(raw)) {
            return null;
        }
        text = String(raw);
    }
    else {
        text = (0, import_cells_1.cellShown)(raw).replace(/,/g, '').trim();
    }
    if (!/^\d+(\.\d+)?$/.test(text)) {
        return null;
    }
    const value = new client_1.Prisma.Decimal(text);
    return value.decimalPlaces() > 2 || value.gte('1e14') ? null : value;
}
function cardOf(raw) {
    if (raw === undefined || raw === null) {
        return null;
    }
    const read = (0, import_cells_1.readText)(raw, { collapse: true });
    return read.kind === 'OK' ? read.value : null;
}
function loyaltyInFile(rows, byIndex) {
    const indexOf = (key) => [...byIndex].find(([, spec]) => spec.key === key)?.[0];
    const cardIndex = indexOf(customer_import_columns_1.LOYALTY_CARD_KEY);
    const pointsIndex = indexOf(customer_import_columns_1.LOYALTY_POINTS_KEY);
    const cardRows = new Map();
    let wanted = false;
    for (const row of rows) {
        const card = cardIndex === undefined ? null : cardOf(row.cells.get(cardIndex));
        if (card !== null) {
            wanted = true;
            const key = card.toUpperCase();
            cardRows.set(key, [...(cardRows.get(key) ?? []), row.rowNo]);
        }
        const points = pointsIndex === undefined ? undefined : row.cells.get(pointsIndex);
        if (points !== undefined && points !== null && (0, import_cells_1.cellShown)(points) !== '') {
            wanted = true;
        }
    }
    return { cardRows, wanted };
}
function checkCustomerRow(row, ctx, memory) {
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
        duplicate ??= (0, import_problems_1.wordedProblem)({ severity: 'DUPLICATE', code, field: 'cusName', column: headerOf('cusName'), params });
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
        if ((0, customer_import_columns_1.isLoyaltyKey)(spec.key)) {
            continue;
        }
        const tooLong = (text) => spec.maxLength !== undefined && [...text].length > spec.maxLength;
        switch (spec.kind) {
            case 'TEXT': {
                const read = (0, import_cells_1.readText)(raw, { collapse: spec.key === 'cusName' });
                if (read.kind !== 'OK') {
                    break;
                }
                values[spec.key] = read.value;
                if (tooLong(read.value)) {
                    add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.TOO_LONG, spec.key, { max: String(spec.maxLength) });
                }
                else if (spec.key === 'cusEmail' && !(0, class_validator_1.isEmail)(read.value)) {
                    add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.EMAIL_INVALID, spec.key, { value: shown });
                }
                else {
                    data[spec.key] = read.value;
                }
                break;
            }
            case 'DIGITS': {
                const read = (0, import_cells_1.readDigits)(raw);
                const code = spec.key === 'cusPin' ? customer_import_error_codes_1.CustomerImportErrorCode.PIN_INVALID : spec.key === 'cusAadharNo' ? customer_import_error_codes_1.CustomerImportErrorCode.AADHAAR_INVALID : customer_import_error_codes_1.CustomerImportErrorCode.PHONE_INVALID;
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
                const isGstin = spec.key === 'cusGstNo';
                const ok = isGstin
                    ? party_gstin_1.PARTY_GSTIN_PATTERN.test(read.value) && (0, party_gstin_1.gstinCheckCharOk)(read.value)
                    : party_gstin_1.PARTY_PAN_PATTERN.test(read.value);
                if (!ok) {
                    add('ERROR', isGstin ? customer_import_error_codes_1.CustomerImportErrorCode.GSTIN_INVALID : customer_import_error_codes_1.CustomerImportErrorCode.PAN_INVALID, spec.key, { value: shown });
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
                    add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.YES_NO, spec.key, { value: shown });
                }
                break;
            }
            case 'INT': {
                const read = (0, import_cells_1.readInt)(raw);
                if (read.kind === 'OK') {
                    values[spec.key] = String(read.value);
                    data[spec.key] = read.value;
                }
                else {
                    add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.NUMBER_INVALID, spec.key, { value: shown });
                }
                break;
            }
            case 'DECIMAL': {
                const read = (0, import_cells_1.readDecimal)(raw);
                if (read.kind === 'OK') {
                    values[spec.key] = read.value;
                    data[spec.key] = read.value;
                }
                else {
                    add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.NUMBER_INVALID, spec.key, { value: shown });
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
                    add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.DATE_INVALID, spec.key, { value: shown });
                }
                break;
            }
            case 'LOOKUP':
                lookupCells.set(spec.key, shown);
                break;
        }
    }
    const lookupError = (key, notFound, result, shown) => {
        add('ERROR', result.kind === 'MANY' ? customer_import_error_codes_1.CustomerImportErrorCode.NAME_AMBIGUOUS : notFound, key, { value: shown });
    };
    let areaName = null;
    const areaCell = lookupCells.get('cusAreaId');
    if (areaCell !== undefined) {
        const hit = (0, import_lookups_1.matchOne)(areaCell, ctx.masters.areas, (a) => [a.name], (a) => a.id);
        if (hit.kind === 'OK') {
            data.cusAreaId = hit.entry.id;
            values.cusAreaId = hit.entry.name;
            areaName = hit.entry.name;
        }
        else {
            lookupError('cusAreaId', customer_import_error_codes_1.CustomerImportErrorCode.AREA_NOT_FOUND, hit, areaCell);
        }
    }
    const groupCell = lookupCells.get('cusGroupId');
    if (groupCell !== undefined) {
        const hit = (0, import_lookups_1.matchOne)(groupCell, ctx.masters.groups, (g) => [g.name], (g) => g.id);
        if (hit.kind === 'OK') {
            data.cusGroupId = hit.entry.id;
            values.cusGroupId = hit.entry.name;
        }
        else {
            lookupError('cusGroupId', customer_import_error_codes_1.CustomerImportErrorCode.TYPE_NOT_FOUND, hit, groupCell);
        }
    }
    const levelCell = lookupCells.get('cusPriceLevelId');
    if (levelCell !== undefined) {
        const hit = (0, import_lookups_1.matchNameFirst)(levelCell, ctx.masters.priceLevels, (p) => p.name, (p) => [p.short], (p) => String(p.id));
        if (hit.kind === 'OK') {
            data.cusPriceLevelId = hit.entry.id;
            values.cusPriceLevelId = hit.entry.name;
        }
        else {
            lookupError('cusPriceLevelId', customer_import_error_codes_1.CustomerImportErrorCode.PRICE_LEVEL_NOT_FOUND, hit, levelCell);
        }
    }
    let typedState = null;
    const stateCell = lookupCells.get('cusStateCode');
    if (stateCell !== undefined) {
        const hit = matchState(stateCell, ctx.masters);
        if (hit.kind === 'OK') {
            typedState = hit.entry;
            values.cusStateCode = (0, customer_import_defaults_1.stateDisplay)(hit.entry.code, hit.entry.name);
        }
        else {
            lookupError('cusStateCode', customer_import_error_codes_1.CustomerImportErrorCode.STATE_NOT_FOUND, hit, stateCell);
        }
    }
    let typedGstType = null;
    let gstTypeBad = false;
    const gstTypeCell = lookupCells.get('cusGstType');
    if (gstTypeCell !== undefined) {
        const normalized = (0, party_gst_type_1.normalizePartyGstType)(gstTypeCell);
        if (normalized === 'INVALID' || normalized === null) {
            gstTypeBad = true;
            add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.GST_TYPE_INVALID, 'cusGstType', { value: gstTypeCell });
        }
        else {
            typedGstType = normalized;
            values.cusGstType = (0, party_gst_type_1.partyGstTypeWord)(normalized);
        }
    }
    const fill = (key, value, display, how) => {
        data[key] = value;
        if (visible(key)) {
            values[key] = display;
            filled[key] = how;
        }
    };
    for (const [key, entry] of ctx.defaults.byKey) {
        if (key === 'cusStateCode' || cells.has(key) || data[key] !== undefined) {
            continue;
        }
        fill(key, entry.value, entry.display, entry.source === 'CARD' ? 'CARD' : 'DEFAULT');
        if (key === 'cusAreaId') {
            areaName = entry.display;
        }
    }
    for (const key of ['cusGroupId', 'cusAreaId', 'cusPriceLevelId']) {
        if (data[key] === undefined && !lookupCells.has(key)) {
            add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.NO_DEFAULT, key);
        }
    }
    const gstin = typeof data.cusGstNo === 'string' ? data.cusGstNo : null;
    const gstinBad = cells.has('cusGstNo') && gstin === null;
    const gstinState = gstin && (0, party_gstin_1.gstinKindOf)(gstin) === 'NORMAL'
        ? (ctx.masters.states.find((s) => s.code === gstin.slice(0, 2)) ?? null)
        : null;
    let stateCode = null;
    let stateName = null;
    if (typedState) {
        stateCode = typedState.code;
        stateName = typedState.name;
        if (gstinState && gstinState.code !== typedState.code) {
            add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.STATE_GSTIN_DIFFER, 'cusStateCode', {
                gstinState: gstinState.code,
                gstinStateName: gstinState.name,
                state: typedState.name,
            });
            mark('cusGstNo', 'ERROR');
        }
    }
    else if (stateCell === undefined) {
        const overseasState = ctx.masters.states.find((s) => s.code === party_gst_type_1.OVERSEAS_STATE_CODE) ?? null;
        const templateState = ctx.defaults.byKey.get('cusStateCode');
        if (gstinState) {
            stateCode = gstinState.code;
            stateName = gstinState.name;
            if (visible('cusStateCode')) {
                values.cusStateCode = (0, customer_import_defaults_1.stateDisplay)(stateCode, stateName);
                filled.cusStateCode = 'GSTIN';
            }
        }
        else if (typedGstType === 'OVERSEAS' && overseasState) {
            stateCode = overseasState.code;
            stateName = overseasState.name;
            if (visible('cusStateCode')) {
                values.cusStateCode = (0, customer_import_defaults_1.stateDisplay)(stateCode, stateName);
                filled.cusStateCode = 'RULE';
            }
        }
        else if (templateState) {
            stateCode = String(templateState.value);
            stateName = templateState.stateName ?? null;
            if (visible('cusStateCode')) {
                values.cusStateCode = templateState.display;
                filled.cusStateCode = templateState.source === 'CARD' ? 'CARD' : 'DEFAULT';
            }
        }
        else {
            add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.NO_DEFAULT, 'cusStateCode');
        }
    }
    if (stateCode) {
        data.cusStateCode = stateCode;
        data.cusStateName = stateName;
    }
    let gstType = typedGstType;
    if (!gstTypeBad && typedGstType === null && !gstinBad) {
        gstType = gstin ? 'REGULAR' : 'UNREGISTERED';
        if (visible('cusGstType')) {
            values.cusGstType = (0, party_gst_type_1.partyGstTypeWord)(gstType);
            filled.cusGstType = 'RULE';
        }
    }
    if (gstType && !gstinBad && stateCode && !marks.cusStateCode) {
        const result = (0, party_gst_type_1.resolvePartyGstType)({ rawType: gstType, gstin, stateCode });
        if ('type' in result) {
            data.cusGstType = result.type;
        }
        else {
            const detail = (0, customer_service_1.customerGstRefusal)(result.refusal);
            const key = detail.field ?? 'cusGstType';
            problems.push((0, import_problems_1.wordedProblem)({ severity: 'ERROR', code: detail.code, field: key, column: headerOf(key) }));
            mark(key, 'ERROR');
        }
    }
    if (gstType) {
        for (const gap of (0, party_gst_address_1.gstAddressGaps)(gstType, {
            addr1: data.cusAddr1,
            city: data.cusCity,
            district: data.cusDistrict,
            pin: data.cusPin,
        })) {
            const key = ADDRESS_KEY_OF[gap];
            if (!marks[key]) {
                add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.GST_ADDRESS, key);
            }
        }
    }
    const typedName = typeof data.cusName === 'string' ? data.cusName : null;
    const mobile = typeof data.cusPhone1 === 'string' ? (0, party_name_offer_1.lastTenDigits)(data.cusPhone1) : null;
    const areaId = typeof data.cusAreaId === 'string' ? data.cusAreaId : null;
    let finalName = null;
    let nameInFile;
    let sameAs = null;
    if (!cells.has('cusName')) {
        add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.NAME_BLANK, 'cusName');
    }
    else if (typedName !== null) {
        const holder = (0, party_name_offer_1.holderOf)(typedName, ctx.holders.names);
        const earlier = memory.names.get((0, party_name_offer_1.nameKey)(typedName)) ?? null;
        if (!holder && !earlier) {
            finalName = typedName;
        }
        else if (ctx.nameTaken === 'SKIP') {
            if (holder?.kind === 'CUSTOMER') {
                dup(customer_import_error_codes_1.CustomerImportErrorCode.ALREADY_CUSTOMER, { addedOn: (0, import_problems_1.addedOnText)(holder.createdOn) });
            }
            else if (earlier) {
                dup(customer_import_error_codes_1.CustomerImportErrorCode.SAME_NAME_IN_FILE, { row: String(earlier.rowNo) });
            }
            else if (holder) {
                dup(customer_import_error_codes_1.CustomerImportErrorCode.NAME_TAKEN, { ...(0, party_name_offer_1.nameExistsParams)(holder, typedName) });
            }
        }
        else {
            const renamed = renameRow({
                typedName,
                choice: ctx.nameTaken,
                areaName: areaId ? areaName : null,
                mobile,
                holders: ctx.holders.names,
                memory,
            });
            if (renamed.kind === 'DUPLICATE') {
                dup(renamed.code, renamed.params);
            }
            else if (renamed.kind === 'ERROR') {
                add('ERROR', renamed.code, 'cusName', renamed.params);
            }
            else if (renamed.kind === 'RENAMED') {
                finalName = renamed.name;
                nameInFile = typedName;
                values.cusName = renamed.name;
                filled.cusName = 'RENAMED';
                add('NOTE', customer_import_error_codes_1.CustomerImportErrorCode.RENAMED, 'cusName', { nameInFile: typedName, newName: renamed.name });
                if (holder?.kind === 'CUSTOMER') {
                    sameAs = { name: holder.name, areaId: holder.areaId, mobile: (0, party_name_offer_1.lastTenDigits)(holder.phone), customerId: holder.id };
                }
                else if (!holder && earlier) {
                    sameAs = { name: earlier.name, areaId: earlier.areaId, mobile: earlier.mobile, customerId: null };
                }
            }
        }
    }
    if (finalName !== null) {
        data.cusName = finalName;
    }
    let sameMobileCustomerId = null;
    let sameMobileEarlierRow = false;
    if (sameAs && finalName) {
        if (mobile && sameAs.mobile === mobile) {
            add('WARNING', customer_import_error_codes_1.CustomerImportErrorCode.LOOKS_SAME_MOBILE, 'cusPhone1', { holder: sameAs.name, mobile, newName: finalName });
            mark('cusName', 'WARNING');
            looksSame = true;
            if (sameAs.customerId) {
                sameMobileCustomerId = sameAs.customerId;
            }
            else {
                sameMobileEarlierRow = true;
            }
        }
        if (ctx.nameTaken === 'AREA' && areaId && sameAs.areaId === areaId) {
            add('WARNING', customer_import_error_codes_1.CustomerImportErrorCode.LOOKS_SAME_AREA, 'cusAreaId', { holder: sameAs.name, area: areaName ?? '', newName: finalName });
            mark('cusName', 'WARNING');
            looksSame = true;
        }
    }
    let gstinWarned = false;
    if (gstin) {
        const others = ctx.holders.gstins.get(gstin) ?? [];
        if (others.length > 0) {
            add('WARNING', customer_import_error_codes_1.CustomerImportErrorCode.GSTIN_IN_USE, 'cusGstNo', { holders: (0, import_lookups_1.gstinHoldersText)(others) });
            gstinWarned = true;
        }
        const earlierRow = memory.gstins.get(gstin);
        if (earlierRow !== undefined) {
            add('WARNING', customer_import_error_codes_1.CustomerImportErrorCode.GSTIN_TWICE_IN_FILE, 'cusGstNo', { row: String(earlierRow) });
            gstinWarned = true;
        }
    }
    if (mobile && visible('cusPhone1')) {
        const others = (ctx.holders.mobiles.get(mobile) ?? []).filter((h) => h.id !== sameMobileCustomerId);
        if (others.length > 0) {
            add('WARNING', customer_import_error_codes_1.CustomerImportErrorCode.MOBILE_IN_USE, 'cusPhone1', { value: mobile, customer: others[0].name });
        }
        const earlierRow = memory.mobiles.get(mobile);
        if (earlierRow !== undefined && !sameMobileEarlierRow) {
            add('WARNING', customer_import_error_codes_1.CustomerImportErrorCode.MOBILE_TWICE_IN_FILE, 'cusPhone1', { row: String(earlierRow) });
        }
    }
    let loyalty = null;
    let loyaltyExpiryTyped = null;
    {
        const dayText = (0, import_cells_1.dmyOf)(ctx.loyalty.day);
        let points = null;
        const pointsRaw = cells.get(customer_import_columns_1.LOYALTY_POINTS_KEY);
        if (pointsRaw !== undefined) {
            const read = readPoints(pointsRaw);
            if (read === null) {
                add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.POINTS_INVALID, customer_import_columns_1.LOYALTY_POINTS_KEY, { value: values[customer_import_columns_1.LOYALTY_POINTS_KEY] ?? '' });
            }
            else {
                values[customer_import_columns_1.LOYALTY_POINTS_KEY] = read.toFixed(2);
                if (read.gt(0)) {
                    points = read.toFixed(2);
                }
            }
        }
        let cardNo = null;
        const card = cardOf(cells.get(customer_import_columns_1.LOYALTY_CARD_KEY));
        if (card !== null) {
            values[customer_import_columns_1.LOYALTY_CARD_KEY] = card;
            const key = card.toUpperCase();
            if ([...card].length > customer_import_columns_1.LOYALTY_CARD_MAX) {
                add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.CARD_TOO_LONG, customer_import_columns_1.LOYALTY_CARD_KEY, { max: String(customer_import_columns_1.LOYALTY_CARD_MAX) });
            }
            else if (!/^[A-Za-z0-9-]+$/.test(card)) {
                add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.VALUE_INVALID, customer_import_columns_1.LOYALTY_CARD_KEY, { value: card });
            }
            else {
                cardNo = card;
            }
            const otherRows = (ctx.loyalty.cardRows.get(key) ?? []).filter((rowNo) => rowNo !== row.rowNo);
            if (otherRows.length > 0) {
                add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.CARD_TWICE_IN_FILE, customer_import_columns_1.LOYALTY_CARD_KEY, { row: String(otherRows[0]) });
            }
            const holder = ctx.loyalty.cardHolders.get(key);
            if (holder !== undefined) {
                add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.CARD_IN_USE, customer_import_columns_1.LOYALTY_CARD_KEY, { card, holder });
            }
        }
        const expiryRaw = cells.get(customer_import_columns_1.LOYALTY_EXPIRY_KEY);
        if (points !== null && expiryRaw !== undefined) {
            const read = (0, import_cells_1.readDate)(expiryRaw);
            if (read.kind === 'OK' && read.value >= ctx.loyalty.day) {
                loyaltyExpiryTyped = read.value;
                values[customer_import_columns_1.LOYALTY_EXPIRY_KEY] = (0, import_cells_1.dmyOf)(read.value);
            }
            else {
                add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.EXPIRY_INVALID, customer_import_columns_1.LOYALTY_EXPIRY_KEY, {
                    value: values[customer_import_columns_1.LOYALTY_EXPIRY_KEY] ?? '',
                    date: dayText,
                });
            }
        }
        if (points !== null || card !== null) {
            const allowRaw = cells.get('cusAllowLoyalty');
            if (allowRaw === undefined) {
                data.cusAllowLoyalty = true;
                if (visible('cusAllowLoyalty')) {
                    values.cusAllowLoyalty = 'Yes';
                    filled.cusAllowLoyalty = 'LOYALTY';
                }
            }
            else if (data.cusAllowLoyalty === false) {
                add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.LOYALTY_OFF, 'cusAllowLoyalty', { value: (0, import_cells_1.cellShown)(allowRaw) });
            }
            const groupId = typeof data.cusGroupId === 'string' ? data.cusGroupId : null;
            const scheme = marks.cusGroupId === 'ERROR' ? null : (ctx.loyalty.schemes.get(groupId ?? '') ?? null);
            if (!scheme && marks.cusGroupId !== 'ERROR') {
                add('ERROR', customer_import_error_codes_1.CustomerImportErrorCode.NO_LOYALTY_SCHEME, points !== null ? customer_import_columns_1.LOYALTY_POINTS_KEY : customer_import_columns_1.LOYALTY_CARD_KEY);
            }
            let expiresOn = loyaltyExpiryTyped;
            if (points !== null && expiresOn === null && scheme && !marks[customer_import_columns_1.LOYALTY_EXPIRY_KEY]) {
                expiresOn = (0, loyalty_ledger_service_1.lotExpiry)(scheme, ctx.loyalty.day);
                if (expiresOn) {
                    values[customer_import_columns_1.LOYALTY_EXPIRY_KEY] = (0, import_cells_1.dmyOf)(expiresOn);
                    filled[customer_import_columns_1.LOYALTY_EXPIRY_KEY] = 'RULE';
                }
            }
            loyalty = {
                points,
                expiresOn: points !== null ? expiresOn : null,
                cardNo,
                schemeId: scheme?.lscId ?? null,
                schemeName: scheme?.name ?? null,
            };
        }
    }
    if (finalName) {
        memory.names.set((0, party_name_offer_1.nameKey)(finalName), { rowNo: row.rowNo, name: finalName, areaId, mobile });
    }
    if (gstin && !memory.gstins.has(gstin)) {
        memory.gstins.set(gstin, row.rowNo);
    }
    if (mobile && !memory.mobiles.has(mobile)) {
        memory.mobiles.set(mobile, row.rowNo);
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
        loyalty,
        dto,
        looksSame: looksSame && (status === 'READY' || status === 'WARNING'),
        loyaltyExpiryTyped,
    };
}
function renameRow(input) {
    const { typedName, choice } = input;
    if (choice === 'MOBILE' && !input.mobile) {
        return { kind: 'DUPLICATE', code: customer_import_error_codes_1.CustomerImportErrorCode.NO_MOBILE_TO_ADD, params: {} };
    }
    if (choice === 'AREA' && !input.areaName) {
        return { kind: 'NO_AREA' };
    }
    const formed = choice === 'AREA' ? (0, party_name_offer_1.nameWithArea)(typedName, input.areaName) : (0, party_name_offer_1.nameWithMobile)(typedName, input.mobile);
    const newName = formed ?? typedName;
    if ([...newName].length > party_name_offer_1.PARTY_NAME_MAX_LENGTH) {
        return { kind: 'ERROR', code: customer_import_error_codes_1.CustomerImportErrorCode.NEW_NAME_TOO_LONG, params: { newName } };
    }
    const holder = (0, party_name_offer_1.holderOf)(newName, input.holders);
    if (holder?.kind === 'CUSTOMER') {
        return { kind: 'DUPLICATE', code: customer_import_error_codes_1.CustomerImportErrorCode.ALREADY_CUSTOMER, params: { addedOn: (0, import_problems_1.addedOnText)(holder.createdOn) } };
    }
    if (holder) {
        return { kind: 'DUPLICATE', code: customer_import_error_codes_1.CustomerImportErrorCode.NEW_NAME_TAKEN, params: { newName, ...(0, party_name_offer_1.nameExistsParams)(holder, newName) } };
    }
    const earlier = input.memory.names.get((0, party_name_offer_1.nameKey)(newName));
    if (earlier || formed === null) {
        return { kind: 'DUPLICATE', code: customer_import_error_codes_1.CustomerImportErrorCode.SAME_NAME_IN_FILE, params: { row: String(earlier?.rowNo ?? '') } };
    }
    return { kind: 'RENAMED', name: newName };
}
const DTO_KEYS = new Set([
    'cusName', 'cusShort', 'cusGstNo', 'cusPanNo', 'cusGstType', 'cusGroupId', 'cusAreaId', 'cusPriceLevelId',
    'cusIsActive', 'cusAddr1', 'cusAddr2', 'cusAddr3', 'cusCity', 'cusDistrict', 'cusStateCode', 'cusStateName',
    'cusPin', 'cusCountry', 'cusTel', 'cusPhone1', 'cusPhone2', 'cusWhatsappNo', 'cusEmail', 'cusAadharNo',
    'cusCreditAllowed', 'cusCreditDays', 'cusCreditBillLimit', 'cusCreditAmtLimit', 'cusDebitGraceDays',
    'cusAllowDiscount', 'cusAllowLoyalty', 'cusAllowPromotion', 'cusEnableSms', 'cusOverdueSms', 'cusOverdueBilling',
    'cusTcsApplicable', 'cusItcollExempted', 'cusFreightCharge', 'cusLoadingCharge', 'cusUnloadingCharge',
    'cusContactPerson', 'cusTransportName', 'cusLandmark', 'cusDistanceKm', 'cusBirthDate', 'cusMarriageDate',
    'cusNotes', 'cusCollectionDays', 'cusRegionName', 'cusRegionAddr1', 'cusRegionAddr2', 'cusRegionAddr3',
    'cusRegionCity', 'cusRegionDistrict', 'cusRegionStateName', 'cusRegionCountry',
]);
function buildDto(data, defaults, gstinConfirmed) {
    const dto = {};
    for (const [key, value] of Object.entries(data)) {
        if (DTO_KEYS.has(key) && value !== undefined && value !== null) {
            dto[key] = key === 'cusCreditAmtLimit' ? Number(value) : value;
        }
    }
    dto.cusCompanyId = defaults.companyId;
    dto.cusBranchId = defaults.branchId;
    if (gstinConfirmed) {
        dto.cusGstinConfirmed = true;
    }
    return dto;
}
function applyDtoRefusal(outcome, details, specs) {
    (0, import_problems_1.applyDtoRefusal)(outcome, details, specs, customer_import_error_codes_1.CustomerImportErrorCode.VALUE_INVALID);
}
function candidateNamesOf(rows, byIndex, masters, defaults) {
    const indexOf = (key) => {
        for (const [index, spec] of byIndex) {
            if (spec.key === key) {
                return index;
            }
        }
        return null;
    };
    const nameAt = indexOf('cusName');
    const areaAt = indexOf('cusAreaId');
    const mobileAt = indexOf('cusPhone1');
    const gstinAt = indexOf('cusGstNo');
    const defaultArea = defaults.byKey.get('cusAreaId')?.display ?? null;
    const names = [];
    const gstins = [];
    const mobiles = [];
    for (const row of rows) {
        const nameRead = nameAt === null ? null : (0, import_cells_1.readText)(row.cells.get(nameAt) ?? null, { collapse: true });
        const mobileRead = mobileAt === null ? null : (0, import_cells_1.readDigits)(row.cells.get(mobileAt) ?? null);
        const mobile = mobileRead?.kind === 'OK' ? mobileRead.value : null;
        if (mobile) {
            mobiles.push(mobile);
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
        let areaName = defaultArea;
        const areaCell = areaAt === null ? null : row.cells.get(areaAt);
        if (areaCell !== undefined && areaCell !== null && (0, import_cells_1.cellShown)(areaCell) !== '') {
            const hit = (0, import_lookups_1.matchOne)((0, import_cells_1.cellShown)(areaCell), masters.areas, (a) => [a.name], (a) => a.id);
            areaName = hit.kind === 'OK' ? hit.entry.name : null;
        }
        const withArea = (0, party_name_offer_1.nameWithArea)(name, areaName);
        const withMobile = (0, party_name_offer_1.nameWithMobile)(name, mobile);
        if (withArea) {
            names.push(withArea);
        }
        if (withMobile) {
            names.push(withMobile);
        }
    }
    return { names, gstins, mobiles };
}
//# sourceMappingURL=customer-import.rows.js.map