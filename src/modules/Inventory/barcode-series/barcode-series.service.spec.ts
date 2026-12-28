import type { RequestContextService } from 'src/common/request-context/request-context.service';
import { BarcodeSeriesService } from './barcode-series.service';

describe('BarcodeSeriesService.freeNumbers', () => {
  const series = (weight: string | null, taken: (code: string) => boolean) => {
    const service = new BarcodeSeriesService({} as RequestContextService);
    const looks: string[][] = [];
    jest.spyOn(service, 'taken').mockImplementation((_client, codes) => {
      looks.push([...codes]);
      return Promise.resolve(new Set(codes.filter(taken)));
    });
    const client = { $queryRaw: jest.fn().mockResolvedValue([{ value: weight }]) };
    const free = (length: number, lastNo: number, count: number) =>
      service.freeNumbers(client as never, { id: 'x', digits: '91', length, lastNo }, count);
    return { free, looks };
  };

  it('steps over the piece a weight rule reads without looking at it', async () => {
    const { free, looks } = series('{"prefix":"910","itemLen":4,"valueLen":5}', () => false);
    const [first] = await free(12, 0, 1);
    expect(first).toEqual({ runningNo: 1_000_000_000, barcode: '911000000000' });
    expect(looks).toHaveLength(1);
  });

  it('gives up after 200 reads of taken numbers', async () => {
    const { free, looks } = series(null, () => true);
    expect(await free(12, 0, 1)).toEqual([]);
    expect(looks).toHaveLength(200);
  });

  it('ends at the end of the range', async () => {
    const { free } = series(null, (code) => code === '919998');
    expect(await free(6, 9996, 5)).toEqual([
      { runningNo: 9997, barcode: '919997' },
      { runningNo: 9999, barcode: '919999' },
    ]);
  });
});

it('state and usedByOthers: a branch id in capitals is the same branch', async () => {
  const branchId = '019d6f6c-be87-7a11-8905-36092c46fe0a';
  const service = new BarcodeSeriesService({} as RequestContextService);
  const settings = { enabled: true, digits: '11', length: 6 };
  jest.spyOn(service, 'settings').mockResolvedValue(settings);
  jest.spyOn(service, 'serverKey').mockResolvedValue('1');
  const row = { id: 'x', branchId, serverKey: '1', digits: '11', length: 6, lastNo: 3n };
  const client = {
    $queryRaw: jest.fn((sql: TemplateStringsArray) =>
      Promise.resolve(sql.join('').includes('item_barcode_series') ? [row] : []),
    ),
  };
  const state = await service.state(client as never, 'c', branchId.toUpperCase());
  expect(state).toMatchObject({ problem: null, row: { id: 'x', lastNo: 3 } });
  expect(await service.usedByOthers(client as never, branchId.toUpperCase())).toEqual([]);
});
