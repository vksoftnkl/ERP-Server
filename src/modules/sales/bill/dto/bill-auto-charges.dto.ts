import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsIn, IsOptional, ValidateNested } from 'class-validator';
import {
  NullableInteger,
  NullableString,
  NullableStringStrict,
  NullableUuid,
  OptionalBoolean,
  RequiredNumber,
  RequiredUuid,
} from 'src/common/dto/dtoDecorators';
import { AUTO_ROLES, type AutoRole } from '../bill-auto-charges';

/** One line on screen, as `POST /bills/auto-charges` works it out. */
export class BillAutoChargeLineDto {
  @ApiPropertyOptional({
    maxLength: 60,
    nullable: true,
    description: "The screen's own key of the row, answered back; left out = the row's place (1…)",
  })
  @NullableString(60)
  key?: string | null;
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'The stored line (its kept kg and rates apply); null = a new line',
  })
  @NullableUuid()
  sbiId?: string | null;
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  sbiItemId!: string;
  @ApiProperty({ format: 'uuid', description: 'item_unit_conversion id, as on the bill line' })
  @RequiredUuid()
  sbiItemUnitId!: string;
  @ApiProperty({ example: '4', description: 'Free lines count too: the goods still travel' })
  @RequiredNumber()
  sbiBillQty!: string | number;
  @ApiPropertyOptional({
    maxLength: 30,
    nullable: true,
    description: 'The line’s source, as on /bills/create; left out = the stored line’s',
  })
  @NullableStringStrict(30)
  sbiSrcDocType?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbiSrcDocId?: string | null;
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'The order line or challan line: its order line’s saved freight / loading rate a unit is ' +
      'what the line is charged',
  })
  @NullableUuid()
  sbiSrcItemId?: string | null;
}

/** `POST /bills/auto-charges` (Sales Bill R3, addendum 2 §5.2). Writes nothing. */
export class BillAutoChargesDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  sbCompanyId!: string;
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  sbBranchId!: string;
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'The saved bill: its calc types and kept rates apply; null = a new bill',
  })
  @NullableUuid()
  sbId?: string | null;
  @ApiPropertyOptional({ nullable: true, example: '2026-2027' })
  @NullableStringStrict(9)
  sbAccYear?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbCustId?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbShipAddrId?: string | null;
  @ApiPropertyOptional({
    nullable: true,
    description: 'Taken but not used: freight and loading do not differ by price level',
  })
  @NullableInteger()
  sbPriceLevel?: number | null;
  @ApiPropertyOptional({ default: false })
  @OptionalBoolean()
  sbHasFreight?: boolean;
  @ApiPropertyOptional({ default: false })
  @OptionalBoolean()
  sbHasLoad?: boolean;
  @ApiPropertyOptional({ default: false })
  @OptionalBoolean()
  sbHasUnload?: boolean;
  @ApiPropertyOptional({
    enum: AUTO_ROLES,
    isArray: true,
    description:
      'Normally NOT sent: the route reads off the STORED bill which roles hold a row carried ' +
      'from an order charge (bills from before 23-12-2026). Send it only to narrow that: the ' +
      'roles whose carried row is still on the screen ([] = the user removed them all)',
  })
  @IsOptional()
  @IsArray()
  @IsIn(AUTO_ROLES, { each: true })
  carriedRoles?: AutoRole[];
  @ApiPropertyOptional({
    maxLength: 30,
    nullable: true,
    description:
      'The bill’s source, as on /bills/create. Taken, not used: the LINES’ sources say which ' +
      'order line each comes from',
  })
  @NullableStringStrict(30)
  sbSrcDocType?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbSrcDocId?: string | null;
  @ApiProperty({
    type: () => [BillAutoChargeLineDto],
    description:
      'In line order (sbiLineNo): the last freight line with weight takes the paisa left over',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BillAutoChargeLineDto)
  items!: BillAutoChargeLineDto[];
}
