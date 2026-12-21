import { ForbiddenException, HttpException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PreparedBulkSave } from '../../stocks/selling-price-bulk/selling-price-bulk.service';
import type { SaveItemQtyPriceDto } from '../items-qty-price-master/dto/save-item-qty-price.dto';
import type { SaveItemQtyRatesDto } from './dto/save-item-qty-rates.dto';
import { ItemQtyRatesService } from './item-qty-rates.service';

const d = (value: string | number) => new Prisma.Decimal(String(value));
const COMPANY = '01000000-0000-7000-8000-0000000000c1';
const BRANCH = '01000000-0000-7000-8000-0000000000b1';
const USER = '01000000-0000-7000-8000-0000000000a1';
const ITEM = '01000000-0000-7000-8000-000000000001';
const OTHER_ITEM = '01000000-0000-7000-8000-000000000002';
const BOX = '01000000-0000-7000-8000-0000000000b0';
const PC = '01000000-0000-7000-8000-0000000000c0';
const IPM = '01000000-0000-7000-8000-000000000041';
const SLAB_ID = '01000000-0000-7000-8000-000000000051';
const TODAY = '2026-11-06';

/** The status, codes and body of the HttpException a call was refused with. */
async function refusalOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => {
      throw new Error('expected the call to be refused');
    },
    (caught: unknown) => caught,
  );
  if (!(error instanceof HttpException)) throw error;
  const body = error.getResponse() as {
    errors: Array<{ code: string; field: string }>;
    problems?: unknown[];
  };
  return { status: error.getStatus(), codes: body.errors.map((e) => e.code), body };
}

const priceRow = (overrides: Record<string, unknown> = {}) => ({
  ipmId: IPM,
  ipmUcUnitId: BOX,
  ipmCompanyId: COMPANY,
  ipmBranchId: BRANCH,
  ipmKeyMrp: d(-1),
  ipmKeySp: d(-1),
  ipmEffectiveFrom: new Date('1900-01-01T00:00:00Z'),
  ipmEffectiveTo: new Date('9999-12-31T00:00:00Z'),
  ipmIsDeleted: false,
  ipmCostPrice: d(3270),
  ipmCostWot: d('2771.186441'),
  ipmMaxPrice: d(4600),
  ipmMinPrice: d(0),
  ipmProfitType: 'By Rs',
  ipmRoundOff: d(1),
  ipmSalesPriceA: d(3600),
  ipmSalesPriceB: d(3760),
  ipmSalesPriceC: d(0),
  ipmSalesPriceD: d(0),
  ...overrides,
});

const units = [
  {
    uomId: BOX,
    unitName: 'BOX',
    unitSlno: 1,
    unitDecimals: 0,
    toBase: d(4),
    unitFactor: d(1),
    parentUomId: null,
    parentUnitName: null,
    parentToBase: null,
  },
  {
    uomId: PC,
    unitName: 'PC',
    unitSlno: 2,
    unitDecimals: 3,
    toBase: d(1),
    unitFactor: d(4),
    parentUomId: BOX,
    parentUnitName: 'BOX',
    parentToBase: d(4),
  },
];

const slabDto = (overrides: Partial<SaveItemQtyPriceDto> = {}) =>
  ({
    iqp_item_id: ITEM,
    iqp_item_unit_id: BOX,
    iqp_company_id: COMPANY,
    iqp_branch_id: BRANCH,
    iqp_price_level: 1,
    iqp_from_qty: 10,
    iqp_price_mode: 'F',
    iqp_price: 3500,
    iqp_is_tax_incl: true,
    iqp_effective_from: TODAY,
    ...overrides,
  }) as SaveItemQtyPriceDto;

