import { Prisma } from '@prisma/client';
type Num = Prisma.Decimal | number;
export interface ScopedRowShape<T> {
    companyId: (row: T) => string | null;
    branchId: (row: T) => string | null;
    band?: {
        from: (row: T) => Num;
        to: (row: T) => Num;
    };
}
export declare function pickScopedRow<T>(rows: readonly T[], companyId: string, branchId: string, shape: ScopedRowShape<T>): T | null;
export {};
