"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isGstRate = exports.UNIT_WORDS = exports.BR_TABLE_COLUMNS = void 0;
exports.readHeadRow = readHeadRow;
exports.findHead = findHead;
exports.stopKind = stopKind;
exports.buildColumns = buildColumns;
exports.fillRows = fillRows;
exports.lineAdds = lineAdds;
exports.nameColumns = nameColumns;
exports.splitTagged = splitTagged;
exports.assembleLines = assembleLines;
exports.unitWord = unitWord;
exports.splitQtyUnit = splitQtyUnit;
exports.headMore = headMore;
exports.readPageTable = readPageTable;
exports.readPageTableByLayout = readPageTableByLayout;
const client_1 = require("@prisma/client");
const bill_read_text_1 = require("./bill-read.text");
const HEADINGS = [
    ['sl', ['sl', 'slno', 'sno', 'srno', 'sr', 'sn', 'sino', 'serial', 'serialno', 'lineno']],
    ['name', ['description', 'descriptionofgoods', 'descriptionofgoodsservices', 'descriptionofgoodsandservices', 'particulars', 'item', 'items', 'itemname', 'itemdescription', 'itemdetails',
            'product', 'products', 'productname', 'productdescription', 'goods', 'name', 'commodity', 'material', 'nameofitem', 'nameofproduct', 'nameofgoods', 'details', 'articles', 'article']],
    ['code', ['code', 'itemcode', 'productcode', 'partno', 'sku', 'artno', 'pcode', 'itemno']],
    ['barcode', ['barcode', 'ean', 'eancode', 'upc', 'gtin']],
    ['hsn', ['hsn', 'hsnsac', 'hsncode', 'sac', 'hsnsaccode', 'hsnno']],
    ['qty', ['qty', 'quantity', 'qnty', 'billedqty', 'billqty', 'qtys', 'quan']],
    ['free', ['free', 'freeqty', 'schqty', 'bonus', 'freeqnty', 'schemeqty', 'foc']],
    ['unit', ['unit', 'units', 'uom', 'per', 'um', 'pack']],
    ['mrp', ['mrp', 'maxretailprice']],
    ['rate', ['rate', 'price', 'unitprice', 'unitrate', 'basicrate', 'prate', 'rateperunit', 'ratermrp', 'purrate', 'rateunit']],
    ['disc', ['disc', 'discount', 'dis', 'discper', 'discpct', 'discpercent', 'tradedisc', 'td', 'cd', 'dispct', 'discountpercent']],
    ['gst', ['gst', 'tax', 'gstrate', 'taxrate', 'gstper', 'taxper', 'taxpct', 'gstpct', 'igst', 'gstpercent', 'taxpercent', 'vat']],
    ['batch', ['batch', 'batchno', 'lot', 'lotno', 'batchnumber']],
    ['expiry', ['exp', 'expiry', 'expdt', 'expdate', 'expirydate', 'bestbefore', 'expy', 'usebefore']],
    ['amount', ['amount', 'amt', 'netamt', 'netamount', 'value', 'total', 'taxablevalue', 'taxableamount', 'taxableamt', 'taxable', 'linetotal', 'grossamount', 'grossamt', 'netvalue',
            'totalamount', 'totalamt', 'totalvalue', 'amountrs', 'amountinr']],
    ['other', ['cgst', 'sgst', 'utgst', 'cess', 'taxamt', 'gstamt', 'taxamount', 'gstamount', 'discamt', 'discamount', 'discountamount', 'weight', 'mfg', 'mfgdate', 'mfgdt', 'cgstamt', 'sgstamt', 'igstamt',
            'pkg', 'packing', 'size', 'brand', 'remarks']],
];
const HEADING_OF = new Map(HEADINGS.flatMap(([m, words]) => words.map((w) => [w, m])));
function headingMeaning(key, fuzzy) {
    const exact = HEADING_OF.get(key);
    if (exact)
        return exact;
    if (!fuzzy || key.length < 5)
        return null;
    for (const [want, m] of HEADING_OF)
        if (want.length >= 5 && (0, bill_read_text_1.nearWord)(key, want, true))
            return m;
    return null;
}
function readHeadRow(row, fuzzy) {
    const toks = row.toks, keys = toks.map((t) => (0, bill_read_text_1.brKey)(t.t));
    const cols = [];
    let i = 0;
    while (i < toks.length) {
        const t = toks[i];
        if (keys[i] === '') {
            if (t.t.includes('#') && !cols.length)
                cols.push({ meaning: 'sl', text: t.t, x0: t.x0, x1: t.x1, pct: false });
            else if (cols.length && t.x0 - cols[cols.length - 1].x1 < row.h * 1.5) {
                const c = cols[cols.length - 1];
                c.x1 = t.x1;
                c.text += ` ${t.t}`;
                if (t.t.includes('%'))
                    c.pct = true;
            }
            i++;
            continue;
        }
        let hit = null;
        for (let len = Math.min(4, toks.length - i); len >= 1 && !hit; len--) {
            let close = true;
            for (let j = i + 1; j < i + len; j++)
                if (toks[j].x0 - toks[j - 1].x1 > row.h * 2)
                    close = false;
            if (!close)
                continue;
            const phrase = keys.slice(i, i + len).join('');
            let m = headingMeaning(phrase, fuzzy && len === 1);
            if (!m && len === 1 && phrase === 'no' && !cols.length)
                m = 'sl';
            if (m)
                hit = { len, meaning: m };
        }
        const len = hit?.len ?? 1;
        const part = toks.slice(i, i + len);
        cols.push({ meaning: hit?.meaning ?? null, text: part.map((p) => p.t).join(' '), x0: part[0].x0, x1: part[part.length - 1].x1, pct: part.some((p) => p.t.includes('%')) });
        i += len;
    }
    const out = [];
    for (const c of cols) {
        const prev = out[out.length - 1];
        if (prev && c.meaning === null && prev.meaning !== null && c.x0 - prev.x1 < row.h * 0.6) {
            prev.x1 = c.x1;
            prev.text += ` ${c.text}`;
            if (c.pct)
                prev.pct = true;
        }
        else
            out.push(c);
    }
    return out;
}
exports.BR_TABLE_COLUMNS = 80;
const headScore = (cols) => new Set(cols.map((c) => c.meaning).filter((m) => m && m !== 'other')).size;
function findHead(pr, fromRow = 0) {
    let best = null;
    for (let i = fromRow; i < pr.rows.length; i++) {
        const cols = readHeadRow(pr.rows[i], pr.source === 'OCR');
        const score = headScore(cols);
        if (score < 3 || cols.length > exports.BR_TABLE_COLUMNS || !cols.some((c) => c.meaning === 'name' || c.meaning === 'qty' || c.meaning === 'rate' || c.meaning === 'amount'))
            continue;
        if (!best || score > best.score)
            best = { index: i, cols, score };
    }
    return best;
}
const STOP_STRONG = ['taxablevalue', 'taxableamount', 'taxableamt', 'taxable', 'subtotal', 'grosstotal', 'grossamount', 'grandtotal', 'nettotal', 'netamount', 'netamt', 'netpayable', 'totalamount',
    'totalvalue', 'totaltax', 'totalqty', 'totalitems', 'cgst', 'sgst', 'igst', 'utgst', 'roundoff', 'roundedoff', 'rounding', 'amountinwords', 'rupees', 'carriedforward', 'carriedover', 'broughtforward',
    'authorisedsignatory', 'authorizedsignatory', 'bankdetails', 'termsandconditions', 'termsconditions', 'declaration', 'invoicetotal', 'billamount', 'billtotal', 'amountpayable', 'invoicevalue', 'invoiceamount',
    'goodsoncesold', 'eoe', 'totalbeforetax', 'outputcgst', 'outputsgst', 'outputigst', 'amountdue', 'balancedue', 'totaldue', 'inputcgst', 'inputsgst', 'inputigst', 'addcgst', 'addsgst', 'addigst', 'gsttotal', 'taxtotal', 'noofitems'];
