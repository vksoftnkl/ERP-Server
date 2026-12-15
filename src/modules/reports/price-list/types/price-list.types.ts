/**
 * Price List report (Reports › Price List, menu 317) — the choices, the row
 * and the answer shapes (plan inventory/price-list/plan-price-list-2026-12-14.md
 * §5.2). Money and rates travel as 2-dp text, quantities as up-to-3-dp text,
 * as the other stock reports answer them.
 */

export const UNITS_CHOICES = ['TWO', 'EVERY', 'FIRST', 'BASE'] as const;
export type UnitsChoice = (typeof UNITS_CHOICES)[number];

export const PAPER_CHOICES = ['STANDARD', 'COMPACT'] as const;
export type PaperChoice = (typeof PAPER_CHOICES)[number];

export const GROUP_BY_CHOICES = ['GROUP', 'BRAND', 'CATEGORY', 'NONE'] as const;
export type GroupByChoice = (typeof GROUP_BY_CHOICES)[number];

export const NO_PRICE_CHOICES = ['LEAVE_OUT', 'ASK_US'] as const;
export type NoPriceChoice = (typeof NO_PRICE_CHOICES)[number];

export const CHANGED_SINCE_MODES = ['NONE', 'LAST_LIST', 'DATE'] as const;
export type ChangedSinceMode = (typeof CHANGED_SINCE_MODES)[number];

export const SHOW_CHOICES = ['ALL', 'NO_PRICE', 'SHORT', 'SCHEMES', 'AHEAD', 'CHANGED', 'OWN'] as const;
export type ShowChoice = (typeof SHOW_CHOICES)[number];

export type UnitRole = 'FIRST' | 'BASE' | 'OTHER';

/** Everything a Show is run with, defaults filled (the run keeps it; the Sent row copies it). */
export interface RunChoices {
  companyId: string;
  branchId: string;
  /** YYYY-MM-DD, today or later. */
  asOn: string;
  customerId: string | null;
  units: UnitsChoice;
  paper: PaperChoice;
  stock: boolean;
  groupIds: string[];
  brandIds: string[];
  categoryIds: string[];
  groupBy: GroupByChoice;
  priceListOnly: boolean;
  godownId: string | null;
  withGst: boolean;
  noPrice: NoPriceChoice;
  changedSince: { mode: ChangedSinceMode; date: string | null };
  onlyChanged: boolean;
  columns: { mrp: boolean; gst: boolean; offers: boolean; costMin: boolean };
  /** The levels the Standard paper prints with no customer; null = every switched-on level. */
  paperLevelIds: number[] | null;
  /** The Compact paper's one rate with no customer; null = the first switched-on level. */
  compactLevelId: number | null;
  print: {
    qtyOffers: boolean;
    schemes: boolean;
    itemCode: boolean;
    newPagePerGroup: boolean;
    /** null = from the customer's message language (led_wa_lang, else the company default). */
    tamil: boolean | null;
  };
  greeting: string | null;
  message: string | null;
  validUntil: string | null;
  templateId: string | null;
}

/** A switched-on level of fixed.price_levels (menu 174). Ids 1–4 price A–D. */
export interface PriceLevel {
  id: number;
  name: string;
  short: string;
  /** A, B, C, D. */
  letter: string;
}

export interface PriceListRights {
  view: boolean;
  print: boolean;
  export: boolean;
  /** POST on 317. */
  send: boolean;
  /** OVERRIDE on 317: Cost and Min on screen and in Excel. */
  seeCost: boolean;
  createTemplate: boolean;
  editTemplate: boolean;
  deleteTemplate: boolean;
}

export interface AheadEntry {
  levelId: number;
  /** YYYY-MM-DD the scheduled row starts. */
  from: string;
  price: string;
}

export interface UnitCell {
  iucId: string;
  unitName: string;
  /** To-base factor, trailing zeros dropped ("24", "0.5"). */
  factor: string;
  role: UnitRole;
  mrp: string | null;
  /** levelId → price, null = no price at that level. */
  levels: Record<string, string | null>;
  /** The customer's rate (= the bill's rate at qty 1); null without a customer or a price. */
  cust: string | null;
  /** The customer's rate is their own (cust_item_rates or a party slab). */
  custOwn: boolean;
  /**
   * Review N5 (owner 15-12 "dont show cost price"): true when the customer's
   * rate is a cost / min figure (level 7 / 6) left out for this user (no
   * OVERRIDE) — `cust` is null, the screen shows "—". Absent otherwise.
   */
  custHidden?: boolean;
  /** OVERRIDE only. */
  cost?: string | null;
  /** OVERRIDE only. */
  min?: string | null;
  /** levelId → UP / DOWN since the Changed-since point. */
  changed: Record<string, 'UP' | 'DOWN'>;
  /** Levels with a scheduled price after As on. */
  aheadLevels: number[];
}

