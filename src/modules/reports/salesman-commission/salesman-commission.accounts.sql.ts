import { Prisma } from '@prisma/client';
import { accYearOf } from '../../sales/posting/sales-doc.utils';
import { type Db, idsOf, type Reader, yearsOf } from './salesman-commission.sql';

/** What is in accounts for an approved month. The voucher and its bill are the only record of it: nothing is kept on the month. */
type Dec = Prisma.Decimal;

/** `avh_src_module` / `avh_src_doc_type` of the entry; `avh_src_doc_id` is the salesman's row of the month (cme_id). */
export const COMMISSION_SRC = { module: 'SALES', docType: 'SALESMAN_COMM' } as const;
export const COMMISSION_VOUCHER_TYPE = 'SCom';

/** A salesman of an approved month, with his live entry if he has one. */
export interface MonthEntry {
  cmeId: string;
  monthId: string;
  empId: string;
  name: string;
  empCode: string | null;
  /** The shop kept in the month. */
  branchId: string | null;
  payable: Dec;
  /** Of the employee card as it is now. */
  cardLedgerId: string | null;
  cardLedgerName: string | null;
  tdsChoice: string | null;
  // The entry; all null when the month is not in accounts for him.
  voucherId: string | null;
  accYear: string | null;
  voucherNo: string | null;
  voucherDate: string | null;
  voucherBranchId: string | null;
  postedOn: Date | null;
  postedBy: string | null;
  partyLedgerId: string | null;
  partyLedgerName: string | null;
  billId: string | null;
  billRefno: string | null;
  owed: Dec | null;
  /** Allocated + discount + written off, up to today, on the bill and on what it was carried forward to. */
  paid: Dec | null;
  /** Below 0 when the bill and the one it was carried forward to were both paid. */
  balance: Dec | null;
}

/** The open dates start in one of these: the years between the end of the month and today. */
export async function yearsBetween(
  db: Reader,
  companyId: string,
  from: string,
  to: string,
): Promise<string[]> {
  const rows = await db.$queryRaw<{ year: string }[]>`
    SELECT fy_year_name::text AS year FROM public.fiscal_years
     WHERE comp_id = ${companyId}::uuid AND NOT is_deleted AND fy_end_date >= ${from}::date AND fy_begin_date <= ${to}::date
     ORDER BY fy_begin_date`;
  return rows.map((r) => r.year.trim());
}

/** The accounting years an entry of this month can be in: its date is never before the end of the month. */
export async function entryYears(db: Reader, companyId: string, month: string): Promise<string[]> {
  const rows = await db.$queryRaw<{ year: string }[]>`
    SELECT DISTINCT fy_year_name::text AS year FROM public.fiscal_years
     WHERE comp_id = ${companyId}::uuid AND fy_year_name >= ${accYearOf(month)} ORDER BY 1`;
  return rows.map((r) => r.year.trim());
}

/**
 * A bill and the bills it was carried forward to, year after year, as `chain (root, id, year)`. Opening Balance > Carry
 * forward makes a new bill (OPENING, no voucher) and what is paid after that is on the new one. As Party Outstanding does it.
 */
const chainOf = (
  companyId: string,
  roots: Prisma.Sql,
  years: readonly string[],
): Prisma.Sql => Prisma.sql`
  chain AS (
    ${roots}
    UNION ALL
    SELECT p.root, n.abl_id, n.abl_acc_year
      FROM chain p
      JOIN accounts.acc_bill_balance n
        ON n.abl_parent_bill_id = p.id AND n.abl_parent_acc_year = p.year AND n.abl_acc_year = ${yearsOf(years)}
       AND n.abl_company_id = ${companyId}::uuid AND n.abl_bill_type = 'OPENING' AND NOT n.abl_is_deleted)`;

/** What moves a bill of `chain` to another bill of it is no payment. */
const SETTLES = Prisma.sql`NOT EXISTS (SELECT 1 FROM chain o WHERE o.root = c.root AND o.id = j.abj_against_bill_id)`;

