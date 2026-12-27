import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsNumber, IsOptional, Matches, Min } from 'class-validator';
import { NullableStringStrict, RequiredInteger, RequiredUuid, SkipOnNullish, TrimmedString } from 'src/common/dto/dtoDecorators';
import { MOBILE_DEVICE_UID_MAX_LENGTH } from '../../item/dto/mobile-item.dto';

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** POST /mobile/mortality/save: dead birds of one item in one godown, saved and posted. */
export class MobileMortalitySaveDto {
  @ApiProperty({ maxLength: MOBILE_DEVICE_UID_MAX_LENGTH, description: "The phone's registered device uid: the number series." })
  @TrimmedString(MOBILE_DEVICE_UID_MAX_LENGTH)
  @IsNotEmpty()
  deviceUid!: string;

  @ApiProperty({ format: 'uuid', description: "The phone's own id of this entry (uuidv7). Sent again, it answers the one already posted; nothing is written twice." })
  @RequiredUuid()
  clientUuid!: string;

  @ApiProperty({ format: 'uuid', description: 'As /open answered when it was typed.' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'As /open answered when it was typed.' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ example: '2026-12-24', description: "The phone's business day. The server saves the business day of the entry's own time." })
  @TrimmedString(10)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'docDate must be YYYY-MM-DD' })
  docDate!: string;

  @ApiProperty({ example: '2026-12-24T11:40:00+05:30', description: "When Save was pressed, on the phone's clock." })
  @Matches(ISO_TIME, { message: 'entryAt must be an ISO time with its offset' })
  entryAt!: string;

  @ApiProperty({ example: '2026-12-24T11:41:10+05:30', description: "Now on the phone's clock, set at every send, a resend too." })
  @Matches(ISO_TIME, { message: 'sentAt must be an ISO time with its offset' })
  sentAt!: string;

  @ApiProperty({ format: 'uuid', description: 'The live bird.' })
  @RequiredUuid()
  itemId!: string;

  @ApiProperty({ format: 'uuid', description: 'Where they were.' })
  @RequiredUuid()
  godownId!: string;

  @ApiProperty({ minimum: 1 })
  @RequiredInteger(1)
  birds!: number;

  @ApiPropertyOptional({ nullable: true, minimum: 0.001, description: 'The kg the phone showed or the one typed. Null = birds x the last receipt\'s kg a bird.' })
  @IsOptional()
  @SkipOnNullish()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  kg?: number | null;

  @ApiProperty({ format: 'uuid', description: 'reasons[].reasonId of /open.' })
  @RequiredUuid()
  reasonId!: string;

  @ApiPropertyOptional({ nullable: true, maxLength: 250, description: 'Needed when the reason says so (needsNote).' })
  @NullableStringStrict(250)
  note?: string | null;

  @ApiPropertyOptional({ description: 'Post past MEAT_COUNT_KG_OUTSIDE.' })
  @IsOptional()
  @IsBoolean()
  confirmKgPerCount?: boolean;
}
