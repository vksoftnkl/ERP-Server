import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Prisma } from '@prisma/client';
import { MeatDayLineDto, MeatDayQueryDto } from './dto/meat-day-query.dto';
import { BIRD, CLOCK, D, KGB, MEAT, count, countBirds, holding, us } from './__fixtures__/meat-day.fixture';
import { birdsOf } from './meat-day.rules';
import { birdCountsSql, countsSql, meatsSql, movementsSql, type MovementRow } from './meat-day.sql';
import { MeatDayService } from './meat-day.service';
import { MEAT_DAY_ERROR, MEAT_DAY_MENU_ID } from './types/meat-day.types';

const scope = { companyId: 'c', branchId: 'b' };
const DAY = '2026-12-24';

interface World {
  rights?: Record<string, boolean>;
  branch?: boolean;
  birds?: { itemId: string; name: string }[];
  now?: string;
  movements?: MovementRow[];
}

/** The statements told apart by what they read. */
function service(w: World = {}) {
  const asked: string[] = [];
  const params: unknown[][] = [];
  const answer = (text: string): unknown[] => {
    if (text.includes('user_menus')) return [{ um_can_view: true, um_can_print: true, um_can_export: true, ...w.rights }];
    if (text.includes('branch_master')) return w.branch === false ? [] : [{ branchName: 'Main Shop', companyName: 'Acme', nowUs: BigInt(us(w.now ?? '2026-12-26 12:00')) }];
    if (text.includes("out_asd_key = 'meatshop")) return [{ v: '13:30' }];
    if (text.includes('fn_app_settings_effective')) return [{ v: '04:00' }];
    if (text.includes('WITH k AS')) return w.movements ?? [];
    if (text.includes('item_recipe_input')) return [{ itemId: MEAT, name: 'BROILER MEAT' }];
    if (text.includes('item_count_with_weight')) return (w.birds ?? [{ itemId: BIRD, name: 'LIVE BROILER' }]).map((b) => ({ ...b, minKg: null, maxKg: null }));
    if (text.includes('godown_locations')) return [holding(BIRD), holding(MEAT)];
    if (text.includes('row_number()')) return [countBirds('2026-12-23 21:48', '2026-12-23', 2, 142), count('2026-12-23 21:48', '2026-12-23', 2, MEAT, 22.2), count(`${DAY} 13:42`, DAY, 1, MEAT, 20)];
    if (text.includes('"perCount"')) return [{ docDate: '2026-12-01', perCount: D(KGB) }];
    if (text.includes('acc_ledger_master')) return [{ id: 'p1', name: 'HOTEL SARAVANA' }];
    if (text.includes('scvn_count')) return [];
    throw new Error(`Not expected: ${text.slice(0, 200)}`);
  };
  const client: Record<string, jest.Mock> = {
    $executeRaw: jest.fn(async (t: TemplateStringsArray) => void asked.push(t.join('?'))),
    $queryRaw: jest.fn(async (q: TemplateStringsArray | Prisma.Sql, ...v: unknown[]) => {
      const sql = 'raw' in q ? Prisma.sql(q, ...v) : (q as Prisma.Sql);
      asked.push(sql.sql);
      params.push(sql.values as unknown[]);
      return answer(sql.sql);
    }),
    $transaction: jest.fn(async (work: (tx: unknown) => Promise<unknown>) => work(client)),
  };
  const meat = { shift2Start: jest.fn(async () => CLOCK.shift2Start) };
  return { s: new MeatDayService(client as never, { getUserId: () => 'u' } as never, meat as never), asked, params, client };
}

const refusal = async (p: Promise<unknown>): Promise<[number, string]> => {
  const e = (await p.then(() => null, (x) => x)) as { getStatus(): number; getResponse(): { errors: { code: string }[] } } | null;
  if (!e) throw new Error('not refused');
  return [e.getStatus(), e.getResponse().errors[0].code];
};
const show = (more: object = {}) => ({ ...scope, from: DAY, to: DAY, ...more });

describe('rights on menu 327', () => {
  it('is 327', () => expect(MEAT_DAY_MENU_ID).toBe(327));

  it('without View nothing opens, and nothing else is read', async () => {
    const { s, asked } = service({ rights: { um_can_view: false } });
    for (const p of [s.options(scope), s.show(show()), s.line({ ...scope, date: DAY, shift: 1 }), s.export(show()), s.printData(show())]) {
      expect(await refusal(p)).toEqual([403, 'MEAT_DAY_RIGHT_VIEW']);
    }
    expect(asked.every((q) => q.includes('user_menus'))).toBe(true);
  });

  it('Export and Print are their own rights', async () => {
    expect(await refusal(service({ rights: { um_can_export: false } }).s.export(show()))).toEqual([403, 'MEAT_DAY_RIGHT_EXPORT']);
    expect(await refusal(service({ rights: { um_can_print: false } }).s.printData(show()))).toEqual([403, 'MEAT_DAY_RIGHT_PRINT']);
    await expect(service({ rights: { um_can_print: false, um_can_export: false } }).s.show(show())).resolves.toMatchObject({ rights: { print: false, export: false } });
  });
});

