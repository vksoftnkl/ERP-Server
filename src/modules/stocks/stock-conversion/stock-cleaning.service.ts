import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { StockConversionGateway } from './stock-conversion.gateway';
import { istIso } from './stock-conversion.present';
import { D, sum, type Dec } from './stock-conversion.rules';

/**
 * Meat shop step 4: what a cleaning entry reads (the shop app; the desktop may use it too). It writes nothing: a cleaning
 * IS a Stock Conversion (Make) whose input is counted with weight, saved through /stock/conversion/save.
 */
export interface CleaningSetup {
  /** One row per meat item made from a live item. */
  items: Array<{
    itemId: string;
    itemName: string;
    inputItemId: string;
    inputName: string;
    /** Kg a bird of the last posted receipt; null = none yet, the live kg must be typed. */
    perCount: number | null;
    receiptNo: string | null;
    receiptDate: string | null;
    minKg: number | null;
    maxKg: number | null;
    /** The live item's saleable stock at the branch, by godown. */
    stock: Array<{ godownId: string; godownName: string; kg: number }>;
  }>;
  staff: Array<{ empId: string; name: string }>;
  godowns: Array<{ godownId: string; name: string }>;
}

export interface CleaningDay {
  docDate: string;
  rows: Array<{
    scvId: string;
    accYear: string;
    refno: string;
    status: string;
    savedAt: string | null;
    inputItemId: string;
    inputName: string;
    empId: string | null;
    cleanedBy: string | null;
    /** null = a draft without its birds yet. */
    birds: number | null;
    liveKg: number;
    cleanedKg: number;
    madePct: number | null;
  }>;
  /** Posted cleanings only, per live item: kinds of bird are never mixed into one %. */
  totals: Array<CleaningSum & { inputItemId: string; inputName: string }>;
  byCleaner: Array<CleaningSum & { inputItemId: string; inputName: string; empId: string | null; cleanedBy: string | null }>;
}

export interface CleaningMadeFrom {
  itemName: string;
  inputName: string;
  counted: boolean;
  recipeLineNo: number | null;
}

interface CleaningSum {
  entries: number;
  birds: number;
  liveKg: number;
  cleanedKg: number;
  madePct: number | null;
}

interface DayRow {
  scvId: string;
  accYear: string;
  refno: string;
  status: string;
  savedAt: Date;
  inputItemId: string;
  inputName: string;
  empId: string | null;
  cleanedBy: string | null;
  birds: number | null;
  liveKg: Prisma.Decimal;
  cleanedKg: Prisma.Decimal;
}

const pct = (cleaned: Dec, live: Dec): number | null => (live.greaterThan(0) ? cleaned.times(100).dividedBy(live).toDecimalPlaces(1).toNumber() : null);

