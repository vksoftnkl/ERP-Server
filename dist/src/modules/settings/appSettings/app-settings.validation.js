"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isShiftStartKey = exports.SHIFT_START_KEYS = exports.SHIFT2_START_KEY = exports.SHIFT1_START_KEY = exports.GRN_UNKNOWN_SUPPLIER_SETTING_KEY = exports.EMPTY_BAG_ITEM_SETTING_KEY = exports.BULK_GODOWN_SETTING_KEY = exports.LABEL_COST_CODE_KEY = void 0;
exports.isCastableToDataType = isCastableToDataType;
exports.validateSettingValue = validateSettingValue;
exports.toAllowedValues = toAllowedValues;
exports.isScopeWithinMax = isScopeWithinMax;
exports.normalizeKeyedValue = normalizeKeyedValue;
exports.shiftTimeErrors = shiftTimeErrors;
exports.shiftOrderOk = shiftOrderOk;
exports.keyRuleErrors = keyRuleErrors;
const DtoTransforms_1 = require("../../../common/dto/DtoTransforms");
const app_settings_api_types_1 = require("./types/app-settings-api.types");
const app_settings_error_codes_1 = require("./types/app-settings-error-codes");
const BOOL_LITERALS = new Set([
    'true',
    'false',
    't',
    'f',
    'yes',
    'no',
    'y',
    'n',
    'on',
    'off',
    '1',
    '0',
]);
const INT_PATTERN = /^[+-]?\d+$/;
const DECIMAL_PATTERN = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
function isCastableToDataType(value, dataType) {
    switch (dataType) {
        case app_settings_api_types_1.AppSettingDataType.BOOL:
            return BOOL_LITERALS.has(value.trim().toLowerCase());
        case app_settings_api_types_1.AppSettingDataType.INT:
            return INT_PATTERN.test(value.trim());
        case app_settings_api_types_1.AppSettingDataType.DECIMAL:
            return DECIMAL_PATTERN.test(value.trim()) && Number.isFinite(Number(value.trim()));
        case app_settings_api_types_1.AppSettingDataType.UUID:
            return DtoTransforms_1.UUID_PATTERN.test(value.trim());
        case app_settings_api_types_1.AppSettingDataType.DATE:
            return DATE_PATTERN.test(value.trim()) && !Number.isNaN(Date.parse(value.trim()));
        case app_settings_api_types_1.AppSettingDataType.JSON:
            try {
                JSON.parse(value);
                return true;
            }
            catch {
                return false;
            }
        case app_settings_api_types_1.AppSettingDataType.TEXT:
        default:
            return true;
    }
}
function validateSettingValue(value, rules, field) {
    if (value === null || value === undefined) {
        return [];
    }
    if (!isCastableToDataType(value, rules.asdDataType)) {
        return [
            {
                field,
                code: app_settings_error_codes_1.AppSettingsErrorCode.VALUE_WRONG_TYPE,
                message: `"${value}" is not a valid ${rules.asdDataType} for setting "${rules.asdKey}"`,
            },
        ];
    }
    const details = [];
    if (rules.asdAllowedValues && !rules.asdAllowedValues.includes(value)) {
        details.push({
            field,
            code: app_settings_error_codes_1.AppSettingsErrorCode.VALUE_NOT_ALLOWED,
            message: `"${value}" is not one of the allowed values for setting "${rules.asdKey}" ` +
                `(${rules.asdAllowedValues.join(', ')})`,
        });
    }
    if (rules.asdDataType === app_settings_api_types_1.AppSettingDataType.INT ||
        rules.asdDataType === app_settings_api_types_1.AppSettingDataType.DECIMAL) {
        const numeric = Number(value.trim());
        if (rules.asdMinValue !== null && numeric < rules.asdMinValue) {
            details.push({
                field,
                code: app_settings_error_codes_1.AppSettingsErrorCode.VALUE_BELOW_MIN,
                message: `${numeric} is below the minimum ${rules.asdMinValue} for setting "${rules.asdKey}"`,
            });
        }
        if (rules.asdMaxValue !== null && numeric > rules.asdMaxValue) {
            details.push({
                field,
                code: app_settings_error_codes_1.AppSettingsErrorCode.VALUE_ABOVE_MAX,
                message: `${numeric} is above the maximum ${rules.asdMaxValue} for setting "${rules.asdKey}"`,
            });
        }
    }
    return details;
}
function toAllowedValues(raw) {
    if (!Array.isArray(raw)) {
        return null;
    }
    const values = raw.filter((value) => typeof value === 'string');
    return values.length > 0 ? values : null;
}
function isScopeWithinMax(scope, maxScope) {
    return app_settings_api_types_1.APP_SETTING_SCOPE_RANK[scope] <= app_settings_api_types_1.APP_SETTING_SCOPE_RANK[maxScope];
}
exports.LABEL_COST_CODE_KEY = 'inventory.label_cost_code';
exports.BULK_GODOWN_SETTING_KEY = 'inventory.bulk_godown';
exports.EMPTY_BAG_ITEM_SETTING_KEY = 'inventory.empty_bag_item';
var purchase_unknown_supplier_1 = require("../../purchase/common/purchase-unknown-supplier");
Object.defineProperty(exports, "GRN_UNKNOWN_SUPPLIER_SETTING_KEY", { enumerable: true, get: function () { return purchase_unknown_supplier_1.GRN_UNKNOWN_SUPPLIER_KEY; } });
exports.SHIFT1_START_KEY = 'meatshop.shift1_start';
exports.SHIFT2_START_KEY = 'meatshop.shift2_start';
exports.SHIFT_START_KEYS = [exports.SHIFT1_START_KEY, exports.SHIFT2_START_KEY];
const isShiftStartKey = (key) => exports.SHIFT_START_KEYS.includes(key);
exports.isShiftStartKey = isShiftStartKey;
const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
function normalizeKeyedValue(key, value) {
    if (value === null) {
        return null;
    }
    if ((0, exports.isShiftStartKey)(key)) {
        return value.trim();
    }
    return key === exports.LABEL_COST_CODE_KEY ? value.trim().toUpperCase() : value;
}
function shiftTimeErrors(key, value, label, field) {
    if (!(0, exports.isShiftStartKey)(key) || (typeof value === 'string' && TIME_OF_DAY_PATTERN.test(value))) {
        return [];
    }
    return [
        {
            field,
            code: app_settings_error_codes_1.AppSettingsErrorCode.TIME_INVALID,
            message: `"${value ?? ''}" is not a time of day for setting "${key}": 24-hour HH:MM, like 06:00 or 13:30.`,
            params: { label: label?.trim() || key },
        },
    ];
}
function shiftOrderOk(shift1, shift2) {
    if (!shift1 || !shift2 || !TIME_OF_DAY_PATTERN.test(shift1) || !TIME_OF_DAY_PATTERN.test(shift2)) {
        return true;
    }
    return shift2 > shift1;
}
function keyRuleErrors(key, value, field) {
    if (value === null || value === undefined || key !== exports.LABEL_COST_CODE_KEY) {
        return [];
    }
    const letters = value.trim().toUpperCase();
    if (!/^[A-Z]{10}$/.test(letters) || new Set(letters).size !== 10) {
        return [
            {
                field,
                code: app_settings_error_codes_1.AppSettingsErrorCode.COST_CODE_INVALID,
                message: `"${value}" is not 10 different letters A-Z for setting "${key}" (the first letter ` +
                    'stands for 0, the second for 1, …)',
            },
        ];
    }
    return [];
}
//# sourceMappingURL=app-settings.validation.js.map