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
var StockConversionPrices_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockConversionPrices = void 0;
exports.keptNewerNote = keptNewerNote;
const common_1 = require("@nestjs/common");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const price_master_writer_service_1 = require("../../Inventory/item-price-log/price-master-writer.service");
const price_change_log_types_1 = require("../../Inventory/item-price-log/types/price-change-log.types");
const price_bucket_gateway_1 = require("../selling-price-bulk/price-bucket.gateway");
const purchase_price_step_gateway_1 = require("../selling-price-bulk/purchase-price-step.gateway");
const purchase_price_step_service_1 = require("../selling-price-bulk/purchase-price-step.service");
const selling_price_bulk_service_1 = require("../selling-price-bulk/selling-price-bulk.service");
const selling_price_math_helper_1 = require("../selling-price-bulk/selling-price-math.helper");
const selling_price_scope_helper_1 = require("../selling-price-bulk/selling-price-scope.helper");
const selling_price_bulk_types_1 = require("../selling-price-bulk/types/selling-price-bulk.types");
const stock_voucher_posting_helper_1 = require("../stock-voucher/stock-voucher-posting.helper");
const stock_conversion_constants_1 = require("./stock-conversion.constants");
const stock_conversion_gateway_1 = require("./stock-conversion.gateway");
const stock_conversion_rules_1 = require("./stock-conversion.rules");
const stock_conversion_worker_1 = require("./stock-conversion.worker");
function keptNewerNote(lineNo, item, unit, changed) {
    const when = changed ? (0, purchase_price_step_service_1.whenText)(changed.at, true) : null;
    const source = changed ? (0, purchase_price_step_service_1.sourceWords)(changed.source) : null;
    return {
        code: 'PUR_PRICE_KEPT_NEWER',
        rule: 'MAKE',
        field: `items.${lineNo}`,
        lineNo,
        message: `Line ${lineNo}: ${item} ${unit} price not updated — changed at the same moment` +
            (changed ? ` on ${when} (${source}${changed.who ? `, ${changed.who}` : ''})` : '') +
            '; that change stands and the entry keeps its typed price as history.',
        params: {
            n: lineNo,
            item,
            unit,
            ...(when ? { when } : {}),
            ...(changed?.who ? { who: changed.who } : {}),
            ...(source ? { source } : {}),
        },
    };
}
let StockConversionPrices = StockConversionPrices_1 = class StockConversionPrices {
    bulk;
    priceGateway;
    stepGateway;
    writer;
    audit;
    gateway;
    logger = new common_1.Logger(StockConversionPrices_1.name);
    constructor(bulk, priceGateway, stepGateway, writer, audit, gateway) {
        this.bulk = bulk;
        this.priceGateway = priceGateway;
        this.stepGateway = stepGateway;
        this.writer = writer;
        this.audit = audit;
        this.gateway = gateway;
    }
    async apply(tx, work, args) {
        const { doc } = work;
        const out = new Map();
        const notes = [];
        const lines = work.lines.filter((l) => l.newMrp || l.newPrice);
        if (!lines.length)
            return { oldPrices: out, notes };
        const current = await this.gateway.priceLines(tx, { companyId: doc.companyId, branchId: doc.branchId }, lines.map((l) => l.itemId));
        const flags = await (0, stock_voucher_posting_helper_1.readBucketTrackFlags)(tx, lines.map((l) => ({ itemId: l.itemId, companyId: doc.companyId, branchId: doc.branchId })), args.today);
        const origin = { ...price_change_log_types_1.PRICE_ORIGIN.STOCK_CONVERSION, reason: `Stock Conversion ${args.refno}` };
        const applied = [];
        const confirmedBelowCost = doc.confirmBelowCost
            ? work.problems
                .filter((p) => p.code === stock_conversion_constants_1.ScvErrorCode.PRICE_BELOW_COST && p.confirm === 'COST' && p.line !== null)
                .flatMap((p) => {
                const line = work.lines.find((l) => l.lineNo === p.line);
                return line
                    ? [{
                            lineNo: line.lineNo,
                            itemId: line.itemId,
                            itemCode: line.fact?.itemCode ?? null,
                            itemName: line.fact?.itemName ?? line.itemId,
                            uomId: line.fact?.baseUomId ?? '',
                            bucketId: null,
                            level: 2,
                            verdict: 'BELOW_COST',
                            message: p.message,
                            code: p.code,
                            ...(p.params?.cost !== undefined ? { cost: Number(p.params.cost) } : {}),
                        }]
                    : [];
            })
            : [];
        for (const [k, line] of lines.entries()) {
            const cur = current.get(line.itemId) ?? null;
            const uomId = line.fact?.baseUomId;
            if (!uomId)
                continue;
            const mrp = line.newMrp ?? cur?.mrp ?? null;
            const key = (0, stock_voucher_posting_helper_1.bucketKeyFor)(flags[k], { mrp: mrp ? mrp.toNumber() : null, salePrice: null });
            const cost = cur?.cost ?? (0, stock_conversion_rules_1.D)(0);
            const costWot = cur?.costWot ?? (0, stock_conversion_rules_1.D)(0);
            const levels = selling_price_bulk_types_1.PRICE_LEVELS.map((level) => {
                const typed = level === 2 && line.newPrice ? line.newPrice : null;
                const price = typed ?? cur?.prices[level - 1] ?? (0, stock_conversion_rules_1.D)(0);
                const value = (0, selling_price_math_helper_1.recomputeLevel)(level, price.toNumber(), line.taxPerc, cost.toNumber());
                return { level: level, price: value.price, priceWot: value.priceWot, markupPerc: value.markupPerc };
            }).filter((l) => l.price > 0);
            const candidate = {
                lineNo: line.lineNo,
                companyId: doc.companyId,
                itemId: line.itemId,
                uomId,
                itemCode: line.fact?.itemCode ?? null,
                itemName: line.fact?.itemName ?? line.itemId,
                bucketId: null,
                mrp: key.mrp,
                salePrice: null,
                levels,
                minPrice: cur?.minPrice ? cur.minPrice.toNumber() : null,
                roundOff: cur?.roundOff ? cur.roundOff.toNumber() : null,
                costRate: cost.toNumber(),
                costWot: costWot.toNumber(),
                actor: args.actor,
                unitName: line.fact?.baseUnitName ?? null,
                ...(key.mrp === null && line.newMrp ? { maxPrice: line.newMrp.toNumber() } : {}),
                profitType: cur?.profitType ?? null,
            };
            const scope = (0, selling_price_scope_helper_1.resolveTargetScope)('BRANCH', cur ? (cur.branchId ? 'BRANCH' : 'CHAIN') : null, doc.branchId);
            const existing = await this.priceGateway.findBucketRowForUpdate(tx, candidate, scope);
            const before = existing ? ((await this.stepGateway.rowFigures(tx, [existing.ipmId])).get(existing.ipmId) ?? null) : null;
            const writeIt = () => this.bulk.applyBucketPrice(tx, candidate, scope, undefined, origin);
            const result = existing ? await writeIt() : await (0, purchase_price_step_service_1.insertOrYield)(tx, writeIt);
            if (!result) {
                this.logger.warn(`${args.refno} line ${line.lineNo}: ${candidate.itemName} got its price line from another writer at the same moment; Q4 kept that line.`);
                const [winner] = await this.priceGateway.findPriceRows(tx, [{ companyId: doc.companyId, branchId: scope.targetBranchId, itemId: line.itemId, uomId, mrp: candidate.mrp, salePrice: candidate.salePrice }], undefined);
                const last = winner ? await this.stepGateway.lastChange(tx, winner.ipmId) : null;
                notes.push(keptNewerNote(line.lineNo, candidate.itemName, candidate.unitName ?? '', last));
                continue;
            }
            applied.push(result);
            const token = (await this.stepGateway.rowTokens(tx, [result.ipmId])).get(result.ipmId) ?? '';
            out.set(line.lineNo, [
                {
                    ipmId: result.ipmId,
                    action: existing ? 'UPDATE' : 'CREATE',
                    before,
                    afterToken: token,
                    itemName: candidate.itemName,
                    unitName: candidate.unitName ?? null,
                    newMrp: line.newMrp ? line.newMrp.toNumber() : null,
                    newPrice: line.newPrice ? line.newPrice.toNumber() : null,
                },
            ]);
        }
        if (applied.length) {
            await this.bulk.auditWrites(tx, applied, {
                actor: args.actor,
                confirmedBelowCost,
                scopes: applied.map(() => 'BRANCH'),
                writer: `Stock Conversion ${args.refno} (${(0, stock_conversion_worker_1.dmy)(doc.docDate)})`,
            });
        }
        return { oldPrices: out, notes };
    }
    async undo(tx, lines, args) {
        const entries = [];
        for (const line of lines) {
            for (const entry of Array.isArray(line.oldPrices) ? line.oldPrices : []) {
                if (entry && typeof entry.ipmId === 'string')
                    entries.push({ entry, lineNo: line.lineNo });
            }
        }
        const notes = [];
        if (!entries.length)
            return notes;
        const states = await this.stepGateway.lockRowStates(tx, entries.map(({ entry }) => entry.ipmId));
        const origin = { ...price_change_log_types_1.PRICE_ORIGIN.STOCK_CONVERSION, reason: `Stock Conversion ${args.refno} cancelled — back to before` };
        let restored = 0;
        for (const { entry, lineNo } of entries) {
            const state = states.get(entry.ipmId);
            const untouched = state && !state.isDeleted && state.token === entry.afterToken;
            if (!untouched) {
                if (state?.isDeleted && entry.action === 'CREATE')
                    continue;
                const last = await this.stepGateway.lastChange(tx, entry.ipmId);
                const when = last ? (0, purchase_price_step_service_1.whenText)(last.at, false) : null;
                const source = last ? (0, purchase_price_step_service_1.sourceWords)(last.source) : null;
                const unit = entry.unitName ?? '';
                notes.push({
                    code: 'PUR_PRICE_KEPT_ON_CANCEL',
                    field: `items.${lineNo}`,
                    lineNo,
                    message: `${entry.itemName} ${unit} was changed after ${args.refno}` +
                        (last ? ` (${when}${last.who ? `, ${last.who}` : ''}, ${source})` : '') +
                        ': its prices were not put back.',
                    params: {
                        item: entry.itemName,
                        unit,
                        bill: args.refno,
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
                    ipmCostPrice: (0, stock_conversion_rules_1.D)(b.cost),
                    ipmCostWot: (0, stock_conversion_rules_1.D)(b.costWot),
                    ipmSalesPriceA: (0, stock_conversion_rules_1.D)(b.prices[0]),
                    ipmSalesPriceB: (0, stock_conversion_rules_1.D)(b.prices[1]),
                    ipmSalesPriceC: (0, stock_conversion_rules_1.D)(b.prices[2]),
                    ipmSalesPriceD: (0, stock_conversion_rules_1.D)(b.prices[3]),
                    ipmPriceAWot: (0, stock_conversion_rules_1.D)(b.pricesWot[0]),
                    ipmPriceBWot: (0, stock_conversion_rules_1.D)(b.pricesWot[1]),
                    ipmPriceCWot: (0, stock_conversion_rules_1.D)(b.pricesWot[2]),
                    ipmPriceDWot: (0, stock_conversion_rules_1.D)(b.pricesWot[3]),
                    ipmPriceAMarkupPerc: (0, stock_conversion_rules_1.D)(b.markups[0]),
                    ipmPriceBMarkupPerc: (0, stock_conversion_rules_1.D)(b.markups[1]),
                    ipmPriceCMarkupPerc: (0, stock_conversion_rules_1.D)(b.markups[2]),
                    ipmPriceDMarkupPerc: (0, stock_conversion_rules_1.D)(b.markups[3]),
                    ipmMinPrice: (0, stock_conversion_rules_1.D)(b.min),
                    ipmMaxPrice: (0, stock_conversion_rules_1.D)(b.max),
                    ipmProfitType: b.profitType,
                    ipmRoundOff: (0, stock_conversion_rules_1.D)(b.roundOff),
                    ipmUpdatedOn: new Date(),
                    ipmUpdatedBy: /^[0-9a-f-]{36}$/i.test(args.actor) ? args.actor : null,
                });
            }
            const after = await this.priceGateway.snapshotRows(tx, [entry.ipmId]);
            await this.audit.logEntityChange({
                action: entry.action === 'CREATE' ? 'cancel' : 'update',
                tableName: 'item price master',
                screenName: 'Item Price Master',
                screenType: 'master',
                pk: entry.ipmId,
                displayName: `${entry.itemName} ${entry.unitName ?? ''}`.trim(),
                originalRecord: snapshotBefore.get(entry.ipmId) ?? null,
                modifiedRecord: after.get(entry.ipmId) ?? null,
                userId: args.actor,
                notes: `Stock Conversion ${args.refno} cancelled — back to before`,
            }, tx);
            restored += 1;
        }
        if (restored) {
            notes.unshift({
                code: 'PUR_PRICE_RESTORED',
                field: 'header',
                lineNo: null,
                ...(restored === 1 ? { rule: 'ONE' } : {}),
                message: `Prices put back: ${restored} price line${restored === 1 ? '' : 's'} went back to their figures before ${args.refno}.`,
                params: { count: restored, bill: args.refno },
            });
        }
        return notes;
    }
};
exports.StockConversionPrices = StockConversionPrices;
exports.StockConversionPrices = StockConversionPrices = StockConversionPrices_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [selling_price_bulk_service_1.SellingPriceBulkService,
        price_bucket_gateway_1.PriceBucketGateway,
        purchase_price_step_gateway_1.PurchasePriceStepGateway,
        price_master_writer_service_1.PriceMasterWriter,
        audit_log_service_1.AuditLogService,
        stock_conversion_gateway_1.StockConversionGateway])
], StockConversionPrices);
//# sourceMappingURL=stock-conversion.prices.js.map