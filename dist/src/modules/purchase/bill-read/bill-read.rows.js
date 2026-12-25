"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rowText = exports.BR_POOR_SHARE = exports.BR_ROW_WORDS = exports.BR_SLOPE_WORDS = void 0;
exports.pageRows = pageRows;
exports.unionBox = unionBox;
const bill_read_text_1 = require("./bill-read.text");
exports.BR_SLOPE_WORDS = 450;
function slopeWords(words) {
    if (words.length <= exports.BR_SLOPE_WORDS)
        return words;
    const down = [...words].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2), bands = 5, size = exports.BR_SLOPE_WORDS / bands;
    return Array.from({ length: bands }, (_, k) => { const from = Math.floor((k * (down.length - size)) / (bands - 1)); return down.slice(from, from + size); }).flat();
}
exports.BR_ROW_WORDS = 250;
const BINS = new Int32Array(65536);
const { floor } = Math;
const USED = new Int32Array(2 * exports.BR_SLOPE_WORDS);
function sharpness({ main, along, across }, s, d, bin) {
    const count = main.length;
    let total = 0;
    for (let off = 0; off < 1; off += 0.5) {
        for (let i = 0; i < count; i++) {
            const k = floor((main[i] - (s + d * along[i]) * across[i]) / bin + off) & 0xffff;
            USED[i] = k;
            total += 2 * BINS[k] + 1;
            BINS[k]++;
        }
        for (let i = 0; i < count; i++)
            BINS[USED[i]] = 0;
    }
    return total;
}
function range(from, to, step) {
    const out = [];
    for (let v = from; v <= to + step / 2; v += step)
        out.push(v);
    return out;
}
function rowSlope(pts, width, height, medH) {
    const X0 = width / 2, Y0 = height / 2, bin = Math.max(medH * 0.5, 1e-6);
    const lines = { main: Float64Array.from(pts, (p) => p.cy), along: Float64Array.from(pts, (p) => (p.cy - Y0) / Y0), across: Float64Array.from(pts, (p) => p.cx - X0) };
    const score = (s, d) => sharpness(lines, s, d, bin);
    const flat = score(0, 0);
    let best = { s: 0, d: 0, v: flat };
    for (const s of range(-0.12, 0.12, 0.004)) {
        const v = score(s, 0);
        if (v > best.v)
            best = { s, d: 0, v };
    }
    const s0 = best.s;
    let straight = best;
    for (const s of range(s0 - 0.004, s0 + 0.004, 0.001)) {
        const v = score(s, 0);
        if (v > straight.v)
            straight = { s, d: 0, v };
    }
    best = straight;
    for (const d of range(-0.05, 0.05, 0.0025))
        for (const s of range(s0 - 0.012, s0 + 0.012, 0.001)) {
            const v = score(s, d);
            if (v > best.v)
                best = { s, d, v };
        }
    if (best.d !== 0 && best.v < straight.v * 1.02)
        best = straight;
    if (best.v < flat * 1.02)
        return { slope: 0, slopeChange: 0 };
    return { slope: best.s, slopeChange: best.d };
}
function columnLean(edges, width, height, charW, slope) {
    const X0 = width / 2, Y0 = height / 2, bin = Math.max(charW * 0.5, 1e-6);
    const lines = { main: Float64Array.from(edges, (p) => p.x), along: Float64Array.from(edges, (p) => (p.x - X0) / X0), across: Float64Array.from(edges, (p) => p.y - Y0) };
    const score = (k, e) => sharpness(lines, k, e, bin);
    const base = { k: -slope, e: 0, v: score(-slope, 0) };
    let best = base;
    for (const e of range(-0.05, 0.05, 0.005))
        for (const k of range(-slope - 0.03, -slope + 0.03, 0.002)) {
            const v = score(k, e);
            if (v > best.v)
                best = { k, e, v };
        }
    if (best.v < base.v * 1.03)
        best = base;
    return { lean: best.k, fan: best.e };
}
exports.BR_POOR_SHARE = 0.08;
function mergeStrays(rows, medH) {
    for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i];
        if (r.toks.length > 2)
            continue;
        const near = [rows[i - 1], rows[i + 1]].filter((n) => !!n && Math.abs(n.y - r.y) < medH * 0.9).sort((a, b) => Math.abs(a.y - r.y) - Math.abs(b.y - r.y))[0];
        if (!near)
            continue;
        const onLine = r.toks.every((t) => Math.abs(t.cy - near.y) < t.h * 0.5 && t.h > near.h * 1.15);
        const clear = r.toks.every((t) => near.toks.every((n) => t.x1 <= n.x0 || t.x0 >= n.x1));
        if (!onLine || !clear)
            continue;
        near.toks.push(...r.toks);
        near.toks.sort((a, b) => a.x0 - b.x0);
        rows.splice(i, 1);
    }
}
function pageRows(page, pageNo) {
    const words = page.words.map((w) => ({ ...w, t: (0, bill_read_text_1.stripControlChars)(w.t).trim() })).filter((w) => w.t !== '' && w.w > 0 && w.h > 0);
    const width = page.width, height = page.height;
    const medH = (0, bill_read_text_1.brMedian)(words.map((w) => w.h)) || 1;
    const charW = (0, bill_read_text_1.brMedian)(words.filter((w) => w.t.length >= 2).map((w) => w.w / w.t.length)) || medH * 0.5;
    let st = { slope: 0, slopeChange: 0, lean: 0, fan: 0 };
    const sure = words.filter((w) => w.c >= 30);
    const basis = slopeWords(sure.length >= 20 ? sure : words);
    if (page.source === 'OCR' && basis.length >= 8) {
        const r = rowSlope(basis.map((w) => ({ cx: w.x + w.w / 2, cy: w.y + w.h / 2 })), width, height, medH);
        const X0 = width / 2, Y0 = height / 2;
        const cyOf = (w) => { const cy = w.y + w.h / 2; return cy - (r.slope + (r.slopeChange * (cy - Y0)) / Y0) * (w.x + w.w / 2 - X0); };
        const edges = basis.flatMap((w) => { const y = cyOf(w); return [{ x: w.x, y }, { x: w.x + w.w, y }]; });
        const c = columnLean(edges, width, height, charW, r.slope);
        st = { slope: r.slope, slopeChange: r.slopeChange, lean: c.lean, fan: c.fan };
    }
    const X0 = width / 2, Y0 = height / 2;
    const toks = words.map((w) => {
        const rawCy = w.y + w.h / 2;
        const cy = rawCy - (st.slope + (st.slopeChange * (rawCy - Y0)) / Y0) * (w.x + w.w / 2 - X0);
        const fx = (x) => x - (st.lean + (st.fan * (x - X0)) / X0) * (cy - Y0);
        return { t: w.t, c: w.c, page: pageNo, box: { x: w.x, y: w.y, w: w.w, h: w.h }, x0: fx(w.x), x1: fx(w.x + w.w), cy, h: w.h };
    });
    toks.sort((a, b) => a.cy - b.cy);
    const rows = [];
    const gap = medH * 0.45;
    let cur = [];
    const flush = () => {
        if (!cur.length)
            return;
        cur.sort((a, b) => a.x0 - b.x0);
        for (let i = 0; i < cur.length; i += exports.BR_ROW_WORDS) {
            const part = cur.length <= exports.BR_ROW_WORDS ? cur : cur.slice(i, i + exports.BR_ROW_WORDS);
            rows.push({ page: pageNo, y: (0, bill_read_text_1.brMedian)(part.map((t) => t.cy)), h: (0, bill_read_text_1.brMedian)(part.map((t) => t.h)), toks: part });
        }
        cur = [];
    };
    for (const t of toks) {
        if (cur.length && t.cy - cur[cur.length - 1].cy > gap)
            flush();
        cur.push(t);
    }
    flush();
    mergeStrays(rows, medH);
    const poor = page.source === 'OCR' && words.length > 0 && words.filter((w) => w.c < 60).length / words.length > exports.BR_POOR_SHARE;
    return { page: pageNo, source: page.source, width, height, medH, charW, rows, straighten: st, poor };
}
function unionBox(toks) {
    if (!toks.length)
        return null;
    const x = Math.min(...toks.map((t) => t.box.x)), y = Math.min(...toks.map((t) => t.box.y));
    const r = Math.max(...toks.map((t) => t.box.x + t.box.w)), b = Math.max(...toks.map((t) => t.box.y + t.box.h));
    return { x, y, w: r - x, h: b - y };
}
const rowText = (row) => row.toks.map((t) => t.t).join(' ');
exports.rowText = rowText;
//# sourceMappingURL=bill-read.rows.js.map