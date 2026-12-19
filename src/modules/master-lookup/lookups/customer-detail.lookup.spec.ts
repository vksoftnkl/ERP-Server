import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { MasterLookupErrorCode } from '../types/master-lookup-error-codes';
import { CustomerDetailLookup } from './customer-detail.lookup';

const CUS_ID = '019c6f6c-be87-7a11-8905-36092c46b101';
const COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46b102';
const BRANCH_ID = '019c6f6c-be87-7a11-8905-36092c46b103';

const customerRow = (overrides: Record<string, unknown> = {}) => ({
  cusId: CUS_ID,
  cusName: 'Ravi Stores',
  cusRegionName: null,
  cusAddr1: null,
  cusAddr2: null,
  cusAddr3: null,
  cusRegionAddr1: null,
  cusRegionAddr2: null,
  cusPin: null,
  cusEcommerceGstin: null,
  cusGstNo: null,
  cusGstType: null,
  cusStateCode: '33',
  cusStateName: 'Tamil Nadu',
  cusAreaId: null,
  area: null,
  cusPhone1: null,
  cusCreditDays: 0,
  cusCreditAmtLimit: new Prisma.Decimal(0),
  cusCreditAllowed: false,
  cusFreightCharge: false,
  cusLoadingCharge: false,
  cusUnloadingCharge: false,
  cusAllowPromotion: false,
  cusAllowLoyalty: false,
  cusAllowDiscount: true,
  cusOverdueBilling: false,
  cusPriceLevelId: 1,
  cusDiscPerc: new Prisma.Decimal(0),
  cusDefaultSalesman: null,
  cusPanNo: null,
  cusBilledDate: null,
  cusTcsApplicable: false,
  cusItcollExempted: false,
  cusItcollType: null,
  ...overrides,
});

