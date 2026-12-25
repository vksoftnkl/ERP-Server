import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { BillReadPostDto } from '../../bill-read/bill-read.learn';

/** One stock-side row of a line (pur_item_alloc). Omit them all for the common case: one row, the header godown. */
export class PurchaseAllocDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() godownId?: string;
  @ApiPropertyOptional({ enum: ['SALEABLE', 'DAMAGED'] }) @IsOptional() @IsIn(['SALEABLE', 'DAMAGED']) bucket?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) batchNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() mfgDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() expiryDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() mrp?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() salePrice?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) serialNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() warrantyTo?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() sizeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() colourId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) model?: string;
  @ApiProperty() @IsNumber() @Min(0) qty!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) freeQty?: number;
}

/** PI item card prices (plan 2026-12-21 §4.1) — one level of a price row: as the item card holds it. */
export class PurchasePriceRowLevelDto {
  @ApiProperty({ description: '1–4 = Price A–D (fixed.price_levels).' }) @IsInt() @Min(1) @Max(4) level!: number;
  @ApiProperty({ description: 'The price with tax (the item\'s sales GST), rounded to the row\'s R.Off.' }) @IsNumber() @Min(0) price!: number;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'The price w/o tax (the server works it again from the price).' })
  @IsOptional() @IsNumber() wot?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'What the card saves in ipm_price_x_markup_perc: the typed % (By % / By User), else what the price earns on the cost w/o tax.' })
  @IsOptional() @IsNumber() markupPerc?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'The card\'s kept figure: % on a By % / By User row, ₹ on a By Rs row (with tax). Null = no figure yet.' })
  @IsOptional() @IsNumber() kept?: number | null;
  @ApiPropertyOptional({ description: 'The kept figure was typed (shown as typed on reopen).' }) @IsOptional() @IsBoolean() typed?: boolean;
}

/**
 * PI item card prices (plan 2026-12-21 §4.1, §5.2) — one item card row the line holds: the bought unit's (BOUGHT) or a
 * unit that follows it (CHAIN). Send the rows of GET /purchase/invoices/item-price-rows as the screen shows them; the
 * server re-works a row whose cost is not the bill's (decision 13) and stores them on the line (pii_price_rows).
 */
export class PurchasePriceRowDto {
  @ApiProperty({ enum: ['BOUGHT', 'CHAIN'] }) @IsIn(['BOUGHT', 'CHAIN']) kind!: 'BOUGHT' | 'CHAIN';
  @ApiProperty({ description: 'item_unit_conversion.iuc_id of the row\'s unit (a unit of the line\'s item).' }) @IsUUID() uomId!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) @IsOptional() @IsString() @MaxLength(60) unitName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'CHAIN: "÷ 12" / "× 24".' }) @IsOptional() @IsString() @MaxLength(30) ratio?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'The row unit\'s factor to the base unit (as item-price-rows gives it).' })
  @IsOptional() @IsNumber() unitFactor?: number | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Echo of item-price-rows; the server sets it again at save.' }) @IsOptional() @IsUUID() ipmId?: string | null;
  @ApiPropertyOptional({ enum: ['OWN', 'ALL', 'NONE'], nullable: true, description: 'Echo of item-price-rows; the server sets it again at save.' })
  @IsOptional() @IsIn(['OWN', 'ALL', 'NONE']) target?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Echo of item-price-rows (not stored).' }) @IsOptional() @IsString() @MaxLength(60) scopeLabel?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: "Echo of item-price-rows: the row's stock key MRP (not stored; the line's MRP is the key)." })
  @IsOptional() @IsNumber() mrp?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: "Echo of item-price-rows: the row's sale price key (not stored)." })
  @IsOptional() @IsNumber() salePrice?: number | null;
  @ApiProperty({ description: 'The row\'s Rule: By % / By Rs / By User (else PUR_PRICE_ROW_BAD).' }) @IsString() @MaxLength(20) profitType!: string;
  @ApiProperty({ description: 'The row\'s R.Off: 0, 0.01, 0.05, 0.10, 0.50, 1.00 or 5.00 (else PUR_PRICE_ROW_BAD).' }) @IsNumber() roundOff!: number;
  @ApiProperty({ description: 'The row\'s cost w/o tax (one of its unit) the prices were worked on.' }) @IsNumber() @Min(0) costWot!: number;
  @ApiPropertyOptional({ description: 'Cost with the item\'s sales GST (the server works it again).' }) @IsOptional() @IsNumber() @Min(0) cost?: number;
  @ApiPropertyOptional({ description: 'A figure of the row was typed on the bill.' }) @IsOptional() @IsBoolean() edited?: boolean;
  @ApiProperty({ type: [PurchasePriceRowLevelDto] })
  @IsArray() @ArrayMaxSize(4) @ValidateNested({ each: true }) @Type(() => PurchasePriceRowLevelDto)
  levels!: PurchasePriceRowLevelDto[];
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'MRP (ipm_max_price).' }) @IsOptional() @IsNumber() @Min(0) maxPrice?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'MIN (ipm_min_price).' }) @IsOptional() @IsNumber() @Min(0) minPrice?: number | null;
  @ApiPropertyOptional({ type: Object, nullable: true, description: 'Echo of item-price-rows (not stored).' }) @IsOptional() @IsObject() locked?: Record<string, unknown> | null;
  @ApiPropertyOptional({ type: Object, nullable: true, description: 'Echo of item-price-rows (not stored).' }) @IsOptional() @IsObject() laterBill?: Record<string, unknown> | null;
}

