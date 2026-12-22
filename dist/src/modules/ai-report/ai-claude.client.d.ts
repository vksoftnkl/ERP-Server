import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import type { BetaJSONOutputFormat, BetaMessage, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { type AskAnswer } from './ai-answer.schema';
import type { AiAskRequest, AiAskResult, AiClient } from './ai-client.types';
import { AiReportError, type AiSpend } from './ai-report.errors';
export interface AiSdk {
    beta: {
        messages: {
            create(params: MessageCreateParamsNonStreaming, options?: Anthropic.RequestOptions): PromiseLike<BetaMessage>;
        };
    };
    models: {
        retrieve(modelID: string, params?: undefined, options?: Anthropic.RequestOptions): PromiseLike<unknown>;
    };
}
export type AiSdkFactory = (opts: {
    apiKey: string;
    timeoutMs: number;
}) => AiSdk;
export declare const AI_SDK_FACTORY: unique symbol;
export declare const ASK_ANSWER_FORMAT: BetaJSONOutputFormat;
export declare function buildAskParams(req: AiAskRequest): MessageCreateParamsNonStreaming;
export declare function ourFaultReport(e: unknown): string;
export declare function mapAiError(e: unknown, signal?: AbortSignal): AiReportError;
export declare function readAnswer(msg: BetaMessage, spend: AiSpend): AskAnswer;
export declare function answerText(content: BetaMessage['content']): string;
export declare function parseAnswerText(text: string, spend?: AiSpend): AskAnswer;
export declare class AiClaudeClient implements AiClient {
    private readonly config;
    readonly kind: "CLAUDE";
    private readonly logger;
    private sdk;
    private readonly sdkFactory;
    constructor(config: ConfigService, sdkFactory?: AiSdkFactory);
    get model(): string;
    get timeoutMs(): number;
    isConfigured(): boolean;
    ask(req: AiAskRequest): Promise<AiAskResult>;
    probe(model: string, signal?: AbortSignal): Promise<void>;
    private costOf;
    private apiKey;
    private client;
}
