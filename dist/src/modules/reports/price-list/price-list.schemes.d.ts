import { Prisma } from '@prisma/client';
type Dec = Prisma.Decimal;
export declare const PromoCode: {
    readonly BillAmount: "BILL_AMOUNT";
    readonly BillQty: "BILL_QTY";
    readonly ItemAmount: "ITEM_AMOUNT";
    readonly ItemQty: "ITEM_QTY";
    readonly FreeItem: "FREE_ITEM";
    readonly DiscPerc: "DISC_PERC";
    readonly DiscAmt: "DISC_AMT";
    readonly FixedPrice: "FIXED_PRICE";
    readonly DiscPerItem: "DISC_PER_ITEM";
    readonly Approved: "APPROVED";
    readonly Exclusive: "EXCLUSIVE";
    readonly ScopeAll: "ALL";
    readonly ScopeList: "LIST";
    readonly BillAll: "ALL";
    readonly BillCash: "CASH";
    readonly BillCredit: "CREDIT";
    readonly Customer: "CUSTOMER";
    readonly CustomerGroup: "CUSTOMER_GROUP";
    readonly Area: "AREA";
    readonly City: "CITY";
    readonly Item: "ITEM";
    readonly ItemGroup: "ITEM_GROUP";
    readonly ItemCategory: "ITEM_CATEGORY";
    readonly ItemBrand: "ITEM_BRAND";
    readonly ItemSection: "ITEM_SECTION";
};
export interface PromoSlab {
    id: string;
    benefit: string;
    exceeds: Dec;
    upto: Dec | null;
    each: Dec;
    isRepeat: boolean;
    maxRepeats: number;
    freeItemId: string | null;
    freeItemName: string | null;
    freeUnitName: string | null;
    freeQty: Dec;
    discPerc: Dec;
    discQty: Dec;
    discAmt: Dec;
    fixedPrice: Dec | null;
    maxBenefitAmt: Dec;
}
export interface PromoItemRow {
    id: string;
    kind: string;
    scopeId: string;
    unitId: string;
    isExclude: boolean;
    discPerc: Dec;
    discQty: Dec;
    discAmt: Dec;
    minQty: Dec;
    matchPriority: number;
    scopeName: string | null;
    unitName: string | null;
}
export interface PromoPartyRow {
    id: string;
    kind: string;
    scopeId: string;
    isExclude: boolean;
    matchPriority: number;
    scopeName: string | null;
}
export interface PromoBranchRow {
    id: string;
    branchId: string;
    isExclude: boolean;
    branchName: string | null;
}
export interface PromoScheme {
    id: string;
    code: string;
    name: string;
    compId: string;
    branchId: string;
    status: string;
    applyOn: string;
    benefit: string;
    priority: number;
    stackMode: string;
    autoApply: boolean;
    calcOnAmountType: string;
    includeTax: boolean;
    billType: string;
    minBillAmount: Dec;
    minQty: Dec;
    branchScope: string;
    custScope: string;
    itemScope: string;
    priceLevelId: number;
    maxBenefitPerBill: Dec;
    couponBatchId: string;
    startDate: string | null;
    endDate: string | null;
    validFrom: string | null;
    validTo: string | null;
    validWeekdays: string;
    isActive: boolean;
    branches: PromoBranchRow[];
    parties: PromoPartyRow[];
    items: PromoItemRow[];
    slabs: PromoSlab[];
    itemIndex: Map<string, number>;
    partyIndex: Map<string, number>;
    branchIndex: Map<string, number>;
}
export interface PromoDocContext {
    compId: string;
    branchId: string;
    docDate: string | null;
    docTime: string | null;
    billType: string;
    custId: string;
    custGroupId: string;
    areaId: string;
    cityId: string;
    priceLevelId: number;
}
export interface PromoLine {
    itemId: string;
    unitId: string;
    groupId: string;
    categoryId: string;
    brandId: string;
    sectionId: string;
    netQty: Dec;
}
export declare function scopeKey(kind: string, scopeId: string): string;
export declare function buildIndexes(s: PromoScheme): PromoScheme;
export declare function isBillLevel(s: Pick<PromoScheme, 'applyOn'>): boolean;
export declare function measuresMoney(s: Pick<PromoScheme, 'applyOn'>): boolean;
export declare function weekdayAllowed(csv: string | null, date: string): boolean;
export declare function timeAllowed(s: Pick<PromoScheme, 'validFrom' | 'validTo'>, at: string | null): boolean;
export declare function schemeIsLiveOnDate(s: PromoScheme, ctx: PromoDocContext): boolean;
export declare function schemeIsLive(s: PromoScheme, ctx: PromoDocContext): boolean;
export declare function branchQualifies(s: PromoScheme, ctx: Pick<PromoDocContext, 'branchId'>): boolean;
export declare function customerQualifies(s: PromoScheme, ctx: Pick<PromoDocContext, 'custId' | 'custGroupId' | 'areaId' | 'cityId'>): boolean;
export declare function itemRowFor(s: PromoScheme, line: PromoLine): {
    row: PromoItemRow | null;
    qualifies: boolean;
};
export declare function slabFor(s: Pick<PromoScheme, 'slabs'>, measure: Dec): PromoSlab | null;
export declare const LIST_LINE_QTY: Prisma.Decimal;
export interface ListContext {
    companyId: string;
    branchId: string;
    asOn: string;
    customer: {
        id: string;
        groupId: string;
        areaId: string;
        cityId: string;
    } | null;
    listLevels: readonly number[];
}
export declare function schemeListed(s: PromoScheme, ctx: ListContext): boolean;
export declare function productInScheme(s: PromoScheme, product: Omit<PromoLine, 'unitId' | 'netQty'>, unitIds: readonly string[]): boolean;
export declare function amountText(v: Dec): string;
export declare function qtyText(v: Dec): string;
export declare function datesText(s: Pick<PromoScheme, 'startDate' | 'endDate'>): string;
export declare function offerText(s: PromoScheme): string;
export declare function conditionsText(s: PromoScheme, levelName: string | null): string;
export declare function coversText(s: PromoScheme): string;
export {};
