"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withUniqueFallback = withUniqueFallback;
exports.freeVoucherParty = freeVoucherParty;
const client_1 = require("@prisma/client");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
async function withUniqueFallback(tx, name, attempt, onUnique) {
    if (!/^[a-z_][a-z0-9_]*$/.test(name))
        throw new Error(`savepoint name ${name} is not an identifier`);
    const sp = client_1.Prisma.raw(name);
    await tx.$executeRaw `SAVEPOINT ${sp}`;
    try {
        const out = await attempt();
        await tx.$executeRaw `RELEASE SAVEPOINT ${sp}`;
        return out;
    }
    catch (error) {
        if (!(0, module_shared_utils_1.isUniqueConstraintError)(error))
            throw error;
        await tx.$executeRaw `ROLLBACK TO SAVEPOINT ${sp}`;
        await tx.$executeRaw `RELEASE SAVEPOINT ${sp}`;
        return onUnique();
    }
}
async function freeVoucherParty(db, a) {
    if (!a.partyId || !a.docRefno)
        return a.partyId;
    const [held] = await db.$queryRaw `
    SELECT count(*) AS n FROM accounts.acc_voucher_header o
     WHERE o.avh_company_id = ${a.companyId}::uuid AND o.avh_party_id = ${a.partyId}::uuid AND o.avh_voucher_type_id = ${a.voucherTypeId}::int
       AND o.avh_acc_year = ${a.accYear}::char(9) AND o.avh_doc_refno = ${a.docRefno}
       AND NOT o.avh_is_deleted AND o.avh_voucher_status <> 'CANCELLED'
       AND (${a.exceptVoucherId ?? null}::uuid IS NULL OR o.avh_voucher_id <> ${a.exceptVoucherId ?? null}::uuid)`;
    return Number(held?.n ?? 0) > 0 ? null : a.partyId;
}
//# sourceMappingURL=purchase-savepoint.js.map