import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsUUID, Matches } from 'class-validator';
import { OptionalUuid, RequiredUuid } from 'src/common/dto/dtoDecorators';

export const MAX_FACT_INPUTS = 100;
export const MAX_FACT_SCOPES = 50;
/** The All branches scope in `scopes` and in lineCostWotByScope's keys. */
export const ALL_BRANCHES_SCOPE = 'ALL';
const SCOPE_PATTERN = /^(ALL|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** "a,b , c" or ["a","b"] → ['a','b','c']; absent stays absent. */
const toIdList = (value: unknown): string[] | undefined => {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const asText = (v: unknown): string =>
    typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
  const parts = Array.isArray(value)
    ? value.flatMap((v) => asText(v).split(','))
    : asText(value).split(',');
  return parts.map((part) => part.trim()).filter((part) => part.length > 0);
};

/** "all, 019C…-…" → ['ALL', '019c…-…']: ALL in capitals, ids in lower case, each once. */
const toScopeList = (value: unknown): string[] | undefined => {
  const list = toIdList(value);
  return list === undefined
    ? undefined
    : [
        ...new Set(
          list.map((part) =>
            part.toUpperCase() === ALL_BRANCHES_SCOPE ? ALL_BRANCHES_SCOPE : part.toLowerCase(),
          ),
        ),
      ];
};

/** GET /items/recipe/facts (kit phase 1 A, plan §6.2). */
export class RecipeFactsQueryDto {
  @ApiProperty({ format: 'uuid', description: 'The company the card is open in.' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'The branch whose line costs, stock and Taken from godowns are read (the login branch).',
  })
  @RequiredUuid()
  branchId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'The item on the card; absent for a new item. Its saved recipe inputs are always in inputs[]; ' +
      'its Used in and family are answered.',
  })
  @OptionalUuid()
  itemId?: string;

  @ApiPropertyOptional({
    type: String,
    example: '019d43f8-eb4c-7699-9572-3a87b8cbedb6,01a08ab5-2167-70cd-b769-8a20c8fc5e7e',
    description: `Inputs typed on the card but not saved yet: a comma list of item ids (at most ${MAX_FACT_INPUTS}). Unknown ids are left out of inputs[].`,
  })
  @IsOptional()
  @Transform(({ value }) => toIdList(value))
  @IsArray()
  @ArrayMaxSize(MAX_FACT_INPUTS)
  @IsUUID('all', { each: true })
  inputIds?: string[];

  @ApiPropertyOptional({
    type: String,
    example: 'ALL,019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab',
    description:
      `S2 (fix batch 11-28, user: exact now): the scopes of the card's price lines — ALL (an All ` +
      `branches line) and / or branch ids, a comma list (at most ${MAX_FACT_SCOPES}). Each inputs[] ` +
      'row then answers lineCostWotByScope: its line cost w/o GST at each scope, read exactly as ' +
      'RP7 reads it for a line of that scope. A store login may name only ALL and its own branch; ' +
      'head office any branch of companyId.',
  })
  @IsOptional()
  @Transform(({ value }) => toScopeList(value))
  @IsArray()
  @ArrayMaxSize(MAX_FACT_SCOPES)
  @Matches(SCOPE_PATTERN, {
    each: true,
    message: 'each value in scopes must be ALL or a branch id',
  })
  scopes?: string[];
}
