"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SALE_RETURN_NUMBER_PREFIX = void 0;
exports.allocateSaleReturnNumber = allocateSaleReturnNumber;
const voucher_sequence_helper_1 = require("../../../common/Sequence/voucher-sequence.helper");
const stock_voucher_numbering_helper_1 = require("../../stocks/stock-voucher/stock-voucher-numbering.helper");
exports.SALE_RETURN_NUMBER_PREFIX = 'SR';
const SALE_RETURN_VCHR_TYPE_ID = 18;
const LOCK_NAME = 'SRT';
async function allocateSaleReturnNumber(tx, q) {
    const devCode = await (0, stock_voucher_numbering_helper_1.resolveDeviceCode)(tx, q.deviceId);
    const lockKey = [LOCK_NAME, q.companyId, q.branchId, q.accYear, q.deviceId].join('|');
    await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtext('sale_return_no'), hashtext(${lockKey})))::int AS locked`;
    const [r] = await tx.$queryRaw `
    SELECT COALESCE(MAX(sr_return_slno), 0) + 1 AS n FROM sales.sale_return
     WHERE sr_company_id = ${q.companyId}::uuid AND sr_branch_id = ${q.branchId}::uuid
       AND sr_acc_year = ${q.accYear}::char(9) AND sr_device_id = ${q.deviceId}`;
    const lastNo = BigInt(r?.n ?? 1);
    const accYear = q.accYear.trim();
    const refno = `${exports.SALE_RETURN_NUMBER_PREFIX}${(0, voucher_sequence_helper_1.compactAccYear)(accYear) ?? accYear}${devCode}` +
        `-${lastNo.toString().padStart(5, '0')}`;
    (0, voucher_sequence_helper_1.assertGstDocNumber)(refno, SALE_RETURN_VCHR_TYPE_ID, 'draw');
    return { lastNo, refno };
}
//# sourceMappingURL=sale-return-numbering.js.map