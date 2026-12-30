import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ItemGroupMaster, Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { DEFAULT_ACTOR } from '../../../common/utils/module-shared.utils';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { SaveItemGroupDto } from './dto/save-item-group.dto';
import { ItemsGroupMasterService } from './items-group-master.service';
const ITEM_GROUP_ID = '018f0a2b-7c4d-7e8f-9a0b-c1d2e3f45678';
const PARENT_GROUP_ID = '018f0a2b-7c4d-7e8f-9a0b-c1d2e3f45679';
const GRAND_PARENT_GROUP_ID = '018f0a2b-7c4d-7e8f-9a0b-c1d2e3f45680';
const NEW_PARENT_GROUP_ID = '018f0a2b-7c4d-7e8f-9a0b-c1d2e3f45681';
const CHILD_GROUP_ID = '018f0a2b-7c4d-7e8f-9a0b-c1d2e3f45682';
type PrismaMock = {
  itemGroupMaster: {
    create: jest.Mock<Promise<ItemGroupMaster>, [Prisma.ItemGroupMasterCreateArgs]>;
    findFirst: jest.Mock<Promise<ItemGroupMaster | null>, [Prisma.ItemGroupMasterFindFirstArgs]>;
    findMany: jest.Mock<Promise<ItemGroupMaster[]>, [Prisma.ItemGroupMasterFindManyArgs]>;
    count: jest.Mock<Promise<number>, [Prisma.ItemGroupMasterCountArgs]>;
    update: jest.Mock<Promise<ItemGroupMaster>, [Prisma.ItemGroupMasterUpdateArgs]>;
    updateMany: jest.Mock<Promise<Prisma.BatchPayload>, [Prisma.ItemGroupMasterUpdateManyArgs]>;
  };
  gridDetails: {
    findFirst: jest.Mock<
      Promise<{ gridSql: string | null } | null>,
      [Prisma.GridDetailsFindFirstArgs]
    >;
  };
  gridColumn: {
    findMany: jest.Mock<
      Promise<Array<{ gridColumnName: string; gridColumnNumber: number }>>,
      [Prisma.GridColumnFindManyArgs]
    >;
  };
  // Notes 139 A3: a preset named on a save must be a live one.
  stockTrackPreset: { findFirst: jest.Mock };
  $queryRawUnsafe: jest.Mock<Promise<unknown>, [string, ...unknown[]]>;
  // The hierarchy guards and re-levelling (master-tree.helper) are raw SQL.
  $queryRaw: jest.Mock;
  $executeRaw: jest.Mock;
  $transaction: jest.Mock<Promise<unknown>, [(tx: Prisma.TransactionClient) => Promise<unknown>]>;
};

const makeRecord = (overrides: Partial<ItemGroupMaster> = {}): ItemGroupMaster =>
  ({
    itgId: ITEM_GROUP_ID,
    itgName: 'Raw Materials',
    itgAlias: 'RM',
    itgShort: 'RAW',
    itgDescription: 'Default description',
    itgParentId: null,
    itgSort: 1,
    itgLevel: 0,
    itgPathIdsCache: [],
    itgTaxClaim: false,
    itgDefaultTaxId: null,
    itgDefaultHsn: null,
    itgDefaultUomId: null,
    itgPhoto: null,
    itgPhotoUrl: null,
    itgSyncDate: null,
    itgIsActive: true,
    itgIsDeleted: false,
    itgCreatedOn: new Date('2026-02-12T10:00:00.000Z'),
    itgCreatedBy: 'tester',
    itgModifiedOn: new Date('2026-02-12T10:00:00.000Z'),
    itgModifiedBy: 'tester',
    ...overrides,
  }) as ItemGroupMaster;
