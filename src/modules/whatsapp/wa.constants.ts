/**
 * WhatsApp option B (plan Shared/Prathap/whatsapp/whatsapp-plan-v1-2026-11-17.md §5):
 * the ERP side. Every send goes through VK's wa-relay; this server never holds a
 * Meta token, only the relay's install key (encrypted, WA_CRED_KEY).
 */

import type { MessageKey } from '../sales/quick-coupon/coupon-message';

/** §2 F23 — the three menus (seeded hidden by 20261119100000_whatsapp). */
export const WA_MENU = {
  /** Settings › Configuration › WhatsApp: {VIEW, EDIT}. */
  WHATSAPP: 307,
  /** Reports › WhatsApp Log: {VIEW, EXPORT, POST}. (308 Payment Reminders comes with the reminders.) */
  LOG: 309,
  SALE_BILL: 12,
  SALES_ORDER: 11,
  RECEIPT: 99,
  /** The cards "Allow again" is on. */
  CUSTOMER: 10,
  SUPPLIER: 22,
  QUICK_COUPON: 328,
  BIRTHDAY_COUPON: 329,
} as const;

/** §5.6 — every refusal / skip / failure code (fixed.error_message, 62 rows). */
export const WA_CODES = {
  RIGHT_VIEW: 'WA_RIGHT_VIEW',
  RIGHT_EDIT: 'WA_RIGHT_EDIT',
  RIGHT_POST: 'WA_RIGHT_POST',
  RIGHT_PRINT: 'WA_RIGHT_PRINT',
  RIGHT_EXPORT: 'WA_RIGHT_EXPORT',
  KEY_MISSING: 'WA_KEY_MISSING',
  RELAY_NOT_SET: 'WA_RELAY_NOT_SET',
  RELAY_UNREACHABLE: 'WA_RELAY_UNREACHABLE',
  RELAY_BUSY: 'WA_RELAY_BUSY',
  RELAY_ERROR: 'WA_RELAY_ERROR',
  RELAY_BAD_REQUEST: 'WA_RELAY_BAD_REQUEST',
  ACTIVATION_INVALID: 'WA_ACTIVATION_INVALID',
  ALREADY_ACTIVATED: 'WA_ALREADY_ACTIVATED',
  NOT_ACTIVATED: 'WA_NOT_ACTIVATED',
  KEY_REVOKED: 'WA_KEY_REVOKED',
  SHOP_SUSPENDED: 'WA_SHOP_SUSPENDED',
  NOT_CONNECTED: 'WA_NOT_CONNECTED',
  ALREADY_CONNECTED: 'WA_ALREADY_CONNECTED',
  CONNECT_NOT_FINISHED: 'WA_CONNECT_NOT_FINISHED',
  SITE_OFFLINE: 'WA_SITE_OFFLINE',
  SETTING_INVALID: 'WA_SETTING_INVALID',
  DOC_NOT_FOUND: 'WA_DOC_NOT_FOUND',
  DOC_NOT_POSTED: 'WA_DOC_NOT_POSTED',
  DOC_CANCELLED: 'WA_DOC_CANCELLED',
  /** A bill edited between its message being prepared and sent. */
  DOC_CHANGED: 'WA_DOC_CHANGED',
  PARTY_NOT_FOUND: 'WA_PARTY_NOT_FOUND',
  NO_NUMBER: 'WA_NO_NUMBER',
  BAD_NUMBER: 'WA_BAD_NUMBER',
  OPTED_OUT: 'WA_OPTED_OUT',
  REMINDERS_STOPPED: 'WA_REMINDERS_STOPPED',
  REMINDER_GAP: 'WA_REMINDER_GAP',
  REMINDER_HOURS: 'WA_REMINDER_HOURS',
  NOTHING_DUE: 'WA_NOTHING_DUE',
  TEMPLATE_NOT_APPROVED: 'WA_TEMPLATE_NOT_APPROVED',
  PDF_NO_DESIGN: 'WA_PDF_NO_DESIGN',
  PDF_FAILED: 'WA_PDF_FAILED',
  PDF_TOO_BIG: 'WA_PDF_TOO_BIG',
  BATCH_EMPTY: 'WA_BATCH_EMPTY',
  BATCH_TOO_BIG: 'WA_BATCH_TOO_BIG',
  DAILY_LIMIT: 'WA_DAILY_LIMIT',
  RETRY_NOT_ALLOWED: 'WA_RETRY_NOT_ALLOWED',
  ALREADY_DELIVERED: 'WA_ALREADY_DELIVERED',
  SEND_INTERRUPTED: 'WA_SEND_INTERRUPTED',
  /** An order or a test: the relay was asked but gave no clear answer. The FAILED row says so, and Send again asks first. */
  MAYBE_SENT: 'WA_MAYBE_SENT',
  /** The WhatsApp Log was asked from a day after its to day. */
  LOG_DATES: 'WA_LOG_DATES',
  ALLOW_AGAIN_CONFIRM: 'WA_ALLOW_AGAIN_CONFIRM',
  META_OTHER: 'WA_META_OTHER',
  /** The bill needs an e-invoice and has no IRN yet: asked by hand (confirmWithoutIrn), never sent by itself. */
  EINVOICE_PENDING: 'WA_EINVOICE_PENDING',
  /** The same, and the setting sales.print_before_einvoice is STOP: not sent at all. */
  EINVOICE_STOP: 'WA_EINVOICE_STOP',
  OFFER_NOT_AGREED: 'WA_OFFER_NOT_AGREED',
  OFFER_ALREADY_SENT: 'WA_OFFER_ALREADY_SENT',
  /** The relay was asked but never answered: it may have gone, so it is never sent again. */
  OFFER_NOT_SURE: 'WA_OFFER_NOT_SURE',
  /** The coupon is used, blocked, cancelled or over. */
  OFFER_COUPON_CLOSED: 'WA_OFFER_COUPON_CLOSED',
  /** Meta holds offers back from this customer: wait a day. */
  META_HELD_BACK: 'WA_META_131049',
  /** The customer switched off offers in WhatsApp. */
  META_OFFERS_OFF: 'WA_META_131050',
} as const;

