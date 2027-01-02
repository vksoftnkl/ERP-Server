import { ConflictException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type CancelAnswer,
  CancelQuestionService,
  type CancelRefusal,
} from 'src/common/posting/cancel-question';
import { sourceTableOf } from 'src/common/posting/gst-doc-locks';
import { dayText, istDayText, istToday } from 'src/common/posting/ist-text';
import type { MenuRight, MenuRights } from 'src/common/posting/rights';
import { StatutoryService } from 'src/common/posting/statutory.service';
import {
  appendTxnStatusLog,
  TxnStatusDocType,
  TxnStatusEvent,
  TxnStatusSrcModule,
} from 'src/common/txn-status-log/txn-status-log.helper';
import { istClockText } from 'src/common/utils/ist-clock.util';
import {
  buildErrorResponse,
  DEFAULT_ACTOR,
  isUniqueConstraintError,
} from 'src/common/utils/module-shared.utils';
import type {
  GstCancelledByHandDto,
  GstDocsDto,
  GstEinvoiceManualDto,
  GstEwaybillManualDto,
  GstPaper,
  GstPreviewDto,
  GstPutBackDto,
} from '../dto/gst-documents.dto';
import { momentOf } from '../dto/gst-documents.dto';
import {
  cleanDigits,
  cleanIrn,
  ewayDigits,
  ewayNoShapeOk,
  irnShapeOk,
  sameDocNo,
} from '../formats/number-rules';
import { readSignedQr } from '../formats/signed-qr';
import { GST_DOC_CODES, gstRefuse, refusalOf } from '../gst-refuse';
import { GstSenderService } from '../gst-sender.service';
import { einvoicePayload } from '../payload/einvoice.payload';
import { ewaybillPayload } from '../payload/ewaybill.payload';
import { dec, type GstBill, NO_GSTIN, plateOf, transportComplete } from '../payload/gst-bill';
import { checkBill, daysBetween, type GstFault, groupFaults } from '../payload/gst-check';
import { GstPayloadLoader } from '../payload/gst-payload.loader';
import {
  docCanOf,
  einvoiceStateOf,
  type EinvoiceState,
  type EwayState,
  ewayStateOf,
  isAlive,
  isMade,
  isOpen,
  paperCanOf,
  type PaperState,
  statusLineOf,
} from './gst-doc-state';
import { type GstDocKey, type GstDocRow, GstDocStore } from './gst-doc.store';
import type {
  GstCancelAnswer,
  GstCancelledByHandPayload,
  GstChangedPayload,
  GstCheckPayload,
  GstDocRefusal,
  GstDocumentPayload,
  GstPreviewPayload,
} from './gst-documents.types';

type Tx = Prisma.TransactionClient;
const C = GST_DOC_CODES;
const HOUR_MS = 3_600_000;
/** A PC clock a little ahead of the portal's is no fault. */
const CLOCK_SLACK_MS = 10 * 60_000;
const TX = { maxWait: 15_000, timeout: 60_000 };

/** The portal's cancel reasons, in the words of its own list. */
const CANCEL_REASONS: Readonly<Record<number, string>> = {
  1: 'Duplicate',
  2: 'Data entry mistake',
  3: 'Order cancelled',
  4: 'Others',
};
/** The e-way portal numbers the same four another way: 2 is Order cancelled there, 3 the mistake. */
const EWAY_CANCEL_CODE: Readonly<Record<number, number>> = { 1: 1, 2: 3, 3: 2, 4: 4 };

interface States {
  einvoice: EinvoiceState;
  ewaybill: EwayState;
}

/** The rights of "cancelled on the portal by hand", on the document's own form. */
const BY_HAND_CANCEL: readonly MenuRight[] = ['view', 'cancel', 'override'];

/**
 * One e-invoice and one e-way bill, for the seven kinds of documents that can have them: look, check, see
 * the JSON, type a number, leave out, put back, and "it was cancelled on the portal"
 * (plan-einvoice-ewaybill-2026-12-31 E3–E5, phase 1). Nothing here calls the portal.
 *
 * Every write takes the same road: the right on the document's OWN form, this server sends for the
 * branch, both papers locked, the state looked at again, the write, one step on the document's trail.
 */
@Injectable()
export class GstDocumentsService {
  private readonly logger = new Logger(GstDocumentsService.name);

  constructor(
    private readonly store: GstDocStore,
    private readonly sender: GstSenderService,
    private readonly payloads: GstPayloadLoader,
    private readonly statutory: StatutoryService,
    private readonly question: CancelQuestionService,
  ) {}

  // ── look ─────────────────────────────────────────────────────────────────

  async get(key: GstDocKey): Promise<GstDocumentPayload> {
    const doc = await this.store.one(key);
    const rights = this.store.assertRights(doc, await this.store.rightsOn([doc.menuId]), ['view']);
    return this.payloadOf(doc, rights);
  }

  /** What the portal would refuse, for up to 500 documents. A document the user may not see is named, the others go on. */
  async check(dto: GstDocsDto): Promise<GstCheckPayload> {
    const keys = uniqueKeys(dto.docs);
    const { docs, refused } = await this.allowed(keys, ['view']);
    const out: GstCheckPayload = {
      ready: [],
      tooLate: [],
      faults: [],
      needVehicle: [],
      refusals: refused,
    };
    const wanted: { doc: GstDocRow; einvoice: boolean; eway: boolean }[] = [];
    for (const doc of docs) {
      const s = statesOf(doc);
      const einvoice = isOpen(s.einvoice) && s.einvoice !== 'WAITING';
      const eway = isOpen(s.ewaybill) && s.ewaybill !== 'WAITING';
      if (einvoice || eway) {
        wanted.push({ doc, einvoice, eway });
      } else {
        out.refusals.push(skipped(doc, s));
      }
    }
    const found = await this.faultsOf(wanted);
    for (const { doc, einvoice, eway, bill, faults } of found) {
      const ref = { gdrId: doc.gdrId, accYear: doc.accYear, docNo: doc.docNo };
      const late = einvoice && doc.lastDay !== null && doc.lastDay < istToday();
      if (late) {
        out.tooLate.push({ ...ref, lastDay: doc.lastDay! });
      }
      const noVehicle = eway && !transportComplete(bill.transport);
      if (noVehicle) {
        out.needVehicle.push(ref);
      }
      const papers: GstPaper[] = [
        ...(einvoice && !late ? (['EINVOICE'] as const) : []),
        ...(eway && !noVehicle ? (['EWAYBILL'] as const) : []),
      ];
      if (faults.length === 0 && papers.length > 0) {
        out.ready.push({ ...ref, papers });
      }
    }
    out.faults = groupFaults(found);
    return out;
  }

