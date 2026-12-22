import type { Response } from 'express';
import { PriceListExportDto, PriceListItemDto, PriceListOptionsDto, PriceListRowsDto, PriceListRunDto } from './dto/price-list-run.dto';
import { PriceListSendCustomersQueryDto, PriceListSentGetDto, PriceListSentQueryDto, PriceListSentRecordDto } from './dto/price-list-sent.dto';
import { PriceListTemplateDeleteDto, PriceListTemplateGetDto, PriceListTemplateRenameDto, PriceListTemplateSaveDto, PriceListTemplatesQueryDto } from './dto/price-list-template.dto';
import { PriceListSentService } from './price-list-sent.service';
import { PriceListTemplateService } from './price-list-template.service';
import { PriceListService } from './price-list.service';
export declare class PriceListController {
    private readonly service;
    private readonly templates;
    private readonly sent;
    constructor(service: PriceListService, templates: PriceListTemplateService, sent: PriceListSentService);
    options(q: PriceListOptionsDto): Promise<{
        readonly success: true;
        readonly message: "Price list options";
        readonly data: import("./types/price-list.types").OptionsPayload;
    }>;
    run(dto: PriceListRunDto): Promise<{
        readonly success: true;
        readonly message: `${number} product(s)`;
        readonly data: import("./types/price-list.types").RunPayload;
    }>;
    rows(q: PriceListRowsDto): Promise<{
        readonly success: true;
        readonly message: `${number} row(s)`;
        readonly data: import("./types/price-list.types").RowsPage;
    }>;
    item(q: PriceListItemDto): Promise<{
        readonly success: true;
        readonly message: "Product detail";
        readonly data: import("./types/price-list.types").ItemPanePayload;
    }>;
    export(q: PriceListExportDto, response: Response): Promise<void>;
    templateList(q: PriceListTemplatesQueryDto): Promise<{
        readonly success: true;
        readonly message: `${number} template(s)`;
        readonly data: import("./price-list-grids").GridPage;
    }>;
    templateGet(q: PriceListTemplateGetDto): Promise<{
        readonly success: true;
        readonly message: "Template";
        readonly data: {
            templateId: string;
            companyId: string;
            name: string;
            opensWith: boolean;
            choices: Record<string, unknown>;
            savedBy: string;
            modifiedOn: string;
        };
    }>;
    templateSave(dto: PriceListTemplateSaveDto): Promise<{
        readonly success: true;
        readonly message: "Template saved";
        readonly data: import("./price-list-template.service").TemplateSaved;
    }>;
    templateRename(dto: PriceListTemplateRenameDto): Promise<{
        readonly success: true;
        readonly message: "Template renamed";
        readonly data: import("./price-list-template.service").TemplateSaved;
    }>;
    templateDelete(dto: PriceListTemplateDeleteDto): Promise<{
        readonly success: true;
        readonly message: "Template deleted";
        readonly data: {
            templateId: string;
        };
    }>;
    sendCustomers(q: PriceListSendCustomersQueryDto): Promise<{
        readonly success: true;
        readonly message: `${number} customer(s)`;
        readonly data: import("./price-list-grids").GridPage;
    }>;
    sentRecord(dto: PriceListSentRecordDto): Promise<{
        readonly success: true;
        readonly message: "Sent list recorded";
        readonly data: {
            sentId: string;
            sentOnText: string;
        };
    }>;
    sentList(q: PriceListSentQueryDto): Promise<{
        readonly success: true;
        readonly message: `${number} sent list(s)`;
        readonly data: import("./price-list-grids").GridPage;
    }>;
    sentGet(q: PriceListSentGetDto): Promise<{
        readonly success: true;
        readonly message: "Sent list";
        readonly data: {
            sentId: string;
            customerId: string | null;
            asOn: string;
            choices: Record<string, unknown>;
        };
    }>;
}
