import { Injectable } from '@nestjs/common';
import { TestAverageService } from '../../../../stocks/reports/test-average/test-average.service';
import type { TestAverageExport, TestAverageLine } from '../../../../stocks/reports/test-average/types/test-average.types';
import type { PrintDataProvider, PrintRow, ProviderRequest } from '../print-data-provider.types';
import { birdReportData, dmy, num, time } from './meat-day.providers';

/**
 * Test Average (menu 334, purpose TEST_AVERAGE_REPORT), A4: the lines of the screen, worked out again under the Print right.
 * Prompts and company as for the Meat Day Report: from_date, to_date (required), branch_id, bird_item_id.
 */
@Injectable()
export class TestAveragePrintSource {
  constructor(private readonly report: TestAverageService) {}

  data(request: ProviderRequest): Promise<TestAverageExport> {
    return birdReportData(request, 'Test Average', (q) => this.report.printData(q));
  }
}

@Injectable()
export class TestAverageHeadProvider implements PrintDataProvider {
  readonly code = 'reports.test_average.head';
  readonly label = 'Test Average — heading and totals';
  readonly cardinality = 'one' as const;
  constructor(private readonly source: TestAveragePrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow> {
    return testAverageHeadRow(await this.source.data(request));
  }
}

@Injectable()
export class TestAverageRowsProvider implements PrintDataProvider {
  readonly code = 'reports.test_average.rows';
  readonly label = 'Test Average — one row per day and bird';
  readonly cardinality = 'many' as const;
  constructor(private readonly source: TestAveragePrintSource) {}

  async resolve(request: ProviderRequest): Promise<PrintRow[]> {
    const { lines } = await this.source.data(request);
    return lines.slice(0, request.rowLimit).map(testAveragePrintRow);
  }
}

export function testAverageHeadRow(d: TestAverageExport): PrintRow {
  const { totals: t } = d;
  return {
    title: 'TEST AVERAGE',
    company_name: d.company.name,
    branch_name: d.branch.name,
    bird_name: d.bird.name,
    /** The live items made from it, null = none. */
    cutting_name: d.cutting.map((c) => c.name).join(', ') || null,
    period_text: `${dmy(d.from)} to ${dmy(d.to)}`,
    printed_as: d.printedAs,
    as_of_text: `as of ${dmy(d.asOf.slice(0, 10))} ${time(d.asOf)}`,
    tests_text: `${t.tests} test(s), ${t.birds} bird(s), ${t.testDays} of ${t.days} day(s) had a test`,
    ...figures(t),
  };
}

export function testAveragePrintRow(l: TestAverageLine, index: number): PrintRow {
  return { sl_no: index + 1, date: dmy(l.date), bird_name: l.birdName, ...figures(l), employees: l.employees.join(', ') };
}

/** day_pct and diff_pct null = nothing else was cleaned. diff_pct: minus = the day gave less meat than the test. */
function figures(f: Pick<TestAverageLine, 'tests' | 'birds' | 'liveKg' | 'meatKg' | 'pct' | 'othersLiveKg' | 'othersMeatKg' | 'othersPct' | 'diffPct'>): PrintRow {
  return {
    tests: f.tests,
    birds: f.birds,
    live_kg: num(f.liveKg),
    meat_kg: num(f.meatKg),
    test_pct: num(f.pct),
    day_live_kg: num(f.othersLiveKg),
    day_meat_kg: num(f.othersMeatKg),
    day_pct: num(f.othersPct),
    diff_pct: num(f.diffPct),
  };
}

/** For print-render.module.ts's explicit registry (the source is a helper, not a provider). */
export const TEST_AVERAGE_PRINT_PROVIDERS = [TestAverageHeadProvider, TestAverageRowsProvider] as const;
