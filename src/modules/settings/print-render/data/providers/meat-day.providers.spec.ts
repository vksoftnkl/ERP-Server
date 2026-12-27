import { UnprocessableEntityException } from '@nestjs/common';
import { example, run } from '../../../../stocks/reports/meat-day/__fixtures__/meat-day.fixture';
import type { MeatDayExport } from '../../../../stocks/reports/meat-day/types/meat-day.types';
import type { ProviderRequest } from '../print-data-provider.types';
import { MeatDayHeadProvider, MeatDayPrintSource, MeatDayRowsProvider } from './meat-day.providers';

const ID = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const request = (params: Record<string, unknown>, rowLimit = 500) =>
  ({ context: { companyId: ID, branchId: ID, accYear: null, docId: null, userId: ID, deviceId: null }, params, lang: 'en-IN', rowLimit }) as ProviderRequest;
const { lines, totals } = run({ from: '2026-12-23', to: '2026-12-25', ...example() });
const data = {
  company: { companyId: ID, name: 'Acme' }, branch: { branchId: ID, name: 'Main Shop' }, from: '2026-12-23', to: '2026-12-25', bird: { itemId: ID, name: 'LIVE BROILER' },
  meats: [{ itemId: ID, name: 'BROILER MEAT' }], lines, totals, asOf: '2026-12-26T12:05:00+05:30', printedAs: 'x', totalRows: 6,
} as unknown as MeatDayExport;

describe('reports.meat_day.*', () => {
  const printData = jest.fn(async () => data);
  const source = new MeatDayPrintSource({ printData } as never);
  const dates = { from_date: '2026-12-23', to_date: '2026-12-25' };

  it('head: the totals as numbers', async () => {
    await expect(new MeatDayHeadProvider(source).resolve(request(dates))).resolves.toMatchObject({
      period_text: '23/12/2026 to 25/12/2026', as_of_text: 'as of 26/12/2026 12:05 PM', shifts_text: '3 day(s), 5 of 6 shifts counted', birds_short: 2, meat_short: 11.85, short_value: 3123.9, yield_kg_per_100: 68.6,
    });
    expect(printData).toHaveBeenLastCalledWith({ companyId: ID, branchId: ID, from: '2026-12-23', to: '2026-12-25' });
  });

  it("head: the period's test beside its yield; null without one", async () => {
    await expect(new MeatDayHeadProvider(source).resolve(request(dates))).resolves.toMatchObject({ test_kg_per_100: null });
    printData.mockResolvedValueOnce({ ...data, totals: { ...totals, testKgPer100: '68.9' } });
    await expect(new MeatDayHeadProvider(source).resolve(request(dates))).resolves.toMatchObject({ yield_kg_per_100: 68.6, test_kg_per_100: 68.9 });
  });

  it('rows: one per line, "not counted" in words', async () => {
    const rows = await new MeatDayRowsProvider(source).resolve(request(dates));
    expect(rows).toHaveLength(6);
    expect(rows[2]).toMatchObject({ date: '24/12/2026', shift: 'Shift 1', end_at: '01:42 PM', birds_short: 2, meat_should_be: 113.45, short_value: 1972.61 });
    expect(rows[4]).toMatchObject({ birds_counted: null, birds_counted_text: 'not counted', meat_counted_text: 'not counted', meat_short: null });
    await expect(new MeatDayRowsProvider(source).resolve(request(dates, 2))).resolves.toHaveLength(2);
  });

  it('missing dates, and the report’s own refusal in words', async () => {
    await expect(source.data(request({}))).rejects.toThrow('from must be');
    printData.mockRejectedValueOnce(new UnprocessableEntityException({ errors: [{ message: 'The report covers 92 days at most.' }] }));
    await expect(source.data(request(dates))).rejects.toThrow('The report covers 92 days at most.');
  });
});
