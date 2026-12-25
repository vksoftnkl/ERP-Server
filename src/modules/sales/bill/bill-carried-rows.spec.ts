import { Prisma } from '@prisma/client';
import {
  billCarriedRowRefusals,
  carriedRowRefusals,
  heldCarryOf,
  heldTypesOf,
  readBillOrderIds,
  type CarriedRow,
  type CarriedSource,
} from './bill-carried-rows';

const D = (v: number | string) => new Prisma.Decimal(v);
const ORDER = '00000000-0000-4000-8000-0000000000a1';
const OTHER_ORDER = '00000000-0000-4000-8000-0000000000a2';
const SRC = '00000000-0000-4000-8000-0000000000c1';
const DISC = 'chg-cash-disc';

const row = (over: Partial<CarriedRow> = {}): CarriedRow => ({
  srcCdId: SRC,
  chgId: DISC,
  name: 'Cash Discount',
  amount: D(50),
  ...over,
});
const source = (over: Partial<CarriedSource> = {}): CarriedSource => ({
  docType: 'ORDER',
  docId: ORDER,
  chgId: DISC,
  live: true,
  ...over,
});
const judge = (
  rows: CarriedRow[],
  src: CarriedSource | null = source(),
  held?: Map<string, Prisma.Decimal>,
) =>
  carriedRowRefusals({
    rows,
    sources: new Map(src ? [[SRC, src]] : []),
    orderIds: new Set([ORDER]),
    held,
  });