  /** The JSON we would send, with what the check finds in it. View + Export on the document's own form. */
  async preview(q: GstPreviewDto): Promise<GstPreviewPayload> {
    const kind = q.kind ?? 'EINVOICE';
    const doc = await this.store.one(q);
    this.store.assertRights(doc, await this.store.rightsOn([doc.menuId]), ['view', 'export']);
    const state = kind === 'EINVOICE' ? statesOf(doc).einvoice : statesOf(doc).ewaybill;
    if (state === 'NONE' || state === 'NOT_NEEDED') {
      refuseNotNeeded(kind);
    }
    const [found] = await this.faultsOf([
      { doc, einvoice: kind === 'EINVOICE', eway: kind === 'EWAYBILL' },
    ]);
    return {
      gdrId: doc.gdrId,
      accYear: doc.accYear,
      docNo: doc.docNo,
      kind,
      payload: kind === 'EINVOICE' ? einvoicePayload(found.bill) : ewaybillPayload(found.bill),
      faults: groupFaults([found]),
    };
  }

  // ── leave out, put back ──────────────────────────────────────────────────

  async leaveOut(dto: GstPutBackDto): Promise<GstChangedPayload> {
    const reason = dto.reason?.trim();
    if (!reason) {
      gstRefuse(C.REASON_MISSING, 'Give the reason it is left out', 'reason');
    }
    return this.each(dto, async (tx, doc) => {
      const s = statesOf(doc);
      const kind =
        dto.kind ?? (isOpen(s.einvoice) || !isOpen(s.ewaybill) ? 'EINVOICE' : 'EWAYBILL');
      this.assertStillOpen(doc, kind, kind === 'EINVOICE' ? s.einvoice : s.ewaybill);
      const by = this.store.userId();
      if (kind === 'EINVOICE') {
        await tx.$executeRaw`
          UPDATE accounts.acc_voucher_doc_einvoice
             SET gde_status = 'LEFT_OUT'::accounts."GdeStatus", gde_left_reason = ${reason}, gde_next_attempt_on = NULL,
                 gde_modified_on = now(), gde_modified_by = ${by}::uuid
           WHERE gde_id = ${doc.eId}::uuid AND gde_acc_year = ${doc.accYear}::char(9)`;
      } else {
        await tx.$executeRaw`
          UPDATE accounts.acc_voucher_doc_ewaybill
             SET gdw_status = 'LEFT_OUT'::accounts."GdwStatus", gdw_left_reason = ${reason}, gdw_next_attempt_on = NULL,
                 gdw_modified_on = now(), gdw_modified_by = ${by}::uuid
           WHERE gdw_id = ${doc.wId}::uuid AND gdw_acc_year = ${doc.accYear}::char(9)`;
      }
      await this.trail(
        tx,
        doc,
        kind === 'EINVOICE' ? TxnStatusEvent.EINV_LEFT_OUT : TxnStatusEvent.EWB_LEFT_OUT,
        reason,
      );
      return kind;
    });
  }

  async putBack(dto: GstPutBackDto): Promise<GstChangedPayload> {
    return this.each(dto, async (tx, doc) => {
      const s = statesOf(doc);
      const kind =
        dto.kind ??
        (s.einvoice === 'LEFT_OUT' || s.ewaybill !== 'LEFT_OUT' ? 'EINVOICE' : 'EWAYBILL');
      if (doc.billCancelled) {
        refuseBillCancelled(doc);
      }
      if ((kind === 'EINVOICE' ? s.einvoice : s.ewaybill) !== 'LEFT_OUT') {
        gstRefuse(C.NOT_LEFT_OUT, `${doc.docNo} is not left out`, 'document', { bill: doc.docNo });
      }
      const by = this.store.userId();
      if (kind === 'EINVOICE') {
        await tx.$executeRaw`
          UPDATE accounts.acc_voucher_doc_einvoice
             SET gde_status = 'PENDING'::accounts."GdeStatus", gde_left_reason = NULL, gde_modified_on = now(), gde_modified_by = ${by}::uuid
           WHERE gde_id = ${doc.eId}::uuid AND gde_acc_year = ${doc.accYear}::char(9)`;
      } else {
        await tx.$executeRaw`
          UPDATE accounts.acc_voucher_doc_ewaybill
             SET gdw_status = 'PENDING'::accounts."GdwStatus", gdw_left_reason = NULL, gdw_modified_on = now(), gdw_modified_by = ${by}::uuid
           WHERE gdw_id = ${doc.wId}::uuid AND gdw_acc_year = ${doc.accYear}::char(9)`;
      }
      await this.trail(
        tx,
        doc,
        kind === 'EINVOICE' ? TxnStatusEvent.EINV_PUT_BACK : TxnStatusEvent.EWB_PUT_BACK,
        dto.reason,
      );
      return kind;
    });
  }

  // ── by hand ──────────────────────────────────────────────────────────────

