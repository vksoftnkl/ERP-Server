export declare class AiStatusQueryDto {
    companyId: string;
    branchId: string;
}
export declare class AiAskDto {
    companyId: string;
    branchId: string;
    question: string;
    followUpOf?: string;
}
export declare class AiAskGetQueryDto {
    companyId: string;
    branchId: string;
    askId: string;
}
export declare class AiAskIdDto {
    companyId: string;
    branchId: string;
    askId: string;
}
export declare class AiListQueryDto {
    companyId: string;
    branchId?: string;
    page?: number;
    limit?: number;
    search?: string;
}
export declare class AiReportSaveDto {
    companyId: string;
    branchId: string;
    askId: string;
    name: string;
    confirmSameName?: boolean;
}
export declare class AiReportRunDto {
    companyId: string;
    branchId: string;
    reportId: string;
}
export declare class AiReportRenameDto {
    companyId: string;
    branchId?: string;
    reportId: string;
    name: string;
    confirmSameName?: boolean;
}
export declare class AiReportDeleteDto {
    companyId: string;
    branchId?: string;
    reportId: string;
}
export declare class AiCatalogueQueryDto {
    companyId: string;
    branchId?: string;
}
