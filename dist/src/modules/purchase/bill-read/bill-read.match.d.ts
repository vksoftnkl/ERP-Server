export declare function normaliseBillItemName(name: string): string;
export declare const nameSimilarity: (printed: string, ours: string) => number;
export declare const BR_ALIKE_MIN = 0.3;
export declare function namesDisagree(printed: string, ours: string): boolean;
export interface BrMatchItem {
    itemId: string;
    itemName: string;
    hsn: string | null;
    gstPct: number | null;
    mrp: number | null;
}
export interface BrMatchHint {
    name: string;
    hsn: string | null;
    gstPct: number | null;
    mrp: number | null;
}
export interface BrCandidate {
    itemId: string;
    itemName: string;
    score: number;
}
export declare const BR_SIMILAR_MIN = 0.6;
export declare const BR_SIMILAR_LEAD = 0.05;
export declare const BR_NAME_LETTERS = 300;
export declare class BrItemIndex {
    private readonly items;
    private readonly byTriple;
    private readonly byWord;
    private readonly wordsByLetter;
    private readonly near;
    private shared;
    private hits;
    private lastWord;
    static build(items: BrMatchItem[]): Generator<void, BrItemIndex>;
    private add;
    private nearWords;
    private static hintScore;
    rank(hint: BrMatchHint): {
        pick: BrCandidate | null;
        candidates: BrCandidate[];
    };
}
export declare const rankSimilar: (hint: BrMatchHint, items: BrMatchItem[]) => {
    pick: BrCandidate | null;
    candidates: BrCandidate[];
};
export declare function sameUnit(printed: string, names: (string | null | undefined)[]): boolean;
