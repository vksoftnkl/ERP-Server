import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
export class NameIdOptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty({ example: 'Cash' })
  name!: string;
}
export class AccountsLookupPayloadDto {
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  companies!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  companyGroups!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  branches!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  accountGroups!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  accountLedgers!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  ledgerBankAccounts!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  ledgerShippingAddresses!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  employeeDepartments!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  employeeDesignations!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  employees!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  tenderTypes!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  tenders!: NameIdOptionDto[];
}
export class MastersLookupPayloadDto {
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  itemGroups!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  itemCategories!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  itemSections!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  itemBrands!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  units!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  itemTaxes!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  priceLevels!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  hsnCodes!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  items!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  godownLocations!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  stateCodes!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  states!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  cities!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  areas!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  customerGroups!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  customers!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  supplierGroups!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  suppliers!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  userMasters!: NameIdOptionDto[];
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  devices!: NameIdOptionDto[];
}
export class MasterLookupPayloadDto {
  @ApiProperty({ type: AccountsLookupPayloadDto })
  accounts!: AccountsLookupPayloadDto;
  @ApiProperty({ type: MastersLookupPayloadDto })
  masters!: MastersLookupPayloadDto;
}
export class MasterLookupSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Name-id data fetched successfully' })
  message!: string;
  @ApiProperty({ type: MasterLookupPayloadDto })
  data!: MasterLookupPayloadDto;
}
export class NameIdOptionListSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Data fetched successfully' })
  message!: string;
  @ApiProperty({ type: NameIdOptionDto, isArray: true })
  data!: NameIdOptionDto[];
}
export class FiscalYearOptionDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty({ example: '2025-2026' })
  name!: string;
  @ApiProperty({ example: '2025-04-01', nullable: true })
  beginDate!: string | null;
  @ApiProperty({ example: '2026-03-31', nullable: true })
  endDate!: string | null;
  @ApiProperty({ example: 'OPEN' })
  status!: string;
  @ApiProperty({ example: true })
  isCurrent!: boolean;
}
export class FiscalYearOptionListSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Fiscal years fetched for company' })
  message!: string;
  @ApiProperty({ type: FiscalYearOptionDto, isArray: true })
  data!: FiscalYearOptionDto[];
}
export class FreightChargeDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty({ nullable: true, example: 0, description: 'Slab start distance (km)' })
  fromKm!: number | null;
  @ApiProperty({ nullable: true, example: 50, description: 'Slab end distance (km)' })
  toKm!: number | null;
  @ApiProperty({ nullable: true, example: 250, description: 'Freight charge for the slab' })
  freightCharge!: number | null;
  @ApiProperty({ nullable: true, example: 0, description: 'Slab start weight' })
  fromWeight!: number | null;
  @ApiProperty({ nullable: true, example: 100, description: 'Slab end weight' })
  toWeight!: number | null;
}
export class FreightChargeListSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Freight charges fetched successfully' })
  message!: string;
  @ApiProperty({ type: FreightChargeDto, isArray: true })
  data!: FreightChargeDto[];
}
export class BarcodeItemLookupDto {
  @ApiProperty({ format: 'uuid', description: 'Resolved item id' })
  itemId!: string;
  @ApiProperty({ format: 'uuid', description: 'Selling unit id from the EAN code' })
  unitId!: string;
  @ApiProperty({ example: 'Sugar 1kg' })
  itemName!: string;
  @ApiProperty({ example: 0, description: 'Legacy item batch_config' })
  batchConfig!: number;
  @ApiProperty({ example: true, description: 'Legacy item allow_sales' })
  allowSales!: boolean;
  @ApiProperty({ example: true, description: 'Legacy item_status (item_is_active)' })
  itemStatus!: boolean;
  @ApiProperty({ example: false, description: 'Legacy weigh_scale flag' })
  weighScale!: boolean;
}
export class BarcodeItemLookupSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Item fetched successfully for barcode' })
  message!: string;
  @ApiProperty({ type: BarcodeItemLookupDto })
  data!: BarcodeItemLookupDto;
}
export class ItemUnitOptionDto {
  @ApiProperty({ format: 'uuid', description: 'item_unit_conversion PK (iuc_id)' })
  itemUnitId!: string;
  @ApiProperty({ format: 'uuid', description: 'item_unit_master PK (unit_id)' })
  unitId!: string;
  @ApiProperty({ example: 'PCS', description: 'Unit name (unit_name)' })
  unitName!: string;
}
export class ItemUnitOptionListSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Units fetched successfully for item' })
  message!: string;
  @ApiProperty({ type: [ItemUnitOptionDto] })
  data!: ItemUnitOptionDto[];
}
export class CustomerDetailDto {
  @ApiProperty({ format: 'uuid' })
  cust_id!: string;
  @ApiProperty({ example: 'Ramesh Traders' })
  cust_name!: string;
  @ApiProperty({ nullable: true })
  cust_address!: string | null;
  @ApiProperty({ nullable: true })
  cust_place!: string | null;
  @ApiProperty({ nullable: true })
  cust_ename!: string | null;
  @ApiProperty({ nullable: true })
  cust_eadd1!: string | null;
  @ApiProperty({ nullable: true })
  cust_eadd2!: string | null;
  @ApiProperty({ nullable: true })
  cust_eadd3!: string | null;
  @ApiProperty({ nullable: true })
  cust_pin!: string | null;
  @ApiProperty({ nullable: true })
  ecommerce_gstin!: string | null;
  @ApiProperty({ nullable: true })
  gst_no!: string | null;
  @ApiProperty({ nullable: true })
  gst_type!: string | null;
  @ApiProperty({ example: '33' })
  state_code!: string;
  @ApiProperty({ example: 'Tamil Nadu' })
  state_name!: string;
  @ApiProperty({
    format: 'uuid',
    description:
      "cus_group_id: the customer's group, for CUSTOMER_GROUP promotion rules (since 2026-11-19)",
  })
  cust_group_id!: string;
  @ApiProperty({ format: 'uuid' })
  area_id!: string;
  @ApiProperty({ nullable: true, example: 'Gandhipuram' })
  area_name!: string | null;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "The area's arm_city_id, for CITY promotion rules (since 2026-11-19); a customer has no " +
      'city of its own',
  })
  city_id!: string | null;
  @ApiProperty({ nullable: true, example: 12 })
  distance_km!: number | null;
  @ApiProperty({ nullable: true })
  cust_phone1!: string | null;
  @ApiProperty({ example: 30 })
  debit_days!: number;
  @ApiProperty({ example: 50000 })
  debit_limit!: number;
  @ApiProperty({ example: true })
  debit_allowed!: boolean;
  @ApiProperty({ example: false })
  freight_charge!: boolean;
  @ApiProperty({ example: false, description: 'Loading (coolie) charge flag' })
  cooly!: boolean;
  @ApiProperty({ example: false })
  unloading_charge!: boolean;
  @ApiProperty({ example: true })
  allow_promotion!: boolean;
  @ApiProperty({ example: true })
  allow_loyalty!: boolean;
  @ApiProperty({ example: true })
  allow_discount!: boolean;
  @ApiProperty({ example: false })
  overdue_billing!: boolean;
  @ApiProperty({ example: 1 })
  price_level!: number;
  @ApiProperty({ example: 0 })
  cust_disc_perc!: number;
  @ApiProperty({ format: 'uuid', nullable: true })
  salesman_id!: string | null;
  @ApiProperty({ nullable: true, example: 'Suresh Kumar' })
  salesman_name!: string | null;
  @ApiProperty({ example: false })
  tcs_company!: boolean;
  @ApiProperty({ example: false })
  tcs_customer!: boolean;
  @ApiProperty({ example: true })
  cust_pan!: boolean;
  @ApiProperty({ example: true, description: 'True when customer and company share a state code' })
  local_sales!: boolean;
  @ApiProperty({ nullable: true, example: null, description: 'Loyalty points (not modelled yet)' })
  cust_points!: number | null;
  @ApiProperty({ nullable: true, example: '10 days : 01/07/26' })
  billed_date!: string | null;
  @ApiProperty({
    type: () => CustomerLastBillDto,
    nullable: true,
    description:
      "Sales Bill rework R2: the customer's newest POSTED, live bill in company_id (by bill date, then serial); null when there is none.",
  })
  last_bill!: CustomerLastBillDto | null;
}
export class CustomerLastBillDto {
  @ApiProperty({ format: 'uuid' })
  sb_id!: string;
  @ApiProperty({ example: '2026-2027' })
  acc_year!: string;
  @ApiProperty({ example: 'bil05661' })
  refno!: string;
  @ApiProperty({ format: 'date', example: '2026-12-18' })
  date!: string;
  @ApiProperty({ example: 656, description: 'sale_bill.sb_bill_amt' })
  amount!: number;
}
export class CustomerDetailSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Customer detail fetched successfully' })
  message!: string;
  @ApiProperty({ type: CustomerDetailDto })
  data!: CustomerDetailDto;
}
export class ItemPriceBucketDto {
  @ApiProperty({ type: Number, nullable: true, example: 40 })
  mrp!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  sale_price!: number | null;
  @ApiProperty({
    example: 24,
    description: 'SUM(sbl_available_qty) over SALEABLE holdings at this scope, in the BASE unit.',
  })
  available_qty!: number;
  @ApiProperty({ enum: ['BUCKET', 'MASTER'], nullable: true })
  price_source!: 'BUCKET' | 'MASTER' | null;
  @ApiProperty({ enum: ['BRANCH', 'CHAIN'], nullable: true })
  price_scope!: 'BRANCH' | 'CHAIN' | null;
  @ApiProperty({ format: 'uuid', nullable: true })
  price_row_id!: string | null;
  @ApiProperty({ example: 38, description: 'The price at the requested price_level.' })
  sales_price!: number;
  @ApiProperty({ example: 38 })
  sales_price_a!: number;
  @ApiProperty({ example: 38 })
  sales_price_b!: number;
  @ApiProperty({ example: 38 })
  sales_price_c!: number;
  @ApiProperty({ example: 38 })
  sales_price_d!: number;
  @ApiProperty({ example: 40 })
  max_price!: number;
  @ApiProperty({ example: 0 })
  min_price!: number;
}
/** Plan 2026-11-05 §4.4 — one qty-wise price slab that can price this line (menu 244). */
export class ItemQtySlabDto {
  @ApiProperty({ format: 'uuid' })
  iqp_id!: string;
  @ApiProperty({ example: 10, description: "Inclusive lower bound, in the line's own unit." })
  from_qty!: number;
  @ApiProperty({
    type: Number,
    nullable: true,
    example: 50,
    description: 'EXCLUSIVE upper bound: the slab holds from_qty ≤ qty < to_qty; null = and above.',
  })
  to_qty!: number | null;
  @ApiProperty({
    enum: ['P', 'R', 'F'],
    description: 'P = % off, R = ₹ off each, F = a fixed price each.',
  })
  price_mode!: string;
  @ApiProperty({ type: Number, nullable: true })
  disc_pct!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  flat_off!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  price!: number | null;
  @ApiProperty({ description: 'The R / F amount includes tax.' })
  is_tax_incl!: boolean;
  @ApiProperty({ type: Number, nullable: true, description: 'null = every level.' })
  price_level!: number | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'null = every party.' })
  party_id!: string | null;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'null = every branch.',
  })
  branch_id!: string | null;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'null = every company.',
  })
  company_id!: string | null;
  @ApiProperty({ format: 'date' })
  effective_from!: string;
  @ApiProperty({ type: String, format: 'date', nullable: true })
  effective_to!: string | null;
  @ApiProperty({
    example: 12,
    description: '8 × party set + 4 × level set + 2 × branch set + 1 × company set (Q3).',
  })
  specificity!: number;
}
export class ItemPriceLookupPayloadDto {
  @ApiProperty({ format: 'uuid' })
  item_id!: string;
  @ApiProperty({
    format: 'uuid',
    description: 'item_unit_conversion PK (iuc_id) the selected rate hangs off',
  })
  item_uc_id!: string;
  @ApiProperty({ format: 'uuid' })
  godown_id!: string;
  @ApiProperty()
  godown_name!: string;
  @ApiProperty({ nullable: true })
  item_code!: string | null;
  @ApiProperty({
    description: 'Regional name (item_name_ta) when regional=true, else the English name.',
  })
  item_name!: string;
  @ApiProperty({ nullable: true })
  item_com_code!: string | null;
  @ApiProperty({ nullable: true })
  barcode!: string | null;
  @ApiProperty({
    example: true,
    description:
      'item_allow_sales. false = the item is not for sale: a screen refuses it when a line is added or its item changes, and /bills/create, /bills/validate, /bills/post and /bills/amend refuse such a NEW line (SALE_BILL_ITEM_NOT_FOR_SALE); a line already on the bill, or carried from an order / challan, is not refused (owner, 19-12).',
  })
  allow_sales!: boolean;
  @ApiProperty()
  allow_promo!: boolean;
  @ApiProperty()
  add_freight!: boolean;
  @ApiProperty({ format: 'uuid' })
  item_group_id!: string;
  @ApiProperty({ format: 'uuid', nullable: true })
  item_category_id!: string | null;
  @ApiProperty({ format: 'uuid', nullable: true })
  item_brand_id!: string | null;
  @ApiProperty({ format: 'uuid', nullable: true })
  item_section_id!: string | null;
  @ApiProperty()
  weigh_scale!: boolean;
  @ApiProperty({ example: 0 })
  batch_config!: number;
  @ApiProperty({ enum: ['Y', 'N'] })
  service_item!: 'Y' | 'N';
  @ApiProperty()
  allow_negative_stock!: boolean;
  @ApiProperty({
    enum: [1, 2, 3, 4, 5, 6, 7],
    description: '1=A, 2=B, 3=C, 4=D, 5=MRP/max, 6=min, 7=cost',
  })
  price_level!: number;
  @ApiProperty({ example: 100.5 })
  sales_price!: number;
  @ApiProperty({ example: 80 })
  cost_price!: number;
  @ApiProperty({ example: 78 })
  cost_wot!: number;
  @ApiProperty({
    example: 90,
    description:
      'The minimum selling price (ipm_min_price of the answering row). 0 on a LOT answer: a lot priced from its own sticker has no minimum (owner, 19-12).',
  })
  min_price!: number;
  @ApiProperty({
    example: 120,
    description:
      "The MRP on the line: the bucket's MRP on a BUCKET answer, the headline's ipm_max_price on a MASTER one. A line holding a lot (lot_id) whose bucket has no price row: the lot's own MRP.",
  })
  max_price!: number;
  @ApiProperty({
    enum: ['BUCKET', 'MASTER', 'LOT'],
    description:
      "BUCKET = the item's price row for the line's exact MRP / sale price answered; MASTER = the headline row did (always so for an item whose policy tracks neither). A line with no MRP on an item priced only per MRP (no headline) gets the dearest bucket, provisionally, as BUCKET; buckets[] lists the others. LOT = the line holds a lot (lot_id) whose bucket has no price row, and sales_price is the lot's own sale price (levels 1–4) or its MRP (level 5); every other figure is the headline row's.",
  })
  price_source!: 'BUCKET' | 'MASTER' | 'LOT';
  @ApiProperty({
    enum: ['BRANCH', 'CHAIN'],
    description: "BRANCH = the answering row is this branch's override; CHAIN = it has no branch.",
  })
  price_scope!: 'BRANCH' | 'CHAIN';
  @ApiProperty({ format: 'uuid', description: 'item_price_master.ipm_id of the answering row.' })
  price_row_id!: string;
  @ApiProperty({
    type: ItemPriceBucketDto,
    isArray: true,
    description:
      'Every live bucket at this branch with stock, each with its resolved prices — only for items whose stock track policy tracks MRP or sale price; [] otherwise, and [] when lot_id is sent (the line is priced for its lot). With no stock at all, every PRICED bucket at quantity 0, so an item priced but not yet received can still be sold.',
  })
  buckets!: ItemPriceBucketDto[];
  @ApiProperty({
    type: ItemQtySlabDto,
    isArray: true,
    description:
      'Plan 2026-11-05 §4.4 — the qty-wise price slabs (menu 244) that can price this line: live and active, ' +
      'of this item and of the unit this answer priced (item_uc_id), in force on doc_date (default today), ' +
      "company / branch / party (customer_id) blank or the line's, level blank or price_level — only when " +
      'price_level is 1–4. Ranked most specific first (specificity), then from_qty; the client takes the FIRST ' +
      "whose range holds the line's qty. [] when sales.apply_qty_prices is off for the company, " +
      'and [] on a LOT answer (a lot priced from its own sticker takes no slab; owner, 19-12).',
  })
  qty_slabs!: ItemQtySlabDto[];
  @ApiProperty({ example: 0 })
  disc_perc!: number;
  @ApiProperty({ example: 0 })
  disc_qty!: number;
  @ApiProperty({
    nullable: true,
    description: 'Legacy group scheme discount — no column in current schema, always null',
  })
  sch_discount!: number | null;
  @ApiProperty({ example: 0 })
  addl_cess!: number;
  @ApiProperty({ nullable: true })
  unit_name!: string | null;
  @ApiProperty({
    format: 'uuid',
    description: 'Base unit of the item + selected unit conversion row.',
  })
  base_unit_id!: string;
  @ApiProperty({
    example: 1,
    description: 'To-base factor: qty in the selected unit × base_factor = qty in the base unit.',
  })
  base_factor!: number;
  @ApiProperty({
    example: 0,
    description: 'UOM weight of the item + selected unit conversion row.',
  })
  iuc_uom_weight!: number;
  @ApiProperty({ example: 2 })
  decimal_count!: number;
  @ApiProperty({
    example: 250,
    nullable: true,
    description:
      'Resolved loading charge. Null means nothing was resolved — manual entry, an unset item master value, or no slab covering the weight. Never 0-as-unknown.',
  })
  loading_charge!: number | null;
  @ApiProperty({
    example: 145.5,
    nullable: true,
    description:
      "Weight the slab was matched on — the selected unit's iuc_uom_weight. Null for manual and item_basis, which ignore weight.",
  })
  resolved_weight!: number | null;
  @ApiProperty({
    example: 120,
    nullable: true,
    description:
      'Resolved freight charge (item_price_master.ipm_freight_charge). Null means nothing was resolved — manual entry or an unset item master value. Never 0-as-unknown.',
  })
  freight_charge!: number | null;
  @ApiProperty({ example: 0 })
  loyalty_pv!: number;
  @ApiProperty({ nullable: true, example: 0 })
  stock!: number | null;
  @ApiPropertyOptional({
    description:
      'Only on an item with Stock policy "No stock of its own": the inputs its stock is taken' +
      ' from. `stock` is then the godown stock of the scarcest input / qty_per_1.',
    example: [
      {
        input_item_id: '019c6f6c-be87-7a11-8905-36092c46b007',
        input_name: 'CLEANED MEAT',
        unit_name: 'KG',
        qty_per_1: 1.4,
        input_stock: 42,
      },
    ],
  })
  made_from?: Record<string, unknown>[];
  @ApiProperty({ nullable: true, example: 0 })
  reorder_qty!: number | null;
  @ApiProperty({
    example: true,
    description:
      "Item's own item_incl_tax flag — whether the returned prices are tax-inclusive. Not affected by the company GST toggle.",
  })
  item_incl_tax!: boolean;
  @ApiProperty({
    nullable: true,
    format: 'uuid',
    description: 'inventory.tax_rate_master.tax_id the item defaults to.',
  })
  tax_id!: string | null;
  @ApiProperty({ nullable: true, example: '33049990', description: 'item_master.item_hsn_code.' })
  hsn_code!: string | null;
  @ApiProperty({ example: 0 })
  gst_rate!: number;
  @ApiProperty({ example: 0 })
  cess_perc!: number;
  @ApiProperty({ example: 0 })
  cess_unit!: number;
  @ApiProperty({ example: 0 })
  sgst_perc!: number;
  @ApiProperty({ example: 0 })
  cgst_perc!: number;
  @ApiProperty({ example: 0 })
  igst_perc!: number;
  @ApiProperty({ format: 'uuid', nullable: true })
  sales_ledger_id!: string | null;
  @ApiProperty({ format: 'uuid', nullable: true })
  sgst_output_ledger_id!: string | null;
  @ApiProperty({ format: 'uuid', nullable: true })
  cgst_output_ledger_id!: string | null;
  @ApiProperty({ format: 'uuid', nullable: true })
  igst_output_ledger_id!: string | null;
  @ApiProperty({ format: 'uuid', nullable: true })
  cess_output_ledger_id!: string | null;
  @ApiProperty({
    example: 2,
    description:
      'Sales Bill rework R2: how many rows grid 248 (ITEM LOTS IN STOCK) lists for this item at branch_id — batch lots x a godown of this branch, SALEABLE, available qty > 0. 0 without branch_id. The bill asks grid 248 only when this is 1 or more.',
  })
  batch_lots!: number;
  @ApiPropertyOptional({
    type: () => ItemLastSaleDto,
    nullable: true,
    description:
      'Sales Bill rework R2: sent only when last_sale=true. The newest POSTED sale of this item to customer_id in company_id (any unit, not free); null without customer_id / company_id or with no such bill.',
  })
  last_sale?: ItemLastSaleDto | null;
}
export class ItemLastSaleDto {
  @ApiProperty({ format: 'uuid' })
  bill_id!: string;
  @ApiProperty({ example: '2026-2027' })
  bill_acc_year!: string;
  @ApiProperty({ example: 'bil05661' })
  bill_refno!: string;
  @ApiProperty({ format: 'date', example: '2026-12-18' })
  bill_date!: string;
  @ApiProperty({ example: 118 })
  rate!: number;
  @ApiProperty({ example: 2 })
  qty!: number;
  @ApiProperty({
    format: 'uuid',
    nullable: true,
    description: 'sbi_item_unit_id (iuc_id) the line was billed in',
  })
  unit_id!: string | null;
  @ApiProperty({ nullable: true, example: 'PCS' })
  unit_name!: string | null;
  @ApiProperty({ example: 0 })
  disc_perc!: number;
}
export class ItemPriceLookupSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Item price lookup fetched successfully' })
  message!: string;
  @ApiProperty({ type: ItemPriceLookupPayloadDto })
  data!: ItemPriceLookupPayloadDto;
}
export class ItemUnitCycleDto {
  @ApiProperty({ format: 'uuid' })
  item_id!: string;
  @ApiProperty({
    format: 'uuid',
    description: "item_unit_conversion PK (iuc_id) of the next unit in the item's cycle",
  })
  iuc_id!: string;
}
export class ItemUnitCycleSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Next item unit fetched successfully' })
  message!: string;
  @ApiProperty({ type: ItemUnitCycleDto })
  data!: ItemUnitCycleDto;
}
export class DocumentNumberDto {
  @ApiProperty({
    format: 'uuid',
    description: 'The document row id — sb_id / so_id / sq_id',
  })
  orderId!: string;
  @ApiProperty({ format: 'uuid' })
  companyId!: string;
  @ApiProperty({ format: 'uuid' })
  branchId!: string;
  @ApiProperty({
    example: '2025-2026',
    description:
      'The accounting year the document lives in. Together with orderId it is the primary key of the partitioned table.',
  })
  accYear!: string;
}
export class DocumentNumberSuccessDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Document fetched successfully' })
  message!: string;
  @ApiProperty({ type: DocumentNumberDto })
  data!: DocumentNumberDto;
}
