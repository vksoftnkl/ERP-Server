import { Prisma } from '@prisma/client';
import { wordingFor } from '../../../common/error-wording/error-wording';
import type { MonthEntry } from './salesman-commission.accounts.sql';
import { money, monthLabel } from './salesman-commission.present';
import {
  type AccountsPayload,
  type AccountsRow,
  type SalesmanCommissionErrorDetail,
  SalesmanCommissionErrorCode as Code,
  type SalesmanRow,
  type StatementNote,
  type Totals,
} from './types/salesman-commission.types';

/** Accounts (step 4): what each salesman still needs before he can be posted, and the figures shown. No database. */
type Dec = Prisma.Decimal;
const ZERO = new Prisma.Decimal(0);
const sum = <T>(rows: readonly T[], of: (r: T) => Dec | null): string =>
  money(rows.reduce((total, r) => total.plus(of(r) ?? ZERO), ZERO));

/** `emp_commission_tds` when no TDS is taken in this entry. Null = not decided; anything else is a section. */
export const NO_TDS = 'NONE';

/** A ledger as the entry sees it. */
export interface PartyLedger {
  ledgerId: string;
  name: string;
  /** Active, not deleted, of this company or shared, on the liabilities side, and no capital, loan, tax, cash or bank ledger. */
  isFit: boolean;
  isBillByBill: boolean;
}

export interface Problem {
  code: Code;
  empId: string | null;
  message: string;
  params?: Record<string, string>;
  /** Picks the words, where a code has several. */
  rule?: string;
}

/** The ledger of the role in Ledger Mapping, and why it cannot be used. */
export interface ExpenseLedger {
  ledgerId: string;
  name: string;
  fault: 'INACTIVE' | 'NOT_EXPENSE' | null;
}

/** A salesman with something to pay and no entry yet, and what was found for him. */
export interface Candidate {
  entry: MonthEntry;
  /** Null when there is none on the card and no common one. */
  ledger: PartyLedger | null;
  /** The expense ledger of his shop; null when it is not set. */
  expense: ExpenseLedger | null;
}

/** His entry of an approval that does not count. It has to go before this approval's can be posted. */
export function otherApproval(month: string, entry: MonthEntry): Problem {
  const params = { name: entry.name, month: monthLabel(month), voucher: entry.voucherNo ?? '' };
  const message = `${params.name}: ${params.month} was approved on two servers and the other approval is already in accounts as ${params.voucher}.`;
  return { code: Code.OTHER_APPROVAL_POSTED, empId: entry.empId, message, params };
}

/** Everything missing, once each: a common ledger or the expense ledger is one thing to fix for all salesmen. */
export function problemsOf(c: Candidate): Problem[] {
  const { empId, name, tdsChoice } = c.entry;
  const out: Problem[] = [];
  if (!c.expense) {
    out.push({
      code: Code.EXPENSE_LEDGER,
      empId: null,
      message: 'The expense ledger for salesman commission is not set.',
    });
  } else if (c.expense.fault) {
    const what = c.expense.fault === 'INACTIVE' ? 'is inactive' : 'is not an expense ledger';
    out.push({
      code: Code.EXPENSE_LEDGER,
      empId: null,
      message: `${c.expense.name}, the ledger set for salesman commission, ${what}.`,
      params: { ledger: c.expense.name },
      rule: c.expense.fault,
    });
  }
  const { ledger } = c;
  if (!ledger) {
    out.push({
      code: Code.SALESMAN_LEDGER,
      empId,
      message: `${name} has no commission ledger.`,
      params: { name },
    });
  } else if (!ledger.isFit) {
    out.push({
      code: Code.LEDGER_NOT_FIT,
      empId,
      message: `Ledger ${ledger.name} of ${name} cannot be used.`,
      params: { ledger: ledger.name, name },
    });
  } else if (!ledger.isBillByBill) {
    out.push({
      code: Code.LEDGER_NOT_BILLWISE,
      empId,
      message: `Ledger ${ledger.name} is not bill by bill.`,
      params: { ledger: ledger.name },
    });
  }
  if (tdsChoice === null) {
    out.push({
      code: Code.TDS_NOT_DECIDED,
      empId,
      message: `TDS on commission is not decided for ${name}.`,
      params: { name },
    });
  } else if (tdsChoice !== NO_TDS) {
    out.push({
      code: Code.TDS_NOT_READY,
      empId,
      message: `${name} is set to take TDS as commission. NexERP cannot work that out yet.`,
      params: { name },
    });
  }
  return out;
}

/** What the books check of the vouchers would say after the post: ledger balance and open bills, credit below 0. */
export interface BooksDifference {
  balance: Dec;
  bills: Dec;
  /** The first and the last year with open bills. */
  first: string;
  last: string;
}

/** Most often a bill of the old year is open and its balance is not in the new year. */
export function booksDiffer(
  name: string,
  ledger: string,
  year: string,
  d: BooksDifference,
): Omit<Problem, 'empId'> {
  const side = (v: Dec) => (v.isZero() ? '0.00' : `${money(v.abs())} ${v.lt(0) ? 'Cr' : 'Dr'}`);
  const [bills, balance] = [side(d.bills), side(d.balance)];
  const line = `${name}: the open bills of ${ledger} come to ${bills}, but its balance in ${year} is ${balance}.`;
  const params = { name, ledger, year, bills, balance };
  if (d.first < year) {
    const message = `${line} Bills of ${d.first} are still open on it.`;
    return {
      code: Code.BOOKS_DIFFER,
      message,
      params: { ...params, from: d.first },
      rule: 'OLD_YEAR',
    };
  }
  if (d.last > year) {
    const message = `${line} It already has open bills of ${d.last}.`;
    return {
      code: Code.BOOKS_DIFFER,
      message,
      params: { ...params, later: d.last },
      rule: 'NEW_YEAR',
    };
  }
  return { code: Code.BOOKS_DIFFER, message: line, params };
}

