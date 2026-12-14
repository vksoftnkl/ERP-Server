import { costOf, priceFor, type AttemptUsage } from './ai-cost';

const usage = (over: Partial<AttemptUsage>): AttemptUsage => ({
  model: 'claude-opus-5-5',
  input_tokens: 0,
  output_tokens: 0,
  cache_read_input_tokens: 0,
  cache_creation_input_tokens: 0,
  cache_creation: null,
  ...over,
});
const M = 1_000_000;

describe('priceFor', () => {
  it('knows Opus 5.5 at $4 / $20, cache read $0.20, writes $5 (5 min) / $8 (1 h)', () => {
    const { price, known } = priceFor('claude-opus-5-5');
    expect(known).toBe(true);
    expect(price).toEqual({
      input: '4',
      output: '20',
      cacheRead: '0.2',
      cacheWrite: '5',
      cacheWrite1h: '8',
    });
  });

  it('matches the longest id first (opus-5-5 is not opus-5)', () => {
    expect(priceFor('claude-opus-5').price.input).toBe('5');
    expect(priceFor('claude-opus-5-5').price.input).toBe('4');
    expect(priceFor('claude-sonnet-5-5').price.cacheRead).toBe('0.1');
  });

  it('prices an unknown model at the dearest row and says so', () => {
    expect(priceFor('claude-new-9')).toMatchObject({
      known: false,
      price: { input: '10', output: '50' },
    });
    expect(priceFor(null).known).toBe(false);
  });
});

describe('costOf', () => {
  it('prices each kind of token', () => {
    expect(costOf(usage({ input_tokens: M }), null, 'claude-opus-5-5').costUsd.toString()).toBe(
      '4',
    );
    expect(costOf(usage({ output_tokens: M }), null, 'claude-opus-5-5').costUsd.toString()).toBe(
      '20',
    );
    expect(
      costOf(usage({ cache_read_input_tokens: M }), null, 'claude-opus-5-5').costUsd.toString(),
    ).toBe('0.2');
    expect(
      costOf(usage({ cache_creation_input_tokens: M }), null, 'claude-opus-5-5').costUsd.toString(),
    ).toBe('5');
  });

  it('splits cache writes by TTL when the API reports the split', () => {
    const c = costOf(
      usage({
        cache_creation_input_tokens: 2 * M,
        cache_creation: { ephemeral_5m_input_tokens: M, ephemeral_1h_input_tokens: M },
      }),
      null,
      'claude-opus-5-5',
    );
    expect(c.costUsd.toString()).toBe('13'); // 5 + 8
    expect(c.cacheWriteTokens).toBe(2 * M);
  });

  it('a typical ask: 6k cached prefix read, 300 new input, 900 output', () => {
    const c = costOf(
      usage({ input_tokens: 300, cache_read_input_tokens: 6000, output_tokens: 900 }),
      null,
      'claude-opus-5-5',
    );
    // 300×4 + 6000×0.2 + 900×20 = 1200 + 1200 + 18000 = 20400 per million
    expect(c.costUsd.toString()).toBe('0.0204');
    expect(c).toMatchObject({
      inputTokens: 300,
      outputTokens: 900,
      cacheReadTokens: 6000,
      fallbackUsed: false,
      priceKnown: true,
    });
  });

  it('adds every iteration at its own model and flags a fallback', () => {
    const top = usage({ model: 'claude-opus-4-8', input_tokens: 1000, output_tokens: 100 });
    const iterations: AttemptUsage[] = [
      {
        ...usage({ model: 'claude-opus-5-5', input_tokens: M, output_tokens: 0 }),
        type: 'message',
      },
      {
        ...usage({ model: 'claude-opus-4-8', input_tokens: M, output_tokens: 0 }),
        type: 'fallback_message',
      },
    ];
    const c = costOf(top, iterations, 'claude-opus-5-5');
    expect(c.costUsd.toString()).toBe('9'); // 4 + 5; the top-level usage is not added again
    expect(c.inputTokens).toBe(2 * M);
    expect(c.fallbackUsed).toBe(true);
  });

  it('an iteration with no model is priced at the request model', () => {
    const c = costOf(
      usage({}),
      [{ ...usage({ input_tokens: M }), model: undefined, type: 'compaction' }],
      'claude-opus-5-5',
    );
    expect(c.costUsd.toString()).toBe('4');
  });

  it('treats missing counts as 0 and rounds up to 6 places', () => {
    const c = costOf(usage({ input_tokens: null, output_tokens: 1 }), [], 'claude-opus-5-5');
    expect(c.costUsd.toString()).toBe('0.00002');
    const tiny = costOf(
      usage({ model: 'claude-haiku-5-5', input_tokens: 1 }),
      null,
      'claude-haiku-5-5',
    );
    expect(tiny.costUsd.toString()).toBe('0.000001'); // 0.0000001 rounded up
  });

  it('an unknown model makes priceKnown false', () => {
    expect(costOf(usage({ model: 'mystery' }), null, 'mystery').priceKnown).toBe(false);
  });
});
