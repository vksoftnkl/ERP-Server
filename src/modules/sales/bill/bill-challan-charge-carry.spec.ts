import { Prisma } from '@prisma/client';
import { ChargeDetailService } from '../../master/charge-detail/charge-detail.service';
import { ChargeCarryService } from '../posting/charge-carry.service';
import { BillLifecycleService } from './bill-lifecycle.service';
import { snapshotFromRows } from './bill-snapshot';
import { BillService } from './bill.service';

/**
 * The carry of a Sales Order's charge ROWS to its bills. Owner 23-12-2026 (as 3.0): freight,
 * loading and unloading are NOT carried any more (the bill takes them from the order lines'
 * rates, bill-auto-charges.ts); the cash discount and the other charges are carried as built.
 * A bill that already holds a carried freight row (made before that day) still amends, cancels
 * and gives back. The real proposals, consume and release run here against orders, challans and
 * bills held in memory.
 */
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const YEAR = '2026-2027';

/** The money columns of a charge row this suite does not use. */
const NO_MONEY = Object.fromEntries(
  ['QtyVal', 'Weight', 'Rate', 'TaxPerc', 'TaxAmt', 'SgstPerc', 'SgstAmt', 'CgstPerc', 'CgstAmt']
    .concat(['IgstPerc', 'IgstAmt', 'CessPerc', 'CessAmt', 'NetAmt'])
    .map((k) => [`cd${k}`, null]),
);

interface OrderRow {
  cd_id: string;
  order: string;
  role: string;
  amount: number;
  carried: number;
  basis: string | null;
}
interface Bill {
  sbId: string | null;
  header?: string;
  items: { type: 'SALES_ORDER' | 'DELIVERY_CHALLAN'; doc: string; line: string; value: number }[];
}
interface Proposal {
  cdSrcCdId: string;
  cdRole: string;
  orderId: string;
  orderRefno: string | null;
  proposed: number;
  carriedSoFar: number;
}

