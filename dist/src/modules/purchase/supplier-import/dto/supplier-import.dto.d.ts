import { type SupplierNameTakenChoice } from '../types/supplier-import-api.types';
export declare class SupplierImportTemplateDto {
    companyId: string;
    branchId: string;
}
export declare class SupplierImportCheckDto extends SupplierImportTemplateDto {
    sheet?: string;
    nameTaken?: SupplierNameTakenChoice;
    file?: unknown;
}
export declare class SupplierImportRunDto extends SupplierImportCheckDto {
    fileHash: string;
    rows?: string;
    yesRows?: string;
}
export declare class SupplierImportProblemFileDto extends SupplierImportTemplateDto {
    sheet?: string;
    fileHash: string;
    problems?: string;
    file?: unknown;
}
