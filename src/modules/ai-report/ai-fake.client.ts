import { Injectable } from '@nestjs/common';
import {
  APIConnectionError,
  APIConnectionTimeoutError,
  APIError,
  APIUserAbortError,
} from '@anthropic-ai/sdk';
import type { BetaMessage } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { promises as fs } from 'fs';
import * as path from 'path';
import type { AskAnswer } from './ai-answer.schema';
import { mapAiError, parseAnswerText, readAnswer } from './ai-claude.client';
import type { AiAskRequest, AiAskResult, AiClient } from './ai-client.types';
import { ZERO_COST } from './ai-cost';
import { AI_FAKE_FILE, AI_FAKE_MODEL, AI_FAKE_PREFIX } from './ai-report.constants';
import { AIR_ERR, AiReportError, type AiSpend } from './ai-report.errors';

/**
 * The fake AI (plan §4.5) — tests and dev only. A question starting `ZT-FAKE:` is answered
 * from test/fixtures/ai-fake-answers.json by the words after the prefix, only when
 * NODE_ENV !== 'production' AND AI_ALLOW_FAKE=true. Tokens 0, cost 0, model 'fake'.
 *
 * Failures go through the SAME code the Claude client uses: a simulated 401 / 429 / 529 /
 * spend limit / connection error is a real SDK error object run through mapAiError, and a
 * simulated refusal / cut-off / bad JSON is a BetaMessage run through readAnswer.
 *
 * Besides the fixture keys, two commands make any query without editing the file:
 *   `ZT-FAKE: sql: <query>`         first try answers <query>; the retry answers
 *                                   `SELECT count(*) AS bills FROM sales_bill` (bad then good);
 *   `ZT-FAKE: sql-always: <query>`  both tries answer <query> (bad twice).
 * In fixture text, {{previousSql}} is the last follow-up step's SQL and {{steps}} the number
 * of steps that reached the AI.
 */

export type FakeFailure =
  | 'REFUSAL'
  | 'MAX_TOKENS'
  | 'BAD_JSON'
  | 'BAD_SHAPE'
  | 'CONNECTION'
  | 'TIMEOUT'
  | 'AUTH'
  | 'PERMISSION'
  | 'RATE_LIMIT'
  | 'OVERLOADED'
  | 'SERVER_ERROR'
  | 'SPEND_LIMIT'
  | 'BILLING'
  // finding 4 (13-12): the service refused OUR request — AIR_NOT_SET_UP + a Bug Log row
  | 'BAD_REQUEST'
  | 'NOT_FOUND'
  | 'TOO_LARGE'
  | 'UNPROCESSABLE';

export interface FakeEntry {
  answer?: AskAnswer;
  /** Per try: [first, retry]; the last one repeats. */
  attempts?: AskAnswer[];
  fail?: FakeFailure;
  delayMs?: number;
}

export interface FakeFile {
  version: number;
  answers: Record<string, FakeEntry>;
}

const RETRY_GOOD_SQL = 'SELECT count(*) AS bills FROM sales_bill';

/** True when this question goes to the fake (prefix + not production + AI_ALLOW_FAKE). */
export function useFakeFor(
  question: string,
  nodeEnv: string | undefined,
  allowFake: boolean,
): boolean {
  return allowFake && nodeEnv !== 'production' && question.trimStart().startsWith(AI_FAKE_PREFIX);
}

/** The fixture key: the words after the prefix, lower case, single spaces. */
export function fakeKey(question: string): string {
  return question
    .trimStart()
    .slice(AI_FAKE_PREFIX.length)
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function answerFor(sql: string): AskAnswer {
  return {
    kind: 'ANSWER',
    title: 'Fake answer',
    counts: 'fake answer for tests',
    sql,
    columns: [],
    chart: { type: 'none', labelField: '', valueField: '' },
    reply: '',
  };
}

function apiError(status: number, type: string, errorCode?: string): APIError {
  const body = {
    type: 'error',
    error: {
      type,
      message: `fake ${status}`,
      ...(errorCode ? { details: { error_code: errorCode } } : {}),
    },
  };
  return APIError.generate(status, body, undefined, new Headers());
}

function fakeMessage(stop: BetaMessage['stop_reason'], text: string): BetaMessage {
  return {
    id: 'msg_fake',
    container: null,
    content: text
      ? [{ type: 'text', text, citations: null } as BetaMessage['content'][number]]
      : [],
    context_management: null,
    diagnostics: null,
    model: AI_FAKE_MODEL,
    role: 'assistant',
    stop_details:
      stop === 'refusal'
        ? ({ category: 'general_harms', explanation: null } as BetaMessage['stop_details'])
        : null,
    stop_reason: stop,
    stop_sequence: null,
    type: 'message',
    usage: null as unknown as BetaMessage['usage'],
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new APIUserAbortError());
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(t);
        reject(new APIUserAbortError());
      },
      { once: true },
    );
  });
}

@Injectable()
export class AiFakeClient implements AiClient {
  readonly kind = 'FAKE' as const;

  isConfigured(): boolean {
    return true;
  }

  async probe(): Promise<void> {
    // The fake is always reachable.
  }

