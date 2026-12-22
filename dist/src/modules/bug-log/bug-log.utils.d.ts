import type { ConfigService } from '@nestjs/config';
import { type BugRunTrigger } from './bug-log.constants';
export declare function isUuid(value: unknown): value is string;
export declare function uuidOrNull(value: unknown): string | null;
export declare function cut(value: string, max: number): string;
export declare function textOrNull(value: unknown, max: number): string | null;
export declare function resolveBugLogSource(env: Record<string, string | undefined>, databaseUrl: string | undefined, host?: string): string;
export declare const SECRET_MASK = "[removed]";
export declare function isSecretKey(key: string): boolean;
export declare const STRIP_LIMITS: {
    readonly nodes: 5000;
    readonly chars: 64000;
    readonly keys: 200;
    readonly items: 200;
    readonly string: 8000;
};
interface StripBudget {
    nodes: number;
    chars: number;
}
export declare function stripSecrets(value: unknown, depth?: number, budget?: StripBudget): unknown;
export declare function capJson(value: unknown, maxChars: number): unknown;
export declare function stripUrlSecrets(url: string): string;
export declare function detailUrl(routePath: string | null, url: string): string;
export declare function maskPath(path: string): string;
export declare function maskForKey(message: string): string;
export declare function routeLabel(method: string, routePath: string | null, url: string): string;
export interface ErrorRequestLike {
    method?: unknown;
    originalUrl?: unknown;
    url?: unknown;
    route?: {
        path?: unknown;
    } | null;
    params?: unknown;
    query?: unknown;
    body?: unknown;
    ip?: unknown;
    user?: {
        sub?: unknown;
        device_id?: unknown;
        company_id?: unknown;
        branch_id?: unknown;
    } | null;
    contextScope?: {
        company_id?: unknown;
        branch_id?: unknown;
    } | null;
    clientInfo?: Record<string, unknown> | null;
}
export interface BugErrorRecord {
    source: string;
    companyId: string | null;
    branchId: string | null;
    code: string;
    key: string;
    message: string;
    route: string;
    userId: string | null;
    deviceId: string | null;
    appVersion: string | null;
    details: Record<string, unknown>;
}
export declare function errorMessageOf(exception: unknown): string;
export declare function prismaSafeMessage(message: string): string;
export declare function buildErrorRecord(input: {
    source: string;
    exception: unknown;
    request: ErrorRequestLike;
    statusCode: number;
    code: string | null;
}): BugErrorRecord;
export declare const NUL_MARK = "\u2400";
export declare function withoutNul<T>(value: T): T;
export declare function escapeLike(text: string): string;
export interface RuleOutputRow {
    company_id?: unknown;
    branch_id?: unknown;
    doc_type?: unknown;
    doc_id?: unknown;
    doc_acc_year?: unknown;
    doc_no?: unknown;
    user_id?: unknown;
    message?: unknown;
    detail?: unknown;
}
export interface CheckHit {
    key: string;
    companyId: string | null;
    branchId: string | null;
    docType: string | null;
    docId: string | null;
    docAccYear: string | null;
    docNo: string | null;
    userId: string | null;
    message: string;
    detail: unknown;
}
export declare function checkKey(code: string, companyId: string | null, docType: string | null, docId: string | null): string;
export declare function brokenKey(code: string): string;
export declare function checkHitsOf(code: string, rows: readonly RuleOutputRow[]): CheckHit[];
export declare function accYearStartIst(now: Date): Date;
export declare function istTodayAt(now: Date, hour: number): Date;
export declare function dueTrigger(input: {
    now: Date;
    lastStartedOn: Date | null;
    hour: number;
    atStartup: boolean;
}): BugRunTrigger | null;
export declare function nextNightlyAt(now: Date, hour: number): Date;
export declare function istText(value: Date | null | undefined): string | null;
export declare function nightlyHourOf(raw: string | undefined, fallback: number): number;
export type BugCaptureRole = 'SITE' | 'LIVE' | 'NONE';
export declare const SERVER_ROLE_ENV = "SERVER_ROLE";
export declare function bugCaptureRoleOf(config: Pick<ConfigService, 'get'> | null | undefined): BugCaptureRole;
export declare function bugCaptureRoleFromText(raw: string | undefined): BugCaptureRole;
export declare function bugCaptureOn(config: Pick<ConfigService, 'get'> | null | undefined): boolean;
export declare function accYearLabelOf(at: Date): string;
export declare function insideCheckWindow(docAccYear: string | null, windowYear: string): boolean;
export declare function moreKey(code: string, companyId: string | null): string;
export declare function capHits(code: string, title: string, hits: readonly CheckHit[], max: number): CheckHit[];
export declare function bugChecksEnabled(raw: string | undefined): boolean;
export declare function errorText(error: unknown): string;
export {};
