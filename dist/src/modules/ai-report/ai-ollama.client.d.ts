import { ConfigService } from '@nestjs/config';
import type { AiAskRequest, AiAskResult, AiClient } from './ai-client.types';
export declare class AiOllamaClient implements AiClient {
    private readonly config;
    readonly kind: "OLLAMA";
    private readonly logger;
    constructor(config: ConfigService);
    get model(): string;
    get timeoutMs(): number;
    private get url();
    isConfigured(): boolean;
    ask(req: AiAskRequest): Promise<AiAskResult>;
    probe(model: string, signal?: AbortSignal): Promise<void>;
    private choose;
    private call;
    private map;
    private noModel;
}
