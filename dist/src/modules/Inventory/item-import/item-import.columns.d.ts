import { type ImportColumnSpec } from "../../../common/master-import/import-columns";
import type { ImportCheckColumn, ImportColumnKind } from "../../../common/master-import/import-types";
import type { ImportFormField } from "../../../common/master-import/import-visibility";
import type { ItemImportPriceLevel } from './types/item-import-api.types';
export type ItemColumnBlock = 'ITEM' | 'U1' | 'U2' | 'U3' | 'MORE';
interface BaseColumn {
    key: string;
    header: string;
    kind: ImportColumnKind;
    block: ItemColumnBlock;
    maxLength?: number;
    always?: boolean;
    required?: boolean;
    formField?: string;
    aliases?: string[];
}
export declare const UNIT_KEYS: {
    readonly unit: (n: 1 | 2 | 3) => string;
    readonly count: (n: 2 | 3) => string;
    readonly weight: (n: 1 | 2 | 3) => string;
    readonly barcode: (n: 1 | 2 | 3) => string;
};
export declare const DEFAULT_UNIT_KEY = "default_unit";
export declare const BIG_UNIT_KEY = "big_unit";
export declare const SWITCH_KEYS: {
    readonly prices: "price_with_tax";
    readonly cost: "cost_with_tax";
};
export declare const PRICE_KEYS: {
    readonly cost: (n: number) => string;
    readonly price: (n: number, slot: string) => string;
    readonly mrp: (n: number) => string;
    readonly min: (n: number) => string;
};
export declare const REORDER_KEYS: {
    readonly godown: "ro_godown";
    readonly min: "ro_min";
    readonly max: "ro_max";
    readonly level: "ro_level";
    readonly qty: "ro_qty";
    readonly type: "ro_type";
};
export declare const YESNO_ATTRIBUTES: readonly BaseColumn[];
export declare const ITC_WORDS: readonly {
    word: string;
    value: string | null;
}[];
export declare const FOOD_TYPE_WORDS: readonly {
    word: string;
    value: string;
}[];
export declare const STOCK_POLICY_ALL_WORDS: Record<string, string>;
export declare const REORDER_TYPE_WORDS: readonly string[];
export interface ItemColumnsInput {
    formFields: readonly ImportFormField[];
    levels: readonly (ItemImportPriceLevel & {
        on: boolean;
    })[];
    skipMrp: boolean;
}
export declare function mrpOffKeys(skipMrp: boolean): Set<string>;
export declare function offLevelKeys(levels: ItemColumnsInput['levels']): Set<string>;
export declare function itemColumns(input: ItemColumnsInput): ImportColumnSpec[];
export declare function itemColumnBlocks(levels: ItemColumnsInput['levels']): Map<string, ItemColumnBlock>;
export declare function gridLead(slots: readonly string[]): string[];
export declare function gridColumns(specs: readonly ImportColumnSpec[], inFile: ReadonlySet<string>, slots: readonly string[]): ImportCheckColumn[];
export declare function unitNoOf(key: string): 1 | 2 | 3 | null;
export declare const OLD_TEMPLATE_HEADERS: readonly string[];
export declare function oldTemplateMarker(headers: readonly string[]): string | null;
export {};
