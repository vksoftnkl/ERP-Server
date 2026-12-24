import { Prisma } from '@prisma/client';
import { throwUnprocessable } from 'src/common/utils/module-service.utils';
import type { ItemErrorDetail } from './types/item-api.types';
import { ItemErrorCode } from './types/item-error-codes';

/**
 * Meat shop step 1 (plan 2026-12-23 §5) — "Count with weight" on an item: the tick, the unit
 * of the count (for example Birds) and the kg per 1 count unit limits.
 *
 * Step 1 stores the four values only; the entries that read them are steps 2 to 4.
 *
 * The rules, the same ones the CHECKs hold (ck_item_count_fields / _unit / _kg), answered
 * here first so a bad save is a worded 422 and not a raw 23514:
 *  - tick off  → the unit and both limits are stored empty, whatever was sent;
 *  - tick on   → a count unit is needed (ITEM_COUNT_UNIT_REQUIRED);
 *  - a limit that is given is above 0, and "to" is more than "from" when both are given
 *    (ITEM_COUNT_KG_INVALID). Both empty, or one empty, is allowed: no check on that side.
 *
 * A key that is not sent keeps its stored value (an older desktop does not know the keys),
 * so the rules are judged on the item AS THIS SAVE LEAVES IT.
 */
export const ITEM_COUNT_KEYS = [
  'item_count_with_weight',
  'item_count_unit_id',
  'item_count_min_kg',
  'item_count_max_kg',
] as const;

/** numeric(9,3): the scale the column rounds to. */
const KG_SCALE = 3;

export interface ItemCountSent {
  item_count_with_weight?: boolean;
  item_count_unit_id?: string | null;
  item_count_min_kg?: number | null;
  item_count_max_kg?: number | null;
}

export interface ItemCountStored {
  itemCountWithWeight: boolean;
  itemCountUnitId: string | null;
  itemCountMinKg: Prisma.Decimal | null;
  itemCountMaxKg: Prisma.Decimal | null;
}

/** The four columns as the save leaves them. */
export type ItemCountState = ItemCountStored;

const toKg = (value: number | Prisma.Decimal | null | undefined): Prisma.Decimal | null =>
  value === null || value === undefined
    ? null
    : new Prisma.Decimal(value).toDecimalPlaces(KG_SCALE, Prisma.Decimal.ROUND_HALF_UP);

/**
 * The count-with-weight columns after this save, or null when the save sends none of the
 * four keys (nothing to write: an edit keeps what is stored, a create takes the column
 * defaults — tick off, the rest empty).
 */
export function resolveItemCountFields(
  sent: ItemCountSent,
  stored: ItemCountStored | null,
): ItemCountState | null {
  if (ITEM_COUNT_KEYS.every((key) => sent[key] === undefined)) {
    return null;
  }
  const ticked =
    sent.item_count_with_weight !== undefined
      ? sent.item_count_with_weight === true
      : (stored?.itemCountWithWeight ?? false);
  if (!ticked) {
    return {
      itemCountWithWeight: false,
      itemCountUnitId: null,
      itemCountMinKg: null,
      itemCountMaxKg: null,
    };
  }
  const unitId =
    sent.item_count_unit_id !== undefined
      ? sent.item_count_unit_id || null
      : (stored?.itemCountUnitId ?? null);
  if (!unitId) {
    throwUnprocessable<ItemErrorDetail>('Count with weight check', [
      {
        field: 'item_count_unit_id',
        code: ItemErrorCode.COUNT_UNIT_REQUIRED,
        message: 'item_count_with_weight is ticked: item_count_unit_id is required.',
      },
    ]);
  }
  const minKg = toKg(
    sent.item_count_min_kg !== undefined ? sent.item_count_min_kg : stored?.itemCountMinKg,
  );
  const maxKg = toKg(
    sent.item_count_max_kg !== undefined ? sent.item_count_max_kg : stored?.itemCountMaxKg,
  );
  const minBad = minKg !== null && !minKg.greaterThan(0);
  const maxBad = maxKg !== null && (!maxKg.greaterThan(0) || (minKg !== null && !maxKg.greaterThan(minKg)));
  if (minBad || maxBad) {
    throwUnprocessable<ItemErrorDetail>('Count with weight check', [
      {
        field: minBad ? 'item_count_min_kg' : 'item_count_max_kg',
        code: ItemErrorCode.COUNT_KG_INVALID,
        message:
          'item_count_min_kg must be above 0 and item_count_max_kg must be more than ' +
          'item_count_min_kg (3 decimals); either may be null.',
      },
    ]);
  }
  return {
    itemCountWithWeight: true,
    itemCountUnitId: unitId,
    itemCountMinKg: minKg,
    itemCountMaxKg: maxKg,
  };
}

/** item_master's count-with-weight CHECKs, by name, and the refusal each one is. */
export const ITEM_COUNT_CHECKS: Readonly<Record<string, { field: string; code: ItemErrorCode }>> = {
  ck_item_count_unit: { field: 'item_count_unit_id', code: ItemErrorCode.COUNT_UNIT_REQUIRED },
  ck_item_count_fields: { field: 'item_count_unit_id', code: ItemErrorCode.COUNT_UNIT_REQUIRED },
  ck_item_count_kg: { field: 'item_count_max_kg', code: ItemErrorCode.COUNT_KG_INVALID },
};
