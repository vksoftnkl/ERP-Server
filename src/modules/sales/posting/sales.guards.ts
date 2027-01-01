import { Prisma } from '@prisma/client';
import {
  loadRights,
  NO_RIGHTS,
  RIGHT_COLUMN,
  type MenuRight,
} from '../../../common/posting/rights';
import {
  assertAccYearWritable,
  assertVoucherPartitionExists,
} from '../../accountsModule/receipt/receipt.guards';
import {
  SALES_ERROR_CODES,
  type SalesGuardContext,
  type SalesMessageParams,
} from './types/posting.types';
import { throwSalesLocked, throwSalesRefused, throwSalesRight } from './sales.errors';
import type { SalesSettings } from './sales.settings';
import { readGstDocLocks, type GstDocLocks } from '../../../common/posting/gst-doc-locks';
import { istDayText } from '../../../common/posting/ist-text';

/**
 * §3.7 — flow §9's list, in order, as functions.
 *
 * Each either returns `void` or throws the CODED error. A WARN-level guard
 * pushes into `ctx.warnings[]` and throws only when its code is not in
 * `overrides[]` or the user may not override — and the server re-checks BOTH,
 * because a client that sends an override it has no right to is exactly the
 * case this exists for.
 *
 * `assertAccYearWritable` and `assertVoucherPartitionExists` are REUSED from
 * `receipt.guards.ts` rather than copied. A year that is writable for a
 * receipt and not for a bill would be a bug nobody could explain.
 *
 * ── One guard here replaces a FOREIGN KEY ──────────────────────────────────
 *
 * `assertSalesmen`. See its own note: PostgreSQL cannot put a foreign key on
 * the elements of an array, so nothing in the database will ever catch a bad
 * salesman id. That makes it not optional.
 */

export { assertAccYearWritable, assertVoucherPartitionExists };

export type SalesWriteClient = Prisma.TransactionClient;

// ═══════════════════════════════════════════════════════════════════════════
//  The WARN machinery — §1.5
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Raise a WARN. It passes only when the request asked to override it AND the
 * user's `um_can_override` is true; otherwise it becomes a refusal — except on
 * `/validate` (`dryRun`), where an overridable WARN is reported as a WARN only.
 *
 * On `/validate` (`throwOnRefusal: false`) nothing throws at all and the whole
 * list comes back at once, which is the only way an operator can fix five
 * problems in one visit instead of five.
 */
export function warn(
  ctx: SalesGuardContext,
  code: string,
  message: string,
  opts: {
    field?: string;
    line?: number;
    overridable?: boolean;
    statutory?: SalesGuardContext['warnings'][number]['statutory'];
    params?: SalesMessageParams;
  } = {},
): void {
  const overridable = opts.overridable ?? true;
  const accepted = overridable && ctx.overrides.includes(code) && ctx.canOverride;

  ctx.warnings.push({
    code,
    level: accepted ? 'INFO' : 'WARN',
    message,
    field: opts.field,
    line: opts.line,
    overridable,
    statutory: opts.statutory,
    ...(opts.params === undefined ? {} : { params: opts.params }),
  });

  // On /validate an overridable WARN stays a WARN: /post decides the override.
  if (accepted || (overridable && ctx.dryRun)) {
    return;
  }
  refuse(ctx, code, message, opts);
}

/** Record a refusal, and throw it unless this is a dry run. */
export function refuse(
  ctx: SalesGuardContext,
  code: string,
  message: string,
  opts: {
    field?: string;
    line?: number;
    statutory?: SalesGuardContext['refusals'][number]['statutory'];
    params?: SalesMessageParams;
    /** A `rule=<value>` wording variant of the code. */
    rule?: string;
    /** A `status=<value>` wording variant of the code. */
    status?: string;
  } = {},
): void {
  ctx.refusals.push({
    code,
    message,
    field: opts.field,
    line: opts.line,
    statutory: opts.statutory,
    ...(opts.params === undefined ? {} : { params: opts.params }),
    ...(opts.rule === undefined ? {} : { rule: opts.rule }),
    ...(opts.status === undefined ? {} : { status: opts.status }),
  });
  if (ctx.throwOnRefusal) {
    throwSalesRefused(message, code, opts.field ?? 'document', {
      ...(opts.line === undefined ? {} : { line: opts.line }),
      ...(opts.statutory === undefined ? {} : { statutory: opts.statutory }),
      ...(opts.params === undefined ? {} : { params: opts.params }),
      ...(opts.rule === undefined ? {} : { rule: opts.rule }),
      ...(opts.status === undefined ? {} : { status: opts.status }),
    });
  }
}

