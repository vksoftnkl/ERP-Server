"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertOrderChargesNotBilled = assertOrderChargesNotBilled;
const client_1 = require("@prisma/client");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const bill_auto_charges_1 = require("../bill/bill-auto-charges");
const charge_carry_service_1 = require("../posting/charge-carry.service");
const sale_order_error_codes_1 = require("./types/sale-order-error-codes");
const ZERO = new client_1.Prisma.Decimal(0);
const BILLS_NAMED = 3;
async function assertOrderChargesNotBilled(tx, orderId, after, only) {
    await tx.$queryRaw `
    SELECT so_id FROM sales.sale_order WHERE so_id = ${orderId}::uuid ORDER BY so_id FOR UPDATE`;
    const taken = await tx.$queryRaw `
    SELECT c.cd_id, c.cd_chg_id, c.cd_chg_name, m.chg_name, m.chg_role, c.cd_role, c.cd_type,
           c.cd_method, c.cd_rate, c.cd_amount, c.cd_carried_amt, c.cd_is_active
      FROM public.txn_charge_detail c
      LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
     WHERE c.cd_doc_type = 'ORDER' AND c.cd_doc_id = ${orderId}::uuid
       AND c.cd_is_deleted = false AND c.cd_carried_amt > 0
       AND (${only ?? null}::uuid IS NULL OR c.cd_id = ${only ?? null}::uuid)
     ORDER BY c.cd_slno, c.cd_id`;
    const byId = new Map(after.filter((c) => c.cdId).map((c) => [c.cdId, c]));
    const refused = [];
    for (const row of taken) {
        if (bill_auto_charges_1.AUTO_ROLES.some((r) => r === roleOf(row))) {
            continue;
        }
        const next = byId.get(row.cd_id);
        if (!next || !(await sameCharge(tx, row, next))) {
            refused.push(row);
            continue;
        }
        const left = amountAfter(row, next).toDecimalPlaces(2);
        const now = row.cd_is_active ? sizeOf(row.cd_amount) : ZERO;
        if (left.lt(row.cd_carried_amt) &&
            left.lt(now.toDecimalPlaces(2)) &&
            !(only === undefined && !left.isZero() && followsTheLines(row, next))) {
            refused.push(row);
        }
    }
    if (refused.length === 0) {
        return;
    }
    const bills = await billsOf(tx, refused.map((r) => r.cd_id));
    (0, module_service_utils_1.throwSalesConflict)('A charge of this order is already billed', refused.map((row) => {
        const params = {
            charge: labelOf(row),
            amount: sizeOf(row.cd_amount).toFixed(2),
            taken: row.cd_carried_amt.toFixed(2),
            bill: named(bills.get(row.cd_id) ?? []),
        };
        return {
            field: 'charges',
            message: `${params.charge} ${params.amount}: ${params.taken} of it is already billed on ${params.bill}`,
            code: sale_order_error_codes_1.SaleOrderErrorCode.CHARGE_BILLED,
            params,
        };
    }));
}
const roleOf = (row) => (0, charge_carry_service_1.chargeRoleText)(row.chg_role, row.cd_role);
function labelOf(row) {
    return row.chg_name?.trim() || row.cd_chg_name?.trim() || 'Charge';
}
function sizeOf(amount) {
    return new client_1.Prisma.Decimal(amount ?? 0).abs();
}
const isDeduct = (type) => (type ?? '').trim().toUpperCase() === 'DEDUCT';
function amountAfter(row, next) {
    const active = next.cdIsActive === undefined ? row.cd_is_active : next.cdIsActive !== false;
    const amount = next.cdAmount === undefined ? row.cd_amount : new client_1.Prisma.Decimal(next.cdAmount ?? 0);
    const flipped = amount?.isNegative() !== row.cd_amount?.isNegative();
    return active && !flipped ? sizeOf(amount) : ZERO;
}
async function sameCharge(tx, row, next) {
    if (next.cdType !== undefined && isDeduct(next.cdType) !== isDeduct(row.cd_type)) {
        return false;
    }
    const own = next.cdRole === undefined ? row.cd_role : next.cdRole;
    const kept = !next.cdChgId || next.cdChgId === row.cd_chg_id;
    let master = row.chg_role;
    if (!kept) {
        const [other] = await tx.$queryRaw `
      SELECT chg_role FROM public.charge_master WHERE chg_id = ${next.cdChgId}::uuid`;
        master = other?.chg_role ?? null;
    }
    const roles = [roleOf(row), (0, charge_carry_service_1.chargeRoleText)(master, own)].map((r) => (r === 'NONE' ? '' : r));
    return roles[0] === roles[1] && (kept || roles[0] !== '');
}
function followsTheLines(row, next) {
    if (!row.cd_rate || row.cd_rate.isZero()) {
        return false;
    }
    const method = (v) => (v ?? '').trim().toUpperCase();
    return (!['', 'FIXED'].includes(method(row.cd_method)) &&
        (next.cdMethod === undefined || method(next.cdMethod) === method(row.cd_method)) &&
        (next.cdRate === undefined || row.cd_rate.eq(next.cdRate ?? 0)));
}
async function billsOf(tx, cdIds) {
    const rows = await tx.$queryRaw `
    SELECT DISTINCT c.cd_src_cd_id, COALESCE(b.sb_bill_refno, b.sb_id::text) AS refno
      FROM public.txn_charge_detail c
      JOIN sales.sale_bill b ON b.sb_id = c.cd_doc_id AND b.sb_acc_year = c.cd_acc_year
     WHERE c.cd_doc_type = 'INVOICE' AND c.cd_src_cd_id = ANY(${cdIds}::uuid[])
       AND c.cd_is_deleted = false AND c.cd_amount <> 0
       AND b.sb_status = 'POSTED' AND b.sb_is_deleted = false
     ORDER BY refno`;
    const out = new Map();
    for (const r of rows) {
        out.set(r.cd_src_cd_id, [...(out.get(r.cd_src_cd_id) ?? []), r.refno]);
    }
    return out;
}
function named(refnos) {
    if (refnos.length === 0) {
        return 'a posted bill';
    }
    const more = refnos.length - BILLS_NAMED;
    return refnos.slice(0, BILLS_NAMED).join(', ') + (more > 0 ? ` and ${more} more` : '');
}
//# sourceMappingURL=order-charge-billed.guard.js.map