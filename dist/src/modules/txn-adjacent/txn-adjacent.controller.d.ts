import { TxnAdjacentQueryDto } from './dto/txn-adjacent-query.dto';
import { TxnFindQueryDto } from './dto/txn-find.dto';
import { TxnAdjacentService, type TxnAdjacentPayload, type TxnFindPayload } from './txn-adjacent.service';
export declare class TxnAdjacentController {
    private readonly service;
    constructor(service: TxnAdjacentService);
    adjacent(q: TxnAdjacentQueryDto): Promise<{
        success: true;
        message: string;
        data: TxnAdjacentPayload;
    }>;
    find(q: TxnFindQueryDto): Promise<{
        success: true;
        message: string;
        data: TxnFindPayload;
    }>;
}
