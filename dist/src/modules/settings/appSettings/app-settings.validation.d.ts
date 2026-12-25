import { AppSettingDataType, AppSettingScope, AppSettingsErrorDetail } from './types/app-settings-api.types';
export interface AppSettingValueRules {
    asdKey: string;
    asdDataType: AppSettingDataType;
    asdAllowedValues: string[] | null;
    asdMinValue: number | null;
    asdMaxValue: number | null;
}
export declare function isCastableToDataType(value: string, dataType: AppSettingDataType): boolean;
export declare function validateSettingValue(value: string | null | undefined, rules: AppSettingValueRules, field: string): AppSettingsErrorDetail[];
export declare function toAllowedValues(raw: unknown): string[] | null;
export declare function isScopeWithinMax(scope: AppSettingScope, maxScope: AppSettingScope): boolean;
export declare const LABEL_COST_CODE_KEY = "inventory.label_cost_code";
export declare const BULK_GODOWN_SETTING_KEY = "inventory.bulk_godown";
export declare const EMPTY_BAG_ITEM_SETTING_KEY = "inventory.empty_bag_item";
export { GRN_UNKNOWN_SUPPLIER_KEY as GRN_UNKNOWN_SUPPLIER_SETTING_KEY } from '../../purchase/common/purchase-unknown-supplier';
export declare const SHIFT1_START_KEY = "meatshop.shift1_start";
export declare const SHIFT2_START_KEY = "meatshop.shift2_start";
export declare const SHIFT_START_KEYS: readonly string[];
export declare const isShiftStartKey: (key: string) => boolean;
export declare function normalizeKeyedValue(key: string, value: string | null): string | null;
export declare function shiftTimeErrors(key: string, value: string | null | undefined, label: string | null | undefined, field: string): Array<AppSettingsErrorDetail & {
    params: Record<string, string>;
}>;
export declare function shiftOrderOk(shift1: string | null | undefined, shift2: string | null | undefined): boolean;
export declare function keyRuleErrors(key: string, value: string | null | undefined, field: string): AppSettingsErrorDetail[];
