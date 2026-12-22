import { HttpException } from '@nestjs/common';
import type { ImportColumnSpec } from "../../../common/master-import/import-columns";
import type { ImportProblem, ImportUpload } from "../../../common/master-import/import-types";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { AppSettingValueService } from "../../settings/appSettings/app-setting-value.service";
import { SuppliersService } from '../suppliers/suppliers.service';
import type { SupplierImportCheckDto, SupplierImportProblemFileDto, SupplierImportRunDto, SupplierImportTemplateDto } from './dto/supplier-import.dto';
import type { SupplierImportCheckPayload, SupplierImportRunPayload } from './types/supplier-import-api.types';
export declare const SUPPLIER_IMPORT_MENU_ID = 314;
export declare const SUPPLIER_CARD_MENU_ID = 22;
export declare const SUPPLIER_IMPORT_SHEET = "Suppliers";
export declare const SUPPLIER_IMPORT_MAX_BATCH = 200;
export declare const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export interface ImportFileBytes {
    bytes: Buffer;
    fileName: string;
}
export declare function problemsOfRefusal(error: HttpException, specs: readonly ImportColumnSpec[]): ImportProblem[];
export declare class SupplierImportService {
    private readonly prisma;
    private readonly requestContext;
    private readonly appSettingValues;
    private readonly suppliersService;
    private readonly logger;
    constructor(prisma: PrismaService, requestContext: RequestContextService, appSettingValues: AppSettingValueService, suppliersService: SuppliersService);
    template(dto: SupplierImportTemplateDto): Promise<ImportFileBytes>;
    check(dto: SupplierImportCheckDto, upload: ImportUpload | undefined): Promise<SupplierImportCheckPayload>;
    run(dto: SupplierImportRunDto, upload: ImportUpload | undefined): Promise<SupplierImportRunPayload>;
    problemFile(dto: SupplierImportProblemFileDto, upload: ImportUpload | undefined): Promise<ImportFileBytes>;
    private assertAllowed;
    private loadContext;
    private readFile;
    private matchOrRefuse;
    private checkRows;
    private safetyNet;
    private importRow;
    private rowOf;
    private writeWorkbook;
}