/**
 * An INFO note: shown beside the warnings, never overridden and never a
 * refusal (SALES_RETURN_ON_DRAFTS, SALES_RETURN_NEVER_SOLD).
 */
export function info(
  ctx: SalesGuardContext,
  code: string,
  message: string,
  opts: { field?: string; line?: number; params?: SalesMessageParams } = {},
): void {
  ctx.warnings.push({
    code,
    level: 'INFO',
    message,
    field: opts.field,
    line: opts.line,
    overridable: false,
    ...(opts.params === undefined ? {} : { params: opts.params }),
  });
}

// ═══════════════════════════════════════════════════════════════════════════
//  1 — rights (flow §9 step 1)
// ═══════════════════════════════════════════════════════════════════════════

// `loadRights` and the right vocabulary were lifted to src/common/posting/rights.ts
// (the Voucher Register reads the same flags on the voucher type's menu). The
// sales names stay: `SalesRight` is `MenuRight`, and `loadRights` / `NO_RIGHTS`
// are re-exported for the context service.
export type SalesRight = MenuRight;
export { loadRights, NO_RIGHTS };

const RIGHT_CODE: Record<SalesRight, string> = {
  view: SALES_ERROR_CODES.RIGHT_VIEW,
  create: SALES_ERROR_CODES.RIGHT_CREATE,
  edit: SALES_ERROR_CODES.RIGHT_EDIT,
  delete: SALES_ERROR_CODES.RIGHT_DELETE,
  print: SALES_ERROR_CODES.RIGHT_PRINT,
  export: SALES_ERROR_CODES.RIGHT_EXPORT,
  post: SALES_ERROR_CODES.RIGHT_POST,
  cancel: SALES_ERROR_CODES.RIGHT_CANCEL,
  amend: SALES_ERROR_CODES.RIGHT_AMEND,
  override: SALES_ERROR_CODES.RIGHT_OVERRIDE,
  retender: SALES_ERROR_CODES.RIGHT_RETENDER,
};

export async function assertRight(
  client: SalesWriteClient,
  userId: string,
  menuId: number,
  right: SalesRight,
): Promise<Record<SalesRight, boolean>> {
  const rights = await loadRights(client, userId, menuId);
  if (!rights[right]) {
    throwSalesRight(
      `This user may not ${right} on this menu (${RIGHT_COLUMN[right]} is false)`,
      RIGHT_CODE[right],
    );
  }
  return rights;
}

// ═══════════════════════════════════════════════════════════════════════════
//  3 — the calendar (flow §9 step 3)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * A document may not be dated in the future, and how far into the past it may
 * be dated is `sales.backdate_mode`.
 *
 * A future date is ALWAYS refused and is not a WARN at any setting: a bill
 * dated tomorrow files into a return period that has not begun.
 */
export function assertBackdate(
  ctx: SalesGuardContext,
  docDate: string,
  settings: SalesSettings,
  today = isoToday(),
  field = 'billDate',
): void {
  if (docDate > today) {
    refuse(
      ctx,
      SALES_ERROR_CODES.BACKDATE,
      `A document cannot be dated ${docDate}, which is in the future`,
      { field },
    );
    return;
  }
  if (docDate === today || settings.backdateMode === 'ALLOW') {
    return;
  }
  const message = `This document is dated ${docDate}, before today (${today})`;
  if (settings.backdateMode === 'REFUSE') {
    refuse(ctx, SALES_ERROR_CODES.BACKDATE, message, { field });
  } else {
    warn(ctx, SALES_ERROR_CODES.BACKDATE, message, { field });
  }
}

/**
 * Is this branch's day shut? Day close is on the LEDGER, not on the document:
 * an accountant closes a day's books and every module that posts into them is
 * closed with it.
 *
 * ── GAP, stated rather than faked ──────────────────────────────────────────
 *
 * **There is no day-close table on this database.** `sales_posting_flow.md` §9
 * step 3 and `HANDOVER_endpoints.md` (`locks.dayClosed`, `SALES_DAY_CLOSED`)
 * both require one, and nothing in `accounts` provides it — no `acc_day_close`,
 * no equivalent under another name.
 *
 * So this resolves the table at RUN TIME and answers `false` while it is
 * absent, rather than inventing a shape somebody would then have to migrate
 * away from. The moment a table called `accounts.acc_day_close` with
 * `adc_company_id / adc_branch_id / adc_close_date / adc_status` appears, this
 * starts enforcing with no code change. If it lands under a different shape,
 * THIS function is the one place to change.
 */
