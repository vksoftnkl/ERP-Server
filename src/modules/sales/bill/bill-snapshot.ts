import { Prisma, SaleBill, SaleBillItem } from '@prisma/client';
import type { SaveBillDto } from './dto/save-bill.dto';
import type { BillChargePayload, BillTenderPayload } from './types/bill-api.types';
import {
  ON_ACCOUNT_TENDER_TYPES,
  TENDER_TYPE,
  isoDate,
  isoToday,
  num,
  round2,
} from '../posting/sales-doc.utils';
import {
  chargeInsideTaxable,
  chargePostsSeparately,
  signedCharge,
  splitRegisterCharges,
} from '../posting/sales-leg.sources';
import { oddTaxOf } from '../posting/sales-odd-tax';
import type { ChargeLegInput } from '../posting/types/sales-leg.types';
import type { CouponUse } from '../coupon/coupon-use.service';
import { type BillCouponRef, readDraftCoupons } from './bill-draft-coupons';
import { decodeTempCredit, type TempCreditDetails } from './bill-temp-credit';

/**
 * ONE shape of a bill that both `/validate` (a body the client has not saved)
 * and `/post` (a DRAFT read back from the tables) build, so the guards and the
 * leg builder run exactly the same code on either — flow §9's whole point.
 *
 * Every figure is a plain number here. Decimals, strings and nulls are
 * normalised at the edge and nowhere else.
 */
export interface BillSnapshotItem {
  sbiId: string | null;
  lineNo: number;
  splitNo: number;
  itemId: string;
  itemUnitId: string;
  godownId: string;
  lotId: string | null;
  /**
   * The line's price level (sbi_price_level; a body line with none or 0 takes the bill's).
   * Read by the RATE_BELOW_MIN guard to know a lot-priced line (R2 review m2). Optional:
   * a snapshot built without it judges every line's minimum as before.
   */
  priceLevel?: number | null;
  bucket: string;
  qty: number;
  /** sbi_net_qty: the quantity in the ORDER line's own terms (what soi_pending_qty counts in). */
  netQty?: number;
  /** sbi_case_qty and sbi_length_qty: with `qty` they make the net quantity. */
  caseQty?: number;
  lengthQty?: number;
  isFree: boolean;
  freeType: string | null;
  isService: boolean;
  rate: number;
  ratePreTax: number;
  minPrice: number | null;
  maxPrice: number | null;
  costPrice: number | null;
  grossAmt: number;
  taxableAmt: number;
  netAmt: number;
  taxId: string | null;
  taxPerc: number;
  cgstPerc: number;
  sgstPerc: number;
  igstPerc: number;
  cessPerc: number;
  cgstAmt: number;
  sgstAmt: number;
  igstAmt: number;
  cessAmt: number;
  acessAmt: number;
  hsnCode: string | null;
  itemDiscPerc: number;
  itemDiscAmt: number;
  splDiscAmt: number;
  schDiscAmt: number;
  billSchAmt: number;
  schemeId: string | null;
  srcDocType: string | null;
  srcDocId: string | null;
  srcDocYear: string | null;
  srcItemId: string | null;
  batchNo: string | null;
  batchDate: string | null;
  expiryDate: string | null;
  serialNo: string | null;
  toBaseFactor: number | null;
  weightQty: number | null;
  /** sbi_coupon_amt: the coupon part of `billSchAmt`, without GST. */
  couponAmt?: number;
  /** What a coupon is worked out on (sbi_net_gross, sbi_chrg_before_tax, sbi_chrg_after_tax ...). */
  netGross?: number;
  chargeBefore?: number;
  chargeAfter?: number;
  cessPerUnit?: number;
  acessPerc?: number;
  acessPerUnit?: number;
  costPreTax?: number | null;
}

/**
 * A charge row. `amount` and its own GST are SIGNED by cd_type (signedCharge):
 * the client stores a DEDUCT row positive, and this is where it turns negative.
 */
export interface BillSnapshotCharge {
  cdId: string | null;
  ledgerId: string | null;
  name: string | null;
  type: 'ADD' | 'DEDUCT';
  amount: number;
  separatelyPosted: boolean;
  beforeTax: boolean;
  /** cd_tax_apl — an after-tax charge carrying its own GST. */
  taxApl: boolean;
  /** Its amount already sits inside sb_taxable_amt (chargeInsideTaxable). */
  insideTaxable: boolean;
  /** cd_tax_code — the rate its own GST legs are tagged with. */
  taxId: string | null;
  cgst: number;
  sgst: number;
  igst: number;
  cess: number;
  /** Its GST rounded once (in cd_net_amt) less its CGST + SGST: a paisa at most, signed (oddTaxOf). */
  oddTax?: number;
  srcChargeId: string | null;
  srcAccYear: string | null;
  carryBasis: string | null;
}

