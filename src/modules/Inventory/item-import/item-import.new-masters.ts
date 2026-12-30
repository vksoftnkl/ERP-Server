import type { Prisma } from '@prisma/client';
import { wordedProblem } from 'src/common/master-import/import-problems';
import type { ImportProblem } from 'src/common/master-import/import-types';
import { nameKey } from 'src/common/party/party-name-offer';
import { throwBadRequest } from 'src/common/utils/module-shared.utils';
import type { ItemImportNewMaster, NewMasterKind } from './types/item-import-api.types';
import { ItemImportErrorCode as Code } from './types/item-import-error-codes';

/**
 * Item Import, new groups and brands (plan 2026-12-29): a name in the file that no Item Group /
 * Brand has is a WARNING, listed once with the rows that use it, and created by the import only
 * when its key is approved.
 */

/** A new master one row names. */
export interface NewMasterRef {
  kind: NewMasterKind;
  /** nameKey of the name: other case or spacing is the same master. */
  key: string;
  /** As typed in this row, spaces collapsed. */
  name: string;
}

/** Stands for the id of a master that does not exist yet; the import puts the real one in. */
export const NEW_MASTER_ID = '00000000-0000-4000-8000-000000000000';
/** itg_name / brand_name varchar(150). */
export const MASTER_NAME_MAX = 150;
export const NEW_MASTER_CODES: ReadonlySet<string> = new Set([Code.NEW_GROUP, Code.NEW_BRAND]);
export const KIND_WORD: Readonly<Record<NewMasterKind, string>> = { GROUP: 'Group', BRAND: 'Brand' };
/** The file's column of each kind, as every other problem names it. */
export const KIND_COLUMN: Readonly<Record<NewMasterKind, string>> = { GROUP: 'Item group', BRAND: 'Brand' };
const KINDS: readonly NewMasterKind[] = ['GROUP', 'BRAND'];

type SwitchedOffNames = Readonly<Record<NewMasterKind, ReadonlySet<string>>>;
type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** nameKeys of the masters switched off, not deleted: the unique index refuses a new one of that name. */
export async function loadSwitchedOffNames(client: RawClient): Promise<SwitchedOffNames> {
  const rows = await client.$queryRaw<{ kind: NewMasterKind; name: string }[]>`
    SELECT 'GROUP' AS kind, itg_name AS name FROM inventory.item_group_master
     WHERE NOT itg_is_active AND NOT itg_is_deleted
    UNION ALL
    SELECT 'BRAND', brand_name FROM inventory.item_brand_master
     WHERE NOT brand_is_active AND NOT brand_is_deleted`;
  const of = (kind: NewMasterKind) => new Set(rows.filter((row) => row.kind === kind).map((row) => nameKey(row.name)));
  return { GROUP: of('GROUP'), BRAND: of('BRAND') };
}

/** The masters of `kind` (switched off ones too) that now have one of `keys` as their name. */
export async function findMastersByKey(
  client: RawClient,
  kind: NewMasterKind,
  keys: readonly string[],
): Promise<Map<string, { id: string; active: boolean }>> {
  const rows =
    kind === 'GROUP'
      ? await client.$queryRaw<{ id: string; name: string; active: boolean }[]>`
          SELECT itg_id::text AS id, itg_name AS name, itg_is_active AS active
            FROM inventory.item_group_master WHERE NOT itg_is_deleted`
      : await client.$queryRaw<{ id: string; name: string; active: boolean }[]>`
          SELECT brand_id::text AS id, brand_name AS name, brand_is_active AS active
            FROM inventory.item_brand_master WHERE NOT brand_is_deleted`;
  const wanted = new Set(keys);
  const out = new Map<string, { id: string; active: boolean }>();
  for (const row of rows) {
    const key = nameKey(row.name);
    // Two names of one key ("A  B", "A B"): the live one.
    if (wanted.has(key) && !out.get(key)?.active) {
      out.set(key, { id: row.id, active: row.active });
    }
  }
  return out;
}

