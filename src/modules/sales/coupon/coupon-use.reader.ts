import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { resolveSaleLinePrice } from '../../Inventory/items-price-master/sale-line-price';
import {
  type SchemeBranchDbRow,
  type SchemeDbRow,
  type SchemeItemDbRow,
  type SchemePartyDbRow,
  type SchemeSlabDbRow,
  schemesOf,
} from '../../reports/price-list/price-list.build';
import {
  schemeBranchesSql,
  schemeItemsSql,
  schemePartiesSql,
  schemeSlabsSql,
} from '../../reports/price-list/price-list.sql';
import type { PromoScheme } from '../../reports/price-list/price-list.schemes';
import { accYearOf } from '../posting/sales-doc.utils';
import {
  COUPON_USE,
  type CouponBill,
  type CouponFreeItem,
  type CouponKind,
  type CouponNumber,
  codeCandidates,
  typedCode,
} from './coupon-use.rule';

type Decimal = Prisma.Decimal;
/** The bill's transaction, or PrismaService for a read outside one. */
export type CouponClient = Prisma.TransactionClient;

export interface CouponBillKeys {
  companyId: string;
  branchId: string;
  accYear: string;
  /** Null before the first save. */
  billId: string | null;
}

/** Who and when the coupons are read for. */
export interface CouponReadAt extends CouponBillKeys {
  custId: string | null;
  day: string;
  /** For the selling value of a free item. */
  priceLevel: number;
}

/** What a typed number was found to be. */
export type FoundCode = { typed: string; lcpId: string | null; many: boolean };

/** A use still standing: written, and not taken back. */
export interface CouponUseRow {
  lctId: string;
  accYear: string;
  /** lct_txn_date, 'YYYY-MM-DD' */
  day: string;
  lcpId: string;
  lcbId: string;
  lcpCode: string;
  lcbName: string;
  /** lcb_paid_by */
  paidBy: string;
  custId: string | null;
  amount: Decimal;
  percent: Decimal;
  billAmt: Decimal;
}

interface NumberRow {
  lcpId: string;
  code: string;
  status: string;
  custId: string | null;
  custName: string | null;
  givenOn: string | null;
  validFrom: string | null;
  validUpto: string | null;
  lastUsedOn: string | null;
  givenHere: boolean;
  lcbId: string;
}

interface KindRow extends SchemeDbRow {
  name: string;
  is_active: boolean;
  valid_from: string | null;
  valid_upto: string | null;
  measure_on: string;
  with_gst: boolean;
  max_perc_of_bill: Decimal;
  max_per_bill: number;
  max_per_cust: number | null;
  max_per_cust_day: number;
  max_uses: number | null;
  budget: Decimal | null;
  paid_by: string;
  below_cost: string;
  is_transferable: boolean;
  allow_typed_disc: boolean;
  first_day: string;
}

interface FreeItemRow {
  slabId: string;
  itemId: string;
  unitId: string | null;
  qty: Decimal | null;
  taxPerc: Decimal | null;
}

const D0 = new Prisma.Decimal(0);

/** Accounting years from one day to another, both included: the partitions a count must read. */
export function accYearsBetween(from: string, to: string): string[] {
  const first = Number(accYearOf(from < to ? from : to).slice(0, 4));
  const last = Number(accYearOf(to).slice(0, 4));
  return Array.from({ length: last - first + 1 }, (_, i) => `${first + i}-${first + i + 1}`);
}

/** Everything a coupon on a bill needs from the database, and the locks of its save. */
@Injectable()
export class CouponUseReader {
  /** The shop's clock, not the transaction's start: a bill may have waited for a lock. */
  async clock(client: CouponClient): Promise<string> {
    const [row] = await client.$queryRaw<{ t: string }[]>`
      SELECT to_char(clock_timestamp() AT TIME ZONE 'Asia/Kolkata', 'HH24:MI:SS') AS t`;
    return row.t;
  }

