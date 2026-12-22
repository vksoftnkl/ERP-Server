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
exports.SellingPriceBulkController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const dtoDecorators_1 = require("../../../common/dto/dtoDecorators");
const selling_price_bulk_exception_filter_1 = require("./selling-price-bulk-exception.filter");
const selling_price_bulk_service_1 = require("./selling-price-bulk.service");
const list_selling_price_query_dto_1 = require("./dto/list-selling-price-query.dto");
const price_buckets_query_dto_1 = require("./dto/price-buckets-query.dto");
const price_schedule_query_dto_1 = require("./dto/price-schedule-query.dto");
const cancel_price_schedule_dto_1 = require("./dto/cancel-price-schedule.dto");
const save_selling_price_bulk_dto_1 = require("./dto/save-selling-price-bulk.dto");
const back_to_all_branches_dto_1 = require("./dto/back-to-all-branches.dto");
const purchase_lines_query_dto_1 = require("./dto/purchase-lines-query.dto");
const purchase_lines_response_dto_1 = require("./dto/purchase-lines-response.dto");
const purchase_price_step_service_1 = require("./purchase-price-step.service");
const selling_price_bulk_response_dto_1 = require("./dto/selling-price-bulk-response.dto");
class PriceBucketsParamDto {
    itemId;
}
__decorate([
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceBucketsParamDto.prototype, "itemId", void 0);
let SellingPriceBulkController = class SellingPriceBulkController {
    sellingPriceBulkService;
    purchasePriceStep;
    constructor(sellingPriceBulkService, purchasePriceStep) {
        this.sellingPriceBulkService = sellingPriceBulkService;
        this.purchasePriceStep = purchasePriceStep;
    }
    async listPrices(queryDto) {
        const data = await this.sellingPriceBulkService.listPriceLines(queryDto);
        return {
            success: true,
            message: `${data.meta.count} item${data.meta.count === 1 ? '' : 's'}, ` +
                `${data.items.length} line${data.items.length === 1 ? '' : 's'} loaded`,
            data,
        };
    }
    async purchaseLines(queryDto) {
        const data = await this.purchasePriceStep.purchaseLines(queryDto);
        return {
            success: true,
            message: `${data.bill.refno}: ${data.meta.items} item${data.meta.items === 1 ? '' : 's'}, ` +
                `${data.meta.lines} line${data.meta.lines === 1 ? '' : 's'}`,
            data,
        };
    }
    async listBuckets(params, queryDto) {
        const data = await this.sellingPriceBulkService.listBuckets(params.itemId, queryDto);
        return {
            success: true,
            message: `${data.length} price row${data.length === 1 ? '' : 's'} found`,
            data,
        };
    }
    async saveBulk(dto) {
        const data = dto.fromPurchase
            ? await this.purchasePriceStep.saveFromPurchase(dto)
            : await this.sellingPriceBulkService.saveBulk(dto);
        return {
            success: true,
            message: this.sellingPriceBulkService.buildSaveMessage(data),
            data,
        };
    }
    async backToAllBranches(dto) {
        const data = await this.sellingPriceBulkService.backToAllBranches(dto);
        return {
            success: true,
            message: `${data.removed} own price line${data.removed === 1 ? '' : 's'} removed — the branch reads the All branches price again`,
            data,
        };
    }
    async listSchedule(queryDto) {
        const data = await this.sellingPriceBulkService.listSchedule(queryDto);
        return {
            success: true,
            message: `${data.length} scheduled price${data.length === 1 ? '' : 's'} found`,
            data,
        };
    }
    async cancelSchedule(dto) {
        const data = await this.sellingPriceBulkService.cancelSchedule(dto.ipmId);
        return { success: true, message: 'Scheduled price cancelled', data };
    }
};
exports.SellingPriceBulkController = SellingPriceBulkController;
__decorate([
    (0, common_1.Get)('price-bulk'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'The price grid — the price LINES of a page of items, laid out as on the item card',
        description: 'Change Selling Price P1 (plan 2026-11-23 §4.1 / §7.1). Needs Edit on menu 30 (403 ' +
            "STOCK_PRICE_RIGHT_EDIT: no read-only mode, O8). A branchId other than the login's own " +
            "(device branch, else the user's) is head office only (403 STOCK_PRICE_BRANCH_HQ_ONLY). " +
            'limit / offset count ITEMS: a page never splits an item (meta.count = items, meta.lines = ' +
            'lines). Per live unit: the HEADLINE (the "other MRPs" line of an MRP item) always, every ' +
            'MRP / "sold at" line in force at the branch with or without stock (the branch\'s own ' +
            'line before the All branches one), and NO_PRICE for stock whose key has no line of its ' +
            'own (priced by the headline). Every old key stays with its old meaning (costRate / ' +
            'costWot / costBasis = the stock-first cost, deprecated); new per line: lineKind, ' +
            "lineCost / lineCostWot (the line's own ipm_cost_price), stockCost / stockCostWot / " +
            'stockCostBasis (MRP landing cost or branch average × unitFactor; stockCost WITH GST = ' +
            'stockCostWot × (1 + taxPerc ÷ 100), null = none), ' +
            'otherBranchesStockCost (All branches lines: the other branches reading it, lowest – ' +
            'highest), profitType, companyId / companyName, branchId / branchName (null = All ' +
            "branches), unitFactor / unitSlNo / isDefaultUnit, and the item row's facts " +
            '(itemGroupName, taxName, trackPresetName, trackMrp, trackSalePrice, itemCompanyId, ' +
            'itemStockQty in itemStockUnit). unpricedOnly keeps the items with a NO_PRICE line. The ' +
            'filter popup keys (notes 76) are unchanged. Kit phase 1 A (RP13): madeFromItemId keeps the ' +
            'items whose Made from names that item (packs and hampers; any line, any choice), and every ' +
            'line carries recipeCostWot (the recipe cost w/o GST × unitFactor, null without a recipe or ' +
            'with an input without a line cost), recipeCost (stockCostWithGst(recipeCostWot, taxPerc)), ' +
            'recipeText and recipeMissing — for the tool "Cost = recipe cost"; the save is POST ' +
            '/stock/price-bulk as today.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceLinesSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({
        type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto,
        description: 'STOCK_PRICE_RIGHT_EDIT (no Edit on menu 30) · AUTH_COMPANY_NOT_ALLOWED (field companyId: not ' +
            'the company this login works in — CSP test fixes S3, 2026-12-03) · AUTH_BRANCH_NOT_ALLOWED ' +
            '(field branchId: not a branch of that company, S3b) · STOCK_PRICE_BRANCH_HQ_ONLY.',
    }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [list_selling_price_query_dto_1.ListSellingPriceQueryDto]),
    __metadata("design:returntype", Promise)
], SellingPriceBulkController.prototype, "listPrices", null);
__decorate([
    (0, common_1.Get)('price-bulk/purchase-lines'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'P2 — menu 30 opened after a purchase: a posted bill\'s price lines and their chain units',
        description: 'Change Selling Price P2 (plan 2026-11-24 §7.2, addendum 1). Rights in order: Edit on menu 30 ' +
            '(403 STOCK_PRICE_RIGHT_EDIT), View on menu 24 (403 PUR_RIGHT_VIEW), branchId the login\'s own ' +
            'unless head office (403 STOCK_PRICE_BRANCH_HQ_ONLY). 404 STOCK_PRICE_BILL_NOT_FOUND (no such ' +
            'bill at that company / branch / year); 422 STOCK_PRICE_BILL_NOT_POSTED (DRAFT / CANCELLED; ' +
            'params bill, status). Rows = every key of a P1 GET /stock/price-bulk line + fromBill {kind ' +
            'BOUGHT / CHAIN / LATER_BILL / NO_PRICE (an open list), billLines, qty, freeQty, unitName, ' +
            'rate, landedCostWot, landedCost, chainFrom, laterBill, proposed {cost, costWot, levels[{level, ' +
            'price, from BILL / RULE / KEPT}], minPrice, maxPrice}, sameAsNow, words}. Order (decision 24): ' +
            'items in the order of their first bill line; inside an item each bought line, then its chain ' +
            'units in unit order. No paging. bill {…, postedOn, postedBy, afterPurchase, reviewedOn, ' +
            'reviewedBy}; meta {items, lines, bought, chain, laterBill, noPrice, toChange, latestLines}.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: purchase_lines_response_dto_1.PurchaseViewSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({
        type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto,
        description: 'STOCK_PRICE_RIGHT_EDIT · PUR_RIGHT_VIEW · AUTH_COMPANY_NOT_ALLOWED (field companyId, S3) · ' +
            'AUTH_BRANCH_NOT_ALLOWED (field branchId, S3b) · STOCK_PRICE_BRANCH_HQ_ONLY.',
    }),
    (0, swagger_1.ApiNotFoundResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto, description: 'STOCK_PRICE_BILL_NOT_FOUND.' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto,
        description: 'STOCK_PRICE_BILL_NOT_POSTED (params bill, status).',
    }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [purchase_lines_query_dto_1.PurchaseLinesQueryDto]),
    __metadata("design:returntype", Promise)
], SellingPriceBulkController.prototype, "purchaseLines", null);
__decorate([
    (0, common_1.Get)('price-buckets/:itemId'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'F12 — every live price row of one item this branch can see, and every unpriced stock bucket',
        description: "The chain rows and this branch's own, never another branch's: the headline first, " +
            'then by MRP and sale price, the chain row before the branch override of the same ' +
            'bucket. The grid shows only the row that wins at this branch; this list shows both, so ' +
            'the operator sees what an edit hides. Also every bucket with stock at this branch that ' +
            'has no row of its own (a received MRP nobody has priced yet), per unit, priced exactly as ' +
            "the grid prices it: priceSource MASTER with the headline's prices and cost, bucketId the " +
            "headline's (null when there is none). stockQty is the stock on hand for each row's own " +
            "bucket at this branch, in the row's unit. Every row carries its own values complete, so " +
            'picking one resets the client row wholesale rather than merging into what was there.',
    }),
    (0, swagger_1.ApiParam)({ name: 'itemId', format: 'uuid' }),
    (0, swagger_1.ApiOkResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceBucketsSuccessDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({
        type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto,
        description: 'P1: STOCK_PRICE_RIGHT_EDIT (no Edit on menu 30) · AUTH_COMPANY_NOT_ALLOWED (field ' +
            'companyId, S3) · AUTH_BRANCH_NOT_ALLOWED (field branchId, S3b) · STOCK_PRICE_BRANCH_HQ_ONLY ' +
            '(another branch, not head office).',
    }),
    __param(0, (0, common_1.Param)()),
    __param(1, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [PriceBucketsParamDto,
        price_buckets_query_dto_1.PriceBucketsQueryDto]),
    __metadata("design:returntype", Promise)
], SellingPriceBulkController.prototype, "listBuckets", null);
__decorate([
    (0, common_1.Post)('price-bulk'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Save the changed rows — one transaction, one commit',
        description: 'Send CHANGED rows only. Validation runs before any write; above-MRP and below-min ' +
            'always abort with 422 and the row list, while below-cost consults ' +
            'inventory.below_cost_price (restrict → 422, warning → 200 with needsConfirm, allow → ' +
            'writes and still reports). A confirmed re-post re-runs the validation, because cost ' +
            'moves when a purchase posts and the confirm is the user agreeing to the price rather ' +
            'than to a cost figure. Every row lands in inventory.item_price_master: its MRP / sale ' +
            "price are blanked by the item's stock track policy first, so a row with neither is the " +
            'headline, saved by the same statements. Two rows naming one bucket at one scope are a ' +
            '422. Missing attributes of a new bucket row (godown, cess, loading, freight, loyalty) ' +
            'are copied from the headline. CSP test fixes (owner 2026-12-03): the body company must be ' +
            'the one this login works in (403 AUTH_COMPANY_NOT_ALLOWED, S3) and the body branch one of ' +
            'its branches (403 AUTH_BRANCH_NOT_ALLOWED, S3b); every level sent needs a ' +
            'price above 0 (422 STOCK_PRICE_ZERO, field rows.<lineNo>.levels.<level>.price) and every ' +
            'row a level (422 STOCK_PRICE_NO_LEVELS, field rows.<lineNo>.levels) — S1; a level above a ' +
            "plain line's MRP (the maxPrice sent, else the stored one) is 422 STOCK_PRICE_ABOVE_MRP " +
            'rule TYPED_MRP unless inventory.skip_mrp — S2. All three also on a scheduled save, the ' +
            'Ctrl+R popup (originMenuId) and the purchase view (fromPurchase).',
    }),
    (0, swagger_1.ApiOkResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceSaveSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({
        type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto,
        description: 'STOCK_PRICE_RIGHT_EDIT · AUTH_COMPANY_NOT_ALLOWED (field companyId: not the company this ' +
            "login works in, S3) · AUTH_BRANCH_NOT_ALLOWED (field branchId: not a branch of that company, " +
            "S3b) · STOCK_PRICE_BRANCH_HQ_ONLY (branchId not the login's own, not " +
            'head office) · STOCK_PRICE_CHAIN_HQ_ONLY (scope or rows[].scope CHAIN from a caller whose ' +
            'user type is not HQ; never downgraded silently).',
    }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto,
        description: 'STOCK_PRICE_ZERO · STOCK_PRICE_NO_LEVELS (S1) · STOCK_PRICE_ABOVE_MRP (an MRP line; rule ' +
            'TYPED_MRP: a plain line above its MRP, S2) · STOCK_PRICE_BELOW_MIN · STOCK_PRICE_BELOW_COST under restrict ' +
            '(rule LINE_COST / STOCK_COST / BRANCHES, params) · STOCK_PRICE_LINE_EXISTS (isNew on a ' +
            'key already lined; params unit, mrp, branch, n; existingIpmId) · ' +
            'STOCK_PRICE_BUCKET_MRP_ZERO (isNew on an MRP item without an MRP) · ' +
            'STOCK_PRICE_DUPLICATE_BUCKET · STOCK_PRICE_UNIT_NOT_OF_ITEM.',
    }),
    (0, swagger_1.ApiConflictResponse)({
        type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto,
        description: 'ex_ipm_overlap (23P01) — another price already covers this bucket and period. P2: ' +
            'STOCK_PRICE_LATER_PURCHASE (fromPurchase; a later posted bill bought the row\'s item and key).',
    }),
    (0, swagger_1.ApiNotFoundResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto, description: 'P2: STOCK_PRICE_BILL_NOT_FOUND (fromPurchase).' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_selling_price_bulk_dto_1.SaveSellingPriceBulkDto]),
    __metadata("design:returntype", Promise)
], SellingPriceBulkController.prototype, "saveBulk", null);
__decorate([
    (0, common_1.Post)('price-bulk/back-to-all-branches'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: "P1 — Back to all branches · Alt+X: remove a store's own price line",
        description: "Change Selling Price P1 (plan 2026-11-23 §4.9 / §7.3). The branch's own line of the " +
            'key ipmId names, in force today, and its later scheduled own rows of the same key (Q5) ' +
            'are soft-deleted in one transaction — logged DELETE in the price change log with the ' +
            'reason "Back to all branches", one audit row each — so the branch reads the All ' +
            'branches price again. A stale ipmId (the item card rewrote the line) finds the live ' +
            'line by its key. Needs Edit AND Delete on menu 30 (403 STOCK_PRICE_RIGHT_EDIT / ' +
            'STOCK_PRICE_RIGHT_DELETE); the company this login works in only (403 ' +
            'AUTH_COMPANY_NOT_ALLOWED, S3) and its branches (403 AUTH_BRANCH_NOT_ALLOWED, S3b); a store ' +
            'user for his own branch only (403 ' +
            'STOCK_PRICE_BRANCH_HQ_ONLY). 422 STOCK_PRICE_BACK_NOT_OWN on an All branches line (or ' +
            "another branch's line); 422 STOCK_PRICE_BACK_NOTHING_LEFT when no All branches line " +
            'of the key and no headline would price the unit there (params item, unit, branch); 404 ' +
            'STOCK_ITEM_PRICE_NOT_FOUND for an id with no live line of its key. Answers removed, ' +
            'removedIds and nowPricedBy {lineKind, branchId, ipmId, prices[4]} — what prices the ' +
            'unit at the branch now.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceBackSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [back_to_all_branches_dto_1.BackToAllBranchesDto]),
    __metadata("design:returntype", Promise)
], SellingPriceBulkController.prototype, "backToAllBranches", null);
__decorate([
    (0, common_1.Get)('price-schedule'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Notes 140 B — the prices scheduled to start after today',
        description: 'Every live price row this branch can see (its own and the chain rows) whose ' +
            'effectiveFrom is after today, in the price-bulk row shape plus effectiveFrom, ' +
            'effectiveTo and previous: the prices of the row it replaces — the row of the same ' +
            'key ending the day before, else what priced the bucket at this branch that day — ' +
            'so the screen can show "110 → 118 from 23-10". Levels use the tax in force on the ' +
            "day the row starts; stock and cost are today's. itemId narrows to one item. Edit on menu " +
            '30 (403 STOCK_PRICE_RIGHT_EDIT); the company this login works in only (403 ' +
            'AUTH_COMPANY_NOT_ALLOWED, field companyId, S3) and its branches (403 AUTH_BRANCH_NOT_ALLOWED, ' +
            'field branchId, S3b); another branch is head office only.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceScheduleSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_schedule_query_dto_1.PriceScheduleQueryDto]),
    __metadata("design:returntype", Promise)
], SellingPriceBulkController.prototype, "listSchedule", null);
__decorate([
    (0, common_1.Post)('price-schedule/cancel'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Notes 140 B — cancel a scheduled price before it starts',
        description: 'Soft-deletes the row and gives the row before it (same key, ending the day before it ' +
            "started) the cancelled row's end back, so the price in force today simply carries on. " +
            'Both writes are audited like a price save. 409 STOCK_PRICE_SCHEDULE_STARTED when the ' +
            'row is already in force; 404 STOCK_PRICE_SCHEDULE_NOT_FOUND when there is no live row; ' +
            '403 STOCK_PRICE_CHAIN_HQ_ONLY for a chain row from a non-HQ caller; 403 ' +
            'AUTH_COMPANY_NOT_ALLOWED (field usrCompanyId) for a login working in no company. A row of ' +
            'another company, or at a branch of another company (a shared row too), answers the same ' +
            '404 STOCK_PRICE_SCHEDULE_NOT_FOUND as an id with no row (CSP review R3 / R7); a row every ' +
            'company reads, at no branch or one of this company, may be cancelled.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceScheduleCancelSuccessDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: selling_price_bulk_response_dto_1.SellingPriceErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [cancel_price_schedule_dto_1.CancelPriceScheduleDto]),
    __metadata("design:returntype", Promise)
], SellingPriceBulkController.prototype, "cancelSchedule", null);
exports.SellingPriceBulkController = SellingPriceBulkController = __decorate([
    (0, swagger_1.ApiTags)('Change Selling Price'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, common_1.Controller)('stock'),
    (0, common_1.UseFilters)(selling_price_bulk_exception_filter_1.SellingPriceBulkExceptionFilter),
    __metadata("design:paramtypes", [selling_price_bulk_service_1.SellingPriceBulkService,
        purchase_price_step_service_1.PurchasePriceStepService])
], SellingPriceBulkController);
//# sourceMappingURL=selling-price-bulk.controller.js.map