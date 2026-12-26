import type { SalesErrorDetail, SalesErrorResponse } from 'src/common/types/module-api.types';

export type { SalesSuccessResponse as SalesmanCommSchemeSuccessResponse } from 'src/common/types/module-api.types';

export interface SalesmanCommSchemeErrorDetail extends SalesErrorDetail {
  /** Fills the {name} places of the message (common/error-wording). */
  params?: Record<string, string | number>;
}
export type SalesmanCommSchemeErrorResponse = SalesErrorResponse<SalesmanCommSchemeErrorDetail>;

export const BASED_ON = ['ITEM', 'BRAND', 'GROUP', 'SECTION', 'ALL'] as const;
export type BasedOn = (typeof BASED_ON)[number];

export interface SalesmanCommSchemeSaved {
  schemeId: string;
  /** Null until the first edit. Send it back on the next save. */
  modifiedOn: string | null;
}

export interface SalesmanCommSchemePayload extends SalesmanCommSchemeSaved {
  name: string;
  companyId: string;
  companyName: string;
  fromDate: string;
  toDate: string;
  basedOn: BasedOn;
  manualGroup: boolean;
  isActive: boolean;
  salesmen: {
    empId: string;
    empName: string;
    empCode: string | null;
    branchName: string | null;
  }[];
  groups: {
    slno: number;
    name: string;
    targetQty: string;
    commission: string;
  }[];
  rows: {
    slno: number;
    /** The group's slno; null in a normal scheme. */
    groupSlno: number | null;
    /** Null for All Items. */
    targetId: string | null;
    targetName: string | null;
    itemUnitId: string | null;
    unitName: string | null;
    from: string;
    /** Null = no limit. */
    to: string | null;
    /** Null in a manual group. */
    targetType: string | null;
    commission: string;
    /** Null in a manual group. */
    commissionType: string | null;
  }[];
}
