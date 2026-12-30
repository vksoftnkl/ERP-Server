import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { OptionalTrimmedString, RequiredUuid } from 'src/common/dto/dtoDecorators';

/**
 * Item Import (menu 316) — plan rev 2 §4.0. The template takes JSON; the other three are multipart
 * forms whose `file` part is the .xlsx / .csv (multer keeps it out of the body). No `nameTaken`
 * (decision 18: an item name already used is a skipped Duplicate).
 */
export class ItemImportTemplateDto {
  @ApiProperty({ format: 'uuid', description: "The login's working company (the items' company)." })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'A live branch of that company (its default template wins; the reorder line\'s branch).' })
  @RequiredUuid()
  branchId!: string;

  @ApiPropertyOptional({
    example: '2026-2027',
    description: 'The login accounting year (plan rev 2 §4.0). Accepted on every route; read by the opening part only (Phase B).',
  })
  @OptionalTrimmedString(20)
  accYear?: string;
}

export class ItemImportCheckDto extends ItemImportTemplateDto {
  @ApiPropertyOptional({ description: 'The sheet to read; blank = "Items", else the first sheet. A CSV has one sheet: ignored.' })
  @OptionalTrimmedString(255)
  sheet?: string;

  @ApiPropertyOptional({ type: 'string', format: 'binary', description: 'The .xlsx or .csv file (up to 5 MB, 5,000 item rows).' })
  @IsOptional()
  file?: unknown;
}

const FILE_HASH = /^[0-9a-fA-F]{64}$/;
/** 5,000 row numbers of up to 7 digits, with commas and spaces. */
const ROW_LIST_MAX = 50_000;
const ROW_LIST = /^\s*(\d+\s*(,\s*\d+\s*)*)?$/;

export class ItemImportRunDto extends ItemImportCheckDto {
  @ApiProperty({ description: 'The fileHash the check answered (sha256 hex of the bytes).' })
  @IsString()
  @Matches(FILE_HASH, { message: 'fileHash must be 64 hex characters' })
  fileHash!: string;

  @ApiPropertyOptional({ example: '2,3,4', description: 'The sheet rows to import, 1–5,000, comma separated: the whole file in one call.' })
  @IsOptional()
  @IsString()
  @MaxLength(ROW_LIST_MAX)
  @Matches(ROW_LIST, { message: 'rows must be row numbers separated by commas' })
  rows?: string;

  @ApiPropertyOptional({ example: '4,9', description: 'The needsYes rows the user said Yes to ("" = none).' })
  @IsOptional()
  @IsString()
  @MaxLength(ROW_LIST_MAX)
  @Matches(ROW_LIST, { message: 'yesRows must be row numbers separated by commas' })
  yesRows?: string;

  @ApiPropertyOptional({
    example: '["masala items"]',
    description: "JSON list: the `key`s of the check's newMasters of kind GROUP the user approved. Absent = none.",
  })
  @IsOptional()
  @IsString()
  approvedGroups?: string;

  @ApiPropertyOptional({
    example: '["aachi"]',
    description: "JSON list: the `key`s of the check's newMasters of kind BRAND the user approved. Absent = none.",
  })
  @IsOptional()
  @IsString()
  approvedBrands?: string;
}

export class ItemImportProblemFileDto extends ItemImportTemplateDto {
  @ApiPropertyOptional({ description: 'The sheet the check read (ignored for a CSV).' })
  @OptionalTrimmedString(255)
  sheet?: string;

  @ApiProperty({ description: 'The fileHash the check answered.' })
  @IsString()
  @Matches(FILE_HASH, { message: 'fileHash must be 64 hex characters' })
  fileHash!: string;

  @ApiPropertyOptional({
    example: '[{"rowNo":5,"text":"Brand \\"Xyz\\" is not in Brands."}]',
    description: "JSON text: the rows not imported with the screen's problem text (1–5,000).",
  })
  @IsOptional()
  @IsString()
  problems?: string;

  @ApiPropertyOptional({ type: 'string', format: 'binary', description: 'The same file the check read.' })
  @IsOptional()
  file?: unknown;
}
