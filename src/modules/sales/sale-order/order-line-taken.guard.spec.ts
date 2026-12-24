import { Prisma } from '@prisma/client';
import { billedByOrderLine, orderLineOf, orderLineStandings } from './order-line-source';
import { keepTakenOrderLines } from './order-line-taken.guard';

/**
 * Fault 7 (23-12-2026): the order save dropped a billed line, and the posted bill could then be
 * neither amended nor cancelled.
 */
const D = (v: number | string) => new Prisma.Decimal(v);
const ORDER = { soId: 'order', soAccYear: '2026-2027' };
const row = (id: string, lineNo: number, over: object = {}) => ({
  soiId: id,
  soiLineNo: lineNo,
  soiItemId: 'rice',
  soiItemUnitId: 'bag',
  soiIsFree: false,
  soiIsDeleted: false,
  soiOrderQty: D(10),
  soiNetQty: D(10),
  soiCaseQty: D(0),
  soiLengthQty: D(0),
  soiDeliveredQty: D(0),
  ...over,
});
const bill = (soiId: string | null, lineNo: number, qty: number) => ({
  sbiSrcItemId: soiId,
  sbiSrcDocId: 'order',
  sbiSrcDocLineNo: lineNo,
  sbiNetQty: D(qty),
  sbiNetAmt: D(qty * 100),
});
interface Sent {
  soiId?: string;
  soiNetQty?: unknown;
}
/** The desktop's line: no soiId. */
const sent = (over: object = {}): Sent => ({
  ...{ soiItemId: 'rice', soiItemUnitId: 'bag', soiIsFree: false, soiOrderQty: 10 },
  soiNetQty: 10,
  ...over,
});
const txOf = (rows: object[], bills: object[] = [], challans: object[] = []) => ({
  saleOrderItem: { findMany: jest.fn(async () => rows) },
  saleBillItem: { findMany: jest.fn(async () => bills) },
  $queryRaw: jest.fn(async () => challans),
});
const keep = (tx: object, items: object[] | undefined) =>
  keepTakenOrderLines(tx as never, ORDER, items as never);
const refused = (line: number, qty: number) => ({
  status: 409,
  response: {
    errors: [
      {
        code: 'SALES_ORDER_LINE_DELIVERED',
        field: `items.${line}`,
        message: `Line ${line} has ${qty} delivered and cannot be removed, re-itemed or reduced below that`,
      },
    ],
  },
});

