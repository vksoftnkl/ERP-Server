import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches, MinLength } from 'class-validator';
import {
  OptionalInteger,
  OptionalTrimmedString,
  OptionalUuid,
  RequiredUuid,
  TrimmedString,
} from 'src/common/dto/dtoDecorators';
import { STOCK_BUCKETS, type StockBucket } from '../../stock-voucher/types/stock-voucher.types';

const ACC_YEAR_PATTERN = /^\d{4}-\d{4}$/;

/**
 * The screens whose stock list is /pick-stock (GT-J07 / BO-I06, owner 13-12):
 * Stock Adjustment 264, Godown Transfer 41, Branch Outward 192. The picker is
 * judged on the View right of the one asking, so a Godown Transfer user needs
 * no Stock Adjustment row.
 */
export const PICK_STOCK_MENU_IDS = [264, 41, 192] as const;
export type PickStockMenuId = (typeof PICK_STOCK_MENU_IDS)[number];

export class StockAdjustmentScopeQueryDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ example: '2026-2027', minLength: 9, maxLength: 9 })
  @TrimmedString(9)
  @Matches(ACC_YEAR_PATTERN, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' })
  accYear!: string;
}

export class StockAdjustmentRefQueryDto extends StockAdjustmentScopeQueryDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  svhId!: string;
}

export class StockAdjustmentRefDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  svhId!: string;

  @ApiProperty({ example: '2026-2027', minLength: 9, maxLength: 9 })
  @TrimmedString(9)
  @Matches(ACC_YEAR_PATTERN, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' })
  accYear!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Falls back to the authenticated user.' })
  @OptionalUuid()
  userId?: string;
}

export class CancelStockAdjustmentDto extends StockAdjustmentRefDto {
  @ApiProperty({ minLength: 3, maxLength: 250, description: 'Why the document is being reversed.' })
  @TrimmedString(250)
  @MinLength(3, { message: 'reason must say something — at least 3 characters.' })
  reason!: string;
}

/** GET /stock/adjustment/pick-stock — the "pick stock from balance" picker. */
export class PickStockQueryDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  godownId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'One item, or every item in the godown.' })
  @OptionalUuid()
  itemId?: string;

  @ApiPropertyOptional({
    enum: STOCK_BUCKETS,
    description:
      'One bucket, or every bucket when absent — each row says its own `bucket`, so one call answers "where is this lot" across SALEABLE, DAMAGED and the rest.',
  })
  @IsOptional()
  @IsIn(STOCK_BUCKETS as readonly string[])
  bucket?: StockBucket;

  @ApiPropertyOptional({ maxLength: 100, description: 'Item name, item code or batch number, contains.' })
  @OptionalTrimmedString(100)
  search?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description:
      'Notes 151 #9 — EXACTLY this batch, matched as the lot key folds it (trimmed, upper-cased): the batch-label scan. One row back means the holding can be taken straight away; with `bucket` absent, one row per bucket the batch sits in.',
  })
  @OptionalTrimmedString(100)
  batchNo?: string;

  @ApiPropertyOptional({ default: 200, maximum: 1000 })
  @OptionalInteger(1, 1000)
  limit?: number;

  @ApiPropertyOptional({
    enum: PICK_STOCK_MENU_IDS,
    default: 264,
    description:
      'The screen asking, whose View right the picker is judged on (GT-J07 / BO-I06, 13-12): 264 Stock Adjustment (the default, absent), 41 Godown Transfer, 192 Branch Outward. Any other value is 400 VALIDATION_IS_IN. A refusal is 403 ADJ_RIGHT_VIEW on 264, TRF_RIGHT_VIEW on 41 / 192, naming the menu.',
  })
  @OptionalInteger()
  @IsIn(PICK_STOCK_MENU_IDS as readonly number[], {
    message: `menuId must be one of ${PICK_STOCK_MENU_IDS.join(', ')} (Stock Adjustment, Godown Transfer, Branch Outward)`,
  })
  menuId?: PickStockMenuId;
}
