import 'dotenv/config';
import type { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PgService } from '../src/database/pg/pg.service';
import { AskAnswerSchema } from '../src/modules/ai-report/ai-answer.schema';
import { FIXED_PREFIX, fixedPrefixExampleSql } from '../src/modules/ai-report/ai-prompt';
import {
  AiQueryRunner,
  type AiFieldKind,
  type AiRunResult,
} from '../src/modules/ai-report/ai-query.runner';
import { AiSqlAccess } from '../src/modules/ai-report/ai-sql-access';
import { AI_VIEWS } from '../src/modules/ai-report/catalogue/catalogue';
import type { AiViewColumnType } from '../src/modules/ai-report/catalogue/catalogue.types';
import { pendingBillScope } from '../src/modules/ai-report/catalogue/pending-bill.view';
import {
  billsWith,
  SUNDRY_CREDITORS_GROUP_ID,
  SUNDRY_DEBTORS_GROUP_ID,
} from '../src/modules/reports/party-outstanding/party-outstanding.sql';
import { istToday } from '../src/modules/reports/party-outstanding/party-outstanding.ageing';

/**
 * Ask NexERP P1a — the 8 catalogue views and the runner, against the dev database.
 * READ-ONLY: every AI statement runs on PgService's AI pool (DATABASE_AI_URL, the
 * nexerp_ai_reader login; BEGIN READ ONLY); nothing is created or changed, so there is no
 * teardown. Needs DATABASE_AI_URL in .env (security review 13-12, owner D1): without it every
 * run answers AIR_NOT_SET_UP. SERVER_ROLE is read as SITE here (owner D2).
 *
 *   - each view runs through the real runner (guard → expansion → capped cursor) for the
 *     company's live branches and today; its output columns are the declared ones, in order,
 *     with the declared types;
 *   - sales_bill / purchase_line hold POSTED documents only (counts and money reconcile with
 *     the tables);
 *   - pending_bill's owed bills equal Party Outstanding's own builder (billsWith) bound with
 *     real values, per side; stock_now equals stock_balance;
 *   - every example query of the fixed prompt executes and returns the columns its answer names.
 *
 *     npm run test:e2e -- ai-report-views --runInBand
 */

jest.setTimeout(300_000);

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292'; // Acme Foods (dev)
const TODAY = istToday();

const config = {
  get: (k: string) =>
    k === 'database.url'
      ? process.env.DATABASE_URL
      : k === 'database.readOnlyUrl'
        ? (process.env.DATABASE_READONLY_URL ?? '')
        : k === 'database.aiUrl'
          ? (process.env.DATABASE_AI_URL ?? '')
          : k === 'SERVER_ROLE'
            ? 'SITE'
            : undefined,
} as unknown as ConfigService;

let pg: PgService;
let runner: AiQueryRunner;
let liveBranches: string[] = [];
let allBranches: string[] = [];

async function rows<T>(text: string, params: unknown[]): Promise<T[]> {
  return (await pg.queryReadOnlyTx<T & Record<string, unknown>>(text, params, 60_000)).rows;
}

async function run(sql: string, branches = liveBranches, rowCap = 5000): Promise<AiRunResult> {
  return runner.run(
    sql,
    { companyId: COMPANY, branchIds: branches, todayIso: TODAY },
    { timeoutMs: 30_000, rowCap },
  );
}

const dec = (v: string | null | undefined): Prisma.Decimal => new Prisma.Decimal(v ?? 0);

const KIND_OF: Record<AiViewColumnType, AiFieldKind[]> = {
  text: ['text'],
  uuid: ['text'],
  numeric: ['number'],
  integer: ['integer'],
  date: ['date'],
  boolean: ['boolean'],
};

beforeAll(async () => {
  pg = new PgService(config);
  runner = new AiQueryRunner(pg, new AiSqlAccess(config, pg));
  const br = await rows<{ br_id: string; live: boolean }>(
    `SELECT br_id::text AS br_id, (br_is_deleted = false AND br_is_active) AS live
       FROM public.branch_master WHERE br_comp_id = $1::uuid ORDER BY br_id`,
    [COMPANY],
  );
  liveBranches = br.filter((b) => b.live).map((b) => b.br_id);
  allBranches = br.map((b) => b.br_id);
  expect(liveBranches.length).toBeGreaterThan(0);
});

afterAll(async () => {
  await pg?.onModuleDestroy();
});