export function allProblems(candidates: readonly Candidate[]): Problem[] {
  const seen = new Map<string, Problem>();
  for (const p of candidates.flatMap(problemsOf)) {
    if (!seen.has(p.message)) seen.set(p.message, p);
  }
  return [...seen.values()];
}

export const problemDetail = (p: Problem): SalesmanCommissionErrorDetail => ({
  field: p.empId ? 'empId' : 'expenseLedger',
  message: p.message,
  code: p.code,
  ...(p.empId ? { empId: p.empId } : {}),
  ...(p.params ? { params: p.params } : {}),
  ...(p.rule ? { rule: p.rule } : {}),
});

/** For the window. The next step comes from the same words as `errors[].user` of a refusal. */
export const problemRow = (p: Problem): AccountsPayload['problems'][number] => ({
  code: p.code,
  empId: p.empId,
  message: p.message,
  todo: wordingFor({ ...problemDetail(p) })?.todo ?? '',
});

export const tdsReasonOf = (choice: string | null): string => {
  if (choice === null) return 'Not decided on the employee card';
  return choice === NO_TDS
    ? 'No TDS in this entry'
    : `TDS as commission (${choice}), not ready yet`;
};

/**
 * "Commission Dec 2026 ZTE01". Where two salesmen of the month are owed on one ledger the name is added, since the bill is
 * all the payment screens show of them. A number already on that ledger gets a counter: `ux_abl_doc_refno` allows it once.
 */
export function billRefnos(
  month: string,
  toPost: readonly { cmeId: string; ledgerId: string; empCode: string | null; name: string }[],
  isShared: (ledgerId: string) => boolean,
  taken: readonly { ledgerId: string | null; refno: string | null }[],
): Map<string, string> {
  const label = `${monthLabel(month).slice(0, 3)} ${month.slice(0, 4)}`;
  const used = new Set(taken.map((t) => `${t.ledgerId}|${t.refno?.toUpperCase()}`));
  const out = new Map<string, string>();
  for (const e of toPost) {
    const who =
      isShared(e.ledgerId) && e.empCode ? `${e.empCode} ${e.name}` : (e.empCode ?? e.name);
    const base = `Commission ${label} ${who}`.slice(0, 94);
    let refno = base;
    for (let n = 2; used.has(`${e.ledgerId}|${refno.toUpperCase()}`); n++) refno = `${base} (${n})`;
    used.add(`${e.ledgerId}|${refno.toUpperCase()}`);
    out.set(e.cmeId, refno);
  }
  return out;
}

/** For the statement, whose columns are those of the approval that counts. */
export const otherEntryNote = (e: MonthEntry): StatementNote => ({
  code: 'APPROVED_TWICE',
  text:
    `${e.name}: ${e.voucherNo} in accounts is from the approval that is not used ` +
    `(owed ${money(e.owed ?? ZERO)}, paid ${money(e.paid ?? ZERO)}). It is not in the columns here.`,
});

const tdsOf = (e: MonthEntry): Dec | null => (e.owed ? e.payable.minus(e.owed) : null);

/** The columns of the statement; all null for a salesman without an entry. */
export const entryColumns = (
  e: MonthEntry | undefined,
): Pick<
  SalesmanRow,
  'tds' | 'owed' | 'paid' | 'balance' | 'voucherNo' | 'partyLedgerId' | 'partyLedgerName'
> => {
  const text = (v: Dec | null | undefined) => (v ? money(v) : null);
  return {
    tds: text(e && tdsOf(e)),
    owed: text(e?.owed),
    paid: text(e?.paid),
    balance: text(e?.balance),
    voucherNo: e?.voucherNo ?? null,
    partyLedgerId: e?.partyLedgerId ?? null,
    partyLedgerName: e?.partyLedgerName ?? null,
  };
};

export const entryTotals = (
  rows: readonly MonthEntry[],
): Pick<Totals, 'tds' | 'owed' | 'paid' | 'balance' | 'entries'> => ({
  tds: sum(rows, tdsOf),
  owed: sum(rows, (r) => r.owed),
  paid: sum(rows, (r) => r.paid),
  balance: sum(rows, (r) => r.balance),
  entries: rows.filter((r) => r.voucherId).length,
});

/**
 * A month approved on two servers has two rows for a salesman whose entry is under the other approval (`others`): his
 * commission counts once. What is in accounts counts always, so for him the row that waits is left out of `owed`.
 */
export const accountsTotals = (
  rows: readonly AccountsRow[],
  others: ReadonlySet<string> = new Set(),
) => {
  const isOther = (r: AccountsRow) => others.has(r.cmeId);
  const counting = new Set(rows.filter((r) => !isOther(r)).map((r) => r.empId));
  const elsewhere = new Set(rows.filter(isOther).map((r) => r.empId));
  const toPay = rows.filter((r) => !isOther(r) || !counting.has(r.empId));
  const owed = rows.filter((r) => r.voucherId || !elsewhere.has(r.empId));
  const of = (from: readonly AccountsRow[], key: 'toPay' | 'tds' | 'owed' | 'paid' | 'balance') =>
    sum(from, (r) => (r[key] === null ? null : new Prisma.Decimal(r[key])));
  return {
    toPay: of(toPay, 'toPay'),
    tds: of(owed, 'tds'),
    owed: of(owed, 'owed'),
    paid: of(rows, 'paid'),
    balance: of(rows, 'balance'),
    entries: rows.filter((r) => r.voucherId).length,
  };
};
