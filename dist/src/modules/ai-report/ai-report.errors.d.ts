import { HttpException } from '@nestjs/common';
import { type ModuleErrorDetail } from "../../common/utils/module-shared.utils";
import type { AiCost } from './ai-cost';
export declare const AIR_ERR: {
    readonly OFF: "AIR_OFF";
    readonly NOT_SET_UP: "AIR_NOT_SET_UP";
    readonly KEY_INVALID: "AIR_KEY_INVALID";
    readonly ACCOUNT_LIMIT: "AIR_ACCOUNT_LIMIT";
    readonly OFFLINE: "AIR_OFFLINE";
    readonly AI_BUSY: "AIR_AI_BUSY";
    readonly DAILY_LIMIT: "AIR_DAILY_LIMIT";
    readonly ASK_RUNNING: "AIR_ASK_RUNNING";
    readonly QUESTION_EMPTY: "AIR_QUESTION_EMPTY";
    readonly QUESTION_TOO_LONG: "AIR_QUESTION_TOO_LONG";
    readonly ASK_NOT_FOUND: "AIR_ASK_NOT_FOUND";
    readonly FOLLOWUP_NOT_FOUND: "AIR_FOLLOWUP_NOT_FOUND";
    readonly STOPPED: "AIR_STOPPED";
    readonly AI_DECLINED: "AIR_AI_DECLINED";
    readonly AI_ANSWER_BAD: "AIR_AI_ANSWER_BAD";
    readonly QUERY_REFUSED: "AIR_QUERY_REFUSED";
    readonly QUERY_FAILED: "AIR_QUERY_FAILED";
    readonly QUERY_TOO_SLOW: "AIR_QUERY_TOO_SLOW";
    readonly NOT_AN_ANSWER: "AIR_NOT_AN_ANSWER";
    readonly REPORT_NOT_FOUND: "AIR_REPORT_NOT_FOUND";
    readonly REPORT_NAME_EMPTY: "AIR_REPORT_NAME_EMPTY";
    readonly REPORT_NAME_TOO_LONG: "AIR_REPORT_NAME_TOO_LONG";
    readonly REPORT_NAME_TAKEN: "AIR_REPORT_NAME_TAKEN";
    readonly REPORT_NEEDS_UPDATE: "AIR_REPORT_NEEDS_UPDATE";
};
export type AirCode = (typeof AIR_ERR)[keyof typeof AIR_ERR];
export declare const AIR_HTTP_STATUS: Readonly<Record<AirCode, number>>;
export interface AirErrorDetail extends ModuleErrorDetail {
    params?: Record<string, string>;
}
export interface AiSpend {
    cost: AiCost;
    servedBy: string;
    aiMs: number;
}
export declare class AiReportError extends Error {
    readonly code: AirCode;
    readonly field: string;
    readonly params: Record<string, string> | undefined;
    readonly spend: AiSpend | undefined;
    readonly extra: Record<string, string> | undefined;
    readonly data: Record<string, unknown> | undefined;
    readonly bugReport: string | undefined;
    constructor(code: AirCode, message: string, opts?: {
        field?: string;
        params?: Record<string, string>;
        cause?: unknown;
        spend?: AiSpend;
        extra?: Record<string, string>;
        data?: Record<string, unknown>;
        bugReport?: string;
    });
    get httpStatus(): number;
}
export declare function isAiReportError(e: unknown): e is AiReportError;
export declare function toAirHttpException(err: AiReportError): HttpException;
export declare function isAirCode(code: unknown): code is AirCode;
export type AirSetupReason = 'SERVER_ROLE' | 'DB_LOGIN' | 'AI_KEY' | 'AI_REQUEST';
export type AirBusyReason = 'DB' | 'COMPANY';
export declare function publicAirError(err: AiReportError, data?: Record<string, unknown>): AiReportError;
export declare const AIR_OUTSIDE_FAILURES: ReadonlySet<AirCode>;
export declare function isAirOutsideFailure(code: unknown): boolean;
