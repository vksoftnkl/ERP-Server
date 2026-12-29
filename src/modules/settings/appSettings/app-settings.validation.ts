import { UUID_PATTERN } from 'src/common/dto/DtoTransforms';
import {
  AUTO_BARCODE_DIGITS_KEY,
  AUTO_BARCODE_LENGTH_KEY,
  PRODUCT_BARCODE_LENGTHS,
} from '../../Inventory/barcode-series/barcode-series.rules';
import {
  AppSettingValuePayload,
  AppSettingDataType,
  AppSettingScope,
  APP_SETTING_SCOPE_RANK,
  AppSettingsErrorDetail,
} from './types/app-settings-api.types';
import { AppSettingsErrorCode } from './types/app-settings-error-codes';

/**
 * The rules one catalog row imposes on a value — the columns
 * `fn_asv_check_scope()` reads before it lets an override through.
 *
 * Both services judge against this shape rather than a Prisma record, because
 * the catalog row being judged against is sometimes the one in the request (a
 * def whose data type is changing) rather than the one in the table.
 */
export interface AppSettingValueRules {
  asdKey: string;
  asdDataType: AppSettingDataType;
  asdAllowedValues: string[] | null;
  asdMinValue: number | null;
  asdMaxValue: number | null;
}

// Postgres' boolean input vocabulary, lower-cased. Written out rather than
// accepting only true/false so a value the DB would take is not refused here.
const BOOL_LITERALS = new Set([
  'true',
  'false',
  't',
  'f',
  'yes',
  'no',
  'y',
  'n',
  'on',
  'off',
  '1',
  '0',
]);
const INT_PATTERN = /^[+-]?\d+$/;
const DECIMAL_PATTERN = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
// The canonical date form. Postgres' ::date takes far more than this ('4 Jul
// 2026', 'today'), but a settings value is read back by a client that has to
// parse it too, so the API stores one shape.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Does `value` survive the cast `fn_app_settings` will perform on it?
 *
 * This is the check that matters most in the whole module: the resolver casts
 * blindly (`val::boolean`, `val::bigint`, …) for EVERY caller, so one
 * uncastable value — a default or an override — breaks the settings object for
 * everybody, not just for the row that holds it.
 */
export function isCastableToDataType(value: string, dataType: AppSettingDataType): boolean {
  switch (dataType) {
    case AppSettingDataType.BOOL:
      return BOOL_LITERALS.has(value.trim().toLowerCase());
    case AppSettingDataType.INT:
      return INT_PATTERN.test(value.trim());
    case AppSettingDataType.DECIMAL:
      return DECIMAL_PATTERN.test(value.trim()) && Number.isFinite(Number(value.trim()));
    case AppSettingDataType.UUID:
      return UUID_PATTERN.test(value.trim());
    case AppSettingDataType.DATE:
      return DATE_PATTERN.test(value.trim()) && !Number.isNaN(Date.parse(value.trim()));
    case AppSettingDataType.JSON:
      try {
        JSON.parse(value);
        return true;
      } catch {
        return false;
      }
    case AppSettingDataType.TEXT:
    default:
      return true;
  }
}

/**
 * Everything `fn_asv_check_scope()` says about a value, restated so the caller
 * is told which field is wrong instead of being handed a raw 23514 naming a
 * constraint it has never heard of.
 *
 * `null` is always legal — it is the deliberate blank, not a missing value.
 * Returns the details to report; an empty array means the DB will accept it.
 */
