import { Prisma } from '@prisma/client';
type Dec = Prisma.Decimal;
export type CalcType = 'auto' | 'item_basis' | 'manual';
export declare const CALC_TYPES: readonly CalcType[];
export declare const DEFAULT_CALC_TYPE: CalcType;
export declare const AUTO_ROLES: readonly ["FREIGHT", "LOADING", "UNLOADING"];
export type AutoRole = (typeof AUTO_ROLES)[number];
export type KmFrom = 'SHIP_TO' | 'CUSTOMER' | 'AREA' | 'KEPT';
export type FreightNote = 'NO_KM' | 'NO_BAND';
export type LineNote = 'NO_WEIGHT' | 'NO_LOAD_BAND';
export declare function calcTypeOf(value: string | null | undefined): CalcType;
export declare function isAutoRole(value: string | null | undefined): value is AutoRole;
export interface UnitFacts {
    uomWeight: Dec | null;
    unitUqc: string | null;
    baseUqc: string | null;
    toBaseFactor: Dec | null;
}
export interface ItemFacts {
    allowFreight: boolean;
    allowLoading: boolean;
}
export interface PriceFacts {
    freight: Dec;
    loading: Dec;
}
export interface ScopedRow {
    companyId: string | null;
    branchId: string | null;
}
export interface FreightBand extends ScopedRow {
    frId: string;
    fromKm: number;
    toKm: number;
    ratePerKg: Dec;
}
export interface LoadRow extends ScopedRow {
    ilcId: string;
    fromKg: Dec;
    toKg: Dec;
    load: Dec;
    unload: Dec;
}
export interface KeptLine {
    itemId: string;
    unitId: string;
    kgPerUnit: Dec | null;
    hasFreight: boolean;
    freightQty: Dec;
    loadQty: Dec;
    unloadQty: Dec;
}
export interface Kept {
    custId: string | null;
    shipAddrId: string | null;
    km: number | null;
    ratePerKg: Dec | null;
    lines: Map<string, KeptLine>;
    roleWorked: Record<AutoRole, boolean>;
}
export interface OrderLineRate {
    itemId: string;
    unitId: string | null;
    toBaseFactor: Dec | null;
    freight: Dec;
    load: Dec;
}
export interface WorkOutLine {
    key: string;
    sbiId: string | null;
    itemId: string;
    unitId: string;
    qty: Dec;
    order?: OrderLineRate | null;
}
export interface WorkOutInput {
    companyId: string;
    branchId: string;
    stamped: boolean;
    calc: {
        freight: CalcType;
        loading: CalcType;
    };
    on: Record<AutoRole, boolean>;
    skip: ReadonlySet<AutoRole>;
    carried: ReadonlySet<AutoRole>;
    postedZero: ReadonlySet<AutoRole>;
    custId: string | null;
    shipAddrId: string | null;
    km: {
        ship: number | null;
        cust: number | null;
        area: number | null;
    };
    lines: WorkOutLine[];
    items: ReadonlyMap<string, ItemFacts>;
    units: ReadonlyMap<string, UnitFacts>;
    prices: ReadonlyMap<string, PriceFacts>;
    bands: readonly FreightBand[];
    loadRows: readonly LoadRow[];
    kept: Kept | null;
    retryGaps: boolean;
}
export interface RoleOut {
    calcType: CalcType;
    on: boolean;
    carried: boolean;
    amount: Dec;
    orderAmount: Dec;
}
export interface FreightOut extends RoleOut {
    km: number | null;
    kmFrom: KmFrom | null;
    ratePerKg: Dec | null;
    rateKept: boolean;
    band: {
        frId: string;
        fromKm: number;
        toKm: number;
    } | null;
    kg: Dec;
    note: FreightNote | null;
}
export interface LoadOut extends RoleOut {
    bags: Dec;
}
export interface LineOut {
    key: string;
    sbiId: string | null;
    kept: boolean;
    fromOrder: boolean;
    kgPerUnit: Dec;
    hasFreight: boolean;
    freightQty: Dec;
    freightAmt: Dec;
    loadQty: Dec;
    loadAmt: Dec;
    unloadQty: Dec;
    unloadAmt: Dec;
    notes: LineNote[];
}
export interface WorkOutResult {
    chargesStamped: boolean;
    freight: FreightOut;
    loading: LoadOut;
    unloading: LoadOut;
    items: LineOut[];
    keep: {
        km: number | null;
        ratePerKg: Dec | null;
        kg: boolean;
    };
}
export declare const round2: (v: Dec) => Dec;
export declare const round3: (v: Dec) => Dec;
export declare function kgPerUnitOf(u: UnitFacts | undefined | null): Dec;
export declare function resolveKm(km: {
    ship: number | null;
    cust: number | null;
    area: number | null;
}): {
    km: number;
    from: Exclude<KmFrom, 'KEPT'>;
} | null;
export declare function matchFreightBand(bands: readonly FreightBand[], km: number, companyId: string, branchId: string): FreightBand | null;
export declare function matchLoadRow(rows: readonly LoadRow[], kg: Dec, companyId: string, branchId: string): LoadRow | null;
export declare function spreadByWeight(total: Dec, weights: readonly Dec[]): Dec[];
export declare function calcOfRole(calc: WorkOutInput['calc'], role: AutoRole): CalcType;
export declare function workOutCharges(input: WorkOutInput): WorkOutResult;
export {};
