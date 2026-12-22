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
exports.PurchasePriceStepService = void 0;
exports.newestLater = newestLater;
exports.sourceWords = sourceWords;
exports.laterMatch = laterMatch;
exports.changeOf = changeOf;
exports.istIso = istIso;
exports.businessTimeOf = businessTimeOf;
exports.whenText = whenText;
exports.insertOrYield = insertOrYield;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const txn_status_log_helper_1 = require("../../../common/txn-status-log/txn-status-log.helper");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const rights_1 = require("../../../common/posting/rights");
const price_master_writer_service_1 = require("../../Inventory/item-price-log/price-master-writer.service");
const price_change_log_types_1 = require("../../Inventory/item-price-log/types/price-change-log.types");
const stock_error_codes_1 = require("../types/stock-error-codes");
const price_bucket_gateway_1 = require("./price-bucket.gateway");
const selling_price_scope_helper_1 = require("./selling-price-scope.helper");
const selling_price_bulk_service_1 = require("./selling-price-bulk.service");
const purchase_price_step_gateway_1 = require("./purchase-price-step.gateway");
const purchase_invoice_cost_1 = require("../../purchase/invoice/purchase-invoice-cost");
const purchase_price_rows_rules_1 = require("./purchase-price-rows.rules");
const purchase_price_step_rules_1 = require("./purchase-price-step.rules");
const selling_price_bulk_types_1 = require("./types/selling-price-bulk.types");
const D = (v) => new client_1.Prisma.Decimal(v ?? 0);
const ZERO = D(0);
const n2 = (v) => v.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP).toNumber();
const n6 = (v) => v.toDecimalPlaces(6, client_1.Prisma.Decimal.ROUND_HALF_UP).toNumber();
const LEVELS = [1, 2, 3, 4];
const n3 = (v) => v.toDecimalPlaces(3, client_1.Prisma.Decimal.ROUND_HALF_UP).toNumber();
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
let PurchasePriceStepService = class PurchasePriceStepService {
    prisma;
    requestContext;
    auditLogService;
    bulk;
    priceGateway;
    gateway;
    writer;
    constructor(prisma, requestContext, auditLogService, bulk, priceGateway, gateway, writer) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.auditLogService = auditLogService;
        this.bulk = bulk;
        this.priceGateway = priceGateway;
        this.gateway = gateway;
        this.writer = writer;
    }
    async resolveTargets(client, bill, lines, opts) {
        const itemIds = [...new Set(lines.map((line) => line.itemId))];
        const rows = await this.bulk.linesOfItems(client, {
            companyId: bill.companyId,
            branchId: bill.branchId,
            itemIds,
            withSpread: opts.withSpread,
        });
        const rowsOf = new Map();
        for (const row of rows) {
            rowsOf.set(row.itemId, [...(rowsOf.get(row.itemId) ?? []), row]);
        }
        const groups = [];
        const groupAt = new Map();
        const portions = new Map();
        for (const line of lines) {
            const itemRows = rowsOf.get(line.itemId) ?? [];
            const trackMrp = itemRows[0]?.trackMrp ?? false;
            const trackSalePrice = itemRows[0]?.trackSalePrice ?? false;
            const gstPerc = D(itemRows[0]?.taxPerc ?? 0);
            for (const portion of line.portions) {
                const mrp = trackMrp && portion.mrp !== null && portion.mrp.greaterThan(0) ? portion.mrp : null;
                const salePrice = trackSalePrice && portion.salePrice !== null && portion.salePrice.greaterThan(0) ? portion.salePrice : null;
                const id = [line.itemId, line.uomId, mrp?.toFixed(6) ?? '', salePrice?.toFixed(6) ?? ''].join('|');
                let group = groupAt.get(id);
                if (!group) {
                    group = {
                        id,
                        itemId: line.itemId,
                        itemName: line.itemName,
                        uomId: line.uomId,
                        unitName: line.unitName,
                        factor: line.factor,
                        mrp,
                        salePrice,
                        lines: [],
                        qty: ZERO,
                        freeQty: ZERO,
                        rate: line.rate,
                        sells: [null, null, null, null],
                        minPrice: null,
                        billMrp: null,
                        gstPerc,
                        trackMrp,
                        trackSalePrice,
                        landedWot: ZERO,
                        cost: ZERO,
                        costWot: ZERO,
                        priceRows: null,
                        priceRowsLine: null,
                    };
                    groupAt.set(id, group);
                    groups.push(group);
                }
                if (!group.lines.includes(line)) {
                    group.lines.push(line);
                    group.qty = group.qty.plus(line.billedQty);
                    group.freeQty = group.freeQty.plus(line.freeQty);
                    if (line.sells.some((sell) => sell !== null && sell.greaterThan(0))) {
                        group.sells = [...line.sells];
                    }
                    if (line.minPrice !== null) {
                        group.minPrice = line.minPrice;
                    }
                    if (line.mrp !== null && line.mrp.greaterThan(0)) {
                        group.billMrp = line.mrp;
                    }
                    const held = (0, purchase_price_rows_rules_1.priceRowsOf)(line.priceRows);
                    if (held) {
                        const ownMrp = trackMrp && line.mrp !== null && line.mrp.greaterThan(0) ? line.mrp : null;
                        const ownSp = trackSalePrice && line.sells[0] !== null && line.sells[0].greaterThan(0) ? line.sells[0] : null;
                        if (line.portions.length === 1 || ((0, purchase_price_step_rules_1.sameKey)(mrp, ownMrp) && (0, purchase_price_step_rules_1.sameKey)(salePrice, ownSp))) {
                            group.priceRows = held;
                            group.priceRowsLine = line.lineNo;
                        }
                    }
                }
                portions.set(id, [...(portions.get(id) ?? []), { landedCostWot: line.landedCostWot, baseQty: portion.baseQty }]);
            }
        }
        for (const group of groups) {
            group.landedWot = (0, purchase_price_step_rules_1.weightedLandedWot)(portions.get(group.id) ?? []);
            const pair = (0, purchase_price_step_rules_1.billCost)(group.landedWot, group.factor, group.gstPerc);
            group.cost = pair.cost;
            group.costWot = pair.costWot;
        }
        const isLine = (row) => !!row && row.lineKind !== 'NO_PRICE' && row.bucketId !== null;
        const scopeOf = (row) => row === null ? 'NONE' : row.priceScope === 'BRANCH' ? 'OWN' : 'ALL';
        const targets = [];
        const taken = new Set();
        const idOf = (itemId, uomId, mrp, sp) => [itemId, uomId, mrp?.toFixed(4) ?? '', sp?.toFixed(4) ?? ''].join('|');
        for (const group of groups) {
            taken.add(idOf(group.itemId, group.uomId, group.mrp, group.salePrice));
        }
        const itemOrder = [...new Set(groups.map((group) => group.itemId))];
        for (const itemId of itemOrder) {
            const itemRows = rowsOf.get(itemId) ?? [];
            const headlineOf = (uomId) => itemRows.find((row) => row.uomId === uomId && row.mrp === null && row.salePrice === null && isLine(row)) ?? null;
            for (const group of groups.filter((g) => g.itemId === itemId)) {
                const found = itemRows.find((row) => row.uomId === group.uomId &&
                    (0, purchase_price_step_rules_1.sameKey)(row.mrp === null ? null : D(row.mrp), group.mrp) &&
                    (0, purchase_price_step_rules_1.sameKey)(row.salePrice === null ? null : D(row.salePrice), group.salePrice));
                const startFrom = headlineOf(group.uomId);
                let bought = isLine(found) ? found : null;
                let kind = 'BOUGHT';
                if (!bought) {
                    kind = 'NO_PRICE';
                    const base = found ?? startFrom ?? itemRows.find((row) => row.uomId === group.uomId) ?? null;
                    if (!base) {
                        continue;
                    }
                    bought = {
                        ...base,
                        lineKind: 'NO_PRICE',
                        mrp: group.mrp === null ? null : group.mrp.toNumber(),
                        salePrice: group.salePrice === null ? null : group.salePrice.toNumber(),
                        lineCost: null,
                        lineCostWot: null,
                        branchId: null,
                        branchName: null,
                        levels: base.levels.map((level) => ({ ...level, storedMarkupPerc: null })),
                    };
                }
                const target = kind === 'NO_PRICE' ? 'NONE' : scopeOf(bought);
                targets.push({
                    kind,
                    group,
                    row: bought,
                    startFrom,
                    unitFactor: group.factor,
                    mrp: group.mrp,
                    salePrice: group.salePrice,
                    cost: group.cost,
                    costWot: group.costWot,
                    target,
                    scope: (0, purchase_price_step_rules_1.purchaseTargetScope)(opts.isHq, target),
                    chainFrom: null,
                    later: null,
                });
                const otherUnits = [...new Map(itemRows.filter((row) => row.uomId !== group.uomId).map((row) => [row.uomId, row])).values()]
                    .sort((a, b) => a.unitSlNo - b.unitSlNo);
                for (const unit of otherUnits) {
                    const fu = D(unit.unitFactor > 0 ? unit.unitFactor : 1);
                    const mrp = group.mrp === null ? null : (0, purchase_price_step_rules_1.chainKey)(group.mrp, group.factor, fu);
                    const sp = group.salePrice === null ? null : (0, purchase_price_step_rules_1.chainKey)(group.salePrice, group.factor, fu);
                    const id = idOf(itemId, unit.uomId, mrp, sp);
                    if (taken.has(id)) {
                        continue;
                    }
                    const line = itemRows.find((row) => row.uomId === unit.uomId &&
                        isLine(row) &&
                        (0, purchase_price_step_rules_1.sameKey)(row.mrp === null ? null : D(row.mrp), mrp) &&
                        (0, purchase_price_step_rules_1.sameKey)(row.salePrice === null ? null : D(row.salePrice), sp));
                    if (!line) {
                        continue;
                    }
                    taken.add(id);
                    const pair = (0, purchase_price_step_rules_1.chainCost)({ cost: group.cost, costWot: group.costWot }, group.factor, fu);
                    const smaller = fu.lessThan(group.factor);
                    const chainTarget = scopeOf(line);
                    targets.push({
                        kind: 'CHAIN',
                        group,
                        row: line,
                        startFrom: headlineOf(unit.uomId),
                        unitFactor: fu,
                        mrp,
                        salePrice: sp,
                        cost: pair.cost,
                        costWot: pair.costWot,
                        target: chainTarget,
                        scope: (0, purchase_price_step_rules_1.purchaseTargetScope)(opts.isHq, chainTarget),
                        chainFrom: {
                            uomId: group.uomId,
                            unitName: group.unitName,
                            factor: (smaller ? group.factor.dividedBy(fu) : fu.dividedBy(group.factor)).toDecimalPlaces(6).toNumber(),
                            way: smaller ? 'SMALLER' : 'BIGGER',
                        },
                        later: null,
                    });
                }
            }
        }
        return { targets, groups, rows };
    }
    async applyLater(client, bill, targets) {
        const later = await this.gateway.laterLines(client, {
            companyId: bill.companyId,
            piId: bill.piId,
            docDate: bill.docDate,
            docDatetime: bill.docDatetime,
            itemIds: [...new Set(targets.map((t) => t.group.itemId))],
        });
        for (const target of targets) {
            const match = laterMatch(later, {
                itemId: target.group.itemId,
                trackMrp: target.group.trackMrp,
                trackSalePrice: target.group.trackSalePrice,
                mrp: target.mrp,
                salePrice: target.salePrice,
                factor: target.unitFactor,
                branchId: target.scope.laterScope === 'BRANCH' ? bill.branchId : null,
            });
            target.later = match
                ? {
                    ...match,
                    cost: (0, purchase_price_step_rules_1.withTax)(match.landedCostWot.times(target.unitFactor), target.group.gstPerc).toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP),
                }
                : null;
        }
    }
    currentLevels(row) {
        return LEVELS.map((level) => {
            const found = row.levels.find((entry) => entry.level === level);
            return {
                level,
                price: D(found?.price ?? 0),
                storedMarkup: found && found.storedMarkupPerc !== null && found.storedMarkupPerc !== undefined
                    ? D(found.storedMarkupPerc)
                    : null,
            };
        });
    }
    propose(target, defaultLevel) {
        const row = target.row;
        const current = this.currentLevels(row);
        if (target.kind === 'NO_PRICE') {
            return {
                levels: current.map((level) => {
                    const typed = target.group.sells[level.level - 1];
                    return typed !== null && typed.greaterThan(0)
                        ? { level: level.level, price: typed, from: 'BILL', keptPercent: null, why: null }
                        : { level: level.level, price: level.price, from: 'KEPT', keptPercent: null, why: 'no price line yet' };
                }),
                minPrice: target.group.minPrice,
                maxPrice: null,
            };
        }
        const bought = target.kind === 'BOUGHT';
        const levels = (0, purchase_price_step_rules_1.proposeLevels)({
            levels: current,
            profitType: row.profitType,
            roundOff: D(row.roundOff ?? 0),
            gstPerc: target.group.gstPerc,
            oldCost: row.lineCost === null ? null : D(row.lineCost),
            newCost: target.cost,
            newCostWot: target.costWot,
            billPrices: bought ? target.group.sells : undefined,
            lockedLevel: row.lineKind === 'SOLD_AT' ? defaultLevel : null,
        });
        const minPrice = bought && target.group.minPrice !== null && !target.group.minPrice.equals(D(row.minPrice ?? 0))
            ? target.group.minPrice
            : null;
        const maxPrice = bought &&
            row.mrp === null &&
            !row.trackMrp &&
            target.group.billMrp !== null &&
            !target.group.billMrp.equals(D(row.maxPrice ?? 0))
            ? target.group.billMrp
            : null;
        return { levels, minPrice, maxPrice };
    }
    priceRowOf(target) {
        const rows = target.group.priceRows;
        if (!rows) {
            return null;
        }
        const kind = target.kind === 'CHAIN' ? 'CHAIN' : 'BOUGHT';
        const same = rows.filter((row) => row.kind === kind && row.uomId === target.row.uomId);
        const exact = target.kind !== 'NO_PRICE' && target.row.bucketId ? same.find((row) => row.ipmId === target.row.bucketId) : undefined;
        return exact ?? same[0] ?? null;
    }
    proposeFromRow(target, held, defaultLevel) {
        const row = target.row;
        const bought = target.kind !== 'CHAIN';
        const locked = row.lineKind === 'SOLD_AT' ? defaultLevel : null;
        const levels = this.currentLevels(row).map((current) => {
            const level = held.levels.find((entry) => entry.level === current.level);
            const price = level && Number.isFinite(level.price) ? (0, purchase_price_step_rules_1.dp6)(D(level.price)) : null;
            if (price === null || current.level === locked || (price.isZero() && current.price.greaterThan(0))) {
                return {
                    level: current.level,
                    price: current.price,
                    from: 'KEPT',
                    keptPercent: null,
                    why: current.level === locked ? 'the stock sells at this level' : 'not on the bill',
                };
            }
            const typed = bought && (target.group.sells[current.level - 1]?.greaterThan(0) ?? false);
            const from = typed ? 'BILL' : price.equals(current.price) ? 'KEPT' : 'RULE';
            const markup = level?.markupPerc;
            return {
                level: current.level,
                price,
                from,
                keptPercent: markup !== null && markup !== undefined && Number.isFinite(markup) ? D(markup) : null,
                why: from === 'KEPT' ? 'as the bill shows' : null,
            };
        });
        const figure = (value) => value !== null && value !== undefined && Number.isFinite(value) ? D(value) : null;
        const minPick = bought && target.group.minPrice !== null ? target.group.minPrice : figure(held.minPrice);
        const minPrice = minPick !== null && !minPick.equals(D(row.minPrice ?? 0)) ? minPick : null;
        const plain = row.mrp === null && !row.trackMrp;
        const maxPick = bought && target.group.billMrp !== null ? target.group.billMrp : figure(held.maxPrice);
        const maxPrice = plain && maxPick !== null && maxPick.greaterThan(0) && !maxPick.equals(D(row.maxPrice ?? 0)) ? maxPick : null;
        return { levels, minPrice, maxPrice };
    }
    async itemPriceRows(client, q) {
        const bill = {
            piId: q.piId ?? NIL_UUID,
            accYear: '',
            refno: '',
            companyId: q.companyId,
            branchId: q.branchId,
            branchName: null,
            status: 'DRAFT',
            docDate: q.docDate,
            docDatetime: q.docDatetime,
            supplierInvNo: null,
            supplierName: null,
            deviceId: null,
            policy: null,
        };
        const line = {
            piiId: NIL_UUID,
            lineNo: 1,
            itemId: q.itemId,
            itemName: q.itemName,
            uomId: q.uomId,
            unitName: q.unitName,
            factor: q.factor,
            billedQty: D(1),
            freeQty: ZERO,
            rate: ZERO,
            landedCostWot: ZERO,
            mrp: q.mrp,
            sells: [q.salePrice, null, null, null],
            minPrice: null,
            result: null,
            oldPrices: null,
            priceRows: null,
            portions: [{ mrp: q.mrp, salePrice: q.salePrice, baseQty: q.factor }],
        };
        const settings = await this.gateway.stepSettings(client, q.companyId, q.branchId);
        const levels = await this.gateway.levelCatalogue(client);
        const { targets, rows } = await this.resolveTargets(client, bill, [line], { isHq: q.isHq, withSpread: false });
        await this.applyLater(client, bill, targets);
        const gstPerc = targets[0]?.group.gstPerc ?? D(rows.find((row) => row.itemId === q.itemId)?.taxPerc ?? 0);
        const tax = { gstPerc, ...((await this.cardCess(client, [q.itemId])).get(q.itemId) ?? { cessPerc: ZERO, cessQty: ZERO }) };
        return {
            gstPerc,
            tax,
            settings,
            levels,
            rows: targets.map((target) => this.itemPriceRowOf(target, tax, settings.defaultLevel)),
        };
    }
    async cardCess(client, itemIds) {
        const rates = await this.bulk.resolveItemTaxRates(client, itemIds);
        const cess = await this.gateway.cessOfTaxes(client, [...rates.values()].map((rate) => rate.taxId).filter((id) => !!id));
        const out = new Map();
        for (const [itemId, rate] of rates) {
            const found = rate.taxId ? cess.get(rate.taxId) : undefined;
            if (found) {
                out.set(itemId, found);
            }
        }
        return out;
    }
    rowCostOf(target, tax) {
        return (0, purchase_price_step_rules_1.cessFree)(tax) ? { cost: target.cost, costWot: target.costWot } : (0, purchase_price_rows_rules_1.rowCostPair)(target.costWot, tax);
    }
    itemPriceRowOf(target, gstPerc, defaultLevel) {
        const row = target.row;
        const type = (0, purchase_price_step_rules_1.cardTypeOf)(row.profitType);
        const step = D(row.roundOff ?? 0);
        const cost = row.lineCost !== null && row.lineCost > 0 ? D(row.lineCost) : null;
        const costWot = row.lineCostWot !== null && row.lineCostWot > 0 ? D(row.lineCostWot) : cost !== null ? (0, purchase_price_step_rules_1.dp6)((0, purchase_price_step_rules_1.withoutTax)(cost, gstPerc)) : null;
        const levels = LEVELS.map((level) => {
            const found = row.levels.find((entry) => entry.level === level);
            const price = D(found?.price ?? 0);
            const wot = found && found.priceWot !== null && found.priceWot !== undefined ? D(found.priceWot) : (0, purchase_price_step_rules_1.withoutTax)(price, gstPerc);
            const stored = found && found.storedMarkupPerc !== null && found.storedMarkupPerc !== undefined ? D(found.storedMarkupPerc) : null;
            const kept = (0, purchase_price_step_rules_1.cardKeptFigure)({ type, price, oldCost: cost, gstPerc, step, storedMarkup: stored });
            const earns = costWot !== null && costWot.greaterThan(0) && !price.isZero() ? wot.minus(costWot).dividedBy(costWot).times(100) : null;
            const markup = kept?.typed ? kept.figure : earns;
            return {
                level,
                price: n6(price),
                wot: n6(wot),
                markupPerc: markup === null ? null : n3(markup),
                kept: kept === null ? null : n6(kept.figure),
                typed: kept?.typed ?? false,
            };
        });
        const soldAt = row.lineKind === 'SOLD_AT';
        return {
            kind: target.kind === 'CHAIN' ? 'CHAIN' : 'BOUGHT',
            uomId: row.uomId,
            unitName: row.unitName,
            unitFactor: n6(target.unitFactor),
            ratio: target.chainFrom
                ? `${target.chainFrom.way === 'SMALLER' ? '÷' : '×'} ${(0, purchase_price_step_rules_1.ratioText)(D(target.chainFrom.factor))}`
                : null,
            ipmId: target.kind === 'NO_PRICE' ? null : row.bucketId,
            target: target.target,
            scopeLabel: target.scope.label,
            mrp: target.mrp === null ? null : n6(target.mrp),
            salePrice: target.salePrice === null ? null : n6(target.salePrice),
            profitType: row.profitType?.trim() || 'By User',
            roundOff: row.roundOff ?? 0,
            cost: cost === null ? 0 : n6(cost),
            costWot: costWot === null ? 0 : n6(costWot),
            edited: false,
            levels,
            maxPrice: row.maxPrice > 0 ? row.maxPrice : null,
            minPrice: row.minPrice > 0 ? row.minPrice : null,
            locked: {
                mrp: row.mrp !== null || row.trackMrp,
                levels: soldAt ? [defaultLevel] : [],
                reason: soldAt
                    ? `this line is the stock sold at ${(0, purchase_price_step_rules_1.money)(D(row.salePrice ?? 0))}: its default level stays`
                    : row.mrp !== null || row.trackMrp
                        ? 'the MRP is the stock key'
                        : null,
            },
            laterBill: target.later
                ? {
                    piId: target.later.piId,
                    accYear: target.later.accYear,
                    refno: target.later.refno,
                    docDate: target.later.docDate,
                    branchName: target.later.branchName,
                    cost: n2(target.later.cost),
                }
                : null,
        };
    }
    async holdPriceRows(client, q) {
        const out = new Map();
        if (!q.lines.some((line) => line.priceRows && line.priceRows.length)) {
            return out;
        }
        const bill = {
            piId: NIL_UUID,
            accYear: '',
            refno: '',
            companyId: q.companyId,
            branchId: q.branchId,
            branchName: null,
            status: 'DRAFT',
            docDate: '1900-01-01',
            docDatetime: new Date(0),
            supplierInvNo: null,
            supplierName: null,
            deviceId: null,
            policy: null,
        };
        const stepLines = q.lines.map((line, index) => ({
            piiId: `line-${index}`,
            lineNo: line.lineNo,
            itemId: line.itemId,
            itemName: line.itemName,
            uomId: line.uomId,
            unitName: line.unitName,
            factor: line.factor,
            billedQty: line.billedQty,
            freeQty: line.freeQty,
            rate: line.rate,
            landedCostWot: line.landedCostWot,
            mrp: line.mrp,
            sells: line.sells,
            minPrice: null,
            result: null,
            oldPrices: null,
            priceRows: line.priceRows,
            portions: line.portions,
        }));
        const settings = await this.gateway.stepSettings(client, q.companyId, q.branchId);
        const activeLevels = (await this.gateway.levelCatalogue(client)).filter((level) => level.active).map((level) => level.level);
        const { targets } = await this.resolveTargets(client, bill, stepLines, { isHq: q.isHq, withSpread: false });
        const cessOf = await this.cardCess(client, [...new Set(q.lines.filter((line) => line.priceRows?.length).map((line) => line.itemId))]);
        q.lines.forEach((line, index) => {
            if (!line.priceRows || !line.priceRows.length) {
                return;
            }
            const stepLine = stepLines[index];
            const mine = [...new Set(targets.filter((target) => target.group.lines.includes(stepLine)).map((target) => target.group))];
            const group = mine.find((entry) => entry.priceRowsLine !== null) ?? mine[0] ?? null;
            const groupTargets = group ? targets.filter((target) => target.group === group) : [];
            const rows = line.priceRows.map((sent) => {
                const kind = sent.kind === 'CHAIN' ? 'CHAIN' : 'BOUGHT';
                const target = groupTargets.find((t) => (t.kind === 'CHAIN' ? 'CHAIN' : 'BOUGHT') === kind && t.row.uomId === sent.uomId) ?? null;
                const clean = {
                    kind,
                    uomId: sent.uomId,
                    unitName: sent.unitName ?? target?.row.unitName ?? null,
                    ratio: sent.ratio ?? null,
                    ipmId: target && target.kind !== 'NO_PRICE' ? target.row.bucketId : null,
                    target: target ? target.target : null,
                    profitType: sent.profitType.trim(),
                    roundOff: sent.roundOff,
                    costWot: sent.costWot,
                    cost: sent.cost,
                    edited: sent.edited === true,
                    levels: sent.levels.map((level) => ({
                        level: level.level,
                        price: level.price,
                        wot: level.wot ?? null,
                        markupPerc: level.markupPerc ?? null,
                        kept: level.kept ?? null,
                        typed: level.typed === true,
                    })),
                    maxPrice: sent.maxPrice ?? null,
                    minPrice: sent.minPrice ?? null,
                };
                if (!target) {
                    return clean;
                }
                const tax = { gstPerc: target.group.gstPerc, ...(cessOf.get(line.itemId) ?? { cessPerc: ZERO, cessQty: ZERO }) };
                const pair = this.rowCostOf(target, tax);
                if ((0, purchase_price_rows_rules_1.sameRowCost)(clean, pair.costWot)) {
                    return { ...clean, cost: n6(pair.cost), costWot: n6(pair.costWot) };
                }
                return (0, purchase_price_rows_rules_1.reworkPriceRow)(clean, {
                    cost: pair.cost,
                    costWot: pair.costWot,
                    tax,
                    activeLevels,
                    lockedLevel: target.row.lineKind === 'SOLD_AT' ? settings.defaultLevel : null,
                });
            });
            out.set(line.lineNo, {
                rows,
                from: group && group.priceRowsLine !== null && group.priceRowsLine !== line.lineNo ? group.priceRowsLine : null,
            });
        });
        return out;
    }
    async purchaseLines(q) {
        await this.bulk.assertCanEditPrices();
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId(),
            menuId: price_change_log_types_1.PRICE_MENU_ID.PURCHASE_ENTRY,
            right: 'view',
            codePrefix: 'PUR',
            action: 'open a purchase invoice',
        });
        this.bulk.assertCompanyAllowed(q.companyId);
        await this.bulk.assertBranchOfCompany(q.companyId, q.branchId);
        await this.bulk.assertBranchAllowed(q.branchId);
        const db = this.prisma;
        const bill = await this.postedBill(db, q);
        const lines = await this.gateway.readLines(db, bill.piId, bill.accYear);
        const isHq = (0, selling_price_bulk_types_1.isHqUserType)(this.requestContext.getUserType());
        const { targets } = await this.resolveTargets(db, bill, lines, { isHq, withSpread: true });
        await this.applyLater(db, bill, targets);
        const settings = await this.gateway.stepSettings(db, bill.companyId, bill.branchId);
        const levelNames = new Map((await this.priceGateway.priceLevels(db)).map((l) => [l.level, l.name]));
        const [posted, reviewed] = await Promise.all([
            this.gateway.lastStep(db, bill.piId, bill.accYear, 'POSTED'),
            this.gateway.lastStep(db, bill.piId, bill.accYear, txn_status_log_helper_1.TxnStatusEvent.PRICES_REVIEWED),
        ]);
        const changes = await this.changesSince(db, bill, targets, posted);
        const items = targets.map((target, index) => ({
            ...target.row,
            lineNo: index + 1,
            fromBill: this.fromBillOf(target, settings.defaultLevel, levelNames, changes[index]),
        }));
        const count = (kind) => items.filter((row) => row.fromBill.kind === kind).length;
        return {
            bill: {
                piId: bill.piId,
                accYear: bill.accYear,
                refno: bill.refno,
                docDate: bill.docDate,
                supplierInvNo: bill.supplierInvNo,
                supplierName: bill.supplierName,
                branchId: bill.branchId,
                branchName: bill.branchName,
                postedOn: posted?.on ?? null,
                postedBy: posted?.by ?? null,
                afterPurchase: (0, purchase_price_step_rules_1.purchasePriceModeOf)(bill.policy),
                reviewedOn: reviewed?.on ?? null,
                reviewedBy: reviewed?.by ?? null,
            },
            items,
            meta: {
                items: new Set(items.map((row) => row.itemId)).size,
                lines: items.length,
                bought: count('BOUGHT'),
                chain: count('CHAIN'),
                laterBill: count('LATER_BILL'),
                noPrice: count('NO_PRICE'),
                toChange: items.filter((row) => row.fromBill.kind !== 'LATER_BILL' && !row.fromBill.sameAsNow).length,
                latestLines: items.filter((row) => row.fromBill.kind !== 'LATER_BILL').length,
            },
        };
    }
    async changesSince(client, bill, targets, posted) {
        const lined = targets.filter((target) => target.kind !== 'NO_PRICE' && target.row.bucketId);
        if (!lined.length) {
            return targets.map(() => null);
        }
        const [newer, companies] = await Promise.all([
            this.gateway.newerChanges(client, {
                companyId: bill.companyId,
                branchId: bill.branchId,
                itemIds: [...new Set(lined.map((target) => target.group.itemId))],
                after: businessTimeOf(bill.docDate, posted),
                exceptBill: bill.refno,
            }),
            this.gateway.rowCompanies(client, lined.map((target) => target.row.bucketId)),
        ]);
        return targets.map((target) => {
            if (target.kind === 'NO_PRICE' || !target.row.bucketId) {
                return null;
            }
            const changed = changeOf(newer, target, companies.get(target.row.bucketId) === null);
            return changed ? { at: istIso(changed.at), who: changed.who ?? null, source: changed.source } : null;
        });
    }
    async postedBill(client, q, opts = {}) {
        const bill = await this.gateway.readBill(client, q.piId, q.accYear, opts);
        if (!bill ||
            bill.companyId.toLowerCase() !== q.companyId.toLowerCase() ||
            bill.branchId.toLowerCase() !== q.branchId.toLowerCase()) {
            (0, module_service_utils_1.throwStockNotFound)('Bill not found', 'piId', `No purchase bill ${q.piId} (${q.accYear}) at this company and branch.`, stock_error_codes_1.StockErrorCode.PRICE_BILL_NOT_FOUND);
        }
        if (bill.status !== 'POSTED') {
            (0, module_service_utils_1.throwStockUnprocessable)('Bill not posted', [
                {
                    field: 'piId',
                    code: stock_error_codes_1.StockErrorCode.PRICE_BILL_NOT_POSTED,
                    message: `${bill.refno} is ${bill.status}, so its costs do not move any price. Post the bill first.`,
                    params: { bill: bill.refno, status: bill.status },
                },
            ]);
        }
        return bill;
    }
    billLineCost(target) {
        const group = target.group;
        const line = group.lines.find((entry) => entry.lineNo === group.priceRowsLine) ?? group.lines[group.lines.length - 1];
        const t = line?.tax ?? null;
        if (!t) {
            return { cost: target.cost, tax: 'ADDED', gstPct: null, cess: false };
        }
        if (!t.gstBill) {
            return { cost: target.costWot, tax: 'NONE', gstPct: null, cess: false };
        }
        if (t.itcClass === 'INELIGIBLE' || t.itcClass === 'BLOCKED_17_5') {
            return { cost: target.costWot, tax: 'IN_COST', gstPct: null, cess: false };
        }
        const gstPct = t.gstPct.toDecimalPlaces(2).toString();
        if (t.gstPct.equals(group.gstPerc) && !t.cessOn) {
            return { cost: target.cost, tax: 'ADDED', gstPct, cess: false };
        }
        const bought = (0, purchase_invoice_cost_1.costInclOf)(group.costWot, t.gstPct, t.cessOn ? t.cessPct : ZERO, t.cessOn ? (0, purchase_invoice_cost_1.cessShareOf)(t.cessPerUnit, line.billedQty, t.pieces) : ZERO, t.itcClass);
        const cost = group.factor.greaterThan(0) ? (0, purchase_price_step_rules_1.dp6)(bought.times(target.unitFactor).dividedBy(group.factor)) : bought;
        return { cost, tax: 'ADDED', gstPct, cess: t.cessOn };
    }
    fromBillOf(target, defaultLevel, levelNames, changedSince = null) {
        const group = target.group;
        const kind = target.later ? 'LATER_BILL' : target.kind;
        const held = this.priceRowOf(target);
        const proposal = target.later ? null : held ? this.proposeFromRow(target, held, defaultLevel) : this.propose(target, defaultLevel);
        const row = target.row;
        const sameAsNow = proposal !== null &&
            target.kind !== 'NO_PRICE' &&
            row.lineCost !== null &&
            (0, purchase_price_step_rules_1.dp6)(D(row.lineCost)).equals((0, purchase_price_step_rules_1.dp6)(target.cost)) &&
            proposal.minPrice === null &&
            proposal.maxPrice === null &&
            proposal.levels.every((level) => level.price.equals(D(row.levels.find((l) => l.level === level.level)?.price ?? 0)));
        const gst = group.gstPerc.toDecimalPlaces(2).toString();
        const shown = this.billLineCost(target);
        const billLevels = proposal?.levels.filter((level) => level.from === 'BILL').map((level) => levelNames.get(level.level) ?? `Price ${'ABCD'[level.level - 1]}`) ?? [];
        let words;
        if (kind === 'LATER_BILL' && target.later) {
            words = `later purchase ${target.later.refno} ${(0, purchase_price_step_rules_1.displayDate)(target.later.docDate).slice(0, 5)}, cost ${(0, purchase_price_step_rules_1.money)(target.later.cost)}`;
        }
        else if (kind === 'CHAIN' && target.chainFrom) {
            words =
                target.chainFrom.way === 'SMALLER'
                    ? `${target.chainFrom.unitName ?? ''} ÷ ${(0, purchase_price_step_rules_1.ratioText)(D(target.chainFrom.factor))} (the smaller unit)`
                    : `${target.chainFrom.unitName ?? ''} × ${(0, purchase_price_step_rules_1.ratioText)(D(target.chainFrom.factor))} (the bigger unit)`;
        }
        else {
            const free = group.freeQty.greaterThan(0) ? ` + ${(0, purchase_price_step_rules_1.qtyText)(group.freeQty)} free` : '';
            const at = group.mrp !== null ? ` at MRP ${(0, purchase_price_step_rules_1.money)(group.mrp)}` : group.salePrice !== null ? ` sold at ${(0, purchase_price_step_rules_1.money)(group.salePrice)}` : '';
            const wins = billLevels.length
                ? ` · the bill's ${billLevels.length === 1 ? billLevels[0] : `${billLevels.slice(0, -1).join(', ')} and ${billLevels[billLevels.length - 1]}`} ${billLevels.length === 1 ? 'wins' : 'win'}`
                : '';
            const taxWords = shown.tax === 'NONE'
                ? ' · no GST on the bill'
                : shown.tax === 'IN_COST'
                    ? ' · GST not claimable (in the cost)'
                    : ` + GST ${shown.gstPct ?? gst} %${shown.cess ? ' + cess' : ''}`;
            words = `${(0, purchase_price_step_rules_1.qtyText)(group.qty)} ${group.unitName ?? ''}${free}${at} · rate ${(0, purchase_price_step_rules_1.money)(group.rate)} · landing ${(0, purchase_price_step_rules_1.money)(group.costWot)}${taxWords}${wins}`;
        }
        return {
            kind,
            billLines: group.lines.map((line) => line.lineNo),
            qty: group.qty.toNumber(),
            freeQty: group.freeQty.toNumber(),
            unitName: group.unitName,
            rate: n2(group.rate),
            landedCostWot: n6(target.costWot),
            landedCost: n6(shown.cost),
            landedCostTax: shown.tax,
            chainFrom: target.chainFrom,
            laterBill: target.later
                ? {
                    piId: target.later.piId,
                    accYear: target.later.accYear,
                    refno: target.later.refno,
                    docDate: target.later.docDate,
                    branchName: target.later.branchName,
                    cost: n2(target.later.cost),
                }
                : null,
            proposed: proposal
                ? {
                    cost: n6(target.cost),
                    costWot: n6(target.costWot),
                    levels: proposal.levels.map((level) => ({ level: level.level, price: n6(level.price), from: level.from })),
                    minPrice: proposal.minPrice === null ? null : n6(proposal.minPrice),
                    maxPrice: proposal.maxPrice === null ? null : n6(proposal.maxPrice),
                }
                : null,
            sameAsNow,
            words,
            changedSince,
            profitType: held ? held.profitType : null,
            roundOff: held ? held.roundOff : null,
        };
    }
    async saveFromPurchase(dto) {
        const fp = dto.fromPurchase;
        await this.bulk.assertCanEditPrices();
        this.bulk.assertCompanyAllowed(dto.companyId);
        await this.bulk.assertBranchOfCompany(dto.companyId, dto.branchId);
        await this.bulk.assertBranchAllowed(dto.branchId);
        const db = this.prisma;
        const bill = await this.postedBill(db, { companyId: dto.companyId, branchId: dto.branchId, accYear: fp.accYear, piId: fp.piId });
        const lines = await this.gateway.readLines(db, bill.piId, bill.accYear);
        const actor = (0, module_service_utils_1.resolveActor)(dto.userId, this.requestContext.getUserId());
        const reason = `From purchase ${bill.refno} (${(0, purchase_price_step_rules_1.displayDate)(bill.docDate)})`;
        return this.bulk.saveBulk(dto, {
            reason,
            fromPurchase: { piId: bill.piId, accYear: bill.accYear, refno: bill.refno },
            beforePrepare: async (tx) => {
                await this.postedBill(tx, { companyId: dto.companyId, branchId: dto.branchId, accYear: bill.accYear, piId: bill.piId }, { lock: 'SHARE' });
            },
            lockFuture: true,
            ownCostOnly: (_index, row, key, cost) => isBillKey(lines, { itemId: row.itemId, mrp: key.mrp, salePrice: key.salePrice }, cost, { costed: true }),
            afterPrepare: async (tx, prepared) => {
                await this.assertLatest(tx, bill, lines, prepared);
            },
            afterWrite: async (tx, result, prepared) => {
                if (result.saved <= 0) {
                    return;
                }
                await this.moveScheduledOfSave(tx, prepared, reason);
                await (0, txn_status_log_helper_1.appendTxnStatusLog)(tx, {
                    companyId: bill.companyId,
                    branchId: bill.branchId,
                    accYear: bill.accYear,
                    srcModule: txn_status_log_helper_1.TxnStatusSrcModule.PURCHASE,
                    srcDocType: txn_status_log_helper_1.TxnStatusDocType.PURCHASE_BILL,
                    srcDocId: bill.piId,
                    srcDocRefno: bill.refno,
                    event: txn_status_log_helper_1.TxnStatusEvent.PRICES_REVIEWED,
                    fromStatus: 'POSTED',
                    toStatus: 'POSTED',
                    changedBy: actor,
                    remarks: `Change Selling Price: ${result.saved} line${result.saved === 1 ? '' : 's'} saved`,
                    deviceId: this.requestContext.getDeviceId() ?? bill.deviceId,
                });
            },
        });
    }
    async assertLatest(tx, bill, lines, prepared) {
        const mine = prepared.candidates
            .map((candidate, index) => ({ candidate, index }))
            .filter(({ candidate, index }) => isBillKey(lines, candidate, prepared.costs[index]));
        if (!mine.length) {
            return;
        }
        const later = await this.gateway.laterLines(tx, {
            companyId: bill.companyId,
            piId: bill.piId,
            docDate: bill.docDate,
            docDatetime: bill.docDatetime,
            itemIds: [...new Set(mine.map(({ candidate }) => candidate.itemId))],
        });
        const taxRates = await this.bulk.resolveItemTaxRates(tx, [...new Set(mine.map(({ candidate }) => candidate.itemId))]);
        const errors = [];
        for (const { candidate, index } of mine) {
            const cost = prepared.costs[index];
            const factor = D(cost.unitFactor ?? 1);
            const match = laterMatch(later, {
                itemId: candidate.itemId,
                trackMrp: cost.trackMrp,
                trackSalePrice: cost.trackSalePrice,
                mrp: candidate.mrp === null ? null : D(candidate.mrp),
                salePrice: candidate.salePrice === null ? null : D(candidate.salePrice),
                factor,
                branchId: prepared.resolutions[index].targetScope === 'CHAIN' ? null : bill.branchId,
            });
            if (!match) {
                continue;
            }
            const gst = D(taxRates.get(candidate.itemId)?.taxPerc ?? 0);
            const laterCost = (0, purchase_price_step_rules_1.money)((0, purchase_price_step_rules_1.withTax)(match.landedCostWot.times(factor), gst));
            const unit = candidate.unitName ?? '';
            errors.push({
                field: `rows.${candidate.lineNo}`,
                code: stock_error_codes_1.StockErrorCode.PRICE_LATER_PURCHASE,
                message: `Line ${candidate.lineNo}: ${match.refno} of ${(0, purchase_price_step_rules_1.displayDate)(match.docDate)} was posted after ${bill.refno} and set ` +
                    `${candidate.itemName} ${unit} at ${laterCost}. Load this bill's prices again.`,
                params: { bill: match.refno, date: (0, purchase_price_step_rules_1.displayDate)(match.docDate), item: candidate.itemName, unit, cost: laterCost, n: candidate.lineNo },
            });
        }
        if (errors.length) {
            (0, module_service_utils_1.throwStockConflict)('A later purchase moved these prices', errors);
        }
    }
    async afterPurchase(tx, args) {
        const bill = await this.gateway.readBill(tx, args.piId, args.accYear);
        const lines = bill ? await this.gateway.readLines(tx, args.piId, args.accYear) : [];
        const outcome = { lines: new Map(), notes: [] };
        if (!bill || args.mode === 'NONE') {
            for (const line of lines) {
                outcome.lines.set(line.piiId, { result: 'OFF', oldPrices: [] });
            }
            return outcome;
        }
        const settings = await this.gateway.stepSettings(tx, bill.companyId, bill.branchId);
        const { targets, groups } = await this.resolveTargets(tx, bill, lines, { isHq: args.isHq, withSpread: false });
        const groupResult = new Map();
        const groupEntries = new Map();
        const lineOf = (group) => group.lines[0].lineNo;
        const itemLabel = (target) => `${target.group.itemName}${target.mrp !== null ? ` MRP ${(0, purchase_price_step_rules_1.money)(target.mrp)}` : ''}`;
        const laterNote = (target) => {
            const later = target.later;
            const n = lineOf(target.group);
            outcome.notes.push({
                code: 'PUR_PRICE_LATER_BILL',
                field: `lines.${n}`,
                lineNo: n,
                message: `Line ${n}: ${later.refno} of ${(0, purchase_price_step_rules_1.displayDate)(later.docDate)} is a later purchase of ${itemLabel(target)}` +
                    `${target.kind === 'CHAIN' ? ` ${target.row.unitName ?? ''}` : ''}, so this bill did not change its cost or prices.`,
                params: { n, bill: later.refno, date: (0, purchase_price_step_rules_1.displayDate)(later.docDate), item: itemLabel(target) },
            });
        };
        const live = targets.filter((t) => t.group.landedWot.greaterThan(0));
        for (const group of groups) {
            if (!group.landedWot.greaterThan(0)) {
                groupResult.set(group.id, 'NONE');
            }
        }
        if (args.mode === 'OPEN_CHANGE_SELLING') {
            await this.applyLater(tx, bill, targets);
            for (const target of live.filter((t) => t.kind !== 'CHAIN')) {
                if (target.later) {
                    groupResult.set(target.group.id, 'LATER_BILL');
                    laterNote(target);
                }
                else {
                    groupResult.set(target.group.id, 'TO_REVIEW');
                }
            }
            if (!args.canReview && [...groupResult.values()].includes('TO_REVIEW')) {
                outcome.notes.push({
                    code: 'PUR_PRICE_TO_REVIEW',
                    field: 'header',
                    lineNo: null,
                    message: "Prices to review: this bill's costs and prices wait for a review on Change Selling Price. Open them with " +
                        'Selling prices · Ctrl+Shift+G (needs Edit on Change Selling Price).',
                });
            }
            return this.finishOutcome(outcome, lines, groups, groupResult, groupEntries);
        }
        const resolutions = new Map(live.map((t) => [t, (0, selling_price_scope_helper_1.resolveTargetScope)(t.scope.scope, t.scope.rowScope, bill.branchId)]));
        const probeOf = (t) => ({
            companyId: bill.companyId,
            branchId: resolutions.get(t).targetBranchId,
            itemId: t.group.itemId,
            uomId: t.row.uomId,
            mrp: t.mrp === null ? null : t.mrp.toNumber(),
            salePrice: t.salePrice === null ? null : t.salePrice.toNumber(),
        });
        const scheduled = await this.priceGateway.findPriceRows(tx, live.map(probeOf), undefined, { inForce: false, future: true });
        const scheduledOf = new Map(live.map((t, index) => [t, scheduled.filter((row) => row.index === index)]));
        await this.priceGateway.lockPriceKeys(tx, live.filter((t) => t.kind === 'NO_PRICE' || resolutions.get(t).expected === 'INSERT').map((t) => (0, price_bucket_gateway_1.priceKeyLockId)(probeOf(t))));
        const lineCompany = await this.gateway.lockRows(tx, [
            ...targets.filter((t) => t.kind !== 'NO_PRICE' && t.row.bucketId).map((t) => t.row.bucketId),
            ...scheduled.map((row) => row.ipmId),
        ]);
        await this.applyLater(tx, bill, targets);
        const newer = await this.gateway.newerChanges(tx, {
            companyId: bill.companyId,
            branchId: bill.branchId,
            itemIds: [...new Set(live.map((t) => t.group.itemId))],
            after: args.businessTime,
        });
        const levels = await this.priceGateway.priceLevels(tx);
        const levelNames = new Map(levels.map((level) => [level.level, level.name]));
        const activeLevels = levels.filter((level) => level.active).map((level) => level.level);
        const taxRates = await this.bulk.resolveItemTaxRates(tx, [...new Set(live.map((t) => t.group.itemId))]);
        const heldTaxIds = args.mode === 'UPDATE_PRICES'
            ? [...new Set(live.filter((t) => this.priceRowOf(t) !== null).map((t) => taxRates.get(t.group.itemId)?.taxId))].filter((id) => !!id)
            : [];
        const taxCess = heldTaxIds.length ? await this.gateway.cessOfTaxes(tx, heldTaxIds) : new Map();
        const cardTaxFor = (target) => {
            const taxId = taxRates.get(target.group.itemId)?.taxId;
            return { gstPerc: target.group.gstPerc, ...((taxId ? taxCess.get(taxId) : undefined) ?? { cessPerc: ZERO, cessQty: ZERO }) };
        };
        const origin = (target) => ({
            source: 'PURCHASE',
            menuId: price_change_log_types_1.PRICE_MENU_ID.PURCHASE_ENTRY,
            reason: `Purchase ${bill.refno} (${(0, purchase_price_step_rules_1.displayDate)(bill.docDate)})` +
                (target.scope.label === '→ this branch' ? ' → this branch' : '') +
                (target.kind === 'CHAIN' ? ` · chain from ${target.group.unitName ?? ''}` : ''),
        });
        const applied = [];
        const appliedScopes = [];
        const appliedLabels = [];
        const entryOf = new Map();
        const keptBought = new Map();
        for (const target of live) {
            const bought = target.kind !== 'CHAIN';
            const n = lineOf(target.group);
            const setBought = (result) => {
                if (bought) {
                    groupResult.set(target.group.id, result);
                }
            };
            if (target.later) {
                setBought('LATER_BILL');
                if (bought || !targets.some((t) => t.group === target.group && t.kind !== 'CHAIN' && t.later)) {
                    laterNote(target);
                }
                continue;
            }
            const boughtChange = bought ? undefined : keptBought.get(target.group.id);
            if (boughtChange) {
                this.keptChainNote(outcome, target, n, boughtChange);
                continue;
            }
            const companyLess = target.row.bucketId !== null && lineCompany.get(target.row.bucketId) === null;
            const changed = changeOf(newer, target, companyLess);
            if (changed && target.kind !== 'NO_PRICE') {
                setBought('KEPT_NEWER');
                if (bought) {
                    keptBought.set(target.group.id, changed);
                }
                this.keptNewerNote(outcome, target, n, changed);
                continue;
            }
            const held = args.mode === 'UPDATE_PRICES' ? this.priceRowOf(target) : null;
            const proposal = held ? this.proposeFromRow(target, held, settings.defaultLevel) : this.propose(target, settings.defaultLevel);
            const typedAny = target.group.sells.some((sell) => sell !== null && sell.greaterThan(0)) || held?.edited === true;
            if (target.kind === 'NO_PRICE') {
                if (args.mode !== 'UPDATE_PRICES' || !typedAny) {
                    setBought('NO_LINE');
                    this.noLineNote(outcome, target, n, settings.defaultLevel);
                    continue;
                }
            }
            const isNew = target.kind === 'NO_PRICE';
            const write = this.levelsToWrite(target, args.mode, proposal, isNew, held);
            const rowCost = held && Number.isFinite(held.cost) && held.cost > 0 && (0, purchase_price_rows_rules_1.sameRowCost)(held, target.costWot) ? (0, purchase_price_step_rules_1.dp6)(D(held.cost)) : target.cost;
            const rowDto = {
                lineNo: n,
                itemId: target.group.itemId,
                uomId: target.row.uomId,
                bucketId: isNew ? null : target.row.bucketId,
                priceScope: target.scope.rowScope,
                mrp: target.mrp === null ? null : target.mrp.toNumber(),
                salePrice: target.salePrice === null ? null : target.salePrice.toNumber(),
                levels: write.levels,
                costPrice: n6(rowCost),
                minPrice: null,
                roundOff: write.roundOff,
                profitType: write.profitType,
                maxPrice: null,
            };
            const [cost] = await this.priceGateway.loadRowCosts(tx, [{ itemId: rowDto.itemId, uomId: rowDto.uomId, mrp: rowDto.mrp, salePrice: rowDto.salePrice }], bill.companyId, bill.branchId, undefined, taxRates);
            const resolution = resolutions.get(target);
            const keyed = { costRate: n6(rowCost), costWot: n6(target.costWot) };
            const build = (withPrices) => {
                const dto = {
                    ...rowDto,
                    levels: withPrices ? write.levels : write.keepLevels,
                    roundOff: withPrices ? write.roundOff : target.row.roundOff,
                    profitType: withPrices ? write.profitType : target.row.profitType,
                    minPrice: withPrices && proposal.minPrice !== null ? proposal.minPrice.toNumber() : null,
                    maxPrice: withPrices && proposal.maxPrice !== null ? proposal.maxPrice.toNumber() : null,
                };
                const made = this.bulk.toCandidate(dto, 0, bill.companyId, args.actor, taxRates, cost, {
                    keepCost: () => keyed,
                    ownCostOnly: () => true,
                });
                return withPrices && held ? this.heldFigures(made, held, cardTaxFor(target)) : made;
            };
            let candidate = build(args.mode === 'UPDATE_PRICES');
            let result = args.mode === 'UPDATE_PRICES' ? 'UPDATED' : 'COST_ONLY';
            const said = new Set();
            if (args.mode === 'UPDATE_PRICES') {
                const changedLevels = proposal.levels.filter((level) => level.from !== 'KEPT' && !level.price.equals(this.currentLevels(target.row)[level.level - 1].price));
                const judged = {
                    ...candidate,
                    levels: candidate.levels.filter((level) => changedLevels.some((c) => c.level === level.level)),
                };
                const problems = this.priceGateway.validateRows([judged], [cost.minPrice], { activeLevels, levelNames });
                const typedMrp = proposal.maxPrice ?? (target.row.maxPrice > 0 ? D(target.row.maxPrice) : null);
                const plainHeadline = candidate.mrp === null && candidate.salePrice === null && !target.group.trackMrp && !target.row.trackMrp;
                const u1 = !settings.skipMrp && plainHeadline && typedMrp !== null && typedMrp.greaterThan(0)
                    ? judged.levels.filter((level) => activeLevels.includes(level.level) &&
                        D(level.price).greaterThan(typedMrp) &&
                        !problems.some((p) => p.level === level.level))
                    : [];
                const blocking = [
                    ...problems.filter((p) => p.verdict !== 'BELOW_COST' || settings.belowCost !== 'allow'),
                ];
                if (blocking.length || u1.length) {
                    const refused = {
                        problems: blocking,
                        judged,
                        minPrice: judged.minPrice ?? cost.minPrice,
                        aboveTyped: u1.map((l) => ({ level: l.level, price: l.price })),
                        typedMrp,
                    };
                    if (isNew) {
                        setBought('NO_LINE');
                        this.notWrittenNotes(outcome, target, n, refused, levelNames, true);
                        continue;
                    }
                    this.notWrittenNotes(outcome, target, n, refused, levelNames, false);
                    [...blocking.map((p) => p.level ?? 0), ...u1.map((l) => l.level)].forEach((level) => said.add(level));
                    candidate = build(false);
                    result = 'COST_ONLY';
                }
                else {
                    for (const p of problems.filter((p) => p.verdict === 'BELOW_COST')) {
                        said.add(p.level ?? 0);
                        this.belowNewCostNote(outcome, target, n, p.level ?? 1, D(p.cost ?? 0), D(judged.levels.find((l) => l.level === p.level)?.price ?? 0), levelNames);
                    }
                }
            }
            if (!isNew && this.sameAsLine(target, candidate, result === 'UPDATED' ? held : null)) {
                setBought('NONE');
                continue;
            }
            const existing = await this.priceGateway.findBucketRowForUpdate(tx, candidate, resolution);
            if (!existing && !isNew) {
                candidate = { ...candidate, minPrice: candidate.minPrice ?? (target.row.minPrice > 0 ? target.row.minPrice : null) };
            }
            const before = existing ? (await this.gateway.rowFigures(tx, [existing.ipmId])).get(existing.ipmId) ?? null : null;
            const writeIt = () => this.bulk.applyBucketPrice(tx, candidate, resolution, undefined, origin(target));
            const done = existing ? await writeIt() : await insertOrYield(tx, writeIt);
            if (!done) {
                setBought('KEPT_NEWER');
                const [winner] = await this.priceGateway.findPriceRows(tx, [probeOf(target)], undefined);
                const last = winner ? await this.gateway.lastChange(tx, winner.ipmId) : null;
                this.keptNewerNote(outcome, target, n, last);
                continue;
            }
            applied.push(done);
            appliedScopes.push(resolution.targetScope);
            const label = `${target.scope.label}${target.kind === 'CHAIN' ? `, chain from ${target.group.unitName ?? ''}` : ''}`;
            appliedLabels.push(label);
            const entry = {
                ipmId: done.ipmId,
                kind: target.kind === 'CHAIN' ? 'CHAIN' : 'BOUGHT',
                action: done.before ? 'UPDATE' : 'CREATE',
                before: done.before ? before : null,
                afterToken: '',
                itemName: target.group.itemName,
                unitName: target.row.unitName,
            };
            entryOf.set(done.ipmId, entry);
            groupEntries.set(target.group.id, [...(groupEntries.get(target.group.id) ?? []), entry]);
            setBought(result);
            const judgeCost = D(candidate.judgeCost ?? candidate.costRate);
            for (const level of candidate.levels) {
                const kept = result === 'COST_ONLY' ||
                    proposalFrom(proposal, level.level) === 'KEPT';
                if (kept && !said.has(level.level) && activeLevels.includes(level.level) && level.price > 0 && D(level.price).lessThan(judgeCost)) {
                    this.belowNewCostNote(outcome, target, n, level.level, judgeCost, D(level.price), levelNames);
                }
            }
            for (const row of scheduledOf.get(target) ?? []) {
                const base = origin(target);
                const moved = await this.moveScheduledRow(tx, {
                    ipmId: row.ipmId,
                    from: row.effectiveFrom,
                    lineNo: n,
                    key: { itemId: rowDto.itemId, uomId: rowDto.uomId, mrp: rowDto.mrp, salePrice: rowDto.salePrice },
                    cost,
                    costPair: keyed,
                    companyId: bill.companyId,
                    actor: args.actor,
                    origin: { ...base, reason: `${base.reason ?? ''} · scheduled from ${(0, purchase_price_step_rules_1.displayDate)(row.effectiveFrom)}` },
                });
                if (!moved) {
                    continue;
                }
                applied.push(moved.applied);
                appliedScopes.push(resolution.targetScope);
                appliedLabels.push(`${label}, scheduled from ${(0, purchase_price_step_rules_1.displayDate)(row.effectiveFrom)}`);
                const scheduledEntry = {
                    ipmId: row.ipmId,
                    kind: entry.kind,
                    action: 'UPDATE',
                    before: moved.before,
                    afterToken: '',
                    itemName: target.group.itemName,
                    unitName: target.row.unitName,
                    scheduledFrom: row.effectiveFrom,
                };
                entryOf.set(row.ipmId, scheduledEntry);
                groupEntries.set(target.group.id, [...(groupEntries.get(target.group.id) ?? []), scheduledEntry]);
            }
        }
        const tokens = await this.gateway.rowTokens(tx, [...entryOf.keys()]);
        for (const [ipmId, entry] of entryOf) {
            entry.afterToken = tokens.get(ipmId) ?? '';
        }
        if (applied.length) {
            await this.bulk.auditWrites(tx, applied, {
                actor: args.actor,
                confirmedBelowCost: [],
                scopes: appliedScopes,
                writer: `Purchase ${bill.refno} (${(0, purchase_price_step_rules_1.displayDate)(bill.docDate)})`,
                scopeLabels: appliedLabels,
            });
        }
        return this.finishOutcome(outcome, lines, groups, groupResult, groupEntries);
    }
    levelsToWrite(target, mode, proposal, isNew, held = null) {
        const current = this.currentLevels(target.row);
        const keepLevels = current.filter((level) => level.price.greaterThan(0)).map((level) => ({ level: level.level, price: n6(level.price) }));
        if (isNew && held) {
            return {
                levels: proposal.levels.filter((level) => level.price.greaterThan(0)).map((level) => ({
                    level: level.level,
                    price: n6(level.price),
                    ...(level.keptPercent !== null ? { markupPerc: n6(level.keptPercent) } : {}),
                })),
                keepLevels: [],
                roundOff: held.roundOff,
                profitType: held.profitType,
            };
        }
        if (isNew) {
            const start = target.startFrom;
            const made = (0, purchase_price_step_rules_1.proposeNewLine)({
                startFrom: start
                    ? {
                        levels: this.currentLevels(start),
                        profitType: start.profitType,
                        roundOff: D(start.roundOff ?? 0),
                        lineCost: start.lineCost === null ? null : D(start.lineCost),
                    }
                    : null,
                billPrices: target.group.sells,
                gstPerc: target.group.gstPerc,
                newCost: target.cost,
                newCostWot: target.costWot,
            });
            proposal.levels.splice(0, proposal.levels.length, ...made);
            return {
                levels: made.filter((level) => level.price.greaterThan(0)).map((level) => ({
                    level: level.level,
                    price: n6(level.price),
                    ...(level.keptPercent !== null ? { markupPerc: n6(level.keptPercent) } : {}),
                })),
                keepLevels: [],
                roundOff: start ? start.roundOff : null,
                profitType: start ? start.profitType : null,
            };
        }
        const levels = mode === 'UPDATE_PRICES'
            ? proposal.levels
                .filter((level) => level.price.greaterThan(0) || current[level.level - 1].price.greaterThan(0))
                .map((level) => ({
                level: level.level,
                price: n6(level.price),
                ...(level.keptPercent !== null ? { markupPerc: n6(level.keptPercent) } : {}),
            }))
            : keepLevels;
        if (held && mode === 'UPDATE_PRICES') {
            return { levels, keepLevels, roundOff: held.roundOff, profitType: held.profitType };
        }
        return { levels, keepLevels, roundOff: target.row.roundOff, profitType: target.row.profitType };
    }
    sameAsLine(target, candidate, held = null) {
        const row = target.row;
        if (row.lineCost === null || !(0, purchase_price_step_rules_1.dp6)(D(row.lineCost)).equals((0, purchase_price_step_rules_1.dp6)(D(candidate.costRate)))) {
            return false;
        }
        if (candidate.minPrice !== null || (candidate.maxPrice !== undefined && candidate.maxPrice !== null)) {
            return false;
        }
        if (held) {
            if ((0, purchase_price_step_rules_1.cardTypeOf)(candidate.profitType ?? row.profitType) !== (0, purchase_price_step_rules_1.cardTypeOf)(row.profitType)) {
                return false;
            }
            if (!D(candidate.roundOff ?? 0).equals(D(row.roundOff ?? 0))) {
                return false;
            }
            const stored = (level) => row.levels.find((l) => l.level === level)?.storedMarkupPerc ?? null;
            if (held.edited &&
                candidate.levels.some((level) => {
                    const was = stored(level.level);
                    return was === null || !D(level.markupPerc).toDecimalPlaces(3, client_1.Prisma.Decimal.ROUND_HALF_UP).equals(D(was));
                })) {
                return false;
            }
        }
        return candidate.levels.every((level) => D(level.price).equals(D(row.levels.find((l) => l.level === level.level)?.price ?? 0)));
    }
    heldFigures(candidate, held, tax) {
        const costWot = (0, purchase_price_step_rules_1.dp6)(D(candidate.costWot));
        const cost = (0, purchase_price_step_rules_1.dp6)(D(candidate.costRate));
        const type = (0, purchase_price_step_rules_1.cardTypeOf)(held.profitType);
        const step = D(held.roundOff ?? 0);
        const n3 = (v) => v.toDecimalPlaces(3, client_1.Prisma.Decimal.ROUND_HALF_UP);
        return {
            ...candidate,
            levels: candidate.levels.map((level) => {
                const own = held.levels.find((entry) => entry.level === level.level);
                const price = D(level.price);
                if (!own || !Number.isFinite(own.price) || !price.greaterThan(0) || !(0, purchase_price_step_rules_1.dp6)(D(own.price)).equals(price)) {
                    return level;
                }
                const wot = (0, purchase_price_step_rules_1.cessFree)(tax) ? D(level.priceWot) : (0, purchase_price_step_rules_1.dp6)((0, purchase_price_step_rules_1.withoutTax)(price, tax));
                const earns = costWot.greaterThan(0) && !wot.isZero() ? n3(wot.minus(costWot).dividedBy(costWot).times(100)) : null;
                const sent = own.markupPerc;
                const m = sent !== null && sent !== undefined && Number.isFinite(sent) && Math.abs(sent) < 1e6 ? n3(D(sent)) : null;
                const describes = m !== null &&
                    ((earns !== null && m.equals(earns)) ||
                        (type !== 'BY_RUPEES' &&
                            costWot.greaterThan(0) &&
                            (0, purchase_price_step_rules_1.cardPriceFor)('BY_PERCENT', cost, costWot, m, step, tax).minus(price).abs().lessThan(D('0.005'))));
                const markup = describes ? m : earns;
                return {
                    ...level,
                    priceWot: n6(wot),
                    markupPerc: markup === null ? level.markupPerc : markup.toNumber(),
                };
            }),
        };
    }
    noLineNote(outcome, target, n, defaultLevel) {
        const start = target.startFrom;
        const prices = start?.levels ?? [];
        const at = prices.find((level) => level.level === defaultLevel && level.price > 0) ?? prices.find((level) => level.price > 0);
        const mrp = target.mrp !== null ? (0, purchase_price_step_rules_1.money)(target.mrp) : null;
        const item = target.group.itemName;
        const unit = target.row.unitName ?? '';
        const price = at ? (0, purchase_price_step_rules_1.money)(at.price) : null;
        if (mrp) {
            outcome.notes.push({
                code: 'PUR_PRICE_NO_LINE',
                field: `lines.${n}`,
                lineNo: n,
                message: `Line ${n}: ${item} MRP ${mrp} has no price yet` + (price ? `: it sells at the other-MRPs price ${price}.` : '.'),
                params: { n, item, unit, mrp, ...(price ? { price } : {}) },
            });
            return;
        }
        const salePrice = target.salePrice !== null ? (0, purchase_price_step_rules_1.money)(target.salePrice) : null;
        outcome.notes.push({
            code: 'PUR_PRICE_NO_LINE',
            field: `lines.${n}`,
            lineNo: n,
            rule: 'PLAIN',
            message: `Line ${n}: ${item} ${unit}${salePrice ? ` sold at ${salePrice}` : ''} has no price line yet` +
                (price ? `: it sells at ${price} today.` : ', so this bill could not price it.'),
            params: { n, item, unit, ...(salePrice ? { salePrice } : {}), ...(price ? { price } : {}) },
        });
    }
    notWrittenNotes(outcome, target, n, refused, levelNames, isNew) {
        const item = target.group.itemName;
        const unit = target.row.unitName ?? '';
        const tail = isNew ? 'so no price line was made.' : 'so its prices were kept; its cost moved.';
        const nameOf = (level) => levelNames.get(level) ?? `Price ${'ABCD'[level - 1] ?? level}`;
        const push = (level, price, why, rule, figures) => outcome.notes.push({
            code: 'PUR_PRICE_NOT_WRITTEN',
            field: `lines.${n}`,
            lineNo: n,
            rule: isNew ? `NEW_LINE_${rule}` : rule,
            message: `Line ${n}: ${nameOf(level)} ${price} of ${item} ${unit} ${why}, ${tail}`,
            params: { n, level: nameOf(level), price, item, unit, ...figures },
        });
        for (const p of refused.problems) {
            const level = p.level ?? 1;
            const price = (0, purchase_price_step_rules_1.money)(D(refused.judged.levels.find((l) => l.level === level)?.price ?? 0));
            if (p.verdict === 'ABOVE_MRP') {
                const mrp = (0, purchase_price_step_rules_1.money)(D(refused.judged.mrp ?? 0));
                push(level, price, `would be above its MRP ${mrp}`, 'ABOVE_MRP', { mrp });
            }
            else if (p.verdict === 'BELOW_MIN') {
                const min = (0, purchase_price_step_rules_1.money)(D(refused.minPrice));
                push(level, price, `would be below its minimum price ${min}`, 'BELOW_MIN', { min });
            }
            else {
                const cost = (0, purchase_price_step_rules_1.money)(D(p.cost ?? refused.judged.judgeCost ?? refused.judged.costRate));
                const lineCost = p.lineCost !== undefined && p.lineCost !== null ? (0, purchase_price_step_rules_1.money)(D(p.lineCost)) : null;
                push(level, price, `would be below the cost ${cost}`, 'BELOW_COST', { cost, ...(lineCost ? { lineCost } : {}) });
            }
        }
        for (const above of refused.aboveTyped) {
            const mrp = refused.typedMrp ? (0, purchase_price_step_rules_1.money)(refused.typedMrp) : '';
            push(above.level, (0, purchase_price_step_rules_1.money)(D(above.price)), `would be above its MRP ${mrp}`, 'ABOVE_MRP', { mrp });
        }
    }
    keptNewerNote(outcome, target, n, changed) {
        const item = target.group.itemName;
        const unit = target.row.unitName ?? '';
        const when = changed ? whenText(changed.at, true) : null;
        const source = changed ? sourceWords(changed.source) : null;
        outcome.notes.push({
            code: 'PUR_PRICE_KEPT_NEWER',
            field: `lines.${n}`,
            lineNo: n,
            message: `Line ${n}: ${item} ${unit} price not updated — changed later` +
                (changed ? ` on ${when} (${source}${changed.who ? `, ${changed.who}` : ''})` : '') +
                '; the bill keeps its own price as history.',
            params: {
                n,
                item,
                unit,
                ...(when ? { when } : {}),
                ...(changed?.who ? { who: changed.who } : {}),
                ...(source ? { source } : {}),
            },
        });
    }
    keptChainNote(outcome, target, n, changed) {
        const item = target.group.itemName;
        const unit = target.row.unitName ?? '';
        const boughtUnit = target.group.unitName ?? '';
        const when = whenText(changed.at, true);
        const source = sourceWords(changed.source);
        outcome.notes.push({
            code: 'PUR_PRICE_KEPT_NEWER',
            field: `lines.${n}`,
            lineNo: n,
            rule: 'CHAIN',
            message: `Line ${n}: ${item} ${unit} price not updated — ${item} ${boughtUnit} was changed later on ${when} ` +
                `(${source}${changed.who ? `, ${changed.who}` : ''}), so its unit chain was kept too; the bill keeps its own price as history.`,
            params: { n, item, unit, boughtUnit, when, ...(changed.who ? { who: changed.who } : {}), source },
        });
    }
    async moveScheduledRow(tx, args) {
        const before = (await this.gateway.rowFigures(tx, [args.ipmId])).get(args.ipmId);
        if (!before ||
            ((0, purchase_price_step_rules_1.dp6)(D(before.cost)).equals((0, purchase_price_step_rules_1.dp6)(D(args.costPair.costRate))) && (0, purchase_price_step_rules_1.dp6)(D(before.costWot)).equals((0, purchase_price_step_rules_1.dp6)(D(args.costPair.costWot))))) {
            return null;
        }
        const taxRates = await this.bulk.resolveItemTaxRates(tx, [args.key.itemId], new Date(`${args.from}T00:00:00.000Z`));
        const dto = {
            lineNo: args.lineNo,
            itemId: args.key.itemId,
            uomId: args.key.uomId,
            bucketId: args.ipmId,
            mrp: args.key.mrp,
            salePrice: args.key.salePrice,
            levels: before.prices
                .map((price, index) => ({ level: index + 1, price: n6(D(price)) }))
                .filter((level) => level.price > 0),
            costPrice: args.costPair.costRate,
        };
        const candidate = this.bulk.toCandidate(dto, 0, args.companyId, args.actor, taxRates, args.cost, {
            keepCost: () => args.costPair,
        });
        const snapshot = await this.priceGateway.snapshotRows(tx, [args.ipmId]);
        await this.writer.updateBucketPrice(tx, args.ipmId, candidate, args.origin);
        return {
            applied: { ipmId: args.ipmId, before: snapshot.get(args.ipmId) ?? null, lineNo: args.lineNo, itemName: candidate.itemName },
            before,
        };
    }
    async moveScheduledOfSave(tx, prepared, reason) {
        const applied = [];
        const scopes = [];
        const labels = [];
        for (const row of prepared.futureRows ?? []) {
            const candidate = prepared.candidates[row.index];
            if (!candidate) {
                continue;
            }
            const moved = await this.moveScheduledRow(tx, {
                ipmId: row.ipmId,
                from: row.effectiveFrom,
                lineNo: candidate.lineNo,
                key: { itemId: candidate.itemId, uomId: candidate.uomId, mrp: candidate.mrp, salePrice: candidate.salePrice },
                cost: prepared.costs[row.index],
                costPair: { costRate: candidate.costRate, costWot: candidate.costWot },
                companyId: candidate.companyId,
                actor: prepared.actor,
                origin: { ...price_change_log_types_1.PRICE_ORIGIN.CHANGE_SELLING_PRICE, reason: `${reason} · scheduled from ${(0, purchase_price_step_rules_1.displayDate)(row.effectiveFrom)}` },
            });
            if (moved) {
                applied.push(moved.applied);
                const scope = prepared.resolutions[row.index].targetScope;
                scopes.push(scope);
                labels.push(`${scope === 'CHAIN' ? 'all branches' : 'this branch'}, scheduled from ${(0, purchase_price_step_rules_1.displayDate)(row.effectiveFrom)}`);
            }
        }
        if (applied.length) {
            await this.bulk.auditWrites(tx, applied, {
                actor: prepared.actor,
                confirmedBelowCost: [],
                scopes,
                writer: reason,
                scopeLabels: labels,
            });
        }
    }
    belowNewCostNote(outcome, target, n, level, cost, price, levelNames) {
        const name = levelNames.get(level) ?? `Price ${'ABCD'[level - 1]}`;
        const item = target.group.itemName;
        const unit = target.row.unitName ?? '';
        outcome.notes.push({
            code: 'PUR_PRICE_BELOW_NEW_COST',
            field: `lines.${n}`,
            lineNo: n,
            message: `Line ${n}: ${name} ${(0, purchase_price_step_rules_1.money)(price)} of ${item} ${unit} is now below the cost ${(0, purchase_price_step_rules_1.money)(cost)}. Check it on Change Selling Price.`,
            params: { n, level: name, price: (0, purchase_price_step_rules_1.money)(price), item, unit, cost: (0, purchase_price_step_rules_1.money)(cost) },
        });
    }
    finishOutcome(outcome, lines, groups, groupResult, groupEntries) {
        for (const line of lines) {
            const mine = groups.filter((group) => group.lines.includes(line));
            const result = (0, purchase_price_step_rules_1.strongestResult)(mine.map((group) => groupResult.get(group.id) ?? 'NONE'));
            const entries = mine
                .filter((group) => group.lines[0] === line)
                .flatMap((group) => groupEntries.get(group.id) ?? []);
            outcome.lines.set(line.piiId, { result, oldPrices: entries });
        }
        return outcome;
    }
    async undo(tx, args) {
        const lines = await this.gateway.readLines(tx, args.piId, args.accYear);
        const seen = new Set();
        const entries = [];
        for (const line of lines) {
            for (const entry of oldPricesOf(line.oldPrices)) {
                if (!seen.has(entry.ipmId)) {
                    seen.add(entry.ipmId);
                    entries.push({ entry, lineNo: line.lineNo });
                }
            }
        }
        const notes = [];
        if (entries.length) {
            const states = await this.gateway.lockRowStates(tx, entries.map(({ entry }) => entry.ipmId));
            const origin = {
                source: 'PURCHASE',
                menuId: price_change_log_types_1.PRICE_MENU_ID.PURCHASE_ENTRY,
                reason: `Purchase ${args.refno} cancelled — back to before`,
            };
            let restored = 0;
            let restoredScheduled = 0;
            for (const { entry, lineNo } of entries) {
                const state = states.get(entry.ipmId);
                const untouched = state && !state.isDeleted && state.token === entry.afterToken;
                if (!untouched) {
                    if (state?.isDeleted && entry.action === 'CREATE') {
                        continue;
                    }
                    const last = await this.gateway.lastChange(tx, entry.ipmId);
                    const when = last ? whenText(last.at, false) : null;
                    const source = last ? sourceWords(last.source) : null;
                    const unit = entry.unitName ?? '';
                    const from = entry.scheduledFrom ? (0, purchase_price_step_rules_1.displayDate)(entry.scheduledFrom) : null;
                    notes.push({
                        code: 'PUR_PRICE_KEPT_ON_CANCEL',
                        field: `lines.${lineNo}`,
                        lineNo,
                        ...(from ? { rule: 'SCHEDULED' } : {}),
                        message: `${entry.itemName} ${unit}${from ? ` (its price from ${from})` : ''} was changed after ${args.refno}` +
                            (last ? ` (${when}${last.who ? `, ${last.who}` : ''}, ${source})` : '') +
                            ': its prices were not put back.',
                        params: {
                            item: entry.itemName,
                            unit,
                            bill: args.refno,
                            ...(from ? { from } : {}),
                            ...(when ? { when } : {}),
                            ...(last?.who ? { who: last.who } : {}),
                            ...(source ? { source } : {}),
                        },
                    });
                    continue;
                }
                const snapshotBefore = await this.priceGateway.snapshotRows(tx, [entry.ipmId]);
                if (entry.action === 'CREATE' || !entry.before) {
                    await this.writer.softDeletePriceRow(tx, entry.ipmId, args.actor, origin);
                }
                else {
                    const b = entry.before;
                    await this.writer.updatePrice(tx, origin, entry.ipmId, {
                        ipmCostPrice: D(b.cost),
                        ipmCostWot: D(b.costWot),
                        ipmSalesPriceA: D(b.prices[0]),
                        ipmSalesPriceB: D(b.prices[1]),
                        ipmSalesPriceC: D(b.prices[2]),
                        ipmSalesPriceD: D(b.prices[3]),
                        ipmPriceAWot: D(b.pricesWot[0]),
                        ipmPriceBWot: D(b.pricesWot[1]),
                        ipmPriceCWot: D(b.pricesWot[2]),
                        ipmPriceDWot: D(b.pricesWot[3]),
                        ipmPriceAMarkupPerc: D(b.markups[0]),
                        ipmPriceBMarkupPerc: D(b.markups[1]),
                        ipmPriceCMarkupPerc: D(b.markups[2]),
                        ipmPriceDMarkupPerc: D(b.markups[3]),
                        ipmMinPrice: D(b.min),
                        ipmMaxPrice: D(b.max),
                        ipmProfitType: b.profitType,
                        ipmRoundOff: D(b.roundOff),
                        ipmUpdatedOn: new Date(),
                        ipmUpdatedBy: /^[0-9a-f-]{36}$/i.test(args.actor) ? args.actor : null,
                    });
                }
                const after = await this.priceGateway.snapshotRows(tx, [entry.ipmId]);
                await this.auditLogService.logEntityChange({
                    action: entry.action === 'CREATE' ? 'cancel' : 'update',
                    tableName: 'item price master',
                    screenName: 'Item Price Master',
                    screenType: 'master',
                    pk: entry.ipmId,
                    displayName: `${entry.itemName} ${entry.unitName ?? ''}`.trim(),
                    originalRecord: snapshotBefore.get(entry.ipmId) ?? null,
                    modifiedRecord: after.get(entry.ipmId) ?? null,
                    userId: args.actor,
                    notes: `Purchase ${args.refno} cancelled — back to before`,
                }, tx);
                restored += 1;
                if (entry.scheduledFrom) {
                    restoredScheduled += 1;
                }
            }
            if (restored) {
                notes.unshift({
                    code: 'PUR_PRICE_RESTORED',
                    field: 'header',
                    lineNo: null,
                    ...(restored === 1 ? { rule: 'ONE' } : {}),
                    message: `Prices put back: ${restored} price line${restored === 1 ? '' : 's'} went back to their figures before ${args.refno}.`,
                    params: { count: restored, bill: args.refno, ...(restoredScheduled ? { scheduled: restoredScheduled } : {}) },
                });
            }
        }
        const reviewed = await this.gateway.lastStep(tx, args.piId, args.accYear, txn_status_log_helper_1.TxnStatusEvent.PRICES_REVIEWED);
        if (reviewed) {
            notes.push({
                code: 'PUR_PRICE_REVIEW_KEPT',
                field: 'header',
                lineNo: null,
                message: 'Prices saved on Change Selling Price from this bill stay as they are.',
                params: { bill: args.refno },
            });
        }
        return notes;
    }
    async afterPurchaseState(piId, accYear) {
        return (await this.afterPurchaseView(piId, accYear)).state;
    }
    async afterPurchaseView(piId, accYear) {
        const db = this.prisma;
        const bill = await this.gateway.readBill(db, piId, accYear);
        const lines = bill ? await this.gateway.readLines(db, piId, accYear) : [];
        const mode = (0, purchase_price_step_rules_1.purchasePriceModeOf)(bill?.policy);
        const results = Object.fromEntries(selling_price_bulk_types_1.PURCHASE_PRICE_RESULTS.map((r) => [r, 0]));
        for (const line of lines) {
            const r = (line.result ?? '');
            if (r in results) {
                results[r] += 1;
            }
        }
        const entries = lines.flatMap((line) => oldPricesOf(line.oldPrices));
        const inForce = entries.filter((entry) => !entry.scheduledFrom);
        const reviewed = bill ? await this.gateway.lastStep(db, piId, accYear, txn_status_log_helper_1.TxnStatusEvent.PRICES_REVIEWED) : null;
        let latestLines = 0;
        let canOpen = false;
        let laterBill = null;
        const lineLaterBills = new Map();
        if (bill && bill.status === 'POSTED' && mode !== 'NONE') {
            const isHq = (0, selling_price_bulk_types_1.isHqUserType)(this.requestContext.getUserType());
            const { targets } = await this.resolveTargets(db, bill, lines, { isHq, withSpread: false });
            await this.applyLater(db, bill, targets);
            latestLines = targets.filter((target) => !target.later).length;
            const asAnswer = (line) => ({ piId: line.piId, refno: line.refno, docDate: `${line.docDate}T00:00:00.000Z` });
            const bought = targets.filter((t) => t.kind !== 'CHAIN');
            const newest = newestLater(bought.map((t) => t.later));
            laterBill = newest ? asAnswer(newest) : null;
            for (const line of lines) {
                const own = newestLater(bought.filter((t) => t.group.lines.includes(line)).map((t) => t.later));
                if (own) {
                    lineLaterBills.set(line.piiId, asAnswer(own));
                }
            }
            const userId = this.requestContext.getUserId();
            if (userId) {
                const [edit, view] = await Promise.all([
                    (0, rights_1.loadRights)(db, userId, price_change_log_types_1.PRICE_MENU_ID.CHANGE_SELLING_PRICE),
                    (0, rights_1.loadRights)(db, userId, price_change_log_types_1.PRICE_MENU_ID.PURCHASE_ENTRY),
                ]);
                canOpen = edit.edit && view.view && latestLines > 0;
            }
        }
        return {
            state: {
                mode,
                results,
                toReview: results.TO_REVIEW,
                latestLines,
                canOpen,
                reviewedOn: reviewed?.on ?? null,
                reviewedBy: reviewed?.by ?? null,
                pricesPending: mode === 'OPEN_CHANGE_SELLING' && results.TO_REVIEW > 0 && !reviewed,
                moved: {
                    rows: inForce.length,
                    chain: inForce.filter((entry) => entry.kind === 'CHAIN').length,
                    created: inForce.filter((entry) => entry.action === 'CREATE').length,
                    scheduled: entries.length - inForce.length,
                },
                laterBill,
            },
            lineLaterBills,
        };
    }
};
exports.PurchasePriceStepService = PurchasePriceStepService;
exports.PurchasePriceStepService = PurchasePriceStepService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        audit_log_service_1.AuditLogService,
        selling_price_bulk_service_1.SellingPriceBulkService,
        price_bucket_gateway_1.PriceBucketGateway,
        purchase_price_step_gateway_1.PurchasePriceStepGateway,
        price_master_writer_service_1.PriceMasterWriter])
], PurchasePriceStepService);
function newestLater(later) {
    let best = null;
    for (const line of later) {
        if (!line) {
            continue;
        }
        const newer = !best ||
            line.docDate > best.docDate ||
            (line.docDate === best.docDate &&
                (line.docDatetime.getTime() > best.docDatetime.getTime() ||
                    (line.docDatetime.getTime() === best.docDatetime.getTime() && line.piId > best.piId)));
        if (newer) {
            best = line;
        }
    }
    return best;
}
function proposalFrom(proposal, level) {
    return proposal.levels.find((entry) => entry.level === level)?.from ?? 'KEPT';
}
function oldPricesOf(value) {
    return Array.isArray(value)
        ? value.filter((entry) => entry && typeof entry === 'object' && typeof entry.ipmId === 'string')
        : [];
}
function sourceWords(source) {
    const words = {
        CHANGE_SELLING_PRICE: 'Change Selling Price',
        ITEM_CARD: 'item card',
        QTY_PRICE: 'Qty-wise Prices',
        PURCHASE: 'a purchase',
        BULK_COST_CHANGE: 'Cost Price – Bulk Change',
        STOCK_CONVERSION: 'Stock Conversion',
        IMPORT: 'import',
        BUCKET_REKEY: 'item card',
    };
    return words[source] ?? source;
}
function laterMatch(later, probe) {
    const mrp = probe.trackMrp ? (0, purchase_price_step_rules_1.keyPerBase)(probe.mrp, probe.factor) : null;
    const sp = probe.trackSalePrice ? (0, purchase_price_step_rules_1.keyPerBase)(probe.salePrice, probe.factor) : null;
    return (later.find((line) => line.itemId === probe.itemId &&
        (probe.branchId === null || line.branchId.toLowerCase() === probe.branchId.toLowerCase()) &&
        (!probe.trackMrp || (0, purchase_price_step_rules_1.sameKey)((0, purchase_price_step_rules_1.keyPerBase)(line.mrp, line.factor), mrp)) &&
        (!probe.trackSalePrice || (0, purchase_price_step_rules_1.sameKey)((0, purchase_price_step_rules_1.keyPerBase)(line.salePrice, line.factor), sp))) ?? null);
}
function changeOf(newer, target, companyLess) {
    return (newer.find((c) => c.itemId === target.group.itemId &&
        c.unitId === target.row.uomId &&
        (c.companyNull !== true || companyLess) &&
        (0, purchase_price_step_rules_1.sameKey)(D(c.keyMrp).equals(-1) ? null : D(c.keyMrp), target.mrp) &&
        (0, purchase_price_step_rules_1.sameKey)(D(c.keySp).equals(-1) ? null : D(c.keySp), target.salePrice)) ?? null);
}
function istIso(at) {
    return `${new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 19)}+05:30`;
}
function businessTimeOf(docDate, posted) {
    return posted && posted.on.slice(0, 10) === docDate
        ? (posted.at ?? new Date(posted.on))
        : new Date(`${docDate}T23:59:59.999+05:30`);
}
function whenText(at, withYear) {
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: '2-digit',
        ...(withYear ? { year: 'numeric' } : {}),
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    })
        .format(at)
        .replace(/\//g, '-')
        .replace(',', '')
        .toUpperCase();
}
function isBillKey(lines, row, cost, opts = {}) {
    const factor = D(cost.unitFactor ?? 1);
    const mrp = cost.trackMrp ? (0, purchase_price_step_rules_1.keyPerBase)(row.mrp === null ? null : D(row.mrp), factor) : null;
    const sp = cost.trackSalePrice ? (0, purchase_price_step_rules_1.keyPerBase)(row.salePrice === null ? null : D(row.salePrice), factor) : null;
    return lines.some((line) => line.itemId === row.itemId &&
        (!opts.costed || line.landedCostWot.greaterThan(0)) &&
        line.portions.some((p) => (0, purchase_price_step_rules_1.sameKey)(cost.trackMrp ? (0, purchase_price_step_rules_1.keyPerBase)(p.mrp, line.factor) : null, mrp) &&
            (0, purchase_price_step_rules_1.sameKey)(cost.trackSalePrice ? (0, purchase_price_step_rules_1.keyPerBase)(p.salePrice, line.factor) : null, sp)));
}
function isExclusionViolation(error) {
    if (typeof error !== 'object' || error === null) {
        return false;
    }
    const e = error;
    return (e.code === '23P01' ||
        e.meta?.code === '23P01' ||
        (typeof e.meta?.message === 'string' && e.meta.message.includes('ex_ipm_overlap')) ||
        (typeof e.message === 'string' && e.message.includes('ex_ipm_overlap')));
}
async function insertOrYield(tx, write) {
    await tx.$executeRaw `SAVEPOINT csp_price_insert`;
    try {
        const done = await write();
        await tx.$executeRaw `RELEASE SAVEPOINT csp_price_insert`;
        return done;
    }
    catch (error) {
        if (!isExclusionViolation(error)) {
            throw error;
        }
        await tx.$executeRaw `ROLLBACK TO SAVEPOINT csp_price_insert`;
        return null;
    }
}
//# sourceMappingURL=purchase-price-step.service.js.map