import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDefined, ValidateIf, ValidateNested } from 'class-validator';
import {
  NullableDateString,
  NullableString,
  NullableStringStrict,
  OptionalInteger,
  OptionalNumber,
  OptionalQueryBoolean,
  OptionalTrimmedString,
  OptionalUuid,
  TrimmedString,
} from 'src/common/dto/dtoDecorators';
import { SavePromotionSchemeDto } from '../../promotion-scheme/dto/save-promotion-scheme.dto';
import {
  LCB_BELOW_COST,
  LCB_GIVE_BY,
  LCB_MEASURE_ON,
  LCB_PAID_BY,
  LCB_STATUSES,
} from '../utils/coupon.utils';

/** The part of the promotion scheme the Coupons screen fills; the rest the service sets itself. */
export class CouponRulesDto extends PickType(SavePromotionSchemeDto, [
  'prm_benefit',
  'prm_stack_mode',
  'prm_allow_with_manual_disc',
  'prm_bill_type',
  'prm_min_qty',
  'prm_price_level_id',
  'prm_max_uses_total',
  'prm_max_uses_per_cust',
  'prm_budget_amount',
  'prm_valid_from_time',
  'prm_valid_to_time',
  'prm_valid_weekdays',
  'prm_branch_scope',
  'prm_cust_scope',
  'prm_item_scope',
  'branches',
  'parties',
  'items',
  'slabs',
] as const) {}

/** One coupon with all its rules. Send lcb_id to update; on update only the keys present are written. */
export class SaveCouponDto {
  @ApiPropertyOptional({ description: 'Present = update, absent = create' })
  @OptionalUuid()
  lcb_id?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'rules.prm_modified_on as the screen read it; a different value now = someone else saved (409)',
  })
  @NullableStringStrict(40)
  expected_modified_on?: string | null;

  @ApiProperty({
    maxLength: 20,
    example: 'PONGAL27',
    description: 'A-Z, 0-9 and _; starts with a letter',
  })
  @ValidateIf((o: SaveCouponDto) => o.lcb_id === undefined || o.lcb_code !== undefined)
  @TrimmedString(20)
  lcb_code?: string;

  @ApiProperty({ maxLength: 150 })
  @ValidateIf((o: SaveCouponDto) => o.lcb_id === undefined || o.lcb_name !== undefined)
  @TrimmedString(150)
  lcb_name?: string;

  @ApiPropertyOptional({ enum: LCB_STATUSES, default: 'DRAFT' })
  @OptionalTrimmedString(10)
  lcb_status?: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 60 })
  @NullableString(60)
  lcb_season?: string | null;

  @ApiPropertyOptional({ minimum: 0 })
  @OptionalNumber(0)
  lcb_printing_cost?: number;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 500 })
  @NullableString(500)
  lcb_remarks?: string | null;

  @ApiPropertyOptional({ enum: LCB_MEASURE_ON })
  @OptionalTrimmedString(10)
  lcb_measure_on?: string;

  @ApiPropertyOptional({ default: true })
  @OptionalQueryBoolean()
  lcb_amount_with_gst?: boolean;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @OptionalInteger(1, 99)
  lcb_max_per_bill?: number;

  @ApiPropertyOptional({ minimum: 0, description: '0 = no limit' })
  @OptionalInteger(0)
  lcb_max_per_cust_day?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 100, description: '0 = no limit' })
  @OptionalNumber(0)
  lcb_max_perc_of_bill?: number;

  @ApiPropertyOptional({ enum: LCB_PAID_BY })
  @OptionalTrimmedString(10)
  lcb_paid_by?: string;

  @ApiPropertyOptional({ enum: LCB_BELOW_COST })
  @OptionalTrimmedString(10)
  lcb_below_cost?: string;

  @ApiProperty({ example: '2027-01-10' })
  @NullableDateString()
  lcb_valid_from?: string | null;

  @ApiProperty({ example: '2027-01-31' })
  @NullableDateString()
  lcb_valid_upto?: string | null;

  @ApiPropertyOptional({
    minimum: 0,
    description: 'Days from giving; 0 = only the last date counts',
  })
  @OptionalInteger(0, 3650)
  lcb_validity_days?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @OptionalInteger(0, 3650)
  lcb_starts_after_days?: number;

  @ApiPropertyOptional({ enum: LCB_GIVE_BY })
  @OptionalTrimmedString(10)
  lcb_give_by?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @OptionalNumber(0)
  lcb_give_bill_above?: number;

  @ApiPropertyOptional({ minimum: 0 })
  @OptionalNumber(0)
  lcb_give_every?: number;

  @ApiPropertyOptional({ minimum: 1 })
  @OptionalInteger(1, 999)
  lcb_give_max_per_bill?: number;

  @ApiPropertyOptional({ minimum: 0, description: '0 = no limit' })
  @OptionalInteger(0)
  lcb_give_max_per_cust?: number;

  @ApiPropertyOptional()
  @OptionalQueryBoolean()
  lcb_give_need_cust?: boolean;

  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableDateString()
  lcb_give_from?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableDateString()
  lcb_give_upto?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 10 })
  @NullableString(10)
  lcb_prefix?: string | null;

  @ApiProperty({ type: CouponRulesDto })
  @ValidateIf((o: SaveCouponDto) => o.lcb_id === undefined || o.rules !== undefined)
  @IsDefined()
  @ValidateNested()
  @Type(() => CouponRulesDto)
  rules?: CouponRulesDto;
}
