import * as ExcelJS from 'exceljs';
import type { ImportFileType, ImportSheet, ImportUpload, RawCell } from './import-types';
export declare const IMPORT_MAX_BYTES: number;
export declare const IMPORT_MULTER_MAX_BYTES: number;
export declare const IMPORT_MAX_UNZIPPED_BYTES: number;
export declare const IMPORT_MAX_ROWS = 2000;
export interface ImportReadOptions {
    codePrefix: string;
    sheet?: string | null;
    defaultSheet: string;
    maxRows?: number;
    isDataSheet?: (headers: readonly string[]) => boolean;
    headerRows?: 1 | 2;
}
export declare function headerRowOf(options: Pick<ImportReadOptions, 'headerRows' | 'isDataSheet'>, row2: () => readonly string[]): 1 | 2;
export declare function fileHashOf(buffer: Buffer): string;
export declare function sniffFileType(buffer: Buffer, fileName: string | null | undefined): ImportFileType | 'OLE' | null;
export interface ZipEntry {
    method: number;
    compressedSize: number;
    declaredSize: number;
    localOffset: number;
}
export declare function zipEntries(buffer: Buffer): ZipEntry[] | null;
export declare function zipUnpackedSize(buffer: Buffer): number | null;
export declare function zipInflatesWithin(buffer: Buffer, budget: number): boolean;
export declare function assertUpload(upload: ImportUpload | undefined, codePrefix: string): Buffer;
export declare function rawOfExcelValue(value: ExcelJS.CellValue): RawCell;
export declare function readImportFile(upload: ImportUpload | undefined, options: ImportReadOptions): Promise<{
    sheet: ImportSheet;
    buffer: Buffer;
    fileName: string;
    fileHash: string;
}>;
