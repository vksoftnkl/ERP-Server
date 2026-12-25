import { readFileSync } from 'fs';
import { join } from 'path';
import { Prisma } from '@prisma/client';
import { BillLifecycleService } from './bill-lifecycle.service';
import { BillService } from './bill.service';
import { heldBeforeOf, NOTHING_HELD } from './bill-carried-rows';

/**
 * Where the carried-row check (bill-carried-rows.ts) runs: the save, /bills/validate, and the
 * post / amend with the source rows locked (live run 23-12-2026, faults 5 and 6).
 */
const D = (v: number | string) => new Prisma.Decimal(v);
const ORDER = '00000000-0000-4000-8000-0000000000a1';
const OTHER_ORDER = '00000000-0000-4000-8000-0000000000a2';
const SRC = '00000000-0000-4000-8000-0000000000c1';

interface World {
  /** The bill's stored carried rows. */
  billRows: {
    cd_src_cd_id: string;
    cd_chg_id: string;
    cd_chg_name: string;
    cd_amount: Prisma.Decimal;
  }[];
  /** The order's charge row, as it stands. */
  source: { order: string; chgId: string; live: boolean; type?: string } | null;
}

function txOf(w: World) {
  const ran: string[] = [];
  const $queryRaw = jest.fn((strings: TemplateStringsArray) => {
    const sql = strings.join('?').replace(/\s+/g, ' ');
    ran.push(sql);
    if (sql.includes("c.cd_doc_type = 'INVOICE'")) return Promise.resolve(w.billRows);
    if (sql.includes('FROM public.charge_master')) {
      return Promise.resolve([{ chg_id: 'chg-freight', chg_role: 'FREIGHT' }]);
    }
    if (sql.includes('FOR NO KEY UPDATE')) return Promise.resolve([]);
    if (sql.includes('carry_source_live')) {
      return Promise.resolve(
        w.source
          ? [
              {
                cd_id: SRC,
                cd_doc_type: 'ORDER',
                cd_doc_id: w.source.order,
                cd_chg_id: w.source.chgId,
                cd_type: w.source.type ?? null,
                carry_source_live: w.source.live,
              },
            ]
          : [],
      );
    }
    throw new Error(`unrouted SQL: ${sql}`);
  });
  return { tx: { $queryRaw } as never, ran };
}

const discount = (amount: number) => ({
  cd_src_cd_id: SRC,
  cd_chg_id: 'chg-disc',
  cd_chg_name: 'Cash Discount',
  cd_amount: D(amount),
});
const refused = (code: string, charge = 'Cash Discount') => ({
  status: 422,
  response: {
    errors: [expect.objectContaining({ code, field: 'charges', params: { charge } })],
  },
});
const rowWrong = refused('SALE_BILL_CHARGE_ROW_WRONG');
/** The order no longer has the row: its own code, the user removes the row. */
const dropped = refused('SALE_BILL_CHARGE_ORDER_DROPPED');

