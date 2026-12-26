import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { SALES_ERROR_CODES } from './types/posting.types';
import type {
  PromotionApplied,
  PromotionCheckOptions,
  PromotionIssue,
  PromotionUsageDoc,
} from './types/promotion.types';

/**
 * §3.5 — the campaign's own tally, and the caps it makes checkable.
 *
 * ── Why this table exists at all ───────────────────────────────────────────
 *
 * A single shop enforcing "one per customer" or a ₹2 lakh campaign budget can
 * count from `sale_bill_item`, because every bill it ever raised is on its own
 * database. **A CHAIN CANNOT.** The bill that spent the last of the budget may
 * have been raised offline at another branch an hour ago and may not have
 * synced yet. The counter has to be ACCUMULATED, not derived — which is the
 * whole reason `promotion_usage` is a table and not a query.
 *
 * It is NOT a second copy of the discount. The authoritative per-line figures
 * stay on `sbi_sch_disc_*` / `sbi_bill_sch_*`, where the printed bill reads
 * them. This is one row per document per scheme: what the campaign gave.
 *
 * ── Caps are a warning at an offline shop and a refusal here ───────────────
 *
 * `prm_max_uses_total`, `prm_max_uses_per_cust` and `prm_budget_amount` cannot
 * be enforced by a counter that cannot see the other branches. It warns; the
 * server decides after sync. Same rule as accounts posting.
 *
 * ── A cancel writes a REVERSAL ROW, never a delete ─────────────────────────
 *
 * The campaign's history stays auditable and the running total stays a SUM,
 * which is safe to compute concurrently at any branch. `ck_pru_sign` makes a
 * reversal's figures negative and `ux_pru_doc_scheme` — (doc, scheme,
 * is_reversal, year) — allows exactly one of each direction.
 */
