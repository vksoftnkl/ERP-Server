"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BR_CONF_OK = exports.worse = exports.parseBillAsync = exports.parseBill = exports.BR_MOST_LINES = void 0;
const bill_read_types_1 = require("./bill-read.types");
const bill_read_rows_1 = require("./bill-read.rows");
const bill_read_text_1 = require("./bill-read.text");
const bill_read_table_1 = require("./bill-read.table");
const bill_read_header_1 = require("./bill-read.header");
Object.defineProperty(exports, "BR_CONF_OK", { enumerable: true, get: function () { return bill_read_header_1.BR_CONF_OK; } });
const bill_read_checks_1 = require("./bill-read.checks");
const bill_read_yield_1 = require("./bill-read.yield");
const NUMBER_KEYS = ['qty', 'free', 'mrp', 'rate', 'amount'];
const NEEDED = ['name', 'qty', 'rate', 'amount'];
function lineCell(key, toks, page, src, nums) {
    const ocr = src.ocr;
    if (!toks.length)
        return (0, bill_read_header_1.emptyCell)(page, NEEDED.includes(key) ? 'ERROR' : 'OK');
    const texts = toks.map((t) => t.t);
    const raw = texts.join(' ');
    let value = null;
    let doubt = false;
    if (NUMBER_KEYS.includes(key)) {
        const read = (0, bill_read_text_1.readNumber)(texts);
        nums[key] = read;
        value = read.value;
        if (value !== null && value < 0)
            doubt = true;
    }
    else if (key === 'disc') {
        value = (0, bill_read_text_1.parsePercent)(texts) ?? (0, bill_read_text_1.readNumber)(texts).value;
    }
    else if (key === 'gst')
        value = (0, bill_read_text_1.parsePercent)(texts);
    else if (key === 'expiry')
        value = (0, bill_read_text_1.parseExpiry)(texts.join(''));
    else if (key === 'hsn') {
        value = raw.replace(/[^0-9A-Za-z]/g, '') || null;
        if (value && !/^(\d{4}|\d{6}|\d{8})$/.test(value))
            doubt = true;
    }
    else if (key === 'barcode') {
        value = raw.replace(/\s+/g, '') || null;
        if (value && !/^\d{8,14}$/.test(value))
            doubt = true;
    }
    else if (key === 'unit') {
        value = raw.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim() || null;
        if (value && ocr && !bill_read_table_1.UNIT_WORDS.has(value))
            doubt = true;
    }
    else {
        value = raw.replace(/\s+/g, ' ').trim() || null;
        if (ocr)
            doubt = true;
    }
    const cell = (0, bill_read_header_1.cellOf)(toks, value, page, src);
    if (key === 'unit' && value !== null && !doubt && src.ocr && !src.poor && cell.conf >= 60)
        cell.state = 'OK';
    if (value === null)
        cell.state = NEEDED.includes(key) ? 'ERROR' : 'LOOK';
    else if (doubt && cell.state === 'OK')
        cell.state = 'LOOK';
    return cell;
}
function totalCell(r, page, src) {
    if (!r)
        return (0, bill_read_header_1.emptyCell)(page);
    return (0, bill_read_header_1.cellOf)(r.toks, r.read.value, page, src);
}
const frac = (v, of) => (of > 0 ? Math.round((v / of) * 10000) / 10000 : 0);
const spotOf = (label, cell, pr) => (cell.box && cell.page === pr.page ? { label, x: frac(cell.box.x, pr.width), y: frac(cell.box.y, pr.height), w: frac(cell.box.w, pr.width), h: frac(cell.box.h, pr.height) } : null);
function labelBefore(cell, pr) {
    if (!cell.box || cell.page !== pr.page)
        return '';
    const box = cell.box;
    const row = pr.rows.find((r) => r.toks.some((t) => t.box.x === box.x && t.box.y === box.y));
    if (!row)
        return '';
    const before = row.toks.filter((t) => t.box.x + t.box.w <= box.x + 0.01 && /[A-Za-z]/.test(t.t));
    const out = [];
    for (let i = before.length - 1; i >= 0 && out.length < 3; i--) {
        if (out.length && out[0].x0 - before[i].x1 > row.h * 2.5)
            break;
        out.unshift(before[i]);
    }
    return out.map((t) => t.t.replace(/[:.]+$/, '')).join(' ').trim();
}
function layoutOf(table, pr, header, pages) {
    const cols = table.cols.filter((c) => c.meaning !== null);
    const edges = cols.map((c, i) => {
        const left = i === 0 ? c.x0 - pr.charW : (cols[i - 1].x1 + c.x0) / 2;
        const right = i === cols.length - 1 ? c.x1 + pr.charW : (c.x1 + cols[i + 1].x0) / 2;
        return { meaning: c.meaning, x0: Math.max(0, frac(left, pr.width)), x1: Math.min(1, frac(right, pr.width)) };
    });
    const rows = [...(table.headRow ? [table.headRow] : []), ...table.lines.flatMap((l) => l.rows)];
    const box = (0, bill_read_rows_1.unionBox)(rows.flatMap((r) => r.toks));
    return {
        kind: pages.every((p) => p.source === 'PDF_TEXT') ? 'PDF' : 'SCAN',
        table: box ? { x0: frac(box.x, pr.width), y0: frac(box.y, pr.height), x1: frac(box.x + box.w, pr.width), y1: frac(box.y + box.h, pr.height) } : { x0: 0, y0: 0, x1: 1, y1: 1 },
        headWords: table.headRow ? table.headRow.toks.map((t) => t.t) : [],
        columns: edges,
        spots: { billNo: spotOf(labelBefore(header.billNo, pr), header.billNo, pr), billDate: spotOf(labelBefore(header.billDate, pr), header.billDate, pr), total: spotOf(labelBefore(header.total, pr), header.total, pr) },
    };
}
exports.BR_MOST_LINES = 1000;
const saysPercent = (c) => !!c && (c.pct || /(per|pct|percent|percentage)$/.test((0, bill_read_text_1.brKey)(c.head ?? '')));
const parseBill = (pages, opts = {}) => (0, bill_read_yield_1.runSteps)(parseSteps(pages, opts));
exports.parseBill = parseBill;
const parseBillAsync = (pages, opts = {}) => (0, bill_read_yield_1.runStepsAsync)(parseSteps(pages, opts));
exports.parseBillAsync = parseBillAsync;
function* parseSteps(pages, opts) {
    const prs = opts.rows ?? [];
    for (let i = prs.length; i < pages.length; i++) {
        prs.push((0, bill_read_rows_1.pageRows)(pages[i], i + 1));
        yield;
    }
    const checks = [];
    let layoutUsed = 'GENERAL';
    let tables = [];
    const readAll = function* (byLayout) {
        const out = [];
        let carry = null;
        for (const pr of prs) {
            const t = byLayout ? (yield* (0, bill_read_table_1.readPageTableByLayout)(pr, byLayout)) ?? (out.length ? yield* (0, bill_read_table_1.readPageTable)(pr, carry) : null) : yield* (0, bill_read_table_1.readPageTable)(pr, carry);
            yield;
            if (!t) {
                if (out.length)
                    break;
                continue;
            }
            out.push(t);
            carry = t.cols;
            if (t.stop === 'TOTALS')
                break;
        }
        return out;
    };
    if (opts.layout) {
        tables = yield* readAll(opts.layout);
        if (tables.length && tables.some((t) => t.lines.length))
            layoutUsed = 'GIVEN';
        else {
            tables = [];
            checks.push({ code: bill_read_checks_1.BR.LAYOUT_MISMATCH, level: 'LOOK', lineNo: null, cells: [], message: "This bill does not look like the supplier's saved layout, so it was read the general way." });
        }
    }
    if (!tables.length)
        tables = yield* readAll(null);
    const work = [];
    const pushLine = (raw, has, discPct) => {
        const src = (0, bill_read_header_1.srcOf)(prs[raw.page - 1]);
        const nums = {};
        const cells = Object.fromEntries(bill_read_types_1.BR_LINE_KEYS.map((k) => [k, has.has(k) ? lineCell(k, raw.toks[k] ?? [], raw.page, src, nums) : null]));
        const sl = (raw.toks.sl ?? []).map((t) => t.t.replace(/\D/g, '')).join('');
        work.push({ line: { lineNo: work.length + 1, page: raw.page, slPrinted: /^\d{1,4}$/.test(sl) ? parseInt(sl, 10) : null, cells }, nums, ocr: src.ocr, discPct: discPct || (raw.toks.disc ?? []).some((t) => t.t.includes('%')) });
    };
    for (const t of tables)
        for (const raw of t.lines)
            (0, bill_read_table_1.splitQtyUnit)(raw);
    const has = new Set([...tables.flatMap((t) => t.cols.map((c) => c.meaning)), ...tables.flatMap((t) => t.lines.flatMap((l) => Object.keys(l.toks)))]);
    const found = tables.reduce((n, t) => n + t.lines.length, 0);
    for (const t of tables) {
        const discPct = saysPercent(t.cols.find((c) => c.meaning === 'disc'));
        for (const raw of t.lines) {
            if (work.length >= exports.BR_MOST_LINES)
                break;
            pushLine(raw, has, discPct);
            if (work.length % 50 === 0)
                yield;
        }
    }
    const lines = work.map((w) => w.line);
    if (!lines.length)
        checks.push({ code: bill_read_checks_1.BR.NO_TABLE, level: 'ERROR', lineNo: null, cells: [], message: 'No item lines could be found on this bill. Enter the lines by hand, or teach this supplier\'s layout.' });
    const first = prs[0];
    const firstTable = tables.find((t) => t.page === 1);
    const headRows = first ? (firstTable && firstTable.headIndex > 0 ? first.rows.slice(0, firstTable.headIndex) : first.rows) : [];
    const ocr1 = (0, bill_read_header_1.srcOf)(first);
    const spots = layoutUsed === 'GIVEN' ? opts.layout?.spots : undefined;
    const byLabel = (0, bill_read_header_1.findBillNoAndDate)(headRows, ocr1, 1);
    const spotCell = (key) => {
        const spot = first ? (0, bill_read_header_1.readSpot)(spots?.[key], first) : null;
        if (!spot || (!spot.byLabel && byLabel[key].value !== null))
            return byLabel[key];
        if (key === 'billNo') {
            const v = spot.toks[0].t.replace(/^[:.#]+/, '').replace(/[,;:.]+$/, '');
            return /\d/.test(v) ? (0, bill_read_header_1.cellOf)([spot.toks[0]], v, 1, ocr1) : byLabel[key];
        }
        for (const n of [1, 2, 3]) {
            const part = spot.toks.slice(0, n);
            const v = (0, bill_read_text_1.parseBillDate)(part.map((t) => t.t).join(' ')) ?? (0, bill_read_text_1.parseBillDate)(part.map((t) => t.t).join(''));
            if (v)
                return (0, bill_read_header_1.cellOf)(part, v, 1, ocr1);
        }
        return byLabel[key];
    };
    const header = {
        billNo: spotCell('billNo'), billDate: spotCell('billDate'),
        total: (0, bill_read_header_1.emptyCell)(1), taxable: (0, bill_read_header_1.emptyCell)(1), tax: (0, bill_read_header_1.emptyCell)(1), roundOff: (0, bill_read_header_1.emptyCell)(1),
        irn: prs.map((pr) => (0, bill_read_header_1.findIrn)(pr.rows, (0, bill_read_header_1.srcOf)(pr), pr.page)).find((c) => c.value !== null) ?? (0, bill_read_header_1.emptyCell)(1),
        ackNo: (0, bill_read_header_1.findAckNo)(headRows, ocr1, 1),
    };
    let gstins = (0, bill_read_header_1.findGstins)(headRows, ocr1.ocr, opts.buyerGstin ?? null);
    if (!gstins.some((g) => g.role === 'SUPPLIER'))
        gstins = prs.flatMap((pr) => (0, bill_read_header_1.findGstins)(pr.rows, pr.source === 'OCR', opts.buyerGstin ?? null));
    const last = tables[tables.length - 1];
    const lastPr = last ? prs[last.page - 1] : prs[prs.length - 1];
    const totalRows = last ? [...lastPr.rows.slice(last.stopIndex), ...prs.slice(last.page).flatMap((p) => p.rows)] : lastPr?.rows ?? [];
    const totalsOcr = (0, bill_read_header_1.srcOf)(lastPr);
    yield;
    const totals = (0, bill_read_header_1.readTotals)(totalRows, totalsOcr.ocr, lastPr?.charW ?? 1);
    const page = lastPr?.page ?? 1;
    header.taxable = totalCell(totals.taxable, page, totalsOcr);
    header.roundOff = totalCell(totals.roundOff, page, totalsOcr);
    header.total = totalCell(totals.total, page, totalsOcr);
    if (totals.totalDoubt && header.total.state === 'OK')
        header.total.state = 'LOOK';
    const tw = { reads: { taxable: totals.taxable?.read, roundOff: totals.roundOff?.read, total: totals.total?.read }, ocr: totalsOcr.ocr, taxParts: Math.max(1, totals.taxParts.length) };
    if (totals.taxParts.length) {
        const toks = totals.taxParts.flatMap((p) => p.r.toks);
        const all = totals.taxParts.every((p) => p.r.read.value !== null);
        const sum = (pick) => {
            let cents = 0;
            for (const p of totals.taxParts) {
                const v = pick(p.r.read);
                if (v === null)
                    return null;
                cents += Math.round(v * 100);
            }
            return cents / 100;
        };
        header.tax = (0, bill_read_header_1.cellOf)(toks, all ? sum((r) => r.value) : null, page, totalsOcr);
        header.tax.raw = totals.taxParts.map((p) => p.r.toks.map((t) => t.t).join(' ')).join(' + ');
        const alt = all ? null : sum((r) => r.value ?? r.alts[0]?.value ?? null);
        tw.reads.tax = { value: header.tax.value, decimals: 2, alts: alt !== null ? [{ value: alt, why: totals.taxParts.some((p) => p.r.read.alts[0]?.why === 'FIX') ? 'FIX' : 'JOIN' }] : [] };
    }
    else if (totals.taxTotal) {
        header.tax = totalCell(totals.taxTotal, page, totalsOcr);
        tw.reads.tax = totals.taxTotal.read;
    }
    if (spots?.total && lastPr) {
        const spot = (0, bill_read_header_1.readSpot)(spots.total, lastPr);
        const tok = spot ? spot.toks[spot.toks.length - 1] : null;
        const read = tok ? (0, bill_read_text_1.readNumber)([tok.t]) : null;
        if (tok && read && read.value !== null && (spot?.byLabel || header.total.value === null)) {
            header.total = (0, bill_read_header_1.cellOf)([tok], read.value, page, totalsOcr);
            tw.reads.total = read;
        }
    }
    const words = (0, bill_read_header_1.amountInWords)(totalRows);
    let wordsAgree = false;
    if (words) {
        if (typeof header.total.value === 'number' && Math.abs(header.total.value - words.value) < 0.005)
            wordsAgree = true;
        else {
            const was = header.total.value;
            header.total = (0, bill_read_header_1.cellOf)(words.toks, words.value, page, totalsOcr, 'LOOK');
            header.total.raw = words.toks.map((t) => t.t).join(' ');
            tw.reads.total = { value: words.value, decimals: 2, alts: [] };
            checks.push({ code: bill_read_checks_1.BR.TOTAL_FROM_WORDS, level: 'LOOK', lineNo: null, cells: ['total'],
                message: was === null ? `The bill total is read from the amount in words: ${words.value.toFixed(2)}. Check it.`
                    : `The amount in words says ${words.value.toFixed(2)}, the total figure reads ${was}: the words are taken. Check it.` });
        }
    }
    if (found > exports.BR_MOST_LINES)
        checks.push({ code: bill_read_checks_1.BR.LINE_MISSING, level: 'ERROR', lineNo: null, cells: [], message: `This bill has ${found} lines; only the first ${exports.BR_MOST_LINES} were read.` });
    for (let i = 0; i < work.length; i += 50) {
        (0, bill_read_checks_1.checkLineArithmetic)(work.slice(i, i + 50), checks);
        yield;
    }
    (0, bill_read_checks_1.checkTotals)(header, tw, work, checks);
    (0, bill_read_checks_1.checkSerials)(lines, checks);
    const taxKinds = { igst: totals.igst, cgstSgst: totals.cgstSgst };
    (0, bill_read_checks_1.checkGstin)(gstins, opts.buyerGstin ?? null, taxKinds, checks);
    for (const key of ['billNo', 'billDate']) {
        if (header[key].value === null) {
            header[key].state = 'ERROR';
        }
    }
    const einvoice = pages.flatMap((p) => p.qr ?? []).map(bill_read_header_1.decodeEInvoiceQr).find((q) => q !== null) ?? null;
    (0, bill_read_checks_1.applyQr)(header, gstins, einvoice, lines.length, checks);
    (0, bill_read_checks_1.closeTotals)(header, checks);
    if (wordsAgree && header.total.state === 'LOOK' && !checks.some((c) => c.level === 'ERROR' && c.cells.includes('total')))
        header.total.state = 'OK';
    if (ocr1.ocr && header.billNo.state === 'OK' && header.billNo.box !== null
        && !(einvoice?.docNo && String(header.billNo.value).trim().toUpperCase() === einvoice.docNo.trim().toUpperCase()))
        header.billNo.state = 'LOOK';
    for (const [key, word] of [['billNo', 'bill number'], ['billDate', 'bill date']]) {
        if (header[key].value === null)
            checks.push({ code: bill_read_checks_1.BR.CELL_UNREAD, level: 'ERROR', lineNo: null, cells: [key], message: `The ${word} could not be read. Type it from the bill.` });
    }
    if (opts.today && typeof header.billDate.value === 'string') {
        const days = (Date.parse(`${opts.today}T00:00:00Z`) - Date.parse(`${header.billDate.value}T00:00:00Z`)) / 86400000;
        if (days < 0 || days > 400) {
            header.billDate.state = (0, exports.worse)(header.billDate.state, 'LOOK');
            checks.push({ code: bill_read_checks_1.BR.DATE_DOUBT, level: 'LOOK', lineNo: null, cells: ['billDate'], message: days < 0 ? `The bill date ${header.billDate.value} is after today.` : `The bill date ${header.billDate.value} is more than 400 days old.` });
        }
    }
    const general = layoutUsed === 'GENERAL' ? tables[0] : undefined;
    const supplierName = (0, bill_read_header_1.findSupplierName)(headRows, ocr1.ocr);
    return { header, gstins, taxKinds, lines, checks, einvoice, supplierName, layoutUsed, detectedLayout: general ? layoutOf(general, prs[general.page - 1], header, pages) : null };
}
const RANK = { OK: 0, LOOK: 1, ERROR: 2 };
const worse = (a, b) => (RANK[a] >= RANK[b] ? a : b);
exports.worse = worse;
//# sourceMappingURL=bill-read.parser.js.map