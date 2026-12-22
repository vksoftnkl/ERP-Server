"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRICE_LIST_ERROR = exports.PRICE_LIST_CODE_PREFIX = exports.PRICE_LIST_MENU_ID = void 0;
exports.assertPriceListView = assertPriceListView;
exports.assertPriceListRight = assertPriceListRight;
exports.priceListRightsOf = priceListRightsOf;
exports.refuse422 = refuse422;
exports.refuse400 = refuse400;
exports.refuse404 = refuse404;
exports.refuse409 = refuse409;
exports.runGone = runGone;
const common_1 = require("@nestjs/common");
const rights_1 = require("../../../common/posting/rights");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
exports.PRICE_LIST_MENU_ID = 317;
exports.PRICE_LIST_CODE_PREFIX = 'PRICE_LIST';
exports.PRICE_LIST_ERROR = {
    RIGHT_VIEW: 'PRICE_LIST_RIGHT_VIEW',
    RIGHT_PRINT: 'PRICE_LIST_RIGHT_PRINT',
    RIGHT_EXPORT: 'PRICE_LIST_RIGHT_EXPORT',
    RIGHT_SEND: 'PRICE_LIST_RIGHT_SEND',
    RIGHT_TEMPLATE_CREATE: 'PRICE_LIST_RIGHT_TEMPLATE_CREATE',
    RIGHT_TEMPLATE_EDIT: 'PRICE_LIST_RIGHT_TEMPLATE_EDIT',
    RIGHT_TEMPLATE_DELETE: 'PRICE_LIST_RIGHT_TEMPLATE_DELETE',
    COMPANY_NOT_FOUND: 'PRICE_LIST_COMPANY_NOT_FOUND',
    BRANCH_NOT_IN_COMPANY: 'PRICE_LIST_BRANCH_NOT_IN_COMPANY',
    AS_ON_PAST: 'PRICE_LIST_AS_ON_PAST',
    VALID_UNTIL_BEFORE: 'PRICE_LIST_VALID_UNTIL_BEFORE',
    CHANGED_SINCE_FUTURE: 'PRICE_LIST_CHANGED_SINCE_FUTURE',
    CUSTOMER_NOT_FOUND: 'PRICE_LIST_CUSTOMER_NOT_FOUND',
    GODOWN_NOT_IN_BRANCH: 'PRICE_LIST_GODOWN_NOT_IN_BRANCH',
    GROUP_NOT_FOUND: 'PRICE_LIST_GROUP_NOT_FOUND',
    BRAND_NOT_FOUND: 'PRICE_LIST_BRAND_NOT_FOUND',
    CATEGORY_NOT_FOUND: 'PRICE_LIST_CATEGORY_NOT_FOUND',
    NO_LEVEL: 'PRICE_LIST_NO_LEVEL',
    LEVEL_NOT_ON: 'PRICE_LIST_LEVEL_NOT_ON',
    TOO_MANY_ITEMS: 'PRICE_LIST_TOO_MANY_ITEMS',
    TEXT_TOO_LONG: 'PRICE_LIST_TEXT_TOO_LONG',
    NO_TICKED_ITEMS: 'PRICE_LIST_NO_TICKED_ITEMS',
    RUN_EXPIRED: 'PRICE_LIST_RUN_EXPIRED',
    ITEM_NOT_FOUND: 'PRICE_LIST_ITEM_NOT_FOUND',
    TEMPLATE_NOT_FOUND: 'PRICE_LIST_TEMPLATE_NOT_FOUND',
    TEMPLATE_NAME_EMPTY: 'PRICE_LIST_TEMPLATE_NAME_EMPTY',
    TEMPLATE_NAME_TOO_LONG: 'PRICE_LIST_TEMPLATE_NAME_TOO_LONG',
    TEMPLATE_CHOICES_INVALID: 'PRICE_LIST_TEMPLATE_CHOICES_INVALID',
    TEMPLATE_NAME_TAKEN: 'PRICE_LIST_TEMPLATE_NAME_TAKEN',
    TEMPLATE_CHANGED: 'PRICE_LIST_TEMPLATE_CHANGED',
    SENT_NUMBER_INVALID: 'PRICE_LIST_SENT_NUMBER_INVALID',
    SENT_STOPPED: 'PRICE_LIST_SENT_STOPPED',
    SENT_NOT_FOUND: 'PRICE_LIST_SENT_NOT_FOUND',
    SENT_OTHER_CUSTOMER: 'PRICE_LIST_SENT_OTHER_CUSTOMER',
    STAFF_DESIGN_ONLY: 'PRICE_LIST_STAFF_DESIGN_ONLY',
};
const EXTRA_RIGHT_CODE = {
    print: exports.PRICE_LIST_ERROR.RIGHT_PRINT,
    export: exports.PRICE_LIST_ERROR.RIGHT_EXPORT,
    post: exports.PRICE_LIST_ERROR.RIGHT_SEND,
    create: exports.PRICE_LIST_ERROR.RIGHT_TEMPLATE_CREATE,
    edit: exports.PRICE_LIST_ERROR.RIGHT_TEMPLATE_EDIT,
    delete: exports.PRICE_LIST_ERROR.RIGHT_TEMPLATE_DELETE,
};
function assertPriceListView(client, userId) {
    return (0, rights_1.assertMenuRight)(client, {
        userId,
        menuId: exports.PRICE_LIST_MENU_ID,
        right: 'view',
        codePrefix: exports.PRICE_LIST_CODE_PREFIX,
        action: 'open the Price List',
    });
}
function assertPriceListRight(rights, right, action) {
    if (rights[right])
        return;
    const message = `This user may not ${action} (menu ${exports.PRICE_LIST_MENU_ID}: ${rights_1.RIGHT_COLUMN[right]} is not granted)`;
    (0, module_shared_utils_1.throwForbidden)(message, [
        {
            field: 'userId',
            message,
            code: EXTRA_RIGHT_CODE[right] ?? `${exports.PRICE_LIST_CODE_PREFIX}_RIGHT_${right.toUpperCase()}`,
        },
    ]);
}
function priceListRightsOf(r) {
    return {
        view: r.view,
        print: r.print,
        export: r.export,
        send: r.post,
        seeCost: r.override,
        createTemplate: r.create,
        editTemplate: r.edit,
        deleteTemplate: r.delete,
    };
}
function refuse422(code, field, message, extra = {}) {
    (0, module_shared_utils_1.throwUnprocessable)('Price List request refused', [{ field, message, code, ...extra }]);
}
function refuse400(code, field, message, extra = {}) {
    (0, module_shared_utils_1.throwBadRequest)('Price List request refused', [{ field, message, code, ...extra }]);
}
function refuse404(code, field, message) {
    (0, module_shared_utils_1.throwNotFound)('Price List request refused', field, message, code);
}
function refuse409(code, field, message, extra = {}) {
    throw new common_1.ConflictException({
        ...(0, module_shared_utils_1.buildErrorResponse)('Price List request refused', [
            { field, message, code, ...(extra.detail ?? {}) },
        ]),
        ...(extra.data ? { data: extra.data } : {}),
    });
}
function runGone(runId) {
    throw new common_1.GoneException((0, module_shared_utils_1.buildErrorResponse)('Price List run expired', [
        {
            field: 'runId',
            message: `This list was shown too long ago, or by someone else (${runId}). Press Show again.`,
            code: exports.PRICE_LIST_ERROR.RUN_EXPIRED,
        },
    ]));
}
//# sourceMappingURL=price-list.errors.js.map