import type { RawCell } from './import-types';
export type CellResult<T> = {
    kind: 'BLANK';
} | {
    kind: 'OK';
    value: T;
} | {
    kind: 'INVALID';
    shown: string;
};
export declare function cellShown(raw: RawCell): string;
export declare function isBlankCell(raw: RawCell): boolean;
export declare function readText(raw: RawCell, options?: {
    collapse?: boolean;
}): CellResult<string>;
export declare function readDigits(raw: RawCell): CellResult<string>;
export declare function readUpper(raw: RawCell): CellResult<string>;
export declare function readYesNo(raw: RawCell): CellResult<boolean>;
export declare function readInt(raw: RawCell): CellResult<number>;
export declare function readDecimal(raw: RawCell): CellResult<string>;
export declare function readDate(raw: RawCell): CellResult<string>;
export declare function dmyOf(iso: string): string;
