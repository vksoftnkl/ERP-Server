import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { LedgerStatementService } from './ledger-statement.service';
import {
  ITEM_SOURCES,
  itemLinesSql,
  PURCHASE_ENTRY_MENU_ID,
  PURCHASE_SIDE_DOC_TYPES,
} from './ledger-statement.items.sql';
import { LEDGER_STATEMENT_ERROR } from './types/ledger-statement.types';

const USER_ID = '019c6f6c-be87-7a11-8905-36092c46b101';
const COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46b102';
const OTHER_COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46b103';
const BRANCH_ID = '019c6f6c-be87-7a11-8905-36092c46b104';
const LEDGER_ID = '019c6f6c-be87-7a11-8905-36092c46b105';
const CASH_ID = '019c6f6c-be87-7a11-8905-36092c46b106';
const SALES_ID = '019c6f6c-be87-7a11-8905-36092c46b107';
const GST_ID = '019c6f6c-be87-7a11-8905-36092c46b108';
const V1 = '019c6f6c-be87-7a11-8905-36092c46b111';
const V2 = '019c6f6c-be87-7a11-8905-36092c46b112';
const V3 = '019c6f6c-be87-7a11-8905-36092c46b113';
const YEAR = '2026-2027';

const D = (value: string | number) => new Prisma.Decimal(value);
const money2 = (value: unknown) => new Prisma.Decimal(value as Prisma.Decimal.Value).toFixed(2);
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

// ── a fake $queryRaw that answers each statement by its SQL text ───────────

type Rows = unknown[];
type Handler = jest.Mock<Rows, [{ text: string; values: unknown[] }]>;

/** Ordered: the first predicate that matches the statement answers it. */
const ROUTES: Array<[string, (text: string) => boolean]> = [
  // 2026-12-16: the house loadRights (View on 24 for purchase item rates) reads every flag.
  ['purchaseRight', (t) => t.includes('SELECT um_can_view, um_can_create')],
  ['menu', (t) => t.includes('FROM public.user_menus')],
  ['fiscalYear', (t) => t.includes('FROM public.fiscal_years')],
  ['ledgerCompany', (t) => t.includes('SELECT led_company_id FROM accounts.acc_ledger_master')],
  ['branch', (t) => t.includes('FROM public.branch_master WHERE br_id')],
  ['shownMonths', (t) => t.includes("to_char(k.vdate, 'YYYY-MM') AS mon")],
  ['anchor', (t) => t.includes('SELECT l.led_name, l.led_group_id FROM')],
  ['walkPrev', (t) => t.includes('(l.led_name, l.led_id) <')],
  ['walkNext', (t) => t.includes('(l.led_name, l.led_id) >')],
  ['picker', (t) => t.includes('ORDER BY l.led_name, l.led_id')],
  ['balances', (t) => t.includes('FROM unnest(')],
  ['typeIds', (t) => t.includes('SELECT vchr_type_id AS id FROM accounts.acc_voucher_types')],
  ['typeRoots', (t) => t.includes('WITH RECURSIVE chain AS')],
  // Party Outstanding's billsWith reads c.cus_credit_amt_limit and the adjustments: first.
  ['pendingBills', (t) => t.includes('AS od_n')],
  ['numberStopped', (t) => t.includes('public.wa_stopped_number')],
  ['facts', (t) => t.includes('c.cus_credit_amt_limit')],
  ['voucherHeader', (t) => t.includes('avh_voucher_refno AS refno, avh_voucher_date AS vdate')],
  ['legs', (t) => t.includes('v.av_row_no AS row_no')],
  ['items', (t) => t.includes('AS line_no')],
  ['raised', (t) => t.includes('AS is_this_ledger')],
  ['settledBy', (t) => t.includes('AS against_no')],
  ['settles', (t) => t.includes('WITH mine AS')],
  ['billRefs', (t) => t.includes('accounts.acc_bill_adjustment')],
  ['core', (t) => t.includes('COUNT(*) OVER () AS total_rows')],
  ['kindStats', (t) => t.includes('AS pairs')],
  ['countRows', (t) => t.includes('COUNT(*) AS all_rows')],
  ['totals', (t) => t.includes('AS dr_n')],
  ['openingOf', (t) => t.includes('AS branch_rows')],
  ['daily', (t) => t.includes('GROUP BY av_voucher_date')],
  ['monthly', (t) => t.includes("to_char(av_voucher_date, 'YYYY-MM')")],
];

const makeDb = () => {
  const handlers = Object.fromEntries(
    ROUTES.map(([name]) => [name, jest.fn().mockReturnValue([])]),
  ) as Record<string, Handler>;
  // Answers a tagged template and a built Prisma.Sql alike — the service passes both.
  const $queryRaw = jest.fn(async (strings: TemplateStringsArray | Prisma.Sql, ...values: unknown[]) => {
    const sql = Array.isArray(strings)
      ? Prisma.sql(strings as TemplateStringsArray, ...values)
      : (strings as Prisma.Sql);
    const text = sql.sql.replace(/\s+/g, ' ');
    const route = ROUTES.find(([, matches]) => matches(text));
    if (!route) throw new Error(`unrouted statement: ${text.slice(0, 120)}`);
    return handlers[route[0]]({ text, values: sql.values });
  });
  return { handlers, prisma: { $queryRaw } };
};

/** The bound values of the n-th call a route answered. */
const valuesOf = (handler: Handler, call = 0) => handler.mock.calls[call][0].values;
const textOfCall = (handler: Handler, call = 0) => handler.mock.calls[call][0].text;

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

const scope = { companyId: COMPANY_ID, accYear: YEAR, ledgerId: LEDGER_ID };
const range = { ...scope, fromDate: '2026-08-01', toDate: '2026-09-25' };

const coreRow = (overrides: Record<string, unknown> = {}) => ({
  vid: V1,
  vyr: YEAR,
  vdate: day('2026-08-05'),
  dr: D('1180'),
  cr: D(0),
  net: D('1180'),
  status: 'POSTED',
  kind: 'NORMAL',
  pair_inside: false,
  running: D('6180'),
  total_rows: 3n,
  branch_id: BRANCH_ID,
  branch_name: 'Main',
  vtype_id: 7,
  vtype_name: 'Sales',
  vtype_short: 'SB',
  refno: 'SB00012',
  remarks: null,
  usr_refno: null,
  created_by: USER_ID,
  created_by_name: 'cashier1',
  src_module: 'SALES',
  src_doc_type: 'SALE_BILL',
  src_doc_id: 'doc-1',
  all_rows: 3n,
  shown_dr: D('1180'),
  shown_cr: D(0),
  orig_id: null,
  orig_yr: null,
  orig_branch_id: null,
  orig_vtype_id: null,
  orig_src_module: null,
  orig_src_doc_type: null,
  orig_src_doc_id: null,
  ftype_id: 7,
  ...overrides,
});

const legRow = (overrides: Record<string, unknown> = {}) => ({
  vid: V1,
  vyr: YEAR,
  row_no: 1,
  dr_cr: 'DR',
  ledger_id: LEDGER_ID,
  ledger_name: 'Ravi Stores',
  amount: D('1180'),
  role: 'PARTY',
  remarks: null,
  opp_ledger_id: null,
  opp_ledger_name: null,
  ...overrides,
});

