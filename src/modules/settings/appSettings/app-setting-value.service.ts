import { Injectable } from '@nestjs/common';
import { AppSettingDef, AppSettingValue, Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { AuditLogService, deviceDisplayName } from '../../audit-log/audit-log.service';
import {
  DEFAULT_ACTOR,
  SettingsWriteClient,
  normalizeNullableString,
  resolveActor,
  throwOnUniqueConstraintError,
  throwSettingsBadRequest,
  throwSettingsConflict,
  throwSettingsNotFound,
  toNullableNumber,
  throwUnprocessable,
} from 'src/common/utils/module-service.utils';
import { SaveAppSettingValueDto } from './dto/save-app-setting-value.dto';
import {
  BULK_GODOWN_SETTING_KEY,
  EMPTY_BAG_ITEM_SETTING_KEY,
  GRN_UNKNOWN_SUPPLIER_SETTING_KEY,
  SHIFT1_START_KEY,
  SHIFT2_START_KEY,
  isScopeWithinMax,
  isShiftStartKey,
  keyRuleErrors,
  normalizeKeyedValue,
  shiftOrderOk,
  shiftTimeErrors,
  toAllowedValues,
  validateSettingValue,
} from './app-settings.validation';
import {
  APP_SETTING_SCOPE_ID_FIELD,
  APP_SETTING_SCOPE_ID_FIELDS,
  AppSettingDataType,
  AppSettingEffectiveItem,
  AppSettingResolveScope,
  AppSettingScope,
  AppSettingSource,
  AppSettingScopeIdField,
  AppSettingScopeTarget,
  AppSettingValueDeleteResult,
  AppSettingValuePayload,
  AppSettingsErrorDetail,
} from './types/app-settings-api.types';
import { AppSettingsErrorCode } from './types/app-settings-error-codes';
import { placeholderIdOf } from '../../purchase/common/purchase-unknown-supplier';
import { isAutoBarcodeKey } from '../../Inventory/barcode-series/barcode-series.rules';
import {
  BarcodeSeriesService,
  BarcodeSettingsSave,
} from '../../Inventory/barcode-series/barcode-series.service';

/**
 * One row of `public.fn_app_settings_effective`, verbatim.
 *
 * The `out_` prefixes are the function's own output parameter names — a SQL
 * function whose OUT columns are called `asd_key` cannot also read `asd_key`
 * from its tables without ambiguity, so they are prefixed at the source and
 * unprefixed here in `toEffectiveItem`.
 */
interface AppSettingEffectiveRow {
  out_asd_id: string;
  out_asd_key: string;
  out_asd_module: string;
  out_asd_group: string;
  out_asd_data_type: string;
  out_asd_default_value: string | null;
  out_asd_allowed_values: unknown;
  out_asd_min_value: Prisma.Decimal | null;
  out_asd_max_value: Prisma.Decimal | null;
  out_asd_max_scope: string;
  out_asd_label: string;
  out_asd_description: string | null;
  out_asd_sort_order: number;
  out_asd_needs_relogin: boolean;
  // Null throughout when the catalog default stands.
  out_asv_id: string | null;
  out_asv_scope: string | null;
  out_asv_company_id: string | null;
  out_asv_branch_id: string | null;
  out_asv_device_id: string | null;
  out_asv_user_id: string | null;
  out_asv_value: string | null;
  out_asv_remarks: string | null;
  out_asv_sync_date: Date | null;
  out_asv_created_on: Date | null;
  out_asv_created_by: string | null;
  out_asv_modified_on: Date | null;
  out_asv_modified_by: string | null;
  out_effective_value: string | null;
  out_source: string;
}

/** Meat shop step 1: the target a shift time was written or reset at. */
interface ShiftTarget {
  scope: AppSettingScope;
  companyId: string | null;
  branchId: string | null;
}

/** One place the shift pair is judged at: the ids the resolver takes, and its name for the refusal. */
interface ShiftPlace {
  scope: string;
  companyId: string | null;
  branchId: string | null;
  name: string | null;
}

const APP_SETTING_VALUE_TABLE_NAME = 'app setting value';
const APP_SETTING_VALUE_AUDIT_SCREEN_NAME = 'App Settings';

// One save is one transaction over the whole array, and each entry reads the
// catalog and its scope target before it writes — room for a page of settings
// without the 5s default cutting a legitimate batch short.
const APP_SETTING_VALUE_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

// Which master each scope's id points into, for the existence check the FK
// makes too — the FK answers 23503 naming a constraint, this answers 400 naming
// the field the caller sent.
const SCOPE_ID_LABEL: Record<AppSettingScopeIdField, string> = {
  asvCompanyId: 'company',
  asvBranchId: 'branch',
  asvDeviceId: 'device',
  asvUserId: 'user',
};

/**
 * Writes over `public.app_setting_value` — the OVERRIDES — plus the read that
 * answers what a setting actually comes to for one caller.
 *
 * A row exists here only where somebody changed something. Four things follow
 * from that, and they are the whole shape of this service:
 *
 *  - **Saving takes an ARRAY**, in one transaction. A settings screen saves a
 *    page of boxes, and all-or-nothing is the only answer a screen can act on:
 *    a half-applied page would leave the client unable to say which half took.
 *  - **Saving is an upsert**, keyed on (setting, scope target) rather than on
 *    an id. That is what ux_asv_scope_target means by "one row per target", and
 *    it is what a settings screen means by Save: the second save of the same
 *    box moves the row it wrote the first time instead of colliding with it.
 *  - **Resetting is a DELETE**, never a write of the default. The row goes and
 *    the layer above takes over again; writing the default value instead would
 *    freeze today's default into a permanent override that stops tracking it.
 *  - **Reading goes to `fn_app_settings_effective`**, not to a merge written
 *    here. The precedence lives in one place so the client and the server-side
 *    rules cannot drift apart.
 */
@Injectable()
export class AppSettingValueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly requestContextService: RequestContextService,
    private readonly barcodeSeries?: BarcodeSeriesService,
  ) {}

  /**
   * Save a batch of overrides — the write path, and the only one.
   *
   * The payload is an ARRAY because a settings screen saves a page of boxes
   * rather than one box, and the whole array is ONE transaction: one bad entry
   * saves none of them, so a page can never be left half-applied with the
   * client unable to say which half took.
   *
   * Entries are independent otherwise — each creates (no `asvId`, upsert on its
   * scope target) or edits in place (`asvId`) by its own rules — and two
   * entries naming the same target are the second one winning, the same answer
   * as saving twice. Errors name the entry they came from (`data[2].asvValue`).
   */
  async save(saveDtos: SaveAppSettingValueDto[]): Promise<AppSettingValuePayload[]> {
    const startedAt = Date.now();
    return this.prisma.$transaction(async (tx) => {
      const payloads: AppSettingValuePayload[] = [];
      const barcodes = this.barcodeSeries?.settingsSave(tx, startedAt);
      for (const [index, saveDto] of saveDtos.entries()) {
        payloads.push(await this.saveOne(tx, saveDto, index, barcodes));
      }
      // Barcode at print: first digits and length are judged as the whole page leaves them.
      await barcodes?.finish();
      // Meat shop step 1: the shift order is judged once the WHOLE page is written, so a save
      // that moves both times is judged on the pair it leaves, not on a half-way state.
      const shiftTargets = new Map<string, { target: ShiftTarget; index: number }>();
      for (const [index, payload] of payloads.entries()) {
        if (isShiftStartKey(payload.asvSettingKey)) {
          const target: ShiftTarget = {
            scope: payload.asvScope,
            companyId: payload.asvCompanyId,
            branchId: payload.asvBranchId,
          };
          shiftTargets.set(`${target.scope}:${target.companyId ?? target.branchId ?? ''}`, {
            target,
            index,
          });
        }
      }
      for (const { target, index } of shiftTargets.values()) {
        await this.ensureShiftOrder(tx, target, this.fieldPath(index, 'asvValue'));
      }
      return payloads;
    }, APP_SETTING_VALUE_TRANSACTION_OPTIONS);
  }

  private async saveOne(
    tx: SettingsWriteClient,
    saveDto: SaveAppSettingValueDto,
    index: number,
    barcodes?: BarcodeSettingsSave,
  ): Promise<AppSettingValuePayload> {
    try {
      return saveDto.asvId
        ? await this.updateValue(tx, saveDto, index, barcodes)
        : await this.upsertValue(tx, saveDto, index, barcodes);
    } catch (error: unknown) {
      // The read-then-write inside upsertValue is not atomic on its own; two
      // screens saving the same box at once end here, on ux_asv_scope_target.
      throwOnUniqueConstraintError<AppSettingsErrorDetail>(error, 'Override already exists', [
        {
          field: this.fieldPath(index, 'asvScope'),
          code: AppSettingsErrorCode.OVERRIDE_EXISTS,
          message:
            `An override for "${saveDto.asvSettingKey}" already exists on this ` +
            `${saveDto.asvScope} target`,
        },
      ]);
      throw error;
    }
  }

  /**
   * Reset — the override goes away and whatever the layer above says takes over
   * again.
   *
   * A soft delete IS the reset: ux_asv_scope_target is partial on
   * `asv_is_deleted = false`, so the slot is free for a new override the moment
   * this returns, and the deleted row stays as the record of what somebody once
   * set and when.
   */
  async softDelete(asvId: string): Promise<AppSettingValueDeleteResult> {
    const startedAt = Date.now();
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.appSettingValue.findFirst({
        where: { asvId, asvIsDeleted: false },
      });
      if (!existing) {
        this.throwNotFound(asvId);
      }
      // Pending GRNs S-A: a reset is a change of the placeholder too (to the layer above)
      if (existing.asvSettingKey === GRN_UNKNOWN_SUPPLIER_SETTING_KEY) {
        await this.ensureUnknownSupplierFree(tx, existing.asvValue, await this.unknownSupplierAbove(tx, existing.asvCompanyId),
                                             existing.asvCompanyId, 'asvId');
      }
      const barcodes = this.barcodeSeries?.settingsSave(tx, startedAt);
      await this.beforeBarcodeEntry(barcodes, existing, undefined, 'asvId');
      const actor = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
      const deleted = await tx.appSettingValue.update({
        where: { asvId },
        data: { asvIsDeleted: true, asvModifiedOn: new Date(), asvModifiedBy: actor },
      });
      // The audit vocabulary is insert / update / approve / cancel — a soft
      // delete is a 'cancel', the same word every other module uses for it.
      await this.auditOverride(tx, {
        action: 'cancel',
        before: existing,
        after: deleted,
        actor,
        notes: `Override reset to the ${existing.asvScope} layer above`,
      });
      await barcodes?.finish();
      // Meat shop step 1: a reset hands the time back to the layer above; the pair it leaves
      // must still be in order.
      if (isShiftStartKey(existing.asvSettingKey)) {
        await this.ensureShiftOrder(
          tx,
          {
            scope: existing.asvScope as AppSettingScope,
            companyId: existing.asvCompanyId,
            branchId: existing.asvBranchId,
          },
          'asvId',
        );
      }
      return { asvId, asvSettingKey: existing.asvSettingKey, deleted: true };
    }, APP_SETTING_VALUE_TRANSACTION_OPTIONS);
  }

  /**
   * Every live setting as it stands for one caller: the override row where one
   * matched, the catalog row where none did, and the value the two come to.
   *
   * This is the read path — what to DRAW and what to APPLY in one answer: the
   * label, type and bounds to render a control, `override.asvId` to edit or
   * reset it, and the scope it was set at, so a screen can say "40%, set on
   * this branch" and offer Reset.
   *
   * A setting resolving to nothing is still returned, with `value: null`: an
   * empty box has to be drawn before it can be filled.
   *
   * The precedence is `public.fn_app_settings_effective` — GLOBAL < COMPANY <
   * BRANCH < DEVICE < USER — which `fn_app_settings` is itself built on, so a
   * rule evaluated in SQL and the same rule evaluated in the client cannot
   * drift apart. Never reimplement the merge here.
   *
   * `client`: the caller's transaction, for a caller that already holds a connection.
   */
  async resolveEffective(
    scope: AppSettingResolveScope,
    client: Pick<Prisma.TransactionClient, '$queryRaw'> = this.prisma,
  ): Promise<AppSettingEffectiveItem[]> {
    const rows = await client.$queryRaw<AppSettingEffectiveRow[]>`
      SELECT *
      FROM public.fn_app_settings_effective(
        ${scope.companyId ?? null}::uuid,
        ${scope.branchId ?? null}::uuid,
        ${scope.deviceId ?? null}::uuid,
        ${scope.userId ?? null}::uuid)`;
    return rows.map((row) => this.toEffectiveItem(row));
  }

  /** Barcode at print: one of its three settings is about to be written (value undefined = reset). */
  private async beforeBarcodeEntry(
    barcodes: BarcodeSettingsSave | undefined,
    row: Pick<AppSettingValue, 'asvSettingKey' | 'asvScope' | 'asvCompanyId' | 'asvBranchId'>,
    value: string | null | undefined,
    field: string,
  ): Promise<void> {
    if (!isAutoBarcodeKey(row.asvSettingKey)) {
      return;
    }
    await barcodes?.entry(
      {
        key: row.asvSettingKey,
        scope: row.asvScope,
        companyId: row.asvCompanyId,
        branchId: row.asvBranchId,
      },
      value,
      field,
    );
  }

  private toEffectiveItem(row: AppSettingEffectiveRow): AppSettingEffectiveItem {
    return {
      asdId: row.out_asd_id,
      asdKey: row.out_asd_key,
      asdModule: row.out_asd_module,
      asdGroup: row.out_asd_group,
      asdLabel: row.out_asd_label,
      asdDescription: row.out_asd_description,
      asdDataType: row.out_asd_data_type as AppSettingDataType,
      asdDefaultValue: row.out_asd_default_value,
      asdAllowedValues: toAllowedValues(row.out_asd_allowed_values),
      asdMinValue: toNullableNumber(row.out_asd_min_value),
      asdMaxValue: toNullableNumber(row.out_asd_max_value),
      asdMaxScope: row.out_asd_max_scope as AppSettingScope,
      asdSortOrder: row.out_asd_sort_order,
      asdNeedsRelogin: row.out_asd_needs_relogin,
      source: row.out_source as AppSettingSource,
      value: row.out_effective_value,
      // Keyed on the id, not on the value: an override that blanks a setting
      // has a null value and must still come back as an override, or the screen
      // would offer no way to undo it.
      override:
        row.out_asv_id === null
          ? null
          : {
              asvId: row.out_asv_id,
              asvScope: row.out_asv_scope as AppSettingScope,
              asvCompanyId: row.out_asv_company_id,
              asvBranchId: row.out_asv_branch_id,
              asvDeviceId: row.out_asv_device_id,
              asvUserId: row.out_asv_user_id,
              asvValue: row.out_asv_value,
              asvRemarks: row.out_asv_remarks,
              asvSyncDate: row.out_asv_sync_date ? row.out_asv_sync_date.toISOString() : null,
              asvCreatedOn: row.out_asv_created_on!.toISOString(),
              asvCreatedBy: row.out_asv_created_by!,
              asvModifiedOn: row.out_asv_modified_on ? row.out_asv_modified_on.toISOString() : null,
              asvModifiedBy: row.out_asv_modified_by,
            },
    };
  }

  // Create the override, or move the one already sitting on this target. The
  // uniqueness read shares the batch's transaction, so an entry that finds no
  // row and the row it then writes cannot be separated by another save.
  private async upsertValue(
    tx: SettingsWriteClient,
    saveDto: SaveAppSettingValueDto,
    index: number,
    barcodes?: BarcodeSettingsSave,
  ): Promise<AppSettingValuePayload> {
    const asvSettingKey = this.requireField(saveDto.asvSettingKey, 'asvSettingKey', index);
    const asvScope = this.requireScope(saveDto.asvScope, index);
    const target = this.resolveTarget(asvScope, saveDto, index);
    const now = new Date();
    const actor = resolveActor(saveDto.asvCreatedBy, this.requestContextService.getUserId());
    const def = await this.loadWritableDef(tx, asvSettingKey, index);
    this.ensureScopeIsPermitted(asvScope, def, index);
    await this.ensureTargetExists(tx, target, index);
    const value = normalizeKeyedValue(def.asdKey, normalizeNullableString(saveDto.asvValue) ?? null);
    this.ensureValueIsAllowed(value, def, index);
    await this.ensureBulkGodown(tx, def.asdKey, value, asvScope, target.asvBranchId, index);
    await this.ensureEmptyBagItem(tx, def.asdKey, value, target.asvCompanyId, index);
    await this.ensureUnknownSupplier(tx, def.asdKey, value, target.asvCompanyId, index);
    await this.beforeBarcodeEntry(
      barcodes,
      { asvSettingKey, asvScope, ...target },
      value,
      this.fieldPath(index, 'asvValue'),
    );

    const existing = await tx.appSettingValue.findFirst({
      where: { asvSettingKey, asvIsDeleted: false, ...target },
    });
    if (existing) {
      return this.applyUpdate(tx, existing, saveDto, value, actor, 'Override updated');
    }
    const created = await tx.appSettingValue.create({
      data: {
        asvSettingKey,
        asvScope,
        ...target,
        asvValue: value,
        asvRemarks: normalizeNullableString(saveDto.asvRemarks) ?? null,
        asvCreatedOn: now,
        asvCreatedBy: actor,
        ...(saveDto.asvSyncDate !== undefined && { asvSyncDate: saveDto.asvSyncDate }),
      },
    });
    const payload = this.toPayload(created);
    await this.auditOverride(tx, {
      action: 'New',
      before: null,
      after: created,
      actor,
      notes: `${asvScope} override set`,
      label: def.asdLabel,
    });
    return payload;
  }

  // Edit one override by id. What it points AT is fixed: pointing an override at
  // a different setting or a different branch is a reset plus a new override,
  // not an edit, and treating it as an edit would move somebody's audit trail
  // onto a target they never set.
  private async updateValue(
    tx: SettingsWriteClient,
    saveDto: SaveAppSettingValueDto,
    index: number,
    barcodes?: BarcodeSettingsSave,
  ): Promise<AppSettingValuePayload> {
    const asvId = saveDto.asvId!;
    const actor = resolveActor(saveDto.asvModifiedBy, this.requestContextService.getUserId());
    const existing = await tx.appSettingValue.findFirst({
      where: { asvId, asvIsDeleted: false },
    });
    if (!existing) {
      this.throwNotFound(asvId, index);
    }
    this.ensureTargetIsUnchanged(saveDto, existing, index);
    const def = await this.loadWritableDef(tx, existing.asvSettingKey, index);
    // Re-checked on every edit, not only when the scope is sent: asdMaxScope
    // may have been narrowed since this row was written, and a row that can no
    // longer be written is one the caller has to reset rather than edit.
    this.ensureScopeIsPermitted(existing.asvScope as AppSettingScope, def, index);
    const value =
      saveDto.asvValue !== undefined
        ? normalizeKeyedValue(def.asdKey, normalizeNullableString(saveDto.asvValue) ?? null)
        : existing.asvValue;
    this.ensureValueIsAllowed(value, def, index);
    await this.ensureBulkGodown(
      tx,
      def.asdKey,
      value,
      existing.asvScope as AppSettingScope,
      existing.asvBranchId,
      index,
    );
    await this.ensureEmptyBagItem(tx, def.asdKey, value, existing.asvCompanyId, index);
    await this.ensureUnknownSupplier(tx, def.asdKey, value, existing.asvCompanyId, index, { from: existing.asvValue });
    await this.beforeBarcodeEntry(barcodes, existing, value, this.fieldPath(index, 'asvValue'));
    return this.applyUpdate(tx, existing, saveDto, value, actor, 'Override updated');
  }

  private async applyUpdate(
    tx: SettingsWriteClient,
    existing: AppSettingValue,
    saveDto: SaveAppSettingValueDto,
    value: string | null,
    actor: string,
    notes: string,
  ): Promise<AppSettingValuePayload> {
    const data: Prisma.AppSettingValueUncheckedUpdateInput = {
      asvValue: value,
      asvModifiedOn: new Date(),
      asvModifiedBy: actor,
      ...(saveDto.asvRemarks !== undefined && {
        asvRemarks: normalizeNullableString(saveDto.asvRemarks) ?? null,
      }),
      ...(saveDto.asvSyncDate !== undefined && { asvSyncDate: saveDto.asvSyncDate }),
    };
    const updated = await tx.appSettingValue.update({ where: { asvId: existing.asvId }, data });
    const payload = this.toPayload(updated);
    await this.auditOverride(tx, {
      action: 'update',
      before: existing,
      after: updated,
      actor,
      notes,
    });
    return payload;
  }

  /**
   * One override's audit row (review list 11-19, 246.2). The 'App Settings' label map
   * records the setting's LABEL, key, scope, its target (company / branch / device / user,
   * shown by name), value and remarks; the display name reads "Round-off step @ Company:
   * Acme Foods". The branch is logged on every row: the override's own branch, else the
   * device's for a device override, else the branch of the session that made the change.
   */
  private async auditOverride(
    tx: SettingsWriteClient,
    change: {
      action: 'New' | 'update' | 'cancel';
      before: AppSettingValue | null;
      after: AppSettingValue;
      actor: string;
      notes: string;
      label?: string | null;
    },
  ): Promise<void> {
    const { after } = change;
    const label =
      change.label ??
      (
        await tx.appSettingDef.findFirst({
          where: { asdKey: after.asvSettingKey },
          select: { asdLabel: true },
        })
      )?.asdLabel ??
      null;
    const target = await this.describeTarget(tx, after);
    const branchId =
      after.asvBranchId ?? target.branchId ?? this.requestContextService.getBranchId();
    const settingName = label?.trim() || after.asvSettingKey;
    const withLabel = (record: AppSettingValue) => ({
      ...this.toPayload(record),
      asdLabel: settingName,
    });
    await this.auditLogService.logEntityChange(
      {
        action: change.action,
        tableName: APP_SETTING_VALUE_TABLE_NAME,
        screenName: APP_SETTING_VALUE_AUDIT_SCREEN_NAME,
        screenType: 'settings',
        pk: after.asvId,
        displayName: target.name
          ? `${settingName} @ ${target.scope}: ${target.name}`
          : `${settingName} @ ${target.scope}`,
        originalRecord: change.before ? withLabel(change.before) : null,
        modifiedRecord: withLabel(after),
        userId: change.actor,
        ...(branchId ? { branchId } : {}),
        notes: change.notes,
      },
      tx as Prisma.TransactionClient,
    );
  }

  /** The override's target as a reader names it, and the branch a device override sits in. */
  private async describeTarget(
    tx: SettingsWriteClient,
    record: AppSettingValue,
  ): Promise<{ scope: string; name: string | null; branchId: string | null }> {
    const scope = record.asvScope.charAt(0) + record.asvScope.slice(1).toLowerCase();
    if (record.asvCompanyId) {
      const company = await tx.company.findFirst({
        where: { compId: record.asvCompanyId },
        select: { compName: true },
      });
      return { scope, name: company?.compName ?? record.asvCompanyId, branchId: null };
    }
    if (record.asvBranchId) {
      const branch = await tx.branchMaster.findFirst({
        where: { brId: record.asvBranchId },
        select: { brName: true },
      });
      return { scope, name: branch?.brName ?? record.asvBranchId, branchId: record.asvBranchId };
    }
    if (record.asvDeviceId) {
      const device = await tx.deviceMaster.findFirst({
        where: { devId: record.asvDeviceId },
        select: { devDeviceName: true, devCode: true, devDeviceUid: true, devBranchId: true },
      });
      return {
        scope,
        name: device ? deviceDisplayName(device) : record.asvDeviceId,
        branchId: device?.devBranchId ?? null,
      };
    }
    if (record.asvUserId) {
      const user = await tx.userMaster.findFirst({
        where: { usrId: record.asvUserId },
        select: { usrDisplayName: true, usrLoginName: true },
      });
      return {
        scope,
        name: user ? user.usrDisplayName?.trim() || user.usrLoginName : record.asvUserId,
        branchId: null,
      };
    }
    return { scope, name: null, branchId: null };
  }

  // The catalog row this override answers to. A retired setting (asdIsActive =
  // false) keeps the overrides it has — they are history — but takes no new
  // ones, which is exactly what tr_asv_check_scope says too.
  private async loadWritableDef(
    tx: SettingsWriteClient,
    asvSettingKey: string,
    index: number,
  ): Promise<AppSettingDef> {
    const def = await tx.appSettingDef.findFirst({
      where: { asdKey: asvSettingKey, asdIsDeleted: false },
    });
    if (!def) {
      throwSettingsBadRequest<AppSettingsErrorDetail>('Unknown setting', [
        {
          field: this.fieldPath(index, 'asvSettingKey'),
          code: AppSettingsErrorCode.UNKNOWN_KEY,
          message: `No setting exists with key "${asvSettingKey}"`,
        },
      ]);
    }
    if (!def.asdIsActive) {
      throwSettingsConflict<AppSettingsErrorDetail>('Setting is retired', [
        {
          field: this.fieldPath(index, 'asvSettingKey'),
          code: AppSettingsErrorCode.RETIRED,
          message: `"${asvSettingKey}" has been retired and can no longer be overridden`,
        },
      ]);
    }
    return def;
  }

  private ensureScopeIsPermitted(
    asvScope: AppSettingScope,
    def: AppSettingDef,
    index: number,
  ): void {
    if (!isScopeWithinMax(asvScope, def.asdMaxScope as AppSettingScope)) {
      throwSettingsBadRequest<AppSettingsErrorDetail>('Scope is too deep', [
        {
          field: this.fieldPath(index, 'asvScope'),
          code: AppSettingsErrorCode.SCOPE_TOO_DEEP,
          message:
            `"${def.asdKey}" may not be overridden below ${def.asdMaxScope} scope ` +
            `(asked for ${asvScope})`,
        },
      ]);
    }
  }

  private ensureValueIsAllowed(value: string | null, def: AppSettingDef, index: number): void {
    const details = validateSettingValue(
      value,
      {
        asdKey: def.asdKey,
        asdDataType: def.asdDataType as AppSettingDataType,
        asdAllowedValues: toAllowedValues(def.asdAllowedValues),
        asdMinValue: toNullableNumber(def.asdMinValue),
        asdMaxValue: toNullableNumber(def.asdMaxValue),
      },
      this.fieldPath(index, 'asvValue'),
    );
    if (details.length > 0) {
      throwSettingsBadRequest<AppSettingsErrorDetail>('Invalid setting value', details);
    }
    // Sticker printing S-P1: a key's own rule (the cost-code letters) is a 422.
    const keyed = keyRuleErrors(def.asdKey, value, this.fieldPath(index, 'asvValue'));
    if (keyed.length > 0) {
      throwUnprocessable<AppSettingsErrorDetail>('Invalid setting value', keyed);
    }
    // Meat shop step 1: the two shift start times are a time of day, HH:MM (422).
    const time = shiftTimeErrors(def.asdKey, value, def.asdLabel, this.fieldPath(index, 'asvValue'));
    if (time.length > 0) {
      throwUnprocessable<AppSettingsErrorDetail>('Invalid setting value', time);
    }
  }

  /**
   * Meat shop step 1 — shift 2 starts after shift 1 (422 APP_SETTING_SHIFT_ORDER).
   *
   * Called AFTER the write, inside its transaction, with the target that was written or
   * reset. The pair is read as it now comes to at that target — the override where one is
   * set, the layer above where not — through `fn_app_settings_effective`, the one place the
   * precedence lives. A company (or system-wide) value is also what its branches read where
   * they have no override of their own, so every company / branch BELOW the target that
   * holds an override of either time is judged too: a company's new shift 1 must not pass a
   * branch's own shift 2. A refusal rolls the whole save (or the reset) back.
   */
  private async ensureShiftOrder(
    tx: SettingsWriteClient,
    target: ShiftTarget,
    field: string,
  ): Promise<void> {
    for (const place of await this.shiftPlaces(tx, target)) {
      const rows = await tx.$queryRaw<Array<{ key: string; value: string | null }>>`
        SELECT e.out_asd_key AS "key", e.out_effective_value AS "value"
          FROM public.fn_app_settings_effective(
                 ${place.companyId}::uuid, ${place.branchId}::uuid, NULL::uuid, NULL::uuid) e
         WHERE e.out_asd_key IN (${SHIFT1_START_KEY}, ${SHIFT2_START_KEY})`;
      const shift1 = rows.find((row) => row.key === SHIFT1_START_KEY)?.value ?? null;
      const shift2 = rows.find((row) => row.key === SHIFT2_START_KEY)?.value ?? null;
      if (shiftOrderOk(shift1, shift2)) {
        continue;
      }
      const where = place.name ? `${place.scope} ${place.name}` : 'every company';
      throwUnprocessable<AppSettingsErrorDetail & { params: Record<string, string> }>(
        'Invalid setting value',
        [
          {
            field,
            code: AppSettingsErrorCode.SHIFT_ORDER,
            message:
              `Shift 2 (${shift2}) must start after shift 1 (${shift1}) at ${where}: ` +
              `${SHIFT2_START_KEY} must be later than ${SHIFT1_START_KEY}.`,
            params: {
              shift1: shift1 ?? '',
              shift2: shift2 ?? '',
              scope: place.scope,
              name: place.name ?? '',
            },
          },
        ],
      );
    }
  }

  /**
   * Where a write of a shift time at `target` changes what the pair comes to: the target
   * itself, then the live companies / branches below it that override either time (one with
   * no override of its own reads exactly what its parent reads, and is covered by it).
   */
  private async shiftPlaces(tx: SettingsWriteClient, target: ShiftTarget): Promise<ShiftPlace[]> {
    if (target.scope === AppSettingScope.BRANCH && target.branchId) {
      return tx.$queryRaw<ShiftPlace[]>`
        SELECT 'BRANCH' AS "scope", b.br_comp_id AS "companyId", b.br_id AS "branchId",
               b.br_name AS "name"
          FROM public.branch_master b
         WHERE b.br_id = ${target.branchId}::uuid`;
    }
    if (target.scope === AppSettingScope.COMPANY && target.companyId) {
      return tx.$queryRaw<ShiftPlace[]>`
        SELECT 'COMPANY' AS "scope", c.comp_id AS "companyId", NULL::uuid AS "branchId",
               c.comp_name AS "name", 0 AS "seq"
          FROM public.companys c
         WHERE c.comp_id = ${target.companyId}::uuid
        UNION ALL
        SELECT 'BRANCH', b.br_comp_id, b.br_id, b.br_name, 1
          FROM public.branch_master b
         WHERE b.br_comp_id = ${target.companyId}::uuid
           AND b.br_is_deleted = false
           AND EXISTS (SELECT 1 FROM public.app_setting_value v
                        WHERE v.asv_is_deleted = false
                          AND v.asv_scope = 'BRANCH'
                          AND v.asv_branch_id = b.br_id
                          AND v.asv_setting_key IN (${SHIFT1_START_KEY}, ${SHIFT2_START_KEY}))
         ORDER BY 5, 4`;
    }
    if (target.scope === AppSettingScope.GLOBAL) {
      return tx.$queryRaw<ShiftPlace[]>`
        SELECT 'GLOBAL' AS "scope", NULL::uuid AS "companyId", NULL::uuid AS "branchId",
               NULL::text AS "name", 0 AS "seq"
        UNION ALL
        SELECT 'COMPANY', c.comp_id, NULL::uuid, c.comp_name::text, 1
          FROM public.companys c
         WHERE EXISTS (SELECT 1 FROM public.app_setting_value v
                        WHERE v.asv_is_deleted = false
                          AND v.asv_scope = 'COMPANY'
                          AND v.asv_company_id = c.comp_id
                          AND v.asv_setting_key IN (${SHIFT1_START_KEY}, ${SHIFT2_START_KEY}))
        UNION ALL
        SELECT 'BRANCH', b.br_comp_id, b.br_id, b.br_name::text, 2
          FROM public.branch_master b
         WHERE b.br_is_deleted = false
           AND EXISTS (SELECT 1 FROM public.app_setting_value v
                        WHERE v.asv_is_deleted = false
                          AND v.asv_scope = 'BRANCH'
                          AND v.asv_branch_id = b.br_id
                          AND v.asv_setting_key IN (${SHIFT1_START_KEY}, ${SHIFT2_START_KEY}))
         ORDER BY 5, 4`;
    }
    // DEVICE / USER: the two keys stop at BRANCH (asd_max_scope), so nothing reads them here.
    return [];
  }

  /**
   * Kit phase 1 A (plan §6.3) — `inventory.bulk_godown` names a live godown of the branch the
   * override is for. A godown belongs to one branch, so the value is only meaningful at BRANCH
   * scope: a COMPANY / GLOBAL value would point every branch at one branch's godown, and is
   * refused the same way. Null (the deliberate blank: "the shop") is always legal. 422
   * APP_SETTING_BULK_GODOWN_INVALID, params.branch for the words.
   */
  private async ensureBulkGodown(
    tx: SettingsWriteClient,
    key: string,
    value: string | null,
    scope: AppSettingScope,
    branchId: string | null,
    index: number,
  ): Promise<void> {
    if (key !== BULK_GODOWN_SETTING_KEY || value === null || value.trim() === '') {
      return;
    }
    const [row] = await tx.$queryRaw<
      Array<{ godownBranchId: string | null; live: boolean | null; branchName: string | null }>
    >`
      SELECT g.gdl_branch_id                               AS "godownBranchId",
             (g.gdl_is_deleted = false AND g.gdl_is_active) AS "live",
             (SELECT br.br_name FROM public.branch_master br
               WHERE br.br_id = ${branchId}::uuid)           AS "branchName"
        FROM (SELECT 1) one
        LEFT JOIN inventory.godown_locations g ON g.gdl_id = ${value.trim()}::uuid`;
    const ok =
      scope === AppSettingScope.BRANCH &&
      !!branchId &&
      row?.live === true &&
      row.godownBranchId === branchId;
    if (ok) {
      return;
    }
    const branch =
      scope === AppSettingScope.BRANCH
        ? (row?.branchName ?? branchId ?? 'this branch')
        : 'every branch';
    throwUnprocessable<AppSettingsErrorDetail & { params: Record<string, string> }>(
      'Invalid setting value',
      [
        {
          field: this.fieldPath(index, 'asvValue'),
          code: AppSettingsErrorCode.BULK_GODOWN_INVALID,
          message:
            scope === AppSettingScope.BRANCH
              ? `${value} is not a live godown of ${branch}: ${key} takes one of that branch's godowns.`
              : `${key} is set per branch (asvScope BRANCH): a godown belongs to one branch, not ${branch}.`,
          params: { branch },
        },
      ],
    );
  }

  /**
   * Kit phase 1 B1 (N4) — `inventory.empty_bag_item` names a live, active item ticked Scrap of the
   * override's company (or a shared item; any company at GLOBAL scope). Null / blank = no
   * suggestion, always legal. 422 APP_SETTING_EMPTY_BAG_ITEM_INVALID, params.item for the words.
   */
  private async ensureEmptyBagItem(
    tx: SettingsWriteClient,
    key: string,
    value: string | null,
    companyId: string | null,
    index: number,
  ): Promise<void> {
    if (key !== EMPTY_BAG_ITEM_SETTING_KEY || value === null || value.trim() === '') {
      return;
    }
    const [row] = await tx.$queryRaw<Array<{ name: string | null; ok: boolean | null }>>`
      SELECT i.item_name_en AS "name",
             (i.item_is_scrap AND i.item_is_active AND NOT i.item_is_deleted AND NOT i.item_is_service
              AND (${companyId}::uuid IS NULL OR i.item_company_id IS NULL OR i.item_company_id = ${companyId}::uuid)) AS "ok"
        FROM (SELECT 1) one
        LEFT JOIN inventory.item_master i ON i.item_id = ${value.trim()}::uuid`;
    if (row?.ok === true) {
      return;
    }
    const item = row?.name ?? value.trim();
    throwUnprocessable<AppSettingsErrorDetail & { params: Record<string, string> }>('Invalid setting value', [
      {
        field: this.fieldPath(index, 'asvValue'),
        code: AppSettingsErrorCode.EMPTY_BAG_ITEM_INVALID,
        message: `${item} is not a live item ticked Scrap of this company: ${key} takes one (dropdown 85).`,
        params: { item },
      },
    ]);
  }

  /**
   * Pending GRNs (plan 2026-12-02 §4.3 S-A) — `purchase.grn_unknown_supplier_id`, the placeholder supplier
   * ("SUPPLIER NOT KNOWN") a GRN is posted under when the real supplier is not known at the gate:
   *  - a value names an active, live SHARED supplier (sup_company_id NULL) — 422 APP_SETTING_UNKNOWN_SUPPLIER_INVALID,
   *    params.supplier; null / blank (no placeholder) is always legal;
   *  - a change or a clear while POSTED or DRAFT GRNs are still under the placeholder in force now — 409
   *    APP_SETTING_UNKNOWN_SUPPLIER_IN_USE, params.count / params.name (ensureUnknownSupplierFree).
   * `companyId` is the override's company; null = a GLOBAL override. `opts.from` = the value being replaced when the
   * caller has it (an edit of a row); otherwise the effective value at that target now.
   */
  private async ensureUnknownSupplier(
    tx: SettingsWriteClient,
    key: string,
    value: string | null,
    companyId: string | null,
    index: number,
    opts: { from?: string | null } = {},
  ): Promise<void> {
    if (key !== GRN_UNKNOWN_SUPPLIER_SETTING_KEY) {
      return;
    }
    const next = placeholderIdOf(value);
    if (value !== null && value.trim() !== '') {
      const [row] = await tx.$queryRaw<Array<{ name: string | null; ok: boolean | null }>>`
        SELECT s.sup_name AS "name",
               (s.sup_is_active AND NOT s.sup_is_deleted AND s.sup_company_id IS NULL) AS "ok"
          FROM (SELECT 1) one
          LEFT JOIN purchase.suppliers s ON s.sup_id = ${next}::uuid`;
      if (row?.ok !== true) {
        const supplier = row?.name ?? value.trim();
        throwUnprocessable<AppSettingsErrorDetail & { params: Record<string, string> }>('Invalid setting value', [
          {
            field: this.fieldPath(index, 'asvValue'),
            code: AppSettingsErrorCode.UNKNOWN_SUPPLIER_INVALID,
            message: `${supplier} cannot be SUPPLIER NOT KNOWN: ${key} takes an active shared supplier (no company).`,
            params: { supplier },
          },
        ]);
      }
    }
    const from = opts.from !== undefined ? opts.from : await this.unknownSupplierAt(tx, companyId);
    // S1: a new placeholder must be a supplier with no history of its own (re-saving the value in force is no change)
    if (next && next !== placeholderIdOf(from)) {
      await this.ensureUnknownSupplierHasNoHistory(tx, next, this.fieldPath(index, 'asvValue'));
    }
    await this.ensureUnknownSupplierFree(tx, from, next, companyId, this.fieldPath(index, 'asvValue'));
  }

  /**
   * Pending GRNs S1 (user 2026-12-02 evening) — the supplier proposed as SUPPLIER NOT KNOWN must have no history: no live
   * (not deleted, not cancelled) PO, GRN, purchase bill (draft or posted), purchase return, Shortage Receipt; no live
   * shortage row; no voucher line on its ledger; no non-zero opening balance; review N-c: no line of a live stock voucher
   * (svi_supplier_id), no stock lot (slt_supplier_id), no supplier–item row, no item naming it as its supplier, no live
   * post-dated cheque (apd_party_id, not CANCELLED). Documents of a company whose effective
   * setting already IS this supplier are not history (one shared SUPPLIER NOT KNOWN may serve several companies: their
   * GRNs under it are its job). 422 APP_SETTING_UNKNOWN_SUPPLIER_HAS_HISTORY, params.name / params.what (the first kind
   * found: "2 purchase bills"). A cancelled document is not counted — its effect is undone (a cancelled bill's voucher
   * lines still are).
   */
  private async ensureUnknownSupplierHasNoHistory(tx: SettingsWriteClient, supplierId: string, field: string): Promise<void> {
    const [h] = await tx.$queryRaw<Array<{ name: string | null; po: bigint; grn: bigint; pi: bigint; pr: bigint; psr: bigint; psh: bigint; av: bigint; op: bigint;
                                           svi: bigint; lot: bigint; psi: bigint; item: bigint; pdc: bigint }>>`
      WITH o AS (
        SELECT v.asv_scope, v.asv_company_id, lower(btrim(v.asv_value)) AS v
          FROM public.app_setting_value v
         WHERE v.asv_setting_key = ${GRN_UNKNOWN_SUPPLIER_SETTING_KEY} AND NOT v.asv_is_deleted
      ), served AS (
        SELECT c.comp_id
          FROM public.companys c
          LEFT JOIN o co ON co.asv_scope = 'COMPANY' AND co.asv_company_id = c.comp_id
         WHERE (CASE WHEN co.asv_company_id IS NOT NULL THEN co.v
                     WHEN EXISTS (SELECT 1 FROM o WHERE o.asv_scope = 'GLOBAL') THEN (SELECT o.v FROM o WHERE o.asv_scope = 'GLOBAL' LIMIT 1)
                     ELSE (SELECT lower(btrim(d.asd_default_value)) FROM public.app_setting_def d WHERE d.asd_key = ${GRN_UNKNOWN_SUPPLIER_SETTING_KEY}) END)
               = ${supplierId}
      )
      SELECT (SELECT s.sup_name FROM purchase.suppliers s WHERE s.sup_id = ${supplierId}::uuid) AS name,
             (SELECT count(*) FROM purchase.pur_order x WHERE x.po_supplier_id = ${supplierId}::uuid AND NOT x.po_is_deleted AND x.po_status <> 'CANCELLED'
                 AND x.po_company_id NOT IN (SELECT comp_id FROM served)) AS po,
             (SELECT count(*) FROM purchase.pur_grn x WHERE x.grn_supplier_id = ${supplierId}::uuid AND NOT x.grn_is_deleted AND x.grn_status <> 'CANCELLED'
                 AND x.grn_company_id NOT IN (SELECT comp_id FROM served)) AS grn,
             (SELECT count(*) FROM purchase.pur_invoice x WHERE x.pi_supplier_id = ${supplierId}::uuid AND NOT x.pi_is_deleted AND x.pi_status <> 'CANCELLED'
                 AND x.pi_company_id NOT IN (SELECT comp_id FROM served)) AS pi,
             (SELECT count(*) FROM purchase.pur_return x WHERE x.pr_supplier_id = ${supplierId}::uuid AND NOT x.pr_is_deleted AND x.pr_status <> 'CANCELLED'
                 AND x.pr_company_id NOT IN (SELECT comp_id FROM served)) AS pr,
             (SELECT count(*) FROM purchase.pur_shortage_receipt x WHERE x.psr_supplier_id = ${supplierId}::uuid AND NOT x.psr_is_deleted AND x.psr_status <> 'CANCELLED'
                 AND x.psr_company_id NOT IN (SELECT comp_id FROM served)) AS psr,
             (SELECT count(*) FROM purchase.pur_shortage x WHERE x.psh_supplier_id = ${supplierId}::uuid AND NOT x.psh_is_deleted
                 AND x.psh_company_id NOT IN (SELECT comp_id FROM served)) AS psh,
             (SELECT count(*) FROM accounts.acc_vouchers x WHERE x.av_ledger_id = ${supplierId}::uuid AND NOT x.av_is_deleted
                 AND x.av_company_id NOT IN (SELECT comp_id FROM served)) AS av,
             (SELECT count(*) FROM accounts.acc_opening_balance x WHERE x.op_ledger_id = ${supplierId}::uuid AND NOT x.op_is_deleted AND x.op_amount <> 0
                 AND x.op_company_id NOT IN (SELECT comp_id FROM served)) AS op,
             (SELECT count(*) FROM stock.stock_voucher_item x
                JOIN stock.stock_voucher v ON v.svh_id = x.svi_voucher_id AND v.svh_acc_year = x.svi_acc_year
               WHERE x.svi_supplier_id = ${supplierId}::uuid AND NOT x.svi_is_deleted AND NOT v.svh_is_deleted AND v.svh_status <> 'CANCELLED'
                 AND x.svi_company_id NOT IN (SELECT comp_id FROM served)) AS svi,
             (SELECT count(*) FROM stock.stock_lot x WHERE x.slt_supplier_id = ${supplierId}::uuid AND NOT x.slt_is_deleted
                 AND x.slt_company_id NOT IN (SELECT comp_id FROM served)) AS lot,
             (SELECT count(*) FROM purchase.pur_supplier_item x WHERE x.psi_supplier_id = ${supplierId}::uuid AND NOT x.psi_is_deleted
                 AND (x.psi_company_id IS NULL OR x.psi_company_id NOT IN (SELECT comp_id FROM served))) AS psi,
             (SELECT count(*) FROM inventory.item_master x WHERE x.item_supplier_id = ${supplierId}::uuid AND NOT x.item_is_deleted
                 AND (x.item_company_id IS NULL OR x.item_company_id NOT IN (SELECT comp_id FROM served))) AS item,
             (SELECT count(*) FROM accounts.acc_pdc_register x WHERE x.apd_party_id = ${supplierId}::uuid AND NOT x.apd_is_deleted AND x.apd_status <> 'CANCELLED'
                 AND x.apd_company_id NOT IN (SELECT comp_id FROM served)) AS pdc`;
    const kinds: Array<[bigint | undefined, string, string]> = [
      [h?.po, 'purchase order', 'purchase orders'], [h?.grn, 'GRN', 'GRNs'], [h?.pi, 'purchase bill', 'purchase bills'],
      [h?.pr, 'purchase return', 'purchase returns'], [h?.psr, 'Shortage Receipt', 'Shortage Receipts'], [h?.psh, 'shortage row', 'shortage rows'],
      [h?.av, 'voucher line', 'voucher lines'], [h?.op, 'opening balance', 'opening balances'],
      // review N-c: stock and masters that name it
      [h?.svi, 'stock voucher line', 'stock voucher lines'], [h?.lot, 'stock lot', 'stock lots'],
      [h?.psi, 'supplier–item row', 'supplier–item rows'], [h?.item, 'item (as its supplier)', 'items (as their supplier)'],
      [h?.pdc, 'post-dated cheque', 'post-dated cheques'],
    ];
    const hit = kinds.find(([n]) => Number(n ?? 0) > 0);
    if (!hit) {
      return;
    }
    const n = Number(hit[0]);
    const what = `${n} ${n === 1 ? hit[1] : hit[2]}`;
    const name = h?.name ?? supplierId;
    throwUnprocessable<AppSettingsErrorDetail & { params: Record<string, string> }>('Invalid setting value', [
      {
        field,
        code: AppSettingsErrorCode.UNKNOWN_SUPPLIER_HAS_HISTORY,
        message: `${name} already has ${what} — SUPPLIER NOT KNOWN must be a supplier of its own: make a new shared supplier for it.`,
        params: { name, what },
      },
    ]);
  }

  /**
   * S-A IN_USE: `from` → `next` moves the placeholder; refused while live GRNs are under `from` — POSTED ones (a GRN under
   * the placeholder is never billed: its bill's post re-points it) and DRAFT ones (review N6: their post would no longer
   * see a placeholder). COMPANY override: that company's GRNs; GLOBAL (null):
   * the GRNs of every company with no COMPANY override of its own.
   */
  private async ensureUnknownSupplierFree(
    tx: SettingsWriteClient,
    fromValue: string | null,
    next: string | null,
    companyId: string | null,
    field: string,
  ): Promise<void> {
    const from = placeholderIdOf(fromValue);
    if (!from || from === placeholderIdOf(next)) {
      return;
    }
    const [used] = await tx.$queryRaw<Array<{ n: bigint; name: string | null }>>`
      SELECT count(*) AS "n", (SELECT s.sup_name FROM purchase.suppliers s WHERE s.sup_id = ${from}::uuid) AS "name"
        FROM purchase.pur_grn g
       WHERE g.grn_supplier_id = ${from}::uuid AND g.grn_status IN ('POSTED', 'DRAFT') AND NOT g.grn_is_deleted
         AND (g.grn_company_id = ${companyId}::uuid
              OR (${companyId}::uuid IS NULL AND NOT EXISTS (
                    SELECT 1 FROM public.app_setting_value v
                     WHERE v.asv_setting_key = ${GRN_UNKNOWN_SUPPLIER_SETTING_KEY} AND v.asv_scope = 'COMPANY'
                       AND v.asv_company_id = g.grn_company_id AND NOT v.asv_is_deleted)))`;
    const count = Number(used?.n ?? 0);
    if (count === 0) {
      return;
    }
    const name = used?.name ?? 'SUPPLIER NOT KNOWN';
    throwSettingsConflict<AppSettingsErrorDetail & { params: Record<string, string | number> }>('Setting in use', [
      {
        field,
        code: AppSettingsErrorCode.UNKNOWN_SUPPLIER_IN_USE,
        message: `${count} GRN(s) are still under ${name} and not billed — bill them first, then change ${GRN_UNKNOWN_SUPPLIER_SETTING_KEY}.`,
        params: { count, name },
      },
    ]);
  }

  /** The placeholder in force at an override's target now: the company's effective value, or the GLOBAL one (null). */
  private async unknownSupplierAt(tx: SettingsWriteClient, companyId: string | null): Promise<string | null> {
    const [row] = await tx.$queryRaw<Array<{ value: string | null }>>`
      SELECT out_effective_value AS "value"
        FROM public.fn_app_settings_effective(${companyId}::uuid, NULL::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = ${GRN_UNKNOWN_SUPPLIER_SETTING_KEY}`;
    return row?.value ?? null;
  }

  /** What a reset falls back to: a COMPANY override → the GLOBAL layer (or the catalog default); a GLOBAL one → the default. */
  private async unknownSupplierAbove(tx: SettingsWriteClient, companyId: string | null): Promise<string | null> {
    if (companyId) {
      return this.unknownSupplierAt(tx, null);
    }
    const [def] = await tx.$queryRaw<Array<{ value: string | null }>>`
      SELECT asd_default_value AS "value" FROM public.app_setting_def WHERE asd_key = ${GRN_UNKNOWN_SUPPLIER_SETTING_KEY}`;
    return def?.value ?? null;
  }

  /**
   * The four id columns for one scope: the id that scope names, and nulls for
   * the rest.
   *
   * ck_asv_scope_ids allows nothing else, and it matters more than it looks: it
   * is what makes ux_asv_scope_target (which is NULLS NOT DISTINCT) mean "one
   * row per target", and what keeps each layer of the resolver's lookup from
   * matching two rows that disagree.
   */
  private resolveTarget(
    asvScope: AppSettingScope,
    saveDto: SaveAppSettingValueDto,
    index: number,
  ): AppSettingScopeTarget {
    const required = APP_SETTING_SCOPE_ID_FIELD[asvScope];
    const target: AppSettingScopeTarget = {
      asvCompanyId: null,
      asvBranchId: null,
      asvDeviceId: null,
      asvUserId: null,
    };
    const details: AppSettingsErrorDetail[] = [];
    for (const field of APP_SETTING_SCOPE_ID_FIELDS) {
      const supplied = saveDto[field] ?? null;
      if (field === required) {
        if (!supplied) {
          details.push({
            field: this.fieldPath(index, field),
            code: AppSettingsErrorCode.TARGET_ID_REQUIRED,
            message: `${field} is required when asvScope is ${asvScope}`,
          });
          continue;
        }
        target[field] = supplied;
        continue;
      }
      if (supplied) {
        details.push({
          field: this.fieldPath(index, field),
          code: AppSettingsErrorCode.TARGET_ID_NOT_ALLOWED,
          message:
            `${field} must be omitted when asvScope is ${asvScope} — an override carries the id ` +
            'its scope names and nothing else',
        });
      }
    }
    if (details.length > 0) {
      throwSettingsBadRequest<AppSettingsErrorDetail>('Invalid scope target', details);
    }
    return target;
  }

  private ensureTargetIsUnchanged(
    saveDto: SaveAppSettingValueDto,
    existing: AppSettingValue,
    index: number,
  ): void {
    const details: AppSettingsErrorDetail[] = [];
    if (saveDto.asvSettingKey && saveDto.asvSettingKey !== existing.asvSettingKey) {
      details.push({
        field: this.fieldPath(index, 'asvSettingKey'),
        code: AppSettingsErrorCode.TARGET_IMMUTABLE,
        message: `asvSettingKey cannot be changed (stored value is "${existing.asvSettingKey}")`,
      });
    }
    if (saveDto.asvScope && saveDto.asvScope !== (existing.asvScope as AppSettingScope)) {
      details.push({
        field: this.fieldPath(index, 'asvScope'),
        code: AppSettingsErrorCode.TARGET_IMMUTABLE,
        message: `asvScope cannot be changed (stored value is ${existing.asvScope})`,
      });
    }
    for (const field of APP_SETTING_SCOPE_ID_FIELDS) {
      const supplied = saveDto[field];
      if (supplied !== undefined && (supplied ?? null) !== existing[field]) {
        details.push({
          field: this.fieldPath(index, field),
          code: AppSettingsErrorCode.TARGET_IMMUTABLE,
          message:
            `${field} cannot be changed. Point an override somewhere else by resetting this one ` +
            'and setting the new target',
        });
      }
    }
    if (details.length > 0) {
      throwSettingsBadRequest<AppSettingsErrorDetail>('Override target is immutable', details);
    }
  }

  // The FKs are ON DELETE CASCADE, so the row would be accepted and then vanish
  // with whatever it pointed at; checking here means a typo'd id is a 400
  // naming the field rather than a 23503, or worse, a silent no-op later.
  private async ensureTargetExists(
    tx: SettingsWriteClient,
    target: AppSettingScopeTarget,
    index: number,
  ): Promise<void> {
    if (target.asvCompanyId) {
      const company = await tx.company.findFirst({
        where: { compId: target.asvCompanyId, compIsDeleted: false },
        select: { compId: true },
      });
      if (!company) this.throwMissingTarget('asvCompanyId', target.asvCompanyId, index);
    }
    if (target.asvBranchId) {
      const branch = await tx.branchMaster.findFirst({
        where: { brId: target.asvBranchId, brIsDeleted: false },
        select: { brId: true },
      });
      if (!branch) this.throwMissingTarget('asvBranchId', target.asvBranchId, index);
    }
    if (target.asvDeviceId) {
      const device = await tx.deviceMaster.findFirst({
        where: { devId: target.asvDeviceId, devIsDeleted: false },
        select: { devId: true },
      });
      if (!device) this.throwMissingTarget('asvDeviceId', target.asvDeviceId, index);
    }
    if (target.asvUserId) {
      const user = await tx.userMaster.findFirst({
        where: { usrId: target.asvUserId, usrIsDeleted: false },
        select: { usrId: true },
      });
      if (!user) this.throwMissingTarget('asvUserId', target.asvUserId, index);
    }
  }

  private throwMissingTarget(field: AppSettingScopeIdField, id: string, index: number): never {
    throwSettingsBadRequest<AppSettingsErrorDetail>('Scope target does not exist', [
      {
        field: this.fieldPath(index, field),
        code: AppSettingsErrorCode.TARGET_NOT_FOUND,
        message: `No active ${SCOPE_ID_LABEL[field]} found with id ${id}`,
      },
    ]);
  }

  private requireScope(asvScope: AppSettingScope | undefined, index: number): AppSettingScope {
    if (!asvScope) {
      throwSettingsBadRequest<AppSettingsErrorDetail>('Validation failed', [
        {
          field: this.fieldPath(index, 'asvScope'),
          code: AppSettingsErrorCode.FIELD_REQUIRED,
          message: 'asvScope must be provided when setting an override',
        },
      ]);
    }
    return asvScope;
  }

  private requireField(value: string | undefined, field: string, index: number): string {
    const trimmed = value?.trim();
    if (!trimmed) {
      throwSettingsBadRequest<AppSettingsErrorDetail>('Validation failed', [
        {
          field: this.fieldPath(index, field),
          code: AppSettingsErrorCode.FIELD_REQUIRED,
          message: `${field} must be provided when setting an override`,
        },
      ]);
    }
    return trimmed;
  }

  // Which entry of the array the complaint is about. A batch save answers for a
  // page of boxes, and "asvValue is above the maximum" alone would not say which
  // box the screen has to put the message on.
  private fieldPath(index: number, field: string): string {
    return `data[${index}].${field}`;
  }

  // `index` is absent on the delete path, which names one row and not an entry
  // of a batch.
  private throwNotFound(asvId: string, index?: number): never {
    throwSettingsNotFound<AppSettingsErrorDetail>(
      'Override not found',
      index === undefined ? 'asvId' : this.fieldPath(index, 'asvId'),
      `No override found with id ${asvId}`,
      AppSettingsErrorCode.OVERRIDE_NOT_FOUND,
    );
  }

  private toPayload(record: AppSettingValue): AppSettingValuePayload {
    return {
      asvId: record.asvId,
      asvSettingKey: record.asvSettingKey,
      asvScope: record.asvScope as AppSettingScope,
      asvCompanyId: record.asvCompanyId,
      asvBranchId: record.asvBranchId,
      asvDeviceId: record.asvDeviceId,
      asvUserId: record.asvUserId,
      asvValue: record.asvValue,
      asvRemarks: record.asvRemarks,
      asvIsDeleted: record.asvIsDeleted,
      asvSyncDate: record.asvSyncDate ? record.asvSyncDate.toISOString() : null,
      asvCreatedOn: record.asvCreatedOn.toISOString(),
      asvCreatedBy: record.asvCreatedBy,
      asvModifiedOn: record.asvModifiedOn ? record.asvModifiedOn.toISOString() : null,
      asvModifiedBy: record.asvModifiedBy,
    };
  }
}
