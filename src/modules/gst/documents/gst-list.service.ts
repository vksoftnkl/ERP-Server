import { Injectable } from '@nestjs/common';
import type { QueryResultRow } from 'pg';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { GridRunErrorCode } from 'src/common/configured-grid-sql/types/grid-run-error-codes';
import { isLiveBranchOf } from 'src/common/master-import/import-scope';
import { assertMenuRight } from 'src/common/posting/rights';
import { throwNotFound } from 'src/common/utils/module-shared.utils';
import { PgService } from 'src/database/pg/pg.service';
import { AppSettingValueService } from 'src/modules/settings/appSettings/app-setting-value.service';
import {
  GST_LIST,
  type GstCountsDto,
  type GstListDto,
  type GstReminderDto,
  type GstShow,
} from '../dto/gst-documents.dto';
import { GST_DOC_CODES, gstRefuse } from '../gst-refuse';
import { GstDocStore } from './gst-doc.store';
import type {
  GstCountsPayload,
  GstExportPayload,
  GstListPayload,
  GstReminderPayload,
} from './gst-documents.types';

export const GST_LIST_MENU = 335;
const WARN_DAYS_KEY = 'sales.gst_warn_days';
const WARN_DAYS_DEFAULT = 7;
/** DEVICE, BOOL: a counter that should not see the reminder switches it off. Not installed = on. */
const REMINDER_KEY = 'sales.gst_reminder';
/** One read of the list, at the most. */
const QUERY_MS = 30_000;

/**
 * The list E-invoice and E-way Bills (menu 335): grid 264's own SQL, every token bound. The user id
 * comes from the login and never from the request, and the grid joins his View rights with it: he
 * sees no row, and no count, of a form he may not open. The company must be the login's.
 */
@Injectable()
export class GstListService {
  constructor(
    private readonly store: GstDocStore,
    private readonly grids: ConfiguredGridSqlService,
    private readonly pg: PgService,
    private readonly settings: AppSettingValueService,
  ) {}

  async list(q: GstListDto): Promise<GstListPayload> {
    const userId = await this.assertScope(q);
    const page = q.page ?? 1;
    const limit = q.limit ?? GST_LIST.DEFAULT_LIMIT;
    const { items, total } = await this.rows(q, userId, limit, (page - 1) * limit);
    return { items, meta: { page, limit, total } };
  }

  async export(q: GstListDto): Promise<GstExportPayload> {
    const userId = await this.assertScope(q, true);
    const { items, total } = await this.rows(q, userId, GST_LIST.EXPORT_MAX_ROWS, 0);
    return { items, totalRows: total, truncated: total > items.length };
  }

  /** Counted by the words of the same grid, so a button never shows another number than its list. */
  async counts(q: GstCountsDto): Promise<GstCountsPayload> {
    const userId = await this.assertScope(q);
    const warnDays = await this.warnDays(q);
    const bound = await this.boundGrid(q, 'ALL', userId, warnDays);
    const either = (...words: string[]) => {
      const list = words.map((w) => `'${w}'`).join(', ');
      return `count(*) FILTER (WHERE x.e_word IN (${list}) OR x.w_word IN (${list}))::int`;
    };
    const rows = await this.run<Omit<GstCountsPayload, 'warnDays'>>(
      `SELECT count(*)::int AS "allBills",
              count(*) FILTER (WHERE x.is_todo)::int AS "toDo",
              ${either('Not made')} AS "notMade",
              ${either('Failed')} AS "failed",
              ${either('Waiting', 'Being sent')} AS "waiting",
              ${either('In file')} AS "inFile",
              count(*) FILTER (WHERE x.e_word = 'Too late')::int AS "tooLate",
              count(*) FILTER (WHERE x.days_left = 0)::int AS "lastDayToday",
              count(*) FILTER (WHERE x.days_left BETWEEN 1 AND $${bound.params.length + 1}::int)::int AS "lastDaySoon",
              count(*) FILTER (WHERE x.w_word = 'Ends today')::int AS "ewayEndsToday",
              count(*) FILTER (WHERE x.e_word IN ('Done', 'By hand'))::int AS "einvoiceDone",
              count(*) FILTER (WHERE x.w_word IN ('Done', 'By hand', 'Ends today'))::int AS "ewayDone",
              ${either('Left out')} AS "leftOut",
              ${either('Cancelled', 'Portal only')} AS "cancelled",
              count(*) FILTER (WHERE x.e_word IN ('None', 'Not needed') AND x.w_word IN ('None', 'Not needed'))::int AS "notNeeded"
         FROM (${bound.sql}) AS x`,
      [...bound.params, warnDays],
    );
    return { ...rows[0], warnDays };
  }

