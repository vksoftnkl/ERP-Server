import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import {
  dec,
  type GstBill,
  type GstItem,
  OVERSEAS_STATE,
  type PartySource,
  partyOf,
  plateOf,
} from './gst-bill';

interface Side {
  gstin: string | null;
  name: string | null;
  tradeName?: string | null;
  addr1: string | null;
  addr2: string | null;
  addr3: string | null;
  place: string | null;
  pin: string | null;
  stateCode: string | null;
  phone?: string | null;
  email?: string | null;
}

interface HeadRow {
  gdrId: string;
  accYear: string;
  docNo: string;
  docDate: string;
  docType: string;
  docFlow: string;
  sourceModule: string;
  tranNature: string;
  supplyNature: string | null;
  posCode: string | null;
  reverseCharge: boolean;
  igstOnIntra: boolean;
  partyId: string;
  partyType: string;
  gstType: string | null;
  party: Side;
  ledger: Side | null;
  branch: Side & { id: string; ownGstin: string | null };
  company: Side & { id: string };
  taxable: Prisma.Decimal;
  cgst: Prisma.Decimal;
  sgst: Prisma.Decimal;
  igst: Prisma.Decimal;
  cess: Prisma.Decimal;
  roundOff: Prisma.Decimal;
  total: Prisma.Decimal;
  purpose: string | null;
  vehicleNo: string | null;
  origNo: string | null;
  origDate: string | null;
  band: {
    from: Side;
    to: Side;
    mode: string | null;
    transporterName: string | null;
    transporterGstin: string | null;
    lrNo: string | null;
    lrDate: string | null;
    distance: number | null;
  } | null;
}

interface LineRow {
  gdrId: string;
  no: number;
  itemId: string | null;
  name: string | null;
  hsn: string | null;
  masterHsn: string | null;
  isService: boolean;
  qty: Prisma.Decimal | null;
  unitId: string | null;
  unitName: string | null;
  uqc: string | null;
  rate: Prisma.Decimal | null;
  discount: Prisma.Decimal | null;
  taxable: Prisma.Decimal | null;
  taxRate: Prisma.Decimal | null;
  cgstRate: Prisma.Decimal | null;
  sgstRate: Prisma.Decimal | null;
  igstRate: Prisma.Decimal | null;
  cessRate: Prisma.Decimal | null;
  cgst: Prisma.Decimal | null;
  sgst: Prisma.Decimal | null;
  igst: Prisma.Decimal | null;
  cess: Prisma.Decimal | null;
}

const PURPOSE_KIND: Readonly<Record<string, GstBill['kind']>> = {
  INVOICE: 'INVOICE',
  CREDIT_NOTE: 'CREDIT_NOTE',
  DEBIT_NOTE: 'DEBIT_NOTE',
  BILL_OF_SUPPLY: 'BILL_OF_SUPPLY',
  DELIVERY_CHALLAN: 'CHALLAN',
  CHALLAN: 'CHALLAN',
};

/** Reads documents into GstBill: two reads for any number of them (at most 500 a call). */
@Injectable()
export class GstPayloadLoader {
  constructor(private readonly prisma: PrismaService) {}

  async load(keys: readonly { gdrId: string; accYear: string }[]): Promise<Map<string, GstBill>> {
    if (keys.length === 0) {
      return new Map();
    }
    const ids = keys.map((k) => k.gdrId);
    const years = keys.map((k) => k.accYear);
    const [heads, lines] = await Promise.all([this.heads(ids, years), this.lines(ids, years)]);
    const byDoc = new Map<string, LineRow[]>();
    for (const line of lines) {
      byDoc.set(line.gdrId, [...(byDoc.get(line.gdrId) ?? []), line]);
    }
    return new Map(heads.map((h) => [h.gdrId, gstBillOf(h, byDoc.get(h.gdrId) ?? [])]));
  }

