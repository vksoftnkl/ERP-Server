import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNumber, Min, ValidateIf } from 'class-validator';
import { toNullableNumberStrict } from 'src/common/dto/DtoTransforms';
import {
  NullableNumber,
  NullableUuid,
  OptionalBoolean,
  NullableString,
  OptionalUuid,
} from 'src/common/dto/dtoDecorators';
export class SaveSaleFreightChargeDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'When provided, request updates the existing sale freight charge',
  })
  @OptionalUuid()
  frId?: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  frCompanyId?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  frBranchId?: string | null;
  @ApiPropertyOptional({ nullable: true, default: 0 })
  @NullableNumber()
  frFromKm?: number | null;
  @ApiPropertyOptional({ nullable: true, default: 0 })
  @NullableNumber()
  frToKm?: number | null;
  @ApiPropertyOptional({ nullable: true, default: 0 })
  @NullableNumber()
  frFromWeight?: number | null;
  @ApiPropertyOptional({ nullable: true, default: 0 })
  @NullableNumber()
  frToWeight?: number | null;
  @ApiPropertyOptional({ nullable: true, default: 0 })
  @NullableNumber()
  frFreightChrg?: number | null;
  /** Required on a new row (every new row is a ₹-a-kg band); on an edit, left out or null = kept. */
  @ApiPropertyOptional({
    minimum: 0,
    example: 0.5,
    description:
      'Rs a kg. Required on a new row; the weights and frFreightChrg of such a row are stored 0. ' +
      'On an edit, left out or null = unchanged (an old per-bag row stays one)',
  })
  @Transform(({ value }) => toNullableNumberStrict(value))
  @ValidateIf(
    (dto: SaveSaleFreightChargeDto, value: unknown) =>
      !dto.frId || (value !== undefined && value !== null),
  )
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  frRatePerKg?: number | null;
  @ApiPropertyOptional({ default: true })
  @OptionalBoolean()
  frIsActive?: boolean;
  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @NullableString(100)
  frCreatedBy?: string | null;
  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @NullableString(100)
  frModifiedBy?: string | null;
}
