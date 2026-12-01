import { type ModuleErrorDetail } from "../../../common/utils/module-shared.utils";
export interface StickerErrorDetail extends ModuleErrorDetail {
    rule?: string;
    line?: number;
    params?: Record<string, string | number>;
    meta?: Record<string, unknown>;
}
export interface StickerRefusalExtra {
    rule?: string;
    line?: number;
    params?: Record<string, string | number>;
    meta?: Record<string, unknown>;
}
export declare function stickerStatusOf(code: string): 403 | 404 | 409 | 422;
export declare class StickerRefusal {
    readonly code: string;
    readonly message: string;
    readonly field: string;
    readonly extra: StickerRefusalExtra;
    constructor(code: string, message: string, field: string, extra?: StickerRefusalExtra);
    toProblem(): {
        code: string;
        message: string;
    };
}
export declare function refuseSticker(code: string, message: string, field: string, extra?: StickerRefusalExtra): never;
export declare function throwRefusal(refusal: StickerRefusal, extra?: StickerRefusalExtra): never;
