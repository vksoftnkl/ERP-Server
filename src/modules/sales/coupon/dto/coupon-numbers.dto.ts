import { IsNotEmpty } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  NullableUuid,
  RequiredInteger,
  RequiredUuid,
  TrimmedString,
} from 'src/common/dto/dtoDecorators';

export class CouponRangeDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  lcb_id!: string;

  @ApiProperty({ minimum: 1, example: 1001 })
  @RequiredInteger(1, 999999999)
  from_no!: number;

  @ApiProperty({ minimum: 1, example: 1500 })
  @RequiredInteger(1, 999999999)
  to_no!: number;
}

export class GiveCouponsDto extends CouponRangeDto {
  @ApiPropertyOptional({ type: String, nullable: true, description: 'sales.customers(cus_id)' })
  @NullableUuid()
  cust_id?: string | null;
}

export class BlockCouponsDto extends CouponRangeDto {
  @ApiProperty({ maxLength: 250, example: 'Bundle lost' })
  @TrimmedString(250)
  @IsNotEmpty()
  reason!: string;
}
