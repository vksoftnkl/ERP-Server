import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { NullableUuid, OptionalQueryInt, RequiredUuid } from 'src/common/dto/dtoDecorators';

/**
 * Price List templates (plan §5.2, Q49). The name is bounded loosely here:
 * blank / over 80 letters are the service's coded 400s (NAME_EMPTY /
 * NAME_TOO_LONG), and the choices' shape is CHOICES_INVALID.
 */
const NAME_GUARD = 1000;

/** The optimistic-lock stamp as grid 239's `modified_on` gives it (ISO, ms, Z). */
const Stamp = () =>
  ValidateIf((_: unknown, v: unknown) => v !== null && v !== undefined);

/** `GET /price-list/templates` — grid 239. */
export class PriceListTemplatesQueryDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({ default: 1 })
  @OptionalQueryInt(1, 1_000_000)
  page?: number;

  @ApiPropertyOptional({ default: 200, maximum: 500 })
  @OptionalQueryInt(1, 500)
  limit?: number;
}

/** `GET /price-list/template/get`. */
export class PriceListTemplateGetDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  templateId!: string;
}

/** `POST /price-list/template/save` — CREATE when templateId is absent, EDIT when given. */
export class PriceListTemplateSaveDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Absent / null = a new template ("Replace" sends the existing id).' })
  @NullableUuid()
  templateId?: string | null;

  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MaxLength(NAME_GUARD)
  name!: string;

  @ApiPropertyOptional({ default: false, description: 'The screen opens with it; clears the flag on the company\'s others.' })
  @IsOptional()
  @IsBoolean()
  opensWith?: boolean;

  @ApiProperty({ type: 'object', additionalProperties: true, description: 'The run choices v1 (no company / branch / As on).' })
  @IsObject()
  choices!: Record<string, unknown>;

  @ApiPropertyOptional({ nullable: true, example: '2026-12-14T06:12:01.123Z', description: 'Grid 239 modified_on; absent = no stamp check.' })
  @IsOptional()
  @Stamp()
  @IsISO8601({ strict: true })
  expectedModifiedOn?: string | null;
}

/** `POST /price-list/template/rename`. */
export class PriceListTemplateRenameDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  templateId!: string;

  @ApiProperty({ maxLength: 80 })
  @IsString()
  @MaxLength(NAME_GUARD)
  name!: string;

  @ApiPropertyOptional({ nullable: true, description: 'Grid 239 modified_on; absent = no stamp check.' })
  @IsOptional()
  @Stamp()
  @IsISO8601({ strict: true })
  expectedModifiedOn?: string | null;
}

/** `POST /price-list/template/delete` — a soft delete. */
export class PriceListTemplateDeleteDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  templateId!: string;

  @ApiPropertyOptional({ nullable: true, description: 'Grid 239 modified_on; absent = no stamp check.' })
  @IsOptional()
  @Stamp()
  @IsISO8601({ strict: true })
  expectedModifiedOn?: string | null;
}
