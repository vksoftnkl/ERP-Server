import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { GridRunErrorCode } from 'src/common/configured-grid-sql/types/grid-run-error-codes';
import { throwNotFound } from 'src/common/utils/module-shared.utils';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AiAskService } from './ai-ask.service';
import type { AiRunResult } from './ai-query.runner';
import {
  AI_ASK_GRID_ID,
  AI_LIST_DEFAULT_LIMIT,
  AI_REPORT_NAME_MAX,
  AI_SAVED_REPORT_GRID_ID,
} from './ai-report.constants';
import { AiReportCore, normalizeQuestion, type AiAnswer, type AiCaller } from './ai-report.core';
import { AIR_ERR, AiReportError } from './ai-report.errors';
import { istDay } from './ai-settings';
import { AiSqlAccess } from './ai-sql-access';
import { AI_CATALOGUE_VERSION, AI_VIEWS } from './catalogue/catalogue';
import type {
  AiCatalogueQueryDto,
  AiListQueryDto,
  AiReportDeleteDto,
  AiReportRenameDto,
  AiReportRunDto,
  AiReportSaveDto,
} from './dto/ai-report.dto';

export interface AiListPage {
  items: Record<string, unknown>[];
  meta: { page: number; limit: number; total: number };
}

export interface AiCatalogue {
  version: string;
  views: Array<{
    name: string;
    title: string;
    grain: string;
    columns: Array<{ name: string; meaning: string }>;
  }>;
}

/**
 * Ask NexERP — the saved reports (company-wide, plan §3.2 / Q14), the two lists (grids 236 / 237)
 * and "What the AI can see". A report's SQL is copied by the server from the ask log, never taken
 * from the client; it runs again with no AI and no cost.
 * Owner D2 (13-12): save / rename / delete only on a shop server (SERVER_ROLE=SITE), run also
 * needs the AI's own DB login (D1); else 503 AIR_NOT_SET_UP. The lists and the catalogue answer
 * everywhere.
 */