describe('each view', () => {
  const counts: Record<string, number> = {};

  afterAll(() => {
    // eslint-disable-next-line no-console
    console.log(`ai-report views on dev (${TODAY}, ${liveBranches.length} live branches):`, counts);
  });

  it.each(AI_VIEWS.map((v) => [v.name, v] as const))(
    '%s runs read-only with its declared columns',
    async (name, view) => {
      const started = Date.now();
      const res = await run(`SELECT * FROM ${name}`);
      counts[name] = res.rowCount;
      expect(res.views).toEqual([name]);
      expect(res.truncated).toBe(false);
      expect(res.fields.map((f) => f.name)).toEqual(view.columns.map((c) => c.name));
      for (const [i, f] of res.fields.entries()) {
        const declared = view.columns[i];
        if (!KIND_OF[declared.type].includes(f.kind)) {
          throw new Error(
            `${name}.${f.name}: declared ${declared.type}, PostgreSQL gives ${f.kind} (oid ${f.dataTypeId})`,
          );
        }
      }
      expect(res.rowCount).toBeGreaterThan(0);
      expect(Date.now() - started).toBeLessThan(10_000);
    },
  );

  it('the row cap stops at the cap and says so', async () => {
    const res = await run('SELECT party_name FROM party', liveBranches, 5);
    expect(res.rowCount).toBe(5);
    expect(res.truncated).toBe(true);
  });
});

describe('posted documents only', () => {
  it('sales_bill = POSTED sale bills + POSTED sale returns (count and net value)', async () => {
    const [ref] = await rows<{ n: string; net: string }>(
      `SELECT ((SELECT count(*) FROM sales.sale_bill b
                 WHERE b.sb_company_id = $1::uuid AND b.sb_branch_id = ANY ($2::uuid[])
                   AND b.sb_status = 'POSTED' AND b.sb_is_deleted = false)
             + (SELECT count(*) FROM sales.sale_return r
                 WHERE r.sr_company_id = $1::uuid AND r.sr_branch_id = ANY ($2::uuid[])
                   AND r.sr_status = 'POSTED' AND r.sr_is_deleted = false))::text AS n,
              ((SELECT COALESCE(sum(b.sb_bill_amt), 0) FROM sales.sale_bill b
                 WHERE b.sb_company_id = $1::uuid AND b.sb_branch_id = ANY ($2::uuid[])
                   AND b.sb_status = 'POSTED' AND b.sb_is_deleted = false)
             - (SELECT COALESCE(sum(r.sr_return_amt), 0) FROM sales.sale_return r
                 WHERE r.sr_company_id = $1::uuid AND r.sr_branch_id = ANY ($2::uuid[])
                   AND r.sr_status = 'POSTED' AND r.sr_is_deleted = false))::text AS net`,
      [COMPANY, liveBranches],
    );
    const res = await run('SELECT count(*) AS n, sum(net_value) AS net FROM sales_bill');
    expect(res.rows[0].n).toBe(ref.n);
    expect(dec(res.rows[0].net).equals(dec(ref.net))).toBe(true);
  });

  it('purchase_line = the lines of POSTED purchase invoices and returns', async () => {
    const [ref] = await rows<{ n: string; net: string }>(
      `WITH l AS (
         SELECT i.pii_total_amt AS amt FROM purchase.pur_invoice p
           JOIN purchase.pur_invoice_item i ON i.pii_pi_id = p.pi_id AND i.pii_acc_year = p.pi_acc_year
          WHERE p.pi_company_id = $1::uuid AND p.pi_branch_id = ANY ($2::uuid[])
            AND p.pi_status = 'POSTED' AND p.pi_is_deleted = false AND i.pii_is_deleted = false
         UNION ALL
         SELECT -i.pri_total_amt FROM purchase.pur_return r
           JOIN purchase.pur_return_item i ON i.pri_pr_id = r.pr_id AND i.pri_acc_year = r.pr_acc_year
          WHERE r.pr_company_id = $1::uuid AND r.pr_branch_id = ANY ($2::uuid[])
            AND r.pr_status = 'POSTED' AND r.pr_is_deleted = false AND i.pri_is_deleted = false)
       SELECT count(*)::text AS n, COALESCE(sum(amt), 0)::text AS net FROM l`,
      [COMPANY, liveBranches],
    );
    const res = await run(
      'SELECT count(*) AS n, COALESCE(sum(net_value), 0) AS net FROM purchase_line',
    );
    expect(res.rows[0].n).toBe(ref.n);
    expect(dec(res.rows[0].net).equals(dec(ref.net))).toBe(true);
  });
});

