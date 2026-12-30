import { Prisma } from '@prisma/client';
import {
  accountsTotals,
  allProblems,
  billRefnos,
  booksDiffer,
  type Candidate,
  entryColumns,
  entryTotals,
  type PartyLedger,
  otherEntryNote,
  problemDetail,
  problemsOf,
  tdsReasonOf,
} from './salesman-commission.accounts';
import type { MonthEntry } from './salesman-commission.accounts.sql';
import type { AccountsRow } from './types/salesman-commission.types';

const dec = (v: string | number) => new Prisma.Decimal(v);
const entry = (o: Partial<MonthEntry> = {}): MonthEntry => ({
  cmeId: 'cme-1',
  monthId: 'month',
  empId: 'emp-1',
  name: 'ZT-ARUN',
  empCode: 'ZTA',
  branchId: 'MAIN',
  payable: dec('2827.50'),
  cardLedgerId: 'led-1',
  cardLedgerName: 'ZT-ARUN - Commission',
  tdsChoice: 'NONE',
  voucherId: null,
  accYear: null,
  voucherNo: null,
  voucherDate: null,
  voucherBranchId: null,
  postedOn: null,
  postedBy: null,
  partyLedgerId: null,
  partyLedgerName: null,
  billId: null,
  billRefno: null,
  owed: null,
  paid: null,
  balance: null,
  ...o,
});
const posted = (owed: string, paid: string, o: Partial<MonthEntry> = {}) =>
  entry({
    payable: dec(owed),
    voucherId: 'v',
    voucherNo: 'com00001',
    partyLedgerId: 'led-1',
    partyLedgerName: 'ZT-ARUN - Commission',
    owed: dec(owed),
    paid: dec(paid),
    balance: dec(owed).minus(paid),
    ...o,
  });
const ledger = (o: Partial<PartyLedger> = {}): PartyLedger => ({
  ledgerId: 'led-1',
  name: 'ZT-LEDGER',
  isFit: true,
  isBillByBill: true,
  ...o,
});
const candidate = (o: Partial<Candidate> = {}, e: Partial<MonthEntry> = {}): Candidate => ({
  entry: entry(e),
  ledger: ledger(),
  expense: { ledgerId: 'expense', name: 'ZT-Expense', fault: null },
  ...o,
});

describe('what a salesman still needs', () => {
  it.each<[string, Candidate, string[]]>([
    ['nothing', candidate(), []],
    ['expense ledger not set', candidate({ expense: null }), ['SMC_EXPENSE_LEDGER']],
    [
      'expense ledger inactive',
      candidate({ expense: { ledgerId: 'x', name: 'ZT-Expense', fault: 'INACTIVE' } }),
      ['SMC_EXPENSE_LEDGER'],
    ],
    ['no ledger', candidate({ ledger: null }), ['SMC_SALESMAN_LEDGER']],
    [
      'a ledger of the wrong kind',
      candidate({ ledger: ledger({ isFit: false }) }),
      ['SMC_LEDGER_NOT_FIT'],
    ],
    [
      'not bill by bill',
      candidate({ ledger: ledger({ isBillByBill: false }) }),
      ['SMC_LEDGER_NOT_BILLWISE'],
    ],
    [
      'the wrong kind and not bill by bill: only the first, he needs another ledger',
      candidate({ ledger: ledger({ isFit: false, isBillByBill: false }) }),
      ['SMC_LEDGER_NOT_FIT'],
    ],
    ['TDS not decided', candidate({}, { tdsChoice: null }), ['SMC_TDS_NOT_DECIDED']],
    ['TDS as salary (192)', candidate({}, { tdsChoice: '192' }), ['SMC_TDS_NOT_READY']],
    ['TDS as commission', candidate({}, { tdsChoice: '194H' }), ['SMC_TDS_NOT_READY']],
    [
      'everything',
      candidate({ ledger: null, expense: null }, { tdsChoice: null }),
      ['SMC_EXPENSE_LEDGER', 'SMC_SALESMAN_LEDGER', 'SMC_TDS_NOT_DECIDED'],
    ],
  ])('%s', (_, c, codes) => {
    expect(problemsOf(c).map((p) => p.code)).toEqual(codes);
  });

  it('lists all of them at once, a ledger that several share only once', () => {
    const common = ledger({ name: 'ZT-COMMON', isBillByBill: false });
    const found = allProblems([
      candidate({ expense: null, ledger: common }),
      candidate(
        { expense: null, ledger: common },
        { empId: 'emp-2', name: 'ZT-BALA', tdsChoice: null },
      ),
    ]);
    expect(found.map((p) => [p.code, p.empId])).toEqual([
      ['SMC_EXPENSE_LEDGER', null],
      ['SMC_LEDGER_NOT_BILLWISE', 'emp-1'],
      ['SMC_TDS_NOT_DECIDED', 'emp-2'],
    ]);
  });

  it('names the salesman in the error, or the expense ledger', () => {
    const [expense, own] = problemsOf(candidate({ ledger: null, expense: null }));
    expect(problemDetail(expense)).toEqual({
      field: 'expenseLedger',
      code: 'SMC_EXPENSE_LEDGER',
      message: 'The expense ledger for salesman commission is not set.',
    });
    expect(problemDetail(own)).toEqual({
      field: 'empId',
      empId: 'emp-1',
      code: 'SMC_SALESMAN_LEDGER',
      message: 'ZT-ARUN has no commission ledger.',
      params: { name: 'ZT-ARUN' },
    });
  });

  it.each([
    [null, 'Not decided on the employee card'],
    ['NONE', 'No TDS in this entry'],
    ['194H', 'TDS as commission (194H), not ready yet'],
  ])('TDS %s: %s', (choice, text) => expect(tdsReasonOf(choice)).toBe(text));
});

