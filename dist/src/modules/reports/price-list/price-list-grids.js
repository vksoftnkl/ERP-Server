"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRICE_LIST_GRID = void 0;
exports.runPriceListGrid = runPriceListGrid;
exports.assertGridScope = assertGridScope;
const grid_run_error_codes_1 = require("../../../common/configured-grid-sql/types/grid-run-error-codes");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const price_list_errors_1 = require("./price-list.errors");
exports.PRICE_LIST_GRID = { SENT: 238, TEMPLATES: 239, SEND_CUSTOMERS: 240 };
async function runPriceListGrid(grids, gridId, tokens, q) {
    const [candidate] = await grids.loadCandidates({
        tableName: '',
        fixedGridId: BigInt(gridId),
        applyTableNameFilter: false,
    });
    if (!candidate?.gridSql) {
        (0, module_shared_utils_1.throwNotFound)(`Grid ${gridId} (Price List) is not installed: run migration 20261214160000_price_list_report.`, 'gridId', `Grid ${gridId} not found`, grid_run_error_codes_1.GridRunErrorCode.GRID_NOT_FOUND);
    }
    const validation = grids.validateBaseSql({
        sql: candidate.gridSql,
        tableName: grids.extractTopLevelFromTableName(candidate.gridSql) ?? '',
    });
    if (!validation.isValid) {
        (0, module_shared_utils_1.throwNotFound)(`Grid ${gridId}: ${validation.message}`, 'gridId', `Grid ${gridId}: ${validation.message}`, grid_run_error_codes_1.GridRunErrorCode.SQL_INVALID);
    }
    const bound = grids.bindGridParams(validation.normalizedSql, tokens);
    const page = q.page ?? 1;
    const limit = q.limit ?? q.defaultLimit;
    const paged = await grids.runPagedQuery({
        baseSql: bound.sql,
        params: bound.params,
        alias: `g${gridId}`,
        limit,
        skip: (page - 1) * limit,
        search: q.search,
        gridId: q.search ? BigInt(gridId) : undefined,
        sortBy: q.sortBy,
        sortDir: q.sortDir,
    });
    return { items: paged.items, meta: { page, limit, total: paged.total } };
}
async function assertGridScope(prisma, companyId, branchId) {
    const [row] = await prisma.$queryRaw `
    SELECT EXISTS (SELECT 1 FROM public.companys c WHERE c.comp_id = ${companyId}::uuid AND c.comp_is_deleted = false) AS comp_ok,
           b.br_comp_id::text AS br_comp_id, b.br_is_deleted
      FROM (SELECT 1) one
      LEFT JOIN public.branch_master b ON b.br_id = ${branchId}::uuid`;
    if (!row?.comp_ok) {
        (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.COMPANY_NOT_FOUND, 'companyId', 'This company is not in the list.');
    }
    if (branchId && (row.br_is_deleted !== false || row.br_comp_id !== companyId)) {
        (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.BRANCH_NOT_IN_COMPANY, 'branchId', 'This branch is not in the company you picked.');
    }
}
//# sourceMappingURL=price-list-grids.js.map