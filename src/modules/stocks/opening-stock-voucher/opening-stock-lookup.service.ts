import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { throwStockNotFound, toNumber } from 'src/common/utils/module-service.utils';
import { PriceBucketGateway } from '../selling-price-bulk/price-bucket.gateway';
import { StockErrorCode } from '../types/stock-error-codes';
import {
  effectivePolicyLateral,
  unreversedLedgerRow,
} from '../stock-voucher/stock-voucher-posting.helper';
import type {
  StockErrorDetail,
  StockErrorResponse,
} from '../stock-voucher/types/stock-voucher.types';
import type {
  OpeningStockItemLookup,
  OpeningStockItemLookupArgs,
} from './types/opening-stock-lookup.types';

/** 19q Q6 as the driver returns it, before the Decimals are turned into numbers. */
interface LookupRow {
  itemId: string;
  itemCode: string | null;
  itemName: string;
  barcode: string | null;
  uomId: string;
  unitName: string;
  unitDecimalCount: number | null;
  toBaseFactor: Prisma.Decimal;
  baseUomId: string;
  taxPerc: Prisma.Decimal;
  cessPerc: Prisma.Decimal;
  cessUnit: Prisma.Decimal;
  trackSignature: string;
  countWithWeight: boolean;
  loadRate: Prisma.Decimal;
  unloadRate: Prisma.Decimal;
  alreadyOpened: boolean;
}

/** The second read, run only when Q6 came back empty — which of its causes applies. */
interface EmptyCauseRow {
  isActive: boolean;
  isDeleted: boolean;
  /** item_company_id, so the message can say the item belongs to another company. */
  companyId: string | null;
  branchId: string | null;
  isService: boolean;
  conversions: number;
  hasDefault: boolean;
  uomFound: boolean;
}

/**
 * THE ITEM PICKER LOOKUP for the Opening Stock line grid — 19q Q6.
 *
 * Why this exists at all: the screen used to call the SALES lookup
 * (`/master-lookups/item-price`), which prices an item for a customer at a
 * price level. Two things it does not return, both of which an opening line
 * cannot be built without:
 *
 *   * `baseUomId`. `svi_base_uom_id` is NOT NULL and is NOT resolved
 *     server-side on save. A screen that guesses it from the selling unit is
 *     right only for single-unit items, and silently wrong for anything sold
 *     in boxes.
 *   * the tracking signature. Which of batch / MRP / sale price / expiry /
 *     serial / supplier the line must carry. Without it the grid either offers
 *     every identity column (and the values are discarded at post) or none.
 *
 * So the opening screen has its own lookup. It is not a variant of the sales
 * one and is not bolted onto it: a price level means nothing here, and a cost
 * means nothing there.
 *
 * THE POLICY IS RESOLVED BY THE ENGINE'S OWN FRAGMENT. `effectivePolicyLateral`
 * is the one definition of "which StockTrackPolicy applies" that the preflight
 * and the post already share; Q6's inlined CTE was that same rule transcribed
 * a third time, so the fragment is used here instead. The picker, the
 * preflight and the post therefore cannot disagree about a line's identity.
 *
 * PRICES GO THROUGH PriceBucketGateway, the one class that reads the price
 * table by bucket (plan-nestjs-one-price-table.md §5). The seed is the
 * dearest bucket row at the most specific scope, else the headline's MRP, and
 * 0 only when the unit has no price row at all.
 */
