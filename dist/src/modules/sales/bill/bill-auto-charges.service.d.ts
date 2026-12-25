import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { SalesContextService } from '../posting/sales-context.service';
import { type SalesRefusal } from '../posting/types/posting.types';
import { type CalcType, type WorkOutResult } from './bill-auto-charges';
import { type StoredBill } from './bill-auto-charges.reader';
import type { BillAutoChargesDto } from './dto/bill-auto-charges.dto';
import type { SaveBillDto } from './dto/save-bill.dto';
type Dec = Prisma.Decimal;
export declare const FREIGHT_CALC_KEY = "sales.freight_calc_type";
export declare const LOADING_CALC_KEY = "sales.loading_calc_type";
type Client = Prisma.TransactionClient;
interface LoadAnswer {
    calcType: CalcType;
    on: boolean;
    carried: boolean;
    bags: string;
    amount: string;
    orderAmount: string;
}
export interface AutoChargesAnswer {
    chargesStamped: boolean;
    freight: {
        calcType: CalcType;
        on: boolean;
        carried: boolean;
        km: number | null;
        kmFrom: string | null;
        ratePerKg: string | null;
        rateKept: boolean;
        band: {
            frId: string;
            fromKm: number;
            toKm: number;
        } | null;
        kg: string;
        amount: string;
        orderAmount: string;
        note: string | null;
    };
    loading: LoadAnswer;
    unloading: LoadAnswer;
    items: {
        key: string;
        sbiId: string | null;
        kept: boolean;
        fromOrder: boolean;
        kgPerUnit: string;
        hasFreight: boolean;
        freightQty: string;
        freightAmt: string;
        loadQty: string;
        loadAmt: string;
        unloadQty: string;
        unloadAmt: string;
        notes: string[];
    }[];
}
export declare class BillAutoChargesService {
    private readonly prisma;
    private readonly salesContext;
    private readonly requestContext;
    constructor(prisma: PrismaService, salesContext: SalesContextService, requestContext: RequestContextService);
    answer(dto: BillAutoChargesDto): Promise<AutoChargesAnswer>;
    stampFor(companyId: string, branchId: string): Promise<{
        sbFreightCalcType: CalcType;
        sbLoadingCalcType: CalcType;
        sbChargesStamped: true;
    }>;
    readBefore(client: Client, keys: {
        sbId: string;
        sbAccYear: string;
    }): Promise<StoredBill | null>;
    checkAndKeep(tx: Client, keys: {
        sbId: string;
        sbAccYear: string;
    }, before: StoredBill | null, sentShipAddrId?: string | null, amend?: boolean): Promise<KeptFigures | null>;
    postRefusals(tx: Client, keys: {
        sbId: string;
        sbAccYear: string;
    }): Promise<SalesRefusal[]>;
    dryRun(tx: Client, dto: SaveBillDto): Promise<SalesRefusal[]>;
    private sentCharges;
    calcTypesFor(companyId: string, branchId: string): Promise<{
        freight: CalcType;
        loading: CalcType;
    }>;
    private calcOfStored;
    private canEditRate;
    private judge;
    private judgeRule;
    private sourcesOfRequest;
    private workOut;
    private keep;
}
export interface KeptFigures {
    sbFreightKm: number | null;
    sbFreightRatePerKg: Dec | null;
    kgByLine: ReadonlyMap<string, Dec | null>;
}
export declare function toAnswer(r: WorkOutResult): AutoChargesAnswer;
export declare function dropZeroCharges<T extends {
    cdAmount?: string | number | null;
}>(charges: T[] | undefined): T[] | undefined;
export {};
