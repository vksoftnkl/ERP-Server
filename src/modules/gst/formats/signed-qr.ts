/**
 * The signed QR of the portal's print: a JWT whose payload carries `data`, a JSON text
 * {SellerGstin, BuyerGstin, DocNo, DocTyp, DocDt 'DD/MM/YYYY', TotInvVal, ItemCnt, MainHsnCode, Irn, IrnDt}.
 * Only read here, to see WHICH bill it is of. The signature is not verified: a number typed by
 * hand is trusted either way (picture 12), and the portal's public key is not on a shop's server.
 * It must be whole, though: a scan cut off in it would print a QR that no one can read.
 */
export interface SignedQr {
  sellerGstin: string;
  buyerGstin: string;
  docNo: string;
  /** 'YYYY-MM-DD', '' when the QR has no date we can read. */
  docDate: string;
  total: string | null;
  irn: string;
}

/**
 * The portal signs with a key of 2048 bits (RS256): 256 bytes, 342 letters of base64url. Less is
 * the scan cut off. The desktop has the same rule (wholeSignature in gst_doc_rules.cpp).
 */
function wholeSignature(part: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(part) && Buffer.from(part, 'base64url').length >= 256;
}

export function readSignedQr(text: string): SignedQr | null {
  const parts = text.trim().split('.');
  if (parts.length !== 3 || !wholeSignature(parts[2])) {
    return null;
  }
  try {
    const outer: unknown = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const inner = (outer as { data?: unknown }).data;
    const data = (typeof inner === 'string' ? JSON.parse(inner) : (inner ?? outer)) as Record<
      string,
      unknown
    >;
    const say = (key: string) => {
      const value = data[key];
      return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
    };
    const irn = say('Irn').toLowerCase();
    const docNo = say('DocNo');
    if (!irn || !docNo) {
      return null;
    }
    const day = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(say('DocDt'));
    const total = say('TotInvVal');
    return {
      sellerGstin: say('SellerGstin').toUpperCase(),
      buyerGstin: say('BuyerGstin').toUpperCase(),
      docNo,
      docDate: day ? `${day[3]}-${day[2]}-${day[1]}` : '',
      total: /^-?\d+(\.\d+)?$/.test(total) ? total : null,
      irn,
    };
  } catch {
    return null;
  }
}
