import { Prisma, SaleOrder } from '@prisma/client';
import { throwSalesConflict } from 'src/common/utils/module-service.utils';
import { throwSalesLocked } from '../posting/sales.errors';
import { SALES_ERROR_CODES } from '../posting/types/posting.types';
import type { SaveSaleOrderDto } from './dto/save-sale-order.dto';
import { SaleOrderErrorCode } from './types/sale-order-error-codes';

/**
 * Two screens on one order (24-12-2026): the second save silently put back what the first had
 * changed. The screen sends the so_modified_on it loaded. Every edit, confirm and cancel moves
 * it, and so does a bill or challan that draws on the order: the screen would be showing old
 * delivered quantities. Call it with the row read under the order's lock. A client that sends
 * no soBaseModifiedOn is not checked.
 */
export function assertOrderNotChanged(
  stored: Pick<SaleOrder, 'soModifiedOn'>,
  dto: Pick<SaveSaleOrderDto, 'soBaseModifiedOn'>,
): void {
  if (dto.soBaseModifiedOn === undefined) {
    return;
  }
  const loaded = dto.soBaseModifiedOn === null ? null : new Date(dto.soBaseModifiedOn).getTime();
  if (loaded !== (stored.soModifiedOn?.getTime() ?? null)) {
    throwSalesLocked(
      'This order has been changed since you opened it. Open it again and make the change again.',
      SALES_ERROR_CODES.REVISION_STALE,
      'soBaseModifiedOn',
    );
  }
}

/**
 * A price level that is not in inventory.item_price_levels, on the order or a line: refused by
 * name, where fk_soi_price_level answered a bare 500. One that was switched off since still
 * passes, so an old order can be edited.
 */
export async function assertPriceLevelsExist(
  tx: Pick<Prisma.TransactionClient, 'itemPriceLevel'>,
  dto: Pick<SaveSaleOrderDto, 'soPriceLevel' | 'items'>,
): Promise<void> {
  const named = [
    { field: 'soPriceLevel', level: dto.soPriceLevel },
    ...(dto.items ?? []).map((i, n) => ({
      field: `items.${n}.soiPriceLevel`,
      level: i.soiPriceLevel,
    })),
  ].filter((x): x is { field: string; level: number } => typeof x.level === 'number');
  if (named.length === 0) {
    return;
  }
  const found = await tx.itemPriceLevel.findMany({
    where: { iplId: { in: [...new Set(named.map((x) => x.level))] } },
    select: { iplId: true },
  });
  const known = new Set(found.map((l) => l.iplId));
  const wrong = named.filter((x) => !known.has(x.level));
  if (wrong.length > 0) {
    throwSalesConflict(
      'Price level not found',
      wrong.map((x) => ({
        field: x.field,
        message: `There is no price level ${x.level}`,
        code: SaleOrderErrorCode.PRICE_LEVEL_NOT_FOUND,
      })),
    );
  }
}
