import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Max } from 'class-validator';
import { NullableNumber, OptionalUuid, RequiredUuid } from 'src/common/dto/dtoDecorators';
import { MESSAGE_KEYS, type MessageKey } from './coupon-message';
import { QUICK_REASONS, type QuickReason } from './quick-coupon.types';

/** What the money columns behind a coupon hold with room to spare. */
const MOST = 999_999_999;

export class QuickCouponDefaultsQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'sales.customers(cus_id)' })
  @OptionalUuid()
  custId?: string;
}

export class QuickCouponGetQueryDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  couponId!: string;

  @ApiPropertyOptional({
    enum: MESSAGE_KEYS,
    description: 'Which wording to answer; without it, the one that fits the reason',
  })
  @IsOptional()
  @IsIn(MESSAGE_KEYS)
  messageKey?: MessageKey;
}

export class SendQuickCouponDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  couponId!: string;

  @ApiProperty({ enum: MESSAGE_KEYS, description: 'The wording on the screen' })
  @IsIn(MESSAGE_KEYS)
  messageKey!: MessageKey;
}

/** The amounts and days are judged by the service, so a wrong one is worded for the user (QCPN_*). */
export class MakeQuickCouponDto {
  @ApiProperty({
    format: 'uuid',
    description: "Made by the window when it opens; becomes the coupon's own id",
  })
  @RequiredUuid()
  couponId!: string;

  @ApiProperty({ format: 'uuid', description: 'sales.customers(cus_id)' })
  @RequiredUuid()
  custId!: string;

  @ApiProperty({ type: Number, example: 100 })
  @NullableNumber()
  @Max(MOST)
  amount?: number | null;

  @ApiProperty({ type: Number, example: 500 })
  @NullableNumber()
  @Max(MOST)
  minBill?: number | null;

  @ApiProperty({ type: Number, minimum: 1, maximum: 365, example: 15 })
  @NullableNumber()
  days?: number | null;

  @ApiProperty({ enum: QUICK_REASONS })
  @IsIn(QUICK_REASONS)
  reason!: QuickReason;

  @ApiProperty({ enum: MESSAGE_KEYS })
  @IsIn(MESSAGE_KEYS)
  messageKey!: MessageKey;
}
