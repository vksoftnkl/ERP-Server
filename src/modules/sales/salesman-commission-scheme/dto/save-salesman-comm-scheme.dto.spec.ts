import { HttpException } from '@nestjs/common';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import { SaveSalesmanCommSchemeDto } from './save-salesman-comm-scheme.dto';

const ID = '019c6f6c-be87-7a11-8905-36092c46e501';
const body = (change: object = {}) => ({
  schemeId: null,
  modifiedOn: null,
  name: ' ZT-OIL ',
  companyId: ID,
  fromDate: '2026-12-01',
  toDate: '2027-03-31',
  basedOn: 'BRAND',
  manualGroup: false,
  isActive: true,
  salesmen: [{ empId: ID }],
  groups: [{ slno: 1, name: 'G', targetQty: '40', commission: '500.00' }],
  rows: [row()],
  ...change,
});
const row = (change: object = {}) => ({
  slno: 1,
  groupSlno: null,
  targetId: ID,
  itemUnitId: null,
  from: '0',
  to: '100',
  targetType: 'QTY',
  commission: '1.00',
  commissionType: 'AMOUNT',
  ...change,
});
const read = async (value: object): Promise<SaveSalesmanCommSchemeDto> =>
  createHouseValidationPipe().transform(value, {
    type: 'body',
    metatype: SaveSalesmanCommSchemeDto,
  }) as Promise<SaveSalesmanCommSchemeDto>;
const refusal = async (value: object): Promise<string> => {
  const e = await read(value).then(
    () => undefined,
    (caught: unknown) => caught as HttpException,
  );
  const { errors } = (e?.getResponse() ?? { errors: [] }) as {
    errors: { field: string; code: string }[];
  };
  return errors.map((x) => `${x.field} ${x.code}`).join(', ');
};

describe('SaveSalesmanCommSchemeDto', () => {
  it('takes the request of the plan as it is', async () => {
    const dto = await read(body());

    expect(dto).toMatchObject(body({ name: 'ZT-OIL' }));
  });

  it('keeps numbers as typed, also when they come as JSON numbers, and reads empty as null', async () => {
    const dto = await read(
      body({
        rows: [
          row({
            from: 0,
            to: '',
            commission: 1.2525,
            targetId: '',
            targetType: '',
          }),
        ],
      }),
    );

    expect(dto.rows?.[0]).toMatchObject({
      from: '0',
      to: null,
      commission: '1.2525',
      targetId: null,
      targetType: null,
    });
  });

  it('leaves to the service what has its own message', async () => {
    const dto = await read(body({ name: '', companyId: '', salesmen: [], rows: [] }));

    expect(dto).toMatchObject({
      name: null,
      companyId: null,
      salesmen: [],
      rows: [],
    });
  });

  it.each([
    ['a key it does not know', { companyName: 'X' }, 'companyName VALIDATION_WHITELIST'],
    ['no From date', { fromDate: undefined }, 'fromDate VALIDATION_IS_DATE_STRING'],
    ['a day that is not there', { toDate: '2027-02-30' }, 'toDate VALIDATION_IS_DATE_STRING'],
    ['an unknown Based on', { basedOn: 'CATEGORY' }, 'basedOn VALIDATION_IS_IN'],
    ['no Is active', { isActive: undefined }, 'isActive VALIDATION_IS_BOOLEAN'],
    ['no manual group', { manualGroup: null }, 'manualGroup VALIDATION_IS_BOOLEAN'],
    [
      'two groups with one number',
      {
        groups: [1, 1].map((slno) => ({
          slno,
          name: 'G',
          targetQty: '1',
          commission: '1',
        })),
      },
      'groups VALIDATION_ARRAY_UNIQUE',
    ],
    [
      'a group without name and commission',
      { groups: [{ slno: 1, name: ' ', targetQty: '1' }] },
      'groups.0.name VALIDATION_IS_NOT_EMPTY, groups.0.commission VALIDATION_IS_DECIMAL',
    ],
    ['a 4th decimal in End', { rows: [row({ to: '1.0001' })] }, 'rows.0.to VALIDATION_IS_DECIMAL'],
    ['text in Start', { rows: [row({ from: '1e5' })] }, 'rows.0.from VALIDATION_IS_DECIMAL'],
    [
      'more digits than the column',
      { rows: [row({ to: '1234567890123456' })] },
      'rows.0.to VALIDATION_IS_DECIMAL',
    ],
    ['a wrong id', { rows: [row({ targetId: 'x' })] }, 'rows.0.targetId VALIDATION_IS_UUID'],
  ])('refuses %s', async (_what, change, expected) => {
    expect(await refusal(body(change))).toBe(expected);
  });

  it('does not read the text "false" as true', async () => {
    expect((await read(body({ isActive: 'false' }))).isActive).toBe(false);
  });
});
