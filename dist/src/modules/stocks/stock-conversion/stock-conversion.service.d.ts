import { TxnDateService } from '../../txn-date/txn-date.service';
import { Prisma } from '@prisma/client';
import { VoucherPostingService } from "../../../common/posting/voucher-posting.service";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { AuditLogService } from "../../audit-log/audit-log.service";
import { StockCogsModeService } from '../posting/stock-cogs-mode.service';
import { StockPostingService } from '../posting/stock-posting.service';
import type { CancelStockConversionDto, GetStockConversionQueryDto, PostStockConversionDto, SaveStockConversionDto } from './dto/save-stock-conversion.dto';
import { StockConversionGateway } from './stock-conversion.gateway';
import { type ScvDocument } from './stock-conversion.present';
import { StockConversionPrices, type ScvPriceNote } from './stock-conversion.prices';
import { StockConversionStore } from './stock-conversion.store';
import { StockConversionWorker, type NormalDoc, type ScvProblem } from './stock-conversion.worker';
type Tx = Prisma.TransactionClient;
export declare const SCV_DATE_FIELD = "header.docDate";
export interface ScvResult {
    document: ScvDocument;
    notes: ScvPriceNote[];
}
export interface ScvSaveOptions {
    phone?: boolean;
}
export declare class StockConversionService {
    private readonly prisma;
    private readonly requestContext;
    private readonly worker;
    private readonly gateway;
    private readonly store;
    private readonly stockPosting;
    private readonly voucherPosting;
    private readonly cogs;
    private readonly prices;
    private readonly audit;
    private readonly txnDate;
    private readonly logger;
    constructor(prisma: PrismaService, requestContext: RequestContextService, worker: StockConversionWorker, gateway: StockConversionGateway, store: StockConversionStore, stockPosting: StockPostingService, voucherPosting: VoucherPostingService, cogs: StockCogsModeService, prices: StockConversionPrices, audit: AuditLogService, txnDate: TxnDateService);
    private actor;
    validate(dto: SaveStockConversionDto): Promise<ScvDocument>;
    save(dto: SaveStockConversionDto, options?: ScvSaveOptions): Promise<ScvResult>;
    postedMake(scvId: string, companyId: string, branchId: string): Promise<ScvDocument | null>;
    changesDraft(newId: string, accYear: string): Promise<boolean>;
    private alreadyMade;
    private saveIn;
    private allocateNumber;
    get(q: GetStockConversionQueryDto): Promise<ScvDocument>;
    private read;
    document(client: Tx | PrismaService, scvId: string, accYear: string): Promise<ScvDocument>;
    post(dto: PostStockConversionDto): Promise<ScvResult>;
    private postIn;
    private accountsVoucher;
    private shadow;
    cancel(dto: CancelStockConversionDto): Promise<ScvResult>;
    private reverse;
    private dateRefusals;
    private assertDate;
    private build;
    private run;
    private numberClash;
    private resolveDuplicateIndex;
    private headerRefusal;
    private step;
    private revision;
}
export declare function normalize(dto: SaveStockConversionDto): NormalDoc;
export declare function refuse(problems: readonly ScvProblem[], confirm: {
    confirmAboveLoss?: boolean;
    confirmBelowCost?: boolean;
    confirmKgPerCount?: boolean;
    at?: 'POST';
}): void;
export {};
