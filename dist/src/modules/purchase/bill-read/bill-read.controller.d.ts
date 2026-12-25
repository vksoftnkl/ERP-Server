import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { ParseBillDto } from './bill-read.dto';
import { BillReadLearnRepository } from './bill-read.repository';
import { PurchaseBillReadService } from './bill-read.service';
export declare const PUR_READ_BILL_OFF = "PUR_READ_BILL_OFF";
export declare class PurchaseBillReadController {
    private readonly service;
    private readonly prisma;
    private readonly ctx;
    private readonly learned;
    constructor(service: PurchaseBillReadService, prisma: PrismaService, ctx: RequestContextService, learned: BillReadLearnRepository);
    parse(dto: ParseBillDto): Promise<{
        success: boolean;
        message: string;
        data: import("./bill-read.service").BillReadAnswer;
    }>;
}
