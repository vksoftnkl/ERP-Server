"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rankSimilar = exports.BrItemIndex = exports.BR_NAME_LETTERS = exports.BR_SIMILAR_LEAD = exports.BR_SIMILAR_MIN = exports.BR_ALIKE_MIN = exports.nameSimilarity = void 0;
exports.normaliseBillItemName = normaliseBillItemName;
exports.namesDisagree = namesDisagree;
exports.sameUnit = sameUnit;
const bill_read_yield_1 = require("./bill-read.yield");
const UNIT_ALIAS = { GM: 'G', GMS: 'G', GRM: 'G', GRAM: 'G', GRAMS: 'G', KGS: 'KG', KILO: 'KG', LTR: 'L', LTRS: 'L', LIT: 'L', LITRE: 'L', LITRES: 'L', LITER: 'L',
    MLS: 'ML', PC: 'PCS', PIECE: 'PCS', PIECES: 'PCS', NO: 'NOS', PKT: 'PACK', PKTS: 'PACK', PAC: 'PACK', PACKET: 'PACK', PACKS: 'PACK' };
function normaliseBillItemName(name) {
    return name.toUpperCase().replace(/[^A-Z0-9.]+/g, ' ').replace(/(\d)\s*([A-Z]+)\b/g, '$1 $2').replace(/\.(?!\d)/g, ' ')
        .split(/\s+/).filter((w) => w).map((w) => UNIT_ALIAS[w] ?? w).join(' ');
}
const trigrams = (s) => {
    const out = new Map();
    const p = `  ${s} `;
    for (let i = 0; i + 3 <= p.length; i++) {
        const g = p.slice(i, i + 3);
        out.set(g, (out.get(g) ?? 0) + 1);
    }
    return out;
};
function dice(a, b) {
    let both = 0, na = 0, nb = 0;
    for (const [g, n] of a) {
        na += n;
        both += Math.min(n, b.get(g) ?? 0);
    }
    for (const n of b.values())
        nb += n;
    return na + nb ? (2 * both) / (na + nb) : 0;
}
function abbreviates(short, long) {
    if (short.length < 3 || short.length >= long.length || short[0] !== long[0])
        return false;
    let i = 0;
    for (const ch of long)
        if (ch === short[i])
            i++;
    return i === short.length && !/\d/.test(short);
}
function readyName(name) {
    const norm = normaliseBillItemName(name), words = norm ? norm.split(' ') : [];
    const tri = norm ? trigrams(norm) : new Map();
    let triples = 0;
    for (const n of tri.values())
        triples += n;
    return { norm, words, nums: words.filter((w) => /^\d+(\.\d+)?$/.test(w)).join(' '), tri, triples };
}
const otherPack = (a, b) => a.nums !== '' && b.nums !== '' && a.nums !== b.nums;
const wordScore = (w, x) => (x === w ? 1 : abbreviates(w, x) || abbreviates(x, w) ? 0.7 : 0);
function alike(a, b) {
    if (!a.norm || !b.norm)
        return 0;
    if (a.norm === b.norm)
        return 1;
    const used = new Set();
    let hit = 0;
    for (const w of a.words) {
        let best = -1, score = 0;
        b.words.forEach((x, j) => {
            if (used.has(j))
                return;
            const s = wordScore(w, x);
            if (s > score) {
                score = s;
                best = j;
            }
        });
        if (best >= 0) {
            used.add(best);
            hit += score;
        }
    }
    const words = (2 * hit) / (a.words.length + b.words.length);
    const score = 0.6 * words + 0.4 * dice(a.tri, b.tri) - (otherPack(a, b) ? 0.25 : 0);
    return Math.max(0, Math.min(1, score));
}
const nameSimilarity = (printed, ours) => alike(readyName(printed), readyName(ours));
exports.nameSimilarity = nameSimilarity;
exports.BR_ALIKE_MIN = 0.3;
function namesDisagree(printed, ours) {
    const a = readyName(printed), b = readyName(ours);
    return !!a.norm && !!b.norm && (otherPack(a, b) || alike(a, b) < exports.BR_ALIKE_MIN);
}
exports.BR_SIMILAR_MIN = 0.6;
exports.BR_SIMILAR_LEAD = 0.05;
exports.BR_NAME_LETTERS = 300;
const round3 = (s) => Math.round(Math.max(0, Math.min(1, s)) * 1000) / 1000;
class BrItemIndex {
    items = [];
    byTriple = new Map();
    byWord = new Map();
    wordsByLetter = new Map();
    near = new Map();
    shared = new Float64Array(0);
    hits = new Float64Array(0);
    lastWord = new Int32Array(0);
    static *build(items) {
        const index = new BrItemIndex();
        const order = new Intl.Collator();
        const sorted = [...items].sort((a, b) => order.compare(a.itemName, b.itemName));
        yield;
        for (let i = 0; i < sorted.length; i++) {
            index.add(sorted[i]);
            if (i % 200 === 199)
                yield;
        }
        index.shared = new Float64Array(sorted.length);
        index.hits = new Float64Array(sorted.length);
        index.lastWord = new Int32Array(sorted.length);
        return index;
    }
    add(it) {
        const no = this.items.length, name = readyName(it.itemName);
        this.items.push({ it, name });
        for (const [g, n] of name.tri) {
            const l = this.byTriple.get(g);
            if (l)
                l.push(no, n);
            else
                this.byTriple.set(g, [no, n]);
        }
        for (const w of new Set(name.words)) {
            const l = this.byWord.get(w);
            if (l) {
                l.push(no);
                continue;
            }
            this.byWord.set(w, [no]);
            const same = this.wordsByLetter.get(w[0]);
            if (same)
                same.push(w);
            else
                this.wordsByLetter.set(w[0], [w]);
        }
    }
    nearWords(w) {
        const known = this.near.get(w);
        if (known)
            return known;
        const out = { exact: this.byWord.has(w) ? w : null, short: (this.wordsByLetter.get(w[0]) ?? []).filter((x) => x !== w && wordScore(w, x) > 0) };
        this.near.set(w, out);
        return out;
    }
    static hintScore(hint, it) {
        let s = 0;
        if (hint.hsn && it.hsn)
            s += hint.hsn.slice(0, 4) === it.hsn.slice(0, 4) ? 0.05 : -0.05;
        if (hint.gstPct !== null && it.gstPct !== null)
            s += hint.gstPct === it.gstPct ? 0.03 : -0.05;
        if (hint.mrp !== null && it.mrp !== null && it.mrp > 0)
            s += Math.abs(hint.mrp - it.mrp) < 0.005 ? 0.05 : 0;
        return s;
    }
    rank(hint) {
        const a = readyName(hint.name.slice(0, exports.BR_NAME_LETTERS));
        const { shared, hits, lastWord } = this;
        shared.fill(0);
        hits.fill(0);
        lastWord.fill(0);
        for (const [g, n] of a.tri) {
            const l = this.byTriple.get(g);
            if (l)
                for (let i = 0; i < l.length; i += 2)
                    shared[l[i]] += Math.min(n, l[i + 1]);
        }
        a.words.forEach((w, k) => {
            const { exact, short } = this.nearWords(w);
            const count = (x, score) => { for (const no of this.byWord.get(x))
                if (lastWord[no] !== k + 1) {
                    lastWord[no] = k + 1;
                    hits[no] += score;
                } };
            if (exact)
                count(exact, 1);
            for (const x of short)
                count(x, 0.7);
        });
        const top = [];
        for (let no = 0; no < this.items.length; no++) {
            if (!shared[no] && !hits[no])
                continue;
            const { it, name } = this.items[no];
            const hintScore = BrItemIndex.hintScore(hint, it);
            const most = a.norm === name.norm ? 1 : 0.6 * Math.min(1, (2 * hits[no]) / (a.words.length + name.words.length)) + (0.8 * shared[no]) / (a.triples + name.triples) - (otherPack(a, name) ? 0.25 : 0);
            const reach = round3(Math.max(0, most) + hintScore + 1e-9);
            if (reach < exports.BR_ALIKE_MIN || (top.length === 5 && reach <= top[4].score))
                continue;
            const score = round3(alike(a, name) + hintScore);
            if (score < exports.BR_ALIKE_MIN || (top.length === 5 && score <= top[4].score))
                continue;
            let at = top.length;
            while (at > 0 && top[at - 1].score < score)
                at--;
            top.splice(at, 0, { itemId: it.itemId, itemName: it.itemName, score });
            if (top.length > 5)
                top.pop();
        }
        const [first, next] = top;
        return { pick: first && first.score >= exports.BR_SIMILAR_MIN && (!next || first.score - next.score >= exports.BR_SIMILAR_LEAD) ? first : null, candidates: top };
    }
}
exports.BrItemIndex = BrItemIndex;
const rankSimilar = (hint, items) => (0, bill_read_yield_1.runSteps)(BrItemIndex.build(items)).rank(hint);
exports.rankSimilar = rankSimilar;
function sameUnit(printed, names) {
    const k = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const p = k(printed);
    return !!p && names.some((n) => !!n && k(n) === p);
}
//# sourceMappingURL=bill-read.match.js.map