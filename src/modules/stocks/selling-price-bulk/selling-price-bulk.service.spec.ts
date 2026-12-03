import { ArgumentsHost, HttpException, Logger } from '@nestjs/common';
import { exclusiveOfTax } from './selling-price-math.helper';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { AppSettingValueService } from '../../settings/appSettings/app-setting-value.service';
import { SellingPriceBulkService } from './selling-price-bulk.service';
import { SellingPriceBulkExceptionFilter } from './selling-price-bulk-exception.filter';
import {
  PriceBucketGateway,
  type BucketPriceCandidate,
  type RowCost,
} from './price-bucket.gateway';
import { resolveBelowCostAction, resolveBelowCostPolicy } from './below-cost-policy.helper';
import type { PriceMasterWriter } from '../../Inventory/item-price-log/price-master-writer.service';
import { recomputeLevel } from './selling-price-math.helper';
import type { SaveSellingPriceBulkDto } from './dto/save-selling-price-bulk.dto';
import type {
  BelowCostPolicy,
  SellingPriceProblem,
  SellingPriceSavedRow,
} from './types/selling-price-bulk.types';

const COMPANY_ID = '01000000-0000-7000-8000-0000000000c1';
const BRANCH_ID = '01000000-0000-7000-8000-0000000000b1';
const USER_ID = '01000000-0000-7000-8000-0000000000a1';
/** An item whose stock track policy tracks MRP. */
const BUCKET_ITEM = '01000000-0000-7000-8000-000000000001';
/** An item whose policy tracks neither dimension: its only price is the headline. */
const HEADLINE_ITEM = '01000000-0000-7000-8000-000000000002';
const UOM_ID = '01000000-0000-7000-8000-000000000011';
const TAX_ID = '01000000-0000-7000-8000-000000000031';
const OLD_TAX_ID = '01000000-0000-7000-8000-000000000032';
const IPM_ID = '01000000-0000-7000-8000-000000000041';
/** The database's calendar (notes 140 A): today and the latest day a price may start. */
const TODAY = '2026-06-15';
const LATEST = '2027-06-15';

/** 118 at 18% is exactly 100 without tax, so nothing here rests on rounding. */
const PRICE = 118;
const TAX_PERC = 18;
const COST = 95;

const engineError = (sqlState: string, message: string) =>
  Object.assign(new Error('Raw query failed'), {
    code: 'P2010',
    meta: { code: sqlState, message },
  });

const problem = (
  overrides: Partial<SellingPriceProblem> & Pick<SellingPriceProblem, 'verdict'>,
): SellingPriceProblem => ({
  lineNo: 1,
  itemId: BUCKET_ITEM,
  itemCode: 'SALT',
  itemName: 'Salt 1 Kg',
  uomId: UOM_ID,
  bucketId: null,
  level: 1,
  message: 'Q26 said so',
  ...overrides,
});

