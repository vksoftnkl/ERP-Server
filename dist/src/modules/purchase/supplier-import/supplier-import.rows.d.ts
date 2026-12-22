import type { ImportColumnSpec } from "../../../common/master-import/import-columns";
import type { ImportSheetRow } from "../../../common/master-import/import-types";
import { type NameHolder } from "../../../common/party/party-name-offer";
import { type SupplierImportDefaults } from './supplier-import.defaults';
import type { SupplierImportHolders, SupplierImportMasters } from './supplier-import.lookups';
import type { SupplierImportRow, SupplierNameTakenChoice } from './types/supplier-import-api.types';
export interface RowCheckContext {
    specs: readonly ImportColumnSpec[];
    byIndex: ReadonlyMap<number, ImportColumnSpec>;
    masters: SupplierImportMasters;
    defaults: SupplierImportDefaults;
    holders: SupplierImportHolders;
    nameTaken: SupplierNameTakenChoice;
}
interface NameInFile {
    rowNo: number;
    name: string;
    city: string | null;
    mobile: string | null;
}
export interface RowCheckMemory {
    names: Map<string, NameInFile>;
    gstins: Map<string, number>;
    phones: Map<string, number>;
}
export declare function newRowMemory(): RowCheckMemory;
export interface RowCheckOutcome extends SupplierImportRow {
    dto: Record<string, unknown> | null;
    looksSame: boolean;
}
export declare function checkSupplierRow(row: ImportSheetRow, ctx: RowCheckContext, memory: RowCheckMemory): RowCheckOutcome;
type RenameResult = {
    kind: 'RENAMED';
    name: string;
} | {
    kind: 'DUPLICATE';
    code: string;
    params: Record<string, string>;
} | {
    kind: 'ERROR';
    code: string;
    params: Record<string, string>;
} | {
    kind: 'CITY_IN_ERROR';
};
export declare function renameRow(input: {
    typedName: string;
    choice: 'CITY' | 'MOBILE';
    city: string | null;
    cityBad?: boolean;
    mobile: string | null;
    holders: readonly NameHolder[];
    memory: RowCheckMemory;
}): RenameResult;
export declare function buildDto(data: Record<string, unknown>, defaults: SupplierImportDefaults, gstinConfirmed: boolean): Record<string, unknown>;
export declare function bankFieldOf(field: string | null | undefined): string | null;
export declare function applyDtoRefusal(outcome: RowCheckOutcome, details: readonly {
    field?: string | null;
}[], specs: readonly ImportColumnSpec[]): void;
export declare function candidateNamesOf(rows: readonly ImportSheetRow[], byIndex: ReadonlyMap<number, ImportColumnSpec>, defaults: SupplierImportDefaults): {
    names: string[];
    gstins: string[];
    phones: string[];
};
export {};