  /** Finds the coupons behind the typed numbers. A gift voucher is not a coupon and is not found. */
  async find(client: CouponClient, companyId: string, typed: string[]): Promise<FoundCode[]> {
    if (typed.length === 0) return [];
    const prefixes = await client.$queryRaw<{ prefix: string }[]>`
      SELECT DISTINCT upper(lcb_prefix) AS prefix
        FROM sales.loyalty_coupon_batch
       WHERE lcb_comp_id = ${companyId}::uuid
         AND lcb_value_type = 'SCHEME'
         AND lcb_prefix IS NOT NULL
         AND lcb_is_deleted = false`;
    const list = prefixes.map((p) => p.prefix);
    const candidates = new Map(typed.map((t) => [t, codeCandidates(t, list)]));
    const all = [...new Set([...candidates.values()].flat())];
    if (all.length === 0) return typed.map((t) => ({ typed: t, lcpId: null, many: false }));
    const rows = await client.$queryRaw<{ lcpId: string; code: string }[]>`
      SELECT n.lcp_id AS "lcpId", upper(n.lcp_code) AS code
        FROM sales.loyalty_coupon n
        JOIN sales.loyalty_coupon_batch b ON b.lcb_id = n.lcp_lcb_id
       WHERE n.lcp_comp_id = ${companyId}::uuid
         AND upper(n.lcp_code) = ANY(${all}::text[])
         AND n.lcp_is_deleted = false
         AND b.lcb_value_type = 'SCHEME'
         AND b.lcb_is_deleted = false`;
    const idOf = new Map(rows.map((r) => [r.code, r.lcpId]));
    return typed.map((t) => {
      const exact = t.includes('-') ? idOf.get(typedCode(t)) : undefined;
      if (exact) return { typed: t, lcpId: exact, many: false };
      const ids = (candidates.get(t) ?? []).flatMap((c) => idOf.get(c) ?? []);
      return { typed: t, lcpId: ids.length === 1 ? ids[0] : null, many: ids.length > 1 };
    });
  }

  /**
   * Coupons first, then their numbers, each sorted by id: every bill takes the locks in this order, so two counters
   * wait and never block each other. What is read before this call may be old; read again after it.
   */
  async lock(
    client: CouponClient,
    companyId: string,
    lcpIds: string[],
    alsoLcpIds: string[] = [],
  ): Promise<void> {
    if (lcpIds.length > 0) {
      await client.$queryRaw`
        SELECT b.lcb_id
          FROM sales.loyalty_coupon_batch b
         WHERE b.lcb_comp_id = ${companyId}::uuid
           AND b.lcb_id IN (SELECT n.lcp_lcb_id FROM sales.loyalty_coupon n WHERE n.lcp_id = ANY(${lcpIds}::uuid[]))
         ORDER BY b.lcb_id
           FOR UPDATE OF b`;
    }
    const numbers = [...new Set([...lcpIds, ...alsoLcpIds])];
    if (numbers.length === 0) return;
    await client.$queryRaw`
      SELECT n.lcp_id
        FROM sales.loyalty_coupon n
       WHERE n.lcp_comp_id = ${companyId}::uuid
         AND n.lcp_id = ANY(${numbers}::uuid[])
       ORDER BY n.lcp_id
         FOR UPDATE OF n`;
  }