export type WaCode = (typeof WA_CODES)[keyof typeof WA_CODES] | `WA_META_${number}`;

/** The Meta error codes with their own wording row (§5.6); any other is WA_META_OTHER. */
export const WA_META_CODES_WORDED: readonly number[] = [
  131026, 131042, 130429, 131056, 132001, 132015, 131031, 131053, 132000, 190,
];

/** Meta holds offers back from this customer. From March 2027 131066 takes the place of 131049 for some causes. */
export const WA_META_HELD_BACK: readonly number[] = [131049, 131066];
export const WA_META_OFFERS_OFF = 131050;

export function waMetaCode(metaCode: number | null | undefined): string {
  return typeof metaCode === 'number' && WA_META_CODES_WORDED.includes(metaCode)
    ? `WA_META_${metaCode}`
    : WA_CODES.META_OTHER;
}

/** The same for a coupon: these two are about offers, so an order never shows them. */
export function waOfferMetaCode(metaCode: number | null | undefined): string {
  if (metaCode === WA_META_OFFERS_OFF) return WA_CODES.META_OFFERS_OFF;
  if (typeof metaCode === 'number' && WA_META_HELD_BACK.includes(metaCode)) return WA_CODES.META_HELD_BACK;
  return waMetaCode(metaCode);
}

/** ck_wac_state. */
export type WacState = 'ACTIVATED' | 'CONNECTING' | 'CONNECTED' | 'DISCONNECTED' | 'SUSPENDED';
/** /connection/get adds the no-row state. */
export type WaConnectionState = WacState | 'NOT_ACTIVATED';

