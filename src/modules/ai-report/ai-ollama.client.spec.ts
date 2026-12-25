import type { ConfigService } from '@nestjs/config';
import type { AiAskRequest } from './ai-client.types';
import { AiOllamaClient } from './ai-ollama.client';
import { AIR_ERR } from './ai-report.errors';

const config = { get: () => undefined } as unknown as ConfigService;
const req = (over: Partial<AiAskRequest> = {}): AiAskRequest => ({
  question: 'total sales last month',
  todayIso: '2026-12-24',
  branchNames: ['Main'],
  turn: '',
  attempt: 1,
  followUps: [],
  model: 'qwen3.5:4b',
  effort: 'medium',
  timeoutMs: 1000,
  ...over,
});
const reply = (body: unknown, status = 200) =>
  jest.fn(
    async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }),
  );

describe('AiOllamaClient', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const use = (f: unknown) => {
    global.fetch = f as typeof fetch;
  };

  it('asks only which report fits and answers with our own query at no cost', async () => {
    const f = reply({ message: { content: '{"report":"sales_total"}' } });
    use(f);
    const r = await new AiOllamaClient(config).ask(req());
    expect(r.answer.kind).toBe('ANSWER');
    expect(r.answer.sql).toContain('FROM sales_bill');
    expect(r.cost.costUsd.toString()).toBe('0');
    expect(r.servedBy).toBe('qwen3.5:4b');
    expect(f.mock.calls[0][0]).toBe('http://127.0.0.1:11434/api/chat');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toMatchObject({
      model: 'qwen3.5:4b',
      stream: false,
      think: false,
      options: { temperature: 0 },
    });
  });

  it.each([
    [
      'not running',
      jest.fn(async () => Promise.reject(new TypeError('fetch failed'))),
      AIR_ERR.OFFLINE,
    ],
    ['model not installed', reply({ error: 'model not found' }, 404), AIR_ERR.NOT_SET_UP],
    ['server error', reply({}, 500), AIR_ERR.AI_BUSY],
    ['not JSON', reply({ message: { content: 'sales' } }), AIR_ERR.AI_ANSWER_BAD],
    ['an unknown report', reply({ message: { content: '{"report":"x"}' } }), AIR_ERR.AI_ANSWER_BAD],
  ])('%s', async (_name, f, code) => {
    use(f);
    await expect(new AiOllamaClient(config).ask(req())).rejects.toMatchObject({ code });
  });

  const hang = jest.fn(
    (_u: string, init: RequestInit) =>
      new Promise((_ok, no) =>
        init.signal?.addEventListener('abort', () => no(init.signal?.reason as Error)),
      ),
  );
  it('a slow answer is AIR_OFFLINE; Stop is AIR_STOPPED', async () => {
    use(hang);
    const client = new AiOllamaClient(config);
    await expect(client.ask(req({ timeoutMs: 20 }))).rejects.toMatchObject({
      code: AIR_ERR.OFFLINE,
    });
    const stop = new AbortController();
    const p = client.ask(req({ signal: stop.signal }));
    stop.abort();
    await expect(p).rejects.toMatchObject({ code: AIR_ERR.STOPPED });
  });

  it('probe: reachable and the model is there', async () => {
    use(reply({ models: [{ name: 'qwen3.5:4b' }, { name: 'other:latest' }] }));
    const client = new AiOllamaClient(config);
    await expect(client.probe('qwen3.5:4b')).resolves.toBeUndefined();
    await expect(client.probe('other')).resolves.toBeUndefined();
    await expect(client.probe('missing')).rejects.toMatchObject({ code: AIR_ERR.NOT_SET_UP });
  });
});
