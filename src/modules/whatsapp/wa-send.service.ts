import { Injectable, Logger } from '@nestjs/common';
import { Prisma, type WaConnection } from '@prisma/client';
import {
  appendTxnStatusLog,
  TxnStatusDocType,
  TxnStatusEvent,
  TxnStatusNotifyChannel,
  TxnStatusSrcModule,
} from 'src/common/txn-status-log/txn-status-log.helper';
import { isUniqueConstraintError } from 'src/common/utils/module-service.utils';
import { PrintRenderService } from '../settings/print-render/print-render.service';
import { AppSettingValueService } from '../settings/appSettings/app-setting-value.service';
import { printBeforeEinvoice } from '../sales/posting/print-before-einvoice';
import {
  dmy,
  inr,
  pdfName,
  readDocFacts,
  readParty,
  type PartyFacts,
  shopPhone,
  templateParams,
  type DocFacts,
} from './wa-doc-facts';
import { isStopped } from './wa-consent';
import { WaRelayError, waRefuse } from './wa-errors';
import { pickLanguage, type TemplateMirror } from './wa-language';
import { choosePhone, phoneCandidates, readPhone, type PhoneChoice } from './wa-phone';
import { WaRelayClient } from './wa-relay.client';
import { WaSettingsService, type WaSettings } from './wa-settings.service';
import { WaStore, type WaActor } from './wa-store.service';
import {
  WA_CODES,
  WA_PDF_MAX_BYTES,
  WA_POPUP_PHONE_MARK,
  WA_REVISION_MARK,
  WA_SYNC_ANSWER_MS,
  WA_TEMPLATE_OF_KIND,
  waOfferMetaCode,
  type WaDocType,
  type WaKind,
  type WaPhoneSource,
  type WaSrcDocType,
  type WaStatus,
  type WaTrigger,
} from './wa.constants';

/** What a send answers (§5.3 /messages/send, /connection/test, /messages/retry). */
export interface WaSendOutcome {
  wmlId: string;
  accYear: string;
  status: WaStatus;
  phone: string | null;
  phoneSource: WaPhoneSource | null;
  templateName: string | null;
  lang: string | null;
  langNote: string | null;
  errorCode: string | null;
  errorText: string | null;
}

/** The document of a log row, as its wml_src_* columns name it. */
export interface SourceRef {
  docType: WaSrcDocType;
  docId: string;
  accYear: string;
  refno: string;
}

/** A log row written (SENDING, SKIPPED or FAILED) and what step 7–9 need to finish it. */
export interface PreparedSend {
  wmlId: string;
  accYear: string;
  companyId: string;
  branchId: string | null;
  kind: WaKind;
  trigger: WaTrigger;
  status: WaStatus;
  phone: string | null;
  phoneSource: WaPhoneSource | null;
  templateName: string;
  lang: string | null;
  langNote: string | null;
  errorCode: string | null;
  errorText: string | null;
  params: Record<string, string>;
  /** Null for a template without a DOCUMENT header (the test, a coupon). */
  pdf: { purposeCode: string; docId: string | null; docAccYear: string | null; params: Record<string, unknown>; filename: string } | null;
  doc: DocFacts | null;
  /** What the log row is about when it is no posted document: a coupon. It has no status steps. */
  src?: SourceRef | null;
  /** The value of the Copy code button (a coupon). */
  couponCode?: string;
  /** Whose STOP date counts besides the number's own. None for a test and for the walk-in customer. */
  stopPartyId?: string | null;
  actor: WaActor;
  /**
   * A document row written FAILED inside the caller's transaction (a retry):
   * its WHATSAPP_FAILED step is filed by `deliver`, after that commit.
   */
  pendingStep?: boolean;
}

/** What prepareDocument answers when a post sends nothing and logs nothing. */
export type NothingSent =
  | { notConnected: true; fallbackClickToChat: boolean }
  /** A bill without a number: most walk-in bills, so nobody is told. */
  | { noNumber: true };

/** To whom a document would go. */
export interface DocTarget {
  party: PartyFacts | null;
  walkIn: boolean;
  partyName: string | null;
  choice: PhoneChoice;
  /** Whose STOP date counts besides the number's own. */
  stopPartyId: string | null;
}

/** What one txn_status_log step of a send needs. */
type StepInput = Pick<PreparedSend, 'wmlId' | 'templateName' | 'lang' | 'phone' | 'errorCode' | 'errorText' | 'doc' | 'actor'>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** wml_error_text; the user reads the words of WA_OPTED_OUT. */
const STOPPED = 'This customer or number typed STOP';

/** A status step may wait for an edit or a cancel of the same bill to finish. */
const STEP_TX = { maxWait: 10_000, timeout: 30_000 };

/** The poller / sweeper as the actor of a step it files. */
const SYSTEM_ACTOR: WaActor = { userId: null, userName: 'SYSTEM', deviceId: null, branchId: null };

