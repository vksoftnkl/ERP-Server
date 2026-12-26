import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import {
  NullableDateString,
  NullableInteger,
  NullableLowerMaxString,
  NullableUpperMaxString,
  NullableNumber,
  NullableStringStrict,
  NullableUuid,
  OptionalBoolean,
  OptionalDateString,
  OptionalInteger,
  OptionalNumber,
  OptionalUuid,
  RequiredInteger,
  RequiredUuid,
  TrimmedString,
} from 'src/common/dto/dtoDecorators';
import { SaveChargeDetailDto } from '../../../master/charge-detail/dto/save-charge-detail.dto';
import { SaveTenderDetailDto } from '../../../accountsModule/tenderDetail/dto/save-tender-detail.dto';
import { SaveBillAdjustmentDto } from './save-bill-adjustment.dto';
import { SaveBillCouponDto } from './save-bill-coupon.dto';
import { SaveBillItemDto } from './save-bill-item.dto';
// An array of uuids: undefined leaves the column untouched, null/'' clears it
// to an empty array, and a non-array/non-string input is left for IsUUID to
// reject.
//
// null is deliberately NOT passed through. sbSalesmanId/sbLoadmanId/sbPackedId
// are uuid[] columns (Prisma `String[]`), and a Prisma scalar list has no
// nullable form: `null` fails to match SaleBillUncheckedCreateInput, Prisma
// falls back to the checked variant, and the save dies on the misleading
// "Argument `customer` is missing" instead. An empty array is what "cleared"
// means for these columns anyway.
const toUuidArray = (value: unknown): string[] | undefined => {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return [];
  }
  if (Array.isArray(value)) {
    return value.map((entry) => (typeof entry === 'string' ? entry.trim() : String(entry)));
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
  }
  return value as string[];
};
const NullableUuidArray = () =>
  applyDecorators(
    IsOptional(),
    Transform(({ value }: { value: unknown }) => toUuidArray(value)),
    IsArray(),
    IsUUID('all', { each: true }),
  );
