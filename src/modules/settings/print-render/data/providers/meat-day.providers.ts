import { HttpException, Injectable } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MeatDayQueryDto } from '../../../../stocks/reports/meat-day/dto/meat-day-query.dto';
import { MeatDayService } from '../../../../stocks/reports/meat-day/meat-day.service';
import type { MeatDayExport, MeatDayLine } from '../../../../stocks/reports/meat-day/types/meat-day.types';
import type { PrintDataProvider, PrintRow, ProviderRequest } from '../print-data-provider.types';

/**
 * Meat Day Report (menu 327, purpose MEAT_DAY_REPORT), A4 landscape: the lines of the screen, worked out again under the
 * Print right. Prompts: from_date, to_date (required), branch_id (blank = the session's), bird_item_id (blank = the first
 * bird). Company = the render's docId when it is a uuid (the screen's), else the session's.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
export const num = (v: string | null): number | null => (v === null ? null : Number(v));
export const dmy = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const time = (ist: string): string => {
  const h = Number(ist.slice(11, 13));
  return `${String(h % 12 || 12).padStart(2, '0')}:${ist.slice(14, 16)} ${h < 12 ? 'AM' : 'PM'}`;
};

@Injectable()
export class MeatDayPrintSource {
  constructor(private readonly report: MeatDayService) {}

  async data(request: ProviderRequest): Promise<MeatDayExport> {
    return birdReportData(request, 'Meat Day Report', (q) => this.report.printData(q));
  }
}

/** The prompts as the report's query, then its answer. Shared with the Test Average, which takes the same filters. */
export async function birdReportData<T>({ context, params }: ProviderRequest, report: string, printData: (q: MeatDayQueryDto) => Promise<T>): Promise<T> {
  const dto = plainToInstance(MeatDayQueryDto, {
    companyId: context.docId && UUID.test(context.docId) ? context.docId : context.companyId,
    branchId: text(params.branch_id) ?? context.branchId ?? undefined,
    from: text(params.from_date),
    to: text(params.to_date),
    ...(text(params.bird_item_id) ? { birdItemId: text(params.bird_item_id) } : {}),
  });
  const problems = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  if (problems.length) {
    throw new Error(`The print's filters are not what the ${report} takes: ${problems.flatMap((p) => Object.values(p.constraints ?? {})).join('; ')}`);
  }
  try {
    return await printData(dto);
  } catch (error) {
    throw new Error(refusalText(error));
  }
}

/** The report's own sentence, not "Unprocessable Entity". */
function refusalText(error: unknown): string {
  if (error instanceof HttpException) {
    const body = error.getResponse() as { errors?: { message?: string }[] };
    const said = (body.errors ?? []).map((e) => e.message).filter(Boolean);
    return said.length ? said.join(' ') : error.message;
  }
  return error instanceof Error ? error.message : String(error);
}

@Injectable()
export class MeatDayHeadProvider implements PrintDataProvider {
  readonly code = 'reports.meat_day.head';
  readonly label = 'Meat Day Report — heading and totals';
  readonly cardinality = 'one' as const;
  constructor(private readonly source: MeatDayPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow> {
    return meatDayHeadRow(await this.source.data(request));
  }
}

@Injectable()
export class MeatDayRowsProvider implements PrintDataProvider {
  readonly code = 'reports.meat_day.rows';
  readonly label = 'Meat Day Report — one row per day and shift';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: MeatDayPrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { lines } = await this.source.data(request);
    return lines.slice(0, request.rowLimit).map(meatDayPrintRow);
  }
}

export function meatDayHeadRow(d: MeatDayExport): PrintRow {
  const { totals: t } = d;
  return {
    title: 'MEAT DAY REPORT',
    company_name: d.company.name,
    branch_name: d.branch.name,
    bird_name: d.bird.name,
    /** The second live item, null = none: the design leaves its column out. */
    cutting_name: d.cutting?.map((c) => c.name).join(', ') ?? null,
    meats_text: d.meats.map((m) => m.name).join(', '),
    period_text: `${dmy(d.from)} to ${dmy(d.to)}`,
    printed_as: d.printedAs,
    as_of_text: `as of ${dmy(d.asOf.slice(0, 10))} ${time(d.asOf)}`,
    shifts_text: `${t.days} day(s), ${t.shiftsCounted} of ${t.shifts} shifts counted`,
    birds_bought: t.birds.bought,
    birds_sent: t.birds.sent,
    birds_sold_alive: t.birds.soldAlive,
    birds_to_cutting: t.birds.toCutting ?? null,
    birds_cleaned: t.birds.cleaned,
    birds_dead: t.birds.dead,
    birds_other: t.birds.other,
    birds_short: t.birds.short,
    meat_cleaned: num(t.meat.cleaned),
    meat_billed: num(t.meat.billed),
    meat_challan: num(t.meat.challan),
    meat_spoiled: num(t.meat.spoiled),
    meat_other: num(t.meat.other),
    meat_short: num(t.meat.short),
    short_value: num(t.shortValue),
    yield_kg_per_100: num(t.yieldKgPer100),
    /** The same of the period's test averages; null = no test. */
    test_kg_per_100: num(t.testKgPer100 ?? null),
  };
}

export function meatDayPrintRow(l: MeatDayLine, index: number): PrintRow {
  const { birds: b, meat: m } = l;
  return {
    sl_no: index + 1,
    date: dmy(l.date),
    shift: `Shift ${l.shift}`,
    start_at: time(l.startAt),
    end_at: time(l.endAt),
    counted: l.counted,
    birds_had: b.had,
    birds_bought: b.bought,
    birds_sent: b.sent,
    birds_sold_alive: b.soldAlive,
    birds_to_cutting: b.toCutting ?? null,
    birds_cleaned: b.cleaned,
    birds_dead: b.dead,
    birds_other: b.other,
    birds_should_be: b.shouldBe,
    birds_counted: b.counted,
    birds_counted_text: b.counted === null ? 'not counted' : String(b.counted),
    birds_short: b.short,
    meat_had: num(m.had),
    meat_cleaned: num(m.cleaned),
    meat_billed: num(m.billed),
    meat_challan: num(m.challan),
    meat_spoiled: num(m.spoiled),
    meat_other: num(m.other),
    meat_should_be: num(m.shouldBe),
    meat_counted: num(m.counted),
    meat_counted_text: m.counted ?? 'not counted',
    meat_short: num(m.short),
    meat_short_pct: num(m.shortPct),
    short_value: num(l.shortValue),
  };
}

/** For print-render.module.ts's explicit registry (the source is a helper, not a provider). */
export const MEAT_DAY_PRINT_PROVIDERS = [MeatDayHeadProvider, MeatDayRowsProvider] as const;
