import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NullableNumber, NullableStringStrict, TrimmedString } from 'src/common/dto/dtoDecorators';
import { IsNotEmpty } from 'class-validator';

/** A coupon on the bill, by its number. The server works out what it gives. */
export class SaveBillCouponDto {
  @ApiProperty({ maxLength: 40, example: 'PG1002-7K4X' })
  @TrimmedString(40)
  @IsNotEmpty()
  lcpCode!: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'coupons[].amount of /bills/coupon-check. A save compares it with what the coupon gives now and refuses with ' +
      'SALES_COUPON_CHANGED when they differ. Not needed for the check itself, nor for a free item.',
  })
  @NullableNumber(0)
  amount?: string | number | null;

  @ApiPropertyOptional({
    nullable: true,
    readOnly: true,
    description: 'Echo of /bills/get. Ignored',
  })
  @NullableStringStrict(150)
  lcbName?: string | null;
}
