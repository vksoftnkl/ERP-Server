import { Prisma, TxnStatusLog } from '@prisma/client';
export declare enum TxnStatusSrcModule {
    SALES = "SALES",
    PURCHASE = "PURCHASE",
    INVENTORY = "INVENTORY",
    ACCOUNTS = "ACCOUNTS",
    POS = "POS",
    SERVICE = "SERVICE",
    OTHER = "OTHER"
}
export declare enum TxnStatusDocType {
    QUOTATION = "QUOTATION",
    SALES_ORDER = "SALES_ORDER",
    DELIVERY_CHALLAN = "DELIVERY_CHALLAN",
    DC_RETURN = "DC_RETURN",
    SALE_BILL = "SALE_BILL",
    SALE_RETURN = "SALE_RETURN",
    PURCHASE_ORDER = "PURCHASE_ORDER",
    PURCHASE_BILL = "PURCHASE_BILL",
    PURCHASE_RETURN = "PURCHASE_RETURN",
    GRN = "GRN",
    SHORTAGE_RECEIPT = "SHORTAGE_RECEIPT",
    CLAIM_SETTLEMENT = "CLAIM_SETTLEMENT",
    STOCK_TRANSFER = "STOCK_TRANSFER",
    STOCK_ADJUSTMENT = "STOCK_ADJUSTMENT",
    OPENING_STOCK = "OPENING_STOCK",
    PHYSICAL_STOCK = "PHYSICAL_STOCK",
    RECEIPT = "RECEIPT",
    PAYMENT = "PAYMENT",
    JOURNAL = "JOURNAL",
    EXPENSE = "EXPENSE",
    CHEQUE_RECEIVED = "CHEQUE_RECEIVED",
    CHEQUE_ISSUED = "CHEQUE_ISSUED",
    TEMP_CREDIT = "TEMP_CREDIT",
    DELIVERY_NOTE = "DELIVERY_NOTE",
    LABEL_JOB = "LABEL_JOB",
    STOCK_CONVERSION = "STOCK_CONVERSION",
    OTHER = "OTHER"
}
export declare enum TxnStatusEvent {
    CREATED = "CREATED",
    SUBMITTED = "SUBMITTED",
    SENT = "SENT",
    APPROVED = "APPROVED",
    ACCEPTED = "ACCEPTED",
    REJECTED = "REJECTED",
    EXPIRED = "EXPIRED",
    CONVERTED = "CONVERTED",
    POSTED = "POSTED",
    UNPOSTED = "UNPOSTED",
    AMENDED = "AMENDED",
    CANCELLED = "CANCELLED",
    CLOSED = "CLOSED",
    REOPENED = "REOPENED",
    DELETED = "DELETED",
    STATUS_CHANGED = "STATUS_CHANGED",
    PARTIAL = "PARTIAL",
    SETTLED = "SETTLED",
    WRITTEN_OFF = "WRITTEN_OFF",
    HOLD = "HOLD",
    RELEASED = "RELEASED",
    HOLD_OVERRIDE = "HOLD_OVERRIDE",
    WARN_OVERRIDE = "WARN_OVERRIDE",
    DELIVERY_HOLD = "DELIVERY_HOLD",
    DELIVERY_RELEASED = "DELIVERY_RELEASED",
    PRIORITY_CHANGED = "PRIORITY_CHANGED",
    MERGED = "MERGED",
    GOODS_BACK = "GOODS_BACK",
    DELIVERY_MODE = "DELIVERY_MODE",
    WHATSAPP_SENT = "WHATSAPP_SENT",
    WHATSAPP_FAILED = "WHATSAPP_FAILED",
    PRINTED = "PRINTED",
    PRINT_FAILED = "PRINT_FAILED",
    PRICES_REVIEWED = "PRICES_REVIEWED",
    SUPPLIER_SET = "SUPPLIER_SET"
}
export declare enum TxnStatusNotifyChannel {
    SMS = "SMS",
    WHATSAPP = "WHATSAPP",
    EMAIL = "EMAIL",
    NONE = "NONE"
}
export interface TxnStatusLogEntry {
    companyId: string;
    branchId: string;
    tenantId?: string | null;
    accYear: string;
    srcModule: TxnStatusSrcModule;
    srcDocType: TxnStatusDocType;
    srcDocId: string;
    srcDocRefno?: string | null;
    event: TxnStatusEvent;
    fromStatus?: string | null;
    toStatus: string;
    changedOn?: Date;
    changedBy: string;
    remarks?: string | null;
    deviceId?: string | null;
    sessionId?: string | null;
    notifyChannel?: TxnStatusNotifyChannel | null;
    notifiedOn?: Date | null;
    notifyRef?: string | null;
}
export declare function statusActorOf(actor: string, requestUserId: string | null | undefined): string;
export declare function appendTxnStatusLog(tx: Prisma.TransactionClient, entry: TxnStatusLogEntry): Promise<TxnStatusLog>;
