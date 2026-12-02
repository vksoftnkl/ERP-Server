"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LEDGER_RIGHT_PREFIX = exports.AccountLedgerErrorCode = void 0;
var AccountLedgerErrorCode;
(function (AccountLedgerErrorCode) {
    AccountLedgerErrorCode["NOT_FOUND"] = "LEDGER_NOT_FOUND";
    AccountLedgerErrorCode["NAME_TAKEN"] = "LEDGER_NAME_TAKEN";
    AccountLedgerErrorCode["OWNED_BY_MASTER"] = "LEDGER_OWNED_BY_MASTER";
    AccountLedgerErrorCode["IN_USE"] = "LEDGER_IN_USE";
    AccountLedgerErrorCode["SEZ_NEEDS_REGULAR"] = "LEDGER_SEZ_NEEDS_REGULAR";
    AccountLedgerErrorCode["GROUP_NOT_FOUND"] = "LEDGER_GROUP_NOT_FOUND";
    AccountLedgerErrorCode["ID_REQUIRED"] = "LEDGER_ID_REQUIRED";
    AccountLedgerErrorCode["BANK_ACCOUNT_NOT_FOUND"] = "LEDGER_BANK_ACCOUNT_NOT_FOUND";
    AccountLedgerErrorCode["BANK_ACCOUNT_DUPLICATE"] = "LEDGER_BANK_ACCOUNT_DUPLICATE";
    AccountLedgerErrorCode["BANK_ACCOUNT_DEFAULTS"] = "LEDGER_BANK_ACCOUNT_DEFAULTS";
})(AccountLedgerErrorCode || (exports.AccountLedgerErrorCode = AccountLedgerErrorCode = {}));
exports.LEDGER_RIGHT_PREFIX = 'LEDGER';
//# sourceMappingURL=account-ledger-master-error-codes.js.map