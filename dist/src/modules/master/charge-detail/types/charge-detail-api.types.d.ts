import type { ModuleApiErrorDetail, ModuleApiErrorResponse, ModuleApiSuccessResponse } from "../../../../common/types/module-api.types";
import type { ChargeApplyOn, ChargeCostAlloc, ChargeDocType, ChargeMethod, ChargeRole, ChargeType } from '../../charge-master/types/charge-enum';
export { ChargeApplyOn, ChargeCostAlloc, ChargeDocType, ChargeMethod, ChargeRole, ChargeType, } from '../../charge-master/types/charge-enum';
export { CHARGE_APPLY_ONS, CHARGE_COST_ALLOCS, CHARGE_DETAIL_VALUE_GUARDS, CHARGE_DOC_TYPES, CHARGE_METHODS, CHARGE_ROLES, CHARGE_TYPES, } from '../../charge-master/types/charge-master-api.types';
export type { ChargeDetailGuardedField, ChargeDetailGuardedValues, } from '../../charge-master/types/charge-master-api.types';
export type ChargeDetailErrorDetail = ModuleApiErrorDetail & {
    code: string;
};
export type ChargeDetailErrorResponse = ModuleApiErrorResponse<ChargeDetailErrorDetail>;
export type ChargeDetailSuccessResponse<T, TMeta = Record<string, unknown>, TStyles = unknown> = ModuleApiSuccessResponse<T, TMeta, TStyles>;
export interface ChargeDetailPayload {
    cdId: string;
    cdDocType: ChargeDocType;
    cdDocId: string;
    cdSlno: number | null;
    cdCompId: string;
    cdBranchId: string;
    cdAccYear: string;
    cdVoucherNo: string | null;
    cdChgId: string;
    cdChgName: string | null;
    cdRole: ChargeRole | null;
    cdMethod: ChargeMethod | null;
    cdType: ChargeType;
    cdApplyOn: ChargeApplyOn | null;
    cdLedgerCode: string;
    cdLedgerName: string | null;
    cdLandingCost: boolean;
    cdCostAlloc: ChargeCostAlloc | null;
    cdBeforeTax: boolean;
    cdTaxApl: boolean;
    cdSepPost: boolean;
    cdUnit: string | null;
    cdQtyVal: number | null;
    cdWeight: number | null;
    cdRate: number | null;
    cdAmount: number | null;
    cdTaxCode: string | null;
    cdHsn: string | null;
    cdTaxPerc: number | null;
    cdTaxAmt: number | null;
    cdSgstPerc: number | null;
    cdSgstAmt: number | null;
    cdCgstPerc: number | null;
    cdCgstAmt: number | null;
    cdIgstPerc: number | null;
    cdIgstAmt: number | null;
    cdCessPerc: number | null;
    cdCessAmt: number | null;
    cdNetAmt: number | null;
    cdRemarks: string | null;
    cdSrcCdId: string | null;
    cdSrcAccYear: string | null;
    cdCarryBasis: string | null;
    cdIsActive: boolean;
    cdIsDeleted: boolean;
    cdSyncDate: string | null;
    cdCreatedOn: string;
    cdCreatedBy: string | null;
    cdModifiedOn: string | null;
    cdModifiedBy: string | null;
}
export interface ChargeDetailDeleteResult {
    cdId: string;
    deleted: true;
}
export interface ChargeDocumentScope {
    cdDocType: ChargeDocType;
    cdDocId: string;
    cdCompId: string;
    cdBranchId: string;
    cdAccYear: string;
    cdVoucherNo: bigint | null;
}
export interface ChargeDocumentAudit {
    tableName: string;
    screenName: string;
    entityName: string;
}
