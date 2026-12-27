import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { IS_OUTWARD, StockConversionGateway } from './stock-conversion.gateway';
import { istIso } from './stock-conversion.present';
import { accYearOf } from '../../till/till-dates';
import { D, sum, type Dec } from './stock-conversion.rules';
import { liveKg } from './stock-conversion.worker';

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

/** Meat shop step 8b: a live bird made from another live bird, 1 for 1 (A1 to the cutting area). */
export interface InwardPair {
  fromItemId: string;
  fromItemName: string;
  toItemId: string;
  toItemName: string;
  /** Kg a bird of the first bird's last posted receipt; null = none yet. */
  perCount: number | null;
  receiptNo: string | null;
  receiptDate: string | null;
  minKg: number | null;
  maxKg: number | null;
  stock: Array<{ godownId: string; godownName: string; kg: number }>;
}

export interface InwardRow {
  scvId: string;
  accYear: string;
  refno: string;
  savedAt: string | null;
  fromItemId: string;
  fromName: string;
  toItemId: string;
  toName: string;
  empId: string | null;
  takenBy: string | null;
  birds: number;
  /** On the scale. */
  kg: number;
  kgPerBird: number;
  /** Birds x the first bird's kg a bird at the time; diffKg = kg - averageKg. Both null without a receipt. */
  averageKg: number | null;
  diffKg: number | null;
  notes: string | null;
  /** Of a test average. */
  isTest: boolean;
  /** OUTWARD = brought back to the store; from / to stay the pair, store and cutting. */
  type: 'INWARD' | 'OUTWARD';
}

/** The tests of one day and bird, added by kg, beside the other cleanings of that day. */
export interface CleaningTest {
  date: string;
  inputItemId: string;
  inputName: string;
  refnos: string[];
  tests: number;
  birds: number;
  liveKg: number;
  meatKg: number;
  /** Kg of meat from 100 kg of live birds. dayPct: the day's cleanings without its tests; null = none. */
  pct: number | null;
  dayPct: number | null;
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
    /** Of a test average. The totals below have it in them. */
    isTest: boolean;
    madePct: number | null;
  }>;
  /** Posted cleanings only, per live item: kinds of bird are never mixed into one %. */
  totals: Array<CleaningSum & { inputItemId: string; inputName: string }>;
  byCleaner: Array<CleaningSum & { inputItemId: string; inputName: string; empId: string | null; cleanedBy: string | null }>;
}

export interface CleaningMadeFrom {
  itemName: string;
  inputName: string;
  /** The input is a live bird. */
  counted: boolean;
  /** The item made is a live bird itself: a Shop inward, not a cleaning. */
  madeIsLive?: boolean;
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
  isTest: boolean;
}

/** A Make that brings in a live bird is a Shop inward, not a cleaning. */
const MAKES_A_BIRD = Prisma.sql`EXISTS (
               SELECT 1 FROM stock.stock_conversion_item b
                 JOIN inventory.item_master m ON m.item_id = b.scvi_item_id AND m.item_count_with_weight
                WHERE b.scvi_conversion_id = h.scv_id AND b.scvi_acc_year = h.scv_acc_year AND NOT b.scvi_is_deleted)`;

/** How far a Shop inward's scale is from the birds' average on arrival. */
export function againstAverage(birds: number, kg: Dec, perCount: Dec | null): { averageKg: number | null; diffKg: number | null } {
  if (!perCount) return { averageKg: null, diffKg: null };
  const average = liveKg(birds, perCount);
  return { averageKg: average.toNumber(), diffKg: kg.minus(average).toNumber() };
}

export interface TestDayRow {
  date: string;
  inputItemId: string;
  inputName: string;
  refnos: string[];
  tests: number;
  birds: number;
  liveKg: Prisma.Decimal;
  meatKg: Prisma.Decimal;
  othersLiveKg: Prisma.Decimal;
  othersMeatKg: Prisma.Decimal;
}

/**
 * Per business day and bird: its tests, and the other posted cleanings of that day. Only days with a test. `on` = the days, as a
 * condition on h; `cleaning` = what makes a Make a cleaning and not a Shop inward.
 */
