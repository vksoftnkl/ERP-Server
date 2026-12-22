import type { Response } from 'express';
import { DataChangeService } from "../../../common/data-changes/data-change.service";
import type { ImportUpload } from "../../../common/master-import/import-types";
import { CustomerImportService } from './customer-import.service';
import { CustomerImportCheckDto, CustomerImportProblemFileDto, CustomerImportRunDto, CustomerImportTemplateDto } from './dto/customer-import.dto';
import type { CustomerImportCheckPayload, CustomerImportRunPayload } from './types/customer-import-api.types';
interface Envelope<T> {
    success: true;
    message: string;
    data: T;
}
export declare class CustomerImportController {
    private readonly customerImportService;
    private readonly dataChangeService;
    constructor(customerImportService: CustomerImportService, dataChangeService: DataChangeService);
    template(dto: CustomerImportTemplateDto, response: Response): Promise<void>;
    check(dto: CustomerImportCheckDto, file?: ImportUpload): Promise<Envelope<CustomerImportCheckPayload>>;
    run(dto: CustomerImportRunDto, request: {
        user?: {
            sid?: string | null;
        };
    }, file?: ImportUpload): Promise<Envelope<CustomerImportRunPayload>>;
    problemFile(dto: CustomerImportProblemFileDto, response: Response, file?: ImportUpload): Promise<void>;
    private send;
}
export {};
