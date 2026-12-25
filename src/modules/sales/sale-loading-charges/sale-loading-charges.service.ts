import { Injectable } from '@nestjs/common';
import { Prisma, SaleLoadingCharge } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { SaveSaleLoadingChargeDto } from './dto/save-sale-loading-charges.dto';
import {
  SaleLoadingChargeErrorDetail,
  SaleLoadingChargeErrorResponse,
  SaleLoadingChargePayload,
} from './types/sale-loading-charges-api.types';
import {
  LOADING_MENU_ID,
  LOADING_RIGHT_PREFIX,
  SaleLoadingChargeErrorCode,
} from './types/sale-loading-charges-error-codes';
import { assertMenuRight, type MenuRight } from '../../../common/posting/rights';
import {
  DEFAULT_ACTOR,
  applyPresentFields,
  isExclusionConstraintError,
  isForeignKeyConstraintError,
  resolveActor,
  throwOnUniqueConstraintError,
  throwSalesBadRequest,
  throwSalesConflict,
  throwSalesNotFound,
  toNumber,
} from 'src/common/utils/module-service.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';

const SALE_LOADING_CHARGE_RELATIONS = {
  company: { select: { compName: true } },
  branch: { select: { brName: true } },
} satisfies Prisma.SaleLoadingChargeInclude;

type SaleLoadingChargeWithRelations = Prisma.SaleLoadingChargeGetPayload<{
  include: typeof SALE_LOADING_CHARGE_RELATIONS;
}>;

const SALE_LOADING_CHARGE_TABLE_NAME = 'sale loading charges';
const SALE_LOADING_CHARGE_AUDIT_SCREEN_NAME = 'Sale Loading Charges';
const SALE_LOADING_CHARGE_OPTIONAL_FIELDS = [
  'ilcCompId',
  'ilcBranchId',
  'ilcFromWeight',
  'ilcToWeight',
  'ilcLoadChrg',
  'ilcUnloadChrg',
  'ilcIsActive',
];