describe('CustomerDetailLookup (F12 / R2)', () => {
  let prisma: {
    customer: { findFirst: jest.Mock };
    company: { findFirst: jest.Mock };
    accLedgerMaster: { findFirst: jest.Mock };
    employeeMaster: { findFirst: jest.Mock };
    $queryRaw: jest.Mock;
  };
  let lookup: CustomerDetailLookup;
  const query = { cus_id: CUS_ID, company_id: COMPANY_ID, branch_id: BRANCH_ID };
  let billedRows: unknown[];
  let lastBillRows: unknown[];

  beforeEach(() => {
    billedRows = [{ d: null, n: 0 }];
    lastBillRows = [];
    prisma = {
      customer: { findFirst: jest.fn().mockResolvedValue(customerRow()) },
      company: {
        findFirst: jest.fn().mockResolvedValue({ compTcsApplicable: true, compStateCode: '33' }),
      },
      accLedgerMaster: { findFirst: jest.fn().mockResolvedValue({ ledIsTcsApplicable: false }) },
      employeeMaster: { findFirst: jest.fn().mockResolvedValue(null) },
      // Party rules D3: the last POSTED bill (none here). R2 S4's last_bill
      // query (it reads sb_bill_amt) answers no bill unless a test says so.
      $queryRaw: jest.fn((sql: readonly string[]) =>
        Promise.resolve(sql.join('').includes('sb_bill_amt') ? lastBillRows : billedRows),
      ),
    };
    lookup = new CustomerDetailLookup(prisma as unknown as PrismaService);
  });

  it('refuses a company that is unknown or deleted with a 404', async () => {
    prisma.company.findFirst.mockResolvedValue(null);

    const error = await lookup.getCustomerDetail(query).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(404);
    expect((error as HttpException).getResponse()).toMatchObject({
      errors: [{ field: 'company_id', code: MasterLookupErrorCode.COMPANY_NOT_FOUND }],
    });
    expect(prisma.company.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { compId: COMPANY_ID, compIsDeleted: false } }),
    );
  });

  it('answers local_sales and tcs_company from a live company', async () => {
    const detail = await lookup.getCustomerDetail(query);

    expect(detail).toMatchObject({ local_sales: true, tcs_company: true });
  });

  it.each([
    ['the ledger flag on, not exempted', { ledIsTcsApplicable: true }, {}, true],
    [
      'the ledger flag on, but exempted',
      { ledIsTcsApplicable: true },
      { cusItcollExempted: true },
      false,
    ],
    [
      'the ledger flag off, even with cusTcsApplicable',
      { ledIsTcsApplicable: false },
      { cusTcsApplicable: true },
      false,
    ],
  ])('tcs_customer with %s', async (_label, ledger, customer, expected) => {
    prisma.accLedgerMaster.findFirst.mockResolvedValue(ledger);
    prisma.customer.findFirst.mockResolvedValue(customerRow(customer));

    expect((await lookup.getCustomerDetail(query)).tcs_customer).toBe(expected);
    expect(prisma.accLedgerMaster.findFirst).toHaveBeenCalledWith({
      where: { ledId: CUS_ID, ledIsDeleted: false },
      select: { ledIsTcsApplicable: true },
    });
  });

  it.each([
    ['cusTcsApplicable', { cusTcsApplicable: true }, true],
    ['a TCS IT-collection type', { cusItcollType: ' tcs ' }, true],
    [
      'an exemption over cusTcsApplicable',
      { cusTcsApplicable: true, cusItcollExempted: true },
      false,
    ],
    ['neither', {}, false],
  ])('tcs_customer with no ledger falls back to %s', async (_label, customer, expected) => {
    prisma.accLedgerMaster.findFirst.mockResolvedValue(null);
    prisma.customer.findFirst.mockResolvedValue(customerRow(customer));

    expect((await lookup.getCustomerDetail(query)).tcs_customer).toBe(expected);
  });

  it("answers the customer's group and its area's city for the promotion rules (D2)", async () => {
    const GROUP_ID = '019c6f6c-be87-7a11-8905-36092c46b104';
    const AREA_ID = '019c6f6c-be87-7a11-8905-36092c46b105';
    const CITY_ID = '019c6f6c-be87-7a11-8905-36092c46b106';
    prisma.customer.findFirst.mockResolvedValue(
      customerRow({
        cusGroupId: GROUP_ID,
        cusAreaId: AREA_ID,
        area: { armName: 'Gandhipuram', armDistanceKm: 4, armCityId: CITY_ID },
      }),
    );

    const detail = await lookup.getCustomerDetail(query);

    expect(detail).toMatchObject({
      cust_group_id: GROUP_ID,
      area_id: AREA_ID,
      area_name: 'Gandhipuram',
      city_id: CITY_ID,
      distance_km: 4,
    });
    expect(prisma.customer.findFirst).toHaveBeenCalledWith({
      where: { cusId: CUS_ID, cusIsDeleted: false },
      include: { area: { select: { armName: true, armDistanceKm: true, armCityId: true } } },
    });
  });

  it('city_id is null when the area row is not there', async () => {
    expect((await lookup.getCustomerDetail(query)).city_id).toBeNull();
  });

  it('words billed_date from the last POSTED bill, not the stored column (D3)', async () => {
    billedRows = [{ d: new Date('2026-10-01T00:00:00Z'), n: 2 }];

    const detail = await lookup.getCustomerDetail(query);

    expect(detail.billed_date).toMatch(/ days : 01\/10\/26$/);
  });

  // Sales Bill rework R2, S4 (addendum §5.2, A1-10).
  it('last_bill is null when the customer has no posted bill in the company', async () => {
    expect((await lookup.getCustomerDetail(query)).last_bill).toBeNull();
  });

  it('last_bill: the newest posted bill of this company, its date and amount together', async () => {
    lastBillRows = [
      {
        sb_id: '019c6f6c-be87-7a11-8905-36092c46b1aa',
        acc_year: '2026-2027',
        refno: 'bil05661',
        date: '2026-12-18',
        amount: new Prisma.Decimal('656.00'),
      },
    ];

    const detail = await lookup.getCustomerDetail(query);

    expect(detail.last_bill).toEqual({
      sb_id: '019c6f6c-be87-7a11-8905-36092c46b1aa',
      acc_year: '2026-2027',
      refno: 'bil05661',
      date: '2026-12-18',
      amount: 656,
    });
    const sql = (prisma.$queryRaw.mock.calls as [readonly string[], ...unknown[]][]).find((c) =>
      c[0].join('').includes('sb_bill_amt'),
    );
    expect(sql).toBeDefined();
    const text = sql![0].join('');
    expect(text).toContain("b.sb_status = 'POSTED'");
    expect(text).toContain('b.sb_is_deleted = false');
    expect(text).toContain('ORDER BY b.sb_bill_date DESC, b.sb_bill_slno DESC NULLS LAST');
    // company and customer are bound, never pasted in
    expect(sql!.slice(1)).toEqual([COMPANY_ID, CUS_ID]);
  });
});
