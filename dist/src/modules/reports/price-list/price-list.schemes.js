"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIST_LINE_QTY = exports.PromoCode = void 0;
exports.scopeKey = scopeKey;
exports.buildIndexes = buildIndexes;
exports.isBillLevel = isBillLevel;
exports.measuresMoney = measuresMoney;
exports.weekdayAllowed = weekdayAllowed;
exports.timeAllowed = timeAllowed;
exports.schemeIsLiveOnDate = schemeIsLiveOnDate;
exports.schemeIsLive = schemeIsLive;
exports.branchQualifies = branchQualifies;
exports.customerQualifies = customerQualifies;
exports.itemRowFor = itemRowFor;
exports.slabFor = slabFor;
exports.schemeListed = schemeListed;
exports.productInScheme = productInScheme;
exports.amountText = amountText;
exports.qtyText = qtyText;
exports.datesText = datesText;
exports.offerText = offerText;
exports.conditionsText = conditionsText;
exports.coversText = coversText;
const client_1 = require("@prisma/client");
const D0 = new client_1.Prisma.Decimal(0);
exports.PromoCode = {
    BillAmount: 'BILL_AMOUNT',
    BillQty: 'BILL_QTY',
    ItemAmount: 'ITEM_AMOUNT',
    ItemQty: 'ITEM_QTY',
    FreeItem: 'FREE_ITEM',
    DiscPerc: 'DISC_PERC',
    DiscAmt: 'DISC_AMT',
    FixedPrice: 'FIXED_PRICE',
    DiscPerItem: 'DISC_PER_ITEM',
    Approved: 'APPROVED',
    Exclusive: 'EXCLUSIVE',
    ScopeAll: 'ALL',
    ScopeList: 'LIST',
    BillAll: 'ALL',
    BillCash: 'CASH',
    BillCredit: 'CREDIT',
    Customer: 'CUSTOMER',
    CustomerGroup: 'CUSTOMER_GROUP',
    Area: 'AREA',
    City: 'CITY',
    Item: 'ITEM',
    ItemGroup: 'ITEM_GROUP',
    ItemCategory: 'ITEM_CATEGORY',
    ItemBrand: 'ITEM_BRAND',
    ItemSection: 'ITEM_SECTION',
};
function scopeKey(kind, scopeId) {
    return `${kind}|${scopeId}`;
}
function buildIndexes(s) {
    s.itemIndex = new Map();
    s.partyIndex = new Map();
    s.branchIndex = new Map();
    s.items.forEach((r, i) => s.itemIndex.set(scopeKey(r.kind, r.scopeId), i));
    s.parties.forEach((r, i) => s.partyIndex.set(scopeKey(r.kind, r.scopeId), i));
    s.branches.forEach((r, i) => s.branchIndex.set(r.branchId, i));
    return s;
}
function isBillLevel(s) {
    return s.applyOn.startsWith('BILL_');
}
function measuresMoney(s) {
    return s.applyOn.endsWith('_AMOUNT');
}
const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
function weekdayAllowed(csv, date) {
    if (!csv || csv.trim() === '')
        return true;
    const d = new Date(`${date.slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(d.getTime()))
        return true;
    const idx = (d.getUTCDay() + 6) % 7;
    return csv
        .split(',')
        .filter((p) => p.length > 0)
        .some((p) => p.trim().toUpperCase() === DAYS[idx]);
}
function timeAllowed(s, at) {
    if (!s.validFrom || !s.validTo || !at)
        return true;
    if (s.validFrom <= s.validTo)
        return at >= s.validFrom && at <= s.validTo;
    return at >= s.validFrom || at <= s.validTo;
}
function schemeIsLiveOnDate(s, ctx) {
    if (s.status !== exports.PromoCode.Approved || !s.isActive)
        return false;
    if (!s.autoApply)
        return false;
    if (s.couponBatchId !== '')
        return false;
    if (s.compId !== ctx.compId)
        return false;
    if (s.branchId !== '' && ctx.branchId !== '' && s.branchId !== ctx.branchId)
        return false;
    if (ctx.docDate) {
        if (s.startDate && ctx.docDate < s.startDate)
            return false;
        if (s.endDate && ctx.docDate > s.endDate)
            return false;
    }
    return true;
}
function schemeIsLive(s, ctx) {
    if (!schemeIsLiveOnDate(s, ctx))
        return false;
    if (ctx.docDate && !weekdayAllowed(s.validWeekdays, ctx.docDate))
        return false;
    if (!timeAllowed(s, ctx.docTime))
        return false;
    if (s.billType !== exports.PromoCode.BillAll && s.billType !== '' && s.billType !== ctx.billType) {
        return false;
    }
    if (s.priceLevelId !== 0 && ctx.priceLevelId !== 0 && s.priceLevelId !== ctx.priceLevelId) {
        return false;
    }
    return true;
}
function branchQualifies(s, ctx) {
    if (s.branchScope !== exports.PromoCode.ScopeList)
        return true;
    const at = s.branchIndex.get(ctx.branchId);
    if (at === undefined)
        return false;
    return !s.branches[at].isExclude;
}
function customerQualifies(s, ctx) {
    if (s.custScope !== exports.PromoCode.ScopeList)
        return true;
    const probes = [
        [exports.PromoCode.Customer, ctx.custId],
        [exports.PromoCode.CustomerGroup, ctx.custGroupId],
        [exports.PromoCode.Area, ctx.areaId],
        [exports.PromoCode.City, ctx.cityId],
    ];
    let best = null;
    for (const [kind, mine] of probes) {
        if (!mine)
            continue;
        const at = s.partyIndex.get(scopeKey(kind, mine));
        if (at === undefined)
            continue;
        const r = s.parties[at];
        if (!best ||
            r.matchPriority > best.matchPriority ||
            (r.matchPriority === best.matchPriority && r.isExclude && !best.isExclude)) {
            best = r;
        }
    }
    return best !== null && !best.isExclude;
}
function itemRowFor(s, line) {
    if (s.itemScope !== exports.PromoCode.ScopeList)
        return { row: null, qualifies: true };
    const probes = [
        [exports.PromoCode.Item, line.itemId],
        [exports.PromoCode.ItemGroup, line.groupId],
        [exports.PromoCode.ItemCategory, line.categoryId],
        [exports.PromoCode.ItemBrand, line.brandId],
        [exports.PromoCode.ItemSection, line.sectionId],
    ];
    let best = null;
    for (const [kind, mine] of probes) {
        if (!mine)
            continue;
        const at = s.itemIndex.get(scopeKey(kind, mine));
        if (at === undefined)
            continue;
        const r = s.items[at];
        if (r.isExclude)
            return { row: null, qualifies: false };
        if (r.kind === exports.PromoCode.Item && r.unitId !== '' && line.unitId !== '' && r.unitId !== line.unitId) {
            continue;
        }
        if (!best || r.matchPriority > best.matchPriority)
            best = r;
    }
    if (!best)
        return { row: null, qualifies: false };
    if (line.netQty.lt(best.minQty))
        return { row: null, qualifies: false };
    return { row: best, qualifies: true };
}
function slabFor(s, measure) {
    let best = null;
    for (const b of s.slabs) {
        const covers = measure.gte(b.exceeds) && (b.upto === null || measure.lte(b.upto));
        if (!covers)
            continue;
        if (!best || b.exceeds.gt(best.exceeds))
            best = b;
    }
    return best;
}
exports.LIST_LINE_QTY = new client_1.Prisma.Decimal('1e12');
function schemeListed(s, ctx) {
    const doc = {
        compId: ctx.companyId,
        branchId: ctx.branchId,
        docDate: ctx.asOn,
        docTime: null,
        billType: exports.PromoCode.BillAll,
        custId: ctx.customer?.id ?? '',
        custGroupId: ctx.customer?.groupId ?? '',
        areaId: ctx.customer?.areaId ?? '',
        cityId: ctx.customer?.cityId ?? '',
        priceLevelId: 0,
    };
    if (!schemeIsLiveOnDate(s, doc))
        return false;
    if (!branchQualifies(s, doc))
        return false;
    if (s.custScope === exports.PromoCode.ScopeList && (!ctx.customer || !customerQualifies(s, doc))) {
        return false;
    }
    if (s.priceLevelId !== 0 && !ctx.listLevels.includes(s.priceLevelId))
        return false;
    return true;
}
function productInScheme(s, product, unitIds) {
    if (isBillLevel(s))
        return false;
    const ids = unitIds.length ? unitIds : [''];
    return ids.some((unitId) => itemRowFor(s, { ...product, unitId, netQty: exports.LIST_LINE_QTY }).qualifies);
}
function amountText(v) {
    return v.isInteger() ? v.toFixed(0) : v.toFixed(2);
}
function qtyText(v) {
    return v.toDecimalPlaces(3).toString();
}
function dmy(iso) {
    return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
}
function datesText(s) {
    if (s.startDate && s.endDate)
        return `${dmy(s.startDate)} to ${dmy(s.endDate)}`;
    if (s.startDate)
        return `From ${dmy(s.startDate)}`;
    if (s.endDate)
        return `Until ${dmy(s.endDate)}`;
    return '';
}
function bandRange(s, b) {
    const money = measuresMoney(s);
    const v = (x) => (money ? `₹${amountText(x)}` : qtyText(x));
    const range = b.upto === null ? `${v(b.exceeds)}+` : `${v(b.exceeds)} to ${v(b.upto)}`;
    if (isBillLevel(s))
        return money ? `Bill ${range}` : `Bill qty ${range}`;
    return money ? `Buy for ${range}` : `Buy ${range}`;
}
function bandBenefit(s, b) {
    const benefit = b.benefit || s.benefit;
    switch (benefit) {
        case exports.PromoCode.FreeItem: {
            const unit = b.freeUnitName ? ` ${b.freeUnitName}` : '';
            const item = b.freeItemName ? ` ${b.freeItemName}` : '';
            return `${qtyText(b.freeQty)}${unit}${item} free`;
        }
        case exports.PromoCode.DiscPerc:
            return `${amountText(b.discPerc)}% off`;
        case exports.PromoCode.DiscAmt:
            return `₹${amountText(b.discAmt)} off`;
        case exports.PromoCode.FixedPrice:
            return b.fixedPrice === null ? 'special price' : `₹${amountText(b.fixedPrice)} each`;
        case exports.PromoCode.DiscPerItem:
            return `₹${amountText(b.discQty)} off each`;
        default:
            return benefit.toLowerCase().replace(/_/g, ' ');
    }
}
function offerText(s) {
    if (s.benefit === exports.PromoCode.DiscPerItem && s.slabs.length === 0) {
        const own = s.items.filter((r) => !r.isExclude && (r.discPerc.gt(0) || r.discQty.gt(0) || r.discAmt.gt(0)));
        if (own.length === 0)
            return 'Discount on each item';
        return own
            .map((r) => {
            const what = r.discPerc.gt(0)
                ? `${amountText(r.discPerc)}% off`
                : r.discQty.gt(0)
                    ? `₹${amountText(r.discQty)} off each`
                    : `₹${amountText(r.discAmt)} off`;
            return `${r.scopeName ?? 'item'}${r.unitName ? ` (${r.unitName})` : ''}: ${what}`;
        })
            .join('; ');
    }
    const bands = [...s.slabs].sort((a, b) => a.exceeds.comparedTo(b.exceeds));
    if (bands.length === 0)
        return bandBenefit(s, { ...emptySlab(), benefit: s.benefit });
    return bands
        .map((b) => {
        const range = b.isRepeat
            ? `${measuresMoney(s) ? 'Every ₹' + amountText(b.each) : 'Every ' + qtyText(b.each)}`
            : bandRange(s, b);
        const times = b.isRepeat && b.maxRepeats > 0 ? ` (up to ${b.maxRepeats} times)` : '';
        return `${range}: ${bandBenefit(s, b)}${times}`;
    })
        .join('; ');
}
function emptySlab() {
    return {
        id: '',
        benefit: '',
        exceeds: D0,
        upto: null,
        each: new client_1.Prisma.Decimal(1),
        isRepeat: false,
        maxRepeats: 0,
        freeItemId: null,
        freeItemName: null,
        freeUnitName: null,
        freeQty: D0,
        discPerc: D0,
        discQty: D0,
        discAmt: D0,
        fixedPrice: null,
        maxBenefitAmt: D0,
    };
}
function time12(hms) {
    const h = Number(hms.slice(0, 2));
    const m = hms.slice(3, 5);
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}
function conditionsText(s, levelName) {
    const parts = [];
    if (s.validWeekdays.trim()) {
        const days = s.validWeekdays
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean)
            .map((d) => d.charAt(0).toUpperCase() + d.slice(1, 3).toLowerCase());
        parts.push(`${days.join(', ')} only`);
    }
    if (s.validFrom && s.validTo)
        parts.push(`${time12(s.validFrom)} to ${time12(s.validTo)}`);
    if (s.billType === exports.PromoCode.BillCash)
        parts.push('Cash bills only');
    if (s.billType === exports.PromoCode.BillCredit)
        parts.push('Credit bills only');
    if (s.minBillAmount.gt(0))
        parts.push(`Bill ₹${amountText(s.minBillAmount)}+`);
    if (s.minQty.gt(0))
        parts.push(`Min qty ${qtyText(s.minQty)}`);
    const floors = s.items.filter((r) => !r.isExclude && r.minQty.gt(0));
    if (floors.length > 0) {
        parts.push(`Min qty per item ${qtyText(floors.reduce((m, r) => (r.minQty.lt(m) ? r.minQty : m), floors[0].minQty))}`);
    }
    if (s.maxBenefitPerBill.gt(0))
        parts.push(`Up to ₹${amountText(s.maxBenefitPerBill)} per bill`);
    if (s.priceLevelId !== 0 && levelName)
        parts.push(`${levelName} price only`);
    return parts.join(' · ');
}
const ITEM_KIND_WORD = {
    ITEM: '',
    ITEM_GROUP: 'group',
    ITEM_CATEGORY: 'category',
    ITEM_BRAND: 'brand',
    ITEM_SECTION: 'section',
};
function coversText(s) {
    const parts = [];
    if (isBillLevel(s)) {
        parts.push('Whole bill');
    }
    else if (s.itemScope !== exports.PromoCode.ScopeList) {
        parts.push('All products');
    }
    else {
        const name = (r) => {
            const word = ITEM_KIND_WORD[r.kind] ?? '';
            const unit = r.kind === exports.PromoCode.Item && r.unitName ? ` (${r.unitName})` : '';
            return `${r.scopeName ?? r.scopeId}${unit}${word ? ` ${word}` : ''}`;
        };
        const inc = s.items.filter((r) => !r.isExclude).map(name);
        const exc = s.items.filter((r) => r.isExclude).map(name);
        parts.push(inc.length ? inc.join(', ') : 'No products');
        if (exc.length)
            parts.push(`except ${exc.join(', ')}`);
    }
    if (s.custScope === exports.PromoCode.ScopeList) {
        const inc = s.parties.filter((p) => !p.isExclude).map((p) => p.scopeName ?? p.scopeId);
        if (inc.length)
            parts.push(`For ${inc.join(', ')}`);
    }
    return parts.join(' · ');
}
//# sourceMappingURL=price-list.schemes.js.map