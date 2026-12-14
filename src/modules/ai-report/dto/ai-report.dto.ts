import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, MaxLength, ValidateBy } from 'class-validator';
import {
  OptionalBoolean,
  OptionalQueryInt,
  OptionalTrimmedString,
  OptionalUuid,
  RequiredUuid,
} from 'src/common/dto/dtoDecorators';
import { AI_LIST_MAX_LIMIT } from '../ai-report.constants';

/**
 * Ask NexERP (menu 315) request bodies and queries (plan §4.1). The house ValidationPipe uses
 * forbidNonWhitelisted, so every key a client sends is declared. The question and the report
 * name are checked by the service (AIR_QUESTION_EMPTY / _TOO_LONG, AIR_REPORT_NAME_EMPTY /
 * _TOO_LONG, worded by the catalogue); the DTO only refuses control characters
 * (400 VALIDATION_NO_CONTROL_CHARS) and absurd sizes.
 */

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_BUT_LINE_BREAKS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
/** Same rule as Bug Log's (bug-log.dto.ts): tab / LF / CR allowed only where asked. */
const NoControlChars = (allowLineBreaks = false) =>
  ValidateBy({
    name: 'noControlChars',
    validator: {
      validate: (value: unknown) =>
        typeof value !== 'string' ||
        !(allowLineBreaks ? CONTROL_CHARS_BUT_LINE_BREAKS : CONTROL_CHARS).test(value),
      defaultMessage: () => '$property must not hold control characters',
    },
  });

const COMPANY = "The login's working company (403 AUTH_COMPANY_NOT_ALLOWED otherwise).";
const BRANCH =
  'The login branch: a live branch of the company (403 AUTH_BRANCH_NOT_ALLOWED otherwise).';

/** GET /ai-report/status */
export class AiStatusQueryDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ description: BRANCH })
  @RequiredUuid()
  branchId!: string;
}

/** POST /ai-report/ask */
export class AiAskDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ description: BRANCH })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({
    maxLength: 500,
    example: "Today's sales by branch",
    description:
      'The question in plain words (English, Tanglish, Tamil). Trimmed; inner runs of spaces become one. ' +
      '400 AIR_QUESTION_EMPTY (empty or spaces), AIR_QUESTION_TOO_LONG (over 500 letters), ' +
      'VALIDATION_NO_CONTROL_CHARS.',
  })
  @IsString()
  @MaxLength(5000)
  @NoControlChars(true)
  question!: string;

  @ApiPropertyOptional({
    description:
      "A follow-up: the askId of the answer this question follows (one of the login's own; its thread's last " +
      '3 steps go to the AI with it). 404 AIR_FOLLOWUP_NOT_FOUND otherwise.',
  })
  @OptionalUuid()
  followUpOf?: string;
}

/** GET /ai-report/ask/get */
export class AiAskGetQueryDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ description: BRANCH })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ description: "The askId from POST /ai-report/ask (the login's own)." })
  @RequiredUuid()
  askId!: string;
}

/** POST /ai-report/ask/stop and /ai-report/ask/rerun */
export class AiAskIdDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ description: BRANCH })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({ description: "An askId of the login's own." })
  @RequiredUuid()
  askId!: string;
}

/** GET /ai-report/asks and /ai-report/reports (grids 236 / 237) */
export class AiListQueryDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({
    description: 'The login branch (checked when sent; the lists do not filter by it).',
  })
  @OptionalUuid()
  branchId?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @OptionalQueryInt(1, 100_000)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: AI_LIST_MAX_LIMIT, default: 50 })
  @OptionalQueryInt(1, AI_LIST_MAX_LIMIT)
  limit?: number;

  @ApiPropertyOptional({
    maxLength: 100,
    description:
      "Words to find in the grid's search column (236: the question, 237: the name), any order, any case.",
  })
  @OptionalTrimmedString(100)
  @NoControlChars()
  search?: string;
}

/** POST /ai-report/report/save */
export class AiReportSaveDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ description: BRANCH })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({
    description:
      "The answer to save: an askId of the login's own whose outcome is ANSWER (422 AIR_NOT_AN_ANSWER " +
      'otherwise). The SQL, columns and chart are copied from the ask log by the server.',
  })
  @RequiredUuid()
  askId!: string;

  @ApiProperty({
    maxLength: 80,
    example: 'Daily sales by branch',
    description: '400 AIR_REPORT_NAME_EMPTY / _TOO_LONG.',
  })
  @IsString()
  @MaxLength(1000)
  @NoControlChars()
  name!: string;

  @ApiPropertyOptional({
    description:
      'true = save even when a live report of the company already has this name (any case). Without it ' +
      'that answers 409 AIR_REPORT_NAME_TAKEN (params.reportId names the other one).',
  })
  @OptionalBoolean()
  confirmSameName?: boolean;
}

/** POST /ai-report/report/run */
export class AiReportRunDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ description: BRANCH })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({
    description: 'A saved report of the company (404 AIR_REPORT_NOT_FOUND otherwise).',
  })
  @RequiredUuid()
  reportId!: string;
}

/** POST /ai-report/report/rename */
export class AiReportRenameDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({ description: BRANCH + ' Optional here.' })
  @OptionalUuid()
  branchId?: string;

  @ApiProperty({
    description: 'A saved report of the company (404 AIR_REPORT_NOT_FOUND otherwise).',
  })
  @RequiredUuid()
  reportId!: string;

  @ApiProperty({ maxLength: 80, description: '400 AIR_REPORT_NAME_EMPTY / _TOO_LONG.' })
  @IsString()
  @MaxLength(1000)
  @NoControlChars()
  name!: string;

  @ApiPropertyOptional({
    description: 'As in report/save: true = keep a name another live report has too.',
  })
  @OptionalBoolean()
  confirmSameName?: boolean;
}

/** POST /ai-report/report/delete */
export class AiReportDeleteDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({ description: BRANCH + ' Optional here.' })
  @OptionalUuid()
  branchId?: string;

  @ApiProperty({
    description: 'A saved report of the company (404 AIR_REPORT_NOT_FOUND otherwise).',
  })
  @RequiredUuid()
  reportId!: string;
}

/** GET /ai-report/catalogue */
export class AiCatalogueQueryDto {
  @ApiProperty({ description: COMPANY })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({ description: BRANCH + ' Optional here.' })
  @OptionalUuid()
  branchId?: string;
}