export interface BillSnapshotTender {
  tdId: string | null;
  tenderId: string | null;
  tenderTypeId: number;
  tenderLedgerId: string | null;
  name: string | null;
  amount: number;
  unitsUsed: number;
  isPdc: boolean;
  tempCredit: TempCreditDetails | null;
}

export interface BillSnapshot {
  sbId: string | null;
  companyId: string;
  branchId: string;
  tenantId: string | null;
  accYear: string;
  refno: string | null;
  slno: bigint | null;
  usrRefno: string | null;
  billDate: string;
  billDatetime: Date;
  docType: string;
  billType: string;
  billMode: string;
  custId: string | null;
  custName: string;
  custAddr: string | null;
  custPlace: string | null;
  custPin: string | null;
  custGstin: string | null;
  custGstType: string | null;
  custStcd: string | null;
  posStcd: string | null;
  stateName: string | null;
  custPan: string | null;
  form60Ref: string | null;
  loyaltyMemberId: string | null;
  /** The bill's Loyalty tick (sbHasLoyalty). */
  hasLoyalty: boolean;
  salesmanId: string[];
  deviceId: string | null;
  deviceType: string | null;
  sessionId: string | null;
  userId: string;
  remarks: string | null;
  srcDocType: string | null;
  srcDocId: string | null;
  srcDocYear: string | null;
  revisionNo: number;
  grossAmt: number;
  itemDisc: number;
  splDisc: number;
  schDisc: number;
  billSchDisc: number;
  cashDisc: number;
  taxableAmt: number;
  cgstAmt: number;
  sgstAmt: number;
  igstAmt: number;
  cessAmt: number;
  taxAmt: number;
  roundOff: number;
  tcsAmt: number;
  billAmt: number;
  /** ADVANCE set-offs (sb_advance_amt). */
  advanceAmt: number;
  /** Credit-note set-offs (sb_note_adj_amt). */
  noteAdjAmt: number;
  paidAmt: number;
  tenderAmt: number;
  items: BillSnapshotItem[];
  charges: BillSnapshotCharge[];
  tenders: BillSnapshotTender[];
  /**
   * The transport band as the BODY carries it (sbTransporterId /
   * sbTransporterName / sbLrNo), for a `/validate` of a draft not saved yet.
   * `undefined` when the body says nothing about transport, so the e-way guard
   * reads the stored band; all-null when the body clears it. Snapshots built
   * from stored rows leave it undefined — their band is in txn_transport_detail.
   */
  transport?: { transporterId: string | null; transporterName: string | null; lrNo: string | null };
  /** sb_price_level and sb_round_off_step. */
  priceLevel?: number;
  roundOffStep?: number | null;
  /** The coupons on the bill, by number. */
  coupons?: BillCouponRef[];
  /** Set by the coupon check: the uses to write, and the hidden offers of these coupons. */
  couponUses?: CouponUse[];
  couponSchemeIds?: string[];
}

