import { WA_CODES, type WaPhoneSource } from './wa.constants';

export type PhoneVerdict =
  | { ok: true; phone: string }
  | { ok: false; reason: 'EMPTY' | 'BAD' };

/** Spaces, dashes, dots, brackets, and the invisible marks a number copied from a phone brings along. */
const IGNORED = /[\p{Z}\s\p{Pd}\p{Cf}\u2212.()[\]]/gu;
const INDIAN = /^(?:\+91|0091|91|0)?([6-9][0-9]{9})$/;
const FOREIGN = /^\+([1-9][0-9]{7,14})$/;
/** The country codes in use (ITU E.164), 91 among them. */
const COUNTRY =
  /^(?:1|7|2[07]|3[0-469]|4[013-9]|5[1-8]|6[0-6]|8[1246]|9[0-58]|21[12368]|2[2346][0-9]|25[0-8]|29[0179]|35[0-9]|37[0-9]|38[0-35-79]|42[013]|50[0-9]|59[0-9]|67[02-9]|68[0-35-9]|69[0-2]|85[02356]|88[06]|96[0-8]|97[0-7]|99[2-68])/;

/**
 * A number a person typed or a card holds, as a message may go to it (owner, 01-01-2027): an Indian mobile of exactly 10
 * digits, also after 0, 91, +91 or 0091; a foreign one only with + and a real country code, 8 to 15 digits. Anything
 * else is refused: one digit too many must not send a bill to a stranger. NexERP has the same rule.
 * A number of Meta or of our own log is not read here as it is: see phoneFromDigits and typedForm.
 */
export function readPhone(raw: string | null | undefined): PhoneVerdict {
  if (!/[0-9]/.test(raw ?? '')) return { ok: false, reason: 'EMPTY' };
  const text = (raw ?? '').replace(IGNORED, '');
  const indian = INDIAN.exec(text);
  if (indian) return { ok: true, phone: `91${indian[1]}` };
  const digits = FOREIGN.exec(text)?.[1];
  return digits && !digits.startsWith('91') && COUNTRY.test(digits) ? { ok: true, phone: digits } : { ok: false, reason: 'BAD' };
}

/** A number as Meta gives it: all digits, with the country code, without +. Taken as it is, or null. */
export function phoneFromDigits(raw: string | null | undefined): string | null {
  const digits = (raw ?? '').replace(/\D/g, '');
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/**
 * A number as public.wa_stopped_number keeps it: ck_wsn_phone wants 11 digits at least, so a shorter foreign one (+65 and
 * 8 digits) gets zeros in front. No number starts with 0, so stopNumber takes them off again without a doubt.
 */
export const stopKey = (phone: string): string => phone.padStart(11, '0');
export const stopNumber = (key: string): string => key.replace(/^0+/, '');

/** A number of our own log, for readPhone: it has its country code, so it goes to the same number again. */
export const typedForm = (logged: string): string => `+${logged}`;

/**
 * The wide reading, never for a send of this module: also a foreign number without +, as cards hold it and as the chat
 * buttons of Price List and Ledger Statement pass it on. Digits only; a leading 00 dropped; 0 + 10 digits; 10 digits get
 * 91; 11 to 15 kept; a 91 number must be a mobile.
 */
export function normalisePhone(raw: string | null | undefined): PhoneVerdict {
  const read = readPhone(raw);
  if (read.ok) return read;
  let digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) {
    return { ok: false, reason: 'EMPTY' };
  }
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    digits = `91${digits}`;
  }
  if (digits.length < 11 || digits.length > 15) {
    return { ok: false, reason: 'BAD' };
  }
  if (digits.startsWith('91') && !/^91[6-9]\d{9}$/.test(digits)) {
    return { ok: false, reason: 'BAD' };
  }
  return { ok: true, phone: digits };
}

/**
 * The number a phone column means, or null: to find the card a STOP belongs to, and the STOP of a card. Wide on purpose:
 * a foreign number without + gets no message any more, but must not lose its STOP.
 */
export function normalisedOrNull(raw: string | null | undefined): string | null {
  const v = normalisePhone(raw);
  if (v.ok) return v.phone;
  const short = readPhone(typedForm((raw ?? '').replace(/\D/g, '').replace(/^00/, '')));
  return short.ok ? short.phone : null;
}

export interface PhoneCandidate {
  source: WaPhoneSource;
  raw: string | null | undefined;
}

export type PhoneChoice =
  | { ok: true; phone: string; source: WaPhoneSource }
  | { ok: false; code: typeof WA_CODES.NO_NUMBER | typeof WA_CODES.BAD_NUMBER; tried: WaPhoneSource[] };

/**
 * Q4 — the first candidate, in the order given, that is a usable mobile number.
 * None given at all → WA_NO_NUMBER; some given but none usable (a landline, a
 * short number) → WA_BAD_NUMBER.
 */
export function choosePhone(candidates: readonly PhoneCandidate[]): PhoneChoice {
  const tried: WaPhoneSource[] = [];
  for (const c of candidates) {
    const v = readPhone(c.raw);
    if (v.ok) {
      return { ok: true, phone: v.phone, source: c.source };
    }
    if (v.reason === 'BAD') {
      tried.push(c.source);
    }
  }
  return tried.length > 0
    ? { ok: false, code: WA_CODES.BAD_NUMBER, tried }
    : { ok: false, code: WA_CODES.NO_NUMBER, tried };
}

/**
 * The number order of one send (§5.2 step 3, F12):
 *   - a number typed in the send popup goes first (MANUAL, and a RETRY of a
 *     popup-typed number: review S5);
 *   - a walk-in (the sales default customer) gets the typed numbers only;
 *   - otherwise ledger WhatsApp no → phone 1 → phone 2 → the number typed on the document.
 */
export function phoneCandidates(p: {
  ledger: { whatsapp: string | null; phone1: string | null; phone2: string | null } | null;
  docPhone?: string | null;
  bodyPhone?: string | null;
  walkIn: boolean;
}): PhoneCandidate[] {
  const out: PhoneCandidate[] = [];
  if (p.bodyPhone) {
    out.push({ source: 'TYPED', raw: p.bodyPhone });
  }
  if (!p.walkIn && p.ledger) {
    out.push({ source: 'WHATSAPP', raw: p.ledger.whatsapp });
    out.push({ source: 'PHONE1', raw: p.ledger.phone1 });
    out.push({ source: 'PHONE2', raw: p.ledger.phone2 });
  }
  if (p.docPhone) {
    out.push({ source: 'TYPED', raw: p.docPhone });
  }
  return out;
}
