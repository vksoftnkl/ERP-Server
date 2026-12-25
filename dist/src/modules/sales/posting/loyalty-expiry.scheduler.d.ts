import { OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { LoyaltyLedgerService } from './loyalty-ledger.service';
import { SalesContextService } from './sales-context.service';
export declare class LoyaltyExpiryScheduler implements OnApplicationBootstrap, OnModuleDestroy {
    private readonly prisma;
    private readonly loyalty;
    private readonly context;
    private readonly config;
    private readonly logger;
    private timers;
    private running;
    constructor(prisma: PrismaService, loyalty: LoyaltyLedgerService, context: SalesContextService, config: ConfigService);
    onApplicationBootstrap(): void;
    onModuleDestroy(): void;
    tick(): Promise<number>;
}