export function snapshotFromRows(
  bill: SaleBill,
  items: SaleBillItem[],
  charges: BillChargePayload[],
  tenders: BillTenderPayload[],
): BillSnapshot {
  return withChallanSourceRule({
    sbId: bill.sbId,
    companyId: bill.sbCompanyId,
    branchId: bill.sbBranchId,
    tenantId: bill.sbTenantId,
    accYear: bill.sbAccYear,
    refno: bill.sbBillRefno,
    slno: bill.sbBillSlno,
    usrRefno: bill.sbUsrRefno,
    billDate: isoDate(bill.sbBillDate) ?? isoToday(),
    billDatetime: bill.sbBillDatetime,
    docType: bill.sbDocType,
    billType: bill.sbBillType,
    billMode: bill.sbBillMode,
    custId: bill.sbCustId,
    custName: bill.sbCustName,
    custAddr: bill.sbCustAddr,
    custPlace: bill.sbCustPlace,
    custPin: bill.sbCustPin,
    custGstin: bill.sbCustGstin,
    custGstType: bill.sbCustGstType,
    custStcd: bill.sbCustStcd,
    posStcd: bill.sbPosStcd,
    stateName: bill.sbStateName,
    custPan: bill.sbCustPan,
    form60Ref: bill.sbForm60Ref,
    loyaltyMemberId: bill.sbLoyaltyMemberId,
    hasLoyalty: bill.sbHasLoyalty ?? false,
    salesmanId: bill.sbSalesmanId ?? [],
    deviceId: bill.sbDeviceId,
    deviceType: bill.sbDeviceType,
    sessionId: bill.sbSessionId,
    userId: bill.sbUserId,
    remarks: bill.sbRemarks,
    srcDocType: bill.sbSrcDocType,
    srcDocId: bill.sbSrcDocId,
    srcDocYear: bill.sbSrcDocYear?.trim() ?? null,
    revisionNo: bill.sbRevisionNo,
    grossAmt: num(bill.sbGrossAmt),
    itemDisc: num(bill.sbItemDisc),
    splDisc: num(bill.sbSplDisc),
    schDisc: num(bill.sbSchDisc),
    billSchDisc: num(bill.sbBillSchDisc),
    cashDisc: num(bill.sbCashDisc),
    taxableAmt: num(bill.sbTaxableAmt),
    cgstAmt: num(bill.sbCgstAmt),
    sgstAmt: num(bill.sbSgstAmt),
    igstAmt: num(bill.sbIgstAmt),
    cessAmt: num(bill.sbCessAmt),
    taxAmt: num(bill.sbTaxAmt),
    roundOff: num(bill.sbRoundOff),
    tcsAmt: num(bill.sbTcsAmt),
    billAmt: num(bill.sbBillAmt),
    advanceAmt: num(bill.sbAdvanceAmt),
    noteAdjAmt: num(bill.sbNoteAdjAmt),
    paidAmt: num(bill.sbPaidAmt),
    tenderAmt: num(bill.sbTenderAmt),
    priceLevel: bill.sbPriceLevel,
    roundOffStep: decimalOrNull(bill.sbRoundOffStep),
    coupons: readDraftCoupons(bill.sbDraftCoupons),
    items: items.map((i) => ({
      sbiId: i.sbiId,
      lineNo: i.sbiLineNo,
      splitNo: i.sbiSplitNo,
      itemId: i.sbiItemId,
      itemUnitId: i.sbiItemUnitId,
      godownId: i.sbiGodownId,
      lotId: i.sbiLotId,
      priceLevel: i.sbiPriceLevel,
      bucket: i.sbiBucket ?? 'SALEABLE',
      qty: num(i.sbiBillQty),
      netQty: num(i.sbiNetQty),
      caseQty: num(i.sbiCaseQty),
      lengthQty: num(i.sbiLengthQty),
      isFree: i.sbiIsFree,
      freeType: i.sbiFreeType,
      isService: i.sbiIsService,
      rate: num(i.sbiRate),
      ratePreTax: num(i.sbiRatePreTax),
      minPrice: i.sbiMinPrice === null ? null : num(i.sbiMinPrice),
      maxPrice: i.sbiMaxPrice === null ? null : num(i.sbiMaxPrice),
      costPrice: i.sbiCostPrice === null ? null : num(i.sbiCostPrice),
      grossAmt: num(i.sbiGrossAmt),
      taxableAmt: num(i.sbiTaxableAmt),
      netAmt: num(i.sbiNetAmt),
      taxId: i.sbiTaxId,
      taxPerc: num(i.sbiTaxPerc),
      cgstPerc: num(i.sbiCgstPerc),
      sgstPerc: num(i.sbiSgstPerc),
      igstPerc: num(i.sbiIgstPerc),
      cessPerc: num(i.sbiCessPerc),
      cgstAmt: num(i.sbiCgstAmt),
      sgstAmt: num(i.sbiSgstAmt),
      igstAmt: num(i.sbiIgstAmt),
      cessAmt: num(i.sbiCessAmt),
      acessAmt: num(i.sbiAcessAmt),
      hsnCode: i.sbiHsnCode,
      itemDiscPerc: num(i.sbiItemDiscPerc),
      itemDiscAmt: num(i.sbiItemDiscAmt),
      splDiscAmt: num(i.sbiSplDiscAmt),
      schDiscAmt: num(i.sbiSchDiscAmt),
      billSchAmt: num(i.sbiBillSchAmt),
      schemeId: i.sbiSchemeId,
      srcDocType: i.sbiSrcDocType,
      srcDocId: i.sbiSrcDocId,
      srcDocYear: i.sbiSrcDocYear?.trim() ?? null,
      srcItemId: i.sbiSrcItemId,
      batchNo: i.sbiBatchNo,
      batchDate: isoDate(i.sbiBatchDate),
      expiryDate: isoDate(i.sbiExpiryDate),
      serialNo: i.sbiSerialNo,
      toBaseFactor: num(i.sbiToBaseFactor) || null,
      weightQty: i.sbiWeightQty === null ? null : num(i.sbiWeightQty),
      couponAmt: num(i.sbiCouponAmt),
      netGross: num(i.sbiNetGross),
      chargeBefore: num(i.sbiChrgBeforeTax),
      chargeAfter: num(i.sbiChrgAfterTax),
      cessPerUnit: num(i.sbiCessPerUnit),
      acessPerc: num(i.sbiAcessPerc),
      acessPerUnit: num(i.sbiAcessPerUnit),
      costPreTax: decimalOrNull(i.sbiCostPreTax),
    })),
    charges: charges.map((c) => ({
      cdId: c.cdId,
      ledgerId: c.cdLedgerCode,
      name: c.cdChgName,
      type: chargeTypeOf(c.cdType),
      ...signedCharge(c),
      oddTax: chargeOddTaxOf(c),
      separatelyPosted: chargePostsSeparately(c),
      beforeTax: c.cdBeforeTax,
      taxApl: c.cdTaxApl,
      insideTaxable: chargeInsideTaxable(c),
      taxId: c.cdTaxCode ?? null,
      srcChargeId: c.cdSrcCdId,
      srcAccYear: c.cdSrcAccYear,
      carryBasis: c.cdCarryBasis,
    })),
    tenders: tenders.map((t) => ({
      tdId: t.tdId,
      tenderId: t.tdTenderId,
      tenderTypeId: Number(t.tdTenderTypeId),
      tenderLedgerId: t.tdTenderLedgerId,
      name: t.tdTenderName,
      amount: num(t.tdAmount),
      unitsUsed: num(t.tdUnitsUsed),
      isPdc: t.tdIsPdc,
      tempCredit: decodeTempCredit({
        tdTenderTypeId: t.tdTenderTypeId,
        tdBankName: t.tdBankName,
        tdRefNo: t.tdRefNo,
        tdPayerVpa: t.tdPayerVpa,
        tdNotes: t.tdNotes,
      }),
    })),
  });
}