export async function loadDayClosed(
  client: SalesWriteClient,
  companyId: string,
  branchId: string,
  docDate: string,
): Promise<boolean> {
  // The till's business day (TILL_DESIGN.md §5.3): a CLOSED day is the store's
  // Z, and from it on no money document may land on that date.
  const [till] = await client.$queryRaw<{ n: number }[]>`
    SELECT count(*)::int AS n
      FROM accounts.till_business_day
     WHERE tbd_company_id    = ${companyId}::uuid
       AND tbd_branch_id     = ${branchId}::uuid
       AND tbd_business_date = ${docDate}::date
       AND tbd_is_deleted    = false
       AND tbd_status        = 'CLOSED'`;
  if ((till?.n ?? 0) > 0) {
    return true;
  }

  const [exists] = await client.$queryRaw<{ tbl: string | null }[]>`
    SELECT to_regclass('accounts.acc_day_close')::text AS tbl`;
  if (!exists?.tbl) {
    return false;
  }

  // Unsafe only in name: no value is interpolated, the parameters are bound.
  const rows = await client.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*) AS n
       FROM accounts.acc_day_close
      WHERE adc_company_id = $1::uuid
        AND adc_branch_id  = $2::uuid
        AND adc_close_date = $3::date
        AND adc_is_deleted = false
        AND adc_status     = 'CLOSED'`,
    companyId,
    branchId,
    docDate,
  );
  return Number(rows[0]?.n ?? 0) > 0;
}

export async function assertDayOpen(
  client: SalesWriteClient,
  companyId: string,
  branchId: string,
  docDate: string,
  field = 'billDate',
): Promise<void> {
  if (await loadDayClosed(client, companyId, branchId, docDate)) {
    // 409, not 422: the request is fine, the day is shut.
    throwSalesLocked(
      `The books for ${docDate} are closed at this branch`,
      SALES_ERROR_CODES.DAY_CLOSED,
      field,
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  5 — the party (flow §9 step 5)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * The three credit limits, all from `sales.customers`, all under
 * `sales.credit_limit_mode`:
 *
 *   `cus_credit_amt_limit`  — outstanding + this bill
 *   `cus_credit_bill_limit` — how many bills may be open at once
 *   `cus_credit_days`       — how old the oldest open bill may be
 *
 * Counted from `acc_bill_balance`, where the outstanding actually lives, and
 * never from `sale_bill`: a receipt allocated against a bill settles it there
 * and nowhere else.
 */
export async function assertCreditLimit(
  client: SalesWriteClient,
  ctx: SalesGuardContext,
  party: { custId: string; partyLedgerId: string },
  companyId: string,
  billAmount: number,
  settings: SalesSettings,
  docDate = isoToday(),
): Promise<void> {
  if (settings.creditLimitMode === 'OFF') {
    return;
  }

  const [limits] = await client.$queryRaw<
    {
      cus_credit_amt_limit: Prisma.Decimal | null;
      cus_credit_bill_limit: number | null;
      cus_credit_days: number | null;
    }[]
  >`
    SELECT cus_credit_amt_limit, cus_credit_bill_limit, cus_credit_days
      FROM sales.customers WHERE cus_id = ${party.custId}::uuid`;
  if (!limits) {
    return;
  }

  // What the customer still owes: every live DR bill with money left on it,
  // part-paid ones included (plan SO Management 2026-11-10, Q7 / D22). It used
  // to be abl_status = 'OPEN', which is only an UNTOUCHED bill, so a bill paid
  // in part dropped out of the outstanding. The predicate is
  // ix_abl_party_credit's own, and the order desk's dues read the same rows.
  const [open] = await client.$queryRaw<
    { pending: Prisma.Decimal | null; bills: bigint; oldest: Date | null }[]
  >`
    SELECT SUM(abl_pending_amount)                AS pending,
           COUNT(*)                               AS bills,
           MIN(abl_doc_date)                      AS oldest
      FROM accounts.acc_bill_balance
     WHERE abl_company_id = ${companyId}::uuid
       AND abl_party_id   = ${party.partyLedgerId}::uuid
       AND abl_dr_cr      = 'DR'
       AND abl_pending_amount > 0
       AND abl_is_deleted = false
       AND abl_is_active  = true`;

  const pending = Number(open?.pending ?? 0);
  const bills = Number(open?.bills ?? 0);
  const refuseIt = settings.creditLimitMode === 'REFUSE';
  const raise = refuseIt ? refuse : warn;

  const amtLimit = Number(limits.cus_credit_amt_limit ?? 0);
  if (amtLimit > 0 && pending + billAmount > amtLimit) {
    raise(
      ctx,
      SALES_ERROR_CODES.CREDIT_LIMIT,
      `Outstanding ${round2(pending)} plus this bill ${round2(billAmount)} exceeds the credit limit ${amtLimit}`,
      { field: 'custId' },
    );
  }

  const billLimit = limits.cus_credit_bill_limit ?? 0;
  if (billLimit > 0 && bills >= billLimit) {
    raise(
      ctx,
      SALES_ERROR_CODES.CREDIT_LIMIT,
      `This customer already has ${bills} open bills; the limit is ${billLimit}`,
      { field: 'custId' },
    );
  }

  const days = limits.cus_credit_days ?? 0;
  if (days > 0 && open?.oldest) {
    const age = daysBetween(open.oldest.toISOString().slice(0, 10), docDate);
    if (age > days) {
      raise(
        ctx,
        SALES_ERROR_CODES.CREDIT_LIMIT,
        `This customer's oldest open bill is ${age} days old; the limit is ${days}`,
        { field: 'custId' },
      );
    }
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  The delivery hold (Sales Order Management, menu 299)
// ═══════════════════════════════════════════════════════════════════════════

