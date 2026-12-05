import type { Prisma } from '@prisma/client';
import { lastTenDigits, loadNameHolders, type NameHolder } from 'src/common/party/party-name-offer';
import type { GstinHolderKind } from 'src/common/party/party-gstin-duplicate';

/**
 * Customer Import plan rev 3 §5.1 — the bulk reads, once per request (no query per row): the
 * four masters the lookups match against, who holds the file's names, GSTINs and mobiles. The
 * reach is the company's rows plus the shared ones (an import never makes a shared customer).
 */

type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

export interface AreaEntry {
  id: string;
  name: string;
}
export interface GroupEntry {
  id: string;
  name: string;
}
export interface PriceLevelEntry {
  id: number;
  name: string;
  short: string | null;
}
export interface StateEntry {
  code: string;
  name: string;
  active: boolean;
}

/** The lists the card's dropdowns show (13 areas, 33 customer types, price levels, 21 states). */
export interface CustomerImportMasters {
  areas: AreaEntry[];
  groups: GroupEntry[];
  priceLevels: PriceLevelEntry[];
  /** Every live state; `active` ones go in the template's list. */
  states: StateEntry[];
}

export interface GstinHolderEntry {
  gstin: string;
  id: string;
  name: string;
  kind: GstinHolderKind;
}

export interface MobileHolderEntry {
  /** The last 10 digits. */
  mobile: string;
  id: string;
  name: string;
}

export interface CustomerImportHolders {
  names: NameHolder[];
  /** By GSTIN (upper case). */
  gstins: Map<string, GstinHolderEntry[]>;
  /** By the last 10 digits. */
  mobiles: Map<string, MobileHolderEntry[]>;
}

export async function loadImportMasters(client: RawClient, companyId: string): Promise<CustomerImportMasters> {
  const [areas, groups, priceLevels, states] = await Promise.all([
    client.$queryRaw<{ id: string; name: string }[]>`
      SELECT arm_id AS id, btrim(arm_name) AS name
        FROM sales.area_master
       WHERE arm_is_deleted = false AND arm_is_active = true AND btrim(coalesce(arm_name, '')) <> ''
       ORDER BY arm_name`,
    client.$queryRaw<{ id: string; name: string }[]>`
      SELECT cgr_id AS id, btrim(cgr_name) AS name
        FROM sales.cust_groups
       WHERE cgr_is_deleted = false AND cgr_is_active = true AND btrim(coalesce(cgr_name, '')) <> ''
         AND (cgr_company_id IS NULL OR cgr_company_id = ${companyId}::uuid)
       ORDER BY cgr_name`,
    client.$queryRaw<{ id: number; name: string; short: string | null }[]>`
      SELECT ipl_id AS id, btrim(ipl_name) AS name, nullif(btrim(ipl_uname), '') AS short
        FROM inventory.item_price_levels
       WHERE ipl_is_deleted = false AND ipl_status = true
       ORDER BY ipl_id`,
    client.$queryRaw<{ code: string; name: string; active: boolean }[]>`
      SELECT btrim(state_code) AS code, btrim(state_name) AS name, coalesce(is_active, true) AS active
        FROM fixed.state_codes
       WHERE is_deleted = false
       ORDER BY state_code`,
  ]);
  return {
    areas,
    groups,
    priceLevels: priceLevels.map((row) => ({ ...row, id: Number(row.id) })),
    states,
  };
}

/** A live branch of the company (decision 25). */
export async function isLiveBranchOf(client: RawClient, companyId: string, branchId: string): Promise<boolean> {
  const [row] = await client.$queryRaw<{ ok: boolean }[]>`
    SELECT EXISTS (
             SELECT 1 FROM public.branch_master
              WHERE br_id = ${branchId}::uuid AND br_comp_id = ${companyId}::uuid
                AND br_is_deleted = false
           ) AS "ok"`;
  return row?.ok === true;
}

