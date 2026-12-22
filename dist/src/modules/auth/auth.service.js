"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var AuthService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = exports.MIN_NEW_PASSWORD_LENGTH = exports.LEGACY_LOGIN_APP_VERSION_FIELD = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const node_crypto_1 = require("node:crypto");
const node_util_1 = require("node:util");
const request_context_service_1 = require("../../common/request-context/request-context.service");
const secret_hash_utils_1 = require("../../common/utils/secret-hash.utils");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const auth_epoch_service_1 = require("../app-version/services/auth-epoch.service");
const build_policy_service_1 = require("../app-version/services/build-policy.service");
const client_tracking_service_1 = require("../app-version/services/client-tracking.service");
const audit_log_service_1 = require("../audit-log/audit-log.service");
const clock_service_1 = require("../clock/clock.service");
const user_administration_enum_1 = require("../settings/userAdministration/types/user-administration.enum");
const business_day_1 = require("../txn-date/business-day");
const device_audit_helper_1 = require("../fixed/device-list-master/device-audit.helper");
const auth_session_service_1 = require("./auth-session.service");
const token_service_1 = require("./token.service");
const auth_error_codes_1 = require("./types/auth-error-codes");
const scryptAsync = (0, node_util_1.promisify)(node_crypto_1.scrypt);
const SESSION_TOKEN_MAX_LENGTH = 200;
exports.LEGACY_LOGIN_APP_VERSION_FIELD = 'auth.login.app_version';
exports.MIN_NEW_PASSWORD_LENGTH = 4;
const PASSWORD_AUDIT_SCREEN_NAME = 'User Administration';
const PASSWORD_AUDIT_TABLE_NAME = 'user_master';
let AuthService = AuthService_1 = class AuthService {
    tokenService;
    authSessionService;
    prisma;
    requestContextService;
    clientTracking;
    buildPolicy;
    authEpoch;
    auditLogService;
    clock;
    logger = new common_1.Logger(AuthService_1.name);
    constructor(tokenService, authSessionService, prisma, requestContextService, clientTracking, buildPolicy, authEpoch, auditLogService, clock) {
        this.tokenService = tokenService;
        this.authSessionService = authSessionService;
        this.prisma = prisma;
        this.requestContextService = requestContextService;
        this.clientTracking = clientTracking;
        this.buildPolicy = buildPolicy;
        this.authEpoch = authEpoch;
        this.auditLogService = auditLogService;
        this.clock = clock;
    }
    async login(loginAuthDto, requestMetadata = { userAgent: null, appVersion: null }) {
        const client = requestMetadata.client ?? null;
        const platform = client?.platform ?? this.resolveLoginChannel(loginAuthDto.device_type);
        this.buildPolicy.assertClientBuild(platform, client?.build ?? null);
        const user = await this.findLoginUser(loginAuthDto.usrLoginName);
        if (!user) {
            await this.logUnmatchedLoginName(loginAuthDto.usrLoginName, loginAuthDto.device_type);
            throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('Invalid credentials', 'credentials', auth_error_codes_1.AuthErrorCode.INVALID_CREDENTIALS));
        }
        const blocked = this.loginBlock(user, loginAuthDto.device_type);
        const isPasswordValid = await this.verifyPassword(loginAuthDto.usrPassword, user.usrPasswordHash);
        if (!isPasswordValid) {
            this.logger.warn(`Login rejected for '${user.usrLoginName}' (${user.usrId}): password mismatch` +
                (blocked ? ` (and ${blocked.reason}).` : '.'));
            if (!blocked) {
                try {
                    await this.incrementFailedLogin(user.usrId);
                }
                catch (error) {
                    this.logger.warn(`Skipping failed login count update for user ${user.usrId}: ${this.describeError(error)}`);
                }
            }
            throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('Invalid credentials', 'credentials', auth_error_codes_1.AuthErrorCode.INVALID_CREDENTIALS));
        }
        if (blocked) {
            this.logger.warn(`Login refused for '${user.usrLoginName}' (${user.usrId}): password right, ${blocked.reason}.`);
            throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)(blocked.message, 'credentials', blocked.code, blocked.extra));
        }
        const isWebDevice = loginAuthDto.device_type?.toLowerCase() === 'web';
        let device = null;
        if (loginAuthDto.device_id || isWebDevice) {
            try {
                device = await this.findAndUpdateDeviceOnLogin(loginAuthDto.device_id, user, {
                    deviceType: loginAuthDto.device_type,
                });
            }
            catch (error) {
                this.logger.warn(`Login for '${user.usrLoginName}' (${user.usrId}) continues without a device: ${this.describeError(error)}`);
            }
        }
        let clockStop = null;
        if (this.clock) {
            const isSuperAdmin = user.usrType === user_administration_enum_1.UserType.SUPER_ADMIN;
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
        const sessionScope = {
            branch_id: device?.devBranchId ?? null,
            device_id: device?.devId ?? null,
            ep: this.authEpoch.current(),
            platform,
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
        await this.authSessionService.storeTokenSession(issuedAccessToken.token, issuedAccessToken.payload, issuedRefreshToken.token);
        try {
            await this.updateUserOnLogin(user.usrId);
        }
        catch (error) {
            this.logger.warn(`Skipping user login timestamp update for user ${user.usrId}: ${this.describeError(error)}`);
        }
        try {
            await this.saveUserLoginSession(user, loginAuthDto, issuedAccessToken, issuedRefreshToken, requestMetadata);
        }
        catch (error) {
            this.logger.warn(`Skipping user login session persistence for user ${user.usrId}: ${this.describeError(error)}`);
        }
        const response = {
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
            ...dateRightOf(user),
            serverTime: (0, business_day_1.istIso)(Date.now()),
            clockStop,
        };
        if (loginAuthDto.app_version !== undefined && loginAuthDto.app_version !== null) {
            this.clientTracking.legacyField(exports.LEGACY_LOGIN_APP_VERSION_FIELD, requestMetadata.client);
        }
        const appUpdate = await this.clientTracking.onLogin({
            client: requestMetadata.client,
            userId: user.usrId,
            userName: user.usrLoginName,
            companyId: user.usrCompanyId ?? null,
            branchId: device?.devBranchId ?? user.usrBranchId ?? null,
            ip: this.requestContextService.getIpAddress(),
        });
        if (this.clock) {
            void this.clock.raiseMark('LOGIN');
        }
        return appUpdate ? { ...response, appUpdate } : response;
    }
    async refresh(refreshToken, client = null) {
        const refreshPayload = this.tokenService.verifyRefreshToken(refreshToken);
        this.authEpoch.assertTokenEpoch(refreshPayload.ep, 'refresh');
        this.buildPolicy.assertClientBuild(client?.platform ?? refreshPayload.platform ?? null, client?.build ?? null);
        await this.authSessionService.assertRefreshTokenIsActive(refreshToken, refreshPayload);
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
                usrEditDate: true,
                usrBackDateDays: true,
            },
        });
        if (!user) {
            throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('User is no longer active', 'refresh_token', auth_error_codes_1.AuthErrorCode.USER_INACTIVE));
        }
        const mustChangePassword = refreshPayload.pwc === true && user.usrMustChangePassword === true;
        const issuedAccessToken = this.tokenService.signAccessToken({
            sub: refreshPayload.sub,
            user_name: refreshPayload.user_name,
            sid: refreshPayload.sid,
            user_type: user.usrType ?? null,
            company_id: user.usrCompanyId ?? null,
            branch_id: refreshPayload.branch_id,
            device_id: refreshPayload.device_id,
            ep: refreshPayload.ep ?? 0,
            platform: refreshPayload.platform ?? null,
            ...(mustChangePassword ? { pwc: true } : {}),
        });
        await this.authSessionService.storeTokenSession(issuedAccessToken.token, issuedAccessToken.payload, refreshToken);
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
            ...dateRightOf(user),
            serverTime: (0, business_day_1.istIso)(Date.now()),
            clockStop: null,
        };
    }
    async changePassword(dto) {
        const usrId = this.requestContextService.getUserId();
        if (!usrId) {
            throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('Missing or invalid Authorization header', 'authorization', auth_error_codes_1.AuthErrorCode.AUTHORIZATION_MISSING));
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
            throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('User is no longer active', 'authorization', auth_error_codes_1.AuthErrorCode.USER_INACTIVE));
        }
        if (!(await this.verifyPassword(dto.currentPassword, user.usrPasswordHash))) {
            this.noteWrongCurrentPassword(user);
            throw new common_1.BadRequestException((0, auth_error_codes_1.authErrorBody)('The current password is wrong', 'currentPassword', auth_error_codes_1.AuthErrorCode.CURRENT_PASSWORD_WRONG));
        }
        if (dto.newPassword.trim().length < exports.MIN_NEW_PASSWORD_LENGTH) {
            throw new common_1.BadRequestException((0, auth_error_codes_1.authErrorBody)(`The new password needs at least ${exports.MIN_NEW_PASSWORD_LENGTH} characters`, 'newPassword', auth_error_codes_1.AuthErrorCode.NEW_PASSWORD_TOO_SHORT));
        }
        if (await this.verifyPassword(dto.newPassword, user.usrPasswordHash)) {
            throw new common_1.BadRequestException((0, auth_error_codes_1.authErrorBody)('The new password is the same as the current one', 'newPassword', auth_error_codes_1.AuthErrorCode.NEW_PASSWORD_SAME));
        }
        const newHash = await (0, secret_hash_utils_1.hashSecret)(dto.newPassword);
        const now = new Date();
        await this.prisma.$transaction(async (tx) => {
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
                throw new common_1.BadRequestException((0, auth_error_codes_1.authErrorBody)('The current password is wrong', 'currentPassword', auth_error_codes_1.AuthErrorCode.CURRENT_PASSWORD_WRONG));
            }
            await this.auditLogService.logEntityChange({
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
            }, tx);
        });
        return {
            usrId,
            usrPasswordChangedOn: now.toISOString(),
            usrMustChangePassword: false,
        };
    }
    noteWrongCurrentPassword(user) {
        this.logger.warn(`Change password refused for '${user.usrLoginName}' (${user.usrId}): current password mismatch.`);
    }
    async findLoginUser(userName) {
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
    loginBlock(user, deviceType) {
        if (user.usrIsDeleted || !user.usrIsActive) {
            return {
                code: auth_error_codes_1.AuthErrorCode.USER_INACTIVE,
                message: 'This account is not active',
                reason: user.usrIsDeleted ? 'user is deleted' : 'user is inactive',
                extra: {},
            };
        }
        if (user.usrIsLocked) {
            return {
                code: auth_error_codes_1.AuthErrorCode.USER_LOCKED,
                message: 'This account is locked',
                reason: 'user is locked',
                extra: {},
            };
        }
        const channel = this.resolveLoginChannel(deviceType);
        const open = channel === 'web'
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
            code: auth_error_codes_1.AuthErrorCode.CHANNEL_DISABLED,
            message: channel
                ? `${channel[0].toUpperCase()}${channel.slice(1)} login is not allowed for this account`
                : 'This account may not log in from any kind of device',
            reason: channel ? `${channel} login is disabled` : 'all login channels are disabled',
            extra: channel ? { channel } : {},
        };
    }
    resolveLoginChannel(deviceType) {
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
        return 'desktop';
    }
    async logUnmatchedLoginName(userName, deviceType) {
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
                this.logger.warn(`Login rejected: no user named '${normalizedUserName}' (device type '${channel}').`);
                return;
            }
            const reasons = [];
            if (candidate.usrIsDeleted)
                reasons.push('user is deleted');
            if (!candidate.usrIsActive)
                reasons.push('user is inactive');
            if (candidate.usrIsLocked)
                reasons.push('user is locked');
            if (channel === 'web' && !candidate.usrWebLogin)
                reasons.push('web login is disabled');
            if (channel === 'desktop' && !candidate.usrDesktopLogin)
                reasons.push('desktop login is disabled');
            if (channel === 'mobile' && !candidate.usrMobileLogin)
                reasons.push('mobile login is disabled');
            if (channel === 'unspecified' &&
                !candidate.usrWebLogin &&
                !candidate.usrDesktopLogin &&
                !candidate.usrMobileLogin)
                reasons.push('all login channels are disabled');
            this.logger.warn(`Login rejected for '${normalizedUserName}' (${candidate.usrId}, device type '${channel}'): ` +
                `${reasons.length ? reasons.join(', ') : 'user did not match the login filter'}.`);
        }
        catch (error) {
            this.logger.warn(`Login rejected for '${normalizedUserName}': reason lookup failed: ${this.describeError(error)}`);
        }
    }
    async findAndUpdateDeviceOnLogin(deviceUid, user, opts = {}) {
        const now = new Date();
        const ip = this.requestContextService.getIpAddress();
        const resolvedType = opts.deviceType ?? 'Desktop';
        const lookupUid = resolvedType.toLowerCase() === 'web' ? `web:${user.usrId}` : deviceUid;
        if (!lookupUid) {
            throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('Device not registered', 'device_id', auth_error_codes_1.AuthErrorCode.DEVICE_NOT_REGISTERED));
        }
        const isWeb = resolvedType.toLowerCase() === 'web';
        const isDesktopOrMobile = this.resolveLoginChannel(resolvedType) !== 'web';
        if (isWeb) {
            const webDevices = await this.prisma.deviceMaster.findMany({
                where: {
                    devUserId: user.usrId,
                    devDeviceType: { equals: 'Web', mode: 'insensitive' },
                },
                orderBy: [{ devLastLogin: { sort: 'desc', nulls: 'last' } }, { devCreatedOn: 'desc' }],
            });
            if (webDevices.length === 0) {
                throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('Device not registered. Please contact administrator.', 'device_id', auth_error_codes_1.AuthErrorCode.DEVICE_NOT_REGISTERED));
            }
            const usableDevices = webDevices.filter((candidate) => !candidate.devIsBlocked && candidate.devIsActive && !candidate.devIsDeleted);
            if (usableDevices.length === 0) {
                const blockedDevice = webDevices.find((candidate) => candidate.devIsBlocked);
                if (blockedDevice) {
                    this.logger.warn(`Web login rejected for user ${user.usrId}: device ${blockedDevice.devDeviceUid} is blocked.`);
                    const blockedMessage = this.describeBlockedDevice(blockedDevice);
                    throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)(blockedMessage, 'device_id', auth_error_codes_1.AuthErrorCode.DEVICE_BLOCKED));
                }
                this.logger.warn(`Web login rejected for user ${user.usrId}: no active web device among ` +
                    `${webDevices.map((candidate) => candidate.devDeviceUid).join(', ')}.`);
                throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('Device is not available. Please contact administrator.', 'device_id', auth_error_codes_1.AuthErrorCode.DEVICE_UNAVAILABLE));
            }
            const webDevice = usableDevices.find((candidate) => candidate.devDeviceUid === lookupUid) ?? usableDevices[0];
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
            throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('Device not registered. Please contact administrator.', 'device_id', auth_error_codes_1.AuthErrorCode.DEVICE_NOT_REGISTERED));
        }
        if (isDesktopOrMobile) {
            if (existing.devIsBlocked) {
                this.logger.warn(`Login rejected for user ${user.usrId}: device ${existing.devDeviceUid} is blocked.`);
                const blockedMessage = this.describeBlockedDevice(existing);
                throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)(blockedMessage, 'device_id', auth_error_codes_1.AuthErrorCode.DEVICE_BLOCKED));
            }
            if (!existing.devIsActive || existing.devIsDeleted) {
                this.logger.warn(`Login rejected for user ${user.usrId}: device ${existing.devDeviceUid} is inactive or deleted.`);
                throw new common_1.UnauthorizedException((0, auth_error_codes_1.authErrorBody)('Device is not available. Please contact administrator.', 'device_id', auth_error_codes_1.AuthErrorCode.DEVICE_UNAVAILABLE));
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
    async auditDeviceMovedByLogin(before, after, user) {
        const moved = before.devCompanyId !== after.devCompanyId ||
            before.devBranchId !== after.devBranchId ||
            before.devDeviceType !== after.devDeviceType;
        if (!moved) {
            return;
        }
        try {
            await this.auditLogService.logEntityChange({
                action: 'update',
                tableName: device_audit_helper_1.DEVICE_AUDIT_TABLE_NAME,
                screenName: device_audit_helper_1.DEVICE_AUDIT_SCREEN_NAME,
                screenType: 'master',
                pk: after.devId,
                displayName: (0, device_audit_helper_1.deviceAuditDisplayName)(after),
                originalRecord: (0, device_audit_helper_1.toDeviceAuditRecord)(before),
                modifiedRecord: (0, device_audit_helper_1.toDeviceAuditRecord)(after),
                userId: user.usrId,
                ...(after.devBranchId ? { branchId: after.devBranchId } : {}),
                notes: `Device moved by the login of ${user.usrLoginName}`,
            });
        }
        catch (error) {
            this.logger.warn(`Device ${after.devDeviceUid} moved by the login of ${user.usrLoginName}; the audit row was not written: ${this.describeError(error)}`);
        }
    }
    describeBlockedDevice(device) {
        const reason = device.devBlockReason?.trim();
        return reason ? reason : 'Device is blocked. Please contact administrator.';
    }
    async updateUserOnLogin(usrId) {
        await this.prisma.userMaster.update({
            where: { usrId },
            data: {
                usrLastLoginOn: new Date(),
                usrFailedLoginCount: 0,
            },
        });
    }
    async incrementFailedLogin(usrId) {
        await this.prisma.userMaster.update({
            where: { usrId },
            data: {
                usrFailedLoginCount: { increment: 1 },
                usrLastFailedLoginOn: new Date(),
            },
        });
    }
    async verifyPassword(plainPassword, storedPassword) {
        try {
            const [algorithm, salt, hashHex] = storedPassword.split('$');
            if (algorithm !== 'scrypt' || !salt || !hashHex) {
                return false;
            }
            const storedHashBuffer = Buffer.from(hashHex, 'hex');
            if (storedHashBuffer.length === 0) {
                return false;
            }
            const computedHashBuffer = (await scryptAsync(plainPassword, salt, storedHashBuffer.length));
            if (computedHashBuffer.length !== storedHashBuffer.length) {
                return false;
            }
            return (0, node_crypto_1.timingSafeEqual)(computedHashBuffer, storedHashBuffer);
        }
        catch {
            return false;
        }
    }
    async saveUserLoginSession(user, loginAuthDto, issuedAccessToken, issuedRefreshToken, requestMetadata) {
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
    normalizeSessionToken(token) {
        if (token.length <= SESSION_TOKEN_MAX_LENGTH) {
            return token;
        }
        return `sha256:${(0, node_crypto_1.createHash)('sha256').update(token).digest('hex')}`;
    }
    describeError(error) {
        if (error instanceof Error && error.message.trim()) {
            return error.message.trim();
        }
        return 'unknown error';
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = AuthService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(8, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [token_service_1.TokenService,
        auth_session_service_1.AuthSessionService,
        prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        client_tracking_service_1.ClientTrackingService,
        build_policy_service_1.BuildPolicyService,
        auth_epoch_service_1.AuthEpochService,
        audit_log_service_1.AuditLogService,
        clock_service_1.ClockService])
], AuthService);
function rateLockOf(user) {
    return {
        usrEditRate: user.usrEditRate === true,
        usrMaxDiscPerc: user.usrMaxDiscPerc === null || user.usrMaxDiscPerc === undefined
            ? null
            : new client_1.Prisma.Decimal(user.usrMaxDiscPerc).toFixed(2),
    };
}
function dateRightOf(user) {
    const tick = user.usrEditDate === true;
    return {
        usrEditDate: tick,
        usrBackDateDays: tick && user.usrBackDateDays !== null && user.usrBackDateDays !== undefined
            ? Number(user.usrBackDateDays)
            : null,
    };
}
//# sourceMappingURL=auth.service.js.map