/** An order on delivery hold that a document names. */
export interface HeldOrder {
  soId: string;
  refno: string;
  reason: string | null;
}

/** A sales order a bill or a challan draws on, as read under its row lock. */
export interface SourceOrder {
  soId: string;
  refno: string;
  status: string;
  hold: boolean;
  holdReason: string | null;
  /** so_company_id (null only where a caller's test double leaves it out). */
  companyId: string | null;
  /** so_cust_id (undefined only where a caller's test double leaves it out). */
  custId?: string | null;
  custName?: string | null;
}

/**
 * Locks every sales order a bill or a challan draws on, FOR UPDATE and in
 * so_id order, and reads them under that lock. Named by order id (header /
 * line `*_src_doc_id`) or by order LINE id (`*_src_item_id`); nothing to lock
 * when the document names no order.
 *
 * LOCK ORDER (review, 2026-11-11). Call it FIRST in a bill or challan post,
 * amend or cancel, before any stock write. The order side (save, amend,
 * cancel, the desk) takes the sale_order row, then its reservations, then the
 * per-item advisory locks (refreshReserved). A bill used to take the item
 * locks in its stock posting and the order row last (syncOneOrderFulfilment),
 * so the two could wait on each other. Taken here first, a bill waits for the
 * order before it touches stock; re-taking a row lock the transaction already
 * holds costs nothing. FOR UPDATE, not FOR SHARE: the status and the delivery
 * hold read here are what the guards decide on, and a /delivery-hold or an
 * order save must wait for this document, not slip in under it.
 */
export async function lockSourceOrders(
  client: SalesWriteClient,
  orderIds: readonly string[],
  orderLineIds: readonly string[],
): Promise<SourceOrder[]> {
  if (orderIds.length === 0 && orderLineIds.length === 0) {
    return [];
  }
  const rows = await client.$queryRaw<
    {
      so_id: string;
      so_order_refno: string | null;
      so_status: string;
      so_delivery_hold: boolean;
      so_delivery_hold_reason: string | null;
      so_company_id: string | null;
      so_cust_id?: string | null;
      so_cust_name?: string | null;
    }[]
  >`
    SELECT h.so_id, h.so_order_refno, h.so_status, h.so_delivery_hold, h.so_delivery_hold_reason,
           h.so_company_id, h.so_cust_id, h.so_cust_name
      FROM sales.sale_order h
     WHERE h.so_is_deleted = false
       AND h.so_id IN (SELECT unnest(${[...orderIds]}::uuid[])
                       UNION
                       SELECT d.soi_order_id FROM sales.sale_order_item d
                        WHERE d.soi_id = ANY(${[...orderLineIds]}::uuid[]))
     ORDER BY h.so_id
       FOR UPDATE OF h`;
  return rows.map((r) => ({
    soId: r.so_id,
    refno: r.so_order_refno ?? r.so_id,
    status: r.so_status,
    hold: r.so_delivery_hold === true,
    holdReason: r.so_delivery_hold_reason,
    companyId: r.so_company_id ?? null,
    custId: r.so_cust_id,
    custName: r.so_cust_name ?? null,
  }));
}

