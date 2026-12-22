import { ConfiguredGridSqlService } from "../../common/configured-grid-sql/configured-grid-sql.service";
import { PrismaService } from "../../database/prisma/prisma.service";
import { AiAskService } from './ai-ask.service';
import { AiReportCore, type AiAnswer } from './ai-report.core';
import { AiSqlAccess } from './ai-sql-access';
import type { AiCatalogueQueryDto, AiListQueryDto, AiReportDeleteDto, AiReportRenameDto, AiReportRunDto, AiReportSaveDto } from './dto/ai-report.dto';
export interface AiListPage {
    items: Record<string, unknown>[];
    meta: {
        page: number;
        limit: number;
        total: number;
    };
}
export interface AiCatalogue {
    version: string;
    views: Array<{
        name: string;
        title: string;
        grain: string;
        columns: Array<{
            name: string;
            meaning: string;
        }>;
    }>;
}
export declare class AiSavedReportService {
    private readonly prisma;
    private readonly grids;
    private readonly core;
    private readonly asks;
    private readonly access;
    constructor(prisma: PrismaService, grids: ConfiguredGridSqlService, core: AiReportCore, asks: AiAskService, access: AiSqlAccess);
    listAsks(q: AiListQueryDto): Promise<AiListPage>;
    listReports(q: AiListQueryDto): Promise<AiListPage>;
    private page;
    save(dto: AiReportSaveDto): Promise<{
        reportId: string;
        name: string;
    }>;
    rename(dto: AiReportRenameDto): Promise<{
        reportId: string;
        name: string;
    }>;
    remove(dto: AiReportDeleteDto): Promise<{
        reportId: string;
        deleted: true;
    }>;
    run(dto: AiReportRunDto): Promise<AiAnswer>;
    catalogue(q: AiCatalogueQueryDto): Promise<AiCatalogue>;
    private checkName;
    private assertNameFree;
    private liveReport;
    private notFound;
}
