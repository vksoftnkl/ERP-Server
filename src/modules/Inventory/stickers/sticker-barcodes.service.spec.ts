import 'reflect-metadata';
import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from 'src/database/prisma/prisma.service';
import type { RequestContextService } from 'src/common/request-context/request-context.service';
import type { BarcodeSeriesService, SeriesState } from '../barcode-series/barcode-series.service';
import type { ItemsMasterService } from '../items-master/items-master.service';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { StickerBarcodesMakeDto } from './dto/sticker-request.dto';
import { StickerBarcodesService } from './sticker-barcodes.service';
import type { StickerLinesService } from './sticker-lines.service';

type Line = Awaited<ReturnType<StickerLinesService['unitBarcodes']>>[number];
const line = (itemId: string, barcode: string | null = null): Line => ({
  itemId,
  unitId: `${itemId}-u`,
  itemName: `Item ${itemId}`,
  unitName: 'PCS',
  isDefaultUnit: true,
  unitFound: true,
  barcode,
});
const ready: SeriesState = {
  settings: { enabled: true, digits: '11', length: 6 },
  row: { id: 'ibs', digits: '11', length: 6, lastNo: 0 },
  total: 9999,
  problem: null,
};

function setup(looks: Line[][], over: { state?: SeriesState; enabled?: boolean } = {}) {
  const tx = { $queryRaw: jest.fn() };
  const prisma = {
    // Every right granted; the transaction runs its callback.
    $queryRaw: jest
      .fn()
      .mockResolvedValue([{ um_can_view: true, um_can_edit: true, um_can_print: true }]),
    $transaction: jest.fn((run: (client: unknown) => unknown) => run(tx)),
  };
  const lines = {
    assertRight: jest.fn(),
    assertBranchInCompany: jest.fn(),
    unitBarcodes: jest.fn((_tx: unknown, _company: string, pairs: Array<{ itemId: string }>) => {
      const look = looks.length > 1 ? looks.shift()! : looks[0];
      return Promise.resolve(pairs.map((pair) => look.find((l) => l.itemId === pair.itemId)!));
    }),
  };
  const series = {
    settings: jest.fn().mockResolvedValue({ ...ready.settings, enabled: over.enabled ?? true }),
    state: jest.fn().mockResolvedValue(over.state ?? ready),
    freeNumbers: jest.fn((_tx: unknown, _row: unknown, count: number) =>
      Promise.resolve(
        Array.from({ length: count }, (_, i) => ({ runningNo: i + 1, barcode: `11000${i + 1}` })),
      ),
    ),
    taken: jest.fn().mockResolvedValue(new Set<string>()),
    advance: jest.fn(),
    usedByOthers: jest.fn().mockResolvedValue([]),
  };
  const items = { lockForBarcodes: jest.fn(), addBarcodesMadeAtPrint: jest.fn() };
  const service = new StickerBarcodesService(
    prisma as unknown as PrismaService,
    { getUserId: () => 'user' } as unknown as RequestContextService,
    lines as unknown as StickerLinesService,
    series as unknown as BarcodeSeriesService,
    items as unknown as ItemsMasterService,
  );
  const make = (...ids: string[]) =>
    service.make({
      companyId: 'c',
      branchId: 'b',
      lines: ids.map((id) => ({ itemId: id, unitId: `${id}-u` })),
    });
  return { service, make, prisma, lines, series, items, tx };
}
const codeOf = (error: { getResponse(): unknown }) =>
  (error.getResponse() as { errors: Array<{ code: string }> }).errors[0].code;

