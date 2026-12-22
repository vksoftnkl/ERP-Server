import { PrismaService } from "../../../database/prisma/prisma.service";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { StatutoryService } from "../../../common/posting/statutory.service";
import { AppSettingValueService } from "../../settings/appSettings/app-setting-value.service";
import type { AppSettingEffectiveItem } from "../../settings/appSettings/types/app-settings-api.types";
import { ItemErrorCode } from './types/item-error-codes';
import type { SaveItemCompositeDto } from './dto/save-item-composite.dto';
export declare const HSN_CHECK_SETTING_KEY = "inventory.hsn_check";
export declare const HSN_MIN_LENGTH_SETTING_KEY = "inventory.hsn_min_length";
export declare const HSN_CHECK_MODES: readonly ["OFF", "WARN", "BLOCK"];
export type HsnCheckMode = (typeof HSN_CHECK_MODES)[number];
export declare const DEFAULT_HSN_CHECK_MODE: HsnCheckMode;
export interface HsnProblem {
    code: ItemErrorCode.HSN_NOT_IN_LIST | ItemErrorCode.HSN_TOO_SHORT;
    message: string;
}
export declare function resolveHsnCheckMode(effective: readonly AppSettingEffectiveItem[]): HsnCheckMode;
export declare function hsnProblem(code: string, inList: boolean, minDigits: number): HsnProblem | null;
export interface HsnCheckRule {
    mode: HsnCheckMode;
    minDigits: number;
}
export interface HsnCheckScope {
    companyId: string;
    branchId?: string | null;
    deviceId?: string | null;
    userId?: string | null;
}
export interface HsnCheckResult {
    mode: HsnCheckMode;
    problem: HsnProblem | null;
}
export declare class ItemHsnCheckService {
    private readonly prisma;
    private readonly requestContext;
    private readonly statutory;
    private readonly appSettingValueService;
    constructor(prisma: PrismaService, requestContext: RequestContextService, statutory: StatutoryService, appSettingValueService: AppSettingValueService);
    assertHsn(dto: SaveItemCompositeDto): Promise<void>;
    checkHsn(code: string, scope: HsnCheckScope): Promise<HsnCheckResult>;
    ruleFor(scope: HsnCheckScope): Promise<HsnCheckRule>;
    codesInList(codes: readonly string[]): Promise<Set<string>>;
    private effectiveOf;
}
