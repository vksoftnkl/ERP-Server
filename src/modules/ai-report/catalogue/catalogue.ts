import type { AiView } from './catalogue.types';
import { MONEY_BY_MODE_VIEW } from './money-by-mode.view';
import { PARTY_VIEW } from './party.view';
import { PENDING_BILL_VIEW } from './pending-bill.view';
import { PURCHASE_LINE_VIEW } from './purchase-line.view';
import { RECEIPT_PAYMENT_VIEW } from './receipt-payment.view';
import { SALES_BILL_VIEW } from './sales-bill.view';
import { SALES_LINE_VIEW } from './sales-line.view';
import { STOCK_NOW_VIEW } from './stock-now.view';

/**
 * The catalogue the AI sees (plan §4.8, appendix B). Bump the version whenever a view or a
 * column changes: a saved report stamped with another version, or naming a view this server
 * lacks, answers 422 AIR_REPORT_NEEDS_UPDATE. The order is fixed (the prompt prefix is
 * byte-stable).
 */
export const AI_CATALOGUE_VERSION = 'ai-cat-3';

export const AI_VIEWS: readonly AiView[] = Object.freeze([
  SALES_BILL_VIEW,
  SALES_LINE_VIEW,
  PURCHASE_LINE_VIEW,
  STOCK_NOW_VIEW,
  PENDING_BILL_VIEW,
  RECEIPT_PAYMENT_VIEW,
  MONEY_BY_MODE_VIEW,
  PARTY_VIEW,
]);

const BY_NAME: ReadonlyMap<string, AiView> = new Map(AI_VIEWS.map((v) => [v.name, v]));

/** The view of that name (case-insensitive, as PostgreSQL folds unquoted names), or undefined. */
export function aiViewByName(name: string): AiView | undefined {
  return BY_NAME.get(name.toLowerCase());
}

export function isAiViewName(name: string): boolean {
  return BY_NAME.has(name.toLowerCase());
}

export type { AiView, AiViewColumn, AiViewColumnType } from './catalogue.types';