@Injectable()
export class PromotionUsageService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Record what each applied scheme gave on this document.
   *
   * Idempotent on `ux_pru_doc_scheme`, so a re-post of the same bill collides
   * rather than double-counting a campaign — and an offline till that pushes
   * twice is the ordinary case, not the exception.
   */
  async record(
    tx: Prisma.TransactionClient,
    doc: PromotionUsageDoc,
    applied: PromotionApplied[],
  ): Promise<number> {
    // ck_pru_gave_something: a usage row that gave nothing is not an event.
    const rows = applied.filter((a) => a.benefitAmt !== 0 || a.freeQty !== 0);
    if (rows.length === 0) {
      return 0;
    }

    const values = rows.map(
      (a) => Prisma.sql`(
        ${doc.accYear}::char(9), ${doc.companyId}::uuid, ${doc.branchId ?? null}::uuid,
        ${a.schemeId}::uuid, ${doc.custId ?? null}::uuid,
        ${a.schemeCode ?? null}, ${a.schemeName ?? null}, ${a.benefit ?? null},
        ${doc.srcModule ?? 'SALES'}, ${doc.docType}, ${doc.docId}::uuid,
        ${doc.accYear}::char(9), ${doc.docRefno ?? null}, ${doc.docDate}::date,
        ${money(a.baseAmount)}::numeric, ${money(a.baseQty, 4)}::numeric,
        ${money(Math.abs(a.benefitAmt))}::numeric, ${money(Math.abs(a.freeQty), 4)}::numeric,
        ${a.lineCount}::int, ${a.couponId ?? null}::uuid,
        false, ${doc.userId ?? null}::uuid, ${doc.deviceId ?? null}::uuid,
        ${a.remarks ?? null}, ${doc.createdBy ?? 'SYSTEM'}
      )`,
    );

    // A CHANGED bill: its unwind wrote the reversals, and ux_pru_doc_scheme allows one
    // row of each direction, so the tally of an offer it still has is restated: the
    // reversal is retired here and the original takes the new figures below.
    await tx.$executeRaw`
      UPDATE sales.promotion_usage
         SET pru_is_deleted = true, pru_modified_on = now(), pru_modified_by = ${doc.createdBy ?? 'SYSTEM'}
       WHERE pru_src_doc_id  = ${doc.docId}::uuid
         AND pru_acc_year    = ${doc.accYear}::char(9)
         AND pru_prm_id      = ANY(${rows.map((a) => a.schemeId)}::uuid[])
         AND pru_is_reversal = true
         AND pru_is_deleted  = false`;

    const written = await tx.$executeRaw`
      INSERT INTO sales.promotion_usage (
        pru_acc_year, pru_comp_id, pru_branch_id,
        pru_prm_id, pru_cust_id,
        pru_scheme_code, pru_scheme_name, pru_benefit,
        pru_src_module, pru_src_doc_type, pru_src_doc_id,
        pru_src_acc_year, pru_src_doc_refno, pru_doc_date,
        pru_base_amount, pru_base_qty,
        pru_benefit_amt, pru_free_qty,
        pru_line_count, pru_coupon_id,
        pru_is_reversal, pru_user_id, pru_device_id,
        pru_remarks, pru_created_by
      )
      VALUES ${Prisma.join(values)}
      -- A re-push of the same document is the ordinary case offline, and it
      -- must restate the same tally, never add a second one to the campaign.
      ON CONFLICT (pru_src_doc_id, pru_prm_id, pru_is_reversal, pru_acc_year)
            WHERE pru_is_deleted = false
      DO UPDATE SET pru_cust_id     = EXCLUDED.pru_cust_id,
                    pru_doc_date    = EXCLUDED.pru_doc_date,
                    pru_base_amount = EXCLUDED.pru_base_amount,
                    pru_base_qty    = EXCLUDED.pru_base_qty,
                    pru_benefit_amt = EXCLUDED.pru_benefit_amt,
                    pru_free_qty    = EXCLUDED.pru_free_qty,
                    pru_line_count  = EXCLUDED.pru_line_count,
                    pru_modified_on = now(),
                    pru_modified_by = EXCLUDED.pru_created_by`;

    return written;
  }

  /**
   * Cancel or return: write the mirror row, never delete the original.
   *
   * `ck_pru_sign` requires a reversal's figures to be NEGATIVE, so the running
   * total nets out as a plain SUM with no special case at any reader.
   */
  async reverse(
    tx: Prisma.TransactionClient,
    doc: { docId: string; accYear: string },
    reason: string,
    createdBy = 'SYSTEM',
  ): Promise<number> {
    return tx.$executeRaw`
      INSERT INTO sales.promotion_usage (
        pru_acc_year, pru_comp_id, pru_branch_id,
        pru_prm_id, pru_cust_id,
        pru_scheme_code, pru_scheme_name, pru_benefit,
        pru_src_module, pru_src_doc_type, pru_src_doc_id,
        pru_src_acc_year, pru_src_doc_refno, pru_doc_date,
        pru_base_amount, pru_base_qty,
        pru_benefit_amt, pru_free_qty,
        pru_line_count, pru_coupon_id,
        pru_is_reversal, pru_reversal_of_id, pru_reversal_of_acc_year,
        pru_reversal_reason, pru_user_id, pru_device_id, pru_created_by
      )
      SELECT o.pru_acc_year, o.pru_comp_id, o.pru_branch_id,
             o.pru_prm_id, o.pru_cust_id,
             o.pru_scheme_code, o.pru_scheme_name, o.pru_benefit,
             o.pru_src_module, o.pru_src_doc_type, o.pru_src_doc_id,
             o.pru_src_acc_year, o.pru_src_doc_refno, o.pru_doc_date,
             o.pru_base_amount, o.pru_base_qty,
             -o.pru_benefit_amt, -o.pru_free_qty,
             o.pru_line_count, o.pru_coupon_id,
             true, o.pru_id, o.pru_acc_year,
             ${reason}, o.pru_user_id, o.pru_device_id, ${createdBy}
        FROM sales.promotion_usage o
       WHERE o.pru_src_doc_id = ${doc.docId}::uuid
         AND o.pru_acc_year   = ${doc.accYear}::char(9)
         AND o.pru_is_reversal = false
         AND o.pru_is_deleted  = false
      ON CONFLICT DO NOTHING`;
  }

  /**
   * The client applied these offers; the server does not trust that.
   *
   * Each must be on for the date, day, time, branch, customer and bill type by the
   * SAME rules as the screen (NexERP src/shared/promotions/promotion_rules.cpp), and
   * under its use and budget limits. One issue per offer, the first that applies.
   *
   * `prior`: the bill as it was posted, when it is being changed. An offer it already
   * had is not judged again on being on, nor on the use limits: the customer got it when
   * the bill was made. A new customer is still judged on the customer and branch lists,
   * and a LARGER discount on the budget.
   *
   * The bill's own tally is left out of every count, so a check of a posted bill and its
   * change (already reversed) read the same.
   *
   * `lock`: a save, not a check. Limited offers are locked until the save ends, so two
   * tills cannot both take the last use.
   */
  async check(
    tx: Prisma.TransactionClient,
    doc: PromotionUsageDoc,
    applied: PromotionApplied[],
    opts: PromotionCheckOptions = {},
  ): Promise<PromotionIssue[]> {
    const ids = [...new Set(applied.map((a) => a.schemeId))].filter(Boolean).sort();
    if (ids.length === 0) {
      return [];
    }
    if (opts.lock) {
      await tx.$queryRaw`
        SELECT prm_id FROM sales.promotion_scheme
         WHERE prm_id = ANY(${ids}::uuid[])
           AND (prm_max_uses_total > 0 OR prm_max_uses_per_cust > 0 OR prm_budget_amount > 0)
         ORDER BY prm_id
           FOR NO KEY UPDATE`;
    }

    const rows = await tx.$queryRaw<SchemeCheckRow[]>`
      SELECT s.prm_id, s.prm_name, s.prm_branch_id, s.prm_status, s.prm_is_active, s.prm_is_deleted,
             s.prm_bill_type, s.prm_branch_scope, s.prm_cust_scope, s.prm_valid_weekdays,
             to_char(s.prm_start_date, 'YYYY-MM-DD')                  AS start_date,
             to_char(s.prm_end_date, 'YYYY-MM-DD')                    AS end_date,
             to_char(s.prm_valid_from_time, 'HH24:MI:SS')             AS from_time,
             to_char(s.prm_valid_to_time, 'HH24:MI:SS')               AS to_time,
             to_char(now() AT TIME ZONE 'Asia/Kolkata', 'HH24:MI:SS') AS now_time,
             s.prm_max_uses_total, s.prm_max_uses_per_cust, s.prm_budget_amount,
             s.prm_coupon_batch_id,
             b.prb_is_exclude                                         AS branch_exclude,
             p.prp_is_exclude                                         AS party_exclude,
             COALESCE(u.uses, 0)      AS uses,
             COALESCE(u.cust_uses, 0) AS cust_uses,
             COALESCE(u.given, 0)     AS given
        FROM sales.promotion_scheme s
        -- LEFT: an offer for every branch / customer has no row, nor has one never used.
        LEFT JOIN LATERAL (
               SELECT x.prb_is_exclude
                 FROM sales.promotion_scheme_branch x
                WHERE x.prb_prm_id = s.prm_id AND x.prb_branch_id = ${doc.branchId ?? null}::uuid
                  AND x.prb_is_active AND NOT x.prb_is_deleted
                ORDER BY x.prb_is_exclude DESC LIMIT 1) b ON true
        LEFT JOIN sales.customers c ON c.cus_id = ${doc.custId ?? null}::uuid
        LEFT JOIN sales.area_master ar ON ar.arm_id = c.cus_area_id
        LEFT JOIN LATERAL (
               SELECT x.prp_is_exclude
                 FROM sales.promotion_scheme_party x
                WHERE x.prp_prm_id = s.prm_id AND x.prp_is_active AND NOT x.prp_is_deleted
                  AND (   (x.prp_kind = 'CUSTOMER'       AND x.prp_scope_id = c.cus_id)
                       OR (x.prp_kind = 'CUSTOMER_GROUP' AND x.prp_scope_id = c.cus_group_id)
                       OR (x.prp_kind = 'AREA'           AND x.prp_scope_id = c.cus_area_id)
                       OR (x.prp_kind = 'CITY'           AND x.prp_scope_id = ar.arm_city_id))
                ORDER BY x.prp_match_priority DESC, x.prp_is_exclude DESC LIMIT 1) p ON true
        LEFT JOIN LATERAL (
               -- A cancelled bill has both rows, so it counts as no use and no money.
               SELECT SUM(CASE WHEN x.pru_is_reversal THEN -1 ELSE 1 END)::int AS uses,
                      SUM(CASE WHEN x.pru_is_reversal THEN -1 ELSE 1 END)
                        FILTER (WHERE x.pru_cust_id = ${doc.custId ?? null}::uuid)::int AS cust_uses,
                      SUM(x.pru_benefit_amt) AS given
                 FROM sales.promotion_usage x
                WHERE x.pru_prm_id = s.prm_id AND NOT x.pru_is_deleted
                  AND x.pru_src_doc_id <> ${doc.docId}::uuid) u ON true
       WHERE s.prm_id = ANY(${ids}::uuid[])
         AND s.prm_comp_id = ${doc.companyId}::uuid`;
    const by = new Map(rows.map((r) => [r.prm_id, r]));

    const issues: PromotionIssue[] = [];
    for (const schemeId of ids) {
      const now = applied.find((a) => a.schemeId === schemeId)!;
      const had = opts.prior?.applied.find((a) => a.schemeId === schemeId);
      const issue = judge(by.get(schemeId), doc, now, had, {
        sameCustomer: !!opts.prior && (opts.prior.custId ?? null) === (doc.custId ?? null),
        isWalkIn: opts.isWalkIn ?? false,
      });
      if (issue) {
        issues.push({ ...issue, schemeId, name: by.get(schemeId)?.prm_name ?? 'This offer' });
      }
    }
    return issues;
  }
}

