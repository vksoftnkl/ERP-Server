import { HttpException, Injectable, Logger } from '@nestjs/common';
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
import type { SaveStockAdjustmentDto } from '../../modules/stocks/stock-adjustment/dto/save-stock-adjustment.dto';
import { STOCK_ADJUSTMENT_MENU_ID } from '../../modules/stocks/stock-adjustment/stock-adjustment.controller';
import { StockAdjustmentService } from '../../modules/stocks/stock-adjustment/stock-adjustment.service';
import { liveKg } from '../../modules/stocks/stock-conversion/stock-conversion.worker';
import { laterCountsOf } from '../../modules/stocks/stock-voucher/count-at-time';
import type { SaveStockVoucherDto } from '../../modules/stocks/stock-voucher/dto/save-stock-voucher.dto';
import { lockItems } from '../../modules/stocks/stock-voucher/stock-voucher-posting.helper';
import { StockVoucherService } from '../../modules/stocks/stock-voucher/stock-voucher.service';
import { NEGATIVE_STOCK_MESSAGE_FRAGMENT, STOCK_ENGINE_SQLSTATE_STATUS, type StockVoucherPayload } from '../../modules/stocks/stock-voucher/types/stock-voucher.types';
import { STOCK_DB_ERROR_CODES, StockErrorCode } from '../../modules/stocks/types/stock-error-codes';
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
  items: Array<MeatItem & { perCount: number | null; godownIds: string[] }>;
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

/** A line or a dead-birds entry, with its place in the request and its kg worked out. */
interface Entry {
  field: string;
  item: MeatItem;
  birds: number | null;
  kg: Dec;
}

