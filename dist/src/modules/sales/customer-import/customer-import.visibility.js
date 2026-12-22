"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CUSTOMER_CARD_PLATFORM = exports.CUSTOMER_CARD_MENU_ID = void 0;
exports.loadCustomerFormFields = loadCustomerFormFields;
const import_visibility_1 = require("../../../common/master-import/import-visibility");
exports.CUSTOMER_CARD_MENU_ID = 10;
exports.CUSTOMER_CARD_PLATFORM = import_visibility_1.IMPORT_FORM_PLATFORM;
async function loadCustomerFormFields(client) {
    return (0, import_visibility_1.loadFormFields)(client, exports.CUSTOMER_CARD_MENU_ID);
}
//# sourceMappingURL=customer-import.visibility.js.map