import { Prisma } from '@prisma/client';
import { PrismaService } from "../../../database/prisma/prisma.service";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { StickerLinesService } from './sticker-lines.service';
import { PackRecipe } from './sticker-pack-label';
import { StickerAssignment, StickerJobSource, StickerLine } from './types/sticker.types';
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare const STICKER_DOC_TYPES: readonly ["PURCHASE_BILL", "SHORTAGE_RECEIPT", "STOCK_CONVERSION"];
export type StickerDocType = (typeof STICKER_DOC_TYPES)[number];
export declare const STICKER_AFTER_POST_SETTING = "purchase.labels_after_post";
export declare const STICKER_AFTER_POST_VALUES: readonly ["ASK", "ALWAYS", "NEVER"];
export type StickerAfterPost = (typeof STICKER_AFTER_POST_VALUES)[number];
export type StickerDocState = 'NONE' | 'NOT' | 'PART' | 'DONE';
export type StickerDocRule = 'MAKE' | null;
export declare function docRuleOf(docType: StickerDocType): StickerDocRule;
export declare function asStickerDocType(value: string | null | undefined): StickerDocType | null;
export interface StickerDocHead {
    docType: StickerDocType;
    docId: string;
    accYear: string;
    companyId: string;
    branchId: string;
    refno: string;
    docDate: string | null;
    status: string;
    supplierId: string | null;
    supplierName: string | null;
    supplierShort: string | null;
    sourceKind: string | null;
    mode?: string | null;
}
export interface StickerDocLineFacts {
    packedOn: string | null;
    useBy: string | null;
    batchNo: string | null;
    recipe: PackRecipe | null;
}
export interface StickerDocLine {
    lineId: string;
    lineNo: number;
    itemId: string;
    itemName: string | null;
    ticked: boolean;
    factor: Prisma.Decimal;
    defUnitId: string | null;
    defFactor: Prisma.Decimal;
    grnLineId: string | null;
    grnId: string | null;
    grnYear: string | null;
    grnRefno: string | null;
    make?: StickerDocLineFacts;
}
export interface StickerDocAlloc {
    lineId: string;
    lotId: string;
    qty: Prisma.Decimal;
    rowNo: number;
    labels?: number;
}
export interface StickerDocJobSum {
    itemId: string;
    lotId: string;
    printed: number;
    reprinted: number;
}
export interface StickerDocCarry {
    fromId: string;
    fromYear: string;
    fromRefno: string | null;
    itemId: string;
    lotId: string;
    labels: number;
}
export interface StickerDocEntry {
    itemId: string;
    lotId: string;
    itemName: string | null;
    ticked: boolean;
    defUnitId: string | null;
    base: Prisma.Decimal;
    needed: number;
    printedRaw: number;
    carriedRaw: number;
    printed: number;
    carried: number;
    left: number;
    reprinted: number;
    lines: Array<{
        lineId: string;
        lineNo: number;
        grnRefno: string | null;
    }>;
    order: [number, number];
}
export interface StickerDocCounts {
    lines: StickerDocLine[];
    entries: StickerDocEntry[];
    carries: StickerDocCarry[];
}
export declare function neededLabels(base: Prisma.Decimal, defFactor: Prisma.Decimal): number;
export declare function foldDocCounts(input: {
    lines: readonly StickerDocLine[];
    allocs: readonly StickerDocAlloc[];
    jobs: readonly StickerDocJobSum[];
    carries: readonly StickerDocCarry[];
}): StickerDocEntry[];
export declare function docState(entries: readonly StickerDocEntry[]): StickerDocState;
export declare function docTotals(entries: readonly StickerDocEntry[]): {
    needed: number;
    printed: number;
    carried: number;
    left: number;
};
export declare const docLineKey: (entry: StickerDocEntry) => string;
export interface StickerDocLineAnswer extends StickerLine {
    srcDocType: StickerDocType;
    srcDocId: string;
    srcAccYear: string;
    srcRefno: string;
    srcLineId: string;
    srcLineNo: number;
    srcLineNos: number[];
    srcGrnRefno: string | null;
    needed: number;
    printed: number;
    carried: number;
    left: number;
    reprinted: number;
}
export interface StickerFromGrn {
    grnId: string;
    accYear: string;
    refno: string | null;
}
export interface StickerFromDocAnswer {
    doc: {
        docType: StickerDocType;
        rule: StickerDocRule;
        docId: string;
        accYear: string;
        refno: string;
        docDate: string | null;
        status: string;
        supplierId: string | null;
        supplierName: string | null;
        sourceKind: string | null;
        fromGrns: StickerFromGrn[];
        linesAll: number;
        linesTicked: number;
    };
    lines: StickerDocLineAnswer[];
    skipped: {
        notTicked: Array<{
            lineNo: number;
            itemName: string | null;
        }>;
    };
    assignment: StickerAssignment;
}
export interface StickerDocStateAnswer {
    docType: StickerDocType;
    rule: StickerDocRule;
    docId: string;
    accYear: string;
    refno: string;
    status: string;
    sourceKind: string | null;
    fromGrns: StickerFromGrn[];
    linesAll: number;
    linesTicked: number;
    needed: number;
    printed: number;
    carried: number;
    left: number;
    state: StickerDocState;
    jobs: Array<{
        jobId: string;
        jobNo: string;
        accYear: string;
        labels: number;
        kind: string;
        reprint: boolean;
        status: string;
        printedOn: string | null;
    }>;
    carriedFrom: Array<{
        docId: string;
        accYear: string;
        refno: string | null;
        labels: number;
    }>;
    afterPost: StickerAfterPost;
}
export interface StickerDocPrintLine {
    itemId: string;
    unitId: string;
    lotId?: string | null;
    labels: number;
    srcLineId?: string | null;
    itemName?: string | null;
}
export declare class StickerDocSourceService {
    private readonly prisma;
    private readonly requestContext;
    private readonly lines;
    constructor(prisma: PrismaService, requestContext: RequestContextService, lines: StickerLinesService);
    fromDoc(q: {
        companyId: string;
        branchId: string;
        purposeCode: string;
        priceLevel: number;
        docType: string;
        docId: string;
        accYear: string;
        stickerOnly?: boolean;
    }): Promise<StickerFromDocAnswer>;
    state(q: {
        companyId: string;
        branchId: string;
        docType: string;
        docId: string;
        accYear: string;
    }): Promise<StickerDocStateAnswer>;
    prepareDocJob(args: {
        companyId: string;
        branchId: string;
        source: {
            docType: string;
            docId: string;
            accYear: string;
        };
        lines: readonly StickerDocPrintLine[];
    }): Promise<{
        source: StickerJobSource;
        head: StickerDocHead;
        guard: (tx: Prisma.TransactionClient) => Promise<void>;
        lineFacts: Map<string, StickerDocLineFacts>;
    }>;
    checkDocResend(tx: Db, args: {
        companyId: string;
        branchId: string;
        source: {
            docType: string;
            docId: string;
            accYear: string;
        };
        lines: readonly StickerDocPrintLine[];
    }): Promise<void>;
    refuseManualDocLines(lines: ReadonlyArray<{
        srcLineId?: string | null;
    }>): void;
    private checkDocLines;
    private checkLeft;
    docTypeOf(value: string, field?: string): StickerDocType;
    loadHead(db: Db, args: {
        companyId: string;
        branchId: string;
        docType: StickerDocType;
        docId: string;
        accYear: string;
    }): Promise<StickerDocHead>;
    assertPosted(head: StickerDocHead): void;
    lockDocument(tx: Db, head: Pick<StickerDocHead, 'companyId' | 'branchId' | 'docId'>): Promise<void>;
    docName(head: StickerDocHead): string;
    readCounts(db: Db, head: StickerDocHead): Promise<StickerDocCounts>;
    private readCarries;
    private readMakeFacts;
    docLineFacts(source: {
        docType: string;
        docId: string;
        accYear: string;
    } | null): Promise<Map<string, StickerDocLineFacts>>;
    private linesSql;
    private fromGrns;
    private jobsOf;
    afterPost(companyId: string, branchId: string, deviceId: string | null): Promise<StickerAfterPost>;
    docLabelFacts(source: {
        docType: string;
        docId: string;
        accYear: string;
    }): Promise<{
        docDate: string | null;
        supplierCode: string | null;
    }>;
}
export declare function docFactsInput(facts: StickerDocLineFacts | undefined): {
    docFacts?: {
        mfgDate: string | null;
        expiryDate: string | null;
        batchNo: string | null;
    };
};
export {};
