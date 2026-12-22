type RequestContextStore = {
    ipAddress: string | null;
    userId: string | null;
    userType: string | null;
    companyId: string | null;
    branchId: string | null;
    deviceId: string | null;
    headerBranchId?: string | null;
    homeCompanyId?: string | null;
};
export type RequestContextScope = {
    company_id: string | null;
    branch_id: string | null;
};
export declare class RequestContextService {
    private readonly asyncLocalStorage;
    run<T>(store: RequestContextStore, callback: () => T): T;
    getIpAddress(): string | null;
    setUserId(userId: string | null): void;
    getUserId(): string | null;
    setUserType(userType: string | null): void;
    getUserType(): string | null;
    setCompanyId(companyId: string | null): void;
    getCompanyId(): string | null;
    setHomeCompanyId(companyId: string | null): void;
    getHomeCompanyId(): string | null;
    setBranchId(branchId: string | null): void;
    getBranchId(): string | null;
    setHeaderBranchId(branchId: string | null): void;
    getWorkBranchId(): string | null;
    setDeviceId(deviceId: string | null): void;
    getDeviceId(): string | null;
}
export {};
