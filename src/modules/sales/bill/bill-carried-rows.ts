import { Prisma } from '@prisma/client';
import { LINE_RATED_ROLES, chargeRoleText } from '../posting/charge-carry.service';
import { SALES_ERROR_CODES, type SalesRefusal } from '../posting/types/posting.types';
import { readChallanOrderIds } from './bill-auto-charges.reader';
import { SaleBillErrorCode } from './types/sale-bill-error-codes';

/**
 * Sales Bill R3 (live run 23-12-2026, faults 5 and 6): what a CARRIED charge row of a bill may
 * name. A row is carried when it holds cd_src_cd_id; the bill then takes that much of the order's
 * charge row (ChargeCarryService) and the rate / discount lock lets it pass as "not typed".
 *
 * Every carried row, of any role and with no role, must name
 *   - a LIVE row (not deleted, active),
 *   - of a Sales Order (cd_doc_type ORDER),
 *   - of the SAME charge (cd_chg_id),
 *   - of an order ON THIS BILL: named by its header or a line, or behind one of its challans.
 *
 * One exception, for bills that already stand: a source the bill ITSELF held before (the rows
 * stored before a save; the rows it was POSTED with, at its amend) is not judged again while the
 * bill takes no more of it than it held. So an old bill opens, amends and cancels although its
 * order has since dropped or changed the row; it may lower or remove the row, never raise it.
 * A DRAFT's own stored row counts for its save only: its post takes from the order for the first
 * time, so there (and on /bills/validate, which answers what the post would) the row is judged.
 *
 * A carried row of freight, loading or unloading (only a bill from before 23-12-2026 holds one)
 * may be kept or lowered at a save, never raised: 422 SALES_CHARGE_OVER_CARRY. Nothing else
 * limits it (the over-carry test of the post leaves these three out).
 *
 * Refusals: the order no longer has the row = 422 SALE_BILL_CHARGE_ORDER_DROPPED (the user
 * removes the row); any other fault = 422 SALE_BILL_CHARGE_ROW_WRONG (the app sent it wrongly).
 *
 * Checked on every save (before the rate / discount lock, which trusts a carried row) and again at
 * post / amend with the source rows locked: there the bill holds its orders' locks already
 * (guardSources / lockBillOrders, orders by so_id), and a Sales Order save takes its order's lock
 * before it touches a charge row (updateOrderInTx; assertOrderChargesNotBilled), so the row read
 * here cannot be dropped under the bill.
 */

type Dec = Prisma.Decimal;
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** One carried charge row of the bill. `amount` is a magnitude. */
export interface CarriedRow {
  srcCdId: string;
  chgId: string | null;
  name: string | null;
  amount: Dec;
  /** The row's role, upper case ('' = none): its charge master's, else its own (chargeRoleText). */
  role?: string | null;
  /** cd_type as it is (or will be) STORED: DEDUCT, anything else = ADD. */
  type?: string | null;
}

/** The row a carried row names, as it stands now. */
export interface CarriedSource {
  docType: string;
  docId: string;
  chgId: string | null;
  live: boolean;
  /** The order row's cd_type: DEDUCT, anything else = ADD. */
  type?: string | null;
}

/** What the bill itself held of each source row before: cd_id of the source → amount. */
export type HeldCarry = ReadonlyMap<string, Dec>;
/** Whether the bill's own rows of each source ADDED or DEDUCTED before: cd_id of the source → type. */
export type HeldTypes = ReadonlyMap<string, 'ADD' | 'DEDUCT'>;

const typeOf = (v: string | null | undefined): 'ADD' | 'DEDUCT' =>
  (v ?? '').trim().toUpperCase() === 'DEDUCT' ? 'DEDUCT' : 'ADD';

/** Rows → the type they held of each source (rows without a source or an amount say nothing). */
export function heldTypesOf(
  rows: readonly {
    srcCdId: string | null;
    amount: Dec | number | string | null;
    type: string | null | undefined;
  }[],
): Map<string, 'ADD' | 'DEDUCT'> {
  const held = new Map<string, 'ADD' | 'DEDUCT'>();
  for (const r of rows) {
    if (r.srcCdId && !new Prisma.Decimal(r.amount ?? 0).isZero() && !held.has(r.srcCdId)) {
      held.set(r.srcCdId, typeOf(r.type));
    }
  }
  return held;
}

const ZERO = new Prisma.Decimal(0);

/** Rows → what they hold of each source (magnitudes; rows without a source or amount add nothing). */
export function heldCarryOf(
  rows: readonly { srcCdId: string | null; amount: Dec | number | string | null }[],
): Map<string, Dec> {
  const held = new Map<string, Dec>();
  for (const r of rows) {
    const amount = new Prisma.Decimal(r.amount ?? 0).abs();
    if (r.srcCdId && !amount.isZero()) {
      held.set(r.srcCdId, (held.get(r.srcCdId) ?? ZERO).plus(amount));
    }
  }
  return held;
}

