import { Prisma } from '@prisma/client';
import { gstinCheckCharOk, gstinKindOf } from 'src/common/party/party-gstin';
import { pinInState, pinShapeOk } from '../formats/pin-state';

/**
 * One document as the two payload builders and the check see it: who sells, who buys, where the goods
 * start and end, the lines, the totals. Made by GstPayloadLoader from the register row, its lines and
 * the transport band; the portal's words come only in einvoice.payload.ts and ewaybill.payload.ts.
 */
export type Dec = Prisma.Decimal;
export const dec = (v: Prisma.Decimal.Value | null | undefined): Dec => new Prisma.Decimal(v ?? 0);

export const NO_GSTIN = 'URP';
export const OVERSEAS_STATE = '96';
export const OVERSEAS_PIN = '999999';

/** The master a wrong value is corrected in. */
export type FixKind = 'CUSTOMER' | 'SUPPLIER' | 'ITEM' | 'UNIT' | 'BRANCH' | 'COMPANY' | 'BILL';

export interface GstParty {
  gstin: string;
  legalName: string;
  tradeName: string;
  addr1: string;
  addr2: string;
  place: string;
  pin: string;
  stateCode: string;
  phone: string;
  email: string;
}

export interface GstItem {
  no: number;
  /** null: an amount on a ledger. */
  itemId: string | null;
  name: string;
  hsn: string;
  isService: boolean;
  qty: Dec;
  unitId: string | null;
  unitName: string;
  /** The GST unit name (fixed list of the portal), '' when the unit master has none. */
  uqc: string;
  unitPrice: Dec;
  amount: Dec;
  discount: Dec;
  taxable: Dec;
  rate: Dec;
  cgst: Dec;
  sgst: Dec;
  igst: Dec;
  cessRate: Dec;
  cess: Dec;
  cgstRate: Dec;
  sgstRate: Dec;
  igstRate: Dec;
}

export interface GstTransport {
  mode: string;
  vehicleNo: string;
  transporterName: string;
  transporterGstin: string;
  lrNo: string;
  lrDate: string;
  distanceKm: number;
}

export interface GstBill {
  gdrId: string;
  accYear: string;
  docNo: string;
  docDate: string;
  kind: 'INVOICE' | 'CREDIT_NOTE' | 'DEBIT_NOTE' | 'BILL_OF_SUPPLY' | 'CHALLAN' | 'CHALLAN_RETURN';
  /** A purchase we file ourselves: the supplier sells, we buy. */
  selfInvoice: boolean;
  /** Why the goods of a challan move (sdc_purpose); '' on every other document. */
  purpose: string;
  supply: 'B2B' | 'SEZWP' | 'SEZWOP' | 'EXPWP' | 'EXPWOP';
  reverseCharge: boolean;
  igstOnIntra: boolean;
  placeOfSupply: string;
  seller: GstParty;
  sellerFix: { kind: FixKind; id: string; name: string };
  buyer: GstParty;
  buyerFix: { kind: FixKind; id: string; name: string };
  /** Goods start / end somewhere else than at the seller / buyer. */
  dispatch: GstParty | null;
  ship: GstParty | null;
  items: GstItem[];
  taxable: Dec;
  cgst: Dec;
  sgst: Dec;
  igst: Dec;
  cess: Dec;
  /** What is left between the lines and the bill value: charges and TCS (plus) or a discount (minus). */
  other: Dec;
  roundOff: Dec;
  total: Dec;
  original: { docNo: string; docDate: string } | null;
  transport: GstTransport;
}

/** Usable for the portal: a shape it knows, and the check letter right. */
export function gstinOk(gstin: string): boolean {
  return gstinKindOf(gstin) !== null && gstinCheckCharOk(gstin);
}

/** Enough to leave the shop with: the distance, and who drives (vehicle, transporter, or the rail / air paper). */
export function transportComplete(t: GstTransport): boolean {
  return (
    t.distanceKm > 0 &&
    (t.vehicleNo !== '' ||
      t.transporterGstin !== '' ||
      (t.mode !== '' && t.mode !== 'ROAD' && t.lrNo !== ''))
  );
}

/** What the register, the ledger and the branch know of one side, as text ('' for nothing). */
export interface PartySource {
  gstin: string;
  name: string;
  tradeName?: string;
  addr1: string;
  addr2: string;
  addr3: string;
  place: string;
  pin: string;
  stateCode: string;
  phone?: string;
  email?: string;
}

/**
 * The bill's own copy, and the master only where the copy is missing or cannot be right: so one
 * corrected customer puts all his waiting bills right, and a master changed later never alters a
 * bill whose own words are good.
 */
export function partyOf(
  copy: PartySource,
  master: PartySource | null,
  overseas: boolean,
): GstParty {
  const t = (v: string | undefined) => (v ?? '').trim();
  const pick = (
    own: string | undefined,
    theirs: string | undefined,
    ok: (v: string) => boolean = (v) => v !== '',
  ) => (ok(t(own)) || !ok(t(theirs)) ? t(own) : t(theirs));

  const gstin = overseas
    ? ''
    : pick(copy.gstin.toUpperCase(), master?.gstin.toUpperCase(), gstinOk);
  const stateCode = overseas
    ? OVERSEAS_STATE
    : gstinKindOf(gstin) === 'NORMAL'
      ? gstin.slice(0, 2)
      : pick(copy.stateCode, master?.stateCode);
  const name = pick(copy.name, master?.name);
  // The address is taken whole from one side: half of each would be a place that is nowhere.
  const from = [t(copy.addr1), t(copy.addr2), t(copy.addr3)].some((a) => a !== '')
    ? copy
    : (master ?? copy);
  const lines = [t(from.addr1), t(from.addr2), t(from.addr3)].filter((a) => a !== '').join(', ');
  return {
    gstin: gstin || NO_GSTIN,
    legalName: name,
    tradeName: t(copy.tradeName) || name,
    addr1: lines.slice(0, 100).trim(),
    addr2: lines.slice(100, 200).trim(),
    place: pick(copy.place, master?.place, (v) => v.length >= 3),
    pin: overseas
      ? OVERSEAS_PIN
      : pick(
          copy.pin,
          master?.pin,
          (v) => pinShapeOk(v) && (stateCode === '' || pinInState(v, stateCode)),
        ),
    stateCode,
    phone: (pick(copy.phone, master?.phone).match(/\d/g) ?? []).join('').slice(-12),
    email: pick(copy.email, master?.email),
  };
}

/** Bill-from / dispatch-from and bill-to / ship-to: 1 the same, 2 ship elsewhere, 3 from elsewhere, 4 both. */
export function transactionType(bill: Pick<GstBill, 'dispatch' | 'ship'>): 1 | 2 | 3 | 4 {
  return bill.dispatch && bill.ship ? 4 : bill.dispatch ? 3 : bill.ship ? 2 : 1;
}

export const money = (v: Dec): number => v.toDecimalPlaces(2).toNumber();
/** 'YYYY-MM-DD' → 'DD/MM/YYYY', the portal's date. */
export const portalDate = (iso: string): string =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
const MODES: Readonly<Record<string, string>> = { ROAD: '1', RAIL: '2', AIR: '3', SHIP: '4' };
export const modeCode = (mode: string): string => MODES[mode] ?? '1';
/** A vehicle number as the portal takes it: letters and digits only. */
export const plateOf = (v: string): string => v.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
