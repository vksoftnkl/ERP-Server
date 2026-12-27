import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { Equals, IsDefined, IsString, Matches, Max, ValidateNested } from 'class-validator';
import { NullableNumber, OptionalUuid } from 'src/common/dto/dtoDecorators';
import { USED_AT } from './occasion-coupon.types';

/** What the money columns behind a coupon hold with room to spare. */
const MOST = 999_999_999;

/** The values are judged by the service, so a wrong or empty one is worded for the user (OCC_SETTING_WRONG). */
export class OccasionTermsDto {
  @ApiProperty({ type: Number, example: 100, description: '0 = no coupons for this occasion' })
  @NullableNumber()
  @Max(MOST)
  amount?: number | null;

  @ApiProperty({ type: Number, example: 1000 })
  @NullableNumber()
  @Max(MOST)
  minBill?: number | null;

  @ApiProperty({ type: Number, minimum: 0, maximum: 30, example: 7 })
  @NullableNumber()
  daysBefore?: number | null;

  @ApiProperty({ type: Number, minimum: 0, maximum: 60, example: 7 })
  @NullableNumber()
  daysAfter?: number | null;
}

export class SaveOccasionSettingsDto {
  @ApiProperty({ type: OccasionTermsDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => OccasionTermsDto)
  birthday!: OccasionTermsDto;

  @ApiProperty({ type: OccasionTermsDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => OccasionTermsDto)
  wedding!: OccasionTermsDto;

  @ApiProperty({ enum: USED_AT })
  @IsString()
  usedAt!: string;
}

export class PrepareOccasionCouponsDto {
  @ApiProperty({
    enum: [true],
    description:
      'Must be true: the call hands out coupons to customers, so an empty request must do nothing.',
  })
  // From the raw body: the pipe's implicit conversion makes "false", "no" and 1 a true.
  @Transform(({ obj }) => (obj as { give?: unknown }).give)
  @Equals(true)
  give!: boolean;

  @ApiProperty({
    description:
      '`toGive.token` of the /due the user confirmed. Anything changed since = OCC_CHANGED.',
  })
  @Matches(/^[0-9a-f]{64}$/)
  token!: string;
}

export class OccasionDueQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Only customers of this branch and of no branch. Absent = all.',
  })
  @OptionalUuid()
  branchId?: string;
}