describe('carriedRowRefusals (live run 23-12-2026, faults 5 and 6)', () => {
  it('a live row, of the same charge, of an order on the bill passes', () => {
    expect(judge([row()])).toEqual([]);
    // A row with no source, or at 0.00, is not carried.
    expect(judge([row({ amount: D(0) })], null)).toEqual([]);
  });

  it('fault 5: a row of an order that is NOT on the bill is refused', () => {
    const [refusal, ...more] = judge([row()], source({ docId: OTHER_ORDER }));
    expect(more).toEqual([]);
    expect(refusal).toMatchObject({
      code: 'SALE_BILL_CHARGE_ROW_WRONG',
      field: 'charges',
      params: { charge: 'Cash Discount' },
    });
    expect(refusal.message).toMatch(/not on this bill/);
  });

  it('fault 6: a row the order has dropped (deleted or inactive) has its own code and plain words', () => {
    const [refusal, ...more] = judge([row()], source({ live: false }));
    expect(more).toEqual([]);
    expect(refusal).toEqual({
      code: 'SALE_BILL_CHARGE_ORDER_DROPPED',
      message: 'Cash Discount: the order no longer has this charge. Remove the row from the bill.',
      field: 'charges',
      params: { charge: 'Cash Discount' },
    });
    expect(judge([row()], null)[0].code).toBe('SALE_BILL_CHARGE_ORDER_DROPPED');
    // Any other fault stays "the app sent the row wrongly".
    expect(judge([row()], source({ docId: OTHER_ORDER }))[0].code).toBe(
      'SALE_BILL_CHARGE_ROW_WRONG',
    );
  });

  it('another charge of the order, or a row that is no order’s, is refused', () => {
    expect(judge([row()], source({ chgId: 'chg-freight' }))[0].message).toMatch(/another charge/);
    expect(judge([row({ chgId: null })])[0].message).toMatch(/another charge/);
    expect(judge([row()], source({ docType: 'INVOICE' }))[0].message).toMatch(/not a Sales Order/);
  });

  it('one refusal a source row, whatever the role (a row without a role too)', () => {
    const rows = [row({ amount: D(20) }), row({ amount: D(30) })];
    expect(judge(rows, source({ live: false }))).toHaveLength(1);
    expect(judge([row({ name: null })], source({ live: false }))[0].params).toEqual({
      charge: 'charge',
    });
  });

  describe('ADD stays ADD, DEDUCT stays DEDUCT (review 23-12)', () => {
    const other = () => row({ name: 'Other Charges', chgId: 'chg-other', amount: D(500) });
    const added = source({ chgId: 'chg-other', type: 'ADD' });
    const flip = (rows: CarriedRow[], src: CarriedSource | null, over: object = {}) =>
      carriedRowRefusals({
        rows,
        sources: new Map(src ? [[SRC, src]] : []),
        orderIds: new Set([ORDER]),
        ...over,
      });

    it('an order’s added charge sent back as a deduction is refused', () => {
      expect(flip([{ ...other(), type: 'ADD' }], added)).toEqual([]);
      // A type left out is ADD, as stored.
      expect(flip([other()], added)).toEqual([]);
      const [refusal, ...more] = flip([{ ...other(), type: 'DEDUCT' }], added);
      expect(more).toEqual([]);
      expect(refusal).toEqual({
        code: 'SALE_BILL_CHARGE_ROW_WRONG',
        message: 'Other Charges: the row is DEDUCT, the charge it is carried from is ADD',
        field: 'charges',
        params: { charge: 'Other Charges' },
      });
      // And a discount sent back as an added charge.
      expect(flip([{ ...row(), type: 'ADD' }], source({ type: 'DEDUCT' }))).toHaveLength(1);
      expect(flip([{ ...row(), type: 'DEDUCT' }], source({ type: 'DEDUCT' }))).toEqual([]);
      // One of two rows of the source flipped is enough.
      expect(
        flip(
          [
            { ...other(), amount: D(100), type: 'ADD' },
            { ...other(), amount: D(100), type: 'DEDUCT' },
          ],
          added,
        ),
      ).toHaveLength(1);
    });

    it('a bill that HOLDS the row may not flip it either: judged before the held shortcut', () => {
      const held = heldCarryOf([{ srcCdId: SRC, amount: D(500) }]);
      const heldTypes = heldTypesOf([{ srcCdId: SRC, amount: D(500), type: 'ADD' }]);
      const opts = { held, stood: held, heldTypes };
      expect(flip([{ ...other(), type: 'ADD' }], added, opts)).toEqual([]);
      expect(flip([{ ...other(), type: 'DEDUCT' }], added, opts).map((r) => r.code)).toEqual([
        'SALE_BILL_CHARGE_ROW_WRONG',
      ]);
      // Lowered and flipped: still refused.
      expect(flip([{ ...other(), amount: D(1), type: 'DEDUCT' }], added, opts)).toHaveLength(1);
    });

    it('an old bill keeps the type it held though the order row says otherwise now, or is gone', () => {
      const held = heldCarryOf([{ srcCdId: SRC, amount: D(500) }]);
      const heldTypes = heldTypesOf([{ srcCdId: SRC, amount: D(-500), type: 'DEDUCT' }]);
      const opts = { held, heldTypes };
      expect(flip([{ ...other(), type: 'DEDUCT' }], added, opts)).toEqual([]);
      expect(flip([{ ...other(), type: 'DEDUCT' }], null, opts)).toEqual([]);
      expect(flip([{ ...other(), type: 'ADD' }], added, opts)).toHaveLength(1);
    });

    it('heldTypesOf: the type of the first row with an amount, DEDUCT or else ADD', () => {
      const types = heldTypesOf([
        { srcCdId: SRC, amount: 0, type: 'DEDUCT' },
        { srcCdId: SRC, amount: 5, type: null },
        { srcCdId: 'x', amount: 5, type: 'deduct ' },
        { srcCdId: null, amount: 5, type: 'DEDUCT' },
      ]);
      expect([...types.entries()]).toEqual([
        [SRC, 'ADD'],
        ['x', 'DEDUCT'],
      ]);
    });
  });

  describe('a source the bill itself held before', () => {
    const dropped = source({ live: false });
    it('is not judged again while the bill takes no more of it', () => {
      const held = heldCarryOf([{ srcCdId: SRC, amount: D(-50) }]);
      expect(judge([row()], dropped, held)).toEqual([]);
      expect(judge([row({ amount: D(10) })], dropped, held)).toEqual([]);
      expect(judge([row()], source({ docId: OTHER_ORDER }), held)).toEqual([]);
      // Two rows of it: their sum counts.
      expect(judge([row({ amount: D(20) }), row({ amount: D(30) })], dropped, held)).toEqual([]);
    });

    it('is judged when the taken amount would rise', () => {
      const held = heldCarryOf([{ srcCdId: SRC, amount: D(50) }]);
      expect(judge([row({ amount: D('50.01') })], dropped, held)).toHaveLength(1);
      expect(judge([row({ amount: D(30) }), row({ amount: D(30) })], dropped, held)).toHaveLength(
        1,
      );
      // Raised on a source that is still good: allowed here (the over-carry test judges size).
      expect(judge([row({ amount: D(80) })], source(), held)).toEqual([]);
    });

    it('a carried freight / loading / unloading row may be kept or lowered at a save, not raised', () => {
      const stood = heldCarryOf([{ srcCdId: SRC, amount: D(300) }]);
      const at = (amount: number, role: string, src = source()) =>
        carriedRowRefusals({
          rows: [row({ amount: D(amount), role, name: 'Freight Charges' })],
          sources: new Map([[SRC, src]]),
          orderIds: new Set([ORDER]),
          held: stood,
          stood,
        });
      for (const role of ['FREIGHT', 'LOADING', 'UNLOADING']) {
        expect(at(300, role)).toEqual([]);
        expect(at(60, role)).toEqual([]);
        const [refusal, ...more] = at(400, role);
        expect(more).toEqual([]);
        expect(refusal).toMatchObject({
          code: 'SALES_CHARGE_OVER_CARRY',
          field: 'charges',
          params: { charge: 'Freight Charges' },
        });
        expect(refusal.message).toMatch(/not raised \(400\.00, it was 300\.00\)/);
        // Whether or not the order still has the row.
        expect(at(400, role, source({ live: false }))[0].code).toBe('SALES_CHARGE_OVER_CARRY');
      }
      // Any other charge may rise on a good source: the post's over-carry test judges its size.
      expect(at(400, 'CASH_DISC')).toEqual([]);
      expect(at(400, '')).toEqual([]);
      // The post (no `stood`) does not judge it again: the save has.
      expect(
        carriedRowRefusals({
          rows: [row({ amount: D(400), role: 'FREIGHT' })],
          sources: new Map([[SRC, source()]]),
          orderIds: new Set([ORDER]),
        }),
      ).toEqual([]);
    });

    it('heldCarryOf adds magnitudes and skips rows without a source or an amount', () => {
      const held = heldCarryOf([
        { srcCdId: SRC, amount: D(-20) },
        { srcCdId: SRC, amount: '30' },
        { srcCdId: null, amount: 5 },
        { srcCdId: 'x', amount: 0 },
      ]);
      expect([...held.entries()].map(([k, v]) => [k, v.toFixed(2)])).toEqual([[SRC, '50.00']]);
    });
  });
});

