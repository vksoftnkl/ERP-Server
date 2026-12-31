import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { GridRunErrorCode } from 'src/common/configured-grid-sql/types/grid-run-error-codes';
import { isLiveBranchOf } from 'src/common/master-import/import-scope';
import { throwNotFound } from 'src/common/utils/module-shared.utils';
import { PgService } from 'src/database/pg/pg.service';
import type { WaLogCostDto, WaLogDataDto, WaLogExportDataDto, WaLogQueryDto, WaLogTotalsDto } from './dto/wa-log.dto';
import { WA_HOUSE_CODES, waRefuse } from './wa-errors';
import { WaStore } from './wa-store.service';
import { WA_CODES, WA_LOG, WA_MENU, WA_STATUSES, type WaStatus } from './wa.constants';

/** The matching rows of one status, rate and GST. */
export interface LogGroup {
  status: string;
  rate: string | null;
  gst: string | null;
  rows: number;
}

type Bound = { sql: string; params: unknown[] };

/**
 * The WhatsApp Log (309): grid 222's own SQL, every token bound, on the read-only pool, as Bug Log
 * reads grid 235. VIEW the list, VIEW + EXPORT the export. Then the company must be the login's, the
 * branch a live one of it, and the dates the right way round.
 */
@Injectable()
export class WaLogService {
  constructor(
    private readonly store: WaStore,
    private readonly grids: ConfiguredGridSqlService,
    private readonly pg: PgService,
  ) {}

  async list(q: WaLogQueryDto): Promise<WaLogDataDto> {
    await this.store.right(WA_MENU.LOG, 'view', 'open the WhatsApp Log');
    await this.assertScope(q);
    const page = q.page ?? 1;
    const limit = q.limit ?? WA_LOG.DEFAULT_LIMIT;
    const { items, total, totals, cost } = await this.read(q, limit, (page - 1) * limit);
    return { items, meta: { page, limit, total }, totals, cost };
  }

  async export(q: WaLogQueryDto): Promise<WaLogExportDataDto> {
    await this.store.right(WA_MENU.LOG, 'view', 'open the WhatsApp Log');
    await this.store.right(WA_MENU.LOG, 'export', 'export the WhatsApp Log');
    await this.assertScope(q);
    const { items, total, totals, cost } = await this.read(q, WA_LOG.EXPORT_MAX_ROWS, 0);
    return { items, totalRows: total, truncated: total > items.length, totals, cost };
  }

  private async assertScope(q: WaLogQueryDto): Promise<void> {
    this.store.assertCompany(q.companyId);
    if (q.branchId && !(await isLiveBranchOf(this.store.prisma, q.companyId, q.branchId))) {
      waRefuse(WA_HOUSE_CODES.BRANCH_NOT_ALLOWED, 'The branch asked for is not a live branch of this company', 'branchId');
    }
    if (q.from > q.to) {
      waRefuse(WA_CODES.LOG_DATES, `The from date ${q.from} is after the to date ${q.to}`, 'from');
    }
  }

  private async read(q: WaLogQueryDto, limit: number, skip: number) {
    const bound = await this.boundGrid(q);
    // The search goes on once, for the rows and the totals alike.
    const searched = await this.grids.withSearch({
      baseSql: bound.sql,
      params: bound.params,
      alias: 'g222',
      search: q.search,
      gridId: BigInt(WA_LOG.GRID_ID),
    });
    const [paged, groups] = await Promise.all([
      this.grids.runPagedQuery<Record<string, unknown>>({
        baseSql: searched.sql,
        params: searched.params,
        alias: 'g222',
        limit,
        skip,
        sortBy: 'sort_key',
        sortDir: 'desc',
        tieBreakBy: 'wml_id',
      }),
      this.groups(searched),
    ]);
    return { ...paged, totals: totalsOf(groups), cost: costOf(groups) };
  }

  /** Grid 222's stored SQL, checked as /configured-grid-sql/run checks it, every token bound ('' = all). */
  private async boundGrid(q: WaLogQueryDto): Promise<Bound> {
    const [candidate] = await this.grids.loadCandidates({
      tableName: '',
      fixedGridId: BigInt(WA_LOG.GRID_ID),
      applyTableNameFilter: false,
    });
    if (!candidate?.gridSql) {
      const message = `Grid ${WA_LOG.GRID_ID} (WhatsApp Log) is not installed`;
      throwNotFound(message, 'gridId', message, GridRunErrorCode.GRID_NOT_FOUND);
    }
    const validation = this.grids.validateBaseSql({
      sql: candidate.gridSql,
      tableName: this.grids.extractTopLevelFromTableName(candidate.gridSql) ?? '',
    });
    if (!validation.isValid) {
      const message = `Grid ${WA_LOG.GRID_ID}: ${validation.message}`;
      throwNotFound(message, 'gridId', message, GridRunErrorCode.SQL_INVALID);
    }
    return this.grids.bindGridParams(validation.normalizedSql, grid222Params(q));
  }

  /** The rates are not in the grid, so each of its rows is joined to itself in the log. */
  private async groups(searched: Bound): Promise<LogGroup[]> {
    const { rows } = await this.pg.queryReadOnly<{ status: string; rate: string | null; gst: string | null; rows: number }>(
      `SELECT g.wml_status AS status, l.wml_cost_rate::text AS rate, l.wml_cost_gst_pct::text AS gst, count(*)::int AS rows
         FROM (${searched.sql}) AS g
         JOIN public.wa_message_log l ON l.wml_id = g.wml_id AND l.wml_acc_year = g.wml_acc_year
        GROUP BY 1, 2, 3`,
      searched.params,
    );
    return rows;
  }
}

/** Grid 222's tokens: every one sent, '' = all. */
export function grid222Params(q: WaLogQueryDto): Record<string, string> {
  return {
    p_company_id: q.companyId.toLowerCase(),
    p_branch_id: (q.branchId ?? '').toLowerCase(),
    p_from: q.from,
    p_to: q.to,
    p_kind: q.kind ?? '',
    p_status: q.status ?? '',
    p_party_id: '',
  };
}

export function totalsOf(groups: readonly LogGroup[]): WaLogTotalsDto {
  const byStatus = Object.fromEntries(WA_STATUSES.map((s) => [s, 0])) as Record<WaStatus, number>;
  let messages = 0;
  for (const g of groups) {
    messages += g.rows;
    byStatus[g.status as WaStatus] += g.rows;
  }
  return {
    messages,
    reached: byStatus.DELIVERED + byStatus.READ,
    onTheWay: byStatus.SENDING + byStatus.SENT,
    failed: byStatus.FAILED,
    notSent: byStatus.SKIPPED,
    byStatus,
  };
}

/** What Meta charges for: DELIVERED and READ, each row at its own rate and GST (none = 0). Only the sums are rounded. */
export function costOf(groups: readonly LogGroup[]): WaLogCostDto {
  let messages = 0;
  let base = new Prisma.Decimal(0);
  let gst = new Prisma.Decimal(0);
  for (const g of groups) {
    if (g.status !== 'DELIVERED' && g.status !== 'READ') continue;
    const amount = new Prisma.Decimal(g.rate ?? 0).times(g.rows);
    messages += g.rows;
    base = base.plus(amount);
    gst = gst.plus(amount.times(g.gst ?? 0).div(100));
  }
  return { messages, base: base.toFixed(2), gst: gst.toFixed(2), total: base.plus(gst).toFixed(2) };
}