export class PurchaseInvoiceLineDto {
  @ApiProperty() @IsInt() @Min(1) lineNo!: number;
  @ApiProperty() @IsUUID() itemId!: string;
  @ApiProperty({ description: 'item_unit_conversion.iuc_id' }) @IsUUID() uomId!: string;
  @ApiPropertyOptional({ description: 'The GRN line this bill line bills (pur_grn_item.gri_id), whole. Unit, received / damaged / free and the batches come from it, locked; stock is already in (the bill revalues it — P13).' })
  @IsOptional() @IsUUID() grnItemId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(9) grnItemAccYear?: string;
  @ApiPropertyOptional({ description: 'DOC-04: the PO line this bill line receives (pur_order_item.poi_id) — goods came with the bill; the qty billed (base units) reduces what the PO still has pending and may not exceed it.' })
  @IsOptional() @IsUUID() poItemId?: string;
  @ApiPropertyOptional({ description: "DOC-08: the sister company sale line this purchase line pulls (sales.sale_bill_item.sbi_id) — see GET /purchase/sister-bills/lines." })
  @IsOptional() @IsUUID() sisterSaleItemId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(9) sisterSaleItemAccYear?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(9) poItemAccYear?: string;
  @ApiPropertyOptional({ description: 'ENT-04: the cost per billed unit INCLUDING GST / cess, as typed — the rate is back-solved from it (after disc % and scheme %); the answer\'s line rate is the result.' })
  @IsOptional() @IsNumber() @Min(0) costIncl?: number;
  @ApiProperty() @IsNumber() @Min(0) billedQty!: number;
  @ApiPropertyOptional({ description: 'Defaults to billed − damaged.' }) @IsOptional() @IsNumber() @Min(0) receivedQty?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) damagedQty?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) freeQty?: number;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Meat shop step 2: birds on the supplier\'s bill. Read only for an item ticked Count with weight on a direct line (needed to Post).' })
  @IsOptional() @IsInt() @Min(0) billedCount?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Birds that arrived alive. Defaults to billedCount − damagedCount.' }) @IsOptional() @IsInt() @Min(0) receivedCount?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Birds that arrived dead (their kg = damagedQty); Post writes them off.' }) @IsOptional() @IsInt() @Min(0) damagedCount?: number | null;
  @ApiProperty() @IsNumber() @Min(0) rate!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() discPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() discPerQty?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() discAmt?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() schPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() schPerQty?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() schAmt?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() extraDiscAmt?: number;
  @ApiPropertyOptional({ description: 'tax_rate_master.tax_id — the GST % is read from it.' }) @IsOptional() @IsUUID() taxId?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() cessPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() cessPerUnit?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() weight?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() mrp?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() sellA?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() sellB?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() sellC?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() sellD?: number;
  @ApiPropertyOptional({ description: 'ENT-18: markup % on the cost without tax; with no sellA the server prices Sell A from it (GST added).' })
  @IsOptional() @IsNumber() markupAPct?: number;
  @ApiPropertyOptional({ description: 'P8: as markupAPct, for Sell B — used only when sellB is empty.' })
  @IsOptional() @IsNumber() markupBPct?: number;
  @ApiPropertyOptional({ description: 'P8: as markupAPct, for Sell C — used only when sellC is empty.' })
  @IsOptional() @IsNumber() markupCPct?: number;
  @ApiPropertyOptional({ description: 'P8: as markupAPct, for Sell D — used only when sellD is empty.' })
  @IsOptional() @IsNumber() markupDPct?: number;
  @ApiPropertyOptional({ type: Number, nullable: true, description: "P9: the line's MSP (minimum selling price), as typed. Saved on the line (pii_min_price) only when sent; omitted = NULL on the line, and /validate shows the item's current minimum at this branch (minPrice). On Post, under the same price policy as Sell A–D, a saved MSP is written to item_price_master.ipm_min_price when it differs (0 = no minimum); NULL leaves it alone. Re-send a draft's piiMinPrice on re-save." })
  @IsOptional() @IsNumber() @Min(0) minPrice?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) remarks?: string;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'The PO / GRN qty the line was brought in with. Accepted so a screen can send back what it holds; the server works its own for a GRN / PO line (pii_src_qty) and keeps none for a direct line.' })
  @IsOptional() @IsNumber() srcQty?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'The PO / GRN rate — as srcQty (pii_src_rate).' })
  @IsOptional() @IsNumber() srcRate?: number | null;
  @ApiPropertyOptional({ type: [PurchaseAllocDto] })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => PurchaseAllocDto)
  allocs?: PurchaseAllocDto[];
  @ApiPropertyOptional({ type: [PurchasePriceRowDto], description: 'PI item card prices (plan 2026-12-21 §5.2): the item card rows the line shows — the bought unit + the units that follow (GET item-price-rows). Omit = today\'s Sell A–D / Markup path. Post (Update cost and prices) writes them as held.' })
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => PurchasePriceRowDto)
  priceRows?: PurchasePriceRowDto[];
}

