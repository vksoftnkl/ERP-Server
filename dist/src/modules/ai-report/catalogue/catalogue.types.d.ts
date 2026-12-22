export type AiViewColumnType = 'text' | 'numeric' | 'integer' | 'date' | 'boolean' | 'uuid';
export interface AiViewColumn {
    readonly name: string;
    readonly type: AiViewColumnType;
    readonly meaning: string;
}
export interface AiView {
    readonly name: string;
    readonly title: string;
    readonly grain: string;
    readonly description: string;
    readonly columns: readonly AiViewColumn[];
    sql(): string;
}
export declare function itemJoins(itemIdExpr: string): string;
export declare const ITEM_SELECT = "\n       im.item_name_en::text AS item_name,\n       NULLIF(btrim(im.item_name_ta), '')::text AS item_name_tamil,\n       im.item_code::text AS item_code,\n       ig.itg_name::text AS group_name,\n       igp.itg_name::text AS parent_group_name,\n       ib.brand_name::text AS brand_name";
