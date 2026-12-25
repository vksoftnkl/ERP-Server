import { SaveSaleAgentDto } from './dto/save-sale-agent.dto';
import { SaleAgentService } from './sale-agent.service';
import { SaleAgentPayload, SaleAgentSuccessResponse } from './types/sale-agent-api.types';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { PrismaService } from '../../../database/prisma/prisma.service';
export declare const SALE_AGENT_MENU_ID = 325;
export declare class SaleAgentController {
    private readonly saleAgentService;
    private readonly prisma;
    private readonly ctx;
    constructor(saleAgentService: SaleAgentService, prisma: PrismaService, ctx: RequestContextService);
    private right;
    save(saveSaleAgentDto: SaveSaleAgentDto): Promise<SaleAgentSuccessResponse<SaleAgentPayload>>;
    getById(saId: string): Promise<SaleAgentSuccessResponse<SaleAgentPayload>>;
    remove(saId: string): Promise<SaleAgentSuccessResponse<{
        saId: string;
        deleted: true;
    }>>;
}