function decimalOrNull(v: Prisma.Decimal | string | number | null | undefined): number | null {
  return v === null || v === undefined ? null : num(v);
}

/** A tender master row, for a `/validate` body whose tender rows carry only `tdTenderId`. */
export interface TenderMasterRow {
  tnd_id: string;
  tnd_name: string | null;
  tnd_type_id: number;
  tnd_ledger_id: string | null;
}

/** The band the body carries, or `undefined` when it carries none of its keys. */
function transportFromDto(dto: SaveBillDto): BillSnapshot['transport'] {
  if (
    dto.sbTransporterId === undefined &&
    dto.sbTransporterName === undefined &&
    dto.sbLrNo === undefined
  ) {
    return undefined;
  }
  return {
    transporterId: dto.sbTransporterId ?? null,
    transporterName: dto.sbTransporterName ?? null,
    lrNo: dto.sbLrNo ?? null,
  };
}

/**
 * charge_master.chg_type by chg_id, for a request charge row that does not say
 * its cdType (BillService.chargeTypesOf). The save gives such a row the same
 * type, so `/validate` and `/post` read one sign.
 */
export type ChargeTypeMap = Map<string, string>;

function chargeTypeOf(v: string | null | undefined): 'ADD' | 'DEDUCT' {
  return v === 'DEDUCT' ? 'DEDUCT' : 'ADD';
}

/** The odd paisa of a charge's own GST, with the sign of the charge. */
function chargeOddTaxOf(
  c: Parameters<typeof signedCharge>[0] & { cdNetAmt?: string | number | null },
): number {
  const s = signedCharge(c);
  const parts = [s.amount, s.cgst, s.sgst, s.igst, s.cess].reduce(
    (t, v) => t.plus(v),
    new Prisma.Decimal(0),
  );
  const net = c.cdNetAmt ?? null;
  const signedNet = net !== null && c.cdType === 'DEDUCT' ? -Math.abs(num(net)) : net;
  return oddTaxOf(signedNet, parts, s.igst).toNumber();
}