describe('the number of the bill', () => {
  const [arun, bala] = [
    { cmeId: 'a', ledgerId: 'L1', empCode: 'ZTA', name: 'ZT-ARUN' },
    { cmeId: 'b', ledgerId: 'L2', empCode: 'ZTB', name: 'ZT-BALA' },
  ];
  const make = (
    ...args: [(typeof arun)[], ((id: string) => boolean)?, Parameters<typeof billRefnos>[3]?]
  ) => [...billRefnos('2026-12-01', args[0], args[1] ?? (() => false), args[2] ?? []).values()];

  it('month and salesman code', () => {
    expect(make([arun, bala])).toEqual(['Commission Dec 2026 ZTA', 'Commission Dec 2026 ZTB']);
  });
  it('the name when he has no code', () => {
    expect(billRefnos('2026-12-01', [{ ...arun, empCode: null }], () => true, []).get('a')).toBe(
      'Commission Dec 2026 ZT-ARUN',
    );
  });
  it('code and name on a ledger of several salesmen', () => {
    expect(make([arun, { ...bala, ledgerId: 'L1' }], () => true)).toEqual([
      'Commission Dec 2026 ZTA ZT-ARUN',
      'Commission Dec 2026 ZTB ZT-BALA',
    ]);
  });
  it('a counter where the number is already on that ledger, whatever its capitals', () => {
    const taken = [
      { ledgerId: 'L1', refno: 'COMMISSION DEC 2026 ZTA' },
      { ledgerId: 'L1', refno: 'Commission Dec 2026 ZTA (2)' },
      { ledgerId: 'L2', refno: null },
    ];
    expect(make([arun, bala], undefined, taken)).toEqual([
      'Commission Dec 2026 ZTA (3)',
      'Commission Dec 2026 ZTB',
    ]);
    expect(make([arun, { ...arun, cmeId: 'c' }])).toEqual([
      'Commission Dec 2026 ZTA',
      'Commission Dec 2026 ZTA (2)',
    ]);
  });
  it('fits the column (100)', () => {
    const [long] = [
      ...billRefnos(
        '2026-12-01',
        [{ ...arun, empCode: 'X'.repeat(200) }],
        () => false,
        [],
      ).values(),
    ];
    expect(long.length).toBeLessThanOrEqual(100);
  });
});

