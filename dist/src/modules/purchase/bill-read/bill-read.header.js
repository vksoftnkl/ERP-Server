"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.emptyCell = exports.srcOf = exports.BR_CONF_OK_DIGITS = exports.BR_CONF_OK = void 0;
exports.cellOf = cellOf;
exports.findBillNo = findBillNo;
exports.findBillDate = findBillDate;
exports.findBillNoAndDate = findBillNoAndDate;
exports.readSpot = readSpot;
exports.buyerHeadings = buyerHeadings;
exports.findGstins = findGstins;
exports.findSupplierName = findSupplierName;
exports.findIrn = findIrn;
exports.findAckNo = findAckNo;
exports.amountInWords = amountInWords;
exports.readTotals = readTotals;
exports.decodeEInvoiceQr = decodeEInvoiceQr;
const bill_read_rows_1 = require("./bill-read.rows");
const bill_read_text_1 = require("./bill-read.text");
exports.BR_CONF_OK = 85;
exports.BR_CONF_OK_DIGITS = 90;
const srcOf = (pr) => ({ ocr: pr?.source === 'OCR', poor: !!pr?.poor });
exports.srcOf = srcOf;
function cellOf(toks, value, page, src, state) {
    const conf = toks.length ? (src.ocr ? Math.round(Math.min(...toks.map((t) => t.c))) : 100) : 0;
    const need = typeof value === 'number' || toks.some((t) => /\d/.test(t.t)) ? exports.BR_CONF_OK_DIGITS : exports.BR_CONF_OK;
    const st = state ?? (value === null ? 'LOOK' : !src.ocr || (!src.poor && conf >= need) ? 'OK' : 'LOOK');
    return { value, raw: toks.map((t) => t.t).join(' '), page: toks[0]?.page ?? page, box: (0, bill_read_rows_1.unionBox)(toks), conf, state: st };
}
const emptyCell = (page, state = 'OK') => ({ value: null, raw: '', page, box: null, conf: 0, state });
exports.emptyCell = emptyCell;
const labelKey = (t) => (0, bill_read_text_1.brKey)(t) + (t.includes('#') ? 'no' : '');
function findLabels(rows, sequences, fuzzy, notAfter = []) {
    const hits = [];
    for (const row of rows) {
        const keys = row.toks.map((t) => labelKey(t.t));
        for (let i = 0; i < keys.length; i++) {
            for (const seq of sequences) {
                let j = i, ok = true;
                for (const want of seq) {
                    while (j < keys.length && keys[j] === '')
                        j++;
                    if (j >= keys.length || !(0, bill_read_text_1.nearWord)(keys[j], want, fuzzy)) {
                        ok = false;
                        break;
                    }
                    j++;
                }
                if (!ok)
                    continue;
                const before = keys.slice(0, i).filter((k) => k !== '').slice(-2);
                const last = before[before.length - 1];
                if (last && before.some((k) => notAfter.includes(k)) && (notAfter.includes(last) || ['no', 'note', 'ref'].includes(last)))
                    continue;
                hits.push({ row, from: i, to: j });
                break;
            }
        }
    }
    return hits;
}
const BILL_NO_LABELS = [['invoice', 'no'], ['invoice', 'number'], ['inv', 'no'], ['bill', 'no'], ['bill', 'number'], ['invoiceno'], ['invno'], ['billno'], ['invoiceno'],
    ['voucher', 'no'], ['memo', 'no'], ['doc', 'no'], ['document', 'no'], ['docno'], ['ref', 'no'], ['invoice', 'num']];
