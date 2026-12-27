import { Injectable } from '@nestjs/common';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { throwBadRequest, throwConflict, throwUnprocessable, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import { PrismaService } from '../../database/prisma/prisma.service';
import { StockCleaningService } from '../../modules/stocks/stock-conversion/stock-cleaning.service';
import { ScvErrorCode } from '../../modules/stocks/stock-conversion/stock-conversion.constants';
import type { ScvDocument } from '../../modules/stocks/stock-conversion/stock-conversion.present';
import { StockConversionService, type ScvPaper } from '../../modules/stocks/stock-conversion/stock-conversion.service';
import { mobileMakeScope } from '../cleaning/mobile-make-scope';
import { MobileCleaningService } from '../cleaning/mobile-cleaning.service';
import { MobileErrorCode } from '../common/mobile-error-codes';
import { mobileEntryTime, requireMobileLogin } from '../common/mobile-scope';
import { MobileShopInwardService } from '../shop-inward/mobile-shop-inward.service';
import type { MobileYieldTestSaveDto } from './dto/mobile-yield-test.dto';

export interface MobileYieldTestSaved {
  clientUuid: string;
  refno: string;
  /** null = a shop with one live item: only the cleaning. */
  inwardRefno: string | null;
  status: string;
  birds: number;
  liveKg: number;
  meatKg: number;
  pct: number | null;
  /** The day's other cleanings of the same bird, tests left out; null = none yet. */
  dayPct: number | null;
}

type TestError = ModuleErrorDetail & { params?: Record<string, string> };

const TESTER_MISSING = { title: 'Employee not found', message: "Who did the test is not in this shop's staff list. Pick who did it." };

/**
 * The shop app's Test average (meat shop step 8b): a few birds weighed alive and cleaned, to compare the day with. It is real
 * stock: the Shop inward and the cleaning of those birds, each built by its own service, both or neither, marked scv_is_test.
 * It only shows its figure; nothing is refused or warned by it.
 */
@Injectable()
export class MobileYieldTestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly stock: StockCleaningService,
    private readonly conversion: StockConversionService,
    private readonly inwards: MobileShopInwardService,
    private readonly cleanings: MobileCleaningService,
  ) {}

  async save(dto: MobileYieldTestSaveDto): Promise<MobileYieldTestSaved> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    const { inwardUuid, fromItemId } = dto;
    if (!inwardUuid !== !fromItemId || inwardUuid === dto.clientUuid) {
      throwBadRequest<ModuleErrorDetail>('Not a test', [
        { field: inwardUuid ? 'fromItemId' : 'inwardUuid', code: 'VALIDATION_ERROR', message: 'inwardUuid and fromItemId are sent together or not at all, and inwardUuid is another id than clientUuid.' },
      ]);
    }
    // before every other check, as a cleaning: a resend after a lost answer is never refused
    const done = await this.posted(dto);
    if (done) return done;
    const { device, branchId, accYear } = await mobileMakeScope(this.prisma, this.conversion, userId, dto, TESTER_MISSING);
    if (dto.meatKg >= dto.liveKg) {
      throwUnprocessable<ModuleErrorDetail>('Check the kg', [
        { field: 'meatKg', code: ScvErrorCode.YIELD_TEST_MEAT_NOT_BELOW_LIVE, message: 'Meat weight must be below live weight.' },
      ]);
    }
    const scope = { accYear, companyId: dto.companyId, branchId, deviceId: device.devId, docDate: dto.docDate };
    const papers: ScvPaper[] = [];
    if (inwardUuid && fromItemId) {
      const entry = {
        clientUuid: inwardUuid, fromItemId, toItemId: dto.birdItemId, godownId: dto.fromGodownId, empId: dto.empId, birds: dto.birds, kg: dto.liveKg,
        notes: dto.notes, confirmKgPerCount: dto.confirmKgPerBird === true,
      };
      papers.push({ dto: await this.inwards.body(entry, scope, 'fromItemId'), mark: { test: true } });
    } else {
      await this.requireOwnBird(dto.birdItemId);
    }
    const cleaning = await this.cleanings.body(
      { ...dto, itemId: dto.meatItemId, inputItemId: dto.birdItemId, cleanedKg: dto.meatKg },
      scope,
      { meat: 'meatItemId', bird: 'birdItemId' },
    );
    cleaning.header.remarks = dto.notes ?? null;
    papers.push({ dto: cleaning, mark: { test: true, ...(inwardUuid ? { inward: { scvId: inwardUuid, accYear } } : {}) } });
    try {
      // one time for both: the birds are cleaned the moment they came
      await this.conversion.saveTogether(papers, { phone: true, docTime: mobileEntryTime(dto) ?? new Date() });
    } catch (error) {
      // the same test twice at the same moment: the other one is the answer, whatever this one met
      const other = await this.posted(dto);
      if (other) return other;
      throw error;
    }
    return (await this.posted(dto))!;
  }

  private async posted(dto: MobileYieldTestSaveDto): Promise<MobileYieldTestSaved | null> {
    const document = await this.conversion.postedMake(dto.clientUuid, dto.companyId, dto.branchId);
    return document && this.answer(dto, document);
  }

  /** A cutting item gets its birds by an inward only: without one the test would take birds nobody moved. */
  private async requireOwnBird(birdItemId: string): Promise<void> {
    const made = await this.stock.madeFromBird(birdItemId);
    if (!made) return;
    const params = { item: made.itemName, input: made.inputName };
    throwUnprocessable<TestError>('Where do the birds come from', [
      { field: 'fromItemId', code: ScvErrorCode.INWARD_NOT_LIVE_ITEMS, message: `${made.itemName} is made from ${made.inputName}. Open the page again, then save the test.`, params },
    ]);
  }

  /** The same answer for the save that posted it and for every resend. dayPct is the one of now. */
  private async answer(dto: MobileYieldTestSaveDto, document: ScvDocument): Promise<MobileYieldTestSaved> {
    const { header } = document;
    const input = document.inputs.find((i) => i.inputItemId === dto.birdItemId);
    if (!header.isTest || !input?.count) {
      throwConflict<ModuleErrorDetail>('Id used twice', [
        { field: 'clientUuid', code: MobileErrorCode.CLIENT_UUID_REUSED, message: `The id ${dto.clientUuid} is already used, not by this test (${header.refno}).` },
      ]);
    }
    const days = await this.stock.tests({ companyId: dto.companyId, branchId: header.branchId, docDate: header.docDate, date: header.docDate });
    return {
      clientUuid: dto.clientUuid,
      refno: header.refno ?? '',
      inwardRefno: header.inwardRefno ?? null,
      status: header.status ?? 'DRAFT',
      birds: input.count,
      liveKg: input.actualUsed ?? input.actualUsedDefault ?? dto.liveKg,
      meatKg: document.items[0].qty,
      pct: input.madePct,
      dayPct: days.find((d) => d.inputItemId === dto.birdItemId)?.dayPct ?? null,
    };
  }
}