export function validateSettingValue(
  value: string | null | undefined,
  rules: AppSettingValueRules,
  field: string,
): AppSettingsErrorDetail[] {
  if (value === null || value === undefined) {
    return [];
  }
  if (!isCastableToDataType(value, rules.asdDataType)) {
    return [
      {
        field,
        code: AppSettingsErrorCode.VALUE_WRONG_TYPE,
        message: `"${value}" is not a valid ${rules.asdDataType} for setting "${rules.asdKey}"`,
      },
    ];
  }
  const details: AppSettingsErrorDetail[] = [];
  if (rules.asdAllowedValues && !rules.asdAllowedValues.includes(value)) {
    details.push({
      field,
      code: AppSettingsErrorCode.VALUE_NOT_ALLOWED,
      message:
        `"${value}" is not one of the allowed values for setting "${rules.asdKey}" ` +
        `(${rules.asdAllowedValues.join(', ')})`,
    });
  }
  // Range applies to the numeric types only — the same restriction the trigger
  // makes, so a min/max left on a TEXT row never silently rejects anything.
  if (
    rules.asdDataType === AppSettingDataType.INT ||
    rules.asdDataType === AppSettingDataType.DECIMAL
  ) {
    const numeric = Number(value.trim());
    if (rules.asdMinValue !== null && numeric < rules.asdMinValue) {
      details.push({
        field,
        code: AppSettingsErrorCode.VALUE_BELOW_MIN,
        message: `${numeric} is below the minimum ${rules.asdMinValue} for setting "${rules.asdKey}"`,
      });
    }
    if (rules.asdMaxValue !== null && numeric > rules.asdMaxValue) {
      details.push({
        field,
        code: AppSettingsErrorCode.VALUE_ABOVE_MAX,
        message: `${numeric} is above the maximum ${rules.asdMaxValue} for setting "${rules.asdKey}"`,
      });
    }
  }
  return details;
}

/**
 * `asd_allowed_values` as the list it is used as.
 *
 * The column is jsonb and ck_asd_allowed_values only says "an array", but
 * `fn_asv_check_scope` tests membership with `@> to_jsonb(asv_value)` — a JSON
 * STRING — so a non-string member could never match any value and is dropped
 * here rather than being reported as an option nobody can pick.
 */
export function toAllowedValues(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) {
    return null;
  }
  const values = raw.filter((value): value is string => typeof value === 'string');
  return values.length > 0 ? values : null;
}

// GLOBAL(1) … USER(5). An override may sit at the catalog's asd_max_scope or
// shallower, never deeper.
export function isScopeWithinMax(scope: AppSettingScope, maxScope: AppSettingScope): boolean {
  return APP_SETTING_SCOPE_RANK[scope] <= APP_SETTING_SCOPE_RANK[maxScope];
}

// ─── Per-key rules (sticker printing S-P1) ──────────────────────────────────

/** The cost-code cipher letters of label designs (company setting). */
export const LABEL_COST_CODE_KEY = 'inventory.label_cost_code';
/** The letters of the cost code's two paise digits (company setting); blank = whole rupees only. */
export const LABEL_COST_CODE_DECIMAL_KEY = 'inventory.label_cost_code_decimal';

const isCostCodeKey = (key: string): boolean =>
  key === LABEL_COST_CODE_KEY || key === LABEL_COST_CODE_DECIMAL_KEY;

/** Kit phase 1 A — the branch's bulk godown (UUID, max scope BRANCH; checked by the service). */
export const BULK_GODOWN_SETTING_KEY = 'inventory.bulk_godown';

/** Kit phase 1 B1 (N4) — the empty-bag scrap item a Make suggests (UUID, max scope COMPANY; checked by the service). */
export const EMPTY_BAG_ITEM_SETTING_KEY = 'inventory.empty_bag_item';

/** Pending GRNs (S-A) — the placeholder supplier a GRN is posted under when the real one is not known (UUID, max scope COMPANY; checked by the service). One spelling: purchase/common. */
export { GRN_UNKNOWN_SUPPLIER_KEY as GRN_UNKNOWN_SUPPLIER_SETTING_KEY } from '../../purchase/common/purchase-unknown-supplier';

/** Meat shop step 1 — the two shift start times (TEXT "HH:MM", 24-hour, max scope BRANCH). */
export const SHIFT1_START_KEY = 'meatshop.shift1_start';
export const SHIFT2_START_KEY = 'meatshop.shift2_start';
export const SHIFT_START_KEYS: readonly string[] = [SHIFT1_START_KEY, SHIFT2_START_KEY];

export const isShiftStartKey = (key: string): boolean => SHIFT_START_KEYS.includes(key);

