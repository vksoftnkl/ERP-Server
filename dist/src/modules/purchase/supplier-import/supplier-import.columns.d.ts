import { type ImportColumnSpec } from "../../../common/master-import/import-columns";
import type { ImportColumnKind } from "../../../common/master-import/import-types";
import type { ImportFormField } from "../../../common/master-import/import-visibility";
import type { SupplierImportColumn } from './types/supplier-import-api.types';
interface BaseColumn {
    key: string;
    header: string;
    kind: ImportColumnKind;
    maxLength?: number;
    exactLength?: number;
    always?: boolean;
    required?: boolean;
    formField?: string;
    ownHeader?: boolean;
}
export declare const BANK_KEYS: {
    readonly bankName: "lbaBankName";
    readonly accountNo: "lbaAccountNo";
    readonly ifsc: "lbaIfscCode";
    readonly holder: "lbaAccountHolder";
    readonly branch: "lbaBranchName";
    readonly upi: "lbaUpiId";
};
export declare const SUPPLIER_BASE_COLUMNS: readonly BaseColumn[];
export declare const SUPPLIER_REGIONAL_COLUMNS: readonly BaseColumn[];
export declare const SUPPLIER_BANK_COLUMN_KEYS: readonly string[];
export declare function isBankKey(key: string): boolean;
export declare function isRegionalKey(key: string): boolean;
export declare const SUPPLIER_GRID_LEAD: string[];
export declare function supplierColumns(formFields: readonly ImportFormField[]): ImportColumnSpec[];
export declare function gridColumns(specs: readonly ImportColumnSpec[], inFile: ReadonlySet<string>): SupplierImportColumn[];
export {};
