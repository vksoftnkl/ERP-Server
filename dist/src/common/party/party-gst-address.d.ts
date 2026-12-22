export declare const PARTY_GST_ADDRESS_KEYS: readonly ["addr1", "city", "district", "pin"];
export type PartyGstAddressKey = (typeof PARTY_GST_ADDRESS_KEYS)[number];
export declare function gstAddressGaps(gstType: string | null | undefined, address: Partial<Record<PartyGstAddressKey, string | null | undefined>>): PartyGstAddressKey[];
