import { RequestContextService } from '../../common/request-context/request-context.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuditLogService } from './audit-log.service';

const id = (n: number) => `019d6f6c-be87-7a11-8905-36092c46fe0${n}`;

/** The batch forms write exactly the rows the single ones do. */
describe('AuditLogService: many rows in one insert', () => {
  function world(revs: Record<string, number> = {}) {
    const auditLog = {
      create: jest.fn(),
      createMany: jest.fn(),
      aggregate: jest.fn((args: { where: { logPk: string } }) =>
        Promise.resolve({ _max: { logRevNo: revs[args.where.logPk] ?? null } }),
      ),
      groupBy: jest
        .fn()
        .mockResolvedValue(
          Object.entries(revs).map(([logPk, logRevNo]) => ({ logPk, _max: { logRevNo } })),
        ),
    };
    const auditScreen = {
      findFirst: jest.fn((args: { where: { screenName: string } }) =>
        Promise.resolve({
          screenId: 7,
          screenName: args.where.screenName,
          screenType: args.where.screenName === 'Item Revision' ? 'transaction' : 'master',
          screenAuditSql: null,
        }),
      ),
      update: jest.fn((args: { data: object }) =>
        Promise.resolve({ screenId: 7, screenAuditSql: null, ...args.data }),
      ),
    };
    const service = new AuditLogService(
      {
        auditLog,
        auditScreen,
        deviceMaster: {
          findUnique: jest.fn().mockResolvedValue({ devDeviceName: 'Till 1', devDeviceUid: 'u' }),
        },
      } as unknown as PrismaService,
      {
        getIpAddress: () => '127.0.0.1',
        getUserId: () => id(9),
        getDeviceId: () => id(8),
      } as unknown as RequestContextService,
    );
    const single = () =>
      auditLog.create.mock.calls.map(([args]) => (args as { data: unknown }).data);
    const batch = () => (auditLog.createMany.mock.calls[0] as [{ data: unknown[] }])[0].data;
    return { service, single, batch, auditScreen };
  }

  it("logNewEntities = logEntityChange 'New' for each", async () => {
    const inputs = [1, 2].map((n) => ({
      tableName: 'item_ean_codes',
      screenName: 'Item EAN Code',
      screenType: 'master' as const,
      pk: id(n),
      displayName: `11000${n}`,
      modifiedRecord: { ean_id: id(n), ean_code: `11000${n}`, ean_is_default: n === 1 },
      userId: id(9),
      notes: 'Made when a sticker was printed',
    }));
    const { service, single, batch, auditScreen } = world();
    await service.logNewEntities(inputs);
    expect(auditScreen.findFirst).toHaveBeenCalledTimes(1);
    for (const input of inputs) {
      await service.logEntityChange({ ...input, action: 'New', originalRecord: null });
    }
    expect(batch()).toHaveLength(2);
    expect(batch()).toEqual(single());
  });

  it('logDocumentRevisions = logDocumentRevision for each, numbers per document', async () => {
    const inputs = [1, 2].map((n) => ({
      screenName: 'Item Revision',
      tableName: 'item_master',
      docId: id(n),
      displayName: `ZT item ${n}`,
      before: { header: { item_default_barcode: null }, lines: [] },
      after: { header: { item_default_barcode: `11000${n}` }, lines: [{ barcode: `11000${n}` }] },
      branchId: null,
      notes: 'Made when a sticker was printed',
    }));
    const { service, single, batch } = world({ [id(2)]: 4 });
    await service.logDocumentRevisions(inputs);
    for (const input of inputs) await service.logDocumentRevision(input);
    expect(batch()).toEqual(single());
    expect(batch()).toMatchObject([
      { logRevNo: 1, logDeviceName: 'Till 1' },
      { logRevNo: 5, logChangedFields: { item_default_barcode: { from: null, to: '110002' } } },
    ]);
  });
});