/** Every new group, then every new brand, by first row; only the rows that can be imported count. */
export function collectNewMasters(
  rows: readonly { rowNo: number; status: string; newMasters: readonly NewMasterRef[] }[],
  canApprove: Readonly<Record<NewMasterKind, boolean>>,
): ItemImportNewMaster[] {
  const out = new Map<string, ItemImportNewMaster>();
  for (const kind of KINDS) {
    for (const row of rows) {
      if (row.status !== 'READY' && row.status !== 'WARNING') continue;
      for (const ref of row.newMasters.filter((entry) => entry.kind === kind)) {
        const id = `${kind}|${ref.key}`;
        const entry = out.get(id) ?? { ...ref, itemCount: 0, rowNos: [], canApprove: canApprove[kind] };
        entry.itemCount += 1;
        entry.rowNos.push(row.rowNo);
        out.set(id, entry);
      }
    }
  }
  return [...out.values()];
}

/** The row has a warning the user must say Yes to; a new group / brand is approved instead. */
export function needsYes(row: { status: string; problems: readonly ImportProblem[] }): boolean {
  return (
    row.status === 'WARNING' &&
    row.problems.some((problem) => problem.severity === 'WARNING' && !NEW_MASTER_CODES.has(problem.code))
  );
}

/** approvedGroups / approvedBrands: a JSON list of keys; none = nothing approved; 400 when not that. */
export function parseApprovedKeys(field: 'approvedGroups' | 'approvedBrands', text: string | undefined, max: number): Set<string> {
  if (!text?.trim()) {
    return new Set();
  }
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // refused below
  }
  if (!Array.isArray(parsed) || parsed.length > max || !parsed.every((key): key is string => typeof key === 'string')) {
    throwBadRequest('Approvals refused', [
      {
        field,
        code: Code.APPROVALS_INVALID,
        message: `${field} must be a JSON list of up to ${max} keys, e.g. ["aachi"]`,
      },
    ]);
  }
  return new Set(parsed.map((key) => nameKey(key)).filter((key) => key !== ''));
}

/** The words of the 29-12 codes while the loaded catalogue has no row for them (2026-12-29.1 does). */
const WORDS: Readonly<Record<string, { title: string; line: string; todo: string }>> = {
  [Code.NEW_GROUP]: {
    title: 'New group',
    line: "Group '{value}' does not exist. It will be created after approval.",
    todo: 'Tick Approve for it above the list, or correct the name in the file.',
  },
  [Code.NEW_BRAND]: {
    title: 'New brand',
    line: "Brand '{value}' does not exist. It will be created after approval.",
    todo: 'Tick Approve for it above the list, or correct the name in the file.',
  },
  [Code.SWITCHED_OFF]: {
    title: 'Switched off',
    line: "{kind} '{value}' is switched off.",
    todo: 'Make it active in {master} first, or type another name.',
  },
  [Code.MARKUP_TOO_BIG]: {
    title: 'Price far above cost',
    line: '{column} {value} is more than {max} % above the cost {cost}.',
    todo: 'Fix the cost or the price.',
  },
  [Code.NOT_APPROVED]: {
    title: 'Not imported',
    line: "{kind} '{value}' does not exist and was not approved.",
    todo: 'Tick Approve for it above the list, then import again.',
  },
  [Code.ROLLED_BACK]: {
    title: 'Not imported',
    line: 'Nothing was saved, because row {row} could not be saved.',
    todo: 'Correct or untick row {row}, then import again.',
  },
};

/** wordedProblem, with the words above for a code the loaded catalogue does not have yet. */
export function itemProblem(input: Parameters<typeof wordedProblem>[0]): ImportProblem {
  const problem = wordedProblem(input);
  const words = WORDS[input.code];
  if (!problem.line && words) {
    const filled = (text: string) => text.replace(/\{(\w+)\}/g, (_, name: string) => problem.params?.[name] ?? '');
    problem.title = words.title;
    problem.line = filled(words.line);
    problem.todo = filled(words.todo);
  }
  return problem;
}