/** `today`: a post-dated cheque counts from its date, also when nobody has worked the bill's own totals out again. */
export function monthEntries(
  db: Reader,
  companyId: string,
  approvals: readonly { monthId: string; accYear: string }[],
  years: readonly string[],
  today: string,
): Promise<MonthEntry[]> {
  if (approvals.length === 0) return Promise.resolve([]);
  // LEFT card ledger: most cards have none when one common ledger is used.
  // LEFT header: a salesman without an entry (not posted yet, or nothing to pay) is still on the list.
  // LEFT ledger, bill: they belong to that header, so they are missing with it.
  // LEFT user: the poster can be a user this server does not have.
  // LEFT paid: a bill on which nothing is paid yet has no row there.
  return db.$queryRaw<MonthEntry[]>`
    WITH RECURSIVE entry AS MATERIALIZED (
    SELECT e.cme_id AS "cmeId", e.cme_month_id AS "monthId", e.cme_emp_id AS "empId", e.cme_emp_name AS name,
           NULLIF(btrim(m.emp_code), '') AS "empCode", e.cme_emp_branch_id AS "branchId", e.cme_payable AS payable,
           m.emp_commission_ledger_id AS "cardLedgerId", c.led_name AS "cardLedgerName", m.emp_commission_tds AS "tdsChoice",
           h.avh_voucher_id AS "voucherId", h.avh_acc_year::text AS "accYear", h.avh_voucher_refno AS "voucherNo",
           h.avh_voucher_date::text AS "voucherDate", h.avh_branch_id AS "voucherBranchId", h.avh_posted_on AS "postedOn",
           COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name) AS "postedBy",
           l.led_id AS "partyLedgerId", l.led_name AS "partyLedgerName",
           b.abl_id AS "billId", b.abl_doc_refno AS "billRefno",
           b.abl_acc_year AS bill_year, COALESCE(b.abl_bill_amount, h.avh_doc_amount) AS owed
      FROM sales.salesman_comm_month_emp e
      JOIN public.employee_master m ON m.emp_id = e.cme_emp_id
      LEFT JOIN accounts.acc_ledger_master c ON c.led_id = m.emp_commission_ledger_id
      LEFT JOIN accounts.acc_voucher_header h
        ON h.avh_company_id = ${companyId}::uuid AND h.avh_src_module = ${COMMISSION_SRC.module}
       AND h.avh_src_doc_type = ${COMMISSION_SRC.docType} AND h.avh_src_doc_id = e.cme_id
       AND h.avh_acc_year = ${yearsOf(years)} AND NOT h.avh_is_deleted AND h.avh_voucher_status <> 'CANCELLED'
      LEFT JOIN accounts.acc_ledger_master l ON l.led_id = h.avh_party_id
      LEFT JOIN accounts.acc_bill_balance b
        ON b.abl_voucher_id = h.avh_voucher_id AND b.abl_acc_year = h.avh_acc_year
       AND b.abl_acc_year = ${yearsOf(years)} AND b.abl_company_id = ${companyId}::uuid AND NOT b.abl_is_deleted
      LEFT JOIN public.user_master u ON u.usr_id = h.avh_user_id
     WHERE e.cme_month_id = ${idsOf(approvals.map((a) => a.monthId))}
       AND e.cme_acc_year = ${yearsOf([...new Set(approvals.map((a) => a.accYear.trim()))])}
       AND NOT e.cme_is_deleted),
    ${chainOf(companyId, Prisma.sql`SELECT e."billId" AS root, e."billId" AS id, e.bill_year AS year FROM entry e WHERE e."billId" IS NOT NULL`, years)},
    paid AS (
      SELECT c.root, sum(j.abj_amount) AS amount
        FROM chain c
        JOIN accounts.acc_bill_adjustment j
          ON j.abj_bill_id = c.id AND j.abj_bill_acc_year = c.year AND j.abj_acc_year = ${yearsOf(years)}
       WHERE j.abj_company_id = ${companyId}::uuid AND NOT j.abj_is_deleted AND NOT (j.abj_is_post_dated AND j.abj_adj_date > ${today}::date) AND ${SETTLES}
       GROUP BY c.root)
    SELECT e.*, CASE WHEN e."voucherId" IS NOT NULL THEN COALESCE(p.amount, 0) END AS paid,
           e.owed - COALESCE(p.amount, 0) AS balance
      FROM entry e
      LEFT JOIN paid p ON p.root = e."billId"
     ORDER BY e.name, e."empId", e."postedOn"`;
}

