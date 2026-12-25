import type { AskAnswer } from './ai-answer.schema';
import type { AiCost } from './ai-cost';
import type { FollowUpStep } from './ai-prompt';
import type { AiEffort } from './ai-report.constants';
export interface AiAskRequest {
    question: string;
    todayIso: string;
    branchNames: readonly string[];
    turn: string;
    attempt: 1 | 2;
    followUps: readonly FollowUpStep[];
    model: string;
    effort: AiEffort;
    timeoutMs: number;
    signal?: AbortSignal;
}
export interface AiAskResult {
    answer: AskAnswer;
    servedBy: string;
    cost: AiCost;
    aiMs: number;
    requestId: string | null;
    stopReason: string;
}
export interface AiClient {
    readonly kind: 'CLAUDE' | 'OLLAMA' | 'FAKE';
    isConfigured(): boolean;
    ask(req: AiAskRequest): Promise<AiAskResult>;
    probe(model: string, signal?: AbortSignal): Promise<void>;
}
