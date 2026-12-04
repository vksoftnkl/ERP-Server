import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

/**
 * GET /txn/date-window?accYear= (txn date rule plan rev 2.1 §4.3, TD-03). The company and branch
 * are the request's own (the token's, else the checked X-Company-Id / X-Branch-Id), never a
 * query key: `accYear` is the only one.
 */
export class TxnDateWindowQueryDto {
  @ApiProperty({ example: '2026-2027', description: 'The year picked in Acc. Year.' })
  @Matches(/^\d{4}-\d{4}$/, { message: 'accYear must be YYYY-YYYY' })
  accYear!: string;
}

export class TxnDateWindowClockDto {
  @ApiProperty({ enum: ['OFF', 'WARN', 'BLOCK'] }) check!: 'OFF' | 'WARN' | 'BLOCK';
  @ApiProperty({ example: 10 }) limitMinutes!: number;
}

export class TxnDateWindowDto {
  @ApiProperty({ example: '2026-12-04T15:30:12.345+05:30', description: "The server's time, ISO on the shop's clock." })
  serverTime!: string;
  @ApiProperty({ example: '2026-12-04', description: '(now in Asia/Kolkata) − till.day_cutoff.' })
  businessToday!: string;
  @ApiProperty({ example: '04:00', description: 'till.day_cutoff for this company / branch.' })
  dayCutoff!: string;
  @ApiProperty({ example: '2026-2027' }) accYear!: string;
  @ApiProperty({ example: '2026-04-01' }) yearBegin!: string;
  @ApiProperty({ example: '2027-03-31' }) yearEnd!: string;
  @ApiProperty({ example: '2026-04-01', description: 'max(fy_begin_date, fy_books_begin_date).' })
  booksBegin!: string;
  @ApiProperty({ enum: ['OPEN', 'CLOSED', 'LOCKED'] }) yearStatus!: 'OPEN' | 'CLOSED' | 'LOCKED';
  @ApiProperty({ type: String, nullable: true, example: null, description: 'companys.comp_books_lock_date.' })
  booksLockDate!: string | null;
  @ApiProperty({ description: 'The "Change date" tick AND more than one day to pick from.' })
  canChangeDate!: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'Back date days; null = no day limit (or no tick).' })
  backDateDays!: number | null;
  @ApiProperty({ type: String, nullable: true, description: 'null when the year is not OPEN or no day fits.' })
  minDate!: string | null;
  @ApiProperty({ type: String, nullable: true }) maxDate!: string | null;
  @ApiProperty({ enum: ['BOOKS_BEGIN', 'BOOKS_LOCK', 'USER_DAYS', 'TODAY_ONLY'], nullable: true })
  minReason!: 'BOOKS_BEGIN' | 'BOOKS_LOCK' | 'USER_DAYS' | 'TODAY_ONLY' | null;
  @ApiProperty({ enum: ['TODAY', 'YEAR_END'], nullable: true }) maxReason!: 'TODAY' | 'YEAR_END' | null;
  @ApiProperty({ type: TxnDateWindowClockDto }) clock!: TxnDateWindowClockDto;
}

export class TxnDateWindowSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: TxnDateWindowDto }) data!: TxnDateWindowDto;
}
