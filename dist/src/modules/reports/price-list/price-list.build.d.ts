import { Prisma } from '@prisma/client';
import { type PriceRowIn } from './price-list.rules';
import { type PromoScheme } from './price-list.schemes';
import type { RunRowExtra } from './price-list-run.store';
import type { PriceLevel, PriceListRow, RunChoices, SchemeEntry } from './types/price-list.types';
type Dec = Prisma.Decimal;
export interface ProductRow {
    item_id: string;
    item_code: string | null;
    item_name_en: string;
    item_name_ta: string | null;
    item_group_id: string | null;
    item_brand_id: string | null;
    item_category_id: string | null;
    item_section_id: string | null;
    item_sort_order: number | null;
    item_is_service: boolean;
    item_incl_tax: boolean;
    itg_name: string | null;
    itg_sort: number | null;
    brand_name: string | null;
    brand_sort: number | null;
    category_name: string | null;
    category_sort: number | null;
}
export interface UnitRow {
    iuc_id: string;
    iuc_item_id: string;
    iuc_to_base_factor: Prisma.Decimal.Value | null;
    iuc_unit_slno: number;
    iuc_is_default_unit: boolean;
    iuc_is_base_unit: boolean;
    iuc_is_big_unit: boolean;
    unit_name: string;
}
export interface PriceDbRow {
    ipm_id: string;
    ipm_item_id: string;
    ipm_uc_unit_id: string;
    ipm_company_id: string | null;
    ipm_branch_id: string | null;
    ipm_key_mrp: Prisma.Decimal.Value | null;
    ipm_key_sp: Prisma.Decimal.Value | null;
    ipm_effective_from: string;
    ipm_effective_to: string;
    ipm_is_deleted: boolean;
    ipm_sales_price_a: Prisma.Decimal.Value;
    ipm_sales_price_b: Prisma.Decimal.Value;
    ipm_sales_price_c: Prisma.Decimal.Value;
    ipm_sales_price_d: Prisma.Decimal.Value;
    ipm_price_a_wot: Prisma.Decimal.Value;
    ipm_price_b_wot: Prisma.Decimal.Value;
    ipm_price_c_wot: Prisma.Decimal.Value;
    ipm_price_d_wot: Prisma.Decimal.Value;
    ipm_max_price: Prisma.Decimal.Value;
    ipm_min_price: Prisma.Decimal.Value;
    ipm_cost_price: Prisma.Decimal.Value;
    ipm_cost_wot: Prisma.Decimal.Value;
}
export interface SlabDbRow {
    iqp_id: string;
    iqp_item_id: string;
    iqp_item_unit_id: string;
    iqp_company_id: string | null;
    iqp_branch_id: string | null;
    iqp_party_id: string | null;
    iqp_price_level: number | null;
    iqp_from_qty: Prisma.Decimal;
    iqp_to_qty: Prisma.Decimal | null;
    iqp_price_mode: string;
    iqp_disc_pct: Prisma.Decimal | null;
    iqp_flat_off: Prisma.Decimal | null;
    iqp_price: Prisma.Decimal | null;
    iqp_is_tax_incl: boolean;
    iqp_effective_from: Date;
    iqp_effective_to: Date | null;
    iqp_is_active: boolean;
    iqp_modified_on: Date | null;
}
export interface ChangeDbRow {
    ipcl_item_id: string;
    ipcl_unit_id: string;
    ipcl_before: Record<string, unknown> | null;
}
export interface BuildInput {
    choices: RunChoices;
    onLevels: PriceLevel[];
    levelNames: Map<number, string>;
    products: ProductRow[];
    units: UnitRow[];
    prices: PriceDbRow[];
    taxPerc: Map<string, Dec>;
    customer: {
        id: string;
        level: number;
        groupId: string;
        areaId: string;
        cityId: string;
    } | null;
    custDisc: Map<string, Dec>;
    slabs: SlabDbRow[];
    applyQtyPrices: boolean;
    changes: ChangeDbRow[] | null;
    inHand: Map<string, Dec> | null;
    ordered: Map<string, Dec> | null;
    schemes: PromoScheme[];
}
export interface BuiltRun {
    rows: PriceListRow[];
    extra: Map<string, RunRowExtra>;
    schemes: SchemeEntry[];
    groups: {
        key: string;
        name: string;
        count: number;
    }[];
}
export declare function priceRowOf(r: PriceDbRow): PriceRowIn;
export declare function listLevelsOf(c: RunChoices, onLevels: readonly PriceLevel[], custLevel: number | null): number[];
export declare function buildRun(input: BuildInput): BuiltRun;
export interface SchemeDbRow {
    prm_id: string;
    prm_code: string | null;
    prm_name: string;
    prm_comp_id: string;
    prm_branch_id: string | null;
    prm_status: string;
    prm_apply_on: string;
    prm_benefit: string;
    prm_priority: number | null;
    prm_stack_mode: string | null;
    prm_auto_apply: boolean;
    prm_calc_on_amount_type: string | null;
    prm_include_tax: boolean | null;
    prm_bill_type: string | null;
    prm_min_bill_amount: Prisma.Decimal | null;
    prm_min_qty: Prisma.Decimal | null;
    prm_branch_scope: string | null;
    prm_cust_scope: string | null;
    prm_item_scope: string | null;
    prm_price_level_id: number | null;
    prm_max_benefit_per_bill: Prisma.Decimal | null;
    prm_coupon_batch_id: string | null;
    prm_start_date: string | null;
    prm_end_date: string | null;
    prm_valid_from_time: string | null;
    prm_valid_to_time: string | null;
    prm_valid_weekdays: string | null;
    prm_is_active: boolean;
}
export interface SchemeItemDbRow {
    pri_id: string;
    pri_prm_id: string;
    pri_kind: string;
    pri_scope_id: string;
    pri_unit_id: string | null;
    pri_is_exclude: boolean;
    pri_disc_perc: Prisma.Decimal | null;
    pri_disc_qty: Prisma.Decimal | null;
    pri_disc_amt: Prisma.Decimal | null;
    pri_min_qty: Prisma.Decimal | null;
    pri_match_priority: number | null;
    scope_name: string | null;
    unit_name: string | null;
}
export interface SchemePartyDbRow {
    prp_id: string;
    prp_prm_id: string;
    prp_kind: string;
    prp_scope_id: string;
    prp_is_exclude: boolean;
    prp_match_priority: number | null;
    scope_name: string | null;
}
export interface SchemeBranchDbRow {
    prb_id: string;
    prb_prm_id: string;
    prb_branch_id: string;
    prb_is_exclude: boolean;
    br_name: string | null;
}
export interface SchemeSlabDbRow {
    prs_id: string;
    prs_prm_id: string;
    prs_benefit: string | null;
    prs_exceeds: Prisma.Decimal | null;
    prs_upto: Prisma.Decimal | null;
    prs_each: Prisma.Decimal | null;
    prs_is_repeat: boolean | null;
    prs_max_repeats: number | null;
    prs_free_item_id: string | null;
    prs_free_qty: Prisma.Decimal | null;
    prs_disc_perc: Prisma.Decimal | null;
    prs_disc_qty: Prisma.Decimal | null;
    prs_disc_amt: Prisma.Decimal | null;
    prs_fixed_price: Prisma.Decimal | null;
    prs_max_benefit_amt: Prisma.Decimal | null;
    free_item_name: string | null;
    free_unit_name: string | null;
}
export declare function schemesOf(heads: readonly SchemeDbRow[], items: readonly SchemeItemDbRow[], parties: readonly SchemePartyDbRow[], branches: readonly SchemeBranchDbRow[], slabs: readonly SchemeSlabDbRow[]): PromoScheme[];
export {};
