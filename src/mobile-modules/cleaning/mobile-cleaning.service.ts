import { Injectable } from '@nestjs/common';
import { assertMenuRight, loadRights, type MenuRight } from '../../common/posting/rights';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { throwUnprocessable, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import { PrismaService } from '../../database/prisma/prisma.service';
import { businessDateNowFromCutoff, readDayCutoff } from '../../modules/txn-date/business-day';
import type { SaveStockConversionDto } from '../../modules/stocks/stock-conversion/dto/save-stock-conversion.dto';
import { StockCleaningService, type CleaningDay, type CleaningSetup, type CleaningTest, type InwardPair, type InwardRow } from '../../modules/stocks/stock-conversion/stock-cleaning.service';
import { SCV_RIGHT_PREFIX, ScvErrorCode, STOCK_CONVERSION_MENU_ID } from '../../modules/stocks/stock-conversion/stock-conversion.constants';
import type { ScvDocument } from '../../modules/stocks/stock-conversion/stock-conversion.present';
import { StockConversionService } from '../../modules/stocks/stock-conversion/stock-conversion.service';
import {
  mobileEntryTime,
  openMobileBranch,
  requireMobileAccYear,
  requireMobileLogin,
  resolveMobileDevice,
  type MobilePickBranch,
  type Named,
} from '../common/mobile-scope';
import type { MobileCleaningSaveDto } from './dto/mobile-cleaning.dto';
import { mobileMakeScope } from './mobile-make-scope';

type CleaningErrorDetail = ModuleErrorDetail & { params: Record<string, string>; rule?: string };

/** The birds' godowns without the kg: whoever counts must not read the stock here (meat shop step 6, D8). */
type WithoutKg<T> = Omit<T, 'stock'> & { stock: Array<{ godownId: string; godownName: string; kg: null }> };
export interface MobileCleaningSetup extends Omit<CleaningSetup, 'items'> {
  items: WithoutKg<CleaningSetup['items'][number]>[];
}

export interface MobileCleaningOpen {
  company: Named;
  branch: Named;
  /** The branches this login may change to; empty = its own branch, fixed. */
  branches: Named[];
  /** The server's business day for this branch: a phone with a wrong clock still shows and saves the right one. */
  today: string;
  /** The branch's day cut-off, 'HH:MM' (till.day_cutoff): before it, the business day is still yesterday. For the phone offline. */
  dayStart: string;
  accYear: string;
  /** May this login save a cleaning (Create and Post on menu 43)? */
  canSave: boolean;
  setup: MobileCleaningSetup;
  day: CleaningDay;
  /** Meat shop step 8b: which bird can be moved into which other live item. Empty = no Shop inward in this shop. */
  inwards: WithoutKg<InwardPair>[];
  /** Today's posted Shop inwards, newest first. */
  inwardsToday: InwardRow[];
  /** The last 10 days with a test average, newest first. */
  tests: CleaningTest[];
}

export interface MobileCleaningSaved {
  clientUuid: string;
  refno: string;
  status: string;
  birds: number | null;
  liveKg: number | null;
  cleanedKg: number;
  madePct: number | null;
}

/**
 * The shop app's door to a cleaning (meat shop step 4). It holds no rule of its own: the reads are StockCleaningService,
 * the save is StockConversionService's Make, with the rights of menu 43 as /stock/conversion asks them. It adds what a
 * phone cannot know: its device, company, branch and accounting year, and it keeps the entry a cleaning (requireBird).
 */
@Injectable()
export class MobileCleaningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly cleaning: StockCleaningService,
    private readonly conversion: StockConversionService,
  ) {}

  async open(sent: { deviceUid: string; branchId?: string }): Promise<MobileCleaningOpen | MobilePickBranch> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    await this.requireRight(userId, 'view', 'open the cleanings');
    const device = await resolveMobileDevice(this.prisma, sent.deviceUid);
    const open = await openMobileBranch(this.prisma, device, sent.branchId);
    if (open.branch === null) return open;
    const { company, branch, branches } = open;
    const companyId = company.id;
    const branchId = branch.id;
    // the day the date rule judges a document on (owner 26-12-2026): a cleaning at 2 AM belongs to the day before
    const dayStart = await readDayCutoff(this.prisma, { companyId, branchId });
    const today = await businessDateNowFromCutoff(this.prisma, dayStart);
    const accYear = await requireMobileAccYear(this.prisma, companyId, today, 'docDate');
    const q = { companyId, branchId, accYear, docDate: today };
    const [rights, setup, day, inwards, inwardsToday, tests] = await Promise.all([
      loadRights(this.prisma, userId, STOCK_CONVERSION_MENU_ID),
      this.cleaning.setup(q),
      this.cleaning.day(q),
      this.cleaning.inwardPairs(q),
      this.cleaning.inwardsOf(q),
      this.cleaning.tests(q),
    ]);
    return {
      company,
      branch,
      branches,
      today,
      dayStart,
      accYear,
      canSave: rights.create && rights.post,
      setup: { ...setup, items: setup.items.map(withoutKg) },
      day,
      inwards: inwards.map(withoutKg),
      inwardsToday,
      tests,
    };
  }

  async save(dto: MobileCleaningSaveDto): Promise<MobileCleaningSaved> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    // before every other check: a resend after a lost answer must never be refused, or people type the cleaning again
    const posted = await this.conversion.postedMake(dto.clientUuid, dto.companyId, dto.branchId);
    if (posted) return answer(dto, posted);
    const { device, branchId, accYear } = await mobileMakeScope(this.prisma, this.conversion, userId, dto, CLEANER_MISSING);
    const body = await this.body(dto, { accYear, branchId, deviceId: device.devId });
    const { document } = await this.conversion.save(body, { phone: true, docTime: mobileEntryTime(dto) });
    return answer(dto, document);
  }

  /** The Make of one cleaning; a test average sends the same. `fields` = what its request calls the meat and the bird. */
  async body(
    e: Omit<MobileCleaningSaveDto, 'deviceUid'>,
    scope: { accYear: string; branchId: string; deviceId: string },
    fields = { meat: 'itemId', bird: 'inputItemId' },
  ): Promise<SaveStockConversionDto & { header: { newScvId: string } }> {
    const recipeLineNo = await this.requireBird(e.itemId, e.inputItemId, fields);
    return {
      header: {
        newScvId: e.clientUuid,
        accYear: scope.accYear,
        companyId: e.companyId,
        branchId: scope.branchId,
        deviceId: scope.deviceId,
        mode: 'MAKE',
        docDate: e.docDate,
        toGodownId: e.toGodownId,
        packedByEmpId: e.empId,
        post: true,
        confirmKgPerCount: e.confirmKgPerBird === true,
        confirmAboveLoss: e.confirmAboveLoss === true,
        confirmBelowCost: e.confirmBelowCost === true,
      },
      // the bird is named as the pick: where Made from offers several birds, the save would take the first one
      items: [{ lineNo: 1, itemId: e.itemId, qty: e.cleanedKg, choices: [{ recipeLineNo, inputItemId: e.inputItemId }] }],
      inputs: [{ inputItemId: e.inputItemId, fromGodownId: e.fromGodownId, count: e.birds, actualUsed: e.liveKg ?? null }],
    };
  }

  /**
   * The bird must still be counted with weight and in the meat's Made from: without either, the save would post a plain
   * Make and lose the birds. Returns the bird's Made from line.
   */
  private async requireBird(itemId: string, inputItemId: string, fields: { meat: string; bird: string }): Promise<number> {
    const made = await this.cleaning.madeFrom(itemId, inputItemId);
    if (made?.madeIsLive) {
      throwUnprocessable<CleaningErrorDetail>('A live bird is made', [
        { field: fields.meat, message: `${made.itemName} is a live bird. Use Shop inward.`, code: ScvErrorCode.CLEANING_OUTPUT_IS_LIVE, params: { item: made.itemName } },
      ]);
    }
    if (made?.recipeLineNo == null) {
      const params = { item: made?.itemName ?? 'This meat', input: made?.inputName ?? 'this bird' };
      throwUnprocessable<CleaningErrorDetail>('Not made from this bird', [
        {
          field: fields.bird,
          message: `${params.item} is not made from ${params.input} now. Pick the right bird, or ask the office to check Made from on the item card.`,
          code: ScvErrorCode.CHOICE_NOT_LISTED,
          rule: 'CLEANING',
          params,
        },
      ]);
    }
    if (!made.counted) {
      throwUnprocessable<CleaningErrorDetail>('Not a live bird', [
        {
          field: fields.bird,
          message: `${made.inputName} is not set up as a live bird now. Ask the office to tick "Count with weight" on its item card, then save this cleaning again.`,
          code: ScvErrorCode.INPUT_NOT_COUNTED,
          params: { input: made.inputName },
        },
      ]);
    }
    return made.recipeLineNo;
  }

  private async requireRight(userId: string, right: MenuRight, action: string): Promise<void> {
    await assertMenuRight(this.prisma, { userId, menuId: STOCK_CONVERSION_MENU_ID, right, codePrefix: SCV_RIGHT_PREFIX, action });
  }
}

const CLEANER_MISSING = { title: 'Cleaner not found', message: "Who cleaned is not in this shop's staff list. Pick who cleaned." };

/** The godown with the most of the bird stays first, so the phone can still offer it. */
function withoutKg<T extends { stock: Array<{ godownId: string; godownName: string; kg: number }> }>(i: T): WithoutKg<T> {
  return { ...i, stock: [...i.stock].sort((a, b) => b.kg - a.kg).map((s) => ({ ...s, kg: null })) };
}

/** The same answer for the save that posted it and for every resend. */
function answer(dto: MobileCleaningSaveDto, document: ScvDocument): MobileCleaningSaved {
  const input = document.inputs.find((i) => i.inputItemId === dto.inputItemId);
  return {
    clientUuid: dto.clientUuid,
    refno: document.header.refno ?? '',
    status: document.header.status ?? 'DRAFT',
    birds: input?.count ?? null,
    liveKg: input ? (input.actualUsed ?? input.actualUsedDefault) : null,
    cleanedKg: document.items[0]?.qty ?? dto.cleanedKg,
    madePct: input?.madePct ?? null,
  };
}
