import type { MadeFromInput } from '../../sales/posting/no-stock-shown';
import type { ModuleApiSuccessResponse } from 'src/common/types/module-api.types';
export type MasterLookupSuccessResponse<TData> = ModuleApiSuccessResponse<TData, never, never>;
export interface NameIdOption {
  id: string;
  name: string;
  [key: string]: unknown;
}
export interface FiscalYearOption {
  id: string;
  name: string;
  beginDate: string | null;
  endDate: string | null;
  status: string;
  isCurrent: boolean;
}
/**
 * Voucher-level loading mode. It decides where the item-price lookup resolves
 * `loading_charge` from:
 *  - `manual`     — nothing is resolved; the user types the charge in.
 *  - `item_basis` — the charge stored on the item's price row.
 *  - `auto`       — the weight slab in `sale_loading_charges`.
 */
export type LoadingType = 'manual' | 'item_basis' | 'auto';

/**
 * Voucher-level freight mode. It decides where the item-price lookup resolves
 * `freight_charge` from:
 *  - `manual`     — nothing is resolved; the user types the charge in.
 *  - `item_basis` — the charge stored on the item's price row.
 *  - `auto`       — the distance bands (`sale_freight_charges`). Unlike
 *    `LoadingType`'s `auto`, nothing is resolved here either: the bands are
 *    matched on distance, which this lookup is never given, so the CLIENT
 *    applies them (`GET /master-lookups/freight-charges/charge?distance=`).
 *    Accepted so a company whose `sales.freight_calc_type` is `auto` can
 *    still pick items.
 */
export type FreightType = 'manual' | 'item_basis' | 'auto';

/**
 * A freight-charge slab row (`sale_freight_charges`). `iflag = 9` returns the
 * slabs matching a given distance. Loading/unloading charges are weight-slab
 * based and live separately in `sale_loading_charges`.
 */
export interface FreightChargeOption {
  id: string;
  fromKm: number | null;
  toKm: number | null;
  freightCharge: number | null;
  fromWeight: number | null;
  toWeight: number | null;
}
/**
 * Flat customer-detail row — port of the legacy PL/pgSQL `iflag = 7` cursor onto
 * the current UUID schema. `salesman_id` is `cus_default_salesman` and
 * `salesman_name` is resolved by joining it to `employee_master` (emp_id).
 */
export interface CustomerDetail {
  cust_id: string;
  cust_name: string;
  cust_address: string | null;
  cust_place: string | null;
  cust_ename: string | null;
  cust_eadd1: string | null;
  cust_eadd2: string | null;
  cust_eadd3: string | null;
  cust_pin: string | null;
  ecommerce_gstin: string | null;
  gst_no: string | null;
  gst_type: string | null;
  state_code: string;
  state_name: string;
  /** cus_group_id: the customer's group (CUSTOMER_GROUP promotion rules). */
  cust_group_id: string;
  area_id: string;
  area_name: string | null;
  /** The area's arm_city_id (CITY promotion rules); null only if the area row is missing. */
  city_id: string | null;
  distance_km: number | null;
  cust_phone1: string | null;
  debit_days: number;
  debit_limit: number;
  debit_allowed: boolean;
  freight_charge: boolean;
  cooly: boolean;
  unloading_charge: boolean;
  allow_promotion: boolean;
  allow_loyalty: boolean;
  allow_discount: boolean;
  overdue_billing: boolean;
  price_level: number;
  cust_disc_perc: number;
  salesman_id: string | null;
  salesman_name: string | null;
  tcs_company: boolean;
  tcs_customer: boolean;
  cust_pan: boolean;
  local_sales: boolean;
  cust_points: number | null;
  billed_date: string | null;
  /**
   * Sales Bill rework R2 (addendum §5.2 S4, A1-10): the customer's newest POSTED,
   * live bill in this company; null when there is none. Date and amount are the
   * same bill's. `billed_date` above stays as it is for the other screens.
   */
  last_bill: CustomerLastBillPayload | null;
}
/** R2 S4: the newest posted bill of a customer (customer-detail `last_bill`). */
export interface CustomerLastBillPayload {
  sb_id: string;
  acc_year: string;
  refno: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** sale_bill.sb_bill_amt. */
  amount: number;
}
/**
 * R2 S3 (addendum §5.2, A1-10): the newest POSTED sale of this item to this
 * customer in this company, any unit, not free; item-price `last_sale`.
 */
