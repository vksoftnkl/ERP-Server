import { wordingFor } from 'src/common/error-wording/error-wording';
import { istIso } from '../txn-date/business-day';
import { WA_HOUSE_CODES } from './wa-errors';
import { pickLanguage, type LanguagePick, type TemplateMirror } from './wa-language';
import { choosePhone, phoneCandidates, type PhoneChoice } from './wa-phone';
import { WA_CODES, type WaStatus } from './wa.constants';

/** Why an offer cannot go: the refusal's code and its technical text. */
export interface OfferBlock {
  code: string;
  text: string;
}

export interface OfferCustomer {
  custId: string;
  name: string;
  agreed: boolean;
  agreedOn: Date | null;
  /** The STOP date on his ledger. */
  stopped: boolean;
  /** The number an offer would go to typed STOP, maybe while another customer had it. */
  numberStopped: boolean;
  whatsapp: string | null;
  phone1: string | null;
  phone2: string | null;
  lang: string | null;
  /** Meta: he switched off offers (131050), the last time it said so. */
  offersOffOn: Date | null;
  /** Meta held an offer back from him (131049 / 131066), the last time. */
  heldBackOn: Date | null;
}

export interface OfferLog {
  wmlId: string;
  couponId: string;
  batchId: string | null;
  status: WaStatus;
  errorCode: string | null;
  sentOn: Date | null;
  tryNo: number;
}

/** What is the same for every coupon of one company now. */
export interface OfferSite {
  companyId: string;
  /** The business day. */
  today: string;
  /** Nothing can be sent at all. */
  block: OfferBlock | null;
  templates: TemplateMirror[];
  defaultLanguage: string;
  /** New customers a day; null = Meta set none. */
  limit: number | null;
  phonesToday: Set<string>;
  /** Numbers that switched off offers (Meta 131050), and when. */
  offersOff: Map<string, Date>;
}

const HOLD_MS = 24 * 60 * 60_000;
const WENT: WaStatus[] = ['SENT', 'DELIVERED', 'READ'];

const say = (code: string, text: string): OfferBlock => ({ code, text });

/** One coupon goes out once: only a try that clearly failed may be followed by another. */
export function sentBlock(logs: OfferLog[]): OfferBlock | null {
  const sent = logs.find((l) => WENT.includes(l.status));
  if (sent) return say(WA_CODES.OFFER_ALREADY_SENT, `Message ${sent.wmlId} is ${sent.status}`);
  const going = logs.find((l) => l.status === 'SENDING');
  if (going) return say(WA_CODES.RETRY_NOT_ALLOWED, `Message ${going.wmlId} is still being sent`);
  const unsure = logs.find((l) => l.errorCode === WA_CODES.OFFER_NOT_SURE);
  return unsure ? say(WA_CODES.OFFER_NOT_SURE, `Message ${unsure.wmlId} may have gone`) : null;
}

export function couponBlock(
  coupon: { status: string; validUpto: string | null } | null,
  today: string,
): OfferBlock | null {
  if (!coupon) return say(WA_HOUSE_CODES.COUPON_NOT_FOUND, 'No such coupon in this company');
  if (coupon.status !== 'ISSUED') {
    return say(WA_CODES.OFFER_COUPON_CLOSED, `The coupon is ${coupon.status}`);
  }
  if (coupon.validUpto !== null && coupon.validUpto < today) {
    return say(WA_CODES.OFFER_COUPON_CLOSED, `The coupon ended on ${coupon.validUpto}`);
  }
  return null;
}

/** What the customer himself said. */
export function consentBlock(c: OfferCustomer | null): OfferBlock | null {
  if (!c) return say(WA_CODES.PARTY_NOT_FOUND, 'The customer is not there any more');
  if (c.stopped) return say(WA_CODES.OPTED_OUT, `${c.name} asked for no WhatsApp messages (STOP)`);
  if (c.numberStopped) return say(WA_CODES.OPTED_OUT, `The number of ${c.name} typed STOP`);
  if (!c.agreed) return say(WA_CODES.OFFER_NOT_AGREED, `${c.name} has not agreed to get offers`);
  // An old copy of the customer from a shop can bring the tick back; the log remembers.
  if (c.offersOffOn && (!c.agreedOn || c.agreedOn <= c.offersOffOn)) {
    return say(WA_CODES.META_OFFERS_OFF, `${c.name} switched off offers in WhatsApp`);
  }
  return null;
}