export function snapshotFromDto(
  dto: SaveBillDto,
  tenderMasters: Map<string, TenderMasterRow>,
  chargeTypes: ChargeTypeMap = new Map(),
  /** Txn date rule P0 §4.4: the business day (ctx.businessToday) a bill with no date takes. */
  today: string = isoToday(),
): BillSnapshot {
  const billDate = dto.sbBillDate ?? today;
  return withChallanSourceRule({
    transport: transportFromDto(dto),
    sbId: dto.sbId ?? null,
    companyId: dto.sbCompanyId,
    branchId: dto.sbBranchId,
    tenantId: dto.sbTenantId ?? null,
    accYear: dto.sbAccYear,
    refno: null,
    slno: null,
    usrRefno: dto.sbUsrRefno ?? null,
    billDate,
    billDatetime: dto.sbBillDatetime ? new Date(dto.sbBillDatetime) : new Date(),
    docType: dto.sbDocType ?? 'TAX_INVOICE',
    billType: dto.sbBillType ?? 'CASH',
    billMode: dto.sbBillMode ?? 'WHOLESALE',
    custId: dto.sbCustId ?? null,
    custName: dto.sbCustName,
    custAddr: dto.sbCustAddr ?? null,
    custPlace: dto.sbCustPlace ?? null,
    custPin: dto.sbCustPin ?? null,
    custGstin: dto.sbCustGstin ?? null,
    custGstType: dto.sbCustGstType ?? null,
    custStcd: dto.sbCustStcd ?? null,
    posStcd: dto.sbPosStcd ?? null,
    stateName: dto.sbStateName ?? null,
    custPan: dto.sbCustPan ?? null,
    form60Ref: dto.sbForm60Ref ?? null,
    loyaltyMemberId: dto.sbLoyaltyMemberId ?? null,
    hasLoyalty: dto.sbHasLoyalty ?? false,
    salesmanId: dto.sbSalesmanId ?? [],
    deviceId: dto.sbDeviceId,
    deviceType: dto.sbDeviceType,
    sessionId: dto.sbSessionId ?? null,
    userId: dto.sbUserId,
    remarks: dto.sbRemarks ?? null,
    srcDocType: dto.sbSrcDocType ?? null,
    srcDocId: dto.sbSrcDocId ?? null,
    srcDocYear: dto.sbSrcDocYear ?? null,
    revisionNo: 1,
    grossAmt: num(dto.sbGrossAmt),
    itemDisc: num(dto.sbItemDisc),
    splDisc: num(dto.sbSplDisc),
    schDisc: num(dto.sbSchDisc),
    billSchDisc: num(dto.sbBillSchDisc),
    cashDisc: num(dto.sbCashDisc),
    taxableAmt: num(dto.sbTaxableAmt),
    cgstAmt: num(dto.sbCgstAmt),
    sgstAmt: num(dto.sbSgstAmt),
    igstAmt: num(dto.sbIgstAmt),
    cessAmt: num(dto.sbCessAmt),
    taxAmt: num(dto.sbTaxAmt),
    roundOff: num(dto.sbRoundOff),
    tcsAmt: num(dto.sbTcsAmt),
    billAmt: num(dto.sbBillAmt),
    advanceAmt: num(dto.sbAdvanceAmt),
    noteAdjAmt: num(dto.sbNoteAdjAmt),
    paidAmt: num(dto.sbPaidAmt),
    tenderAmt: num(dto.sbTenderAmt),
    priceLevel: dto.sbPriceLevel,
    roundOffStep: decimalOrNull(dto.sbRoundOffStep),
    coupons: (dto.sbCoupons ?? []).map((c) => ({
      lcpCode: c.lcpCode,
      amount: decimalOrNull(c.amount),
    })),
    items: (dto.items ?? []).map((i, idx) => ({
      sbiId: i.sbiId ?? null,
      lineNo: i.sbiLineNo ?? idx + 1,
      splitNo: i.sbiSplitNo ?? 1,
      itemId: i.sbiItemId,
      itemUnitId: i.sbiItemUnitId,
      godownId: i.sbiGodownId,
      lotId: i.sbiLotId ?? null,
      priceLevel: i.sbiPriceLevel ? i.sbiPriceLevel : (dto.sbPriceLevel ?? null),
      bucket: i.sbiBucket ?? 'SALEABLE',
      qty: num(i.sbiBillQty),
      netQty: num(i.sbiNetQty),
      caseQty: num(i.sbiCaseQty),
      lengthQty: num(i.sbiLengthQty),
      isFree: i.sbiIsFree ?? false,
      freeType: i.sbiFreeType ?? null,
      isService: i.sbiIsService ?? false,
      rate: num(i.sbiRate),
      ratePreTax: num(i.sbiRatePreTax),
      minPrice: i.sbiMinPrice === null || i.sbiMinPrice === undefined ? null : num(i.sbiMinPrice),
      maxPrice: i.sbiMaxPrice === null || i.sbiMaxPrice === undefined ? null : num(i.sbiMaxPrice),
      costPrice:
        i.sbiCostPrice === null || i.sbiCostPrice === undefined ? null : num(i.sbiCostPrice),
      grossAmt: num(i.sbiGrossAmt),
      taxableAmt: num(i.sbiTaxableAmt),
      netAmt: num(i.sbiNetAmt),
      taxId: (i as unknown as { sbiTaxId?: string | null }).sbiTaxId ?? null,
      taxPerc: num(i.sbiTaxPerc),
      cgstPerc: num(i.sbiCgstPerc),
      sgstPerc: num(i.sbiSgstPerc),
      igstPerc: num(i.sbiIgstPerc),
      cessPerc: num(i.sbiCessPerc),
      cgstAmt: num(i.sbiCgstAmt),
      sgstAmt: num(i.sbiSgstAmt),
      igstAmt: num(i.sbiIgstAmt),
      cessAmt: num(i.sbiCessAmt),
      acessAmt: num((i as unknown as { sbiAcessAmt?: string | number }).sbiAcessAmt),
      hsnCode: i.sbiHsnCode ?? null,
      itemDiscPerc: num(i.sbiItemDiscPerc),
      itemDiscAmt: num(i.sbiItemDiscAmt),
      splDiscAmt: num(i.sbiSplDiscAmt),
      schDiscAmt: num(i.sbiSchDiscAmt),
      billSchAmt: num(i.sbiBillSchAmt),
      schemeId: (i as unknown as { sbiSchemeId?: string | null }).sbiSchemeId ?? null,
      srcDocType: i.sbiSrcDocType ?? null,
      srcDocId: i.sbiSrcDocId ?? null,
      srcDocYear: i.sbiSrcDocYear ?? null,
      srcItemId: i.sbiSrcItemId ?? null,
      batchNo: i.sbiBatchNo ?? null,
      batchDate: i.sbiBatchDate ?? null,
      expiryDate: i.sbiExpiryDate ?? null,
      serialNo: i.sbiSerialNo ?? null,
      toBaseFactor: num(i.sbiToBaseFactor) || null,
      weightQty:
        i.sbiWeightQty === null || i.sbiWeightQty === undefined ? null : num(i.sbiWeightQty),
      couponAmt: num(i.sbiCouponAmt),
      netGross: num(i.sbiNetGross),
      chargeBefore: num(i.sbiChrgBeforeTax),
      chargeAfter: num(i.sbiChrgAfterTax),
      cessPerUnit: num(i.sbiCessPerUnit),
      acessPerc: num(i.sbiAcessPerc),
      acessPerUnit: num(i.sbiAcessPerUnit),
      costPreTax: decimalOrNull(i.sbiCostPreTax),
    })),
    charges: (dto.charges ?? []).map((c) => {
      const type = chargeTypeOf(c.cdType ?? (c.cdChgId ? chargeTypes.get(c.cdChgId) : undefined));
      return {
        cdId: c.cdId ?? null,
        ledgerId: c.cdLedgerCode ?? null,
        name: c.cdChgName ?? null,
        type,
        ...signedCharge({ ...c, cdType: type }),
        oddTax: chargeOddTaxOf({ ...c, cdType: type }),
        separatelyPosted: chargePostsSeparately(c),
        beforeTax: c.cdBeforeTax ?? false,
        taxApl: c.cdTaxApl ?? false,
        insideTaxable: chargeInsideTaxable(c),
        taxId: c.cdTaxCode ?? null,
        srcChargeId: c.cdSrcCdId ?? null,
        srcAccYear: c.cdSrcAccYear ?? null,
        carryBasis: c.cdCarryBasis ?? null,
      };
    }),
    tenders: (dto.tenders ?? []).map((t) => {
      const master = t.tdTenderId ? tenderMasters.get(t.tdTenderId) : undefined;
      const typeId =
        t.tdTenderTypeId !== undefined ? Number(t.tdTenderTypeId) : (master?.tnd_type_id ?? 0);
      return {
        tdId: t.tdId ?? null,
        tenderId: t.tdTenderId ?? null,
        tenderTypeId: typeId,
        tenderLedgerId: t.tdTenderLedgerId ?? master?.tnd_ledger_id ?? null,
        name: master?.tnd_name ?? null,
        amount: num(t.tdAmount),
        unitsUsed: num(t.tdUnitsUsed),
        isPdc: t.tdIsPdc ?? false,
        tempCredit:
          typeId === TENDER_TYPE.TEMP_CREDIT && t.tempCredit
            ? {
                name: t.tempCredit.name,
                mobile: t.tempCredit.mobile,
                place: t.tempCredit.place ?? null,
                addr: t.tempCredit.addr ?? null,
                idRef: t.tempCredit.idRef ?? null,
                days: t.tempCredit.days ?? 0,
                notes: t.tempCredit.notes ?? null,
              }
            : null,
      };
    }),
  });
}