/** One entry a later count covers. The phone takes these out and sends the rest under the same clientUuid. */
interface CountedLater extends MeatCountError {
  itemId: string;
  itemName: string;
  godownId: string;
  godownName: string;
  kind: 'COUNT' | 'DEAD';
  /** In lines[] or dead[], as sent. */
  index: number;
  laterRefno: string;
  laterCountedAt: string;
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
    const [perCounts, held] = await Promise.all([
      this.meat.perCounts({ ...scope, onDate: today }, items.filter((i) => i.kind === 'BIRD').map((i) => i.itemId)),
      this.lots(this.prisma, { ...scope, itemIds, godownIds: godowns.map((g) => g.godownId) }),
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
    const godown = await this.requireGodown(dto.godownId, branchId);
    return this.prisma.$transaction(async (tx) => {
      // two copies of one send at the same moment: the second waits here, then finds the first
      await lockMobileClientUuid(tx, 'meat-count', dto.companyId, dto.clientUuid);
      const first = await this.answered(tx, dto);
      if (first) return first;
      const dates = await this.txnDate.checkDocDate(tx, { ...scope, accYear, docDate, field: 'docDate', userId, kind: 'MOBILE', noTill: true, mode: 'NEW', storedDate: null });
      const late = dates.filter((r) => !r.warning);
      if (late.length) throwTxnDate(late);

      const { counted, deadBirds } = await this.entries(tx, dto, { ...scope, docDate });
      const all = [...counted, ...deadBirds];
      // every item of the save, sorted, before any stock figure is read or any number is taken
      await lockItems(tx, scope.companyId, scope.branchId, all.map((e) => e.item.itemId));
      const lots = await this.requireLots(tx, scope, godown, all);
      await this.requireNoLaterCount(tx, scope, godown, all, lots, countedAt);

      const header = { accYear, ...scope, deviceId: device.devId, docDate, post: true };
      if (deadBirds.length) {
        const reasonId = await this.deadReason(tx, scope.companyId);
        for (const [i, entry] of deadBirds.entries()) {
          const lot = lots.get(entry.item.itemId)!;
          const body = {
            header: { ...header, voucherType: 'DAMAGE', fromGodownId: godown.id, reasonId, remarks: `${entry.birds} dead, found at the meat count` },
            lines: [
              {
                lineNo: 1, itemId: entry.item.itemId, uomId: lot.baseUomId, baseUomId: lot.baseUomId, toBaseFactor: 1,
                qty: entry.kg.toNumber(), baseQty: entry.kg.toNumber(), godownId: godown.id, lotId: lot.lotId, bucket: 'SALEABLE',
              },
            ],
          };
          await this.withoutFigures(entry, godown.name, () =>
            this.adjustments.save(body as unknown as SaveStockAdjustmentDto, {
              tx,
              newSvhId: dead[i].clientUuid,
              docTime: countedAt,
              birds: new Map([[1, entry.birds]]),
            }),
          );
        }
      }
      if (counted.length) {
        const body = {
          header: { ...header, toGodownId: godown.id },
          // the shelf, as the desktop sends it: customers' billed goods still here are taken off by the save itself
          lines: counted.map((e, i) => ({ lineNo: i + 1, itemId: e.item.itemId, godownId: godown.id, lotId: lots.get(e.item.itemId)!.lotId, bucket: 'SALEABLE', shelfQty: e.kg.toNumber() })),
        };
        await this.withoutFigures(null, godown.name, () =>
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
    scope: { companyId: string; branchId: string; docDate: string },
  ): Promise<{ counted: Entry[]; deadBirds: Entry[] }> {
    const sent = [
      ...dto.lines.map((l, i) => ({ ...l, field: `lines.${i}`, dead: false })).filter(isCounted),
      ...(dto.dead ?? []).map((d, i) => ({ ...d, weighed: false, field: `dead.${i}`, dead: true })),
    ];
    const ids = sent.map((s) => s.itemId);
    const items = new Map((await this.meat.items(scope.companyId, ids, tx)).map((i) => [i.itemId, i]));
    const perCounts = await this.meat.perCounts({ ...scope, onDate: scope.docDate }, [...items.values()].filter((i) => i.kind === 'BIRD').map((i) => i.itemId), tx);
    const errors: MeatCountError[] = [];
    const outside: MeatCountError[] = [];
    const out = { counted: [] as Entry[], deadBirds: [] as Entry[] };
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
        errors.push({
          field: `${s.field}.kg`,
          code: MEAT_COUNT_CODES.KG_REQUIRED,
          message: `${item.itemName} has no bird receipt yet, so the kg is not known. Weigh the birds and type the kg.`,
          params: { item: item.itemName },
        });
        continue;
      }
      if (s.weighed === true && birds !== null && !kg.isZero()) {
        const aBird = birds > 0 ? kg.dividedBy(birds) : kg;
        const { minKg: min, maxKg: max } = item;
        if ((min !== null && aBird.lessThan(min)) || (max !== null && aBird.greaterThan(max))) {
          const limits = min !== null && max !== null ? `${min.toFixed(3)} to ${max.toFixed(3)}` : min !== null ? `${min.toFixed(3)} or more` : `${max!.toFixed(3)} or less`;
          outside.push({
            field: `${s.field}.kg`,
            code: MEAT_COUNT_CODES.KG_OUTSIDE,
            message: `${item.itemName}: ${aBird.toFixed(3)} kg a bird. The item allows ${limits}.`,
            params: { item: item.itemName, kg: aBird.toFixed(3), limits },
          });
        }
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

  /**
   * Every entry a later count of the same item and godown covers, at once: the owner's rule is to refuse those only, so the
   * rest can be sent again without them. Nothing is written yet, the ids stay free.
   */
  private async requireNoLaterCount(
    tx: Tx,
    scope: { companyId: string; branchId: string },
    godown: { id: string; name: string },
    entries: readonly Entry[],
    lots: ReadonlyMap<string, { lotId: string }>,
    at: Date,
  ): Promise<void> {
    const lotOf = (e: Entry) => lots.get(e.item.itemId)!.lotId;
    const later = await laterCountsOf(tx, { ...scope, godownId: godown.id, lotIds: [...new Set(entries.map(lotOf))], at });
    const covered = entries.flatMap((e): CountedLater[] => {
      const by = later.get(lotOf(e));
      if (!by) return [];
      const [list, index] = e.field.split('.');
      const { itemId, itemName } = e.item;
      const laterCountedAt = istIso(by.at);
      return [
        {
          field: e.field,
          code: MEAT_COUNT_CODES.COUNTED_LATER,
          message: `${itemName} in ${godown.name} was counted again later (${by.refno}). Take it out and save the rest.`,
          params: { item: itemName, godown: godown.name, refno: by.refno, time: laterCountedAt.slice(11, 16) },
          itemId, itemName, godownId: godown.id, godownName: godown.name,
          kind: list === 'dead' ? 'DEAD' : 'COUNT',
          index: Number(index),
          laterRefno: by.refno,
          laterCountedAt,
        },
      ];
    });
    if (covered.length) throwConflict<CountedLater>('Counted again since', covered);
  }

  /**
   * The engine words its refusals with the stock ("this godown holds 933.832"), and a counter must not read it. Its code goes
   * out, its own words only into the log. dead = the dead birds being written: more of them than the stock has its own code.
   */
  private async withoutFigures<T>(dead: Entry | null, godown: string, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (e) {
      const refused = refusalOf(e);
      if (!refused) throw e;
      this.logger.warn(`Meat count refused: ${JSON.stringify(refused.errors.map((x) => [x.code, x.message]))}`);
      if (dead && refused.errors.some((x) => x.code === StockErrorCode.INSUFFICIENT_STOCK || x.code === StockErrorCode.NEGATIVE_BLOCKED)) {
        const item = dead.item.itemName;
        throwUnprocessable<MeatCountError>('This count cannot be saved', [
          { field: dead.field, code: MEAT_COUNT_CODES.DEAD_ABOVE_STOCK, message: `${item}: more dead birds than ${godown} has in stock.`, params: { item, godown } },
        ]);
      }
      const message = 'The stock could not be changed for this count.';
      throw new HttpException(
        { success: false, message, errors: refused.errors.map((x) => ({ field: dead?.field ?? 'lines', code: x.code, message })) },
        refused.status,
      );
    }
  }

  /** The one saleable lot of each item in the godown: none = it never came in there, several = the desktop's work. */
  private async requireLots(
    tx: Tx,
    scope: { companyId: string; branchId: string },
    godown: { id: string; name: string },
    entries: readonly Entry[],
  ): Promise<Map<string, { lotId: string; baseUomId: string }>> {
    const held = await this.lots(tx, { ...scope, itemIds: entries.map((e) => e.item.itemId), godownIds: [godown.id] });
    const out = new Map<string, { lotId: string; baseUomId: string }>();
    const errors: MeatCountError[] = [];
    for (const { field, item } of entries) {
      const lots = held.filter((h) => h.itemId === item.itemId);
      if (lots.length === 1) {
        out.set(item.itemId, lots[0]);
        continue;
      }
      const params = { item: item.itemName, godown: godown.name };
      errors.push(
        lots.length
          ? { field, code: MEAT_COUNT_CODES.MANY_LOTS, message: `${item.itemName} has more than one batch in ${godown.name}. Count it on the desktop, in Physical Stock.`, params }
          : { field, code: MEAT_COUNT_CODES.NO_STOCK, message: `${item.itemName} was never received in ${godown.name}. Save its receipt or cleaning first.`, params },
      );
    }
    if (errors.length) throwUnprocessable<MeatCountError>('This count cannot be saved', errors);
    return out;
  }

  private lots(
    client: Tx | PrismaService,
    q: { companyId: string; branchId: string; itemIds: string[]; godownIds: string[] },
  ): Promise<Array<{ itemId: string; godownId: string; lotId: string; baseUomId: string }>> {
    return client.$queryRaw`
      SELECT sbl_item_id AS "itemId", sbl_godown_id AS "godownId", sbl_lot_id AS "lotId", sbl_base_uom_id AS "baseUomId"
        FROM stock.stock_balance
       WHERE sbl_company_id = ${q.companyId}::uuid AND sbl_branch_id = ${q.branchId}::uuid AND sbl_bucket = 'SALEABLE'
         AND sbl_item_id = ANY(${[...new Set(q.itemIds)]}::uuid[]) AND sbl_godown_id = ANY(${q.godownIds}::uuid[]) AND NOT sbl_is_deleted`;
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

  private async requireGodown(godownId: string, branchId: string): Promise<{ id: string; name: string }> {
    const [row] = await this.prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT gdl_id AS "id", gdl_name AS "name" FROM inventory.godown_locations
       WHERE gdl_id = ${godownId}::uuid AND gdl_branch_id = ${branchId}::uuid AND gdl_is_active AND NOT gdl_is_deleted`;
    if (!row) {
      throwUnprocessable<ModuleErrorDetail>('Godown not found', [
        { field: 'godownId', code: MobileErrorCode.GODOWN_INVALID, message: `Godown ${godownId} is not an active godown of this branch.` },
      ]);
    }
    return row;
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

/** A refusal of the stock engine, thrown by the server or raised in the database; null = no refusal but a failure. */
function refusalOf(e: unknown): { status: number; errors: Array<{ code: string; message: string }> } | null {
  if (e instanceof HttpException) {
    const { errors } = e.getResponse() as { errors?: Array<{ code: string; message: string }> };
    return { status: e.getStatus(), errors: errors?.length ? errors : [{ code: STOCK_DB_ERROR_CODES['23514'], message: e.message }] };
  }
  const { code, message } = (e as { meta?: { code?: string; message?: string } } | null)?.meta ?? {};
  const status = code ? STOCK_ENGINE_SQLSTATE_STATUS[code] : undefined;
  if (!code || !status) return null;
  const negative = code === '23514' && (message ?? '').toLowerCase().includes(NEGATIVE_STOCK_MESSAGE_FRAGMENT);
  return { status: negative ? 409 : status, errors: [{ code: negative ? StockErrorCode.NEGATIVE_BLOCKED : STOCK_DB_ERROR_CODES[code], message: message ?? '' }] };
}
