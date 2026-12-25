import { type UserWording } from "../../../common/error-wording/error-wording";
import type { ScvMode, ScvStatus, ScvTitle } from './stock-conversion.constants';
import { type ScvProblem, type Work } from './stock-conversion.worker';
export interface ScvHeaderOut {
    scvId: string | null;
    accYear: string;
    companyId: string;
    branchId: string;
    deviceId: string;
    deviceCode: string | null;
    mode: ScvMode;
    title: ScvTitle;
    slno: number | null;
    refno: string | null;
    docDate: string;
    docDatetime: string | null;
    toGodownId: string;
    toGodownName: string | null;
    fromGodownId: string | null;
    fromGodownName: string | null;
    packedByEmpId: string | null;
    packedByName: string | null;
    remarks: string | null;
    status: ScvStatus | null;
    versionNo: number | null;
    postedOn: string | null;
    cancelledOn: string | null;
    cancelReason: string | null;
    outSvhId: string | null;
    inSvhId: string | null;
    accountsVoucherId: string | null;
}
export interface ScvLotOut {
    lotId: string | null;
    batchNo: string | null;
    expiryDate: string | null;
    qty: number;
}
export interface ScvItemOut {
    lineId: string | null;
    lineNo: number;
    itemId: string;
    itemName: string;
    itemCode: string | null;
    unitId: string | null;
    unitName: string | null;
    isPack: boolean;
    inputText: string;
    inputItemId: string | null;
    inputPer1: number | null;
    qty: number;
    inputNeeded: number | null;
    inputUnitName: string | null;
    batchNo: string | null;
    packedOn: string;
    expiryDate: string | null;
    expirySuggested: string | null;
    expiryCap: string | null;
    expiryCapFrom: {
        lotId: string | null;
        batchNo: string | null;
        expiryDate: string;
        itemName: string;
    } | null;
    packingRate: number;
    packingValue: number;
    costRate: number;
    costRateWithGst: number | null;
    value: number;
    taxPerc: number;
    mrp: number | null;
    price: number | null;
    newMrp: number | null;
    newPrice: number | null;
    onShelf: number | null;
    shelfMin: number | null;
    stickers: number;
    lotId: string | null;
    inStock: number | null;
    choices: Array<{
        recipeLineNo: number;
        inputItemId: string;
        inputName: string;
        options: Array<{
            inputItemId: string;
            inputName: string;
            choiceNo: number;
            stockQty: number;
        }>;
    }>;
    srcConversion: {
        scvId: string;
        accYear: string;
        refno: string;
        docDate: string;
    } | null;
    problem: string | null;
}
export interface ScvInputOut {
    rowNo: number;
    inputItemId: string;
    inputName: string;
    unitName: string | null;
    forText: string;
    fromGodownId: string;
    fromGodownName: string | null;
    fromRule: string;
    inStock: number | null;
    allowsNegative: boolean;
    needed: number;
    actualUsed: number | null;
    actualUsedDefault: number | null;
    countWithWeight: boolean;
    count: number | null;
    perCount: number | null;
    weighed: boolean | null;
    madePct: number | null;
    sameMaterialScrap: number;
    lossQty: number;
    lossPct: number;
    allowedPct: number;
    allowedQty: number;
    check: 'WITHIN' | 'ABOVE' | 'SHORT' | null;
    shortBy: number;
    canMake: number | null;
    lots: ScvLotOut[];
    costRate: number;
    value: number;
    scrapValue: number;
    writtenOffQty: number;
    writtenOffValue: number;
    intoItems: number;
    perUnitMade: number;
    bucket: string;
    per1: number | null;
    back: number | null;
    backDefault: number | null;
    problem: string | null;
}
export interface ScvScrapOut {
    lineNo: number;
    itemId: string;
    itemName: string;
    fromInputItemId: string | null;
    fromInputName: string | null;
    sameMaterial: boolean;
    unitName: string | null;
    qty: number;
    rate: number;
    value: number;
    intoGodownId: string;
    intoGodownName: string | null;
    suggested: boolean;
    lotId: string | null;
}
export interface ScvProblemOut {
    code: string;
    field: string;
    line: number | null;
    message: string;
    params?: Record<string, string | number>;
    rule?: string;
    status: number;
    stage: 'SAVE' | 'POST';
    confirmable: boolean;
    user: UserWording | null;
}
export interface ScvDocument {
    header: ScvHeaderOut;
    items: ScvItemOut[];
    inputs: ScvInputOut[];
    scrap: ScvScrapOut[];
    totals: {
        lines: number;
        inputs: number;
        madeQty: number;
        madeValue: number;
        inputValue: number;
        packingValue: number;
        scrapValue: number;
        writtenOffValue: number;
        backValue: number;
        outValue: number;
        backScaled: boolean;
    };
    checks: {
        aboveLoss: Array<{
            inputItemId: string;
            lossPct: number;
            allowedPct: number;
            writtenOffQty: number;
            writtenOffValue: number;
        }>;
        belowCost: Array<{
            lineNo: number;
            price: number;
            costWithGst: number;
        }>;
        short: Array<{
            inputItemId: string;
            shortBy: number;
            canMake: number | null;
            lineNo: number | null;
            allowsNegative: boolean;
        }>;
        canMake: Array<{
            lineNo: number;
            qty: number;
        }>;
    };
    problems?: ScvProblemOut[];
}
export interface ScvStoredHeader {
    scvId: string;
    slno: bigint | number | null;
    refno: string;
    status: ScvStatus;
    versionNo: number;
    docDatetime: Date | null;
    postedOn: Date | null;
    cancelledOn: Date | null;
    cancelReason: string | null;
    outSvhId: string | null;
    inSvhId: string | null;
    accountsVoucherId: string | null;
    packedByName: string | null;
    deviceCode: string | null;
}
export declare function istIso(at: Date | null | undefined): string | null;
export declare function presentProblems(problems: readonly ScvProblem[]): ScvProblemOut[];
export declare function presentWork(work: Work, stored: ScvStoredHeader | null, opts?: {
    problems?: boolean;
}): ScvDocument;