export interface ItemLastSalePayload {
  bill_id: string;
  bill_acc_year: string;
  bill_refno: string;
  /** `YYYY-MM-DD`. */
  bill_date: string;
  rate: number;
  qty: number;
  /** sbi_item_unit_id: the conversion (iuc_id) the line was billed in. */
  unit_id: string | null;
  unit_name: string | null;
  disc_perc: number;
}
/**
 * Barcode-resolution row (legacy `iflag = 10`): a scanned EAN code resolved to
 * its item + selling unit, plus the sales-relevant flags the POS needs.
 * `itemStatus` is the legacy `item_status` (current `item_is_active`).
 */
export interface BarcodeItemLookup {
  itemId: string;
  unitId: string;
  itemName: string;
  batchConfig: number;
  allowSales: boolean;
  itemStatus: boolean;
  weighScale: boolean;
}
/**
 * Result of the unit-cycling refresh: the item asked about and the conversion
 * row (iuc_id) one step along its unit list. Nothing is priced here — the
 * screen re-reads /item-price itself with the returned iuc_id if it needs to.
 */
export interface ItemUnitCyclePayload {
  item_id: string;
  /** item_unit_conversion PK (iuc_id) of the next unit in the cycle. */
  iuc_id: string;
}
/**
 * Flat, fully-resolved sale-lookup row — the port of the legacy PL/pgSQL
 * `getItemForSale` cursor onto the current UUID schema. It resolves ONE item +
 * ONE unit rate (the pricing hub `item_price_master` row) into a single row
 * carrying the effective price, tax block, and stock.
 */
/**
 * One live stock bucket of an MRP- or sale-price-tracked item at the branch,
 * with the prices that bucket resolves to (plan-nestjs-one-price-table.md §3.3).
 */
export interface ItemPriceBucketPayload {
  /** The bucket's MRP, null when the item does not track MRP or the stock carries none. */
  mrp: number | null;
  /** The bucket's sale-price dimension, null when not tracked. */
  sale_price: number | null;
  /** SUM(sbl_available_qty) over SALEABLE holdings at this scope, in the item's BASE unit. */
  available_qty: number;
  /** BUCKET = a row for this exact bucket answered; MASTER = the headline did. */
  price_source: 'BUCKET' | 'MASTER' | null;
  price_scope: 'BRANCH' | 'CHAIN' | null;
  /** The ipm_id that answered, or null when no row prices this bucket. */
  price_row_id: string | null;
  /** The price at the requested price_level (no customer rate applied). */
  sales_price: number;
  sales_price_a: number;
  sales_price_b: number;
  sales_price_c: number;
  sales_price_d: number;
  max_price: number;
  min_price: number;
}
/**
 * Plan 2026-11-05 §4.4 — one qty-wise price slab (inventory.item_qty_price,
 * menu 244) that can price the looked-up line. Ranked in `qty_slabs[]`: the
 * client takes the first whose [from_qty, to_qty) holds the line's qty.
 */
