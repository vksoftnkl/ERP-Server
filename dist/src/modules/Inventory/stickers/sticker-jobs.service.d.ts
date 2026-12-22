import { PrismaService } from "../../../database/prisma/prisma.service";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { LabelRenderOutcome, PrintRenderService } from '../../settings/print-render/print-render.service';
import { TemplateDefinition } from '../../settings/print-render/definition/template-definition.schema';
import { StickerLineInput, StickerLinesService } from './sticker-lines.service';
import { StickerDocSourceService } from './sticker-doc-source.service';
import { StickerAssignment, StickerJobInspect, StickerLine } from './types/sticker.types';
export interface StickerPdfAnswer {
    outcome: LabelRenderOutcome;
    inspect: StickerJobInspect;
}
export declare class StickerJobsService {
    private readonly prisma;
    private readonly requestContext;
    private readonly lines;
    private readonly render;
    private readonly docs;
    private readonly logger;
    constructor(prisma: PrismaService, requestContext: RequestContextService, lines: StickerLinesService, render: PrintRenderService, docs?: StickerDocSourceService);
    fromItems(q: {
        companyId: string;
        branchId: string;
        purposeCode: string;
        priceLevel: number;
        groupId?: string;
        brandId?: string;
        supplierId?: string;
        name?: string;
        stickerOnly?: boolean;
        labelsMode?: string;
        labelsEach?: number;
    }): Promise<{
        lines: StickerLine[];
        skipped: {
            noStock: number;
        };
        assignment: StickerAssignment;
    }>;
    resolve(body: {
        companyId: string;
        branchId: string;
        purposeCode: string;
        priceLevel: number;
        lines: StickerLineInput[];
    }): Promise<{
        lines: StickerLine[];
        assignment: StickerAssignment;
    }>;
    preview(body: {
        companyId: string;
        branchId: string;
        templateId: string;
        priceLevel: number;
        line: {
            itemId: string;
            unitId: string;
            lotId?: string | null;
        };
        printerDpi?: number | null;
    }): Promise<LabelRenderOutcome>;
    print(body: {
        companyId: string;
        branchId: string;
        purposeCode: string;
        templateId?: string | null;
        printerName?: string | null;
        printerDpi?: number | null;
        startAt?: number | null;
        priceLevel: number;
        lines: Array<{
            itemId: string;
            unitId: string;
            lotId?: string | null;
            labels: number;
            srcLineId?: string | null;
        }>;
        source?: {
            docType: string;
            docId: string;
            accYear: string;
        } | null;
    }): Promise<StickerPdfAnswer>;
    status(body: {
        companyId: string;
        branchId: string;
        accYear: string;
        jobId: string;
        status: 'PRINTED' | 'FAILED';
        printerMessage?: string | null;
    }): Promise<{
        jobId: string;
        jobNo: string;
        status: string;
        statusOn: string | null;
    }>;
    reprint(body: {
        companyId: string;
        branchId: string;
        accYear: string;
        jobId: string;
        reasonCode?: string | null;
        reasonNote?: string | null;
        printerName?: string | null;
        printerDpi?: number | null;
        startAt?: number | null;
        lines: Array<{
            lineId: string;
            labels: number;
        }>;
    }): Promise<StickerPdfAnswer>;
    resend(body: {
        companyId: string;
        branchId: string;
        accYear: string;
        jobId: string;
        printerName?: string | null;
        printerDpi?: number | null;
    }): Promise<StickerPdfAnswer>;
    private findResend;
    private refuseIfResent;
    get(q: {
        companyId: string;
        branchId: string;
        accYear: string;
        id: string;
    }): Promise<{
        job: Record<string, unknown>;
        lines: Array<Record<string, unknown>>;
        reprints: Array<Record<string, unknown>>;
    }>;
    testPrint(body: {
        companyId: string;
        branchId: string;
        templateId: string;
        printerName: string;
        printerDpi?: number | null;
        counterName?: string | null;
    }): Promise<LabelRenderOutcome>;
    private makeJob;
    private isDeviceNumberClash;
    private designFor;
    private jobScope;
    private requirePrinter;
    private requireDevice;
    private assertLabelTotal;
    private isLineIdentityRefusal;
    private renderContext;
    private currentAccYear;
    private findJob;
    private loadReprints;
    private loadJobLines;
    private loadShop;
    private priceLevelShort;
    private freeze;
    private copyFrozen;
    private sourceOf;
    private labelDocOf;
    private labelInput;
    private frozenLabelRow;
    private packValues;
    private packInputOf;
    private frozenPackValues;
}
export declare function testLabelBands(spec: {
    widthMm: number;
    heightMm: number;
    across: number;
    dpi: number;
    counter: string;
    printer: string;
}): TemplateDefinition['bands'];