  /** The coupons a posted bill uses now, in the order they were added. */
  async usesOf(client: CouponClient, bill: CouponBillKeys, day: string): Promise<CouponUseRow[]> {
    if (!bill.billId) return [];
    const years = accYearsBetween(`${bill.accYear.slice(0, 4)}-04-01`, day);
    return client.$queryRaw<CouponUseRow[]>`
      SELECT t.lct_id AS "lctId", t.lct_acc_year AS "accYear", to_char(t.lct_txn_date, 'YYYY-MM-DD') AS day,
             t.lct_lcp_id AS "lcpId", t.lct_lcb_id AS "lcbId",
             n.lcp_code AS "lcpCode", b.lcb_name AS "lcbName",
             b.lcb_paid_by AS "paidBy", t.lct_cust_id AS "custId",
             t.lct_amount AS amount, t.lct_percent_applied AS percent, t.lct_bill_amount AS "billAmt"
        FROM sales.loyalty_coupon_txn t
        JOIN sales.loyalty_coupon n ON n.lcp_id = t.lct_lcp_id
        JOIN sales.loyalty_coupon_batch b ON b.lcb_id = t.lct_lcb_id
       WHERE t.lct_comp_id = ${bill.companyId}::uuid
         AND t.lct_acc_year = ANY(${years}::text[])
         AND t.lct_src_doc_type = 'SALE_BILL'
         AND t.lct_src_doc_id = ${bill.billId}::uuid
         AND ${this.standing(years)}
       ORDER BY t.lct_created_on, t.lct_row_no, t.lct_id`;
  }

  /** The last row number of each coupon number on this bill, taken back ones too. */
  async lastRowNos(
    client: CouponClient,
    bill: CouponBillKeys,
    day: string,
  ): Promise<Map<string, number>> {
    const years = accYearsBetween(`${bill.accYear.slice(0, 4)}-04-01`, day);
    const rows = await client.$queryRaw<{ lcpId: string; last: number }[]>`
      SELECT lct_lcp_id AS "lcpId", max(lct_row_no)::int AS last
        FROM sales.loyalty_coupon_txn
       WHERE lct_comp_id = ${bill.companyId}::uuid
         AND lct_acc_year = ANY(${years}::text[])
         AND lct_src_doc_type = 'SALE_BILL'
         AND lct_src_doc_id = ${bill.billId}::uuid
         AND lct_is_deleted = false
       GROUP BY lct_lcp_id`;
    return new Map(rows.map((r) => [r.lcpId, r.last]));
  }

  /** The numbers with their coupons, uses and limits, by id. */
  async numbers(
    client: CouponClient,
    at: CouponReadAt,
    lcpIds: string[],
  ): Promise<Map<string, CouponNumber>> {
    if (lcpIds.length === 0) return new Map();
    const rows = await client.$queryRaw<NumberRow[]>`
      SELECT n.lcp_id AS "lcpId", n.lcp_code AS code, n.lcp_status AS status,
             n.lcp_cust_id AS "custId", c.cus_name AS "custName",
             to_char(n.lcp_given_on, 'YYYY-MM-DD') AS "givenOn",
             to_char(n.lcp_valid_from, 'YYYY-MM-DD') AS "validFrom",
             to_char(n.lcp_valid_upto, 'YYYY-MM-DD') AS "validUpto",
             to_char(COALESCE(n.lcp_last_used_on, n.lcp_redeemed_on), 'YYYY-MM-DD') AS "lastUsedOn",
             COALESCE(n.lcp_src_doc_type = 'SALE_BILL' AND n.lcp_src_doc_id = ${at.billId}::uuid, false) AS "givenHere",
             n.lcp_lcb_id AS "lcbId"
        FROM sales.loyalty_coupon n
        -- LEFT: a coupon may be given to nobody by name.
        LEFT JOIN sales.customers c ON c.cus_id = n.lcp_cust_id
       WHERE n.lcp_comp_id = ${at.companyId}::uuid
         AND n.lcp_id = ANY(${lcpIds}::uuid[])
         AND n.lcp_is_deleted = false`;
    const { kinds, years } = await this.kinds(client, at, [...new Set(rows.map((r) => r.lcbId))]);
    const uses = await this.usesByKind(client, at, [...kinds.keys()], years);
    const usedOn = await this.usedElsewhere(
      client,
      at,
      rows.map((r) => r.lcpId),
      years,
    );
    const own = new Map((await this.usesOf(client, at, at.day)).map((u) => [u.lcpId, u]));

    const found = new Map<string, CouponNumber>();
    for (const r of rows) {
      const kind = kinds.get(r.lcbId);
      if (!kind) continue;
      const mine = own.get(r.lcpId);
      // A number marked used whose row did not reach this server yet is still used.
      const marked =
        !mine && (r.status === 'REDEEMED' || r.status === 'PARTIAL')
          ? { day: r.lastUsedOn ?? at.day, bill: '-' }
          : null;
      found.set(r.lcpId, {
        ...r,
        kind,
        usedOn: usedOn.get(r.lcpId) ?? marked,
        uses: uses.get(r.lcbId) ?? { total: 0, amount: D0, byCust: 0, byCustToday: 0 },
        own: mine ? { amount: mine.amount, custId: mine.custId, day: mine.day } : null,
      });
    }
    return found;
  }