/** The credit leg of an entry, which its bill names. */
export async function creditLegId(
  db: Reader,
  companyId: string,
  voucherId: string,
  accYear: string,
): Promise<string> {
  const [row] = await db.$queryRaw<{ id: string }[]>`
    SELECT av_id AS id FROM accounts.acc_vouchers
     WHERE av_company_id = ${companyId}::uuid AND av_voucher_id = ${voucherId}::uuid AND av_acc_year = ${accYear}::bpchar AND av_dr_cr = 'CR' AND NOT av_is_deleted`;
  return row.id;
}

const chainOfBill = (
  companyId: string,
  bill: { billId: string; accYear: string },
  years: readonly string[],
) =>
  chainOf(
    companyId,
    Prisma.sql`SELECT ${bill.billId}::uuid AS root, ${bill.billId}::uuid AS id, ${bill.accYear}::bpchar AS year`,
    years,
  );

/** The last year the bill was carried forward to; null when it was not. */
export async function carriedInto(
  db: Reader,
  companyId: string,
  bill: { billId: string; accYear: string },
  years: readonly string[],
): Promise<string | null> {
  const [row] = await db.$queryRaw<{ year: string | null }[]>`
    WITH RECURSIVE ${chainOfBill(companyId, bill, years)}
    SELECT max(c.year)::text AS year FROM chain c WHERE c.id <> c.root`;
  return row.year?.trim() ?? null;
}

/** What other vouchers settled on a bill and is not taken back, a post-dated cheque included. */
export function settlements(
  db: Reader,
  companyId: string,
  bill: { billId: string; accYear: string },
  years: readonly string[],
): Promise<{ voucherNo: string | null; amount: Dec }[]> {
  // LEFT header: what is settled counts also when its voucher is not on this server.
  return db.$queryRaw<{ voucherNo: string | null; amount: Dec }[]>`
    WITH RECURSIVE ${chainOfBill(companyId, bill, years)}
    SELECT h.avh_voucher_refno AS "voucherNo", sum(j.abj_amount) AS amount
      FROM chain c
      JOIN accounts.acc_bill_adjustment j
        ON j.abj_bill_id = c.id AND j.abj_bill_acc_year = c.year AND j.abj_acc_year = ${yearsOf(years)}
      LEFT JOIN accounts.acc_voucher_header h
        ON h.avh_voucher_id = j.abj_voucher_id AND h.avh_acc_year = j.abj_voucher_acc_year AND h.avh_acc_year = ${yearsOf(years)}
     WHERE j.abj_company_id = ${companyId}::uuid AND NOT j.abj_is_deleted AND j.abj_reversal_of_id IS NULL AND ${SETTLES}
       AND NOT EXISTS (SELECT 1 FROM accounts.acc_bill_adjustment x
                        WHERE x.abj_reversal_of_id = j.abj_id AND x.abj_acc_year = ${yearsOf(years)} AND NOT x.abj_is_deleted)
     GROUP BY h.avh_voucher_refno ORDER BY min(j.abj_adj_date), 1`;
}

