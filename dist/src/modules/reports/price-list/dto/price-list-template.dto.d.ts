export declare class PriceListTemplatesQueryDto {
    companyId: string;
    page?: number;
    limit?: number;
}
export declare class PriceListTemplateGetDto {
    templateId: string;
}
export declare class PriceListTemplateSaveDto {
    companyId: string;
    templateId?: string | null;
    name: string;
    opensWith?: boolean;
    choices: Record<string, unknown>;
    expectedModifiedOn?: string | null;
}
export declare class PriceListTemplateRenameDto {
    templateId: string;
    name: string;
    expectedModifiedOn?: string | null;
}
export declare class PriceListTemplateDeleteDto {
    templateId: string;
    expectedModifiedOn?: string | null;
}
