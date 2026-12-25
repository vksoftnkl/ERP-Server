export declare function nameKey(name: string): string;
export declare function nearIn(want: string, text: string, slips: number): boolean;
export interface BrSupplierByName {
    id: string;
    name: string;
}
export type BrNameMatch = {
    kind: 'ONE';
    supplier: BrSupplierByName;
} | {
    kind: 'MANY';
    suppliers: BrSupplierByName[];
} | {
    kind: 'NONE';
};
export declare function supplierByName(rows: string[], suppliers: BrSupplierByName[], printed: string | null): BrNameMatch;