/** The live parties of the company (or shared) holding any of `gstins` (findGstinHolders, in bulk). */
export async function loadGstinHolders(
  client: RawClient,
  companyId: string,
  gstins: readonly string[],
): Promise<Map<string, GstinHolderEntry[]>> {
  const keys = [...new Set(gstins.map((g) => g.trim().toUpperCase()).filter(Boolean))];
  const out = new Map<string, GstinHolderEntry[]>();
  if (keys.length === 0) {
    return out;
  }
  const rows = await client.$queryRaw<{ gstin: string; id: string; name: string | null; kind: GstinHolderKind }[]>`
    SELECT x.gstin, x.id, x.name, x.kind
      FROM (
        SELECT upper(btrim(s.sup_gst_no)) AS gstin, s.sup_id AS id, s.sup_name AS name,
               'SUPPLIER' AS kind, s.sup_company_id AS company_id, 1 AS pref
          FROM purchase.suppliers s
         WHERE s.sup_is_deleted = false AND upper(btrim(s.sup_gst_no)) = ANY(${keys}::text[])
        UNION ALL
        SELECT upper(btrim(c.cus_gst_no)), c.cus_id, c.cus_name, 'CUSTOMER', c.cus_company_id, 2
          FROM sales.customers c
         WHERE c.cus_is_deleted = false AND upper(btrim(c.cus_gst_no)) = ANY(${keys}::text[])
        UNION ALL
        SELECT upper(btrim(l.led_gstin_no)), l.led_id, l.led_name, 'LEDGER', l.led_company_id, 3
          FROM accounts.acc_ledger_master l
         WHERE l.led_is_deleted = false AND upper(btrim(l.led_gstin_no)) = ANY(${keys}::text[])
      ) x
     WHERE x.company_id IS NULL OR x.company_id = ${companyId}::uuid
     ORDER BY x.gstin, x.pref, x.name`;
  const seen = new Set<string>();
  for (const row of rows) {
    // One entry per id: a supplier or customer is named as such, not again as its ledger.
    const key = `${row.gstin}|${row.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const list = out.get(row.gstin) ?? [];
    list.push({ gstin: row.gstin, id: row.id, name: row.name ?? '', kind: row.kind });
    out.set(row.gstin, list);
  }
  return out;
}

/** The live customers of the company (or shared) whose Mobile ends with one of these 10 digits. */
export async function loadMobileHolders(
  client: RawClient,
  companyId: string,
  mobiles: readonly string[],
): Promise<Map<string, MobileHolderEntry[]>> {
  const keys = [...new Set(mobiles.map((m) => lastTenDigits(m)).filter((m): m is string => m !== null))];
  const out = new Map<string, MobileHolderEntry[]>();
  if (keys.length === 0) {
    return out;
  }
  const rows = await client.$queryRaw<{ mobile: string; id: string; name: string | null }[]>`
    SELECT right(regexp_replace(c.cus_phone1, '\\D', '', 'g'), 10) AS mobile, c.cus_id AS id, c.cus_name AS name
      FROM sales.customers c
     WHERE c.cus_is_deleted = false
       AND (c.cus_company_id IS NULL OR c.cus_company_id = ${companyId}::uuid)
       AND length(regexp_replace(coalesce(c.cus_phone1, ''), '\\D', '', 'g')) >= 10
       AND right(regexp_replace(c.cus_phone1, '\\D', '', 'g'), 10) = ANY(${keys}::text[])
     ORDER BY c.cus_name`;
  for (const row of rows) {
    const list = out.get(row.mobile) ?? [];
    list.push({ mobile: row.mobile, id: row.id, name: row.name ?? '' });
    out.set(row.mobile, list);
  }
  return out;
}

/** Every holder the row check needs, in three queries. */
export async function loadImportHolders(
  client: RawClient,
  input: { companyId: string; names: string[]; gstins: string[]; mobiles: string[] },
): Promise<CustomerImportHolders> {
  const [names, gstins, mobiles] = await Promise.all([
    loadNameHolders(client, { names: input.names, companyId: input.companyId }),
    loadGstinHolders(client, input.companyId, input.gstins),
    loadMobileHolders(client, input.companyId, input.mobiles),
  ]);
  return { names, gstins, mobiles };
}

/** Addendum L: a live program of the company on the import day (the template's Loyalty block). */
export interface LiveLoyaltyProgram {
  id: string;
  name: string;
  /** `lsc_expiry_basis`: EARN_DATE, MONTH_END, YEAR_END, SCHEME_END_DATE, NONE. */
  expiryBasis: string;
  validDays: number | null;
  /** YYYY-MM-DD, or null. */
  endDate: string | null;
  /** `lsc_cust_scope`: ALL, or LIST (only the Customer types in `typesIn`). */
  custScope: 'ALL' | 'LIST';
  /** The Customer types the program lists (LIST), by name. */
  typesIn: string[];
  /** The Customer types it excludes, by name. */
  typesOut: string[];
}

/** `lsc_valid_weekdays` names, as resolveScheme reads them (getUTCDay starts Sunday). */
const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;

/**
 * The company's programs a NEW customer imported here could earn under (Addendum L §3; review
 * N3): live, active, APPROVED, EARN / BOTH, on `day` — and, as `resolveScheme` filters them, on
 * that weekday, for bill type ALL, at the importing branch (scope ALL or listed, not excluded).
 * The customer scope cannot be judged without a row, so a program is kept when it is ALL or
 * lists at least one Customer type (one listing only customers can cover no new customer), and
 * the types it lists / excludes come back for How to fill. Bills' order: priority, then newest.
 */
export async function loadLivePrograms(
  client: RawClient,
  scope: { companyId: string; branchId: string; day: string },
): Promise<LiveLoyaltyProgram[]> {
  const weekday = WEEKDAYS[new Date(`${scope.day}T00:00:00Z`).getUTCDay()];
  const rows = await client.$queryRaw<
    {
      id: string;
      name: string;
      basis: string;
      days: number | null;
      end_date: string | null;
      cust_scope: string | null;
      types_in: string[] | null;
      types_out: string[] | null;
    }[]
  >`
    SELECT s.lsc_id AS id, btrim(s.lsc_name) AS name, s.lsc_expiry_basis AS basis,
           s.lsc_points_valid_days AS days, to_char(s.lsc_end_date, 'YYYY-MM-DD') AS end_date,
           s.lsc_cust_scope AS cust_scope,
           ARRAY(SELECT btrim(g.cgr_name)
                   FROM sales.loyalty_scheme_party p
                   JOIN sales.cust_groups g ON g.cgr_id = p.lsp_cust_group_id
                  WHERE p.lsp_lsc_id = s.lsc_id AND p.lsp_kind = 'CUSTOMER_GROUP'
                    AND p.lsp_is_exclude = false AND p.lsp_is_deleted = false AND p.lsp_is_active = true
                  ORDER BY g.cgr_name) AS types_in,
           ARRAY(SELECT btrim(g.cgr_name)
                   FROM sales.loyalty_scheme_party p
                   JOIN sales.cust_groups g ON g.cgr_id = p.lsp_cust_group_id
                  WHERE p.lsp_lsc_id = s.lsc_id AND p.lsp_kind = 'CUSTOMER_GROUP'
                    AND p.lsp_is_exclude = true AND p.lsp_is_deleted = false AND p.lsp_is_active = true
                  ORDER BY g.cgr_name) AS types_out
      FROM sales.loyalty_scheme s
     WHERE s.lsc_comp_id    = ${scope.companyId}::uuid
       AND s.lsc_is_deleted = false
       AND s.lsc_is_active  = true
       AND s.lsc_status     = 'APPROVED'
       AND s.lsc_type IN ('EARN', 'BOTH')
       AND (s.lsc_start_date IS NULL OR s.lsc_start_date <= ${scope.day}::date)
       AND (s.lsc_end_date   IS NULL OR s.lsc_end_date   >= ${scope.day}::date)
       AND (s.lsc_valid_weekdays IS NULL OR ${weekday} = ANY(string_to_array(s.lsc_valid_weekdays, ',')))
       AND s.lsc_bill_type = 'ALL'
       AND (s.lsc_branch_scope = 'ALL' OR EXISTS (
             SELECT 1 FROM sales.loyalty_scheme_branch b
              WHERE b.lsb_lsc_id = s.lsc_id AND b.lsb_branch_id = ${scope.branchId}::uuid
                AND b.lsb_is_exclude = false AND b.lsb_is_deleted = false AND b.lsb_is_active = true))
       AND NOT EXISTS (
             SELECT 1 FROM sales.loyalty_scheme_branch b
              WHERE b.lsb_lsc_id = s.lsc_id AND b.lsb_branch_id = ${scope.branchId}::uuid
                AND b.lsb_is_exclude = true AND b.lsb_is_deleted = false AND b.lsb_is_active = true)
       AND (s.lsc_cust_scope = 'ALL' OR EXISTS (
             SELECT 1 FROM sales.loyalty_scheme_party p
              WHERE p.lsp_lsc_id = s.lsc_id AND p.lsp_kind = 'CUSTOMER_GROUP'
                AND p.lsp_is_exclude = false AND p.lsp_is_deleted = false AND p.lsp_is_active = true))
     ORDER BY s.lsc_priority DESC, s.lsc_created_on DESC`;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    expiryBasis: row.basis,
    validDays: row.days === null ? null : Number(row.days),
    endDate: row.end_date,
    custScope: row.cust_scope === 'LIST' ? 'LIST' : 'ALL',
    typesIn: row.types_in ?? [],
    typesOut: row.types_out ?? [],
  }));
}

/** Addendum L: which of `cards` (upper case) are on a live wallet of the company → its customer's name. */
export async function loadCardHolders(
  client: RawClient,
  companyId: string,
  cards: readonly string[],
): Promise<Map<string, string>> {
  const keys = [...new Set(cards.map((card) => card.trim().toUpperCase()).filter(Boolean))];
  const out = new Map<string, string>();
  if (keys.length === 0) {
    return out;
  }
  const rows = await client.$queryRaw<{ card: string; name: string | null }[]>`
    SELECT upper(m.lmb_card_no) AS card, c.cus_name AS name
      FROM sales.loyalty_member m
      LEFT JOIN sales.customers c ON c.cus_id = m.lmb_cust_id
     WHERE m.lmb_comp_id    = ${companyId}::uuid
       AND m.lmb_is_deleted = false
       AND m.lmb_card_no IS NOT NULL
       AND upper(m.lmb_card_no) = ANY(${keys}::text[])`;
  for (const row of rows) {
    out.set(row.card, row.name ?? '');
  }
  return out;
}
