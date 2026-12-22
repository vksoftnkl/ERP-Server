import { HttpException } from '@nestjs/common';
import type { ImportColumnSpec } from "../../../common/master-import/import-columns";
import { parseProblemRows, rowList } from "../../../common/master-import/import-request";
import type { ImportProblem, ImportUpload } from "../../../common/master-import/import-types";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { AppSettingValueService } from "../../settings/appSettings/app-setting-value.service";
import { CustomerService } from '../customer/customer.service';
import { LoyaltyLedgerService } from '../posting/loyalty-ledger.service';
import type { CustomerImportCheckDto, CustomerImportProblemFileDto, CustomerImportRunDto, CustomerImportTemplateDto } from './dto/customer-import.dto';
import type { CustomerImportCheckPayload, CustomerImportRunPayload } from './types/customer-import-api.types';
export declare const CUSTOMER_IMPORT_MENU_ID = 313;
export declare const CUSTOMER_IMPORT_SHEET = "Customers";
export declare const CUSTOMER_IMPORT_MAX_BATCH = 200;
export declare const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export interface ImportFileBytes {
    bytes: Buffer;
    fileName: string;
}
export { parseProblemRows, rowList };
export declare function problemsOfRefusal(error: HttpException, specs: readonly ImportColumnSpec[]): ImportProblem[];
export declare class CustomerImportService {
    private readonly prisma;
    private readonly requestContext;
    private readonly appSettingValues;
    private readonly customerService;
    private readonly loyaltyLedger;
    private readonly logger;
    constructor(prisma: PrismaService, requestContext: RequestContextService, appSettingValues: AppSettingValueService, customerService: CustomerService, loyaltyLedger: LoyaltyLedgerService);
    template(dto: CustomerImportTemplateDto): Promise<ImportFileBytes>;
    check(dto: CustomerImportCheckDto, upload: ImportUpload | undefined): Promise<CustomerImportCheckPayload>;
    run(dto: CustomerImportRunDto, upload: ImportUpload | undefined): Promise<CustomerImportRunPayload>;
    problemFile(dto: CustomerImportProblemFileDto, upload: ImportUpload | undefined): Promise<ImportFileBytes>;
    private assertAllowed;
    private loadContext;
    private matchOrRefuse;
    private assertSameFile;
    private checkRows;
    private loyaltyContext;
    private safetyNet;
    private throughPipe;
    private importRow;
    private writeLoyalty;
    private actorName;
    private rowOf;
    private writeWorkbook;
}
