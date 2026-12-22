import { Prisma } from '@prisma/client';
interface ItemSource {
    table: string;
    doc: string;
    year: string;
    deleted: string;
    line: string;
    item: string;
    qty: string;
    rate: string;
    amount: string;
    unit: string;
}
export declare const ITEM_SOURCES: Readonly<Record<string, ItemSource>>;
export declare const PURCHASE_SIDE_DOC_TYPES: ReadonlySet<string>;
export declare const PURCHASE_ENTRY_MENU_ID = 24;
export interface ItemLineRow {
    line_no: number;
    item_name: string | null;
    qty: Prisma.Decimal | null;
    unit: string | null;
    rate: Prisma.Decimal | null;
    amount: Prisma.Decimal | null;
}
export declare function itemLinesSql(docType: string | null, docId: string | null, accYear: string): Prisma.Sql | null;
export interface RaisedBillRow {
    abl_id: string;
    abl_acc_year: string;
    is_this_ledger: boolean;
    bill_no: string | null;
    bill_amount: Prisma.Decimal;
    pending: Prisma.Decimal;
    due_date: Date | null;
    settled_on: Date | null;
}
export declare function raisedBillsSql(voucherId: string, accYear: string, ledgerId: string): Prisma.Sql;
export interface SettledByRow {
    adj_date: Date;
    voucher_no: string | null;
    type_short: string | null;
    amt: Prisma.Decimal;
}
export declare function billSettledBySql(billId: string, billYear: string): Prisma.Sql;
export interface SettlesRow {
    bill_no: string | null;
    bill_date: Date | null;
    amt: Prisma.Decimal;
}
export declare function voucherSettlesSql(voucherId: string, accYear: string, ledgerId: string): Prisma.Sql;
export {};
