"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.istIso = istIso;
exports.presentProblems = presentProblems;
exports.presentWork = presentWork;
const error_wording_1 = require("../../../common/error-wording/error-wording");
const stock_cost_reader_1 = require("../selling-price-bulk/stock-cost.reader");
const stock_conversion_rules_1 = require("./stock-conversion.rules");
const stock_conversion_worker_1 = require("./stock-conversion.worker");
const num = (v) => (v === null || v === undefined ? null : v.toNumber());
const n0 = (v) => (v ? v.toNumber() : 0);
function istIso(at) {
    if (!at)
        return null;
    const t = new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 19);
    return `${t}+05:30`;
}
const worked = (r) => r.count !== null && r.actualTyped !== null && !(0, stock_conversion_worker_1.isWeighed)(r);
const NO_COUNT = { countWithWeight: false, count: null, perCount: null, weighed: null, madePct: null };
function countOf(r) {
    if (!r.fact?.countWithWeight && r.count === null)
        return NO_COUNT;
    const live = r.actualTyped;
    return {
        countWithWeight: true,
        count: r.count,
        perCount: num(r.perCount),
        weighed: live === null ? null : (0, stock_conversion_worker_1.isWeighed)(r),
        madePct: live?.greaterThan(0) ? r.loss.needed.times(100).dividedBy(live).toDecimalPlaces(1).toNumber() : null,
    };
}
function lotsOf(takes) {
    const by = new Map();
    for (const t of takes) {
        const key = t.lotId || '';
        const row = by.get(key) ?? { lotId: t.lotId || null, batchNo: t.batchNo, expiryDate: t.expiryDate, qty: 0, q: stock_conversion_rules_1.ZERO };
        row.q = row.q.plus(t.qty);
        by.set(key, row);
    }
    return [...by.values()].map(({ q, ...r }) => ({ ...r, qty: q.toNumber() }));
}
function presentProblems(problems) {
    return problems.map((p) => {
        const detail = { code: p.code, field: p.field, ...(p.params ? { params: p.params } : {}), ...(p.rule ? { rule: p.rule } : {}) };
        return {
            code: p.code,
            field: p.field,
            line: p.line,
            message: p.message,
            ...(p.params ? { params: p.params } : {}),
            ...(p.rule ? { rule: p.rule } : {}),
            status: p.status,
            stage: p.stage,
            confirmable: !!p.confirm,
            user: (0, error_wording_1.wordingFor)(detail),
        };
    });
}
function presentWork(work, stored, opts = {}) {
    const { doc } = work;
    const godownName = (id) => (id ? (work.names.godown.get(id) ?? null) : null);
    const itemName = (id) => (id ? (work.names.item.get(id) ?? id) : null);
    const make = doc.mode === 'MAKE';
    const live = !stored || stored.status === 'DRAFT';
    const liveQty = (v) => (live ? v.toNumber() : null);
    const header = {
        scvId: stored?.scvId ?? doc.scvId,
        accYear: doc.accYear,
        companyId: doc.companyId,
        branchId: doc.branchId,
        deviceId: doc.deviceId,
        deviceCode: stored?.deviceCode ?? doc.deviceCode,
        mode: doc.mode,
        title: work.title,
        slno: stored?.slno !== undefined && stored?.slno !== null ? Number(stored.slno) : doc.slno !== null ? Number(doc.slno) : null,
        refno: stored?.refno ?? null,
        docDate: doc.docDate,
        docDatetime: istIso(stored?.docDatetime),
        toGodownId: doc.toGodownId,
        toGodownName: godownName(doc.toGodownId),
        fromGodownId: doc.fromGodownId,
        fromGodownName: godownName(doc.fromGodownId),
        packedByEmpId: doc.packedByEmpId,
        packedByName: stored?.packedByName ?? null,
        remarks: doc.remarks,
        status: stored?.status ?? null,
        versionNo: stored?.versionNo ?? null,
        postedOn: istIso(stored?.postedOn),
        cancelledOn: istIso(stored?.cancelledOn),
        cancelReason: stored?.cancelReason ?? null,
        outSvhId: stored?.outSvhId ?? null,
        inSvhId: stored?.inSvhId ?? null,
        accountsVoucherId: stored?.accountsVoucherId ?? null,
    };
    const items = work.lines.map((l) => {
        const firstUse = l.uses[0];
        const pack = !!l.fact?.isPackOfInput;
        const one = l.uses.length === 1;
        const withGst = make ? (0, stock_cost_reader_1.stockCostWithGst)(l.costRate, l.taxPerc) : null;
        return {
            lineId: l.lineId,
            lineNo: l.lineNo,
            itemId: l.itemId,
            itemName: l.fact?.itemName ?? l.itemId,
            itemCode: l.fact?.itemCode ?? null,
            unitId: l.fact?.baseUomId ?? null,
            unitName: l.fact?.baseUnitName ?? null,
            isPack: pack,
            inputText: make ? (one ? (itemName(firstUse.inputItemId) ?? '') : `${l.uses.length} inputs`) : '',
            inputItemId: make && one ? firstUse.inputItemId : null,
            inputPer1: make && one ? num(firstUse.per1) : null,
            qty: l.qty.toNumber(),
            inputNeeded: make && one ? num(firstUse.needed) : null,
            inputUnitName: make && one ? (work.inputs.find((r) => r.inputItemId === firstUse.inputItemId)?.fact?.baseUnitName ?? null) : null,
            batchNo: l.batchNo,
            packedOn: doc.docDate,
            expiryDate: l.expiry,
            expirySuggested: l.expirySuggested,
            expiryCap: l.expiryCap?.expiryDate ?? null,
            expiryCapFrom: l.expiryCap?.expiryDate
                ? { lotId: l.expiryCap.lotId || null, batchNo: l.expiryCap.batchNo, expiryDate: l.expiryCap.expiryDate, itemName: l.expiryCap.itemName }
                : null,
            packingRate: l.packingRate.toNumber(),
            packingValue: l.packingValue.toNumber(),
            costRate: l.costRate.toNumber(),
            costRateWithGst: withGst,
            value: l.value.toNumber(),
            taxPerc: l.taxPerc,
            mrp: num(l.mrp),
            price: num(l.price),
            newMrp: num(l.newMrp),
            newPrice: num(l.newPrice),
            onShelf: liveQty(l.onShelf),
            shelfMin: num(l.shelfMin),
            stickers: l.stickers,
            lotId: l.lotId,
            inStock: make ? null : liveQty(l.inStock),
            choices: l.choices,
            srcConversion: l.src ? { scvId: l.src.scvId, accYear: l.src.accYear, refno: l.src.refno, docDate: l.src.docDate } : null,
            problem: l.problem,
        };
    });
    const inputs = make
        ? work.inputs.map((r) => {
            const madeBy = work.lines.filter((l) => l.uses.some((u) => u.inputItemId === r.inputItemId));
            const madeQty = (0, stock_conversion_rules_1.sum)(madeBy.map((l) => l.qty));
            const unit = madeBy[0]?.fact?.baseUnitName ?? '';
            const packs = madeBy.every((l) => l.fact?.isPackOfInput);
            const forText = packs
                ? `${madeBy.length} ${madeBy.length === 1 ? 'pack' : 'packs'} · ${(0, stock_conversion_rules_1.qtyText)(madeQty)} ${unit}`.trim()
                : madeBy.length === 1
                    ? `${madeBy[0].fact?.itemName ?? ''} × ${(0, stock_conversion_rules_1.qtyText)(madeQty)}`
                    : `${madeBy.length} items · ${(0, stock_conversion_rules_1.qtyText)(madeQty)} ${unit}`.trim();
            return {
                rowNo: r.rowNo,
                inputItemId: r.inputItemId,
                inputName: r.fact?.itemName ?? r.inputItemId,
                unitName: r.fact?.baseUnitName ?? null,
                forText,
                fromGodownId: r.godownId,
                fromGodownName: godownName(r.godownId),
                fromRule: r.fromRule,
                inStock: liveQty(r.inStock),
                allowsNegative: r.allowsNegative,
                needed: r.loss.needed.toNumber(),
                actualUsed: worked(r) ? null : num(r.actualTyped),
                actualUsedDefault: (worked(r) ? r.actualTyped : (0, stock_conversion_rules_1.defaultActual)({ sameScrap: r.sameScrap, uses: r.uses })).toNumber(),
                ...countOf(r),
                sameMaterialScrap: r.sameScrap.toNumber(),
                lossQty: r.loss.lossQty.toNumber(),
                lossPct: r.loss.lossPct.toNumber(),
                allowedPct: r.loss.allowedPct.toNumber(),
                allowedQty: r.loss.allowedQty.toNumber(),
                check: r.short ? 'SHORT' : r.loss.above ? 'ABOVE' : 'WITHIN',
                shortBy: r.shortBy.toNumber(),
                canMake: num(r.canMake),
                lots: lotsOf(r.uses.flatMap((u) => u.splits)),
                costRate: r.cost.costRate.toNumber(),
                value: r.outValue.toNumber(),
                scrapValue: r.cost.scrapValue.toNumber(),
                writtenOffQty: r.loss.excessQty.toNumber(),
                writtenOffValue: r.cost.writtenOffValue.toNumber(),
                intoItems: r.cost.intoItems.toNumber(),
                perUnitMade: r.cost.perUnitMade.toNumber(),
                bucket: 'SALEABLE',
                per1: null,
                back: null,
                backDefault: null,
                problem: r.problem,
            };
        })
        : work.backs.map((b) => ({
            rowNo: b.rowNo,
            inputItemId: b.inputItemId,
            inputName: b.fact?.itemName ?? b.inputItemId,
            unitName: b.fact?.baseUnitName ?? null,
            forText: b.fromItemIds.map((id) => itemName(id)).join(', '),
            fromGodownId: b.godownId,
            fromGodownName: godownName(b.godownId),
            fromRule: 'BACK_TO',
            inStock: null,
            allowsNegative: true,
            needed: b.backDefault.toNumber(),
            actualUsed: b.back.toNumber(),
            actualUsedDefault: null,
            ...NO_COUNT,
            sameMaterialScrap: 0,
            lossQty: 0,
            lossPct: 0,
            allowedPct: 0,
            allowedQty: 0,
            check: null,
            shortBy: 0,
            canMake: null,
            lots: [{ lotId: b.lotId, batchNo: b.lot?.batchNo ?? null, expiryDate: b.lot?.expiryDate ?? null, qty: b.back.toNumber() }],
            costRate: b.rateWot.toNumber(),
            value: b.value.toNumber(),
            scrapValue: 0,
            writtenOffQty: 0,
            writtenOffValue: 0,
            intoItems: 0,
            perUnitMade: 0,
            bucket: b.bucket,
            per1: num(b.per1),
            back: b.back.toNumber(),
            backDefault: b.backDefault.toNumber(),
            problem: b.problem,
        }));
    const scrap = work.scrap.map((s) => ({
        lineNo: s.lineNo,
        itemId: s.itemId,
        itemName: s.fact?.itemName ?? s.itemId,
        fromInputItemId: s.fromInputItemId,
        fromInputName: itemName(s.fromInputItemId),
        sameMaterial: s.sameMaterial,
        unitName: s.fact?.baseUnitName ?? null,
        qty: s.qty.toNumber(),
        rate: s.rate.toNumber(),
        value: s.value.toNumber(),
        intoGodownId: s.godownId,
        intoGodownName: godownName(s.godownId),
        suggested: s.suggested,
        lotId: s.lotId,
    }));
    const below = work.problems.filter((p) => p.code === 'SCV_PRICE_BELOW_COST');
    const out = {
        header,
        items,
        inputs,
        scrap,
        totals: {
            lines: work.lines.length,
            inputs: make ? work.inputs.length : work.backs.length,
            madeQty: work.madeQty.toNumber(),
            madeValue: work.madeValue.toNumber(),
            inputValue: make ? work.outValue.toNumber() : work.backValue.toNumber(),
            packingValue: work.packingValue.toNumber(),
            scrapValue: work.scrapValue.toNumber(),
            writtenOffValue: work.writtenOff.toNumber(),
            backValue: work.backValue.toNumber(),
            outValue: work.outValue.toNumber(),
            backScaled: work.breakScaled,
        },
        checks: {
            aboveLoss: work.inputs
                .filter((r) => r.loss.above)
                .map((r) => ({
                inputItemId: r.inputItemId,
                lossPct: r.loss.lossPct.toNumber(),
                allowedPct: r.loss.allowedPct.toNumber(),
                writtenOffQty: r.loss.excessQty.toNumber(),
                writtenOffValue: r.cost.writtenOffValue.toNumber(),
            })),
            belowCost: below.map((p) => {
                const line = work.lines.find((l) => l.lineNo === p.line);
                return {
                    lineNo: p.line ?? 0,
                    price: n0(line?.newPrice),
                    costWithGst: line ? ((0, stock_cost_reader_1.stockCostWithGst)(line.costRate, line.taxPerc) ?? 0) : 0,
                };
            }),
            short: work.inputs
                .filter((r) => r.short)
                .map((r) => ({ inputItemId: r.inputItemId, shortBy: r.shortBy.toNumber(), canMake: num(r.canMake), lineNo: r.canMakeLine, allowsNegative: r.allowsNegative })),
            canMake: make
                ? work.inputs
                    .filter((r) => r.short && r.canMakeLine !== null && r.canMake !== null)
                    .map((r) => ({ lineNo: r.canMakeLine, qty: r.canMake.toNumber() }))
                    .filter((x, i, all) => all.findIndex((y) => y.lineNo === x.lineNo) === i)
                : [],
        },
    };
    if (opts.problems) {
        out.problems = presentProblems(work.problems);
    }
    return out;
}
//# sourceMappingURL=stock-conversion.present.js.map