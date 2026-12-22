import { regionalHeader, type ImportColumnSpec } from "../../../common/master-import/import-columns";
import type { ImportColumnKind } from "../../../common/master-import/import-types";
import type { ImportFormField } from "../../../common/master-import/import-visibility";
import type { CustomerImportColumn } from './types/customer-import-api.types';
interface BaseColumn {
    key: string;
    header: string;
    kind: ImportColumnKind;
    maxLength?: number;
    exactLength?: number;
    always?: boolean;
    required?: boolean;
}
export declare const CUSTOMER_BASE_COLUMNS: readonly BaseColumn[];
export declare const CUSTOMER_REGIONAL_COLUMNS: readonly BaseColumn[];
export declare function isRegionalKey(key: string): boolean;
export declare const LOYALTY_POINTS_KEY = "loyaltyPoints";
export declare const LOYALTY_EXPIRY_KEY = "loyaltyExpiresOn";
export declare const LOYALTY_CARD_KEY = "loyaltyCardNo";
export declare const LOYALTY_CARD_MAX = 30;
export declare const CUSTOMER_LOYALTY_COLUMNS: readonly ImportColumnSpec[];
export declare function isLoyaltyKey(key: string): boolean;
export declare const CUSTOMER_GRID_LEAD: string[];
export type CustomerFormField = ImportFormField;
export declare function customerColumns(formFields: readonly CustomerFormField[]): ImportColumnSpec[];
export { regionalHeader };
export declare function gridColumns(specs: readonly ImportColumnSpec[], inFile: ReadonlySet<string>): CustomerImportColumn[];
