import { readFileSync } from 'fs';
import * as path from 'path';
import { AskAnswerSchema } from './ai-answer.schema';
import type { AiAskRequest } from './ai-client.types';
import { AiFakeClient, fakeKey, useFakeFor, type FakeFile } from './ai-fake.client';
import { AI_FAKE_FILE } from './ai-report.constants';
import { AIR_ERR, AiReportError } from './ai-report.errors';

/** The fake AI (plan §4.5): fixture answers, and every failure through the real mappers. */

const req = (question: string, over: Partial<AiAskRequest> = {}): AiAskRequest => ({
  question,
  todayIso: '2026-12-13',
  branchNames: ['Main'],
  turn: 'turn',
  attempt: 1,
  followUps: [],
  model: 'claude-opus-5-5',
  effort: 'medium',
  timeoutMs: 60000,
  ...over,
});

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(AiReportError);
    return (e as AiReportError).code;
  }
  throw new Error('expected a rejection');
}

const fake = new AiFakeClient();

describe('useFakeFor / fakeKey', () => {
  it('only with the prefix, AI_ALLOW_FAKE and not production', () => {
    expect(useFakeFor('ZT-FAKE: count bills', 'development', true)).toBe(true);
    expect(useFakeFor('  ZT-FAKE: count bills', undefined, true)).toBe(true);
    expect(useFakeFor('ZT-FAKE: count bills', 'production', true)).toBe(false);
    expect(useFakeFor('ZT-FAKE: count bills', 'development', false)).toBe(false);
    expect(useFakeFor('count bills', 'development', true)).toBe(false);
    expect(useFakeFor('zt-fake: count bills', 'development', true)).toBe(false);
  });

  it('keys on the words after the prefix, lower case, single spaces', () => {
    expect(fakeKey('ZT-FAKE:   Count    BILLS ')).toBe('count bills');
  });
});

describe('the fixture file', () => {
  const file = JSON.parse(
    readFileSync(path.resolve(process.cwd(), AI_FAKE_FILE), 'utf8'),
  ) as FakeFile;

  it('every answer is a valid answer', () => {
    for (const [key, e] of Object.entries(file.answers)) {
      for (const a of [e.answer, ...(e.attempts ?? [])].filter(Boolean)) {
        const r = AskAnswerSchema.safeParse(a);
        if (!r.success) throw new Error(`${key}: ${r.error.message}`);
      }
      expect(e.answer || e.attempts?.length || e.fail).toBeTruthy();
    }
  });

  it('keys are lower case', () => {
    for (const key of Object.keys(file.answers)) expect(key).toBe(fakeKey(`ZT-FAKE: ${key}`));
  });
});

