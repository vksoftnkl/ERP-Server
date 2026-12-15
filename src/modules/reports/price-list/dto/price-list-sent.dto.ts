import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  NullableUuid,
  OptionalQueryInt,
  OptionalUuid,
  RequiredUuid,
} from 'src/common/dto/dtoDecorators';
import { NullableDay } from './price-list-run.dto';

const upper = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const lower = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const Nullable = () => ValidateIf((_: unknown, v: unknown) => v !== null && v !== undefined);

/** `GET /price-list/send/customers` — grid 240 (the Send popup's customer list). */
export class PriceListSendCustomersQueryDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Checked against the company; the list is the company\'s.' })
  @OptionalUuid()
  branchId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @OptionalUuid()
  customerId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'A customer group (cgr_id).' })
  @OptionalUuid()
  groupId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'An area (arm_id).' })
  @OptionalUuid()
  areaId?: string;

  @ApiPropertyOptional({ description: 'Name / area / group / number contains.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @OptionalQueryInt(1, 1_000_000)
  page?: number;

  @ApiPropertyOptional({ default: 200, maximum: 1000 })
  @OptionalQueryInt(1, 1000)
  limit?: number;
}

/** `POST /price-list/sent/record` — one Sent row after the chat opened. */
export class PriceListSentRecordDto {
  @ApiProperty({ format: 'uuid', description: 'The caller\'s own live run (410 otherwise).' })
  @RequiredUuid()
  runId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'The customer; null = a number typed for this send. A run made for a customer records only that ' +
      'customer (422 PRICE_LIST_SENT_OTHER_CUSTOMER): send the others the general list.',
  })
  @NullableUuid()
  customerId?: string | null;

  @ApiProperty({ example: '9876543210', description: 'Normalised to 91XXXXXXXXXX (PRICE_LIST_SENT_NUMBER_INVALID).' })
  @IsString()
  @MaxLength(40)
  number!: string;

  @ApiPropertyOptional({ enum: ['en', 'ta'], default: 'en' })
  @IsOptional()
  @Transform(lower)
  @IsIn(['en', 'ta'])
  lang?: string;

  @ApiPropertyOptional({ default: false, description: '"Same list for all (as on screen)".' })
  @IsOptional()
  @IsBoolean()
  sameList?: boolean;

  @ApiPropertyOptional({ nullable: true, minimum: 1 })
  @IsOptional()
  @Nullable()
  @IsInt()
  @Min(1)
  @Max(10_000)
  pageCount?: number | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 120 })
  @IsOptional()
  @Nullable()
  @IsString()
  @MaxLength(120)
  fileName?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 200 })
  @IsOptional()
  @Nullable()
  @IsString()
  @MaxLength(4000)
  greeting?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 400 })
  @IsOptional()
  @Nullable()
  @IsString()
  @MaxLength(4000)
  message?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'The chat text as sent (greeting first).' })
  @IsOptional()
  @Nullable()
  @IsString()
  @MaxLength(20_000)
  text?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  templateId?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 80 })
  @IsOptional()
  @Nullable()
  @IsString()
  @MaxLength(80)
  templateName?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'The counter; the login\'s device wins when it has one.' })
  @NullableUuid()
  deviceId?: string | null;
}

/** `GET /price-list/sent` — grid 238 (the Sent tab). */
export class PriceListSentQueryDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Absent = every branch.' })
  @OptionalUuid()
  branchId?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @NullableDay('from')
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-14' })
  @NullableDay('to')
  to?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @OptionalUuid()
  customerId?: string;

  @ApiPropertyOptional({ enum: ['CHAT', 'BUSINESS'] })
  @IsOptional()
  @Transform(upper)
  @IsIn(['CHAT', 'BUSINESS'])
  way?: string;

  @ApiPropertyOptional({ default: 1 })
  @OptionalQueryInt(1, 1_000_000)
  page?: number;

  @ApiPropertyOptional({ default: 200, maximum: 1000 })
  @OptionalQueryInt(1, 1000)
  limit?: number;
}

/** `GET /price-list/sent/get`. */
export class PriceListSentGetDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  sentId!: string;
}
