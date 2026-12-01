import { type TxnDocType } from '../txn-adjacent.registry';
export declare class TxnFindQueryDto {
    docType: TxnDocType;
    companyId: string;
    branchId: string;
    accYear: string;
    number: string;
}
export declare class TxnFindMatchDto {
    docId: string;
    accYear: string;
    refno: string;
    docDate: string;
    status: string;
}
export declare class TxnFindPayloadDto {
    matches: TxnFindMatchDto[];
}
export declare class TxnFindSuccessDto {
    success: true;
    message: string;
    data: TxnFindPayloadDto;
}
