"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChargeCarryService = exports.LINE_RATED_ROLES = void 0;
exports.chargeRoleText = chargeRoleText;
exports.overCarriedText = overCarriedText;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const posting_types_1 = require("./types/posting.types");
const sales_errors_1 = require("./sales.errors");
function chargeRoleText(masterRole, rowRole) {
    return ((masterRole ?? '').trim() || (rowRole ?? '').trim()).toUpperCase();
}
exports.LINE_RATED_ROLES = ['FREIGHT', 'LOADING', 'UNLOADING'];
let ChargeCarryService = class ChargeCarryService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async propose(tx, order, billLines, opts = {}) {
        const charges = await tx.$queryRaw `
      SELECT cd_id, cd_acc_year, cd_chg_id, cd_chg_name,
             cd_amount, cd_carried_amt, cd_carry_basis, chg_role, cd_role
        FROM public.txn_charge_detail
        LEFT JOIN public.charge_master ON chg_id = cd_chg_id
       WHERE cd_doc_type  = 'ORDER'
         AND cd_doc_id    = ${order.orderId}::uuid
         AND cd_acc_year  = ${order.accYear}::char(9)
         AND cd_is_deleted = false
       ORDER BY cd_slno`;
        if (charges.length === 0) {
            return [];
        }
        const [totals] = await tx.$queryRaw `
      SELECT SUM(soi_taxable_amt) AS order_taxable
        FROM sales.sale_order_item
       WHERE soi_order_id  = ${order.orderId}::uuid
         AND soi_acc_year  = ${order.accYear}::char(9)
         AND soi_is_deleted = false`;
        const orderTaxable = Number(totals?.order_taxable ?? 0);
        const billTaxable = billLines.reduce((s, l) => s + l.taxableAmt, 0);
        const [open] = await tx.$queryRaw `
      SELECT COUNT(*) AS n
        FROM sales.sale_order_item i
        LEFT JOIN (SELECT l.id, SUM(l.qty) AS qty
                     FROM unnest(${billLines.map((l) => l.srcLineId)}::uuid[],
                                 ${billLines.map((l) => String(l.qty))}::numeric[]) AS l(id, qty)
                    GROUP BY l.id) t ON t.id = i.soi_id -- a line this bill does not take
       WHERE i.soi_order_id   = ${order.orderId}::uuid
         AND i.soi_acc_year   = ${order.accYear}::char(9)
         AND i.soi_is_deleted = false
         AND (t.id IS NULL
              OR COALESCE(i.soi_pending_qty, 0)
                 + COALESCE((SELECT SUM(b.sbi_net_qty) FROM sales.sale_bill_item b
                              WHERE b.sbi_bill_id = ${opts.ownBillId ?? null}::uuid
                                AND b.sbi_src_item_id = i.soi_id
                                AND b.sbi_src_doc_type = 'SALES_ORDER'
                                AND b.sbi_is_deleted = false), 0) > t.qty)`;
        const completesOrder = Number(open?.n ?? 0) === 0;
        return charges.map((c) => {
            const amount = Number(c.cd_amount);
            const carried = round2(Number(c.cd_carried_amt ?? 0) - Number(opts.own?.get(c.cd_id) ?? 0));
            const remaining = round2(amount - carried);
            const basis = (c.cd_carry_basis ?? opts.defaultBasis ?? 'PRORATA');
            let proposed = 0;
            switch (basis) {
                case 'FULL':
                    proposed = remaining;
                    break;
                case 'NONE':
                case 'MANUAL':
                    proposed = 0;
                    break;
                default:
                    proposed = completesOrder
                        ? remaining
                        : Math.min(remaining, orderTaxable > 0 ? round2((amount * billTaxable) / orderTaxable) : 0);
            }
            return {
                srcChargeId: c.cd_id,
                srcAccYear: c.cd_acc_year,
                chargeId: c.cd_chg_id,
                chargeName: c.cd_chg_name,
                role: chargeRoleText(c.chg_role, c.cd_role) || null,
                amount,
                alreadyCarried: carried,
                remaining,
                basis,
                proposed: Math.max(0, proposed),
                completesOrder,
            };
        });
    }
    async consume(tx, rows, opts = {}) {
        const carrying = rows.filter((r) => r.srcChargeId && r.amount !== 0);
        if (carrying.length === 0) {
            return 0;
        }
        return this.take(tx, carrying, opts.canOverride ?? false, opts.held ?? new Map());
    }
    async release(tx, rows, billId) {
        const ids = [
            ...new Set(rows.filter((r) => r.srcChargeId && r.amount !== 0).map((r) => r.srcChargeId)),
        ].sort();
        if (ids.length === 0) {
            return 0;
        }
        await tx.$queryRaw `
      SELECT cd_id FROM public.txn_charge_detail
       WHERE cd_id = ANY(${ids}::uuid[]) ORDER BY cd_id FOR NO KEY UPDATE`;
        const takenBy = await takenByOtherBills(tx, ids, billId);
        let touched = 0;
        for (const id of ids) {
            const taken = new client_1.Prisma.Decimal(takenBy.get(id) ?? 0).toFixed(2);
            touched += await tx.$executeRaw `
        UPDATE public.txn_charge_detail
           SET cd_carried_amt = ${taken}::numeric, cd_modified_on = now()
         WHERE cd_id = ${id}::uuid`;
        }
        return touched;
    }
    async overCarried(tx, rows, opts = {}) {
        const delta = netByCharge(rows);
        const ids = [...delta.keys()].sort();
        if (ids.length === 0) {
            return [];
        }
        const sources = await tx.$queryRaw `
      SELECT cd_id, cd_amount, cd_carried_amt FROM public.txn_charge_detail
       WHERE cd_id = ANY(${ids}::uuid[])`;
        if (opts.postedBillId) {
            const others = await takenByOtherBills(tx, ids, opts.postedBillId);
            sources.forEach((s) => (s.cd_carried_amt = others.get(s.cd_id) ?? new client_1.Prisma.Decimal(0)));
        }
        return this.over(tx, delta, sources, opts.held ?? new Map());
    }
    async over(tx, delta, sources, held) {
        const lineRated = await this.lineRatedRows(tx, [...delta.keys()].sort());
        const byId = new Map(sources.map((s) => [s.cd_id, s]));
        const out = [];
        for (const [id, d] of delta) {
            const src = byId.get(id);
            if (!src) {
                continue;
            }
            const was = held.get(id);
            if (lineRated.has(id) && was && d.lte(was)) {
                continue;
            }
            const whole = new client_1.Prisma.Decimal(src.cd_amount);
            const after = new client_1.Prisma.Decimal(src.cd_carried_amt ?? 0).plus(d);
            if (after.gt(whole)) {
                out.push({ srcChargeId: id, after, whole });
            }
        }
        return out;
    }
    async lineRatedRows(tx, ids) {
        const rows = await tx.$queryRaw `
      SELECT c.cd_id, m.chg_role, c.cd_role
        FROM public.txn_charge_detail c
        LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
       WHERE c.cd_id = ANY(${ids}::uuid[])`;
        return new Set(rows
            .filter((r) => exports.LINE_RATED_ROLES.includes(chargeRoleText(r.chg_role, r.cd_role)))
            .map((r) => r.cd_id));
    }
    async take(tx, rows, canOverride, held) {
        const ids = [...new Set(rows.map((r) => r.srcChargeId))].sort();
        const locked = await tx.$queryRaw `
      SELECT cd_id, cd_amount, cd_carried_amt
        FROM public.txn_charge_detail
       WHERE cd_id = ANY(${ids}::uuid[])
       ORDER BY cd_id
         FOR NO KEY UPDATE`;
        const delta = netByCharge(rows);
        if (!canOverride) {
            const [first] = await this.over(tx, delta, locked, held);
            if (first) {
                (0, sales_errors_1.throwSalesRefused)(`Charge ${first.srcChargeId} ${overCarriedText(first)}`, posting_types_1.SALES_ERROR_CODES.CHARGE_OVER_CARRY, 'charges');
            }
        }
        let touched = 0;
        for (const [id, d] of delta) {
            touched += await tx.$executeRaw `
        UPDATE public.txn_charge_detail
           SET cd_carried_amt = COALESCE(cd_carried_amt, 0) + ${d.toFixed(2)}::numeric,
               cd_modified_on = now()
         WHERE cd_id = ${id}::uuid`;
        }
        return touched;
    }
};
exports.ChargeCarryService = ChargeCarryService;
exports.ChargeCarryService = ChargeCarryService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], ChargeCarryService);
function round2(v) {
    return Math.round((v + Number.EPSILON * Math.sign(v || 1)) * 100) / 100;
}
function overCarriedText(o) {
    return (`carries ${o.after.toFixed(2)} of an order charge of ${o.whole.toFixed(2)} — ` +
        `the difference would be collected twice`);
}
function netByCharge(rows) {
    const delta = new Map();
    for (const r of rows) {
        if (r.srcChargeId) {
            const amount = new client_1.Prisma.Decimal(r.amount).toDecimalPlaces(2);
            delta.set(r.srcChargeId, (delta.get(r.srcChargeId) ?? new client_1.Prisma.Decimal(0)).plus(amount));
        }
    }
    return delta;
}
async function takenByOtherBills(tx, ids, billId) {
    const others = await tx.$queryRaw `
      SELECT c.cd_src_cd_id, SUM(ABS(c.cd_amount)) AS taken
        FROM public.txn_charge_detail c
        JOIN sales.sale_bill b ON b.sb_id = c.cd_doc_id AND b.sb_acc_year = c.cd_acc_year
       WHERE c.cd_src_cd_id = ANY(${ids}::uuid[]) AND c.cd_doc_type = 'INVOICE'
         AND c.cd_is_deleted = false
         AND b.sb_status = 'POSTED' AND b.sb_is_deleted = false AND b.sb_id <> ${billId}::uuid
       GROUP BY c.cd_src_cd_id`;
    return new Map(others.map((o) => [o.cd_src_cd_id, new client_1.Prisma.Decimal(o.taken)]));
}
//# sourceMappingURL=charge-carry.service.js.map