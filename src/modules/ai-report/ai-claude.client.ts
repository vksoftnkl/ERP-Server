import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic, {
  AnthropicError,
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
  AuthenticationError,
  CredentialsError,
  InternalServerError,
  OverloadedError,
  PaymentRequiredError,
  PermissionDeniedError,
  RateLimitError,
} from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type {
  BetaJSONOutputFormat,
  BetaMessage,
  BetaTextBlock,
  MessageCreateParamsNonStreaming,
} from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { AskAnswerSchema, type AskAnswer } from './ai-answer.schema';
import type { AiAskRequest, AiAskResult, AiClient } from './ai-client.types';
import { costOf, ZERO_COST, type AiCost, type AttemptUsage } from './ai-cost';
import { FIXED_PREFIX } from './ai-prompt';
import {
  AI_DEFAULT_MODEL,
  AI_DEFAULT_TIMEOUT_MS,
  AI_FALLBACK_BETA,
  AI_MAX_TOKENS,
  AI_PROBE_TIMEOUT_MS,
  AI_SDK_MAX_RETRIES,
} from './ai-report.constants';
import { AIR_ERR, AiReportError, type AiSpend } from './ai-report.errors';

/**
 * The Claude call (plan §4.5). One SDK client per process, made on first use from
 * ANTHROPIC_API_KEY only (an explicit key: the SDK then reads no other credential). The key is
 * never logged, returned or put in an error.
 *
 * Request: beta Messages API, non-streaming, max_tokens 16000, adaptive thinking, effort set
 * explicitly (Opus 5.5's own default is medium), structured output through
 * `output_config.format` (the JSON schema of AskAnswerSchema), server-side refusal fallbacks
 * (`fallbacks: 'default'` under the server-side-fallback-2026-07-01 beta), the fixed prefix as
 * the system prompt with cache_control. No tools, no tool_choice, no temperature / top_p. The
 * SDK's own retries are the only retries: ONE (finding 11, 13-12), and the ask service ends all
 * of one ask's AI calls within AI_ASK_AI_BUDGET_MS through the signal it passes.
 *
 * Response: stop_reason is checked BEFORE the content is read; only the text AFTER the last
 * `fallback` block is the answer (finding 7: what comes before it is the declining model's); it
 * is parsed and checked with zod here (create, not parse: a refusal or a cut-off answer must not
 * be mistaken for a parse failure).
 */

/** The SDK surface this client uses (a mocked one in the specs). */
export interface AiSdk {
  beta: {
    messages: {
      create(
        params: MessageCreateParamsNonStreaming,
        options?: Anthropic.RequestOptions,
      ): PromiseLike<BetaMessage>;
    };
  };
  models: {
    retrieve(
      modelID: string,
      params?: undefined,
      options?: Anthropic.RequestOptions,
    ): PromiseLike<unknown>;
  };
}

export type AiSdkFactory = (opts: { apiKey: string; timeoutMs: number }) => AiSdk;
export const AI_SDK_FACTORY = Symbol('AI_SDK_FACTORY');

const defaultSdkFactory: AiSdkFactory = ({ apiKey, timeoutMs }) =>
  new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: AI_SDK_MAX_RETRIES });

/** The structured-output schema sent to the API (the SDK's transform keeps it API-safe). */
export const ASK_ANSWER_FORMAT: BetaJSONOutputFormat = {
  type: 'json_schema',
  schema: betaZodOutputFormat(AskAnswerSchema).schema,
};

/** The request body for one ask (exported for the spec). */
export function buildAskParams(req: AiAskRequest): MessageCreateParamsNonStreaming {
  return {
    model: req.model,
    max_tokens: AI_MAX_TOKENS,
    thinking: { type: 'adaptive' },
    output_config: { effort: req.effort, format: ASK_ANSWER_FORMAT },
    betas: [AI_FALLBACK_BETA],
    fallbacks: 'default',
    system: [{ type: 'text', text: FIXED_PREFIX, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: req.turn }],
  };
}

const ACCOUNT_LIMIT_CODES: ReadonlySet<string> = new Set([
  'enforced_spend_limit_reached',
  'contract_spend_limit_reached',
  'ramp_limit_exceeded',
  'linked_organization_spend_limit_reached',
  'linked_organization_billing_unavailable',
  'linked_billing_required',
  'organization_on_hold',
]);

/**
 * The AI service refused THIS server's request (finding 4, 13-12): a malformed or unknown request —
 * a wrong AI_MODEL (404), a beta header or option it no longer takes (400 / 422), a prompt too big
 * (413). Retrying cannot help and it is not the service being busy: the user reads AIR_NOT_SET_UP
 * and the Bug Log gets the fault (it is ours).
 */
const OUR_FAULT_STATUSES: ReadonlySet<number> = new Set([400, 404, 413, 422]);

