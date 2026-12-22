"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEMPLATE_CHOICE_KEYS = exports.TEMPLATE_DROPPED_KEYS = exports.HIDDEN_RATE_TEXT = exports.NO_GROUP_KEY = exports.LEVEL_LETTERS = exports.COMPACT_LINES_PER_HALF = exports.COMPACT_LINES_FIRST = exports.VALID_UNTIL_DAYS_MAX = exports.TEMPLATE_NAME_MAX = exports.MESSAGE_MAX = exports.GREETING_MAX = exports.MAX_LIMIT = exports.DEFAULT_LIMIT = exports.ITEM_CAP = exports.D0 = void 0;
exports.dec = dec;
exports.money = money;
exports.qtyText = qtyText;
exports.dmy = dmy;
exports.istText = istText;
exports.addDays = addDays;
exports.daysBetween = daysBetween;
exports.baseUnitOf = baseUnitOf;
exports.firstUnitOf = firstUnitOf;
exports.pickUnits = pickUnits;
exports.factorText = factorText;
exports.unitsTextOf = unitsTextOf;
exports.priceForLevelDec = priceForLevelDec;
exports.onFooting = onFooting;
exports.levelPrice = levelPrice;
exports.headlineRow = headlineRow;
exports.aheadOf = aheadOf;
exports.custRateOf = custRateOf;
exports.customerLevelOf = customerLevelOf;
exports.custRateHiddenReason = custRateHiddenReason;
exports.withoutCustRate = withoutCustRate;
exports.slabOfferText = slabOfferText;
exports.qtyOffersOf = qtyOffersOf;
exports.changeOf = changeOf;
exports.beforeRowOf = beforeRowOf;
exports.listRateKeys = listRateKeys;
exports.paperLevelsOf = paperLevelsOf;
exports.compactLevelOf = compactLevelOf;
exports.cellPrice = cellPrice;
exports.chipsOf = chipsOf;
exports.rateLine = rateLine;
exports.paperMrp = paperMrp;
exports.packText = packText;
exports.starText = starText;
exports.printStarText = printStarText;
exports.compareRows = compareRows;
exports.filterRows = filterRows;
exports.pageOf = pageOf;
exports.withoutCost = withoutCost;
exports.tilesOf = tilesOf;
exports.stockOf = stockOf;
exports.qtyWithUnit = qtyWithUnit;
exports.pairCompact = pairCompact;
exports.checkTemplateChoices = checkTemplateChoices;
exports.validUntilDaysOf = validUntilDaysOf;
exports.validUntilText = validUntilText;
exports.liveRowsOf = liveRowsOf;
const client_1 = require("@prisma/client");
const qty_slab_rules_1 = require("../../Inventory/items-qty-price-master/qty-slab.rules");
const price_resolver_1 = require("../../Inventory/items-price-master/price-resolver");
exports.D0 = new client_1.Prisma.Decimal(0);
const D1 = new client_1.Prisma.Decimal(1);
exports.ITEM_CAP = 20_000;
exports.DEFAULT_LIMIT = 100;
exports.MAX_LIMIT = 500;
exports.GREETING_MAX = 200;
exports.MESSAGE_MAX = 400;
exports.TEMPLATE_NAME_MAX = 80;
exports.VALID_UNTIL_DAYS_MAX = 3660;
exports.COMPACT_LINES_FIRST = 54;
exports.COMPACT_LINES_PER_HALF = 62;
exports.LEVEL_LETTERS = ['A', 'B', 'C', 'D'];
exports.NO_GROUP_KEY = 'NONE';
function dec(v) {
    return v === null || v === undefined ? exports.D0 : new client_1.Prisma.Decimal(v);
}
function money(v) {
    return v.toFixed(2);
}
function qtyText(v) {
    return v.toDecimalPlaces(3).toString();
}
function dmy(iso) {
    return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
}
function istText(instant) {
    if (!instant)
        return '';
    const hh = Number(instant.slice(11, 13));
    const h12 = hh % 12 === 0 ? 12 : hh % 12;
    return `${dmy(instant.slice(0, 10))} ${String(h12).padStart(2, '0')}:${instant.slice(14, 16)} ${hh < 12 ? 'AM' : 'PM'}`;
}
function addDays(iso, n) {
    const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}
