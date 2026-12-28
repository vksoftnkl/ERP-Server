import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assertMenuRight, type MenuRight, type MenuRights } from '../../../../common/posting/rights';
import { RequestContextService } from '../../../../common/request-context/request-context.service';
import { throwUnprocessable } from '../../../../common/utils/module-shared.utils';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { accYearOf } from '../../../till/till-dates';
import type { TestDayRow } from '../../stock-conversion/stock-cleaning.service';
import { MeatSheetService } from '../../physical-stock-voucher/meat-sheet.service';
import type { MeatDayLineDto, MeatDayOptionsDto, MeatDayQueryDto } from './dto/meat-day-query.dto';
import {
  buildLines,
  businessDayOf,
  countsOf,
  dayPlus,
  detailOf,
  holdingsOf,
  istOf,
  kgPerBird,
  savedOf,
  slotsOf,
  testOf,
  totalsOf,
  type Built,
  type Clock,
  type Count,
  type Slot,
} from './meat-day.rules';
import { assertAlso, birdOf, birdsToPick, branchOf, checkRange, dmyOf, headOf, nameOf, readOnlySnapshot, type BirdRow, type Refuse, type ReportBranch, type ReportDb } from './meat-day.scope';
import {
  arrivalsSql,
  birdCountsSql,
  countsSql,
  holdingsSql,
  meatsSql,
  movementsSql,
  partiesSql,
  testsSql,
  type ArrivalRow,
  type BirdCountRow,
  type CountRow,
  type HoldingRow,
  type MovementRow,
} from './meat-day.sql';
import {
  MEAT_DAY_CODE_PREFIX,
  MEAT_DAY_ERROR,
  MEAT_DAY_MAX_DAYS,
  MEAT_DAY_MENU_ID,
  type MeatDayExport,
  type MeatDayItem,
  type MeatDayLinePayload,
  type MeatDayOptions,
  type MeatDayPayload,
  type MeatDayTest,
} from './types/meat-day.types';

type Db = ReportDb;
type Dec = Prisma.Decimal;

/** Two shifts before the period are read as well: the first line starts where the last of them ends. */
const SHIFTS_BEFORE = 2;

interface Place extends ReportBranch {
  clock: Clock;
}

interface Run {
  place: Place;
  bird: BirdRow;
  /** The live items made from it. */
  cutting: BirdRow[];
  meats: MeatDayItem[];
  slots: Slot[];
  counts: Count[];
  built: Built;
  /** The lines of the period that have begun. */
  shown: Built['lines'];
}

/**
 * Meat Day Report (menu 327, meat shop step 8): one line per business day and shift, live birds in numbers and their meat in
 * kg, from count to count. Read-only: nothing is stored and nothing is cached. One answer is read in ONE read-only snapshot.
 */
