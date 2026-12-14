import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { StatutoryService } from 'src/common/posting/statutory.service';
import { AppSettingValueService } from 'src/modules/settings/appSettings/app-setting-value.service';
import type { AppSettingEffectiveItem } from 'src/modules/settings/appSettings/types/app-settings-api.types';
import { throwInventoryBadRequest } from 'src/common/utils/module-service.utils';
import { ItemErrorCode } from './types/item-error-codes';
import type { SaveItemCompositeDto } from './dto/save-item-composite.dto';

/**
 * Item master review point 1 (user 2026-11-23, option 1 "our own table"): a saved
 * item's HSN / SAC code is checked against the GST list in fixed.hsn_master (the
 * GST portal's HSN_SAC.xlsx, migration 20261123120000) and against the digits GST
 * asks of the company (rule 46 by turnover class, StatutoryService.hsnDigits; or
 * inventory.hsn_min_length when that asks more).
 *
 * inventory.hsn_check decides what a miss does:
 *   OFF   nothing;
 *   WARN  refused with `confirmable: true` until the request says
 *         item_hsn_confirmed — the item card asks "Save anyway?" and re-posts;
 *   BLOCK refused, `confirmable: false`: the code must be fixed.
 * Only a code the request sends is checked (a group / category default is the
 * admin's own), and only on /items/create (saveComposite), the one route that
 * saves an item.
 */
export const HSN_CHECK_SETTING_KEY = 'inventory.hsn_check';
export const HSN_MIN_LENGTH_SETTING_KEY = 'inventory.hsn_min_length';
export const HSN_CHECK_MODES = ['OFF', 'WARN', 'BLOCK'] as const;
export type HsnCheckMode = (typeof HSN_CHECK_MODES)[number];
export const DEFAULT_HSN_CHECK_MODE: HsnCheckMode = 'WARN';

export interface HsnProblem {
  code: ItemErrorCode.HSN_NOT_IN_LIST | ItemErrorCode.HSN_TOO_SHORT;
  message: string;
}

/** inventory.hsn_check as the resolver answers it; anything unknown = the default. */
export function resolveHsnCheckMode(effective: readonly AppSettingEffectiveItem[]): HsnCheckMode {
  const value = effective.find((e) => e.asdKey === HSN_CHECK_SETTING_KEY)?.value?.trim().toUpperCase();
  return (HSN_CHECK_MODES as readonly string[]).includes(value ?? '') ? (value as HsnCheckMode) : DEFAULT_HSN_CHECK_MODE;
}

/** The pure rule: what is wrong with `code`, given whether the list holds it and the digits asked. */
export function hsnProblem(code: string, inList: boolean, minDigits: number): HsnProblem | null {
  if (!inList) {
    return {
      code: ItemErrorCode.HSN_NOT_IN_LIST,
      message: `HSN / SAC ${code} is not in the GST HSN / SAC list.`,
    };
  }
  if (minDigits > 0 && code.length < minDigits) {
    return {
      code: ItemErrorCode.HSN_TOO_SHORT,
      message: `HSN / SAC ${code} has ${code.length} digits; this company must use at least ${minDigits}.`,
    };
  }
  return null;
}

/** What the company's HSN check asks (Item Import plan rev 2 P1-S): the mode and the digits. */
export interface HsnCheckRule {
  mode: HsnCheckMode;
  /** The law's digits for the company's turnover, or inventory.hsn_min_length when more. */
  minDigits: number;
}

/** The scope a check is judged in: the item's company, the branch its settings resolve at. */
export interface HsnCheckScope {
  companyId: string;
  branchId?: string | null;
  deviceId?: string | null;
  userId?: string | null;
}

/** The answer of the non-throwing check: the mode, and what is wrong (null = nothing, or OFF). */
export interface HsnCheckResult {
  mode: HsnCheckMode;
  problem: HsnProblem | null;
}

/** inventory.hsn_min_length as the resolver answers it (blank or not a number = 0). */
function ownMinLength(effective: readonly AppSettingEffectiveItem[]): number {
  const own = Number.parseInt(effective.find((e) => e.asdKey === HSN_MIN_LENGTH_SETTING_KEY)?.value ?? '0', 10);
  return Number.isNaN(own) ? 0 : own;
}