export function testDaysSql(s: { companyId: string; branchId: string; years: readonly string[] }, on: Prisma.Sql, cleaning: Prisma.Sql): Prisma.Sql {
  const test = Prisma.sql`FILTER (WHERE h.scv_is_test)`;
  const others = Prisma.sql`FILTER (WHERE NOT h.scv_is_test)`;
  return Prisma.sql`
      SELECT h.scv_doc_date::text AS "date", n.scvn_input_item_id AS "inputItemId", MAX(l.item_name_en) AS "inputName",
             array_agg(h.scv_refno ORDER BY h.scv_doc_datetime, h.scv_id) ${test} AS "refnos", (COUNT(*) ${test})::int AS "tests",
             (SUM(n.scvn_count) ${test})::int AS "birds", SUM(n.scvn_actual_qty) ${test} AS "liveKg", SUM(n.scvn_needed_qty) ${test} AS "meatKg",
             COALESCE(SUM(n.scvn_actual_qty) ${others}, 0) AS "othersLiveKg", COALESCE(SUM(n.scvn_needed_qty) ${others}, 0) AS "othersMeatKg"
        FROM stock.stock_conversion h
        JOIN stock.stock_conversion_input n ON n.scvn_conversion_id = h.scv_id AND n.scvn_acc_year = h.scv_acc_year
         AND n.scvn_count IS NOT NULL AND NOT n.scvn_is_deleted
        JOIN inventory.item_master l ON l.item_id = n.scvn_input_item_id
       WHERE h.scv_company_id = ${s.companyId}::uuid AND h.scv_branch_id = ${s.branchId}::uuid AND h.scv_acc_year = ANY(${[...s.years]}::bpchar[])
         AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted AND ${on} AND ${cleaning}
       GROUP BY 1, 2
      HAVING bool_or(h.scv_is_test)
       ORDER BY 1 DESC, 3, 2`;
}