  private heads(ids: string[], years: string[]): Promise<HeadRow[]> {
    return this.prisma.$queryRaw<HeadRow[]>`
      SELECT g.gdr_id AS "gdrId", btrim(g.gdr_acc_year) AS "accYear", g.gdr_doc_no AS "docNo",
             to_char(g.gdr_doc_date, 'YYYY-MM-DD') AS "docDate", g.gdr_doc_type::text AS "docType",
             g.gdr_doc_flow::text AS "docFlow", g.gdr_source_module::text AS "sourceModule",
             g.gdr_tran_nature::text AS "tranNature", g.gdr_supply_nature::text AS "supplyNature",
             btrim(g.gdr_place_of_supply_code) AS "posCode", COALESCE(g.gdr_is_reverse_charge, false) AS "reverseCharge",
             COALESCE(g.gdr_igst_on_intra, false) AS "igstOnIntra",
             g.gdr_party_id AS "partyId", g.gdr_party_type::text AS "partyType", g.gdr_party_gst_type AS "gstType",
             json_build_object('gstin', g.gdr_party_gstin, 'name', g.gdr_party_name, 'addr1', g.gdr_party_addr1,
               'addr2', g.gdr_party_addr2, 'addr3', g.gdr_party_addr3, 'place', g.gdr_party_location,
               'pin', g.gdr_party_pin, 'stateCode', btrim(g.gdr_party_state_code)) AS "party",
             CASE WHEN l.led_id IS NOT NULL THEN
               json_build_object('gstin', l.led_gstin_no, 'name', COALESCE(NULLIF(btrim(l.led_mailing_name), ''), l.led_name),
                 'addr1', l.led_addr1, 'addr2', l.led_addr2, 'addr3', l.led_addr3, 'place', l.led_city, 'pin', l.led_pin,
                 'stateCode', btrim(l.led_state_code), 'phone', l.led_phone1, 'email', l.led_email) END AS "ledger",
             json_build_object('id', b.br_id, 'ownGstin', NULLIF(btrim(b.br_gstin_no), ''), 'gstin', b.br_gstin_no,
               'name', b.br_name, 'addr1', b.br_addr1, 'addr2', b.br_addr2, 'addr3', b.br_addr3, 'place', b.br_city,
               'pin', b.br_pin::text, 'stateCode', btrim(b.br_state_code), 'phone', b.br_phone, 'email', b.br_mail) AS "branch",
             json_build_object('id', c.comp_id, 'gstin', c.comp_gstin_no,
               'name', COALESCE(NULLIF(btrim(c.comp_legal_name), ''), c.comp_name), 'tradeName', c.comp_name,
               'addr1', c.comp_addr1, 'addr2', c.comp_addr2, 'addr3', c.comp_addr3, 'place', c.comp_city,
               'pin', c.comp_pin::text, 'stateCode', btrim(c.comp_state_code), 'phone', c.comp_phone, 'email', c.comp_mail) AS "company",
             g.gdr_taxable_value AS "taxable", g.gdr_cgst_value AS "cgst", g.gdr_sgst_value AS "sgst",
             g.gdr_igst_value AS "igst", COALESCE(g.gdr_cess_value, 0) + COALESCE(g.gdr_state_cess_value, 0) AS "cess",
             g.gdr_round_off AS "roundOff", g.gdr_bill_value AS "total",
             COALESCE(d.sdc_purpose, rd.sdc_purpose) AS "purpose",
             COALESCE(sb.sb_vehicle_no, sr.sr_vehicle_no, d.sdc_vehicle_no, dr.sdr_vehicle_no) AS "vehicleNo",
             sr.sr_bill_refno AS "origNo", to_char(sr.sr_bill_date, 'YYYY-MM-DD') AS "origDate",
             CASE WHEN t.ttd_id IS NOT NULL THEN
               json_build_object('from', json_build_object('gstin', t.ttd_from_gstin, 'name', t.ttd_from_name,
                   'addr1', t.ttd_from_addr, 'place', t.ttd_from_place, 'pin', t.ttd_from_pin, 'stateCode', btrim(t.ttd_from_stcd)),
                 'to', json_build_object('gstin', t.ttd_to_gstin, 'name', t.ttd_to_name,
                   'addr1', t.ttd_to_addr, 'place', t.ttd_to_place, 'pin', t.ttd_to_pin, 'stateCode', btrim(t.ttd_to_stcd)),
                 'mode', t.ttd_transport_mode, 'transporterName', t.ttd_transporter_name,
                 'transporterGstin', t.ttd_transporter_gstin, 'lrNo', t.ttd_lr_no,
                 'lrDate', to_char(t.ttd_lr_date, 'YYYY-MM-DD'), 'distance', t.ttd_distance_km) END AS "band"
        FROM unnest(${ids}::uuid[], ${years}::text[]) k(id, yr)
        JOIN accounts.acc_voucher_doc_register g ON g.gdr_id = k.id AND g.gdr_acc_year = k.yr
        JOIN public.branch_master b ON b.br_id = g.gdr_branch_id
        JOIN public.companys c ON c.comp_id = g.gdr_company_id
        -- LEFT: a party removed from the books still has its copy on the bill
        LEFT JOIN accounts.acc_ledger_master l ON l.led_id = g.gdr_party_id
        -- LEFT: the source is one of the four sales forms, or a voucher (none of them)
        LEFT JOIN sales.sale_bill sb ON sb.sb_id = g.gdr_source_doc_id AND sb.sb_acc_year = g.gdr_acc_year::char(9)
        LEFT JOIN sales.sale_return sr ON sr.sr_id = g.gdr_source_doc_id AND sr.sr_acc_year = g.gdr_acc_year::char(9)
        LEFT JOIN sales.sale_dc d ON d.sdc_id = g.gdr_source_doc_id AND d.sdc_acc_year = g.gdr_acc_year::char(9)
        LEFT JOIN sales.sale_dc_return dr ON dr.sdr_id = g.gdr_source_doc_id AND dr.sdr_acc_year = g.gdr_acc_year::char(9)
        LEFT JOIN sales.sale_dc rd ON rd.sdc_id = dr.sdr_dc_id AND rd.sdc_acc_year = dr.sdr_dc_acc_year
        -- LEFT: goods sold over the counter have no transport band
        LEFT JOIN public.txn_transport_detail t
          ON t.ttd_doc_id = g.gdr_source_doc_id AND t.ttd_acc_year = g.gdr_acc_year::char(9) AND t.ttd_is_deleted = false`;
  }