function world() {
  /** order line -> its order and taxable value. Each order is 1000.00 in two lines of 500.00. */
  const orderLines: Record<string, { order: string; value: number }> = {
    'A-1': { order: 'A', value: 500 },
    'A-2': { order: 'A', value: 500 },
    'B-1': { order: 'B', value: 500 },
    'B-2': { order: 'B', value: 500 },
  };
  /** challan line -> its order and order line (nulls = a challan made with no order). */
  const dcLines: Record<string, { order: string | null; line: string | null }> = {
    'dc1-1': { order: 'A', line: 'A-1' },
    'dc1-2': { order: 'A', line: 'A-2' },
    'dc2-1': { order: 'A', line: 'A-1' },
    'dc2-2': { order: 'A', line: 'A-2' },
    'dcB-1': { order: 'B', line: 'B-1' },
    'dcB-2': { order: 'B', line: 'B-2' },
    'dcX-1': { order: null, line: null },
  };
  const charges: OrderRow[] = [
    { cd_id: 'A-F', order: 'A', role: 'FREIGHT', amount: 500, carried: 0, basis: null },
    { cd_id: 'A-D', order: 'A', role: 'CASH_DISC', amount: 20, carried: 0, basis: null },
    { cd_id: 'B-F', order: 'B', role: 'FREIGHT', amount: 300, carried: 0, basis: null },
  ];
  /** The posted bills' own charge rows. */
  const posted = new Map<string, { src: string; amount: number }[]>();
  /** Every bill's charge rows as txn_charge_detail holds them, posted or not. */
  const table = new Map<string, { src: string; amount: number }[]>();

  const $queryRaw = jest.fn(async (strings: TemplateStringsArray, ...v: unknown[]) => {
    const sql = strings.join('?');
    if (sql.includes('FROM sales.sale_dc_item')) {
      return (v[0] as string[])
        .filter((id) => dcLines[id].order)
        .map((id) => ({
          src_line_id: id,
          so_id: dcLines[id].order,
          so_acc_year: YEAR,
          so_order_refno: `SO-${dcLines[id].order}`,
          soi_id: dcLines[id].line,
        }));
    }
    if (sql.includes('COUNT(*) AS n')) {
      // Values: the taken lines, their quantities, the order. A line's pending = its value here;
      // taken through a challan (quantity 0) nothing is pending: the challan drew it.
      const [ids, qtys, order] = v as [string[], string[], string];
      const open = Object.entries(orderLines).filter(([id, l]) => {
        const qty = Number(qtys[ids.indexOf(id)] ?? -1);
        return l.order === order && qty !== 0 && qty < l.value;
      });
      return [{ n: BigInt(open.length) }];
    }
    if (sql.includes('FROM sales.sale_order_item i')) {
      return (v[0] as string[])
        .filter((id) => orderLines[id])
        .map((id) => ({
          src_line_id: id,
          soi_id: id,
          so_id: orderLines[id].order,
          so_acc_year: YEAR,
          so_order_refno: `SO-${orderLines[id].order}`,
        }));
    }
    if (sql.includes('SUM(soi_taxable_amt)')) {
      const of = Object.values(orderLines).filter((l) => l.order === v[0]);
      return [{ order_taxable: D(of.reduce((s, l) => s + l.value, 0)) }];
    }
    if (sql.includes('SUM(ABS(c.cd_amount))')) {
      const rows = [...posted].filter(([id]) => id !== v[1]).flatMap(([, own]) => own);
      return (v[0] as string[]).map((id) => ({
        cd_src_cd_id: id,
        taken: D(rows.filter((r) => r.src === id).reduce((t, r) => t + r.amount, 0)),
      }));
    }
    if (sql.includes('FOR NO KEY UPDATE')) {
      return charges
        .filter((c) => (v[0] as string[]).includes(c.cd_id))
        .map((c) => ({ cd_id: c.cd_id, cd_amount: D(c.amount), cd_carried_amt: D(c.carried) }));
    }
    if (sql.includes("cd_doc_type  = 'ORDER'")) {
      return charges
        .filter((c) => c.order === v[0])
        .map((c) => ({
          cd_id: c.cd_id,
          cd_acc_year: YEAR,
          cd_chg_id: `chg-${c.role}`,
          cd_chg_name: c.role,
          cd_amount: D(c.amount),
          cd_carried_amt: D(c.carried),
          cd_carry_basis: c.basis,
          chg_role: c.role,
          cd_role: c.role,
        }));
    }
    if (sql.includes('FROM sales.sale_bill b')) {
      const status = posted.has(v[0] as string) ? 'POSTED' : 'DRAFT';
      return [{ sb_id: v[0], sb_acc_year: YEAR, sb_status: status, sb_charges_stamped: true }];
    }
    if (sql.includes('FROM sales.sale_bill_item')) return [];
    if (sql.includes('SELECT c.cd_id, m.chg_role, c.cd_role')) {
      // ChargeCarryService.lineRatedRows: the order rows' roles.
      return charges
        .filter((c) => (v[0] as string[]).includes(c.cd_id))
        .map((c) => ({ cd_id: c.cd_id, chg_role: c.role, cd_role: c.role }));
    }
    if (sql.includes('LEFT JOIN public.charge_master m')) {
      return (table.get(v[1] as string) ?? []).map((c) => ({
        cd_id: 'row',
        cd_role: charges.find((o) => o.cd_id === c.src)!.role,
        cd_amount: D(c.amount),
        cd_src_cd_id: c.src,
      }));
    }
    if (sql.includes("cd_doc_type = 'INVOICE'")) {
      return (table.get(v[0] as string) ?? []).map((c) => ({
        cd_src_cd_id: c.src,
        cd_src_acc_year: YEAR,
        cd_amount: D(c.amount),
        cd_carry_basis: null,
      }));
    }
    throw new Error(`unrouted SQL: ${sql.slice(0, 160)}`);
  });
  const $executeRaw = jest.fn(async (s: TemplateStringsArray, value: string, id: string) => {
    const row = charges.find((c) => c.cd_id === id)!;
    const adds = s.join('?').includes('COALESCE(cd_carried_amt, 0) +');
    row.carried = Number(value) + (adds ? row.carried : 0);
    return 1;
  });
  const none = { findMany: async () => [] };
  const tx = {
    $queryRaw,
    $executeRaw,
    saleBillItem: none,
    transactionChargeDetail: {
      findMany: async ({ where }: { where: { cdDocId: string } }) =>
        (table.get(where.cdDocId) ?? []).map((c, i) => ({
          ...NO_MONEY,
          cdId: `row-${i}`,
          cdDocType: 'INVOICE',
          cdDocId: where.cdDocId,
          cdType: charges.find((o) => o.cd_id === c.src)!.role === 'CASH_DISC' ? 'DEDUCT' : 'ADD',
          cdAmount: D(c.amount),
          cdSrcCdId: c.src,
          cdSrcAccYear: `${YEAR} `,
          cdCarryBasis: 'PRORATA',
          cdCreatedOn: new Date(0),
        })),
    },
  };
  /** The real read of a bill's rows (loadParts, ChargeDetailService.toPayload), as post and amend do. */
  const bills = Object.create(BillService.prototype) as BillService;
  Object.assign(bills, {
    chargeDetailService: new ChargeDetailService({} as never, {} as never, {} as never),
    tenderDetailService: { getByDocument: async () => [] },
  });
  const carry = new ChargeCarryService({} as never);
  const svc = Object.create(BillLifecycleService.prototype) as Record<string, unknown>;
  Object.assign(svc, {
    prisma: { $transaction: async (cb: (t: unknown) => unknown) => cb(tx) },
    chargeCarry: carry,
  });
  const lifecycle = svc as unknown as {
    proposals: (snap: unknown, ctx: unknown) => Promise<{ charges: Proposal[] }>;
    prismaChargesOf: (t: unknown, bill: unknown) => Promise<never[]>;
    takeOrderCharges: (
      t: unknown,
      snap: unknown,
      canOverride: boolean,
      held?: Map<string, Prisma.Decimal>,
    ) => Promise<void>;
  };

  const propose = async (bill: Bill) =>
    (
      await lifecycle.proposals(
        {
          sbId: bill.sbId,
          srcDocType: bill.header ? 'SALES_ORDER' : null,
          srcDocId: bill.header ?? null,
          srcDocYear: bill.header ? YEAR : null,
          items: bill.items.map((i) => ({
            srcDocType: i.type,
            srcDocId: i.doc,
            srcItemId: i.line,
            taxableAmt: i.value,
            netQty: i.value,
          })),
          tenders: [],
        },
        { settings: {} },
      )
    ).charges;
  const rowsOf = (props: Proposal[], role = 'CASH_DISC') =>
    props
      .filter((p) => p.cdRole === role && p.proposed > 0)
      .map((p) => ({ src: p.cdSrcCdId, amount: p.proposed }));
  /** What the post does with the bill's carried rows (postCore step 9). */
  const consume = async (
    id: string,
    rows: { src: string; amount: number }[],
    /** An amend: what the bill was POSTED with. */
    was: { src: string; amount: number }[] = [],
  ) => {
    table.set(id, rows);
    const bill = { sbId: id, sbAccYear: YEAR } as never;
    const parts = await bills.loadParts(tx as never, bill);
    const snap = snapshotFromRows(bill, parts.items, parts.charges, parts.tenders);
    await lifecycle.takeOrderCharges(
      tx,
      snap,
      false,
      new Map(was.map((r) => [r.src, D(r.amount)])),
    );
    posted.set(id, rows);
  };
  /** What cancel, void and the start of an amend do (unwind step 5). */
  const unwind = async (id: string) => {
    await carry.release(tx as never, await lifecycle.prismaChargesOf(tx, { sbId: id }), id);
    posted.delete(id);
  };
  return {
    charges,
    propose,
    rowsOf,
    consume,
    unwind,
    /** A bill posted before 23-12: its rows are there, the order was never marked. */
    postedOld: (id: string, rows: { src: string; amount: number }[]) => {
      table.set(id, rows);
      posted.set(id, rows);
    },
    post: async (bill: Bill & { sbId: string }) => {
      const rows = rowsOf(await propose(bill));
      await consume(bill.sbId, rows);
      return rows.reduce((s, r) => s + r.amount, 0);
    },
    taken: (id: string) => charges.find((c) => c.cd_id === id)!.carried,
  };
}

