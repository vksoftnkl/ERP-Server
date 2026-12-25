import { guardAiSqlSync, ensureSqlParser } from '../ai-sql-guard';
import { AskAnswerSchema } from '../ai-answer.schema';
import { readQuestion } from './question-reader';
import { askReady, type ReadyChoice } from './ready-ask';
import { READY_REPORT_IDS, READY_REPORTS, type ReadyOptions } from './ready-reports';

const TODAY = '2026-12-24';
const BRANCHES = ['Acme Foods - Coimbatore Branch', 'Counter2', 'Head Office'];
const read = (q: string) => readQuestion(q, TODAY, BRANCHES);
const ask = (question: string, choice: ReadyChoice, earlier: string[] = []) => {
  const choose = jest.fn(async () => choice);
  return askReady({ question, earlier, todayIso: TODAY, branchNames: BRANCHES }, choose).then(
    (a) => ({ a, choose }),
  );
};

describe('readQuestion', () => {
  it.each([
    ['sales last month', { kind: 'last_month' }],
    ['kadantha maasam evlo sales', { kind: 'last_month' }],
    ['கடந்த மாதம் மொத்த விற்பனை', { kind: 'last_month' }],
    ['innaiku sales', { kind: 'today' }],
    ['yesterdy sales', { kind: 'yesterday' }],
    ['november la purchase', { kind: 'month', year: 2026, month: 11 }],
    ['sales in March', { kind: 'month', year: 2026, month: 3 }],
    ['sales in March 2025', { kind: 'month', year: 2025, month: 3 }],
    ['sales last 30 days', { kind: 'last_days', days: 30 }],
    ['intha varusham sales', { kind: 'fy', startYear: 2026, current: true }],
    ['last financial year sales', { kind: 'fy', startYear: 2025, current: false }],
    ['sales 2025-26', { kind: 'fy', startYear: 2025, current: false }],
  ])('reads the period of "%s"', (q, period) => {
    expect(read(q).periods).toEqual([period]);
    expect(read(q).unknown).toEqual([]);
  });

  it('takes a month that has not begun this year from last year', () => {
    expect(readQuestion('sales in december', '2026-04-10', []).periods).toEqual([
      { kind: 'month', year: 2025, month: 12 },
    ]);
  });

  it('starts the financial year in April', () => {
    expect(readQuestion('this year sales', '2027-03-31', []).periods).toEqual([
      { kind: 'fy', startYear: 2026, current: true },
    ]);
  });

  it('reads branches, short forms too, and never by the word every branch carries', () => {
    expect(read('CBE sales today').branches).toEqual([BRANCHES[0]]);
    expect(read('head office stock').branches).toEqual(['Head Office']);
    const two = ['Acme Salem', 'Acme Karur'];
    expect(readQuestion('acme sales today', TODAY, two)).toMatchObject({
      branches: [],
      unknown: ['acme'],
    });
  });

  it('reads top N, older than N days, credit and quantity', () => {
    expect(read('top 5 items by qty last month')).toMatchObject({ top: 5, rank: 'qty' });
    expect(read('suppliers with dues over 30 days')).toMatchObject({
      olderThanDays: 30,
      periods: [],
    });
    expect(read('credit bills today').payType).toBe('CREDIT');
  });

  it.each([
    'rice sales last month',
    'arisi stock evlo',
    'Murugan dues',
    'profit this month',
    'salem sales today',
    'அரிசி விற்பனை இன்று',
    'bills above 5000 today',
  ])('leaves a word it cannot place: "%s"', (q) =>
    expect(read(q).unknown.length).toBeGreaterThan(0),
  );
});

