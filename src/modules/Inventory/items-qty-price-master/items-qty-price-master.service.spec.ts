import { HttpException } from '@nestjs/common';
import { ItemQtyPrice, Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { DEFAULT_ACTOR } from 'src/common/utils/module-service.utils';
import { SaveItemQtyPriceDto } from './dto/save-item-qty-price.dto';
import { ItemsQtyPriceMasterService, slabValueErrors } from './items-qty-price-master.service';
import { ItemQtyPriceErrorCode } from './types/item-qty-price-error-codes';
import { PriceMasterWriter } from '../item-price-log/price-master-writer.service';

/** Notes 144 — the change log the writer calls: nothing snapshotted, every record accepted. */
const changeLogStub = () => ({
  snapshot: jest.fn().mockResolvedValue(new Map()),
  record: jest.fn().mockResolvedValue(true),
});

const IQP_ID = '019c6f6c-be87-7a11-8905-36092c46aa01';
const OTHER_IQP_ID = '019c6f6c-be87-7a11-8905-36092c46aa09';
const ITEM_ID = '019c6f6c-be87-7a11-8905-36092c46aa02';
const UNIT_ID = '019c6f6c-be87-7a11-8905-36092c46aa03';
const COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46aa04';
const BRANCH_ID = '019c6f6c-be87-7a11-8905-36092c46aa05';
const PARTY_ID = '019c6f6c-be87-7a11-8905-36092c46aa06';
const USER_ID = '019c6f6c-be87-7a11-8905-36092c46aa07';
const CREATED_ON = new Date('2026-10-01T04:30:00.000Z');

const slabRow = (overrides: Partial<ItemQtyPrice> = {}): ItemQtyPrice => ({
  iqpId: IQP_ID,
  iqpCompanyId: null,
  iqpBranchId: null,
  iqpPartyId: null,
  iqpPriceLevel: null,
  iqpItemId: ITEM_ID,
  iqpItemUnitId: UNIT_ID,
  iqpFromQty: new Prisma.Decimal(10),
  iqpToQty: new Prisma.Decimal(50),
  iqpPriceMode: 'P',
  iqpDiscPct: new Prisma.Decimal(5),
  iqpFlatOff: null,
  iqpPrice: null,
  iqpIsTaxIncl: false,
  iqpEffectiveFrom: new Date('2026-04-01T00:00:00.000Z'),
  iqpEffectiveTo: null,
  iqpIsActive: true,
  iqpIsDeleted: false,
  iqpSyncDate: null,
  iqpCreatedBy: USER_ID,
  iqpCreatedOn: CREATED_ON,
  iqpModifiedBy: null,
  iqpModifiedOn: CREATED_ON,
  ...overrides,
});

/** What Prisma hands back for a write: the stored row with the fields the data set. */
const written = (data: Record<string, unknown>) =>
  slabRow(
    Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    ) as Partial<ItemQtyPrice>,
  );

/** The smallest slab the API takes: mode P (the default) needs its % (notes 139 A4). */
const newSlab = (overrides: Partial<SaveItemQtyPriceDto> = {}): SaveItemQtyPriceDto => ({
  iqp_item_id: ITEM_ID,
  iqp_item_unit_id: UNIT_ID,
  iqp_effective_from: '2026-04-01',
  iqp_disc_pct: 5,
  ...overrides,
});

/** The status and body of the HttpException a call was refused with. */
async function refusalOf(promise: Promise<unknown>): Promise<{ status: number; body: unknown }> {
  const error = await promise.then(
    () => {
      throw new Error('expected the call to be refused');
    },
    (caught: unknown) => caught,
  );
  if (!(error instanceof HttpException)) throw error;
  return { status: error.getStatus(), body: error.getResponse() };
}

const prismaError = (code: string) => Object.assign(new Error(`Prisma ${code}`), { code });

type PrismaMock = {
  itemQtyPrice: {
    findFirst: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  itemUnitConversion: { findFirst: jest.Mock };
  userMaster: { findUnique: jest.Mock };
  $queryRaw: jest.Mock;
  $transaction: jest.Mock;
};

const makePrisma = (): PrismaMock => {
  const prisma: PrismaMock = {
    itemQtyPrice: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => written(data)),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => written(data)),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    // The slab's unit row is a live unit of its item.
    itemUnitConversion: { findFirst: jest.fn().mockResolvedValue({ iucId: UNIT_ID }) },
    // D16: the user has no branch of its own unless a test gives one.
    userMaster: { findUnique: jest.fn().mockResolvedValue({ usrBranchId: null }) },
    // The per-item lock, then the overlap probe: no clash.
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn(),
  };
  prisma.$transaction.mockImplementation(async (callback: (tx: PrismaMock) => unknown) =>
    callback(prisma),
  );
  return prisma;
};