describe('SellingPriceBulkService', () => {
  let service: SellingPriceBulkService;
  let tx: {
    itemMaster: { findMany: jest.Mock };
    itemTaxHistory: { findMany: jest.Mock };
    taxRateMaster: { findMany: jest.Mock };
  };
  let prisma: { $transaction: jest.Mock; $queryRaw: jest.Mock };
  let auditLogService: { logEntityChange: jest.Mock };
  let requestContext: {
    getUserId: jest.Mock;
    getUserType: jest.Mock;
    getDeviceId: jest.Mock;
    getBranchId: jest.Mock;
    getCompanyId: jest.Mock;
  };
  let appSettingValueService: { resolveEffective: jest.Mock };
  let gateway: {
    listPrices: jest.Mock;
    listBuckets: jest.Mock;
    loadRowCosts: jest.Mock;
    snapshotRows: jest.Mock;
    validateRows: jest.Mock;
    findBucketRowForUpdate: jest.Mock;
    findPriceRows: jest.Mock;
    lockPriceKeys: jest.Mock;
    lockPriceRows: jest.Mock;
    listNoStock: jest.Mock;
    calendar: jest.Mock;
    // Change Selling Price P1.
    listPriceLines: jest.Mock;
    priceLevels: jest.Mock;
    otherBranchStockCosts: jest.Mock;
    branchProblems: jest.Mock;
    branchLabels: jest.Mock;
    branchOfCompany: jest.Mock;
    taxNames: jest.Mock;
    userBranchId: jest.Mock;
    lockPriceRow: jest.Mock;
    liveOwnRowsOfKey: jest.Mock;
    priceAfterRemoval: jest.Mock;
  };
  /** Notes 144 — S2 / S3 and the period writes live on the price writer now. */
  let writer: {
    updateBucketPrice: jest.Mock;
    insertBucketPrice: jest.Mock;
    closePriceRowBefore: jest.Mock;
    insertSplitPrice: jest.Mock;
    softDeletePriceRow: jest.Mock;
    extendPriceRowTo: jest.Mock;
  };

  /** The setting, as resolveEffective hands the whole catalog back. */
  const settingIs = (value: string | null) =>
    appSettingValueService.resolveEffective.mockResolvedValue([
      { asdKey: 'sales.something_else', value: 'x' },
      { asdKey: 'inventory.below_cost_price', value },
    ]);

  beforeEach(() => {
    tx = {
      itemMaster: {
        findMany: jest.fn().mockResolvedValue([
          {
            itemId: BUCKET_ITEM,
            itemCode: 'SALT',
            itemNameEn: 'Salt 1 Kg',
            itemDefaultTaxId: TAX_ID,
            itemInclTax: true,
          },
          {
            itemId: HEADLINE_ITEM,
            itemCode: 'RICE',
            itemNameEn: 'Rice 25 Kg',
            itemDefaultTaxId: TAX_ID,
            itemInclTax: true,
          },
        ]),
      },
      itemTaxHistory: { findMany: jest.fn().mockResolvedValue([]) },
      taxRateMaster: {
        findMany: jest.fn().mockResolvedValue([
          {
            taxId: TAX_ID,
            taxRatePerc: TAX_PERC,
            taxCessBasis: 'NONE',
            taxAcessBasis: 'NONE',
          },
        ]),
      },
    };
    prisma = {
      $transaction: jest
        .fn()
        .mockImplementation((callback: (client: unknown) => unknown) => callback(tx)),
      // The rights read (Edit on menu 30) and the origin menu's name.
      $queryRaw: jest.fn((strings: TemplateStringsArray) =>
        Promise.resolve(
          strings.join('?').includes('fixed.menu_master')
            ? [{ menu_name: 'Sales Entry' }]
            : [{ um_can_view: true, um_can_edit: true }],
        ),
      ),
    };
    auditLogService = { logEntityChange: jest.fn().mockResolvedValue(undefined) };
    requestContext = {
      getUserId: jest.fn().mockReturnValue(USER_ID),
      // HQ by default; the 403 tests set it back to the seeded 'USER'.
      getUserType: jest.fn().mockReturnValue('ADMIN'),
      getDeviceId: jest.fn().mockReturnValue(null),
      // P1 §4.6 — the login's own (device) branch.
      getBranchId: jest.fn().mockReturnValue(BRANCH_ID),
      // CSP test fixes S3 — the company this login works in.
      getCompanyId: jest.fn().mockReturnValue(COMPANY_ID),
    };
    appSettingValueService = { resolveEffective: jest.fn() };
    settingIs('warning');
    gateway = {
      listPrices: jest.fn(),
      listBuckets: jest.fn(),
      // One RowCost per payload row: BUCKET_ITEM tracks MRP, HEADLINE_ITEM
      // tracks nothing; both cost COST, both units are the item's own.
      loadRowCosts: jest.fn(
        (_tx: unknown, rows: Array<{ itemId: string }>): Promise<RowCost[]> =>
          Promise.resolve(
            rows.map((row) => ({
              itemCode: row.itemId === BUCKET_ITEM ? 'SALT' : 'RICE',
              itemName: row.itemId === BUCKET_ITEM ? 'Salt 1 Kg' : 'Rice 25 Kg',
              uomBelongs: true,
              trackMrp: row.itemId === BUCKET_ITEM,
              trackSalePrice: false,
              costRate: COST,
              costWot: COST / 1.18,
              costBasis: 'ITEM',
              // P1 / review S1: COST is the stock cost (what the stock-first figure was); the
              // reader answers it without GST (2026-11-27), the judge adds the item's 18 % back.
              stockCostWot: COST / 1.18,
              stockCostBasis: 'ITEM',
              minPrice: 0,
            })),
          ),
      ),
      // Every snapshot is the stored row, as to_jsonb would give it.
      snapshotRows: jest.fn((_tx: unknown, ids: string[]) =>
        Promise.resolve(
          new Map(
            ids.map((id) => [
              id,
              { ipm_id: id, ipm_item_id: BUCKET_ITEM, ipm_bucket_mrp: 120, ipm_bucket_sp: null },
            ]),
          ),
        ),
      ),
      validateRows: jest.fn().mockReturnValue([]),
      // A FAITHFUL fake of S1: it searches AT THE TARGET SCOPE, so a search at
      // BRANCH scope cannot find a chain row. Everything the scope tests assert
      // about S2-vs-S3 rests on this being the real predicate.
      findBucketRowForUpdate: jest
        .fn()
        .mockImplementation(
          (_tx, candidate: { loadedScope?: string }, scope: { targetScope: string }) =>
            Promise.resolve(scope.targetScope === candidate.loadedScope ? { ipmId: IPM_ID } : null),
        ),
      listNoStock: jest.fn().mockResolvedValue([]),
      // P2 review S5 / N1 — the sorted locks at the start of every write (no row found: keys only).
      findPriceRows: jest.fn().mockResolvedValue([]),
      lockPriceKeys: jest.fn().mockResolvedValue(undefined),
      lockPriceRows: jest.fn().mockResolvedValue(undefined),
      // A save with no effectiveFrom starts today, and runs exactly as before.
      calendar: jest.fn().mockResolvedValue({ today: TODAY, latest: LATEST }),
      listPriceLines: jest.fn(),
      priceLevels: jest.fn().mockResolvedValue([
        { level: 1, name: 'WS', active: true },
        { level: 2, name: 'RET', active: true },
        { level: 3, name: 'BWH', active: false },
        { level: 4, name: 'HOT', active: false },
      ]),
      // No other branch reads a CHAIN line unless a test says so.
      otherBranchStockCosts: jest.fn((_tx: unknown, args: { probes: unknown[] }) =>
        Promise.resolve(args.probes.map(() => [])),
      ),
      // The real rule (no `this` in it).
      branchProblems: jest.fn((candidates: never, branches: never, opts: never) =>
        PriceBucketGateway.prototype.branchProblems.call({}, candidates, branches, opts),
      ),
      branchLabels: jest.fn((_tx: unknown, ids: string[]) =>
        Promise.resolve(new Map(ids.map((id) => [id.toLowerCase(), 'Acme CBE']))),
      ),
      // S3b: every branch sent is the company's own unless a test says otherwise.
      branchOfCompany: jest.fn().mockResolvedValue(true),
      taxNames: jest.fn().mockResolvedValue(new Map()),
      userBranchId: jest.fn().mockResolvedValue(null),
      lockPriceRow: jest.fn(),
      liveOwnRowsOfKey: jest.fn(),
      priceAfterRemoval: jest.fn(),
    };
    writer = {
      updateBucketPrice: jest.fn().mockResolvedValue(IPM_ID),
      insertBucketPrice: jest.fn().mockResolvedValue(IPM_ID),
      closePriceRowBefore: jest.fn().mockResolvedValue(undefined),
      insertSplitPrice: jest.fn().mockResolvedValue(IPM_ID),
      softDeletePriceRow: jest.fn().mockResolvedValue(undefined),
      extendPriceRowTo: jest.fn().mockResolvedValue(undefined),
    };
    service = new SellingPriceBulkService(
      prisma as unknown as PrismaService,
      auditLogService as unknown as AuditLogService,
      requestContext as unknown as RequestContextService,
      appSettingValueService as unknown as AppSettingValueService,
      gateway as unknown as PriceBucketGateway,
      writer as unknown as PriceMasterWriter,
    );
  });

  /**
   * The fake S1 above matches on `loadedScope`, which the service does not put
   * on the candidate — so the test payload smuggles it through the row and the
   * service copies nothing of the sort. Instead the fake is re-armed per test
   * with the scope the row was loaded at.
   */
  const s1Finds = (loadedScope: 'BRANCH' | 'CHAIN' | null) =>
    gateway.findBucketRowForUpdate.mockImplementation(
      (_tx, _candidate, scope: { targetScope: string }) =>
        Promise.resolve(scope.targetScope === loadedScope ? { ipmId: IPM_ID } : null),
    );

  const bucketRow = (overrides: Record<string, unknown> = {}) => ({
    lineNo: 1,
    itemId: BUCKET_ITEM,
    uomId: UOM_ID,
    // An MRP on an MRP-tracked item is what makes this a bucket row.
    mrp: 120,
    salePrice: null,
    levels: [{ level: 1, price: PRICE }],
    ...overrides,
  });

  const headlineRow = (overrides: Record<string, unknown> = {}) => ({
    lineNo: 2,
    itemId: HEADLINE_ITEM,
    uomId: UOM_ID,
    // Neither dimension: the headline row, key (-1, -1) of the same table.
    mrp: null,
    salePrice: null,
    levels: [{ level: 1, price: PRICE }],
    ...overrides,
  });

  const payload = (overrides: Partial<SaveSellingPriceBulkDto> = {}): SaveSellingPriceBulkDto =>
    ({
      companyId: COMPANY_ID,
      branchId: BRANCH_ID,
      scope: 'BRANCH',
      rows: [bucketRow()],
      userId: USER_ID,
      ...overrides,
    }) as unknown as SaveSellingPriceBulkDto;

  // ── Qty-wise Prices plan 2026-11-05 §4.6 items 1–2 — the split save ────────
  describe('prepareBulk / writeBulkInTx (menu 244 runs them in its own transaction)', () => {
    const ctx = { actor: USER_ID, policy: 'warning' as BelowCostPolicy };

    it('prepareBulk checks and writes nothing; it hands back below cost for the caller', async () => {
      gateway.validateRows.mockReturnValue([problem({ verdict: 'BELOW_COST' })]);
      const prepared = await service.prepareBulk(tx as never, payload(), ctx);

      expect(prepared.belowCost).toHaveLength(1);
      expect(prepared.candidates).toHaveLength(1);
      expect(prepared.from).toBe(TODAY);
      expect(writer.updateBucketPrice).not.toHaveBeenCalled();
      expect(writer.insertBucketPrice).not.toHaveBeenCalled();
      expect(auditLogService.logEntityChange).not.toHaveBeenCalled();
    });

    it('prepareBulk still refuses above MRP / below min always, and below cost under restrict', async () => {
      gateway.validateRows.mockReturnValue([problem({ verdict: 'BELOW_MIN' })]);
      await expect(service.prepareBulk(tx as never, payload(), ctx)).rejects.toBeInstanceOf(
        HttpException,
      );
      gateway.validateRows.mockReturnValue([problem({ verdict: 'BELOW_COST' })]);
      await expect(
        service.prepareBulk(tx as never, payload(), { ...ctx, policy: 'restrict' }),
      ).rejects.toBeInstanceOf(HttpException);
    });

    it('writeBulkInTx writes the prepared rows with the via note and answers as saveBulk does', async () => {
      s1Finds('BRANCH');
      const prepared = await service.prepareBulk(
        tx as never,
        payload({ rows: [bucketRow({ priceScope: 'BRANCH' })] as never }),
        ctx,
      );
      const result = await service.writeBulkInTx(tx as never, prepared, {
        confirmed: false,
        via: 'via Qty-wise Prices (menu 244)',
        policy: 'warning',
      });

      expect(result).toMatchObject({ saved: 1, needsConfirm: false, belowCostPolicy: 'warning' });
      const [, , , origin] = writer.updateBucketPrice.mock.calls[0];
      expect(origin).toMatchObject({ reason: 'via Qty-wise Prices (menu 244)' });
      expect(auditLogService.logEntityChange).toHaveBeenCalledTimes(1);
    });

    it("carries the Rule and a typed MRP onto the candidate only when sent (menu 30's is unchanged)", async () => {
      const plain = await service.prepareBulk(
        tx as never,
        payload({ rows: [headlineRow()] as never }),
        ctx,
      );
      expect(plain.candidates[0]).not.toHaveProperty('profitType');
      expect(plain.candidates[0]).not.toHaveProperty('maxPrice');

      const sent = await service.prepareBulk(
        tx as never,
        payload({ rows: [headlineRow({ profitType: 'By Rs', maxPrice: 150 })] as never }),
        ctx,
      );
      expect(sent.candidates[0]).toMatchObject({ profitType: 'By Rs', maxPrice: 150, mrp: null });
    });

    it('menu 244 options (C-a / C-c): activeLevels reach Q26; keepCost replaces a keyed cost', async () => {
      await service.prepareBulk(tx as never, payload({ rows: [headlineRow()] as never }), {
        ...ctx,
        activeLevels: [1, 2],
      });
      // P1: the level short names ride along for the problems' params.
      expect(gateway.validateRows.mock.calls[0][2]).toMatchObject({ activeLevels: [1, 2] });

      const keepCost = jest.fn().mockReturnValue({ costRate: 95.004567, costWot: 80.512345 });
      const kept = await service.prepareBulk(
        tx as never,
        payload({ rows: [headlineRow({ costPrice: 95 })] as never }),
        { ...ctx, keepCost },
      );
      expect(keepCost).toHaveBeenCalledWith(0, expect.objectContaining({ costPrice: 95 }), {
        mrp: null,
        salePrice: null,
      });
      expect(kept.candidates[0]).toMatchObject({ costRate: 95.004567, costWot: 80.512345 });

      // null keeps the keyed cost (a real change); a row without costPrice is never asked
      keepCost.mockReset().mockReturnValue(null);
      const typed = await service.prepareBulk(
        tx as never,
        payload({ rows: [headlineRow({ costPrice: 99 })] as never }),
        { ...ctx, keepCost },
      );
      await service.prepareBulk(tx as never, payload({ rows: [headlineRow()] as never }), {
        ...ctx,
        keepCost,
      });
      expect(keepCost).toHaveBeenCalledTimes(1);
      expect(typed.candidates[0]).toMatchObject({ costRate: 99, costWot: exclusiveOfTax(99, TAX_PERC) });

      // menu 30 / Quick Rate pass none: Q26 judges the company's ACTIVE levels (review S4, 11-24)
      gateway.validateRows.mockClear();
      await service.prepareBulk(tx as never, payload({ rows: [headlineRow()] as never }), ctx);
      expect(gateway.validateRows.mock.calls[0][2]).toHaveProperty('activeLevels');
    });
  });

  // ── one price table: no fan-out ─────────────────────────────────────────
  describe('one price table — plan-nestjs-one-price-table.md §5', () => {
    it('saves a bucket row and a headline row through the SAME statements', async () => {
      const result = await service.saveBulk(payload({ rows: [bucketRow(), headlineRow()] }));

      expect(writer.insertBucketPrice).toHaveBeenCalledTimes(2);
      const [bucket, headline] = writer.insertBucketPrice.mock.calls.map(
        (call) => call[1] as BucketPriceCandidate,
      );
      expect(bucket).toMatchObject({ itemId: BUCKET_ITEM, mrp: 120, salePrice: null });
      expect(headline).toMatchObject({ itemId: HEADLINE_ITEM, mrp: null, salePrice: null });
      // The key is kept for one release and is always 0: there is no fan-out.
      expect(result).toMatchObject({ saved: 2, masterRowsSaved: 0 });
    });

    it("blanks an MRP the item's policy does not track — the row is the headline", async () => {
      await service.saveBulk(payload({ rows: [headlineRow({ mrp: 45 })] }));

      expect(writer.insertBucketPrice.mock.calls[0][1]).toMatchObject({
        itemId: HEADLINE_ITEM,
        mrp: null,
      });
    });

    it('treats an MRP of 0 on a tracked item as no MRP, never a bucket of its own', async () => {
      await service.saveBulk(payload({ rows: [bucketRow({ mrp: 0 })] }));

      expect(writer.insertBucketPrice.mock.calls[0][1]).toMatchObject({ mrp: null });
    });

    it('costs every row in the transaction before its levels are recomputed', async () => {
      await service.saveBulk(payload({ rows: [bucketRow(), headlineRow()] }));

      expect(gateway.loadRowCosts).toHaveBeenCalledWith(
        tx,
        [
          { itemId: BUCKET_ITEM, uomId: UOM_ID, mrp: 120, salePrice: null },
          { itemId: HEADLINE_ITEM, uomId: UOM_ID, mrp: null, salePrice: null },
        ],
        COMPANY_ID,
        BRANCH_ID,
        // Starts today: no scheduled day to cost as of (notes 140 A).
        undefined,
        // 2026-11-27 — the save's own tax, so the stock-first cost is made WITH GST on it.
        expect.any(Map),
      );
      const taxes = gateway.loadRowCosts.mock.calls[0][5] as Map<string, { taxPerc: number }>;
      expect(taxes.get(BUCKET_ITEM)?.taxPerc).toBe(TAX_PERC);
      // S2 / S3 store the cost the row was priced against.
      expect(writer.insertBucketPrice.mock.calls[0][1]).toMatchObject({ costRate: COST });
    });

    it('notes 147 B — a keyed costPrice is the row cost: stored, w/o tax by its tax, and the markup base', async () => {
      await service.saveBulk(payload({ rows: [headlineRow({ costPrice: 100 })] }));

      const candidate = writer.insertBucketPrice.mock.calls[0][1] as BucketPriceCandidate;
      expect(candidate).toMatchObject({ costRate: 100, costWot: exclusiveOfTax(100, TAX_PERC) });
      // 118 on a cost of 100 is 18 % — not against the grid's COST.
      expect(candidate.levels[0]).toMatchObject({ price: PRICE, markupPerc: 18 });
    });

    it('notes 147 B — a null costPrice is no costPrice: the cost the grid showed, as before', async () => {
      await service.saveBulk(payload({ rows: [headlineRow({ costPrice: null })] }));

      expect(writer.insertBucketPrice.mock.calls[0][1]).toMatchObject({ costRate: COST });
    });

    it('notes 147 B — judges below cost against the keyed cost', async () => {
      await service.saveBulk(payload({ rows: [headlineRow({ costPrice: PRICE + 10 })] }));

      // Q26's verdicts read candidate.costRate (price-bucket.gateway validateRows).
      const [candidates] = gateway.validateRows.mock.calls[0] as [BucketPriceCandidate[]];
      expect(candidates[0].costRate).toBe(PRICE + 10);
    });

    it('notes 147 B — each saved row says what its cost reads as now, re-read after the write', async () => {
      gateway.loadRowCosts.mockImplementationOnce((_tx: unknown, rows: Array<{ itemId: string }>) =>
        Promise.resolve(
          rows.map(() => ({
            itemCode: 'RICE',
            itemName: 'Rice 25 Kg',
            uomBelongs: true,
            trackMrp: false,
            trackSalePrice: false,
            costRate: COST,
            costWot: COST / 1.18,
            costBasis: 'ITEM',
            minPrice: 0,
          })),
        ),
      );
      gateway.loadRowCosts.mockImplementationOnce((_tx: unknown, rows: Array<{ itemId: string }>) =>
        Promise.resolve(
          rows.map(() => ({
            itemCode: 'RICE',
            itemName: 'Rice 25 Kg',
            uomBelongs: true,
            trackMrp: false,
            trackSalePrice: false,
            costRate: 100,
            costWot: 84.745763,
            costBasis: 'PRICE_ROW',
            minPrice: 0,
          })),
        ),
      );

      const result = await service.saveBulk(payload({ rows: [headlineRow({ costPrice: 100 })] }));

      expect(gateway.loadRowCosts).toHaveBeenCalledTimes(2);
      expect(result.rows[0]).toMatchObject({
        costRate: 100,
        costWot: 84.745763,
        costBasis: 'PRICE_ROW',
      });
    });

    it('refuses two rows that price one bucket at one scope, naming both lines', async () => {
      // Two MRPs of an untracked item ARE one price once blanked.
      const attempt = service.saveBulk(
        payload({
          rows: [headlineRow({ lineNo: 1, mrp: 40 }), headlineRow({ lineNo: 2, mrp: 45 })],
        }),
      );

      await expect(attempt).rejects.toMatchObject({ status: 422 });
      await attempt.catch((error: HttpException) => {
        const body = error.getResponse() as { errors: { message: string }[] };
        expect(body.errors[0].message).toContain('Lines 1 and 2');
      });
      expect(writer.insertBucketPrice).not.toHaveBeenCalled();
    });

    it("refuses a unit that is not one of the item's, before any write", async () => {
      gateway.loadRowCosts.mockImplementationOnce((_tx: unknown, rows: unknown[]) =>
        Promise.resolve(rows.map(() => ({ uomBelongs: false }))),
      );

      await expect(service.saveBulk(payload())).rejects.toMatchObject({ status: 422 });
      expect(writer.insertBucketPrice).not.toHaveBeenCalled();
    });

    it('addresses the row by key and scope, not by bucketId — a stale id cannot redirect a save', async () => {
      await service.saveBulk(payload({ rows: [headlineRow({ bucketId: IPM_ID })] }));

      expect(gateway.findBucketRowForUpdate).toHaveBeenCalledTimes(1);
      expect(writer.insertBucketPrice).toHaveBeenCalledTimes(1);
    });
  });

  // ── §5.5 the scope switch ─────────────────────────────────────────────────
  describe('scope resolution — §5.5, one case per row of the table', () => {
    it('row 1 · This branch over a BRANCH row issues S2', async () => {
      s1Finds('BRANCH');

      await service.saveBulk(payload({ rows: [bucketRow({ priceScope: 'BRANCH' })] }));

      expect(writer.updateBucketPrice).toHaveBeenCalledTimes(1);
      expect(writer.insertBucketPrice).not.toHaveBeenCalled();
    });

    it('row 2 · This branch over a CHAIN row issues S3, and says it created an override', async () => {
      s1Finds('CHAIN');

      await service.saveBulk(payload({ rows: [bucketRow({ priceScope: 'CHAIN' })] }));

      // The chain row exists and S1 would have found it at CHAIN scope. It was
      // searched for at BRANCH scope instead, found nothing, and inserted —
      // which is the whole of "the chain row is untouched and other branches
      // keep it".
      expect(writer.updateBucketPrice).not.toHaveBeenCalled();
      expect(writer.insertBucketPrice).toHaveBeenCalledTimes(1);
      expect(writer.insertBucketPrice.mock.calls[0][2]).toMatchObject({
        targetScope: 'BRANCH',
        targetBranchId: BRANCH_ID,
        createsBranchOverride: true,
      });
    });

    it('row 3 · All branches over a CHAIN row issues S2 against the chain row', async () => {
      s1Finds('CHAIN');

      await service.saveBulk(
        payload({ scope: 'CHAIN', rows: [bucketRow({ priceScope: 'CHAIN' })] }),
      );

      expect(writer.updateBucketPrice).toHaveBeenCalledTimes(1);
      expect(gateway.findBucketRowForUpdate.mock.calls[0][2]).toMatchObject({
        targetScope: 'CHAIN',
        targetBranchId: null,
      });
    });

    it('row 4 · All branches over a BRANCH row updates the override and does not promote it', async () => {
      s1Finds('BRANCH');

      await service.saveBulk(
        payload({ scope: 'CHAIN', rows: [bucketRow({ priceScope: 'BRANCH' })] }),
      );

      expect(writer.updateBucketPrice).toHaveBeenCalledTimes(1);
      expect(gateway.findBucketRowForUpdate.mock.calls[0][2]).toMatchObject({
        targetScope: 'BRANCH',
        switchIgnored: true,
      });
    });
  });

  // ── §5.5 the HQ check ─────────────────────────────────────────────────────
  // ── CSP test fixes (owner 2026-12-03, "all recommended") ─────────────────
  describe('CSP test fixes 2026-12-03 — S1 zero prices, S2 above a plain MRP, S3 the company', () => {
    const OTHER_COMPANY = '01000000-0000-7000-8000-0000000000c2';

    /** The refusal a call throws: HTTP status and its errors[]. */
    const refusal = async (call: Promise<unknown>) => {
      try {
        await call;
      } catch (error) {
        const http = error as HttpException;
        const body = http.getResponse() as { errors: Array<Record<string, unknown>> };
        return { status: http.getStatus(), errors: body.errors };
      }
      throw new Error('expected a refusal');
    };

    /** The headline item's row costs with a stored MRP (ipm_max_price of its line). */
    const storedMrp = (mrp: number | null, extra: Record<string, unknown> = {}) => {
      const base = gateway.loadRowCosts.getMockImplementation()!;
      gateway.loadRowCosts.mockImplementation(async (...args: unknown[]) =>
        ((await base(...(args as [never, never]))) as RowCost[]).map((cost, index) => ({
          ...cost,
          unitName: 'PCS',
          ...((args[1] as Array<{ itemId: string }>)[index].itemId === HEADLINE_ITEM
            ? { storedMaxPrice: mrp, ...extra }
            : {}),
        })),
      );
    };

    beforeEach(() => settingIs('allow'));

    describe('S3 — the company this login works in (Q8)', () => {
      it('refuses a save for another company with 403 AUTH_COMPANY_NOT_ALLOWED, before any read', async () => {
        const out = await refusal(service.saveBulk(payload({ companyId: OTHER_COMPANY })));
        expect(out.status).toBe(403);
        expect(out.errors).toEqual([
          expect.objectContaining({ field: 'companyId', code: 'AUTH_COMPANY_NOT_ALLOWED' }),
        ]);
        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(appSettingValueService.resolveEffective).not.toHaveBeenCalled();
        expect(writer.updateBucketPrice).not.toHaveBeenCalled();
      });

      it('refuses every route when the login works in no company (no home company, none picked)', async () => {
        requestContext.getCompanyId.mockReturnValue(null);
        const out = await refusal(service.saveBulk(payload()));
        // Review R2 — its own field, so its own wording ("Your login has no company").
        expect(out).toMatchObject({
          status: 403,
          errors: [{ field: 'usrCompanyId', code: 'AUTH_COMPANY_NOT_ALLOWED' }],
        });
        expect(String(out.errors[0].message)).toContain('no company');
        await expect(
          service.listBuckets(BUCKET_ITEM, { companyId: COMPANY_ID, branchId: BRANCH_ID }),
        ).rejects.toMatchObject({ status: 403 });
        await expect(service.cancelSchedule(IPM_ID)).rejects.toMatchObject({ status: 403 });
        expect(prisma.$transaction).not.toHaveBeenCalled();
      });

      it('takes the company in any letter case (the X-Company-Id / token company as stored)', async () => {
        requestContext.getCompanyId.mockReturnValue(COMPANY_ID.toUpperCase());
        await expect(service.saveBulk(payload())).resolves.toMatchObject({ saved: 1 });
      });

      it.each([
        ['the grid', (q: { companyId: string; branchId: string }) => service.listPriceLines(q)],
        ['F12 buckets', (q: { companyId: string; branchId: string }) => service.listBuckets(BUCKET_ITEM, q)],
        ['the schedule list', (q: { companyId: string; branchId: string }) => service.listSchedule(q)],
        [
          'Back to all branches',
          (q: { companyId: string; branchId: string }) => service.backToAllBranches({ ...q, ipmId: IPM_ID }),
        ],
      ])('refuses %s for another company, nothing read', async (_label, call) => {
        // Every right granted (Back to all branches also needs Delete): the company is what refuses.
        prisma.$queryRaw.mockResolvedValue([{ um_can_view: true, um_can_edit: true, um_can_delete: true }]);
        const out = await refusal(call({ companyId: OTHER_COMPANY, branchId: BRANCH_ID }));
        expect(out).toMatchObject({ status: 403, errors: [{ field: 'companyId', code: 'AUTH_COMPANY_NOT_ALLOWED' }] });
        expect(gateway.listPriceLines).not.toHaveBeenCalled();
        expect(gateway.listBuckets).not.toHaveBeenCalled();
        expect(gateway.lockPriceRow).not.toHaveBeenCalled();
      });

      /** The row a cancel names: its owner read without a lock (D4), then the same row locked. */
      const scheduled = (row: Record<string, unknown> | null) => {
        const scheduledRowOwner = jest.fn().mockResolvedValue(
          row && { companyId: row.companyId, branchId: row.branchId, isDeleted: row.isDeleted },
        );
        const lockScheduledRow = jest.fn().mockResolvedValue(row);
        Object.assign(gateway, { scheduledRowOwner, lockScheduledRow });
        return { scheduledRowOwner, lockScheduledRow };
      };

      it("cancel (R7): another company's row answers exactly like a missing id — 404, no company in it", async () => {
        scheduled(null);
        const missing = await refusal(service.cancelSchedule(IPM_ID));
        const { lockScheduledRow } = scheduled({
          ipmId: IPM_ID, companyId: OTHER_COMPANY, branchId: null, isDeleted: false, started: false,
          effectiveFrom: LATEST, effectiveTo: '9999-12-31',
        });
        const other = await refusal(service.cancelSchedule(IPM_ID));
        expect(other).toEqual(missing);
        expect(other).toMatchObject({ status: 404, errors: [{ field: 'ipmId', code: 'STOCK_PRICE_SCHEDULE_NOT_FOUND' }] });
        expect(JSON.stringify(other)).not.toContain(OTHER_COMPANY);
        // D4 — decided on the plain read: another company's row is never locked.
        expect(lockScheduledRow).not.toHaveBeenCalled();
        expect(writer.softDeletePriceRow).not.toHaveBeenCalled();
      });

      it("cancel (R3): a row every company reads, at another company's branch, is the same 404, never locked", async () => {
        gateway.branchOfCompany.mockResolvedValue(false);
        const { lockScheduledRow } = scheduled({
          ipmId: IPM_ID, companyId: null, branchId: '01000000-0000-7000-8000-0000000000b9', isDeleted: false,
          started: false, effectiveFrom: LATEST, effectiveTo: '9999-12-31',
        });
        const out = await refusal(service.cancelSchedule(IPM_ID));
        expect(out).toMatchObject({ status: 404, errors: [{ field: 'ipmId', code: 'STOCK_PRICE_SCHEDULE_NOT_FOUND' }] });
        expect(gateway.branchOfCompany).toHaveBeenCalledWith(tx, COMPANY_ID, '01000000-0000-7000-8000-0000000000b9');
        expect(lockScheduledRow).not.toHaveBeenCalled();
        expect(writer.softDeletePriceRow).not.toHaveBeenCalled();
      });

      it("cancel (R3 / D4): a shared row at one of this company's branches is locked, then meets the next rule", async () => {
        const { scheduledRowOwner, lockScheduledRow } = scheduled({
          ipmId: IPM_ID, companyId: null, branchId: BRANCH_ID, isDeleted: false, started: true,
          effectiveFrom: TODAY, effectiveTo: '9999-12-31',
        });
        await expect(service.cancelSchedule(IPM_ID)).rejects.toMatchObject({ status: 409 });
        expect(scheduledRowOwner).toHaveBeenCalledWith(tx, IPM_ID);
        expect(lockScheduledRow).toHaveBeenCalledWith(tx, IPM_ID);
        expect(scheduledRowOwner.mock.invocationCallOrder[0]).toBeLessThan(lockScheduledRow.mock.invocationCallOrder[0]);
      });

      it('cancel: a row every company reads (no company of its own) passes the company check', async () => {
        scheduled({
          ipmId: IPM_ID, companyId: null, branchId: null, isDeleted: false, started: true,
          effectiveFrom: TODAY, effectiveTo: '9999-12-31',
        });
        // Past the company check, it meets the next rule: already in force.
        await expect(service.cancelSchedule(IPM_ID)).rejects.toMatchObject({ status: 409 });
      });

      it('cancel (D4): an own row deleted between the read and the lock is the same 404', async () => {
        const { lockScheduledRow } = scheduled({
          ipmId: IPM_ID, companyId: COMPANY_ID, branchId: null, isDeleted: false, started: false,
          effectiveFrom: LATEST, effectiveTo: '9999-12-31',
        });
        lockScheduledRow.mockResolvedValue({
          ipmId: IPM_ID, companyId: COMPANY_ID, branchId: null, isDeleted: true, started: false,
          effectiveFrom: LATEST, effectiveTo: '9999-12-31',
        });
        await expect(service.cancelSchedule(IPM_ID)).rejects.toMatchObject({ status: 404 });
        expect(writer.softDeletePriceRow).not.toHaveBeenCalled();
      });
    });

    describe('S3b — the branch must be one of the allowed company\'s own', () => {
      const OTHER_BRANCH = '01000000-0000-7000-8000-0000000000b9';

      it('refuses a save whose branch is another company\'s with 403 AUTH_BRANCH_NOT_ALLOWED, nothing read', async () => {
        gateway.branchOfCompany.mockResolvedValue(false);
        const out = await refusal(service.saveBulk(payload({ branchId: OTHER_BRANCH })));
        expect(out.status).toBe(403);
        expect(out.errors).toEqual([
          expect.objectContaining({ field: 'branchId', code: 'AUTH_BRANCH_NOT_ALLOWED' }),
        ]);
        expect(String(out.errors[0].message)).toContain(OTHER_BRANCH);
        expect(gateway.branchOfCompany).toHaveBeenCalledWith(prisma, COMPANY_ID, OTHER_BRANCH);
        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(appSettingValueService.resolveEffective).not.toHaveBeenCalled();
        expect(writer.updateBucketPrice).not.toHaveBeenCalled();
      });

      it('runs after the company check: another company is still AUTH_COMPANY_NOT_ALLOWED, the branch not read', async () => {
        const out = await refusal(
          service.saveBulk(payload({ companyId: '01000000-0000-7000-8000-0000000000c2', branchId: OTHER_BRANCH })),
        );
        expect(out.errors[0]).toMatchObject({ code: 'AUTH_COMPANY_NOT_ALLOWED' });
        expect(gateway.branchOfCompany).not.toHaveBeenCalled();
      });

      it('runs before the store user\'s own-branch check (that one is unchanged after it)', async () => {
        requestContext.getUserType.mockReturnValue('STORE');
        gateway.branchOfCompany.mockResolvedValue(false);
        const out = await refusal(service.saveBulk(payload({ branchId: OTHER_BRANCH })));
        expect(out.errors[0]).toMatchObject({ code: 'AUTH_BRANCH_NOT_ALLOWED' });

        gateway.branchOfCompany.mockResolvedValue(true);
        const own = await refusal(service.saveBulk(payload({ branchId: OTHER_BRANCH })));
        expect(own.errors[0]).toMatchObject({ code: 'STOCK_PRICE_BRANCH_HQ_ONLY' });
      });

      it.each([
        ['the grid', (q: { companyId: string; branchId: string }) => service.listPriceLines(q)],
        ['F12 buckets', (q: { companyId: string; branchId: string }) => service.listBuckets(BUCKET_ITEM, q)],
        ['the schedule list', (q: { companyId: string; branchId: string }) => service.listSchedule(q)],
        [
          'Back to all branches',
          (q: { companyId: string; branchId: string }) => service.backToAllBranches({ ...q, ipmId: IPM_ID }),
        ],
      ])('refuses %s with another company\'s branch, nothing read', async (_label, call) => {
        prisma.$queryRaw.mockResolvedValue([{ um_can_view: true, um_can_edit: true, um_can_delete: true }]);
        gateway.branchOfCompany.mockResolvedValue(false);
        const out = await refusal(call({ companyId: COMPANY_ID, branchId: OTHER_BRANCH }));
        expect(out).toMatchObject({ status: 403, errors: [{ field: 'branchId', code: 'AUTH_BRANCH_NOT_ALLOWED' }] });
        expect(gateway.listPriceLines).not.toHaveBeenCalled();
        expect(gateway.listBuckets).not.toHaveBeenCalled();
        expect(gateway.lockPriceRow).not.toHaveBeenCalled();
      });

      it('a branch of the company passes (any of its branches, as today)', async () => {
        await expect(service.saveBulk(payload())).resolves.toMatchObject({ saved: 1 });
        expect(gateway.branchOfCompany).toHaveBeenCalledWith(prisma, COMPANY_ID, BRANCH_ID);
      });

      it('no branch sent: no check (today\'s behaviour)', async () => {
        await service.assertBranchOfCompany(COMPANY_ID, null);
        await service.assertBranchOfCompany(COMPANY_ID, undefined);
        expect(gateway.branchOfCompany).not.toHaveBeenCalled();
      });
    });

    it('D6: assertRowScopesAllowed takes the caller\'s field path (menu 244 card rows)', () => {
      requestContext.getUserType.mockReturnValue('STORE');
      let thrown: unknown;
      try {
        service.assertRowScopesAllowed([{ scope: 'BRANCH' }, { scope: 'CHAIN', lineNo: 4 }] as never, (_n, i) => `rates.rows.${i}.scope`);
      } catch (error) {
        thrown = error;
      }
      const body = (thrown as HttpException).getResponse() as { errors: Array<Record<string, unknown>> };
      expect((thrown as HttpException).getStatus()).toBe(403);
      expect(body.errors).toEqual([expect.objectContaining({ field: 'rates.rows.1.scope', code: 'STOCK_PRICE_CHAIN_HQ_ONLY' })]);
      // the default stays menu 30's path
      expect(() => service.assertRowScopesAllowed([{ scope: 'CHAIN', lineNo: 4 }] as never)).toThrow();
    });

    describe('S1 — a level with no price, 0 or below, and a row with no level (Q1 / Q2)', () => {
      it('refuses a level sent at 0 with 422 STOCK_PRICE_ZERO naming the line, item, unit and level', async () => {
        storedMrp(null);
        const out = await refusal(
          service.saveBulk(payload({ rows: [headlineRow({ levels: [{ level: 1, price: 0 }, { level: 2, price: 120 }] })] })),
        );
        expect(out.status).toBe(422);
        expect(out.errors).toEqual([
          expect.objectContaining({
            field: 'rows.2.levels.1.price',
            code: 'STOCK_PRICE_ZERO',
            lineNo: 2,
            level: 1,
            itemId: HEADLINE_ITEM,
            uomId: UOM_ID,
            price: 0,
            params: { n: 2, item: 'Rice 25 Kg', unit: 'PCS', level: 'WS', price: '0.00' },
          }),
        ]);
        expect(String(out.errors[0].message)).toBe(
          'Line 2 · Rice 25 Kg · PCS: the WS price cannot be 0.00 — type a price above 0.',
        );
        expect(writer.updateBucketPrice).not.toHaveBeenCalled();
        expect(writer.insertBucketPrice).not.toHaveBeenCalled();
      });

      it.each([
        ['missing', { level: 2 }, null],
        ['null', { level: 2, price: null }, null],
        ['below 0', { level: 2, price: -5 }, -5],
      ])('refuses a price that is %s the same way', async (_label, level, price) => {
        const out = await refusal(service.saveBulk(payload({ rows: [headlineRow({ levels: [level] })] })));
        expect(out).toMatchObject({
          status: 422,
          errors: [{ field: 'rows.2.levels.2.price', code: 'STOCK_PRICE_ZERO', level: 2, price }],
        });
        if (price === null) {
          expect(out.errors[0].params).toEqual({ n: 2, item: 'Rice 25 Kg', unit: '', level: 'RET' });
        }
      });

      it('refuses a row with no level with 422 STOCK_PRICE_NO_LEVELS (no longer the plain 400)', async () => {
        const out = await refusal(
          service.saveBulk(payload({ rows: [bucketRow({ levels: [] }), headlineRow({ levels: [{ level: 1, price: 0 }] })] })),
        );
        expect(out.status).toBe(422);
        expect(out.errors.map((e) => [e.field, e.code])).toEqual([
          ['rows.1.levels', 'STOCK_PRICE_NO_LEVELS'],
          ['rows.2.levels.1.price', 'STOCK_PRICE_ZERO'],
        ]);
        expect(out.errors[0]).toMatchObject({ lineNo: 1, itemId: BUCKET_ITEM, params: { n: 1, item: 'Salt 1 Kg', unit: '' } });
      });

      it('refuses a scheduled save and a Ctrl+R save (originMenuId) the same way', async () => {
        for (const extra of [{ effectiveFrom: LATEST }, { originMenuId: 12 }]) {
          await expect(
            service.saveBulk(payload({ ...extra, rows: [headlineRow({ levels: [{ level: 1, price: 0 }] })] })),
          ).rejects.toMatchObject({ status: 422 });
        }
        expect(writer.insertSplitPrice).not.toHaveBeenCalled();
        expect(writer.updateBucketPrice).not.toHaveBeenCalled();
      });

      it('menu 244 (prepareBulk without menu30Rules) still takes 0 as "no price"', async () => {
        const prepared = await service.prepareBulk(
          tx as never,
          payload({ rows: [headlineRow({ levels: [{ level: 1, price: 0 }, { level: 2, price: 120 }] })] }),
          { actor: USER_ID, policy: 'allow', activeLevels: [1, 2] },
        );
        expect(prepared.candidates[0].levels.map((l) => l.price)).toEqual([0, 120]);
      });
    });

    describe('S2 — a plain line above its MRP (Q3)', () => {
      it('refuses a level above the STORED MRP: 422 STOCK_PRICE_ABOVE_MRP rule TYPED_MRP', async () => {
        storedMrp(100);
        const out = await refusal(service.saveBulk(payload({ rows: [headlineRow()] })));
        expect(out.status).toBe(422);
        expect(out.errors).toEqual([
          expect.objectContaining({
            field: 'rows.2.levels.1.price',
            code: 'STOCK_PRICE_ABOVE_MRP',
            rule: 'TYPED_MRP',
            lineNo: 2,
            level: 1,
            itemId: HEADLINE_ITEM,
            uomId: UOM_ID,
            price: PRICE,
            mrp: 100,
            mrpFrom: 'STORED',
            params: { n: 2, item: 'Rice 25 Kg', unit: 'PCS', level: 'WS', price: '118.00', mrp: '100.00' },
          }),
        ]);
        expect(writer.updateBucketPrice).not.toHaveBeenCalled();
        expect(writer.insertBucketPrice).not.toHaveBeenCalled();
      });

      it('judges the MRP the line SENDS (maxPrice) before the stored one', async () => {
        storedMrp(200);
        const out = await refusal(service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 110 })] })));
        expect(out.errors[0]).toMatchObject({ code: 'STOCK_PRICE_ABOVE_MRP', mrp: 110, mrpFrom: 'SENT' });

        storedMrp(100);
        await expect(service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 120 })] }))).resolves.toMatchObject({ saved: 1 });
      });

      it('saves a price equal to the MRP, and a line with no MRP (0 sent or stored)', async () => {
        storedMrp(PRICE);
        await expect(service.saveBulk(payload({ rows: [headlineRow()] }))).resolves.toMatchObject({ saved: 1 });
        storedMrp(100);
        await expect(service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 0 })] }))).resolves.toMatchObject({ saved: 1 });
        storedMrp(0);
        await expect(service.saveBulk(payload({ rows: [headlineRow()] }))).resolves.toMatchObject({ saved: 1 });
      });

      it('does not refuse under inventory.skip_mrp', async () => {
        storedMrp(100);
        appSettingValueService.resolveEffective.mockResolvedValue([
          { asdKey: 'inventory.below_cost_price', value: 'allow' },
          { asdKey: 'inventory.skip_mrp', value: 'true' },
        ]);
        await expect(service.saveBulk(payload({ rows: [headlineRow()] }))).resolves.toMatchObject({ saved: 1 });
      });

      it('judges only the active levels', async () => {
        storedMrp(100);
        // Level 3 (BWH) is inactive: hidden on the screen, not judged.
        await expect(
          service.saveBulk(payload({ rows: [headlineRow({ levels: [{ level: 1, price: 90 }, { level: 3, price: 150 }] })] })),
        ).resolves.toMatchObject({ saved: 1 });
      });

      it("R5a: an MRP item's \"other MRPs\" headline is judged against the item card's MRP; its MRP lines are not (Q26)", async () => {
        const salt = (extra: Record<string, unknown>) =>
          gateway.loadRowCosts.mockImplementation(async (_tx: unknown, rows: Array<{ itemId: string }>) =>
            rows.map(() => ({
              itemCode: 'SALT', itemName: 'Salt 1 Kg', unitName: 'PCS', uomBelongs: true, trackMrp: true,
              trackSalePrice: false, costRate: COST, costWot: COST / 1.18, costBasis: 'ITEM', minPrice: 0,
              ...extra,
            })),
          );
        salt({ storedMaxPrice: 100 });
        const out = await refusal(service.saveBulk(payload({ rows: [bucketRow({ mrp: null })] })));
        expect(out.errors).toEqual([
          expect.objectContaining({
            field: 'rows.1.levels.1.price', code: 'STOCK_PRICE_ABOVE_MRP', rule: 'TYPED_MRP', mrp: 100, mrpFrom: 'STORED',
          }),
        ]);
        expect(String(out.errors[0].message)).toContain("the item's MRP 100.00 (typed on the item card)");
        // Its MRP 120 line: S2 does not judge it (validateRows / ck_ipm_not_above_mrp do).
        await expect(service.saveBulk(payload({ rows: [bucketRow()] }))).resolves.toMatchObject({ saved: 1 });
      });

      it('R5b: a "sold at" line with no MRP of its own is judged against its headline\'s', async () => {
        const soldAt = headlineRow({ salePrice: 150 });
        storedMrp(0, { trackSalePrice: true, exactLine: true, prices: [0, 0, 0, 0], headlineMaxPrice: 100 });
        const out = await refusal(service.saveBulk(payload({ rows: [soldAt] })));
        expect(out.errors).toEqual([
          expect.objectContaining({ code: 'STOCK_PRICE_ABOVE_MRP', rule: 'TYPED_MRP', mrp: 100, mrpFrom: 'HEADLINE' }),
        ]);
        // Its own MRP, when it has one, comes first.
        storedMrp(120, { trackSalePrice: true, exactLine: true, prices: [0, 0, 0, 0], headlineMaxPrice: 100 });
        await expect(service.saveBulk(payload({ rows: [soldAt] }))).resolves.toMatchObject({ saved: 1 });
        // No MRP anywhere: nothing to judge.
        storedMrp(0, { trackSalePrice: true, exactLine: true, prices: [0, 0, 0, 0], headlineMaxPrice: null });
        await expect(service.saveBulk(payload({ rows: [soldAt] }))).resolves.toMatchObject({ saved: 1 });
      });

      it('D2: an MRP the row moves re-judges EVERY active priced level of the line, sent or not', async () => {
        // The line's own: MRP 150, WS 118, RET 140 (both under it). The row sends MRP 120 and WS 118 only.
        storedMrp(150, { exactLine: true, prices: [PRICE, 140, 0, 0] });
        const out = await refusal(service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 120 })] })));
        // WS 118 (untouched, under 120): fine. RET 140 (not sent, kept by the writer) is above the new MRP.
        expect(out.errors).toEqual([
          expect.objectContaining({
            field: 'rows.2.levels.2.price', code: 'STOCK_PRICE_ABOVE_MRP', rule: 'TYPED_MRP',
            price: 140, mrp: 120, mrpFrom: 'SENT', mrpMoved: true,
          }),
        ]);
        // MRP 100: WS 118, untouched, is now judged too.
        const lower = await refusal(service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 100 })] })));
        expect(lower.errors.map((e) => [e.field, e.mrpMoved])).toEqual([
          ['rows.2.levels.1.price', true],
          ['rows.2.levels.2.price', true],
        ]);
      });

      it('D2: the same MRP sent again (2 dp) is no move — untouched prices stay unjudged (R6)', async () => {
        storedMrp(100, { exactLine: true, prices: [PRICE, 90, 0, 0] });
        await expect(
          service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 100.001 })] })),
        ).resolves.toMatchObject({ saved: 1 });
        // A line with no MRP of its own (null = 0) that is sent one: a move.
        storedMrp(null, { exactLine: true, prices: [PRICE, 90, 0, 0] });
        const out = await refusal(service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 100 })] })));
        expect(out.errors.map((e) => [e.field, e.mrpMoved])).toEqual([['rows.2.levels.1.price', true]]);
      });

      it('D2: a branch copy of a chain line compares with the chain row the screen showed (the effective one)', async () => {
        // At this branch no own row: the resolver answers the chain's line of the key (exactLine,
        // as loadRowCosts reads it), MRP 100, WS 118 already above it, RET 90.
        storedMrp(100, { exactLine: true, prices: [PRICE, 90, 0, 0] });
        const copy = (maxPrice: number, levels: unknown[]) =>
          payload({ scope: 'BRANCH', rows: [headlineRow({ scope: 'BRANCH', priceScope: 'CHAIN', maxPrice, levels })] });
        // The chain's MRP sent unchanged: no move, the untouched WS 118 is not judged (R6) — saved.
        await expect(
          service.saveBulk(copy(100, [{ level: 1, price: PRICE }, { level: 2, price: 95 }])),
        ).resolves.toMatchObject({ saved: 1 });
        // The MRP changed vs the chain's: every priced level judged, WS 118 untouched included.
        const out = await refusal(service.saveBulk(copy(110, [{ level: 1, price: PRICE }, { level: 2, price: 95 }])));
        expect(out.errors.map((e) => [e.field, e.mrpMoved])).toEqual([['rows.2.levels.1.price', true]]);
      });

      it('D2: a key with no line of its own compares with the headline the resolver falls back to; nothing at all = 0', async () => {
        // No line of the key (exactLine false): the resolver's headline, MRP 100.
        storedMrp(100, { exactLine: false, prices: [PRICE, 90, 0, 0] });
        const same = await refusal(service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 100 })] })));
        // a new line has every level judged (R6), but the MRP did not move
        expect(same.errors.map((e) => [e.field, e.mrpMoved])).toEqual([['rows.2.levels.1.price', false]]);
        // nothing prices the unit: none = 0, so any MRP sent is a move
        storedMrp(null, { exactLine: false });
        const none = await refusal(service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 100 })] })));
        expect(none.errors.map((e) => [e.field, e.mrpMoved])).toEqual([['rows.2.levels.1.price', true]]);
      });

      it('D2: inactive and unpriced stored levels are not judged', async () => {
        // Level 3 (inactive) stored at 500; level 2 stored at 0 (unpriced).
        storedMrp(150, { exactLine: true, prices: [PRICE, 0, 500, 0] });
        await expect(
          service.saveBulk(payload({ rows: [headlineRow({ maxPrice: 120 })] })),
        ).resolves.toMatchObject({ saved: 1 });
      });

      it('R6: only a level the save CHANGES is judged — an old price above the MRP never blocks another edit', async () => {
        // The line's own stored prices: WS 118 (above the MRP 100 already), RET 90.
        storedMrp(100, { exactLine: true, prices: [PRICE, 90, 0, 0] });
        await expect(
          service.saveBulk(payload({ rows: [headlineRow({ levels: [{ level: 1, price: PRICE }, { level: 2, price: 95 }] })] })),
        ).resolves.toMatchObject({ saved: 1 });
        // RET moved above the MRP: that level alone is refused; WS 118, untouched, is not.
        const out = await refusal(
          service.saveBulk(payload({ rows: [headlineRow({ levels: [{ level: 1, price: PRICE }, { level: 2, price: 105 }] })] })),
        );
        expect(out.errors.map((e) => [e.field, e.code])).toEqual([['rows.2.levels.2.price', 'STOCK_PRICE_ABOVE_MRP']]);
        // A new line (no line of its own: the resolver fell back to the headline) — every level.
        storedMrp(100, { exactLine: false, prices: [PRICE, 90, 0, 0] });
        const fresh = await refusal(service.saveBulk(payload({ rows: [headlineRow()] })));
        expect(fresh.errors.map((e) => e.field)).toEqual(['rows.2.levels.1.price']);
      });

      it('is thrown together with Q26 refusals (one 422 lists both)', async () => {
        storedMrp(100);
        gateway.validateRows.mockReturnValue([problem({ verdict: 'BELOW_MIN', lineNo: 1, level: 2 })]);
        const out = await refusal(service.saveBulk(payload({ rows: [bucketRow(), headlineRow()] })));
        expect(out.errors.map((e) => [e.field, e.code, e.rule ?? null])).toEqual([
          ['rows.1', 'STOCK_PRICE_BELOW_MIN', null],
          ['rows.2.levels.1.price', 'STOCK_PRICE_ABOVE_MRP', 'TYPED_MRP'],
        ]);
      });

      it('menu 244 (prepareBulk without menu30Rules) is not judged on a plain MRP', async () => {
        storedMrp(100);
        await expect(
          service.prepareBulk(tx as never, payload({ rows: [headlineRow()] }), { actor: USER_ID, policy: 'allow' }),
        ).resolves.toMatchObject({ candidates: [expect.objectContaining({ itemId: HEADLINE_ITEM })] });
      });
    });
  });

  describe('the HQ check — §5.5', () => {
    it('refuses CHAIN from a non-HQ caller with 403 and attempts no write at all', async () => {
      requestContext.getUserType.mockReturnValue('USER');

      await expect(service.saveBulk(payload({ scope: 'CHAIN' }))).rejects.toMatchObject({
        status: 403,
      });
      // Not merely "no write": no transaction, no setting read, nothing. A
      // downgraded save would look like success and produce a different row.
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(writer.insertBucketPrice).not.toHaveBeenCalled();
    });

    it('refuses CHAIN when the caller has no user type at all', async () => {
      requestContext.getUserType.mockReturnValue(null);

      await expect(service.saveBulk(payload({ scope: 'CHAIN' }))).rejects.toMatchObject({
        status: 403,
      });
    });

    it('lets a non-HQ caller save at BRANCH scope', async () => {
      requestContext.getUserType.mockReturnValue('USER');

      await expect(service.saveBulk(payload())).resolves.toMatchObject({ saved: 1 });
    });

    it('matches the HQ list case- and space-insensitively', async () => {
      requestContext.getUserType.mockReturnValue('  admin ');

      await expect(service.saveBulk(payload({ scope: 'CHAIN' }))).resolves.toMatchObject({
        saved: 1,
      });
    });
  });

  // ── §0.3 / §5.3 below cost ────────────────────────────────────────────────
  describe('the below-cost setting and its round trip — §0.3, §5.3', () => {
    const belowCost = () =>
      gateway.validateRows.mockReturnValue([problem({ verdict: 'BELOW_COST' })]);

    it('restrict aborts with 422 and the row list, before any write', async () => {
      settingIs('restrict');
      belowCost();

      await expect(service.saveBulk(payload())).rejects.toMatchObject({ status: 422 });
      expect(writer.insertBucketPrice).not.toHaveBeenCalled();
    });

    it('restrict still aborts a payload that arrives already confirmed', async () => {
      settingIs('restrict');
      belowCost();

      // Otherwise `restrict` and `warning` would be one setting with two names.
      await expect(service.saveBulk(payload({ confirmed: true }))).rejects.toMatchObject({
        status: 422,
      });
    });

    it('warning answers needsConfirm with the rows, and writes nothing', async () => {
      settingIs('warning');
      belowCost();

      const result = await service.saveBulk(payload());

      expect(result).toMatchObject({ needsConfirm: true, saved: 0, masterRowsSaved: 0 });
      expect(result.problems).toHaveLength(1);
      expect(writer.insertBucketPrice).not.toHaveBeenCalled();
      expect(writer.updateBucketPrice).not.toHaveBeenCalled();
    });

    it('the confirmed re-post writes', async () => {
      settingIs('warning');
      belowCost();

      const result = await service.saveBulk(payload({ confirmed: true }));

      expect(result).toMatchObject({ needsConfirm: false, saved: 1 });
      expect(writer.insertBucketPrice).toHaveBeenCalledTimes(1);
    });

    it('re-runs the validation on the confirmed post — the first verdicts are stale by definition', async () => {
      settingIs('warning');
      belowCost();

      await service.saveBulk(payload());
      await service.saveBulk(payload({ confirmed: true }));

      // Cost moves when a purchase posts, and the confirm is the user agreeing
      // to the PRICE, not to a particular cost figure.
      expect(gateway.validateRows).toHaveBeenCalledTimes(2);
    });

    it('allow writes and STILL reports the rows', async () => {
      settingIs('allow');
      belowCost();

      const result = await service.saveBulk(payload());

      expect(result).toMatchObject({ needsConfirm: false, saved: 1, belowCostPolicy: 'allow' });
      expect(result.problems).toHaveLength(1);
    });

    it('records a confirmed below-cost save in the audit row, with the rows', async () => {
      settingIs('warning');
      belowCost();

      await service.saveBulk(payload({ confirmed: true }));

      const [entry] = auditLogService.logEntityChange.mock.calls[0] as [{ notes: string }];
      expect(entry.notes).toContain('confirmed below cost');
      expect(entry.notes).toContain('Q26 said so');
      // Inside the transaction, like every other module here.
      expect(auditLogService.logEntityChange.mock.calls[0][1]).toBe(tx);
    });

    it('audits each row: an update with the row before AND after, an insert with the row after (notes 71 B1)', async () => {
      // Row 1 is found by S1 (an update), row 2 is not (an insert).
      gateway.findBucketRowForUpdate
        .mockResolvedValueOnce({ ipmId: IPM_ID })
        .mockResolvedValueOnce(null);

      await service.saveBulk(payload({ rows: [bucketRow(), headlineRow()] }));

      const entries = auditLogService.logEntityChange.mock.calls.map(
        (call) =>
          call[0] as {
            action: string;
            screenName: string;
            originalRecord: unknown;
            modifiedRecord: unknown;
          },
      );
      expect(entries).toHaveLength(2);
      expect(entries[0]).toMatchObject({ action: 'update', screenName: 'Item Price Master' });
      // The audit service refuses an update without both — that refusal was
      // every valid menu 30 save answering 400.
      expect(entries[0].originalRecord).not.toBeNull();
      expect(entries[0].modifiedRecord).not.toBeNull();
      expect(entries[1]).toMatchObject({ action: 'New', originalRecord: null });
    });

    it('reads the setting through the resolver, with the caller as the scope', async () => {
      await service.saveBulk(payload());

      expect(appSettingValueService.resolveEffective).toHaveBeenCalledWith({
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
        deviceId: undefined,
        userId: USER_ID,
      });
    });
  });

  describe('confirmed suppresses below-cost ONLY — §5.3', () => {
    it.each([['ABOVE_MRP'], ['BELOW_MIN']] as const)(
      'still aborts a %s verdict on a confirmed post',
      async (verdict) => {
        settingIs('warning');
        gateway.validateRows.mockReturnValue([
          problem({ verdict }),
          problem({ verdict: 'BELOW_COST', lineNo: 2 }),
        ]);

        await expect(service.saveBulk(payload({ confirmed: true }))).rejects.toMatchObject({
          status: 422,
        });
        expect(writer.insertBucketPrice).not.toHaveBeenCalled();
      },
    );

    it('aborts a below-min verdict even under `allow`, because min has no constraint behind it', async () => {
      settingIs('allow');
      gateway.validateRows.mockReturnValue([problem({ verdict: 'BELOW_MIN' })]);

      await expect(service.saveBulk(payload())).rejects.toMatchObject({ status: 422 });
    });
  });

  // ── §5.1 the recompute ────────────────────────────────────────────────────
  describe('price wins, the other three are derived — §5.1', () => {
    it('discards the priceWot and markupPerc the client sent and recomputes both', async () => {
      await service.saveBulk(
        payload({
          rows: [
            bucketRow({
              levels: [{ level: 1, price: PRICE, priceWot: 999, markupPerc: 999 }],
            }),
          ],
        }),
      );

      // 118 at 18% is 100 without tax; markup is on the tax-INCLUSIVE pair,
      // (118 - 95) / 95.
      expect(writer.insertBucketPrice.mock.calls[0][1].levels[0]).toMatchObject({
        level: 1,
        price: 118,
        priceWot: 100,
        markupPerc: 24.210526,
      });
    });

    it("recomputes the headline row's numbers the same way", async () => {
      await service.saveBulk(
        payload({
          rows: [headlineRow({ levels: [{ level: 1, price: PRICE, priceWot: 999 }] })],
        }),
      );

      expect(writer.insertBucketPrice.mock.calls[0][1].levels[0]).toMatchObject({
        price: 118,
        priceWot: 100,
      });
    });

    it('answers 0 rather than Infinity when nothing is known about the cost', () => {
      expect(recomputeLevel(1, 118, 18, 0)).toMatchObject({
        price: 118,
        priceWot: 100,
        markupPerc: 0,
        marginPerc: 0,
      });
    });

    it('puts markup on the inclusive pair and margin on the exclusive pair', () => {
      const level = recomputeLevel(1, 118, 18, 95);

      expect(level.markupPerc).toBeCloseTo(((118 - 95) / 95) * 100, 4);
      expect(level.marginPerc).toBeCloseTo(((100 - 95 / 1.18) / 100) * 100, 4);
    });
  });

  // ── §4.3 the tax date ─────────────────────────────────────────────────────
  describe('taxPerc resolved as of today, through item_tax_history — §4.3', () => {
    it('prefers the history window that covers the date over the item default', async () => {
      tx.itemTaxHistory.findMany.mockResolvedValue([
        { ithItemId: BUCKET_ITEM, ithTaxId: OLD_TAX_ID },
      ]);
      tx.taxRateMaster.findMany.mockResolvedValue([
        { taxId: OLD_TAX_ID, taxRatePerc: 5, taxCessBasis: 'NONE', taxAcessBasis: 'NONE' },
        { taxId: TAX_ID, taxRatePerc: 18, taxCessBasis: 'NONE', taxAcessBasis: 'NONE' },
      ]);

      const rates = await service.resolveItemTaxRates(tx as never, [BUCKET_ITEM, HEADLINE_ITEM]);

      expect(rates.get(BUCKET_ITEM)).toMatchObject({ taxId: OLD_TAX_ID, taxPerc: 5 });
      // The item with no history row still falls back to its own default.
      expect(rates.get(HEADLINE_ITEM)).toMatchObject({ taxId: TAX_ID, taxPerc: 18 });
    });

    it('bounds the history read to windows that are open on the date asked for', async () => {
      const asOf = new Date('2026-09-07T11:00:00Z');

      await service.resolveItemTaxRates(tx as never, [BUCKET_ITEM], asOf);

      const where = tx.itemTaxHistory.findMany.mock.calls[0][0].where as {
        ithEffectiveFrom: { lte: Date };
        OR: [{ ithEffectiveTo: null }, { ithEffectiveTo: { gte: Date } }];
      };
      expect(where.ithEffectiveFrom.lte.toISOString()).toBe('2026-09-07T00:00:00.000Z');
      expect(where.OR[0]).toEqual({ ithEffectiveTo: null });
    });

    it('flags a cess item, because the four-number panel is only approximate for it', async () => {
      tx.taxRateMaster.findMany.mockResolvedValue([
        { taxId: TAX_ID, taxRatePerc: 28, taxCessBasis: 'PER_UNIT', taxAcessBasis: 'NONE' },
      ]);

      const rates = await service.resolveItemTaxRates(tx as never, [BUCKET_ITEM]);

      expect(rates.get(BUCKET_ITEM)).toMatchObject({ taxPerc: 28, hasCess: true });
    });

    it('flags an additional (state) cess the same way — it is just as missing from taxPerc', async () => {
      tx.taxRateMaster.findMany.mockResolvedValue([
        { taxId: TAX_ID, taxRatePerc: 12, taxCessBasis: 'NONE', taxAcessBasis: 'PERCENT' },
      ]);

      const rates = await service.resolveItemTaxRates(tx as never, [BUCKET_ITEM]);

      expect(rates.get(BUCKET_ITEM)).toMatchObject({ taxPerc: 12, hasCess: true });
    });

    it('reads the rate from tax_rate_master, where item_default_tax_id points', async () => {
      await service.resolveItemTaxRates(tx as never, [BUCKET_ITEM]);

      expect(tx.taxRateMaster.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { taxId: { in: [TAX_ID] } } }),
      );
    });

    it('answers 0% for an item with no tax at all rather than failing the save', async () => {
      tx.itemMaster.findMany.mockResolvedValue([
        {
          itemId: BUCKET_ITEM,
          itemCode: null,
          itemNameEn: 'X',
          itemDefaultTaxId: null,
          itemInclTax: false,
        },
      ]);

      const rates = await service.resolveItemTaxRates(tx as never, [BUCKET_ITEM]);

      expect(rates.get(BUCKET_ITEM)).toMatchObject({ taxPerc: 0, taxId: null, hasCess: false });
    });
  });

  // ── §5.4 the message ──────────────────────────────────────────────────────
  // ── the quick rate popup (plan 2026-10-23) ───────────────────────────────
  describe('who may save, and from where', () => {
    it('refuses a user without Edit on menu 30 before anything is read or written', async () => {
      prisma.$queryRaw.mockResolvedValueOnce([{ um_can_view: true, um_can_edit: false }]);

      await expect(service.saveBulk(payload())).rejects.toMatchObject({
        status: 403,
        response: { errors: [{ code: 'STOCK_PRICE_RIGHT_EDIT' }] },
      });
      const [, ...values] = prisma.$queryRaw.mock.calls[0] as unknown[];
      expect(values).toEqual([USER_ID, 30]);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuses a schedule cancel the same way', async () => {
      prisma.$queryRaw.mockResolvedValueOnce([]);

      await expect(service.cancelSchedule(IPM_ID)).rejects.toMatchObject({ status: 403 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('names the screen a popup save came from in the price log reason (§3.3)', async () => {
      await service.saveBulk({ ...payload(), originMenuId: 12 });

      expect(writer.insertBucketPrice.mock.calls[0][4]).toEqual({
        source: 'CHANGE_SELLING_PRICE',
        menuId: 30,
        reason: 'via Sales Entry (menu 12)',
      });
    });

    it('logs a menu 30 save with no reason of its own', async () => {
      await service.saveBulk(payload());

      expect(writer.insertBucketPrice.mock.calls[0][4]).toEqual({
        source: 'CHANGE_SELLING_PRICE',
        menuId: 30,
      });
    });
  });

  describe('the response message — §5.4', () => {
    const base = {
      saved: 12,
      effectiveFrom: TODAY,
      rows: [] as SellingPriceSavedRow[],
      masterRowsSaved: 0,
      noStock: [],
      needsConfirm: false,
      problems: [],
      belowCostPolicy: 'warning' as BelowCostPolicy,
    };

    it('says a scheduled save is scheduled from its day, not saved — notes 140 A', () => {
      const message = service.buildSaveMessage({
        ...base,
        saved: 1,
        effectiveFrom: '2026-07-01',
        rows: [
          {
            lineNo: 1,
            bucketId: IPM_ID,
            scheduled: true,
            effectiveFrom: '2026-07-01',
            effectiveTo: '9999-12-31',
            costRate: COST,
            costWot: COST / 1.18,
            costBasis: 'ITEM',
          },
        ],
      });

      expect(message).toBe('1 price scheduled from 01-07-2026.');
    });

    it('never says a plain "Saved" when noStock is non-empty — legacy fault #2', () => {
      const message = service.buildSaveMessage({
        ...base,
        noStock: [{ bucketId: IPM_ID }, { bucketId: IPM_ID }] as never,
      });

      expect(message).not.toBe('Saved');
      expect(message).toContain('12 prices saved');
      expect(message).toContain('2 have no stock on hand');
      expect(message).toContain('the price applies when stock arrives');
    });

    it('says nothing about stock when every priced bucket has some', () => {
      expect(service.buildSaveMessage(base)).toBe('12 prices saved.');
    });

    it('asks rather than reports when the save needs confirming', () => {
      const message = service.buildSaveMessage({
        ...base,
        saved: 0,
        masterRowsSaved: 0,
        needsConfirm: true,
        problems: [problem({ verdict: 'BELOW_COST' })],
      });

      expect(message).toContain('below cost');
      expect(message).toContain('Confirm');
    });

    it('carries the no-stock list into the save result', async () => {
      gateway.listNoStock.mockResolvedValue([{ bucketId: IPM_ID, itemId: BUCKET_ITEM }]);

      const result = await service.saveBulk(payload());

      expect(result.noStock).toHaveLength(1);
      expect(service.buildSaveMessage(result)).toContain('no stock on hand');
    });

    it('speaks of one price and one row in the singular', () => {
      expect(
        service.buildSaveMessage({ ...base, saved: 1, noStock: [{ bucketId: IPM_ID }] as never }),
      ).toBe('1 price saved · 1 has no stock on hand — the price applies when stock arrives.');
    });

    it('says "Nothing to save" when nothing was written', () => {
      expect(service.buildSaveMessage({ ...base, saved: 0 })).toBe('Nothing to save.');
    });
  });

  // ── §3 / §4 the grid and the bucket list ─────────────────────────────────
  describe('the grid rows — §3, §4', () => {
    /**
     * A Q25 row as the gateway answers it: MRP 120 stock, priced 118 at level A. On a stock
     * basis the gateway answers costRate 0 (2026-11-27): the service makes it from costWot.
     */
    const record = (overrides: Record<string, unknown> = {}) => ({
      itemId: BUCKET_ITEM,
      itemCode: 'SALT',
      barcode: '8901234567890',
      itemName: 'Salt 1 Kg',
      uomId: UOM_ID,
      unitName: 'PCS',
      stockQty: 12,
      mrp: 120,
      salePrice: null,
      maxPrice: 120,
      priceSource: 'BUCKET',
      priceScope: 'BRANCH',
      bucketId: IPM_ID,
      costRate: 0,
      costWot: 80.508475,
      costBasis: 'MRP',
      minPrice: 100,
      roundOff: 0,
      prices: [PRICE, 0, 0, 0],
      ...overrides,
    });
    /** stockCostWithGst(80.508475, 18): 80.508475 × 1.18 = 95.0000005 → 6 dp half up. */
    const STOCK_COST = 95.000001;

    beforeEach(() => {
      // The grid resolves tax outside any transaction, on the service's own client.
      Object.assign(prisma, tx);
      gateway.listPrices.mockResolvedValue({
        items: [record(), record({ itemId: '01000000-0000-7000-8000-0000000000ff' })],
        meta: { limit: 200, offset: 0, count: 2 },
      });
      gateway.listBuckets.mockResolvedValue([record()]);
    });

    it('pages at 200 by default, from the top, active items only', async () => {
      await service.listPrices({ companyId: COMPANY_ID, branchId: BRANCH_ID });

      expect(gateway.listPrices).toHaveBeenCalledWith({
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
        itemGroupId: undefined,
        itemBrandId: undefined,
        itemSectionId: undefined,
        supplierId: undefined,
        itemId: undefined,
        search: undefined,
        itemCategoryId: undefined,
        trackPresetId: undefined,
        taxId: undefined,
        activeOnly: true,
        limit: 200,
        offset: 0,
      });
    });

    it('caps the page at 1000, never reads before the first row, and passes every filter on', async () => {
      await service.listPrices({
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
        itemGroupId: TAX_ID,
        search: 'salt',
        activeOnly: false,
        limit: 5000,
        offset: -10,
      });

      expect(gateway.listPrices).toHaveBeenCalledWith(
        expect.objectContaining({
          itemGroupId: TAX_ID,
          search: 'salt',
          activeOnly: false,
          limit: 1000,
          offset: 0,
        }),
      );
    });

    it('numbers the rows from the page offset and adds the tax and the four-number levels', async () => {
      gateway.listPrices.mockResolvedValue({
        items: [record()],
        meta: { limit: 50, offset: 100, count: 1 },
      });

      const page = await service.listPrices({
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
        limit: 50,
        offset: 100,
      });

      expect(page.meta).toEqual({ limit: 50, offset: 100, count: 1 });
      expect(page.items[0]).toEqual({
        lineNo: 101,
        itemId: BUCKET_ITEM,
        itemCode: 'SALT',
        barcode: '8901234567890',
        itemName: 'Salt 1 Kg',
        uomId: UOM_ID,
        unitName: 'PCS',
        stockQty: 12,
        mrp: 120,
        salePrice: null,
        maxPrice: 120,
        priceSource: 'BUCKET',
        priceScope: 'BRANCH',
        bucketId: IPM_ID,
        // 2026-11-27 — the stock-first cost on one footing: costWot × (1 + GST %), 6 dp.
        costRate: STOCK_COST,
        costWot: 80.508475,
        costBasis: 'MRP',
        minPrice: 100,
        roundOff: 0,
        taxPerc: TAX_PERC,
        inclTax: true,
        hasCess: false,
        levels: [
          recomputeLevel(1, PRICE, TAX_PERC, STOCK_COST),
          recomputeLevel(2, 0, TAX_PERC, STOCK_COST),
          recomputeLevel(3, 0, TAX_PERC, STOCK_COST),
          recomputeLevel(4, 0, TAX_PERC, STOCK_COST),
        ],
      });
      expect(page.items[0].levels[0]).toMatchObject({ price: 118, priceWot: 100 });
    });

    it('2026-11-27 — a stock basis costs WITH GST from costWot (never a stored cost_rate); PRICE_ROW keeps the row cost', async () => {
      gateway.listPrices.mockResolvedValue({
        items: [
          // A purchased lot: the stored cost_rate was the ITC figure (= wot); the gateway sends 0.
          record({ costBasis: 'ITEM', costRate: 0, costWot: 100 }),
          // The answering row's own cost, as stored (with GST), whatever its wot.
          record({ costBasis: 'PRICE_ROW', costRate: 95, costWot: 80.5 }),
          record({ costBasis: null, costRate: 0, costWot: 0 }),
        ],
        meta: { limit: 200, offset: 0, count: 3 },
      });

      const page = await service.listPrices({ companyId: COMPANY_ID, branchId: BRANCH_ID });

      expect(page.items.map((row) => [row.costBasis, row.costRate, row.costWot])).toEqual([
        ['ITEM', 118, 100],
        ['PRICE_ROW', 95, 80.5],
        [null, 0, 0],
      ]);
      // The markups are against that cost: 118 on a 118 cost is 0 %.
      expect(page.items[0].levels[0]).toMatchObject({ price: 118, markupPerc: 0, marginPerc: 0 });
    });

    it('answers 0% tax, exclusive and no cess for an item the tax resolver does not know', async () => {
      const page = await service.listPrices({ companyId: COMPANY_ID, branchId: BRANCH_ID });

      expect(page.items[1]).toMatchObject({
        lineNo: 2,
        taxPerc: 0,
        inclTax: false,
        hasCess: false,
      });
      expect(page.items[1].levels[0]).toMatchObject({ price: PRICE, priceWot: PRICE });
    });

    it("lists one item's buckets at the company and branch asked for, numbered from 1", async () => {
      const rows = await service.listBuckets(BUCKET_ITEM, {
        companyId: COMPANY_ID,
        branchId: BRANCH_ID,
      });

      expect(gateway.listBuckets).toHaveBeenCalledWith(BUCKET_ITEM, COMPANY_ID, BRANCH_ID);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ lineNo: 1, taxPerc: TAX_PERC, bucketId: IPM_ID });
    });
  });

  // ── the audit row's wording, and the refusals' line numbers ─────────────
  describe('what the audit row and the refusals say', () => {
    const auditEntry = () =>
      auditLogService.logEntityChange.mock.calls[0][0] as {
        displayName: string;
        notes: string;
        modifiedRecord: unknown;
      };

    it('names a bucket by its MRP and sale price, and the scope it was saved at', async () => {
      gateway.snapshotRows.mockResolvedValue(
        new Map([[IPM_ID, { ipm_id: IPM_ID, ipm_bucket_mrp: 120, ipm_bucket_sp: 110 }]]),
      );

      await service.saveBulk(payload({ scope: 'CHAIN' }));

      expect(auditEntry().displayName).toBe('Salt 1 Kg · MRP 120, sale price 110');
      expect(auditEntry().notes).toBe('Change Selling Price (menu 30), all branches');
    });

    it('names a row with no bucket the headline, at this branch', async () => {
      gateway.snapshotRows.mockResolvedValue(
        new Map([[IPM_ID, { ipm_id: IPM_ID, ipm_bucket_mrp: null, ipm_bucket_sp: null }]]),
      );

      await service.saveBulk(payload({ rows: [headlineRow()] }));

      expect(auditEntry().displayName).toBe('Rice 25 Kg · headline');
      expect(auditEntry().notes).toBe('Change Selling Price (menu 30), this branch');
    });

    it('audits a row it could not read back with no after-image', async () => {
      gateway.snapshotRows.mockResolvedValue(new Map());

      await service.saveBulk(payload());

      expect(auditEntry()).toMatchObject({
        modifiedRecord: null,
        displayName: 'Salt 1 Kg · headline',
      });
    });

    it('numbers a foreign unit by its position when the row sent no line number', async () => {
      gateway.loadRowCosts.mockResolvedValueOnce([
        {
          itemCode: 'SALT',
          itemName: 'Salt 1 Kg',
          uomBelongs: false,
          trackMrp: true,
          trackSalePrice: false,
          costRate: COST,
          costWot: 80.508475,
          minPrice: 0,
        },
      ]);

      const error = await service
        .saveBulk(payload({ rows: [bucketRow({ lineNo: undefined })] }))
        .catch((caught: unknown) => caught as HttpException);

      expect((error as HttpException).getStatus()).toBe(422);
      expect((error as HttpException).getResponse()).toMatchObject({
        errors: [
          {
            field: 'rows.1',
            code: 'STOCK_PRICE_UNIT_NOT_OF_ITEM',
            message: `Line 1: unit ${UOM_ID} is not one of item ${BUCKET_ITEM}'s units.`,
          },
        ],
      });
    });

    it('names a duplicate bucket by its item id when the item has no name', async () => {
      const nameless: RowCost = {
        itemCode: null,
        itemName: '',
        uomBelongs: true,
        trackMrp: true,
        trackSalePrice: false,
        costRate: COST,
        costWot: 80.508475,
        costBasis: 'ITEM',
        minPrice: 0,
      };
      gateway.loadRowCosts.mockResolvedValueOnce([nameless, nameless]);

      const error = await service
        .saveBulk(payload({ rows: [bucketRow({ lineNo: 4 }), bucketRow({ lineNo: 9 })] }))
        .catch((caught: unknown) => caught as HttpException);

      expect((error as HttpException).getResponse()).toMatchObject({
        errors: [
          {
            field: 'rows.9',
            code: 'STOCK_PRICE_DUPLICATE_BUCKET',
            message: `Lines 4 and 9 price the same bucket of ${BUCKET_ITEM} at the same scope. Keep one of them.`,
          },
        ],
      });
      expect(writer.insertBucketPrice).not.toHaveBeenCalled();
    });
  });
});