  /**
   * The box when NexERP opens (picture 15): all days, only what is still open. A counter with the setting
   * off is asked nothing more, and gets zeros. Its own query, because it runs at every login: it starts from the open papers (ix_gde_todo, ix_gdw_todo), never from all bills.
   */
  async reminder(q: GstReminderDto): Promise<GstReminderPayload> {
    const userId = await this.assertScope(q);
    const settings = await this.settings.resolveEffective({
      companyId: q.companyId,
      branchId: q.branchId ?? null,
      deviceId: this.store.deviceId(),
    });
    const warnDays = warnDaysOf(settings);
    if (
      settings
        .find((i) => i.asdKey === REMINDER_KEY)
        ?.value?.trim()
        .toLowerCase() === 'false'
    ) {
      const nothing = { lastDayToday: 0, soon: 0, tooLate: 0, waiting: 0, failed: 0 };
      return { show: false, ...nothing, warnDays };
    }
    const rows = await this.run<Omit<GstReminderPayload, 'warnDays' | 'show'>>(
      `WITH open AS (
         SELECT gde_gdr_id AS id, gde_acc_year AS yr FROM accounts.acc_voucher_doc_einvoice
          WHERE gde_company_id = $1::uuid AND ($2 = '' OR gde_branch_id = NULLIF($2, '')::uuid)
            AND gde_is_deleted = false AND gde_status IN ('PENDING', 'FAILED', 'IN_FILE')
         UNION
         SELECT gdw_gdr_id, gdw_acc_year FROM accounts.acc_voucher_doc_ewaybill
          WHERE gdw_company_id = $1::uuid AND ($2 = '' OR gdw_branch_id = NULLIF($2, '')::uuid)
            AND gdw_is_deleted = false AND gdw_status IN ('PENDING', 'FAILED', 'IN_FILE')
       ), x AS (
         SELECT e.gde_status::text AS e_st, w.gdw_status::text AS w_st, (g.gdr_doc_status = 'CANCELED') AS gone,
                (e.gde_claim_upto > now() OR e.gde_next_attempt_on IS NOT NULL OR e.gde_ask_first) AS e_wait,
                (e.gde_claim_upto > now()) AS e_sending,
                (w.gdw_claim_upto > now() OR w.gdw_next_attempt_on IS NOT NULL OR w.gdw_ask_first) AS w_wait,
                (w.gdw_claim_upto > now()) AS w_sending,
                (g.gdr_doc_date + r.days - 1) - (now() AT TIME ZONE 'Asia/Kolkata')::date AS days_left
           FROM open o
           JOIN accounts.acc_voucher_doc_register g ON g.gdr_id = o.id AND g.gdr_acc_year = o.yr AND g.gdr_is_deleted = false
           JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = g.gdr_voucher_type_id
           -- LEFT: a type with no parent is its own base type
           LEFT JOIN accounts.acc_voucher_types rt ON rt.vchr_type_id = vt.vchr_parent_id
           JOIN public.user_menus um
             ON um.um_menu_id = COALESCE(vt.vchr_menu_id, rt.vchr_menu_id,
                                         CASE COALESCE(vt.vchr_parent_id, vt.vchr_type_id) WHEN 3 THEN 12 WHEN 18 THEN 13 END)
            AND um.um_user_id = $3::uuid AND um.um_is_deleted = false AND um.um_can_view = true
           JOIN public.companys c ON c.comp_id = g.gdr_company_id
           -- LEFT: a document can have either paper or both
           LEFT JOIN accounts.acc_voucher_doc_einvoice e
             ON e.gde_gdr_id = g.gdr_id AND e.gde_acc_year = g.gdr_acc_year AND e.gde_is_deleted = false
           LEFT JOIN accounts.acc_voucher_doc_ewaybill w
             ON w.gdw_gdr_id = g.gdr_id AND w.gdw_acc_year = g.gdr_acc_year AND w.gdw_is_deleted = false
           -- LEFT: a company below the turnover has no last day
           LEFT JOIN LATERAL (
             SELECT s.stl_value::int AS days FROM public.statutory_limits s
              WHERE e.gde_status IN ('PENDING', 'FAILED', 'IN_FILE') AND s.stl_code = 'EINV_REPORT_DAYS'
                AND s.stl_is_deleted = false AND s.stl_is_active = true AND s.stl_applies_to = 'ALL'
                AND (s.stl_company_id IS NULL OR s.stl_company_id = g.gdr_company_id)
                AND (s.stl_aato_class IS NULL OR s.stl_aato_class = c.comp_aato_class)
                AND s.stl_effective_from <= g.gdr_doc_date AND (s.stl_effective_to IS NULL OR s.stl_effective_to >= g.gdr_doc_date)
              ORDER BY (s.stl_company_id IS NOT NULL) DESC, (s.stl_aato_class IS NOT NULL) DESC, s.stl_effective_from DESC
              LIMIT 1) r ON true
          WHERE g.gdr_doc_status = 'POSTED'
             OR (g.gdr_doc_status = 'CANCELED' AND (e.gde_status = 'IN_FILE' OR w.gdw_status = 'IN_FILE'))
       ), y AS (
         SELECT x.days_left,
                CASE WHEN x.gone OR x.e_st IS NULL OR x.e_st NOT IN ('PENDING', 'FAILED') THEN ''
                     WHEN x.e_sending THEN 'WAITING' WHEN x.days_left < 0 THEN 'TOO_LATE'
                     WHEN x.e_st = 'FAILED' THEN 'FAILED' WHEN x.e_wait THEN 'WAITING' ELSE '' END AS e,
                CASE WHEN x.gone OR x.w_st IS NULL OR x.w_st NOT IN ('PENDING', 'FAILED') THEN ''
                     WHEN x.w_sending THEN 'WAITING' WHEN x.w_st = 'FAILED' THEN 'FAILED'
                     WHEN x.w_wait THEN 'WAITING' ELSE '' END AS w
           FROM x)
       SELECT count(*) FILTER (WHERE y.days_left = 0)::int AS "lastDayToday",
              count(*) FILTER (WHERE y.days_left BETWEEN 1 AND $4::int)::int AS "soon",
              count(*) FILTER (WHERE y.e = 'TOO_LATE')::int AS "tooLate",
              count(*) FILTER (WHERE 'WAITING' IN (y.e, y.w))::int AS "waiting",
              count(*) FILTER (WHERE 'FAILED' IN (y.e, y.w))::int AS "failed"
         FROM y`,
      [q.companyId, q.branchId ?? '', userId, warnDays],
    );
    const n = rows[0];
    // Too late alone is no reason to ask every morning: nothing can be sent for it any more.
    return { show: n.lastDayToday + n.soon + n.waiting + n.failed > 0, ...n, warnDays };
  }

