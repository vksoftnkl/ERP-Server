import type { RenderOutcome } from './types/print-render-api.types';

/**
 * The render's warnings, readable before the PDF goes to the printer (review
 * SF3): header `X-Print-Warning-Texts` = standard base64 of the UTF-8 JSON
 * array of the warning strings — the same strings, in the same order, as the
 * inspect answer's `warnings` — at most 20 of them, and at most 2,048
 * characters ENCODED (RR9: a proxy with a 4 KB header buffer must not turn a
 * job already committed as SENT into a 502). Entries are dropped from the end
 * until it fits; a first entry that alone is too long is cut, ending "…". Sent
 * only when there is at least one warning; `X-Print-Warnings` stays the full
 * count. (A header value is Latin-1 on the wire, so the Tamil / "×" in a
 * warning travels base64.)
 *
 * Sent by the sticker PDFs (/stickers/jobs/*, /stickers/preview, Test print)
 * and, since kit phase 1 B2, by every /print-render PDF that has a warning.
 * The pack-label checks (STICKER_PACK_FIELD_MISSING, STICKER_NETQTY_TOO_SMALL)
 * come only on the designer's Preview of a PACK_LABEL design and on
 * /stickers/preview — never on a sticker job's print / reprint / resend
 * (review SHOULD-FIX 7, user 2026-12-09).
 */
export const WARNING_TEXTS_HEADER = 'X-Print-Warning-Texts';
export const WARNING_TEXTS_MAX = 20;
export const WARNING_TEXTS_MAX_ENCODED = 2048;

const encodeTexts = (texts: readonly string[]): string =>
  Buffer.from(JSON.stringify(texts), 'utf8').toString('base64');

export function warningTextsHeader(outcome: Pick<RenderOutcome, 'warnings'>): string | null {
  if (outcome.warnings.length === 0) {
    return null;
  }
  let texts = outcome.warnings.slice(0, WARNING_TEXTS_MAX).map((warning) => warning.message);
  let encoded = encodeTexts(texts);
  while (encoded.length > WARNING_TEXTS_MAX_ENCODED && texts.length > 1) {
    texts = texts.slice(0, -1);
    encoded = encodeTexts(texts);
  }
  if (encoded.length <= WARNING_TEXTS_MAX_ENCODED) {
    return encoded;
  }
  // One warning alone is too long: keep the longest start of it that fits
  // (whole code points, so the UTF-8 stays valid), ending "…".
  const chars = [...texts[0]];
  let low = 0;
  let high = chars.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (encodeTexts([`${chars.slice(0, middle).join('')}…`]).length <= WARNING_TEXTS_MAX_ENCODED) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return encodeTexts([`${chars.slice(0, low).join('')}…`]);
}