  private lines(ids: string[], years: string[]): Promise<LineRow[]> {
    return this.prisma.$queryRaw<LineRow[]>`
      SELECT v.vtx_gdr_id AS "gdrId", v.vtx_row_no AS "no", v.vtx_item_id AS "itemId",
             COALESCE(NULLIF(btrim(v.vtx_item_name), ''), i.item_name_en, v.vtx_item_description) AS "name",
             NULLIF(btrim(v.vtx_hsn_code), '') AS "hsn", NULLIF(btrim(i.item_hsn_code), '') AS "masterHsn",
             COALESCE(v.vtx_is_service, false) AS "isService", v.vtx_item_qty AS "qty",
             u.unit_id AS "unitId", u.unit_name AS "unitName", NULLIF(btrim(u.unit_uqc), '') AS "uqc",
             v.vtx_item_rate AS "rate", v.vtx_item_discount AS "discount", v.vtx_taxable_value AS "taxable",
             v.vtx_total_tax_rate AS "taxRate", v.vtx_cgst_rate AS "cgstRate", v.vtx_sgst_rate AS "sgstRate",
             v.vtx_igst_rate AS "igstRate", v.vtx_cess_rate AS "cessRate", v.vtx_cgst_amount AS "cgst",
             v.vtx_sgst_amount AS "sgst", v.vtx_igst_amount AS "igst", v.vtx_cess_amount AS "cess"
        FROM unnest(${ids}::uuid[], ${years}::text[]) k(id, yr)
        JOIN accounts.acc_voucher_doc_register g ON g.gdr_id = k.id AND g.gdr_acc_year = k.yr
        -- by voucher: that is the index of the lines (idx_acc_voucher_doc_detail_voucher)
        JOIN accounts.acc_voucher_doc_detail v
          ON v.vtx_company_id = g.gdr_company_id AND v.vtx_branch_id = g.gdr_branch_id AND v.vtx_acc_year = g.gdr_acc_year
         AND v.vtx_voucher_id = g.gdr_voucher_id AND v.vtx_is_deleted = false AND v.vtx_gdr_id = g.gdr_id
        -- LEFT: an expense line has a ledger and no item; a line can have no unit
        LEFT JOIN inventory.item_master i ON i.item_id = v.vtx_item_id
        -- vtx_unit_id is the item's OWN unit row (iuc_id), as every sales document writes it
        LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = v.vtx_unit_id
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
       ORDER BY v.vtx_gdr_id, v.vtx_row_no`;
  }
}