/** Offers switched off from this number, maybe while another customer had it. */
function numberBlock(site: OfferSite, c: OfferCustomer, phone: string): OfferBlock | null {
  const off = site.offersOff.get(phone);
  return off && (!c.agreedOn || c.agreedOn <= off)
    ? say(WA_CODES.META_OFFERS_OFF, `The number of ${c.name} switched off offers in WhatsApp`)
    : null;
}

export function heldBlock(c: OfferCustomer, now = Date.now()): OfferBlock | null {
  return c.heldBackOn && now - c.heldBackOn.getTime() < HOLD_MS
    ? say(
        WA_CODES.META_HELD_BACK,
        'Meta held an offer back from this customer in the last 24 hours',
      )
    : null;
}

export const phoneOf = (c: Pick<OfferCustomer, 'whatsapp' | 'phone1' | 'phone2'>): PhoneChoice =>
  choosePhone(phoneCandidates({ ledger: c, walkIn: false }));

export const languageOf = (
  site: OfferSite,
  c: OfferCustomer | null,
  templateName: string,
): LanguagePick =>
  pickLanguage({
    kind: 'COUPON',
    templateName,
    partyLang: c?.lang,
    companyDefault: site.defaultLanguage,
    templates: site.templates,
  });

/** Everything about the customer and today that stops an offer. `templateName` null: any wording. */
export function customerBlock(
  site: OfferSite,
  c: OfferCustomer | null,
  templateNames: string[],
  now = Date.now(),
): OfferBlock | null {
  const consent = consentBlock(c);
  if (consent || !c) return consent;
  const phone = phoneOf(c);
  if (!phone.ok) return say(phone.code, `${c.name} has no usable mobile number`);
  const number = numberBlock(site, c, phone.phone);
  if (number) return number;
  const held = heldBlock(c, now);
  if (held) return held;
  const picks = templateNames.map((t) => languageOf(site, c, t));
  const wrong = picks.find((p) => !p.ok);
  if (wrong && !wrong.ok && !picks.some((p) => p.ok)) return say(wrong.code, wrong.note);
  return limitBlock(site, phone.phone);
}

export function limitBlock(site: OfferSite, phone: string | null): OfferBlock | null {
  if (site.limit === null || site.phonesToday.size < site.limit) return null;
  if (phone !== null && site.phonesToday.has(phone)) return null;
  return say(
    WA_CODES.DAILY_LIMIT,
    `${site.phonesToday.size} customers messaged today, Meta allows ${site.limit}`,
  );
}

/** The plain words of a code, as every refusal shows them. */
export function reasonText(code: string, fallback = ''): string {
  const words = wordingFor({ code });
  return words ? `${words.line} ${words.todo}` : fallback || code;
}

/** One coupon as a list shows it: what became of its message, and whether it can go now. */
export interface OfferView {
  last: OfferLog | null;
  block: OfferBlock | null;
}

/** These say more than an older failure does. */
const HIS_WORD: Record<string, string> = {
  [WA_CODES.OPTED_OUT]: 'Stopped on WhatsApp',
  [WA_CODES.OFFER_NOT_AGREED]: 'No permission: tell the code at the counter',
};

/** The status words of plan 8.1 for an open coupon; null = WhatsApp has nothing to say about it. */
export function offerWords(view: OfferView): string | null {
  const { last, block } = view;
  if (last && last.status !== 'FAILED' && last.status !== 'SKIPPED') {
    if (last.status === 'SENDING') return 'Sending';
    const on = last.sentOn
      ? ` ${istIso(last.sentOn).slice(8, 10)}/${istIso(last.sentOn).slice(5, 7)}`
      : '';
    return `Sent${on}${last.status === 'READ' ? ', read' : ''}`;
  }
  if (last?.errorCode === WA_CODES.OFFER_NOT_SURE) return 'Not sure if it was sent';
  const line = (code: string) => (wordingFor({ code })?.line ?? code).replace(/\.$/, '');
  const his = block ? HIS_WORD[block.code] : undefined;
  if (his && last?.errorCode !== WA_CODES.META_OFFERS_OFF) return his;
  if (last) return `Not sent: ${line(last.errorCode ?? WA_CODES.META_OTHER)}`;
  switch (block?.code) {
    case undefined:
      return 'Ready';
    case WA_CODES.NO_NUMBER:
    case WA_CODES.BAD_NUMBER:
      return 'No mobile number';
    case WA_CODES.META_OFFERS_OFF:
    case WA_CODES.META_HELD_BACK:
    case WA_CODES.DAILY_LIMIT:
      return line(block?.code ?? '');
    default:
      return null;
  }
}
