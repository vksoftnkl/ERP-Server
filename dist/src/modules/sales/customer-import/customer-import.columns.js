"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.regionalHeader = exports.CUSTOMER_GRID_LEAD = exports.CUSTOMER_LOYALTY_COLUMNS = exports.LOYALTY_CARD_MAX = exports.LOYALTY_CARD_KEY = exports.LOYALTY_EXPIRY_KEY = exports.LOYALTY_POINTS_KEY = exports.CUSTOMER_REGIONAL_COLUMNS = exports.CUSTOMER_BASE_COLUMNS = void 0;
exports.isRegionalKey = isRegionalKey;
exports.isLoyaltyKey = isLoyaltyKey;
exports.customerColumns = customerColumns;
exports.gridColumns = gridColumns;
const import_columns_1 = require("../../../common/master-import/import-columns");
Object.defineProperty(exports, "regionalHeader", { enumerable: true, get: function () { return import_columns_1.regionalHeader; } });
exports.CUSTOMER_BASE_COLUMNS = [
    { key: 'cusName', header: 'Customer name', kind: 'TEXT', maxLength: 200, always: true, required: true },
    { key: 'cusGstNo', header: 'GSTIN', kind: 'UPPER', maxLength: 15, always: true },
    { key: 'cusShort', header: 'Short name', kind: 'TEXT', maxLength: 50 },
    { key: 'cusGroupId', header: 'Customer type', kind: 'LOOKUP', always: true, required: true },
    { key: 'cusAreaId', header: 'Area', kind: 'LOOKUP', always: true, required: true },
    { key: 'cusGstType', header: 'GST type', kind: 'LOOKUP' },
    { key: 'cusPriceLevelId', header: 'Price level', kind: 'LOOKUP', always: true, required: true },
    { key: 'cusPanNo', header: 'PAN', kind: 'UPPER', maxLength: 10 },
    { key: 'cusIsActive', header: 'Active', kind: 'YESNO' },
    { key: 'cusAddr1', header: 'Address 1', kind: 'TEXT', maxLength: 200 },
    { key: 'cusAddr2', header: 'Address 2', kind: 'TEXT', maxLength: 200 },
    { key: 'cusAddr3', header: 'Address 3', kind: 'TEXT', maxLength: 200 },
    { key: 'cusCity', header: 'City', kind: 'TEXT', maxLength: 100 },
    { key: 'cusDistrict', header: 'District', kind: 'TEXT', maxLength: 100 },
    { key: 'cusStateCode', header: 'State', kind: 'LOOKUP', always: true, required: true },
    { key: 'cusPin', header: 'PIN', kind: 'DIGITS', exactLength: 6 },
    { key: 'cusCountry', header: 'Country', kind: 'TEXT', maxLength: 60 },
    { key: 'cusTel', header: 'Telephone', kind: 'DIGITS', maxLength: 20 },
    { key: 'cusPhone1', header: 'Mobile', kind: 'DIGITS', maxLength: 20 },
    { key: 'cusPhone2', header: 'Phone 2', kind: 'DIGITS', maxLength: 20 },
    { key: 'cusWhatsappNo', header: 'WhatsApp', kind: 'DIGITS', maxLength: 20 },
    { key: 'cusEmail', header: 'Email', kind: 'TEXT', maxLength: 120 },
    { key: 'cusAadharNo', header: 'Aadhaar', kind: 'DIGITS', exactLength: 12 },
    { key: 'cusCreditAllowed', header: 'Credit allowed', kind: 'YESNO' },
    { key: 'cusCreditDays', header: 'Credit days', kind: 'INT' },
    { key: 'cusCreditBillLimit', header: 'Credit bill limit', kind: 'INT' },
    { key: 'cusCreditAmtLimit', header: 'Credit amount limit', kind: 'DECIMAL' },
    { key: 'cusDebitGraceDays', header: 'Grace days', kind: 'INT' },
    { key: 'cusAllowDiscount', header: 'Allow discount', kind: 'YESNO' },
    { key: 'cusAllowLoyalty', header: 'Allow loyalty', kind: 'YESNO' },
    { key: 'cusAllowPromotion', header: 'Allow promotion', kind: 'YESNO' },
    { key: 'cusEnableSms', header: 'Enable SMS', kind: 'YESNO' },
    { key: 'cusOverdueSms', header: 'Overdue SMS', kind: 'YESNO' },
    { key: 'cusOverdueBilling', header: 'Overdue billing', kind: 'YESNO' },
    { key: 'cusTcsApplicable', header: 'TCS applicable', kind: 'YESNO' },
    { key: 'cusItcollExempted', header: 'IT coll. exempted', kind: 'YESNO' },
    { key: 'cusFreightCharge', header: 'Freight charge', kind: 'YESNO' },
    { key: 'cusLoadingCharge', header: 'Loading charge', kind: 'YESNO' },
    { key: 'cusUnloadingCharge', header: 'Unloading charge', kind: 'YESNO' },
    { key: 'cusContactPerson', header: 'Contact person', kind: 'TEXT', maxLength: 150 },
    { key: 'cusTransportName', header: 'Transport name', kind: 'TEXT', maxLength: 200 },
    { key: 'cusLandmark', header: 'Landmark', kind: 'TEXT', maxLength: 200 },
    { key: 'cusDistanceKm', header: 'Distance (km)', kind: 'INT' },
    { key: 'cusBirthDate', header: 'Birth date', kind: 'DATE' },
    { key: 'cusMarriageDate', header: 'Marriage date', kind: 'DATE' },
    { key: 'cusNotes', header: 'Notes', kind: 'TEXT', maxLength: 250 },
];
exports.CUSTOMER_REGIONAL_COLUMNS = [
    { key: 'cusRegionName', header: 'Regional Name', kind: 'TEXT', maxLength: 200 },
    { key: 'cusRegionAddr1', header: 'Address 1', kind: 'TEXT', maxLength: 200 },
    { key: 'cusRegionAddr2', header: 'Address 2', kind: 'TEXT', maxLength: 200 },
    { key: 'cusRegionAddr3', header: 'Address 3', kind: 'TEXT', maxLength: 200 },
    { key: 'cusRegionCity', header: 'City', kind: 'TEXT', maxLength: 100 },
    { key: 'cusRegionDistrict', header: 'District', kind: 'TEXT', maxLength: 100 },
    { key: 'cusRegionStateName', header: 'State', kind: 'TEXT', maxLength: 100 },
    { key: 'cusRegionCountry', header: 'Country', kind: 'TEXT', maxLength: 60 },
];
const REGIONAL_KEYS = new Set(exports.CUSTOMER_REGIONAL_COLUMNS.map((column) => column.key));
function isRegionalKey(key) {
    return REGIONAL_KEYS.has(key);
}
exports.LOYALTY_POINTS_KEY = 'loyaltyPoints';
exports.LOYALTY_EXPIRY_KEY = 'loyaltyExpiresOn';
exports.LOYALTY_CARD_KEY = 'loyaltyCardNo';
exports.LOYALTY_CARD_MAX = 30;
exports.CUSTOMER_LOYALTY_COLUMNS = [
    {
        key: exports.LOYALTY_POINTS_KEY,
        header: 'Opening points',
        aliases: ['Loyalty points', 'Opening loyalty points'],
        kind: 'DECIMAL',
        always: false,
        mustType: false,
        required: false,
        hidden: false,
    },
    {
        key: exports.LOYALTY_EXPIRY_KEY,
        header: 'Points expire on',
        aliases: ['Points expiry', 'Points expiry date'],
        kind: 'DATE',
        always: false,
        mustType: false,
        required: false,
        hidden: false,
    },
    {
        key: exports.LOYALTY_CARD_KEY,
        header: 'Loyalty card no',
        aliases: ['Loyalty card', 'Loyalty card number', 'Card no'],
        kind: 'TEXT',
        maxLength: exports.LOYALTY_CARD_MAX,
        always: false,
        mustType: false,
        required: false,
        hidden: false,
    },
];
const LOYALTY_KEYS = new Set(exports.CUSTOMER_LOYALTY_COLUMNS.map((spec) => spec.key));
function isLoyaltyKey(key) {
    return LOYALTY_KEYS.has(key);
}
const BASE_BY_KEY = new Map(exports.CUSTOMER_BASE_COLUMNS.map((column) => [column.key, column]));
exports.CUSTOMER_GRID_LEAD = [
    'cusName',
    'cusPhone1',
    'cusGstNo',
    'cusGstType',
    'cusStateCode',
    'cusAreaId',
    'cusGroupId',
    'cusPriceLevelId',
];
function customerColumns(formFields) {
    const out = [];
    const seen = new Set();
    const add = (base, field) => {
        if (seen.has(base.key)) {
            return;
        }
        seen.add(base.key);
        const hiddenOnCard = field !== null && (!field.sectionVisible || !field.fieldVisible);
        const label = field?.secondaryText?.trim() || base.header;
        const header = hiddenOnCard && base.always ? `${label} (optional)` : label;
        const aliases = [base.header, field?.guiName ?? '', field?.secondaryText ?? '', base.key].filter((alias) => alias.trim() !== '');
        out.push({
            key: base.key,
            header,
            aliases,
            kind: base.kind,
            maxLength: base.maxLength,
            exactLength: base.exactLength,
            always: base.always === true,
            mustType: base.key === 'cusName',
            required: base.required === true,
            hidden: hiddenOnCard && base.always !== true,
        });
    };
    add(BASE_BY_KEY.get('cusName'), null);
    for (const field of formFields) {
        const base = BASE_BY_KEY.get(field.fieldName);
        if (base) {
            add(base, field);
        }
    }
    for (const base of exports.CUSTOMER_BASE_COLUMNS) {
        add(base, null);
    }
    const loyalty = exports.CUSTOMER_LOYALTY_COLUMNS.map((spec) => ({ ...spec, aliases: [...spec.aliases] }));
    const taken = (0, import_columns_1.takenHeaderKeys)([...out, ...loyalty]);
    const fieldOf = new Map(formFields.map((field) => [field.fieldName, field]));
    for (const base of exports.CUSTOMER_REGIONAL_COLUMNS) {
        const field = fieldOf.get(base.key) ?? null;
        const hiddenOnCard = field !== null && (!field.sectionVisible || !field.fieldVisible);
        const label = field?.secondaryText?.trim() || field?.guiName?.trim() || base.header;
        const names = [label, field?.guiName ?? '', field?.secondaryText ?? '', base.header, `Regional ${base.header}`]
            .map((name) => name.trim())
            .filter((name) => name !== '')
            .map((name) => (0, import_columns_1.regionalHeader)(name, taken));
        out.push({
            key: base.key,
            header: (0, import_columns_1.regionalHeader)(label, taken),
            aliases: [...new Set([...names, base.key])],
            kind: base.kind,
            maxLength: base.maxLength,
            always: false,
            mustType: false,
            required: false,
            hidden: hiddenOnCard,
        });
    }
    out.push(...loyalty);
    return out;
}
function gridColumns(specs, inFile) {
    return (0, import_columns_1.gridColumnsOf)(specs, inFile, exports.CUSTOMER_GRID_LEAD, 'cusName');
}
//# sourceMappingURL=customer-import.columns.js.map