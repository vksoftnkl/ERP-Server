import { Prisma } from '@prisma/client';

/**
 * What one ask cost, from the API's own token counts (plan §4.5, §9). US$ per million tokens.
 *
 * `usage.iterations`, when present, is the per-attempt record: with server-side fallbacks the
 * top-level usage covers only the attempt that produced the answer, so the cost adds up every
 * attempt at its own model's rate. Cache writes are priced by their TTL when the API splits
 * them (5-minute = 1.25 × input, 1-hour = 2 × input).
 *
 * A model missing from the table is priced at the dearest row and flagged `priceKnown: false`,
 * so the daily cost cap errs on the safe side.
 */
export interface ModelPrice {
  input: string;
  output: string;
  cacheRead: string;
  /** 5-minute cache write. */
  cacheWrite: string;
  /** 1-hour cache write. */
  cacheWrite1h: string;
}

const row = (input: number, output: number, cacheRead?: number): ModelPrice => ({
  input: String(input),
  output: String(output),
  cacheRead: String(cacheRead ?? input / 10),
  cacheWrite: String(input * 1.25),
  cacheWrite1h: String(input * 2),
});

/** Longest prefix first: 'claude-opus-5-5' must win over 'claude-opus-5'. */
export const AI_PRICES: ReadonlyArray<readonly [string, ModelPrice]> = [
  ['claude-fable-5-2', row(8, 40, 0.2)],
  ['claude-mythos-5-2', row(8, 40, 0.2)],
  ['claude-fable-5-1', row(10, 50)],
  ['claude-mythos-5-1', row(10, 50)],
  ['claude-fable-5', row(10, 50)],
  ['claude-opus-5-5', row(4, 20, 0.2)],
  ['claude-opus-5', row(5, 25)],
  ['claude-opus-4-8', row(5, 25)],
  ['claude-opus-4-7', row(5, 25)],
  ['claude-opus-4-6', row(5, 25)],
  ['claude-sonnet-5-5', row(2, 10, 0.1)],
  ['claude-sonnet-5', row(2, 10)],
  ['claude-sonnet-4-6', row(3, 15)],
  ['claude-haiku-5-5', row(0.1, 0.5)],
  ['claude-haiku-4-5', row(1, 5)],
];
const DEAREST: ModelPrice = row(10, 50);

export function priceFor(model: string | null | undefined): { price: ModelPrice; known: boolean } {
  const m = (model ?? '').toLowerCase();
  const hit = [...AI_PRICES]
    .sort((a, b) => b[0].length - a[0].length)
    .find(([prefix]) => m === prefix || m.startsWith(`${prefix}-`) || m.startsWith(`${prefix}@`));
  return hit ? { price: hit[1], known: true } : { price: DEAREST, known: false };
}

/** One attempt's token counts, as the API reports them. */
export interface AttemptUsage {
  /** Absent on a compaction iteration: priced at the request's model. */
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
  /** A refusal fallback answered (an iteration of type fallback_message). */
  fallbackUsed: boolean;
  priceKnown: boolean;
}

const MILLION = new Prisma.Decimal(1_000_000);
const n = (v: number | null | undefined): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : 0;

function attemptCost(
  u: AttemptUsage,
  fallbackModel: string,
): { cost: Prisma.Decimal; known: boolean } {
  const { price, known } = priceFor(u.model ?? fallbackModel);
  const write = n(u.cache_creation_input_tokens);
  const split5m = n(u.cache_creation?.ephemeral_5m_input_tokens);
  const split1h = n(u.cache_creation?.ephemeral_1h_input_tokens);
  const hasSplit = split5m + split1h > 0;
  const w5m = hasSplit ? split5m : write;
  const w1h = hasSplit ? split1h : 0;
  const cost = new Prisma.Decimal(n(u.input_tokens))
    .mul(price.input)
    .plus(new Prisma.Decimal(n(u.output_tokens)).mul(price.output))
    .plus(new Prisma.Decimal(n(u.cache_read_input_tokens)).mul(price.cacheRead))
    .plus(new Prisma.Decimal(w5m).mul(price.cacheWrite))
    .plus(new Prisma.Decimal(w1h).mul(price.cacheWrite1h))
    .div(MILLION);
  return { cost, known };
}

/**
 * The cost of one API response. `top` is response.usage with response.model; `iterations` is
 * response.usage.iterations (null / empty = a single attempt). `requestModel` prices an
 * iteration that names no model.
 */
export function costOf(
  top: AttemptUsage,
  iterations: readonly AttemptUsage[] | null | undefined,
  requestModel: string,
): AiCost {
  const attempts = iterations && iterations.length > 0 ? iterations : [top];
  let costUsd = new Prisma.Decimal(0);
  let priceKnown = true;
  const t = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
  for (const a of attempts) {
    const { cost, known } = attemptCost(a, requestModel);
    costUsd = costUsd.plus(cost);
    priceKnown &&= known;
    t.inputTokens += n(a.input_tokens);
    t.outputTokens += n(a.output_tokens);
    t.cacheReadTokens += n(a.cache_read_input_tokens);
    t.cacheWriteTokens += n(a.cache_creation_input_tokens);
  }
  return {
    costUsd: costUsd.toDecimalPlaces(6, Prisma.Decimal.ROUND_UP),
    ...t,
    fallbackUsed: attempts.some((a) => a.type === 'fallback_message'),
    priceKnown,
  };
}

export const ZERO_COST: AiCost = {
  costUsd: new Prisma.Decimal(0),
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  fallbackUsed: false,
  priceKnown: true,
};