export interface RowStock {
  inHand: string;
  ordered: string;
  available: string;
  unit: string | null;
}

export interface PriceListRow {
  rowKey: string;
  itemId: string;
  code: string | null;
  name: string;
  nameTa: string | null;
  groupKey: string;
  groupName: string;
  unitsText: string;
  units: UnitCell[];
  gstPerc: string | null;
  offerChip: 'QTY' | null;
  offers: { levelId: number; text: string }[];
  schemeNos: number[];
  chips: string[];
  noPrice: boolean;
  changed: boolean;
  ahead: boolean;
  stock: RowStock | null;
}

export interface SchemeEntry {
  no: number;
  id: string;
  name: string;
  datesText: string;
  offerText: string;
  conditionsText: string;
  coversText: string;
  kind: 'ITEM' | 'BILL';
  /** prm_price_level_id; null = every level. */
  levelId: number | null;
}

/** N5: why the customer's rate is left out — their level is Cost (7) or Min (6). */
export type CustRateHiddenReason = 'COST_LEVEL' | 'MIN_LEVEL';

export interface RunCustomer {
  id: string;
  name: string;
  area: string | null;
  /** inventory.item_price_levels id = fixed.price_levels id. */
  levelId: number | null;
  levelName: string | null;
  /** en | ta — led_wa_lang, else the company's whatsapp.default_language. */
  lang: string;
  /**
   * N5, in every answer (not stored): the Customer column is left out for this
   * user — the level is Cost (7) or Min (6), incl. through
   * sales.default_price_level, and the user has no OVERRIDE.
   */
  rateHidden?: boolean;
  /** N5: COST_LEVEL | MIN_LEVEL while rateHidden, else null. */
  rateHiddenReason?: CustRateHiddenReason | null;
}

export interface RunHead {
  companyId: string;
  companyName: string;
  branchId: string;
  branchName: string;
  asOn: string;
  asOnText: string;
  customer: RunCustomer | null;
  withGst: boolean;
  units: UnitsChoice;
  paper: PaperChoice;
  /** The effective Tamil tick (print.tamil, else the customer's language). */
  tamil: boolean;
}

export interface RunTiles {
  products: number;
  customerOwnRates: number | null;
  noPrice: number;
  shortAfterOrders: number | null;
  schemes: number;
  schemeProducts: number;
  changesAhead: number;
  changedSince: number | null;
}

export interface ChangedSinceFrom {
  mode: ChangedSinceMode;
  /** YYYY-MM-DD the arrows count from; null = none (no last list yet, or NONE). */
  date: string | null;
  /** "14/12/2026 11:42 AM" of the last Sent row (LAST_LIST); null otherwise. */
  sentOnText: string | null;
}

export interface RunWarning {
  code: string;
  field: string;
  message: string;
}

export interface RowsPage {
  total: number;
  page: number;
  limit: number;
  rows: PriceListRow[];
}

export interface RunPayload extends RowsPage {
  runId: string;
  asOfText: string;
  fyText: string | null;
  head: RunHead;
  levels: PriceLevel[];
  tiles: RunTiles;
  changedSinceFrom: ChangedSinceFrom;
  groups: { key: string; name: string; count: number }[];
  schemes: SchemeEntry[];
  /** Worded by the house interceptor (PRICE_LIST_NO_TICKED_ITEMS). */
  warnings: RunWarning[];
}

export interface OptionsPayload {
  /** phone: for the WhatsApp chat sign-off (plan 6.3); the branch's first, else the company's. */
  company: { id: string; name: string; phone: string | null };
  branch: { id: string; name: string; phone: string | null };
  today: string;
  fyText: string | null;
  levels: PriceLevel[];
  godowns: { id: string; name: string }[];
  applyQtyPrices: boolean;
  rights: PriceListRights;
  opensWithTemplateId: string | null;
  defaults: {
    units: UnitsChoice;
    paper: PaperChoice;
    withGst: boolean;
    priceListOnly: boolean;
    groupBy: GroupByChoice;
    compactLevelId: number | null;
  };
}

export interface ItemPanePayload {
  itemId: string;
  name: string;
  nameTa: string | null;
  units: (UnitCell & { ahead: AheadEntry[] })[];
  offers: { kind: 'QTY' | 'OWN'; text: string }[];
  schemes: { no: number; name: string; datesText: string; offerText: string }[];
  stock: {
    inHand: string;
    inHandBig: string | null;
    unit: string | null;
    bigUnit: string | null;
    godowns: { godownId: string; name: string; qty: string }[];
    ordered: string;
    openOrders: {
      orderId: string;
      refNo: string | null;
      dateText: string;
      customer: string | null;
      qty: string;
      unit: string | null;
    }[];
    available: string;
  } | null;
  paper: { standardLine: string; compactLine: string };
}
