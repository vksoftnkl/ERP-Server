import { Prisma } from '@prisma/client';
import type { ImportColumnSpec } from "../../../common/master-import/import-columns";
import { type CellResult } from "../../../common/master-import/import-cells";
import type { ImportCheckRow, ImportSheetRow, RawCell } from "../../../common/master-import/import-types";
import { type HsnCheckMode } from '../items-master/item-hsn-check.service';
import { type ItemImportDefaults } from './item-import.defaults';
import { type ItemImportHolders, type ItemImportMasters, type TaxEntry } from './item-import.lookups';
import { type BelowCostAction, type PriceTax } from './item-import.prices';
import type { ItemImportPriceLevel } from './types/item-import-api.types';
export interface ItemRowContext {
    companyId: string;
    branchId: string;
    specs: readonly ImportColumnSpec[];
    cellIndex: ReadonlyMap<string, number>;
    masters: ItemImportMasters;
    defaults: ItemImportDefaults;
    holders: ItemImportHolders;
    levels: readonly ItemImportPriceLevel[];
    skipMrp: boolean;
    belowCost: BelowCostAction;
    hsn: {
        mode: HsnCheckMode;
        minDigits: number;
        inList: ReadonlySet<string>;
    };
}
export interface ItemRowMemory {
    names: Map<string, number>;
    barcodes: Map<string, number>;
    codes: Map<string, number>;
    skus: Map<string, number>;
}
export declare function newRowMemory(): ItemRowMemory;
export interface ItemRowOutcome extends ImportCheckRow {
    tips: Record<string, string>;
    dto: Record<string, unknown> | null;
    looksSame: boolean;
    hsnWarning: boolean;
}
export declare function readNumber(raw: RawCell, places: number): CellResult<Prisma.Decimal>;
export declare function barcodesOf(raw: RawCell): string[];
export declare function holderInputsOf(rows: readonly ImportSheetRow[], cellIndex: ReadonlyMap<string, number>): {
    names: string[];
    codes: string[];
    skus: string[];
    barcodes: string[];
};
export declare function hsnCandidatesOf(rows: readonly ImportSheetRow[], cellIndex: ReadonlyMap<string, number>, masters: ItemImportMasters, defaults: ItemImportDefaults): string[];
export declare function priceTaxOf(tax: TaxEntry): PriceTax;
export declare function tipText(code: string, params: Record<string, string>, side?: 'with' | 'without'): string;
export declare function sourceShown(exact: Prisma.Decimal, fromHolds: Prisma.Decimal, toHolds: Prisma.Decimal, worked: Prisma.Decimal): string;
export declare function checkItemRow(row: ImportSheetRow, ctx: ItemRowContext, memory: ItemRowMemory): ItemRowOutcome;
export declare function applyDtoRefusal(outcome: ItemRowOutcome, details: readonly {
    field?: string | null;
}[], specs: readonly ImportColumnSpec[]): void;
