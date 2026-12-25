import { Prisma } from '@prisma/client';
import type { StockPostingService } from "../../stocks/posting/stock-posting.service";
import type { PurIssue } from '../invoice/purchase-invoice-checks';
import { type CountResult } from '../invoice/purchase-invoice-count';
import { type Tx } from './purchase-doc.helpers';
export declare function kgPerBirdCheck(tx: Pick<Tx, '$queryRaw'>, companyId: string, branchId: string, needed: boolean): Promise<'WARN' | 'REFUSE'>;
export declare function countNotes(r: CountResult, index: number, lineNo: number, itemName: string, sentField?: string): PurIssue[];
export interface DeadBirdDoc {
    docType: 'PURCHASE_BILL' | 'GRN';
    docId: string;
    refno: string;
    revision: number;
    usrRefno: string | null;
    docDate: Date;
    companyId: string;
    branchId: string;
    accYear: string;
    deviceId: string;
    sessionId: string | null;
    godownId: string;
    supplierId: string | null;
    label: string;
}
export interface DeadBirdRow {
    itemId: string;
    uomId: string;
    baseUomId: string;
    factor: Prisma.Decimal;
    godownId: string;
    lotId: string | null;
    batchNo: string | null;
    mfgDate: Date | null;
    expiryDate: Date | null;
    mrp: Prisma.Decimal | null;
    salePrice: Prisma.Decimal | null;
    serialNo: string | null;
    qty: Prisma.Decimal;
    costRate: Prisma.Decimal;
    count: number | null;
}
export declare function writeOffDeadBirds(tx: Tx, stockPosting: StockPostingService, doc: DeadBirdDoc, rows: DeadBirdRow[], actor: string, postedOn: Date): Promise<void>;
