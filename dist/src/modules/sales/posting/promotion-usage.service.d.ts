import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import type { PromotionApplied, PromotionCheckOptions, PromotionIssue, PromotionUsageDoc } from './types/promotion.types';
export declare class PromotionUsageService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    record(tx: Prisma.TransactionClient, doc: PromotionUsageDoc, applied: PromotionApplied[]): Promise<number>;
    reverse(tx: Prisma.TransactionClient, doc: {
        docId: string;
        accYear: string;
    }, reason: string, createdBy?: string): Promise<number>;
    check(tx: Prisma.TransactionClient, doc: PromotionUsageDoc, applied: PromotionApplied[], opts?: PromotionCheckOptions): Promise<PromotionIssue[]>;
}
