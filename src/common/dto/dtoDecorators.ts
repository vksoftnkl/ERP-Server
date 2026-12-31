import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsNumberString,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateIf,
} from 'class-validator';
import {
  toInteger,
  toNullableDate,
  toNullableIdString,
  toNullableInteger,
  toNullableIntegerStrict,
  toLowerTrimmed,
  toNullableLowerString,
  toNullableNumberStrict,
  toNullableString,
  toNullableStringStrict,
  toNullableUpperString,
  toNullableUuid,
  toOptionalBoolean,
  toOptionalDate,
  toOptionalDateString,
  toOptionalIdString,
  toOptionalInteger,
  toOptionalIntegerArray,
  toOptionalNumber,
  toOptionalTimeString,
  toOptionalTrimmedString,
  toOptionalUuid,
  toRequiredUuid,
  toTrimmedString,
  toUpperTrimmed,
  TIME_PATTERN,
  UUID_PATTERN,
} from './DtoTransforms';
export const SkipOnNullish = () => ValidateIf((_, value) => value !== null && value !== undefined);
export const NullableString = (maxLength?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableString(value)),
    SkipOnNullish(),
    IsString(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
export const NullableStringStrict = (maxLength?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableStringStrict(value)),
    SkipOnNullish(),
    IsString(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
export const NullableUpperString = (exactLength?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableUpperString(value)),
    SkipOnNullish(),
    IsString(),
    ...(exactLength !== undefined ? [Length(exactLength, exactLength)] : []),
  );
export const NullableUpperMaxString = (maxLength?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableUpperString(value)),
    SkipOnNullish(),
    IsString(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
// Lowercase counterpart of NullableUpperMaxString, for columns whose stored form
// is lower case rather than upper.
export const NullableLowerMaxString = (maxLength?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableLowerString(value)),
    SkipOnNullish(),
    IsString(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
export const NullableEmail = (maxLength?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableString(value)),
    SkipOnNullish(),
    IsEmail(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
export const NullableDateString = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableStringStrict(value)),
    SkipOnNullish(),
    IsDateString(),
  );
// UUID_PATTERN spells out the nil/max alternatives, so the default Matches
// message ("must match /…/ regular expression") is unreadable — name the rule.
// Notes 119: named `isUuid`, not `matches`, so a refusal's code is
// VALIDATION_IS_UUID — what the client words "a wrong id" by.
const IsHouseUuid = () =>
  ValidateBy({
    name: 'isUuid',
    validator: {
      validate: (value: unknown) => typeof value === 'string' && UUID_PATTERN.test(value),
      defaultMessage: () => '$property must be a valid UUID',
    },
  });
export const NullableUuid = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableUuid(value)),
    SkipOnNullish(),
    IsHouseUuid(),
  );
export const OptionalUuid = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalUuid(value)),
    IsHouseUuid(),
  );
export const RequiredUuid = () =>
  applyDecorators(
    Transform(({ value }) => toRequiredUuid(value)),
    IsHouseUuid(),
  );
export const OptionalDateString = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalDateString(value)),
    IsDateString(),
  );
export const OptionalDate = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalDate(value)),
    IsDate(),
  );
export const NullableDate = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableDate(value)),
    SkipOnNullish(),
    IsDate(),
  );
export const OptionalTimeString = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalTimeString(value)),
    IsString(),
    Matches(TIME_PATTERN),
  );
export const NullableInteger = (min?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableIntegerStrict(value)),
    SkipOnNullish(),
    IsInt(),
    ...(min !== undefined ? [Min(min)] : []),
  );
export const NullableIntegerNaN = (min?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableInteger(value)),
    SkipOnNullish(),
    IsInt(),
    ...(min !== undefined ? [Min(min)] : []),
  );
export const NullableNumber = (min?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableNumberStrict(value)),
    SkipOnNullish(),
    IsNumber(),
    ...(min !== undefined ? [Min(min)] : []),
  );
export const OptionalNumber = (min?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalNumber(value)),
    IsNumber(),
    ...(min !== undefined ? [Min(min)] : []),
  );
export const RequiredNumber = (min?: number) =>
  applyDecorators(
    Transform(({ value }) => toOptionalNumber(value)),
    IsNumber(),
    ...(min !== undefined ? [Min(min)] : []),
  );
export const RequiredInteger = (min?: number, max?: number) =>
  applyDecorators(
    Transform(({ value }) => toInteger(value)),
    IsInt(),
    ...(min !== undefined ? [Min(min)] : []),
    ...(max !== undefined ? [Max(max)] : []),
  );
export const OptionalInteger = (min?: number, max?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalInteger(value)),
    IsInt(),
    ...(min !== undefined ? [Min(min)] : []),
    ...(max !== undefined ? [Max(max)] : []),
  );
export const OptionalNumberString = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalIdString(value)),
    IsNumberString({ no_symbols: true }),
  );