/** What the bill's own carried rows held before: how much of each source, and as which type. */
export interface HeldBefore {
  amounts: HeldCarry;
  types: HeldTypes;
}

export const NOTHING_HELD: HeldBefore = { amounts: new Map(), types: new Map() };

export function heldBeforeOf(
  rows: readonly {
    srcCdId: string | null;
    amount: Dec | number | string | null;
    type?: string | null;
  }[],
): HeldBefore {
  return {
    amounts: heldCarryOf(rows),
    types: heldTypesOf(rows.map((r) => ({ ...r, type: r.type }))),
  };
}

/** The rule itself, on facts already read. One refusal a source row. */
export function carriedRowRefusals(input: {
  rows: readonly CarriedRow[];
  sources: ReadonlyMap<string, CarriedSource>;
  /** The Sales Orders on the bill, direct and through its challans. */
  orderIds: ReadonlySet<string>;
  held?: HeldCarry;
  /**
   * A save (and its dry run): what the bill's rows stored before it hold of each source. Given,
   * a carried freight / loading / unloading row may not take more than that. Not given (the
   * post): not judged, the save has.
   */
  stood?: HeldCarry;
  /**
   * The type the bill's own rows had before (stored before a save; as POSTED, at its amend). A
   * row keeps that type; a source the bill did not hold gives its own (the order row's cd_type).
   */
  heldTypes?: HeldTypes;
}): SalesRefusal[] {
  const bySource = new Map<string, CarriedRow[]>();
  for (const r of input.rows) {
    if (r.srcCdId && !r.amount.isZero()) {
      bySource.set(r.srcCdId, [...(bySource.get(r.srcCdId) ?? []), r]);
    }
  }
  const out: SalesRefusal[] = [];
  for (const [srcCdId, rows] of bySource) {
    const taking = rows.reduce((sum, r) => sum.plus(r.amount.abs()), ZERO);
    const charge = rows[0].name?.trim() || 'charge';
    // ADD stays ADD and DEDUCT stays DEDUCT: an order's added charge sent back as a deduction
    // is a discount nobody gave (review 23-12). Before the "held" shortcut: a bill that holds
    // the row may not flip it either. Compared in size only everywhere else (.abs()).
    const src = input.sources.get(srcCdId);
    const wasType = input.heldTypes?.get(srcCdId) ?? (src ? typeOf(src.type) : null);
    const flipped = wasType ? rows.find((r) => typeOf(r.type) !== wasType) : undefined;
    if (flipped && wasType) {
      out.push({
        code: SaleBillErrorCode.CHARGE_ROW_WRONG,
        message:
          `${charge}: the row is ${typeOf(flipped.type)}, the charge it is carried from is ` +
          `${wasType}`,
        field: 'charges',
        params: { charge },
      });
      continue;
    }
    const stood = input.stood?.get(srcCdId);
    if (stood && taking.gt(stood) && rows.some((r) => LINE_RATED_ROLES.includes(r.role ?? ''))) {
      out.push({
        code: SALES_ERROR_CODES.CHARGE_OVER_CARRY,
        message:
          `${charge}: a row carried from the order’s charge may be kept or lowered, not raised ` +
          `(${taking.toFixed(2)}, it was ${stood.toFixed(2)})`,
        field: 'charges',
        params: { charge },
      });
      continue;
    }
    const held = input.held?.get(srcCdId);
    if (held && taking.lte(held)) {
      continue;
    }
    if (!src?.live) {
      out.push({
        code: SaleBillErrorCode.CHARGE_ORDER_DROPPED,
        message: `${charge}: the order no longer has this charge. Remove the row from the bill.`,
        field: 'charges',
        params: { charge },
      });
      continue;
    }
    const why =
      src.docType !== 'ORDER'
        ? 'it is carried from a row that is not a Sales Order’s charge'
        : !input.orderIds.has(src.docId)
          ? 'it is carried from a Sales Order that is not on this bill'
          : rows.some((r) => !r.chgId || r.chgId !== src.chgId)
            ? 'it is carried from another charge of the order'
            : null;
    if (why) {
      out.push({
        code: SaleBillErrorCode.CHARGE_ROW_WRONG,
        message: `${charge}: ${why}`,
        field: 'charges',
        params: { charge },
      });
    }
  }
  return out;
}

/**
 * The rows the given carried rows name. `lock`: at post / amend, locked first in cd_id order
 * FOR NO KEY UPDATE, the statement ChargeCarryService.take() runs next (no other lock order), so
 * what is read here is what the bill takes from.
 */
