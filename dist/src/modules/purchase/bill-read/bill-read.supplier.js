"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nameKey = nameKey;
exports.nearIn = nearIn;
exports.supplierByName = supplierByName;
const FORM_WORDS = new Set(['M/S', 'MS', 'THE', 'PVT', 'PRIVATE', 'LTD', 'LIMITED', 'LLP', 'INC', 'CO', 'CORP', 'AND']);
function nameKey(name) {
    return name.toUpperCase().replace(/\[[^\]]*\]/g, ' ').replace(/&/g, ' AND ').replace(/M\/S\.?/g, ' ')
        .split(/[^A-Z0-9]+/).filter((w) => w && !FORM_WORDS.has(w)).join('');
}
const slipsFor = (len) => (len >= 14 ? 2 : len >= 7 ? 1 : 0);
function nearIn(want, text, slips) {
    if (!want)
        return false;
    if (text.includes(want))
        return true;
    if (!slips || text.length < want.length - slips)
        return false;
    let prev = new Array(text.length + 1).fill(0);
    for (let i = 1; i <= want.length; i++) {
        const cur = new Array(text.length + 1);
        cur[0] = i;
        for (let j = 1; j <= text.length; j++)
            cur[j] = Math.min(prev[j - 1] + (want[i - 1] === text[j - 1] ? 0 : 1), prev[j] + 1, cur[j - 1] + 1);
        prev = cur;
    }
    return Math.min(...prev) <= slips;
}
const trigrams = (s) => { const out = []; for (let i = 0; i + 3 <= s.length; i++)
    out.push(s.slice(i, i + 3)); return out; };
function supplierByName(rows, suppliers, printed) {
    const texts = rows.map(nameKey).filter((t) => t.length >= 3);
    for (let i = 0; i + 1 < rows.length; i++)
        texts.push(nameKey(`${rows[i]} ${rows[i + 1]}`));
    if (!texts.length)
        return { kind: 'NONE' };
    const grams = new Set(texts.flatMap(trigrams));
    const printedKey = printed ? nameKey(printed) : '';
    const hits = [];
    for (const s of suppliers) {
        const key = nameKey(s.name);
        if (key.length < 5)
            continue;
        const slips = slipsFor(key.length);
        const g = trigrams(key);
        const seen = g.filter((x) => grams.has(x)).length;
        let level = 0;
        if (seen >= Math.max(1, g.length - 3 * slips) && texts.some((t) => nearIn(key, t, slips)))
            level = 2;
        else if (printedKey.length >= 8 && key.length > printedKey.length && nearIn(printedKey, key, slipsFor(printedKey.length)))
            level = 1;
        if (level)
            hits.push({ s, len: key.length, level });
    }
    if (!hits.length)
        return { kind: 'NONE' };
    hits.sort((a, b) => b.level - a.level || b.len - a.len);
    const top = hits.filter((h) => h.level === hits[0].level && h.len === hits[0].len);
    if (top.length === 1)
        return { kind: 'ONE', supplier: top[0].s };
    return { kind: 'MANY', suppliers: top.map((h) => h.s) };
}
//# sourceMappingURL=bill-read.supplier.js.map