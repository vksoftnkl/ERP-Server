import type { LedgerBankAccountPayload } from '../../../accountsModule/accountLedgerMasters/types/account-ledger-master-api.types';
import type { PurchaseErrorDetail, PurchaseErrorResponse } from 'src/common/types/module-api.types';
import type { SupplierErrorCode } from './supplier-error-codes';
import type { PartySyncResult } from 'src/common/party/party-sync.service';
import type {
  NameExistsParams,
  NameLooksSame,
  NameOfferHolder,
  NameSuggestion,
} from 'src/common/party/party-name-offer';

/** Notes 119: every refusal names its code — see supplier-error-codes.ts. */
export interface SupplierErrorDetail extends PurchaseErrorDetail {
  code: SupplierErrorCode;
  /**
   * Supplier Import plan rev 1 §4.5 — on PURCHASE_SUPPLIER_NAME_EXISTS only. A NEW supplier
   * gets all five keys; a rename gets `offer: "no"`, `params` and `holder` only. `offer` picks
   * the wording variant (offer=yes|no).
   */
  offer?: 'yes' | 'no';
  params?: NameExistsParams;
  /** Who holds the name (a SUPPLIER with city / mobile, a CUSTOMER with areaName / mobile); null when not read. */
  holder?: NameOfferHolder | null;
  /** CITY then MOBILE, 0–2 items (new supplier only). */
  suggestions?: NameSuggestion[];
  /** SAME_CITY / SAME_SUPPLIER_MOBILE (a supplier holder), IS_CUSTOMER (a customer holder); new supplier only. */
  looksSame?: NameLooksSame[];
}
export type SupplierErrorResponse = PurchaseErrorResponse<SupplierErrorDetail>;
export type { PurchaseSuccessResponse as SupplierSuccessResponse } from 'src/common/types/module-api.types';
export type { LedgerBankAccountPayload } from '../../../accountsModule/accountLedgerMasters/types/account-ledger-master-api.types';
export interface SupplierPayload {
  supId: string;
  supCompanyId: string | null;
  supCompanyName?: string | null;
  supBranchId: string | null;
  supBranchName?: string | null;
  supGroupId: string;
  supGroupName?: string | null;
  supPurchaseType: string;
  supName: string;
  supShort: string | null;
  supAddr1: string | null;
  supAddr2: string | null;
  supAddr3: string | null;
  supCity: string | null;
  supDistrict: string | null;
  supStateName: string;
  supCountry: string | null;
  supPincode: string | null;
  supTel: string | null;
  supPhone: string | null;
  supMailId: string | null;
  supWhatsappNo: string | null;
  supWebsiteAddress: string | null;
  supChequePreName: string | null;
  supNotes: string | null;
  supCreditDays: number;
  supCashDiscPerc: number;
  supCollectionDays: number[];
  supGstNo: string | null;
  supStateCode: string;
  supPanNo: string | null;
  supGstType: string;
  supSupCst: string | null;
  supDrugLiscenceNo: string | null;
  supDrugLicenceExpiry: string | null;
  supMsmeCategory: string | null;
  supMsmeActivity: string | null;
  supMsmeAgreement: boolean;
  supMsmeAgreedDays: number | null;
  supFssaiNo: string | null;
  supFssaiValidTo: string | null;
  supDefaultGodownId: string | null;
  supShowNotesOnEntry: boolean;
  supIsImport: boolean;
  supRegionName: string | null;
  supRegionAddr1: string | null;
  supRegionAddr2: string | null;
  supRegionAddr3: string | null;
  supRegionCity: string | null;
  supRegionDistrict: string | null;
  supRegionStateName: string | null;
  supRegionCountry: string | null;
  supBilledDate: string | null;
  supSortOrder: number | null;
  supIsActive: boolean;
  supIsDeleted: boolean;
  supSyncDate: string | null;
  supCreatedOn: string;
  supCreatedBy: string | null;
  supModifiedOn: string;
  supModifiedBy: string | null;
  ledgerBankAccount: LedgerBankAccountPayload[];
}

/** POST /suppliers/create → data: the supplier plus what the sync did (party rules D4-6). */
export interface SupplierSavePayload extends SupplierPayload {
  partySync: PartySyncResult;
}
