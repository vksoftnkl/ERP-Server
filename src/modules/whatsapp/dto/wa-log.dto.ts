import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  NoControlChars,
  OptionalQueryInt,
  OptionalTrimmedString,
  OptionalUpperIn,
  OptionalUuid,
  RequiredIsoDay,
} from 'src/common/dto/dtoDecorators';
import { WA_KINDS, WA_LOG, WA_STATUSES, type WaKind, type WaStatus } from '../wa.constants';
import { WaCompanyDto } from './wa.dto';

/** GET /whatsapp/log and GET /whatsapp/log/export: the filters of grid 222. '' or absent = all. */
export class WaLogQueryDto extends WaCompanyDto {
  @ApiProperty({ example: '2026-12-31', description: 'IST day the message was made on or after' })
  @RequiredIsoDay()
  from!: string;

  @ApiProperty({ example: '2026-12-31', description: 'IST day the message was made on or before' })
  @RequiredIsoDay()
  to!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'A live branch of the company (403 AUTH_BRANCH_NOT_ALLOWED)' })
  @OptionalUuid()
  branchId?: string;

  @ApiPropertyOptional({ enum: WA_KINDS })
  @OptionalUpperIn(WA_KINDS)
  kind?: WaKind;

  @ApiPropertyOptional({ enum: WA_STATUSES })
  @OptionalUpperIn(WA_STATUSES)
  status?: WaStatus;

  @ApiPropertyOptional({ maxLength: 200, description: "Every word must be in one of grid 222's searchable columns" })
  @OptionalTrimmedString(200)
  @NoControlChars()
  search?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: WA_LOG.MAX_PAGE, default: 1, description: 'GET /whatsapp/log only (the export reads every row)' })
  @OptionalQueryInt(1, WA_LOG.MAX_PAGE)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: WA_LOG.MAX_LIMIT, default: WA_LOG.DEFAULT_LIMIT, description: 'GET /whatsapp/log only' })
  @OptionalQueryInt(1, WA_LOG.MAX_LIMIT)
  limit?: number;
}

// ─── answers (Swagger) ─────────────────────────────────────────────────────────────────────

export class WaLogByStatusDto implements Record<WaStatus, number> {
  @ApiProperty() SENDING!: number;
  @ApiProperty() SENT!: number;
  @ApiProperty() DELIVERED!: number;
  @ApiProperty() READ!: number;
  @ApiProperty() FAILED!: number;
  @ApiProperty() SKIPPED!: number;
}

export class WaLogTotalsDto {
  @ApiProperty({ description: 'Rows the filters and the search match; each try counts as one' }) messages!: number;
  @ApiProperty({ description: 'DELIVERED + READ' }) reached!: number;
  @ApiProperty({ description: 'SENDING + SENT' }) onTheWay!: number;
  @ApiProperty() failed!: number;
  @ApiProperty({ description: 'SKIPPED' }) notSent!: number;
  @ApiProperty({ type: WaLogByStatusDto }) byStatus!: WaLogByStatusDto;
}

export class WaLogCostDto {
  @ApiProperty({ description: 'The DELIVERED and READ rows' }) messages!: number;
  @ApiProperty({ example: '3.05' }) base!: string;
  @ApiProperty({ example: '0.55' }) gst!: string;
  @ApiProperty({ example: '3.60', description: 'With GST. Each of the three is rounded by itself, so base + gst can be 0.01 off' }) total!: string;
}

export class WaLogMetaDto {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
}

const ROWS = {
  type: 'array',
  items: { type: 'object', additionalProperties: true },
  description: "Grid 222's rows, its own column names, newest first",
} as const;

export class WaLogDataDto {
  @ApiProperty(ROWS) items!: Record<string, unknown>[];
  @ApiProperty({ type: WaLogMetaDto }) meta!: WaLogMetaDto;
  @ApiProperty({ type: WaLogTotalsDto }) totals!: WaLogTotalsDto;
  @ApiProperty({ type: WaLogCostDto }) cost!: WaLogCostDto;
}

export class WaLogSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: WaLogDataDto }) data!: WaLogDataDto;
}

export class WaLogExportDataDto {
  @ApiProperty(ROWS) items!: Record<string, unknown>[];
  @ApiProperty() totalRows!: number;
  @ApiProperty({ description: 'true when more than 20,000 rows matched: only the newest 20,000 are here' }) truncated!: boolean;
  @ApiProperty({ type: WaLogTotalsDto }) totals!: WaLogTotalsDto;
  @ApiProperty({ type: WaLogCostDto }) cost!: WaLogCostDto;
}

export class WaLogExportSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: WaLogExportDataDto }) data!: WaLogExportDataDto;
}
