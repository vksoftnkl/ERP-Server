import { Prisma } from '@prisma/client';
import { type AiEffort } from './ai-report.constants';
export type AiBranchScope = 'COMPANY' | 'LOGIN_BRANCH';
export interface AiSettings {
    askEnabled: boolean;
    dailyQuestionsCompany: number;
    dailyQuestionsUser: number;
    dailyCostLimitUsd: Prisma.Decimal;
    showQuery: boolean;
    branchScope: AiBranchScope;
    rowCap: number;
    queryTimeoutMs: number;
    effort: AiEffort;
}
export declare function readAiSettings(get: (key: string) => string | null): AiSettings;
export type AiLimitScope = 'COMPANY' | 'USER' | 'COST';
export interface AiUsageToday {
    companyToday: number;
    userToday: number;
    costTodayUsd: Prisma.Decimal;
    runningToday?: number;
}
export declare function costWithReserve(u: AiUsageToday): Prisma.Decimal;
export declare function limitReached(s: AiSettings, u: AiUsageToday): AiLimitScope | null;
export declare function istDay(now?: Date): string;