export class PurchaseChargePayeeDto {
  @ApiProperty({ description: 'Ledger id (an employee\'s own ledger, a transporter …)' }) @IsUUID() partyId!: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() amount?: number;
}

export class PurchaseChargeDto {
  @ApiProperty({ description: 'charge_master.chg_id (module P / B)' }) @IsUUID() chgId!: string;
  @ApiPropertyOptional({ description: 'Per-unit rate / % / fixed amount; default = the master\'s.' }) @IsOptional() @IsNumber() rate?: number;
  @ApiPropertyOptional({ description: 'A typed amount wins over the method.' }) @IsOptional() @IsNumber() amount?: number;
  @ApiPropertyOptional({ type: [PurchaseChargePayeeDto] })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => PurchaseChargePayeeDto)
  payees?: PurchaseChargePayeeDto[];
}

/** The bill's transport band (public.txn_transport_detail, direction INWARD: FROM = the supplier, TO = our godown).
 *  Vehicle / driver are NOT in the band (house rule: crew and vehicle live on the document): vehicleNo / driverName
 *  ride in this object but are stored on pur_invoice (pi_vehicle_no / pi_driver_name). */
export class PurchaseTransportDto {
  @ApiPropertyOptional({ nullable: true, description: 'pur_invoice.pi_vehicle_no. Omit = keep the saved one; null / blank = clear.' })
  @IsOptional() @IsString() @MaxLength(20) vehicleNo?: string | null;
  @ApiPropertyOptional({ nullable: true, description: 'pur_invoice.pi_driver_name. Omit = keep the saved one; null / blank = clear.' })
  @IsOptional() @IsString() @MaxLength(100) driverName?: string | null;
  @ApiPropertyOptional({ enum: ['ROAD', 'RAIL', 'AIR', 'SHIP'] }) @IsOptional() @IsIn(['ROAD', 'RAIL', 'AIR', 'SHIP']) mode?: string;
  @ApiPropertyOptional({ description: 'public.transporter_master.trn_id' }) @IsOptional() @IsUUID() transporterId?: string;
  @ApiPropertyOptional({ description: 'Typed name; default = the transporter master\'s name.' }) @IsOptional() @IsString() @MaxLength(200) transporterName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(15) transporterGstin?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(50) lrNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() lrDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) distanceKm?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) remarks?: string;
}

