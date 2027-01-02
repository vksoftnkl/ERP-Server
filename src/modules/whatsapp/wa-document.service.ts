import { Injectable, NotFoundException } from '@nestjs/common';
import { wordingFor } from 'src/common/error-wording/error-wording';
import { LAYOUT_MODE_FOR_ENGINE } from '../settings/print-render/print-render.constants';
import { WHATSAPP_ASSIGNMENT_LADDER } from '../settings/print-render/print-render.service';
import { PrintTemplateAssignmentService } from '../settings/print-template-assignment/print-template-assignment.service';
import { isStopped } from './wa-consent';
import { readDocFacts, type DocFacts } from './wa-doc-facts';
import { pickLanguage } from './wa-language';
import { changedSince } from './wa-messages.service';
import { WaSendService } from './wa-send.service';
import { WaSettingsService } from './wa-settings.service';
import { isUnsure } from './wa-status';
import { WaStore } from './wa-store.service';
import {
  WA_CODES,
  WA_LANGS,
  WA_MENU_OF_DOC,
  WA_TEMPLATE_OF_KIND,
  type WaLang,
  type WaPhoneSource,
  type WaServedDocType,
  type WaStatus,
  type WaTrigger,
} from './wa.constants';

/** Where the number shown came from. BILL / ORDER = typed on the document. */
export type WaLookPhoneSource = 'CARD_WHATSAPP' | 'CARD_PHONE1' | 'CARD_PHONE2' | 'BILL' | 'ORDER' | 'NONE';

export interface WaDocumentLook {
  connected: boolean;
  siteOffline: boolean;
  fallbackClickToChat: boolean;
  /** This kind of document goes by itself after the post. */
  onPost: boolean;
  /** False = a send as it stands would be refused or fail. What only needs a yes (a repeat, no IRN) does not count. */
  canSend: boolean;
  cannotSendCode: string | null;
  cannotSendReason: string | null;
  phone: string | null;
  phoneSource: WaLookPhoneSource;
  isWalkIn: boolean;
  stopped: boolean;
  lang: string;
  langs: { code: WaLang; approved: boolean }[];
  designName: string | null;
  usedToday: number;
  messagingLimit: number | null;
  einvoicePending: boolean;
  /** Not sent at all until the e-invoice is made: the shop's setting. No yes helps. */
  einvoiceStop: boolean;
  /** The latest message of this document, to any number. */
  last: {
    wmlId: string;
    accYear: string;
    status: WaStatus;
    phone: string | null;
    at: string;
    trigger: WaTrigger;
    errorCode: string | null;
    reason: string | null;
    /** The customer has (or may have) the bill as it was before its last edit. */
    changedSince: boolean;
  } | null;
}

interface MessageRow {
  wml_id: string;
  wml_acc_year: string;
  wml_status: WaStatus;
  wml_trigger: WaTrigger;
  wml_phone: string | null;
  wml_error_code: string | null;
  wml_error_text: string | null;
  wml_params: unknown;
  wml_sent_on: Date | null;
  wml_failed_on: Date | null;
  wml_created_on: Date;
}

const WENT: readonly WaStatus[] = ['SENT', 'DELIVERED', 'READ'];

/** As the shop types it: an Indian mobile without its 91, a foreign number with its +. */
const shown = (phone: string | null): string | null => phone && (/^91\d{10}$/.test(phone) ? phone.slice(2) : `+${phone}`);

const words = (code: string | null): string | null => (code ? (wordingFor({ code })?.line ?? null) : null);

/** GET /messages/for-document — everything the send box shows before the press, by the rules the send itself uses. */
@Injectable()
export class WaDocumentService {
  constructor(
    private readonly store: WaStore,
    private readonly settings: WaSettingsService,
    private readonly sends: WaSendService,
    private readonly assignments: PrintTemplateAssignmentService,
  ) {}

