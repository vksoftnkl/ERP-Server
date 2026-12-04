import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { buildErrorResponse, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import { AuthErrorCode } from '../auth/types/auth-error-codes';

/**
 * Txn date rule plan rev 2.1 §4.0 / §4.5 — the clock refusals. The Qt client words its box by
 * `code` alone (notes 119); `source` picks the catalogue variant (AUTH_CLOCK_SKEW source=internet,
 * error-wording.ts) and `params` fill the placeholders (dates dd/MM/yyyy, times
 * dd/MM/yyyy hh:mm AM on the shop's clock).
 *
 *   AUTH_CLOCK_SKEW               403 at login, 422 on a write (source pc | internet)
 *   TXN_CLOCK_BEHIND_LAST_ENTRY   403 at login (BLOCK, not a SUPER ADMIN); 422 from the guard
 *   CLOCK_RESET_NOT_SUPER_ADMIN   403 POST /clock/reset by anyone but a SUPER ADMIN
 *   CLOCK_RESET_REASON_REQUIRED   422 POST /clock/reset with a reason under 10 letters
 *
 * Login refusals are 403, never 401: a client refreshes and retries on a 401.
 */
export const CLOCK_ERR = {
  SKEW: AuthErrorCode.CLOCK_SKEW,
  BEHIND_LAST_ENTRY: 'TXN_CLOCK_BEHIND_LAST_ENTRY',
  RESET_NOT_SUPER_ADMIN: 'CLOCK_RESET_NOT_SUPER_ADMIN',
  RESET_REASON_REQUIRED: 'CLOCK_RESET_REASON_REQUIRED',
} as const;

export interface ClockErrorDetail extends ModuleErrorDetail {
  /** pc | internet — the AUTH_CLOCK_SKEW wording variant. */
  source?: string;
  params?: Record<string, string>;
}

export function clockForbidden(message: string, detail: ClockErrorDetail): never {
  throw new ForbiddenException(buildErrorResponse<ClockErrorDetail>(message, [detail]));
}

export function clockUnprocessable(message: string, detail: ClockErrorDetail): never {
  throw new UnprocessableEntityException(buildErrorResponse<ClockErrorDetail>(message, [detail]));
}