// ─── N1: the header source of a bill made from several challans ────────────

/** A bill line's / header's source type for a challan, and for an order. */
export const BILL_SRC_DELIVERY_CHALLAN = 'DELIVERY_CHALLAN';
export const BILL_SRC_SALES_ORDER = 'SALES_ORDER';

const isGoods = (line: Pick<BillSnapshotItem, 'isService' | 'qty'>): boolean =>
  !line.isService && line.qty > 0;

/** A goods line this bill itself takes off the shelf: not a service, and not delivered on a challan. */
export function movesGoods(
  line: Pick<BillSnapshotItem, 'isService' | 'qty' | 'srcDocType'>,
): boolean {
  return isGoods(line) && line.srcDocType !== BILL_SRC_DELIVERY_CHALLAN;
}

/** The bill has goods and every one of them went out on a challan: no e-way bill of its own. */
export function goodsAlreadyMoved(
  lines: readonly Pick<BillSnapshotItem, 'isService' | 'qty' | 'srcDocType'>[],
): boolean {
  return lines.some(isGoods) && !lines.some(movesGoods);
}

/**
 * How many distinct challans the lines name (by sbi_src_doc_id + its year).
 * A challan line that does not name its challan is not counted.
 */
export function distinctChallanCount(
  lines: readonly {
    srcDocType?: string | null;
    srcDocId?: string | null;
    srcDocYear?: string | null;
  }[],
): number {
  const keys = new Set<string>();
  for (const l of lines) {
    if (l.srcDocType === BILL_SRC_DELIVERY_CHALLAN && l.srcDocId) {
      keys.add(`${l.srcDocId}|${(l.srcDocYear ?? '').trim()}`);
    }
  }
  return keys.size;
}