/** A payment holds the bill while it settles it: waiting for it here lets the check after this see what it settled. */
export async function lockBill(
  db: Db,
  companyId: string,
  bill: { billId: string; accYear: string },
): Promise<void> {
  await db.$queryRaw`
    SELECT abl_id FROM accounts.acc_bill_balance
     WHERE abl_company_id = ${companyId}::uuid AND abl_id = ${bill.billId}::uuid AND abl_acc_year = ${bill.accYear}::bpchar FOR UPDATE`;
}

export async function closeBill(
  db: Db,
  companyId: string,
  bill: { billId: string; accYear: string },
  actor: string,
): Promise<void> {
  await db.$executeRaw`
    UPDATE accounts.acc_bill_balance
       SET abl_is_deleted = true, abl_is_active = false, abl_modified_on = now(), abl_modified_by = ${actor}
     WHERE abl_company_id = ${companyId}::uuid AND abl_id = ${bill.billId}::uuid AND abl_acc_year = ${bill.accYear}::bpchar AND NOT abl_is_deleted`;
}

export async function markCancelledBy(
  db: Db,
  companyId: string,
  voucher: { voucherId: string; accYear: string },
  userId: string,
): Promise<void> {
  await db.$executeRaw`
    UPDATE accounts.acc_voucher_header SET avh_status_by = ${userId}::uuid
     WHERE avh_company_id = ${companyId}::uuid AND avh_voucher_id = ${voucher.voucherId}::uuid AND avh_acc_year = ${voucher.accYear}::bpchar`;
}

export async function commissionVoucherType(db: Reader): Promise<number> {
  const [row] = await db.$queryRaw<{ id: number }[]>`
    SELECT vchr_type_id AS id FROM accounts.acc_voucher_types WHERE vchr_type_code = ${COMMISSION_VOUCHER_TYPE}`;
  if (!row)
    throw new Error(
      `voucher type ${COMMISSION_VOUCHER_TYPE} is missing: run migration 20261229200000`,
    );
  return row.id;
}

/** Shops with a mapping of their own for these roles; every other shop takes the company's. */
export async function branchesWithOwnMapping(
  db: Reader,
  roles: readonly string[],
): Promise<Set<string>> {
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT alm_branch_id AS id FROM accounts.acc_ledger_map
     WHERE alm_role = ANY(${[...roles]}::text[]) AND alm_branch_id IS NOT NULL AND NOT alm_is_deleted AND alm_is_active`;
  return new Set(rows.map((r) => r.id));
}

export interface GroupKind {
  /** Assets, Liabilities, Income or Expenses; a group the shop made itself can have none. */
  nature: string | null;
  /** General, Party, Tax, Bank, Cash or SalesPurchase. */
  profile: string;
}

export async function groupKinds(
  db: Reader,
  groupIds: readonly string[],
): Promise<Map<string, GroupKind>> {
  const rows = await db.$queryRaw<(GroupKind & { id: string })[]>`
    SELECT acc_group_id AS id, acc_group_nature AS nature, acc_ledger_profile AS profile
      FROM accounts.acc_group_master WHERE acc_group_id = ${idsOf(groupIds)}`;
  return new Map(rows.map((r) => [r.id, { nature: r.nature, profile: r.profile }]));
}

/** The first and the last accounting year in which a ledger has open bills. */
export async function openBillYears(
  db: Reader,
  companyId: string,
  ledgerIds: readonly string[],
): Promise<Map<string, { first: string; last: string }>> {
  const rows = await db.$queryRaw<{ id: string; first: string; last: string }[]>`
    SELECT abl_party_id AS id, min(abl_acc_year)::text AS first, max(abl_acc_year)::text AS last
      FROM accounts.acc_bill_balance
     WHERE abl_company_id = ${companyId}::uuid AND abl_party_id = ${idsOf(ledgerIds)}
       AND abl_pending_amount > 0 AND NOT abl_is_deleted
     GROUP BY abl_party_id`;
  return new Map(rows.map((r) => [r.id, { first: r.first.trim(), last: r.last.trim() }]));
}
