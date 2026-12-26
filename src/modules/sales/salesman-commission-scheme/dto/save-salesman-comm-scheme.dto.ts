import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import {
  NullableInteger,
  NullableString,
  NullableUpperMaxString,
  NullableUuid,
  RequiredInteger,
  RequiredUuid,
  SkipOnNullish,
  TrimmedString,
  UpperMaxString,
  toOptionalBoolean,
} from 'src/common/dto/dtoDecorators';
import { BASED_ON, type BasedOn } from '../types/salesman-comm-scheme-api.types';

/** What the client sent, before enableImplicitConversion turns "false" into true. */
const rawOf = (obj: unknown, key: string): unknown =>
  (obj as Record<string, unknown> | undefined)?.[key];

const RequiredBoolean = () =>
  applyDecorators(
    Transform(({ obj, key }) => toOptionalBoolean(rawOf(obj, key))),
    IsBoolean(),
  );

/** A real calendar day written YYYY-MM-DD. */
const RequiredDay = () =>
  ValidateBy({
    name: 'isDateString',
    validator: {
      validate: (v: unknown) => {
        if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
        const day = new Date(`${v}T00:00:00Z`);
        return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(v);
      },
      defaultMessage: () => '$property must be a date, YYYY-MM-DD',
    },
  });

/** A number kept as text, so it reaches numeric(18,n) exactly as typed: never rounded, never a float. */
const DecimalText = (places: number) =>
  applyDecorators(
    Transform(({ obj, key }) => {
      const v = rawOf(obj, key);
      if (v === undefined || v === null) return v;
      return (typeof v === 'number' ? String(v) : typeof v === 'string' ? v.trim() : v) || null;
    }),
    ValidateBy({
      name: 'isDecimal',
      validator: {
        validate: (v: unknown) =>
          typeof v === 'string' && new RegExp(`^-?\\d{1,14}(\\.\\d{1,${places}})?$`).test(v),
        defaultMessage: () => `$property must be a number with at most ${places} decimals`,
      },
    }),
  );
const NullableDecimalText = (places: number) =>
  applyDecorators(IsOptional(), DecimalText(places), SkipOnNullish());

export class SalesmanCommSchemeEmpDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  empId!: string;
}

export class SalesmanCommSchemeGroupDto {
  @ApiProperty({ example: 1, description: 'What rows[].groupSlno points to' })
  @RequiredInteger(1, 100_000)
  slno!: number;

  @ApiProperty({ example: '25 KG BAGS', maxLength: 100 })
  @TrimmedString(100)
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '40',
    description: 'Above 0',
  })
  @NullableDecimalText(3)
  targetQty?: string | null;

  @ApiProperty({ example: '500.00', description: 'Fixed amount for the month' })
  @DecimalText(2)
  commission!: string;
}

export class SalesmanCommSchemeRowDto {
  @ApiProperty({
    example: 1,
    description: 'The number on the screen; refusals name the row by it',
  })
  @RequiredInteger(1, 100_000)
  slno!: number;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description: 'Manual group only',
  })
  @NullableInteger(1)
  groupSlno?: number | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description: 'The item, brand, item group or section; not read for ALL',
  })
  @NullableUuid()
  targetId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description: 'item_unit_conversion.iuc_id. Needed for ITEM, not read otherwise',
  })
  @NullableUuid()
  itemUnitId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '0',
    description: 'Empty = 0',
  })
  @NullableDecimalText(3)
  from?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '100',
    description: 'Empty = no limit',
  })
  @NullableDecimalText(3)
  to?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    enum: ['QTY', 'AMOUNT', 'PROFIT'],
  })
  @NullableUpperMaxString(20)
  targetType?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '1.00' })
  @NullableDecimalText(4)
  commission?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    enum: ['PERCENT', 'AMOUNT'],
  })
  @NullableUpperMaxString(20)
  commissionType?: string | null;
}

/** The whole scheme, new or edited: what is not in the arrays is taken off the scheme. */
export class SaveSalesmanCommSchemeDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description: 'Empty = new',
  })
  @NullableUuid()
  schemeId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'As get answered it; edit only',
  })
  @NullableString(40)
  modifiedOn?: string | null;

  @ApiProperty({ maxLength: 100 })
  @NullableString(100)
  name?: string | null;

  @ApiProperty({ format: 'uuid', description: "The login's company" })
  @NullableUuid()
  companyId?: string | null;

  @ApiProperty({ example: '2026-12-01' })
  @RequiredDay()
  fromDate!: string;

  @ApiProperty({ example: '2027-03-31' })
  @RequiredDay()
  toDate!: string;

  @ApiProperty({ enum: BASED_ON })
  @UpperMaxString(10)
  @IsIn(BASED_ON)
  basedOn!: BasedOn;

  @ApiProperty()
  @RequiredBoolean()
  manualGroup!: boolean;

  @ApiProperty()
  @RequiredBoolean()
  isActive!: boolean;

  @ApiProperty({ type: SalesmanCommSchemeEmpDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => SalesmanCommSchemeEmpDto)
  salesmen?: SalesmanCommSchemeEmpDto[];

  @ApiPropertyOptional({
    type: SalesmanCommSchemeGroupDto,
    isArray: true,
    description: 'Read only with manualGroup',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ArrayUnique((g: SalesmanCommSchemeGroupDto | null) => g?.slno)
  @ValidateNested({ each: true })
  @Type(() => SalesmanCommSchemeGroupDto)
  groups?: SalesmanCommSchemeGroupDto[];

  @ApiProperty({ type: SalesmanCommSchemeRowDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => SalesmanCommSchemeRowDto)
  rows?: SalesmanCommSchemeRowDto[];
}
