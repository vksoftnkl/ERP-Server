import {
  billLineNotForSaleRefusals,
  lotPricedLines,
  newSaleLines,
  notForSaleRefusals,
  priorLinesOf,
  storedBillLines,
  type BillMinPriceLine,
  type BillSaleItemFact,
  type BillSaleItemReader,
} from './bill-line-sale-item.rule';

jest.mock('../../Inventory/items-price-master/sale-line-price', () => ({
  resolveSaleLinePrice: jest.fn(),
}));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const shared = jest.requireMock<{ resolveSaleLinePrice: jest.Mock }>(
  '../../Inventory/items-price-master/sale-line-price',
);

/**
 * Sales Bill R2 review m7 (a not-for-sale item is refused) and m2 (a lot-priced line has no
 * minimum: the guard re-asks the shared resolver).
 */
const OREO: BillSaleItemFact = {
  itemId: 'i-oreo',
  itemNameEn: 'Oreo biscuit',
  itemAllowSales: false,
};
const RICE: BillSaleItemFact = { itemId: 'i-rice', itemNameEn: 'Rice', itemAllowSales: true };
const items = new Map([OREO, RICE].map((i) => [i.itemId, i]));

describe('notForSaleRefusals', () => {
  it('passes an item for sale, a line with no item and an unknown item', () => {
    expect(
      notForSaleRefusals(
        [
          { lineNo: 1, itemId: 'i-rice' },
          { lineNo: 2, itemId: null },
          { lineNo: 3, itemId: undefined },
          { lineNo: 4, itemId: 'i-gone' },
        ],
        items,
      ),
    ).toEqual([]);
  });

  it('refuses a not-for-sale item: code, field, line, params, message', () => {
    expect(
      notForSaleRefusals(
        [
          { lineNo: 1, itemId: 'i-rice' },
          { lineNo: 2, itemId: 'i-oreo' },
        ],
        items,
      ),
    ).toEqual([
      {
        code: 'SALE_BILL_ITEM_NOT_FOR_SALE',
        field: 'sbiItemId',
        line: 2,
        params: { item: 'Oreo biscuit' },
        message: 'Line 2: Oreo biscuit is not for sale.',
      },
    ]);
  });

  it('one entry per line: a line split over lots is refused once', () => {
    const r = notForSaleRefusals(
      [
        { lineNo: 3, itemId: 'i-oreo' },
        { lineNo: 3, itemId: 'i-oreo' },
        { lineNo: 5, itemId: 'i-oreo' },
      ],
      items,
    );
    expect(r.map((x) => x.line)).toEqual([3, 5]);
  });
});

