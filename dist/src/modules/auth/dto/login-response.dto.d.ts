import { AppUpdateInfoDto } from '../../app-version/dto/check-update.dto';
export declare class LoginClockStopDto {
    code: 'TXN_CLOCK_BEHIND_LAST_ENTRY';
    markAt: string;
    serverTime: string;
}
export declare class LoginResponseDto {
    access_token: string;
    refresh_token: string;
    token_type: string;
    usrId: string;
    user_type: string | null;
    user_name: string;
    device_id: string | null;
    device_name: string | null;
    dev_company_id: string | null;
    dev_branch_id: string | null;
    dev_user_id: string | null;
    device_type: string | null;
    mustChangePassword: boolean;
    usrEditRate: boolean;
    usrMaxDiscPerc: string | null;
    usrEditDate: boolean;
    usrBackDateDays: number | null;
    serverTime: string;
    clockStop: LoginClockStopDto | null;
    appUpdate?: AppUpdateInfoDto;
}
