"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.readFormDefaults = readFormDefaults;
exports.isBlankDefault = isBlankDefault;
exports.readPlainDefault = readPlainDefault;
exports.cardDefaultDisplay = cardDefaultDisplay;
exports.stateDisplay = stateDisplay;
exports.templateBranchIdOf = templateBranchIdOf;
exports.defaultsListOf = defaultsListOf;
const common_1 = require("@nestjs/common");
const import_cells_1 = require("./import-cells");
const logger = new common_1.Logger('MasterImportDefaults');
function readFormDefaults(items, settingKey) {
    const item = items.find((entry) => entry.asdKey === settingKey);
    const source = item?.override?.asvScope === 'BRANCH' ? 'BRANCH' : 'COMPANY';
    const raw = item?.value;
    if (raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '')) {
        return { json: null, source };
    }
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return { json: parsed, source };
        }
    }
    catch {
    }
    logger.warn(`${settingKey} is not a JSON object; the import uses no template`);
    return { json: null, source };
}
function isBlankDefault(raw) {
    return raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');
}
function asRaw(value) {
    if (value === null || value === undefined) {
        return null;
    }
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return value;
    }
    return null;
}
function okValue(result) {
    return result.kind === 'OK' ? result.value : null;
}
function readPlainDefault(kind, raw) {
    switch (kind) {
        case 'YESNO': {
            const value = okValue((0, import_cells_1.readYesNo)(asRaw(raw)));
            return value === null ? null : { value, display: value ? 'Yes' : 'No' };
        }
        case 'INT': {
            const value = okValue((0, import_cells_1.readInt)(asRaw(raw)));
            return value === null ? null : { value, display: String(value) };
        }
        case 'DECIMAL': {
            const value = okValue((0, import_cells_1.readDecimal)(asRaw(raw)));
            return value === null ? null : { value, display: value };
        }
        case 'DIGITS': {
            const value = okValue((0, import_cells_1.readDigits)(asRaw(raw)));
            return value === null ? null : { value, display: value };
        }
        case 'TEXT': {
            const value = okValue((0, import_cells_1.readText)(asRaw(raw)));
            return value === null ? null : { value, display: value };
        }
        case 'INT_LIST':
            return Array.isArray(raw) && raw.every((n) => Number.isInteger(n) && n >= 0)
                ? { value: raw, display: raw.join(', ') }
                : null;
    }
}
function cardDefaultDisplay(value) {
    return typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value);
}
function stateDisplay(code, name) {
    return `${code} · ${name}`;
}
function templateBranchIdOf(json, branchKey) {
    const raw = json ? json[branchKey] : undefined;
    const id = typeof raw === 'string' ? raw.trim() : '';
    return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}
function defaultsListOf(input) {
    const out = [];
    const seen = new Set();
    const push = (key, header) => {
        if (seen.has(key) || key === input.nameKey) {
            return;
        }
        seen.add(key);
        const entry = input.byKey.get(key);
        out.push({
            key,
            header,
            value: entry ? (Array.isArray(entry.value) ? entry.value.join(',') : entry.value) : null,
            display: entry?.display ?? '',
            source: entry?.source ?? null,
        });
    };
    for (const [key, header] of input.headers) {
        push(key, header);
    }
    for (const spec of input.templateKeys) {
        push(spec.key, spec.header);
    }
    out.push({
        key: input.branch.key,
        header: 'Branch',
        value: input.branch.id,
        display: input.branch.name ?? '',
        source: input.branch.id ? input.branch.source : null,
    });
    return out;
}
//# sourceMappingURL=import-defaults.js.map