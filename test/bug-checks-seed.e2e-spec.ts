import '../src/env.preload';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client, types as pgTypes } from 'pg';
import { accYearStartIst } from '../src/modules/bug-log/bug-log.utils';

/**
 * Bug capture P2 (plan-bug-capture-2026-12-03.md, P2 specs): every rule of
 * prisma/seed/Bug_Checks.sql runs once against the live schema, as the runner runs it —
 * READ ONLY, 10 s statement timeout, $1 = 01/04 of the current year (IST), $2 = skip test data —
 * and answers the rule contract's columns. Read-only: nothing is written.
 *
 * A failure names the rule: a renamed / dropped column or table breaks it (USER RULE 12-03:
 * a new transaction form, a renamed column or a posting change updates Bug_Checks.sql in the
 * same commit). "seeded" failing means the file changed and the seed was not re-run.
 *
 *     npm run test:e2e -- bug-checks-seed
 */
const CONTRACT: [string, number][] = [
  ['company_id', pgTypes.builtins.UUID],
  ['branch_id', pgTypes.builtins.UUID],
  ['doc_type', pgTypes.builtins.TEXT],
  ['doc_id', pgTypes.builtins.TEXT],
  ['doc_acc_year', pgTypes.builtins.TEXT],
  ['doc_no', pgTypes.builtins.TEXT],
  ['user_id', pgTypes.builtins.UUID],
  ['message', pgTypes.builtins.TEXT],
  ['detail', pgTypes.builtins.JSONB],
];

interface FileRule {
  code: string;
  sql: string;
}

/** ('<code>', ... , $rule$<sql>$rule$) blocks of the seed file, in order. */
function rulesOfSeedFile(): FileRule[] {
  const text = readFileSync(join(__dirname, '..', 'prisma', 'seed', 'Bug_Checks.sql'), 'utf8');
  const rules: FileRule[] = [];
  const pattern = /\(\s*'([A-Z][A-Z0-9_]*)'\s*,[^$]*?\$rule\$([\s\S]*?)\$rule\$/g;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) {
    rules.push({ code: m[1], sql: m[2] });
  }
  return rules;
}

const client = new Client({ connectionString: process.env.DATABASE_URL });
const rules = rulesOfSeedFile();
const since = accYearStartIst(new Date());

beforeAll(async () => {
  await client.connect();
});

afterAll(async () => {
  await client.end();
});

describe('Bug_Checks.sql', () => {
  it('has rules, each code once', () => {
    expect(rules.length).toBeGreaterThanOrEqual(20);
    expect(new Set(rules.map((r) => r.code)).size).toBe(rules.length);
  });

  it('is seeded: audit.bug_check holds exactly the file\'s codes and SQL', async () => {
    const { rows } = await client.query<{ bc_code: string; bc_sql: string }>(
      'SELECT bc_code, bc_sql FROM audit.bug_check ORDER BY bc_code',
    );
    expect(rows.map((r) => r.bc_code)).toEqual(rules.map((r) => r.code).sort());
    const stale = rows.filter((r) => r.bc_sql !== rules.find((f) => f.code === r.bc_code)?.sql).map((r) => r.bc_code);
    expect(stale).toEqual([]);
  });

  it.each(rules.map((r) => [r.code, r] as const))('rule %s runs read-only on the current schema and answers the contract', async (_code, rule) => {
    await client.query('BEGIN READ ONLY');
    try {
      await client.query('SET LOCAL statement_timeout = 10000');
      const result = await client.query(rule.sql, [since, true]);
      expect(result.fields.map((f) => [f.name, f.dataTypeID])).toEqual(CONTRACT);
    } finally {
      await client.query('ROLLBACK');
    }
  });
});