@Injectable()
export class StockCleaningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: StockConversionGateway,
  ) {}

  async setup(q: { companyId: string; branchId: string; accYear: string; docDate: string }): Promise<CleaningSetup> {
    const [items, staff, godowns] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{ itemId: string; itemName: string; inputItemId: string; inputName: string; minKg: Prisma.Decimal | null; maxKg: Prisma.Decimal | null }>
      >`
        SELECT DISTINCT m.item_id AS "itemId", m.item_name_en AS "itemName", l.item_id AS "inputItemId", l.item_name_en AS "inputName",
               l.item_count_min_kg AS "minKg", l.item_count_max_kg AS "maxKg"
          FROM inventory.item_master l
          JOIN inventory.item_recipe_input r ON r.iri_input_item_id = l.item_id AND r.iri_is_active AND NOT r.iri_is_deleted
          JOIN inventory.item_master m ON m.item_id = r.iri_item_id AND m.item_is_active AND NOT m.item_is_deleted
           AND m.item_stock_policy <> 'NO_STOCK'
         WHERE l.item_count_with_weight AND l.item_is_active AND NOT l.item_is_deleted
           AND (l.item_company_id IS NULL OR l.item_company_id = ${q.companyId}::uuid)
           AND (m.item_company_id IS NULL OR m.item_company_id = ${q.companyId}::uuid)
         ORDER BY l.item_name_en, m.item_name_en`,
      this.prisma.$queryRaw<CleaningSetup['staff']>`
        SELECT emp_id AS "empId", emp_name AS "name" FROM public.employee_master
         WHERE emp_is_active AND NOT emp_is_deleted
           AND (emp_company_id IS NULL OR emp_company_id = ${q.companyId}::uuid)
           AND (emp_branch_id IS NULL OR emp_branch_id = ${q.branchId}::uuid)
         ORDER BY emp_name`,
      this.prisma.$queryRaw<CleaningSetup['godowns']>`
        SELECT gdl_id AS "godownId", gdl_name AS "name" FROM inventory.godown_locations
         WHERE gdl_branch_id = ${q.branchId}::uuid AND gdl_is_active AND NOT gdl_is_deleted ORDER BY gdl_name`,
    ]);
    const live = items.map((i) => i.inputItemId);
    const [arrivals, onHand] = await Promise.all([
      this.gateway.lastArrivals(this.prisma, { ...q, onDate: q.docDate }, live),
      this.gateway.onHand(this.prisma, { companyId: q.companyId, branchId: q.branchId, usableOn: q.docDate }, live),
    ]);
    return {
      items: items.map((i) => {
        const a = arrivals.get(i.inputItemId);
        return {
          ...i,
          minKg: i.minKg?.toNumber() ?? null,
          maxKg: i.maxKg?.toNumber() ?? null,
          perCount: a?.perCount.toNumber() ?? null,
          receiptNo: a?.refno ?? null,
          receiptDate: a?.docDate ?? null,
          stock: godowns.map((g) => ({ godownId: g.godownId, godownName: g.name, kg: onHand(i.inputItemId, g.godownId).toNumber() })).filter((s) => s.kg !== 0),
        };
      }),
      staff,
      godowns,
    };
  }

  /**
   * How this meat is made from this bird now: the bird's "Count with weight" tick and its Made from line (null = the meat
   * is not made from it). Of several lines, the one where the bird is the first choice. null = an item is not there.
   */
  async madeFrom(itemId: string, inputItemId: string): Promise<CleaningMadeFrom | null> {
    const [row] = await this.prisma.$queryRaw<CleaningMadeFrom[]>`
      SELECT m.item_name_en AS "itemName", l.item_name_en AS "inputName", l.item_count_with_weight AS "counted",
             r.iri_line_no::int AS "recipeLineNo"
        FROM inventory.item_master m
        JOIN inventory.item_master l ON l.item_id = ${inputItemId}::uuid
        /* LEFT: a bird taken out of Made from must still be named in the refusal */
        LEFT JOIN inventory.item_recipe_input r ON r.iri_item_id = m.item_id AND r.iri_input_item_id = l.item_id
         AND r.iri_is_active AND NOT r.iri_is_deleted
       WHERE m.item_id = ${itemId}::uuid
       ORDER BY r.iri_choice_no, r.iri_line_no
       LIMIT 1`;
    return row ?? null;
  }

  /** The day's cleanings, newest first; a cancelled one is left out. */
  async day(q: { companyId: string; branchId: string; accYear: string; docDate: string }): Promise<CleaningDay> {
    const rows = await this.prisma.$queryRaw<DayRow[]>`
      SELECT h.scv_id AS "scvId", btrim(h.scv_acc_year) AS "accYear", h.scv_refno AS "refno", h.scv_status AS "status",
             h.scv_doc_datetime AS "savedAt", n.scvn_input_item_id AS "inputItemId", i.item_name_en AS "inputName",
             h.scv_packed_by_emp_id AS "empId", e.emp_name AS "cleanedBy", n.scvn_count AS "birds",
             COALESCE(n.scvn_actual_qty, 0) AS "liveKg", n.scvn_needed_qty AS "cleanedKg"
        FROM stock.stock_conversion h
        JOIN stock.stock_conversion_input n ON n.scvn_conversion_id = h.scv_id AND n.scvn_acc_year = h.scv_acc_year
         AND NOT n.scvn_is_deleted
        /* a draft may wait for its birds; a posted one keeps them when the item's tick is taken off */
        JOIN inventory.item_master i ON i.item_id = n.scvn_input_item_id AND (n.scvn_count IS NOT NULL OR i.item_count_with_weight)
        /* LEFT: a draft may not say yet who cleaned */
        LEFT JOIN public.employee_master e ON e.emp_id = h.scv_packed_by_emp_id
       WHERE h.scv_company_id = ${q.companyId}::uuid AND h.scv_branch_id = ${q.branchId}::uuid AND h.scv_acc_year = ${q.accYear}::bpchar
         AND h.scv_doc_date = ${q.docDate}::date AND h.scv_status <> 'CANCELLED' AND NOT h.scv_is_deleted
       ORDER BY h.scv_doc_datetime DESC, n.scvn_row_no`;
    const posted = rows.filter((r) => r.status === 'POSTED' && r.birds !== null);
    const add = (list: DayRow[]): CleaningSum => {
      const live = sum(list.map((r) => D(r.liveKg)));
      const cleaned = sum(list.map((r) => D(r.cleanedKg)));
      return { entries: list.length, birds: list.reduce((n, r) => n + (r.birds ?? 0), 0), liveKg: live.toNumber(), cleanedKg: cleaned.toNumber(), madePct: pct(cleaned, live) };
    };
    const groups = (key: (r: DayRow) => string) => {
      const by = new Map<string, DayRow[]>();
      for (const r of posted) by.set(key(r), [...(by.get(key(r)) ?? []), r]);
      return [...by.values()];
    };
    return {
      docDate: q.docDate,
      rows: rows.map((r) => ({
        ...r,
        savedAt: istIso(r.savedAt),
        liveKg: r.liveKg.toNumber(),
        cleanedKg: r.cleanedKg.toNumber(),
        madePct: pct(D(r.cleanedKg), D(r.liveKg)),
      })),
      totals: groups((r) => r.inputItemId).map((g) => ({ inputItemId: g[0].inputItemId, inputName: g[0].inputName, ...add(g) })),
      byCleaner: groups((r) => `${r.inputItemId}|${r.empId}`).map((g) => ({
        inputItemId: g[0].inputItemId,
        inputName: g[0].inputName,
        empId: g[0].empId,
        cleanedBy: g[0].cleanedBy,
        ...add(g),
      })),
    };
  }
}