const side = (s: Side): PartySource => ({
  gstin: s.gstin ?? '',
  name: s.name ?? '',
  tradeName: s.tradeName ?? '',
  addr1: s.addr1 ?? '',
  addr2: s.addr2 ?? '',
  addr3: s.addr3 ?? '',
  place: s.place ?? '',
  pin: s.pin ?? '',
  stateCode: s.stateCode ?? '',
  phone: s.phone ?? '',
  email: s.email ?? '',
});

export function gstBillOf(h: HeadRow, lines: readonly LineRow[]): GstBill {
  const overseas =
    h.supplyNature === 'EXPORT' ||
    h.supplyNature === 'IMPORT' ||
    (h.party.stateCode ?? '') === OVERSEAS_STATE;
  const sez = h.supplyNature === 'SEZ' || (h.gstType ?? '').toUpperCase().startsWith('SEZ');
  const withTax = dec(h.igst).gt(0);
  const selfInvoice = h.docFlow === 'INWARD' && h.sourceModule !== 'SALES';

  // Us: the branch when it has an address of its own, under its own GST number or the company's.
  const branchPlaced = !!h.branch.addr1?.trim() && !!h.branch.pin?.trim();
  const ownBranch = !!h.branch.ownGstin;
  const us = partyOf(
    {
      ...side(branchPlaced || ownBranch ? h.branch : h.company),
      gstin: h.branch.ownGstin ?? h.company.gstin ?? '',
      name: h.company.name ?? '',
      tradeName: h.company.tradeName ?? '',
    },
    ownBranch ? null : side(h.company),
    false,
  );
  const usFix = ownBranch
    ? { kind: 'BRANCH' as const, id: h.branch.id, name: h.branch.name ?? '' }
    : { kind: 'COMPANY' as const, id: h.company.id, name: h.company.name ?? '' };
  const them = partyOf(side(h.party), h.ledger ? side(h.ledger) : null, overseas);
  const themFix = {
    kind: h.partyType === 'CUSTOMER' ? ('CUSTOMER' as const) : ('SUPPLIER' as const),
    id: h.partyId,
    name: them.legalName,
  };
  const [seller, sellerFix, buyer, buyerFix] = selfInvoice
    ? [them, themFix, us, usFix]
    : [us, usFix, them, themFix];

  const items = lines.map(itemOf);
  const taxable = dec(h.taxable);
  const cgst = dec(h.cgst);
  const sgst = dec(h.sgst);
  const igst = dec(h.igst);
  const cess = dec(h.cess);
  const roundOff = dec(h.roundOff);
  const total = dec(h.total);
  const band = h.band;
  const comingBack = h.tranNature === 'SALES_RETURN' || h.docFlow === 'INWARD';
  const [start, end] = comingBack ? [them, us] : [us, them];
  return {
    gdrId: h.gdrId,
    accYear: h.accYear,
    docNo: h.docNo,
    docDate: h.docDate,
    kind:
      h.docType === 'CHALLAN' && h.docFlow === 'INWARD'
        ? 'CHALLAN_RETURN'
        : (PURPOSE_KIND[h.docType] ?? 'INVOICE'),
    selfInvoice,
    purpose: h.purpose ?? '',
    supply:
      h.supplyNature === 'EXPORT'
        ? withTax
          ? 'EXPWP'
          : 'EXPWOP'
        : sez
          ? withTax
            ? 'SEZWP'
            : 'SEZWOP'
          : 'B2B',
    reverseCharge: h.reverseCharge,
    igstOnIntra: h.igstOnIntra,
    placeOfSupply: h.supplyNature === 'EXPORT' ? OVERSEAS_STATE : h.posCode || them.stateCode,
    seller,
    sellerFix,
    buyer,
    buyerFix,
    dispatch: band ? elsewhere(band.from, start) : null,
    ship: band ? elsewhere(band.to, end) : null,
    items,
    taxable,
    cgst,
    sgst,
    igst,
    cess,
    other: total.minus(taxable).minus(cgst).minus(sgst).minus(igst).minus(cess).minus(roundOff),
    roundOff,
    total,
    original: h.origNo ? { docNo: h.origNo, docDate: h.origDate ?? '' } : null,
    transport: {
      mode: band?.mode ?? '',
      vehicleNo: plateOf(h.vehicleNo ?? ''),
      transporterName: band?.transporterName?.trim() ?? '',
      transporterGstin: band?.transporterGstin?.trim().toUpperCase() ?? '',
      lrNo: band?.lrNo?.trim() ?? '',
      lrDate: band?.lrDate ?? '',
      distanceKm: band?.distance ?? 0,
    },
  };
}

