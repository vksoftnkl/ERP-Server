import { type CouponClient, CouponUseReader, accYearsBetween } from './coupon-use.reader';

const COMPANY = '019c6f6c-be87-7a11-8905-36092c46e502';

/** Answers each statement in turn and keeps its text. */
function client(...answers: unknown[][]) {
  const run: Array<{ sql: string; values: unknown[] }> = [];
  const $queryRaw = (strings: TemplateStringsArray, ...values: unknown[]) => {
    run.push({ sql: strings.join('?').replace(/\s+/g, ' '), values });
    return Promise.resolve(answers.shift() ?? []);
  };
  return { db: { $queryRaw } as unknown as CouponClient, run };
}
const find = async (
  typed: string,
  rows: Array<{ lcpId: string; code: string }>,
  ...prefixes: string[]
) => {
  const { db, run } = client(
    prefixes.map((prefix) => ({ prefix })),
    rows,
  );
  const [found] = await new CouponUseReader().find(db, COMPANY, [typed]);
  return { found, run };
};

describe('CouponUseReader', () => {
  it('finds a number typed without its hyphen, comparing whole codes', async () => {
    const { found, run } = await find('pg10027k4x', [{ lcpId: 'a', code: 'PG1002-7K4X' }], 'PG');
    expect(found).toEqual({ typed: 'pg10027k4x', lcpId: 'a', many: false });
    expect(run[1].sql).toContain('upper(n.lcp_code) = ANY(');
    expect(run[1].sql).toContain('n.lcp_comp_id = ?');
    expect(run[1].values).toContainEqual(['PG10027K4X', 'PG1002-7K4X']);
  });

  it('refuses to choose when two coupons fit', async () => {
    const rows = [
      { lcpId: 'a', code: 'PG1002-7K4X' },
      { lcpId: 'b', code: 'P-G1002-7K4X' },
    ];
    const { found } = await find('PG10027K4X', rows, 'PG', 'P-G');
    expect(found).toMatchObject({ lcpId: null, many: true });
    // Typed in full it is no guess.
    const full = await find('PG1002-7K4X', rows, 'PG', 'P-G');
    expect(full.found).toMatchObject({ lcpId: 'a', many: false });
  });

  it('answers nothing for an unknown number', async () => {
    const { found } = await find('PG1-AAAA', [], 'PG');
    expect(found).toMatchObject({ lcpId: null, many: false });
  });

  it('locks the coupons, then used and given numbers together, each by id', async () => {
    const { db, run } = client();
    await new CouponUseReader().lock(db, COMPANY, ['n2', 'n1'], ['g1', 'n1']);
    expect(run).toHaveLength(2);
    expect(run[0].sql).toContain('ORDER BY b.lcb_id FOR UPDATE OF b');
    expect(run[1].sql).toContain('ORDER BY n.lcp_id FOR UPDATE OF n');
    expect(run[1].values).toContainEqual(['n2', 'n1', 'g1']);
  });

  it('reads each unit once, and none for a bill without free goods', async () => {
    const { db, run } = client([{ id: 'box', factor: 12 }]);
    const reader = new CouponUseReader();
    expect((await reader.unitFactors(db, [])).size).toBe(0);
    expect((await reader.unitFactors(db, ['box', 'box'])).get('box')).toBe(12);
    expect(run.map((r) => r.values)).toEqual([[['box']]]);
  });

  it('knows the numbers this bill gave, and does not offer them to its customer', async () => {
    const at = {
      companyId: COMPANY,
      branchId: 'br',
      accYear: '2026-2027',
      billId: 'bill-1',
      custId: 'ravi',
      day: '2027-01-12',
      priceLevel: 1,
    };
    const { db, run } = client();
    const reader = new CouponUseReader();
    await reader.numbers(db, at, ['n1']);
    await reader.customerCoupons(db, at);
    expect(run[0].sql).toContain(
      `COALESCE(n.lcp_src_doc_type = 'SALE_BILL' AND n.lcp_src_doc_id = ?::uuid, false) AS "givenHere"`,
    );
    expect(run[0].values).toContain('bill-1');
    const offered = run[run.length - 1];
    // a hand-given number has no source bill, and a new bill has no id yet: it must stay on the list
    expect(offered.sql).toContain(
      `NOT COALESCE(n.lcp_src_doc_type = 'SALE_BILL' AND n.lcp_src_doc_id = ?::uuid, false)`,
    );
    expect(offered.values).toContain('bill-1');
  });

  it('locks nothing for a bill without coupons', async () => {
    const { db, run } = client();
    await new CouponUseReader().lock(db, COMPANY, []);
    expect(run).toHaveLength(0);
  });

  it('names every accounting year between two days', () => {
    expect(accYearsBetween('2026-03-31', '2026-04-01')).toEqual(['2025-2026', '2026-2027']);
    expect(accYearsBetween('2026-05-01', '2026-06-01')).toEqual(['2026-2027']);
    expect(accYearsBetween('2028-01-01', '2026-06-01')).toEqual(['2026-2027']);
  });
});
