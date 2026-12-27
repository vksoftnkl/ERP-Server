import { Injectable, Logger } from '@nestjs/common';
import { businessTodayFor } from '../../txn-date/business-day';
import { throwTxnDate } from '../../txn-date/txn-date.errors';
import { TxnDateService } from '../../txn-date/txn-date.service';
import type { TxnDateMode, TxnDateRefusal } from '../../txn-date/txn-date.types';
import { Prisma } from '@prisma/client';
import { VoucherPostingService } from 'src/common/posting/voucher-posting.service';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { appendTxnStatusLog, TxnStatusEvent, TxnStatusSrcModule } from 'src/common/txn-status-log/txn-status-log.helper';
import {
  DEFAULT_ACTOR,
  isUniqueConstraintError,
  throwBadRequest,
  throwConflict,
  throwNotFound,
  throwUnprocessable,
} from 'src/common/utils/module-shared.utils';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AuditLogService } from 'src/modules/audit-log/audit-log.service';
import { StockCogsModeService } from '../posting/stock-cogs-mode.service';
import { StockPostingService } from '../posting/stock-posting.service';
import { StockVoucherSource } from '../posting/stock-voucher.source';
import { nextStockVoucherSlno, resolveDeviceCode } from '../stock-voucher/stock-voucher-numbering.helper';
import type { StockVoucherTypeRules } from '../stock-voucher/types/stock-voucher.types';
import type { CancelStockConversionDto, GetStockConversionQueryDto, PostStockConversionDto, SaveStockConversionDto } from './dto/save-stock-conversion.dto';
import {
  REPACK_IN_RULES,
  REPACK_OUT_RULES,
  SCV_AUDIT,
  SCV_DOC_TYPE,
  SCV_REFNO_PREFIX,
  SCV_SRC_MODULE,
  SCV_STATUS_DOC_TYPE,
  SCV_VOUCHER_TYPE_CODE,
  ScvErrorCode,
  SHOP_OUTWARD_LINE,
} from './stock-conversion.constants';
import { IS_OUTWARD, StockConversionGateway } from './stock-conversion.gateway';
import { presentWork, type ScvDocument } from './stock-conversion.present';
import { StockConversionPrices, type ScvPriceNote } from './stock-conversion.prices';
import { conversionLegs, D, sum, ZERO, type Dec } from './stock-conversion.rules';
import { StockConversionStore, type ScvChildren, type ScvHeaderRow } from './stock-conversion.store';
import {
  StockConversionWorker,
  renameProblems,
  renumberLines,
  sentNumbers,
  type LineNumbers,
  type NormalDoc,
  type ScvProblem,
  type Work,
} from './stock-conversion.worker';

type Tx = Prisma.TransactionClient;
const TX_OPTS = { timeout: 120_000, maxWait: 15_000 } as const;

/** Txn date rule (menu 43, 15-12): the field every date refusal of a stock conversion names. */
export const SCV_DATE_FIELD = 'header.docDate';

/**
 * What /save, /post and /cancel answer: the document, and the Q4 price notes — the cancel's
 * PUR_PRICE_RESTORED / _KEPT_ON_CANCEL, the post's PUR_PRICE_KEPT_NEWER (V4 c, fix batch 2).
 */
export interface ScvResult {
  document: ScvDocument;
  notes: ScvPriceNote[];
}

/** What a caller inside the server may ask of a save. Never read from a request body. */
export interface ScvSaveOptions {
  /**
   * The shop app's save (owner, 25-12): kept on the phone without Wi-Fi, it posts with its own date up to
   * system.mobile_doc_max_days back, without the Change date right and past a closed till day (it takes no money).
   */
  phone?: boolean;
  /**
   * When it was cleaned, worked out by the server from the phone's entryAt / sentAt: the entry's own time and that of its
   * stock movements, so a meat count taken in between compares rightly. The posting stamps stay now. Absent = now.
   */
  docTime?: Date;
}

/** One new entry of saveTogether. `test` = a paper of a test average; `inward` = the test's Shop inward, by the id it was given. */
export interface ScvPaper {
  dto: SaveStockConversionDto & { header: { newScvId: string } };
  mark: ScvMark;
}
interface ScvMark {
  test: true;
  inward?: { scvId: string; accYear: string };
}

/** One row of a shadow voucher. */
interface ShadowRow {
  lineNo: number;
  splitNo: number;
  itemId: string;
  uomId: string;
  godownId: string;
  lotId: string | null;
  bucket: string;
  qty: Dec;
  costRate: Dec;
  batchNo?: string | null;
  mfgDate?: string | null;
  expiryDate?: string | null;
  mrp?: Dec | null;
  salePrice?: Dec | null;
  serialNo?: string | null;
  supplierId?: string | null;
}

/**
 * Kit phase 1 B1 — Stock Conversion, menu 43 (plan §10 / §11). The routes' rights are the
 * controller's; this is the document: number per device, the worked figures (StockConversionWorker),
 * the post through StockPostingService (REPACK_OUT, then REPACK_IN, `ledgerSource` STOCK /
 * STOCK_CONVERSION), the SCV accounts voucher (PERPETUAL only), Q4 prices, the cancel's reversal,
 * the status steps (INVENTORY / STOCK_CONVERSION) and a revision per save / post / cancel.
 *
 * Txn date rule (owner decision 15-12; plan txn-date-rule rev 2.1 §5.8 row 12, kind OTHER; the P2-2 pattern): /save
 * (a draft re-save too: there is no amend, a posted entry is never edited) and /post (the stored draft date) judge the
 * doc date NEW before anything is written — not outside an OPEN year, not after the business day, not in locked books,
 * not before today without the Change date tick, not more than usr_back_date_days back — one 422 with every refusal
 * (field header.docDate); /validate lists them in problems[] (stage SAVE, status 422); /cancel of a POSTED entry is
 * judged CANCEL on its stored day (year not OPEN → VCH_YEAR_CLOSED, books locked → TXN_DATE_BOOKS_LOCKED rule CHANGE);
 * a DRAFT cancel takes no date check (it moved no stock). The worker's April–March SCV_DATE_OUTSIDE_YEAR is retired
 * (the guard's TXN_DATE_OUTSIDE_YEAR judges the fiscal_years row).
 * The shop app's save (ScvSaveOptions.phone) is judged kind MOBILE without the till rule instead.
 */
@Injectable()
export class StockConversionService {
  private readonly logger = new Logger(StockConversionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly worker: StockConversionWorker,
    private readonly gateway: StockConversionGateway,
    private readonly store: StockConversionStore,
    private readonly stockPosting: StockPostingService,
    private readonly voucherPosting: VoucherPostingService,
    private readonly cogs: StockCogsModeService,
    private readonly prices: StockConversionPrices,
    private readonly audit: AuditLogService,
    /** Txn date rule (menu 43, 15-12) — the one date judge. */
    private readonly txnDate: TxnDateService,
  ) {}

