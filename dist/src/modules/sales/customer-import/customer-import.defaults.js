"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lookupKey = exports.stateDisplay = exports.CUSTOMER_DEFAULTS_SETTING_KEY = void 0;
exports.templateOf = templateOf;
exports.resolveDefaults = resolveDefaults;
exports.templateBranchId = templateBranchId;
exports.templateHeaderOf = templateHeaderOf;
exports.defaultsList = defaultsList;
const import_defaults_1 = require("../../../common/master-import/import-defaults");
Object.defineProperty(exports, "stateDisplay", { enumerable: true, get: function () { return import_defaults_1.stateDisplay; } });
const party_name_offer_1 = require("../../../common/party/party-name-offer");
exports.CUSTOMER_DEFAULTS_SETTING_KEY = 'masters.customer_form_defaults';
const TEMPLATE_KEYS = [
    { key: 'cusGroupId', kind: 'GROUP', header: 'Customer type' },
    { key: 'cusAreaId', kind: 'AREA', header: 'Area' },
    { key: 'cusPriceLevelId', kind: 'PRICE_LEVEL', header: 'Price level' },
    { key: 'cusIsActive', kind: 'YESNO', header: 'Active' },
    { key: 'cusAddr1', kind: 'TEXT', header: 'Address 1' },
    { key: 'cusAddr2', kind: 'TEXT', header: 'Address 2' },
    { key: 'cusAddr3', kind: 'TEXT', header: 'Address 3' },
    { key: 'cusCity', kind: 'TEXT', header: 'City' },
    { key: 'cusDistrict', kind: 'TEXT', header: 'District' },
    { key: 'cusStateCode', kind: 'STATE', header: 'State' },
    { key: 'cusPin', kind: 'DIGITS', header: 'PIN' },
    { key: 'cusCountry', kind: 'TEXT', header: 'Country' },
    { key: 'cusCreditAllowed', kind: 'YESNO', header: 'Credit allowed' },
    { key: 'cusCreditDays', kind: 'INT', header: 'Credit days' },
    { key: 'cusCreditBillLimit', kind: 'INT', header: 'Credit bill limit' },
    { key: 'cusCreditAmtLimit', kind: 'DECIMAL', header: 'Credit amount limit' },
    { key: 'cusDebitGraceDays', kind: 'INT', header: 'Grace days' },
    { key: 'cusAllowDiscount', kind: 'YESNO', header: 'Allow discount' },
    { key: 'cusAllowLoyalty', kind: 'YESNO', header: 'Allow loyalty' },
    { key: 'cusAllowPromotion', kind: 'YESNO', header: 'Allow promotion' },
    { key: 'cusEnableSms', kind: 'YESNO', header: 'Enable SMS' },
    { key: 'cusOverdueSms', kind: 'YESNO', header: 'Overdue SMS' },
    { key: 'cusOverdueBilling', kind: 'YESNO', header: 'Overdue billing' },
    { key: 'cusTcsApplicable', kind: 'YESNO', header: 'TCS applicable' },
    { key: 'cusItcollExempted', kind: 'YESNO', header: 'IT coll. exempted' },
    { key: 'cusFreightCharge', kind: 'YESNO', header: 'Freight charge' },
    { key: 'cusLoadingCharge', kind: 'YESNO', header: 'Loading charge' },
    { key: 'cusUnloadingCharge', kind: 'YESNO', header: 'Unloading charge' },
    { key: 'cusTransportName', kind: 'TEXT', header: 'Transport name' },
    { key: 'cusLandmark', kind: 'TEXT', header: 'Landmark' },
    { key: 'cusDistanceKm', kind: 'INT', header: 'Distance (km)' },
    { key: 'cusCollectionDays', kind: 'INT_LIST', header: 'Collection days' },
    { key: 'cusRegionName', kind: 'TEXT', header: 'Regional Name' },
    { key: 'cusRegionAddr1', kind: 'TEXT', header: 'Regional Address 1' },
    { key: 'cusRegionAddr2', kind: 'TEXT', header: 'Regional Address 2' },
    { key: 'cusRegionAddr3', kind: 'TEXT', header: 'Regional Address 3' },
    { key: 'cusRegionCity', kind: 'TEXT', header: 'Regional City' },
    { key: 'cusRegionDistrict', kind: 'TEXT', header: 'Regional District' },
    { key: 'cusRegionStateName', kind: 'TEXT', header: 'Regional State' },
    { key: 'cusRegionCountry', kind: 'TEXT', header: 'Regional Country' },
];
const CARD_DEFAULTS = {
    cusIsActive: true,
    cusCountry: 'India',
    cusCreditAllowed: false,
    cusCreditDays: 0,
    cusCreditBillLimit: 0,
    cusCreditAmtLimit: '0.00',
    cusDebitGraceDays: 0,
    cusAllowDiscount: false,
    cusAllowLoyalty: false,
    cusAllowPromotion: false,
    cusEnableSms: false,
    cusOverdueSms: false,
    cusOverdueBilling: false,
    cusTcsApplicable: false,
    cusItcollExempted: false,
    cusFreightCharge: false,
    cusLoadingCharge: false,
    cusUnloadingCharge: false,
};
function templateOf(items) {
    return (0, import_defaults_1.readFormDefaults)(items, exports.CUSTOMER_DEFAULTS_SETTING_KEY);
}
function resolveDefaults(input) {
    const { json, source, masters } = input;
    const byKey = new Map();
    const gone = [];
    const put = (key, value, display, from, extra = {}) => byKey.set(key, { key, value, display, source: from, ...extra });
    for (const spec of TEMPLATE_KEYS) {
        const raw = json ? json[spec.key] : undefined;
        const blank = raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');
        if (!blank) {
            switch (spec.kind) {
                case 'AREA': {
                    const area = masters.areas.find((entry) => entry.id === String(raw));
                    if (area) {
                        put(spec.key, area.id, area.name, source);
                    }
                    else {
                        gone.push(spec.key);
                    }
                    break;
                }
                case 'GROUP': {
                    const group = masters.groups.find((entry) => entry.id === String(raw));
                    if (group) {
                        put(spec.key, group.id, group.name, source);
                    }
                    else {
                        gone.push(spec.key);
                    }
                    break;
                }
                case 'PRICE_LEVEL': {
                    const level = masters.priceLevels.find((entry) => String(entry.id) === String(raw).trim());
                    if (level) {
                        put(spec.key, level.id, level.name, source);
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
                case 'YESNO':
                case 'INT':
                case 'DECIMAL':
                case 'DIGITS':
                case 'TEXT':
                case 'INT_LIST': {
                    const plain = (0, import_defaults_1.readPlainDefault)(spec.kind, raw);
                    if (plain !== null) {
                        put(spec.key, plain.value, plain.display, source);
                    }
                    break;
                }
            }
        }
        if (!byKey.has(spec.key) && spec.key in CARD_DEFAULTS) {
            const value = CARD_DEFAULTS[spec.key];
            put(spec.key, value, (0, import_defaults_1.cardDefaultDisplay)(value), 'CARD');
        }
    }
    const templateBranch = json && typeof json.cusBranchId === 'string' ? json.cusBranchId : null;
    const branchId = templateBranch && input.branchLive ? templateBranch : null;
    const branchName = branchId && json && typeof json.cusBranchName === 'string' ? json.cusBranchName.trim() || null : null;
    return { byKey, gone, companyId: input.companyId, branchId, branchName, branchSource: source };
}
function templateBranchId(json) {
    return (0, import_defaults_1.templateBranchIdOf)(json, 'cusBranchId');
}
function templateHeaderOf(key) {
    return TEMPLATE_KEYS.find((spec) => spec.key === key)?.header ?? key;
}
function defaultsList(defaults, headers) {
    return (0, import_defaults_1.defaultsListOf)({
        byKey: defaults.byKey,
        headers,
        templateKeys: TEMPLATE_KEYS,
        nameKey: 'cusName',
        branch: { key: 'cusBranchId', id: defaults.branchId, name: defaults.branchName, source: defaults.branchSource },
    });
}
exports.lookupKey = party_name_offer_1.nameKey;
//# sourceMappingURL=customer-import.defaults.js.map