  /** The customer's given coupons that work today on this bill, the one that ends first on top. */
  async customerCoupons(
    client: CouponClient,
    at: CouponReadAt,
  ): Promise<Array<{ lcpId: string; lcpCode: string; lcbId: string; validUpto: string | null }>> {
    if (!at.custId) return [];
    return client.$queryRaw`
      SELECT n.lcp_id AS "lcpId", n.lcp_code AS "lcpCode", n.lcp_lcb_id AS "lcbId",
             to_char(LEAST(n.lcp_valid_upto, b.lcb_valid_upto, s.prm_end_date), 'YYYY-MM-DD') AS "validUpto"
        FROM sales.loyalty_coupon n
        JOIN sales.loyalty_coupon_batch b ON b.lcb_id = n.lcp_lcb_id
        JOIN sales.promotion_scheme s ON s.prm_coupon_batch_id = b.lcb_id AND s.prm_is_deleted = false
       WHERE n.lcp_comp_id = ${at.companyId}::uuid
         AND n.lcp_cust_id = ${at.custId}::uuid
         AND NOT COALESCE(n.lcp_src_doc_type = 'SALE_BILL' AND n.lcp_src_doc_id = ${at.billId}::uuid, false) -- a bill cannot use what it gave
         AND n.lcp_status = 'ISSUED'
         AND n.lcp_is_deleted = false
         AND b.lcb_value_type = 'SCHEME'
         AND b.lcb_is_active
         AND NOT b.lcb_is_deleted
         AND s.prm_is_active
         AND s.prm_status = 'APPROVED'
         AND GREATEST(n.lcp_valid_from, b.lcb_valid_from, s.prm_start_date, ${at.day}::date) = ${at.day}::date
         AND LEAST(n.lcp_valid_upto, b.lcb_valid_upto, s.prm_end_date, ${at.day}::date) = ${at.day}::date
       ORDER BY LEAST(n.lcp_valid_upto, b.lcb_valid_upto, s.prm_end_date), n.lcp_code
       LIMIT 20`;
  }

