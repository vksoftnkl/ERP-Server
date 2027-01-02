import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  Matches,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import {
  NoControlChars,
  OptionalNotNullBoolean,
  OptionalQueryInt,
  OptionalTrimmedString,
  OptionalUpperIn,
  OptionalUuid,
  RequiredInteger,
  RequiredIsoDay,
  RequiredUuid,
  toOptionalTrimmedString,
  toTrimmedString,
  TrimmedString,
} from 'src/common/dto/dtoDecorators';
import { GST_ENVIRONMENTS, type GstEnvironment } from '../config/gst-config.constants';

/** At most so many documents in one call (plan E4). */
export const GST_DOCS_MAX = 500;
export const GST_LIST = {
  GRID_ID: 264,
  DEFAULT_LIMIT: 100,
  MAX_LIMIT: 500,
  MAX_PAGE: 100_000,
  EXPORT_MAX_ROWS: 20_000,
} as const;
export const GST_PAPERS = ['EINVOICE', 'EWAYBILL'] as const;
export type GstPaper = (typeof GST_PAPERS)[number];

/** The buttons above the list (grid 264, token ishow). */
export const GST_SHOW = [
  'TODO',
  'ALL',
  'EINVOICE',
  'EWAY',
  'LEFT_OUT',
  'FAILED',
  'WAITING',
  'NOT_MADE',
  'IN_FILE',
  'TOO_LATE',
  'LAST_DAY_TODAY',
  'LAST_DAY_SOON',
  'EWAY_ENDS_TODAY',
  'EINVOICE_DONE',
  'EWAY_DONE',
  'CANCELLED',
  'NOT_NEEDED',
] as const;
export type GstShow = (typeof GST_SHOW)[number];

const MOMENT = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})?$/;
/** A moment as the portal prints it. No offset = Indian time, whatever clock the PC has. */
export function momentOf(text: string): Date {
  const iso = text.trim().replace(' ', 'T');
  return new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso.slice(10)) ? iso : `${iso}+05:30`);
}
const isMoment = (v: unknown) => {
  if (typeof v !== 'string' || !MOMENT.test(v)) return false;
  // 2026-02-30 rolls over to 02-03: not a day.
  const day = new Date(`${v.slice(0, 10)}T00:00:00Z`);
  return !Number.isNaN(momentOf(v).getTime()) && day.toISOString().slice(0, 10) === v.slice(0, 10);
};
const IsMoment = () =>
  ValidateBy({
    name: 'isMoment',
    validator: {
      validate: isMoment,
      defaultMessage: () => '$property must be YYYY-MM-DD HH:MM (Indian time, or with an offset)',
    },
  });
const RequiredMoment = () =>
  applyDecorators(
    Transform(({ value }) => toTrimmedString(value)),
    IsMoment(),
  );
const OptionalMoment = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalTrimmedString(value)),
    IsMoment(),
  );

export class GstDocDto {
  @ApiProperty({ format: 'uuid', description: 'gdr_id, the register row of the document' })
  @RequiredUuid()
  gdrId!: string;

  @ApiProperty({ example: '2026-2027' })
  @TrimmedString(9)
  @Matches(/^\d{4}-\d{4}$/, { message: 'accYear must be YYYY-YYYY' })
  accYear!: string;
}

export class GstDocsDto {
  @ApiProperty({ type: [GstDocDto], maxItems: GST_DOCS_MAX })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(GST_DOCS_MAX)
  @ValidateNested({ each: true })
  @Type(() => GstDocDto)
  docs!: GstDocDto[];
}

export class GstPreviewDto extends GstDocDto {
  @ApiPropertyOptional({ enum: GST_PAPERS, default: 'EINVOICE' })
  @OptionalUpperIn(GST_PAPERS)
  kind?: GstPaper;
}

export class GstPutBackDto extends GstDocsDto {
  @ApiPropertyOptional({
    enum: GST_PAPERS,
    description:
      'Which paper. Absent: the e-invoice when it is the one in question, else the e-way bill',
  })
  @OptionalUpperIn(GST_PAPERS)
  kind?: GstPaper;

  @ApiPropertyOptional({
    maxLength: 200,
    description: 'Needed by leave-out (422 GST_REASON_MISSING); a note for put-back',
  })
  @OptionalTrimmedString(200)
  @NoControlChars()
  reason?: string;
}