/**
 * Challan plan §5.4 / decision 26: when the lines name two or more distinct
 * challans, the header names no source (`sb_src_doc_*` NULL); the client's
 * value is ignored. A header that names a SALES_ORDER (whole-order import) is
 * never touched.
 */
export function headerSourceCleared(
  headerSrcDocType: string | null | undefined,
  lines: Parameters<typeof distinctChallanCount>[0],
): boolean {
  return headerSrcDocType !== BILL_SRC_SALES_ORDER && distinctChallanCount(lines) >= 2;
}

function withChallanSourceRule(snap: BillSnapshot): BillSnapshot {
  if (headerSourceCleared(snap.srcDocType, snap.items)) {
    snap.srcDocType = null;
    snap.srcDocId = null;
    snap.srcDocYear = null;
  }
  return snap;
}

/**
 * The same rule on a save body, before anything reads it (the header write,
 * the delivery mode, the snapshot): its sbSrcDoc* become null. Idempotent.
 */
export function applyChallanSourceRule(dto: SaveBillDto): void {
  if (dto.items === undefined) {
    return;
  }
  const lines = dto.items.map((i) => ({
    srcDocType: i.sbiSrcDocType ?? null,
    srcDocId: i.sbiSrcDocId ?? null,
    srcDocYear: i.sbiSrcDocYear ?? null,
  }));
  if (headerSourceCleared(dto.sbSrcDocType, lines)) {
    dto.sbSrcDocType = null;
    dto.sbSrcDocId = null;
    dto.sbSrcDocRefno = null;
    dto.sbSrcDocDate = null;
    dto.sbSrcDocYear = null;
  }
}

// ─── derived figures every guard and leg builder reads ─────────────────────

export function isCreditTender(t: BillSnapshotTender): boolean {
  return ON_ACCOUNT_TENDER_TYPES.includes(t.tenderTypeId);
}

/** Money that actually settled the bill: every tender but CREDIT / TEMP_CR / RRN. */
export function settledByTenders(snap: BillSnapshot): number {
  return round2(snap.tenders.filter((t) => !isCreditTender(t)).reduce((s, t) => s + t.amount, 0));
}

