"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stateDisplay = exports.TEMPLATE_KEYS = exports.MSME_ACTIVITIES = exports.MSME_CATEGORIES = exports.PURCHASE_TYPES = exports.SUPPLIER_DEFAULTS_SETTING_KEY = void 0;
exports.templateOf = templateOf;
exports.codedEntry = codedEntry;
exports.resolveDefaults = resolveDefaults;
exports.templateBranchId = templateBranchId;
exports.templateHeaderOf = templateHeaderOf;
exports.defaultsList = defaultsList;
const import_defaults_1 = require("../../../common/master-import/import-defaults");
Object.defineProperty(exports, "stateDisplay", { enumerable: true, get: function () { return import_defaults_1.stateDisplay; } });
exports.SUPPLIER_DEFAULTS_SETTING_KEY = 'masters.supplier_form_defaults';
exports.PURCHASE_TYPES = [
    { code: 'LOCAL', word: 'Local' },
    { code: 'IMPORT', word: 'Import' },
];
exports.MSME_CATEGORIES = [
    { code: 'MICRO', word: 'Micro' },
    { code: 'SMALL', word: 'Small' },
    { code: 'MEDIUM', word: 'Medium' },
    { code: 'NONE', word: 'Not MSME', aliases: ['None', 'No'] },
];
exports.MSME_ACTIVITIES = [
    { code: 'MANUFACTURER', word: 'Manufacturer' },
    { code: 'SERVICE', word: 'Service', aliases: ['Service provider'] },
    { code: 'TRADER', word: 'Trader' },
];
exports.TEMPLATE_KEYS = [
    { key: 'supGroupId', kind: 'GROUP', header: 'Supplier group' },
    { key: 'supPurchaseType', kind: 'PURCHASE_TYPE', header: 'Purchase type' },
    { key: 'supIsActive', kind: 'YESNO', header: 'Active' },
    { key: 'supAddr1', kind: 'TEXT', header: 'Address 1' },
    { key: 'supAddr2', kind: 'TEXT', header: 'Address 2' },
    { key: 'supAddr3', kind: 'TEXT', header: 'Address 3' },
    { key: 'supCity', kind: 'TEXT', header: 'City' },
    { key: 'supDistrict', kind: 'TEXT', header: 'District' },
    { key: 'supStateCode', kind: 'STATE', header: 'State' },
    { key: 'supPincode', kind: 'DIGITS', header: 'PIN' },
    { key: 'supCountry', kind: 'TEXT', header: 'Country' },
    { key: 'supCreditDays', kind: 'INT', header: 'Credit days' },
    { key: 'supCashDiscPerc', kind: 'DECIMAL', header: 'Cash disc %' },
    { key: 'supCollectionDays', kind: 'INT_LIST', header: 'Collection days' },
    { key: 'supMsmeCategory', kind: 'MSME_CATEGORY', header: 'MSME category' },
    { key: 'supMsmeActivity', kind: 'MSME_ACTIVITY', header: 'MSME activity' },
    { key: 'supMsmeAgreement', kind: 'YESNO', header: 'Written agreement' },
    { key: 'supMsmeAgreedDays', kind: 'INT', header: 'Agreed days' },
    { key: 'supShowNotesOnEntry', kind: 'YESNO', header: 'Show notes on entry' },
    { key: 'supIsImport', kind: 'YESNO', header: 'Import / overseas' },
    { key: 'supRegionCity', kind: 'TEXT', header: 'Regional City' },
    { key: 'supRegionDistrict', kind: 'TEXT', header: 'Regional District' },
    { key: 'supRegionStateName', kind: 'TEXT', header: 'Regional State' },
    { key: 'supRegionCountry', kind: 'TEXT', header: 'Regional Country' },
];
const CARD_DEFAULTS = {
    supPurchaseType: 'LOCAL',
    supIsActive: true,
    supCountry: 'India',
    supCreditDays: 0,
    supCashDiscPerc: '0.00',
    supMsmeAgreement: false,
    supShowNotesOnEntry: false,
    supIsImport: false,
};
function templateOf(items) {
    return (0, import_defaults_1.readFormDefaults)(items, exports.SUPPLIER_DEFAULTS_SETTING_KEY);
}
function codedEntry(value, list) {
    const key = value.trim().replace(/\s+/g, ' ').toLowerCase();
    return (list.find((entry) => entry.code.toLowerCase() === key ||
        entry.word.toLowerCase() === key ||
        (entry.aliases ?? []).some((alias) => alias.toLowerCase() === key)) ?? null);
}
function resolveDefaults(input) {
    const { json, source, masters } = input;
    const byKey = new Map();
    const gone = [];
    const put = (key, value, display, from, extra = {}) => byKey.set(key, { key, value, display, source: from, ...extra });
    for (const spec of exports.TEMPLATE_KEYS) {
        const raw = json ? json[spec.key] : undefined;
        if (!(0, import_defaults_1.isBlankDefault)(raw)) {
            switch (spec.kind) {
                case 'GROUP': {
                    const group = masters.groups.find((entry) => entry.id === String(raw).trim());
                    if (group) {
                        put(spec.key, group.id, group.name, source);
                    }
                    else {
                        gone.push(spec.key);
                    }
                    break;
                }
                case 'STATE': {
                    const code = String(raw).trim().padStart(2, '0');
                    const state = masters.states.find((entry) => entry.code === code);
                    if (state) {
                        put(spec.key, state.code, (0, import_defaults_1.stateDisplay)(state.code, state.name), source, { stateName: state.name });
                    }
                    else {
                        gone.push(spec.key);
                    }
                    break;
                }
                case 'PURCHASE_TYPE':
                case 'MSME_CATEGORY':
                case 'MSME_ACTIVITY': {
                    const list = spec.kind === 'PURCHASE_TYPE' ? exports.PURCHASE_TYPES : spec.kind === 'MSME_CATEGORY' ? exports.MSME_CATEGORIES : exports.MSME_ACTIVITIES;
                    const entry = typeof raw === 'string' ? codedEntry(raw, list) : null;
                    if (entry) {
                        put(spec.key, entry.code, entry.word, source);
                    }
                    else {
                        gone.push(spec.key);
                    }
                    break;
                }
                case 'YESNO':
                case 'INT':
                case 'DECIMAL':
                case 'DIGITS':
                case 'TEXT':
                case 'INT_LIST': {
                    const plain = (0, import_defaults_1.readPlainDefault)(spec.kind, raw);
                    if (plain !== null && !(spec.key === 'supMsmeAgreedDays' && plain.value === 0)) {
                        put(spec.key, plain.value, plain.display, source);
                    }
                    break;
                }
            }
        }
        if (!byKey.has(spec.key) && spec.key in CARD_DEFAULTS) {
            const value = CARD_DEFAULTS[spec.key];
            const word = spec.kind === 'PURCHASE_TYPE' ? codedEntry(String(value), exports.PURCHASE_TYPES)?.word : undefined;
            put(spec.key, value, word ?? (0, import_defaults_1.cardDefaultDisplay)(value), 'CARD');
        }
    }
    return {
        byKey,
        gone,
        companyId: input.companyId,
        branchId: input.branch?.id ?? null,
        branchName: input.branch?.name ?? null,
        branchSource: source,
    };
}
function templateBranchId(json) {
    return (0, import_defaults_1.templateBranchIdOf)(json, 'supBranchId');
}
function templateHeaderOf(key) {
    return exports.TEMPLATE_KEYS.find((spec) => spec.key === key)?.header ?? key;
}
function defaultsList(defaults, headers) {
    return (0, import_defaults_1.defaultsListOf)({
        byKey: defaults.byKey,
        headers,
        templateKeys: exports.TEMPLATE_KEYS,
        nameKey: 'supName',
        branch: { key: 'supBranchId', id: defaults.branchId, name: defaults.branchName, source: defaults.branchSource },
    });
}
//# sourceMappingURL=supplier-import.defaults.js.map