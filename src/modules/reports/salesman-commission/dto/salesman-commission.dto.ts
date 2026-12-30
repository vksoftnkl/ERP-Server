import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { NullableUuid } from 'src/common/dto/dtoDecorators';
import { CARD_SCHEME, LEFT_OUT_KINDS, type LeftOutKind } from '../types/salesman-commission.types';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])-01$/;
const UUID_OR_CARD = /^(CARD|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/** GET filters: the company in the query. */
export class SalesmanCommissionFilterDto {
  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: "The login's company." })
  @NullableUuid()
  companyId?: string | null;
}

export class SalesmanCommissionMonthDto extends SalesmanCommissionFilterDto {
  @ApiProperty({ example: '2026-12-01', description: 'The 1st of the month, YYYY-MM-DD' })
  @Matches(MONTH, { message: 'month must be the 1st of a month, YYYY-MM-DD' })
  month!: string;
}

/** The filter row. The figures are always worked out for the whole company; this chooses the salesmen shown. */
export class SalesmanCommissionSummaryDto extends SalesmanCommissionMonthDto {
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: "The branch on the salesman's card. Empty = every branch the user may see.",
  })
  @NullableUuid()
  branchId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Empty = all salesmen.' })
  @NullableUuid()
  empId?: string | null;
}

export class SalesmanCommissionDetailDto extends SalesmanCommissionMonthDto {
  @ApiProperty({ format: 'uuid' })
  @Matches(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, { message: 'empId must be a UUID' })
  empId!: string;

  @ApiPropertyOptional({
    nullable: true,
    description: `A schemeId of the answer's schemes[], ${CARD_SCHEME} for the employee card. Empty = all.`,
  })
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @Matches(UUID_OR_CARD, { message: `schemeId must be a UUID or ${CARD_SCHEME}` })
  schemeId?: string | null;
}

export class SalesmanCommissionLeftOutDto extends SalesmanCommissionSummaryDto {
  @ApiPropertyOptional({ enum: LEFT_OUT_KINDS, nullable: true, description: 'Empty = all.' })
  @IsOptional()
  @IsIn([...LEFT_OUT_KINDS])
  kind?: LeftOutKind | null;
}

export class ApproveSalesmanCommissionDto extends SalesmanCommissionMonthDto {
  @ApiProperty({ description: 'As the last summary answered it.' })
  @IsString()
  @Length(64, 64)
  figuresKey!: string;

  @ApiProperty({ description: 'The tick "I have checked that all shops have sent their bills".' })
  // The raw value: the house pipe would turn the text "false" into true.
  @Transform(({ obj }: { obj: Record<string, unknown> }) => obj.shopsChecked)
  @IsBoolean()
  shopsChecked!: boolean;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TEXT = 'entryDate must be a date, YYYY-MM-DD';

/** The Accounts window. */
export class SalesmanCommissionAccountsDto extends SalesmanCommissionMonthDto {
  @ApiPropertyOptional({
    nullable: true,
    example: '2026-12-31',
    description: 'Empty = the end of the month, or the first open day after it.',
  })
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @Matches(DATE, { message: DATE_TEXT })
  @IsISO8601({ strict: true }, { message: DATE_TEXT })
  entryDate?: string | null;
}

export class PostSalesmanCommissionDto extends SalesmanCommissionMonthDto {
  @ApiProperty({ example: '2026-12-31', description: 'Not before the end of the month' })
  @Matches(DATE, { message: DATE_TEXT })
  @IsISO8601({ strict: true }, { message: DATE_TEXT })
  entryDate!: string;
}

export class CancelSalesmanCommissionDto extends SalesmanCommissionMonthDto {
  @ApiProperty({ format: 'uuid', description: 'rows[].cmeId of the answer' })
  @Matches(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i, { message: 'cmeId must be a UUID' })
  cmeId!: string;

  @ApiProperty({ maxLength: 250, description: 'Empty is refused: 400 SMC_REASON_REQUIRED' })
  @IsOptional()
  @IsString()
  @MaxLength(250)
  reason?: string | null;
}
