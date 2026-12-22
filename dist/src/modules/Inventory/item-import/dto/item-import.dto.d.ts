export declare class ItemImportTemplateDto {
    companyId: string;
    branchId: string;
    accYear?: string;
}
export declare class ItemImportCheckDto extends ItemImportTemplateDto {
    sheet?: string;
    file?: unknown;
}
export declare class ItemImportRunDto extends ItemImportCheckDto {
    fileHash: string;
    rows?: string;
    yesRows?: string;
}
export declare class ItemImportProblemFileDto extends ItemImportTemplateDto {
    sheet?: string;
    fileHash: string;
    problems?: string;
    file?: unknown;
}
