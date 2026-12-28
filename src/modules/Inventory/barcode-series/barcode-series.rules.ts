/**
 * Barcodes made when a sticker is printed: the pure rules of the counter
 * (inventory.item_barcode_series). No Prisma, no Nest. Plan of record:
 * Shared/Prathap/printing/sticker-printing/auto-barcode/plan.md, sections 3.4 to 3.7.
 */

/** The three branch settings under Inventory > Labels. */
export const AUTO_BARCODE_KEY = 'inventory.label_auto_barcode';
export const AUTO_BARCODE_LENGTH_KEY = 'inventory.label_auto_barcode_length';
export const AUTO_BARCODE_DIGITS_KEY = 'inventory.label_auto_barcode_digits';
export const WEIGHT_BARCODE_KEY = 'sales.weight_barcode';

const AUTO_BARCODE_KEYS: readonly string[] = [
  AUTO_BARCODE_KEY,
  AUTO_BARCODE_LENGTH_KEY,
  AUTO_BARCODE_DIGITS_KEY,
];
export const isAutoBarcodeKey = (key: string): boolean => AUTO_BARCODE_KEYS.includes(key);

/** The catalog default, for a length somebody blanked. */
export const AUTO_BARCODE_DEFAULT_LENGTH = 6;
/** "left" turns yellow below this (D9). */
export const AUTO_BARCODE_LOW_LEFT = 500;
/** EAN-8, UPC-A and EAN-13: real product barcodes have these lengths too. */
export const PRODUCT_BARCODE_LENGTHS: readonly number[] = [8, 12, 13];

/** ck_ibs_first_digits: 1 to 3 digits, the first not 0. */
export const firstDigitsOk = (digits: string): boolean => /^[1-9][0-9]{0,2}$/.test(digits);

/** How many numbers a range has: 2 first digits at length 6 = 9,999. */
export const rangeTotal = (digits: string, length: number): number =>
  10 ** (length - digits.length) - 1;

/** Running number 483 of 11 at length 6 = 110483. */
export const barcodeOf = (digits: string, length: number, runningNo: number): string =>
  digits + String(runningNo).padStart(length - digits.length, '0');

export interface WeightRule {
  prefix: string;
  /** Prefix + item code + value, without the check digit. */
  bodyLength: number;
}

/** sales.weight_barcode as the counter reads it (NexERP WeightBarcode::fromJson); null = off. */
export function weightRuleOf(json: string | null | undefined): WeightRule | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json ?? '');
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const { prefix, itemLen, valueLen } = raw as Record<string, unknown>;
  const start =
    typeof prefix === 'string' || typeof prefix === 'number' ? String(prefix).trim() : '';
  const item = Math.trunc(Number(itemLen));
  const value = Math.trunc(Number(valueLen));
  return start && item > 0 && value > 0
    ? { prefix: start, bodyLength: start.length + item + value }
    : null;
}

const weightLength = (rule: WeightRule, length: number): boolean =>
  length === rule.bodyLength || length === rule.bodyLength + 1;

/** The bill would split this barcode as a weight label (WeightBarcode::split). */
export const isWeightLabel = (rule: WeightRule, barcode: string): boolean =>
  weightLength(rule, barcode.length) && barcode.startsWith(rule.prefix);

/** Some number of the range would be split as a weight label. */
export const rangeHitsWeightRule = (rule: WeightRule, digits: string, length: number): boolean =>
  weightLength(rule, length) && (rule.prefix.startsWith(digits) || digits.startsWith(rule.prefix));

/** Every number of the range is read as a weight label. */
export const rangeIsWeightLabels = (rule: WeightRule, digits: string, length: number): boolean =>
  weightLength(rule, length) && digits.startsWith(rule.prefix);

/**
 * The first running number from `from` on that no weight rule reads: a rule on part of the range
 * takes one unbroken piece of it, so it is stepped over at once.
 */
export function afterWeightLabels(
  rules: readonly WeightRule[],
  digits: string,
  length: number,
  from: number,
): number {
  const last = rangeTotal(digits, length);
  let next = from;
  while (next <= last) {
    const barcode = barcodeOf(digits, length, next);
    const hit = rules.find((rule) => isWeightLabel(rule, barcode));
    if (!hit) {
      break;
    }
    const piece = 10 ** (length - hit.prefix.length);
    next = (Math.floor(next / piece) + 1) * piece;
  }
  return next;
}

/**
 * The barcode a sticker of this unit prints when it has no textile batch: the
 * unit's own EAN (default first), else the item's Barcode box for the default
 * unit. `ownUnitsOnly` (the branch makes barcodes at print): a Barcode box that
 * is the EAN of ANOTHER unit is not this unit's, so a piece never prints the
 * number of its box (D7). Without it the answer is as it always was.
 */
export function barcodeOfUnit(args: {
  unitId: string;
  isDefaultUnit: boolean;
  itemBarcode: string | null;
  /** The EANs of each unit of the item, default first. */
  eans: ReadonlyMap<string, readonly string[]>;
  itemUnitIds: readonly string[];
  ownUnitsOnly: boolean;
}): { barcode: string; source: 'UNIT' | 'ITEM' } | null {
  const own = args.eans.get(args.unitId)?.[0];
  if (own) {
    return { barcode: own, source: 'UNIT' };
  }
  const box = args.itemBarcode;
  if (!args.isDefaultUnit || !box) {
    return null;
  }
  const ofAnotherUnit =
    args.ownUnitsOnly &&
    args.itemUnitIds.some((id) =>
      args.eans.get(id)?.some((code) => code.toLowerCase() === box.toLowerCase()),
    );
  return ofAnotherUnit ? null : { barcode: box, source: 'ITEM' };
}