export const NullableNumberString = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toNullableIdString(value)),
    SkipOnNullish(),
    IsNumberString({ no_symbols: true }),
  );
export const OptionalIntegerArray = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalIntegerArray(value)),
    IsArray(),
    IsInt({ each: true }),
  );
export const OptionalBoolean = () => applyDecorators(IsOptional(), IsBoolean());
/**
 * An optional boolean that may arrive as a query string.
 *
 * Reads `obj[key]` — the RAW source value — and not `value`. The global
 * ValidationPipe runs with `enableImplicitConversion: true`, which coerces a
 * query string to the property's declared type BEFORE this transform sees it,
 * and `Boolean('false')` is `true`. So `?flag=false`, `?flag=0` and `?flag=no`
 * all arrived here as `true`, and every string branch in toOptionalBoolean was
 * dead code. Taking the value from `obj` sidesteps the coercion entirely.
 *
 * Body DTOs are unaffected: a real boolean in JSON is already the right type
 * and toOptionalBoolean returns it unchanged.
 */
export const OptionalQueryBoolean = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ obj, key }) =>
      toOptionalBoolean((obj as Record<string, unknown> | undefined)?.[key]),
    ),
    IsBoolean(),
  );
/**
 * A body boolean for a NOT NULL column (notes 137 A3 / D8). It reads the value
 * the same way OptionalQueryBoolean does, from the RAW source, so
 * enableImplicitConversion cannot turn the string "false" into true. null
 * reads as "not sent": an update keeps the stored value and a create takes the
 * column's default. OptionalBoolean let null through to the write, and the NOT
 * NULL column turned it into a 500.
 */
export const OptionalNotNullBoolean = () => OptionalQueryBoolean();
export const OptionalQueryInt = (min?: number, max?: number) => OptionalInteger(min, max);
export const TrimmedString = (maxLength?: number) =>
  applyDecorators(
    Transform(({ value }) => toTrimmedString(value)),
    IsString(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
export const OptionalTrimmedString = (maxLength?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalTrimmedString(value)),
    IsString(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
export const UpperString = (exactLength: number) =>
  applyDecorators(
    Transform(({ value }) => toUpperTrimmed(value)),
    IsString(),
    Length(exactLength, exactLength),
  );
export const UpperMaxString = (maxLength?: number) =>
  applyDecorators(
    Transform(({ value }) => toUpperTrimmed(value)),
    IsString(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
export const OptionalUpperString = (exactLength: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toUpperTrimmed(value)),
    IsString(),
    Length(exactLength, exactLength),
  );
export const OptionalUpperMaxString = (maxLength?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toUpperTrimmed(value)),
    IsString(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
// Lower-case counterpart of OptionalUpperMaxString, for columns whose stored
// form is lower case — e.g. app_setting_def.asd_key, which ck_asd_key requires
// to be dotted lowercase.
export const OptionalLowerMaxString = (maxLength?: number) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toLowerTrimmed(value)),
    IsString(),
    ...(maxLength !== undefined ? [MaxLength(maxLength)] : []),
  );
export * from './DtoTransforms';

// ─── lists with filters (moved here from bug-log.dto.ts for the WhatsApp Log) ───

/** '' or absent = no filter; else the upper-cased value must be one of `values`. */
export const OptionalUpperIn = (values: readonly string[]) =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }) => toOptionalTrimmedString(value)?.toUpperCase()),
    IsIn([...values]),
  );

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_BUT_LINE_BREAKS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
/**
 * No control characters: U+0000–U+001F and U+007F (`allowLineBreaks`: tab, LF and CR may stay, for a
 * note). Postgres refuses a NUL in text, so a%00b reached the database and answered 500; it is now
 * 400 VALIDATION_NO_CONTROL_CHARS (worded by the catalogue's VALIDATION_* row).
 */
export const NoControlChars = (allowLineBreaks = false) =>
  ValidateBy({
    name: 'noControlChars',
    validator: {
      validate: (value: unknown) =>
        typeof value !== 'string' || !(allowLineBreaks ? CONTROL_CHARS_BUT_LINE_BREAKS : CONTROL_CHARS).test(value),
      defaultMessage: () => '$property must not hold control characters',
    },
  });

/** A real calendar day YYYY-MM-DD (an IST day; 2026-02-30 is refused). */
const IsIsoDay = () =>
  applyDecorators(
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: '$property must be YYYY-MM-DD' }),
    IsISO8601({ strict: true, strictSeparator: true }, { message: '$property must be a real day (YYYY-MM-DD)' }),
  );
/** '' or absent = no bound. */
export const OptionalIsoDay = () =>
  applyDecorators(IsOptional(), Transform(({ value }) => toOptionalTrimmedString(value)), IsIsoDay());
export const RequiredIsoDay = () => applyDecorators(Transform(({ value }) => toTrimmedString(value)), IsIsoDay());