describe('the below-cost policy helpers — §0.3', () => {
  it('reads the key out of the resolved catalog', () => {
    expect(
      resolveBelowCostPolicy([
        { asdKey: 'inventory.below_cost_price', value: 'restrict' },
      ] as never),
    ).toBe('restrict');
  });

  it.each([
    ['an absent key', []],
    ['a blank value', [{ asdKey: 'inventory.below_cost_price', value: '   ' }]],
    ['a null value', [{ asdKey: 'inventory.below_cost_price', value: null }]],
    // The screen plan's vocabulary. `block` is not in the catalog and never
    // was — §13.4 — so it must not silently become `restrict`.
    ['the screen plan\'s "block"', [{ asdKey: 'inventory.below_cost_price', value: 'block' }]],
  ])('falls back to the seeded default on %s', (_label, effective) => {
    expect(resolveBelowCostPolicy(effective as never)).toBe('warning');
  });

  it.each([
    ['restrict', false, 'ABORT'],
    ['restrict', true, 'ABORT'],
    ['warning', false, 'CONFIRM'],
    ['warning', true, 'PROCEED'],
    ['allow', false, 'PROCEED'],
    ['allow', true, 'PROCEED'],
  ] as const)('%s + confirmed=%s is %s', (policy, confirmed, expected) => {
    expect(resolveBelowCostAction(policy, confirmed)).toBe(expected);
  });
});

