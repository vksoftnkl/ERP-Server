import { RequestContextService } from '../../common/request-context/request-context.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { TxnDateWindowQueryDto } from './dto/date-window.dto';
import { TxnDateService } from './txn-date.service';
import type { TxnDateWindow } from './txn-date.types';
export declare class TxnDateController {
    private readonly service;
    private readonly prisma;
    private readonly requestContext;
    constructor(service: TxnDateService, prisma: PrismaService, requestContext: RequestContextService);
    window(q: TxnDateWindowQueryDto): Promise<{
        success: true;
        message: string;
        data: TxnDateWindow;
    }>;
}
