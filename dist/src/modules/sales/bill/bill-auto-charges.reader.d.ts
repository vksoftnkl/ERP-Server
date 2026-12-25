import { Prisma } from '@prisma/client';
import { type AutoRole, type FreightBand, type ItemFacts, type Kept, type LoadRow, type OrderLineRate, type PriceFacts, type UnitFacts } from './bill-auto-charges';
type Dec = Prisma.Decimal;
export type AutoChargesClient = Pick<Prisma.TransactionClient, '$queryRaw' | 'itemPriceMaster'>;
export interface WorkOutFacts {
    km: {
        ship: number | null;
        cust: number | null;
        area: number | null;
    };
    items: Map<string, ItemFacts>;
    units: Map<string, UnitFacts>;
    prices: Map<string, PriceFacts>;
    bands: FreightBand[];
    loadRows: LoadRow[];
}
export declare function readWorkOutFacts(client: AutoChargesClient, q: {
    companyId: string;
    branchId: string;
    custId: string | null;
    shipAddrId: string | null;
    lines: {
        itemId: string;
        unitId: string;
    }[];
    needPrices: boolean;
    onDate: string;
}): Promise<WorkOutFacts>;
export interface StoredLine {
    sbiId: string;
    lineNo: number;
    itemId: string;
    unitId: string;
    qty: Dec;
    hasFreight: boolean;
    kgPerUnit: Dec | null;
    freightQty: Dec;
    freightAmt: Dec;
    loadQty: Dec;
    loadAmt: Dec;
    unloadQty: Dec;
    unloadAmt: Dec;
    chrgBeforeTax: Dec | null;
    srcDocType: string | null;
    srcDocId: string | null;
    srcItemId: string | null;
}
export interface StoredCharge {
    cdId: string;
    chgId: string | null;
    role: AutoRole | null;
    method: string | null;
    type: string | null;
    beforeTax: boolean;
    taxApl: boolean;
    taxCode: string | null;
    amount: Dec;
    srcCdId: string | null;
    srcAccYear: string | null;
    carryBasis: string | null;
}
export interface StoredBill {
    sbId: string;
    accYear: string;
    companyId: string;
    branchId: string;
    status: string | null;
    custId: string | null;
    shipAddrId: string | null;
    on: Record<AutoRole, boolean>;
    header: Record<AutoRole, Dec>;
    freightCalcType: string | null;
    loadingCalcType: string | null;
    stamped: boolean;
    freightKm: number | null;
    freightRatePerKg: Dec | null;
    srcDocType: string | null;
    srcDocId: string | null;
    challanOrderIds: ReadonlySet<string>;
    lines: StoredLine[];
    charges: StoredCharge[];
}
export declare function readStoredBill(client: Pick<Prisma.TransactionClient, '$queryRaw'>, keys: {
    sbId: string;
    sbAccYear?: string | null;
    sbCompanyId?: string | null;
    sbBranchId?: string | null;
}): Promise<StoredBill | null>;
export declare function roleOf(masterRole: string | null | undefined, rowRole: string | null | undefined): AutoRole | null;
export declare function keptOf(bill: StoredBill): Kept;
export declare function postedZeroRoles(posted: StoredBill | null): Set<AutoRole>;
export declare function orderIdsOf(headType: string | null | undefined, headId: string | null | undefined, lines: readonly {
    srcDocType: string | null;
    srcDocId: string | null;
}[]): Set<string>;
type ChallanSource = [
    headType: string | null | undefined,
    headId: string | null | undefined,
    lines: readonly {
        srcDocType: string | null;
        srcDocId: string | null;
        srcItemId: string | null;
    }[]
];
export declare function readChallanLineIds(client: Pick<Prisma.TransactionClient, '$queryRaw'>, ...[headType, headId, lines]: ChallanSource): Promise<string[]>;
export declare function readChallanOrderIds(client: Pick<Prisma.TransactionClient, '$queryRaw'>, ...source: ChallanSource): Promise<Set<string>>;
export interface CarryOrder {
    orderId: string;
    accYear: string;
    refno: string | null;
    isHeader: boolean;
    lines: {
        srcLineId: string;
        taxableAmt: number;
        qty: number;
    }[];
}
export declare function readCarryOrders(client: Pick<Prisma.TransactionClient, '$queryRaw'>, bill: {
    srcDocType: string | null;
    srcDocId: string | null;
    srcDocYear: string | null;
    items: readonly {
        srcDocType: string | null;
        srcDocId: string | null;
        srcItemId: string | null;
        taxableAmt: number;
        netQty?: number;
    }[];
}): Promise<CarryOrder[]>;
export interface LineSource {
    srcDocType: string | null;
    srcItemId: string | null;
}
export declare const orderRateKey: (l: LineSource) => string | null;
export declare function readOrderLineRates(client: Pick<Prisma.TransactionClient, '$queryRaw'>, companyId: string, lines: readonly LineSource[], held?: readonly LineSource[]): Promise<Map<string, OrderLineRate>>;
export declare function sourceOrderIds(bill: StoredBill): Set<string>;
export declare function ownCarried(bill: StoredBill | null): Map<string, Dec>;
export declare function isTypedMethod(method: string | null | undefined): boolean;
export declare function readChargeRoles(client: Pick<Prisma.TransactionClient, '$queryRaw'>, chgIds: string[]): Promise<Map<string, string | null>>;
export interface CarrySourceFact {
    docType: string;
    docId: string;
    role: AutoRole | null;
    live: boolean;
}
export declare function readCarrySources(client: Pick<Prisma.TransactionClient, '$queryRaw'>, srcIds: string[]): Promise<Map<string, CarrySourceFact>>;
export {};
