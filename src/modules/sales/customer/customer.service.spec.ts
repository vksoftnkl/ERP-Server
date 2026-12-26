import { ConflictException, HttpException } from '@nestjs/common';
import { Customer, Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { DEFAULT_ACTOR } from '../../../common/utils/module-shared.utils';
import { CustomerService } from './customer.service';
import { PartySyncService } from '../../../common/party/party-sync.service';
import { SaveCustomerDto } from './dto/save-customer.dto';
import { CustomerErrorCode } from './types/customer-error-codes';
import { createHouseValidationPipe } from '../../../common/validation/house-validation';

/** A body as the controller receives it: through the house ValidationPipe (R1). */
const viaPipe = (body: object): Promise<SaveCustomerDto> =>
  createHouseValidationPipe().transform(body, {
    type: 'body',
    metatype: SaveCustomerDto,
  }) as Promise<SaveCustomerDto>;

const CUS_ID = '019c6f6c-be87-7a11-8905-36092c46e101';
const LEDGER_ID = '019c6f6c-be87-7a11-8905-36092c46e102';
const AREA_ID = '019c6f6c-be87-7a11-8905-36092c46e103';
const GROUP_ID = '019c6f6c-be87-7a11-8905-36092c46e104';
const COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46e105';
const BRANCH_ID = '019c6f6c-be87-7a11-8905-36092c46e106';
const SUPPLIERS_GROUP_ID = '019c6f6c-be87-7a11-8905-36092c46e107';
const USER_ID = '019c6f6c-be87-7a11-8905-36092c46e108';
const STAMP = new Date('2026-10-01T04:30:00.000Z');

const customerRow = (overrides: Partial<Customer> = {}): Customer => ({
  cusId: CUS_ID,
  cusTitle: null,
  cusShort: null,
  cusCode: null,
  cusName: 'Ravi Stores',
  cusAddr1: null,
  cusAddr2: null,
  cusAddr3: null,
  cusCity: null,
  cusDistrict: null,
  cusStateName: 'Tamil Nadu',
  cusCountry: null,
  cusStateCode: '33',
  cusLandmark: null,
  cusPin: null,
  cusTel: null,
  cusPhone1: null,
  cusPhone2: null,
  cusWhatsappNo: null,
  cusEmail: null,
  cusAadharNo: null,
  cusContactPerson: null,
  cusDistanceKm: null,
  cusCreditAllowed: false,
  cusCreditBillLimit: 0,
  cusCreditAmtLimit: new Prisma.Decimal(0),
  cusCreditDays: 0,
  cusDebitBalance: new Prisma.Decimal(0),
  cusDiscPerc: new Prisma.Decimal(0),
  cusDebitGraceDays: 0,
  cusEnableSms: false,
  cusOverdueSms: false,
  cusOverdueBilling: false,
  cusAllowPromotion: true,
  cusAllowLoyalty: true,
  cusAllowDiscount: true,
  cusSortOrder: 0,
  cusRegionName: null,
  cusRegionAddr1: null,
  cusRegionAddr2: null,
  cusRegionAddr3: null,
  cusRegionCity: null,
  cusRegionDistrict: null,
  cusRegionStateName: null,
  cusRegionCountry: null,
  cusBirthDate: null,
  cusMarriageDate: null,
  cusTransportName: null,
  cusFreightCharge: false,
  cusLoadingCharge: false,
  cusUnloadingCharge: false,
  cusGstNo: null,
  cusPanNo: null,
  cusForm60On: null,
  cusPanVerifiedOn: null,
  cusGstType: null,
  cusEcommerceGstin: null,
  cusTcsApplicable: false,
  cusItcollExempted: false,
  cusItcollType: null,
  cusGeoLocation: null,
  cusCollectionDays: [],
  cusDefaultSalesman: null,
  cusPriceLevelId: 1,
  cusBilledDate: STAMP,
  cusBilledCount: 1,
  cusNotes: null,
  cusCompanyId: null,
  cusBranchId: null,
  cusAreaId: AREA_ID,
  cusGroupId: GROUP_ID,
  cusIsActive: true,
  cusIsDeleted: false,
  cusSyncDate: null,
  cusCreatedOn: STAMP,
  cusCreatedBy: USER_ID,
  cusModifiedOn: STAMP,
  cusWaOffers: false,
  cusWaOffersOn: null,
  cusWaOffersBy: null,
  cusModifiedBy: USER_ID,
  ...overrides,
});

/** A party ledger as the link create reads it; only the fields the service touches. */
const ledgerRow = (overrides: Record<string, unknown> = {}) => ({
  ledId: LEDGER_ID,
  ledName: 'Ravi Traders',
  ledLedgerType: 'PARTY',
  ledStateName: 'Kerala',
  ledStateCode: '32',
  ledPhone1: '9840000001',
  ledEmail: 'accounts@ravi.example',
  ledGstinNo: '32ABCDE1234F1Z5',
  ledRemarks: 'Supplier since 2024',
  ledIsActive: false,
  ledSortOrder: 9,
  ledAllowSms: true,
  ledGroupId: SUPPLIERS_GROUP_ID,
  ...overrides,
});

/** supplier.findFirst for a shared ledger: the role probe, the sync's row read, the name check. */
const supplierRoleMock =
  (row: Record<string, unknown>, opts: { clash?: boolean } = {}) =>
  async (args: { where?: Record<string, unknown>; select?: Record<string, unknown> }) => {
    if (args.select?.supIsActive) return { supIsActive: true };
    if (args.where?.supName) return opts.clash ? { supId: 'other' } : null;
    if (args.select?.supGstType) return null;
    return { supId: CUS_ID, supCompanyId: null, supIsActive: true, ...row };
  };

const createDto = (overrides: Partial<SaveCustomerDto> = {}): SaveCustomerDto => ({
  cusName: '  Ravi Stores  ',
  cusStateName: ' Tamil Nadu ',
  cusStateCode: '33',
  cusAreaId: AREA_ID,
  cusGroupId: GROUP_ID,
  cusPriceLevelId: 1,
  ...overrides,
});

/** The ledger master's company-wide name refusal, as createLedgerWithinTx / updateLedgerWithinTx throw it. */
const ledgerNameTaken = () =>
  new ConflictException({
    success: false,
    message: 'Account ledger name already exists',
    errors: [{ field: 'ledName', message: 'taken', code: 'LEDGER_NAME_TAKEN' }],
  });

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

type PrismaMock = {
  customer: {
    findFirst: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  accLedgerMaster: { findFirst: jest.Mock; updateMany: jest.Mock };
  supplier: { findFirst: jest.Mock; update: jest.Mock };
  company: { findFirst: jest.Mock };
  branchMaster: { findFirst: jest.Mock };
  areaMaster: { findFirst: jest.Mock };
  custGroup: { findFirst: jest.Mock };
  itemPriceLevel: { findFirst: jest.Mock };
  stateCode: { findFirst: jest.Mock };
  $queryRaw: jest.Mock;
  $transaction: jest.Mock;
};

const partyMock = () => ({
  lockLedger: jest.fn().mockResolvedValue({ ledCompanyId: null, ledIsDeleted: false }),
  companyWithBooks: jest.fn().mockResolvedValue(null),
  deleteCheck: jest.fn().mockResolvedValue({ canDelete: true, refusals: [] }),
});
describe('CustomerService', () => {
  let prisma: PrismaMock;
  let audit: { logEntityChange: jest.Mock };
  let context: { getUserId: jest.Mock };
  let ledgers: { createLedgerWithinTx: jest.Mock; updateLedgerWithinTx: jest.Mock };
  let service: CustomerService;
  let party: ReturnType<typeof partyMock>;

  beforeEach(() => {
    prisma = {
      customer: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }: { data: Partial<Customer> }) => customerRow(data)),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) =>
          customerRow({ ...(data as Partial<Customer>), cusBilledCount: 2 }),
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      accLedgerMaster: {
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      supplier: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ supId: CUS_ID, ...data })),
      },
      company: { findFirst: jest.fn().mockResolvedValue({ compId: COMPANY_ID, compName: 'Zeta' }) },
      branchMaster: { findFirst: jest.fn().mockResolvedValue({ brName: 'Main Branch' }) },
      areaMaster: { findFirst: jest.fn().mockResolvedValue({ armId: AREA_ID, armName: 'Beat 4' }) },
      custGroup: { findFirst: jest.fn().mockResolvedValue({ cgrId: GROUP_ID, cgrName: 'Retail' }) },
      itemPriceLevel: { findFirst: jest.fn().mockResolvedValue({ iplName: 'MRP' }) },
      stateCode: { findFirst: jest.fn().mockResolvedValue({ stateCode: '33' }) },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn(async (callback: (tx: PrismaMock) => unknown) => callback(prisma)),
    };
    audit = { logEntityChange: jest.fn().mockResolvedValue(undefined) };
    context = { getUserId: jest.fn().mockReturnValue(USER_ID) };
    ledgers = {
      createLedgerWithinTx: jest.fn().mockResolvedValue({ ledId: LEDGER_ID }),
      updateLedgerWithinTx: jest.fn().mockResolvedValue({}),
    };
    party = partyMock();
    service = new CustomerService(
      prisma as unknown as PrismaService,
      audit as never,
      context as never,
      ledgers as never,
      party as never,
      new PartySyncService(audit as never),
    );
  });

  const createdData = () =>
    (prisma.customer.create.mock.calls[0][0] as { data: Record<string, unknown> }).data;
  const updatedData = () =>
    (prisma.customer.update.mock.calls[0][0] as { data: Record<string, unknown> }).data;
  const ledgerCreateDto = () =>
    ledgers.createLedgerWithinTx.mock.calls[0][0] as Record<string, unknown>;
  const ledgerUpdateDto = () =>
    ledgers.updateLedgerWithinTx.mock.calls[0][0] as Record<string, unknown>;
  const auditEntry = () => audit.logEntityChange.mock.calls[0][0] as Record<string, unknown>;

  describe('save — create on a new ledger', () => {
    it('provisions the ledger first and takes its id as the customer id', async () => {
      const payload = await service.save(createDto());

      expect(ledgers.createLedgerWithinTx).toHaveBeenCalledWith(
        {
          ledGroupId: AREA_ID,
          ledName: 'Ravi Stores',
          ledStateName: 'Tamil Nadu',
          ledStateCode: '33',
          ledIsBillByBill: true,
          ledGstPartyRegType: 'UNREGISTERED',
          ledIsSez: false,
        },
        prisma,
      );
      expect(createdData()).toMatchObject({
        cusId: LEDGER_ID,
        cusName: 'Ravi Stores',
        cusStateName: 'Tamil Nadu',
        cusStateCode: '33',
        cusCompanyId: null,
        cusAreaId: AREA_ID,
        cusGroupId: GROUP_ID,
        cusPriceLevelId: 1,
        cusCollectionDays: [],
        cusGstType: 'UNREGISTERED',
        cusCreatedBy: USER_ID,
      });
      // D3: a master save writes no billed column.
      expect(createdData()).not.toHaveProperty('cusBilledDate');
      expect(createdData()).not.toHaveProperty('cusBilledCount');
      const { partySync, ...saved } = payload;
      expect(partySync).toEqual({ otherRole: null, otherRoleUpdated: false, fields: [] });
      expect(auditEntry()).toMatchObject({
        action: 'New',
        tableName: 'customers',
        pk: LEDGER_ID,
        originalRecord: null,
        modifiedRecord: saved,
        notes: 'Customer created',
      });
    });

    it('writes the import\'s History note in place of "Customer created" (Customer Import decision 23)', async () => {
      await service.save(createDto(), { auditNote: 'Imported from customers.xlsx, row 4' });

      expect(auditEntry()).toMatchObject({ action: 'New', notes: 'Imported from customers.xlsx, row 4' });
    });

    it('runs afterCreate inside the create\'s transaction with the new customer (Addendum L)', async () => {
      const afterCreate = jest.fn().mockResolvedValue(undefined);

      const saved = await service.save(createDto(), { auditNote: 'Imported from c.xlsx, row 2', afterCreate });

      expect(afterCreate).toHaveBeenCalledTimes(1);
      const [tx, created] = afterCreate.mock.calls[0];
      expect(tx).toBe(prisma);
      expect(created).toMatchObject({ cusId: saved.cusId, cusName: 'Ravi Stores' });
      // After the History line, so a refused opening rolls the line back with the customer.
      expect(audit.logEntityChange.mock.invocationCallOrder[0]).toBeLessThan(afterCreate.mock.invocationCallOrder[0]);
    });

    it('a throw in afterCreate refuses the save (the whole row fails)', async () => {
      const afterCreate = jest.fn().mockRejectedValue(new Error('opening refused'));

      await expect(service.save(createDto(), { afterCreate })).rejects.toThrow('opening refused');
    });

    it('copies the shared fields it was sent onto the ledger under their ledger names', async () => {
      await service.save(
        createDto({
          cusCompanyId: COMPANY_ID,
          cusBranchId: BRANCH_ID,
          cusPhone1: '9840000001',
          cusGstNo: '33ABCDE1234F1Z5',
          cusGstType: 'Regular',
          cusNotes: 'Pays on Fridays',
          cusIsActive: false,
          cusSortOrder: 3,
        }),
      );

      expect(ledgerCreateDto()).toEqual({
        ledGroupId: AREA_ID,
        ledName: 'Ravi Stores',
        ledStateName: 'Tamil Nadu',
        ledStateCode: '33',
        ledIsBillByBill: true,
        ledGstPartyRegType: 'REGULAR',
        ledIsSez: false,
        ledCompanyId: COMPANY_ID,
        ledBranchId: BRANCH_ID,
        ledPhone1: '9840000001',
        ledGstinNo: '33ABCDE1234F1Z5',
        ledRemarks: 'Pays on Fridays',
        ledIsActive: false,
        ledSortOrder: 3,
      });
    });

    // Party rules D2: the five codes (old spellings mapped); SEZ = REGULAR + led_is_sez.
    it.each([
      ['regular', '33ABCDE1234F1Z5', 'REGULAR', 'REGULAR', false],
      ['Composition', '33ABCDE1234F1Z5', 'COMPOSITION', 'COMPOSITION', false],
      [' sez ', '33ABCDE1234F1Z5', 'SEZ', 'REGULAR', true],
      ['SEZ Unit', '33ABCDE1234F1Z5', 'SEZ', 'REGULAR', true],
      ['un-registered', null, 'UNREGISTERED', 'UNREGISTERED', false],
      ['Un Registered', null, 'UNREGISTERED', 'UNREGISTERED', false],
      ['', null, 'UNREGISTERED', 'UNREGISTERED', false],
      [null, null, 'UNREGISTERED', 'UNREGISTERED', false],
    ])(
      'stores a GST type of %p (GSTIN %p) as %p, ledger %p / SEZ %p',
      async (cusGstType, cusGstNo, stored, regType, isSez) => {
        await service.save(createDto({ cusGstType, cusGstNo }));

        expect(createdData().cusGstType).toBe(stored);
        expect(ledgerCreateDto()).toMatchObject({ ledGstPartyRegType: regType, ledIsSez: isSez });
      },
    );

    it('stores OVERSEAS with state 96 and no GSTIN, the ledger UNREGISTERED', async () => {
      await service.save(createDto({ cusGstType: 'Overseas', cusStateCode: '96' }));

      expect(createdData().cusGstType).toBe('OVERSEAS');
      expect(ledgerCreateDto()).toMatchObject({ ledGstPartyRegType: 'UNREGISTERED', ledIsSez: false });
    });

    it.each([
      [{ cusGstType: 'test' }, 'cusGstType', CustomerErrorCode.GST_TYPE_INVALID],
      [{ cusGstNo: '33ABCDE1234F1Z5' }, 'cusGstType', CustomerErrorCode.GST_TYPE_REQUIRED],
      [{ cusGstType: 'REGULAR' }, 'cusGstNo', CustomerErrorCode.GSTIN_REQUIRED],
      [{ cusGstType: 'SEZ' }, 'cusGstNo', CustomerErrorCode.GSTIN_REQUIRED],
      [
        { cusGstType: 'UNREGISTERED', cusGstNo: '33ABCDE1234F1Z5' },
        'cusGstNo',
        CustomerErrorCode.GSTIN_NOT_ALLOWED,
      ],
      [{ cusGstType: 'OVERSEAS', cusStateCode: '33' }, 'cusStateCode', CustomerErrorCode.OVERSEAS_STATE],
    ])('refuses %p as %s / %s and writes nothing', async (overrides, field, code) => {
      const refusal = await refusalOf(service.save(createDto(overrides as Partial<SaveCustomerDto>)));

      expect(refusal).toMatchObject({ status: 400, body: { errors: [{ field, code }] } });
      expect(ledgers.createLedgerWithinTx).not.toHaveBeenCalled();
      expect(prisma.customer.create).not.toHaveBeenCalled();
    });

    it.each([
      ['a TCS flag', { cusTcsApplicable: true }, { ledIsTcsApplicable: true }],
      [
        'a TDS collection type',
        { cusItcollType: ' tds ' },
        { ledIsTcsApplicable: false, ledIsTdsApplicable: true },
      ],
      [
        'a TCS collection type',
        { cusItcollType: 'TCS' },
        { ledIsTcsApplicable: true, ledIsTdsApplicable: false },
      ],
      [
        'an exemption, which vetoes both',
        { cusTcsApplicable: true, cusItcollType: 'TCS', cusItcollExempted: true },
        { ledIsTcsApplicable: false, ledIsTdsApplicable: false },
      ],
    ])('turns %s into the ledger TCS/TDS flags', async (_label, fields, expected) => {
      await service.save(createDto(fields));

      expect(ledgerCreateDto()).toMatchObject(expected);
    });

    it('leaves the TDS flag alone when only the TCS flag was sent', async () => {
      await service.save(createDto({ cusTcsApplicable: false }));

      expect(ledgerCreateDto()).toMatchObject({ ledIsTcsApplicable: false });
      expect(ledgerCreateDto()).not.toHaveProperty('ledIsTdsApplicable');
    });

    it('stores a birth date as a Date and refuses one that is not a date', async () => {
      await service.save(createDto({ cusBirthDate: '1990-05-01' }));
      expect(createdData().cusBirthDate).toEqual(new Date('1990-05-01'));

      const refusal = await refusalOf(service.save(createDto({ cusMarriageDate: '31/02/2020' })));
      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'cusMarriageDate', code: CustomerErrorCode.INVALID_DATE }] },
      });
    });

    it('upper-cases the state code before checking it against the state list', async () => {
      await service.save(createDto({ cusStateCode: ' tn ' }));

      expect(prisma.stateCode.findFirst).toHaveBeenCalledWith({
        where: { stateCode: 'TN', isDeleted: false },
        select: { stateCode: true },
      });
      expect(createdData().cusStateCode).toBe('TN');
    });

    it.each([
      ['a blank name', { cusName: '  ' }, 'cusName', CustomerErrorCode.NAME_REQUIRED],
      ['a missing name', { cusName: null }, 'cusName', CustomerErrorCode.NAME_REQUIRED],
      [
        'a blank state name',
        { cusStateName: ' ' },
        'cusStateName',
        CustomerErrorCode.STATE_NAME_REQUIRED,
      ],
      [
        'a three-letter state code',
        { cusStateCode: 'TNX' },
        'cusStateCode',
        CustomerErrorCode.STATE_CODE_INVALID,
      ],
    ])('refuses %s with a 400 before any ledger is made', async (_label, fields, field, code) => {
      const refusal = await refusalOf(service.save(createDto(fields)));

      expect(refusal).toMatchObject({ status: 400, body: { errors: [{ field, code }] } });
      expect(ledgers.createLedgerWithinTx).not.toHaveBeenCalled();
    });

    it.each([
      ['company', 'company', 'cusCompanyId', CustomerErrorCode.COMPANY_NOT_FOUND],
      ['area', 'areaMaster', 'cusAreaId', CustomerErrorCode.AREA_NOT_FOUND],
      ['customer group', 'custGroup', 'cusGroupId', CustomerErrorCode.GROUP_NOT_FOUND],
      ['state', 'stateCode', 'cusStateCode', CustomerErrorCode.STATE_NOT_FOUND],
    ] as const)(
      'refuses an unknown %s before any ledger is made',
      async (_l, model, field, code) => {
        prisma[model].findFirst.mockResolvedValue(null);

        const refusal = await refusalOf(service.save(createDto({ cusCompanyId: COMPANY_ID })));

        expect(refusal).toMatchObject({ status: 400, body: { errors: [{ field, code }] } });
        expect(ledgers.createLedgerWithinTx).not.toHaveBeenCalled();
        expect(prisma.customer.create).not.toHaveBeenCalled();
      },
    );

    it('does not look the company up when none is named', async () => {
      await service.save(createDto());

      expect(prisma.company.findFirst).not.toHaveBeenCalled();
    });

    it('answers a unique-index race (P2002) with a 409 DUPLICATE', async () => {
      prisma.customer.create.mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
      );

      const refusal = await refusalOf(service.save(createDto()));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ field: 'cusName', code: CustomerErrorCode.DUPLICATE }] },
      });
    });

    it('rethrows any other database failure untouched', async () => {
      const failure = new Error('connection reset');
      prisma.customer.create.mockRejectedValue(failure);

      await expect(service.save(createDto())).rejects.toBe(failure);
    });

    it('never hands the collection-days list a null: it becomes an empty list', async () => {
      // A Prisma String[]/Int[] column has no nullable form (memory: prisma-scalar-list-null).
      await service.save(createDto({ cusCollectionDays: null as unknown as number[] }));

      expect(createdData().cusCollectionDays).toEqual([]);
    });

    it('keeps the collection days it was sent', async () => {
      await service.save(createDto({ cusCollectionDays: [2, 5] }));

      expect(createdData().cusCollectionDays).toEqual([2, 5]);
    });

    it('stamps the request user and ignores a creator named in the body (F6)', async () => {
      await service.save(createDto({ cusCreatedBy: '  importer  ' }));

      expect(createdData().cusCreatedBy).toBe(USER_ID);
      expect(auditEntry().userId).toBe(USER_ID);
    });

    it('words a ledger name clash on a create as a customer name clash (F8)', async () => {
      ledgers.createLedgerWithinTx.mockRejectedValue(ledgerNameTaken());

      const refusal = await refusalOf(service.save(createDto()));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ field: 'cusName', code: CustomerErrorCode.NAME_EXISTS }] },
      });
      expect(prisma.customer.create).not.toHaveBeenCalled();
    });

    it('answers a ledger-name race on a create as CUSTOMER_NAME_EXISTS (R4)', async () => {
      ledgers.createLedgerWithinTx.mockRejectedValue(
        Object.assign(new Error('unique'), {
          code: 'P2002',
          meta: { target: 'uq_led_name_shared' },
        }),
      );

      const refusal = await refusalOf(service.save(createDto()));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ field: 'cusName', code: CustomerErrorCode.NAME_EXISTS }] },
      });
    });

    it('passes a ledger conflict that is not the name clash on untouched', async () => {
      const other = new ConflictException({ errors: [{ field: 'ledX', code: 'LEDGER_OTHER' }] });
      ledgers.createLedgerWithinTx.mockRejectedValue(other);

      await expect(service.save(createDto())).rejects.toBe(other);
    });

    it('stores 0 for a NOT NULL number sent as null (F3)', async () => {
      await service.save(
        createDto({
          cusCreditBillLimit: null,
          cusCreditAmtLimit: null,
          cusCreditDays: null,
          cusDebitBalance: null,
          cusDiscPerc: null,
          cusDebitGraceDays: null,
          cusSortOrder: null,
        }),
      );

      expect(createdData()).toMatchObject({
        cusCreditBillLimit: 0,
        cusCreditAmtLimit: 0,
        cusCreditDays: 0,
        cusDebitBalance: 0,
        cusDiscPerc: 0,
        cusDebitGraceDays: 0,
        cusSortOrder: 0,
      });
    });

    it.each([
      ['price level', 'itemPriceLevel', 'cusPriceLevelId', CustomerErrorCode.PRICE_LEVEL_NOT_FOUND],
      ['branch', 'branchMaster', 'cusBranchId', CustomerErrorCode.BRANCH_NOT_FOUND],
    ] as const)('refuses an unknown %s before the ledger (F4)', async (_l, model, field, code) => {
      prisma[model].findFirst.mockResolvedValue(null);

      const refusal = await refusalOf(service.save(createDto({ cusBranchId: BRANCH_ID })));

      expect(refusal).toMatchObject({ status: 400, body: { errors: [{ field, code }] } });
      expect(ledgers.createLedgerWithinTx).not.toHaveBeenCalled();
    });

    it('looks the price level up live only', async () => {
      await service.save(createDto({ cusPriceLevelId: 4 }));

      expect(prisma.itemPriceLevel.findFirst).toHaveBeenCalledWith({
        where: { iplId: 4, iplIsDeleted: false },
        select: { iplId: true },
      });
    });

    it('does not look a branch up when none is sent', async () => {
      await service.save(createDto());
      await service.save(createDto({ cusBranchId: null }));

      expect(prisma.branchMaster.findFirst).not.toHaveBeenCalledWith(
        expect.objectContaining({ select: { brId: true } }),
      );
    });

    it('refuses a GSTIN of another state (F10)', async () => {
      const refusal = await refusalOf(
        service.save(createDto({ cusGstNo: '32ABCDE1234F1Z5', cusGstType: 'REGULAR' })),
      );

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'cusGstNo', code: CustomerErrorCode.GSTIN_STATE_MISMATCH }] },
      });
      expect(ledgers.createLedgerWithinTx).not.toHaveBeenCalled();
    });

    it('accepts a GSTIN of the customer state', async () => {
      await service.save(createDto({ cusGstNo: '33ABCDE1234F1Z5', cusGstType: 'REGULAR' }));

      expect(createdData().cusGstNo).toBe('33ABCDE1234F1Z5');
    });

    it('falls back to the default actor when nobody is named and no user is logged in', async () => {
      context.getUserId.mockReturnValue(null);

      await service.save(createDto());

      expect(createdData().cusCreatedBy).toBe(DEFAULT_ACTOR);
    });

    it('does not look the company up when it is sent as null', async () => {
      await service.save(createDto({ cusCompanyId: null }));

      expect(prisma.company.findFirst).not.toHaveBeenCalled();
      expect(createdData().cusCompanyId).toBeNull();
    });

    it('refuses a bad date before any ledger is made', async () => {
      const refusal = await refusalOf(service.save(createDto({ cusBirthDate: 'not-a-date' })));

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'cusBirthDate', code: CustomerErrorCode.INVALID_DATE }] },
      });
      expect(ledgers.createLedgerWithinTx).not.toHaveBeenCalled();
    });

    it('stores a date sent as null as no date', async () => {
      await service.save(createDto({ cusMarriageDate: null }));

      expect(createdData().cusMarriageDate).toBeNull();
    });
  });

  describe('save — create on an existing ledger (cusLinkLedId, notes 81)', () => {
    const linkDto = (overrides: Partial<SaveCustomerDto> = {}) =>
      createDto({
        cusLinkLedId: LEDGER_ID,
        cusName: undefined,
        cusStateName: '',
        cusStateCode: '',
        // The ledger carries a GSTIN, so the link create names a GSTIN type (party rules D2).
        cusGstType: 'REGULAR',
        ...overrides,
      });

    it('refuses a ledger that does not exist', async () => {
      const refusal = await refusalOf(service.save(linkDto()));

      expect(refusal).toMatchObject({
        status: 400,
        body: {
          errors: [{ field: 'cusLinkLedId', code: CustomerErrorCode.LINK_LEDGER_NOT_FOUND }],
        },
      });
      expect(prisma.accLedgerMaster.findFirst).toHaveBeenCalledWith({
        where: { ledId: LEDGER_ID, ledIsDeleted: false },
      });
    });

    it('refuses a ledger that is not a party ledger', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(
        ledgerRow({ ledLedgerType: 'BANK', ledName: 'HDFC Current' }),
      );

      const refusal = await refusalOf(service.save(linkDto()));

      expect(refusal).toMatchObject({
        status: 400,
        body: {
          errors: [
            {
              field: 'cusLinkLedId',
              code: CustomerErrorCode.LINK_LEDGER_NOT_PARTY,
              message:
                'Ledger "HDFC Current" is a BANK ledger; only a PARTY ledger can be a customer',
            },
          ],
        },
      });
    });

    it('takes the History note it is given (Customer Import decision 23)', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow());

      await service.save(linkDto(), { auditNote: 'Imported from c.csv, row 9' });

      expect(audit.logEntityChange).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'New', notes: 'Imported from c.csv, row 9' }),
        expect.anything(),
      );
    });

    it('accepts an untyped ledger that a live supplier already holds', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow({ ledLedgerType: null }));
      prisma.supplier.findFirst.mockResolvedValue({ supIsActive: true });

      await expect(service.save(linkDto())).resolves.toMatchObject({ cusId: LEDGER_ID });
    });

    it('refuses an untyped ledger no live supplier holds', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow({ ledLedgerType: null }));

      const refusal = await refusalOf(service.save(linkDto()));

      expect(prisma.supplier.findFirst).toHaveBeenCalledWith({
        where: { supId: LEDGER_ID, supIsDeleted: false },
        select: { supIsActive: true },
      });
      expect(refusal).toMatchObject({
        status: 400,
        body: {
          errors: [
            {
              field: 'cusLinkLedId',
              code: CustomerErrorCode.LINK_LEDGER_NOT_PARTY,
              message:
                'Ledger "Ravi Traders" is a untyped ledger; only a PARTY ledger can be a customer',
            },
          ],
        },
      });
      expect(prisma.customer.create).not.toHaveBeenCalled();
    });

    it('still refuses an area that does not exist', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow());
      prisma.areaMaster.findFirst.mockResolvedValue(null);

      const refusal = await refusalOf(service.save(linkDto()));

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'cusAreaId', code: CustomerErrorCode.AREA_NOT_FOUND }] },
      });
      expect(prisma.customer.create).not.toHaveBeenCalled();
    });

    it('refuses when neither the payload nor the ledger carries a state name', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow({ ledStateName: null }));

      const refusal = await refusalOf(service.save(linkDto()));

      expect(refusal).toMatchObject({
        status: 400,
        body: {
          errors: [{ field: 'cusStateName', code: CustomerErrorCode.STATE_NAME_REQUIRED }],
        },
      });
    });

    it('fills the blank fields from the ledger and writes no ledger at all', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow());

      const { partySync: _sync, cusBilledDate: _d, cusBilledCount: _n, ...payload } =
        await service.save(linkDto({ cusPhone1: '' }));

      expect(createdData()).toMatchObject({
        cusId: LEDGER_ID,
        cusName: 'Ravi Traders',
        cusStateName: 'Kerala',
        cusStateCode: '32',
        cusPhone1: '9840000001',
        cusEmail: 'accounts@ravi.example',
        cusGstNo: '32ABCDE1234F1Z5',
        cusAreaId: AREA_ID,
      });
      // Flags, sort order and notes belong to the role, not the shared ledger.
      expect(createdData()).not.toHaveProperty('cusNotes');
      expect(createdData()).not.toHaveProperty('cusIsActive');
      expect(createdData()).not.toHaveProperty('cusSortOrder');
      expect(ledgers.createLedgerWithinTx).not.toHaveBeenCalled();
      expect(ledgers.updateLedgerWithinTx).not.toHaveBeenCalled();
      expect(auditEntry()).toMatchObject({
        action: 'New',
        modifiedRecord: payload,
        notes: 'Customer created on an existing ledger',
      });
    });

    it('keeps what the payload did fill in over the ledger value', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow());

      await service.save(linkDto({ cusName: 'Ravi Retail', cusPhone1: '9000000000' }));

      expect(createdData()).toMatchObject({ cusName: 'Ravi Retail', cusPhone1: '9000000000' });
    });

    it('leaves out a ledger value too long for the customer column', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(
        ledgerRow({ ledEmail: `${'a'.repeat(115)}@x.example` }),
      );

      await service.save(linkDto());

      expect(createdData()).not.toHaveProperty('cusEmail');
    });

    it('refuses a ledger that is already a live customer', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow());
      prisma.customer.findUnique.mockResolvedValue(customerRow({ cusId: LEDGER_ID }));

      const refusal = await refusalOf(service.save(linkDto()));

      expect(refusal).toMatchObject({
        status: 409,
        body: {
          errors: [{ field: 'cusLinkLedId', code: CustomerErrorCode.LINK_LEDGER_ALREADY_CUSTOMER }],
        },
      });
      expect(prisma.customer.create).not.toHaveBeenCalled();
    });

    it('revives a customer row deleted earlier, keeping its creation stamp', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow());
      prisma.customer.findUnique.mockResolvedValue(
        customerRow({ cusId: LEDGER_ID, cusIsDeleted: true, cusIsActive: false }),
      );

      await service.save(linkDto());

      expect(prisma.customer.create).not.toHaveBeenCalled();
      const data = updatedData();
      // D3: the revive touches no billed column.
      expect(data).not.toHaveProperty('cusBilledCount');
      expect(data).not.toHaveProperty('cusBilledDate');
      expect(data).toMatchObject({
        cusIsDeleted: false,
        cusIsActive: true,
        cusModifiedOn: expect.any(Date),
        cusModifiedBy: USER_ID,
      });
      expect(data).not.toHaveProperty('cusCreatedOn');
      expect(data).not.toHaveProperty('cusCreatedBy');
      expect(auditEntry()).toMatchObject({
        action: 'update',
        originalRecord: expect.objectContaining({ cusIsDeleted: true }),
        notes: 'Customer restored on its existing ledger',
      });
    });

    it('revives a deleted row inactive when the payload says so', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow());
      prisma.customer.findUnique.mockResolvedValue(
        customerRow({ cusId: LEDGER_ID, cusIsDeleted: true, cusIsActive: false }),
      );

      await service.save(linkDto({ cusIsActive: false }));

      expect(updatedData()).toMatchObject({ cusIsDeleted: false, cusIsActive: false });
    });
  });

  describe('save — update', () => {
    const updateDto = (overrides: Partial<SaveCustomerDto> = {}) =>
      createDto({ cusId: CUS_ID, cusName: 'Ravi Stores', ...overrides });

    beforeEach(() => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());
      prisma.accLedgerMaster.findFirst.mockResolvedValue({
        ledId: CUS_ID,
        ledName: 'Ravi Stores',
        ledGroupId: AREA_ID,
      });
    });

    it('refuses a cusLinkLedId naming another ledger, since linking is create-only', async () => {
      const refusal = await refusalOf(service.save(updateDto({ cusLinkLedId: LEDGER_ID })));

      expect(refusal).toMatchObject({
        status: 400,
        body: {
          errors: [{ field: 'cusLinkLedId', code: CustomerErrorCode.LINK_LEDGER_ON_UPDATE }],
        },
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('lets a client echo the link it created the customer with', async () => {
      await expect(service.save(updateDto({ cusLinkLedId: CUS_ID }))).resolves.toMatchObject({
        cusId: CUS_ID,
      });
    });

    it('refuses an id with no live customer', async () => {
      prisma.customer.findFirst.mockResolvedValue(null);

      const refusal = await refusalOf(service.save(updateDto()));

      expect(refusal).toMatchObject({
        status: 404,
        body: { errors: [{ field: 'cusId', code: CustomerErrorCode.NOT_FOUND }] },
      });
      expect(prisma.customer.update).not.toHaveBeenCalled();
    });

    it('counts the save and stamps the request user, not a body modifier (F6)', async () => {
      await service.save(updateDto({ cusModifiedBy: 'counter-3' }));

      expect(prisma.customer.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { cusId: CUS_ID } }),
      );
      expect(updatedData()).toMatchObject({
        cusStateName: 'Tamil Nadu',
        cusStateCode: '33',
        cusAreaId: AREA_ID,
        cusGroupId: GROUP_ID,
        cusModifiedBy: USER_ID,
      });
      // D3: an edit no longer counts as a bill.
      expect(updatedData()).not.toHaveProperty('cusBilledDate');
      expect(updatedData()).not.toHaveProperty('cusBilledCount');
    });

    it('syncs the linked ledger under the customer id, filed in the customer area', async () => {
      const otherArea = '019c6f6c-be87-7a11-8905-36092c46e1ff';

      await service.save(updateDto({ cusAreaId: otherArea, cusPhone1: '9840000002' }));

      expect(ledgers.updateLedgerWithinTx).toHaveBeenCalledWith(
        expect.objectContaining({
          ledId: CUS_ID,
          ledGroupId: otherArea,
          ledName: 'Ravi Stores',
          ledStateName: 'Tamil Nadu',
          ledStateCode: '33',
          ledPhone1: '9840000002',
          ledIsBillByBill: true,
        }),
        prisma,
      );
      expect(ledgerUpdateDto()).not.toHaveProperty('ledIsActive');
    });

    it.each([
      ['null', null],
      ['blank', '   '],
    ])('refuses a %s name on an update, as a create does (F5)', async (_label, cusName) => {
      const refusal = await refusalOf(service.save(updateDto({ cusName })));

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'cusName', code: CustomerErrorCode.NAME_REQUIRED }] },
      });
      expect(prisma.customer.update).not.toHaveBeenCalled();
    });

    it('stores a sent name trimmed, and keeps the stored one when it is left out', async () => {
      await service.save(updateDto({ cusName: '  Ravi Mart ' }));
      expect(updatedData().cusName).toBe('Ravi Mart');

      prisma.customer.update.mockClear();
      await service.save(updateDto({ cusName: undefined }));
      expect(updatedData().cusName).toBeUndefined();
    });

    it('falls back to the ledger name for a legacy row whose name is empty', async () => {
      prisma.customer.update.mockResolvedValue(customerRow({ cusName: null }));

      await service.save(updateDto({ cusName: undefined }));

      expect(ledgerUpdateDto().ledName).toBe('Ravi Stores');
    });

    it('stores 0 for a NOT NULL number cleared to null, and skips one left out (F3)', async () => {
      await service.save(updateDto({ cusDiscPerc: null, cusCreditDays: undefined }));

      expect(updatedData().cusDiscPerc).toBe(0);
      expect(updatedData().cusCreditDays).toBeUndefined();
    });

    describe('a body that went through the house ValidationPipe (R1)', () => {
      // What the Qt customer screen sends on a phone-only edit: no company, no TCS / TDS
      // columns, no collection days.
      const phoneOnlyEdit = () =>
        viaPipe({
          cusId: CUS_ID,
          cusName: 'Ravi Stores',
          cusStateName: 'Tamil Nadu',
          cusStateCode: '33',
          cusAreaId: AREA_ID,
          cusGroupId: GROUP_ID,
          cusPriceLevelId: 1,
          cusPhone1: '9840000002',
        });

      beforeEach(() => {
        prisma.customer.findFirst.mockResolvedValue(
          customerRow({ cusCompanyId: COMPANY_ID, cusCollectionDays: [2, 5] }),
        );
      });

      it('arrives with every left-out field as an own undefined', async () => {
        const dto = await phoneOnlyEdit();

        expect(Object.prototype.hasOwnProperty.call(dto, 'cusItcollType')).toBe(true);
        expect(dto.cusItcollType).toBeUndefined();
      });

      it('keeps the company and the collection days it was not sent', async () => {
        await service.save(await phoneOnlyEdit());

        expect(updatedData().cusCompanyId).toBe(COMPANY_ID);
        expect(updatedData()).not.toHaveProperty('cusCollectionDays');
        expect(prisma.company.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({ where: { compId: COMPANY_ID, compIsDeleted: false } }),
        );
      });

      it('leaves the ledger TCS / TDS flags, company and sort order alone', async () => {
        await service.save(await phoneOnlyEdit());

        const ledgerDto = ledgerUpdateDto();
        expect(ledgerDto.ledPhone1).toBe('9840000002');
        for (const key of [
          'ledIsTcsApplicable',
          'ledIsTdsApplicable',
          'ledCompanyId',
          'ledSortOrder',
        ]) {
          expect(ledgerDto).not.toHaveProperty(key);
        }
        // D2: the ledger takes the stored type (null = UNREGISTERED) on every save.
        expect(ledgerDto).toMatchObject({ ledGstPartyRegType: 'UNREGISTERED', ledIsSez: false });
      });

      it('still recomputes the TCS flag when the screen sends it', async () => {
        await service.save(
          await viaPipe({
            cusId: CUS_ID,
            cusStateName: 'Tamil Nadu',
            cusStateCode: '33',
            cusAreaId: AREA_ID,
            cusGroupId: GROUP_ID,
            cusPriceLevelId: 1,
            cusTcsApplicable: false,
          }),
        );

        expect(ledgerUpdateDto().ledIsTcsApplicable).toBe(false);
        expect(ledgerUpdateDto()).not.toHaveProperty('ledIsTdsApplicable');
      });
    });

    it('stores a cleared sort order as 0 on the ledger too (R3)', async () => {
      await service.save(updateDto({ cusSortOrder: null }));

      expect(updatedData().cusSortOrder).toBe(0);
      expect(ledgerUpdateDto().ledSortOrder).toBe(0);
    });

    it('refuses a GSTIN of another state on an update too (R5)', async () => {
      const refusal = await refusalOf(
        service.save(updateDto({ cusGstNo: '32ABCDE1234F1Z5', cusGstType: 'REGULAR' })),
      );

      expect(refusal).toMatchObject({
        status: 400,
        body: { errors: [{ field: 'cusGstNo', code: CustomerErrorCode.GSTIN_STATE_MISMATCH }] },
      });
      expect(prisma.customer.update).not.toHaveBeenCalled();
    });

    it.each([
      ['a TDS deductor', '07DELN12345A1D5'],
      ['a UIN', '0717UNO00157UN5'],
      ['an OIDAR', '9917USA29012OSQ'],
      ['a non-resident', '0717USA29012NR5'],
    ])('does not check the state of %s GSTIN (U1)', async (_label, gstin) => {
      await service.save(updateDto({ cusGstNo: gstin, cusGstType: 'REGULAR' }));

      expect(updatedData().cusGstNo).toBe(gstin);
    });

    it.each([
      ['P2002 on uq_led_name_company', { code: 'P2002', meta: { target: 'uq_led_name_company' } }],
      ['P2002 on the ledger name column', { code: 'P2002', meta: { target: ['led_name'] } }],
      [
        'a raw 23505 on the ledger name',
        {
          code: 'P2010',
          meta: {
            code: '23505',
            message: 'Key (led_company_id, lower((led_name)::text))=(x, y) already exists.',
          },
        },
      ],
    ])('answers a ledger-name race (%s) as CUSTOMER_NAME_EXISTS (R4)', async (_l, shape) => {
      ledgers.updateLedgerWithinTx.mockRejectedValue(Object.assign(new Error('unique'), shape));

      const refusal = await refusalOf(service.save(updateDto()));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ field: 'cusName', code: CustomerErrorCode.NAME_EXISTS }] },
      });
    });

    it('refuses a price level that is gone (F4)', async () => {
      prisma.itemPriceLevel.findFirst.mockResolvedValue(null);

      const refusal = await refusalOf(service.save(updateDto({ cusPriceLevelId: 0 })));

      expect(refusal).toMatchObject({
        status: 400,
        body: {
          errors: [{ field: 'cusPriceLevelId', code: CustomerErrorCode.PRICE_LEVEL_NOT_FOUND }],
        },
      });
      expect(prisma.customer.update).not.toHaveBeenCalled();
    });

    it('keeps the group of a ledger shared with a live supplier, and its active flag', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue({
        ledId: CUS_ID,
        ledName: 'Ravi Stores',
        ledGroupId: SUPPLIERS_GROUP_ID,
      });
      prisma.supplier.findFirst.mockImplementation(supplierRoleMock({ supName: 'Ravi Stores' }));
      prisma.customer.update.mockResolvedValue(customerRow({ cusIsActive: false }));

      await service.save(updateDto({ cusIsActive: false }));

      expect(prisma.supplier.findFirst).toHaveBeenCalledWith({
        where: { supId: CUS_ID, supIsDeleted: false },
        select: { supIsActive: true },
      });
      expect(ledgerUpdateDto()).toMatchObject({
        ledGroupId: SUPPLIERS_GROUP_ID,
        ledIsActive: true,
      });
    });

    describe('party sync to the supplier of the same ledger (D4)', () => {
      beforeEach(() => {
        prisma.supplier.findFirst.mockImplementation(
          supplierRoleMock({ supName: 'Ravi Stores', supPhone: '9000000000', supAddr1: 'Old St' }),
        );
      });

      it('writes the changed party details onto the supplier and audits it', async () => {
        const result = await service.save(
          updateDto({ cusPhone1: '9840000002', cusAddr1: '4 New St', cusCreditDays: 9 }),
        );

        expect(prisma.supplier.update).toHaveBeenCalledTimes(1);
        const { data } = prisma.supplier.update.mock.calls[0][0] as { data: Record<string, unknown> };
        expect(data).toMatchObject({
          supPhone: '9840000002',
          supAddr1: '4 New St',
          supGstType: 'UNREGISTERED',
          supModifiedBy: USER_ID,
        });
        expect(data).not.toHaveProperty('supCreditDays');
        expect(result.partySync).toEqual({
          otherRole: 'SUPPLIER',
          otherRoleUpdated: true,
          fields: expect.arrayContaining(['supPhone', 'supAddr1']),
        });
        expect(audit.logEntityChange).toHaveBeenCalledWith(
          expect.objectContaining({
            tableName: 'suppliers',
            screenName: 'Supplier Master',
            notes: 'Party details updated from Customer Master',
          }),
          prisma,
        );
      });

      it('does not write the supplier when no synced value changes', async () => {
        prisma.supplier.findFirst.mockImplementation(
          supplierRoleMock({
            supName: 'Ravi Stores',
            supStateName: 'Tamil Nadu',
            supStateCode: '33',
            supGstType: 'UNREGISTERED',
          }),
        );
        const result = await service.save(updateDto({ cusCreditDays: 9 }));

        expect(prisma.supplier.update).not.toHaveBeenCalled();
        expect(result.partySync).toEqual({ otherRole: 'SUPPLIER', otherRoleUpdated: false, fields: [] });
      });

      it('keeps the customer notes off a shared ledger', async () => {
        await service.save(updateDto({ cusNotes: 'Pays on Fridays' }));

        expect(ledgerUpdateDto()).not.toHaveProperty('ledRemarks');
      });

      it('refuses a rename another supplier of the company holds, as CUSTOMER_NAME_EXISTS', async () => {
        prisma.supplier.findFirst.mockImplementation(
          supplierRoleMock({ supName: 'Ravi Stores' }, { clash: true }),
        );

        const refusal = await refusalOf(service.save(updateDto({ cusName: 'Lakshmi Traders' })));

        expect(refusal).toMatchObject({
          status: 409,
          body: { errors: [{ field: 'cusName', code: CustomerErrorCode.NAME_EXISTS }] },
        });
        expect(prisma.supplier.update).not.toHaveBeenCalled();
      });

      it('refuses a company change once the party has books (Q7 = a)', async () => {
        party.companyWithBooks.mockResolvedValue({ companyId: COMPANY_ID, companyName: 'Zeta' });
        prisma.accLedgerMaster.findFirst.mockResolvedValue({
          ledId: CUS_ID,
          ledName: 'Ravi Stores',
          ledGroupId: AREA_ID,
          ledCompanyId: null,
        });

        const refusal = await refusalOf(service.save(updateDto({ cusCompanyId: COMPANY_ID })));

        expect(refusal).toMatchObject({
          status: 409,
          body: { errors: [{ field: 'cusCompanyId', code: CustomerErrorCode.COMPANY_HAS_BOOKS }] },
        });
        expect(prisma.customer.update).not.toHaveBeenCalled();
      });
    });

    it('answers partySync with no other role on a customer-only ledger', async () => {
      const result = await service.save(updateDto({ cusPhone1: '9840000002' }));

      expect(result.partySync).toEqual({ otherRole: null, otherRoleUpdated: false, fields: [] });
      expect(prisma.supplier.update).not.toHaveBeenCalled();
    });

    it('leaves a legacy customer with no linked ledger alone', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue(null);

      await service.save(updateDto());

      expect(ledgers.updateLedgerWithinTx).not.toHaveBeenCalled();
      expect(auditEntry()).toMatchObject({ action: 'update', notes: 'Customer updated' });
    });

    it('words a ledger name clash as a customer name clash', async () => {
      ledgers.updateLedgerWithinTx.mockRejectedValue(ledgerNameTaken());

      const refusal = await refusalOf(service.save(updateDto()));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ field: 'cusName', code: CustomerErrorCode.NAME_EXISTS }] },
      });
    });

    it('rethrows any other ledger failure untouched', async () => {
      const failure = new Error('connection reset');
      ledgers.updateLedgerWithinTx.mockRejectedValue(failure);

      await expect(service.save(updateDto())).rejects.toBe(failure);
    });

    it('answers a unique-index race (P2002) with a 409 DUPLICATE', async () => {
      prisma.customer.update.mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
      );

      const refusal = await refusalOf(service.save(updateDto()));

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ code: CustomerErrorCode.DUPLICATE }] },
      });
    });

    it.each([
      [
        'a blank state name',
        { cusStateName: '  ' },
        'cusStateName',
        CustomerErrorCode.STATE_NAME_REQUIRED,
      ],
      [
        'a one-letter state code',
        { cusStateCode: 'T' },
        'cusStateCode',
        CustomerErrorCode.STATE_CODE_INVALID,
      ],
      [
        'a birth date that is not a date',
        { cusBirthDate: '2020-13-45' },
        'cusBirthDate',
        CustomerErrorCode.INVALID_DATE,
      ],
    ])('refuses %s with a 400 and writes nothing', async (_label, fields, field, code) => {
      const refusal = await refusalOf(service.save(updateDto(fields)));

      expect(refusal).toMatchObject({ status: 400, body: { errors: [{ field, code }] } });
      expect(prisma.customer.update).not.toHaveBeenCalled();
      expect(ledgers.updateLedgerWithinTx).not.toHaveBeenCalled();
    });

    it.each([
      ['company', 'company', 'cusCompanyId', CustomerErrorCode.COMPANY_NOT_FOUND],
      ['area', 'areaMaster', 'cusAreaId', CustomerErrorCode.AREA_NOT_FOUND],
      ['customer group', 'custGroup', 'cusGroupId', CustomerErrorCode.GROUP_NOT_FOUND],
      ['state', 'stateCode', 'cusStateCode', CustomerErrorCode.STATE_NOT_FOUND],
    ] as const)('refuses an unknown %s and writes nothing', async (_l, model, field, code) => {
      prisma[model].findFirst.mockResolvedValue(null);

      const refusal = await refusalOf(service.save(updateDto({ cusCompanyId: COMPANY_ID })));

      expect(refusal).toMatchObject({ status: 400, body: { errors: [{ field, code }] } });
      expect(prisma.customer.update).not.toHaveBeenCalled();
      expect(ledgers.updateLedgerWithinTx).not.toHaveBeenCalled();
    });

    it('clears the company when the update sends null, without looking one up', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow({ cusCompanyId: COMPANY_ID }));

      await service.save(updateDto({ cusCompanyId: null }));

      expect(prisma.company.findFirst).not.toHaveBeenCalled();
      expect(updatedData().cusCompanyId).toBeNull();
    });

    it('never hands the collection-days list a null on an update either', async () => {
      await service.save(updateDto({ cusCollectionDays: null as unknown as number[] }));

      expect(updatedData().cusCollectionDays).toEqual([]);
    });

    it('moves the price level to the one sent', async () => {
      await service.save(updateDto({ cusPriceLevelId: 3 }));

      expect(updatedData().cusPriceLevelId).toBe(3);
    });

    it('mirrors a deactivation onto a ledger the customer alone owns', async () => {
      prisma.customer.update.mockResolvedValue(customerRow({ cusIsActive: false }));

      await service.save(updateDto({ cusIsActive: false }));

      expect(ledgerUpdateDto()).toMatchObject({ ledGroupId: AREA_ID, ledIsActive: false });
    });

    it('carries the GST type and the collection flags it was sent to the ledger', async () => {
      await service.save(
        updateDto({
          cusGstType: 'Composition',
          cusGstNo: '33ABCDE1234F1Z5',
          cusTcsApplicable: true,
          cusItcollExempted: true,
        }),
      );

      expect(ledgerUpdateDto()).toMatchObject({
        ledGstPartyRegType: 'COMPOSITION',
        ledIsTcsApplicable: false,
        ledIsTdsApplicable: false,
      });
    });

    it('audits the stored row against the saved one, under the request user', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow({ cusPhone1: '9000000000' }));
      prisma.customer.update.mockImplementation(async ({ data }: { data: Partial<Customer> }) =>
        customerRow({ cusPhone1: data.cusPhone1, cusModifiedBy: 'counter-3' }),
      );

      const { partySync: _s, cusBilledDate: _d, cusBilledCount: _n, ...payload } = await service.save(
        updateDto({ cusPhone1: '9840000002', cusModifiedBy: 'counter-3' }),
      );

      expect(auditEntry()).toMatchObject({
        action: 'update',
        tableName: 'customers',
        pk: CUS_ID,
        displayName: 'Ravi Stores',
        originalRecord: expect.objectContaining({ cusPhone1: '9000000000' }),
        modifiedRecord: payload,
        userId: USER_ID,
      });
      expect(payload.cusPhone1).toBe('9840000002');
    });
  });

  describe('cusWaOffers: agreed to get offers on WhatsApp (coupons step 4)', () => {
    const AGREED_ON = new Date('2026-12-01T05:00:00.000Z');
    const agreed = (overrides: Partial<Customer> = {}) =>
      customerRow({ cusWaOffers: true, cusWaOffersOn: AGREED_ON, cusWaOffersBy: 'x', ...overrides });
    const update = (overrides: Partial<SaveCustomerDto> = {}) =>
      service.save(createDto({ cusId: CUS_ID, ...overrides }));
    const STAMPED = { cusWaOffersOn: expect.any(Date), cusWaOffersBy: USER_ID };
    const expectNoStamp = (data: Record<string, unknown>) => {
      expect(data).not.toHaveProperty('cusWaOffersOn');
      expect(data).not.toHaveProperty('cusWaOffersBy');
    };

    it('a create with the tick stamps who and when; without it or with false, no stamp', async () => {
      const saved = await service.save(createDto({ cusWaOffers: true }));
      expect(createdData()).toMatchObject({ cusWaOffers: true, ...STAMPED });
      expect(saved.cusWaOffers).toBe(true);

      for (const dto of [createDto(), createDto({ cusWaOffers: false })]) {
        prisma.customer.create.mockClear();
        await service.save(dto);
        expectNoStamp(createdData());
      }
    });

    it('an update stamps a change both ways and records it in the history', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());
      await update({ cusWaOffers: true });
      expect(updatedData()).toMatchObject({ cusWaOffers: true, ...STAMPED });
      expect(auditEntry()).toMatchObject({
        originalRecord: { cusWaOffers: false },
        modifiedRecord: { cusWaOffers: true },
      });

      prisma.customer.update.mockClear();
      prisma.customer.findFirst.mockResolvedValue(agreed());
      await update({ cusWaOffers: false });
      expect(updatedData()).toMatchObject({ cusWaOffers: false, ...STAMPED });
    });

    it('the same value again keeps the first stamp; an old client that omits the key changes nothing', async () => {
      prisma.customer.findFirst.mockResolvedValue(agreed());
      await update({ cusWaOffers: true });
      expectNoStamp(updatedData());

      prisma.customer.update.mockClear();
      await update();
      expect(updatedData()).not.toHaveProperty('cusWaOffers');
      expectNoStamp(updatedData());
    });

    it('a customer brought back on its ledger is judged against its old row', async () => {
      prisma.accLedgerMaster.findFirst.mockResolvedValue({
        ledId: LEDGER_ID,
        ledName: 'Ravi Stores',
        ledLedgerType: 'PARTY',
      });
      prisma.customer.findUnique.mockResolvedValue(agreed({ cusId: LEDGER_ID, cusIsDeleted: true }));
      await service.save(createDto({ cusLinkLedId: LEDGER_ID, cusWaOffers: true }));
      expectNoStamp(updatedData());

      prisma.customer.update.mockClear();
      await service.save(createDto({ cusLinkLedId: LEDGER_ID, cusWaOffers: false }));
      expect(updatedData()).toMatchObject({ cusWaOffers: false, ...STAMPED });
    });
  });

  describe('getById', () => {
    it('refuses an id with no live customer', async () => {
      const refusal = await refusalOf(service.getById(CUS_ID));

      expect(refusal).toMatchObject({
        status: 404,
        body: { errors: [{ code: CustomerErrorCode.NOT_FOUND }] },
      });
    });

    it('adds the names of the company, branch, area, group and price level', async () => {
      prisma.customer.findFirst.mockResolvedValue(
        customerRow({
          cusCompanyId: COMPANY_ID,
          cusBranchId: BRANCH_ID,
          cusCreditAmtLimit: new Prisma.Decimal('5000.50'),
          cusDiscPerc: new Prisma.Decimal('2.5'),
          cusCollectionDays: [1, 4],
        }),
      );

      await expect(service.getById(CUS_ID)).resolves.toMatchObject({
        cusId: CUS_ID,
        cusCompanyName: 'Zeta',
        cusBranchName: 'Main Branch',
        cusAreaName: 'Beat 4',
        cusGroupName: 'Retail',
        cusPriceLevelName: 'MRP',
        cusCreditAmtLimit: 5000.5,
        cusDiscPerc: 2.5,
        cusCollectionDays: [1, 4],
        cusCreatedOn: STAMP.toISOString(),
      });
    });

    it('looks up no company or branch for a customer without them', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());

      await expect(service.getById(CUS_ID)).resolves.toMatchObject({
        cusCompanyName: null,
        cusBranchName: null,
      });
      expect(prisma.company.findFirst).not.toHaveBeenCalled();
      expect(prisma.branchMaster.findFirst).not.toHaveBeenCalled();
    });
  });

  describe('softDelete', () => {
    beforeEach(() => {
      // assertMenuRight: the user holds the menu-10 delete right.
      prisma.$queryRaw.mockResolvedValue([{ um_can_delete: true }]);
    });

    it('refuses a user without the menu-10 delete right (D1-6)', async () => {
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.customer.findFirst.mockResolvedValue(customerRow());

      const refusal = await refusalOf(service.softDelete(CUS_ID));

      expect(refusal).toMatchObject({
        status: 403,
        body: { errors: [{ code: 'CUSTOMER_RIGHT_DELETE' }] },
      });
      expect(prisma.customer.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a ledger with a balance, with the delete-check refusal (D1)', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());
      const refusalDetail = {
        field: 'cusId',
        code: CustomerErrorCode.HAS_BALANCE,
        message: 'balance',
        user: { title: 'Cannot delete customer', line: 'This customer still has ₹1,250.00 Dr in Zeta.', todo: 'Settle it.' },
      };
      party.deleteCheck.mockResolvedValue({ canDelete: false, refusals: [refusalDetail] });

      const refusal = await refusalOf(service.softDelete(CUS_ID));

      expect(refusal).toMatchObject({ status: 409, body: { errors: [refusalDetail] } });
      expect(prisma.customer.updateMany).not.toHaveBeenCalled();
    });

    it('asks the delete check as the role only while a live supplier keeps the ledger (Q2, 12-01)', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());
      prisma.supplier.findFirst.mockResolvedValue({ supIsActive: true });

      await expect(service.softDelete(CUS_ID)).resolves.toEqual({ cusId: CUS_ID, deleted: true });
      // The check skips the balance itself (otherRoleLive) and counts the customer's own documents.
      expect(party.deleteCheck).toHaveBeenCalledWith(prisma, {
        partyId: CUS_ID,
        role: 'CUSTOMER',
        otherRoleLive: true,
        ledgerLive: true,
        codes: {
          hasBalance: 'CUSTOMER_HAS_BALANCE',
          hasChequeInHand: 'CUSTOMER_HAS_CHEQUE_IN_HAND',
          inUse: 'CUSTOMER_IN_USE',
        },
      });
    });

    it('refuses a used customer with CUSTOMER_IN_USE even while the supplier keeps the ledger (12-01)', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());
      prisma.supplier.findFirst.mockResolvedValue({ supIsActive: true });
      const inUse = {
        field: 'cusId',
        code: CustomerErrorCode.IN_USE,
        message: 'The customer is in use: 3 sale bills',
        uses: [{ kind: 'SALE_BILL', label: 'sale bills', count: 3 }],
      };
      party.deleteCheck.mockResolvedValue({ canDelete: false, refusals: [inUse] });

      const refusal = await refusalOf(service.softDelete(CUS_ID));

      expect(refusal).toMatchObject({ status: 409, body: { errors: [inUse] } });
      expect(prisma.customer.updateMany).not.toHaveBeenCalled();
      expect(prisma.accLedgerMaster.updateMany).not.toHaveBeenCalled();
    });

    it('tells the delete check when the ledger row is already gone (legacy row)', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());
      party.lockLedger.mockResolvedValue(undefined);

      await service.softDelete(CUS_ID);

      expect(party.deleteCheck.mock.calls[0][1]).toMatchObject({ otherRoleLive: false, ledgerLive: false });
    });

    it('refuses an id with no live customer', async () => {
      const refusal = await refusalOf(service.softDelete(CUS_ID));

      expect(refusal.status).toBe(404);
      expect(prisma.customer.updateMany).not.toHaveBeenCalled();
    });

    it('refuses when the row was deleted between the read and the write', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());
      prisma.customer.updateMany.mockResolvedValue({ count: 0 });

      const refusal = await refusalOf(service.softDelete(CUS_ID));

      expect(refusal.status).toBe(404);
      expect(prisma.accLedgerMaster.updateMany).not.toHaveBeenCalled();
    });

    it('deletes the customer and the ledger it alone owns', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());

      await expect(service.softDelete(CUS_ID)).resolves.toEqual({ cusId: CUS_ID, deleted: true });
      expect(prisma.customer.updateMany).toHaveBeenCalledWith({
        where: { cusId: CUS_ID, cusIsDeleted: false },
        data: {
          cusIsDeleted: true,
          cusIsActive: false,
          cusModifiedOn: expect.any(Date),
          cusModifiedBy: USER_ID,
        },
      });
      expect(prisma.accLedgerMaster.updateMany).toHaveBeenCalledWith({
        where: { ledId: CUS_ID, ledIsDeleted: false },
        data: {
          ledIsDeleted: true,
          ledIsActive: false,
          ledModifiedOn: expect.any(Date),
          ledModifiedBy: USER_ID,
        },
      });
      expect(auditEntry()).toMatchObject({
        action: 'cancel',
        displayName: 'Ravi Stores',
        modifiedRecord: expect.objectContaining({ cusIsDeleted: true, cusIsActive: false }),
        notes: 'Customer soft deleted',
      });
    });

    it('keeps a ledger shared with a live supplier, at the supplier active flag', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow());
      prisma.supplier.findFirst.mockResolvedValue({ supIsActive: false });

      await service.softDelete(CUS_ID);

      expect(prisma.accLedgerMaster.updateMany).toHaveBeenCalledWith({
        where: { ledId: CUS_ID, ledIsDeleted: false },
        data: {
          ledIsActive: false,
          ledModifiedOn: expect.any(Date),
          ledModifiedBy: USER_ID,
        },
      });
      expect(auditEntry()).toMatchObject({
        notes: 'Customer soft deleted; its ledger stays with the supplier',
      });
    });

    it('audits a nameless customer under its id', async () => {
      prisma.customer.findFirst.mockResolvedValue(customerRow({ cusName: null }));

      await service.softDelete(CUS_ID);

      expect(auditEntry().displayName).toBe(CUS_ID);
    });
  });
  describe('masters batch 12-01', () => {
    const OTHER_ID = '019c6f6c-be87-7a11-8905-36092c46e1ff';
    const GSTIN = '33ABCDE1234F1Z5';
    /** $queryRaw: the GSTIN lookup answers `holders`, anything else []. */
    const gstinHolders = (holders: unknown[]) =>
      prisma.$queryRaw.mockImplementation((strings: TemplateStringsArray) =>
        Promise.resolve(strings.join('?').includes('purchase.suppliers s') ? holders : []),
      );
    const gstinLookups = () =>
      prisma.$queryRaw.mock.calls.filter((call: unknown[]) =>
        (call[0] as TemplateStringsArray).join('?').includes('purchase.suppliers s'),
      );

    describe('assertSaveRight (decision 4)', () => {
      it.each([
        [true, 'CUSTOMER_RIGHT_CREATE'],
        [false, 'CUSTOMER_RIGHT_EDIT'],
      ])('isCreate %s without the right is a 403 %s', async (isCreate, code) => {
        prisma.$queryRaw.mockResolvedValue([{ um_can_create: !isCreate, um_can_edit: isCreate }]);

        const refusal = await refusalOf(service.assertSaveRight(isCreate));

        expect(refusal).toMatchObject({ status: 403, body: { errors: [{ code, field: 'userId' }] } });
      });

      it('passes with the right (and no other implied)', async () => {
        prisma.$queryRaw.mockResolvedValue([{ um_can_create: true, um_can_edit: false }]);
        await expect(service.assertSaveRight(true)).resolves.toBeDefined();
        await expect(refusalOf(service.assertSaveRight(false))).resolves.toMatchObject({ status: 403 });
      });
    });

    describe('duplicate GSTIN (decision 3)', () => {
      it('refuses a create once with 409 PARTY_GSTIN_IN_USE, confirmable, naming the other party', async () => {
        gstinHolders([{ id: OTHER_ID, name: 'VK COMPUTERS', kind: 'SUPPLIER', company_id: null }]);

        const refusal = await refusalOf(
          service.save(createDto({ cusGstType: 'REGULAR', cusGstNo: GSTIN, cusCompanyId: COMPANY_ID })),
        );

        expect(refusal).toMatchObject({
          status: 409,
          body: {
            errors: [
              {
                field: 'cusGstNo',
                code: 'PARTY_GSTIN_IN_USE',
                confirmable: true,
                holders: [{ id: OTHER_ID, name: 'VK COMPUTERS', kind: 'SUPPLIER', companyId: null }],
              },
            ],
          },
        });
        expect(ledgers.createLedgerWithinTx).not.toHaveBeenCalled();
        expect(prisma.customer.create).not.toHaveBeenCalled();
        // The lookup is scoped to the company the row will have.
        expect(gstinLookups()[0]).toContain(COMPANY_ID);
      });

      it('saves when the operator confirmed (cusGstinConfirmed), without looking', async () => {
        gstinHolders([{ id: OTHER_ID, name: 'VK COMPUTERS', kind: 'SUPPLIER', company_id: null }]);

        await service.save(createDto({ cusGstType: 'REGULAR', cusGstNo: GSTIN, cusGstinConfirmed: true }));

        expect(prisma.customer.create).toHaveBeenCalled();
        expect(gstinLookups()).toHaveLength(0);
      });

      it('does not ask on an update that keeps the GSTIN and the company', async () => {
        prisma.customer.findFirst.mockResolvedValue(
          customerRow({ cusGstNo: GSTIN, cusGstType: 'REGULAR', cusCompanyId: COMPANY_ID }),
        );
        gstinHolders([{ id: OTHER_ID, name: 'VK COMPUTERS', kind: 'SUPPLIER', company_id: null }]);

        await service.save({
          ...createDto({ cusGstType: 'REGULAR', cusGstNo: GSTIN.toLowerCase() }),
          cusId: CUS_ID,
        });

        expect(gstinLookups()).toHaveLength(0);
        expect(prisma.customer.update).toHaveBeenCalled();
      });

      it('asks on an update that changes the GSTIN, leaving out the customer itself', async () => {
        prisma.customer.findFirst.mockResolvedValue(customerRow({ cusCompanyId: COMPANY_ID }));
        gstinHolders([{ id: OTHER_ID, name: 'Ganesh', kind: 'LEDGER', company_id: COMPANY_ID }]);

        const refusal = await refusalOf(
          service.save({ ...createDto({ cusGstType: 'REGULAR', cusGstNo: GSTIN }), cusId: CUS_ID }),
        );

        expect(refusal).toMatchObject({ status: 409, body: { errors: [{ code: 'PARTY_GSTIN_IN_USE' }] } });
        expect(gstinLookups()[0]).toContain(CUS_ID);
        expect(prisma.customer.update).not.toHaveBeenCalled();
      });
    });
  });

  describe('the name offer (Customer Import plan rev 3, P1-N, §4.5 / §5.5)', () => {
    const HOLDER_ID = '019c6f6c-be87-7a11-8905-36092c46e1a1';
    const OTHER_AREA_ID = '019c6f6c-be87-7a11-8905-36092c46e1a2';
    const isNameLookup = (strings: TemplateStringsArray) =>
      strings.join('?').includes('regexp_replace(l.led_name');
    /** One row of the name lookup (loadNameHolders). */
    const holderRow = (overrides: Record<string, unknown> = {}) => ({
      id: HOLDER_ID,
      name: 'Ravi Stores',
      company_id: null,
      ledger_type: 'PARTY',
      is_customer: true,
      is_supplier: false,
      area_id: OTHER_AREA_ID,
      area_name: 'MUSIRI',
      phone: '+91 98430 11223',
      created_on: STAMP,
      ...overrides,
    });
    /** $queryRaw: the name lookup answers `rows`, anything else []. */
    const nameHolders = (rows: unknown[] | Error) =>
      prisma.$queryRaw.mockImplementation((strings: TemplateStringsArray) =>
        isNameLookup(strings)
          ? rows instanceof Error
            ? Promise.reject(rows)
            : Promise.resolve(rows)
          : Promise.resolve([]),
      );
    const nameLookups = () =>
      prisma.$queryRaw.mock.calls.filter((call: unknown[]) =>
        isNameLookup(call[0] as TemplateStringsArray),
      );
    const firstError = (refusal: { body: unknown }) =>
      (refusal.body as { errors: Record<string, unknown>[] }).errors[0];

    describe('a NEW customer (/customers/create with no cusId)', () => {
      beforeEach(() => {
        ledgers.createLedgerWithinTx.mockRejectedValue(ledgerNameTaken());
        // Beat 4 is the area the new customer is in (the areaMaster mock).
      });

      it('G1: answers 409 CUSTOMER_NAME_EXISTS with the holder, two usable suggestions and offer "yes"', async () => {
        nameHolders([holderRow()]);

        const refusal = await refusalOf(service.save(createDto({ cusPhone1: '95000 11122' })));

        expect(refusal.status).toBe(409);
        expect(firstError(refusal)).toEqual({
          field: 'cusName',
          code: CustomerErrorCode.NAME_EXISTS,
          message: 'Duplicate customer name is not allowed for this company',
          offer: 'yes',
          params: { holderWord: 'customer', holder: 'Ravi Stores' },
          holder: {
            id: HOLDER_ID,
            name: 'Ravi Stores',
            kind: 'CUSTOMER',
            areaName: 'MUSIRI',
            mobile: '9843011223',
          },
          suggestions: [
            {
              kind: 'AREA',
              name: 'Ravi Stores (Beat 4)',
              free: true,
              usable: true,
              reason: null,
              reasonText: null,
            },
            {
              kind: 'MOBILE',
              name: 'Ravi Stores (9500011122)',
              free: true,
              usable: true,
              reason: null,
              reasonText: null,
            },
          ],
          looksSame: [],
        });
        expect(prisma.customer.create).not.toHaveBeenCalled();
        // One lookup for the name and both suggestions, in the customer's reach.
        expect(nameLookups()).toHaveLength(1);
        expect(nameLookups()[0]).toContainEqual([
          'ravi stores',
          'ravi stores (beat 4)',
          'ravi stores (9500011122)',
        ]);
      });

      it('reads the holders in the company the customer is saved in', async () => {
        nameHolders([holderRow({ company_id: COMPANY_ID })]);

        await refusalOf(service.save(createDto({ cusCompanyId: COMPANY_ID })));

        expect(nameLookups()[0]).toContain(COMPANY_ID);
      });

      it('gives the same offer on the race (P2002 on uq_led_name_*)', async () => {
        ledgers.createLedgerWithinTx.mockRejectedValue(
          Object.assign(new Error('unique'), { code: 'P2002', meta: { target: 'uq_led_name_company' } }),
        );
        nameHolders([holderRow()]);

        const refusal = await refusalOf(service.save(createDto({ cusPhone1: '9500011122' })));

        expect(refusal.status).toBe(409);
        expect(firstError(refusal)).toMatchObject({
          code: CustomerErrorCode.NAME_EXISTS,
          offer: 'yes',
          holder: { id: HOLDER_ID, kind: 'CUSTOMER' },
        });
      });

      it('G3: the holder in the same area → a looksSame AREA line, the AREA name still usable', async () => {
        nameHolders([holderRow({ area_id: AREA_ID, area_name: 'Beat 4' })]);

        const refusal = await refusalOf(service.save(createDto({ cusPhone1: '9500011122' })));

        expect(firstError(refusal)).toMatchObject({
          offer: 'yes',
          suggestions: [{ kind: 'AREA', name: 'Ravi Stores (Beat 4)', usable: true }, { kind: 'MOBILE' }],
          looksSame: [{ by: 'AREA', value: 'Beat 4', code: 'PARTY_NAME_OFFER_SAME_AREA' }],
        });
      });

      it('G4: the holder with the same mobile → a looksSame MOBILE line, both still usable', async () => {
        nameHolders([holderRow()]);

        const refusal = await refusalOf(service.save(createDto({ cusPhone1: '098430 11223' })));

        const detail = firstError(refusal);
        expect(detail.looksSame).toEqual([
          expect.objectContaining({ by: 'MOBILE', value: '9843011223', code: 'PARTY_NAME_OFFER_SAME_MOBILE' }),
        ]);
        expect((detail.suggestions as { usable: boolean }[]).map((s) => s.usable)).toEqual([true, true]);
      });

      it('G5: a mobile of fewer than 10 digits → MOBILE is NO_MOBILE', async () => {
        nameHolders([holderRow()]);

        const refusal = await refusalOf(service.save(createDto({ cusPhone1: '12345' })));

        expect(firstError(refusal)).toMatchObject({
          offer: 'yes',
          suggestions: [
            { kind: 'AREA', usable: true },
            { kind: 'MOBILE', name: null, usable: false, reason: 'PARTY_NAME_OFFER_NO_MOBILE' },
          ],
        });
      });

      it('G6: both suggestions already taken → both TAKEN and offer "no"', async () => {
        nameHolders([
          holderRow(),
          holderRow({ id: 'a', name: 'RAVI STORES (BEAT 4)', is_customer: false, ledger_type: 'EXPENSE' }),
          holderRow({ id: 'b', name: 'Ravi Stores (9500011122)', is_customer: false, is_supplier: true }),
        ]);

        const refusal = await refusalOf(service.save(createDto({ cusPhone1: '9500011122' })));

        expect(firstError(refusal)).toMatchObject({
          offer: 'no',
          suggestions: [
            { kind: 'AREA', free: false, usable: false, reason: 'PARTY_NAME_OFFER_TAKEN' },
            { kind: 'MOBILE', free: false, usable: false, reason: 'PARTY_NAME_OFFER_TAKEN' },
          ],
        });
      });

      it.each([
        ['a supplier', { is_customer: false, is_supplier: true }, 'SUPPLIER', 'supplier'],
        ['a party account', { is_customer: false, ledger_type: 'PARTY' }, 'PARTY', 'account'],
        ['another account', { is_customer: false, ledger_type: 'EXPENSE' }, 'LEDGER', 'account'],
      ])('G8 / G9: %s holds the name → its kind, suggestions as usual, no looksSame', async (_l, row, kind, word) => {
        nameHolders([holderRow({ ...row, area_id: null, area_name: null, phone: null })]);

        const refusal = await refusalOf(service.save(createDto({ cusPhone1: '9843011223' })));

        expect(firstError(refusal)).toMatchObject({
          offer: 'yes',
          params: { holderWord: word, holder: 'Ravi Stores' },
          holder: { id: HOLDER_ID, name: 'Ravi Stores', kind },
          looksSame: [],
        });
        expect(firstError(refusal).holder).not.toHaveProperty('areaName');
      });

      it('still refuses, plainly (offer "no", no suggestions), when the offer cannot be built', async () => {
        nameHolders(new Error('connection reset'));

        const refusal = await refusalOf(service.save(createDto()));

        expect(refusal.status).toBe(409);
        expect(firstError(refusal)).toEqual({
          ...{ field: 'cusName', code: CustomerErrorCode.NAME_EXISTS },
          message: 'Duplicate customer name is not allowed for this company',
          offer: 'no',
          params: { holderWord: 'account', holder: 'Ravi Stores' },
          holder: null,
          suggestions: [],
          looksSame: [],
        });
      });

      it('G12: a link create (cusLinkLedId) never meets the name check, so no lookup', async () => {
        ledgers.createLedgerWithinTx.mockReset();
        prisma.accLedgerMaster.findFirst.mockResolvedValue(ledgerRow());

        await service.save(
          createDto({
            cusLinkLedId: LEDGER_ID,
            cusName: undefined,
            cusStateName: '',
            cusStateCode: '',
            cusGstType: 'REGULAR',
          }),
        );

        expect(nameLookups()).toHaveLength(0);
        expect(prisma.customer.create).toHaveBeenCalled();
      });
    });

    describe('a rename (cusId given): no offer (decision 49)', () => {
      const updateDto = (overrides: Partial<SaveCustomerDto> = {}) =>
        createDto({ cusId: CUS_ID, cusName: 'Lakshmi Traders', ...overrides });

      beforeEach(() => {
        prisma.customer.findFirst.mockResolvedValue(customerRow());
        prisma.accLedgerMaster.findFirst.mockResolvedValue({
          ledId: CUS_ID,
          ledName: 'Ravi Stores',
          ledGroupId: AREA_ID,
          ledCompanyId: COMPANY_ID,
        });
      });

      it('G10: answers 409 with the holder and offer "no", no suggestions, no looksSame', async () => {
        ledgers.updateLedgerWithinTx.mockRejectedValue(ledgerNameTaken());
        nameHolders([holderRow({ name: 'Lakshmi Traders', company_id: COMPANY_ID })]);

        const refusal = await refusalOf(service.save(updateDto({ cusPhone1: '9843011223' })));

        expect(refusal.status).toBe(409);
        expect(firstError(refusal)).toEqual({
          field: 'cusName',
          code: CustomerErrorCode.NAME_EXISTS,
          message: 'Duplicate customer name is not allowed for this company',
          offer: 'no',
          params: { holderWord: 'customer', holder: 'Lakshmi Traders' },
          holder: {
            id: HOLDER_ID,
            name: 'Lakshmi Traders',
            kind: 'CUSTOMER',
            areaName: 'MUSIRI',
            mobile: '9843011223',
          },
        });
        // Only the name, in the ledger's company, leaving out the customer itself.
        const lookup = nameLookups()[0];
        expect(lookup).toContainEqual(['lakshmi traders']);
        expect(lookup).toContain(COMPANY_ID);
        expect(lookup).toContain(CUS_ID);
      });

      it('gives the same on the rename race (P2002)', async () => {
        ledgers.updateLedgerWithinTx.mockRejectedValue(
          Object.assign(new Error('unique'), { code: 'P2002', meta: { target: 'uq_led_name_company' } }),
        );
        nameHolders([holderRow({ name: 'Lakshmi Traders', is_customer: false, is_supplier: true })]);

        const refusal = await refusalOf(service.save(updateDto()));

        expect(firstError(refusal)).toMatchObject({
          offer: 'no',
          params: { holderWord: 'supplier', holder: 'Lakshmi Traders' },
          holder: { kind: 'SUPPLIER' },
        });
        expect(firstError(refusal)).not.toHaveProperty('suggestions');
        expect(firstError(refusal)).not.toHaveProperty('looksSame');
      });

      it('names the other supplier on the shared-supplier name check, with no lookup', async () => {
        prisma.supplier.findFirst.mockImplementation(
          async (args: { where?: Record<string, unknown>; select?: Record<string, unknown> }) => {
            if (args.select?.supIsActive) return { supIsActive: true };
            if (args.where?.supName) return { supId: HOLDER_ID, supName: 'Lakshmi Traders' };
            if (args.select?.supGstType) return null;
            return { supId: CUS_ID, supCompanyId: null, supIsActive: true, supName: 'Ravi Stores' };
          },
        );

        const refusal = await refusalOf(service.save(updateDto()));

        expect(firstError(refusal)).toMatchObject({
          code: CustomerErrorCode.NAME_EXISTS,
          message: 'Another supplier of this company has this name; the shared supplier would clash',
          offer: 'no',
          params: { holderWord: 'supplier', holder: 'Lakshmi Traders' },
          holder: { id: HOLDER_ID, name: 'Lakshmi Traders', kind: 'SUPPLIER' },
        });
        expect(nameLookups()).toHaveLength(0);
      });

      it('falls back to "account" and the name sent when the holder cannot be read', async () => {
        ledgers.updateLedgerWithinTx.mockRejectedValue(ledgerNameTaken());
        nameHolders(new Error('connection reset'));

        const refusal = await refusalOf(service.save(updateDto()));

        expect(firstError(refusal)).toMatchObject({
          offer: 'no',
          params: { holderWord: 'account', holder: 'Lakshmi Traders' },
          holder: null,
        });
      });
    });
  });
});
