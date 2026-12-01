import { Prisma } from '@prisma/client';
export interface LabelShop {
    companyName: string | null;
    legalName: string | null;
    companyFssai: string | null;
    carePhone: string | null;
    careEmail: string | null;
    branchName: string | null;
    branchShort: string | null;
    branchAddress: string | null;
    branchFssai: string | null;
}
export interface LabelRowInput {
    itemName: string | null;
    itemNameTa: string | null;
    itemCode: string | null;
    brand: string | null;
    groupName: string | null;
    size: string | null;
    colour: string | null;
    model: string | null;
    unitName: string | null;
    barcode: string | null;
    mrp: Prisma.Decimal | null;
    price: Prisma.Decimal | null;
    priceLevel: string | null;
    costCode: string | null;
    priceCode: string | null;
    batchNo: string | null;
    mfgDate: string | null;
    expiryDate: string | null;
    supplierCode?: string | null;
}
export interface LabelRowDoc {
    docNo: string | null;
    docDate: string | null;
    supplierCode?: string | null;
}
export declare function labelRow(line: LabelRowInput, shop: LabelShop, job: {
    jobNo: string | null;
    printedOn: Date | null;
}, doc?: LabelRowDoc | null): Record<string, unknown>;
