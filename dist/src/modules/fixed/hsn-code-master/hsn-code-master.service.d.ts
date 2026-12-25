import { PrismaService } from '../../../database/prisma/prisma.service';
import { GetHsnCodeMasterQueryDto } from './dto/get-hsn-code-master-query.dto';
import { HsnCodeMasterGetMeta, HsnCodeMasterPayload } from './types/hsn-code-master-api.types';
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { AuditLogService } from '../../audit-log/audit-log.service';
import { SaveHsnCodeMasterDto } from './dto/save-hsn-code-master.dto';
export declare function hsnIdOfCode(code: string): number;
export declare class HsnCodeMasterService {
    private readonly prisma;
    private readonly audit;
    private readonly ctx;
    constructor(prisma: PrismaService, audit: AuditLogService, ctx: RequestContextService);
    save(dto: SaveHsnCodeMasterDto): Promise<HsnCodeMasterPayload>;
    get(queryDto: GetHsnCodeMasterQueryDto): Promise<{
        items: HsnCodeMasterPayload[];
        meta: HsnCodeMasterGetMeta;
    }>;
    private toPayload;
}
