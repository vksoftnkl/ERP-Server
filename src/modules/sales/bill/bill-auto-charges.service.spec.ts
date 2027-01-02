import { Prisma } from '@prisma/client';
import * as reader from './bill-auto-charges.reader';
import type { StoredBill, StoredLine } from './bill-auto-charges.reader';
import { BillAutoChargesService, dropZeroCharges } from './bill-auto-charges.service';
import type { SaveBillDto } from './dto/save-bill.dto';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const USER = '019c6f6c-be87-7a11-8905-36092c46a104';
const KEYS = { sbId: 'bill', sbAccYear: '2026-2027' };

const storedLine = (over: Partial<StoredLine> = {}): StoredLine => ({
  sbiId: 's1',
  lineNo: 1,
  itemId: 'rice',
  unitId: 'bag',
  qty: D(4),
  hasFreight: true,
  kgPerUnit: D(24),
  freightQty: D('10.8'),
  freightAmt: D('43.2'),
  loadQty: D('4.5'),
  loadAmt: D(18),
  unloadQty: D('2.5'),
  unloadAmt: D(10),
  chrgBeforeTax: D('71.2'),
  srcDocType: null,
  srcDocId: null,
  srcItemId: null,
  ...over,
});
const chargeOf = (role: 'FREIGHT' | 'LOADING' | 'UNLOADING', amount: string) => ({
  cdId: `cd-${role}`,
  chgId: `chg-${role}`,
  role,
  method: 'KG',
  type: 'ADD',
  beforeTax: true,
  taxApl: false,
  taxCode: null,
  amount: D(amount),
  srcCdId: null,
  srcAccYear: null,
  carryBasis: null,
});
/** 4 bags at the kept 24 kg, 0.45 a kg, 4.50 / 2.50 a bag. */
const storedBill = (over: Partial<StoredBill> = {}): StoredBill => ({
  sbId: 'bill',
  accYear: '2026-2027',
  companyId: 'co',
  branchId: 'br',
  status: 'DRAFT',
  custId: 'cust',
  shipAddrId: null,
  on: { FREIGHT: true, LOADING: true, UNLOADING: true },
  header: { FREIGHT: D('43.2'), LOADING: D(18), UNLOADING: D(10) },
  freightCalcType: 'auto',
  loadingCalcType: 'auto',
  stamped: true,
  freightKm: 46,
  freightRatePerKg: D('0.45'),
  srcDocType: null,
  srcDocId: null,
  challanOrderIds: new Set(),
  lines: [storedLine()],
  charges: [chargeOf('FREIGHT', '43.2'), chargeOf('LOADING', '18'), chargeOf('UNLOADING', '10')],
  ...over,
});

