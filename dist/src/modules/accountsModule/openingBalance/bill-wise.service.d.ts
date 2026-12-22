import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { ListOpeningBillsQueryDto, SaveOpeningBillsDto } from './dto/save-opening-bill.dto';
import { type OpeningBillsPayload, type OpeningBillsSavePayload } from './types/opening-balance-api.types';
import { TxnDateService } from "../../txn-date/txn-date.service";
export declare class BillWiseService {
    private readonly prisma;
    private readonly requestContextService;
    private readonly txnDate;
    constructor(prisma: PrismaService, requestContextService: RequestContextService, txnDate: TxnDateService);
    list(query: ListOpeningBillsQueryDto): Promise<OpeningBillsPayload>;
    save(dto: SaveOpeningBillsDto): Promise<OpeningBillsSavePayload>;
    private syncOpeningFromBills;
    private resolveOpening;
    private peekOpening;
    private tiesToBills;
    private findOpening;
    private billScope;
    private assertBillsAreWritable;
    private insertBill;
    private deleteAbsentBills;
    private requireParty;
    private toPayload;
    private toBillRow;
    private toNullableDate;
    private requireAccYear;
}
