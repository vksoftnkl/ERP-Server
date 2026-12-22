import { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from "../../database/prisma/prisma.service";
import { BugCheckRunner } from './bug-check.runner';
export declare class BugCheckScheduler implements OnApplicationBootstrap, OnModuleDestroy {
    private readonly prisma;
    private readonly runner;
    private readonly logger;
    private timer;
    private bootTimer;
    private ticking;
    readonly hour: number;
    readonly enabled: boolean;
    constructor(prisma: PrismaService, runner: BugCheckRunner, config: ConfigService);
    onApplicationBootstrap(): void;
    onModuleDestroy(): void;
    nextNightly(now?: Date): Date | null;
    tick(atStartup: boolean, now?: Date): Promise<string | null>;
}
