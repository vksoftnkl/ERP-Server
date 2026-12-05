import { normalizePartyGstType, type PartyGstType } from './party-gst-type';

/**
 * Customer Import plan rev 3 §5.1 (CI-12, N4 answered: the import only, in this build) — a
 * Regular, Composition or SEZ party needs Address 1, City, District and PIN, the same four the
 * Customer card asks for (NexERP customer_entry.cpp extraValidate). One helper, so the card's
 * server save can use it later (CI-25) without a second rule.
 */
export const PARTY_GST_ADDRESS_KEYS = ['addr1', 'city', 'district', 'pin'] as const;
export type PartyGstAddressKey = (typeof PARTY_GST_ADDRESS_KEYS)[number];

const NEEDS_ADDRESS: ReadonlySet<PartyGstType> = new Set(['REGULAR', 'COMPOSITION', 'SEZ']);

/** The address parts a party of this GST type is missing (blank = null, '' or spaces), in card order. */
export function gstAddressGaps(
  gstType: string | null | undefined,
  address: Partial<Record<PartyGstAddressKey, string | null | undefined>>,
): PartyGstAddressKey[] {
  const type = normalizePartyGstType(gstType);
  if (type === null || type === 'INVALID' || !NEEDS_ADDRESS.has(type)) {
    return [];
  }
  return PARTY_GST_ADDRESS_KEYS.filter((key) => (address[key] ?? '').trim() === '');
}
