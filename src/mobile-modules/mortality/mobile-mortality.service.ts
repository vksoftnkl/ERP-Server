import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assertMenuRight, loadRights, type MenuRight } from '../../common/posting/rights';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { throwConflict, throwUnprocessable, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import { PrismaService } from '../../database/prisma/prisma.service';
import { kgPerBirdCheck } from '../../modules/purchase/common/purchase-live-birds';
import { MEAT_COUNT_CODES, MeatSheetService, notMeat, type MeatCountError, type MeatItem } from '../../modules/stocks/physical-stock-voucher/meat-sheet.service';
import { STOCK_ADJUSTMENT_MENU_ID } from '../../modules/stocks/stock-adjustment/stock-adjustment.controller';
import { StockAdjustmentService } from '../../modules/stocks/stock-adjustment/stock-adjustment.service';
import { StockReasonsService, type StockReasonRow } from '../../modules/stocks/stock-adjustment/stock-reasons.service';
import { liveKg } from '../../modules/stocks/stock-conversion/stock-conversion.worker';
import { lockItems } from '../../modules/stocks/stock-voucher/stock-voucher-posting.helper';
import { StockErrorCode } from '../../modules/stocks/types/stock-error-codes';
import { businessDateAtFromCutoff, businessDateNowFromCutoff, istIso, readDayCutoff } from '../../modules/txn-date/business-day';
import { throwTxnDate } from '../../modules/txn-date/txn-date.errors';
import { TxnDateService } from '../../modules/txn-date/txn-date.service';
import { MobileErrorCode } from '../common/mobile-error-codes';
import {
  assertMobileCompany,
  lockMobileClientUuid,
  mobileEntryTime,
  openMobileBranch,
  requireMobileAccYear,
  requireMobileBranchOfCompany,
  requireMobileLogin,
  resolveMobileDevice,
  type MobilePickBranch,
  type Named,
} from '../common/mobile-scope';
import { kgOutside, kgUnknown, meatLots, postDead, requireGodown, requireLots, requireNoLaterCount } from '../meat-count/meat-entry';
import type { MobileMortalitySaveDto } from './dto/mobile-mortality.dto';

type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;

const TX_OPTS = { timeout: 60_000, maxWait: 15_000 } as const;
/** The reason of meat, not of birds: never offered here. */
const MEAT_REASON = 'SPOILED';
const DEAD_REASON = 'DEAD';

/** Never a stock figure in here, as /mobile/meat-count/open. */
export interface MobileMortalityOpen {
  company: Named;
  branch: Named;
  branches: Named[];
  today: string;
  dayStart: string;
  accYear: string;
  /** Create and Post on menu 264. */
  canSave: boolean;
  godowns: Array<{ godownId: string; name: string }>;
  /** godownIds = where it was in stock once. */
  items: Array<{ itemId: string; itemName: string; perCount: number | null; minKg: number | null; maxKg: number | null; godownIds: string[] }>;
  reasons: Array<{ reasonId: string; code: string; name: string; needsNote: boolean }>;
  /** Today's posted write-offs of birds, newest first, the ones typed in a Meat count too. */
  entriesToday: Array<{
    id: string; refno: string; at: string; itemId: string; itemName: string; godownId: string; birds: number; kg: number; reason: string | null; note: string | null; by: string | null;
  }>;
}

export interface MobileMortalitySaved {
  clientUuid: string;
  refno: string;
  at: string;
  itemId: string;
  itemName: string;
  birds: number;
  kg: number;
  reason: string | null;
}

/**
 * The shop app's Mortality (meat shop step 8b): dead birds at any time of the day. It IS a Damage write-off (menu 264), the same
 * one a Meat count makes of its dead birds; what the two share is in meat-count/meat-entry.ts.
 */
@Injectable()
export class MobileMortalityService {
  private readonly logger = new Logger(MobileMortalityService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly meat: MeatSheetService,
    private readonly adjustments: StockAdjustmentService,
    private readonly reasons: StockReasonsService,
    private readonly txnDate: TxnDateService,
  ) {}

  async open(sent: { deviceUid: string; branchId?: string }): Promise<MobileMortalityOpen | MobilePickBranch> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    await this.requireRight(userId, 'create', 'save a stock adjustment');
    const device = await resolveMobileDevice(this.prisma, sent.deviceUid);
    const open = await openMobileBranch(this.prisma, device, sent.branchId);
    if (open.branch === null) return open;
    const { company, branch, branches } = open;
    const scope = { companyId: company.id, branchId: branch.id };
    const dayStart = await readDayCutoff(this.prisma, scope);
    const today = await businessDateNowFromCutoff(this.prisma, dayStart);
    const accYear = await requireMobileAccYear(this.prisma, company.id, today, 'docDate');
    const [rights, all, godowns, reasons, entriesToday] = await Promise.all([
      loadRights(this.prisma, userId, STOCK_ADJUSTMENT_MENU_ID),
      this.meat.items(company.id),
      this.prisma.$queryRaw<MobileMortalityOpen['godowns']>`
        SELECT gdl_id AS "godownId", gdl_name AS "name" FROM inventory.godown_locations
         WHERE gdl_branch_id = ${branch.id}::uuid AND gdl_is_active AND NOT gdl_is_deleted ORDER BY gdl_name`,
      this.birdReasons(company.id),
      this.entriesOf({ ...scope, accYear, today }),
    ]);
    const birds = all.filter((i) => i.kind === 'BIRD');
    const itemIds = birds.map((i) => i.itemId);
    const [perCounts, held] = await Promise.all([
      this.meat.perCounts({ ...scope, onDate: today }, itemIds),
      meatLots(this.prisma, { ...scope, itemIds, godownIds: godowns.map((g) => g.godownId) }),
    ]);
    return {
      company,
      branch,
      branches,
      today,
      dayStart,
      accYear,
      canSave: rights.create && rights.post,
      godowns,
      items: birds.map(({ itemId, itemName, minKg, maxKg }) => ({
        itemId,
        itemName,
        perCount: perCounts.get(itemId)?.toNumber() ?? null,
        minKg,
        maxKg,
        godownIds: godowns.map((g) => g.godownId).filter((g) => held.some((h) => h.itemId === itemId && h.godownId === g)),
      })),
      reasons: reasons.map((r) => ({ reasonId: r.srmId, code: r.code, name: r.name, needsNote: r.requireRemarks })),
      entriesToday,
    };
  }

  async save(dto: MobileMortalitySaveDto): Promise<MobileMortalitySaved> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    await assertMobileCompany(this.prisma, dto.companyId);
    const branchId = await requireMobileBranchOfCompany(this.prisma, dto.companyId, dto.branchId, 'branchId');
    // before every other check: a resend after a lost answer must not be refused, or the birds are typed again
    const done = await this.answered(this.prisma, dto, branchId);
    if (done) return done;
    const device = await resolveMobileDevice(this.prisma, dto.deviceUid);
    await this.requireRight(userId, 'create', 'save a stock adjustment');
    await this.requireRight(userId, 'post', 'post a stock adjustment');
    const scope = { companyId: dto.companyId, branchId };
    const at = mobileEntryTime(dto) ?? new Date();
    const docDate = await businessDateAtFromCutoff(this.prisma, at, await readDayCutoff(this.prisma, scope));
    const accYear = await requireMobileAccYear(this.prisma, dto.companyId, docDate, 'docDate');
    const godown = await requireGodown(this.prisma, dto.godownId, branchId);
    const note = dto.note?.trim() || null;
    await this.requireReason(dto.companyId, dto.reasonId, note);
    return this.prisma.$transaction(async (tx) => {
      // two copies of one send at the same moment: the second waits here, then finds the first
      await lockMobileClientUuid(tx, 'mortality', dto.companyId, dto.clientUuid);
      const first = await this.answered(tx, dto, branchId);
      if (first) return first;
      const dates = await this.txnDate.checkDocDate(tx, { ...scope, accYear, docDate, field: 'docDate', userId, kind: 'MOBILE', noTill: true, mode: 'NEW', storedDate: null });
      const late = dates.filter((r) => !r.warning);
      if (late.length) throwTxnDate(late);

      const [item] = await this.meat.items(dto.companyId, [dto.itemId], tx);
      if (item?.kind !== 'BIRD') {
        throwUnprocessable<MeatCountError>('Not a live bird', [notMeat('itemId', (await this.meat.names([dto.itemId], tx)).get(dto.itemId))]);
      }
      const kg = await this.kgOf(tx, dto, item, { ...scope, onDate: docDate, before: at });
      const entry = { field: 'itemId', item, birds: dto.birds, kg };
      await lockItems(tx, scope.companyId, scope.branchId, [dto.itemId]);
      const lots = await requireLots(tx, scope, godown, [entry]);
      await requireNoLaterCount(tx, scope, godown, [entry], lots, at);
      await postDead(this.adjustments, this.logger, tx, {
        header: { accYear, ...scope, deviceId: device.devId, docDate, post: true },
        godown,
        lot: lots.get(item.itemId)!,
        entry: { ...entry, field: 'birds' },
        id: dto.clientUuid,
        at,
        reasonId: dto.reasonId,
        remarks: note,
      });
      return (await this.answered(tx, dto, branchId))!;
    }, TX_OPTS);
  }

  /** The kg sent, else birds x the kg a bird. A kg that is not that product was typed: only it is checked against the item card. */
  private async kgOf(tx: Client, dto: MobileMortalitySaveDto, item: MeatItem, scope: { companyId: string; branchId: string; onDate: string; before: Date }): Promise<Prisma.Decimal> {
    const perCount = (await this.meat.perCounts(scope, [item.itemId], tx)).get(item.itemId);
    const average = perCount ? liveKg(dto.birds, perCount) : null;
    const typed = (dto.kg ?? null) !== null ? new Prisma.Decimal(dto.kg!) : null;
    const kg = typed ?? average;
    if (!kg?.greaterThan(0)) return throwUnprocessable<MeatCountError>('This entry cannot be saved', [kgUnknown('kg', item)]);
    const outside = typed && !(average && typed.equals(average)) ? kgOutside('kg', item, dto.birds, kg) : null;
    if (outside && (await kgPerBirdCheck(tx as Prisma.TransactionClient, scope.companyId, scope.branchId, true)) === 'REFUSE') {
      throwUnprocessable<MeatCountError>('This entry cannot be saved', [{ ...outside, rule: 'REFUSE' }]);
    }
    if (outside && dto.confirmKgPerCount !== true) {
      throwConflict<MeatCountError>('Confirm the kg a bird', [{ ...outside, confirmable: true }]);
    }
    return kg;
  }

  /** The Damage reasons for birds, "Dead birds" first. */
  private async birdReasons(companyId: string): Promise<StockReasonRow[]> {
    const rows = await this.reasons.pick({ companyId, voucherType: 'DAMAGE' });
    const mine = rows.filter((r) => r.allowedTxnTypes.includes('DAMAGE') && r.code !== MEAT_REASON);
    return [...mine.filter((r) => r.code === DEAD_REASON), ...mine.filter((r) => r.code !== DEAD_REASON)];
  }

  private async requireReason(companyId: string, reasonId: string, note: string | null): Promise<void> {
    const reason = (await this.birdReasons(companyId)).find((r) => r.srmId === reasonId);
    if (!reason) {
      throwUnprocessable<ModuleErrorDetail>('Reason not found', [
        { field: 'reasonId', code: StockErrorCode.REASON_NOT_FOUND, message: 'This reason is not in the list any more. Pick another one.' },
      ]);
    }
    if (reason.requireRemarks && !note) {
      throwUnprocessable<ModuleErrorDetail>('Note needed', [
        { field: 'note', code: StockErrorCode.REASON_REMARK_REQUIRED, message: `"${reason.name}" needs a note saying what happened.` },
      ]);
    }
  }

  /**
   * The answer of an entry that is already in, null when it is not: read from the voucher, so the first answer and every resend
   * are the same. The id of any other paper is refused, and so is an entry the office cancelled since.
   */
  private async answered(client: Client, dto: MobileMortalitySaveDto, branchId: string): Promise<MobileMortalitySaved | null> {
    const [row] = await client.$queryRaw<
      Array<{ refno: string; at: Date; status: string; mine: boolean; itemId: string; itemName: string; birds: number | null; kg: Prisma.Decimal; reason: string | null }>
    >`
      SELECT h.svh_refno AS "refno", h.svh_doc_datetime AS "at", h.svh_status AS "status", i.svi_item_id AS "itemId", m.item_name_en AS "itemName",
             i.svi_count AS "birds", i.svi_base_qty AS "kg", r.srm_name AS "reason",
             h.svh_voucher_type = 'DAMAGE' AND h.svh_company_id = ${dto.companyId}::uuid AND h.svh_branch_id = ${branchId}::uuid AND EXISTS (
               SELECT 1 FROM fixed.device_master WHERE dev_id = h.svh_device_id AND dev_device_uid = ${dto.deviceUid}) AS "mine"
        FROM stock.stock_voucher h
        /* LEFT: the id of a paper without lines is still used */
        LEFT JOIN stock.stock_voucher_item i ON i.svi_voucher_id = h.svh_id AND i.svi_acc_year = h.svh_acc_year AND NOT i.svi_is_deleted
        /* LEFT: follows the line */
        LEFT JOIN inventory.item_master m ON m.item_id = i.svi_item_id
        /* LEFT: a write-off may carry no reason */
        LEFT JOIN stock.stock_reason_master r ON r.srm_id = h.svh_reason_id
       WHERE h.svh_id = ${dto.clientUuid}::uuid
       ORDER BY i.svi_line_no LIMIT 1`;
    if (!row) return null;
    if (!row.mine || row.birds === null || row.itemId !== dto.itemId.toLowerCase()) {
      throwConflict<ModuleErrorDetail>('Id used twice', [
        { field: 'clientUuid', code: MobileErrorCode.CLIENT_UUID_REUSED, message: `The id ${dto.clientUuid} is already used, not by this entry.` },
      ]);
    }
    if (row.status !== 'POSTED') {
      throwConflict<MeatCountError>('Cancelled since', [
        { field: 'clientUuid', code: MEAT_COUNT_CODES.CANCELLED, message: `${row.refno} was cancelled at the office.`, params: { refno: row.refno } },
      ]);
    }
    return { clientUuid: dto.clientUuid, refno: row.refno, at: istIso(row.at), itemId: row.itemId, itemName: row.itemName, birds: row.birds, kg: row.kg.toNumber(), reason: row.reason };
  }

  private async entriesOf(q: { companyId: string; branchId: string; accYear: string; today: string }): Promise<MobileMortalityOpen['entriesToday']> {
    const rows = await this.prisma.$queryRaw<Array<Omit<MobileMortalityOpen['entriesToday'][number], 'at' | 'kg'> & { at: Date; kg: Prisma.Decimal }>>`
      SELECT h.svh_id AS "id", h.svh_refno AS "refno", h.svh_doc_datetime AS "at", i.svi_item_id AS "itemId", m.item_name_en AS "itemName",
             i.svi_godown_id AS "godownId", i.svi_count AS "birds", i.svi_base_qty AS "kg", r.srm_name AS "reason", h.svh_remarks AS "note",
             u.usr_display_name AS "by"
        FROM stock.stock_voucher h
        JOIN stock.stock_voucher_item i ON i.svi_voucher_id = h.svh_id AND i.svi_acc_year = h.svh_acc_year AND NOT i.svi_is_deleted
         AND i.svi_count > 0
        JOIN inventory.item_master m ON m.item_id = i.svi_item_id
        /* LEFT: a write-off may carry no reason */
        LEFT JOIN stock.stock_reason_master r ON r.srm_id = h.svh_reason_id
        /* LEFT: svh_created_by is free text, it may name no user */
        LEFT JOIN public.user_master u ON u.usr_id::text = h.svh_created_by
       WHERE h.svh_company_id = ${q.companyId}::uuid AND h.svh_branch_id = ${q.branchId}::uuid AND h.svh_acc_year = ${q.accYear}::bpchar
         AND h.svh_voucher_type = 'DAMAGE' AND h.svh_doc_date = ${q.today}::date AND h.svh_status = 'POSTED' AND NOT h.svh_is_deleted
       ORDER BY h.svh_doc_datetime DESC, h.svh_id DESC, i.svi_line_no`;
    return rows.map((r) => ({ ...r, at: istIso(r.at), kg: r.kg.toNumber() }));
  }

  private async requireRight(userId: string, right: MenuRight, action: string): Promise<void> {
    await assertMenuRight(this.prisma, { userId, menuId: STOCK_ADJUSTMENT_MENU_ID, right, codePrefix: 'ADJ', action });
  }
}