export async function readCarriedSources(
  client: Client,
  srcCdIds: readonly string[],
  lock = false,
): Promise<Map<string, CarriedSource>> {
  const ids = [...new Set(srcCdIds.filter(Boolean))].sort();
  if (ids.length === 0) {
    return new Map();
  }
  if (lock) {
    await client.$queryRaw`
      SELECT cd_id FROM public.txn_charge_detail
       WHERE cd_id = ANY(${ids}::uuid[]) ORDER BY cd_id FOR NO KEY UPDATE`;
  }
  const rows = await client.$queryRaw<
    {
      cd_id: string;
      cd_doc_type: string;
      cd_doc_id: string;
      cd_chg_id: string | null;
      cd_type: string | null;
      carry_source_live: boolean;
    }[]
  >`
    SELECT c.cd_id, c.cd_doc_type, c.cd_doc_id, c.cd_chg_id, c.cd_type,
           (c.cd_is_deleted = false AND c.cd_is_active = true) AS carry_source_live
      FROM public.txn_charge_detail c
     WHERE c.cd_id = ANY(${ids}::uuid[])`;
  return new Map(
    rows.map((r) => [
      r.cd_id,
      {
        docType: r.cd_doc_type,
        docId: r.cd_doc_id,
        chgId: r.cd_chg_id,
        live: r.carry_source_live === true,
        type: r.cd_type,
      },
    ]),
  );
}

/** A stored bill's carried rows, as its post reads its charges (live, active, with an amount). */
export async function readBillCarriedRows(client: Client, sbId: string): Promise<CarriedRow[]> {
  const rows = await client.$queryRaw<
    {
      cd_src_cd_id: string;
      cd_chg_id: string | null;
      cd_chg_name: string | null;
      cd_amount: Dec | null;
      chg_role: string | null;
      cd_role: string | null;
      cd_type: string | null;
    }[]
  >`
    SELECT c.cd_src_cd_id, c.cd_chg_id, c.cd_chg_name, c.cd_amount, m.chg_role, c.cd_role,
           c.cd_type
      FROM public.txn_charge_detail c
      LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
     WHERE c.cd_doc_type = 'INVOICE' AND c.cd_doc_id = ${sbId}::uuid
       AND c.cd_is_deleted = false AND c.cd_is_active = true
       AND c.cd_src_cd_id IS NOT NULL
     ORDER BY c.cd_slno, c.cd_id`;
  return rows.map((r) => ({
    srcCdId: r.cd_src_cd_id,
    chgId: r.cd_chg_id,
    name: r.cd_chg_name,
    amount: new Prisma.Decimal(r.cd_amount ?? 0).abs(),
    role: chargeRoleText(r.chg_role, r.cd_role),
    type: r.cd_type,
  }));
}

/** What a bill names as its sources: its header's and its lines'. */
export interface BillSources {
  srcDocType: string | null | undefined;
  srcDocId: string | null | undefined;
  lines: readonly {
    srcDocType: string | null;
    srcDocId: string | null;
    srcItemId: string | null;
  }[];
}

/**
 * Every Sales Order on a bill: named by the header or a line, the order of a named order LINE
 * (a line may name only its order line), and those behind its delivery challans.
 */
export async function readBillOrderIds(client: Client, bill: BillSources): Promise<Set<string>> {
  const ids = new Set<string>();
  if (bill.srcDocType === 'SALES_ORDER' && bill.srcDocId) {
    ids.add(bill.srcDocId);
  }
  const orderLines = bill.lines.filter((l) => l.srcDocType === 'SALES_ORDER');
  orderLines.forEach((l) => l.srcDocId && ids.add(l.srcDocId));
  const lineIds = [
    ...new Set(orderLines.map((l) => l.srcItemId).filter((id): id is string => !!id)),
  ];
  if (lineIds.length > 0) {
    const rows = await client.$queryRaw<{ soi_order_id: string }[]>`
      SELECT DISTINCT i.soi_order_id FROM sales.sale_order_item i
       WHERE i.soi_id = ANY(${lineIds}::uuid[])`;
    rows.forEach((r) => ids.add(r.soi_order_id));
  }
  const viaChallans = await readChallanOrderIds(client, bill.srcDocType, bill.srcDocId, bill.lines);
  viaChallans.forEach((id) => ids.add(id));
  return ids;
}

/**
 * The whole check on a stored bill, as it stands in this transaction. Nothing is read when the
 * bill carries nothing (the usual bill).
 */
export async function billCarriedRowRefusals(
  client: Client,
  sbId: string,
  sources: BillSources,
  opts: { held?: HeldCarry; stood?: HeldCarry; heldTypes?: HeldTypes; lock?: boolean } = {},
): Promise<SalesRefusal[]> {
  const rows = (await readBillCarriedRows(client, sbId)).filter((r) => !r.amount.isZero());
  if (rows.length === 0) {
    return [];
  }
  return carriedRowRefusals({
    rows,
    sources: await readCarriedSources(
      client,
      rows.map((r) => r.srcCdId),
      opts.lock,
    ),
    orderIds: await readBillOrderIds(client, sources),
    held: opts.held,
    stood: opts.stood,
    heldTypes: opts.heldTypes,
  });
}