describe('LedgerStatementService', () => {
  let db: ReturnType<typeof makeDb>;
  let context: { getUserId: jest.Mock };
  let service: LedgerStatementService;

  beforeEach(() => {
    db = makeDb();
    const h = db.handlers;
    h.menu.mockReturnValue([{ ok: true }]);
    h.fiscalYear.mockReturnValue([
      {
        fy_begin_date: day('2026-04-01'),
        fy_end_date: day('2027-03-31'),
        fy_books_begin_date: null,
      },
    ]);
    h.ledgerCompany.mockReturnValue([{ led_company_id: COMPANY_ID }]);
    h.branch.mockReturnValue([{ br_comp_id: COMPANY_ID }]);
    h.totals.mockReturnValue([
      { op: D('5000'), before: D(0), dr: D('1180'), cr: D('500'), dr_n: 1n, cr_n: 1n },
    ]);
    h.openingOf.mockReturnValue([{ amt: D('5000'), branch_rows: 0n, company_rows: 1n }]);
    h.countRows.mockReturnValue([{ n: 0n, all_rows: 0n, dr: D(0), cr: D(0) }]);
    h.facts.mockReturnValue([
      {
        led_id: LEDGER_ID,
        led_name: 'Ravi Stores',
        acc_group_name: 'Sundry Debtors',
        acc_group_nature: 'ASSET',
        led_is_bill_by_bill: true,
        led_gstin_no: ' 32AAAAA0000A1Z5 ',
        led_phone1: '  ',
        led_whatsapp_no: '9847000000',
        cus_credit_days: 30,
        cus_credit_amt_limit: D('50000'),
        sup_credit_days: null,
        is_customer: true,
        is_supplier: false,
        cus_code: ' RS-0142 ',
        arm_name: 'Musiri',
        parent_name: 'Current Assets',
        led_wa_lang: null,
        wa_off: false,
        default_lang: null,
      },
    ]);
    h.numberStopped.mockReturnValue([{ stopped: false }]);
    context = { getUserId: jest.fn().mockReturnValue(USER_ID) };
    service = new LedgerStatementService(db.prisma as unknown as PrismaService, context as never);
  });

  // ── the menu right ────────────────────────────────────────────────────────
  describe('the menu right', () => {
    const routes: Array<[string, () => Promise<unknown>]> = [
      ['ledgers', () => service.ledgers({ companyId: COMPANY_ID })],
      ['header', () => service.header(range)],
      ['vouchers', () => service.vouchers(range)],
      [
        'voucherLegs',
        () =>
          service.voucherLegs({
            companyId: COMPANY_ID,
            accYear: YEAR,
            voucherId: V1,
            ledgerId: LEDGER_ID,
          }),
      ],
      ['daily', () => service.daily(range)],
      ['monthly', () => service.monthly(scope)],
      ['export', () => service.export(range)],
    ];

    it('asks whether the caller may view menu 258 or 144', async () => {
      await service.ledgers({ companyId: COMPANY_ID });

      expect(textOfCall(db.handlers.menu)).toContain(
        'um_can_view = true AND um_is_deleted = false',
      );
      expect(valuesOf(db.handlers.menu)).toEqual([USER_ID, 258, 144]);
    });

    it.each(routes)(
      'refuses %s with 403 NO_MENU_RIGHT before reading anything',
      async (_n, call) => {
        db.handlers.menu.mockReturnValue([]);

        const refusal = await refusalOf(call());

        expect(refusal).toEqual({
          status: 403,
          body: {
            success: false,
            message: 'No access to the Ledger Statement',
            errors: [
              {
                field: 'menu',
                code: LEDGER_STATEMENT_ERROR.NO_MENU_RIGHT,
                message:
                  'This user may not view menu 258 (Ledger Statement) or 144 (Ledger Monthly Summary).',
              },
            ],
          },
        });
        expect(db.prisma.$queryRaw).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      ['no logged-in user', null],
      ['a user id that is not a uuid', 'VKPOS'],
    ])('refuses %s without asking the database', async (_label, userId) => {
      context.getUserId.mockReturnValue(userId);

      const refusal = await refusalOf(service.header(range));

      expect(refusal.status).toBe(403);
      expect(db.prisma.$queryRaw).not.toHaveBeenCalled();
    });
  });

  // ── the scope and the range (§9) ──────────────────────────────────────────
  describe('the scope and the range', () => {
    const codeOf = (refusal: { body: unknown }) =>
      (refusal.body as { errors: { code: string; field: string }[] }).errors[0];

    it('refuses a year the company does not have, before looking at the ledger', async () => {
      db.handlers.fiscalYear.mockReturnValue([]);

      const refusal = await refusalOf(service.header(range));

      expect(refusal).toEqual({
        status: 400,
        body: {
          success: false,
          message: 'Ledger statement request refused',
          errors: [
            {
              field: 'accYear',
              message: `No fiscal year ${YEAR} for this company.`,
              code: LEDGER_STATEMENT_ERROR.YEAR_UNKNOWN,
            },
          ],
        },
      });
      expect(valuesOf(db.handlers.fiscalYear)).toEqual([COMPANY_ID, YEAR]);
      expect(db.handlers.ledgerCompany).not.toHaveBeenCalled();
    });

    it('answers 404 for a ledger that is not live', async () => {
      db.handlers.ledgerCompany.mockReturnValue([]);

      const refusal = await refusalOf(service.header(range));

      expect(refusal.status).toBe(404);
      expect(codeOf(refusal)).toEqual({
        field: 'ledgerId',
        code: LEDGER_STATEMENT_ERROR.LEDGER_NOT_FOUND,
        message: `No live ledger ${LEDGER_ID}`,
      });
    });

    it("refuses another company's ledger but reads a shared one", async () => {
      db.handlers.ledgerCompany.mockReturnValueOnce([{ led_company_id: OTHER_COMPANY_ID }]);
      const refusal = await refusalOf(service.header(range));

      db.handlers.ledgerCompany.mockReturnValueOnce([{ led_company_id: null }]);
      await expect(service.header(range)).resolves.toBeDefined();

      expect(refusal.status).toBe(400);
      expect(codeOf(refusal).code).toBe(LEDGER_STATEMENT_ERROR.LEDGER_NOT_IN_COMPANY);
    });

    it.each([
      ['a branch that does not exist', []],
      ['a branch of another company', [{ br_comp_id: OTHER_COMPANY_ID }]],
    ])('refuses %s', async (_label, rows) => {
      db.handlers.branch.mockReturnValue(rows);

      const refusal = await refusalOf(service.header({ ...range, branchId: BRANCH_ID }));

      expect(refusal.status).toBe(400);
      expect(codeOf(refusal)).toMatchObject({
        field: 'branchId',
        code: LEDGER_STATEMENT_ERROR.BRANCH_NOT_IN_COMPANY,
      });
    });

    it('looks no branch up for All branches', async () => {
      await service.header(range);

      expect(db.handlers.branch).not.toHaveBeenCalled();
    });

    it('refuses a reversed range on fromDate', async () => {
      const refusal = await refusalOf(
        service.header({ ...range, fromDate: '2026-09-25', toDate: '2026-08-01' }),
      );

      expect(codeOf(refusal)).toEqual({
        field: 'fromDate',
        code: LEDGER_STATEMENT_ERROR.RANGE_REVERSED,
        message: '2026-09-25 is after 2026-08-01.',
      });
      expect(db.handlers.totals).not.toHaveBeenCalled();
    });

    it.each([
      ['starts before the year', '2026-03-31', '2026-04-30', 'fromDate'],
      ['ends after the year', '2027-03-01', '2027-04-01', 'toDate'],
    ])('refuses a range that %s, on the end that is out', async (_label, from, to, field) => {
      const refusal = await refusalOf(service.header({ ...range, fromDate: from, toDate: to }));

      expect(codeOf(refusal)).toEqual({
        field,
        code: LEDGER_STATEMENT_ERROR.RANGE_OUTSIDE_YEAR,
        message: `${YEAR} runs 2026-04-01 to 2027-03-31; ${from} – ${to} is outside it.`,
      });
    });

    it('accepts the whole fiscal year, first day to last', async () => {
      await expect(
        service.header({ ...range, fromDate: '2026-04-01', toDate: '2027-03-31' }),
      ).resolves.toBeDefined();
    });
  });

  // ── the picker ────────────────────────────────────────────────────────────
  describe('ledgers', () => {
    it('lists live ledgers of the company and shared ones, 30 by default', async () => {
      db.handlers.picker.mockReturnValue([
        {
          led_id: LEDGER_ID,
          led_name: 'Ravi Stores',
          led_group_id: 'g1',
          acc_group_name: 'Sundry Debtors',
          led_is_bill_by_bill: true,
          led_company_id: COMPANY_ID,
        },
        {
          led_id: CASH_ID,
          led_name: 'Cash',
          led_group_id: null,
          acc_group_name: null,
          led_is_bill_by_bill: null,
          led_company_id: null,
        },
      ]);

      await expect(service.ledgers({ companyId: COMPANY_ID })).resolves.toEqual({
        items: [
          {
            ledgerId: LEDGER_ID,
            name: 'Ravi Stores',
            groupId: 'g1',
            groupName: 'Sundry Debtors',
            isBillByBill: true,
            isShared: false,
            isDeleted: false,
            code: null,
            area: null,
            mobile: null,
          },
          {
            ledgerId: CASH_ID,
            name: 'Cash',
            groupId: null,
            groupName: null,
            isBillByBill: false,
            isShared: true,
            isDeleted: false,
            code: null,
            area: null,
            mobile: null,
          },
        ],
      });
      const text = textOfCall(db.handlers.picker);
      expect(text).toContain('(l.led_company_id IS NULL OR l.led_company_id = ?::uuid)');
      expect(text).toContain('AND TRUE ORDER BY');
      // false = includeDeleted left out: deleted ledgers stay hidden.
      expect(text).toContain('(l.led_is_deleted = false OR ?)');
      expect(valuesOf(db.handlers.picker)).toEqual([false, COMPANY_ID, null, null, 30]);
    });

    it('lists deleted ledgers too with includeDeleted, flagged isDeleted (D1-7)', async () => {
      await service.ledgers({ companyId: COMPANY_ID, includeDeleted: true });

      expect(valuesOf(db.handlers.picker)[0]).toBe(true);
    });

    it('narrows by group and searches five columns for every word, up to the limit given', async () => {
      await service.ledgers({
        companyId: COMPANY_ID,
        groupId: 'g1',
        search: 'ravi 9847',
        limit: 5,
      });

      const text = textOfCall(db.handlers.picker);
      expect(text).toContain('l.led_gstin_no');
      expect(text).toContain('l.led_phone1');
      expect(text).toMatch(/\) AND \(/);
      expect(valuesOf(db.handlers.picker)).toEqual(
        expect.arrayContaining(['g1', 'ravi', '9847', 5]),
      );
    });
  });

  // ── header ────────────────────────────────────────────────────────────────
  describe('header', () => {
    it('answers the ledger detail and the period, the balance exact to the paisa', async () => {
      db.handlers.totals.mockReturnValue([
        {
          op: D('12345678901234.56'),
          before: D('-0.01'),
          dr: D('1180.10'),
          cr: D('500.05'),
          dr_n: 3n,
          cr_n: 2n,
        },
      ]);
      db.handlers.kindStats.mockReturnValue([
        { vtype_id: 3, name: 'Sales Bill', short: 'Bil', n: 4n, pairs: 1n },
        { vtype_id: 12, name: 'Receipt (Bill-wise)', short: 'Rct', n: 2n, pairs: 0n },
      ]);

      await expect(service.header(range)).resolves.toEqual({
        ledger: {
          ledgerId: LEDGER_ID,
          name: 'Ravi Stores',
          isDeleted: false,
          groupName: 'Sundry Debtors',
          nature: 'ASSET',
          isBillByBill: true,
          gstin: '32AAAAA0000A1Z5',
          mobile: '9847000000',
          creditDays: 30,
          creditLimit: '50000.00',
          code: 'RS-0142',
          area: 'Musiri',
          groupParentName: 'Current Assets',
          whatsappNo: '9847000000',
          waLang: 'en',
          waOff: false,
        },
        period: {
          fromDate: '2026-08-01',
          toDate: '2026-09-25',
          opening: { amount: '12345678901234.55', side: 'DR' },
          debit: { amount: '1180.10', vouchers: 3 },
          credit: { amount: '500.05', vouchers: 2 },
          closing: { amount: '12345678901914.60', side: 'DR' },
          cancelledPairs: 1,
          openingNote: null,
        },
        closingPctOfLimit: '24691357804',
        bills: {
          asOn: '2026-09-25',
          side: 'RECEIVABLE',
          pendingCount: 0,
          pendingAmount: '0.00',
          overdueCount: 0,
          overdueAmount: '0.00',
          oldestOverdueDays: null,
          differenceFromClosing: '12345678901914.60',
        },
        typesInPeriod: [
          { voucherTypeId: 3, name: 'Sales Bill', short: 'Bil', count: 4 },
          { voucherTypeId: 12, name: 'Receipt (Bill-wise)', short: 'Rct', count: 2 },
        ],
      });
    });

    it('binds the period as YYYY-MM-DD text, never as a JS Date', async () => {
      await service.header(range);

      const values = valuesOf(db.handlers.totals);
      expect(values).toEqual(
        expect.arrayContaining([COMPANY_ID, LEDGER_ID, YEAR, '2026-08-01', '2026-09-25']),
      );
      expect(values.some((value) => value instanceof Date)).toBe(false);
      expect(textOfCall(db.handlers.totals)).toContain('av_voucher_date < ?::date');
    });

    it('shows a balance that went credit as CR, never with a minus sign', async () => {
      db.handlers.totals.mockReturnValue([
        { op: D('-200'), before: D(0), dr: D(0), cr: D('300'), dr_n: 0n, cr_n: 1n },
      ]);

      const { period } = await service.header(range);

      expect(period.opening).toEqual({ amount: '200.00', side: 'CR' });
      expect(period.closing).toEqual({ amount: '500.00', side: 'CR' });
    });

    it.each([
      ['a branch view of a company-level-only opening', BRANCH_ID, 0n, 2n, 'COMPANY_LEVEL_ONLY'],
      ['a branch with an opening of its own', BRANCH_ID, 1n, 2n, null],
      ['All branches', undefined, 0n, 2n, null],
    ])('notes %s', async (_label, branchId, branchRows, companyRows, note) => {
      db.handlers.openingOf.mockReturnValue([
        { amt: D(0), branch_rows: branchRows, company_rows: companyRows },
      ]);

      const { period } = await service.header({ ...range, branchId });

      expect(period.openingNote).toBe(note);
    });

    it('describes a supplier and a plain ledger by what they have', async () => {
      db.handlers.facts.mockReturnValueOnce([
        {
          led_id: LEDGER_ID,
          led_name: 'Acme Supplies',
          acc_group_name: null,
          acc_group_nature: null,
          led_is_bill_by_bill: null,
          led_gstin_no: '   ',
          led_phone1: ' 0484 ',
          led_whatsapp_no: null,
          cus_credit_days: null,
          cus_credit_amt_limit: null,
          sup_credit_days: 45,
        },
      ]);

      const { ledger } = await service.header(range);

      expect(ledger).toMatchObject({
        isBillByBill: false,
        gstin: null,
        mobile: '0484',
        creditDays: 45,
        creditLimit: null,
      });
    });

    it('counts the cancelled pairs with both halves inside the period', async () => {
      await service.header(range);

      const text = textOfCall(db.handlers.kindStats);
      expect(text).toContain("CASE WHEN hk.status = 'CANCELLED' THEN 'CANCELLED'");
      expect(text).toContain("WHEN hk.orig_id IS NOT NULL THEN 'REVERSAL'");
    });
  });

  // ── vouchers ──────────────────────────────────────────────────────────────
  describe('vouchers', () => {
    it('pages 200 rows from the first, keeping cancelled pairs, by default', async () => {
      await service.vouchers(range);

      const values = valuesOf(db.handlers.core);
      expect(values.slice(-3)).toEqual([true, 200, 0]);
      expect(textOfCall(db.handlers.core)).toContain('LIMIT ? OFFSET ?');
    });

    it('skips the earlier pages and hides cancelled pairs when asked', async () => {
      await service.vouchers({ ...range, page: 3, pageSize: 50, includeCancelled: false });

      expect(valuesOf(db.handlers.core).slice(-3)).toEqual([false, 50, 100]);
    });

    it('decorates each row with its particulars, narration, bill refs and running balance', async () => {
      db.handlers.core.mockReturnValue([
        coreRow({ remarks: '  ', usr_refno: ' INV-77 ', created_by_name: null }),
      ]);
      db.handlers.legs.mockReturnValue([
        legRow(),
        legRow({
          row_no: 2,
          dr_cr: 'CR',
          ledger_id: SALES_ID,
          ledger_name: 'Sales',
          amount: D('1000'),
        }),
        legRow({
          row_no: 3,
          dr_cr: 'CR',
          ledger_id: GST_ID,
          ledger_name: 'Output GST',
          amount: D('180'),
        }),
      ]);
      db.handlers.billRefs.mockReturnValue([
        { vid: V1, vyr: YEAR, ref: 'SB00012', due: day('2026-09-04'), raised: true },
      ]);

      const result = await service.vouchers(range);

      expect(result.rows).toEqual([
        {
          voucherId: V1,
          accYear: YEAR,
          branchId: BRANCH_ID,
          branchName: 'Main',
          date: '2026-08-05',
          voucherTypeId: 7,
          voucherTypeName: 'Sales',
          voucherTypeShort: 'SB',
          voucherNo: 'SB00012',
          status: 'POSTED',
          rowKind: 'NORMAL',
          pairOutsideRange: false,
          particulars: null,
          asPerDetails: true,
          legCount: 3,
          narration: 'INV-77',
          billRefs: ['SB00012 due 04-09'],
          debit: '1180.00',
          credit: '0.00',
          balance: { amount: '6180.00', side: 'DR' },
          createdBy: USER_ID,
          src: { module: 'SALES', docType: 'SALE_BILL', docId: 'doc-1' },
          mainLedger: { ledgerId: SALES_ID, name: 'Sales' },
          moreLedgers: 1,
          open: {
            voucherId: V1,
            accYear: YEAR,
            branchId: BRANCH_ID,
            baseTypeCode: null,
            baseMenuId: null,
            baseInRegister: false,
            src: { module: 'SALES', docType: 'SALE_BILL', docId: 'doc-1' },
          },
          filterTypeId: 7,
        },
      ]);
      expect(result.page).toEqual({ page: 1, pageSize: 200, totalRows: 3 });
      expect(result.hiddenRows).toBe(0);
      expect(result.shownTotals).toEqual({ debit: '1180.00', credit: '0.00' });
    });

    it('brings forward the balance before the first row and carries the last row’s', async () => {
      db.handlers.core.mockReturnValue([
        coreRow({ vid: V1, net: D('1180'), running: D('6180') }),
        coreRow({ vid: V2, net: D('-500'), running: D('5680') }),
      ]);

      const result = await service.vouchers(range);

      expect(result.broughtForward).toEqual({ amount: '5000.00', side: 'DR' });
      expect(result.carriedForward).toEqual({ amount: '5680.00', side: 'DR' });
    });

    it.each([
      ['page 1 of an empty range brings and carries the opening', 1, '5000.00'],
      ['a page past the end brings and carries the closing', 4, '5680.00'],
    ])('%s', async (_label, page, amount) => {
      db.handlers.countRows.mockReturnValue([{ n: 2n, all_rows: 2n, dr: D('1180'), cr: D('500') }]);

      const result = await service.vouchers({ ...range, page });

      expect(result.rows).toEqual([]);
      expect(result.broughtForward).toEqual({ amount, side: 'DR' });
      expect(result.carriedForward).toEqual({ amount, side: 'DR' });
      expect(result.page.totalRows).toBe(2);
      expect(db.handlers.legs).not.toHaveBeenCalled();
    });

    it('counts a page past the end with the same cancelled-pair filter', async () => {
      await service.vouchers({ ...range, page: 9, includeCancelled: false });

      expect(textOfCall(db.handlers.countRows)).toContain(
        "NOT (k.kind <> 'NORMAL' AND k.pair_inside)",
      );
      expect(valuesOf(db.handlers.countRows).at(-1)).toBe(false);
    });

    it('marks a lone half of a cancel pair as reaching outside the range', async () => {
      db.handlers.core.mockReturnValue([
        coreRow({ kind: 'CANCELLED', status: 'CANCELLED', pair_inside: false }),
        coreRow({ vid: V2, kind: 'REVERSAL', pair_inside: true }),
      ]);

      const { rows } = await service.vouchers(range);

      expect(rows.map((row) => [row.rowKind, row.pairOutsideRange])).toEqual([
        ['CANCELLED', true],
        ['REVERSAL', false],
      ]);
    });

    it('reads no bill refs when told not to, and inlines the legs when asked', async () => {
      db.handlers.core.mockReturnValue([coreRow()]);
      db.handlers.legs.mockReturnValue([
        legRow(),
        legRow({ row_no: 2, dr_cr: 'CR ', ledger_id: CASH_ID, ledger_name: 'Cash' }),
      ]);

      const { rows } = await service.vouchers({ ...range, withBillRefs: false, withLegs: true });

      expect(db.handlers.billRefs).not.toHaveBeenCalled();
      expect(rows[0].billRefs).toEqual([]);
      expect(rows[0].legs).toEqual([
        {
          rowNo: 1,
          side: 'DR',
          ledgerId: LEDGER_ID,
          ledgerName: 'Ravi Stores',
          amount: '1180.00',
          role: 'PARTY',
          isThisLedger: true,
          remarks: null,
        },
        expect.objectContaining({ rowNo: 2, side: 'CR', ledgerId: CASH_ID, isThisLedger: false }),
      ]);
    });

    it('leaves the legs out of a row unless asked', async () => {
      db.handlers.core.mockReturnValue([coreRow()]);

      const { rows } = await service.vouchers(range);

      expect(rows[0]).not.toHaveProperty('legs');
    });

    it('reads the legs of every row on the page in one statement', async () => {
      db.handlers.core.mockReturnValue([coreRow({ vid: V1 }), coreRow({ vid: V2 })]);

      await service.vouchers(range);

      expect(db.handlers.legs).toHaveBeenCalledTimes(1);
      expect(valuesOf(db.handlers.legs)).toEqual([V1, YEAR, V2, YEAR]);
    });
  });

  // ── particulars (§8) ──────────────────────────────────────────────────────
  describe('particulars', () => {
    const particularsFor = async (legs: Record<string, unknown>[]) => {
      db.handlers.core.mockReturnValue([coreRow()]);
      db.handlers.legs.mockReturnValue(legs.map((leg) => legRow(leg)));
      const { rows } = await service.vouchers(range);
      return [rows[0].particulars, rows[0].asPerDetails];
    };

    it('names the opposite ledger every one of this ledger’s legs points at', async () => {
      await expect(
        particularsFor([
          { opp_ledger_id: CASH_ID, opp_ledger_name: 'Cash' },
          { row_no: 2, opp_ledger_id: CASH_ID, opp_ledger_name: 'Cash' },
          { row_no: 3, dr_cr: 'CR', ledger_id: CASH_ID, ledger_name: 'Cash' },
        ]),
      ).resolves.toEqual(['Cash', false]);
    });

    it('names the one ledger on the opposite side when the legs name none', async () => {
      await expect(
        particularsFor([
          {},
          { row_no: 2, dr_cr: 'CR ', ledger_id: SALES_ID, ledger_name: 'Sales' },
          { row_no: 3, dr_cr: 'CR', ledger_id: SALES_ID, ledger_name: 'Sales' },
        ]),
      ).resolves.toEqual(['Sales', false]);
    });

    it.each([
      [
        'two ledgers on the opposite side',
        [
          {},
          { row_no: 2, dr_cr: 'CR', ledger_id: SALES_ID, ledger_name: 'Sales' },
          { row_no: 3, dr_cr: 'CR', ledger_id: GST_ID, ledger_name: 'Output GST' },
        ],
      ],
      [
        'this ledger on both sides',
        [
          {},
          { row_no: 2, dr_cr: 'CR' },
          { row_no: 3, dr_cr: 'CR', ledger_id: CASH_ID, ledger_name: 'Cash' },
        ],
      ],
      ['no leg of this ledger at all', [{ ledger_id: CASH_ID }]],
    ])('says "as per details" for %s', async (_label, legs) => {
      await expect(particularsFor(legs)).resolves.toEqual([null, true]);
    });
  });

  // ── bill refs (§8) ────────────────────────────────────────────────────────
  describe('bill refs', () => {
    it('lists each bill once, settled ones bare and the raised one with its due date', async () => {
      db.handlers.core.mockReturnValue([coreRow({ vid: V1 }), coreRow({ vid: V3 })]);
      db.handlers.billRefs.mockReturnValue([
        { vid: V1, vyr: YEAR, ref: 'SB00007', due: null, raised: false },
        { vid: V1, vyr: YEAR, ref: 'SB00007', due: null, raised: false },
        { vid: V1, vyr: YEAR, ref: null, due: null, raised: false },
        { vid: V1, vyr: YEAR, ref: 'SB00009', due: null, raised: true },
        { vid: V3, vyr: YEAR, ref: 'SB00012', due: day('2026-12-31'), raised: true },
      ]);

      const { rows } = await service.vouchers(range);

      expect(rows.map((row) => row.billRefs)).toEqual([
        ['SB00007', 'SB00009'],
        ['SB00012 due 31-12'],
      ]);
      expect(valuesOf(db.handlers.billRefs)).toEqual([
        V1,
        YEAR,
        V3,
        YEAR,
        LEDGER_ID,
        V1,
        YEAR,
        V3,
        YEAR,
        LEDGER_ID,
      ]);
      expect(textOfCall(db.handlers.billRefs)).toContain('HAVING SUM(a.abj_amount) <> 0');
    });
  });

  // ── voucherLegs ───────────────────────────────────────────────────────────
  describe('voucherLegs', () => {
    const legsQuery = { companyId: COMPANY_ID, accYear: YEAR, voucherId: V1, ledgerId: LEDGER_ID };

    it('refuses 404 VOUCHER_NOT_FOUND when the voucher has no leg on the ledger', async () => {
      db.handlers.voucherHeader.mockReturnValue([
        { refno: 'RCT0004', vdate: day('2026-08-10'), status: 'POSTED' },
      ]);
      db.handlers.legs.mockReturnValue([legRow({ ledger_id: CASH_ID, ledger_name: 'Cash' })]);

      const refusal = await refusalOf(service.voucherLegs(legsQuery));

      expect(refusal.status).toBe(404);
      expect(JSON.stringify(refusal.body)).toContain(LEDGER_STATEMENT_ERROR.VOUCHER_NOT_FOUND);
    });

    it('answers every leg of the voucher, marking this ledger’s', async () => {
      db.handlers.voucherHeader.mockReturnValue([
        { refno: 'RCT0004', vdate: day('2026-08-10'), status: 'POSTED' },
      ]);
      db.handlers.legs.mockReturnValue([
        legRow({ dr_cr: 'CR', amount: D('500') }),
        legRow({
          row_no: 2,
          dr_cr: 'DR',
          ledger_id: CASH_ID,
          ledger_name: 'Cash',
          amount: D('500'),
        }),
      ]);

      await expect(service.voucherLegs(legsQuery)).resolves.toEqual({
        voucherId: V1,
        accYear: YEAR,
        voucherNo: 'RCT0004',
        date: '2026-08-10',
        status: 'POSTED',
        legs: [
          expect.objectContaining({ rowNo: 1, side: 'CR', amount: '500.00', isThisLedger: true }),
          expect.objectContaining({
            rowNo: 2,
            side: 'DR',
            ledgerName: 'Cash',
            isThisLedger: false,
          }),
        ],
        head: {
          typeName: null,
          typeShort: null,
          status: 'POSTED',
          branchName: null,
          createdBy: null,
          createdAt: null,
          narration: null,
          dueDate: null,
        },
        items: [],
        ratesHidden: false,
        ratesHiddenReason: null,
        bill: null,
        settles: [],
      });
      expect(valuesOf(db.handlers.voucherHeader)).toEqual([V1, YEAR, COMPANY_ID]);
      expect(db.handlers.items).not.toHaveBeenCalled();
      expect(db.handlers.settledBy).not.toHaveBeenCalled();
    });

    it('answers 404 for a voucher this company does not have', async () => {
      const refusal = await refusalOf(service.voucherLegs(legsQuery));

      expect(refusal).toEqual({
        status: 404,
        body: {
          success: false,
          message: 'Voucher not found',
          errors: [
            {
              field: 'voucherId',
              code: LEDGER_STATEMENT_ERROR.VOUCHER_NOT_FOUND,
              message: `No voucher ${V1} in ${YEAR} for this company`,
            },
          ],
        },
      });
      expect(db.handlers.legs).not.toHaveBeenCalled();
    });
  });

  // ── daily ─────────────────────────────────────────────────────────────────
  describe('daily', () => {
    it('answers one row per day with movement, between the opening and the closing', async () => {
      db.handlers.daily.mockReturnValue([
        { d: day('2026-08-05'), dr: D('1180'), cr: D(0), n: 1n, closing: D('6180') },
        { d: day('2026-08-10'), dr: D(0), cr: D('7000'), n: 2n, closing: D('-820') },
      ]);

      await expect(service.daily(range)).resolves.toEqual({
        opening: { amount: '5000.00', side: 'DR' },
        days: [
          {
            date: '2026-08-05',
            debit: '1180.00',
            credit: '0.00',
            vouchers: 1,
            closing: { amount: '6180.00', side: 'DR' },
          },
          {
            date: '2026-08-10',
            debit: '0.00',
            credit: '7000.00',
            vouchers: 2,
            closing: { amount: '820.00', side: 'CR' },
          },
        ],
        closing: { amount: '5680.00', side: 'DR' },
      });
      const values = valuesOf(db.handlers.daily);
      expect(values).toEqual(expect.arrayContaining(['2026-08-01', '2026-09-25']));
      expect(values.some((value) => value instanceof Date)).toBe(false);
    });

    it('checks the range before reading the days', async () => {
      await refusalOf(service.daily({ ...range, toDate: '2027-04-01' }));

      expect(db.handlers.daily).not.toHaveBeenCalled();
    });
  });

  // ── monthly ───────────────────────────────────────────────────────────────
  describe('monthly', () => {
    afterEach(() => jest.useRealTimers());

    it('takes the hidden cancelled pairs out of each month with includeCancelled=false only', async () => {
      db.handlers.monthly.mockReturnValue([{ mon: '2026-05', dr: D('1000'), cr: D('400'), net: D('600') }]);
      // The shown rows' figures, as /vouchers with the Cancelled tick off (the pair of 300 left out).
      db.handlers.shownMonths.mockReturnValue([{ mon: '2026-05', dr: D('700'), cr: D('100') }]);

      const off = await service.monthly({ ...scope, includeCancelled: false });
      expect(off.months[1]).toMatchObject({ month: '2026-05', debit: '700.00', credit: '100.00' });
      expect(off.closing).toEqual({ amount: '5600.00', side: 'DR' });
      const text = textOfCall(db.handlers.shownMonths);
      expect(text).toContain("WHERE true AND (?::boolean OR NOT (k.kind <> 'NORMAL' AND k.pair_inside))");
      expect(valuesOf(db.handlers.shownMonths)).toContain(false);

      db.handlers.shownMonths.mockClear();
      const on = await service.monthly(scope);
      expect(on.months[1]).toMatchObject({ debit: '1000.00', credit: '400.00' });
      expect(db.handlers.shownMonths).not.toHaveBeenCalled();
    });

    it('answers all twelve months, the empty ones at zero, with a running closing', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      jest.setSystemTime(new Date('2026-10-15T06:00:00.000Z'));
      db.handlers.monthly.mockReturnValue([
        { mon: '2026-05', dr: D('1000'), cr: D(0), net: D('1000') },
        { mon: '2026-08', dr: D('1180'), cr: D('7000'), net: D('-5820') },
      ]);

      const result = await service.monthly(scope);

      expect(result.months).toHaveLength(12);
      expect(result.months.map((m) => m.month)).toEqual([
        '2026-04',
        '2026-05',
        '2026-06',
        '2026-07',
        '2026-08',
        '2026-09',
        '2026-10',
        '2026-11',
        '2026-12',
        '2027-01',
        '2027-02',
        '2027-03',
      ]);
      expect(result.opening).toEqual({ amount: '5000.00', side: 'DR' });
      expect(result.months[0]).toEqual({
        month: '2026-04',
        debit: '0.00',
        credit: '0.00',
        closing: { amount: '5000.00', side: 'DR' },
        isFuture: false,
      });
      expect(result.months[1].closing).toEqual({ amount: '6000.00', side: 'DR' });
      expect(result.months[4]).toMatchObject({
        debit: '1180.00',
        credit: '7000.00',
        closing: { amount: '180.00', side: 'DR' },
      });
      expect(result.months.filter((m) => m.isFuture).map((m) => m.month)[0]).toBe('2026-11');
      expect(result.closing).toEqual({ amount: '180.00', side: 'DR' });
    });

    it('reads the whole year up to its last day, with no date range to check', async () => {
      await service.monthly(scope);

      expect(valuesOf(db.handlers.monthly)).toEqual(expect.arrayContaining(['2027-03-31']));
    });
  });

  // ── export ────────────────────────────────────────────────────────────────
  describe('export', () => {
    it('answers the header, every row and both forwards, unpaged', async () => {
      db.handlers.core.mockReturnValue([coreRow()]);

      const result = await service.export(range);

      expect(valuesOf(db.handlers.core).slice(-3)).toEqual([true, 20_001, 0]);
      expect(result).toMatchObject({
        ledger: { ledgerId: LEDGER_ID },
        period: { fromDate: '2026-08-01', toDate: '2026-09-25' },
        broughtForward: { amount: '5000.00', side: 'DR' },
        carriedForward: { amount: '6180.00', side: 'DR' },
        totalRows: 1,
      });
      expect(result.rows).toHaveLength(1);
    });

    it('takes both forwards from the first and last shown row, as /vouchers does under a type filter', async () => {
      db.handlers.core.mockReturnValue([
        coreRow({ net: D('300'), running: D('5300') }),
        coreRow({ net: D('200'), running: D('9000') }),
      ]);

      db.handlers.typeIds.mockReturnValue([{ id: 3 }]);

      const result = await service.export({ ...range, voucherTypeIds: '3' });

      expect(result.broughtForward).toEqual({ amount: '5000.00', side: 'DR' });
      expect(result.carriedForward).toEqual({ amount: '9000.00', side: 'DR' });
    });

    it('refuses a range over 20 000 vouchers with 422 RANGE_TOO_LARGE and the true count', async () => {
      const row = coreRow({ total_rows: 25_000n });
      db.handlers.core.mockReturnValue(Array.from({ length: 20_001 }, () => row));

      const refusal = await refusalOf(service.export(range));

      expect(refusal).toEqual({
        status: 422,
        body: {
          success: false,
          message: 'Range too large',
          errors: [
            {
              field: 'fromDate',
              code: LEDGER_STATEMENT_ERROR.RANGE_TOO_LARGE,
              count: 25_000,
              message:
                '25000 vouchers in this range — the export stops at 20000. Narrow the dates.',
            },
          ],
        },
      });
      expect(db.handlers.legs).not.toHaveBeenCalled();
    });

    it('exports exactly 20 000 vouchers', async () => {
      const row = coreRow({ total_rows: 20_000n });
      db.handlers.core.mockReturnValue(Array.from({ length: 20_000 }, () => row));

      await expect(service.export(range)).resolves.toMatchObject({ totalRows: 20_000 });
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  //  Redesign 2026-12-15 (plan-ledger-statement-2026-12-15 §5.3)
  // ════════════════════════════════════════════════════════════════════════

  const codeOf = (refusal: { body: unknown }) =>
    (refusal.body as { errors: { code: string; field: string; message: string }[] }).errors[0];

  // ── LS-02 the picker ──────────────────────────────────────────────────────
  describe('ledgers around (2026-12-15 walk)', () => {
    const NEXT = '019c6f6c-be87-7a11-8905-36092c46b201';
    const PREV = '019c6f6c-be87-7a11-8905-36092c46b202';
    const GROUP = '019c6f6c-be87-7a11-8905-36092c46b203';

    it('answers prev and next of the anchor in its own group, keyset on (name, id)', async () => {
      db.handlers.anchor.mockReturnValue([{ led_name: 'Mid', led_group_id: GROUP }]);
      db.handlers.walkPrev.mockReturnValue([{ led_id: PREV, led_name: 'Lo' }]);
      db.handlers.walkNext.mockReturnValue([{ led_id: NEXT, led_name: 'Hi' }]);
      await expect(service.ledgers({ companyId: COMPANY_ID, around: LEDGER_ID })).resolves.toEqual({
        items: [],
        neighbours: { prev: { ledgerId: PREV, name: 'Lo' }, next: { ledgerId: NEXT, name: 'Hi' } },
      });
      expect(valuesOf(db.handlers.walkNext)).toContain(GROUP);
      expect(db.handlers.picker).not.toHaveBeenCalled();
    });

    it('uses groupId when given and answers null at the ends', async () => {
      db.handlers.anchor.mockReturnValue([{ led_name: 'Mid', led_group_id: GROUP }]);
      const other = '019c6f6c-be87-7a11-8905-36092c46b204';
      const r = await service.ledgers({ companyId: COMPANY_ID, around: LEDGER_ID, groupId: other });
      expect(r.neighbours).toEqual({ prev: null, next: null });
      expect(valuesOf(db.handlers.walkPrev)).toContain(other);
    });

    it('answers null neighbours for an unknown anchor', async () => {
      const r = await service.ledgers({ companyId: COMPANY_ID, around: LEDGER_ID });
      expect(r.neighbours).toEqual({ prev: null, next: null });
      expect(db.handlers.walkPrev).not.toHaveBeenCalled();
    });
  });

  describe('ledgers (2026-12-15)', () => {
    afterEach(() => jest.useRealTimers());

    it('adds the customer code, area and the mobile, falling back to the WhatsApp number', async () => {
      db.handlers.picker.mockReturnValue([
        {
          led_id: LEDGER_ID,
          led_name: 'Ravi Stores',
          led_group_id: 'g1',
          acc_group_name: 'Musiri',
          led_is_bill_by_bill: true,
          led_company_id: COMPANY_ID,
          led_is_deleted: false,
          cus_code: ' SMS-0142 ',
          arm_name: 'Musiri',
          led_phone1: '  ',
          led_whatsapp_no: '9843021177',
        },
      ]);

      const { items } = await service.ledgers({ companyId: COMPANY_ID });

      expect(items[0]).toMatchObject({ code: 'SMS-0142', area: 'Musiri', mobile: '9843021177' });
      expect(items[0]).not.toHaveProperty('balance');
      expect(db.handlers.balances).not.toHaveBeenCalled();
    });

    it('searches the customer code too', async () => {
      await service.ledgers({ companyId: COMPANY_ID, search: 'SMS-0142' });

      const text = textOfCall(db.handlers.picker);
      expect(text).toContain('LEFT JOIN sales.customers c ON c.cus_id = l.led_id');
      expect(text).toContain('fixed.fn_search_norm(c.cus_code)');
    });

    it('refuses withBalance without a year, 400 YEAR_UNKNOWN, before reading a ledger', async () => {
      const refusal = await refusalOf(service.ledgers({ companyId: COMPANY_ID, withBalance: true }));

      expect(refusal.status).toBe(400);
      expect(codeOf(refusal)).toEqual({
        field: 'accYear',
        code: LEDGER_STATEMENT_ERROR.YEAR_UNKNOWN,
        message: 'Balances need the year: send accYear with withBalance=true.',
      });
      expect(db.handlers.picker).not.toHaveBeenCalled();
    });

    it('refuses withBalance for a year the company does not have', async () => {
      db.handlers.fiscalYear.mockReturnValue([]);

      const refusal = await refusalOf(
        service.ledgers({ companyId: COMPANY_ID, withBalance: true, accYear: YEAR }),
      );

      expect(codeOf(refusal).code).toBe(LEDGER_STATEMENT_ERROR.YEAR_UNKNOWN);
      expect(db.handlers.picker).not.toHaveBeenCalled();
    });

    it('reads the page’s balances in one statement, up to today (IST) inside the year', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      // 20:00 UTC on 14/12 is already 15/12 in IST.
      jest.setSystemTime(new Date('2026-12-14T20:00:00.000Z'));
      db.handlers.picker.mockReturnValue([
        { led_id: LEDGER_ID, led_name: 'Ravi Stores', led_company_id: COMPANY_ID },
        { led_id: CASH_ID, led_name: 'Cash', led_company_id: null },
      ]);
      db.handlers.balances.mockReturnValue([
        { ledger_id: LEDGER_ID, bal: D('12928') },
        { ledger_id: CASH_ID, bal: D('-40.5') },
      ]);

      const { items } = await service.ledgers({
        companyId: COMPANY_ID,
        withBalance: true,
        accYear: YEAR,
      });

      expect(items.map((i) => i.balance)).toEqual([
        { amount: '12928.00', side: 'DR' },
        { amount: '40.50', side: 'CR' },
      ]);
      expect(db.handlers.balances).toHaveBeenCalledTimes(1);
      const values = valuesOf(db.handlers.balances);
      expect(values).toEqual(expect.arrayContaining(['2026-12-15', [LEDGER_ID, CASH_ID]]));
      // All branches: the branch parameter is null (twice) in both fragments.
      expect(values.filter((v) => v === null)).toHaveLength(4);
    });

    it('stops the balance at the year end for a past year, and lists 0.00 DR for no movement', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      jest.setSystemTime(new Date('2027-06-01T06:00:00.000Z'));
      db.handlers.picker.mockReturnValue([{ led_id: LEDGER_ID, led_name: 'Ravi Stores' }]);

      const { items } = await service.ledgers({
        companyId: COMPANY_ID,
        withBalance: true,
        accYear: YEAR,
      });

      expect(valuesOf(db.handlers.balances)).toEqual(expect.arrayContaining(['2027-03-31']));
      expect(items[0].balance).toEqual({ amount: '0.00', side: 'DR' });
    });
  });

  // ── LS-03 / LS-04 / LS-05 the header ──────────────────────────────────────
  describe('header (2026-12-15)', () => {
    const facts = (overrides: Record<string, unknown>) =>
      db.handlers.facts.mockReturnValue([
        {
          ...(db.handlers.facts.getMockImplementation()?.({ text: '', values: [] })?.[0] as object),
          ...overrides,
        },
      ]);

    it.each([
      ['the ledger’s own language', 'ta', 'en', 'ta'],
      ['the company default when the ledger has none', null, 'ta', 'ta'],
      ['English when neither says', null, null, 'en'],
      ['English for a language it does not know', 'hi', null, 'en'],
    ])('takes %s', async (_label, own, company, lang) => {
      facts({ led_wa_lang: own, default_lang: company });

      const { ledger } = await service.header(range);

      expect(ledger.waLang).toBe(lang);
    });

    it('reads the company’s whatsapp.default_language in the same statement', async () => {
      await service.header(range);

      const text = textOfCall(db.handlers.facts);
      expect(text).toContain('public.fn_app_settings_effective(?::uuid, NULL::uuid, NULL::uuid, NULL::uuid)');
      expect(text).toContain("e.out_asd_key = 'whatsapp.default_language'");
      expect(text).toContain('pg.acc_group_id = g.acc_group_parent_id');
    });

    it('says WhatsApp is off, and falls back from the WhatsApp number to the phone', async () => {
      facts({ wa_off: true, led_whatsapp_no: ' ', led_phone1: ' 0431-2412345 ' });

      const { ledger } = await service.header(range);

      expect(ledger).toMatchObject({ waOff: true, whatsappNo: '0431-2412345' });
    });

    it('says WhatsApp is off when only the number typed STOP', async () => {
      facts({ led_whatsapp_no: '98650 11111' });
      db.handlers.numberStopped.mockReturnValue([{ stopped: true }]);

      const { ledger } = await service.header(range);

      expect(ledger.waOff).toBe(true);
      expect(valuesOf(db.handlers.numberStopped)).toContain('919865011111');
    });

    it.each([
      ['rounds the share half up', D('12928'), D('50000'), '26'],
      ['rounds .5 up', D('125'), D('1000'), '13'],
      ['answers 0 for a zero closing', D('0'), D('50000'), '0'],
      ['is null on a credit closing', D('-500'), D('50000'), null],
      ['is null with a zero limit', D('500'), D('0'), null],
    ])('closingPctOfLimit %s', async (_label, closing, limit, pct) => {
      db.handlers.totals.mockReturnValue([
        { op: closing, before: D(0), dr: D(0), cr: D(0), dr_n: 0n, cr_n: 0n },
      ]);
      facts({ cus_credit_amt_limit: limit });

      const result = await service.header(range);

      expect(result.closingPctOfLimit).toBe(pct);
    });

    it('has no share for a ledger that is not a customer', async () => {
      facts({ is_customer: false, cus_credit_days: null, cus_credit_amt_limit: null });

      await expect(service.header(range)).resolves.toMatchObject({ closingPctOfLimit: null });
    });

    it('has no pending-bills tile for a ledger that is not bill by bill', async () => {
      facts({ led_is_bill_by_bill: false });

      const result = await service.header(range);

      expect(result.bills).toBeNull();
      expect(db.handlers.pendingBills).not.toHaveBeenCalled();
    });

    it('reads Party Outstanding’s figures as on the To date, for this party alone', async () => {
      db.handlers.totals.mockReturnValue([
        { op: D('12928'), before: D(0), dr: D(0), cr: D(0), dr_n: 0n, cr_n: 0n },
      ]);
      db.handlers.pendingBills.mockReturnValue([
        { n: 4n, amt: D('11200'), od_n: 2n, od_amt: D('6120'), oldest: 38 },
      ]);

      const { bills } = await service.header({ ...range, branchId: BRANCH_ID });

      expect(bills).toEqual({
        asOn: '2026-09-25',
        side: 'RECEIVABLE',
        pendingCount: 4,
        pendingAmount: '11200.00',
        overdueCount: 2,
        overdueAmount: '6120.00',
        oldestOverdueDays: 38,
        differenceFromClosing: '1728.00',
      });
      const text = textOfCall(db.handlers.pendingBills);
      // billsWith's CTE chain, reading its `o`.
      expect(text).toContain('WITH RECURSIVE grp(id) AS');
      expect(text).toContain('FROM o');
      const values = valuesOf(db.handlers.pendingBills);
      expect(values).toEqual(
        expect.arrayContaining([COMPANY_ID, LEDGER_ID, BRANCH_ID, '2026-09-25', YEAR, 'DR']),
      );
      expect(values.some((value) => value instanceof Date)).toBe(false);
    });

    it.each([
      ['a supplier', { is_customer: false, is_supplier: true, cus_credit_days: null, cus_credit_amt_limit: null }, D('100'), 'PAYABLE'],
      ['a party that is both, owing us', { is_supplier: true }, D('100'), 'RECEIVABLE'],
      ['a party that is both, owed by us', { is_supplier: true }, D('-100'), 'PAYABLE'],
      ['a plain ledger of an Assets group', { is_customer: false, cus_credit_days: null, cus_credit_amt_limit: null, acc_group_nature: 'Assets' }, D('-1'), 'RECEIVABLE'],
      ['a plain ledger of a Liabilities group', { is_customer: false, cus_credit_days: null, cus_credit_amt_limit: null, acc_group_nature: 'Liabilities' }, D('1'), 'PAYABLE'],
    ])('reads the tile of %s on its side', async (_label, overrides, closing, side) => {
      db.handlers.totals.mockReturnValue([
        { op: closing, before: D(0), dr: D(0), cr: D(0), dr_n: 0n, cr_n: 0n },
      ]);
      facts(overrides);

      const { bills } = await service.header(range);

      expect(bills?.side).toBe(side);
      expect(valuesOf(db.handlers.pendingBills)).toEqual(
        expect.arrayContaining([side === 'PAYABLE' ? 'CR' : 'DR']),
      );
    });

    it('signs the difference to the owed side: a supplier’s credit closing is positive', async () => {
      db.handlers.totals.mockReturnValue([
        { op: D('-9000'), before: D(0), dr: D(0), cr: D(0), dr_n: 0n, cr_n: 0n },
      ]);
      facts({ is_customer: false, is_supplier: true, cus_credit_days: null, cus_credit_amt_limit: null });
      db.handlers.pendingBills.mockReturnValue([
        { n: 1n, amt: D('9500'), od_n: 0n, od_amt: D(0), oldest: 0 },
      ]);

      const { bills } = await service.header(range);

      expect(bills).toMatchObject({
        side: 'PAYABLE',
        differenceFromClosing: '-500.00',
        oldestOverdueDays: null,
      });
    });

    it('lists the types with a row in the period from the same pass as the cancelled pairs', async () => {
      db.handlers.kindStats.mockReturnValue([
        { vtype_id: 3, name: 'Sales Bill', short: 'Bil', n: 142n, pairs: 2n },
        { vtype_id: 23, name: 'Reversal', short: 'Rev', n: 2n, pairs: 0n },
      ]);

      const result = await service.header(range);

      expect(result.period.cancelledPairs).toBe(2);
      expect(result.typesInPeriod).toEqual([
        { voucherTypeId: 3, name: 'Sales Bill', short: 'Bil', count: 142 },
        { voucherTypeId: 23, name: 'Reversal', short: 'Rev', count: 2 },
      ]);
      expect(textOfCall(db.handlers.kindStats)).toContain('ORDER BY COUNT(*) DESC');
    });
  });

  // ── LS-06 the type filter ─────────────────────────────────────────────────
  describe('voucherTypeIds (2026-12-15)', () => {
    it('hides the other types after the running balance, binding the picked ids', async () => {
      db.handlers.typeIds.mockReturnValue([{ id: 3 }, { id: 12 }]);
      db.handlers.core.mockReturnValue([
        coreRow({ total_rows: 2n, all_rows: 14n, shown_dr: D('486320'), shown_cr: D('481842') }),
      ]);

      const result = await service.vouchers({ ...range, voucherTypeIds: '3,12,3' });

      expect(valuesOf(db.handlers.typeIds)).toEqual([[3, 12]]);
      const text = textOfCall(db.handlers.core);
      // The window is taken in w0, over every row; the filter is applied in w.
      expect(text).toMatch(/w0 AS \( SELECT f\.\*, .*SUM\(f\.net\) OVER .*COUNT\(\*\) OVER \(\) AS all_rows FROM f\)/);
      expect(text).toContain('FROM w0 WHERE w0.ftype_id = ANY(?::int[])');
      expect(valuesOf(db.handlers.core).slice(-4)).toEqual([true, [3, 12], 200, 0]);
      expect(result.hiddenRows).toBe(12);
      expect(result.shownTotals).toEqual({ debit: '486320.00', credit: '481842.00' });
      expect(result.page.totalRows).toBe(2);
    });

    it('binds no array and hides nothing without the filter', async () => {
      await service.vouchers(range);

      expect(textOfCall(db.handlers.core)).toContain('FROM w0 WHERE true');
      expect(db.handlers.typeIds).not.toHaveBeenCalled();
    });

    it('refuses an unknown id with 422 VOUCHER_TYPE_UNKNOWN before reading any row', async () => {
      db.handlers.typeIds.mockReturnValue([{ id: 3 }]);

      const refusal = await refusalOf(service.vouchers({ ...range, voucherTypeIds: '3,999' }));

      expect(refusal).toEqual({
        status: 422,
        body: {
          success: false,
          message: 'Voucher type not known',
          errors: [
            {
              field: 'voucherTypeIds',
              code: LEDGER_STATEMENT_ERROR.VOUCHER_TYPE_UNKNOWN,
              message:
                'One of the voucher types picked is not known. Open More filters (F8) and pick the types again.',
            },
          ],
        },
      });
      expect(db.handlers.core).not.toHaveBeenCalled();
    });

    it('refuses an id too big for a type without asking the database', async () => {
      const refusal = await refusalOf(service.export({ ...range, voucherTypeIds: '99999999999' }));

      expect(refusal.status).toBe(422);
      expect(db.handlers.typeIds).not.toHaveBeenCalled();
    });

    it('checks the range before the types', async () => {
      await refusalOf(service.vouchers({ ...range, toDate: '2027-04-01', voucherTypeIds: '3' }));

      expect(db.handlers.typeIds).not.toHaveBeenCalled();
    });

    it('counts a page with no row with the same filter', async () => {
      db.handlers.typeIds.mockReturnValue([{ id: 3 }]);
      db.handlers.countRows.mockReturnValue([
        { n: 5n, all_rows: 9n, dr: D('700'), cr: D('20') },
      ]);

      const result = await service.vouchers({ ...range, page: 9, voucherTypeIds: '3' });

      expect(textOfCall(db.handlers.countRows)).toContain(
        'COUNT(*) FILTER (WHERE k.ftype_id = ANY(?::int[])) AS n',
      );
      expect(result).toMatchObject({
        page: { totalRows: 5 },
        hiddenRows: 4,
        shownTotals: { debit: '700.00', credit: '20.00' },
      });
    });

    it('exports the shown rows with the same counts', async () => {
      db.handlers.typeIds.mockReturnValue([{ id: 3 }]);
      db.handlers.core.mockReturnValue([coreRow({ total_rows: 1n, all_rows: 3n })]);

      const result = await service.export({ ...range, voucherTypeIds: '3' });

      expect(result).toMatchObject({
        totalRows: 1,
        hiddenRows: 2,
        shownTotals: { debit: '1180.00', credit: '0.00' },
      });
      expect(result.rows[0]).toHaveProperty('open');
      expect(result).not.toHaveProperty('bills');
    });

    it('exports nothing but still says how many rows the filter hid', async () => {
      db.handlers.typeIds.mockReturnValue([{ id: 3 }]);
      db.handlers.countRows.mockReturnValue([{ n: 0n, all_rows: 6n, dr: D(0), cr: D(0) }]);

      const result = await service.export({ ...range, voucherTypeIds: '3' });

      expect(result).toMatchObject({ totalRows: 0, hiddenRows: 6 });
    });
  });

  // ── LS-07 main ledger ─────────────────────────────────────────────────────
  describe('mainLedger (2026-12-15)', () => {
    const mainFor = async (legs: Record<string, unknown>[]) => {
      db.handlers.core.mockReturnValue([coreRow()]);
      db.handlers.legs.mockReturnValue(legs.map((leg) => legRow(leg)));
      const { rows } = await service.vouchers(range);
      return [rows[0].mainLedger?.name ?? null, rows[0].moreLedgers];
    };
    const ROUND_ID = '019c6f6c-be87-7a11-8905-36092c46b109';

    it('names the largest credit of a sale bill, "Sales Account +2"', async () => {
      await expect(
        mainFor([
          {},
          { row_no: 2, dr_cr: 'CR', ledger_id: SALES_ID, ledger_name: 'Sales Account', amount: D('1000') },
          { row_no: 3, dr_cr: 'CR', ledger_id: GST_ID, ledger_name: 'Output CGST', amount: D('90') },
          { row_no: 4, dr_cr: 'CR', ledger_id: ROUND_ID, ledger_name: 'Output SGST', amount: D('90') },
        ]),
      ).resolves.toEqual(['Sales Account', 2]);
    });

    it('names the cash of a receipt, +0', async () => {
      await expect(
        mainFor([
          { dr_cr: 'CR', amount: D('500') },
          { row_no: 2, dr_cr: 'DR', ledger_id: CASH_ID, ledger_name: 'Cash', amount: D('500') },
        ]),
      ).resolves.toEqual(['Cash', 0]);
    });

    it('adds a ledger’s legs together and breaks a tie on the lowest row', async () => {
      await expect(
        mainFor([
          { amount: D('300') },
          { row_no: 2, dr_cr: 'CR', ledger_id: GST_ID, ledger_name: 'Second', amount: D('100') },
          { row_no: 3, dr_cr: 'CR', ledger_id: SALES_ID, ledger_name: 'First', amount: D('100') },
          { row_no: 4, dr_cr: 'CR', ledger_id: GST_ID, ledger_name: 'Second', amount: D('50') },
          { row_no: 5, dr_cr: 'CR', ledger_id: CASH_ID, ledger_name: 'Tied', amount: D('150') },
        ]),
      ).resolves.toEqual(['Second', 2]);
      await expect(
        mainFor([
          { amount: D('200') },
          { row_no: 2, dr_cr: 'CR', ledger_id: GST_ID, ledger_name: 'Row 2', amount: D('100') },
          { row_no: 3, dr_cr: 'CR', ledger_id: SALES_ID, ledger_name: 'Row 3', amount: D('100') },
        ]),
      ).resolves.toEqual(['Row 2', 1]);
    });

    it('looks only at the side opposite this ledger’s net (a journal)', async () => {
      await expect(
        mainFor([
          { dr_cr: 'CR', amount: D('1000') },
          { row_no: 2, dr_cr: 'DR', ledger_id: SALES_ID, ledger_name: 'Discount', amount: D('400') },
          { row_no: 3, dr_cr: 'CR', ledger_id: GST_ID, ledger_name: 'Big credit', amount: D('5000') },
          { row_no: 4, dr_cr: 'DR', ledger_id: CASH_ID, ledger_name: 'Bank', amount: D('5600') },
        ]),
      ).resolves.toEqual(['Bank', 2]);
    });

    it('looks at both sides when this ledger nets to zero', async () => {
      await expect(
        mainFor([
          { amount: D('100') },
          { row_no: 2, dr_cr: 'CR', amount: D('100') },
          { row_no: 3, dr_cr: 'CR', ledger_id: CASH_ID, ledger_name: 'Cash', amount: D('80') },
          { row_no: 4, dr_cr: 'DR', ledger_id: SALES_ID, ledger_name: 'Sales', amount: D('80') },
        ]),
      ).resolves.toEqual(['Cash', 1]);
    });

    it('is null, +0, when the voucher has no other ledger', async () => {
      await expect(mainFor([{}])).resolves.toEqual([null, 0]);
    });
  });

  // ── LS-08 the open block ──────────────────────────────────────────────────
  describe('open (2026-12-15)', () => {
    it('opens the row’s own voucher, with the root of its type', async () => {
      db.handlers.core.mockReturnValue([coreRow({ vtype_id: 68 })]);
      db.handlers.typeRoots.mockReturnValue([
        { id: 68, code: 'Bil', menu_id: null, in_register: false },
      ]);

      const { rows } = await service.vouchers(range);

      expect(rows[0].open).toEqual({
        voucherId: V1,
        accYear: YEAR,
        branchId: BRANCH_ID,
        baseTypeCode: 'Bil',
        baseMenuId: null,
        baseInRegister: false,
        src: { module: 'SALES', docType: 'SALE_BILL', docId: 'doc-1' },
      });
      expect(valuesOf(db.handlers.typeRoots)).toEqual([[68]]);
      expect(textOfCall(db.handlers.typeRoots)).toContain('ORDER BY c.id, c.depth DESC');
    });

    it('opens the voucher a REVERSAL row reverses, with that voucher’s type and src', async () => {
      db.handlers.core.mockReturnValue([
        coreRow({
          vid: V2,
          kind: 'REVERSAL',
          vtype_id: 23,
          src_module: null,
          src_doc_type: null,
          src_doc_id: null,
          orig_id: V1,
          orig_yr: '2025-2026',
          orig_branch_id: 'branch-2',
          orig_vtype_id: 24,
          orig_src_module: null,
          orig_src_doc_type: null,
          orig_src_doc_id: null,
        }),
      ]);
      db.handlers.typeRoots.mockReturnValue([
        { id: 24, code: 'Jrl', menu_id: 103, in_register: true },
      ]);

      const { rows } = await service.vouchers(range);

      expect(rows[0].voucherId).toBe(V2);
      expect(rows[0].open).toEqual({
        voucherId: V1,
        accYear: '2025-2026',
        branchId: 'branch-2',
        baseTypeCode: 'Jrl',
        baseMenuId: 103,
        baseInRegister: true,
        src: { module: null, docType: null, docId: null },
      });
      expect(valuesOf(db.handlers.typeRoots)).toEqual([[24]]);
      expect(textOfCall(db.handlers.core)).toContain(
        "LEFT JOIN accounts.acc_voucher_header oh ON w.kind = 'REVERSAL'",
      );
    });

    it('opens a CANCELLED row itself', async () => {
      db.handlers.core.mockReturnValue([
        coreRow({ kind: 'CANCELLED', status: 'CANCELLED', orig_id: V2, orig_yr: YEAR }),
      ]);

      const { rows } = await service.vouchers(range);

      expect(rows[0].open.voucherId).toBe(V1);
    });
  });

  // ── LS-09 voucher-legs ────────────────────────────────────────────────────
  describe('voucherLegs (2026-12-15)', () => {
    // review NIT 10: the voucher must have a leg on the statement's ledger.
    beforeEach(() => db.handlers.legs.mockReturnValue([legRow()]));

    const legsQuery = { companyId: COMPANY_ID, accYear: YEAR, voucherId: V1, ledgerId: LEDGER_ID };
    const BILL_ID = '019c6f6c-be87-7a11-8905-36092c46b121';

    beforeEach(() => {
      db.handlers.voucherHeader.mockReturnValue([
        {
          refno: 'bil00436',
          vdate: day('2026-04-09'),
          status: 'POSTED',
          type_name: 'Sales Bill',
          type_short: 'Bil',
          branch_name: 'Coimbatore',
          created_by: USER_ID,
          created_by_name: 'ravi',
          created_at: '09/04/2026 11:42 AM',
          remarks: '  ',
          usr_refno: ' Delivered by van ',
          src_doc_type: 'SALE_BILL',
          src_doc_id: 'doc-1',
        },
      ]);
    });

    it('answers the pane head, the bill’s items, its bill and what it settles', async () => {
      db.handlers.items.mockReturnValue([
        { line_no: 1, item_name: 'Sunflower Oil 1 L', qty: D('20'), unit: 'Pcs', rate: D('182'), amount: D('3640') },
      ]);
      db.handlers.raised.mockReturnValue([
        {
          abl_id: BILL_ID,
          abl_acc_year: YEAR,
          is_this_ledger: true,
          bill_no: 'bil00436',
          bill_amount: D('9875'),
          pending: D(0),
          due_date: day('2026-05-09'),
          settled_on: null,
        },
      ]);
      db.handlers.settledBy.mockReturnValue([
        { adj_date: day('2026-04-12'), voucher_no: 'SRT/26-27/00014', type_short: 'SRt', amt: D('1240') },
        { adj_date: day('2026-05-12'), voucher_no: 'RCT/00031', type_short: 'Rct', amt: D('8635') },
      ]);
      db.handlers.settles.mockReturnValue([
        { bill_no: 'bil00398', bill_date: day('2026-03-28'), amt: D('8450') },
      ]);

      const result = await service.voucherLegs(legsQuery);

      expect(result).toMatchObject({
        head: {
          typeName: 'Sales Bill',
          typeShort: 'Bil',
          status: 'POSTED',
          branchName: 'Coimbatore',
          createdBy: 'ravi',
          createdAt: '09/04/2026 11:42 AM',
          narration: 'Delivered by van',
          dueDate: '2026-05-09',
        },
        items: [
          { lineNo: 1, itemName: 'Sunflower Oil 1 L', qty: '20.000', unit: 'Pcs', rate: '182.00', amount: '3640.00' },
        ],
        bill: {
          billNo: 'bil00436',
          billAmount: '9875.00',
          pending: '0.00',
          dueDate: '2026-05-09',
          settledOn: '2026-05-12',
          settledBy: [
            { date: '2026-04-12', voucherNo: 'SRT/26-27/00014', typeShort: 'SRt', amount: '1240.00' },
            { date: '2026-05-12', voucherNo: 'RCT/00031', typeShort: 'Rct', amount: '8635.00' },
          ],
        },
        settles: [{ billNo: 'bil00398', billDate: '2026-03-28', amount: '8450.00' }],
      });
      expect(valuesOf(db.handlers.items)).toEqual(['doc-1', YEAR]);
      expect(valuesOf(db.handlers.settledBy)).toEqual([BILL_ID, YEAR]);
      expect(valuesOf(db.handlers.raised)).toEqual([LEDGER_ID, V1, YEAR, LEDGER_ID]);
      expect(valuesOf(db.handlers.settles)).toEqual([V1, YEAR, LEDGER_ID, V1]);
      expect(textOfCall(db.handlers.voucherHeader)).toContain(
        "to_char(avh_created_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM')",
      );
    });

    it('reads a sale bill’s lines through ix_sbi_bill: bill + year + live, by line', async () => {
      await service.voucherLegs(legsQuery);

      const text = textOfCall(db.handlers.items);
      expect(text).toContain('FROM sales.sale_bill_item x');
      expect(text).toContain(
        'WHERE x.sbi_bill_id = ?::uuid AND x.sbi_acc_year = ?::char(9) AND x.sbi_is_deleted = false ORDER BY x.sbi_line_no',
      );
      expect(text).toContain('uc.iuc_id = x.sbi_item_unit_id');
      expect(text).toContain('um.unit_id = uc.iuc_unit_id');
    });

    it('keeps the bill pending, unsettled, and a due date from another party’s bill out of `bill`', async () => {
      db.handlers.raised.mockReturnValue([
        {
          abl_id: BILL_ID,
          abl_acc_year: YEAR,
          is_this_ledger: false,
          bill_no: 'X1',
          bill_amount: D('10'),
          pending: D('10'),
          due_date: day('2026-06-01'),
          settled_on: null,
        },
      ]);

      const result = await service.voucherLegs(legsQuery);

      expect(result.bill).toBeNull();
      expect(result.head.dueDate).toBe('2026-06-01');
      expect(db.handlers.settledBy).not.toHaveBeenCalled();
    });

    it('settles a part-paid bill on no date, and a paid bill with no row on its own date', async () => {
      const bill = {
        abl_id: BILL_ID,
        abl_acc_year: YEAR,
        is_this_ledger: true,
        bill_no: 'bil1',
        bill_amount: D('100'),
        due_date: null,
      };
      db.handlers.raised.mockReturnValueOnce([{ ...bill, pending: D('40'), settled_on: null }]);
      db.handlers.settledBy.mockReturnValueOnce([
        { adj_date: day('2026-04-12'), voucher_no: 'R1', type_short: 'Rct', amt: D('60') },
      ]);
      const partPaid = await service.voucherLegs(legsQuery);

      db.handlers.raised.mockReturnValueOnce([
        { ...bill, pending: D(0), settled_on: day('2026-04-09') },
      ]);
      const paidAtCounter = await service.voucherLegs(legsQuery);

      expect(partPaid.bill).toMatchObject({ pending: '40.00', settledOn: null });
      expect(paidAtCounter.bill).toMatchObject({ settledOn: '2026-04-09', settledBy: [] });
    });

    it('nets retracted rows by the row they retract, whatever voucher carries them', async () => {
      db.handlers.raised.mockReturnValue([
        { abl_id: BILL_ID, abl_acc_year: YEAR, is_this_ledger: true, bill_no: 'b', bill_amount: D(1), pending: D(1), due_date: null, settled_on: null },
      ]);

      await service.voucherLegs(legsQuery);

      const settledBy = textOfCall(db.handlers.settledBy);
      expect(settledBy).toContain('COALESCE(a.abj_reversal_of_id, a.abj_id) AS root_id');
      expect(settledBy).toContain('HAVING SUM(abj_amount) <> 0');
      expect(settledBy).toContain('COALESCE(ro.abj_voucher_id, ab.abl_voucher_id) AS vid');
      const settles = textOfCall(db.handlers.settles);
      expect(settles).toContain('JOIN mine m ON a.abj_reversal_of_id = m.root_id');
      expect(settles).toContain('b.abl_voucher_id IS DISTINCT FROM ?::uuid');
    });

    it('answers no items for a receipt, without a query', async () => {
      db.handlers.voucherHeader.mockReturnValue([
        { refno: 'RCT1', vdate: day('2026-04-09'), status: 'POSTED', src_doc_type: null, src_doc_id: null },
      ]);

      const result = await service.voucherLegs(legsQuery);

      expect(result.items).toEqual([]);
      expect(db.handlers.items).not.toHaveBeenCalled();
    });
  });

  describe('itemLinesSql (2026-12-15)', () => {
    it.each([
      ['SALE_BILL', 'sales.sale_bill_item', 'sbi_bill_id', 'sbi_bill_qty', 'sbi_net_amt', 'sbi_item_unit_id'],
      ['SALE_RETURN', 'sales.sale_return_item', 'sri_return_id', 'sri_return_qty', 'sri_net_amt', 'sri_item_unit_id'],
      ['DELIVERY_CHALLAN', 'sales.sale_dc_item', 'sdi_dc_id', 'sdi_dc_qty', 'sdi_net_amt', 'sdi_item_unit_id'],
      ['DC_RETURN', 'sales.sale_dc_return_item', 'sdri_return_id', 'sdri_return_qty', 'sdri_net_amt', 'sdri_item_unit_id'],
      ['PURCHASE_BILL', 'purchase.pur_invoice_item', 'pii_pi_id', 'pii_billed_qty', 'pii_total_amt', 'pii_uom_id'],
      ['PURCHASE_RETURN', 'purchase.pur_return_item', 'pri_pr_id', 'pri_qty', 'pri_total_amt', 'pri_uom_id'],
    ])('reads %s from %s', (docType, table, doc, qty, amount, unit) => {
      const sql = itemLinesSql(docType, 'doc-9', YEAR);
      const text = sql!.sql.replace(/\s+/g, ' ');

      expect(text).toContain(`FROM ${table} x`);
      expect(text).toContain(`x.${doc} = ?::uuid`);
      expect(text).toContain(`x.${qty} AS qty`);
      expect(text).toContain(`x.${amount} AS amount`);
      expect(text).toContain(`uc.iuc_id = x.${unit}`);
      expect(sql!.values).toEqual(['doc-9', YEAR]);
    });

    it.each([['RECEIPT'], ['TRANSFER_OUT'], [null]])('answers null for %p', (docType) => {
      expect(itemLinesSql(docType, 'doc-9', YEAR)).toBeNull();
    });

    it('answers null without a document id', () => {
      expect(itemLinesSql('SALE_BILL', null, YEAR)).toBeNull();
    });

    it('covers exactly the six item documents of the plan', () => {
      expect(Object.keys(ITEM_SOURCES).sort()).toEqual([
        'DC_RETURN',
        'DELIVERY_CHALLAN',
        'PURCHASE_BILL',
        'PURCHASE_RETURN',
        'SALE_BILL',
        'SALE_RETURN',
      ]);
    });
  });

  // ── LS-10 monthly range ───────────────────────────────────────────────────
  describe('monthly with a range (2026-12-15)', () => {
    afterEach(() => jest.useRealTimers());

    it('covers only the months touching the range, from the balance on fromDate − 1', async () => {
      jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
      jest.setSystemTime(new Date('2026-10-15T06:00:00.000Z'));
      db.handlers.monthly.mockReturnValue([
        { mon: 'before', dr: D('999'), cr: D(0), net: D('300') },
        { mon: '2026-08', dr: D('1180'), cr: D('100'), net: D('1080') },
        { mon: '2026-09', dr: D(0), cr: D('500'), net: D('-500') },
      ]);

      const result = await service.monthly({ ...range, fromDate: '2026-08-10', toDate: '2026-09-25' });

      expect(result).toEqual({
        opening: { amount: '5300.00', side: 'DR' },
        months: [
          { month: '2026-08', debit: '1180.00', credit: '100.00', closing: { amount: '6380.00', side: 'DR' }, isFuture: false },
          { month: '2026-09', debit: '0.00', credit: '500.00', closing: { amount: '5880.00', side: 'DR' }, isFuture: false },
        ],
        closing: { amount: '5880.00', side: 'DR' },
      });
      const text = textOfCall(db.handlers.monthly);
      expect(text).toContain("CASE WHEN av_voucher_date < ?::date THEN 'before'");
      const values = valuesOf(db.handlers.monthly);
      expect(values).toEqual(expect.arrayContaining(['2026-08-10', '2026-09-25']));
      expect(values).not.toContain('2027-03-31');
    });

    it('narrows debit and credit to the types picked, never the closings', async () => {
      db.handlers.typeIds.mockReturnValue([{ id: 3 }]);
      db.handlers.monthly.mockReturnValue([
        { mon: '2026-08', dr: D('1180'), cr: D('100'), net: D('1080') },
        { mon: '2026-09', dr: D('50'), cr: D('500'), net: D('-450') },
      ]);
      db.handlers.shownMonths.mockReturnValue([{ mon: '2026-08', dr: D('1180'), cr: D('1180') }]);

      const result = await service.monthly({ ...range, voucherTypeIds: '3' });

      // 2026-12-16 SF-1: the filtered figures come from the kind CTEs (a REVERSAL under its
      // original's type), the legs query keeps every type for the net.
      const text = textOfCall(db.handlers.monthly);
      expect(text).toContain("COALESCE(SUM(av_amount) FILTER (WHERE av_dr_cr = 'DR'), 0) AS dr");
      expect(text).not.toContain('av_voucher_type_id = ANY');
      expect(text).toContain('COALESCE(SUM(av_signed_amount), 0) AS net');
      const shown = textOfCall(db.handlers.shownMonths);
      expect(shown).toContain('WHERE k.ftype_id = ANY(?::int[]) AND (?::boolean OR NOT');
      expect(valuesOf(db.handlers.shownMonths)).toEqual(expect.arrayContaining([[3], true]));
      expect(result.months.map((m) => [m.month, m.debit, m.credit])).toEqual([
        ['2026-08', '1180.00', '1180.00'],
        ['2026-09', '0.00', '0.00'],
      ]);
      expect(result.months.map((m) => m.closing.amount)).toEqual(['6080.00', '5630.00']);
    });

    it('checks the range as /header does', async () => {
      const refusal = await refusalOf(
        service.monthly({ ...scope, fromDate: '2026-09-25', toDate: '2026-08-01' }),
      );

      expect(codeOf(refusal).code).toBe(LEDGER_STATEMENT_ERROR.RANGE_REVERSED);
      expect(db.handlers.monthly).not.toHaveBeenCalled();
    });

    it('refuses an unknown type on /monthly too', async () => {
      db.handlers.typeIds.mockReturnValue([]);

      const refusal = await refusalOf(service.monthly({ ...scope, voucherTypeIds: '777' }));

      expect(refusal.status).toBe(422);
      expect(codeOf(refusal).code).toBe(LEDGER_STATEMENT_ERROR.VOUCHER_TYPE_UNKNOWN);
    });

    it('answers the whole year without a range, as before', async () => {
      await service.monthly(scope);

      const text = textOfCall(db.handlers.monthly);
      expect(text).not.toContain("'before'");
      expect(valuesOf(db.handlers.monthly)).toEqual(expect.arrayContaining(['2027-03-31']));
    });
  });

  // ── 2026-12-16 SF-1 (owner, option a): a cancelled pair filters together ──
  describe('SF-1: a REVERSAL files under its original\'s type (2026-12-16)', () => {
    it('derives ftype_id in the kind CTEs from the reversed voucher\'s type', async () => {
      await service.header(range);

      const text = textOfCall(db.handlers.kindStats);
      expect(text).toContain('SELECT o.avh_voucher_id, o.avh_acc_year, o.avh_voucher_type_id');
      expect(text).toContain('o.avh_voucher_type_id AS orig_type_id');
      expect(text).toContain(
        "CASE WHEN hk.status <> 'CANCELLED' AND hk.orig_id IS NOT NULL THEN COALESCE(hk.orig_type_id, hk.vtype_id) ELSE hk.vtype_id END AS ftype_id",
      );
    });

    it('groups typesInPeriod by ftype_id, so Reversal is no type of its own', async () => {
      db.handlers.kindStats.mockReturnValue([
        { vtype_id: 3, name: 'Sales Bill', short: 'Bil', n: 6n, pairs: 2n },
      ]);

      const result = await service.header(range);

      const text = textOfCall(db.handlers.kindStats);
      expect(text).toContain('SELECT k.ftype_id AS vtype_id');
      expect(text).toContain('LEFT JOIN accounts.acc_voucher_types t ON t.vchr_type_id = k.ftype_id');
      expect(text).toContain('GROUP BY k.ftype_id, t.vchr_type_name, t.vchr_type_short');
      expect(text).not.toContain('GROUP BY k.vtype_id');
      expect(result.typesInPeriod).toEqual([{ voucherTypeId: 3, name: 'Sales Bill', short: 'Bil', count: 6 }]);
      expect(result.period.cancelledPairs).toBe(2);
    });

    it('filters /vouchers, the empty-page count and /export on ftype_id', async () => {
      db.handlers.typeIds.mockReturnValue([{ id: 3 }]);
      db.handlers.countRows.mockReturnValue([{ n: 2n, all_rows: 5n, dr: D('500'), cr: D('500') }]);

      await service.vouchers({ ...range, page: 4, voucherTypeIds: '3' });
      await service.export({ ...range, voucherTypeIds: '3' });

      for (const call of [0, 1]) {
        expect(textOfCall(db.handlers.core, call)).toContain('FROM w0 WHERE w0.ftype_id = ANY(?::int[])');
        expect(textOfCall(db.handlers.core, call)).not.toContain('w0.vtype_id = ANY');
      }
      const count = textOfCall(db.handlers.countRows);
      expect(count).toContain('SUM(k.dr) FILTER (WHERE k.ftype_id = ANY(?::int[]))');
      expect(count).toContain('SUM(k.cr) FILTER (WHERE k.ftype_id = ANY(?::int[]))');
    });

    it('keeps a REVERSAL row\'s own type and adds the type it files under (filterTypeId)', async () => {
      db.handlers.core.mockReturnValue([
        coreRow({ vid: V1, kind: 'CANCELLED', status: 'CANCELLED', vtype_id: 3, ftype_id: 3, pair_inside: true }),
        coreRow({
          vid: V2,
          kind: 'REVERSAL',
          vtype_id: 23,
          vtype_name: 'Reversal',
          ftype_id: 3,
          pair_inside: true,
          orig_id: V1,
          orig_yr: YEAR,
          orig_vtype_id: 3,
        }),
        coreRow({ vid: V3, ftype_id: null, vtype_id: 12 }),
      ]);

      const result = await service.vouchers(range);

      expect(result.rows.map((r) => [r.voucherTypeId, r.filterTypeId, r.rowKind])).toEqual([
        [3, 3, 'CANCELLED'],
        [23, 3, 'REVERSAL'],
        [12, 12, 'NORMAL'],
      ]);
    });

    it('leaves the unfiltered answer alone: no array bound, every row counted', async () => {
      await service.vouchers(range);

      expect(textOfCall(db.handlers.core)).toContain('FROM w0 WHERE true');
      expect(db.handlers.typeIds).not.toHaveBeenCalled();
    });
  });

  // ── 2026-12-16 owner: purchase item rates need View on Purchase Entry (24) ──
  describe('purchase item rates need View on menu 24 (2026-12-16)', () => {
    const legsQuery = { companyId: COMPANY_ID, accYear: YEAR, voucherId: V1, ledgerId: LEDGER_ID };
    const header = (docType: string | null) => ({
      refno: 'PUR1',
      vdate: day('2026-04-09'),
      status: 'POSTED',
      src_doc_type: docType,
      src_doc_id: docType ? 'doc-1' : null,
    });
    const line = { line_no: 1, item_name: 'Sunflower Oil 1 L', qty: D('20'), unit: 'Pcs', rate: D('100'), amount: D('2360') };
    const rightsRow = (view: boolean) => ({
      um_can_view: view,
      um_can_create: false,
      um_can_edit: false,
      um_can_delete: false,
      um_can_print: false,
      um_can_export: false,
      um_can_post: false,
      um_can_cancel: false,
      um_can_amend: false,
      um_can_override: false,
      um_can_retender: false,
    });

    beforeEach(() => {
      db.handlers.legs.mockReturnValue([legRow()]);
      db.handlers.items.mockReturnValue([line]);
    });

    it.each([['PURCHASE_BILL'], ['PURCHASE_RETURN']])(
      '%s without View on 24: rate and amount null, ratesHidden with its reason; name, qty, unit and legs stay',
      async (docType) => {
        db.handlers.voucherHeader.mockReturnValue([header(docType)]);

        const result = await service.voucherLegs(legsQuery);

        expect(result.items).toEqual([
          { lineNo: 1, itemName: 'Sunflower Oil 1 L', qty: '20.000', unit: 'Pcs', rate: null, amount: null },
        ]);
        expect(result.ratesHidden).toBe(true);
        expect(result.ratesHiddenReason).toBe('NO_PURCHASE_VIEW');
        expect(result.legs[0].amount).toBe(money2(legRow().amount));
        expect(valuesOf(db.handlers.purchaseRight)).toEqual([USER_ID, 24]);
        expect(textOfCall(db.handlers.purchaseRight)).toContain('AND um_is_deleted = false');
      },
    );

    it('a purchase bill with View on 24: rates and amounts shown', async () => {
      db.handlers.voucherHeader.mockReturnValue([header('PURCHASE_BILL')]);
      db.handlers.purchaseRight.mockReturnValue([rightsRow(true)]);

      const result = await service.voucherLegs(legsQuery);

      expect(result.items[0]).toMatchObject({ rate: '100.00', amount: '2360.00' });
      expect(result).toMatchObject({ ratesHidden: false, ratesHiddenReason: null });
    });

    it('a 24 row without the View flag hides the rates', async () => {
      db.handlers.voucherHeader.mockReturnValue([header('PURCHASE_BILL')]);
      db.handlers.purchaseRight.mockReturnValue([rightsRow(false)]);

      const result = await service.voucherLegs(legsQuery);

      expect(result.items[0]).toMatchObject({ rate: null, amount: null });
      expect(result.ratesHidden).toBe(true);
    });

    it('a sale bill never asks for menu 24 and keeps its rates', async () => {
      db.handlers.voucherHeader.mockReturnValue([header('SALE_BILL')]);

      const result = await service.voucherLegs(legsQuery);

      expect(result.items[0]).toMatchObject({ rate: '100.00', amount: '2360.00' });
      expect(result).toMatchObject({ ratesHidden: false, ratesHiddenReason: null });
      expect(db.handlers.purchaseRight).not.toHaveBeenCalled();
    });

    it('a receipt (no document) answers ratesHidden false with no rights read', async () => {
      db.handlers.voucherHeader.mockReturnValue([header(null)]);

      const result = await service.voucherLegs(legsQuery);

      expect(result).toMatchObject({ items: [], ratesHidden: false, ratesHiddenReason: null });
      expect(db.handlers.purchaseRight).not.toHaveBeenCalled();
    });

    it('a GRN counts as purchase side (no item lines today)', async () => {
      db.handlers.voucherHeader.mockReturnValue([header('GRN')]);

      const result = await service.voucherLegs(legsQuery);

      expect(result).toMatchObject({ items: [], ratesHidden: true, ratesHiddenReason: 'NO_PURCHASE_VIEW' });
      expect(db.handlers.items).not.toHaveBeenCalled();
    });

    it('no user in the context: rates hidden without a rights read', async () => {
      db.handlers.voucherHeader.mockReturnValue([header('PURCHASE_BILL')]);
      // the 258 / 144 check passes; then the context answers no usable user (a non-uuid id)
      context.getUserId.mockReturnValueOnce(USER_ID).mockReturnValueOnce('not-a-uuid');

      const result = await service.voucherLegs(legsQuery);

      expect(result.ratesHidden).toBe(true);
      expect(db.handlers.purchaseRight).not.toHaveBeenCalled();
    });

    it('lists exactly the owner\'s purchase-side documents, on menu 24', () => {
      expect([...PURCHASE_SIDE_DOC_TYPES].sort()).toEqual(['GRN', 'PURCHASE_BILL', 'PURCHASE_RETURN']);
      expect(PURCHASE_ENTRY_MENU_ID).toBe(24);
    });
  });
});
