import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import type { BrLayout } from './bill-read.types';
export declare const BILL_LAYOUT_MENU_ID = 318;
export declare const PBL: {
    readonly NOT_FOUND: "PBL_NOT_FOUND";
    readonly KIND_MISMATCH: "PBL_KIND_MISMATCH";
};
export declare class SaveBillLayoutDto {
    companyId: string;
    supplierId: string;
    kind: 'PDF' | 'SCAN';
    layout: BrLayout;
    isActive?: boolean;
}
export declare class BillLayoutRefDto {
    pblId: string;
}
export declare class BillLayoutActiveDto extends BillLayoutRefDto {
    active: boolean;
}
export declare class PurchaseBillLayoutService {
    private readonly prisma;
    private readonly ctx;
    constructor(prisma: PrismaService, ctx: RequestContextService);
    private actor;
    private workCompany;
    exists(companyId: string, supplierId: string, kind: 'PDF' | 'SCAN'): Promise<boolean>;
    save(dto: SaveBillLayoutDto): Promise<Record<string, unknown>>;
    setActive(dto: BillLayoutActiveDto): Promise<Record<string, unknown>>;
    get(pblId: string): Promise<Record<string, unknown>>;
}
export declare class PurchaseBillLayoutController {
    private readonly service;
    private readonly prisma;
    private readonly ctx;
    constructor(service: PurchaseBillLayoutService, prisma: PrismaService, ctx: RequestContextService);
    private right;
    get(q: BillLayoutRefDto): Promise<{
        success: boolean;
        message: string;
        data: Record<string, unknown>;
    }>;
    save(dto: SaveBillLayoutDto): Promise<{
        success: boolean;
        message: string;
        data: {
            version?: number;
        };
    }>;
    active(dto: BillLayoutActiveDto): Promise<{
        success: boolean;
        message: string;
        data: Record<string, unknown>;
    }>;
}
