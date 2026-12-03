import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
type RequestContextStore = {
  ipAddress: string | null;
  userId: string | null;
  userType: string | null;
  companyId: string | null;
  branchId: string | null;
  deviceId: string | null;
  /**
   * The branch the operator picked (X-Branch-Id), checked by AccessTokenGuard; set only when
   * the token carries neither a company nor a branch. Optional so every hand-built store
   * (specs, sales-context) stays valid.
   */
  headerBranchId?: string | null;
  /**
   * The company on the access token (user_master.usr_company_id at login), never a header's.
   * Optional like headerBranchId, so every hand-built store stays valid.
   */
  homeCompanyId?: string | null;
};
/**
 * `request.contextScope`, set by AccessTokenGuard on every guarded request: the company and
 * branch the request works in (the token's, else the checked X-Company-Id / X-Branch-Id).
 * The Redis HTTP cache keys on it, so one company's answer never reaches another.
 */
export type RequestContextScope = {
  company_id: string | null;
  branch_id: string | null;
};
@Injectable()
export class RequestContextService {
  private readonly asyncLocalStorage = new AsyncLocalStorage<RequestContextStore>();
  run<T>(store: RequestContextStore, callback: () => T): T {
    return this.asyncLocalStorage.run(store, callback);
  }
  getIpAddress(): string | null {
    return this.asyncLocalStorage.getStore()?.ipAddress ?? null;
  }
  setUserId(userId: string | null): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      return;
    }
    store.userId = userId;
  }
  getUserId(): string | null {
    return this.asyncLocalStorage.getStore()?.userId ?? null;
  }
  setUserType(userType: string | null): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      return;
    }
    store.userType = userType;
  }
  getUserType(): string | null {
    return this.asyncLocalStorage.getStore()?.userType ?? null;
  }
  setCompanyId(companyId: string | null): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      return;
    }
    store.companyId = companyId;
  }
  /**
   * The request's company: the token's (user_master.usr_company_id), else, for a user bound to
   * no company, the one the operator picked at login (X-Company-Id, checked by AccessTokenGuard).
   */
  getCompanyId(): string | null {
    return this.asyncLocalStorage.getStore()?.companyId ?? null;
  }
  /** AccessTokenGuard only: the company the access token carries (its home company). */
  setHomeCompanyId(companyId: string | null): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      return;
    }
    store.homeCompanyId = companyId;
  }
  /**
   * The login's home company: the token's (user_master.usr_company_id), never the X-Company-Id
   * an ADMIN / SUPER ADMIN with none picked (getCompanyId answers both). Null for a user bound
   * to no company. CSP review R1 / D1 (2026-12-03): the companies lookup lists it first.
   */
  getHomeCompanyId(): string | null {
    return this.asyncLocalStorage.getStore()?.homeCompanyId ?? null;
  }
  setBranchId(branchId: string | null): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      return;
    }
    store.branchId = branchId;
  }
  /**
   * The branch of the counter this session logged in at, or null for none. From the token
   * only, never from a header: own-branch rules (prices, qty slabs, recipes) read this one.
   */
  getBranchId(): string | null {
    return this.asyncLocalStorage.getStore()?.branchId ?? null;
  }
  /** AccessTokenGuard only: the X-Branch-Id branch it checked (guards/header-scope.ts). */
  setHeaderBranchId(branchId: string | null): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      return;
    }
    store.headerBranchId = branchId;
  }
  /**
   * The branch this request works in: the counter's (getBranchId), else the branch the operator
   * picked at login (X-Branch-Id, read only when the token carries no company), else null.
   * For scoping a read or a print, never for a right: use getBranchId for "the caller's own branch".
   */
  getWorkBranchId(): string | null {
    const store = this.asyncLocalStorage.getStore();
    return store?.branchId ?? store?.headerBranchId ?? null;
  }
  setDeviceId(deviceId: string | null): void {
    const store = this.asyncLocalStorage.getStore();
    if (!store) {
      return;
    }
    store.deviceId = deviceId;
  }
  /** A real `fixed.device_master.dev_id`, or null when this session is not a counter. */
  getDeviceId(): string | null {
    return this.asyncLocalStorage.getStore()?.deviceId ?? null;
  }
}
