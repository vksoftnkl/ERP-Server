import { Prisma } from '@prisma/client';
import { ConfiguredGridSqlService } from "../../../common/configured-grid-sql/configured-grid-sql.service";
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import type { PriceListTemplateDeleteDto, PriceListTemplateGetDto, PriceListTemplateRenameDto, PriceListTemplateSaveDto, PriceListTemplatesQueryDto } from './dto/price-list-template.dto';
import { type GridPage } from './price-list-grids';
type PltRow = Prisma.PriceListTemplateGetPayload<object>;
export interface TemplateSaved {
    templateId: string;
    modifiedOn: string;
}
export declare function stampOf(row: Pick<PltRow, 'pltModifiedOn' | 'pltCreatedOn'>): string;
export declare class PriceListTemplateService {
    private readonly prisma;
    private readonly requestContext;
    private readonly grids;
    constructor(prisma: PrismaService, requestContext: RequestContextService, grids: ConfiguredGridSqlService);
    list(q: PriceListTemplatesQueryDto): Promise<GridPage>;
    get(q: PriceListTemplateGetDto): Promise<{
        templateId: string;
        companyId: string;
        name: string;
        opensWith: boolean;
        choices: Record<string, unknown>;
        savedBy: string;
        modifiedOn: string;
    }>;
    save(dto: PriceListTemplateSaveDto): Promise<TemplateSaved>;
    rename(dto: PriceListTemplateRenameDto): Promise<TemplateSaved>;
    remove(dto: PriceListTemplateDeleteDto): Promise<{
        templateId: string;
    }>;
    private userId;
    private assertView;
    private live;
    private checkName;
    private checkStamp;
    private refuseTakenName;
}
export {};