describe('SellingPriceBulkExceptionFilter — the SQLSTATE map, §9', () => {
  let filter: SellingPriceBulkExceptionFilter;
  let status: jest.Mock;
  let json: jest.Mock;
  let host: ArgumentsHost;

  beforeEach(() => {
    filter = new SellingPriceBulkExceptionFilter();
    json = jest.fn();
    status = jest.fn().mockReturnValue({ json });
    host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ method: 'POST', url: '/api/v1/stock/price-bulk' }),
      }),
    } as unknown as ArgumentsHost;
  });

  afterEach(() => jest.restoreAllMocks());

  // Every one of these arrives from Prisma as code P2010 with the real SQLSTATE
  // in meta.code — a filter switching on error.code answers 500 to all of them.
  it.each([
    ['23514', 'new row violates check constraint "ck_ipm_not_above_mrp"', 422],
    ['23P01', 'conflicting key value violates exclusion constraint "ex_ipm_overlap"', 409],
    ['23505', 'duplicate key value violates unique constraint "item_price_master_pkey"', 409],
    ['23503', 'insert violates foreign key constraint "fk_ipm_item"', 422],
    ['P0002', 'bucket vanished between load and save', 404],
  ])('maps meta.code %s to HTTP %i', (sqlState, message, expected) => {
    filter.catch(engineError(sqlState, message), host);

    expect(status).toHaveBeenCalledWith(expected);
  });

  it('says what ex_ipm_overlap MEANS, and still carries the engine text', () => {
    filter.catch(
      engineError('23P01', 'conflicting key value violates exclusion constraint "ex_ipm_overlap"'),
      host,
    );

    const [body] = json.mock.calls[0] as [{ message: string; errors: { message: string }[] }];
    expect(body.message).toContain('Another price already covers this bucket');
    expect(body.message).toContain('period');
    // "conflicting key value violates exclusion constraint" tells a shopkeeper
    // nothing, but it is what the log will be searched for.
    expect(body.errors[0].message).toContain('ex_ipm_overlap');
  });

  it('names the constraint behind an above-MRP refusal', () => {
    filter.catch(
      engineError('23514', 'new row violates check constraint "ck_ipm_not_above_mrp"'),
      host,
    );

    const [body] = json.mock.calls[0] as [{ message: string }];
    expect(body.message).toContain('cannot be above the MRP');
  });

  it('lets an unrecognised SQLSTATE fall through to 500 rather than dressing it up', () => {
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    filter.catch(engineError('42P01', 'relation "stock.nowhere" does not exist'), host);

    expect(status).toHaveBeenCalledWith(500);
    // The stack goes to the server log, never to the client.
    expect(logged).toHaveBeenCalledWith(
      'POST /api/v1/stock/price-bulk',
      expect.stringContaining('Raw query failed'),
    );
  });

  it('passes an HttpException the service already built through untouched', () => {
    filter.catch(new HttpException({ success: false, message: 'nope', errors: [] }, 403), host);

    expect(status).toHaveBeenCalledWith(403);
    expect(json).toHaveBeenCalledWith({ success: false, message: 'nope', errors: [] });
  });
});