describe('the save: BillService.assertCarriedRows', () => {
  const bills = Object.create(BillService.prototype) as unknown as {
    assertCarriedRows: (tx: never, bill: unknown, items: unknown[], held: unknown) => Promise<void>;
  };
  const bill = { sbId: 'bill', sbSrcDocType: 'SALES_ORDER', sbSrcDocId: ORDER };

  it('fault 5: a discount row carried from an order that is not on the bill is refused, 422', async () => {
    const good = txOf({
      billRows: [discount(50)],
      source: { order: ORDER, chgId: 'chg-disc', live: true },
    });
    await expect(bills.assertCarriedRows(good.tx, bill, [], NOTHING_HELD)).resolves.toBeUndefined();
    // A save takes no lock.
    expect(good.ran.some((sql) => sql.includes('FOR NO KEY UPDATE'))).toBe(false);
    const foreign = txOf({
      billRows: [discount(50)],
      source: { order: OTHER_ORDER, chgId: 'chg-disc', live: true },
    });
    await expect(bills.assertCarriedRows(foreign.tx, bill, [], NOTHING_HELD)).rejects.toMatchObject(
      rowWrong,
    );
  });

  it('a row the bill already held is kept though the order dropped it, unless it rises', async () => {
    const w = {
      billRows: [discount(50)],
      source: { order: ORDER, chgId: 'chg-disc', live: false },
    };
    const held = heldBeforeOf([{ srcCdId: SRC, amount: D(50) }]);
    await expect(bills.assertCarriedRows(txOf(w).tx, bill, [], held)).resolves.toBeUndefined();
    w.billRows = [discount(60)];
    await expect(bills.assertCarriedRows(txOf(w).tx, bill, [], held)).rejects.toMatchObject(
      dropped,
    );
  });

  it('an old bill’s carried freight row: kept or lowered, a rise is refused (fourth run, 3)', async () => {
    const freight = (amount: number) => ({
      cd_src_cd_id: SRC,
      cd_chg_id: 'chg-freight',
      cd_chg_name: 'Freight',
      cd_amount: D(amount),
      chg_role: 'FREIGHT',
      cd_role: null,
    });
    const w = {
      billRows: [freight(300)],
      source: { order: ORDER, chgId: 'chg-freight', live: true },
    };
    // As the amend's save reads it: what the bill was POSTED with.
    const held = heldBeforeOf([{ srcCdId: SRC, amount: D(300) }]);
    await expect(bills.assertCarriedRows(txOf(w).tx, bill, [], held)).resolves.toBeUndefined();
    w.billRows = [freight(60)];
    await expect(bills.assertCarriedRows(txOf(w).tx, bill, [], held)).resolves.toBeUndefined();
    w.billRows = [freight(400)];
    await expect(bills.assertCarriedRows(txOf(w).tx, bill, [], held)).rejects.toMatchObject(
      refused('SALES_CHARGE_OVER_CARRY', 'Freight'),
    );
  });

  it('an order’s ADD charge sent back as a DEDUCT row is refused, also on a bill that holds it', async () => {
    const other = (type: string) => ({
      cd_src_cd_id: SRC,
      cd_chg_id: 'chg-disc',
      cd_chg_name: 'Other Charges',
      cd_amount: D(500),
      cd_type: type,
    });
    const source = { order: ORDER, chgId: 'chg-disc', live: true, type: 'ADD' };
    const wrong = refused('SALE_BILL_CHARGE_ROW_WRONG', 'Other Charges');
    await expect(
      bills.assertCarriedRows(
        txOf({ billRows: [other('ADD')], source }).tx,
        bill,
        [],
        NOTHING_HELD,
      ),
    ).resolves.toBeUndefined();
    await expect(
      bills.assertCarriedRows(
        txOf({ billRows: [other('DEDUCT')], source }).tx,
        bill,
        [],
        NOTHING_HELD,
      ),
    ).rejects.toMatchObject(wrong);
    // Held as ADD (a draft's stored row; a POSTED bill's, at its amend): no flip.
    const held = heldBeforeOf([{ srcCdId: SRC, amount: D(500), type: 'ADD' }]);
    await expect(
      bills.assertCarriedRows(txOf({ billRows: [other('DEDUCT')], source }).tx, bill, [], held),
    ).rejects.toMatchObject(wrong);
  });

  it('runs BEFORE the rate / discount lock, which trusts a carried row (create and edit)', () => {
    const src = readFileSync(join(__dirname, 'bill.service.ts'), 'utf8');
    const calls = (name: string) =>
      [...src.matchAll(new RegExp(`await this\\.${name}\\(`, 'g'))].map((m) => m.index);
    const check = calls('assertCarriedRows');
    const lock = calls('assertRateDiscountLock');
    expect(check).toHaveLength(2);
    expect(lock).toHaveLength(2);
    // create: check, lock; edit: check, lock.
    expect([check[0], lock[0], check[1], lock[1]]).toEqual(
      [...check, ...lock].sort((a, b) => a - b),
    );
  });
});

