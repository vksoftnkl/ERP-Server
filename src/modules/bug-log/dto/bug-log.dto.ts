import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsISO8601, IsOptional, IsString, Matches, MaxLength, ValidateBy } from 'class-validator';
import {
  OptionalQueryInt,
  OptionalTrimmedString,
  OptionalUuid,
  RequiredUuid,
} from 'src/common/dto/dtoDecorators';
import { toOptionalTrimmedString } from 'src/common/dto/DtoTransforms';
import {
  BUG_COL,
  BUG_KINDS,
  BUG_LIST_MAX_LIMIT,
  BUG_LIST_MAX_PAGE,
  BUG_STATUSES,
  type BugKind,
  type BugStatus,
} from '../bug-log.constants';

/** '' or absent = no filter; else the upper-cased value must be one of `values`. */
const OptionalUpperIn = (values: readonly string[]) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalTrimmedString(value)?.toUpperCase()),
    IsIn([...values]),
  );

/**
 * No control characters: U+0000–U+001F and U+007F (`allowLineBreaks`: tab, LF and CR may stay, for a
 * note). Postgres refuses a NUL in text, so a%00b reached the database and answered 500; it is now
 * 400 VALIDATION_NO_CONTROL_CHARS (worded by the catalogue's VALIDATION_* row). There was no shared
 * validator for this; it lives here until another module needs it.
 */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_BUT_LINE_BREAKS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const NoControlChars = (allowLineBreaks = false) =>
  ValidateBy({
    name: 'noControlChars',
    validator: {
      validate: (value: unknown) =>
        typeof value !== 'string' || !(allowLineBreaks ? CONTROL_CHARS_BUT_LINE_BREAKS : CONTROL_CHARS).test(value),
      defaultMessage: () => '$property must not hold control characters',
    },
  });

/** '' or absent = no bound; else a real calendar day YYYY-MM-DD (an IST day; 2026-02-30 is refused). */
const OptionalIsoDay = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalTrimmedString(value)),
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '$property must be YYYY-MM-DD' }),
    IsISO8601({ strict: true, strictSeparator: true }, { message: '$property must be a real day (YYYY-MM-DD)' }),
  );

/**
 * GET /bug-log and GET /bug-log/export — the filters of grid 235 (MAIN LIST - BUG LOG). Every
 * grid token is always sent to the grid: a filter left out (or '') is '' = all.
 */
export class BugLogListQueryDto {
  @ApiProperty({ description: "The login's working company (403 AUTH_COMPANY_NOT_ALLOWED otherwise). Rows of this company and rows with no company are listed." })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({ description: "'' / absent = all branches; a branch also lists the rows with no branch. A live branch of the company (403 AUTH_BRANCH_NOT_ALLOWED)." })
  @OptionalUuid()
  branchId?: string;

  @ApiPropertyOptional({ example: '2026-04-01', description: "IST day; a row is listed when it was seen on or after it (last seen ≥ from). '' = no bound." })
  @OptionalIsoDay()
  fromDate?: string;

  @ApiPropertyOptional({ example: '2026-12-13', description: "IST day; a row is listed when it was first seen on or before it. '' = no bound." })
  @OptionalIsoDay()
  toDate?: string;

  @ApiPropertyOptional({ enum: BUG_KINDS, description: "'' / absent = all kinds." })
  @OptionalUpperIn(BUG_KINDS)
  kind?: BugKind;

  @ApiPropertyOptional({ enum: BUG_STATUSES, description: "OPEN (not fixed), CLOSED (fixed); '' / absent = both." })
  @OptionalUpperIn(BUG_STATUSES)
  status?: BugStatus;

  @ApiPropertyOptional({ maxLength: 100, description: 'Code, message, document no, route or user (contains, any case).' })
  @OptionalTrimmedString(100)
  @NoControlChars()
  search?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: BUG_LIST_MAX_PAGE, default: 1, description: 'GET /bug-log only (the export reads every row).' })
  @OptionalQueryInt(1, BUG_LIST_MAX_PAGE)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: BUG_LIST_MAX_LIMIT, default: 100, description: 'GET /bug-log only.' })
  @OptionalQueryInt(1, BUG_LIST_MAX_LIMIT)
  limit?: number;
}