export interface ItemQtySlabPayload {
  iqp_id: string;
  from_qty: number;
  /** Exclusive; null = and above. */
  to_qty: number | null;
  /** P = % off, R = ₹ off each, F = a fixed price each. */
  price_mode: string;
  disc_pct: number | null;
  flat_off: number | null;
  price: number | null;
  is_tax_incl: boolean;
  /** null = every level / party / branch / company. */
  price_level: number | null;
  party_id: string | null;
  branch_id: string | null;
  company_id: string | null;
  /** `YYYY-MM-DD`. */
  effective_from: string;
  effective_to: string | null;
  /** 8 × party + 4 × level + 2 × branch + 1 × company (Q3). */
  specificity: number;
}
export interface ItemPriceLookupPayload {
  item_id: string;
  /**
   * item_unit_conversion PK (iuc_id) of the conversion the selected rate hangs
   * off — the item-scoped unit reference the entry screens carry.
   */
  item_uc_id: string;
  // NULL when the selected price row is not scoped to a godown.
  godown_id: string | null;
  godown_name: string;
  // Identity / naming
  item_code: string | null;
  /** Regional name (item_name_ta) when the `regional` flag is set, else the English name. */
  item_name: string;
  item_com_code: string | null;
  barcode: string | null;
  // Item flags
  /** item_allow_sales (R2 review m7): false = not for sale; the bill save refuses it on a NEW line. */
  allow_sales: boolean;
  allow_promo: boolean;
  add_freight: boolean;
  item_group_id: string;
  item_category_id: string | null;
  item_brand_id: string | null;
  item_section_id: string | null;
  weigh_scale: boolean;
  batch_config: number;
  service_item: 'Y' | 'N';
  allow_negative_stock: boolean;
  // Pricing (effective = selected price level − customer disc qty)
  /** Selected price column: 1=A, 2=B, 3=C, 4=D, 5=MRP/max, 6=min, 7=cost. */
  price_level: number;
  sales_price: number;
  cost_price: number;
  cost_wot: number;
  /** ipm_min_price; 0 on a LOT answer (owner, 19-12: a lot-priced line has no minimum). */
  min_price: number;
  /**
   * The MRP on the line: the bucket's MRP on a BUCKET answer, the headline's
   * ipm_max_price on a MASTER one. A line holding a lot whose bucket has no
   * price row: the lot's own MRP (R2 A5b).
   */
  max_price: number;
  /**
   * BUCKET = the row for the line's exact (MRP, sale price) answered; MASTER =
   * the headline did. A line with no MRP on an item priced ONLY per MRP (no
   * headline) gets the dearest bucket, provisionally, as BUCKET — buckets[]
   * lists the rest (notes 71 B2). LOT (R2 A5b) = the line holds a lot whose
   * bucket has no price row, and sales_price is the lot's own sale price (levels
   * 1–4) or MRP (level 5); every other figure is the headline's.
   */
  price_source: 'BUCKET' | 'MASTER' | 'LOT';
  /** BRANCH = the answering row is this branch's override; CHAIN = it prices every branch. */
  price_scope: 'BRANCH' | 'CHAIN';
  /** item_price_master.ipm_id of the answering row. */
  price_row_id: string;
  /**
   * Every live bucket at this branch that has stock, each with its resolved
   * prices — ONLY for items whose policy tracks MRP or sale price; [] otherwise,
   * and [] when lot_id is sent: the line is priced for its lot (R2 A5b).
   * With NO stock at all it lists every PRICED bucket instead, at quantity 0
   * (notes 71 B2), so an item priced but not yet received can still be sold.
   * One entry: the line takes it. Several: the screen opens its bucket picker
   * and re-asks with mrp. None: the headline stands.
   */
  buckets: ItemPriceBucketPayload[];
  /**
   * Plan 2026-11-05 §4.4 — the qty slabs that can price this line (unit =
   * item_uc_id, doc_date, scope, level 1–4), ranked most specific first. []
   * when sales.apply_qty_prices is off, and [] on a LOT answer (owner, 19-12:
   * no slabs on lot lines). Additive: a client that ignores it gets today's
   * answer.
   */
  qty_slabs: ItemQtySlabPayload[];
  disc_perc: number;
  disc_qty: number;
  /** Legacy item-group price-level scheme discount — no equivalent column in the current schema, always null. */
  sch_discount: number | null;
  addl_cess: number;
  // Unit
  unit_name: string | null;
  /** item_unit_conversion.iuc_base_unit_id for the item + selected unit. */
  base_unit_id: string;
  /** item_unit_conversion.iuc_to_base_factor — qty in this unit × factor = qty in the base unit. */
  base_factor: number;
  /** item_unit_conversion.iuc_uom_weight for the item + selected unit. */
  iuc_uom_weight: number;
  decimal_count: number;
  // Loading charge — resolved server-side from `loading_type`. Both keys below
  // are present in all three modes; only the values differ.
  /** Resolved charge. NULL means "nothing to apply" — manual entry, an unset master value, or no matching slab. */
  loading_charge: number | null;
  /** Weight the slab was matched on — `auto` only, else null (manual / item_basis ignore weight). */
  resolved_weight: number | null;
  // Freight charge — resolved server-side from `freight_type`. Present in all
  // three modes; only the value differs.
  /** Resolved charge (item_price_master.ipm_freight_charge). NULL means "nothing to apply" — manual entry, `auto` (the client applies the distance band) or an unset master value. */
  freight_charge: number | null;
  // Loyalty
  loyalty_pv: number;
  // Stock (null when no accounting year supplied)
  stock: number | null;
  /**
   * Only on an item with Stock policy "No stock of its own" (absent otherwise): the inputs its
   * stock is taken from, one per Made from line. `stock` is then what they can give, and
   * `allow_negative_stock` is theirs.
   */
  made_from?: MadeFromInput[];
  reorder_qty: number | null;
  // Tax — perc fields are zeroed when the company has GST disabled
  /**
   * item_master.item_incl_tax — whether the returned prices already carry tax.
   * The item's own flag, so unlike the perc fields it is NOT zeroed or flipped
   * when the company has GST disabled.
   */
  item_incl_tax: boolean;
  /** inventory.tax_rate_master.tax_id the item defaults to — what a line's sbi_tax_id carries. */
  tax_id: string | null;
  /** item_master.item_hsn_code. Not zeroed by the GST toggle: it classifies the goods. */
  hsn_code: string | null;
  gst_rate: number;
  cess_perc: number;
  cess_unit: number;
  sgst_perc: number;
  cgst_perc: number;
  igst_perc: number;
  sales_ledger_id: string | null;
  sgst_output_ledger_id: string | null;
  cgst_output_ledger_id: string | null;
  igst_output_ledger_id: string | null;
  cess_output_ledger_id: string | null;
  /**
   * Sales Bill rework R2 (addendum §5.2 S3, A1-3): how many rows grid 248 lists
   * for this item at branch_id: batch lots (slt_key_batch <> '~') x godown of
   * this branch, SALEABLE, available qty > 0. 0 when no branch_id. The bill asks
   * grid 248 only when this is 1 or more.
   */
  batch_lots: number;
  /** R2 S3: only when asked (`last_sale=true`); null without customer_id / company_id or with no such bill. */
  last_sale?: ItemLastSalePayload | null;
}
/**
 * A single unit option for an item, resolved from `item_unit_conversion` joined
 * to `item_unit_master`. `itemUnitId` is the conversion row PK (iuc_id) used by
 * downstream sale/quotation lines that reference the conversion, not the raw unit.
 */
