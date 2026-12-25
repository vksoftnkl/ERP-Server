import { Injectable } from '@nestjs/common';
import { PriceLevel, Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { DEFAULT_ACTOR, throwNotFound } from '../../../common/utils/module-shared.utils';
import { GetPriceLevelMasterQueryDto } from './dto/get-price-level-master-query.dto';
import {
  UpdatePriceLevelItemDto,
  UpdatePriceLevelMasterDto,
} from './dto/update-price-level-master.dto';
import {
  PriceLevelMasterGetMeta,
  PriceLevelMasterPayload,
} from './types/price-level-master-api.types';
import { PriceLevelMasterErrorCode } from './types/price-level-master-error-codes';
type PriceLevelRecord = Pick<
  PriceLevel,
  | 'priceLvlId'
  | 'priceLvlName'
  | 'priceLvlShort'
  | 'priceLvlIsActive'
  | 'priceLvlIsAdmin'
  | 'priceLvlIsDeleted'
  | 'priceLvlSyncDate'
  | 'priceLvlCreatedOn'
  | 'priceLvlCreatedBy'
  | 'priceLvlModifiedOn'
  | 'priceLvlModifiedBy'
>;
@Injectable()
export class PriceLevelMasterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContextService: RequestContextService,
  ) {}
  async get(
    queryDto: GetPriceLevelMasterQueryDto,
  ): Promise<{ items: PriceLevelMasterPayload[]; meta: PriceLevelMasterGetMeta }> {
    const where: Prisma.PriceLevelWhereInput = {};
    if (queryDto.priceLvlId !== undefined) {
      where.priceLvlId = queryDto.priceLvlId;
    }
    const records = await this.prisma.priceLevel.findMany({
      where,
      orderBy: [{ priceLvlId: 'asc' }],
      select: {
        priceLvlId: true,
        priceLvlName: true,
        priceLvlShort: true,
        priceLvlIsActive: true,
        priceLvlIsAdmin: true,
        priceLvlIsDeleted: true,
        priceLvlSyncDate: true,
        priceLvlCreatedOn: true,
        priceLvlCreatedBy: true,
        priceLvlModifiedOn: true,
        priceLvlModifiedBy: true,
      },
    });
    if (queryDto.priceLvlId !== undefined && records.length === 0) {
      const message = `Price level not found for priceLvlId ${queryDto.priceLvlId}`;
      throwNotFound(message, 'priceLvlId', message, PriceLevelMasterErrorCode.NOT_FOUND);
    }
    const items = records.map((record) => this.toPayload(record));
    return {
      items,
      meta: {
        priceLvlId: queryDto.priceLvlId,
        count: items.length,
      },
    };
  }
  async update(updateDto: UpdatePriceLevelMasterDto): Promise<PriceLevelMasterPayload[]> {
    const ids = updateDto.priceLevels.map((item) => item.priceLvlId);
    const existing = await this.prisma.priceLevel.findMany({
      where: { priceLvlId: { in: ids } },
      select: { priceLvlId: true, priceLvlIsActive: true, priceLvlIsAdmin: true },
    });
    const foundIds = new Set(existing.map((record) => record.priceLvlId));
    const missing = ids.filter((id) => !foundIds.has(id));
    if (missing.length > 0) {
      const message = `Price level(s) not found for priceLvlId(s): ${missing.join(', ')}`;
      throwNotFound(message, 'priceLevels', message, PriceLevelMasterErrorCode.NOT_FOUND);
    }

    const actor = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
    const before = new Map(existing.map((record) => [record.priceLvlId, record]));
    const updates = updateDto.priceLevels.map((item) => {
      const data: Prisma.PriceLevelUpdateInput = {};
      if (item.priceLvlName !== undefined) {
        data.priceLvlName = item.priceLvlName;
      }
      if (item.priceLvlShort !== undefined) {
        data.priceLvlShort = item.priceLvlShort;
      }
      if (item.priceLvlIsActive !== undefined) {
        data.priceLvlIsActive = item.priceLvlIsActive;
      }
      if (item.priceLvlIsAdmin !== undefined) {
        data.priceLvlIsAdmin = item.priceLvlIsAdmin;
      }
      data.priceLvlModifiedOn = new Date();
      data.priceLvlModifiedBy = actor;

      return this.prisma.priceLevel.update({
        where: { priceLvlId: item.priceLvlId },
        data,
        select: {
          priceLvlId: true,
          priceLvlName: true,
          priceLvlShort: true,
          priceLvlIsActive: true,
          priceLvlIsAdmin: true,
          priceLvlIsDeleted: true,
          priceLvlSyncDate: true,
          priceLvlCreatedOn: true,
          priceLvlCreatedBy: true,
          priceLvlModifiedOn: true,
          priceLvlModifiedBy: true,
        },
      });
    });
    const mirrors = updateDto.priceLevels.map((item) =>
      this.prisma.itemPriceLevel.updateMany({
        where: { iplId: item.priceLvlId },
        data: this.toItemPriceLevel(item, before.get(item.priceLvlId)!, actor),
      }),
    );
    // One transaction, the master's rows first.
    const results = await this.prisma.$transaction([...updates, ...mirrors]);
    const records = results.slice(0, updates.length) as PriceLevelRecord[];

    return records.map((record) => this.toPayload(record));
  }

  /**
   * inventory.item_price_levels holds the same seven levels (same ids): the customer's Price
   * Level field reads its names, and documents reference it. The names follow every save.
   * Active and Admin follow only when this save CHANGES them: the two tables differ today, and
   * switching a level off there would take it from customers who are on it.
   */
  private toItemPriceLevel(
    item: UpdatePriceLevelItemDto,
    before: Pick<PriceLevel, 'priceLvlIsActive' | 'priceLvlIsAdmin'>,
    actor: string,
  ): Prisma.ItemPriceLevelUpdateManyMutationInput {
    const data: Prisma.ItemPriceLevelUpdateManyMutationInput = {
      iplModifiedOn: new Date(),
      iplModifiedBy: actor,
    };
    if (item.priceLvlName !== undefined) data.iplName = item.priceLvlName;
    if (item.priceLvlShort) data.iplUname = item.priceLvlShort; // NOT NULL there: a cleared one stays
    if (item.priceLvlIsActive !== undefined && item.priceLvlIsActive !== before.priceLvlIsActive) {
      data.iplStatus = item.priceLvlIsActive;
    }
    if (item.priceLvlIsAdmin !== undefined && item.priceLvlIsAdmin !== before.priceLvlIsAdmin) {
      data.iplAdmin = item.priceLvlIsAdmin;
    }
    return data;
  }

  private toPayload(record: PriceLevelRecord): PriceLevelMasterPayload {
    return {
      priceLvlId: record.priceLvlId,
      priceLvlName: record.priceLvlName,
      priceLvlShort: record.priceLvlShort,
      priceLvlIsActive: record.priceLvlIsActive,
      priceLvlIsAdmin: record.priceLvlIsAdmin,
      priceLvlIsDeleted: record.priceLvlIsDeleted,
      priceLvlSyncDate: record.priceLvlSyncDate?.toISOString() ?? null,
      priceLvlCreatedOn: record.priceLvlCreatedOn.toISOString(),
      priceLvlCreatedBy: record.priceLvlCreatedBy,
      priceLvlModifiedOn: record.priceLvlModifiedOn.toISOString(),
      priceLvlModifiedBy: record.priceLvlModifiedBy,
    };
  }
}