@Injectable()
export class MeatDayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly meat: MeatSheetService,
  ) {}

  async options(q: MeatDayOptionsDto): Promise<MeatDayOptions> {
    const rights = await this.assertView();
    return this.snapshot(async (db) => {
      const place = await this.place(db, q);
      const birds = await birdsToPick(db, q);
      const today = businessDayOf(place.nowUs, place.clock);
      return {
        ...headOf(place),
        birds: birds.map(nameOf),
        today,
        ...place.clock,
        maxDays: MEAT_DAY_MAX_DAYS,
        defaults: { from: today, to: today, birdItemId: birds[0]?.itemId ?? null },
        rights: { print: rights.print, export: rights.export },
      };
    });
  }

  async show(q: MeatDayQueryDto): Promise<MeatDayPayload> {
    return this.report(q, await this.assertView());
  }

  /** Every line for Excel. */
  async export(q: MeatDayQueryDto): Promise<MeatDayExport> {
    const rights = await this.assertView();
    this.assertAlso(rights, 'export', 'export the Meat Day Report');
    return exportOf(await this.report(q, rights));
  }

  /** The paper's rows: the same figures, under the Print right. */
  async printData(q: MeatDayQueryDto): Promise<MeatDayExport> {
    const rights = await this.assertView();
    this.assertAlso(rights, 'print', 'print the Meat Day Report');
    return exportOf(await this.report(q, rights));
  }

  /** One line in detail: hotels, who counted, what "other" is. The figures are the ones Show gives for it. */
  async line(q: MeatDayLineDto): Promise<MeatDayLinePayload> {
    await this.assertView();
    return this.snapshot(async (db) => {
      const slot = SHIFTS_BEFORE + q.shift - 1;
      const run = await this.build(db, q, q.date, q.date, slot + 1);
      const answer = { bird: nameOf(run.bird), asOf: istOf(run.place.nowUs) };
      const line = run.built.lines[slot];
      if (!run.shown.includes(line)) return { ...answer, line: null };
      const ids = [...new Set(run.built.moves.filter((m) => m.n === slot + 1 && m.column === 'challan').flatMap((m) => m.partyId ?? []))];
      const parties = ids.length ? await db.$queryRaw<{ id: string; name: string }[]>(partiesSql(ids)) : [];
      const birdIds = [run.bird, ...run.cutting].map((b) => b.itemId);
      const names = new Map([run.bird, ...run.cutting, ...run.meats].map((i) => [i.itemId, i.name]));
      const test = await this.tests(db, q, run, q.date, q.date);
      const detail = detailOf(run.built, slot, { slots: run.slots, counts: run.counts, parties: new Map(parties.map((p) => [p.id, p.name])), names, birds: birdIds });
      return { ...answer, line: { ...detail, ...(test ? { test } : {}) } };
    });
  }

  // ─── making the report ───────────────────────────────────────────────────

  private async report(q: MeatDayQueryDto, rights: MenuRights): Promise<MeatDayPayload> {
    checkRange(q.from, q.to, refuse);
    return this.snapshot(async (db) => {
      const run = await this.build(db, q, q.from, q.to, 0);
      const pct = (await this.tests(db, q, run, q.from, q.to))?.pct;
      return {
        ...headOf(run.place),
        from: q.from,
        to: q.to,
        ...run.place.clock,
        bird: nameOf(run.bird),
        ...(run.cutting.length ? { cutting: run.cutting.map(nameOf) } : {}),
        meats: run.meats.map(nameOf),
        lines: run.shown.map((l) => l.line),
        totals: { ...totalsOf(run.shown), ...(pct ? { testKgPer100: pct } : {}) },
        asOf: istOf(run.place.nowUs),
        rights: { print: rights.print, export: rights.export },
      };
    });
  }

  private async build(db: Db, q: MeatDayOptionsDto & { birdItemId?: string }, from: string, to: string, detail: number): Promise<Run> {
    const place = await this.place(db, q);
    const scope = { companyId: q.companyId, branchId: q.branchId };
    const { bird, cutting } = await birdOf(db, q, refuse);
    const cuttingIds = cutting.map((b) => b.itemId);
    const birdIds = [bird.itemId, ...cuttingIds];
    const meats = await db.$queryRaw<MeatDayItem[]>(meatsSql(scope, birdIds));
    const itemIds = [...birdIds, ...meats.map((m) => m.itemId)];
    const slots = slotsOf(dayPlus(from, -1), to, place.clock);
    const rows = await db.$queryRaw<HoldingRow[]>(holdingsSql(scope, itemIds));
    const counts = countsOf(await db.$queryRaw<CountRow[]>(countsSql(scope, itemIds, { startUs: slots[0].startUs, endUs: slots[slots.length - 1].endUs, from: slots[0].date, to })), place.clock);
    const holdings = holdingsOf(rows, birdIds, counts, slots);
    const movements = holdings.length
      ? await db.$queryRaw<MovementRow[]>(
          movementsSql(scope, { birdItemId: birdIds, holdings, cuts: holdings.map((h) => h.cuts), savedUs: holdings.map(savedOf), detail }),
        )
      : [];
    const docs = [...new Set(movements.filter((m) => holdings[m.h - 1].bird).flatMap((m) => m.doc ?? []))];
    const birdCounts = docs.length ? await db.$queryRaw<BirdCountRow[]>(birdCountsSql(birdIds, docs)) : [];
    const arrivals = await db.$queryRaw<ArrivalRow[]>(arrivalsSql(scope, bird.itemId, to, yearsOf(from, to), cuttingIds));
    const perBird = perBirdOf(bird, cutting, arrivals);
    const built = buildLines({ slots, holdings, movements, birdCounts, perBird, cutting: cuttingIds, clock: place.clock, nowUs: place.nowUs });
    const shown = built.lines.filter((l, i) => i >= SHIFTS_BEFORE && (slots[i].startUs <= place.nowUs || l.line.counted));
    return { place, bird, cutting, meats, slots, counts, built, shown };
  }

  /** The test averages of the period, all birds of the report added by kg; null = none. */
  private async tests(db: Db, scope: MeatDayOptionsDto, run: Run, from: string, to: string): Promise<MeatDayTest | null> {
    const birds = [run.bird, ...run.cutting].map((b) => b.itemId);
    return testOf(await db.$queryRaw<TestDayRow[]>(testsSql(scope, birds, from, to)));
  }

  /** The branch with its clock, or the refusal. */
  private async place(db: Db, q: MeatDayOptionsDto): Promise<Place> {
    const branch = await branchOf(db, q, refuse);
    const shift2Start = await this.meat.shift2Start({ companyId: q.companyId, branchId: q.branchId }, db);
    return { ...branch, clock: { dayStart: branch.dayStart, shift2Start } };
  }

  private snapshot<T>(work: (db: Db) => Promise<T>): Promise<T> {
    return readOnlySnapshot(this.prisma, work);
  }

  // ─── rights ──────────────────────────────────────────────────────────────

  private assertView(): Promise<MenuRights> {
    return assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId: MEAT_DAY_MENU_ID,
      right: 'view',
      codePrefix: MEAT_DAY_CODE_PREFIX,
      action: 'open the Meat Day Report',
    });
  }

  private assertAlso(rights: MenuRights, right: MenuRight, action: string): void {
    assertAlso(rights, right, { menuId: MEAT_DAY_MENU_ID, codePrefix: MEAT_DAY_CODE_PREFIX, action });
  }
}

