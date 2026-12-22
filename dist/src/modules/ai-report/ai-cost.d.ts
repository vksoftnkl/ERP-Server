import { Prisma } from '@prisma/client';
export interface ModelPrice {
    input: string;
    output: string;
    cacheRead: string;
    cacheWrite: string;
    cacheWrite1h: string;
}
export declare const AI_PRICES: ReadonlyArray<readonly [string, ModelPrice]>;
export declare function priceFor(model: string | null | undefined): {
    price: ModelPrice;
    known: boolean;
};
export interface AttemptUsage {
    model?: string | null;
    input_tokens: number | null;
    output_tokens: number | null;
    cache_read_input_tokens: number | null;
    cache_creation_input_tokens: number | null;
    cache_creation?: {
        ephemeral_5m_input_tokens?: number | null;
        ephemeral_1h_input_tokens?: number | null;
    } | null;
    type?: string;
}
export interface AiCost {
    costUsd: Prisma.Decimal;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    fallbackUsed: boolean;
    priceKnown: boolean;
}
export declare function costOf(top: AttemptUsage, iterations: readonly AttemptUsage[] | null | undefined, requestModel: string): AiCost;
export declare const ZERO_COST: AiCost;
