"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.orderLineOf = orderLineOf;
exports.billedByOrderLine = billedByOrderLine;
exports.orderLineStandings = orderLineStandings;
const client_1 = require("@prisma/client");
function orderLineOf(lines, at) {
    const byId = (id) => id ? lines.find((l) => l.soiId === id) : undefined;
    const named = byId(at.soiId) ?? byId(at.docId);
    if (named) {
        if (!named.soiIsDeleted) {
            return named;
        }
        return lines.find((l) => !l.soiIsDeleted && keyedAgain(named, l)) ?? named;
    }
    if (at.lineNo === null || at.lineNo === undefined) {
        return null;
    }
    const numbered = lines.filter((l) => l.soiLineNo === at.lineNo);
    return numbered.find((l) => !l.soiIsDeleted) ?? numbered.at(-1) ?? null;
}
function keyedAgain(gone, line) {
    return (line.soiLineNo === gone.soiLineNo &&
        line.soiItemId === gone.soiItemId &&
        line.soiItemUnitId === gone.soiItemUnitId);
}
function billedByOrderLine(billed, lines) {
    const out = new Map();
    for (const b of billed) {
        const line = orderLineOf(lines, {
            soiId: b.sbiSrcItemId,
            docId: b.sbiSrcDocId,
            lineNo: b.sbiSrcDocLineNo,
        });
        if (!line) {
            continue;
        }
        const sum = out.get(line.soiId);
        const qty = new client_1.Prisma.Decimal(b.sbiNetQty ?? 0);
        const amt = new client_1.Prisma.Decimal(b.sbiNetAmt ?? 0);
        out.set(line.soiId, { qty: sum ? sum.qty.plus(qty) : qty, amt: sum ? sum.amt.plus(amt) : amt });
    }
    return out;
}
async function orderLineStandings(tx, soiIds) {
    const ids = [...new Set(soiIds.filter((id) => !!id))];
    if (ids.length === 0) {
        return new Map();
    }
    const rows = await tx.$queryRaw `
    SELECT o.soi_id, o.soi_order_id, o.soi_line_no, o.soi_item_id,
           CASE WHEN o.soi_is_deleted = false THEN o.soi_id
                ELSE (SELECT n.soi_id FROM sales.sale_order_item n
                       WHERE n.soi_order_id = o.soi_order_id AND n.soi_acc_year = o.soi_acc_year
                         AND n.soi_is_deleted = false AND n.soi_line_no = o.soi_line_no
                         AND n.soi_item_id = o.soi_item_id
                         AND n.soi_item_unit_id = o.soi_item_unit_id
                       LIMIT 1) END AS soi_stands_as
      FROM sales.sale_order_item o
     WHERE o.soi_id = ANY(${ids}::uuid[])`;
    return new Map((rows ?? [])
        .filter((r) => typeof r?.soi_id === 'string' && typeof r.soi_line_no === 'number')
        .map((r) => [
        r.soi_id,
        {
            soiId: r.soi_stands_as ?? r.soi_id,
            soId: r.soi_order_id,
            lineNo: r.soi_line_no,
            itemId: r.soi_item_id,
            dropped: r.soi_stands_as === null,
        },
    ]));
}
//# sourceMappingURL=order-line-source.js.map