export class GstCancelledByHandDto extends GstDocDto {
  @ApiPropertyOptional({ description: 'The e-invoice was cancelled on the portal' })
  @OptionalNotNullBoolean()
  einvoice?: boolean;

  @ApiPropertyOptional({ description: 'The e-way bill was cancelled on the portal' })
  @OptionalNotNullBoolean()
  ewaybill?: boolean;

  @ApiProperty({ example: '2026-12-31 16:10', description: 'When, in Indian time' })
  @RequiredMoment()
  cancelledOn!: string;

  @ApiProperty({
    minimum: 1,
    maximum: 4,
    description:
      '1 duplicate, 2 data entry mistake, 3 order cancelled, 4 others (then note is needed)',
  })
  @RequiredInteger(1, 4)
  reasonCode!: number;

  @ApiPropertyOptional({ maxLength: 100 })
  @OptionalTrimmedString(100)
  @NoControlChars()
  note?: string;

  @ApiPropertyOptional({
    description:
      'After 409 GST_BILL_STAYS: the portal has cancelled it already, write it though the bill cannot be cancelled',
  })
  @OptionalNotNullBoolean()
  billStays?: boolean;
}

export class GstEinvoiceManualDto extends GstDocDto {
  @ApiProperty({ description: '64 letters and numbers; blanks and capitals are put right' })
  @TrimmedString(200)
  @IsNotEmpty()
  @NoControlChars()
  irn!: string;

  @ApiProperty({ example: '112610123456789' })
  @TrimmedString(30)
  @Matches(/^\d{5,30}$/, { message: 'ackNo must be the number on the print, digits only' })
  ackNo!: string;

  @ApiProperty({ example: '2026-12-31 15:20', description: 'When it was made, in Indian time' })
  @RequiredMoment()
  ackOn!: string;

  @ApiPropertyOptional({
    description: 'The text of the QR when it was scanned; without it the bill prints no QR',
  })
  @OptionalTrimmedString(8000)
  signedQr?: string;
}

export class GstEwaybillManualDto extends GstDocDto {
  @ApiProperty({ example: '541012345678' })
  @TrimmedString(30)
  @IsNotEmpty()
  @NoControlChars()
  number!: string;

  @ApiProperty({ example: '2026-12-31 15:30' })
  @RequiredMoment()
  madeOn!: string;

  @ApiPropertyOptional({
    example: '2027-01-01 23:59',
    description: 'Absent on a slip with no vehicle yet: its time has not started',
  })
  @OptionalMoment()
  validUpto?: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @OptionalTrimmedString(20)
  @NoControlChars()
  vehicleNo?: string;
}

export class GstReminderDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'A live branch of the company; absent = all',
  })
  @OptionalUuid()
  branchId?: string;
}

export class GstCountsDto extends GstReminderDto {
  @ApiProperty({ example: '2026-12-01' })
  @RequiredIsoDay()
  from!: string;

  @ApiProperty({ example: '2026-12-31' })
  @RequiredIsoDay()
  to!: string;

  @ApiPropertyOptional({
    description: 'One form only: 12 Sales Bill, 13 Sales Return, 182 Challan, 251 Challan Return …',
  })
  @OptionalQueryInt(1, 100_000)
  menuId?: number;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'In the number, the party or its GST number',
  })
  @OptionalTrimmedString(100)
  @NoControlChars()
  search?: string;
}

export class GstListDto extends GstCountsDto {
  @ApiPropertyOptional({ enum: GST_SHOW, default: 'TODO' })
  @OptionalUpperIn(GST_SHOW)
  show?: GstShow;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @OptionalQueryInt(1, GST_LIST.MAX_PAGE)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: GST_LIST.MAX_LIMIT, default: GST_LIST.DEFAULT_LIMIT })
  @OptionalQueryInt(1, GST_LIST.MAX_LIMIT)
  limit?: number;
}

export class GstSenderDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiPropertyOptional({ enum: GST_ENVIRONMENTS, default: 'PRODUCTION' })
  @IsOptional()
  @IsIn([...GST_ENVIRONMENTS])
  environment?: GstEnvironment;
}