@Injectable()
export class AiSavedReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly grids: ConfiguredGridSqlService,
    private readonly core: AiReportCore,
    private readonly asks: AiAskService,
    private readonly access: AiSqlAccess,
  ) {}

  // ── the lists ────────────────────────────────────────────────────────────────

  /** Grid 236: this login's own questions (ASK / FOLLOW_UP) in this company, newest first. */
  async listAsks(q: AiListQueryDto): Promise<AiListPage> {
    await this.core.rights(['view'], 'open Ask NexERP');
    const c = await this.core.caller(q.companyId, q.branchId);
    return this.page(
      AI_ASK_GRID_ID,
      'Ask NexERP - recent questions',
      c,
      q,
      'g236',
      'asked_on',
      'desc',
    );
  }

  /** Grid 237: the company's saved reports, by name. */
  async listReports(q: AiListQueryDto): Promise<AiListPage> {
    await this.core.rights(['view'], 'open Ask NexERP');
    const c = await this.core.caller(q.companyId, q.branchId);
    return this.page(
      AI_SAVED_REPORT_GRID_ID,
      'Ask NexERP - saved reports',
      c,
      q,
      'g237',
      'name',
      'asc',
    );
  }

  private async page(
    gridId: number,
    label: string,
    c: AiCaller,
    q: AiListQueryDto,
    alias: string,
    sortBy: string,
    sortDir: 'asc' | 'desc',
  ): Promise<AiListPage> {
    const [candidate] = await this.grids.loadCandidates({
      tableName: '',
      fixedGridId: BigInt(gridId),
      applyTableNameFilter: false,
    });
    if (!candidate?.gridSql) {
      throwNotFound(
        `Grid ${gridId} (${label}) is not installed: run migration 20261213400000_ai_report.`,
        'gridId',
        `Grid ${gridId} not found`,
        GridRunErrorCode.GRID_NOT_FOUND,
      );
    }
    const validation = this.grids.validateBaseSql({
      sql: candidate.gridSql,
      tableName: this.grids.extractTopLevelFromTableName(candidate.gridSql) ?? '',
    });
    if (!validation.isValid) {
      throwNotFound(
        `Grid ${gridId}: ${validation.message}`,
        'gridId',
        `Grid ${gridId}: ${validation.message}`,
        GridRunErrorCode.SQL_INVALID,
      );
    }
    const bound = this.grids.bindGridParams(validation.normalizedSql, {
      icompany_id: c.companyId,
      iuser_id: c.userId.toLowerCase(),
    });
    const page = q.page ?? 1;
    const limit = q.limit ?? AI_LIST_DEFAULT_LIMIT;
    const res = await this.grids.runPagedQuery<Record<string, unknown>>({
      baseSql: bound.sql,
      params: bound.params,
      alias,
      limit,
      skip: (page - 1) * limit,
      sortBy,
      sortDir,
      search: q.search,
      gridId: BigInt(gridId),
    });
    return { items: res.items, meta: { page, limit, total: res.total } };
  }

  // ── save / rename / delete ───────────────────────────────────────────────────

  async save(dto: AiReportSaveDto): Promise<{ reportId: string; name: string }> {
    await this.core.rights(['view', 'create'], 'save an Ask NexERP report');
    const c = await this.core.caller(dto.companyId, dto.branchId);
    this.access.assertSite();
    const name = this.checkName(dto.name);
    const src = await this.asks.ownAsk(c, dto.askId);
    if (
      src.ailState !== 'DONE' ||
      src.ailOutcome !== 'ANSWER' ||
      !src.ailSql ||
      src.ailColumns === null
    ) {
      throw new AiReportError(
        AIR_ERR.NOT_AN_ANSWER,
        `Ask ${src.ailId} has no answer with rows to save.`,
        {
          field: 'askId',
        },
      );
    }
    if (dto.confirmSameName !== true) await this.assertNameFree(c.companyId, name, null);
    let question = src.ailQuestion;
    if (src.ailKind === 'SAVED_RUN' && src.ailSavedReportId) {
      const from = await this.prisma.aiSavedReport.findUnique({
        where: { asrId: src.ailSavedReportId },
        select: { asrQuestion: true },
      });
      question = from?.asrQuestion ?? question;
    }
    const row = await this.prisma.aiSavedReport.create({
      data: {
        asrCompanyId: c.companyId,
        asrName: name,
        asrQuestion: question,
        asrTitle: (src.ailTitle ?? '').trim() || name,
        asrCountsText: src.ailCountsText,
        asrSql: src.ailSql,
        asrColumns: src.ailColumns as Prisma.InputJsonValue,
        asrChart: src.ailChart === null ? Prisma.DbNull : (src.ailChart as Prisma.InputJsonValue),
        asrCatalogueVersion: src.ailCatalogueVersion,
        asrFromAskId: src.ailId,
        asrCreatedBy: c.userId,
      },
      select: { asrId: true, asrName: true },
    });
    return { reportId: row.asrId, name: row.asrName };
  }

  async rename(dto: AiReportRenameDto): Promise<{ reportId: string; name: string }> {
    await this.core.rights(['view', 'edit'], 'rename an Ask NexERP report');
    const c = await this.core.caller(dto.companyId, dto.branchId);
    this.access.assertSite();
    const name = this.checkName(dto.name);
    const report = await this.liveReport(c.companyId, dto.reportId);
    if (dto.confirmSameName !== true) await this.assertNameFree(c.companyId, name, report.asrId);
    const res = await this.prisma.aiSavedReport.updateMany({
      where: { asrId: report.asrId, asrIsDeleted: false },
      data: { asrName: name, asrModifiedOn: new Date(), asrModifiedBy: c.userId },
    });
    if (res.count === 0) this.notFound(dto.reportId);
    return { reportId: report.asrId, name };
  }

  async remove(dto: AiReportDeleteDto): Promise<{ reportId: string; deleted: true }> {
    await this.core.rights(['view', 'delete'], 'delete an Ask NexERP report');
    const c = await this.core.caller(dto.companyId, dto.branchId);
    this.access.assertSite();
    const report = await this.liveReport(c.companyId, dto.reportId);
    const res = await this.prisma.aiSavedReport.updateMany({
      where: { asrId: report.asrId, asrIsDeleted: false },
      data: { asrIsDeleted: true, asrModifiedOn: new Date(), asrModifiedBy: c.userId },
    });
    if (res.count === 0) this.notFound(dto.reportId);
    return { reportId: report.asrId, deleted: true };
  }

  // ── run a saved report (no AI) ───────────────────────────────────────────────

  async run(dto: AiReportRunDto): Promise<AiAnswer> {
    await this.core.rights(['view'], 'run an Ask NexERP saved report');
    const c = await this.core.caller(dto.companyId, dto.branchId);
    await this.access.assertReady();
    const report = await this.liveReport(c.companyId, dto.reportId);
    const s = await this.core.settings(c);
    const started = Date.now();
    const todayIso = istDay();
    const branches = await this.core.branchScope(c, s);
    const base: Prisma.AiAskLogUncheckedCreateInput = {
      ailCompanyId: c.companyId,
      ailBranchId: c.branchId,
      ailUserId: c.userId,
      ailDeviceId: c.deviceId ? c.deviceId.slice(0, 250) : null,
      ailKind: 'SAVED_RUN',
      ailSavedReportId: report.asrId,
      ailQuestion: report.asrName,
      ailTitle: report.asrTitle,
      ailCountsText: report.asrCountsText,
      ailSql: report.asrSql,
      ailColumns: report.asrColumns as Prisma.InputJsonValue,
      ailChart:
        report.asrChart === null ? Prisma.DbNull : (report.asrChart as Prisma.InputJsonValue),
      ailCatalogueVersion: report.asrCatalogueVersion,
      ailAiCalled: false,
      ailDay: new Date(`${todayIso}T00:00:00Z`),
    };
    let result: AiRunResult;
    try {
      result = await this.core.runStored(
        report.asrSql,
        report.asrCatalogueVersion,
        this.core.runScope(c, branches, todayIso),
        s,
      );
    } catch (e) {
      await this.asks.logFailedRun(base, e, started);
      throw e;
    }
    const row = await this.prisma.aiAskLog.create({
      data: {
        ...base,
        ailState: 'DONE',
        ailOutcome: 'ANSWER',
        ailRowCount: result.rowCount,
        ailTruncated: result.truncated,
        ailDbMs: result.dbMs,
        ailTotalMs: Date.now() - started,
        ailDoneOn: new Date(),
      },
    });
    // Not kept for a poll (finding 6): the poll reads ASK / FOLLOW_UP asks only.
    return this.core.answerOf(row, result, s, await this.core.usage(c, s), {
      source: 'SAVED',
      reportId: report.asrId,
    });
  }

  // ── catalogue ────────────────────────────────────────────────────────────────

  async catalogue(q: AiCatalogueQueryDto): Promise<AiCatalogue> {
    await this.core.rights(['view'], 'open Ask NexERP');
    await this.core.caller(q.companyId, q.branchId);
    return {
      version: AI_CATALOGUE_VERSION,
      views: AI_VIEWS.map((v) => ({
        name: v.name,
        title: v.title,
        grain: v.grain,
        columns: v.columns.map((col) => ({ name: col.name, meaning: col.meaning })),
      })),
    };
  }

  // ── helpers ──────────────────────────────────────────────────────────────────

  private checkName(raw: string): string {
    const name = normalizeQuestion(raw ?? '');
    if (name === '') {
      throw new AiReportError(AIR_ERR.REPORT_NAME_EMPTY, 'The report name is empty.', {
        field: 'name',
      });
    }
    if (name.length > AI_REPORT_NAME_MAX) {
      throw new AiReportError(
        AIR_ERR.REPORT_NAME_TOO_LONG,
        `The report name has ${name.length} characters (at most ${AI_REPORT_NAME_MAX}).`,
        { field: 'name' },
      );
    }
    return name;
  }

  /** 409 AIR_REPORT_NAME_TAKEN when another live report of the company has this name (any case). */
  private async assertNameFree(
    companyId: string,
    name: string,
    exceptId: string | null,
  ): Promise<void> {
    const other = await this.prisma.aiSavedReport.findFirst({
      where: {
        asrCompanyId: companyId,
        asrIsDeleted: false,
        asrName: { equals: name, mode: 'insensitive' },
        ...(exceptId ? { NOT: { asrId: exceptId } } : {}),
      },
      select: { asrId: true, asrName: true },
    });
    if (other) {
      throw new AiReportError(
        AIR_ERR.REPORT_NAME_TAKEN,
        `A saved report is already named "${other.asrName}".`,
        {
          field: 'name',
          params: { reportId: other.asrId, name: other.asrName },
        },
      );
    }
  }

  private async liveReport(companyId: string, reportId: string) {
    const report = await this.prisma.aiSavedReport.findFirst({
      where: { asrId: reportId.toLowerCase(), asrCompanyId: companyId, asrIsDeleted: false },
    });
    if (!report) this.notFound(reportId);
    return report;
  }

  private notFound(reportId: string): never {
    throw new AiReportError(
      AIR_ERR.REPORT_NOT_FOUND,
      `Saved report ${reportId} was not found in this company.`,
      {
        field: 'reportId',
      },
    );
  }
}