/** An end of the band that has its own address and PIN and is not where the party is anyway. */
function elsewhere(end: Side, home: GstBill['seller']): GstBill['seller'] | null {
  if (!end.addr1?.trim() || !end.pin?.trim() || !end.stateCode?.trim()) {
    return null;
  }
  const there = partyOf(side(end), null, false);
  if (there.pin === home.pin && there.stateCode === home.stateCode && there.addr1 === home.addr1) {
    return null;
  }
  return {
    ...there,
    legalName: there.legalName || home.legalName,
    tradeName: there.tradeName || home.tradeName,
    place: there.place || home.place,
  };
}

/**
 * The portal checks amount − discount = taxable and quantity × price = amount. Where the bill's own
 * rate gives that, it goes as it is; a rate with the tax inside it, or a discount spread from the bill,
 * goes as taxable ÷ quantity with no discount.
 */
function itemOf(l: LineRow): GstItem {
  const qty = dec(l.qty).abs();
  const taxable = dec(l.taxable).abs();
  const rate = dec(l.rate).abs();
  const discount = dec(l.discount).abs();
  const amount = rate.times(qty).toDecimalPlaces(2);
  const plain = amount.minus(discount).minus(taxable).abs().lte('0.05');
  const hsnOk = (v: string | null) => /^\d{4,8}$/.test(v ?? '');
  const hsn = hsnOk(l.hsn) || !hsnOk(l.masterHsn) ? l.hsn : l.masterHsn;
  return {
    no: l.no,
    itemId: l.itemId,
    name: l.name ?? '',
    hsn: hsn ?? '',
    isService: l.isService || (hsn ?? '').startsWith('99'),
    qty,
    unitId: l.unitId,
    unitName: l.unitName ?? '',
    // An amount on a ledger has no unit to correct: OTH is the portal's name for that.
    uqc: l.uqc ?? (l.itemId ? '' : 'OTH'),
    unitPrice: plain ? rate : qty.gt(0) ? taxable.div(qty) : taxable,
    amount: plain ? taxable.plus(discount) : taxable,
    discount: plain ? discount : dec(0),
    taxable,
    rate: dec(l.taxRate),
    cgst: dec(l.cgst).abs(),
    sgst: dec(l.sgst).abs(),
    igst: dec(l.igst).abs(),
    cessRate: dec(l.cessRate),
    cess: dec(l.cess).abs(),
    cgstRate: dec(l.cgstRate),
    sgstRate: dec(l.sgstRate),
    igstRate: dec(l.igstRate),
  };
}
