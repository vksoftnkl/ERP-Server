import type { ImportSheet, ImportUpload } from "../../../common/master-import/import-types";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { AppSettingValueService } from "../../settings/appSettings/app-setting-value.service";
import { ItemHsnCheckService } from '../items-master/item-hsn-check.service';
import { ItemsMasterService } from '../items-master/items-master.service';
import type { ItemImportCheckDto, ItemImportProblemFileDto, ItemImportRunDto, ItemImportTemplateDto } from './dto/item-import.dto';
import type { ItemImportCheckPayload, ItemImportRunPayload } from './types/item-import-api.types';
export declare const ITEM_IMPORT_MENU_ID = 316;
export declare const ITEM_CARD_MENU_ID = 29;
export declare const ITEM_IMPORT_SHEET = "Items";
export declare const ITEM_IMPORT_MAX_ROWS = 5000;
export declare const ITEM_IMPORT_MAX_BATCH = 200;
export declare const XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export interface ImportFileBytes {
    bytes: Buffer;
    fileName: string;
}
export declare function assertNotOldTemplate(sheet: ImportSheet): void;
export declare class ItemImportService {
    private readonly prisma;
    private readonly requestContext;
    private readonly appSettingValues;
    private readonly itemsMasterService;
    private readonly itemHsnCheck;
    private readonly logger;
    constructor(prisma: PrismaService, requestContext: RequestContextService, appSettingValues: AppSettingValueService, itemsMasterService: ItemsMasterService, itemHsnCheck: ItemHsnCheckService);
    template(dto: ItemImportTemplateDto): Promise<ImportFileBytes>;
    check(dto: ItemImportCheckDto, upload: ImportUpload | undefined): Promise<ItemImportCheckPayload>;
    run(dto: ItemImportRunDto, upload: ImportUpload | undefined): Promise<ItemImportRunPayload>;
    problemFile(dto: ItemImportProblemFileDto, upload: ImportUpload | undefined): Promise<ImportFileBytes>;
    private assertAllowed;
    private loadContext;
    private readFile;
    private matchOrRefuse;
    private notesOf;
    private checkRows;
    private safetyNet;
    private importRow;
    private rowOf;
    private writeWorkbook;
    private blankTakes;
}
