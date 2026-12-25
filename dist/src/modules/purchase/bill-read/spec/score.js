"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fmtScore = void 0;
exports.scoreBill = scoreBill;
const tally = () => ({ right: 0, rightLook: 0, offered: 0, missing: 0, wrongFlagged: 0, wrongOk: 0, wrongOffer: 0 });
const numOf = (s) => Number(String(s).replace(/,/g, '').replace(/%$/, ''));
const MON = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
function truthDate(s) {
    const p = s.split(/[-/.]/);
    const y = p[2].length === 2 ? `20${p[2]}` : p[2];
    const m = MON[p[1].toLowerCase()] ?? p[1].padStart(2, '0');
    return `${y}-${m}-${p[0].padStart(2, '0')}`;
}
const NUMERIC = new Set(['qty', 'free', 'mrp', 'rate', 'disc', 'gst', 'amount']);
function wanted(key, v) {
    if (NUMERIC.has(key))
        return numOf(v);
    if (key === 'expiry') {
        const [m, y] = v.split('/');
        return `20${y}-${m.padStart(2, '0')}`;
    }
    if (key === 'unit')
        return v.toUpperCase();
    return v;
}
const same = (a, b, slack = 0) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.0005 + slack : String(a).replace(/\s+/g, '') === String(b).replace(/\s+/g, ''));
function judge(t, detail, where, want, cell, offered, slack = 0) {
    if (offered !== undefined && !same(offered, want, slack)) {
        t.wrongOffer++;
        detail.push(`${where}: WRONG OFFER ${offered} want=${want}`);
    }
    if (cell && cell.value === null && cell.raw === '' && (want === 0 || want === '')) {
        t.right++;
        return;
    }
    if (!cell || cell.value === null) {
        if (offered !== undefined && same(offered, want, slack)) {
            t.offered++;
            return;
        }
        t.missing++;
        detail.push(`${where}: MISSING want=${want} raw="${cell?.raw ?? ''}"${offered !== undefined ? ` (offered ${offered})` : ''}`);
        return;
    }
    if (same(cell.value, want, slack)) {
        if (cell.state === 'OK')
            t.right++;
        else {
            t.rightLook++;
            detail.push(`${where}: right but ${cell.state} (${cell.value}, conf ${cell.conf})`);
        }
        return;
    }
    if (cell.state === 'OK') {
        t.wrongOk++;
        detail.push(`${where}: WRONG SHOWN OK got=${cell.value} want=${want} raw="${cell.raw}" conf ${cell.conf}`);
    }
    else {
        t.wrongFlagged++;
        detail.push(`${where}: wrong (${cell.state}) got=${cell.value} want=${want} raw="${cell.raw}" conf ${cell.conf}`);
    }
}
function scoreBill(parsed, truth) {
    const s = { cells: tally(), header: tally(), linesRead: parsed.lines.length, linesTruth: truth.lines.length, detail: [] };
    const offer = (lineNo, cell) => parsed.checks.find((c) => c.lineNo === lineNo && c.suggest?.cell === cell)?.suggest?.value;
    truth.lines.forEach((tl, i) => {
        const line = parsed.lines[i];
        for (const col of truth.columns) {
            if (col === 'sl')
                continue;
            const key = col === 'exp' ? 'expiry' : col;
            judge(s.cells, s.detail, `L${i + 1}.${key}`, wanted(key, String(tl[col])), line?.cells[key], line ? offer(line.lineNo, key) : undefined);
        }
    });
    for (const extra of parsed.lines.slice(truth.lines.length))
        s.detail.push(`EXTRA LINE ${extra.lineNo}: ${extra.cells.name?.raw ?? ''}`);
    const h = parsed.header;
    judge(s.header, s.detail, 'H.billNo', truth.bill_no, h.billNo, offer(null, 'billNo'));
    judge(s.header, s.detail, 'H.billDate', truthDate(truth.date_printed), h.billDate, offer(null, 'billDate'));
    judge(s.header, s.detail, 'H.total', numOf(truth.total), h.total, offer(null, 'total'));
    judge(s.header, s.detail, 'H.taxable', numOf(truth.taxable), h.taxable, offer(null, 'taxable'));
    judge(s.header, s.detail, 'H.tax', numOf(truth.tax), h.tax, offer(null, 'tax'), 0.011);
    judge(s.header, s.detail, 'H.roundOff', numOf(truth.round_off), h.roundOff, offer(null, 'roundOff'));
    const sup = parsed.gstins.find((g) => g.role === 'SUPPLIER');
    judge(s.header, s.detail, 'H.gstin', truth.gstin, sup ? { value: sup.value, raw: sup.raw, page: sup.page, box: sup.box, conf: sup.conf, state: sup.valid && !sup.repaired ? 'OK' : 'LOOK' } : null, undefined);
    return s;
}
const show = (t) => `right ${t.right}+${t.rightLook}look offered ${t.offered} missing ${t.missing} wrong ${t.wrongFlagged} WRONG-OK ${t.wrongOk} wrong-offer ${t.wrongOffer}`;
const fmtScore = (name, s) => `${name.padEnd(26)} lines ${s.linesRead}/${s.linesTruth} | cells: ${show(s.cells)} | header: ${show(s.header)}`;
exports.fmtScore = fmtScore;
//# sourceMappingURL=score.js.map