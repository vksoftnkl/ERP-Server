import { Prisma } from '@prisma/client';
import { ItemErrorCode } from './types/item-error-codes';
export declare const ITEM_COUNT_KEYS: readonly ["item_count_with_weight", "item_count_unit_id", "item_count_min_kg", "item_count_max_kg"];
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
export type ItemCountState = ItemCountStored;
export declare function resolveItemCountFields(sent: ItemCountSent, stored: ItemCountStored | null): ItemCountState | null;
export declare const ITEM_COUNT_CHECKS: Readonly<Record<string, {
    field: string;
    code: ItemErrorCode;
}>>;
