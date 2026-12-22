import { type NameTakenChoice } from '../types/customer-import-api.types';
export declare class CustomerImportTemplateDto {
    companyId: string;
    branchId: string;
}
export declare class CustomerImportCheckDto extends CustomerImportTemplateDto {
    sheet?: string;
    nameTaken?: NameTakenChoice;
    file?: unknown;
}
export declare class CustomerImportRunDto extends CustomerImportCheckDto {
    fileHash: string;
    rows?: string;
    yesRows?: string;
}
export declare class CustomerImportProblemFileDto extends CustomerImportTemplateDto {
    sheet?: string;
    fileHash: string;
    problems?: string;
    file?: unknown;
}
