import type { Prisma } from '@prisma/client';
import {
  loadGstinHolders,
  loadStates,
  type GstinHolderEntry,
  type ImportStateEntry,
} from 'src/common/master-import/import-lookups';
import { isLiveBranchOf } from 'src/common/master-import/import-scope';
import { lastTenDigits, loadNameHolders, type NameHolder } from 'src/common/party/party-name-offer';

/**
 * Supplier Import plan rev 1 §5.1 — the bulk reads, once per request (no query per row): the
 * masters the lookups match against, and who holds the file's names, GSTINs and phones. The
 * reach is the company's rows plus the shared ones (an import never makes a shared supplier).
 */

type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** A live, active supplier group (dropdown 31's rows; groups are shared by every company). */
export interface SupplierGroupEntry {
  id: string;
  name: string;
  short: string | null;
  alias: string | null;
}

export interface SupplierImportMasters {
  groups: SupplierGroupEntry[];
  /** Every live state; `active` ones go in the template's list. */
  states: ImportStateEntry[];
}

export interface PhoneHolderEntry {
  /** The last 10 digits. */
  mobile: string;
  id: string;
  name: string;
}

export interface SupplierImportHolders {
  names: NameHolder[];
  /** By GSTIN (upper case). */
  gstins: Map<string, GstinHolderEntry[]>;
  /** Suppliers, by the last 10 digits of their Phone. */
  phones: Map<string, PhoneHolderEntry[]>;
}

export async function loadImportMasters(client: RawClient): Promise<SupplierImportMasters> {
  const [groups, states] = await Promise.all([
    client.$queryRaw<SupplierGroupEntry[]>`
      SELECT spg_id AS id, btrim(spg_name) AS name,
             nullif(btrim(spg_short), '') AS short, nullif(btrim(spg_alias), '') AS alias
        FROM purchase.supplier_groups
       WHERE spg_is_deleted = false AND spg_is_active = true AND btrim(coalesce(spg_name, '')) <> ''
       ORDER BY spg_name`,
    loadStates(client),
  ]);
  return { groups, states };
}

/** The template's branch with its name, when it is a live branch of the company (decision 31). */
export async function loadTemplateBranch(
  client: RawClient,
  companyId: string,
  branchId: string | null,
): Promise<{ id: string; name: string } | null> {
  if (!branchId || !(await isLiveBranchOf(client, companyId, branchId))) {
    return null;
  }
  const [row] = await client.$queryRaw<{ name: string | null }[]>`
    SELECT btrim(br_name) AS name FROM public.branch_master WHERE br_id = ${branchId}::uuid`;
  return { id: branchId, name: row?.name ?? '' };
}

/** The live suppliers of the company (or shared) whose Phone ends with one of these 10 digits. */
export async function loadPhoneHolders(
  client: RawClient,
  companyId: string,
  phones: readonly string[],
): Promise<Map<string, PhoneHolderEntry[]>> {
  const keys = [...new Set(phones.map((m) => lastTenDigits(m)).filter((m): m is string => m !== null))];
  const out = new Map<string, PhoneHolderEntry[]>();
  if (keys.length === 0) {
    return out;
  }
  const rows = await client.$queryRaw<{ mobile: string; id: string; name: string | null }[]>`
    SELECT right(regexp_replace(s.sup_phone, '\\D', '', 'g'), 10) AS mobile, s.sup_id AS id, s.sup_name AS name
      FROM purchase.suppliers s
     WHERE s.sup_is_deleted = false
       AND (s.sup_company_id IS NULL OR s.sup_company_id = ${companyId}::uuid)
       AND length(regexp_replace(coalesce(s.sup_phone, ''), '\\D', '', 'g')) >= 10
       AND right(regexp_replace(s.sup_phone, '\\D', '', 'g'), 10) = ANY(${keys}::text[])
     ORDER BY s.sup_name`;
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
  input: { companyId: string; names: string[]; gstins: string[]; phones: string[] },
): Promise<SupplierImportHolders> {
  const [names, gstins, phones] = await Promise.all([
    loadNameHolders(client, { names: input.names, companyId: input.companyId }),
    loadGstinHolders(client, input.companyId, input.gstins),
    loadPhoneHolders(client, input.companyId, input.phones),
  ]);
  return { names, gstins, phones };
}
