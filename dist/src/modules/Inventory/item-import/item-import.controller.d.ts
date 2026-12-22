import type { Response } from 'express';
import { DataChangeService } from "../../../common/data-changes/data-change.service";
import type { ImportUpload } from "../../../common/master-import/import-types";
import { ItemImportService } from './item-import.service';
import { ItemImportCheckDto, ItemImportProblemFileDto, ItemImportRunDto, ItemImportTemplateDto } from './dto/item-import.dto';
import type { ItemImportCheckPayload, ItemImportRunPayload } from './types/item-import-api.types';
interface Envelope<T> {
    success: true;
    message: string;
    data: T;
}
export declare class ItemImportController {
    private readonly itemImportService;
    private readonly dataChangeService;
    constructor(itemImportService: ItemImportService, dataChangeService: DataChangeService);
    template(dto: ItemImportTemplateDto, response: Response): Promise<void>;
    check(dto: ItemImportCheckDto, file?: ImportUpload): Promise<Envelope<ItemImportCheckPayload>>;
    run(dto: ItemImportRunDto, request: {
        user?: {
            sid?: string | null;
        };
    }, file?: ImportUpload): Promise<Envelope<ItemImportRunPayload>>;
    problemFile(dto: ItemImportProblemFileDto, response: Response, file?: ImportUpload): Promise<void>;
    private send;
}
export {};