const STOP_WEAK = ['total', 'less', 'add', 'discount', 'page', 'bank', 'terms', 'cess', 'freight', 'packing', 'tcs', 'payable', 'note', 'remarks', 'transport', 'cartage', 'loading'];
const CONTINUED = ['continued', 'contd', 'continuedonnextpage', 'continuedonpage', 'cf', 'pto', 'continuednextpage', 'carriedforward', 'carriedover', 'contdonnextpage'];
function stopKind(row, fuzzy) {
    const keys = row.toks.map((t) => (0, bill_read_text_1.brKey)(t.t)).filter((k) => k !== '');
    if (!keys.length)
        return null;
    const alpha = keys.filter((k) => /[a-z]/.test(k) && !/\d/.test(k)).length;
    const starts = /^\d+$/.test(keys[0]) ? [0] : [0, 1];
    for (const s of starts) {
        for (let len = Math.min(4, keys.length - s); len >= 1; len--) {
            const phrase = keys.slice(s, s + len).join('');
            if (CONTINUED.some((w) => (0, bill_read_text_1.nearWord)(phrase, w, fuzzy)) || /^continued/.test(phrase) || /^contd/.test(phrase))
                return 'CONTINUED';
            if (STOP_STRONG.some((w) => (0, bill_read_text_1.nearWord)(phrase, w, fuzzy)))
                return 'TOTALS';
            if (len === 1 && s === 0 && STOP_WEAK.includes(phrase) && alpha <= 3)
                return 'TOTALS';
        }
    }
    return null;
}
const JUNK = /^[|_—–\-.:,'‘’"~=*°·•{}[\]()\\/!]+$/;
exports.UNIT_WORDS = new Set(['PCS', 'PC', 'NOS', 'NO', 'PKT', 'PKTS', 'PAC', 'PACK', 'KG', 'KGS', 'G', 'GM', 'GMS', 'GRM', 'L', 'LTR', 'LTRS', 'LIT', 'ML', 'BOX', 'BOXES', 'BAG', 'BAGS', 'DOZ', 'DZ', 'DZN',
    'BTL', 'BOTTLE', 'CASE', 'CS', 'CASES', 'JAR', 'TIN', 'EA', 'EACH', 'BDL', 'BUNDLE', 'ROLL', 'SET', 'PAIR', 'MTR', 'M', 'UNT', 'UNIT', 'CTN', 'CAR', 'CARTON', 'STRIP', 'TUBE', 'CAN', 'PKG', 'POUCH', 'SACHET', 'QTL', 'TON', 'MT']);
const GST_RATES = new Set([0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40]);
const isGstRate = (n) => GST_RATES.has(n);
exports.isGstRate = isGstRate;
const cellText = (toks) => toks.map((t) => t.t).join(' ');
function stripUnit(toks) {
    if (!toks.length)
        return toks;
    const out = toks.map((t) => { const g = /^(\d[\d.,]*)([A-Za-z].*)$/.exec(t.t); return g && unitWord(g[2]) ? { ...t, t: g[1] } : t; });
    for (let k = 1; k < out.length; k++)
        if (/\d/.test(out[k - 1].t) && unitWord(out.slice(k).map((t) => t.t).join('')))
            return out.slice(0, k);
    return out;
}
const hasNumber = (toks) => { if (!toks.length)
    return false; const r = (0, bill_read_text_1.readNumber)(stripUnit(toks).map((t) => t.t)); return r.value !== null || r.alts.length > 0; };
const overlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0);
function segments(toks, minGap) {
    const sorted = [...toks].sort((a, b) => a.x0 - b.x0);
    const segs = [];
    for (const t of sorted) {
        const last = segs[segs.length - 1];
        if (last && t.x0 - last.x1 < minGap) {
            last.x1 = Math.max(last.x1, t.x1);
            last.toks.push(t);
        }
        else
            segs.push({ x0: t.x0, x1: t.x1, toks: [t] });
    }
    return segs;
}
function share(toks, test) { return toks.length ? toks.filter(test).length / toks.length : 0; }
const isNumTok = (t) => (0, bill_read_text_1.parseNumber)(t.t.replace(/%$/, '')) !== null;
function buildColumns(heads, body, pr) {
    const ocr = pr.source === 'OCR';
    const all = body.flatMap((r) => r.toks).filter((t) => !JUNK.test(t.t));
    const usable = all.filter((t) => !ocr || t.c >= 30);
    const charW = (0, bill_read_text_1.brMedian)(usable.filter((t) => t.t.length >= 2).map((t) => (t.x1 - t.x0) / t.t.length)) || pr.charW;
    const segs = segments(usable, charW * 1.0);
    if (segs.length > exports.BR_TABLE_COLUMNS)
        return null;
    const drafts = heads.map((h) => ({ head: h, toks: [] }));
    const loose = [];
    for (const seg of segs) {
        const over = heads.map((h, i) => ({ i, o: overlap(seg.x0, seg.x1, h.x0, h.x1) })).filter((x) => x.o > 0);
        if (over.length === 1)
            drafts[over[0].i].toks.push(...seg.toks);
        else if (over.length > 1) {
            for (const t of seg.toks) {
                const best = over.map((x) => ({ i: x.i, o: overlap(t.x0, t.x1, heads[x.i].x0, heads[x.i].x1), d: Math.abs((t.x0 + t.x1) / 2 - (heads[x.i].x0 + heads[x.i].x1) / 2) }))
                    .sort((a, b) => (b.o > 0 ? 1 : 0) - (a.o > 0 ? 1 : 0) || (a.o > 0 && b.o > 0 ? b.o - a.o : a.d - b.d))[0];
                drafts[best.i].toks.push(t);
            }
        }
        else
            loose.push(seg);
    }
    const nameIdx = heads.findIndex((h) => h.meaning === 'name');
    const extra = [];
    for (const seg of loose) {
        const numeric = share(seg.toks, isNumTok) >= 0.6;
        const left = heads.map((h, i) => ({ h, i })).filter((x) => x.h.x1 <= seg.x0).pop();
        const right = heads.map((h, i) => ({ h, i })).find((x) => x.h.x0 >= seg.x1);
        if (!numeric && nameIdx >= 0 && left && left.i === nameIdx) {
            drafts[nameIdx].toks.push(...seg.toks);
            continue;
        }
        const near = [left, right].filter((x) => !!x && drafts[x.i].toks.length === 0)
            .map((x) => ({ i: x.i, d: Math.max(seg.x0 - x.h.x1, x.h.x0 - seg.x1) })).sort((a, b) => a.d - b.d)[0];
        if (near && near.d < charW * 6) {
            drafts[near.i].toks.push(...seg.toks);
            continue;
        }
        const paise = share(seg.toks, (t) => /^\d{2}$/.test(t.t) || t.t.length === 2) >= 0.7;
        if (paise && left && seg.x0 - Math.max(left.h.x1, ...drafts[left.i].toks.map((t) => t.x1)) < charW * 2.5 && share(drafts[left.i].toks, isNumTok) >= 0.6) {
            drafts[left.i].toks.push(...seg.toks);
            continue;
        }
        if (!numeric && left && left.h.meaning === null && seg.x0 - left.h.x1 < charW * 2) {
            drafts[left.i].toks.push(...seg.toks);
            continue;
        }
        extra.push({ head: null, toks: [...seg.toks] });
    }
    const cols = [...drafts, ...extra].filter((d) => d.head !== null || d.toks.length)
        .map((d) => {
        const x0 = d.toks.length ? Math.min(...d.toks.map((t) => t.x0)) : d.head.x0;
        const x1 = d.toks.length ? Math.max(...d.toks.map((t) => t.x1)) : d.head.x1;
        return { meaning: (d.head?.meaning ?? null), x0, x1, head: d.head?.text ?? null, pct: d.head?.pct ?? false, byHead: !!d.head?.meaning };
    })
        .sort((a, b) => a.x0 - b.x0);
    for (let i = cols.length - 1; i > 0; i--) {
        const c = cols[i], p = cols[i - 1];
        if (c.head !== null || c.x0 - p.x1 > charW * 2.5)
            continue;
        const mine = all.filter((t) => t.x0 >= c.x0 - 0.01 && t.x1 <= c.x1 + 0.01);
        const theirs = all.filter((t) => t.x0 >= p.x0 - 0.01 && t.x1 <= p.x1 + 0.01);
        if (mine.length && share(mine, (t) => /^\d{2}$/.test(t.t)) >= 0.7 && share(theirs, isNumTok) >= 0.6 && share(theirs, (t) => /\./.test(t.t)) < 0.3) {
            p.x1 = c.x1;
            cols.splice(i, 1);
        }
    }
    return cols;
}
function fillRows(cols, body) {
    return body.map((row) => {
        const cells = cols.map(() => []);
        for (const t of row.toks) {
            if (JUNK.test(t.t))
                continue;
            let best = -1, bestO = 0, near = -1, nearD = Infinity;
            cols.forEach((c, i) => {
                const o = overlap(t.x0, t.x1, c.x0, c.x1);
                if (o > bestO) {
                    bestO = o;
                    best = i;
                }
                const d = Math.max(c.x0 - t.x1, t.x0 - c.x1, 0);
                if (d < nearD) {
                    nearD = d;
                    near = i;
                }
            });
            const i = best >= 0 ? best : near;
            if (i >= 0)
                cells[i].push(t);
        }
        return { row, cells };
    });
}
const D = (v) => new client_1.Prisma.Decimal(v);
function lineAdds(qty, rate, amount, discPct, gstPct) {
    const near = qty * rate * (1 - (discPct ?? 0) / 100), far = (net, tol) => {
        const off = Math.abs(net - amount), err = 1e-9 + 1e-12 * (Math.abs(net) + Math.abs(amount));
        return off > tol + err ? false : off < tol - err ? true : null;
    };
    const plain = far(near, discPct ? 0.05 : 0.011), taxed = gstPct ? far(near * (1 + gstPct / 100), 0.05) : false;
    if (plain === true || taxed === true)
        return true;
    if (plain === false && taxed === false)
        return false;
    const gross = D(qty).times(rate);
    const net = discPct ? gross.times(D(100).minus(discPct)).div(100) : gross;
    const tol = discPct ? '0.05' : '0.011';
    if (net.minus(amount).abs().lessThanOrEqualTo(tol))
        return true;
    if (gstPct && net.times(D(100).plus(gstPct)).div(100).minus(amount).abs().lessThanOrEqualTo('0.05'))
        return true;
    return false;
}
const numbersOf = (toks) => { const r = (0, bill_read_text_1.readNumber)(stripUnit(toks).map((t) => t.t)); return r.value !== null ? [r.value] : r.alts.map((a) => a.value); };
function* addsCounts(rows, qs, rs, as, disc, gst, rateFirst) {
    const counts = new Int32Array(qs.length * rs.length * as.length), seen = new Int32Array(counts.length);
    const need = [...new Set([...qs, ...rs, ...as])];
    for (let n = 0; n < rows.length; n++) {
        const row = rows[n];
        if (n % 10 === 9)
            yield;
        const vals = new Map(need.map((c) => [c, numbersOf(row.cells[c])]));
        const amounts = as.flatMap((c, k) => vals.get(c).map((v) => ({ v, k, c }))).sort((x, y) => x.v - y.v);
        if (!amounts.length)
            continue;
        const d = disc >= 0 ? (0, bill_read_text_1.parsePercent)(row.cells[disc].map((t) => t.t)) : null;
        const g = gst >= 0 ? (0, bill_read_text_1.parsePercent)(row.cells[gst].map((t) => t.t)) : null;
        const mark = (i, j, sum, tol) => {
            const slack = tol + 1e-7;
            let lo = 0, hi = amounts.length;
            while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (amounts[mid].v < sum - slack)
                    lo = mid + 1;
                else
                    hi = mid;
            }
            for (; lo < amounts.length && amounts[lo].v <= sum + slack; lo++) {
                const { c, k } = amounts[lo];
                if (c === qs[i] || c === rs[j] || (rateFirst && rs[j] > c))
                    continue;
                const at = (i * rs.length + j) * as.length + k;
                if (seen[at] !== n + 1) {
                    seen[at] = n + 1;
                    counts[at]++;
                }
            }
        };
        qs.forEach((q, i) => rs.forEach((r, j) => {
            if (q === r)
                return;
            for (const qv of vals.get(q))
                for (const rv of vals.get(r)) {
                    if (!(qv > 0 && rv > 0))
                        continue;
                    const net = qv * rv * (1 - (d ?? 0) / 100);
                    mark(i, j, net, d ? 0.05 : 0.011);
                    if (g)
                        mark(i, j, net * (1 + g / 100), 0.05);
                }
        }));
    }
    return counts;
}
function* nameColumns(cols, rows) {
    const filled = (i) => rows.map((r) => r.cells[i]).filter((c) => c.length);
    const numericShare = (i) => { const f = filled(i); return f.length ? f.filter(hasNumber).length / f.length : 0; };
    const idx = (m) => cols.findIndex((c) => c.meaning === m);
    cols.forEach((c, i) => {
        if (c.meaning !== 'gst')
            return;
        const f = filled(i);
        const rates = f.filter((cell) => { const p = (0, bill_read_text_1.parsePercent)(cell.map((t) => t.t)); return p !== null && (0, exports.isGstRate)(p); }).length;
        if (f.length && rates / f.length < 0.6)
            c.meaning = 'other';
    });
    for (const m of new Set(cols.map((c) => c.meaning))) {
        if (m === 'other' || m === null)
            continue;
        const same = cols.map((c, i) => ({ c, i })).filter((x) => x.c.meaning === m);
        if (same.length < 2)
            continue;
        let keep = same[0].i;
        if (m === 'amount' && idx('qty') >= 0 && idx('rate') >= 0) {
            const counts = yield* addsCounts(rows, [idx('qty')], [idx('rate')], same.map((x) => x.i), idx('disc'), -1, false);
            const scored = same.map((x, k) => ({ i: x.i, n: counts[k] })).sort((a, b) => b.n - a.n);
            if (scored[0].n > 0)
                keep = scored[0].i;
        }
        for (const x of same)
            if (x.i !== keep)
                x.c.meaning = 'other';
    }
    const roles = ['qty', 'rate', 'amount'];
    const missing = roles.filter((m) => idx(m) < 0);
    const free = cols.map((c, i) => i).filter((i) => cols[i].meaning === null && numericShare(i) >= 0.6);
    if (missing.length && free.length) {
        const from = (m) => (missing.includes(m) ? free : [idx(m)]);
        const qs = from('qty'), rs = from('rate'), as = from('amount');
        const counts = yield* addsCounts(rows, qs, rs, as, idx('disc'), idx('gst'), true);
        let best = -1;
        for (let k = 0; k < counts.length; k++)
            if (counts[k] > (best < 0 ? 0 : counts[best]))
                best = k;
        const need = Math.min(2, rows.filter((r) => r.cells.some(hasNumber)).length);
        if (best >= 0 && counts[best] >= Math.max(1, need)) {
            const pair = Math.floor(best / as.length);
            cols[qs[Math.floor(pair / rs.length)]].meaning = 'qty';
            cols[rs[pair % rs.length]].meaning = 'rate';
            cols[as[best % as.length]].meaning = 'amount';
        }
    }
    if (idx('amount') < 0) {
        const cand = cols.map((c, i) => i).filter((i) => cols[i].meaning === null && numericShare(i) >= 0.6).pop();
        if (cand !== undefined)
            cols[cand].meaning = 'amount';
    }
    cols.forEach((c, i) => {
        if (c.meaning !== null)
            return;
        const f = filled(i);
        if (!f.length) {
            c.meaning = 'other';
            return;
        }
        const texts = f.map(cellText);
        const frac = (test) => texts.filter(test).length / texts.length;
        if (frac((s) => exports.UNIT_WORDS.has(s.toUpperCase().replace(/[^A-Z]/g, ''))) >= 0.6 && idx('unit') < 0)
            c.meaning = 'unit';
        else if (frac((s) => /^(\d{6}|\d{8})$/.test(s)) >= 0.6 && idx('hsn') < 0)
            c.meaning = 'hsn';
        else if (frac((s) => { const p = (0, bill_read_text_1.parsePercent)([s]); return p !== null && (0, exports.isGstRate)(p); }) >= 0.8 && idx('gst') < 0 && (frac((s) => s.includes('%')) > 0 || idx('qty') >= 0))
            c.meaning = 'gst';
        else if (frac((s) => /[-/]/.test(s) && (0, bill_read_text_1.parseExpiry)(s) !== null) >= 0.6 && idx('expiry') < 0)
            c.meaning = 'expiry';
        else
            c.meaning = 'other';
    });
    if (idx('sl') < 0 && cols.length) {
        const f = filled(0).map(cellText);
        if (cols[0].meaning === 'other' && f.length >= 2 && f.every((s) => /^\d{1,3}\.?$/.test(s)) && f.every((s, k) => k === 0 || parseInt(s, 10) === parseInt(f[k - 1], 10) + 1))
            cols[0].meaning = 'sl';
    }
    if (idx('name') < 0) {
        const wordy = cols.map((c, i) => ({ i, n: c.meaning === 'other' ? rows.reduce((s, r) => s + r.cells[i].filter((t) => /[A-Za-z]{2}/.test(t.t)).length, 0) : 0 })).sort((a, b) => b.n - a.n)[0];
        if (wordy && wordy.n >= rows.length)
            cols[wordy.i].meaning = 'name';
    }
}
const TAGS = [
    ['barcode', ['barcode', 'ean', 'eancode', 'upc', 'gtin'], (v) => /^\d{8,14}$/.test(v)],
    ['hsn', ['hsn', 'hsncode', 'hsnsac', 'sac'], (v) => /^\d{4,8}$/.test(v)],
    ['batch', ['batch', 'batchno', 'lot', 'lotno'], (v) => /[0-9A-Za-z]/.test(v)],
    ['expiry', ['exp', 'expiry', 'expdt', 'expdate'], (v) => (0, bill_read_text_1.parseExpiry)(v) !== null],
    ['mrp', ['mrp'], (v) => (0, bill_read_text_1.parseNumber)(v) !== null],
    ['code', ['code', 'itemcode', 'sku'], (v) => /[0-9]/.test(v)],
];
function splitTagged(cell) {
    const tagOf = (t) => TAGS.find(([, words]) => words.includes((0, bill_read_text_1.brKey)(t.t)));
    if (cell.length < 2 || !tagOf(cell[0]))
        return { name: cell, tagged: [] };
    const tagged = [];
    let i = 0;
    while (i < cell.length) {
        const tag = tagOf(cell[i]);
        if (!tag)
            return { name: cell, tagged: [] };
        let j = i + 1;
        while (j < cell.length && (0, bill_read_text_1.brKey)(cell[j].t) === '')
            j++;
        const value = cell[j];
        if (!value || !tag[2](value.t.replace(/^[:#.\-]+/, '').replace(/[,;.]+$/, '')))
            return { name: cell, tagged: [] };
        tagged.push([tag[0], [value]]);
        i = j + 1;
    }
    return { name: [], tagged };
}
function assembleLines(cols, rows, pr, opts = {}) {
    const ocr = pr.source === 'OCR';
    const at = (m) => cols.findIndex((c) => c.meaning === m);
    const iName = at('name'), iSl = at('sl'), iCode = at('code'), iAmount = at('amount');
    const figureCols = ['qty', 'rate', 'amount', 'mrp'].map(at).filter((i) => i >= 0);
    const nameCols = new Set([iName, iSl, iCode].filter((i) => i >= 0));
    const kinds = rows.map((r) => {
        const figures = figureCols.filter((i) => hasNumber(r.cells[i])).length;
        const amount = iAmount >= 0 && hasNumber(r.cells[iAmount]);
        const toks = r.cells.flat();
        if (!toks.length)
            return 'SKIP';
        const conf = toks.reduce((s, t) => s + t.c, 0) / toks.length;
        const beside = r.cells.filter((c, i) => c.length && !nameCols.has(i)).length;
        if (figures >= 2 || (amount && figureCols.length <= 2) || (figures >= 1 && beside >= 2) || beside >= 3)
            return ocr && conf < 30 ? 'SKIP' : 'ITEM';
        if (amount && figures === 1 && iName >= 0 && r.cells[iName].filter((t) => /[A-Za-z]{2}/.test(t.t)).length >= 2 && r.cells[iAmount].some((t) => /\d[.,]\d{2}$/.test(t.t)))
            return ocr && conf < 40 ? 'SKIP' : 'ITEM';
        if (ocr && conf < 40)
            return 'SKIP';
        const nameToks = (iName >= 0 ? r.cells[iName].length : 0) + (iCode >= 0 ? r.cells[iCode].length : 0) + (iSl >= 0 ? r.cells[iSl].length : 0);
        return nameToks > 0 && nameToks >= toks.length - 1 ? 'NAME' : 'SKIP';
    });
    const items = rows.map((r, i) => i).filter((i) => kinds[i] === 'ITEM');
    if (!items.length)
        return [];
    const pitch = items.length >= 2 ? (0, bill_read_text_1.brMedian)(items.slice(1).map((i, k) => rows[i].row.y - rows[items[k]].row.y)) : pr.medH * 3;
    const mineOf = new Map(items.map((i) => [i, [i]]));
    const prevItem = [], nextItem = [];
    for (let i = 0, last; i < rows.length; i++) {
        prevItem[i] = last;
        if (kinds[i] === 'ITEM')
            last = i;
    }
    for (let i = rows.length - 1, last; i >= 0; i--) {
        nextItem[i] = last;
        if (kinds[i] === 'ITEM')
            last = i;
    }
    rows.forEach((r, i) => {
        if (kinds[i] !== 'NAME')
            return;
        const prev = prevItem[i], next = nextItem[i];
        const dPrev = prev !== undefined ? r.row.y - rows[prev].row.y : Infinity;
        const dNext = next !== undefined ? rows[next].row.y - r.row.y : Infinity;
        const startsLine = (iSl >= 0 && r.cells[iSl].some((t) => /^\d{1,4}\.?$/.test(t.t))) || (iCode >= 0 && r.cells[iCode].length > 0);
        let to;
        if (startsLine)
            to = next !== undefined && dNext <= pitch * 1.2 ? next : undefined;
        else if (prev === undefined)
            to = next !== undefined && dNext <= pitch * (opts.headless ? 0.9 : 1.2) ? next : undefined;
        else if (next === undefined)
            to = dPrev <= pitch * 0.9 ? prev : undefined;
        else if (dPrev <= dNext * 0.8)
            to = prev;
        else if (dNext <= dPrev * 0.8)
            to = next;
        else
            to = iSl >= 0 && rows[next].cells[iSl].length > 0 ? prev : iName >= 0 && rows[next].cells[iName].length === 0 ? next : prev;
        if (to !== undefined)
            mineOf.get(to).push(i);
    });
    return items.map((it) => {
        const mine = mineOf.get(it).sort((a, b) => a - b);
        const toks = {};
        for (const i of mine)
            cols.forEach((c, k) => {
                if (c.meaning === 'other' || !rows[i].cells[k].length)
                    return;
                if (c.meaning !== 'name') {
                    (toks[c.meaning] ??= []).push(...rows[i].cells[k]);
                    return;
                }
                const { name, tagged } = splitTagged(rows[i].cells[k]);
                if (name.length)
                    (toks.name ??= []).push(...name);
                for (const [m, v] of tagged)
                    if (!toks[m]?.length && at(m) < 0)
                        toks[m] = v;
                    else
                        (toks.name ??= []).push(...v);
            });
        return { page: pr.page, rows: mine.map((i) => rows[i].row), toks };
    });
}
function unitWord(text) {
    const w = text.toUpperCase().replace(/[^A-Z]/g, '');
    return w && exports.UNIT_WORDS.has(w) ? w : null;
}
function splitQtyUnit(line) {
    const q = line.toks.qty;
    if (!q?.length)
        return false;
    const at = q.findIndex((t) => /^\d/.test(t.t));
    if (at < 0)
        return false;
    const t = q[at];
    const glued = /^(\d+(?:[.,]\d+)?)([A-Za-z].*)$/.exec(t.t);
    let qty, unit;
    if (glued && unitWord(glued[2])) {
        qty = [...q.slice(0, at), { ...t, t: glued[1] }];
        unit = [{ ...t, t: unitWord(glued[2]) }, ...q.slice(at + 1)];
    }
    else if (at < q.length - 1 && unitWord(q.slice(at + 1).map((u) => u.t).join(''))) {
        qty = q.slice(0, at + 1);
        unit = q.slice(at + 1);
    }
    else
        return false;
    unit = [{ ...unit[0], t: unitWord(unit.map((u) => u.t).join('')) ?? unit[0].t }];
    line.toks.qty = qty;
    if (!line.toks.unit?.length)
        line.toks.unit = unit;
    return true;
}
function bodyOf(pr, from) {
    const fuzzy = pr.source === 'OCR';
    for (let i = from; i < pr.rows.length; i++) {
        const s = stopKind(pr.rows[i], fuzzy);
        if (s)
            return { body: pr.rows.slice(from, i), stop: s, stopIndex: i };
    }
    return { body: pr.rows.slice(from), stop: null, stopIndex: pr.rows.length };
}
const INCL_TAX = /incl|inclusive|tax/i;
const HEAD_MORE = new Set(['no', 'nos', 'of', 'incl', 'inclusive', 'including', 'excl', 'exclusive', 'tax', 'taxes', 'goods', 'and', 'services', 'service', 'value', 'rs', 'inr',
    'rupees', 'per', 'unit', 'units', 'amount', 'amt', 'rate', 'qty', 'gst', 'percent', 'pct', 'code', 'paise', 'ps', 'mrp', 'price', 'details', 'name', 'description', 'hsn', 'sac', 'hsnsac', 'disc']);
function headMore(pr, head) {
    const cols = head.cols.map((c) => ({ ...c }));
    let next = head.index + 1, lastY = pr.rows[head.index].y;
    for (let k = 0; k < 3 && next < pr.rows.length; k++) {
        const row = pr.rows[next];
        const toks = row.toks.filter((t) => !JUNK.test(t.t));
        if (row.y - lastY > Math.max(pr.medH, row.h) * 2.4)
            break;
        if (!toks.length) {
            next++;
            continue;
        }
        const keys = toks.map((t) => (0, bill_read_text_1.brKey)(t.t)).filter((key) => key !== '');
        if (toks.some((t) => /\d/.test(t.t)) || !keys.some((key) => HEAD_MORE.has(key) || HEADING_OF.has(key)) || stopKind(row, pr.source === 'OCR'))
            break;
        for (const t of toks) {
            const c = cols.map((col) => ({ col, o: overlap(t.x0, t.x1, col.x0, col.x1) })).filter((x) => x.o > 0).sort((a, b) => b.o - a.o)[0]?.col;
            if (c)
                c.text += ` ${t.t}`;
        }
        lastY = row.y;
        next++;
    }
    const rates = cols.filter((c) => c.meaning === 'rate');
    for (const c of rates) {
        if (!INCL_TAX.test(c.text))
            continue;
        if (rates.some((r) => r !== c && !INCL_TAX.test(r.text)))
            c.meaning = 'other';
        else if (cols.some((o) => o.meaning === null && o.x0 > c.x1))
            c.meaning = null;
    }
    return { next, cols };
}
function* readPageTable(pr, carry) {
    const found = findHead(pr);
    yield;
    if (found) {
        const more = headMore(pr, found);
        const head = { index: found.index, cols: more.cols };
        const { body, stop, stopIndex } = bodyOf(pr, more.next);
        const cols = buildColumns(head.cols, body, pr);
        if (!cols)
            return null;
        const filled = fillRows(cols, body);
        yield;
        yield* nameColumns(cols, filled);
        if (!cols.some((c) => c.meaning === 'rate')) {
            const back = cols.find((c) => c.head !== null && /^\W*rate/i.test(c.head) && INCL_TAX.test(c.head) && c.meaning === 'other');
            if (back)
                back.meaning = 'rate';
        }
        return { page: pr.page, headIndex: head.index, cols, lines: assembleLines(cols, filled, pr), stop, stopIndex, bodyRows: body, headRow: pr.rows[head.index] };
    }
    if (!carry)
        return null;
    const { body, stop, stopIndex } = bodyOf(pr, 0);
    const cols = carry.map((c) => ({ ...c }));
    const lines = assembleLines(cols, fillRows(cols, body), pr, { headless: true });
    return lines.length ? { page: pr.page, headIndex: -1, cols, lines, stop, stopIndex, bodyRows: body, headRow: null } : null;
}
function* readPageTableByLayout(pr, layout) {
    const fuzzy = pr.source === 'OCR';
    const want = layout.headWords.map(bill_read_text_1.brKey).filter((k) => k);
    let headIndex = -1, bestHits = 0;
    if (want.length) {
        for (let i = 0; i < pr.rows.length; i++) {
            if (i % 10 === 9)
                yield;
            const keys = pr.rows[i].toks.map((t) => (0, bill_read_text_1.brKey)(t.t)).filter((k) => k);
            const hits = want.filter((w) => keys.some((k) => (0, bill_read_text_1.nearWord)(k, w, fuzzy))).length;
            if (hits > bestHits) {
                bestHits = hits;
                headIndex = i;
            }
        }
        if (bestHits < Math.max(2, Math.ceil(want.length * 0.6)))
            return null;
    }
    let from;
    if (headIndex >= 0)
        from = headIndex + 1;
    else {
        const top = layout.table.y0 * pr.height;
        from = pr.rows.findIndex((r) => r.y >= top);
        if (from < 0)
            return null;
    }
    const { body: toStop, stop, stopIndex } = bodyOf(pr, from);
    const bottom = layout.table.y1 * pr.height;
    const body = headIndex >= 0 || !(bottom > 0) ? toStop : toStop.filter((r) => r.y <= bottom);
    const base = layout.columns.map((c) => ({ meaning: c.meaning, x0: c.x0 * pr.width, x1: c.x1 * pr.width, head: null, pct: false, byHead: true })).sort((a, b) => a.x0 - b.x0);
    if (!base.length)
        return null;
    let shift = 0;
    if (layout.kind === 'SCAN' || pr.source === 'OCR') {
        const toks = body.flatMap((r) => r.toks).filter((t) => !JUNK.test(t.t));
        const inside = (dx) => {
            let n = 0;
            for (const t of toks)
                for (const c of base)
                    if (t.x0 >= c.x0 + dx - 1 && t.x1 <= c.x1 + dx + 1) {
                        n++;
                        break;
                    }
            return n;
        };
        let best = inside(0);
        const step = pr.charW * 0.5 || 1;
        for (let k = -40; k <= 40; k++) {
            if (k % 10 === 0)
                yield;
            const n = inside(k * step);
            if (n > best || (n === best && Math.abs(k * step) < Math.abs(shift))) {
                best = n;
                shift = k * step;
            }
        }
    }
    const cols = base.map((c) => ({ ...c, x0: c.x0 + shift, x1: c.x1 + shift }));
    const lines = assembleLines(cols, fillRows(cols, body), pr);
    return { page: pr.page, headIndex, cols, lines, stop, stopIndex, bodyRows: body, headRow: headIndex >= 0 ? pr.rows[headIndex] : null };
}
//# sourceMappingURL=bill-read.table.js.map