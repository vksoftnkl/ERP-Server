import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Prisma, PrismaClient } from '@prisma/client';
import type { RequestContextService } from 'src/common/request-context/request-context.service';
import type { PrismaService } from 'src/database/prisma/prisma.service';
import { SalesmanCommissionService } from './salesman-commission.service';

/**
 * The service on real tables, approvals committed, so only on a throwaway database that holds the ERP's structure. Never the
 * ERP database: a host other than this PC's own scratch server, or a name that does not end in _test, is refused.
 *   SMC_TEST_DB_URL=postgresql://postgres@127.0.0.1:55433/smc_test npx jest salesman-commission.db
 */
const url = process.env.SMC_TEST_DB_URL ?? '';
if (url && !/_test(\?|$)/.test(url))
  throw new Error('SMC_TEST_DB_URL must name a database that ends in _test');
const describeDb = url ? describe : describe.skip;

const YEAR = '2026-2027';
const [AUG, SEP, OCT, NOV] = ['2026-08-01', '2026-09-01', '2026-10-01', '2026-11-01'];

describeDb('Salesman Commission on a throwaway database', () => {
  const prisma = new PrismaClient({ datasourceUrl: url });
  const [co, b1, b2, hq, shopUser, unit, any] = Array.from({ length: 7 }, () => randomUUID());
  const [soap, zt, arun, bala, devi] = Array.from({ length: 5 }, () => randomUUID());
  const name = (id: string) =>
    ({ [arun]: 'ZT-ARUN', [bala]: 'ZT-BALA', [devi]: 'ZT-DEVI' })[id] ?? id;

  const service = (who: { userId?: string; type?: string; branchId?: string | null; offline?: boolean } = {}) =>
    new SalesmanCommissionService(
      prisma as unknown as PrismaService,
      {
        getUserId: () => who.userId ?? hq,
        getUserType: () => who.type ?? 'HQ',
        getCompanyId: () => co,
        getBranchId: () => who.branchId ?? null,
      } as unknown as RequestContextService,
      { get: () => who.offline ?? false } as unknown as ConfigService,
    ); // prettier-ignore
  const head = service();
  const month = (m: string) => ({ companyId: co, month: m });

  /** Without foreign keys: only the tables this report reads are filled. */
  const write = (...queries: Prisma.Sql[]) =>
    prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
      for (const q of queries) await tx.$executeRaw(q);
    });

  let no = 0;
  const bill = async (
    date: string,
    amount: number,
    salesmen: string[] | null,
    o: { branch?: string; cost?: number; item?: string } = {},
  ) => {
    const [id, lineId] = [randomUUID(), randomUUID()];
    const refno = `ZT/${String(++no).padStart(5, '0')}`;
    await write(
      Prisma.sql`INSERT INTO sales.sale_bill (sb_id, sb_company_id, sb_branch_id, sb_acc_year, sb_device_type, sb_device_id, sb_price_level, sb_bill_date, sb_cust_name,
                        sb_user_id, sb_created_by, sb_bill_slno, sb_bill_refno, sb_status, sb_salesman_id, sb_sync_date)
                 VALUES (${id}::uuid, ${co}::uuid, ${o.branch ?? b1}::uuid, ${YEAR}, 'Desktop', 'ZT', 1, ${date}::date, 'ZT-CUSTOMER', ${hq}::uuid, 'ZT', ${no}, ${refno}, 'POSTED',
                        ${salesmen}::uuid[], now())`,
      Prisma.sql`INSERT INTO sales.sale_bill_item (sbi_id, sbi_bill_id, sbi_company_id, sbi_branch_id, sbi_acc_year, sbi_line_no, sbi_item_id, sbi_item_unit_id, sbi_price_level,
                        sbi_godown_id, sbi_created_by, sbi_bill_qty, sbi_to_base_factor, sbi_taxable_amt, sbi_chrg_before_tax, sbi_cogs_amt)
                 VALUES (${lineId}::uuid, ${id}::uuid, ${co}::uuid, ${o.branch ?? b1}::uuid, ${YEAR}, 1, ${o.item ?? soap}::uuid, ${unit}::uuid, 1, ${any}::uuid, 'ZT', 1, 1,
                        ${amount + 7}, 7, ${o.cost ?? amount / 2})`,
    ); // prettier-ignore
    return { id, lineId, refno };
  };
  const giveBack = async (
    of: { id: string; lineId: string },
    date: string,
    amount: number,
    qty = 1,
  ) => {
    const id = randomUUID();
    await write(
      Prisma.sql`INSERT INTO sales.sale_return (sr_id, sr_company_id, sr_branch_id, sr_acc_year, sr_counter_id, sr_return_slno, sr_return_refno, sr_return_date, sr_cust_id, sr_cust_name,
                        sr_user_id, sr_created_by, sr_status, sr_bill_id, sr_bill_acc_year)
                 VALUES (${id}::uuid, ${co}::uuid, ${b1}::uuid, ${YEAR}, ${any}::uuid, ${++no}, ${`ZTR/${no}`}, ${date}::date, ${any}::uuid, 'ZT-CUSTOMER', ${hq}::uuid, 'ZT', 'POSTED',
                        ${of.id}::uuid, ${YEAR})`,
      Prisma.sql`INSERT INTO sales.sale_return_item (sri_return_id, sri_company_id, sri_branch_id, sri_acc_year, sri_line_no, sri_item_id, sri_item_unit_id, sri_godown_id, sri_price_level,
                        sri_created_by, sri_return_qty, sri_to_base_factor, sri_taxable_amt, sri_cogs_amt, sri_bill_item_id, sri_bill_acc_year)
                 VALUES (${id}::uuid, ${co}::uuid, ${b1}::uuid, ${YEAR}, 1, ${soap}::uuid, ${unit}::uuid, ${any}::uuid, 1, 'ZT', ${qty}, 1, ${amount}, ${amount / 2}, ${of.lineId}::uuid, ${YEAR})`,
    ); // prettier-ignore
    return id;
  };

  const show = async (m: string, s = head) => {
    const data = await s.summary(month(m));
    const by = Object.fromEntries(
      data.salesmen.map((e) => [e.name, [e.billCount, e.sales, e.returns, e.earlier, e.commission, e.broughtForward, e.payable, e.carry].join(' ')]),
    ); // prettier-ignore
    return { data, by };
  };
  const approve = async (m: string, key?: string) =>
    head.approve({
      ...month(m),
      shopsChecked: true,
      figuresKey: key ?? (await head.summary(month(m))).figuresKey!,
    });
  const refusal = async (p: Promise<unknown>) => {
    const error = await p.then(() => null, (e: unknown) => e);
    if (!(error instanceof HttpException)) throw error ?? new Error('it was not refused');
    const { errors } = error.getResponse() as { errors: { code: string; params?: { month: string }; screen?: string }[] };
    return [error.getStatus(), errors[0].code, errors[0].params?.month ?? errors[0].screen].filter(Boolean).join(' ');
  }; // prettier-ignore

  let kept: Awaited<ReturnType<typeof bill>>[] = [];

  beforeAll(async () => {
    const user = (id: string, login: string, branch: string | null) =>
      Prisma.sql`INSERT INTO public.user_master (usr_id, usr_login_name, usr_display_name, usr_password_hash, usr_branch_id) VALUES (${id}::uuid, ${login + id.slice(0, 8)}, ${login}, '-', ${branch}::uuid)`;
    const rights = (id: string, all: boolean) =>
      Prisma.sql`INSERT INTO public.user_menus (um_user_id, um_menu_id, um_created_by, um_can_view, um_can_print, um_can_export, um_can_post, um_can_override)
                 VALUES (${id}::uuid, 333, ${id}::uuid, true, ${all}, ${all}, ${all}, ${all})`;
    const person = (id: string, branch: string, type: string | null, value: number | null) =>
      Prisma.sql`INSERT INTO public.employee_master (emp_id, emp_name, emp_salary_type, emp_company_id, emp_branch_id, emp_has_commission, emp_commission_type, emp_commission_value)
                 VALUES (${id}::uuid, ${name(id)}, 'MONTHLY', ${co}::uuid, ${branch}::uuid, ${type !== null}, ${type}, ${value})`;
    const branch = (id: string, brName: string) =>
      Prisma.sql`INSERT INTO public.branch_master (br_id, br_name, br_state_code, br_comp_id) VALUES (${id}::uuid, ${brName}, '33', ${co}::uuid)`;
    const goods = (id: string, itemName: string) =>
      Prisma.sql`INSERT INTO inventory.item_master (item_id, item_name_en, item_group_id, item_company_id) VALUES (${id}::uuid, ${itemName}, ${any}::uuid, ${co}::uuid)`;
    const scheme = randomUUID();
    await write(
      Prisma.sql`INSERT INTO public.companys (comp_id, comp_name, comp_state_code) VALUES (${co}::uuid, ${`ZT-${co}`}, '33')`,
      branch(b1, 'ZT-MAIN'), branch(b2, 'ZT-SALEM'), user(hq, 'ZT-HEAD', null), user(shopUser, 'ZT-SHOP', b1), rights(hq, true), rights(shopUser, false),
      person(arun, b1, null, null), person(bala, b2, 'Amount', 10), person(devi, b1, 'Percent', 1), goods(soap, 'ZT-SOAP'), goods(zt, 'ZT-OIL'),
      Prisma.sql`INSERT INTO public.fiscal_years (comp_id, fy_year_name, fy_begin_date, fy_end_date, created_by) VALUES (${co}::uuid, ${YEAR}, '2026-04-01', '2027-03-31', ${hq}::uuid)`,
      Prisma.sql`INSERT INTO inventory.item_unit_conversion (iuc_id, iuc_item_id, iuc_unit_id, iuc_base_unit_id) VALUES (${unit}::uuid, ${soap}::uuid, ${any}::uuid, ${any}::uuid)`,
      Prisma.sql`INSERT INTO sales.salesman_comm_scheme (csc_id, csc_company_id, csc_name, csc_from, csc_to, csc_based_on, csc_created_by) VALUES (${scheme}::uuid, ${co}::uuid, 'ZT-ALL', '2026-04-01', '2027-03-31', 'ALL', 'ZT')`,
      Prisma.sql`INSERT INTO sales.salesman_comm_scheme_emp (cse_scheme_id, cse_slno, cse_emp_id, cse_created_by) VALUES (${scheme}::uuid, 1, ${arun}::uuid, 'ZT')`,
      Prisma.sql`INSERT INTO sales.salesman_comm_scheme_item (csi_scheme_id, csi_slno, csi_from, csi_to, csi_target_type, csi_commission, csi_comm_type, csi_created_by)
                 VALUES (${scheme}::uuid, 1, 0, 1000, 'AMOUNT', 1, 'PERCENT', 'ZT'), (${scheme}::uuid, 2, 1000, NULL, 'AMOUNT', 2, 'PERCENT', 'ZT')`,
    ); // prettier-ignore
  }, 60_000);
  afterAll(() => prisma.$disconnect());

  it('September: worked out from the bills, without the freight inside the taxable amount', async () => {
    kept = [
      await bill('2026-09-01', 600, [arun]),
      await bill('2026-09-10', 800, [arun, bala]),
      await bill('2026-09-30', 300, [bala], { branch: b2 }),
      await bill('2026-09-30', 500, [devi]),
    ];
    await bill('2026-09-15', 90, null);
    await bill('2026-08-31', 9999, [arun]);
    const { data, by } = await show(SEP);
    expect(by).toEqual({
      'ZT-ARUN': '2 1000.00 0.00 0.00 20.00 0.00 20.00 0.00',
      'ZT-BALA': '2 700.00 0.00 0.00 15.00 0.00 15.00 0.00',
      'ZT-DEVI': '1 500.00 0.00 0.00 5.00 0.00 5.00 0.00',
    });
    expect(data).toMatchObject({
      status: 'OPEN',
      approve: { allowed: true, code: null },
      warnings: [],
      canSeeCost: true,
    });
    expect(data.leftOut).toMatchObject([{ kind: 'NO_SALESMAN', count: 1, value: '90.00' }]);
    expect(data.rules[0]).toMatchObject({
      counted: '1000.00',
      slabText: '1,000 and above',
      rateText: '2.00 %',
      cost: '500.00',
      profit: '500.00',
    });
  });

  it('approve: refused without the tick, on old figures, and when a bill came in meanwhile', async () => {
    const { figuresKey } = await head.summary(month(SEP));
    const ask = (o: object) =>
      refusal(head.approve({ ...month(SEP), figuresKey: figuresKey!, shopsChecked: true, ...o }));
    expect(await ask({ shopsChecked: false })).toBe('400 SMC_SHOPS_UNCHECKED');
    expect(await ask({ figuresKey: 'x'.repeat(64) })).toBe('409 SMC_FIGURES_CHANGED');
    kept.push(await bill('2026-09-20', 100, [devi]));
    expect(await ask({})).toBe('409 SMC_FIGURES_CHANGED');
    const [{ n }] = await prisma.$queryRaw<
      { n: number }[]
    >`SELECT count(*)::int AS n FROM sales.salesman_comm_month WHERE ccm_company_id = ${co}::uuid`;
    expect(n).toBe(0);
  });

  it('five approvals at the same moment: one is written, four are refused', async () => {
    const before = await show(SEP);
    const detail = await head.detail({ ...month(SEP), empId: arun });
    const done = await Promise.all(
      Array.from({ length: 5 }, () =>
        approve(SEP, before.data.figuresKey!).then(
          () => 'approved',
          (e) => refusal(Promise.reject(e)),
        ),
      ),
    );
    expect(done.sort()).toEqual([
      ...Array<string>(4).fill('409 SMC_ALREADY_APPROVED September 2026'),
      'approved',
    ]);

    const after = await show(SEP);
    expect(after.data).toMatchObject({
      status: 'APPROVED',
      approvedBy: 'ZT-HEAD',
      figuresKey: null,
      approve: { allowed: false, code: 'SMC_ALREADY_APPROVED' },
    });
    // An approved month has the columns of its entries as well; every figure of before is unchanged.
    expect(after.data.totals).toMatchObject(before.data.totals);
    expect(after.data.totals).toMatchObject({
      entries: 0,
      owed: '0.00',
      paid: '0.00',
      balance: '0.00',
    });
    expect(after.data.salesmen).toHaveLength(before.data.salesmen.length);
    expect(after.data.salesmen).toMatchObject(before.data.salesmen);
    for (const key of ['rules', 'leftOut'] as const)
      expect(after.data[key]).toEqual(before.data[key]);
    expect((await head.detail({ ...month(SEP), empId: arun })).rows).toEqual(detail.rows);
  });

  it('months go in order: not one before the first, not one too early, not one that runs', async () => {
    // October has no paper yet, so it cannot be approved and stands in no one's way.
    expect(await refusal(approve(OCT))).toBe('409 SMC_NO_BILLS October 2026');
    expect(await refusal(approve(NOV))).toBe('409 SMC_NO_BILLS November 2026');
    await bill('2026-10-09', 50, [arun]);
    expect(await refusal(approve(AUG))).toBe('409 SMC_MONTH_ORDER October 2026');
    expect(await refusal(approve(NOV))).toBe('409 SMC_MONTH_ORDER October 2026');
    expect((await head.summary(month(NOV))).warnings).toMatchObject([
      { code: 'EARLIER_MONTH_OPEN' },
    ]);
    const { months } = await head.filters({ companyId: co });
    expect(await refusal(approve(months[0].month))).toContain('SMC_MONTH_OPEN');
  });

  it('October takes the late, the changed and the cancelled bill of September, and a return of one', async () => {
    await bill('2026-09-05', 200, [arun]);
    await write(
      Prisma.sql`UPDATE sales.sale_bill SET sb_revision_no = 2 WHERE sb_id = ${kept[0].id}::uuid`,
      Prisma.sql`UPDATE sales.sale_bill_item SET sbi_taxable_amt = 707 WHERE sbi_bill_id = ${kept[0].id}::uuid`,
      Prisma.sql`UPDATE sales.sale_bill SET sb_status = 'CANCELLED' WHERE sb_id = ${kept[3].id}::uuid`,
    );
    await giveBack(kept[2], '2026-10-08', 300);
    const { data, by } = await show(OCT);
    expect(by).toEqual({
      'ZT-ARUN': '2 50.00 0.00 300.00 4.50 0.00 4.50 0.00',
      'ZT-BALA': '0 0.00 -300.00 0.00 -10.00 0.00 0.00 -10.00',
      'ZT-DEVI': '0 0.00 0.00 -500.00 -5.00 0.00 0.00 -5.00',
    });
    // The changed bill at the 2 % of September, the rest at the 1 % of October.
    expect(data.rules.filter((r) => r.empId === arun)).toMatchObject([
      { rateText: '1.00 %', isCorrection: false, commission: '2.50' },
      { rateText: '2.00 %', isCorrection: true, commission: '2.00' },
    ]);
    expect(data.approve.allowed).toBe(true);
    const rows = await head.detail({ ...month(OCT), empId: arun });
    expect(rows.rows.map((r) => [r.kind, r.what, r.share])).toEqual([
      ['CHANGE', 'Bill of 01/09, changed', '100.00'],
      ['LATE', 'Bill of 05/09, came late', '200.00'],
      ['SALE', 'Sale', '50.00'],
    ]);
    expect((await head.detail({ ...month(OCT), empId: bala })).rows[0]).toMatchObject({
      kind: 'RETURN',
      what: `Return of ${kept[2].refno}`,
      ofBill: kept[2].refno,
    });
    // The approved month does not move.
    expect((await show(SEP)).by['ZT-ARUN']).toBe('2 1000.00 0.00 0.00 20.00 0.00 20.00 0.00');
    await approve(OCT);
  });

  it('November: nothing comes twice, the minus is brought forward, a return cancelled later comes back', async () => {
    expect((await show(NOV)).by).toEqual({
      'ZT-BALA': '0 0.00 0.00 0.00 0.00 -10.00 0.00 -10.00',
      'ZT-DEVI': '0 0.00 0.00 0.00 0.00 -5.00 0.00 -5.00',
    });
    await write(
      Prisma.sql`UPDATE sales.sale_return SET sr_status = 'CANCELLED' WHERE sr_company_id = ${co}::uuid`,
    );
    await bill('2026-11-03', 2000, [devi]);
    expect((await show(NOV)).by).toEqual({
      'ZT-BALA': '0 0.00 0.00 300.00 10.00 -10.00 0.00 0.00',
      'ZT-DEVI': '1 2000.00 0.00 0.00 20.00 -5.00 15.00 0.00',
    });
  });

  it('a kept bill whose date was moved is not counted twice', async () => {
    await write(
      Prisma.sql`UPDATE sales.sale_bill SET sb_bill_date = '2026-08-20', sb_revision_no = 2 WHERE sb_id = ${kept[1].id}::uuid`,
    );
    const rows = (await head.detail({ ...month(NOV), empId: arun })).rows;
    expect(rows).toEqual([]);
    await write(
      Prisma.sql`UPDATE sales.sale_bill SET sb_status = 'CANCELLED', sb_revision_no = 3 WHERE sb_id = ${kept[1].id}::uuid`,
    );
    expect((await show(NOV)).by['ZT-ARUN']).toBe('0 0.00 0.00 -400.00 -8.00 0.00 0.00 -8.00');
  });

  it('a second approval of a month from another server does not count, and is said', async () => {
    const before = await show(NOV);
    await write(Prisma.sql`INSERT INTO sales.salesman_comm_month (ccm_company_id, ccm_branch_id, ccm_acc_year, ccm_month, ccm_status, ccm_approved_on, ccm_approved_by, ccm_sync_checked, ccm_created_by)
      VALUES (${co}::uuid, ${b1}::uuid, ${YEAR}, ${OCT}::date, 'APPROVED', now() + interval '1 hour', 'ZT', true, 'ZT')`); // prettier-ignore
    const after = await show(NOV);
    expect(after.by).toEqual(before.by);
    expect(after.data.warnings).toMatchObject([{ code: 'APPROVED_TWICE' }]);
  });

  it('a shop user: the salesmen of his own branch, no cost, no profit, no approval', async () => {
    const shop = service({ userId: shopUser, type: 'BRANCH' });
    const { data } = await show(SEP, shop);
    expect(data.salesmen.map((s) => s.name)).toEqual(['ZT-ARUN', 'ZT-DEVI']);
    expect(data.approve).toMatchObject({ allowed: false, code: 'SMC_RIGHT_POST' });
    expect((await shop.detail({ ...month(SEP), empId: bala })).rows).toEqual([]);
    const all = JSON.stringify([
      data,
      await shop.detail({ ...month(SEP), empId: arun }),
      await shop.leftOut(month(SEP)),
    ]);
    expect(all).not.toMatch(/"(cost|profit)"/);
    expect(await refusal(shop.summary({ ...month(SEP), branchId: b2 }))).toBe(
      '403 AUTH_BRANCH_NOT_ALLOWED',
    );
    expect((await shop.filters({ companyId: co })).branches).toEqual([
      { branchId: b1, name: 'ZT-MAIN' },
    ]);
    expect(await refusal(shop.export(month(SEP)))).toBe('403 SMC_RIGHT_EXPORT');
    expect(await refusal(shop.shops(month(SEP)))).toBe('403 SMC_RIGHT_POST');
    // Post alone does not open the approval: it is a part of the screen.
    await write(
      Prisma.sql`UPDATE public.user_menus SET um_can_view = false, um_can_post = true WHERE um_user_id = ${shopUser}::uuid`,
    );
    const key = 'x'.repeat(64);
    expect(await refusal(shop.shops(month(SEP)))).toBe('403 SMC_RIGHT_VIEW STATEMENT');
    expect(
      await refusal(shop.approve({ ...month(SEP), figuresKey: key, shopsChecked: true })),
    ).toBe('403 SMC_RIGHT_VIEW STATEMENT');
  });

  it('who may not: no right at all, not head office, an offline shop, another company', async () => {
    const nobody = service({ userId: randomUUID() });
    expect(await refusal(nobody.summary(month(SEP)))).toBe('403 SMC_RIGHT_VIEW STATEMENT');
    expect(await refusal(service({ type: 'BRANCH' }).shops(month(NOV)))).toBe(
      '403 SMC_HEAD_OFFICE_ONLY',
    );
    expect(await refusal(service({ offline: true }).shops(month(NOV)))).toBe('403 SMC_OFFLINE');
    expect(await refusal(head.summary({ companyId: randomUUID(), month: SEP }))).toBe(
      '400 SMC_COMPANY_REQUIRED STATEMENT',
    );
    expect(await refusal(head.summary({ month: SEP }))).toBe('400 SMC_COMPANY_REQUIRED STATEMENT');
  });

  it('the branch filter shows the salesmen of the card, with the figures of the whole company', async () => {
    const data = await head.summary({ ...month(SEP), branchId: b2 });
    expect(data.salesmen).toMatchObject([
      { name: 'ZT-BALA', branchName: 'ZT-SALEM', sales: '700.00' },
    ]);
    expect(data.totals).toMatchObject({ salesmen: 1, payable: '15.00' });
    expect(data.leftOut).toEqual([]);
  });

  it('left out, shops, filters and export', async () => {
    const left = await head.leftOut(month(SEP));
    expect(left.rows).toMatchObject([
      {
        kind: 'NO_SALESMAN',
        value: '90.00',
        branchName: 'ZT-MAIN',
        customer: 'ZT-CUSTOMER',
        salesman: null,
      },
    ]);
    expect(left.note).toContain('September 2026 is approved');
    const { shops } = await head.shops(month(SEP));
    expect(shops).toMatchObject([
      { name: 'ZT-MAIN', lastBillDate: '2026-09-20', quietDays: 10 },
      { name: 'ZT-SALEM', lastBillDate: '2026-09-30', billCount: 1 },
    ]);
    const f = await head.filters({ companyId: co });
    expect(f).toMatchObject({ defaultMonth: NOV, canApprove: true, canSeeCost: true });
    expect(f.months.find((m) => m.month === OCT)).toEqual({
      month: OCT,
      label: 'October 2026',
      status: 'APPROVED',
    });
    const x = await head.export(month(SEP));
    expect(x.bills.length).toBe(6);
    expect(x.leftOutRows).toHaveLength(1);
  });

  it('a bill of many lines: goods the schemes treat alike are added up, the rest stays apart', async () => {
    const [box, oilScheme] = [randomUUID(), randomUUID()];
    const { id } = await bill('2026-08-04', 100, [arun]);
    const add = (
      n: number,
      item: string,
      unitId: string,
      qty: number,
      amount: number,
      cost: number,
    ) =>
      Prisma.sql`INSERT INTO sales.sale_bill_item (sbi_bill_id, sbi_company_id, sbi_branch_id, sbi_acc_year, sbi_line_no, sbi_item_id, sbi_item_unit_id, sbi_price_level,
                        sbi_godown_id, sbi_created_by, sbi_bill_qty, sbi_to_base_factor, sbi_taxable_amt, sbi_cogs_amt)
                 VALUES (${id}::uuid, ${co}::uuid, ${b1}::uuid, ${YEAR}, ${n}, ${item}::uuid, ${unitId}::uuid, 1, ${any}::uuid, 'ZT', ${qty}, 0, ${amount}, ${cost})`;
    await write(
      Prisma.sql`INSERT INTO inventory.item_unit_master (unit_id, unit_name) VALUES (${box}::uuid, ${`ZT-BOX ${box.slice(0, 8)}`})`,
      Prisma.sql`INSERT INTO inventory.item_unit_conversion (iuc_id, iuc_item_id, iuc_unit_id, iuc_base_unit_id, iuc_to_base_factor) VALUES (${box}::uuid, ${zt}::uuid, ${box}::uuid, ${any}::uuid, 12)`,
      Prisma.sql`INSERT INTO sales.salesman_comm_scheme (csc_id, csc_company_id, csc_name, csc_from, csc_to, csc_based_on, csc_created_by) VALUES (${oilScheme}::uuid, ${co}::uuid, 'ZT-OIL', '2026-08-01', '2026-08-31', 'ITEM', 'ZT')`,
      Prisma.sql`INSERT INTO sales.salesman_comm_scheme_emp (cse_scheme_id, cse_slno, cse_emp_id, cse_created_by) VALUES (${oilScheme}::uuid, 1, ${arun}::uuid, 'ZT')`,
      Prisma.sql`INSERT INTO sales.salesman_comm_scheme_item (csi_scheme_id, csi_slno, csi_item_id, csi_item_unit_id, csi_from, csi_target_type, csi_commission, csi_comm_type, csi_created_by)
                 VALUES (${oilScheme}::uuid, 1, ${zt}::uuid, ${box}::uuid, 0, 'QTY', 4, 'AMOUNT', 'ZT')`,
      add(2, soap, unit, 3, 50, 0),
      add(3, soap, unit, 1, 200, 120),
      add(4, zt, box, 2, 480, 400),
      add(5, zt, box, 1, 240, 200),
    );
    const { data } = await show(AUG);
    expect(
      data.rules.map((r) => [
        r.ruleText,
        r.netSales,
        r.counted,
        r.countedUnit,
        r.commission,
        r.profit,
      ]),
    ).toEqual([
      ['All Items', '10349.00', '10349.00', '', '206.98', '5129.50'],
      ['Item ZT-OIL', '720.00', '3', `ZT-BOX ${box.slice(0, 8)}`, '12.00', '120.00'],
    ]);

    // On Profit a line without cost is listed line by line, and another line of its item does not lend it a cost.
    await write(
      Prisma.sql`UPDATE sales.salesman_comm_scheme_item SET csi_target_type = 'PROFIT', csi_comm_type = 'PERCENT', csi_commission = 10 WHERE csi_scheme_id = ${oilScheme}::uuid`,
      add(6, zt, box, 1, 300, 0),
      add(7, zt, box, 1, 400, 0),
    );
    const onProfit = (await show(AUG)).data;
    expect(onProfit.leftOut.find((l) => l.kind === 'NO_COST')).toEqual({
      kind: 'NO_COST',
      count: 2,
      value: '700.00',
      text: '2 lines have no cost, so they earn nothing on profit.',
    });
    expect(onProfit.rules[1]).toMatchObject({ counted: '120.00', commission: '12.00' });
    expect((await head.leftOut(month(AUG))).rows.filter((r) => r.kind === 'NO_COST')).toHaveLength(
      2,
    );
  });
});