@Injectable()
export class SaleLoadingChargeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly requestContextService: RequestContextService,
  ) {}

  async save(dto: SaveSaleLoadingChargeDto): Promise<SaleLoadingChargePayload> {
    if (dto.ilcId) {
      return this.updateSaleLoadingCharge(dto);
    }
    const userId = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
    return this.createSaleLoadingCharge(dto, userId);
  }

  async createSaleLoadingCharge(
    dto: SaveSaleLoadingChargeDto,
    userId: string,
  ): Promise<SaleLoadingChargePayload> {
    const actor = resolveActor(dto.ilcCreatedBy, userId);
    const now = new Date();
    const isDeleted = dto.ilcIsActive === false;

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertRight(tx, 'create', 'make loading charges');
        const data: Prisma.SaleLoadingChargeUncheckedCreateInput = {
          ilcCompId: dto.ilcCompId ?? null,
          ilcBranchId: dto.ilcBranchId ?? null,
          ilcFromWeight: dto.ilcFromWeight ?? 0,
          ilcToWeight: dto.ilcToWeight ?? 0,
          ilcLoadChrg: dto.ilcLoadChrg ?? 0,
          ilcUnloadChrg: dto.ilcUnloadChrg ?? 0,
          ilcIsActive: !isDeleted,
          ilcIsDeleted: isDeleted,
          ilcCreatedOn: now,
          ilcCreatedBy: actor,
          ilcModifiedOn: now,
          ilcModifiedBy: actor,
        };

        const created = await tx.saleLoadingCharge.create({ data });
        const payload = this.toPayload(created);

        await this.auditLogService.logEntityChange(
          {
            action: 'New',
            tableName: SALE_LOADING_CHARGE_TABLE_NAME,
            screenName: SALE_LOADING_CHARGE_AUDIT_SCREEN_NAME,
            screenType: 'master',
            pk: payload.ilcId,
            displayName: `ILC-${payload.ilcFromWeight}-${payload.ilcToWeight}`,
            originalRecord: null,
            modifiedRecord: payload,
            userId: actor,
            notes: 'Sale loading charge created',
          },
          tx,
        );

        return payload;
      });
    } catch (error: unknown) {
      this.handleWriteError(error, { from: dto.ilcFromWeight ?? 0, to: dto.ilcToWeight ?? 0 });
      throw error;
    }
  }

  async getById(ilcId: string): Promise<SaleLoadingChargePayload> {
    await this.assertRight(this.prisma, 'view', 'open loading charges');
    const record = await this.prisma.saleLoadingCharge.findFirst({
      where: {
        ilcId,
        ilcIsDeleted: false,
      },
      include: SALE_LOADING_CHARGE_RELATIONS,
    });

    if (!record) {
      throwSalesNotFound<SaleLoadingChargeErrorDetail, SaleLoadingChargeErrorResponse>(
        'Sale loading charge not found',
        'ilcId',
        `No active sale loading charge found with id ${ilcId}`,
        SaleLoadingChargeErrorCode.NOT_FOUND,
      );
    }

    return this.toPayload(record);
  }

  async softDelete(ilcId: string): Promise<{ ilcId: string; deleted: true }> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertRight(tx, 'delete', 'delete loading charges');
      const existing = await tx.saleLoadingCharge.findFirst({
        where: {
          ilcId,
          ilcIsDeleted: false,
        },
      });

      if (!existing) {
        throwSalesNotFound<SaleLoadingChargeErrorDetail, SaleLoadingChargeErrorResponse>(
          'Sale loading charge not found',
          'ilcId',
          `No active sale loading charge found with id ${ilcId}`,
          SaleLoadingChargeErrorCode.NOT_FOUND,
        );
      }

      const modifiedOn = new Date();
      const result = await tx.saleLoadingCharge.updateMany({
        where: {
          ilcId,
          ilcIsDeleted: false,
        },
        data: {
          ilcIsDeleted: true,
          ilcIsActive: false,
          ilcModifiedOn: modifiedOn,
          ilcModifiedBy: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
        },
      });

      if (result.count === 0) {
        throwSalesNotFound<SaleLoadingChargeErrorDetail, SaleLoadingChargeErrorResponse>(
          'Sale loading charge not found',
          'ilcId',
          `No active sale loading charge found with id ${ilcId}`,
          SaleLoadingChargeErrorCode.NOT_FOUND,
        );
      }

      const originalRecord = this.toPayload(existing);
      const modifiedRecord = this.toPayload({
        ...existing,
        ilcIsDeleted: true,
        ilcIsActive: false,
        ilcModifiedOn: modifiedOn,
        ilcModifiedBy: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
      });

      await this.auditLogService.logEntityChange(
        {
          action: 'cancel',
          tableName: SALE_LOADING_CHARGE_TABLE_NAME,
          screenName: SALE_LOADING_CHARGE_AUDIT_SCREEN_NAME,
          screenType: 'master',
          pk: ilcId,
          displayName: `ILC-${existing.ilcFromWeight?.toString() ?? ''}-${existing.ilcToWeight?.toString() ?? ''}`,
          originalRecord,
          modifiedRecord,
          userId: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
          notes: 'Sale loading charge soft deleted',
        },
        tx,
      );

      return {
        ilcId,
        deleted: true,
      };
    });
  }

  private async updateSaleLoadingCharge(
    dto: SaveSaleLoadingChargeDto,
  ): Promise<SaleLoadingChargePayload> {
    const ilcId = dto.ilcId!;
    let range = { from: dto.ilcFromWeight ?? 0, to: dto.ilcToWeight ?? 0 };

    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertRight(tx, 'edit', 'change loading charges');
        const existing = await tx.saleLoadingCharge.findFirst({
          where: {
            ilcId,
            ilcIsDeleted: false,
          },
        });

        if (!existing) {
          throwSalesNotFound<SaleLoadingChargeErrorDetail, SaleLoadingChargeErrorResponse>(
            'Sale loading charge not found',
            'ilcId',
            `No active sale loading charge found with id ${ilcId}`,
            SaleLoadingChargeErrorCode.NOT_FOUND,
          );
        }

        const data: Prisma.SaleLoadingChargeUncheckedUpdateInput = {
          ilcModifiedOn: new Date(),
          ilcModifiedBy: resolveActor(dto.ilcModifiedBy, this.requestContextService.getUserId()),
        };

        this.applyOptionalFields(data, dto);
        range = {
          from: Number(dto.ilcFromWeight !== undefined ? dto.ilcFromWeight : existing.ilcFromWeight),
          to: Number(dto.ilcToWeight !== undefined ? dto.ilcToWeight : existing.ilcToWeight),
        };

        const updated = await tx.saleLoadingCharge.update({
          where: { ilcId },
          data,
        });

        const payload = this.toPayload(updated);

        await this.auditLogService.logEntityChange(
          {
            action: 'update',
            tableName: SALE_LOADING_CHARGE_TABLE_NAME,
            screenName: SALE_LOADING_CHARGE_AUDIT_SCREEN_NAME,
            screenType: 'master',
            pk: ilcId,
            displayName: `ILC-${payload.ilcFromWeight}-${payload.ilcToWeight}`,
            originalRecord: this.toPayload(existing),
            modifiedRecord: payload,
            userId: payload.ilcModifiedBy,
            notes: 'Sale loading charge updated',
          },
          tx,
        );

        return payload;
      });
    } catch (error: unknown) {
      this.handleWriteError(error, range);
      throw error;
    }
  }

  private assertRight(
    client: Pick<Prisma.TransactionClient, '$queryRaw'>,
    right: MenuRight,
    action: string,
  ): Promise<unknown> {
    return assertMenuRight(client, {
      userId: this.requestContextService.getUserId() ?? null,
      menuId: LOADING_MENU_ID,
      right,
      codePrefix: LOADING_RIGHT_PREFIX,
      action,
    });
  }

  private handleWriteError(error: unknown, range: { from: number; to: number }): void {
    throwOnUniqueConstraintError<SaleLoadingChargeErrorDetail, SaleLoadingChargeErrorResponse>(
      error,
      'Sale loading charge already exists',
      [
        {
          field: 'ilcFromWeight',
          message: 'Duplicate sale loading charge range is not allowed',
          code: SaleLoadingChargeErrorCode.RANGE_EXISTS,
        },
      ],
    );
    // excl_ilc_slab_overlap: the slab covers weights an existing one already
    // covers for this company/branch. Without this leg Prisma's unknown-error
    // shape would reach the filter as a 500 — see isExclusionConstraintError.
    if (isExclusionConstraintError(error)) {
      throwSalesConflict<SaleLoadingChargeErrorDetail, SaleLoadingChargeErrorResponse>(
        'Overlapping sale loading charge slab',
        [
          {
            field: 'ilcFromWeight',
            message:
              'Weight range overlaps an existing slab for this company/branch. Slabs may touch at a boundary (0-100, 100-200) but not overlap.',
            code: SaleLoadingChargeErrorCode.RANGE_OVERLAPS,
            params: range,
          },
        ],
      );
    }
    if (isForeignKeyConstraintError(error)) {
      throwSalesBadRequest<SaleLoadingChargeErrorDetail, SaleLoadingChargeErrorResponse>(
        'Invalid relation reference',
        [
          {
            field: 'request',
            message: 'Referenced company or branch does not exist',
            code: SaleLoadingChargeErrorCode.REFERENCE_NOT_FOUND,
          },
        ],
      );
    }
  }

  private applyOptionalFields(
    data:
      | Prisma.SaleLoadingChargeUncheckedCreateInput
      | Prisma.SaleLoadingChargeUncheckedUpdateInput,
    dto: SaveSaleLoadingChargeDto,
  ): void {
    applyPresentFields(data, dto, SALE_LOADING_CHARGE_OPTIONAL_FIELDS);
  }

  private toPayload(
    record: SaleLoadingCharge | SaleLoadingChargeWithRelations,
  ): SaleLoadingChargePayload {
    return {
      ilcId: record.ilcId,
      ilcCompId: record.ilcCompId,
      ilcCompanyName: 'company' in record ? (record.company?.compName ?? null) : null,
      ilcBranchId: record.ilcBranchId,
      ilcBranchName: 'branch' in record ? (record.branch?.brName ?? null) : null,
      ilcFromWeight: record.ilcFromWeight ? toNumber(record.ilcFromWeight) : null,
      ilcToWeight: record.ilcToWeight ? toNumber(record.ilcToWeight) : null,
      ilcLoadChrg: record.ilcLoadChrg ? toNumber(record.ilcLoadChrg) : null,
      ilcUnloadChrg: record.ilcUnloadChrg ? toNumber(record.ilcUnloadChrg) : null,
      ilcIsActive: record.ilcIsActive,
      ilcIsDeleted: record.ilcIsDeleted,
      ilcSyncDate: record.ilcSyncDate ? record.ilcSyncDate.toISOString() : null,
      ilcCreatedOn: record.ilcCreatedOn.toISOString(),
      ilcCreatedBy: record.ilcCreatedBy,
      ilcModifiedOn: record.ilcModifiedOn.toISOString(),
      ilcModifiedBy: record.ilcModifiedBy,
    };
  }
}
