"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.brMedian = exports.BR_GSTIN_SHAPE = exports.brKey = exports.stripControlChars = exports.hasControlChars = void 0;
exports.parseNumber = parseNumber;
exports.fixDigits = fixDigits;
exports.readNumber = readNumber;
exports.parsePercent = parsePercent;
exports.parseBillDate = parseBillDate;
exports.parseExpiry = parseExpiry;
exports.gstinCheckChar = gstinCheckChar;
exports.isValidGstin = isValidGstin;
exports.repairGstin = repairGstin;
exports.editDistance = editDistance;
exports.nearWord = nearWord;
const NOT_TEXT = /[\u0000-\u001f\u007f-\u009f]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
const hasControlChars = (s) => s.search(NOT_TEXT) >= 0;
exports.hasControlChars = hasControlChars;
const stripControlChars = (s) => s.replace(NOT_TEXT, '');
exports.stripControlChars = stripControlChars;
const brKey = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
exports.brKey = brKey;
const CURRENCY = /^(?:₹|rs\.?|inr)\s*/i;
const NUMBER = /^[-+]?(?:\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)(?:\.\d+)?$/;
function parseNumber(raw) {
    let s = raw.trim().replace(CURRENCY, '').replace(/\/-$/, '');
    let negative = false;
    if (/^\(-\)/.test(s)) {
        negative = true;
        s = s.slice(3).trim();
    }
    if (/^\(.*\)$/.test(s)) {
        negative = true;
        s = s.slice(1, -1);
    }
    if (/-$/.test(s) && !/^-/.test(s)) {
        negative = true;
        s = s.slice(0, -1);
    }
    if (!NUMBER.test(s))
        return null;
    if (s.startsWith('-')) {
        negative = !negative;
        s = s.slice(1);
    }
    else if (s.startsWith('+'))
        s = s.slice(1);
    const plain = s.replace(/,/g, '');
    const value = Number(plain);
    if (!Number.isFinite(value))
        return null;
    const dot = plain.indexOf('.');
    return { value: negative ? -value : value, decimals: dot < 0 ? 0 : plain.length - dot - 1, negative };
}
const DIGIT_FOR = { O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', '|': '1', i: '1', '!': '1', S: '5', s: '5', $: '5', B: '8', Z: '2', z: '2', G: '6', b: '6', g: '9', q: '9' };
function fixDigits(raw) {
    const chars = [...raw];
    const digits = chars.filter((c) => /\d/.test(c)).length;
    const swaps = chars.filter((c) => DIGIT_FOR[c] !== undefined).length;
    if (!swaps || digits < swaps || chars.some((c) => !/[\d.,\-]/.test(c) && DIGIT_FOR[c] === undefined))
        return null;
    return chars.map((c) => DIGIT_FOR[c] ?? c).join('');
}
function readNumber(tokens) {
    const toks = tokens.map((t) => t.trim().replace(CURRENCY, '')).filter((t) => t && !/^[|:_~—–'"`‘’]+$/.test(t)).map((t, i, a) => (i === a.length - 1 && /\d[,;:]+$/.test(t) ? t.replace(/[,;:]+$/, '') : t));
    const out = { value: null, decimals: 0, alts: [] };
    if (!toks.length)
        return out;
    const pushAlt = (value, why) => { if (Number.isFinite(value) && !out.alts.some((a) => a.value === value))
        out.alts.push({ value, why }); };
    const meets = toks.every((t, i) => i === 0 || /[.,]$/.test(toks[i - 1]) || /^[.,]/.test(t));
    if (toks.length === 1 || meets) {
        const joined = toks.join('');
        const n = parseNumber(joined);
        if (n) {
            out.value = n.value;
            out.decimals = n.decimals;
            return out;
        }
        const fixed = fixDigits(joined);
        const f = fixed ? parseNumber(fixed) : null;
        if (f)
            pushAlt(f.value, 'FIX');
        const comma = /^(\d+),(\d{2})$/.exec(fixed ?? joined);
        if (comma)
            pushAlt(Number(`${comma[1]}.${comma[2]}`), 'FIX');
        return out;
    }
    const last = toks[toks.length - 1];
    const head = toks.slice(0, -1);
    const headMeets = head.every((t, i) => i === 0 || /[.,]$/.test(head[i - 1]) || /^[.,]/.test(t));
    if (headMeets) {
        const whole = head.join('');
        const fixedWhole = fixDigits(whole) ?? whole;
        const fixedLast = fixDigits(last) ?? last;
        const tries = [[whole, last, 'JOIN']];
        if (fixedWhole !== whole || fixedLast !== last)
            tries.push([fixedWhole, fixedLast, 'FIX']);
        for (const [w, l, why] of tries) {
            if (!/^\d{2}$/.test(l))
                continue;
            const n = parseNumber(w);
            if (n && n.decimals === 0)
                pushAlt(Number(`${String(Math.abs(n.value))}.${l}`) * (n.negative ? -1 : 1), why);
        }
    }
    return out;
}
function parsePercent(tokens) {
    const s = tokens.join('').replace(/%/g, '').trim();
    const n = parseNumber(s);
    return n && n.value >= 0 && n.value <= 100 ? n.value : null;
}
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
    january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const iso = (y, m, d) => {
    if (y < 100)
        y += 2000;
    if (y < 2000 || y > 2099 || m < 1 || m > 12 || d < 1)
        return null;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    if (d > last)
        return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
function parseBillDate(raw) {
    const s = raw.trim().replace(/[,]/g, ' ').replace(/\s+/g, ' ');
    let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s);
    if (m)
        return iso(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/.exec(s);
    if (m)
        return iso(+m[3], +m[2], +m[1]);
    m = /^(\d{1,2})[-/. ]?([A-Za-z]{3,9})[-/. ]?(\d{4}|\d{2})$/.exec(s);
    if (m && MONTHS[m[2].toLowerCase()])
        return iso(+m[3], MONTHS[m[2].toLowerCase()], +m[1]);
    m = /^([A-Za-z]{3,9}) (\d{1,2}) (\d{4})$/.exec(s);
    if (m && MONTHS[m[1].toLowerCase()])
        return iso(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
    return null;
}
function parseExpiry(raw) {
    const s = raw.trim();
    const full = parseBillDate(s);
    if (full)
        return full;
    let m = /^(\d{1,2})[-/.](\d{4}|\d{2})$/.exec(s);
    if (m) {
        const d = iso(+m[2], +m[1], 1);
        return d ? d.slice(0, 7) : null;
    }
    m = /^([A-Za-z]{3,9})[-/. ]?(\d{4}|\d{2})$/.exec(s);
    if (m && MONTHS[m[1].toLowerCase()]) {
        const d = iso(+m[2], MONTHS[m[1].toLowerCase()], 1);
        return d ? d.slice(0, 7) : null;
    }
    return null;
}
const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
exports.BR_GSTIN_SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
function gstinCheckChar(first14) {
    if (first14.length !== 14)
        return null;
    let sum = 0;
    for (let i = 0; i < 14; i++) {
        const v = GSTIN_CHARS.indexOf(first14[i]);
        if (v < 0)
            return null;
        const p = v * (i % 2 === 0 ? 1 : 2);
        sum += Math.floor(p / 36) + (p % 36);
    }
    return GSTIN_CHARS[(36 - (sum % 36)) % 36];
}
function isValidGstin(gstin) {
    const g = gstin.trim().toUpperCase();
    return exports.BR_GSTIN_SHAPE.test(g) && gstinCheckChar(g.slice(0, 14)) === g[14];
}
const TO_DIGIT = { O: '0', D: '0', Q: '0', I: '1', L: '1', S: '5', B: '8', Z: '2', G: '6' };
const TO_LETTER = { '0': 'O', '1': 'I', '5': 'S', '8': 'B', '2': 'Z', '6': 'G' };
const GSTIN_DIGIT_POS = new Set([0, 1, 7, 8, 9, 10]);
const GSTIN_LETTER_POS = new Set([2, 3, 4, 5, 6, 11]);
function repairGstin(raw) {
    const g = raw.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
    const byPosition = (s) => [...s].map((c, i) => (GSTIN_DIGIT_POS.has(i) ? TO_DIGIT[c] ?? c : GSTIN_LETTER_POS.has(i) ? TO_LETTER[c] ?? c : i === 13 && c === '2' ? 'Z' : c)).join('');
    const tries = new Set();
    if (g.length === 15)
        tries.add(byPosition(g));
    if (g.length === 16)
        for (let i = 0; i < 16; i++) {
            const cut = g.slice(0, i) + g.slice(i + 1);
            tries.add(cut);
            tries.add(byPosition(cut));
        }
    return [...tries].filter((t) => t !== g && isValidGstin(t));
}
function editDistance(a, b, max = 3) {
    if (Math.abs(a.length - b.length) > max)
        return max + 1;
    let start = 0, endA = a.length, endB = b.length;
    while (start < endA && start < endB && a.charCodeAt(start) === b.charCodeAt(start))
        start++;
    while (endA > start && endB > start && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) {
        endA--;
        endB--;
    }
    return editsBetween(a.slice(start, endA), b.slice(start, endB), max);
}
function editsBetween(a, b, max) {
    const n = a.length, m = b.length, far = max + 1;
    if (!n || !m)
        return Math.max(n, m);
    let prev = [], cur = [];
    for (let j = 0; j <= m; j++)
        prev[j] = j <= max ? j : far;
    for (let i = 1; i <= n; i++) {
        const from = Math.max(1, i - max), to = Math.min(m, i + max);
        cur[from - 1] = from === 1 && i <= max ? i : far;
        let best = cur[from - 1];
        const ch = a.charCodeAt(i - 1);
        for (let j = from; j <= to; j++) {
            let v = prev[j - 1] + (ch === b.charCodeAt(j - 1) ? 0 : 1);
            if (j < i + max && prev[j] + 1 < v)
                v = prev[j] + 1;
            if (cur[j - 1] + 1 < v)
                v = cur[j - 1] + 1;
            if (v > far)
                v = far;
            cur[j] = v;
            if (v < best)
                best = v;
        }
        if (best > max)
            return far;
        [prev, cur] = [cur, prev];
    }
    return prev[m];
}
function nearWord(read, want, fuzzy) {
    if (read === want)
        return true;
    if (!fuzzy || want.length < 4 || /\d/.test(want))
        return false;
    const slips = want.length >= 8 ? 2 : 1;
    return editDistance(read, want, slips) <= slips;
}
const median = (v) => { if (!v.length)
    return 0; const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
exports.brMedian = median;
//# sourceMappingURL=bill-read.text.js.map