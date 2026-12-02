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
exports.PurchaseGrnPendingController = exports.PurchaseGrnPendingService = exports.GrnPendingBooksQueryDto = exports.GRN_PENDING_LINES_GRID_ID = exports.GRN_PENDING_MENU_ID = void 0;
exports.books232Params = books232Params;
exports.sumGrid232 = sumGrid232;
exports.grniAgreement = grniAgreement;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
const client_1 = require("@prisma/client");
const api_version_1 = require("../../../common/constants/api-version");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const ledger_map_helper_1 = require("../../accountsModule/ledgerRole/ledger-map.helper");
const voucher_books_sql_1 = require("../../reports/common/voucher-books.sql");
const sales_doc_utils_1 = require("../../sales/posting/sales-doc.utils");
const configured_grid_sql_service_1 = require("../../../common/configured-grid-sql/configured-grid-sql.service");
const pg_service_1 = require("../../../database/pg/pg.service");
const purchase_errors_1 = require("../common/purchase.errors");
const purchase_unknown_supplier_1 = require("../common/purchase-unknown-supplier");
exports.GRN_PENDING_MENU_ID = 310;
exports.GRN_PENDING_LINES_GRID_ID = 232;
class GrnPendingBooksQueryDto {
    companyId;
    branchId;
    asOn;
}
exports.GrnPendingBooksQueryDto = GrnPendingBooksQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnPendingBooksQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnPendingBooksQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Today only (YYYY-MM-DD, the server date): the open list is the lines as they stand now, so another date is refused 422 PUR_GRNI_BOOKS_TODAY_ONLY (params.today). Omit = today.', example: '2026-12-02' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], GrnPendingBooksQueryDto.prototype, "asOn", void 0);
function books232Params(a) {
    return { icompany_id: a.companyId.toLowerCase(), ibranch_id: a.branchId.toLowerCase(), igodown_id: '', ifrom_date: '', ito_date: a.asOn.slice(0, 10),
        iunknown_supplier_id: (a.placeholderId ?? '').toLowerCase() };
}
async function sumGrid232(run, boundSql, params) {
    const [r] = await run(`SELECT count(DISTINCT g232.grn_id)::bigint AS grns, count(*)::bigint AS lines, COALESCE(sum(g232.open_value), 0) AS value FROM (${boundSql}) AS g232`, params);
    return { grnCount: Number(r?.grns ?? 0), lineCount: Number(r?.lines ?? 0), openValue: new client_1.Prisma.Decimal(r?.value ?? 0) };
}
function grniAgreement(signedBooks, list) {
    const books = new client_1.Prisma.Decimal(signedBooks).toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
    const booksCr = books.negated();
    const difference = booksCr.minus(list.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP));
    return {
        booksAmount: books.abs().toFixed(2),
        booksSide: (books.isNegative() ? 'CR' : 'DR'),
        listAmount: list.toFixed(2),
        difference: difference.toFixed(2),
        agrees: difference.isZero(),
    };
}
let PurchaseGrnPendingService = class PurchaseGrnPendingService {
    prisma;
    grids;
    pg;
    constructor(prisma, grids, pg) {
        this.prisma = prisma;
        this.grids = grids;
        this.pg = pg;
    }
    async grid232Sql() {
        const [candidate] = await this.grids.loadCandidates({ tableName: '', fixedGridId: BigInt(exports.GRN_PENDING_LINES_GRID_ID), applyTableNameFilter: false });
        if (!candidate?.gridSql)
            (0, purchase_errors_1.purNotFound)(`Grid ${exports.GRN_PENDING_LINES_GRID_ID} (Pending GRN lines) is not installed — run migration 20261202130000_grn_pending.`, 'GRID_RUN_GRID_NOT_FOUND', 'gridId');
        const validation = this.grids.validateBaseSql({ sql: candidate.gridSql, tableName: this.grids.extractTopLevelFromTableName(candidate.gridSql) ?? '' });
        if (!validation.isValid)
            (0, purchase_errors_1.purRefuse)(`Grid ${exports.GRN_PENDING_LINES_GRID_ID}: ${validation.message}`, 'GRID_RUN_SQL_INVALID', 'gridId');
        return validation.normalizedSql;
    }
    async books(q) {
        const ledger = await (0, ledger_map_helper_1.resolveRoleLedger)(this.prisma, { role: 'GRNI' }, { companyId: q.companyId, branchId: q.branchId, where: 'grn-pending books' });
        if (!ledger) {
            (0, purchase_errors_1.purRefuse)('No ledger is set for GRNI (Goods Received Not Invoiced) — set it in Ledger Mapping (menu 250).', purchase_errors_1.PUR.GRNI_LEDGER_MISSING, 'companyId');
        }
        const [t] = await this.prisma.$queryRaw `SELECT to_char(current_date, 'YYYY-MM-DD') AS d`;
        const asOn = t.d;
        if (q.asOn && q.asOn.slice(0, 10) !== asOn) {
            (0, purchase_errors_1.purRefuseWith)(`The GRNI books are compared as on today (${asOn}) only — the open list cannot be read back to ${q.asOn.slice(0, 10)}.`, purchase_errors_1.PUR.GRNI_BOOKS_TODAY_ONLY, 'asOn', { today: asOn });
        }
        const bound = this.grids.bindGridParams(await this.grid232Sql(), books232Params({ companyId: q.companyId, branchId: q.branchId, asOn,
            placeholderId: await (0, purchase_unknown_supplier_1.unknownSupplierId)(this.prisma, q.companyId, q.branchId) }));
        const list = await sumGrid232(async (text, params) => (await this.pg.queryReadOnly(text, params)).rows, bound.sql, bound.params);
        const signed = await this.prisma.$transaction(async (tx) => {
            await tx.$executeRaw `SET LOCAL plan_cache_mode = force_custom_plan`;
            const scope = { companyId: q.companyId, accYear: (0, sales_doc_utils_1.accYearOf)(asOn), branchId: q.branchId };
            const ledgers = { ledgerId: ledger.ledgerId };
            const [b] = await tx.$queryRaw `
        SELECT COALESCE((SELECT SUM(o.amt) FROM (${(0, voucher_books_sql_1.openingSetSql)(scope, ledgers)}) o), 0)
             + COALESCE((SELECT SUM(l.av_signed_amount) FROM (${(0, voucher_books_sql_1.countedLegsSql)(scope, { upTo: asOn, ledgers })}) l), 0) AS signed`;
            return b?.signed ?? new client_1.Prisma.Decimal(0);
        }, { timeout: 30000, maxWait: 10000 });
        const fig = grniAgreement(signed, list.openValue);
        return { asOn, ledgerId: ledger.ledgerId, ledgerName: ledger.ledgerName, ...fig, grnCount: list.grnCount, lineCount: list.lineCount };
    }
};
exports.PurchaseGrnPendingService = PurchaseGrnPendingService;
exports.PurchaseGrnPendingService = PurchaseGrnPendingService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, configured_grid_sql_service_1.ConfiguredGridSqlService, pg_service_1.PgService])
], PurchaseGrnPendingService);
let PurchaseGrnPendingController = class PurchaseGrnPendingController {
    service;
    prisma;
    ctx;
    constructor(service, prisma, ctx) {
        this.service = service;
        this.prisma = prisma;
        this.ctx = ctx;
    }
    async books(q) {
        await (0, rights_1.assertMenuRight)(this.prisma, { userId: this.ctx.getUserId(), menuId: exports.GRN_PENDING_MENU_ID, right: 'view', codePrefix: 'PUR', action: 'see Pending GRNs' });
        const data = await this.service.books(q);
        return { success: true, message: `GRNI ${data.booksAmount} ${data.booksSide} as on ${data.asOn}`, data };
    }
};
exports.PurchaseGrnPendingController = PurchaseGrnPendingController;
__decorate([
    (0, common_1.Get)('books'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Pending GRNs (menu 310) — the GRNI books figure vs the open list. View on menu 310 (403 PUR_RIGHT_VIEW).',
        description: 'data: { asOn (= today), ledgerId, ledgerName, booksAmount, booksSide (CR / DR), listAmount, difference (books CR − list), agrees, grnCount, lineCount }. '
            + 'Books = the GRNI ledger as the Ledger Statement reads it at the branch (opening set + POSTED / CANCELLED legs dated ≤ today). '
            + 'List = Σ grid 232 (its own SQL, read-only pool) for the branch: every godown, GRN date ≤ today, open as the lines stand now (no posted bill names the line; qty above 0; open value = provisional − posted returns + posted Shortage Receipts). '
            + '422 PUR_GRNI_BOOKS_TODAY_ONLY (field asOn, params.today) for any other asOn. '
            + '404 GRID_RUN_GRID_NOT_FOUND while grid 232 is not installed. '
            + '422 PUR_GRNI_LEDGER_MISSING when no ledger is mapped to GRNI.' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [GrnPendingBooksQueryDto]),
    __metadata("design:returntype", Promise)
], PurchaseGrnPendingController.prototype, "books", null);
exports.PurchaseGrnPendingController = PurchaseGrnPendingController = __decorate([
    (0, swagger_1.ApiTags)('Purchase — Pending GRNs'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('purchase/grn-pending'),
    __metadata("design:paramtypes", [PurchaseGrnPendingService, prisma_service_1.PrismaService, request_context_service_1.RequestContextService])
], PurchaseGrnPendingController);
//# sourceMappingURL=purchase-grn-pending.js.map