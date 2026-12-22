import type { AppSettingEffectiveItem } from '../../modules/settings/appSettings/types/app-settings-api.types';
import type { ImportDefaultEntry, ImportDefaultSource } from './import-types';
export type DefaultValue = string | number | boolean | number[];
export interface ImportResolvedDefault {
    key: string;
    value: DefaultValue;
    display: string;
    source: ImportDefaultSource;
    stateName?: string;
}
export declare function readFormDefaults(items: readonly AppSettingEffectiveItem[], settingKey: string): {
    json: Record<string, unknown> | null;
    source: ImportDefaultSource;
};
export declare function isBlankDefault(raw: unknown): boolean;
export type PlainDefaultKind = 'YESNO' | 'INT' | 'DECIMAL' | 'TEXT' | 'DIGITS' | 'INT_LIST';
export declare function readPlainDefault(kind: PlainDefaultKind, raw: unknown): {
    value: DefaultValue;
    display: string;
} | null;
export declare function cardDefaultDisplay(value: boolean | number | string): string;
export declare function stateDisplay(code: string, name: string): string;
export declare function templateBranchIdOf(json: Record<string, unknown> | null, branchKey: string): string | null;
export declare function defaultsListOf(input: {
    byKey: ReadonlyMap<string, ImportResolvedDefault>;
    headers: ReadonlyMap<string, string>;
    templateKeys: readonly {
        key: string;
        header: string;
    }[];
    nameKey: string;
    branch: {
        key: string;
        id: string | null;
        name: string | null;
        source: ImportDefaultSource;
    };
}): ImportDefaultEntry[];
