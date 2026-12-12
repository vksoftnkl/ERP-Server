import { Prisma } from '@prisma/client';
import {
  throwAccountsBadRequest,
  type AccountsWriteClient,
} from 'src/common/utils/module-service.utils';
import type { OpeningBalanceErrorDetail } from './types/opening-balance-api.types';
import {
  BALANCE_SHEET_NATURES,
  FiscalYearStatus,
  OPENING_SRC_DOC_TYPE,
  OpeningSource,
  OpeningStaleReason,
} from './types/opening-balance-enum';
import { OpeningBalanceErrorCode } from './types/opening-balance-error-codes';
import { isAccYearAfter, isValidAccYear } from './opening-balance.utils';
import type { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { booksBeginOf } from 'src/modules/txn-date/business-day';
import type { TxnDateRefusal } from 'src/modules/txn-date/txn-date.types';
import { TXN_DATE_ERR, throwTxnDate } from 'src/modules/txn-date/txn-date.errors';

/**
 * The checks that are not any one endpoint's, shared by the three services so
 * that a rule is written once. Each is something ONLY the service can enforce
 * (§7) or something the database enforces with a message nobody can read
 * (§5.1 rule 8).
 */

export type OpeningWriteClient = AccountsWriteClient;

/** A ledger the company may open, with everything the rules need to judge it. */
export interface VisibleLedger {
  ledId: string;
  ledName: string;
  ledCompanyId: string | null;
  ledIsBillByBill: boolean;
  groupName: string | null;
  groupNature: string | null;
}

// ─── §7.4 — the year's format; its state is the txn date guard's (P2-2) ──────

/**
 * Only the FORMAT of the year now. Txn date rule P2-2 (plan §5.8 row 2, Addendum 12-12 Q4) moved the rest to the shared
 * date guard (`openingDateRefusals` below): a year with no fiscal_years row is refused TXN_YEAR_NOT_SET_UP (the old "a year
 * with no row is allowed" is gone), a year that is not OPEN is VCH_YEAR_CLOSED (422; OPENING_YEAR_NOT_OPEN, a 400, is
 * retired), and the books lock freezes the openings. The delete route (Q10) keeps this format check plus
 * `assertYearOpenForDelete` (owner 12-12: no delete in a closed year).
 */
export async function assertAccYearWritable(
  _client: OpeningWriteClient,
  _companyId: string,
  accYear: string,
  field: string,
): Promise<void> {
  if (!isValidAccYear(accYear)) {
    throwAccountsBadRequest<OpeningBalanceErrorDetail>('Validation failed', [
      {
        field,
        message: `"${accYear}" is not an accounting year — expected YYYY-YYYY with the second half one greater than the first`,
        code: OpeningBalanceErrorCode.ACC_YEAR_INVALID,
      },
    ]);
  }
}

/**
 * Owner 12-12 (follow-up to Q10): a delete gets no DATE check (no working date, tick or books lock), but an opening row of a
 * year that is not OPEN still may not be deleted, as before P2-2. 422 VCH_YEAR_CLOSED, the date guard's answer and wording
 * (field accYear). A year with no fiscal_years row is left alone, as the delete always did.
 */
export async function assertYearOpenForDelete(
  client: OpeningWriteClient,
  companyId: string,
  accYear: string,
): Promise<void> {
  const year = await client.fiscalYear.findFirst({
    where: { compId: companyId, fyYearName: accYear, isDeleted: false },
    select: { fyStatus: true, fyYearName: true },
  });
  if (year && year.fyStatus !== (FiscalYearStatus.OPEN as string)) {
    throwTxnDate([
      {
        code: TXN_DATE_ERR.YEAR_CLOSED,
        field: 'accYear',
        message: `Accounting year ${year.fyYearName} is ${year.fyStatus}`,
        params: { accYear: year.fyYearName },
      },
    ]);
  }
}

/** The variant key of an opening bill's date refusal (catalogue TXN_PARTY_DATE_AFTER_DOC `source=OPENING_BILL`). */
export const OPENING_BILL_SOURCE = 'OPENING_BILL';

/**
 * Txn date rule P2-2 (plan §5.8 row 2, decision 57; Addendum 12-12 Q3 / Q4): there is no date on the screen — an opening is
 * judged as a SETUP document dated the year's BOOKS-BEGIN date (max(fy_books_begin_date, fy_begin_date); a year with no row:
 * its nominal 01/04, which the guard answers TXN_YEAR_NOT_SET_UP). Rules: the year set up and OPEN, the books-begin date not
 * after today (Q3: EQUAL passes even when it is after today — SETUP), not in the books lock, the tick when it is before
 * today. Warnings are dropped. Never throws.
 */
export async function openingDateRefusals(
  txnDate: Pick<TxnDateService, 'checkDocDate'>,
  client: OpeningWriteClient,
  p: { companyId: string; branchId: string | null; accYear: string; field: string; userId: string },
): Promise<{ booksBegin: string; refusals: TxnDateRefusal[] }> {
  const booksBegin = (await booksBeginOf(client, p.companyId, p.accYear)) ?? `${p.accYear.slice(0, 4)}-04-01`;
  const all = await txnDate.checkDocDate(client, {
    companyId: p.companyId, branchId: p.branchId, accYear: p.accYear, docDate: booksBegin, field: p.field, userId: p.userId,
    kind: 'SETUP', mode: 'NEW',
  });
  return { booksBegin, refusals: all.filter((r) => !r.warning) };
}

// ─── §4.1 / §5.1 rule 2 — which ledgers this company may open ────────────────

/**
 * DECISION 10, as the plan assumes it: **global ledgers plus this company's
 * own**. `led_company_id` is nullable — a ledger is global (NULL) or owned by
 * exactly one company — so without the second term one company's private
 * ledgers are listed to, and openable by, every other.
 *
 * fk_op_ledger proves a ledger EXISTS. It says nothing about whether this
 * company may use it, which is why this check cannot be left to the database.
 *
 * Returns every visible ledger including the unclassified ones; callers split
 * them by nature, because "unclassified" is reported rather than dropped
 * (§12).
 */
export async function loadVisibleLedgers(
  client: OpeningWriteClient,
  companyId: string,
): Promise<Map<string, VisibleLedger>> {
  const ledgers = await client.accLedgerMaster.findMany({
    where: {
      ledIsDeleted: false,
      OR: [{ ledCompanyId: null }, { ledCompanyId: companyId }],
    },
    select: {
      ledId: true,
      ledName: true,
      ledCompanyId: true,
      ledIsBillByBill: true,
      accGroupMaster: { select: { accGroupName: true, accGroupNature: true } },
    },
    orderBy: { ledName: 'asc' },
  });

  return new Map(
    ledgers.map((ledger) => [
      ledger.ledId,
      {
        ledId: ledger.ledId,
        ledName: ledger.ledName,
        ledCompanyId: ledger.ledCompanyId,
        ledIsBillByBill: ledger.ledIsBillByBill,
        groupName: ledger.accGroupMaster?.accGroupName ?? null,
        groupNature: ledger.accGroupMaster?.accGroupNature ?? null,
      },
    ]),
  );
}

export function isBalanceSheetNature(nature: string | null): boolean {
  return nature !== null && (BALANCE_SHEET_NATURES as readonly string[]).includes(nature);
}

// ─── §5.5 rule 4 — editing year N stales N+1 ─────────────────────────────────

/**
 * An edit to year N's openings, or to an OPENING bill of N, moves N's closing.
 * Every CARRY_FORWARD row in a LATER year was derived from that closing, so it
 * is now derived from a figure that no longer exists.
 *
 * **Flag, never correct.** The later figure may already have been reported, and
 * silently moving it would change a number somebody has already signed. The
 * screen shows the flag and the accountant decides whether to regenerate.
 *
 * Only CARRY_FORWARD rows are touched: a MANUAL row in a later year is a human's
 * own figure and was never derived from anything (§7.3 is the same principle on
 * the write side).
 *
 * Scope: when this write is company-level (`branchId` null) every branch's rows
 * for the later year are staled, because a company-level closing feeds all of
 * them. A branch-level write stales that branch and the company-level rows.
 */
export async function staleLaterYears(
  client: OpeningWriteClient,
  params: {
    companyId: string;
    branchId: string | null;
    accYear: string;
    reason: OpeningStaleReason;
    refId: string | null;
  },
): Promise<string[]> {
  const laterYears = await client.accOpeningBalance.findMany({
    where: {
      opCompanyId: params.companyId,
      opIsDeleted: false,
      opSource: OpeningSource.CARRY_FORWARD,
      opIsStale: false,
      ...(params.branchId === null
        ? {}
        : { OR: [{ opBranchId: params.branchId }, { opBranchId: null }] }),
    },
    select: { opAccYear: true },
    distinct: ['opAccYear'],
  });

  const affected = laterYears
    .map((row) => row.opAccYear)
    .filter((year) => isAccYearAfter(year, params.accYear));

  if (affected.length === 0) {
    return [];
  }

  await client.accOpeningBalance.updateMany({
    where: {
      opCompanyId: params.companyId,
      opAccYear: { in: affected },
      opIsDeleted: false,
      opSource: OpeningSource.CARRY_FORWARD,
      opIsStale: false,
      ...(params.branchId === null
        ? {}
        : { OR: [{ opBranchId: params.branchId }, { opBranchId: null }] }),
    },
    data: {
      opIsStale: true,
      opStaleSince: new Date(),
      opStaleReason: params.reason,
      opStaleRefId: params.refId,
      opStaleRefAccYear: params.refId ? params.accYear : null,
    },
  });

  return affected.sort();
}

// ─── OPENING bills attached to an opening row ────────────────────────────────

/**
 * How many live OPENING bills point at each of these openings, keyed on the
 * source link rather than on (company, year, party) — which would also sweep up
 * the party's SALES bills of the same year and make the tie meaningless (§7.2).
 */
export async function countBillsByOpening(
  client: OpeningWriteClient,
  accYear: string,
  opIds: readonly string[],
): Promise<Map<string, number>> {
  if (opIds.length === 0) {
    return new Map();
  }

  const grouped = await client.accBillBalance.groupBy({
    by: ['ablSrcDocId'],
    where: {
      ablSrcDocType: OPENING_SRC_DOC_TYPE,
      ablSrcDocId: { in: [...opIds] },
      ablAccYear: accYear,
      ablIsDeleted: false,
    },
    _count: { _all: true },
  });

  return new Map(
    grouped
      .filter((row): row is typeof row & { ablSrcDocId: string } => row.ablSrcDocId !== null)
      .map((row) => [row.ablSrcDocId, row._count._all]),
  );
}

export type { Prisma };
