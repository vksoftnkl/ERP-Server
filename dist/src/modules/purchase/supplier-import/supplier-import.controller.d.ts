import type { Response } from 'express';
import { DataChangeService } from "../../../common/data-changes/data-change.service";
import type { ImportUpload } from "../../../common/master-import/import-types";
import { SupplierImportService } from './supplier-import.service';
import { SupplierImportCheckDto, SupplierImportProblemFileDto, SupplierImportRunDto, SupplierImportTemplateDto } from './dto/supplier-import.dto';
import type { SupplierImportCheckPayload, SupplierImportRunPayload } from './types/supplier-import-api.types';
interface Envelope<T> {
    success: true;
    message: string;
    data: T;
}
export declare class SupplierImportController {
    private readonly supplierImportService;
    private readonly dataChangeService;
    constructor(supplierImportService: SupplierImportService, dataChangeService: DataChangeService);
    template(dto: SupplierImportTemplateDto, response: Response): Promise<void>;
    check(dto: SupplierImportCheckDto, file?: ImportUpload): Promise<Envelope<SupplierImportCheckPayload>>;
    run(dto: SupplierImportRunDto, request: {
        user?: {
            sid?: string | null;
        };
    }, file?: ImportUpload): Promise<Envelope<SupplierImportRunPayload>>;
    problemFile(dto: SupplierImportProblemFileDto, response: Response, file?: ImportUpload): Promise<void>;
    private send;
}
export {};
