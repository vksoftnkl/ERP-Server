import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AppSettingValueService } from '../settings/appSettings/app-setting-value.service';
import { CLOCK_ERR } from './clock.errors';
import { type ServerRole } from './server-role';
export type ClockMode = 'OFF' | 'WARN' | 'BLOCK';
export interface ClockSettings {
    check: ClockMode;
    limitMinutes: number;
    internetCheck: boolean;
}
export interface ClockStop {
    code: typeof CLOCK_ERR.BEHIND_LAST_ENTRY;
    markAt: string;
    serverTime: string;
}
export interface ServerClockReading {
    behind: boolean;
    markAt: string | null;
    serverTime: string;
}
export interface ClockResetResult {
    markBefore: string | null;
    markAfter: string | null;
    serverTime: string;
}
export interface InternetReading {
    offsetMs: number;
}
export interface FetchedTime {
    status: number;
    body: string;
    dateHeader: string | null;
}
export declare const CLOCK_SETTING_KEYS: {
    readonly CHECK: "system.clock_check";
    readonly LIMIT_MINUTES: "system.clock_limit_minutes";
    readonly INTERNET_CHECK: "system.clock_internet_check";
};
export declare const CLOCK_DEFAULTS: ClockSettings;
export declare class ClockService {
    private readonly prisma;
    private readonly appSettings;
    private readonly config?;
    private readonly requestContext?;
    private readonly logger;
    private settingsCache;
    private lastRaiseAt;
    private readonly pcSaveWarnedAt;
    private internetCache;
    constructor(prisma: PrismaService, appSettings: AppSettingValueService, config?: ConfigService | undefined, requestContext?: RequestContextService | undefined);
    protected nowMs(): number;
    role(): ServerRole;
    internetUrl(): string;
    settings(): Promise<ClockSettings>;
    judgePcTime(p: {
        pcTime: string | null | undefined;
        at: 'LOGIN' | 'SAVE';
        userId?: string | null;
        loginName?: string | null;
        deviceId?: string | null;
        companyId?: string | null;
        branchId?: string | null;
        route?: string | null;
    }): Promise<void>;
    readServerClock(client: Pick<Prisma.TransactionClient, '$queryRaw'>, limitMinutes?: number): Promise<ServerClockReading>;
    judgeServerClockAtLogin(p: {
        userId: string;
        loginName: string;
        deviceId: string | null;
        companyId: string | null;
        branchId: string | null;
        isSuperAdmin: boolean;
    }): Promise<ClockStop | null>;
    raiseMark(source: 'LOGIN' | 'SAVE'): Promise<void>;
    checkInternetTime(p: {
        userId: string;
        loginName?: string | null;
        deviceId?: string | null;
        companyId?: string | null;
        branchId?: string | null;
        isSuperAdmin: boolean;
    }): Promise<void>;
    private internetReading;
    private measureInternet;
    protected fetchTime(url: string, insecure: boolean): Promise<FetchedTime>;
    reset(p: {
        userId: string | null;
        reason: string | null | undefined;
    }): Promise<ClockResetResult>;
    private logEvent;
    private scopeOf;
}
export declare function readClockSettings(valueOf: (key: string) => string | null): ClockSettings;
export declare function remoteTimeOf(fetched: FetchedTime): number | null;
