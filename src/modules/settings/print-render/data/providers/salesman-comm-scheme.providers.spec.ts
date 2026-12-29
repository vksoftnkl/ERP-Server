import { NotFoundException } from '@nestjs/common';
import type { SalesmanCommSchemePayload } from '../../../../sales/salesman-commission-scheme/types/salesman-comm-scheme-api.types';
import type { ProviderRequest } from '../print-data-provider.types';
import {
  SALESMAN_COMM_SCHEME_PRINT_PROVIDERS,
  SalesmanCommSchemeGroupsProvider,
  SalesmanCommSchemeHeadProvider,
  SalesmanCommSchemePrintSource,
  SalesmanCommSchemeRowsProvider,
  SalesmanCommSchemeSalesmenProvider,
} from './salesman-comm-scheme.providers';

const ID = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const request = (docId: string | null = ID, rowLimit = 500) =>
  ({
    context: { companyId: ID, branchId: ID, accYear: null, docId, userId: ID, deviceId: null },
    params: {},
    lang: 'en-IN',
    rowLimit,
  }) as ProviderRequest;

const row = (r: Partial<SalesmanCommSchemePayload['rows'][number]>) => ({
  slno: 1,
  groupSlno: null,
  targetId: ID,
  targetName: 'ZT-GOLD OIL',
  itemUnitId: null,
  unitName: null,
  from: '0',
  to: null,
  targetType: 'QTY',
  commission: '1.00',
  commissionType: 'AMOUNT',
  ...r,
});
const normal: SalesmanCommSchemePayload = {
  schemeId: ID,
  modifiedOn: null,
  name: 'ZT-OIL BRANDS',
  companyId: ID,
  companyName: 'ZT-COMPANY',
  fromDate: '2026-12-01',
  toDate: '2027-03-31',
  basedOn: 'BRAND',
  manualGroup: false,
  isActive: true,
  salesmen: [
    { empId: ID, empName: 'ZT-ARUN', empCode: 'ZTE01', branchName: 'ZT-MAIN' },
    { empId: ID, empName: 'ZT-BALA', empCode: null, branchName: null },
  ],
  groups: [],
  rows: [
    row({ to: '1000.5' }),
    row({ slno: 2, from: '1000.5', commission: '1.2525' }),
    row({ slno: 3, targetType: 'AMOUNT', commissionType: 'PERCENT' }),
    row({ slno: 4, targetType: 'PROFIT', commissionType: 'PERCENT' }),
    row({ slno: 5, targetType: 'PROFIT' }),
  ],
};
const manual: SalesmanCommSchemePayload = {
  ...normal,
  basedOn: 'ITEM',
  manualGroup: true,
  isActive: false,
  groups: [{ slno: 1, name: '25 KG BAGS', targetQty: '40', commission: '500.00' }],
  rows: [
    row({
      groupSlno: 1,
      targetName: 'ZT-RICE',
      unitName: 'BAG',
      targetType: null,
      commissionType: null,
      commission: '0.00',
    }),
  ],
};