describe('/bills/validate: BillService.carriedRowsDryRun (fourth run, 1)', () => {
  /** A stored bill with one carried row, and the order's row as it stands now. */
  const run = (
    status: string,
    stored: { chg: string; name: string; amount: number },
    source: World['source'],
    dto: object = {},
    chargeTypes: Map<string, string> = new Map(),
    overCarried?: jest.Mock,
  ) => {
    const { tx } = txOf({ billRows: [], source });
    Object.assign(tx as object, {
      saleBill: {
        findFirst: async () => ({
          sbId: 'bill',
          sbStatus: status,
          sbSrcDocType: 'SALES_ORDER',
          sbSrcDocId: ORDER,
        }),
      },
      saleBillItem: { findMany: async () => [] },
      transactionChargeDetail: {
        findMany: async () => [
          {
            cdId: 'row',
            cdChgId: stored.chg,
            cdChgName: stored.name,
            cdRole: null,
            cdAmount: D(stored.amount),
            cdSrcCdId: SRC,
          },
        ],
      },
    });
    const bills = Object.create(BillService.prototype) as BillService;
    return bills.carriedRowsDryRun(
      tx,
      { sbId: 'bill', ...dto } as never,
      chargeTypes,
      overCarried as never,
    );
  };
  const disc = { chg: 'chg-disc', name: 'Cash Discount', amount: -50 };
  const gone = { order: ORDER, chgId: 'chg-disc', live: false };

  it('a DRAFT whose order dropped the discount: listed, as its post will refuse it', async () => {
    const refusals = await run('DRAFT', disc, gone);
    expect(refusals).toEqual([
      {
        code: 'SALE_BILL_CHARGE_ORDER_DROPPED',
        message:
          'Cash Discount: the order no longer has this charge. Remove the row from the bill.',
        field: 'charges',
        params: { charge: 'Cash Discount' },
      },
    ]);
    // The body's own rows too, and none once the row is taken off.
    const sent = { cdId: 'row', cdChgId: 'chg-disc', cdAmount: 50, cdSrcCdId: SRC };
    await expect(run('DRAFT', disc, gone, { charges: [sent] })).resolves.toHaveLength(1);
    await expect(run('DRAFT', disc, gone, { charges: [] })).resolves.toEqual([]);
    // The order still has it: nothing to say.
    await expect(run('DRAFT', disc, { ...gone, live: true })).resolves.toEqual([]);
  });

  it('a row above what the order has left is listed, as the post refuses it (23-12)', async () => {
    const freight = { chg: 'chg-freight', name: 'Freight', amount: 300 };
    const live = { order: ORDER, chgId: 'chg-freight', live: true };
    const over = jest.fn(async () => [{ srcChargeId: SRC, after: D(350), whole: D(250) }]);
    const refusals = await run('DRAFT', freight, live, {}, undefined, over);
    expect(refusals).toEqual([
      expect.objectContaining({
        code: 'SALES_CHARGE_OVER_CARRY',
        field: 'charges',
        params: { charge: 'Freight' },
      }),
    ]);
    // A draft holds nothing and has taken nothing; a POSTED bill's own share is left out.
    const optsOf = () => (over.mock.calls.at(-1) as unknown[])[2] as Record<string, unknown>;
    expect(optsOf().postedBillId).toBeUndefined();
    await run('POSTED', freight, live, {}, undefined, over);
    expect(optsOf().postedBillId).toBe('bill');
    expect((optsOf().held as Map<string, Prisma.Decimal>).get(SRC)).toEqual(D(300));
    // Within what is left, or the user may override: nothing.
    over.mockResolvedValue([]);
    await expect(run('DRAFT', freight, live, {}, undefined, over)).resolves.toEqual([]);
    await expect(run('DRAFT', freight, live)).resolves.toEqual([]);
  });

  it('a POSTED bill keeps the row it was posted with (its amend will)', async () => {
    await expect(run('POSTED', disc, gone)).resolves.toEqual([]);
    const more = { cdId: 'row', cdChgId: 'chg-disc', cdAmount: 60, cdSrcCdId: SRC };
    const refusals = await run('POSTED', disc, gone, { charges: [more] });
    expect(refusals.map((r) => r.code)).toEqual(['SALE_BILL_CHARGE_ORDER_DROPPED']);
  });

  it('a flipped type is listed; a cdType left out is judged as the save will store it', async () => {
    const other = { chg: 'chg-other', name: 'Other Charges', amount: 500 };
    const added = { order: ORDER, chgId: 'chg-other', live: true, type: 'ADD' };
    const sent = (over: object) => ({
      charges: [{ cdId: 'row', cdChgId: 'chg-other', cdAmount: 500, cdSrcCdId: SRC, ...over }],
    });
    const codes = async (status: string, dto: object, types?: Map<string, string>) =>
      (await run(status, other, added, dto, types)).map((r) => r.code);
    for (const status of ['DRAFT', 'POSTED']) {
      await expect(codes(status, sent({ cdType: 'ADD' }))).resolves.toEqual([]);
      await expect(codes(status, sent({ cdType: 'DEDUCT' }))).resolves.toEqual([
        'SALE_BILL_CHARGE_ROW_WRONG',
      ]);
      // Left out: the charge master's type is what the save stores.
      await expect(codes(status, sent({}), new Map([['chg-other', 'ADD']]))).resolves.toEqual([]);
      await expect(codes(status, sent({}), new Map([['chg-other', 'DEDUCT']]))).resolves.toEqual([
        'SALE_BILL_CHARGE_ROW_WRONG',
      ]);
    }
  });

  it('an old bill’s carried freight row raised: listed, draft or posted', async () => {
    const freight = { chg: 'chg-freight', name: 'Freight', amount: 300 };
    const live = { order: ORDER, chgId: 'chg-freight', live: true };
    const sent = (cdAmount: number) => ({
      charges: [{ cdId: 'row', cdChgId: 'chg-freight', cdAmount, cdSrcCdId: SRC }],
    });
    for (const status of ['DRAFT', 'POSTED']) {
      await expect(run(status, freight, live, sent(300))).resolves.toEqual([]);
      await expect(run(status, freight, live, sent(60))).resolves.toEqual([]);
      const refusals = await run(status, freight, live, sent(400));
      expect(refusals.map((r) => [r.code, r.params])).toEqual([
        ['SALES_CHARGE_OVER_CARRY', { charge: 'Freight' }],
      ]);
    }
  });
});

