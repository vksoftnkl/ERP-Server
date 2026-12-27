import { HttpException, type Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { throwConflict, throwUnprocessable, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import { MEAT_COUNT_CODES, type MeatCountError, type MeatItem } from '../../modules/stocks/physical-stock-voucher/meat-sheet.service';
import type { SaveStockAdjustmentDto } from '../../modules/stocks/stock-adjustment/dto/save-stock-adjustment.dto';
import type { StockAdjustmentService } from '../../modules/stocks/stock-adjustment/stock-adjustment.service';
import { laterCountsOf } from '../../modules/stocks/stock-voucher/count-at-time';
import { NEGATIVE_STOCK_MESSAGE_FRAGMENT, STOCK_ENGINE_SQLSTATE_STATUS } from '../../modules/stocks/stock-voucher/types/stock-voucher.types';
import { STOCK_DB_ERROR_CODES, StockErrorCode } from '../../modules/stocks/types/stock-error-codes';
import { istIso } from '../../modules/txn-date/business-day';
import { MobileErrorCode } from '../common/mobile-error-codes';

/** What a Meat count and a Mortality entry share: dead birds are the same Damage write-off in both. */
type Tx = Prisma.TransactionClient;
type Dec = Prisma.Decimal;

/** A line or a dead-birds entry, with its place in the request and its kg worked out. */
export interface MeatEntry {
  field: string;
  item: MeatItem;
  birds: number | null;
  kg: Dec;
}

/** One entry a later count covers. The phone takes these out and sends the rest under the same clientUuid. */
interface CountedLater extends MeatCountError {
  itemId: string;
  itemName: string;
  godownId: string;
  godownName: string;
  kind: 'COUNT' | 'DEAD';
  /** In lines[] or dead[], as sent; 0 on /mortality, which sends one. */
  index: number;
  laterRefno: string;
  laterCountedAt: string;
}

/** Dead birds, or birds, whose kg cannot be worked out. */
export function kgUnknown(field: string, item: MeatItem): MeatCountError {
  return {
    field,
    code: MEAT_COUNT_CODES.KG_REQUIRED,
    message: `${item.itemName} has no bird receipt yet, so the kg is not known. Weigh the birds and type the kg.`,
    params: { item: item.itemName },
  };
}

/** The kg a bird against the item card; null = inside its limits, or it has none. */
export function kgOutside(field: string, item: MeatItem, birds: number, kg: Dec): MeatCountError | null {
  const aBird = birds > 0 ? kg.dividedBy(birds) : kg;
  const { minKg: min, maxKg: max } = item;
  if (!((min !== null && aBird.lessThan(min)) || (max !== null && aBird.greaterThan(max)))) return null;
  const limits = min !== null && max !== null ? `${min.toFixed(3)} to ${max.toFixed(3)}` : min !== null ? `${min.toFixed(3)} or more` : `${max!.toFixed(3)} or less`;
  return {
    field,
    code: MEAT_COUNT_CODES.KG_OUTSIDE,
    message: `${item.itemName}: ${aBird.toFixed(3)} kg a bird. The item allows ${limits}.`,
    params: { item: item.itemName, kg: aBird.toFixed(3), limits },
  };
}

/** One Damage write-off of dead birds in the caller's transaction, under the phone's id and at the entry's own time. */
export async function postDead(
  adjustments: StockAdjustmentService,
  logger: Logger,
  tx: Tx,
  d: {
    header: { accYear: string; companyId: string; branchId: string; deviceId: string; docDate: string; post: boolean };
    godown: { id: string; name: string };
    lot: { lotId: string; baseUomId: string };
    entry: MeatEntry;
    id: string;
    at: Date;
    reasonId: string | null;
    remarks: string | null;
  },
): Promise<void> {
  const kg = d.entry.kg.toNumber();
  const body = {
    header: { ...d.header, voucherType: 'DAMAGE', fromGodownId: d.godown.id, reasonId: d.reasonId, remarks: d.remarks },
    lines: [
      {
        lineNo: 1, itemId: d.entry.item.itemId, uomId: d.lot.baseUomId, baseUomId: d.lot.baseUomId, toBaseFactor: 1,
        qty: kg, baseQty: kg, godownId: d.godown.id, lotId: d.lot.lotId, bucket: 'SALEABLE',
      },
    ],
  };
  await withoutFigures(logger, d.entry, d.godown.name, () =>
    adjustments.save(body as unknown as SaveStockAdjustmentDto, { tx, newSvhId: d.id, docTime: d.at, birds: new Map([[1, d.entry.birds]]) }),
  );
}

/**
 * Every entry a later count of the same item and godown covers, at once: the owner's rule is to refuse those only, so the
 * rest can be sent again without them. Nothing is written yet, the ids stay free.
 */
export async function requireNoLaterCount(
  tx: Tx,
  scope: { companyId: string; branchId: string },
  godown: { id: string; name: string },
  entries: readonly MeatEntry[],
  lots: ReadonlyMap<string, { lotId: string }>,
  at: Date,
): Promise<void> {
  const lotOf = (e: MeatEntry) => lots.get(e.item.itemId)!.lotId;
  const later = await laterCountsOf(tx, { ...scope, godownId: godown.id, lotIds: [...new Set(entries.map(lotOf))], at });
  const covered = entries.flatMap((e): CountedLater[] => {
    const by = later.get(lotOf(e));
    if (!by) return [];
    const [list, index] = e.field.split('.');
    const { itemId, itemName } = e.item;
    const laterCountedAt = istIso(by.at);
    return [
      {
        field: e.field,
        code: MEAT_COUNT_CODES.COUNTED_LATER,
        message:
          index === undefined
            ? `${itemName} in ${godown.name} was counted later (${by.refno}). That count already left these birds out.`
            : `${itemName} in ${godown.name} was counted again later (${by.refno}). Take it out and save the rest.`,
        ...(index === undefined ? { rule: 'MORTALITY' } : {}),
        params: { item: itemName, godown: godown.name, refno: by.refno, time: laterCountedAt.slice(11, 16) },
        itemId, itemName, godownId: godown.id, godownName: godown.name,
        kind: list === 'lines' ? 'COUNT' : 'DEAD',
        index: Number(index ?? 0),
        laterRefno: by.refno,
        laterCountedAt,
      },
    ];
  });
  if (covered.length) throwConflict<CountedLater>('Counted again since', covered);
}

/**
 * The engine words its refusals with the stock ("this godown holds 933.832"), and a counter must not read it. Its code goes
 * out, its own words only into the log. dead = the dead birds being written: more of them than the stock has its own code.
 */
export async function withoutFigures<T>(logger: Logger, dead: MeatEntry | null, godown: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (e) {
    const refused = refusalOf(e);
    if (!refused) throw e;
    logger.warn(`Meat count refused: ${JSON.stringify(refused.errors.map((x) => [x.code, x.message]))}`);
    if (dead && refused.errors.some((x) => x.code === StockErrorCode.INSUFFICIENT_STOCK || x.code === StockErrorCode.NEGATIVE_BLOCKED)) {
      const item = dead.item.itemName;
      throwUnprocessable<MeatCountError>('This count cannot be saved', [
        { field: dead.field, code: MEAT_COUNT_CODES.DEAD_ABOVE_STOCK, message: `${item}: more dead birds than ${godown} has in stock.`, params: { item, godown } },
      ]);
    }
    const message = 'The stock could not be changed for this count.';
    throw new HttpException(
      { success: false, message, errors: refused.errors.map((x) => ({ field: dead?.field ?? 'lines', code: x.code, message })) },
      refused.status,
    );
  }
}

/** The one saleable lot of each item in the godown: none = it never came in there, several = the desktop's work. */
export async function requireLots(
  tx: Tx,
  scope: { companyId: string; branchId: string },
  godown: { id: string; name: string },
  entries: readonly MeatEntry[],
): Promise<Map<string, { lotId: string; baseUomId: string }>> {
  const held = await meatLots(tx, { ...scope, itemIds: entries.map((e) => e.item.itemId), godownIds: [godown.id] });
  const out = new Map<string, { lotId: string; baseUomId: string }>();
  const errors: MeatCountError[] = [];
  for (const { field, item } of entries) {
    const lots = held.filter((h) => h.itemId === item.itemId);
    if (lots.length === 1) {
      out.set(item.itemId, lots[0]);
      continue;
    }
    const params = { item: item.itemName, godown: godown.name };
    errors.push(
      lots.length
        ? { field, code: MEAT_COUNT_CODES.MANY_LOTS, message: `${item.itemName} has more than one batch in ${godown.name}. Count it on the desktop, in Physical Stock.`, params }
        : { field, code: MEAT_COUNT_CODES.NO_STOCK, message: `${item.itemName} was never received in ${godown.name}. Save its receipt or cleaning first.`, params },
    );
  }
  if (errors.length) throwUnprocessable<MeatCountError>('This count cannot be saved', errors);
  return out;
}

export function meatLots(
  client: Pick<Tx, '$queryRaw'>,
  q: { companyId: string; branchId: string; itemIds: string[]; godownIds: string[] },
): Promise<Array<{ itemId: string; godownId: string; lotId: string; baseUomId: string }>> {
  return client.$queryRaw`
    SELECT sbl_item_id AS "itemId", sbl_godown_id AS "godownId", sbl_lot_id AS "lotId", sbl_base_uom_id AS "baseUomId"
      FROM stock.stock_balance
     WHERE sbl_company_id = ${q.companyId}::uuid AND sbl_branch_id = ${q.branchId}::uuid AND sbl_bucket = 'SALEABLE'
       AND sbl_item_id = ANY(${[...new Set(q.itemIds)]}::uuid[]) AND sbl_godown_id = ANY(${q.godownIds}::uuid[]) AND NOT sbl_is_deleted`;
}

export async function requireGodown(client: Pick<Tx, '$queryRaw'>, godownId: string, branchId: string): Promise<{ id: string; name: string }> {
  const [row] = await client.$queryRaw<{ id: string; name: string }[]>`
    SELECT gdl_id AS "id", gdl_name AS "name" FROM inventory.godown_locations
     WHERE gdl_id = ${godownId}::uuid AND gdl_branch_id = ${branchId}::uuid AND gdl_is_active AND NOT gdl_is_deleted`;
  if (!row) {
    throwUnprocessable<ModuleErrorDetail>('Godown not found', [
      { field: 'godownId', code: MobileErrorCode.GODOWN_INVALID, message: `Godown ${godownId} is not an active godown of this branch.` },
    ]);
  }
  return row;
}

/** A refusal of the stock engine, thrown by the server or raised in the database; null = no refusal but a failure. */
function refusalOf(e: unknown): { status: number; errors: Array<{ code: string; message: string }> } | null {
  if (e instanceof HttpException) {
    const { errors } = e.getResponse() as { errors?: Array<{ code: string; message: string }> };
    return { status: e.getStatus(), errors: errors?.length ? errors : [{ code: STOCK_DB_ERROR_CODES['23514'], message: e.message }] };
  }
  const { code, message } = (e as { meta?: { code?: string; message?: string } } | null)?.meta ?? {};
  const status = code ? STOCK_ENGINE_SQLSTATE_STATUS[code] : undefined;
  if (!code || !status) return null;
  const negative = code === '23514' && (message ?? '').toLowerCase().includes(NEGATIVE_STOCK_MESSAGE_FRAGMENT);
  return { status: negative ? 409 : status, errors: [{ code: negative ? StockErrorCode.NEGATIVE_BLOCKED : STOCK_DB_ERROR_CODES[code], message: message ?? '' }] };
}