describe('StickerBarcodesService.make', () => {
  it('gives numbers to the lines without one, on the transaction, and moves the counter', async () => {
    const world = setup([[line('a'), line('b', 'HAS')]]);
    const answer = await world.make('a', 'b', 'a');
    expect(answer.lines.map((l) => [l.barcode, l.made])).toEqual([
      ['110001', true],
      ['HAS', false],
    ]);
    expect(answer).toMatchObject({ made: 1, nextNumber: '110002', left: 9998, lowLeft: false });
    expect(world.items.lockForBarcodes).toHaveBeenCalledWith(world.tx, ['a'], ['barcode:110001']);
    expect(world.items.addBarcodesMadeAtPrint).toHaveBeenCalledWith(world.tx, [
      { itemId: 'a', unitId: 'a-u', isDefaultUnit: true, barcode: '110001' },
    ]);
    expect(world.series.advance).toHaveBeenCalledWith(world.tx, 'ibs', 1);
  });

  it('nothing to make: no lock, no number, even with the range used up', async () => {
    const used = { ...ready, problem: { code: 'NONE_LEFT' as const, params: {} } };
    const world = setup([[line('a', 'HAS')]], { state: used });
    expect((await world.make('a')).made).toBe(0);
    expect(world.items.lockForBarcodes).not.toHaveBeenCalled();
    expect(world.series.advance).not.toHaveBeenCalled();
  });

  it('the first caller made it while this one waited for the counter: that number, none made', async () => {
    const world = setup([[line('a')], [line('a', '110001')]]);
    expect(await world.make('a')).toMatchObject({
      made: 0,
      lines: [{ barcode: '110001', made: false }],
    });
    expect(world.series.freeNumbers).not.toHaveBeenCalled();
  });

  it('switch off, a series problem and too few numbers refuse with their code', async () => {
    await expect(
      setup([[line('a')]], { enabled: false })
        .make('a')
        .catch(codeOf),
    ).resolves.toBe('STICKER_BARCODE_OFF');
    const clash = {
      ...ready,
      problem: { code: 'DIGITS_CLASH' as const, params: { branch: 'X', digits: '1' } },
    };
    await expect(
      setup([[line('a')]], { state: clash })
        .make('a')
        .catch(codeOf),
    ).resolves.toBe('STICKER_BARCODE_DIGITS_CLASH');
    const few = setup([[line('a'), line('b')]]);
    few.series.freeNumbers.mockResolvedValue([{ runningNo: 9999, barcode: '119999' }]);
    await expect(few.make('a', 'b').catch(codeOf)).resolves.toBe('STICKER_BARCODE_TOO_FEW');
    few.series.freeNumbers.mockResolvedValue([]);
    await expect(few.make('a', 'b').catch(codeOf)).resolves.toBe('STICKER_BARCODE_NONE_LEFT');
    expect(few.items.addBarcodesMadeAtPrint).not.toHaveBeenCalled();
  });

  const taken = () =>
    new ConflictException({
      success: false,
      message: '',
      errors: [{ field: 'ean_code', code: 'ITEM_EAN_CODE_TAKEN', message: '' }],
    });
  const unique = () =>
    new Prisma.PrismaClientKnownRequestError('x', {
      code: 'P2010',
      clientVersion: '6',
      meta: { code: '23505' },
    });
  const deadlock = () =>
    new Prisma.PrismaClientKnownRequestError('x', {
      code: 'P2010',
      clientVersion: '6',
      meta: { code: '40P01' },
    });

  it.each([
    ['taken', taken],
    ['23505', unique],
    ['a deadlock', deadlock],
  ])('%s: the whole step runs once more', async (_name, error) => {
    const world = setup([[line('a')]]);
    world.items.addBarcodesMadeAtPrint.mockRejectedValueOnce(error());
    expect((await world.make('a')).made).toBe(1);
    expect(world.prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('a number taken between the look and the lock: again; three times: a refusal that says try again', async () => {
    const world = setup([[line('a')]]);
    world.series.taken.mockResolvedValueOnce(new Set(['110001']));
    expect((await world.make('a')).made).toBe(1);
    // Two branches print the same items: every try finds another one done. It goes on until the 12 s.
    const crowded = setup([[line('a')]]);
    for (let n = 0; n < 6; n += 1) {
      crowded.series.taken.mockResolvedValueOnce(new Set(['110001']));
    }
    expect((await crowded.make('a')).made).toBe(1);
    expect(crowded.prisma.$transaction).toHaveBeenCalledTimes(7);
    for (const error of [taken(), deadlock(), unique()]) {
      const never = setup([[line('a')]]);
      never.items.addBarcodesMadeAtPrint.mockRejectedValue(error);
      await expect(never.make('a').catch(codeOf)).resolves.toBe('STICKER_BARCODE_BUSY');
      expect(never.prisma.$transaction).toHaveBeenCalledTimes(3);
    }
  });

  const db = (code: string, pg?: string) =>
    new Prisma.PrismaClientKnownRequestError('x', { code, clientVersion: '6', meta: { code: pg } });
  it.each([
    ['no connection or transaction time', db('P2028')],
    ['a lock timeout', db('P2010', '55P03')],
    ['a statement timeout', db('P2010', '57014')],
    [
      'a lock timeout of a model query',
      new Prisma.PrismaClientUnknownRequestError('PostgresError { code: "55P03", message: "x" }', {
        clientVersion: '6',
      }),
    ],
  ])('%s: refused at once, not tried again', async (_name, error) => {
    const world = setup([[line('a')]]);
    world.items.addBarcodesMadeAtPrint.mockRejectedValue(error);
    await expect(world.make('a').catch(codeOf)).resolves.toBe('STICKER_BARCODE_BUSY');
    expect(world.prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('done after 12 s: undone and refused, never saved behind a 408', async () => {
    const world = setup([[line('a')]]);
    const start = Date.now();
    const clock = jest.spyOn(Date, 'now');
    world.series.advance.mockImplementation(() => clock.mockReturnValue(start + 12_001));
    await expect(world.make('a').catch(codeOf)).resolves.toBe('STICKER_BARCODE_BUSY');
    clock.mockRestore();
  });

  it('any other failure is not tried again', async () => {
    const world = setup([[line('a')]]);
    world.items.addBarcodesMadeAtPrint.mockRejectedValue(new Error('disk'));
    await expect(world.make('a')).rejects.toThrow('disk');
    expect(world.prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe('StickerBarcodesMakeDto.lines', () => {
  const id = '019d6f6c-be87-7a11-8905-36092c46fe01';
  const check = (lines: unknown) =>
    validateSync(plainToInstance(StickerBarcodesMakeDto, { companyId: id, branchId: id, lines }))
      .length;
  it('a list inside the list is refused', () => {
    expect(check([{ itemId: id, unitId: id }])).toBe(0);
    for (const bad of [[[]], [[{ itemId: id, unitId: id }]], [null], ['x']]) {
      expect(check(bad)).toBe(1);
    }
  });
});
