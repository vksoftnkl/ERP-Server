import { HttpException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { setErrorWording } from '../../../common/error-wording/error-wording';
import * as booksHelper from '../../accountsModule/vouchers/voucher-books.helper';
import * as billHelper from '../../accountsModule/vouchers/voucher-billwise.helper';
import { SalesmanCommissionAccountsService } from './salesman-commission.accounts.service';
import * as accountsSql from './salesman-commission.accounts.sql';
import type { MonthEntry } from './salesman-commission.accounts.sql';

/** The order of the refusals and what is written, the queries left out. The queries run in the live suite. */
jest.mock('./salesman-commission.accounts.sql', () => ({
  ...jest.requireActual('./salesman-commission.accounts.sql'),
  branchesWithOwnMapping: jest.fn(async () => new Set()),
  carriedInto: jest.fn(),
  closeBill: jest.fn(),
  commissionVoucherType: jest.fn(async () => 50),
  creditLegId: jest.fn(async () => 'leg'),
  entryYears: jest.fn(async () => ['2026-2027']),
  groupKinds: jest.fn(),
  lockBill: jest.fn(),
  markCancelledBy: jest.fn(),
  monthEntries: jest.fn(),
  openBillYears: jest.fn(),
  settlements: jest.fn(),
  yearsBetween: jest.fn(async () => ['2026-2027']),
}));
jest.mock('./salesman-commission.sql', () => ({
  ...jest.requireActual('./salesman-commission.sql'),
  approvals: jest.fn(async () => mockApprovals),
}));
jest.mock('./salesman-commission.months', () => ({
  ...jest.requireActual('./salesman-commission.months'),
  approvedMonths: jest.fn((all: { month: string }[]) => ({
    byMonth: new Map(all.slice(0, 1).map((a) => [a.month, a])),
  })),
}));
jest.mock('../../accountsModule/ledgerRole/ledger-map.helper', () => ({
  resolveRoleLedgers: jest.fn(async () => new Map(mockMapped.map((m) => [m.role, m]))),
}));
jest.mock('../../accountsModule/vouchers/voucher-facts', () => ({
  loadLedgerFacts: jest.fn(
    async (_db: unknown, _company: string, ids: string[]) =>
      new Map(mockLedgers.filter((l) => ids.includes(l.ledId)).map((l) => [l.ledId, l])),
  ),
}));
jest.mock('../../accountsModule/vouchers/voucher-billwise.helper');
jest.mock('../../accountsModule/vouchers/voucher-books.helper', () => ({
  assertVoucherBooksReconcile: jest.fn(async () => undefined),
}));
jest.mock('../../accountsModule/receipt/receipt.guards');
jest.mock('../../purchase/common/purchase-unknown-supplier', () => ({
  unknownSupplierLedgers: jest.fn(async () => new Set(['placeholder'])),
}));
jest.mock('../../../common/txn-status-log/txn-status-log.helper', () => ({
  ...jest.requireActual('../../../common/txn-status-log/txn-status-log.helper'),
  appendTxnStatusLog: jest.fn(),
}));

let mockApprovals: { monthId: string; branchId: string; month: string; accYear: string }[];
let mockMapped: { role: string; ledgerId: string }[];
let mockLedgers: ReturnType<typeof ledger>[];

const dec = (v: string | number) => new Prisma.Decimal(v);
const MONTH = '2026-11-01';
const END = '2026-11-30';
const CAPITAL = '019eee86-f34b-7adf-8432-7f089663ac61';
const LOANS = '019eee86-f34b-7d12-8a08-d26d00327afe';
const ledger = (ledId: string, group: string, o: object = {}) => ({
  ledId,
  name: `ZT-${ledId}`,
  groupPath: [group],
  isActive: true,
  isDeleted: false,
  isBillByBill: true,
  ...o,
});
const entry = (key: string, payable: string, o: Partial<MonthEntry> = {}) =>
  ({
    cmeId: key.toLowerCase(),
    monthId: 'M1',
    empId: `emp-${key}`,
    name: `ZT-${key}`,
    empCode: key,
    branchId: 'MAIN',
    payable: dec(payable),
    cardLedgerId: `led-${key}`,
    tdsChoice: 'NONE',
    voucherId: null,
    accYear: null,
    owed: null,
    paid: null,
    balance: null,
    postedOn: null,
    ...o,
  }) as MonthEntry;
/** His row in the approval that does not count. */
const otherOf = (key: string, payable: string) =>
  entry(key, payable, { cmeId: `${key.toLowerCase()}2`, monthId: 'M2' });
const inAccounts = (e: MonthEntry): MonthEntry => ({
  ...e,
  voucherId: `v-${e.cmeId}`,
  accYear: '2026-2027',
  voucherNo: 'com00001',
  voucherDate: END,
  voucherBranchId: 'MAIN',
  partyLedgerId: e.cardLedgerId,
  billId: `bill-${e.cmeId}`,
  owed: e.payable,
  paid: dec(0),
  balance: e.payable,
});

describe('SalesmanCommissionAccountsService', () => {
  const sql = jest.mocked(accountsSql);
  const raiseBill = jest.mocked(billHelper.raiseBill);
  let entries: MonthEntry[];
  let rights: { create: boolean; cancel: boolean };
  let approverRefusal: { code: string; reason: string } | null;
  let dateRefusals: { field: string; code: string; message: string; warning?: boolean }[];
  const steps: string[] = [];
  const posting = {
    postLegs: jest.fn(async (_db: unknown, v: { header: { srcDocId: string } }) => {
      entries = entries.map((e) => (e.cmeId === v.header.srcDocId ? inAccounts(e) : e));
      return { voucherId: `v-${v.header.srcDocId}`, voucherRefno: 'com00001', voucherLastNo: 1 };
    }),
    reverseLegs: jest.fn(async () => ({ voucherId: 'mirror' })),
  };
  const dates = {
    yearHolding: jest.fn(async () => '2026-2027'),
    checkDocDate: jest.fn(async () => dateRefusals),
    assertDocDate: jest.fn(),
    businessToday: jest.fn(async () => '2026-12-29'),
    window: jest.fn(async () => ({ minDate: '2026-04-01', maxDate: '2026-12-29' })),
  };
  const statement = {
    assertRight: jest.fn(async () => rights),
    scope: jest.fn(async () => ({
      companyId: 'CO',
      branchId: null,
      branchNames: new Map([['MAIN', 'Main Branch']]),
      approverRefusal,
    })),
    read: jest.fn((work: (db: unknown) => unknown) => work({})),
    approvingBranch: jest.fn(async () => 'HO'),
  };
  const tx = { $executeRaw: jest.fn(async (q: TemplateStringsArray) => steps.push(q[0])) };
  const prisma = { $transaction: jest.fn((work: (db: unknown) => unknown) => work(tx)) };
  const service = new SalesmanCommissionAccountsService(
    prisma as never,
    { getUserId: () => 'user', getDeviceId: () => null } as never,
    statement as never,
    posting as never,
    dates as never,
  );

  const post = (entryDate = END) => service.post({ companyId: 'CO', month: MONTH, entryDate });
  const cancel = (cmeId = 'A', reason: string | null = 'wrong') =>
    service.cancel({ companyId: 'CO', month: MONTH, cmeId, reason });
  /** [status, code, code, …] */
  const refusal = async (call: Promise<unknown>) => {
    const e = await call.then(
      () => null,
      (caught: unknown) => caught,
    );
    if (!(e instanceof HttpException)) throw e ?? new Error('expected a refusal');
    const { errors } = e.getResponse() as { errors: { code: string }[] };
    return [e.getStatus(), ...errors.map((x) => x.code)];
  };

  beforeEach(() => {
    jest.clearAllMocks();
    steps.length = 0;
    mockApprovals = [{ monthId: 'M1', branchId: 'APPROVER', month: MONTH, accYear: '2026-2027' }];
    mockMapped = [{ role: 'SALESMAN_COMMISSION', ledgerId: 'expense' }];
    mockLedgers = [
      ledger('expense', 'g-exp'),
      ledger('led-A', 'g-creditors'),
      ledger('led-B', 'g-creditors'),
      ledger('common', 'g-creditors'),
    ];
    entries = [entry('A', '2827.50'), entry('B', '574.05'), entry('C', '0')];
    rights = { create: true, cancel: true };
    approverRefusal = null;
    dateRefusals = [];
    const words = (code: string, variant: string, todo: string) => ({
      ...{ code, variant, todo },
      ...{ lang: 'en', title: '', line: '' },
    });
    setErrorWording(
      [
        words('SMC_OTHER_APPROVAL_POSTED', '', 'Cancel {voucher}.'),
        words('SMC_BOOKS_DIFFER', '', 'Plain.'),
        words('SMC_BOOKS_DIFFER', 'rule=OLD_YEAR', 'Close {from}.'),
      ],
      null,
    );
    sql.settlements.mockResolvedValue([]);
    sql.carriedInto.mockResolvedValue(null);
    sql.monthEntries.mockImplementation(async () => entries);
    sql.groupKinds.mockResolvedValue(
      new Map([
        ['g-exp', { nature: 'Expenses', profile: 'General' }],
        ['g-creditors', { nature: 'Liabilities', profile: 'Party' }],
        ['g-general', { nature: 'Liabilities', profile: 'General' }],
        [CAPITAL, { nature: 'Liabilities', profile: 'General' }],
        [LOANS, { nature: 'Liabilities', profile: 'General' }],
        ['g-tax', { nature: 'Liabilities', profile: 'Tax' }],
        ['g-asset', { nature: 'Assets', profile: 'General' }],
      ]),
    );
  });

  describe('post', () => {
    it('one voucher and one bill for each salesman with something to pay, to the paisa', async () => {
      const after = await post();

      expect(steps[0]).toContain('LOCK TABLE sales.salesman_comm_month');
      expect(posting.postLegs).toHaveBeenCalledTimes(2);
      const [, b] = posting.postLegs.mock.calls.map(([, v]) => v as never as Record<string, never>);
      expect(b).toMatchObject({
        header: {
          branchId: 'MAIN',
          accYear: '2026-2027',
          voucherTypeId: 50,
          voucherDate: END,
          srcModule: 'SALES',
          srcDocType: 'SALESMAN_COMM',
          srcDocId: 'b',
          docAmount: 574.05,
          partyId: 'led-B',
        },
        legs: [
          { ledgerId: 'expense', drCr: 'DR', amount: 574.05 },
          { ledgerId: 'led-B', drCr: 'CR', amount: 574.05 },
        ],
      });
      expect(
        raiseBill.mock.calls.map(([, , bill]) => [
          bill.side,
          bill.amount.toFixed(2),
          bill.docRefno,
        ]),
      ).toEqual([
        ['CR', '2827.50', 'Commission Nov 2026 A'],
        ['CR', '574.05', 'Commission Nov 2026 B'],
      ]);
      expect(booksHelper.assertVoucherBooksReconcile).toHaveBeenCalledWith(tx, {
        companyId: 'CO',
        accYear: '2026-2027',
        ledgerIds: ['led-A', 'expense', 'led-B', 'expense'],
      });
      expect(after.totals).toMatchObject({ owed: '3401.55', balance: '3401.55', entries: 2 });
      expect(after.rows.map((r) => r.state)).toEqual(['POSTED', 'POSTED', 'NOTHING']);
    });

    it("the expense is on the salesman's own shop, or the branch that approved the month where none was kept", async () => {
      entries = [entry('A', '10', { branchId: 'SALEM' }), entry('B', '20', { branchId: null })];
      await post();
      const branches = posting.postLegs.mock.calls.map(
        ([, v]) => (v.header as never as { branchId: string }).branchId,
      );
      expect(branches).toEqual(['SALEM', 'APPROVER']);
      expect(statement.approvingBranch).not.toHaveBeenCalled();
    });

    it('the common ledger only when the card has none', async () => {
      mockMapped.push({ role: 'SALESMAN_COMM_PAYABLE', ledgerId: 'common' });
      entries = [entry('A', '10', { cardLedgerId: null }), entry('B', '20')];
      await post();
      const parties = posting.postLegs.mock.calls.map(
        ([, v]) => (v.header as never as { partyId: string }).partyId,
      );
      expect(parties).toEqual(['common', 'led-B']);
    });

    it('posts only who is not in accounts yet', async () => {
      entries[0] = inAccounts(entries[0]);
      await post();
      expect(posting.postLegs.mock.calls.map(([, v]) => v.header.srcDocId)).toEqual(['b']);
    });

    it.each<[string, () => void, unknown[]]>([
      ['no right to create', () => (rights.create = false), [403, 'SMC_RIGHT_CREATE']],
      [
        'not head office',
        () => (approverRefusal = { code: 'SMC_HEAD_OFFICE_ONLY', reason: 'x' }),
        [403, 'SMC_HEAD_OFFICE_ONLY'],
      ],
      ['not approved', () => (mockApprovals = []), [409, 'SMC_NOT_APPROVED']],
      [
        'only somebody left whose entry is under the other approval',
        () => (entries = [entry('A', '5'), inAccounts(otherOf('A', '5'))]),
        [409, 'SMC_OTHER_APPROVAL_POSTED'],
      ],
      ['nothing to pay', () => (entries = [entry('C', '0')]), [409, 'SMC_NOTHING_TO_PAY']],
      [
        'all in accounts',
        () => (entries = entries.map((e) => (e.payable.gt(0) ? inAccounts(e) : e))),
        [409, 'SMC_ALREADY_POSTED'],
      ],
      [
        'the books are locked',
        () =>
          (dateRefusals = [{ field: 'entryDate', code: 'TXN_DATE_BOOKS_LOCKED', message: 'x' }]),
        [422, 'TXN_DATE_BOOKS_LOCKED'],
      ],
      [
        'another company’s ledger',
        () => (mockLedgers = mockLedgers.filter((l) => l.ledId !== 'led-A')),
        [422, 'SMC_LEDGER_NOT_FIT'],
      ],
      [
        'a tax ledger',
        () => (mockLedgers[1] = ledger('led-A', 'g-tax')),
        [422, 'SMC_LEDGER_NOT_FIT'],
      ],
      [
        'an asset',
        () => (mockLedgers[1] = ledger('led-A', 'g-asset')),
        [422, 'SMC_LEDGER_NOT_FIT'],
      ],
      ['capital', () => (mockLedgers[1] = ledger('led-A', CAPITAL)), [422, 'SMC_LEDGER_NOT_FIT']],
      [
        'a group under loans',
        () => (mockLedgers[1] = ledger('led-A', 'g-general', { groupPath: ['g-general', LOANS] })),
        [422, 'SMC_LEDGER_NOT_FIT'],
      ],
      [
        'a ledger that is not active',
        () => (mockLedgers[1] = ledger('led-A', 'g-creditors', { isActive: false })),
        [422, 'SMC_LEDGER_NOT_FIT'],
      ],
      [
        'the expense ledger not active',
        () => (mockLedgers[0] = ledger('expense', 'g-exp', { isActive: false })),
        [422, 'SMC_EXPENSE_LEDGER'],
      ],
      [
        'the expense role on a liability',
        () => (mockMapped[0].ledgerId = 'common'),
        [422, 'SMC_EXPENSE_LEDGER'],
      ],
      [
        'several things missing, all at once',
        () => {
          mockMapped = [];
          entries = [
            entry('A', '1', { cardLedgerId: null }),
            entry('B', '1', { tdsChoice: '194H' }),
          ];
        },
        [422, 'SMC_EXPENSE_LEDGER', 'SMC_SALESMAN_LEDGER', 'SMC_TDS_NOT_READY'],
      ],
    ])('refuses: %s, and writes nothing', async (_, arrange, expected) => {
      arrange();
      expect(await refusal(post())).toEqual(expected);
      expect(posting.postLegs).not.toHaveBeenCalled();
    });

    it('takes a ledger under another liability group, such as Current Liabilities', async () => {
      mockLedgers[1] = ledger('led-A', 'g-general');
      await expect(post()).resolves.toMatchObject({ totals: { entries: 2 } });
    });

    it('leaves out only the salesman whose entry is under the other approval, and names him', async () => {
      entries.push(inAccounts(otherOf('A', '5')));
      const after = await post();
      expect(posting.postLegs.mock.calls.map(([, v]) => v.header.srcDocId)).toEqual(['b']);
      expect(after.problems).toEqual([
        {
          code: 'SMC_OTHER_APPROVAL_POSTED',
          empId: 'emp-A',
          message:
            'ZT-A: November 2026 was approved on two servers and the other approval is already in accounts as com00001.',
          todo: 'Cancel com00001.',
        },
      ]);
      expect(after.rows.map((r) => [r.cmeId, r.state])).toEqual([
        ['a', 'MISSING'],
        ['b', 'POSTED'],
        ['c', 'NOTHING'],
        ['a2', 'POSTED'],
      ]);
      expect(after.totals).toMatchObject({ toPay: '3401.55', owed: '579.05', entries: 2 });
    });

    it('says before the post that the bills and the balance of the year differ, in the window too', async () => {
      const differs = new UnprocessableEntityException({
        errors: [{ code: 'ACC_PARTY_OUT_OF_BALANCE', partyId: 'led-A', ledger: 0, bills: -1000 }],
      });
      const check = jest.mocked(booksHelper.assertVoucherBooksReconcile);
      check.mockRejectedValue(differs);
      sql.openBillYears.mockResolvedValue(
        new Map([['led-A', { first: '2025-2026', last: '2025-2026' }]]),
      );
      const window = await service.view({ companyId: 'CO', month: MONTH });
      expect(window.post).toMatchObject({ allowed: false, code: 'SMC_BOOKS_DIFFER' });
      expect(window.problems).toEqual([
        {
          code: 'SMC_BOOKS_DIFFER',
          empId: 'emp-A',
          message:
            'ZT-A: the open bills of ZT-led-A come to 1000.00 Cr, but its balance in 2026-2027 is 0.00. Bills of 2025-2026 are still open on it.',
          todo: 'Close 2025-2026.',
        },
      ]);
      expect(window.rows.map((r) => r.state)).toEqual(['MISSING', 'READY', 'NOTHING']);
      expect(await refusal(post())).toEqual([422, 'SMC_BOOKS_DIFFER']);
      expect(posting.postLegs).not.toHaveBeenCalled();
      check.mockRejectedValue(new Error('database gone'));
      await expect(post()).rejects.toThrow('database gone');
      check.mockResolvedValue(undefined);
    });

    it('refuses a date before the end of the month, before it looks at the open dates', async () => {
      expect(await refusal(post('2026-11-29'))).toEqual([422, 'SMC_DATE_BEFORE_MONTH_END']);
      expect(dates.checkDocDate).not.toHaveBeenCalled();
    });

    it('a warning about the date does not stop it', async () => {
      dateRefusals = [{ field: 'entryDate', code: 'X', message: 'x', warning: true }];
      await expect(post()).resolves.toMatchObject({ totals: { entries: 2 } });
    });
  });

  describe('cancel', () => {
    beforeEach(() => {
      entries[0] = inAccounts(entries[0]);
    });

    it('reverses the voucher and closes the bill', async () => {
      await cancel();
      expect(steps[0]).toContain('LOCK TABLE');
      expect(posting.reverseLegs).toHaveBeenCalledWith(tx, 'v-a', '2026-2027', 'wrong', 'user');
      expect(sql.closeBill).toHaveBeenCalledWith(
        tx,
        'CO',
        { billId: 'bill-a', accYear: '2026-2027' },
        'user',
      );
      expect(booksHelper.assertVoucherBooksReconcile).toHaveBeenCalled();
    });

    it('takes back the entry of the other approval too', async () => {
      entries = [inAccounts(entry('X', '5', { monthId: 'M2' }))];
      await cancel('X');
      expect(posting.reverseLegs).toHaveBeenCalled();
    });

    it('refuses once anything is paid, naming the voucher; it holds the bill before it looks', async () => {
      sql.settlements.mockResolvedValue([
        { voucherNo: 'pmt00001', amount: dec('1000.50') },
        { voucherNo: 'pmt00002', amount: dec('499.50') },
      ]);
      const error = (await cancel().catch((e: HttpException) => e.getResponse())) as {
        errors: object[];
      };
      expect(error.errors).toEqual([
        expect.objectContaining({
          code: 'SMC_PAID_ALREADY',
          message: 'ZT-A: pmt00001, pmt00002 has paid 1500.00 of this.',
          params: { name: 'ZT-A', voucher: 'pmt00001, pmt00002', amount: '1500.00' },
        }),
      ]);
      expect(sql.lockBill.mock.invocationCallOrder[0]).toBeLessThan(
        sql.settlements.mock.invocationCallOrder[0],
      );
      expect(posting.reverseLegs).not.toHaveBeenCalled();
    });

    it('refuses a bill that was carried forward, also when it is paid', async () => {
      sql.carriedInto.mockResolvedValue('2027-2028');
      sql.settlements.mockResolvedValue([{ voucherNo: 'pmt00001', amount: dec(1) }]);
      expect(await refusal(cancel())).toEqual([409, 'SMC_CARRIED_FORWARD']);
      expect(posting.reverseLegs).not.toHaveBeenCalled();
    });

    it.each<[string, () => void, [string, string | null], unknown[]]>([
      ['no reason', () => undefined, ['A', '  '], [400, 'SMC_REASON_REQUIRED']],
      ['null as the reason', () => undefined, ['A', null], [400, 'SMC_REASON_REQUIRED']],
      ['no entry', () => undefined, ['B', 'x'], [409, 'SMC_NOT_POSTED']],
      ['an unknown row', () => undefined, ['Z', 'x'], [409, 'SMC_NOT_POSTED']],
      [
        'not head office',
        () => (approverRefusal = { code: 'SMC_HEAD_OFFICE_ONLY', reason: 'x' }),
        ['A', 'x'],
        [403, 'SMC_HEAD_OFFICE_ONLY'],
      ],
    ])('refuses: %s', async (_, arrange, args, expected) => {
      arrange();
      expect(await refusal(cancel(...args))).toEqual(expected);
      expect(posting.reverseLegs).not.toHaveBeenCalled();
    });
  });

  describe('view', () => {
    const view = (entryDate?: string) => service.view({ companyId: 'CO', month: MONTH, entryDate });

    it('starts at the end of the month, or at the first open day after it', async () => {
      expect(await view()).toMatchObject({
        entryDate: END,
        minDate: END,
        maxDate: '2026-12-29',
        post: { allowed: true },
      });
      dates.window.mockResolvedValue({ minDate: '2026-12-06', maxDate: '2026-12-29' });
      expect(await view()).toMatchObject({ entryDate: '2026-12-06', minDate: '2026-12-06' });
      expect(await view('2026-12-15')).toMatchObject({ entryDate: '2026-12-15' });
      dates.window.mockResolvedValue({ minDate: '2026-04-01', maxDate: '2026-12-29' });
    });

    it('lists what is missing and says why the button is off', async () => {
      entries = [entry('A', '1', { tdsChoice: null })];
      expect(await view()).toMatchObject({
        post: { allowed: false, code: 'SMC_TDS_NOT_DECIDED' },
        cancel: { allowed: false, code: 'SMC_NOT_POSTED' },
        problems: [
          {
            code: 'SMC_TDS_NOT_DECIDED',
            empId: 'emp-A',
            message: 'TDS on commission is not decided for ZT-A.',
            todo: '',
          },
        ],
        rows: [{ state: 'MISSING' }],
      });
    });

    it('answers for a month that is not approved, without rows', async () => {
      mockApprovals = [];
      expect(await view()).toMatchObject({ rows: [], post: { code: 'SMC_NOT_APPROVED' } });
    });
  });
});
