import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { OptionalTrimmedString, RequiredUuid } from 'src/common/dto/dtoDecorators';
import { SUPPLIER_NAME_TAKEN_CHOICES, type SupplierNameTakenChoice } from '../types/supplier-import-api.types';

/**
 * Supplier Import (menu 314) — plan rev 1 §4.1. The template takes JSON; the other three are
 * multipart forms whose `file` part is the .xlsx / .csv (multer keeps it out of the body).
 */
export class SupplierImportTemplateDto {
  @ApiProperty({ format: 'uuid', description: "The login's working company." })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'A live branch of that company (its default template wins).' })
  @RequiredUuid()
  branchId!: string;
}

const toChoice = (value: unknown): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() || undefined : value;

export class SupplierImportCheckDto extends SupplierImportTemplateDto {
  @ApiPropertyOptional({ description: 'The sheet to read; blank = "Suppliers", else the first sheet. A CSV has one sheet: ignored.' })
  @OptionalTrimmedString(255)
  sheet?: string;

  @ApiPropertyOptional({
    enum: SUPPLIER_NAME_TAKEN_CHOICES,
    default: 'SKIP',
    description: 'When the name is already used: SKIP the row, or save it as "Name (City)" / "Name (Mobile)".',
  })
  @IsOptional()
  @Transform(({ value }) => toChoice(value))
  @IsIn(SUPPLIER_NAME_TAKEN_CHOICES)
  nameTaken?: SupplierNameTakenChoice;

  @ApiPropertyOptional({ type: 'string', format: 'binary', description: 'The .xlsx or .csv file (up to 5 MB).' })
  @IsOptional()
  file?: unknown;
}

const FILE_HASH = /^[0-9a-fA-F]{64}$/;
const ROW_LIST = /^\s*(\d+\s*(,\s*\d+\s*)*)?$/;

export class SupplierImportRunDto extends SupplierImportCheckDto {
  @ApiProperty({ description: 'The fileHash the check answered (sha256 hex of the bytes).' })
  @IsString()
  @Matches(FILE_HASH, { message: 'fileHash must be 64 hex characters' })
  fileHash!: string;

  @ApiPropertyOptional({ example: '2,3,4', description: 'The sheet rows to import, 1–200, comma separated.' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  @Matches(ROW_LIST, { message: 'rows must be row numbers separated by commas' })
  rows?: string;

  @ApiPropertyOptional({ example: '4,9', description: 'The WARNING rows the user said Yes to ("" = none).' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  @Matches(ROW_LIST, { message: 'yesRows must be row numbers separated by commas' })
  yesRows?: string;
}

export class SupplierImportProblemFileDto extends SupplierImportTemplateDto {
  @ApiPropertyOptional({ description: 'The sheet the check read (ignored for a CSV).' })
  @OptionalTrimmedString(255)
  sheet?: string;

  @ApiProperty({ description: 'The fileHash the check answered.' })
  @IsString()
  @Matches(FILE_HASH, { message: 'fileHash must be 64 hex characters' })
  fileHash!: string;

  @ApiPropertyOptional({
    example: '[{"rowNo":5,"text":"Supplier group \\"Oils\\" is not in Supplier Groups."}]',
    description: "JSON text: the rows not imported with the screen's problem text (1–2,000).",
  })
  @IsOptional()
  @IsString()
  problems?: string;

  @ApiPropertyOptional({ type: 'string', format: 'binary', description: 'The same file the check read.' })
  @IsOptional()
  file?: unknown;
}
