import { stateDisplay, type DefaultValue } from "../../../common/master-import/import-defaults";
import { nameKey } from "../../../common/party/party-name-offer";
import type { AppSettingEffectiveItem } from "../../settings/appSettings/types/app-settings-api.types";
import type { CustomerImportMasters } from './customer-import.lookups';
import type { CustomerImportDefault, CustomerImportDefaultSource } from './types/customer-import-api.types';
export declare const CUSTOMER_DEFAULTS_SETTING_KEY = "masters.customer_form_defaults";
export type { DefaultValue };
export { stateDisplay };
export interface ResolvedDefault {
    key: string;
    value: DefaultValue;
    display: string;
    source: CustomerImportDefaultSource;
    stateName?: string;
}
export interface CustomerImportDefaults {
    byKey: Map<string, ResolvedDefault>;
    gone: string[];
    companyId: string;
    branchId: string | null;
    branchName: string | null;
    branchSource: CustomerImportDefaultSource;
}
export declare function templateOf(items: readonly AppSettingEffectiveItem[]): {
    json: Record<string, unknown> | null;
    source: CustomerImportDefaultSource;
};
export declare function resolveDefaults(input: {
    json: Record<string, unknown> | null;
    source: CustomerImportDefaultSource;
    masters: CustomerImportMasters;
    companyId: string;
    branchLive: boolean;
}): CustomerImportDefaults;
export declare function templateBranchId(json: Record<string, unknown> | null): string | null;
export declare function templateHeaderOf(key: string): string;
export declare function defaultsList(defaults: CustomerImportDefaults, headers: ReadonlyMap<string, string>): CustomerImportDefault[];
export declare const lookupKey: typeof nameKey;
