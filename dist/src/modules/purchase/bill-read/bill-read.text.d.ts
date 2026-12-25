export declare const hasControlChars: (s: string) => boolean;
export declare const stripControlChars: (s: string) => string;
export declare const brKey: (t: string) => string;
export interface BrNumber {
    value: number;
    decimals: number;
    negative: boolean;
}
export declare function parseNumber(raw: string): BrNumber | null;
export declare function fixDigits(raw: string): string | null;
export type BrAltWhy = 'JOIN' | 'FIX';
export interface BrNumberRead {
    value: number | null;
    decimals: number;
    alts: {
        value: number;
        why: BrAltWhy;
    }[];
}
export declare function readNumber(tokens: string[]): BrNumberRead;
export declare function parsePercent(tokens: string[]): number | null;
export declare function parseBillDate(raw: string): string | null;
export declare function parseExpiry(raw: string): string | null;
export declare const BR_GSTIN_SHAPE: RegExp;
export declare function gstinCheckChar(first14: string): string | null;
export declare function isValidGstin(gstin: string): boolean;
export declare function repairGstin(raw: string): string[];
export declare function editDistance(a: string, b: string, max?: number): number;
export declare function nearWord(read: string, want: string, fuzzy: boolean): boolean;
declare const median: (v: number[]) => number;
export { median as brMedian };
