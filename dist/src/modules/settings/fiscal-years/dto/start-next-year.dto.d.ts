export declare class StartNextYearDto {
    companyId: string;
}
export declare class StartedYearDto {
    fyId: string;
    fyYearName: string;
    fyBeginDate: string;
    fyEndDate: string;
    fyStatus: string;
    previousYear: string;
}
export declare class StartedYearSuccessDto {
    success: true;
    message: string;
    data: StartedYearDto;
}
