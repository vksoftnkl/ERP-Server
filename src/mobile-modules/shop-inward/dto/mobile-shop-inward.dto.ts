import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, Matches, Min } from 'class-validator';
import { NullableDateString, NullableInteger, NullableStringStrict, NullableUuid, RequiredUuid, SkipOnNullish, TrimmedString } from 'src/common/dto/dtoDecorators';
import { MOBILE_DEVICE_UID_MAX_LENGTH } from '../../item/dto/mobile-item.dto';

/** POST /mobile/shop-inward/save: birds from the store item into the cutting item, or back, saved and posted. */
export class MobileShopInwardSaveDto {
  @ApiProperty({ maxLength: MOBILE_DEVICE_UID_MAX_LENGTH, description: "The phone's registered device uid: the number series." })
  @TrimmedString(MOBILE_DEVICE_UID_MAX_LENGTH)
  @IsNotEmpty()
  deviceUid!: string;

  @ApiProperty({ format: 'uuid', description: "The phone's own id of this inward (uuidv7). Sent again, it answers the one already posted; nothing is written twice." })
  @RequiredUuid()
  clientUuid!: string;

  @ApiProperty({ format: 'uuid', description: 'As /mobile/cleaning/open answered when it was typed.' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'As /mobile/cleaning/open answered when it was typed.' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ example: '2026-12-24', description: 'The business day it was moved. Up to system.mobile_doc_max_days (7) back.' })
  @TrimmedString(10)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'docDate must be YYYY-MM-DD' })
  docDate!: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, description: "When Save was pressed, on the phone's clock." })
  @NullableDateString()
  entryAt?: string | null;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, description: "Now on the phone's clock, set at every send, a resend too." })
  @NullableDateString()
  sentAt?: string | null;

  @ApiProperty({ enum: ['INWARD', 'OUTWARD'], description: 'INWARD = store to cutting. OUTWARD = back to the store; fromItemId and toItemId are not turned round.' })
  @IsIn(['INWARD', 'OUTWARD'])
  type!: 'INWARD' | 'OUTWARD';

  @ApiProperty({ format: 'uuid', description: 'inwards[].fromItemId of /mobile/cleaning/open: the store bird, for both types.' })
  @RequiredUuid()
  fromItemId!: string;

  @ApiProperty({ format: 'uuid', description: 'inwards[].toItemId of /mobile/cleaning/open: the cutting bird, for both types.' })
  @RequiredUuid()
  toItemId!: string;

  @ApiProperty({ format: 'uuid', description: 'Both items are in this godown.' })
  @RequiredUuid()
  godownId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Who took the birds (employee_master.emp_id). Missing = 422 SCV_CLEANED_BY_REQUIRED.' })
  @NullableUuid()
  empId?: string | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, description: 'Missing or 0 = 422 SCV_COUNT_REQUIRED.' })
  @NullableInteger(0)
  birds?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, description: 'On the scale, up to 3 decimals. Missing or 0 = 422 SHOP_INWARD_KG_REQUIRED.' })
  @IsOptional()
  @SkipOnNullish()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  kg?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 250 })
  @NullableStringStrict(250)
  notes?: string | null;

  @ApiPropertyOptional({ description: 'Post past SCV_COUNT_KG_OUTSIDE.' })
  @IsOptional()
  @IsBoolean()
  confirmKgPerCount?: boolean;
}
