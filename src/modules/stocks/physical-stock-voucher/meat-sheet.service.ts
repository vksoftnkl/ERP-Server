import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { throwUnprocessable, type ModuleErrorDetail } from 'src/common/utils/module-shared.utils';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { accYearOf } from 'src/modules/till/till-dates';
import { businessTodayFor, readDayCutoff } from 'src/modules/txn-date/business-day';
import { StockConversionGateway } from '../stock-conversion/stock-conversion.gateway';
import type {
  PagedResult,
  StockCountSheetRow,
  StockPostHooks,
  StockSaveInternals,
  StockVoucherPayload,
} from '../stock-voucher/types/stock-voucher.types';
import type { SavePhysicalStockVoucherDto } from './dto/save-physical-stock-voucher.dto';

type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** The refusals of a meat count, phone and desktop. Wording: prisma/seed/Error_Messages.json. */
export const MEAT_COUNT_CODES = {
  NOTHING: 'MEAT_COUNT_NOTHING',
  NO_STOCK: 'MEAT_COUNT_NO_STOCK',
  MANY_LOTS: 'MEAT_COUNT_MANY_LOTS',
  NOT_MEAT: 'MEAT_COUNT_NOT_MEAT',
  KG_REQUIRED: 'MEAT_COUNT_KG_REQUIRED',
  KG_OUTSIDE: 'MEAT_COUNT_KG_OUTSIDE',
  COUNTED_LATER: 'MEAT_COUNT_COUNTED_LATER',
  DEAD_ABOVE_STOCK: 'MEAT_COUNT_DEAD_ABOVE_STOCK',
  CANCELLED: 'MEAT_COUNT_CANCELLED',
  /** A question: dead birds of this bird are entered since its last count. birds on the error itself; params: item, birds, time. */
  DEAD_ALREADY_ENTERED: 'MEAT_COUNT_DEAD_ALREADY_ENTERED',
} as const;
export type MeatCountCode = (typeof MEAT_COUNT_CODES)[keyof typeof MEAT_COUNT_CODES];
export type MeatCountError = ModuleErrorDetail & { params?: Record<string, string>; rule?: string; confirmable?: true };

/** A live item ("Count with weight") or an item made from one that holds stock of its own. */
export interface MeatItem {
  itemId: string;
  itemName: string;
  kind: 'BIRD' | 'MEAT';
  minKg: number | null;
  maxKg: number | null;
}

/** What the desktop needs per line to show Birds and keep Blind count on. */
export interface MeatFlags {
  countWithWeight: boolean;
  perCount: number | null;
  blindFixed: boolean;
}

const minutesOf = (clock: string): number => {
  const [h, m] = clock.split(':').map(Number);
  return h * 60 + m;
};
const DAY_MIN = 24 * 60;
const IST_MIN = 330;

/**
 * 1 = the shift-change count, 2 = the night count: 1 before the middle between shift 2's start and the end of the business
 * day. Day 04:00 and shift 2 at 13:30: the middle is 20:45. Times on the shop's clock.
 */