@Injectable()
export class OpeningStockLookupService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mrpPrices: PriceBucketGateway,
  ) {}

  /**
   * One row, or a 404 that says WHICH of Q6's causes produced no row. Q6 is a
   * single empty result by design — the screen cannot act on the causes
   * differently, every one of them means the line cannot be built — but the
   * message must still name the right one: on 192.168.0.106 only 46 of 10,041
   * live items have any conversion row, so "no such item" would be a
   * misleading answer for almost all of them.
   */
  async lookupItem(args: OpeningStockItemLookupArgs): Promise<OpeningStockItemLookup> {
    const uomId = args.uomId ?? null;
    // Absent and null are one thing to the query: no restriction on that
    // dimension. Every predicate below is written as "param IS NULL OR ...",
    // so a null binds cleanly instead of turning `= NULL` into no rows.
    const companyId = args.companyId ?? null;
    const branchId = args.branchId ?? null;
    const godownId = args.godownId ?? null;
    const bucket = args.bucket ?? null;
    // The April–March year onDate falls in — the partition the preflight's
    // "already opened" reads.
    const [year, month] = args.onDate.split('-').map(Number);
    const accYear = month >= 4 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
    const [row] = await this.prisma.$queryRaw<LookupRow[]>`
      SELECT i.item_id                                         AS "itemId",
             i.item_code                                       AS "itemCode",
             i.item_name_en                                    AS "itemName",
             i.item_default_barcode                            AS "barcode",

             -- The unit the line is keyed in, and the unit it is STORED in.
             -- Both are iuc_ids, never unit_ids — svi_uom_id and
             -- svi_base_uom_id both point at the conversion row.
             u.iuc_id                                          AS "uomId",
             um.unit_name                                      AS "unitName",
             um.unit_decimal_count                             AS "unitDecimalCount",
             u.iuc_to_base_factor                              AS "toBaseFactor",
             b.iuc_id                                          AS "baseUomId",

             -- ck_tax_cess_agrees holds each cess figure to tax_cess_basis,
             -- so the one not in play is already 0 and needs no CASE here.
             COALESCE(t.tax_rate_perc, 0)                      AS "taxPerc",
             COALESCE(t.tax_cess_perc, 0)                      AS "cessPerc",
             COALESCE(t.tax_cess_per_unit, 0)                  AS "cessUnit",

             -- Which identity columns the line must carry. 'N' when nothing
             -- matches at all is not a fallback, it is the rule: track nothing.
             COALESCE(stp.stp_track_signature, 'N')            AS "trackSignature",
             i.item_count_with_weight                          AS "countWithWeight",

             -- Notes 153 — a transfer line's default loading / unloading rates,
             -- per unit of THIS keyed unit: the unit's own, for an item that
             -- pays loading at all (item_allow_loading, 3.0's add_cooly).
             CASE WHEN i.item_allow_loading THEN COALESCE(um.unit_loading, 0)   ELSE 0 END AS "loadRate",
             CASE WHEN i.item_allow_loading THEN COALESCE(um.unit_unloading, 0) ELSE 0 END AS "unloadRate",

             -- Scoped to whatever of company / branch was given; with
             -- neither it means "opened anywhere".
             -- Aliased sml because unreversedLedgerRow expects that name
             -- (and a backtick here would end the template literal). ONE
             -- definition of "still counts" across the badge, the preflight
             -- and the post, so the screen cannot call a holding opened that
             -- the post would let through, or the reverse.
             --
             -- Notes 143 #8: and the preflight's grain as far as it is known
             -- here — the year onDate falls in, and the godown / bucket when
             -- sent. Across every year and godown it warned about openings the
             -- post allows (another year, godown or bucket is another holding).
             EXISTS (SELECT 1
                       FROM stock.stock_ledger sml
                      WHERE (${companyId}::uuid IS NULL OR sml.sml_company_id = ${companyId}::uuid)
                        AND (${branchId}::uuid  IS NULL OR sml.sml_branch_id  = ${branchId}::uuid)
                        AND sml.sml_acc_year = ${accYear}::bpchar
                        AND (${godownId}::uuid IS NULL OR sml.sml_godown_id = ${godownId}::uuid)
                        AND (${bucket}::text   IS NULL OR sml.sml_bucket    = ${bucket}::text)
                        AND sml.sml_item_id  = i.item_id
                        AND sml.sml_txn_type = 'OPENING'
                        AND ${unreversedLedgerRow()})          AS "alreadyOpened"

        FROM inventory.item_master i

        -- The keyed unit: the one asked for, or the item's default when none was.
        JOIN inventory.item_unit_conversion u
             ON u.iuc_item_id = i.item_id
            AND COALESCE(u.iuc_is_deleted, false) = false
            AND (u.iuc_id = ${uomId}::uuid
                 OR (${uomId}::uuid IS NULL AND u.iuc_is_default_unit = true))
        JOIN inventory.item_unit_master um ON um.unit_id = u.iuc_unit_id

        -- The base unit, as a CONVERSION ROW. iuc_base_unit_id on the keyed
        -- row is a unit_id (item_unit_master); svi_base_uom_id is an iuc_id.
        -- Passing the pointer through does not store a nearly-right value, it
        -- fails fk_svi_base_uom. The factor is the keyed row's own; this join
        -- exists solely to turn base unit into base row, and is on the keyed
        -- row's own pointer rather than iuc_is_base_unit so that the factor
        -- and the base id always describe the same conversion.
        JOIN inventory.item_unit_conversion b
             ON b.iuc_item_id = i.item_id
            AND b.iuc_unit_id = u.iuc_base_unit_id
            AND COALESCE(b.iuc_is_deleted, false) = false

        -- LEFT: item_default_tax_id is nullable, and an item with no tax slab
        -- is still an item that can be opened. It references tax_rate_master
        -- (20260912110000_repoint_items_to_tax_rate_master); the retired
        -- item_tax_master holds none of those ids, so a join there read 0%.
        LEFT JOIN inventory.tax_rate_master t ON t.tax_id = i.item_default_tax_id

        -- A null company or branch here matches only the policy rows that
        -- are themselves company-wide / branch-wide, which is the fragment's
        -- own "IS NULL OR =" shape doing the right thing unchanged.
        ${effectivePolicyLateral({
          companyId: Prisma.sql`${companyId}::uuid`,
          branchId: Prisma.sql`${branchId}::uuid`,
          itemId: Prisma.raw('i.item_id'),
          itemGroupId: Prisma.raw('i.item_group_id'),
          onDate: Prisma.sql`${args.onDate}::date`,
        })}

       WHERE i.item_id = ${args.itemId}::uuid
         -- Both flags are NOT NULL on item_master, so the strict form is safe.
         AND i.item_is_active  = true
         AND i.item_is_deleted = false
         -- SCOPE THE ITEM TO THE COMPANY WHEN ONE IS GIVEN. Without this the
         -- lookup will happily fill a line from another company's item:
         -- /master-lookups/item-by-barcode takes no company at all, and on
         -- 192.168.0.106 a scan of 2323232323 resolved to another company's
         -- item which this lookup then returned in full (confirmed
         -- 2026-09-08).
         --
         -- A BLANK COMPANY ON AN ITEM MEANS SHARED — every company may use
         -- it — as it does for ledgers, groups, customers and suppliers: the
         -- item card leaves Company blank precisely to share an item (notes
         -- 73, the user's rule). So with a company given: that company's own
         -- items plus the shared ones, never another company's. The stock
         -- adjustment's pick-stock (stock-voucher.service) and the price
         -- gateway already read items this way; until notes 73 this lookup
         -- alone was strict and refused every shared item. With no company
         -- given (null or empty) the predicate is off altogether — the caller
         -- asked for the item regardless of who owns it.
         AND (NULLIF(${companyId}::text, '') IS NULL
              OR i.item_company_id IS NULL
              OR i.item_company_id = ${companyId}::uuid)
         -- BRANCH, the same shape: 10,010 of the 10,041 live items carry no
         -- branch and belong to the whole company, 31 are branch-specific.
         -- With a branch given: this branch's own items plus the company-wide
         -- ones, never another branch's — the shape fn_stp_effective uses for
         -- stp_branch_id. With no branch given the predicate is off.
         AND (NULLIF(${branchId}::text, '') IS NULL
              OR i.item_branch_id IS NULL
              OR i.item_branch_id = ${branchId}::uuid)
         -- ONLY GOODS ENTER STOCK. item_is_service, NOT item_stock_type: that
         -- column reads 'FG' on 10,038 of 10,041 live items and carries no
         -- agreed vocabulary, so a predicate on it would exclude every real
         -- item in the database.
         AND COALESCE(i.item_is_service, false) = false
       LIMIT 1
    `;

    if (!row) {
      return this.throwWhyEmpty(args);
    }

    const seed = await this.mrpPrices.findOpeningSeedBucket({
      companyId,
      branchId,
      itemId: row.itemId,
      uomId: row.uomId,
      onDate: args.onDate,
    });

    return {
      itemId: row.itemId,
      itemCode: row.itemCode,
      itemName: row.itemName,
      barcode: row.barcode,
      uomId: row.uomId,
      unitName: row.unitName,
      unitDecimalCount: row.unitDecimalCount ?? null,
      toBaseFactor: toNumber(row.toBaseFactor),
      baseUomId: row.baseUomId,
      taxPerc: toNumber(row.taxPerc),
      cessPerc: toNumber(row.cessPerc),
      cessUnit: toNumber(row.cessUnit),
      trackSignature: row.trackSignature,
      countWithWeight: row.countWithWeight,
      mrp: seed?.mrp ?? 0,
      salePrice: seed?.salePrice ?? 0,
      loadRate: toNumber(row.loadRate),
      unloadRate: toNumber(row.unloadRate),
      alreadyOpened: row.alreadyOpened,
    };
  }

  /**
   * Q6 returned nothing. One more read, on the empty path only, to say which of
   * its causes applies — in the order the joins would have dropped the row.
   */
  private async throwWhyEmpty(args: OpeningStockItemLookupArgs): Promise<never> {
    const uomId = args.uomId ?? null;
    const companyId = args.companyId ?? null;
    const branchId = args.branchId ?? null;
    const [cause] = await this.prisma.$queryRaw<EmptyCauseRow[]>`
      SELECT i.item_is_active                                     AS "isActive",
             i.item_is_deleted                                    AS "isDeleted",
             i.item_company_id                                   AS "companyId",
             i.item_branch_id                                    AS "branchId",
             COALESCE(i.item_is_service, false)                  AS "isService",
             (SELECT count(*)::int
                FROM inventory.item_unit_conversion c
               WHERE c.iuc_item_id = i.item_id
                 AND COALESCE(c.iuc_is_deleted, false) = false)  AS "conversions",
             EXISTS (SELECT 1
                       FROM inventory.item_unit_conversion c
                      WHERE c.iuc_item_id = i.item_id
                        AND COALESCE(c.iuc_is_deleted, false) = false
                        AND c.iuc_is_default_unit = true)        AS "hasDefault",
             EXISTS (SELECT 1
                       FROM inventory.item_unit_conversion c
                      WHERE c.iuc_item_id = i.item_id
                        AND COALESCE(c.iuc_is_deleted, false) = false
                        AND c.iuc_id = ${uomId}::uuid)           AS "uomFound"
        FROM inventory.item_master i
       WHERE i.item_id = ${args.itemId}::uuid
    `;

    const notFound = (field: string, code: StockErrorCode, detail: string): never =>
      throwStockNotFound<StockErrorDetail, StockErrorResponse>(
        'This item cannot be put on an opening line',
        field,
        detail,
        code,
      );

    if (!cause || cause.isDeleted) {
      return notFound('itemId', StockErrorCode.OPENING_ITEM_NOT_FOUND, 'No such item.');
    }
    if (!cause.isActive) {
      return notFound('itemId', StockErrorCode.OPENING_ITEM_INACTIVE, 'This item is inactive; activate it on the item master first.');
    }
    // Scope before everything else, in the order the WHERE drops the row —
    // but only the dimensions the caller actually restricted: with no company
    // given, the company predicate was off and cannot be why the row is gone.
    // An item with NO company is shared and never the cause (notes 73).
    if (companyId !== null && cause.companyId !== null && cause.companyId !== companyId) {
      return notFound('itemId', StockErrorCode.OPENING_ITEM_OTHER_COMPANY, 'This item belongs to another company.');
    }
    if (branchId !== null && cause.branchId !== null && cause.branchId !== branchId) {
      return notFound('itemId', StockErrorCode.OPENING_ITEM_OTHER_BRANCH, 'This item belongs to another branch of the company.');
    }
    if (cause.isService) {
      return notFound('itemId', StockErrorCode.OPENING_ITEM_SERVICE, 'This is a service item; a service has no stock to open.');
    }
    if (cause.conversions === 0) {
      return notFound(
        'itemId',
        StockErrorCode.OPENING_ITEM_NO_UNIT,
        'This item has no unit conversion, so there is no unit to key it in; set one on the item master.',
      );
    }
    if (uomId !== null && !cause.uomFound) {
      return notFound('uomId', StockErrorCode.OPENING_UNIT_NOT_OF_ITEM, "This unit is not one of the item's conversions.");
    }
    if (uomId === null && !cause.hasDefault) {
      return notFound(
        'uomId',
        StockErrorCode.OPENING_NO_DEFAULT_UNIT,
        'This item has no default unit; send uomId, or mark one of its conversions as the default.',
      );
    }
    // The keyed row exists but its base unit has no conversion row of its own,
    // so there is no iuc_id to store in svi_base_uom_id.
    return notFound(
      'uomId',
      StockErrorCode.OPENING_BASE_UNIT_MISSING,
      "The unit's base unit has no conversion row of its own on this item; add it on the item master.",
    );
  }
}