describe('PriceBucketGateway.validateRows — Q26, §5.2', () => {
  const gateway = new PriceBucketGateway(null as never);
  const candidate = (overrides: Partial<BucketPriceCandidate> = {}): BucketPriceCandidate => ({
    lineNo: 1,
    companyId: COMPANY_ID,
    itemId: BUCKET_ITEM,
    uomId: UOM_ID,
    itemCode: 'SALT',
    itemName: 'Salt 1 Kg',
    bucketId: null,
    mrp: 120,
    salePrice: null,
    levels: [{ level: 1, price: PRICE, priceWot: 100, markupPerc: 0 }],
    minPrice: null,
    roundOff: null,
    costRate: COST,
    costWot: COST / 1.18,
    actor: USER_ID,
    ...overrides,
  });

  it('says nothing about a price between cost and MRP', () => {
    expect(gateway.validateRows([candidate()], [0])).toEqual([]);
  });

  it('refuses a bucket row priced above its MRP', () => {
    const [found] = gateway.validateRows(
      [candidate({ levels: [{ level: 1, price: 125, priceWot: 0, markupPerc: 0 }] })],
      [0],
    );
    expect(found).toMatchObject({ verdict: 'ABOVE_MRP', level: 1 });
    expect(found.message).toContain('Salt 1 Kg');
  });

  it('never checks a headline row against an MRP — it has none to be above', () => {
    expect(
      gateway.validateRows(
        [candidate({ mrp: null, levels: [{ level: 1, price: 500, priceWot: 0, markupPerc: 0 }] })],
        [0],
      ),
    ).toEqual([]);
  });

  it('uses the stored min price when the row sends none', () => {
    const [found] = gateway.validateRows([candidate()], [119]);
    expect(found).toMatchObject({ verdict: 'BELOW_MIN' });
  });

  it('prefers the min price the row sends over the stored one', () => {
    expect(gateway.validateRows([candidate({ minPrice: 100 })], [119])).toEqual([]);
  });

  it('reports below cost only when a cost is known', () => {
    expect(gateway.validateRows([candidate({ costRate: 130 })], [0])[0]).toMatchObject({
      verdict: 'BELOW_COST',
    });
    expect(gateway.validateRows([candidate({ costRate: 0 })], [0])).toEqual([]);
  });
});
