import type { ItemCompositePayload } from './types/item-composite-api.types';
export declare const ITEM_REVISION_SCREEN_NAME = "Item Revision";
export declare const ITEM_REVISION_TABLE = "item_master";
export interface ItemRevisionSnapshot {
    header: Record<string, unknown>;
    lines: Array<Record<string, unknown>>;
}
export declare function itemRevisionSnapshot(composite: ItemCompositePayload): ItemRevisionSnapshot;
export declare function sameRevision(a: ItemRevisionSnapshot | null, b: ItemRevisionSnapshot): boolean;