/** ck_wml_kind / ck_wml_trigger / ck_wml_status. */
export const WA_KINDS = ['BILL', 'ORDER', 'RECEIPT', 'REMINDER', 'TEST', 'COUPON'] as const;
export type WaKind = (typeof WA_KINDS)[number];
/** The kinds with one wording of their own; a coupon has WA_TEMPLATE_OF_COUPON. */
export type WaDocKind = Exclude<WaKind, 'COUPON'>;
export type WaTrigger = 'ON_POST' | 'MANUAL' | 'BULK' | 'RETRY' | 'TEST' | 'AUTO';
export const WA_STATUSES = ['SENDING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'SKIPPED'] as const;
export type WaStatus = (typeof WA_STATUSES)[number];
export type WaDocType = 'SALE_BILL' | 'SALES_ORDER' | 'RECEIPT';
/** What a log row can be about: a posted document, or a coupon. */
export type WaSrcDocType = WaDocType | 'COUPON';
export type WaPhoneSource = 'WHATSAPP' | 'PHONE1' | 'PHONE2' | 'TYPED';

/**
 * Review S5 — a key of `wml_params` that is not a template parameter (the
 * relay never sees it): true when the number was typed in the send popup, so a
 * retry passes it again as the popup number (before the master numbers). A
 * TYPED row without it took the number typed on the document.
 */
export const WA_POPUP_PHONE_MARK = '$typedInPopup';
/** The other one: the revision of the bill that went (sb_revision_no), so a later edit shows as "the customer has the old bill". */
export const WA_REVISION_MARK = '$docRevision';

export const WA_KIND_OF_DOC: Record<WaDocType, WaDocKind> = {
  SALE_BILL: 'BILL',
  SALES_ORDER: 'ORDER',
  RECEIPT: 'RECEIPT',
};

export const WA_MENU_OF_DOC: Record<WaDocType, number> = {
  SALE_BILL: WA_MENU.SALE_BILL,
  SALES_ORDER: WA_MENU.SALES_ORDER,
  RECEIPT: WA_MENU.RECEIPT,
};

/** VK's fixed templates (relay catalogue, Q17) and the test one. */
export const WA_TEMPLATE_OF_KIND: Record<WaDocKind, string> = {
  BILL: 'nex_bill_v1',
  ORDER: 'nex_order_confirm_v1',
  RECEIPT: 'nex_receipt_v1',
  REMINDER: 'nex_payment_reminder_v1',
  TEST: 'nex_test_v1',
};
/** A coupon has one wording per occasion: Copy code button, no document. */
export const WA_TEMPLATE_OF_COUPON: Record<MessageKey, string> = {
  BIRTHDAY: 'nex_coupon_birthday_v1',
  WEDDING: 'nex_coupon_wedding_v1',
  GENERAL: 'nex_coupon_general_v1',
};
/** What the Copy code button takes (Meta: at most 20). */
export const WA_COUPON_CODE = /^[A-Za-z0-9]{1,20}$/;
export const WA_LANGS = ['en', 'ta'] as const;
export type WaLang = (typeof WA_LANGS)[number];

/** Phase-1 on-post voucher types (decision 18): 3 Sales Bill (+ its children), 4 SO, 12 Receipt. */
export const WA_VT = { BILL: 3, ORDER: 4, RECEIPT: 12 } as const;

/** The documents this build sends, each with its on-post tick: the voucher type in whatsapp.on_post_types. */
export const WA_ON_POST_TYPE = { SALE_BILL: WA_VT.BILL, SALES_ORDER: WA_VT.ORDER } as const;
export type WaServedDocType = keyof typeof WA_ON_POST_TYPE;
export const WA_SERVED_DOC_TYPES = Object.keys(WA_ON_POST_TYPE) as WaServedDocType[];

/** §3.4 app_setting_def keys (module WHATSAPP, max scope COMPANY). */
export const WA_SETTING = {
  GAP_DAYS: 'whatsapp.reminder_gap_days',
  FROM: 'whatsapp.reminder_from',
  TO: 'whatsapp.reminder_to',
  DEFAULT_LANGUAGE: 'whatsapp.default_language',
  RATE: 'whatsapp.rate_per_message',
  /** Meta charges more for an offer (kind COUPON). */
  RATE_OFFER: 'whatsapp.rate_per_offer',
  GST: 'whatsapp.rate_gst_percent',
  FALLBACK: 'whatsapp.fallback_click_to_chat',
  RETENTION_YEARS: 'whatsapp.log_retention_years',
  BULK_MAX: 'whatsapp.bulk_max_parties',
  /**
   * Review S7 — "WhatsApp on Post", per company: a JSON array of voucher type ids,
   * e.g. [4] (JSON, max scope COMPANY, default []; migration
   * 20261119190000_whatsapp_on_post_company). A missing def or value reads as [].
   */
  ON_POST_TYPES: 'whatsapp.on_post_types',
} as const;

/** The WhatsApp Log (309): MAIN LIST grid 222, read by GET /whatsapp/log only. Limits as Bug Log. */
export const WA_LOG = { GRID_ID: 222, DEFAULT_LIMIT: 100, MAX_LIMIT: 500, MAX_PAGE: 100_000, EXPORT_MAX_ROWS: 20_000 } as const;

/** Relay limits (wa-relay-keys §1). */
export const WA_PDF_MAX_BYTES = 10 * 1024 * 1024;
/** Every JSON call to the relay (activate, connection, events, ack, rotate, disconnect). */
export const WA_RELAY_TIMEOUT_MS = 30_000;
/**
 * Review S3 — POST /v1/messages: the relay may take about 50 s (PDF upload + send,
 * 25 s each at Meta), so the ERP waits longer than that. A relay that cannot
 * confirm in its own time answers 504 RELAY_SEND_UNCONFIRMED instead.
 */
export const WA_RELAY_SEND_TIMEOUT_MS = 60_000;
/**
 * A synchronous send route (messages/send, messages/retry, connection/test)
 * answers within this: the house TimeoutInterceptor cuts every request at 15 s
 * (HTTP_408), shorter than a slow relay. Past it the route answers SENDING and
 * the send runs on (the row settles in the WhatsApp Log).
 */
export const WA_SYNC_ANSWER_MS = 12_000;
/** The /get "is the relay there" probe: short, so the screen never waits on it. */
export const WA_HEALTH_TIMEOUT_MS = 3_000;

/**
 * A list of coupons goes out one start every 600 ms per company, at most 5 at once: the relay
 * takes 120 calls a minute from one server, the event polls included.
 */
export const WA_OFFER_PACE = { GAP_MS: 600, AT_ONCE: 5 } as const;

/**
 * What became of a coupon the relay never answered for: the relay is asked, once every try has surely ended (a call
 * ends after 60 s, the relay's own after 25 s). The relay forgets a message after 35 days, so an old one is not asked.
 */
export const WA_ASK = { AFTER_MINUTES: 2, DAYS: 7, AT_ONCE: 5, MOST: 40, TIMEOUT_MS: 3_000, BUDGET_MS: 5_000 } as const;

/** A STOP counts as typed before "Allow again" only when it is this much older: the relay's clock is not this server's. */
export const WA_STOP_CLOCK_MS = 5 * 60_000;

/** Decision 20 — polling. */
export const WA_POLL = {
  TICK_MS: 10_000,
  SLOW_MS: 60_000,
  FAST_MS: 10_000,
  FAST_WINDOW_MS: 5 * 60_000,
  BACKOFF_AFTER_FAILS: 3,
  BACKOFF_MS: 5 * 60_000,
  /**
   * Review N5 — the lease outlives a worst-case pull: no new page starts after
   * PULL_BUDGET_MS (120 s); the last page is at most an events call + an ack
   * (30 s each), then one /v1/connection read (30 s) — 210 s in all, under 300.
   */
  LEASE_SECONDS: 300,
  PULL_BUDGET_MS: 120_000,
  CONNECTION_EVERY_MS: 30 * 60_000,
  SENDING_SWEEP_MINUTES: 10,
  RETENTION_EVERY_MS: 24 * 60 * 60_000,
} as const;

/** The relay's own codes (wa-relay-keys §0 / §5). */
export const RELAY_CODES = {
  KEY_INVALID: 'RELAY_KEY_INVALID',
  KEY_REVOKED: 'RELAY_KEY_REVOKED',
  SHOP_SUSPENDED: 'RELAY_SHOP_SUSPENDED',
  NOT_CONNECTED: 'RELAY_NOT_CONNECTED',
  ALREADY_CONNECTED: 'RELAY_ALREADY_CONNECTED',
  CODE_INVALID: 'RELAY_CODE_INVALID',
  TEMPLATE_NOT_APPROVED: 'RELAY_TEMPLATE_NOT_APPROVED',
  PDF_TOO_BIG: 'RELAY_PDF_TOO_BIG',
  PAYLOAD_TOO_BIG: 'RELAY_PAYLOAD_TOO_BIG',
  META_ERROR: 'RELAY_META_ERROR',
  META_UNREACHABLE: 'RELAY_META_UNREACHABLE',
  RATE_LIMITED: 'RELAY_RATE_LIMITED',
  INTERNAL: 'RELAY_INTERNAL',
  NOT_FOUND: 'RELAY_NOT_FOUND',
  DB_DOWN: 'RELAY_DB_DOWN',
  BAD_REQUEST: 'RELAY_BAD_REQUEST',
  /**
   * Review S3 — HTTP 504 on POST /v1/messages: the relay handed the message on but
   * could not confirm Meta's answer in time. It may have gone: the row stays
   * SENDING and the event poll settles it (or the sweeper after 10 minutes).
   */
  SEND_UNCONFIRMED: 'RELAY_SEND_UNCONFIRMED',
} as const;
