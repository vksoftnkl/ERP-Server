import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { DEFAULT_AUDIT_ACTOR } from 'src/common/utils/module-service.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { isOfflineSite } from '../../../config/offline-site';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { businessTodayFor } from '../../txn-date/business-day';
import { accYearOf } from '../posting/sales-doc.utils';
import { resolveActorUuid } from '../promotion-scheme/utils/promotion-scheme.utils';
import {
  type BillBefore,
  GIVE_NOTES,
  GiveNote,
  GivenNumber,
  GiveTerms,
  amountPaid,
  couponsDue,
  isGiveDay,
  mayTakeBack,
  numbersToMake,
  onBillCancelled,
  onBillReturned,
  settlePlan,
} from './coupon-give.rule';
import { CouponService } from './coupon.service';
import { CouponErrorCode } from './types/coupon-error-codes';
import { workingDays } from './utils/coupon.utils';

type Tx = Prisma.TransactionClient;

export interface GivingBillKeys {
  billId: string;
  companyId: string;
  branchId: string;
  accYear: string;
}

/** What is known of a bill before its transaction starts. */
export interface GivingLook extends Omit<GivingBillKeys, 'billId'> {
  /** Null before the first save. */
  billId: string | null;
  /** The date this save sends; null = the bill's own, or today for a new one. */
  billDate: string | null;
}

export interface GivingBill extends GivingBillKeys {
  billRefno: string | null;
  /** 'YYYY-MM-DD'. This day must be inside Given from / up to, whenever the bill is posted or amended. */
  billDate: string;
  /** Null on a first post. */
  before: BillBefore | null;
  custId: string | null;
  /** The company's default (cash) customer: nobody to give a coupon to. */
  isWalkIn: boolean;
  billAmt: Prisma.Decimal;
  tcsAmt: Prisma.Decimal;
}

/** One entry of `couponsGiven[]` (plan 2.2). */
export interface CouponGiven {
  lcpId: string;
  lcpCode: string;
  lcbName: string;
  gives: string;
  validFrom: string;
  validUpto: string;
}

export interface CouponGiveResult {
  given: CouponGiven[];
  notes: GiveNote[];
}

interface GiveCoupon extends GiveTerms {
  lcbId: string;
  lcbName: string;
  giveFrom: string | null;
  giveUpto: string | null;
  validFrom: string;
  validUpto: string;
  validityDays: number;
  startsAfter: number;
  /** Given by the bill, active, and works at this branch. */
  open: boolean;
  custFits: boolean;
  custKnown: boolean;
}

/**
 * Is the bill `g` fully back, for the coupons it gave? Free lines and items that cannot be returned are not counted; a
 * bill with no other line goes by its return status. That status itself also counts them (owner, 26-12-2026).
 */
const ALL_BACK = Prisma.sql`(
      SELECT COALESCE(bool_and(li.sbi_return_qty >= li.sbi_bill_qty)
                        FILTER (WHERE NOT li.sbi_is_free AND im.item_allow_sales_return),
                      g.sb_return_status = 'FULL', false)
        FROM sales.sale_bill_item li
        JOIN inventory.item_master im ON im.item_id = li.sbi_item_id
       WHERE li.sbi_bill_id = g.sb_id AND li.sbi_acc_year = g.sb_acc_year AND li.sbi_is_deleted = false)`;

/**
 * The bill gives coupons (plan step 5). The bill calls:
 *   prepare      before its transaction starts: a false answer = no other call is needed;
 *   lockCustomer right after its header lock, before any coupon or stock lock;
 *   givenIds     when it locks the coupon numbers it uses, to lock these with them;
 *   lockGiven    in a sales return, which uses no coupon: only the numbers its bill gave;
 *   settle       at the end of a post, for an amend too;
 *   cancel       in a cancel or void;
 *   dropFreed    when a bill gives back coupons it used (cancel, void, amend), after its uses are written;
 *   returned     when a sales return is posted.
 * Everything a bill gave is found by lcp_src_doc_id, so no call gives the same coupon twice.
 */
