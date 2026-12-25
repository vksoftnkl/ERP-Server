import { Prisma } from '@prisma/client';
import { PrismaService } from "../../../database/prisma/prisma.service";
import { AppSettingValueService } from "../../settings/appSettings/app-setting-value.service";
import { ItemRecipeGateway } from "../../Inventory/item-recipe/item-recipe.gateway";
import type { BelowCostPolicy } from '../selling-price-bulk/types/selling-price-bulk.types';
import { type ScvMode, type ScvTitle } from './stock-conversion.constants';
import { StockConversionGateway, type ScvItemFact, type ScvLedgerSplit, type ScvLotFact, type ScvSourceMake } from './stock-conversion.gateway';
import { type Dec, type InputCost, type LossCheck, type LotTake } from './stock-conversion.rules';
type Client = Prisma.TransactionClient | PrismaService;
export interface NormalItem {
    lineNo: number;
    lineId: string | null;
    itemId: string;
    qty: Dec;
    batchNo: string | null;
    expiryDate: string | null;
    packingRate: Dec | null;
    newMrp: Dec | null;
    newPrice: Dec | null;
    stickers: number | null;
    choices: Array<{
        recipeLineNo: number;
        inputItemId: string;
    }>;
    lotId: string | null;
}
export interface NormalInput {
    inputItemId: string;
    fromGodownId: string | null;
    actualUsed: Dec | null;
    count?: number | null;
    perCount?: Dec | null;
}
export interface NormalScrap {
    lineNo: number;
    itemId: string;
    fromInputItemId: string | null;
    qty: Dec;
    rate: Dec | null;
    intoGodownId: string | null;
    suggested?: boolean;
}
export interface NormalBack {
    inputItemId: string;
    lotId: string;
    back: Dec;
}
export interface FrozenUse {
    itemLineNo: number;
    recipeLineNo: number;
    choiceNo: number;
    inputItemId: string;
    per1: Dec;
    lossPct: Dec;
    needed: Dec;
}
export interface NormalDoc {
    scvId: string | null;
    accYear: string;
    companyId: string;
    branchId: string;
    deviceId: string;
    mode: ScvMode;
    docDate: string;
    toGodownId: string;
    fromGodownId: string | null;
    packedByEmpId: string | null;
    remarks: string | null;
    confirmAboveLoss: boolean;
    confirmBelowCost: boolean;
    confirmKgPerCount?: boolean;
    items: NormalItem[];
    inputs: NormalInput[];
    scrap: NormalScrap[];
    back: NormalBack[];
    frozen: FrozenUse[] | null;
    slno: bigint | null;
    deviceCode: string | null;
}
export type ProblemStage = 'SAVE' | 'POST';
export interface ScvProblem {
    code: string;
    field: string;
    line: number | null;
    message: string;
    params?: Record<string, string | number>;
    rule?: string;
    status: 400 | 404 | 409 | 422;
    stage: ProblemStage;
    confirm?: 'LOSS' | 'COST' | 'KG';
}
export interface WorkUse {
    index: number;
    lineNo: number;
    recipeLineNo: number;
    choiceNo: number;
    inputItemId: string;
    per1: Dec;
    lossPct: Dec;
    needed: Dec;
    used: Dec;
    splits: LotTake[];
    outValue: Dec;
    value: Dec;
    scrapValue: Dec;
    writtenOff: Dec;
}
export interface WorkChoice {
    recipeLineNo: number;
    inputItemId: string;
    inputName: string;
    options: Array<{
        inputItemId: string;
        inputName: string;
        choiceNo: number;
        stockQty: number;
    }>;
}
export interface WorkLine {
    lineNo: number;
    lineId: string | null;
    itemId: string;
    fact: ScvItemFact | null;
    qty: Dec;
    uses: WorkUse[];
    choices: WorkChoice[];
    batchNo: string | null;
    typedExpiry: string | null;
    expirySuggested: string | null;
    expiryCap: (LotTake & {
        itemName: string;
    }) | null;
    expiry: string | null;
    packingRate: Dec;
    fromInputs: Dec;
    packingValue: Dec;
    value: Dec;
    costRate: Dec;
    taxPerc: number;
    mrp: Dec | null;
    price: Dec | null;
    newMrp: Dec | null;
    newPrice: Dec | null;
    onShelf: Dec;
    shelfMin: Dec | null;
    stickers: number;
    lotId: string | null;
    src: ScvSourceMake | null;
    inStock: Dec;
    lot: ScvLotFact | null;
    problem: string | null;
}
export interface WorkInput {
    rowNo: number;
    inputItemId: string;
    fact: ScvItemFact | null;
    godownId: string;
    fromRule: 'SENT' | 'OWN_ROW' | 'BULK_GODOWN' | 'TO_GODOWN' | 'STORED';
    uses: WorkUse[];
    actualTyped: Dec | null;
    count: number | null;
    perCount: Dec | null;
    sameScrap: Dec;
    loss: LossCheck;
    inStock: Dec;
    allowsNegative: boolean;
    short: boolean;
    shortBy: Dec;
    canMake: Dec | null;
    canMakeLine: number | null;
    outValue: Dec;
    cost: InputCost;
    problem: string | null;
}
export interface WorkBack {
    rowNo: number;
    inputItemId: string;
    fact: ScvItemFact | null;
    lotId: string;
    lot: ScvLotFact | null;
    per1: Dec | null;
    backDefault: Dec;
    back: Dec;
    rateWot: Dec;
    value: Dec;
    bucket: 'SALEABLE' | 'EXPIRED';
    godownId: string;
    fromItemIds: string[];
    problem: string | null;
}
export interface WorkScrap {
    lineNo: number;
    itemId: string;
    fact: ScvItemFact | null;
    fromInputItemId: string | null;
    sameMaterial: boolean;
    qty: Dec;
    rate: Dec;
    value: Dec;
    godownId: string;
    suggested: boolean;
    lotId: string | null;
}
export interface Work {
    doc: NormalDoc;
    title: ScvTitle;
    lines: WorkLine[];
    inputs: WorkInput[];
    backs: WorkBack[];
    scrap: WorkScrap[];
    outValue: Dec;
    packingValue: Dec;
    scrapValue: Dec;
    writtenOff: Dec;
    backValue: Dec;
    madeQty: Dec;
    madeValue: Dec;
    belowCostPolicy: BelowCostPolicy;
    breakScaled: boolean;
    problems: ScvProblem[];
    names: {
        godown: Map<string, string>;
        item: Map<string, string>;
    };
}
export declare class StockConversionWorker {
    private readonly gateway;
    private readonly recipes;
    private readonly appSettings;
    constructor(gateway: StockConversionGateway, recipes: ItemRecipeGateway, appSettings: AppSettingValueService);
    private settings;
    private headerProblems;
    buildMake(client: Client, doc: NormalDoc): Promise<Work>;
    private cleaning;
    recostMake(work: Work, out: ScvLedgerSplit[]): void;
    private costMake;
    buildBreak(client: Client, doc: NormalDoc): Promise<Work>;
    recostBreak(work: Work, out: ScvLedgerSplit[]): void;
    private costBreak;
    private scrapLine;
}
export declare function renumberLines(work: Work): LineNumbers;
export interface LineNumbers {
    line: Map<number, number>;
    scrap: Map<number, number>;
}
export declare function sentNumbers(stored: LineNumbers): LineNumbers;
export declare function renameProblems(problems: readonly ScvProblem[], to: LineNumbers): ScvProblem[];
export declare function usableBulkGodown(settingGodownId: string | null, godown: {
    branchId: string;
    live: boolean;
} | undefined, branchId: string): string | null;
export declare function liveKg(count: number, perCount: Dec): Dec;
export declare function isWeighed(r: {
    count: number | null;
    perCount: Dec | null;
    actualTyped: Dec | null;
}): boolean;
export declare function dmy(iso: string | null | undefined): string;
export {};