export interface RowInput {
  accYear: string;
  companyId: string;
  branchId: string | null;
  kind: WaKind;
  trigger: WaTrigger;
  batchId?: string | null;
  doc?: DocFacts | null;
  /** Default: the document. */
  src?: SourceRef | null;
  partyId: string | null;
  partyName: string | null;
  asOn?: string | null;
  phone: string | null;
  phoneSource: WaPhoneSource | null;
  templateName: string;
  langWanted: string | null;
  langSent: string | null;
  langNote: string | null;
  params: Record<string, string> | null;
  status: WaStatus;
  errorCode?: string | null;
  errorText?: string | null;
  tryNo?: number;
  retryOf?: string | null;
  gapOverride?: boolean;
  overrideReason?: string | null;
  /** Review S5 — the number was typed in the send popup (recorded in wml_params, WA_POPUP_PHONE_MARK). */
  popupPhone?: boolean;
  settings: WaSettings;
  actor: WaActor;
}

/**
 * Plan §5.2 — the ONE send path for ON_POST, MANUAL, RETRY and TEST (a Sales Bill, a Sales
 * Order and the test; BULK reminders come later):
 * connection → document → number → consent → language → log row (steps 1–6,
 * `prepare*`), then PDF → relay → status step (7–9, `deliver`).
 *
 * Offline = fail at once (Q12): no queue, no HELD. A relay that cannot be
 * reached makes the row FAILED WA_RELAY_UNREACHABLE and the operator resends
 * from the log. ON_POST runs 7–9 after the post's response, so a send can never
 * hold up, block or roll back the post.
 */
@Injectable()
export class WaSendService {
  private readonly logger = new Logger(WaSendService.name);
  /** wml_ids this process is delivering right now: the SENDING sweeper leaves them alone. */
  readonly inFlight = new Set<string>();

  constructor(
    private readonly store: WaStore,
    private readonly settings: WaSettingsService,
    private readonly relay: WaRelayClient,
    private readonly print: PrintRenderService,
    private readonly appSettings: AppSettingValueService,
  ) {}