  private actor(): string {
    return this.requestContext.getUserId() ?? DEFAULT_ACTOR;
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  /validate
  // ═══════════════════════════════════════════════════════════════════════

  async validate(dto: SaveStockConversionDto): Promise<ScvDocument> {
    const doc = normalize(dto);
    const extra: ScvProblem[] = [];
    let stored: ScvHeaderRow | null = null;
    if (doc.scvId) {
      stored = await this.store.header(this.prisma, doc.scvId, doc.accYear);
      const refusal = stored ? this.headerRefusal(stored, doc) : notFound(doc.scvId);
      if (refusal) extra.push(refusal);
      if (stored) {
        doc.slno = stored.slno;
        doc.deviceCode = stored.deviceCode;
      }
    }
    // txn date rule: the body's date judged as /save would judge it (NEW), listed first after the header's own refusal
    const dates = (
      await this.dateRefusals(this.prisma, {
        companyId: stored?.companyId ?? doc.companyId,
        branchId: stored?.branchId ?? doc.branchId,
        accYear: doc.accYear,
        docDate: doc.docDate,
        mode: 'NEW',
      })
    ).map(dateProblem);
    const work = await this.build(this.prisma, doc);
    work.problems.unshift(...extra, ...dates);
    return presentWork(work, stored && !extra.length ? this.store.storedHeader(stored) : null, { problems: true });
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  /save (+ post: true)
  // ═══════════════════════════════════════════════════════════════════════

  async save(dto: SaveStockConversionDto, options: ScvSaveOptions = {}): Promise<ScvResult> {
    const phone = options.phone === true;
    const actor = this.actor();
    let doc = normalize(dto);
    const newId = dto.header.scvId ? null : (dto.header.newScvId ?? null);
    let notes: ScvPriceNote[] = [];
    const made = newId ? await this.alreadyMade(newId, doc) : null;
    if (made) return made;
    const work = async (tx: Tx) => {
      const saved = await this.saveIn(tx, doc, actor, newId, phone, options.docTime);
      if (dto.header.post === true) {
        // SF2: the post's refusals inside this /save name the rows by the positions as sent (the
        // screen still shows a Qty-0 row then); /post names the stored 1..n numbers
        notes = await this.postIn(
          tx,
          saved.scvId,
          saved.accYear,
          actor,
          { confirmAboveLoss: dto.header.confirmAboveLoss === true, confirmBelowCost: dto.header.confirmBelowCost === true, confirmKgPerCount: dto.header.confirmKgPerCount === true },
          saved.sent,
          phone,
          options.docTime,
        );
      }
      return saved;
    };
    let id: { scvId: string; accYear: string };
    try {
      id = await this.run(work);
    } catch (error) {
      // the same save twice at the same moment: the other one posted while this one waited for its number, so this one
      // met its id, or stock it had already used; whatever the refusal, the posted entry is the answer
      const other = newId ? await this.alreadyMade(newId, doc) : null;
      if (other) return other;
      if (!newId || !isUniqueConstraintError(error)) throw error;
      const drafted = await this.store.header(this.prisma, newId, doc.accYear);
      if (drafted?.status !== 'DRAFT') throw error;
      // the other one saved a draft: this save updates it, from a fresh copy of what was sent
      doc = { ...normalize(dto), scvId: newId };
      id = await this.run(work);
    }
    return { document: await this.read(id.scvId, id.accYear), notes };
  }

  /**
   * New entries saved AND posted in one transaction, in this order: all of them or none (a test average: its Shop inward, then
   * its cleaning). An id that is already an entry is refused; the caller has looked for its resend before, and looks again when
   * this throws, as `save` does: two copies of one send meet at the number, or at the id.
   */
  async saveTogether(papers: readonly ScvPaper[], options: Required<ScvSaveOptions>): Promise<void> {
    const actor = this.actor();
    await this.run(async (tx) => {
      for (const { dto, mark } of papers) {
        const { header } = dto;
        const used = await this.store.header(tx, header.newScvId, header.accYear);
        if (used) refuse([notDraft(used)], {});
        const saved = await this.saveIn(tx, normalize(dto), actor, header.newScvId, options.phone, options.docTime, mark);
        const confirm = { confirmAboveLoss: header.confirmAboveLoss === true, confirmBelowCost: header.confirmBelowCost === true, confirmKgPerCount: header.confirmKgPerCount === true };
        await this.postIn(tx, saved.scvId, saved.accYear, actor, confirm, saved.sent, options.phone, options.docTime);
      }
      return null;
    });
  }

  /** The entry posted under this id at this company and branch, as its save answered it; null = none posted. */
  async postedMake(scvId: string, companyId: string, branchId: string): Promise<ScvDocument | null> {
    const accYear = await this.store.postedMakeYear(this.prisma, scvId, companyId, branchId);
    return accYear ? this.read(scvId, accYear) : null;
  }

  /** A save under this new id would change a draft already made with it: the controller asks for Edit, not Create. */
  async changesDraft(newId: string, accYear: string): Promise<boolean> {
    return (await this.store.header(this.prisma, newId, accYear))?.status === 'DRAFT';
  }

  /**
   * One request key per save (erp-db-design S6): the client mints a new entry's id. Already POSTED = the answer was lost
   * on the way, so it is given again and nothing is written. Still a DRAFT (or cancelled) = this save is an update of it.
   */
  private async alreadyMade(newId: string, doc: NormalDoc): Promise<ScvResult | null> {
    const h = await this.store.header(this.prisma, newId, doc.accYear);
    if (!h) return null;
    if (h.status === 'POSTED' && sameScope(h, doc.companyId, doc.branchId) && h.mode === doc.mode) {
      return { document: await this.read(newId, doc.accYear), notes: [] };
    }
    doc.scvId = newId;
    return null;
  }

  /** Returns the entry and `sent`: its stored line numbers → the positions the request sent (SF2). */
  private async saveIn(tx: Tx, doc: NormalDoc, actor: string, newId: string | null = null, phone = false, docTime?: Date, mark?: ScvMark): Promise<{ scvId: string; accYear: string; sent: LineNumbers }> {
    doc.docTime = docTime;
    let stored: ScvHeaderRow | null = null;
    if (doc.scvId) {
      stored = await this.store.header(tx, doc.scvId, doc.accYear, true);
      const refusal = stored ? this.headerRefusal(stored, doc) : notFound(doc.scvId);
      if (refusal) refuse([refusal], {});
      doc.slno = stored!.slno;
      doc.deviceCode = stored!.deviceCode;
      doc.deviceId = stored!.deviceId;
    } else {
      doc.deviceCode = await resolveDeviceCode(tx, doc.deviceId);
    }
    // txn date rule: every save (a draft re-save too, plan §5.9 case 1) judges the date NEW, under the row lock, before
    // the number is taken or anything is written; one 422 with every date refusal
    await this.assertDate(tx, {
      companyId: stored?.companyId ?? doc.companyId,
      branchId: stored?.branchId ?? doc.branchId,
      accYear: doc.accYear,
      docDate: doc.docDate,
      mode: 'NEW',
      userId: actor,
      phone,
    });
    const before = stored ? await this.document(tx, stored.scvId, stored.accYear) : null;
    for (const input of doc.inputs) {
      if (input.count === undefined) input.count = before?.inputs.find((r) => r.inputItemId === input.inputItemId)?.count ?? null;
    }
    // the number at the FIRST save, per device, under an advisory lock (offline-safe, §16.1)
    let refno = stored?.refno ?? null;
    if (!stored) {
      const n = await this.allocateNumber(tx, doc);
      doc.slno = n.slno;
      refno = n.refno;
    }
    const work = await this.build(tx, doc);
    refuse(work.problems.filter((p) => p.stage === 'SAVE'), {});
    // SF2: the kept lines stored 1..n (a Qty-0 line left a gap; the refusal above kept the positions sent)
    const sent = sentNumbers(renumberLines(work));
    // a blank batch on a made line is the entry's own number (decision 17)
    if (doc.mode === 'MAKE') {
      for (const line of work.lines) line.batchNo = line.batchNo ?? defaultBatch(doc);
    }
    const now = new Date();
    const totals = this.store.totals(work);
    let scvId: string;
    if (stored) {
      scvId = stored.scvId;
      await tx.stockConversion.update({
        where: { scvId_scvAccYear: { scvId, scvAccYear: doc.accYear } },
        data: {
          scvDocDate: new Date(`${doc.docDate}T00:00:00Z`),
          ...(docTime ? { scvDocDatetime: docTime } : {}),
          scvToGodownId: doc.toGodownId,
          scvFromGodownId: doc.fromGodownId,
          scvPackedByEmpId: doc.packedByEmpId,
          scvRemarks: doc.remarks,
          ...totals,
          scvVersionNo: { increment: 1 },
          scvModifiedOn: now,
          scvModifiedBy: actor,
        },
      });
    } else {
      const created = await tx.stockConversion.create({
        data: {
          ...(newId ? { scvId: newId } : {}),
          scvAccYear: doc.accYear,
          scvCompanyId: doc.companyId,
          scvBranchId: doc.branchId,
          scvDeviceId: doc.deviceId,
          scvSessionId: null,
          scvMode: doc.mode,
          scvSlno: doc.slno as bigint,
          scvRefno: refno as string,
          scvDocDate: new Date(`${doc.docDate}T00:00:00Z`),
          scvDocDatetime: docTime ?? now,
          scvToGodownId: doc.toGodownId,
          scvFromGodownId: doc.fromGodownId,
          scvPackedByEmpId: doc.packedByEmpId,
          scvRemarks: doc.remarks,
          scvStatus: 'DRAFT',
          ...(mark ? { scvIsTest: true } : {}),
          ...(mark?.inward
            ? { scvLinkSrcModule: SCV_SRC_MODULE, scvLinkSrcDocType: SCV_DOC_TYPE, scvLinkSrcDocId: mark.inward.scvId, scvLinkSrcAccYear: mark.inward.accYear }
            : {}),
          ...totals,
          scvCreatedOn: now,
          scvCreatedBy: actor,
        },
        select: { scvId: true },
      });
      scvId = created.scvId;
    }
    await this.store.writeChildren(tx, work, { scvId, accYear: doc.accYear, companyId: doc.companyId, branchId: doc.branchId }, actor);
    if (!stored) {
      await this.step(tx, { doc, scvId, refno: refno as string, event: TxnStatusEvent.CREATED, from: null, to: 'DRAFT', actor });
    }
    await this.revision(tx, { scvId, accYear: doc.accYear, refno: refno as string, before, actor, branchId: doc.branchId, deviceId: doc.deviceId, notes: stored ? 'Saved' : 'Created' });
    return { scvId, accYear: doc.accYear, sent };
  }

  private async allocateNumber(tx: Tx, doc: NormalDoc): Promise<{ slno: bigint; refno: string }> {
    const key = [doc.companyId, doc.branchId, doc.accYear, doc.deviceId].join('|');
    await tx.$queryRaw`SELECT count(pg_advisory_xact_lock(hashtext('stock_conversion_no'), hashtext(${key})))::int AS locked`;
    const [r] = await tx.$queryRaw<{ n: bigint }[]>`
      SELECT COALESCE(MAX(scv_slno), 0) + 1 AS n FROM stock.stock_conversion
       WHERE scv_company_id = ${doc.companyId}::uuid AND scv_branch_id = ${doc.branchId}::uuid
         AND scv_acc_year = ${doc.accYear}::bpchar AND scv_device_id = ${doc.deviceId}::uuid`;
    const slno = BigInt(r.n);
    return { slno, refno: [SCV_REFNO_PREFIX, doc.accYear, doc.deviceCode, slno.toString().padStart(5, '0')].join('/') };
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  /get
  // ═══════════════════════════════════════════════════════════════════════

  async get(q: GetStockConversionQueryDto): Promise<ScvDocument> {
    const h = await this.store.header(this.prisma, q.scvId, q.accYear);
    if (!h || !sameScope(h, q.companyId, q.branchId)) {
      refuse([notFound(q.scvId)], {});
    }
    return this.document(this.prisma, q.scvId, q.accYear);
  }

  private async read(scvId: string, accYear: string): Promise<ScvDocument> {
    return this.document(this.prisma, scvId, accYear);
  }

  /** The document as /get answers it: a draft re-worked (a preview), a posted one as it posted. */
  async document(client: Tx | PrismaService, scvId: string, accYear: string): Promise<ScvDocument> {
    const h = (await this.store.header(client, scvId, accYear))!;
    const c = await this.store.children(client, scvId, accYear);
    if (h.status === 'DRAFT') {
      const work = await this.build(client, this.store.toNormal(h, c));
      return presentWork(work, this.store.storedHeader(h));
    }
    return presentWork(await this.store.postedWork(client, h, c), this.store.storedHeader(h));
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  /post
  // ═══════════════════════════════════════════════════════════════════════

  async post(dto: PostStockConversionDto): Promise<ScvResult> {
    const actor = this.actor();
    let notes: ScvPriceNote[] = [];
    await this.run(async (tx) => {
      const h = await this.store.header(tx, dto.scvId, dto.accYear, true);
      if (!h || !sameScope(h, dto.companyId, dto.branchId)) refuse([notFound(dto.scvId)], {});
      notes = await this.postIn(tx, dto.scvId, dto.accYear, actor, {
        confirmAboveLoss: dto.confirmAboveLoss === true,
        confirmBelowCost: dto.confirmBelowCost === true,
        confirmKgPerCount: dto.confirmKgPerCount === true,
      });
      return { scvId: dto.scvId, accYear: dto.accYear };
    });
    return { document: await this.read(dto.scvId, dto.accYear), notes };
  }

  /**
   * Plan §11.1 / §11.3, in the caller's transaction, the header already locked. Returns the Q4
   * notes (V4 c): PUR_PRICE_KEPT_NEWER for a typed price another writer's new line beat.
   * `sent` (a /save with post: true, SF2): its refusals name the lines by the positions the /save
   * sent, not the stored 1..n numbers the post works from.
   */
  private async postIn(
    tx: Tx,
    scvId: string,
    accYear: string,
    actor: string,
    confirm: { confirmAboveLoss: boolean; confirmBelowCost: boolean; confirmKgPerCount: boolean },
    sent?: LineNumbers,
    phone = false,
    docTime?: Date,
  ): Promise<ScvPriceNote[]> {
    const named = (problems: ScvProblem[]) => (sent ? renameProblems(problems, sent) : problems);
    const h = (await this.store.header(tx, scvId, accYear, true))!;
    if (h.status !== 'DRAFT') refuse([notDraft(h)], {});
    // txn date rule: the draft's STORED date judged NEW at the post too (saved on another day, or before the rule)
    await this.assertDate(tx, { companyId: h.companyId, branchId: h.branchId, accYear: h.accYear, docDate: h.docDate, mode: 'NEW', userId: actor, phone });
    const before = await this.document(tx, scvId, accYear);
    const c = await this.store.children(tx, scvId, accYear);
    const doc: NormalDoc = { ...this.store.toNormal(h, c, confirm), docTime };
    const postedOn = new Date();
    const work = await this.build(tx, doc);
    // NIT 8: a refusal at the post is "cannot be posted", whatever stage its problems carry
    refuse(named(work.problems), { ...confirm, at: 'POST' });
    const label = { srcModule: SCV_SRC_MODULE as 'STOCK', srcDocType: SCV_DOC_TYPE, srcRefno: h.refno };
    const make = h.mode === 'MAKE';

    // 1 · REPACK_OUT: a Make's uses (one line per use, one split per lot it takes); a Break's lines.
    const outRows: ShadowRow[] = make
      ? work.lines.flatMap((l) =>
          l.uses.flatMap((u) => {
            const input = work.inputs.find((r) => r.inputItemId === u.inputItemId)!;
            const splits = u.splits.length ? u.splits : [{ lotId: '', batchNo: null, expiryDate: null, qty: u.used, rateWot: ZERO }];
            return splits.map((s, j) => ({
              lineNo: u.index + 1,
              splitNo: j + 1,
              itemId: u.inputItemId,
              uomId: input.fact?.baseUomId as string,
              godownId: input.godownId,
              lotId: s.lotId || null,
              bucket: 'SALEABLE',
              qty: s.qty,
              costRate: ZERO,
              batchNo: s.batchNo,
              expiryDate: s.expiryDate,
            }));
          }),
        )
      : work.lines.map((l, k) => ({
          lineNo: k + 1,
          splitNo: 1,
          itemId: l.itemId,
          uomId: l.fact?.baseUomId as string,
          godownId: doc.fromGodownId as string,
          lotId: l.lotId,
          bucket: 'SALEABLE',
          qty: l.qty,
          costRate: ZERO,
          batchNo: l.lot?.batchNo ?? null,
          expiryDate: l.lot?.expiryDate ?? null,
          mrp: l.lot?.mrp ?? null,
          salePrice: l.lot?.salePrice ?? null,
        }));
    const outSvhId = await this.shadow(tx, REPACK_OUT_RULES, h, 'OUT', outRows, actor, postedOn, label, docTime);
    const out = await this.gateway.ledgerSplits(tx, outSvhId, accYear);
    if (make) this.worker.recostMake(work, out);
    else this.worker.recostBreak(work, out);
    // the actual lots and cost may differ from the preview: their checks again (the cost-stage ones,
    // SCV_SCRAP_ABOVE_INPUT included, are judged anew by the recost; the rest already passed above)
    refuse(named(work.problems), { ...confirm, at: 'POST' });

    // 2 · REPACK_IN: the made lines (a Make) or what comes back (a Break), then the scrap.
    const batchOf = (lineNo: number) => work.lines.find((l) => l.lineNo === lineNo)?.batchNo ?? defaultBatch(doc);
    const inRows: ShadowRow[] = make
      ? work.lines.map((l, k) => ({
          lineNo: k + 1,
          splitNo: 1,
          itemId: l.itemId,
          uomId: l.fact?.baseUomId as string,
          godownId: doc.toGodownId,
          lotId: null,
          bucket: 'SALEABLE',
          qty: l.qty,
          costRate: l.costRate,
          batchNo: batchOf(l.lineNo),
          mfgDate: doc.docDate,
          expiryDate: l.expiry,
          mrp: l.newMrp ?? l.mrp,
        }))
      : work.backs.map((b, k) => ({
          lineNo: k + 1,
          splitNo: 1,
          itemId: b.inputItemId,
          uomId: b.fact?.baseUomId as string,
          godownId: b.godownId,
          lotId: b.lotId,
          bucket: b.bucket,
          qty: b.back,
          costRate: b.rateWot,
          batchNo: b.lot?.batchNo ?? null,
          mfgDate: b.lot?.mfgDate ?? null,
          expiryDate: b.lot?.expiryDate ?? null,
          mrp: b.lot?.mrp ?? null,
          salePrice: b.lot?.salePrice ?? null,
          serialNo: b.lot?.serialNo ?? null,
          supplierId: b.lot?.supplierId ?? null,
        }));
    const firstScrap = inRows.length;
    work.scrap.forEach((s, k) =>
      inRows.push({
        lineNo: firstScrap + k + 1,
        splitNo: 1,
        itemId: s.itemId,
        uomId: s.fact?.baseUomId as string,
        godownId: s.godownId,
        lotId: null,
        bucket: 'SALEABLE',
        qty: s.qty,
        costRate: s.rate,
      }),
    );
    const live = inRows.filter((r) => r.qty.greaterThan(0));
    const inSvhId = live.length ? await this.shadow(tx, REPACK_IN_RULES, h, 'IN', live, actor, postedOn, label, docTime) : null;
    const inLots = inSvhId ? await this.gateway.voucherLineLots(tx, inSvhId, accYear) : new Map<number, string | null>();
    const inLedger = inSvhId ? await this.gateway.ledgerSplits(tx, inSvhId, accYear) : [];

    // 3 · the ledger proves the figures (to the paisa): IN − OUT = packing − written off
    const outTotal = sum(out.map((r) => r.valueWot));
    const inTotal = sum(inLedger.map((r) => r.valueWot));
    const expected = work.packingValue.minus(work.writtenOff);
    if (!inTotal.minus(outTotal).equals(expected)) {
      throw new Error(
        `Stock conversion ${h.refno}: REPACK_IN ${inTotal.toFixed(2)} − REPACK_OUT ${outTotal.toFixed(2)} = ${inTotal.minus(outTotal).toFixed(2)}, ` +
          `not packing ${work.packingValue.toFixed(2)} − written off ${work.writtenOff.toFixed(2)}`,
      );
    }
    if (make) {
      work.lines.forEach((l, k) => {
        const v = sum(inLedger.filter((r) => r.lineNo === k + 1).map((r) => r.valueWot));
        if (!v.equals(l.value)) throw new Error(`Stock conversion ${h.refno} line ${l.lineNo}: ledger ${v.toFixed(2)} ≠ value ${l.value.toFixed(2)}`);
      });
    }

    // 4 · Q4: a typed MRP / RET becomes the price (Make only); a line lost to another writer is a note
    // Txn date rule P0 §4.4 (D): a Q4 price starts on the shop's business day.
    const q4 = make
      ? await this.prices.apply(tx, work, {
          refno: h.refno,
          actor,
          today: await businessTodayFor(tx, { companyId: h.companyId, branchId: h.branchId }),
        })
      : { oldPrices: new Map(), notes: [] };
    const oldPrices = q4.oldPrices;

    // 5 · accounts: one SCV voucher, PERPETUAL only (N1 / N2)
    const voucherId = await this.accountsVoucher(tx, h, work, actor);

    // 6 · the rows as posted, the header, the trail
    const scrapLots = new Map<number, string | null>();
    work.scrap.forEach((s, k) => scrapLots.set(s.lineNo, inLots.get(firstScrap + k + 1) ?? null));
    const lineLots = new Map<number, string | null>();
    if (make) work.lines.forEach((l, k) => lineLots.set(l.lineNo, inLots.get(k + 1) ?? null));
    if (make) work.lines.forEach((l) => (l.batchNo = batchOf(l.lineNo)));
    await this.store.writeChildren(tx, work, { scvId, accYear, companyId: h.companyId, branchId: h.branchId }, actor, {
      lineLots,
      scrapLots,
      oldPrices,
      batchOf,
    });
    await tx.stockConversion.update({
      where: { scvId_scvAccYear: { scvId, scvAccYear: accYear } },
      data: {
        ...this.store.totals(work),
        scvStatus: 'POSTED',
        scvOutSvhId: outSvhId,
        scvInSvhId: inSvhId,
        scvAccVoucherId: voucherId,
        scvPostedOn: postedOn,
        scvPostedBy: actor,
        scvVersionNo: { increment: 1 },
        scvModifiedOn: postedOn,
        scvModifiedBy: actor,
      },
    });
    await this.step(tx, { doc, scvId, refno: h.refno, event: TxnStatusEvent.POSTED, from: 'DRAFT', to: 'POSTED', actor });
    await this.revision(tx, { scvId, accYear, refno: h.refno, before, actor, branchId: h.branchId, deviceId: h.deviceId, notes: work.breakScaled ? 'Posted (back values scaled down to the value broken)' : 'Posted' });
    this.logger.log(`${h.refno} posted: OUT ${outTotal.toFixed(2)}, IN ${inTotal.toFixed(2)}, packing ${work.packingValue.toFixed(2)}, written off ${work.writtenOff.toFixed(2)}`);
    return q4.notes;
  }

  /**
   * N1 / N2: ONE voucher of type SCV for the entry, PERPETUAL only (PERIODIC posts nothing): DR
   * INVENTORY / CR PACKING_CHARGES = packing; DR PACKING_LOSS / CR INVENTORY = written off; netted
   * per ledger. Its refno is the entry's; avh_voucher_no stays the company serial (no presetNo:
   * the per-device serial would collide on ux_avh_voucher_no). Null when nothing is written.
   */
  private async accountsVoucher(tx: Tx, h: ScvHeaderRow, work: Work, actor: string): Promise<string | null> {
    const make = h.mode === 'MAKE';
    const legs = conversionLegs(work.packingValue, work.writtenOff);
    if (!legs.length || (await this.cogs.cogsMode(h.companyId, h.branchId)) !== 'PERPETUAL') {
      return null;
    }
    const typeId = await this.gateway.voucherTypeId(tx, SCV_VOUCHER_TYPE_CODE);
    if (!typeId) throw new Error(`Voucher type ${SCV_VOUCHER_TYPE_CODE} is missing (migration 20261130100000).`);
    const amount = sum(legs.filter((l) => l.drCr === 'DR').map((l) => l.amount));
    const what = make
      ? `Stock Conversion ${h.refno}: packing ${work.packingValue.toFixed(2)}${work.writtenOff.greaterThan(0) ? `, written off ${work.writtenOff.toFixed(2)}` : ''}`
      : `Stock Conversion ${h.refno} (Break): written off ${work.writtenOff.toFixed(2)}`;
    const posted = await this.voucherPosting.postLegs(tx, {
      header: {
        companyId: h.companyId,
        branchId: h.branchId,
        accYear: h.accYear,
        voucherTypeId: typeId,
        voucherDate: h.docDate,
        srcModule: SCV_SRC_MODULE,
        srcDocType: SCV_DOC_TYPE,
        srcDocId: h.scvId,
        docLabel: 'Stock Conversion',
        docRefno: h.refno,
        docDate: h.docDate,
        docAmount: amount.toNumber(),
        partyId: null,
        userId: actor,
        deviceId: h.deviceId,
        remarks: what,
        presetRefno: h.refno.length <= 50 ? h.refno : undefined,
        createdBy: actor === DEFAULT_ACTOR ? 'SYSTEM' : actor,
      },
      legs: legs.map((l) => ({ role: l.role, roleTag: l.role, drCr: l.drCr, amount: l.amount.toNumber(), remarks: what, field: 'header' })),
    });
    return posted.voucherId;
  }

  /** Writes and posts one shadow voucher (REPACK_OUT / REPACK_IN), linked to the entry. */
  private async shadow(
    tx: Tx,
    rules: StockVoucherTypeRules,
    h: ScvHeaderRow,
    side: 'OUT' | 'IN',
    rows: ShadowRow[],
    actor: string,
    postedOn: Date,
    label: { srcModule: 'STOCK'; srcDocType: string; srcRefno: string },
    /** svh_doc_datetime, which the ledger rows take; absent = the posting's own moment. */
    docTime: Date = postedOn,
  ): Promise<string> {
    const slno = await nextStockVoucherSlno(tx, { companyId: h.companyId, branchId: h.branchId, accYear: h.accYear, voucherType: rules.voucherType, deviceId: h.deviceId });
    const total = sum(rows.map((r) => r.qty));
    const lines = new Set(rows.map((r) => r.lineNo)).size;
    const inward = rules.isInward;
    const [hdr] = await tx.$queryRaw<{ svh_id: string }[]>`
      INSERT INTO stock.stock_voucher (
        svh_company_id, svh_branch_id, svh_acc_year, svh_device_id, svh_session_id,
        svh_voucher_type, svh_slno, svh_refno, svh_doc_date, svh_doc_datetime,
        svh_from_godown_id, svh_to_godown_id,
        svh_link_src_module, svh_link_src_doc_type, svh_link_src_doc_id, svh_link_src_acc_year,
        svh_line_count, svh_total_qty, svh_status, svh_rate_source, svh_remarks, svh_created_on, svh_created_by)
      VALUES (${h.companyId}::uuid, ${h.branchId}::uuid, ${h.accYear}::bpchar, ${h.deviceId}::uuid, ${h.sessionId}::uuid,
        ${rules.voucherType}, ${slno}::bigint, ${`SCV-${side}/${h.refno}`}, ${h.docDate}::date, ${docTime},
        ${inward ? null : rows[0].godownId}::uuid, ${inward ? (h.mode === 'MAKE' ? h.toGodownId : rows[0].godownId) : null}::uuid,
        ${SCV_SRC_MODULE}, ${SCV_DOC_TYPE}, ${h.scvId}::uuid, ${h.accYear}::bpchar,
        ${lines}::int, ${total}::numeric, 'DRAFT', ${inward ? 'MANUAL' : 'AVG_COST'}, ${`Stock Conversion ${h.refno}`}, ${postedOn}, ${actor})
      RETURNING svh_id`;
    const values = rows.map(
      (r) => Prisma.sql`(
        ${hdr.svh_id}::uuid, ${h.companyId}::uuid, ${h.branchId}::uuid, ${h.accYear}::bpchar, ${r.lineNo}::int, ${r.splitNo}::int,
        ${r.itemId}::uuid, ${r.uomId}::uuid, ${r.uomId}::uuid, 1::numeric,
        ${r.godownId}::uuid, ${r.lotId}::uuid, ${r.bucket}, ${r.batchNo ?? null}, ${r.mfgDate ?? null}::date, ${r.expiryDate ?? null}::date,
        ${r.mrp ?? null}::numeric, ${r.salePrice ?? null}::numeric, ${r.serialNo ?? null}, ${r.supplierId ?? null}::uuid,
        ${r.qty}::numeric, ${r.qty}::numeric, 0::numeric, 0::numeric,
        ${r.costRate}::numeric, ${r.costRate}::numeric, ${r.costRate}::numeric, 0::numeric, ${postedOn}, ${actor})`,
    );
    await tx.$executeRaw`
      INSERT INTO stock.stock_voucher_item (
        svi_voucher_id, svi_company_id, svi_branch_id, svi_acc_year, svi_line_no, svi_split_no,
        svi_item_id, svi_uom_id, svi_base_uom_id, svi_to_base_factor,
        svi_godown_id, svi_lot_id, svi_bucket, svi_batch_no, svi_mfg_date, svi_expiry_date,
        svi_mrp, svi_sale_price, svi_serial_no, svi_supplier_id,
        svi_qty, svi_base_qty, svi_free_qty, svi_free_base_qty,
        svi_cost_rate, svi_cost_rate_wot, svi_landed_rate, svi_tax_perc, svi_created_on, svi_created_by) VALUES ${Prisma.join(values)}`;
    await this.stockPosting.post(
      tx,
      new StockVoucherSource({ svhId: hdr.svh_id, accYear: h.accYear, companyId: h.companyId, branchId: h.branchId, rules }),
      { actor, postedOn, ledgerSource: label },
    );
    return hdr.svh_id;
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  /cancel (plan §11.4)
  // ═══════════════════════════════════════════════════════════════════════

  async cancel(dto: CancelStockConversionDto): Promise<ScvResult> {
    const actor = this.actor();
    const reason = (dto.reason ?? '').trim();
    if (!reason) {
      refuse([{ code: ScvErrorCode.CANCEL_REASON_REQUIRED, field: 'reason', line: null, message: 'Say why this entry is cancelled.', status: 422, stage: 'SAVE' }], {});
    }
    let notes: ScvPriceNote[] = [];
    await this.run(async (tx) => {
      const h = await this.store.header(tx, dto.scvId, dto.accYear, true);
      if (!h || !sameScope(h, dto.companyId, dto.branchId)) refuse([notFound(dto.scvId)], {});
      if (h!.status === 'CANCELLED') refuse([notDraft(h!)], {});
      // txn date rule: a POSTED entry is reversed on its own day — refused when that day is in locked books (rule CHANGE)
      // or its year is not OPEN; judged on the stored company / branch / year. A DRAFT moved no stock: no date check.
      if (h!.status === 'POSTED') {
        await this.assertDate(tx, {
          companyId: h!.companyId,
          branchId: h!.branchId,
          accYear: h!.accYear,
          docDate: h!.docDate,
          mode: 'CANCEL',
          userId: actor,
        });
      }
      const before = await this.document(tx, h!.scvId, h!.accYear);
      const now = new Date();
      if (h!.status === 'POSTED') {
        notes = await this.reverse(tx, h!, reason, actor, now);
      }
      await tx.stockConversion.update({
        where: { scvId_scvAccYear: { scvId: h!.scvId, scvAccYear: h!.accYear } },
        data: {
          scvStatus: 'CANCELLED',
          scvCancelledOn: now,
          scvCancelledBy: actor,
          scvCancelReason: reason.slice(0, 250),
          scvVersionNo: { increment: 1 },
          scvModifiedOn: now,
          scvModifiedBy: actor,
        },
      });
      await this.step(tx, {
        doc: { companyId: h!.companyId, branchId: h!.branchId, accYear: h!.accYear, deviceId: h!.deviceId },
        scvId: h!.scvId,
        refno: h!.refno,
        event: TxnStatusEvent.CANCELLED,
        from: h!.status,
        to: 'CANCELLED',
        actor,
        remarks: reason,
      });
      await this.revision(tx, { scvId: h!.scvId, accYear: h!.accYear, refno: h!.refno, before, actor, branchId: h!.branchId, deviceId: h!.deviceId, notes: `Cancelled — ${reason}` });
      return { scvId: h!.scvId, accYear: h!.accYear };
    });
    return { document: await this.read(dto.scvId, dto.accYear), notes };
  }

  /** A POSTED entry reversed: what it brought in must still be there; IN, then OUT; accounts; Q4. */
  private async reverse(tx: Tx, h: ScvHeaderRow, reason: string, actor: string, now: Date): Promise<ScvPriceNote[]> {
    const c = await this.store.children(tx, h.scvId, h.accYear);
    const make = h.mode === 'MAKE';
    const brought: Array<{ itemId: string; lotId: string | null; godownId: string; bucket: string; qty: Dec; batch: string | null }> = [
      ...(make
        ? c.items.map((i) => ({ itemId: i.scviItemId, lotId: i.scviLotId, godownId: i.scviGodownId, bucket: 'SALEABLE', qty: D(i.scviQty), batch: i.scviBatchNo }))
        : c.inputs.map((r) => ({ itemId: r.scvnInputItemId, lotId: r.scvnLotId, godownId: r.scvnGodownId, bucket: r.scvnBucket, qty: D(r.scvnActualQty), batch: null as string | null }))),
      ...c.scrap.map((s) => ({ itemId: s.scvsItemId, lotId: s.scvsLotId, godownId: s.scvsGodownId, bucket: 'SALEABLE', qty: D(s.scvsQty), batch: null as string | null })),
    ];
    // what came in on one lot / godown / bucket, summed (two rows may share a lot)
    const need = new Map<string, { row: (typeof brought)[number]; qty: Dec }>();
    for (const b of brought) {
      if (!b.lotId || !b.qty.greaterThan(0)) continue;
      const k = `${b.itemId}|${b.lotId}|${b.godownId}|${b.bucket}`;
      const e = need.get(k) ?? { row: b, qty: ZERO };
      e.qty = e.qty.plus(b.qty);
      need.set(k, e);
    }
    const facts = await this.gateway.items(tx, brought.map((b) => b.itemId));
    const lots = await this.gateway.lots(tx, brought.map((b) => b.lotId).filter((x): x is string => !!x));
    const names = await this.gateway.names(tx, { godowns: brought.map((b) => b.godownId) });
    // before the kg: the reason to show is the paper that stands in the way
    if (h.isTest) await this.requireTestCleaningGone(tx, h, c, facts, names.godown);
    else if (make) await this.requireNoLaterUse(tx, h, c, facts, names.godown);
    const problems: ScvProblem[] = [];
    for (const { row, qty } of need.values()) {
      const have = await this.gateway.lotOnHand(tx, { companyId: h.companyId, branchId: h.branchId, godownId: row.godownId, itemId: row.itemId, lotId: row.lotId as string, bucket: row.bucket });
      if (have.lessThan(qty)) {
        const item = facts.get(row.itemId)?.itemName ?? row.itemId;
        const batch = row.batch ?? lots.get(row.lotId as string)?.batchNo ?? '';
        const godown = names.godown.get(row.godownId)?.name ?? row.godownId;
        const gone = qty.minus(have.greaterThan(0) ? have : ZERO);
        problems.push({
          code: ScvErrorCode.CANCEL_OUTPUT_USED,
          field: 'scvId',
          line: null,
          message: `${gone.toFixed()} of ${item} ${batch} has left ${godown} since ${h.refno}.`,
          params: { qty: gone.toFixed(), item, batch, godown },
          status: 409,
          stage: 'POST',
        });
      }
    }
    refuse(problems, {});
    const label = { srcModule: SCV_SRC_MODULE as 'STOCK', srcDocType: SCV_DOC_TYPE, srcRefno: h.refno };
    if (h.inSvhId) {
      await this.stockPosting.cancel(
        tx,
        new StockVoucherSource({ svhId: h.inSvhId, accYear: h.accYear, companyId: h.companyId, branchId: h.branchId, rules: REPACK_IN_RULES }),
        { actor, reason, cancelledOn: now, ledgerSource: label, refuseNegative: true },
      );
    }
    if (h.outSvhId) {
      await this.stockPosting.cancel(
        tx,
        new StockVoucherSource({ svhId: h.outSvhId, accYear: h.accYear, companyId: h.companyId, branchId: h.branchId, rules: REPACK_OUT_RULES }),
        { actor, reason, cancelledOn: now, ledgerSource: label },
      );
    }
    if (h.accVoucherId) {
      await this.voucherPosting.reverseLegs(tx, h.accVoucherId, h.accYear, reason, actor === DEFAULT_ACTOR ? 'SYSTEM' : actor);
    }
    return make
      ? this.prices.undo(tx, c.items.map((i) => ({ lineNo: i.scviLineNo, oldPrices: i.scviOldPrices })), { refno: h.refno, actor })
      : [];
  }

  /**
   * A test's inward is cancelled after its cleaning, never before: the kg check above looks at the whole cutting stock and would
   * let the birds go back to the store although they are cleaned.
   */
  private async requireTestCleaningGone(
    tx: Tx,
    h: ScvHeaderRow,
    c: ScvChildren,
    facts: ReadonlyMap<string, { itemName: string }>,
    godowns: ReadonlyMap<string, { name: string }>,
  ): Promise<void> {
    const [cleaning] = await tx.$queryRaw<{ refno: string }[]>`
      SELECT k.scv_refno AS "refno" FROM stock.stock_conversion k
       WHERE k.scv_link_src_doc_type = 'STOCK_CONVERSION' AND k.scv_link_src_doc_id = ${h.scvId}::uuid AND k.scv_link_src_acc_year = ${h.accYear}::bpchar
         AND k.scv_status = 'POSTED' AND NOT k.scv_is_deleted
       LIMIT 1`;
    if (!cleaning) return;
    const params = { ...madeParams(c, facts, godowns), refno: cleaning.refno };
    refuse([{ code: ScvErrorCode.CANCEL_OUTPUT_USED, field: 'scvId', line: null, message: `These birds were cleaned in the test ${cleaning.refno}. Cancel that one first.`, params, rule: 'TEST', status: 409, stage: 'POST' }], {});
  }

  /**
   * A Shop inward stands as long as a later paper of its cutting item does: the kg check looks at the whole cutting stock and
   * would let birds go back to the store that are cleaned, dead or brought back already. A test's cleaning took its own birds.
   */
  private async requireNoLaterUse(
    tx: Tx,
    h: ScvHeaderRow,
    c: ScvChildren,
    facts: ReadonlyMap<string, { itemName: string; countWithWeight?: boolean }>,
    godowns: ReadonlyMap<string, { name: string }>,
  ): Promise<void> {
    const [made] = c.items;
    // an outward's own cancel has only the usual kg check, on the store's side
    if (!made || !facts.get(made.scviItemId)?.countWithWeight || c.uses.some((u) => u.scvuRecipeLineNo === SHOP_OUTWARD_LINE)) return;
    const from = c.uses[0]?.scvuInputItemId;
    if (!from || !(await this.gateway.items(tx, [from])).get(from)?.countWithWeight) return;
    const [paper] = await tx.$queryRaw<{ refno: string; what: string }[]>(laterUseSql(h, made.scviItemId, made.scviGodownId));
    if (!paper) return;
    const params = { ...madeParams(c, facts, godowns), ...paper };
    refuse([{ code: ScvErrorCode.CANCEL_OUTPUT_USED, field: 'scvId', line: null, message: `${params.item} has a later paper: ${paper.refno} (${paper.what}). Cancel that one first.`, params, rule: 'LATER', status: 409, stage: 'POST' }], {});
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  the txn date rule
  // ═══════════════════════════════════════════════════════════════════════

  /**
   * Every date refusal of this doc date (never throws; warnings — the clock rule in WARN mode — left out): kind OTHER (the shop app: MOBILE),
   * field header.docDate. NEW = a save / validate / post; CANCEL = the stored day of a posted entry (storedDate = it).
   */
  private async dateRefusals(
    client: Tx | PrismaService,
    c: { companyId: string; branchId: string; accYear: string; docDate: string; mode: Extract<TxnDateMode, 'NEW' | 'CANCEL'>; userId?: string; phone?: boolean },
  ): Promise<TxnDateRefusal[]> {
    const docDate = c.docDate.slice(0, 10);
    const all = await this.txnDate.checkDocDate(client, {
      companyId: c.companyId,
      branchId: c.branchId,
      accYear: c.accYear.trim(),
      docDate,
      field: SCV_DATE_FIELD,
      userId: c.userId ?? this.actor(),
      ...(c.phone ? { kind: 'MOBILE', noTill: true } : { kind: 'OTHER' }),
      mode: c.mode,
      storedDate: c.mode === 'CANCEL' ? docDate : null,
    });
    return all.filter((r) => !r.warning);
  }

  /** The date refusals as one 422 (throwTxnDate); returns when there is none. */
  private async assertDate(
    tx: Tx,
    c: { companyId: string; branchId: string; accYear: string; docDate: string; mode: Extract<TxnDateMode, 'NEW' | 'CANCEL'>; userId: string; phone?: boolean },
  ): Promise<void> {
    const refusals = await this.dateRefusals(tx, c);
    if (refusals.length) throwTxnDate(refusals);
  }

  // ═══════════════════════════════════════════════════════════════════════

  private build(client: Tx | PrismaService, doc: NormalDoc): Promise<Work> {
    return doc.mode === 'MAKE' ? this.worker.buildMake(client, doc) : this.worker.buildBreak(client, doc);
  }

  /** A save / post / cancel's transaction, with a per-device number clash told apart (resolveDuplicateIndex). */
  private async run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(fn, TX_OPTS);
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const clash = await this.numberClash(error);
        if (clash) {
          throwConflict('Number taken', [
            { field: 'header.scvId', code: ScvErrorCode.NUMBER_TAKEN, message: `Another entry took this number at the same moment (${clash}). Save again.` },
          ]);
        }
      }
      throw error;
    }
  }

  /**
   * Open item 3: SCV_NUMBER_TAKEN only for the two number indexes — ux_scv_slno / ux_scv_refno (a
   * partition's index mapped to its parent), or a P2002 target naming scv_slno / scv_refno. Any
   * other unique clash (a resent primary key, a child or a shadow voucher's index) is not a number
   * taken: null, and the caller rethrows it.
   */
  private async numberClash(error: unknown): Promise<string | null> {
    const target = (error as { meta?: { target?: unknown } }).meta?.target;
    if (Array.isArray(target) && target.some((c) => /^(scv_?slno|scv_?refno)$/i.test(String(c)))) {
      return target.join(',');
    }
    const index = await this.resolveDuplicateIndex(error);
    return /^ux_scv_(slno|refno)$/.test(index) ? index : null;
  }

  /** A P2002 / P2010 on a partitioned table names the partition's index: map it to its parent (quotation.service.ts). */
  private async resolveDuplicateIndex(error: unknown): Promise<string> {
    const meta = (error as { meta?: { target?: unknown; message?: unknown } }).meta ?? {};
    const raw = Array.isArray(meta.target) ? meta.target.join(',') : typeof meta.target === 'string' ? meta.target : '';
    const fromMessage = typeof meta.message === 'string' ? (/constraint "([^"]+)"/.exec(meta.message)?.[1] ?? '') : '';
    const reported = raw || fromMessage;
    if (!reported) return '';
    try {
      const rows = await this.prisma.$queryRaw<{ parentIndex: string }[]>`
        SELECT parent.relname AS "parentIndex"
          FROM pg_class child
          JOIN pg_inherits inh ON inh.inhrelid = child.oid
          JOIN pg_class parent ON parent.oid = inh.inhparent
         WHERE child.relname = ${reported}`;
      return rows[0]?.parentIndex ?? reported;
    } catch {
      return reported;
    }
  }

  private headerRefusal(h: ScvHeaderRow, doc: NormalDoc): ScvProblem | null {
    if (!sameScope(h, doc.companyId, doc.branchId)) return notFound(h.scvId);
    if (h.status !== 'DRAFT') return notDraft(h);
    if (h.mode !== doc.mode) {
      return { code: ScvErrorCode.MODE_LOCKED, field: 'header.mode', line: null, message: `This entry was saved as ${h.mode}.`, params: { mode: h.mode === 'MAKE' ? 'Make' : 'Break' }, status: 422, stage: 'SAVE' };
    }
    return null;
  }

  private async step(
    tx: Tx,
    a: {
      doc: { companyId: string; branchId: string; accYear: string; deviceId: string };
      scvId: string;
      refno: string;
      event: TxnStatusEvent;
      from: string | null;
      to: string;
      actor: string;
      remarks?: string;
    },
  ): Promise<void> {
    await appendTxnStatusLog(tx, {
      companyId: a.doc.companyId,
      branchId: a.doc.branchId,
      accYear: a.doc.accYear,
      srcModule: TxnStatusSrcModule.INVENTORY,
      srcDocType: SCV_STATUS_DOC_TYPE,
      srcDocId: a.scvId,
      srcDocRefno: a.refno,
      event: a.event,
      fromStatus: a.from,
      toStatus: a.to,
      changedBy: a.actor,
      deviceId: a.doc.deviceId,
      remarks: a.remarks ?? null,
    });
  }

  private async revision(
    tx: Tx,
    a: { scvId: string; accYear: string; refno: string; before: ScvDocument | null; actor: string; branchId: string; deviceId: string; notes: string },
  ): Promise<void> {
    const after = await this.document(tx, a.scvId, a.accYear);
    await this.audit.logDocumentRevision(
      {
        screenName: SCV_AUDIT.screenName,
        tableName: SCV_AUDIT.tableName,
        docId: a.scvId,
        displayName: a.refno,
        before: a.before as unknown as Prisma.JsonValue,
        after: after as unknown as Prisma.JsonValue,
        userId: a.actor,
        branchId: a.branchId,
        deviceId: a.deviceId,
        notes: a.notes,
      },
      tx,
    );
  }
}

// ── helpers ─────────────────────────────────────────────────────────────

/**
 * The request as the worker reads it. N1 (plan §9.1 "line numbers are the service's"): the items
 * and the scrap lines are numbered 1..n in the order sent, whatever lineNo they carried, so two
 * lines can never share a number. A line dropped for Qty 0 keeps its place here — /validate and a
 * /save refusal name the positions as sent — and the save stores the kept lines 1..n (SF2,
 * renumberLines), so a stored entry and its post's refusals have no gaps.
 */
export function normalize(dto: SaveStockConversionDto): NormalDoc {
  const h = dto.header;
  const pos = (v: number | null | undefined) => (v !== null && v !== undefined && v > 0 ? D(String(v)) : null);
  const dec = (v: number | null | undefined) => (v !== null && v !== undefined ? D(String(v)) : null);
  return {
    scvId: h.scvId ?? null,
    accYear: h.accYear.trim(),
    companyId: h.companyId,
    branchId: h.branchId,
    deviceId: h.deviceId,
    mode: h.mode,
    docDate: h.docDate,
    toGodownId: h.toGodownId,
    fromGodownId: h.fromGodownId ?? null,
    packedByEmpId: h.packedByEmpId ?? null,
    remarks: h.remarks?.trim() || null,
    confirmAboveLoss: h.confirmAboveLoss === true,
    confirmBelowCost: h.confirmBelowCost === true,
    confirmKgPerCount: h.confirmKgPerCount === true,
    items: (dto.items ?? []).map((i, k) => ({
      lineNo: k + 1,
      lineId: null,
      itemId: i.itemId,
      qty: D(String(i.qty)),
      batchNo: i.batchNo?.trim() || null,
      expiryDate: i.expiryDate || null,
      packingRate: dec(i.packingRate),
      newMrp: pos(i.newMrp),
      newPrice: pos(i.newPrice),
      stickers: i.stickers ?? null,
      choices: (i.choices ?? []).map((c) => ({ recipeLineNo: c.recipeLineNo, inputItemId: c.inputItemId })),
      lotId: i.lotId ?? null,
    })),
    inputs: (dto.inputs ?? []).map((r) => ({ inputItemId: r.inputItemId, fromGodownId: r.fromGodownId ?? null, actualUsed: dec(r.actualUsed), count: r.count })),
    scrap: (dto.scrap ?? []).map((s, k) => ({
      lineNo: k + 1,
      itemId: s.itemId,
      fromInputItemId: s.fromInputItemId ?? null,
      qty: D(String(s.qty)),
      rate: dec(s.rate),
      intoGodownId: s.intoGodownId ?? null,
      suggested: s.suggested === true,
    })),
    back: (dto.back ?? []).map((b) => ({ inputItemId: b.inputItemId, lotId: b.lotId, back: D(String(b.back)) })),
    frozen: null,
    slno: null,
    deviceCode: null,
  };
}

/** `D14-00012`: the entry's device code and serial, for a blank batch on a made line (decision 17). */
function defaultBatch(doc: NormalDoc): string | null {
  return doc.slno !== null && doc.deviceCode ? `${doc.deviceCode}-${doc.slno.toString().padStart(5, '0')}` : null;
}

function sameScope(h: { companyId: string; branchId: string }, companyId: string, branchId: string): boolean {
  return h.companyId.toLowerCase() === companyId.toLowerCase() && h.branchId.toLowerCase() === branchId.toLowerCase();
}

/** A date refusal as a /validate problem: stage SAVE (a /save refuses it), status 422, no line. */
function dateProblem(r: TxnDateRefusal): ScvProblem {
  return {
    code: r.code,
    field: r.field,
    line: null,
    message: r.message,
    params: r.params,
    ...(r.rule ? { rule: r.rule } : {}),
    status: 422,
    stage: 'SAVE',
  };
}

function notFound(scvId: string): ScvProblem {
  return { code: ScvErrorCode.NOT_FOUND, field: 'scvId', line: null, message: `No stock conversion ${scvId} in this branch.`, status: 404, stage: 'SAVE' };
}

/** What a refused cancel of a Shop inward names: the birds it brought in. */
function madeParams(c: ScvChildren, facts: ReadonlyMap<string, { itemName: string }>, godowns: ReadonlyMap<string, { name: string }>) {
  const [made] = c.items;
  return {
    qty: D(made.scviQty).toFixed(),
    item: facts.get(made.scviItemId)?.itemName ?? '',
    batch: made.scviBatchNo ?? '',
    godown: godowns.get(made.scviGodownId)?.name ?? '',
  };
}

/** The first posted paper that took the item out of the godown at or after the entry's time: cleaned, brought back, or dead. */
export function laterUseSql(h: Pick<ScvHeaderRow, 'scvId' | 'accYear' | 'companyId' | 'branchId' | 'docDatetime'>, itemId: string, godownId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT l.refno AS "refno", l.what AS "what"
      FROM (SELECT h.scv_refno AS refno, CASE WHEN ${IS_OUTWARD} THEN 'Shop outward' ELSE 'cleaning' END AS what, h.scv_doc_datetime AS at, h.scv_id AS id
              FROM stock.stock_conversion h
              JOIN stock.stock_conversion_input n ON n.scvn_conversion_id = h.scv_id AND n.scvn_acc_year = h.scv_acc_year AND NOT n.scvn_is_deleted
               AND n.scvn_input_item_id = ${itemId}::uuid AND n.scvn_godown_id = ${godownId}::uuid
             WHERE h.scv_company_id = ${h.companyId}::uuid AND h.scv_branch_id = ${h.branchId}::uuid AND h.scv_acc_year >= ${h.accYear}::bpchar
               AND h.scv_doc_datetime >= ${h.docDatetime}::timestamptz AND h.scv_id <> ${h.scvId}::uuid
               AND h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted
               AND NOT (h.scv_is_test AND h.scv_link_src_doc_id IS NOT NULL)
            UNION ALL
            SELECT v.svh_refno, 'dead birds', v.svh_doc_datetime, v.svh_id
              FROM stock.stock_voucher_item i
              JOIN stock.stock_voucher v ON v.svh_id = i.svi_voucher_id AND v.svh_acc_year = i.svi_acc_year
             WHERE i.svi_company_id = ${h.companyId}::uuid AND i.svi_branch_id = ${h.branchId}::uuid AND i.svi_item_id = ${itemId}::uuid
               AND i.svi_acc_year >= ${h.accYear}::bpchar AND i.svi_godown_id = ${godownId}::uuid AND NOT i.svi_is_deleted
               AND v.svh_voucher_type = 'DAMAGE' AND v.svh_status = 'POSTED' AND NOT v.svh_is_deleted
               AND v.svh_doc_datetime >= ${h.docDatetime}::timestamptz) l
     ORDER BY l.at, l.id
     LIMIT 1`;
}

function notDraft(h: ScvHeaderRow): ScvProblem {
  const status = h.status === 'POSTED' ? 'posted' : 'cancelled';
  return {
    code: ScvErrorCode.NOT_DRAFT,
    field: 'scvId',
    line: null,
    message: `${h.refno} is ${status}.`,
    params: { status, refno: h.refno },
    status: 409,
    stage: 'SAVE',
  };
}


/**
 * Throws the problems that refuse: a 404 first, then a 409 that is not a confirm, 400, 422, and
 * last the confirmable 409s (LOSS / COST) the request did not confirm. Nothing refusing = returns.
 * The 422's title: "cannot be posted" at a post (`at: 'POST'`, NIT 8 — even when every problem is
 * a SAVE-stage one, e.g. SCV_ITEM_INACTIVE on a draft), else by the problems' stage.
 */
export function refuse(
  problems: readonly ScvProblem[],
  confirm: { confirmAboveLoss?: boolean; confirmBelowCost?: boolean; confirmKgPerCount?: boolean; at?: 'POST' },
): void {
  const live = problems.filter(
    (p) => !(p.confirm === 'LOSS' && confirm.confirmAboveLoss) && !(p.confirm === 'COST' && confirm.confirmBelowCost) && !(p.confirm === 'KG' && confirm.confirmKgPerCount),
  );
  if (!live.length) return;
  const detail = (p: ScvProblem) => ({
    field: p.field,
    code: p.code,
    message: p.message,
    ...(p.line !== null ? { line: p.line } : {}),
    ...(p.params ? { params: p.params } : {}),
    ...(p.rule ? { rule: p.rule } : {}),
    ...(p.confirm ? { confirmable: true } : {}),
  });
  const of = (status: number, confirmable: boolean) => live.filter((p) => p.status === status && !!p.confirm === confirmable);
  const nf = of(404, false);
  if (nf.length) throwNotFound('Entry not found', nf[0].field, nf[0].message, nf[0].code);
  const conflict = of(409, false);
  if (conflict.length) throwConflict(conflict[0].message, conflict.map(detail));
  const bad = of(400, false);
  if (bad.length) throwBadRequest('Validation failed', bad.map(detail));
  const unprocessable = of(422, false);
  if (unprocessable.length) {
    const posting = confirm.at === 'POST' || unprocessable.some((p) => p.stage === 'POST');
    throwUnprocessable(`This stock conversion cannot be ${posting ? 'posted' : 'saved'}`, unprocessable.map(detail));
  }
  const ask = of(409, true);
  if (ask.length) throwConflict('Confirm to post', ask.map(detail));
}