describe('ItemsGroupMasterService', () => {
  let service: ItemsGroupMasterService;
  let prisma: PrismaMock;
  let auditLogService: Pick<AuditLogService, 'logEntityChange'>;
  let requestContextService: { getUserId: jest.Mock };
  let stockTrackPolicyService: { syncFromItemGroup: jest.Mock; retireForGroup: jest.Mock };
  beforeEach(() => {
    prisma = {
      itemGroupMaster: {
        create: jest.fn<Promise<ItemGroupMaster>, [Prisma.ItemGroupMasterCreateArgs]>(),
        findFirst: jest.fn<
          Promise<ItemGroupMaster | null>,
          [Prisma.ItemGroupMasterFindFirstArgs]
        >(),
        findMany: jest.fn<Promise<ItemGroupMaster[]>, [Prisma.ItemGroupMasterFindManyArgs]>(),
        count: jest.fn<Promise<number>, [Prisma.ItemGroupMasterCountArgs]>(),
        update: jest.fn<Promise<ItemGroupMaster>, [Prisma.ItemGroupMasterUpdateArgs]>(),
        updateMany: jest.fn<Promise<Prisma.BatchPayload>, [Prisma.ItemGroupMasterUpdateManyArgs]>(),
      },
      gridDetails: {
        findFirst: jest.fn<
          Promise<{ gridSql: string | null } | null>,
          [Prisma.GridDetailsFindFirstArgs]
        >(),
      },
      gridColumn: {
        findMany: jest.fn<
          Promise<Array<{ gridColumnName: string; gridColumnNumber: number }>>,
          [Prisma.GridColumnFindManyArgs]
        >(),
      },
      stockTrackPreset: {
        findFirst: jest
          .fn()
          .mockImplementation(({ where }: { where: { sptId: string } }) =>
            Promise.resolve({ sptId: where.sptId }),
          ),
      },
      $queryRawUnsafe: jest.fn<Promise<unknown>, [string, ...unknown[]]>(),
      // No cycle, no live children or references, a live parent: the guards pass.
      $queryRaw: jest
        .fn()
        .mockResolvedValue([{ hit: false, n: 0n, names: null, live: true, ord: 0 }]),
      $executeRaw: jest.fn().mockResolvedValue(0),
      $transaction: jest.fn<
        Promise<unknown>,
        [(tx: Prisma.TransactionClient) => Promise<unknown>]
      >(),
    };
    prisma.gridDetails.findFirst.mockResolvedValue(null);
    prisma.gridColumn.findMany.mockResolvedValue([]);
    prisma.itemGroupMaster.findMany.mockResolvedValue([]);
    prisma.$transaction.mockImplementation(
      async (callback: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
        callback(prisma as unknown as Prisma.TransactionClient),
    );
    auditLogService = {
      logEntityChange: jest.fn().mockResolvedValue(undefined),
    };

    requestContextService = {
      getUserId: jest.fn().mockReturnValue(null),
    };

    stockTrackPolicyService = {
      retireForGroup: jest.fn().mockResolvedValue([]),
      syncFromItemGroup: jest.fn().mockResolvedValue({
        stp_id: null,
        scope_id: ITEM_GROUP_ID,
        scope: 'GROUP',
        outcome: 'no_preset',
        track_signature: null,
        preset_code: null,
      }),
    };

    service = new ItemsGroupMasterService(
      prisma as unknown as PrismaService,
      auditLogService as AuditLogService,
      requestContextService as never,
      stockTrackPolicyService as never,
    );
  });
  it('creates an item group when itg_id is not provided', async () => {
    const createdRecord = makeRecord({ itgPathIdsCache: [] });
    const createdWithPath = makeRecord({ itgPathIdsCache: [ITEM_GROUP_ID] });
    prisma.itemGroupMaster.create.mockResolvedValue(createdRecord);
    prisma.itemGroupMaster.findMany.mockResolvedValueOnce([createdRecord]);
    prisma.itemGroupMaster.update.mockResolvedValueOnce(createdWithPath);
    prisma.itemGroupMaster.findFirst.mockResolvedValueOnce(createdWithPath);

    const input: SaveItemGroupDto = {
      itg_name: 'Raw Materials',
    };
    const result = await service.save(input);
    expect(prisma.itemGroupMaster.create).toHaveBeenCalledTimes(1);
    const createArgs = prisma.itemGroupMaster.create.mock.calls[0][0];
    expect(createArgs.data.itgName).toBe('Raw Materials');
    expect(result.itg_id).toBe(ITEM_GROUP_ID);
    expect(result.itg_path_ids_cache).toEqual([ITEM_GROUP_ID]);
  });
  it('fails create when audit logging fails (fail-closed)', async () => {
    const createdRecord = makeRecord({ itgPathIdsCache: [] });
    const createdWithPath = makeRecord({ itgPathIdsCache: [ITEM_GROUP_ID] });
    prisma.itemGroupMaster.create.mockResolvedValue(createdRecord);
    prisma.itemGroupMaster.findMany.mockResolvedValueOnce([createdRecord]);
    prisma.itemGroupMaster.update.mockResolvedValueOnce(createdWithPath);
    prisma.itemGroupMaster.findFirst.mockResolvedValueOnce(createdWithPath);
    (auditLogService.logEntityChange as jest.Mock).mockRejectedValueOnce(new Error('audit failed'));

    await expect(
      service.save({
        itg_name: 'Raw Materials',
      }),
    ).rejects.toThrow('audit failed');
  });
  describe('beside a running Item Import', () => {
    const ormTimeout = () =>
      new Prisma.PrismaClientUnknownRequestError('PostgresError { code: "55P03", message: "x" }', {
        clientVersion: 'x',
      });
    const refused = { status: 409, response: { errors: [{ code: 'ITEM_WAITS_FOR_IMPORT' }] } };
    beforeEach(() => {
      prisma.$queryRaw.mockImplementation((strings: TemplateStringsArray) => {
        const sql = strings.join('?');
        if (sql.includes('pg_advisory_xact_lock')) {
          return Promise.reject(Object.assign(new Error('x'), { code: 'P2010', meta: { code: '55P03' } }));
        }
        return Promise.resolve(sql.includes('set_config') ? [{ set: '2000' }] : [{ hit: false, n: 0n, live: true, ord: 0 }]);
      });
      prisma.itemGroupMaster.findFirst.mockResolvedValue(makeRecord());
    });

    it('a blank Short Name waits for the series, then is refused in words', async () => {
      await expect(service.save({ itg_name: 'Raw' })).rejects.toMatchObject(refused);
      await expect(
        service.save({ itg_id: '018f0a2b-7c4d-7e8f-9a0b-c1d2e3f4a5b6', itg_name: 'Raw', itg_short: '' }),
      ).rejects.toMatchObject(refused);
    });

    it('a typed Short Name with a name the import is creating: the same words', async () => {
      prisma.itemGroupMaster.create.mockRejectedValue(ormTimeout());
      await expect(service.save({ itg_name: 'Raw', itg_short: 'ZT' })).rejects.toMatchObject(refused);
    });

    it('a restore of such a name: the same words', async () => {
      prisma.itemGroupMaster.findFirst.mockResolvedValue(makeRecord({ itgIsDeleted: true }));
      prisma.itemGroupMaster.updateMany.mockRejectedValue(ormTimeout());
      await expect(service.restore('018f0a2b-7c4d-7e8f-9a0b-c1d2e3f4a5b6')).rejects.toMatchObject(refused);
    });
  });

  it('Item Import: creates in the caller\'s transaction, with its own History note', async () => {
    prisma.itemGroupMaster.create.mockResolvedValue(makeRecord());
    prisma.itemGroupMaster.findFirst.mockResolvedValue(makeRecord());
    const tx = { ...prisma } as unknown as Prisma.TransactionClient;
    await service.save({ itg_name: 'Raw' }, { tx, auditNote: 'Created by item import from a.xlsx' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(auditLogService.logEntityChange).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'New', notes: 'Created by item import from a.xlsx' }),
      tx,
    );
  });
  it('updates an item group when itg_id is provided', async () => {
    const existingRecord = makeRecord({ itgPathIdsCache: [ITEM_GROUP_ID] });
    const updatedRecord = makeRecord({
      itgName: 'Updated Group',
      itgPathIdsCache: [ITEM_GROUP_ID],
    });
    prisma.itemGroupMaster.findFirst
      .mockResolvedValueOnce(existingRecord)
      .mockResolvedValueOnce(updatedRecord);
    prisma.itemGroupMaster.findMany.mockResolvedValueOnce([updatedRecord]);
    prisma.itemGroupMaster.update.mockResolvedValueOnce(updatedRecord);
    const input: SaveItemGroupDto = {
      itg_id: ITEM_GROUP_ID,
      itg_name: 'Updated Group',
    };
    const result = await service.save(input);
    expect(prisma.itemGroupMaster.update).toHaveBeenCalledTimes(1);
    const updateArgs = prisma.itemGroupMaster.update.mock.calls[0][0];
    expect(updateArgs.where.itgId).toBe(ITEM_GROUP_ID);
    expect(updateArgs.data.itgName).toBe('Updated Group');
    expect(updateArgs.data.itgModifiedBy).toBe(DEFAULT_ACTOR);
    expect(result.itg_name).toBe('Updated Group');
  });
  describe('Short Name made from the name (inventory review 11-20)', () => {
    const lockCalls = () =>
      prisma.$queryRaw.mock.calls.filter(([strings]) =>
        (strings as TemplateStringsArray).join('?').includes('pg_advisory_xact_lock'),
      );
    const created = () => makeRecord({ itgName: 'Zt Fresh Vegetables', itgPathIdsCache: [] });

    it('a create with a blank Short Name takes the initials, under the series lock', async () => {
      prisma.itemGroupMaster.create.mockResolvedValue(created());
      prisma.itemGroupMaster.findFirst.mockResolvedValue(created());
      await service.save({ itg_name: 'Zt Fresh Vegetables', itg_short: null });
      expect(prisma.itemGroupMaster.create.mock.calls[0][0].data.itgShort).toBe('ZFV');
      expect(prisma.itemGroupMaster.findMany.mock.calls[0][0]).toEqual({
        where: { itgIsDeleted: false, itgShort: { startsWith: 'ZFV', mode: 'insensitive' } },
        select: { itgShort: true },
      });
      expect(lockCalls()[0].slice(1)).toEqual(['inventory.item_group_master', 'itg_short']);
    });

    it('a clash with a live group, any case, takes the first free number', async () => {
      prisma.itemGroupMaster.create.mockResolvedValue(created());
      prisma.itemGroupMaster.findFirst.mockResolvedValue(created());
      prisma.itemGroupMaster.findMany.mockResolvedValueOnce([
        makeRecord({ itgShort: 'zfv' }),
        makeRecord({ itgShort: 'ZFV2' }),
      ]);
      await service.save({ itg_name: 'Zt Fresh Vegetables' });
      expect(prisma.itemGroupMaster.create.mock.calls[0][0].data.itgShort).toBe('ZFV3');
    });

    it('a typed Short Name is stored as typed, with no lock', async () => {
      prisma.itemGroupMaster.create.mockResolvedValue(created());
      prisma.itemGroupMaster.findFirst.mockResolvedValue(created());
      await service.save({ itg_name: 'Zt Fresh Vegetables', itg_short: 'VEG' });
      expect(prisma.itemGroupMaster.create.mock.calls[0][0].data.itgShort).toBe('VEG');
      expect(lockCalls()).toHaveLength(0);
    });

    it('an edit that sends it empty gets one, its own row left out of the clash', async () => {
      const existing = makeRecord({ itgShort: 'OLD' });
      prisma.itemGroupMaster.findFirst.mockResolvedValue(existing);
      prisma.itemGroupMaster.update.mockResolvedValue(existing);
      await service.save({ itg_id: ITEM_GROUP_ID, itg_name: 'Zt Fresh Vegetables', itg_short: null });
      expect(prisma.itemGroupMaster.update.mock.calls[0][0].data.itgShort).toBe('ZFV');
      expect(prisma.itemGroupMaster.findMany.mock.calls[0][0].where).toEqual({
        itgIsDeleted: false,
        itgShort: { startsWith: 'ZFV', mode: 'insensitive' },
        NOT: { itgId: ITEM_GROUP_ID },
      });
    });

    it('an edit that leaves it out keeps the stored one (no back-fill)', async () => {
      const existing = makeRecord({ itgShort: null });
      prisma.itemGroupMaster.findFirst.mockResolvedValue(existing);
      prisma.itemGroupMaster.update.mockResolvedValue(existing);
      await service.save({ itg_id: ITEM_GROUP_ID, itg_name: 'Zt Fresh Vegetables' });
      expect(prisma.itemGroupMaster.update.mock.calls[0][0].data.itgShort).toBeUndefined();
      expect(lockCalls()).toHaveLength(0);
    });
  });
  it('rejects duplicate name with 409', async () => {
    prisma.itemGroupMaster.create.mockRejectedValue({ code: 'P2002' });
    const input: SaveItemGroupDto = {
      itg_name: 'Raw Materials',
    };
    await expect(service.save(input)).rejects.toBeInstanceOf(ConflictException);
  });
  it('rejects self-parent updates', async () => {
    prisma.itemGroupMaster.findFirst.mockResolvedValue(makeRecord());
    const input: SaveItemGroupDto = {
      itg_id: ITEM_GROUP_ID,
      itg_name: 'Raw Materials',
      itg_parent_id: ITEM_GROUP_ID,
    };
    await expect(service.save(input)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('adds newly created child id to parent and grandparent caches', async () => {
    const createdChild = makeRecord({
      itgId: CHILD_GROUP_ID,
      itgName: 'Child Group',
      itgParentId: PARENT_GROUP_ID,
      itgPathIdsCache: [],
    });
    const childWithPath = makeRecord({
      itgId: CHILD_GROUP_ID,
      itgName: 'Child Group',
      itgParentId: PARENT_GROUP_ID,
      itgPathIdsCache: [CHILD_GROUP_ID],
    });
    const parent = makeRecord({
      itgId: PARENT_GROUP_ID,
      itgParentId: GRAND_PARENT_GROUP_ID,
      itgPathIdsCache: [PARENT_GROUP_ID],
    });
    const grandParent = makeRecord({
      itgId: GRAND_PARENT_GROUP_ID,
      itgParentId: null,
      itgPathIdsCache: [GRAND_PARENT_GROUP_ID],
    });

    prisma.itemGroupMaster.create.mockResolvedValue(createdChild);
    prisma.itemGroupMaster.findFirst
      .mockResolvedValueOnce(parent)
      .mockResolvedValueOnce(parent)
      .mockResolvedValueOnce(grandParent)
      .mockResolvedValueOnce(childWithPath);
    prisma.itemGroupMaster.findMany
      .mockResolvedValueOnce([createdChild])
      .mockResolvedValueOnce([parent, grandParent]);
    prisma.itemGroupMaster.update
      .mockResolvedValueOnce(childWithPath)
      .mockResolvedValueOnce(
        makeRecord({
          itgId: PARENT_GROUP_ID,
          itgParentId: GRAND_PARENT_GROUP_ID,
          itgPathIdsCache: [PARENT_GROUP_ID, CHILD_GROUP_ID],
        }),
      )
      .mockResolvedValueOnce(
        makeRecord({
          itgId: GRAND_PARENT_GROUP_ID,
          itgParentId: null,
          itgPathIdsCache: [GRAND_PARENT_GROUP_ID, CHILD_GROUP_ID],
        }),
      );

    const result = await service.save({
      itg_name: 'Child Group',
      itg_parent_id: PARENT_GROUP_ID,
      // A typed Short Name: this test is about the path caches, not the made one.
      itg_short: 'CHG',
    });

    expect(result.itg_id).toBe(CHILD_GROUP_ID);
    const parentUpdateArgs = prisma.itemGroupMaster.update.mock.calls[1][0];
    expect(parentUpdateArgs.where.itgId).toBe(PARENT_GROUP_ID);
    expect(parentUpdateArgs.data.itgPathIdsCache).toEqual([PARENT_GROUP_ID, CHILD_GROUP_ID]);

    const grandParentUpdateArgs = prisma.itemGroupMaster.update.mock.calls[2][0];
    expect(grandParentUpdateArgs.where.itgId).toBe(GRAND_PARENT_GROUP_ID);
    expect(grandParentUpdateArgs.data.itgPathIdsCache).toEqual([
      GRAND_PARENT_GROUP_ID,
      CHILD_GROUP_ID,
    ]);
  });
  it('does not duplicate ids when ancestor cache already contains a child id', async () => {
    const createdChild = makeRecord({
      itgId: CHILD_GROUP_ID,
      itgName: 'Child Group',
      itgParentId: PARENT_GROUP_ID,
      itgPathIdsCache: [],
    });
    const childWithPath = makeRecord({
      itgId: CHILD_GROUP_ID,
      itgName: 'Child Group',
      itgParentId: PARENT_GROUP_ID,
      itgPathIdsCache: [CHILD_GROUP_ID],
    });
    const parentWithChildAlready = makeRecord({
      itgId: PARENT_GROUP_ID,
      itgParentId: null,
      itgPathIdsCache: [PARENT_GROUP_ID, CHILD_GROUP_ID],
    });

    prisma.itemGroupMaster.create.mockResolvedValue(createdChild);
    prisma.itemGroupMaster.findFirst
      .mockResolvedValueOnce(parentWithChildAlready)
      .mockResolvedValueOnce(parentWithChildAlready)
      .mockResolvedValueOnce(childWithPath);
    prisma.itemGroupMaster.findMany
      .mockResolvedValueOnce([createdChild])
      .mockResolvedValueOnce([parentWithChildAlready]);
    prisma.itemGroupMaster.update.mockResolvedValueOnce(childWithPath);

    await service.save({
      itg_name: 'Child Group',
      itg_parent_id: PARENT_GROUP_ID,
      // A typed Short Name: this test is about the path caches, not the made one.
      itg_short: 'CHG',
    });

    expect(prisma.itemGroupMaster.update).toHaveBeenCalledTimes(1);
  });
  it('moves subtree ids from old ancestors to new ancestors on reparent', async () => {
    const existing = makeRecord({
      itgId: ITEM_GROUP_ID,
      itgParentId: PARENT_GROUP_ID,
      itgPathIdsCache: [ITEM_GROUP_ID, CHILD_GROUP_ID],
    });
    const child = makeRecord({
      itgId: CHILD_GROUP_ID,
      itgParentId: ITEM_GROUP_ID,
      itgPathIdsCache: [CHILD_GROUP_ID],
    });
    const updatedWithoutSelf = makeRecord({
      itgId: ITEM_GROUP_ID,
      itgName: 'Updated Group',
      itgParentId: NEW_PARENT_GROUP_ID,
      itgPathIdsCache: [CHILD_GROUP_ID],
    });
    const refreshed = makeRecord({
      itgId: ITEM_GROUP_ID,
      itgName: 'Updated Group',
      itgParentId: NEW_PARENT_GROUP_ID,
      itgPathIdsCache: [CHILD_GROUP_ID, ITEM_GROUP_ID],
    });
    const oldParent = makeRecord({
      itgId: PARENT_GROUP_ID,
      itgParentId: null,
      itgPathIdsCache: [PARENT_GROUP_ID, ITEM_GROUP_ID, CHILD_GROUP_ID],
    });
    const newParent = makeRecord({
      itgId: NEW_PARENT_GROUP_ID,
      itgParentId: null,
      itgPathIdsCache: [NEW_PARENT_GROUP_ID],
    });

    prisma.itemGroupMaster.findFirst
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(newParent)
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(child)
      .mockResolvedValueOnce(oldParent)
      .mockResolvedValueOnce(newParent)
      .mockResolvedValueOnce(refreshed);
    prisma.itemGroupMaster.findMany
      .mockResolvedValueOnce([child])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([updatedWithoutSelf])
      .mockResolvedValueOnce([oldParent])
      .mockResolvedValueOnce([newParent]);
    prisma.itemGroupMaster.update
      .mockResolvedValueOnce(updatedWithoutSelf)
      .mockResolvedValueOnce(refreshed)
      .mockResolvedValueOnce(
        makeRecord({
          itgId: PARENT_GROUP_ID,
          itgParentId: null,
          itgPathIdsCache: [PARENT_GROUP_ID],
        }),
      )
      .mockResolvedValueOnce(
        makeRecord({
          itgId: NEW_PARENT_GROUP_ID,
          itgParentId: null,
          itgPathIdsCache: [NEW_PARENT_GROUP_ID, ITEM_GROUP_ID, CHILD_GROUP_ID],
        }),
      );

    const result = await service.save({
      itg_id: ITEM_GROUP_ID,
      itg_name: 'Updated Group',
      itg_parent_id: NEW_PARENT_GROUP_ID,
    });

    expect(result.itg_parent_id).toBe(NEW_PARENT_GROUP_ID);
    const oldParentUpdateArgs = prisma.itemGroupMaster.update.mock.calls[2][0];
    expect(oldParentUpdateArgs.where.itgId).toBe(PARENT_GROUP_ID);
    expect(oldParentUpdateArgs.data.itgPathIdsCache).toEqual([PARENT_GROUP_ID]);

    const newParentUpdateArgs = prisma.itemGroupMaster.update.mock.calls[3][0];
    expect(newParentUpdateArgs.where.itgId).toBe(NEW_PARENT_GROUP_ID);
    expect(newParentUpdateArgs.data.itgPathIdsCache).toEqual([
      NEW_PARENT_GROUP_ID,
      ITEM_GROUP_ID,
      CHILD_GROUP_ID,
    ]);
  });
  it('removes subtree ids from old ancestors when reparented to root', async () => {
    const existing = makeRecord({
      itgId: ITEM_GROUP_ID,
      itgParentId: PARENT_GROUP_ID,
      itgPathIdsCache: [ITEM_GROUP_ID],
    });
    const refreshed = makeRecord({
      itgId: ITEM_GROUP_ID,
      itgParentId: null,
      itgPathIdsCache: [ITEM_GROUP_ID],
    });
    const oldParent = makeRecord({
      itgId: PARENT_GROUP_ID,
      itgParentId: null,
      itgPathIdsCache: [PARENT_GROUP_ID, ITEM_GROUP_ID],
    });

    prisma.itemGroupMaster.findFirst
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(existing)
      .mockResolvedValueOnce(oldParent)
      .mockResolvedValueOnce(refreshed);
    prisma.itemGroupMaster.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([refreshed])
      .mockResolvedValueOnce([oldParent]);
    prisma.itemGroupMaster.update.mockResolvedValueOnce(refreshed).mockResolvedValueOnce(
      makeRecord({
        itgId: PARENT_GROUP_ID,
        itgParentId: null,
        itgPathIdsCache: [PARENT_GROUP_ID],
      }),
    );

    const result = await service.save({
      itg_id: ITEM_GROUP_ID,
      itg_name: 'Raw Materials',
      itg_parent_id: null,
    });

    expect(result.itg_parent_id).toBeNull();
    const oldParentUpdateArgs = prisma.itemGroupMaster.update.mock.calls[1][0];
    expect(oldParentUpdateArgs.where.itgId).toBe(PARENT_GROUP_ID);
    expect(oldParentUpdateArgs.data.itgPathIdsCache).toEqual([PARENT_GROUP_ID]);
  });
  it('returns 404 in getById when row is missing or soft deleted', async () => {
    prisma.itemGroupMaster.findFirst.mockResolvedValue(null);
    await expect(service.getById(ITEM_GROUP_ID)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.itemGroupMaster.findFirst).toHaveBeenCalledTimes(1);
    const findFirstArgs = prisma.itemGroupMaster.findFirst.mock.calls[0][0];
    expect(findFirstArgs.where?.itgId).toBe(ITEM_GROUP_ID);
    expect(findFirstArgs.where?.itgIsDeleted).toBe(false);
  });

  it('soft delete removes subtree ids from ancestor caches', async () => {
    const parent = makeRecord({
      itgId: PARENT_GROUP_ID,
      itgParentId: null,
      itgPathIdsCache: [PARENT_GROUP_ID, ITEM_GROUP_ID, CHILD_GROUP_ID],
    });
    const node = makeRecord({
      itgId: ITEM_GROUP_ID,
      itgParentId: PARENT_GROUP_ID,
      itgPathIdsCache: [ITEM_GROUP_ID, CHILD_GROUP_ID],
    });
    const child = makeRecord({
      itgId: CHILD_GROUP_ID,
      itgParentId: ITEM_GROUP_ID,
      itgPathIdsCache: [CHILD_GROUP_ID],
    });

    prisma.itemGroupMaster.findFirst
      .mockResolvedValueOnce(node)
      .mockResolvedValueOnce(node)
      .mockResolvedValueOnce(child)
      .mockResolvedValueOnce(parent);
    prisma.itemGroupMaster.findMany
      .mockResolvedValueOnce([child])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([parent]);
    prisma.itemGroupMaster.updateMany.mockResolvedValue({ count: 1 });
    prisma.itemGroupMaster.update.mockResolvedValueOnce(
      makeRecord({
        itgId: PARENT_GROUP_ID,
        itgParentId: null,
        itgPathIdsCache: [PARENT_GROUP_ID],
      }),
    );

    await expect(service.softDelete(ITEM_GROUP_ID)).resolves.toEqual({
      itg_id: ITEM_GROUP_ID,
      deleted: true,
    });
    expect(prisma.itemGroupMaster.updateMany).toHaveBeenCalledTimes(1);
    const updateManyArgs = prisma.itemGroupMaster.updateMany.mock.calls[0][0];
    if (!updateManyArgs.where) {
      throw new Error('Expected updateMany where clause');
    }
    expect(updateManyArgs.where.itgId).toBe(ITEM_GROUP_ID);
    expect(updateManyArgs.where.itgIsDeleted).toBe(false);
    expect(updateManyArgs.data.itgIsDeleted).toBe(true);
    expect(updateManyArgs.data.itgModifiedBy).toBe(DEFAULT_ACTOR);

    expect(prisma.itemGroupMaster.update).toHaveBeenCalledTimes(1);
    const ancestorUpdateArgs = prisma.itemGroupMaster.update.mock.calls[0][0];
    expect(ancestorUpdateArgs.where.itgId).toBe(PARENT_GROUP_ID);
    expect(ancestorUpdateArgs.data.itgPathIdsCache).toEqual([PARENT_GROUP_ID]);
    // Notes 71 B3 — the group's derived GROUP policy is retired with it.
    expect(stockTrackPolicyService.retireForGroup).toHaveBeenCalledWith(ITEM_GROUP_ID, prisma);
  });
  it('rejects invalid base64 image input', async () => {
    const input: SaveItemGroupDto = {
      itg_name: 'Raw Materials',
      itg_photo: 'not-valid-base64',
    };
    await expect(service.save(input)).rejects.toBeInstanceOf(BadRequestException);
  });
  it('stores valid base64 image input into itgPhoto bytes', async () => {
    const createdRecord = makeRecord({
      itgPhoto: Buffer.from('sample-image'),
      itgPathIdsCache: [],
    });
    const refreshedRecord = makeRecord({
      itgPhoto: Buffer.from('sample-image'),
      itgPathIdsCache: [ITEM_GROUP_ID],
    });
    prisma.itemGroupMaster.create.mockResolvedValue(createdRecord);
    prisma.itemGroupMaster.findMany.mockResolvedValueOnce([createdRecord]);
    prisma.itemGroupMaster.update.mockResolvedValueOnce(refreshedRecord);
    prisma.itemGroupMaster.findFirst.mockResolvedValueOnce(refreshedRecord);
    const input: SaveItemGroupDto = {
      itg_name: 'Raw Materials',
      itg_photo: 'data:image/png;base64,c2FtcGxlLWltYWdl',
    };
    await service.save(input);
    expect(prisma.itemGroupMaster.create).toHaveBeenCalledTimes(1);
    const createArgs = prisma.itemGroupMaster.create.mock.calls[0][0];
    expect(createArgs.data.itgPhoto).toEqual(new Uint8Array(Buffer.from('sample-image')));
  });
  it('stores itg_track_preset_id and syncs the GROUP track policy inside the transaction', async () => {
    const presetId = '018f0a2b-7c4d-7e8f-9a0b-c1d2e3f4aaaa';
    const createdRecord = makeRecord({ itgTrackPresetId: presetId, itgPathIdsCache: [] });
    const refreshedRecord = {
      ...makeRecord({ itgTrackPresetId: presetId, itgPathIdsCache: [ITEM_GROUP_ID] }),
      trackPreset: { sptName: 'Pharma' },
    };
    prisma.itemGroupMaster.create.mockResolvedValue(createdRecord);
    prisma.itemGroupMaster.findMany.mockResolvedValueOnce([createdRecord]);
    prisma.itemGroupMaster.update.mockResolvedValueOnce(refreshedRecord);
    prisma.itemGroupMaster.findFirst.mockResolvedValueOnce(refreshedRecord);
    const result = await service.save({ itg_name: 'Pharma', itg_track_preset_id: presetId });
    const createArgs = prisma.itemGroupMaster.create.mock.calls[0][0];
    expect(createArgs.data.itgTrackPresetId).toBe(presetId);
    expect(result.itg_track_preset_id).toBe(presetId);
    // The preset name rides along with the id so the screen can label the
    // chosen preset without a second lookup.
    expect(result.itg_track_preset_name).toBe('Pharma');
    // The saved record is what the policy derives from, not the DTO, and the
    // transaction client is passed so both writes roll back together.
    expect(stockTrackPolicyService.syncFromItemGroup).toHaveBeenCalledTimes(1);
    const [syncedGroup, syncedTx] = stockTrackPolicyService.syncFromItemGroup.mock.calls[0];
    expect(syncedGroup.itgTrackPresetId).toBe(presetId);
    expect(syncedTx).toBeDefined();
    expect(prisma.stockTrackPreset.findFirst).toHaveBeenCalledWith({
      where: { sptId: presetId, sptIsDeleted: false },
      select: { sptId: true },
    });
  });
  it('refuses a preset id that names no live preset with a 400, not a 500 (notes 139 A3)', async () => {
    prisma.stockTrackPreset.findFirst.mockResolvedValue(null);
    const presetId = '018f0a2b-7c4d-7e8f-9a0b-c1d2e3f4bbbb';
    const refusal = await service
      .save({ itg_name: 'Pharma', itg_track_preset_id: presetId })
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(BadRequestException);
    expect((refusal as BadRequestException).getResponse()).toMatchObject({
      errors: [{ field: 'itg_track_preset_id', code: 'ITEM_GROUP_TRACK_PRESET_NOT_FOUND' }],
    });
    expect(prisma.itemGroupMaster.create).not.toHaveBeenCalled();
  });
  it('still syncs the GROUP track policy when no preset is sent, so a cleared preset retires the row', async () => {
    const createdRecord = makeRecord({ itgTrackPresetId: null, itgPathIdsCache: [] });
    const refreshedRecord = makeRecord({
      itgTrackPresetId: null,
      itgPathIdsCache: [ITEM_GROUP_ID],
    });
    prisma.itemGroupMaster.create.mockResolvedValue(createdRecord);
    prisma.itemGroupMaster.findMany.mockResolvedValueOnce([createdRecord]);
    prisma.itemGroupMaster.update.mockResolvedValueOnce(refreshedRecord);
    prisma.itemGroupMaster.findFirst.mockResolvedValueOnce(refreshedRecord);
    const result = await service.save({ itg_name: 'Raw Materials' });
    expect(result.itg_track_preset_id).toBeNull();
    expect(result.itg_track_preset_name).toBeNull();
    expect(stockTrackPolicyService.syncFromItemGroup).toHaveBeenCalledTimes(1);
    expect(stockTrackPolicyService.syncFromItemGroup.mock.calls[0][0].itgTrackPresetId).toBeNull();
  });
});
