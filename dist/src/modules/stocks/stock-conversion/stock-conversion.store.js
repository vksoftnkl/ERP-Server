"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockConversionStore = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const item_tax_rate_helper_1 = require("../../Inventory/utils/item-tax-rate.helper");
const stock_conversion_gateway_1 = require("./stock-conversion.gateway");
const stock_conversion_rules_1 = require("./stock-conversion.rules");
const day = (d) => (d ? d.toISOString().slice(0, 10) : null);
const dateOf = (iso) => (iso ? new Date(`${iso}T00:00:00Z`) : null);
let StockConversionStore = class StockConversionStore {
    gateway;
    constructor(gateway) {
        this.gateway = gateway;
    }
    async header(client, scvId, accYear, lock = false) {
        const forUpdate = lock ? client_1.Prisma.sql `FOR UPDATE OF h` : client_1.Prisma.empty;
        const [row] = await client.$queryRaw `
      SELECT h.scv_id AS "scvId", btrim(h.scv_acc_year) AS "accYear", h.scv_company_id AS "companyId",
             h.scv_branch_id AS "branchId", h.scv_device_id AS "deviceId", h.scv_session_id AS "sessionId",
             h.scv_mode AS "mode", h.scv_slno AS "slno", h.scv_refno AS "refno", h.scv_doc_date::text AS "docDate",
             h.scv_doc_datetime AS "docDatetime", h.scv_to_godown_id AS "toGodownId", h.scv_from_godown_id AS "fromGodownId",
             h.scv_packed_by_emp_id AS "packedByEmpId", h.scv_remarks AS "remarks", h.scv_status AS "status",
             h.scv_version_no AS "versionNo", h.scv_out_svh_id AS "outSvhId", h.scv_in_svh_id AS "inSvhId",
             h.scv_acc_voucher_id AS "accVoucherId", h.scv_posted_on AS "postedOn", h.scv_cancelled_on AS "cancelledOn",
             h.scv_cancel_reason AS "cancelReason", h.scv_made_qty AS "madeQty", h.scv_input_value AS "inputValue",
             h.scv_packing_value AS "packingValue", h.scv_scrap_value AS "scrapValue",
             h.scv_written_off_value AS "writtenOffValue", h.scv_made_value AS "madeValue",
             (SELECT d.dev_code FROM fixed.device_master d WHERE d.dev_id = h.scv_device_id) AS "deviceCode",
             (SELECT e.emp_name FROM public.employee_master e WHERE e.emp_id = h.scv_packed_by_emp_id) AS "packedByName",
             h.scv_created_by AS "createdBy"
        FROM stock.stock_conversion h
       WHERE h.scv_id = ${scvId}::uuid AND h.scv_acc_year = ${accYear}::bpchar AND h.scv_is_deleted = false
       ${forUpdate}`;
        return row ? { ...row, versionNo: Number(row.versionNo) } : null;
    }
    async postedMakeYear(client, scvId, companyId, branchId) {
        const [row] = await client.$queryRaw `
      SELECT btrim(h.scv_acc_year) AS "accYear"
        FROM stock.stock_conversion h
       WHERE h.scv_id = ${scvId}::uuid AND h.scv_company_id = ${companyId}::uuid AND h.scv_branch_id = ${branchId}::uuid
         AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted
       LIMIT 1`;
        return row?.accYear ?? null;
    }
    async children(client, scvId, accYear) {
        const where = { AccYear: accYear, ConversionId: scvId };
        const [items, uses, inputs, scrap] = await Promise.all([
            client.stockConversionItem.findMany({
                where: { scviConversionId: where.ConversionId, scviAccYear: where.AccYear, scviIsDeleted: false },
                orderBy: { scviLineNo: 'asc' },
            }),
            client.stockConversionUse.findMany({
                where: { scvuConversionId: where.ConversionId, scvuAccYear: where.AccYear, scvuIsDeleted: false },
                orderBy: [{ scvuOutLineNo: 'asc' }, { scvuItemLineNo: 'asc' }, { scvuRecipeLineNo: 'asc' }],
            }),
            client.stockConversionInput.findMany({
                where: { scvnConversionId: where.ConversionId, scvnAccYear: where.AccYear, scvnIsDeleted: false },
                orderBy: { scvnRowNo: 'asc' },
            }),
            client.stockConversionScrap.findMany({
                where: { scvsConversionId: where.ConversionId, scvsAccYear: where.AccYear, scvsIsDeleted: false },
                orderBy: { scvsLineNo: 'asc' },
            }),
        ]);
        return { items, uses, inputs, scrap };
    }
    storedHeader(h) {
        return {
            scvId: h.scvId,
            slno: h.slno,
            refno: h.refno,
            status: h.status,
            versionNo: h.versionNo,
            docDatetime: h.docDatetime,
            postedOn: h.postedOn,
            cancelledOn: h.cancelledOn,
            cancelReason: h.cancelReason,
            outSvhId: h.outSvhId,
            inSvhId: h.inSvhId,
            accountsVoucherId: h.accVoucherId,
            packedByName: h.packedByName,
            deviceCode: h.deviceCode,
        };
    }
    toNormal(h, c, flags = {}) {
        const make = h.mode === 'MAKE';
        return {
            scvId: h.scvId,
            accYear: h.accYear,
            companyId: h.companyId,
            branchId: h.branchId,
            deviceId: h.deviceId,
            mode: h.mode,
            docDate: h.docDate,
            toGodownId: h.toGodownId,
            fromGodownId: h.fromGodownId,
            packedByEmpId: h.packedByEmpId,
            remarks: h.remarks,
            confirmAboveLoss: flags.confirmAboveLoss === true,
            confirmBelowCost: flags.confirmBelowCost === true,
            confirmKgPerCount: flags.confirmKgPerCount === true,
            items: c.items.map((i) => ({
                lineNo: i.scviLineNo,
                lineId: i.scviId,
                itemId: i.scviItemId,
                qty: (0, stock_conversion_rules_1.D)(i.scviQty),
                batchNo: i.scviBatchNo,
                expiryDate: day(i.scviExpiryDate),
                packingRate: (0, stock_conversion_rules_1.D)(i.scviPackingRate),
                newMrp: i.scviNewMrp ? (0, stock_conversion_rules_1.D)(i.scviNewMrp) : null,
                newPrice: i.scviNewPrice ? (0, stock_conversion_rules_1.D)(i.scviNewPrice) : null,
                stickers: i.scviStickers,
                choices: [],
                lotId: make ? null : i.scviLotId,
            })),
            frozen: make
                ? c.uses.map((u) => ({
                    itemLineNo: u.scvuItemLineNo,
                    recipeLineNo: u.scvuRecipeLineNo,
                    choiceNo: u.scvuChoiceNo,
                    inputItemId: u.scvuInputItemId,
                    per1: (0, stock_conversion_rules_1.D)(u.scvuQtyPer1),
                    lossPct: (0, stock_conversion_rules_1.D)(u.scvuLossPct),
                    needed: (0, stock_conversion_rules_1.D)(u.scvuNeededQty),
                }))
                : null,
            inputs: make
                ? c.inputs.map((r) => ({
                    inputItemId: r.scvnInputItemId,
                    fromGodownId: r.scvnGodownId,
                    actualUsed: r.scvnActualQty ? (0, stock_conversion_rules_1.D)(r.scvnActualQty) : null,
                    count: r.scvnCount,
                    perCount: r.scvnQtyPerCount ? (0, stock_conversion_rules_1.D)(r.scvnQtyPerCount) : null,
                }))
                : [],
            back: make
                ? []
                : c.inputs.filter((r) => r.scvnLotId).map((r) => ({ inputItemId: r.scvnInputItemId, lotId: r.scvnLotId, back: (0, stock_conversion_rules_1.D)(r.scvnActualQty) })),
            scrap: c.scrap.map((s) => ({
                lineNo: s.scvsLineNo,
                itemId: s.scvsItemId,
                fromInputItemId: s.scvsFromInputItemId,
                qty: (0, stock_conversion_rules_1.D)(s.scvsQty),
                rate: (0, stock_conversion_rules_1.D)(s.scvsRate),
                intoGodownId: s.scvsGodownId,
                suggested: s.scvsIsSuggested,
            })),
            slno: h.slno,
            deviceCode: h.deviceCode,
        };
    }
    async postedWork(client, h, c) {
        const doc = this.toNormal(h, c);
        const make = h.mode === 'MAKE';
        const ids = [
            ...c.items.map((i) => i.scviItemId),
            ...c.uses.map((u) => u.scvuInputItemId),
            ...c.inputs.map((r) => r.scvnInputItemId),
            ...c.scrap.map((s) => s.scvsItemId),
        ];
        const facts = await this.gateway.items(client, ids);
        const lots = await this.gateway.lots(client, [...c.items.map((i) => i.scviLotId), ...c.inputs.map((r) => r.scvnLotId)].filter((x) => !!x));
        const names = await this.gateway.names(client, {
            godowns: [h.toGodownId, h.fromGodownId ?? '', ...c.inputs.map((r) => r.scvnGodownId), ...c.scrap.map((s) => s.scvsGodownId)],
        });
        const out = h.outSvhId ? await this.gateway.ledgerSplits(client, h.outSvhId, h.accYear) : [];
        const taxes = await (0, item_tax_rate_helper_1.resolveItemTaxRates)(client, c.items.map((i) => i.scviItemId), new Date(`${h.docDate}T00:00:00Z`));
        const prices = await this.gateway.priceLines(client, { companyId: h.companyId, branchId: h.branchId }, c.items.map((i) => i.scviItemId));
        const uses = c.uses.map((u, k) => {
            const outLine = u.scvuOutLineNo ?? k + 1;
            const rows = out.filter((r) => r.lineNo === outLine);
            return {
                index: outLine - 1,
                lineNo: u.scvuItemLineNo,
                recipeLineNo: u.scvuRecipeLineNo,
                choiceNo: u.scvuChoiceNo,
                inputItemId: u.scvuInputItemId,
                per1: (0, stock_conversion_rules_1.D)(u.scvuQtyPer1),
                lossPct: (0, stock_conversion_rules_1.D)(u.scvuLossPct),
                needed: (0, stock_conversion_rules_1.D)(u.scvuNeededQty),
                used: (0, stock_conversion_rules_1.D)(u.scvuUsedQty),
                splits: rows.map((r) => ({ lotId: r.lotId ?? '', batchNo: r.batchNo, expiryDate: r.expiryDate, qty: r.qty, rateWot: r.rateWot })),
                outValue: (0, stock_conversion_rules_1.sum)(rows.map((r) => r.valueWot)),
                value: (0, stock_conversion_rules_1.D)(u.scvuValue),
                scrapValue: (0, stock_conversion_rules_1.D)(u.scvuScrapValue),
                writtenOff: (0, stock_conversion_rules_1.D)(u.scvuWrittenOffValue),
            };
        });
        const lines = c.items.map((i) => {
            const own = uses.filter((u) => u.lineNo === i.scviLineNo);
            const fact = facts.get(i.scviItemId) ?? null;
            const capTake = own.flatMap((u) => u.splits).reduce((best, t) => (t.expiryDate && (!best || t.expiryDate < best.expiryDate) ? t : best), null);
            const capUse = capTake ? own.find((u) => u.splits.includes(capTake)) : undefined;
            const pl = prices.get(i.scviItemId);
            const lot = i.scviLotId ? (lots.get(i.scviLotId) ?? null) : null;
            return {
                lineNo: i.scviLineNo,
                lineId: i.scviId,
                itemId: i.scviItemId,
                fact,
                qty: (0, stock_conversion_rules_1.D)(i.scviQty),
                uses: own,
                choices: [],
                batchNo: i.scviBatchNo ?? lot?.batchNo ?? null,
                typedExpiry: day(i.scviExpiryDate),
                expirySuggested: day(i.scviExpiryDate),
                expiryCap: capTake ? { ...capTake, itemName: facts.get(capUse?.inputItemId ?? '')?.itemName ?? '' } : null,
                expiry: day(i.scviExpiryDate) ?? lot?.expiryDate ?? null,
                packingRate: (0, stock_conversion_rules_1.D)(i.scviPackingRate),
                fromInputs: (0, stock_conversion_rules_1.sum)(own.map((u) => u.value)),
                packingValue: make ? (0, stock_conversion_rules_1.D)(i.scviValue).minus((0, stock_conversion_rules_1.sum)(own.map((u) => u.value))) : stock_conversion_rules_1.ZERO,
                value: (0, stock_conversion_rules_1.D)(i.scviValue),
                costRate: (0, stock_conversion_rules_1.D)(i.scviCostRate),
                taxPerc: taxes.get(i.scviItemId)?.taxPerc ?? 0,
                mrp: pl?.mrp ?? null,
                price: pl && pl.prices[1].greaterThan(0) ? pl.prices[1] : null,
                newMrp: i.scviNewMrp ? (0, stock_conversion_rules_1.D)(i.scviNewMrp) : null,
                newPrice: i.scviNewPrice ? (0, stock_conversion_rules_1.D)(i.scviNewPrice) : null,
                onShelf: stock_conversion_rules_1.ZERO,
                shelfMin: null,
                stickers: i.scviStickers,
                lotId: i.scviLotId,
                src: i.scviSrcConversionId
                    ? { scvId: i.scviSrcConversionId, accYear: (i.scviSrcAccYear ?? '').trim(), refno: '', docDate: '', outSvhId: null, lineId: '', lineNo: 0, qty: stock_conversion_rules_1.ZERO, costRate: stock_conversion_rules_1.ZERO }
                    : null,
                inStock: stock_conversion_rules_1.ZERO,
                lot,
                problem: null,
            };
        });
        for (const line of lines) {
            if (line.src) {
                const [s] = await client.$queryRaw `
          SELECT scv_refno AS "refno", scv_doc_date::text AS "docDate" FROM stock.stock_conversion
           WHERE scv_id = ${line.src.scvId}::uuid AND scv_acc_year = ${line.src.accYear}::bpchar`;
                if (s) {
                    line.src.refno = s.refno;
                    line.src.docDate = s.docDate;
                }
            }
        }
        const inputs = make
            ? c.inputs.map((r) => {
                const own = uses.filter((u) => u.inputItemId === r.scvnInputItemId);
                const loss = (0, stock_conversion_rules_1.lossCheck)({ inputItemId: r.scvnInputItemId, actual: r.scvnActualQty ? (0, stock_conversion_rules_1.D)(r.scvnActualQty) : null, sameScrap: (0, stock_conversion_rules_1.D)(r.scvnSameScrapQty), uses: own });
                const value = (0, stock_conversion_rules_1.D)(r.scvnValue);
                const wo = (0, stock_conversion_rules_1.D)(r.scvnWrittenOffValue);
                const scrapValue = (0, stock_conversion_rules_1.D)(r.scvnScrapValue);
                const needed = (0, stock_conversion_rules_1.sum)(own.map((u) => u.needed));
                const into = value.minus(wo).minus(scrapValue);
                return {
                    rowNo: r.scvnRowNo,
                    inputItemId: r.scvnInputItemId,
                    fact: facts.get(r.scvnInputItemId) ?? null,
                    godownId: r.scvnGodownId,
                    fromRule: 'STORED',
                    uses: own,
                    actualTyped: r.scvnActualQty ? (0, stock_conversion_rules_1.D)(r.scvnActualQty) : null,
                    count: r.scvnCount,
                    perCount: r.scvnQtyPerCount ? (0, stock_conversion_rules_1.D)(r.scvnQtyPerCount) : null,
                    sameScrap: (0, stock_conversion_rules_1.D)(r.scvnSameScrapQty),
                    loss: { ...loss, excessQty: (0, stock_conversion_rules_1.D)(r.scvnWrittenOffQty) },
                    inStock: stock_conversion_rules_1.ZERO,
                    allowsNegative: true,
                    short: false,
                    shortBy: stock_conversion_rules_1.ZERO,
                    canMake: null,
                    canMakeLine: null,
                    outValue: value,
                    cost: {
                        writtenOffValue: wo,
                        scrapValue,
                        intoItems: into,
                        useValues: own.map((u) => u.value),
                        useScrap: own.map((u) => u.scrapValue),
                        useWrittenOff: own.map((u) => u.writtenOff),
                        perUnitMade: needed.greaterThan(0) ? into.dividedBy(needed).toDecimalPlaces(6) : stock_conversion_rules_1.ZERO,
                        costRate: (0, stock_conversion_rules_1.D)(r.scvnCostRate),
                    },
                    problem: null,
                };
            })
            : [];
        const backs = make
            ? []
            : c.inputs.map((r) => ({
                rowNo: r.scvnRowNo,
                inputItemId: r.scvnInputItemId,
                fact: facts.get(r.scvnInputItemId) ?? null,
                lotId: r.scvnLotId ?? '',
                lot: r.scvnLotId ? (lots.get(r.scvnLotId) ?? null) : null,
                per1: null,
                backDefault: (0, stock_conversion_rules_1.D)(r.scvnNeededQty),
                back: (0, stock_conversion_rules_1.D)(r.scvnActualQty),
                rateWot: (0, stock_conversion_rules_1.D)(r.scvnCostRate),
                value: (0, stock_conversion_rules_1.D)(r.scvnValue),
                bucket: r.scvnBucket === 'EXPIRED' ? 'EXPIRED' : 'SALEABLE',
                godownId: r.scvnGodownId,
                fromItemIds: [],
                problem: null,
            }));
        const scrap = c.scrap.map((s) => ({
            lineNo: s.scvsLineNo,
            itemId: s.scvsItemId,
            fact: facts.get(s.scvsItemId) ?? null,
            fromInputItemId: s.scvsFromInputItemId,
            sameMaterial: s.scvsSameMaterial,
            qty: (0, stock_conversion_rules_1.D)(s.scvsQty),
            rate: (0, stock_conversion_rules_1.D)(s.scvsRate),
            value: (0, stock_conversion_rules_1.D)(s.scvsValue),
            godownId: s.scvsGodownId,
            suggested: s.scvsIsSuggested,
            lotId: s.scvsLotId,
        }));
        const title = make ? (lines.length > 0 && lines.every((l) => l.fact?.isPackOfInput) ? 'REPACK' : 'MAKE') : 'BREAK';
        return {
            doc,
            title,
            lines,
            inputs,
            backs,
            scrap,
            outValue: make ? (0, stock_conversion_rules_1.D)(h.inputValue) : (0, stock_conversion_rules_1.D)(h.madeValue),
            packingValue: (0, stock_conversion_rules_1.D)(h.packingValue),
            scrapValue: (0, stock_conversion_rules_1.D)(h.scrapValue),
            writtenOff: (0, stock_conversion_rules_1.D)(h.writtenOffValue),
            backValue: make ? stock_conversion_rules_1.ZERO : (0, stock_conversion_rules_1.D)(h.inputValue),
            madeQty: (0, stock_conversion_rules_1.D)(h.madeQty),
            madeValue: (0, stock_conversion_rules_1.D)(h.madeValue),
            belowCostPolicy: 'allow',
            breakScaled: false,
            problems: [],
            names: {
                godown: new Map([...names.godown].map(([k, v]) => [k, v.name])),
                item: new Map([...facts].map(([k, v]) => [k, v.itemName])),
            },
        };
    }
    async writeChildren(tx, work, h, actor, posted) {
        const key = { conv: h.scvId, year: h.accYear };
        await tx.stockConversionItem.deleteMany({ where: { scviConversionId: key.conv, scviAccYear: key.year } });
        await tx.stockConversionUse.deleteMany({ where: { scvuConversionId: key.conv, scvuAccYear: key.year } });
        await tx.stockConversionInput.deleteMany({ where: { scvnConversionId: key.conv, scvnAccYear: key.year } });
        await tx.stockConversionScrap.deleteMany({ where: { scvsConversionId: key.conv, scvsAccYear: key.year } });
        const base = { company: h.companyId, branch: h.branchId };
        const make = work.doc.mode === 'MAKE';
        if (work.lines.length) {
            await tx.stockConversionItem.createMany({
                data: work.lines.map((l) => ({
                    scviAccYear: key.year,
                    scviConversionId: key.conv,
                    scviCompanyId: base.company,
                    scviBranchId: base.branch,
                    scviLineNo: l.lineNo,
                    scviItemId: l.itemId,
                    scviUomId: l.fact?.baseUomId,
                    scviQty: l.qty,
                    scviGodownId: make ? work.doc.toGodownId : work.doc.fromGodownId,
                    scviLotId: make ? (posted?.lineLots.get(l.lineNo) ?? null) : l.lotId,
                    scviBatchNo: make ? (posted ? posted.batchOf(l.lineNo) : l.batchNo) : l.batchNo,
                    scviMfgDate: make ? dateOf(work.doc.docDate) : null,
                    scviExpiryDate: make ? dateOf(posted ? l.expiry : l.typedExpiry) : dateOf(l.expiry),
                    scviPackingRate: make ? l.packingRate : stock_conversion_rules_1.ZERO,
                    scviNewMrp: l.newMrp,
                    scviNewPrice: l.newPrice,
                    scviOldPrices: posted?.oldPrices.get(l.lineNo) ?? client_1.Prisma.DbNull,
                    scviStickers: make ? l.stickers : 0,
                    scviSrcConversionId: l.src?.scvId ?? null,
                    scviSrcAccYear: l.src?.accYear ?? null,
                    scviCostRate: l.costRate,
                    scviValue: l.value,
                    scviCreatedBy: actor,
                })),
            });
        }
        if (make) {
            const uses = work.lines.flatMap((l) => l.uses);
            if (uses.length) {
                await tx.stockConversionUse.createMany({
                    data: uses.map((u) => ({
                        scvuAccYear: key.year,
                        scvuConversionId: key.conv,
                        scvuCompanyId: base.company,
                        scvuBranchId: base.branch,
                        scvuItemLineNo: u.lineNo,
                        scvuRecipeLineNo: u.recipeLineNo,
                        scvuChoiceNo: u.choiceNo,
                        scvuInputItemId: u.inputItemId,
                        scvuQtyPer1: u.per1,
                        scvuLossPct: u.lossPct,
                        scvuNeededQty: u.needed,
                        scvuUsedQty: u.used,
                        scvuValue: nonNeg(u.value),
                        scvuScrapValue: nonNeg(u.scrapValue),
                        scvuWrittenOffValue: posted ? nonNeg(u.writtenOff) : stock_conversion_rules_1.ZERO,
                        scvuOutLineNo: u.index + 1,
                        scvuCreatedBy: actor,
                    })),
                });
            }
            if (work.inputs.length) {
                await tx.stockConversionInput.createMany({
                    data: work.inputs.map((r) => ({
                        scvnAccYear: key.year,
                        scvnConversionId: key.conv,
                        scvnCompanyId: base.company,
                        scvnBranchId: base.branch,
                        scvnRowNo: r.rowNo,
                        scvnInputItemId: r.inputItemId,
                        scvnUomId: r.fact?.baseUomId,
                        scvnGodownId: r.godownId,
                        scvnNeededQty: r.loss.needed,
                        scvnActualQty: r.actualTyped,
                        scvnCount: r.count,
                        scvnQtyPerCount: r.count === null ? null : r.perCount,
                        scvnSameScrapQty: r.sameScrap,
                        scvnLossQty: r.loss.lossQty,
                        scvnAllowedQty: r.loss.allowedQty,
                        scvnWrittenOffQty: posted ? r.loss.excessQty : stock_conversion_rules_1.ZERO,
                        scvnLotId: posted ? (r.uses.flatMap((u) => u.splits).find((s) => s.lotId)?.lotId ?? null) : null,
                        scvnBucket: 'SALEABLE',
                        scvnCostRate: r.cost.costRate,
                        scvnValue: r.outValue,
                        scvnWrittenOffValue: posted ? r.cost.writtenOffValue : stock_conversion_rules_1.ZERO,
                        scvnScrapValue: r.cost.scrapValue,
                        scvnCreatedBy: actor,
                    })),
                });
            }
        }
        else if (work.backs.length) {
            await tx.stockConversionInput.createMany({
                data: work.backs.map((b) => ({
                    scvnAccYear: key.year,
                    scvnConversionId: key.conv,
                    scvnCompanyId: base.company,
                    scvnBranchId: base.branch,
                    scvnRowNo: b.rowNo,
                    scvnInputItemId: b.inputItemId,
                    scvnUomId: b.fact?.baseUomId,
                    scvnGodownId: b.godownId,
                    scvnNeededQty: b.backDefault,
                    scvnActualQty: b.back,
                    scvnLotId: b.lotId,
                    scvnBucket: b.bucket,
                    scvnCostRate: b.rateWot,
                    scvnValue: b.value,
                    scvnCreatedBy: actor,
                })),
            });
        }
        if (work.scrap.length) {
            await tx.stockConversionScrap.createMany({
                data: work.scrap.map((s) => ({
                    scvsAccYear: key.year,
                    scvsConversionId: key.conv,
                    scvsCompanyId: base.company,
                    scvsBranchId: base.branch,
                    scvsLineNo: s.lineNo,
                    scvsItemId: s.itemId,
                    scvsUomId: s.fact?.baseUomId,
                    scvsFromInputItemId: s.fromInputItemId,
                    scvsSameMaterial: s.sameMaterial,
                    scvsQty: s.qty,
                    scvsRate: s.rate,
                    scvsValue: s.value,
                    scvsGodownId: s.godownId,
                    scvsLotId: posted?.scrapLots.get(s.lineNo) ?? null,
                    scvsIsSuggested: s.suggested,
                    scvsCreatedBy: actor,
                })),
            });
        }
    }
    totals(work) {
        const make = work.doc.mode === 'MAKE';
        return {
            scvLineCount: work.lines.length,
            scvMadeQty: work.madeQty,
            scvInputValue: nonNeg(make ? work.outValue : work.backValue),
            scvPackingValue: work.packingValue,
            scvScrapValue: nonNeg(work.scrapValue),
            scvWrittenOffValue: nonNeg(work.writtenOff),
            scvMadeValue: nonNeg(work.madeValue),
        };
    }
};
exports.StockConversionStore = StockConversionStore;
exports.StockConversionStore = StockConversionStore = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [stock_conversion_gateway_1.StockConversionGateway])
], StockConversionStore);
const nonNeg = (v) => (v.lessThan(0) ? stock_conversion_rules_1.ZERO : v);
//# sourceMappingURL=stock-conversion.store.js.map