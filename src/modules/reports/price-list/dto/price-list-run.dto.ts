import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
  IsUUID,
} from 'class-validator';
import {
  NullableUuid,
  OptionalQueryInt,
  RequiredUuid,
} from 'src/common/dto/dtoDecorators';
import { DEFAULT_LIMIT, MAX_LIMIT } from '../price-list.rules';
import {
  CHANGED_SINCE_MODES,
  GROUP_BY_CHOICES,
  NO_PRICE_CHOICES,
  PAPER_CHOICES,
  SHOW_CHOICES,
  UNITS_CHOICES,
  type ChangedSinceMode,
  type GroupByChoice,
  type NoPriceChoice,
  type PaperChoice,
  type ShowChoice,
  type UnitsChoice,
} from '../types/price-list.types';

/**
 * Price List (menu 317) — the run, rows, item and export keys (plan §5.2).
 * A malformed key (a non-uuid id, a date that is not a calendar date, an
 * unknown choice, an undeclared key) is the house ValidationPipe's 400; what
 * needs the database — and the greeting / message lengths, which have their
 * own code — is a coded PRICE_LIST_* from the service.
 */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const upper = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const lowerIds = ({ value }: { value: unknown }): unknown =>
  Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v)) : value;

/** Loose bound only: the service refuses > 200 / 400 with PRICE_LIST_TEXT_TOO_LONG. */
const TEXT_GUARD = 4000;

/** A YYYY-MM-DD calendar date, or null / absent. */
export const NullableDay = (name: string) =>
  applyDecorators(
    IsOptional(),
    ValidateIf((_: unknown, v: unknown) => v !== null && v !== undefined),
    Matches(DATE_PATTERN, { message: `${name} must be YYYY-MM-DD` }),
    IsISO8601({ strict: true, strictSeparator: true }, { message: `${name} must be a calendar date` }),
  );

/** `/options` — the company and the branch. */
export class PriceListOptionsDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'branch_master.br_comp_id must be companyId.' })
  @RequiredUuid()
  branchId!: string;
}

export class PriceListChangedSinceDto {
  @ApiProperty({ enum: CHANGED_SINCE_MODES, default: 'NONE' })
  @Transform(upper)
  @IsIn(CHANGED_SINCE_MODES)
  mode!: ChangedSinceMode;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-01', description: 'Needed with mode DATE (ignored otherwise); not after today.' })
  @ValidateIf((o: PriceListChangedSinceDto, v: unknown) => o.mode === 'DATE' || (v !== null && v !== undefined))
  @Matches(DATE_PATTERN, { message: 'changedSince.date must be YYYY-MM-DD (needed with mode DATE)' })
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'changedSince.date must be a calendar date' })
  date?: string | null;
}

export class PriceListColumnsDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  mrp?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  gst?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  offers?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Shown only with OVERRIDE on 317.' })
  @IsOptional()
  @IsBoolean()
  costMin?: boolean;
}

