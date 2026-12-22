import type { HttpException } from '@nestjs/common';
import type { ImportColumnSpec } from "../../../common/master-import/import-columns";
import type { ImportProblem } from "../../../common/master-import/import-types";
import type { SaveItemCompositeDto } from '../items-master/dto/save-item-composite.dto';
import type { ItemImportHolders, TaxEntry } from './item-import.lookups';
export interface RefusedRow {
    dto: SaveItemCompositeDto;
    values: Readonly<Record<string, string>>;
}
export interface RefusalContext {
    specs: readonly ImportColumnSpec[];
    taxes: readonly TaxEntry[];
    loadHolders: (input: {
        names: string[];
        codes: string[];
        skus: string[];
        barcodes: string[];
    }) => Promise<ItemImportHolders>;
}
export declare function problemsOfRefusal(error: HttpException, row: RefusedRow, ctx: RefusalContext): Promise<ImportProblem[]>;
export declare function refusalProblems(error: HttpException, row: RefusedRow, ctx: RefusalContext, onFail?: (failure: unknown) => void): Promise<ImportProblem[]>;