export class SaveBillDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'When provided, request updates the existing bill',
  })
  @OptionalUuid()
  sbId?: string;
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  sbCompanyId!: string;
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  sbBranchId!: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbTenantId?: string | null;
  @ApiProperty({ minLength: 9, maxLength: 9 })
  @TrimmedString(9)
  sbAccYear!: string;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbSessionId?: string | null;
  // Records which counter/till raised the document. The number series itself is
  // no longer counter-owned (see sbBillSlno / sbBillRefno below), and
  // sb_counter_id is nullable, so a caller with no counter may omit it or send
  // null.
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'The counter/device that raised this document',
  })
  @NullableUuid()
  sbCounterId?: string | null;
  @ApiProperty({ maxLength: 20 })
  @TrimmedString(20)
  @IsNotEmpty()
  sbDeviceType!: string;
  @ApiProperty({
    description: 'Originating device identifier (fingerprint / hostname, not a uuid)',
  })
  @TrimmedString()
  @IsNotEmpty()
  sbDeviceId!: string;
  @ApiPropertyOptional({
    maxLength: 30,
    nullable: true,
    description: "TAX_INVOICE / BILL_OF_SUPPLY — defaults to 'TAX_INVOICE'",
  })
  @NullableStringStrict(30)
  sbDocType?: string | null;
  @ApiPropertyOptional({
    maxLength: 20,
    nullable: true,
    description: "CASH / CREDIT — defaults to 'CASH'",
  })
  @NullableStringStrict(20)
  sbBillType?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbCategoryId?: string | null;
  @ApiProperty()
  @RequiredInteger()
  sbPriceLevel!: number;
  // Voucher Types plan §7.4: the voucher type the bill is numbered and posted
  // under — 3 Sales Bill, or one of the company's child types (/bills/
  // voucher-type-choices). Read at the first save only; a later save that names
  // another type is refused 409 VT_BILL_TYPE_LOCKED (Q5).
  @ApiPropertyOptional({
    nullable: true,
    description:
      'Voucher type from /bills/voucher-type-choices. Omitted on a company with no child types = 3. ' +
      'Fixed after the first save (VT_BILL_TYPE_LOCKED).',
  })
  @NullableInteger()
  sbVchrTypeId?: number | null;
  // Delivery tracking plan §8.4 item 1 (Q3, decisions 42 / 43). INSTANT: given
  // at the counter (no delivery tracking); PICKUP / DISPATCH: the goods wait in
  // the godown for a Delivery Note. Absent on the first save = POS → INSTANT,
  // else the voucher type's vchr_delivery_mode (child → Sales Bill), else
  // INSTANT; a bill made from an order whose type is not Instant follows the
  // order (Store pickup → PICKUP, else DISPATCH, N5). A POS bill is always
  // INSTANT (422 BILL_DELIVERY_MODE_POS). Fixed once posted: amend may not
  // change it (409 BILL_DELIVERY_MODE_LOCKED) — POST /deliveries/mode switches
  // Pickup ↔ Dispatch.
  @ApiPropertyOptional({
    enum: ['INSTANT', 'PICKUP', 'DISPATCH'],
    nullable: true,
    description:
      'INSTANT | PICKUP | DISPATCH. Omit for the default (POS → INSTANT; else the voucher type\'s mode; ' +
      'a bill from a Sales Order follows the order unless the type is Instant). Kept on later draft saves when omitted. ' +
      '422 BILL_DELIVERY_MODE_POS (POS bill not INSTANT); 409 BILL_DELIVERY_MODE_LOCKED (amend changing it).',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() || null : value,
  )
  @IsIn(['INSTANT', 'PICKUP', 'DISPATCH', null])
  sbDeliveryMode?: string | null;
  // Both are assigned on create from the bill voucher sequence
  // (accounts.acc_voucher_seq, vchr_type_id 22) and are immutable afterwards.
  // They stay on the DTO so clients that still send them are not rejected by
  // forbidNonWhitelisted, but whatever they send is ignored.
  @ApiPropertyOptional({
    readOnly: true,
    description: 'Ignored — assigned from the bill voucher sequence on create',
  })
  @NullableNumber()
  sbBillSlno?: string | number;
  @ApiPropertyOptional({
    readOnly: true,
    maxLength: 100,
    nullable: true,
    description: 'Ignored — generated from the bill voucher sequence on create',
  })
  @NullableStringStrict(100)
  sbBillRefno?: string | null;
  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @NullableStringStrict(100)
  sbUsrRefno?: string | null;
  @ApiPropertyOptional({ type: 'string', format: 'date', description: "Defaults to today's date" })
  @OptionalDateString()
  sbBillDate?: string;
  @ApiPropertyOptional({
    type: 'string',
    format: 'date-time',
    description: 'Defaults to the save time',
  })
  @OptionalDateString()
  sbBillDatetime?: string;
  @ApiPropertyOptional({ nullable: true })
  @NullableInteger()
  sbDueDays?: number | null;
  @ApiPropertyOptional({ type: 'string', format: 'date', nullable: true })
  @NullableDateString()
  sbDueDate?: string | null;
  @ApiPropertyOptional({
    maxLength: 30,
    nullable: true,
    description: 'Document this bill was raised from: quotation, sales order, delivery challan',
  })
  @NullableStringStrict(30)
  sbSrcDocType?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbSrcDocId?: string | null;
  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @NullableStringStrict(100)
  sbSrcDocRefno?: string | null;
  @ApiPropertyOptional({ type: 'string', format: 'date', nullable: true })
  @NullableDateString()
  sbSrcDocDate?: string | null;
  @ApiPropertyOptional({
    maxLength: 9,
    nullable: true,
    example: '2026-2027',
    description:
      "The source document's OWN accounting year — with sbSrcDocId, that document's primary key",
  })
  @NullableStringStrict(9)
  sbSrcDocYear?: string | null;
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'Customer master row this bill was billed to. NULL for a walk-in: the name is still snapshotted in sbCustName, but there is no ledger to post a credit against',
  })
  @NullableUuid()
  sbCustId?: string | null;
  @ApiProperty({ maxLength: 200 })
  @TrimmedString(200)
  @IsNotEmpty()
  sbCustName!: string;
  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @NullableStringStrict(500)
  sbCustAddr?: string | null;
  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @NullableStringStrict(100)
  sbCustPlace?: string | null;
  @ApiPropertyOptional({ maxLength: 10, nullable: true })
  @NullableStringStrict(10)
  sbCustPin?: string | null;
  @ApiPropertyOptional({ maxLength: 20, nullable: true })
  @NullableStringStrict(20)
  sbCustPhone?: string | null;
  @ApiPropertyOptional({ maxLength: 15, nullable: true })
  @NullableStringStrict(15)
  sbCustGstin?: string | null;
  @ApiPropertyOptional({ maxLength: 20, nullable: true })
  @NullableStringStrict(20)
  sbCustGstType?: string | null;
  @ApiPropertyOptional({ minLength: 2, maxLength: 2, nullable: true })
  @NullableStringStrict(2)
  sbCustStcd?: string | null;
  @ApiPropertyOptional({
    minLength: 2,
    maxLength: 2,
    nullable: true,
    description: 'Place of supply: decides CGST+SGST vs IGST',
  })
  @NullableStringStrict(2)
  sbPosStcd?: string | null;
  @ApiPropertyOptional({
    maxLength: 100,
    nullable: true,
    description: 'Snapshot of the state name',
  })
  @NullableStringStrict(100)
  sbStateName?: string | null;
  @ApiPropertyOptional()
  @OptionalBoolean()
  sbHasLoad?: boolean;
  @ApiPropertyOptional()
  @OptionalBoolean()
  sbHasUnload?: boolean;
  @ApiPropertyOptional()
  @OptionalBoolean()
  sbHasFreight?: boolean;
  @ApiPropertyOptional()
  @OptionalBoolean()
  sbHasPromo?: boolean;
  @ApiPropertyOptional()
  @OptionalBoolean()
  sbHasComm?: boolean;
  @ApiPropertyOptional()
  @OptionalBoolean()
  sbHasLoyalty?: boolean;
  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  sbUserId!: string;
  @ApiPropertyOptional({ type: [String], format: 'uuid', nullable: true })
  @NullableUuidArray()
  sbSalesmanId?: string[];
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbAgentId?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @NullableNumber()
  sbAgentCommPerc?: string | number | null;
  @ApiPropertyOptional({ nullable: true })
  @NullableNumber()
  sbAgentCommAmt?: string | number | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbDriverId?: string | null;
  @ApiPropertyOptional({ type: [String], format: 'uuid', nullable: true })
  @NullableUuidArray()
  sbLoadmanId?: string[];
  @ApiPropertyOptional({ type: [String], format: 'uuid', nullable: true })
  @NullableUuidArray()
  sbPackedId?: string[];
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbSupervisorId?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbVehicleId?: string | null;
  @ApiPropertyOptional({ maxLength: 20, nullable: true })
  @NullableStringStrict(20)
  sbVehicleNo?: string | null;
  @ApiPropertyOptional({ description: 'Printed LINES, not split rows' })
  @OptionalInteger()
  sbTotItems?: number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbTotWeight?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbTotBags?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbGrossAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbItemDisc?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbSplDisc?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbSchDisc?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbBillSchDisc?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbAddlDisc1?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbAddlDisc2?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbCashDisc?: string | number;
  @ApiPropertyOptional({ description: 'POST-charge taxable value' })
  @OptionalNumber()
  sbTaxableAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbCgstAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbSgstAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbIgstAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbCessAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbTaxAmt?: string | number;
  @ApiPropertyOptional({ description: 'Roll-up of applied freight charge lines' })
  @OptionalNumber()
  sbFreightAmt?: string | number;
  @ApiPropertyOptional({ description: 'Roll-up of applied loading charge lines' })
  @OptionalNumber()
  sbLoadAmt?: string | number;
  @ApiPropertyOptional({ description: 'Roll-up of applied unloading charge lines' })
  @OptionalNumber()
  sbUnloadAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbOtherAmt1?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbOtherAmt2?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbRoundOff?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbBillAmt?: string | number;
  @ApiPropertyOptional({ nullable: true, description: 'Never printed; drives margin reports' })
  @NullableNumber()
  sbTotalCost?: string | number | null;
  @ApiPropertyOptional({ nullable: true })
  @NullableNumber()
  sbMarginAmt?: string | number | null;
  @ApiPropertyOptional({ nullable: true, description: 'Margin without tax' })
  @NullableNumber()
  sbMarginAmtWot?: string | number | null;
  @ApiPropertyOptional({ nullable: true })
  @NullableNumber()
  sbMarginPerc?: string | number | null;
  @ApiPropertyOptional({ nullable: true })
  @NullableNumber()
  sbMrpSavings?: string | number | null;
  @ApiPropertyOptional({ nullable: true })
  @NullableNumber()
  sbMrpSavingsPerc?: string | number | null;
  @ApiPropertyOptional({
    maxLength: 20,
    nullable: true,
    description: 'Dominant tender mode, for quick filters',
  })
  @NullableStringStrict(20)
  sbPayMode?: string | null;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbCreditAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbSurchargeAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbTenderAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbRefundAmt?: string | number;
  @ApiPropertyOptional({
    description:
      'ADVANCE set-offs only (order / receipt advances). Must equal the ADVANCE-typed adjustments[].',
  })
  @OptionalNumber()
  sbAdvanceAmt?: string | number;
  @ApiPropertyOptional({
    description:
      'Credit-note set-offs only (sale-return credit notes). Must equal the SALES_RETURN-typed adjustments[].',
  })
  @OptionalNumber()
  sbNoteAdjAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbPaidAmt?: string | number;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbBalanceAmt?: string | number;
  @ApiPropertyOptional({
    maxLength: 20,
    nullable: true,
    description: "UNPAID / PARTIAL / PAID — defaults to 'UNPAID'",
  })
  @NullableStringStrict(20)
  sbPayStatus?: string | null;
  @ApiPropertyOptional({ description: 'Cache mirrored from sale_return' })
  @OptionalNumber()
  sbReturnedAmt?: string | number;
  @ApiPropertyOptional({ maxLength: 20, nullable: true, description: 'NULL / PARTIAL / FULL' })
  @NullableStringStrict(20)
  sbReturnStatus?: string | null;
  @ApiPropertyOptional({ maxLength: 250, nullable: true })
  @NullableStringStrict(250)
  sbPaymentTerms?: string | null;
  @ApiPropertyOptional({ maxLength: 250, nullable: true })
  @NullableStringStrict(250)
  sbDeliveryTerms?: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'Free text, no length limit' })
  @NullableStringStrict()
  sbTermsConditions?: string | null;
  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @NullableStringStrict(500)
  sbRemarks?: string | null;
  @ApiPropertyOptional({
    nullable: true,
    example: 'fixed',
    description:
      'Ignored — server-owned (Sales Bill R3): the company setting sales.freight_calc_type, stamped at the first save',
  })
  @NullableLowerMaxString(12)
  sbFreightCalcType?: string | null;
  @ApiPropertyOptional({
    nullable: true,
    example: 'fixed',
    description:
      'Ignored — server-owned (Sales Bill R3): the company setting sales.loading_calc_type, stamped at the first save',
  })
  @NullableLowerMaxString(12)
  sbLoadingCalcType?: string | null;
  @ApiPropertyOptional({
    nullable: true,
    description: 'true = discounts change the basis the charges are computed on',
  })
  @OptionalBoolean()
  sbDiscAlterBase?: boolean | null;
  @ApiPropertyOptional()
  @OptionalNumber()
  sbRoundOffStep?: string | number;
  @ApiPropertyOptional({
    maxLength: 20,
    nullable: true,
    description:
      "Server-owned. A saved bill is a DRAFT; 'POSTED' here is the one-call instruction (same as post: true) and saves and posts in one transaction. Anything else is ignored.",
  })
  @NullableStringStrict(20)
  sbStatus?: string | null;
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'accounts.acc_voucher_header',
  })
  @NullableUuid()
  sbPostedVoucherId?: string | null;
  @ApiPropertyOptional({ type: 'string', format: 'date-time', nullable: true })
  @NullableDateString()
  sbApprovedOn?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbApprovedBy?: string | null;
  @ApiPropertyOptional({ maxLength: 250, nullable: true })
  @NullableStringStrict(250)
  /// TRANSIENT. 20260921220000 dropped sale_bill.sb_cancel_reason: the
  /// reason is recorded on the public.txn_status_log row for the step and
  /// on the cancelled voucher, not on the bill header. Still accepted here
  /// because it is what the operator types; it is simply not persisted to
  /// sale_bill any more.
  sbCancelReason?: string | null;
  @ApiPropertyOptional()
  @OptionalInteger()
  sbVersionNo?: number;
  @ApiPropertyOptional()
  @OptionalInteger()
  sbPrintCount?: number;
  // sb_created_by / sb_modified_by are text columns, not uuid: the actor is
  // whatever resolveActor settles on — a user id, but equally a name or login
  // the caller passed — so the uuid pattern does not fit. Free text, no length
  // cap, matching the column.
  @ApiPropertyOptional({ nullable: true, description: 'Actor id or name; defaults to the caller' })
  @NullableStringStrict()
  sbCreatedBy?: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'Actor id or name; defaults to the caller' })
  @NullableStringStrict()
  sbModifiedBy?: string | null;
  // ── HANDOVER §2.1 — the new header fields (30 §1) ─────────────────────────
  @ApiPropertyOptional({
    description: 'POS | WHOLESALE — from the launching screen',
    default: 'WHOLESALE',
  })
  @NullableUpperMaxString(10)
  sbBillMode?: string | null;

  @ApiPropertyOptional({ type: 'string', format: 'date', nullable: true })
  @NullableDateString()
  sbUsrRefdate?: string | null;

  @ApiPropertyOptional({
    default: false,
    description:
      'true = the BILL-TO band was edited for a listed customer; otherwise sbCust* are copied from the master',
  })
  @OptionalBoolean()
  custOverride?: boolean;

  // The ship-to and transport band. NOT columns on sale_bill: they are written
  // to public.txn_transport_detail (direction OUTWARD) and echoed back flat.
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbShipAddrId?: string | null;
  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @NullableStringStrict(200)
  sbShipName?: string | null;
  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @NullableStringStrict(500)
  sbShipAddr?: string | null;
  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @NullableStringStrict(100)
  sbShipPlace?: string | null;
  @ApiPropertyOptional({ maxLength: 10, nullable: true })
  @NullableStringStrict(10)
  sbShipPin?: string | null;
  @ApiPropertyOptional({ maxLength: 20, nullable: true })
  @NullableStringStrict(20)
  sbShipPhone?: string | null;
  @ApiPropertyOptional({ minLength: 2, maxLength: 2, nullable: true })
  @NullableStringStrict(2)
  sbShipStcd?: string | null;
  @ApiPropertyOptional({ maxLength: 15, nullable: true })
  @NullableStringStrict(15)
  sbShipGstin?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbDispatchGodownId?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbDispatchBranchId?: string | null;
  @ApiPropertyOptional({ maxLength: 10, nullable: true, description: 'ROAD | RAIL | AIR | SHIP' })
  @NullableUpperMaxString(10)
  sbTransportMode?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbTransporterId?: string | null;
  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @NullableStringStrict(200)
  sbTransporterName?: string | null;
  @ApiPropertyOptional({ maxLength: 15, nullable: true })
  @NullableStringStrict(15)
  sbTransporterGstin?: string | null;
  @ApiPropertyOptional({ maxLength: 50, nullable: true })
  @NullableStringStrict(50)
  sbLrNo?: string | null;
  @ApiPropertyOptional({ type: 'string', format: 'date', nullable: true })
  @NullableDateString()
  sbLrDate?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @NullableInteger(0)
  sbDistanceKm?: number | null;

  @ApiPropertyOptional({ maxLength: 10, nullable: true })
  @NullableUpperMaxString(10)
  sbCustPan?: string | null;
  @ApiPropertyOptional({ maxLength: 50, nullable: true })
  @NullableStringStrict(50)
  sbForm60Ref?: string | null;
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @NullableUuid()
  sbLoyaltyMemberId?: string | null;
  @ApiPropertyOptional({ nullable: true })
  @NullableNumber()
  sbTcsPerc?: string | number | null;
  @ApiPropertyOptional({ nullable: true })
  @NullableNumber()
  sbTcsAmt?: string | number | null;
  @ApiPropertyOptional()
  @OptionalBoolean()
  sbHasDc?: boolean;

  // Server-owned; accepted so an echoed GET can be sent back, ignored on input.
  @ApiPropertyOptional({ readOnly: true, description: 'Ignored — server-owned' })
  @OptionalInteger()
  sbRevisionNo?: number;
  @ApiPropertyOptional({
    readOnly: true,
    format: 'uuid',
    nullable: true,
    description: 'Ignored — server-owned',
  })
  @NullableUuid()
  sbDocRegisterId?: string | null;
  @ApiPropertyOptional({ readOnly: true, nullable: true, description: 'Ignored — server-owned' })
  @NullableNumber()
  sbCogsAmt?: string | number | null;
  @ApiPropertyOptional({ readOnly: true, nullable: true, description: 'Ignored — server-owned' })
  @NullableStringStrict(20)
  sbDeliveryStatus?: string | null;
  @ApiPropertyOptional({ readOnly: true, nullable: true, description: 'Ignored — server-owned' })
  @NullableNumber()
  sbLoyaltyEarned?: string | number | null;
  @ApiPropertyOptional({ readOnly: true, nullable: true, description: 'Ignored — server-owned' })
  @NullableNumber()
  sbLoyaltyRedeemed?: string | number | null;

  @ApiPropertyOptional({
    type: SaveBillItemDto,
    isArray: true,
    description:
      'Bill line items. On update, lines with sbiId are updated, lines without are created, ' +
      'and existing lines omitted from the array are soft deleted. Omit the property entirely to leave lines untouched.',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveBillItemDto)
  items?: SaveBillItemDto[];
  @ApiPropertyOptional({
    type: SaveChargeDetailDto,
    isArray: true,
    description:
      "Applied charge lines, the charge-detail module's own entry (txn_charge_detail). Reconciled " +
      'exactly like items: lines with cdId are updated, lines without are created, and existing lines ' +
      'omitted from the array are soft deleted. Omit the property entirely to leave charges untouched. ' +
      'cdChgId and cdLedgerCode are required on a new line; cdDocType / cdDocId are the parent bill and ' +
      'must be omitted or match it, and cdCompId / cdBranchId / cdAccYear / cdVoucherNo default to the ' +
      "bill's own scope.",
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveChargeDetailDto)
  charges?: SaveChargeDetailDto[];
  @ApiPropertyOptional({
    type: SaveBillCouponDto,
    isArray: true,
    description:
      'The coupons on the bill, by number (at most 20). [] takes them off. Omit the property to leave the coupons of ' +
      'a saved bill as they are; on a new bill it means no coupon.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => SaveBillCouponDto)
  sbCoupons?: SaveBillCouponDto[] | null;
  @ApiPropertyOptional({
    type: SaveTenderDetailDto,
    isArray: true,
    description:
      "Tendered amounts, the tender-detail module's own entry (acc_tender_detail): what the " +
      'customer actually paid with, one line per tender (cash, card, UPI, loyalty, …). Reconciled ' +
      'exactly like items: lines with tdId are updated, lines without are created, and existing ' +
      'lines omitted from the array are soft deleted. Omit the property entirely to leave tenders ' +
      'untouched. tdTenderId is required on a new line; the document triple (tdSrcModule / ' +
      'tdSrcDocType / tdSrcDocId) is this bill and must be omitted or match it, and tdCompanyId / ' +
      'tdBranchId / tdTenantId / tdAccYear / tdDocDate / tdPartyLedgerId / tdUserId / tdSessionId / ' +
      "tdDeviceId / tdDrCr all default to the bill's own scope.",
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveTenderDetailDto)
  tenders?: SaveTenderDetailDto[];
  @ApiPropertyOptional({
    type: SaveBillAdjustmentDto,
    isArray: true,
    description:
      'Credits the customer already holds — order advances and sale-return credit notes — set off ' +
      'against this bill (accounts.acc_bill_adjustment). NOT tenders: the settle screen’s ADJUST row ' +
      'is a read-only mirror of this array and must not also appear in `tenders`, or the same money ' +
      'posts twice. ' +
      'Reconciled differently from the other arrays, because absent is not empty: omit the property ' +
      'entirely to leave the existing settlement alone (which is what a bill loaded for edit does ' +
      'when its GET returned no array), and send [] to clear it. A changed set is reversed and ' +
      're-posted as new rows — nothing here is ever edited in place. ' +
      'Only againstBillId, againstBillAccYear and amount are used: billType / adjType / ' +
      'settlementMode are accepted as audit echoes and ignored, since the server derives all three ' +
      'from the credit’s own row.',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveBillAdjustmentDto)
  adjustments?: SaveBillAdjustmentDto[];

  /**
   * Notes 94 B / 106 — SAVE AND POST IN ONE CALL. `post: true` (or
   * `sbStatus: 'POSTED'`, the same instruction) runs the draft save, every
   * guard `/bills/validate` runs and the whole of `/bills/post` in ONE
   * transaction. A refusal rolls all of it back: no header, no lines, no
   * number consumed, nothing in the list — and the refusal is exactly what
   * `/bills/post` answers (codes, line numbers, the WARN list, `overrides[]`).
   * Omitted or false saves a DRAFT, as before.
   */
  @ApiPropertyOptional({
    default: false,
    description:
      "Save and post in one transaction (same as sbStatus: 'POSTED'). A refusal leaves no draft and burns no number; the error is /bills/post's.",
  })
  @OptionalBoolean()
  post?: boolean;

  /** With `post: true` — the WARN codes the operator overrides (needs um_can_override). */
  @ApiPropertyOptional({
    type: [String],
    description:
      'Only read with post: true. WARN codes the operator overrides (needs um_can_override).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  overrides?: string[];
}
