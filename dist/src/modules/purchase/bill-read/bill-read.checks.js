"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BR = void 0;
exports.settleDiscount = settleDiscount;
exports.checkLineArithmetic = checkLineArithmetic;
exports.checkTotals = checkTotals;
exports.closeTotals = closeTotals;
exports.checkSerials = checkSerials;
exports.checkGstin = checkGstin;
exports.applyQr = applyQr;
const client_1 = require("@prisma/client");
const bill_read_text_1 = require("./bill-read.text");
const bill_read_table_1 = require("./bill-read.table");
exports.BR = {
    LINE_AMOUNT: 'BR_LINE_AMOUNT',
    DECIMAL_POINT: 'BR_DECIMAL_POINT',
    DIGIT_DOUBT: 'BR_DIGIT_DOUBT',
    CELL_FROM_OTHERS: 'BR_CELL_FROM_OTHERS',
    CELL_UNREAD: 'BR_CELL_UNREAD',
    TOTAL_SUM: 'BR_TOTAL_SUM',
    LINES_TOTAL: 'BR_LINES_TOTAL',
    TAX_SUM: 'BR_TAX_SUM',
    LINE_MISSING: 'BR_LINE_MISSING',
    GST_RATE: 'BR_GST_RATE',
    GSTIN_CHECK: 'BR_GSTIN_CHECK',
    GSTIN_REPAIRED: 'BR_GSTIN_REPAIRED',
    GSTIN_STATE_TAX: 'BR_GSTIN_STATE_TAX',
    QR_DIFFERS: 'BR_QR_DIFFERS',
    QR_LINE_COUNT: 'BR_QR_LINE_COUNT',
    DATE_DOUBT: 'BR_DATE_DOUBT',
    NO_TABLE: 'BR_NO_TABLE',
    LAYOUT_MISMATCH: 'BR_LAYOUT_MISMATCH',
    TOTAL_FROM_WORDS: 'BR_TOTAL_FROM_WORDS',
};
const D = (v) => new client_1.Prisma.Decimal(v);
const money = (v) => D(v).toFixed(2);
const COST = { READ: 0, JOIN: 1, FIX: 2 };
const cands = (cell, read, zero = false) => {
    if (!cell)
        return [];
    const base = typeof cell.value === 'number' ? [{ v: cell.value, why: 'READ', cost: 0 }] : (read?.alts ?? []).map((a) => ({ v: a.value, why: a.why, cost: COST[a.why] }));
    if (!zero)
        return base;
    const out = [...base];
    for (const b of base) {
        const s = Number.isInteger(b.v) ? String(b.v) : b.v.toFixed(2);
        for (let i = 0; i < s.length; i++) {
            if (s[i] !== '6' && s[i] !== '8')
                continue;
            const v = Number(s.slice(0, i) + '0' + s.slice(i + 1));
            if (v > 0 && !out.some((c) => c.v === v))
                out.push({ v, why: 'ZERO', cost: b.cost + 2 });
        }
    }
    return out;
};
const valueOf = (cell) => (cell && typeof cell.value === 'number' ? cell.value : null);
function offer(checks, lineNo, key, c, raw) {
    checks.push({
        code: c.why === 'JOIN' ? exports.BR.DECIMAL_POINT : exports.BR.DIGIT_DOUBT, level: 'LOOK', lineNo, cells: [key],
        message: c.why === 'JOIN' ? `"${raw}" was read without its decimal point. ${money(c.v)} fits the arithmetic.`
            : c.why === 'ZERO' ? `"${raw}" does not fit the arithmetic; a 0 may have been read as 6 or 8. ${c.v} fits.` : `"${raw}" has a letter where a digit should be. ${c.v} fits the arithmetic.`,
        suggest: { cell: key, value: c.v },
    });
}
function settleDiscount(w) {
    const { cells } = w.line, c = cells.disc;
    if (!c || c.raw === '')
        return { pct: null, sure: true };
    if (typeof c.value !== 'number')
        return { pct: null, sure: false };
    const v = c.value;
    if (v === 0)
        return { pct: 0, sure: true };
    const none = () => { c.value = null; c.state = 'LOOK'; return { pct: null, sure: false }; };
    if (w.discPct)
        return v < 0 || v > 100 ? none() : { pct: v, sure: true };
    const q = valueOf(cells.qty), r = valueOf(cells.rate), a = valueOf(cells.amount), gst = valueOf(cells.gst);
    if (v > 0 && q !== null && r !== null && a !== null && q > 0 && r > 0) {
        const gross = D(q).times(r);
        const fits = (off, taxed) => { const net = gross.minus(off); return net.greaterThanOrEqualTo(0) && (taxed ? net.times(D(100).plus(gst)).div(100) : net).minus(a).abs().lessThanOrEqualTo(taxed ? '0.05' : '0.011'); };
        for (const taxed of gst ? [false, true] : [false]) {
            const ways = [];
            if (v <= 100 && (0, bill_read_table_1.lineAdds)(q, r, taxed ? D(a).times(100).div(D(100).plus(gst)).toNumber() : a, v, null))
                ways.push(D(v));
            if (fits(D(v), taxed))
                ways.push(D(v).times(100).div(gross));
            if (q !== 1 && fits(D(v).times(q), taxed))
                ways.push(D(v).times(100).div(r));
            if (!ways.length)
                continue;
            if (ways.some((p) => p.minus(ways[0]).abs().greaterThan('0.01')))
                break;
            const pct = ways[0].toNumber();
            c.value = [2, 3, 4].map((dp) => ways[0].toDecimalPlaces(dp).toNumber()).find((p) => (0, bill_read_table_1.lineAdds)(q, r, a, p, gst)) ?? ways[0].toDecimalPlaces(4).toNumber();
            if (!(0, bill_read_table_1.lineAdds)(q, r, a, c.value, gst))
                c.state = 'LOOK';
            return { pct, sure: true };
        }
    }
    if (v < 0 || v > 100)
        return none();
    if (c.state === 'OK')
        c.state = 'LOOK';
    return { pct: v, sure: false };
}
function checkLineArithmetic(work, checks) {
    for (const w of work) {
        const { cells, lineNo } = w.line;
        const q = cells.qty, r = cells.rate, a = cells.amount;
        for (const key of ['name', 'qty', 'rate', 'amount']) {
            const c = cells[key];
            if (c && c.value === null)
                c.state = 'ERROR';
        }
        const { pct: disc, sure: discSure } = settleDiscount(w);
        if (!q || !r || !a) {
            for (const c of [q, r, a])
                if (c && w.ocr && c.state === 'OK')
                    c.state = 'LOOK';
            continue;
        }
        const gst = valueOf(cells.gst);
        const Qz = cands(q, w.nums.qty, w.ocr).filter((c) => c.v > 0), Rz = cands(r, w.nums.rate, w.ocr).filter((c) => c.v > 0), Az = cands(a, w.nums.amount, w.ocr).filter((c) => c.v > 0);
        const Q = Qz.filter((c) => c.why !== 'ZERO'), R = Rz.filter((c) => c.why !== 'ZERO'), A = Az.filter((c) => c.why !== 'ZERO');
        const fits = [];
        for (const qc of Qz)
            for (const rc of Rz)
                for (const ac of Az)
                    if ((0, bill_read_table_1.lineAdds)(qc.v, rc.v, ac.v, disc, gst))
                        fits.push([qc, rc, ac]);
        const guesses = (f) => f.reduce((s, c) => s + c.cost, 0);
        if (fits.length) {
            const least = Math.min(...fits.map(guesses));
            const best = fits.filter((f) => guesses(f) === least);
            if (best.length === 1) {
                [['qty', q, best[0][0]], ['rate', r, best[0][1]], ['amount', a, best[0][2]]].forEach(([key, cell, c]) => {
                    if (c.why === 'READ')
                        cell.state = 'OK';
                    else {
                        cell.state = cell.value === null ? 'LOOK' : 'ERROR';
                        offer(checks, lineNo, key, c, cell.raw);
                    }
                });
                continue;
            }
        }
        const unread = [['qty', q, Q], ['rate', r, R], ['amount', a, A]].filter(([, , c]) => !c.length);
        if (unread.length === 1 && discSure) {
            const [key] = unread[0];
            const found = [];
            const factor = disc ? D(100).minus(disc).div(100) : D(1);
            if (key === 'qty')
                for (const rc of R)
                    for (const ac of A) {
                        const qv = D(ac.v).div(D(rc.v).times(factor));
                        const whole = qv.toDecimalPlaces(0);
                        if (whole.greaterThan(0) && whole.lessThan(100000) && (0, bill_read_table_1.lineAdds)(whole.toNumber(), rc.v, ac.v, disc, null))
                            found.push({ v: whole.toNumber(), r: rc, a: ac });
                    }
            if (key === 'rate')
                for (const qc of Q)
                    for (const ac of A) {
                        const rv = D(ac.v).div(D(qc.v).times(factor)).toDecimalPlaces(2);
                        if (rv.greaterThan(0) && (0, bill_read_table_1.lineAdds)(qc.v, rv.toNumber(), ac.v, disc, null))
                            found.push({ v: rv.toNumber(), q: qc, a: ac });
                    }
            if (key === 'amount' && !w.ocr)
                for (const qc of Q)
                    for (const rc of R)
                        if (qc.why === 'READ' && rc.why === 'READ')
                            found.push({ v: D(qc.v).times(rc.v).times(factor).toDecimalPlaces(2).toNumber(), q: qc, r: rc });
            if (found.length === 1) {
                const f = found[0];
                const others = key === 'qty' ? 'amount / rate' : key === 'rate' ? 'amount / qty' : 'qty x rate';
                checks.push({ code: exports.BR.CELL_FROM_OTHERS, level: 'LOOK', lineNo, cells: [key], message: `${key === 'qty' ? 'Qty' : key === 'rate' ? 'Rate' : 'Amount'} could not be read. ${others} gives ${key === 'qty' ? f.v : money(f.v)}.`, suggest: { cell: key, value: f.v } });
                [['qty', q, f.q], ['rate', r, f.r], ['amount', a, f.a]].forEach(([k, cell, c]) => {
                    if (!c)
                        return;
                    if (c.why !== 'READ') {
                        cell.state = 'LOOK';
                        offer(checks, lineNo, k, c, cell.raw);
                    }
                    else if (w.ocr)
                        cell.state = 'LOOK';
                });
                unread[0][1].state = 'LOOK';
                continue;
            }
        }
        if (unread.length) {
            for (const [key, cell] of unread) {
                cell.state = 'ERROR';
                checks.push({ code: exports.BR.CELL_UNREAD, level: 'ERROR', lineNo, cells: [key], message: `Line ${lineNo}: ${key} could not be read${cell.raw ? ` ("${cell.raw}")` : ''}. Type it from the bill.` });
            }
            for (const c of [q, r, a])
                if (c.value !== null && w.ocr)
                    c.state = 'LOOK';
            continue;
        }
        const qv = Q.find((c) => c.why === 'READ'), rv = R.find((c) => c.why === 'READ'), av = A.find((c) => c.why === 'READ');
        const check = { code: exports.BR.LINE_AMOUNT, level: 'ERROR', lineNo, cells: ['qty', 'rate', 'amount'],
            message: qv && rv && av ? `Line ${lineNo}: ${qv.v} x ${money(rv.v)} is ${money(D(qv.v).times(rv.v))}, the bill says ${money(av.v)}.` : `Line ${lineNo}: qty x rate is not the amount.` };
        if (w.ocr && discSure && qv && rv && av) {
            const weakest = [['qty', q], ['rate', r], ['amount', a]].sort((x, y) => x[1].conf - y[1].conf)[0][0];
            const factor = disc ? D(100).minus(disc).div(100) : D(1);
            if (weakest === 'qty') {
                const n = D(av.v).div(D(rv.v).times(factor)).toDecimalPlaces(0);
                if (n.greaterThan(0) && (0, bill_read_table_1.lineAdds)(n.toNumber(), rv.v, av.v, disc, null))
                    check.suggest = { cell: 'qty', value: n.toNumber() };
            }
            if (weakest === 'rate') {
                const n = D(av.v).div(D(qv.v).times(factor)).toDecimalPlaces(2);
                if ((0, bill_read_table_1.lineAdds)(qv.v, n.toNumber(), av.v, disc, null))
                    check.suggest = { cell: 'rate', value: n.toNumber() };
            }
            if (weakest === 'amount')
                check.suggest = { cell: 'amount', value: D(qv.v).times(rv.v).times(factor).toDecimalPlaces(2).toNumber() };
        }
        checks.push(check);
        for (const c of [q, r, a])
            c.state = 'ERROR';
    }
}
function checkTotals(header, tw, work, checks) {
    const keys = ['taxable', 'tax', 'roundOff', 'total'];
    const C = Object.fromEntries(keys.map((k) => [k, cands(header[k].raw ? header[k] : null, tw.reads[k], tw.ocr)]));
    let sumProven = false;
    if (C.taxable.length && C.total.length && (C.tax.length || !header.tax.raw)) {
        const fits = [];
        const zero = [{ v: 0, why: 'READ', cost: 0 }];
        for (const t of C.taxable)
            for (const x of C.tax.length ? C.tax : zero)
                for (const ro of C.roundOff.length ? C.roundOff : zero)
                    for (const tot of C.total)
                        if (D(t.v).plus(x.v).plus(ro.v).minus(tot.v).abs().lessThanOrEqualTo(D('0.005').times(tw.taxParts).plus('0.001')))
                            fits.push([t, x, ro, tot]);
        const guesses = (f) => f.reduce((s, c) => s + c.cost, 0);
        const least = fits.length ? Math.min(...fits.map(guesses)) : -1;
        const best = fits.filter((f) => guesses(f) === least);
        if (best.length === 1) {
            sumProven = least === 0;
            keys.forEach((k, i) => {
                const cell = header[k], c = best[0][i];
                if (!cell.raw)
                    return;
                if (c.why === 'READ')
                    cell.state = 'OK';
                else {
                    cell.state = cell.value === null ? 'LOOK' : 'ERROR';
                    offer(checks, null, k, c, cell.raw);
                }
            });
        }
        else if (!fits.length && keys.every((k) => !header[k].raw || typeof header[k].value === 'number')) {
            const sum = D(header.taxable.value).plus(header.tax.value ?? 0).plus(header.roundOff.value ?? 0);
            checks.push({ code: exports.BR.TOTAL_SUM, level: 'ERROR', lineNo: null, cells: keys.filter((k) => header[k].raw), message: `Taxable + tax + round off is ${money(sum)}, the bill's total says ${money(header.total.value)}.` });
            for (const k of keys)
                if (header[k].raw)
                    header[k].state = 'ERROR';
        }
        else
            for (const k of keys)
                if (header[k].raw && header[k].state === 'OK' && tw.ocr)
                    header[k].state = 'LOOK';
    }
    else
        for (const k of keys)
            if (header[k].raw && header[k].state === 'OK' && tw.ocr)
                header[k].state = 'LOOK';
    const amounts = work.map((w) => valueOf(w.line.cells.amount));
    const taxable = valueOf(header.taxable), tax = valueOf(header.tax), total = valueOf(header.total), ro = valueOf(header.roundOff) ?? 0;
    if (work.length && amounts.every((v) => v !== null)) {
        const sum = amounts.reduce((s, v) => s.plus(v), D(0));
        const targets = [taxable, taxable !== null && tax !== null ? D(taxable).plus(tax).toNumber() : null, total !== null ? D(total).minus(ro).toNumber() : null].filter((v) => v !== null);
        if (targets.length) {
            if (targets.some((t) => sum.minus(t).abs().lessThanOrEqualTo('0.011'))) {
                if (sumProven || !tw.ocr)
                    for (const w of work) {
                        const c = w.line.cells.amount;
                        if (c && c.state === 'LOOK' && c.value !== null)
                            c.state = 'OK';
                    }
            }
            else {
                const says = taxable ?? targets[0];
                checks.push({ code: exports.BR.LINES_TOTAL, level: 'ERROR', lineNo: null, cells: taxable !== null ? ['taxable', 'total'] : ['total'], message: `The lines add up to ${money(sum)}, the bill says ${money(says)}: a line may be missing or misread.` });
            }
        }
    }
    else if (work.length && amounts.filter((v) => v === null).length === 1 && taxable !== null && sumProven) {
        const i = amounts.findIndex((v) => v === null);
        const rest = D(taxable).minus(amounts.reduce((s, v) => s.plus(v ?? 0), D(0)));
        const cell = work[i].line.cells.amount;
        const seen = (cell?.raw ?? '').replace(/\D/g, '');
        const alike = !seen || (0, bill_read_text_1.editDistance)(seen, rest.toFixed(2).replace('.', ''), 2) <= 2;
        if (cell && alike && rest.greaterThan(0) && !checks.some((c) => c.lineNo === work[i].line.lineNo && c.suggest?.cell === 'amount')) {
            checks.push({ code: exports.BR.CELL_FROM_OTHERS, level: 'LOOK', lineNo: work[i].line.lineNo, cells: ['amount'], message: `Amount could not be read. The bill's taxable value less the other lines gives ${money(rest)}.`, suggest: { cell: 'amount', value: rest.toNumber() } });
        }
    }
    for (const w of work) {
        const g = w.line.cells.gst;
        if (g && typeof g.value === 'number' && !(0, bill_read_table_1.isGstRate)(g.value)) {
            g.state = 'LOOK';
            checks.push({ code: exports.BR.GST_RATE, level: 'LOOK', lineNo: w.line.lineNo, cells: ['gst'], message: `Line ${w.line.lineNo}: ${g.value} % is not a GST rate.` });
        }
    }
    if (tax !== null && work.length && work.every((w) => valueOf(w.line.cells.gst) !== null && valueOf(w.line.cells.amount) !== null)) {
        const on = work.reduce((s, w) => s.plus(D(valueOf(w.line.cells.amount)).times(valueOf(w.line.cells.gst)).div(100)), D(0));
        const within = work.reduce((s, w) => { const g = valueOf(w.line.cells.gst); return s.plus(D(valueOf(w.line.cells.amount)).times(g).div(D(100).plus(g))); }, D(0));
        const tol = D('0.05').plus(D('0.02').times(work.length));
        if (on.minus(tax).abs().lessThanOrEqualTo(tol) || within.minus(tax).abs().lessThanOrEqualTo(tol)) {
            if (sumProven || !tw.ocr)
                for (const w of work) {
                    const g = w.line.cells.gst;
                    if (g && g.state === 'LOOK' && (0, bill_read_table_1.isGstRate)(g.value))
                        g.state = 'OK';
                }
        }
        else
            checks.push({ code: exports.BR.TAX_SUM, level: 'LOOK', lineNo: null, cells: ['tax'], message: `GST worked out from the lines is ${money(on)}, the bill says ${money(tax)}.` });
    }
}
function closeTotals(header, checks) {
    if (header.total.value === null && !checks.some((c) => c.lineNo === null && c.cells.includes('total') && c.suggest)) {
        header.total.state = 'ERROR';
        checks.push({ code: exports.BR.CELL_UNREAD, level: 'ERROR', lineNo: null, cells: ['total'], message: 'The bill total could not be read. Type it from the bill.' });
    }
    if (checks.some((c) => c.code === exports.BR.LINES_TOTAL))
        for (const k of ['taxable', 'total'])
            if (header[k].raw && header[k].state === 'OK')
                header[k].state = 'LOOK';
}
function checkSerials(lines, checks) {
    const withSl = lines.filter((l) => l.slPrinted !== null);
    if (withSl.length < Math.max(2, lines.length * 0.6))
        return;
    let prev = null;
    for (const l of lines) {
        if (l.slPrinted === null)
            continue;
        if (prev && l.slPrinted !== prev.slPrinted + lines.slice(lines.indexOf(prev) + 1, lines.indexOf(l) + 1).length)
            checks.push({ code: exports.BR.LINE_MISSING, level: 'LOOK', lineNo: l.lineNo, cells: [], message: `The serial numbers go from ${prev.slPrinted} to ${l.slPrinted}: a line may not have been read.` });
        prev = l;
    }
}
function checkGstin(gstins, buyerGstin, taxKinds, checks) {
    const sup = gstins.find((g) => g.role === 'SUPPLIER');
    if (!sup)
        return;
    if (!sup.valid) {
        checks.push({ code: exports.BR.GSTIN_CHECK, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `The supplier GSTIN reads "${sup.raw}": its check digit is wrong. Pick the supplier by hand.` });
        return;
    }
    if (sup.repaired)
        checks.push({ code: exports.BR.GSTIN_REPAIRED, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `The supplier GSTIN reads "${sup.raw}"; ${sup.value} is the reading with a right check digit. Check the supplier.` });
    const ours = (buyerGstin ?? gstins.find((g) => g.role === 'BUYER' && g.valid)?.value ?? '').slice(0, 2);
    if (!/^\d{2}$/.test(ours))
        return;
    const same = sup.value.slice(0, 2) === ours;
    if (same && taxKinds.igst && !taxKinds.cgstSgst)
        checks.push({ code: exports.BR.GSTIN_STATE_TAX, level: 'LOOK', lineNo: null, cells: ['gstin', 'tax'], message: 'The supplier GSTIN is of our own state, but the bill charges IGST.' });
    if (!same && taxKinds.cgstSgst && !taxKinds.igst)
        checks.push({ code: exports.BR.GSTIN_STATE_TAX, level: 'LOOK', lineNo: null, cells: ['gstin', 'tax'], message: 'The supplier GSTIN is of another state, but the bill charges CGST + SGST.' });
}
function applyQr(header, gstins, qr, lineCount, checks) {
    if (!qr)
        return;
    const same = (a, b) => String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
    const pairs = [['billNo', qr.docNo, 'bill no'], ['billDate', qr.docDate, 'bill date'], ['total', qr.totalValue, 'total'], ['irn', qr.irn, 'IRN']];
    for (const [key, qv, word] of pairs) {
        if (qv === null)
            continue;
        const cell = header[key];
        if (cell.value === null) {
            for (let i = checks.length - 1; i >= 0; i--)
                if (checks[i].lineNo === null && checks[i].cells.length === 1 && checks[i].cells[0] === key)
                    checks.splice(i, 1);
            header[key] = { value: qv, raw: String(qv), page: cell.page, box: null, conf: 100, state: 'OK' };
            continue;
        }
        const agree = key === 'total' ? D(cell.value).minus(qv).abs().lessThanOrEqualTo('0.005') : same(cell.value, qv);
        if (agree) {
            if (cell.state === 'LOOK')
                cell.state = 'OK';
            continue;
        }
        if (cell.state === 'OK')
            cell.state = 'LOOK';
        checks.push({ code: exports.BR.QR_DIFFERS, level: 'LOOK', lineNo: null, cells: [key], message: `The e-invoice QR says ${word} ${qv}, the bill prints ${cell.value}.`, suggest: { cell: key, value: qv } });
    }
    const sup = gstins.find((g) => g.role === 'SUPPLIER');
    if (qr.sellerGstin && sup && sup.valid && sup.value !== qr.sellerGstin)
        checks.push({ code: exports.BR.QR_DIFFERS, level: 'LOOK', lineNo: null, cells: ['gstin'], message: `The e-invoice QR says supplier GSTIN ${qr.sellerGstin}, the bill prints ${sup.value}.`, suggest: { cell: 'gstin', value: qr.sellerGstin } });
    if (qr.itemCount !== null && lineCount > 0 && qr.itemCount !== lineCount)
        checks.push({ code: exports.BR.QR_LINE_COUNT, level: 'LOOK', lineNo: null, cells: [], message: `The e-invoice QR counts ${qr.itemCount} items, ${lineCount} were read.` });
}
//# sourceMappingURL=bill-read.checks.js.map