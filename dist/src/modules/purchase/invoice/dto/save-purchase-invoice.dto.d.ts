import { BillReadPostDto } from '../../bill-read/bill-read.learn';
export declare class PurchaseAllocDto {
    godownId?: string;
    bucket?: string;
    batchNo?: string;
    mfgDate?: string;
    expiryDate?: string;
    mrp?: number;
    salePrice?: number;
    serialNo?: string;
    warrantyTo?: string;
    sizeId?: string;
    colourId?: string;
    model?: string;
    qty: number;
    freeQty?: number;
}
export declare class PurchasePriceRowLevelDto {
    level: number;
    price: number;
    wot?: number | null;
    markupPerc?: number | null;
    kept?: number | null;
    typed?: boolean;
}
export declare class PurchasePriceRowDto {
    kind: 'BOUGHT' | 'CHAIN';
    uomId: string;
    unitName?: string | null;
    ratio?: string | null;
    unitFactor?: number | null;
    ipmId?: string | null;
    target?: string | null;
    scopeLabel?: string | null;
    mrp?: number | null;
    salePrice?: number | null;
    profitType: string;
    roundOff: number;
    costWot: number;
    cost?: number;
    edited?: boolean;
    levels: PurchasePriceRowLevelDto[];
    maxPrice?: number | null;
    minPrice?: number | null;
    locked?: Record<string, unknown> | null;
    laterBill?: Record<string, unknown> | null;
}
export declare class PurchaseInvoiceLineDto {
    lineNo: number;
    itemId: string;
    uomId: string;
    grnItemId?: string;
    grnItemAccYear?: string;
    poItemId?: string;
    sisterSaleItemId?: string;
    sisterSaleItemAccYear?: string;
    poItemAccYear?: string;
    costIncl?: number;
    billedQty: number;
    receivedQty?: number;
    damagedQty?: number;
    freeQty?: number;
    billedCount?: number | null;
    receivedCount?: number | null;
    damagedCount?: number | null;
    rate: number;
    discPct?: number;
    discPerQty?: number;
    discAmt?: number;
    schPct?: number;
    schPerQty?: number;
    schAmt?: number;
    extraDiscAmt?: number;
    taxId?: string;
    cessPct?: number;
    cessPerUnit?: number;
    weight?: number;
    mrp?: number;
    sellA?: number;
    sellB?: number;
    sellC?: number;
    sellD?: number;
    markupAPct?: number;
    markupBPct?: number;
    markupCPct?: number;
    markupDPct?: number;
    minPrice?: number | null;
    remarks?: string;
    srcQty?: number | null;
    srcRate?: number | null;
    allocs?: PurchaseAllocDto[];
    priceRows?: PurchasePriceRowDto[];
}
export declare class PurchaseChargePayeeDto {
    partyId: string;
    amount?: number;
}
export declare class PurchaseChargeDto {
    chgId: string;
    rate?: number;
    amount?: number;
    payees?: PurchaseChargePayeeDto[];
}
export declare class PurchaseTransportDto {
    vehicleNo?: string | null;
    driverName?: string | null;
    mode?: string;
    transporterId?: string;
    transporterName?: string;
    transporterGstin?: string;
    lrNo?: string;
    lrDate?: string;
    distanceKm?: number;
    remarks?: string;
}
export declare class PurchaseInvoiceHeaderDto {
    piId?: string;
    companyId: string;
    branchId: string;
    accYear: string;
    deviceId: string;
    sessionId?: string;
    supplierId: string;
    supplierInvNo: string;
    supplierInvDate: string;
    docDate: string;
    goodsReceivedOn?: string;
    godownId: string;
    mode?: string;
    creditDays?: number;
    invoiceAmountPrinted: number;
    tcsAmount?: number;
    ewbNo?: string;
    ewbDate?: string;
    irn?: string;
    ackNo?: string;
    remarks?: string;
    agentId?: string | null;
    billFromGstin?: string | null;
    transport?: PurchaseTransportDto | null;
    overrideWarnings?: boolean;
    overrideReason?: string;
    post?: boolean;
    gstBill?: boolean;
    receivedById?: string | null;
}
export declare class SavePurchaseInvoiceDto {
    header: PurchaseInvoiceHeaderDto;
    lines: PurchaseInvoiceLineDto[];
    charges?: PurchaseChargeDto[];
    billRead?: BillReadPostDto;
}
export declare class GetPurchaseInvoiceQueryDto {
    piId: string;
    accYear: string;
}
export declare class PostPurchaseInvoiceDto {
    piId: string;
    accYear: string;
    overrideWarnings?: boolean;
    overrideReason?: string;
    billRead?: BillReadPostDto;
}
export declare class CancelPurchaseInvoiceDto {
    piId: string;
    accYear: string;
    reason: string;
}
export declare class GrnLinesQueryDto {
    companyId: string;
    branchId: string;
    supplierId: string;
    piId?: string;
    grnItemIds?: string[];
}
export declare class PurchaseInvoiceHoldDto {
    piId: string;
    accYear: string;
    hold: boolean;
    reason: string;
}
export declare class PurchaseItemPriceRowsQueryDto {
    companyId: string;
    branchId: string;
    itemId: string;
    uomId: string;
    mrp?: number;
    salePrice?: number;
    piId?: string;
    accYear?: string;
    docDate?: string;
}
export declare class PurchaseSettingsQueryDto {
    companyId: string;
    branchId: string;
}