/**
 * The Bug Log text of a request the AI service refused: the class, HTTP status, error type and
 * code, and the service's own message with long quoted parts cut out (they could echo part of the
 * request) — never the key, the prompt or the request id (one row per fault, not per call).
 */
export function ourFaultReport(e: unknown): string {
  const err = e as {
    constructor?: { name?: string };
    status?: unknown;
    type?: unknown;
    errorCode?: unknown;
    apiMessage?: unknown;
  };
  const tag = [
    err.constructor?.name,
    typeof err.status === 'number' ? `HTTP ${err.status}` : null,
    typeof err.type === 'string' ? err.type : null,
    typeof err.errorCode === 'string' ? err.errorCode : null,
  ]
    .filter(Boolean)
    .join(', ');
  const said =
    typeof err.apiMessage === 'string'
      ? err.apiMessage
          .replace(/sk-ant-[A-Za-z0-9_-]+/g, 'sk-ant-***')
          .replace(/(["'`])[^"'`\n]{40,}\1/g, '$1…$1')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 300)
      : '';
  return `Ask NexERP: the AI service refused this server's request (${tag})${said ? `: ${said}` : ''}`;
}

/**
 * SDK error → AIR code, most specific class first (plan §4.3 step 4). The message names the
 * class, status, error type / code and request id only — never the key or the request body.
 */
export function mapAiError(e: unknown, signal?: AbortSignal): AiReportError {
  if (e instanceof AiReportError) return e;
  if (e instanceof APIUserAbortError || signal?.aborted) {
    return new AiReportError(AIR_ERR.STOPPED, 'The question was stopped.', { cause: e });
  }
  const tag = describe(e);
  if (e instanceof APIConnectionTimeoutError) {
    return new AiReportError(AIR_ERR.OFFLINE, `The AI service did not answer in time (${tag}).`, {
      cause: e,
    });
  }
  if (e instanceof APIConnectionError) {
    return new AiReportError(AIR_ERR.OFFLINE, `Cannot reach the AI service (${tag}).`, {
      cause: e,
    });
  }
  if (e instanceof APIError) {
    const code = e.errorCode ?? '';
    if (
      e instanceof PaymentRequiredError ||
      e.type === 'billing_error' ||
      ACCOUNT_LIMIT_CODES.has(code)
    ) {
      return new AiReportError(
        AIR_ERR.ACCOUNT_LIMIT,
        `The AI account refused on billing or a spend limit (${tag}).`,
        {
          cause: e,
        },
      );
    }
    if (e instanceof AuthenticationError || e instanceof PermissionDeniedError) {
      return new AiReportError(
        AIR_ERR.KEY_INVALID,
        `The AI service did not accept the key (${tag}).`,
        { cause: e },
      );
    }
    if (typeof e.status === 'number' && OUR_FAULT_STATUSES.has(e.status)) {
      return new AiReportError(
        AIR_ERR.NOT_SET_UP,
        `The AI service refused this server's request (${tag}).`,
        { cause: e, extra: { setup: 'AI_REQUEST' }, bugReport: ourFaultReport(e) },
      );
    }
    if (
      e instanceof RateLimitError ||
      e instanceof OverloadedError ||
      e instanceof InternalServerError
    ) {
      return new AiReportError(AIR_ERR.AI_BUSY, `The AI service is busy (${tag}).`, { cause: e });
    }
    return new AiReportError(AIR_ERR.AI_BUSY, `The AI service refused the request (${tag}).`, {
      cause: e,
    });
  }
  if (e instanceof CredentialsError) {
    return new AiReportError(AIR_ERR.NOT_SET_UP, 'This server has no AI key.', {
      cause: e,
      extra: { setup: 'AI_KEY' },
    });
  }
  if (e instanceof AnthropicError) {
    return new AiReportError(AIR_ERR.AI_BUSY, `The AI client failed (${tag}).`, { cause: e });
  }
  return new AiReportError(AIR_ERR.AI_BUSY, `The AI call failed (${tag}).`, { cause: e });
}

function describe(e: unknown): string {
  if (e instanceof APIError) {
    return [
      e.constructor.name,
      e.status !== undefined ? `HTTP ${e.status}` : null,
      e.type,
      e.errorCode,
      e.requestID ? `request ${e.requestID}` : null,
    ]
      .filter(Boolean)
      .join(', ');
  }
  return e instanceof Error ? e.constructor.name : typeof e;
}

/** The text of the answer, read only after stop_reason said it is complete. */
export function readAnswer(msg: BetaMessage, spend: AiSpend): AskAnswer {
  switch (msg.stop_reason) {
    case 'end_turn':
      break;
    case 'refusal': {
      const category = msg.stop_details?.category ?? 'none';
      throw new AiReportError(
        AIR_ERR.AI_DECLINED,
        `The AI declined this question (category ${category}).`,
        {
          params: { category },
          spend,
        },
      );
    }
    case 'max_tokens':
      throw new AiReportError(AIR_ERR.AI_ANSWER_BAD, 'The answer was cut off at the token limit.', {
        spend,
      });
    default:
      throw new AiReportError(
        AIR_ERR.AI_ANSWER_BAD,
        `The answer ended with stop_reason ${String(msg.stop_reason)}.`,
        {
          spend,
        },
      );
  }
  return parseAnswerText(answerText(msg.content), spend);
}

/**
 * The answer's text: the text blocks AFTER the last `fallback` block (BetaFallbackBlock, type
 * 'fallback' in @anthropic-ai/sdk 1.20.0). A fallback block marks where a model that declined
 * hands over to the next one; anything before it is the declining model's output, not the answer.
 */
export function answerText(content: BetaMessage['content']): string {
  let start = 0;
  content.forEach((b, i) => {
    if (b.type === 'fallback') start = i + 1;
  });
  return content
    .slice(start)
    .filter((b): b is BetaTextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');
}

/** JSON → AskAnswerSchema; anything else is AIR_AI_ANSWER_BAD. */
export function parseAnswerText(text: string, spend?: AiSpend): AskAnswer {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AiReportError(AIR_ERR.AI_ANSWER_BAD, 'The answer is not JSON.', { spend });
  }
  const parsed = AskAnswerSchema.safeParse(json);
  if (!parsed.success) {
    const where = parsed.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.code}`)
      .join('; ');
    throw new AiReportError(
      AIR_ERR.AI_ANSWER_BAD,
      `The answer does not match the answer shape (${where}).`,
      { spend },
    );
  }
  return parsed.data;
}

@Injectable()
export class AiClaudeClient implements AiClient {
  readonly kind = 'CLAUDE' as const;
  private readonly logger = new Logger(AiClaudeClient.name);
  private sdk: AiSdk | null = null;
  private readonly sdkFactory: AiSdkFactory;

  constructor(
    private readonly config: ConfigService,
    @Optional() @Inject(AI_SDK_FACTORY) sdkFactory?: AiSdkFactory,
  ) {
    this.sdkFactory = sdkFactory ?? defaultSdkFactory;
  }

  get model(): string {
    return this.config.get<string>('ai.model') || AI_DEFAULT_MODEL;
  }

  get timeoutMs(): number {
    return this.config.get<number>('ai.timeoutMs') || AI_DEFAULT_TIMEOUT_MS;
  }

  isConfigured(): boolean {
    return this.apiKey() !== '';
  }

  async ask(req: AiAskRequest): Promise<AiAskResult> {
    const sdk = this.client();
    const started = Date.now();
    let msg: BetaMessage;
    try {
      msg = await sdk.beta.messages.create(buildAskParams(req), {
        timeout: req.timeoutMs,
        maxRetries: AI_SDK_MAX_RETRIES,
        signal: req.signal,
      });
    } catch (e) {
      const err = mapAiError(e, req.signal);
      this.logger.warn(`Ask NexERP call failed: ${err.code} — ${err.message}`);
      throw err;
    }
    const aiMs = Date.now() - started;
    const cost = this.costOf(msg, req.model);
    const servedBy = msg.model ?? req.model;
    const answer = readAnswer(msg, { cost, servedBy, aiMs });
    return {
      answer,
      servedBy,
      cost,
      aiMs,
      requestId: (msg as BetaMessage & { _request_id?: string | null })._request_id ?? null,
      stopReason: String(msg.stop_reason),
    };
  }

  async probe(model: string, signal?: AbortSignal): Promise<void> {
    try {
      await this.client().models.retrieve(model, undefined, {
        timeout: AI_PROBE_TIMEOUT_MS,
        maxRetries: 0,
        signal,
      });
    } catch (e) {
      throw mapAiError(e, signal);
    }
  }

  private costOf(msg: BetaMessage, requestModel: string): AiCost {
    const u = msg.usage;
    if (!u) return ZERO_COST;
    const top: AttemptUsage = { ...u, model: msg.model ?? requestModel };
    return costOf(top, u.iterations ?? null, requestModel);
  }

  private apiKey(): string {
    return (this.config.get<string>('ai.apiKey') ?? '').trim();
  }

  private client(): AiSdk {
    if (this.sdk) return this.sdk;
    const apiKey = this.apiKey();
    if (!apiKey)
      throw new AiReportError(AIR_ERR.NOT_SET_UP, 'This server has no AI key (ANTHROPIC_API_KEY).');
    this.sdk = this.sdkFactory({ apiKey, timeoutMs: this.timeoutMs });
    return this.sdk;
  }
}
