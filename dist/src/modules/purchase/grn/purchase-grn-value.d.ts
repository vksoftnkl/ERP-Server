import { Prisma } from '@prisma/client';
import type { PurIssue } from '../invoice/purchase-invoice-checks';
export interface GrnValueLine {
    index: number;
    lineNo: number;
    received: Prisma.Decimal.Value;
    damaged: Prisma.Decimal.Value | null | undefined;
    rate: Prisma.Decimal.Value;
    charged?: Prisma.Decimal.Value | null;
}
export declare function grnRateIssues(lines: readonly GrnValueLine[]): PurIssue[];
export declare function grnNoValueIssue(provisional: Prisma.Decimal.Value, offbill: Prisma.Decimal.Value | null | undefined): PurIssue | null;
export declare function grnValueIssues(lines: readonly GrnValueLine[], provisional: Prisma.Decimal.Value, offbill: Prisma.Decimal.Value | null | undefined): PurIssue[];
export declare function grnSentValueIssues(dto: {
    header: {
        receivedBy?: string[] | null;
    };
    lines: {
        lineNo: number;
        receivedQty: number;
        damagedQty?: number | null;
        rate: number;
        excessAction?: string | null;
    }[];
    charges?: unknown[] | null;
}): PurIssue[];