  async einvoiceByHand(dto: GstEinvoiceManualDto): Promise<GstDocumentPayload> {
    const irn = cleanIrn(dto.irn);
    const ackOn = momentOf(dto.ackOn);
    return this.write(dto, ['view', 'post', 'override'], async (tx, doc) => {
      this.assertStillOpen(doc, 'EINVOICE', statesOf(doc).einvoice, true);
      if (!irnShapeOk(irn)) {
        gstRefuse(C.IRN_SHAPE, `The IRN has ${irn.length} letters`, 'irn', {
          n: String(irn.length),
        });
      }
      assertMoment(doc, ackOn, 'ackOn');
      const gstin = sellerOf(doc);
      const qrValue = dto.signedQr ? this.qrValueOf(doc, dto.signedQr, irn, gstin) : null;
      await this.assertNumberFree(tx, 'EINVOICE', irn, doc);
      const differs = qrValue !== null && !dec(qrValue).equals(doc.billValue);
      const by = this.store.userId();
      await uniqueAsRefusal(
        doc,
        () => tx.$executeRaw`
        UPDATE accounts.acc_voucher_doc_einvoice
           SET gde_status = 'GENERATED'::accounts."GdeStatus", gde_irn = ${irn}, gde_ack_no = ${dto.ackNo}, gde_ack_on = ${ackOn},
               gde_signed_qrcode = ${dto.signedQr ?? null}, gde_made_via = 'HAND', gde_environment = 'PRODUCTION',
               gde_seller_gstin = ${gstin}, gde_portal_value = ${qrValue}::numeric, gde_amount_differs = ${differs},
               gde_batch_id = NULL, gde_next_attempt_on = NULL, gde_ask_first = false, gde_claim_by = NULL, gde_claim_upto = NULL,
               gde_last_error_code = NULL, gde_last_message = NULL, gde_modified_on = now(), gde_modified_by = ${by}::uuid
         WHERE gde_id = ${doc.eId}::uuid AND gde_acc_year = ${doc.accYear}::char(9)`,
      );
      await this.trail(tx, doc, TxnStatusEvent.EINV_BY_HAND, irn);
    });
  }

  async ewaybillByHand(dto: GstEwaybillManualDto): Promise<GstDocumentPayload> {
    const no = cleanDigits(dto.number);
    const madeOn = momentOf(dto.madeOn);
    const validUpto = dto.validUpto ? momentOf(dto.validUpto) : null;
    return this.write(dto, ['view', 'post', 'override'], async (tx, doc) => {
      const state = statesOf(doc).ewaybill;
      if (state !== 'CANCELLED') {
        this.assertStillOpen(doc, 'EWAYBILL', state, true);
      } else if (doc.billCancelled) {
        refuseBillCancelled(doc);
      }
      const madeDay = istToday(madeOn);
      if (!ewayNoShapeOk(no, madeDay)) {
        gstRefuse(
          C.EWB_NO_SHAPE,
          `The e-way bill number has ${no.length} digits, not ${ewayDigits(madeDay).join(' or ')}`,
          'number',
          { n: String(no.length) },
        );
      }
      assertMoment(doc, madeOn, 'madeOn');
      if (validUpto && validUpto <= madeOn) {
        gstRefuse(C.VALID_BEFORE_MADE, 'It ends before it was made', 'validUpto');
      }
      if (doc.docAgeDays !== null && daysBetween(doc.docDate, madeDay) > doc.docAgeDays) {
        gstRefuse(
          C.EWB_TOO_OLD,
          `The portal makes e-way bills for bills up to ${doc.docAgeDays} days old`,
          'madeOn',
          {
            n: String(doc.docAgeDays),
          },
        );
      }
      const gstin = sellerOf(doc);
      await this.assertNumberFree(tx, 'EWAYBILL', no, doc);
      const vehicle = plateOf(dto.vehicleNo ?? '') || null;
      const by = this.store.userId();
      if (state === 'CANCELLED') {
        // Made again after a cancel: the old number keeps its own row, deleted.
        await tx.$executeRaw`
          UPDATE accounts.acc_voucher_doc_ewaybill SET gdw_is_deleted = true, gdw_modified_on = now(), gdw_modified_by = ${by}::uuid
           WHERE gdw_id = ${doc.wId}::uuid AND gdw_acc_year = ${doc.accYear}::char(9)`;
        await uniqueAsRefusal(
          doc,
          () => tx.$executeRaw`
          INSERT INTO accounts.acc_voucher_doc_ewaybill
                 (gdw_gdr_id, gdw_voucher_id, gdw_acc_year, gdw_company_id, gdw_branch_id, gdw_status, gdw_no, gdw_generated_on,
                  gdw_valid_upto, gdw_vehicle_no, gdw_generated_via, gdw_environment, gdw_seller_gstin, gdw_created_by)
          VALUES (${doc.gdrId}::uuid, ${doc.voucherId}::uuid, ${doc.accYear}::char(9), ${doc.companyId}::uuid, ${doc.branchId}::uuid,
                  'GENERATED'::accounts."GdwStatus", ${no}, ${madeOn}, ${validUpto}, ${vehicle}, 'HAND', 'PRODUCTION', ${gstin}, ${by}::uuid)`,
        );
      } else {
        await uniqueAsRefusal(
          doc,
          () => tx.$executeRaw`
          UPDATE accounts.acc_voucher_doc_ewaybill
             SET gdw_status = 'GENERATED'::accounts."GdwStatus", gdw_no = ${no}, gdw_generated_on = ${madeOn}, gdw_valid_upto = ${validUpto},
                 gdw_extended_upto = NULL, gdw_vehicle_no = COALESCE(${vehicle}, gdw_vehicle_no), gdw_generated_via = 'HAND',
                 gdw_environment = 'PRODUCTION', gdw_seller_gstin = ${gstin}, gdw_batch_id = NULL, gdw_next_attempt_on = NULL,
                 gdw_ask_first = false, gdw_claim_by = NULL, gdw_claim_upto = NULL, gdw_last_error_code = NULL, gdw_last_message = NULL,
                 gdw_modified_on = now(), gdw_modified_by = ${by}::uuid
           WHERE gdw_id = ${doc.wId}::uuid AND gdw_acc_year = ${doc.accYear}::char(9)`,
        );
      }
      await this.trail(tx, doc, TxnStatusEvent.EWB_BY_HAND, no);
    });
  }

