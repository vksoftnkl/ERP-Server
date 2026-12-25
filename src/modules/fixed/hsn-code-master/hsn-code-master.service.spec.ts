import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { HsnCodeMasterService, hsnIdOfCode } from './hsn-code-master.service';
import { HsnCodeMasterErrorCode } from './types/hsn-code-master-error-codes';

const hsnRow = {
  hsnId: 12,
  hsnCode: '3004',
  hsnName: 'Medicaments',
  hsnDescription: null,
  hsnIsService: false,
  hsnUqc: 'NOS',
  hsnIsActive: true,
  hsnRateOfTax: new Prisma.Decimal('12.00'),
};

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

describe('HsnCodeMasterService.get', () => {
  let findMany: jest.Mock;
  let service: HsnCodeMasterService;

  beforeEach(() => {
    findMany = jest.fn().mockResolvedValue([hsnRow]);
    service = new HsnCodeMasterService(
      { hsnMaster: { findMany } } as unknown as PrismaService,
      {} as never,
      {} as never,
    );
  });

  const where = () => (findMany.mock.calls[0][0] as { where: Record<string, unknown> }).where;

  it('returns active rows only unless told otherwise', async () => {
    await service.get({});

    expect(where()).toEqual({ hsnIsActive: true });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ hsnCode: 'asc' }, { hsnId: 'asc' }] }),
    );
  });

  it('drops the active filter when activeOnly is false', async () => {
    await service.get({ activeOnly: false });

    expect(where()).toEqual({});
  });

  it('matches the code exactly but case-insensitively, after trimming it', async () => {
    const result = await service.get({ hsnCode: '  3004 ' });

    expect(where()).toEqual({
      hsnCode: { equals: '3004', mode: 'insensitive' },
      hsnIsActive: true,
    });
    expect(result.meta).toEqual({
      hsnId: undefined,
      hsnCode: '3004',
      activeOnly: true,
      count: 1,
    });
  });

  it('turns the tax rate into a plain number', async () => {
    const result = await service.get({ hsnId: 12 });

    expect(where()).toMatchObject({ hsnId: 12 });
    expect(result.items).toEqual([{ ...hsnRow, hsnRateOfTax: 12 }]);
  });

  it('refuses an hsnId that matches nothing, naming the hsnId field', async () => {
    findMany.mockResolvedValue([]);

    const refusal = await refusalOf(service.get({ hsnId: 99 }));

    expect(refusal).toMatchObject({
      status: 404,
      body: {
        message: 'HSN code not found for filters hsnId=99, hsnCode=NA',
        errors: [{ field: 'hsnId', code: HsnCodeMasterErrorCode.NOT_FOUND }],
      },
    });
  });

  it('refuses an hsnCode that matches nothing, naming the hsnCode field', async () => {
    findMany.mockResolvedValue([]);

    const refusal = await refusalOf(service.get({ hsnCode: '9999' }));

    expect(refusal).toMatchObject({
      status: 404,
      body: { errors: [{ field: 'hsnCode', code: HsnCodeMasterErrorCode.NOT_FOUND }] },
    });
  });

  it('answers an unfiltered query with an empty list, not a 404', async () => {
    findMany.mockResolvedValue([]);

    await expect(service.get({ hsnCode: '   ' })).resolves.toEqual({
      items: [],
      meta: { hsnId: undefined, hsnCode: '', activeOnly: true, count: 0 },
    });
  });
});

describe('HsnCodeMasterService.save', () => {
  const USER_ID = '019c6f6c-be87-7a11-8905-36092c46fd01';
  let hsnMaster: {
    findUnique: jest.Mock;
    findFirst: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
  };
  let logEntityChange: jest.Mock;
  let service: HsnCodeMasterService;

  beforeEach(() => {
    hsnMaster = {
      findUnique: jest.fn().mockResolvedValue(hsnRow),
      findFirst: jest.fn().mockResolvedValue(null),
      update: jest.fn(async ({ data }: { data: object }) => ({ ...hsnRow, ...data })),
      create: jest.fn(async ({ data }: { data: object }) => ({ ...hsnRow, ...data })),
    };
    logEntityChange = jest.fn().mockResolvedValue(undefined);
    const tx = { hsnMaster };
    service = new HsnCodeMasterService(
      {
        $transaction: (run: (client: typeof tx) => unknown) => run(tx),
      } as unknown as PrismaService,
      { logEntityChange } as never,
      { getUserId: () => USER_ID } as never,
    );
  });

  it('gives a code an id of its own, the same on every branch, and never one of the shipped list', () => {
    expect(hsnIdOfCode('9971')).toBe(400009971);
    expect(hsnIdOfCode('010121')).toBe(600010121);
    expect(hsnIdOfCode('99999999')).toBeLessThan(2 ** 31);
  });

  it('adds a service code (99...) as a service, with who added it in the audit log', async () => {
    const saved = await service.save({ hsnCode: ' 998877 ', hsnName: ' ZT  test ' });

    expect(hsnMaster.create).toHaveBeenCalledWith({
      data: {
        hsnId: 600998877,
        hsnCode: '998877',
        hsnName: 'ZT test',
        hsnDescription: null,
        hsnIsService: true,
        hsnIsActive: true,
      },
    });
    expect(saved.hsnCode).toBe('998877');
    expect(logEntityChange.mock.calls[0][0]).toMatchObject({ action: 'New', userId: USER_ID });
  });

  it.each(['12', '12345', '1234567', '30A4', ''])('refuses the new code "%s"', async (hsnCode) => {
    const refusal = await refusalOf(service.save({ hsnCode, hsnName: 'X' }));

    expect(refusal).toMatchObject({
      status: 400,
      body: { errors: [{ field: 'hsnCode', code: HsnCodeMasterErrorCode.CODE_INVALID }] },
    });
    expect(hsnMaster.create).not.toHaveBeenCalled();
  });

  it('refuses a code that is in the list, switched off or not', async () => {
    hsnMaster.findFirst.mockResolvedValue({ ...hsnRow, hsnIsActive: false });

    expect(await refusalOf(service.save({ hsnCode: '3004', hsnName: 'X' }))).toMatchObject({
      status: 409,
      body: { errors: [{ code: HsnCodeMasterErrorCode.CODE_EXISTS }] },
    });
  });

  it('changes the description only, never the code', async () => {
    await service.save({ hsnId: 12, hsnCode: '3004', hsnName: 'Medicines' });
    expect(hsnMaster.update).toHaveBeenCalledWith({
      where: { hsnId: 12 },
      data: { hsnName: 'Medicines' },
    });

    expect(
      await refusalOf(service.save({ hsnId: 12, hsnCode: '3005', hsnName: 'Medicines' })),
    ).toMatchObject({ body: { errors: [{ code: HsnCodeMasterErrorCode.CODE_LOCKED }] } });
  });

  it('refuses a blank description and a row that is not there', async () => {
    expect(await refusalOf(service.save({ hsnCode: '3004', hsnName: '  ' }))).toMatchObject({
      body: { errors: [{ code: HsnCodeMasterErrorCode.NAME_REQUIRED }] },
    });
    hsnMaster.findUnique.mockResolvedValue(null);
    expect(
      await refusalOf(service.save({ hsnId: 99, hsnCode: '3004', hsnName: 'X' })),
    ).toMatchObject({ status: 404 });
  });
});
