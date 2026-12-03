import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsOptional,
  Matches,
  ValidateNested,
} from 'class-validator';
import {
  NullableNumber,
  NullableUuid,
  OptionalBoolean,
  OptionalDateString,
  OptionalInteger,
  OptionalNumber,
  OptionalUuid,
  RequiredInteger,
  RequiredNumber,
  RequiredUuid,
} from 'src/common/dto/dtoDecorators';
import { PRICE_LEVELS, PRICE_SCOPES } from '../types/selling-price-bulk.types';

/** One save is one screen-full of dirty rows, not a catalogue reprice. */
export const MAX_SAVE_ROWS = 1000;

/** ipm_profit_type's three values — the item card's Profit Type, the unit's Rule (menu 298). */
export const SELLING_PROFIT_TYPES = ['By %', 'By Rs', 'By User'] as const;

export class SaveSellingPriceLevelDto {
  @ApiProperty({
    enum: PRICE_LEVELS,
    description:
      'Price level ordinal 1-4, mapping onto item_price_master ipm_sales_price_a..d. ' +
      'The NAMES come from inventory.item_price_levels; no user-facing text says "A".',
  })
  @RequiredInteger(1, 4)
  level!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    example: 118,
    description:
      'The shelf price, inclusive of tax. AUTHORITATIVE — the server recomputes priceWot ' +
      'and markupPerc from it and ignores whatever those two arrive as. Send it on every level ' +
      'sent: CSP test fixes S1 (owner 2026-12-03) — absent, null, blank or ≤ 0 is a 422 ' +
      'STOCK_PRICE_ZERO (field rows.<lineNo>.levels.<level>.price; nothing is written), never ' +
      'a 400 and never a silent "keep the old price". A level the user did not price is not sent ' +
      'at all. Qty-wise Prices (menu 244) validates its own levels (≥ 0, 0 = unpriced).',
  })
  @NullableNumber()
  price?: number | null;

  @ApiPropertyOptional({
    example: 100,
    description: 'Accepted and DISCARDED. Recomputed from price and the resolved tax %. See §5.1.',
  })
  @OptionalNumber()
  priceWot?: number;

  @ApiPropertyOptional({
    example: 18,
    description: 'Accepted and DISCARDED. Recomputed from price and the row cost. See §5.1.',
  })
  @OptionalNumber()
  markupPerc?: number;
}

/**
 * A level as Qty-wise Prices (menu 244) sends it: all four, an unpriced one as 0 — price
 * required, ≥ 0 (the 400 it always had). Menu 244's card row (SaveQtyRatesCardRowDto) declares
 * its levels with this class, so S1's 422 for a 0 / missing price (owner 2026-12-03) stays on
 * menu 30's save and does not reach menu 244, whose 0 legitimately means "no price".
 */
export class SaveSellingPriceLevelStrictDto extends OmitType(SaveSellingPriceLevelDto, ['price'] as const) {
  @ApiProperty({
    example: 118,
    description:
      'The shelf price, inclusive of tax, ≥ 0 (0 = the level is not priced). AUTHORITATIVE — ' +
      'priceWot and markupPerc are recomputed from it.',
  })
  @RequiredNumber(0)
  price!: number;
}

