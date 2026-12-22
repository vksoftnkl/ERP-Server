import type { ImportCheckColumn, ImportColumnKind } from './import-types';
export interface ImportColumnSpec {
    key: string;
    header: string;
    aliases: string[];
    kind: ImportColumnKind;
    maxLength?: number;
    exactLength?: number;
    always: boolean;
    mustType: boolean;
    required: boolean;
    hidden: boolean;
}
export declare const IGNORED_HEADERS: string[];
export declare function headerKey(text: string | null | undefined): string;
export declare function headerFullKey(text: string | null | undefined): string;
export interface HeaderMatch {
    byIndex: Map<number, ImportColumnSpec>;
    found: Set<string>;
    twice: string | null;
    unknown: string[];
    hidden: string[];
}
export declare function matchHeaders(fileHeaders: readonly string[], specs: readonly ImportColumnSpec[]): HeaderMatch;
export declare function gridColumnsOf(specs: readonly ImportColumnSpec[], inFile: ReadonlySet<string>, lead: readonly string[], nameKey: string): ImportCheckColumn[];
export declare function takenHeaderKeys(specs: readonly ImportColumnSpec[]): Set<string>;
export declare function regionalHeader(label: string, taken: ReadonlySet<string>): string;
