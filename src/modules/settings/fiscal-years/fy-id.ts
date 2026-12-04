import { createHash } from 'node:crypto';

/**
 * Txn date rule plan rev 2.1 decision 20: a year started by Start New Year gets a NAME-BASED id,
 * UUID v5 of `<compId>:<YYYY-YYYY>` in this fixed namespace, so the same year started on two
 * servers (a site and, until P3, the live copy) is the same row when sync meets them. Never
 * change the constant: every id already handed out is derived from it.
 */
export const FY_ID_NAMESPACE = '15ab83ad-87e6-43f5-81bb-c0958c808fa5';

/** RFC 4122 §4.3 name-based (SHA-1) UUID, version 5. */
export function uuidV5(name: string, namespace: string = FY_ID_NAMESPACE): string {
  const ns = Buffer.from(namespace.replace(/-/g, ''), 'hex');
  if (ns.length !== 16) {
    throw new Error(`Not a UUID namespace: ${namespace}`);
  }
  const bytes = createHash('sha1').update(ns).update(Buffer.from(name, 'utf8')).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The id of a company's year. */
export function fiscalYearId(companyId: string, yearName: string): string {
  return uuidV5(`${companyId.toLowerCase()}:${yearName}`);
}
