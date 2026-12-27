import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsNumber, IsOptional, Matches, Min } from 'class-validator';
import { NullableDateString, NullableStringStrict, NullableUuid, RequiredInteger, RequiredUuid, TrimmedString } from 'src/common/dto/dtoDecorators';
import { MOBILE_DEVICE_UID_MAX_LENGTH } from '../../item/dto/mobile-item.dto';

/** POST /mobile/yield-test/save: a few birds weighed alive and cleaned. Its Shop inward and its cleaning, saved and posted as one. */
export class MobileYieldTestSaveDto {
  @ApiProperty({ maxLength: MOBILE_DEVICE_UID_MAX_LENGTH, description: "The phone's registered device uid: the number series." })
  @TrimmedString(MOBILE_DEVICE_UID_MAX_LENGTH)
  @IsNotEmpty()
  deviceUid!: string;

  @ApiProperty({ format: 'uuid', description: "The phone's own id of the test (uuidv7) = its cleaning. Sent again, it answers the test already posted; nothing is written twice." })
  @RequiredUuid()
  clientUuid!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: "The phone's own id of the test's Shop inward. Null in a shop with one live item; else sent with fromItemId." })
  @NullableUuid()
  inwardUuid?: string | null;

  @ApiProperty({ format: 'uuid', description: 'As /mobile/cleaning/open answered when it was typed.' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'As /mobile/cleaning/open answered when it was typed.' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ example: '2026-12-24', description: 'The business day of the test. Up to system.mobile_doc_max_days (7) back.' })
  @TrimmedString(10)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'docDate must be YYYY-MM-DD' })
  docDate!: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, description: "When Save was pressed, on the phone's clock." })
  @NullableDateString()
  entryAt?: string | null;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, description: "Now on the phone's clock, set at every send, a resend too." })
  @NullableDateString()
  sentAt?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Where the birds come from: inwards[].fromItemId. Null in a shop with one live item.' })
  @NullableUuid()
  fromItemId?: string | null;

  @ApiProperty({ format: 'uuid', description: 'The live item the meat is made from: setup.items[].inputItemId.' })
  @RequiredUuid()
  birdItemId!: string;

  @ApiProperty({ format: 'uuid', description: 'The meat: setup.items[].itemId.' })
  @RequiredUuid()
  meatItemId!: string;

  @ApiProperty({ format: 'uuid', description: 'Who did the test (employee_master.emp_id), an active person of the shop.' })
  @RequiredUuid()
  empId!: string;

  @ApiProperty({ minimum: 1 })
  @RequiredInteger(1)
  birds!: number;

  @ApiProperty({ minimum: 0.001, description: 'On the scale, up to 3 decimals.' })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  liveKg!: number;

  @ApiProperty({ minimum: 0.001, description: 'On the scale, up to 3 decimals. Below liveKg.' })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  meatKg!: number;

  @ApiProperty({ format: 'uuid', description: 'Where the birds are.' })
  @RequiredUuid()
  fromGodownId!: string;

  @ApiProperty({ format: 'uuid', description: 'Where the meat goes.' })
  @RequiredUuid()
  toGodownId!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 250 })
  @NullableStringStrict(250)
  notes?: string | null;

  @ApiPropertyOptional({ description: 'Post past SCV_COUNT_KG_OUTSIDE, on both papers.' })
  @IsOptional()
  @IsBoolean()
  confirmKgPerBird?: boolean;

  @ApiPropertyOptional({ description: 'Post past SCV_LOSS_ABOVE_ALLOWED.' })
  @IsOptional()
  @IsBoolean()
  confirmAboveLoss?: boolean;

  @ApiPropertyOptional({ description: 'Post past SCV_PRICE_BELOW_COST.' })
  @IsOptional()
  @IsBoolean()
  confirmBelowCost?: boolean;
}
