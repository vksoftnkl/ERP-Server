import { Injectable } from '@nestjs/common';
import { assertMenuRight, loadRights, type MenuRight } from '../../common/posting/rights';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { throwUnprocessable, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import { PrismaService } from '../../database/prisma/prisma.service';
import { businessDateNowFromCutoff, readDayCutoff } from '../../modules/txn-date/business-day';
import type { SaveStockConversionDto } from '../../modules/stocks/stock-conversion/dto/save-stock-conversion.dto';
import { StockCleaningService, type CleaningDay, type CleaningSetup } from '../../modules/stocks/stock-conversion/stock-cleaning.service';
import { SCV_RIGHT_PREFIX, ScvErrorCode, STOCK_CONVERSION_MENU_ID } from '../../modules/stocks/stock-conversion/stock-conversion.constants';
import type { ScvDocument } from '../../modules/stocks/stock-conversion/stock-conversion.present';
import { StockConversionService } from '../../modules/stocks/stock-conversion/stock-conversion.service';
import { MobileErrorCode } from '../common/mobile-error-codes';
import {
  assertMobileCompany,
  requireMobileAccYear,
  requireMobileBranchOfCompany,
  requireMobileLogin,
  resolveMobileDevice,
} from '../common/mobile-scope';
import type { MobileCleaningSaveDto } from './dto/mobile-cleaning.dto';

type CleaningErrorDetail = ModuleErrorDetail & { params: Record<string, string>; rule?: string };

interface Named {
  id: string;
  name: string;
}

/** The login has no branch of its own and none was picked yet: never guessed, a cleaning would land in the wrong shop. */
export interface MobileCleaningPickBranch {
  branch: null;
  /** Every active company's branches, named "Branch (Company)" when there is more than one company. */
  branches: Named[];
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
  setup: CleaningSetup;
  day: CleaningDay;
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

  async open(sent: { deviceUid: string; branchId?: string }): Promise<MobileCleaningOpen | MobileCleaningPickBranch> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    await this.requireRight(userId, 'view', 'open the cleanings');
    const device = await resolveMobileDevice(this.prisma, sent.deviceUid);
    // every company, not only the phone's: the save already posts for the company it is given
    const all = await this.prisma.$queryRaw<Array<Named & { companyId: string; company: string }>>`
      SELECT b.br_id AS "id", b.br_name AS "name", c.comp_id AS "companyId", c.comp_name AS "company"
        FROM public.branch_master b
        JOIN public.companys c ON c.comp_id = b.br_comp_id
       WHERE b.br_is_active AND NOT b.br_is_deleted AND c.comp_is_active AND NOT c.comp_is_deleted
       ORDER BY c.comp_name, c.comp_id, b.br_name, b.br_id`;
    // a login writes its user's branch on the phone (null when the user has none), so this is the login's own branch
    const own = all.find((b) => b.id === device.devBranchId);
    const manyCompanies = all.some((b) => b.companyId !== all[0].companyId);
    const branches =
      own || all.length < 2 ? [] : all.map((b) => ({ id: b.id, name: manyCompanies ? `${b.name} (${b.company})` : b.name }));
    const picked = own ?? (all.length === 1 ? all[0] : all.find((b) => b.id === sent.branchId));
    if (!picked) return { branch: null, branches };
    const company = { id: picked.companyId, name: picked.company };
    const branch = { id: picked.id, name: picked.name };
    const companyId = company.id;
    const branchId = branch.id;
    // the day the date rule judges a document on (owner 26-12-2026): a cleaning at 2 AM belongs to the day before
    const dayStart = await readDayCutoff(this.prisma, { companyId, branchId });
    const today = await businessDateNowFromCutoff(this.prisma, dayStart);
    const accYear = await requireMobileAccYear(this.prisma, companyId, today, 'docDate');
    const q = { companyId, branchId, accYear, docDate: today };
    const [rights, setup, day] = await Promise.all([
      loadRights(this.prisma, userId, STOCK_CONVERSION_MENU_ID),
      this.cleaning.setup(q),
      this.cleaning.day(q),
    ]);
    return {
      company,
      branch,
      branches,
      today,
      dayStart,
      accYear,
      canSave: rights.create && rights.post,
      setup,
      day,
    };
  }

  async save(dto: MobileCleaningSaveDto): Promise<MobileCleaningSaved> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    // before every other check: a resend after a lost answer must never be refused, or people type the cleaning again
    const posted = await this.conversion.postedMake(dto.clientUuid, dto.companyId, dto.branchId);
    if (posted) return answer(dto, posted);
    const device = await resolveMobileDevice(this.prisma, dto.deviceUid);
    await assertMobileCompany(this.prisma, dto.companyId);
    const branchId = await requireMobileBranchOfCompany(this.prisma, dto.companyId, dto.branchId, 'branchId');
    const accYear = await requireMobileAccYear(this.prisma, dto.companyId, dto.docDate, 'docDate');
    const edit = await this.conversion.changesDraft(dto.clientUuid, accYear);
    await this.requireRight(userId, edit ? 'edit' : 'create', edit ? 'edit a stock conversion' : 'create a stock conversion');
    await this.requireRight(userId, 'post', 'post a stock conversion');
    // kept on the phone since an earlier day, the cleaner may have left (inactive) by now; no company = works for all, as /open lists
    const [cleaner] = await this.prisma.$queryRaw<Array<{ ok: number }>>`
      SELECT 1 AS ok FROM public.employee_master
       WHERE emp_id = ${dto.empId}::uuid AND NOT emp_is_deleted
         AND (emp_company_id IS NULL OR emp_company_id = ${dto.companyId}::uuid)`;
    if (!cleaner) {
      throwUnprocessable<ModuleErrorDetail>('Cleaner not found', [
        { field: 'empId', message: "Who cleaned is not in this shop's staff list. Pick who cleaned.", code: ScvErrorCode.CLEANED_BY_REQUIRED },
      ]);
    }
    const recipeLineNo = await this.requireBird(dto.itemId, dto.inputItemId);
    const body: SaveStockConversionDto = {
      header: {
        newScvId: dto.clientUuid,
        accYear,
        companyId: dto.companyId,
        branchId,
        deviceId: device.devId,
        mode: 'MAKE',
        docDate: dto.docDate,
        toGodownId: dto.toGodownId,
        packedByEmpId: dto.empId,
        post: true,
        confirmKgPerCount: dto.confirmKgPerBird === true,
        confirmAboveLoss: dto.confirmAboveLoss === true,
        confirmBelowCost: dto.confirmBelowCost === true,
      },
      // the bird is named as the pick: where Made from offers several birds, the save would take the first one
      items: [{ lineNo: 1, itemId: dto.itemId, qty: dto.cleanedKg, choices: [{ recipeLineNo, inputItemId: dto.inputItemId }] }],
      inputs: [{ inputItemId: dto.inputItemId, fromGodownId: dto.fromGodownId, count: dto.birds, actualUsed: dto.liveKg ?? null }],
    };
    const { document } = await this.conversion.save(body, { phone: true });
    return answer(dto, document);
  }

  /**
   * The bird must still be counted with weight and in the meat's Made from: without either, the save would post a plain
   * Make and lose the birds. Returns the bird's Made from line.
   */
  private async requireBird(itemId: string, inputItemId: string): Promise<number> {
    const made = await this.cleaning.madeFrom(itemId, inputItemId);
    if (made?.recipeLineNo == null) {
      const params = { item: made?.itemName ?? 'This meat', input: made?.inputName ?? 'this bird' };
      throwUnprocessable<CleaningErrorDetail>('Not made from this bird', [
        {
          field: 'inputItemId',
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
          field: 'inputItemId',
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
