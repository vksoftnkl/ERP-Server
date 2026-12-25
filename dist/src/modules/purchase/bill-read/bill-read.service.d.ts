import { PrismaService } from "../../../database/prisma/prisma.service";
import { PurchaseInvoiceService } from '../invoice/purchase-invoice.service';
import type { ParseBillDto } from './bill-read.dto';
import { type BrCandidate } from './bill-read.match';
import { BillReadLearnRepository } from './bill-read.repository';
import { type BrCell, type BrCheck, type BrEInvoiceQr, type BrHeaderKey, type BrLayout, type BrLineKey } from './bill-read.types';
export declare const BR_SVC: {
    readonly DUPLICATE_BILL: "BR_DUPLICATE_BILL";
    readonly SUPPLIER_NOT_FOUND: "BR_SUPPLIER_NOT_FOUND";
    readonly SUPPLIER_BY_NAME: "BR_SUPPLIER_BY_NAME";
    readonly SUPPLIER_AMBIGUOUS: "BR_SUPPLIER_AMBIGUOUS";
    readonly SUPPLIER_GSTIN_DIFFERS: "BR_SUPPLIER_GSTIN_DIFFERS";
    readonly GST_RATE_NOT_OURS: "BR_GST_RATE_NOT_OURS";
    readonly GST_DIFFERS: "BR_GST_DIFFERS";
    readonly HSN_DIFFERS: "BR_HSN_DIFFERS";
    readonly UNIT_NOT_ITEMS: "BR_UNIT_NOT_ITEMS";
    readonly ITEM_AMBIGUOUS: "BR_ITEM_AMBIGUOUS";
};
export type BillReadHow = 'BARCODE' | 'CODE' | 'LEARNED' | 'SIMILAR' | 'NONE';
export interface BillReadMatch {
    itemId: string | null;
    itemName: string | null;
    uomId: string | null;
    taxId: string | null;
    how: BillReadHow;
    candidates: BrCandidate[];
}
export interface BillReadAnswer {
    supplier: {
        id: string | null;
        name: string | null;
        how: 'GIVEN' | 'GSTIN' | 'NAME' | 'NONE';
        gstinRead: string | null;
        nameRead: string | null;
    };
    duplicate: {
        piId: string;
        accYear: string;
        refno: string;
    } | null;
    waitingGrns: number;
    header: Record<BrHeaderKey, BrCell>;
    lines: {
        lineNo: number;
        page: number;
        cells: Record<BrLineKey, BrCell>;
        match: BillReadMatch;
    }[];
    checks: BrCheck[];
    layoutUsed: {
        id: string;
        kind: 'PDF' | 'SCAN';
        version: number;
    } | 'GENERAL' | 'GIVEN';
    detectedLayout: BrLayout | null;
    einvoice: BrEInvoiceQr | null;
}
export declare class PurchaseBillReadService {
    private readonly prisma;
    private readonly learned;
    private readonly invoices;
    constructor(prisma: PrismaService, learned: BillReadLearnRepository, invoices: PurchaseInvoiceService);
    private get db();
    parse(dto: ParseBillDto): Promise<BillReadAnswer>;
    private suppliersByGstin;
    private supplierNames;
    private activeFirst;
    private duplicateOf;
    private matchLines;
}