/** Today in India (the law rows are dated in IST). */
function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

@Injectable()
export class ItemHsnCheckService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly statutory: StatutoryService,
    private readonly appSettingValueService: AppSettingValueService,
  ) {}

  /** Refuses the save (400, field item_hsn_code) when the code fails the company's check. */
  async assertHsn(dto: SaveItemCompositeDto): Promise<void> {
    const code = (dto.item_hsn_code ?? '').trim();
    const companyId = dto.item_company_id || this.requestContext.getCompanyId();
    if (!code || !companyId) {
      return;
    }
    const { mode, problem } = await this.checkHsn(code, {
      companyId,
      branchId: dto.item_branch_id || this.requestContext.getWorkBranchId() || null,
      deviceId: this.requestContext.getDeviceId() ?? null,
      userId: this.requestContext.getUserId() ?? null,
    });
    if (!problem || (mode === 'WARN' && dto.item_hsn_confirmed === true)) {
      return;
    }
    throwInventoryBadRequest('HSN / SAC check', [
      {
        field: 'item_hsn_code',
        code: problem.code,
        message:
          mode === 'WARN'
            ? `${problem.message} Save anyway, or pick the right code from the list.`
            : `${problem.message} Pick the right code from the list.`,
        // WARN: the screen may ask and re-post with item_hsn_confirmed.
        confirmable: mode === 'WARN',
      },
    ]);
  }

  /**
   * Item Import plan rev 2 P1-S (II-04): the same check without throwing — the mode, and what is
   * wrong with `code` (null when nothing is, when the code is blank, or when the check is OFF).
   * assertHsn is this plus the refusal.
   */
  async checkHsn(code: string, scope: HsnCheckScope): Promise<HsnCheckResult> {
    const trimmed = code.trim();
    const effective = await this.effectiveOf(scope);
    const mode = resolveHsnCheckMode(effective);
    if (mode === 'OFF' || !trimmed) {
      return { mode, problem: null };
    }
    const rows = await this.prisma.$queryRaw<{ found: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM fixed.hsn_master WHERE hsn_code = ${trimmed} AND hsn_is_active) AS found`;
    const { digits } = await this.statutory.hsnDigits(scope.companyId, istToday());
    const minDigits = Math.max(digits ?? 0, ownMinLength(effective));
    return { mode, problem: hsnProblem(trimmed, rows[0]?.found === true, minDigits) };
  }

  /**
   * For many codes at once (an import): the company's rule, read once. Pair it with
   * `codesInList` and the pure `hsnProblem` — one query for a whole file, not one per row.
   */
  async ruleFor(scope: HsnCheckScope): Promise<HsnCheckRule> {
    const effective = await this.effectiveOf(scope);
    const mode = resolveHsnCheckMode(effective);
    if (mode === 'OFF') {
      return { mode, minDigits: 0 };
    }
    const { digits } = await this.statutory.hsnDigits(scope.companyId, istToday());
    return { mode, minDigits: Math.max(digits ?? 0, ownMinLength(effective)) };
  }

  /** Which of `codes` the GST list holds (active rows), in one query. */
  async codesInList(codes: readonly string[]): Promise<Set<string>> {
    const wanted = [...new Set(codes.map((c) => c.trim()).filter((c) => c !== ''))];
    if (wanted.length === 0) {
      return new Set();
    }
    const rows = await this.prisma.$queryRaw<{ code: string }[]>`
      SELECT DISTINCT hsn_code AS code FROM fixed.hsn_master
       WHERE hsn_code = ANY(${wanted}::text[]) AND hsn_is_active`;
    return new Set(rows.map((row) => row.code));
  }

  private effectiveOf(scope: HsnCheckScope): Promise<AppSettingEffectiveItem[]> {
    return this.appSettingValueService.resolveEffective({
      companyId: scope.companyId,
      branchId: scope.branchId || undefined,
      deviceId: scope.deviceId ?? undefined,
      userId: scope.userId ?? undefined,
    });
  }
}