function daysBetween(a, b) {
    return Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
}
function baseUnitOf(units) {
    if (units.length === 0)
        return null;
    const flagged = units.filter((u) => u.isBase).sort((a, b) => a.slno - b.slno)[0];
    if (flagged)
        return flagged;
    const one = units.filter((u) => u.factor.eq(D1)).sort((a, b) => a.slno - b.slno)[0];
    if (one)
        return one;
    return [...units].sort((a, b) => a.factor.comparedTo(b.factor) || a.slno - b.slno)[0];
}
function firstUnitOf(units) {
    return units.filter((u) => u.isDefault).sort((a, b) => a.slno - b.slno)[0] ?? baseUnitOf(units);
}
function bigFirst(a, b) {
    return b.factor.comparedTo(a.factor) || a.slno - b.slno;
}
function pickUnits(units, mode) {
    const base = baseUnitOf(units);
    if (!base)
        return [];
    const first = firstUnitOf(units) ?? base;
    const roleOf = (u) => u.iucId === base.iucId ? 'BASE' : u.iucId === first.iucId ? 'FIRST' : 'OTHER';
    let chosen;
    switch (mode) {
        case 'EVERY':
            chosen = [...units];
            break;
        case 'FIRST':
            chosen = [first];
            break;
        case 'BASE':
            chosen = [base];
            break;
        case 'TWO':
        default: {
            let other = first.iucId !== base.iucId ? first : null;
            if (!other) {
                const rest = units.filter((u) => u.iucId !== base.iucId);
                other = rest.filter((u) => u.isBig).sort(bigFirst)[0] ?? rest.sort(bigFirst)[0] ?? null;
            }
            chosen = other ? [other, base] : [base];
        }
    }
    return chosen.sort(bigFirst).map((unit) => ({ unit, role: roleOf(unit) }));
}
function factorText(f) {
    return f.toDecimalPlaces(6).toString();
}
function unitsTextOf(picked) {
    return picked
        .map((p) => (p.role === 'BASE' || p.unit.factor.eq(D1) ? p.unit.unitName : `${p.unit.unitName} ${factorText(p.unit.factor)}`))
        .join(' · ');
}
function priceForLevelDec(row, level) {
    switch (level) {
        case 2:
            return row.b;
        case 3:
            return row.c;
        case 4:
            return row.d;
        case 5:
            return row.max;
        case 6:
            return row.min;
        case 7:
            return row.cost;
        case 1:
        default:
            return row.a;
    }
}
function wotForLevel(row, level) {
    switch (level) {
        case 1:
            return row.aWot;
        case 2:
            return row.bWot;
        case 3:
            return row.cWot;
        case 4:
            return row.dWot;
        default:
            return null;
    }
}
function onFooting(stored, f) {
    const target = f.withGst;
    return (0, qty_slab_rules_1.toTaxBasis)(stored, f.inclTax, target, f.taxPerc).toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
function levelPrice(row, level, f) {
    const stored = priceForLevelDec(row, level);
    if (stored.lte(0))
        return null;
    if (!f.withGst && f.inclTax) {
        const wot = wotForLevel(row, level);
        if (wot && wot.gt(0))
            return wot.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
    }
    return onFooting(stored, f);
}
function headlineRow(unitRows, onDate, scope) {
    return (0, price_resolver_1.resolveEffectivePrice)(unitRows, price_resolver_1.HEADLINE_KEY, onDate, scope)?.row ?? null;
}
function aheadOf(unitRows, onDate, scope, levels, f) {
    const now = headlineRow(unitRows, onDate, scope);
    const starts = [
        ...new Set(unitRows
            .filter((r) => !r.ipmIsDeleted && (0, price_resolver_1.toDay)(r.ipmEffectiveFrom) > onDate)
            .map((r) => (0, price_resolver_1.toDay)(r.ipmEffectiveFrom))),
    ].sort();
    const out = [];
    for (const day of starts) {
        const then = headlineRow(unitRows, day, scope);
        if (!then || then.ipmId === now?.ipmId)
            continue;
        for (const levelId of levels) {
            const p = levelPrice(then, levelId, f);
            const q = now ? levelPrice(now, levelId, f) : null;
            if (p && (!q || !p.eq(q)))
                out.push({ levelId, from: day, price: money(p) });
        }
    }
    return out;
}
function custRateOf(i) {
    const base = priceForLevelDec(i.row, i.level);
    if (base.lte(0))
        return { price: null, own: false, slab: null };
    const disc = i.discQty && i.level >= 1 && i.level <= 4 ? i.discQty : exports.D0;
    const salesPrice = base.minus(disc);
    const slab = i.applyQtyPrices ? (0, qty_slab_rules_1.pickSlab)(i.rankedSlabs, D1) : null;
    const basis = { inclTax: i.footing.inclTax, taxPerc: i.footing.taxPerc };
    const slabRate = slab ? (0, qty_slab_rules_1.slabLineRate)(salesPrice, slab, basis) : null;
    if (disc.isZero() && slabRate === null) {
        return { price: levelPrice(i.row, i.level, i.footing), own: false, slab: null };
    }
    const stored = slabRate ?? salesPrice;
    const own = !disc.isZero() || (slabRate !== null && slab !== null && slab.partyId !== null);
    if (stored.lte(0))
        return { price: null, own, slab: slabRate ? slab : null };
    return { price: onFooting(stored, i.footing), own, slab: slabRate ? slab : null };
}
function customerLevelOf(own, defaultLevel, firstOn) {
    return own !== null && own !== undefined && own > 0 ? own : (defaultLevel ?? firstOn);
}
function custRateHiddenReason(levelId) {
    if (levelId === 7)
        return 'COST_LEVEL';
    if (levelId === 6)
        return 'MIN_LEVEL';
    return null;
}
exports.HIDDEN_RATE_TEXT = '—';
function withoutCustRate(row) {
    return {
        ...row,
        units: row.units.map((u) => ({ ...u, cust: null, custHidden: true })),
        offers: [],
        offerChip: null,
    };
}
function slabOfferText(slab, unitName, rate) {
    const range = slab.toQty
        ? `${qtyText(slab.fromQty)} – ${qtyText(slab.toQty)}`
        : `${qtyText(slab.fromQty)}+`;
    return `${unitName} ${range}: ${money(rate)}`;
}
function qtyOffersOf(base, ranked, unitName, footing) {
    const basis = { inclTax: footing.inclTax, taxPerc: footing.taxPerc };
    const out = [];
    const seen = new Set();
    for (const slab of ranked) {
        if (slab.fromQty.lte(D1) && (slab.toQty === null || slab.toQty.gt(D1)))
            continue;
        const rate = (0, qty_slab_rules_1.slabLineRate)(base, slab, basis);
        if (!rate)
            continue;
        const key = `${slab.fromQty.toString()}|${slab.toQty?.toString() ?? ''}`;
        if (seen.has(key))
            continue;
        seen.add(key);
        out.push(slabOfferText(slab, unitName, onFooting(rate, footing)));
    }
    return out;
}
function changeOf(before, now) {
    if (!before || !now || before.eq(now))
        return null;
    return now.gt(before) ? 'UP' : 'DOWN';
}
function beforeRowOf(before, template) {
    const n = (k) => {
        const v = before[k];
        return typeof v === 'number' || typeof v === 'string' ? dec(v) : exports.D0;
    };
    return {
        ...template,
        a: n('ipm_sales_price_a'),
        b: n('ipm_sales_price_b'),
        c: n('ipm_sales_price_c'),
        d: n('ipm_sales_price_d'),
        aWot: n('ipm_price_a_wot'),
        bWot: n('ipm_price_b_wot'),
        cWot: n('ipm_price_c_wot'),
        dWot: n('ipm_price_d_wot'),
        max: n('ipm_max_price'),
        min: n('ipm_min_price'),
        cost: n('ipm_cost_price'),
        costWot: n('ipm_cost_wot'),
    };
}
function listRateKeys(c, onLevels) {
    if (c.customerId)
        return ['cust'];
    if (c.paper === 'COMPACT')
        return [compactLevelOf(c, onLevels)].filter((x) => x !== null);
    return paperLevelsOf(c, onLevels);
}
function paperLevelsOf(c, onLevels) {
    const on = onLevels.map((l) => l.id);
    return c.paperLevelIds === null ? on : on.filter((id) => c.paperLevelIds.includes(id));
}
function compactLevelOf(c, onLevels) {
    return c.compactLevelId ?? onLevels[0]?.id ?? null;
}
function cellPrice(u, key) {
    return key === 'cust' ? u.cust : (u.levels[String(key)] ?? null);
}
function chipsOf(units, onLevels, rateKeys) {
    const noPrice = units.length === 0 || rateKeys.length === 0 || rateKeys.every((k) => units.every((u) => cellPrice(u, k) === null));
    if (noPrice)
        return { chips: ['NO PRICE'], noPrice };
    const chips = [];
    for (const l of onLevels) {
        if (units.every((u) => u.levels[String(l.id)] === null))
            chips.push(`NO ${l.short.toUpperCase()} PRICE`);
    }
    for (const u of units) {
        if (u.role !== 'BASE' && onLevels.every((l) => u.levels[String(l.id)] === null)) {
            chips.push(`NO ${u.unitName.toUpperCase()} PRICE`);
        }
    }
    return { chips, noPrice };
}
function rateLine(units, key, noPrice) {
    const priced = units.filter((u) => cellPrice(u, key) !== null);
    if (priced.length === 0)
        return noPrice === 'ASK_US' ? 'Ask us' : '';
    if (units.length === 1)
        return cellPrice(priced[0], key);
    return priced.map((u) => `(${u.unitName}) ${cellPrice(u, key)}`).join(', ');
}
function paperMrp(units) {
    for (let i = units.length - 1; i >= 0; i--) {
        if (units[i].mrp)
            return units[i].mrp;
    }
    return '';
}
function packText(row) {
    return row.unitsText;
}
function starText(nos) {
    return nos.map((n) => `★${n}`).join(' ');
}
function printStarText(nos) {
    return nos.map((n) => `*${n}`).join(' ');
}
function compareRows(a, b, by) {
    const text = (x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' });
    if (by !== 'NONE') {
        const noA = a.group.key === exports.NO_GROUP_KEY ? 1 : 0;
        const noB = b.group.key === exports.NO_GROUP_KEY ? 1 : 0;
        const big = Number.MAX_SAFE_INTEGER;
        const g = noA - noB ||
            (a.group.sort ?? big) - (b.group.sort ?? big) ||
            text(a.group.name, b.group.name) ||
            a.group.key.localeCompare(b.group.key);
        if (g)
            return g;
        const s = (a.sortOrder ?? big) - (b.sortOrder ?? big);
        if (s)
            return s;
    }
    return text(a.name, b.name);
}
function filterRows(rows, show, find) {
    const f = find.trim().toLowerCase();
    return rows.filter((r) => {
        switch (show) {
            case 'NO_PRICE':
                if (!r.noPrice)
                    return false;
                break;
            case 'SHORT':
                if (!r.stock || !dec(r.stock.available).lt(0))
                    return false;
                break;
            case 'SCHEMES':
                if (r.schemeNos.length === 0)
                    return false;
                break;
            case 'AHEAD':
                if (!r.ahead)
                    return false;
                break;
            case 'CHANGED':
                if (!r.changed)
                    return false;
                break;
            case 'OWN':
                if (!r.units.some((u) => u.custOwn))
                    return false;
                break;
            default:
                break;
        }
        if (!f)
            return true;
        return ((r.code ?? '').toLowerCase().includes(f) ||
            r.name.toLowerCase().includes(f) ||
            (r.nameTa ?? '').toLowerCase().includes(f));
    });
}
function pageOf(rows, page, limit) {
    const lim = Math.min(Math.max(1, limit), exports.MAX_LIMIT);
    const p = Math.max(1, page);
    return { slice: rows.slice((p - 1) * lim, p * lim), page: p, limit: lim, total: rows.length };
}
function withoutCost(row) {
    return {
        ...row,
        units: row.units.map((u) => {
            const { cost: _c, min: _m, ...rest } = u;
            return rest;
        }),
    };
}
function tilesOf(rows, o) {
    return {
        products: rows.length,
        customerOwnRates: o.customer ? rows.filter((r) => r.units.some((u) => u.custOwn)).length : null,
        noPrice: rows.filter((r) => r.noPrice).length,
        shortAfterOrders: o.stock ? rows.filter((r) => r.stock && dec(r.stock.available).lt(0)).length : null,
        schemes: o.schemes,
        schemeProducts: rows.filter((r) => r.schemeNos.length > 0).length,
        changesAhead: rows.filter((r) => r.ahead).length,
        changedSince: o.changedSince ? rows.filter((r) => r.changed).length : null,
    };
}
function stockOf(inHand, ordered, unit) {
    return { inHand: qtyText(inHand), ordered: qtyText(ordered), available: qtyText(inHand.minus(ordered)), unit };
}
function qtyWithUnit(q, unit) {
    return unit ? `${q} ${unit}` : q;
}
function halfCount(lines, start, cap) {
    const n = Math.min(cap, lines.length - start);
    if (n <= 0)
        return 0;
    if (start + n < lines.length && lines[start + n - 1].kind === 'GROUP' && n > 1)
        return n - 1;
    return n;
}
function pairCompact(lines, linesFirst = exports.COMPACT_LINES_FIRST, linesPerHalf = exports.COMPACT_LINES_PER_HALF) {
    const out = [];
    let i = 0;
    let page = 1;
    while (i < lines.length) {
        const cap = Math.max(1, page === 1 ? linesFirst : linesPerHalf);
        const remaining = lines.length - i;
        let left;
        let right;
        if (remaining <= 2 * cap) {
            left = Math.ceil(remaining / 2);
            if (left > 1 && lines[i + left - 1].kind === 'GROUP')
                left -= 1;
            right = remaining - left;
            if (right > cap) {
                left = halfCount(lines, i, cap);
                right = halfCount(lines, i + left, cap);
            }
        }
        else {
            left = halfCount(lines, i, cap);
            right = halfCount(lines, i + left, cap);
        }
        const rows = Math.max(left, right);
        for (let k = 0; k < rows; k++) {
            const l = k < left ? lines[i + k] : null;
            const r = k < right ? lines[i + left + k] : null;
            out.push({
                page_no: page,
                line_no: k + 1,
                left_kind: l?.kind ?? '',
                left_name: l?.name ?? '',
                left_star: l?.star ?? '',
                left_rate_text: l?.rate ?? '',
                left_mrp_text: l?.mrp ?? '',
                right_kind: r?.kind ?? '',
                right_name: r?.name ?? '',
                right_star: r?.star ?? '',
                right_rate_text: r?.rate ?? '',
                right_mrp_text: r?.mrp ?? '',
            });
        }
        i += left + right;
        page += 1;
    }
    return out;
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
exports.TEMPLATE_DROPPED_KEYS = ['companyId', 'branchId', 'asOn', 'validUntil', 'templateId', 'limit'];
const isBool = (v) => typeof v === 'boolean';
const isUuidOrNull = (v) => v === null || (typeof v === 'string' && UUID.test(v));
const isUuidList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && UUID.test(x));
const oneOf = (list) => (v) => typeof v === 'string' && list.includes(v);
const isLevelId = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 99;
const textUpTo = (n) => (v) => v === null || (typeof v === 'string' && v.length <= n);
const OBJECT_KEYS = {
    changedSince: { mode: oneOf(['NONE', 'LAST_LIST', 'DATE']) },
    columns: { mrp: isBool, gst: isBool, offers: isBool, costMin: isBool },
    print: {
        qtyOffers: isBool,
        schemes: isBool,
        itemCode: isBool,
        newPagePerGroup: isBool,
        tamil: (v) => v === null || typeof v === 'boolean',
    },
};
const TOP_KEYS = {
    v: (v) => v === 1,
    customerId: isUuidOrNull,
    units: oneOf(['TWO', 'EVERY', 'FIRST', 'BASE']),
    paper: oneOf(['STANDARD', 'COMPACT']),
    stock: isBool,
    groupIds: isUuidList,
    brandIds: isUuidList,
    categoryIds: isUuidList,
    groupBy: oneOf(['GROUP', 'BRAND', 'CATEGORY', 'NONE']),
    priceListOnly: isBool,
    godownId: isUuidOrNull,
    withGst: isBool,
    noPrice: oneOf(['LEAVE_OUT', 'ASK_US']),
    onlyChanged: isBool,
    paperLevelIds: (v) => v === null || (Array.isArray(v) && v.every(isLevelId)),
    compactLevelId: (v) => v === null || isLevelId(v),
    greeting: textUpTo(exports.GREETING_MAX),
    message: textUpTo(exports.MESSAGE_MAX),
    validUntilDays: (v) => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= exports.VALID_UNTIL_DAYS_MAX),
};
exports.TEMPLATE_CHOICE_KEYS = [...Object.keys(TOP_KEYS), ...Object.keys(OBJECT_KEYS)];
function checkTemplateChoices(raw) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return { ok: false, field: 'choices', message: 'choices must be a JSON object' };
    }
    const out = { v: 1 };
    for (const [key, value] of Object.entries(raw)) {
        if (exports.TEMPLATE_DROPPED_KEYS.includes(key))
            continue;
        if (key in OBJECT_KEYS) {
            if (typeof value !== 'object' || value === null || Array.isArray(value)) {
                return { ok: false, field: `choices.${key}`, message: `choices.${key} must be an object` };
            }
            const inner = {};
            for (const [k, v] of Object.entries(value)) {
                if (key === 'changedSince' && k === 'date')
                    continue;
                const check = OBJECT_KEYS[key][k];
                if (!check)
                    return { ok: false, field: `choices.${key}.${k}`, message: `choices.${key}.${k} is not a template choice` };
                if (!check(v))
                    return { ok: false, field: `choices.${key}.${k}`, message: `choices.${key}.${k} has a wrong value` };
                inner[k] = v;
            }
            out[key] = inner;
            continue;
        }
        const check = TOP_KEYS[key];
        if (!check)
            return { ok: false, field: `choices.${key}`, message: `choices.${key} is not a template choice` };
        if (!check(value))
            return { ok: false, field: `choices.${key}`, message: `choices.${key} has a wrong value` };
        out[key] = value;
    }
    return { ok: true, choices: out };
}
function validUntilDaysOf(asOn, validUntil) {
    return validUntil ? Math.max(0, daysBetween(asOn, validUntil)) : null;
}
function validUntilText(validUntil) {
    return validUntil ? `Valid until ${dmy(validUntil)}` : 'Rates may change without notice';
}
function liveRowsOf(rows, onDate, scope) {
    return (0, price_resolver_1.livePriceRows)(rows, onDate, scope);
}
//# sourceMappingURL=price-list.rules.js.map