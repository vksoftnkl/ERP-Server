import { type ValidationArguments, type ValidatorConstraintInterface } from 'class-validator';
import type { PrismaService } from "../../../database/prisma/prisma.service";
export declare const billLayoutId: (companyId: string, supplierId: string, kind: "PDF" | "SCAN") => string;
export declare const supplierItemNameId: (companyId: string, supplierId: string, nameNorm: string) => string;
export declare const BR_POST_LIMITS: {
    readonly names: 1000;
    readonly corrections: 2000;
    readonly nameLength: 300;
    readonly correctionText: 300;
    readonly correctionsBytes: 262144;
};
export declare function correctionsProblem(v: unknown): string | null;
export declare class BillReadCorrectionsRule implements ValidatorConstraintInterface {
    validate(v: unknown): boolean;
    defaultMessage(a: ValidationArguments): string;
}
export declare class BillReadNameDto {
    lineNo: number;
    namePrinted: string;
}
export declare class BillReadPostDto {
    fileSha256?: string | null;
    source: 'PDF_TEXT' | 'OCR' | 'MIXED';
    pages: number;
    layoutId?: string | null;
    fieldsFilled: number;
    corrections?: {
        lineNo?: number | null;
        cell: string;
        from?: string | number | null;
        to?: string | number | null;
    }[];
    names?: BillReadNameDto[];
}
export interface BillReadPostedBill {
    piId: string;
    accYear: string;
}
export interface BillReadRecordResult {
    learned: number;
    logged: boolean;
}
type Db = Pick<PrismaService, '$queryRaw' | '$executeRaw'>;
export declare function namesToLearn(names: {
    lineNo: number;
    namePrinted: string;
}[], lines: Map<number, {
    itemId: string;
    uomId: string | null;
}>): {
    nameNorm: string;
    namePrinted: string;
    itemId: string;
    uomId: string | null;
}[];
export declare function recordBillRead(db: Db, bill: BillReadPostedBill, billRead: BillReadPostDto, userId: string): Promise<BillReadRecordResult>;
export declare function recordBillReadLater(db: Db, bill: BillReadPostedBill, billRead: BillReadPostDto, userId: string): void;
export {};