describe('reuse of the existing reports', () => {
  async function resolveRoot(pinned: string, name: string): Promise<string> {
    const [g] = await rows<{ id: string }>(
      `SELECT g.acc_group_id::text AS id FROM accounts.acc_group_master g
        WHERE g.acc_group_is_deleted = false
          AND (g.acc_group_company_id IS NULL OR g.acc_group_company_id = $1::uuid)
          AND (g.acc_group_id = $2::uuid OR lower(btrim(g.acc_group_name)) = $3)
        ORDER BY (g.acc_group_id = $2::uuid) DESC, g.acc_group_company_id NULLS LAST LIMIT 1`,
      [COMPANY, pinned, name],
    );
    expect(g).toBeDefined();
    return g.id;
  }

  it.each(['RECEIVABLE', 'PAYABLE'] as const)(
    'pending_bill %s owed bills = Party Outstanding billsWith (real values)',
    async (side) => {
      const [fy] = await rows<{ name: string }>(
        `SELECT btrim(fy_year_name) AS name FROM public.fiscal_years
          WHERE comp_id = $1::uuid AND is_deleted = false AND $2::date BETWEEN fy_begin_date AND fy_end_date
          ORDER BY fy_begin_date DESC LIMIT 1`,
        [COMPANY, TODAY],
      );
      const root =
        side === 'RECEIVABLE'
          ? await resolveRoot(SUNDRY_DEBTORS_GROUP_ID, 'sundry debtors')
          : await resolveRoot(SUNDRY_CREDITORS_GROUP_ID, 'sundry creditors');
      const scope = {
        ...pendingBillScope(side),
        companyId: COMPANY,
        asOn: TODAY,
        today: TODAY,
        fyName: fy.name,
        group: { groupId: root, rootRole: true },
      };
      const q = Prisma.sql`${billsWith(scope, true)}
        SELECT count(*) FILTER (WHERE o.is_owed)::text AS n,
               COALESCE(sum(o.pending) FILTER (WHERE o.is_owed), 0)::text AS owed
          FROM o`;
      const [ref] = await rows<{ n: string; owed: string }>(q.text, q.values);
      // Every branch of the company (inactive too): the builder above takes them all.
      const res = await run(
        `SELECT count(*) AS n, COALESCE(sum(pending_value), 0) AS owed
           FROM pending_bill WHERE side = '${side}' AND NOT is_on_account`,
        allBranches,
      );
      expect(res.rows[0].n).toBe(ref.n);
      expect(dec(res.rows[0].owed).equals(dec(ref.owed))).toBe(true);
    },
  );

  it('stock_now totals = stock_balance (on hand and value without tax)', async () => {
    const [ref] = await rows<{ qty: string; value: string }>(
      `SELECT COALESCE(sum(b.sbl_on_hand_qty), 0)::text AS qty, COALESCE(sum(b.sbl_stock_value_wot), 0)::text AS value
         FROM stock.stock_balance b
        WHERE b.sbl_company_id = $1::uuid AND b.sbl_branch_id = ANY ($2::uuid[]) AND b.sbl_is_deleted = false`,
      [COMPANY, liveBranches],
    );
    const res = await run(
      'SELECT sum(qty_on_hand) AS qty, sum(stock_value) AS value FROM stock_now',
    );
    expect(dec(res.rows[0].qty).equals(dec(ref.qty))).toBe(true);
    expect(dec(res.rows[0].value).equals(dec(ref.value))).toBe(true);
  });
});

describe('the fixed prompt’s examples', () => {
  const answers = FIXED_PREFIX.split('\n')
    .filter((l) => l.startsWith('A: {'))
    .map((l) => AskAnswerSchema.parse(JSON.parse(l.slice(3))))
    .filter((a) => a.sql !== '');

  it('lists the same queries as fixedPrefixExampleSql', () => {
    expect(answers.map((a) => a.sql)).toEqual(fixedPrefixExampleSql());
  });

  it.each(answers.map((a) => [a.title, a] as const))('runs: %s', async (_t, a) => {
    const res = await run(a.sql);
    expect(res.fields.map((f) => f.name)).toEqual(a.columns.map((c) => c.field));
  });
});

describe('the database refuses what slipped past (belt and braces)', () => {
  it('the AI login is checked safe (owner D1)', async () => {
    await expect(new AiSqlAccess(config, pg).state()).resolves.toMatchObject({ ready: true });
  });

  it('the read-only transaction cannot write even if a statement got through', async () => {
    await expect(
      pg.queryAiTxCapped('SELECT 1 AS x LIMIT 0', [], { timeoutMs: 5000, maxRows: 10, workMemKb: 4096 }),
    ).resolves.toMatchObject({ rows: [], truncated: false });
    // The AI login's own session is read-only too.
    await expect(pg.queryAi('CREATE TEMP TABLE ai_y (a int)')).rejects.toMatchObject({
      code: '25006',
    });
    // 25006 = read_only_sql_transaction: the pool and BEGIN READ ONLY stop a write.
    await expect(
      pg.queryReadOnlyTx('CREATE TEMP TABLE ai_x (a int)', [], 5000),
    ).rejects.toMatchObject({ code: '25006' });
  });

  it('a slow query ends at the statement timeout as AIR_QUERY_TOO_SLOW', async () => {
    await expect(
      runner.run(
        'SELECT count(*) AS n FROM sales_line a, sales_line b, sales_line c, party d',
        { companyId: COMPANY, branchIds: liveBranches, todayIso: TODAY },
        { timeoutMs: 300, rowCap: 10 },
      ),
    ).rejects.toMatchObject({ code: 'AIR_QUERY_TOO_SLOW' });
  });

  it('an unknown column comes back as AIR_QUERY_FAILED with PostgreSQL’s reason', async () => {
    await expect(run('SELECT no_such_column FROM sales_bill')).rejects.toMatchObject({
      code: 'AIR_QUERY_FAILED',
      params: {
        reason: expect.stringMatching(/^SQLSTATE 42703: column "no_such_column" does not exist/),
      },
    });
  });
});
