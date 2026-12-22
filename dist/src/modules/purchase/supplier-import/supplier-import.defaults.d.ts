import { stateDisplay, type DefaultValue, type ImportResolvedDefault } from "../../../common/master-import/import-defaults";
import type { AppSettingEffectiveItem } from "../../settings/appSettings/types/app-settings-api.types";
import type { SupplierImportMasters } from './supplier-import.lookups';
import type { SupplierImportDefault, SupplierImportDefaultSource } from './types/supplier-import-api.types';
export declare const SUPPLIER_DEFAULTS_SETTING_KEY = "masters.supplier_form_defaults";
export declare const PURCHASE_TYPES: ReadonlyArray<{
    code: string;
    word: string;
}>;
export declare const MSME_CATEGORIES: ReadonlyArray<{
    code: string;
    word: string;
    aliases?: string[];
}>;
export declare const MSME_ACTIVITIES: ReadonlyArray<{
    code: string;
    word: string;
    aliases?: string[];
}>;
type DefaultKind = 'GROUP' | 'STATE' | 'PURCHASE_TYPE' | 'MSME_CATEGORY' | 'MSME_ACTIVITY' | 'YESNO' | 'INT' | 'DECIMAL' | 'TEXT' | 'DIGITS' | 'INT_LIST';
export declare const TEMPLATE_KEYS: ReadonlyArray<{
    key: string;
    kind: DefaultKind;
    header: string;
}>;
export type { DefaultValue };
export { stateDisplay };
export interface SupplierImportDefaults {
    byKey: Map<string, ImportResolvedDefault>;
    gone: string[];
    companyId: string;
    branchId: string | null;
    branchName: string | null;
    branchSource: SupplierImportDefaultSource;
}
export declare function templateOf(items: readonly AppSettingEffectiveItem[]): {
    json: Record<string, unknown> | null;
    source: SupplierImportDefaultSource;
};
export declare function codedEntry<T extends {
    code: string;
    word: string;
    aliases?: string[];
}>(value: string, list: readonly T[]): T | null;
export declare function resolveDefaults(input: {
    json: Record<string, unknown> | null;
    source: SupplierImportDefaultSource;
    masters: SupplierImportMasters;
    companyId: string;
    branch: {
        id: string;
        name: string;
    } | null;
}): SupplierImportDefaults;
export declare function templateBranchId(json: Record<string, unknown> | null): string | null;
export declare function templateHeaderOf(key: string): string;
export declare function defaultsList(defaults: SupplierImportDefaults, headers: ReadonlyMap<string, string>): SupplierImportDefault[];
