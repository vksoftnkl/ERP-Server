import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { SALES_ERROR_CODES } from './types/posting.types';
import { throwSalesRefused } from './sales.errors';
import type {
  ChargeCarryBasis,
  ChargeCarryProposal,
  ChargeCarryRow,
} from './types/charge-carry.types';

/**
 * The role a charge row plays, upper case ('' = none): the charge master's (chg_role), else the
 * row's own cd_role. ONE reading for the proposal, the save check and the order's taken-so-far:
 * cd_role is what a client sent, so a row that disagrees with its master could otherwise be
 * offered as one charge and judged as another.
 */
export function chargeRoleText(
  masterRole: string | null | undefined,
  rowRole: string | null | undefined,
): string {
  return ((masterRole ?? '').trim() || (rowRole ?? '').trim()).toUpperCase();
}

/** The charges a bill takes from its order's LINES (qty × the line's rate), not from a charge row. */
export const LINE_RATED_ROLES: readonly string[] = ['FREIGHT', 'LOADING', 'UNLOADING'];

/**
 * §3.8 / flow §7 — one order charge, split across the bills that deliver it.
 *
 * Owner 23-12-2026: NOT freight, loading or unloading any more (LINE_RATED_ROLES). The bill
 * works those out from the order lines' own rates; the callers offer and accept such a carried
 * row only on a bill that already holds one.
 *
 * The order holds its charge rows (`cd_doc_type = 'ORDER'`). When a bill takes
 * SOME of the order's lines, each order charge is offered to that bill with a
 * proposed amount, and what the bill actually took is added to the source
 * row's `cd_carried_amt`.
 *
 * ── Why the LAST bill is a special case, and must be ───────────────────────
 *
 * Under PRORATA every bill takes `cd_amount × its share`, ROUNDED. Rounding
 * three shares of ₹100 gives 33.33 + 33.33 + 33.33 = 99.99, and a freight
 * charge that never finishes being recovered is a real complaint. So the bill
 * that COMPLETES the order takes `cd_amount − cd_carried_amt` instead of its
 * share, and the sum closes exactly.
 *
 * ── Over-carry is refused, not recorded ───────────────────────────────────
 *
 * This is the one place in the sales chain where an over-draw IS refused at
 * post, and deliberately: unlike stock or a wallet, two tills cannot each
 * legitimately carry the same charge — the money would be collected twice
 * from one customer. `um_can_override` is the only way past it.
 *
 * ── A DC never carries a charge ───────────────────────────────────────────
 *
 * It has no money on it at all. A bill raised against a DC that came from an
 * order resolves the charge from the ORDER, through the DC line's
 * `sdi_src_doc_id`.
 */