  /**
   * Could the document itself be cancelled, apart from its living number? Asked when somebody wants to
   * cancel: it costs as much as a cancel (common/posting/cancel-question.ts). Writes nothing.
   */
  async cancelQuestion(key: GstDocKey): Promise<GstCancelAnswer> {
    const doc = await this.store.one(key);
    this.store.assertRights(doc, await this.store.rightsOn([doc.menuId]), ['view']);
    const answer = await this.askCancel(doc);
    return {
      gdrId: doc.gdrId,
      accYear: doc.accYear,
      docNo: doc.docNo,
      asked: answer !== null,
      possible: answer?.possible ?? null,
      by: answer?.by ?? 'CANCEL',
      refusals: answer?.refusals ?? [],
      warnings: answer?.warnings ?? [],
    };
  }

  /** Null: cancelled already, or a kind nobody answers for (accounts vouchers). */
  private askCancel(doc: GstDocRow): Promise<CancelAnswer | null> {
    if (doc.billCancelled) return Promise.resolve(null);
    const at = sourceTableOf({
      source: doc.sourceModule,
      nature: doc.tranNature,
      doc_type: doc.docType,
    });
    return this.question.ask(at?.prefix ?? null, {
      id: doc.sourceDocId,
      companyId: doc.companyId,
      branchId: doc.branchId,
      accYear: doc.accYear,
    });
  }

  /**
   * The user cancelled it on the portal himself: written here, so the document can be cancelled too. When
   * no number stays alive, it is asked first whether the document can be: if not, nothing is written and
   * the cancel's own refusal comes back, with GST_BILL_STAYS behind it. When the portal has cancelled
   * already, `billStays` writes the number all the same, and the answer names why the document stays.
   */
  async cancelledByHand(dto: GstCancelledByHandDto): Promise<GstCancelledByHandPayload> {
    const seen = await this.store.one(dto);
    this.store.assertRights(seen, await this.store.rightsOn([seen.menuId]), BY_HAND_CANCEL);
    this.sender.assertRole();
    this.judgeCancelledByHand(dto, seen);
    const refusals = await this.whyItStays(dto, seen);
    if (refusals.length > 0 && dto.billStays !== true) {
      const document = nameOf(seen);
      const message = `${document} cannot be cancelled, so its number is not written as cancelled: ${refusals[0].message}`;
      throw new ConflictException(
        buildErrorResponse(message, [
          ...refusals.map((r) => ({ ...r, field: r.field ?? 'document' })),
          { field: 'billStays', code: C.BILL_STAYS, message, params: { document } },
        ] as never),
      );
    }
    const on = momentOf(dto.cancelledOn);
    const note = dto.note?.trim() ?? '';
    const payload = await this.write(dto, BY_HAND_CANCEL, async (tx, doc) => {
      this.judgeCancelledByHand(dto, doc);
      const einvoice = dto.einvoice === true;
      const ewaybill = dto.ewaybill === true;
      const reason = note
        ? `${CANCEL_REASONS[dto.reasonCode]}: ${note}`
        : CANCEL_REASONS[dto.reasonCode];
      const by = this.store.userId();
      if (ewaybill) {
        await tx.$executeRaw`
          UPDATE accounts.acc_voucher_doc_ewaybill
             SET gdw_status = 'CANCELED'::accounts."GdwStatus", gdw_cancelled_on = ${on}, gdw_cancelled_via = 'HAND',
                 gdw_cancel_code = ${EWAY_CANCEL_CODE[dto.reasonCode]}::smallint, gdw_cancel_reason = ${reason},
                 gdw_modified_on = now(), gdw_modified_by = ${by}::uuid
           WHERE gdw_id = ${doc.wId}::uuid AND gdw_acc_year = ${doc.accYear}::char(9)`;
        await this.trail(tx, doc, TxnStatusEvent.EWB_CANCELED, `${doc.ewbNo} ${reason}`);
      }
      if (einvoice) {
        await tx.$executeRaw`
          UPDATE accounts.acc_voucher_doc_einvoice
             SET gde_status = 'CANCELED'::accounts."GdeStatus", gde_cancelled_on = ${on}, gde_cancelled_via = 'HAND',
                 gde_cancel_code = ${dto.reasonCode}::smallint, gde_cancel_reason = ${reason},
                 gde_modified_on = now(), gde_modified_by = ${by}::uuid
           WHERE gde_id = ${doc.eId}::uuid AND gde_acc_year = ${doc.accYear}::char(9)`;
        await this.trail(tx, doc, TxnStatusEvent.EINV_CANCELED, `${doc.irn} ${reason}`);
      }
    });
    return { ...payload, refusals };
  }

