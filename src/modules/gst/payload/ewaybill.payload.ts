import { clean } from './einvoice.payload';
import {
  type GstBill,
  type GstParty,
  modeCode,
  money,
  portalDate,
  transactionType,
} from './gst-bill';

/** Why a challan's goods move → the portal's sub supply type, with its text for "Others" (8). */
const CHALLAN_SUB_TYPE: Readonly<Record<string, [string, string]>> = {
  SUPPLY: ['1', ''],
  JOB_WORK: ['4', ''],
  OWN_USE: ['5', ''],
  LINE_SALES: ['10', ''],
  EXHIBITION: ['12', ''],
  APPROVAL: ['8', 'On approval'],
};

/**
 * The e-way bill in the government's own form. Goods our customer sends back (Sales Return, Challan
 * Return) come IN: from him, to us, on a challan, because the portal takes no credit note here.
 */
export function ewaybillPayload(bill: GstBill): Record<string, unknown> {
  const comingBack = bill.kind === 'CREDIT_NOTE' || bill.kind === 'CHALLAN_RETURN';
  const [from, to] = comingBack ? [bill.buyer, bill.seller] : [bill.seller, bill.buyer];
  // Where the goods really start and end; the band of a return is filled from the customer to us.
  const start = bill.dispatch ?? from;
  const end = bill.ship ?? to;
  const [subType, subText] = subTypeOf(bill, comingBack);
  const t = bill.transport;
  return clean({
    supplyType: comingBack ? 'I' : 'O',
    subSupplyType: subType,
    subSupplyDesc: subText,
    docType:
      comingBack || bill.kind === 'CHALLAN'
        ? 'CHL'
        : bill.kind === 'BILL_OF_SUPPLY'
          ? 'BIL'
          : 'INV',
    docNo: bill.docNo,
    docDate: portalDate(bill.docDate),
    transactionType: transactionType(bill),
    ...side('from', from, start),
    actFromStateCode: Number(start.stateCode) || undefined,
    ...side('to', to, end),
    actToStateCode: Number(end.stateCode) || undefined,
    totalValue: money(bill.taxable),
    cgstValue: money(bill.cgst),
    sgstValue: money(bill.sgst),
    igstValue: money(bill.igst),
    cessValue: money(bill.cess),
    otherValue: money(bill.other.plus(bill.roundOff)),
    totInvValue: money(bill.total),
    transMode: t.vehicleNo || t.lrNo ? modeCode(t.mode) : undefined,
    transDistance: String(t.distanceKm),
    transporterId: t.transporterGstin,
    transporterName: t.transporterName,
    transDocNo: t.lrNo,
    transDocDate: portalDate(t.lrDate),
    vehicleNo: t.vehicleNo,
    vehicleType: t.vehicleNo ? 'R' : undefined,
    itemList: bill.items
      .filter((i) => !i.isService)
      .map((i) => ({
        itemNo: i.no,
        productName: i.name.slice(0, 100),
        hsnCode: Number(i.hsn) || undefined,
        quantity: i.qty.toDecimalPlaces(3).toNumber(),
        qtyUnit: i.uqc,
        taxableAmount: money(i.taxable),
        cgstRate: i.cgstRate.toNumber(),
        sgstRate: i.sgstRate.toNumber(),
        igstRate: i.igstRate.toNumber(),
        cessRate: i.cessRate.toNumber(),
      })),
  });
}

function subTypeOf(bill: GstBill, comingBack: boolean): [string, string] {
  if (bill.kind === 'CHALLAN') {
    return CHALLAN_SUB_TYPE[bill.purpose] ?? ['8', 'Others'];
  }
  if (comingBack) {
    return bill.purpose === 'JOB_WORK' ? ['6', ''] : ['7', ''];
  }
  return bill.supply.startsWith('EXP') ? ['3', ''] : ['1', ''];
}

function side(word: 'from' | 'to', who: GstParty, where: GstParty) {
  return {
    [`${word}Gstin`]: who.gstin,
    [`${word}TrdName`]: who.legalName,
    [`${word}Addr1`]: where.addr1,
    [`${word}Addr2`]: where.addr2,
    [`${word}Place`]: where.place,
    [`${word}Pincode`]: Number(where.pin) || undefined,
    [`${word}StateCode`]: Number(who.stateCode) || undefined,
  };
}
