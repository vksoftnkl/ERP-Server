import { ConflictException, GoneException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  assertMenuRight,
  RIGHT_COLUMN,
  type MenuRight,
  type MenuRights,
} from '../../../common/posting/rights';
import {
  buildErrorResponse,
  throwBadRequest,
  throwForbidden,
  throwNotFound,
  throwUnprocessable,
} from '../../../common/utils/module-shared.utils';
import type { PriceListRights } from './types/price-list.types';

/** Reports › Price List (plan 2026-12-14 PL-01). */
export const PRICE_LIST_MENU_ID = 317;
export const PRICE_LIST_CODE_PREFIX = 'PRICE_LIST';

/**
 * Every refusal of the module (plan §4.3). The wording lives in
 * prisma/seed/Error_Messages.json (catalogue 2026-12-14.4; SENT_OTHER_CUSTOMER and
 * STAFF_DESIGN_ONLY 2026-12-15.4); the rename 409 is
 * the `action=rename` variant of TEMPLATE_NAME_TAKEN (the detail carries
 * `action: 'rename'`).
 */
export const PRICE_LIST_ERROR = {
  RIGHT_VIEW: 'PRICE_LIST_RIGHT_VIEW',
  RIGHT_PRINT: 'PRICE_LIST_RIGHT_PRINT',
  RIGHT_EXPORT: 'PRICE_LIST_RIGHT_EXPORT',
  RIGHT_SEND: 'PRICE_LIST_RIGHT_SEND',
  RIGHT_TEMPLATE_CREATE: 'PRICE_LIST_RIGHT_TEMPLATE_CREATE',
  RIGHT_TEMPLATE_EDIT: 'PRICE_LIST_RIGHT_TEMPLATE_EDIT',
  RIGHT_TEMPLATE_DELETE: 'PRICE_LIST_RIGHT_TEMPLATE_DELETE',
  COMPANY_NOT_FOUND: 'PRICE_LIST_COMPANY_NOT_FOUND',
  BRANCH_NOT_IN_COMPANY: 'PRICE_LIST_BRANCH_NOT_IN_COMPANY',
  AS_ON_PAST: 'PRICE_LIST_AS_ON_PAST',
  VALID_UNTIL_BEFORE: 'PRICE_LIST_VALID_UNTIL_BEFORE',
  CHANGED_SINCE_FUTURE: 'PRICE_LIST_CHANGED_SINCE_FUTURE',
  CUSTOMER_NOT_FOUND: 'PRICE_LIST_CUSTOMER_NOT_FOUND',
  GODOWN_NOT_IN_BRANCH: 'PRICE_LIST_GODOWN_NOT_IN_BRANCH',
  GROUP_NOT_FOUND: 'PRICE_LIST_GROUP_NOT_FOUND',
  BRAND_NOT_FOUND: 'PRICE_LIST_BRAND_NOT_FOUND',
  CATEGORY_NOT_FOUND: 'PRICE_LIST_CATEGORY_NOT_FOUND',
  NO_LEVEL: 'PRICE_LIST_NO_LEVEL',
  LEVEL_NOT_ON: 'PRICE_LIST_LEVEL_NOT_ON',
  TOO_MANY_ITEMS: 'PRICE_LIST_TOO_MANY_ITEMS',
  TEXT_TOO_LONG: 'PRICE_LIST_TEXT_TOO_LONG',
  NO_TICKED_ITEMS: 'PRICE_LIST_NO_TICKED_ITEMS',
  RUN_EXPIRED: 'PRICE_LIST_RUN_EXPIRED',
  ITEM_NOT_FOUND: 'PRICE_LIST_ITEM_NOT_FOUND',
  TEMPLATE_NOT_FOUND: 'PRICE_LIST_TEMPLATE_NOT_FOUND',
  TEMPLATE_NAME_EMPTY: 'PRICE_LIST_TEMPLATE_NAME_EMPTY',
  TEMPLATE_NAME_TOO_LONG: 'PRICE_LIST_TEMPLATE_NAME_TOO_LONG',
  TEMPLATE_CHOICES_INVALID: 'PRICE_LIST_TEMPLATE_CHOICES_INVALID',
  TEMPLATE_NAME_TAKEN: 'PRICE_LIST_TEMPLATE_NAME_TAKEN',
  TEMPLATE_CHANGED: 'PRICE_LIST_TEMPLATE_CHANGED',
  SENT_NUMBER_INVALID: 'PRICE_LIST_SENT_NUMBER_INVALID',
  SENT_STOPPED: 'PRICE_LIST_SENT_STOPPED',
  SENT_NOT_FOUND: 'PRICE_LIST_SENT_NOT_FOUND',
  /** Review 15-12 S1: a customer's own list may go only to that customer (params.customer). */
  SENT_OTHER_CUSTOMER: 'PRICE_LIST_SENT_OTHER_CUSTOMER',
  /** Review 15-12 N1: staff_rows (stock) only in a design of purpose PRICE_LIST_STAFF. */
  STAFF_DESIGN_ONLY: 'PRICE_LIST_STAFF_DESIGN_ONLY',
} as const;

