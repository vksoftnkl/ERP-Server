/**
 * The text a customer gets with a coupon (plan 7.4). Preview, Copy and Send all use these words. The relay holds the same
 * texts for Meta (wa-relay src/templates/catalogue.ts): change both together.
 */
export const MESSAGE_KEYS = ['BIRTHDAY', 'WEDDING', 'GENERAL'] as const;
export type MessageKey = (typeof MESSAGE_KEYS)[number];
export interface CouponMessage {
  en: string;
  ta: string;
}

const EN_REST =
  'Code: {{code}}. Use on or before {{last_date}} at {{used_at}}. - {{shop}}. Reply STOP to get no more messages from us.';
const EN_OFF = 'You get ₹{{amount}} off on your next bill of ₹{{min_bill}} or more.';
const TA_REST =
  '₹{{min_bill}} அல்லது அதற்கு மேல் வாங்கும் உங்கள் அடுத்த பில்லில் ₹{{amount}} தள்ளுபடி. கூப்பன் எண்: {{code}}. ' +
  '{{last_date}} வரை {{used_at}} பயன்படுத்தலாம். - {{shop}}. ' +
  'எங்களிடமிருந்து செய்திகள் வேண்டாம் என்றால் STOP என்று பதில் அனுப்பவும்.';

export const COUPON_MESSAGES: Record<MessageKey, CouponMessage> = {
  BIRTHDAY: {
    en: `Happy Birthday {{customer_name}}! ${EN_OFF} ${EN_REST}`,
    ta: `பிறந்தநாள் வாழ்த்துகள் {{customer_name}}! ${TA_REST}`,
  },
  WEDDING: {
    en: `Happy Wedding Day {{customer_name}}! ${EN_OFF} ${EN_REST}`,
    ta: `திருமண நாள் வாழ்த்துகள் {{customer_name}}! ${TA_REST}`,
  },
  GENERAL: {
    en: `Hello {{customer_name}}, here is a coupon for you: ₹{{amount}} off on your next bill of ₹{{min_bill}} or more. ${EN_REST}`,
    ta: `வணக்கம் {{customer_name}}, உங்களுக்கான கூப்பன்: ${TA_REST}`,
  },
};

/** Puts the values in. A place without a value stays as it is, so the screen can fill it. */
export function fillMessage(text: string, values: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (place, key: string) => values[key] ?? place);
}

/** Meta takes no line break and no run of spaces in a value, so the preview shows none either. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Where the coupon works. `branchName` null = every branch. */
export function usedAtText(branchName: string | null): CouponMessage {
  // "Coimbatore Branch" reads "our Coimbatore shop"
  const place = oneLine(branchName ?? '').replace(/\s+(branch|shop|store)$/i, '');
  return place
    ? { en: `our ${place} shop`, ta: `எங்கள் ${place} கடையில்` }
    : { en: 'any of our shops', ta: 'எங்கள் எல்லா கடைகளிலும்' };
}

/** One wording with the shop, the place and the given values filled in, both languages. */
export function couponMessage(
  key: MessageKey,
  shop: string,
  branchName: string | null,
  values: Record<string, string> = {},
): CouponMessage {
  const usedAt = usedAtText(branchName);
  const { en, ta } = COUPON_MESSAGES[key];
  return {
    en: fillMessage(en, { ...values, shop, used_at: usedAt.en }),
    ta: fillMessage(ta, { ...values, shop, used_at: usedAt.ta }),
  };
}