const dc = (line: string, value: number) =>
  ({ type: 'DELIVERY_CHALLAN', doc: line.split('-')[0], line, value }) as const;
/** Half the qty of both order lines on each of two challans, as the owner's example. */
const first = { sbId: 'bill-1', items: [dc('dc1-1', 250), dc('dc1-2', 250)] };
const second = { sbId: 'bill-2', items: [dc('dc2-1', 250), dc('dc2-2', 250)] };
/** Half of the same order, billed straight from it. */
const direct = {
  sbId: 'bill-d',
  header: 'A',
  items: ['A-1', 'A-2'].map((line) => ({
    type: 'SALES_ORDER' as const,
    doc: 'A',
    line,
    value: 250,
  })),
};

describe('Sales Bill and its order’s charge rows (owner 23-12: freight by the order lines)', () => {
  const so = (line: string, value: number) =>
    ({ type: 'SALES_ORDER', doc: line[0], line, value }) as const;
  const offers = (props: Proposal[]) =>
    props.map((p) => [p.orderId, p.orderRefno, p.cdRole, p.proposed]);
  const F = (amount: number) => [{ src: 'A-F', amount }];

  describe('a new bill is offered no freight, loading or unloading row', () => {
    it('made from the order: its other charges only, as before', async () => {
      const w = world();
      // The 500.00 freight is not offered. The discount is, by its share: half of
      // every line gives half of the 20.00 (24-12-2026; it was offered all of it).
      expect(offers(await w.propose({ ...direct, sbId: null }))).toEqual([
        ['A', null, 'CASH_DISC', 10],
      ]);
      // Whatever the order row's basis says.
      for (const basis of ['FULL', 'PRORATA', 'MANUAL', 'NONE']) {
        w.charges[0].basis = basis;
        expect((await w.propose(direct)).map((p) => p.cdRole)).toEqual(['CASH_DISC']);
      }
    });

    it('made from the order’s challans: nothing', async () => {
      const w = world();
      await expect(w.propose(first)).resolves.toEqual([]);
      const both = { sbId: 'bill-1', items: [...first.items, dc('dcB-1', 500), dc('dcB-2', 500)] };
      await expect(w.propose(both)).resolves.toEqual([]);
    });

    it('of two orders: the header order’s other charges, by its own lines only', async () => {
      const w = world();
      // 100 of A's 1000 and 400 of B's 1000: A's 20.00 discount gives 2.00 (not 10.00).
      const items = [so('A-1', 100), so('B-1', 400)];
      expect(offers(await w.propose({ sbId: null, header: 'A', items }))).toEqual([
        ['A', null, 'CASH_DISC', 2],
      ]);
      // The header may name neither: a further order brings no charge at all.
      await expect(w.propose({ sbId: null, items })).resolves.toEqual([]);
      // Order B direct and order A by challan.
      const mixed = [so('B-1', 500), so('B-2', 500), ...first.items];
      await expect(w.propose({ sbId: null, header: 'B', items: mixed })).resolves.toEqual([]);
    });

    it('so a post marks nothing on the order’s freight row; the discount is marked as ever', async () => {
      const w = world();
      await expect(w.post(direct)).resolves.toBe(10);
      expect([w.taken('A-F'), w.taken('A-D')]).toEqual([0, 10]);
      const next = { ...direct, sbId: 'bill-e' };
      expect(offers(await w.propose(next))).toEqual([['A', null, 'CASH_DISC', 10]]);
    });
  });

  describe('the cash discount is carried exactly as built', () => {
    it('two bills checked together: the one that posts second is refused', async () => {
      const w = world();
      w.charges[1].basis = 'FULL';
      const one = { ...direct, sbId: 'bill-1' };
      const two = { ...direct, sbId: 'bill-2' };
      const a = w.rowsOf(await w.propose(one));
      const b = w.rowsOf(await w.propose(two));
      expect([a, b]).toEqual([[{ src: 'A-D', amount: 20 }], [{ src: 'A-D', amount: 20 }]]);
      await w.consume('bill-1', a);
      await expect(w.consume('bill-2', b)).rejects.toMatchObject({
        response: { errors: [{ code: 'SALES_CHARGE_OVER_CARRY' }] },
      });
      expect(w.taken('A-D')).toBe(20);
    });

    it('cancel gives it back; the amend is offered its own share again', async () => {
      const w = world();
      const whole = { sbId: 'bill-1', header: 'A', items: [so('A-1', 500), so('A-2', 500)] };
      await expect(w.post(whole)).resolves.toBe(20);
      expect((await w.propose(whole))[0]).toMatchObject({ proposed: 20, carriedSoFar: 0 });
      expect((await w.propose({ ...whole, sbId: 'bill-2' }))[0]).toMatchObject({
        proposed: 0,
        carriedSoFar: 20,
      });
      await w.unwind('bill-1');
      expect(w.taken('A-D')).toBe(0);
    });
  });

  describe('a bill that already holds the order’s freight row (made before 23-12)', () => {
    const old = { ...direct, sbId: 'old' };

    it('is offered that row again on its amend; no other bill is', async () => {
      const w = world();
      w.charges[0].basis = 'FULL';
      await w.consume('old', F(500));
      expect(w.taken('A-F')).toBe(500);
      expect(offers(await w.propose(old))).toEqual([
        ['A', null, 'FREIGHT', 500],
        ['A', null, 'CASH_DISC', 10],
      ]);
      expect((await w.propose({ ...old, sbId: 'bill-2' })).map((p) => p.cdRole)).toEqual([
        'CASH_DISC',
      ]);
      // Held through a challan of the order, by a bill that names no order itself.
      const x = world();
      await x.consume('bill-1', F(500));
      expect(offers(await x.propose(first))).toEqual([['A', 'SO-A', 'FREIGHT', 500]]);
    });

    it('amend: gives back and takes again; cancel: the order row is free', async () => {
      const w = world();
      await w.consume('old', F(500));
      await w.unwind('old');
      expect(w.taken('A-F')).toBe(0);
      await w.consume('old', F(350));
      expect(w.taken('A-F')).toBe(350);
      await w.unwind('old');
      expect(w.taken('A-F')).toBe(0);
    });

    it('is not refused when the order has since lowered or dropped the row', async () => {
      // The Sales Order no longer refuses that for the three charges, so the old bill must not
      // be stopped by it either: no new bill can take the row a second time.
      const w = world();
      await w.consume('old', F(500));
      await w.unwind('old');
      w.charges[0].amount = 300;
      // Its amend takes again what it was POSTED with ...
      await expect(w.consume('old', F(500), F(500))).resolves.toBeUndefined();
      expect(w.taken('A-F')).toBe(500);
      // ... not more, and a bill that did not hold the row (an old draft adding one) is judged
      // against the order row like any charge (review 23-12).
      await w.unwind('old');
      await expect(w.consume('old', F(501), F(500))).rejects.toMatchObject({
        response: { errors: [{ code: 'SALES_CHARGE_OVER_CARRY' }] },
      });
      await expect(w.consume('draft', F(301))).rejects.toMatchObject({
        response: { errors: [{ code: 'SALES_CHARGE_OVER_CARRY' }] },
      });
      await expect(w.consume('draft', F(300))).resolves.toBeUndefined();
      // A discount lowered the same way IS refused (the order's own guard keeps it from happening).
      await w.consume('disc', [{ src: 'A-D', amount: 20 }]);
      await w.unwind('disc');
      w.charges[1].amount = 5;
      await expect(w.consume('disc', [{ src: 'A-D', amount: 20 }])).rejects.toMatchObject({
        response: { errors: [{ code: 'SALES_CHARGE_OVER_CARRY' }] },
      });
    });

    it('a bill posted without one is offered none on its amend', async () => {
      const w = world();
      await w.consume('bill-2', []);
      await expect(w.propose(second)).resolves.toEqual([]);
    });
  });

  describe('what the order row holds (blocker, live test 23-12)', () => {
    it('a post through the real read marks it, a cancel frees it; a discount by its size', async () => {
      const w = world();
      await w.consume('b1', [...F(200), { src: 'A-D', amount: 8 }]);
      expect([w.taken('A-F'), w.taken('A-D')]).toEqual([200, 8]);
      await w.unwind('b1');
      expect([w.taken('A-F'), w.taken('A-D')]).toEqual([0, 0]);
    });

    it('an amend gives back and takes the new share', async () => {
      const w = world();
      await w.consume('b1', F(200));
      await w.consume('b2', F(100));
      await w.unwind('b1');
      expect(w.taken('A-F')).toBe(100);
      await w.consume('b1', F(350));
      expect(w.taken('A-F')).toBe(450);
    });

    it('cancel of a bill that never marked the order does not go below 0', async () => {
      const w = world();
      w.postedOld('old', F(500));
      await w.unwind('old');
      expect(w.taken('A-F')).toBe(0);
    });

    it('one old bill, one new: neither cancel hides the other’s share', async () => {
      const w = world();
      w.postedOld('old', F(300));
      await w.consume('new', F(200));
      expect(w.taken('A-F')).toBe(200);
      await w.unwind('old');
      expect(w.taken('A-F')).toBe(200);

      const x = world();
      x.postedOld('old', F(300));
      await x.consume('new', F(200));
      await x.unwind('new');
      // The old bill did bill 300: the count knows it from now on.
      expect(x.taken('A-F')).toBe(300);
    });

    it('a row already negative is put right by the next cancel', async () => {
      const w = world();
      w.charges[0].carried = -500;
      await w.consume('b1', F(500));
      await w.unwind('b1');
      expect(w.taken('A-F')).toBe(0);
    });
  });

  it('a challan with no order is offered nothing', async () => {
    await expect(world().propose({ sbId: null, items: [dc('dcX-1', 100)] })).resolves.toEqual([]);
  });
});