/** A time of day as these keys store it: 24-hour HH:MM, 00:00 to 23:59. */
const TIME_OF_DAY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * A key's own spelling of its value, before it is checked and stored. The
 * cost-code letters are upper-cased and trimmed ("blackhorse" is stored
 * "BLACKHORSE"); a shift start time and the first digits are trimmed. Every other key passes
 * through untouched.
 */
export function normalizeKeyedValue(key: string, value: string | null): string | null {
  if (value === null) {
    return null;
  }
  if (isShiftStartKey(key) || key === AUTO_BARCODE_DIGITS_KEY) {
    return value.trim();
  }
  return isCostCodeKey(key) ? value.trim().toUpperCase() : value;
}

/**
 * Meat shop step 1 — a shift start time is a time of day, 24-hour HH:MM. Written for these
 * two keys only (till.day_cutoff has no format check). The blank (null) is NOT legal here,
 * unlike every other key: an empty shift start is no time of day, and the shift order could
 * not be judged against it. params.label is the {label} of the wording.
 */
export function shiftTimeErrors(
  key: string,
  value: string | null | undefined,
  label: string | null | undefined,
  field: string,
): Array<AppSettingsErrorDetail & { params: Record<string, string> }> {
  if (!isShiftStartKey(key) || (typeof value === 'string' && TIME_OF_DAY_PATTERN.test(value))) {
    return [];
  }
  return [
    {
      field,
      code: AppSettingsErrorCode.TIME_INVALID,
      message: `"${value ?? ''}" is not a time of day for setting "${key}": 24-hour HH:MM, like 06:00 or 13:30.`,
      params: { label: label?.trim() || key },
    },
  ];
}

/**
 * Shift 2 starts after shift 1. Two HH:MM texts compare as times; a side that is missing or
 * is not a time (a retired key, a value older than the check) is not judged.
 */
export function shiftOrderOk(
  shift1: string | null | undefined,
  shift2: string | null | undefined,
): boolean {
  if (!shift1 || !shift2 || !TIME_OF_DAY_PATTERN.test(shift1) || !TIME_OF_DAY_PATTERN.test(shift2)) {
    return true;
  }
  return shift2 > shift1;
}

/**
 * Rules a key carries beyond type / allowed list / range (app_setting_def has
 * no per-key rule hook, plan §3). `inventory.label_cost_code` and
 * `inventory.label_cost_code_decimal`, each on its own (the two are not compared):
 * exactly ten letters A-Z, none twice — the first stands for 0, so a repeat would
 * make two digits print the same letter. Null (the deliberate blank) is always legal.
 */
export function keyRuleErrors(
  key: string,
  value: string | null | undefined,
  field: string,
): AppSettingsErrorDetail[] {
  if (value === null || value === undefined || !isCostCodeKey(key)) {
    return [];
  }
  const letters = value.trim().toUpperCase();
  if (!/^[A-Z]{10}$/.test(letters) || new Set(letters).size !== 10) {
    return [
      {
        field,
        code: AppSettingsErrorCode.COST_CODE_INVALID,
        message:
          `"${value}" is not 10 different letters A-Z for setting "${key}" (the first letter ` +
          'stands for 0, the second for 1, …)',
      },
    ];
  }
  return [];
}

/** Barcode at print: a length real product barcodes have too. It is saved; the client only says so. */
export function barcodeLengthWarnings(
  saved: readonly Pick<AppSettingValuePayload, 'asvSettingKey' | 'asvValue'>[],
): Array<AppSettingsErrorDetail & { params: Record<string, string> }> {
  return saved.flatMap(({ asvSettingKey, asvValue }, index) =>
    asvSettingKey === AUTO_BARCODE_LENGTH_KEY && PRODUCT_BARCODE_LENGTHS.includes(Number(asvValue))
      ? [
          {
            field: `data[${index}].asvValue`,
            code: AppSettingsErrorCode.BARCODE_LENGTH_PRODUCT,
            message: 'Real product barcodes have this length too.',
            params: { length: String(Number(asvValue)) },
          },
        ]
      : [],
  );
}
