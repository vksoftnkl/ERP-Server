import { Prisma } from '@prisma/client';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { GridRunErrorCode } from 'src/common/configured-grid-sql/types/grid-run-error-codes';
import { throwNotFound } from 'src/common/utils/module-shared.utils';
import { PRICE_LIST_ERROR, refuse422 } from './price-list.errors';

/** Grid 238 — the Sent tab; 239 — the templates; 240 — the Send popup's customers (P0). */
export const PRICE_LIST_GRID = { SENT: 238, TEMPLATES: 239, SEND_CUSTOMERS: 240 } as const;

export interface GridPage {
  items: Record<string, unknown>[];
  meta: { page: number; limit: number; total: number };
}

/**
 * A grid's stored SQL, checked as /configured-grid-sql/run checks it, every
 * token bound ('' = all), one page (the bug-log pattern). These grids are not
 * served by /configured-grid-sql/run (GRIDS_SERVED_ELSEWHERE): only here,
 * behind menu 317's VIEW.
 */
export async function runPriceListGrid(
  grids: ConfiguredGridSqlService,
  gridId: number,
  tokens: Record<string, string>,
  q: { page?: number; limit?: number; search?: string; sortBy: string; sortDir: 'asc' | 'desc'; defaultLimit: number },
): Promise<GridPage> {
  const [candidate] = await grids.loadCandidates({
    tableName: '',
    fixedGridId: BigInt(gridId),
    applyTableNameFilter: false,
  });
  if (!candidate?.gridSql) {
    throwNotFound(
      `Grid ${gridId} (Price List) is not installed: run migration 20261214160000_price_list_report.`,
      'gridId',
      `Grid ${gridId} not found`,
      GridRunErrorCode.GRID_NOT_FOUND,
    );
  }
  const validation = grids.validateBaseSql({
    sql: candidate.gridSql,
    tableName: grids.extractTopLevelFromTableName(candidate.gridSql) ?? '',
  });
  if (!validation.isValid) {
    throwNotFound(
      `Grid ${gridId}: ${validation.message}`,
      'gridId',
      `Grid ${gridId}: ${validation.message}`,
      GridRunErrorCode.SQL_INVALID,
    );
  }
  const bound = grids.bindGridParams(validation.normalizedSql, tokens);
  const page = q.page ?? 1;
  const limit = q.limit ?? q.defaultLimit;
  const paged = await grids.runPagedQuery<Record<string, unknown>>({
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

/** COMPANY_NOT_FOUND, then BRANCH_NOT_IN_COMPANY (when a branch is named) — the grids' scope. */
export async function assertGridScope(
  prisma: Pick<Prisma.TransactionClient, '$queryRaw'>,
  companyId: string,
  branchId: string | null,
): Promise<void> {
  const [row] = await prisma.$queryRaw<
    { comp_ok: boolean; br_comp_id: string | null; br_is_deleted: boolean | null }[]
  >`
    SELECT EXISTS (SELECT 1 FROM public.companys c WHERE c.comp_id = ${companyId}::uuid AND c.comp_is_deleted = false) AS comp_ok,
           b.br_comp_id::text AS br_comp_id, b.br_is_deleted
      FROM (SELECT 1) one
      LEFT JOIN public.branch_master b ON b.br_id = ${branchId}::uuid`;
  if (!row?.comp_ok) {
    refuse422(PRICE_LIST_ERROR.COMPANY_NOT_FOUND, 'companyId', 'This company is not in the list.');
  }
  if (branchId && (row.br_is_deleted !== false || row.br_comp_id !== companyId)) {
    refuse422(PRICE_LIST_ERROR.BRANCH_NOT_IN_COMPANY, 'branchId', 'This branch is not in the company you picked.');
  }
}