describe('newSaleLines (owner 19-12: new lines only)', () => {
  const prior = [
    { sbiId: 'L1', itemId: 'i-oreo' },
    { sbiId: 'L2', itemId: 'i-rice' },
  ];

  it('a new bill: every line is new but those carried from an order / challan', () => {
    const lines = [
      { lineNo: 1, itemId: 'i-oreo' },
      { lineNo: 2, itemId: 'i-oreo', srcDocType: 'DELIVERY_CHALLAN', srcItemId: 'sdi-1' },
      { lineNo: 3, itemId: 'i-oreo', srcDocType: 'SALES_ORDER', srcItemId: 'soi-1' },
      // a quotation line, or a source kind with no line link, is not carried
      { lineNo: 4, itemId: 'i-oreo', srcDocType: 'QUOTATION', srcItemId: 'sqi-1' },
      { lineNo: 5, itemId: 'i-oreo', srcDocType: 'SALES_ORDER', srcItemId: null },
    ];
    expect(newSaleLines(lines, []).map((l) => l.lineNo)).toEqual([1, 4, 5]);
  });

  it('R2 re-review MAJOR 1 (owner 19-12): a free line a scheme gave is not judged; a plain free line is', () => {
    const lines = [
      { lineNo: 1, itemId: 'i-mug', isFree: true, schemeId: 'prm-1' },
      // free with no scheme (typed free by hand), or a scheme's priced line: judged
      { lineNo: 2, itemId: 'i-mug', isFree: true, schemeId: null },
      { lineNo: 3, itemId: 'i-mug', isFree: false, schemeId: 'prm-1' },
      { lineNo: 4, itemId: 'i-mug', isFree: true, schemeId: '' },
    ];
    expect(newSaleLines(lines, []).map((l) => l.lineNo)).toEqual([2, 3, 4]);
  });

  it('a line naming a stored line is new only when its item changed', () => {
    expect(
      newSaleLines(
        [
          { lineNo: 1, itemId: 'i-oreo', sbiId: 'L1' },
          { lineNo: 2, itemId: 'i-oreo', sbiId: 'L2' },
        ],
        prior,
      ).map((l) => l.lineNo),
    ).toEqual([2]);
  });

  it('a line naming no stored line (the Qt bill) is matched by item', () => {
    expect(
      newSaleLines(
        [
          { lineNo: 1, itemId: 'i-oreo' },
          { lineNo: 2, itemId: 'i-tea', sbiId: 'NEW-ROW' },
        ],
        prior,
      ).map((l) => l.lineNo),
    ).toEqual([2]);
  });

  it('priorLinesOf maps stored rows', () => {
    expect(priorLinesOf([{ sbiId: 'L1', sbiItemId: 'i-oreo' }])).toEqual([
      { sbiId: 'L1', itemId: 'i-oreo' },
    ]);
  });

  it('storedBillLines reads the live lines of a saved bill; none for a new one', async () => {
    const client = {
      saleBillItem: { findMany: jest.fn(async () => [{ sbiId: 'L1', sbiItemId: 'i-oreo' }]) },
    };
    await expect(storedBillLines(client as never, null, '2026-2027')).resolves.toEqual([]);
    expect(client.saleBillItem.findMany).not.toHaveBeenCalled();
    await expect(storedBillLines(client as never, 'sb-1', '2026-2027')).resolves.toEqual([
      { sbiId: 'L1', itemId: 'i-oreo' },
    ]);
    expect(client.saleBillItem.findMany).toHaveBeenCalledWith({
      where: { sbiBillId: 'sb-1', sbiAccYear: '2026-2027', sbiIsDeleted: false },
      select: { sbiId: true, sbiItemId: true },
    });
  });
});

describe('billLineNotForSaleRefusals (reads)', () => {
  const reader = (rows: BillSaleItemFact[]) => {
    const client = { itemMaster: { findMany: jest.fn(async () => rows) } };
    return client as unknown as BillSaleItemReader & typeof client;
  };

  it('reads nothing for lines with no item', async () => {
    const c = reader([]);
    await expect(billLineNotForSaleRefusals(c, [{ lineNo: 1, itemId: null }])).resolves.toEqual([]);
    expect(c.itemMaster.findMany).not.toHaveBeenCalled();
  });

  it('reads only the not-for-sale items among the lines, once', async () => {
    const c = reader([]);
    await expect(
      billLineNotForSaleRefusals(c, [
        { lineNo: 1, itemId: 'i-rice' },
        { lineNo: 2, itemId: 'i-rice' },
      ]),
    ).resolves.toEqual([]);
    expect(c.itemMaster.findMany).toHaveBeenCalledTimes(1);
    expect(c.itemMaster.findMany).toHaveBeenCalledWith({
      where: { itemId: { in: ['i-rice'] }, itemAllowSales: false },
      select: { itemId: true, itemNameEn: true, itemAllowSales: true },
    });
  });

  it('a line already on the stored bill with the same item is not judged (no read at all)', async () => {
    const c = reader([OREO]);
    await expect(
      billLineNotForSaleRefusals(
        c,
        [{ lineNo: 1, itemId: 'i-oreo' }],
        [{ sbiId: 'L1', itemId: 'i-oreo' }],
      ),
    ).resolves.toEqual([]);
    expect(c.itemMaster.findMany).not.toHaveBeenCalled();
  });

  it('an amend keeping the old line but adding a new not-for-sale line refuses the new one only', async () => {
    const c = reader([OREO]);
    const r = await billLineNotForSaleRefusals(
      c,
      [
        { lineNo: 1, itemId: 'i-rice', sbiId: 'L1' },
        { lineNo: 2, itemId: 'i-oreo' },
      ],
      [{ sbiId: 'L1', itemId: 'i-rice' }],
    );
    expect(r.map((x) => x.line)).toEqual([2]);
    expect(c.itemMaster.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { itemId: { in: ['i-oreo'] }, itemAllowSales: false } }),
    );
  });

  it('R2 re-review MAJOR 1: a scheme free line of a not-for-sale item is accepted, with no read', async () => {
    const c = reader([OREO]);
    await expect(
      billLineNotForSaleRefusals(c, [
        { lineNo: 1, itemId: 'i-oreo', isFree: true, schemeId: 'prm-1' },
      ]),
    ).resolves.toEqual([]);
    expect(c.itemMaster.findMany).not.toHaveBeenCalled();
    // the same item sold on its own on that bill is still refused
    const r = await billLineNotForSaleRefusals(c, [
      { lineNo: 1, itemId: 'i-oreo', isFree: true, schemeId: 'prm-1' },
      { lineNo: 2, itemId: 'i-oreo' },
    ]);
    expect(r.map((x) => x.line)).toEqual([2]);
  });

  it('refuses the lines of the item it found', async () => {
    const c = reader([OREO]);
    const r = await billLineNotForSaleRefusals(c, [
      { lineNo: 1, itemId: 'i-rice' },
      { lineNo: 2, itemId: 'i-oreo' },
    ]);
    expect(r).toEqual([
      expect.objectContaining({ code: 'SALE_BILL_ITEM_NOT_FOR_SALE', line: 2, field: 'sbiItemId' }),
    ]);
  });
});