  async ask(req: AiAskRequest): Promise<AiAskResult> {
    const started = Date.now();
    const spend = (): AiSpend => ({
      cost: ZERO_COST,
      servedBy: AI_FAKE_MODEL,
      aiMs: Date.now() - started,
    });
    try {
      const answer = await this.answer(req, spend);
      return {
        answer,
        servedBy: AI_FAKE_MODEL,
        cost: ZERO_COST,
        aiMs: Date.now() - started,
        requestId: null,
        stopReason: 'end_turn',
      };
    } catch (e) {
      throw mapAiError(e, req.signal);
    }
  }

  private async answer(req: AiAskRequest, spend: () => AiSpend): Promise<AskAnswer> {
    const key = fakeKey(req.question);
    const command = /^(sql|sql-always):\s*(.+)$/s.exec(
      req.question.trimStart().slice(AI_FAKE_PREFIX.length).trim(),
    );
    if (command) {
      const sql = command[2].trim();
      return answerFor(
        command[1].toLowerCase() === 'sql' && req.attempt === 2 ? RETRY_GOOD_SQL : sql,
      );
    }
    const entry = (await this.load()).answers[key];
    if (!entry) {
      return {
        kind: 'CANNOT_ANSWER',
        title: 'No fake answer',
        counts: '',
        sql: '',
        columns: [],
        chart: { type: 'none', labelField: '', valueField: '' },
        reply: `The fake has no answer for "${key}".`,
      };
    }
    if (entry.delayMs && entry.delayMs > 0)
      await sleep(Math.min(entry.delayMs, 120_000), req.signal);
    if (entry.fail) this.fail(entry.fail, spend());
    const picked = entry.attempts?.length
      ? entry.attempts[Math.min(req.attempt, entry.attempts.length) - 1]
      : entry.answer;
    if (!picked)
      throw new AiReportError(AIR_ERR.AI_ANSWER_BAD, `The fake entry "${key}" has no answer.`);
    // Round-trip through the real answer check, after the {{…}} slots are filled.
    return parseAnswerText(JSON.stringify(this.fill(picked, req)), spend());
  }

  private fill(a: AskAnswer, req: AiAskRequest): AskAnswer {
    const steps = req.followUps.slice(-3);
    const prev = steps.length ? steps[steps.length - 1].sql : '';
    const sub = (s: string): string =>
      s.split('{{previousSql}}').join(prev).split('{{steps}}').join(String(steps.length));
    return { ...a, title: sub(a.title), counts: sub(a.counts), reply: sub(a.reply) };
  }

  private fail(kind: FakeFailure, spend: AiSpend): never {
    switch (kind) {
      case 'REFUSAL':
        readAnswer(fakeMessage('refusal', ''), spend);
        break;
      case 'MAX_TOKENS':
        readAnswer(fakeMessage('max_tokens', '{"kind":"ANSWER","title":"cut'), spend);
        break;
      case 'BAD_JSON':
        readAnswer(fakeMessage('end_turn', 'this is not JSON'), spend);
        break;
      case 'BAD_SHAPE':
        readAnswer(fakeMessage('end_turn', '{"kind":"ANSWER"}'), spend);
        break;
      case 'CONNECTION':
        throw new APIConnectionError({ message: 'fake: connection refused' });
      case 'TIMEOUT':
        throw new APIConnectionTimeoutError();
      case 'AUTH':
        throw apiError(401, 'authentication_error');
      case 'PERMISSION':
        throw apiError(403, 'permission_error');
      case 'RATE_LIMIT':
        throw apiError(429, 'rate_limit_error');
      case 'OVERLOADED':
        throw apiError(529, 'overloaded_error');
      case 'SERVER_ERROR':
        throw apiError(500, 'api_error');
      case 'SPEND_LIMIT':
        throw apiError(429, 'rate_limit_error', 'enforced_spend_limit_reached');
      case 'BILLING':
        throw apiError(402, 'billing_error');
      case 'BAD_REQUEST':
        throw apiError(400, 'invalid_request_error');
      case 'NOT_FOUND':
        throw apiError(404, 'not_found_error');
      case 'TOO_LARGE':
        throw apiError(413, 'request_too_large');
      case 'UNPROCESSABLE':
        throw apiError(422, 'invalid_request_error');
    }
    throw new AiReportError(AIR_ERR.AI_ANSWER_BAD, `The fake failure ${String(kind)} is unknown.`);
  }

  private async load(): Promise<FakeFile> {
    const file = path.resolve(process.cwd(), AI_FAKE_FILE);
    let text: string;
    try {
      text = await fs.readFile(file, 'utf8');
    } catch {
      throw new AiReportError(
        AIR_ERR.AI_ANSWER_BAD,
        `The fake answers file ${AI_FAKE_FILE} was not found.`,
      );
    }
    try {
      const parsed = JSON.parse(text) as FakeFile;
      if (!parsed || typeof parsed.answers !== 'object') throw new Error('no answers');
      return parsed;
    } catch {
      throw new AiReportError(
        AIR_ERR.AI_ANSWER_BAD,
        `The fake answers file ${AI_FAKE_FILE} is not valid.`,
      );
    }
  }
}