/** The held orders among locked source orders, by order number (one without a number last). */
export function heldAmong(orders: readonly SourceOrder[]): HeldOrder[] {
  const unnumbered = (o: SourceOrder) => (o.refno === o.soId ? 1 : 0);
  return orders
    .filter((o) => o.hold)
    .sort(
      (a, b) =>
        unnumbered(a) - unnumbered(b) || (a.refno < b.refno ? -1 : a.refno > b.refno ? 1 : 0),
    )
    .map((o) => ({ soId: o.soId, refno: o.refno, reason: o.holdReason }));
}

/**
 * The orders on delivery hold among those a bill or a challan names, by order
 * id or by order LINE id — read under the row lock (lockSourceOrders).
 */
export async function loadHeldOrders(
  client: SalesWriteClient,
  orderIds: readonly string[],
  orderLineIds: readonly string[],
): Promise<HeldOrder[]> {
  return heldAmong(await lockSourceOrders(client, orderIds, orderLineIds));
}

/** One bill or challan line's draw on a sales order, in base units. */
export interface OrderDraw {
  /** The order the line names (`*_src_doc_id`), when it names one. */
  soId: string | null;
  /** The order LINE it draws on (`*_src_item_id`), when it names one. */
  soiId: string | null;
  baseQty: Prisma.Decimal;
}

/**
 * The delivery hold on an AMEND (user, 2026-11-11). A held order may not be
 * drawn on MORE than the posted document drew on it: a raised quantity or a
 * new line from that order is refused, a rate fix, a lower quantity or a
 * dropped line is allowed. Compared line by line (a line that names no order
 * line counts against its order as a whole), in base units. Answers the held
 * orders the amend would draw more from; a new post refuses every held order
 * without asking this.
 */
export async function heldOrdersDrawnMore(
  client: SalesWriteClient,
  held: readonly HeldOrder[],
  current: readonly OrderDraw[],
  prior: readonly OrderDraw[],
): Promise<HeldOrder[]> {
  if (held.length === 0) {
    return [];
  }
  const soiIds = [
    ...new Set([...current, ...prior].map((d) => d.soiId).filter((id): id is string => !!id)),
  ];
  const owner = new Map<string, string>();
  if (soiIds.length > 0) {
    const rows = await client.$queryRaw<{ soi_id: string; soi_order_id: string }[]>`
      SELECT soi_id, soi_order_id FROM sales.sale_order_item WHERE soi_id = ANY(${soiIds}::uuid[])`;
    for (const r of rows) {
      owner.set(r.soi_id, r.soi_order_id);
    }
  }
  const more = ordersDrawnMore(new Set(held.map((h) => h.soId)), owner, current, prior);
  return held.filter((h) => more.has(h.soId));
}

/** The pure half of heldOrdersDrawnMore: which of `orderIds` a line now draws more from. */
export function ordersDrawnMore(
  orderIds: ReadonlySet<string>,
  owner: ReadonlyMap<string, string>,
  current: readonly OrderDraw[],
  prior: readonly OrderDraw[],
): Set<string> {
  const net = new Map<string, { soId: string; qty: Prisma.Decimal }>();
  const tally = (draws: readonly OrderDraw[], sign: 1 | -1) => {
    for (const d of draws) {
      const soId = (d.soiId ? owner.get(d.soiId) : undefined) ?? d.soId;
      if (!soId || !orderIds.has(soId)) {
        continue;
      }
      const key = `${soId}|${d.soiId ?? '*'}`;
      const seen = net.get(key);
      const qty = d.baseQty.times(sign);
      net.set(key, { soId, qty: seen ? seen.qty.plus(qty) : qty });
    }
  };
  tally(current, 1);
  tally(prior, -1);
  const more = new Set<string>();
  for (const { soId, qty } of net.values()) {
    if (qty.toDecimalPlaces(4).greaterThan(0)) {
      more.add(soId);
    }
  }
  return more;
}

/**
 * D18: a held order is neither billed nor delivered, with no override. One
 * refusal per held order, so `/validate` lists them all.
 */
