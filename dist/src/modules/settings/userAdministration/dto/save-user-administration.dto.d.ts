import { UserType } from '../types/user-administration.enum';
export declare class SaveUserMenuDto {
    umMenuId: number;
    umCanView?: boolean;
    umCanCreate?: boolean;
    umCanEdit?: boolean;
    umCanDelete?: boolean;
    umCanPrint?: boolean;
    umCanExport?: boolean;
    umCanPost?: boolean;
    umCanCancel?: boolean;
    umCanAmend?: boolean;
    umCanOverride?: boolean;
    umCanRetender?: boolean;
    umCanReadBill?: boolean;
    umVisibility?: boolean;
    umIsFavourite?: boolean;
    umIsPinned?: boolean;
    umSortOrder?: number;
}
export declare class SaveUserAdministrationDto {
    usrId?: string;
    usrCompanyId?: string | null;
    usrBranchId?: string | null;
    usrEmployeeId?: string | null;
    usrLoginName: string;
    usrDisplayName?: string | null;
    usrFullName?: string | null;
    usrMobileNo?: string | null;
    usrEmail?: string | null;
    usrAvatarUrl?: string | null;
    usrTimezone?: string;
    usrLanguage?: string;
    usrPassword?: string;
    usrPin?: string | null;
    usrMustChangePassword?: boolean;
    usrType?: UserType | null;
    usrEditDate?: boolean;
    usrEditEntry?: boolean;
    usrEditRate?: boolean;
    usrMaxDiscPerc?: string | number | null;
    usrBackDateDays?: string | number | null;
    usrDesktopLogin?: boolean;
    usrWebLogin?: boolean;
    usrMobileLogin?: boolean;
    usrIsActive?: boolean;
    usrNotes?: string | null;
    menus?: SaveUserMenuDto[];
}
export declare class ResetUserPasswordDto {
    usrId: string;
    newPassword?: string | null;
    generate?: boolean;
}
