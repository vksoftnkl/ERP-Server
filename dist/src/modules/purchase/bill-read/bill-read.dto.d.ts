import { type ValidationArguments, type ValidatorConstraintInterface } from 'class-validator';
import { type BrLayout, type BrPage } from './bill-read.types';
export declare const BR_LIMITS: {
    readonly pages: 20;
    readonly wordsPerPage: 6000;
    readonly wordsInAll: 30000;
    readonly wordLength: 200;
    readonly qrPerPage: 10;
    readonly qrLength: 4096;
    readonly pageSize: 100000;
    readonly layoutColumns: 40;
    readonly layoutHeadWords: 60;
    readonly labelLength: 60;
};
export declare function pagesProblem(pages: unknown): string | null;
export declare function layoutProblem(layout: unknown): string | null;
export declare class BillReadPagesRule implements ValidatorConstraintInterface {
    validate(value: unknown): boolean;
    defaultMessage(args: ValidationArguments): string;
}
export declare class BillReadLayoutRule implements ValidatorConstraintInterface {
    validate(value: unknown): boolean;
    defaultMessage(args: ValidationArguments): string;
}
export declare class ParseBillDto {
    companyId: string;
    branchId: string;
    accYear: string;
    supplierId?: string;
    layout?: BrLayout;
    fileSha256?: string;
    pages: BrPage[];
}
