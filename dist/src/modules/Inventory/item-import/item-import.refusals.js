"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.problemsOfRefusal = problemsOfRefusal;
exports.refusalProblems = refusalProblems;
const client_1 = require("@prisma/client");
const import_problems_1 = require("../../../common/master-import/import-problems");
const party_name_offer_1 = require("../../../common/party/party-name-offer");
const item_error_codes_1 = require("../items-master/types/item-error-codes");
const item_ean_error_codes_1 = require("../items-ean-code-master/types/item-ean-error-codes");
const item_price_error_codes_1 = require("../items-price-master/types/item-price-error-codes");
const item_import_columns_1 = require("./item-import.columns");
const item_import_prices_1 = require("./item-import.prices");
const item_import_rows_1 = require("./item-import.rows");
const item_import_error_codes_1 = require("./types/item-import-error-codes");
const SLOTS = ['a', 'b', 'c', 'd'];
const TAKEN_CODES = new Set([
    item_error_codes_1.ItemErrorCode.NAME_TAKEN,
    item_error_codes_1.ItemErrorCode.BARCODE_TAKEN,
    item_error_codes_1.ItemErrorCode.CODE_TAKEN,
    item_error_codes_1.ItemErrorCode.SKU_TAKEN,
    item_ean_error_codes_1.ItemEanErrorCode.CODE_TAKEN,
]);
function detailsOf(error) {
    const body = error.getResponse();
    return typeof body === 'object' && body !== null && Array.isArray(body.errors)
        ? body.errors
        : [];
}
function rowFailed(code, message) {
    return (0, import_problems_1.wordedProblem)({ severity: 'ERROR', code: item_import_error_codes_1.ItemImportErrorCode.ROW_FAILED, message: code ? `${code}: ${message}` : message });
}
function barcodesOfDto(dto) {
    const out = [];
    const seen = new Set();
    for (const code of [dto.item_default_barcode, ...(dto.ean_codes ?? []).map((ean) => ean.ean_code)]) {
        const text = typeof code === 'string' ? code.trim() : '';
        if (text && !seen.has(text.toUpperCase())) {
            seen.add(text.toUpperCase());
            out.push(text);
        }
    }
    return out;
}
function barcodeKeys(values) {
    const out = new Map();
    for (const n of [1, 2, 3]) {
        const key = item_import_columns_1.UNIT_KEYS.barcode(n);
        for (const code of (0, item_import_rows_1.barcodesOf)(values[key] ?? '')) {
            if (!out.has(code.toUpperCase()))
                out.set(code.toUpperCase(), key);
        }
    }
    return out;
}
const dec = (value) => {
    try {
        return new client_1.Prisma.Decimal(typeof value === 'number' || typeof value === 'string' ? value : 0);
    }
    catch {
        return new client_1.Prisma.Decimal(0);
    }
};
function unitNumbers(dto) {
    const out = new Map();
    const rows = [...(dto.unit_conversions ?? [])]
        .map((row, index) => ({ row, index }))
        .filter(({ row }) => row.iuc_unit_id)
        .sort((a, b) => (Number(a.row.iuc_unit_slno ?? 0) || a.index + 1) - (Number(b.row.iuc_unit_slno ?? 0) || b.index + 1));
    rows.forEach(({ row }, index) => {
        if (index < 3)
            out.set(row.iuc_unit_id, (index + 1));
    });
    return out;
}
function belowCessProblems(dto, ctx, column) {
    const tax = ctx.taxes.find((entry) => entry.id === dto.item_default_tax_id);
    const cess = (0, item_import_prices_1.money)(tax?.cessQty ?? new client_1.Prisma.Decimal(0));
    const numbers = unitNumbers(dto);
    const out = [];
    for (const line of (dto.prices ?? [])) {
        const n = numbers.get(String(line.ipm_uc_unit_id ?? ''));
        if (!n)
            continue;
        const pairs = [
            ['ipm_cost_price', 'ipm_cost_wot', item_import_columns_1.PRICE_KEYS.cost(n)],
            ...SLOTS.map((slot) => [`ipm_sales_price_${slot}`, `ipm_price_${slot}_wot`, item_import_columns_1.PRICE_KEYS.price(n, slot)]),
        ];
        for (const [priceField, wotField, key] of pairs) {
            if (dec(line[wotField]).lessThan(0)) {
                out.push((0, import_problems_1.wordedProblem)({
                    severity: 'ERROR',
                    code: item_import_error_codes_1.ItemImportErrorCode.PRICE_BELOW_CESS,
                    field: key,
                    column: column(key),
                    params: { value: (0, item_import_prices_1.money)(dec(line[priceField])), cess },
                }));
            }
        }
    }
    return out;
}
async function problemsOfRefusal(error, row, ctx) {
    const errors = detailsOf(error);
    if (errors.length === 0) {
        return [(0, import_problems_1.wordedProblem)({ severity: 'ERROR', code: item_import_error_codes_1.ItemImportErrorCode.ROW_FAILED, message: error.message })];
    }
    const { dto } = row;
    const allBarcodes = barcodesOfDto(dto);
    const holders = errors.some((detail) => typeof detail.code === 'string' && TAKEN_CODES.has(detail.code))
        ? await ctx.loadHolders({
            names: [dto.item_name_en],
            codes: dto.item_code ? [dto.item_code] : [],
            skus: dto.item_sku ? [dto.item_sku] : [],
            barcodes: allBarcodes,
        })
        : null;
    const column = (key) => ctx.specs.find((spec) => spec.key === key)?.header.replace(/\s*\*$/, '') ?? key;
    return errors.flatMap((detail) => {
        const code = typeof detail.code === 'string' ? detail.code : '';
        const message = typeof detail.message === 'string' ? detail.message : error.message;
        switch (code) {
            case item_error_codes_1.ItemErrorCode.NAME_TAKEN: {
                const holder = holders?.names.get((0, party_name_offer_1.nameKey)(dto.item_name_en)) ?? holders?.names.values().next().value;
                return [
                    (0, import_problems_1.wordedProblem)({
                        severity: 'DUPLICATE',
                        code: item_import_error_codes_1.ItemImportErrorCode.ALREADY_ITEM,
                        field: 'item_name_en',
                        column: column('item_name_en'),
                        params: { addedOn: (0, import_problems_1.addedOnText)(holder?.createdOn ?? null) },
                    }),
                ];
            }
            case item_error_codes_1.ItemErrorCode.BARCODE_TAKEN: {
                const main = dto.item_default_barcode ?? '';
                const mainKey = barcodeKeys(row.values).get(main.trim().toUpperCase()) ?? item_import_columns_1.UNIT_KEYS.barcode(1);
                return [
                    (0, import_problems_1.wordedProblem)({
                        severity: 'ERROR',
                        code: item_import_error_codes_1.ItemImportErrorCode.BARCODE_TAKEN,
                        field: mainKey,
                        column: column(mainKey),
                        params: {
                            value: main,
                            holder: holders?.barcodes.get(main.trim().toUpperCase()) ?? holders?.barcodes.values().next().value ?? '',
                        },
                    }),
                ];
            }
            case item_ean_error_codes_1.ItemEanErrorCode.CODE_TAKEN: {
                const keys = barcodeKeys(row.values);
                const taken = allBarcodes.filter((barcode) => holders?.barcodes.has(barcode.toUpperCase()));
                if (taken.length === 0) {
                    return [rowFailed(code, message)];
                }
                return taken.map((barcode) => {
                    const key = keys.get(barcode.toUpperCase()) ?? item_import_columns_1.UNIT_KEYS.barcode(1);
                    return (0, import_problems_1.wordedProblem)({
                        severity: 'ERROR',
                        code: item_import_error_codes_1.ItemImportErrorCode.BARCODE_TAKEN,
                        field: key,
                        column: column(key),
                        params: { value: barcode, holder: holders.barcodes.get(barcode.toUpperCase()) },
                    });
                });
            }
            case item_error_codes_1.ItemErrorCode.CODE_TAKEN:
            case item_error_codes_1.ItemErrorCode.SKU_TAKEN: {
                const key = code === item_error_codes_1.ItemErrorCode.CODE_TAKEN ? 'item_code' : 'item_sku';
                const value = (key === 'item_code' ? dto.item_code : dto.item_sku) ?? '';
                const map = key === 'item_code' ? holders?.codes : holders?.skus;
                return [
                    (0, import_problems_1.wordedProblem)({
                        severity: 'ERROR',
                        code: item_import_error_codes_1.ItemImportErrorCode.VALUE_TAKEN,
                        field: key,
                        column: column(key),
                        params: { value, holder: map?.get(value.trim().toLowerCase()) ?? map?.values().next().value ?? '' },
                    }),
                ];
            }
            case item_price_error_codes_1.ItemPriceErrorCode.NEGATIVE_FIGURE: {
                const located = belowCessProblems(dto, ctx, column);
                return located.length > 0 ? located : [rowFailed(code, message)];
            }
            case item_error_codes_1.ItemErrorCode.HSN_NOT_IN_LIST:
            case item_error_codes_1.ItemErrorCode.HSN_TOO_SHORT:
                return [(0, import_problems_1.wordedProblem)({ severity: 'ERROR', code, field: 'item_hsn_code', column: column('item_hsn_code') })];
            default:
                return [rowFailed(code, message)];
        }
    });
}
async function refusalProblems(error, row, ctx, onFail) {
    try {
        return await problemsOfRefusal(error, row, ctx);
    }
    catch (failure) {
        onFail?.(failure);
        let first;
        try {
            first = detailsOf(error)[0];
        }
        catch {
            first = undefined;
        }
        const code = typeof first?.code === 'string' ? first.code : '';
        const message = typeof first?.message === 'string' ? first.message : error.message;
        return [rowFailed(code, message)];
    }
}
//# sourceMappingURL=item-import.refusals.js.map