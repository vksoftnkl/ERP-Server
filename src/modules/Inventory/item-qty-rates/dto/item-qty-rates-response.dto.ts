import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ItemQtyPricePayloadDto } from '../../items-qty-price-master/dto/item-qty-price-response.dto';

/** Swagger only — the shapes are types/item-qty-rates.types.ts. */

export class QtyRatesItemDto {
  @ApiProperty({ format: 'uuid' }) itemId!: string;
  @ApiProperty({ nullable: true, type: String }) itemCode!: string | null;
  @ApiProperty() itemName!: string;
  @ApiProperty({ nullable: true, type: String }) barcode!: string | null;
  @ApiProperty({ nullable: true, type: String, description: "The item group's name; null when none." })
  groupName!: string | null;
  @ApiProperty({ nullable: true, type: String, description: "The item brand's name; null when none." })
  brandName!: string | null;
  @ApiProperty() taxPerc!: number;
  @ApiProperty() inclTax!: boolean;
  @ApiProperty() hasCess!: boolean;
  @ApiProperty({
    description:
      "Menu 298's Plain-stock rule. A label only since 2026-12-21 (owner: follow the item card): " +
      'it no longer decides what is typed.',
  })
  plainStock!: boolean;
  @ApiProperty({
    description:
      "2026-12-21 — the item's stock is kept per MRP at this company / branch today (effective " +
      'track policy): no row takes a typed MRP (mrpEditable false on every row).',
  })
  trackMrp!: boolean;
  @ApiProperty({ example: 'Plain stock' }) trackedAs!: string;
  @ApiProperty({
    nullable: true,
    enum: ['INACTIVE', 'NOT_PLAIN_STOCK', 'OLD_BATCH_TICK'],
  })
  leftOutReason!: string | null;
}

export class QtyRatesRightsDto {
  @ApiProperty() view!: boolean;
  @ApiProperty() createSlab!: boolean;
  @ApiProperty() editSlab!: boolean;
  @ApiProperty() deleteSlab!: boolean;
  @ApiProperty({ description: 'Menu 30 (Change Selling Price) EDIT.' }) editCard!: boolean;
  @ApiProperty({ description: 'isHqUserType — a slab for all branches (Q9).' })
  allBranchSlab!: boolean;
}

export class QtyRatesLevelDto {
  @ApiProperty() level!: number;
  @ApiProperty() name!: string;
  @ApiProperty({ nullable: true, type: String }) short!: string | null;
}

export class QtyRatesUnitLevelDto {
  @ApiProperty() level!: number;
  @ApiProperty() price!: number;
  @ApiProperty() priceWot!: number;
  @ApiProperty({ description: 'Against cardCost.' }) markupPerc!: number;
}

export class QtyRatesUnitDto {
  @ApiProperty() lineNo!: number;
  @ApiProperty({ format: 'uuid', description: 'iuc_id' }) uomId!: string;
  @ApiProperty({ nullable: true, type: String }) unitName!: string | null;
  @ApiProperty() unitSlno!: number;
  @ApiProperty({
    description:
      'Decimals a quantity in this unit takes (item_unit_master.unit_decimal_count; 0 = whole ' +
      'units). For the qty columns only: the server does not refuse more decimals (review R6).',
  })
  unitDecimals!: number;
  @ApiProperty({ nullable: true, type: String }) parentUomId!: string | null;
  @ApiProperty({ nullable: true, type: String }) parentUnitName!: string | null;
  @ApiProperty({ nullable: true, type: Number }) unitsPerParent!: number | null;
  @ApiProperty() factorsAgree!: boolean;
  @ApiProperty({ nullable: true, type: String }) bucketId!: string | null;
  @ApiProperty({ nullable: true, enum: ['BRANCH', 'CHAIN'] }) priceScope!: string | null;
  @ApiProperty({ enum: ['BUCKET', 'MASTER'] }) priceSource!: string;
  @ApiProperty({ nullable: true, type: Number }) mrp!: number | null;
  @ApiProperty({ nullable: true, type: Number }) salePrice!: number | null;
  @ApiProperty() maxPrice!: number;
  @ApiProperty() stockQty!: number;
  @ApiProperty() costRate!: number;
  @ApiProperty() costWot!: number;
  @ApiProperty({ nullable: true, enum: ['MRP', 'ITEM', 'PRICE_ROW'] }) costBasis!: string | null;
  @ApiProperty({ nullable: true, type: Number }) stockAvg!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      "The row's OWN ipm_cost_price: its bucket's row, or the headline for the main row; null " +
      'when it has no row of its own (priceSource MASTER with an mrp / salePrice, or no row).',
  })
  rowCost!: number | null;
  @ApiProperty({ nullable: true, type: Number }) rowCostWot!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      "Rule A3's stock cost WITH GST: this MRP's landing cost, else the branch average; null on an " +
      "MRP-kept item's main row and for an MRP with no lot. Below cost = under max(cost, this).",
  })
  stockCost!: number | null;
  @ApiProperty({
    description:
      "The item card's cost (2026-12-21): rowCost on any item and row; with no row of its own, " +
      "stockCost, else 0 (menu 30's S8 — never the main row's cost). The Cost column and the level " +
      'markups use it; a save stores it unless a cost is typed. stockAvg is shown beside it.',
  })
  cardCost!: number;
  @ApiProperty({ nullable: true, type: String }) profitType!: string | null;
  @ApiProperty() roundOff!: number;
  @ApiProperty() minPrice!: number;
  @ApiProperty({ type: QtyRatesUnitLevelDto, isArray: true }) levels!: QtyRatesUnitLevelDto[];
  @ApiProperty({
    description: 'rights.editCard — a cost is typed on every row, whatever the tracking (2026-12-21).',
  })
  costEditable!: boolean;
  @ApiProperty({
    description:
      'rights.editCard and the item is not kept by MRP (item.trackMrp false) — an MRP bucket row ' +
      "never; an MRP-kept item's main row neither (2026-12-21).",
  })
  mrpEditable!: boolean;
  @ApiProperty({ nullable: true, type: String, format: 'date' }) scheduledFrom!: string | null;
}

