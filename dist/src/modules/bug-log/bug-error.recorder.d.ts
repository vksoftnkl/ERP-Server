import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type ServerErrorReport, type ServerErrorSink } from "../../common/bug-capture/server-error-sink";
import { PrismaService } from "../../database/prisma/prisma.service";
import { type BugErrorRecord } from './bug-log.utils';
export declare class BugErrorRecorder implements ServerErrorSink, OnModuleInit, OnModuleDestroy {
    private readonly prisma;
    private readonly config;
    private readonly logger;
    readonly source: string;
    private readonly inflight;
    private readonly waiting;
    private workers;
    private dropped;
    private lastFailLogAt;
    private registered;
    constructor(prisma: PrismaService, config: ConfigService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    record(report: ServerErrorReport): void;
    pendingCount(): number;
    private enqueue;
    private wake;
    private drain;
    private nextWaiting;
    write(record: BugErrorRecord, times: number): Promise<'BUMPED' | 'INSERTED'>;
    private drop;
    private logFailure;
}