describe('sales.salesman_comm_scheme.*', () => {
  const rights = jest.fn(async () => [{ um_can_view: true, um_can_print: true }]);
  const get = jest.fn(async () => normal);
  const source = new SalesmanCommSchemePrintSource(
    { $queryRaw: rights } as never,
    { get } as never,
  );
  beforeEach(() => jest.clearAllMocks());

  it('a normal scheme in the words of its screen', async () => {
    await expect(
      new SalesmanCommSchemeHeadProvider(source).resolve(request()),
    ).resolves.toMatchObject({
      company_name: 'ZT-COMPANY',
      scheme_name: 'ZT-OIL BRANDS',
      from_date: '01/12/2026',
      to_date: '31/03/2027',
      based_on: 'Brand',
      is_manual_group: false,
      status_text: 'ACTIVE',
      salesmen_count: 2,
      salesmen_text: 'ZT-ARUN, ZT-BALA',
    });
    await expect(
      new SalesmanCommSchemeSalesmenProvider(source).resolve(request()),
    ).resolves.toEqual([
      { sl_no: 1, salesman: 'ZT-ARUN', code: 'ZTE01', branch: 'ZT-MAIN' },
      { sl_no: 2, salesman: 'ZT-BALA', code: null, branch: null },
    ]);
    await expect(new SalesmanCommSchemeGroupsProvider(source).resolve(request())).resolves.toEqual(
      [],
    );
    const rows = await new SalesmanCommSchemeRowsProvider(source).resolve(request());
    expect(rows[0]).toEqual({
      sl_no: 1,
      group: null,
      target: 'ZT-GOLD OIL',
      unit: 'base unit',
      start: 0,
      start_text: '0',
      end: 1000.5,
      end_text: '1,000.5',
      target_type: 'Qty',
      commission: 1,
      commission_type: 'Amount (₹ for each unit)',
    });
    expect(rows[1]).toMatchObject({ end: null, end_text: 'no limit', commission: 1.2525 });
    expect(rows.map((r) => [r.unit, r.commission_type]).slice(2)).toEqual([
      [null, 'Percentage (of sales, no GST)'],
      [null, 'Percentage (of profit)'],
      [null, 'Amount (once a month)'],
    ]);
  });

  it('a manual group: its groups, and rows without slabs', async () => {
    get.mockResolvedValue(manual);
    await expect(new SalesmanCommSchemeGroupsProvider(source).resolve(request())).resolves.toEqual([
      { sl_no: 1, group: '25 KG BAGS', target_qty: 40, target_qty_text: '40', commission: 500 },
    ]);
    await expect(new SalesmanCommSchemeRowsProvider(source).resolve(request())).resolves.toEqual([
      {
        sl_no: 1,
        group: '25 KG BAGS',
        target: 'ZT-RICE',
        unit: 'BAG',
        start: null,
        start_text: null,
        end: null,
        end_text: null,
        target_type: null,
        commission: null,
        commission_type: null,
      },
    ]);
    await expect(
      new SalesmanCommSchemeHeadProvider(source).resolve(request()),
    ).resolves.toMatchObject({ based_on: 'Item', status_text: 'NOT ACTIVE' });
    get.mockResolvedValue(normal);
  });

  it('All Items has no target; the row limit is kept', async () => {
    get.mockResolvedValueOnce({
      ...normal,
      basedOn: 'ALL',
      rows: [row({ targetId: null, targetName: null }), row({ slno: 2 })],
    });
    const rows = await new SalesmanCommSchemeRowsProvider(source).resolve(request(ID, 1));
    expect(rows.map((r) => r.target)).toEqual(['All Items']);
  });

  it('reads the scheme once for all datasets of a render, again for the next one', async () => {
    const render = request();
    for (const Provider of SALESMAN_COMM_SCHEME_PRINT_PROVIDERS)
      await new Provider(source).resolve({ ...render });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(ID);
    await source.data(request());
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('refuses: no scheme named, no View, no Print, a scheme that is not there', async () => {
    await expect(source.data(request(null))).rejects.toThrow('Send docId');
    rights.mockResolvedValueOnce([{ um_can_view: false, um_can_print: true }]);
    await expect(source.data(request())).rejects.toThrow('SMC_RIGHT_VIEW: ');
    rights.mockResolvedValue([{ um_can_view: true, um_can_print: false }]);
    await expect(source.data(request())).rejects.toThrow('SMC_RIGHT_PRINT: ');
    expect(get).not.toHaveBeenCalled();
    rights.mockResolvedValue([{ um_can_view: true, um_can_print: true }]);
    get.mockRejectedValueOnce(
      new NotFoundException({ errors: [{ code: 'SMC_NOT_FOUND', message: 'not there' }] }),
    );
    await expect(source.data(request())).rejects.toThrow('SMC_NOT_FOUND: not there');
  });
});