const TEST_DAYS = 10;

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
           AND m.item_stock_policy <> 'NO_STOCK' AND NOT m.item_count_with_weight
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
      this.godowns(q.branchId),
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

  /** The birds that can be moved by a Shop inward; empty = the shop has no second live item. */
  async inwardPairs(q: { companyId: string; branchId: string; accYear: string; docDate: string }): Promise<InwardPair[]> {
    const pairs = await this.prisma.$queryRaw<
      Array<Pick<InwardPair, 'fromItemId' | 'fromItemName' | 'toItemId' | 'toItemName'> & { minKg: Prisma.Decimal | null; maxKg: Prisma.Decimal | null }>
    >`
      SELECT DISTINCT l.item_id AS "fromItemId", l.item_name_en AS "fromItemName", m.item_id AS "toItemId", m.item_name_en AS "toItemName",
             l.item_count_min_kg AS "minKg", l.item_count_max_kg AS "maxKg"
        FROM inventory.item_master l
        JOIN inventory.item_recipe_input r ON r.iri_input_item_id = l.item_id AND r.iri_is_active AND NOT r.iri_is_deleted
        JOIN inventory.item_master m ON m.item_id = r.iri_item_id AND m.item_is_active AND NOT m.item_is_deleted
         AND m.item_stock_policy <> 'NO_STOCK' AND m.item_count_with_weight
       WHERE l.item_count_with_weight AND l.item_is_active AND NOT l.item_is_deleted
         AND (l.item_company_id IS NULL OR l.item_company_id = ${q.companyId}::uuid)
         AND (m.item_company_id IS NULL OR m.item_company_id = ${q.companyId}::uuid)
       ORDER BY l.item_name_en, m.item_name_en`;
    if (!pairs.length) return [];
    const from = pairs.map((p) => p.fromItemId);
    const [arrivals, onHand, godowns] = await Promise.all([
      this.gateway.lastArrivals(this.prisma, { ...q, onDate: q.docDate }, from),
      this.gateway.onHand(this.prisma, { companyId: q.companyId, branchId: q.branchId, usableOn: q.docDate }, from),
      this.godowns(q.branchId),
    ]);
    return pairs.map((p) => {
      const a = arrivals.get(p.fromItemId);
      return {
        ...p,
        minKg: p.minKg?.toNumber() ?? null,
        maxKg: p.maxKg?.toNumber() ?? null,
        perCount: a?.perCount.toNumber() ?? null,
        receiptNo: a?.refno ?? null,
        receiptDate: a?.docDate ?? null,
        stock: godowns.map((g) => ({ godownId: g.godownId, godownName: g.name, kg: onHand(p.fromItemId, g.godownId).toNumber() })).filter((s) => s.kg !== 0),
      };
    });
  }

  /** The day's posted Shop inwards and outwards, newest first. */
  async inwardsOf(q: { companyId: string; branchId: string; accYear: string; docDate: string }): Promise<InwardRow[]> {
    const rows = await this.prisma.$queryRaw<
      Array<Omit<InwardRow, 'savedAt' | 'kg' | 'kgPerBird' | 'averageKg' | 'diffKg'> & { savedAt: Date; kg: Prisma.Decimal; perCount: Prisma.Decimal | null }>
    >`
      SELECT h.scv_id AS "scvId", btrim(h.scv_acc_year) AS "accYear", h.scv_refno AS "refno", h.scv_doc_datetime AS "savedAt",
             n.scvn_input_item_id AS "fromItemId", l.item_name_en AS "fromName", i.scvi_item_id AS "toItemId", m.item_name_en AS "toName",
             h.scv_packed_by_emp_id AS "empId", e.emp_name AS "takenBy", n.scvn_count AS "birds", i.scvi_qty AS "kg",
             n.scvn_qty_per_count AS "perCount", h.scv_remarks AS "notes", h.scv_is_test AS "isTest",
             CASE WHEN ${IS_OUTWARD} THEN 'OUTWARD' ELSE 'INWARD' END AS "type"
        FROM stock.stock_conversion h
        JOIN stock.stock_conversion_input n ON n.scvn_conversion_id = h.scv_id AND n.scvn_acc_year = h.scv_acc_year
         AND n.scvn_count IS NOT NULL AND NOT n.scvn_is_deleted
        JOIN stock.stock_conversion_item i ON i.scvi_conversion_id = h.scv_id AND i.scvi_acc_year = h.scv_acc_year AND NOT i.scvi_is_deleted
        JOIN inventory.item_master l ON l.item_id = n.scvn_input_item_id
        JOIN inventory.item_master m ON m.item_id = i.scvi_item_id AND m.item_count_with_weight
        /* LEFT: a missing employee row must not hide the inward */
        LEFT JOIN public.employee_master e ON e.emp_id = h.scv_packed_by_emp_id
       WHERE h.scv_company_id = ${q.companyId}::uuid AND h.scv_branch_id = ${q.branchId}::uuid AND h.scv_acc_year = ${q.accYear}::bpchar
         AND h.scv_doc_date = ${q.docDate}::date AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted
       ORDER BY h.scv_doc_datetime DESC, h.scv_id DESC`;
    return rows.map(({ perCount, ...r }) => ({
      ...r,
      // the pair, store and cutting, whichever way the birds went
      ...(r.type === 'OUTWARD' ? { fromItemId: r.toItemId, fromName: r.toName, toItemId: r.fromItemId, toName: r.fromName } : {}),
      savedAt: istIso(r.savedAt),
      kg: r.kg.toNumber(),
      kgPerBird: r.kg.dividedBy(r.birds).toDecimalPlaces(3).toNumber(),
      ...againstAverage(r.birds, D(r.kg), perCount && D(perCount)),
    }));
  }

  /** The last test days up to docDate, newest first; `date` = only that day. */
  async tests(q: { companyId: string; branchId: string; docDate: string; date?: string }): Promise<CleaningTest[]> {
    const year = Number(accYearOf(q.docDate).slice(0, 4));
    const years = [`${year - 1}-${year}`, `${year}-${year + 1}`];
    const on = q.date
      ? Prisma.sql`h.scv_doc_date = ${q.date}::date`
      : Prisma.sql`h.scv_doc_date IN (
               SELECT DISTINCT t.scv_doc_date FROM stock.stock_conversion t
                WHERE t.scv_company_id = ${q.companyId}::uuid AND t.scv_branch_id = ${q.branchId}::uuid AND t.scv_acc_year = ANY(${years}::bpchar[])
                  AND t.scv_is_test AND t.scv_status = 'POSTED' AND NOT t.scv_is_deleted AND t.scv_doc_date <= ${q.docDate}::date
                ORDER BY 1 DESC LIMIT ${TEST_DAYS})`;
    const rows = await this.prisma.$queryRaw<TestDayRow[]>(testDaysSql({ ...q, years }, on, Prisma.sql`NOT ${MAKES_A_BIRD}`));
    return rows.map(({ othersLiveKg, othersMeatKg, liveKg: live, meatKg, ...r }) => ({
      ...r,
      liveKg: live.toNumber(),
      meatKg: meatKg.toNumber(),
      pct: pct(D(meatKg), D(live)),
      dayPct: pct(D(othersMeatKg), D(othersLiveKg)),
    }));
  }

  /** The live bird this one is made from, when it is a cutting item; null = it is a bird of its own. */
  async madeFromBird(itemId: string): Promise<{ itemName: string; inputName: string } | null> {
    const [row] = await this.prisma.$queryRaw<{ itemName: string; inputName: string }[]>`
      SELECT m.item_name_en AS "itemName", l.item_name_en AS "inputName"
        FROM inventory.item_master m
        JOIN inventory.item_recipe_input r ON r.iri_item_id = m.item_id AND r.iri_is_active AND NOT r.iri_is_deleted
        JOIN inventory.item_master l ON l.item_id = r.iri_input_item_id AND l.item_count_with_weight AND l.item_is_active AND NOT l.item_is_deleted
       WHERE m.item_id = ${itemId}::uuid AND m.item_count_with_weight
       ORDER BY r.iri_line_no LIMIT 1`;
    return row ?? null;
  }

  private godowns(branchId: string): Promise<CleaningSetup['godowns']> {
    return this.prisma.$queryRaw<CleaningSetup['godowns']>`
        SELECT gdl_id AS "godownId", gdl_name AS "name" FROM inventory.godown_locations
         WHERE gdl_branch_id = ${branchId}::uuid AND gdl_is_active AND NOT gdl_is_deleted ORDER BY gdl_name`;
  }

  /**
   * How this meat is made from this bird now: the bird's "Count with weight" tick and its Made from line (null = the meat
   * is not made from it). Of several lines, the one where the bird is the first choice. null = an item is not there.
   */
  async madeFrom(itemId: string, inputItemId: string): Promise<CleaningMadeFrom | null> {
    const [row] = await this.prisma.$queryRaw<CleaningMadeFrom[]>`
      SELECT m.item_name_en AS "itemName", l.item_name_en AS "inputName", l.item_count_with_weight AS "counted",
             m.item_count_with_weight AS "madeIsLive",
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

  /** The day's cleanings, newest first; a cancelled one is left out, and so is a Shop inward. */
  async day(q: { companyId: string; branchId: string; accYear: string; docDate: string }): Promise<CleaningDay> {
    const rows = await this.prisma.$queryRaw<DayRow[]>`
      SELECT h.scv_id AS "scvId", btrim(h.scv_acc_year) AS "accYear", h.scv_refno AS "refno", h.scv_status AS "status",
             h.scv_doc_datetime AS "savedAt", n.scvn_input_item_id AS "inputItemId", i.item_name_en AS "inputName",
             h.scv_packed_by_emp_id AS "empId", e.emp_name AS "cleanedBy", n.scvn_count AS "birds",
             COALESCE(n.scvn_actual_qty, 0) AS "liveKg", n.scvn_needed_qty AS "cleanedKg", h.scv_is_test AS "isTest"
        FROM stock.stock_conversion h
        JOIN stock.stock_conversion_input n ON n.scvn_conversion_id = h.scv_id AND n.scvn_acc_year = h.scv_acc_year
         AND NOT n.scvn_is_deleted
        /* a draft may wait for its birds; a posted one keeps them when the item's tick is taken off */
        JOIN inventory.item_master i ON i.item_id = n.scvn_input_item_id AND (n.scvn_count IS NOT NULL OR i.item_count_with_weight)
        /* LEFT: a draft may not say yet who cleaned */
        LEFT JOIN public.employee_master e ON e.emp_id = h.scv_packed_by_emp_id
       WHERE h.scv_company_id = ${q.companyId}::uuid AND h.scv_branch_id = ${q.branchId}::uuid AND h.scv_acc_year = ${q.accYear}::bpchar
         AND h.scv_doc_date = ${q.docDate}::date AND h.scv_status <> 'CANCELLED' AND NOT h.scv_is_deleted
         AND NOT ${MAKES_A_BIRD}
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
