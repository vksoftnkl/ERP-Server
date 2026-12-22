import { Prisma, type AiAskLog } from '@prisma/client';
import { type MenuRight, type MenuRights } from "../../common/posting/rights";
import { RequestContextService } from "../../common/request-context/request-context.service";
import { PrismaService } from "../../database/prisma/prisma.service";
import { AppSettingValueService } from '../settings/appSettings/app-setting-value.service';
import type { AskAnswerColumn } from './ai-answer.schema';
import { AiAskRegistry } from './ai-ask.registry';
import { AiQueryRunner, type AiCell, type AiRunResult, type AiRunScope } from './ai-query.runner';
import { type AiSettings, type AiUsageToday } from './ai-settings';
import { AiSqlAccess } from './ai-sql-access';
export interface AiUsage {
    companyToday: number;
    companyCap: number;
    userToday: number;
    userCap: number;
}
export interface AiChart {
    type: 'hbar' | 'bar' | 'line';
    labelField: string;
    valueField: string;
}
export type AiAnswerSource = 'AI' | 'RERUN' | 'SAVED';
export type AiOutcome = 'ANSWER' | 'CANNOT_ANSWER' | 'NEED_DETAIL';
export interface AiAnswer {
    askId: string;
    reportId: string | null;
    source: AiAnswerSource;
    outcome: AiOutcome;
    title: string;
    counts: string;
    reply: string;
    sql: string | null;
    columns: AskAnswerColumn[];
    rows: Array<Record<string, AiCell>>;
    rowCount: number;
    truncated: boolean;
    rowCap: number;
    totals: Record<string, string>;
    chart: AiChart | null;
    timing: {
        aiMs: number;
        dbMs: number;
        totalMs: number;
    };
    askedOn: string;
    followUpOf: string | null;
    retried: boolean;
    servedBy: string | null;
    usage: AiUsage;
}
export interface AiCaller {
    userId: string;
    companyId: string;
    branchId: string | null;
    deviceId: string | null;
}
export interface AiBranchScopeInfo {
    branchIds: string[];
    branchNames: string[];
    loginBranchName: string | null;
}
export declare function sanitizeChart(chart: unknown, columns: readonly AskAnswerColumn[]): AiChart | null;
export declare function storedColumns(json: Prisma.JsonValue | null): AskAnswerColumn[];
export declare function normalizeQuestion(text: string): string;
export declare class AiReportCore {
    private readonly prisma;
    private readonly requestContext;
    private readonly appSettings;
    private readonly runner;
    private readonly registry;
    private readonly access;
    private readonly logger;
    constructor(prisma: PrismaService, requestContext: RequestContextService, appSettings: AppSettingValueService, runner: AiQueryRunner, registry: AiAskRegistry, access: AiSqlAccess);
    rights(required: readonly MenuRight[], action: string): Promise<MenuRights>;
    caller(companyId: string, branchId: string | undefined): Promise<AiCaller>;
    settings(c: AiCaller): Promise<AiSettings>;
    usageToday(c: Pick<AiCaller, 'companyId' | 'userId'>, client?: Prisma.TransactionClient, day?: string): Promise<AiUsageToday>;
    usageOf(s: AiSettings, u: AiUsageToday): AiUsage;
    usage(c: AiCaller, s: AiSettings): Promise<AiUsage>;
    closeStale(where: Prisma.AiAskLogWhereInput): Promise<number>;
    loginBranch(c: AiCaller): Promise<string>;
    branchScope(c: AiCaller, s: AiSettings): Promise<AiBranchScopeInfo>;
    financialYear(companyId: string, todayIso: string): Promise<string | null>;
    runScope(c: AiCaller, b: AiBranchScopeInfo, todayIso?: string): AiRunScope;
    runStored(sql: string, catalogueVersion: string, scope: AiRunScope, s: AiSettings): Promise<AiRunResult>;
    answerOf(row: AiAskLog, run: AiRunResult | null, s: AiSettings, usage: AiUsage, opts: {
        source: AiAnswerSource;
        reportId?: string | null;
        dbMs?: number;
        totalMs?: number;
    }): AiAnswer;
}
