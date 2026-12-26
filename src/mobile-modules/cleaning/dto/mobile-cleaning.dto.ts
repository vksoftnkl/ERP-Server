import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, Matches } from 'class-validator';
import { NullableDateString, NullableNumber, OptionalUuid, RequiredInteger, RequiredNumber, RequiredUuid, TrimmedString } from 'src/common/dto/dtoDecorators';
import { MOBILE_DEVICE_UID_MAX_LENGTH } from '../../item/dto/mobile-item.dto';

/** GET /mobile/cleaning/open */
export class MobileCleaningOpenQueryDto {
  @ApiProperty({
    maxLength: MOBILE_DEVICE_UID_MAX_LENGTH,
    description: "The phone's registered device uid: the login's own branch on it is the one read (403 MOBILE_DEVICE_* otherwise).",
  })
  @TrimmedString(MOBILE_DEVICE_UID_MAX_LENGTH)
  @IsNotEmpty()
  deviceUid!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'The branch picked on the phone, of any active company; read only when the login has no branch of its own.' })
  @OptionalUuid()
  branchId?: string;
}

/** POST /mobile/cleaning/save: one cleaning, saved and posted. */
export class MobileCleaningSaveDto {
  @ApiProperty({ maxLength: MOBILE_DEVICE_UID_MAX_LENGTH, description: "The phone's registered device uid: the number series." })
  @TrimmedString(MOBILE_DEVICE_UID_MAX_LENGTH)
  @IsNotEmpty()
  deviceUid!: string;

  @ApiProperty({ format: 'uuid', description: "The phone's own id of this cleaning (uuidv7). Sent again, it answers the cleaning already posted; nothing is written twice." })
  @RequiredUuid()
  clientUuid!: string;

  @ApiProperty({ format: 'uuid', description: 'As /open answered when the cleaning was typed.' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'As /open answered when the cleaning was typed: another login on the phone since then does not move it.' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ example: '2026-12-25', description: 'The day it was cleaned. Up to system.mobile_doc_max_days (7) back; no Change date right needed.' })
  @TrimmedString(10)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'docDate must be YYYY-MM-DD' })
  docDate!: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, description: "When Save was pressed, on the phone's clock. With sentAt it gives the cleaning its own time; without both, the time it arrives." })
  @NullableDateString()
  entryAt?: string | null;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, description: "Now on the phone's clock, set at every send, a resend too." })
  @NullableDateString()
  sentAt?: string | null;

  @ApiProperty({ format: 'uuid', description: 'The meat made.' })
  @RequiredUuid()
  itemId!: string;

  @ApiProperty({ format: 'uuid', description: 'The live bird it is made from.' })
  @RequiredUuid()
  inputItemId!: string;

  @ApiProperty({ format: 'uuid', description: 'Cleaned by (employee_master.emp_id).' })
  @RequiredUuid()
  empId!: string;

  @ApiProperty({ minimum: 1 })
  @RequiredInteger(1)
  birds!: number;

  @ApiProperty({ minimum: 0.001 })
  @RequiredNumber(0.001)
  cleanedKg!: number;

  @ApiPropertyOptional({ nullable: true, minimum: 0, description: 'Only when the birds were weighed. Blank = birds x the last receipt\'s kg a bird.' })
  @NullableNumber(0)
  liveKg?: number | null;

  @ApiProperty({ format: 'uuid', description: 'Where the birds are.' })
  @RequiredUuid()
  fromGodownId!: string;

  @ApiProperty({ format: 'uuid', description: 'Where the meat goes.' })
  @RequiredUuid()
  toGodownId!: string;

  @ApiPropertyOptional({ description: 'Post past SCV_COUNT_KG_OUTSIDE.' })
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
