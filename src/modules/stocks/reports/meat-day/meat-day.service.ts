import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assertMenuRight, RIGHT_COLUMN, type MenuRight, type MenuRights } from '../../../../common/posting/rights';
import { RequestContextService } from '../../../../common/request-context/request-context.service';
import { throwForbidden, throwUnprocessable } from '../../../../common/utils/module-shared.utils';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import { accYearOf } from '../../../till/till-dates';
import { readDayCutoff } from '../../../txn-date/business-day';
import type { TestDayRow } from '../../stock-conversion/stock-cleaning.service';
import { MeatSheetService } from '../../physical-stock-voucher/meat-sheet.service';
import type { MeatDayLineDto, MeatDayOptionsDto, MeatDayQueryDto } from './dto/meat-day-query.dto';
import {
  buildLines,
  businessDayOf,
  countsOf,
  dayPlus,
  daysOf,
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
import {
  arrivalsSql,
  birdCountsSql,
  birdPairsSql,
  birdsSql,
  countsSql,
  holdingsSql,
  meatsSql,
  movementsSql,
  partiesSql,
  testsSql,
  type ArrivalRow,
  type BirdCountRow,
  type BirdPair,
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

type Db = Prisma.TransactionClient;
type Dec = Prisma.Decimal;
type BirdRow = MeatDayItem & { minKg: Dec | null; maxKg: Dec | null };

const TX_OPTIONS = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, maxWait: 10_000, timeout: 120_000 } as const;
/** Two shifts before the period are read as well: the first line starts where the last of them ends. */
const SHIFTS_BEFORE = 2;

interface Place {
  companyId: string;
  companyName: string | null;
  branchId: string;
  branchName: string | null;
  clock: Clock;
  nowUs: number;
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
      const all = await db.$queryRaw<BirdRow[]>(birdsSql(q.companyId));
      const parents = parentsOf(all, await db.$queryRaw<BirdPair[]>(birdPairsSql(q)));
      const birds = all.filter((b) => !parents.has(b.itemId));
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
    assertRange(q.from, q.to);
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
    const birds = await db.$queryRaw<BirdRow[]>(birdsSql(q.companyId));
    const scope = { companyId: q.companyId, branchId: q.branchId };
    const parents = parentsOf(birds, await db.$queryRaw<BirdPair[]>(birdPairsSql(scope)));
    // the cutting item is inside its bird's report: asked for, it answers that one
    const bird = birds.find((b) => (q.birdItemId ? b.itemId === rootOf(q.birdItemId, parents) : !parents.has(b.itemId)));
    if (!bird) {
      const message = q.birdItemId && birds.length ? 'This item is not set up as a live bird.' : 'No item is set up as a live bird.';
      return refuse(MEAT_DAY_ERROR.NO_BIRD, 'birdItemId', message);
    }
    const cutting = birds.filter((b) => b !== bird && rootOf(b.itemId, parents) === bird.itemId);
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

  /** The branch with its clock, or the refusal. A deleted branch is no branch of the company. */
  private async place(db: Db, q: MeatDayOptionsDto): Promise<Place> {
    const [row] = await db.$queryRaw<{ branchName: string; companyName: string; nowUs: bigint }[]>`
      SELECT b.br_name AS "branchName", c.comp_name AS "companyName", (EXTRACT(EPOCH FROM now()) * 1000000)::bigint AS "nowUs"
        FROM public.branch_master b
        JOIN public.companys c ON c.comp_id = b.br_comp_id
       WHERE b.br_id = ${q.branchId}::uuid AND b.br_comp_id = ${q.companyId}::uuid AND b.br_is_deleted IS NOT TRUE`;
    if (!row) return refuse(MEAT_DAY_ERROR.BRANCH_NOT_IN_COMPANY, 'branchId', 'That branch is not part of this company.');
    const scope = { companyId: q.companyId, branchId: q.branchId };
    const dayStart = await readDayCutoff(db, scope);
    const shift2Start = await this.meat.shift2Start(scope, db);
    return { ...scope, companyName: row.companyName, branchName: row.branchName, clock: { dayStart, shift2Start }, nowUs: Number(row.nowUs) };
  }

  private snapshot<T>(work: (db: Db) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      // the lists differ from call to call: a generic plan after five runs is seconds, not milliseconds
      await tx.$executeRaw`SET LOCAL plan_cache_mode = force_custom_plan`;
      await tx.$executeRaw`SET LOCAL jit = off`;
      // three months of bills are sorted in memory, not on disk
      await tx.$executeRaw`SET LOCAL work_mem = '64MB'`;
      return work(tx);
    }, TX_OPTIONS);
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

  /** A second right on the row View already read, refused in the same shape. */
  private assertAlso(rights: MenuRights, right: MenuRight, action: string): void {
    if (rights[right]) return;
    const message = `This user may not ${action} (menu ${MEAT_DAY_MENU_ID}: ${RIGHT_COLUMN[right]} is not granted)`;
    throwForbidden(message, [{ field: 'userId', message, code: `${MEAT_DAY_CODE_PREFIX}_RIGHT_${right.toUpperCase()}` }]);
  }
}