describe('lotPricedLines (R2 review m2)', () => {
  const header = { companyId: 'co', branchId: 'br', custId: 'cus', billDate: '2026-12-19' };
  const line = (o: Partial<BillMinPriceLine> = {}): BillMinPriceLine => ({
    lineNo: 1,
    itemId: 'i-saree',
    itemUnitId: 'u-pcs',
    lotId: 'lot-550-450',
    priceLevel: 1,
    ...o,
  });

  beforeEach(() => shared.resolveSaleLinePrice.mockReset());

  it('a line whose price is its lot own (priceFromLot) is returned; the resolver is asked as the lock asks', async () => {
    shared.resolveSaleLinePrice.mockResolvedValue({ ok: true, priceFromLot: true });
    const l = line({ priceLevel: 2 });
    const out = await lotPricedLines({} as never, header, [l]);
    expect([...out]).toEqual([l]);
    expect(shared.resolveSaleLinePrice).toHaveBeenCalledWith(
      {},
      {
        itemId: 'i-saree',
        unitId: 'u-pcs',
        companyId: 'co',
        branchId: 'br',
        customerId: 'cus',
        priceLevel: 2,
        docDate: '2026-12-19',
        lotId: 'lot-550-450',
      },
    );
  });

  it('a BUCKET or headline answer, or a miss, keeps the minimum', async () => {
    shared.resolveSaleLinePrice
      .mockResolvedValueOnce({ ok: true, priceFromLot: false })
      .mockResolvedValueOnce({ ok: false, reason: 'LOT_NOT_FOUND' });
    const out = await lotPricedLines({} as never, header, [line(), line({ lineNo: 2 })]);
    expect(out.size).toBe(0);
  });

  it('a line without a lot, or with no level known, is not asked', async () => {
    const out = await lotPricedLines({} as never, header, [
      line({ lotId: null }),
      line({ priceLevel: null }),
      line({ priceLevel: 0 }),
    ]);
    expect(out.size).toBe(0);
    expect(shared.resolveSaleLinePrice).not.toHaveBeenCalled();
  });

  it("a line with no level of its own takes the bill's", async () => {
    shared.resolveSaleLinePrice.mockResolvedValue({ ok: true, priceFromLot: true });
    const out = await lotPricedLines({} as never, { ...header, priceLevel: 3 }, [
      line({ priceLevel: null }),
    ]);
    expect(out.size).toBe(1);
    expect(shared.resolveSaleLinePrice.mock.calls[0][1]).toMatchObject({ priceLevel: 3 });
  });
});