describe('askReady', () => {
  it('answers with the ready-made query of the chosen report', async () => {
    const { a } = await ask('Top 5 items sold last month at Coimbatore', 'top_items');
    expect(a.kind).toBe('ANSWER');
    expect(a.title).toBe(
      'Top 5 items sold — last month (01/11/2026 – 30/11/2026) · Acme Foods - Coimbatore Branch',
    );
    expect(a.sql).toContain("branch_name IN ('Acme Foods - Coimbatore Branch')");
    expect(a.sql).toContain('LIMIT 5');
  });

  it('asks for a missing period, and the next answer completes it', async () => {
    const first = await ask('top 5 items sold', 'top_items');
    expect(first.a).toMatchObject({ kind: 'NEED_DETAIL', sql: '' });
    const next = await ask('this month', 'top_items', ['top 5 items sold']);
    expect(next.a.title).toContain('Top 5 items sold — this month');
    expect(next.choose).toHaveBeenCalledTimes(1); // only for the earlier question
  });

  it('never answers as if an unknown word was not there: it offers, and "yes" shows it', async () => {
    const q = 'rice sales last month';
    const { a } = await ask(q, 'sales_total');
    expect(a).toMatchObject({ kind: 'NEED_DETAIL', sql: '' });
    expect(a.reply).toContain('“rice”');
    expect(a.reply).toContain('Sales — last month');
    for (const yes of ['yes', 'aama', 'ஆம்']) {
      const shown = (await ask(yes, 'sales_total', [q])).a;
      expect(shown.kind).toBe('ANSWER');
      expect(shown.counts).toContain('NOT used: “rice”');
    }
  });

  it('keeps the report for a follow-up that only changes an option', async () => {
    const { a, choose } = await ask('only the credit bills', 'none');
    expect(a.kind).toBe('CANNOT_ANSWER');
    expect(choose).toHaveBeenCalledTimes(1);
    const f = await ask('only the credit bills', 'sales_total', ['total sales last month']);
    expect(f.a.title).toContain('Credit sales — last month');
    expect(f.choose).toHaveBeenCalledTimes(1);
  });

  it('refuses a past date on a report about now, and names the screen that has it', async () => {
    const { a } = await ask('stock value last month', 'stock_value');
    expect(a.kind).toBe('CANNOT_ANSWER');
    expect(a.reply).toContain('Stock Summary');
  });

  it.each([
    ['What were our total sales last month?', 'sales_by_month', 'Sales — last month'],
    ['This month vs last month', 'none', 'Sales month by month — this month and last month'],
    ['Total cash received this year', 'receipts_total', 'Money by mode — this financial year'],
    ['Top 5 customers by outstanding amount', 'top_customers', 'Top 5 Customer dues'],
  ])('corrects the model where the words decide: "%s"', async (q, choice, title) => {
    expect((await ask(q, choice as ReadyChoice)).a.title).toContain(title);
  });

  it.each([
    ['sales by item group this month', 'top_items'],
    ['day wise sales this month', 'sales_total'],
    ['sales state wise this month', 'sales_by_area'],
    ['area wise dues', 'customer_dues'],
    ['item wise purchase this month', 'purchase_total'],
    ['top purchased items this month', 'top_items'],
  ])('refuses a split the report does not have: "%s"', async (q, choice) => {
    expect((await ask(q, choice as ReadyChoice)).a.kind).toBe('CANNOT_ANSWER');
  });

  it('refuses two different things side by side', async () => {
    const { a } = await ask('sales this year by item vs customer', 'top_items');
    expect(a.kind).toBe('CANNOT_ANSWER');
  });

  it('does not ask the model when nothing says what is wanted', async () => {
    const { a, choose } = await ask('show me the numbers', 'sales_total');
    expect(a.kind).toBe('CANNOT_ANSWER');
    expect(choose).not.toHaveBeenCalled();
  });
});

describe('READY_REPORTS', () => {
  beforeAll(() => ensureSqlParser());
  const base: ReadyOptions = {
    period: null,
    branches: [],
    top: null,
    olderThanDays: null,
    payType: null,
    rank: null,
    chart: null,
    todayIso: TODAY,
  };
  it.each(READY_REPORT_IDS)('%s passes the SQL guard with every option', (id) => {
    const r = READY_REPORTS[id];
    const periods = [
      { kind: 'today' },
      { kind: 'last_week' },
      { kind: 'last_month' },
      { kind: 'last_days', days: 30 },
      { kind: 'fy', startYear: 2026, current: true },
      { kind: 'fy', startYear: 2025, current: false },
      { kind: 'month', year: 2028, month: 2 },
    ] as const;
    for (const period of r.time === 'now' ? [null] : periods) {
      const a = r.build({
        ...base,
        period,
        branches: r.branch ? ["O'Neil"] : [],
        top: r.top ? 3 : null,
        olderThanDays: r.olderThan ? 30 : null,
        payType: r.payType ? 'CREDIT' : null,
      });
      expect(AskAnswerSchema.safeParse(a).success).toBe(true);
      expect(guardAiSqlSync(a.sql)).toMatchObject({ ok: true });
      if (r.branch) expect(a.sql).toContain("'O''Neil'");
      if (r.top) expect(a.sql).toContain('LIMIT 3');
    }
  });
});