@Injectable()
export class CouponGiveService {
  private readonly logger = new Logger(CouponGiveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly coupons: CouponService,
    private readonly auditLog: AuditLogService,
    private readonly ctx: RequestContextService,
    private readonly config: ConfigService,
  ) {}

  // ─── before the bill's transaction ──────────────────────────────────────────

  /**
   * The one look of a bill in a company that gives no coupons: does this bill give, or did it give before? True also
   * makes the numbers that are running out, unless `mayPost` says this user cannot save the bill anyway. A bill of the
   * phone never asks.
   */
  async prepare(bill: GivingLook, mayPost: () => Promise<boolean>): Promise<boolean> {
    const [row] = await this.prisma.$queryRaw<
      { runs: boolean; gave: boolean; billDate: string | null }[]
    >`
      SELECT EXISTS (SELECT 1 FROM sales.loyalty_coupon_batch
                      WHERE lcb_comp_id = ${bill.companyId}::uuid
                        AND lcb_give_by = 'BILL' AND lcb_value_type = 'SCHEME'
                        AND lcb_is_active AND NOT lcb_is_deleted) AS runs,
             EXISTS (SELECT 1 FROM sales.loyalty_coupon
                      WHERE lcp_src_doc_type = 'SALE_BILL' AND lcp_src_doc_id = ${bill.billId}::uuid
                        AND lcp_comp_id = ${bill.companyId}::uuid AND lcp_is_deleted = false) AS gave,
             (SELECT to_char(sb_bill_date, 'YYYY-MM-DD') FROM sales.sale_bill
               WHERE sb_id = ${bill.billId}::uuid AND sb_acc_year = ${bill.accYear}::char(9)) AS "billDate"`;
    if (row.runs && (await mayPost())) {
      await this.topUp({ ...bill, billDate: bill.billDate?.slice(0, 10) ?? row.billDate });
    }
    return row.runs || row.gave;
  }

  /**
   * Makes the next numbers of every coupon that is running out, each in its own transaction (makeNumbers), so the bill
   * never holds the coupon row for giving. Never throws: a bill is not stopped by it.
   */
  async topUp(bill: Pick<GivingLook, 'companyId' | 'branchId' | 'billDate'>): Promise<void> {
    if (isOfflineSite(this.config)) return;
    try {
      const coupons = (await this.couponsFor(this.prisma, { ...bill, custId: null }, [])).filter(
        (c) => c.open,
      );
      if (coupons.length === 0) return;
      const today = await businessTodayFor(this.prisma, bill);
      for (const c of coupons) {
        if (!isGiveDay(bill.billDate ?? today, c.giveFrom, c.giveUpto) || !workDaysOf(c, today)) continue;
        try {
          await this.topUpOne(c, bill);
        } catch (error: unknown) {
          // The coupons after this one still get theirs.
          this.logger.error(`Numbers of coupon ${c.lcbName} could not be made`, stackOf(error));
        }
      }
    } catch (error: unknown) {
      this.logger.error('Coupon numbers could not be made before a bill', stackOf(error));
    }
  }

  private async topUpOne(
    c: GiveCoupon,
    bill: Pick<GivingBillKeys, 'companyId' | 'branchId'>,
  ): Promise<void> {
    for (let round = 0; round < 3; round += 1) {
      const { free, next_no: from } = await this.freeNumbers(c, bill);
      const count = numbersToMake(free, c.maxPerBill);
      if (count === 0) return;
      try {
        // makeNumbers works in the company and branch of the request; here those of the bill, which may be others.
        await this.ctx.run(
          {
            ipAddress: this.ctx.getIpAddress(),
            userId: this.ctx.getUserId(),
            userType: this.ctx.getUserType(),
            companyId: bill.companyId,
            branchId: bill.branchId,
            deviceId: this.ctx.getDeviceId(),
            homeCompanyId: this.ctx.getHomeCompanyId(),
          },
          () =>
            this.coupons.makeNumbers({ lcb_id: c.lcbId, from_no: from, to_no: from + count - 1 }),
        );
        return;
      } catch (error: unknown) {
        // Another counter made them while this one waited for the coupon: count again.
        if (!isNumbersExist(error)) throw error;
      }
    }
  }

