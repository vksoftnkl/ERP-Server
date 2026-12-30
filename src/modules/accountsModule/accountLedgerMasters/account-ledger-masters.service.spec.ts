import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { createHouseValidationPipe } from '../../../common/validation/house-validation';
import { AccountLedgerMastersService } from './account-ledger-masters.service';
import { SaveAccountLedgerMasterDto } from './dto/save-account-ledger-master.dto';

/**
 * Masters batch 12-01 — the ledger route's guards: the Ledgers (menu 53) create / edit rights,
 * an owned ledger changed only from its master, the delete refused while anything uses the
 * ledger, Is SEZ worded before the DB CHECK, the duplicate-GSTIN warning, and a null company
 * that now moves the ledger to shared (LED-H05).
 */
const LED_ID = '019c6f6c-be87-7a11-8905-36092c46a101';
const GROUP_ID = '019c6f6c-be87-7a11-8905-36092c46a102';
const COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46a103';
const OTHER_ID = '019c6f6c-be87-7a11-8905-36092c46a1ff';
const USER_ID = '019c6f6c-be87-7a11-8905-36092c46a108';
const GSTIN = '33ABCDE1234F1Z5';

const viaPipe = (body: object): Promise<SaveAccountLedgerMasterDto> =>
  createHouseValidationPipe().transform(body, {
    type: 'body',
    metatype: SaveAccountLedgerMasterDto,
  }) as Promise<SaveAccountLedgerMasterDto>;

const ledgerRow = (overrides: Record<string, unknown> = {}) => ({
  ledId: LED_ID,
  ledCompanyId: COMPANY_ID,
  ledBranchId: null,
  ledGroupId: GROUP_ID,
  ledName: 'ZT Bank Charges',
  ledGstPartyRegType: null,
  ledGstinNo: null,
  ledIsSez: false,
  ledObAmount: 0,
  ledTotalDr: 0,
  ledTotalCr: 0,
  ledTotalBalance: 0,
  ledInterestRate: null,
  ledRoundingLimit: null,
  ledTallyMasterId: null,
  ledTallyAlterId: null,
  ledObAsOn: null,
  ledSyncDate: null,
  ledIsDeleted: false,
  ledIsActive: true,
  ledCreatedOn: new Date('2026-12-01T05:00:00Z'),
  ledModifiedOn: new Date('2026-12-01T05:00:00Z'),
  company: null,
  branches: null,
  accGroupMaster: { accGroupName: 'Indirect Expenses', accLedgerProfile: null },
  taxRate: null,
  bankAccounts: [],
  ...overrides,
});

type Owners = Partial<Record<'customer' | 'supplier' | 'saleAgent' | 'employeeMaster' | 'purAgent' | 'transporterMaster', unknown>>;

/** The status and body a call was refused with. */
async function refusalOf(promise: Promise<unknown>): Promise<{ status: number; body: { errors: Record<string, unknown>[] } }> {
  const error = await promise.then(
    () => {
      throw new Error('expected the call to be refused');
    },
    (caught: unknown) => caught,
  );
  if (!(error instanceof HttpException)) throw error;
  return { status: error.getStatus(), body: error.getResponse() as { errors: Record<string, unknown>[] } };
}

