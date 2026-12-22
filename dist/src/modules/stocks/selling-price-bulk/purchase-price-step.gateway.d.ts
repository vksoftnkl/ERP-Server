import { Prisma } from '@prisma/client';
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;
type Dec = Prisma.Decimal;
export interface StepBill {
    piId: string;
    accYear: string;
    refno: string;
    companyId: string;
    branchId: string;
    branchName: string | null;
    status: string;
    docDate: string;
    docDatetime: Date;
    supplierInvNo: string | null;
    supplierName: string | null;
    deviceId: string | null;
    policy: unknown;
}
export interface StepPortion {
    mrp: Dec | null;
    salePrice: Dec | null;
    baseQty: Dec;
}
export interface StepBillLine {
    piiId: string;
    lineNo: number;
    itemId: string;
    itemName: string;
    uomId: string;
    unitName: string | null;
    factor: Dec;
    billedQty: Dec;
    freeQty: Dec;
    rate: Dec;
    landedCostWot: Dec;
    mrp: Dec | null;
    sells: [Dec | null, Dec | null, Dec | null, Dec | null];
    minPrice: Dec | null;
    result: string | null;
    oldPrices: unknown;
    priceRows?: unknown;
    tax?: StepLineTax | null;
    portions: StepPortion[];
}
export interface StepLineTax {
    gstBill: boolean;
    gstPct: Dec;
    cessPct: Dec;
    cessPerUnit: Dec;
    cessOn: boolean;
    itcClass: string | null;
    pieces: Dec;
}
export interface LaterLine {
    piId: string;
    accYear: string;
    refno: string;
    docDate: string;
    docDatetime: Date;
    branchId: string;
    branchName: string | null;
    itemId: string;
    factor: Dec;
    mrp: Dec | null;
    salePrice: Dec | null;
    landedCostWot: Dec;
}
export interface NewerChange {
    itemId: string;
    unitId: string;
    keyMrp: Dec;
    keySp: Dec;
    companyNull?: boolean;
    at: Date;
    who: string | null;
    source: string;
}
export interface RowState {
    ipmId: string;
    token: string;
    isDeleted: boolean;
}
export interface RowFigures {
    cost: string;
    costWot: string;
    prices: [string, string, string, string];
    pricesWot: [string, string, string, string];
    markups: [string, string, string, string];
    min: string;
    max: string;
    profitType: string;
    roundOff: string;
}
export interface StepMark {
    on: string;
    by: string | null;
    at?: Date;
}
export declare class PurchasePriceStepGateway {
    readBill(client: Client, piId: string, accYear: string, opts?: {
        lock?: 'SHARE';
    }): Promise<StepBill | null>;
    readLines(client: Client, piId: string, accYear: string): Promise<StepBillLine[]>;
    laterLines(client: Client, args: {
        companyId: string;
        piId: string;
        docDate: string;
        docDatetime: Date;
        itemIds: readonly string[];
    }): Promise<LaterLine[]>;
    newerChanges(client: Client, args: {
        companyId: string;
        branchId: string;
        itemIds: readonly string[];
        after: Date;
        exceptBill?: string;
    }): Promise<NewerChange[]>;
    cessOfTaxes(client: Client, taxIds: readonly string[]): Promise<Map<string, {
        cessPerc: Dec;
        cessQty: Dec;
    }>>;
    levelCatalogue(client: Client): Promise<Array<{
        level: number;
        code: string;
        name: string;
        active: boolean;
    }>>;
    stepSettings(client: Client, companyId: string, branchId: string): Promise<{
        belowCost: 'restrict' | 'warning' | 'allow';
        skipMrp: boolean;
        defaultLevel: number;
    }>;
    lockRows(client: Client, ipmIds: readonly string[]): Promise<Map<string, string | null>>;
    rowCompanies(client: Client, ipmIds: readonly string[]): Promise<Map<string, string | null>>;
    lockRowStates(client: Client, ipmIds: readonly string[]): Promise<Map<string, RowState>>;
    rowTokens(client: Client, ipmIds: readonly string[]): Promise<Map<string, string>>;
    rowFigures(client: Client, ipmIds: readonly string[]): Promise<Map<string, RowFigures>>;
    lastChange(client: Client, ipmId: string): Promise<{
        at: Date;
        who: string | null;
        source: string;
    } | null>;
    lastStep(client: Client, piId: string, accYear: string, event: string): Promise<StepMark | null>;
}
export {};
