import { ForbiddenException } from '@nestjs/common';
import type { ExportPayload } from '../../../../reports/salesman-commission/types/salesman-commission.types';
import type { ProviderRequest } from '../print-data-provider.types';
import {
  SALESMAN_COMMISSION_PRINT_PROVIDERS,
  SalesmanCommissionAccountsProvider,
  SalesmanCommissionBillsProvider,
  SalesmanCommissionHeadProvider,
  SalesmanCommissionLeftOutProvider,
  SalesmanCommissionPrintSource,
  SalesmanCommissionRulesProvider,
  SalesmanCommissionSalesmenProvider,
} from './salesman-commission.providers';

const ID = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const request = (params: Record<string, unknown>, rowLimit = 500) =>
  ({
    context: {
      companyId: ID,
      branchId: ID,
      accYear: null,
      docId: null,
      userId: ID,
      deviceId: null,
    },
    params,
    lang: 'en-IN',
    rowLimit,
  }) as ProviderRequest;
const money = {
  sales: '100.00',
  returns: '-20.00',
  earlier: '0.00',
  net: '80.00',
  commission: '1.60',
  broughtForward: '-0.60',
  payable: '1.00',
  carry: '0.00',
};
const data = {
  companyName: 'ZT-COMPANY',
  branchName: null,
  label: 'December 2026',
  status: 'APPROVED',
  approvedOn: '2027-01-03T10:15:00+05:30',
  approvedBy: 'ZT-HEAD',
  totals: { salesmen: 1, ...money },
  salesmen: [{ empId: ID, name: 'ZT-ARUN', branchName: 'ZT-MAIN', billCount: 2, ...money }],
  rules: [
    {
      empId: ID,
      schemeName: 'ZT-ALL',
      ruleText: 'All Items',
      netSales: '80.00',
      commission: '1.60',
    },
  ],
  bills: [
    {
      salesman: 'ZT-ARUN',
      date: '2026-12-05',
      refno: 'D1/1',
      what: 'Sale',
      value: '100.00',
      share: '100.00',
      qtyShare: null,
      qtyUnit: null,
      commission: '2.00',
      cost: '60.00',
      profit: '40.00',
    },
  ],
  leftOut: [
    { kind: 'NO_COST', text: 'one' },
    { kind: 'NO_RATE', text: 'two' },
  ],
  warnings: [],
  leftOutRows: [
    {
      date: '2026-12-06',
      refno: 'D1/2',
      item: null,
      reason: 'No salesman on the bill',
      value: '9.00',
    },
  ],
} as unknown as ExportPayload;

describe('reports.salesman_commission.*', () => {
  const printData = jest.fn(async () => data);
  const source = new SalesmanCommissionPrintSource({ printData } as never);
  const month = { month: '2026-12-01' };
  beforeEach(() => jest.clearAllMocks());

  it('gives the figures as numbers, and nothing for what this user may not see', async () => {
    await expect(
      new SalesmanCommissionHeadProvider(source).resolve(request(month)),
    ).resolves.toMatchObject({
      month_text: 'December 2026',
      branch_name: 'All branches',
      approved_text: 'Approved on 03/01/2027 by ZT-HEAD',
      to_pay: 1,
      returns: -20,
      cost_total: null,
      profit_total: null,
      left_out_text: 'one\ntwo',
      warnings_text: null,
    });
    await expect(
      new SalesmanCommissionSalesmenProvider(source).resolve(request(month)),
    ).resolves.toMatchObject([{ sl_no: 1, salesman: 'ZT-ARUN', brought_forward: -0.6 }]);
    await expect(
      new SalesmanCommissionRulesProvider(source).resolve(request(month)),
    ).resolves.toMatchObject([
      {
        emp_id: ID,
        salesman: 'ZT-ARUN',
        rule: 'All Items',
        counted: null,
        rate: null,
        profit: null,
      },
    ]);
    await expect(
      new SalesmanCommissionBillsProvider(source).resolve(request(month)),
    ).resolves.toMatchObject([{ date: '05/12/2026', profit: 40, qty_share: null }]);
    await expect(
      new SalesmanCommissionLeftOutProvider(source).resolve(request(month)),
    ).resolves.toMatchObject([{ bill_no: 'D1/2', item: null, value: 9 }]);
  });

  it('In accounts: only salesmen with an entry, and nothing before the month is posted', async () => {
    const inAccounts = new SalesmanCommissionAccountsProvider(source);
    await expect(inAccounts.resolve(request(month))).resolves.toEqual([]);
    const entry = { voucherNo: 'com00001', partyLedgerName: 'ZT-ARUN - Commission', tds: '0.00' };
    const [arun] = data.salesmen;
    const posted = {
      ...data,
      totals: {
        ...data.totals,
        entries: 1,
        tds: '0.00',
        owed: '1.00',
        paid: '0.40',
        balance: '0.60',
      },
      salesmen: [
        { ...arun, ...entry, owed: '1.00', paid: '0.40', balance: '0.60' },
        { ...arun, name: 'ZT-DEVI', voucherNo: null, owed: null, paid: null, balance: null },
      ],
    };
    printData.mockResolvedValue(posted);
    await expect(inAccounts.resolve(request(month))).resolves.toEqual([
      {
        sl_no: 1,
        salesman: 'ZT-ARUN',
        branch: 'ZT-MAIN',
        entry: 'com00001',
        ledger: 'ZT-ARUN - Commission',
        owed: 1,
        tds: 0,
        paid: 0.4,
        balance: 0.6,
      },
    ]);
    await expect(
      new SalesmanCommissionHeadProvider(source).resolve(request(month)),
    ).resolves.toMatchObject({ entries: 1, owed: 1, paid: 0.4, balance: 0.6 });
    printData.mockResolvedValue(data);
  });

  it('the exact totals of the bills, when the report sends them', async () => {
    printData.mockResolvedValueOnce({ ...data, billTotals: { cost: '60.01', profit: '39.99' } });
    await expect(
      new SalesmanCommissionHeadProvider(source).resolve(request(month)),
    ).resolves.toMatchObject({ cost_total: 60.01, profit_total: 39.99 });
  });

  it('works the month out once for all datasets of a render, again for the next one', async () => {
    const params = { ...month, branch_id: '', emp_id: ID };
    const render = request(params);
    for (const Provider of SALESMAN_COMMISSION_PRINT_PROVIDERS)
      await new Provider(source).resolve({ ...render });
    expect(printData).toHaveBeenCalledTimes(1);
    expect(printData).toHaveBeenCalledWith({
      companyId: ID,
      month: '2026-12-01',
      branchId: null,
      empId: ID,
    });
    await source.data(request(params));
    expect(printData).toHaveBeenCalledTimes(2);
  });

  it('no month, and the report’s own refusal in words', async () => {
    await expect(source.data(request({}))).rejects.toThrow('month must be');
    printData.mockRejectedValueOnce(
      new ForbiddenException({ errors: [{ message: 'This user may not print' }] }),
    );
    await expect(source.data(request(month))).rejects.toThrow('This user may not print');
  });
});