export class SaveSellingPriceRowDto {
  @ApiPropertyOptional({
    default: 0,
    description:
      'The grid line this row came from. Echoed back on every problem so the client can highlight it.',
  })
  @OptionalInteger(0)
  lineNo?: number;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  itemId!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'inventory.item_unit_conversion.iuc_id — NOT item_unit_master.unit_id. Same convention ' +
      'as the stock voucher lines, and the same trap: the foreign key catches a unit_id only ' +
      'after forty rows have been typed.',
  })
  @RequiredUuid()
  uomId!: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'The price row (ipm_id) loaded into this row, when it had one. Informational: the save ' +
      'finds the row to write by item, unit, bucket and target scope — never by this id — so ' +
      'a CHAIN-sourced id saved at This branch still creates the override.',
  })
  @NullableUuid()
  bucketId?: string | null;

  @ApiPropertyOptional({
    enum: PRICE_SCOPES,
    nullable: true,
    description:
      'The priceScope this row was LOADED with, echoed back unchanged. Together with the ' +
      'header scope it is the whole of §5.5 — a CHAIN-sourced row saved at This branch ' +
      'creates an override, the same row saved at All branches moves the chain. Absent means ' +
      'the row carries no price yet, and the header scope decides alone.',
  })
  @IsOptional()
  @IsIn(PRICE_SCOPES)
  priceScope?: (typeof PRICE_SCOPES)[number] | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      "Bucket dimension, echoed back from the load. Never edited here. Blanked by the item's " +
      'stock track policy on save: an MRP the policy does not track makes this the headline row.',
  })
  @NullableNumber(0)
  mrp?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Identity dimension, echoed back from the load.',
  })
  @NullableNumber(0)
  salePrice?: number | null;

  @ApiProperty({
    type: SaveSellingPriceLevelDto,
    isArray: true,
    description:
      'The levels with a price. CSP test fixes S1 (owner 2026-12-03, Q2) — an empty list is a ' +
      '422 STOCK_PRICE_NO_LEVELS (field rows.<lineNo>.levels), no longer the plain 400.',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveSellingPriceLevelDto)
  levels!: SaveSellingPriceLevelDto[];

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 1385,
    description:
      "Notes 147 B — the PRICE ROW's own cost for one of this unit, tax inclusive, as keyed in " +
      'the quick rate popup or the item card. Written to ipm_cost_price, with ipm_cost_wot = ' +
      'costPrice ÷ (1 + tax %), in the same save and writer (the Price Change Log records it); ' +
      "the row's markups and the below-cost check use it. It is not the stock's moving average, " +
      'which keeps coming from inward and is what costRate shows while the item has stock ' +
      '(costBasis says which). Absent or null: unchanged — the cost the grid showed, as before.',
  })
  @NullableNumber(0)
  costPrice?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @NullableNumber(0)
  minPrice?: number | null;

  @ApiPropertyOptional({ type: Number, nullable: true })
  @NullableNumber()
  roundOff?: number | null;

  @ApiPropertyOptional({
    enum: SELLING_PROFIT_TYPES,
    nullable: true,
    description:
      "Plan 2026-11-05 §4.6 item 2 — the unit's Rule (ipm_profit_type), when it changed. Absent " +
      "or null: the row keeps its own (an update) or copies the headline's (a new row). Menu 30 " +
      'and Quick Rate send none.',
  })
  @IsOptional()
  @IsIn(SELLING_PROFIT_TYPES)
  profitType?: (typeof SELLING_PROFIT_TYPES)[number] | null;

  @ApiPropertyOptional({
    enum: PRICE_SCOPES,
    nullable: true,
    description:
      "Change Selling Price P1 (plan 2026-11-23 §4.6) — THIS line's scope, decided per line by " +
      'menu 30: CHAIN = the All branches line (head office), BRANCH = the branch on screen. ' +
      "Absent or null: the body's scope (default BRANCH), as before. CHAIN from a caller who is " +
      'not head office is a 403 STOCK_PRICE_CHAIN_HQ_ONLY (field rows.<lineNo>.scope), never a ' +
      "silent downgrade. With priceScope it is §5.5's table, per line.",
  })
  @IsOptional()
  @IsIn(PRICE_SCOPES)
  scope?: (typeof PRICE_SCOPES)[number] | null;

  @ApiPropertyOptional({
    default: false,
    description:
      'P1 §4.8 — a + Line (Ctrl+D) line: a NEW key at its scope. A live line of the same item, ' +
      'unit and MRP / sale price already at the target scope on the day is a 422 ' +
      'STOCK_PRICE_LINE_EXISTS (params unit, mrp, branch, n; existingIpmId names the line). ' +
      'An MRP of 0 on an MRP-tracked item is still STOCK_PRICE_BUCKET_MRP_ZERO.',
  })
  @OptionalBoolean()
  isNew?: boolean;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    example: 4600,
    description:
      'Plan 2026-11-05 §4.6 item 2 — a typed MRP (ipm_max_price) for a HEADLINE row only (no ' +
      'bucket after the policy blanks it): S2 stores it, S3 / a split start from it. Ignored on a ' +
      "bucket row, whose MRP is its bucket's. Qty-wise Prices sends it on Plain-stock items only. " +
      'Absent or null: unchanged.',
  })
  @NullableNumber(0)
  maxPrice?: number | null;
}

/** Change Selling Price P2 §7.3 — the purchase bill a save from the purchase view comes from. */
export class SaveFromPurchaseDto {
  @ApiProperty({ format: 'uuid', description: 'purchase.pur_invoice.pi_id of the POSTED bill the view was opened from.' })
  @RequiredUuid()
  piId!: string;