const nameOf = ({ itemId, name }: MeatDayItem): MeatDayItem => ({ itemId, name });

/** bird → the bird it is made from. Only birds of the company, no circle: a bird that would close one stays a bird of its own. */
function parentsOf(birds: readonly MeatDayItem[], pairs: readonly BirdPair[]): Map<string, string> {
  const known = new Set(birds.map((b) => b.itemId));
  const parents = new Map<string, string>();
  for (const { fromItemId, toItemId } of pairs) {
    if (!known.has(fromItemId) || !known.has(toItemId) || parents.has(toItemId) || rootOf(fromItemId, parents) === toItemId) continue;
    parents.set(toItemId, fromItemId);
  }
  return parents;
}

function rootOf(itemId: string, parents: ReadonlyMap<string, string>): string {
  let id = itemId;
  while (parents.has(id)) id = parents.get(id)!;
  return id;
}

/** Each bird's own kg a bird; a cutting item with neither an inward nor limits takes the first bird's. */
function perBirdOf(bird: BirdRow, cutting: readonly BirdRow[], arrivals: readonly ArrivalRow[]): (day: string, itemId: string) => Dec | null {
  const of = new Map([bird, ...cutting].map((b) => [b.itemId, kgPerBird(arrivals.filter((a) => (a.itemId ?? bird.itemId) === b.itemId), b)]));
  return (day, itemId) => of.get(itemId)?.(day) ?? of.get(bird.itemId)!(day);
}

const headOf = (p: Place): Pick<MeatDayPayload, 'company' | 'branch'> => ({
  company: { companyId: p.companyId, name: p.companyName },
  branch: { branchId: p.branchId, name: p.branchName },
});

function refuse(code: string, field: string, message: string): never {
  return throwUnprocessable('Meat Day Report request refused', [{ field, message, code }]);
}

export function assertRange(from: string, to: string): void {
  if (from > to) refuse(MEAT_DAY_ERROR.RANGE_REVERSED, 'from', `${from} is after ${to}.`);
  if (daysOf(from, to) > MEAT_DAY_MAX_DAYS) refuse(MEAT_DAY_ERROR.RANGE_TOO_LONG, 'to', `The report covers ${MEAT_DAY_MAX_DAYS} days at most.`);
}

/** The accounting years a receipt can lie in: from the year before the period on, as lastArrivals looks. */
function yearsOf(from: string, to: string): string[] {
  const years: string[] = [];
  for (let y = Number(accYearOf(from).slice(0, 4)) - 1; y <= Number(accYearOf(to).slice(0, 4)); y++) years.push(`${y}-${y + 1}`);
  return years;
}

const dmy = (iso: string): string => `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}`;

function exportOf(p: MeatDayPayload): MeatDayExport {
  return { ...p, printedAs: `${p.branch.name ?? ''} · ${dmy(p.from)} → ${dmy(p.to)} · ${[p.bird, ...(p.cutting ?? [])].map((b) => b.name).join(', ')} and the meat made from ${p.cutting ? 'them' : 'it'}`, totalRows: p.lines.length };
}