  async look(q: { companyId: string; docType: WaServedDocType; docId: string; docAccYear: string }): Promise<WaDocumentLook> {
    await this.store.right(WA_MENU_OF_DOC[q.docType], 'view', 'see this document (View right)');
    this.store.assertCompany(q.companyId);
    const client = this.store.prisma;
    const doc = await readDocFacts(client, { companyId: q.companyId, docType: q.docType, docId: q.docId, accYear: q.docAccYear });
    const templateName = WA_TEMPLATE_OF_KIND[doc.kind];
    const [conn, settings, onPost, target, templates, designName, usedToday, messages, einvoiceStop] = await Promise.all([
      this.store.row(q.companyId),
      this.settings.read(q.companyId),
      this.settings.goesOnPost(q.companyId, q.docType),
      this.sends.target(doc),
      this.store.templates(q.companyId),
      this.designName(doc),
      this.store.usedToday(q.companyId),
      this.messagesOf(doc),
      this.sends.einvoiceStop(doc),
    ]);
    const { choice, party, walkIn, stopPartyId } = target;
    const phone = choice.ok ? choice.phone : null;
    const stopped = await isStopped(client, q.companyId, phone, stopPartyId);
    const pick = pickLanguage({
      templateName,
      partyLang: walkIn ? null : party?.lang,
      companyDefault: settings.defaultLanguage,
      templates,
    });
    const langs = WA_LANGS.map((code) => ({
      code,
      approved: templates.some((t) => t.name === templateName && t.lang === code && t.status === 'APPROVED'),
    }));
    // Neither his language nor English: the user may still pick another that is approved, so the box opens on that one.
    const lang = pick.ok ? pick.lang : langs.find((l) => l.approved)?.code;
    const siteOffline = this.store.offlineSite();
    const connected = !siteOffline && conn?.wacState === 'CONNECTED';

    const cannot =
      (siteOffline && WA_CODES.SITE_OFFLINE) ||
      (!conn && WA_CODES.NOT_ACTIVATED) ||
      (!connected && WA_CODES.NOT_CONNECTED) ||
      (doc.cancelled && WA_CODES.DOC_CANCELLED) ||
      (!doc.posted && WA_CODES.DOC_NOT_POSTED) ||
      (!doc.partyId && WA_CODES.NO_NUMBER) ||
      (stopped && WA_CODES.OPTED_OUT) ||
      (!choice.ok && choice.code) ||
      (einvoiceStop && WA_CODES.EINVOICE_STOP) ||
      (!lang && WA_CODES.TEMPLATE_NOT_APPROVED) ||
      (!designName && WA_CODES.PDF_NO_DESIGN) ||
      (messages.some((m) => m.wml_status === 'SENDING' && m.wml_phone === phone) && WA_CODES.RETRY_NOT_ALLOWED) ||
      null;

    return {
      connected,
      siteOffline,
      fallbackClickToChat: settings.fallbackClickToChat,
      onPost,
      canSend: cannot === null,
      cannotSendCode: cannot,
      cannotSendReason: words(cannot),
      phone: shown(phone),
      phoneSource: choice.ok ? sourceOf(choice.source, q.docType) : 'NONE',
      isWalkIn: walkIn,
      stopped,
      lang: lang ?? pick.wanted,
      langs,
      designName,
      usedToday,
      messagingLimit: conn?.wacMsgLimit ?? null,
      einvoicePending: doc.einvoicePending === true,
      einvoiceStop,
      last: lastOf(messages, doc.revision),
    };
  }

  /** Newest first. A document has a handful of messages (ix_wml_doc). */
  private messagesOf(doc: DocFacts): Promise<MessageRow[]> {
    return this.store.prisma.$queryRaw<MessageRow[]>`
      SELECT wml_id, wml_acc_year, wml_status, wml_trigger, wml_phone, wml_error_code, wml_error_text, wml_params,
             wml_sent_on, wml_failed_on, wml_created_on
        FROM public.wa_message_log
       WHERE wml_src_doc_type = ${doc.docType} AND wml_src_doc_id = ${doc.docId}::uuid
         AND wml_company_id = ${doc.companyId}::uuid AND wml_is_deleted = false
       ORDER BY wml_created_on DESC, wml_try_no DESC`;
  }

  /** The design PrintRenderService.renderForWhatsApp would take; null when it would answer NO_DESIGN. */
  private async designName(doc: DocFacts): Promise<string | null> {
    const purpose = await this.store.prisma.printPurpose.findFirst({
      where: {
        ppoCode: doc.printPurposeCode,
        ppoIsDeleted: false,
        ppoIsActive: true,
        OR: [{ ppoCompanyId: null }, { ppoCompanyId: doc.companyId }],
      },
      orderBy: [{ ppoCompanyId: { sort: 'asc', nulls: 'last' } }],
      select: { ppoId: true },
    });
    if (!purpose) return null;
    for (const outputMode of WHATSAPP_ASSIGNMENT_LADDER) {
      try {
        const won = await this.assignments.resolve({
          purposeId: purpose.ppoId,
          companyId: doc.companyId,
          branchId: doc.branchId,
          outputMode,
        });
        if (!won.publishedRevId) return null;
        const version = await this.store.prisma.printTemplateVersion.findUnique({
          where: { ptvId: won.publishedRevId },
          select: { ptvEngine: true },
        });
        const layout = (LAYOUT_MODE_FOR_ENGINE as Record<string, string>)[version?.ptvEngine ?? ''];
        return layout === 'GRAPHIC' ? (won.ptaTemplateName ?? won.ptaTemplateCode) : null;
      } catch (error) {
        if (!(error instanceof NotFoundException)) throw error;
      }
    }
    return null;
  }
}

function sourceOf(source: WaPhoneSource, docType: WaServedDocType): WaLookPhoneSource {
  if (source === 'TYPED') return docType === 'SALE_BILL' ? 'BILL' : 'ORDER';
  return `CARD_${source}`;
}

/** What he has is judged on the newest message that went or may have gone: a failed try after it changes nothing. */
function lastOf(messages: MessageRow[], revision: number | undefined): WaDocumentLook['last'] {
  const [m] = messages;
  if (!m) return null;
  const has = messages.find((x) => WENT.includes(x.wml_status) || isUnsure({ status: x.wml_status, errorCode: x.wml_error_code }));
  const on = (m.wml_status === 'FAILED' ? m.wml_failed_on : m.wml_sent_on) ?? m.wml_created_on;
  return {
    wmlId: m.wml_id,
    accYear: m.wml_acc_year.trim(),
    status: m.wml_status,
    phone: shown(m.wml_phone),
    at: on.toISOString(),
    trigger: m.wml_trigger,
    errorCode: m.wml_error_code,
    reason: words(m.wml_error_code) ?? m.wml_error_text,
    changedSince: !!has && changedSince(has, revision),
  };
}