export type PriceListErrorCode = (typeof PRICE_LIST_ERROR)[keyof typeof PRICE_LIST_ERROR];

/** The 317 verbs past VIEW, each with its own refusal code (POST is "Send"). */
const EXTRA_RIGHT_CODE: Partial<Record<MenuRight, PriceListErrorCode>> = {
  print: PRICE_LIST_ERROR.RIGHT_PRINT,
  export: PRICE_LIST_ERROR.RIGHT_EXPORT,
  post: PRICE_LIST_ERROR.RIGHT_SEND,
  create: PRICE_LIST_ERROR.RIGHT_TEMPLATE_CREATE,
  edit: PRICE_LIST_ERROR.RIGHT_TEMPLATE_EDIT,
  delete: PRICE_LIST_ERROR.RIGHT_TEMPLATE_DELETE,
};

type RightsClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** 403 PRICE_LIST_RIGHT_VIEW unless the caller may open menu 317 — every route, first. */
export function assertPriceListView(client: RightsClient, userId: string | null): Promise<MenuRights> {
  return assertMenuRight(client, {
    userId,
    menuId: PRICE_LIST_MENU_ID,
    right: 'view',
    codePrefix: PRICE_LIST_CODE_PREFIX,
    action: 'open the Price List',
  });
}

/** A second right on the rights VIEW loaded (403 with that right's own code). */
export function assertPriceListRight(rights: MenuRights, right: MenuRight, action: string): void {
  if (rights[right]) return;
  const message =
    `This user may not ${action} (menu ${PRICE_LIST_MENU_ID}: ${RIGHT_COLUMN[right]} is not granted)`;
  throwForbidden(message, [
    {
      field: 'userId',
      message,
      code: EXTRA_RIGHT_CODE[right] ?? `${PRICE_LIST_CODE_PREFIX}_RIGHT_${right.toUpperCase()}`,
    },
  ]);
}

/** The screen's rights block (options and run). */
export function priceListRightsOf(r: MenuRights): PriceListRights {
  return {
    view: r.view,
    print: r.print,
    export: r.export,
    send: r.post,
    seeCost: r.override,
    createTemplate: r.create,
    editTemplate: r.edit,
    deleteTemplate: r.delete,
  };
}

export function refuse422(
  code: PriceListErrorCode,
  field: string,
  message: string,
  extra: Record<string, unknown> = {},
): never {
  throwUnprocessable('Price List request refused', [{ field, message, code, ...extra }]);
}

export function refuse400(
  code: PriceListErrorCode,
  field: string,
  message: string,
  extra: Record<string, unknown> = {},
): never {
  throwBadRequest('Price List request refused', [{ field, message, code, ...extra }]);
}

export function refuse404(code: PriceListErrorCode, field: string, message: string): never {
  throwNotFound('Price List request refused', field, message, code);
}

/**
 * 409 with a `data` block beside `errors` (the house filter passes it through):
 * NAME_TAKEN carries `existingTemplateId` / `existingModifiedOn` for "Replace".
 */
export function refuse409(
  code: PriceListErrorCode,
  field: string,
  message: string,
  extra: { detail?: Record<string, unknown>; data?: Record<string, unknown> } = {},
): never {
  throw new ConflictException({
    ...buildErrorResponse('Price List request refused', [
      { field, message, code, ...(extra.detail ?? {}) },
    ]),
    ...(extra.data ? { data: extra.data } : {}),
  });
}

/** 410 PRICE_LIST_RUN_EXPIRED: gone, expired, restarted or another user's run. */
export function runGone(runId: string): never {
  throw new GoneException(
    buildErrorResponse('Price List run expired', [
      {
        field: 'runId',
        message: `This list was shown too long ago, or by someone else (${runId}). Press Show again.`,
        code: PRICE_LIST_ERROR.RUN_EXPIRED,
      },
    ]),
  );
}
