import type {
  ModuleApiErrorDetail,
  ModuleApiErrorResponse,
  ModuleApiSuccessResponse,
} from 'src/common/types/module-api.types';
import type { CustomerErrorCode } from './customer-error-codes';
import type { PartySyncResult } from 'src/common/party/party-sync.service';
import type {
  NameExistsParams,
  NameLooksSame,
  NameOfferHolder,
  NameSuggestion,
} from 'src/common/party/party-name-offer';

/** Notes 119: every refusal names its code — see customer-error-codes.ts. */
export interface CustomerErrorDetail extends ModuleApiErrorDetail {
  code: CustomerErrorCode;
  /**
   * Customer Import plan rev 2 / 3 §4.5 — on CUSTOMER_NAME_EXISTS only. A NEW customer gets
   * all five keys; a rename (and the shared-supplier name check) gets `offer: "no"`,
   * `params` and `holder` only. `offer` picks the wording variant (offer=yes|no).
   */
  offer?: 'yes' | 'no';
  params?: NameExistsParams;
  /** Who holds the name; null when it could not be read. */
  holder?: NameOfferHolder | null;
  /** AREA then MOBILE, 0–2 items (new customer only). */
  suggestions?: NameSuggestion[];
  /** "Looks like the same customer" warnings, CUSTOMER holder only (new customer only). */
  looksSame?: NameLooksSame[];
}
export type CustomerErrorResponse = ModuleApiErrorResponse<CustomerErrorDetail>;
export type CustomerSuccessResponse<
  T,
  TMeta = Record<string, unknown>,
  TStyles = unknown,
> = ModuleApiSuccessResponse<T, TMeta, TStyles>;

export interface CustomerPayload {
  cusId: string;
  cusTitle: string | null;
  cusShort: string | null;
  cusCode: string | null;
  cusName: string | null;
  cusAddr1: string | null;
  cusAddr2: string | null;
  cusAddr3: string | null;
  cusCity: string | null;
  cusDistrict: string | null;
  cusStateName: string;
  cusCountry: string | null;
  cusStateCode: string;
  cusLandmark: string | null;
  cusPin: string | null;
  cusTel: string | null;
  cusPhone1: string | null;
  cusPhone2: string | null;
  cusWhatsappNo: string | null;
  cusEmail: string | null;
  cusAadharNo: string | null;
  cusContactPerson: string | null;
  cusDistanceKm: number | null;
  cusCreditAllowed: boolean;
  cusCreditBillLimit: number;
  cusCreditAmtLimit: number;
  cusCreditDays: number;
  cusDebitBalance: number;
  cusDiscPerc: number;
  cusDebitGraceDays: number;
  cusEnableSms: boolean;
  cusOverdueSms: boolean;
  cusOverdueBilling: boolean;
  cusAllowPromotion: boolean;
  cusAllowLoyalty: boolean;
  cusAllowDiscount: boolean;
  /** Coupons step 4: agreed to get offers on WhatsApp. */
  cusWaOffers: boolean;
  cusSortOrder: number;
  cusRegionName: string | null;
  cusRegionAddr1: string | null;
  cusRegionAddr2: string | null;
  cusRegionAddr3: string | null;
  cusRegionCity: string | null;
  cusRegionDistrict: string | null;
  cusRegionStateName: string | null;
  cusRegionCountry: string | null;
  cusBirthDate: string | null;
  cusMarriageDate: string | null;
  cusTransportName: string | null;
  cusFreightCharge: boolean;
  cusLoadingCharge: boolean;
  cusUnloadingCharge: boolean;
  cusGstNo: string | null;
  cusPanNo: string | null;
  cusGstType: string | null;
  cusEcommerceGstin: string | null;
  cusTcsApplicable: boolean;
  cusItcollExempted: boolean;
  cusItcollType: string | null;
  cusGeoLocation: string | null;
  cusCollectionDays: number[];
  cusDefaultSalesman: string | null;
  cusPriceLevelId: number;
  cusPriceLevelName?: string | null;
  cusBilledDate: string | null;
  cusBilledCount: number;
  cusNotes: string | null;
  cusCompanyId: string | null;
  cusCompanyName?: string | null;
  cusBranchId: string | null;
  cusBranchName?: string | null;
  cusAreaId: string;
  cusAreaName?: string | null;
  cusGroupId: string;
  cusGroupName?: string | null;
  cusIsActive: boolean;
  cusIsDeleted: boolean;
  cusSyncDate: string | null;
  cusCreatedOn: string;
  cusCreatedBy: string | null;
  cusModifiedOn: string;
  cusModifiedBy: string | null;
}

/** POST /customers/create → data: the customer plus what the sync did (party rules D4-6). */
export interface CustomerSavePayload extends CustomerPayload {
  partySync: PartySyncResult;
}