describe('BillAutoChargesService', () => {
  let setting: Record<string, string | null>;
  let tx: { $queryRaw: jest.Mock; $executeRaw: jest.Mock; userMaster: { findUnique: jest.Mock } };
  let service: BillAutoChargesService;
  let readBill: jest.SpyInstance;
  let readFacts: jest.SpyInstance;
  let readRates: jest.SpyInstance;

  beforeEach(() => {
    setting = { 'sales.freight_calc_type': 'auto', 'sales.loading_calc_type': null };
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ um_can_view: true }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      // The acting user: no "Allow rate / discount change".
      userMaster: {
        findUnique: jest.fn(async () => ({
          usrId: USER,
          usrEditRate: false,
          usrMaxDiscPerc: null,
        })),
      },
    };
    readBill = jest.spyOn(reader, 'readStoredBill').mockResolvedValue(storedBill());
    readFacts = jest.spyOn(reader, 'readWorkOutFacts').mockResolvedValue({
      km: { ship: null, cust: null, area: 46 },
      items: new Map([['rice', { allowFreight: true, allowLoading: true }]]),
      units: new Map([
        ['bag', { uomWeight: D(25), unitUqc: null, baseUqc: null, toBaseFactor: null }],
      ]),
      prices: new Map(),
      bands: [
        { frId: 'b', companyId: null, branchId: null, fromKm: 41, toKm: 60, ratePerKg: D('0.5') },
      ],
      loadRows: [
        {
          ilcId: 'l',
          companyId: null,
          branchId: null,
          fromKg: D(20),
          toKg: D(40),
          load: D(5),
          unload: D(3),
        },
      ],
    });
    jest
      .spyOn(reader, 'readChargeRoles')
      .mockImplementation(
        async (_c, ids) => new Map(ids.map((id) => [id, id.replace('chg-', '')])),
      );
    readRates = jest.spyOn(reader, 'readOrderLineRates').mockResolvedValue(new Map());
    service = new BillAutoChargesService(
      tx as never,
      { values: jest.fn(async () => setting) } as never,
      { getUserId: () => USER } as never,
    );
  });
  afterEach(() => jest.restoreAllMocks());

  const client = () => tx as unknown as Prisma.TransactionClient;
  const request = (over: Record<string, unknown> = {}) =>
    ({
      sbCompanyId: 'co',
      sbBranchId: 'br',
      sbCustId: 'cust',
      sbHasFreight: true,
      sbHasLoad: true,
      sbHasUnload: true,
      items: [{ key: 'r1', sbiItemId: 'rice', sbiItemUnitId: 'bag', sbiBillQty: '4' }],
      ...over,
    }) as never;

  it('stamps the company settings; none set = item_basis', async () => {
    await expect(service.stampFor('co', 'br')).resolves.toEqual({
      sbFreightCalcType: 'auto',
      sbLoadingCalcType: 'item_basis',
      sbChargesStamped: true,
    });
  });

  describe('answer', () => {
    it('answers exactly the keys of the plan, decimals as strings', async () => {
      setting['sales.loading_calc_type'] = 'auto';

      expect(JSON.parse(JSON.stringify(await service.answer(request())))).toEqual({
        chargesStamped: true,
        freight: {
          calcType: 'auto',
          on: true,
          carried: false,
          km: 46,
          kmFrom: 'AREA',
          ratePerKg: '0.5000',
          rateKept: false,
          band: { frId: 'b', fromKm: 41, toKm: 60 },
          kg: '100.000',
          amount: '50.00',
          orderAmount: '0.00',
          note: null,
        },
        loading: {
          calcType: 'auto',
          on: true,
          carried: false,
          bags: '4.000',
          amount: '20.00',
          orderAmount: '0.00',
        },
        unloading: {
          calcType: 'auto',
          on: true,
          carried: false,
          bags: '4.000',
          amount: '12.00',
          orderAmount: '0.00',
        },
        items: [
          {
            key: 'r1',
            sbiId: null,
            kept: false,
            fromOrder: false,
            kgPerUnit: '25.000000',
            hasFreight: true,
            freightQty: '12.500',
            freightAmt: '50.00',
            loadQty: '5.000',
            loadAmt: '20.00',
            unloadQty: '3.000',
            unloadAmt: '12.00',
            notes: [],
          },
        ],
      });
    });

    it('uses the stored bill’s types and kept rates with sbId', async () => {
      setting['sales.freight_calc_type'] = 'manual';
      const r = await service.answer(
        request({
          sbId: 'bill',
          items: [
            { key: 'r1', sbiId: 's1', sbiItemId: 'rice', sbiItemUnitId: 'bag', sbiBillQty: '5' },
          ],
        }),
      );
      expect(r.freight).toMatchObject({ kmFrom: 'KEPT', ratePerKg: '0.4500', amount: '54.00' });
      expect(r.items[0]).toMatchObject({ kept: true, loadAmt: '22.50' });
    });

    it('takes the qty at 3 places, as the save stores it', async () => {
      const ask = async (sbiBillQty: string) =>
        (
          await service.answer(
            request({
              items: [{ key: 'r1', sbiItemId: 'rice', sbiItemUnitId: 'bag', sbiBillQty }],
            }),
          )
        ).freight;
      // 1.0004 bags = 12.505 as sent (12.51); the save stores 1.000 = 12.50.
      expect(await ask('1.0004')).toMatchObject({ kg: '25.000', amount: '12.50' });
      expect(await ask('1.0005')).toMatchObject({ kg: '25.025', amount: '12.51' });
    });

    it('answers a bill from before R3 as manual and reads no master', async () => {
      readBill.mockResolvedValue(storedBill({ stamped: false }));
      const r = await service.answer(request({ sbId: 'bill' }));
      expect(r).toMatchObject({
        chargesStamped: false,
        freight: { calcType: 'manual', amount: '0.00' },
      });
      expect(readFacts).not.toHaveBeenCalled();
    });

    it('404 for a bill that is not there, 403 without View on Sales Bill', async () => {
      readBill.mockResolvedValue(null);
      await expect(service.answer(request({ sbId: 'x' }))).rejects.toMatchObject({ status: 404 });
      tx.$queryRaw.mockResolvedValue([]);
      await expect(service.answer(request())).rejects.toMatchObject({
        status: 403,
        response: { errors: [{ code: 'SALES_RIGHT_VIEW' }] },
      });
    });
  });

  describe('checkAndKeep', () => {
    it('judges the bill as written against what it kept, and keeps those figures', async () => {
      const kept = await service.checkAndKeep(client(), KEYS, storedBill());

      expect(kept).toMatchObject({ sbFreightKm: 46, sbFreightRatePerKg: D('0.45') });
      expect(kept!.kgByLine.get('s1')?.toString()).toBe('24');
      // Nothing changed: nothing is written again.
      expect(tx.$executeRaw).not.toHaveBeenCalled();
    });

    it('writes the kept figures of a new bill', async () => {
      const line = storedLine({
        kgPerUnit: null,
        freightQty: D('12.5'),
        freightAmt: D(50),
        loadQty: D(5),
        loadAmt: D(20),
        unloadQty: D(3),
        unloadAmt: D(12),
        chrgBeforeTax: D(82),
      });
      readBill.mockResolvedValue(
        storedBill({
          freightKm: null,
          freightRatePerKg: null,
          header: { FREIGHT: D(50), LOADING: D(20), UNLOADING: D(12) },
          lines: [line],
          charges: [
            chargeOf('FREIGHT', '50'),
            chargeOf('LOADING', '20'),
            chargeOf('UNLOADING', '12'),
          ],
        }),
      );

      const kept = await service.checkAndKeep(client(), KEYS, null);

      expect(kept).toMatchObject({ sbFreightKm: 46, sbFreightRatePerKg: D('0.5') });
      expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
      expect(tx.$executeRaw.mock.calls[0].slice(1)).toEqual([46, '0.5000', 'bill', '2026-2027']);
      expect(tx.$executeRaw.mock.calls[1].slice(1)).toEqual([['s1'], ['25.000000'], '2026-2027']);
    });

    it('refuses with 422 and keeps nothing when a figure is not the work-out’s', async () => {
      await expect(service.checkAndKeep(client(), KEYS, null)).rejects.toMatchObject({
        status: 422,
        response: {
          errors: expect.arrayContaining([
            expect.objectContaining({ code: 'SALE_BILL_CHARGE_CHANGED' }),
          ]),
        },
      });
      expect(tx.$executeRaw).not.toHaveBeenCalled();
    });

    it('a ship-to cleared by this save counts as cleared: another party, today’s band', async () => {
      const old = storedBill({ shipAddrId: 'ship' });
      readBill.mockResolvedValue(old);
      await expect(service.checkAndKeep(client(), KEYS, old)).resolves.not.toBeNull();
      await expect(service.checkAndKeep(client(), KEYS, old, null)).rejects.toMatchObject({
        status: 422,
      });
    });

    it('leaves a bill from before R3 alone', async () => {
      readBill.mockResolvedValue(
        storedBill({ stamped: false, header: { FREIGHT: D(9), LOADING: D(9), UNLOADING: D(9) } }),
      );
      await expect(service.checkAndKeep(client(), KEYS, null)).resolves.toBeNull();
      await expect(service.postRefusals(client(), KEYS)).resolves.toEqual([]);
      await expect(service.dryRun(client(), { sbId: 'bill' } as SaveBillDto)).resolves.toEqual([]);
    });

    it('a manual bill reads no master and keeps no kg', async () => {
      readBill.mockResolvedValue(
        storedBill({
          freightCalcType: 'manual',
          loadingCalcType: 'manual',
          freightKm: null,
          freightRatePerKg: null,
          lines: [storedLine({ kgPerUnit: null })],
        }),
      );
      const kept = await service.checkAndKeep(client(), KEYS, null);
      expect(kept!.kgByLine.get('s1')).toBeNull();
      expect(readFacts).not.toHaveBeenCalled();
    });
  });

  it('a bare post judges the draft with its own kept rates', async () => {
    await expect(service.postRefusals(client(), KEYS)).resolves.toEqual([]);
  });

  describe('dryRun', () => {
    const dto = (over: Record<string, unknown> = {}) =>
      ({
        sbId: 'bill',
        sbCompanyId: 'co',
        sbBranchId: 'br',
        items: [{ sbiId: 's1', sbiItemId: 'rice', sbiItemUnitId: 'bag', sbiLineNo: 1 }],
        ...over,
      }) as unknown as SaveBillDto;

    it('takes what the body leaves out from the stored bill', async () => {
      await expect(service.dryRun(client(), dto())).resolves.toEqual([]);
      await expect(
        service.dryRun(
          client(),
          dto({
            charges: [{ cdId: 'cd-FREIGHT' }, { cdId: 'cd-LOADING' }, { cdId: 'cd-UNLOADING' }],
          }),
        ),
      ).resolves.toEqual([]);
    });

    it('lists what the save would refuse', async () => {
      const out = await service.dryRun(
        client(),
        dto({
          items: [
            { sbiId: 's1', sbiItemId: 'rice', sbiItemUnitId: 'bag', sbiBillQty: 5, sbiLineNo: 1 },
          ],
        }),
      );
      expect(out.map((r) => r.field)).toEqual(
        expect.arrayContaining(['sbiFreightAmt', 'sbiLoadAmt', 'cdAmount', 'sbFreightAmt']),
      );
    });
  });

  describe('lines that come from a Sales Order line (owner 23-12, as 3.0)', () => {
    const SOI = 'soi-1';
    const FROM = { srcDocType: 'SALES_ORDER', srcDocId: 'order', srcItemId: SOI };
    const SENT = { sbiSrcDocType: 'SALES_ORDER', sbiSrcDocId: 'order', sbiSrcItemId: SOI };
    const rate = (freight: string, load: string, over: object = {}) => ({
      itemId: 'rice',
      unitId: 'bag',
      toBaseFactor: D(1),
      freight: D(freight),
      load: D(load),
      ...over,
    });
    /** The order line says 50 a bag freight, 7 a bag to load. */
    const orderSays = (freight = '50', load = '7', key = `SALES_ORDER|${SOI}`) =>
      readRates.mockResolvedValue(new Map([[key, rate(freight, load)]]));
    const item = (qty: string, over: object = {}) => ({
      key: 'r1',
      sbiItemId: 'rice',
      sbiItemUnitId: 'bag',
      sbiBillQty: qty,
      ...SENT,
      ...over,
    });
    /** A bill of 4 of the order's 10, saved with the order line's rates. */
    const orderBill = (over: Partial<StoredBill> = {}) =>
      storedBill({
        srcDocType: 'SALES_ORDER',
        srcDocId: 'order',
        freightKm: 46,
        freightRatePerKg: D('0.5'),
        header: { FREIGHT: D(200), LOADING: D(28), UNLOADING: D(28) },
        lines: [
          storedLine({
            ...FROM,
            freightQty: D(50),
            freightAmt: D(200),
            loadQty: D(7),
            loadAmt: D(28),
            unloadQty: D(7),
            unloadAmt: D(28),
            chrgBeforeTax: D(256),
          }),
        ],
        charges: [
          chargeOf('FREIGHT', '200'),
          chargeOf('LOADING', '28'),
          chargeOf('UNLOADING', '28'),
        ],
        ...over,
      });
    const body = { sbId: 'bill', sbCompanyId: 'co', sbBranchId: 'br' } as SaveBillDto;
    const CHANGED = expect.objectContaining({ code: 'SALE_BILL_CHARGE_CHANGED' });

    it('the route: order 10 at 50, a bill of 4 is 200 and a bill of 6 is 300', async () => {
      orderSays();
      const four = await service.answer(request({ items: [item('4')] }));
      expect(four.freight).toMatchObject({ amount: '200.00', orderAmount: '200.00', note: null });
      expect(four.loading).toMatchObject({ amount: '28.00', orderAmount: '28.00' });
      // Unloading: the loading rate, under its own tick.
      expect(four.unloading).toMatchObject({ amount: '28.00', orderAmount: '28.00' });
      expect(four.items[0]).toMatchObject({
        fromOrder: true,
        hasFreight: true,
        freightQty: '50.000',
        freightAmt: '200.00',
        loadQty: '7.000',
        unloadQty: '7.000',
      });
      const six = await service.answer(request({ items: [item('6')] }));
      expect(six.freight.amount).toBe('300.00');
      // The order line is found by the line's own source, as sent.
      expect(readRates.mock.calls[0][2][0]).toMatchObject({
        srcDocType: 'SALES_ORDER',
        srcItemId: SOI,
      });
    });

    it('the route: ticks off = 0; an order rate of 0 = 0, ticked', async () => {
      orderSays();
      const off = await service.answer(
        request({ sbHasFreight: false, sbHasLoad: false, sbHasUnload: false, items: [item('4')] }),
      );
      expect([off.freight.amount, off.loading.amount, off.unloading.amount]).toEqual([
        '0.00',
        '0.00',
        '0.00',
      ]);
      orderSays('0', '0');
      const zero = await service.answer(request({ items: [item('4')] }));
      expect([zero.freight.amount, zero.loading.amount, zero.unloading.amount]).toEqual([
        '0.00',
        '0.00',
        '0.00',
      ]);
      expect(zero.items[0]).toMatchObject({ fromOrder: true, hasFreight: false, notes: [] });
    });

    it('the route: a challan line made from an order line takes the ORDER line’s rate', async () => {
      orderSays('50', '7', 'DELIVERY_CHALLAN|dc-line');
      const dc = { sbiSrcDocType: 'DELIVERY_CHALLAN', sbiSrcDocId: 'dc', sbiSrcItemId: 'dc-line' };
      const r = await service.answer(request({ items: [item('4', dc)] }));
      expect(r.freight.amount).toBe('200.00');
      expect(r.items[0].fromOrder).toBe(true);
      // A challan with no order behind it: no rate is found, the mode works it out.
      readRates.mockResolvedValue(new Map());
      const plain = await service.answer(request({ items: [item('4', dc)] }));
      expect(plain.freight).toMatchObject({ amount: '50.00', orderAmount: '0.00' });
      expect(plain.items[0].fromOrder).toBe(false);
    });

    it('the route: order lines and direct lines on one bill; two orders on one bill', async () => {
      orderSays();
      const direct = { key: 'r2', sbiItemId: 'rice', sbiItemUnitId: 'bag', sbiBillQty: '4' };
      const mixed = await service.answer(request({ items: [item('6'), direct] }));
      // 6 x 50 from the order + 4 bags of 25 kg at 0.50 a kg by the band.
      expect(mixed.freight).toMatchObject({
        amount: '350.00',
        orderAmount: '300.00',
        kg: '100.000',
      });
      expect(mixed.items.map((l) => [l.fromOrder, l.freightAmt])).toEqual([
        [true, '300.00'],
        [false, '50.00'],
      ]);
      readRates.mockResolvedValue(
        new Map([
          [`SALES_ORDER|${SOI}`, rate('50', '7')],
          ['SALES_ORDER|soi-2', rate('20.5', '1')],
        ]),
      );
      const two = await service.answer(
        request({
          items: [
            item('4'),
            item('3', { key: 'r2', sbiSrcDocId: 'order-2', sbiSrcItemId: 'soi-2' }),
          ],
        }),
      );
      expect(two.freight.amount).toBe('261.50');
      expect(two.loading.amount).toBe('31.00');
    });

    it('the route: with sbId, a line that names no source is the stored line’s', async () => {
      orderSays('60', '9');
      readBill.mockResolvedValue(orderBill());
      const r = await service.answer(
        request({
          sbId: 'bill',
          items: [
            { key: 'r1', sbiId: 's1', sbiItemId: 'rice', sbiItemUnitId: 'bag', sbiBillQty: '6' },
          ],
        }),
      );
      expect(readRates.mock.calls[0][2][0]).toMatchObject({ srcItemId: SOI });
      // The saved bill keeps the 50 / 7 it took, though the order line now says 60 / 9 (Q4 b).
      expect(r.freight.amount).toBe('300.00');
      expect(r.loading.amount).toBe('42.00');
    });

    it('manual mode: nothing is filled, and the order is not even read', async () => {
      setting['sales.freight_calc_type'] = 'manual';
      setting['sales.loading_calc_type'] = 'manual';
      orderSays();
      const r = await service.answer(request({ items: [item('4')] }));
      expect(r.freight).toMatchObject({ calcType: 'manual', amount: '0.00', orderAmount: '0.00' });
      expect(r.items[0].freightQty).toBe('0.000');
      expect(readRates).not.toHaveBeenCalled();
    });

    it('save, validate and post want the order line’s figures, and refuse the band’s', async () => {
      orderSays();
      readBill.mockResolvedValue(orderBill());
      await expect(service.checkAndKeep(client(), KEYS, null)).resolves.not.toBeNull();
      await expect(service.postRefusals(client(), KEYS)).resolves.toEqual([]);
      await expect(service.dryRun(client(), body)).resolves.toEqual([]);

      // The same bill with what the km band would give (the stored default): refused.
      const byBand = storedBill({
        srcDocType: 'SALES_ORDER',
        srcDocId: 'order',
        lines: [storedLine(FROM)],
      });
      readBill.mockResolvedValue(byBand);
      await expect(service.checkAndKeep(client(), KEYS, null)).rejects.toMatchObject({
        status: 422,
        response: { errors: expect.arrayContaining([CHANGED]) },
      });
      // A new bill's validate reads the source off the lines as sent.
      const fresh = {
        sbCompanyId: 'co',
        sbBranchId: 'br',
        sbHasFreight: true,
        sbFreightAmt: 50,
        items: [
          {
            ...item('4'),
            key: undefined,
            sbiHasFreight: true,
            sbiFreightQty: 12.5,
            sbiFreightAmt: 50,
          },
        ],
      } as unknown as SaveBillDto;
      expect(await service.dryRun(client(), fresh)).toContainEqual(
        expect.objectContaining({
          code: 'SALE_BILL_CHARGE_CHANGED',
          field: 'sbiFreightAmt',
          params: expect.objectContaining({ expected: '200.00', sent: '50.00' }),
        }),
      );
    });

    it('a smaller quantity gives a smaller amount by itself: 4 then 6 of the 10', async () => {
      orderSays();
      const six = orderBill({
        header: { FREIGHT: D(300), LOADING: D(42), UNLOADING: D(42) },
        charges: [
          chargeOf('FREIGHT', '300'),
          chargeOf('LOADING', '42'),
          chargeOf('UNLOADING', '42'),
        ],
      });
      six.lines[0] = {
        ...six.lines[0],
        qty: D(6),
        freightAmt: D(300),
        loadAmt: D(42),
        unloadAmt: D(42),
        chrgBeforeTax: D(384),
      };
      readBill.mockResolvedValue(six);
      await expect(service.checkAndKeep(client(), KEYS, null)).resolves.not.toBeNull();
    });

    it('edit and amend keep the rates the bill took, a posted zero included (Q4 b)', async () => {
      // The order was changed after the bill was saved: 60 / 9 now.
      orderSays('60', '9');
      for (const status of ['DRAFT', 'POSTED']) {
        readBill.mockResolvedValue(orderBill({ status }));
        await expect(service.dryRun(client(), body)).resolves.toEqual([]);
      }
      // The amend has unwound the bill by the time it saves: both reads say DRAFT.
      const draft = orderBill();
      readBill.mockResolvedValue(draft);
      await expect(
        service.checkAndKeep(client(), KEYS, draft, undefined, true),
      ).resolves.not.toBeNull();

      // Posted while the order line said 0: it stays 0 on the amend.
      const zero = orderBill({
        status: 'POSTED',
        header: { FREIGHT: D(0), LOADING: D(28), UNLOADING: D(28) },
        charges: [chargeOf('LOADING', '28'), chargeOf('UNLOADING', '28')],
      });
      zero.lines[0] = {
        ...zero.lines[0],
        hasFreight: false,
        freightQty: D(0),
        freightAmt: D(0),
        chrgBeforeTax: D(56),
      };
      readBill.mockResolvedValue(zero);
      const r = await service.answer(
        request({ sbId: 'bill', items: [item('4', { sbiId: 's1' })] }),
      );
      expect(r.freight.amount).toBe('0.00');
      await expect(service.dryRun(client(), body)).resolves.toEqual([]);
    });

    it('a typed-over amount still needs the rate right; its order lines carry 0', async () => {
      orderSays();
      const typed = orderBill({
        header: { FREIGHT: D(90), LOADING: D(28), UNLOADING: D(28) },
        charges: [
          { ...chargeOf('FREIGHT', '90'), method: 'FIXED' },
          chargeOf('LOADING', '28'),
          chargeOf('UNLOADING', '28'),
        ],
      });
      typed.lines[0] = {
        ...typed.lines[0],
        freightQty: D(0),
        freightAmt: D(0),
        chrgBeforeTax: D(146),
      };
      readBill.mockResolvedValue(typed);
      await expect(service.checkAndKeep(client(), KEYS, null)).rejects.toMatchObject({
        response: {
          errors: [expect.objectContaining({ code: 'SALE_BILL_CHARGE_TYPED_NOT_ALLOWED' })],
        },
      });
      tx.userMaster.findUnique.mockResolvedValue({ usrId: USER, usrEditRate: true });
      await expect(service.checkAndKeep(client(), KEYS, null)).resolves.not.toBeNull();
    });

    describe('the order’s charge ROW is no longer carried', () => {
      const sources = new Map([
        ['order-cd', { docType: 'ORDER', docId: 'order', role: 'FREIGHT' as const, live: true }],
      ]);
      /** As bills were made until 23-12: the order's freight row carried as typed, lines at 0. */
      const carrying = (status = 'DRAFT') => {
        const b = orderBill({
          status,
          header: { FREIGHT: D(500), LOADING: D(28), UNLOADING: D(28) },
          charges: [
            {
              ...chargeOf('FREIGHT', '500'),
              method: 'FIXED',
              srcCdId: 'order-cd',
              carryBasis: 'FULL',
            },
            chargeOf('LOADING', '28'),
            chargeOf('UNLOADING', '28'),
          ],
        });
        b.lines[0] = { ...b.lines[0], freightQty: D(0), freightAmt: D(0), chrgBeforeTax: D(556) };
        return b;
      };
      beforeEach(() => {
        orderSays();
        jest.spyOn(reader, 'readCarrySources').mockResolvedValue(sources);
      });

      it('a new bill that sends one is refused', async () => {
        readBill.mockResolvedValue(carrying());
        await expect(service.checkAndKeep(client(), KEYS, null)).rejects.toMatchObject({
          status: 422,
          response: { errors: [expect.objectContaining({ code: 'SALE_BILL_CHARGE_ROW_WRONG' })] },
        });
        // So is a saved bill that did not hold it before.
        await expect(service.checkAndKeep(client(), KEYS, orderBill())).rejects.toMatchObject({
          status: 422,
        });
      });

      it('a bill that already holds one keeps it: edit, validate, post and amend', async () => {
        readBill.mockResolvedValue(carrying());
        await expect(service.checkAndKeep(client(), KEYS, carrying())).resolves.not.toBeNull();
        await expect(service.postRefusals(client(), KEYS)).resolves.toEqual([]);
        readBill.mockResolvedValue(carrying('POSTED'));
        await expect(service.dryRun(client(), body)).resolves.toEqual([]);
        const draft = carrying();
        readBill.mockResolvedValue(draft);
        await expect(
          service.checkAndKeep(client(), KEYS, draft, undefined, true),
        ).resolves.not.toBeNull();
        // The order dropped the row since: the bill that was POSTED with it still amends.
        jest
          .spyOn(reader, 'readCarrySources')
          .mockResolvedValue(new Map([['order-cd', { ...sources.get('order-cd')!, live: false }]]));
        await expect(
          service.checkAndKeep(client(), KEYS, draft, undefined, true),
        ).resolves.not.toBeNull();
      });

      it('carriedRoles counts only for a stored bill that holds such a row', async () => {
        const ask = (over: object) =>
          service.answer(request({ carriedRoles: ['FREIGHT'], items: [item('4')], ...over }));
        // A new bill: taken, and ignored.
        expect((await ask({})).freight).toMatchObject({ carried: false, amount: '200.00' });
        readBill.mockResolvedValue(orderBill());
        expect((await ask({ sbId: 'bill' })).freight).toMatchObject({ carried: false });
        readBill.mockResolvedValue(carrying('POSTED'));
        const r = await ask({ sbId: 'bill', items: [item('4', { sbiId: 's1' })] });
        expect(r.freight).toMatchObject({ carried: true, amount: '0.00' });
        expect(r.items[0].freightAmt).toBe('0.00');
      });

      it('the route reads the stored rows itself: carriedRoles need not be sent', async () => {
        const ask = (over: object) =>
          service.answer(request({ sbId: 'bill', items: [item('4', { sbiId: 's1' })], ...over }));
        readBill.mockResolvedValue(carrying('POSTED'));
        const r = await ask({});
        expect(r.freight).toMatchObject({ carried: true, amount: '0.00' });
        expect(r.items[0].freightAmt).toBe('0.00');
        // Sent, it only narrows: [] = the user removed the carried row on the screen.
        expect((await ask({ carriedRoles: [] })).freight).toMatchObject({
          carried: false,
          amount: '200.00',
        });
        // A role the stored bill carries no row of is never carried.
        expect((await ask({ carriedRoles: ['LOADING'] })).loading).toMatchObject({
          carried: false,
        });
      });
    });

    describe('readOrderLineRates', () => {
      it('reads the order line itself, and a challan line’s order line', async () => {
        const row = {
          soi_item_id: 'rice',
          soi_item_unit_id: 'bag',
          iuc_to_base_factor: D(50),
          soi_freight_qty: D(50),
          soi_load_qty: D(7),
        };
        const db = {
          $queryRaw: jest.fn(async (sql: TemplateStringsArray) =>
            sql.join('?').includes('sale_dc_item')
              ? [{ ...row, src_id: 'dc-line' }]
              : [{ ...row, src_id: SOI }],
          ),
        };
        readRates.mockRestore();
        const out = await reader.readOrderLineRates(db as never, 'co', [
          FROM,
          { srcDocType: 'DELIVERY_CHALLAN', srcItemId: 'dc-line' },
          // Not asked for: a line with no source, a quotation's, a link by the document alone.
          { srcDocType: null, srcItemId: null },
          { srcDocType: 'QUOTATION', srcItemId: 'q' },
          { srcDocType: 'SALES_ORDER', srcItemId: null },
        ]);
        expect([...out.keys()]).toEqual([`SALES_ORDER|${SOI}`, 'DELIVERY_CHALLAN|dc-line']);
        expect(out.get(`SALES_ORDER|${SOI}`)).toMatchObject({
          itemId: 'rice',
          unitId: 'bag',
          freight: D(50),
          load: D(7),
        });
        expect(db.$queryRaw).toHaveBeenCalledTimes(2);
        const sql = db.$queryRaw.mock.calls.map((c) => (c[0] as unknown as string[]).join('?'));
        expect(sql[0]).toMatch(/soi_freight_qty, i\.soi_load_qty/);
        expect(sql[0]).not.toMatch(/soi_unload/);
        // The challan line is followed to the ORDER line it was made from, only when it names one.
        expect(sql[1]).toMatch(/i\.soi_id = d\.sdi_src_item_id/);
        expect(sql[1]).toMatch(/d\.sdi_src_doc_type = 'SALES_ORDER'/);
        // Review 23-12: only a live line of an order of the bill's company gives a rate.
        for (const [i, one] of sql.entries()) {
          expect(one).toMatch(/JOIN sales\.sale_order o ON o\.so_id = i\.soi_order_id/);
          expect(one).toMatch(/o\.so_company_id = \?::uuid AND i\.soi_is_deleted = false/);
          expect(db.$queryRaw.mock.calls[i]).toContain('co');
          // ... or, at an amend, a line the bill was POSTED with (fault 7, 23-12); none here.
          expect(one).toMatch(/OR (i\.soi_id|d\.sdi_id) = ANY\(\?::uuid\[\]\)/);
          expect((db.$queryRaw.mock.calls[i] as unknown[]).at(-1)).toEqual([]);
        }
        await reader.readOrderLineRates(db as never, 'co', [FROM], [FROM]);
        expect((db.$queryRaw.mock.calls.at(-1) as unknown[]).at(-1)).toEqual([SOI]);
        expect(reader.orderRateKey({ srcDocType: 'QUOTATION', srcItemId: 'q' })).toBeNull();
      });

      it('asks nothing when no line names a source', async () => {
        readRates.mockRestore();
        const db = { $queryRaw: jest.fn() };
        const out = await reader.readOrderLineRates(db as never, 'co', [
          { srcDocType: null, srcItemId: null },
        ]);
        expect(out.size).toBe(0);
        expect(db.$queryRaw).not.toHaveBeenCalled();
      });
    });
  });

  describe('a zero charge of a POSTED bill stays zero on amend (owner 23-12)', () => {
    const body = { sbId: 'bill', sbCompanyId: 'co', sbBranchId: 'br' } as SaveBillDto;
    const line = { key: 'r1', sbiId: 's1', sbiItemId: 'rice', sbiItemUnitId: 'bag' };
    const newLine = { key: 'r2', sbiItemId: 'rice', sbiItemUnitId: 'bag', sbiBillQty: '2' };
    const amounts = (r: Awaited<ReturnType<BillAutoChargesService['answer']>>) => [
      r.freight.amount,
      r.loading.amount,
      r.unloading.amount,
    ];
    /** What the route answers for the bill as it stands, one line of `qty` bags and any more. */
    const ask = async (bill: StoredBill, qty = '4', more: object[] = [], over: object = {}) => {
      readBill.mockResolvedValue(bill);
      const items = [{ ...line, sbiBillQty: qty }, ...more];
      return service.answer(request({ sbId: 'bill', items, ...over }));
    };
    /** Its amend with nothing about the charges changed: validate, then the save itself. */
    const amendStands = async (bill: StoredBill) => {
      readBill.mockResolvedValue({ ...bill, status: 'POSTED' });
      await expect(service.dryRun(client(), body)).resolves.toEqual([]);
      const draft = { ...bill, status: 'DRAFT' };
      readBill.mockResolvedValue(draft);
      await expect(
        service.checkAndKeep(client(), KEYS, draft, undefined, true),
      ).resolves.not.toBeNull();
    };
    /** Posted while the item's "Allow loading" was off. */
    const noLoading = (status = 'POSTED') =>
      storedBill({
        status,
        header: { FREIGHT: D('43.2'), LOADING: D(0), UNLOADING: D(0) },
        lines: [
          storedLine({
            loadQty: D(0),
            loadAmt: D(0),
            unloadQty: D(0),
            unloadAmt: D(0),
            chrgBeforeTax: D('43.2'),
          }),
        ],
        charges: [chargeOf('FREIGHT', '43.2')],
      });
    /** A bill of an order (by its header; its line is not an order line) posted at zero freight. */
    const noFreight = (status = 'POSTED') =>
      storedBill({
        status,
        srcDocType: 'SALES_ORDER',
        srcDocId: 'order',
        freightKm: null,
        freightRatePerKg: null,
        header: { FREIGHT: D(0), LOADING: D(18), UNLOADING: D(10) },
        lines: [storedLine({ freightQty: D(0), freightAmt: D(0), chrgBeforeTax: D(28) })],
        charges: [chargeOf('LOADING', '18'), chargeOf('UNLOADING', '10')],
      });
    /** An order bill posted while the 177 row had unloading only. */
    const unloadOnly = (status = 'POSTED') =>
      storedBill({
        ...noFreight(status),
        header: { FREIGHT: D(0), LOADING: D(0), UNLOADING: D(10) },
        lines: [
          storedLine({
            freightQty: D(0),
            freightAmt: D(0),
            loadQty: D(0),
            loadAmt: D(0),
            chrgBeforeTax: D(10),
          }),
        ],
        charges: [chargeOf('UNLOADING', '10')],
      });

    it('S1: "Allow loading" ticked on the item later', async () => {
      expect(amounts(await ask(noLoading()))).toEqual(['43.20', '0.00', '0.00']);
      await amendStands(noLoading());
      // A draft fills the gap, as before.
      expect(amounts(await ask(noLoading('DRAFT')))).toEqual(['43.20', '20.00', '12.00']);
    });

    it('S2a: posted at zero freight, whatever its order says since', async () => {
      const r = await ask(noFreight());
      expect(r.freight).toMatchObject({ amount: '0.00', on: true });
      expect(amounts(r)).toEqual(['0.00', '18.00', '10.00']);
      await amendStands(noFreight());
      // A draft has no kept Rs a kg: a gap, filled from today's band (A2-27).
      expect((await ask(noFreight('DRAFT'))).freight.amount).toBe('48.00');
    });

    it('S2b: a loading rate added to the 177 row later', async () => {
      expect(amounts(await ask(unloadOnly()))).toEqual(['0.00', '0.00', '10.00']);
      await amendStands(unloadOnly());
      // A draft keeps it too: a line saved with a rate to unload has no gap to fill (A2-27).
      expect((await ask(unloadOnly('DRAFT'))).loading.amount).toBe('0.00');
    });

    it('whatever else the amend changes: qty, a new line, the ship-to', async () => {
      const zero = noFreight();
      expect((await ask(zero, '9')).freight.amount).toBe('0.00');
      expect((await ask(zero, '4', [newLine])).freight.amount).toBe('0.00');
      expect((await ask(zero, '4', [], { sbShipAddrId: 'ship' })).freight.amount).toBe('0.00');
      // A tick set on the amend works nothing out either: only a draft picks up a new charge.
      const off = { ...zero, on: { ...zero.on, FREIGHT: false } };
      expect((await ask(off)).freight.amount).toBe('0.00');
    });

    it('a charge it holds: new qty at the kept rate, a new line at today’s', async () => {
      const posted = storedBill({ status: 'POSTED' });
      expect(amounts(await ask(posted, '5'))).toEqual(['54.00', '22.50', '12.50']);
      const r = await ask(posted, '4', [newLine]);
      // Freight: the bill's kept 0.45 a kg on the new line's 50 kg too.
      expect(r.items.map((l) => [l.kept, l.freightAmt, l.loadAmt, l.unloadAmt])).toEqual([
        [true, '43.20', '18.00', '10.00'],
        [false, '22.50', '10.00', '6.00'],
      ]);
    });

    it('a line posted at zero beside one that was charged keeps its zero', async () => {
      const zeroLine = storedLine({
        sbiId: 's2',
        lineNo: 2,
        loadQty: D(0),
        loadAmt: D(0),
        unloadQty: D(0),
        unloadAmt: D(0),
      });
      const bill = (status: string) => storedBill({ status, lines: [storedLine(), zeroLine] });
      const second = { ...line, key: 'r2', sbiId: 's2', sbiBillQty: '4' };
      expect((await ask(bill('POSTED'), '4', [second])).loading.amount).toBe('18.00');
      expect((await ask(bill('DRAFT'), '4', [second])).loading.amount).toBe('38.00');
    });

    it('a typed freight taken off on amend is still worked out from today’s band', async () => {
      const typed = storedBill({
        status: 'POSTED',
        freightKm: null,
        freightRatePerKg: null,
        header: { FREIGHT: D(70), LOADING: D(18), UNLOADING: D(10) },
        charges: [
          { ...chargeOf('FREIGHT', '70'), method: 'FIXED' },
          chargeOf('LOADING', '18'),
          chargeOf('UNLOADING', '10'),
        ],
      });
      expect((await ask(typed)).freight.amount).toBe('48.00');
    });
  });

  describe('a typed amount and a user without the rate right (owner 22-12)', () => {
    const typedBill = (amount: string) =>
      storedBill({
        freightKm: null,
        freightRatePerKg: null,
        header: { FREIGHT: D(amount), LOADING: D(18), UNLOADING: D(10) },
        lines: [storedLine({ freightQty: D(0), freightAmt: D(0) })],
        charges: [
          { ...chargeOf('FREIGHT', amount), method: 'FIXED' },
          chargeOf('LOADING', '18'),
          chargeOf('UNLOADING', '10'),
        ],
      });
    const NOT_ALLOWED = [expect.objectContaining({ code: 'SALE_BILL_CHARGE_TYPED_NOT_ALLOWED' })];

    it('may post it, and save or amend the bill with it unchanged', async () => {
      readBill.mockResolvedValue(typedBill('70'));
      await expect(service.postRefusals(client(), KEYS)).resolves.toEqual([]);
      await expect(service.checkAndKeep(client(), KEYS, typedBill('70'))).resolves.not.toBeNull();
    });

    it('may not change it or type a new one: judged on the stored bill, not on the body', async () => {
      readBill.mockResolvedValue(typedBill('71'));
      for (const before of [typedBill('70'), storedBill()]) {
        await expect(service.checkAndKeep(client(), KEYS, before)).rejects.toMatchObject({
          response: { errors: NOT_ALLOWED },
        });
      }
      // A new bill has no stored amount at all.
      await expect(service.checkAndKeep(client(), KEYS, null)).rejects.toMatchObject({
        response: { errors: expect.arrayContaining(NOT_ALLOWED) },
      });
      const body = {
        sbId: 'bill',
        sbCompanyId: 'co',
        sbBranchId: 'br',
        sbFreightAmt: 72,
        charges: [
          { cdId: 'cd-FREIGHT', cdAmount: 72 },
          { cdId: 'cd-LOADING' },
          { cdId: 'cd-UNLOADING' },
        ],
      } as unknown as SaveBillDto;
      await expect(service.dryRun(client(), body)).resolves.toEqual(NOT_ALLOWED);
    });
  });

  describe('the tick "Apply Before Tax" of the Charge Master (owner 01-01-2027)', () => {
    type Flags = { beforeTax: boolean; taxApl: boolean; taxCode: string | null };
    const WITH_GOODS: Flags = { beforeTax: true, taxApl: false, taxCode: null };
    const AFTER: Flags = { beforeTax: false, taxApl: false, taxCode: null };
    const OWN_GST: Flags = { beforeTax: false, taxApl: true, taxCode: 'gst12' };
    /** The freight row by `flags`; loading + unloading (28.00) stay with the goods. */
    const billOf = (
      flags: Flags,
      over: Partial<StoredBill> = {},
      line: Partial<StoredLine> = {},
    ) => {
      const was = storedBill(over);
      return {
        ...was,
        lines: [storedLine({ chrgBeforeTax: flags.beforeTax ? D('71.2') : D(28), ...line })],
        charges: was.charges.map((c) => (c.role === 'FREIGHT' ? { ...c, ...flags } : c)),
      };
    };
    const save = (now: StoredBill, before: StoredBill | null, amend = false) => {
      readBill.mockResolvedValue(now);
      return service.checkAndKeep(client(), KEYS, before, undefined, amend);
    };

    it.each([
      ['with the goods', WITH_GOODS],
      ['after tax', AFTER],
      ['after tax with its own GST', OWN_GST],
    ])('a bill saved %s keeps that on edit, amend, validate and post', async (_name, flags) => {
      const posted = billOf(flags, { status: 'POSTED' });
      await expect(save(billOf(flags), billOf(flags))).resolves.not.toBeNull();
      await expect(save(billOf(flags), posted, true)).resolves.not.toBeNull();
      await expect(service.postRefusals(client(), KEYS)).resolves.toEqual([]);
      // A body that leaves the flags out has the stored ones, whatever the master says now.
      const body = {
        sbId: 'bill',
        sbCompanyId: 'co',
        sbBranchId: 'br',
        charges: [{ cdId: 'cd-FREIGHT' }, { cdId: 'cd-LOADING' }, { cdId: 'cd-UNLOADING' }],
      } as unknown as SaveBillDto;
      await expect(service.dryRun(client(), body)).resolves.toEqual([]);
    });

    it('a desktop from before amends a bill saved after tax: accepted, and back with the goods', async () => {
      for (const flags of [AFTER, { ...OWN_GST, taxCode: null }]) {
        const posted = billOf(flags, { status: 'POSTED' });
        await expect(save(billOf(WITH_GOODS), posted, true)).resolves.not.toBeNull();
      }
      // It sends the GST rate blank, which leaves a stored one in place: that row is refused.
      // No desktop stores one; only an API client does.
      const left = billOf({ ...WITH_GOODS, taxCode: 'gst12' });
      await expect(save(left, billOf(OWN_GST, { status: 'POSTED' }), true)).rejects.toMatchObject({
        response: { errors: [{ code: 'SALE_BILL_CHARGE_ROW_WRONG', field: 'charges' }] },
      });
    });

    it('unticked and ticked again on a saved bill: the new row may have another tick', async () => {
      await expect(save(billOf(AFTER), billOf(WITH_GOODS))).resolves.not.toBeNull();
    });

    it.each(['SALES_ORDER', 'DELIVERY_CHALLAN'])(
      'a line from a %s: the order line’s rate, after tax',
      async (srcDocType) => {
        const src = { srcDocType, srcDocId: 'doc', srcItemId: 'src-1' };
        const rate = {
          itemId: 'rice',
          unitId: 'bag',
          toBaseFactor: D(1),
          freight: D(50),
          load: D(7),
        };
        readRates.mockResolvedValue(new Map([[`${srcDocType}|src-1`, rate]]));
        const amounts = { FREIGHT: D(200), LOADING: D(28), UNLOADING: D(28) };
        const imported = (flags: Flags, chrgBeforeTax: number) => {
          const line = {
            ...src,
            freightQty: D(50),
            freightAmt: D(200),
            loadQty: D(7),
            loadAmt: D(28),
            unloadQty: D(7),
            unloadAmt: D(28),
            chrgBeforeTax: D(chrgBeforeTax),
          };
          const b = billOf(flags, { header: amounts }, line);
          return { ...b, charges: b.charges.map((c) => ({ ...c, amount: amounts[c.role!] })) };
        };
        await expect(save(imported(AFTER, 56), null)).resolves.not.toBeNull();
        await expect(save(imported(OWN_GST, 56), null)).resolves.not.toBeNull();
        await expect(save(imported(WITH_GOODS, 256), null)).resolves.not.toBeNull();
        await expect(save(imported(WITH_GOODS, 56), null)).rejects.toMatchObject({ status: 422 });
      },
    );

    it('a tampered row is still refused: flags, amount, a typed one without the right', async () => {
      const refusedBy = async (now: StoredBill) =>
        save(now, null).then(
          () => [],
          (e: { response: { errors: { code: string }[] } }) => e.response.errors.map((x) => x.code),
        );
      const wrong = 'SALE_BILL_CHARGE_ROW_WRONG';
      expect(await refusedBy(billOf({ ...OWN_GST, beforeTax: true }))).toContain(wrong);
      expect(await refusedBy(billOf({ ...AFTER, taxCode: 'gst12' }))).toContain(wrong);
      const less = billOf(AFTER);
      less.charges[0].amount = D(1);
      expect(await refusedBy(less)).toContain('SALE_BILL_CHARGE_CHANGED');
      const typed = billOf(AFTER, {}, { freightQty: D(0), freightAmt: D(0) });
      typed.charges[0].method = 'FIXED';
      expect(await refusedBy(typed)).toContain('SALE_BILL_CHARGE_TYPED_NOT_ALLOWED');
    });
  });

  it('dropZeroCharges drops the rows sent at 0, and only those', () => {
    const rows = [{ cdId: 'a', cdAmount: 0 }, { cdAmount: '0.00' }, { cdAmount: 5 }, { cdId: 'b' }];
    expect(dropZeroCharges(rows)).toEqual([{ cdAmount: 5 }, { cdId: 'b' }]);
    expect(dropZeroCharges(undefined)).toBeUndefined();
  });
});