export class PurchaseInvoiceHeaderDto {
  @ApiPropertyOptional({ description: 'Set to update a draft.' }) @IsOptional() @IsUUID() piId?: string;
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty({ example: '2026-2027' }) @IsString() @MaxLength(9) accYear!: string;
  @ApiProperty({ description: 'fixed.device_master.dev_id — the number series.' }) @IsUUID() deviceId!: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() sessionId?: string;
  @ApiProperty({ description: 'The supplier = its ledger (sup_id = led_id).' }) @IsUUID() supplierId!: string;
  @ApiProperty() @IsString() @MaxLength(60) supplierInvNo!: string;
  @ApiProperty() @IsDateString() supplierInvDate!: string;
  @ApiProperty({ description: 'Our entry / posting date.' }) @IsDateString() docDate!: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() goodsReceivedOn?: string;
  @ApiProperty() @IsUUID() godownId!: string;
  @ApiPropertyOptional({ enum: ['CREDIT'] }) @IsOptional() @IsIn(['CREDIT', 'CASH']) mode?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) creditDays?: number;
  @ApiProperty({ description: 'The bill total as printed — compared with net payable.' }) @IsNumber() invoiceAmountPrinted!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) tcsAmount?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(15) ewbNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() ewbDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) irn?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) ackNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) remarks?: string;
  @ApiPropertyOptional({ description: 'purchase.pur_agent.pag_id (= the agent\'s ledger, Agents master menu 28). Omit / null = no agent.' })
  @IsOptional() @IsUUID() agentId?: string | null;
  @ApiPropertyOptional({ description: "Bill from: which of the supplier's GSTINs the bill is from (the master's, or one of its ledger's BILL_TO / BOTH addresses — see supplier-context billFrom[]). Default the master's. Its state against the place of supply decides CGST+SGST vs IGST." })
  @IsOptional() @IsString() @MaxLength(15) billFromGstin?: string | null;
  @ApiPropertyOptional({ type: PurchaseTransportDto, nullable: true, description: 'Omit = keep the saved band and vehicle / driver; null = remove the band and clear vehicle / driver; an object = write the band (all blank = remove) — its vehicleNo / driverName are kept when absent.' })
  @IsOptional() @ValidateNested() @Type(() => PurchaseTransportDto) transport?: PurchaseTransportDto | null;
  @ApiPropertyOptional({ description: 'With post: go past the WARN items that need a right (needsRight = OVERRIDE, e.g. PUR_RATE_ABOVE_PO: no payment hold). Needs the Override right on menu 24; logged on the bill\'s trail.' })
  @IsOptional() @IsBoolean() overrideWarnings?: boolean;
  @ApiPropertyOptional({ description: 'Why the warnings were overridden — kept in the trail.' }) @IsOptional() @IsString() @MaxLength(250) overrideReason?: string;
  @ApiPropertyOptional({ description: 'Save and post in one transaction.' }) @IsOptional() @IsBoolean() post?: boolean;
  @ApiPropertyOptional({ default: true, description: "PI item card prices (plan 2026-12-21 §3.4) — 3.0's GST Bill tick. false = the supplier's bill carries no GST: every line and on-bill charge at 0 % GST / cess, no tax id, no input GST, reverse charge off. A COMPOSITION / UNREGISTERED supplier's bill is saved false whatever is sent; a sister-sale bill cannot be false (PUR_GST_BILL_LOCKED)." })
  @IsOptional() @IsBoolean() gstBill?: boolean;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Received by — an employee (public.employee_master.emp_id), else 422 PUR_RECEIVED_BY_NOT_FOUND. Omitted on a re-save = the saved one is kept; null = cleared.' })
  @IsOptional() @IsUUID() receivedById?: string | null;
}

