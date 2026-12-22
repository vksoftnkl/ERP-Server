import { AiAskService } from './ai-ask.service';
import { AiSavedReportService } from './ai-saved-report.service';
import { AiAskDto, AiAskGetQueryDto, AiAskIdDto, AiCatalogueQueryDto, AiListQueryDto, AiReportDeleteDto, AiReportRenameDto, AiReportRunDto, AiReportSaveDto, AiStatusQueryDto } from './dto/ai-report.dto';
export declare class AiReportController {
    private readonly asks;
    private readonly reports;
    constructor(asks: AiAskService, reports: AiSavedReportService);
    status(q: AiStatusQueryDto): Promise<{
        success: true;
        message: string;
        data: import("./ai-ask.service").AiStatus;
    }>;
    ask(dto: AiAskDto): Promise<{
        success: true;
        message: string;
        data: {
            askId: string;
            state: "RUNNING";
            usage: import("./ai-report.core").AiUsage;
        };
    }>;
    get(q: AiAskGetQueryDto): Promise<{
        success: true;
        message: string;
        data: import("./ai-ask.service").AiAskPoll;
    }>;
    stop(dto: AiAskIdDto): Promise<{
        success: true;
        message: string;
        data: {
            askId: string;
            state: string;
        };
    }>;
    rerun(dto: AiAskIdDto): Promise<{
        success: true;
        message: string;
        data: import("./ai-report.core").AiAnswer;
    }>;
    asksList(q: AiListQueryDto): Promise<{
        success: true;
        message: string;
        data: import("./ai-saved-report.service").AiListPage;
    }>;
    reportsList(q: AiListQueryDto): Promise<{
        success: true;
        message: string;
        data: import("./ai-saved-report.service").AiListPage;
    }>;
    save(dto: AiReportSaveDto): Promise<{
        success: true;
        message: string;
        data: {
            reportId: string;
            name: string;
        };
    }>;
    run(dto: AiReportRunDto): Promise<{
        success: true;
        message: string;
        data: import("./ai-report.core").AiAnswer;
    }>;
    rename(dto: AiReportRenameDto): Promise<{
        success: true;
        message: string;
        data: {
            reportId: string;
            name: string;
        };
    }>;
    remove(dto: AiReportDeleteDto): Promise<{
        success: true;
        message: string;
        data: {
            reportId: string;
            deleted: true;
        };
    }>;
    catalogue(q: AiCatalogueQueryDto): Promise<{
        success: true;
        message: string;
        data: import("./ai-saved-report.service").AiCatalogue;
    }>;
}