describe('keepTakenOrderLines — a line bills or challans took from', () => {
  // Billed by a document only: the stored delivered figure says 0.
  const billed = () => txOf([row('l1', 1)], [bill('l1', 1, 5)]);

  it.each([
    ['removed', []],
    ['given another item', [sent({ soiId: 'l1', soiItemId: 'oil' })]],
    ['replaced by a line of another item, without ids', [sent({ soiItemId: 'oil' })]],
    ['given another unit', [sent({ soiId: 'l1', soiItemUnitId: 'kg' })]],
    ['lowered below what was billed', [sent({ soiId: 'l1', soiOrderQty: 4, soiNetQty: 4 })]],
    ['lowered below it, without ids', [sent({ soiOrderQty: 4, soiNetQty: 4 })]],
  ])('refuses it %s, with the code the amend has', async (_how, items) => {
    await expect(keep(billed(), items)).rejects.toMatchObject(refused(1, 5));
  });

  it.each([
    ['a billed line', 'l1'],
    ['a line nothing was taken from', 'l2'],
  ])('refuses %s named by two rows, before anything is read', async (_which, id) => {
    const tx = txOf([row('l1', 1), row('l2', 2)], [bill('l1', 1, 5)]);
    const items = [sent({ soiId: 'l1' }), sent({ soiId: 'l2' }), sent({ soiId: id })];
    await expect(keep(tx, items)).rejects.toMatchObject({
      status: 409,
      response: { errors: [{ code: 'SALES_LINE_NO_DUPLICATE', field: 'items.2.soiId' }] },
    });
    expect(tx.saleOrderItem.findMany).not.toHaveBeenCalled();
  });

  it('takes any number of rows without an id', async () => {
    const items = [sent({ soiId: 'l1' }), sent({ soiId: '' }), sent({ soiId: '' }), sent()];
    await expect(keep(billed(), items)).resolves.toBeUndefined();
  });

  it('lets it be lowered to what was billed', async () => {
    const items = [sent({ soiId: 'l1', soiOrderQty: 5, soiNetQty: 5 })];
    await expect(keep(billed(), items)).resolves.toBeUndefined();
  });

  it('counts an OPEN challan, net of its returns', async () => {
    const drawn = (returned: number) =>
      txOf(
        [row('l1', 1)],
        [],
        [{ soi_id: 'l1', dc_qty: D(3), returned_qty: D(returned), dc_billed_amt: null }],
      );
    await expect(keep(drawn(0), [])).rejects.toMatchObject(refused(1, 3));
    await expect(keep(drawn(1), [sent({ soiItemId: 'oil' })])).rejects.toMatchObject(refused(1, 2));
    // All of it came back: nothing is taken any more.
    await expect(keep(drawn(3), [])).resolves.toBeUndefined();
    // The stored figure holds the line too.
    const stored = txOf([row('l1', 1, { soiDeliveredQty: D(3) })]);
    await expect(keep(stored, [])).rejects.toMatchObject(refused(1, 3));
  });

  it('gives the desktop’s line, sent without its id, the id: it stays the same line', async () => {
    const items: Sent[] = [sent()];
    await keep(billed(), items);
    expect(items[0].soiId).toBe('l1');
  });

  it('finds it when a line above was taken off and the rows were numbered afresh', async () => {
    const rows = [row('l1', 1, { soiItemId: 'oil' }), row('l2', 2)];
    const items: Sent[] = [sent({ soiLineNo: 1 })];
    await keep(txOf(rows, [bill('l2', 2, 5)]), items);
    expect(items[0].soiId).toBe('l2');
  });

  it('two alike lines: each taken line gets its own row, by number first', async () => {
    const rows = [row('l1', 1), row('l2', 2)];
    const items: Sent[] = [sent({ soiLineNo: 1 }), sent({ soiLineNo: 2 })];
    await keep(txOf(rows, [bill('l2', 2, 5), bill('l1', 1, 2)]), items);
    expect(items.map((i) => i.soiId)).toEqual(['l1', 'l2']);
  });

  it('a line delivered MORE than ordered may stand, and keeps its larger net quantity', async () => {
    const over = row('l1', 1, { soiNetQty: D(12), soiDeliveredQty: D(12) });
    const items: Sent[] = [sent()];
    await keep(txOf([over], [bill('l1', 1, 12)]), items);
    expect(items[0]).toMatchObject({ soiId: 'l1', soiNetQty: '12.000' });
    const less = [sent({ soiOrderQty: 9, soiNetQty: 9 })];
    await expect(keep(txOf([over], [bill('l1', 1, 12)]), less)).rejects.toMatchObject(
      refused(1, 12),
    );
  });

  it('a line nothing was taken from is dropped or replaced as before, and gets no id', async () => {
    const items: Sent[] = [sent()];
    await keep(txOf([row('l1', 1)]), items);
    expect(items[0].soiId).toBeUndefined();
    await expect(keep(txOf([row('l1', 1)]), [])).resolves.toBeUndefined();
  });

  it('reads no document when every line is sent back with its id, not lowered', async () => {
    const tx = billed();
    await keep(tx, [sent({ soiId: 'l1', soiOrderQty: 12, soiNetQty: 12 })]);
    expect(tx.saleBillItem.findMany).not.toHaveBeenCalled();
    await keep(tx, undefined);
    expect(tx.saleOrderItem.findMany).toHaveBeenCalledTimes(1);
  });
});

