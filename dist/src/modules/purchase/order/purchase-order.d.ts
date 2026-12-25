import { Prisma } from '@prisma/client';
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { AuditLogService } from "../../audit-log/audit-log.service";
import { PurchaseChargeDto } from '../invoice/dto/save-purchase-invoice.dto';
import { type PurErrorDetail } from '../common/purchase.errors';
import { TxnDateService } from "../../txn-date/txn-date.service";
export declare const PURCHASE_ORDER_MENU_ID = 23;
export declare const PO_DATE_FIELD: {
    readonly DOC: "header.docDate";
};
export declare class PurchaseOrderLineDto {
    lineNo: number;
    itemId: string;
    uomId: string;
    qty: number;
    freeQty?: number;
    rate: number;
    discPct?: number;
    schPct?: number;
    taxId?: string;
    mrp?: number;
    weight?: number;
    remarks?: string;
    lineId?: string;
}
export declare class PurchaseOrderHeaderDto {
    poId?: string;
    companyId: string;
    branchId: string;
    accYear: string;
    deviceId: string;
    supplierId: string;
    docDate: string;
    expectedDate?: string;
    godownId?: string;
    creditDays?: number;
    agentId?: string | null;
    contact?: string;
    termsText?: string;
    termsId?: string | null;
    remarks?: string;
    post?: boolean;
    amendReason?: string;
}
export declare class SavePurchaseOrderDto {
    header: PurchaseOrderHeaderDto;
    lines: PurchaseOrderLineDto[];
    charges?: PurchaseChargeDto[];
}
export declare class PurchaseOrderRefDto {
    poId: string;
    accYear: string;
}
export declare class PurchaseOrderReasonDto extends PurchaseOrderRefDto {
    reason: string;
    lineIds?: string[];
}
export declare class PurchaseOrderApproveDto extends PurchaseOrderRefDto {
    approve?: boolean;
    reason?: string;
}
export declare class ClonePurchaseOrderDto extends PurchaseOrderRefDto {
    deviceId: string;
    toAccYear?: string;
    docDate?: string;
}
export declare class MergeSourceDto {
    poId: string;
    accYear: string;
}
export declare class MergePurchaseOrdersDto {
    sources: MergeSourceDto[];
    accYear: string;
    deviceId: string;
    docDate?: string;
}
export declare class PendingPoLinesQueryDto {
    companyId: string;
    branchId: string;
    supplierId: string;
}
type Db = Prisma.TransactionClient | PrismaService;
export declare function poLineStatus(qty: Prisma.Decimal, received: Prisma.Decimal, shortClosed: Prisma.Decimal, free?: {
    ordered: Prisma.Decimal;
    received: Prisma.Decimal;
    pending: Prisma.Decimal;
    closedByReason: boolean;
}): "PART" | "OPEN" | "DONE" | "SHORT_CLOSED";
export declare function poDocStatus(status: string, approval: string, lineStatuses: string[]): "CLOSED" | "DRAFT" | "CANCELLED" | "AWAITING_APPROVAL" | "NOT_APPROVED" | "RECEIVED" | "PART_RECEIVED" | "CONFIRMED";
export declare function poApprovalStatus(a: {
    limit: Prisma.Decimal;
    goods: {
        taxable: Prisma.Decimal;
        cgst: Prisma.Decimal;
        sgst: Prisma.Decimal;
        igst: Prisma.Decimal;
        cess: Prisma.Decimal;
    };
    chargesEstimate: Prisma.Decimal;
    confirming: boolean;
    amending: boolean;
    current: string | null;
    currentGoodsValue: Prisma.Decimal | null;
}): {
    status: string;
    value: Prisma.Decimal;
};
export declare const PO_CREDIT_DAYS_MAX = 3650;
export declare function poSaveProblems(dto: Pick<SavePurchaseOrderDto, 'header' | 'lines'>): PurErrorDetail[];
export declare function poConversions(tx: Db, poId: string): Promise<string[]>;
export declare function conversionList(refnos: string[], max?: number): string;
export declare function assertPoApproved(tx: Db, poId: string): Promise<void>;
export declare function closePosOnFirstBill(tx: Prisma.TransactionClient, a: {
    piId: string;
    accYear: string;
    companyId: string;
    branchId: string;
    refno: string;
    actor: string;
}): Promise<{
    code: string;
    message: string;
    field: string;
}[]>;
export declare function pendingLineOf(row: Record<string, unknown>): Record<string, unknown> | null;
export declare class PurchaseOrderService {
    private readonly prisma;
    private readonly ctx;
    private readonly audit;
    private readonly txnDate;
    constructor(prisma: PrismaService, ctx: RequestContextService, audit: AuditLogService, txnDate: TxnDateService);
    private actor;
    private compute;
    private agentOf;
    private chargeRows;
    preview(dto: SavePurchaseOrderDto): Promise<{
        header: {
            agentId: string | null;
            agentName: string | null;
            taxMode: import("./purchase-order-figures").PoTaxMode;
        };
        lines: {
            key: string;
            gross: Prisma.Decimal;
            discAmt: Prisma.Decimal;
            taxable: Prisma.Decimal;
            gstPct: Prisma.Decimal;
            tax: Prisma.Decimal;
            total: Prisma.Decimal;
            netGross: Prisma.Decimal;
            chrgBeforeTax: Prisma.Decimal;
            chrgAfterTax: Prisma.Decimal;
            offbillShare: Prisma.Decimal;
            amount: Prisma.Decimal;
            landedValue: Prisma.Decimal;
            landedCost: Prisma.Decimal;
            landedCostIncl: Prisma.Decimal;
        }[];
        charges: {
            chgId: string;
            chgName: string;
            role: string | null;
            type: string;
            method: string;
            rate: string;
            amount: string;
            signedAmount: string;
            onBill: boolean;
            ledgerId: string;
            costAlloc: string | null;
            beforeTax: boolean;
            landingCost: boolean;
            taxPct: string;
            tax: string;
        }[];
        totals: {
            gross: Prisma.Decimal;
            taxable: Prisma.Decimal;
            tax: Prisma.Decimal;
            net: Prisma.Decimal;
            cgst: string;
            sgst: string;
            igst: string;
            cess: string;
            lines: number;
            orderedValue: string;
            chargesEstimate: string;
            poTotal: string;
            netGross: string;
            chrgBeforeTax: string;
            chrgAfterTax: string;
            chargeTax: string;
            offbill: string;
            chargesTotal: string;
            amount: string;
            landedValue: string;
        };
        refusals: import("../invoice/purchase-invoice-checks").PurIssue[];
    }>;
    save(dto: SavePurchaseOrderDto): Promise<{
        header: Record<string, unknown>;
        lines: {
            [x: string]: unknown;
        }[];
        totals: {
            cgst: string;
            sgst: string;
            igst: string;
            cess: string;
        };
    }>;
    saveIn(tx: Prisma.TransactionClient, dto: SavePurchaseOrderDto, actor: string, opts?: {
        auditNote?: string;
    }): Promise<string>;
    get(poId: string, accYear: string): Promise<{
        header: Record<string, unknown>;
        lines: {
            [x: string]: unknown;
        }[];
        totals: {
            cgst: string;
            sgst: string;
            igst: string;
            cess: string;
        };
    }>;
    private lineContext;
    private getDoc;
    cancel(dto: PurchaseOrderReasonDto): Promise<{
        header: Record<string, unknown>;
        lines: {
            [x: string]: unknown;
        }[];
        totals: {
            cgst: string;
            sgst: string;
            igst: string;
            cess: string;
        };
    }>;
    shortClose(dto: PurchaseOrderReasonDto): Promise<{
        header: Record<string, unknown>;
        lines: {
            [x: string]: unknown;
        }[];
        totals: {
            cgst: string;
            sgst: string;
            igst: string;
            cess: string;
        };
    }>;
    approve(dto: PurchaseOrderApproveDto): Promise<{
        header: Record<string, unknown>;
        lines: {
            [x: string]: unknown;
        }[];
        totals: {
            cgst: string;
            sgst: string;
            igst: string;
            cess: string;
        };
    }>;
    clone(dto: ClonePurchaseOrderDto): Promise<{
        header: Record<string, unknown>;
        lines: {
            [x: string]: unknown;
        }[];
        totals: {
            cgst: string;
            sgst: string;
            igst: string;
            cess: string;
        };
    }>;
    merge(dto: MergePurchaseOrdersDto): Promise<{
        header: Record<string, unknown>;
        lines: {
            [x: string]: unknown;
        }[];
        totals: {
            cgst: string;
            sgst: string;
            igst: string;
            cess: string;
        };
    }>;
    revisions(poId: string): Promise<Record<string, unknown>[]>;
    pendingLines(q: PendingPoLinesQueryDto): Promise<Record<string, unknown>[]>;
}
export declare class PurchaseOrderController {
    private readonly service;
    private readonly prisma;
    private readonly ctx;
    constructor(service: PurchaseOrderService, prisma: PrismaService, ctx: RequestContextService);
    private right;
    save(dto: SavePurchaseOrderDto): Promise<{
        success: boolean;
        message: string;
        data: {
            header: Record<string, unknown>;
            lines: {
                [x: string]: unknown;
            }[];
            totals: {
                cgst: string;
                sgst: string;
                igst: string;
                cess: string;
            };
        };
    }>;
    validate(dto: SavePurchaseOrderDto): Promise<{
        success: boolean;
        message: string;
        data: {
            header: {
                agentId: string | null;
                agentName: string | null;
                taxMode: import("./purchase-order-figures").PoTaxMode;
            };
            lines: {
                key: string;
                gross: Prisma.Decimal;
                discAmt: Prisma.Decimal;
                taxable: Prisma.Decimal;
                gstPct: Prisma.Decimal;
                tax: Prisma.Decimal;
                total: Prisma.Decimal;
                netGross: Prisma.Decimal;
                chrgBeforeTax: Prisma.Decimal;
                chrgAfterTax: Prisma.Decimal;
                offbillShare: Prisma.Decimal;
                amount: Prisma.Decimal;
                landedValue: Prisma.Decimal;
                landedCost: Prisma.Decimal;
                landedCostIncl: Prisma.Decimal;
            }[];
            charges: {
                chgId: string;
                chgName: string;
                role: string | null;
                type: string;
                method: string;
                rate: string;
                amount: string;
                signedAmount: string;
                onBill: boolean;
                ledgerId: string;
                costAlloc: string | null;
                beforeTax: boolean;
                landingCost: boolean;
                taxPct: string;
                tax: string;
            }[];
            totals: {
                gross: Prisma.Decimal;
                taxable: Prisma.Decimal;
                tax: Prisma.Decimal;
                net: Prisma.Decimal;
                cgst: string;
                sgst: string;
                igst: string;
                cess: string;
                lines: number;
                orderedValue: string;
                chargesEstimate: string;
                poTotal: string;
                netGross: string;
                chrgBeforeTax: string;
                chrgAfterTax: string;
                chargeTax: string;
                offbill: string;
                chargesTotal: string;
                amount: string;
                landedValue: string;
            };
            refusals: import("../invoice/purchase-invoice-checks").PurIssue[];
        };
    }>;
    get(q: PurchaseOrderRefDto): Promise<{
        success: boolean;
        message: string;
        data: {
            header: Record<string, unknown>;
            lines: {
                [x: string]: unknown;
            }[];
            totals: {
                cgst: string;
                sgst: string;
                igst: string;
                cess: string;
            };
        };
    }>;
    pending(q: PendingPoLinesQueryDto): Promise<{
        success: boolean;
        message: string;
        data: Record<string, unknown>[];
    }>;
    cancel(dto: PurchaseOrderReasonDto): Promise<{
        success: boolean;
        message: string;
        data: {
            header: Record<string, unknown>;
            lines: {
                [x: string]: unknown;
            }[];
            totals: {
                cgst: string;
                sgst: string;
                igst: string;
                cess: string;
            };
        };
    }>;
    shortClose(dto: PurchaseOrderReasonDto): Promise<{
        success: boolean;
        message: string;
        data: {
            header: Record<string, unknown>;
            lines: {
                [x: string]: unknown;
            }[];
            totals: {
                cgst: string;
                sgst: string;
                igst: string;
                cess: string;
            };
        };
    }>;
    approve(dto: PurchaseOrderApproveDto): Promise<{
        success: boolean;
        message: string;
        data: {
            header: Record<string, unknown>;
            lines: {
                [x: string]: unknown;
            }[];
            totals: {
                cgst: string;
                sgst: string;
                igst: string;
                cess: string;
            };
        };
    }>;
    clone(dto: ClonePurchaseOrderDto): Promise<{
        success: boolean;
        message: string;
        data: {
            header: Record<string, unknown>;
            lines: {
                [x: string]: unknown;
            }[];
            totals: {
                cgst: string;
                sgst: string;
                igst: string;
                cess: string;
            };
        };
    }>;
    merge(dto: MergePurchaseOrdersDto): Promise<{
        success: boolean;
        message: string;
        data: {
            header: Record<string, unknown>;
            lines: {
                [x: string]: unknown;
            }[];
            totals: {
                cgst: string;
                sgst: string;
                igst: string;
                cess: string;
            };
        };
    }>;
    revisions(q: PurchaseOrderRefDto): Promise<{
        success: boolean;
        message: string;
        data: Record<string, unknown>[];
    }>;
}
export {};