export function refuseHeldOrders(
  ctx: SalesGuardContext,
  held: readonly HeldOrder[],
  field = 'items',
): void {
  for (const h of held) {
    refuse(
      ctx,
      SALES_ERROR_CODES.ORDER_DELIVERY_HOLD,
      `Order ${h.refno} is on delivery hold${h.reason ? `: ${h.reason}` : ''}. Release it on Sales Order Management first.`,
      { field },
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  assertSalesmen — THE GUARD THAT REPLACES A FOREIGN KEY
// ═══════════════════════════════════════════════════════════════════════════

/**
 * `sb_salesman_id`, `so_salesman_id`, `sq_salesman_id`, `sr_salesman_id` and
 * `sdc_salesman_id` are all `uuid[]`, and **PostgreSQL cannot put a foreign
 * key on the ELEMENTS of an array.**
 *
 * So nothing in the database will ever catch an id that does not exist, is
 * soft-deleted, belongs to another company, or is simply a typo. This runs on
 * every create and every amend of all five documents, and it is not optional.
 *
 * Four things are checked, and each has its own way of going wrong:
 *
 *  * every element resolves in `public.employee_master`, is not deleted, and
 *    belongs to THIS company — a neighbouring company's salesman is a data
 *    leak as much as an error;
 *  * no duplicates, which would credit one person twice in the commission
 *    report;
 *  * the array is NULL or non-empty, never `{}` — an empty array reads as
 *    "there is a team" while naming nobody, and no report can tell the two
 *    apart afterwards;
 *  * **element 1 is the PRIMARY, by convention.** `abl_salesman_id` stays a
 *    single indexed `uuid` and takes `sb_salesman_id[1]`, so
 *    outstanding-by-salesman keeps its btree. The schema cannot enforce the
 *    ordering; the client must put the primary first.
 *
 * `loadman_id` is also `uuid[]` and keeps NO such convention: a load crew is
 * genuinely open-ended, nothing joins or indexes it, and there is no primary.
 * Pass `requirePrimary: false` for it — the ids are still validated.
 */
export async function assertSalesmen(
  client: SalesWriteClient,
  companyId: string,
  ids: string[] | null | undefined,
  opts: { field?: string; requirePrimary?: boolean } = {},
): Promise<void> {
  const field = opts.field ?? 'salesmanId';

  if (ids === null || ids === undefined) {
    return;
  }
  if (ids.length === 0) {
    throwSalesRefused(
      `${field} is an empty array — use null for "nobody", not {}`,
      SALES_ERROR_CODES.SALESMAN_INVALID,
      field,
    );
  }

  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      throwSalesRefused(
        `${field} names ${id} twice — one person cannot be credited twice on one document`,
        SALES_ERROR_CODES.SALESMAN_INVALID,
        field,
      );
    }
    seen.add(id);
  }

  const found = await client.$queryRaw<{ emp_id: string }[]>`
    SELECT emp_id
      FROM public.employee_master
     WHERE emp_id         = ANY(${ids}::uuid[])
       AND emp_is_deleted = false
       AND emp_company_id = ${companyId}::uuid`;

  const live = new Set(found.map((r) => r.emp_id));
  const bad = ids.filter((id) => !live.has(id));
  if (bad.length > 0) {
    throwSalesRefused(
      `${field} names ${bad.length === 1 ? 'an employee' : 'employees'} that do not exist, ` +
        `are deleted, or belong to another company: ${bad.join(', ')}`,
      SALES_ERROR_CODES.SALESMAN_INVALID,
      field,
    );
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  8 — the money (flow §9 step 8)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Σ lines + charges − discounts + round-off = the bill amount, to the paisa.
 *
 * ±0.01, and NOT the ±0.50 tolerance 3.0 carried — `plan-backend-sales.md` §14
 * lists that tolerance among the things not to port. A rupee that does not add
 * up is a bug in whichever side computed it, and swallowing it hides the bug
 * while leaving the books out.
 */
export function assertBillAdds(
  ctx: SalesGuardContext,
  computed: number,
  declared: number,
  field = 'sbBillAmt',
): void {
  const diff = round2(computed - declared);
  if (Math.abs(diff) > 0.01) {
    refuse(
      ctx,
      SALES_ERROR_CODES.STOCK_QTY_MISMATCH,
      `The bill does not add up: the lines and charges make ${round2(computed)}, the bill says ${round2(declared)}`,
      { field },
    );
  }
}

/** Tenders may not exceed the bill unless `sales.allow_excess_tender`. */
export function assertTenderTotal(
  ctx: SalesGuardContext,
  tendered: number,
  billAmount: number,
  settings: SalesSettings,
  field = 'tenders',
): void {
  if (settings.allowExcessTender || round2(tendered) <= round2(billAmount)) {
    return;
  }
  warn(
    ctx,
    SALES_ERROR_CODES.TENDER_MIN_MAX,
    `Tenders total ${round2(tendered)} against a bill of ${round2(billAmount)}`,
    { field },
  );
}

// ═══════════════════════════════════════════════════════════════════════════
//  The two derived locks — §1.3a. NEVER stored.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Lock 2: once an IRN or an e-way bill is GENERATED, the document AND its
 * transport band are frozen, and amend is gone. Cancel is the only verb left.
 *
 * There is no third, partial state: an IRN with no e-way bill freezes the band
 * just as an e-way bill does, because the IRN payload carries `ShipDtls` /
 * `DispDtls` — it has already been declared either way.
 *
 * Computed from `gde_status` / `gdw_status` every time (common/posting/gst-doc-locks.ts,
 * which also LOCKS the two rows). A `ttd_is_locked` column would be a second
 * source of truth that drifts, which is the trap the transition stamps already were.
 *
 * Two states stop EVERY verb, so they are refused here for all callers: the bill
 * is in a JSON file (GST_IN_FILE), or it is being sent this minute
 * (GST_BEING_SENT). An e-way bill whose time is over is not `ewbLive`: it stops
 * an edit and a transport change (`ewbEnded`), no longer a cancel.
 */
export async function loadDeclaredLocks(
  client: SalesWriteClient,
  gdrId: string | null,
  accYear?: string | null,
): Promise<GstDocLocks> {
  const locks = await readGstDocLocks(client, gdrId, accYear);
  if (locks.beingSent) {
    throwSalesLocked(
      'The e-invoice or e-way bill of this document is being sent now — try again in a minute',
      SALES_ERROR_CODES.GST_BEING_SENT,
      'document',
    );
  }
  if (locks.inFile) {
    throwSalesLocked(
      'This document is in a JSON file for the GST portal — bring the result back, or take it out of the file',
      SALES_ERROR_CODES.GST_IN_FILE,
      'document',
    );
  }
  return locks;
}

/**
 * Refuse an amend on a declared document.
 *
 * There is NO override and no right that unlocks this — not `rights.amend`,
 * not `sales.allow_posted_amend`. A declared document is corrected by
 * CANCELLING it inside the portal's own window and raising a fresh one; past
 * that window a sale bill is corrected by a credit note, never by an
 * amendment. That is GST's rule, not ours.
 *
 * Refused too (picture 16): its e-invoice was cancelled on the portal, it is left
 * out (put it back first), or a send of it has no answer yet.
 */
export async function assertAmendable(
  client: SalesWriteClient,
  gdrId: string | null,
  accYear?: string | null,
): Promise<void> {
  assertGstEditable(await loadDeclaredLocks(client, gdrId, accYear), 'sbId');
}

/** The judgement behind `assertAmendable`, for a caller that already read the locks. */
export function assertGstEditable(locks: GstDocLocks, field: string): void {
  if (locks.irnLive) {
    throwSalesLocked(
      'This document has a live IRN and cannot be amended — cancel it at the portal and raise a fresh one, or issue a credit note',
      SALES_ERROR_CODES.IRN_LIVE,
      field,
    );
  }
  if (locks.ewbLive || locks.ewbEnded) {
    throwSalesLocked(
      'This document has a live e-way bill and cannot be amended — cancel it at the portal and raise a fresh one',
      SALES_ERROR_CODES.EWB_LIVE,
      field,
    );
  }
  assertGstNotHeld(locks, field);
}

/** Any write to the transport band once anything has been declared. */
export async function assertBandWritable(
  client: SalesWriteClient,
  gdrId: string | null,
  accYear?: string | null,
): Promise<void> {
  const locks = await loadDeclaredLocks(client, gdrId, accYear);
  if (locks.irnLive || locks.ewbLive || locks.ewbEnded) {
    throwSalesLocked(
      'The transport details have already been declared and cannot be edited — a later vehicle change is a portal operation (POST /gst/ewaybill/vehicle)',
      SALES_ERROR_CODES.DECLARED_LOCKED,
      'transport',
    );
  }
  assertGstNotHeld(locks, 'transport');
}

/** The states with no live number that still hold an edit. */
function assertGstNotHeld(locks: GstDocLocks, field: string): void {
  if (locks.irnCancelled) {
    throwSalesLocked(
      'The e-invoice of this document was cancelled on the portal, which never takes the same number again — cancel the document here too',
      SALES_ERROR_CODES.GST_CANCELLED_ON_PORTAL,
      field,
      { params: { date: istDayText(locks.irnCancelledOn) } },
    );
  }
  if (locks.leftOut) {
    throwSalesLocked(
      'The e-invoice or e-way bill of this document is left out — put it back first',
      SALES_ERROR_CODES.GST_LEFT_OUT,
      field,
    );
  }
  if (locks.waiting) {
    throwSalesLocked(
      'The portal has not answered for this document yet — it cannot be changed until it does',
      SALES_ERROR_CODES.GST_BEING_SENT,
      field,
    );
  }
}

/**
 * Lock 1 and the two document locks of flow §11: a return locks its bill, and
 * an allocation against its balance row locks it too.
 *
 * "Allocation" means a receipt has been applied to this bill. Its own set-offs
 * — the advance and credit-note adjustments the bill wrote for itself — do not
 * count, or a bill could never be cancelled at all.
 */
export async function assertCancellable(
  client: SalesWriteClient,
  bill: { billId: string; accYear: string; companyId: string },
): Promise<void> {
  const [row] = await client.$queryRaw<{ returns: bigint; allocations: bigint }[]>`
    SELECT
      (SELECT COUNT(*) FROM sales.sale_return r
        WHERE r.sr_bill_id    = ${bill.billId}::uuid
          AND r.sr_is_deleted = false
          AND r.sr_status <> 'CANCELLED')                                   AS returns,
      (SELECT COUNT(*) FROM accounts.acc_bill_adjustment j
         JOIN accounts.acc_bill_balance b
           ON b.abl_id       = j.abj_bill_id
          AND b.abl_acc_year = j.abj_bill_acc_year
        WHERE b.abl_src_doc_id = ${bill.billId}::uuid
          AND b.abl_acc_year   = ${bill.accYear}::char(9)
          AND j.abj_is_deleted = false
          -- A cancelled, amended or bounced receipt leaves its row AND a
          -- negative reversal of it (abj_reversal_of_id): that pair is no
          -- money on the bill, and counting it locked the bill for good after
          -- the receipt was cancelled — which is what the refusal tells the
          -- user to do (user 11-13). Only live originals count.
          AND j.abj_reversal_of_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM accounts.acc_bill_adjustment x
                           WHERE x.abj_reversal_of_id = j.abj_id AND x.abj_is_deleted = false)
          -- The bill's OWN set-offs are not somebody else's allocation. /post
          -- writes them (bill-adjustment.helper) as ADVANCE_ADJUST /
          -- NOTE_ADJUST with no voucher: the invoice-side row names the ADVANCE
          -- as abj_against_bill_id, so matching on the bill's own id never
          -- excluded anything. A receipt's rows always carry its voucher.
          AND NOT (j.abj_adj_type IN ('ADVANCE_ADJUST', 'NOTE_ADJUST')
                   AND j.abj_voucher_id IS NULL)
          -- Nor is what was paid AT THE COUNTER (notes 49): /post writes an
          -- ALLOCATION row per settling tender, naming the bill's own tender
          -- row. Rows on the bill's own tenders — the counter rows, a bounce's
          -- reversal of a bill cheque, its re-presentation — are the bill's.
          AND NOT EXISTS (SELECT 1 FROM accounts.acc_tender_detail t
                           WHERE t.td_id = j.abj_tender_id
                             AND t.td_src_module = 'SALES' AND t.td_src_doc_type = 'SALE_BILL'
                             AND t.td_src_doc_id = ${bill.billId}::uuid))  AS allocations`;

  if (Number(row?.returns ?? 0) > 0) {
    throwSalesLocked(
      'A sale return has been raised against this bill — cancel the return first',
      SALES_ERROR_CODES.RETURN_LOCKS_BILL,
      'sbId',
    );
  }
  if (Number(row?.allocations ?? 0) > 0) {
    throwSalesLocked(
      'A receipt or credit note has been allocated against this bill — cancel that first',
      SALES_ERROR_CODES.ALLOCATION_LOCKS_BILL,
      'sbId',
    );
  }
}

// ─── small shared helpers ───────────────────────────────────────────────────

function round2(v: number): number {
  return Math.round((v + Number.EPSILON * Math.sign(v || 1)) * 100) / 100;
}

/**
 * @deprecated Txn date rule P0 §4.4: the UTC day — only the default of assertBackdate /
 * assertCreditLimit, whose callers pass `ctx.businessToday`. Do not add callers.
 */
function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}