describe('ItemQtyRatesService', () => {
  let service: ItemQtyRatesService;
  let calls: string[];
  let tx: Record<string, { findMany: jest.Mock }>;
  let prisma: Record<string, unknown> & { $transaction: jest.Mock; $queryRaw: jest.Mock };
  let requestContext: { getUserId: jest.Mock; getUserType: jest.Mock; getDeviceId: jest.Mock };
  let settings: { resolveEffective: jest.Mock };
  let gateway: Record<string, jest.Mock>;
  let costGateway: { findItem: jest.Mock };
  let bulk: Record<string, jest.Mock>;
  let bulkGateway: { loadRowCosts: jest.Mock };
  let slabs: Record<string, jest.Mock>;

  const policyIs = (value: string) =>
    settings.resolveEffective.mockResolvedValue([{ asdKey: 'inventory.below_cost_price', value }]);

  /** What prepareBulk hands back for one BOX row (the bulk service is mocked). */
  const prepared = (
    levels: Array<{ level: number; price: number }>,
    extra: Partial<PreparedBulkSave> = {},
    raw: Record<string, unknown> = {},
  ): PreparedBulkSave =>
    ({
      dto: {
        companyId: COMPANY,
        branchId: BRANCH,
        scope: 'BRANCH',
        rows: [{ itemId: ITEM, uomId: BOX, levels, ...raw }],
      },
      actor: USER,
      from: TODAY,
      scheduledFrom: undefined,
      costs: [{ costRate: 3270, costWot: 2771, minPrice: 0, uomBelongs: true }],
      candidates: [
        {
          lineNo: 1,
          companyId: COMPANY,
          itemId: ITEM,
          uomId: BOX,
          itemCode: null,
          itemName: 'ZT-RICE',
          bucketId: IPM,
          mrp: null,
          salePrice: null,
          levels: levels.map((l) => ({ ...l, priceWot: 0, markupPerc: 0 })),
          minPrice: null,
          roundOff: null,
          costRate: 3270,
          costWot: 2771,
          actor: USER,
        },
      ],
      resolutions: [{ targetBranchId: BRANCH }],
      problems: [],
      belowCost: [],
      ...extra,
    }) as unknown as PreparedBulkSave;

  const body = (overrides: Partial<SaveItemQtyRatesDto> = {}) =>
    ({ companyId: COMPANY, branchId: BRANCH, itemId: ITEM, ...overrides }) as SaveItemQtyRatesDto;

  beforeEach(() => {
    calls = [];
    const step = (name: string, value?: unknown) =>
      jest.fn(async (...args: unknown[]) => {
        calls.push(name);
        return typeof value === 'function'
          ? (value as (...a: unknown[]) => unknown)(...args)
          : value;
      });
    tx = {
      itemMaster: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ itemId: ITEM, itemDefaultTaxId: 'TAX', itemInclTax: true }]),
      },
      itemTaxHistory: { findMany: jest.fn().mockResolvedValue([]) },
      taxRateMaster: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { taxId: 'TAX', taxRatePerc: 18, taxCessBasis: 'NONE', taxAcessBasis: 'NONE' },
          ]),
      },
    };
    prisma = {
      // the read (getWithRates) resolves tax on the client itself
      ...tx,
      $transaction: jest.fn(async (fn: (client: unknown) => unknown) => {
        calls.push('tx');
        return fn(tx);
      }),
      $queryRaw: jest.fn().mockResolvedValue([{ um_can_edit: true }]),
    };
    requestContext = {
      getUserId: jest.fn().mockReturnValue(USER),
      getUserType: jest.fn().mockReturnValue('SUPER ADMIN'),
      getDeviceId: jest.fn().mockReturnValue(null),
    };
    settings = { resolveEffective: jest.fn() };
    policyIs('warning');
    gateway = {
      lockItem: step('lock'),
      levels: jest.fn().mockResolvedValue([
        { level: 1, name: 'Whole Sale', short: 'WS', active: true },
        { level: 2, name: 'Retail', short: 'RT', active: true },
        { level: 3, name: 'Price C', short: null, active: false },
        { level: 4, name: 'Price D', short: null, active: false },
      ]),
      units: jest.fn().mockResolvedValue(units),
      priceRows: jest.fn().mockResolvedValue([priceRow()]),
      liveSlabs: jest.fn().mockResolvedValue([]),
      barcode: jest.fn().mockResolvedValue('8901'),
      groupAndBrand: jest.fn().mockResolvedValue({ groupName: 'ZT-GRAINS', brandName: null }),
      today: jest.fn().mockResolvedValue(TODAY),
      // 2026-12-21 — the item's stock kept per MRP here (the effective track policy).
      tracksMrp: jest.fn().mockResolvedValue(false),
    };
    costGateway = {
      findItem: jest.fn().mockResolvedValue({
        itemId: ITEM,
        itemCode: 'ZT1',
        itemName: 'ZT-RICE',
        isActive: true,
        isBatchBased: false,
        presetName: null,
        presetTracks: false,
      }),
    };
    bulk = {
      assertCanEditPrices: step('right:30'),
      assertCompanyAllowed: jest.fn(() => {
        calls.push('company');
      }),
      assertBranchOfCompany: step('branch-of-company'),
      assertBranchAllowed: step('branch:30'),
      assertRowScopesAllowed: jest.fn(() => {
        calls.push('row-scopes:30');
      }),
      describeOriginMenu: jest.fn().mockResolvedValue('via Qty-wise Prices (menu 244)'),
      prepareBulk: step('prepare', prepared([{ level: 1, price: 3600 }])),
      writeBulkInTx: step('write:card', { saved: 1, rows: [] }),
      listPrices: jest.fn(),
    };
    bulkGateway = {
      loadRowCosts: jest.fn(async (_tx, rows: unknown[]) => rows.map(() => ({ costRate: 0 }))),
    };
    slabs = {
      assertRight: jest.fn(async (right: string) => {
        calls.push(`right:244:${right}`);
        return { view: true, create: true, edit: true, delete: true };
      }),
      readStoredSlabs: jest.fn().mockResolvedValue(new Map()),
      // Test fixes S2 / S3 (2026-12-03).
      assertSlabValues: jest.fn(() => {
        calls.push('values');
      }),
      assertOwnCompanySlabs: step('company:slabs'),
      assertOwnCompanySlabIds: step('company:deletes'),
      assertSlabBranchesOfCompany: step('company:branches'),
      // Review R1 — branch_master by id, for iqp_other_company on a company-blank slab.
      branchesById: jest.fn().mockResolvedValue(new Map()),
      assertSellingLevels: step('levels'),
      assertChainSlabsAllowed: step('hq'),
      assertOwnBranchSlabs: step('branch'),
      assertOwnBranchSlabIds: step('branch:deletes'),
      softDelete: step('write:delete', (ids: string[]) =>
        ids.map((iqp_id) => ({ iqp_id, deleted: true })),
      ),
      save: step('write:slabs', [{ iqp_id: 'NEW' }]),
      listForItem: jest.fn().mockResolvedValue([]),
    };
    service = new ItemQtyRatesService(
      prisma as never,
      requestContext as never,
      settings as never,
      gateway as never,
      costGateway as never,
      bulk as never,
      bulkGateway as never,
      slabs as never,
    );
  });

  describe('saveWithRates — rights, then shape', () => {
    it('checks every right before anything is read: 244 view / create / edit / delete, then menu 30', async () => {
      await service
        .saveWithRates(
          body({
            rates: { rows: [{ uomId: BOX, levels: [{ level: 1, price: 3600 }] }] } as never,
            slabs: [slabDto(), slabDto({ iqp_id: SLAB_ID })],
            deleteSlabIds: ['01000000-0000-7000-8000-000000000052'],
          }),
        )
        .catch(() => undefined);
      expect(calls.slice(0, 11)).toEqual([
        'right:244:view',
        'right:244:create',
        'right:244:edit',
        'right:244:delete',
        'right:30',
        // S2 — the slab figures in range, a shape check that needs no read.
        'values',
        'company',
        'branch-of-company',
        'branch:30',
        'row-scopes:30',
        'tx',
      ]);
    });

    it('a refused right stops the save before its transaction', async () => {
      slabs.assertRight.mockRejectedValueOnce(
        new ForbiddenException({ success: false, message: 'no', errors: [] }),
      );
      await expect(service.saveWithRates(body({ slabs: [slabDto()] }))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('a slabs-only save needs no menu 30 right and prepares no card', async () => {
      await service.saveWithRates(body({ slabs: [slabDto()] }));
      expect(bulk.assertCanEditPrices).not.toHaveBeenCalled();
      expect(bulk.prepareBulk).not.toHaveBeenCalled();
      expect(calls).toContain('write:slabs');
    });

    it('400 NOTHING_TO_SAVE, ITEM_MISMATCH and VALIDATION_ARRAY_UNIQUE, nothing read', async () => {
      expect(
        await refusalOf(service.saveWithRates(body({ rates: { rows: [] } as never }))),
      ).toMatchObject({
        status: 400,
        codes: ['ITEM_QTY_PRICE_NOTHING_TO_SAVE'],
      });
      expect(
        await refusalOf(
          service.saveWithRates(body({ slabs: [slabDto({ iqp_item_id: OTHER_ITEM })] })),
        ),
      ).toMatchObject({ status: 400, codes: ['ITEM_QTY_PRICE_ITEM_MISMATCH'] });
      expect(
        await refusalOf(
          service.saveWithRates(
            body({ slabs: [slabDto({ iqp_id: SLAB_ID })], deleteSlabIds: [SLAB_ID.toUpperCase()] }),
          ),
        ),
      ).toMatchObject({ status: 400, codes: ['VALIDATION_ARRAY_UNIQUE'] });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("a named slab must be there and be this item's (404 / 400), before the level and HQ rules", async () => {
      expect(
        await refusalOf(service.saveWithRates(body({ deleteSlabIds: [SLAB_ID] }))),
      ).toMatchObject({
        status: 404,
        codes: ['ITEM_QTY_PRICE_NOT_FOUND'],
      });
      slabs.readStoredSlabs.mockResolvedValue(
        new Map([
          [
            SLAB_ID,
            {
              iqpId: SLAB_ID,
              itemId: OTHER_ITEM,
              branchId: BRANCH,
              priceLevel: 1,
              isDeleted: false,
            },
          ],
        ]),
      );
      expect(
        await refusalOf(service.saveWithRates(body({ deleteSlabIds: [SLAB_ID] }))),
      ).toMatchObject({
        status: 400,
        codes: ['ITEM_QTY_PRICE_ITEM_MISMATCH'],
      });
      expect(calls).not.toContain('levels');
      expect(calls).not.toContain('write:delete');
    });

    it('passes the level and HQ rules the stored slabs, prefixed slabs.', async () => {
      await service.saveWithRates(body({ slabs: [slabDto()] }));
      expect(slabs.assertSellingLevels).toHaveBeenCalledWith(
        tx,
        [expect.any(Object)],
        'slabs.',
        expect.any(Map),
      );
      expect(slabs.assertChainSlabsAllowed).toHaveBeenCalledWith(
        tx,
        [expect.any(Object)],
        'slabs.',
        expect.any(Map),
      );
      expect(calls.indexOf('lock')).toBeLessThan(calls.indexOf('levels'));
    });

    it('D16 (C-d): the own-branch rule runs after the HQ rule, on the slabs and the deletes', async () => {
      slabs.readStoredSlabs.mockResolvedValue(
        new Map([
          [
            SLAB_ID,
            { iqpId: SLAB_ID, itemId: ITEM, branchId: BRANCH, priceLevel: 1, isDeleted: false },
          ],
        ]),
      );
      await service.saveWithRates(body({ slabs: [slabDto()], deleteSlabIds: [SLAB_ID] }));
      expect(slabs.assertOwnBranchSlabs).toHaveBeenCalledWith(
        tx,
        [expect.any(Object)],
        'slabs.',
        expect.any(Map),
      );
      const [, ids, fieldOf, stored] = slabs.assertOwnBranchSlabIds.mock.calls[0] as [
        unknown,
        string[],
        (index: number) => string,
        Map<string, unknown>,
      ];
      expect([ids, fieldOf(0), stored instanceof Map]).toEqual([
        [SLAB_ID],
        'deleteSlabIds.0',
        true,
      ]);
      expect(calls.indexOf('hq')).toBeLessThan(calls.indexOf('branch'));
      expect(calls.indexOf('branch:deletes')).toBeLessThan(calls.indexOf('write:delete'));

      slabs.assertOwnBranchSlabs.mockRejectedValueOnce(
        new ForbiddenException({
          success: false,
          message: 'no',
          errors: [
            { field: 'slabs.0.iqp_branch_id', code: 'ITEM_QTY_PRICE_OTHER_BRANCH', message: 'no' },
          ],
        }),
      );
      calls.length = 0;
      expect(
        await refusalOf(service.saveWithRates(body({ slabs: [slabDto()] }))),
      ).toMatchObject({ status: 403, codes: ['ITEM_QTY_PRICE_OTHER_BRANCH'] });
      expect(calls.filter((c) => c.startsWith('write:'))).toEqual([]);
    });
  });

  describe('saveWithRates — review fixes C-a / C-c', () => {
    it('C-a: prepares the card judging only the active levels (price-bulk skips the rest and 0s)', async () => {
      await service.saveWithRates(
        body({ rates: { rows: [{ uomId: BOX, levels: [{ level: 1, price: 3600 }] }] } as never }),
      );
      const [, , opts] = bulk.prepareBulk.mock.calls[0] as [
        unknown,
        unknown,
        { activeLevels: number[]; keepCost: unknown },
      ];
      expect(opts.activeLevels).toEqual([1, 2]);
      expect(typeof opts.keepCost).toBe('function');
    });

    it('C-c: a cost equal to the stored one at 2 decimals keeps the stored figures and asks nothing', async () => {
      // A By User unit whose stored cost has 6 decimals; the screen sends it back rounded.
      gateway.priceRows.mockResolvedValue([
        priceRow({
          ipmProfitType: 'By User',
          ipmCostPrice: d('3270.004567'),
          ipmCostWot: d('2771.190311'),
        }),
      ]);
      bulk.prepareBulk.mockResolvedValue(
        prepared([{ level: 1, price: 3600 }], {}, { costPrice: 3270 }),
      );
      const saved = await service.saveWithRates(
        body({
          rates: {
            rows: [{ uomId: BOX, costPrice: 3270, levels: [{ level: 1, price: 3600 }] }],
          } as never,
        }),
      );
      // no By User question: the cost did not change
      expect(saved.needsConfirm).toBe(false);
      expect(saved.problems).toEqual([]);
      const [, , opts] = bulk.prepareBulk.mock.calls[0] as [
        unknown,
        unknown,
        {
          keepCost: (
            index: number,
            row: { uomId: string; costPrice?: number | null },
            key: { mrp: number | null; salePrice: number | null },
          ) => { costRate: number; costWot: number } | null;
        },
      ];
      const headline = { mrp: null, salePrice: null };
      // the stored 6-decimal cost and its w/o-tax half are what gets written
      expect(opts.keepCost(0, { uomId: BOX, costPrice: 3270 }, headline)).toEqual({
        costRate: 3270.004567,
        costWot: 2771.190311,
      });
      expect(opts.keepCost(0, { uomId: BOX, costPrice: 3270.004567 }, headline)).toEqual({
        costRate: 3270.004567,
        costWot: 2771.190311,
      });
      // a real change (or a row with nothing to keep) is the typed cost
      expect(opts.keepCost(0, { uomId: BOX, costPrice: 3271 }, headline)).toBeNull();
      expect(opts.keepCost(0, { uomId: PC, costPrice: 3270 }, headline)).toBeNull();
    });

    it('C-c: a cost that really changed still asks about a By User unit that kept its prices', async () => {
      gateway.priceRows.mockResolvedValue([priceRow({ ipmProfitType: 'By User' })]);
      bulk.prepareBulk.mockResolvedValue(
        prepared([{ level: 1, price: 3600 }, { level: 2, price: 3760 }], {}, { costPrice: 3300 }),
      );
      const asked = await service.saveWithRates(
        body({
          rates: {
            rows: [
              {
                uomId: BOX,
                costPrice: 3300,
                levels: [
                  { level: 1, price: 3600 },
                  { level: 2, price: 3760 },
                ],
              },
            ],
          } as never,
        }),
      );
      expect(asked.needsConfirm).toBe(true);
      expect(asked.problems.map((p) => p.code)).toEqual(['ITEM_QTY_PRICE_BY_USER_PRICES_KEPT']);
    });
  });

  describe('saveWithRates — the checks, nothing written', () => {
    // Owner 2026-12-21 ("follow the item card") — replaces D2 / D5 / D17's Plain-stock limit.
    it('takes a typed cost and MRP on an item that is not Plain stock (the item card: no Plain-stock limit)', async () => {
      costGateway.findItem.mockResolvedValue({
        itemId: ITEM,
        itemCode: null,
        itemName: 'A - PLAIN STOCK',
        isActive: true,
        isBatchBased: true, // the old batch tick: plainStock false
        presetName: 'Plain stock',
        presetTracks: false,
      });
      bulk.prepareBulk.mockResolvedValue(
        prepared([{ level: 1, price: 4400 }], {}, { costPrice: 3300, maxPrice: 4600 }),
      );
      const saved = await service.saveWithRates(
        body({
          rates: {
            rows: [
              { uomId: BOX, costPrice: 3300, maxPrice: 4600, levels: [{ level: 1, price: 4400 }] },
            ],
          } as never,
        }),
      );
      expect(saved.needsConfirm).toBe(false);
      expect(bulk.prepareBulk).toHaveBeenCalled();
      const [, dto] = bulk.prepareBulk.mock.calls[0] as [
        unknown,
        { rows: Array<{ costPrice?: number; maxPrice?: number }> },
      ];
      expect(dto.rows[0]).toMatchObject({ costPrice: 3300, maxPrice: 4600 });
      // a typed MRP asks the item's track policy (today, this company / branch): not kept by MRP
      expect(gateway.tracksMrp).toHaveBeenCalledWith(tx, ITEM, COMPANY, BRANCH, TODAY);
    });

    it('an MRP-kept item: a typed MRP on a bucket row or the main row is 422 MRP_NOT_PLAIN_STOCK; the loaded MRP is no change', async () => {
      gateway.tracksMrp.mockResolvedValue(true);
      costGateway.findItem.mockResolvedValue({
        itemId: ITEM,
        itemCode: null,
        itemName: 'A - MRP STOCK',
        isActive: true,
        isBatchBased: false,
        presetName: 'MRP & selling price',
        presetTracks: true,
      });
      const refusal = await refusalOf(
        service.saveWithRates(
          body({
            rates: {
              rows: [
                // the bucket's own MRP sent back: not a change
                { uomId: BOX, mrp: 250, maxPrice: 250, levels: [{ level: 1, price: 240 }] },
                // another MRP on the bucket row: refused
                { uomId: BOX, mrp: 250, maxPrice: 260, levels: [{ level: 1, price: 240 }] },
                // the main row's stored MRP (4600) sent back: not a change
                { uomId: BOX, maxPrice: 4600, levels: [{ level: 1, price: 3600 }] },
                // a new MRP on the main row: refused (the item card's save refuses it too)
                { uomId: BOX, maxPrice: 4800, levels: [{ level: 1, price: 3600 }] },
                // a typed cost is fine on any row
                { uomId: BOX, mrp: 250, costPrice: 180, levels: [{ level: 1, price: 240 }] },
              ],
            } as never,
          }),
        ),
      );
      expect(refusal).toMatchObject({
        status: 422,
        codes: ['ITEM_QTY_PRICE_MRP_NOT_PLAIN_STOCK', 'ITEM_QTY_PRICE_MRP_NOT_PLAIN_STOCK'],
      });
      expect(refusal.body.errors.map((e) => e.field)).toEqual([
        'rates.rows.1.maxPrice',
        'rates.rows.3.maxPrice',
      ]);
      expect(bulk.prepareBulk).not.toHaveBeenCalled();
    });

    it('P4: a row that sends no cost keeps its stored cost; a typed cost is sent as typed; a key no row prices sends none', async () => {
      gateway.priceRows.mockResolvedValue([
        priceRow({ ipmCostPrice: d('11.328'), ipmCostWot: d('9.6') }),
      ]);
      bulk.prepareBulk.mockResolvedValue(
        prepared([{ level: 1, price: 12.87 }], {}, { costPrice: 11.328 }),
      );
      await service.saveWithRates(
        body({
          rates: {
            rows: [
              { uomId: BOX, levels: [{ level: 1, price: 12.87 }] },
              { uomId: BOX, costPrice: 20, levels: [{ level: 1, price: 25 }] },
              { uomId: PC, levels: [{ level: 1, price: 5 }] },
            ],
          } as never,
        }),
      );
      const [, dto, opts] = bulk.prepareBulk.mock.calls[0] as [
        unknown,
        { rows: Array<{ uomId: string; costPrice?: number }> },
        {
          keepCost: (
            index: number,
            row: { uomId: string; costPrice?: number | null },
            key: { mrp: number | null; salePrice: number | null },
          ) => { costRate: number; costWot: number } | null;
        },
      ];
      // the row's own cost, never the stock-first cost (the drift parked as P4, 11-27)
      expect(dto.rows.map((row) => row.costPrice)).toEqual([11.328, 20, undefined]);
      // ... and C-c writes the stored cost and its w/o-tax half back exactly
      expect(opts.keepCost(0, dto.rows[0], { mrp: null, salePrice: null })).toEqual({
        costRate: 11.328,
        costWot: 9.6,
      });
    });

    it("point 3 (S8): a stock MRP with no row of its own is never costed from the main row", async () => {
      // only the headline row is stored; MRP 300 has stock but no row — the main row answers it
      gateway.priceRows.mockResolvedValue([
        priceRow({ ipmCostPrice: d('11.328'), ipmCostWot: d('9.6') }),
      ]);
      await service.saveWithRates(
        body({
          rates: {
            rows: [
              { uomId: BOX, mrp: 300, levels: [{ level: 1, price: 280 }] },
              { uomId: BOX, mrp: 300, costPrice: 11.33, levels: [{ level: 1, price: 280 }] },
            ],
          } as never,
        }),
      );
      const [, dto, opts] = bulk.prepareBulk.mock.calls[0] as [
        unknown,
        { rows: Array<{ costPrice?: number }> },
        {
          keepLineCost?: boolean;
          keepCost: (
            index: number,
            row: { uomId: string; costPrice?: number | null },
            key: { mrp: number | null; salePrice: number | null },
          ) => { costRate: number; costWot: number } | null;
        },
      ];
      // no cost sent: none injected — prepareBulk's S8 (keepLineCost) costs it from MRP 300's stock
      expect(dto.rows.map((row) => row.costPrice)).toEqual([undefined, 11.33]);
      expect(opts.keepLineCost).toBe(true);
      // a typed cost that happens to equal the main row's is the typed cost, not the main row's wot
      expect(opts.keepCost(1, { uomId: BOX, costPrice: 11.33 }, { mrp: 300, salePrice: null })).toBeNull();
    });

    it('point 5: inventory.skip_mrp on — a price above the typed MRP is not refused (as the item card)', async () => {
      settings.resolveEffective.mockResolvedValue([
        { asdKey: 'inventory.below_cost_price', value: 'warning' },
        { asdKey: 'inventory.skip_mrp', value: 'true' },
      ]);
      bulk.prepareBulk.mockResolvedValue(
        prepared([{ level: 1, price: 4000 }], {}, { maxPrice: 3900 }),
      );
      const saved = await service.saveWithRates(
        body({
          rates: {
            rows: [{ uomId: BOX, maxPrice: 3900, levels: [{ level: 1, price: 4000 }] }],
          } as never,
        }),
      );
      expect(saved.needsConfirm).toBeFalsy();
      expect(calls).toContain('write:card');
    });

    it('refuses a headline price above the typed MRP (422, problems listed), writing nothing', async () => {
      bulk.prepareBulk.mockResolvedValue(
        prepared([{ level: 1, price: 4000 }], {}, { maxPrice: 3900 }),
      );
      const refusal = await refusalOf(
        service.saveWithRates(
          body({
            rates: {
              rows: [{ uomId: BOX, maxPrice: 3900, levels: [{ level: 1, price: 4000 }] }],
            } as never,
          }),
        ),
      );
      expect(refusal.status).toBe(422);
      expect(refusal.codes).toEqual(['ITEM_QTY_PRICE_ABOVE_MRP']);
      expect(refusal.body.problems).toHaveLength(1);
      expect(calls.filter((c) => c.startsWith('write:'))).toEqual([]);
    });

    it('judges a stored slab against the card after the save (C7): a cost rise pushes it under', async () => {
      gateway.liveSlabs.mockResolvedValue([
        {
          iqpId: SLAB_ID,
          iqpItemUnitId: BOX,
          iqpCompanyId: COMPANY,
          iqpBranchId: BRANCH,
          iqpPartyId: null,
          iqpPriceLevel: 1,
          iqpFromQty: d(10),
          iqpToQty: null,
          iqpPriceMode: 'F',
          iqpDiscPct: null,
          iqpFlatOff: null,
          iqpPrice: d(3350),
          iqpIsTaxIncl: true,
          iqpEffectiveFrom: new Date('2026-11-01T00:00:00Z'),
          iqpEffectiveTo: null,
          iqpIsActive: true,
          iqpModifiedOn: new Date(),
        },
      ]);
      bulk.prepareBulk.mockResolvedValue(
        prepared([{ level: 1, price: 3757 }], {}, { costPrice: 3430 }),
      );
      const asked = await service.saveWithRates(
        body({
          rates: {
            rows: [{ uomId: BOX, costPrice: 3430, levels: [{ level: 1, price: 3757 }] }],
          } as never,
        }),
      );
      expect(asked.needsConfirm).toBe(true);
      expect(asked.problems).toEqual([
        expect.objectContaining({
          source: 'SLAB',
          code: 'ITEM_QTY_PRICE_BELOW_COST',
          severity: 'ASK',
          iqpId: SLAB_ID,
          slabIndex: null,
          price: 3350,
          cost: 3430,
        }),
      ]);
      expect(calls.filter((c) => c.startsWith('write:'))).toEqual([]);

      policyIs('restrict');
      expect(
        await refusalOf(
          service.saveWithRates(
            body({
              rates: {
                rows: [{ uomId: BOX, costPrice: 3430, levels: [{ level: 1, price: 3757 }] }],
              } as never,
            }),
          ),
        ),
      ).toMatchObject({ status: 422, codes: ['ITEM_QTY_PRICE_BELOW_COST'] });
    });

    it("point 4 (A3): a slab is judged below the HIGHER of the row's cost and the stock cost, as card rows", async () => {
      const save = () =>
        service.saveWithRates(
          body({
            rates: { rows: [{ uomId: BOX, levels: [{ level: 1, price: 3757 }] }] } as never,
            slabs: [slabDto({ iqp_price: 3350 })],
          }),
        );
      // the row's own cost 3270 alone: a slab at 3350 is above it
      expect((await save()).problems ?? []).toEqual([]);
      // the stock cost 3000 wot × 1.18 = 3540 above the row's: the slab at 3350 is under it
      bulk.prepareBulk.mockResolvedValue(
        prepared([{ level: 1, price: 3757 }], {
          costs: [
            { costRate: 3270, costWot: 2771, minPrice: 0, uomBelongs: true, stockCostWot: 3000 },
          ] as never,
        }),
      );
      const asked = await save();
      expect(asked.needsConfirm).toBe(true);
      expect(asked.problems).toEqual([
        expect.objectContaining({
          source: 'SLAB',
          code: 'ITEM_QTY_PRICE_BELOW_COST',
          slabIndex: 0,
          price: 3350,
          cost: 3540,
        }),
      ]);
    });

    it("asks about the card's own below-cost rows under warning (STOCK_PRICE_BELOW_COST)", async () => {
      bulk.prepareBulk.mockResolvedValue(
        prepared([{ level: 1, price: 3000 }], {
          belowCost: [
            {
              lineNo: 1,
              itemId: ITEM,
              itemCode: null,
              itemName: 'ZT-RICE',
              uomId: BOX,
              bucketId: IPM,
              level: 1,
              verdict: 'BELOW_COST',
              message: 'ZT-RICE: 3000 is below the cost 3270.',
            },
          ],
        }),
      );
      const asked = await service.saveWithRates(
        body({ rates: { rows: [{ uomId: BOX, levels: [{ level: 1, price: 3000 }] }] } as never }),
      );
      expect(asked).toMatchObject({
        needsConfirm: true,
        rates: null,
        slabs: [],
        deletedSlabIds: [],
      });
      expect(asked.problems[0]).toMatchObject({
        source: 'CARD',
        code: 'STOCK_PRICE_BELOW_COST',
        severity: 'ASK',
        lineNo: 1,
        price: 3000,
        cost: 3270,
        unitName: 'BOX',
      });
    });
  });

  describe('saveWithRates — the write', () => {
    it('confirmed: deletes, then the card (via menu 244), then the slabs, in one transaction', async () => {
      slabs.readStoredSlabs.mockResolvedValue(
        new Map([
          [
            SLAB_ID,
            { iqpId: SLAB_ID, itemId: ITEM, branchId: BRANCH, priceLevel: 1, isDeleted: false },
          ],
        ]),
      );
      const result = await service.saveWithRates(
        body({
          confirmed: true,
          rates: { rows: [{ uomId: BOX, levels: [{ level: 1, price: 3600 }] }] } as never,
          slabs: [slabDto()],
          deleteSlabIds: [SLAB_ID],
        }),
      );
      expect(calls.filter((c) => c.startsWith('write:'))).toEqual([
        'write:delete',
        'write:card',
        'write:slabs',
      ]);
      expect(bulk.writeBulkInTx).toHaveBeenCalledWith(tx, expect.anything(), {
        confirmed: true,
        via: 'via Qty-wise Prices (menu 244)',
        policy: 'warning',
      });
      expect(slabs.softDelete).toHaveBeenCalledWith([SLAB_ID], tx);
      // C-e: every slab refusal filed under slabs.<i>.
      expect(slabs.save).toHaveBeenCalledWith([expect.any(Object)], tx, { fieldPrefix: 'slabs.' });
      expect(result).toMatchObject({
        needsConfirm: false,
        rates: { saved: 1 },
        slabs: [{ iqp_id: 'NEW' }],
        deletedSlabIds: [SLAB_ID],
        belowCostPolicy: 'warning',
      });
      // the card rows go to Change Selling Price as THIS branch, from today, via menu 244
      const [, dto] = bulk.prepareBulk.mock.calls[0] as [
        unknown,
        { scope: string; originMenuId: number; rows: Array<{ itemId: string }> },
      ];
      expect(dto).toMatchObject({ scope: 'BRANCH', originMenuId: 244 });
      expect(dto.rows[0].itemId).toBe(ITEM);
      expect(service.buildSaveMessage(result)).toBe(
        'Saved · cost + card rate 1 row · slabs 1 · 1 removed',
      );
    });
  });

  // CSP review R4 (owner 2026-12-03) — Change Selling Price's company / branch checks on menu 244.
  describe('R4 — the company this login works in and one of its branches only', () => {
    const forbidden = (code: string, field: string) =>
      new ForbiddenException({ success: false, message: 'no', errors: [{ field, code, message: 'no' }] });

    it('getWithRates: another company is 403 before the item or a price is read', async () => {
      bulk.assertCompanyAllowed.mockImplementation(() => {
        throw forbidden('AUTH_COMPANY_NOT_ALLOWED', 'companyId');
      });
      await expect(
        service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(bulk.assertCompanyAllowed).toHaveBeenCalledWith(COMPANY);
      expect(costGateway.findItem).not.toHaveBeenCalled();
      expect(gateway.priceRows).not.toHaveBeenCalled();
    });

    it('getWithRates: a branch of another company is 403, nothing read', async () => {
      bulk.assertBranchOfCompany.mockRejectedValueOnce(forbidden('AUTH_BRANCH_NOT_ALLOWED', 'branchId'));
      await expect(
        service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(bulk.assertBranchOfCompany).toHaveBeenCalledWith(COMPANY, BRANCH);
      expect(costGateway.findItem).not.toHaveBeenCalled();
    });

    it('saveWithRates: refused before the transaction; the shape 400s keep coming first', async () => {
      bulk.assertBranchOfCompany.mockRejectedValueOnce(forbidden('AUTH_BRANCH_NOT_ALLOWED', 'branchId'));
      await expect(service.saveWithRates(body({ slabs: [slabDto()] }))).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(slabs.save).not.toHaveBeenCalled();
      bulk.assertCompanyAllowed.mockImplementation(() => {
        throw forbidden('AUTH_COMPANY_NOT_ALLOWED', 'companyId');
      });
      // An empty save is still menu 244's own 400 (nothing to save), not the 403.
      await expect(service.saveWithRates(body())).rejects.toMatchObject({ status: 400 });
    });
  });

  // CSP review D6 (2026-12-03) — the card rows pass Change Selling Price's own-branch and line-scope gate.
  describe('D6 — card rows: a store user prices his own branch only, never a line for all branches', () => {
    const forbidden = (code: string, field: string) =>
      new ForbiddenException({ success: false, message: 'no', errors: [{ field, code, message: 'no' }] });
    const card = { rows: [{ uomId: BOX, levels: [{ level: 1, price: 3600 }] }] } as never;

    it('another branch (not head office) is 403 before the transaction', async () => {
      bulk.assertBranchAllowed.mockRejectedValueOnce(forbidden('STOCK_PRICE_BRANCH_HQ_ONLY', 'branchId'));
      await expect(service.saveWithRates(body({ rates: card }))).rejects.toBeInstanceOf(ForbiddenException);
      expect(bulk.assertBranchAllowed).toHaveBeenCalledWith(BRANCH);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(bulk.prepareBulk).not.toHaveBeenCalled();
    });

    it('rows[].scope is judged with the screen\'s field path rates.rows.<index>.scope', async () => {
      await service.saveWithRates(body({ rates: card })).catch(() => undefined);
      const [rows, fieldOf] = bulk.assertRowScopesAllowed.mock.calls[0] as [unknown[], (n: number, i: number) => string];
      expect(rows).toHaveLength(1);
      expect(fieldOf(1, 0)).toBe('rates.rows.0.scope');
    });

    it('a slabs-only save is not gated by them (the slabs keep their own branch rules)', async () => {
      await service.saveWithRates(body({ slabs: [slabDto()] }));
      expect(bulk.assertBranchAllowed).not.toHaveBeenCalled();
      expect(bulk.assertRowScopesAllowed).not.toHaveBeenCalled();
    });
  });

  // Qty-wise Prices test fixes 2026-12-03 (owner Q8 / Q5 / Q11).
  describe('test fixes S1 — judge only what the save changes (owner Q8)', () => {
    /** A saved BOX slab of this company / branch, in force since 2026-11-01. */
    const storedSlab = (overrides: Record<string, unknown> = {}) => ({
      iqpId: SLAB_ID,
      iqpItemUnitId: BOX,
      iqpCompanyId: COMPANY,
      iqpBranchId: BRANCH,
      iqpPartyId: null,
      iqpPriceLevel: null,
      iqpFromQty: d(500),
      iqpToQty: null,
      iqpPriceMode: 'P',
      iqpDiscPct: d(100),
      iqpFlatOff: null,
      iqpPrice: null,
      iqpIsTaxIncl: false,
      iqpEffectiveFrom: new Date('2026-11-01T00:00:00Z'),
      iqpEffectiveTo: null,
      iqpIsActive: true,
      iqpModifiedOn: new Date('2026-11-02T00:00:00Z'),
      ...overrides,
    });
    const cardRow = (levels: Array<{ level: number; price: number }>, raw: Record<string, unknown> = {}) => {
      bulk.prepareBulk.mockResolvedValue(prepared(levels, {}, raw));
      return { rows: [{ uomId: BOX, levels, ...raw }] } as never;
    };

    it('an old slab that breaks a rule (100 % off) does not refuse a save that neither touches it nor moves its card', async () => {
      gateway.liveSlabs.mockResolvedValue([storedSlab()]);
      // a new slab only …
      let saved = await service.saveWithRates(body({ slabs: [slabDto()] }));
      expect(saved).toMatchObject({ needsConfirm: false, problems: [] });
      expect(calls).toContain('write:slabs');
      // … or a card change the slab does not stand on: a level-2 slab, only Whole Sale moved
      gateway.liveSlabs.mockResolvedValue([storedSlab({ iqpPriceLevel: 2 })]);
      saved = await service.saveWithRates(body({ rates: cardRow([{ level: 1, price: 3650 }]) }));
      expect(saved).toMatchObject({ needsConfirm: false, problems: [] });
    });

    it('the same slab is judged when the price it works on moves (P: the level price)', async () => {
      gateway.liveSlabs.mockResolvedValue([storedSlab()]);
      const refusal = await refusalOf(
        service.saveWithRates(body({ rates: cardRow([{ level: 1, price: 3650 }]) })),
      );
      // a level-blank slab, judged at both priced active levels (Whole Sale, Retail)
      expect(refusal).toMatchObject({
        status: 422,
        codes: ['ITEM_QTY_PRICE_ZERO_OR_LESS', 'ITEM_QTY_PRICE_ZERO_OR_LESS'],
      });
      expect(refusal.body.errors[0].field).toBe('iqp_id');
      // the same price sent back (3600 = stored) moves nothing: not judged
      await expect(
        service.saveWithRates(body({ rates: cardRow([{ level: 1, price: 3600 }]) })),
      ).resolves.toMatchObject({ needsConfirm: false });
    });

    it('a fixed slab does not move with the level price, but does with the Min (QSP-E06)', async () => {
      gateway.liveSlabs.mockResolvedValue([
        storedSlab({ iqpPriceMode: 'F', iqpDiscPct: null, iqpPrice: d(3350), iqpIsTaxIncl: true }),
      ]);
      // Whole Sale 3600 → 3650: the fixed 3350 each is the same; not judged
      await expect(
        service.saveWithRates(body({ rates: cardRow([{ level: 1, price: 3650 }]) })),
      ).resolves.toMatchObject({ needsConfirm: false, problems: [] });
      // Min 0 → 3400 (E06): it stands on the Min, so it is judged — below the Min refuses
      const refusal = await refusalOf(
        service.saveWithRates(
          body({ rates: cardRow([{ level: 1, price: 3600 }], { minPrice: 3400 }) }),
        ),
      );
      expect(refusal).toMatchObject({
        status: 422,
        codes: ['ITEM_QTY_PRICE_BELOW_MIN', 'ITEM_QTY_PRICE_BELOW_MIN'],
      });
    });

    it('a slab sent exactly as stored is not a change; sent changed it is judged under slabs.<i>.', async () => {
      gateway.liveSlabs.mockResolvedValue([storedSlab()]);
      slabs.readStoredSlabs.mockResolvedValue(
        new Map([
          [
            SLAB_ID,
            {
              iqpId: SLAB_ID,
              itemId: ITEM,
              companyId: COMPANY,
              companyName: 'ZT CO',
              branchId: BRANCH,
              priceLevel: null,
              isDeleted: false,
            },
          ],
        ]),
      );
      const asStored = {
        iqp_id: SLAB_ID.toUpperCase(),
        iqp_item_id: ITEM,
        iqp_item_unit_id: BOX,
        iqp_effective_from: '2026-11-01',
      } as SaveItemQtyPriceDto;
      await expect(service.saveWithRates(body({ slabs: [asStored] }))).resolves.toMatchObject({
        needsConfirm: false,
        problems: [],
      });
      // the same figures typed in full count as unchanged too
      await expect(
        service.saveWithRates(
          body({
            slabs: [
              {
                ...asStored,
                iqp_company_id: COMPANY,
                iqp_branch_id: BRANCH,
                iqp_party_id: null,
                iqp_price_level: null,
                iqp_from_qty: 500,
                iqp_to_qty: null,
                iqp_price_mode: 'P',
                iqp_disc_pct: 100,
                iqp_is_tax_incl: false,
                iqp_effective_to: null,
                iqp_is_active: true,
              } as SaveItemQtyPriceDto,
            ],
          }),
        ),
      ).resolves.toMatchObject({ needsConfirm: false });
      // a changed range is a change: judged, filed under the sent row's figure
      const refusal = await refusalOf(
        service.saveWithRates(body({ slabs: [{ ...asStored, iqp_from_qty: 600 }] })),
      );
      expect(refusal.status).toBe(422);
      expect(new Set(refusal.codes)).toEqual(new Set(['ITEM_QTY_PRICE_ZERO_OR_LESS']));
      expect(refusal.body.errors[0].field).toBe('slabs.0.iqp_disc_pct');
    });
  });

  describe('test fixes S2 / S3 — slab figures in range, another company\'s slab never changed', () => {
    const OTHER_COMPANY = '01000000-0000-7000-8000-0000000000c9';

    it('S2: the figures are checked before the transaction (slabs. prefix); a 422 writes nothing', async () => {
      await service.saveWithRates(body({ slabs: [slabDto()] }));
      expect(slabs.assertSlabValues).toHaveBeenCalledWith([expect.any(Object)], 'slabs.');
      expect(calls.indexOf('values')).toBeLessThan(calls.indexOf('tx'));

      calls.length = 0;
      (prisma.$transaction as jest.Mock).mockClear();
      slabs.assertSlabValues.mockImplementationOnce(() => {
        throw new UnprocessableEntityException({
          success: false,
          message: 'no',
          errors: [{ field: 'slabs.0.iqp_disc_pct', code: 'ITEM_QTY_PRICE_PCT_RANGE', message: 'no' }],
        });
      });
      expect(
        await refusalOf(service.saveWithRates(body({ slabs: [slabDto({ iqp_disc_pct: 120 })] }))),
      ).toMatchObject({ status: 422, codes: ['ITEM_QTY_PRICE_PCT_RANGE'] });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('S3: the slabs and the deletes are held to the request company, before the level rules', async () => {
      slabs.readStoredSlabs.mockResolvedValue(
        new Map([
          [
            SLAB_ID,
            {
              iqpId: SLAB_ID,
              itemId: ITEM,
              companyId: COMPANY,
              companyName: 'ZT CO',
              branchId: BRANCH,
              priceLevel: 1,
              isDeleted: false,
            },
          ],
        ]),
      );
      await service.saveWithRates(body({ slabs: [slabDto()], deleteSlabIds: [SLAB_ID] }));
      expect(slabs.assertOwnCompanySlabs).toHaveBeenCalledWith(
        tx,
        [expect.any(Object)],
        COMPANY,
        'slabs.',
        expect.any(Map),
      );
      const [, ids, company, fieldOf] = slabs.assertOwnCompanySlabIds.mock.calls[0] as [
        unknown,
        string[],
        string,
        (index: number) => string,
      ];
      expect([ids, company, fieldOf(0)]).toEqual([[SLAB_ID], COMPANY, 'deleteSlabIds.0']);
      expect(calls.indexOf('company:slabs')).toBeLessThan(calls.indexOf('levels'));
      expect(calls.indexOf('company:deletes')).toBeLessThan(calls.indexOf('write:delete'));
      // S3b: the slab's branch is its company's — after the company, before the level rules.
      expect(slabs.assertSlabBranchesOfCompany).toHaveBeenCalledWith(
        tx,
        [expect.any(Object)],
        COMPANY,
        'slabs.',
        expect.any(Map),
      );
      expect(calls.indexOf('company:deletes')).toBeLessThan(calls.indexOf('company:branches'));
      expect(calls.indexOf('company:branches')).toBeLessThan(calls.indexOf('levels'));

      calls.length = 0;
      slabs.assertOwnCompanySlabIds.mockRejectedValueOnce(
        new ForbiddenException({
          success: false,
          message: 'no',
          errors: [
            {
              field: 'deleteSlabIds.0',
              code: 'AUTH_COMPANY_NOT_ALLOWED',
              rule: 'OTHER_COMPANY_SLAB',
              message: 'no',
            },
          ],
        }),
      );
      expect(
        await refusalOf(service.saveWithRates(body({ deleteSlabIds: [SLAB_ID] }))),
      ).toMatchObject({ status: 403, codes: ['AUTH_COMPANY_NOT_ALLOWED'] });
      expect(calls.filter((c) => c.startsWith('write:'))).toEqual([]);
    });

    it("S3b: a slab on another company's branch is refused before anything else is read or written", async () => {
      slabs.assertSlabBranchesOfCompany.mockRejectedValueOnce(
        new ForbiddenException({
          success: false,
          message: 'no',
          errors: [
            {
              field: 'slabs.0.iqp_branch_id',
              code: 'AUTH_BRANCH_NOT_ALLOWED',
              rule: 'SLAB_BRANCH_OF_COMPANY',
              message: 'no',
            },
          ],
        }),
      );
      expect(await refusalOf(service.saveWithRates(body({ slabs: [slabDto()] })))).toMatchObject({
        status: 403,
        codes: ['AUTH_BRANCH_NOT_ALLOWED'],
      });
      expect(calls).not.toContain('levels');
      expect(calls.filter((c) => c.startsWith('write:'))).toEqual([]);
    });

    it('S3: get-with-rates lists every company\'s slabs, flagging another company\'s iqp_other_company', async () => {
      bulk.listPrices.mockResolvedValue({ items: [], meta: {} });
      slabs.listForItem.mockResolvedValue([
        { iqp_id: 'MINE', iqp_company_id: COMPANY.toUpperCase(), iqp_price_level: null },
        { iqp_id: 'THEIRS', iqp_company_id: OTHER_COMPANY, iqp_price_level: null },
        { iqp_id: 'SHARED', iqp_company_id: null, iqp_price_level: null },
      ]);
      const view = await service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH });
      expect(view.slabs.map((slab) => [slab.iqp_id, slab.iqp_other_company])).toEqual([
        ['MINE', false],
        ['THEIRS', true],
        ['SHARED', false],
      ]);
    });

    it("R1: a company-blank slab is its branch's company's (other branch's company → flagged); branch blank stays shared", async () => {
      const MY_BRANCH = '01000000-0000-7000-8000-0000000000b1';
      const THEIR_BRANCH = '01000000-0000-7000-8000-0000000000b2';
      bulk.listPrices.mockResolvedValue({ items: [], meta: {} });
      slabs.listForItem.mockResolvedValue([
        { iqp_id: 'BLANK-MINE', iqp_company_id: null, iqp_branch_id: MY_BRANCH, iqp_price_level: null },
        { iqp_id: 'BLANK-THEIRS', iqp_company_id: null, iqp_branch_id: THEIR_BRANCH.toUpperCase(), iqp_price_level: null },
        { iqp_id: 'BLANK-BLANK', iqp_company_id: null, iqp_branch_id: null, iqp_price_level: null },
        { iqp_id: 'MINE-ON-THEIRS', iqp_company_id: COMPANY, iqp_branch_id: THEIR_BRANCH, iqp_price_level: null },
      ]);
      slabs.branchesById.mockResolvedValue(
        new Map([
          [MY_BRANCH, { brId: MY_BRANCH, brCompId: COMPANY, brName: 'Mine' }],
          [THEIR_BRANCH, { brId: THEIR_BRANCH, brCompId: OTHER_COMPANY, brName: 'Theirs' }],
        ]),
      );
      const view = await service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH });
      expect(view.slabs.map((slab) => [slab.iqp_id, slab.iqp_other_company])).toEqual([
        ['BLANK-MINE', false],
        ['BLANK-THEIRS', true],
        ['BLANK-BLANK', false],
        // the slab's own company wins over its branch's (S3b keeps new ones consistent)
        ['MINE-ON-THEIRS', false],
      ]);
      // only the company-blank slabs' branches are read
      expect(slabs.branchesById).toHaveBeenCalledWith(prisma, [MY_BRANCH, THEIR_BRANCH.toUpperCase()]);
    });

    it('R4: save-with-rates reads the item right after the item lock — a hidden item is 404 before any slab check', async () => {
      const order: string[] = [];
      gateway.lockItem.mockImplementation(async () => void order.push('lock'));
      costGateway.findItem.mockImplementation(async () => {
        order.push('item');
        return null;
      });
      slabs.readStoredSlabs.mockImplementation(async () => {
        order.push('stored');
        return new Map();
      });
      expect(
        await refusalOf(service.saveWithRates(body({ slabs: [slabDto()], deleteSlabIds: [SLAB_ID] }))),
      ).toMatchObject({ status: 404, codes: ['LOOKUP_ITEM_NOT_FOUND'] });
      expect(order).toEqual(['lock', 'item']);
      expect(slabs.assertOwnCompanySlabs).not.toHaveBeenCalled();
      expect(slabs.assertSlabBranchesOfCompany).not.toHaveBeenCalled();
      expect(calls.filter((c) => c.startsWith('write:'))).toEqual([]);
    });
  });

  describe('getWithRates', () => {
    beforeEach(() => {
      bulk.listPrices.mockResolvedValue({
        items: [
          {
            lineNo: 1,
            uomId: BOX,
            unitName: 'BOX',
            stockQty: 3,
            mrp: null,
            salePrice: null,
            maxPrice: 4600,
            priceSource: 'MASTER',
            priceScope: 'BRANCH',
            bucketId: IPM,
            costRate: 3100,
            costWot: 2627,
            costBasis: 'ITEM',
            minPrice: 0,
            roundOff: 1,
            taxPerc: 18,
            levels: [1, 2, 3, 4].map((level) => ({ level, price: level === 1 ? 3600 : 0 })),
          },
          {
            lineNo: 2,
            uomId: 'INACTIVE-UNIT',
            unitName: 'CASE',
            stockQty: 0,
            mrp: null,
            salePrice: null,
            maxPrice: 0,
            priceSource: 'MASTER',
            priceScope: null,
            bucketId: null,
            costRate: 0,
            costWot: 0,
            costBasis: null,
            minPrice: 0,
            roundOff: 0,
            taxPerc: 18,
            levels: [1, 2, 3, 4].map((level) => ({ level, price: 0 })),
          },
        ],
        meta: {},
      });
    });

    it('answers the item, rights, active levels, the card rows of active units and the slabs', async () => {
      const view = await service.getWithRates({
        itemId: ITEM,
        companyId: COMPANY,
        branchId: BRANCH,
      });
      expect(view.item).toMatchObject({
        plainStock: true,
        trackMrp: false,
        trackedAs: 'Plain stock',
        leftOutReason: null,
        barcode: '8901',
        // C-f: the item line's group and brand, null when none
        groupName: 'ZT-GRAINS',
        brandName: null,
        taxPerc: 18,
      });
      expect(view.rights).toEqual({
        view: true,
        createSlab: true,
        editSlab: true,
        deleteSlab: true,
        editCard: true,
        allBranchSlab: true,
      });
      expect(view.levels.map((l) => l.level)).toEqual([1, 2]);
      expect(view.units).toHaveLength(1);
      expect(view.units[0]).toMatchObject({
        uomId: BOX,
        // Review R6 — the unit's decimals, for the qty columns.
        unitDecimals: 0,
        stockAvg: 3100,
        rowCost: 3270,
        cardCost: 3270,
        profitType: 'By Rs',
        costEditable: true,
        mrpEditable: true,
        scheduledFrom: null,
        parentUomId: null,
      });
      // markup against the card's cost, not the stock average
      expect(view.units[0].levels[0].markupPerc).toBeCloseTo(((3600 - 3270) / 3270) * 100, 4);
      expect(bulk.listPrices).toHaveBeenCalledWith(
        expect.objectContaining({ itemId: ITEM, activeOnly: false }),
      );
    });

    it("names a slab's level from fixed.price_levels (the card's levels), not the joined item_price_levels", async () => {
      slabs.listForItem.mockResolvedValue([
        { iqp_id: 'S1', iqp_price_level: 1, iqp_price_level_name: 'WS Price' },
        { iqp_id: 'S2', iqp_price_level: null, iqp_price_level_name: null },
        { iqp_id: 'S3', iqp_price_level: 3, iqp_price_level_name: 'Bulk Whole Sale' },
        { iqp_id: 'S4', iqp_price_level: 6, iqp_price_level_name: 'Min.Price Sale' },
      ]);
      const view = await service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH });
      expect(view.slabs.map((s) => s.iqp_price_level_name)).toEqual([
        'Whole Sale',
        null,
        'Price C', // an inactive level 1–4 still gets the screen's name
        'Min.Price Sale', // outside 1–4: the joined name stays
      ]);
    });

    it('locks the band without menu 30 EDIT', async () => {
      prisma.$queryRaw.mockResolvedValue([{ um_can_edit: false }]);
      const view = await service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH });
      expect([view.rights.editCard, view.units[0].costEditable, view.units[0].mrpEditable]).toEqual([
        false,
        false,
        false,
      ]);
    });

    // Owner 2026-12-21 ("follow the item card") — no Plain-stock headline limit any more.
    it("an item that is not Plain stock: the Cost column is the row's own cost, typed like the item card", async () => {
      costGateway.findItem.mockResolvedValue({
        itemId: ITEM,
        itemCode: null,
        itemName: 'A - PLAIN STOCK',
        isActive: true,
        isBatchBased: true,
        presetName: 'Plain stock',
        presetTracks: false,
      });
      const view = await service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH });
      expect(view.item).toMatchObject({ plainStock: false, trackMrp: false, leftOutReason: 'OLD_BATCH_TICK' });
      expect(view.units[0]).toMatchObject({
        stockAvg: 3100,
        rowCost: 3270,
        cardCost: 3270, // the item card's cost, not the stock average
        costEditable: true,
        mrpEditable: true,
      });
      expect(view.units[0].levels[0].markupPerc).toBeCloseTo(((3600 - 3270) / 3270) * 100, 4);
    });

    it("an MRP-kept item: each bucket row's own cost, typed; no row's MRP typed", async () => {
      gateway.tracksMrp.mockResolvedValue(true);
      costGateway.findItem.mockResolvedValue({
        itemId: ITEM,
        itemCode: null,
        itemName: 'A - MRP STOCK',
        isActive: true,
        isBatchBased: false,
        presetName: 'MRP & selling price',
        presetTracks: true,
      });
      gateway.priceRows.mockResolvedValue([
        priceRow({ ipmKeyMrp: d(250), ipmMaxPrice: d(250), ipmCostPrice: d(100), ipmCostWot: d('78.125') }),
      ]);
      bulk.listPrices.mockResolvedValue({
        items: [
          {
            lineNo: 1,
            uomId: BOX,
            unitName: 'BOX',
            stockQty: 10,
            mrp: 250,
            salePrice: null,
            maxPrice: 250,
            priceSource: 'BUCKET',
            priceScope: 'BRANCH',
            bucketId: IPM,
            costRate: 126.464,
            costWot: 98.8,
            costBasis: 'MRP',
            minPrice: 0,
            roundOff: 1,
            taxPerc: 28,
            levels: [1, 2, 3, 4].map((level) => ({ level, price: level === 1 ? 145.43 : 0 })),
          },
          {
            // a unit no price row answers: the stock-first cost until one is saved
            lineNo: 2,
            uomId: PC,
            unitName: 'PC',
            stockQty: 0,
            mrp: null,
            salePrice: null,
            maxPrice: 0,
            priceSource: 'MASTER',
            priceScope: null,
            bucketId: null,
            costRate: 31.616,
            costWot: 24.7,
            costBasis: 'ITEM',
            minPrice: 0,
            roundOff: 0,
            taxPerc: 28,
            levels: [1, 2, 3, 4].map((level) => ({ level, price: 0 })),
          },
        ],
        meta: {},
      });
      // rule A3's stock cost per row (loadRowCosts' stockCostWot × 1.18 on the item's 18 %)
      bulkGateway.loadRowCosts.mockResolvedValue([
        { costRate: 126.464, stockCostWot: 98.8 },
        { costRate: 31.616, stockCostWot: 24.7 },
      ]);
      const view = await service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH });
      expect(view.item).toMatchObject({ plainStock: false, trackMrp: true });
      expect(
        view.units.map((u) => [u.stockAvg, u.rowCost, u.stockCost, u.cardCost, u.costEditable, u.mrpEditable]),
      ).toEqual([
        [126.464, 100, 116.584, 100, true, false],
        // a unit no price row answers: its stock cost (S8), shown as what a save stores
        [31.616, null, 29.146, 29.146, true, false],
      ]);
      expect(bulkGateway.loadRowCosts.mock.calls[0][1]).toEqual([
        { itemId: ITEM, uomId: BOX, mrp: 250, salePrice: null },
        { itemId: ITEM, uomId: PC, mrp: null, salePrice: null },
      ]);
      expect(gateway.tracksMrp).toHaveBeenCalledWith(prisma, ITEM, COMPANY, BRANCH, TODAY);
    });

    it("point 3 (S8): a stock MRP the main row answers for shows ITS stock cost, never the main row's", async () => {
      gateway.tracksMrp.mockResolvedValue(true);
      // only the headline row (cost 3270) is stored; MRP 300 is in stock with no row of its own
      gateway.priceRows.mockResolvedValue([priceRow()]);
      const line = {
        lineNo: 1,
        uomId: BOX,
        unitName: 'BOX',
        salePrice: null,
        priceScope: 'BRANCH',
        bucketId: IPM,
        minPrice: 0,
        roundOff: 1,
        taxPerc: 18,
        levels: [1, 2, 3, 4].map((level) => ({ level, price: level === 1 ? 3600 : 0 })),
      };
      bulk.listPrices.mockResolvedValue({
        items: [
          { ...line, stockQty: 4, mrp: 300, maxPrice: 4600, priceSource: 'MASTER', costRate: 236, costWot: 200, costBasis: 'MRP' },
          { ...line, lineNo: 2, stockQty: 0, mrp: 400, maxPrice: 4600, priceSource: 'MASTER', costRate: 3270, costWot: 2771, costBasis: 'PRICE_ROW' },
        ],
        meta: {},
      });
      bulkGateway.loadRowCosts.mockResolvedValue([
        { costRate: 236, stockCostWot: 200 },
        // an MRP with no lot (U2): no stock cost
        { costRate: 3270, stockCostWot: null },
      ]);
      const view = await service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH });
      expect(view.units.map((u) => [u.mrp, u.rowCost, u.rowCostWot, u.stockCost, u.cardCost])).toEqual([
        [300, null, null, 236, 236],
        [400, null, null, null, 0],
      ]);
    });

    it('404 LOOKUP_ITEM_NOT_FOUND for an item not there', async () => {
      costGateway.findItem.mockResolvedValue(null);
      expect(
        await refusalOf(
          service.getWithRates({ itemId: ITEM, companyId: COMPANY, branchId: BRANCH }),
        ),
      ).toMatchObject({ status: 404, codes: ['LOOKUP_ITEM_NOT_FOUND'] });
    });
  });
});
