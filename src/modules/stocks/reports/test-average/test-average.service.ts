import { Injectable } from '@nestjs/common';
import { assertMenuRight, type MenuRight, type MenuRights } from '../../../../common/posting/rights';
import { RequestContextService } from '../../../../common/request-context/request-context.service';
import { throwUnprocessable } from '../../../../common/utils/module-shared.utils';
import { PrismaService } from '../../../../database/prisma/prisma.service';
import type { TestDayRow } from '../../stock-conversion/stock-cleaning.service';
import type { MeatDayOptionsDto, MeatDayQueryDto } from '../meat-day/dto/meat-day-query.dto';
import { businessDayOf, istOf } from '../meat-day/meat-day.rules';
import { assertAlso, birdOf, birdsToPick, branchOf, checkRange, dmyOf, headOf, nameOf, readOnlySnapshot, type Refuse } from '../meat-day/meat-day.scope';
import { testsSql } from '../meat-day/meat-day.sql';
import { MEAT_DAY_MAX_DAYS } from '../meat-day/types/meat-day.types';
import { linesOf, totalsOf } from './test-average.rules';
import { testItemsSql, type TestRow } from './test-average.sql';
import {
  TEST_AVERAGE_CODE_PREFIX,
  TEST_AVERAGE_ERROR,
  TEST_AVERAGE_MENU_ID,
  type TestAverageExport,
  type TestAverageOptions,
  type TestAveragePayload,
} from './types/test-average.types';

/**
 * Test Average (menu 334): one line per business day and bird that had a test average, beside the day's other cleanings.
 * Read-only: nothing is stored and nothing is cached. The figures are the Meat Day Report's own (testsSql, testOf).
 */
@Injectable()
export class TestAverageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  async options(q: MeatDayOptionsDto): Promise<TestAverageOptions> {
    const rights = await this.assertView();
    return readOnlySnapshot(this.prisma, async (db) => {
      const branch = await branchOf(db, q, refuse);
      const birds = await birdsToPick(db, q);
      const today = businessDayOf(branch.nowUs, branch);
      return {
        ...headOf(branch),
        birds: birds.map(nameOf),
        today,
        dayStart: branch.dayStart,
        maxDays: MEAT_DAY_MAX_DAYS,
        defaults: { from: `${today.slice(0, 8)}01`, to: today, birdItemId: birds[0]?.itemId ?? null },
        rights: { print: rights.print, export: rights.export },
      };
    });
  }

  async show(q: MeatDayQueryDto): Promise<TestAveragePayload> {
    return this.report(q, await this.assertView());
  }

  /** Every line for Excel. */
  async export(q: MeatDayQueryDto): Promise<TestAverageExport> {
    return this.reportUnder(q, 'export', 'export the Test Average');
  }

  /** The paper's rows: the same figures, under the Print right. */
  async printData(q: MeatDayQueryDto): Promise<TestAverageExport> {
    return this.reportUnder(q, 'print', 'print the Test Average');
  }

  private async reportUnder(q: MeatDayQueryDto, right: MenuRight, action: string): Promise<TestAverageExport> {
    const rights = await this.assertView();
    assertAlso(rights, right, { menuId: TEST_AVERAGE_MENU_ID, codePrefix: TEST_AVERAGE_CODE_PREFIX, action });
    const p = await this.report(q, rights);
    const printedAs = `${p.branch.name ?? ''} · ${dmyOf(p.from)} → ${dmyOf(p.to)} · ${[p.bird, ...p.cutting].map((b) => b.name).join(', ')}`;
    return { ...p, printedAs, totalRows: p.lines.length };
  }

  private async report(q: MeatDayQueryDto, rights: MenuRights): Promise<TestAveragePayload> {
    checkRange(q.from, q.to, refuse);
    return readOnlySnapshot(this.prisma, async (db) => {
      const branch = await branchOf(db, q, refuse);
      const { bird, cutting } = await birdOf(db, q, refuse);
      const scope = { companyId: q.companyId, branchId: q.branchId };
      const birds = [bird, ...cutting].map((b) => b.itemId);
      const rows = await db.$queryRaw<TestDayRow[]>(testsSql(scope, birds, q.from, q.to));
      const tests = await db.$queryRaw<TestRow[]>(testItemsSql(scope, birds, q.from, q.to));
      return {
        ...headOf(branch),
        from: q.from,
        to: q.to,
        bird: nameOf(bird),
        cutting: cutting.map(nameOf),
        lines: linesOf(rows, tests),
        totals: totalsOf(rows, q.from, q.to, businessDayOf(branch.nowUs, branch)),
        asOf: istOf(branch.nowUs),
        rights: { print: rights.print, export: rights.export },
      };
    });
  }

  private assertView(): Promise<MenuRights> {
    return assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId: TEST_AVERAGE_MENU_ID,
      right: 'view',
      codePrefix: TEST_AVERAGE_CODE_PREFIX,
      action: 'open the Test Average',
    });
  }
}

const refuse: Refuse = (why, field, message) => throwUnprocessable('Test Average request refused', [{ field, message, code: TEST_AVERAGE_ERROR[why] }]);
