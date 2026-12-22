import { Prisma } from '@prisma/client';
import { type QtySlab } from '../../Inventory/items-qty-price-master/qty-slab.rules';
import { type PriceRowScope } from '../../Inventory/items-price-master/price-resolver';
import type { AheadEntry, CustRateHiddenReason, GroupByChoice, NoPriceChoice, PriceLevel, PriceListRow, RowStock, RunChoices, RunTiles, ShowChoice, UnitCell, UnitRole, UnitsChoice } from './types/price-list.types';
type Dec = Prisma.Decimal;
export declare const D0: Prisma.Decimal;
export declare const ITEM_CAP = 20000;
export declare const DEFAULT_LIMIT = 100;
export declare const MAX_LIMIT = 500;
export declare const GREETING_MAX = 200;
export declare const MESSAGE_MAX = 400;
export declare const TEMPLATE_NAME_MAX = 80;
export declare const VALID_UNTIL_DAYS_MAX = 3660;
export declare const COMPACT_LINES_FIRST = 54;
export declare const COMPACT_LINES_PER_HALF = 62;
export declare const LEVEL_LETTERS: readonly ["A", "B", "C", "D"];
export declare const NO_GROUP_KEY = "NONE";
export declare function dec(v: Prisma.Decimal.Value | null | undefined): Dec;
export declare function money(v: Dec): string;
export declare function qtyText(v: Dec): string;
export declare function dmy(iso: string | null | undefined): string;
export declare function istText(instant: string | null | undefined): string;
export declare function addDays(iso: string, n: number): string;
export declare function daysBetween(a: string, b: string): number;
export interface UnitIn {
    iucId: string;
    unitName: string;
    factor: Dec;
    slno: number;
    isDefault: boolean;
    isBase: boolean;
    isBig: boolean;
}
export interface PickedUnit {
    unit: UnitIn;
    role: UnitRole;
}
export declare function baseUnitOf(units: readonly UnitIn[]): UnitIn | null;
export declare function firstUnitOf(units: readonly UnitIn[]): UnitIn | null;
export declare function pickUnits(units: readonly UnitIn[], mode: UnitsChoice): PickedUnit[];
export declare function factorText(f: Dec): string;
export declare function unitsTextOf(picked: readonly PickedUnit[]): string;
export interface PriceRowIn extends PriceRowScope {
    ipmId: string;
    itemId: string;
    iucId: string;
    a: Dec;
    b: Dec;
    c: Dec;
    d: Dec;
    aWot: Dec;
    bWot: Dec;
    cWot: Dec;
    dWot: Dec;
    max: Dec;
    min: Dec;
    cost: Dec;
    costWot: Dec;
}
export interface Footing {
    withGst: boolean;
    inclTax: boolean;
    taxPerc: Dec;
}
export declare function priceForLevelDec(row: PriceRowIn, level: number): Dec;
export declare function onFooting(stored: Dec, f: Footing): Dec;
export declare function levelPrice(row: PriceRowIn, level: number, f: Footing): Dec | null;
export declare function headlineRow<R extends PriceRowIn>(unitRows: readonly R[], onDate: string, scope: {
    companyId: string;
    branchId: string;
}): R | null;
export declare function aheadOf(unitRows: readonly PriceRowIn[], onDate: string, scope: {
    companyId: string;
    branchId: string;
}, levels: readonly number[], f: Footing): AheadEntry[];
export interface CustRateInput {
    row: PriceRowIn;
    level: number;
    discQty: Dec | null;
    rankedSlabs: readonly QtySlab[];
    applyQtyPrices: boolean;
    footing: Footing;
}
export declare function custRateOf(i: CustRateInput): {
    price: Dec | null;
    own: boolean;
    slab: QtySlab | null;
};
export declare function customerLevelOf(own: number | null | undefined, defaultLevel: number | null, firstOn: number): number;
export declare function custRateHiddenReason(levelId: number | null | undefined): CustRateHiddenReason | null;
export declare const HIDDEN_RATE_TEXT = "\u2014";
export declare function withoutCustRate(row: PriceListRow): PriceListRow;
export declare function slabOfferText(slab: QtySlab, unitName: string, rate: Dec): string;
export declare function qtyOffersOf(base: Dec, ranked: readonly QtySlab[], unitName: string, footing: Footing): string[];
export declare function changeOf(before: Dec | null, now: Dec | null): 'UP' | 'DOWN' | null;
export declare function beforeRowOf(before: Record<string, unknown>, template: PriceRowIn): PriceRowIn;
export declare function listRateKeys(c: RunChoices, onLevels: readonly PriceLevel[]): (number | 'cust')[];
export declare function paperLevelsOf(c: Pick<RunChoices, 'paperLevelIds'>, onLevels: readonly PriceLevel[]): number[];
export declare function compactLevelOf(c: Pick<RunChoices, 'compactLevelId'>, onLevels: readonly PriceLevel[]): number | null;
export declare function cellPrice(u: UnitCell, key: number | 'cust'): string | null;
export declare function chipsOf(units: readonly UnitCell[], onLevels: readonly PriceLevel[], rateKeys: readonly (number | 'cust')[]): {
    chips: string[];
    noPrice: boolean;
};
export declare function rateLine(units: readonly UnitCell[], key: number | 'cust', noPrice: NoPriceChoice): string;
export declare function paperMrp(units: readonly UnitCell[]): string;
export declare function packText(row: Pick<PriceListRow, 'unitsText'>): string;
export declare function starText(nos: readonly number[]): string;
export declare function printStarText(nos: readonly number[]): string;
export interface GroupFacts {
    key: string;
    name: string;
    sort: number | null;
}
export declare function compareRows(a: {
    group: GroupFacts;
    sortOrder: number | null;
    name: string;
}, b: {
    group: GroupFacts;
    sortOrder: number | null;
    name: string;
}, by: GroupByChoice): number;
export declare function filterRows(rows: readonly PriceListRow[], show: ShowChoice, find: string): PriceListRow[];
export declare function pageOf<T>(rows: readonly T[], page: number, limit: number): {
    slice: T[];
    page: number;
    limit: number;
    total: number;
};
export declare function withoutCost(row: PriceListRow): PriceListRow;
export declare function tilesOf(rows: readonly PriceListRow[], o: {
    customer: boolean;
    stock: boolean;
    schemes: number;
    changedSince: boolean;
}): RunTiles;
export declare function stockOf(inHand: Dec, ordered: Dec, unit: string | null): RowStock;
export declare function qtyWithUnit(q: string, unit: string | null): string;
export interface CompactLine {
    kind: 'GROUP' | 'ITEM';
    name: string;
    star: string;
    rate: string;
    mrp: string;
}
export interface CompactRow {
    page_no: number;
    line_no: number;
    left_kind: 'GROUP' | 'ITEM' | '';
    left_name: string;
    left_star: string;
    left_rate_text: string;
    left_mrp_text: string;
    right_kind: 'GROUP' | 'ITEM' | '';
    right_name: string;
    right_star: string;
    right_rate_text: string;
    right_mrp_text: string;
}
export declare function pairCompact(lines: readonly CompactLine[], linesFirst?: number, linesPerHalf?: number): CompactRow[];
export declare const TEMPLATE_DROPPED_KEYS: readonly ["companyId", "branchId", "asOn", "validUntil", "templateId", "limit"];
export declare const TEMPLATE_CHOICE_KEYS: string[];
export type TemplateChoicesCheck = {
    ok: true;
    choices: Record<string, unknown>;
} | {
    ok: false;
    field: string;
    message: string;
};
export declare function checkTemplateChoices(raw: unknown): TemplateChoicesCheck;
export declare function validUntilDaysOf(asOn: string, validUntil: string | null): number | null;
export declare function validUntilText(validUntil: string | null): string;
export declare function liveRowsOf<R extends PriceRowIn>(rows: readonly R[], onDate: string, scope: {
    companyId: string;
    branchId: string;
}): R[];
export {};
