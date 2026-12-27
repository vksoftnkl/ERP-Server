import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, Matches, Min, ValidateNested } from 'class-validator';
import { NullableInteger, OptionalUuid, RequiredInteger, RequiredUuid, SkipOnNullish, TrimmedString } from 'src/common/dto/dtoDecorators';
import { MOBILE_DEVICE_UID_MAX_LENGTH } from '../../item/dto/mobile-item.dto';

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const MAX_ITEMS = 100;

/** GET /mobile/meat-count/open */
export class MobileMeatCountOpenQueryDto {
  @ApiProperty({ maxLength: MOBILE_DEVICE_UID_MAX_LENGTH, description: "The phone's registered device uid, as /mobile/cleaning/open." })
  @TrimmedString(MOBILE_DEVICE_UID_MAX_LENGTH)
  @IsNotEmpty()
  deviceUid!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'The branch picked on the phone; read only when the login has no branch of its own.' })
  @OptionalUuid()
  branchId?: string;
}

/** One counted item. birds and kg both null = not counted; 0 = nothing left. */
export class MobileMeatCountLineDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  itemId!: string;

  @ApiPropertyOptional({ nullable: true, minimum: 0, description: 'Birds. Not read on meat.' })
  @NullableInteger(0)
  birds?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 0, description: 'Up to 3 decimals. Null on a bird with birds = birds x the last receipt\'s kg a bird.' })
  @IsOptional()
  @SkipOnNullish()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  kg?: number | null;

  @ApiPropertyOptional({ description: 'The kg was typed off a scale: only then is the kg a bird checked against the item card.' })
  @IsOptional()
  @IsBoolean()
  weighed?: boolean;
}

/** Dead birds found while counting: a Damage write-off of its own (menu 264), with its own id. */
export class MobileMeatCountDeadDto {
  @ApiProperty({ format: 'uuid', description: "The phone's own id of this entry (uuidv7), another one than the count's." })
  @RequiredUuid()
  clientUuid!: string;

  @ApiProperty({ format: 'uuid', description: 'The live bird.' })
  @RequiredUuid()
  itemId!: string;

  @ApiProperty({ minimum: 1 })
  @RequiredInteger(1)
  birds!: number;

  @ApiPropertyOptional({ nullable: true, minimum: 0.001, description: 'Null = birds x the last receipt\'s kg a bird.' })
  @IsOptional()
  @SkipOnNullish()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  kg?: number | null;
}

/** POST /mobile/meat-count/save: one count of one godown with its dead birds, saved and posted as one. */
export class MobileMeatCountSaveDto {
  @ApiProperty({ maxLength: MOBILE_DEVICE_UID_MAX_LENGTH, description: "The phone's registered device uid: the number series." })
  @TrimmedString(MOBILE_DEVICE_UID_MAX_LENGTH)
  @IsNotEmpty()
  deviceUid!: string;

  @ApiProperty({ format: 'uuid', description: "The phone's own id of this count (uuidv7). Sent again, it answers the count already posted; nothing is written twice." })
  @RequiredUuid()
  clientUuid!: string;

  @ApiProperty({ format: 'uuid', description: 'As /open answered when it was counted.' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'As /open answered when it was counted.' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ example: '2026-12-24', description: "The phone's business day. The server saves the business day of the count's own time." })
  @TrimmedString(10)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'docDate must be YYYY-MM-DD' })
  docDate!: string;

  @ApiProperty({ example: '2026-12-24T13:42:00+05:30', description: "When Save was pressed, on the phone's clock." })
  @Matches(ISO_TIME, { message: 'entryAt must be an ISO time with its offset' })
  entryAt!: string;

  @ApiProperty({ example: '2026-12-24T13:55:10+05:30', description: "Now on the phone's clock, set at every send, a resend too." })
  @Matches(ISO_TIME, { message: 'sentAt must be an ISO time with its offset' })
  sentAt!: string;

  @ApiProperty({ enum: [1, 2], description: '1 = shift change, 2 = night.' })
  @IsIn([1, 2])
  countShift!: 1 | 2;

  @ApiProperty({ format: 'uuid', description: 'The godown counted. Birds and meat kept apart are one count each.' })
  @RequiredUuid()
  godownId!: string;

  @ApiProperty({ type: MobileMeatCountLineDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(MAX_ITEMS)
  @ArrayUnique((l: MobileMeatCountLineDto) => l?.itemId, { message: 'lines must name each item once' })
  @ValidateNested({ each: true })
  @Type(() => MobileMeatCountLineDto)
  lines!: MobileMeatCountLineDto[];

  @ApiPropertyOptional({ type: MobileMeatCountDeadDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ITEMS)
  @ArrayUnique((d: MobileMeatCountDeadDto) => d?.clientUuid, { message: 'dead must carry its own clientUuid each' })
  @ValidateNested({ each: true })
  @Type(() => MobileMeatCountDeadDto)
  dead?: MobileMeatCountDeadDto[] | null;

  @ApiPropertyOptional({ description: 'Post past MEAT_COUNT_KG_OUTSIDE.' })
  @IsOptional()
  @IsBoolean()
  confirmKgPerBird?: boolean;

  @ApiPropertyOptional({
    description: 'false = ask (409 MEAT_COUNT_DEAD_ALREADY_ENTERED) when dead birds of the item were entered since its last count; true = these are other ones. Left out = not asked: app 1.1.0 does not know the question.',
  })
  @IsOptional()
  @IsBoolean()
  confirmDeadAgain?: boolean;
}
