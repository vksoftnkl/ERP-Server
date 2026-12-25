import { GetHsnCodeMasterQueryDto } from './dto/get-hsn-code-master-query.dto';
import { HsnCodeMasterService } from './hsn-code-master.service';
import { HsnCodeMasterGetMeta, HsnCodeMasterPayload, HsnCodeMasterSuccessResponse } from './types/hsn-code-master-api.types';
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { SaveHsnCodeMasterDto } from './dto/save-hsn-code-master.dto';
export declare const HSN_CODE_MENU_ID = 326;
export declare class HsnCodeMasterController {
    private readonly hsnCodeMasterService;
    private readonly prisma;
    private readonly ctx;
    constructor(hsnCodeMasterService: HsnCodeMasterService, prisma: PrismaService, ctx: RequestContextService);
    save(dto: SaveHsnCodeMasterDto): Promise<{
        success: boolean;
        message: string;
        data: HsnCodeMasterPayload;
    }>;
    get(queryDto: GetHsnCodeMasterQueryDto): Promise<HsnCodeMasterSuccessResponse<HsnCodeMasterPayload[], HsnCodeMasterGetMeta>>;
}
