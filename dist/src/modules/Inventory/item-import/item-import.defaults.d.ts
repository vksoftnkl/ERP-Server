import type { ImportColumnSpec } from "../../../common/master-import/import-columns";
import { type ImportResolvedDefault } from "../../../common/master-import/import-defaults";
import type { ImportDefaultEntry, ImportDefaultSource } from "../../../common/master-import/import-types";
import type { ItemImportMasters } from './item-import.lookups';
export declare const ITEM_TEMPLATE_SETTING_KEY = "masters.item_form_defaults";
export declare const TEMPLATE_YESNO_KEYS: readonly string[];
export declare const CARD_START: Readonly<Record<string, boolean | number | string | null>>;
export interface TemplateUnitRow {
    unitId: string;
    name: string;
    isBase: boolean;
    row: Record<string, unknown>;
}
export interface ItemImportDefaults {
    source: ImportDefaultSource;
    byKey: Map<string, ImportResolvedDefault>;
    units: TemplateUnitRow[] | null;
    gone: string[];
    policyNotNormal: string | null;
}
export declare function resolveItemDefaults(input: {
    json: Record<string, unknown> | null;
    source: ImportDefaultSource;
    masters: ItemImportMasters;
}): ItemImportDefaults;
export declare function unitsDisplay(rows: readonly TemplateUnitRow[]): string;
export declare function cardStartDisplay(key: string): {
    value: boolean | number | string | null;
    display: string;
} | undefined;
export declare function templateHeaderOf(specs: readonly ImportColumnSpec[]): (key: string) => string;
export declare function defaultsList(defaults: ItemImportDefaults, specs: readonly ImportColumnSpec[]): ImportDefaultEntry[];