  private async rows(q: GstListDto, userId: string, limit: number, skip: number) {
    const bound = await this.boundGrid(q, q.show ?? 'TODO', userId, await this.warnDays(q));
    const [count, page] = await Promise.all([
      this.run<{ total: number }>(
        `SELECT count(*)::int AS total FROM (${bound.sql}) AS x`,
        bound.params,
      ),
      this.run<Record<string, unknown>>(
        `SELECT * FROM (${bound.sql}) AS x ORDER BY x.list_rank LIMIT $${bound.params.length + 1} OFFSET $${bound.params.length + 2}`,
        [...bound.params, limit, skip],
      ),
    ]);
    return { items: page, total: count[0]?.total ?? 0 };
  }

  private async run<T extends QueryResultRow>(sql: string, params: unknown[]): Promise<T[]> {
    const { rows } = await this.pg.queryReadOnlyTx<T>(sql, params, QUERY_MS, { jit: false });
    return rows;
  }

  /** Menu 335 first, then the login's company, a live branch of it, and the dates the right way round. */
  private async assertScope(
    q: GstReminderDto & Partial<GstCountsDto>,
    toExport = false,
  ): Promise<string> {
    const userId = this.store.userId();
    const rights: ('view' | 'export')[] = toExport ? ['view', 'export'] : ['view'];
    for (const right of rights) {
      await assertMenuRight(this.store.prisma, {
        userId,
        menuId: GST_LIST_MENU,
        right,
        codePrefix: 'GST',
        action: `${right} the list E-invoice and E-way Bills`,
      });
    }
    this.store.assertCompany(q.companyId);
    if (q.branchId && !(await isLiveBranchOf(this.store.prisma, q.companyId, q.branchId))) {
      gstRefuse(
        GST_DOC_CODES.BRANCH_NOT_ALLOWED,
        'The branch asked for is not a live branch of this company',
        'branchId',
      );
    }
    if (q.from && q.to && q.from > q.to) {
      gstRefuse(
        GST_DOC_CODES.LIST_DATES,
        `The from date ${q.from} is after the to date ${q.to}`,
        'from',
      );
    }
    return userId ?? '';
  }

