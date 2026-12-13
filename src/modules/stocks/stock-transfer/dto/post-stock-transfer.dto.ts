import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, Matches, MaxLength, MinLength } from 'class-validator';
import {
  NullableStringStrict,
  OptionalUuid,
  RequiredUuid,
  TrimmedString,
} from 'src/common/dto/dtoDecorators';

const ACC_YEAR_PATTERN = /^\d{4}-\d{4}$/;
const ISO_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export class StockTransferRefDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  svhId!: string;

  @ApiProperty({ example: '2026-2027', minLength: 9, maxLength: 9 })
  @TrimmedString(9)
  @Matches(ACC_YEAR_PATTERN, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' })
  accYear!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  branchId!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Falls back to the authenticated user from the request context.',
  })
  @OptionalUuid()
  userId?: string;
}

/**
 * §4 — despatch.
 *
 * The lorry's three columns ride along here as well as on the save, because a
 * despatch is often the first moment anyone knows them: the document was
 * drafted yesterday and the driver is at the counter now. Sent here they are
 * written to the transit rows after the engine's despatch, in the same
 * transaction; omitted, whatever the draft carried stands.
 *
 * They are IGNORED on a same-branch transfer, which creates no transit row for
 * them to land on. That is not an error worth refusing a despatch over — the
 * screen is the same screen — but the response says `sameBranch: true` so the
 * client can stop showing them.
 */
export class DespatchStockTransferDto extends StockTransferRefDto {
  @ApiPropertyOptional({ maxLength: 50, nullable: true, description: 'Lorry receipt number.' })
  @NullableStringStrict(50)
  lrNo?: string | null;

  @ApiPropertyOptional({ maxLength: 30, nullable: true })
  @NullableStringStrict(30)
  vehicleNo?: string | null;

  @ApiPropertyOptional({
    type: 'string',
    format: 'date',
    example: '2026-09-12',
    description:
      'A calendar day, yyyy-MM-dd: another form is 400 VALIDATION_MATCHES, a day that does not exist (2026-02-30) 400 VALIDATION_IS_ISO8601, both on expectedOn, nothing posted. BO-G06 (13-12): not before the transfer\'s document date — 422 STOCK_TRANSFER_EXPECTED_BEFORE_DOC_DATE, field expectedOn. The same day is allowed.',
  })
  @NullableStringStrict(10)
  // Owner 13-12 (e): a malformed day is a 400 here, never a G06 rule quietly
  // skipped (expectedOnErrors compares yyyy-MM-dd text) nor a 500 at ::date.
  // Decorators register bottom-up and the house pipe reports a field's FIRST
  // failed constraint, so Matches sits last: a wrong form is
  // VALIDATION_MATCHES, a well-formed day that does not exist (2026-02-30)
  // VALIDATION_IS_ISO8601.
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'expectedOn must be a calendar date' })
  @Matches(ISO_DAY_PATTERN, { message: 'expectedOn must be yyyy-MM-dd' })
  expectedOn?: string | null;
}

/**
 * §9.2 — cancel, and ONLY a same-branch POSTED transfer reaches the engine.
 *
 * The engine's cancel guard refuses an IN_TRANSIT or RECEIVED OUT ("goods
 * that left cannot be cancelled on paper") and any POSTED TRANSFER_IN
 * ("un-receiving is a reverse transfer back to the sender"). Both surface as
 * 409 carrying the engine's own sentence, which reads as an instruction.
 */
export class CancelStockTransferDto extends StockTransferRefDto {
  @ApiProperty({
    minLength: 3,
    maxLength: 250,
    description:
      'Required even though the column is nullable: a cancelled transfer with no reason is unanswerable three months later.',
  })
  @TrimmedString(250)
  @MinLength(3, { message: 'reason must say something — at least 3 characters.' })
  @MaxLength(250)
  reason!: string;
}

/**
 * Notes 160 B — recall a branch despatch nobody received: the lorry never left,
 * or came straight back. Same body as a cancel; allowed only while it is
 * IN_TRANSIT and no receipt (a draft one included) names it.
 */
export class RecallStockTransferDto extends CancelStockTransferDto {}

/**
 * §1.1 — short-settle an IN_TRANSIT despatch whose remainder will never arrive.
 * Allowed only once every row has been received at least in part; the reason
 * is required because the loss has to land on somebody's ledger.
 */
export class SettleShortStockTransferDto {
  @ApiProperty({ format: 'uuid', description: 'The TRANSFER_OUT (despatch) to close.' })
  @RequiredUuid()
  outVoucherId!: string;

  @ApiProperty({ example: '2026-2027', minLength: 9, maxLength: 9, description: "The despatch's year." })
  @TrimmedString(9)
  @Matches(ACC_YEAR_PATTERN, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' })
  accYear!: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ format: 'uuid', description: 'The SENDING branch — the despatch is its document.' })
  @RequiredUuid()
  branchId!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'stock_reason_master row, direction OUT or BOTH (seeded: TRANSIT_LOSS). Its GL ledger takes the loss; unset, the STOCK_SHORTAGE role does.',
  })
  @RequiredUuid()
  reasonId!: string;

  @ApiPropertyOptional({ maxLength: 250, nullable: true })
  @NullableStringStrict(250)
  remarks?: string | null;

  @ApiPropertyOptional({ format: 'uuid', description: 'Falls back to the authenticated user.' })
  @OptionalUuid()
  userId?: string;
}