describe('AccountLedgerMastersService — masters batch 12-01', () => {
  let rights: Record<string, boolean>;
  let uses: { kind: string; n: number }[];
  let holders: unknown[];
  let stored: ReturnType<typeof ledgerRow> | null;
  let owners: Owners;
  /** Employees with this ledger as their commission ledger. */
  let salesmen: { empName: string }[];
  let prisma: Record<string, unknown> & {
    $queryRaw: jest.Mock;
    accLedgerMaster: { findFirst: jest.Mock; create: jest.Mock; update: jest.Mock; updateMany: jest.Mock };
  };
  let service: AccountLedgerMastersService;

  const sqlOf = (strings: TemplateStringsArray, values: unknown[]) => Prisma.sql(strings, ...values).sql;

  beforeEach(() => {
    rights = { um_can_create: true, um_can_edit: true, um_can_delete: true };
    uses = [];
    holders = [];
    stored = ledgerRow();
    owners = {};
    salesmen = [];
    const ownerMock = (key: keyof Owners) => ({ findFirst: jest.fn(() => Promise.resolve(owners[key] ?? null)) });
    prisma = {
      $queryRaw: jest.fn((strings: TemplateStringsArray, ...values: unknown[]) => {
        const sql = sqlOf(strings, values);
        if (sql.includes('public.user_menus')) return Promise.resolve([rights]);
        if (sql.includes('WITH p AS')) return Promise.resolve(uses);
        if (sql.includes('purchase.suppliers s')) return Promise.resolve(holders);
        return Promise.resolve([]);
      }),
      accLedgerMaster: {
        findFirst: jest.fn(({ where }: { where: Record<string, unknown> }) =>
          Promise.resolve(where.ledName ? null : where.ledId === LED_ID ? stored : null),
        ),
        create: jest.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve(
            ledgerRow({ ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)), ledId: OTHER_ID }),
          ),
        ),
        update: jest.fn(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve(ledgerRow({ ...stored, ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) })),
        ),
        updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
      },
      accGroupMaster: { findFirst: jest.fn(() => Promise.resolve({ accGroupId: GROUP_ID })) },
      accLedgerBankAccount: { findMany: jest.fn(() => Promise.resolve([])) },
      customer: ownerMock('customer'),
      supplier: ownerMock('supplier'),
      saleAgent: ownerMock('saleAgent'),
      employeeMaster: { ...ownerMock('employeeMaster'), findMany: jest.fn(() => Promise.resolve(salesmen)) },
      purAgent: ownerMock('purAgent'),
      transporterMaster: ownerMock('transporterMaster'),
    };
    (prisma as Record<string, unknown>).$transaction = jest.fn((cb: (tx: unknown) => unknown) => cb(prisma));
    service = new AccountLedgerMastersService(
      prisma as unknown as PrismaService,
      { logEntityChange: jest.fn(() => Promise.resolve()) } as never,
      { getUserId: () => USER_ID } as never,
    );
  });

  const body = (overrides: Record<string, unknown> = {}) => ({
    ledGroupId: GROUP_ID,
    ledName: 'ZT Bank Charges',
    ...overrides,
  });

  describe('rights (decision 4)', () => {
    it('a create needs the menu-53 create right: 403 LEDGER_RIGHT_CREATE', async () => {
      rights = { um_can_create: false, um_can_edit: true };

      const refusal = await refusalOf(service.save(await viaPipe(body())));

      expect(refusal).toMatchObject({ status: 403, body: { errors: [{ code: 'LEDGER_RIGHT_CREATE' }] } });
      expect(prisma.accLedgerMaster.create).not.toHaveBeenCalled();
    });

    it('an update needs the edit right: 403 LEDGER_RIGHT_EDIT (create does not imply it)', async () => {
      rights = { um_can_create: true, um_can_edit: false };

      const refusal = await refusalOf(service.save(await viaPipe(body({ ledId: LED_ID }))));

      expect(refusal).toMatchObject({ status: 403, body: { errors: [{ code: 'LEDGER_RIGHT_EDIT' }] } });
      expect(prisma.accLedgerMaster.update).not.toHaveBeenCalled();
    });

    it('a batch with creates and updates needs both', async () => {
      rights = { um_can_create: true, um_can_edit: false };

      const refusal = await refusalOf(
        service.saveMany([await viaPipe(body()), await viaPipe(body({ ledId: LED_ID }))]),
      );

      expect(refusal.body.errors[0].code).toBe('LEDGER_RIGHT_EDIT');
    });
  });

  describe('an owned ledger is changed in its master (decision 2)', () => {
    it.each([
      ['employeeMaster', { empName: 'Suresh Krishna' }, 'employee "Suresh Krishna"', 'Employee'],
      ['purAgent', { pagName: 'ZT Agent' }, 'purchase agent "ZT Agent"', 'Purchase Agent'],
      ['transporterMaster', { trnName: 'KPN Parcel' }, 'transporter "KPN Parcel"', 'Transporter'],
      ['supplier', { supName: 'KL ELECTRICS' }, 'supplier "KL ELECTRICS"', 'Supplier'],
    ])('refuses a save through the ledger route of a %s ledger: 403 LEDGER_OWNED_BY_MASTER', async (key, row, words, master) => {
      owners = { [key]: row };

      const refusal = await refusalOf(service.save(await viaPipe(body({ ledId: LED_ID, ledRemarks: 'x' }))));

      expect(refusal.status).toBe(403);
      expect(refusal.body.errors[0]).toMatchObject({
        field: 'ledId',
        code: 'LEDGER_OWNED_BY_MASTER',
        owners: [expect.objectContaining({ master })],
      });
      expect(refusal.body.errors[0].message).toContain(words);
      expect(prisma.accLedgerMaster.update).not.toHaveBeenCalled();
    });

    it('the master itself still writes it (updateLedgerWithinTx has no owner guard)', async () => {
      owners = { employeeMaster: { empName: 'Suresh Krishna' } };

      await service.updateLedgerWithinTx(await viaPipe(body({ ledId: LED_ID })), prisma as never);

      expect(prisma.accLedgerMaster.update).toHaveBeenCalled();
    });

    it('the single get names the owners, so the card opens read-only', async () => {
      owners = { purAgent: { pagName: 'ZT Agent' } };

      const payload = await service.get({ ledId: LED_ID });

      expect(payload.ledOwners).toEqual([{ role: 'purchase agent', name: 'ZT Agent', master: 'Purchase Agent' }]);
    });
  });

  describe('delete right (user 12-01, point 4)', () => {
    it('a delete needs the menu-53 delete right: 403 LEDGER_RIGHT_DELETE, nothing read or written', async () => {
      rights = { um_can_create: true, um_can_edit: true, um_can_delete: false };

      const refusal = await refusalOf(service.softDelete(LED_ID));

      expect(refusal).toMatchObject({
        status: 403,
        body: { errors: [{ code: 'LEDGER_RIGHT_DELETE', field: 'userId' }] },
      });
      expect(refusal.body.errors[0].message).toContain('may not delete ledgers');
      expect(prisma.accLedgerMaster.findFirst).not.toHaveBeenCalled();
      expect(prisma.accLedgerMaster.updateMany).not.toHaveBeenCalled();
    });

    it('create and edit do not imply delete', async () => {
      rights = { um_can_create: true, um_can_edit: true };

      await expect(refusalOf(service.softDelete(LED_ID))).resolves.toMatchObject({ status: 403 });
    });
  });

  describe('delete guard (decision 1)', () => {
    it('refuses a purchase agent\'s ledger like any owned one (LED-I07): 400 LEDGER_OWNED_BY_MASTER', async () => {
      owners = { purAgent: { pagName: 'ZT Agent' } };

      const refusal = await refusalOf(service.softDelete(LED_ID));

      expect(refusal).toMatchObject({ status: 400, body: { errors: [{ code: 'LEDGER_OWNED_BY_MASTER' }] } });
      expect(prisma.accLedgerMaster.updateMany).not.toHaveBeenCalled();
    });

    it('refuses a used ledger: 409 LEDGER_IN_USE naming the counts (LED-I08 / I09)', async () => {
      uses = [
        { kind: 'VOUCHER', n: 5 },
        { kind: 'LEDGER_MAP', n: 1 },
      ];

      const refusal = await refusalOf(service.softDelete(LED_ID));

      expect(refusal.status).toBe(409);
      expect(refusal.body.errors[0]).toMatchObject({
        field: 'ledId',
        code: 'LEDGER_IN_USE',
        uses: [
          { kind: 'VOUCHER', label: 'vouchers', count: 5 },
          { kind: 'LEDGER_MAP', label: 'ledger mapping', count: 1 },
        ],
      });
      expect(refusal.body.errors[0].message).toContain('5 vouchers, 1 ledger mapping');
      expect(prisma.accLedgerMaster.updateMany).not.toHaveBeenCalled();
    });

    it('refuses the commission ledger of an employee card, in the words for it', async () => {
      salesmen = [{ empName: 'ZT-ARUN' }, { empName: 'ZT-BALA' }];

      const refusal = await refusalOf(service.softDelete(LED_ID));

      expect(refusal.status).toBe(400);
      expect(refusal.body.errors).toEqual([
        expect.objectContaining({
          field: 'ledId',
          code: 'LEDGER_OWNED_BY_MASTER',
          use: 'COMMISSION',
          params: { name: 'ZT-ARUN and ZT-BALA' },
        }),
      ]);
      expect(prisma.accLedgerMaster.updateMany).not.toHaveBeenCalled();
    });

    it('but it stays open for changes on the ledger screen, unlike a ledger a master owns', async () => {
      salesmen = [{ empName: 'ZT-ARUN' }];

      await expect(service.get({ ledId: LED_ID } as never)).resolves.toMatchObject({ ledOwners: [] });
      await service.save(await viaPipe(body({ ledId: LED_ID, ledIsBillByBill: true })));
      expect(prisma.accLedgerMaster.update).toHaveBeenCalled();
    });

    it('deletes an unused ledger', async () => {
      await expect(service.softDelete(LED_ID)).resolves.toEqual({ ledId: LED_ID, deleted: true });
      expect(prisma.accLedgerMaster.updateMany).toHaveBeenCalled();
    });
  });

  describe('Is SEZ (LED-E07)', () => {
    it.each([
      ['UNREGISTERED', GSTIN],
      ['COMPOSITION', GSTIN],
      ['REGULAR', null],
    ])('refuses Is SEZ on %s / GSTIN %s with 422 LEDGER_SEZ_NEEDS_REGULAR', async (regType, gstin) => {
      const refusal = await refusalOf(
        service.save(await viaPipe(body({ ledIsSez: true, ledGstPartyRegType: regType, ledGstinNo: gstin }))),
      );

      expect(refusal).toMatchObject({
        status: 422,
        body: { errors: [{ field: 'ledIsSez', code: 'LEDGER_SEZ_NEEDS_REGULAR' }] },
      });
      expect(prisma.accLedgerMaster.create).not.toHaveBeenCalled();
    });

    it('accepts Is SEZ on a Regular ledger with a GSTIN', async () => {
      await service.save(await viaPipe(body({ ledIsSez: true, ledGstPartyRegType: 'REGULAR', ledGstinNo: GSTIN })));
      expect(prisma.accLedgerMaster.create).toHaveBeenCalled();
    });

    it('checks the values the row will hold: ticking Is SEZ on a stored Unregistered ledger is refused', async () => {
      stored = ledgerRow({ ledGstPartyRegType: 'UNREGISTERED' });

      const refusal = await refusalOf(service.save(await viaPipe(body({ ledId: LED_ID, ledIsSez: true }))));

      expect(refusal.status).toBe(422);
    });
  });

  describe('duplicate GSTIN (decision 3, LED-E05)', () => {
    it('warns a create once: 409 PARTY_GSTIN_IN_USE, confirmable', async () => {
      holders = [{ id: OTHER_ID, name: 'VAPI BATTERY', kind: 'LEDGER', company_id: null }];

      const refusal = await refusalOf(
        service.save(await viaPipe(body({ ledGstPartyRegType: 'REGULAR', ledGstinNo: GSTIN }))),
      );

      expect(refusal).toMatchObject({
        status: 409,
        body: { errors: [{ field: 'ledGstinNo', code: 'PARTY_GSTIN_IN_USE', confirmable: true }] },
      });
      expect(prisma.accLedgerMaster.create).not.toHaveBeenCalled();
    });

    it('saves with ledGstinConfirmed', async () => {
      holders = [{ id: OTHER_ID, name: 'VAPI BATTERY', kind: 'LEDGER', company_id: null }];

      await service.save(
        await viaPipe(body({ ledGstPartyRegType: 'REGULAR', ledGstinNo: GSTIN, ledGstinConfirmed: true })),
      );

      expect(prisma.accLedgerMaster.create).toHaveBeenCalled();
    });

    it('does not ask an update that keeps the GSTIN', async () => {
      stored = ledgerRow({ ledGstPartyRegType: 'REGULAR', ledGstinNo: GSTIN });
      holders = [{ id: OTHER_ID, name: 'VAPI BATTERY', kind: 'LEDGER', company_id: null }];

      await service.save(await viaPipe(body({ ledId: LED_ID, ledGstinNo: GSTIN, ledRemarks: 'x' })));

      expect(prisma.accLedgerMaster.update).toHaveBeenCalled();
    });
  });

  describe('LED-H05: clearing the company makes the ledger shared', () => {
    it('keeps an explicit null through the house pipe and writes it', async () => {
      const dto = await viaPipe(body({ ledId: LED_ID, ledCompanyId: null }));
      expect(dto.ledCompanyId).toBeNull();

      await service.save(dto);

      expect(prisma.accLedgerMaster.update.mock.calls[0][0].data.ledCompanyId).toBeNull();
    });

    it('reads "" as null too, and a left-out company keeps the stored one', async () => {
      expect((await viaPipe(body({ ledCompanyId: '' }))).ledCompanyId).toBeNull();

      await service.save(await viaPipe(body({ ledId: LED_ID })));

      expect(prisma.accLedgerMaster.update.mock.calls[0][0].data.ledCompanyId).toBeUndefined();
    });
  });
});
