"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHARGE_LABEL = void 0;
exports.rolesNotWorked = rolesNotWorked;
exports.autoChargeRefusals = autoChargeRefusals;
const client_1 = require("@prisma/client");
const sale_bill_error_codes_1 = require("./types/sale-bill-error-codes");
const bill_auto_charges_1 = require("./bill-auto-charges");
const bill_auto_charges_reader_1 = require("./bill-auto-charges.reader");
const ZERO = new client_1.Prisma.Decimal(0);
exports.CHARGE_LABEL = {
    FREIGHT: 'Freight',
    LOADING: 'Loading',
    UNLOADING: 'Unloading',
};
const HEADER_FIELD = {
    FREIGHT: 'sbFreightAmt',
    LOADING: 'sbLoadAmt',
    UNLOADING: 'sbUnloadAmt',
};
const LINE_FIELDS = {
    FREIGHT: [
        { key: 'freightQty', field: 'sbiFreightQty', places: 3 },
        { key: 'freightAmt', field: 'sbiFreightAmt', places: 2 },
    ],
    LOADING: [
        { key: 'loadQty', field: 'sbiLoadQty', places: 3 },
        { key: 'loadAmt', field: 'sbiLoadAmt', places: 2 },
    ],
    UNLOADING: [
        { key: 'unloadQty', field: 'sbiUnloadQty', places: 3 },
        { key: 'unloadAmt', field: 'sbiUnloadAmt', places: 2 },
    ],
};
const LINE_AMOUNT = {
    FREIGHT: 'freightAmt',
    LOADING: 'loadAmt',
    UNLOADING: 'unloadAmt',
};
function withGoods(c) {
    return c.beforeTax && !c.taxApl && !c.taxCode;
}
const isAdded = (c) => ['', 'ADD'].includes((c.type ?? '').trim().toUpperCase());
const liveRows = (bill, role) => bill.charges.filter((c) => c.role === role && !c.amount.isZero());
function rolesNotWorked(bill) {
    const skip = new Set();
    const carried = new Set();
    for (const c of bill.charges) {
        if (!c.role || c.amount.isZero())
            continue;
        if (c.srcCdId) {
            carried.add(c.role);
            skip.add(c.role);
        }
        else if ((0, bill_auto_charges_reader_1.isTypedMethod)(c.method)) {
            skip.add(c.role);
        }
    }
    return { skip, carried };
}
function autoChargeRefusals(input) {
    const { bill, expected } = input;
    if (!bill.stamped) {
        return [];
    }
    const out = [];
    const rowWrong = (role, why, extra = {}) => out.push({
        code: sale_bill_error_codes_1.SaleBillErrorCode.CHARGE_ROW_WRONG,
        message: `${exports.CHARGE_LABEL[role]}: ${why}`,
        field: 'charges',
        params: { charge: exports.CHARGE_LABEL[role] },
        ...extra,
    });
    const mayType = (row) => input.canEditRate || input.storedCharges.some((was) => sameTyped(was, row));
    const postedWith = (row) => input.postedCharges.some((was) => was.srcCdId === row.srcCdId && was.role === row.role && row.amount.lte(was.amount));
    const lineFigure = (role) => bill.lines.find((l) => LINE_FIELDS[role].some((f) => !l[f.key].isZero()));
    for (const role of bill_auto_charges_1.AUTO_ROLES) {
        const rows = liveRows(bill, role);
        const row = rows[0];
        const rowAmt = rows.reduce((sum, r) => sum.plus(r.amount), ZERO);
        const sources = new Set(rows.map((r) => r.srcCdId).filter(Boolean));
        if (rows.length > 1 && sources.size !== rows.length) {
            rowWrong(role, `${rows.length} rows of one charge`);
            continue;
        }
        if (!rows.every(withGoods)) {
            rowWrong(role, 'the row must be before tax, taxed with the goods (no GST of its own)');
            continue;
        }
        if (!rows.every(isAdded)) {
            rowWrong(role, 'the row must be added to the bill (type ADD), not deducted');
            continue;
        }
        if (!bill.on[role]) {
            const line = lineFigure(role);
            if (row || line || !bill.header[role].isZero()) {
                rowWrong(role, line
                    ? `line ${line.lineNo} carries a figure with the tick off`
                    : 'a figure with the tick off', line ? { line: line.lineNo, field: 'items' } : {});
            }
            continue;
        }
        const headerIsRow = () => {
            if (!bill.header[role].eq(rowAmt)) {
                rowWrong(role, `the header (${fmt(bill.header[role], 2)}) is not the row (${fmt(rowAmt, 2)})`, { field: HEADER_FIELD[role] });
            }
        };
        const linesAreZero = () => {
            const line = lineFigure(role);
            if (line) {
                rowWrong(role, `line ${line.lineNo} carries a figure for a typed or carried charge`, {
                    line: line.lineNo,
                    field: 'items',
                });
            }
        };
        const heldBefore = (r) => [...input.storedCharges, ...input.postedCharges].some((was) => was.srcCdId === r.srcCdId && was.role === r.role && !was.amount.isZero());
        if (rows.some((r) => r.srcCdId && !heldBefore(r))) {
            rowWrong(role, 'it is no longer carried from the order’s charge: the bill works it out from the order lines');
            continue;
        }
        if ((0, bill_auto_charges_1.calcOfRole)(bill.calc, role) === 'manual') {
            headerIsRow();
            continue;
        }
        if (row?.srcCdId) {
            const fromThisBillsOrder = (r) => {
                const src = input.sources.get(r.srcCdId);
                return (!!src &&
                    (src.live || postedWith(r)) &&
                    src.docType === 'ORDER' &&
                    src.role === role &&
                    bill.orderIds.has(src.docId));
            };
            if (!rows.every(fromThisBillsOrder)) {
                rowWrong(role, 'the carried row does not name a live order row of the same charge on this bill');
                continue;
            }
            linesAreZero();
            headerIsRow();
            if (rows.some((r) => (r.carryBasis ?? '').toUpperCase() === 'MANUAL' && !mayType(r))) {
                out.push(typedNotAllowed(role));
            }
            continue;
        }
        if (row && (0, bill_auto_charges_reader_1.isTypedMethod)(row.method)) {
            if (!mayType(row)) {
                out.push(typedNotAllowed(role));
                continue;
            }
            linesAreZero();
            headerIsRow();
            continue;
        }
        const exp = {
            FREIGHT: expected.freight,
            LOADING: expected.loading,
            UNLOADING: expected.unloading,
        }[role];
        let linesTotal = ZERO;
        bill.lines.forEach((line, i) => {
            const want = expected.items[i];
            linesTotal = linesTotal.plus(line[LINE_AMOUNT[role]]);
            if (!want)
                return;
            if (role === 'FREIGHT' && line.hasFreight !== want.hasFreight) {
                out.push(changed(role, yesNo(want.hasFreight), yesNo(line.hasFreight), 'sbiHasFreight', line.lineNo));
            }
            for (const f of LINE_FIELDS[role]) {
                if (!line[f.key].eq(want[f.key])) {
                    out.push(changed(role, fmt(want[f.key], f.places), fmt(line[f.key], f.places), f.field, line.lineNo));
                }
            }
        });
        if (!rowAmt.eq(exp.amount)) {
            out.push(changed(role, fmt(exp.amount, 2), fmt(rowAmt, 2), 'cdAmount'));
        }
        if (!bill.header[role].eq(exp.amount)) {
            out.push(changed(role, fmt(exp.amount, 2), fmt(bill.header[role], 2), HEADER_FIELD[role]));
        }
        if (!rowAmt.eq(linesTotal)) {
            rowWrong(role, `the row (${fmt(rowAmt, 2)}) is not the sum of its lines (${fmt(linesTotal, 2)})`);
        }
        headerIsRow();
    }
    const hasBeforeTaxDeduct = bill.charges.some((c) => c.beforeTax && (c.type ?? '').toUpperCase() === 'DEDUCT' && !c.amount.isZero());
    if (!hasBeforeTaxDeduct) {
        for (const line of bill.lines) {
            const roles = line.freightAmt.plus(line.loadAmt).plus(line.unloadAmt);
            if (roles.gt(0) && (line.chrgBeforeTax ?? ZERO).lt(roles)) {
                const role = !line.freightAmt.isZero()
                    ? 'FREIGHT'
                    : !line.loadAmt.isZero()
                        ? 'LOADING'
                        : 'UNLOADING';
                rowWrong(role, `line ${line.lineNo}: before-tax charges ${fmt(line.chrgBeforeTax ?? ZERO, 2)} are less than its freight + loading + unloading ${fmt(roles, 2)}`, { line: line.lineNo, field: 'sbiChrgBeforeTax' });
            }
        }
    }
    return out;
}
function typedAs(c) {
    if (c.srcCdId) {
        return (c.carryBasis ?? '').toUpperCase() === 'MANUAL' ? `MANUAL|${c.srcCdId}` : null;
    }
    return (0, bill_auto_charges_reader_1.isTypedMethod)(c.method) ? 'FIXED' : null;
}
function sameTyped(was, now) {
    const how = typedAs(now);
    return how !== null && typedAs(was) === how && was.role === now.role && was.amount.eq(now.amount);
}
function typedNotAllowed(role) {
    return {
        code: sale_bill_error_codes_1.SaleBillErrorCode.CHARGE_TYPED_NOT_ALLOWED,
        message: `You may not type the ${exports.CHARGE_LABEL[role]} amount yourself`,
        field: 'charges',
        params: { charge: exports.CHARGE_LABEL[role] },
    };
}
function changed(role, expected, sent, field, line) {
    const lineText = line === undefined ? '' : ` on line ${line}`;
    return {
        code: sale_bill_error_codes_1.SaleBillErrorCode.CHARGE_CHANGED,
        message: `${exports.CHARGE_LABEL[role]} is now ${expected}, not ${sent}${lineText}`,
        field,
        ...(line === undefined ? {} : { line }),
        params: {
            charge: exports.CHARGE_LABEL[role],
            expected,
            sent,
            lineText,
            ...(line === undefined ? {} : { line }),
        },
    };
}
const yesNo = (v) => (v ? 'Yes' : 'No');
function fmt(v, places) {
    return v.toFixed(places, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
//# sourceMappingURL=bill-auto-charges.rule.js.map