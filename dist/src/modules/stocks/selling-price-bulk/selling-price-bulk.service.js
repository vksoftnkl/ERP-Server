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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SellingPriceBulkService = void 0;
const common_1 = require("@nestjs/common");
const item_recipe_service_1 = require("../../Inventory/item-recipe/item-recipe.service");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const audit_log_service_1 = require("../../audit-log/audit-log.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const app_setting_value_service_1 = require("../../settings/appSettings/app-setting-value.service");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const stock_voucher_posting_helper_1 = require("../stock-voucher/stock-voucher-posting.helper");
const item_tax_rate_helper_1 = require("../../Inventory/utils/item-tax-rate.helper");
const list_selling_price_query_dto_1 = require("./dto/list-selling-price-query.dto");
const below_cost_policy_helper_1 = require("./below-cost-policy.helper");
const selling_price_math_helper_1 = require("./selling-price-math.helper");
const selling_price_scope_helper_1 = require("./selling-price-scope.helper");
const stock_cost_reader_1 = require("./stock-cost.reader");
const price_bucket_gateway_1 = require("./price-bucket.gateway");
const selling_price_bulk_types_1 = require("./types/selling-price-bulk.types");
const stock_error_codes_1 = require("../types/stock-error-codes");
const price_master_writer_service_1 = require("../../Inventory/item-price-log/price-master-writer.service");
const price_change_log_types_1 = require("../../Inventory/item-price-log/types/price-change-log.types");
const rights_1 = require("../../../common/posting/rights");
const error_wording_1 = require("../../../common/error-wording/error-wording");
const auth_error_codes_1 = require("../../auth/types/auth-error-codes");
const PRICE_VERDICT_CODES = {
    ABOVE_MRP: stock_error_codes_1.StockErrorCode.PRICE_ABOVE_MRP,
    BELOW_MIN: stock_error_codes_1.StockErrorCode.PRICE_BELOW_MIN,
    BELOW_COST: stock_error_codes_1.StockErrorCode.PRICE_BELOW_COST,
};
const ITEM_PRICE_TABLE_NAME = 'item price master';
const ITEM_PRICE_AUDIT_SCREEN_NAME = 'Item Price Master';
const AUDIT_SCREEN_NAME = 'Change Selling Price';
function displayDay(day) {
    return day.split('-').reverse().join('-');
}
function dayDate(day) {
    return new Date(`${day}T00:00:00.000Z`);
}
let SellingPriceBulkService = class SellingPriceBulkService {
    prisma;
    auditLogService;
    requestContext;
    appSettingValueService;
    gateway;
    writer;
    itemRecipe;
    constructor(prisma, auditLogService, requestContext, appSettingValueService, gateway, writer, itemRecipe) {
        this.prisma = prisma;
        this.auditLogService = auditLogService;
        this.requestContext = requestContext;
        this.appSettingValueService = appSettingValueService;
        this.gateway = gateway;
        this.writer = writer;
        this.itemRecipe = itemRecipe;
    }
    async listPrices(queryDto) {
        const limit = Math.min(queryDto.limit ?? list_selling_price_query_dto_1.DEFAULT_PRICE_GRID_LIMIT, list_selling_price_query_dto_1.MAX_PRICE_GRID_LIMIT);
        const offset = Math.max(queryDto.offset ?? 0, 0);
        const page = await this.gateway.listPrices({
            companyId: queryDto.companyId,
            branchId: queryDto.branchId,
            itemGroupId: queryDto.itemGroupId,
            itemBrandId: queryDto.itemBrandId,
            itemSectionId: queryDto.itemSectionId,
            supplierId: queryDto.supplierId,
            itemId: queryDto.itemId,
            search: queryDto.search,
            itemCategoryId: queryDto.itemCategoryId,
            trackPresetId: queryDto.trackPresetId,
            taxId: queryDto.taxId,
            activeOnly: queryDto.activeOnly ?? true,
            limit,
            offset,
        });
        return { items: await this.toGridRows(page.items, offset), meta: page.meta };
    }
    async listPriceLines(queryDto) {
        await this.assertCanEditPrices();
        this.assertCompanyAllowed(queryDto.companyId);
        await this.assertBranchOfCompany(queryDto.companyId, queryDto.branchId);
        await this.assertBranchAllowed(queryDto.branchId);
        const limit = Math.min(queryDto.limit ?? list_selling_price_query_dto_1.DEFAULT_PRICE_GRID_LIMIT, list_selling_price_query_dto_1.MAX_PRICE_GRID_LIMIT);
        const offset = Math.max(queryDto.offset ?? 0, 0);
        const page = await this.gateway.listPriceLines({
            companyId: queryDto.companyId,
            branchId: queryDto.branchId,
            itemGroupId: queryDto.itemGroupId,
            itemBrandId: queryDto.itemBrandId,
            itemSectionId: queryDto.itemSectionId,
            supplierId: queryDto.supplierId,
            itemId: queryDto.itemId,
            search: queryDto.search,
            itemCategoryId: queryDto.itemCategoryId,
            trackPresetId: queryDto.trackPresetId,
            taxId: queryDto.taxId,
            madeFromItemId: queryDto.madeFromItemId,
            activeOnly: queryDto.activeOnly ?? true,
            unpricedOnly: queryDto.unpricedOnly === true,
            limit,
            offset,
        });
        const lines = await this.decorateLines(this.prisma, page.items, {
            companyId: queryDto.companyId,
            branchId: queryDto.branchId,
            withSpread: true,
        });
        const items = this.itemRecipe
            ? await this.itemRecipe.lineKeys(this.prisma, { companyId: queryDto.companyId, branchId: queryDto.branchId }, lines)
            : lines.map((line) => ({
                ...line,
                recipeCostWot: null,
                recipeCost: null,
                recipeText: null,
                recipeMissing: null,
            }));
        return { items, meta: page.meta };
    }
    async linesOfItems(client, args) {
        const itemIds = [...new Set(args.itemIds)];
        if (!itemIds.length) {
            return [];
        }
        const page = await this.gateway.listPriceLines({
            companyId: args.companyId,
            branchId: args.branchId,
            itemIds,
            activeOnly: false,
            limit: itemIds.length,
            offset: 0,
        }, client);
        return this.decorateLines(client, page.items, {
            companyId: args.companyId,
            branchId: args.branchId,
            withSpread: args.withSpread === true,
        });
    }
    async decorateLines(client, records, ctx) {
        const taxRates = await this.resolveItemTaxRates(client, [
            ...new Set(records.map((record) => record.itemId)),
        ]);
        const taxNames = await this.gateway.taxNames(client, [
            ...new Set([...taxRates.values()].map((tax) => tax.taxId).filter((id) => !!id)),
        ]);
        const chainAt = ctx.withSpread
            ? records
                .map((record, index) => ({ record, index }))
                .filter(({ record }) => record.lineKind !== 'NO_PRICE' &&
                record.bucketId !== null &&
                record.priceScope === 'CHAIN' &&
                !(record.trackMrp && record.mrp === null))
            : [];
        const spread = chainAt.length
            ? await this.gateway.otherBranchStockCosts(client, {
                companyId: ctx.companyId,
                excludeBranchId: ctx.branchId,
                probes: chainAt.map(({ record }) => ({
                    itemId: record.itemId,
                    uomId: record.uomId,
                    mrp: record.mrp,
                    salePrice: record.salePrice,
                    taxPerc: taxRates.get(record.itemId)?.taxPerc ?? 0,
                })),
            })
            : [];
        const spreadAt = new Map(chainAt.map(({ index }, at) => [index, spread[at] ?? []]));
        return records.map((record, index) => {
            const tax = taxRates.get(record.itemId);
            return this.toLineRow(record, index + 1, tax, tax?.taxId ? (taxNames.get(tax.taxId.toLowerCase()) ?? null) : null, spreadOf(spreadAt.get(index) ?? []));
        });
    }
    async listBuckets(itemId, queryDto) {
        await this.assertCanEditPrices();
        this.assertCompanyAllowed(queryDto.companyId);
        await this.assertBranchOfCompany(queryDto.companyId, queryDto.branchId);
        await this.assertBranchAllowed(queryDto.branchId);
        const records = await this.gateway.listBuckets(itemId, queryDto.companyId, queryDto.branchId);
        return this.toGridRows(records, 0);
    }
    async saveBulk(dto, purchase) {
        await this.assertCanEditPrices();
        this.assertCompanyAllowed(dto.companyId);
        await this.assertBranchOfCompany(dto.companyId, dto.branchId);
        await this.assertBranchAllowed(dto.branchId);
        this.assertScopeAllowed(dto.scope ?? 'BRANCH');
        this.assertRowScopesAllowed(dto.rows);
        const via = dto.originMenuId ? await this.describeOriginMenu(dto.originMenuId) : null;
        const confirmed = dto.confirmed === true;
        const { policy, skipMrp } = await this.resolveSavePolicy(dto);
        const actor = (0, module_service_utils_1.resolveActor)(dto.userId, this.requestContext.getUserId());
        return this.prisma.$transaction(async (tx) => {
            if (purchase?.beforePrepare) {
                await purchase.beforePrepare(tx);
            }
            const prepared = await this.prepareBulk(tx, dto, {
                actor,
                policy,
                keepLineCost: true,
                menu30Rules: { skipMrp },
                ...(purchase?.ownCostOnly ? { ownCostOnly: purchase.ownCostOnly } : {}),
            });
            if (purchase) {
                await this.lockTargets(tx, prepared, { future: purchase.lockFuture === true });
                await purchase.afterPrepare(tx, prepared);
            }
            const fromPurchase = purchase ? { fromPurchase: purchase.fromPurchase } : {};
            if (prepared.belowCost.length &&
                (0, below_cost_policy_helper_1.resolveBelowCostAction)(policy, confirmed) === 'CONFIRM') {
                return { ...this.confirmResult(prepared, policy), ...fromPurchase };
            }
            const result = await this.writeBulkInTx(tx, prepared, {
                confirmed,
                via,
                policy,
                reason: purchase?.reason ?? null,
            });
            if (purchase) {
                await purchase.afterWrite(tx, result, prepared);
            }
            return { ...result, ...fromPurchase };
        });
    }
    async lockTargets(tx, prepared, opts = {}) {
        if (prepared.locked) {
            return;
        }
        const probes = prepared.candidates.map((candidate, index) => ({
            companyId: candidate.companyId,
            branchId: prepared.resolutions[index].targetBranchId,
            itemId: candidate.itemId,
            uomId: candidate.uomId,
            mrp: candidate.mrp,
            salePrice: candidate.salePrice,
        }));
        const found = await this.gateway.findPriceRows(tx, probes, prepared.scheduledFrom, { future: opts.future === true });
        const lined = new Set(found.filter((row) => !row.future).map((row) => row.index));
        await this.gateway.lockPriceKeys(tx, probes.filter((_, index) => !lined.has(index)).map((probe) => (0, price_bucket_gateway_1.priceKeyLockId)(probe)));
        await this.gateway.lockPriceRows(tx, found.map((row) => row.ipmId));
        prepared.locked = true;
        prepared.futureRows = found.filter((row) => row.future);
    }
    async prepareBulk(tx, dto, ctx) {
        const { from, scheduledFrom } = await this.resolveStartDay(tx, dto.effectiveFrom);
        const itemIds = dto.rows.map((row) => row.itemId);
        const taxRates = scheduledFrom
            ? await this.resolveItemTaxRates(tx, itemIds, dayDate(scheduledFrom))
            : await this.resolveItemTaxRates(tx, itemIds);
        const costs = await this.gateway.loadRowCosts(tx, dto.rows.map((row) => ({
            itemId: row.itemId,
            uomId: row.uomId,
            mrp: row.mrp ?? null,
            salePrice: row.salePrice ?? null,
        })), dto.companyId, dto.branchId, scheduledFrom, taxRates);
        this.assertUnitsBelong(dto.rows, costs);
        if (ctx.menu30Rules) {
            await this.assertLevelsPriced(tx, dto.rows, costs);
        }
        const candidates = dto.rows.map((row, index) => this.toCandidate(row, index, dto.companyId, ctx.actor, taxRates, costs[index], ctx));
        const resolutions = dto.rows.map((row) => (0, selling_price_scope_helper_1.resolveTargetScope)(row.scope ?? dto.scope ?? 'BRANCH', this.rowScopeOf(row), dto.branchId));
        this.assertOneRowPerBucket(candidates, resolutions);
        await this.assertNewLines(tx, dto, candidates, resolutions, costs, scheduledFrom);
        const levels = await this.gateway.priceLevels(tx);
        const levelNames = new Map(levels.map((level) => [level.level, level.name]));
        const activeLevels = ctx.activeLevels ?? levels.filter((level) => level.active).map((level) => level.level);
        const problems = this.gateway.validateRows(candidates, costs.map((cost) => cost.minPrice), { activeLevels, levelNames });
        const chainAt = resolutions
            .map((resolution, index) => ({ resolution, index }))
            .filter(({ resolution, index }) => resolution.targetScope === 'CHAIN' &&
            !(costs[index].trackMrp && candidates[index].mrp === null) &&
            candidates[index].ownCostOnly !== true)
            .map(({ index }) => index);
        if (chainAt.length) {
            const branches = await this.gateway.otherBranchStockCosts(tx, {
                companyId: dto.companyId,
                excludeBranchId: dto.branchId,
                onDate: from,
                probes: chainAt.map((index) => ({
                    itemId: candidates[index].itemId,
                    uomId: candidates[index].uomId,
                    mrp: candidates[index].mrp,
                    salePrice: candidates[index].salePrice,
                    taxPerc: taxRates.get(candidates[index].itemId)?.taxPerc ?? 0,
                })),
            });
            problems.push(...this.gateway.branchProblems(chainAt.map((index) => candidates[index]), branches, { activeLevels, levelNames }));
        }
        const blocking = problems.filter((problem) => !selling_price_bulk_types_1.CONFIRMABLE_VERDICTS.includes(problem.verdict));
        const aboveLineMrp = ctx.menu30Rules && !ctx.menu30Rules.skipMrp
            ? this.aboveLineMrp(dto.rows, candidates, costs, { activeLevels, levelNames })
            : [];
        if (blocking.length || aboveLineMrp.length) {
            this.throwProblems(blocking, 'These prices cannot be saved', aboveLineMrp);
        }
        const belowCost = problems.filter((problem) => problem.verdict === 'BELOW_COST');
        if (belowCost.length && (0, below_cost_policy_helper_1.resolveBelowCostAction)(ctx.policy, false) === 'ABORT') {
            this.throwProblems(belowCost, 'Prices below cost are not allowed (inventory.below_cost_price = restrict)');
        }
        return {
            dto,
            actor: ctx.actor,
            from,
            scheduledFrom,
            costs,
            taxRates,
            candidates,
            resolutions,
            problems,
            belowCost,
        };
    }
    confirmResult(prepared, policy) {
        return {
            saved: 0,
            effectiveFrom: prepared.from,
            rows: [],
            masterRowsSaved: 0,
            noStock: [],
            needsConfirm: true,
            problems: worded(prepared.belowCost),
            belowCostPolicy: policy,
        };
    }
    async writeBulkInTx(tx, prepared, opts) {
        const { dto, candidates, resolutions, scheduledFrom, belowCost, actor } = prepared;
        const { confirmed, via, policy } = opts;
        await this.lockTargets(tx, prepared);
        const applied = [];
        for (let index = 0; index < candidates.length; index += 1) {
            const confirmedHere = confirmed
                ? belowCost.filter((problem) => problem.lineNo === candidates[index].lineNo)
                : [];
            const reason = [
                opts.reason ?? null,
                confirmedHere.length
                    ? `Confirmed below cost: ${confirmedHere.map((p) => p.message).join('; ')}`
                    : null,
                via,
            ]
                .filter(Boolean)
                .join(' · ');
            applied.push(await this.applyBucketPrice(tx, candidates[index], resolutions[index], scheduledFrom, reason
                ? { ...price_change_log_types_1.PRICE_ORIGIN.CHANGE_SELLING_PRICE, reason }
                : price_change_log_types_1.PRICE_ORIGIN.CHANGE_SELLING_PRICE));
        }
        const ipmIds = applied.map((row) => row.ipmId);
        const shown = await this.gateway.loadRowCosts(tx, dto.rows.map((row) => ({
            itemId: row.itemId,
            uomId: row.uomId,
            mrp: row.mrp ?? null,
            salePrice: row.salePrice ?? null,
        })), dto.companyId, dto.branchId, scheduledFrom, prepared.taxRates);
        const noStock = await this.gateway.listNoStock(tx, ipmIds, dto.companyId, dto.branchId);
        const after = await this.auditWrites(tx, applied, {
            actor,
            confirmedBelowCost: confirmed ? belowCost : [],
            scheduledFrom,
            scopes: resolutions.map((resolution) => resolution.targetScope),
        });
        return {
            saved: ipmIds.length,
            effectiveFrom: prepared.from,
            rows: applied.map((row, index) => this.toSavedRow(row, after.get(row.ipmId), scheduledFrom, shown[index])),
            masterRowsSaved: 0,
            noStock,
            needsConfirm: false,
            problems: worded(prepared.problems),
            belowCostPolicy: policy,
        };
    }
    async currentMinPrices(tx, companyId, branchId, rows) {
        if (!rows.length)
            return [];
        const costs = await this.gateway.loadRowCosts(tx, rows.map((r) => ({ itemId: r.itemId, uomId: r.uomId, mrp: r.mrp, salePrice: null })), companyId, branchId);
        return costs.map((c) => (c.minPrice > 0 ? new client_1.Prisma.Decimal(c.minPrice) : null));
    }
    async currentSellA(tx, companyId, branchId, rows) {
        if (!rows.length)
            return [];
        const costs = await this.gateway.loadRowCosts(tx, rows.map((r) => ({ itemId: r.itemId, uomId: r.uomId, mrp: r.mrp, salePrice: null })), companyId, branchId);
        return costs.map((c) => (c.prices && c.prices[0] > 0 ? new client_1.Prisma.Decimal(c.prices[0]) : null));
    }
    buildSaveMessage(result) {
        if (result.needsConfirm) {
            return `${result.problems.length} price(s) are below cost. Confirm to save them.`;
        }
        const parts = [];
        if (result.saved) {
            const scheduled = result.rows.length > 0 && result.rows.every((row) => row.scheduled);
            parts.push(`${result.saved} price${result.saved === 1 ? '' : 's'} ` +
                (scheduled ? `scheduled from ${displayDay(result.effectiveFrom)}` : 'saved'));
        }
        if (!parts.length) {
            parts.push('Nothing to save');
        }
        if (result.noStock.length) {
            parts.push(`${result.noStock.length} ${result.noStock.length === 1 ? 'has' : 'have'} no stock on hand — the price applies when stock arrives`);
        }
        return `${parts.join(' · ')}.`;
    }
    async applyBucketPrice(tx, candidate, scope, scheduledFrom, origin = price_change_log_types_1.PRICE_ORIGIN.CHANGE_SELLING_PRICE) {
        const existing = await this.gateway.findBucketRowForUpdate(tx, candidate, scope, scheduledFrom);
        if (!existing) {
            return {
                ipmId: await this.writer.insertBucketPrice(tx, candidate, scope, scheduledFrom, origin),
                before: null,
                lineNo: candidate.lineNo,
                itemName: candidate.itemName,
            };
        }
        const [before] = (await this.gateway.snapshotRows(tx, [existing.ipmId])).values();
        if (!scheduledFrom || existing.effectiveFrom === scheduledFrom) {
            return {
                ipmId: await this.writer.updateBucketPrice(tx, existing.ipmId, candidate, origin),
                before: before ?? null,
                lineNo: candidate.lineNo,
                itemName: candidate.itemName,
            };
        }
        await this.writer.closePriceRowBefore(tx, existing.ipmId, scheduledFrom, candidate.actor, origin);
        return {
            ipmId: await this.writer.insertSplitPrice(tx, existing.ipmId, candidate, { from: scheduledFrom, to: existing.effectiveTo }, origin),
            before: null,
            lineNo: candidate.lineNo,
            itemName: candidate.itemName,
            closed: { ipmId: existing.ipmId, before: before ?? null },
        };
    }
    async listSchedule(queryDto) {
        await this.assertCanEditPrices();
        this.assertCompanyAllowed(queryDto.companyId);
        await this.assertBranchOfCompany(queryDto.companyId, queryDto.branchId);
        await this.assertBranchAllowed(queryDto.branchId);
        const records = await this.gateway.listScheduled(queryDto.companyId, queryDto.branchId, queryDto.itemId);
        const taxByDay = new Map();
        for (const day of new Set(records.map((record) => record.effectiveFrom))) {
            taxByDay.set(day, await this.resolveItemTaxRates(this.prisma, records.filter((record) => record.effectiveFrom === day).map((record) => record.itemId), dayDate(day)));
        }
        return records.map((record, index) => {
            const tax = taxByDay.get(record.effectiveFrom)?.get(record.itemId);
            const row = this.toGridRow(record, index + 1, tax);
            return {
                ...row,
                effectiveFrom: record.effectiveFrom,
                effectiveTo: record.effectiveTo,
                previous: record.previous && {
                    bucketId: record.previous.bucketId,
                    priceScope: record.previous.priceScope,
                    levels: selling_price_bulk_types_1.PRICE_LEVELS.map((level) => (0, selling_price_math_helper_1.recomputeLevel)(level, record.previous.prices[level - 1], row.taxPerc, row.costRate)),
                },
            };
        });
    }
    async cancelSchedule(ipmId) {
        await this.assertCanEditPrices();
        this.assertCompanyAllowed(null);
        const work = this.requestContext.getCompanyId();
        const actor = (0, module_service_utils_1.resolveActor)(undefined, this.requestContext.getUserId());
        return this.prisma.$transaction(async (tx) => {
            const notFound = () => (0, module_service_utils_1.throwStockNotFound)('Scheduled price not found', 'ipmId', `No live price row ${ipmId}.`, stock_error_codes_1.StockErrorCode.PRICE_SCHEDULE_NOT_FOUND);
            const owner = await this.gateway.scheduledRowOwner(tx, ipmId);
            if (!owner ||
                owner.isDeleted ||
                (owner.companyId !== null && owner.companyId.toLowerCase() !== work.toLowerCase()) ||
                (owner.branchId !== null && !(await this.gateway.branchOfCompany(tx, work, owner.branchId)))) {
                notFound();
            }
            const row = await this.gateway.lockScheduledRow(tx, ipmId);
            if (!row || row.isDeleted) {
                notFound();
            }
            if (row.started) {
                (0, module_service_utils_1.throwStockConflict)('This price is already in force', [
                    {
                        field: 'ipmId',
                        code: stock_error_codes_1.StockErrorCode.PRICE_SCHEDULE_STARTED,
                        message: `The price started on ${displayDay(row.effectiveFrom)}; bills may already carry ` +
                            'it. Save a new price instead.',
                    },
                ]);
            }
            if (row.branchId === null) {
                this.assertScopeAllowed('CHAIN');
            }
            else {
                await this.assertBranchAllowed(row.branchId, 'ipmId');
            }
            const previous = await this.gateway.findRowBeforeForUpdate(tx, ipmId);
            const ids = previous ? [ipmId, previous.ipmId] : [ipmId];
            const before = await this.gateway.snapshotRows(tx, ids);
            const origin = {
                ...price_change_log_types_1.PRICE_ORIGIN.CHANGE_SELLING_PRICE,
                reason: `The price scheduled from ${displayDay(row.effectiveFrom)} was cancelled`,
            };
            await this.writer.softDeletePriceRow(tx, ipmId, actor, origin);
            if (previous) {
                await this.writer.extendPriceRowTo(tx, previous.ipmId, row.effectiveTo, actor, origin);
            }
            const after = await this.gateway.snapshotRows(tx, ids);
            const from = displayDay(row.effectiveFrom);
            const displayName = await this.describeRow(tx, after.get(ipmId) ?? null);
            await this.auditLogService.logEntityChange({
                action: 'cancel',
                tableName: ITEM_PRICE_TABLE_NAME,
                screenName: ITEM_PRICE_AUDIT_SCREEN_NAME,
                screenType: 'master',
                pk: ipmId,
                displayName,
                originalRecord: before.get(ipmId) ?? null,
                modifiedRecord: after.get(ipmId) ?? null,
                userId: actor,
                notes: `${AUDIT_SCREEN_NAME} (menu 30) — the price scheduled from ${from} cancelled`,
            }, tx);
            if (previous) {
                await this.auditLogService.logEntityChange({
                    action: 'update',
                    tableName: ITEM_PRICE_TABLE_NAME,
                    screenName: ITEM_PRICE_AUDIT_SCREEN_NAME,
                    screenType: 'master',
                    pk: previous.ipmId,
                    displayName,
                    originalRecord: before.get(previous.ipmId) ?? null,
                    modifiedRecord: after.get(previous.ipmId) ?? null,
                    userId: actor,
                    notes: `${AUDIT_SCREEN_NAME} (menu 30) — runs to ${displayDay(row.effectiveTo)} again: ` +
                        `the price scheduled from ${from} was cancelled`,
                }, tx);
            }
            return {
                bucketId: ipmId,
                restoredId: previous?.ipmId ?? null,
                restoredTo: previous ? row.effectiveTo : null,
            };
        });
    }
    async auditWrites(tx, applied, context) {
        const after = await this.gateway.snapshotRows(tx, [
            ...applied.map((row) => row.ipmId),
            ...applied.flatMap((row) => (row.closed ? [row.closed.ipmId] : [])),
        ]);
        const fromLabel = context.scheduledFrom ? `, from ${displayDay(context.scheduledFrom)}` : '';
        const writer = context.writer ?? `${AUDIT_SCREEN_NAME} (menu 30)`;
        for (const [index, row] of applied.entries()) {
            const scopeLabel = context.scopeLabels?.[index] ?? (context.scopes[index] === 'CHAIN' ? 'all branches' : 'this branch');
            const modified = after.get(row.ipmId) ?? null;
            const confirmed = context.confirmedBelowCost.filter((p) => p.lineNo === row.lineNo);
            const displayName = `${row.itemName} · ${this.describeBucket(modified)}`;
            if (row.closed) {
                await this.auditLogService.logEntityChange({
                    action: 'update',
                    tableName: ITEM_PRICE_TABLE_NAME,
                    screenName: ITEM_PRICE_AUDIT_SCREEN_NAME,
                    screenType: 'master',
                    pk: row.closed.ipmId,
                    displayName,
                    originalRecord: row.closed.before,
                    modifiedRecord: after.get(row.closed.ipmId) ?? null,
                    userId: context.actor,
                    notes: `${writer}, ${scopeLabel} — ends the day before the new price${fromLabel}`,
                }, tx);
            }
            await this.auditLogService.logEntityChange({
                action: row.before ? 'update' : 'New',
                tableName: ITEM_PRICE_TABLE_NAME,
                screenName: ITEM_PRICE_AUDIT_SCREEN_NAME,
                screenType: 'master',
                pk: row.ipmId,
                displayName,
                originalRecord: row.before,
                modifiedRecord: modified,
                userId: context.actor,
                notes: `${writer}, ${scopeLabel}${fromLabel}` +
                    (confirmed.length
                        ? ` — confirmed below cost: ${confirmed.map((p) => p.message).join('; ')}`
                        : ''),
            }, tx);
        }
        return after;
    }
    describeBucket(row) {
        const amount = (value) => (typeof value === 'number' ? value : null);
        const mrp = amount(row?.ipm_bucket_mrp);
        const salePrice = amount(row?.ipm_bucket_sp);
        const bucket = [
            mrp !== null ? `MRP ${mrp}` : null,
            salePrice !== null ? `sale price ${salePrice}` : null,
        ].filter(Boolean);
        return bucket.length ? bucket.join(', ') : 'headline';
    }
    async describeRow(tx, row) {
        const itemId = typeof row?.ipm_item_id === 'string' ? row.ipm_item_id : null;
        const item = itemId
            ? await tx.itemMaster.findUnique({ where: { itemId }, select: { itemNameEn: true } })
            : null;
        return `${item?.itemNameEn ?? itemId ?? ''} · ${this.describeBucket(row)}`;
    }
    async resolveStartDay(tx, sent) {
        const { today, latest } = await this.gateway.calendar(tx);
        const from = sent ?? today;
        if (from < today) {
            (0, module_service_utils_1.throwStockBadRequest)('These prices cannot be saved', [
                {
                    field: 'effectiveFrom',
                    code: stock_error_codes_1.StockErrorCode.PRICE_FROM_IN_PAST,
                    message: `${displayDay(from)} is in the past. A price can start today ` +
                        `(${displayDay(today)}) or later; bills already made keep their prices.`,
                },
            ]);
        }
        if (from > latest) {
            (0, module_service_utils_1.throwStockBadRequest)('These prices cannot be saved', [
                {
                    field: 'effectiveFrom',
                    code: stock_error_codes_1.StockErrorCode.PRICE_FROM_TOO_FAR,
                    message: `${displayDay(from)} is more than a year ahead (latest ${displayDay(latest)}). Check the year.`,
                },
            ]);
        }
        return { from, scheduledFrom: from > today ? from : undefined };
    }
    toSavedRow(row, stored, scheduledFrom, shown) {
        const day = (value) => (typeof value === 'string' ? value.slice(0, 10) : '');
        return {
            lineNo: row.lineNo,
            bucketId: row.ipmId,
            scheduled: scheduledFrom !== undefined,
            effectiveFrom: day(stored?.ipm_effective_from),
            effectiveTo: day(stored?.ipm_effective_to),
            costRate: shown?.costRate ?? 0,
            costWot: shown?.costWot ?? 0,
            costBasis: shown?.costBasis ?? null,
        };
    }
    assertScopeAllowed(scope) {
        if (scope !== 'CHAIN' || (0, selling_price_bulk_types_1.isHqUserType)(this.requestContext.getUserType())) {
            return;
        }
        (0, module_service_utils_1.throwStockForbidden)('These prices cannot be saved', [
            {
                field: 'scope',
                code: stock_error_codes_1.StockErrorCode.PRICE_CHAIN_HQ_ONLY,
                message: 'Only an HQ user may save prices for all branches. Save at This branch scope instead.',
            },
        ]);
    }
    assertRowScopesAllowed(rows, fieldOf = (lineNo) => `rows.${lineNo}.scope`) {
        if ((0, selling_price_bulk_types_1.isHqUserType)(this.requestContext.getUserType())) {
            return;
        }
        const wrong = rows
            .map((row, index) => ({ row, index }))
            .filter(({ row }) => row.scope === 'CHAIN');
        if (!wrong.length) {
            return;
        }
        (0, module_service_utils_1.throwStockForbidden)('These prices cannot be saved', wrong.map(({ row, index }) => ({
            field: fieldOf(row.lineNo ?? index + 1, index),
            code: stock_error_codes_1.StockErrorCode.PRICE_CHAIN_HQ_ONLY,
            message: `Line ${row.lineNo ?? index + 1}: only an HQ user may save prices for all branches. ` +
                "Save it as this branch's own line instead.",
        })));
    }
    async assertBranchAllowed(branchId, field = 'branchId') {
        if ((0, selling_price_bulk_types_1.isHqUserType)(this.requestContext.getUserType())) {
            return;
        }
        const own = await this.ownBranchId();
        if (own !== null && own === branchId.toLowerCase()) {
            return;
        }
        (0, module_service_utils_1.throwStockForbidden)("Another branch's prices need head office", [
            {
                field,
                code: stock_error_codes_1.StockErrorCode.PRICE_BRANCH_HQ_ONLY,
                message: own
                    ? `Only head office may see or change another branch's prices (branch ${branchId}). Work on your own branch.`
                    : 'This login has no branch of its own (no device branch, no branch on the user), so only head office may work on prices.',
            },
        ]);
    }
    assertCompanyAllowed(companyId, field = 'companyId') {
        const work = this.requestContext.getCompanyId();
        if (!work) {
            (0, module_service_utils_1.throwStockForbidden)('This login has no company', [
                {
                    field: 'usrCompanyId',
                    code: auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED,
                    message: 'This login works in no company (no home company, and none picked at login), so it ' +
                        'cannot see or change prices. Ask the admin to set its company.',
                },
            ]);
        }
        if (companyId === null || companyId.toLowerCase() === work.toLowerCase()) {
            return;
        }
        (0, module_service_utils_1.throwStockForbidden)("Another company's prices", [
            {
                field,
                code: auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED,
                message: `Company ${companyId} is not the company this login works in (${work}): its prices ` +
                    'cannot be seen or changed from here.',
            },
        ]);
    }
    async assertBranchOfCompany(companyId, branchId, field = 'branchId') {
        if (!branchId || (await this.gateway.branchOfCompany(this.prisma, companyId, branchId))) {
            return;
        }
        (0, module_service_utils_1.throwStockForbidden)("Another company's branch", [
            {
                field,
                code: auth_error_codes_1.AuthErrorCode.BRANCH_NOT_ALLOWED,
                message: `Branch ${branchId} is not a branch of company ${companyId}: its prices cannot be seen ` +
                    'or changed from here.',
            },
        ]);
    }
    async assertLevelsPriced(tx, rows, costs) {
        const empty = [];
        const unpriced = [];
        rows.forEach((row, index) => {
            const levels = row.levels ?? [];
            if (!levels.length) {
                empty.push({ index });
                return;
            }
            for (const level of levels) {
                const price = level.price ?? null;
                if (price === null || !(price > 0)) {
                    unpriced.push({ index, level: level.level, price });
                }
            }
        });
        if (!empty.length && !unpriced.length) {
            return;
        }
        const names = new Map((await this.gateway.priceLevels(tx)).map((level) => [level.level, level.name]));
        const of = (index) => {
            const n = rows[index].lineNo ?? index + 1;
            const item = costs[index]?.itemName ?? '';
            const unit = costs[index]?.unitName ?? '';
            return { n, item, unit, at: `Line ${n} · ${item}${unit ? ` · ${unit}` : ''}` };
        };
        const errors = [
            ...empty.map(({ index }) => {
                const { n, item, unit, at } = of(index);
                return {
                    field: `rows.${n}.levels`,
                    code: stock_error_codes_1.StockErrorCode.PRICE_NO_LEVELS,
                    message: `${at}: no level has a price. Type a price above 0.`,
                    lineNo: n,
                    itemId: rows[index].itemId,
                    uomId: rows[index].uomId,
                    params: { n, item, unit },
                };
            }),
            ...unpriced.map(({ index, level, price }) => {
                const { n, item, unit, at } = of(index);
                const name = names.get(level) ?? `Level ${level}`;
                return {
                    field: `rows.${n}.levels.${level}.price`,
                    code: stock_error_codes_1.StockErrorCode.PRICE_ZERO,
                    message: `${at}: the ${name} price ` +
                        (price === null ? 'is missing' : `cannot be ${new client_1.Prisma.Decimal(price).toFixed(2)}`) +
                        ' — type a price above 0.',
                    lineNo: n,
                    level,
                    itemId: rows[index].itemId,
                    uomId: rows[index].uomId,
                    price,
                    params: {
                        n,
                        item,
                        unit,
                        level: name,
                        ...(price === null ? {} : { price: new client_1.Prisma.Decimal(price).toFixed(2) }),
                    },
                };
            }),
        ];
        (0, module_service_utils_1.throwStockUnprocessable)('These prices cannot be saved', errors);
    }
    aboveLineMrp(rows, candidates, costs, opts) {
        const errors = [];
        candidates.forEach((candidate, index) => {
            const cost = costs[index];
            if (candidate.mrp !== null) {
                return;
            }
            const sent = rows[index].maxPrice;
            const own = cost.storedMaxPrice ?? null;
            const from = sent !== undefined && sent !== null
                ? 'SENT'
                : (own ?? 0) > 0 || candidate.salePrice === null
                    ? 'STORED'
                    : 'HEADLINE';
            const raw = from === 'SENT' ? sent : from === 'STORED' ? own : (cost.headlineMaxPrice ?? null);
            if (raw === null || raw === undefined) {
                return;
            }
            const mrp = new client_1.Prisma.Decimal(raw);
            if (!mrp.greaterThan(0)) {
                return;
            }
            const unit = cost.unitName ?? candidate.unitName ?? '';
            const at = `Line ${candidate.lineNo} · ${candidate.itemName}${unit ? ` · ${unit}` : ''}`;
            const itemCard = cost.trackMrp && candidate.salePrice === null && from === 'STORED';
            const ownPrices = cost.exactLine ? cost.prices : undefined;
            const shownMrp = new client_1.Prisma.Decimal(cost.storedMaxPrice ?? 0);
            const mrpMoved = from === 'SENT' && !mrp.toDecimalPlaces(2).equals(shownMrp.toDecimalPlaces(2));
            const sentLevels = new Set(candidate.levels.map((level) => level.level));
            const judged = [
                ...candidate.levels.map((level) => ({ level: level.level, price: level.price })),
                ...(mrpMoved && ownPrices
                    ? ownPrices
                        .map((price, at0) => ({ level: at0 + 1, price }))
                        .filter((level) => !sentLevels.has(level.level) && level.price > 0)
                    : []),
            ];
            for (const level of judged) {
                if (!opts.activeLevels.includes(level.level)) {
                    continue;
                }
                const price = new client_1.Prisma.Decimal(level.price);
                if (!price.greaterThan(mrp)) {
                    continue;
                }
                const stored = ownPrices?.[level.level - 1];
                if (!mrpMoved &&
                    stored !== undefined &&
                    price.toDecimalPlaces(2).equals(new client_1.Prisma.Decimal(stored).toDecimalPlaces(2))) {
                    continue;
                }
                const name = opts.levelNames.get(level.level) ?? `Level ${level.level}`;
                const above = itemCard
                    ? `the item's MRP ${mrp.toFixed(2)} (typed on the item card)`
                    : `the MRP ${mrp.toFixed(2)}`;
                errors.push({
                    field: `rows.${candidate.lineNo}.levels.${level.level}.price`,
                    code: stock_error_codes_1.StockErrorCode.PRICE_ABOVE_MRP,
                    rule: 'TYPED_MRP',
                    message: `${at}: ${name} ${price.toFixed(2)} is above ${above}. Lower the price, or correct the MRP.`,
                    lineNo: candidate.lineNo,
                    level: level.level,
                    itemId: candidate.itemId,
                    uomId: candidate.uomId,
                    price: level.price,
                    mrp: mrp.toNumber(),
                    mrpFrom: from,
                    mrpMoved,
                    params: {
                        n: candidate.lineNo,
                        item: candidate.itemName,
                        unit,
                        level: name,
                        price: price.toFixed(2),
                        mrp: mrp.toFixed(2),
                    },
                });
            }
        });
        return errors;
    }
    async ownBranchId() {
        const loggedIn = this.requestContext.getBranchId();
        if (loggedIn) {
            return loggedIn.toLowerCase();
        }
        const userId = this.requestContext.getUserId();
        const own = userId ? await this.gateway.userBranchId(this.prisma, userId) : null;
        return own ? own.toLowerCase() : null;
    }
    async assertNewLines(tx, dto, candidates, resolutions, costs, scheduledFrom) {
        const fresh = dto.rows
            .map((row, index) => ({ row, index }))
            .filter(({ row }) => row.isNew === true);
        if (!fresh.length) {
            return;
        }
        const noMrp = fresh.filter(({ row, index }) => costs[index].trackMrp && !(row.mrp !== undefined && row.mrp !== null && row.mrp > 0));
        if (noMrp.length) {
            (0, module_service_utils_1.throwStockUnprocessable)('These prices cannot be saved', noMrp.map(({ index }) => ({
                field: `rows.${candidates[index].lineNo}.mrp`,
                code: stock_error_codes_1.StockErrorCode.PRICE_BUCKET_MRP_ZERO,
                message: `Line ${candidates[index].lineNo}: ${candidates[index].itemName} is tracked by MRP, so a ` +
                    'new line needs the MRP printed on its stock (above 0).',
            })));
        }
        const labels = await this.gateway.branchLabels(tx, [dto.branchId]);
        const errors = [];
        for (const { index } of fresh) {
            const candidate = candidates[index];
            const found = await this.gateway.findBucketRowForUpdate(tx, candidate, resolutions[index], scheduledFrom);
            if (!found) {
                continue;
            }
            const branch = resolutions[index].targetBranchId === null
                ? 'All branches'
                : (labels.get(dto.branchId.toLowerCase()) ?? 'this branch');
            const mrp = candidate.mrp !== null
                ? `MRP ${candidate.mrp.toFixed(2)}`
                : candidate.salePrice !== null
                    ? `sold at ${candidate.salePrice.toFixed(2)}`
                    : '';
            const unit = candidate.unitName ?? '';
            errors.push({
                field: `rows.${candidate.lineNo}`,
                code: stock_error_codes_1.StockErrorCode.PRICE_LINE_EXISTS,
                message: (`Line ${candidate.lineNo}: ${candidate.itemName} ${unit} ${mrp} already has a price line ` +
                    `for ${branch} (${found.ipmId}). Type the prices on that line.`).replace(/\s+/g, ' '),
                params: { unit, mrp, branch, n: candidate.lineNo, item: candidate.itemName },
                existingIpmId: found.ipmId,
            });
        }
        if (errors.length) {
            (0, module_service_utils_1.throwStockUnprocessable)('These prices cannot be saved', errors);
        }
    }
    async backToAllBranches(dto) {
        await this.assertCanEditPrices();
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId(),
            menuId: price_change_log_types_1.PRICE_MENU_ID.CHANGE_SELLING_PRICE,
            right: 'delete',
            codePrefix: 'STOCK_PRICE',
            action: "remove a branch's own price (Back to all branches)",
        });
        this.assertCompanyAllowed(dto.companyId);
        await this.assertBranchOfCompany(dto.companyId, dto.branchId);
        await this.assertBranchAllowed(dto.branchId);
        const actor = (0, module_service_utils_1.resolveActor)(undefined, this.requestContext.getUserId());
        return this.prisma.$transaction(async (tx) => {
            const named = await this.gateway.lockPriceRow(tx, dto.ipmId);
            if (!named ||
                (named.companyId !== null && named.companyId.toLowerCase() !== dto.companyId.toLowerCase())) {
                (0, module_service_utils_1.throwStockNotFound)('Price line not found', 'ipmId', `No price line ${dto.ipmId} of this company. Load the item again.`, stock_error_codes_1.StockErrorCode.ITEM_PRICE_NOT_FOUND);
            }
            if (named.branchId === null) {
                (0, module_service_utils_1.throwStockUnprocessable)('This line is the price for all branches', [
                    {
                        field: 'ipmId',
                        code: stock_error_codes_1.StockErrorCode.PRICE_BACK_NOT_OWN,
                        message: 'This line is the price for all branches, so there is nothing to go back to. Pick a ' +
                            "branch's own line.",
                    },
                ]);
            }
            await this.assertBranchAllowed(named.branchId, 'ipmId');
            if (named.branchId.toLowerCase() !== dto.branchId.toLowerCase()) {
                (0, module_service_utils_1.throwStockUnprocessable)("This line is another branch's own price", [
                    {
                        field: 'ipmId',
                        code: stock_error_codes_1.StockErrorCode.PRICE_BACK_NOT_OWN,
                        rule: 'OTHER_BRANCH',
                        message: `Line ${dto.ipmId} is the own price of branch ${named.branchId}, not of branch ${dto.branchId}.`,
                    },
                ]);
            }
            const rows = await this.gateway.liveOwnRowsOfKey(tx, named);
            if (!rows.length) {
                (0, module_service_utils_1.throwStockNotFound)('Price line not found', 'ipmId', `Branch ${dto.branchId} has no live own line of that key any more. Load the item again.`, stock_error_codes_1.StockErrorCode.ITEM_PRICE_NOT_FOUND);
            }
            const ids = rows.map((row) => row.ipmId);
            const after = await this.gateway.priceAfterRemoval(tx, {
                companyId: dto.companyId,
                branchId: named.branchId,
                itemId: named.itemId,
                uomId: named.uomId,
                keyMrp: named.keyMrp,
                keySp: named.keySp,
                excludeIds: ids,
            });
            const labels = await this.gateway.branchLabels(tx, [named.branchId]);
            const branch = labels.get(named.branchId.toLowerCase()) ?? named.branchId;
            if (!after) {
                (0, module_service_utils_1.throwStockUnprocessable)('No price would be left', [
                    {
                        field: 'ipmId',
                        code: stock_error_codes_1.StockErrorCode.PRICE_BACK_NOTHING_LEFT,
                        message: `Without this line, ${named.itemName} ${named.unitName ?? ''} would have no price at ` +
                            `${branch}. Set an All branches price first, or keep this line.`,
                        params: { item: named.itemName, unit: named.unitName ?? '', branch },
                    },
                ]);
            }
            const before = await this.gateway.snapshotRows(tx, ids);
            const origin = {
                ...price_change_log_types_1.PRICE_ORIGIN.CHANGE_SELLING_PRICE,
                reason: 'Back to all branches',
            };
            for (const id of ids) {
                await this.writer.softDeletePriceRow(tx, id, actor, origin);
            }
            const snapshot = await this.gateway.snapshotRows(tx, ids);
            for (const id of ids) {
                const stored = snapshot.get(id) ?? null;
                await this.auditLogService.logEntityChange({
                    action: 'cancel',
                    tableName: ITEM_PRICE_TABLE_NAME,
                    screenName: ITEM_PRICE_AUDIT_SCREEN_NAME,
                    screenType: 'master',
                    pk: id,
                    displayName: `${named.itemName} · ${this.describeBucket(stored)}`,
                    originalRecord: before.get(id) ?? null,
                    modifiedRecord: stored,
                    userId: actor,
                    notes: `${AUDIT_SCREEN_NAME} (menu 30) — back to all branches: ${branch} reads the ` +
                        'All branches price again',
                }, tx);
            }
            return {
                removed: ids.length,
                removedIds: ids,
                nowPricedBy: {
                    lineKind: lineKindOfKey(after.keyMrp, after.keySp),
                    branchId: after.branchId,
                    ipmId: after.ipmId,
                    prices: after.prices,
                },
            };
        });
    }
    async assertCanEditPrices() {
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId(),
            menuId: price_change_log_types_1.PRICE_MENU_ID.CHANGE_SELLING_PRICE,
            right: 'edit',
            codePrefix: 'STOCK_PRICE',
            action: 'change selling prices',
        });
    }
    async describeOriginMenu(menuId) {
        const [menu] = await this.prisma.$queryRaw `
      SELECT menu_name FROM fixed.menu_master WHERE menu_id = ${menuId}::int`;
        const name = menu?.menu_name.replace(/&/g, '').trim();
        return name ? `via ${name} (menu ${menuId})` : `via menu ${menuId}`;
    }
    async resolveSavePolicy(dto) {
        const effective = await this.appSettingValueService.resolveEffective({
            companyId: dto.companyId,
            branchId: dto.branchId,
            deviceId: this.requestContext.getDeviceId() ?? undefined,
            userId: dto.userId ?? this.requestContext.getUserId() ?? undefined,
        });
        return { policy: (0, below_cost_policy_helper_1.resolveBelowCostPolicy)(effective), skipMrp: (0, below_cost_policy_helper_1.resolveSkipMrp)(effective) };
    }
    rowScopeOf(row) {
        return row.priceScope ?? null;
    }
    assertUnitsBelong(rows, costs) {
        const wrong = rows
            .map((row, index) => ({ row, index }))
            .filter(({ index }) => !costs[index].uomBelongs);
        if (!wrong.length) {
            return;
        }
        (0, module_service_utils_1.throwStockUnprocessable)('These prices cannot be saved', wrong.map(({ row, index }) => ({
            field: `rows.${row.lineNo ?? index + 1}`,
            code: stock_error_codes_1.StockErrorCode.PRICE_UNIT_NOT_OF_ITEM,
            message: `Line ${row.lineNo ?? index + 1}: unit ${row.uomId} is not one of item ${row.itemId}'s units.`,
        })));
    }
    assertOneRowPerBucket(candidates, resolutions) {
        const firstAt = new Map();
        candidates.forEach((candidate, index) => {
            const key = [
                candidate.itemId,
                candidate.uomId,
                resolutions[index].targetBranchId ?? '',
                candidate.mrp ?? '',
                candidate.salePrice ?? '',
            ].join('|');
            const first = firstAt.get(key);
            if (first !== undefined) {
                (0, module_service_utils_1.throwStockUnprocessable)('These prices cannot be saved', [
                    {
                        field: `rows.${candidate.lineNo}`,
                        code: stock_error_codes_1.StockErrorCode.PRICE_DUPLICATE_BUCKET,
                        message: `Lines ${candidates[first].lineNo} and ${candidate.lineNo} price the same bucket of ` +
                            `${candidate.itemName || candidate.itemId} at the same scope. Keep one of them.`,
                    },
                ]);
            }
            firstAt.set(key, index);
        });
    }
    toCandidate(row, index, companyId, actor, taxRates, cost, ctx) {
        const taxPerc = taxRates.get(row.itemId)?.taxPerc ?? 0;
        const key = (0, stock_voucher_posting_helper_1.bucketKeyFor)(cost, { mrp: row.mrp ?? null, salePrice: row.salePrice ?? null });
        const kept = ctx?.keepCost && row.costPrice !== undefined && row.costPrice !== null
            ? ctx.keepCost(index, row, key)
            : null;
        const keyedCost = kept ? kept.costRate : (row.costPrice ?? null);
        const lineCost = keyedCost === null &&
            ctx?.keepLineCost &&
            cost.lineCost !== undefined &&
            cost.lineCost !== null &&
            cost.lineCost > 0
            ? cost.lineCost
            : null;
        const ownCostOnly = keyedCost !== null && ctx?.ownCostOnly?.(index, row, key, cost) === true;
        const stockCost = ownCostOnly ? null : (0, stock_cost_reader_1.stockCostWithGst)(cost.stockCostWot, taxPerc);
        const fromStock = keyedCost === null && lineCost === null && ctx?.keepLineCost === true;
        const costRate = keyedCost ?? lineCost ?? (fromStock ? (stockCost ?? 0) : cost.costRate);
        const costWot = kept
            ? kept.costWot
            : keyedCost !== null
                ? (0, selling_price_math_helper_1.exclusiveOfTax)(keyedCost, taxPerc)
                : lineCost !== null
                    ? cost.lineCostWot !== undefined && cost.lineCostWot !== null && cost.lineCostWot > 0
                        ? cost.lineCostWot
                        : (0, selling_price_math_helper_1.exclusiveOfTax)(lineCost, taxPerc)
                    : fromStock
                        ? stockCost === null
                            ? 0
                            : cost.stockCostWot !== undefined && cost.stockCostWot !== null && cost.stockCostWot > 0
                                ? cost.stockCostWot
                                : (0, selling_price_math_helper_1.exclusiveOfTax)(stockCost, taxPerc)
                        : cost.costWot;
        const ownCost = keyedCost !== null
            ? keyedCost
            : ctx !== undefined && cost.lineCost !== undefined && cost.lineCost !== null && cost.lineCost > 0
                ? cost.lineCost
                : null;
        const judgeCost = ownCost !== null || stockCost !== null
            ? Math.max(ownCost ?? 0, stockCost ?? 0)
            : cost.trackMrp
                ? 0
                : costRate;
        const step = row.roundOff ?? cost.lineRoundOff ?? 0;
        return {
            lineNo: row.lineNo ?? index + 1,
            companyId,
            itemId: row.itemId,
            uomId: row.uomId,
            itemCode: cost.itemCode,
            itemName: cost.itemName,
            bucketId: row.bucketId ?? null,
            mrp: key.mrp,
            salePrice: key.salePrice,
            minPrice: row.minPrice ?? null,
            roundOff: row.roundOff ?? null,
            costRate,
            costWot,
            actor,
            judgeCost,
            ownCost,
            stockCost,
            ...(ownCostOnly ? { ownCostOnly: true } : {}),
            unitName: cost.unitName ?? null,
            ...(row.profitType !== undefined && row.profitType !== null
                ? { profitType: row.profitType }
                : {}),
            ...(row.maxPrice !== undefined && row.maxPrice !== null ? { maxPrice: row.maxPrice } : {}),
            levels: row.levels.map((level) => {
                const value = (0, selling_price_math_helper_1.recomputeLevel)(level.level, level.price ?? 0, taxPerc, costRate);
                const sent = level.markupPerc;
                const keep = sent !== undefined &&
                    sent !== null &&
                    (0, selling_price_math_helper_1.markupReproduces)(costRate, sent, step, value.price);
                return {
                    level: value.level,
                    price: value.price,
                    priceWot: value.priceWot,
                    markupPerc: keep ? Math.round(sent * 1e6) / 1e6 : value.markupPerc,
                };
            }),
        };
    }
    toLineRow(record, lineNo, tax, taxName, otherBranchesStockCost) {
        const row = this.toGridRow(record, lineNo, tax);
        return {
            ...row,
            levels: row.levels.map((level, index) => ({
                ...level,
                storedMarkupPerc: record.storedMarkups[index] ?? null,
            })),
            lineKind: record.lineKind,
            lineCost: record.lineCost,
            lineCostWot: record.lineCostWot,
            stockCost: (0, stock_cost_reader_1.stockCostWithGst)(record.stockCostWot, tax?.taxPerc ?? 0),
            stockCostWot: record.stockCostWot,
            stockCostBasis: record.stockCostBasis,
            otherBranchesStockCost,
            profitType: record.profitType,
            companyId: record.companyId,
            companyName: record.companyName,
            branchId: record.branchId,
            branchName: record.branchName,
            unitFactor: record.unitFactor,
            unitSlNo: record.unitSlNo,
            isDefaultUnit: record.isDefaultUnit,
            itemGroupName: record.itemGroupName,
            taxName,
            trackPresetName: record.trackPresetName,
            trackMrp: record.trackMrp,
            trackSalePrice: record.trackSalePrice,
            itemCompanyId: record.itemCompanyId,
            itemStockQty: record.itemStockQty,
            itemStockUnit: record.itemStockUnit,
        };
    }
    async toGridRows(records, offset) {
        const taxRates = await this.resolveItemTaxRates(this.prisma, records.map((record) => record.itemId));
        return records.map((record, index) => this.toGridRow(record, offset + index + 1, taxRates.get(record.itemId)));
    }
    toGridRow(record, lineNo, tax) {
        const taxPerc = tax?.taxPerc ?? 0;
        const costRate = (0, stock_cost_reader_1.stockFirstCostRate)(record, taxPerc);
        return {
            lineNo,
            itemId: record.itemId,
            itemCode: record.itemCode,
            barcode: record.barcode,
            itemName: record.itemName,
            uomId: record.uomId,
            unitName: record.unitName,
            stockQty: record.stockQty,
            mrp: record.mrp,
            salePrice: record.salePrice,
            maxPrice: record.maxPrice,
            priceSource: record.priceSource,
            priceScope: record.priceScope,
            bucketId: record.bucketId,
            costRate,
            costWot: record.costWot,
            costBasis: record.costBasis,
            minPrice: record.minPrice,
            roundOff: record.roundOff,
            taxPerc,
            inclTax: tax?.inclTax ?? false,
            hasCess: tax?.hasCess ?? false,
            levels: selling_price_bulk_types_1.PRICE_LEVELS.map((level) => (0, selling_price_math_helper_1.recomputeLevel)(level, record.prices[level - 1], taxPerc, costRate)),
        };
    }
    throwProblems(problems, message, extra = []) {
        (0, module_service_utils_1.throwStockUnprocessable)(message, [...problems.map((problem) => ({
                field: `rows.${problem.lineNo}`,
                code: PRICE_VERDICT_CODES[problem.verdict],
                message: `Line ${problem.lineNo}: ${problem.message}`,
                ...(problem.rule ? { rule: problem.rule } : {}),
                ...(problem.params ? { params: problem.params } : {}),
                ...(problem.branchId ? { branchId: problem.branchId, branchName: problem.branchName } : {}),
                ...(problem.level !== null ? { level: problem.level } : {}),
            })), ...extra]);
    }
    async resolveItemTaxRates(tx, itemIds, asOf = new Date()) {
        return (0, item_tax_rate_helper_1.resolveItemTaxRates)(tx, itemIds, asOf);
    }
};
exports.SellingPriceBulkService = SellingPriceBulkService;
exports.SellingPriceBulkService = SellingPriceBulkService = __decorate([
    (0, common_1.Injectable)(),
    __param(6, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        audit_log_service_1.AuditLogService,
        request_context_service_1.RequestContextService,
        app_setting_value_service_1.AppSettingValueService,
        price_bucket_gateway_1.PriceBucketGateway,
        price_master_writer_service_1.PriceMasterWriter,
        item_recipe_service_1.ItemRecipeService])
], SellingPriceBulkService);
function worded(problems) {
    return problems.map((problem) => {
        if (!problem.code || problem.user) {
            return problem;
        }
        const user = (0, error_wording_1.wordingFor)(problem);
        return user ? { ...problem, user } : problem;
    });
}
function spreadOf(branches) {
    if (!branches.length) {
        return null;
    }
    const sorted = [...branches].sort((a, b) => a.stockCost - b.stockCost);
    const round = (value) => Math.round(value * 1e6) / 1e6;
    return {
        low: round(sorted[0].stockCost),
        high: round(sorted[sorted.length - 1].stockCost),
        lowBranch: sorted[0].branchName,
        highBranch: sorted[sorted.length - 1].branchName,
        branches: sorted.length,
    };
}
function lineKindOfKey(keyMrp, keySp) {
    if (keyMrp === -1 && keySp === -1) {
        return 'HEADLINE';
    }
    return keySp !== -1 ? 'SOLD_AT' : 'MRP';
}
//# sourceMappingURL=selling-price-bulk.service.js.map