describe('refusals', () => {
  it('dates the wrong way, too long, 92 days is allowed', async () => {
    const { s } = service();
    expect(await refusal(s.show(show({ from: '2026-12-25' })))).toEqual([422, MEAT_DAY_ERROR.RANGE_REVERSED]);
    expect(await refusal(s.show(show({ from: '2026-09-23' })))).toEqual([422, MEAT_DAY_ERROR.RANGE_TOO_LONG]);
    await expect(s.show(show({ from: '2026-09-24' }))).resolves.toMatchObject({ totals: { days: 92 } });
  });

  it('a branch of another company, on every route', async () => {
    const { s } = service({ branch: false });
    for (const p of [s.options(scope), s.show(show()), s.line({ ...scope, date: DAY, shift: 1 }), s.export(show())]) {
      expect(await refusal(p)).toEqual([422, MEAT_DAY_ERROR.BRANCH_NOT_IN_COMPANY]);
    }
  });

  it('no bird set up, or an item that is not one', async () => {
    expect(await refusal(service({ birds: [] }).s.show(show()))).toEqual([422, MEAT_DAY_ERROR.NO_BIRD]);
    expect(await refusal(service().s.show(show({ birdItemId: MEAT })))).toEqual([422, MEAT_DAY_ERROR.NO_BIRD]);
    await expect(service({ birds: [] }).s.options(scope)).resolves.toMatchObject({ birds: [], defaults: { birdItemId: null } });
  });

  it('every code has one wording', () => {
    const { rows } = JSON.parse(readFileSync(resolve(__dirname, '../../../../../prisma/seed/Error_Messages.json'), 'utf8')) as { rows: { code: string; line: string; todo: string }[] };
    for (const code of Object.values(MEAT_DAY_ERROR)) {
      const mine = rows.filter((r) => r.code === code);
      expect(mine).toHaveLength(1);
      expect(mine[0].line && mine[0].todo).toBeTruthy();
    }
  });
});

describe('the answers', () => {
  it('one read-only snapshot, and as many statements for 92 days as for one', async () => {
    const one = service();
    await one.s.show(show());
    expect(one.asked).toContain('SET TRANSACTION READ ONLY');
    const many = service();
    await many.s.show(show({ from: '2026-09-24' }));
    expect(many.asked).toHaveLength(one.asked.length);
  });

  it('two birds: the picked one, else the first', async () => {
    const birds = [{ itemId: BIRD, name: 'LIVE BROILER' }, { itemId: 'kaadai', name: 'LIVE KAADAI' }];
    const { s, params } = service({ birds });
    await expect(s.show(show())).resolves.toMatchObject({ bird: birds[0] });
    params.length = 0;
    await expect(s.show(show({ birdItemId: 'kaadai' }))).resolves.toMatchObject({ bird: birds[1] });
    expect(params).toContainEqual(['c', 'b', ['kaadai', MEAT]]);
  });

  it('shifts that have not begun are left out; the running one is open', async () => {
    const { s } = service({ now: `${DAY} 15:00` });
    const { lines } = await s.show(show({ to: '2026-12-26' }));
    expect(lines.map((l) => [l.date, l.shift, l.open])).toEqual([[DAY, 1, false], [DAY, 2, true]]);
    await expect(s.line({ ...scope, date: '2026-12-25', shift: 1 })).resolves.toMatchObject({ line: null });
  });

  it('a line is the line of Show, with the hotels', async () => {
    const at = BigInt(us(`${DAY} 11:00`));
    const move: MovementRow = { h: 2, n: 3, txn: 'DC_ISSUE', internal: false, fromBird: false, doc: 'd1', kg: D(-2), atUs: at, refno: 'DC1', partyId: 'p1', postedUs: at, late: null };
    const { s } = service({ movements: [move] });
    const { lines } = await s.show(show());
    const { line } = await s.line({ ...scope, date: DAY, shift: 1 });
    expect(line).toMatchObject(lines[0]);
    expect(line).toMatchObject({ challans: [{ party: 'HOTEL SARAVANA', kg: '2.000' }], countRefnos: [`PHY ${DAY} 13:42`], meat: { short: '0.200' } });
  });

  it('Excel: the same lines, with what they are', async () => {
    const { s } = service();
    const [a, b] = [await s.show(show()), await s.export(show())];
    expect(b.lines).toEqual(a.lines);
    expect(b).toMatchObject({ totalRows: 2, printedAs: 'Main Shop · 24-12-2026 → 24-12-2026 · LIVE BROILER and the meat made from it' });
  });
});