  /** The coupons themselves, with their hidden offers. `years` = every year one of them could have been used in. */
  async kinds(
    client: CouponClient,
    at: CouponReadAt,
    lcbIds: string[],
  ): Promise<{ kinds: Map<string, CouponKind>; years: string[] }> {
    if (lcbIds.length === 0) return { kinds: new Map(), years: [] };
    const rows = await client.$queryRaw<KindRow[]>`
      SELECT p.prm_id, p.prm_code, p.prm_name, p.prm_comp_id, p.prm_branch_id, p.prm_status, p.prm_apply_on,
             p.prm_benefit, p.prm_priority, p.prm_stack_mode, p.prm_auto_apply, p.prm_calc_on_amount_type,
             p.prm_include_tax, p.prm_bill_type, p.prm_min_bill_amount, p.prm_min_qty, p.prm_branch_scope,
             p.prm_cust_scope, p.prm_item_scope, p.prm_price_level_id, p.prm_max_benefit_per_bill,
             b.lcb_id AS prm_coupon_batch_id,
             to_char(p.prm_start_date, 'YYYY-MM-DD') AS prm_start_date,
             to_char(p.prm_end_date, 'YYYY-MM-DD') AS prm_end_date,
             to_char(p.prm_valid_from_time, 'HH24:MI:SS') AS prm_valid_from_time,
             to_char(p.prm_valid_to_time, 'HH24:MI:SS') AS prm_valid_to_time,
             p.prm_valid_weekdays, p.prm_is_active,
             b.lcb_name AS name, b.lcb_is_active AS is_active,
             to_char(b.lcb_valid_from, 'YYYY-MM-DD') AS valid_from,
             to_char(b.lcb_valid_upto, 'YYYY-MM-DD') AS valid_upto,
             b.lcb_measure_on AS measure_on, b.lcb_amount_with_gst AS with_gst,
             b.lcb_max_perc_of_bill AS max_perc_of_bill, b.lcb_max_per_bill::int AS max_per_bill,
             p.prm_max_uses_per_cust AS max_per_cust, b.lcb_max_per_cust_day AS max_per_cust_day,
             p.prm_max_uses_total AS max_uses, p.prm_budget_amount AS budget,
             b.lcb_paid_by AS paid_by, b.lcb_below_cost AS below_cost,
             b.lcb_is_transferable AS is_transferable, p.prm_allow_with_manual_disc AS allow_typed_disc,
             to_char(LEAST(b.lcb_created_on AT TIME ZONE 'Asia/Kolkata', b.lcb_valid_from), 'YYYY-MM-DD') AS first_day
        FROM sales.loyalty_coupon_batch b
        JOIN sales.promotion_scheme p ON p.prm_coupon_batch_id = b.lcb_id AND p.prm_is_deleted = false
       WHERE b.lcb_comp_id = ${at.companyId}::uuid
         AND b.lcb_id = ANY(${lcbIds}::uuid[])
         AND b.lcb_value_type = 'SCHEME'
         AND b.lcb_is_deleted = false`;
    const ids = rows.map((r) => r.prm_id);
    if (ids.length === 0) return { kinds: new Map(), years: [] };
    // One after the other: a transaction has one connection.
    const items = await client.$queryRaw<SchemeItemDbRow[]>(schemeItemsSql(ids));
    const parties = await client.$queryRaw<SchemePartyDbRow[]>(schemePartiesSql(ids));
    const branches = await client.$queryRaw<SchemeBranchDbRow[]>(schemeBranchesSql(ids));
    const slabs = await client.$queryRaw<SchemeSlabDbRow[]>(schemeSlabsSql(ids));
    const schemes = new Map(
      schemesOf(rows, items, parties, branches, slabs).map((s) => [s.couponBatchId, s]),
    );
    const freeItems = await this.freeItems(client, at, ids);

    const kinds = new Map<string, CouponKind>();
    for (const r of rows) {
      const scheme = schemes.get(r.prm_coupon_batch_id as string) as PromoScheme;
      kinds.set(scheme.couponBatchId, {
        lcbId: scheme.couponBatchId,
        name: r.name,
        isActive: r.is_active,
        validFrom: r.valid_from,
        validUpto: r.valid_upto,
        measureOn: r.measure_on,
        withGst: r.with_gst,
        maxPercOfBill: r.max_perc_of_bill,
        maxPerBill: r.max_per_bill,
        maxPerCust: r.max_per_cust ?? 0,
        maxPerCustDay: r.max_per_cust_day,
        maxUses: r.max_uses ?? 0,
        budget: r.budget ?? D0,
        paidBy: r.paid_by,
        belowCost: r.below_cost,
        isTransferable: r.is_transferable,
        allowTypedDisc: r.allow_typed_disc,
        scheme,
        freeItems,
      });
    }
    const firstDay = rows.reduce((d, r) => (r.first_day < d ? r.first_day : d), at.day);
    return { kinds, years: accYearsBetween(firstDay, at.day) };
  }

