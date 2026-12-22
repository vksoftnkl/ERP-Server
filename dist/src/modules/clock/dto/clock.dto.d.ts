export declare class ClockResetDto {
    reason?: string | null;
}
export declare class ClockTimeDto {
    serverTime: string;
    epochMs: number;
}
export declare class ClockTimeSuccessDto {
    success: true;
    message: string;
    data: ClockTimeDto;
}
export declare class ClockResetResultDto {
    markBefore: string | null;
    markAfter: string | null;
    serverTime: string;
}
export declare class ClockResetSuccessDto {
    success: true;
    message: string;
    data: ClockResetResultDto;
}
