import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

const toOptionalNumber = (value: unknown): number | undefined => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : (value as number);
};

/**
 * The highest page a list asks for. With limit ≤ 100 that is at most a 100-million-row offset: far past any
 * real list, and far inside the 64-bit offset Prisma hands the database. A page beyond it used to overflow
 * Prisma's skip and answer 500 (bug capture, batch-prefixes/list?page=1e18); now it is 400 VALIDATION_MAX.
 */
export const BATCH_PREFIX_LIST_MAX_PAGE = 1_000_000;

export class ListBatchPrefixQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: BATCH_PREFIX_LIST_MAX_PAGE, default: 1 })
  @IsOptional()
  @Transform(({ value }) => toOptionalNumber(value))
  @IsInt()
  @Min(1)
  @Max(BATCH_PREFIX_LIST_MAX_PAGE)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Transform(({ value }) => toOptionalNumber(value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