/** A client that answers each statement by the first text it holds, and keeps what it ran. */
function clientOf(routes: Array<[string, unknown[]]>) {
  const ran: string[] = [];
  const $queryRaw = jest.fn((strings: TemplateStringsArray) => {
    const sql = strings.join('?').replace(/\s+/g, ' ');
    ran.push(sql);
    const hit = routes.find(([text]) => sql.includes(text));
    if (!hit) {
      throw new Error(`unrouted SQL: ${sql}`);
    }
    return Promise.resolve(hit[1]);
  });
  return { client: { $queryRaw } as never, ran };
}

describe('billCarriedRowRefusals', () => {
  const billRow = { cd_src_cd_id: SRC, cd_chg_id: DISC, cd_chg_name: 'Cash Discount' };
  const srcRow = {
    cd_id: SRC,
    cd_doc_type: 'ORDER',
    cd_doc_id: ORDER,
    cd_chg_id: DISC,
    carry_source_live: true,
  };
  const sources = { srcDocType: 'SALES_ORDER', srcDocId: ORDER, lines: [] };

  it('reads nothing more for a bill that carries nothing', async () => {
    const { client, ran } = clientOf([["c.cd_doc_type = 'INVOICE'", []]]);
    await expect(billCarriedRowRefusals(client, 'bill', sources)).resolves.toEqual([]);
    expect(ran).toHaveLength(1);
    // A 0.00 row is no carry either.
    const zero = clientOf([["c.cd_doc_type = 'INVOICE'", [{ ...billRow, cd_amount: D(0) }]]]);
    await expect(billCarriedRowRefusals(zero.client, 'bill', sources)).resolves.toEqual([]);
    expect(zero.ran).toHaveLength(1);
  });

  it('a save reads the source rows without a lock', async () => {
    const { client, ran } = clientOf([
      ["c.cd_doc_type = 'INVOICE'", [{ ...billRow, cd_amount: D(-50) }]],
      ['carry_source_live', [srcRow]],
    ]);
    await expect(billCarriedRowRefusals(client, 'bill', sources)).resolves.toEqual([]);
    expect(ran.some((sql) => sql.includes('FOR NO KEY UPDATE'))).toBe(false);
  });

  it('post / amend lock the source rows in cd_id order BEFORE reading them', async () => {
    const { client, ran } = clientOf([
      ["c.cd_doc_type = 'INVOICE'", [{ ...billRow, cd_amount: D(50) }]],
      ['FOR NO KEY UPDATE', []],
      ['carry_source_live', [{ ...srcRow, carry_source_live: false }]],
    ]);
    const refusals = await billCarriedRowRefusals(client, 'bill', sources, { lock: true });
    expect(refusals.map((r) => r.code)).toEqual(['SALE_BILL_CHARGE_ORDER_DROPPED']);
    const lockAt = ran.findIndex((sql) => sql.includes('ORDER BY cd_id FOR NO KEY UPDATE'));
    const readAt = ran.findIndex((sql) => sql.includes('carry_source_live'));
    expect(lockAt).toBeGreaterThan(-1);
    expect(readAt).toBeGreaterThan(lockAt);
    // The bill as it was POSTED held the row: its amend takes it again.
    const held = heldCarryOf([{ srcCdId: SRC, amount: D(50) }]);
    await expect(
      billCarriedRowRefusals(client, 'bill', sources, { lock: true, held }),
    ).resolves.toEqual([]);
  });

  it('the order may be on the bill through an order line or a challan', async () => {
    const soi = '00000000-0000-4000-8000-0000000000b1';
    const sdi = '00000000-0000-4000-8000-0000000000d1';
    const { client } = clientOf([
      ['FROM sales.sale_order_item i', [{ soi_order_id: ORDER }]],
      ['FROM sales.sale_dc_item d', [{ line_so_id: OTHER_ORDER, soi_id: null, head_so_id: null }]],
    ]);
    const ids = await readBillOrderIds(client, {
      srcDocType: null,
      srcDocId: null,
      lines: [
        { srcDocType: 'SALES_ORDER', srcDocId: null, srcItemId: soi },
        { srcDocType: 'DELIVERY_CHALLAN', srcDocId: null, srcItemId: sdi },
      ],
    });
    expect([...ids].sort()).toEqual([ORDER, OTHER_ORDER]);
  });
});
