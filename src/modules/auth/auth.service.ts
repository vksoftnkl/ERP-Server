import {
  BadRequestException,
  Injectable,
  Logger,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { DeviceMaster, Prisma, UserMaster } from '@prisma/client';
import { createHash, scrypt as nodeScrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { ClientInfo, ClientPlatform } from '../../common/client-info/client-info';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { hashSecret } from '../../common/utils/secret-hash.utils';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuthEpochService } from '../app-version/services/auth-epoch.service';
import { BuildPolicyService } from '../app-version/services/build-policy.service';
import { ClientTrackingService } from '../app-version/services/client-tracking.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { ClockService, type ClockStop } from '../clock/clock.service';
import { UserType } from '../settings/userAdministration/types/user-administration.enum';
import { istIso } from '../txn-date/business-day';
import {
  DEVICE_AUDIT_SCREEN_NAME,
  DEVICE_AUDIT_TABLE_NAME,
  deviceAuditDisplayName,
  toDeviceAuditRecord,
} from '../fixed/device-list-master/device-audit.helper';
import { ChangePasswordDto, ChangePasswordResultDto } from './dto/change-password.dto';
import { LoginAuthDto } from './dto/login-auth.dto';
import { LoginResponseDto } from './dto/login-response.dto';
import { AuthSessionService } from './auth-session.service';
import { SignedAccessToken, SignedRefreshToken, TokenService } from './token.service';
import { AuthErrorCode, authErrorBody, type AuthErrorDetail } from './types/auth-error-codes';
const scryptAsync = promisify(nodeScrypt);
const SESSION_TOKEN_MAX_LENGTH = 200;
type LoginRequestMetadata = {
  userAgent: string | null;
  appVersion: string | null;
  /**
   * Part B Step 2: the X-App-* / X-Device-* headers. Only a client that sent
   * BOTH platform and build is recorded and gets `appUpdate`. Without them
   * the response is exactly what it always was.
   */
  client?: ClientInfo | null;
  /** `https://host:port` the client called: a desktop 426 names its download there. */
  origin?: string | null;
  /**
   * Txn date rule P0 (decision 40): the PC's clock, from the `X-Client-Time` header (UTC `Z`),
   * never a body key. Absent (an old build) = not judged.
   */
  clientTime?: string | null;
};
/** Part B Step 2: the login body's `app_version`, superseded by the X-App-Version header. */
export const LEGACY_LOGIN_APP_VERSION_FIELD = 'auth.login.app_version';
/** Review list 11-19 U7: the only rule for a new password (spaces at either end not counted). */
export const MIN_NEW_PASSWORD_LENGTH = 4;
/** The audit screen a password change files under: the user's own row of Users & Rights. */
const PASSWORD_AUDIT_SCREEN_NAME = 'User Administration';
const PASSWORD_AUDIT_TABLE_NAME = 'user_master';
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  constructor(
    private readonly tokenService: TokenService,
    private readonly authSessionService: AuthSessionService,
    private readonly prisma: PrismaService,
    private readonly requestContextService: RequestContextService,
    private readonly clientTracking: ClientTrackingService,
    private readonly buildPolicy: BuildPolicyService,
    private readonly authEpoch: AuthEpochService,
    private readonly auditLogService: AuditLogService,
    // Txn date rule P0 (§4.3 login order). Optional so the unit specs that build this service
    // by hand keep working: without it no clock is judged and `clockStop` is null.
    @Optional() private readonly clock?: ClockService,
  ) {}
  async login(
    loginAuthDto: LoginAuthDto,
    requestMetadata: LoginRequestMetadata = { userAgent: null, appVersion: null },
  ): Promise<LoginResponseDto> {
    /*
     * Part B Step 2 Rev 2 §5.2: the build check runs FIRST, before the user
     * lookup and the password, so a client on the wrong build never gets a
     * token and a wrong build + wrong password answers 426, not 401. The
     * platform is X-App-Platform, else the body's device_type (today's Qt app
     * sends no X-App-* header but does send device_type). No platform at all =
     * no policy applies. A missing build while enforced is a mismatch.
     */
    const client = requestMetadata.client ?? null;
    const platform: ClientPlatform | null =
      client?.platform ?? this.resolveLoginChannel(loginAuthDto.device_type);
    this.buildPolicy.assertClientBuild(platform, client?.build ?? null, {
      origin: requestMetadata.origin ?? null,
      deviceOs: client?.deviceOs ?? null,
    });
    /*
     * Review step 6 (U9): the user is found by login name WHATEVER its state (a live row
     * before a deleted one), the password is checked, and only then the state. A wrong
     * password or an unknown name is AUTH_INVALID_CREDENTIALS exactly as before, so a guesser
     * learns nothing; a RIGHT password on a blocked account is told why (inactive / deleted,
     * locked, channel off). The failed-login counter moves exactly as it always did: only for
     * an account the old filter let through (live, active, unlocked, channel open).
     */
    const user = await this.findLoginUser(loginAuthDto.usrLoginName);
    if (!user) {
      await this.logUnmatchedLoginName(loginAuthDto.usrLoginName, loginAuthDto.device_type);
      throw new UnauthorizedException(
        authErrorBody('Invalid credentials', 'credentials', AuthErrorCode.INVALID_CREDENTIALS),
      );
    }
    const blocked = this.loginBlock(user, loginAuthDto.device_type);
    const isPasswordValid = await this.verifyPassword(
      loginAuthDto.usrPassword,
      user.usrPasswordHash,
    );
    if (!isPasswordValid) {
      this.logger.warn(
        `Login rejected for '${user.usrLoginName}' (${user.usrId}): password mismatch` +
          (blocked ? ` (and ${blocked.reason}).` : '.'),
      );
      if (!blocked) {
        try {
          await this.incrementFailedLogin(user.usrId);
        } catch (error: unknown) {
          this.logger.warn(
            `Skipping failed login count update for user ${user.usrId}: ${this.describeError(error)}`,
          );
        }
      }
      throw new UnauthorizedException(
        authErrorBody('Invalid credentials', 'credentials', AuthErrorCode.INVALID_CREDENTIALS),
      );
    }
    if (blocked) {
      this.logger.warn(
        `Login refused for '${user.usrLoginName}' (${user.usrId}): password right, ${blocked.reason}.`,
      );
      throw new UnauthorizedException(
        authErrorBody(blocked.message, 'credentials', blocked.code, blocked.extra),
      );
    }
    // Device validation is disabled: an unregistered, blocked or inactive device
    // no longer refuses the login. The lookup still runs, though, because
    // posting needs the registered device the session logged in at — a login
    // that matches one carries it; one that does not proceeds with none.
    const isWebDevice = loginAuthDto.device_type?.toLowerCase() === 'web';
    let device: DeviceMaster | null = null;
    if (loginAuthDto.device_id || isWebDevice) {
      try {
        device = await this.findAndUpdateDeviceOnLogin(loginAuthDto.device_id, user, {
          deviceType: loginAuthDto.device_type,
        });
      } catch (error: unknown) {
        this.logger.warn(
          `Login for '${user.usrLoginName}' (${user.usrId}) continues without a device: ${this.describeError(error)}`,
        );
      }
    }
    /*
     * Txn date rule plan rev 2.1 §4.3 — the clocks, after the password and the device lookup
     * (the resolved dev_id goes into the clock log, decision 53) and before any token exists:
     *  1. this server against internet time (one-PC shop; a SUPER ADMIN is never locked out);
     *  2. the server clock mark (BLOCK: others 403 TXN_CLOCK_BEHIND_LAST_ENTRY, a SUPER ADMIN
     *     gets in with `clockStop`);
     *  3. the PC's X-Client-Time (BLOCK: 403 AUTH_CLOCK_SKEW source=pc).
     * Every clock refusal is a 403, never a 401, so the client does not refresh and retry.
     * 4. The mark is raised after the answer is built (below).
     */
    let clockStop: ClockStop | null = null;
    if (this.clock) {
      const isSuperAdmin = user.usrType === UserType.SUPER_ADMIN;
      const clockScope = {
        userId: user.usrId,
        loginName: user.usrLoginName,
        deviceId: device?.devId ?? null,
        companyId: user.usrCompanyId ?? device?.devCompanyId ?? null,
        branchId: device?.devBranchId ?? user.usrBranchId ?? null,
      };
      await this.clock.checkInternetTime({ ...clockScope, isSuperAdmin });
      clockStop = await this.clock.judgeServerClockAtLogin({ ...clockScope, isSuperAdmin });
      await this.clock.judgePcTime({
        ...clockScope,
        pcTime: requestMetadata.clientTime ?? null,
        at: 'LOGIN',
        route: 'POST /auth/login',
      });
    }
    /*
     * The counter and its branch go INTO the token.
     *
     * Both are already resolved above, from the `fixed.device_master` row this
     * login matched — the same row `device_id` is reported back from. Carrying
     * them as claims is what lets a request stop sending them: printing
     * resolves its assignment ladder by device then branch, and a scope that
     * arrives in a request body is a scope the caller chose.
     *
     * A session with no registered device (a plain web login that matched no
     * row) carries nulls, which resolves the ladder from the company up. That
     * is the honest reading, and the same one an omitted body field had.
     */
    const sessionScope = {
      branch_id: device?.devBranchId ?? null,
      device_id: device?.devId ?? null,
      // Part B Step 2 Rev 2: the epoch the token lives under, and the platform
      // a header-less refresh is checked against.
      ep: this.authEpoch.current(),
      platform,
      // Review step 6 (U8): only on a session whose password an administrator reset.
      ...(user.usrMustChangePassword ? { pwc: true } : {}),
    };
    const issuedAccessToken = this.tokenService.signAccessToken({
      sub: user.usrId,
      user_name: user.usrLoginName,
      sid: this.authSessionService.createSessionId(),
      user_type: user.usrType ?? null,
      company_id: user.usrCompanyId ?? null,
      ...sessionScope,
    });
    const issuedRefreshToken = this.tokenService.signRefreshToken({
      sub: user.usrId,
      user_name: user.usrLoginName,
      sid: issuedAccessToken.payload.sid,
      user_type: user.usrType ?? null,
      company_id: user.usrCompanyId ?? null,
      ...sessionScope,
    });
    await this.authSessionService.storeTokenSession(
      issuedAccessToken.token,
      issuedAccessToken.payload,
      issuedRefreshToken.token,
    );
    try {
      await this.updateUserOnLogin(user.usrId);
    } catch (error: unknown) {
      this.logger.warn(
        `Skipping user login timestamp update for user ${user.usrId}: ${this.describeError(error)}`,
      );
    }
    try {
      await this.saveUserLoginSession(
        user,
        loginAuthDto,
        issuedAccessToken,
        issuedRefreshToken,
        requestMetadata,
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Skipping user login session persistence for user ${user.usrId}: ${this.describeError(
          error,
        )}`,
      );
    }
    const response: LoginResponseDto = {
      access_token: issuedAccessToken.token,
      refresh_token: issuedRefreshToken.token,
      token_type: 'Bearer',
      usrId: user.usrId,
      user_type: user.usrType ?? null,
      user_name: user.usrLoginName,
      device_id: device?.devId ?? null,
      device_name: device?.devDeviceName ?? null,
      dev_company_id: device?.devCompanyId ?? null,
      dev_branch_id: device?.devBranchId ?? null,
      dev_user_id: device?.devUserId ?? null,
      device_type: device?.devDeviceType ?? null,
      mustChangePassword: user.usrMustChangePassword === true,
      ...rateLockOf(user),
      usrMaxCouponAmt: maxCouponAmtOf(user),
      ...dateRightOf(user),
      serverTime: istIso(Date.now()),
      clockStop,
    };
    // Part B Step 2: record the build and attach the update notice, but only
    // for a client that sent X-App-Platform + X-App-Build. onLogin never
    // throws, and a null leaves the response exactly as before (no
    // `appUpdate` key at all).
    if (loginAuthDto.app_version !== undefined && loginAuthDto.app_version !== null) {
      this.clientTracking.legacyField(LEGACY_LOGIN_APP_VERSION_FIELD, requestMetadata.client);
    }
    const appUpdate = await this.clientTracking.onLogin({
      client: requestMetadata.client,
      userId: user.usrId,
      userName: user.usrLoginName,
      companyId: user.usrCompanyId ?? null,
      branchId: device?.devBranchId ?? user.usrBranchId ?? null,
      ip: this.requestContextService.getIpAddress(),
    });
    // Txn date rule login step 4: the mark goes up once the answer is built (throttled, own
    // statement, never throws).
    if (this.clock) {
      void this.clock.raiseMark('LOGIN');
    }
    return appUpdate ? { ...response, appUpdate } : response;
  }
  async refresh(
    refreshToken: string,
    client: ClientInfo | null = null,
    origin: string | null = null,
  ): Promise<LoginResponseDto> {
    const refreshPayload = this.tokenService.verifyRefreshToken(refreshToken);
    // Part B Step 2 Rev 2: a refresh token from before the last backend update
    // is dead (401 AUTH_BACKEND_UPDATED). Then the build check (§5.2): the
    // platform is X-App-Platform, else the one the session logged in on.
    this.authEpoch.assertTokenEpoch(refreshPayload.ep, 'refresh');
    this.buildPolicy.assertClientBuild(
      client?.platform ?? refreshPayload.platform ?? null,
      client?.build ?? null,
      { origin, deviceOs: client?.deviceOs ?? null },
    );
    await this.authSessionService.assertRefreshTokenIsActive(refreshToken, refreshPayload);
    // Re-read the user so role/company changes and lockouts take effect on the
    // next refresh instead of persisting for the refresh token's whole lifetime.
    const user = await this.prisma.userMaster.findFirst({
      where: {
        usrId: refreshPayload.sub,
        usrIsDeleted: false,
        usrIsActive: true,
        usrIsLocked: false,
      },
      select: {
        usrType: true,
        usrCompanyId: true,
        usrMustChangePassword: true,
        usrEditRate: true,
        usrMaxDiscPerc: true,
        usrMaxCouponAmt: true,
        usrEditDate: true,
        usrBackDateDays: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException(
        authErrorBody('User is no longer active', 'refresh_token', AuthErrorCode.USER_INACTIVE),
      );
    }
    // Review step 6 (U8): a must-change session stays one until the password is changed. A
    // session that logged in normally is never turned into one by a later admin reset: the
    // reset takes effect at the next login.
    const mustChangePassword = refreshPayload.pwc === true && user.usrMustChangePassword === true;
    const issuedAccessToken = this.tokenService.signAccessToken({
      sub: refreshPayload.sub,
      user_name: refreshPayload.user_name,
      sid: refreshPayload.sid,
      user_type: user.usrType ?? null,
      company_id: user.usrCompanyId ?? null,
      // Carried from the refresh token rather than re-resolved: no device is
      // presented on a refresh, and re-reading one would be guessing. Dropping
      // them would silently demote a counter session to a company-wide one
      // fifteen minutes after login, and printing would change design.
      branch_id: refreshPayload.branch_id,
      device_id: refreshPayload.device_id,
      ep: refreshPayload.ep ?? 0,
      platform: refreshPayload.platform ?? null,
      ...(mustChangePassword ? { pwc: true } : {}),
    });
    await this.authSessionService.storeTokenSession(
      issuedAccessToken.token,
      issuedAccessToken.payload,
      refreshToken,
    );
    // Part B Step 2: record the build (at most once per 10 minutes per
    // device). No-op without X-App-Platform + X-App-Build; never throws.
    await this.clientTracking.onRefresh({
      client,
      userId: refreshPayload.sub,
      userName: refreshPayload.user_name,
      companyId: user.usrCompanyId ?? null,
      branchId: refreshPayload.branch_id ?? null,
      ip: this.requestContextService.getIpAddress(),
    });
    return {
      access_token: issuedAccessToken.token,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      usrId: refreshPayload.sub,
      user_type: user.usrType ?? null,
      user_name: refreshPayload.user_name,
      device_id: null,
      device_name: null,
      dev_company_id: null,
      dev_branch_id: null,
      dev_user_id: null,
      device_type: null,
      mustChangePassword,
      ...rateLockOf(user),
      usrMaxCouponAmt: maxCouponAmtOf(user),
      ...dateRightOf(user),
      serverTime: istIso(Date.now()),
      // The clocks are judged at login only; a refresh never carries a stop.
      clockStop: null,
    };
  }
  /**
   * POST /auth/change-password (review list 11-19, task 1): the signed-in user
   * changes their OWN password. The user is the access token's, never a body
   * key. The current password is checked with the same verifier as /auth/login
   * (verifyPassword below), then:
   *  - wrong current password → 400 AUTH_CURRENT_PASSWORD_WRONG (currentPassword);
   *  - under 4 characters (U7, changed to 4 by the user 11-19) → 400 AUTH_NEW_PASSWORD_TOO_SHORT (newPassword);
   *  - same as the current one → 400 AUTH_NEW_PASSWORD_SAME (newPassword);
   *  - a user deleted / deactivated / locked since the token was issued →
   *    401 AUTH_USER_INACTIVE (as /auth/refresh).
   * On success the new hash is stored, usr_must_change_password cleared and one
   * audit row written that holds the change date and the flag, never a password
   * or a hash. The session that called stays signed in.
   */
  async changePassword(dto: ChangePasswordDto): Promise<ChangePasswordResultDto> {
    const usrId = this.requestContextService.getUserId();
    if (!usrId) {
      // The guard already refuses a call without a token; this is the belt to its braces.
      throw new UnauthorizedException(
        authErrorBody(
          'Missing or invalid Authorization header',
          'authorization',
          AuthErrorCode.AUTHORIZATION_MISSING,
        ),
      );
    }
    const user = await this.prisma.userMaster.findFirst({
      where: { usrId, usrIsDeleted: false, usrIsActive: true, usrIsLocked: false },
      select: {
        usrId: true,
        usrLoginName: true,
        usrDisplayName: true,
        usrPasswordHash: true,
        usrPasswordChangedOn: true,
        usrMustChangePassword: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException(
        authErrorBody('User is no longer active', 'authorization', AuthErrorCode.USER_INACTIVE),
      );
    }
    if (!(await this.verifyPassword(dto.currentPassword, user.usrPasswordHash))) {
      this.noteWrongCurrentPassword(user);
      throw new BadRequestException(
        authErrorBody(
          'The current password is wrong',
          'currentPassword',
          AuthErrorCode.CURRENT_PASSWORD_WRONG,
        ),
      );
    }
    if (dto.newPassword.trim().length < MIN_NEW_PASSWORD_LENGTH) {
      throw new BadRequestException(
        authErrorBody(
          `The new password needs at least ${MIN_NEW_PASSWORD_LENGTH} characters`,
          'newPassword',
          AuthErrorCode.NEW_PASSWORD_TOO_SHORT,
        ),
      );
    }
    if (await this.verifyPassword(dto.newPassword, user.usrPasswordHash)) {
      throw new BadRequestException(
        authErrorBody(
          'The new password is the same as the current one',
          'newPassword',
          AuthErrorCode.NEW_PASSWORD_SAME,
        ),
      );
    }

    const newHash = await hashSecret(dto.newPassword);
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      // Keyed on the hash just verified: a password changed by someone else in between
      // (another session, an admin reset) is not overwritten on the strength of the old one.
      const written = await tx.userMaster.updateMany({
        where: { usrId, usrIsDeleted: false, usrPasswordHash: user.usrPasswordHash },
        data: {
          usrPasswordHash: newHash,
          usrPasswordChangedOn: now,
          usrMustChangePassword: false,
          usrModifiedOn: now,
          usrModifiedBy: usrId,
        },
      });
      if (written.count === 0) {
        throw new BadRequestException(
          authErrorBody(
            'The current password is wrong',
            'currentPassword',
            AuthErrorCode.CURRENT_PASSWORD_WRONG,
          ),
        );
      }
      // Only the two fields a change moves. No password, no hash (the admin route's audit
      // keeps them out the same way: toPayloadWithoutMenus carries usrPinSet, never a hash).
      await this.auditLogService.logEntityChange(
        {
          action: 'update',
          tableName: PASSWORD_AUDIT_TABLE_NAME,
          screenName: PASSWORD_AUDIT_SCREEN_NAME,
          screenType: 'master',
          pk: usrId,
          displayName: user.usrDisplayName?.trim() || user.usrLoginName,
          originalRecord: {
            usrPasswordChangedOn: user.usrPasswordChangedOn?.toISOString() ?? null,
            usrMustChangePassword: user.usrMustChangePassword,
          },
          modifiedRecord: {
            usrPasswordChangedOn: now.toISOString(),
            usrMustChangePassword: false,
          },
          userId: usrId,
          notes: 'Password changed by the user (current password checked)',
        },
        tx,
      );
    });
    return {
      usrId,
      usrPasswordChangedOn: now.toISOString(),
      usrMustChangePassword: false,
    };
  }

  /**
   * A wrong current password on /auth/change-password. Log-only: the user decided (review
   * step 6, 20/11) that nothing locks an account automatically, and the failed-login counter
   * keeps its old meaning (failed LOGINS of a usable account), so nothing is counted here.
   */
  private noteWrongCurrentPassword(user: Pick<UserMaster, 'usrId' | 'usrLoginName'>): void {
    this.logger.warn(
      `Change password refused for '${user.usrLoginName}' (${user.usrId}): current password mismatch.`,
    );
  }

  /**
   * Review step 6 (U9): the user of this login name, whatever its state, so a right password
   * on a blocked account can be told why. A live row wins over deleted ones (a deleted user's
   * name may be reused); among deleted rows only the latest is tried, so a login attempt costs
   * one password check, as before.
   */
  private async findLoginUser(userName: string): Promise<UserMaster | null> {
    const normalizedUserName = userName.trim();
    if (!normalizedUserName) {
      return null;
    }
    return this.prisma.userMaster.findFirst({
      where: { usrLoginName: { equals: normalizedUserName, mode: 'insensitive' } },
      orderBy: [
        { usrIsDeleted: 'asc' },
        { usrModifiedOn: { sort: 'desc', nulls: 'last' } },
        { usrCreatedOn: 'desc' },
      ],
    });
  }
  /**
   * Why this account may not log in on this channel, or null when it may — the filter the
   * login query used to apply, now judged after the password (review step 6, U9). Inactive
   * or deleted first (never worded "deleted"), then locked, then the channel. Every login
   * used to require usrWebLogin; the gate is the flag of the channel the client logged in
   * from, and a client that names none needs any one channel open.
   */
  private loginBlock(
    user: Pick<
      UserMaster,
      | 'usrIsDeleted'
      | 'usrIsActive'
      | 'usrIsLocked'
      | 'usrWebLogin'
      | 'usrDesktopLogin'
      | 'usrMobileLogin'
    >,
    deviceType?: string | null,
  ): {
    code: AuthErrorCode;
    message: string;
    reason: string;
    extra: Pick<AuthErrorDetail, 'channel'>;
  } | null {
    if (user.usrIsDeleted || !user.usrIsActive) {
      return {
        code: AuthErrorCode.USER_INACTIVE,
        message: 'This account is not active',
        reason: user.usrIsDeleted ? 'user is deleted' : 'user is inactive',
        extra: {},
      };
    }
    if (user.usrIsLocked) {
      return {
        code: AuthErrorCode.USER_LOCKED,
        message: 'This account is locked',
        reason: 'user is locked',
        extra: {},
      };
    }
    const channel = this.resolveLoginChannel(deviceType);
    const open =
      channel === 'web'
        ? user.usrWebLogin
        : channel === 'mobile'
          ? user.usrMobileLogin
          : channel === 'desktop'
            ? user.usrDesktopLogin
            : user.usrWebLogin || user.usrDesktopLogin || user.usrMobileLogin;
    if (open) {
      return null;
    }
    return {
      code: AuthErrorCode.CHANNEL_DISABLED,
      message: channel
        ? `${channel[0].toUpperCase()}${channel.slice(1)} login is not allowed for this account`
        : 'This account may not log in from any kind of device',
      reason: channel ? `${channel} login is disabled` : 'all login channels are disabled',
      extra: channel ? { channel } : {},
    };
  }
  private resolveLoginChannel(deviceType?: string | null): 'web' | 'mobile' | 'desktop' | null {
    const normalized = deviceType?.trim().toLowerCase();
    if (!normalized) {
      return null;
    }
    if (['web', 'browser'].includes(normalized)) {
      return 'web';
    }
    if (['mobile', 'android', 'ios', 'tablet', 'phone'].includes(normalized)) {
      return 'mobile';
    }
    // device_master stores desktop terminals as 'Desktop', 'PC' and 'POS'; anything
    // that is not a browser or a handheld is treated as a desktop client.
    return 'desktop';
  }
  // 'Invalid credentials' is deliberately vague to the client, but the server log
  // should say which of the four reasons it was, or a login problem cannot be
  // diagnosed without guessing at the caller's payload.
  private async logUnmatchedLoginName(userName: string, deviceType?: string | null): Promise<void> {
    const normalizedUserName = userName.trim();
    const channel = this.resolveLoginChannel(deviceType) ?? 'unspecified';
    if (!normalizedUserName) {
      this.logger.warn(`Login rejected: empty login name (device type '${channel}').`);
      return;
    }
    try {
      const candidate = await this.prisma.userMaster.findFirst({
        where: { usrLoginName: { equals: normalizedUserName, mode: 'insensitive' } },
        select: {
          usrId: true,
          usrIsDeleted: true,
          usrIsActive: true,
          usrIsLocked: true,
          usrWebLogin: true,
          usrDesktopLogin: true,
          usrMobileLogin: true,
        },
      });
      if (!candidate) {
        this.logger.warn(
          `Login rejected: no user named '${normalizedUserName}' (device type '${channel}').`,
        );
        return;
      }
      const reasons: string[] = [];
      if (candidate.usrIsDeleted) reasons.push('user is deleted');
      if (!candidate.usrIsActive) reasons.push('user is inactive');
      if (candidate.usrIsLocked) reasons.push('user is locked');
      if (channel === 'web' && !candidate.usrWebLogin) reasons.push('web login is disabled');
      if (channel === 'desktop' && !candidate.usrDesktopLogin)
        reasons.push('desktop login is disabled');
      if (channel === 'mobile' && !candidate.usrMobileLogin)
        reasons.push('mobile login is disabled');
      if (
        channel === 'unspecified' &&
        !candidate.usrWebLogin &&
        !candidate.usrDesktopLogin &&
        !candidate.usrMobileLogin
      )
        reasons.push('all login channels are disabled');
      this.logger.warn(
        `Login rejected for '${normalizedUserName}' (${candidate.usrId}, device type '${channel}'): ` +
          `${reasons.length ? reasons.join(', ') : 'user did not match the login filter'}.`,
      );
    } catch (error: unknown) {
      this.logger.warn(
        `Login rejected for '${normalizedUserName}': reason lookup failed: ${this.describeError(error)}`,
      );
    }
  }
  private async findAndUpdateDeviceOnLogin(
    deviceUid: string | undefined,
    user: UserMaster,
    opts: { deviceType?: string } = {},
  ): Promise<DeviceMaster> {
    const now = new Date();
    const ip = this.requestContextService.getIpAddress();
    const resolvedType = opts.deviceType ?? 'Desktop';
    const lookupUid = resolvedType.toLowerCase() === 'web' ? `web:${user.usrId}` : deviceUid;
    if (!lookupUid) {
      throw new UnauthorizedException(
        authErrorBody('Device not registered', 'device_id', AuthErrorCode.DEVICE_NOT_REGISTERED),
      );
    }
    const isWeb = resolvedType.toLowerCase() === 'web';
    // The desktop client registers itself as 'PC', which used to fall outside this
    // list and so skipped the blocked/inactive device checks altogether.
    const isDesktopOrMobile = this.resolveLoginChannel(resolvedType) !== 'web';

    if (isWeb) {
      // Device type is stored inconsistently ('Web' and 'web' both exist), so match
      // it case-insensitively instead of pinning the exact casing.
      const webDevices = await this.prisma.deviceMaster.findMany({
        where: {
          devUserId: user.usrId,
          devDeviceType: { equals: 'Web', mode: 'insensitive' },
        },
        orderBy: [{ devLastLogin: { sort: 'desc', nulls: 'last' } }, { devCreatedOn: 'desc' }],
      });
      if (webDevices.length === 0) {
        throw new UnauthorizedException(
          authErrorBody(
            'Device not registered. Please contact administrator.',
            'device_id',
            AuthErrorCode.DEVICE_NOT_REGISTERED,
          ),
        );
      }
      // Web logins used to skip the blocked/inactive checks the desktop and mobile
      // branch below applies, so a blocked or soft-deleted device still let the user in.
      const usableDevices = webDevices.filter(
        (candidate) => !candidate.devIsBlocked && candidate.devIsActive && !candidate.devIsDeleted,
      );
      if (usableDevices.length === 0) {
        const blockedDevice = webDevices.find((candidate) => candidate.devIsBlocked);
        if (blockedDevice) {
          this.logger.warn(
            `Web login rejected for user ${user.usrId}: device ${blockedDevice.devDeviceUid} is blocked.`,
          );
          const blockedMessage = this.describeBlockedDevice(blockedDevice);
          throw new UnauthorizedException(
            authErrorBody(blockedMessage, 'device_id', AuthErrorCode.DEVICE_BLOCKED),
          );
        }
        this.logger.warn(
          `Web login rejected for user ${user.usrId}: no active web device among ` +
            `${webDevices.map((candidate) => candidate.devDeviceUid).join(', ')}.`,
        );
        throw new UnauthorizedException(
          authErrorBody(
            'Device is not available. Please contact administrator.',
            'device_id',
            AuthErrorCode.DEVICE_UNAVAILABLE,
          ),
        );
      }
      // Prefer the canonical per-user row so repeat logins keep landing on the same
      // device; older `WEB-<uuid>` registrations remain valid as a fallback.
      const webDevice =
        usableDevices.find((candidate) => candidate.devDeviceUid === lookupUid) ?? usableDevices[0];
      return this.prisma.deviceMaster.update({
        where: { devId: webDevice.devId },
        data: {
          devLastIp: ip,
          devLastLogin: now,
          devModifiedOn: now,
          devModifiedBy: user.usrId,
        },
      });
    }
    const existing = await this.prisma.deviceMaster.findUnique({
      where: { devDeviceUid: lookupUid },
    });
    if (!existing) {
      throw new UnauthorizedException(
        authErrorBody(
          'Device not registered. Please contact administrator.',
          'device_id',
          AuthErrorCode.DEVICE_NOT_REGISTERED,
        ),
      );
    }
    if (isDesktopOrMobile) {
      if (existing.devIsBlocked) {
        this.logger.warn(
          `Login rejected for user ${user.usrId}: device ${existing.devDeviceUid} is blocked.`,
        );
        const blockedMessage = this.describeBlockedDevice(existing);
        throw new UnauthorizedException(
          authErrorBody(blockedMessage, 'device_id', AuthErrorCode.DEVICE_BLOCKED),
        );
      }
      if (!existing.devIsActive || existing.devIsDeleted) {
        this.logger.warn(
          `Login rejected for user ${user.usrId}: device ${existing.devDeviceUid} is inactive or deleted.`,
        );
        throw new UnauthorizedException(
          authErrorBody(
            'Device is not available. Please contact administrator.',
            'device_id',
            AuthErrorCode.DEVICE_UNAVAILABLE,
          ),
        );
      }
    }
    const updated = await this.prisma.deviceMaster.update({
      where: { devDeviceUid: lookupUid },
      data: {
        devUserId: user.usrId,
        devCompanyId: user.usrCompanyId,
        devBranchId: user.usrBranchId,
        devLastIp: ip,
        devLastLogin: now,
        devModifiedOn: now,
        devModifiedBy: user.usrId,
        ...(opts.deviceType !== undefined && { devDeviceType: opts.deviceType }),
      },
    });
    await this.auditDeviceMovedByLogin(existing, updated, user);
    return updated;
  }
  /**
   * Review list 11-19 (239.9): a login re-points the device at the user's company and
   * branch, and the token's branch is the device's. That move is audited on the device
   * (screen Device List Master) when it actually moves company, branch or type. The
   * per-login touch is not: a new last user, IP or login time on every shift change is
   * noise, and user_login_session already keeps who signed in where and when.
   * A failed audit write never fails the login; it is logged.
   */
  private async auditDeviceMovedByLogin(
    before: DeviceMaster,
    after: DeviceMaster,
    user: UserMaster,
  ): Promise<void> {
    const moved =
      before.devCompanyId !== after.devCompanyId ||
      before.devBranchId !== after.devBranchId ||
      before.devDeviceType !== after.devDeviceType;
    if (!moved) {
      return;
    }
    try {
      await this.auditLogService.logEntityChange({
        action: 'update',
        tableName: DEVICE_AUDIT_TABLE_NAME,
        screenName: DEVICE_AUDIT_SCREEN_NAME,
        screenType: 'master',
        pk: after.devId,
        displayName: deviceAuditDisplayName(after),
        originalRecord: toDeviceAuditRecord(before),
        modifiedRecord: toDeviceAuditRecord(after),
        userId: user.usrId,
        ...(after.devBranchId ? { branchId: after.devBranchId } : {}),
        notes: `Device moved by the login of ${user.usrLoginName}`,
      });
    } catch (error: unknown) {
      this.logger.warn(
        `Device ${after.devDeviceUid} moved by the login of ${user.usrLoginName}; the audit row was not written: ${this.describeError(error)}`,
      );
    }
  }
  private describeBlockedDevice(device: DeviceMaster): string {
    // devBlockReason is often an empty string rather than NULL, so `??` alone
    // would surface a blank message to the client.
    const reason = device.devBlockReason?.trim();
    return reason ? reason : 'Device is blocked. Please contact administrator.';
  }
  private async updateUserOnLogin(usrId: string): Promise<void> {
    await this.prisma.userMaster.update({
      where: { usrId },
      data: {
        usrLastLoginOn: new Date(),
        usrFailedLoginCount: 0,
      },
    });
  }
  private async incrementFailedLogin(usrId: string): Promise<void> {
    await this.prisma.userMaster.update({
      where: { usrId },
      data: {
        usrFailedLoginCount: { increment: 1 },
        usrLastFailedLoginOn: new Date(),
      },
    });
  }
  private async verifyPassword(plainPassword: string, storedPassword: string): Promise<boolean> {
    try {
      const [algorithm, salt, hashHex] = storedPassword.split('$');
      if (algorithm !== 'scrypt' || !salt || !hashHex) {
        return false;
      }
      const storedHashBuffer = Buffer.from(hashHex, 'hex');
      if (storedHashBuffer.length === 0) {
        return false;
      }
      const computedHashBuffer = (await scryptAsync(
        plainPassword,
        salt,
        storedHashBuffer.length,
      )) as Buffer;
      if (computedHashBuffer.length !== storedHashBuffer.length) {
        return false;
      }
      return timingSafeEqual(computedHashBuffer, storedHashBuffer);
    } catch {
      return false;
    }
  }
  private async saveUserLoginSession(
    user: UserMaster,
    loginAuthDto: LoginAuthDto,
    issuedAccessToken: SignedAccessToken,
    issuedRefreshToken: SignedRefreshToken,
    requestMetadata: LoginRequestMetadata,
  ): Promise<void> {
    const loginTimestamp = new Date();
    const resolvedAppVersion = loginAuthDto.app_version ?? requestMetadata.appVersion ?? null;
    await this.prisma.userLoginSession.create({
      data: {
        ulsCompanyId: user.usrCompanyId,
        ulsBranchId: user.usrBranchId,
        ulsUserId: user.usrId,
        ulsDeviceId: loginAuthDto.device_id ?? null,
        ulsSessionId: issuedAccessToken.payload.sid,
        ulsSessionToken: this.normalizeSessionToken(issuedAccessToken.token),
        ulsRefreshTokenId: this.normalizeSessionToken(issuedRefreshToken.token),
        ulsLoginOn: loginTimestamp,
        ulsLoginStatus: 'SUCCESS',
        ulsIpAddress: loginAuthDto.ip_address ?? this.requestContextService.getIpAddress(),
        ulsUserAgent: requestMetadata.userAgent,
        ulsAppVersion: resolvedAppVersion,
        ulsIsActiveSession: true,
        ulsIsActive: true,
        ulsCreatedOn: loginTimestamp,
        ulsCreatedBy: user.usrId,
        ulsModifiedOn: loginTimestamp,
        ulsModifiedBy: user.usrId,
      },
    });
  }
  private normalizeSessionToken(token: string): string {
    if (token.length <= SESSION_TOKEN_MAX_LENGTH) {
      return token;
    }
    return `sha256:${createHash('sha256').update(token).digest('hex')}`;
  }
  private describeError(error: unknown): string {
    if (error instanceof Error && error.message.trim()) {
      return error.message.trim();
    }
    return 'unknown error';
  }
}

/**
 * Review step 6: the signed-in user's own Sale Bill rate / discount lock, read off the user
 * row at login / refresh, so the client can lock its Rate, Disc and price-level controls. The
 * server enforces it on every save regardless (sales/bill/bill-rate-discount-lock.ts).
 */
function rateLockOf(
  user: Pick<UserMaster, 'usrEditRate' | 'usrMaxDiscPerc'>,
): Pick<LoginResponseDto, 'usrEditRate' | 'usrMaxDiscPerc'> {
  return {
    usrEditRate: user.usrEditRate === true,
    usrMaxDiscPerc:
      user.usrMaxDiscPerc === null || user.usrMaxDiscPerc === undefined
        ? null
        : new Prisma.Decimal(user.usrMaxDiscPerc).toFixed(2),
  };
}

/**
 * Coupons step 4: the user's highest Quick Coupon amount at login / refresh, for the window
 * only. null = not set, so no Quick Coupon (never "no limit").
 */
function maxCouponAmtOf(user: Pick<UserMaster, 'usrMaxCouponAmt'>): string | null {
  return user.usrMaxCouponAmt === null || user.usrMaxCouponAmt === undefined
    ? null
    : new Prisma.Decimal(user.usrMaxCouponAmt).toFixed(2);
}

/**
 * Txn date rule P0 (TD-05): the "Change date" tick and its "Back date days" at login / refresh.
 * No tick = today only, and the days are not sent (null); with the tick, null = no day limit.
 */
function dateRightOf(
  user: Pick<UserMaster, 'usrEditDate' | 'usrBackDateDays'>,
): Pick<LoginResponseDto, 'usrEditDate' | 'usrBackDateDays'> {
  const tick = user.usrEditDate === true;
  return {
    usrEditDate: tick,
    usrBackDateDays:
      tick && user.usrBackDateDays !== null && user.usrBackDateDays !== undefined
        ? Number(user.usrBackDateDays)
        : null,
  };
}
