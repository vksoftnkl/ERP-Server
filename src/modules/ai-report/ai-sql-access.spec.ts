import { AiPoolError } from 'src/database/pg/pg.service';
import { AI_SQL_RECHECK_MS } from './ai-report.constants';
import { AiSqlAccess, unsafeReasons } from './ai-sql-access';

/** Security review 13-12, owner D1 (own read-only DB login) and D2 (shop servers only). */

const SAFE = {
  role_name: 'nexerp_ai_reader',
  is_super: false,
  bypass_rls: false,
  member_of_super: false,
  owns_table: false,
  can_write: false,
};

function setup(opts: { role?: string; pool?: boolean; row?: Partial<typeof SAFE> } = {}) {
  const config = { get: (k: string) => (k === 'SERVER_ROLE' ? (opts.role ?? 'SITE') : undefined) };
  const queryAi = jest.fn(async (sql: string) =>
    sql.includes('pg_roles r')
      ? { rows: [{ ...SAFE, ...(opts.row ?? {}) }] }
      : { rows: [{ name: 'row_to_json' }, { name: 'my_fn' }] },
  );
  const pg = { hasAiPool: () => opts.pool ?? true, queryAi };
  return { a: new AiSqlAccess(config as never, pg as never), queryAi };
}

describe('AiSqlAccess', () => {
  it('D2: not a shop server (LIVE or not written) is NOT_SET_UP SERVER_ROLE, and no DB check', async () => {
    for (const role of ['LIVE', '', 'nonsense']) {
      const t = setup({ role });
      await expect(t.a.state()).resolves.toMatchObject({ ready: false, setup: 'SERVER_ROLE' });
      expect(() => t.a.assertSite()).toThrow(expect.objectContaining({ code: 'AIR_NOT_SET_UP' }));
      await expect(t.a.assertReady()).rejects.toMatchObject({
        code: 'AIR_NOT_SET_UP',
        extra: { setup: 'SERVER_ROLE' },
      });
      expect(t.queryAi).not.toHaveBeenCalled();
    }
    expect(() => setup({ role: 'site' }).a.assertSite()).not.toThrow();
  });

  it('D1: no DATABASE_AI_URL is NOT_SET_UP DB_LOGIN (never another login)', async () => {
    const t = setup({ pool: false });
    await expect(t.a.assertReady()).rejects.toMatchObject({
      code: 'AIR_NOT_SET_UP',
      extra: { setup: 'DB_LOGIN' },
      params: { reason: expect.stringContaining('DATABASE_AI_URL is not set') },
    });
    expect(t.queryAi).not.toHaveBeenCalled();
  });

  it.each([
    ['is_super', 'superuser'],
    ['bypass_rls', 'BYPASSRLS'],
    ['member_of_super', 'member of a superuser'],
    ['owns_table', 'owns a table'],
    ['can_write', 'INSERT / UPDATE / DELETE'],
  ])('D1: a login that %s is unsafe', async (flag, words) => {
    const t = setup({ row: { [flag]: true } });
    const s = await t.a.state();
    expect(s).toMatchObject({ ready: false, setup: 'DB_LOGIN' });
    expect((s as { why: string }).why).toContain(words);
    expect(unsafeReasons({ ...SAFE, [flag]: true })).toHaveLength(1);
  });

  it('a safe login is checked once, kept, and its function names are read', async () => {
    const t = setup();
    const [a, b] = await Promise.all([t.a.assertReady(), t.a.assertReady()]);
    expect([...a]).toEqual(['row_to_json', 'my_fn']);
    expect(b).toBe(a);
    await t.a.assertReady();
    expect(t.queryAi).toHaveBeenCalledTimes(2); // role check + function names, once
    t.a.invalidate('connection refused');
    await t.a.assertReady();
    expect(t.queryAi).toHaveBeenCalledTimes(4);
  });

  it('an unsafe answer is checked again after the recheck time', async () => {
    const t = setup({ row: { can_write: true } });
    await t.a.state(1_000);
    await t.a.state(1_000 + AI_SQL_RECHECK_MS - 1);
    expect(t.queryAi).toHaveBeenCalledTimes(1);
    await t.a.state(Date.now() + AI_SQL_RECHECK_MS + 1);
    expect(t.queryAi).toHaveBeenCalledTimes(2);
  });

  it('a busy pool during the check is not kept as the answer', async () => {
    const t = setup();
    t.queryAi.mockRejectedValueOnce(new AiPoolError('BUSY', 'no free connection'));
    await expect(t.a.state()).resolves.toMatchObject({ ready: false, setup: 'DB_LOGIN' });
    await expect(t.a.state()).resolves.toMatchObject({ ready: true });
  });
});