describe('AiFakeClient.ask', () => {
  it('answers from the fixture at zero cost', async () => {
    const r = await fake.ask(req('ZT-FAKE: count bills'));
    expect(r.answer.kind).toBe('ANSWER');
    expect(r.answer.sql).toContain('FROM sales_bill');
    expect(r.servedBy).toBe('fake');
    expect(r.cost.costUsd.toString()).toBe('0');
    expect(r.cost.inputTokens + r.cost.outputTokens).toBe(0);
  });

  it('an unknown key is CANNOT_ANSWER', async () => {
    const r = await fake.ask(req('ZT-FAKE: what is the weather'));
    expect(r.answer.kind).toBe('CANNOT_ANSWER');
    expect(r.answer.reply).toContain('what is the weather');
  });

  it('CANNOT_ANSWER and NEED_DETAIL entries', async () => {
    expect((await fake.ask(req('ZT-FAKE: cannot answer'))).answer.kind).toBe('CANNOT_ANSWER');
    expect((await fake.ask(req('ZT-FAKE: need detail'))).answer.kind).toBe('NEED_DETAIL');
  });

  it.each([
    ['refusal', AIR_ERR.AI_DECLINED],
    ['max tokens', AIR_ERR.AI_ANSWER_BAD],
    ['bad json', AIR_ERR.AI_ANSWER_BAD],
    ['bad shape', AIR_ERR.AI_ANSWER_BAD],
    ['connection error', AIR_ERR.OFFLINE],
    ['timeout', AIR_ERR.OFFLINE],
    ['401', AIR_ERR.KEY_INVALID],
    ['403', AIR_ERR.KEY_INVALID],
    ['429', AIR_ERR.AI_BUSY],
    ['529', AIR_ERR.AI_BUSY],
    ['500', AIR_ERR.AI_BUSY],
    ['spend limit', AIR_ERR.ACCOUNT_LIMIT],
    ['billing', AIR_ERR.ACCOUNT_LIMIT],
    // finding 4 (13-12): our own request refused — AIR_NOT_SET_UP, filed in the Bug Log
    ['400', AIR_ERR.NOT_SET_UP],
    ['404', AIR_ERR.NOT_SET_UP],
    ['413', AIR_ERR.NOT_SET_UP],
    ['422', AIR_ERR.NOT_SET_UP],
  ])('ZT-FAKE: %s → %s', async (key, code) => {
    expect(await codeOf(fake.ask(req(`ZT-FAKE: ${key}`)))).toBe(code);
  });

  it('a refusal carries a zero spend and its category', async () => {
    expect.assertions(3);
    try {
      await fake.ask(req('ZT-FAKE: refusal'));
    } catch (e) {
      const err = e as AiReportError;
      expect(err.params?.category).toBe('general_harms');
      expect(err.spend?.servedBy).toBe('fake');
      expect(err.spend?.cost.costUsd.toString()).toBe('0');
    }
  });

  it('bad then good: a different answer on the retry', async () => {
    const first = await fake.ask(req('ZT-FAKE: bad then good', { attempt: 1 }));
    const second = await fake.ask(req('ZT-FAKE: bad then good', { attempt: 2 }));
    expect(first.answer.sql).toBe('SELECT * FROM sales.sale_bill');
    expect(second.answer.sql).toBe('SELECT count(*) AS bills FROM sales_bill');
  });

  it('bad twice: the last attempt repeats', async () => {
    const second = await fake.ask(req('ZT-FAKE: bad twice', { attempt: 2 }));
    expect(second.answer.sql).toBe('SELECT pg_sleep(1)');
  });

  it('sql: and sql-always: commands', async () => {
    const q = "ZT-FAKE: sql: SELECT doc_no FROM sales_bill WHERE doc_no = 'X'";
    expect((await fake.ask(req(q))).answer.sql).toBe(
      "SELECT doc_no FROM sales_bill WHERE doc_no = 'X'",
    );
    expect((await fake.ask(req(q, { attempt: 2 }))).answer.sql).toBe(
      'SELECT count(*) AS bills FROM sales_bill',
    );
    const always = 'ZT-FAKE: sql-always: SELECT 1 AS one';
    expect((await fake.ask(req(always, { attempt: 2 }))).answer.sql).toBe('SELECT 1 AS one');
  });

  it('a follow-up fills {{previousSql}} and {{steps}}', async () => {
    const followUps = [
      { question: 'a', sql: 'SELECT 1 AS a' },
      { question: 'b', sql: 'SELECT 2 AS b' },
    ];
    const r = await fake.ask(req('ZT-FAKE: follow up', { followUps }));
    expect(r.answer.counts).toBe('follow-up of: SELECT 2 AS b · 2 earlier steps');
  });

  it('slow: Stop ends it at once with AIR_STOPPED', async () => {
    const ctrl = new AbortController();
    const started = Date.now();
    const p = fake.ask(req('ZT-FAKE: slow', { signal: ctrl.signal }));
    setTimeout(() => ctrl.abort(), 50);
    expect(await codeOf(p)).toBe(AIR_ERR.STOPPED);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('probe and isConfigured always succeed', async () => {
    await expect(fake.probe()).resolves.toBeUndefined();
    expect(fake.isConfigured()).toBe(true);
    expect(fake.kind).toBe('FAKE');
  });
});
