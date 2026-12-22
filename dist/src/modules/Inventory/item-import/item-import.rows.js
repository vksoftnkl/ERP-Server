"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.newRowMemory = newRowMemory;
exports.readNumber = readNumber;
exports.barcodesOf = barcodesOf;
exports.holderInputsOf = holderInputsOf;
exports.hsnCandidatesOf = hsnCandidatesOf;
exports.priceTaxOf = priceTaxOf;
exports.tipText = tipText;
exports.sourceShown = sourceShown;
exports.checkItemRow = checkItemRow;
exports.applyDtoRefusal = applyDtoRefusal;
const client_1 = require("@prisma/client");
const import_cells_1 = require("../../../common/master-import/import-cells");
const error_wording_1 = require("../../../common/error-wording/error-wording");
const import_problems_1 = require("../../../common/master-import/import-problems");
const party_name_offer_1 = require("../../../common/party/party-name-offer");
const item_hsn_check_service_1 = require("../items-master/item-hsn-check.service");
const item_import_columns_1 = require("./item-import.columns");
const item_import_defaults_1 = require("./item-import.defaults");
const item_import_lookups_1 = require("./item-import.lookups");
const item_import_prices_1 = require("./item-import.prices");
const item_import_units_1 = require("./item-import.units");
const item_import_error_codes_1 = require("./types/item-import-error-codes");
function newRowMemory() {
    return { names: new Map(), barcodes: new Map(), codes: new Map(), skus: new Map() };
}
const MASTER_WORDS = {
    units: 'Units',
    groups: 'Item Groups',
    brands: 'Brands',
    categories: 'Categories',
    sections: 'Sections',
    taxes: 'Tax Rates',
    presets: 'Stock Track Presets',
    suppliers: 'Suppliers',
    godowns: "this branch's godowns",
};
const BARCODE_MAX = 64;
const MAX_MATCHES_SHOWN = 3;
function readNumber(raw, places) {
    let text;
    if (typeof raw === 'number') {
        if (!Number.isFinite(raw) || raw < 0) {
            return { kind: 'INVALID', shown: (0, import_cells_1.cellShown)(raw) };
        }
        text = String(raw);
    }
    else {
        text = (0, import_cells_1.cellShown)(raw).replace(/,/g, '');
        if (!text) {
            return { kind: 'BLANK' };
        }
    }
    if (!/^\d+(\.\d+)?$|^\.\d+$|^\d+(\.\d+)?e[-+]?\d+$/i.test(text)) {
        return { kind: 'INVALID', shown: (0, import_cells_1.cellShown)(raw) };
    }
    return { kind: 'OK', value: new client_1.Prisma.Decimal(text).toDecimalPlaces(places, client_1.Prisma.Decimal.ROUND_HALF_UP) };
}
function barcodesOf(raw) {
    const shown = (0, import_cells_1.cellShown)(raw);
    return shown
        ? shown
            .split(/[,;]/)
            .map((code) => code.trim())
            .filter((code) => code !== '')
        : [];
}
function holderInputsOf(rows, cellIndex) {
    const out = { names: [], codes: [], skus: [], barcodes: [] };
    const at = (row, key) => {
        const index = cellIndex.get(key);
        return index === undefined ? null : (row.cells.get(index) ?? null);
    };
    for (const row of rows) {
        const name = (0, import_cells_1.cellShown)(at(row, 'item_name_en'));
        if (name)
            out.names.push(name);
        const code = (0, import_cells_1.cellShown)(at(row, 'item_code'));
        if (code)
            out.codes.push(code);
        const sku = (0, import_cells_1.cellShown)(at(row, 'item_sku'));
        if (sku)
            out.skus.push(sku);
        for (const n of [1, 2, 3]) {
            out.barcodes.push(...barcodesOf(at(row, item_import_columns_1.UNIT_KEYS.barcode(n))));
        }
    }
    return out;
}
function hsnCandidatesOf(rows, cellIndex, masters, defaults) {
    const out = new Set();
    const index = cellIndex.get('item_hsn_code');
    for (const row of rows) {
        const read = index === undefined ? null : (0, import_cells_1.readDigits)(row.cells.get(index) ?? null);
        if (read?.kind === 'OK')
            out.add(read.value);
    }
    const template = defaults.byKey.get('item_hsn_code');
    if (template)
        out.add(String(template.value));
    for (const entry of [...masters.groups, ...masters.categories]) {
        if (entry.hsn?.trim())
            out.add(entry.hsn.trim());
    }
    return [...out];
}
function priceTaxOf(tax) {
    return { gst: tax.rate, cessPerc: tax.cessPerc, cessQty: tax.cessQty };
}
function tipText(code, params, side) {
    const words = (0, error_wording_1.wordingFor)({ code, params, ...(side ? { side } : {}) });
    const plainOnly = side !== undefined && words?.line !== undefined && (0, error_wording_1.wordingFor)({ code, params })?.line === words.line;
    if (words?.line && !plainOnly) {
        return words.line;
    }
    if (code === item_import_error_codes_1.ItemImportErrorCode.TIP_TWIN) {
        return `${side === 'with' ? 'With' : 'Without'} tax ${params.value} at ${params.tax}.`;
    }
    if (side === 'without') {
        return `Blank in the file: worked out from ${params.column} without tax ${params.value} ${params.op} ${params.count}.`;
    }
    return `Blank in the file: worked out from ${params.column} ${params.value} ${params.op} ${params.count}.`;
}
const UNIT1_FROM_TEMPLATE_WORDS = {
    title: 'Unit 1 from the template',
    line: 'Unit 1 is blank, so these figures go on {unit} (from the default item template).',
    todo: 'Type Unit 1 yourself if they are for another unit.',
};
function sourceShown(exact, fromHolds, toHolds, worked) {
    for (const places of [2, 4, 6, 8]) {
        const shown = exact.toDecimalPlaces(places, client_1.Prisma.Decimal.ROUND_HALF_UP);
        if ((0, item_import_prices_1.round2)(shown.times(toHolds).div(fromHolds)).equals(worked)) {
            return places === 2 ? shown.toFixed(2) : shown.toFixed(places).replace(/0+$/, '').replace(/\.$/, '');
        }
    }
    return exact.toDecimalPlaces(10, client_1.Prisma.Decimal.ROUND_HALF_UP).toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
}
function checkItemRow(row, ctx, memory) {
    const specByKey = new Map(ctx.specs.map((spec) => [spec.key, spec]));
    const visible = (key) => {
        const spec = specByKey.get(key);
        return spec !== undefined && !spec.hidden;
    };
    const columnOf = (key) => (specByKey.get(key)?.header ?? key).replace(/\s*\*$/, '');
    const raw = (key) => {
        const index = ctx.cellIndex.get(key);
        return index === undefined ? null : (row.cells.get(index) ?? null);
    };
    const values = {};
    const filled = {};
    const marks = {};
    const tips = {};
    const problems = [];
    let duplicate = null;
    let looksSame = false;
    let hsnWarning = false;
    for (const key of ctx.cellIndex.keys()) {
        const shown = (0, import_cells_1.cellShown)(raw(key));
        if (shown)
            values[key] = shown;
    }
    const add = (severity, code, key, params = {}) => {
        const problem = (0, import_problems_1.wordedProblem)({ severity, code, field: key, column: key ? columnOf(key) : null, params });
        problems.push(problem);
        if (key && (severity === 'ERROR' || severity === 'WARNING') && marks[key] !== 'ERROR') {
            marks[key] = severity;
        }
        return problem;
    };
    const fill = (key, display, kind) => {
        if (visible(key)) {
            values[key] = display;
            filled[key] = kind;
        }
    };
    const addTip = (key, text) => {
        if (visible(key)) {
            tips[key] = tips[key] ? `${tips[key]}\n${text}` : text;
        }
    };
    const missing = (key) => add('ERROR', ctx.defaults.gone.includes(key) ? item_import_error_codes_1.ItemImportErrorCode.DEFAULT_GONE : item_import_error_codes_1.ItemImportErrorCode.NO_DEFAULT, key);
    const register = { barcodes: [], code: null, sku: null };
    const outcome = (dto) => {
        const status = (0, import_problems_1.rowStatusOf)(problems, duplicate);
        if (status === 'READY' || status === 'WARNING') {
            for (const code of register.barcodes) {
                if (!memory.barcodes.has(code))
                    memory.barcodes.set(code, row.rowNo);
            }
            if (register.code && !memory.codes.has(register.code))
                memory.codes.set(register.code, row.rowNo);
            if (register.sku && !memory.skus.has(register.sku))
                memory.skus.set(register.sku, row.rowNo);
        }
        return {
            rowNo: row.rowNo,
            status,
            ticked: status === 'READY' || status === 'WARNING',
            values,
            filled,
            marks,
            problems,
            tips,
            dto: status === 'READY' || status === 'WARNING' ? dto : null,
            looksSame,
            hsnWarning,
        };
    };
    const nameRead = (0, import_cells_1.readText)(raw('item_name_en'), { collapse: true });
    const name = nameRead.kind === 'OK' ? nameRead.value : '';
    if (!name) {
        add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NAME_BLANK, 'item_name_en');
    }
    else {
        values.item_name_en = name;
        if (name.length > 200)
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.TOO_LONG, 'item_name_en', { max: '200' });
        const holder = ctx.holders.names.get((0, party_name_offer_1.nameKey)(name));
        const earlier = memory.names.get((0, party_name_offer_1.nameKey)(name));
        if (holder) {
            duplicate = add('DUPLICATE', item_import_error_codes_1.ItemImportErrorCode.ALREADY_ITEM, 'item_name_en', { addedOn: (0, import_problems_1.addedOnText)(holder.createdOn) });
        }
        else if (earlier !== undefined) {
            duplicate = add('DUPLICATE', item_import_error_codes_1.ItemImportErrorCode.SAME_NAME_IN_FILE, 'item_name_en', { row: String(earlier) });
        }
        else {
            memory.names.set((0, party_name_offer_1.nameKey)(name), row.rowNo);
        }
        if (duplicate) {
            return outcome(null);
        }
    }
    const lookup = (key, entries, master) => {
        const read = (0, import_cells_1.readText)(raw(key));
        if (read.kind !== 'OK')
            return { kind: 'BLANK' };
        const match = (0, item_import_lookups_1.matchMaster)(read.value, entries);
        if (match.kind === 'OK')
            return { kind: 'OK', entry: match.entry };
        if (match.kind === 'MANY') {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NAME_AMBIGUOUS, key, { value: read.value, matches: match.names.slice(0, MAX_MATCHES_SHOWN).join(', ') });
        }
        else {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NOT_FOUND, key, { value: read.value, master: MASTER_WORDS[master] });
        }
        return { kind: 'BAD' };
    };
    const templateEntry = (key, entries) => {
        const value = ctx.defaults.byKey.get(key)?.value;
        return typeof value === 'string' ? (entries.find((entry) => entry.id === value) ?? null) : null;
    };
    const resolve = (key, entries, master, required) => {
        const typed = lookup(key, entries, master);
        if (typed.kind === 'OK')
            return typed.entry;
        if (typed.kind === 'BAD')
            return null;
        const fromTemplate = templateEntry(key, entries);
        if (fromTemplate) {
            fill(key, fromTemplate.name, 'DEFAULT');
            return fromTemplate;
        }
        if (required)
            missing(key);
        return null;
    };
    const group = resolve('item_group_id', ctx.masters.groups, 'groups', true);
    const brand = resolve('item_brand_id', ctx.masters.brands, 'brands', true);
    const category = resolve('item_category_id', ctx.masters.categories, 'categories', false);
    const section = resolve('item_section_id', ctx.masters.sections, 'sections', false);
    const supplier = resolve('item_supplier_id', ctx.masters.suppliers, 'suppliers', false);
    const groupTyped = (0, import_cells_1.readText)(raw('item_group_id')).kind !== 'BLANK';
    const groupBad = groupTyped && !group;
    let tax = null;
    const taxRead = (0, import_cells_1.readText)(raw('item_default_tax_id'));
    if (taxRead.kind === 'OK') {
        const match = (0, item_import_lookups_1.matchTax)(taxRead.value, ctx.masters.taxes);
        if (match.kind === 'OK') {
            tax = match.entry;
        }
        else if (match.kind === 'RATE_MANY') {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.TAX_RATE_AMBIGUOUS, 'item_default_tax_id', {
                value: taxRead.value,
                taxes: match.names.slice(0, MAX_MATCHES_SHOWN).join(', '),
            });
        }
        else if (match.kind === 'MANY') {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NAME_AMBIGUOUS, 'item_default_tax_id', {
                value: taxRead.value,
                matches: match.names.slice(0, MAX_MATCHES_SHOWN).join(', '),
            });
        }
        else {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NOT_FOUND, 'item_default_tax_id', { value: taxRead.value, master: MASTER_WORDS.taxes });
        }
    }
    else {
        const liveTax = (id) => (id ? (ctx.masters.taxes.find((t) => t.id === id) ?? null) : null);
        const fromTemplate = templateEntry('item_default_tax_id', ctx.masters.taxes);
        const fromGroup = liveTax(group?.taxId);
        const fromCategory = liveTax(category?.taxId);
        if (fromTemplate) {
            tax = fromTemplate;
            fill('item_default_tax_id', tax.name, 'DEFAULT');
        }
        else if (fromGroup) {
            tax = fromGroup;
            fill('item_default_tax_id', tax.name, 'GROUP');
        }
        else if (fromCategory) {
            tax = fromCategory;
            fill('item_default_tax_id', tax.name, 'CATEGORY');
        }
        else if (!groupBad) {
            missing('item_default_tax_id');
        }
    }
    let hsn = null;
    const hsnRaw = raw('item_hsn_code');
    const hsnRead = (0, import_cells_1.readDigits)(hsnRaw);
    if (hsnRead.kind === 'OK') {
        if (hsnRead.value.length > 8) {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.HSN_INVALID, 'item_hsn_code', { value: (0, import_cells_1.cellShown)(hsnRaw) });
        }
        else {
            hsn = hsnRead.value;
        }
    }
    else if (hsnRead.kind === 'INVALID') {
        add('ERROR', item_import_error_codes_1.ItemImportErrorCode.HSN_INVALID, 'item_hsn_code', { value: hsnRead.shown });
    }
    else {
        const ok = (code) => (code && /^\d{1,8}$/.test(code.trim()) ? code.trim() : null);
        const fromTemplate = ok(ctx.defaults.byKey.get('item_hsn_code')?.value);
        const fromGroup = ok(group?.hsn);
        const fromCategory = ok(category?.hsn);
        if (fromTemplate) {
            hsn = fromTemplate;
            fill('item_hsn_code', hsn, 'DEFAULT');
        }
        else if (fromGroup) {
            hsn = fromGroup;
            fill('item_hsn_code', hsn, 'GROUP');
        }
        else if (fromCategory) {
            hsn = fromCategory;
            fill('item_hsn_code', hsn, 'CATEGORY');
        }
        else if (!groupBad) {
            missing('item_hsn_code');
        }
    }
    let presetId = null;
    const presetTyped = lookup('item_track_preset_id', ctx.masters.presets, 'presets');
    if (presetTyped.kind === 'OK') {
        presetId = presetTyped.entry.id;
    }
    else if (presetTyped.kind === 'BLANK') {
        const fromTemplate = templateEntry('item_track_preset_id', ctx.masters.presets);
        const groupPreset = group?.presetId ? ctx.masters.presets.find((p) => p.id === group.presetId) : undefined;
        if (fromTemplate) {
            presetId = fromTemplate.id;
            fill('item_track_preset_id', fromTemplate.name, 'DEFAULT');
        }
        else if (groupPreset) {
            fill('item_track_preset_id', groupPreset.name, 'GROUP');
        }
        else {
            const plain = ctx.masters.presets.find((p) => p.code === 'NONE') ?? null;
            presetId = plain?.id ?? null;
            fill('item_track_preset_id', plain?.name ?? 'Plain stock', 'RULE');
        }
    }
    if (hsn && ctx.hsn.mode !== 'OFF') {
        const problem = (0, item_hsn_check_service_1.hsnProblem)(hsn, ctx.hsn.inList.has(hsn), ctx.hsn.minDigits);
        if (problem) {
            const severity = ctx.hsn.mode === 'WARN' ? 'WARNING' : 'ERROR';
            add(severity, problem.code, 'item_hsn_code');
            hsnWarning = severity === 'WARNING';
        }
    }
    const unitRead = (n) => lookup(item_import_columns_1.UNIT_KEYS.unit(n), ctx.masters.units, 'units');
    const u1 = unitRead(1);
    const u2 = unitRead(2);
    const u3 = unitRead(3);
    const unitReads = { 1: u1, 2: u2, 3: u3 };
    const numberCell = (key, places) => {
        const read = readNumber(raw(key), places);
        if (read.kind === 'INVALID') {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NUMBER_INVALID, key, { value: read.shown });
            return null;
        }
        return read.kind === 'OK' ? read.value : null;
    };
    const filledCell = (key) => (0, import_cells_1.readText)(raw(key)).kind !== 'BLANK';
    const unitColumnsOf = (n) => [
        item_import_columns_1.UNIT_KEYS.count(n),
        item_import_columns_1.UNIT_KEYS.weight(n),
        item_import_columns_1.UNIT_KEYS.barcode(n),
        item_import_columns_1.PRICE_KEYS.cost(n),
        ...ctx.levels.map((level) => item_import_columns_1.PRICE_KEYS.price(n, level.slot)),
        item_import_columns_1.PRICE_KEYS.mrp(n),
        item_import_columns_1.PRICE_KEYS.min(n),
    ];
    for (const n of [2, 3]) {
        if (unitReads[n].kind === 'BLANK') {
            for (const key of unitColumnsOf(n)) {
                if (filledCell(key))
                    add('ERROR', item_import_error_codes_1.ItemImportErrorCode.UNIT_BLANK, key, { unitColumn: columnOf(item_import_columns_1.UNIT_KEYS.unit(n)) });
            }
        }
    }
    if (u3.kind !== 'BLANK' && u2.kind === 'BLANK') {
        add('ERROR', item_import_error_codes_1.ItemImportErrorCode.UNIT_BLANK, item_import_columns_1.UNIT_KEYS.unit(3), { unitColumn: columnOf(item_import_columns_1.UNIT_KEYS.unit(2)) });
    }
    if (u1.kind === 'BLANK' && u2.kind !== 'BLANK') {
        add('ERROR', item_import_error_codes_1.ItemImportErrorCode.UNIT_BLANK, item_import_columns_1.UNIT_KEYS.unit(2), { unitColumn: columnOf(item_import_columns_1.UNIT_KEYS.unit(1)) });
    }
    const typedExtra = u2.kind !== 'BLANK' || u3.kind !== 'BLANK';
    const weightOf = {
        1: numberCell(item_import_columns_1.UNIT_KEYS.weight(1), 6),
        2: numberCell(item_import_columns_1.UNIT_KEYS.weight(2), 6),
        3: numberCell(item_import_columns_1.UNIT_KEYS.weight(3), 6),
    };
    const unitWord = (n) => {
        const read = unitReads[n];
        if (read.kind === 'OK')
            return read.entry.name;
        const typed = (0, import_cells_1.readText)(raw(item_import_columns_1.UNIT_KEYS.unit(n)));
        return typed.kind === 'OK' ? typed.value : columnOf(item_import_columns_1.UNIT_KEYS.unit(n));
    };
    let base = null;
    let templateRows = null;
    let chain = [];
    let numbers = [];
    let unitsOk = true;
    const liveUnit = (id) => (id ? (ctx.masters.units.find((u) => u.id === id) ?? null) : null);
    const singleChain = (unit) => (0, item_import_units_1.chainOf)([{ unitId: unit.id, name: unit.name, count: null, weight: weightOf[1] }]);
    const entries = [];
    if (u1.kind === 'OK')
        entries.push({ n: 1, entry: u1.entry, count: null });
    for (const n of [2, 3]) {
        const read = unitReads[n];
        if (read.kind !== 'OK') {
            if (read.kind === 'BAD')
                unitsOk = false;
            continue;
        }
        if (n === 3 && u2.kind !== 'OK') {
            unitsOk = false;
            continue;
        }
        if (entries.some((entry) => entry.entry.id === read.entry.id)) {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.UNIT_TWICE, item_import_columns_1.UNIT_KEYS.unit(n), { unit: read.entry.name });
            unitsOk = false;
            continue;
        }
        const countKey = item_import_columns_1.UNIT_KEYS.count(n);
        const above = unitWord((n - 1));
        const count = numberCell(countKey, 6);
        if (count === null) {
            if (!filledCell(countKey)) {
                add('ERROR', item_import_error_codes_1.ItemImportErrorCode.HOLDS_MISSING, countKey, { unitColumn: columnOf(item_import_columns_1.UNIT_KEYS.unit(n)), unit: read.entry.name, above });
            }
            unitsOk = false;
            continue;
        }
        if (!count.greaterThan(1)) {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.HOLDS_TOO_SMALL, countKey, { unit: read.entry.name, above });
            unitsOk = false;
            continue;
        }
        if (!(0, item_import_units_1.isWhole)(count)) {
            add('WARNING', item_import_error_codes_1.ItemImportErrorCode.UNIT_NOT_WHOLE, countKey, { u3name: above, ratio: (0, item_import_units_1.ratioText)(count), u2name: read.entry.name });
        }
        entries.push({ n, entry: read.entry, count });
    }
    if (u1.kind === 'OK') {
        chain = (0, item_import_units_1.chainOf)(entries.map((e) => ({ unitId: e.entry.id, name: e.entry.name, count: e.count, weight: weightOf[e.n] })));
        numbers = entries.map((e) => e.n);
        base = entries[entries.length - 1].entry;
    }
    else if (u1.kind === 'BAD') {
        unitsOk = false;
    }
    else if (typedExtra) {
        unitsOk = false;
    }
    else {
        const rows = ctx.defaults.units;
        if (rows && rows.length > 0) {
            const baseRow = rows.find((r) => r.isBase) ?? rows[rows.length - 1];
            base = liveUnit(baseRow.unitId);
            if (rows.length === 1 && base) {
                chain = singleChain(base);
                numbers = [1];
                fill(item_import_columns_1.UNIT_KEYS.unit(1), baseRow.name, 'DEFAULT');
            }
            else {
                templateRows = rows;
                fill(item_import_columns_1.UNIT_KEYS.unit(1), String(ctx.defaults.byKey.get(item_import_columns_1.UNIT_KEYS.unit(1))?.display ?? baseRow.name), 'DEFAULT');
            }
        }
        else if (liveUnit(group?.unitId)) {
            base = liveUnit(group?.unitId);
            chain = singleChain(base);
            numbers = [1];
            fill(item_import_columns_1.UNIT_KEYS.unit(1), base.name, 'GROUP');
        }
        else if (liveUnit(category?.unitId)) {
            base = liveUnit(category?.unitId);
            chain = singleChain(base);
            numbers = [1];
            fill(item_import_columns_1.UNIT_KEYS.unit(1), base.name, 'CATEGORY');
        }
        else if (!groupBad) {
            missing(item_import_columns_1.UNIT_KEYS.unit(1));
        }
    }
    if (!unitsOk) {
        chain = [];
        numbers = [];
    }
    if (chain.length > 0) {
        const { weights: worked, worked: isWorked } = (0, item_import_units_1.unitWeights)(chain);
        chain.forEach((_unit, index) => {
            if (isWorked[index])
                fill(item_import_columns_1.UNIT_KEYS.weight(numbers[index]), worked[index].toString(), 'RULE');
        });
    }
    const rowUnits = templateRows
        ? templateRows.map((r) => ctx.masters.units.find((u) => u.id === r.unitId)).filter(Boolean)
        : chain.map((unit) => ctx.masters.units.find((u) => u.id === unit.unitId)).filter(Boolean);
    const pickRowUnit = (key) => {
        const read = (0, import_cells_1.readText)(raw(key));
        if (read.kind !== 'OK')
            return null;
        const match = (0, item_import_lookups_1.matchMaster)(read.value, rowUnits);
        if (match.kind === 'OK')
            return match.entry.id;
        add('ERROR', item_import_error_codes_1.ItemImportErrorCode.UNIT_NOT_OF_ITEM, key, { value: read.value });
        return 'BAD';
    };
    const defaultUnit = unitsOk ? pickRowUnit(item_import_columns_1.DEFAULT_UNIT_KEY) : null;
    const bigUnit = unitsOk ? pickRowUnit(item_import_columns_1.BIG_UNIT_KEY) : null;
    if (unitsOk && defaultUnit === null && base && !templateRows)
        fill(item_import_columns_1.DEFAULT_UNIT_KEY, base.name, 'CARD');
    let unitConversions = [];
    const baseUnit = base;
    if (unitsOk && baseUnit && defaultUnit !== 'BAD' && bigUnit !== 'BAD') {
        if (templateRows) {
            const reworked = weightOf[1] === null ? null : (0, item_import_units_1.templateWeights)(templateRows, weightOf[1]);
            unitConversions = templateRows.map((r, index) => {
                const out = { ...r.row, iuc_base_unit_id: baseUnit.id };
                if (reworked && reworked[index] !== null)
                    out.iuc_uom_weight = Number(reworked[index].toFixed(6));
                if (defaultUnit)
                    out.iuc_is_default_unit = r.unitId === defaultUnit;
                if (bigUnit)
                    out.iuc_is_big_unit = r.unitId === bigUnit;
                return out;
            });
        }
        else {
            unitConversions = (0, item_import_units_1.unitChain)(chain, { defaultUnitId: defaultUnit, bigUnitId: bigUnit }).map((r) => ({ ...r }));
        }
    }
    const blockUnits = templateRows
        ? [{ n: 1, unitId: templateRows[0].unitId, holds: null }]
        : chain.map((unit, index) => ({ n: numbers[index], unitId: unit.unitId, holds: unit.holds }));
    if (templateRows && templateRows.length > 1) {
        const unit1Keys = [
            item_import_columns_1.UNIT_KEYS.weight(1),
            item_import_columns_1.UNIT_KEYS.barcode(1),
            item_import_columns_1.PRICE_KEYS.cost(1),
            ...ctx.levels.map((level) => item_import_columns_1.PRICE_KEYS.price(1, level.slot)),
            item_import_columns_1.PRICE_KEYS.mrp(1),
            item_import_columns_1.PRICE_KEYS.min(1),
            item_import_columns_1.REORDER_KEYS.min,
            item_import_columns_1.REORDER_KEYS.max,
            item_import_columns_1.REORDER_KEYS.level,
            item_import_columns_1.REORDER_KEYS.qty,
        ];
        if (unit1Keys.some(filledCell)) {
            const unit = templateRows[0].name;
            const problem = add('WARNING', item_import_error_codes_1.ItemImportErrorCode.UNIT1_FROM_TEMPLATE, item_import_columns_1.UNIT_KEYS.unit(1), { unit });
            if (!problem.line) {
                problem.title = UNIT1_FROM_TEMPLATE_WORDS.title;
                problem.line = UNIT1_FROM_TEMPLATE_WORDS.line.replace('{unit}', unit);
                problem.todo = UNIT1_FROM_TEMPLATE_WORDS.todo;
            }
        }
    }
    const codesOf = (n) => barcodesOf(raw(item_import_columns_1.UNIT_KEYS.barcode(n)));
    const namedUnits = blockUnits.length > 0 ? blockUnits.map((u) => u.n) : [1, 2, 3].filter((n) => unitReads[n].kind === 'OK');
    const mainN = [...namedUnits].reverse().find((n) => codesOf(n).length > 0) ?? null;
    const eanCodes = [];
    const seenInRow = new Set();
    let mainBarcode = null;
    for (const n of [1, 2, 3]) {
        const key = item_import_columns_1.UNIT_KEYS.barcode(n);
        const unit = blockUnits.find((u) => u.n === n) ?? null;
        codesOf(n).forEach((code, index) => {
            const isMain = n === mainN && index === 0;
            const upper = code.toUpperCase();
            if (code.length > BARCODE_MAX) {
                add('ERROR', item_import_error_codes_1.ItemImportErrorCode.TOO_LONG, key, { max: String(BARCODE_MAX) });
                return;
            }
            if (seenInRow.has(upper)) {
                add('ERROR', item_import_error_codes_1.ItemImportErrorCode.BARCODE_TWICE, key, { value: code });
                return;
            }
            seenInRow.add(upper);
            register.barcodes.push(upper);
            const earlier = memory.barcodes.get(upper);
            const holder = ctx.holders.barcodes.get(upper);
            if (holder !== undefined) {
                if (isMain) {
                    looksSame = true;
                    duplicate = add('DUPLICATE', item_import_error_codes_1.ItemImportErrorCode.LOOKS_SAME_BARCODE, key, { holder });
                }
                else {
                    add('ERROR', item_import_error_codes_1.ItemImportErrorCode.BARCODE_TAKEN, key, { value: code, holder });
                }
            }
            else if (earlier !== undefined) {
                add('ERROR', item_import_error_codes_1.ItemImportErrorCode.BARCODE_TWICE_IN_FILE, key, { value: code, row: String(earlier) });
            }
            if (isMain)
                mainBarcode = code;
            if (unit) {
                eanCodes.push({ ean_unit_id: unit.unitId, ean_code: code, ean_is_default: isMain, ean_is_active: true });
            }
        });
    }
    eanCodes.sort((a, b) => Number(b.ean_is_default) - Number(a.ean_is_default));
    eanCodes.forEach((ean, index) => {
        ean.ean_sl_no = index + 1;
    });
    const uniqueText = (key, max, taken, seen) => {
        const read = (0, import_cells_1.readText)(raw(key));
        if (read.kind !== 'OK')
            return null;
        if (read.value.length > max) {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.TOO_LONG, key, { max: String(max) });
            return null;
        }
        const lower = read.value.toLowerCase();
        const holder = taken.get(lower);
        const earlier = seen.get(lower);
        if (holder !== undefined) {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.VALUE_TAKEN, key, { value: read.value, holder });
        }
        else if (earlier !== undefined) {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.VALUE_TWICE_IN_FILE, key, { value: read.value, row: String(earlier) });
        }
        return read.value;
    };
    const itemCode = uniqueText('item_code', 50, ctx.holders.codes, memory.codes);
    const itemSku = uniqueText('item_sku', 60, ctx.holders.skus, memory.skus);
    register.code = itemCode?.toLowerCase() ?? null;
    register.sku = itemSku?.toLowerCase() ?? null;
    const priceTax = tax ? priceTaxOf(tax) : null;
    const moneyCell = (key) => {
        const read = (0, import_cells_1.readDecimal)(raw(key));
        if (read.kind === 'INVALID') {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NUMBER_INVALID, key, { value: read.shown });
            return null;
        }
        return read.kind === 'OK' ? new client_1.Prisma.Decimal(read.value) : null;
    };
    const switchOf = (key, blank) => {
        const read = (0, import_cells_1.readYesNo)(raw(key));
        if (read.kind === 'OK')
            return read.value;
        if (read.kind === 'INVALID')
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.YES_NO, key, { value: read.shown });
        else
            fill(key, blank ? 'Yes' : 'No', 'RULE');
        return blank;
    };
    const pricesWithTax = switchOf(item_import_columns_1.SWITCH_KEYS.prices, true);
    const costWithTax = switchOf(item_import_columns_1.SWITCH_KEYS.cost, pricesWithTax);
    const twinTip = (key, figure, typedWithTax) => {
        if (!tax)
            return;
        addTip(key, typedWithTax
            ? tipText(item_import_error_codes_1.ItemImportErrorCode.TIP_TWIN, { value: (0, item_import_prices_1.money)(figure.wot), tax: tax.name }, 'without')
            : tipText(item_import_error_codes_1.ItemImportErrorCode.TIP_TWIN, { value: (0, item_import_prices_1.money)(figure.price), tax: tax.name }, 'with'));
    };
    const zero = new client_1.Prisma.Decimal(0);
    const figureAt = (key, value, typedWithTax, tip = true) => {
        if (value.isZero()) {
            return { price: zero, wot: zero };
        }
        const out = (0, item_import_prices_1.figureOf)(value, typedWithTax, priceTax);
        if (out.kind === 'BELOW_CESS') {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.PRICE_BELOW_CESS, key, { value: (0, item_import_prices_1.money)(out.price), cess: (0, item_import_prices_1.money)(out.cess) });
            return 'BAD';
        }
        const result = { price: out.price, wot: out.wot };
        if (tip && out.twinWorked)
            twinTip(key, result, typedWithTax);
        return result;
    };
    const isSet = (value) => value !== null && value !== undefined && !value.isZero();
    const typedFigure = (key, typedWithTax) => {
        const value = moneyCell(key);
        if (value === null)
            return filledCell(key) ? 'BAD' : null;
        return figureAt(key, value, typedWithTax);
    };
    const typedCost = new Map();
    const typedValue = new Map();
    for (const unit of blockUnits) {
        const value = moneyCell(item_import_columns_1.PRICE_KEYS.cost(unit.n));
        if (value === null) {
            typedCost.set(unit.n, filledCell(item_import_columns_1.PRICE_KEYS.cost(unit.n)) ? 'BAD' : null);
            continue;
        }
        typedValue.set(unit.n, value);
        typedCost.set(unit.n, figureAt(item_import_columns_1.PRICE_KEYS.cost(unit.n), value, costWithTax));
    }
    const splitWithoutTax = priceTax !== null && costWithTax && priceTax.cessQty.greaterThan(0);
    const costOf = new Map();
    blockUnits.forEach((unit, index) => {
        const own = typedCost.get(unit.n) ?? null;
        const typedZero = own !== null && own !== 'BAD' && !isSet(typedValue.get(unit.n));
        if (own !== null && !typedZero) {
            costOf.set(unit.n, own === 'BAD' ? null : own);
            return;
        }
        if (!unit.holds) {
            costOf.set(unit.n, null);
            return;
        }
        const hasTyped = (u) => u.holds !== null && isSet(typedValue.get(u.n)) && typedCost.get(u.n) !== 'BAD';
        const above = blockUnits.slice(0, index).reverse().find(hasTyped);
        const source = above ?? blockUnits.slice(index + 1).find(hasTyped);
        if (!source) {
            costOf.set(unit.n, null);
            return;
        }
        const from = splitWithoutTax ? (0, item_import_prices_1.withoutTax)(typedValue.get(source.n), priceTax) : typedValue.get(source.n);
        const share = (0, item_import_prices_1.shareOf)(from, source.holds, unit.holds);
        const key = item_import_columns_1.PRICE_KEYS.cost(unit.n);
        const worked = splitWithoutTax ? figureAt(key, share.value, false, false) : figureAt(key, share.value, costWithTax, false);
        const shown = splitWithoutTax && worked !== 'BAD' ? worked.price : share.value;
        fill(key, (0, item_import_prices_1.money)(shown), 'RULE');
        addTip(key, tipText(item_import_error_codes_1.ItemImportErrorCode.TIP_FROM_UNIT, {
            column: columnOf(item_import_columns_1.PRICE_KEYS.cost(source.n)),
            value: splitWithoutTax ? sourceShown(from, source.holds, unit.holds, share.value) : (0, item_import_prices_1.money)(from),
            op: share.op,
            count: (0, item_import_units_1.ratioText)(share.count),
        }, splitWithoutTax ? 'without' : undefined));
        if (worked === 'BAD') {
            costOf.set(unit.n, null);
            return;
        }
        if (isSet(worked.price) || isSet(worked.wot))
            twinTip(key, worked, costWithTax);
        costOf.set(unit.n, worked);
    });
    const prices = [];
    for (const unit of blockUnits) {
        const n = unit.n;
        const cost = costOf.get(n) ?? null;
        const levels = ctx.levels.map((level) => {
            const read = typedFigure(item_import_columns_1.PRICE_KEYS.price(n, level.slot), pricesWithTax);
            return { slot: level.slot, figure: read === 'BAD' ? null : read };
        });
        const mrp = ctx.skipMrp ? null : moneyCell(item_import_columns_1.PRICE_KEYS.mrp(n));
        const min = moneyCell(item_import_columns_1.PRICE_KEYS.min(n));
        const figureSet = (figure) => !!figure && (isSet(figure.price) || isSet(figure.wot));
        if (!figureSet(cost) && !levels.some((level) => figureSet(level.figure)) && !isSet(mrp) && !isSet(min)) {
            continue;
        }
        const findings = (0, item_import_prices_1.priceFindings)({
            cost: cost?.price ?? zero,
            mrp: mrp ?? zero,
            min: min ?? zero,
            levels: levels.map((level) => ({ slot: level.slot, price: level.figure?.price ?? zero })),
        }, { skipMrp: ctx.skipMrp, belowCost: ctx.belowCost });
        for (const finding of findings) {
            switch (finding.code) {
                case 'MIN_ABOVE_MRP':
                    add('ERROR', item_import_error_codes_1.ItemImportErrorCode.MIN_ABOVE_MRP, item_import_columns_1.PRICE_KEYS.min(n), { min: (0, item_import_prices_1.money)(finding.min), mrp: (0, item_import_prices_1.money)(finding.mrp) });
                    break;
                case 'MRP_BELOW_COST':
                    add('WARNING', item_import_error_codes_1.ItemImportErrorCode.MRP_BELOW_COST, item_import_columns_1.PRICE_KEYS.mrp(n), { mrp: (0, item_import_prices_1.money)(finding.mrp), cost: (0, item_import_prices_1.money)(finding.cost) });
                    break;
                case 'PRICE_ABOVE_MRP':
                    add('ERROR', item_import_error_codes_1.ItemImportErrorCode.PRICE_ABOVE_MRP, item_import_columns_1.PRICE_KEYS.price(n, finding.slot), {
                        value: (0, item_import_prices_1.money)(finding.value),
                        mrp: (0, item_import_prices_1.money)(finding.mrp),
                    });
                    break;
                case 'PRICE_BELOW_COST':
                    add(finding.severity, item_import_error_codes_1.ItemImportErrorCode.PRICE_BELOW_COST, item_import_columns_1.PRICE_KEYS.price(n, finding.slot), {
                        value: (0, item_import_prices_1.money)(finding.value),
                        cost: (0, item_import_prices_1.money)(finding.cost),
                    });
                    break;
                case 'PRICE_BELOW_MIN':
                    add('ERROR', item_import_error_codes_1.ItemImportErrorCode.PRICE_BELOW_MIN, item_import_columns_1.PRICE_KEYS.price(n, finding.slot), {
                        value: (0, item_import_prices_1.money)(finding.value),
                        min: (0, item_import_prices_1.money)(finding.min),
                    });
                    break;
            }
        }
        const line = {
            ipm_uc_unit_id: unit.unitId,
            ipm_company_id: ctx.companyId,
            ipm_branch_id: null,
            ipm_godown_id: null,
            ipm_sl_no: prices.length + 1,
            ipm_profit_type: 'By User',
            ipm_round_off: 0.01,
            ipm_cost_price: (cost?.price ?? zero).toNumber(),
            ipm_cost_wot: (cost?.wot ?? zero).toNumber(),
            ipm_max_price: (mrp ?? zero).toNumber(),
            ipm_min_price: (min ?? zero).toNumber(),
            ipm_is_active: true,
        };
        for (const level of levels) {
            line[`ipm_sales_price_${level.slot}`] = (level.figure?.price ?? zero).toNumber();
            line[`ipm_price_${level.slot}_wot`] = (level.figure?.wot ?? zero).toNumber();
            line[`ipm_price_${level.slot}_markup_perc`] = (0, item_import_prices_1.markupOf)(level.figure?.price ?? zero, level.figure?.wot ?? zero, cost?.wot ?? zero).toNumber();
        }
        prices.push(line);
    }
    const reorders = [];
    const figure = (key) => numberCell(key, 3);
    const roMin = figure(item_import_columns_1.REORDER_KEYS.min);
    const roMax = figure(item_import_columns_1.REORDER_KEYS.max);
    const roLevel = figure(item_import_columns_1.REORDER_KEYS.level);
    const roQty = figure(item_import_columns_1.REORDER_KEYS.qty);
    const anyFigure = [item_import_columns_1.REORDER_KEYS.min, item_import_columns_1.REORDER_KEYS.max, item_import_columns_1.REORDER_KEYS.level, item_import_columns_1.REORDER_KEYS.qty].some(filledCell);
    if (anyFigure) {
        let godownId = null;
        const godown = lookup(item_import_columns_1.REORDER_KEYS.godown, ctx.masters.godowns, 'godowns');
        if (godown.kind === 'OK') {
            godownId = godown.entry.id;
        }
        else if (godown.kind === 'BLANK') {
            if (ctx.masters.godowns.length === 1) {
                godownId = ctx.masters.godowns[0].id;
                fill(item_import_columns_1.REORDER_KEYS.godown, ctx.masters.godowns[0].name, 'RULE');
            }
            else if (ctx.masters.godowns.length === 0) {
                add('ERROR', item_import_error_codes_1.ItemImportErrorCode.REORDER_NO_GODOWN, item_import_columns_1.REORDER_KEYS.godown);
            }
            else {
                add('ERROR', item_import_error_codes_1.ItemImportErrorCode.REORDER_GODOWN, item_import_columns_1.REORDER_KEYS.godown, { count: String(ctx.masters.godowns.length) });
            }
        }
        let type = 'Purchase';
        const typeRead = (0, import_cells_1.readText)(raw(item_import_columns_1.REORDER_KEYS.type));
        if (typeRead.kind === 'OK') {
            const word = item_import_columns_1.REORDER_TYPE_WORDS.find((w) => w.toLowerCase() === typeRead.value.toLowerCase());
            if (word) {
                type = word;
            }
            else {
                add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NOT_IN_LIST, item_import_columns_1.REORDER_KEYS.type, { value: typeRead.value, allowed: item_import_columns_1.REORDER_TYPE_WORDS.join(', ') });
            }
        }
        else {
            fill(item_import_columns_1.REORDER_KEYS.type, type, 'CARD');
        }
        const min = roMin ?? new client_1.Prisma.Decimal(0);
        const max = roMax ?? new client_1.Prisma.Decimal(0);
        const level = roLevel ?? new client_1.Prisma.Decimal(0);
        if (max.greaterThan(0) && min.greaterThan(max)) {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.REORDER_MIN_MAX, item_import_columns_1.REORDER_KEYS.min, { min: min.toString(), max: max.toString() });
        }
        else if (level.greaterThan(0) && (level.lessThan(min) || (max.greaterThan(0) && level.greaterThan(max)))) {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.REORDER_LEVEL, item_import_columns_1.REORDER_KEYS.level, { level: level.toString() });
        }
        const reorderUnitId = blockUnits.find((unit) => unit.n === 1)?.unitId ?? null;
        if (baseUnit && reorderUnitId) {
            reorders.push({
                ir_branch_id: ctx.branchId,
                ir_unit_id: reorderUnitId,
                ir_godown_id: godownId,
                ir_sl_no: 1,
                ir_min_level: min.toNumber(),
                ir_max_level: max.toNumber(),
                ir_reorder_level: level.toNumber(),
                ir_reorder_qty: (roQty ?? new client_1.Prisma.Decimal(0)).toNumber(),
                ir_reorder_type: type,
                ir_is_active: true,
            });
        }
    }
    const plain = {};
    const templateOr = (key) => {
        const own = ctx.defaults.byKey.get(key);
        if (own) {
            fill(key, own.display, 'DEFAULT');
            return own.value;
        }
        const card = (0, item_import_defaults_1.cardStartDisplay)(key);
        if (card)
            fill(key, card.display, 'CARD');
        return card?.value ?? null;
    };
    for (const key of [...item_import_columns_1.YESNO_ATTRIBUTES.map((c) => c.key), 'item_barcode_sticker', 'item_is_expiry_item']) {
        const read = (0, import_cells_1.readYesNo)(raw(key));
        if (read.kind === 'OK')
            plain[key] = read.value;
        else if (read.kind === 'INVALID')
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.YES_NO, key, { value: read.shown });
        else
            plain[key] = templateOr(key);
    }
    plain.item_incl_tax = ctx.defaults.byKey.get('item_incl_tax')?.value ?? item_import_defaults_1.CARD_START.item_incl_tax;
    for (const key of ['item_sort_order', 'item_expiry_days', 'item_intimate_before_days']) {
        const read = (0, import_cells_1.readInt)(raw(key));
        if (read.kind === 'OK')
            plain[key] = read.value;
        else if (read.kind === 'INVALID')
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NUMBER_INVALID, key, { value: read.shown });
        else
            plain[key] = templateOr(key);
    }
    for (const key of ['item_min_shelf_life_pct', 'item_shortage_pct']) {
        const read = (0, import_cells_1.readDecimal)(raw(key));
        if (read.kind === 'INVALID')
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NUMBER_INVALID, key, { value: read.shown });
        else if (read.kind === 'OK') {
            if (new client_1.Prisma.Decimal(read.value).greaterThan(100)) {
                add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NUMBER_RANGE, key, { min: '0', max: '100', value: (0, import_cells_1.cellShown)(raw(key)) });
            }
            else {
                plain[key] = new client_1.Prisma.Decimal(read.value).toNumber();
            }
        }
    }
    const packing = (0, import_cells_1.readDecimal)(raw('item_packing_charge'));
    if (packing.kind === 'INVALID')
        add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NUMBER_INVALID, 'item_packing_charge', { value: packing.shown });
    else if (packing.kind === 'OK')
        plain.item_packing_charge = new client_1.Prisma.Decimal(packing.value).toNumber();
    const word = (key, list, extra) => {
        const read = (0, import_cells_1.readText)(raw(key));
        if (read.kind !== 'OK')
            return undefined;
        const typed = read.value.toLowerCase().replace(/[\s_-]+/g, ' ');
        const hit = list.find((w) => w.word.toLowerCase().replace(/[\s_-]+/g, ' ') === typed) ?? extra(read.value);
        if (!hit) {
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.NOT_IN_LIST, key, { value: read.value, allowed: list.map((w) => w.word).join(', ') });
            return null;
        }
        return hit;
    };
    const itc = word('item_itc_class', item_import_columns_1.ITC_WORDS, (text) => item_import_columns_1.ITC_WORDS.find((w) => (w.value ?? 'ELIGIBLE') === text.trim().toUpperCase()));
    if (itc === undefined)
        plain.item_itc_class = templateOr('item_itc_class');
    else if (itc)
        plain.item_itc_class = itc.value;
    const food = word('item_food_type', item_import_columns_1.FOOD_TYPE_WORDS, (text) => item_import_columns_1.FOOD_TYPE_WORDS.find((w) => w.value === text.trim().toUpperCase()));
    if (food === undefined) {
        const own = ctx.defaults.byKey.get('item_food_type');
        if (own) {
            fill('item_food_type', own.display, 'DEFAULT');
            plain.item_food_type = own.value;
        }
    }
    else if (food)
        plain.item_food_type = food.value;
    plain.item_stock_policy = 'NORMAL';
    const text = (key, max) => {
        const read = (0, import_cells_1.readText)(raw(key));
        if (read.kind !== 'OK')
            return;
        if (read.value.length > max)
            add('ERROR', item_import_error_codes_1.ItemImportErrorCode.TOO_LONG, key, { max: String(max) });
        else
            plain[key] = read.value;
    };
    text('item_name_ta', 200);
    text('item_alias', 200);
    text('item_notes', 250);
    text('item_label_note', 500);
    if (!group || !brand || !tax || !hsn || !baseUnit) {
        return outcome(null);
    }
    const dto = {
        item_company_id: ctx.companyId,
        item_branch_id: null,
        item_name_en: name,
        ...(itemCode ? { item_code: itemCode } : {}),
        ...(itemSku ? { item_sku: itemSku } : {}),
        item_group_id: group.id,
        item_brand_id: brand.id,
        item_category_id: category?.id ?? null,
        item_section_id: section?.id ?? null,
        item_supplier_id: supplier?.id ?? null,
        item_default_tax_id: tax.id,
        item_hsn_code: hsn,
        item_track_preset_id: presetId,
        item_base_unit_id: baseUnit.id,
        ...plain,
        item_default_barcode: mainBarcode ?? eanCodes[0]?.ean_code ?? null,
        unit_conversions: unitConversions,
        prices,
        ean_codes: eanCodes,
        reorders,
    };
    return outcome(dto);
}
function applyDtoRefusal(outcome, details, specs) {
    (0, import_problems_1.applyDtoRefusal)(outcome, details, specs, item_import_error_codes_1.ItemImportErrorCode.VALUE_INVALID);
}
//# sourceMappingURL=item-import.rows.js.map