describe('several lines of one item and unit, sent without ids (live run 23-12-2026)', () => {
  /** [quantity, rate, billed, more] of each stored line. */
  type Line = [number, number, number, object?];
  const world = (stored: Line[]) =>
    txOf(
      stored.map(([qty, rate, , more], i) =>
        row(`l${i + 1}`, i + 1, {
          soiOrderQty: D(qty),
          soiNetQty: D(qty),
          soiRate: D(rate),
          ...more,
        }),
      ),
      stored.flatMap(([, , billed], i) => (billed ? [bill(`l${i + 1}`, i + 1, billed)] : [])),
    );
  /** The rows sent, numbered afresh; the answer is the id each got. */
  const save = async (stored: Line[], sentRows: [number, number, object?][]) => {
    const items = sentRows.map(([qty, rate, more], i) =>
      sent({ soiLineNo: i + 1, soiOrderQty: qty, soiNetQty: qty, soiRate: rate, ...more }),
    );
    await keep(world(stored), items);
    return items.map((i) => i.soiId ?? null);
  };

  it('an unbilled line above two billed ones is taken off (was 409)', async () => {
    const stored: Line[] = [
      [3, 80, 0],
      [10, 100, 8],
      [5, 90, 1],
    ];
    await expect(
      save(stored, [
        [10, 100],
        [5, 90],
      ]),
    ).resolves.toEqual(['l2', 'l3']);
  });

  it('a line of ANOTHER item above them is taken off (was 409)', async () => {
    const stored: Line[] = [
      [3, 80, 0, { soiItemId: 'oil' }],
      [10, 100, 8],
      [5, 90, 1],
    ];
    await expect(
      save(stored, [
        [10, 100],
        [5, 90],
      ]),
    ).resolves.toEqual(['l2', 'l3']);
  });

  it('two billed lines change places (was 409)', async () => {
    const stored: Line[] = [
      [10, 100, 8],
      [5, 90, 1],
    ];
    await expect(
      save(stored, [
        [5, 90],
        [10, 100],
      ]),
    ).resolves.toEqual(['l2', 'l1']);
  });

  it('each keeps its own delivered when either row would do (was swapped)', async () => {
    const removed: Line[] = [
      [3, 80, 0],
      [10, 100, 2],
      [12, 90, 4],
    ];
    await expect(
      save(removed, [
        [10, 100],
        [12, 90],
      ]),
    ).resolves.toEqual(['l2', 'l3']);
    const swapped: Line[] = [
      [10, 100, 3],
      [6, 90, 2],
    ];
    await expect(
      save(swapped, [
        [6, 90],
        [10, 100],
      ]),
    ).resolves.toEqual(['l2', 'l1']);
  });

  it('three lines: all moved, one untaken and unchanged is not taken for a billed one', async () => {
    const stored: Line[] = [
      [10, 100, 4],
      [8, 100, 0],
      [6, 100, 5],
    ];
    await expect(
      save(stored, [
        [6, 100],
        [10, 100],
        [8, 100],
      ]),
    ).resolves.toEqual(['l3', 'l1', null]);
    // The billed one was raised, the untaken one is as it was.
    await expect(
      save(
        [
          [8, 100, 0],
          [10, 100, 4],
        ],
        [
          [8, 100],
          [15, 100],
        ],
      ),
    ).resolves.toEqual([null, 'l2']);
  });

  it('moved and edited in one save: nearest quantity, rate, discount; else in order', async () => {
    const stored: Line[] = [
      [3, 80, 0],
      [10, 100, 2],
      [12, 100, 4],
    ];
    await expect(
      save(stored, [
        [11, 100],
        [13, 100],
      ]),
    ).resolves.toEqual(['l2', 'l3']);
    const discounts: Line[] = [
      [10, 100, 2, { soiItemDiscPerc: D(5) }],
      [10, 100, 3, { soiItemDiscPerc: D(0) }],
    ];
    await expect(
      save(discounts, [
        [10, 100, { soiItemDiscPerc: 0 }],
        [10, 100, { soiItemDiscPerc: 5 }],
      ]),
    ).resolves.toEqual(['l2', 'l1']);
  });

  it('equal lines go by their number', async () => {
    const stored: Line[] = [
      [10, 100, 0],
      [10, 100, 4],
      [10, 100, 2],
    ];
    const same: [number, number][] = [
      [10, 100],
      [10, 100],
      [10, 100],
    ];
    await expect(save(stored, same)).resolves.toEqual([null, 'l2', 'l3']);
  });

  it('one line split in two: one row keeps what was billed, if one can hold it', async () => {
    await expect(
      save(
        [[10, 100, 4]],
        [
          [4, 100],
          [6, 100],
        ],
      ),
    ).resolves.toEqual([null, 'l1']);
    await expect(
      save(
        [[10, 100, 8]],
        [
          [2, 100],
          [8, 100],
        ],
      ),
    ).resolves.toEqual([null, 'l1']);
    await expect(
      save(
        [[10, 100, 8]],
        [
          [5, 100],
          [5, 100],
        ],
      ),
    ).rejects.toMatchObject(refused(1, 8));
  });

  it('two lines merged into one: allowed when one was billed, refused when both were', async () => {
    const one: Line[] = [
      [10, 100, 0],
      [5, 90, 4],
    ];
    await expect(save(one, [[15, 100]])).resolves.toEqual(['l2']);
    const both: Line[] = [
      [10, 100, 2],
      [5, 90, 4],
    ];
    await expect(save(both, [[15, 100]])).rejects.toMatchObject({ status: 409 });
  });

  it('a free and a paid line of one item are never each other', async () => {
    const free = { soiIsFree: true };
    const stored: Line[] = [
      [10, 0, 2, free],
      [10, 100, 3],
    ];
    await expect(
      save(stored, [
        [10, 100],
        [10, 0, free],
      ]),
    ).resolves.toEqual(['l2', 'l1']);
    await expect(
      save(stored, [
        [10, 100],
        [10, 100],
      ]),
    ).rejects.toMatchObject(refused(1, 2));
  });

  it('a row with its id is settled first; the rest are matched among themselves', async () => {
    const stored: Line[] = [
      [10, 100, 2],
      [10, 100, 3],
    ];
    await expect(
      save(stored, [
        [10, 100, { soiId: 'l2' }],
        [10, 100],
      ]),
    ).resolves.toEqual(['l2', 'l1']);
  });

  it('refuses only when NO pairing is allowed, and never gives one row to two lines', async () => {
    let seed = 7;
    const pick = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    let saved = 0;
    let stopped = 0;
    for (let round = 0; round < 400; round++) {
      const stored = Array.from({ length: 1 + pick(4) }, (): Line => {
        const qty = 1 + pick(12);
        return [qty, 80 + 10 * pick(2), pick(qty + 1)];
      });
      const sentRows = Array.from({ length: 1 + pick(4) }, (): [number, number] => [
        1 + pick(12),
        80 + 10 * pick(2),
      ]);
      // By hand: can every billed line have a row of its own that holds what was billed?
      const need = stored.map((l) => l[2]).filter((q) => q > 0);
      const room = sentRows.map((r) => r[0]).sort((a, b) => b - a);
      const can = need.sort((a, b) => b - a).every((q, i) => (room[i] ?? 0) >= q);
      const got = await save(stored, sentRows).catch(() => null);
      expect(got !== null).toBe(can);
      if (got) {
        saved++;
        const ids = got.filter((id) => id !== null);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids).toHaveLength(need.length);
        ids.forEach((id) => {
          const line = stored[Number(id!.slice(1)) - 1];
          expect(sentRows[got.indexOf(id)][0]).toBeGreaterThanOrEqual(line[2]);
        });
      } else {
        stopped++;
      }
    }
    expect(Math.min(saved, stopped)).toBeGreaterThan(50);
  });
});