  private async warnDays(q: GstReminderDto): Promise<number> {
    return warnDaysOf(
      await this.settings.resolveEffective({
        companyId: q.companyId,
        branchId: q.branchId ?? null,
      }),
    );
  }

  /** Grid 264's stored SQL, checked as /configured-grid-sql/run checks it, every token bound ('' = all). */
  private async boundGrid(
    q: GstCountsDto,
    show: GstShow,
    userId: string,
    warnDays: number,
  ): Promise<{ sql: string; params: unknown[] }> {
    const [candidate] = await this.grids.loadCandidates({
      tableName: '',
      fixedGridId: BigInt(GST_LIST.GRID_ID),
      applyTableNameFilter: false,
    });
    if (!candidate?.gridSql) {
      const message = `Grid ${GST_LIST.GRID_ID} (E-invoice and E-way Bills) is not installed`;
      throwNotFound(message, 'gridId', message, GridRunErrorCode.GRID_NOT_FOUND);
    }
    const validation = this.grids.validateBaseSql({
      sql: candidate.gridSql,
      tableName: this.grids.extractTopLevelFromTableName(candidate.gridSql) ?? '',
    });
    if (!validation.isValid) {
      const message = `Grid ${GST_LIST.GRID_ID}: ${validation.message}`;
      throwNotFound(message, 'gridId', message, GridRunErrorCode.SQL_INVALID);
    }
    return this.grids.bindGridParams(validation.normalizedSql, {
      iuser_id: userId,
      icompany_id: q.companyId.toLowerCase(),
      ibranch_ids: (q.branchId ?? '').toLowerCase(),
      imenu_ids: q.menuId === undefined ? '' : String(q.menuId),
      ifrom_date: q.from,
      ito_date: q.to,
      // The grid searches with ILIKE: what is typed is looked for as it is.
      isearch: (q.search ?? '').replace(/[\\%_]/g, '\\$&'),
      iwarn_days: String(warnDays),
      ishow: show,
    });
  }
}

function warnDaysOf(settings: readonly { asdKey: string; value: string | null }[]): number {
  const days = Number(settings.find((i) => i.asdKey === WARN_DAYS_KEY)?.value);
  return Number.isInteger(days) && days > 0 ? days : WARN_DAYS_DEFAULT;
}
