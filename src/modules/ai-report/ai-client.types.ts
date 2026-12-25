import type { AskAnswer } from './ai-answer.schema';
import type { AiCost } from './ai-cost';
import type { FollowUpStep } from './ai-prompt';
import type { AiEffort } from './ai-report.constants';

/** One call to the AI (the first try, or the one retry after a refused / failed query). */
export interface AiAskRequest {
  /** The user's question as typed (the fake client answers by it). */
  question: string;
  /** Today in India (YYYY-MM-DD) and the live branches the question may cover. */
  todayIso: string;
  branchNames: readonly string[];
  /** The user message actually sent: buildVolatileTurn(…) or buildRetryTurn(…). */
  turn: string;
  attempt: 1 | 2;
  /** The earlier steps of a follow-up thread (the fake echoes the last one). */
  followUps: readonly FollowUpStep[];
  model: string;
  effort: AiEffort;
  timeoutMs: number;
  /** Stop: aborting it ends the call with AIR_STOPPED. */
  signal?: AbortSignal;
}

export interface AiAskResult {
  answer: AskAnswer;
  /** The model that answered (response.model), or 'fake'. */
  servedBy: string;
  cost: AiCost;
  aiMs: number;
  requestId: string | null;
  stopReason: string;
}

/**
 * The Claude client, the local Ollama client and the fake share this shape. Every failure is thrown as an
 * AiReportError with its AIR_ code (KEY_INVALID, ACCOUNT_LIMIT, AI_BUSY, OFFLINE, AI_DECLINED,
 * AI_ANSWER_BAD, STOPPED, NOT_SET_UP).
 */
export interface AiClient {
  readonly kind: 'CLAUDE' | 'OLLAMA' | 'FAKE';
  /** A key is present (the key itself is never exposed). */
  isConfigured(): boolean;
  ask(req: AiAskRequest): Promise<AiAskResult>;
  /** Reachability (status OFFLINE): models.retrieve, no tokens billed. */
  probe(model: string, signal?: AbortSignal): Promise<void>;
}
