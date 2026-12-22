export interface ServerErrorReport {
    exception: unknown;
    request: unknown;
    statusCode: number;
    code: string | null;
}
export interface ServerErrorSink {
    record(report: ServerErrorReport): void;
}
export declare function setServerErrorSink(next: ServerErrorSink | null): void;
export declare function reportServerError(report: ServerErrorReport): void;
export declare function houseErrorCodeOf(body: unknown): string | null;
