import type { ImportColumnSpec } from "../../../common/master-import/import-columns";
import { gstinHoldersText } from "../../../common/master-import/import-lookups";
import { addedOnText, wordedProblem } from "../../../common/master-import/import-problems";
import type { ImportSheetRow } from "../../../common/master-import/import-types";
import { type NameHolder } from "../../../common/party/party-name-offer";
import type { LoyaltyScheme } from '../posting/types/loyalty.types';
import { type CustomerImportDefaults } from './customer-import.defaults';
import type { CustomerImportHolders, CustomerImportMasters } from './customer-import.lookups';
import type { CustomerImportRow, NameTakenChoice } from './types/customer-import-api.types';
export interface RowCheckContext {
    specs: readonly ImportColumnSpec[];
    byIndex: ReadonlyMap<number, ImportColumnSpec>;
    masters: CustomerImportMasters;
    defaults: CustomerImportDefaults;
    holders: CustomerImportHolders;
    nameTaken: NameTakenChoice;
    loyalty: RowLoyaltyContext;
}
export interface RowLoyaltyContext {
    day: string;
    schemes: ReadonlyMap<string, LoyaltyScheme | null>;
    cardHolders: ReadonlyMap<string, string>;
    cardRows: ReadonlyMap<string, readonly number[]>;
}
export declare function noLoyalty(day: string): RowLoyaltyContext;
interface NameInFile {
    rowNo: number;
    name: string;
    areaId: string | null;
    mobile: string | null;
}
export interface RowCheckMemory {
    names: Map<string, NameInFile>;
    gstins: Map<string, number>;
    mobiles: Map<string, number>;
}
export declare function newRowMemory(): RowCheckMemory;
export interface RowCheckOutcome extends CustomerImportRow {
    dto: Record<string, unknown> | null;
    loyaltyExpiryTyped: string | null;
    looksSame: boolean;
}
export { addedOnText, gstinHoldersText, wordedProblem };
export declare function loyaltyInFile(rows: readonly ImportSheetRow[], byIndex: ReadonlyMap<number, ImportColumnSpec>): {
    cardRows: Map<string, number[]>;
    wanted: boolean;
};
export declare function checkCustomerRow(row: ImportSheetRow, ctx: RowCheckContext, memory: RowCheckMemory): RowCheckOutcome;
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
    kind: 'NO_AREA';
};
export declare function renameRow(input: {
    typedName: string;
    choice: 'AREA' | 'MOBILE';
    areaName: string | null;
    mobile: string | null;
    holders: readonly NameHolder[];
    memory: RowCheckMemory;
}): RenameResult;
export declare function buildDto(data: Record<string, unknown>, defaults: CustomerImportDefaults, gstinConfirmed: boolean): Record<string, unknown>;
export declare function applyDtoRefusal(outcome: RowCheckOutcome, details: readonly {
    field?: string | null;
}[], specs: readonly ImportColumnSpec[]): void;
export declare function candidateNamesOf(rows: readonly ImportSheetRow[], byIndex: ReadonlyMap<number, ImportColumnSpec>, masters: CustomerImportMasters, defaults: CustomerImportDefaults): {
    names: string[];
    gstins: string[];
    mobiles: string[];
};