@Injectable()
export class ChargeCarryService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * What each of the order's charges would give this bill.
   *
   * A proposal only — nothing is written. `/bills/create` shows these in the
   * charge grid and the operator may overtype any of them, which is what
   * `MANUAL` records.
   */
  async propose(
    tx: Prisma.TransactionClient,
    order: { orderId: string; accYear: string },
    billLines: { srcLineId: string; taxableAmt: number; qty: number }[],
    opts: {
      defaultBasis?: ChargeCarryBasis;
      /**
       * What this same bill, POSTED, has itself taken (cd_id → amount). Its amend gives that
       * back before it takes again, so it is offered as free.
       */
      own?: ReadonlyMap<string, Prisma.Decimal>;
      /** This same bill's id when it is POSTED: its amend gives the order its quantity back too. */
      ownBillId?: string | null;
    } = {},
  ): Promise<ChargeCarryProposal[]> {
    const charges = await tx.$queryRaw<
      {
        cd_id: string;
        cd_acc_year: string;
        cd_chg_id: string | null;
        cd_chg_name: string | null;
        cd_amount: Prisma.Decimal;
        cd_carried_amt: Prisma.Decimal | null;
        cd_carry_basis: string | null;
        chg_role: string | null;
        cd_role: string | null;
      }[]
    >`
      SELECT cd_id, cd_acc_year, cd_chg_id, cd_chg_name,
             cd_amount, cd_carried_amt, cd_carry_basis, chg_role, cd_role
        FROM public.txn_charge_detail
        LEFT JOIN public.charge_master ON chg_id = cd_chg_id
       WHERE cd_doc_type  = 'ORDER'
         AND cd_doc_id    = ${order.orderId}::uuid
         AND cd_acc_year  = ${order.accYear}::char(9)
         AND cd_is_deleted = false
       ORDER BY cd_slno`;
    if (charges.length === 0) {
      return [];
    }

    // The order's whole taxable value, and the part this bill is taking.
    const [totals] = await tx.$queryRaw<{ order_taxable: Prisma.Decimal | null }[]>`
      SELECT SUM(soi_taxable_amt) AS order_taxable
        FROM sales.sale_order_item
       WHERE soi_order_id  = ${order.orderId}::uuid
         AND soi_acc_year  = ${order.accYear}::char(9)
         AND soi_is_deleted = false`;
    const orderTaxable = Number(totals?.order_taxable ?? 0);
    const billTaxable = billLines.reduce((s, l) => s + l.taxableAmt, 0);

    // Does this bill finish the order? If it does, PRORATA hands it the
    // remainder rather than its arithmetic share.
    // It does when no other line is left on the order AND it takes all that is still pending of
    // its own lines (24-12-2026: a part bill of a one-line order was offered the whole discount).
    // An amend adds back what this same bill, POSTED, already drew.
    const [open] = await tx.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n
        FROM sales.sale_order_item i
        LEFT JOIN (SELECT l.id, SUM(l.qty) AS qty
                     FROM unnest(${billLines.map((l) => l.srcLineId)}::uuid[],
                                 ${billLines.map((l) => String(l.qty))}::numeric[]) AS l(id, qty)
                    GROUP BY l.id) t ON t.id = i.soi_id -- a line this bill does not take
       WHERE i.soi_order_id   = ${order.orderId}::uuid
         AND i.soi_acc_year   = ${order.accYear}::char(9)
         AND i.soi_is_deleted = false
         AND (t.id IS NULL
              OR COALESCE(i.soi_pending_qty, 0)
                 + COALESCE((SELECT SUM(b.sbi_net_qty) FROM sales.sale_bill_item b
                              WHERE b.sbi_bill_id = ${opts.ownBillId ?? null}::uuid
                                AND b.sbi_src_item_id = i.soi_id
                                AND b.sbi_src_doc_type = 'SALES_ORDER'
                                AND b.sbi_is_deleted = false), 0) > t.qty)`;
    const completesOrder = Number(open?.n ?? 0) === 0;

    return charges.map((c) => {
      const amount = Number(c.cd_amount);
      const carried = round2(Number(c.cd_carried_amt ?? 0) - Number(opts.own?.get(c.cd_id) ?? 0));
      const remaining = round2(amount - carried);
      const basis = (c.cd_carry_basis ?? opts.defaultBasis ?? 'PRORATA') as ChargeCarryBasis;

      let proposed = 0;
      switch (basis) {
        case 'FULL':
          // The first bill takes it all; every later one sees nothing left.
          proposed = remaining;
          break;
        case 'NONE':
        case 'MANUAL':
          // MANUAL means the operator will type it; propose nothing rather
          // than a number they would have to notice and clear.
          proposed = 0;
          break;
        default:
          proposed = completesOrder
            ? remaining
            : Math.min(
                remaining,
                orderTaxable > 0 ? round2((amount * billTaxable) / orderTaxable) : 0,
              );
      }

      return {
        srcChargeId: c.cd_id,
        srcAccYear: c.cd_acc_year,
        chargeId: c.cd_chg_id,
        chargeName: c.cd_chg_name,
        role: chargeRoleText(c.chg_role, c.cd_role) || null,
        amount,
        alreadyCarried: carried,
        remaining,
        basis,
        proposed: Math.max(0, proposed),
        completesOrder,
      };
    });
  }

  /**
   * Post: add what each bill charge took to its source row's `cd_carried_amt`.
   *
   * The source rows are locked in a stable order (by id) before anything is
   * written. Two bills against one order posting at the same moment would
   * otherwise interleave their read-modify-write and both believe the charge
   * was free to take.
   */
  async consume(
    tx: Prisma.TransactionClient,
    rows: ChargeCarryRow[],
    opts: {
      canOverride?: boolean;
      /** An amend: what this bill, as it was POSTED, held of each source row (cd_id → amount). */
      held?: ReadonlyMap<string, Prisma.Decimal>;
    } = {},
  ): Promise<number> {
    const carrying = rows.filter((r) => r.srcChargeId && r.amount !== 0);
    if (carrying.length === 0) {
      return 0;
    }
    return this.take(tx, carrying, opts.canOverride ?? false, opts.held ?? new Map());
  }

  /**
   * Cancel, void, or the start of an amend: the bill's share goes back.
   *
   * The source row is set to what the OTHER posted bills carry of it, not lowered by this bill's
   * amount: bills posted before 23-12-2026 never marked the order (their rows were read without
   * cd_src_cd_id), so taking theirs off made cd_carried_amt negative and the charge was offered
   * again, larger. Counting the others cannot go below 0, and keeps their share whoever posted
   * first. Read after the lock, so a bill posting on the same row is already counted or waits.
   *
   * NO KEY UPDATE, here and in take(): two of them still wait for each other, but not for the
   * KEY SHARE a new bill's own charge row puts on the order's (fk_cd_src) before that bill
   * locks the order. FOR UPDATE did, with the order held: a deadlock (live test 23-12). The
   * rows are never deleted and their key never changes.
   */
  async release(
    tx: Prisma.TransactionClient,
    rows: ChargeCarryRow[],
    billId: string,
  ): Promise<number> {
    const ids = [
      ...new Set(rows.filter((r) => r.srcChargeId && r.amount !== 0).map((r) => r.srcChargeId!)),
    ].sort();
    if (ids.length === 0) {
      return 0;
    }
    await tx.$queryRaw`
      SELECT cd_id FROM public.txn_charge_detail
       WHERE cd_id = ANY(${ids}::uuid[]) ORDER BY cd_id FOR NO KEY UPDATE`;
    const takenBy = await takenByOtherBills(tx, ids, billId);
    let touched = 0;
    for (const id of ids) {
      const taken = new Prisma.Decimal(takenBy.get(id) ?? 0).toFixed(2);
      touched += await tx.$executeRaw`
        UPDATE public.txn_charge_detail
           SET cd_carried_amt = ${taken}::numeric, cd_modified_on = now()
         WHERE cd_id = ${id}::uuid`;
    }
    return touched;
  }

  /**
   * /bills/validate: the order charges of which the bill, posted as it stands, would take more
   * than is left — what consume() refuses (422 SALES_CHARGE_OVER_CARRY). Read only.
   * `postedBillId`: the bill is POSTED and this is its amend, which first gives its own share
   * back (release), so the order row is counted without it.
   */
  async overCarried(
    tx: Prisma.TransactionClient,
    rows: ChargeCarryRow[],
    opts: { held?: ReadonlyMap<string, Prisma.Decimal>; postedBillId?: string } = {},
  ): Promise<OverCarried[]> {
    const delta = netByCharge(rows);
    const ids = [...delta.keys()].sort();
    if (ids.length === 0) {
      return [];
    }
    const sources = await tx.$queryRaw<SourceRow[]>`
      SELECT cd_id, cd_amount, cd_carried_amt FROM public.txn_charge_detail
       WHERE cd_id = ANY(${ids}::uuid[])`;
    if (opts.postedBillId) {
      const others = await takenByOtherBills(tx, ids, opts.postedBillId);
      sources.forEach((s) => (s.cd_carried_amt = others.get(s.cd_id) ?? new Prisma.Decimal(0)));
    }
    return this.over(tx, delta, sources, opts.held ?? new Map());
  }

  /** The one over-carry rule, for the post and for its dry run. */
  private async over(
    tx: Prisma.TransactionClient,
    delta: ReadonlyMap<string, Prisma.Decimal>,
    sources: readonly SourceRow[],
    held: ReadonlyMap<string, Prisma.Decimal>,
  ): Promise<OverCarried[]> {
    const lineRated = await this.lineRatedRows(tx, [...delta.keys()].sort());
    const byId = new Map(sources.map((s) => [s.cd_id, s]));
    const out: OverCarried[] = [];
    for (const [id, d] of delta) {
      const src = byId.get(id);
      if (!src) {
        continue;
      }
      // Freight, loading, unloading: the order may lower or drop the row freely now, so a
      // bill that was POSTED with it takes again up to what it held, unjudged. Anything
      // more, and a row the bill did not hold, is judged as any charge (review 23-12).
      const was = held.get(id);
      if (lineRated.has(id) && was && d.lte(was)) {
        continue;
      }
      const whole = new Prisma.Decimal(src.cd_amount);
      const after = new Prisma.Decimal(src.cd_carried_amt ?? 0).plus(d);
      if (after.gt(whole)) {
        out.push({ srcChargeId: id, after, whole });
      }
    }
    return out;
  }

  /**
   * The order rows of freight, loading and unloading among `ids`. Since 23-12-2026 a bill takes
   * these three from the order LINES' rates, so no new bill carries such a row and the Sales Order
   * no longer refuses to lower or remove one. Only a bill saved before that still holds one; its
   * amend takes again what it was POSTED with (`held`) and is not refused for that. More than
   * that, or such a row on a bill that did not hold it (an old draft adding one), is judged
   * against the order row like any other charge.
   */
  private async lineRatedRows(tx: Prisma.TransactionClient, ids: string[]): Promise<Set<string>> {
    const rows = await tx.$queryRaw<
      { cd_id: string; chg_role: string | null; cd_role: string | null }[]
    >`
      SELECT c.cd_id, m.chg_role, c.cd_role
        FROM public.txn_charge_detail c
        LEFT JOIN public.charge_master m ON m.chg_id = c.cd_chg_id
       WHERE c.cd_id = ANY(${ids}::uuid[])`;
    return new Set(
      rows
        .filter((r) => LINE_RATED_ROLES.includes(chargeRoleText(r.chg_role, r.cd_role)))
        .map((r) => r.cd_id),
    );
  }

  private async take(
    tx: Prisma.TransactionClient,
    rows: ChargeCarryRow[],
    canOverride: boolean,
    held: ReadonlyMap<string, Prisma.Decimal>,
  ): Promise<number> {
    const ids = [...new Set(rows.map((r) => r.srcChargeId!))].sort();

    // Lock the source rows first, in id order, so two bills against one order
    // cannot interleave: they must serialise, not skip (NO KEY: see release).
    const locked = await tx.$queryRaw<SourceRow[]>`
      SELECT cd_id, cd_amount, cd_carried_amt
        FROM public.txn_charge_detail
       WHERE cd_id = ANY(${ids}::uuid[])
       ORDER BY cd_id
         FOR NO KEY UPDATE`;

    // Several bill rows may point at one order charge; net them first so the
    // over-carry test sees the whole move, not each half of it. In Decimal, at
    // the column's 2 places: no float sum and no epsilon decide a refusal.
    const delta = netByCharge(rows);

    if (!canOverride) {
      const [first] = await this.over(tx, delta, locked, held);
      if (first) {
        throwSalesRefused(
          `Charge ${first.srcChargeId} ${overCarriedText(first)}`,
          SALES_ERROR_CODES.CHARGE_OVER_CARRY,
          'charges',
        );
      }
    }

    let touched = 0;
    for (const [id, d] of delta) {
      touched += await tx.$executeRaw`
        UPDATE public.txn_charge_detail
           SET cd_carried_amt = COALESCE(cd_carried_amt, 0) + ${d.toFixed(2)}::numeric,
               cd_modified_on = now()
         WHERE cd_id = ${id}::uuid`;
    }
    return touched;
  }
}

function round2(v: number): number {
  return Math.round((v + Number.EPSILON * Math.sign(v || 1)) * 100) / 100;
}

interface SourceRow {
  cd_id: string;
  cd_amount: Prisma.Decimal;
  cd_carried_amt: Prisma.Decimal | null;
}

/** An order charge a bill takes too much of: what would be taken of it in all, and what it is. */
export interface OverCarried {
  srcChargeId: string;
  after: Prisma.Decimal;
  whole: Prisma.Decimal;
}

export function overCarriedText(o: OverCarried): string {
  return (
    `carries ${o.after.toFixed(2)} of an order charge of ${o.whole.toFixed(2)} — ` +
    `the difference would be collected twice`
  );
}

/** What the rows take of each order charge, at the column's 2 places. */
function netByCharge(rows: readonly ChargeCarryRow[]): Map<string, Prisma.Decimal> {
  const delta = new Map<string, Prisma.Decimal>();
  for (const r of rows) {
    if (r.srcChargeId) {
      const amount = new Prisma.Decimal(r.amount).toDecimalPlaces(2);
      delta.set(r.srcChargeId, (delta.get(r.srcChargeId) ?? new Prisma.Decimal(0)).plus(amount));
    }
  }
  return delta;
}

/** What the POSTED bills other than this one carry of each order charge row. */
async function takenByOtherBills(
  tx: Prisma.TransactionClient,
  ids: string[],
  billId: string,
): Promise<Map<string, Prisma.Decimal>> {
  const others = await tx.$queryRaw<{ cd_src_cd_id: string; taken: Prisma.Decimal }[]>`
      SELECT c.cd_src_cd_id, SUM(ABS(c.cd_amount)) AS taken
        FROM public.txn_charge_detail c
        JOIN sales.sale_bill b ON b.sb_id = c.cd_doc_id AND b.sb_acc_year = c.cd_acc_year
       WHERE c.cd_src_cd_id = ANY(${ids}::uuid[]) AND c.cd_doc_type = 'INVOICE'
         AND c.cd_is_deleted = false
         AND b.sb_status = 'POSTED' AND b.sb_is_deleted = false AND b.sb_id <> ${billId}::uuid
       GROUP BY c.cd_src_cd_id`;
  return new Map(others.map((o) => [o.cd_src_cd_id, new Prisma.Decimal(o.taken)]));
}