/** :id of a Bug Log row or a run (uuid; 400 VALIDATION_IS_UUID otherwise). */
export class BugLogIdParamDto {
  @ApiProperty({ description: 'bl_id (a row) or bcr_id (a run).' })
  @RequiredUuid()
  id!: string;
}

/** POST /bug-log/:id/close — Mark fixed (ERROR rows only). */
export class BugLogCloseDto {
  @ApiPropertyOptional({ maxLength: BUG_COL.closeNote, description: 'What was done (bl_close_note). Optional.' })
  @IsOptional()
  @IsString()
  @MaxLength(BUG_COL.closeNote)
  @NoControlChars(true)
  note?: string;
}

// ─── answers (Swagger) ─────────────────────────────────────────────────────────────────────

export class BugLogCountsDto {
  @ApiProperty({ description: 'Rows the filters match.' }) rows!: number;
  @ApiProperty({ description: 'Of those, not fixed.' }) open!: number;
  @ApiProperty({ description: 'Of those, fixed / closed.' }) fixed!: number;
  @ApiProperty({ description: 'Of those, kind ERROR.' }) errors!: number;
  @ApiProperty({ description: 'Of those, kind CHECK.' }) checks!: number;
  @ApiProperty({ description: 'Of those, kind CHECK_BROKEN.' }) broken!: number;
}

export class BugLogListMetaDto {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
}

export class BugLogListDataDto {
  @ApiProperty({
    description:
      'Grid 235 rows, its own column names: bl_id, row_rank, found_on, kind, code, doc_text, message, branch_name, ' +
      'user_name, times_seen, last_seen_on, severity, status_text (Open / Fixed), closed_on, closed_by_name, close_note, ' +
      'doc_type, doc_id, doc_acc_year, doc_no, route, menu_id, app_version, source, branch_id, user_id. Times are IST ' +
      "'DD-MM-YYYY hh:mm AM' text. Open rows first, newest last-seen first.",
    type: 'array',
    items: { type: 'object', additionalProperties: true },
  })
  items!: Record<string, unknown>[];
  @ApiProperty({ type: BugLogListMetaDto }) meta!: BugLogListMetaDto;
  @ApiProperty({ type: BugLogCountsDto }) counts!: BugLogCountsDto;
}

export class BugLogListSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: BugLogListDataDto }) data!: BugLogListDataDto;
}

export class BugLogExportColumnDto {
  @ApiProperty({ example: 'found_on' }) field!: string;
  @ApiProperty({ example: 'Found on' }) header!: string;
  @ApiProperty({ example: 10 }) width!: number;
  @ApiProperty({ example: 'Left' }) align!: string;
  @ApiProperty({ example: 'Text' }) dataType!: string;
}

export class BugLogExportDataDto {
  @ApiProperty({
    type: [BugLogExportColumnDto],
    description:
      "The sheet's headings in order: grid 235's visible columns plus Status, Fixed on, Fixed by, Fix note (after Seen).",
  })
  columns!: BugLogExportColumnDto[];
  @ApiProperty({ type: 'array', items: { type: 'object', additionalProperties: true }, description: 'Every grid 235 row of the filters (all columns), up to 20,000.' })
  items!: Record<string, unknown>[];
  @ApiProperty() totalRows!: number;
  @ApiProperty({ description: 'true when more than 20,000 rows matched: only the first 20,000 are here.' })
  truncated!: boolean;
  @ApiProperty({ type: BugLogCountsDto }) counts!: BugLogCountsDto;
}

export class BugLogExportSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: BugLogExportDataDto }) data!: BugLogExportDataDto;
}