interface SchemeCheckRow {
  prm_id: string;
  prm_name: string;
  prm_branch_id: string | null;
  prm_status: string;
  prm_is_active: boolean;
  prm_is_deleted: boolean;
  prm_bill_type: string | null;
  prm_branch_scope: string;
  prm_cust_scope: string;
  prm_valid_weekdays: string | null;
  start_date: string | null;
  end_date: string | null;
  from_time: string | null;
  to_time: string | null;
  now_time: string;
  prm_max_uses_total: number;
  prm_max_uses_per_cust: number;
  prm_budget_amount: Prisma.Decimal;
  prm_coupon_batch_id: string | null;
  branch_exclude: boolean | null;
  party_exclude: boolean | null;
  uses: number;
  cust_uses: number;
  given: Prisma.Decimal;
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function judge(
  s: SchemeCheckRow | undefined,
  doc: PromotionUsageDoc,
  now: PromotionApplied,
  had: PromotionApplied | undefined,
  who: { sameCustomer: boolean; isWalkIn: boolean },
): Pick<PromotionIssue, 'code' | 'reason'> | null {
  const notLive = (reason: string) => ({ code: SALES_ERROR_CODES.PROMO_NOT_LIVE, reason });
  const limit = (reason: string) => ({ code: SALES_ERROR_CODES.PROMO_LIMIT, reason });
  if (!s) {
    return notLive('is not an offer of this company');
  }
  // The offer behind a coupon. The bill leaves out those of its own coupons before it asks.
  if (s.prm_coupon_batch_id) {
    return { code: SALES_ERROR_CODES.COUPON_NOT_OFFER, reason: 'works only with its coupon number' };
  }

  if (!had) {
    if (s.prm_is_deleted || !s.prm_is_active || s.prm_status !== 'APPROVED') {
      return notLive('is stopped');
    }
    if (s.start_date && doc.docDate < s.start_date) {
      return notLive('has not started');
    }
    if (s.end_date && doc.docDate > s.end_date) {
      return notLive('has ended');
    }
    const day = WEEKDAYS[new Date(`${doc.docDate}T00:00:00Z`).getUTCDay()];
    const days = (s.prm_valid_weekdays ?? '').toUpperCase().split(',').map((d) => d.trim()).filter(Boolean);
    if (days.length > 0 && !days.includes(day)) {
      return notLive('is not on today');
    }
    if (s.from_time && s.to_time && !inWindow(s.now_time, s.from_time, s.to_time)) {
      return notLive('is not on at this time');
    }
  }
  if (!had || !who.sameCustomer) {
    if (s.prm_bill_type && s.prm_bill_type !== 'ALL' && s.prm_bill_type !== doc.billType) {
      return notLive('is not for this bill type');
    }
    const wrongOwner = !!s.prm_branch_id && !!doc.branchId && s.prm_branch_id !== doc.branchId;
    if (wrongOwner || (s.prm_branch_scope === 'LIST' && s.branch_exclude !== false)) {
      return notLive('is not for this branch');
    }
    if (s.prm_cust_scope === 'LIST' && s.party_exclude !== false) {
      return notLive('is not for this customer');
    }
    // The walk-in customer is everybody: "once per customer" cannot be counted for it.
    if (!who.isWalkIn && s.prm_max_uses_per_cust > 0 && s.cust_uses >= s.prm_max_uses_per_cust) {
      return limit('is already used by this customer');
    }
  }
  if (!had && s.prm_max_uses_total > 0 && s.uses >= s.prm_max_uses_total) {
    return limit('has reached its number of uses');
  }
  const budget = Number(s.prm_budget_amount);
  const larger = now.benefitAmt > (had?.benefitAmt ?? 0) + 0.001;
  if (budget > 0 && larger && Number(s.given) + now.benefitAmt > budget + 0.001) {
    return limit('has no budget left for this bill');
  }
  return null;
}

/** A window that ends before it starts runs over midnight (22:00 to 04:00), as on the screen. */
function inWindow(at: string, from: string, to: string): boolean {
  return from <= to ? at >= from && at <= to : at >= from || at <= to;
}

function money(value: number, decimals = 2): string {
  const f = Math.pow(10, decimals);
  return (Math.round(value * f) / f).toFixed(decimals);
}
