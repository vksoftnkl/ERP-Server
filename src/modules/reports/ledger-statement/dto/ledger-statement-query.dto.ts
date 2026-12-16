import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import {
  OptionalQueryBoolean,
  OptionalQueryInt,
  OptionalTrimmedString,
  OptionalUpperMaxString,
  OptionalUuid,
  RequiredUuid,
  UpperMaxString,
} from 'src/common/dto/dtoDecorators';

/**
 * Plan §5 — the query keys. Own DTOs, shared with no other route (§2): when the
 * voucher / ledger routes change shape, this module does not move.
 */
const ACC_YEAR_PATTERN = /^\d{4}-\d{4}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
/** 2026-12-15 §5.2 — `"3,12,24"`: voucher type ids, comma-separated, no spaces. */
const VOUCHER_TYPE_IDS_PATTERN = /^\d+(,\d+)*$/;
const VOUCHER_TYPE_IDS_DOC =
  'accounts.acc_voucher_types ids, comma-separated ("3,12,24"). Absent = every type. Rows of ' +
  'other types are hidden AFTER the running balance is taken, so a shown row keeps the ' +
  'ledger’s true balance. An id the table does not have → 422 VOUCHER_TYPE_UNKNOWN.';
const DATE_PAIR_MESSAGE = 'Send fromDate and toDate together (YYYY-MM-DD), or neither.';

/** `companyId · accYear · branchId?` — the part every route shares. */
export class LedgerStatementYearDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ example: '2026-2027', description: "'YYYY-YYYY', second half = first + 1." })
  @UpperMaxString(9)
  @Matches(ACC_YEAR_PATTERN, { message: 'accYear must look like 2026-2027' })
  accYear!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      "Absent = All branches: every opening set (company-level + every branch's) and every " +
      "branch's legs. A branch = that branch's opening set and legs only.",
  })
  @OptionalUuid()
  branchId?: string;
}

/** `LedgerStatementScopeDto` of the plan — the year scope plus the ledger. `/monthly` takes it as is. */
export class LedgerStatementScopeDto extends LedgerStatementYearDto {
  @ApiProperty({ format: 'uuid', description: 'accounts.acc_ledger_master.led_id' })
  @RequiredUuid()
  ledgerId!: string;
}

/** `/header`, `/daily`: the scope plus the period. */
export class LedgerStatementRangeDto extends LedgerStatementScopeDto {
  @ApiProperty({ example: '2026-08-01', description: 'YYYY-MM-DD, inside the fiscal year.' })
  @IsString()
  @Matches(DATE_PATTERN, { message: 'fromDate must be YYYY-MM-DD' })
  fromDate!: string;

  @ApiProperty({
    example: '2026-09-25',
    description: 'YYYY-MM-DD, inside the fiscal year, ≥ fromDate.',
  })
  @IsString()
  @Matches(DATE_PATTERN, { message: 'toDate must be YYYY-MM-DD' })
  toDate!: string;
}

/** `/export`: the rows of `/vouchers`, unpaged. */
export class LedgerStatementExportDto extends LedgerStatementRangeDto {
  @ApiPropertyOptional({
    default: true,
    description:
      'false hides a cancelled pair — BOTH halves, and only when both fall inside the range. A ' +
      'lone half is shown regardless (pairOutsideRange: true): it moves this period’s balance.',
  })
  @OptionalQueryBoolean()
  includeCancelled?: boolean;

  @ApiPropertyOptional({ default: true, description: 'Fill billRefs[] (§8).' })
  @OptionalQueryBoolean()
  withBillRefs?: boolean;

  @ApiPropertyOptional({
    default: false,
    description: 'L4 — inline every leg of each row’s voucher (the Contra legs checkbox).',
  })
  @OptionalQueryBoolean()
  withLegs?: boolean;

  @ApiPropertyOptional({ example: '3,12,24', description: VOUCHER_TYPE_IDS_DOC })
  @OptionalTrimmedString(400)
  @Matches(VOUCHER_TYPE_IDS_PATTERN, { message: 'voucherTypeIds must look like 3,12,24' })
  voucherTypeIds?: string;
}

/** `/vouchers`: `/export` plus paging. */
export class LedgerStatementVouchersDto extends LedgerStatementExportDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @OptionalQueryInt(1)
  page?: number;

  @ApiPropertyOptional({ default: 200, minimum: 1, maximum: 1000 })
  @OptionalQueryInt(1, 1000)
  pageSize?: number;
}