export function countShiftAt(at: Date, dayStart: string, shift2Start: string): 1 | 2 {
  const start = minutesOf(dayStart);
  const intoDay = (clock: number) => (((clock - start) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const shift2 = intoDay(minutesOf(shift2Start));
  return intoDay(at.getTime() / 60_000 + IST_MIN) < (shift2 + DAY_MIN) / 2 ? 1 : 2;
}

/**
 * Meat shop step 6: which items of a count are live birds or their meat, and what a sheet with them carries. Every other
 * Physical Stock sheet goes through untouched, with the three flags false / null.
 */
@Injectable()
export class MeatSheetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: StockConversionGateway,
  ) {}

  /** The meat count items of the company, birds first; `only` = just these ids. A cut with no stock of its own is not one. */
  async items(companyId: string, only?: readonly string[], client: Client = this.prisma): Promise<MeatItem[]> {
    if (only && !only.length) return [];
    const among = (alias: string) =>
      only ? Prisma.sql`AND ${Prisma.raw(alias)}.item_id = ANY(${[...new Set(only)]}::uuid[])` : Prisma.empty;
    const rows = await client.$queryRaw<Array<Omit<MeatItem, 'minKg' | 'maxKg'> & { minKg: Prisma.Decimal | null; maxKg: Prisma.Decimal | null }>>`
      SELECT l.item_id AS "itemId", l.item_name_en AS "itemName", 'BIRD' AS "kind",
             l.item_count_min_kg AS "minKg", l.item_count_max_kg AS "maxKg"
        FROM inventory.item_master l
       WHERE l.item_count_with_weight AND l.item_is_active AND NOT l.item_is_deleted AND l.item_stock_policy <> 'NO_STOCK'
         AND (l.item_company_id IS NULL OR l.item_company_id = ${companyId}::uuid) ${among('l')}
      UNION ALL
      SELECT DISTINCT m.item_id, m.item_name_en, 'MEAT', NULL::numeric, NULL::numeric
        FROM inventory.item_master l
        JOIN inventory.item_recipe_input r ON r.iri_input_item_id = l.item_id AND r.iri_is_active AND NOT r.iri_is_deleted
        JOIN inventory.item_master m ON m.item_id = r.iri_item_id AND m.item_is_active AND NOT m.item_is_deleted
         AND m.item_stock_policy <> 'NO_STOCK' AND NOT m.item_count_with_weight
       WHERE l.item_count_with_weight AND l.item_is_active AND NOT l.item_is_deleted
         AND (l.item_company_id IS NULL OR l.item_company_id = ${companyId}::uuid)
         AND (m.item_company_id IS NULL OR m.item_company_id = ${companyId}::uuid) ${among('m')}
       ORDER BY "kind", "itemName", "itemId"`;
    return rows.map((r) => ({ ...r, minKg: r.minKg?.toNumber() ?? null, maxKg: r.maxKg?.toNumber() ?? null }));
  }

  /** Kg a bird of each bird's last receipt at the branch up to the day; `before` = the entry's own time, for a cutting item's Shop inwards. */
  async perCounts(
    scope: { companyId: string; branchId: string; onDate: string; before?: Date },
    birds: readonly string[],
    client: Client = this.prisma,
  ): Promise<Map<string, Prisma.Decimal>> {
    if (!birds.length) return new Map();
    const arrivals = await this.gateway.lastArrivals(client as Prisma.TransactionClient, { ...scope, accYear: accYearOf(scope.onDate) }, birds);
    return new Map([...arrivals].map(([id, a]) => [id, a.perCount]));
  }

  /** When shift 2 starts at the branch, 'HH:MM'. */
  async shift2Start(scope: { companyId: string; branchId: string }, client: Client = this.prisma): Promise<string> {
    const [row] = await client.$queryRaw<{ v: string | null }[]>`
      SELECT out_effective_value AS v FROM public.fn_app_settings_effective(${scope.companyId}::uuid, ${scope.branchId}::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = 'meatshop.shift2_start'`;
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(row?.v ?? '') ? row.v! : '13:30';
  }

  // ─── desktop /stock/physical ─────────────────────────────────────────────

  /** count-sheet: countWithWeight, perCount, blindFixed on every row. */
  async onSheet(scope: { companyId: string; branchId: string }, page: PagedResult<StockCountSheetRow>): Promise<PagedResult<StockCountSheetRow & MeatFlags>> {
    const flags = await this.flags(scope, page.items.map((r) => r.itemId));
    return { ...page, items: page.items.map((r) => ({ ...r, ...flags(r.itemId) })) };
  }

  /** A loaded or saved sheet: the same three on every line. */
  async onDocument<T extends StockVoucherPayload>(doc: T): Promise<T> {
    const flags = await this.flags({ companyId: doc.header.companyId, branchId: doc.header.branchId }, doc.lines.map((l) => l.itemId));
    return { ...doc, lines: doc.lines.map((l) => ({ ...l, ...flags(l.itemId) })) };
  }

  /**
   * What a desktop save adds: the birds per line, and which count of the day it is. Empty on a new sheet without meat, so
   * that one is written exactly as before; on an update, null takes back what an earlier save of the sheet had.
   */
  async internalsOf(dto: SavePhysicalStockVoucherDto): Promise<StockSaveInternals> {
    const { header, lines } = dto;
    const meat = new Map((await this.items(header.companyId, lines.map((l) => l.itemId))).map((i) => [i.itemId, i]));
    const typed = lines.map((line, index) => ({ line, index })).filter(({ line }) => line.count !== undefined);
    const wrong = typed.filter(({ line }) => line.count !== null && meat.get(line.itemId)?.kind !== 'BIRD');
    if (wrong.length) {
      const names = await this.names(wrong.map(({ line }) => line.itemId));
      throwUnprocessable<MeatCountError>(
        'This physical stock count cannot be saved',
        wrong.map(({ line, index }) => notMeat(`lines.${index}.count`, names.get(line.itemId))),
      );
    }
    const birds = new Map(typed.filter(({ line }) => line.sviId || line.count !== null).map(({ line }) => [line.lineNo, line.count ?? null]));
    if (!meat.size) {
      return header.svhId ? { countShift: null, birds } : {};
    }
    const [dayStart, shift2Start] = await Promise.all([readDayCutoff(this.prisma, header), this.shift2Start(header)]);
    const at = header.docDatetime ? new Date(header.docDatetime) : ((await this.storedTime(header)) ?? new Date());
    return { countShift: countShiftAt(at, dayStart, shift2Start), birds };
  }

  /** The time a stored sheet already has: a save that sends none keeps it, so the shift must follow it and not the clock. */
  private async storedTime(header: SavePhysicalStockVoucherDto['header']): Promise<Date | null> {
    if (!header.svhId) return null;
    const [row] = await this.prisma.$queryRaw<{ at: Date }[]>`
      SELECT svh_doc_datetime AS "at" FROM stock.stock_voucher WHERE svh_id = ${header.svhId}::uuid AND svh_acc_year = ${header.accYear}::bpchar`;
    return row?.at ?? null;
  }

  /**
   * A count saved as a draft and posted later is compared with the stock at the POSTING, so that is its count time; on a meat
   * sheet the shift follows. Under the post's own locks, before the ledger rows take the time. The document date stays. Left
   * alone: a sheet whose save sent a time of its own (without one, both columns take the same now() at the insert).
   */
  readonly postingTime: StockPostHooks = {
    beforePost: async (tx, svhId) => {
      const [sheet] = await tx.$queryRaw<{ companyId: string; branchId: string; at: string; meat: boolean }[]>`
        SELECT svh_company_id AS "companyId", svh_branch_id AS "branchId", clock_timestamp()::text AS "at", svh_count_shift IS NOT NULL AS "meat"
          FROM stock.stock_voucher
         WHERE svh_id = ${svhId}::uuid AND svh_voucher_type = 'PHYSICAL' AND svh_doc_datetime = svh_created_on`;
      if (!sheet) return;
      const shift = sheet.meat
        ? countShiftAt(new Date(sheet.at), await readDayCutoff(tx, sheet), await this.shift2Start(sheet, tx))
        : null;
      await tx.$executeRaw`
        UPDATE stock.stock_voucher SET svh_doc_datetime = ${sheet.at}::timestamptz, svh_count_shift = ${shift}::smallint WHERE svh_id = ${svhId}::uuid`;
    },
  };

  async names(itemIds: readonly string[], client: Client = this.prisma): Promise<Map<string, string>> {
    const rows = await client.$queryRaw<{ id: string; name: string }[]>`
      SELECT item_id AS "id", item_name_en AS "name" FROM inventory.item_master WHERE item_id = ANY(${[...new Set(itemIds)]}::uuid[])`;
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  private async flags(scope: { companyId: string; branchId: string }, itemIds: readonly string[]): Promise<(itemId: string) => MeatFlags> {
    const meat = new Map((await this.items(scope.companyId, itemIds)).map((i) => [i.itemId, i]));
    const birds = [...meat.values()].filter((i) => i.kind === 'BIRD').map((i) => i.itemId);
    const kg = birds.length
      ? await this.perCounts({ ...scope, onDate: await businessTodayFor(this.prisma, scope) }, birds)
      : new Map<string, Prisma.Decimal>();
    return (id) => ({ countWithWeight: meat.get(id)?.kind === 'BIRD', perCount: kg.get(id)?.toNumber() ?? null, blindFixed: meat.has(id) });
  }
}

export function notMeat(field: string, name: string | undefined): MeatCountError {
  const item = name ?? 'This item';
  return {
    field,
    code: MEAT_COUNT_CODES.NOT_MEAT,
    message: `${item} is not a meat count item now. Ask the office to check its item card.`,
    params: { item },
  };
}