export interface ItemUnitOption {
  /** item_unit_conversion PK (iuc_id) — the item-scoped unit reference. */
  itemUnitId: string;
  /** item_unit_master PK (unit_id) — the underlying unit. */
  unitId: string;
  /** Unit name from item_unit_master (unit_name). */
  unitName: string;
}
export interface AccountsLookupPayload {
  companies: NameIdOption[];
  companyGroups: NameIdOption[];
  branches: NameIdOption[];
  accountGroups: NameIdOption[];
  accountLedgers: NameIdOption[];
  ledgerBankAccounts: NameIdOption[];
  ledgerShippingAddresses: NameIdOption[];
  employeeDepartments: NameIdOption[];
  employeeDesignations: NameIdOption[];
  employees: NameIdOption[];
  tenderTypes: NameIdOption[];
  tenders: NameIdOption[];
}
export interface MastersLookupPayload {
  itemGroups: NameIdOption[];
  itemCategories: NameIdOption[];
  itemSections: NameIdOption[];
  itemBrands: NameIdOption[];
  units: NameIdOption[];
  itemTaxes: NameIdOption[];
  priceLevels: NameIdOption[];
  hsnCodes: NameIdOption[];
  items: NameIdOption[];
  godownLocations: NameIdOption[];
  stateCodes: NameIdOption[];
  states: NameIdOption[];
  cities: NameIdOption[];
  areas: NameIdOption[];
  customerGroups: NameIdOption[];
  customers: NameIdOption[];
  supplierGroups: NameIdOption[];
  suppliers: NameIdOption[];
  userMasters: NameIdOption[];
  devices: NameIdOption[];
}
export const ACCOUNT_LOOKUP_MODULE_KEYS = [
  'companies',
  'companyGroups',
  'branches',
  'accountGroups',
  'accountLedgers',
  'ledgerBankAccounts',
  'ledgerShippingAddresses',
  'employeeDepartments',
  'employeeDesignations',
  'employees',
  'tenderTypes',
  'tenders',
] as const;
export const MASTER_LOOKUP_MODULE_KEYS = [
  'itemGroups',
  'itemCategories',
  'itemSections',
  'itemBrands',
  'units',
  'itemTaxes',
  'priceLevels',
  'hsnCodes',
  'items',
  'godownLocations',
  'stateCodes',
  'states',
  'cities',
  'areas',
  'customerGroups',
  'customers',
  'supplierGroups',
  'suppliers',
  'userMasters',
  'devices',
] as const;
export const LOOKUP_MODULE_KEYS = [
  ...ACCOUNT_LOOKUP_MODULE_KEYS,
  ...MASTER_LOOKUP_MODULE_KEYS,
] as const;
export type AccountsLookupModuleKey = (typeof ACCOUNT_LOOKUP_MODULE_KEYS)[number];
export type MastersLookupModuleKey = (typeof MASTER_LOOKUP_MODULE_KEYS)[number];
export type LookupModuleKey = (typeof LOOKUP_MODULE_KEYS)[number];
/**
 * Sales documents a number can be resolved against. These are transaction
 * modules, not master modules — they are deliberately NOT part of
 * `LOOKUP_MODULE_KEYS`, which is the id-name option lists.
 */
