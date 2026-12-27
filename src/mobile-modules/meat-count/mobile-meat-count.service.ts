import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assertMenuRight, loadRights, type MenuRight } from '../../common/posting/rights';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { throwConflict, throwUnprocessable, type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import { PrismaService } from '../../database/prisma/prisma.service';
import { kgPerBirdCheck } from '../../modules/purchase/common/purchase-live-birds';
import { businessDateAtFromCutoff, businessDateNowFromCutoff, istIso, readDayCutoff } from '../../modules/txn-date/business-day';
import { throwTxnDate } from '../../modules/txn-date/txn-date.errors';
import { TxnDateService } from '../../modules/txn-date/txn-date.service';
import { MEAT_COUNT_CODES, MeatSheetService, notMeat, type MeatCountError, type MeatItem } from '../../modules/stocks/physical-stock-voucher/meat-sheet.service';
import { PHYSICAL_MENU_ID, PHYSICAL_RULES } from '../../modules/stocks/physical-stock-voucher/physical-stock-voucher.controller';
import { STOCK_ADJUSTMENT_MENU_ID } from '../../modules/stocks/stock-adjustment/stock-adjustment.controller';
import { StockAdjustmentService } from '../../modules/stocks/stock-adjustment/stock-adjustment.service';
import { liveKg } from '../../modules/stocks/stock-conversion/stock-conversion.worker';
import type { SaveStockVoucherDto } from '../../modules/stocks/stock-voucher/dto/save-stock-voucher.dto';
import { lockItems } from '../../modules/stocks/stock-voucher/stock-voucher-posting.helper';
import { StockVoucherService } from '../../modules/stocks/stock-voucher/stock-voucher.service';
import type { StockVoucherPayload } from '../../modules/stocks/stock-voucher/types/stock-voucher.types';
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
import { kgOutside, kgUnknown, meatLots, postDead, requireGodown, requireLots, requireNoLaterCount, withoutFigures, type MeatEntry } from './meat-entry';
import { deadSinceCount, requireNoDeadAgain } from './meat-dead-since';
import type { MobileMeatCountSaveDto } from './dto/mobile-meat-count.dto';

type Tx = Prisma.TransactionClient;
type Dec = Prisma.Decimal;

/** Dead birds and count are one save of up to a few dozen lines. */
const TX_OPTS = { timeout: 120_000, maxWait: 15_000 } as const;

/** Never a stock figure in here, under any name: the counter sees it after saving only. */
export interface MobileMeatCountOpen {
  company: Named;
  branch: Named;
  branches: Named[];
  /** The branch's business day. */
  today: string;
  /** The day cut-off, 'HH:MM'. */
  dayStart: string;
  /** When shift 2 starts, 'HH:MM' (meatshop.shift2_start). */
  shift2Start: string;
  accYear: string;
  /** Create and Post on menu 45. */
  canSave: boolean;
  /** canSave, and Create and Post on menu 264. */
  canSaveDead: boolean;
  godowns: Array<{ godownId: string; name: string }>;
  /** godownIds = where it can be counted: it was in stock there once. */
  items: Array<
    MeatItem & {
      perCount: number | null;
      godownIds: string[];
      /** Birds: the dead ones entered since its last count in that godown, oldest first. Not in stock any more. */
      deadSince: Array<{ id: string; godownId: string; birds: number; at: string }>;
    }
  >;
  /** Today's posted meat counts, newest first. */
  counts: Array<{ refno: string; countShift: number; countedAt: string; by: string | null }>;
}

export interface MobileMeatCountSaved {
  clientUuid: string;
  /** null = only dead birds were sent. */
  refno: string | null;
  countShift: number;
  countedAt: string;
  lines: Array<{
    itemId: string;
    itemName: string;
    birds: number | null;
    countedKg: number;
    /** What it should have been, at the time of the count and after its dead birds. */
    bookKg: number;
    /** counted − book: minus = short. */
    diffKg: number;
    diffBirds: number | null;
  }>;
  deadRefnos: string[];
}

/**
 * The shop app's meat count (meat shop step 6). A count IS a Physical Stock voucher and dead birds ARE a Damage write-off;
 * the rules, the posting and the numbers are theirs. What is here is what a phone needs: its scope, the time the count was
 * really taken, one save for both, and the figures only in the answer to the save.
 */
@Injectable()
export class MobileMeatCountService {
  private readonly logger = new Logger(MobileMeatCountService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly meat: MeatSheetService,
    private readonly vouchers: StockVoucherService,
    private readonly adjustments: StockAdjustmentService,
    private readonly txnDate: TxnDateService,
  ) {}

  async open(sent: { deviceUid: string; branchId?: string }): Promise<MobileMeatCountOpen | MobilePickBranch> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    await this.requireRight(userId, PHYSICAL_MENU_ID, 'view', 'view physical counts');
    const device = await resolveMobileDevice(this.prisma, sent.deviceUid);
    const open = await openMobileBranch(this.prisma, device, sent.branchId);
    if (open.branch === null) return open;
    const { company, branch, branches } = open;
    const scope = { companyId: company.id, branchId: branch.id };
    const dayStart = await readDayCutoff(this.prisma, scope);
    const today = await businessDateNowFromCutoff(this.prisma, dayStart);
    const accYear = await requireMobileAccYear(this.prisma, company.id, today, 'docDate');
    const [rights, deadRights, shift2Start, items, godowns, counts] = await Promise.all([
      loadRights(this.prisma, userId, PHYSICAL_MENU_ID),
      loadRights(this.prisma, userId, STOCK_ADJUSTMENT_MENU_ID),
      this.meat.shift2Start(scope),
      this.meat.items(company.id),
      this.prisma.$queryRaw<MobileMeatCountOpen['godowns']>`
        SELECT gdl_id AS "godownId", gdl_name AS "name" FROM inventory.godown_locations
         WHERE gdl_branch_id = ${branch.id}::uuid AND gdl_is_active AND NOT gdl_is_deleted ORDER BY gdl_name`,
      this.counts({ ...scope, accYear, today }),
    ]);
    const itemIds = items.map((i) => i.itemId);
    const birds = items.filter((i) => i.kind === 'BIRD').map((i) => i.itemId);
    const [perCounts, held, dead] = await Promise.all([
      this.meat.perCounts({ ...scope, onDate: today }, birds),
      meatLots(this.prisma, { ...scope, itemIds, godownIds: godowns.map((g) => g.godownId) }),
      deadSinceCount(this.prisma, scope, birds, new Date()),
    ]);
    const canSave = rights.create && rights.post;
    return {
      company,
      branch,
      branches,
      today,
      dayStart,
      shift2Start,
      accYear,
      canSave,
      canSaveDead: canSave && deadRights.create && deadRights.post,
      godowns,
      items: items.map((i) => ({
        ...i,
        perCount: perCounts.get(i.itemId)?.toNumber() ?? null,
        godownIds: godowns.map((g) => g.godownId).filter((g) => held.some((h) => h.itemId === i.itemId && h.godownId === g)),
        deadSince: dead.filter((d) => d.itemId === i.itemId).map((d) => ({ id: d.id, godownId: d.godownId, birds: d.birds, at: istIso(d.at) })),
      })),
      counts,
    };
  }

  async save(dto: MobileMeatCountSaveDto): Promise<MobileMeatCountSaved> {
    const userId = requireMobileLogin(this.requestContext.getUserId());
    // the answer holds stock figures: who may not see them gets none, on a resend either
    await this.requireRight(userId, PHYSICAL_MENU_ID, 'view', 'view physical counts');
    await assertMobileCompany(this.prisma, dto.companyId);
    const branchId = await requireMobileBranchOfCompany(this.prisma, dto.companyId, dto.branchId, 'branchId');
    // before every other check: a resend after a lost answer must not be refused for them, or people count again
    const done = await this.answered(this.prisma, dto);
    if (done) return done;
    const device = await resolveMobileDevice(this.prisma, dto.deviceUid);
    const countedAt = mobileEntryTime(dto) ?? new Date();
    const docDate = await businessDateAtFromCutoff(this.prisma, countedAt, await readDayCutoff(this.prisma, { companyId: dto.companyId, branchId }));
    const accYear = await requireMobileAccYear(this.prisma, dto.companyId, docDate, 'docDate');
    const dead = dto.dead ?? [];
    await this.requireRight(userId, PHYSICAL_MENU_ID, 'create', 'save a count sheet');
    await this.requireRight(userId, PHYSICAL_MENU_ID, 'post', 'post a physical count');
    if (dead.length) {
      await this.requireRight(userId, STOCK_ADJUSTMENT_MENU_ID, 'create', 'save a stock adjustment');
      await this.requireRight(userId, STOCK_ADJUSTMENT_MENU_ID, 'post', 'post a stock adjustment');
    }
    if (!dead.length && !dto.lines.some(isCounted)) {
      throwUnprocessable<MeatCountError>('Nothing is counted', [
        { field: 'lines', code: MEAT_COUNT_CODES.NOTHING, message: 'Nothing is counted yet. Type the birds or the kg.' },
      ]);
    }
    const scope = { companyId: dto.companyId, branchId };
    const godown = await requireGodown(this.prisma, dto.godownId, branchId);
    return this.prisma.$transaction(async (tx) => {
      // two copies of one send at the same moment: the second waits here, then finds the first
      await lockMobileClientUuid(tx, 'meat-count', dto.companyId, dto.clientUuid);
      const first = await this.answered(tx, dto);
      if (first) return first;
      const dates = await this.txnDate.checkDocDate(tx, { ...scope, accYear, docDate, field: 'docDate', userId, kind: 'MOBILE', noTill: true, mode: 'NEW', storedDate: null });
      const late = dates.filter((r) => !r.warning);
      if (late.length) throwTxnDate(late);

      const { counted, deadBirds } = await this.entries(tx, dto, { ...scope, docDate, at: countedAt });
      const all = [...counted, ...deadBirds];
      // every item of the save, sorted, before any stock figure is read or any number is taken
      await lockItems(tx, scope.companyId, scope.branchId, all.map((e) => e.item.itemId));
      const lots = await requireLots(tx, scope, godown, all);
      await requireNoLaterCount(tx, scope, godown, all, lots, countedAt);
      // the new app always sends the key; app 1.1.0 does not know the question and would drop the count: not asked
      if (dto.confirmDeadAgain === false) await requireNoDeadAgain(tx, scope, godown.id, deadBirds, countedAt);

      const header = { accYear, ...scope, deviceId: device.devId, docDate, post: true };
      if (deadBirds.length) {
        const reasonId = await this.deadReason(tx, scope.companyId);
        for (const [i, entry] of deadBirds.entries()) {
          await postDead(this.adjustments, this.logger, tx, {
            header, godown, lot: lots.get(entry.item.itemId)!, entry, id: dead[i].clientUuid, at: countedAt, reasonId, remarks: `${entry.birds} dead, found at the meat count`,
          });
        }
      }
      if (counted.length) {
        const body = {
          header: { ...header, toGodownId: godown.id },
          // the shelf, as the desktop sends it: customers' billed goods still here are taken off by the save itself
          lines: counted.map((e, i) => ({ lineNo: i + 1, itemId: e.item.itemId, godownId: godown.id, lotId: lots.get(e.item.itemId)!.lotId, bucket: 'SALEABLE', shelfQty: e.kg.toNumber() })),
        };
        await withoutFigures(this.logger, null, godown.name, () =>
          this.vouchers.save(PHYSICAL_RULES, body as unknown as SaveStockVoucherDto, undefined, {
            tx,
            newSvhId: dto.clientUuid,
            docTime: countedAt,
            countShift: dto.countShift,
            birds: new Map(counted.map((e, i) => [i + 1, e.birds])),
          }),
        );
      }
      return (await this.answered(tx, dto))!;
    }, TX_OPTS);
  }

  /**
   * The answer of a save that is already in, null when it is not. Read from the vouchers, by the ids the phone gave them, so
   * the first answer and every resend are the same. Only what this phone wrote here and still stands is answered: the id of
   * any other paper is refused, and so is a count the office cancelled since (posting it again would undo that).
   */
  private async answered(client: Tx | PrismaService, dto: MobileMeatCountSaveDto): Promise<MobileMeatCountSaved | null> {
    const deadIds = (dto.dead ?? []).map((d) => d.clientUuid);
    const rows = await client.$queryRaw<
      Array<{ id: string; accYear: string; companyId: string; branchId: string; type: string; refno: string; docDate: string; at: Date; status: string; mine: boolean }>
    >`
      SELECT svh_id AS "id", btrim(svh_acc_year) AS "accYear", svh_company_id AS "companyId", svh_branch_id AS "branchId",
             svh_voucher_type AS "type", svh_refno AS "refno", svh_doc_date::text AS "docDate", svh_doc_datetime AS "at", svh_status AS "status",
             (svh_voucher_type = 'DAMAGE' OR svh_count_shift IS NOT NULL) AND EXISTS (
               SELECT 1 FROM fixed.device_master WHERE dev_id = svh_device_id AND dev_device_uid = ${dto.deviceUid}) AS "mine"
        FROM stock.stock_voucher WHERE svh_id = ANY(${[dto.clientUuid, ...deadIds]}::uuid[])`;
    if (!rows.length && !deadIds.includes(dto.clientUuid)) return null;
    const mine = (id: string, type: string) => {
      const row = rows.find((r) => r.id === id);
      return row && row.mine && row.type === type && row.companyId === dto.companyId && row.branchId === dto.branchId ? row : null;
    };
    const count = mine(dto.clientUuid, 'PHYSICAL');
    const dead = deadIds.map((id) => mine(id, 'DAMAGE'));
    const complete = !deadIds.includes(dto.clientUuid) && (count || !dto.lines.some(isCounted)) && dead.every((d) => d !== null);
    // dead birds and count are one save: a part of it, or a voucher of something else, is an id used twice
    if (!complete || rows.length !== new Set([dto.clientUuid, ...deadIds]).size - (count ? 0 : 1)) {
      throwConflict<ModuleErrorDetail>('Id used twice', [
        { field: 'clientUuid', code: MobileErrorCode.CLIENT_UUID_REUSED, message: `The id ${rows[0]?.id ?? dto.clientUuid} is already used, not by this count.` },
      ]);
    }
    const papers = count ? [count] : dead.map((d) => d!);
    if (papers.every((p) => p.status !== 'POSTED')) {
      throwConflict<MeatCountError>('Cancelled since', [
        { field: 'clientUuid', code: MEAT_COUNT_CODES.CANCELLED, message: `${papers[0].refno} was cancelled at the office.`, params: { refno: papers[0].refno } },
      ]);
    }
    const deadRefnos = dead.filter((d) => d!.status === 'POSTED').map((d) => d!.refno);
    const base = { clientUuid: dto.clientUuid, countShift: dto.countShift, deadRefnos };
    if (!count) return { ...base, refno: null, countedAt: istIso(dead[0]!.at), lines: [] };
    const doc = await this.vouchers.getById(PHYSICAL_RULES, count.id, count.accYear, count.companyId, count.branchId, client);
    return { ...base, refno: count.refno, countShift: doc.header.countShift ?? dto.countShift, countedAt: istIso(count.at), lines: await this.results(client, doc, count.docDate) };
  }

  private async results(client: Tx | PrismaService, doc: StockVoucherPayload, docDate: string): Promise<MobileMeatCountSaved['lines']> {
    const { companyId, branchId } = doc.header;
    // birds counted: their own kg a bird; only weighed, or none left: the last receipt's
    const others = doc.lines.filter((l) => !l.count).map((l) => l.itemId);
    const birds = (await this.meat.items(companyId, others, client)).filter((i) => i.kind === 'BIRD').map((i) => i.itemId);
    const receipts = await this.meat.perCounts({ companyId, branchId, onDate: docDate }, birds, client);
    return doc.lines.map((l) => {
      const countedKg = l.shelfQty ?? l.countedQty ?? 0;
      const diffKg = l.diffQty ?? 0;
      const aBird = l.count && countedKg > 0 ? countedKg / l.count : (receipts.get(l.itemId)?.toNumber() ?? null);
      return {
        itemId: l.itemId,
        itemName: l.itemName,
        birds: l.count ?? null,
        countedKg,
        bookKg: l.physicalQty ?? 0,
        diffKg,
        diffBirds: aBird ? Math.sign(diffKg) * Math.round(Math.abs(diffKg) / aBird) || 0 : null,
      };
    });
  }

  /** Every entry with its item and its kg, or every refusal at once; the kg question only when nothing else is wrong. */
  private async entries(
    tx: Tx,
    dto: MobileMeatCountSaveDto,
    scope: { companyId: string; branchId: string; docDate: string; at: Date },
  ): Promise<{ counted: MeatEntry[]; deadBirds: MeatEntry[] }> {
    const sent = [
      ...dto.lines.map((l, i) => ({ ...l, field: `lines.${i}`, dead: false })).filter(isCounted),
      ...(dto.dead ?? []).map((d, i) => ({ ...d, weighed: false, field: `dead.${i}`, dead: true })),
    ];
    const ids = sent.map((s) => s.itemId);
    const items = new Map((await this.meat.items(scope.companyId, ids, tx)).map((i) => [i.itemId, i]));
    const perCounts = await this.meat.perCounts({ ...scope, onDate: scope.docDate, before: scope.at }, [...items.values()].filter((i) => i.kind === 'BIRD').map((i) => i.itemId), tx);
    const errors: MeatCountError[] = [];
    const outside: MeatCountError[] = [];
    const out = { counted: [] as MeatEntry[], deadBirds: [] as MeatEntry[] };
    const strangers = sent.filter((s) => !items.has(s.itemId) || (s.dead && items.get(s.itemId)!.kind !== 'BIRD'));
    const names = strangers.length ? await this.meat.names(strangers.map((s) => s.itemId), tx) : new Map<string, string>();
    for (const s of sent) {
      const item = items.get(s.itemId);
      if (!item || strangers.includes(s)) {
        errors.push(notMeat(s.field, names.get(s.itemId)));
        continue;
      }
      const birds = item.kind === 'BIRD' ? (s.birds ?? null) : null;
      if (item.kind === 'MEAT' && (s.kg ?? null) === null) {
        errors.push({ field: `${s.field}.kg`, code: MEAT_COUNT_CODES.KG_REQUIRED, rule: 'MEAT', message: `${item.itemName} is counted in kg. Weigh it and type the kg.`, params: { item: item.itemName } });
        continue;
      }
      const perCount = perCounts.get(s.itemId);
      // the kg the phone showed stands: a receipt of other birds may have come in since the count
      const kg = (s.kg ?? null) !== null ? new Prisma.Decimal(s.kg!) : birds === 0 ? new Prisma.Decimal(0) : perCount ? liveKg(birds!, perCount) : null;
      if (!kg) {
        errors.push(kgUnknown(`${s.field}.kg`, item));
        continue;
      }
      if (s.weighed === true && birds !== null && !kg.isZero()) {
        const wrong = kgOutside(`${s.field}.kg`, item, birds, kg);
        if (wrong) outside.push(wrong);
      }
      (s.dead ? out.deadBirds : out.counted).push({ field: s.field, item, birds, kg });
    }
    if (outside.length && (await kgPerBirdCheck(tx, scope.companyId, scope.branchId, true)) === 'REFUSE') {
      errors.push(...outside.map((e) => ({ ...e, rule: 'REFUSE' })));
    }
    if (errors.length) throwUnprocessable<MeatCountError>('This count cannot be saved', errors);
    if (outside.length && dto.confirmKgPerBird !== true) {
      throwConflict<MeatCountError>('Confirm the kg a bird', outside.map((e) => ({ ...e, confirmable: true as const })));
    }
    if (!out.counted.length && !out.deadBirds.length) {
      throwUnprocessable<MeatCountError>('Nothing is counted', [
        { field: 'lines', code: MEAT_COUNT_CODES.NOTHING, message: 'Nothing is counted yet. Type the birds or the kg.' },
      ]);
    }
    return out;
  }

  private async counts(q: { companyId: string; branchId: string; accYear: string; today: string }): Promise<MobileMeatCountOpen['counts']> {
    const rows = await this.prisma.$queryRaw<Array<{ refno: string; countShift: number; at: Date; by: string | null }>>`
      SELECT h.svh_refno AS "refno", h.svh_count_shift::int AS "countShift", h.svh_doc_datetime AS "at", u.usr_display_name AS "by"
        FROM stock.stock_voucher h
        /* LEFT: svh_created_by is free text, it may name no user */
        LEFT JOIN public.user_master u ON u.usr_id::text = h.svh_created_by
       WHERE h.svh_company_id = ${q.companyId}::uuid AND h.svh_branch_id = ${q.branchId}::uuid AND h.svh_acc_year = ${q.accYear}::bpchar
         AND h.svh_voucher_type = 'PHYSICAL' AND h.svh_doc_date = ${q.today}::date AND h.svh_count_shift IS NOT NULL
         AND h.svh_status = 'POSTED' AND NOT h.svh_is_deleted
       ORDER BY h.svh_doc_datetime DESC, h.svh_refno DESC`;
    return rows.map(({ at, ...r }) => ({ refno: r.refno, countShift: r.countShift, countedAt: istIso(at), by: r.by }));
  }

  /** The reason "Dead birds"; none (switched off) = null, which Stock Adjustment refuses in its own words. */
  private async deadReason(tx: Tx, companyId: string): Promise<string | null> {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT srm_id AS "id" FROM stock.stock_reason_master
       WHERE srm_code = 'DEAD' AND srm_is_active AND NOT srm_is_deleted AND (srm_company_id IS NULL OR srm_company_id = ${companyId}::uuid)
       ORDER BY srm_company_id NULLS LAST LIMIT 1`;
    return row?.id ?? null;
  }

  private async requireRight(userId: string, menuId: number, right: MenuRight, action: string): Promise<void> {
    await assertMenuRight(this.prisma, { userId, menuId, right, codePrefix: menuId === PHYSICAL_MENU_ID ? 'PHY' : 'ADJ', action });
  }
}

/** An empty box is not a zero. */
function isCounted(l: { birds?: number | null; kg?: number | null }): boolean {
  return (l.birds ?? null) !== null || (l.kg ?? null) !== null;
}
