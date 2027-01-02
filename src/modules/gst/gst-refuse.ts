import { HttpException } from '@nestjs/common';
import { AuthErrorCode } from 'src/modules/auth/types/auth-error-codes';
import { buildErrorResponse } from 'src/common/utils/module-shared.utils';

/** The refusals of the document routes (plan-einvoice-ewaybill-2026-12-31 E9). Worded in Error_Messages.json. */
export const GST_DOC_CODES = {
  NOT_THIS_SERVER: 'GST_NOT_THIS_SERVER',
  OTHER_SERVER_SENDS: 'GST_OTHER_SERVER_SENDS',
  SERVER_ROLE_MISSING: 'GST_SERVER_ROLE_MISSING',
  NOT_FOUND: 'GST_DOC_NOT_FOUND',
  NOT_NEEDED: 'GST_NOT_NEEDED',
  ALREADY_MADE: 'GST_ALREADY_MADE',
  BEING_SENT: 'GST_BEING_SENT',
  IN_FILE: 'GST_IN_FILE',
  LEFT_OUT: 'GST_LEFT_OUT',
  NOT_LEFT_OUT: 'GST_NOT_LEFT_OUT',
  NOT_MADE: 'GST_NOT_MADE',
  BILL_CANCELLED: 'GST_BILL_CANCELLED',
  CANCELLED_ON_PORTAL: 'GST_CANCELLED_ON_PORTAL',
  CANCEL_EWAY_FIRST: 'GST_CANCEL_EWAY_FIRST',
  BILL_STAYS: 'GST_BILL_STAYS',
  STAYS_UNKNOWN: 'GST_STAYS_UNKNOWN',
  NUMBER_TWICE: 'GST_NUMBER_TWICE',
  IRN_SHAPE: 'GST_IRN_SHAPE',
  EWB_NO_SHAPE: 'GST_EWB_NO_SHAPE',
  QR_OTHER_BILL: 'GST_QR_OTHER_BILL',
  QR_NOT_READ: 'GST_QR_NOT_READ',
  REASON_MISSING: 'GST_REASON_MISSING',
  DATE_BEFORE_BILL: 'GST_DATE_BEFORE_BILL',
  DATE_FUTURE: 'GST_DATE_FUTURE',
  VALID_BEFORE_MADE: 'GST_VALID_BEFORE_MADE',
  EWB_TOO_OLD: 'GST_EWB_TOO_OLD',
  NO_GSTIN: 'GST_NO_GSTIN',
  LIST_DATES: 'GST_LIST_DATES',
  COMPANY_NOT_ALLOWED: AuthErrorCode.COMPANY_NOT_ALLOWED,
  BRANCH_NOT_ALLOWED: AuthErrorCode.BRANCH_NOT_ALLOWED,
} as const;

const C = GST_DOC_CODES;
/** 409 unless listed: the request is fine, the state of things refuses it. */
const STATUS_OF: Readonly<Record<string, number>> = {
  [C.NOT_FOUND]: 404,
  [C.LIST_DATES]: 400,
  [C.COMPANY_NOT_ALLOWED]: 403,
  [C.BRANCH_NOT_ALLOWED]: 403,
  [C.NOT_NEEDED]: 422,
  [C.IRN_SHAPE]: 422,
  [C.EWB_NO_SHAPE]: 422,
  [C.QR_OTHER_BILL]: 422,
  [C.QR_NOT_READ]: 422,
  [C.REASON_MISSING]: 422,
  [C.DATE_BEFORE_BILL]: 422,
  [C.DATE_FUTURE]: 422,
  [C.VALID_BEFORE_MADE]: 422,
  [C.EWB_TOO_OLD]: 422,
};

/** Throw one coded refusal. `params` fill the {names} of its wording. */
export function gstRefuse(
  code: string,
  message: string,
  field: string,
  params?: Record<string, string>,
): never {
  throw new HttpException(
    buildErrorResponse(message, [{ field, code, message, ...(params ? { params } : {}) }]),
    STATUS_OF[code] ?? 409,
  );
}

/** The first coded detail of a refusal thrown on the way, for a call that goes on with the other documents. */
export function refusalOf(
  error: unknown,
): { code: string; message: string; params?: Record<string, string> } | null {
  if (!(error instanceof HttpException) || error.getStatus() >= 500) {
    return null;
  }
  const body = error.getResponse() as {
    errors?: { code?: string; message?: string; params?: Record<string, string> }[];
  };
  const first = body.errors?.[0];
  return first?.code
    ? { code: first.code, message: first.message ?? error.message, params: first.params }
    : null;
}
