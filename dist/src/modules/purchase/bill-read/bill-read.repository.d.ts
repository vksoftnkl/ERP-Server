import { PrismaService } from "../../../database/prisma/prisma.service";
import type { BrLayout } from './bill-read.types';
export interface BrLearnedName {
    nameNorm: string;
    itemId: string;
    uomId: string | null;
}
export interface BrSavedLayout {
    id: string;
    kind: 'PDF' | 'SCAN';
    version: number;
    layout: BrLayout;
}
export declare class BillReadLearnRepository {
    private readonly prisma;
    constructor(prisma: PrismaService);
    learnedNames(companyId: string, supplierId: string, nameNorms: string[]): Promise<BrLearnedName[]>;
    activeLayout(companyId: string, supplierId: string, kind: 'PDF' | 'SCAN'): Promise<BrSavedLayout | null>;
    readBillEnabled(companyId: string): Promise<boolean | null>;
}