export const DOCUMENT_LOOKUP_MODULE_KEYS = ['saleBill', 'saleOrder', 'saleQuotation'] as const;
export type DocumentLookupModuleKey = (typeof DOCUMENT_LOOKUP_MODULE_KEYS)[number];
/** Route/display spellings a screen may send for a document module. */
export const DOCUMENT_LOOKUP_MODULE_ALIASES: Record<DocumentLookupModuleKey, readonly string[]> = {
  saleBill: ['sale bill', 'sales bill', 'bill', 'bills', 'invoice', 'sale-bill', 'sale_bill'],
  saleOrder: ['sale order', 'sales order', 'order', 'orders', 'sale-order', 'sale_order'],
  saleQuotation: [
    'sale quotation',
    'sales quotation',
    'quotation',
    'quotations',
    'quote',
    'sale-quotation',
    'sale_quotation',
  ],
};
/**
 * A sales document resolved from its printed number. The accounting year is the
 * point of the lookup: sale_bill / sale_order / sale_quotation are partitioned
 * by it and keyed on (id, acc_year), so a caller holding only the id cannot read
 * the row back.
 */
export interface DocumentNumberPayload {
  orderId: string;
  companyId: string;
  branchId: string;
  accYear: string;
}
export const LOOKUP_MODULE_ALIASES: Record<LookupModuleKey, readonly string[]> = {
  companies: [
    'companies',
    'company',
    'company master',
    'companies master',
    'companys',
    'companys master',
    'company-master',
  ],
  companyGroups: [
    'company groups',
    'company group',
    'company group master',
    'company groups master',
    'company-group-master',
    'company_group_master',
  ],
  branches: [
    'branches',
    'branch',
    'branch master',
    'branches master',
    'branches-master',
    'branch_master',
  ],
  accountGroups: [
    'account groups',
    'account group',
    'account group master',
    'accounts group',
    'accounts groups',
    'account ledger groups',
    'account ledger group',
    'account ledger groups master',
    'ledger groups',
    'ledger group',
    'account-ledger-groups-master',
    'account_groups',
    'acc_group_master',
  ],
  accountLedgers: [
    'account ledgers',
    'account ledger',
    'account ledger master',
    'ledgers',
    'ledger',
    'ledger master',
    'account-ledger-master',
    'acc_ledger_master',
  ],
  ledgerBankAccounts: [
    'ledger bank accounts',
    'ledger bank account',
    'ledger bank account master',
    'bank accounts',
    'bank account',
    'ledger-bank-account-master',
    'acc_ledger_bank_accounts',
  ],
  ledgerShippingAddresses: [
    'ledger shipping addresses',
    'ledger shipping address',
    'ledger shipping address master',
    'shipping addresses',
    'shipping address',
    'ledger-shipping-address-master',
    'acc_ship_addrs',
  ],
  employeeDepartments: [
    'employee departments',
    'employee department',
    'employee department master',
    'departments',
    'department',
    'employee-department-master',
    'employee_departments',
  ],
  employeeDesignations: [
    'employee designations',
    'employee designation',
    'employee designation master',
    'designations',
    'designation',
    'designation master',
    'employee-designation-master',
    'employee_designations',
  ],
  employees: ['employees', 'employee', 'employee master', 'employee-master', 'emp_master'],
  tenderTypes: [
    'tender types',
    'tender type',
    'tender type master',
    'gsp service',
    'gsp services',
    'gsp service master',
    'gsp-service-master',
    'tender_type_master',
  ],
  tenders: ['tenders', 'tender', 'tender master', 'tender-master', 'tender_master'],
  itemGroups: [
    'item groups',
    'item group',
    'item group master',
    'groups',
    'group',
    'item-group-master',
    'item_group_master',
  ],
  itemCategories: [
    'item categories',
    'item category',
    'item category master',
    'categories',
    'category',
    'category master',
    'item-category-master',
    'item_category_master',
    'category_master',
  ],
  itemSections: [
    'item sections',
    'item section',
    'item section master',
    'sections',
    'section',
    'section master',
    'item-section-master',
    'item_section_master',
  ],
  itemBrands: [
    'item brands',
    'item brand',
    'item brand master',
    'brands',
    'brand',
    'brand master',
    'item-brand-master',
    'item_brand_master',
  ],
  units: [
    'units',
    'unit',
    'unit master',
    'units master',
    'uom',
    'uom master',
    'unit-master',
    'item_unit_master',
  ],
  // Options come from inventory.tax_rate_master — what item_default_tax_id
  // references. The "item tax" spellings stay because they name the module, not
  // the retired item_tax_master table; aliases match with punctuation stripped,
  // so an old client's module=item_tax_master still lands here via 'item tax master'.
  itemTaxes: [
    'item taxes',
    'item tax',
    'item tax master',
    'taxes',
    'tax',
    'tax master',
    'tax-master',
    'tax rates',
    'tax rate',
    'tax rate master',
    'tax-rate-master',
    'tax_rate_master',
  ],
  priceLevels: [
    'price levels',
    'price level',
    'price level master',
    'price-level-master',
    'price_levels',
  ],
  hsnCodes: [
    'hsn codes',
    'hsn code',
    'hsn',
    'hsn code master',
    'hscn code',
    'hscn code master',
    'hsn-code-master',
    'hsn_master',
  ],
  items: ['items', 'item', 'item master', 'item-master', 'item_master'],
  godownLocations: [
    'godown locations',
    'godown location',
    'godown location master',
    'godowns',
    'godown',
    'godown master',
    'godown-master',
    'godown_locations',
  ],
  stateCodes: [
    'state codes',
    'state code',
    'state code master',
    'state-code-master',
    'state_codes',
  ],
  states: ['states', 'state', 'state master', 'state-master', 'state_master'],
  cities: ['cities', 'city', 'city master', 'city-master', 'city_master'],
  areas: ['areas', 'area', 'area master', 'area-master', 'area_master'],
  customerGroups: [
    'customer groups',
    'customer group',
    'customer group master',
    'cust groups',
    'cust group',
    'customer-groups',
    'cust_groups',
  ],
  customers: ['customers', 'customer', 'customer master', 'customer-master'],
  supplierGroups: [
    'supplier groups',
    'supplier group',
    'supplier group master',
    'supplier-groups',
    'supplier_groups',
  ],
  suppliers: ['suppliers', 'supplier', 'suppliers master', 'supplier master', 'supplier-master'],
  userMasters: ['user masters', 'user master', 'users', 'user', 'user-master', 'user_master'],
  devices: [
    'devices',
    'device',
    'device list',
    'device lists',
    'device master',
    'device list master',
    'device-list-master',
    'device_master',
  ],
} as const;
export interface MasterLookupPayload {
  accounts: AccountsLookupPayload;
  masters: MastersLookupPayload;
}
export interface SingleModuleLookupPayload {
  scope: 'accounts' | 'masters';
  module: LookupModuleKey;
  items: NameIdOption[];
}
export type MasterLookupDataPayload = MasterLookupPayload | SingleModuleLookupPayload;