describe('post and amend: BillLifecycleService.assertCarriedSources', () => {
  const lifecycle = Object.create(BillLifecycleService.prototype) as unknown as {
    assertCarriedSources: (tx: never, sbId: string, snap: unknown, held?: unknown) => Promise<void>;
  };
  const snap = (amount = -50) => ({
    srcDocType: 'SALES_ORDER',
    srcDocId: ORDER,
    items: [],
    charges: [{ srcChargeId: SRC, amount }],
  });

  it('a bill that carries nothing reads nothing', async () => {
    const { tx, ran } = txOf({ billRows: [], source: null });
    await lifecycle.assertCarriedSources(tx, 'bill', { ...snap(), charges: [] });
    await lifecycle.assertCarriedSources(tx, 'bill', snap(0));
    expect(ran).toEqual([]);
  });

  it('fault 6: the order dropped the row before the bill took its lock: refused, 422', async () => {
    const { tx, ran } = txOf({
      billRows: [discount(50)],
      source: { order: ORDER, chgId: 'chg-disc', live: false },
    });
    await expect(lifecycle.assertCarriedSources(tx, 'bill', snap())).rejects.toMatchObject(dropped);
    // Read under the lock take() uses next: the rows, in cd_id order, FOR NO KEY UPDATE.
    const lockAt = ran.findIndex((sql) => sql.includes('ORDER BY cd_id FOR NO KEY UPDATE'));
    expect(lockAt).toBeGreaterThan(-1);
    expect(ran.findIndex((sql) => sql.includes('carry_source_live'))).toBeGreaterThan(lockAt);
  });

  it('fault 5 at a bare post: a row of an order that is not on the bill', async () => {
    const { tx } = txOf({
      billRows: [discount(50)],
      source: { order: OTHER_ORDER, chgId: 'chg-disc', live: true },
    });
    await expect(lifecycle.assertCarriedSources(tx, 'bill', snap())).rejects.toMatchObject(
      rowWrong,
    );
  });

  it('an amend may not flip the type of a row the bill was POSTED with', async () => {
    const row = (type: string) => ({ ...discount(50), cd_type: type });
    const source = { order: ORDER, chgId: 'chg-disc', live: true, type: 'DEDUCT' };
    const held = heldBeforeOf([{ srcCdId: SRC, amount: D(50), type: 'DEDUCT' }]);
    await expect(
      lifecycle.assertCarriedSources(
        txOf({ billRows: [row('DEDUCT')], source }).tx,
        'bill',
        snap(),
        held,
      ),
    ).resolves.toBeUndefined();
    await expect(
      lifecycle.assertCarriedSources(
        txOf({ billRows: [row('ADD')], source }).tx,
        'bill',
        snap(50),
        held,
      ),
    ).rejects.toMatchObject(rowWrong);
    // A bare post (nothing held): against the order row's type.
    await expect(
      lifecycle.assertCarriedSources(txOf({ billRows: [row('ADD')], source }).tx, 'bill', snap(50)),
    ).rejects.toMatchObject(rowWrong);
  });

  it('an amend takes again what the bill was POSTED with, not more', async () => {
    const w = {
      billRows: [discount(50)],
      source: { order: ORDER, chgId: 'chg-disc', live: false },
    };
    const held = heldBeforeOf([{ srcCdId: SRC, amount: D(50) }]);
    await expect(
      lifecycle.assertCarriedSources(txOf(w).tx, 'bill', snap(), held),
    ).resolves.toBeUndefined();
    w.billRows = [discount(50.01)];
    await expect(
      lifecycle.assertCarriedSources(txOf(w).tx, 'bill', snap(-50.01), held),
    ).rejects.toMatchObject(dropped);
  });

  it('runs before the bill takes from the order rows (postCore step 9)', () => {
    const src = readFileSync(join(__dirname, 'bill-lifecycle.service.ts'), 'utf8');
    const check = src.indexOf('await this.assertCarriedSources(');
    const take = src.indexOf('await this.takeOrderCharges(');
    expect(check).toBeGreaterThan(-1);
    expect(take).toBeGreaterThan(check);
    expect(src.slice(check, take)).not.toMatch(/await this\.(?!assertCarriedSources)/);
  });
});