describe('the figures, to the paisa', () => {
  // The worked example of the plan: 4,106.50 owed, 2,294.00 paid, 1,812.50 left.
  const month = [
    posted('2827.50', '1500'),
    posted('574', '574'),
    posted('220', '220'),
    posted('485', '0'),
  ];
  const nothing = entry({ payable: dec(0) });

  it('statement totals', () => {
    expect(entryTotals([...month, nothing])).toEqual({
      tds: '0.00',
      owed: '4106.50',
      paid: '2294.00',
      balance: '1812.50',
      entries: 4,
    });
  });

  it('statement columns: null without an entry', () => {
    expect(entryColumns(month[0])).toEqual({
      tds: '0.00',
      owed: '2827.50',
      paid: '1500.00',
      balance: '1327.50',
      voucherNo: 'com00001',
      partyLedgerId: 'led-1',
      partyLedgerName: 'ZT-ARUN - Commission',
    });
    for (const none of [undefined, nothing])
      expect(new Set(Object.values(entryColumns(none)))).toEqual(new Set([null]));
  });

  it('window totals add without rounding; what is not posted has no paid or balance', () => {
    const row = (o: Partial<AccountsRow>) =>
      ({
        toPay: '0.10',
        tds: '0.00',
        owed: '0.10',
        paid: null,
        balance: null,
        voucherId: null,
        ...o,
      }) as AccountsRow;
    const rows = [
      row({}),
      row({ toPay: '0.20', owed: '0.20', voucherId: 'v', paid: '0.05', balance: '0.15' }),
    ];
    expect(accountsTotals(rows)).toEqual({
      toPay: '0.30',
      tds: '0.00',
      owed: '0.30',
      paid: '0.05',
      balance: '0.15',
      entries: 1,
    });
  });

  it('a salesman of both approvals counts once', () => {
    const row = (cmeId: string, empId: string, amount: string, voucherId: string | null = null) =>
      ({
        cmeId,
        empId,
        voucherId,
        toPay: amount,
        tds: '0.00',
        owed: amount,
        paid: voucherId && '0.00',
        balance: voucherId && amount,
      }) as AccountsRow;
    const totals = (rows: AccountsRow[]) => {
      const t = accountsTotals(rows, new Set(['x2', 'z2']));
      return [t.toPay, t.owed, t.balance, t.entries];
    };
    const [x, y, x2] = [row('x', 'X', '100'), row('y', 'Y', '200'), row('x2', 'X', '100', 'v')];
    expect(totals([x, y, x2])).toEqual(['300.00', '300.00', '100.00', 1]);
    // The other approval had another amount: to pay is what counts, owed what is in accounts.
    expect(totals([x, y, row('x2', 'X', '90', 'v')])).toEqual(['300.00', '290.00', '90.00', 1]);
    // Only the other approval has him.
    expect(totals([y, row('z2', 'Z', '50', 'v')])).toEqual(['250.00', '250.00', '50.00', 1]);
    // Both are in accounts: both are owed until one is cancelled.
    expect(totals([row('x', 'X', '100', 'w'), x2])).toEqual(['100.00', '200.00', '200.00', 2]);
  });
});

describe('open bills and balance that differ', () => {
  const differ = (balance: string, bills: string, first: string, last: string) =>
    booksDiffer('ZT-ARUN', 'ZT-L', '2026-2027', {
      balance: dec(balance),
      bills: dec(bills),
      first,
      last,
    });

  it('names the older or the newer year with open bills, and picks the words by it', () => {
    expect(differ('0', '-1000', '2025-2026', '2025-2026')).toMatchObject({
      rule: 'OLD_YEAR',
      params: { bills: '1000.00 Cr', balance: '0.00', from: '2025-2026', year: '2026-2027' },
    });
    expect(differ('0', '-500.5', '2027-2028', '2027-2028')).toMatchObject({
      rule: 'NEW_YEAR',
      params: { bills: '500.50 Cr', later: '2027-2028' },
    });
    expect(differ('20', '-5', '2026-2027', '2026-2027')).not.toHaveProperty('rule');
  });

  it('says that an expense ledger is inactive, or no expense ledger', () => {
    const wrong = (fault: 'INACTIVE' | 'NOT_EXPENSE') =>
      problemsOf(candidate({ expense: { ledgerId: 'x', name: 'ZT-Expense', fault } }))[0];
    expect(problemDetail(wrong('INACTIVE'))).toMatchObject({
      rule: 'INACTIVE',
      message: 'ZT-Expense, the ledger set for salesman commission, is inactive.',
    });
    expect(wrong('NOT_EXPENSE').message).toContain('is not an expense ledger');
  });

  it('the statement tells about an entry that is in no column', () => {
    const note = otherEntryNote(entry({ voucherNo: 'com00001', owed: dec(100), paid: dec(60) }));
    expect(note.code).toBe('APPROVED_TWICE');
    expect(note.text).toContain('com00001');
    expect(note.text).toContain('owed 100.00, paid 60.00');
  });
});
