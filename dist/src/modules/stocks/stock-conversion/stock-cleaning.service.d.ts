import { PrismaService } from "../../../database/prisma/prisma.service";
import { StockConversionGateway } from './stock-conversion.gateway';
export interface CleaningSetup {
    items: Array<{
        itemId: string;
        itemName: string;
        inputItemId: string;
        inputName: string;
        perCount: number | null;
        receiptNo: string | null;
        receiptDate: string | null;
        minKg: number | null;
        maxKg: number | null;
        stock: Array<{
            godownId: string;
            godownName: string;
            kg: number;
        }>;
    }>;
    staff: Array<{
        empId: string;
        name: string;
    }>;
    godowns: Array<{
        godownId: string;
        name: string;
    }>;
}
export interface CleaningDay {
    docDate: string;
    rows: Array<{
        scvId: string;
        accYear: string;
        refno: string;
        status: string;
        savedAt: string | null;
        inputItemId: string;
        inputName: string;
        empId: string | null;
        cleanedBy: string | null;
        birds: number | null;
        liveKg: number;
        cleanedKg: number;
        madePct: number | null;
    }>;
    totals: Array<CleaningSum & {
        inputItemId: string;
        inputName: string;
    }>;
    byCleaner: Array<CleaningSum & {
        inputItemId: string;
        inputName: string;
        empId: string | null;
        cleanedBy: string | null;
    }>;
}
export interface CleaningMadeFrom {
    itemName: string;
    inputName: string;
    counted: boolean;
    recipeLineNo: number | null;
}
interface CleaningSum {
    entries: number;
    birds: number;
    liveKg: number;
    cleanedKg: number;
    madePct: number | null;
}
export declare class StockCleaningService {
    private readonly prisma;
    private readonly gateway;
    constructor(prisma: PrismaService, gateway: StockConversionGateway);
    setup(q: {
        companyId: string;
        branchId: string;
        accYear: string;
        docDate: string;
    }): Promise<CleaningSetup>;
    madeFrom(itemId: string, inputItemId: string): Promise<CleaningMadeFrom | null>;
    day(q: {
        companyId: string;
        branchId: string;
        accYear: string;
        docDate: string;
    }): Promise<CleaningDay>;
}
export {};