  // ═════════════════════════════════════════════════════════════════════════
  //  Steps 1–6
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * A Sales Bill or a Sales Order. NothingSent (ON_POST only): this company is not CONNECTED, or the bill has no
   * number. By hand, a bill without a usable number is refused, as the box asks for one; an order is logged SKIPPED.
   *
   * `bodyPhone` is a number typed in the send popup (MANUAL), or the popup number
   * a RETRY carries over (review S5): it goes before the master numbers. `tx`
   * (a retry) writes the log row inside the caller's transaction.
   */
  async prepareDocument(
    p: {
      companyId: string;
      docType: WaDocType;
      docId: string;
      docAccYear: string;
      trigger: WaTrigger;
      bodyPhone?: string | null;
      lang?: string | null;
      /** Send a bill although its e-invoice is not made yet. */
      confirmWithoutIrn?: boolean;
      tryNo?: number;
      retryOf?: string | null;
      actor: WaActor;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<PreparedSend | NothingSent> {
    const onPost = p.trigger === 'ON_POST';
    const settings = await this.settings.read(p.companyId);
    // 1 · connection
    const conn = await this.store.row(p.companyId);
    if (this.store.offlineSite() || !conn || conn.wacState !== 'CONNECTED') {
      if (onPost) {
        return { notConnected: true, fallbackClickToChat: settings.fallbackClickToChat };
      }
      this.store.assertMainServer();
      this.refuseNotConnected(conn);
    }
    // 2 · document
    const doc = await readDocFacts(this.store.prisma, {
      companyId: p.companyId,
      docType: p.docType,
      docId: p.docId,
      accYear: p.docAccYear,
    });
    if (doc.cancelled) {
      waRefuse(WA_CODES.DOC_CANCELLED, `${doc.refno} is cancelled, so it is not sent`, 'docId');
    }
    if (!doc.posted) {
      waRefuse(WA_CODES.DOC_NOT_POSTED, `${doc.refno || doc.docId} is ${doc.status}: only a posted document is sent`, 'docId');
    }
    const kind = doc.kind;
    const templateName = WA_TEMPLATE_OF_KIND[kind];
    const isBill = doc.docType === 'SALE_BILL';
    // 3 · number
    if (p.bodyPhone && !readPhone(p.bodyPhone).ok) {
      waRefuse(WA_CODES.BAD_NUMBER, `${p.bodyPhone} is not a full mobile number`, 'phone');
    }
    const { party, walkIn, partyName, choice, stopPartyId } = await this.target(doc, p.bodyPhone);
    // By hand, STOP comes before a missing or wrong number: another number would not help a customer who asked for none.
    if (!onPost && !choice.ok && stopPartyId && (await isStopped(tx ?? this.store.prisma, p.companyId, null, stopPartyId))) {
      waRefuse(WA_CODES.OPTED_OUT, STOPPED, 'docId');
    }
    if (isBill && (!doc.partyId || (!choice.ok && choice.code === WA_CODES.NO_NUMBER))) {
      // A log row needs the party (ck_wml_party).
      if (onPost) return { noNumber: true };
      waRefuse(WA_CODES.NO_NUMBER, doc.partyId ? `${doc.refno} has no mobile number` : `${doc.refno} has no customer`, 'phone');
    }
    const accYear = await this.store.accYearOn(p.companyId, this.store.istToday());
    const base = {
      accYear,
      companyId: p.companyId,
      branchId: doc.branchId,
      kind,
      trigger: p.trigger,
      doc,
      partyId: doc.partyId,
      partyName,
      templateName,
      tryNo: p.tryNo,
      retryOf: p.retryOf ?? null,
      settings,
      actor: p.actor,
    };
    if (!choice.ok) {
      if (isBill && !onPost) {
        waRefuse(WA_CODES.BAD_NUMBER, `Not a mobile number (${choice.tried.join(', ')})`, 'phone');
      }
      return this.writeSkipOrFail({
        ...base,
        status: 'SKIPPED',
        errorCode: choice.code,
        errorText:
          choice.code === WA_CODES.NO_NUMBER
            ? walkIn
              ? 'Walk-in: no number typed on the document'
              : 'No mobile number on the customer or the document'
            : `Not a mobile number (${choice.tried.join(', ')})`,
      }, tx);
    }
    // A popup number is validated above and goes first, so TYPED + bodyPhone = the popup's.
    const popupPhone = choice.source === 'TYPED' && !!p.bodyPhone;
    // 4 · consent
    if (await isStopped(tx ?? this.store.prisma, p.companyId, choice.phone, stopPartyId)) {
      if (!onPost) {
        waRefuse(WA_CODES.OPTED_OUT, STOPPED, popupPhone ? 'phone' : 'docId');
      }
      return this.writeSkipOrFail({
        ...base,
        phone: choice.phone,
        phoneSource: choice.source,
        popupPhone,
        status: 'SKIPPED',
        errorCode: WA_CODES.OPTED_OUT,
        errorText: STOPPED,
      }, tx);
    }
    if (await this.einvoiceStop(doc, tx)) {
      if (!onPost) {
        waRefuse(WA_CODES.EINVOICE_STOP, `The e-invoice of ${doc.refno} is not made yet, and the setting stops sending without it`, 'docId');
      }
      return this.writeSkipOrFail({
        ...base,
        phone: choice.phone,
        phoneSource: choice.source,
        popupPhone,
        status: 'SKIPPED',
        errorCode: WA_CODES.EINVOICE_STOP,
        errorText: 'The e-invoice (IRN) is not made yet, and the setting stops sending without it',
      }, tx);
    }
    if (doc.einvoicePending && !p.confirmWithoutIrn) {
      if (!onPost) {
        waRefuse(WA_CODES.EINVOICE_PENDING, `The e-invoice of ${doc.refno} is not made yet: send confirmWithoutIrn: true to send it without`, 'confirmWithoutIrn');
      }
      return this.writeSkipOrFail({
        ...base,
        phone: choice.phone,
        phoneSource: choice.source,
        popupPhone,
        status: 'SKIPPED',
        errorCode: WA_CODES.EINVOICE_PENDING,
        errorText: 'The e-invoice (IRN) is not made yet',
      }, tx);
    }
    // 5 · language
    const templates = await this.store.templates(p.companyId);
    const pick = pickLanguage({
      templateName,
      requested: p.lang,
      partyLang: walkIn ? null : party?.lang,
      companyDefault: settings.defaultLanguage,
      templates,
    });
    if (!pick.ok) {
      return this.writeSkipOrFail({
        ...base,
        phone: choice.phone,
        phoneSource: choice.source,
        popupPhone,
        langWanted: pick.wanted,
        status: 'FAILED',
        errorCode: pick.code,
        errorText: pick.note,
      }, tx);
    }
    // 6 · the row
    const params = await this.docParams(doc, pick.template, partyName);
    const prepared = await this.writeRow({
      ...base,
      phone: choice.phone,
      phoneSource: choice.source,
      popupPhone,
      langWanted: pick.wanted,
      langSent: pick.lang,
      langNote: pick.note,
      params,
      status: 'SENDING',
    }, tx);
    prepared.stopPartyId = stopPartyId;
    prepared.pdf =
      pick.template.headerKind === 'DOCUMENT'
        ? {
            purposeCode: doc.printPurposeCode,
            docId: doc.docId,
            docAccYear: doc.accYear,
            params: {},
            filename: pdfName(isBill ? 'Bill' : 'Order', doc.refno),
          }
        : null;
    return prepared;
  }

  /** 307 F07 — VK's test text (nex_test_v1, no document) to a typed number, in the company's language, else English. `tx`: a retry's transaction. */
  async prepareTest(
    p: { companyId: string; phone: string; tryNo?: number; retryOf?: string | null; actor: WaActor },
    tx?: Prisma.TransactionClient,
  ): Promise<PreparedSend> {
    const conn = await this.store.row(p.companyId);
    if (!conn || conn.wacState !== 'CONNECTED') this.refuseNotConnected(conn);
    const v = readPhone(p.phone);
    if (!v.ok) {
      waRefuse(WA_CODES.BAD_NUMBER, `${p.phone} is not a full mobile number`, 'phone');
    }
    if (await isStopped(tx ?? this.store.prisma, p.companyId, v.phone, null)) {
      waRefuse(WA_CODES.OPTED_OUT, STOPPED, 'phone');
    }
    const settings = await this.settings.read(p.companyId);
    const templateName = WA_TEMPLATE_OF_KIND.TEST;
    const accYear = await this.store.accYearOn(p.companyId, this.store.istToday());
    const base = {
      accYear,
      companyId: p.companyId,
      branchId: p.actor.branchId,
      kind: 'TEST' as const,
      trigger: (p.retryOf ? 'RETRY' : 'TEST') as WaTrigger,
      partyId: null,
      partyName: null,
      phone: v.phone,
      phoneSource: 'TYPED' as const,
      templateName,
      tryNo: p.tryNo,
      retryOf: p.retryOf ?? null,
      settings,
      actor: p.actor,
    };
    const pick = pickLanguage({
      templateName,
      companyDefault: settings.defaultLanguage,
      templates: await this.store.templates(p.companyId),
    });
    if (!pick.ok) {
      return this.writeSkipOrFail({ ...base, langWanted: pick.wanted, status: 'FAILED', errorCode: pick.code, errorText: pick.note }, tx);
    }
    return this.writeRow({ ...base, langWanted: pick.wanted, langSent: pick.lang, langNote: pick.note, params: {}, status: 'SENDING' }, tx);
  }

  /** The shop does not print a bill that waits for its e-invoice (sales.print_before_einvoice = STOP): then it is not sent either. */
  async einvoiceStop(doc: DocFacts, tx?: Prisma.TransactionClient): Promise<boolean> {
    if (!doc.einvoicePending || !doc.einvoice) return false;
    return (await printBeforeEinvoice(this.appSettings, doc, doc.einvoice, tx ?? this.store.prisma)) === 'STOP';
  }

  private refuseNotConnected(conn: WaConnection | null): never {
    if (!conn) {
      waRefuse(WA_CODES.NOT_ACTIVATED, 'WhatsApp is not activated for this company', 'companyId');
    }
    waRefuse(
      WA_CODES.NOT_CONNECTED,
      `This company's WhatsApp is ${conn.wacState}, not CONNECTED: use the chat button instead`,
      'companyId',
      { state: conn.wacState },
    );
  }

  /** Step 3: the customer and the number, for a send and for the screen that shows them first. */
  async target(doc: DocFacts, bodyPhone?: string | null): Promise<DocTarget> {
    const party = doc.partyId ? await readParty(this.store.prisma, doc.partyId) : null;
    const walkIn = await this.isWalkIn(doc);
    return {
      party,
      walkIn,
      partyName: (walkIn ? doc.docPartyName : null) || party?.name || doc.docPartyName || null,
      choice: choosePhone(phoneCandidates({ ledger: party, docPhone: doc.docPhone, bodyPhone, walkIn })),
      stopPartyId: walkIn ? null : (party?.partyId ?? null),
    };
  }

  /** Q4 — the sales default customer is the walk-in: only typed numbers. A bill: the one of the PC it was made on. */
  private async isWalkIn(doc: DocFacts): Promise<boolean> {
    if (!doc.partyId || doc.docType === 'RECEIPT') return false;
    const effective = await this.appSettings.resolveEffective({
      companyId: doc.companyId,
      branchId: doc.branchId,
      ...(doc.docType === 'SALE_BILL' ? { deviceId: doc.deviceId ?? undefined } : {}),
    });
    const walkIn = (effective.find((i) => i.asdKey === 'sales.default_customer_id')?.value ?? '').trim();
    return walkIn !== '' && walkIn.toLowerCase() === doc.partyId.toLowerCase();
  }

  /** §4.3: customer_name, branch_phone and nex_bill_v1 bill_no, bill_date, bill_amount / nex_order_confirm_v1 order_…; only the template's own go. */
  private async docParams(doc: DocFacts, template: TemplateMirror, partyName: string | null): Promise<Record<string, string>> {
    const phone = await shopPhone(this.store.prisma, doc.companyId, doc.branchId);
    const what = doc.docType === 'SALE_BILL' ? 'bill' : 'order';
    return templateParams(template.params, {
      customer_name: partyName ?? 'Customer',
      branch_phone: phone ?? 'our shop number',
      [`${what}_no`]: doc.refno,
      [`${what}_date`]: dmy(doc.date),
      [`${what}_amount`]: inr(doc.amount),
    });
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  The log row
  // ═════════════════════════════════════════════════════════════════════════

  private async writeSkipOrFail(
    input: Omit<RowInput, 'phone' | 'phoneSource' | 'langWanted' | 'langSent' | 'langNote' | 'params'> &
      Partial<Pick<RowInput, 'phone' | 'phoneSource' | 'langWanted' | 'langSent' | 'langNote' | 'params'>>,
    tx?: Prisma.TransactionClient,
  ): Promise<PreparedSend> {
    return this.writeRow(
      {
        phone: null,
        phoneSource: null,
        langWanted: null,
        langSent: null,
        langNote: null,
        params: null,
        ...input,
      },
      tx,
    );
  }

  /** The one insert into the log. A coupon's row has no wml_sending_on until it goes to the relay (WaOfferService.claim). */
  async writeRow(r: RowInput, tx?: Prisma.TransactionClient): Promise<PreparedSend> {
    const client = tx ?? this.store.prisma;
    const now = new Date();
    // wml_params = the template values sent, plus the marks: the popup number (S5), the revision of a bill. Never sent to the relay.
    const marks = {
      ...(r.popupPhone ? { [WA_POPUP_PHONE_MARK]: true } : {}),
      ...(r.params && r.doc?.revision !== undefined ? { [WA_REVISION_MARK]: r.doc.revision } : {}),
    };
    const stored = Object.keys(marks).length > 0 ? { ...(r.params ?? {}), ...marks } : r.params;
    const src = r.src ?? r.doc;
    let created: { wmlId: string; wmlAccYear: string };
    try {
      created = await client.waMessageLog.create({
        data: {
          wmlAccYear: r.accYear,
          wmlCompanyId: r.companyId,
          wmlBranchId: r.branchId,
          wmlKind: r.kind,
          wmlTrigger: r.trigger,
          wmlBatchId: r.batchId ?? null,
          wmlSrcDocType: src?.docType ?? null,
          wmlSrcDocId: src?.docId ?? null,
          wmlSrcAccYear: src?.accYear ?? null,
          wmlSrcDocRefno: src?.refno?.slice(0, 100) || null,
          wmlVchrTypeId: r.doc?.vchrTypeId ?? null,
          wmlPartyId: r.partyId,
          wmlPartyName: r.partyName?.slice(0, 150) ?? null,
          wmlAsOn: r.asOn ? new Date(`${r.asOn}T00:00:00Z`) : null,
          wmlPhone: r.phone?.slice(0, 16) ?? null,
          wmlPhoneSource: r.phoneSource,
          wmlTemplateName: r.templateName,
          wmlLangWanted: r.langWanted,
          wmlLangSent: r.langSent,
          wmlLangNote: r.langNote?.slice(0, 120) ?? null,
          wmlParams: stored === null ? Prisma.JsonNull : (stored as Prisma.InputJsonValue),
          wmlStatus: r.status,
          wmlSendingOn: r.status === 'SENDING' && r.kind !== 'COUPON' ? now : null,
          wmlFailedOn: r.status === 'FAILED' ? now : null,
          wmlErrorCode: r.errorCode ?? null,
          wmlErrorText: r.errorText?.slice(0, 300) ?? null,
          wmlTryNo: r.tryNo ?? 1,
          wmlRetryOf: r.retryOf ?? null,
          wmlGapOverride: r.gapOverride ?? false,
          wmlOverrideReason: r.overrideReason?.slice(0, 200) ?? null,
          wmlCostRate: r.kind === 'COUPON' ? r.settings.ratePerOffer : r.settings.ratePerMessage,
          wmlCostGstPct: r.settings.rateGstPercent,
          wmlDeviceId: r.actor.deviceId,
          wmlUserId: r.actor.userId,
          wmlUserName: r.actor.userName,
          wmlCreatedOn: now,
          wmlCreatedBy: r.actor.userName,
        },
        select: { wmlId: true, wmlAccYear: true },
      });
    } catch (error) {
      // Review N8 — say which document lost its log row (an ON_POST caller swallows the throw).
      // The number of a coupon is as good as money: never in the server's log.
      const refno = r.kind === 'COUPON' ? '' : ` (${src?.refno || 'no refno'})`;
      const what = src ? `${src.docType} ${src.docId}${refno}` : `${r.kind} to ${r.phone ?? '-'}`;
      this.logger.error(
        `WhatsApp log row NOT written for ${what}, company ${r.companyId}, log year ${r.accYear}: ${String(error).slice(0, 300)}. ` +
          `A year with no fiscal year row usually lacks its partition too: ensure_acc_year_partitions('${r.accYear}').`,
      );
      throw error;
    }
    const prepared: PreparedSend = {
      wmlId: created.wmlId,
      accYear: created.wmlAccYear,
      companyId: r.companyId,
      branchId: r.branchId,
      kind: r.kind,
      trigger: r.trigger,
      status: r.status,
      phone: r.phone,
      phoneSource: r.phoneSource,
      templateName: r.templateName,
      lang: r.langSent,
      langNote: r.langNote,
      errorCode: r.errorCode ?? null,
      errorText: r.errorText ?? null,
      params: r.params ?? {},
      pdf: null,
      doc: r.doc ?? null,
      src: r.src ?? null,
      actor: r.actor,
    };
    // A FAILED-before-the-relay document send still files its status step
    // (inside a caller's transaction: by `deliver`, after the commit).
    if (r.status === 'FAILED' && r.doc) {
      if (tx) prepared.pendingStep = true;
      else await this.statusStep(prepared, 'FAILED');
    }
    return prepared;
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  Steps 7–9
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * PDF → relay → row → status step. Never throws: the outcome is the row.
   *
   * STOP is looked up here for every message, as the last thing before the relay call: no other code calls relay.send.
   * `lastCheck` (a coupon) runs right before that and stops the send with a reason. Once a coupon was given to the
   * relay, only a clear answer fails it: anything else leaves it SENDING, for the event poll or the sweeper. An order or
   * a test without a clear answer is FAILED WA_MAYBE_SENT.
   */
  async deliver(
    p: PreparedSend,
    lastCheck?: () => Promise<{ code: string; text: string } | null>,
  ): Promise<WaSendOutcome> {
    if (p.status !== 'SENDING') {
      if (p.pendingStep) {
        p.pendingStep = false;
        await this.statusStep(p, 'FAILED');
      }
      return this.outcome(p);
    }
    this.inFlight.add(p.wmlId);
    let mayHaveGone = false;
    try {
      const conn = await this.store.row(p.companyId);
      if (!conn || conn.wacState !== 'CONNECTED') {
        return await this.fail(p, WA_CODES.NOT_CONNECTED, `WhatsApp is ${conn?.wacState ?? 'not activated'}, not CONNECTED`);
      }
      // 7 · PDF
      let pdf: { bytes: Buffer; filename: string } | null = null;
      if (p.pdf) {
        const rendered = await this.print.renderForWhatsApp({
          purposeCode: p.pdf.purposeCode,
          context: {
            companyId: p.companyId,
            branchId: p.branchId,
            accYear: p.pdf.docAccYear,
            docId: p.pdf.docId,
            userId: p.actor.userId,
            deviceId: null,
          },
          params: p.pdf.params,
        });
        if (!rendered.ok) {
          return await this.fail(
            p,
            rendered.reason === 'NO_DESIGN' ? WA_CODES.PDF_NO_DESIGN : WA_CODES.PDF_FAILED,
            rendered.message,
          );
        }
        await this.store.prisma.$executeRaw`
          UPDATE public.wa_message_log
             SET wml_pdf_version_id = ${rendered.versionId}::uuid, wml_pdf_bytes = ${rendered.bytes.length}::int,
                 wml_pdf_filename = ${p.pdf.filename}, wml_modified_on = now()
           WHERE wml_id = ${p.wmlId}::uuid AND wml_acc_year = ${p.accYear}::bpchar`;
        if (rendered.bytes.length > WA_PDF_MAX_BYTES) {
          return await this.fail(p, WA_CODES.PDF_TOO_BIG, `The PDF is ${rendered.bytes.length} bytes, over 10 MB`);
        }
        pdf = { bytes: rendered.bytes, filename: p.pdf.filename };
      }
      // 8 · relay
      let key: string;
      try {
        key = this.store.keyOf(conn);
      } catch {
        return await this.fail(p, WA_CODES.KEY_MISSING, 'The WhatsApp key cannot be read on this server (WA_CRED_KEY)');
      }
      const block = (await lastCheck?.()) ?? (await this.billMoved(p.doc));
      if (block) return await this.fail(p, block.code, block.text);
      if (await isStopped(this.store.prisma, p.companyId, p.phone, p.stopPartyId ?? null)) {
        return await this.fail(p, WA_CODES.OPTED_OUT, STOPPED);
      }
      mayHaveGone = true;
      try {
        const res = await this.relay.send(
          conn.wacRelayUrl,
          key,
          {
            clientRef: p.wmlId,
            to: p.phone ?? '',
            templateName: p.templateName,
            lang: p.lang ?? 'en',
            params: p.params,
            ...(pdf ? { documentFilename: pdf.filename } : {}),
            ...(p.couponCode ? { couponCode: p.couponCode } : {}),
          },
          pdf,
        );
        const acceptedAt = new Date(res.acceptedAt ?? Date.now());
        await this.store.prisma.$executeRaw`
          UPDATE public.wa_message_log
             SET wml_status = CASE WHEN wml_status = 'SENDING' THEN 'SENT' ELSE wml_status END,
                 wml_sent_on = COALESCE(wml_sent_on, ${acceptedAt}),
                 wml_meta_message_id = ${res.wamid ? res.wamid.slice(0, 128) : null},
                 wml_relay_msg_id = ${res.relayMsgId ?? null}::uuid,
                 wml_modified_on = now()
           WHERE wml_id = ${p.wmlId}::uuid AND wml_acc_year = ${p.accYear}::bpchar`;
        p.status = 'SENT';
        await this.statusStep(p, 'SENT');
        await this.store.fastPoll(p.companyId);
        return this.outcome(p);
      } catch (error) {
        if (error instanceof WaRelayError && (error.unconfirmed || (p.kind === 'COUPON' && error.maybeSent))) {
          // Review S3 — the relay could not confirm in time: the message may have
          // gone. Not FAILED (no "No internet", no retry while it is SENDING): the
          // event poll settles the row by its clientRef (= wml_id), or the sweeper
          // fails it (WA_MAYBE_SENT, a coupon WA_OFFER_NOT_SURE) after 10 minutes.
          this.logger.warn(`WhatsApp send ${p.wmlId}: the relay has not confirmed it yet (left SENDING)`);
          const relayMsgId = error.relay.relayMsgId && UUID.test(error.relay.relayMsgId) ? error.relay.relayMsgId : null;
          if (relayMsgId) {
            await this.store.prisma.$executeRaw`
              UPDATE public.wa_message_log
                 SET wml_relay_msg_id = COALESCE(wml_relay_msg_id, ${relayMsgId}::uuid), wml_modified_on = now()
               WHERE wml_id = ${p.wmlId}::uuid AND wml_acc_year = ${p.accYear}::bpchar`;
          }
          await this.store.fastPoll(p.companyId);
          return this.outcome(p);
        }
        if (error instanceof WaRelayError) {
          if (error.maybeSent) {
            await this.store.fastPoll(p.companyId);
            return await this.fail(p, WA_CODES.MAYBE_SENT, error.message);
          }
          // A clear refusal: it did not go. (A coupon stays open whatever breaks from here: the relay is asked about it.)
          mayHaveGone = p.kind === 'COUPON';
          await this.store.noteRelayError(conn, error, p.actor.userName);
          const metaCode = error.relay.metaCode ?? null;
          const code = p.kind === 'COUPON' && metaCode !== null ? waOfferMetaCode(metaCode) : error.waCode;
          return await this.fail(p, code, error.message, metaCode);
        }
        throw error;
      }
    } catch (error) {
      this.logger.error(`WhatsApp send ${p.wmlId} broke: ${error instanceof Error ? error.stack : String(error)}`);
      if ((p.status as WaStatus) === 'SENT' || (mayHaveGone && p.kind === 'COUPON')) return this.outcome(p);
      return this.fail(p, mayHaveGone ? WA_CODES.MAYBE_SENT : WA_CODES.RELAY_ERROR, `The send stopped on a server error: ${String(error).slice(0, 200)}`).catch(() =>
        this.outcome(p),
      );
    } finally {
      this.inFlight.delete(p.wmlId);
    }
  }

  /**
   * A bill edited, cancelled or voided since its message was prepared, looked up after the PDF: what was prepared (the
   * amount, the customer's number, the revision of the log row) is not this bill any more, so it does not go.
   */
  private async billMoved(doc: DocFacts | null): Promise<{ code: string; text: string } | null> {
    if (doc?.docType !== 'SALE_BILL') return null;
    const [now] = await this.store.prisma.$queryRaw<{ status: string; revision: number }[]>`
      SELECT sb_status AS status, sb_revision_no AS revision FROM sales.sale_bill
       WHERE sb_id = ${doc.docId}::uuid AND sb_acc_year = ${doc.accYear}::bpchar AND sb_is_deleted = false`;
    if (now?.status !== 'POSTED') return { code: WA_CODES.DOC_CANCELLED, text: 'The bill was cancelled before the message went' };
    return now.revision === doc.revision
      ? null
      : { code: WA_CODES.DOC_CHANGED, text: 'The bill was changed while it was being sent: send it again' };
  }

  /**
   * `deliver` for a route that answers synchronously: the outcome, or — when the
   * send takes longer than `ms` (a slow relay; the house request timeout is
   * 15 s) — the row as it stands now (SENDING), while the send runs on.
   */
  async deliverForAnswer(
    p: PreparedSend,
    ms = WA_SYNC_ANSWER_MS,
    deliver = () => this.deliver(p),
  ): Promise<WaSendOutcome> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
    });
    try {
      const done = await Promise.race([deliver(), late]);
      if (done) return done;
      this.logger.warn(`WhatsApp send ${p.wmlId}: no result in ${ms / 1000} s, answered ${p.status}; the send runs on`);
      return this.outcome(p);
    } finally {
      clearTimeout(timer);
    }
  }

  async fail(p: PreparedSend, code: string, text: string, metaCode: number | null = null): Promise<WaSendOutcome> {
    await this.store.prisma.$executeRaw`
      UPDATE public.wa_message_log
         SET wml_status = 'FAILED', wml_failed_on = COALESCE(wml_failed_on, now()),
             wml_error_code = ${code.slice(0, 30)}, wml_error_text = ${text.slice(0, 300)},
             wml_meta_error_code = ${metaCode}::int, wml_modified_on = now()
       WHERE wml_id = ${p.wmlId}::uuid AND wml_acc_year = ${p.accYear}::bpchar
         AND wml_status = 'SENDING'`;
    p.status = 'FAILED';
    p.errorCode = code;
    p.errorText = text.slice(0, 300);
    await this.statusStep(p, 'FAILED');
    return this.outcome(p);
  }

  outcome(p: PreparedSend): WaSendOutcome {
    return {
      wmlId: p.wmlId,
      accYear: p.accYear,
      status: p.status,
      phone: p.phone,
      phoneSource: p.phoneSource,
      templateName: p.templateName,
      lang: p.lang,
      langNote: p.langNote,
      errorCode: p.errorCode,
      errorText: p.errorText,
    };
  }

  /**
   * Step 9 — one txn_status_log step per document send (to_status = the
   * document's, unchanged). Once per wml_id: a send that already filed its step
   * (tsl_notify_ref) files none again.
   *
   * A bill's row is locked first: post, edit, cancel and void lock it before they write the history, so this step waits
   * for them (or they for it) and no two take the same tsl_seq_no. Its status is read under that lock. Whoever writes the
   * history without it (an e-invoice step, any step of an order) can still take the number first: then once more.
   */
  private async statusStep(p: StepInput, result: 'SENT' | 'FAILED'): Promise<void> {
    const doc = p.doc;
    if (!doc) return;
    const docType =
      doc.docType === 'SALE_BILL'
        ? TxnStatusDocType.SALE_BILL
        : doc.docType === 'SALES_ORDER'
          ? TxnStatusDocType.SALES_ORDER
          : TxnStatusDocType.RECEIPT;
    const write = () =>
      this.store.prisma.$transaction(async (tx) => {
        const status = doc.docType === 'SALE_BILL' ? await this.lockedStatus(tx, doc) : doc.status;
        const filed = await tx.txnStatusLog.findFirst({
          where: {
            tslSrcDocType: docType,
            tslSrcDocId: doc.docId,
            tslAccYear: doc.accYear,
            tslNotifyRef: p.wmlId,
            tslEvent: { in: [TxnStatusEvent.WHATSAPP_SENT, TxnStatusEvent.WHATSAPP_FAILED] },
          },
          select: { tslSeqNo: true },
        });
        if (filed) return;
        await appendTxnStatusLog(tx, {
          companyId: doc.companyId,
          branchId: doc.branchId,
          accYear: doc.accYear,
          srcModule: doc.docType === 'RECEIPT' ? TxnStatusSrcModule.ACCOUNTS : TxnStatusSrcModule.SALES,
          srcDocType: docType,
          srcDocId: doc.docId,
          srcDocRefno: doc.refno,
          event: result === 'SENT' ? TxnStatusEvent.WHATSAPP_SENT : TxnStatusEvent.WHATSAPP_FAILED,
          fromStatus: status,
          toStatus: status,
          changedBy: p.actor.userId ?? p.actor.userName,
          remarks:
            result === 'SENT'
              ? `WhatsApp ${p.templateName} (${p.lang ?? ''}) to ${p.phone ?? ''}`
              : `${p.errorCode === WA_CODES.MAYBE_SENT ? 'WhatsApp may have gone' : 'WhatsApp not sent'}: ${p.errorCode ?? ''} ${p.errorText ?? ''}`.trim(),
          deviceId: doc.deviceId,
          notifyChannel: TxnStatusNotifyChannel.WHATSAPP,
          notifiedOn: new Date(),
          notifyRef: p.wmlId,
        });
      }, STEP_TX);
    try {
      await write().catch((error: unknown) => {
        if (!isUniqueConstraintError(error)) throw error;
        return write();
      });
    } catch (error) {
      this.logger.warn(`WhatsApp status step for ${doc.docType} ${doc.refno} not written: ${String(error)}`);
    }
  }

  private async lockedStatus(tx: Prisma.TransactionClient, doc: DocFacts): Promise<string> {
    const [bill] = await tx.$queryRaw<{ sb_status: string }[]>`
      SELECT sb_status FROM sales.sale_bill
       WHERE sb_id = ${doc.docId}::uuid AND sb_acc_year = ${doc.accYear}::bpchar
         FOR NO KEY UPDATE`;
    return bill?.sb_status ?? doc.status;
  }

  /**
   * The status step of a row settled away from the send path: the SENDING
   * sweeper's FAILED (review N6), and an unconfirmed send the event poll
   * settles (review S3). Reads the row and its document; never throws.
   */
  async statusStepForRow(wmlId: string, accYear: string, result: 'SENT' | 'FAILED'): Promise<void> {
    try {
      const [r] = await this.store.prisma.$queryRaw<
        {
          wml_company_id: string;
          wml_src_doc_type: string | null;
          wml_src_doc_id: string | null;
          wml_src_acc_year: string | null;
          wml_template_name: string | null;
          wml_lang_sent: string | null;
          wml_phone: string | null;
          wml_error_code: string | null;
          wml_error_text: string | null;
        }[]
      >`
        SELECT wml_company_id, wml_src_doc_type, wml_src_doc_id, wml_src_acc_year, wml_template_name,
               wml_lang_sent, wml_phone, wml_error_code, wml_error_text
          FROM public.wa_message_log
         WHERE wml_id = ${wmlId}::uuid AND wml_acc_year = ${accYear}::bpchar`;
      if (!r?.wml_src_doc_type || !r.wml_src_doc_id || !r.wml_src_acc_year) return;
      if (r.wml_src_doc_type === 'COUPON') return; // no posted document: it has no status steps
      const doc = await readDocFacts(this.store.prisma, {
        companyId: r.wml_company_id,
        docType: r.wml_src_doc_type as WaDocType,
        docId: r.wml_src_doc_id,
        accYear: r.wml_src_acc_year.trim(),
      });
      await this.statusStep(
        {
          wmlId,
          templateName: r.wml_template_name ?? '',
          lang: r.wml_lang_sent,
          phone: r.wml_phone,
          errorCode: r.wml_error_code,
          errorText: r.wml_error_text,
          doc,
          actor: SYSTEM_ACTOR,
        },
        result,
      );
    } catch (error) {
      this.logger.warn(`WhatsApp status step for message ${wmlId} not written: ${String(error)}`);
    }
  }
}