/** One slab of menu 244: the /item-qty-prices/get payload + the S3 flag (2026-12-03). */
export class QtyRatesSlabDto extends ItemQtyPricePayloadDto {
  @ApiProperty({
    description:
      'True when the slab belongs to a company other than the request companyId — its ' +
      "iqp_company_id, else (company blank) its branch's company (review R1): shown read-only; a " +
      'save or delete of it is 403 AUTH_COMPANY_NOT_ALLOWED (rule OTHER_COMPANY_SLAB). False for ' +
      'this company and for company-blank, branch-blank (every company) slabs.',
  })
  iqp_other_company!: boolean;
}

export class QtyRatesViewDto {
  @ApiProperty({ type: QtyRatesItemDto }) item!: QtyRatesItemDto;
  @ApiProperty({ type: QtyRatesRightsDto }) rights!: QtyRatesRightsDto;
  @ApiProperty({ enum: ['restrict', 'warning', 'allow'] }) belowCostPolicy!: string;
  @ApiProperty({ format: 'date' }) today!: string;
  @ApiProperty({ type: QtyRatesLevelDto, isArray: true }) levels!: QtyRatesLevelDto[];
  @ApiProperty({ type: QtyRatesUnitDto, isArray: true }) units!: QtyRatesUnitDto[];
  @ApiProperty({ type: QtyRatesSlabDto, isArray: true }) slabs!: QtyRatesSlabDto[];
}

export class QtyRatesProblemDto {
  @ApiProperty({ enum: ['CARD', 'SLAB'] }) source!: string;
  @ApiProperty({ example: 'ITEM_QTY_PRICE_BELOW_COST' }) code!: string;
  @ApiProperty({ enum: ['REFUSE', 'ASK', 'INFO'] }) severity!: string;
  @ApiProperty({ nullable: true, type: Number }) lineNo!: number | null;
  @ApiProperty({ nullable: true, type: Number }) slabIndex!: number | null;
  @ApiProperty({ nullable: true, type: String }) iqpId!: string | null;
  @ApiProperty() uomId!: string;
  @ApiProperty({ nullable: true, type: String }) unitName!: string | null;
  @ApiProperty({ nullable: true, type: Number }) level!: number | null;
  @ApiProperty({ nullable: true, type: Number }) price!: number | null;
  @ApiProperty({ nullable: true, type: Number }) cost!: number | null;
  @ApiProperty() field!: string;
  @ApiProperty() message!: string;
}

export class QtyRatesSaveResultDto {
  @ApiProperty() needsConfirm!: boolean;
  @ApiPropertyOptional({
    nullable: true,
    type: Object,
    description: 'What POST /stock/price-bulk answers for the card rows; null with none.',
  })
  rates!: Record<string, unknown> | null;
  @ApiProperty({ type: QtyRatesSlabDto, isArray: true }) slabs!: QtyRatesSlabDto[];
  @ApiProperty({ type: String, isArray: true }) deletedSlabIds!: string[];
  @ApiProperty({ type: QtyRatesProblemDto, isArray: true }) problems!: QtyRatesProblemDto[];
  @ApiProperty({ enum: ['restrict', 'warning', 'allow'] }) belowCostPolicy!: string;
}

export class QtyRatesViewSuccessDto {
  @ApiProperty({ example: true }) success!: boolean;
  @ApiProperty() message!: string;
  @ApiProperty({ type: QtyRatesViewDto }) data!: QtyRatesViewDto;
}

export class QtyRatesSaveSuccessDto {
  @ApiProperty({ example: true }) success!: boolean;
  @ApiProperty() message!: string;
  @ApiProperty({ type: QtyRatesSaveResultDto }) data!: QtyRatesSaveResultDto;
}
