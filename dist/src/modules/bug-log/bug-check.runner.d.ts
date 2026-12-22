import { OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PgService } from "../../database/pg/pg.service";
import { PrismaService } from "../../database/prisma/prisma.service";
import { BugErrorRecorder } from './bug-error.recorder';
import { type BugRunTrigger } from './bug-log.constants';
import { type CheckHit } from './bug-log.utils';
export interface BugRule {
    bcCode: string;
    bcTitle: string;
    bcSeverity: string;
    bcSql: string;
}
export interface RuleOutcome {
    hits: number;
    inserted: number;
    closed: number;
    broken: boolean;
    gone?: boolean;
}
export interface RunLiveness {
    hold(): Promise<(() => Promise<void>) | null>;
    held(): Promise<boolean>;
}
export interface RunPulse {
    alive: boolean;
    heartbeat: Date;
}
export declare class BugCheckRunner implements OnApplicationBootstrap {
    private readonly prisma;
    private readonly pg;
    private readonly recorder;
    private readonly config;
    private readonly logger;
    private readonly active;
    liveness: RunLiveness;
    constructor(prisma: PrismaService, pg: PgService, recorder: BugErrorRecorder, config: ConfigService);
    get source(): string;
    onApplicationBootstrap(): void;
    failDeadRuns(now?: Date): Promise<number>;
    pulseOf(run: {
        bcrId: string;
        bcrStartedOn: Date;
    }, now?: Date): Promise<RunPulse>;
    skipTestData(): boolean;
    start(trigger: BugRunTrigger, userId: string | null, options?: {
        background?: boolean;
        now?: Date;
    }): Promise<{
        bcrStatus: string;
        bcrId: string;
        bcrTrigger: string;
        bcrUserId: string | null;
        bcrSince: Date | null;
        bcrStartedOn: Date;
        bcrEndedOn: Date | null;
        bcrRulesTotal: number;
        bcrRulesDone: number;
        bcrRulesBroken: number;
        bcrHitsNew: number;
        bcrHitsClosed: number;
        bcrError: string | null;
    }>;
    execute(runId: string, since: Date): Promise<void>;
    runRule(rule: BugRule, since: Date, windowYear?: string): Promise<RuleOutcome>;
    writeHits(rule: BugRule, hits: readonly CheckHit[], now: Date, windowYear: string): Promise<{
        inserted: number;
        closed: number;
    }>;
    writeBroken(rule: BugRule, rawFailure: string, now: Date): Promise<void>;
    closeRowsOfGoneRules(activeCodes: readonly string[]): Promise<number>;
}
export declare function pgRunLiveness(databaseUrl: string | undefined, pg: PgService): RunLiveness;