describe('orderLineOf / billedByOrderLine — which line a bill line stands on', () => {
  const gone = row('old', 1, { soiIsDeleted: true });
  const at = { soiId: 'old', docId: 'order', lineNo: 1 };

  it('the id first: the number may be another line’s by now', () => {
    const lines = [row('other', 1, { soiItemId: 'oil' }), row('l2', 2)];
    expect(orderLineOf(lines, { soiId: 'l2', docId: 'order', lineNo: 1 })?.soiId).toBe('l2');
    expect(orderLineOf(lines, { docId: 'l2', lineNo: null })?.soiId).toBe('l2');
    expect(orderLineOf(lines, { docId: 'order', lineNo: 1 })?.soiId).toBe('other');
    expect(orderLineOf(lines, { docId: 'order', lineNo: 7 })).toBeNull();
    expect(orderLineOf(lines, { docId: 'order' })).toBeNull();
  });

  it('a deleted line keyed again is the new line; else the deleted line itself', () => {
    expect(orderLineOf([gone, row('new', 1)], at)?.soiId).toBe('new');
    expect(orderLineOf([gone, row('new', 1, { soiItemId: 'oil' })], at)?.soiId).toBe('old');
    expect(orderLineOf([gone], at)?.soiId).toBe('old');
  });

  it('sums the bills per order line', () => {
    const lines = [gone, row('l1', 1, { soiItemId: 'oil' }), row('l2', 2)];
    const sums = billedByOrderLine(
      [bill('old', 1, 5), bill('l2', 1, 2), bill(null, 2, 1), bill(null, 9, 4)],
      lines,
    );
    expect([...sums].map(([id, s]) => [id, s.qty.toNumber(), s.amt.toNumber()])).toEqual([
      ['old', 5, 500],
      ['l2', 3, 300],
    ]);
  });

  it('orderLineStandings: the line it stands as, or dropped', async () => {
    const base = { soi_order_id: 'order', soi_line_no: 1, soi_item_id: 'rice' };
    const db = {
      $queryRaw: jest.fn(async () => [
        { ...base, soi_id: 'a', soi_stands_as: 'a' },
        { ...base, soi_id: 'b', soi_stands_as: 'n' },
        { ...base, soi_id: 'c', soi_stands_as: null },
      ]),
    };
    const out = await orderLineStandings(db as never, ['a', 'b', 'c', null]);
    expect([...out.values()].map((s) => [s.soiId, s.dropped])).toEqual([
      ['a', false],
      ['n', false],
      ['c', true],
    ]);
    await orderLineStandings(db as never, [null, undefined]);
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
  });
});
