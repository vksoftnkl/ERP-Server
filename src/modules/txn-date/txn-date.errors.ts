import { UnprocessableEntityException } from '@nestjs/common';
import { buildErrorResponse, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import type { TxnDateRefusal } from './txn-date.types';

/**
 * Txn date rule plan rev 2.1 §4.1 / §4.5 — the date guard's codes. Every one is a catalogue row
 * (prisma/seed/Error_Messages.json 2026-12-04.1); `rule` / `source` / `field` pick the variant
 * and `params` fill the placeholders (error-wording.ts). All answer 422 (decision 47),
 * VCH_YEAR_CLOSED included. SALES_DAY_CLOSED and VCH_YEAR_CLOSED are reused rows.
 */
export const TXN_DATE_ERR = {
  OUTSIDE_YEAR: 'TXN_DATE_OUTSIDE_YEAR',
  FUTURE: 'TXN_DATE_FUTURE',
  NO_RIGHT: 'TXN_DATE_NO_RIGHT',
  BEYOND_USER_DAYS: 'TXN_DATE_BEYOND_USER_DAYS',
  BOOKS_LOCKED: 'TXN_DATE_BOOKS_LOCKED',
  YEAR_NOT_SET_UP: 'TXN_YEAR_NOT_SET_UP',
  YEAR_CLOSED: 'VCH_YEAR_CLOSED',
  DAY_CLOSED: 'SALES_DAY_CLOSED',
  PARTY_DATE_AFTER_DOC: 'TXN_PARTY_DATE_AFTER_DOC',
  PARTY_DATE_FUTURE: 'TXN_PARTY_DATE_FUTURE',
  PLAN_DATE_BEFORE_DOC: 'TXN_PLAN_DATE_BEFORE_DOC',
  CLOCK_BEHIND: 'TXN_CLOCK_BEHIND_LAST_ENTRY',
  /** P2-2 (owner Q8, 12-12): a document dated before the document it comes from (PE before its GRN, a return before its
   *  bill / GRN, a Shortage Receipt before the GRN / bill whose short it receives). Not a PE made from a PO only. */
  BEFORE_SOURCE: 'TXN_DATE_BEFORE_SOURCE',
  /** P2-4 adds the catalogue rows of these two (§3.2); the guard already knows them. */
  MOBILE_DATE_TOO_OLD: 'TXN_MOBILE_DATE_TOO_OLD',
  EINV_DATE_TOO_OLD: 'SALES_EINV_DATE_TOO_OLD',
} as const;

/** The rule names a refusal's `rule` key carries (the catalogue variants). */
export const TXN_DATE_RULE = {
  CHANGE: 'CHANGE',
  BOOKS_BEGIN: 'BOOKS_BEGIN',
} as const;

export interface TxnDateErrorDetail extends ModuleErrorDetail {
  params: Record<string, string>;
  rule?: string;
  source?: string;
}

/** 422 with every refusal (warnings are not refusals and are left out). */
export function throwTxnDate(refusals: readonly TxnDateRefusal[]): never {
  const errors: TxnDateErrorDetail[] = refusals.map((r) => ({
    field: r.field,
    code: r.code,
    message: r.message,
    params: r.params,
    ...(r.rule ? { rule: r.rule } : {}),
    ...(r.source ? { source: r.source } : {}),
  }));
  throw new UnprocessableEntityException(
    buildErrorResponse<TxnDateErrorDetail>(errors[0]?.message ?? 'The date cannot be used', errors),
  );
}

/** 422 TXN_YEAR_NOT_SET_UP for GET /txn/date-window (field accYear). */
export function throwYearNotSetUp(accYear: string): never {
  return throwTxnDate([
    {
      code: TXN_DATE_ERR.YEAR_NOT_SET_UP,
      field: 'accYear',
      message: `${accYear} is not started for this company`,
      params: { accYear },
    },
  ]);
}