export class SavePurchaseInvoiceDto {
  @ApiProperty({ type: PurchaseInvoiceHeaderDto }) @ValidateNested() @Type(() => PurchaseInvoiceHeaderDto) header!: PurchaseInvoiceHeaderDto;
  @ApiProperty({ type: [PurchaseInvoiceLineDto] })
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PurchaseInvoiceLineDto)
  lines!: PurchaseInvoiceLineDto[];
  @ApiPropertyOptional({ type: [PurchaseChargeDto] })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => PurchaseChargeDto)
  charges?: PurchaseChargeDto[];
  @ApiPropertyOptional({ type: BillReadPostDto, description: 'Read bill: this bill was filled from a file. Acted on only when the bill is POSTED by this call, after the post has committed: the printed names are learned for the items the posted lines carry, and one log row is written. It never changes, stops or rolls back the bill; without it the call behaves exactly as before. On a draft save (header.post false) it is checked and dropped: send it again with the post.' })
  @IsOptional() @ValidateNested() @Type(() => BillReadPostDto) billRead?: BillReadPostDto;
}

export class GetPurchaseInvoiceQueryDto {
  @ApiProperty() @IsUUID() piId!: string;
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
}

export class PostPurchaseInvoiceDto {
  @ApiProperty() @IsUUID() piId!: string;
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
  @ApiPropertyOptional({ description: 'Go past the WARN items that need a right (Override on menu 24); logged.' }) @IsOptional() @IsBoolean() overrideWarnings?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) overrideReason?: string;
  @ApiPropertyOptional({ type: BillReadPostDto, description: 'Read bill: this bill was filled from a file. Acted on only when the bill is POSTED by this call, after the post has committed: the printed names are learned for the items the posted lines carry, and one log row is written. It never changes, stops or rolls back the bill; without it the call behaves exactly as before.' })
  @IsOptional() @ValidateNested() @Type(() => BillReadPostDto) billRead?: BillReadPostDto;
}

export class CancelPurchaseInvoiceDto {
  @ApiProperty() @IsUUID() piId!: string;
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
  @ApiProperty() @IsString() @MaxLength(250) reason!: string;
}

/** "a,b , c" (or a repeated query key) → ['a', 'b', 'c']; blank → []. */
const toIdList = (value: unknown): string[] | undefined => {
  if (value === undefined || value === null) return undefined;
  const parts = Array.isArray(value) ? value.flatMap((v) => String(v).split(',')) : String(value).split(',');
  return parts.map((x) => x.trim()).filter((x) => x.length > 0);
};

export class GrnLinesQueryDto {
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty() @IsUUID() supplierId!: string;
  @ApiPropertyOptional({ description: 'The draft being edited — its own GRN lines are listed as free.' }) @IsOptional() @IsUUID() piId?: string;
  @ApiPropertyOptional({ type: String, description: 'Pending GRNs PE-S2 (Make bill → openFromGrnLines): only these GRN lines (pur_grn_item.gri_id), a comma list. Omit = every pending line of the supplier and of SUPPLIER NOT KNOWN.',
                         example: '01a2…,01a3…' })
  @IsOptional() @Transform(({ value }: { value: unknown }) => toIdList(value)) @IsArray() @IsUUID('all', { each: true }) grnItemIds?: string[];
}

export class PurchaseInvoiceHoldDto {
  @ApiProperty() @IsUUID() piId!: string;
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
  @ApiProperty({ description: 'true = put on payment hold; false = release (needs the Override right on menu 24).' }) @IsBoolean() hold!: boolean;
  @ApiProperty({ description: 'Why — kept on the bill and in its trail.' }) @IsString() @MaxLength(250) reason!: string;
}

/** PI item card prices (plan 2026-12-21 §5.1) — GET /purchase/invoices/item-price-rows. */
export class PurchaseItemPriceRowsQueryDto {
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty() @IsUUID() itemId!: string;
  @ApiProperty({ description: 'item_unit_conversion.iuc_id — the unit the line buys in.' }) @IsUUID() uomId!: string;
  @ApiPropertyOptional({ description: "The line's MRP (a stock-bucket item gets its bucket's row)." })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) mrp?: number;
  @ApiPropertyOptional({ description: "The line's sale price key (a sale-price-tracked item)." })
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) salePrice?: number;
  @ApiPropertyOptional({ description: 'The draft being edited (its own lines are not a later bill).' }) @IsOptional() @IsUUID() piId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(9) accYear?: string;
  @ApiPropertyOptional({ description: "The bill's date (YYYY-MM-DD), for the later-bill test. Default: the draft's, else today." })
  @IsOptional() @IsDateString() docDate?: string;
}

export class PurchaseSettingsQueryDto {
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
}