  /**
   * The question, in its own transaction, over before the write starts: both lock the same rows. Not asked
   * while the e-invoice stays alive: only the e-way bill goes then, and the document is not touched.
   * A fault in the question never holds back a number that is dead on the portal already (`billStays`).
   */
  private async whyItStays(dto: GstCancelledByHandDto, doc: GstDocRow): Promise<CancelRefusal[]> {
    if (dto.einvoice !== true && isAlive(statesOf(doc).einvoice)) return [];
    try {
      return (await this.askCancel(doc))?.refusals ?? [];
    } catch (error) {
      if (dto.billStays !== true) throw error;
      this.logger.error(
        `Cancel question of ${doc.sourceDocId} (${doc.docNo}) failed, its number is written all the same: ${String(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      const document = nameOf(doc);
      return [
        {
          field: 'document',
          code: C.STAYS_UNKNOWN,
          message: `It could not be checked whether ${document} can be cancelled: the reason is not known`,
          params: { document },
        },
      ];
    }
  }

  /** What is ticked is alive, in the portal's order, with a reason and a possible moment. */
  private judgeCancelledByHand(dto: GstCancelledByHandDto, doc: GstDocRow): void {
    const s = statesOf(doc);
    const einvoice = dto.einvoice === true;
    const ewaybill = dto.ewaybill === true;
    if (!einvoice && !ewaybill) {
      gstRefuse(C.NOT_MADE, 'Neither the e-invoice nor the e-way bill is ticked', 'einvoice');
    }
    if (dto.reasonCode === 4 && !dto.note?.trim()) {
      gstRefuse(C.REASON_MISSING, 'Give the reason in words', 'note');
    }
    for (const [asked, state, field] of [
      [einvoice, s.einvoice, 'einvoice'],
      [ewaybill, s.ewaybill, 'ewaybill'],
    ] as const) {
      if (asked && !isAlive(state)) {
        gstRefuse(C.NOT_MADE, `${doc.docNo} has no live number to cancel (${state})`, field);
      }
    }
    if (einvoice && !ewaybill && isAlive(s.ewaybill)) {
      gstRefuse(
        C.CANCEL_EWAY_FIRST,
        'The e-way bill is alive: the portal cancels it first',
        'ewaybill',
      );
    }
    const made = [einvoice ? doc.ackOn : null, ewaybill ? doc.madeOn : null].filter(
      (d): d is Date => d !== null,
    );
    assertMoment(doc, momentOf(dto.cancelledOn), 'cancelledOn', made);
  }

  // ── the road of every write ──────────────────────────────────────────────

  private async write(
    key: GstDocKey,
    needed: readonly MenuRight[],
    work: (tx: Tx, doc: GstDocRow) => Promise<void>,
  ): Promise<GstDocumentPayload> {
    const seen = await this.store.one(key);
    const rights = this.store.assertRights(seen, await this.store.rightsOn([seen.menuId]), needed);
    this.sender.assertRole();
    await this.store.prisma.$transaction(async (tx) => {
      const doc = await this.store.lockOne(tx, key);
      await this.sender.ensure(tx, doc);
      await work(tx, doc);
    }, TX);
    return this.payloadOf(await this.store.one(key), rights);
  }

  /** Many documents, each in a transaction of its own: a refused one is named, the others go on. One alone throws its refusal. */
  private async each(
    dto: GstPutBackDto,
    work: (tx: Tx, doc: GstDocRow) => Promise<GstPaper>,
  ): Promise<GstChangedPayload> {
    this.sender.assertRole();
    const keys = uniqueKeys(dto.docs);
    const alone = keys.length === 1;
    const { docs, refused } = await this.allowed(keys, ['view', 'override'], alone);
    const out: GstChangedPayload = { changed: [], refusals: refused };
    for (const seen of docs) {
      try {
        const kind = await this.store.prisma.$transaction(async (tx) => {
          const doc = await this.store.lockOne(tx, seen);
          await this.sender.ensure(tx, doc);
          return work(tx, doc);
        }, TX);
        const now = statesOf(await this.store.one(seen));
        out.changed.push({
          gdrId: seen.gdrId,
          accYear: seen.accYear,
          docNo: seen.docNo,
          kind,
          state: kind === 'EINVOICE' ? now.einvoice : now.ewaybill,
        });
      } catch (error) {
        const refusal = alone ? null : refusalOf(error);
        if (!refusal) throw error;
        out.refusals.push({
          gdrId: seen.gdrId,
          accYear: seen.accYear,
          docNo: seen.docNo,
          ...refusal,
        });
      }
    }
    return out;
  }

  /** The documents there are and the user may use so, and the others with their refusal. `throws`: the first refusal is thrown. */
  private async allowed(
    keys: readonly GstDocKey[],
    needed: readonly MenuRight[],
    throws = false,
  ): Promise<{ docs: GstDocRow[]; refused: GstDocRefusal[] }> {
    const rows = new Map((await this.store.load(keys)).map((d) => [`${d.gdrId}|${d.accYear}`, d]));
    const rights = await this.store.rightsOn([...rows.values()].map((d) => d.menuId));
    const docs: GstDocRow[] = [];
    const refused: GstDocRefusal[] = [];
    for (const key of keys) {
      const doc = rows.get(`${key.gdrId.toLowerCase()}|${key.accYear}`);
      try {
        if (!doc) {
          gstRefuse(
            C.NOT_FOUND,
            `No document ${key.gdrId} of ${key.accYear} in this company`,
            'gdrId',
          );
        }
        this.store.assertRights(doc, rights, needed);
        docs.push(doc);
      } catch (error) {
        const refusal = throws ? null : refusalOf(error);
        if (!refusal) throw error;
        // A number is not told to a user who may not open its form.
        refused.push({ gdrId: key.gdrId, accYear: key.accYear, docNo: null, ...refusal });
      }
    }
    return { docs, refused };
  }

  /** Not made yet and free to be: else the refusal that says why not. `inFileToo`: typing a number takes it out of its file. */
  private assertStillOpen(
    doc: GstDocRow,
    kind: GstPaper,
    state: PaperState,
    inFileToo = false,
  ): void {
    if (doc.billCancelled) {
      refuseBillCancelled(doc);
    }
    switch (state) {
      case 'NONE':
      case 'NOT_NEEDED':
        return refuseNotNeeded(kind);
      case 'LEFT_OUT':
        return gstRefuse(C.LEFT_OUT, `${doc.docNo} is left out`, 'document');
      case 'BEING_SENT':
        return gstRefuse(C.BEING_SENT, `${doc.docNo} is being sent now`, 'document');
      case 'WAITING':
        // The answer is lost, so the number may be on the portal: the one who has it may type it.
        return inFileToo
          ? undefined
          : gstRefuse(C.BEING_SENT, `${doc.docNo} has no answer from the portal yet`, 'document');
      case 'IN_FILE':
        return inFileToo
          ? undefined
          : gstRefuse(C.IN_FILE, `${doc.docNo} is in a JSON file`, 'document');
      case 'CANCELLED':
      case 'PORTAL_ONLY':
        return kind === 'EINVOICE'
          ? gstRefuse(
              C.CANCELLED_ON_PORTAL,
              `The e-invoice of ${doc.docNo} was cancelled on the portal`,
              'document',
              {
                date: istDayText(doc.eCancelledOn),
              },
            )
          : gstRefuse(C.NOT_MADE, `The e-way bill of ${doc.docNo} was cancelled`, 'ewaybill');
      default:
        if (isMade(state)) {
          const number = (kind === 'EINVOICE' ? doc.irn : doc.ewbNo) ?? '';
          gstRefuse(C.ALREADY_MADE, `It is made already: ${number}`, 'document', { number });
        }
    }
  }

  /** The value in the scanned QR, after it is seen to be of THIS document. */
  private qrValueOf(doc: GstDocRow, text: string, irn: string, gstin: string): string | null {
    const qr = readSignedQr(text);
    if (!qr) {
      gstRefuse(C.QR_NOT_READ, 'This is not the signed QR of an e-invoice', 'signedQr');
    }
    const other =
      qr.irn !== irn ||
      !sameDocNo(qr.docNo, doc.docNo) ||
      (qr.sellerGstin !== '' && qr.sellerGstin !== gstin) ||
      (qr.docDate !== '' && qr.docDate !== doc.docDate) ||
      (doc.partyGstin !== null &&
        qr.buyerGstin !== '' &&
        qr.buyerGstin !== NO_GSTIN &&
        qr.buyerGstin !== doc.partyGstin.toUpperCase());
    if (other) {
      gstRefuse(C.QR_OTHER_BILL, `This QR is of ${qr.docNo}`, 'signedQr', { no: qr.docNo });
    }
    return qr.total;
  }

  /** The unique indexes hold inside one accounting year; a number is one for ever. */
  private async assertNumberFree(
    tx: Tx,
    kind: GstPaper,
    number: string,
    doc: GstDocRow,
  ): Promise<void> {
    const rows =
      kind === 'EINVOICE'
        ? await tx.$queryRaw<{ docNo: string }[]>`
            SELECT g.gdr_doc_no AS "docNo"
              FROM accounts.acc_voucher_doc_einvoice e
              JOIN accounts.acc_voucher_doc_register g ON g.gdr_id = e.gde_gdr_id AND g.gdr_acc_year = e.gde_acc_year
             WHERE e.gde_irn = ${number} AND e.gde_is_deleted = false AND e.gde_gdr_id <> ${doc.gdrId}::uuid LIMIT 1`
        : await tx.$queryRaw<{ docNo: string }[]>`
            SELECT g.gdr_doc_no AS "docNo"
              FROM accounts.acc_voucher_doc_ewaybill w
              JOIN accounts.acc_voucher_doc_register g ON g.gdr_id = w.gdw_gdr_id AND g.gdr_acc_year = w.gdw_acc_year
             WHERE w.gdw_no = ${number} AND w.gdw_is_deleted = false LIMIT 1`;
    if (rows[0]) {
      gstRefuse(
        C.NUMBER_TWICE,
        `This number is on ${rows[0].docNo} already`,
        kind === 'EINVOICE' ? 'irn' : 'number',
        {
          bill: rows[0].docNo,
        },
      );
    }
  }

  /** One step on the trail of the document itself. Its own status does not change. */
  private async trail(
    tx: Tx,
    doc: GstDocRow,
    event: TxnStatusEvent,
    remarks?: string | null,
  ): Promise<void> {
    const status = doc.billCancelled ? 'CANCELLED' : 'POSTED';
    await appendTxnStatusLog(tx, {
      companyId: doc.companyId,
      branchId: doc.branchId,
      accYear: doc.accYear,
      srcModule:
        doc.sourceModule === 'SALES' ? TxnStatusSrcModule.SALES : TxnStatusSrcModule.ACCOUNTS,
      srcDocType: trailTypeOf(doc),
      srcDocId: doc.sourceDocId,
      srcDocRefno: doc.docNo,
      event,
      fromStatus: status,
      toStatus: status,
      changedBy: this.store.userId() ?? DEFAULT_ACTOR,
      deviceId: this.store.deviceId(),
      remarks: remarks ?? null,
    });
  }

  // ── the check ────────────────────────────────────────────────────────────

  private async faultsOf(
    wanted: readonly { doc: GstDocRow; einvoice: boolean; eway: boolean }[],
  ): Promise<
    { doc: GstDocRow; einvoice: boolean; eway: boolean; bill: GstBill; faults: GstFault[] }[]
  > {
    if (wanted.length === 0) {
      return [];
    }
    const docs = wanted.map((w) => w.doc);
    const bills = await this.payloads.load(docs);
    const twins = await this.twinsOf(docs);
    const { digits } = await this.statutory.hsnDigits(docs[0].companyId, istToday());
    const today = istToday();
    return wanted.flatMap((w) => {
      const bill = bills.get(w.doc.gdrId);
      if (!bill) return [];
      const faults = checkBill(bill, {
        einvoice: w.einvoice,
        eway: w.eway,
        today,
        hsnDigits: digits ?? 4,
        twin: twins.get(w.doc.gdrId) ?? null,
        docAgeDays: w.doc.docAgeDays,
      });
      return [{ ...w, bill, faults }];
    });
  }

  /** The same number, kind and year in another branch that files under the same GST number: the portal takes the first only. */
  private async twinsOf(docs: readonly GstDocRow[]): Promise<Map<string, { branch: string }>> {
    const rows = await this.store.prisma.$queryRaw<{ gdrId: string; branch: string }[]>`
      SELECT DISTINCT ON (g.gdr_id) g.gdr_id AS "gdrId", b2.br_name AS "branch"
        FROM unnest(${docs.map((d) => d.gdrId)}::uuid[], ${docs.map((d) => d.accYear)}::text[]) k(id, yr)
        JOIN accounts.acc_voucher_doc_register g ON g.gdr_id = k.id AND g.gdr_acc_year = k.yr AND g.gdr_doc_flow = 'OUTWARD'
        JOIN public.companys c ON c.comp_id = g.gdr_company_id
        JOIN public.branch_master b1 ON b1.br_id = g.gdr_branch_id
        JOIN public.branch_master b2
          ON b2.br_comp_id = g.gdr_company_id AND b2.br_id <> b1.br_id
         AND COALESCE(NULLIF(btrim(b2.br_gstin_no), ''), c.comp_gstin_no) = COALESCE(NULLIF(btrim(b1.br_gstin_no), ''), c.comp_gstin_no)
        JOIN accounts.acc_voucher_doc_register t
          ON t.gdr_company_id = g.gdr_company_id AND t.gdr_branch_id = b2.br_id AND t.gdr_acc_year = g.gdr_acc_year
         AND t.gdr_doc_type = g.gdr_doc_type
         AND t.gdr_doc_no IN (g.gdr_doc_no, upper(g.gdr_doc_no), lower(g.gdr_doc_no))
         AND t.gdr_is_deleted = false AND t.gdr_doc_flow <> 'INWARD'
       ORDER BY g.gdr_id, b2.br_name`;
    return new Map(rows.map((r) => [r.gdrId, { branch: r.branch }]));
  }

  // ── the answer ───────────────────────────────────────────────────────────

  private async payloadOf(doc: GstDocRow, rights: MenuRights): Promise<GstDocumentPayload> {
    const now = new Date();
    const s = statesOf(doc, now);
    const mayWrite = !doc.billCancelled && (await this.sender.sendsFor(doc.branchId));
    // A number still alive on a cancelled bill is the one thing left to put right on it.
    const mayCancel = mayWrite || (doc.billCancelled && (await this.sender.sendsFor(doc.branchId)));
    const einvoiceCan = paperCanOf(s.einvoice, 'EINVOICE', rights, mayWrite);
    const ewaybillCan = paperCanOf(s.ewaybill, 'EWAYBILL', rights, mayWrite);
    einvoiceCan.cancelledByHand = paperCanOf(
      s.einvoice,
      'EINVOICE',
      rights,
      mayCancel,
    ).cancelledByHand;
    ewaybillCan.cancelledByHand = paperCanOf(
      s.ewaybill,
      'EWAYBILL',
      rights,
      mayCancel,
    ).cancelledByHand;
    const live = (env: string | null) => env === 'PRODUCTION';
    const openEinvoice =
      isOpen(s.einvoice) || s.einvoice === 'IN_FILE' || s.einvoice === 'BEING_SENT';
    const extend =
      isMade(s.ewaybill) && doc.validUpto !== null && doc.extendHours !== null
        ? doc.extendHours
        : null;
    return {
      doc: {
        gdrId: doc.gdrId,
        accYear: doc.accYear,
        companyId: doc.companyId,
        branchId: doc.branchId,
        branchName: doc.branchName,
        menuId: doc.menuId,
        typeName: doc.typeName,
        sourceDocId: doc.sourceDocId,
        voucherId: doc.voucherId,
        docNo: doc.docNo,
        docDate: doc.docDate,
        partyId: doc.partyId,
        partyName: doc.partyName,
        partyGstin: doc.partyGstin,
        billValue: doc.billValue.toFixed(2),
        status: doc.billCancelled ? 'CANCELLED' : 'POSTED',
        goods: goodsWayOf(doc),
      },
      einvoice: {
        status: doc.eStatus ?? 'NA',
        state: s.einvoice,
        irn: doc.irn,
        ackNo: doc.ackNo,
        ackOn: iso(doc.ackOn),
        qr: doc.signedQr,
        lastDay: openEinvoice ? doc.lastDay : null,
        daysLeft: openEinvoice && doc.lastDay ? daysBetween(istToday(now), doc.lastDay) : null,
        cancelUntil: isAlive(s.einvoice) ? plusHours(doc.ackOn, doc.einvCancelHours) : null,
        madeVia: doc.eMadeVia,
        environment: doc.eEnvironment,
        amountDiffers: doc.eAmountDiffers ?? false,
        portalValue: doc.ePortalValue?.toFixed(2) ?? null,
        lastCode: doc.eCode,
        lastMessage: doc.eMessage,
        fix: null,
        tries: doc.eTries ?? 0,
        lastTryOn: iso(doc.eLastTry),
        nextTryOn: iso(doc.eNextTry),
        leftReason: doc.eLeftReason,
        cancelledOn: iso(doc.eCancelledOn),
        cancelledVia: doc.eCancelledVia,
        cancelReason: doc.eCancelReason,
        file: doc.eBatchId ? { id: doc.eBatchId } : null,
        line: statusLineOf({
          kind: 'EINVOICE',
          state: s.einvoice,
          test: isTest(doc.eEnvironment),
        }),
        can: einvoiceCan,
      },
      ewaybill: {
        status: doc.wStatus ?? 'NA',
        state: s.ewaybill,
        no: doc.ewbNo,
        madeOn: iso(doc.madeOn),
        validUpto: iso(doc.validUpto),
        extendFrom: extend === null ? null : plusHours(doc.validUpto, -extend),
        extendTo: extend === null ? null : plusHours(doc.validUpto, extend),
        cancelUntil: isAlive(s.ewaybill) ? plusHours(doc.madeOn, doc.ewayCancelHours) : null,
        vehicleNo: doc.vehicleNo,
        transportFilled: doc.hasTransport,
        madeVia: doc.wMadeVia,
        environment: doc.wEnvironment,
        amountDiffers: doc.wAmountDiffers ?? false,
        portalValue: doc.wPortalValue?.toFixed(2) ?? null,
        lastCode: doc.wCode,
        lastMessage: doc.wMessage,
        fix: null,
        tries: doc.wTries ?? 0,
        lastTryOn: iso(doc.wLastTry),
        nextTryOn: iso(doc.wNextTry),
        leftReason: doc.wLeftReason,
        cancelledOn: iso(doc.wCancelledOn),
        cancelledVia: doc.wCancelledVia,
        cancelReason: doc.wCancelReason,
        file: doc.wBatchId ? { id: doc.wBatchId } : null,
        line: statusLineOf({
          kind: 'EWAYBILL',
          state: s.ewaybill,
          test: isTest(doc.wEnvironment),
          validUpto: doc.validUpto ? istClockText(doc.validUpto) : null,
          vehicleNo: doc.vehicleNo,
        }),
        can: ewaybillCan,
      },
      can: docCanOf({
        billCancelled: doc.billCancelled,
        einvoice: s.einvoice,
        ewaybill: s.ewaybill,
        rights,
        einvoiceCan,
        ewaybillCan,
        printable:
          (isMade(s.einvoice) && live(doc.eEnvironment) && !!doc.signedQr) ||
          (isMade(s.ewaybill) && live(doc.wEnvironment)),
      }),
    };
  }
}

// ── small parts ──────────────────────────────────────────────────────────────

export function statesOf(doc: GstDocRow, now: Date = new Date()): States {
  return {
    einvoice: einvoiceStateOf(
      {
        status: doc.eStatus,
        byHand: doc.eMadeVia === 'HAND',
        nextTryOn: doc.eNextTry,
        askFirst: doc.eAskFirst ?? false,
        claimUpto: doc.eClaimUpto,
      },
      { billCancelled: doc.billCancelled, never: doc.neverEinvoice, lastDay: doc.lastDay },
      now,
      istToday(now),
    ),
    ewaybill: ewayStateOf(
      {
        status: doc.wStatus,
        byHand: doc.wMadeVia === 'HAND',
        nextTryOn: doc.wNextTry,
        askFirst: doc.wAskFirst ?? false,
        claimUpto: doc.wClaimUpto,
        validUpto: doc.validUpto,
      },
      { billCancelled: doc.billCancelled, never: doc.neverEway },
      now,
      istToday,
    ),
  };
}

/** Why a document is not in the check: the first word that holds it. */
function skipped(doc: GstDocRow, s: States): GstDocRefusal {
  const has = (...states: PaperState[]) =>
    states.includes(s.einvoice) || states.includes(s.ewaybill);
  const [code, message, params]: [string, string, Record<string, string>?] = doc.billCancelled
    ? [C.BILL_CANCELLED, `${doc.docNo} is cancelled`, { bill: doc.docNo }]
    : has('BEING_SENT', 'WAITING')
      ? [C.BEING_SENT, `${doc.docNo} is being sent`]
      : has('IN_FILE')
        ? [C.IN_FILE, `${doc.docNo} is in a JSON file`]
        : has('LEFT_OUT')
          ? [C.LEFT_OUT, `${doc.docNo} is left out`]
          : has('PORTAL_ONLY')
            ? [
                C.CANCELLED_ON_PORTAL,
                `${doc.docNo} was cancelled on the portal`,
                { date: istDayText(doc.eCancelledOn) },
              ]
            : isMade(s.einvoice) || isMade(s.ewaybill)
              ? [
                  C.ALREADY_MADE,
                  `${doc.docNo} is made already`,
                  { number: doc.irn ?? doc.ewbNo ?? '' },
                ]
              : [C.NOT_NEEDED, `${doc.docNo} needs neither`];
  return {
    gdrId: doc.gdrId,
    accYear: doc.accYear,
    docNo: doc.docNo,
    code,
    message,
    ...(params ? { params } : {}),
  };
}

function refuseNotNeeded(kind: GstPaper): never {
  return kind === 'EINVOICE'
    ? gstRefuse(C.NOT_NEEDED, 'This document does not need an e-invoice', 'einvoice')
    : gstRefuse(C.NOT_NEEDED, 'This document does not need an e-way bill', 'ewaybill');
}

function refuseBillCancelled(doc: GstDocRow): never {
  return gstRefuse(C.BILL_CANCELLED, `${doc.docNo} is cancelled`, 'document', { bill: doc.docNo });
}

function sellerOf(doc: GstDocRow): string {
  if (!doc.sellerGstin) {
    gstRefuse(C.NO_GSTIN, 'Neither the branch nor the company has a GST number', 'branchId');
  }
  return doc.sellerGstin.toUpperCase();
}

/** Not before the document's day (or before the number was made), and not in the future. */
function assertMoment(doc: GstDocRow, at: Date, field: string, after: readonly Date[] = []): void {
  if (istToday(at) < doc.docDate || after.some((d) => at < d)) {
    gstRefuse(
      C.DATE_BEFORE_BILL,
      `${field} is before the bill date ${doc.docDate}, or before the number was made`,
      field,
      {
        date: dayText(doc.docDate),
      },
    );
  }
  if (at.getTime() > Date.now() + CLOCK_SLACK_MS) {
    gstRefuse(C.DATE_FUTURE, `${field} is in the future`, field);
  }
}

/** Two users typed the same number in the same second. */
async function uniqueAsRefusal(doc: GstDocRow, write: () => Promise<number>): Promise<void> {
  try {
    await write();
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      gstRefuse(
        C.NUMBER_TWICE,
        `The number typed for ${doc.docNo} is on another bill already`,
        'document',
        {
          bill: 'another bill',
        },
      );
    }
    throw error;
  }
}

function trailTypeOf(doc: GstDocRow): TxnStatusDocType {
  switch (doc.menuId) {
    case 12:
      return TxnStatusDocType.SALE_BILL;
    case 13:
      return TxnStatusDocType.SALE_RETURN;
    case 182:
      return TxnStatusDocType.DELIVERY_CHALLAN;
    case 251:
      return TxnStatusDocType.DC_RETURN;
    case 277:
      return TxnStatusDocType.EXPENSE;
    default:
      return TxnStatusDocType.JOURNAL;
  }
}

function uniqueKeys(keys: readonly GstDocKey[]): GstDocKey[] {
  return [
    ...new Map(
      keys.map((k) => [
        `${k.gdrId.toLowerCase()}|${k.accYear}`,
        { gdrId: k.gdrId.toLowerCase(), accYear: k.accYear },
      ]),
    ).values(),
  ];
}

/** "Sales Bill bil00984": the words of a refusal fit all kinds. */
const nameOf = (doc: GstDocRow): string => `${doc.typeName} ${doc.docNo}`;

const isTest = (environment: string | null): boolean => environment === 'SANDBOX';

function goodsWayOf(doc: GstDocRow): 'OUT' | 'IN' | null {
  if (doc.neverEway) return null;
  return doc.docFlow === 'INWARD' || doc.tranNature === 'SALES_RETURN' ? 'IN' : 'OUT';
}

const iso = (d: Date | null): string | null => d?.toISOString() ?? null;
const plusHours = (d: Date | null, hours: number | null): string | null =>
  d === null || hours === null ? null : new Date(d.getTime() + hours * HOUR_MS).toISOString();
