import { UnprocessableEntityException } from '@nestjs/common';
import type { TestAverageExport } from '../../../../stocks/reports/test-average/types/test-average.types';
import type { ProviderRequest } from '../print-data-provider.types';
import { TestAverageHeadProvider, TestAveragePrintSource, TestAverageRowsProvider } from './test-average.providers';

const ID = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const request = (params: Record<string, unknown>, rowLimit = 500) =>
  ({ context: { companyId: ID, branchId: ID, accYear: null, docId: null, userId: ID, deviceId: null }, params, lang: 'en-IN', rowLimit }) as ProviderRequest;
const line = { date: '2026-12-26', birdItemId: ID, birdName: 'BROILER CUTTING', tests: 2, birds: 6, liveKg: '11.800', meatKg: '8.000', pct: '67.8', othersLiveKg: '620.400', othersMeatKg: '427.500', othersPct: '68.9', diffPct: '1.1', employees: ['KUMAR', 'SATHYA'], meats: [], items: [] };
const alone = { ...line, date: '2026-12-28', tests: 1, othersLiveKg: '0.000', othersMeatKg: '0.000', othersPct: null, diffPct: null, employees: [] };
const data: TestAverageExport = {
  company: { companyId: ID, name: 'Acme' }, branch: { branchId: ID, name: 'Main Shop' }, from: '2026-12-22', to: '2026-12-28', bird: { itemId: ID, name: 'LIVE BROILER' }, cutting: [{ itemId: ID, name: 'BROILER CUTTING' }],
  lines: [line, alone], totals: { tests: 7, birds: 21, liveKg: '39.700', meatKg: '27.130', pct: '68.3', othersLiveKg: '900.000', othersMeatKg: '616.500', othersPct: '68.5', diffPct: '0.2', testDays: 6, days: 7 },
  asOf: '2026-12-28T12:05:00+05:30', rights: { print: true, export: true }, printedAs: 'x', totalRows: 2,
};

describe('reports.test_average.*', () => {
  const printData = jest.fn(async () => data);
  const source = new TestAveragePrintSource({ printData } as never);
  const dates = { from_date: '2026-12-22', to_date: '2026-12-28' };

  it('head: the totals as numbers', async () => {
    await expect(new TestAverageHeadProvider(source).resolve(request(dates))).resolves.toEqual({
      title: 'TEST AVERAGE', company_name: 'Acme', branch_name: 'Main Shop', bird_name: 'LIVE BROILER', cutting_name: 'BROILER CUTTING', period_text: '22/12/2026 to 28/12/2026', printed_as: 'x', as_of_text: 'as of 28/12/2026 12:05 PM',
      tests_text: '7 test(s), 21 bird(s), 6 of 7 day(s) had a test', tests: 7, birds: 21, live_kg: 39.7, meat_kg: 27.13, test_pct: 68.3, day_live_kg: 900, day_meat_kg: 616.5, day_pct: 68.5, diff_pct: 0.2,
    });
    expect(printData).toHaveBeenLastCalledWith({ companyId: ID, branchId: ID, from: '2026-12-22', to: '2026-12-28' });
  });

  it('rows: one per line; nothing else cleaned stays empty', async () => {
    const rows = await new TestAverageRowsProvider(source).resolve(request(dates));
    expect(rows[0]).toMatchObject({ sl_no: 1, date: '26/12/2026', bird_name: 'BROILER CUTTING', live_kg: 11.8, meat_kg: 8, test_pct: 67.8, day_pct: 68.9, diff_pct: 1.1, employees: 'KUMAR, SATHYA' });
    expect(rows[1]).toMatchObject({ sl_no: 2, day_pct: null, diff_pct: null, employees: '' });
    await expect(new TestAverageRowsProvider(source).resolve(request(dates, 1))).resolves.toHaveLength(1);
  });

  it('missing dates, and the report’s own refusal in words', async () => {
    await expect(source.data(request({}))).rejects.toThrow(/what the Test Average takes: .*from must be/);
    printData.mockRejectedValueOnce(new UnprocessableEntityException({ errors: [{ message: 'The report covers 92 days at most.' }] }));
    await expect(source.data(request(dates))).rejects.toThrow('The report covers 92 days at most.');
  });
});
