"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ITEM_COUNT_CHECKS = exports.ITEM_COUNT_KEYS = void 0;
exports.resolveItemCountFields = resolveItemCountFields;
const client_1 = require("@prisma/client");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const item_error_codes_1 = require("./types/item-error-codes");
exports.ITEM_COUNT_KEYS = [
    'item_count_with_weight',
    'item_count_unit_id',
    'item_count_min_kg',
    'item_count_max_kg',
];
const KG_SCALE = 3;
const toKg = (value) => value === null || value === undefined
    ? null
    : new client_1.Prisma.Decimal(value).toDecimalPlaces(KG_SCALE, client_1.Prisma.Decimal.ROUND_HALF_UP);
function resolveItemCountFields(sent, stored) {
    if (exports.ITEM_COUNT_KEYS.every((key) => sent[key] === undefined)) {
        return null;
    }
    const ticked = sent.item_count_with_weight !== undefined
        ? sent.item_count_with_weight === true
        : (stored?.itemCountWithWeight ?? false);
    if (!ticked) {
        return {
            itemCountWithWeight: false,
            itemCountUnitId: null,
            itemCountMinKg: null,
            itemCountMaxKg: null,
        };
    }
    const unitId = sent.item_count_unit_id !== undefined
        ? sent.item_count_unit_id || null
        : (stored?.itemCountUnitId ?? null);
    if (!unitId) {
        (0, module_service_utils_1.throwUnprocessable)('Count with weight check', [
            {
                field: 'item_count_unit_id',
                code: item_error_codes_1.ItemErrorCode.COUNT_UNIT_REQUIRED,
                message: 'item_count_with_weight is ticked: item_count_unit_id is required.',
            },
        ]);
    }
    const minKg = toKg(sent.item_count_min_kg !== undefined ? sent.item_count_min_kg : stored?.itemCountMinKg);
    const maxKg = toKg(sent.item_count_max_kg !== undefined ? sent.item_count_max_kg : stored?.itemCountMaxKg);
    const minBad = minKg !== null && !minKg.greaterThan(0);
    const maxBad = maxKg !== null && (!maxKg.greaterThan(0) || (minKg !== null && !maxKg.greaterThan(minKg)));
    if (minBad || maxBad) {
        (0, module_service_utils_1.throwUnprocessable)('Count with weight check', [
            {
                field: minBad ? 'item_count_min_kg' : 'item_count_max_kg',
                code: item_error_codes_1.ItemErrorCode.COUNT_KG_INVALID,
                message: 'item_count_min_kg must be above 0 and item_count_max_kg must be more than ' +
                    'item_count_min_kg (3 decimals); either may be null.',
            },
        ]);
    }
    return {
        itemCountWithWeight: true,
        itemCountUnitId: unitId,
        itemCountMinKg: minKg,
        itemCountMaxKg: maxKg,
    };
}
exports.ITEM_COUNT_CHECKS = {
    ck_item_count_unit: { field: 'item_count_unit_id', code: item_error_codes_1.ItemErrorCode.COUNT_UNIT_REQUIRED },
    ck_item_count_fields: { field: 'item_count_unit_id', code: item_error_codes_1.ItemErrorCode.COUNT_UNIT_REQUIRED },
    ck_item_count_kg: { field: 'item_count_max_kg', code: item_error_codes_1.ItemErrorCode.COUNT_KG_INVALID },
};
//# sourceMappingURL=item-count-weight.js.map