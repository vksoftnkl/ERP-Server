import { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QueryResult, QueryResultRow } from 'pg';
export declare class AiPoolError extends Error {
    readonly kind: 'NOT_CONFIGURED' | 'BUSY' | 'CONNECT';
    constructor(kind: 'NOT_CONFIGURED' | 'BUSY' | 'CONNECT', message: string, opts?: {
        cause?: unknown;
    });
}
export declare class PgService implements OnModuleDestroy {
    private readonly logger;
    private readonly pool;
    private readonly readOnlyPool;
    private readonly aiPool;
    constructor(configService: ConfigService);
    query<T extends QueryResultRow = QueryResultRow>(text: string, params?: readonly unknown[]): Promise<QueryResult<T>>;
    queryReadOnly<T extends QueryResultRow = QueryResultRow>(text: string, params?: readonly unknown[]): Promise<QueryResult<T>>;
    queryReadOnlyTx<T extends QueryResultRow = QueryResultRow>(text: string, params: readonly unknown[] | undefined, timeoutMs: number): Promise<QueryResult<T>>;
    hasAiPool(): boolean;
    queryAi<T extends QueryResultRow = QueryResultRow>(text: string, params?: readonly unknown[]): Promise<QueryResult<T>>;
    queryAiTxCapped<T extends QueryResultRow = QueryResultRow>(text: string, params: readonly unknown[] | undefined, opts: {
        timeoutMs: number;
        maxRows: number;
        workMemKb: number;
    }): Promise<{
        rows: T[];
        fields: QueryResult<T>['fields'];
        truncated: boolean;
    }>;
    private connectAi;
    onModuleDestroy(): Promise<void>;
}
