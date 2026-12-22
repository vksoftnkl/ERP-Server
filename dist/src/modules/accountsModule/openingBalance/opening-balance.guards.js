"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OPENING_BILL_SOURCE = void 0;
exports.assertAccYearWritable = assertAccYearWritable;
exports.assertYearOpenForDelete = assertYearOpenForDelete;
exports.openingDateRefusals = openingDateRefusals;
exports.loadVisibleLedgers = loadVisibleLedgers;
exports.isBalanceSheetNature = isBalanceSheetNature;
exports.staleLaterYears = staleLaterYears;
exports.countBillsByOpening = countBillsByOpening;
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const opening_balance_enum_1 = require("./types/opening-balance-enum");
const opening_balance_error_codes_1 = require("./types/opening-balance-error-codes");
const opening_balance_utils_1 = require("./opening-balance.utils");
const business_day_1 = require("../../txn-date/business-day");
const txn_date_errors_1 = require("../../txn-date/txn-date.errors");
async function assertAccYearWritable(_client, _companyId, accYear, field) {
    if (!(0, opening_balance_utils_1.isValidAccYear)(accYear)) {
        (0, module_service_utils_1.throwAccountsBadRequest)('Validation failed', [
            {
                field,
                message: `"${accYear}" is not an accounting year — expected YYYY-YYYY with the second half one greater than the first`,
                code: opening_balance_error_codes_1.OpeningBalanceErrorCode.ACC_YEAR_INVALID,
            },
        ]);
    }
}
async function assertYearOpenForDelete(client, companyId, accYear) {
    const year = await client.fiscalYear.findFirst({
        where: { compId: companyId, fyYearName: accYear, isDeleted: false },
        select: { fyStatus: true, fyYearName: true },
    });
    if (year && year.fyStatus !== opening_balance_enum_1.FiscalYearStatus.OPEN) {
        (0, txn_date_errors_1.throwTxnDate)([
            {
                code: txn_date_errors_1.TXN_DATE_ERR.YEAR_CLOSED,
                field: 'accYear',
                message: `Accounting year ${year.fyYearName} is ${year.fyStatus}`,
                params: { accYear: year.fyYearName },
            },
        ]);
    }
}
exports.OPENING_BILL_SOURCE = 'OPENING_BILL';
async function openingDateRefusals(txnDate, client, p) {
    const booksBegin = (await (0, business_day_1.booksBeginOf)(client, p.companyId, p.accYear)) ?? `${p.accYear.slice(0, 4)}-04-01`;
    const all = await txnDate.checkDocDate(client, {
        companyId: p.companyId, branchId: p.branchId, accYear: p.accYear, docDate: booksBegin, field: p.field, userId: p.userId,
        kind: 'SETUP', mode: 'NEW',
    });
    return { booksBegin, refusals: all.filter((r) => !r.warning) };
}
async function loadVisibleLedgers(client, companyId) {
    const ledgers = await client.accLedgerMaster.findMany({
        where: {
            ledIsDeleted: false,
            OR: [{ ledCompanyId: null }, { ledCompanyId: companyId }],
        },
        select: {
            ledId: true,
            ledName: true,
            ledCompanyId: true,
            ledIsBillByBill: true,
            accGroupMaster: { select: { accGroupName: true, accGroupNature: true } },
        },
        orderBy: { ledName: 'asc' },
    });
    return new Map(ledgers.map((ledger) => [
        ledger.ledId,
        {
            ledId: ledger.ledId,
            ledName: ledger.ledName,
            ledCompanyId: ledger.ledCompanyId,
            ledIsBillByBill: ledger.ledIsBillByBill,
            groupName: ledger.accGroupMaster?.accGroupName ?? null,
            groupNature: ledger.accGroupMaster?.accGroupNature ?? null,
        },
    ]));
}
function isBalanceSheetNature(nature) {
    return nature !== null && opening_balance_enum_1.BALANCE_SHEET_NATURES.includes(nature);
}
async function staleLaterYears(client, params) {
    const laterYears = await client.accOpeningBalance.findMany({
        where: {
            opCompanyId: params.companyId,
            opIsDeleted: false,
            opSource: opening_balance_enum_1.OpeningSource.CARRY_FORWARD,
            opIsStale: false,
            ...(params.branchId === null
                ? {}
                : { OR: [{ opBranchId: params.branchId }, { opBranchId: null }] }),
        },
        select: { opAccYear: true },
        distinct: ['opAccYear'],
    });
    const affected = laterYears
        .map((row) => row.opAccYear)
        .filter((year) => (0, opening_balance_utils_1.isAccYearAfter)(year, params.accYear));
    if (affected.length === 0) {
        return [];
    }
    await client.accOpeningBalance.updateMany({
        where: {
            opCompanyId: params.companyId,
            opAccYear: { in: affected },
            opIsDeleted: false,
            opSource: opening_balance_enum_1.OpeningSource.CARRY_FORWARD,
            opIsStale: false,
            ...(params.branchId === null
                ? {}
                : { OR: [{ opBranchId: params.branchId }, { opBranchId: null }] }),
        },
        data: {
            opIsStale: true,
            opStaleSince: new Date(),
            opStaleReason: params.reason,
            opStaleRefId: params.refId,
            opStaleRefAccYear: params.refId ? params.accYear : null,
        },
    });
    return affected.sort();
}
async function countBillsByOpening(client, accYear, opIds) {
    if (opIds.length === 0) {
        return new Map();
    }
    const grouped = await client.accBillBalance.groupBy({
        by: ['ablSrcDocId'],
        where: {
            ablSrcDocType: opening_balance_enum_1.OPENING_SRC_DOC_TYPE,
            ablSrcDocId: { in: [...opIds] },
            ablAccYear: accYear,
            ablIsDeleted: false,
        },
        _count: { _all: true },
    });
    return new Map(grouped
        .filter((row) => row.ablSrcDocId !== null)
        .map((row) => [row.ablSrcDocId, row._count._all]));
}
//# sourceMappingURL=opening-balance.guards.js.map