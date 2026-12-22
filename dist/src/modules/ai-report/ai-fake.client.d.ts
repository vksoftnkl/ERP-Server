import type { AskAnswer } from './ai-answer.schema';
import type { AiAskRequest, AiAskResult, AiClient } from './ai-client.types';
export type FakeFailure = 'REFUSAL' | 'MAX_TOKENS' | 'BAD_JSON' | 'BAD_SHAPE' | 'CONNECTION' | 'TIMEOUT' | 'AUTH' | 'PERMISSION' | 'RATE_LIMIT' | 'OVERLOADED' | 'SERVER_ERROR' | 'SPEND_LIMIT' | 'BILLING' | 'BAD_REQUEST' | 'NOT_FOUND' | 'TOO_LARGE' | 'UNPROCESSABLE';
export interface FakeEntry {
    answer?: AskAnswer;
    attempts?: AskAnswer[];
    fail?: FakeFailure;
    delayMs?: number;
}
export interface FakeFile {
    version: number;
    answers: Record<string, FakeEntry>;
}
export declare function useFakeFor(question: string, nodeEnv: string | undefined, allowFake: boolean): boolean;
export declare function fakeKey(question: string): string;
export declare class AiFakeClient implements AiClient {
    readonly kind: "FAKE";
    isConfigured(): boolean;
    probe(): Promise<void>;
    ask(req: AiAskRequest): Promise<AiAskResult>;
    private answer;
    private fill;
    private fail;
    private load;
}
