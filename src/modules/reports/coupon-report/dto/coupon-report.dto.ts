import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Matches } from 'class-validator';
import { OptionalBoolean, OptionalTrimmedString, OptionalUuid } from 'src/common/dto/dtoDecorators';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROW_KEY = /^(QUICK|BIRTHDAY|WEDDING|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/** The filter row. The company is the login's, never sent. */
export class CouponReportSummaryDto {
  @ApiProperty({ example: '2027-01-01', description: 'First day, YYYY-MM-DD' })
  @Matches(DATE, { message: 'from must be a date, YYYY-MM-DD' })
  from!: string;

  @ApiProperty({ example: '2027-01-31', description: 'Last day, YYYY-MM-DD' })
  @Matches(DATE, { message: 'to must be a date, YYYY-MM-DD' })
  to!: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Absent = every branch the user may see.' })
  @OptionalUuid()
  branchId?: string;

  @ApiPropertyOptional({ maxLength: 60, description: 'Absent or empty = all seasons.' })
  @OptionalTrimmedString(60)
  season?: string;
}

export class CouponReportDetailDto extends CouponReportSummaryDto {
  @ApiProperty({
    description: '`rowKey` of a summary row: a coupon id, QUICK, BIRTHDAY or WEDDING.',
  })
  @Matches(ROW_KEY, { message: 'rowKey must be the rowKey of a coupon row' })
  rowKey!: string;

  @ApiPropertyOptional({
    default: false,
    description: 'true = every bill, for Excel; needs the Export right. Else the newest 500.',
  })
  @OptionalBoolean()
  allBills?: boolean;
}