  /** The customer with the group, area and city a coupon may be limited to. */
  async customer(
    client: CouponClient,
    companyId: string,
    custId: string,
  ): Promise<CouponBill['cust']> {
    const [row] = await client.$queryRaw<NonNullable<CouponBill['cust']>[]>`
      SELECT c.cus_id AS id, c.cus_name AS name,
             COALESCE(c.cus_group_id::text, '') AS "groupId", COALESCE(c.cus_area_id::text, '') AS "areaId",
             COALESCE(a.arm_city_id::text, '') AS "cityId"
        FROM sales.customers c
        -- LEFT: the area of a customer is optional.
        LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
       WHERE c.cus_id = ${custId}::uuid
         AND (c.cus_company_id = ${companyId}::uuid OR c.cus_company_id IS NULL)
         AND c.cus_is_deleted = false`;
    return row ?? null;
  }

  /** Name, group, category, brand and section of the items on the bill. */
  async items(
    client: CouponClient,
    itemIds: string[],
  ): Promise<
    Map<
      string,
      { name: string; groupId: string; categoryId: string; brandId: string; sectionId: string }
    >
  > {
    if (itemIds.length === 0) return new Map();
    const rows = await client.$queryRaw<
      Array<{
        id: string;
        name: string;
        groupId: string;
        categoryId: string;
        brandId: string;
        sectionId: string;
      }>
    >`
      SELECT item_id AS id, item_name_en AS name,
             COALESCE(item_group_id::text, '') AS "groupId", COALESCE(item_category_id::text, '') AS "categoryId",
             COALESCE(item_brand_id::text, '') AS "brandId", COALESCE(item_section_id::text, '') AS "sectionId"
        FROM inventory.item_master
       WHERE item_id = ANY(${[...new Set(itemIds)]}::uuid[])`;
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** How many base units each unit holds, by iuc_id. */
  async unitFactors(client: CouponClient, unitIds: string[]): Promise<Map<string, Decimal>> {
    if (unitIds.length === 0) return new Map();
    const rows = await client.$queryRaw<{ id: string; factor: Decimal }[]>`
      SELECT iuc_id AS id, iuc_to_base_factor AS factor
        FROM inventory.item_unit_conversion
       WHERE iuc_id = ANY(${[...new Set(unitIds)]}::uuid[])
         AND iuc_to_base_factor IS NOT NULL`;
    return new Map(rows.map((r) => [r.id, r.factor]));
  }

  // ─── pieces ─────────────────────────────────────────────────────────────────

  /** A use (row t) that was not taken back. Its minus row may be in a later year. */
  private standing(years: string[]): Prisma.Sql {
    return Prisma.sql`
          t.lct_txn_type = ${COUPON_USE}
      AND t.lct_reversal_of_id IS NULL
      AND t.lct_is_deleted = false
      AND NOT EXISTS (
            SELECT 1 FROM sales.loyalty_coupon_txn r
             WHERE r.lct_reversal_of_id = t.lct_id
               AND r.lct_reversal_of_acc_year = t.lct_acc_year
               AND r.lct_comp_id = t.lct_comp_id
               AND r.lct_acc_year = ANY(${years}::text[])
               AND r.lct_is_deleted = false)`;
  }

  /** Uses of each coupon so far, this bill left out. */
  private async usesByKind(
    client: CouponClient,
    at: CouponReadAt,
    lcbIds: string[],
    years: string[],
  ): Promise<Map<string, CouponNumber['uses']>> {
    if (lcbIds.length === 0) return new Map();
    const rows = await client.$queryRaw<Array<CouponNumber['uses'] & { lcbId: string }>>`
      SELECT t.lct_lcb_id AS "lcbId", count(*)::int AS total, sum(t.lct_amount) AS amount,
             (count(*) FILTER (WHERE t.lct_cust_id = ${at.custId}::uuid))::int AS "byCust",
             (count(*) FILTER (WHERE t.lct_cust_id = ${at.custId}::uuid
                                 AND t.lct_txn_date = ${at.day}::date))::int AS "byCustToday"
        FROM sales.loyalty_coupon_txn t
       WHERE t.lct_comp_id = ${at.companyId}::uuid
         AND t.lct_lcb_id = ANY(${lcbIds}::uuid[])
         AND t.lct_acc_year = ANY(${years}::text[])
         AND t.lct_src_doc_id IS DISTINCT FROM ${at.billId}::uuid
         AND ${this.standing(years)}
       GROUP BY t.lct_lcb_id`;
    return new Map(rows.map((r) => [r.lcbId, r]));
  }

  /** The other bill each number stands used on. */
  private async usedElsewhere(
    client: CouponClient,
    at: CouponReadAt,
    lcpIds: string[],
    years: string[],
  ): Promise<Map<string, { day: string; bill: string }>> {
    if (lcpIds.length === 0 || years.length === 0) return new Map();
    const rows = await client.$queryRaw<{ lcpId: string; day: string; bill: string | null }[]>`
      SELECT DISTINCT ON (t.lct_lcp_id) t.lct_lcp_id AS "lcpId",
             to_char(t.lct_txn_date, 'YYYY-MM-DD') AS day, t.lct_src_doc_refno AS bill
        FROM sales.loyalty_coupon_txn t
       WHERE t.lct_comp_id = ${at.companyId}::uuid
         AND t.lct_lcp_id = ANY(${lcpIds}::uuid[])
         AND t.lct_acc_year = ANY(${years}::text[])
         AND t.lct_src_doc_id IS DISTINCT FROM ${at.billId}::uuid
         AND ${this.standing(years)}
       ORDER BY t.lct_lcp_id, t.lct_txn_date DESC, t.lct_created_on DESC`;
    return new Map(rows.map((r) => [r.lcpId, { day: r.day, bill: r.bill ?? '-' }]));
  }

  /** The free goods of each offer row, with what they sell for. */
  private async freeItems(
    client: CouponClient,
    at: CouponReadAt,
    schemeIds: string[],
  ): Promise<Map<string, CouponFreeItem>> {
    const rows = await client.$queryRaw<FreeItemRow[]>`
      SELECT s.prs_id AS "slabId", s.prs_free_item_id AS "itemId", s.prs_free_unit_id AS "unitId",
             s.prs_free_qty AS qty, x.tax_gst_rate_total AS "taxPerc"
        FROM sales.promotion_scheme_slab s
        JOIN inventory.item_master i ON i.item_id = s.prs_free_item_id
        -- LEFT: an item may have no tax set.
        LEFT JOIN inventory.item_tax_master x ON x.tax_id = i.item_default_tax_id
       WHERE s.prs_prm_id = ANY(${schemeIds}::uuid[])
         AND s.prs_is_active
         AND NOT s.prs_is_deleted`;
    const found = new Map<string, CouponFreeItem>();
    // The price rules take one line at a time; a coupon has one free item, rarely two or three.
    for (const r of rows) {
      const price = await resolveSaleLinePrice(client, {
        itemId: r.itemId,
        unitId: r.unitId,
        companyId: at.companyId,
        branchId: at.branchId,
        customerId: at.custId,
        priceLevel: at.priceLevel,
        docDate: at.day,
      });
      const each = new Prisma.Decimal(price.ok ? price.salesPrice : 0);
      found.set(r.slabId, {
        itemId: r.itemId,
        unitId: r.unitId ?? (price.ok ? (price.rate.ipmUcUnitId ?? '') : ''),
        taxPerc: r.taxPerc ?? D0,
        worth: each.times(r.qty ?? 0).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
      });
    }
    return found;
  }
}
