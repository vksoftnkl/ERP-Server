"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.priceRowOf = priceRowOf;
exports.listLevelsOf = listLevelsOf;
exports.buildRun = buildRun;
exports.schemesOf = schemesOf;
const client_1 = require("@prisma/client");
const qty_slab_rules_1 = require("../../Inventory/items-qty-price-master/qty-slab.rules");
const price_list_rules_1 = require("./price-list.rules");
const price_list_schemes_1 = require("./price-list.schemes");
function priceRowOf(r) {
    return {
        ipmId: r.ipm_id,
        itemId: r.ipm_item_id,
        iucId: r.ipm_uc_unit_id,
        ipmCompanyId: r.ipm_company_id,
        ipmBranchId: r.ipm_branch_id,
        ipmKeyMrp: r.ipm_key_mrp === null ? null : String(r.ipm_key_mrp),
        ipmKeySp: r.ipm_key_sp === null ? null : String(r.ipm_key_sp),
        ipmEffectiveFrom: r.ipm_effective_from,
        ipmEffectiveTo: r.ipm_effective_to,
        ipmIsDeleted: r.ipm_is_deleted,
        a: (0, price_list_rules_1.dec)(r.ipm_sales_price_a),
        b: (0, price_list_rules_1.dec)(r.ipm_sales_price_b),
        c: (0, price_list_rules_1.dec)(r.ipm_sales_price_c),
        d: (0, price_list_rules_1.dec)(r.ipm_sales_price_d),
        aWot: (0, price_list_rules_1.dec)(r.ipm_price_a_wot),
        bWot: (0, price_list_rules_1.dec)(r.ipm_price_b_wot),
        cWot: (0, price_list_rules_1.dec)(r.ipm_price_c_wot),
        dWot: (0, price_list_rules_1.dec)(r.ipm_price_d_wot),
        max: (0, price_list_rules_1.dec)(r.ipm_max_price),
        min: (0, price_list_rules_1.dec)(r.ipm_min_price),
        cost: (0, price_list_rules_1.dec)(r.ipm_cost_price),
        costWot: (0, price_list_rules_1.dec)(r.ipm_cost_wot),
    };
}
function groupOf(p, by) {
    switch (by) {
        case 'BRAND':
            return p.item_brand_id
                ? { key: p.item_brand_id, name: p.brand_name ?? '', sort: p.brand_sort }
                : { key: price_list_rules_1.NO_GROUP_KEY, name: '(No brand)', sort: null };
        case 'CATEGORY':
            return p.item_category_id
                ? { key: p.item_category_id, name: p.category_name ?? '', sort: p.category_sort }
                : { key: price_list_rules_1.NO_GROUP_KEY, name: '(No category)', sort: null };
        case 'NONE':
            return { key: price_list_rules_1.NO_GROUP_KEY, name: '', sort: null };
        case 'GROUP':
        default:
            return p.item_group_id
                ? { key: p.item_group_id, name: p.itg_name ?? '', sort: p.itg_sort }
                : { key: price_list_rules_1.NO_GROUP_KEY, name: '(No group)', sort: null };
    }
}
function groupBy(list, key) {
    const m = new Map();
    for (const t of list) {
        const k = key(t);
        const arr = m.get(k);
        if (arr)
            arr.push(t);
        else
            m.set(k, [t]);
    }
    return m;
}
function listLevelsOf(c, onLevels, custLevel) {
    if (c.customerId && custLevel !== null)
        return [custLevel];
    return (0, price_list_rules_1.listRateKeys)(c, onLevels).filter((k) => typeof k === 'number');
}
function buildRun(input) {
    const c = input.choices;
    const scope = { companyId: c.companyId, branchId: c.branchId };
    const onIds = input.onLevels.map((l) => l.id);
    const rateKeys = (0, price_list_rules_1.listRateKeys)(c, input.onLevels);
    const unitsByItem = groupBy(input.units, (u) => u.iuc_item_id);
    const pricesByUnit = groupBy(input.prices.map(priceRowOf), (p) => p.iucId);
    const slabsByUnit = groupBy(input.slabs, (s) => s.iqp_item_unit_id);
    const changeByKey = new Map();
    for (const ch of input.changes ?? []) {
        if (ch.ipcl_before)
            changeByKey.set(`${ch.ipcl_item_id}|${ch.ipcl_unit_id}`, ch.ipcl_before);
    }
    const listCtx = {
        companyId: c.companyId,
        branchId: c.branchId,
        asOn: c.asOn,
        customer: input.customer
            ? {
                id: input.customer.id,
                groupId: input.customer.groupId,
                areaId: input.customer.areaId,
                cityId: input.customer.cityId,
            }
            : null,
        listLevels: listLevelsOf(c, input.onLevels, input.customer?.level ?? null),
    };
    const listed = input.schemes.filter((s) => (0, price_list_schemes_1.schemeListed)(s, listCtx));
    const itemSchemes = listed.filter((s) => !(0, price_list_schemes_1.isBillLevel)(s));
    const schemeHits = new Map();
    const built = [];
    for (const p of input.products) {
        const unitsIn = (unitsByItem.get(p.item_id) ?? []).map((u) => ({
            iucId: u.iuc_id,
            unitName: u.unit_name,
            factor: (0, price_list_rules_1.dec)(u.iuc_to_base_factor ?? 1),
            slno: u.iuc_unit_slno,
            isDefault: u.iuc_is_default_unit,
            isBase: u.iuc_is_base_unit,
            isBig: u.iuc_is_big_unit,
        }));
        const picked = (0, price_list_rules_1.pickUnits)(unitsIn, c.units);
        const footing = {
            withGst: c.withGst,
            inclTax: p.item_incl_tax,
            taxPerc: input.taxPerc.get(p.item_id) ?? price_list_rules_1.D0,
        };
        const cells = [];
        const ahead = {};
        const offersByLevel = new Map();
        const paneOffers = [];
        let anyChanged = false;
        for (const { unit, role } of picked) {
            const unitRows = pricesByUnit.get(unit.iucId) ?? [];
            const head = (0, price_list_rules_1.headlineRow)(unitRows, c.asOn, scope);
            const levels = {};
            for (const l of input.onLevels) {
                const v = head ? (0, price_list_rules_1.levelPrice)(head, l.id, footing) : null;
                levels[String(l.id)] = v ? (0, price_list_rules_1.money)(v) : null;
            }
            let cust = null;
            let custOwn = false;
            const unitSlabs = (slabsByUnit.get(unit.iucId) ?? []).map((s) => (0, qty_slab_rules_1.qtySlabOf)({
                iqpId: s.iqp_id,
                iqpCompanyId: s.iqp_company_id,
                iqpBranchId: s.iqp_branch_id,
                iqpPartyId: s.iqp_party_id,
                iqpPriceLevel: s.iqp_price_level,
                iqpFromQty: s.iqp_from_qty,
                iqpToQty: s.iqp_to_qty,
                iqpPriceMode: s.iqp_price_mode,
                iqpDiscPct: s.iqp_disc_pct,
                iqpFlatOff: s.iqp_flat_off,
                iqpPrice: s.iqp_price,
                iqpIsTaxIncl: s.iqp_is_tax_incl,
                iqpEffectiveFrom: s.iqp_effective_from,
                iqpEffectiveTo: s.iqp_effective_to,
                iqpIsActive: s.iqp_is_active,
                iqpModifiedOn: s.iqp_modified_on,
            }));
            const slabScope = (level, partyId) => (0, qty_slab_rules_1.slabsFor)(unitSlabs, { companyId: c.companyId, branchId: c.branchId, partyId, priceLevel: level, onDate: c.asOn });
            if (input.customer && head) {
                const level = input.customer.level;
                const ranked = input.applyQtyPrices ? slabScope(level, input.customer.id) : [];
                const disc = input.custDisc.get(head.ipmId) ?? null;
                const r = (0, price_list_rules_1.custRateOf)({ row: head, level, discQty: disc, rankedSlabs: ranked, applyQtyPrices: input.applyQtyPrices, footing });
                cust = r.price ? (0, price_list_rules_1.money)(r.price) : null;
                custOwn = r.own && r.price !== null;
                if (custOwn && r.price)
                    paneOffers.push({ kind: 'OWN', text: `Own rate (${unit.unitName}): ${(0, price_list_rules_1.money)(r.price)}` });
                const base = (0, price_list_rules_1.priceForLevelDec)(head, level).minus(disc && level >= 1 && level <= 4 ? disc : price_list_rules_1.D0);
                if (input.applyQtyPrices && base.gt(0)) {
                    const texts = (0, price_list_rules_1.qtyOffersOf)(base, ranked, unit.unitName, footing);
                    if (texts.length)
                        offersByLevel.set(level, [...(offersByLevel.get(level) ?? []), ...texts]);
                }
            }
            else if (head && input.applyQtyPrices) {
                for (const l of input.onLevels) {
                    const base = (0, price_list_rules_1.priceForLevelDec)(head, l.id);
                    if (base.lte(0))
                        continue;
                    const texts = (0, price_list_rules_1.qtyOffersOf)(base, slabScope(l.id, null), unit.unitName, footing);
                    if (texts.length)
                        offersByLevel.set(l.id, [...(offersByLevel.get(l.id) ?? []), ...texts]);
                }
            }
            const changed = {};
            const before = changeByKey.get(`${p.item_id}|${unit.iucId}`);
            if (before && head) {
                const b = (0, price_list_rules_1.beforeRowOf)(before, head);
                for (const l of input.onLevels) {
                    const move = (0, price_list_rules_1.changeOf)((0, price_list_rules_1.levelPrice)(b, l.id, footing), (0, price_list_rules_1.levelPrice)(head, l.id, footing));
                    if (move) {
                        changed[String(l.id)] = move;
                        anyChanged = true;
                    }
                }
            }
            const aheadList = (0, price_list_rules_1.aheadOf)(unitRows, c.asOn, scope, onIds, footing);
            ahead[unit.iucId] = aheadList;
            const costStored = head ? (c.withGst ? head.cost : head.costWot) : price_list_rules_1.D0;
            cells.push({
                iucId: unit.iucId,
                unitName: unit.unitName,
                factor: (0, price_list_rules_1.factorText)(unit.factor),
                role,
                mrp: head && head.max.gt(0) ? (0, price_list_rules_1.money)(head.max) : null,
                levels,
                cust,
                custOwn,
                cost: costStored.gt(0) ? (0, price_list_rules_1.money)(costStored.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP)) : null,
                min: head && head.min.gt(0) ? (0, price_list_rules_1.money)((0, price_list_rules_1.onFooting)(head.min, footing)) : null,
                changed,
                aheadLevels: [...new Set(aheadList.map((a) => a.levelId))],
            });
        }
        const { chips, noPrice } = (0, price_list_rules_1.chipsOf)(cells, input.onLevels, rateKeys);
        const offers = [...offersByLevel].map(([levelId, texts]) => ({ levelId, text: texts.join('; ') }));
        for (const o of offers)
            paneOffers.unshift({ kind: 'QTY', text: o.text });
        const hits = itemSchemes
            .filter((s) => (0, price_list_schemes_1.productInScheme)(s, {
            itemId: p.item_id,
            groupId: p.item_group_id ?? '',
            categoryId: p.item_category_id ?? '',
            brandId: p.item_brand_id ?? '',
            sectionId: p.item_section_id ?? '',
        }, picked.map((x) => x.unit.iucId)))
            .map((s) => s.id);
        schemeHits.set(p.item_id, hits);
        const base = picked.find((x) => x.role === 'BASE')?.unit ?? null;
        const big = unitsIn.length > 1 ? [...unitsIn].sort((a, b) => b.factor.comparedTo(a.factor))[0] : null;
        const stock = input.inHand && !p.item_is_service
            ? (0, price_list_rules_1.stockOf)(input.inHand.get(p.item_id) ?? price_list_rules_1.D0, input.ordered?.get(p.item_id) ?? price_list_rules_1.D0, base?.unitName ?? null)
            : null;
        const group = groupOf(p, c.groupBy);
        built.push({
            group,
            sortOrder: p.item_sort_order,
            row: {
                rowKey: p.item_id,
                itemId: p.item_id,
                code: p.item_code,
                name: p.item_name_en,
                nameTa: p.item_name_ta,
                groupKey: group.key,
                groupName: group.name,
                unitsText: (0, price_list_rules_1.unitsTextOf)(picked),
                units: cells,
                gstPerc: footing.taxPerc.toDecimalPlaces(2).toString(),
                offerChip: offers.length ? 'QTY' : null,
                offers,
                schemeNos: [],
                chips,
                noPrice,
                changed: anyChanged,
                ahead: cells.some((u) => u.aheadLevels.length > 0),
                stock,
            },
            extra: {
                ahead,
                isService: p.item_is_service,
                offers: paneOffers,
                baseUnitName: base?.unitName ?? null,
                bigUnit: big && !big.factor.eq(1) ? { name: big.unitName, factor: (0, price_list_rules_1.factorText)(big.factor) } : null,
            },
        });
    }
    const kept = built.filter((b) => !(input.choices.onlyChanged && input.changes !== null && !b.row.changed));
    const usedIds = new Set(kept.flatMap((b) => schemeHits.get(b.row.itemId) ?? []));
    const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }) || a.id.localeCompare(b.id);
    const numbered = [
        ...itemSchemes.filter((s) => usedIds.has(s.id)).sort(byName),
        ...listed.filter((s) => (0, price_list_schemes_1.isBillLevel)(s)).sort(byName),
    ];
    const noOf = new Map(numbered.map((s, i) => [s.id, i + 1]));
    for (const b of kept) {
        b.row.schemeNos = (schemeHits.get(b.row.itemId) ?? [])
            .map((id) => noOf.get(id))
            .filter((n) => n !== undefined)
            .sort((x, y) => x - y);
    }
    kept.sort((a, b) => (0, price_list_rules_1.compareRows)({ group: a.group, sortOrder: a.sortOrder, name: a.row.name }, { group: b.group, sortOrder: b.sortOrder, name: b.row.name }, c.groupBy));
    const groups = [];
    if (c.groupBy !== 'NONE') {
        for (const b of kept) {
            const last = groups[groups.length - 1];
            if (last && last.key === b.group.key)
                last.count += 1;
            else
                groups.push({ key: b.group.key, name: b.group.name, count: 1 });
        }
    }
    const schemes = numbered.map((s, i) => ({
        no: i + 1,
        id: s.id,
        name: s.name,
        datesText: (0, price_list_schemes_1.datesText)(s),
        offerText: (0, price_list_schemes_1.offerText)(s),
        conditionsText: (0, price_list_schemes_1.conditionsText)(s, s.priceLevelId ? (input.levelNames.get(s.priceLevelId) ?? null) : null),
        coversText: (0, price_list_schemes_1.coversText)(s),
        kind: (0, price_list_schemes_1.isBillLevel)(s) ? 'BILL' : 'ITEM',
        levelId: s.priceLevelId || null,
    }));
    return {
        rows: kept.map((b) => b.row),
        extra: new Map(kept.map((b) => [b.row.itemId, b.extra])),
        schemes,
        groups,
    };
}
function schemesOf(heads, items, parties, branches, slabs) {
    const itemsOf = groupBy(items, (r) => r.pri_prm_id);
    const partiesOf = groupBy(parties, (r) => r.prp_prm_id);
    const branchesOf = groupBy(branches, (r) => r.prb_prm_id);
    const slabsOf = groupBy(slabs, (r) => r.prs_prm_id);
    const one = new client_1.Prisma.Decimal(1);
    return heads.map((h) => {
        const s = {
            id: h.prm_id,
            code: h.prm_code ?? '',
            name: h.prm_name,
            compId: h.prm_comp_id,
            branchId: h.prm_branch_id ?? '',
            status: h.prm_status,
            applyOn: h.prm_apply_on,
            benefit: h.prm_benefit,
            priority: h.prm_priority ?? 1,
            stackMode: h.prm_stack_mode ?? '',
            autoApply: h.prm_auto_apply,
            calcOnAmountType: h.prm_calc_on_amount_type ?? '',
            includeTax: h.prm_include_tax ?? false,
            billType: h.prm_bill_type ?? '',
            minBillAmount: (0, price_list_rules_1.dec)(h.prm_min_bill_amount),
            minQty: (0, price_list_rules_1.dec)(h.prm_min_qty),
            branchScope: h.prm_branch_scope ?? '',
            custScope: h.prm_cust_scope ?? '',
            itemScope: h.prm_item_scope ?? '',
            priceLevelId: h.prm_price_level_id ?? 0,
            maxBenefitPerBill: (0, price_list_rules_1.dec)(h.prm_max_benefit_per_bill),
            couponBatchId: h.prm_coupon_batch_id ?? '',
            startDate: h.prm_start_date,
            endDate: h.prm_end_date,
            validFrom: h.prm_valid_from_time,
            validTo: h.prm_valid_to_time,
            validWeekdays: h.prm_valid_weekdays ?? '',
            isActive: h.prm_is_active,
            branches: (branchesOf.get(h.prm_id) ?? []).map((b) => ({
                id: b.prb_id,
                branchId: b.prb_branch_id,
                isExclude: b.prb_is_exclude,
                branchName: b.br_name,
            })),
            parties: (partiesOf.get(h.prm_id) ?? []).map((r) => ({
                id: r.prp_id,
                kind: r.prp_kind,
                scopeId: r.prp_scope_id,
                isExclude: r.prp_is_exclude,
                matchPriority: r.prp_match_priority ?? 0,
                scopeName: r.scope_name,
            })),
            items: (itemsOf.get(h.prm_id) ?? []).map((r) => ({
                id: r.pri_id,
                kind: r.pri_kind,
                scopeId: r.pri_scope_id,
                unitId: r.pri_unit_id ?? '',
                isExclude: r.pri_is_exclude,
                discPerc: (0, price_list_rules_1.dec)(r.pri_disc_perc),
                discQty: (0, price_list_rules_1.dec)(r.pri_disc_qty),
                discAmt: (0, price_list_rules_1.dec)(r.pri_disc_amt),
                minQty: (0, price_list_rules_1.dec)(r.pri_min_qty),
                matchPriority: r.pri_match_priority ?? 0,
                scopeName: r.scope_name,
                unitName: r.unit_name,
            })),
            slabs: (slabsOf.get(h.prm_id) ?? []).map((b) => {
                const each = (0, price_list_rules_1.dec)(b.prs_each);
                return {
                    id: b.prs_id,
                    benefit: b.prs_benefit ?? '',
                    exceeds: (0, price_list_rules_1.dec)(b.prs_exceeds),
                    upto: b.prs_upto === null ? null : (0, price_list_rules_1.dec)(b.prs_upto),
                    each: each.lte(0) ? one : each,
                    isRepeat: b.prs_is_repeat ?? false,
                    maxRepeats: b.prs_max_repeats ?? 0,
                    freeItemId: b.prs_free_item_id,
                    freeItemName: b.free_item_name,
                    freeUnitName: b.free_unit_name,
                    freeQty: (0, price_list_rules_1.dec)(b.prs_free_qty),
                    discPerc: (0, price_list_rules_1.dec)(b.prs_disc_perc),
                    discQty: (0, price_list_rules_1.dec)(b.prs_disc_qty),
                    discAmt: (0, price_list_rules_1.dec)(b.prs_disc_amt),
                    fixedPrice: b.prs_fixed_price === null ? null : (0, price_list_rules_1.dec)(b.prs_fixed_price),
                    maxBenefitAmt: (0, price_list_rules_1.dec)(b.prs_max_benefit_amt),
                };
            }),
            itemIndex: new Map(),
            partyIndex: new Map(),
            branchIndex: new Map(),
        };
        s.items.forEach((r, i) => s.itemIndex.set(`${r.kind}|${r.scopeId}`, i));
        s.parties.forEach((r, i) => s.partyIndex.set(`${r.kind}|${r.scopeId}`, i));
        s.branches.forEach((r, i) => s.branchIndex.set(r.branchId, i));
        return s;
    });
}
//# sourceMappingURL=price-list.build.js.map