import {
  type GstBill,
  type GstItem,
  type GstParty,
  modeCode,
  money,
  portalDate,
  transportComplete,
} from './gst-bill';

/**
 * The e-invoice in the government's own form (schema version 1.1): what the portal, a JSON file and
 * every GSP are given. A GSP with other field names maps them in gst_provider_field_map.
 * An empty optional field is left out: the portal refuses "" where it checks a length.
 */
export function einvoicePayload(bill: GstBill): Record<string, unknown> {
  const type = bill.kind === 'CREDIT_NOTE' ? 'CRN' : bill.kind === 'DEBIT_NOTE' ? 'DBN' : 'INV';
  const goodsMove = !bill.selfInvoice && type === 'INV';
  return clean({
    Version: '1.1',
    TranDtls: {
      TaxSch: 'GST',
      SupTyp: bill.supply,
      RegRev: bill.reverseCharge ? 'Y' : 'N',
      IgstOnIntra: bill.igstOnIntra ? 'Y' : 'N',
    },
    DocDtls: { Typ: type, No: bill.docNo, Dt: portalDate(bill.docDate) },
    SellerDtls: party(bill.seller),
    BuyerDtls: { ...party(bill.buyer), Pos: bill.placeOfSupply },
    DispDtls: goodsMove && bill.dispatch ? place(bill.dispatch) : undefined,
    ShipDtls:
      goodsMove && bill.ship
        ? { Gstin: bill.ship.gstin, LglNm: bill.ship.legalName, ...address(bill.ship) }
        : undefined,
    ItemList: bill.items.map(item),
    ValDtls: {
      AssVal: money(bill.taxable),
      CgstVal: money(bill.cgst),
      SgstVal: money(bill.sgst),
      IgstVal: money(bill.igst),
      CesVal: money(bill.cess),
      Discount: bill.other.isNegative() ? money(bill.other.negated()) : 0,
      OthChrg: bill.other.isPositive() ? money(bill.other) : 0,
      RndOffAmt: money(bill.roundOff),
      TotInvVal: money(bill.total),
    },
    RefDtls: bill.original
      ? { PrecDocDtls: [{ InvNo: bill.original.docNo, InvDt: portalDate(bill.original.docDate) }] }
      : undefined,
    EwbDtls: goodsMove && transportComplete(bill.transport) ? eway(bill) : undefined,
  });
}

function party(p: GstParty) {
  return {
    Gstin: p.gstin,
    LglNm: p.legalName,
    TrdNm: p.tradeName,
    ...address(p),
    Ph: p.phone,
    Em: p.email,
  };
}
function place(p: GstParty) {
  return { Nm: p.legalName, ...address(p) };
}
function address(p: GstParty) {
  return {
    Addr1: p.addr1,
    Addr2: p.addr2,
    Loc: p.place,
    Pin: Number(p.pin) || undefined,
    Stcd: p.stateCode,
  };
}

function item(i: GstItem) {
  return {
    SlNo: String(i.no),
    PrdDesc: i.name.slice(0, 300),
    IsServc: i.isService ? 'Y' : 'N',
    HsnCd: i.hsn,
    Qty: i.isService && i.uqc === '' ? undefined : i.qty.toDecimalPlaces(3).toNumber(),
    Unit: i.uqc,
    UnitPrice: i.unitPrice.toDecimalPlaces(3).toNumber(),
    TotAmt: money(i.amount),
    Discount: money(i.discount),
    AssAmt: money(i.taxable),
    GstRt: i.rate.toNumber(),
    CgstAmt: money(i.cgst),
    SgstAmt: money(i.sgst),
    IgstAmt: money(i.igst),
    CesRt: i.cessRate.toNumber(),
    CesAmt: money(i.cess),
    TotItemVal: money(i.taxable.plus(i.cgst).plus(i.sgst).plus(i.igst).plus(i.cess)),
  };
}

function eway(bill: GstBill) {
  const t = bill.transport;
  return {
    TransId: t.transporterGstin,
    TransName: t.transporterName,
    TransMode: t.vehicleNo || t.lrNo ? modeCode(t.mode) : undefined,
    Distance: t.distanceKm,
    TransDocNo: t.lrNo,
    TransDocDt: portalDate(t.lrDate),
    VehNo: t.vehicleNo,
    VehType: t.vehicleNo ? 'R' : undefined,
  };
}

/** Without undefined and '' fields, at every depth. */
export function clean(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    if (v === undefined || v === null || v === '') continue;
    out[key] = Array.isArray(v)
      ? v.map((x: unknown) => (isObject(x) ? clean(x) : x))
      : isObject(v)
        ? clean(v)
        : v;
  }
  return out;
}
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
