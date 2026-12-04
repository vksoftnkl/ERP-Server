import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { DEFAULT_ACTOR } from 'src/common/utils/module-service.utils';
import { AppSettingValueService } from '../../settings/appSettings/app-setting-value.service';
import { loadRights, type SalesRight, NO_RIGHTS } from './sales.guards';
import { readSalesSettings, type SalesSettings } from './sales.settings';
import type { RightsBlock } from './types/posting.types';
import { DAY_CUTOFF_KEY, normalizeCutoff } from '../../txn-date/business-day';
import { businessDateNow } from '../../till/till-dates';

/**
 * What every sales verb needs before it touches a row: WHO is calling, WHAT
 * the company has configured, and WHICH of the four `user_menus` flags the
 * caller holds on this screen.
 *
 * Resolved ONCE per request and handed down, so the guards, the leg builder
 * and the response all see the same settings — a post whose discount cap
 * changed halfway through would be a genuinely confusing bug.
 */
export interface SalesCallContext {
  userId: string;
  /** What audit columns get: the user id, or the nil actor when unauthenticated. */
  actor: string;
  /**
   * What the TEXT `*_modified_by` columns get (sb_modified_by, so_modified_by):
   * the login name, the same text `/create` stores from `sbCreatedBy`. Falls
   * back to `actor` when the id names no user. Never write it to a uuid column.
   */
  actorName: string;
  settings: SalesSettings;
  /** `accounts.cogs_mode` — PERPETUAL writes the COGS pair, PERIODIC does not. */
  cogsMode: 'PERPETUAL' | 'PERIODIC';
  rights: RightsBlock;
  /**
   * Txn date rule P0 §4.4: the shop's business day for this company / branch, 'YYYY-MM-DD' —
   * (now in Asia/Kolkata) − till.day_cutoff, read once per request. Every sales "today" (the
   * backdate check, a default document date, a cancel / void date) uses it, never the UTC day.
   */
  businessToday: string;
}

@Injectable()
export class SalesContextService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly appSettings: AppSettingValueService,
  ) {}

  /** The caller's id, or the nil actor. Never null: every audit column wants one. */
  actor(): string {
    return this.requestContext.getUserId() ?? DEFAULT_ACTOR;
  }

  /**
   * The caller's login name (`user_master.usr_login_name`) for a text audit
   * column, or `actor()` when there is no such user — see SalesCallContext.
   */
  async actorName(client?: Prisma.TransactionClient): Promise<string> {
    return loginNameOf(client ?? this.prisma, this.requestContext.getUserId());
  }

  async resolve(
    scope: { companyId: string; branchId: string; deviceId?: string | null },
    menuId: number,
    client?: Prisma.TransactionClient,
  ): Promise<SalesCallContext> {
    const userId = this.requestContext.getUserId();
    const effective = await this.appSettings.resolveEffective({
      companyId: scope.companyId,
      branchId: scope.branchId,
      deviceId: isUuid(scope.deviceId) ? scope.deviceId : null,
      userId: isUuid(userId) ? userId : null,
    });
    const settings = readSalesSettings(effective);
    const cogs = (effective.find((i) => i.asdKey === 'accounts.cogs_mode')?.value ?? '')
      .trim()
      .toUpperCase();

    const rights = isUuid(userId)
      ? await loadRights(client ?? this.prisma, userId, menuId)
      : { ...NO_RIGHTS };
    const cutoff = normalizeCutoff(effective.find((i) => i.asdKey === DAY_CUTOFF_KEY)?.value ?? null);

    return {
      userId: userId ?? DEFAULT_ACTOR,
      actor: userId ?? DEFAULT_ACTOR,
      actorName: await loginNameOf(client ?? this.prisma, userId),
      settings,
      cogsMode: cogs === 'PERIODIC' ? 'PERIODIC' : 'PERPETUAL',
      rights,
      businessToday: await businessDateNow(client ?? this.prisma, cutoff),
    };
  }

  /** Settings alone, for a save that checks no rights. */
  async settings(
    companyId: string,
    branchId: string,
    deviceId?: string | null,
  ): Promise<SalesSettings> {
    const effective = await this.appSettings.resolveEffective({
      companyId,
      branchId,
      deviceId: isUuid(deviceId) ? deviceId : null,
      userId: null,
    });
    return readSalesSettings(effective);
  }

  /** One raw setting value (any key, any module) through the same resolver. */
  async setting(companyId: string, branchId: string, key: string): Promise<string | null> {
    const effective = await this.appSettings.resolveEffective({
      companyId,
      branchId,
      deviceId: null,
      userId: null,
    });
    return effective.find((i) => i.asdKey === key)?.value ?? null;
  }

  /** Several raw setting values (any key, any module) through one resolve. */
  async values(
    companyId: string,
    branchId: string,
    deviceId: string | null | undefined,
    keys: readonly string[],
  ): Promise<Record<string, string | null>> {
    const effective = await this.appSettings.resolveEffective({
      companyId,
      branchId,
      deviceId: isUuid(deviceId) ? deviceId : null,
      userId: null,
    });
    return Object.fromEntries(
      keys.map((k) => [k, effective.find((i) => i.asdKey === k)?.value ?? null]),
    );
  }

  /** Every flag, for a `/get` that resolves no settings. */
  async rights(menuId: number, client?: Prisma.TransactionClient): Promise<RightsBlock> {
    const userId = this.requestContext.getUserId();
    if (!isUuid(userId)) {
      return { ...NO_RIGHTS };
    }
    // Returned whole. Re-listing the keys here is what dropped `retender` from
    // every /get: loadRights already reads all five, and a second list of them
    // is a second place to forget one.
    return loadRights(client ?? this.prisma, userId, menuId);
  }

  hasRight(ctx: SalesCallContext, right: SalesRight): boolean {
    return ctx.rights[right] === true;
  }
}

async function loginNameOf(
  client: Prisma.TransactionClient,
  userId: string | null,
): Promise<string> {
  if (!isUuid(userId)) {
    return userId ?? DEFAULT_ACTOR;
  }
  const user = await client.userMaster.findUnique({
    where: { usrId: userId },
    select: { usrLoginName: true },
  });
  return user?.usrLoginName.trim() || userId;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(v: string | null | undefined): v is string {
  return !!v && UUID.test(v);
}
