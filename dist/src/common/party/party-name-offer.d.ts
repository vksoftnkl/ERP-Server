import { Prisma } from '@prisma/client';
export declare const PARTY_NAME_OFFER_TAKEN = "PARTY_NAME_OFFER_TAKEN";
export declare const PARTY_NAME_OFFER_NO_MOBILE = "PARTY_NAME_OFFER_NO_MOBILE";
export declare const PARTY_NAME_OFFER_TOO_LONG = "PARTY_NAME_OFFER_TOO_LONG";
export declare const PARTY_NAME_OFFER_SAME_AREA = "PARTY_NAME_OFFER_SAME_AREA";
export declare const PARTY_NAME_OFFER_SAME_MOBILE = "PARTY_NAME_OFFER_SAME_MOBILE";
export declare const PARTY_NAME_OFFER_NO_CITY = "PARTY_NAME_OFFER_NO_CITY";
export declare const PARTY_NAME_OFFER_SAME_CITY = "PARTY_NAME_OFFER_SAME_CITY";
export declare const PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE = "PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE";
export declare const PARTY_NAME_OFFER_IS_CUSTOMER = "PARTY_NAME_OFFER_IS_CUSTOMER";
export declare const PARTY_NAME_OFFER_SUPPLIER_VARIANT: Readonly<Record<string, string>>;
export declare const PARTY_NAME_MAX_LENGTH = 200;
export type NameHolderKind = 'CUSTOMER' | 'SUPPLIER' | 'PARTY' | 'LEDGER';
export interface NameHolder {
    id: string;
    name: string;
    kind: NameHolderKind;
    companyId: string | null;
    areaId: string | null;
    areaName: string | null;
    phone: string | null;
    createdOn: Date | null;
    isSupplier?: boolean;
    supplierCity?: string | null;
    supplierPhone?: string | null;
    supplierCreatedOn?: Date | null;
}
export interface NameOfferHolder {
    id: string;
    name: string;
    kind: NameHolderKind;
    areaName?: string | null;
    city?: string | null;
    mobile?: string | null;
}
export type NameSuggestionKind = 'AREA' | 'MOBILE' | 'CITY';
export type NameSuggestionReason = typeof PARTY_NAME_OFFER_TAKEN | typeof PARTY_NAME_OFFER_NO_MOBILE | typeof PARTY_NAME_OFFER_NO_CITY | typeof PARTY_NAME_OFFER_TOO_LONG;
export interface NameSuggestion {
    kind: NameSuggestionKind;
    name: string | null;
    free: boolean;
    usable: boolean;
    reason: NameSuggestionReason | null;
    reasonText: string | null;
}
export interface NameLooksSame {
    by: 'AREA' | 'MOBILE' | 'CITY' | 'CUSTOMER';
    value: string;
    code: typeof PARTY_NAME_OFFER_SAME_AREA | typeof PARTY_NAME_OFFER_SAME_MOBILE | typeof PARTY_NAME_OFFER_SAME_CITY | typeof PARTY_NAME_OFFER_SAME_SUPPLIER_MOBILE | typeof PARTY_NAME_OFFER_IS_CUSTOMER;
    text: string;
}
export interface NameOffer {
    holder: NameOfferHolder | null;
    suggestions: NameSuggestion[];
    looksSame: NameLooksSame[];
    offer: 'yes' | 'no';
}
export interface NameExistsParams {
    holderWord: string;
    holder: string;
}
type NameClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare function nameKey(name: string | null | undefined): string;
export declare function lastTenDigits(raw: string | null | undefined): string | null;
export declare function nameWithArea(name: string, areaName: string | null | undefined): string | null;
export declare function nameWithCity(name: string, city: string | null | undefined): string | null;
export declare function nameWithMobile(name: string, mobile: string | null | undefined): string | null;
export declare function loadNameHolders(client: NameClient, input: {
    names: readonly (string | null | undefined)[];
    companyId: string | null;
    excludeId?: string | null;
}): Promise<NameHolder[]>;
export declare function holderOf(name: string, holders: readonly NameHolder[]): NameHolder | null;
export declare function offerHolderOf(holder: NameHolder): NameOfferHolder;
export declare function nameExistsParams(holder: NameHolder | NameOfferHolder | null, name: string): NameExistsParams;
export declare function buildNameOffer(input: {
    name: string;
    areaId: string | null | undefined;
    areaName: string | null | undefined;
    mobile: string | null | undefined;
    holders: readonly NameHolder[];
}): NameOffer;
export declare function offerCandidateNames(name: string, areaName: string | null | undefined, mobile: string | null | undefined): string[];
export declare function asSupplierView(holder: NameHolder): NameHolder;
export declare function supplierHolderOf(name: string, holders: readonly NameHolder[]): NameHolder | null;
export declare function supplierOfferHolderOf(holder: NameHolder): NameOfferHolder;
export declare function buildSupplierNameOffer(input: {
    name: string;
    city: string | null | undefined;
    mobile: string | null | undefined;
    holders: readonly NameHolder[];
}): NameOffer;
export declare function supplierOfferCandidateNames(name: string, city: string | null | undefined, mobile: string | null | undefined): string[];
export declare function isLedgerNameUniqueViolation(error: unknown): boolean;
export {};