export function cashTendered(snap: BillSnapshot): number {
  return round2(
    snap.tenders
      .filter((t) => t.tenderTypeId === TENDER_TYPE.CASH)
      .reduce((s, t) => s + t.amount, 0),
  );
}

/** Everything the bill's set-offs settle: advances plus credit notes. */
export function setOffAmtOf(snap: BillSnapshot): number {
  return round2(snap.advanceAmt + snap.noteAdjAmt);
}

/** Σ the lines' own GST and cess — what the SALES tax legs carry. */
function lineTaxOf(snap: BillSnapshot): number {
  return snap.items.reduce(
    (s, i) => s + i.cgstAmt + i.sgstAmt + i.igstAmt + i.cessAmt + i.acessAmt,
    0,
  );
}

/** Σ the signed own GST of the charges that post separately (P0.3). */
export function chargeTaxOf(snap: BillSnapshot): number {
  return round2(
    snap.charges
      .filter((c) => c.separatelyPosted)
      .reduce((s, c) => s + c.cgst + c.sgst + c.igst + c.cess, 0),
  );
}

/**
 * The whole tax of the bill as sb_tax_amt states it: the lines' GST plus each
 * separately posted charge's own GST, signed — the client nets a deducting
 * charge's GST out of sb_tax_amt and adds a freight charge's in (P0.3).
 */
export function docTaxOf(snap: BillSnapshot): number {
  return round2(lineTaxOf(snap) + chargeTaxOf(snap));
}

/**
 * The SALES leg: the bill's taxable value less every separately posted charge
 * that already sits inside it, signed (P0.2 / P0.3). Such a charge posts on its
 * own ledger, so SALES must not carry it too:
 *  - a before-tax cd_sep_post deduction ("New Reg") comes back out, so SALES
 *    shows the gross and the deduction is DR its own ledger;
 *  - an after-tax charge with its own GST (freight) comes out, so it is CR on
 *    its ledger once, not in SALES as well.
 */
export function salesAmountOf(snap: BillSnapshot): number {
  return round2(
    snap.taxableAmt -
      snap.charges
        .filter((c) => c.separatelyPosted && c.insideTaxable)
        .reduce((s, c) => s + c.amount, 0),
  );
}

/**
 * What the party is debited for — the same arithmetic as `buildBillLegs` run
 * on `salesAmountOf` and `chargeLegsOf`: so a charge inside the taxable value is
 * counted once, and only an after-tax charge without GST adds to it.
 */
export function partyDebitOf(snap: BillSnapshot, schemeSeparately: boolean): number {
  const charges = snap.charges
    .filter((c) => c.separatelyPosted)
    .reduce((s, c) => s + c.amount + c.cgst + c.sgst + c.igst + c.cess, 0);
  return round2(
    salesAmountOf(snap) +
      lineTaxOf(snap) +
      charges +
      snap.roundOff +
      snap.tcsAmt -
      snap.cashDisc -
      (schemeSeparately ? snap.schDisc + snap.billSchDisc : 0),
  );
}

/** The charge rows as `buildBillLegs` reads them: signed, with their own tax rate. */
export function chargeLegsOf(snap: BillSnapshot): ChargeLegInput[] {
  return snap.charges.map((c) => ({
    ledgerId: c.ledgerId,
    amount: c.amount,
    separatelyPosted: c.separatelyPosted,
    taxId: c.taxId,
    cgst: c.cgst,
    sgst: c.sgst,
    igst: c.igst,
    cess: c.cess,
    name: c.name,
  }));
}

/**
 * The register's other charge / deduction: EVERY charge row's signed AMOUNT,
 * net of its own GST. That GST is already in the register's CGST / SGST /
 * IGST / cess columns (they come from the bill header, which carries it), so
 * adding it here too would show it twice (P0 R1). Net, gross − discount +
 * other charge = taxable holds for a charge inside the taxable value.
 *
 * A before-tax row that is NOT posted separately ("CD - BEFORE TAX") counts
 * too (gap 50, P0 case M3): it posts no leg of its own — SALES absorbs it —
 * but it moved the lines' taxable value, so the register must show it or
 * gross − discount + other charge ≠ taxable.
 */
export function registerChargesOf(snap: BillSnapshot): { other: number; deduction: number } {
  return splitRegisterCharges(
    snap.charges.filter((c) => c.separatelyPosted || c.beforeTax).map((c) => c.amount),
  );
}

export function decimal(v: number): Prisma.Decimal {
  return new Prisma.Decimal(round2(v).toFixed(2));
}
