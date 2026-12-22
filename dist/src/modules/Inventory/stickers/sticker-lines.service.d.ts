import { Prisma } from '@prisma/client';
import { PrismaService } from "../../../database/prisma/prisma.service";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrintTemplateAssignmentService } from '../../settings/print-template-assignment/print-template-assignment.service';
import { StickerRefusal } from './sticker.errors';
import { LabelPurposeCode } from './sticker.rules';
import { BuiltStickerLine, StickerAssignment, StickerLotPayload } from './types/sticker.types';
export interface StickerPurpose {
    ppoId: string;
    ppoCode: LabelPurposeCode;
    ppoName: string;
}
export interface StickerScope {
    companyId: string;
    branchId: string;
    deviceId: string | null;
    purpose: StickerPurpose;
    priceLevel: number;
    assignment: StickerAssignment;
    jobTemplateId?: string | null;
    docSupplierCode?: string | null;
}
export interface StickerLineInput {
    key: string;
    code?: string | null;
    itemId?: string | null;
    unitId?: string | null;
    lotId?: string | null;
    templateId?: string | null;
    labels?: number | null;
    docFacts?: {
        mfgDate: string | null;
        expiryDate: string | null;
        batchNo: string | null;
    };
}
export interface DesignRow {
    ptl_id: string;
    ptl_name: string;
    ptl_company_id: string | null;
    ptl_is_active: boolean;
    ptl_is_deleted: boolean;
    ppo_code: string;
    ptv_id: string | null;
    ptv_rev_no: number | null;
    ptv_status: string | null;
    ptv_is_deleted: boolean | null;
    ptv_label_width_mm: Prisma.Decimal | null;
    ptv_label_height_mm: Prisma.Decimal | null;
    ptv_label_across: number | null;
    ptv_label_down: number | null;
    ptv_paper_code: string | null;
    ptv_body: string | null;
}
export declare class StickerLinesService {
    private readonly prisma;
    private readonly requestContext;
    private readonly assignments;
    constructor(prisma: PrismaService, requestContext: RequestContextService, assignments: PrintTemplateAssignmentService);
    assertRight(right: 'view' | 'print'): Promise<void>;
    assertBranchInCompany(companyId: string, branchId: string): Promise<void>;
    loadPurpose(companyId: string, purposeCode: string): Promise<StickerPurpose>;
    assignmentFor(purpose: StickerPurpose, companyId: string, branchId: string, deviceId: string | null): Promise<StickerAssignment>;
    scopeFor(args: {
        companyId: string;
        branchId: string;
        purposeCode: string;
        priceLevel: number;
        jobTemplateId?: string | null;
    }): Promise<StickerScope>;
    lastPriceLevel(companyId: string, deviceId: string | null): Promise<number>;
    loadDesigns(ids: readonly (string | null | undefined)[]): Promise<Map<string, DesignRow>>;
    designVerdict(templateId: string, design: DesignRow | undefined, purposeCode: string, companyId: string): StickerRefusal | null;
    lots(args: {
        companyId: string;
        branchId: string;
        itemId: string;
        unitId: string;
    }): Promise<StickerLotPayload[]>;
    itemIdsFor(args: {
        companyId: string;
        groupId?: string | null;
        brandId?: string | null;
        supplierId?: string | null;
        name?: string | null;
        stickerOnly: boolean;
        limit: number;
    }): Promise<string[]>;
    buildLines(scope: StickerScope, inputs: readonly StickerLineInput[]): Promise<BuiltStickerLine[]>;
    private buildOne;
    private applyDesign;
    today(): Promise<string>;
    costLetters(companyId: string, branchId: string): Promise<string | null>;
    private lookupCodes;
    private loadItems;
    private loadUnits;
    private loadEans;
    private static readonly LOT_COLUMNS;
    private loadStockedLots;
    private loadLotsById;
    private toLot;
    private loadStockTotals;
    private loadBatchDetails;
    private loadPriceLevelNames;
    private loadLastPrinted;
}