export class BugLogRowDto {
  @ApiProperty() blId!: string;
  @ApiProperty({ enum: BUG_KINDS }) kind!: string;
  @ApiProperty({ enum: ['BUG', 'WARN'] }) severity!: string;
  @ApiProperty({ example: 'G2' }) code!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ enum: BUG_STATUSES }) status!: string;
  @ApiProperty({ type: Number, nullable: true }) menuId!: number | null;
  @ApiProperty({ type: String, nullable: true, example: 'POST purchase/grns/save' }) route!: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'VOUCHER' }) docType!: string | null;
  @ApiProperty({ type: String, nullable: true }) docId!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '2026-2027' }) docAccYear!: string | null;
  @ApiProperty({ type: String, nullable: true, example: 'rct00148' }) docNo!: string | null;
  @ApiProperty({ type: String, nullable: true }) companyId!: string | null;
  @ApiProperty({ type: String, nullable: true }) branchId!: string | null;
  @ApiProperty({ type: String, nullable: true }) branchName!: string | null;
  @ApiProperty({ type: String, nullable: true }) userId!: string | null;
  @ApiProperty({ type: String, nullable: true }) userName!: string | null;
  @ApiProperty({ type: String, nullable: true }) deviceId!: string | null;
  @ApiProperty({ type: String, nullable: true }) appVersion!: string | null;
  @ApiProperty({ description: 'The server that wrote the row (bl_source).' }) source!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: 'ERROR: { status, method, url, route, params, query, body, error{name, message, code, meta}, stack, client, ip } (secrets removed). CHECK: the rule\'s detail. CHECK_BROKEN: { error }. For "Copy details".',
  })
  details!: unknown;
  @ApiProperty() timesSeen!: number;
  @ApiProperty({ description: 'ISO instant.' }) firstSeenOn!: string;
  @ApiProperty({ description: "IST 'DD-MM-YYYY hh:mm AM'." }) firstSeenOnText!: string;
  @ApiProperty() lastSeenOn!: string;
  @ApiProperty() lastSeenOnText!: string;
  @ApiProperty({ type: String, nullable: true }) closedOn!: string | null;
  @ApiProperty({ type: String, nullable: true }) closedOnText!: string | null;
  @ApiProperty({ type: String, nullable: true }) closedBy!: string | null;
  @ApiProperty({ type: String, nullable: true }) closedByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) closeNote!: string | null;
}

export class BugLogRowSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: BugLogRowDto }) data!: BugLogRowDto;
}

export class BugCheckRunDto {
  @ApiProperty() runId!: string;
  @ApiProperty({ enum: ['NIGHTLY', 'STARTUP', 'MANUAL'] }) trigger!: string;
  @ApiProperty({ enum: ['RUNNING', 'DONE', 'FAILED'] }) status!: string;
  @ApiProperty({ type: String, nullable: true, description: 'Who pressed Run checks now (null for NIGHTLY / STARTUP).' }) userId!: string | null;
  @ApiProperty({ type: String, nullable: true }) userName!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'The rules\' $1: 01/04 of the year, IST (ISO).' }) since!: string | null;
  @ApiProperty() startedOn!: string;
  @ApiProperty() startedOnText!: string;
  @ApiProperty({ type: String, nullable: true }) endedOn!: string | null;
  @ApiProperty({ type: String, nullable: true }) endedOnText!: string | null;
  @ApiProperty({ type: Number, nullable: true, description: 'endedOn − startedOn; null while RUNNING.' }) durationMs!: number | null;
  @ApiProperty() rulesTotal!: number;
  @ApiProperty() rulesDone!: number;
  @ApiProperty() rulesBroken!: number;
  @ApiProperty() hitsNew!: number;
  @ApiProperty() hitsClosed!: number;
  @ApiProperty({ type: String, nullable: true }) error!: string | null;
}

export class BugCheckRunSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: BugCheckRunDto }) data!: BugCheckRunDto;
}

export class BugCheckLastRunDto {
  @ApiProperty({ type: BugCheckRunDto, nullable: true, description: 'The newest run (RUNNING ones included); null when none ever ran.' })
  run!: BugCheckRunDto | null;
  @ApiProperty({ description: 'A run is going on now.' }) running!: boolean;
  @ApiProperty({ description: 'This server runs the checks by itself (nightly + at start).' }) scheduled!: boolean;
  @ApiProperty({ type: String, nullable: true, description: 'Next nightly run (ISO); null when not scheduled here.' }) nextRunOn!: string | null;
  @ApiProperty({ type: String, nullable: true }) nextRunOnText!: string | null;
  @ApiProperty({
    enum: ['SITE', 'LIVE', 'NONE'],
    description: 'SERVER_ROLE as written on this server; NONE = not set (owner 13-12: bug capture is off then, as on LIVE).',
  })
  serverRole!: string;
  @ApiProperty({
    description: 'Bug capture works here (SERVER_ROLE=SITE): Run checks now and Mark fixed are allowed; false = both answer 422 BUG_LIVE_READ_ONLY.',
  })
  captureOn!: boolean;
}

export class BugCheckLastRunSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: BugCheckLastRunDto }) data!: BugCheckLastRunDto;
}