const DATE_LABELS_STRONG = [['invoice', 'date'], ['bill', 'date'], ['inv', 'date'], ['invoicedate'], ['billdate'], ['invdate'], ['date', 'of', 'invoice'], ['doc', 'date'], ['invoice', 'dt'], ['bill', 'dt']];
const DATE_LABELS = [['date'], ['dated'], ['dt']];
const NOT_BILL_DATE = ['due', 'ack', 'exp', 'expiry', 'delivery', 'order', 'po', 'lr', 'challan', 'dc', 'eway', 'ewb', 'mfg', 'supply', 'irn', 'print', 'payment', 'pay', 'grn', 'despatch', 'dispatch', 'so'];
const NEXT_LABEL = new Set(['date', 'dated', 'dt', 'gstin', 'gst', 'state', 'pan', 'phone', 'ph', 'mobile', 'time', 'page', 'po', 'order', 'due', 'eway', 'place', 'invoice', 'bill']);
function afterLabel(hit) {
    const out = [];
    for (let i = hit.to; i < hit.row.toks.length; i++) {
        const t = hit.row.toks[i];
        const k = labelKey(t.t);
        if (k === '')
            continue;
        if (NEXT_LABEL.has(k) || NEXT_LABEL.has(k.replace(/no$/, '')))
            break;
        out.push(t);
    }
    return out;
}
function letterW(toks) {
    const n = toks.reduce((s, t) => s + t.t.length, 0);
    return n ? Math.max(1e-6, toks.reduce((s, t) => s + (t.x1 - t.x0), 0) / n) : 1;
}
function underLabel(rows, hit) {
    const i = rows.indexOf(hit.row);
    const label = hit.row.toks.slice(hit.from, hit.to).filter((t) => labelKey(t.t) !== '');
    if (i < 0 || !label.length)
        return [];
    const cw = letterW(label);
    const x0 = label[0].x0, labelEnd = label[label.length - 1].x1;
    const next = hit.row.toks.slice(hit.to).find((t) => /[A-Za-z]{3}/.test(t.t) && t.x0 > labelEnd + cw);
    const right = next ? next.x0 - cw * 0.5 : Infinity;
    for (let j = i + 1; j < rows.length && j <= i + 3; j++) {
        const r = rows[j];
        if (r.y - hit.row.y > Math.max(hit.row.h, r.h) * 3.5)
            break;
        const at = r.toks.findIndex((t) => t.x0 >= x0 - cw * 2 && t.x0 <= x0 + cw * 8 && t.x0 < right && labelKey(t.t) !== '');
        if (at < 0)
            continue;
        const out = [r.toks[at]];
        for (let k = at + 1; k < r.toks.length && r.toks[k].x0 - out[out.length - 1].x1 < r.h * 0.6 && r.toks[k].x0 < right; k++)
            out.push(r.toks[k]);
        return /\d/.test(out.map((t) => t.t).join('')) ? out : [];
    }
    return [];
}
function weakRight(hit, take, ocr) {
    const label = hit.row.toks.slice(hit.from, hit.to).filter((t) => labelKey(t.t) !== '');
    if (!label.length || !take.length)
        return true;
    return take[0].x0 - label[label.length - 1].x1 > letterW(label) * 8 || (ocr && Math.min(...take.map((t) => t.c)) < 45);
}
const billNoValue = (toks) => toks.map((t) => t.t).join('').replace(/^[:.#]+/, '').replace(/[,;:.]+$/, '');
function billNoHit(rows, src, page) {
    const ocr = src.ocr;
    for (const hit of findLabels(rows, BILL_NO_LABELS, ocr)) {
        const toks = afterLabel(hit).filter((t) => !/^[:.\-]+$/.test(t.t));
        let take = [];
        if (toks.length && /[0-9A-Za-z]/.test(toks[0].t)) {
            take = [toks[0]];
            for (let i = 1; i < toks.length && toks[i].x0 - take[take.length - 1].x1 < hit.row.h * 0.25; i++)
                take.push(toks[i]);
            if (!/\d/.test(billNoValue(take)))
                take = [];
        }
        if (!take.length || weakRight(hit, take, ocr)) {
            const below = underLabel(rows, hit);
            if (below.length && billNoValue(below))
                take = below;
        }
        const value = billNoValue(take);
        if (!value || !/\d/.test(value))
            continue;
        return { cell: cellOf(take, value, page, src), row: hit.row };
    }
    return { cell: (0, exports.emptyCell)(page, 'ERROR'), row: null };
}
function findBillNo(rows, src, page) {
    return billNoHit(rows, src, page).cell;
}
function dateFrom(toks) {
    for (let n = 1; n <= Math.min(3, toks.length); n++) {
        const part = toks.slice(0, n);
        for (const joiner of [' ', '', '-']) {
            const v = (0, bill_read_text_1.parseBillDate)(part.map((t) => t.t.replace(/^[:.]+/, '').replace(/[,;.]+$/, '')).join(joiner));
            if (v)
                return { value: v, used: part };
        }
    }
    return null;
}
function findBillDate(rows, src, page, near = null) {
    const ocr = src.ocr;
    for (const labels of [DATE_LABELS_STRONG, DATE_LABELS]) {
        const hits = findLabels(rows, labels, ocr, NOT_BILL_DATE);
        if (near && labels === DATE_LABELS)
            hits.sort((a, b) => Math.abs(a.row.y - near.y) - Math.abs(b.row.y - near.y));
        for (const hit of hits) {
            const d = dateFrom(afterLabel({ ...hit, to: hit.to }).filter((t) => !/^[:.\-—–]+$/.test(t.t))) ?? dateFrom(underLabel(rows, hit));
            if (d)
                return cellOf(d.used, d.value, page, src);
        }
    }
    for (const row of rows)
        for (let i = 0; i < row.toks.length; i++) {
            const d = dateFrom(row.toks.slice(i, i + 3));
            if (d && /\d{4}|\d{2}[-/.]\d{2}[-/.]\d{2}|\d{1,2}[-/. ]?[A-Za-z]{3,9}[-/. ]?\d{2}/.test(d.used.map((t) => t.t).join(' ')))
                return cellOf(d.used, d.value, page, src, 'LOOK');
        }
    return (0, exports.emptyCell)(page, 'ERROR');
}
function findBillNoAndDate(rows, src, page) {
    const no = billNoHit(rows, src, page);
    return { billNo: no.cell, billDate: findBillDate(rows, src, page, no.row) };
}
function readSpot(spot, pr) {
    if (!spot)
        return null;
    const ocr = pr.source === 'OCR';
    const want = spot.label.split(/\s+/).map(labelKey).filter((k) => k);
    if (want.length) {
        const hit = findLabels(pr.rows, [want], ocr)[0];
        if (hit) {
            const toks = afterLabel(hit).filter((t) => !/^[:.\-]+$/.test(t.t));
            if (toks.length)
                return { toks, byLabel: true };
        }
    }
    if (!(spot.w > 0 && spot.h > 0))
        return null;
    const x0 = spot.x * pr.width, x1 = (spot.x + spot.w) * pr.width, y0 = spot.y * pr.height, y1 = (spot.y + spot.h) * pr.height;
    const padX = (x1 - x0) * 0.1, padY = (y1 - y0) * 0.25;
    const toks = pr.rows.flatMap((r) => r.toks).filter((t) => { const cx = (t.x0 + t.x1) / 2; return cx >= x0 - padX && cx <= x1 + padX && t.cy >= y0 - padY && t.cy <= y1 + padY; });
    return toks.length ? { toks: toks.sort((a, b) => a.cy - b.cy || a.x0 - b.x0), byLabel: false } : null;
}
const GSTIN_LABELS = new Set(['gstin', 'gst', 'gstno', 'gstinuin', 'gstn', 'gstinno', 'gstin/uin']);
const BUYER_WORDS = new Set(['to', 'buyer', 'billto', 'shipto', 'consignee', 'customer', 'billedto', 'shippedto', 'party', 'buyers', 'recipient', 'deliverto']);
const GSTINS_MOST = 40;
const BUYER_HEADS = new Set(['buyer', 'consignee', 'receiver', 'billto', 'shipto', 'billedto', 'shippedto', 'soldto', 'deliverto', 'deliveredto']);
function buyerHeadings(rows) {
    const out = [];
    for (const row of rows) {
        const solid = row.toks.map((t) => ({ t, k: (0, bill_read_text_1.brKey)(t.t) })).filter((s) => s.k !== '');
        for (let i = 0; i < solid.length; i++) {
            const k = solid[i].k, next = solid[i + 1]?.k ?? '';
            const two = k + next;
            const head = (BUYER_HEADS.has(k) && !(k === 'buyer' && next === 'order')) || (k === 'buyers' && next !== 'order' && next !== 'ref')
                || ['billto', 'shipto', 'billedto', 'shippedto', 'soldto', 'deliverto', 'deliveredto'].includes(two);
            if (head) {
                out.push({ x: solid[i].t.x0, y: row.y, row });
                break;
            }
        }
    }
    return out;
}
function gstinRest(rows, ri, i) {
    const t = rows[ri].toks[i];
    const raw = t.t.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (raw.length < 4 || raw.length > 13 || !/^\d{2}[A-Z]/.test(raw))
        return null;
    const cw = letterW([t]);
    const fits = (c) => {
        if (!c)
            return false;
        const r = c.t.toUpperCase().replace(/[^0-9A-Z]/g, '');
        return r.length >= 2 && raw.length + r.length >= 15 && raw.length + r.length <= 16 && /\d/.test(r);
    };
    const same = rows[ri].toks[i + 1];
    if (fits(same) && same.x0 - t.x1 < cw * 1.5)
        return same;
    const below = rows[ri + 1];
    if (below && below.y - rows[ri].y < Math.max(rows[ri].h, below.h) * 2.2)
        return below.toks.find((c) => fits(c) && Math.abs(c.x0 - t.x1) < cw * 2) ?? null;
    return null;
}
function findGstins(rows, ocr, buyerGstin) {
    const out = [];
    const buyer = (buyerGstin ?? '').trim().toUpperCase();
    const width = Math.max(1, ...rows.flatMap((r) => r.toks.map((t) => t.x1)));
    const heads = buyerHeadings(rows);
    const used = new Set();
    rows.forEach((row, ri) => {
        if (out.length >= GSTINS_MOST)
            return;
        const keys = row.toks.map((t) => (0, bill_read_text_1.brKey)(t.t));
        row.toks.forEach((t, i) => {
            if (out.length >= GSTINS_MOST || used.has(t))
                return;
            let toks = [t];
            let raw = t.t.toUpperCase().replace(/[^0-9A-Z]/g, '');
            const rest = gstinRest(rows, ri, i);
            if (rest) {
                toks = [t, rest];
                raw += rest.t.toUpperCase().replace(/[^0-9A-Z]/g, '');
            }
            if (raw.length < 14 || raw.length > 16 || (raw.match(/\d/g) ?? []).length < 4)
                return;
            const labelled = keys.slice(0, i).some((k) => GSTIN_LABELS.has(k) || /^gstin/.test(k));
            const shaped = bill_read_text_1.BR_GSTIN_SHAPE.test(raw);
            if (!shaped && !labelled && !rest)
                return;
            let value = raw, valid = shaped && (0, bill_read_text_1.isValidGstin)(raw), repaired = false;
            if (!valid) {
                const fixes = (0, bill_read_text_1.repairGstin)(raw);
                if (fixes.length === 1) {
                    value = fixes[0];
                    valid = true;
                    repaired = true;
                }
            }
            if (rest && !valid)
                return;
            if (rest)
                used.add(rest);
            const forBuyer = keys.slice(0, i).some((k) => BUYER_WORDS.has(k))
                || heads.some((h) => row.y > h.y && t.x0 >= h.x - width * 0.12 && t.x0 <= h.x + width * 0.4);
            const ours = !!buyer && (value === buyer || raw === buyer || (0, bill_read_text_1.editDistance)(value, buyer, 2) <= 2);
            const role = ours || forBuyer ? 'BUYER' : 'SUPPLIER';
            out.push({ value, raw: toks.map((x) => x.t).join(' '), valid, repaired, role, page: t.page, box: (0, bill_read_rows_1.unionBox)(toks), conf: ocr ? Math.round(Math.min(...toks.map((x) => x.c))) : 100 });
        });
    });
    const sup = out.filter((g) => g.role === 'SUPPLIER');
    const keep = sup[0] && !sup[0].valid ? sup.find((g) => g.valid && (0, bill_read_text_1.editDistance)(g.value, sup[0].value, 3) <= 3) ?? sup[0] : sup[0];
    for (const g of sup)
        if (g !== keep)
            g.role = 'BUYER';
    return out;
}
const NOT_NAME_NEAR = ['invoice', 'einvoice', 'taxinvoice', 'original', 'duplicate', 'triplicate', 'recipient', 'quotation', 'estimate'];
const NOT_NAME = /^(tax|taxinvoice|invoice|gst|gstin|gstinuin|uin|irn|ack|ackno|original|duplicate|triplicate|recipient|forrecipient|bill|billofsupply|memo|estimate|quotation|einvoice|phone|ph|mobile|mob|cell|email|mail|state|code|date|dated|pan|cin|fssai|website|www|page|printed)$/;
function findSupplierName(rows, ocr) {
    const heads = buyerHeadings(rows);
    const stop = heads.length ? heads[0].y : Infinity;
    const texts = [];
    for (const row of rows.slice(0, 30)) {
        if (row.y >= stop)
            break;
        const groups = [];
        for (const t of row.toks) {
            if (ocr && (t.c < 50 || (t.t.length === 1 && !/[A-Za-z0-9]/.test(t.t))))
                continue;
            const g = groups[groups.length - 1];
            if (g && t.x0 - g[g.length - 1].x1 < row.h * 2.5)
                g.push(t);
            else
                groups.push([t]);
        }
        for (const g of groups) {
            const text = g.map((t) => t.t).join(' ').replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
            const keys = text.split(' ').map(bill_read_text_1.brKey).filter((k) => k !== '');
            const letters = (text.match(/[A-Za-z]/g) ?? []).length, digits = (text.match(/\d/g) ?? []).length;
            if (letters < 4 || digits > letters / 3 || keys.some((k) => NOT_NAME.test(k) || (ocr && k.length >= 5 && NOT_NAME_NEAR.some((w) => (0, bill_read_text_1.nearWord)(k, w, true))))
                || /@|\.com\b/i.test(text))
                continue;
            if (keys.length === 1 && keys[0].length < 5)
                continue;
            texts.push(text.toUpperCase());
            break;
        }
    }
    return texts.length ? { name: texts[0], rows: texts } : null;
}
function findIrn(rows, src, page) {
    for (const row of rows)
        for (const t of row.toks) {
            const s = t.t.replace(/[^0-9a-fA-F]/g, '');
            if (s.length === 64 && s.length >= t.t.length - 2)
                return cellOf([t], s.toLowerCase(), page, src);
        }
    const hexOf = (t) => (/^[:\-]*[0-9a-fA-F]{4,}[-:]?$/.test(t.t) ? t.t.replace(/[^0-9a-fA-F]/g, '') : null);
    for (let ri = 0; ri < rows.length; ri++) {
        const row = rows[ri];
        const at = row.toks.findIndex((t) => (0, bill_read_text_1.brKey)(t.t) === 'irn' || (0, bill_read_text_1.brKey)(t.t) === 'irnno');
        if (at < 0)
            continue;
        const take = [];
        let hex = '';
        for (const t of row.toks.slice(at + 1)) {
            if (/^[:\-]+$/.test(t.t))
                continue;
            const h = hexOf(t);
            if (h === null)
                break;
            take.push(t);
            hex += h;
        }
        const next = rows[ri + 1];
        if (take.length && hex.length < 64 && next && next.y - row.y < Math.max(row.h, next.h) * 2) {
            for (const t of next.toks.filter((x) => x.x0 >= take[0].x0 - letterW(take) * 2)) {
                const h = hexOf(t);
                if (h === null)
                    break;
                take.push(t);
                hex += h;
                if (hex.length >= 64)
                    break;
            }
        }
        if (hex.length === 64)
            return cellOf(take, hex.toLowerCase(), page, src);
    }
    return (0, exports.emptyCell)(page);
}
function findAckNo(rows, src, page) {
    for (const hit of findLabels(rows, [['ack', 'no'], ['ackno'], ['acknowledgement', 'no'], ['ack', 'number']], src.ocr)) {
        const toks = afterLabel(hit).filter((t) => !/^[:.\-]+$/.test(t.t));
        const v = toks[0]?.t.replace(/^[:.]+/, '').replace(/[.,;]+$/, '') ?? '';
        if (/^\d{12,20}$/.test(v))
            return cellOf([toks[0]], v, page, src);
    }
    return (0, exports.emptyCell)(page);
}
const TOTAL_LABELS = [
    ['taxable', ['taxablevalue', 'taxableamount', 'taxableamt', 'taxable', 'subtotal', 'grossamount', 'grosstotal', 'totalbeforetax', 'basicamount', 'goodsvalue', 'assessablevalue', 'grossvalue', 'totaltaxablevalue', 'totaltaxable']],
    ['cgst', ['cgst', 'outputcgst', 'addcgst', 'inputcgst', 'centraltax', 'cgstamount', 'cgstamt']],
    ['sgst', ['sgst', 'outputsgst', 'addsgst', 'inputsgst', 'statetax', 'utgst', 'sgstamount', 'sgstamt', 'sgstutgst']],
    ['igst', ['igst', 'outputigst', 'addigst', 'inputigst', 'integratedtax', 'igstamount', 'igstamt']],
    ['cess', ['cess', 'compcess', 'gstcess']],
    ['taxTotal', ['totaltax', 'gstamount', 'taxamount', 'totalgst', 'gsttotal', 'taxtotal', 'totaltaxamount', 'totalgstamount']],
    ['roundOff', ['roundoff', 'roundedoff', 'rounding', 'roff', 'roundoffamount', 'roundingoff', 'rounded']],
    ['total', ['netamount', 'netamt', 'grandtotal', 'nettotal', 'netpayable', 'totalamount', 'invoicetotal', 'billamount', 'billtotal', 'amountpayable', 'invoicevalue', 'invoiceamount', 'totalvalue',
            'netvalue', 'totalinvoicevalue', 'totalpayable', 'netamountpayable', 'totalinvoiceamount']],
    ['totalWeak', ['total', 'payable', 'net']],
    ['totalDue', ['amountdue', 'balancedue', 'totaldue', 'netdue', 'dueamount', 'balanceamountdue', 'totalamountdue', 'netamountdue', 'totalbalancedue']],
];
const COUNTED = /^(qty|quantity|items?|pcs|nos|units?|lines?|bags?|box(es)?|cases?)$/;
const SUMMARY_WORDS = /^(cgst|sgst|igst|utgst|sgstutgst|cess|centraltax|statetax|integratedtax|hsnsac|hsn|sac|rate|taxamount|tax)/;
const SMALL = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
    thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50,
    sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE = { hundred: 100, thousand: 1000, lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000, crore: 10000000, crores: 10000000 };
const NUMBER_WORDS = [...Object.keys(SMALL), ...Object.keys(SCALE)];
function numberWord(k) {
    if (SMALL[k] !== undefined || SCALE[k] !== undefined)
        return k;
    if (k.length < 5)
        return null;
    const near = NUMBER_WORDS.filter((w) => w.length >= 5 && (0, bill_read_text_1.nearWord)(k, w, true));
    return near.length === 1 ? near[0] : null;
}
function wordsValue(words) {
    if (!words.length)
        return null;
    let total = 0, cur = 0, any = false;
    for (const w of words) {
        if (SMALL[w] !== undefined) {
            cur += SMALL[w];
            any = true;
        }
        else if (w === 'hundred')
            cur = (cur || 1) * 100;
        else if (SCALE[w] !== undefined) {
            total += (cur || 1) * SCALE[w];
            cur = 0;
        }
        else
            return null;
    }
    return any || total ? total + cur : null;
}
function amountInWords(rows) {
    for (let ri = 0; ri < rows.length; ri++) {
        const toks = rows[ri].toks;
        const keys = toks.map((t) => (0, bill_read_text_1.brKey)(t.t));
        const wordsAt = keys.findIndex((k, i) => k === 'words' || k === 'inwords' || (k === 'in' && keys[i + 1] === 'words'));
        const moneyAt = keys.findIndex((k) => k === 'rupees' || k === 'inr' || k === 'rs');
        const labelled = wordsAt >= 0 && !keys.slice(0, wordsAt).some((k) => k === 'tax' || k === 'taxamount' || k === 'gst');
        if (!labelled && moneyAt < 0)
            continue;
        if (moneyAt >= 0 && keys.slice(0, moneyAt).some((k) => k === 'tax' || k === 'taxamount' || k === 'gst'))
            continue;
        const pool = [...toks.slice(Math.max(wordsAt, moneyAt) + 1)];
        for (let j = ri + 1; j <= ri + 2 && j < rows.length && !pool.some((t) => (0, bill_read_text_1.brKey)(t.t) === 'only'); j++) {
            const nk = rows[j].toks.map((t) => (0, bill_read_text_1.brKey)(t.t));
            if (nk.includes('tax') || nk.includes('words'))
                break;
            pool.push(...rows[j].toks);
        }
        const used = [];
        const rupees = [], paise = [];
        let into = rupees, seenOnly = false, started = false;
        for (const t of pool) {
            const k = (0, bill_read_text_1.brKey)(t.t);
            if (k === '')
                continue;
            if (['rupees', 'rupee', 'inr', 'rs', 'indian', 'amount', 'chargeable', 'in', 'words', 'inwords'].includes(k) && !started)
                continue;
            if (k === 'only') {
                seenOnly = true;
                used.push(t);
                break;
            }
            if (k === 'and') {
                if (pool.some((x) => /^pais[ae]$/.test((0, bill_read_text_1.brKey)(x.t))))
                    into = paise;
                continue;
            }
            if (/^pais[ae]$/.test(k)) {
                into = paise;
                continue;
            }
            const w = numberWord(k);
            if (!w) {
                if (started)
                    break;
                continue;
            }
            started = true;
            into.push(w);
            used.push(t);
        }
        if (!seenOnly || !rupees.length)
            continue;
        const r = wordsValue(rupees), p = paise.length ? wordsValue(paise) : 0;
        if (r === null || p === null || p > 99)
            continue;
        return { value: Math.round((r + p / 100) * 100) / 100, toks: used };
    }
    return null;
}
const UNIT_AFTER = /^(nos?|pcs?|pieces?|qty|units?|pkts?|box(es)?|bags?|kgs?|ltrs?|doz|sets?|prs?|pairs?)$/;
function isCount(toks, i) {
    const t = toks[i].t;
    if (/^\d+\s*(nos?|pcs?|pkts?|kgs?)\.?$/i.test(t))
        return true;
    const next = toks.slice(i + 1).find((x) => (0, bill_read_text_1.brKey)(x.t) !== '');
    return /^\d+$/.test(t.replace(/[.,]$/, '')) && !!next && UNIT_AFTER.test((0, bill_read_text_1.brKey)(next.t));
}
function rowAmount(toks, charW) {
    const figs = toks.filter((t, i) => (/\d/.test(t.t) || /^[O$S]{1,2}\d|^\d[O$S]$|^[Oo]{2}$/.test(t.t)) && !isCount(toks, i)).filter((t) => !/%$/.test(t.t));
    if (!figs.length)
        return null;
    const last = figs[figs.length - 1];
    const prev = figs[figs.length - 2];
    let take = [last];
    if (prev && last.t.length === 2 && !/[.,]/.test(last.t) && last.x0 - prev.x1 < charW * 2.5) {
        const p = (0, bill_read_text_1.parseNumber)(prev.t) ?? (0, bill_read_text_1.parseNumber)(prev.t.replace(/[.,]$/, ''));
        if ((p && p.decimals === 0) || /[.,]$/.test(prev.t))
            take = [prev, last];
    }
    const sign = toks[toks.indexOf(take[0]) - 1];
    const read = (0, bill_read_text_1.readNumber)(take.map((t) => t.t));
    if (sign && /^(\(-\)|-|—|–)$/.test(sign.t)) {
        if (read.value !== null)
            read.value = -Math.abs(read.value);
        read.alts = read.alts.map((a) => ({ ...a, value: -Math.abs(a.value) }));
        take = [sign, ...take];
    }
    return { toks: take, read };
}
function readTotals(rows, ocr, charW) {
    const out = { taxable: null, taxParts: [], taxTotal: null, roundOff: null, total: null, totalDoubt: false, igst: false, cgstSgst: false };
    let weak = null, due = null;
    let summary = false;
    for (let ri = 0; ri < rows.length; ri++) {
        const row = rows[ri];
        const keys = row.toks.map((t) => (0, bill_read_text_1.brKey)(t.t));
        if (!summary && keys.some((k) => k.startsWith('taxable')) && keys.some((k) => SUMMARY_WORDS.test(k)))
            summary = true;
        const solid = keys.map((k, i) => ({ k, i })).filter((x) => x.k !== '');
        let hit = null;
        for (const fuzzy of ocr ? [false, true] : [false])
            for (const s of [0, 1]) {
                if (hit || s >= solid.length || (s === 1 && /^\d+$/.test(solid[0].k)))
                    continue;
                for (let len = Math.min(4, solid.length - s); len >= 1 && !hit; len--) {
                    const part = solid.slice(s, s + len).map((x) => x.k.replace(/\d+$/, ''));
                    if (part.some((k) => k === ''))
                        continue;
                    const phrase = part.join('');
                    if (!fuzzy) {
                        for (const [kind, words] of TOTAL_LABELS)
                            if (words.includes(phrase)) {
                                hit = { kind, end: solid[s + len - 1].i + 1 };
                                break;
                            }
                    }
                    else
                        for (const [kind, words] of TOTAL_LABELS)
                            if (words.some((w) => w.length >= 5 && (0, bill_read_text_1.nearWord)(phrase, w, true))) {
                                hit = { kind, end: solid[s + len - 1].i + 1 };
                                break;
                            }
                }
            }
        if (!hit)
            continue;
        if (hit.kind === 'totalWeak' && COUNTED.test(keys.slice(hit.end).find((k) => k !== '') ?? ''))
            continue;
        const sumFigs = summary && hit.kind === 'totalWeak' ? row.toks.slice(hit.end).filter((t) => /\d/.test(t.t) && !/%/.test(t.t)) : [];
        if (sumFigs.length >= 3) {
            const first = (0, bill_read_text_1.readNumber)([sumFigs[0].t]);
            if (first.value !== null && first.decimals === 2)
                out.taxable ??= { toks: [sumFigs[0]], read: first };
            const lastFig = (0, bill_read_text_1.readNumber)([sumFigs[sumFigs.length - 1].t]);
            if (lastFig.value !== null && lastFig.decimals === 2)
                out.taxTotal ??= { toks: [sumFigs[sumFigs.length - 1]], read: lastFig };
            continue;
        }
        let amount = rowAmount(row.toks.slice(hit.end), charW);
        if (!amount && hit.kind === 'totalWeak') {
            const next = rows[ri + 1];
            const labelEnd = row.toks[hit.end - 1].x1;
            const fig = next && next.y - row.y < Math.max(row.h, next.h) * 1.8 ? next.toks[next.toks.length - 1] : undefined;
            const read = fig && fig.x0 > labelEnd + charW * 20 ? (0, bill_read_text_1.readNumber)([fig.t]) : null;
            if (fig && read && read.value !== null && read.decimals === 2)
                amount = { toks: [fig], read };
        }
        if (!amount)
            continue;
        if (hit.kind === 'taxable')
            out.taxable ??= amount;
        else if (hit.kind === 'cgst' || hit.kind === 'sgst' || hit.kind === 'igst' || hit.kind === 'cess') {
            out.taxParts.push({ kind: hit.kind, r: amount });
            if (hit.kind === 'igst')
                out.igst = true;
            if (hit.kind === 'cgst' || hit.kind === 'sgst')
                out.cgstSgst = true;
        }
        else if (hit.kind === 'taxTotal')
            out.taxTotal ??= amount;
        else if (hit.kind === 'roundOff')
            out.roundOff ??= amount;
        else if (hit.kind === 'total')
            out.total = amount;
        else if (hit.kind === 'totalDue')
            due = amount;
        else
            weak = amount;
    }
    if (!out.total) {
        out.total = weak ?? due;
        out.totalDoubt = !!due && (!weak || weak.read.value !== due.read.value);
    }
    return out;
}
const str = (v) => {
    const s = typeof v === 'string' ? (0, bill_read_text_1.stripControlChars)(v).trim() : typeof v === 'number' ? String(v) : '';
    return s || null;
};
const num = (v) => { const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
function decodeEInvoiceQr(text) {
    const s = (text ?? '').trim();
    if (!s || s.length > 8192)
        return null;
    let payload = null;
    try {
        const parts = s.split('.');
        if (parts.length === 3 && parts.every((p) => /^[A-Za-z0-9_\-+/=]+$/.test(p)))
            payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
        else if (s.startsWith('{'))
            payload = JSON.parse(s);
    }
    catch {
        return null;
    }
    if (!payload || typeof payload !== 'object')
        return null;
    let data = payload.data ?? payload;
    if (typeof data === 'string') {
        try {
            data = JSON.parse(data);
        }
        catch {
            return null;
        }
    }
    if (!data || typeof data !== 'object')
        return null;
    const d = data;
    if (d.SellerGstin === undefined && d.DocNo === undefined && d.Irn === undefined)
        return null;
    const date = str(d.DocDt);
    const irn = str(d.Irn);
    return {
        sellerGstin: str(d.SellerGstin)?.toUpperCase() ?? null, buyerGstin: str(d.BuyerGstin)?.toUpperCase() ?? null, docNo: str(d.DocNo), docType: str(d.DocTyp),
        docDate: date ? (0, bill_read_text_1.parseBillDate)(date) : null, totalValue: num(d.TotInvVal), itemCount: num(d.ItemCnt), mainHsn: str(d.MainHsnCode),
        irn: irn && /^[0-9a-fA-F]{64}$/.test(irn) ? irn.toLowerCase() : irn, irnDate: str(d.IrnDt), signatureVerified: false,
    };
}
//# sourceMappingURL=bill-read.header.js.map