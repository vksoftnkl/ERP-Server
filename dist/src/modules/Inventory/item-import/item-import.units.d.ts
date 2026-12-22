import { Prisma } from '@prisma/client';
export interface ChainUnit {
    unitId: string;
    name: string;
    count: Prisma.Decimal;
    holds: Prisma.Decimal;
    weight: Prisma.Decimal | null;
}
export interface ChainRow {
    iuc_unit_id: string;
    iuc_base_unit_id: string;
    iuc_unit_slno: number;
    iuc_unit_factor: number;
    iuc_to_base_factor: number;
    iuc_is_base_unit: boolean;
    iuc_is_default_unit: boolean;
    iuc_is_big_unit: boolean;
    iuc_uom_weight: number;
    iuc_uom_remarks: string;
}
export declare function chainOf(units: readonly {
    unitId: string;
    name: string;
    count: Prisma.Decimal | null;
    weight: Prisma.Decimal | null;
}[]): ChainUnit[];
export declare function unitWeights(units: readonly ChainUnit[]): {
    weights: Prisma.Decimal[];
    worked: boolean[];
};
export declare function templateHolds(rows: readonly {
    isBase: boolean;
    row: Record<string, unknown>;
}[]): (Prisma.Decimal | null)[];
export declare function templateWeights(rows: readonly {
    unitId: string;
    name: string;
    isBase: boolean;
    row: Record<string, unknown>;
}[], firstWeight: Prisma.Decimal): (Prisma.Decimal | null)[];
export declare function unitChain(units: readonly ChainUnit[], options: {
    defaultUnitId: string | null;
    bigUnitId: string | null;
}): ChainRow[];
export declare function ratioText(value: Prisma.Decimal): string;
export declare function isWhole(value: Prisma.Decimal): boolean;
