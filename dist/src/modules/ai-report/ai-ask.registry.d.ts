import { OnModuleDestroy } from '@nestjs/common';
import type { AirCode } from './ai-report.errors';
import type { AiRunResult } from './ai-query.runner';
export declare function answerChars(run: AiRunResult): number;
export declare class AiAskRegistry implements OnModuleDestroy {
    private readonly running;
    private readonly answers;
    private keptChars;
    private offlineUntil;
    private probeResult;
    private probePending;
    start(askId: string): AbortSignal;
    holds(askId: string): boolean;
    abort(askId: string): boolean;
    finish(askId: string): void;
    keep(askId: string, run: AiRunResult, now?: number, maxChars?: number): void;
    kept(askId: string, now?: number): AiRunResult | null;
    keptSize(): {
        answers: number;
        chars: number;
    };
    private drop;
    private prune;
    markOffline(now?: number): void;
    isMarkedOffline(now?: number): boolean;
    probe(run: () => Promise<AirCode | null>, now?: number): Promise<AirCode | null>;
    onModuleDestroy(): void;
}
