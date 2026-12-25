import { Injectable } from '@nestjs/common';
import { Prisma, SaleFreightCharge } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { SaveSaleFreightChargeDto } from './dto/save-sale-freight-charges.dto';
import {
  SaleFreightChargeErrorDetail,
  SaleFreightChargeErrorResponse,
  SaleFreightChargePayload,
} from './types/sale-freight-charges-api.types';
import {
  FREIGHT_MENU_ID,
  FREIGHT_RIGHT_PREFIX,
  SaleFreightChargeErrorCode,
} from './types/sale-freight-charges-error-codes';
import { assertMenuRight, type MenuRight } from '../../../common/posting/rights';
import {
  DEFAULT_ACTOR,
  applyPresentFields,
  isForeignKeyConstraintError,
  resolveActor,
  throwOnUniqueConstraintError,
  throwSalesBadRequest,
  throwSalesConflict,
  throwSalesNotFound,
  throwUnprocessable,
  toNumber,
} from 'src/common/utils/module-service.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';
const SALE_FREIGHT_CHARGE_RELATIONS = {
  company: { select: { compName: true } },
  branch: { select: { brName: true } },
} satisfies Prisma.SaleFreightChargeInclude;
type SaleFreightChargeWithRelations = Prisma.SaleFreightChargeGetPayload<{
  include: typeof SALE_FREIGHT_CHARGE_RELATIONS;
}>;
const SALE_FREIGHT_CHARGE_TABLE_NAME = 'sale freight charges';
const SALE_FREIGHT_CHARGE_AUDIT_SCREEN_NAME = 'Sale Freight Charges';
const SALE_FREIGHT_CHARGE_OPTIONAL_FIELDS = [
  'frCompanyId',
  'frBranchId',
  'frFromKm',
  'frToKm',
  'frFreightChrg',
  'frFromWeight',
  'frToWeight',
  'frIsActive',
];
/** What a ₹-a-kg band stores in the old per-bag columns. */
const BAND_ZEROES = { frFreightChrg: 0, frFromWeight: 0, frToWeight: 0 } as const;
type Client = Prisma.TransactionClient;
const RANGE_EXISTS_DETAIL: SaleFreightChargeErrorDetail = {
  field: 'frFromKm',
  message: 'Duplicate sale freight charge range is not allowed',
  code: SaleFreightChargeErrorCode.RANGE_EXISTS,
};
@Injectable()
export class SaleFreightChargeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly requestContextService: RequestContextService,
  ) {}
  async save(dto: SaveSaleFreightChargeDto): Promise<SaleFreightChargePayload> {
    if (dto.frId) {
      return this.updateSaleFreightCharge(dto);
    }
    const userId = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
    return this.createSaleFreightCharge(dto, userId);
  }
  async createSaleFreightCharge(
    dto: SaveSaleFreightChargeDto,
    userId: string,
  ): Promise<SaleFreightChargePayload> {
    const actor = resolveActor(dto.frCreatedBy, userId);
    const now = new Date();
    const isDeleted = dto.frIsActive === false;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertRight(tx, 'create', 'make freight charges');
        const ratePerKg = dto.frRatePerKg ?? null;
        if (ratePerKg !== null) {
          await this.lockBands(tx);
        }
        const data: Prisma.SaleFreightChargeUncheckedCreateInput = {
          frCompanyId: dto.frCompanyId ?? null,
          frBranchId: dto.frBranchId ?? null,
          frFromKm: dto.frFromKm ?? 0,
          frToKm: dto.frToKm ?? 0,
          frFreightChrg: dto.frFreightChrg ?? 0,
          frFromWeight: dto.frFromWeight ?? 0,
          frToWeight: dto.frToWeight ?? 0,
          frRatePerKg: ratePerKg,
          ...(ratePerKg === null ? {} : BAND_ZEROES),
          frIsActive: !isDeleted,
          frIsDeleted: isDeleted,
          frCreatedOn: now,
          frCreatedBy: actor,
          frModifiedOn: now,
          frModifiedBy: actor,
        };
        if (ratePerKg !== null) {
          await this.assertBand(tx, {
            frId: null,
            companyId: dto.frCompanyId ?? null,
            branchId: dto.frBranchId ?? null,
            from: dto.frFromKm ?? 0,
            to: dto.frToKm ?? 0,
            live: !isDeleted,
          });
        }
        const created = await tx.saleFreightCharge.create({ data });
        const payload = this.toPayload(created);
        await this.auditLogService.logEntityChange(
          {
            action: 'New',
            tableName: SALE_FREIGHT_CHARGE_TABLE_NAME,
            screenName: SALE_FREIGHT_CHARGE_AUDIT_SCREEN_NAME,
            screenType: 'master',
            pk: payload.frId,
            displayName: `FR-${payload.frFromKm}-${payload.frToKm}`,
            originalRecord: null,
            modifiedRecord: payload,
            userId: actor,
            notes: 'Sale freight charge created',
          },
          tx,
        );
        return payload;
      });
    } catch (error: unknown) {
      this.handleWriteError(error);
      throw error;
    }
  }
  async getById(frId: string): Promise<SaleFreightChargePayload> {
    await this.assertRight(this.prisma, 'view', 'open freight charges');
    const record = await this.prisma.saleFreightCharge.findFirst({
      where: {
        frId,
        frIsDeleted: false,
      },
      include: SALE_FREIGHT_CHARGE_RELATIONS,
    });
    if (!record) {
      throwSalesNotFound<SaleFreightChargeErrorDetail, SaleFreightChargeErrorResponse>(
        'Sale freight charge not found',
        'frId',
        `No active sale freight charge found with id ${frId}`,
        SaleFreightChargeErrorCode.NOT_FOUND,
      );
    }
    return this.toPayload(record);
  }
  async softDelete(frId: string): Promise<{ frId: string; deleted: true }> {
    return this.prisma.$transaction(async (tx) => {
      await this.assertRight(tx, 'delete', 'delete freight charges');
      const existing = await tx.saleFreightCharge.findFirst({
        where: {
          frId,
          frIsDeleted: false,
        },
      });
      if (!existing) {
        throwSalesNotFound<SaleFreightChargeErrorDetail, SaleFreightChargeErrorResponse>(
          'Sale freight charge not found',
          'frId',
          `No active sale freight charge found with id ${frId}`,
          SaleFreightChargeErrorCode.NOT_FOUND,
        );
      }
      const modifiedOn = new Date();
      const result = await tx.saleFreightCharge.updateMany({
        where: {
          frId,
          frIsDeleted: false,
        },
        data: {
          frIsDeleted: true,
          frIsActive: false,
          frModifiedOn: modifiedOn,
          frModifiedBy: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
        },
      });
      if (result.count === 0) {
        throwSalesNotFound<SaleFreightChargeErrorDetail, SaleFreightChargeErrorResponse>(
          'Sale freight charge not found',
          'frId',
          `No active sale freight charge found with id ${frId}`,
          SaleFreightChargeErrorCode.NOT_FOUND,
        );
      }
      const originalRecord = this.toPayload(existing);
      const modifiedRecord = this.toPayload({
        ...existing,
        frIsDeleted: true,
        frIsActive: false,
        frModifiedOn: modifiedOn,
        frModifiedBy: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
      });
      await this.auditLogService.logEntityChange(
        {
          action: 'cancel',
          tableName: SALE_FREIGHT_CHARGE_TABLE_NAME,
          screenName: SALE_FREIGHT_CHARGE_AUDIT_SCREEN_NAME,
          screenType: 'master',
          pk: frId,
          displayName: `FR-${existing.frFromKm}-${existing.frToKm}`,
          originalRecord,
          modifiedRecord,
          userId: this.requestContextService.getUserId() ?? DEFAULT_ACTOR,
          notes: 'Sale freight charge soft deleted',
        },
        tx,
      );
      return {
        frId,
        deleted: true,
      };
    });
  }
  private async updateSaleFreightCharge(
    dto: SaveSaleFreightChargeDto,
  ): Promise<SaleFreightChargePayload> {
    const frId = dto.frId!;
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.assertRight(tx, 'edit', 'change freight charges');
        await this.lockBands(tx);
        const existing = await tx.saleFreightCharge.findFirst({
          where: {
            frId,
            frIsDeleted: false,
          },
        });
        if (!existing) {
          throwSalesNotFound<SaleFreightChargeErrorDetail, SaleFreightChargeErrorResponse>(
            'Sale freight charge not found',
            'frId',
            `No active sale freight charge found with id ${frId}`,
            SaleFreightChargeErrorCode.NOT_FOUND,
          );
        }
        const data: Prisma.SaleFreightChargeUncheckedUpdateInput = {
          frModifiedOn: new Date(),
          frModifiedBy: resolveActor(dto.frModifiedBy, this.requestContextService.getUserId()),
        };
        this.applyOptionalFields(data, dto);
        const ratePerKg = dto.frRatePerKg ?? existing.frRatePerKg;
        if (ratePerKg !== null) {
          Object.assign(data, BAND_ZEROES, { frRatePerKg: ratePerKg });
          await this.assertBand(tx, {
            frId,
            companyId: dto.frCompanyId !== undefined ? dto.frCompanyId : existing.frCompanyId,
            branchId: dto.frBranchId !== undefined ? dto.frBranchId : existing.frBranchId,
            from: (dto.frFromKm !== undefined ? dto.frFromKm : existing.frFromKm) ?? 0,
            to: (dto.frToKm !== undefined ? dto.frToKm : existing.frToKm) ?? 0,
            live: dto.frIsActive ?? existing.frIsActive,
          });
        }
        const updated = await tx.saleFreightCharge.update({
          where: { frId },
          data,
        });
        const payload = this.toPayload(updated);
        await this.auditLogService.logEntityChange(
          {
            action: 'update',
            tableName: SALE_FREIGHT_CHARGE_TABLE_NAME,
            screenName: SALE_FREIGHT_CHARGE_AUDIT_SCREEN_NAME,
            screenType: 'master',
            pk: frId,
            displayName: `FR-${payload.frFromKm}-${payload.frToKm}`,
            originalRecord: this.toPayload(existing),
            modifiedRecord: payload,
            userId: payload.frModifiedBy,
            notes: 'Sale freight charge updated',
          },
          tx,
        );
        return payload;
      });
    } catch (error: unknown) {
      this.handleWriteError(error);
      throw error;
    }
  }
  private assertRight(
    client: Pick<Client, '$queryRaw'>,
    right: MenuRight,
    action: string,
  ): Promise<unknown> {
    return assertMenuRight(client, {
      userId: this.requestContextService.getUserId() ?? null,
      menuId: FREIGHT_MENU_ID,
      right,
      codePrefix: FREIGHT_RIGHT_PREFIX,
      action,
    });
  }
  /**
   * One band save at a time, held to the commit: two saves at once would each read the table
   * without the other's band and both pass assertBand. Taken BEFORE the row is read, so an edit is
   * checked on the row as the last save left it. An advisory lock: the check is over rows that do
   * not exist yet, which no row lock can hold.
   */
  private async lockBands(tx: Client): Promise<void> {
    await tx.$queryRaw`SELECT count(pg_advisory_xact_lock(hashtext('sale_freight_band'), 0))::int AS locked`;
  }
  /**
   * Sales Bill R3 (S1): a ₹-a-kg band runs from a lower to a higher km and shares no km with
   * another live band of the SAME company and branch (blank = blank; both ends belong to the
   * band). A branch's band may lie inside its company's: the bill takes the closer one. The
   * same band twice is the unique index's refusal, 409 FREIGHT_RANGE_EXISTS.
   */
  private async assertBand(
    tx: Client,
    band: {
      frId: string | null;
      companyId: string | null;
      branchId: string | null;
      from: number;
      to: number;
      live: boolean;
    },
  ): Promise<void> {
    const { from, to } = band;
    if (to <= from) {
      throwUnprocessable<SaleFreightChargeErrorDetail>('Wrong km range', [
        {
          field: 'frToKm',
          message: `To km (${to}) must be more than from km (${from})`,
          code: SaleFreightChargeErrorCode.RANGE_INVALID,
          params: { from, to },
        },
      ]);
    }
    if (!band.live) {
      return;
    }
    const other = await tx.saleFreightCharge.findFirst({
      where: {
        ...(band.frId ? { frId: { not: band.frId } } : {}),
        frCompanyId: band.companyId,
        frBranchId: band.branchId,
        frRatePerKg: { not: null },
        frIsDeleted: false,
        frIsActive: true,
        frFromKm: { lte: to },
        frToKm: { gte: from },
      },
      orderBy: { frFromKm: 'asc' },
      select: { frFromKm: true, frToKm: true },
    });
    if (!other) {
      return;
    }
    if (other.frFromKm === from && other.frToKm === to) {
      throwSalesConflict<SaleFreightChargeErrorDetail, SaleFreightChargeErrorResponse>(
        'Sale freight charge already exists',
        [RANGE_EXISTS_DETAIL],
      );
    }
    const [otherFrom, otherTo] = [other.frFromKm ?? 0, other.frToKm ?? 0];
    throwUnprocessable<SaleFreightChargeErrorDetail>('Bands overlap', [
      {
        field: 'frFromKm',
        message: `${from}-${to} km overlaps the band ${otherFrom}-${otherTo} km of the same company and branch`,
        code: SaleFreightChargeErrorCode.BAND_OVERLAPS,
        params: { from, to, otherFrom, otherTo },
      },
    ]);
  }
  private handleWriteError(error: unknown): void {
    throwOnUniqueConstraintError<SaleFreightChargeErrorDetail, SaleFreightChargeErrorResponse>(
      error,
      'Sale freight charge already exists',
      [RANGE_EXISTS_DETAIL],
    );
    if (isForeignKeyConstraintError(error)) {
      throwSalesBadRequest<SaleFreightChargeErrorDetail, SaleFreightChargeErrorResponse>(
        'Invalid relation reference',
        [
          {
            field: 'request',
            message: 'Referenced company or branch does not exist',
            code: SaleFreightChargeErrorCode.REFERENCE_NOT_FOUND,
          },
        ],
      );
    }
  }
  private applyOptionalFields(
    data:
      | Prisma.SaleFreightChargeUncheckedCreateInput
      | Prisma.SaleFreightChargeUncheckedUpdateInput,
    dto: SaveSaleFreightChargeDto,
  ): void {
    applyPresentFields(data, dto, SALE_FREIGHT_CHARGE_OPTIONAL_FIELDS);
  }
  private toPayload(
    record: SaleFreightCharge | SaleFreightChargeWithRelations,
  ): SaleFreightChargePayload {
    return {
      frId: record.frId,
      frCompanyId: record.frCompanyId,
      frCompanyName: 'company' in record ? (record.company?.compName ?? null) : null,
      frBranchId: record.frBranchId,
      frBranchName: 'branch' in record ? (record.branch?.brName ?? null) : null,
      frFromKm: record.frFromKm,
      frToKm: record.frToKm,
      frFreightChrg: record.frFreightChrg ? toNumber(record.frFreightChrg) : null,
      frFromWeight: record.frFromWeight ? toNumber(record.frFromWeight) : null,
      frToWeight: record.frToWeight ? toNumber(record.frToWeight) : null,
      frRatePerKg: record.frRatePerKg === null ? null : toNumber(record.frRatePerKg),
      frIsActive: record.frIsActive,
      frIsDeleted: record.frIsDeleted,
      frSyncDate: record.frSyncDate ? record.frSyncDate.toISOString() : null,
      frCreatedOn: record.frCreatedOn.toISOString(),
      frCreatedBy: record.frCreatedBy,
      frModifiedOn: record.frModifiedOn.toISOString(),
      frModifiedBy: record.frModifiedBy,
    };
  }
}
