import type { ItemMaster } from '@prisma/client';
export interface MadeFromItemFields {
    item_stock_policy: string;
    item_stock_policy_at_bill: boolean;
    item_is_pack_of_input: boolean;
    item_packing_charge: number;
    item_food_type: string | null;
    item_label_note: string | null;
    item_is_scrap: boolean;
    item_scrap_rate: number | null;
    item_scrap_of_item_id: string | null;
}
export interface RetiredKitTicks {
    item_is_kit: boolean;
    item_auto_break: boolean;
    item_auto_make: boolean;
}
type MadeFromColumns = Pick<ItemMaster, 'itemStockPolicy' | 'itemIsPackOfInput' | 'itemPackingCharge' | 'itemFoodType' | 'itemLabelNote' | 'itemIsScrap' | 'itemScrapRate' | 'itemScrapOfItemId'>;
export declare function madeFromItemFields(record: MadeFromColumns): MadeFromItemFields;
export declare function retiredKitTicks(record: Pick<ItemMaster, 'itemIsKit' | 'itemAutoBreak' | 'itemAutoMake'>): RetiredKitTicks;
export {};
