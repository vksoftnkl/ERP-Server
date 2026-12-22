import { type ChangedSinceMode, type GroupByChoice, type NoPriceChoice, type PaperChoice, type ShowChoice, type UnitsChoice } from '../types/price-list.types';
export declare const NullableDay: (name: string) => <TFunction extends Function, Y>(target: TFunction | object, propertyKey?: string | symbol, descriptor?: TypedPropertyDescriptor<Y>) => void;
export declare class PriceListOptionsDto {
    companyId: string;
    branchId: string;
}
export declare class PriceListChangedSinceDto {
    mode: ChangedSinceMode;
    date?: string | null;
}
export declare class PriceListColumnsDto {
    mrp?: boolean;
    gst?: boolean;
    offers?: boolean;
    costMin?: boolean;
}
export declare class PriceListPrintChoicesDto {
    qtyOffers?: boolean;
    schemes?: boolean;
    itemCode?: boolean;
    newPagePerGroup?: boolean;
    tamil?: boolean | null;
}
export declare class PriceListRunDto {
    companyId: string;
    branchId: string;
    asOn?: string | null;
    customerId?: string | null;
    units?: UnitsChoice;
    paper?: PaperChoice;
    stock?: boolean;
    groupIds?: string[];
    brandIds?: string[];
    categoryIds?: string[];
    groupBy?: GroupByChoice;
    priceListOnly?: boolean;
    godownId?: string | null;
    withGst?: boolean;
    noPrice?: NoPriceChoice;
    changedSince?: PriceListChangedSinceDto;
    onlyChanged?: boolean;
    columns?: PriceListColumnsDto;
    paperLevelIds?: number[] | null;
    compactLevelId?: number | null;
    print?: PriceListPrintChoicesDto;
    greeting?: string | null;
    message?: string | null;
    validUntil?: string | null;
    templateId?: string | null;
    limit?: number;
}
export declare class PriceListRowsDto {
    runId: string;
    page?: number;
    limit?: number;
    show?: ShowChoice;
    find?: string;
}
export declare class PriceListItemDto {
    runId: string;
    itemId: string;
}
export declare class PriceListExportDto {
    runId: string;
}