export class PriceListPrintChoicesDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  qtyOffers?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  schemes?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  itemCode?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  newPagePerGroup?: boolean;

  @ApiPropertyOptional({ nullable: true, description: 'null = from the customer\'s message language.' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsBoolean()
  tamil?: boolean | null;
}

/** `POST /price-list/run` — Show. Every key but companyId / branchId has a default. */
export class PriceListRunDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiPropertyOptional({ example: '2026-12-14', description: 'Default today (IST); never in the past.' })
  @NullableDay('asOn')
  asOn?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'A customer (sales.customers.cus_id); null = General.' })
  @NullableUuid()
  customerId?: string | null;

  @ApiPropertyOptional({ enum: UNITS_CHOICES, default: 'TWO' })
  @IsOptional()
  @Transform(upper)
  @IsIn(UNITS_CHOICES)
  units?: UnitsChoice;

  @ApiPropertyOptional({ enum: PAPER_CHOICES, default: 'STANDARD' })
  @IsOptional()
  @Transform(upper)
  @IsIn(PAPER_CHOICES)
  paper?: PaperChoice;

  @ApiPropertyOptional({ default: false, description: 'Read In hand / Ordered / Available.' })
  @IsOptional()
  @IsBoolean()
  stock?: boolean;

  @ApiPropertyOptional({ type: [String], description: 'Item groups, each with its subtree.' })
  @IsOptional()
  @Transform(lowerIds)
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  groupIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(lowerIds)
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  brandIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(lowerIds)
  @IsArray()
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  categoryIds?: string[];

  @ApiPropertyOptional({ enum: GROUP_BY_CHOICES, default: 'GROUP' })
  @IsOptional()
  @Transform(upper)
  @IsIn(GROUP_BY_CHOICES)
  groupBy?: GroupByChoice;

  @ApiPropertyOptional({ default: true, description: 'Only products with the Price-list tick.' })
  @IsOptional()
  @IsBoolean()
  priceListOnly?: boolean;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Narrows In hand only.' })
  @NullableUuid()
  godownId?: string | null;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  withGst?: boolean;

  @ApiPropertyOptional({ enum: NO_PRICE_CHOICES, default: 'LEAVE_OUT' })
  @IsOptional()
  @Transform(upper)
  @IsIn(NO_PRICE_CHOICES)
  noPrice?: NoPriceChoice;

  @ApiPropertyOptional({ type: PriceListChangedSinceDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PriceListChangedSinceDto)
  changedSince?: PriceListChangedSinceDto;

  @ApiPropertyOptional({ default: false, description: 'With Changed since: only the changed products.' })
  @IsOptional()
  @IsBoolean()
  onlyChanged?: boolean;

  @ApiPropertyOptional({ type: PriceListColumnsDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PriceListColumnsDto)
  columns?: PriceListColumnsDto;

  @ApiPropertyOptional({ type: [Number], nullable: true, description: 'Standard paper levels; null = every switched-on level.' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsArray()
  @ArrayMaxSize(4)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(99, { each: true })
  paperLevelIds?: number[] | null;

  @ApiPropertyOptional({ nullable: true, description: 'Compact paper level; null = the first switched-on level.' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsInt()
  @Min(1)
  @Max(99)
  compactLevelId?: number | null;

  @ApiPropertyOptional({ type: PriceListPrintChoicesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PriceListPrintChoicesDto)
  print?: PriceListPrintChoicesDto;

  @ApiPropertyOptional({ nullable: true, maxLength: 200 })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(TEXT_GUARD)
  greeting?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 400 })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(TEXT_GUARD)
  message?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-31', description: 'Not before As on.' })
  @NullableDay('validUntil')
  validUntil?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'The template the choices came from (kept on the Sent row).' })
  @NullableUuid()
  templateId?: string | null;

  @ApiPropertyOptional({ default: DEFAULT_LIMIT, maximum: MAX_LIMIT })
  @OptionalQueryInt(1, MAX_LIMIT)
  limit?: number;
}

/** `GET /price-list/rows`. */
export class PriceListRowsDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  runId!: string;

  @ApiPropertyOptional({ default: 1 })
  @OptionalQueryInt(1, 1_000_000)
  page?: number;

  @ApiPropertyOptional({ default: DEFAULT_LIMIT, maximum: MAX_LIMIT })
  @OptionalQueryInt(1, MAX_LIMIT)
  limit?: number;

  @ApiPropertyOptional({ enum: SHOW_CHOICES, default: 'ALL' })
  @IsOptional()
  @Transform(upper)
  @IsIn(SHOW_CHOICES)
  show?: ShowChoice;

  @ApiPropertyOptional({ description: 'Code, name or Tamil name contains.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  find?: string;
}

/** `GET /price-list/item`. */
export class PriceListItemDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  runId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  itemId!: string;
}

/** `GET /price-list/export`. */
export class PriceListExportDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  runId!: string;
}
