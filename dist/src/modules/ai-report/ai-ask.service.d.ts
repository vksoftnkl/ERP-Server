import { ConfigService } from '@nestjs/config';
import { Prisma, type AiAskLog } from '@prisma/client';
import { PrismaService } from "../../database/prisma/prisma.service";
import { AiAskRegistry } from './ai-ask.registry';
import { AiClaudeClient } from './ai-claude.client';
import { AiFakeClient } from './ai-fake.client';
import { AiOllamaClient } from './ai-ollama.client';
import { AiQueryRunner } from './ai-query.runner';
import { AiReportCore, type AiAnswer, type AiCaller, type AiUsage } from './ai-report.core';
import { AiSqlAccess } from './ai-sql-access';
import type { AiAskDto, AiAskGetQueryDto, AiAskIdDto, AiStatusQueryDto } from './dto/ai-report.dto';
export type AiStatusState = 'READY' | 'OFF' | 'NOT_SET_UP' | 'OFFLINE' | 'LIMIT';
export interface AiStatus {
    state: AiStatusState;
    reasonCode: string | null;
    model: string;
    effort: string;
    catalogueVersion: string;
    companyToday: number;
    companyCap: number;
    userToday: number;
    userCap: number;
    costTodayUsd: string;
    costCapUsd: string;
    canAsk: boolean;
    canSave: boolean;
    canRename: boolean;
    canDelete: boolean;
    canExport: boolean;
    showQuery: boolean;
    tryQuestions: string[];
    checkedOn: string;
}
export type AiAskPoll = {
    askId: string;
    state: 'RUNNING';
    elapsedMs: number;
} | {
    askId: string;
    state: 'DONE';
    answer: AiAnswer;
};
export declare class AiAskService {
    private readonly prisma;
    private readonly config;
    private readonly core;
    private readonly registry;
    private readonly runner;
    private readonly claude;
    private readonly fake;
    private readonly access;
    private readonly ollama;
    private readonly logger;
    constructor(prisma: PrismaService, config: ConfigService, core: AiReportCore, registry: AiAskRegistry, runner: AiQueryRunner, claude: AiClaudeClient, fake: AiFakeClient, access: AiSqlAccess, ollama: AiOllamaClient);
    private get engine();
    protected aiBudgetMs: number;
    status(q: AiStatusQueryDto): Promise<AiStatus>;
    private probe;
    ask(dto: AiAskDto): Promise<{
        askId: string;
        state: 'RUNNING';
        usage: AiUsage;
    }>;
    private thread;
    private questionOf;
    private fakeAllowed;
    private work;
    private overBudget;
    private run;
    private retryReason;
    private finishDone;
    private finishFailed;
    private reportBug;
    private writeEnd;
    private writeSpend;
    get(q: AiAskGetQueryDto): Promise<AiAskPoll>;
    ownAsk(c: AiCaller, askId: string, kinds?: readonly string[]): Promise<AiAskLog>;
    stop(dto: AiAskIdDto): Promise<{
        askId: string;
        state: string;
    }>;
    rerun(dto: AiAskIdDto): Promise<AiAnswer>;
    logFailedRun(base: Prisma.AiAskLogUncheckedCreateInput, e: unknown, started: number): Promise<void>;
}
