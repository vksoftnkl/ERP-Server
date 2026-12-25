import { Prisma } from '@prisma/client';
import { readFileSync } from 'fs';
import { join } from 'path';
import { assertOrderChargesNotBilled, type OrderChargeChange } from './order-charge-billed.guard';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const ORDER = 'order-1';

interface Stored {
  cd_id: string;
  chg_role: string | null;
  cd_role?: string | null;
  amount: number;
  taken: number;
  type?: string;
  chg?: string;
  name?: string;
  method?: string;
  rate?: number;
  active?: boolean;
}

/** An order's charge rows and the posted bills that carry them. */
function world(rows: Stored[], bills: Record<string, string[]> = { F: ['SB-7'] }) {
  const sql: string[] = [];
  const $queryRaw = jest.fn(async (strings: TemplateStringsArray, ...v: unknown[]) => {
    const text = strings.join('?');
    sql.push(text);
    if (text.includes('FROM sales.sale_order')) return [{ so_id: v[0] }];
    if (text.includes('sales.sale_bill')) {
      return (v[0] as string[]).flatMap((id) =>
        (bills[id] ?? []).map((refno) => ({ cd_src_cd_id: id, refno })),
      );
    }
    if (text.includes('SELECT chg_role FROM')) {
      return [{ chg_role: String(v[0]).startsWith('none') ? 'NONE' : v[0] }];
    }
    return rows
      .filter((r) => r.taken > 0 && (!v[1] || v[1] === r.cd_id))
      .map((r) => ({
        cd_id: r.cd_id,
        cd_chg_id: r.chg ?? r.chg_role,
        cd_chg_name: 'old name',
        chg_name: r.name ?? null,
        cd_method: r.method ?? 'FIXED',
        cd_rate: D(r.rate ?? 0),
        chg_role: r.chg_role,
        cd_role: r.cd_role ?? r.chg_role,
        cd_type: r.type ?? 'ADD',
        cd_amount: D(r.amount),
        cd_carried_amt: D(r.taken),
        cd_is_active: r.active ?? true,
      }));
  });
  const check = (after: OrderChargeChange[], only?: string) =>
    assertOrderChargesNotBilled({ $queryRaw } as never, ORDER, after, only);
  return { check, sql };
}
const freight = (taken: number, over: Partial<Stored> = {}): Stored => ({
  cd_id: 'F',
  chg_role: 'FREIGHT',
  amount: 500,
  taken,
  ...over,
});
// Owner 23-12, second answer: the cash discount and charges without a role as well.
const disc = (over: Partial<Stored> = {}): Stored => ({
  cd_id: 'D',
  chg_role: 'CASH_DISC',
  name: 'CD - BEFORE TAX',
  amount: 100,
  taken: 60,
  type: 'DEDUCT',
  ...over,
});
const other = (over: Partial<Stored> = {}): Stored =>
  disc({ chg_role: null, chg: 'none-1', name: 'Add Charges', type: 'ADD', ...over });
const refused = { response: { errors: [{ code: 'SALE_ORDER_CHARGE_BILLED' }] }, status: 409 };