  @ApiProperty({ example: '2026-2027', description: "The bill's acc year (pi_acc_year)." })
  @Matches(/^\d{4}-\d{4}$/, { message: 'fromPurchase.accYear must look like 2026-2027' })
  accYear!: string;
}

export class SaveSellingPriceBulkDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiPropertyOptional({
    enum: PRICE_SCOPES,
    default: 'BRANCH',
    description:
      'The old header radio, now the DEFAULT for rows that send no scope of their own ' +
      '(rows[].scope, P1 §4.6). BRANCH = This branch, CHAIN = All branches. It is not a filter on ' +
      'what was displayed: it decides which row S1 looks for, and therefore whether the save ' +
      'updates a row or creates one. CHAIN from a non-HQ caller is a 403, never a silent ' +
      'downgrade to BRANCH. Absent: BRANCH (menu 244 and older callers).',
  })
  @IsOptional()
  @IsIn(PRICE_SCOPES)
  scope?: (typeof PRICE_SCOPES)[number];

  @ApiPropertyOptional({
    default: false,
    description:
      'The below-cost round trip (§5.3). Suppresses the BELOW_COST verdict ONLY, and only when ' +
      'inventory.below_cost_price resolves to "warning". Above-MRP and below-min still abort, ' +
      'and Q26 is re-run on the confirmed post because cost moves when a purchase posts.',
  })
  @OptionalBoolean()
  confirmed?: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    example: '2026-10-23',
    description:
      'Notes 140 A — the day the new prices start, YYYY-MM-DD. Absent or today: the row in ' +
      "force today is updated, as always. A later day leaves today's price alone: the row in " +
      'force on that day is split (it ends the day before, a new row carries the new prices ' +
      'from that day to its old end), or updated in place when it already starts that day, or ' +
      'a new row is inserted from that day when the bucket has none. Bills dated on or after ' +
      'it pick the new row up by themselves. Before today is a 400 STOCK_PRICE_FROM_IN_PAST, ' +
      'more than a year ahead a 400 STOCK_PRICE_FROM_TOO_FAR. The MRP, minimum and cost checks ' +
      'judge the row as it will stand on that day.',
  })
  @OptionalDateString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'effectiveFrom must be a date, YYYY-MM-DD' })
  effectiveFrom?: string;

  @ApiProperty({
    type: SaveSellingPriceRowDto,
    isArray: true,
    description:
      'CHANGED rows only. The client knows which are dirty; the API must not have to diff four hundred rows to find twelve.',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_SAVE_ROWS)
  @ValidateNested({ each: true })
  @Type(() => SaveSellingPriceRowDto)
  rows!: SaveSellingPriceRowDto[];

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @OptionalUuid()
  userId?: string;

  @ApiPropertyOptional({
    example: 12,
    description:
      'The quick rate popup (plan 2026-10-23 §3.3): the menu of the screen it was opened from — ' +
      '12 Sale Bill, 14 Quotation, 11 Sales Order, 182 DC, 29 the item list. The price log ' +
      'files the change under its source as always (CHANGE_SELLING_PRICE, menu 30) and adds ' +
      '"via <menu name> (menu N)" to its reason, so a rate changed during billing can be told ' +
      'apart. Omit on menu 30 itself.',
  })
  @OptionalInteger(1)
  originMenuId?: number;

  @ApiPropertyOptional({
    type: SaveFromPurchaseDto,
    description:
      'Change Selling Price P2 (plan 2026-11-24 §7.3) — a save from menu 30 opened after a purchase ' +
      '(GET /stock/price-bulk/purchase-lines). After P1\'s checks: the bill must be POSTED at this ' +
      'company and branch (404 STOCK_PRICE_BILL_NOT_FOUND / 422 STOCK_PRICE_BILL_NOT_POSTED); in the ' +
      "transaction, after S1 locks the rows, a row of the bill's item and key that a LATER posted bill " +
      'bought refuses the save (409 STOCK_PRICE_LATER_PURCHASE, field rows.<n>, params bill / date / ' +
      'item / unit / cost) — nothing is written. Every row is logged "From purchase PI-… (dd-MM-yyyy)", ' +
      'and one PRICES_REVIEWED step goes on the bill when a row is written. The confirm round trip ' +
      '(needsConfirm → confirmed: true) re-sends it. Absent: P1 exactly.',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => SaveFromPurchaseDto)
  fromPurchase?: SaveFromPurchaseDto;
}
