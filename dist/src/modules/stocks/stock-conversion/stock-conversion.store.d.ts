import { Prisma } from '@prisma/client';
import { PrismaService } from "../../../database/prisma/prisma.service";
import type { ScvMode, ScvStatus } from './stock-conversion.constants';
import { StockConversionGateway } from './stock-conversion.gateway';
import type { ScvStoredHeader } from './stock-conversion.present';
import { type Dec } from './stock-conversion.rules';
import type { NormalDoc, Work } from './stock-conversion.worker';
type Client = Prisma.TransactionClient | PrismaService;
export interface ScvHeaderRow {
    scvId: string;
    accYear: string;
    companyId: string;
    branchId: string;
    deviceId: string;
    sessionId: string | null;
    mode: ScvMode;
    slno: bigint;
    refno: string;
    docDate: string;
    docDatetime: Date;
    toGodownId: string;
    fromGodownId: string | null;
    packedByEmpId: string | null;
    remarks: string | null;
    status: ScvStatus;
    versionNo: number;
    outSvhId: string | null;
    inSvhId: string | null;
    accVoucherId: string | null;
    postedOn: Date | null;
    cancelledOn: Date | null;
    cancelReason: string | null;
    madeQty: Prisma.Decimal;
    inputValue: Prisma.Decimal;
    packingValue: Prisma.Decimal;
    scrapValue: Prisma.Decimal;
    writtenOffValue: Prisma.Decimal;
    madeValue: Prisma.Decimal;
    deviceCode: string | null;
    packedByName: string | null;
    createdBy: string | null;
}
export interface ScvChildren {
    items: Prisma.StockConversionItemGetPayload<object>[];
    uses: Prisma.StockConversionUseGetPayload<object>[];
    inputs: Prisma.StockConversionInputGetPayload<object>[];
    scrap: Prisma.StockConversionScrapGetPayload<object>[];
}
export declare class StockConversionStore {
    private readonly gateway;
    constructor(gateway: StockConversionGateway);
    header(client: Client, scvId: string, accYear: string, lock?: boolean): Promise<ScvHeaderRow | null>;
    postedMakeYear(client: Client, scvId: string, companyId: string, branchId: string): Promise<string | null>;
    children(client: Client, scvId: string, accYear: string): Promise<ScvChildren>;
    storedHeader(h: ScvHeaderRow): ScvStoredHeader;
    toNormal(h: ScvHeaderRow, c: ScvChildren, flags?: {
        confirmAboveLoss?: boolean;
        confirmBelowCost?: boolean;
        confirmKgPerCount?: boolean;
    }): NormalDoc;
    postedWork(client: Client, h: ScvHeaderRow, c: ScvChildren): Promise<Work>;
    writeChildren(tx: Prisma.TransactionClient, work: Work, h: {
        scvId: string;
        accYear: string;
        companyId: string;
        branchId: string;
    }, actor: string, posted?: {
        lineLots: Map<number, string | null>;
        scrapLots: Map<number, string | null>;
        oldPrices: Map<number, unknown>;
        batchOf: (lineNo: number) => string | null;
    }): Promise<void>;
    totals(work: Work): {
        scvLineCount: number;
        scvMadeQty: Dec;
        scvInputValue: Dec;
        scvPackingValue: Dec;
        scvScrapValue: Dec;
        scvWrittenOffValue: Dec;
        scvMadeValue: Dec;
    };
}
export {};
