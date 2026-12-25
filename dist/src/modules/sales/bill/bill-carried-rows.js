"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NOTHING_HELD = void 0;
exports.heldTypesOf = heldTypesOf;
exports.heldCarryOf = heldCarryOf;
exports.heldBeforeOf = heldBeforeOf;
exports.carriedRowRefusals = carriedRowRefusals;
exports.readCarriedSources = readCarriedSources;
exports.readBillCarriedRows = readBillCarriedRows;
exports.readBillOrderIds = readBillOrderIds;
exports.billCarriedRowRefusals = billCarriedRowRefusals;
const client_1 = require("@prisma/client");
const charge_carry_service_1 = require("../posting/charge-carry.service");
const posting_types_1 = require("../posting/types/posting.types");
const bill_auto_charges_reader_1 = require("./bill-auto-charges.reader");
const sale_bill_error_codes_1 = require("./types/sale-bill-error-codes");
const typeOf = (v) => (v ?? '').trim().toUpperCase() === 'DEDUCT' ? 'DEDUCT' : 'ADD';
function heldTypesOf(rows) {
    const held = new Map();
    for (const r of rows) {
        if (r.srcCdId && !new client_1.Prisma.Decimal(r.amount ?? 0).isZero() && !held.has(r.srcCdId)) {
            held.set(r.srcCdId, typeOf(r.type));
        }
    }
    return held;
}
const ZERO = new client_1.Prisma.Decimal(0);
function heldCarryOf(rows) {
    const held = new Map();
    for (const r of rows) {
        const amount = new client_1.Prisma.Decimal(r.amount ?? 0).abs();
        if (r.srcCdId && !amount.isZero()) {
            held.set(r.srcCdId, (held.get(r.srcCdId) ?? ZERO).plus(amount));
        }
    }
    return held;
}
exports.NOTHING_HELD = { amounts: new Map(), types: new Map() };
function heldBeforeOf(rows) {
    return {
        amounts: heldCarryOf(rows),
        types: heldTypesOf(rows.map((r) => ({ ...r, type: r.type }))),
    };
}
function carriedRowRefusals(input) {
    const bySource = new Map();
    for (const r of input.rows) {
        if (r.srcCdId && !r.amount.isZero()) {
            bySource.set(r.srcCdId, [...(bySource.get(r.srcCdId) ?? []), r]);
        }
    }
    const out = [];
    for (const [srcCdId, rows] of bySource) {
        const taking = rows.reduce((sum, r) => sum.plus(r.amount.abs()), ZERO);
        const charge = rows[0].name?.trim() || 'charge';
        const src = input.sources.get(srcCdId);
        const wasType = input.heldTypes?.get(srcCdId) ?? (src ? typeOf(src.type) : null);
        const flipped = wasType ? rows.find((r) => typeOf(r.type) !== wasType) : undefined;
        if (flipped && wasType) {
            out.push({
                code: sale_bill_error_codes_1.SaleBillErrorCode.CHARGE_ROW_WRONG,
                message: `${charge}: the row is ${typeOf(flipped.type)}, the charge it is carried from is ` +
                    `${wasType}`,
                field: 'charges',
                params: { charge },
            });
            continue;
        }
        const stood = input.stood?.get(srcCdId);
        if (stood && taking.gt(stood) && rows.some((r) => charge_carry_service_1.LINE_RATED_ROLES.includes(r.role ?? ''))) {
            out.push({
                code: posting_types_1.SALES_ERROR_CODES.CHARGE_OVER_CARRY,
                message: `${charge}: a row carried from the order’s charge may be kept or lowered, not raised ` +
                    `(${taking.toFixed(2)}, it was ${stood.toFixed(2)})`,
                field: 'charges',
                params: { charge },
            });
            continue;
        }
        const held = input.held?.get(srcCdId);
        if (held && taking.lte(held)) {
            continue;
        }
        if (!src?.live) {
            out.push({
                code: sale_bill_error_codes_1.SaleBillErrorCode.CHARGE_ORDER_DROPPED,
                message: `${charge}: the order no longer has this charge. Remove the row from the bill.`,
                field: 'charges',
                params: { charge },
            });
            continue;
        }
        const why = src.docType !== 'ORDER'
            ? 'it is carried from a row that is not a Sales Order’s charge'
            : !input.orderIds.has(src.docId)
                ? 'it is carried from a Sales Order that is not on this bill'
                : rows.some((r) => !r.chgId || r.chgId !== src.chgId)
                    ? 'it is carried from another charge of the order'
                    : null;
        if (why) {
            out.push({
                code: sale_bill_error_codes_1.SaleBillErrorCode.CHARGE_ROW_WRONG,
                message: `${charge}: ${why}`,
                field: 'charges',
                params: { charge },
            });
        }
    }
    return out;
}
async function readCarriedSources(client, srcCdIds, lock = false) {
    const ids = [...new Set(srcCdIds.filter(Boolean))].sort();
    if (ids.length === 0) {
        return new Map();
    }
    if (lock) {
        await client.$queryRaw `
      SELECT cd_id FROM public.txn_charge_detail
       WHERE cd_id = ANY(${ids}::uuid[]) ORDER BY cd_id FOR NO KEY UPDATE`;
    }
    const rows = await client.$queryRaw `
    SELECT c.cd_id, c.cd_doc_type, c.cd_doc_id, c.cd_chg_id, c.cd_type,
           (c.cd_is_deleted = false AND c.cd_is_active = true) AS carry_source_live
      FROM public.txn_charge_detail c
     WHERE c.cd_id = ANY(${ids}::uuid[])`;
    return new Map(rows.map((r) => [
        r.cd_id,
        {
            docType: r.cd_doc_type,
            docId: r.cd_doc_id,
            chgId: r.cd_chg_id,
            live: r.carry_source_live === true,
            type: r.cd_type,
        },
    ]));
}
async function readBillCarriedRows(client, sbId) {
    const rows = await client.$queryRaw `
    SELECT c.cd_src_cd_id, c.cd_chg_id, c.cd_chg_name, c.cd_amount, m.chg_role, c.cd_role,
           c.cd_type
      FROM public.txn_charge_detail c
      LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
     WHERE c.cd_doc_type = 'INVOICE' AND c.cd_doc_id = ${sbId}::uuid
       AND c.cd_is_deleted = false AND c.cd_is_active = true
       AND c.cd_src_cd_id IS NOT NULL
     ORDER BY c.cd_slno, c.cd_id`;
    return rows.map((r) => ({
        srcCdId: r.cd_src_cd_id,
        chgId: r.cd_chg_id,
        name: r.cd_chg_name,
        amount: new client_1.Prisma.Decimal(r.cd_amount ?? 0).abs(),
        role: (0, charge_carry_service_1.chargeRoleText)(r.chg_role, r.cd_role),
        type: r.cd_type,
    }));
}
async function readBillOrderIds(client, bill) {
    const ids = new Set();
    if (bill.srcDocType === 'SALES_ORDER' && bill.srcDocId) {
        ids.add(bill.srcDocId);
    }
    const orderLines = bill.lines.filter((l) => l.srcDocType === 'SALES_ORDER');
    orderLines.forEach((l) => l.srcDocId && ids.add(l.srcDocId));
    const lineIds = [
        ...new Set(orderLines.map((l) => l.srcItemId).filter((id) => !!id)),
    ];
    if (lineIds.length > 0) {
        const rows = await client.$queryRaw `
      SELECT DISTINCT i.soi_order_id FROM sales.sale_order_item i
       WHERE i.soi_id = ANY(${lineIds}::uuid[])`;
        rows.forEach((r) => ids.add(r.soi_order_id));
    }
    const viaChallans = await (0, bill_auto_charges_reader_1.readChallanOrderIds)(client, bill.srcDocType, bill.srcDocId, bill.lines);
    viaChallans.forEach((id) => ids.add(id));
    return ids;
}
async function billCarriedRowRefusals(client, sbId, sources, opts = {}) {
    const rows = (await readBillCarriedRows(client, sbId)).filter((r) => !r.amount.isZero());
    if (rows.length === 0) {
        return [];
    }
    return carriedRowRefusals({
        rows,
        sources: await readCarriedSources(client, rows.map((r) => r.srcCdId), opts.lock),
        orderIds: await readBillOrderIds(client, sources),
        held: opts.held,
        stood: opts.stood,
        heldTypes: opts.heldTypes,
    });
}
//# sourceMappingURL=bill-carried-rows.js.map