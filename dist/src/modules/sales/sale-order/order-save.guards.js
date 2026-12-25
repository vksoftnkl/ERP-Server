"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertOrderNotChanged = assertOrderNotChanged;
exports.assertPriceLevelsExist = assertPriceLevelsExist;
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const sales_errors_1 = require("../posting/sales.errors");
const posting_types_1 = require("../posting/types/posting.types");
const sale_order_error_codes_1 = require("./types/sale-order-error-codes");
function assertOrderNotChanged(stored, dto) {
    if (dto.soBaseModifiedOn === undefined) {
        return;
    }
    const loaded = dto.soBaseModifiedOn === null ? null : new Date(dto.soBaseModifiedOn).getTime();
    if (loaded !== (stored.soModifiedOn?.getTime() ?? null)) {
        (0, sales_errors_1.throwSalesLocked)('This order has been changed since you opened it. Open it again and make the change again.', posting_types_1.SALES_ERROR_CODES.REVISION_STALE, 'soBaseModifiedOn');
    }
}
async function assertPriceLevelsExist(tx, dto) {
    const named = [
        { field: 'soPriceLevel', level: dto.soPriceLevel },
        ...(dto.items ?? []).map((i, n) => ({
            field: `items.${n}.soiPriceLevel`,
            level: i.soiPriceLevel,
        })),
    ].filter((x) => typeof x.level === 'number');
    if (named.length === 0) {
        return;
    }
    const found = await tx.itemPriceLevel.findMany({
        where: { iplId: { in: [...new Set(named.map((x) => x.level))] } },
        select: { iplId: true },
    });
    const known = new Set(found.map((l) => l.iplId));
    const wrong = named.filter((x) => !known.has(x.level));
    if (wrong.length > 0) {
        (0, module_service_utils_1.throwSalesConflict)('Price level not found', wrong.map((x) => ({
            field: x.field,
            message: `There is no price level ${x.level}`,
            code: sale_order_error_codes_1.SaleOrderErrorCode.PRICE_LEVEL_NOT_FOUND,
        })));
    }
}
//# sourceMappingURL=order-save.guards.js.map