import { Prisma } from '@prisma/client';
export declare const LIVE_COUNT: {
    readonly REQUIRED: "PUR_COUNT_REQUIRED";
    readonly INVALID: "PUR_COUNT_INVALID";
    readonly DEAD_MISMATCH: "PUR_COUNT_DEAD_MISMATCH";
    readonly KG_PER_COUNT: "PUR_COUNT_KG_OUTSIDE";
    readonly ROAD_LOSS: "PUR_COUNT_ROAD_LOSS";
    readonly MISSING: "PUR_COUNT_MISSING";
    readonly SENT_KG: "PUR_COUNT_SENT_KG";
    readonly REASON_MISSING: "PUR_COUNT_REASON_MISSING";
};
export interface CountLineIn {
    billed: Prisma.Decimal;
    damaged: Prisma.Decimal;
    short: Prisma.Decimal;
    toBaseFactor: Prisma.Decimal;
    billedCount?: number | null;
    receivedCount?: number | null;
    damagedCount?: number | null;
    minKg: Prisma.Decimal | null;
    maxKg: Prisma.Decimal | null;
    lossPct: Prisma.Decimal | null;
}
export interface CountIssue {
    code: string;
    level: 'WARN' | 'REFUSE';
    field: string;
    params: Record<string, string>;
}
export interface CountResult {
    billedCount: number | null;
    receivedCount: number | null;
    damagedCount: number | null;
    missingCount: number;
    kgPerCount: Prisma.Decimal | null;
    roadLossPct: Prisma.Decimal;
    issues: CountIssue[];
}
export declare function judgeCountLine(l: CountLineIn, kgCheck: 'WARN' | 'REFUSE'): CountResult;
export declare function countView(l: CountLineIn): {
    billed: number | null;
    received: number | null;
    damaged: number | null;
    missing: number;
    kgPerCount: string | null;
    kgOutside: boolean;
    arrivedKgPerCount: string | null;
    roadLossKg: string;
    roadLossPct: string;
    allowedPct: string;
    lossAbove: boolean;
};
export declare function countIssueMessage(lineNo: number, item: string, i: CountIssue): string;