describe('the query', () => {
  const sql = movementsSql(scope, { birdItemId: BIRD, holdings: [holding(BIRD)], cuts: [[0, 1, 2]], savedUs: [[5, 6]], detail: 0 }).sql.replace(/\s+/g, ' ');
  it('leaves out what counts post, and every bucket but SALEABLE (a receipt’s dead birds pass through DAMAGED)', () => {
    expect(sql).toContain("l.sml_txn_type NOT IN ('PHYSICAL_MINUS', 'PHYSICAL_PLUS')");
    expect(sql).toContain("l.sml_bucket = 'SALEABLE'");
  });
  it('looks day by day through every date, so a back-dated paper is not missed: no bound on the sheet’s date', () => {
    expect(sql).toContain('d.sml_lot_id = p.lot AND d.sml_doc_date = p.day AND d.sml_doc_datetime > p.lo AND d.sml_doc_datetime <= p.hi');
    expect(sql).toContain('MIN(l.sml_doc_date) AS first_day, MAX(l.sml_doc_date) AS last_day');
  });
  it('the meats: the recipe of today and whatever this branch has made from the bird', () => {
    const q = meatsSql(scope, BIRD).sql.replace(/\s+/g, ' ');
    expect(q).toContain("h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted");
    expect(q).toContain('m.item_id IN (SELECT id FROM recipe UNION SELECT id FROM made)');
  });
  it('the counts: by the time they were taken; the date on the sheet only brings one in to be named', () => {
    const q = countsSql(scope, [BIRD], { startUs: 1, endUs: 2, from: DAY, to: DAY }).sql.replace(/\s+/g, ' ');
    expect(q).toContain('PARTITION BY svi_item_id, svi_godown_id, svi_lot_id, svh_doc_datetime <');
    expect(q).toMatch(/WHERE r\.svh_doc_datetime >= .* OR r\.rn = 1 OR r\.svh_doc_date BETWEEN/);
  });
  it('takes the count’s rule for a replaced version', () => expect(sql).toContain("o.svh_link_src_doc_type <> 'STOCK_VOUCHER' AND o.svh_status = 'CANCELLED'"));
});

describe('the birds a receipt brought: the ones that arrived ALIVE (the dead are held beside them, not inside)', () => {
  const [grn, bill] = birdCountsSql(BIRD, ['d']).sql.split('UNION ALL');
  /** The query's own two sums, worked out for one receipt line. */
  const asked = (sql: string, p: 'gri' | 'pii', line: Record<string, number>) =>
    [...sql.matchAll(/SUM\((.+)\)(?:::int)?(?: AS "\w+")?(?:,|\s*FROM)/g)].map(([, sum]) =>
      Number(new Function('COALESCE', 'l', `return ${sum}`)((v: number) => v, Object.fromEntries(Object.entries(line).map(([k, v]) => [`${p}_${k}`, v])))),
    );
  const cases: [string, number, number, number, number, number][] = [
    ['light dead birds', 40, 80, 4, 2, 1],
    ['a few light dead birds', 10, 20, 2, 1, 1],
    ['heavy dead birds', 100, 200, 10, 30, 1],
    ['dead birds of the same weight', 95, 190, 5, 10, 1],
    ['kg keyed in another unit', 40, 8, 4, 0.2, 10],
  ];
  it.each(cases)('%s: %i alive (%d) and %i dead (%d)', (_n, alive, aliveKg, dead, deadKg, factor) => {
    const line = { received_count: alive, received_qty: aliveKg, damaged_count: dead, damaged_qty: deadKg, to_base_factor: factor };
    for (const [sql, p] of [[grn, 'gri'], [bill, 'pii']] as const) {
      const [birds, kg] = asked(sql, p, line);
      expect([birds, kg]).toEqual([alive, aliveKg * factor]);
      // the ledger brings the live kg into saleable stock
      const row = { h: 0, n: 1, txn: 'PURCHASE', internal: false, fromBird: false, doc: 'd', kg: D(aliveKg * factor), atUs: us('2026-12-24 10:00') } as unknown as MovementRow;
      expect(birdsOf([row], [{ doc: 'd', birds, kg: D(kg) }], () => D(2), CLOCK)).toEqual([alive]);
    }
  });
});

describe('the request', () => {
  const id = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
  const bad = (cls: new () => object, body: object) => validateSync(plainToInstance(cls, body), { whitelist: true, forbidNonWhitelisted: true }).map((e) => e.property);
  it('takes these keys and no others', () => {
    expect(bad(MeatDayQueryDto, { companyId: id, branchId: id, birdItemId: id, from: DAY, to: DAY })).toEqual([]);
    expect(bad(MeatDayQueryDto, { companyId: id, branchId: id, from: '2026-02-30', to: DAY, godownId: id })).toEqual(expect.arrayContaining(['from', 'godownId']));
    expect(bad(MeatDayLineDto, { companyId: id, branchId: id, date: DAY, shift: '2' })).toEqual([]);
    expect(bad(MeatDayLineDto, { companyId: id, branchId: id, date: DAY, shift: '3' })).toEqual(['shift']);
  });
});
