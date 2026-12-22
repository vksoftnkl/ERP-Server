import type { RecipeCostLineKeys } from '../../../Inventory/item-recipe/types/item-recipe.types';
import type { StockErrorDetail, StockErrorResponse } from "../../../../common/utils/module-service.utils";
export type { StockErrorDetail, StockErrorResponse };
export type { PagedResult } from '../../stock-voucher/types/stock-voucher.types';
export declare const PRICE_SOURCES: readonly ["BUCKET", "MASTER"];
export type PriceSource = (typeof PRICE_SOURCES)[number];
export declare const COST_BASES: readonly ["MRP", "ITEM", "PRICE_ROW"];
export type CostBasis = (typeof COST_BASES)[number];
export declare const PRICE_SCOPES: readonly ["BRANCH", "CHAIN"];
export type PriceScope = (typeof PRICE_SCOPES)[number];
export declare const PRICE_LEVELS: readonly [1, 2, 3, 4];
export type PriceLevel = (typeof PRICE_LEVELS)[number];
export declare const LEVEL_COLUMN_SUFFIX: Readonly<Record<PriceLevel, 'a' | 'b' | 'c' | 'd'>>;
export declare const BELOW_COST_PRICE_SETTING_KEY = "inventory.below_cost_price";
export declare const SKIP_MRP_SETTING_KEY = "inventory.skip_mrp";
export declare const BELOW_COST_POLICIES: readonly ["restrict", "warning", "allow"];
export type BelowCostPolicy = (typeof BELOW_COST_POLICIES)[number];
export declare const DEFAULT_BELOW_COST_POLICY: BelowCostPolicy;
export declare const BELOW_COST_ACTIONS: readonly ["ABORT", "CONFIRM", "PROCEED"];
export type BelowCostAction = (typeof BELOW_COST_ACTIONS)[number];
export declare const PRICE_VERDICTS: readonly ["ABOVE_MRP", "BELOW_MIN", "BELOW_COST"];
export type PriceVerdict = (typeof PRICE_VERDICTS)[number];
export declare const CONFIRMABLE_VERDICTS: readonly PriceVerdict[];
export declare const HQ_USER_TYPES: readonly string[];
export declare function isHqUserType(userType: string | null | undefined): boolean;
export interface SellingPriceLevelValue {
    level: PriceLevel;
    markupPerc: number;
    priceWot: number;
    price: number;
    marginPerc: number;
}
export interface SellingPriceRow {
    lineNo: number;
    itemId: string;
    itemCode: string | null;
    barcode: string | null;
    itemName: string;
    uomId: string;
    unitName: string | null;
    stockQty: number;
    mrp: number | null;
    salePrice: number | null;
    maxPrice: number;
    priceSource: PriceSource;
    priceScope: PriceScope | null;
    bucketId: string | null;
    costRate: number;
    costWot: number;
    costBasis: CostBasis | null;
    minPrice: number;
    roundOff: number;
    taxPerc: number;
    inclTax: boolean;
    hasCess: boolean;
    levels: SellingPriceLevelValue[];
}
export declare const PRICE_LINE_KINDS: readonly ["HEADLINE", "MRP", "SOLD_AT", "NO_PRICE"];
export type PriceLineKind = (typeof PRICE_LINE_KINDS)[number];
export declare const BELOW_COST_RULES: readonly ["LINE_COST", "STOCK_COST", "BRANCHES"];
export type BelowCostRule = (typeof BELOW_COST_RULES)[number];
export interface OtherBranchesStockCost {
    low: number;
    high: number;
    lowBranch: string;
    highBranch: string;
    branches: number;
}
export interface SellingPriceLineFields {
    lineKind: PriceLineKind;
    lineCost: number | null;
    lineCostWot: number | null;
    stockCost: number | null;
    stockCostWot: number | null;
    stockCostBasis: 'MRP' | 'ITEM' | null;
    otherBranchesStockCost: OtherBranchesStockCost | null;
    profitType: string;
    companyId: string | null;
    companyName: string | null;
    branchId: string | null;
    branchName: string | null;
    unitFactor: number;
    unitSlNo: number;
    isDefaultUnit: boolean;
    itemGroupName: string | null;
    taxName: string | null;
    trackPresetName: string | null;
    trackMrp: boolean;
    trackSalePrice: boolean;
    itemCompanyId: string | null;
    itemStockQty: number;
    itemStockUnit: string | null;
}
export interface SellingPriceLineLevel extends SellingPriceLevelValue {
    storedMarkupPerc: number | null;
}
export type SellingPriceLineRow = Omit<SellingPriceRow, 'levels'> & SellingPriceLineFields & {
    levels: SellingPriceLineLevel[];
};
export type SellingPriceGridLineRow = SellingPriceLineRow & RecipeCostLineKeys;
export interface SellingPriceLinePageMeta {
    limit: number;
    offset: number;
    count: number;
    lines: number;
}
export interface SellingPriceBackResult {
    removed: number;
    removedIds: string[];
    nowPricedBy: {
        lineKind: PriceLineKind;
        branchId: string | null;
        ipmId: string;
        prices: [number, number, number, number];
    };
}
export type { ItemTaxRate } from '../../../Inventory/utils/item-tax-rate.helper';
export interface SellingPriceProblem {
    lineNo: number;
    itemId: string;
    itemCode: string | null;
    itemName: string;
    uomId: string;
    bucketId: string | null;
    level: PriceLevel | null;
    verdict: PriceVerdict;
    message: string;
    code?: string;
    rule?: BelowCostRule;
    cost?: number;
    lineCost?: number | null;
    stockCost?: number | null;
    branchId?: string | null;
    branchName?: string | null;
    params?: Record<string, string | number>;
    user?: {
        title: string;
        line: string;
        todo: string;
    };
}
export interface SellingPriceNoStockRow {
    bucketId: string;
    itemId: string;
    itemCode: string | null;
    itemName: string;
    uomId: string;
    unitName: string | null;
    mrp: number | null;
    salePrice: number | null;
}
export interface SellingPriceSavedRow {
    lineNo: number;
    bucketId: string;
    scheduled: boolean;
    effectiveFrom: string;
    effectiveTo: string;
    costRate: number;
    costWot: number;
    costBasis: CostBasis | null;
}
export interface SellingPriceSaveResult {
    saved: number;
    effectiveFrom: string;
    rows: SellingPriceSavedRow[];
    masterRowsSaved: number;
    noStock: SellingPriceNoStockRow[];
    needsConfirm: boolean;
    problems: SellingPriceProblem[];
    belowCostPolicy: BelowCostPolicy;
    fromPurchase?: {
        piId: string;
        accYear: string;
        refno: string;
    };
}
export interface SellingPriceSchedulePrevious {
    bucketId: string | null;
    priceScope: PriceScope | null;
    levels: SellingPriceLevelValue[];
}
export interface SellingPriceScheduleRow extends SellingPriceRow {
    effectiveFrom: string;
    effectiveTo: string;
    previous: SellingPriceSchedulePrevious | null;
}
export interface SellingPriceScheduleCancelResult {
    bucketId: string;
    restoredId: string | null;
    restoredTo: string | null;
}
export declare const PURCHASE_PRICE_MODES: readonly ["NONE", "COST_ONLY", "UPDATE_PRICES", "OPEN_CHANGE_SELLING"];
export type PurchasePriceMode = (typeof PURCHASE_PRICE_MODES)[number];
export declare const PURCHASE_PRICE_RESULTS: readonly ["UPDATED", "COST_ONLY", "LATER_BILL", "KEPT_NEWER", "NO_LINE", "TO_REVIEW", "NONE", "OFF"];
export type PurchasePriceResult = (typeof PURCHASE_PRICE_RESULTS)[number];
export type FromBillKind = 'BOUGHT' | 'CHAIN' | 'LATER_BILL' | 'NO_PRICE';
export type FromBillLevelSource = 'BILL' | 'RULE' | 'KEPT';
export interface FromBillLevel {
    level: PriceLevel;
    price: number;
    from: FromBillLevelSource;
}
export interface FromBillProposal {
    cost: number;
    costWot: number;
    levels: FromBillLevel[];
    minPrice: number | null;
    maxPrice: number | null;
}
export interface FromBillChain {
    uomId: string;
    unitName: string | null;
    factor: number;
    way: 'SMALLER' | 'BIGGER';
}
export interface FromBillLaterBill {
    piId: string;
    accYear: string;
    refno: string;
    docDate: string;
    branchName: string | null;
    cost: number;
}
export interface FromBillChange {
    at: string;
    who: string | null;
    source: string;
}
export interface FromBill {
    kind: FromBillKind;
    billLines: number[];
    qty: number;
    freeQty: number;
    unitName: string | null;
    rate: number;
    landedCostWot: number;
    landedCost: number;
    landedCostTax: 'ADDED' | 'NONE' | 'IN_COST';
    chainFrom: FromBillChain | null;
    laterBill: FromBillLaterBill | null;
    proposed: FromBillProposal | null;
    sameAsNow: boolean;
    changedSince: FromBillChange | null;
    words: string;
    profitType: string | null;
    roundOff: number | null;
}
export type PurchaseViewRow = SellingPriceLineRow & {
    fromBill: FromBill;
};
export interface PurchaseViewBill {
    piId: string;
    accYear: string;
    refno: string;
    docDate: string;
    supplierInvNo: string | null;
    supplierName: string | null;
    branchId: string;
    branchName: string | null;
    postedOn: string | null;
    postedBy: string | null;
    afterPurchase: PurchasePriceMode;
    reviewedOn: string | null;
    reviewedBy: string | null;
}
export interface PurchaseViewMeta {
    items: number;
    lines: number;
    bought: number;
    chain: number;
    laterBill: number;
    noPrice: number;
    toChange: number;
    latestLines: number;
}
export interface PurchaseViewResult {
    bill: PurchaseViewBill;
    items: PurchaseViewRow[];
    meta: PurchaseViewMeta;
}
export interface AfterPurchaseState {
    mode: PurchasePriceMode;
    results: Record<PurchasePriceResult, number>;
    toReview: number;
    latestLines: number;
    canOpen: boolean;
    reviewedOn: string | null;
    reviewedBy: string | null;
    pricesPending: boolean;
    moved: {
        rows: number;
        chain: number;
        created: number;
        scheduled: number;
    };
    laterBill: {
        piId: string;
        refno: string;
        docDate: string;
    } | null;
}
export interface PurchaseOldPriceEntry {
    ipmId: string;
    kind: 'BOUGHT' | 'CHAIN';
    action: 'UPDATE' | 'CREATE';
    before: {
        cost: string;
        costWot: string;
        prices: [string, string, string, string];
        pricesWot: [string, string, string, string];
        markups: [string, string, string, string];
        min: string;
        max: string;
        profitType: string;
        roundOff: string;
    } | null;
    afterToken: string;
    scheduledFrom?: string;
    itemName: string;
    unitName: string | null;
}
