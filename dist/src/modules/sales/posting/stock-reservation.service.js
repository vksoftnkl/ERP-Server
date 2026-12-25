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
exports.StockReservationService = void 0;
exports.netOrderLineMoves = netOrderLineMoves;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const stock_voucher_posting_helper_1 = require("../../stocks/stock-voucher/stock-voucher-posting.helper");
const sales_doc_utils_1 = require("./sales-doc.utils");
function netOrderLineMoves(entries) {
    const byLine = new Map();
    for (const e of entries) {
        const key = `${e.docId}|${e.lineNo}|${e.droppedItemId ?? ''}`;
        const seen = byLine.get(key);
        if (seen) {
            seen.baseQty = seen.baseQty.plus(e.baseQty);
        }
        else {
            byLine.set(key, { ...e });
        }
    }
    return [...byLine.values()].filter((m) => !m.baseQty.toDecimalPlaces(4).isZero());
}
let StockReservationService = class StockReservationService {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async reserve(tx, doc, lines, actor, now) {
        const reserved = new Map();
        const warnings = [];
        for (const line of lines) {
            const want = (0, sales_doc_utils_1.round4)(line.qty);
            if (want <= 0) {
                continue;
            }
            if (!line.godownId) {
                warnings.push({
                    code: 'SALES_RESERVE_SHORT',
                    line: line.lineNo,
                    short: want,
                    message: `Line ${line.lineNo}: no godown on the line, nothing reserved`,
                });
                continue;
            }
            const [unit] = await tx.$queryRaw `
        SELECT COALESCE(base.iuc_id, iuc.iuc_id) AS base_iuc_id, iuc.iuc_to_base_factor
          FROM inventory.item_unit_conversion iuc
          LEFT JOIN LATERAL (
            SELECT b.iuc_id FROM inventory.item_unit_conversion b
             WHERE b.iuc_item_id = iuc.iuc_item_id AND b.iuc_is_base_unit = true
               AND b.iuc_is_deleted = false
             ORDER BY b.iuc_unit_slno LIMIT 1
          ) base ON true
         WHERE iuc.iuc_id = ${line.itemUnitId}::uuid`;
            const factor = Number(unit?.iuc_to_base_factor ?? 1) || 1;
            let wantBase = (0, sales_doc_utils_1.round4)(want * factor);
            await tx.$executeRaw `
        UPDATE stock.stock_reservation
           SET srv_released_qty = srv_reserved_qty - srv_consumed_qty, srv_status = 'RELEASED',
               srv_closed_on = ${now}, srv_close_reason = 'Re-reserved', srv_modified_on = ${now}, srv_modified_by = ${actor}
         WHERE srv_src_doc_type = ${doc.docType} AND srv_src_doc_id = ${doc.docId}::uuid AND srv_line_no = ${line.lineNo}
           AND srv_status IN ('OPEN', 'PARTIAL') AND srv_is_deleted = false`;
            await (0, stock_voucher_posting_helper_1.refreshReserved)(tx, (0, stock_voucher_posting_helper_1.reservationHoldingsOf)(doc.docType, doc.docId), actor, now);
            const holdings = await tx.$queryRaw `
        SELECT b.sbl_lot_id, b.sbl_available_qty AS free
          FROM stock.stock_balance b
          JOIN stock.stock_lot l ON l.slt_id = b.sbl_lot_id
         WHERE b.sbl_company_id = ${doc.companyId}::uuid AND b.sbl_branch_id = ${doc.branchId}::uuid
           AND b.sbl_godown_id = ${line.godownId}::uuid AND b.sbl_item_id = ${line.itemId}::uuid
           AND b.sbl_bucket = ${line.bucket ?? 'SALEABLE'} AND b.sbl_is_deleted = false
         ORDER BY l.slt_expiry_date NULLS LAST, b.sbl_first_in_date NULLS LAST`;
            let got = 0;
            for (const h of holdings) {
                if (wantBase <= 0) {
                    break;
                }
                const free = (0, sales_doc_utils_1.round4)(Number(h.free ?? 0));
                if (free <= 0) {
                    continue;
                }
                const take = Math.min(free, wantBase);
                await tx.$executeRaw `
          INSERT INTO stock.stock_reservation (
            srv_company_id, srv_branch_id, srv_tenant_id, srv_acc_year, srv_godown_id, srv_item_id, srv_lot_id,
            srv_base_uom_id, srv_bucket, srv_src_module, srv_src_doc_type, srv_src_doc_id, srv_src_acc_year,
            srv_src_refno, srv_line_no, srv_reserved_qty, srv_reserved_on, srv_expires_on, srv_status, srv_created_on, srv_created_by
          ) VALUES (
            ${doc.companyId}::uuid, ${doc.branchId}::uuid, ${doc.tenantId ?? null}::uuid, ${doc.accYear}::char(9),
            ${line.godownId}::uuid, ${line.itemId}::uuid, ${h.sbl_lot_id}::uuid, ${unit.base_iuc_id}::uuid,
            ${line.bucket ?? 'SALEABLE'}, 'SALES', ${doc.docType}, ${doc.docId}::uuid, ${doc.accYear}::char(9),
            ${doc.refno}, ${line.lineNo}, ${take}::numeric, ${now}, ${line.expiresOn ?? null}, 'OPEN', ${now}, ${actor}
          )`;
                wantBase = (0, sales_doc_utils_1.round4)(wantBase - take);
                got = (0, sales_doc_utils_1.round4)(got + take);
            }
            await (0, stock_voucher_posting_helper_1.ensureBalanceRows)(tx, (0, stock_voucher_posting_helper_1.reservationHoldingsOf)(doc.docType, doc.docId), actor);
            await (0, stock_voucher_posting_helper_1.refreshReserved)(tx, (0, stock_voucher_posting_helper_1.reservationHoldingsOf)(doc.docType, doc.docId), actor, now);
            reserved.set(line.lineId, (0, sales_doc_utils_1.round4)(got / factor));
            if (wantBase > 0.0005) {
                const short = (0, sales_doc_utils_1.round4)(wantBase / factor);
                warnings.push({
                    code: 'SALES_RESERVE_SHORT',
                    line: line.lineNo,
                    short,
                    message: `Line ${line.lineNo}: only ${(0, sales_doc_utils_1.round4)(got / factor)} of ${want} could be reserved (${short} short)`,
                });
            }
        }
        return { reserved, warnings };
    }
    async release(tx, doc, reason, actor, now) {
        const released = await tx.$executeRaw `
      UPDATE stock.stock_reservation
         SET srv_released_qty = srv_reserved_qty - srv_consumed_qty, srv_status = 'RELEASED',
             srv_closed_on = ${now}, srv_close_reason = ${reason}, srv_modified_on = ${now}, srv_modified_by = ${actor}
       WHERE srv_src_doc_type = ${doc.docType} AND srv_src_doc_id = ${doc.docId}::uuid
         AND srv_status IN ('OPEN', 'PARTIAL') AND srv_is_deleted = false
         AND (${doc.lineNo ?? null}::int IS NULL OR srv_line_no = ${doc.lineNo ?? null}::int)`;
        if (released > 0) {
            await (0, stock_voucher_posting_helper_1.refreshReserved)(tx, (0, stock_voucher_posting_helper_1.reservationHoldingsOf)(doc.docType, doc.docId), actor, now);
        }
        return released;
    }
    async consume(tx, order, baseQty, actor, now) {
        const unheld = [];
        let left = new client_1.Prisma.Decimal(baseQty).toDecimalPlaces(4);
        if (left.isZero()) {
            return unheld;
        }
        const giveBack = left.isNegative();
        const dropped = order.droppedItemId ?? null;
        if (dropped && !giveBack) {
            return unheld;
        }
        const found = await tx.$queryRaw `
      SELECT r.srv_id, r.srv_acc_year, r.srv_src_module, r.srv_lot_id, r.srv_godown_id, r.srv_bucket,
             r.srv_status, r.srv_reserved_qty, r.srv_consumed_qty, r.srv_released_qty
        FROM stock.stock_reservation r
        JOIN stock.stock_lot l ON l.slt_id = r.srv_lot_id
       WHERE r.srv_src_doc_type = 'SALES_ORDER' AND r.srv_src_doc_id = ${order.docId}::uuid AND r.srv_line_no = ${order.lineNo}
         AND r.srv_is_deleted = false
         AND (r.srv_status IN ('OPEN', 'PARTIAL', 'CONSUMED')
              OR (${giveBack}::boolean AND r.srv_status = 'RELEASED' AND r.srv_consumed_qty > 0))
         AND (${dropped}::uuid IS NULL
              OR (r.srv_item_id = ${dropped}::uuid AND r.srv_status IN ('CONSUMED', 'RELEASED')))
       ORDER BY (r.srv_status = 'RELEASED'), l.slt_expiry_date NULLS LAST, r.srv_reserved_on
       FOR UPDATE OF r`;
        const rows = found.map((r) => ({
            id: r.srv_id,
            accYear: r.srv_acc_year,
            key: [r.srv_acc_year, r.srv_src_module, r.srv_lot_id, r.srv_godown_id, r.srv_bucket].join('|'),
            status: r.srv_status,
            reserved: new client_1.Prisma.Decimal(r.srv_reserved_qty),
            consumed: new client_1.Prisma.Decimal(r.srv_consumed_qty),
            released: new client_1.Prisma.Decimal(r.srv_released_qty),
        }));
        const liveOn = (row) => rows.find((o) => o !== row && o.key === row.key && LIVE.has(o.status));
        for (const r of rows) {
            if (left.isZero()) {
                break;
            }
            if (!giveBack) {
                const room = r.reserved.minus(r.consumed).minus(r.released);
                if (room.lte(0)) {
                    continue;
                }
                const take = client_1.Prisma.Decimal.min(room, left);
                left = left.minus(take);
                await this.writeConsumed(tx, r, r.consumed.plus(take), actor, now);
                continue;
            }
            if (r.consumed.lte(0)) {
                continue;
            }
            const give = client_1.Prisma.Decimal.min(r.consumed, left.negated());
            const live = dropped || LIVE.has(r.status) ? undefined : liveOn(r);
            if (live) {
                left = left.plus(give);
                await this.releaseGiveBack(tx, r, give, HANDED_OVER_REASON, actor, now);
                await this.holdMore(tx, live, give, actor, now);
                continue;
            }
            if (dropped || r.status === 'RELEASED') {
                if (!dropped) {
                    unheld.push({
                        docId: order.docId,
                        lineNo: order.lineNo,
                        srvId: r.id,
                        accYear: r.accYear,
                        qty: give,
                    });
                }
                left = left.plus(give);
                await this.releaseGiveBack(tx, r, give, RELEASED_GIVE_BACK_REASON, actor, now);
                continue;
            }
            left = left.plus(give);
            await this.writeConsumed(tx, r, r.consumed.minus(give), actor, now);
        }
        if (rows.length > 0) {
            await (0, stock_voucher_posting_helper_1.refreshReserved)(tx, (0, stock_voucher_posting_helper_1.reservationHoldingsOf)('SALES_ORDER', order.docId), actor, now);
        }
        return unheld;
    }
    async rehold(tx, givenBack, actor, now) {
        const touched = new Set();
        for (const g of givenBack) {
            const [line] = await tx.$queryRaw `
        SELECT i.soi_pending_qty * u.iuc_to_base_factor
               - COALESCE((SELECT SUM(s.srv_open_qty) FROM stock.stock_reservation s
                            WHERE s.srv_src_doc_type = 'SALES_ORDER' AND s.srv_src_doc_id = i.soi_order_id
                              AND s.srv_line_no = i.soi_line_no AND s.srv_is_deleted = false
                              AND s.srv_status IN ('OPEN', 'PARTIAL')), 0) AS room
          FROM sales.sale_order_item i
          JOIN sales.sale_order o ON o.so_id = i.soi_order_id AND o.so_acc_year = i.soi_acc_year
          JOIN inventory.item_unit_conversion u ON u.iuc_id = i.soi_item_unit_id
         WHERE i.soi_order_id = ${g.docId}::uuid AND i.soi_line_no = ${g.lineNo}
           AND i.soi_is_deleted = false AND COALESCE(i.soi_cancelled_qty, 0) = 0
           AND o.so_is_deleted = false AND o.so_status IN ('CONFIRMED', 'PARTIAL')`;
            const qty = client_1.Prisma.Decimal.min(g.qty, line?.room ?? 0).toDecimalPlaces(4);
            if (qty.lte(0)) {
                continue;
            }
            const [live] = await tx.$queryRaw `
        SELECT l.srv_id, l.srv_acc_year
          FROM stock.stock_reservation l
          JOIN stock.stock_reservation r
            ON r.srv_id = ${g.srvId}::uuid AND r.srv_acc_year = ${g.accYear}::char(9)
           AND l.srv_acc_year = r.srv_acc_year AND l.srv_src_module = r.srv_src_module
           AND l.srv_src_doc_type = r.srv_src_doc_type AND l.srv_src_doc_id = r.srv_src_doc_id
           AND l.srv_line_no = r.srv_line_no AND l.srv_lot_id = r.srv_lot_id
           AND l.srv_godown_id = r.srv_godown_id AND l.srv_bucket = r.srv_bucket
         WHERE l.srv_status IN ('OPEN', 'PARTIAL') AND l.srv_is_deleted = false
         FOR UPDATE OF l`;
            if (live) {
                await tx.$executeRaw `
          UPDATE stock.stock_reservation
             SET srv_reserved_qty = srv_reserved_qty + ${qty}::numeric,
                 srv_modified_on = ${now}, srv_modified_by = ${actor}
           WHERE srv_id = ${live.srv_id}::uuid AND srv_acc_year = ${live.srv_acc_year}::char(9)`;
            }
            else {
                await tx.$executeRaw `
          UPDATE stock.stock_reservation
             SET srv_released_qty = srv_released_qty - ${qty}::numeric,
                 srv_status = CASE WHEN srv_consumed_qty > 0 THEN 'PARTIAL' ELSE 'OPEN' END,
                 srv_closed_on = NULL, srv_close_reason = NULL,
                 srv_modified_on = ${now}, srv_modified_by = ${actor}
           WHERE srv_id = ${g.srvId}::uuid AND srv_acc_year = ${g.accYear}::char(9)`;
            }
            touched.add(g.docId);
        }
        for (const docId of touched) {
            await (0, stock_voucher_posting_helper_1.refreshReserved)(tx, (0, stock_voucher_posting_helper_1.reservationHoldingsOf)('SALES_ORDER', docId), actor, now);
        }
    }
    async renumberLines(tx, soId, moves, actor, now) {
        await tx.$executeRaw `
      UPDATE stock.stock_reservation r
         SET srv_line_no = m.to_no, srv_modified_on = ${now}, srv_modified_by = ${actor}
        FROM unnest(${moves.map((m) => m.from)}::int[], ${moves.map((m) => m.to)}::int[],
                    ${moves.map((m) => m.itemId)}::uuid[]) AS m(from_no, to_no, item_id)
       WHERE r.srv_src_doc_type = 'SALES_ORDER' AND r.srv_src_doc_id = ${soId}::uuid
         AND r.srv_line_no = m.from_no AND r.srv_item_id = m.item_id
         AND r.srv_status IN ('CONSUMED', 'RELEASED') AND r.srv_is_deleted = false`;
    }
    async rederiveOrderLines(tx, soId, lineNos, actor, now) {
        const unheld = [];
        const nos = [...new Set(lineNos.filter((n) => Number.isInteger(n)))];
        if (nos.length === 0) {
            return unheld;
        }
        const rows = await tx.$queryRaw `
      SELECT o.soi_line_no AS line_no,
             COALESCE((SELECT SUM(b.sbi_bill_qty * COALESCE(NULLIF(b.sbi_to_base_factor, 0), 1))
                         FROM sales.sale_bill_item b
                         JOIN sales.sale_bill bh ON bh.sb_id = b.sbi_bill_id AND bh.sb_acc_year = b.sbi_acc_year
                         LEFT JOIN sales.sale_order_item x
                                ON x.soi_id = b.sbi_src_item_id AND x.soi_order_id = o.soi_order_id
                        WHERE b.sbi_src_doc_type = 'SALES_ORDER' AND b.sbi_is_deleted = false
                          AND bh.sb_is_deleted = false AND bh.sb_status = 'POSTED'
                          AND b.sbi_src_doc_id IN (o.soi_order_id, o.soi_id)
                          AND CASE
                                WHEN x.soi_id = o.soi_id OR b.sbi_src_doc_id = o.soi_id THEN true
                                WHEN x.soi_id IS NOT NULL
                                  THEN x.soi_is_deleted AND x.soi_line_no = o.soi_line_no
                                       AND x.soi_item_id = o.soi_item_id
                                       AND x.soi_item_unit_id = o.soi_item_unit_id
                                ELSE b.sbi_src_doc_line_no = o.soi_line_no END), 0)
           + COALESCE((SELECT SUM(d.sdi_dc_qty * COALESCE(NULLIF(d.sdi_to_base_factor, 0), 1))
                         FROM sales.sale_dc_item d
                         JOIN sales.sale_dc h ON h.sdc_id = d.sdi_dc_id AND h.sdc_acc_year = d.sdi_acc_year
                        WHERE d.sdi_src_item_id = o.soi_id AND d.sdi_src_doc_type = 'SALES_ORDER'
                          AND d.sdi_is_deleted = false AND h.sdc_is_deleted = false
                          AND h.sdc_status = 'POSTED'), 0)
           - COALESCE((SELECT SUM(r.sdri_return_qty * COALESCE(NULLIF(r.sdri_to_base_factor, 0), 1))
                         FROM sales.sale_dc_return_item r
                         JOIN sales.sale_dc_return rh ON rh.sdr_id = r.sdri_return_id AND rh.sdr_acc_year = r.sdri_acc_year
                         JOIN sales.sale_dc_item d ON d.sdi_id = r.sdri_dc_item_id AND d.sdi_acc_year = r.sdri_dc_acc_year
                        WHERE d.sdi_src_item_id = o.soi_id AND d.sdi_src_doc_type = 'SALES_ORDER'
                          AND d.sdi_is_deleted = false AND r.sdri_is_deleted = false
                          AND rh.sdr_is_deleted = false AND rh.sdr_status = 'POSTED'), 0) AS target,
             COALESCE((SELECT SUM(s.srv_consumed_qty) FROM stock.stock_reservation s
                        WHERE s.srv_src_doc_type = 'SALES_ORDER' AND s.srv_src_doc_id = o.soi_order_id
                          AND s.srv_line_no = o.soi_line_no AND s.srv_is_deleted = false), 0) AS consumed
        FROM sales.sale_order_item o
       WHERE o.soi_order_id = ${soId}::uuid AND o.soi_line_no = ANY(${nos}::int[])
         AND o.soi_is_deleted = false
       ORDER BY o.soi_line_no`;
        for (const r of rows ?? []) {
            if (typeof r?.line_no !== 'number') {
                continue;
            }
            const delta = new client_1.Prisma.Decimal(r.target ?? 0)
                .toDecimalPlaces(4)
                .minus(new client_1.Prisma.Decimal(r.consumed ?? 0).toDecimalPlaces(4));
            if (!delta.isZero()) {
                unheld.push(...((await this.consume(tx, { docId: soId, lineNo: r.line_no }, delta, actor, now)) ??
                    []));
            }
        }
        return unheld;
    }
    async writeConsumed(tx, r, next, actor, now) {
        const status = reservationStatus(r.reserved, next, r.released);
        await tx.$executeRaw `
      UPDATE stock.stock_reservation
         SET srv_consumed_qty = ${next}::numeric, srv_status = ${status},
             srv_closed_on = CASE WHEN ${status} IN ('CONSUMED', 'RELEASED') THEN ${now} ELSE NULL END,
             srv_modified_on = ${now}, srv_modified_by = ${actor}
       WHERE srv_id = ${r.id}::uuid AND srv_acc_year = ${r.accYear}::char(9)`;
        r.consumed = next;
        r.status = status;
    }
    async releaseGiveBack(tx, from, give, reason, actor, now) {
        const consumed = from.consumed.minus(give);
        const released = from.released.plus(give);
        const status = reservationStatus(from.reserved, consumed, released);
        await tx.$executeRaw `
      UPDATE stock.stock_reservation
         SET srv_consumed_qty = ${consumed}::numeric, srv_released_qty = ${released}::numeric,
             srv_status = ${status}, srv_closed_on = COALESCE(srv_closed_on, ${now}),
             srv_close_reason = COALESCE(srv_close_reason, ${reason}),
             srv_modified_on = ${now}, srv_modified_by = ${actor}
       WHERE srv_id = ${from.id}::uuid AND srv_acc_year = ${from.accYear}::char(9)`;
        from.consumed = consumed;
        from.released = released;
        from.status = status;
    }
    async holdMore(tx, to, give, actor, now) {
        const reserved = to.reserved.plus(give);
        const toStatus = reservationStatus(reserved, to.consumed, to.released);
        await tx.$executeRaw `
      UPDATE stock.stock_reservation
         SET srv_reserved_qty = ${reserved}::numeric, srv_status = ${toStatus},
             srv_modified_on = ${now}, srv_modified_by = ${actor}
       WHERE srv_id = ${to.id}::uuid AND srv_acc_year = ${to.accYear}::char(9)`;
        to.reserved = reserved;
        to.status = toStatus;
    }
};
exports.StockReservationService = StockReservationService;
exports.StockReservationService = StockReservationService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], StockReservationService);
const LIVE = new Set(['OPEN', 'PARTIAL']);
const HANDED_OVER_REASON = 'Bill cancelled: quantity returned to the newer hold';
const RELEASED_GIVE_BACK_REASON = 'Bill quantity given back after the hold was released';
function reservationStatus(reserved, consumed, released) {
    if (consumed.plus(released).gte(reserved)) {
        return released.gt(0) ? 'RELEASED' : 'CONSUMED';
    }
    return consumed.gt(0) ? 'PARTIAL' : 'OPEN';
}
//# sourceMappingURL=stock-reservation.service.js.map