  private async freeNumbers(
    c: GiveCoupon,
    bill: Pick<GivingBillKeys, 'companyId' | 'branchId'>,
  ): Promise<{ free: number; next_no: number }> {
    // next_no is after the highest of ANY branch: makeNumbers refuses a number another branch holds.
    const [row] = await this.prisma.$queryRaw<{ free: number; next_no: number }[]>`
      SELECT count(*) FILTER (WHERE lcp_status = 'MADE' AND lcp_is_active
                                AND (lcp_branch_id IS NULL OR lcp_branch_id = ${bill.branchId}::uuid))::int AS free,
             COALESCE(max(lcp_serial_no), 1000)::int + 1 AS next_no
        FROM sales.loyalty_coupon
       WHERE lcp_lcb_id = ${c.lcbId}::uuid
         AND lcp_comp_id = ${bill.companyId}::uuid
         AND lcp_is_deleted = false`;
    return row;
  }

  // ─── locks the bill takes early ─────────────────────────────────────────────

  /**
   * Two counters billing one customer go one after the other, so "most per customer" counts both. Taken only when such
   * a coupon runs. `custId` is the customer the bill will have (the new one in an amend).
   */
  async lockCustomer(
    tx: Tx,
    bill: Pick<GivingBill, 'companyId' | 'custId' | 'isWalkIn'>,
  ): Promise<void> {
    if (!bill.custId || bill.isWalkIn) return;
    const [row] = await tx.$queryRaw<{ needed: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM sales.loyalty_coupon_batch
                      WHERE lcb_comp_id = ${bill.companyId}::uuid
                        AND lcb_give_by = 'BILL' AND lcb_give_max_per_cust > 0
                        AND lcb_is_active AND NOT lcb_is_deleted) AS needed`;
    if (row.needed) await this.takeCustomerLock(tx, bill.companyId, bill.custId);
  }

  /** The numbers this bill gave. A cancel, an amend and a return lock them together with the numbers the bill used. */
  async givenIds(tx: Tx, bill: GivingBillKeys): Promise<string[]> {
    return (await this.numbersOf(tx, bill, false)).map((n) => n.lcpId);
  }

  /** Locks what this bill gave. False when it gave nothing, and then nothing is locked. */
  async lockGiven(tx: Tx, bill: Omit<GivingBillKeys, 'branchId'>): Promise<boolean> {
    return (await this.numbersOf(tx, bill, true)).length > 0;
  }

  // ─── post and amend ─────────────────────────────────────────────────────────

  /**
   * Brings the bill to the coupons it earns now: gives the missing ones, cancels an unused surplus. Behind a savepoint:
   * when it fails the bill is saved all the same, and a note says so.
   */
  async settle(tx: Tx, bill: GivingBill): Promise<CouponGiveResult> {
    await tx.$executeRaw`SAVEPOINT coupon_give`;
    try {
      const result = await this.settleNow(tx, bill);
      await tx.$executeRaw`RELEASE SAVEPOINT coupon_give`;
      return result;
    } catch (error: unknown) {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT coupon_give`;
      this.logger.error(`Coupons of bill ${bill.billId} could not be given`, stackOf(error));
      return { given: [], notes: [GIVE_NOTES.failed()] };
    }
  }

  private async settleNow(tx: Tx, bill: GivingBill): Promise<CouponGiveResult> {
    const held = await this.numbersOf(tx, bill, true);
    const heldOf = [...new Set(held.map((n) => n.lcbId))];
    const asked = bill.isWalkIn ? null : bill.custId;
    const coupons = await this.couponsFor(tx, { ...bill, custId: asked }, heldOf);
    if (coupons.length === 0) return { given: [], notes: [] };

    const custId = coupons[0].custKnown ? asked : null;
    const offline = isOfflineSite(this.config);
    const today = await businessTodayFor(tx, bill);
    const amount = amountPaid(bill.billAmt, bill.tcsAmt);
    const custHas = await this.customerHas(tx, bill, custId, coupons);
    const takeBack = mayTakeBack(bill.before, { custId: bill.custId, paid: amount });
    const notes = new Map<string, GiveNote>();
    const cancelled: string[] = [];
    let short = 0;

    for (const c of coupons) {
      const days = workDaysOf(c, today);
      const due = couponsDue(amount, c, custHas.get(c.lcbId) ?? 0);
      const plan = settlePlan(
        custId ? due : 0,
        held.filter((n) => n.lcbId === c.lcbId),
        custId,
        takeBack,
      );
      await this.cancelNumbers(
        tx,
        bill,
        plan.cancel,
        today,
        `Bill ${bill.billRefno ?? ''} changed`,
      );
      cancelled.push(...plan.cancel.map((n) => n.lcpCode));

      if (!c.open || !c.custFits || due === 0) continue;
      if (!isGiveDay(bill.billDate, c.giveFrom, c.giveUpto)) continue;
      if (!custId) {
        if (days) notes.set('customer', GIVE_NOTES.customerNeeded());
      } else if (plan.add === 0) {
        continue;
      } else if (offline) {
        notes.set('offline', GIVE_NOTES.offline());
      } else if (!days) {
        // Too late now, though it was due on the day of the bill. A coupon that had ended by then says nothing.
        if (workDaysOf(c, bill.billDate)) notes.set(`days ${c.lcbId}`, GIVE_NOTES.noDays(c.lcbName));
      } else {
        short += plan.add - (await this.give(tx, bill, c, custId, plan.add, today, days));
      }
    }
    if (cancelled.length > 0) notes.set('cancelled', GIVE_NOTES.givenCancelled(cancelled));
    if (short > 0) notes.set('short', GIVE_NOTES.noNumbers(short));
    return { given: await this.ofBill(tx, bill), notes: [...notes.values()] };
  }

  /** Takes free numbers, lowest first, passing over the ones another counter is taking. Returns how many it got. */
  private async give(
    tx: Tx,
    bill: GivingBill,
    c: GiveCoupon,
    custId: string,
    count: number,
    today: string,
    days: { from: string; upto: string },
  ): Promise<number> {
    const rows = await tx.$queryRaw<{ lcp_code: string }[]>`
      WITH pick AS (
        SELECT lcp_id
          FROM sales.loyalty_coupon
         WHERE lcp_lcb_id = ${c.lcbId}::uuid
           AND lcp_comp_id = ${bill.companyId}::uuid
           AND (lcp_branch_id IS NULL OR lcp_branch_id = ${bill.branchId}::uuid)
           AND lcp_status = 'MADE' AND lcp_is_active AND lcp_is_deleted = false
         ORDER BY lcp_serial_no, lcp_id
         LIMIT ${count}::int
           FOR UPDATE SKIP LOCKED)
      UPDATE sales.loyalty_coupon n
         SET lcp_status        = 'ISSUED',
             lcp_cust_id       = ${custId}::uuid,
             lcp_given_on      = ${today}::date,
             lcp_given_by      = ${this.actor()},
             lcp_issued_on     = ${today}::date,
             lcp_acc_year      = ${accYearOf(today)}::char(9),
             lcp_valid_from    = ${days.from}::date,
             lcp_valid_upto    = ${days.upto}::date,
             lcp_src_module    = 'SALES',
             lcp_src_doc_type  = 'SALE_BILL',
             lcp_src_doc_id    = ${bill.billId}::uuid,
             lcp_src_acc_year  = ${bill.accYear}::char(9),
             lcp_src_doc_refno = ${bill.billRefno},
             lcp_modified_on   = now(),
             lcp_modified_by   = ${this.actor()}
        FROM pick
       WHERE n.lcp_id = pick.lcp_id
      RETURNING n.lcp_code`;
    await this.history(
      tx,
      c,
      rows.map((r) => r.lcp_code),
      'MADE',
      'ISSUED',
      `Coupons given by bill ${bill.billRefno ?? bill.billId} to ${custId}`,
    );
    return rows.length;
  }

  // ─── cancel, void and return ────────────────────────────────────────────────

  /** The bill is cancelled or voided. One note for each coupon that is used already and stays. */
  async cancel(
    tx: Tx,
    bill: GivingBillKeys,
    reason: string,
  ): Promise<{ cancelled: number; notes: GiveNote[] }> {
    const { cancel, used } = onBillCancelled(await this.numbersOf(tx, bill, true));
    await this.takeBack(tx, bill, cancel, `Bill cancelled: ${reason}`);
    return { cancelled: cancel.length, notes: await this.usedNotes(tx, bill, used) };
  }

  /** A sales return of this bill is posted, and its lines say how much is back (sbi_return_qty). */
  async returned(tx: Tx, bill: GivingBillKeys): Promise<number> {
    const given = await this.numbersOf(tx, bill, true);
    if (given.length === 0) return 0;
    const [row] = await tx.$queryRaw<{ is_full: boolean }[]>`
      SELECT ${ALL_BACK} AS is_full FROM sales.sale_bill g
       WHERE g.sb_id = ${bill.billId}::uuid AND g.sb_acc_year = ${bill.accYear}::char(9)
         AND g.sb_company_id = ${bill.companyId}::uuid`;
    const cancel = onBillReturned(given, row?.is_full === true);
    await this.takeBack(tx, bill, cancel, 'Bill returned');
    return cancel.length;
  }

  /**
   * The bill gave back coupons it had used. One that came from a bill which is cancelled or fully returned since is
   * cancelled, not free again: the purchase that earned it is gone. The caller holds the numbers (CouponUseService.lock)
   * and the giving bill is only read. That is enough: its cancel or return locks the same numbers first, so whoever
   * comes second sees what the first one saved.
   */
  async dropFreed(tx: Tx, bill: GivingBillKeys, lcpIds: string[]): Promise<number> {
    if (lcpIds.length === 0) return 0;
    const gone = await tx.$queryRaw<GivenNumber[]>`
      SELECT n.lcp_id AS "lcpId", n.lcp_code AS "lcpCode", n.lcp_lcb_id AS "lcbId", b.lcb_name AS "lcbName",
             n.lcp_cust_id AS "custId", n.lcp_serial_no AS "serialNo", n.lcp_status AS status,
             to_char(n.lcp_issued_on, 'YYYY-MM-DD') AS "givenOn"
        FROM sales.loyalty_coupon n
        JOIN sales.loyalty_coupon_batch b ON b.lcb_id = n.lcp_lcb_id
        JOIN sales.sale_bill g ON g.sb_id = n.lcp_src_doc_id AND g.sb_acc_year = n.lcp_src_acc_year
                              AND g.sb_company_id = n.lcp_comp_id
       WHERE n.lcp_id = ANY(${lcpIds}::uuid[])
         AND n.lcp_comp_id = ${bill.companyId}::uuid
         AND n.lcp_src_doc_type = 'SALE_BILL'
         AND n.lcp_status = 'ISSUED'
         AND n.lcp_is_deleted = false
         AND (g.sb_status = 'CANCELLED' OR ${ALL_BACK})
       ORDER BY n.lcp_id`;
    await this.takeBack(tx, bill, gone, 'The bill that gave it is cancelled or returned');
    return gone.length;
  }

  private async takeBack(
    tx: Tx,
    bill: GivingBillKeys,
    numbers: GivenNumber[],
    reason: string,
  ): Promise<void> {
    if (numbers.length === 0) return;
    await this.cancelNumbers(tx, bill, numbers, await businessTodayFor(tx, bill), reason);
  }

  private async cancelNumbers(
    tx: Tx,
    bill: GivingBillKeys,
    numbers: GivenNumber[],
    today: string,
    reason: string,
  ): Promise<void> {
    if (numbers.length === 0) return;
    // numbersOf locked these rows, so ISSUED still holds; the status stays in the WHERE all the same.
    await tx.$executeRaw`
      UPDATE sales.loyalty_coupon
         SET lcp_status        = 'CANCELLED',
             lcp_cancelled_on  = ${today}::date,
             lcp_cancelled_by  = ${resolveActorUuid(this.ctx.getUserId())}::uuid,
             lcp_cancel_reason = ${reason.slice(0, 250)},
             lcp_modified_on   = now(),
             lcp_modified_by   = ${this.actor()}
       WHERE lcp_id = ANY(${numbers.map((n) => n.lcpId)}::uuid[])
         AND lcp_comp_id = ${bill.companyId}::uuid
         AND lcp_status = 'ISSUED'`;
    for (const lcbId of new Set(numbers.map((n) => n.lcbId))) {
      const same = numbers.filter((n) => n.lcbId === lcbId);
      await this.history(
        tx,
        same[0],
        same.map((n) => n.lcpCode),
        'ISSUED',
        'CANCELLED',
        `Coupons cancelled: ${reason}`,
      );
    }
  }

  private async usedNotes(tx: Tx, bill: GivingBillKeys, used: GivenNumber[]): Promise<GiveNote[]> {
    if (used.length === 0) return [];
    const rows = await tx.$queryRaw<{ lcp_id: string; used_bill: string | null }[]>`
      SELECT DISTINCT ON (t.lct_lcp_id) t.lct_lcp_id AS lcp_id, t.lct_src_doc_refno AS used_bill
        FROM sales.loyalty_coupon_txn t
       WHERE t.lct_lcp_id = ANY(${used.map((n) => n.lcpId)}::uuid[])
         AND t.lct_comp_id = ${bill.companyId}::uuid
         AND t.lct_acc_year >= ${bill.accYear}::char(9) -- used in the year it was given, or later
         AND t.lct_txn_type = 'DISCOUNT' AND t.lct_amount > 0 AND t.lct_is_deleted = false
       ORDER BY t.lct_lcp_id, t.lct_created_on DESC, t.lct_row_no DESC`;
    return used.map((n) =>
      GIVE_NOTES.givenUsed(n.lcpCode, rows.find((r) => r.lcp_id === n.lcpId)?.used_bill ?? ''),
    );
  }

  // ─── reading ────────────────────────────────────────────────────────────────

  /** `couponsGiven[]` of a bill, for the save's answer, /bills/get and the print. Cancelled ones are left out. */
  async ofBill(client: Tx | PrismaService, bill: GivingBillKeys): Promise<CouponGiven[]> {
    return client.$queryRaw<CouponGiven[]>`
      SELECT n.lcp_id AS "lcpId", n.lcp_code AS "lcpCode", b.lcb_name AS "lcbName",
             COALESCE(g.gives, '') AS gives,
             to_char(n.lcp_valid_from, 'YYYY-MM-DD') AS "validFrom",
             to_char(n.lcp_valid_upto, 'YYYY-MM-DD') AS "validUpto"
        FROM sales.loyalty_coupon n
        JOIN sales.loyalty_coupon_batch b ON b.lcb_id = n.lcp_lcb_id
        JOIN sales.promotion_scheme p ON p.prm_coupon_batch_id = b.lcb_id AND p.prm_is_deleted = false
       CROSS JOIN LATERAL (
             -- the words of the coupon window (offerText)
             SELECT string_agg(CASE x.prs_benefit
                                    WHEN 'DISC_AMT'  THEN '₹' || replace(to_char(x.prs_disc_amt, 'FM9999999990.00'), '.00', '') || ' off'
                                    WHEN 'DISC_PERC' THEN trim_scale(x.prs_disc_perc)::text || '% off'
                                    WHEN 'FREE_ITEM' THEN 'Free item'
                                    ELSE '₹' || replace(to_char(x.prs_fixed_price, 'FM9999999990.00'), '.00', '') || ' each' END,
                               ', ' ORDER BY x.prs_exceeds) AS gives
               FROM sales.promotion_scheme_slab x
              WHERE x.prs_prm_id = p.prm_id AND x.prs_is_deleted = false) g
       WHERE n.lcp_src_doc_type = 'SALE_BILL'
         AND n.lcp_src_doc_id = ${bill.billId}::uuid
         AND n.lcp_src_acc_year = ${bill.accYear}::char(9)
         AND n.lcp_comp_id = ${bill.companyId}::uuid
         AND n.lcp_status <> 'CANCELLED'
         AND n.lcp_is_deleted = false
       ORDER BY b.lcb_name, n.lcp_serial_no, n.lcp_id`;
  }

  /** What the bill gave and still counts, in one fixed order so two saves never wait for each other in a ring. */
  private async numbersOf(
    tx: Tx,
    bill: Omit<GivingBillKeys, 'branchId'>,
    lock: boolean,
  ): Promise<GivenNumber[]> {
    return tx.$queryRaw<GivenNumber[]>`
      SELECT n.lcp_id AS "lcpId", n.lcp_code AS "lcpCode", n.lcp_lcb_id AS "lcbId", b.lcb_name AS "lcbName",
             n.lcp_cust_id AS "custId", n.lcp_serial_no AS "serialNo", n.lcp_status AS status,
             to_char(n.lcp_issued_on, 'YYYY-MM-DD') AS "givenOn"
        FROM sales.loyalty_coupon n
        JOIN sales.loyalty_coupon_batch b ON b.lcb_id = n.lcp_lcb_id
       WHERE n.lcp_src_doc_type = 'SALE_BILL'
         AND n.lcp_src_doc_id = ${bill.billId}::uuid
         AND n.lcp_src_acc_year = ${bill.accYear}::char(9)
         AND n.lcp_comp_id = ${bill.companyId}::uuid
         AND n.lcp_status <> 'CANCELLED'
         AND n.lcp_is_deleted = false
       ORDER BY n.lcp_id
       ${lock ? Prisma.sql`FOR UPDATE OF n` : Prisma.empty}`;
  }

  /**
   * The coupons bills give now, plus `heldIds` whatever their state, so an amend can still take a surplus back.
   * Branch and customer lists are read as promotion-usage.service.ts reads them for an offer.
   */
  private async couponsFor(
    client: Tx | PrismaService,
    at: { companyId: string; branchId: string; custId: string | null },
    heldIds: string[],
  ): Promise<GiveCoupon[]> {
    return client.$queryRaw<GiveCoupon[]>`
      SELECT c.lcb_id AS "lcbId", c.lcb_name AS "lcbName",
             c.lcb_give_every AS every, c.lcb_give_bill_above AS "billAbove",
             c.lcb_give_max_per_bill AS "maxPerBill", c.lcb_give_max_per_cust AS "maxPerCust",
             to_char(c.lcb_give_from, 'YYYY-MM-DD') AS "giveFrom",
             to_char(c.lcb_give_upto, 'YYYY-MM-DD') AS "giveUpto",
             to_char(s.prm_start_date, 'YYYY-MM-DD') AS "validFrom",
             to_char(s.prm_end_date, 'YYYY-MM-DD') AS "validUpto",
             COALESCE(c.lcb_validity_days, 0) AS "validityDays", c.lcb_starts_after_days AS "startsAfter",
             (c.lcb_give_by = 'BILL' AND c.lcb_is_active AND s.prm_is_active AND s.prm_status = 'APPROVED'
               AND (s.prm_branch_id IS NULL OR s.prm_branch_id = ${at.branchId}::uuid)
               AND (s.prm_branch_scope <> 'LIST' OR COALESCE(NOT b.prb_is_exclude, false))) AS open,
             (s.prm_cust_scope <> 'LIST' OR COALESCE(NOT p.prp_is_exclude, false)) AS "custFits",
             (cu.cus_id IS NOT NULL) AS "custKnown"
        FROM sales.loyalty_coupon_batch c
        JOIN sales.promotion_scheme s ON s.prm_coupon_batch_id = c.lcb_id AND s.prm_is_deleted = false
        -- LEFT: a coupon for every branch / customer has no list row; a walk-in bill has no customer.
        LEFT JOIN sales.promotion_scheme_branch b
               ON b.prb_prm_id = s.prm_id AND b.prb_branch_id = ${at.branchId}::uuid
              AND b.prb_is_active AND NOT b.prb_is_deleted
        LEFT JOIN sales.customers cu
               ON cu.cus_id = ${at.custId}::uuid AND cu.cus_is_deleted = false
              AND (cu.cus_company_id = ${at.companyId}::uuid OR cu.cus_company_id IS NULL)
        LEFT JOIN sales.area_master ar ON ar.arm_id = cu.cus_area_id
        LEFT JOIN LATERAL (
               SELECT x.prp_is_exclude
                 FROM sales.promotion_scheme_party x
                WHERE x.prp_prm_id = s.prm_id AND x.prp_is_active AND NOT x.prp_is_deleted
                  AND (   (x.prp_kind = 'CUSTOMER'       AND x.prp_scope_id = cu.cus_id)
                       OR (x.prp_kind = 'CUSTOMER_GROUP' AND x.prp_scope_id = cu.cus_group_id)
                       OR (x.prp_kind = 'AREA'           AND x.prp_scope_id = cu.cus_area_id)
                       OR (x.prp_kind = 'CITY'           AND x.prp_scope_id = ar.arm_city_id))
                ORDER BY x.prp_match_priority DESC, x.prp_is_exclude DESC LIMIT 1) p ON true
       WHERE c.lcb_comp_id = ${at.companyId}::uuid
         AND c.lcb_is_deleted = false
         AND c.lcb_value_type = 'SCHEME'
         AND ((c.lcb_give_by = 'BILL' AND c.lcb_is_active) OR c.lcb_id = ANY(${heldIds}::uuid[]))
       ORDER BY c.lcb_id`;
  }

  /** Per coupon, what the customer holds from other bills or by hand. Read after the customer lock. */
  private async customerHas(
    tx: Tx,
    bill: GivingBill,
    custId: string | null,
    coupons: GiveCoupon[],
  ): Promise<Map<string, number>> {
    const limited = coupons.filter((c) => c.maxPerCust > 0).map((c) => c.lcbId);
    if (!custId || limited.length === 0) return new Map();
    await this.takeCustomerLock(tx, bill.companyId, custId);
    const rows = await tx.$queryRaw<{ lcb_id: string; has: number }[]>`
      SELECT lcp_lcb_id AS lcb_id, count(*)::int AS has
        FROM sales.loyalty_coupon
       WHERE lcp_comp_id = ${bill.companyId}::uuid
         AND lcp_cust_id = ${custId}::uuid
         AND lcp_lcb_id = ANY(${limited}::uuid[])
         AND lcp_src_doc_id IS DISTINCT FROM ${bill.billId}::uuid
         AND lcp_status NOT IN ('BLOCKED', 'CANCELLED')
         AND lcp_is_deleted = false
       GROUP BY lcp_lcb_id`;
    return new Map(rows.map((r) => [r.lcb_id, r.has]));
  }

  // ─── small things ───────────────────────────────────────────────────────────

  private async takeCustomerLock(tx: Tx, companyId: string, custId: string): Promise<void> {
    await tx.$queryRaw`
      SELECT count(pg_advisory_xact_lock(hashtextextended(${`coupon_give|${companyId}|${custId}`}::text, 0)))::int AS locked`;
  }

  private actor(): string {
    return this.ctx.getUserId() ?? DEFAULT_AUDIT_ACTOR;
  }

  /** One entry in the coupon's History: each number with its state before and after. */
  private async history(
    tx: Tx,
    c: { lcbId: string; lcbName: string },
    codes: string[],
    from: string,
    to: string,
    notes: string,
  ): Promise<void> {
    if (codes.length === 0) return;
    await this.auditLog.logEntityChange(
      {
        action: 'update',
        tableName: 'loyalty coupon batch',
        screenName: 'Coupons',
        screenType: 'master',
        pk: c.lcbId,
        displayName: c.lcbName,
        originalRecord: Object.fromEntries(codes.map((code) => [code, from])),
        modifiedRecord: Object.fromEntries(codes.map((code) => [code, to])),
        userId: this.actor(),
        notes,
      },
      tx,
    );
  }
}

/**
 * The days a coupon given today works; null when none is left. Always counted from the day it is really given, also for
 * a bill of an earlier date: it never starts before that day, and the customer gets all his days up to the coupon's last.
 */
function workDaysOf(c: GiveCoupon, today: string): { from: string; upto: string } | null {
  return workingDays(today, {
    from: c.validFrom,
    upto: c.validUpto,
    days: c.validityDays,
    startsAfter: c.startsAfter,
  });
}

function isNumbersExist(error: unknown): boolean {
  if (!(error instanceof HttpException)) return false;
  const body = error.getResponse() as { errors?: Array<{ code?: string }> };
  return body.errors?.some((e) => e.code === CouponErrorCode.NUMBERS_EXIST) ?? false;
}

function stackOf(error: unknown): string {
  return error instanceof Error ? (error.stack ?? error.message) : String(error);
}