describe('ItemsQtyPriceMasterService', () => {
  let prisma: PrismaMock;
  let audit: { logEntityChange: jest.Mock };
  let grid: {
    loadCandidates: jest.Mock;
    filterPrimaryFromTable: jest.Mock;
    validateBaseSql: jest.Mock;
    runPagedQuery: jest.Mock;
  };
  let context: { getUserId: jest.Mock };
  let service: ItemsQtyPriceMasterService;

  beforeEach(() => {
    prisma = makePrisma();
    audit = { logEntityChange: jest.fn().mockResolvedValue(undefined) };
    grid = {
      loadCandidates: jest.fn().mockResolvedValue([]),
      filterPrimaryFromTable: jest.fn((grids: unknown[]) => grids),
      validateBaseSql: jest.fn(() => ({ isValid: true, normalizedSql: 'SELECT 1' })),
      runPagedQuery: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    };
    context = { getUserId: jest.fn().mockReturnValue(USER_ID) };
    service = new ItemsQtyPriceMasterService(
      prisma as unknown as PrismaService,
      audit as never,
      grid as never,
      context as never,
      // Notes 144 — the REAL writer over this spec's prisma mock (so the
      // itemQtyPrice assertions still see the write); the change log is stubbed.
      new PriceMasterWriter(changeLogStub() as never),
    );
  });

  const createdData = () =>
    (prisma.itemQtyPrice.create.mock.calls[0][0] as { data: Record<string, unknown> }).data;
  const auditEntry = () => audit.logEntityChange.mock.calls[0][0] as Record<string, unknown>;

  // ── save: create ──────────────────────────────────────────────────────────
  describe('save — create (no iqp_id)', () => {
    it('creates the slab as the request user, writing only the fields sent, and audits it', async () => {
      const payload = await service.save(
        newSlab({ iqp_from_qty: 10, iqp_to_qty: 50, iqp_price_mode: 'P', iqp_disc_pct: 5 }),
      );

      expect(prisma.itemQtyPrice.create).toHaveBeenCalledWith({
        data: {
          iqpItemId: ITEM_ID,
          iqpItemUnitId: UNIT_ID,
          iqpEffectiveFrom: new Date('2026-04-01'),
          iqpCreatedOn: expect.any(Date),
          iqpCreatedBy: USER_ID,
          iqpFromQty: 10,
          iqpToQty: 50,
          iqpPriceMode: 'P',
          iqpDiscPct: 5,
        },
        include: expect.objectContaining({
          item: { select: { itemNameEn: true } },
          itemUnitConversion: { select: { unit: { select: { unit_name: true } } } },
        }),
      });
      expect(audit.logEntityChange).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'New',
          tableName: 'item qty price',
          screenName: 'Item Qty Price Master',
          pk: IQP_ID,
          displayName: `${ITEM_ID}:${UNIT_ID}:LALL:[10-50)`,
          originalRecord: null,
          modifiedRecord: payload,
          userId: USER_ID,
          notes: 'Item qty price created',
        }),
        prisma,
      );
      expect(payload).toMatchObject({ iqp_id: IQP_ID, iqp_from_qty: 10, iqp_to_qty: 50 });
    });

    it('takes the creator named in the body over the request user', async () => {
      await service.save(newSlab({ iqp_created_by: 'importer' }));

      expect(createdData().iqpCreatedBy).toBe('importer');
    });

    it('falls back to the default actor when nobody is named and no user is logged in', async () => {
      context.getUserId.mockReturnValue(null);

      await service.save(newSlab());

      expect(createdData().iqpCreatedBy).toBe(DEFAULT_ACTOR);
    });

    it('writes the scope, an explicit null included, and parses the optional dates', async () => {
      await service.save(
        newSlab({
          iqp_company_id: COMPANY_ID,
          iqp_branch_id: BRANCH_ID,
          iqp_party_id: null,
          iqp_price_level: 2,
          iqp_price_mode: 'R',
          iqp_flat_off: 2.5,
          iqp_effective_to: '2026-06-30',
          iqp_sync_date: null,
          iqp_is_tax_incl: true,
          iqp_is_active: false,
        }),
      );

      expect(createdData()).toMatchObject({
        iqpCompanyId: COMPANY_ID,
        iqpBranchId: BRANCH_ID,
        iqpPartyId: null,
        iqpPriceLevel: 2,
        iqpPriceMode: 'R',
        iqpFlatOff: 2.5,
        iqpEffectiveTo: new Date('2026-06-30'),
        iqpSyncDate: null,
        iqpIsTaxIncl: true,
        iqpIsActive: false,
      });
    });

    it('names an open-ended slab of a price level "L<level>:[from-ABOVE)" in the audit', async () => {
      prisma.itemQtyPrice.create.mockResolvedValueOnce(
        slabRow({ iqpPriceLevel: 2, iqpFromQty: new Prisma.Decimal(100), iqpToQty: null }),
      );

      await service.save(newSlab({ iqp_from_qty: 100, iqp_to_qty: null, iqp_price_level: 2 }));

      expect(auditEntry().displayName).toBe(`${ITEM_ID}:${UNIT_ID}:L2:[100-ABOVE)`);
    });

    it('accepts a one-day window and an open-ended slab', async () => {
      await expect(
        service.save(newSlab({ iqp_effective_to: '2026-04-01', iqp_to_qty: null })),
      ).resolves.toMatchObject({ iqp_id: IQP_ID });
    });

    it.each([
      [
        'an effective-from that is not a date',
        { iqp_effective_from: 'not-a-date' },
        'iqp_effective_from',
        ItemQtyPriceErrorCode.DATE_INVALID,
      ],
      [
        'an effective-to that is not a date',
        { iqp_effective_to: 'soon' },
        'iqp_effective_to',
        ItemQtyPriceErrorCode.DATE_INVALID,
      ],
      [
        'a sync date that is not a date',
        { iqp_sync_date: 'yesterday' },
        'iqp_sync_date',
        ItemQtyPriceErrorCode.DATE_INVALID,
      ],
      [
        'an effective-to before the effective-from',
        { iqp_effective_to: '2026-03-31' },
        'iqp_effective_to',
        ItemQtyPriceErrorCode.DATE_RANGE_INVALID,
      ],
      [
        'an upper bound equal to the lower one',
        { iqp_from_qty: 10, iqp_to_qty: 10 },
        'iqp_to_qty',
        ItemQtyPriceErrorCode.QTY_RANGE_INVALID,
      ],
      [
        'an upper bound below the lower one',
        { iqp_from_qty: 10, iqp_to_qty: 5 },
        'iqp_to_qty',
        ItemQtyPriceErrorCode.QTY_RANGE_INVALID,
      ],
      [
        'an upper bound of 0 when the lower one defaults to 0',
        { iqp_to_qty: 0 },
        'iqp_to_qty',
        ItemQtyPriceErrorCode.QTY_RANGE_INVALID,
      ],
    ])('refuses %s and creates nothing', async (_label, overrides, field, code) => {
      const refusal = await refusalOf(service.save(newSlab(overrides)));

      expect(refusal).toMatchObject({ status: 400, body: { errors: [{ field, code }] } });
      expect(prisma.itemQtyPrice.create).not.toHaveBeenCalled();
      expect(audit.logEntityChange).not.toHaveBeenCalled();
    });
  });

  // ── save: batches and the caller's transaction ────────────────────────────
  describe('save — batches', () => {
    it('saves an array in one transaction and answers an array in the same order', async () => {
      prisma.itemQtyPrice.create
        .mockResolvedValueOnce(slabRow({ iqpId: IQP_ID }))
        .mockResolvedValueOnce(slabRow({ iqpId: OTHER_IQP_ID }));

      const payloads = await service.save([newSlab(), newSlab({ iqp_from_qty: 50 })]);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(payloads.map((p) => p.iqp_id)).toEqual([IQP_ID, OTHER_IQP_ID]);
    });

    it('answers a single payload, not an array, for a single slab', async () => {
      await expect(service.save(newSlab())).resolves.not.toBeInstanceOf(Array);
    });

    it("runs inside the caller's transaction instead of opening its own", async () => {
      const tx = makePrisma();

      await service.save([newSlab()], tx as unknown as Prisma.TransactionClient);

      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(tx.itemQtyPrice.create).toHaveBeenCalledTimes(1);
      expect(audit.logEntityChange).toHaveBeenCalledWith(expect.anything(), tx);
    });

    it('fails the whole batch when one slab is refused', async () => {
      const refusal = await refusalOf(
        service.save([newSlab(), newSlab({ iqp_from_qty: 9, iqp_to_qty: 1 })]),
      );

      expect(refusal.status).toBe(400);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });

  // ── save: update ──────────────────────────────────────────────────────────
  describe('save — update (iqp_id present)', () => {
    it('refuses an id with no live slab', async () => {
      const refusal = await refusalOf(service.save(newSlab({ iqp_id: IQP_ID })));

      expect(prisma.itemQtyPrice.findFirst).toHaveBeenCalledWith({
        where: { iqpId: IQP_ID, iqpIsDeleted: false },
        include: expect.any(Object),
      });
      expect(refusal).toMatchObject({
        status: 404,
        body: {
          message: 'Item qty price not found',
          errors: [
            {
              field: 'iqp_id',
              code: ItemQtyPriceErrorCode.NOT_FOUND,
              message: `No item qty price found with id ${IQP_ID}`,
            },
          ],
        },
      });
      expect(prisma.itemQtyPrice.update).not.toHaveBeenCalled();
    });

    it('updates the slab as the request user and audits the before and after', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());

      const payload = await service.save(
        newSlab({ iqp_id: IQP_ID, iqp_price_mode: 'F', iqp_price: 99 }),
      );

      expect(prisma.itemQtyPrice.update).toHaveBeenCalledWith({
        where: { iqpId: IQP_ID },
        data: {
          iqpItemId: ITEM_ID,
          iqpItemUnitId: UNIT_ID,
          iqpEffectiveFrom: new Date('2026-04-01'),
          iqpModifiedOn: expect.any(Date),
          iqpModifiedBy: USER_ID,
          iqpPriceMode: 'F',
          iqpDiscPct: 5,
          iqpPrice: 99,
        },
        include: expect.any(Object),
      });
      expect(prisma.itemQtyPrice.create).not.toHaveBeenCalled();
      expect(auditEntry()).toMatchObject({
        action: 'update',
        pk: IQP_ID,
        originalRecord: expect.objectContaining({ iqp_price_mode: 'P', iqp_price: null }),
        modifiedRecord: payload,
        userId: USER_ID,
        notes: 'Item qty price updated',
      });
    });

    it('takes the modifier named in the body over the request user', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());

      await service.save(newSlab({ iqp_id: IQP_ID, iqp_modified_by: 'importer' }));

      expect(prisma.itemQtyPrice.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ iqpModifiedBy: 'importer' }) as object,
        }),
      );
      expect(auditEntry().userId).toBe('importer');
    });

    it('checks the bounds and the window an update sends against each other', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());

      const qty = await refusalOf(
        service.save(newSlab({ iqp_id: IQP_ID, iqp_from_qty: 30, iqp_to_qty: 20 })),
      );
      const dates = await refusalOf(
        service.save(newSlab({ iqp_id: IQP_ID, iqp_effective_to: '2026-01-01' })),
      );

      expect(qty).toMatchObject({
        status: 400,
        body: { errors: [{ code: ItemQtyPriceErrorCode.QTY_RANGE_INVALID }] },
      });
      expect(dates).toMatchObject({
        status: 400,
        body: { errors: [{ code: ItemQtyPriceErrorCode.DATE_RANGE_INVALID }] },
      });
      expect(prisma.itemQtyPrice.update).not.toHaveBeenCalled();
    });

    it('lets an update open the slab up by clearing its upper bound', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());

      await service.save(newSlab({ iqp_id: IQP_ID, iqp_from_qty: 80, iqp_to_qty: null }));

      expect(prisma.itemQtyPrice.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ iqpFromQty: 80, iqpToQty: null }) as object,
        }),
      );
    });
  });

  // ── notes 139 A4: what a slab must hold ───────────────────────────────────
  describe('slab rules (notes 139 A4)', () => {
    /** The overlap probe's answer: OTHER_IQP_ID holds 5–15 from 2026-04-01, open. */
    const clashWith = (iqpId: string) => [
      {
        iqp_id: iqpId,
        other_id: OTHER_IQP_ID,
        other_from: '5',
        other_to: '15',
        other_effective_from: '2026-04-01',
        other_effective_to: null,
      },
    ];

    it("refuses a unit row that is not one of the item's own and creates nothing", async () => {
      prisma.itemUnitConversion.findFirst.mockResolvedValue(null);

      const refusal = await refusalOf(service.save(newSlab()));

      expect(prisma.itemUnitConversion.findFirst).toHaveBeenCalledWith({
        where: { iucId: UNIT_ID, iucItemId: ITEM_ID, iucIsDeleted: false },
        select: { iucId: true },
      });
      expect(refusal).toMatchObject({
        status: 400,
        body: {
          errors: [{ field: 'iqp_item_unit_id', code: ItemQtyPriceErrorCode.UNIT_NOT_OF_ITEM }],
        },
      });
      expect(prisma.itemQtyPrice.create).not.toHaveBeenCalled();
    });

    it.each([
      ['P', { iqp_disc_pct: null }, 'iqp_disc_pct'],
      ['R', { iqp_flat_off: null }, 'iqp_flat_off'],
      ['F', { iqp_price: undefined }, 'iqp_price'],
    ])('refuses mode %s without its own figure', async (mode, overrides, field) => {
      const refusal = await refusalOf(
        service.save(newSlab({ iqp_price_mode: mode, ...overrides })),
      );

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field, code: ItemQtyPriceErrorCode.VALUE_REQUIRED }] },
      });
      expect(prisma.itemQtyPrice.create).not.toHaveBeenCalled();
    });

    it("judges an update's figure against the stored one when it sends none", async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());

      await expect(
        service.save(newSlab({ iqp_id: IQP_ID, iqp_disc_pct: undefined })),
      ).resolves.toMatchObject({ iqp_id: IQP_ID });
      const switched = await refusalOf(
        service.save(newSlab({ iqp_id: IQP_ID, iqp_price_mode: 'F' })),
      );

      expect(switched).toMatchObject({
        status: 400,
        body: {
          errors: [{ field: 'iqp_price', code: ItemQtyPriceErrorCode.VALUE_REQUIRED }],
        },
      });
    });

    it('refuses a slab that overlaps a live one with a 409 naming the other slab', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([{ locked: 1 }])
        .mockResolvedValueOnce(clashWith(IQP_ID));

      const refusal = await refusalOf(service.save(newSlab({ iqp_from_qty: 1, iqp_to_qty: 10 })));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ field: 'iqp_from_qty', code: ItemQtyPriceErrorCode.OVERLAP }] },
      });
      const message = (refusal.body as { errors: Array<{ message: string }> }).errors[0].message;
      expect(message).toContain(`${OTHER_IQP_ID} (5–15, 2026-04-01 to open)`);
    });

    it('names the clashing payload row of a batch by its index', async () => {
      prisma.itemQtyPrice.create
        .mockResolvedValueOnce(slabRow({ iqpId: IQP_ID }))
        .mockResolvedValueOnce(slabRow({ iqpId: OTHER_IQP_ID }));
      prisma.$queryRaw
        .mockResolvedValueOnce([{ locked: 1 }])
        .mockResolvedValueOnce(clashWith(OTHER_IQP_ID));

      const refusal = await refusalOf(service.save([newSlab(), newSlab({ iqp_from_qty: 50 })]));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ field: '1.iqp_from_qty', code: ItemQtyPriceErrorCode.OVERLAP }] },
      });
    });

    it('refuses a restore that would overlap a live slab', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow({ iqpIsDeleted: true }));
      prisma.$queryRaw
        .mockResolvedValueOnce([{ locked: 1 }])
        .mockResolvedValueOnce(clashWith(IQP_ID));

      const refusal = await refusalOf(service.restore(IQP_ID));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ field: 'iqp_id', code: ItemQtyPriceErrorCode.OVERLAP }] },
      });
    });
  });

  // ── write errors ──────────────────────────────────────────────────────────
  describe('database refusals', () => {
    it('answers a unique-index race (P2002) with a 409 on iqp_item_id', async () => {
      prisma.itemQtyPrice.create.mockRejectedValue(prismaError('P2002'));

      const refusal = await refusalOf(service.save(newSlab()));

      expect(refusal).toMatchObject({
        status: 409,
        body: {
          message: 'Item qty price already exists',
          errors: [{ field: 'iqp_item_id', code: ItemQtyPriceErrorCode.DUPLICATE }],
        },
      });
    });

    it('answers a missing reference (P2003) with a 400', async () => {
      prisma.itemQtyPrice.create.mockRejectedValue(prismaError('P2003'));

      const refusal = await refusalOf(service.save(newSlab()));

      expect(refusal).toMatchObject({
        status: 400,
        body: {
          message: 'Invalid relation reference',
          errors: [{ field: 'iqp_item_id', code: ItemQtyPriceErrorCode.REFERENCE_NOT_FOUND }],
        },
      });
    });

    it('rethrows any other database failure untouched', async () => {
      const failure = new Error('connection reset');
      prisma.itemQtyPrice.create.mockRejectedValue(failure);

      await expect(service.save(newSlab())).rejects.toBe(failure);
    });
  });

  // ── getById ───────────────────────────────────────────────────────────────
  describe('getById', () => {
    it('returns the live slab with every number, date and resolved name', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue({
        ...slabRow({
          iqpCompanyId: COMPANY_ID,
          iqpBranchId: BRANCH_ID,
          iqpPartyId: PARTY_ID,
          iqpPriceLevel: 1,
          iqpFlatOff: new Prisma.Decimal('2.50'),
          iqpPrice: new Prisma.Decimal('120.75'),
          iqpEffectiveTo: new Date('2026-06-30T00:00:00.000Z'),
          iqpSyncDate: new Date('2026-10-02T00:00:00.000Z'),
        }),
        item: { itemNameEn: 'Soap 100g' },
        itemUnitConversion: { unit: { unit_name: 'Box' } },
        company: { compName: 'Zeta Traders' },
        branch: { brName: 'Main' },
        priceLevel: { iplName: 'Wholesale' },
        party: { cusName: 'Ravi Stores' },
      });

      await expect(service.getById(IQP_ID)).resolves.toEqual({
        iqp_id: IQP_ID,
        iqp_company_id: COMPANY_ID,
        iqp_branch_id: BRANCH_ID,
        iqp_party_id: PARTY_ID,
        iqp_price_level: 1,
        iqp_item_id: ITEM_ID,
        iqp_item_unit_id: UNIT_ID,
        iqp_from_qty: 10,
        iqp_to_qty: 50,
        iqp_price_mode: 'P',
        iqp_disc_pct: 5,
        iqp_flat_off: 2.5,
        iqp_price: 120.75,
        iqp_is_tax_incl: false,
        iqp_effective_from: '2026-04-01T00:00:00.000Z',
        iqp_effective_to: '2026-06-30T00:00:00.000Z',
        iqp_is_active: true,
        iqp_is_deleted: false,
        iqp_sync_date: '2026-10-02T00:00:00.000Z',
        iqp_created_on: CREATED_ON.toISOString(),
        iqp_created_by: USER_ID,
        iqp_modified_on: CREATED_ON.toISOString(),
        iqp_modified_by: null,
        iqp_item_name: 'Soap 100g',
        iqp_unit_name: 'Box',
        iqp_company_name: 'Zeta Traders',
        iqp_branch_name: 'Main',
        iqp_price_level_name: 'Wholesale',
        iqp_party_name: 'Ravi Stores',
      });
      expect(prisma.itemQtyPrice.findFirst).toHaveBeenCalledWith({
        where: { iqpId: IQP_ID, iqpIsDeleted: false },
        include: {
          item: { select: { itemNameEn: true } },
          itemUnitConversion: { select: { unit: { select: { unit_name: true } } } },
          company: { select: { compName: true } },
          branch: { select: { brName: true } },
          priceLevel: { select: { iplName: true } },
          party: { select: { cusName: true } },
        },
      });
    });

    it('answers null names for relations the slab does not have', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue({
        ...slabRow(),
        item: null,
        itemUnitConversion: { unit: null },
        company: null,
      });

      await expect(service.getById(IQP_ID)).resolves.toMatchObject({
        iqp_item_name: null,
        iqp_unit_name: null,
        iqp_company_name: null,
        iqp_branch_name: null,
        iqp_price_level_name: null,
        iqp_party_name: null,
      });
    });

    it('refuses an id with no live slab', async () => {
      const refusal = await refusalOf(service.getById(IQP_ID));

      expect(refusal).toMatchObject({
        status: 404,
        body: { errors: [{ code: ItemQtyPriceErrorCode.NOT_FOUND }] },
      });
    });
  });

  // ── list ──────────────────────────────────────────────────────────────────
  describe('list', () => {
    it('serves the configured grid when one exists, and reads no rows itself', async () => {
      grid.loadCandidates.mockResolvedValue([{ gridId: 3n, gridSql: 'SELECT * FROM iqp' }]);
      grid.runPagedQuery.mockResolvedValue({ items: [{ iqp_id: IQP_ID }], total: 1 });

      await expect(service.list({ search: 'soap' })).resolves.toEqual({
        items: [{ iqp_id: IQP_ID }],
        meta: { page: 1, limit: 20, total: 1, total_pages: 1 },
      });
      expect(grid.loadCandidates).toHaveBeenCalledWith(
        expect.objectContaining({ tableName: 'item qty price' }),
      );
      expect(grid.runPagedQuery).toHaveBeenCalledWith(
        expect.objectContaining({ alias: 'item_qty_price_grid', search: 'soap', skip: 0 }),
      );
      expect(prisma.itemQtyPrice.findMany).not.toHaveBeenCalled();
    });

    it('falls back to the live slabs, laddered by item, unit and lower bound', async () => {
      prisma.itemQtyPrice.count.mockResolvedValue(1);
      prisma.itemQtyPrice.findMany.mockResolvedValue([slabRow()]);

      const result = await service.list({});

      expect(prisma.itemQtyPrice.count).toHaveBeenCalledWith({ where: { iqpIsDeleted: false } });
      expect(prisma.itemQtyPrice.findMany).toHaveBeenCalledWith({
        where: { iqpIsDeleted: false },
        include: expect.any(Object),
        orderBy: [
          { iqpItemId: 'asc' },
          { iqpItemUnitId: 'asc' },
          { iqpFromQty: 'asc' },
          { iqpId: 'asc' },
        ],
        skip: 0,
        take: 20,
      });
      expect(result).toEqual({
        items: [expect.objectContaining({ iqp_id: IQP_ID, iqp_item_name: null })],
        meta: { page: 1, limit: 20, total: 1, total_pages: 1 },
      });
    });

    it('filters the fallback by every filter sent, false and 0 included, on the page asked for', async () => {
      await service.list({
        iqp_item_id: ITEM_ID,
        iqp_item_unit_id: UNIT_ID,
        iqp_company_id: COMPANY_ID,
        iqp_branch_id: BRANCH_ID,
        iqp_party_id: PARTY_ID,
        iqp_price_level: 0,
        iqp_is_active: false,
        page: 3,
        limit: 10,
      });

      expect(prisma.itemQtyPrice.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            iqpIsDeleted: false,
            iqpItemId: ITEM_ID,
            iqpItemUnitId: UNIT_ID,
            iqpCompanyId: COMPANY_ID,
            iqpBranchId: BRANCH_ID,
            iqpPartyId: PARTY_ID,
            iqpPriceLevel: 0,
            iqpIsActive: false,
          },
          skip: 20,
          take: 10,
        }),
      );
    });
  });

  // ── softDelete / restore ──────────────────────────────────────────────────
  describe('softDelete', () => {
    it('deletes a live slab with a guarded write and audits it as a cancel', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());

      await expect(service.softDelete(IQP_ID)).resolves.toEqual({
        iqp_id: IQP_ID,
        deleted: true,
      });

      // Found whatever its state, so restore can share the read.
      expect(prisma.itemQtyPrice.findFirst).toHaveBeenCalledWith({
        where: { iqpId: IQP_ID },
        include: expect.any(Object),
      });
      expect(prisma.itemQtyPrice.updateMany).toHaveBeenCalledWith({
        where: { iqpId: IQP_ID, iqpIsDeleted: false },
        data: { iqpIsDeleted: true, iqpModifiedOn: expect.any(Date), iqpModifiedBy: USER_ID },
      });
      expect(auditEntry()).toMatchObject({
        action: 'cancel',
        pk: IQP_ID,
        displayName: `${ITEM_ID}:${UNIT_ID}:LALL:[10-50)`,
        originalRecord: expect.objectContaining({ iqp_is_deleted: false }),
        modifiedRecord: expect.objectContaining({ iqp_is_deleted: true, iqp_modified_by: USER_ID }),
        userId: USER_ID,
        notes: 'Item qty price soft deleted',
      });
    });

    it('refuses a slab that is already deleted with a 409 that points at restore', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow({ iqpIsDeleted: true }));

      const refusal = await refusalOf(service.softDelete(IQP_ID));

      expect(refusal).toEqual({
        status: 409,
        body: {
          success: false,
          message: 'This qty price slab is already deleted',
          errors: [
            {
              field: 'iqp_id',
              code: ItemQtyPriceErrorCode.ALREADY_DELETED,
              message: 'Nothing to delete. To bring it back use POST /item-qty-prices/restore.',
            },
          ],
        },
      });
      expect(prisma.itemQtyPrice.updateMany).not.toHaveBeenCalled();
    });

    it('refuses an id with no slab', async () => {
      const refusal = await refusalOf(service.softDelete(IQP_ID));

      expect(refusal.status).toBe(404);
    });

    it('refuses when the slab changed between the read and the write', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());
      prisma.itemQtyPrice.updateMany.mockResolvedValue({ count: 0 });

      const refusal = await refusalOf(service.softDelete(IQP_ID));

      expect(refusal.status).toBe(404);
      expect(audit.logEntityChange).not.toHaveBeenCalled();
    });

    it('stamps the default actor when nobody is logged in', async () => {
      context.getUserId.mockReturnValue(null);
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());

      await service.softDelete(IQP_ID);

      expect(prisma.itemQtyPrice.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ iqpModifiedBy: DEFAULT_ACTOR }) as object,
        }),
      );
      expect(auditEntry().userId).toBe(DEFAULT_ACTOR);
    });

    it('deletes a batch in one transaction and answers an array', async () => {
      prisma.itemQtyPrice.findFirst
        .mockResolvedValueOnce(slabRow({ iqpId: IQP_ID }))
        .mockResolvedValueOnce(slabRow({ iqpId: OTHER_IQP_ID }));

      await expect(service.softDelete([IQP_ID, OTHER_IQP_ID])).resolves.toEqual([
        { iqp_id: IQP_ID, deleted: true },
        { iqp_id: OTHER_IQP_ID, deleted: true },
      ]);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('fails the whole batch at the first slab it cannot delete', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValueOnce(slabRow()).mockResolvedValueOnce(null);

      const refusal = await refusalOf(service.softDelete([IQP_ID, OTHER_IQP_ID]));

      expect(refusal.status).toBe(404);
    });
  });

  describe('restore', () => {
    it('brings a deleted slab back with a guarded write and audits it as an update', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow({ iqpIsDeleted: true }));

      await expect(service.restore(IQP_ID)).resolves.toEqual({ iqp_id: IQP_ID, deleted: false });

      expect(prisma.itemQtyPrice.updateMany).toHaveBeenCalledWith({
        where: { iqpId: IQP_ID, iqpIsDeleted: true },
        data: { iqpIsDeleted: false, iqpModifiedOn: expect.any(Date), iqpModifiedBy: USER_ID },
      });
      expect(auditEntry()).toMatchObject({
        action: 'update',
        notes: 'Item qty price restored',
        modifiedRecord: expect.objectContaining({ iqp_is_deleted: false }),
      });
    });

    it('refuses a slab that is not deleted with a 409', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());

      const refusal = await refusalOf(service.restore(IQP_ID));

      expect(refusal).toMatchObject({
        status: 409,
        body: {
          message: 'This qty price slab is not deleted',
          errors: [{ code: ItemQtyPriceErrorCode.NOT_DELETED, message: 'Nothing to restore.' }],
        },
      });
    });

    it('answers a live slab already holding the same key (P2002) with a 409', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow({ iqpIsDeleted: true }));
      prisma.itemQtyPrice.updateMany.mockRejectedValue(prismaError('P2002'));

      const refusal = await refusalOf(service.restore(IQP_ID));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ code: ItemQtyPriceErrorCode.DUPLICATE }] },
      });
    });

    it('restores a batch and answers an array', async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow({ iqpIsDeleted: true }));

      await expect(service.restore([IQP_ID])).resolves.toEqual([
        { iqp_id: IQP_ID, deleted: false },
      ]);
    });
  });
  // ── plan 2026-11-05 §4.3 / §4.6 items 4–5 — rights, C6, Q9, tx ─────────────
  describe('menu 244 rights and the slab rules (Qty-wise Prices one form)', () => {
    const levelsAre = (ids: number[]) =>
      prisma.$queryRaw.mockImplementation((strings: TemplateStringsArray) =>
        Promise.resolve(
          strings.join('?').includes('fixed.price_levels')
            ? ids.map((id) => ({ id }))
            : strings.join('?').includes('public.user_menus')
              ? [
                  {
                    um_can_view: true,
                    um_can_create: false,
                    um_can_edit: true,
                    um_can_delete: false,
                  },
                ]
              : [],
        ),
      );

    it('assertSaveRights asks CREATE for a new row and EDIT for a row with an id', async () => {
      levelsAre([1, 2, 3, 4]);
      await expect(service.assertSaveRights([{ iqp_id: IQP_ID }])).resolves.toBeUndefined();
      const refusal = await refusalOf(service.assertSaveRights([{}, { iqp_id: IQP_ID }]));
      expect(refusal.status).toBe(403);
      expect(refusal.body).toMatchObject({ errors: [{ code: 'ITEM_QTY_PRICE_RIGHT_CREATE' }] });
      await expect(refusalOf(service.assertRight('delete', 'remove'))).resolves.toMatchObject({
        status: 403,
        body: { errors: [{ code: 'ITEM_QTY_PRICE_RIGHT_DELETE' }] },
      });
    });

    it('assertSellingLevels refuses 5 / 6 / 7 and an inactive level, the stored one on an update', async () => {
      levelsAre([1, 2]);
      await expect(
        service.assertSellingLevels(prisma as never, [
          { iqp_price_level: null },
          { iqp_price_level: 2 },
        ]),
      ).resolves.toBeUndefined();
      const refusal = await refusalOf(
        service.assertSellingLevels(
          prisma as never,
          [{ iqp_price_level: 1 }, { iqp_price_level: 3 }],
          'slabs.',
        ),
      );
      expect(refusal).toMatchObject({
        status: 422,
        body: {
          errors: [{ field: 'slabs.1.iqp_price_level', code: 'ITEM_QTY_PRICE_LEVEL_NOT_SELLING' }],
        },
      });
      // an update that leaves the level out keeps the stored 7 (a CHILLI POWDER test row): refused
      prisma.itemQtyPrice.findMany.mockResolvedValue([
        {
          iqpId: IQP_ID,
          iqpItemId: ITEM_ID,
          iqpBranchId: null,
          iqpPriceLevel: 7,
          iqpIsDeleted: false,
        },
      ]);
      await expect(
        refusalOf(service.assertSellingLevels(prisma as never, [{ iqp_id: IQP_ID }])),
      ).resolves.toMatchObject({ status: 422 });
    });

    it('assertChainSlabsAllowed (Q9): a branch-blank slab needs an HQ user type', async () => {
      const userType = jest.fn().mockReturnValue('USER');
      (context as unknown as { getUserType: jest.Mock }).getUserType = userType;
      const refusal = await refusalOf(
        service.assertChainSlabsAllowed(prisma as never, [
          { iqp_branch_id: 'B1' },
          { iqp_branch_id: null },
        ]),
      );
      expect(refusal).toMatchObject({
        status: 403,
        body: { errors: [{ field: '1.iqp_branch_id', code: 'ITEM_QTY_PRICE_CHAIN_HQ_ONLY' }] },
      });
      // an update that leaves the branch out keeps the stored one
      prisma.itemQtyPrice.findMany.mockResolvedValue([
        {
          iqpId: IQP_ID,
          iqpItemId: ITEM_ID,
          iqpBranchId: null,
          iqpPriceLevel: null,
          iqpIsDeleted: false,
        },
      ]);
      await expect(
        refusalOf(service.assertChainSlabsAllowed(prisma as never, [{ iqp_id: IQP_ID }])),
      ).resolves.toMatchObject({ status: 403 });
      userType.mockReturnValue('SUPER ADMIN');
      await expect(
        service.assertChainSlabsAllowed(prisma as never, [{ iqp_branch_id: null }]),
      ).resolves.toBeUndefined();
    });

    it('assertSaveRightsOfBody reads the rights off the raw body, before it is validated', async () => {
      levelsAre([1, 2, 3, 4]); // VIEW + EDIT, no CREATE
      // a row with an iqp_id (even one that would not validate) needs EDIT only
      await expect(service.assertSaveRightsOfBody([{ iqp_id: 'not-a-uuid' }])).resolves.toBeUndefined();
      // a row without one needs CREATE: 403 before any 400 about the body
      await expect(
        refusalOf(service.assertSaveRightsOfBody([{ iqp_price_mode: 'X' }, { iqp_id: '' }])),
      ).resolves.toMatchObject({
        status: 403,
        body: { errors: [{ code: 'ITEM_QTY_PRICE_RIGHT_CREATE' }] },
      });
      // a body naming no row: CREATE or EDIT will do (EDIT is held), the shape check answers next
      await expect(service.assertSaveRightsOfBody({ not: 'an array' })).resolves.toBeUndefined();
      await expect(service.assertSaveRightsOfBody([])).resolves.toBeUndefined();
      prisma.$queryRaw.mockResolvedValue([]); // no user_menus row: no rights
      await expect(refusalOf(service.assertSaveRightsOfBody({}))).resolves.toMatchObject({
        status: 403,
        body: { errors: [{ code: 'ITEM_QTY_PRICE_RIGHT_CREATE' }] },
      });
    });

    describe('D16 own branch (review fix C-d)', () => {
      const OTHER_BRANCH = '019c6f6c-be87-7a11-8905-36092c46aa0b';
      const asUser = (userType: string, branchId: string | null) => {
        const ctx = context as unknown as { getUserType: jest.Mock; getBranchId: jest.Mock };
        ctx.getUserType = jest.fn().mockReturnValue(userType);
        ctx.getBranchId = jest.fn().mockReturnValue(branchId);
      };
      const storedAt = (branchId: string | null, iqpId = IQP_ID) => ({
        iqpId,
        iqpItemId: ITEM_ID,
        iqpBranchId: branchId,
        iqpPriceLevel: null,
        iqpIsDeleted: false,
      });

      it('lets a non-HQ user save a slab of its logged-in branch only', async () => {
        asUser('STORE MANAGER', BRANCH_ID.toUpperCase());
        await expect(
          service.assertOwnBranchSlabs(prisma as never, [{ iqp_branch_id: BRANCH_ID }]),
        ).resolves.toBeUndefined();
        const refusal = await refusalOf(
          service.assertOwnBranchSlabs(
            prisma as never,
            [{ iqp_branch_id: BRANCH_ID }, { iqp_branch_id: OTHER_BRANCH }],
            'slabs.',
          ),
        );
        expect(refusal).toMatchObject({
          status: 403,
          body: {
            errors: [{ field: 'slabs.1.iqp_branch_id', code: ItemQtyPriceErrorCode.OTHER_BRANCH }],
          },
        });
      });

      it("a change needs the STORED branch to be the user's too, and the branch after the save", async () => {
        asUser('USER', BRANCH_ID);
        // another branch's slab, moved to mine: refused (its stored branch is not mine)
        prisma.itemQtyPrice.findMany.mockResolvedValue([storedAt(OTHER_BRANCH)]);
        await expect(
          refusalOf(
            service.assertOwnBranchSlabs(prisma as never, [
              { iqp_id: IQP_ID, iqp_branch_id: BRANCH_ID },
            ]),
          ),
        ).resolves.toMatchObject({ status: 403, body: { errors: [{ field: '0.iqp_branch_id' }] } });
        // an all-branches slab is head office's
        prisma.itemQtyPrice.findMany.mockResolvedValue([storedAt(null)]);
        await expect(
          refusalOf(
            service.assertOwnBranchSlabs(prisma as never, [
              { iqp_id: IQP_ID, iqp_branch_id: BRANCH_ID },
            ]),
          ),
        ).resolves.toMatchObject({ status: 403 });
        // my slab, branch left out: kept, so allowed; moved to another branch: refused
        prisma.itemQtyPrice.findMany.mockResolvedValue([storedAt(BRANCH_ID)]);
        await expect(
          service.assertOwnBranchSlabs(prisma as never, [{ iqp_id: IQP_ID.toUpperCase() }]),
        ).resolves.toBeUndefined();
        await expect(
          refusalOf(
            service.assertOwnBranchSlabs(prisma as never, [
              { iqp_id: IQP_ID, iqp_branch_id: OTHER_BRANCH },
            ]),
          ),
        ).resolves.toMatchObject({ status: 403 });
        // a blank branch after the save is CHAIN_HQ_ONLY's (run first), not this rule's
        await expect(
          service.assertOwnBranchSlabs(prisma as never, [{ iqp_branch_id: null }]),
        ).resolves.toBeUndefined();
      });

      it('a session with no logged-in branch owns none; head office is not checked', async () => {
        asUser('USER', null);
        const refusal = await refusalOf(
          service.assertOwnBranchSlabs(prisma as never, [{ iqp_branch_id: BRANCH_ID }]),
        );
        expect(refusal).toMatchObject({
          status: 403,
          body: { errors: [{ code: ItemQtyPriceErrorCode.OTHER_BRANCH }] },
        });
        expect((refusal.body as { errors: Array<{ message: string }> }).errors[0].message).toContain(
          'This login has no branch',
        );
        asUser('SUPER ADMIN', null);
        await expect(
          service.assertOwnBranchSlabs(prisma as never, [{ iqp_branch_id: OTHER_BRANCH }]),
        ).resolves.toBeUndefined();
        prisma.itemQtyPrice.findMany.mockResolvedValue([storedAt(OTHER_BRANCH)]);
        await expect(service.assertOwnBranchSlabIdsOf([IQP_ID])).resolves.toBeUndefined();
        expect(prisma.itemQtyPrice.findMany).not.toHaveBeenCalled();
      });

      it("no logged-in branch: the user's own branch (usr_branch_id) stands in (user 2026-11-07)", async () => {
        asUser('USER', null);
        prisma.userMaster.findUnique.mockResolvedValue({ usrBranchId: BRANCH_ID.toUpperCase() });
        await expect(
          service.assertOwnBranchSlabs(prisma as never, [{ iqp_branch_id: BRANCH_ID }]),
        ).resolves.toBeUndefined();
        expect(prisma.userMaster.findUnique).toHaveBeenCalledWith({
          where: { usrId: USER_ID },
          select: { usrBranchId: true },
        });
        await expect(
          refusalOf(service.assertOwnBranchSlabs(prisma as never, [{ iqp_branch_id: OTHER_BRANCH }])),
        ).resolves.toMatchObject({
          status: 403,
          body: { errors: [{ field: '0.iqp_branch_id', code: ItemQtyPriceErrorCode.OTHER_BRANCH }] },
        });
        prisma.itemQtyPrice.findMany.mockResolvedValue([
          storedAt(BRANCH_ID),
          storedAt(OTHER_BRANCH, OTHER_IQP_ID),
        ]);
        await expect(service.assertOwnBranchSlabIdsOf(IQP_ID)).resolves.toBeUndefined();
        await expect(refusalOf(service.assertOwnBranchSlabIdsOf(OTHER_IQP_ID))).resolves.toMatchObject(
          { status: 403 },
        );
        // a logged-in branch wins: the user's own branch is not read
        prisma.userMaster.findUnique.mockClear();
        asUser('USER', OTHER_BRANCH);
        await expect(
          service.assertOwnBranchSlabs(prisma as never, [{ iqp_branch_id: OTHER_BRANCH }]),
        ).resolves.toBeUndefined();
        expect(prisma.userMaster.findUnique).not.toHaveBeenCalled();
      });

      it('delete / restore: the stored branch must be mine; an unknown id is left to the 404', async () => {
        asUser('USER', BRANCH_ID);
        prisma.itemQtyPrice.findMany.mockResolvedValue([
          storedAt(BRANCH_ID),
          storedAt(OTHER_BRANCH, OTHER_IQP_ID),
        ]);
        await expect(service.assertOwnBranchSlabIdsOf(IQP_ID)).resolves.toBeUndefined();
        await expect(
          service.assertOwnBranchSlabIdsOf(['019c6f6c-be87-7a11-8905-36092c46aaff']),
        ).resolves.toBeUndefined();
        await expect(refusalOf(service.assertOwnBranchSlabIdsOf(OTHER_IQP_ID))).resolves.toMatchObject(
          { status: 403, body: { errors: [{ field: 'iqp_id', code: 'ITEM_QTY_PRICE_OTHER_BRANCH' }] } },
        );
        await expect(
          refusalOf(service.assertOwnBranchSlabIdsOf([IQP_ID, OTHER_IQP_ID.toUpperCase()])),
        ).resolves.toMatchObject({ body: { errors: [{ field: '1.iqp_id' }] } });
        await expect(
          refusalOf(
            service.assertOwnBranchSlabIds(
              prisma as never,
              [OTHER_IQP_ID],
              (index) => `deleteSlabIds.${index}`,
            ),
          ),
        ).resolves.toMatchObject({ body: { errors: [{ field: 'deleteSlabIds.0' }] } });
      });
    });

    describe("save's fieldPrefix (save-with-rates, review fix C-e)", () => {
      /** The overlap probe's answer: OTHER_IQP_ID holds 5–15 from 2026-04-01, open. */
      const clashWith = (iqpId: string) => [
        {
          iqp_id: iqpId,
          other_id: OTHER_IQP_ID,
          other_from: '5',
          other_to: '15',
          other_effective_from: '2026-04-01',
          other_effective_to: null,
        },
      ];

      it('files a row refusal under <prefix><index>.<field>', async () => {
        const refusal = await refusalOf(
          service.save(
            [newSlab(), newSlab({ iqp_from_qty: 20, iqp_to_qty: 10 })],
            prisma as never,
            { fieldPrefix: 'slabs.' },
          ),
        );
        expect(refusal).toMatchObject({
          status: 400,
          body: {
            errors: [
              { field: 'slabs.1.iqp_to_qty', code: ItemQtyPriceErrorCode.QTY_RANGE_INVALID },
            ],
          },
        });
      });

      it('words a database refusal first, then files it under the row (DUPLICATE)', async () => {
        prisma.itemQtyPrice.create
          .mockResolvedValueOnce(slabRow())
          .mockRejectedValueOnce(prismaError('P2002'));
        const refusal = await refusalOf(
          service.save([newSlab(), newSlab({ iqp_from_qty: 60 })], prisma as never, {
            fieldPrefix: 'slabs.',
          }),
        );
        expect(refusal).toMatchObject({
          status: 409,
          body: { errors: [{ field: 'slabs.1.iqp_item_id', code: ItemQtyPriceErrorCode.DUPLICATE }] },
        });
      });

      it('puts the prefix in front of the overlap index; /create (no prefix) answers as before', async () => {
        const clash = () => {
          prisma.itemQtyPrice.create
            .mockResolvedValueOnce(slabRow({ iqpId: IQP_ID }))
            .mockResolvedValueOnce(slabRow({ iqpId: OTHER_IQP_ID }));
          prisma.$queryRaw
            .mockResolvedValueOnce([{ locked: 1 }])
            .mockResolvedValueOnce(clashWith(OTHER_IQP_ID));
        };
        clash();
        await expect(
          refusalOf(
            service.save([newSlab(), newSlab({ iqp_from_qty: 50 })], prisma as never, {
              fieldPrefix: 'slabs.',
            }),
          ),
        ).resolves.toMatchObject({
          status: 409,
          body: { errors: [{ field: 'slabs.1.iqp_from_qty', code: ItemQtyPriceErrorCode.OVERLAP }] },
        });
        clash();
        await expect(
          refusalOf(service.save([newSlab(), newSlab({ iqp_from_qty: 50 })])),
        ).resolves.toMatchObject({ body: { errors: [{ field: '1.iqp_from_qty' }] } });
        prisma.itemQtyPrice.create.mockReset();
        prisma.itemQtyPrice.create.mockImplementation(
          async ({ data }: { data: Record<string, unknown> }) => written(data),
        );
        await expect(
          refusalOf(service.save([newSlab({ iqp_from_qty: 20, iqp_to_qty: 10 })])),
        ).resolves.toMatchObject({ body: { errors: [{ field: 'iqp_to_qty' }] } });
      });
    });

    it("softDelete / restore run in the caller's transaction when given one", async () => {
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());
      await service.softDelete([IQP_ID], prisma as never);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.itemQtyPrice.updateMany).toHaveBeenCalledTimes(1);
    });
  });

  // ── Qty-wise Prices test fixes 2026-12-03 (owner Q5 / Q11) ─────────────────
  describe('S2 — slab figures in range (ITEM_QTY_PRICE_PCT_RANGE / _VALUE_NEGATIVE)', () => {
    it('slabValueErrors: % off 0 to below 100, ₹ off and fixed price from 0; only figures sent', () => {
      expect(slabValueErrors({ iqp_disc_pct: 0 })).toEqual([]);
      expect(slabValueErrors({ iqp_disc_pct: 99.999 })).toEqual([]);
      // review R2: 100 % is refused here too (the judgement skipped other-branch / inactive slabs)
      expect(slabValueErrors({ iqp_disc_pct: 100 })).toEqual([
        expect.objectContaining({ field: 'iqp_disc_pct', code: 'ITEM_QTY_PRICE_PCT_RANGE' }),
      ]);
      expect(slabValueErrors({ iqp_disc_pct: null, iqp_flat_off: 0, iqp_price: 0 })).toEqual([]);
      expect(slabValueErrors({})).toEqual([]);
      expect(slabValueErrors({ iqp_disc_pct: 120 }, 'slabs.2.')).toEqual([
        expect.objectContaining({ field: 'slabs.2.iqp_disc_pct', code: 'ITEM_QTY_PRICE_PCT_RANGE' }),
      ]);
      expect(slabValueErrors({ iqp_disc_pct: 100.01 })[0].code).toBe('ITEM_QTY_PRICE_PCT_RANGE');
      expect(slabValueErrors({ iqp_disc_pct: -5, iqp_flat_off: -1, iqp_price: -0.01 })).toEqual([
        expect.objectContaining({ field: 'iqp_disc_pct', code: 'ITEM_QTY_PRICE_PCT_RANGE' }),
        expect.objectContaining({ field: 'iqp_flat_off', code: 'ITEM_QTY_PRICE_VALUE_NEGATIVE' }),
        expect.objectContaining({ field: 'iqp_price', code: 'ITEM_QTY_PRICE_VALUE_NEGATIVE' }),
      ]);
    });

    it('assertSlabValues answers 422 naming every bad row by <prefix><index>.<figure>', async () => {
      expect(() => service.assertSlabValues([newSlab(), newSlab({ iqp_disc_pct: 50 })], 'slabs.')).not.toThrow();
      const refusal = await refusalOf(
        Promise.resolve().then(() =>
          service.assertSlabValues(
            [newSlab(), newSlab({ iqp_disc_pct: 150 }), newSlab({ iqp_flat_off: -3 })],
            'slabs.',
          ),
        ),
      );
      expect(refusal).toMatchObject({
        status: 422,
        body: {
          errors: [
            { field: 'slabs.1.iqp_disc_pct', code: 'ITEM_QTY_PRICE_PCT_RANGE' },
            { field: 'slabs.2.iqp_flat_off', code: 'ITEM_QTY_PRICE_VALUE_NEGATIVE' },
          ],
        },
      });
    });

    it('the writer refuses 120 % off with a 422, creating nothing (/create answers it too)', async () => {
      const refusal = await refusalOf(service.save(newSlab({ iqp_disc_pct: 120 })));
      expect(refusal).toMatchObject({
        status: 422,
        body: { errors: [{ field: 'iqp_disc_pct', code: ItemQtyPriceErrorCode.PCT_RANGE }] },
      });
      expect(prisma.itemQtyPrice.create).not.toHaveBeenCalled();
      // an update that sends a negative ₹ off is refused the same way
      prisma.itemQtyPrice.findFirst.mockResolvedValue(slabRow());
      await expect(
        refusalOf(service.save(newSlab({ iqp_id: IQP_ID, iqp_price_mode: 'R', iqp_flat_off: -1 }))),
      ).resolves.toMatchObject({ status: 422, body: { errors: [{ code: 'ITEM_QTY_PRICE_VALUE_NEGATIVE' }] } });
      expect(prisma.itemQtyPrice.update).not.toHaveBeenCalled();
    });
  });

  describe("S3 — another company's slab is shown, never changed (owner Q11)", () => {
    const OTHER_COMPANY = '019c6f6c-be87-7a11-8905-36092c46aa0c';
    const storedOf = (companyId: string | null, iqpId = IQP_ID, compName: string | null = null) => ({
      iqpId,
      iqpItemId: ITEM_ID,
      iqpCompanyId: companyId,
      iqpBranchId: null,
      iqpPriceLevel: null,
      iqpIsDeleted: false,
      company: compName ? { compName } : null,
    });
    beforeEach(() => {
      (prisma as unknown as { company: { findMany: jest.Mock } }).company = {
        findMany: jest.fn().mockResolvedValue([{ compId: OTHER_COMPANY, compName: 'bana' }]),
      };
    });

    it("readStoredSlabs carries the slab's company and its name", async () => {
      prisma.itemQtyPrice.findMany.mockResolvedValue([storedOf(OTHER_COMPANY, IQP_ID, 'bana')]);
      const stored = await service.readStoredSlabs(prisma as never, [IQP_ID]);
      expect(stored.get(IQP_ID)).toMatchObject({ companyId: OTHER_COMPANY, companyName: 'bana' });
    });

    it('a save may keep / make a slab this company\'s or every company\'s, never another\'s', async () => {
      prisma.itemQtyPrice.findMany.mockResolvedValue([
        storedOf(COMPANY_ID),
        storedOf(null, OTHER_IQP_ID),
      ]);
      // mine (company left out), shared, a new one for me, a new shared one: allowed
      await expect(
        service.assertOwnCompanySlabs(
          prisma as never,
          [
            { iqp_id: IQP_ID.toUpperCase() },
            { iqp_id: OTHER_IQP_ID },
            { iqp_company_id: COMPANY_ID.toUpperCase() },
            { iqp_company_id: null },
            {},
          ],
          COMPANY_ID,
        ),
      ).resolves.toBeUndefined();
      // a new slab for another company, and mine moved to another company: refused, both named
      const refusal = await refusalOf(
        service.assertOwnCompanySlabs(
          prisma as never,
          [{ iqp_company_id: OTHER_COMPANY }, { iqp_id: IQP_ID, iqp_company_id: OTHER_COMPANY }],
          COMPANY_ID,
          'slabs.',
        ),
      );
      expect(refusal).toMatchObject({
        status: 403,
        body: {
          errors: [
            {
              field: 'slabs.0.iqp_company_id',
              code: 'AUTH_COMPANY_NOT_ALLOWED',
              rule: 'OTHER_COMPANY_SLAB',
              iqpId: null,
              companyId: OTHER_COMPANY,
              params: { company: 'bana' },
            },
            { field: 'slabs.1.iqp_company_id', iqpId: IQP_ID, companyId: OTHER_COMPANY },
          ],
        },
      });
    });

    it("another company's stored slab is refused even when the save moves it to mine", async () => {
      prisma.itemQtyPrice.findMany.mockResolvedValue([storedOf(OTHER_COMPANY, IQP_ID, 'bana')]);
      await expect(
        refusalOf(
          service.assertOwnCompanySlabs(
            prisma as never,
            [{ iqp_id: IQP_ID, iqp_company_id: COMPANY_ID }],
            COMPANY_ID,
          ),
        ),
      ).resolves.toMatchObject({
        status: 403,
        body: { errors: [{ field: '0.iqp_company_id', params: { company: 'bana' } }] },
      });
      // the stored name is used: no company read
      expect(
        (prisma as unknown as { company: { findMany: jest.Mock } }).company.findMany,
      ).not.toHaveBeenCalled();
    });

    it('delete / restore: a stored slab of another company is refused; shared, mine and unknown pass', async () => {
      prisma.itemQtyPrice.findMany.mockResolvedValue([
        storedOf(COMPANY_ID),
        storedOf(OTHER_COMPANY, OTHER_IQP_ID, 'bana'),
      ]);
      await expect(
        service.assertOwnCompanySlabIds(
          prisma as never,
          [IQP_ID, '019c6f6c-be87-7a11-8905-36092c46aaff'],
          COMPANY_ID,
          (index) => `deleteSlabIds.${index}`,
        ),
      ).resolves.toBeUndefined();
      await expect(
        refusalOf(
          service.assertOwnCompanySlabIds(
            prisma as never,
            [IQP_ID, OTHER_IQP_ID.toUpperCase()],
            COMPANY_ID,
            (index) => `deleteSlabIds.${index}`,
          ),
        ),
      ).resolves.toMatchObject({
        status: 403,
        body: { errors: [{ field: 'deleteSlabIds.1', code: 'AUTH_COMPANY_NOT_ALLOWED', iqpId: OTHER_IQP_ID }] },
      });
    });

    it("/create, /delete, /restore judge by the login's company (none = owns no company's slab)", async () => {
      const ctx = context as unknown as { getCompanyId: jest.Mock };
      ctx.getCompanyId = jest.fn().mockReturnValue(COMPANY_ID);
      prisma.itemQtyPrice.findMany.mockResolvedValue([storedOf(OTHER_COMPANY, OTHER_IQP_ID, 'bana')]);
      await expect(service.assertOwnCompanySlabsOf([{ iqp_company_id: COMPANY_ID }])).resolves.toBeUndefined();
      await expect(refusalOf(service.assertOwnCompanySlabIdsOf(OTHER_IQP_ID))).resolves.toMatchObject({
        status: 403,
        body: { errors: [{ field: 'iqp_id' }] },
      });
      await expect(refusalOf(service.assertOwnCompanySlabIdsOf([OTHER_IQP_ID]))).resolves.toMatchObject({
        body: { errors: [{ field: '0.iqp_id' }] },
      });
      ctx.getCompanyId.mockReturnValue(null);
      const refusal = await refusalOf(service.assertOwnCompanySlabsOf([{ iqp_company_id: COMPANY_ID }]));
      expect((refusal.body as { errors: Array<{ message: string }> }).errors[0].message).toContain(
        'works in no company',
      );
      await expect(service.assertOwnCompanySlabsOf([{ iqp_company_id: null }])).resolves.toBeUndefined();
    });
  });

  describe("S3b — a slab added or changed names a branch of its company (coordinator 2026-12-03)", () => {
    const OTHER_COMPANY = '019c6f6c-be87-7a11-8905-36092c46aa0c';
    const OTHER_BRANCH = '019c6f6c-be87-7a11-8905-36092c46aa0d';
    const UNKNOWN_BRANCH = '019c6f6c-be87-7a11-8905-36092c46aa0e';
    let branches: jest.Mock;
    let companies: jest.Mock;
    beforeEach(() => {
      branches = jest.fn(async ({ where }: { where: { brId: { in: string[] } } }) =>
        [
          { brId: BRANCH_ID, brCompId: COMPANY_ID, brName: 'Own Branch' },
          { brId: OTHER_BRANCH, brCompId: OTHER_COMPANY, brName: 'hap chennai' },
        ].filter((branch) => where.brId.in.includes(branch.brId)),
      );
      companies = jest.fn().mockResolvedValue([
        { compId: COMPANY_ID, compName: 'Amazon' },
        { compId: OTHER_COMPANY, compName: 'HAP' },
      ]);
      const client = prisma as unknown as Record<string, unknown>;
      client.branchMaster = { findMany: branches };
      client.company = { findMany: companies };
    });

    it('a new slab: its own company\'s branch, or blank, passes; another company\'s or no branch is refused', async () => {
      await expect(
        service.assertSlabBranchesOfCompany(
          prisma as never,
          [
            newSlab({ iqp_company_id: COMPANY_ID, iqp_branch_id: BRANCH_ID.toUpperCase() }),
            newSlab({ iqp_company_id: OTHER_COMPANY, iqp_branch_id: OTHER_BRANCH }),
            newSlab({ iqp_branch_id: BRANCH_ID }), // company blank: the request's company
            newSlab({ iqp_company_id: COMPANY_ID, iqp_branch_id: null }),
          ],
          COMPANY_ID,
        ),
      ).resolves.toBeUndefined();
      const refusal = await refusalOf(
        service.assertSlabBranchesOfCompany(
          prisma as never,
          [
            newSlab({ iqp_company_id: COMPANY_ID, iqp_branch_id: BRANCH_ID }),
            newSlab({ iqp_company_id: COMPANY_ID, iqp_branch_id: OTHER_BRANCH }),
            newSlab({ iqp_branch_id: OTHER_BRANCH }),
            newSlab({ iqp_company_id: COMPANY_ID, iqp_branch_id: UNKNOWN_BRANCH }),
          ],
          COMPANY_ID,
          'slabs.',
        ),
      );
      expect(refusal).toMatchObject({
        status: 403,
        body: {
          errors: [
            {
              field: 'slabs.1.iqp_branch_id',
              code: 'AUTH_BRANCH_NOT_ALLOWED',
              rule: 'SLAB_BRANCH_OF_COMPANY',
              iqpId: null,
              branchId: OTHER_BRANCH,
              branchCompanyId: OTHER_COMPANY,
              companyId: COMPANY_ID,
              params: { branch: 'hap chennai', company: 'Amazon' },
            },
            { field: 'slabs.2.iqp_branch_id', companyId: COMPANY_ID },
            {
              field: 'slabs.3.iqp_branch_id',
              branchCompanyId: null,
              params: { branch: UNKNOWN_BRANCH, company: 'Amazon' },
            },
          ],
        },
      });
      expect((refusal.body as { errors: unknown[] }).errors).toHaveLength(3);
    });

    it('a stored slab on another company\'s branch: untouched passes, changed is refused', async () => {
      const leftover = slabRow({ iqpCompanyId: COMPANY_ID, iqpBranchId: OTHER_BRANCH });
      prisma.itemQtyPrice.findMany.mockResolvedValue([leftover]);
      // sent as stored (the Q12 "hap chennai" leftover the screen re-sends): not judged
      await expect(
        service.assertSlabBranchesOfCompany(
          prisma as never,
          [{ ...newSlab(), iqp_id: IQP_ID, iqp_from_qty: 10, iqp_to_qty: 50, iqp_modified_by: 'VKPOS' }],
          COMPANY_ID,
        ),
      ).resolves.toBeUndefined();
      // a figure changed (branch left out = kept): judged and refused
      await expect(
        refusalOf(
          service.assertSlabBranchesOfCompany(
            prisma as never,
            [{ ...newSlab({ iqp_disc_pct: 6 }), iqp_id: IQP_ID }],
            COMPANY_ID,
          ),
        ),
      ).resolves.toMatchObject({
        status: 403,
        body: { errors: [{ field: '0.iqp_branch_id', iqpId: IQP_ID, branchId: OTHER_BRANCH }] },
      });
      // moved to its company's branch: passes
      await expect(
        service.assertSlabBranchesOfCompany(
          prisma as never,
          [{ ...newSlab({ iqp_disc_pct: 6, iqp_branch_id: BRANCH_ID }), iqp_id: IQP_ID }],
          COMPANY_ID,
        ),
      ).resolves.toBeUndefined();
    });

    it("judges by the slab's company, else the request's; an unknown id and a slab with no branch read nothing", async () => {
      prisma.itemQtyPrice.findMany.mockResolvedValue([
        slabRow({ iqpCompanyId: OTHER_COMPANY, iqpBranchId: OTHER_BRANCH }),
      ]);
      // another company's slab on its own branch is S3's (not this check's) to refuse
      await expect(
        service.assertSlabBranchesOfCompany(
          prisma as never,
          [{ ...newSlab({ iqp_disc_pct: 7 }), iqp_id: IQP_ID }],
          COMPANY_ID,
        ),
      ).resolves.toBeUndefined();
      branches.mockClear();
      prisma.itemQtyPrice.findMany.mockResolvedValue([]);
      await expect(
        service.assertSlabBranchesOfCompany(
          prisma as never,
          [{ ...newSlab({ iqp_branch_id: OTHER_BRANCH }), iqp_id: OTHER_IQP_ID }, newSlab()],
          COMPANY_ID,
        ),
      ).resolves.toBeUndefined();
      expect(branches).not.toHaveBeenCalled();
    });

    it("/create judges by the login's company; a login in no company names no branch", async () => {
      const ctx = context as unknown as { getCompanyId: jest.Mock };
      ctx.getCompanyId = jest.fn().mockReturnValue(COMPANY_ID);
      await expect(
        service.assertSlabBranchesOfCompanyOf([newSlab({ iqp_branch_id: BRANCH_ID })]),
      ).resolves.toBeUndefined();
      await expect(
        refusalOf(service.assertSlabBranchesOfCompanyOf([newSlab({ iqp_branch_id: OTHER_BRANCH })])),
      ).resolves.toMatchObject({ status: 403, body: { errors: [{ field: '0.iqp_branch_id' }] } });
      ctx.getCompanyId.mockReturnValue(null);
      const refusal = await refusalOf(
        service.assertSlabBranchesOfCompanyOf([newSlab({ iqp_branch_id: BRANCH_ID })]),
      );
      expect(refusal.body).toMatchObject({
        errors: [{ companyId: null, params: { company: 'the company this login works in' } }],
      });
      expect((refusal.body as { errors: Array<{ message: string }> }).errors[0].message).toContain(
        'works in no company',
      );
    });
  });

  describe('Review fixes R1 / R3 (2026-12-03)', () => {
    const OTHER_COMPANY = '019c6f6c-be87-7a11-8905-36092c46aa0c';
    const OTHER_BRANCH = '019c6f6c-be87-7a11-8905-36092c46aa0d';
    const OTHER_ITEM = '019c6f6c-be87-7a11-8905-36092c46aa0f';
    /** readStoredSlabs' select: a company-blank slab on a branch of `branchCompany`. */
    const blankOn = (iqpId: string, branchId: string | null, branchCompany: string | null) => ({
      iqpId,
      iqpItemId: ITEM_ID,
      iqpCompanyId: null,
      iqpBranchId: branchId,
      iqpPriceLevel: null,
      iqpIsDeleted: false,
      company: null,
      branch: branchCompany ? { brCompId: branchCompany, company: { compName: 'HAP' } } : null,
    });
    beforeEach(() => {
      (prisma as unknown as { company: { findMany: jest.Mock } }).company = {
        findMany: jest.fn().mockResolvedValue([]),
      };
    });

    it("R1: a company-blank slab on another company's branch is that company's — no change, delete or restore", async () => {
      prisma.itemQtyPrice.findMany.mockResolvedValue([
        blankOn(IQP_ID, OTHER_BRANCH, OTHER_COMPANY),
        blankOn(OTHER_IQP_ID, null, null),
      ]);
      const stored = await service.readStoredSlabs(prisma as never, [IQP_ID, OTHER_IQP_ID]);
      expect(stored.get(IQP_ID)).toMatchObject({ companyId: null, branchCompanyId: OTHER_COMPANY, branchCompanyName: 'HAP' });

      await expect(
        refusalOf(service.assertOwnCompanySlabs(prisma as never, [{ iqp_id: IQP_ID }], COMPANY_ID, 'slabs.')),
      ).resolves.toMatchObject({
        status: 403,
        body: {
          errors: [
            {
              field: 'slabs.0.iqp_company_id',
              code: 'AUTH_COMPANY_NOT_ALLOWED',
              rule: 'OTHER_COMPANY_SLAB',
              iqpId: IQP_ID,
              companyId: OTHER_COMPANY,
              params: { company: 'HAP' },
            },
          ],
        },
      });
      await expect(
        refusalOf(
          service.assertOwnCompanySlabIds(prisma as never, [OTHER_IQP_ID, IQP_ID], COMPANY_ID, (i) => `deleteSlabIds.${i}`),
        ),
      ).resolves.toMatchObject({
        status: 403,
        body: { errors: [{ field: 'deleteSlabIds.1', iqpId: IQP_ID, companyId: OTHER_COMPANY }] },
      });
      // company AND branch blank: every company's, as today (owner question open)
      await expect(
        service.assertOwnCompanySlabIds(prisma as never, [OTHER_IQP_ID], COMPANY_ID, (i) => `${i}`),
      ).resolves.toBeUndefined();
      await expect(
        service.assertOwnCompanySlabs(prisma as never, [{ iqp_id: OTHER_IQP_ID }], COMPANY_ID),
      ).resolves.toBeUndefined();
    });

    it("R1: a company-blank slab on the login's own branch is the login's", async () => {
      prisma.itemQtyPrice.findMany.mockResolvedValue([blankOn(IQP_ID, BRANCH_ID, COMPANY_ID)]);
      await expect(
        service.assertOwnCompanySlabIds(prisma as never, [IQP_ID], COMPANY_ID, (i) => `${i}`),
      ).resolves.toBeUndefined();
      await expect(
        service.assertOwnCompanySlabs(prisma as never, [{ iqp_id: IQP_ID, iqp_company_id: COMPANY_ID }], COMPANY_ID),
      ).resolves.toBeUndefined();
    });

    it('R3: assertItemsVisible answers 404 LOOKUP_ITEM_NOT_FOUND per hidden row, by company and branch', async () => {
      prisma.$queryRaw.mockResolvedValue([{ itemId: ITEM_ID.toUpperCase() }]);
      await expect(
        service.assertItemsVisible(
          prisma as never,
          [{ itemId: ITEM_ID, field: '0.iqp_item_id' }],
          COMPANY_ID,
          BRANCH_ID,
        ),
      ).resolves.toBeUndefined();
      const refusal = await refusalOf(
        service.assertItemsVisible(
          prisma as never,
          [
            { itemId: ITEM_ID, field: '0.iqp_item_id' },
            { itemId: OTHER_ITEM, field: '1.iqp_item_id' },
          ],
          COMPANY_ID,
          null,
        ),
      );
      expect(refusal).toMatchObject({
        status: 404,
        body: {
          message: 'Item not found',
          errors: [{ field: '1.iqp_item_id', code: 'LOOKUP_ITEM_NOT_FOUND', itemId: OTHER_ITEM }],
        },
      });
      expect((refusal.body as { errors: unknown[] }).errors).toHaveLength(1);
      // the WHERE: live, company blank or ours, branch blank or ours (no branch: the company only)
      const sql = (prisma.$queryRaw.mock.calls.at(-1)![0] as TemplateStringsArray).join('?');
      expect(sql).toContain('i.item_is_deleted = false');
      expect(sql).toContain('i.item_company_id IS NULL OR i.item_company_id = ?::uuid');
      expect(sql).toContain('?::uuid IS NULL OR i.item_branch_id IS NULL');
      // nothing named: no read
      prisma.$queryRaw.mockClear();
      await expect(service.assertItemsVisible(prisma as never, [], COMPANY_ID, null)).resolves.toBeUndefined();
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });

    it("R3: /create judges each row's item and an update's stored item; /delete, /restore the slab's item", async () => {
      const ctx = context as unknown as { getCompanyId: jest.Mock; getBranchId: jest.Mock };
      ctx.getCompanyId = jest.fn().mockReturnValue(COMPANY_ID);
      ctx.getBranchId = jest.fn().mockReturnValue(BRANCH_ID);
      const spy = jest.spyOn(service, 'assertItemsVisible').mockResolvedValue(undefined);
      prisma.itemQtyPrice.findMany.mockResolvedValue([
        { ...blankOn(IQP_ID, null, null), iqpItemId: OTHER_ITEM },
      ]);
      await service.assertItemsVisibleOf([newSlab(), { ...newSlab(), iqp_id: IQP_ID }]);
      expect(spy).toHaveBeenLastCalledWith(
        prisma,
        [
          { itemId: ITEM_ID, field: '0.iqp_item_id' },
          { itemId: ITEM_ID, field: '1.iqp_item_id' },
          { itemId: OTHER_ITEM, field: '1.iqp_id' },
        ],
        COMPANY_ID,
        BRANCH_ID.toLowerCase(),
      );
      await service.assertSlabItemsVisibleOf(IQP_ID);
      expect(spy).toHaveBeenLastCalledWith(prisma, [{ itemId: OTHER_ITEM, field: 'iqp_id' }], COMPANY_ID, BRANCH_ID.toLowerCase());
      prisma.itemQtyPrice.findMany.mockResolvedValue([]);
      await service.assertSlabItemsVisibleOf([IQP_ID]);
      expect(spy).toHaveBeenLastCalledWith(prisma, [], COMPANY_ID, BRANCH_ID.toLowerCase());
      spy.mockRestore();
    });
  });
});