/** Each bird's own kg a bird; a cutting item with neither an inward nor limits takes the first bird's. */
function perBirdOf(bird: BirdRow, cutting: readonly BirdRow[], arrivals: readonly ArrivalRow[]): (day: string, itemId: string) => Dec | null {
  const of = new Map([bird, ...cutting].map((b) => [b.itemId, kgPerBird(arrivals.filter((a) => (a.itemId ?? bird.itemId) === b.itemId), b)]));
  return (day, itemId) => of.get(itemId)?.(day) ?? of.get(bird.itemId)!(day);
}

const refuse: Refuse = (why, field, message) => throwUnprocessable('Meat Day Report request refused', [{ field, message, code: MEAT_DAY_ERROR[why] }]);

/** The accounting years a receipt can lie in: from the year before the period on, as lastArrivals looks. */
function yearsOf(from: string, to: string): string[] {
  const years: string[] = [];
  for (let y = Number(accYearOf(from).slice(0, 4)) - 1; y <= Number(accYearOf(to).slice(0, 4)); y++) years.push(`${y}-${y + 1}`);
  return years;
}

function exportOf(p: MeatDayPayload): MeatDayExport {
  return { ...p, printedAs: `${p.branch.name ?? ''} · ${dmyOf(p.from)} → ${dmyOf(p.to)} · ${[p.bird, ...(p.cutting ?? [])].map((b) => b.name).join(', ')} and the meat made from ${p.cutting ? 'them' : 'it'}`, totalRows: p.lines.length };
}
