import {
  ConflictException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { buildErrorResponse, type ModuleErrorDetail } from '../../../common/utils/module-shared.utils';

/**
 * Txn date rule plan rev 2.1 §4.3 / §4.5 — the Start New Year refusals (catalogue rows in
 * prisma/seed/Error_Messages.json 2026-12-04.1). The client words its box by `code` alone.
 *
 *   403 FY_START_RIGHT      no `um_can_create` on menu 312 "Start New Year" (Company edit is not enough)
 *   422 FY_START_TOO_EARLY  the business day is before the new year's first day
 *   409 FY_NEXT_EXISTS      the year is already there (found after the lock, or the insert raced)
 *   409 FY_START_ON_LIVE    a LIVE-role server (years are started at the shop's own server)
 */
export const FY_ERR = {
  RIGHT: 'FY_START_RIGHT',
  TOO_EARLY: 'FY_START_TOO_EARLY',
  NEXT_EXISTS: 'FY_NEXT_EXISTS',
  ON_LIVE: 'FY_START_ON_LIVE',
} as const;

export interface FiscalYearErrorDetail extends ModuleErrorDetail {
  params?: Record<string, string>;
}

export function fyForbidden(message: string, detail: FiscalYearErrorDetail): never {
  throw new ForbiddenException(buildErrorResponse<FiscalYearErrorDetail>(message, [detail]));
}

export function fyUnprocessable(message: string, detail: FiscalYearErrorDetail): never {
  throw new UnprocessableEntityException(buildErrorResponse<FiscalYearErrorDetail>(message, [detail]));
}

export function fyConflict(message: string, detail: FiscalYearErrorDetail): never {
  throw new ConflictException(buildErrorResponse<FiscalYearErrorDetail>(message, [detail]));
}