describe('assertOrderChargesNotBilled (owner 23-12)', () => {
  // Owner 23-12 (as 3.0): a bill takes freight, loading and unloading from the order LINES'
  // rates, so the order's row of them cannot be billed twice. Only a bill made before that day
  // may still hold such a row; it does not stop the order.
  describe.each(['FREIGHT', 'LOADING', 'UNLOADING'])('%s is free to change', (role) => {
    it.each([
      ['removed', []],
      ['replaced by a new row of the same charge', [{ cdChgId: role, cdAmount: 500 }]],
      ['switched off', [{ cdId: 'F', cdIsActive: false }]],
      ['set to 0', [{ cdId: 'F', cdAmount: 0 }]],
      ['lowered below what an old bill carries', [{ cdId: 'F', cdAmount: 199.99 }]],
      ['lowered with its lines, at the same rate', [{ cdId: 'F', cdMethod: 'QTY', cdRate: 5 }]],
      ['unchanged', [{ cdId: 'F', cdAmount: 500 }]],
    ])('%s', async (_name, after) => {
      const w = world([freight(200, { chg_role: role, method: 'QTY', rate: 5 })]);
      await expect(w.check(after)).resolves.toBeUndefined();
      await expect(w.check(after, 'F')).resolves.toBeUndefined();
    });
  });

  it('a row that only SAYS it is freight, on a charge of another role, is still guarded', async () => {
    // The charge master's role decides, as everywhere (chargeRoleText).
    const w = world([disc({ cd_role: 'FREIGHT' })]);
    await expect(w.check([])).rejects.toMatchObject(refused);
  });

  it('nothing billed (or the bill cancelled): the row is free', async () => {
    await expect(world([disc({ taken: 0 })]).check([])).resolves.toBeUndefined();
  });

  describe.each([
    ['a cash discount', disc(), 'ADD', 'CD - BEFORE TAX', 'CASH_DISC'],
    ['a charge without a role', other(), 'DEDUCT', 'Add Charges', 'none-1'],
    ['a charge of role NONE', other({ chg_role: 'NONE' }), 'DEDUCT', 'Add Charges', 'none-1'],
    ['another role', disc({ chg_role: 'OTHERS' }), 'ADD', 'CD - BEFORE TAX', 'OTHERS'],
  ])('%s', (_what, row, turned, name, chg) => {
    it.each([
      ['removed', []],
      ['replaced by a new row', [{ cdChgId: chg, cdType: row.type, cdAmount: 100 }]],
      ['switched off', [{ cdId: 'D', cdIsActive: false }]],
      ['set to 0', [{ cdId: 'D', cdAmount: 0 }]],
      ['lowered in size', [{ cdId: 'D', cdAmount: 59.99 }]],
      ['turned the other way', [{ cdId: 'D', cdType: turned }]],
      ['turned by a minus amount', [{ cdId: 'D', cdAmount: -100 }]],
      ['turned into another charge', [{ cdId: 'D', cdChgId: 'none-2' }]],
    ])('refused: %s', async (_name, after) => {
      const error = { status: 409, response: { errors: [{ params: { charge: name } }] } };
      await expect(world([row]).check(after)).rejects.toMatchObject(error);
    });

    it.each([
      ['unchanged', [{ cdId: 'D', cdType: row.type, cdAmount: 100, cdChgId: chg, cdRole: '' }]],
      ['raised', [{ cdId: 'D', cdAmount: 120 }]],
      ['lowered to what is billed', [{ cdId: 'D', cdAmount: 60 }]],
      ['a second row beside it', [{ cdId: 'D' }, { cdChgId: chg, cdAmount: 5 }]],
    ])('allowed: %s', async (_name, after) => {
      await expect(world([row]).check(after)).resolves.toBeUndefined();
    });
  });

  describe('a 10 % discount, whose amount follows the order lines', () => {
    const pct = disc({ method: 'PERCENT', rate: 10, taken: 80 });

    it('a smaller order at the same rate is not refused', async () => {
      const w = world([pct]);
      const same = { cdId: 'D', cdMethod: 'PERCENT', cdRate: '10', cdAmount: 60 };
      await expect(w.check([same])).resolves.toBeUndefined();
    });

    it.each([
      ['a lower rate', { cdRate: 5, cdAmount: 50 }],
      ['a typed amount (rate 0)', { cdRate: 0, cdAmount: 50 }],
      ['a fixed amount', { cdMethod: 'FIXED', cdAmount: 50 }],
      ['nothing left', { cdRate: 10, cdAmount: 0 }],
    ])('refused: %s', async (_name, change) => {
      await expect(world([pct]).check([{ cdId: 'D', ...change }])).rejects.toMatchObject(refused);
    });

    it('refused on /charge-details, where no line has changed', async () => {
      const change = [{ cdId: 'D', cdRate: 10, cdAmount: 60 }];
      await expect(world([pct]).check(change, 'D')).rejects.toMatchObject(refused);
    });
  });

  it('is not refused for a part of a paisa: a rate’s amount has 4 places, a bill takes 2', async () => {
    const w = world([disc({ taken: 60.01 })]);
    await expect(w.check([{ cdId: 'D', cdAmount: '60.0060' }])).resolves.toBeUndefined();
  });

  it('a row already below what is billed may stand or rise, not fall', async () => {
    const w = world([disc({ amount: 40 })]);
    await expect(w.check([{ cdId: 'D' }])).resolves.toBeUndefined();
    await expect(w.check([{ cdId: 'D', cdAmount: 50 }])).resolves.toBeUndefined();
    await expect(w.check([{ cdId: 'D', cdAmount: 39 }])).rejects.toMatchObject(refused);
  });

  it('says which charge, how much is billed and on which bills, one error a charge', async () => {
    // A freight row an old bill carries is passed over; the two others are named.
    const rows = [freight(200), disc(), other({ cd_id: 'O', amount: 30, taken: 30 })];
    const w = world(rows, { D: ['SB-1', 'SB-2', 'SB-3', 'SB-4'] });
    const error = await w.check([]).catch((e: { getResponse: () => object }) => e.getResponse());
    expect(error).toMatchObject({
      errors: [
        {
          field: 'charges',
          message:
            'CD - BEFORE TAX 100.00: 60.00 of it is already billed on SB-1, SB-2, SB-3 and 1 more',
          params: {
            charge: 'CD - BEFORE TAX',
            amount: '100.00',
            taken: '60.00',
            bill: 'SB-1, SB-2, SB-3 and 1 more',
          },
        },
        { params: { charge: 'Add Charges', taken: '30.00', bill: 'a posted bill' } },
      ],
    });
    expect((error as { errors: unknown[] }).errors).toHaveLength(2);
  });

  it('locks the order before it reads what was taken', async () => {
    const w = world([disc({ taken: 0 })]);
    await w.check([]);
    expect(w.sql[0]).toMatch(/FROM sales\.sale_order [\s\S]*FOR UPDATE/);
    expect(w.sql[1]).toContain('cd_carried_amt > 0');
  });

  it('has its wording, naming the params it is sent', () => {
    const seed = JSON.parse(
      readFileSync(join(process.cwd(), 'prisma/seed/Error_Messages.json'), 'utf8'),
    ) as Record<string, unknown>;
    const rows = Object.values(seed).find(Array.isArray) as { code: string; line: string }[];
    const row = rows.find((r) => r.code === 'SALE_ORDER_CHARGE_BILLED');
    for (const key of ['charge', 'amount', 'taken', 'bill'])
      expect(row?.line).toContain(`{${key}}`);
  });
});