/** `/ledgers` — the picker. */
export class LedgerStatementLedgersDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiPropertyOptional({
    description: 'Matches name, alias, short name, GSTIN or phone (case-insensitive, contains).',
  })
  @OptionalTrimmedString(100)
  search?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'accounts.acc_group_master.acc_group_id — PgUp / PgDn walk one group.',
  })
  @OptionalUuid()
  groupId?: string;

  @ApiPropertyOptional({ default: 30, minimum: 1, maximum: 100 })
  @OptionalQueryInt(1, 100)
  limit?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      '2026-12-15 (walk) — a ledger id. Answers `neighbours` {prev, next}: the ledger just before and ' +
      'just after it in the picker order (name, then id), inside groupId (default: the ledger’s own ' +
      'group). items is [] then; search, limit and withBalance are ignored; companyId and includeDeleted apply.',
  })
  @OptionalUuid()
  around?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Party rules D1-7 ("Show deleted"): true lists deleted ledgers too, each with isDeleted: true. Their statement opens read-only.',
  })
  @OptionalQueryBoolean()
  includeDeleted?: boolean;

  @ApiPropertyOptional({
    default: false,
    description:
      '2026-12-15 — add each ledger’s balance (the year’s opening set of every branch plus the ' +
      'legs dated up to min(today IST, year end)). Needs accYear, else 400 YEAR_UNKNOWN.',
  })
  @OptionalQueryBoolean()
  withBalance?: boolean;

  @ApiPropertyOptional({
    example: '2026-2027',
    description: "'YYYY-YYYY' — the year of the balances; needed with withBalance=true.",
  })
  @OptionalUpperMaxString(9)
  @Matches(ACC_YEAR_PATTERN, { message: 'accYear must look like 2026-2027' })
  accYear?: string;
}

/** `/voucher-legs` — Alt+F1 / the ▾ toggle. */
export class LedgerStatementVoucherLegsDto {
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  companyId!: string;

  @ApiProperty({ example: '2026-2027' })
  @UpperMaxString(9)
  @MaxLength(9)
  @Matches(ACC_YEAR_PATTERN, { message: 'accYear must look like 2026-2027' })
  accYear!: string;

  @ApiProperty({ format: 'uuid', description: 'accounts.acc_voucher_header.avh_voucher_id' })
  @RequiredUuid()
  voucherId!: string;

  @ApiProperty({ format: 'uuid', description: 'The statement’s ledger — marks isThisLedger.' })
  @RequiredUuid()
  ledgerId!: string;
}

/**
 * `/monthly` — the scope, plus (2026-12-15 LS-10) an optional period and type
 * filter for the month-total rows. fromDate and toDate go together. Without
 * them the answer is the whole year, exactly as before.
 */
export class LedgerStatementMonthlyDto extends LedgerStatementScopeDto {
  @ApiPropertyOptional({
    example: '2026-08-01',
    description:
      'YYYY-MM-DD inside the year, with toDate (both or neither). months then covers only the ' +
      'months touching the range; debit / credit count only dates inside it.',
  })
  @ValidateIf((o: LedgerStatementMonthlyDto) => o.fromDate !== undefined || o.toDate !== undefined)
  // Decorators register bottom-up: IsString (the missing half) is reported first.
  @Matches(DATE_PATTERN, { message: 'fromDate must be YYYY-MM-DD' })
  @IsString({ message: DATE_PAIR_MESSAGE })
  fromDate?: string;

  @ApiPropertyOptional({
    example: '2026-09-25',
    description: 'YYYY-MM-DD inside the year, ≥ fromDate (both or neither). The last month closes here.',
  })
  @ValidateIf((o: LedgerStatementMonthlyDto) => o.fromDate !== undefined || o.toDate !== undefined)
  // Decorators register bottom-up: IsString (the missing half) is reported first.
  @Matches(DATE_PATTERN, { message: 'toDate must be YYYY-MM-DD' })
  @IsString({ message: DATE_PAIR_MESSAGE })
  toDate?: string;

  @ApiPropertyOptional({
    default: true,
    description:
      '2026-12-15 — same row filter as /vouchers: false takes a cancelled pair (both halves, only when both fall inside the range) out of each month’s debit / credit. Opening and closing do not change (a pair nets to zero).',
  })
  @OptionalQueryBoolean()
  includeCancelled?: boolean;

  @ApiPropertyOptional({
    example: '3,12,24',
    description:
      VOUCHER_TYPE_IDS_DOC + ' Here it narrows debit / credit only; closings stay the true balance.',
  })
  @OptionalTrimmedString(400)
  @Matches(VOUCHER_TYPE_IDS_PATTERN, { message: 'voucherTypeIds must look like 3,12,24' })
  voucherTypeIds?: string;
}
