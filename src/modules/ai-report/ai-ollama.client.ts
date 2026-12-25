import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiAskRequest, AiAskResult, AiClient } from './ai-client.types';
import { ZERO_COST } from './ai-cost';
import {
  AI_DEFAULT_TIMEOUT_MS,
  AI_PROBE_TIMEOUT_MS,
  OLLAMA_DEFAULT_MODEL,
  OLLAMA_DEFAULT_URL,
  OLLAMA_KEEP_ALIVE,
} from './ai-report.constants';
import { AIR_ERR, AiReportError } from './ai-report.errors';
import {
  askReady,
  CHOICE_FORMAT,
  CHOICE_PROMPT,
  choiceTurn,
  type ReadyChoice,
} from './ready/ready-ask';
import type { ReadyReportId } from './ready/ready-reports';

/**
 * Ask NexERP on a local Ollama (AI_ENGINE=OLLAMA, plan-ask-nexerp-ollama-2026-12-24). The model
 * only names one of the ready-made reports; the SQL is the server's own, so there is nothing to
 * retry. Nothing leaves the server and an ask costs nothing. Failures use the Claude client's codes:
 * not reachable AIR_OFFLINE, the model is not installed AIR_NOT_SET_UP, a bad answer
 * AIR_AI_ANSWER_BAD.
 */
@Injectable()
export class AiOllamaClient implements AiClient {
  readonly kind = 'OLLAMA' as const;
  private readonly logger = new Logger(AiOllamaClient.name);

  constructor(private readonly config: ConfigService) {}

  get model(): string {
    return this.config.get<string>('ai.ollamaModel') || OLLAMA_DEFAULT_MODEL;
  }

  get timeoutMs(): number {
    return this.config.get<number>('ai.timeoutMs') || AI_DEFAULT_TIMEOUT_MS;
  }

  private get url(): string {
    return (this.config.get<string>('ai.ollamaUrl') || OLLAMA_DEFAULT_URL).replace(/\/+$/, '');
  }

  isConfigured(): boolean {
    return true;
  }

  async ask(req: AiAskRequest): Promise<AiAskResult> {
    const started = Date.now();
    const answer = await askReady(
      {
        question: req.question,
        earlier: req.followUps.map((f) => f.question),
        todayIso: req.todayIso,
        branchNames: req.branchNames,
      },
      (question, previous) => this.choose(req, question, previous),
    );
    return {
      answer,
      servedBy: req.model,
      cost: ZERO_COST,
      aiMs: Date.now() - started,
      requestId: null,
      stopReason: 'end_turn',
    };
  }

  /** The service answers and has the model. */
  async probe(model: string, signal?: AbortSignal): Promise<void> {
    const body = (await this.call('/api/tags', null, AI_PROBE_TIMEOUT_MS, signal)) as {
      models?: Array<{ name?: unknown }>;
    };
    const names = (body.models ?? []).map((m) => m.name);
    if (!names.includes(model) && !names.includes(`${model}:latest`)) throw this.noModel(model);
  }

  private async choose(
    req: AiAskRequest,
    question: string,
    previous: ReadyReportId | null,
  ): Promise<ReadyChoice> {
    const body = (await this.call(
      '/api/chat',
      {
        model: req.model,
        stream: false,
        think: false,
        format: CHOICE_FORMAT,
        keep_alive: OLLAMA_KEEP_ALIVE,
        options: { temperature: 0, num_ctx: 4096, num_predict: 60 },
        messages: [
          { role: 'system', content: CHOICE_PROMPT },
          { role: 'user', content: choiceTurn(question, previous) },
        ],
      },
      req.timeoutMs,
      req.signal,
    )) as { message?: { content?: unknown } };
    let report: unknown;
    try {
      report = (JSON.parse(String(body.message?.content)) as { report?: unknown } | null)?.report;
    } catch {
      report = undefined;
    }
    if (!(CHOICE_FORMAT.properties.report.enum as readonly unknown[]).includes(report)) {
      throw new AiReportError(AIR_ERR.AI_ANSWER_BAD, 'The local AI did not name a report.');
    }
    return report as ReadyChoice;
  }

  private async call(
    path: string,
    body: unknown,
    timeoutMs: number,
    stop?: AbortSignal,
  ): Promise<unknown> {
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      const res = await fetch(`${this.url}${path}`, {
        ...(body === null
          ? {}
          : {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }),
        signal: stop ? AbortSignal.any([stop, timeout]) : timeout,
      });
      if (res.status === 404 && body !== null) throw this.noModel(this.model);
      if (!res.ok) {
        throw new AiReportError(AIR_ERR.AI_BUSY, `The local AI answered HTTP ${res.status}.`);
      }
      return await res.json();
    } catch (e) {
      const err = this.map(e, stop);
      this.logger.warn(`Ask NexERP on Ollama failed: ${err.code} — ${err.message}`);
      throw err;
    }
  }

  private map(e: unknown, stop?: AbortSignal): AiReportError {
    if (e instanceof AiReportError) return e;
    if (stop?.aborted) {
      return new AiReportError(AIR_ERR.STOPPED, 'The question was stopped.', { cause: e });
    }
    if (e instanceof SyntaxError) {
      return new AiReportError(AIR_ERR.AI_ANSWER_BAD, 'The local AI did not answer in JSON.', {
        cause: e,
      });
    }
    const slow = e instanceof Error && e.name === 'TimeoutError';
    return new AiReportError(
      AIR_ERR.OFFLINE,
      slow ? 'The local AI did not answer in time.' : `Cannot reach the local AI at ${this.url}.`,
      { cause: e },
    );
  }

  private noModel(model: string): AiReportError {
    return new AiReportError(
      AIR_ERR.NOT_SET_UP,
      `The local AI does not have the model ${model} (ollama pull ${model}).`,
      { extra: { setup: 'AI_MODEL' } },
    );
  }
}
